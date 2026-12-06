"""Recipes for the Comic Studio app: small requests -> ComfyUI API graphs. The app posts the graph to /prompt itself."""
import os

import numpy as np
import re as _re
import sys

sys.path.insert(0, os.path.dirname(__file__))
from bank import Bank          # noqa: E402
from creator import BANK_ROOT, CONTROLNET   # noqa: E402

POSE_DIR_REL = "comic_poses/single"          # relative to input/
MATTING_MODEL = "birefnet-matting.safetensors"   # models/background_removal (ZhengPeng7/BiRefNet_HR-matting, MIT)
from paths import INPUT_DIR  # noqa: E402


POSE_STD = (896, 1152)          # the pose library frame (figure 1000 px tall), = the "portrait" render size


def _pose_frame(pose):
    """Render size for a pose whose skeleton frame is not the standard one (headroom for raised hands, wide frames for
    lying poses): same pixel count as 896 x 1152, same proportions as the frame, multiples of 64. None = standard."""
    from PIL import Image as _I
    p = os.path.join(INPUT_DIR, "comic_poses", "single", f"{pose}.png")
    if not os.path.isfile(p):
        return None
    w, h = _I.open(p).size
    if (w, h) == POSE_STD:
        return None
    a = POSE_STD[0] * POSE_STD[1]
    rw = max(512, round((a * w / h) ** 0.5 / 64) * 64)
    rh = max(512, round((a * h / w) ** 0.5 / 64) * 64)
    return rw, rh


def _turned_pose(pose, face):
    """Turned poses face image-left as drawn; '<pose>_right' faces image-right (poses.py mirror())."""
    if face not in ("left", "right"):
        return pose
    base = pose[:-6] if pose.endswith("_right") else pose
    if base.startswith("my_") and not os.path.isfile(os.path.join(INPUT_DIR, "comic_poses", "single", f"{base}_right.png")):
        return pose                              # your own poses keep their skeleton; the face direction is a tag
    if not os.path.isfile(os.path.join(INPUT_DIR, "comic_poses", "single", f"{base}_right.png")):
        base = "standing_three_quarter"          # front-facing poses can't turn
    return f"{base}_right" if face == "right" else base


# camera direction around a character (BACKLOG 45, the camera gizmo): 0 = front, then the camera walks to the
# character's right side (1-3: the figure faces image-right), 4 = back, 5-7: the figure faces image-left. Same 8 positions as the
# multiple-angles LoRA (TURN_AZ). kind -> view of the standing poses + tags.
TURN_KIND = ["front", "quarter", "side", "backq", "back", "backq", "side", "quarter"]
TURN_TAGS = {"front": "", "quarter": "three-quarter view", "side": "from side, profile",
             "backq": "(from behind:1.5), (back:1.2), (facing away:1.1), three-quarter view, (looking over shoulder:1.2), (looking to the side:1.2), head turned",   # head over the shoulder (2026-12-06)
             "back": "(from behind:1.5), (facing away:1.3), back, back of head, (faceless:0.6)"}
# back views fight the character's front-facing tags (eyes, lips, glasses) and LoRA: push them away in the negative
TURN_NEG = {"backq": "(looking at viewer:1.4), (facing viewer:1.3), front view, (collarbone:1.3), (neckline:1.2), chest, cleavage",
            "back": "(looking at viewer:1.5), (facing viewer:1.4), front view, face, eyes, looking back"}
# "Soften body" (layer option, on by default): back views tend to dwell on the bottom and inner thighs
TURN_SOFT_NEG = ("(ass focus:1.4), (ass:1.2), (thigh gap:1.3), (inner thighs:1.2), (thick thighs:1.2), (muscular legs:1.2), "
                 "(defined calves:1.2), (toned legs:1.1), skindentation, (shiny skin:1.1)")
# lighter for the back three-quarter: the full list also undid the head turn (2026-12-06 test)
TURN_SOFT_NEG_Q = "(ass focus:1.2), ass, thigh gap, inner thighs, muscular legs, defined calves, skindentation"
STAND_VIEW = {"front": "standing_front", "quarter": "standing_three_quarter", "side": "standing_side",
              "backq": "standing_back", "back": "standing_back"}


def _turn(pose, az):
    """Pose + camera direction -> (pose file, face, view tags, ControlNet strength factor). The standing poses have a
    skeleton per view; poses with a mirrored _right skeleton use it for quarter / side views; any other pose keeps its own
    skeleton with weaker guidance so the view tags can turn the body (a front skeleton would fight "from behind")."""
    kind, side = TURN_KIND[int(az) % 8], ("right" if 1 <= int(az) % 8 <= 3 else "left" if int(az) % 8 >= 5 else "none")
    base = pose[:-6] if pose.endswith("_right") else pose
    if base in STAND_VIEW.values():
        p = STAND_VIEW[kind]
        if side == "right" and kind in ("quarter", "side"):
            p += "_right"
        return p, "none", TURN_TAGS[kind], 1.0
    turned = os.path.isfile(os.path.join(INPUT_DIR, "comic_poses", "single", f"{base}_right.png"))
    if kind in ("quarter", "side") and turned:  # drawn facing image-left, _right = mirrored
        return (f"{base}_right" if side == "right" else base), side, TURN_TAGS[kind], 1.0
    if kind == "front":
        return base, "none", "", 1.0
    return base, side if kind in ("quarter", "side") else "none", TURN_TAGS[kind], 0.6   # own frontal skeleton, tags lead


# camera angle buckets (Panel mode: the view's camera height + where the character stands) -> tags, and how much the
# front-view pose skeleton may still steer (a frontal skeleton fights a strong high/low angle)
ANGLES = {"above": ("from above", 0.65, 0.6), "above_steep": ("(from above:1.3), foreshortening", 0.45, 0.45),
          "below": ("from below", 0.65, 0.6), "below_steep": ("(from below:1.3), foreshortening", 0.45, 0.45)}


def _composed(character, composed):
    """A layer's composed outfit (BACKLOG 40): [{v, color}] -> {pos: "red hat, black vest, ...", neg, loras}."""
    import library as lib
    try:
        gender = lib.gender_of(lib.get_asset("character", character))
    except (KeyError, ValueError):
        gender = "female"
    return lib.composed_outfit([p for p in composed or [] if p.get("v")], gender)


def _composed_tags(character, composed):
    return _composed(character, composed)["pos"]


def _chain_loras(G, node, loras, tag="cw"):
    """Put LoraLoaders after G[node] (a node whose outputs 0, 1 are MODEL, CLIP): the original moves to <node>_<tag>0
    and the last loader takes the id `node`, so everything that used `node` now gets the LoRAs too."""
    if not loras:
        return
    G[f"{node}_{tag}0"] = G.pop(node)
    src = f"{node}_{tag}0"
    for i, l in enumerate(loras):
        nid = node if i == len(loras) - 1 else f"{node}_{tag}{i + 1}"
        w = float(l.get("weight", 0.8))
        G[nid] = {"class_type": "LoraLoader", "inputs": {"model": [src, 0], "clip": [src, 1], "lora_name": l["file"],
                                                         "strength_model": w, "strength_clip": w}}
        src = nid


def character_layer(character, outfit=None, colors="", pose="standing_front", face="none", seed=1, tags="",
                    face_detail=True, items="(inventory)", prefix="comic_studio/layers/char", angle="", composed=None, turn=None, soft=True):
    """One character, full body, plain background, in a library pose -> RGBA image (alpha = exact silhouette).
    turn: camera direction 0-7 around the character (TURN_KIND; replaces face), None = use face.
    soft: back views get TURN_SOFT_NEG (less bottom / inner-thigh definition).
    angle: "" | above | above_steep | below | below_steep (camera angle on this character, see ANGLES).
    composed: [{v, color}] = an outfit composed on the layer instead of a bank outfit (library.wardrobe entries)."""
    b = Bank(BANK_ROOT)
    import yaml
    cw = _composed(character, composed) if composed else None
    if cw:
        outfit, colors = "(none)", ""
        tags = ", ".join(t for t in (cw["pos"], tags) if t)
    ttag, cn_k, tneg, mirror = "", 1.0, "", False
    if turn is not None and str(turn) != "" and int(turn) % 8 == 5:
        turn, mirror = 3, True                      # back three-quarter facing left = the facing-right one, mirrored
    if turn is not None and str(turn) != "":
        pose, face, ttag, cn_k = _turn(pose, turn)
        kind = TURN_KIND[int(turn) % 8]
        soft_neg = TURN_SOFT_NEG if kind == "back" else TURN_SOFT_NEG_Q if kind == "backq" else ""
        tneg = ", ".join(t for t in (TURN_NEG.get(kind, ""), soft_neg if soft else "") if t)
        if kind == "back":
            face_detail = False                     # no face to fix; the face pass would paint one on the hair
    else:
        pose = _turned_pose(pose, face)
    pose_tags = (yaml.safe_load(open(os.path.join(BANK_ROOT, "poses", "single.yaml"), encoding="utf-8")) or {}).get(pose, "")
    look = "looking to the side" if face in ("left", "right") else ""
    atag, cn_str, cn_end = ANGLES.get(angle or "", ("", 0.8, 0.7))
    cn_str = round(cn_str * cn_k, 2)
    extra = ", ".join(t for t in (atag, ttag, pose_tags, look, tags, "soft lighting, neutral lighting") if t)
    G = {
        "1": {"class_type": "ComicPanelSettings", "inputs": {"aspect": "portrait"}},
        "2": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ["1", 0]}},
        "3": {"class_type": "ComicCharacter", "inputs": {
            "character": character, "variant": "(default)", "outfit": outfit or "(default)", "form": "(none)",
            "ref_image": "face", "solo": True, "quality_tags": True, "full_body": True, "simple_background": True,
            "items": items if items is not None else "(inventory)", "item_states": "", "extra_tags": extra,
            "outfit_colors": colors or ""}},
        "4": {"class_type": "ComicApplyLoraStack", "inputs": {"model": ["2", 0], "clip": ["2", 1], "lora_stack": ["3", 3]}},
        "5": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["4", 1], "stop_at_clip_layer": ["1", 7]}},
        "6": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["5", 0], "text": ["3", 0]}},
        "7": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["5", 0], "text": ["3", 1]}},
        "8": {"class_type": "EmptyLatentImage", "inputs": {"width": ["1", 1], "height": ["1", 2], "batch_size": 1}},
        "cn1": {"class_type": "ControlNetLoader", "inputs": {"control_net_name": CONTROLNET["openpose"]}},
        **({} if not _pose_frame(pose) else {"8": {"class_type": "EmptyLatentImage", "inputs": {
            "width": _pose_frame(pose)[0], "height": _pose_frame(pose)[1], "batch_size": 1}}}),
        "cn0": {"class_type": "LoadImage", "inputs": {"image": f"{POSE_DIR_REL}/{pose}.png"}},
        "cn2": {"class_type": "ControlNetApplyAdvanced", "inputs": {"positive": ["6", 0], "negative": ["7", 0],
                "control_net": ["cn1", 0], "image": ["cn0", 0], "strength": cn_str, "start_percent": 0.0,
                "end_percent": cn_end, "vae": ["2", 2]}},
        "9": {"class_type": "KSampler", "inputs": {"model": ["4", 0], "positive": ["cn2", 0], "negative": ["cn2", 1],
              "latent_image": ["8", 0], "seed": int(seed), "steps": ["1", 3], "cfg": ["1", 4], "sampler_name": ["1", 5],
              "scheduler": ["1", 6], "denoise": 1.0}},
        "10": {"class_type": "VAEDecode", "inputs": {"samples": ["9", 0], "vae": ["2", 2]}},
    }
    neg_add = ", ".join(t for t in ((cw or {}).get("neg", ""), tneg) if t)
    if neg_add:                                   # the clothes' own negatives (e.g. "coat hanger") + back-view negatives
        G["7n"] = {"class_type": "StringConcatenate", "inputs": {"string_a": ["3", 1], "string_b": neg_add, "delimiter": ", "}}
        G["7"]["inputs"]["text"] = ["7n", 0]
    if cw:
        _chain_loras(G, "4", cw["loras"])           # trained clothing LoRAs after the character's own
    img = ["10", 0]
    sides = b.character(character).get("sides") or []
    if mirror and not sides:                        # characters with one-sided marks keep the unmirrored render
        G["mir"] = {"class_type": "ImageFlip", "inputs": {"image": img, "flip_method": "y-axis: horizontally"}}
        img = ["mir", 0]
    if face_detail:
        G.update({
            "fd": {"class_type": "UltralyticsDetectorProvider", "inputs": {"model_name": "bbox/face_yolov8m.pt"}},
            "11": {"class_type": "FaceDetailer", "inputs": {
                "image": img, "model": ["4", 0], "clip": ["5", 0], "vae": ["2", 2], "positive": ["6", 0], "negative": ["7", 0],
                "bbox_detector": ["fd", 0], "guide_size": 768, "guide_size_for": True, "max_size": 1024, "seed": int(seed),
                "steps": 20, "cfg": 5.0, "sampler_name": "euler_ancestral", "scheduler": "karras", "denoise": 0.4,
                "feather": 5, "noise_mask": True, "force_inpaint": True, "bbox_threshold": 0.5, "bbox_dilation": 10,
                "bbox_crop_factor": 3.0, "sam_detection_hint": "center-1", "sam_dilation": 0, "sam_threshold": 0.93,
                "sam_bbox_expansion": 0, "sam_mask_hint_threshold": 0.7, "sam_mask_hint_use_negative": "False",
                "drop_size": 10, "wildcard": "", "cycle": 1, "inpaint_model": False, "noise_mask_feather": 20,
                "tiled_encode": False, "tiled_decode": False}},
        })
        img = ["11", 0]
    if sides:                                    # one-sided details (e.g. a mechanical left arm), in this pose
        img = _side_passes(G, img, sides, ["cn0", 0], ["4", 0], ["5", 0], ["2", 2], ["7", 0], ["3", 0], "1", seed,
                           b.project["prompt"]["quality_pos"], True)
    # cut-out: BiRefNet HR-matting via ComicRemoveBackground (core ComfyUI loader, 2048 px) (soft hair edges, gaps between strands transparent).
    # JoinImageWithAlpha uses alpha = 1 - mask, so it gets the inverted mask (= 1 - foreground).
    G.update({
        "fv": {"class_type": "ComicFreeVRAM", "inputs": {"image": img}},             # matting needs ~3.8 GB of VRAM
        "rb": {"class_type": "ComicRemoveBackground", "inputs": {"image": ["fv", 0], "model": MATTING_MODEL}},
        "rgba": {"class_type": "JoinImageWithAlpha", "inputs": {"image": img, "alpha": ["rb", 2]}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["rgba", 0], "filename_prefix": prefix}},
    })
    from creator import route_assets
    return {"prompt": route_assets(G), "output_node": "out", "pose_used": pose}


RECIPES = {"character_layer": character_layer}


def _compose_people(b, layers, W):
    """Who is in the panel, for the compose prompt: [(layer index, name, where)] of characters and creatures, biggest
    (nearest) first."""
    import library as LIB
    out = []
    for i, l in enumerate(layers):
        if l.get("crowd") or l.get("full"):
            continue
        if l.get("creature"):
            try: name = LIB.get_asset("creature", l["creature"]).get("name") or l["creature"]
            except Exception: name = l["creature"]
            name = f"the {name}"
        elif l.get("pair_chars"):
            name = " and ".join(b.character(c["character"]).get("name", c["character"]) for c in l["pair_chars"])
        else:
            try: name = b.character(l["character"]).get("name", l["character"])
            except Exception: name = l.get("character", "a person")
        out.append([i, name, float(l["x"]), float(l["h"])])
    xs = sorted(o[2] for o in out)
    for o in out:                                  # left/right by order among the people, not by the plate's thirds
        r = xs.index(o[2])
        o[2] = ("alone" if len(xs) == 1 else "on the left" if r == 0 else "on the right" if r == len(xs) - 1
                else "second from the left" if r == 1 and len(xs) > 3 else "in the middle")
    return sorted((tuple(o) for o in out), key=lambda t: -t[3])


