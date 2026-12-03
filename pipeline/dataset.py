"""LoRA dataset generator: renders a varied set of images of one character from the bank.

Usage:
  python dataset.py plan  <character_id> [--variant V]       # print the job list
  python dataset.py queue <character_id> [--variant V] [--only full,upper,face] [--seed-base N]
  python dataset.py caption <character_id> <folder>          # write .txt captions for kept images

Mix (per character): full body on the pose library (OpenPose ControlNet + FaceDetailer), upper body with
expressions, and face close-ups from several angles. Outfits and their color slots rotate, backgrounds alternate
between plain and simple scenes so the LoRA doesn't learn "white background".
Images go to output/dataset_raw/<id>/, with manifest.json recording every job's prompt and caption tags.

Captions: trigger word + what VARIES (outfit, colors, expression, framing, pose, background). The fixed identity
tags (hair, eyes, glasses...) are left out on purpose, so the LoRA ties them to the trigger word.
"""
import argparse, json, os, re, sys

sys.path.insert(0, os.path.dirname(__file__))
from bank import Bank, split
from creator import BANK_ROOT, CONTROLNET, queue

from paths import COMFY as ROOT  # noqa: E402
POSE_DIR = "comic_poses/single"                     # relative to input/
W, H = 896, 1152

SCENES = ["simple background, white background", "simple background, grey background", "indoors, office",
          "outdoors, city, street", "indoors, cafe", "outdoors, park, tree", "simple background, gradient background",
          "indoors, living room"]
FULL_POSES = ["standing_front", "standing_three_quarter", "walking", "hands_on_hips", "arms_crossed",
              "hands_in_pockets", "waving", "sitting"]
POSE_TAGS = {"standing_front": "standing, arms at sides", "standing_three_quarter": "standing, arms at sides",
             "walking": "walking", "hands_on_hips": "standing, hands on own hips", "arms_crossed": "standing, crossed arms",
             "hands_in_pockets": "standing, hands in pockets", "waving": "standing, waving, raised hand",
             "sitting": "sitting, on chair", "standing_back": "standing, from behind",
             "standing_side": "standing, from side", "walking_away": "walking, from behind, walking away"}
FACE_ANGLES = ["", "from side", "", "from above", "from below", "profile, from side"]
# Gaze: characters ignore the viewer by default (user's rule); about 1 in 6 shots looks at the viewer, captioned as such,
# so the LoRA can still do eye contact when a scene asks for it.
GAZES = ["looking ahead", "looking to the side", "looking afar", "looking at viewer", "looking down", "looking ahead"]
BACK_NEG = ", looking back, looking at viewer, looking over shoulder, face"


def gaze(i, expr):
    return "" if "looking" in expr else GAZES[i % len(GAZES)]


LOWER = re.compile(r"skirt|pants|jeans|denim|shorts|leggings|yoga|footwear|shoes|sneakers|loafers|pantyhose|soles|heels|boots")


def visible(tags, kind):
    """Upper-body and face shots don't show legs or feet: drop those tags from the prompt and caption."""
    ts = split(tags)
    return ts if kind in ("full", "cowboy") else [t for t in ts if not LOWER.search(t)]


def pick(options, i):
    return options[i % len(options)] if isinstance(options, list) else options


