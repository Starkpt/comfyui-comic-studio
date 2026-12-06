"""Two characters rendered TOGETHER in one SDXL pass, each with its own LoRA limited to its own body region
(ComfyUI core hooks: LoRA hook + masked conditioning), driven by a two-person pose (poses/pairs.yaml)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from bank import Bank
from creator import BANK_ROOT, CONTROLNET


def regional_pair_graph(pair="hand_on_shoulder", seed=7, width=1152, height=896,
                        a=("iris_halden", "turtleneck_skirt", "top=forest green, skirt=beige"),
                        b=("dorian_vale", "casual", ""), extra="simple background, white background, soft lighting",
                        prefix="comic_panels/regional_pair", ids=""):
    import yaml
    bank = Bank(BANK_ROOT)
    q = bank.project["prompt"]
    P = yaml.safe_load(open(os.path.join(BANK_ROOT, "poses", "pairs.yaml"), encoding="utf-8"))[pair]
    k = lambda n: f"{ids}{n}"
    G = {
        k("1"): {"class_type": "ComicPanelSettings", "inputs": {"aspect": "portrait"}},
        k("2"): {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": [k("1"), 0]}},
        k("3"): {"class_type": "CLIPSetLastLayer", "inputs": {"clip": [k("2"), 1], "stop_at_clip_layer": [k("1"), 7]}},
        k("base"): {"class_type": "CLIPTextEncode", "inputs": {"clip": [k("3"), 0], "text":
                    f"{q['quality_pos']}, 1girl, 1boy, two people, full body, {P.get('tags_b', '')}, {extra}"}},
        k("neg"): {"class_type": "CLIPTextEncode", "inputs": {"clip": [k("3"), 0], "text":
                   f"{q['quality_neg']}, 3people, 4people, multiple girls, multiple boys, crowd, group, extra person, "
                   "extra people, extra arms, extra hands, extra legs, fused bodies, merged people, monochrome, looking at viewer"}},
        # the base prompt (two people, pose) only where the two bodies are; the rest of the canvas is told to stay empty,
        # otherwise the model fills the free space with extra people
        k("bgt"): {"class_type": "CLIPTextEncode", "inputs": {"clip": [k("3"), 0], "text":
                   f"{q['quality_pos']}, simple background, plain white background, empty background, no humans, nobody"}},
        k("ru"): {"class_type": "MaskComposite", "inputs": {"destination": [k("pp"), 1], "source": [k("pp"), 2], "x": 0, "y": 0,
                  "operation": "add"}},
        k("rbg"): {"class_type": "InvertMask", "inputs": {"mask": [k("ru"), 0]}},
        k("bm"): {"class_type": "ConditioningSetProperties", "inputs": {"cond_NEW": [k("base"), 0], "strength": 1.0,
                  "set_cond_area": "default", "mask": [k("ru"), 0]}},
        k("bgc"): {"class_type": "ConditioningSetPropertiesAndCombine", "inputs": {"cond": [k("bm"), 0], "cond_NEW": [k("bgt"), 0],
                   "strength": 1.0, "set_cond_area": "default", "mask": [k("rbg"), 0]}},
    }
    cond = [k("bgc"), 0]
    for side, t in (("a", a), ("b", b)):
        cid, outfit, colors = t[:3]
        cw = t[3] if len(t) > 3 else {}             # composed outfit (recipes._composed): its tags join the person's
        c = lambda n: k(f"{side}{n}")
        G.update({
            c("ch"): {"class_type": "ComicCharacter", "inputs": {
                "character": cid, "variant": "(default)", "outfit": outfit, "form": "(none)", "ref_image": "face", "solo": False,
                "quality_tags": False, "full_body": True, "simple_background": True, "items": "(inventory)", "item_states": "",
                "extra_tags": ", ".join(x for x in (P.get(f"tags_{side}", ""), cw.get("pos", "")) if x), "outfit_colors": colors}},
            c("hk"): {"class_type": "ComicHooksFromStack", "inputs": {"lora_stack": [c("ch"), 3]}},
            c("hc"): {"class_type": "SetClipHooks", "inputs": {"clip": [k("3"), 0], "apply_to_conds": True, "schedule_clip": False,
                                                              "hooks": [c("hk"), 0]}},
            c("pos"): {"class_type": "CLIPTextEncode", "inputs": {"clip": [c("hc"), 0], "text": [c("ch"), 0]}},
            c("cb"): {"class_type": "ConditioningSetPropertiesAndCombine", "inputs": {
                "cond": cond, "cond_NEW": [c("pos"), 0], "strength": 1.0, "set_cond_area": "default",
                "mask": [k("pp"), 1 if side == "a" else 2], "hooks": [c("hk"), 0]}},
        })
        cond = [c("cb"), 0]
    G.update({
        k("pp"): {"class_type": "ComicPairPoseImage", "inputs": {"pair": pair, "height_scale_a": [k("ach"), 6],
                  "height_scale_b": [k("bch"), 6], "width": width, "height": height, "region_grow": 0.10}},
        k("cn1"): {"class_type": "ControlNetLoader", "inputs": {"control_net_name": CONTROLNET["openpose"]}},
        k("cn"): {"class_type": "ControlNetApplyAdvanced", "inputs": {"positive": cond, "negative": [k("neg"), 0],
                  "control_net": [k("cn1"), 0], "image": [k("pp"), 0], "strength": 0.85, "start_percent": 0.0,
                  "end_percent": 0.75, "vae": [k("2"), 2]}},
        k("el"): {"class_type": "EmptyLatentImage", "inputs": {"width": width, "height": height, "batch_size": 1}},
        k("ks"): {"class_type": "KSampler", "inputs": {"model": [k("2"), 0], "positive": [k("cn"), 0], "negative": [k("cn"), 1],
                  "latent_image": [k("el"), 0], "seed": seed, "steps": [k("1"), 3], "cfg": [k("1"), 4],
                  "sampler_name": [k("1"), 5], "scheduler": [k("1"), 6], "denoise": 1.0}},
        k("dec"): {"class_type": "VAEDecode", "inputs": {"samples": [k("ks"), 0], "vae": [k("2"), 2]}},
        k("sv"): {"class_type": "SaveImage", "inputs": {"images": [k("dec"), 0], "filename_prefix": prefix}},
    })
    return G


def regional_pair_fast_graph(pair="hand_on_shoulder", seed=7, width=1152, height=896,
                             a=("iris_halden", "turtleneck_skirt", "top=forest green, skirt=beige"),
                             b=("dorian_vale", "casual", ""), extra="simple background, white background, soft lighting",
                             identity_denoise=None, prefix="comic_panels/regional_fast", ids="", order=("b", "a")):
    """Fast version (normal speed on 8 GB): 1) composition render with region-limited PROMPTS and no LoRAs,
    2) per character: the WHOLE image repainted with that character's prompt + LoRA (plain img2img), and only their
    region kept. (A latent noise mask washed the colors out toward the white background.) Strength per character:
    the toucher (first) 0.8, so their colors replace the composition's; the touched person (last) 0.6."""
    bank = Bank(BANK_ROOT)
    G = regional_pair_graph(pair, seed, width, height, a, b, extra, prefix + "_comp", ids)
    k = lambda n: f"{ids}{n}"
    for side in ("a", "b"):                                  # step 1: no hooks -> prompts only, full speed
        G[k(f"{side}cb")]["inputs"].pop("hooks", None)
        G[k(f"{side}pos")]["inputs"]["clip"] = [k("3"), 0]
        G.pop(k(f"{side}hk")); G.pop(k(f"{side}hc"))
    img = [k("dec"), 0]
    G[k("pp")]["inputs"]["region_grow"] = 0.08
    # keep-masks for the identity passes: exact, non-overlapping silhouettes from the composition render (the soft
    # skeleton regions overlapped and bled colors between the two people)
    G[k("pm")] = {"class_type": "ComicPersonMasks", "inputs": {"image": [k("dec"), 0], "feather": 3, "grow": 2}}
    # step 2: identity pass per character. Order matters where regions overlap (an arm around someone): the person
    # repainted LAST wins there, so the toucher goes first and the touched person last (their face stays theirs).
    pc = {"a": a[3] if len(a) > 3 else {}, "b": b[3] if len(b) > 3 else {}}     # composed outfits, if any
    for side in order:
        c = lambda n: k(f"i{side}{n}")
        reg = [k("pm"), 0 if side == "a" else 1]
        G.update({
            c("lo"): {"class_type": "ComicApplyLoraStack", "inputs": {"model": [k("2"), 0], "clip": [k("2"), 1],
                                                                     "lora_stack": [k(f"{side}ch"), 3]}},
            c("cl"): {"class_type": "CLIPSetLastLayer", "inputs": {"clip": [c("lo"), 1], "stop_at_clip_layer": [k("1"), 7]}},
            # identity pass prompt = project quality tags + the character's own prompt (the composition step leaves the
            # quality tags out of the per-person prompts; without them this checkpoint renders washed-out colors)
            c("qt"): {"class_type": "StringConcatenate", "inputs": {"string_a": bank.project["prompt"]["quality_pos"],
                                                                   "string_b": [k(f"{side}ch"), 0], "delimiter": ", "}},
            c("qn"): {"class_type": "StringConcatenate", "inputs": {"string_a": ", ".join(x for x in (
                bank.project["prompt"]["quality_neg"], (pc[side].get("neg") or "")) if x),
                                                                   "string_b": [k(f"{side}ch"), 1], "delimiter": ", "}},
            c("pos"): {"class_type": "CLIPTextEncode", "inputs": {"clip": [c("cl"), 0], "text": [c("qt"), 0]}},
            c("neg"): {"class_type": "CLIPTextEncode", "inputs": {"clip": [c("cl"), 0], "text": [c("qn"), 0]}},
            c("cn"): {"class_type": "ControlNetApplyAdvanced", "inputs": {"positive": [c("pos"), 0], "negative": [c("neg"), 0],
                      "control_net": [k("cn1"), 0], "image": [k("pp"), 0], "strength": 0.9, "start_percent": 0.0,
                      "end_percent": 0.8, "vae": [k("2"), 2]}},
            c("enc"): {"class_type": "VAEEncode", "inputs": {"pixels": img, "vae": [k("2"), 2]}},
            c("ks"): {"class_type": "KSampler", "inputs": {"model": [c("lo"), 0], "positive": [c("cn"), 0], "negative": [c("cn"), 1],
                      "latent_image": [c("enc"), 0], "seed": seed, "steps": [k("1"), 3], "cfg": [k("1"), 4],
                      "sampler_name": [k("1"), 5], "scheduler": [k("1"), 6],
                      "denoise": identity_denoise or (0.8 if side == order[0] else 0.6)}},
            c("dec"): {"class_type": "VAEDecode", "inputs": {"samples": [c("ks"), 0], "vae": [k("2"), 2]}},
            c("mix"): {"class_type": "ImageCompositeMasked", "inputs": {"destination": img, "source": [c("dec"), 0], "x": 0, "y": 0,
                       "resize_source": False, "mask": reg}},
        })
        if pc[side].get("loras"):                    # trained clothing LoRAs of a composed outfit: identity pass only
            from recipes import _chain_loras
            _chain_loras(G, c("lo"), pc[side]["loras"])
        img = [c("mix"), 0]
    G[k("svf")] = {"class_type": "SaveImage", "inputs": {"images": img, "filename_prefix": prefix}}
    return G


if __name__ == "__main__":
    from creator import queue
    fast = "--slow" not in sys.argv
    args = [x for x in sys.argv[1:] if not x.startswith("--")]
    G = (regional_pair_fast_graph if fast else regional_pair_graph)(pair=args[0] if args else "hand_on_shoulder")
    G["pv"] = {"class_type": "SaveImage", "inputs": {"images": ["pp", 0], "filename_prefix": "comic_panels/regional_pose"}}
    print(queue(G).get("node_errors") or "ok")