SHADOW_TXT = {"soft": " Keep shadows soft and light.", "normal": "", "strong": " Use strong, dramatic cast shadows."}
SHADOW_KEEP = {"soft": 0.45, "normal": 0.8, "strong": 1.0}      # share of Qwen's new darkening kept outside the people


def _compose_graph(G, b, layers, W, H, compose, seed):
    """Qwen-Image-Edit passes on the placed layout ["pl", 0]: pass 1 blends everyone into one illustration and applies
    the panel's action text; with more than 2 people, later passes restore the identity of the next ones (2 references
    per pass, max 3 passes). keep_background: only the people + a margin around them change. Returns the image link."""
    import json
    from qwen_edit import edit_graph
    people = _compose_people(b, layers, W)
    text = (compose.get("text") or "").strip().rstrip(".")
    for i, name, where, _ in people:               # Qwen does not know names: tag each first mention with a position
        for cand in (name, name.split(" ")[0].removeprefix("the ")):
            m = _re.search(r"\b" + _re.escape(cand) + r"\b", text, _re.I) if cand and where != "alone" else None
            if m:
                text = text[:m.end()] + f" (the person {where})" + text[m.end():]
                break
    img = ["pl", 0]
    ref_txt = ""
    sc = (1024 * 1024 / (W * H)) ** 0.5                       # ~1 MP, same proportions, multiples of 16
    size = (max(16, round(W * sc / 16) * 16), max(16, round(H * sc / 16) * 16))
    restore = bool(compose.get("restore", False))       # experimental: sharper identities, but Qwen may reframe
    groups = [[]] + ([people[i:i + 2] for i in range(0, len(people), 2)][:3] if restore else [])
    for n, grp in enumerate(groups):
        k = lambda x: f"cp{n}{x}"
        refs = []
        for j, (i, name, where, _) in enumerate(grp):
            G[k(f"r{j}")] = {"class_type": "ComicStudioLayer", "inputs": {"subfolder": layers[i]["subfolder"],
                             "filename": layers[i]["filename"], "background": 1.0}}
            refs.append(([k(f"r{j}"), 0], f"the person {where} ({name}) is the one shown in image {j + 2}"))
        who = "; ".join(r[1] for r in refs)
        if n == 0 and compose.get("ref"):              # a Library picture for the scene (the sword, the creature...)
            import library as LIB
            rk, rid = str(compose["ref"]).split("/", 1)
            ra = LIB.get_asset(rk, rid)
            if ra.get("preview"):
                G[k("ra")] = {"class_type": "ComicAssetImage", "inputs": {"kind": rk, "asset_id": rid, "file": ra["preview"]}}
                refs.append(([k("ra"), 0], ""))
                ref_txt = (f" Image 2 shows the {rk} that appears in this scene ({ra.get('name') or rid}): draw it exactly like "
                           "image 2 (design, shape, colors).")
        if n == 0:
            n_people = len(people)
            prompt = ((f"{text[0].upper() + text[1:]}. " if text else "") +
                      "Blend the pasted characters into the scene so the picture looks drawn as one illustration: "
                      "match the scene's lighting and perspective, add natural contact shadows, remove cut-out edges. "
                      f"There are exactly {n_people} {'person' if n_people == 1 else 'people'}; do not add anyone. "
                      "Keep everyone's face, hairstyle, hair color, clothes and colors" +
                      ("" if text else ", pose") + ", place and size, and keep the background and art style unchanged." +
                      (ref_txt if refs else "") + SHADOW_TXT.get(compose.get("shadows") or "normal", ""))
        else:
            prompt = ("In image 1, " + who + ". Fix only these characters so their face, hair, "
                      "clothes and colors match their reference exactly. Change nothing else: same poses, places, "
                      "sizes, background, lighting and art style.")
        G.update(edit_graph(prompt, img, refs[0][0] if refs else None, refs[1][0] if len(refs) > 1 else None,
                            prefix="comic_studio/panels/compose", seed=int(seed) + n, steps=int(compose.get("steps") or 8), ids=k("q"), size=size))
        del G[k("q") + "33"]
        G[k("sz")] = {"class_type": "ImageScale", "inputs": {"image": [k("q") + "32", 0], "upscale_method": "lanczos",
                                                             "width": W, "height": H, "crop": "disabled"}}
        img = [k("sz"), 0]
    keep = compose.get("keep_background")
    if keep is None:                               # default: keep it for a pure blend; with an action poses move
        keep = not text
    if keep:
        grow = max(8, int(H * 0.05))
        G["cpm"] = {"class_type": "ComicGrowMaskBlur", "inputs": {"mask": ["pl", 1], "expand": grow,
                    "tapered_corners": True, "blur_radius": grow * 0.5, "fill_holes": True}}
        G["cpx"] = {"class_type": "ImageCompositeMasked", "inputs": {"destination": ["loc", 3], "source": img, "x": 0, "y": 0,
                    "resize_source": False, "mask": ["cpm", 0]}}
        img = ["cpx", 0]
    keep_sh = SHADOW_KEEP.get(compose.get("shadows") or "normal", 0.8)
    if keep_sh < 1.0:                              # limit how much darker Qwen made things outside the people
        G.update({"psd": {"class_type": "UltralyticsDetectorProvider", "inputs": {"model_name": "segm/person_yolov8m-seg.pt"}},
                  "psm": {"class_type": "SegmDetectorCombined_v2", "inputs": {"segm_detector": ["psd", 1], "image": img,
                          "threshold": 0.4, "dilation": 4}},
                  "shl": {"class_type": "ComicShadowLimit", "inputs": {"image": img, "layout": ["pl", 0], "people": ["psm", 0],
                          "strength": keep_sh}}})
        img = ["shl", 0]
    named = [dict(l, name=nm) for l, nm in zip(layers, [next((p[1] for p in people if p[0] == i), "") for i in range(len(layers))])]
    G["cck"] = {"class_type": "ComicColorCheck", "inputs": {"image": img, "layers_json": json.dumps(
        [{k2: v for k2, v in l.items() if k2 in ("subfolder", "filename", "x", "y", "h", "flip", "lean", "full", "figures", "name")} for l in named]),
        "threshold": 18.0}}
    G["cpv"] = {"class_type": "ComicFreeVRAM", "inputs": {"image": ["cck", 0]}}        # Qwen out, SDXL (faces) in
    return ["cpv", 0]


def _detail_prompt(b, l):
    """Face / hand pass prompt for a character layer: the bank prompt (same as ComicCharacter), plus the camera angle
    the layer was rendered with; when the layer's look comes from an instruction edit (new outfit...), the bank outfit's
    tags are left out so the detail pass does not paint the old clothes back around the face and hands."""
    sp = lambda t: [x.strip() for x in str(t or "").split(",") if x.strip()]
    if l.get("composed"):                        # composed on the layer: no bank outfit, its own clothes
        cw = _composed(l["character"], l["composed"])
        a = b.assemble(l["character"], outfit="(none)", solo=True, quality=True,
                       extra=", ".join(t for t in (cw["pos"], l.get("tags", "")) if t))
        pos = sp(a["pos"])
        atag = ANGLES.get(l.get("angle") or "", ("",))[0]
        return ", ".join(pos + ([atag] if atag else [])), ", ".join(t for t in (a["neg"], cw["neg"]) if t)
    colors = dict(x.split("=", 1) for x in sp(l.get("colors")) if "=" in x)
    a = b.assemble(l["character"], outfit=l.get("outfit") or None, extra=l.get("tags", ""), solo=True, quality=True,
                   colors={k.strip(): v.strip() for k, v in colors.items()})
    pos = sp(a["pos"])
    if l.get("edited"):
        o = ((b.character(l["character"]).get("outfits") or {}).get(a.get("outfit")) or {})
        slots = {k: (v[0] if isinstance(v, list) and v else v) for k, v in (o.get("colors") or {}).items()}
        slots.update({k.strip(): v.strip() for k, v in colors.items()})
        try:
            drop = set(sp(str(o.get("tags") or "").format_map(slots)))
        except (KeyError, ValueError):
            drop = set(sp(o.get("tags")))
        pos = [t for t in pos if t not in drop]
    atag = ANGLES.get(l.get("angle") or "", ("",))[0]
    if atag:
        pos.append(atag)
    return ", ".join(pos), a["neg"]


def make_panel(location, layers, view=None, lighting=None, seed=1, integrate_denoise=0.4, finish=True,
               prefix="comic_studio/panels/panel", crop=None, compose=None, bw=None, hands=True, plate=None):
    """Compose rendered character layers on the location plate (defringe + contact/ambient shadows), repaint a band
    along the outlines and under the feet against the plate (integrate), then 2x + each face with its own LoRA.
    layers: back-to-front list of {subfolder, filename, x, y (feet, plate px), h (silhouette px), flip, character,
    outfit, tags}.
    compose: {"text": what happens (optional), "keep_background": True} -> Qwen-Image-Edit blends the layout into one
    illustration (characters can touch, sit, hold each other) instead of the SDXL edge repaint."""
    import json
    from creator import route_assets
    b = Bank(BANK_ROOT)
    p = b.project["prompt"]
    L = b.assemble_location(location, view, lighting)
    import objects as OB                             # hide people behind the location's objects (when found)
    ldir = os.path.join(BANK_ROOT, "locations", location)
    aocc = area_occ(plate) if plate else None        # prompt areas: the painted copy's objects (added things hide too)
    for l in layers:
        if l.get("occlude", True) and "occ" not in l:
            o = OB.occ_spec(ldir, L["view"], l.get("y", 0), l.get("figures") if l.get("full") else None, area=aocc)
            if o:
                if l.get("seat_n"):                    # a sitter's own seat never covers them
                    o["hide"] = list(o.get("hide", [])) + [int(l["seat_n"])]
                l["occ"] = o
    geo = json.dumps([{k: l[k] for k in ("subfolder", "filename", "x", "y", "h", "flip", "lean", "full", "figures", "occ") if k in l}
                      for l in layers])
    G = {
        "set": {"class_type": "ComicPanelSettings", "inputs": {"aspect": "portrait"}},
        "ck": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ["set", 0]}},
        "cl": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["ck", 1], "stop_at_clip_layer": ["set", 7]}},
        "loc": {"class_type": "ComicLocation", "inputs": {"location": location, "view": L["view"], "lighting": L["lighting"]}},
        "pl": {"class_type": "ComicPlaceLayers", "inputs": {"plate": ["loc", 3], "layers_json": geo, "shadow_strength": 1.0}},
        # integrate: repaint only the outline band + feet zones, against the real plate
        "ip": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text":
               f"{p['quality_pos']}, {L['pos']}, people standing in the scene, soft shadows on the floor, seamless, "
               "consistent lighting, clean lineart"}},
        "in": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text":
               f"{p['quality_neg']}, white outline, white halo, glow, white border, sticker, cutout, pasted, floating"}},
        "ie": {"class_type": "VAEEncode", "inputs": {"pixels": ["pl", 0], "vae": ["ck", 2]}},
        "im": {"class_type": "SetLatentNoiseMask", "inputs": {"samples": ["ie", 0], "mask": ["pl", 2]}},
        "ik": {"class_type": "KSampler", "inputs": {"model": ["ck", 0], "positive": ["ip", 0], "negative": ["in", 0],
               "latent_image": ["im", 0], "seed": int(seed), "steps": ["set", 3], "cfg": ["set", 4],
               "sampler_name": ["set", 5], "scheduler": ["set", 6], "denoise": float(integrate_denoise)}},
        "id": {"class_type": "VAEDecode", "inputs": {"samples": ["ik", 0], "vae": ["ck", 2]}},
        "ix": {"class_type": "ImageCompositeMasked", "inputs": {"destination": ["pl", 0], "source": ["id", 0], "x": 0, "y": 0,
               "resize_source": False, "mask": ["pl", 2]}},
    }
    img = ["ix", 0]
    if compose:                                      # Qwen compose replaces the edge repaint
        for n in ("ip", "in", "ie", "im", "ik", "id", "ix"):
            G.pop(n)
        from PIL import Image as _I
        W, H = _I.open(L["plate"]).size
        img = _compose_graph(G, b, layers, W, H, compose, seed)
    if finish:
        G.update({
            "u1": {"class_type": "UpscaleModelLoader", "inputs": {"model_name": b.project["upscale_model"]}},
            "u2": {"class_type": "ImageUpscaleWithModel", "inputs": {"upscale_model": ["u1", 0], "image": img}},
            "u3": {"class_type": "ImageScaleBy", "inputs": {"image": ["u2", 0], "upscale_method": "lanczos", "scale_by": 0.5}},
            "fd": {"class_type": "UltralyticsDetectorProvider", "inputs": {"model_name": "bbox/face_yolov8m.pt"}},
            "fs": {"class_type": "BboxDetectorSEGS", "inputs": {"bbox_detector": ["fd", 0], "image": ["u3", 0], "threshold": 0.5,
                   "dilation": 10, "crop_factor": 3.0, "drop_size": 10, "labels": "all"}},
        })
        img = ["u3", 0]
        passes = []                                       # (layer index, side, character settings)
        for i, l in enumerate(layers):
            if l.get("pair_chars"):                       # a pair layer: one face pass per person, left/right half
                passes += [(i, c.get("side", "all"), c) for c in l["pair_chars"]]
            elif l.get("crowd"):                          # crowd: one generic, lighter face pass for all its faces
                passes.append((i, "all", {"crowd": True}))
            elif l.get("creature"):                       # creatures: composed and blended, no face pass
                continue
            else:
                passes.append((i, "all", l))
        for j, (i, side, l) in enumerate(passes):         # back to front: nearer faces are detailed last
            k = lambda n: f"c{j}{n}"
            if l.get("crowd"):
                G.update({
                    k("po"): {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text":
                              f"{p['quality_pos']}, face, detailed eyes, background character"}},
                    k("ne"): {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text": p["quality_neg"]}},
                    k("mk"): {"class_type": "ComicLayerMask", "inputs": {"plate": ["loc", 3], "layers_json": geo, "index": i,
                              "scale": 2.0, "side": "all"}},
                    k("sg"): {"class_type": "ComicSegsByCenter", "inputs": {"segs": ["fs", 0], "mask": [k("mk"), 0], "threshold": 0.5}},
                    k("dt"): {"class_type": "DetailerForEach", "inputs": {
                        "image": img, "segs": [k("sg"), 0], "model": ["ck", 0], "clip": ["cl", 0], "vae": ["ck", 2],
                        "guide_size": 512, "guide_size_for": True, "max_size": 768, "seed": int(seed), "steps": 16, "cfg": 5.0,
                        "sampler_name": "euler_ancestral", "scheduler": "karras", "positive": [k("po"), 0],
                        "negative": [k("ne"), 0], "denoise": 0.3, "feather": 5, "noise_mask": True, "force_inpaint": True,
                        "wildcard": "", "cycle": 1}},
                })
                img = [k("dt"), 0]
                continue
            G.update({
                k("ch"): {"class_type": "ComicCharacter", "inputs": {
                    "character": l["character"], "variant": "(default)",
                    "outfit": "(none)" if l.get("composed") else l.get("outfit") or "(default)",
                    "form": "(none)", "ref_image": "face", "solo": True, "quality_tags": True, "full_body": False,
                    "simple_background": False, "items": "(inventory)", "item_states": "", "extra_tags": l.get("tags", ""),
                    "outfit_colors": "" if l.get("composed") else l.get("colors", "")}},
                k("lo"): {"class_type": "ComicApplyLoraStack", "inputs": {"model": ["ck", 0], "clip": ["ck", 1], "lora_stack": [k("ch"), 3]}},
                k("cl"): {"class_type": "CLIPSetLastLayer", "inputs": {"clip": [k("lo"), 1], "stop_at_clip_layer": ["set", 7]}},
                k("po"): {"class_type": "CLIPTextEncode", "inputs": {"clip": [k("cl"), 0], "text": _detail_prompt(b, l)[0]}},
                k("ne"): {"class_type": "CLIPTextEncode", "inputs": {"clip": [k("cl"), 0], "text": _detail_prompt(b, l)[1]}},
                k("mk"): {"class_type": "ComicLayerMask", "inputs": {"plate": ["loc", 3], "layers_json": geo, "index": i,
                          "scale": 2.0, "side": side}},
                k("sg"): {"class_type": "ComicSegsByCenter", "inputs": {"segs": ["fs", 0], "mask": [k("mk"), 0], "threshold": 0.5}},
                k("dt"): {"class_type": "DetailerForEach", "inputs": {
                    "image": img, "segs": [k("sg"), 0], "model": [k("lo"), 0], "clip": [k("cl"), 0], "vae": ["ck", 2],
                    "guide_size": 768, "guide_size_for": True, "max_size": 1024, "seed": int(seed), "steps": 20, "cfg": 5.0,
                    "sampler_name": "euler_ancestral", "scheduler": "karras", "positive": [k("po"), 0],
                    "negative": [k("ne"), 0], "denoise": 0.4, "feather": 5, "noise_mask": True, "force_inpaint": True,
                    "wildcard": "", "cycle": 1}},
            })
            if l.get("composed"):                        # trained clothing LoRAs of a composed outfit
                _chain_loras(G, k("lo"), _composed(l["character"], l["composed"])["loras"])
            img = [k("dt"), 0]
        if hands:                                     # hands: same per-character idea, after all faces
            hp = [(i, side, l, j) for j, (i, side, l) in enumerate(passes) if not l.get("crowd")]
            if hp:
                G["hd"] = {"class_type": "UltralyticsDetectorProvider", "inputs": {"model_name": "bbox/hand_yolov8s.pt"}}
                G["hs"] = {"class_type": "BboxDetectorSEGS", "inputs": {"bbox_detector": ["hd", 0], "image": img, "threshold": 0.4,
                           "dilation": 12, "crop_factor": 2.5, "drop_size": 12, "labels": "all"}}
            for i, side, l, j in hp:
                k = lambda n: f"h{j}{n}"
                pos, neg = _detail_prompt(b, l)
                G.update({
                    k("po"): {"class_type": "CLIPTextEncode", "inputs": {"clip": [f"c{j}cl", 0], "text":
                              pos + ", detailed hands, perfect hands, five fingers"}},
                    k("ne"): {"class_type": "CLIPTextEncode", "inputs": {"clip": [f"c{j}cl", 0], "text":
                              neg + ", bad hands, extra fingers, missing fingers, fused fingers, deformed hands, extra digits"}},
                    k("sg"): {"class_type": "ComicSegsByCenter", "inputs": {"segs": ["hs", 0], "mask": [f"c{j}mk", 0], "threshold": 0.5}},
                    k("dt"): {"class_type": "DetailerForEach", "inputs": {
                        "image": img, "segs": [k("sg"), 0], "model": [f"c{j}lo", 0], "clip": [f"c{j}cl", 0], "vae": ["ck", 2],
                        "guide_size": 512, "guide_size_for": True, "max_size": 768, "seed": int(seed) + 7, "steps": 20, "cfg": 5.0,
                        "sampler_name": "euler_ancestral", "scheduler": "karras", "positive": [k("po"), 0],
                        "negative": [k("ne"), 0], "denoise": 0.38, "feather": 6, "noise_mask": True, "force_inpaint": True,
                        "wildcard": "", "cycle": 1}},
                })
                img = [k("dt"), 0]
    raw = ["pl", 0]
    if crop:                                         # the panel's framing (shot / aspect), in plate px
        k = 2 if finish else 1
        x, y, w, h = (int(round(float(crop[n]))) for n in ("x", "y", "w", "h"))
        G["crop"] = {"class_type": "ImageCrop", "inputs": {"image": img, "width": w * k, "height": h * k, "x": x * k, "y": y * k}}
        G["crop_raw"] = {"class_type": "ImageCrop", "inputs": {"image": raw, "width": w, "height": h, "x": x, "y": y}}
        img, raw = ["crop", 0], ["crop_raw", 0]
    if bw:                                           # B&W manga finish; the color panel is saved next to it
        G["color"] = {"class_type": "SaveImage", "inputs": {"images": img, "filename_prefix": prefix + "_color"}}
        G["bw"] = {"class_type": "ComicScreentone", "inputs": {"image": img, **_bw_args(bw)}}
        img = ["bw", 0]
    G["out"] = {"class_type": "SaveImage", "inputs": {"images": img, "filename_prefix": prefix}}
    G["raw"] = {"class_type": "SaveImage", "inputs": {"images": raw, "filename_prefix": prefix + "_composed"}}
    if plate:                                        # this panel's painted copy of the plate (prompt areas)
        _use_plate(G, plate)
    return {"prompt": route_assets(G), "output_node": "out"}