def jobs(b, cid, variant=None, seed_base=5000):
    c = b.character(cid)
    v = (c.get("variants") or {}).get(variant or c["variants"]["default"], {})
    outfits = v.get("outfits") or list(c.get("outfits") or {})
    exprs = list((c.get("expressions") or {"neutral": "closed mouth"}).items())
    out, n = [], 0

    def colors_for(oname, i):
        return {k: pick(opts, i) for k, opts in (c["outfits"][oname].get("colors") or {}).items()}

    # full body: every pose once, then a second lap with the next outfit so each outfit gets several poses
    for i in range(12):
        pose = FULL_POSES[i % len(FULL_POSES)]
        oname = outfits[(i + i // len(FULL_POSES)) % len(outfits)]
        ex = exprs[(i * 3) % len(exprs)] if i % 3 else exprs[0]
        out.append(dict(kind="full", pose=pose, outfit=oname, colors=colors_for(oname, i), expr=ex,
                        scene=SCENES[i % len(SCENES)],
                        frame=", ".join(t for t in ["full body", gaze(i + 1, ex[1]).replace("looking at viewer", "looking ahead")] if t), seed=seed_base + n)); n += 1
    # upper body: all expressions, rotating outfits
    for i in range(12):
        oname = outfits[i % len(outfits)]
        out.append(dict(kind="upper", pose=None, outfit=oname, colors=colors_for(oname, i + 1),
                        expr=exprs[i % len(exprs)], scene=SCENES[(i + 3) % len(SCENES)],
                        frame=", ".join(t for t in ["upper body", gaze(i, exprs[i % len(exprs)][1])] if t),
                        seed=seed_base + n)); n += 1
    # face close-ups: all expressions x angles
    for i in range(12):
        oname = outfits[(i + 1) % len(outfits)]
        out.append(dict(kind="face", pose=None, outfit=oname, colors=colors_for(oname, i + 2),
                        expr=exprs[(i + 5) % len(exprs)], scene=SCENES[(i * 5) % len(SCENES)],
                        frame=", ".join(t for t in ["portrait, close-up, face focus", FACE_ANGLES[i % len(FACE_ANGLES)],
                                                    gaze(i + 2, exprs[(i + 5) % len(exprs)][1])] if t),
                        seed=seed_base + n)); n += 1
    # views: back and side. Back views face away (looking ahead, never back at the viewer).
    views = [("full", "standing_back", "full body"), ("full", "walking_away", "full body"),
             ("full", "standing_side", "full body"), ("full", "standing_back", "full body"),
             ("full", "standing_side", "full body"), ("full", "walking_away", "full body"),
             ("upper", None, "upper body, from behind, facing away"), ("upper", None, "upper body, from behind, looking back"),
             ("upper", None, "upper body, from side, looking ahead"), ("upper", None, "cowboy shot, from behind, facing away")]
    for i, (kind, pose, frame) in enumerate(views):
        oname = outfits[i % len(outfits)]
        back = "from behind" in frame or (pose or "").endswith(("back", "away"))
        ex = exprs[1] if "looking back" in frame else ("none", "") if back else exprs[0]   # one on-request look-back
        if pose and not back:
            frame += ", looking ahead"
        kind = "cowboy" if frame.startswith("cowboy") else kind
        out.append(dict(kind=kind, group="views", pose=pose, outfit=oname, colors=colors_for(oname, i + 3), expr=ex,
                        scene=SCENES[(i * 3 + 1) % len(SCENES)], frame=frame, seed=seed_base + n)); n += 1
    for k, j in enumerate(out):
        j.setdefault("group", j["kind"])
        j["name"] = f"{k:02d}_{j['kind']}_{j['outfit']}_{j['expr'][0]}" + (f"_{j['pose']}" if j["pose"] else "")
    return out


def prompts(b, cid, j, variant=None):
    extra = ", ".join(t for t in [j["frame"], POSE_TAGS.get(j["pose"], ""), j["expr"][1], j["scene"]] if t)
    asm = b.assemble(cid, variant=variant, outfit=j["outfit"], items=[], solo=True, extra=extra, colors=j["colors"])
    asm["pos"] = ", ".join(visible(asm["pos"], j["kind"]))
    if "from behind" in extra and "looking back" not in extra:
        asm["neg"] += BACK_NEG
    if j["kind"] == "cowboy":
        asm["neg"] += ", full body, close-up"
    neg = asm["neg"]
    if j["kind"] == "full":
        neg += ", cropped, out of frame, cropped legs, cropped feet"
    if j["kind"] == "face":
        neg += ", full body, lower body"
    return asm, neg, extra


def graph(b, cid, j, variant=None):
    g = b.project["generation"]
    asm, neg, _ = prompts(b, cid, j, variant)
    prefix = f"dataset_raw/{cid}/{j['name']}_s{j['seed']}"
    G = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": g["checkpoint"]}},
        "2": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["1", 1], "stop_at_clip_layer": -g["clip_skip"]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": asm["pos"]}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": neg}},
        "5": {"class_type": "EmptyLatentImage", "inputs": {"width": W, "height": H, "batch_size": 1}},
        "6": {"class_type": "KSampler", "inputs": {
            "model": ["1", 0], "positive": ["3", 0], "negative": ["4", 0], "latent_image": ["5", 0],
            "seed": j["seed"], "steps": g["steps"], "cfg": g["cfg"], "sampler_name": g["sampler"],
            "scheduler": g["scheduler"], "denoise": 1.0}},
        "7": {"class_type": "VAEDecode", "inputs": {"samples": ["6", 0], "vae": ["1", 2]}},
        "8": {"class_type": "SaveImage", "inputs": {"images": ["7", 0], "filename_prefix": prefix}},
    }
    if j["pose"]:
        G.update({
            "10": {"class_type": "ControlNetLoader", "inputs": {"control_net_name": CONTROLNET["openpose"]}},
            "11": {"class_type": "LoadImage", "inputs": {"image": f"{POSE_DIR}/{j['pose']}.png"}},
            "12": {"class_type": "ControlNetApplyAdvanced", "inputs": {
                "positive": ["3", 0], "negative": ["4", 0], "control_net": ["10", 0], "image": ["11", 0],
                "strength": 0.8, "start_percent": 0.0, "end_percent": 0.7, "vae": ["1", 2]}},
        })
        G["6"]["inputs"]["positive"], G["6"]["inputs"]["negative"] = ["12", 0], ["12", 1]
    if j["kind"] == "full" and not (j["pose"] or "").endswith(("back", "away")):   # small faces: run the face detailer with the identity prompt
        det = ", ".join(dict.fromkeys(split(b.project["prompt"]["quality_pos"]) + split(b.character(cid)["detailer"]["tags"])
                                      + split(j["expr"][1])))
        G.update({
            "9": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": det}},
            "40": {"class_type": "UltralyticsDetectorProvider", "inputs": {"model_name": "bbox/face_yolov8m.pt"}},
            "41": {"class_type": "FaceDetailer", "inputs": {
                "image": ["7", 0], "model": ["1", 0], "clip": ["2", 0], "vae": ["1", 2],
                "guide_size": 768, "guide_size_for": True, "max_size": 1024, "seed": j["seed"], "steps": 20,
                "cfg": g["cfg"], "sampler_name": g["sampler"], "scheduler": g["scheduler"],
                "positive": ["9", 0], "negative": ["4", 0], "denoise": 0.35, "feather": 5,
                "noise_mask": True, "force_inpaint": True, "bbox_threshold": 0.5, "bbox_dilation": 10,
                "bbox_crop_factor": 3.0, "sam_detection_hint": "center-1", "sam_dilation": 0, "sam_threshold": 0.93,
                "sam_bbox_expansion": 0, "sam_mask_hint_threshold": 0.7, "sam_mask_hint_use_negative": "False",
                "drop_size": 10, "bbox_detector": ["40", 0], "wildcard": "", "cycle": 1,
                "inpaint_model": False, "noise_mask_feather": 20, "tiled_encode": False, "tiled_decode": False}},
        })
        G["8"]["inputs"]["images"] = ["41", 0]
    return G