def _use_plate(G, plate):
    """Every use of the location node's plate (output 3) -> a painted copy in output/comic_studio/areas."""
    sub = plate["subfolder"].replace("\\", "/")
    if not sub.startswith("comic_studio/areas"):
        raise ValueError("the painted plate must be in output/comic_studio/areas")
    G["lpl"] = {"class_type": "LoadImageOutput", "inputs": {"image": f"{sub}/{plate['filename']} [output]"}}
    for n in G.values():
        for k, v in n.get("inputs", {}).items():
            if v == ["loc", 3]:
                n["inputs"][k] = ["lpl", 0]


def area_mask(W, H, box=None, points=None, mask=None):
    """A prompt area as a W x H grayscale PIL mask: brush mask (data URL; white or alpha), shape points or box."""
    import base64, io
    from PIL import Image as _I, ImageDraw as _D, ImageFilter as _F
    if mask:
        raw = _I.open(io.BytesIO(base64.b64decode(mask.split(",", 1)[-1])))
        return (raw.getchannel("A") if "A" in raw.getbands() else raw.convert("L")).resize((W, H), _I.BILINEAR)
    if points:
        pts = [(max(0.0, min(W, float(x))), max(0.0, min(H, float(y)))) for x, y in points]
        if len(pts) < 3:
            raise ValueError("a shape needs at least 3 points")
    elif box:
        x0, y0, x1, y1 = [float(v) for v in box]
        pts = [(max(0.0, min(W, x)), max(0.0, min(H, y))) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    else:
        raise ValueError("no area given")
    m = _I.new("L", (W, H), 0)
    _D.Draw(m).polygon(pts, fill=255)
    return m.filter(_F.GaussianBlur(2))                   # soft edge: the repaint blends in


def area_occ(plate):
    """The objects of a panel's painted copy (made by POST /comic/api/area_objects next to it), or None."""
    import json as _j
    import folder_paths as _fp
    sub = plate["subfolder"].replace("\\", "/")
    p = os.path.join(_fp.get_output_directory(), *sub.split("/"), os.path.splitext(plate["filename"])[0] + "_objects.json")
    if not os.path.isfile(p):
        return None
    d = _j.load(open(p, encoding="utf-8"))
    d["map"] = p[:-5] + ".png"
    return d


def area_paint(location, view=None, lighting=None, image=None, box=None, points=None, mask=None, prompt="", mode="add", seed=1,
               lora=None, lora_weight=0.8):
    """Prompt areas (BACKLOG 35/49): paint one area of a panel's own copy of the location plate. image = the previous
    step's result ({subfolder, filename} in output/comic_studio/areas) or None to start from the clean plate. The area:
    points = [[x, y], ...] (a shape, plate pixels), mask = data URL PNG painted with the brush (white or alpha = area,
    any size, stretched to the plate) or box = [x0, y0, x1, y1]. mode "add" (new things, repaint 0.95) or "change"
    (what's there, 0.75). The location itself is never changed. Tested 2026-12-06: 0.75 doesn't add new objects,
    0.95 does, ~16 s each."""
    import base64, io, shutil
    import folder_paths as _fp
    from PIL import Image as _I, ImageDraw as _D, ImageFilter as _F
    b = Bank(BANK_ROOT)
    L = b.assemble_location(location, view, lighting)
    if not L["plate"]:
        raise ValueError("this location view has no picture to paint on")
    d = os.path.join(_fp.get_output_directory(), "comic_studio", "areas")
    os.makedirs(d, exist_ok=True)
    if not image:
        name = f"{location}_{L['view']}_{L['lighting']}.png"
        dst = os.path.join(d, name)
        if not os.path.isfile(dst) or os.path.getmtime(dst) < os.path.getmtime(L["plate"]):
            shutil.copy2(L["plate"], dst)
        image = {"subfolder": "comic_studio/areas", "filename": name}
    W, H = _I.open(os.path.join(_fp.get_output_directory(), image["subfolder"], image["filename"])).size
    m = area_mask(W, H, box=box, points=points, mask=mask)
    bb = m.point(lambda v: 255 if v > 127 else 0).getbbox()
    if not bb or bb[2] - bb[0] < 8 or bb[3] - bb[1] < 8:
        raise ValueError("the area is too small")
    buf = io.BytesIO(); m.save(buf, "PNG")
    neg = ""
    if not _PEOPLE.search(prompt or ""):              # the anime checkpoint likes to add a person to any empty spot
        prompt, neg = f"{prompt}, no humans", "1girl, 1boy, person, people, human, character, face"
    return inpaint(image, "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode(), prompt,
                   location=location, denoise=0.95 if mode == "add" else 0.75, seed=seed, negative=neg,
                   prefix="comic_studio/areas/area", loras=[{"file": lora, "weight": lora_weight}] if lora else None)


_PEOPLE = _re.compile(r"\b(\d*(girl|boy)s?|man|men|woman|women|person|people|child|children|kid|kids|crowd|human|"
                     r"someone|guy|lady|figure|character|customer|clerk|waiter|waitress|student|teacher)\b", _re.I)


RECIPES["make_panel"] = make_panel
RECIPES["area_paint"] = area_paint


def _bw_args(bw):
    bw = bw or {}
    return {"style": bw.get("style") or "screentone", "tones": int(bw.get("tones") or 3), "dot": float(bw.get("dot") or 6.0),
            "lines": float(0.6 if bw.get("lines") is None else bw["lines"]),
            "blacks": float(0.35 if bw.get("blacks") is None else bw["blacks"])}


def screentone_panel(subfolder, filename, bw=None, prefix="comic_studio/panels/bw"):
    """A finished panel (output/comic_studio/...) -> black & white manga version (seconds, no model)."""
    G = {"src": {"class_type": "ComicStudioLayer", "inputs": {"subfolder": subfolder, "filename": filename, "background": 1.0}},
         "bw": {"class_type": "ComicScreentone", "inputs": {"image": ["src", 0], **_bw_args(bw)}},
         "out": {"class_type": "SaveImage", "inputs": {"images": ["bw", 0], "filename_prefix": prefix}}}
    return {"prompt": G, "output_node": "out"}


RECIPES["screentone_panel"] = screentone_panel


def manga_lines_panel(subfolder, filename, fx=None, prefix="comic_studio/panels/fx"):
    """Focus or speed lines on a finished panel (seconds). fx: kind, cx, cy, clear, density, thickness, jitter, angle,
    length, color, seed, behind (True = the characters stay in front: person segmentation mask, feathered)."""
    fx = fx or {}
    g = lambda k, d: float(fx[k]) if fx.get(k) is not None else d
    G = {"src": {"class_type": "ComicStudioLayer", "inputs": {"subfolder": subfolder, "filename": filename, "background": 1.0}},
         "fx": {"class_type": "ComicMangaLines", "inputs": {"image": ["src", 0], "kind": fx.get("kind") or "focus",
                "cx": g("cx", 0.5), "cy": g("cy", 0.45), "clear": g("clear", 0.35), "density": g("density", 0.5),
                "thickness": g("thickness", 0.45), "jitter": g("jitter", 0.5), "angle": g("angle", 0.0), "length": g("length", 0.6),
                "color": fx.get("color") or "black", "seed": int(fx.get("seed") or 1)}},
         "out": {"class_type": "SaveImage", "inputs": {"images": ["fx", 0], "filename_prefix": prefix}}}
    if fx.get("behind", True):
        G.update({"sd": {"class_type": "UltralyticsDetectorProvider", "inputs": {"model_name": "segm/person_yolov8m-seg.pt"}},
                  "sm": {"class_type": "SegmDetectorCombined_v2", "inputs": {"segm_detector": ["sd", 1], "image": ["src", 0],
                         "threshold": 0.4, "dilation": 6}},
                  "sf": {"class_type": "ComicGrowMaskBlur", "inputs": {"mask": ["sm", 0], "expand": 4,
                         "tapered_corners": True, "blur_radius": 3.0,
                         "fill_holes": True}}})
        G["fx"]["inputs"]["keep"] = ["sf", 0]
    return {"prompt": G, "output_node": "out"}


RECIPES["manga_lines_panel"] = manga_lines_panel


def creature_layer(creature, seed=1, tags="", angle="", pose=""):
    """A Library creature as a cut-out panel layer: its full-body render (animal focus, white background) with the
    background removed by the same matting as character layers. pose: a creatures > Pose option id (sitting, running,
    flying...) that replaces the creature's own pose for this layer."""
    import library as LIB
    a = dict(LIB.get_asset("creature", creature))
    if pose:
        ix = LIB.index("creatures")
        pose_ids = {nid for nid, (n, par) in ix.items() if par == "pose"}
        if pose not in pose_ids:
            raise ValueError(f"unknown creature pose '{pose}'")
        a["picks"] = [p for p in a.get("picks") or [] if not (p.get("d") == "creatures" and p.get("id") in pose_ids)] + \
            [{"d": "creatures", "id": pose}]
    tags = ", ".join(x for x in (ANGLES.get(angle or "", ("",))[0], tags) if x)
    if tags:
        a["extra_tags"] = ", ".join(x for x in (a.get("extra_tags"), tags) if x)
    r = asset_render(a, "preview", seed, prefix="comic_studio/layers/creature")
    G = r["prompt"]
    img = G["out"]["inputs"]["images"]
    G.update({
        "fv": {"class_type": "ComicFreeVRAM", "inputs": {"image": img}},
        "rb": {"class_type": "ComicRemoveBackground", "inputs": {"image": ["fv", 0], "model": MATTING_MODEL}},
        "rgba": {"class_type": "JoinImageWithAlpha", "inputs": {"image": img, "alpha": ["rb", 2]}},
    })
    G["out"]["inputs"]["images"] = ["rgba", 0]
    return {"prompt": G, "output_node": "out"}


RECIPES["creature_layer"] = creature_layer


def pose_extract(image, hands=True, face=True):
    """A picture (input/<subfolder>/<name>, uploaded by the app) -> DWPose -> one skeleton per person in the pose library
    frame (ComicPoseNormalize), left to right, saved to output/comic_studio/poses/."""
    G = {
        "li": {"class_type": "LoadImage", "inputs": {"image": image}},
        "dw": {"class_type": "DWPreprocessor", "inputs": {"image": ["li", 0], "detect_hand": "enable", "detect_body": "enable",
               "detect_face": "enable", "resolution": 1024, "bbox_detector": "yolox_l.onnx",
               "pose_estimator": "dw-ll_ucoco_384_bs5.torchscript.pt", "scale_stick_for_xinsr_cn": "disable"}},
        "nz": {"class_type": "ComicPoseNormalize", "inputs": {"pose_kps": ["dw", 1], "hands": bool(hands), "face": bool(face)}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["nz", 0], "filename_prefix": "comic_studio/poses/pose"}},
    }
    return {"prompt": G, "output_node": "out"}


RECIPES["pose_extract"] = pose_extract


FIG_POS = "solo, 1other, androgynous, short grey hair, plain grey t-shirt, grey pants, white sneakers, simple design, full body"
# a plainly dressed neutral figure: "mannequin" drew display dummies and an unclothed body in the first test
FIG_NEG = "nsfw, nude, naked, nipples, cleavage, underwear, mannequin, dress form, statue, multiple people, text, watermark"
POSE_RENDER = {"tall": (896, 1152), "wide": (1152, 896), "square": (1024, 1024)}


def _figure_graph(b, tags, W, H, seed, prefix, guide=None):
    """The pose gallery's dressed neutral figure (tags = the pose) -> VAE decode node "10" (+ SaveImage "fig").
    guide: an OpenPose image link [node, slot] to follow (None = from the words only)."""
    p = b.project["prompt"]
    G = {
        "1": {"class_type": "ComicPanelSettings", "inputs": {"aspect": "portrait"}},
        "2": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ["1", 0]}},
        "5": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["2", 1], "stop_at_clip_layer": ["1", 7]}},
        "6": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["5", 0], "text":
              f"{p['quality_pos']}, {FIG_POS}, {tags}, simple background, white background"}},
        "7": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["5", 0], "text": f"{p['quality_neg']}, {FIG_NEG}"}},
        "8": {"class_type": "EmptyLatentImage", "inputs": {"width": int(W), "height": int(H), "batch_size": 1}},
        "9": {"class_type": "KSampler", "inputs": {"model": ["2", 0], "positive": ["6", 0], "negative": ["7", 0],
              "latent_image": ["8", 0], "seed": int(seed), "steps": ["1", 3], "cfg": ["1", 4], "sampler_name": ["1", 5],
              "scheduler": ["1", 6], "denoise": 1.0}},
        "10": {"class_type": "VAEDecode", "inputs": {"samples": ["9", 0], "vae": ["2", 2]}},
        "fig": {"class_type": "SaveImage", "inputs": {"images": ["10", 0], "filename_prefix": prefix}},
    }
    if guide:
        G.update({
            "cn1": {"class_type": "ControlNetLoader", "inputs": {"control_net_name": CONTROLNET["openpose"]}},
            "cn2": {"class_type": "ControlNetApplyAdvanced", "inputs": {"positive": ["6", 0], "negative": ["7", 0], "control_net": ["cn1", 0],
                    "image": guide, "strength": 0.95, "start_percent": 0.0, "end_percent": 0.8, "vae": ["2", 2]}}})
        G["9"]["inputs"]["positive"] = ["cn2", 0]; G["9"]["inputs"]["negative"] = ["cn2", 1]
    return G


def _extract_graph(G, img):
    """DWPose on a picture link -> skeleton in the pose library frame -> SaveImage "out" (output/comic_studio/poses/)."""
    G.update({
        "dw": {"class_type": "DWPreprocessor", "inputs": {"image": img, "detect_hand": "enable", "detect_body": "enable",
               "detect_face": "enable", "resolution": 1024, "bbox_detector": "yolox_l.onnx",
               "pose_estimator": "dw-ll_ucoco_384_bs5.torchscript.pt", "scale_stick_for_xinsr_cn": "disable"}},
        "nz": {"class_type": "ComicPoseNormalize", "inputs": {"pose_kps": ["dw", 1], "hands": True, "face": True}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["nz", 0], "filename_prefix": "comic_studio/poses/pose"}},
    })
    return G


def pose_sample(pose=None, seed=1, skeleton=None, tags=None):
    """Pose gallery thumbnail: the dressed neutral figure in this pose (OpenPose guide, the pose's own frame size).
    pose = a library pose id, or skeleton = {subfolder, filename} of a skeleton in output/ (Create > Pose) + tags."""
    b = Bank(BANK_ROOT)
    import yaml
    from PIL import Image as _I
    if skeleton:
        G0 = {"cn0": {"class_type": "ComicStudioLayer", "inputs": {"subfolder": skeleton["subfolder"], "filename": skeleton["filename"],
                                                               "background": 0.0}}}
        import folder_paths as _fp
        w, h = _I.open(os.path.join(_fp.get_output_directory(), skeleton["subfolder"], skeleton["filename"])).size
        a = w * h; k = (POSE_STD[0] * POSE_STD[1] / a) ** 0.5
        fr = (max(64, round(w * k / 64) * 64), max(64, round(h * k / 64) * 64))
        name = "drawn"
    else:
        tags = (yaml.safe_load(open(os.path.join(BANK_ROOT, "poses", "single.yaml"), encoding="utf-8")) or {}).get(pose, "")
        G0 = {"cn0": {"class_type": "LoadImage", "inputs": {"image": f"{POSE_DIR_REL}/{pose}.png"}}}
        fr = _pose_frame(pose) or POSE_STD
        name = pose
    G = _figure_graph(b, tags or "standing", fr[0], fr[1], seed, f"comic_studio/pose_samples/{name}", guide=["cn0", 0])
    G.update(G0)
    G["out"] = G.pop("fig")
    from creator import route_assets
    return {"prompt": route_assets(G), "output_node": "out"}


def pose_describe(text, frame="tall", seed=1):
    """Create > Pose, Describe: the figure drawn from the words (no guide) -> its skeleton (DWPose, library frame).
    Outputs: "out" = skeleton, "fig" = the figure (becomes the pose's gallery sample)."""
    b = Bank(BANK_ROOT)
    W, H = POSE_RENDER.get(frame, POSE_STD)
    G = _extract_graph(_figure_graph(b, text, W, H, seed, "comic_studio/pose_samples/new"), ["10", 0])
    from creator import route_assets
    return {"prompt": route_assets(G), "output_node": "out"}


def pose_adjust(pose, instruction, seed=1):
    """Create > Pose, Adjust: Qwen edits the pose's gallery sample by instruction ("raise her left arm") -> skeleton.
    Outputs: "out" = skeleton, "fig" = the edited figure."""
    sample = os.path.join(INPUT_DIR, "comic_poses", "samples", f"{pose}.jpg")
    if not os.path.isfile(sample):
        raise ValueError("this pose has no gallery sample yet: make its sample first (Pose gallery > Make samples)")
    from qwen_edit import edit_graph
    text = (f"{instruction.strip().rstrip('.')}. Keep the same person, clothes, art style, plain white background and "
            "full body view; only the pose changes.")
    G = edit_graph(text, "comic_poses/samples/" + f"{pose}.jpg", prefix="comic_studio/pose_samples/adjusted",
                   seed=int(seed), steps=8, ids="q", size=POSE_STD)
    G["fig"] = G.pop("q33")
    G = _extract_graph(G, ["q32", 0])
    from creator import route_assets
    return {"prompt": route_assets(G), "output_node": "out"}


RECIPES["pose_sample"] = pose_sample
RECIPES["pose_describe"] = pose_describe
RECIPES["pose_adjust"] = pose_adjust


def edit_layer(subfolder, filename, instruction, seed=1, ref_kind="", ref_id="", steps=4, keep=True, ref_layer=None,
               keep_size=False, loras=None, raw=False):
    """Qwen-Image-Edit 2511 on a rendered layer: the cut-out on white + a plain-language instruction (outfit, item,
    expression, pose...) -> a new cut-out of the same character. Optional image 2: a Library asset's picture
    (clothing, accessory, item, creature...). keep: add the "same character, full body, white background" guard.
    loras: extra Qwen LoRAs [(file, strength)]; raw: send the instruction as it is (LoRA trigger prompts)."""
    import library as LIB
    from qwen_edit import edit_graph
    instruction = (instruction or "").strip().rstrip(".")
    if not instruction:
        raise ValueError("write what to change")
    G = {"src": {"class_type": "ComicStudioLayer", "inputs": {"subfolder": subfolder, "filename": filename, "background": 1.0}}}
    img2, ref_txt = None, ""
    if ref_kind and ref_id:
        a = LIB.get_asset(ref_kind, ref_id)
        if not a.get("preview"):
            raise ValueError(f"{ref_kind} '{ref_id}' has no picture yet")
        G["ref"] = {"class_type": "ComicAssetImage", "inputs": {"kind": ref_kind, "asset_id": ref_id, "file": a["preview"]}}
        img2 = ["ref", 0]
        ref_txt = f' Image 2 shows the {ref_kind} "{a.get("name") or ref_id}": copy its design, shape and colors exactly.'
    elif ref_layer and ref_layer.get("filename"):              # another layer's render (e.g. the rider)
        G["ref"] = {"class_type": "ComicStudioLayer", "inputs": {"subfolder": ref_layer["subfolder"],
                    "filename": ref_layer["filename"], "background": 1.0}}
        img2 = ["ref", 0]
    size = None
    if keep_size:                                              # same framing as the input (the layer keeps its scale)
        from PIL import Image as _I
        import folder_paths as _fp
        W, H = _I.open(os.path.join(_fp.get_output_directory(), subfolder, filename)).size
        sc = (1024 * 1024 / (W * H)) ** 0.5
        size = (max(16, round(W * sc / 16) * 16), max(16, round(H * sc / 16) * 16))
    guard = (" Keep the same character from image 1: same face, hairstyle, body proportions and art style."
             " Full body from head to feet, nothing cut off, plain white background.") if keep else ""
    prompt = (instruction + guard) if raw else (instruction + "." + ref_txt + guard)
    G.update(edit_graph(prompt, ["src", 0], img2, None, prefix="comic_studio/layers/edit_raw", seed=int(seed),
                        steps=int(steps), ids="q", size=size, loras=loras))
    dec = ["q32", 0]
    del G["q33"]                                               # no raw save: the cut-out below is the result
    if size:
        G["qsz"] = {"class_type": "ImageScale", "inputs": {"image": dec, "upscale_method": "lanczos", "width": W, "height": H,
                    "crop": "disabled"}}
        dec = ["qsz", 0]
    G.update({
        "fv": {"class_type": "ComicFreeVRAM", "inputs": {"image": dec}},                 # Qwen out, matting in
        "rb": {"class_type": "ComicRemoveBackground", "inputs": {"image": ["fv", 0], "model": MATTING_MODEL}},
        "rgba": {"class_type": "JoinImageWithAlpha", "inputs": {"image": dec, "alpha": ["rb", 2]}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["rgba", 0], "filename_prefix": "comic_studio/layers/edit"}},
    })
    from creator import route_assets
    return {"prompt": route_assets(G), "output_node": "out", "instruction": prompt}


RECIPES["edit_layer"] = edit_layer

# camera positions of the multiple-angles LoRA (BACKLOG 45), indexed like TURN_KIND (1-3: the figure faces
# image-right). The LoRA names sides from the viewer: its "right side view" shows the figure facing image-LEFT
# (tested 2026-12-06, tests/2026-12-06_turn_lora/), hence the mirrored order.
TURN_AZ = ["front view", "front-left quarter view", "left side view", "back-left quarter view", "back view",
           "back-right quarter view", "right side view", "front-right quarter view"]
TURN_EL = {-30: "low-angle shot", 0: "eye-level shot", 30: "elevated shot", 60: "high-angle shot"}
TURN_DIST = {"close": "close-up", "medium": "medium shot", "wide": "wide shot"}


def turn_prompt(az=0, el=0, dist="wide"):
    return f"<sks> {TURN_AZ[int(az) % 8]} {TURN_EL.get(int(el), 'eye-level shot')} {TURN_DIST.get(dist, 'wide shot')}"


def turn_layer(subfolder, filename, az=0, el=0, dist="wide", seed=1, steps=4, strength=0.9, keep=False):
    """Qwen-Image-Edit 2511 + the multiple-angles LoRA: the same character seen from another camera position
    (az 0-7 = TURN_AZ, el -30 / 0 / 30 / 60 degrees, dist close / medium / wide) -> a new cut-out."""
    from qwen_edit import QWEN
    try:
        import folder_paths as _fp
        if not _fp.get_full_path("loras", QWEN["angles"].replace("/", os.sep)):
            raise ValueError("the Multiple Angles LoRA is missing: download it in Setup check (optional models)")
    except ImportError:
        pass
    r = edit_layer(subfolder, filename, turn_prompt(az, el, dist), seed=seed, steps=steps, keep=keep,
                   loras=[(QWEN["angles"], strength)], raw=True)
    return r


RECIPES["turn_layer"] = turn_layer