def caption_tags(b, cid, j, variant=None):
    """Trigger + the varying tags (outfit with its colors, expression, framing, pose, scene)."""
    c = b.character(cid)
    v = c["variants"].get(variant or c["variants"]["default"], {})
    trigger = ((v.get("lora") or {}).get("trigger")) or cid
    o = c["outfits"][j["outfit"]]
    outfit = o["tags"].format_map(j["colors"])
    tags = visible(outfit, j["kind"]) + split(j["expr"][1]) + split(j["frame"]) + split(POSE_TAGS.get(j["pose"], "")) + split(j["scene"])
    tags = [re.sub(r"^\((.*):[\d.]+\)$", r"\1", t) for t in tags]       # drop prompt weights
    gender = [t for t in split(c["identity"]["tags"]) if t in ("1boy", "1girl")]
    return ", ".join(dict.fromkeys([trigger] + gender + ["solo"] + tags))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["plan", "queue", "caption"])
    ap.add_argument("character")
    ap.add_argument("folder", nargs="?")
    ap.add_argument("--variant")
    ap.add_argument("--only", default="full,upper,face,views")
    ap.add_argument("--seed-base", type=int, default=6000)
    ap.add_argument("--ids", help="only these job numbers, e.g. 0,4,11 (re-rolls with --seed-base)")
    a = ap.parse_args()
    b = Bank(BANK_ROOT)
    js = [j for j in jobs(b, a.character, a.variant, a.seed_base) if j["group"] in a.only.split(",")]
    if a.ids:
        js = [j for j in js if int(j["name"][:2]) in {int(x) for x in a.ids.split(",")}]
    raw = os.path.join(ROOT, "output", "dataset_raw", a.character)
    if a.mode == "plan":
        for j in js:
            print(j["name"], j["seed"], j["colors"], "|", caption_tags(b, a.character, j, a.variant))
    elif a.mode == "queue":
        os.makedirs(raw, exist_ok=True)
        mpath = os.path.join(raw, "manifest.json")
        man = json.load(open(mpath, encoding="utf-8")) if os.path.isfile(mpath) else {}
        for j in js:
            asm, neg, _ = prompts(b, a.character, j, a.variant)
            r = queue(graph(b, a.character, j, a.variant))
            man[f"{j['name']}_s{j['seed']}"] = dict(j, pos=asm["pos"], neg=neg,
                                                   caption=caption_tags(b, a.character, j, a.variant))
            print(j["name"], j["seed"], r.get("node_errors") or "ok")
        json.dump(man, open(mpath, "w", encoding="utf-8"), indent=1)
    elif a.mode == "caption":                     # folder = curated images; match each file to its manifest entry
        man = json.load(open(os.path.join(raw, "manifest.json"), encoding="utf-8"))
        n = 0
        for f in sorted(os.listdir(a.folder)):
            if not f.lower().endswith(".png"):
                continue
            key = next((k for k in sorted(man, key=len, reverse=True) if f.startswith(k)), None)
            if not key:
                print("no manifest entry:", f); continue
            open(os.path.join(a.folder, f[:-4] + ".txt"), "w", encoding="utf-8").write(man[key]["caption"])
            n += 1
        print("captions written:", n)


if __name__ == "__main__":
    main()