def inpaint(image, mask_png, prompt, character=None, outfit=None, colors="", location=None, denoise=0.6, seed=1, negative="",
            prefix="comic_studio/panels/panel", loras=None):
    """Re-render only the painted area of a panel: crop around the mask (plus context) at ~1 MP, masked SDXL repaint
    with differential diffusion (soft edges), optionally with a character's LoRA + prompt, then stitch back.
    image: {subfolder, filename} in output/comic_studio; mask_png: data URL or base64 PNG (white = repaint)."""
    import base64
    import io
    import uuid
    from PIL import Image as _I
    from creator import route_assets
    b = Bank(BANK_ROOT)
    p = b.project["prompt"]
    sub = image["subfolder"].replace("\\", "/")
    if not sub.startswith("comic_studio"):
        raise ValueError("can only inpaint images in output/comic_studio")
    data = mask_png.split(",", 1)[1] if mask_png.startswith("data:") else mask_png
    m = _I.open(io.BytesIO(base64.b64decode(data))).convert("L")
    mdir = os.path.join(INPUT_DIR, "comic_studio_masks")
    os.makedirs(mdir, exist_ok=True)
    mname = f"mask_{uuid.uuid4().hex[:12]}.png"
    m.save(os.path.join(mdir, mname))
    loc = ""
    if location:
        try:
            loc = b.assemble_location(location)["pos"]
        except Exception:
            loc = ""
    G = {
        "set": {"class_type": "ComicPanelSettings", "inputs": {"aspect": "portrait"}},
        "ck": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ["set", 0]}},
        "src": {"class_type": "LoadImageOutput", "inputs": {"image": f"{sub}/{image['filename']} [output]"}},
        "msk": {"class_type": "LoadImageMask", "inputs": {"image": f"comic_studio_masks/{mname}", "channel": "red"}},
        "crop": {"class_type": "ComicCropForInpaint", "inputs": {"image": ["src", 0], "mask": ["msk", 0], "padding": 0.6,
                                                                 "target": 1024, "min_context": 512}},
    }
    model, clip = ["ck", 0], ["ck", 1]
    if character:
        G.update({
            "ch": {"class_type": "ComicCharacter", "inputs": {
                "character": character, "variant": "(default)", "outfit": outfit or "(default)", "form": "(none)",
                "ref_image": "face", "solo": False, "quality_tags": True, "full_body": False, "simple_background": False,
                "items": "(inventory)", "item_states": "", "extra_tags": prompt, "outfit_colors": colors or ""}},
            "lo": {"class_type": "ComicApplyLoraStack", "inputs": {"model": ["ck", 0], "clip": ["ck", 1], "lora_stack": ["ch", 3]}},
        })
        model, clip = ["lo", 0], ["lo", 1]
        pos_text, neg_text = ["ch", 0], ["ch", 1]
    else:
        pos_text = ", ".join(t for t in (p["quality_pos"], prompt) if t)     # no scene tags: they paint a mini scene
        neg_text = ", ".join(t for t in (p["quality_neg"], negative) if t)
    for i, lo in enumerate(loras or []):                 # extra LoRAs (a prompt area's own: item, place or style)
        if not lo.get("file"):
            continue
        w = max(-2.0, min(2.0, float(lo.get("weight", 0.8))))
        G[f"xl{i}"] = {"class_type": "LoraLoader", "inputs": {"model": model, "clip": clip, "strength_model": w, "strength_clip": w,
                       "lora_name": str(lo["file"]).replace("/", os.sep)}}
        model, clip = [f"xl{i}", 0], [f"xl{i}", 1]
    G.update({
        "cl": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": clip, "stop_at_clip_layer": ["set", 7]}},
        "po": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text": pos_text}},
        "ne": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text": neg_text}},
        "dd": {"class_type": "DifferentialDiffusion", "inputs": {"model": model}},
        "en": {"class_type": "VAEEncode", "inputs": {"pixels": ["crop", 0], "vae": ["ck", 2]}},
        "nm": {"class_type": "SetLatentNoiseMask", "inputs": {"samples": ["en", 0], "mask": ["crop", 1]}},
        "ks": {"class_type": "KSampler", "inputs": {"model": ["dd", 0], "positive": ["po", 0], "negative": ["ne", 0],
               "latent_image": ["nm", 0], "seed": int(seed), "steps": ["set", 3], "cfg": ["set", 4],
               "sampler_name": ["set", 5], "scheduler": ["set", 6], "denoise": float(denoise)}},
        "de": {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["ck", 2]}},
        "st": {"class_type": "ComicStitchCrop", "inputs": {"image": ["src", 0], "crop": ["de", 0], "mask": ["msk", 0],
               "box": ["crop", 2], "feather": 6}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["st", 0], "filename_prefix": prefix + "_fix"}},
    })
    return {"prompt": route_assets(G), "output_node": "out"}


RECIPES["inpaint"] = inpaint


def pair_layer(pair, a, b, seed=1, prefix="comic_studio/layers/pair"):
    """Two characters drawn TOGETHER in a two-person pose (regional prompts, then each region repainted with its own
    LoRA; see regional.py), cut out with BiRefNet matting -> one RGBA layer. a = left person, b = right person:
    {character, outfit, colors}."""
    from creator import route_assets
    from regional import regional_pair_fast_graph
    def person(p):                                     # (character, outfit, colors[, composed outfit])
        if p.get("composed"):
            return (p["character"], "(none)", "", _composed(p["character"], p["composed"]))
        return (p["character"], p.get("outfit") or "(default)", p.get("colors") or "")
    ta, tb = person(a), person(b)
    G = regional_pair_fast_graph(pair=pair, seed=int(seed), a=ta, b=tb,
                                 extra="simple background, white background, soft lighting, neutral lighting",
                                 prefix=prefix + "_raw")
    img = G["svf"]["inputs"]["images"]
    G.pop("svf"); G.pop("sv", None)                       # only the cut-out is saved
    G.update({
        "fv": {"class_type": "ComicFreeVRAM", "inputs": {"image": img}},
        "rb": {"class_type": "ComicRemoveBackground", "inputs": {"image": ["fv", 0], "model": MATTING_MODEL}},
        # keep only what stands inside the pose's two body regions: a stray extra figure elsewhere is dropped
        "pu": {"class_type": "MaskComposite", "inputs": {"destination": ["pp", 1], "source": ["pp", 2], "x": 0, "y": 0,
               "operation": "add"}},
        "pg": {"class_type": "ThresholdMask", "inputs": {"mask": ["pu", 0], "value": 0.35}},   # hard: inside the regions or not
        "pk": {"class_type": "MaskComposite", "inputs": {"destination": ["rb", 1], "source": ["pg", 0], "x": 0, "y": 0,
               "operation": "multiply"}},
        "pa": {"class_type": "InvertMask", "inputs": {"mask": ["pk", 0]}},      # JoinImageWithAlpha: alpha = 1 - mask
        "rgba": {"class_type": "JoinImageWithAlpha", "inputs": {"image": img, "alpha": ["pa", 0]}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["rgba", 0], "filename_prefix": prefix}},
    })
    return {"prompt": route_assets(G), "output_node": "out"}


def pair_types():
    import yaml
    P = yaml.safe_load(open(os.path.join(BANK_ROOT, "poses", "pairs.yaml"), encoding="utf-8")) or {}
    return {"pairs": [{"id": k, "touch": bool(v.get("contact"))} for k, v in P.items()]}


RECIPES["pair_layer"] = pair_layer
RECIPES["pair_types"] = pair_types


# ---------- crowd module ----------
CROWD_POSES = {
    "mixed": [("standing_front", 3), ("standing_three_quarter", 3), ("standing_three_quarter_right", 3), ("standing_side", 1),
              ("standing_side_right", 1), ("standing_back", 1), ("walking", 2), ("walking_right", 2), ("walking_away", 1),
              ("hands_in_pockets", 2), ("arms_crossed", 1)],
    "toward": [("standing_front", 3), ("standing_three_quarter", 2), ("standing_three_quarter_right", 2), ("walking", 3),
               ("hands_in_pockets", 1)],
    "away": [("standing_back", 3), ("walking_away", 3)],
    "sideways": [("standing_side", 2), ("standing_side_right", 2), ("walking_right", 3), ("standing_three_quarter", 1),
                 ("standing_three_quarter_right", 1)],
}


def _scale_fit(b, location, view):
    """Floor perspective, same as the app (floor.scale_model: hand-set horizon and camera height included).
    Returns (model, W, H, reference height m); full-body px at floor line y = floor.body_px(model, y)."""
    import floor as _fl
    m = _fl.scale_model(b, location, view, BANK_ROOT)
    return m, m["width"], m["height"], m["reference_height_m"]


def crowd_layout(location, region, count=6, facing="mixed", style="street_casual", seed=1, view=None, groups=4, lighting=None,
                 figures=None, looks=None):
    """Positions, poses, heights and looks for a crowd inside region = [x0, y0, x1, y1] (plate px, floor area).
    Far to near order. Figures keep a depth-scaled distance from each other.
    figures + looks (one person of a split crowd): [{x, y, height_m, pose, group}] and their looks are used as given
    (sizes from the floor at y), instead of a random layout."""
    import random
    import yaml
    b = Bank(BANK_ROOT)
    import floor as _fl
    M, W, H, ref = _scale_fit(b, location, view)
    La = b.assemble_location(location, view, lighting)
    fm = _fl.floor_mask(_fl.get_floor(os.path.join(BANK_ROOT, "locations", location), La["view"], La["plate"])["points"], W, H)
    E = yaml.safe_load(open(os.path.join(BANK_ROOT, "crowd", "extras.yaml"), encoding="utf-8"))
    st = E["styles"].get(style) or next(iter(E["styles"].values()))
    com = E["common"]
    rnd = random.Random(int(seed))
    x0, y0, x1, y1 = [float(v) for v in region]
    x0, x1 = sorted((x0, x1)); y0, y1 = sorted((y0, y1))
    horizon = M["horizon_y"] if M["horizon_y"] is not None else -1e9
    y0 = max(y0, horizon + 8)
    body = lambda y: max(8.0, _fl.body_px(M, y))
    poses = CROWD_POSES.get(facing, CROWD_POSES["mixed"])
    if figures:
        out = []
        for f in figures:
            bp = body(float(f["y"])) * float(f.get("height_m", 1.7)) / ref
            out.append({"x": round(float(f["x"]), 1), "y": round(float(f["y"]), 1), "body_px": round(bp, 1), "w": round(bp * 0.30, 1),
                        "pose": f.get("pose") or "standing_front", "group": int(f.get("group", 0)),
                        "height_m": float(f.get("height_m", 1.7)), "band": 0})
        return {"figures": out, "looks": looks or [{"text": "1girl, adult, casual clothes"}], "width": W, "height": H,
                "style": style, "scene": st.get("scene", ""), "region": [x0, y0, x1, y1], "note": ""}
    def on_floor(x, y, bw):
        """Feet and both sides of the footprint, plus clearance from walls, must be floor."""
        if fm is None:
            return True
        half = bw * 0.5 + body(y) * 0.04                   # ~7 cm clearance at that depth
        for px, py in ((x, y), (x - half, y), (x + half, y), (x - half * 0.7, y - body(y) * 0.03),
                       (x + half * 0.7, y - body(y) * 0.03)):
            ix, iy = int(round(px)), int(round(py))
            if not (0 <= ix < W and 0 <= iy < H) or not fm[iy, ix]:
                return False
        return True

    figs, tries, off = [], 0, 0
    while len(figs) < int(count) and tries < 6000:
        tries += 1
        x, y = rnd.uniform(x0, x1), rnd.uniform(y0, y1)
        bw = body(y) * 0.30
        if not on_floor(x, y, bw):
            off += 1
            continue
        # occlusion-aware spacing: a figure may hide at most ~1/3 of another's width unless clearly further back
        clash = False
        for f in figs:
            ov = (bw + f["w"]) / 2 - abs(x - f["x"])            # horizontal silhouette overlap, px
            if ov <= min(bw, f["w"]) * 0.35:
                continue
            if abs(y - f["y"]) < max(body(y), body(f["y"])) * 0.30:     # about the same depth: side by side only
                clash = True; break
            # different depths: the one behind must stay visible, either beside the near one (eye-level views:
            # heads line up at the horizon) or above it (high camera)
            (ny, nb, nw), (fy, fb, fw) = sorted(((y, body(y), bw), (f["y"], body(f["y"]), f["w"])), reverse=True)
            if ov > nw * 0.30 + fw * 0.45 and ny - nb < fy - fb * 0.80:      # the far head must stay mostly visible
                clash = True; break
        if clash:
            continue
        figs.append({"x": x, "y": y, "w": bw})
    # looks: K groups, each with its own random extra
    K = max(1, min(int(groups), len(figs)))
    looks = []
    for _ in range(K):
        g = rnd.choices(com["genders"], weights=[x.get("weight", 1) for x in com["genders"]])[0]["tag"]
        male = g.startswith("1boy")
        ages = st.get("ages") or com["ages"]
        looks.append({"gender": g, "male": male, "age": rnd.choice(ages), "build": rnd.choice(com["builds"]),
                      "hair": rnd.choice(com["hair"]["male" if male else "female"]),
                      "outfit": rnd.choice(st["outfits"]["male" if male else "female"]),
                      "color": rnd.choice(st.get("colors") or com.get("colors") or [""])})
    out = []
    for i, f in enumerate(sorted(figs, key=lambda f: f["y"])):
        lk = i % K
        hm = rnd.uniform(1.68, 1.90) if looks[lk]["male"] else rnd.uniform(1.55, 1.75)
        pose = rnd.choices([p for p, _ in poses], weights=[w for _, w in poses])[0]
        bp = body(f["y"]) * hm / ref
        out.append({"x": round(f["x"], 1), "y": round(f["y"], 1), "body_px": round(bp, 1), "w": round(bp * 0.30, 1),
                    "pose": pose, "group": lk, "height_m": round(hm, 2)})
    for f in sorted(out, key=lambda f: -f["y"]):                    # near to far
        f["band"] = 0
        for g in out:
            if g["y"] > f["y"] and "band" in g and (f["w"] + g["w"]) / 2 - abs(f["x"] - g["x"]) > min(f["w"], g["w"]) * 0.15:
                f["band"] = min(2, max(f["band"], g["band"] + 1))    # at most 3 passes (~1 min each)
    note = "" if len(out) >= int(count) else (
        f"only {len(out)} of {int(count)} fit " + ("on the floor inside this area (walls + spacing): widen it, or move it "
                                                    "nearer the camera where the floor is wider" if off > tries * 0.5
                                                    else "without overlapping: widen the area"))
    if len(out) < int(count) and body(y1) > H * 0.9:          # low camera: people as tall as the picture don't fit
        cam = (M.get("camera") or {}).get("height_m")
        note = (f"only {len(out)} of {int(count)} fit: " if out else "no one fits: ") + \
            f"people here are about as tall as the whole picture ({round(body(y1))} px at the near edge" + \
            (f", camera {cam} m high" if cam else "") + "). Move the area further back, toward the horizon" + \
            (", or raise the camera height (plate > Camera height)." if cam else ".")
    return {"figures": out, "looks": looks, "width": W, "height": H, "style": style,
            "scene": st.get("scene", ""), "region": [x0, y0, x1, y1], "note": note}


def crowd_layer(location, region, count=6, facing="mixed", style="street_casual", seed=1, view=None, groups=4,
                lighting=None, prefix="comic_studio/layers/crowd", figures=None, looks=None):
    """The crowd painted INTO the real plate (a scaled crop of it; noise only in the figure regions), so the floor
    perspective fixes each person's size and the light matches. Multi-person OpenPose guide at the exact spots, a
    region prompt per look group (no LoRAs), BiRefNet matting limited to the figure regions.
    Depth bands: figures partly behind a nearer one are rendered in a separate pass (whole and unobstructed), and the
    passes are stacked far to near, so SDXL never has to squeeze a half-hidden person between others.
    The result is a plate-aligned RGBA layer."""
    import json
    import math
    from creator import route_assets
    b = Bank(BANK_ROOT)
    p = b.project["prompt"]
    lay = crowd_layout(location, region, count, facing, style, seed, view, groups, lighting, figures, looks)
    PW, PH = lay["width"], lay["height"]
    F = lay["figures"]
    if not F:
        raise ValueError("no crowd figures fit in that area")
    # one crop for all bands, scaled so people are a size SDXL draws well
    big = max(f["body_px"] for f in F)
    pad = big * 0.08
    bx0 = min(f["x"] - f["w"] * 0.9 for f in F) - pad; bx1 = max(f["x"] + f["w"] * 0.9 for f in F) + pad
    by0 = min(f["y"] - f["body_px"] * 1.05 for f in F) - pad; by1 = max(f["y"] + f["body_px"] * 0.04 for f in F) + pad
    cw, ch = bx1 - bx0, by1 - by0
    sc = min(1536 / max(cw, ch), math.sqrt(1.3e6 / (cw * ch)), 4.0)
    W, H = max(512, math.ceil(cw * sc / 64) * 64), max(512, math.ceil(ch * sc / 64) * 64)
    cx0 = (bx0 + bx1) / 2 - W / sc / 2; cy0 = (by0 + by1) / 2 - H / sc / 2
    crop = json.dumps({"x0": cx0, "y0": cy0, "s": sc, "W": PW, "H": PH})
    L = b.assemble_location(location, view, lighting)
    G = {
        "set": {"class_type": "ComicPanelSettings", "inputs": {"aspect": "portrait"}},
        "ck": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ["set", 0]}},
        "cl": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["ck", 1], "stop_at_clip_layer": ["set", 7]}},
        "loc": {"class_type": "ComicLocation", "inputs": {"location": location, "view": L["view"], "lighting": L["lighting"]}},
        "pc": {"class_type": "ComicCrowdPlateCrop", "inputs": {"plate": ["loc", 3], "crop_json": crop, "width": W, "height": H}},
        "enc": {"class_type": "VAEEncode", "inputs": {"pixels": ["pc", 0], "vae": ["ck", 2]}},
        "base": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text":
                 f"{p['quality_pos']}, multiple people, background characters, full body, {lay['scene']}, different clothes, "
                 f"standing on the floor, {L['pos']}"}},
        "bgt": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text":
                f"{p['quality_pos']}, {L['pos']}, no humans, empty"}},
        "neg": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text":
                f"{p['quality_neg']}, merged people, fused bodies, extra limbs, extra arms, monochrome, looking at viewer, "
                "floating people, giant, tiny people, child, loli, shota, chibi, animal, bird, cat, dog, luggage, suitcase, bag, "
                "objects, sticker, outline border, text, english text, letters, logo, shirt print, "
                "matching outfits, same clothes"}},
        "cn1": {"class_type": "ControlNetLoader", "inputs": {"control_net_name": CONTROLNET["openpose"]}},
    }
    for k, lk in enumerate(lay["looks"]):
        G[f"g{k}t"] = {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text":
                       f"{look_text(lk)}, background character, simple face, full body"}}
    bands = sorted({f.get("band", 0) for f in F}, reverse=True)          # far band first
    acc = None
    for n, bd in enumerate(bands):
        k = lambda x: f"b{bd}{x}"
        FB = [f for f in F if f.get("band", 0) == bd]
        lj = json.dumps(dict(lay, width=W, height=H, figures=[dict(f, x=(f["x"] - cx0) * sc, y=(f["y"] - cy0) * sc,
                        body_px=f["body_px"] * sc, w=f["w"] * sc) for f in FB]))
        G.update({
            k("cg"): {"class_type": "ComicCrowdGuide", "inputs": {"layout_json": lj}},
            k("th"): {"class_type": "ThresholdMask", "inputs": {"mask": [k("cg"), 1], "value": 0.3}},
            k("nm"): {"class_type": "SetLatentNoiseMask", "inputs": {"samples": ["enc", 0], "mask": [k("th"), 0]}},
            k("rbg"): {"class_type": "InvertMask", "inputs": {"mask": [k("cg"), 1]}},
            k("bm"): {"class_type": "ConditioningSetProperties", "inputs": {"cond_NEW": ["base", 0], "strength": 1.0,
                      "set_cond_area": "default", "mask": [k("cg"), 1]}},
            k("bgc"): {"class_type": "ConditioningSetPropertiesAndCombine", "inputs": {"cond": [k("bm"), 0],
                       "cond_NEW": ["bgt", 0], "strength": 1.0, "set_cond_area": "default", "mask": [k("rbg"), 0]}},
        })
        cond = [k("bgc"), 0]
        for g in sorted({f["group"] for f in FB}):
            G.update({
                k(f"g{g}m"): {"class_type": "ComicCrowdMask", "inputs": {"layout_json": lj, "group": g}},
                k(f"g{g}c"): {"class_type": "ConditioningSetPropertiesAndCombine", "inputs": {"cond": cond,
                              "cond_NEW": [f"g{g}t", 0], "strength": 1.0, "set_cond_area": "default", "mask": [k(f"g{g}m"), 0]}},
            })
            cond = [k(f"g{g}c"), 0]
        G.update({
            k("cn"): {"class_type": "ControlNetApplyAdvanced", "inputs": {"positive": cond, "negative": ["neg", 0],
                      "control_net": ["cn1", 0], "image": [k("cg"), 0], "strength": 1.0, "start_percent": 0.0,
                      "end_percent": 0.9, "vae": ["ck", 2]}},
            k("ks"): {"class_type": "KSampler", "inputs": {"model": ["ck", 0], "positive": [k("cn"), 0], "negative": [k("cn"), 1],
                      "latent_image": [k("nm"), 0], "seed": int(seed) + 101 * n, "steps": ["set", 3], "cfg": ["set", 4],
                      "sampler_name": ["set", 5], "scheduler": ["set", 6], "denoise": 1.0}},
            k("dec"): {"class_type": "VAEDecode", "inputs": {"samples": [k("ks"), 0], "vae": ["ck", 2]}},
            k("fv"): {"class_type": "ComicFreeVRAM", "inputs": {"image": [k("dec"), 0]}},
            k("rb"): {"class_type": "ComicRemoveBackground", "inputs": {"image": [k("fv"), 0], "model": MATTING_MODEL}},
            k("pk"): {"class_type": "MaskComposite", "inputs": {"destination": [k("rb"), 1], "source": [k("th"), 0], "x": 0,
                      "y": 0, "operation": "multiply"}},
            k("rgba"): {"class_type": "ComicCrowdUncrop", "inputs": {"image": [k("dec"), 0], "alpha": [k("pk"), 0],
                        "crop_json": crop}},
        })
        if acc is None:
            acc = [k("rgba"), 0]
        else:                                                              # nearer band over the farther ones
            G[k("ov")] = {"class_type": "ComicAlphaOver", "inputs": {"back": acc, "front": [k("rgba"), 0]}}
            acc = [k("ov"), 0]
    G["out"] = {"class_type": "SaveImage", "inputs": {"images": acc, "filename_prefix": prefix}}
    return {"prompt": route_assets(G), "output_node": "out", "layout": lay}


def look_text(lk):
    """A crowd look as prompt text (a split crowd's person may carry its own free text)."""
    if lk.get("text"):
        return lk["text"]
    return f"{lk['gender']}, {lk['age']}, {lk['build']}, {lk['hair']}, {lk.get('color', '')} {lk['outfit']}".replace("  ", " ")


# ---------- split crowds: one layer per person (all plate-aligned RGBA, like the crowd itself) ----------
def _person_box(f, W, H):
    bp, w = float(f["body_px"]), float(f["w"])
    return (max(0, int(f["x"] - w * 1.25)), max(0, int(f["y"] - bp * 1.12)), min(W, int(f["x"] + w * 1.25) + 1),
            min(H, int(f["y"] + bp * 0.06) + 1))


def _save_layer(im, stem):
    import uuid
    import folder_paths as _fp
    sub = os.path.join("comic_studio", "layers")
    d = os.path.join(_fp.get_output_directory(), sub)
    os.makedirs(d, exist_ok=True)
    fn = f"{stem}_{uuid.uuid4().hex[:10]}.png"
    im.save(os.path.join(d, fn))
    return {"subfolder": sub, "filename": fn}


def _load_layer(subfolder, filename):
    from PIL import Image as _I
    import folder_paths as _fp
    out = os.path.realpath(_fp.get_output_directory())
    path = os.path.realpath(os.path.join(out, subfolder, filename))
    if not path.startswith(out + os.sep):
        raise ValueError("not an output file")
    return _I.open(path).convert("RGBA")


SPLIT_NEAR_BIAS = 0.04     # body heights: where two people overlap, the nearer (in front) one keeps more


def _merge_slivers(owner, n, share=0.03):
    """Detached small pieces of a person (strips of a neighbour cut off at the dividing line) go to the person whose
    pixels border them most. In place."""
    import cv2
    k = np.ones((3, 3), np.uint8)
    for i in range(n):
        m = (owner == i).astype(np.uint8)
        total = int(m.sum())
        if not total:
            continue
        cnt, lab, st, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
        if cnt <= 2:
            continue
        keep = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
        for c in range(1, cnt):
            if c == keep or st[c, cv2.CC_STAT_AREA] > total * share:
                continue
            piece = lab == c
            ring = cv2.dilate(piece.astype(np.uint8), k, iterations=2).astype(bool) & ~piece
            nb = owner[ring]
            nb = nb[(nb >= 0) & (nb != i)]
            if len(nb):
                owner[piece] = np.bincount(nb).argmax()


def crowd_split(subfolder, filename, figures):
    """Cut a rendered crowd into one picture per person. Every visible pixel goes to the person whose body line (feet
    up to the top of the head) is closest, in body heights; the nearer person wins ties."""
    from PIL import Image as _I
    im = _load_layer(subfolder, filename)
    A = np.array(im)
    H, W = A.shape[:2]
    owner = np.full((H, W), -1, np.int16)
    ys, xs = np.nonzero(A[..., 3] > 0)
    if len(xs):
        best = np.full(len(xs), np.inf)
        y_lo, y_hi = min(f["y"] for f in figures), max(f["y"] for f in figures)
        for i in sorted(range(len(figures)), key=lambda i: -figures[i]["y"]):     # nearer first: wins exact ties
            f = figures[i]
            bp = max(1.0, float(f["body_px"]))
            dx = np.abs(xs - f["x"]) / bp
            dy = np.clip(np.maximum(ys - f["y"], (f["y"] - bp * 1.08) - ys), 0, None) / bp
            near = (f["y"] - y_lo) / max(1.0, y_hi - y_lo)                  # 0 = farthest .. 1 = nearest: in front
            d = dx + 2.0 * dy - SPLIT_NEAR_BIAS * near
            win = d < best
            best = np.where(win, d, best)
            owner[ys[win], xs[win]] = i
        _merge_slivers(owner, len(figures))
    out = []
    for i, f in enumerate(figures):
        B = A.copy()
        B[..., 3] = np.where(owner == i, A[..., 3], 0)
        out.append(dict(_save_layer(_I.fromarray(B, "RGBA"), "crowd_person"), box=list(_person_box(f, W, H)),
                        pixels=int((B[..., 3] > 16).sum())))
    return {"people": out}


def crowd_figure_move(subfolder, filename, fx, fy, k, tx, ty):
    """One person of a split crowd moved on the floor: the picture is scaled by k (depth) around the feet (fx, fy)
    and the feet put at (tx, ty)."""
    import cv2
    from PIL import Image as _I
    A = np.array(_load_layer(subfolder, filename))
    H, W = A.shape[:2]
    k = float(k)
    M = np.float32([[k, 0, float(tx) - float(fx) * k], [0, k, float(ty) - float(fy) * k]])
    B = cv2.warpAffine(A, M, (W, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
    return _save_layer(_I.fromarray(B, "RGBA"), "crowd_person")


def edit_crowd_figure(subfolder, filename, box, instruction, seed=1, steps=4):
    """Qwen-Image-Edit on one person of a split crowd: their part of the picture is cut out (on white, scaled up), edited
    by instruction, matted and put back in place (plate-aligned RGBA)."""
    import json
    from qwen_edit import edit_graph
    from creator import route_assets
    instruction = (instruction or "").strip().rstrip(".")
    if not instruction:
        raise ValueError("write what to change")
    PW, PH = _load_layer(subfolder, filename).size
    x0, y0, x1, y1 = [float(v) for v in box]
    pad = (y1 - y0) * 0.06
    x0, y0, x1, y1 = x0 - pad, y0 - pad, x1 + pad, y1 + pad
    bw, bh = x1 - x0, y1 - y0
    sc = min(1024 / max(bw, bh), 4.0)
    W, H = max(256, round(bw * sc / 16) * 16), max(256, round(bh * sc / 16) * 16)
    crop = json.dumps({"x0": x0, "y0": y0, "s": sc, "W": PW, "H": PH})
    G = {"src": {"class_type": "ComicStudioLayer", "inputs": {"subfolder": subfolder, "filename": filename, "background": 1.0}},
         "pc": {"class_type": "ComicCrowdPlateCrop", "inputs": {"plate": ["src", 0], "crop_json": crop, "width": W, "height": H}}}
    prompt = (instruction + ". Keep the same person from image 1: same face, hairstyle, body proportions and art style."
              " Full body from head to feet, nothing cut off, plain white background.")
    G.update(edit_graph(prompt, ["pc", 0], None, None, prefix="comic_studio/layers/edit_raw", seed=int(seed),
                        steps=int(steps), ids="q", size=(W, H)))
    dec = ["q32", 0]
    del G["q33"]
    G.update({
        "fv": {"class_type": "ComicFreeVRAM", "inputs": {"image": dec}},
        "rb": {"class_type": "ComicRemoveBackground", "inputs": {"image": ["fv", 0], "model": MATTING_MODEL}},
        "un": {"class_type": "ComicCrowdUncrop", "inputs": {"image": dec, "alpha": ["rb", 1], "crop_json": crop}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["un", 0], "filename_prefix": "comic_studio/layers/crowd_edit"}},
    })
    return {"prompt": route_assets(G), "output_node": "out", "instruction": prompt}


RECIPES["crowd_split"] = crowd_split
RECIPES["crowd_figure_move"] = crowd_figure_move
RECIPES["edit_crowd_figure"] = edit_crowd_figure


def crowd_styles():
    import yaml
    E = yaml.safe_load(open(os.path.join(BANK_ROOT, "crowd", "extras.yaml"), encoding="utf-8"))
    return {"styles": [{"id": k, "name": v.get("name", k)} for k, v in E["styles"].items()],
            "facing": list(CROWD_POSES)}


RECIPES["crowd_layout"] = crowd_layout
RECIPES["crowd_layer"] = crowd_layer
RECIPES["crowd_styles"] = crowd_styles


# ---------- creator (Create mode): renders of library assets ----------
ASSET_FRAMING = {
    # kind/mode -> (framing tags, negative, width, height, openpose image or None)
    ("character", "preview"): ("solo, full body, standing, arms at sides, looking ahead, simple background, white background",
                               "multiple views, character sheet, cropped, out of frame, looking at viewer", 896, 1152,
                               "comic_poses/single/standing_front.png"),
    ("character", "turnaround"): None,                       # SHEET_POS / SHEET_NEG from creator.py
    ("character", "face"): ("solo, portrait, close-up, face focus, looking ahead, simple background, white background",
                            "multiple views, character sheet, looking at viewer, full body", 896, 1152, None),
    ("clothing", "preview"): ("solo, full body, standing, arms at sides, looking ahead, simple background, white background, "
                              "fashion, clothes focus", "multiple views, cropped, out of frame", 896, 1152,
                              "comic_poses/single/standing_front.png"),
    ("clothing", "flat"): ("(no humans:1.3), clothes hanger, hanging clothes, clothes focus, still life, full view, "
                           "simple background, white background",
                           "1girl, 1boy, person, hands, arms, legs, head, face, mannequin, cropped, multiple views, 2 coats", 832, 1216, None),
    ("accessory", "preview"): ("no humans, still life, object focus, close-up, simple background, white background",
                               "1girl, 1boy, person", 1024, 1024, None),
    ("creature", "preview"): ("no humans, animal focus, full body, simple background, white background",
                              "1girl, 1boy, person, humanoid, multiple views, cropped", 1024, 1024, None),
    ("item", "preview"): ("no humans, still life, object focus, simple background, white background",
                          "1girl, 1boy, person", 1024, 1024, None),
    ("location", "preview"): ("scenery, no humans, wide shot, detailed background", "1girl, 1boy, person, people", 1216, 832, None),
}
LIMB_PART = {"arm": "arm", "leg": "leg", "eye": "eye", "ear": "ear"}


def _side_passes(G, img, sides, pose, model, clip, vae, neg, pos, settings, seed, quality_pos, dressed, ids="sd"):
    """Left/right details (a mechanical left arm, a tattoo on the right leg...): each repainted only inside that limb's
    mask, taken from the OpenPose guide by the standard limb colors (any pose: built-in, mirrored or your own).
    pos: prompt text or a [node, slot] link (then joined with StringConcatenate). Returns the new image link."""
    for j, sd in enumerate(sides or []):
        part = f"{sd['side']}_{LIMB_PART.get(sd.get('limb'), 'arm')}"
        k = lambda n: f"{ids}{j}{n}"
        # a new limb (metal, missing, claws) needs a strong repaint; skin details (tattoo, scar) stay light
        structural = bool(_re.search(r"mechanic|prosthe|amput|claw|robot", f"{sd.get('label', '')} {sd.get('tags', '')}", _re.I))
        dn, grow, w = (0.82, 0.06, 1.35) if structural else (0.6, 0.045, 1.2)
        # dressed: a new limb only replaces the forearm / shin, so the sleeve or trouser leg above it survives
        if structural and dressed and sd.get("limb", "arm") in ("arm", "leg"):
            part = f"{sd['side']}_{'forearm' if sd.get('limb', 'arm') == 'arm' else 'shin'}"
            dn, grow = 0.78, 0.05
        head = f"{quality_pos}, ({sd.get('tags')}:{w}), {str(sd.get('label', '')).lower()} on {sd['side']} {sd.get('limb', 'arm')}"
        if isinstance(pos, list):
            G[k("j")] = {"class_type": "StringConcatenate", "inputs": {"string_a": head, "string_b": pos, "delimiter": ", "}}
            text = [k("j"), 0]
        else:
            text = f"{head}, {pos}"
        G.update({
            k("m"): {"class_type": "ComicLimbMask", "inputs": {"pose": pose, "part": part, "grow": grow}},
            k("t"): {"class_type": "CLIPTextEncode", "inputs": {"clip": clip, "text": text}},
            k("e"): {"class_type": "VAEEncode", "inputs": {"pixels": img, "vae": vae}},
            k("n"): {"class_type": "SetLatentNoiseMask", "inputs": {"samples": [k("e"), 0], "mask": [k("m"), 0]}},
            k("s"): {"class_type": "KSampler", "inputs": {"model": model, "positive": [k("t"), 0], "negative": neg,
                     "latent_image": [k("n"), 0], "seed": int(seed) + 7 + j, "steps": [settings, 3], "cfg": [settings, 4],
                     "sampler_name": [settings, 5], "scheduler": [settings, 6], "denoise": dn}},
            k("d"): {"class_type": "VAEDecode", "inputs": {"samples": [k("s"), 0], "vae": vae}},
            k("p"): {"class_type": "ComicPasteRegion", "inputs": {"base": img, "edited": [k("d"), 0], "mask": [k("m"), 0]}},
        })
        img = [k("p"), 0]
    return img


def asset_render(asset, mode="preview", seed=1, prefix=None, framing=None, fneg=None, pose=None, size=None,
                 face_detail=None, extra=""):
    """Render a Create-mode asset (saved or a draft). Characters: OpenPose standing guide + face detail; left/right
    details (tattoo on the left arm...) are painted afterwards inside that limb's mask. Clothing is shown worn by a
    plain model of the chosen gender (or laid flat), accessories/items as still lifes, locations as scenery."""
    import library as LIB
    from creator import route_assets, SHEET_POS, SHEET_NEG
    b = Bank(BANK_ROOT)
    p = b.project["prompt"]
    kind = asset.get("kind", "character")
    if kind == "location" and mode == "pano":                  # 360 panorama master (panorama.py, BACKLOG 45)
        import panorama as PANO
        B = _loc_base_tags(asset)
        return {"prompt": PANO.pano_graph(asset.get("name") or asset.get("id") or "place", B["pos"], asset.get("notes") or "",
                                          seed=seed, prefix=prefix or "comic_studio/assets/location_pano"), "output_node": "out"}
    A = LIB.assemble(asset)
    pos, neg = A["pos"], A["neg"]
    loras = list(A["loras"])
    if asset.get("lora"):
        loras.insert(0, {"file": asset["lora"], "weight": 0.85})
        pos = f"{asset.get('trigger') or asset.get('id')}, {pos}"
    if kind == "character" and mode == "turnaround":
        framing, fneg, W, H, pose = SHEET_POS, SHEET_NEG, 1536, 1024, "comic_poses/turnaround3_1536x1024.png"
    else:
        f = ASSET_FRAMING.get((kind, mode)) or ASSET_FRAMING[(kind, "preview")]
        framing, fneg, W, H, pose = (framing if framing is not None else f[0], fneg if fneg is not None else f[1],
                                     f[2], f[3], pose if pose is not None else f[4])
    if kind == "location" and not size:
        W, H = LOCATION_ASPECT.get(asset.get("aspect") or "portrait", (896, 1152))
        if asset.get("size"):                         # exact canvas from Create > Location (multiples of 8)
            W, H = (max(256, min(2048, int(v) // 8 * 8)) for v in asset["size"][:2])
    if size:
        W, H = int(size[0]), int(size[1])
    pose = pose or None
    if kind == "clothing" and mode != "flat":
        model = asset.get("model", "female")
        pos = f"{'1boy, male focus' if model == 'male' else '1girl'}, plain face, {pos}"
    full_pos = ", ".join(x for x in (p["quality_pos"], pos, extra, framing) if x)
    full_neg = ", ".join(x for x in (p["quality_neg"], neg, fneg) if x)
    G = {
        "set": {"class_type": "ComicPanelSettings", "inputs": {"aspect": "portrait"}},
        "ck": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ["set", 0]}},
    }
    model, clip = ["ck", 0], ["ck", 1]
    for i, l in enumerate(loras):
        G[f"lo{i}"] = {"class_type": "LoraLoader", "inputs": {"model": model, "clip": clip, "lora_name": l["file"],
                       "strength_model": float(l.get("weight", 0.8)), "strength_clip": float(l.get("weight", 0.8))}}
        model, clip = [f"lo{i}", 0], [f"lo{i}", 1]
    G.update({
        "cl": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": clip, "stop_at_clip_layer": ["set", 7]}},
        "po": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text": full_pos}},
        "ne": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text": full_neg}},
        "el": {"class_type": "EmptyLatentImage", "inputs": {"width": W, "height": H, "batch_size": 1}},
    })
    cond = (["po", 0], ["ne", 0])
    if pose:
        G.update({
            "cn1": {"class_type": "ControlNetLoader", "inputs": {"control_net_name": CONTROLNET["openpose"]}},
            "cn0": {"class_type": "LoadImage", "inputs": {"image": pose}},
            "cn2": {"class_type": "ControlNetApplyAdvanced", "inputs": {"positive": ["po", 0], "negative": ["ne", 0],
                    "control_net": ["cn1", 0], "image": ["cn0", 0], "strength": 0.85 if mode == "turnaround" else 0.8,
                    "start_percent": 0.0, "end_percent": 0.75 if mode == "turnaround" else 0.7, "vae": ["ck", 2]}},
        })
        cond = (["cn2", 0], ["cn2", 1])
    G.update({
        "ks": {"class_type": "KSampler", "inputs": {"model": model, "positive": cond[0], "negative": cond[1],
               "latent_image": ["el", 0], "seed": int(seed), "steps": ["set", 3], "cfg": ["set", 4],
               "sampler_name": ["set", 5], "scheduler": ["set", 6], "denoise": 1.0}},
        "de": {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["ck", 2]}},
    })
    img = ["de", 0]
    if face_detail if face_detail is not None else (kind in ("character", "clothing") and mode in ("preview", "face")):
        G.update({
            "fd": {"class_type": "UltralyticsDetectorProvider", "inputs": {"model_name": "bbox/face_yolov8m.pt"}},
            "fdt": {"class_type": "FaceDetailer", "inputs": {
                "image": img, "model": model, "clip": ["cl", 0], "vae": ["ck", 2], "positive": ["po", 0], "negative": ["ne", 0],
                "bbox_detector": ["fd", 0], "guide_size": 768, "guide_size_for": True, "max_size": 1024, "seed": int(seed),
                "steps": 20, "cfg": 5.0, "sampler_name": "euler_ancestral", "scheduler": "karras", "denoise": 0.4,
                "feather": 5, "noise_mask": True, "force_inpaint": True, "bbox_threshold": 0.5, "bbox_dilation": 10,
                "bbox_crop_factor": 3.0, "sam_detection_hint": "center-1", "sam_dilation": 0, "sam_threshold": 0.93,
                "sam_bbox_expansion": 0, "sam_mask_hint_threshold": 0.7, "sam_mask_hint_use_negative": "False",
                "drop_size": 10, "wildcard": "", "cycle": 1, "inpaint_model": False, "noise_mask_feather": 20,
                "tiled_encode": False, "tiled_decode": False}},
        })
        img = ["fdt", 0]
    # left/right details: repaint only inside that limb (the person's side; OpenPose colors of the guide pose)
    if kind == "character" and pose and "cn0" in G and A["sides"]:     # any pose guide (preview, dataset poses...)
        dressed = any(p.get("d") == "clothing" for p in asset.get("picks") or []) or any(
            x.get("kind") == "clothing" for x in asset.get("wear") or [])
        img = _side_passes(G, img, A["sides"], ["cn0", 0], model, ["cl", 0], ["ck", 2], ["ne", 0], pos, "set", seed,
                           p["quality_pos"], dressed)
    aid = asset.get("id") or "draft"
    G["out"] = {"class_type": "SaveImage", "inputs": {"images": img,
                "filename_prefix": prefix or f"comic_studio/assets/{kind}_{aid}_{mode}"}}
    return {"prompt": route_assets(G), "output_node": "out", "assembled": A}


RECIPES["asset_render"] = asset_render


# ---------- creator: LoRA datasets of library assets (C4) ----------
DS_SCENES = ["simple background, white background", "simple background, grey background", "indoors, office",
             "outdoors, city, street", "indoors, cafe", "outdoors, park, tree", "simple background, gradient background",
             "indoors, living room"]
DS_POSES = ["standing_front", "standing_three_quarter", "standing_three_quarter_right", "walking", "hands_on_hips",
            "arms_crossed", "hands_in_pockets", "waving", "standing_side", "standing_back", "sitting", "walking_right",
            "standing_side_right", "arms_crossed_right"]
DS_EXPR = ["expressionless, closed mouth", "smile", "angry, frown", "surprised, open mouth", "sad", "laughing, closed eyes",
           "serious", "embarrassed, blush", "thinking", "smug, half-closed eyes"]
DS_GAZE = ["looking ahead", "looking to the side", "looking afar", "looking at viewer", "looking down", "looking ahead"]
DS_ANGLES = ["", "from side", "from above", "from below", "profile", ""]
DS_HAIR = ["black hair", "brown hair", "blonde hair", "red hair", "grey hair", "short hair", "long hair"]
DS_DEFAULT_N = {"character": 30, "clothing": 24, "accessory": 20, "item": 20, "location": 24, "creature": 20}


def _pose_tags():
    import yaml
    return yaml.safe_load(open(os.path.join(BANK_ROOT, "poses", "single.yaml"), encoding="utf-8")) or {}


def _ds_spec(asset, i):
    """The i-th dataset image of an asset: render overrides + the caption's varying tags."""
    import library as LIB
    kind = asset.get("kind", "character")
    trig = asset.get("trigger") or asset.get("id") or "asset"
    PT = _pose_tags()
    scene = DS_SCENES[i % len(DS_SCENES)]
    gaze = DS_GAZE[i % len(DS_GAZE)]
    if kind == "character":
        dress = LIB.assemble(dict(asset, picks=[p for p in asset.get("picks") or [] if p["d"] in ("clothing", "items")]))
        worn = ", ".join(t for t in dress["pos"].split(", ") if t and not t.startswith(("1boy", "1girl", "male focus")))
        if i < 14:
            pose = DS_POSES[i % len(DS_POSES)]
            var = ", ".join(x for x in ("full body", PT.get(pose, "standing"), gaze, scene) if x)
            return {"mode": "preview", "framing": f"solo, {var}", "pose": f"comic_poses/single/{pose}.png",
                    "caption": f"{trig}, {worn}, {var}"}
        if i < 24:
            e = DS_EXPR[(i - 14) % len(DS_EXPR)]
            var = ", ".join(x for x in ("upper body", e, gaze, DS_ANGLES[i % len(DS_ANGLES)], scene) if x)
            return {"mode": "face", "framing": f"solo, {var}", "pose": "", "face_detail": True, "caption": f"{trig}, {worn}, {var}"}
        e = DS_EXPR[i % len(DS_EXPR)]
        var = ", ".join(x for x in ("portrait, close-up", e, DS_ANGLES[i % len(DS_ANGLES)], gaze, scene) if x)
        return {"mode": "face", "framing": f"solo, {var}", "pose": "", "face_detail": True, "caption": f"{trig}, {worn}, {var}"}
    A = LIB.assemble(asset)
    cls = (A["pos"].split(", ") or [""])[0]                       # class word (e.g. "black trench coat")
    if kind == "creature":                                         # varied poses, angles and places around the animal
        pose = ["standing", "sitting", "lying", "running", "standing", "looking back"][i % 6]
        var = ", ".join(x for x in ("no humans, animal focus, full body", pose, DS_ANGLES[i % len(DS_ANGLES)], scene) if x)
        return {"mode": "preview", "framing": var, "pose": "", "caption": f"{trig}, {cls}, {var}"}
    if kind == "clothing":
        if i % 3 == 2:
            var = ", ".join(x for x in ("no humans, clothes hanger", DS_ANGLES[i % len(DS_ANGLES)], "simple background, white background") if x)
            return {"mode": "flat", "framing": f"(no humans:1.3), clothes focus, still life, {var}", "caption": f"{trig}, {cls}, {var}"}
        model = ["female", "male"][i % 2] if asset.get("unisex", True) else asset.get("model", "female")
        pose = DS_POSES[i % len(DS_POSES)]
        frame = "full body" if i % 4 else "cowboy shot"
        hair = DS_HAIR[i % len(DS_HAIR)]
        who = "1boy, male focus" if model == "male" else "1girl"
        var = ", ".join(x for x in (who, hair, frame, PT.get(pose, "standing"), gaze, scene) if x)
        return {"mode": "preview", "framing": f"solo, {var}", "pose": f"comic_poses/single/{pose}.png" if frame == "full body" else "",
                "model": model, "face_detail": True, "caption": f"{trig}, {cls}, {var}"}
    if kind in ("accessory", "item"):
        if i % 2 == 0:
            ang = ["", "from side", "from above", "close-up", "on table", "from below"][(i // 2) % 6]
            var = ", ".join(x for x in ("no humans, still life, object focus", ang, scene if "background" in scene else "simple background") if x)
            return {"mode": "preview", "framing": var, "pose": "", "caption": f"{trig}, {cls}, {var}"}
        who = ["1girl", "1boy, male focus"][(i // 2) % 2]
        hair = DS_HAIR[i % len(DS_HAIR)]
        if kind == "item":
            pose = ["standing_front", "standing_three_quarter", "walking", "waving"][(i // 2) % 4]
            var = ", ".join(x for x in (who, hair, f"holding {cls}", "cowboy shot", gaze, scene) if x)
            return {"mode": "preview", "framing": f"solo, {var}", "pose": "", "face_detail": True,
                    "fneg": "multiple views", "caption": f"{trig}, {cls}, {var}"}
        slot = asset.get("slot") or LIB.slot_of(asset)
        frame = {"head": "portrait", "face": "portrait, close-up", "neck": "upper body", "hands": "close-up, hand focus"}.get(slot, "upper body")
        var = ", ".join(x for x in (who, hair, frame, f"wearing {cls}", gaze, scene) if x)
        return {"mode": "preview", "framing": f"solo, {var}", "pose": "", "face_detail": True, "fneg": "multiple views",
                "caption": f"{trig}, {cls}, {var}"}
    # location
    times = ["day", "sunset, evening", "night", "morning", "twilight", "day"]
    weather = ["", "", "rain", "cloudy sky", "", "fog", "snowing", ""]
    ang = ["wide shot", "from above", "from below", "wide shot, horizon", "close-up", "wide shot"]
    var = ", ".join(x for x in (times[i % 6], weather[i % 8], ang[(i // 2) % 6]) if x)
    return {"mode": "preview", "framing": f"scenery, no humans, detailed background, {var}", "pose": "",
            "caption": f"{trig}, scenery, no humans, {var}"}


def asset_dataset_plan(asset, n=None):
    """Captions of the planned dataset images (what each render will show)."""
    kind = asset.get("kind", "character")
    n = int(n or DS_DEFAULT_N.get(kind, 24))
    return {"n": n, "jobs": [{"i": i, "caption": _ds_spec(asset, i)["caption"], "mode": _ds_spec(asset, i)["mode"]} for i in range(n)]}


def asset_dataset_job(asset, i, seed=1):
    """Graph for the i-th dataset image + its caption (the app saves both into the asset's dataset/)."""
    sp = _ds_spec(asset, int(i))
    a = dict(asset)
    if sp.get("model"):
        a["model"] = sp["model"]
    r = asset_render(a, sp["mode"], seed, prefix=f"comic_studio/datasets/{a.get('kind')}_{a.get('id') or 'draft'}",
                     framing=sp.get("framing"), fneg=sp.get("fneg"), pose=sp.get("pose"), face_detail=sp.get("face_detail"))
    r["caption"] = sp["caption"]
    return r


RECIPES["asset_dataset_plan"] = asset_dataset_plan
RECIPES["asset_dataset_job"] = asset_dataset_job


# ---------- creator: locations (C5) ----------
LOCATION_ASPECT = {"portrait": (896, 1152), "landscape": (1216, 832), "square": (1024, 1024), "wide": (1344, 768),
                   "tall": (768, 1344)}
VARIANT_DOMAINS = ("season", "time", "weather")        # curated location groups a variant may change


def _loc_base_tags(asset):
    """The place itself: the asset's prompt without its season/time/weather picks (a variant sets those)."""
    import library as LIB
    ix = LIB.index("location")
    keep = []
    for p in asset.get("picks") or []:
        nid, top = p["id"], None
        while nid in ix:
            top, nid = nid, ix[nid][1]
        if top not in VARIANT_DOMAINS:
            keep.append(p)
    return LIB.assemble(dict(asset, picks=keep))


def location_variant(asset, file=None, tags="", seed=1, denoise=0.6, prefix=None):
    """Same place, new time/weather/season: img2img from a kept render with the lineart ControlNet holding the layout."""
    from creator import route_assets
    b = Bank(BANK_ROOT)
    p = b.project["prompt"]
    A = _loc_base_tags(asset)
    file = file or asset.get("preview")
    if not file:
        raise ValueError("keep a render of this location first (it is the base of the variants)")
    G = {
        "set": {"class_type": "ComicPanelSettings", "inputs": {"aspect": "portrait"}},
        "ck": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ["set", 0]}},
        "cl": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["ck", 1], "stop_at_clip_layer": ["set", 7]}},
        "im": {"class_type": "ComicAssetImage", "inputs": {"kind": "location", "asset_id": asset["id"], "file": file}},
        "po": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text":
               f"{p['quality_pos']}, {A['pos']}, {tags}, scenery, no humans, detailed background"}},
        "ne": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text": f"{p['quality_neg']}, {A['neg']}, 1girl, 1boy, people"}},
        "la": {"class_type": "LineartStandardPreprocessor", "inputs": {"image": ["im", 0], "guassian_sigma": 6.0,
               "intensity_threshold": 8, "resolution": 1024}},
        "cn1": {"class_type": "ControlNetLoader", "inputs": {"control_net_name": "noob_lineart_anime_fp16.safetensors"}},
        "cn": {"class_type": "ControlNetApplyAdvanced", "inputs": {"positive": ["po", 0], "negative": ["ne", 0], "control_net": ["cn1", 0],
               "image": ["la", 0], "strength": 0.7, "start_percent": 0.0, "end_percent": 0.8, "vae": ["ck", 2]}},
        "en": {"class_type": "VAEEncode", "inputs": {"pixels": ["im", 0], "vae": ["ck", 2]}},
        "ks": {"class_type": "KSampler", "inputs": {"model": ["ck", 0], "positive": ["cn", 0], "negative": ["cn", 1],
               "latent_image": ["en", 0], "seed": int(seed), "steps": ["set", 3], "cfg": ["set", 4], "sampler_name": ["set", 5],
               "scheduler": ["set", 6], "denoise": float(denoise)}},
        "de": {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["ck", 2]}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["de", 0], "filename_prefix": prefix or f"comic_studio/assets/location_{asset['id']}_variant"}},
    }
    return {"prompt": route_assets(G), "output_node": "out"}


def asset_depth(asset, file=None, prefix=None):
    """Depth map (Depth Anything V2, small model, Apache-2.0) of a kept render: brighter = nearer."""
    file = file or asset.get("preview")
    if not file:
        raise ValueError("keep a render first")
    G = {
        "im": {"class_type": "ComicAssetImage", "inputs": {"kind": asset["kind"], "asset_id": asset["id"], "file": file}},
        "dp": {"class_type": "DepthAnythingV2Preprocessor", "inputs": {"image": ["im", 0], "ckpt_name": "depth_anything_v2_vits.pth",
               "resolution": 1024}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["dp", 0], "filename_prefix": prefix or f"comic_studio/assets/{asset['kind']}_{asset['id']}_depth"}},
    }
    return {"prompt": G, "output_node": "out"}


def location_depth(location, view=None, lighting=None):
    """Depth map (Depth Anything V2 small) of a location plate, for the floor detection (stored by the app via
    PUT /comic/api/location/<id>/depth)."""
    b = Bank(BANK_ROOT)
    L = b.assemble_location(location, view, lighting)
    G = {
        "loc": {"class_type": "ComicLocation", "inputs": {"location": location, "view": L["view"], "lighting": L["lighting"]}},
        "dp": {"class_type": "DepthAnythingV2Preprocessor", "inputs": {"image": ["loc", 3], "ckpt_name": "depth_anything_v2_vits.pth",
               "resolution": 1024}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["dp", 0], "filename_prefix": f"comic_studio/depth/{location}_{L['view']}"}},
    }
    return {"prompt": G, "output_node": "out"}


RECIPES["location_depth"] = location_depth


def view_fill(location, subfolder, warp, mask, seed=1, text="", ref_view=None, ref_lighting=None):
    """A re-projected location plate (new camera angle) with holes where the old camera saw nothing -> Qwen-Image-Edit
    redraws the holes (blurry in its input) -> pasted back only there (grown, feathered mask)."""
    from PIL import Image as _I
    from qwen_edit import edit_graph
    b = Bank(BANK_ROOT)
    L = b.location(location)
    import folder_paths as _fp
    W, H = _I.open(os.path.join(_fp.get_output_directory(), subfolder, warp)).size
    sc = (1024 * 1024 / (W * H)) ** 0.5
    size = (max(16, round(W * sc / 16) * 16), max(16, round(H * sc / 16) * 16))
    what = L.get("name") or location
    prompt = (f"This picture of {what} was re-projected for a new camera angle, so some areas are blurry, smeared or "
              "stretched. Redraw only those areas so the scene is complete and consistent with the rest: continue the "
              "walls, floor, ceiling, windows, furniture and objects in the same art style, lighting and perspective. "
              "Keep every sharp area exactly as it is. No people." + (f" {text}" if text else ""))
    img2 = None
    if ref_view and ref_lighting:                    # another lighting of a made view: match its finished plate
        prompt += (" Image 2 shows this same view, already complete, in another light: draw the missing areas with the "
                   "same objects, layout and details as image 2, but in the lighting, colors and time of day of image 1.")
        img2 = ["rl", 3]
    G = {"w": {"class_type": "ComicStudioLayer", "inputs": {"subfolder": subfolder, "filename": warp, "background": 1.0}},
         "mk": {"class_type": "ComicStudioLayer", "inputs": {"subfolder": subfolder, "filename": mask, "background": 0.0}},
         "m2": {"class_type": "ImageToMask", "inputs": {"image": ["mk", 0], "channel": "red"}}}
    if img2:
        G["rl"] = {"class_type": "ComicLocation", "inputs": {"location": location, "view": ref_view, "lighting": ref_lighting}}
    G.update(edit_graph(prompt, ["w", 0], img2, None, prefix="comic_studio/views/fill_raw", seed=int(seed), steps=8, ids="q", size=size))
    del G["q33"]
    G.update({
        "sz": {"class_type": "ImageScale", "inputs": {"image": ["q32", 0], "upscale_method": "lanczos", "width": W, "height": H, "crop": "disabled"}},
        "gm": {"class_type": "ComicGrowMaskBlur", "inputs": {"mask": ["m2", 0], "expand": 6, "tapered_corners": True, "blur_radius": 6.0, "fill_holes": False}},
        "cx": {"class_type": "ImageCompositeMasked", "inputs": {"destination": ["w", 0], "source": ["sz", 0], "x": 0, "y": 0,
               "resize_source": False, "mask": ["gm", 0]}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["cx", 0], "filename_prefix": f"comic_studio/views/{location}"}},
    })
    return {"prompt": G, "output_node": "out", "prompt_text": prompt}


RECIPES["view_fill"] = view_fill


CONTROLNET_LINEART = "noob_lineart_anime_fp16.safetensors"


def view_picture(location, image, view=None, lighting=None, restyle=True, seed=1):
    """A picture of the same place (input/<image>, uploaded) -> cropped to the location's plate size -> optionally
    redrawn in the location's style: its lines guide the location's own checkpoint and tags (lineart ControlNet).
    Saved to output/comic_studio/views/ (then POST /views makes it a view)."""
    from PIL import Image as _I
    from qwen_edit import edit_graph
    b = Bank(BANK_ROOT)
    L = b.assemble_location(location, view, lighting)
    W, H = _I.open(L["plate"]).size
    G = {"li": {"class_type": "LoadImage", "inputs": {"image": image}},
         "cr": {"class_type": "ImageScale", "inputs": {"image": ["li", 0], "upscale_method": "lanczos", "width": W, "height": H, "crop": "center"}}}
    img = ["cr", 0]
    if restyle:
        # the picture's lines (no model) + the lineart ControlNet + the checkpoint and tags that made this location's own
        # pictures: same style by construction, composition from the picture. (Qwen with the plate as a style reference
        # returned the plate's own scene in the tests.)
        p = b.project["prompt"]
        G.update({
            "set": {"class_type": "ComicPanelSettings", "inputs": {"aspect": "portrait"}},
            "ck": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ["set", 0]}},
            "cl": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["ck", 1], "stop_at_clip_layer": ["set", 7]}},
            "po": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text": f"{p['quality_pos']}, {L['pos']}, {L.get('plate_tags') or ''}"}},
            "ne": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text": f"{p['quality_neg']}, {L['neg']}, people, text, watermark"}},
            "la": {"class_type": "LineartStandardPreprocessor", "inputs": {"image": img, "guassian_sigma": 6.0, "intensity_threshold": 8,
                   "resolution": max(W, H)}},
            "cn": {"class_type": "ControlNetLoader", "inputs": {"control_net_name": CONTROLNET_LINEART}},
            "ca": {"class_type": "ControlNetApplyAdvanced", "inputs": {"positive": ["po", 0], "negative": ["ne", 0], "control_net": ["cn", 0],
                   "image": ["la", 0], "strength": 0.85, "start_percent": 0.0, "end_percent": 0.8, "vae": ["ck", 2]}},
            "el": {"class_type": "EmptyLatentImage", "inputs": {"width": W, "height": H, "batch_size": 1}},
            "ks": {"class_type": "KSampler", "inputs": {"model": ["ck", 0], "positive": ["ca", 0], "negative": ["ca", 1], "latent_image": ["el", 0],
                   "seed": int(seed), "steps": ["set", 3], "cfg": ["set", 4], "sampler_name": ["set", 5], "scheduler": ["set", 6], "denoise": 1.0}},
            "de": {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["ck", 2]}},
        })
        img = ["de", 0]
    G["out"] = {"class_type": "SaveImage", "inputs": {"images": img, "filename_prefix": f"comic_studio/views/{location}_picture"}}
    return {"prompt": G, "output_node": "out"}


RECIPES["view_picture"] = view_picture


def panel_background(location, prompt="", seed=1):
    """Empty panels (BACKLOG 37): a background from a prompt at the panel's size, in the app's style (Illustrious,
    ~30 s). Big panels render at ~1 MP and are scaled up. Saved to output/comic_studio/views/ (then
    POST /comic/api/empty_location/<id>/background makes it the panel's location picture)."""
    from PIL import Image as _I
    from creator import route_assets
    b = Bank(BANK_ROOT)
    L = b.assemble_location(location)
    W, H = _I.open(L["plate"]).size if L["plate"] else (896, 1152)
    k = min(1.0, (1.15e6 / (W * H)) ** 0.5)
    w, h = max(512, int(W * k) // 64 * 64), max(512, int(H * k) // 64 * 64)
    p = b.project["prompt"]
    G = {
        "set": {"class_type": "ComicPanelSettings", "inputs": {"aspect": "portrait"}},
        "ck": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ["set", 0]}},
        "cl": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["ck", 1], "stop_at_clip_layer": ["set", 7]}},
        "po": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text":
               f"{p['quality_pos']}, {prompt}, scenery, no humans, detailed background"}},
        "ne": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text":
               f"{p['quality_neg']}, 1girl, 1boy, people, person, crowd, text, watermark"}},
        "el": {"class_type": "EmptyLatentImage", "inputs": {"width": w, "height": h, "batch_size": 1}},
        "ks": {"class_type": "KSampler", "inputs": {"model": ["ck", 0], "positive": ["po", 0], "negative": ["ne", 0],
               "latent_image": ["el", 0], "seed": int(seed), "steps": ["set", 3], "cfg": ["set", 4],
               "sampler_name": ["set", 5], "scheduler": ["set", 6], "denoise": 1.0}},
        "de": {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["ck", 2]}},
        "sc": {"class_type": "ImageScale", "inputs": {"image": ["de", 0], "upscale_method": "lanczos", "width": W,
               "height": H, "crop": "center"}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["sc", 0], "filename_prefix": f"comic_studio/views/{location}_bg"}},
    }
    return {"prompt": route_assets(G), "output_node": "out"}


RECIPES["panel_background"] = panel_background
RECIPES["location_variant"] = location_variant


def pano_restyle(asset, image, seed=1, denoise=0.6, prefix=None):
    """A view cut from a location's 360 panorama (file in input/, from /comic/api/pano_view) -> the app's style, same
    layout (panorama.restyle_graph)."""
    import panorama as PANO
    p = Bank(BANK_ROOT).project["prompt"]
    A = _loc_base_tags(asset)
    return {"prompt": PANO.restyle_graph(image, A["pos"], p["quality_pos"], f"{p['quality_neg']}, {A['neg']}", seed=seed,
                                         denoise=min(0.85, max(0.2, float(denoise or 0.6))), prefix=prefix or f"comic_studio/assets/location_{asset.get('id') or 'draft'}_view"),
            "output_node": "out"}


RECIPES["pano_restyle"] = pano_restyle
RECIPES["asset_depth"] = asset_depth
