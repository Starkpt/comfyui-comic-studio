import glob, hashlib, json, os

import numpy as np
import torch
from PIL import Image, ImageOps

import comfy.samplers
import folder_paths
import nodes as comfy_nodes

import importlib
from . import bank_core
from .bank_core import Bank, BankError, split

BANK_ROOT = os.path.abspath(os.environ.get("COMIC_BANK") or os.path.join(folder_paths.get_user_directory(), "comic_bank"))
CAT = "Comic Studio/Bank"
DEFAULT, NONE, INVENTORY = "(default)", "(none)", "(inventory)"
_core_mtime = [os.path.getmtime(bank_core.__file__)]


def _bank():
    """Reloads bank_core.py when it changes on disk, so prompt-logic updates don't need a ComfyUI restart."""
    global Bank, BankError
    m = os.path.getmtime(bank_core.__file__)
    if m != _core_mtime[0]:
        importlib.reload(bank_core)
        Bank, BankError = bank_core.Bank, bank_core.BankError
        _core_mtime[0] = m
        print("[ComicBank] reloaded bank_core.py")
    return Bank(BANK_ROOT)


def _bank_fingerprint():
    """Changes whenever any bank file changes, so edits to YAML or refs re-run the nodes."""
    h = hashlib.sha1()
    for p in sorted(glob.glob(os.path.join(BANK_ROOT, "**", "*"), recursive=True)):
        if os.path.isfile(p) and "_tools" not in p:
            h.update(f"{p}:{os.path.getmtime(p)}".encode())
    return h.hexdigest()


def _load_image(path):
    if not path or not os.path.isfile(path):
        return torch.zeros((1, 64, 64, 3), dtype=torch.float32), False
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    return torch.from_numpy(np.array(im).astype(np.float32) / 255.0)[None,], True


def _lora_stack(loras, incoming=None):
    """Efficiency-style LORA_STACK: list of (lora_name, model_strength, clip_strength). Skips missing files."""
    stack, missing = list(incoming or []), []
    for name, sm, sc in loras:
        name = name.replace("/", os.sep)
        if folder_paths.get_full_path("loras", name):
            stack.append((name, float(sm), float(sc)))
        else:
            missing.append(name)
    return stack, missing


def _safe_lists():
    try:
        b = _bank()
        V, O, F, S = b.all_names()
        return b.character_ids() or ["(no characters)"], V, O, F, b.item_ids() or ["(no items)"], S, b
    except Exception as e:
        print(f"[ComicBank] could not read bank at {BANK_ROOT}: {e}")
        return ["(bank not found)"], [], [], [], ["(bank not found)"], [], None


class ComicCharacter:
    @classmethod
    def INPUT_TYPES(cls):
        chars, V, O, F, _, _, _ = _safe_lists()
        return {
            "required": {
                "character": (chars,),
                "variant": ([DEFAULT] + V,),
                "outfit": ([DEFAULT, NONE] + O, {"tooltip": "(none) = no outfit: describe the clothes in extra_tags (Comic Studio's composed outfits)"}),
                "form": ([NONE] + F,),
                "ref_image": (["face", "turnaround", "outfit", "form"], {"tooltip": "Which reference image to output"}),
                "solo": ("BOOLEAN", {"default": True, "tooltip": "Add solo tags (turn off for multi-character panels)"}),
                "quality_tags": ("BOOLEAN", {"default": True, "tooltip": "Add the project's quality tags (turn off for 2nd+ character)"}),
                "full_body": ("BOOLEAN", {"default": False, "tooltip": "Force a full-body shot (tags in project.yaml > toggles; removes conflicting framing tags)"}),
                "simple_background": ("BOOLEAN", {"default": False, "tooltip": "Plain white background (removes scenery tags from extra_tags)"}),
            },
            "optional": {
                "items": ("STRING", {"default": INVENTORY, "tooltip": "Comma-separated item ids, (inventory) = the character's default items, empty = none"}),
                "item_states": ("STRING", {"default": "", "tooltip": "e.g. zangetsu_shikai=cracked"}),
                "extra_tags": ("STRING", {"default": "", "multiline": True, "tooltip": "Pose, expression, framing tags appended at the end"}),
                "lora_stack": ("LORA_STACK",),
                "outfit_colors": ("STRING", {"default": "", "tooltip": "Override the outfit's color slots, e.g. top=burgundy, skirt=cream (empty = the outfit's defaults; Info lists the slots)"}),
            },
        }

    RETURN_TYPES = ("STRING", "STRING", "STRING", "LORA_STACK", "IMAGE", "STRING", "FLOAT")
    RETURN_NAMES = ("positive", "negative", "natural", "lora_stack", "ref_image", "info", "height_scale")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = ("Builds a character's prompt from user/comic_bank (tags for SDXL, sentences for Qwen-Edit). height_scale = "
                   "identity.height_m / project reference_height_m, for Comic Composite On Plate.")

    @classmethod
    def IS_CHANGED(cls, **kw):
        return _bank_fingerprint() + json.dumps(kw, sort_keys=True, default=str)

    def run(self, character, variant, outfit, form, ref_image, solo, quality_tags, full_body=False,
            simple_background=False, items=INVENTORY, item_states="", extra_tags="", lora_stack=None,
            outfit_colors=""):
        b = _bank()
        it = None if (items or "").strip() == INVENTORY else split(items)
        states = dict(s.split("=", 1) for s in split(item_states) if "=" in s)
        colors = {k.strip(): v.strip() for k, v in (s.split("=", 1) for s in split(outfit_colors) if "=" in s)}
        try:
            a = b.assemble(character, variant=None if variant == DEFAULT else variant,
                           form=None if form == NONE else form, outfit=None if outfit == DEFAULT else outfit,
                           items=it, item_states={k.strip(): v.strip() for k, v in states.items()},
                           extra=extra_tags, solo=solo, quality=quality_tags,
                           full_body=full_body, simple_background=simple_background, colors=colors)
        except BankError as e:
            raise ValueError(f"[ComicBank] {e}")
        stack, missing = _lora_stack(a["loras"], lora_stack)
        img, found = _load_image(a["refs"].get(ref_image))
        cols = ", ".join(f"{k}={v}" for k, v in (a.get("colors") or {}).items())
        info = (f"{character} | variant {a['variant']} | outfit {a['outfit']} | form {a['form'] or '-'} | "
                f"items {', '.join(a['items']) or '-'} | loras {len(stack)}"
                + (f" | colors {cols}" if cols else "")
                + (f" | MISSING lora files: {', '.join(missing)}" if missing else "")
                + ("" if found else f" | no '{ref_image}' ref image yet"))
        ref_h = float(b.project.get("reference_height_m") or 1.70)
        hm = (b.character(character).get("identity") or {}).get("height_m")
        hs = float(hm) / ref_h if hm else 1.0
        info += f" | height {hm or '?'} m (x{hs:.2f})"
        return (a["pos"], a["neg"], a["natural"], stack, img, info, hs)


class ComicItem:
    @classmethod
    def INPUT_TYPES(cls):
        _, _, _, _, items, S, _ = _safe_lists()
        return {
            "required": {"item": (items,), "state": ([DEFAULT] + S,),
                         "quality_tags": ("BOOLEAN", {"default": False})},
            "optional": {"lora_stack": ("LORA_STACK",)},
        }

    RETURN_TYPES = ("STRING", "STRING", "STRING", "LORA_STACK", "IMAGE", "STRING")
    RETURN_NAMES = ("positive", "negative", "natural", "lora_stack", "ref_image", "info")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "An item from user/comic_bank/items: tags, sentence for Qwen-Edit, reference image, LoRA."

    @classmethod
    def IS_CHANGED(cls, **kw):
        return _bank_fingerprint() + json.dumps(kw, sort_keys=True, default=str)

    def run(self, item, state, quality_tags, lora_stack=None):
        try:
            a = _bank().assemble_item(item, None if state == DEFAULT else state, quality_tags)
        except BankError as e:
            raise ValueError(f"[ComicBank] {e}")
        stack, missing = _lora_stack(a["loras"], lora_stack)
        ref = a["refs"].get("state") or a["refs"].get("front") or a["refs"].get("sheet")
        img, found = _load_image(ref)
        info = f"{item} | state {a['state']} | loras {len(stack)}" + ("" if found else " | no ref image")
        if missing:
            info += f" | MISSING lora files: {', '.join(missing)}"
        return (a["pos"], a["neg"], a["natural"], stack, img, info)


class ComicEditInstruction:
    @classmethod
    def INPUT_TYPES(cls):
        _, _, _, _, items, S, _ = _safe_lists()
        return {
            "required": {
                "mode": (Bank.EDIT_MODES, {"tooltip": "swap_held: replace what the character holds. swap_anywhere: replace "
                                           "the item wherever it is. add_to_character: give them the item. custom: only your text."}),
                "item": ([NONE] + items,),
                "state": ([DEFAULT] + S,),
                "extra": ("STRING", {"default": "", "multiline": True,
                                     "tooltip": "More instructions, e.g. 'Also remove the white sash from his waist.'"}),
                "keep_unchanged": ("BOOLEAN", {"default": True, "tooltip": "Append: keep face, hair, clothes, pose, background"}),
            },
        }

    RETURN_TYPES = ("STRING", "IMAGE", "STRING")
    RETURN_NAMES = ("instruction", "item_ref", "info")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Writes a Qwen-Image-Edit instruction from a bank item (image 1 = your panel, image 2 = item_ref)."

    @classmethod
    def IS_CHANGED(cls, **kw):
        return _bank_fingerprint() + json.dumps(kw, sort_keys=True, default=str)

    def run(self, mode, item, state, extra, keep_unchanged):
        iid = None if item == NONE else item
        if mode != "custom" and not iid:
            raise ValueError("[ComicBank] pick an item for this mode, or use mode 'custom'")
        try:
            text, a = _bank().edit_instruction(mode, iid, None if state == DEFAULT else state, extra, keep_unchanged)
        except BankError as e:
            raise ValueError(f"[ComicBank] {e}")
        ref = None
        if a:
            ref = a["refs"].get("state") or a["refs"].get("front") or a["refs"].get("sheet")
        img, found = _load_image(ref)
        info = f"{mode} | {iid or '-'}" + (f" | ref {os.path.basename(ref)}" if found else " | no item ref (image 2 is blank)")
        return (text, img, info)


class ComicPanelSettings:
    @classmethod
    def INPUT_TYPES(cls):
        try:
            presets = list((_bank().project.get("aspect_presets") or {}).keys()) or ["portrait"]
        except Exception:
            presets = ["portrait"]
        return {"required": {"aspect": (presets, {"default": "portrait" if "portrait" in presets else presets[0]})}}

    RETURN_TYPES = (folder_paths.get_filename_list("checkpoints"), "INT", "INT", "INT", "FLOAT",
                    comfy.samplers.KSampler.SAMPLERS, comfy.samplers.KSampler.SCHEDULERS, "INT")
    RETURN_NAMES = ("ckpt_name", "width", "height", "steps", "cfg", "sampler_name", "scheduler", "clip_skip")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Panel size from the aspect presets plus the generation settings in project.yaml."

    @classmethod
    def IS_CHANGED(cls, **kw):
        return _bank_fingerprint() + json.dumps(kw, sort_keys=True)

    def run(self, aspect):
        p = _bank().project
        w, h = p["aspect_presets"][aspect]
        g = p["generation"]
        return (g["checkpoint"], int(w), int(h), int(g["steps"]), float(g["cfg"]), g["sampler"], g["scheduler"],
                -abs(int(g.get("clip_skip", 2))))


class ComicApplyLoraStack:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"model": ("MODEL",), "clip": ("CLIP",)}, "optional": {"lora_stack": ("LORA_STACK",)}}

    RETURN_TYPES = ("MODEL", "CLIP")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Applies a LORA_STACK (from Comic Character / Comic Item, or Efficiency stackers)."

    def run(self, model, clip, lora_stack=None):
        loader = comfy_nodes.LoraLoader()
        for name, sm, sc in (lora_stack or []):
            model, clip = loader.load_lora(model, clip, name, sm, sc)
        return (model, clip)


class ComicJoinText:
    @classmethod
    def INPUT_TYPES(cls):
        opt = {f"text_{c}": ("STRING", {"forceInput": True}) for c in "abcd"}
        return {"required": {"separator": ("STRING", {"default": ", "}),
                             "dedupe_tags": ("BOOLEAN", {"default": True})}, "optional": opt}

    RETURN_TYPES = ("STRING",)
    RETURN_NAMES = ("text",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Joins up to 4 prompts (e.g. two characters' tags). dedupe_tags removes repeated comma tags."

    def run(self, separator, dedupe_tags, **texts):
        parts = [texts[k] for k in sorted(texts) if texts.get(k)]
        if dedupe_tags and separator.strip() == ",":
            return (", ".join(dict.fromkeys(t for p in parts for t in split(p))),)
        return (separator.join(parts),)


class ComicLocation:
    @classmethod
    def INPUT_TYPES(cls):
        try:
            b = _bank()
            locs = b.location_ids() or ["(no locations)"]
            Vw, Lt = b.location_names()
        except Exception:
            locs, Vw, Lt = ["(bank not found)"], [], []
        return {"required": {"location": (locs,), "view": ([DEFAULT] + Vw,), "lighting": ([DEFAULT] + Lt,)}}

    RETURN_TYPES = ("STRING", "STRING", "STRING", "IMAGE", "STRING")
    RETURN_NAMES = ("positive", "negative", "natural", "plate", "info")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = ("A recurring place from user/comic_bank/locations: tags, sentence for Qwen-Edit, and the background plate "
                   "(refs/<view>_<lighting>.png) that every panel set there uses unchanged.")

    @classmethod
    def IS_CHANGED(cls, **kw):
        return _bank_fingerprint() + json.dumps(kw, sort_keys=True)

    def run(self, location, view, lighting):
        try:
            a = _bank().assemble_location(location, None if view == DEFAULT else view, None if lighting == DEFAULT else lighting)
        except BankError as e:
            raise ValueError(f"[ComicBank] {e}")
        img, found = _load_image(a["plate"])
        info = f"{location} | view {a['view']} | lighting {a['lighting']}" + ("" if found else
                f" | NO PLATE for {a['view']}_{a['lighting']} (make one first)")
        return (a["pos"], a["neg"], a["natural"], img, info)


POSE_DIR = os.path.join(folder_paths.get_input_directory(), "comic_poses", "single")


def _pose_lists():
    poses = sorted(os.path.splitext(f)[0] for f in os.listdir(POSE_DIR) if f.endswith(".png")) if os.path.isdir(POSE_DIR) else []
    spots = set()
    try:
        b = _bank()
        for lid in b.location_ids():
            for v in (b.location(lid).get("views") or {}).values():
                if isinstance(v, dict):
                    spots |= set((v.get("spots") or {}).keys())
    except Exception:
        pass
    return poses or ["(no poses)"], sorted(spots) or ["center"]


class ComicPlacementGuide:
    @classmethod
    def INPUT_TYPES(cls):
        poses, spots = _pose_lists()
        try:
            locs = _bank().location_ids() or ["(no locations)"]
        except Exception:
            locs = ["(bank not found)"]
        return {"required": {
            "location": (locs,), "view": ([DEFAULT],), "spot": (spots, {"default": "center" if "center" in spots else spots[0]}),
            "pose": (poses, {"default": "standing_front" if "standing_front" in poses else poses[0]}),
            "flip": ("BOOLEAN", {"default": False, "tooltip": "Mirror the pose left-right"}),
        }, "optional": {
            "face_toward": (["none", "left", "right"], {"default": "none", "tooltip":
                            "Turn toward the left or right of the panel (e.g. toward another character). Uses the turned "
                            "version of the pose and adds 'looking at another'. Never toward the viewer."}),
            "turn_style": (["face_visible", "over_shoulder"], {"default": "face_visible", "tooltip":
                           "face_visible: body three-quarter to the viewer, only head/eyes turn. over_shoulder: seen "
                           "mostly from behind, face in profile."}),
        }}

    RETURN_TYPES = ("IMAGE", "IMAGE", "STRING", "STRING", "STRING")
    RETURN_NAMES = ("guide", "pose_image", "pose_tags", "info", "qwen_hint")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = ("Places a pose from the pose library (input/comic_poses/single) at a named spot of a location, at the size a "
                   "reference_height_m person has there. guide -> Qwen image 3 and Comic Composite On Plate; pose_image -> "
                   "OpenPose ControlNet for the character render; pose_tags -> the character's extra tags.")

    @classmethod
    def IS_CHANGED(cls, **kw):
        return _bank_fingerprint() + json.dumps(kw, sort_keys=True)

    def run(self, location, view, spot, pose, flip, face_toward="none", turn_style="face_visible"):
        b = _bank()
        hint = ""
        if face_toward != "none":
            # turned poses face image-LEFT as drawn; their *_right twin faces image-right (poses.py mirror())
            base = pose[:-6] if pose.endswith("_right") else pose
            if not os.path.isfile(os.path.join(POSE_DIR, f"{base}_right.png")):
                base = "standing_three_quarter"          # front-facing poses can't turn: use the turned stand
            pose = f"{base}_right" if face_toward == "right" else base
            flip = False
            side = "right" if face_toward == "right" else "left"
            if turn_style == "over_shoulder":
                hint = (f"The person stands turned toward the {side} side of the scene, seen mostly from behind, with their "
                        f"face in profile looking toward the {side} (at the other person if there is one).")
            else:
                hint = ("Show the person from the front three-quarter, exactly as posed in image 2: their chest and face "
                        "point toward the viewer and their back is NOT visible. Only their head and eyes turn slightly "
                        f"toward the {side} side of the scene (toward the other person if there is one), not at the viewer.")
        L = b.location(location)
        views = L.get("views") or {}
        vname = views.get("default") if view == DEFAULT else view
        spots = (views.get(vname) or {}).get("spots") or {}
        if spot not in spots:
            raise ValueError(f"[ComicBank] location {location} / view {vname} has no spot '{spot}' (has: {', '.join(spots)})")
        a = b.assemble_location(location, vname, None)
        if not a["plate"]:
            raise ValueError(f"[ComicBank] location {location} has no plate for view {vname}")
        W, H = Image.open(a["plate"]).size
        src = Image.open(os.path.join(POSE_DIR, f"{pose}.png")).convert("RGB")
        if flip:
            src = ImageOps.mirror(src)            # note: OpenPose limb colors stay as drawn (left/right swap)
        arr = np.array(src.convert("L"))
        ys, xs = np.nonzero(arr > 20)
        fig = src.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
        sp = spots[spot]
        ref = Image.open(os.path.join(POSE_DIR, "standing_front.png")).convert("L")   # height reference: standing figure
        ra = np.array(ref); rys = np.nonzero(ra > 20)[0]
        scale = (float(sp["height"]) * H) / float(rys.max() - rys.min() + 1)
        fig = fig.resize((max(1, round(fig.width * scale)), max(1, round(fig.height * scale))), Image.LANCZOS)
        # horizontal anchor: the figure's own center of mass, so poses with one arm out stay over the feet
        fx = np.nonzero(np.array(fig.convert("L")) > 20)[1].mean() if fig.width > 1 else fig.width / 2
        canvas = Image.new("RGB", (W, H), "black")
        canvas.paste(fig, (int(sp["feet"][0] * W - fx), int(sp["feet"][1] * H) - fig.height))
        g = torch.from_numpy(np.array(canvas).astype(np.float32) / 255.0)[None,]
        p = torch.from_numpy(np.array(src).astype(np.float32) / 255.0)[None,]
        tags_file = os.path.join(BANK_ROOT, "poses", "single.yaml")
        tags = ""
        if os.path.isfile(tags_file):
            import yaml
            tags = (yaml.safe_load(open(tags_file, encoding="utf-8")) or {}).get(pose, "")
        if face_toward != "none":
            tags = ", ".join(t for t in (tags, "looking to the side, looking at another") if t)
        return (g, p, tags, f"{location} | {vname} | spot {spot} | pose {pose}" + (" (flipped)" if flip else "")
                + (f" | facing {face_toward} ({turn_style})" if face_toward != "none" else ""), hint)


PAIR_DIR = os.path.join(folder_paths.get_input_directory(), "comic_poses", "pair")


def _place_figure(src, W, H, sp, dx_heights=0.0):
    """Draw an OpenPose figure (library image) into a W x H canvas at spot sp, sized for a reference-height person;
    dx_heights shifts it sideways, in figure heights."""
    arr = np.array(src.convert("L"))
    ys, xs = np.nonzero(arr > 20)
    fig = src.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    ref = np.array(Image.open(os.path.join(POSE_DIR, "standing_front.png")).convert("L"))
    rys = np.nonzero(ref > 20)[0]
    scale = (float(sp["height"]) * H) / float(rys.max() - rys.min() + 1)
    fig = fig.resize((max(1, round(fig.width * scale)), max(1, round(fig.height * scale))), Image.LANCZOS)
    fx = np.nonzero(np.array(fig.convert("L")) > 20)[1].mean() if fig.width > 1 else fig.width / 2
    canvas = Image.new("RGB", (W, H), "black")
    cx = sp["feet"][0] * W + dx_heights * float(sp["height"]) * H
    canvas.paste(fig, (int(cx - fx), int(sp["feet"][1] * H) - fig.height))
    return canvas


class ComicPairGuide:
    @classmethod
    def INPUT_TYPES(cls):
        _, spots = _pose_lists()
        try:
            locs = _bank().location_ids() or ["(no locations)"]
            import yaml
            pairs = list((yaml.safe_load(open(os.path.join(BANK_ROOT, "poses", "pairs.yaml"), encoding="utf-8")) or {}).keys())
        except Exception:
            locs, pairs = ["(bank not found)"], []
        return {"required": {
            "location": (locs,), "view": ([DEFAULT],), "spot": (spots, {"default": "center" if "center" in spots else spots[0],
                                                                       "tooltip": "Where the PAIR stands (its center)"}),
            "pair": (pairs or ["(no pairs)"],),
        }}

    RETURN_TYPES = ("IMAGE", "IMAGE", "STRING", "STRING", "STRING", "IMAGE", "IMAGE", "STRING", "STRING", "MASK", "STRING",
                    "IMAGE", "MASK", "MASK", "STRING")
    RETURN_NAMES = ("guide_a", "pose_image_a", "pose_tags_a", "info", "qwen_hint_a",
                    "guide_b", "pose_image_b", "pose_tags_b", "qwen_hint_b", "contact_mask", "contact_fix",
                    "guide_pair", "side_mask_a", "side_mask_b", "joint_scene")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = ("A two-person pose (poses/pairs.yaml): A = left person facing right, B = right person facing left. Place A "
                   "first, then B into A's result; B's hint makes the contact (hand on shoulder, handing over...).")

    @classmethod
    def IS_CHANGED(cls, **kw):
        return _bank_fingerprint() + json.dumps(kw, sort_keys=True)

    def run(self, location, view, spot, pair):
        import yaml
        b = _bank()
        L = b.location(location)
        views = L.get("views") or {}
        vname = views.get("default") if view == DEFAULT else view
        spots = (views.get(vname) or {}).get("spots") or {}
        if spot not in spots:
            raise ValueError(f"[ComicBank] location {location} / view {vname} has no spot '{spot}'")
        a = b.assemble_location(location, vname, None)
        W, H = Image.open(a["plate"]).size
        P = (yaml.safe_load(open(os.path.join(BANK_ROOT, "poses", "pairs.yaml"), encoding="utf-8")) or {})[pair]
        gap = float(P.get("gap", 0.3))
        out = []
        for side, dx in (("a", -gap / 2), ("b", gap / 2)):
            src = Image.open(os.path.join(PAIR_DIR, f"{pair}_{side}.png")).convert("RGB")
            g = _place_figure(src, W, H, spots[spot], dx)
            out.append((torch.from_numpy(np.array(g).astype(np.float32) / 255.0)[None,],
                        torch.from_numpy(np.array(src).astype(np.float32) / 255.0)[None,],
                        P.get(f"tags_{side}", ""), P.get(f"hint_{side}", "")))
        info = f"{location} | {vname} | spot {spot} | pair {pair} (A left, B right)"
        # contact region (for the contact-fix pass); empty mask if the pair has no contact
        sp = spots[spot]
        cm = torch.zeros((1, H, W), dtype=torch.float32)
        if P.get("contact"):
            fh = float(sp["height"]) * H / 0.895                     # pixels per figure height (eyes..ankles = 0.895)
            cx = sp["feet"][0] * W + float(P["contact"][0]) * fh
            cy = sp["feet"][1] * H - (0.95 - float(P["contact"][1])) * fh
            r = float(P.get("contact_radius", 0.15)) * fh
            yy, xx = torch.meshgrid(torch.arange(H).float(), torch.arange(W).float(), indexing="ij")
            d = torch.sqrt((xx - cx) ** 2 + ((yy - cy) * 0.8) ** 2)
            cm[0] = ((r - d) / (r * 0.35)).clamp(0, 1)                  # soft edge
            info += " | contact fix on"
        gp = torch.maximum(out[0][0], out[1][0])                        # both figures in one guide
        half = torch.zeros((1, H, W), dtype=torch.float32)
        half[0, :, : int(sp["feet"][0] * W)] = 1.0                       # left of the pair's center = A
        return (out[0][0], out[0][1], out[0][2], info, out[0][3], out[1][0], out[1][1], out[1][2], out[1][3],
                cm, P.get("fix", ""), gp, half, 1.0 - half, P.get("joint", ""))


class ComicHooksFromStack:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"lora_stack": ("LORA_STACK",)}}

    RETURN_TYPES = ("HOOKS",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = ("Turns a character's LORA_STACK (Comic Character) into HOOKS for regional prompting: attach them to that "
                   "character's conditioning (Conditioning Set Properties + mask) so the LoRA only acts in their region.")

    _cache = {}

    def run(self, lora_stack):
        import comfy.hooks, comfy.utils
        hooks = comfy.hooks.HookGroup()
        for name, sm, sc in (lora_stack or []):
            path = folder_paths.get_full_path("loras", name)
            if not path:
                continue
            if path not in ComicHooksFromStack._cache:
                ComicHooksFromStack._cache = {path: comfy.utils.load_torch_file(path, safe_load=True)}
            hooks = hooks.clone_and_combine(comfy.hooks.create_hook_lora(lora=ComicHooksFromStack._cache[path],
                                                                          strength_model=sm, strength_clip=sc))
        return (hooks,)


class ComicPairPoseImage:
    @classmethod
    def INPUT_TYPES(cls):
        try:
            import yaml
            pairs = list((yaml.safe_load(open(os.path.join(BANK_ROOT, "poses", "pairs.yaml"), encoding="utf-8")) or {}).keys())
        except Exception:
            pairs = []
        return {"required": {
            "pair": (pairs or ["(no pairs)"],),
            "height_scale_a": ("FLOAT", {"default": 1.0, "min": 0.3, "max": 3.0, "step": 0.01}),
            "height_scale_b": ("FLOAT", {"default": 1.0, "min": 0.3, "max": 3.0, "step": 0.01}),
            "width": ("INT", {"default": 1152, "min": 256, "max": 4096, "step": 8}),
            "height": ("INT", {"default": 896, "min": 256, "max": 4096, "step": 8}),
            "region_grow": ("FLOAT", {"default": 0.10, "min": 0.0, "max": 0.5, "step": 0.01,
                                      "tooltip": "How far each person's region reaches around their skeleton (figure heights)"}),
        }}

    RETURN_TYPES = ("IMAGE", "MASK", "MASK")
    RETURN_NAMES = ("pose_image", "region_a", "region_b")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = ("Both halves of a two-person pose in ONE frame, at the characters' real relative heights, plus a body-shaped "
                   "region mask per person, for rendering both characters together with regional LoRAs.")

    def run(self, pair, height_scale_a, height_scale_b, width, height, region_grow):
        import yaml, cv2
        P = (yaml.safe_load(open(os.path.join(BANK_ROOT, "poses", "pairs.yaml"), encoding="utf-8")) or {})[pair]
        gap = float(P.get("gap", 0.3))
        tallest = max(height_scale_a, height_scale_b)
        fig_ref = 0.84 * height / tallest                    # reference-height figure (eyes..ankles) in pixels
        feet_y = int(0.95 * height)
        canvas = np.zeros((height, width, 3), np.uint8)
        regions = []
        for side, hs, dx in (("a", height_scale_a, -gap / 2), ("b", height_scale_b, gap / 2)):
            src = np.array(Image.open(os.path.join(PAIR_DIR, f"{pair}_{side}.png")).convert("RGB"))
            g = src.max(-1) > 20
            ys, xs = np.nonzero(g)
            crop = src[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            ref = np.array(Image.open(os.path.join(POSE_DIR, "standing_front.png")).convert("L"))
            rys = np.nonzero(ref > 20)[0]
            k = fig_ref * hs / float(rys.max() - rys.min() + 1)
            crop = cv2.resize(crop, (max(1, round(crop.shape[1] * k)), max(1, round(crop.shape[0] * k))), interpolation=cv2.INTER_AREA)
            cx = width / 2 + dx * fig_ref
            fx = np.nonzero(crop.max(-1) > 20)[1].mean()
            x0, y0 = int(cx - fx), feet_y - crop.shape[0]
            layer = np.zeros_like(canvas)
            xa, ya = max(0, x0), max(0, y0)
            xb, yb = min(width, x0 + crop.shape[1]), min(height, y0 + crop.shape[0])
            layer[ya:yb, xa:xb] = crop[ya - y0:yb - y0, xa - x0:xb - x0]
            canvas = np.maximum(canvas, layer)
            m = (layer.max(-1) > 20).astype(np.uint8)
            r = max(3, int(region_grow * fig_ref * hs))
            m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
            m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), r / 3)
            regions.append(torch.from_numpy(m.clip(0, 1))[None,])
        return (torch.from_numpy(canvas.astype(np.float32) / 255.0)[None,], regions[0], regions[1])


class ComicPersonMasks:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": ("IMAGE",),
                             "feather": ("INT", {"default": 3, "min": 0, "max": 30}),
                             "grow": ("INT", {"default": 2, "min": 0, "max": 30, "tooltip": "Grow each silhouette a little "
                                      "into the background (never into the other person)"})}}

    RETURN_TYPES = ("MASK", "MASK")
    RETURN_NAMES = ("left_person", "right_person")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = ("Exact, NON-overlapping silhouettes of the two people in an image (person instance segmentation), "
                   "left and right. Where they overlap, each pixel goes to the person the detector is surest about.")

    def run(self, image, feather, grow):
        import cv2
        from ultralytics import YOLO
        if not hasattr(ComicPersonMasks, "_yolo"):
            ComicPersonMasks._yolo = YOLO(os.path.join(folder_paths.models_dir, "ultralytics", "segm", "person_yolov8m-seg.pt"))
        arr = (image[0].clamp(0, 1).cpu().numpy() * 255).astype(np.uint8)[..., ::-1].copy()
        H, W = arr.shape[:2]
        res = ComicPersonMasks._yolo(arr, verbose=False, retina_masks=True)[0]
        if res.masks is None or len(res.masks) < 2:
            raise ValueError("[ComicBank] fewer than two people found in the image")
        probs = [cv2.resize(m, (W, H)) for m in res.masks.data.cpu().numpy()]
        areas = [float((p > 0.5).sum()) for p in probs]
        top = sorted(range(len(probs)), key=lambda i: -areas[i])[:2]
        top.sort(key=lambda i: np.nonzero(probs[i] > 0.5)[1].mean())          # left person first
        pa, pb = probs[top[0]], probs[top[1]]
        a = (pa > 0.5) & ~((pb > 0.5) & (pb > pa))
        b = (pb > 0.5) & ~a
        out = []
        for m, other in ((a, b), (b, a)):
            m = m.astype(np.uint8)
            if grow:
                k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grow + 1, 2 * grow + 1))
                m = cv2.dilate(m, k) & (1 - other.astype(np.uint8))
            mf = m.astype(np.float32)
            if feather:
                mf = cv2.GaussianBlur(mf, (0, 0), feather / 2) * (1 - other.astype(np.float32))
            out.append(torch.from_numpy(mf.clip(0, 1))[None,])
        return (out[0], out[1])


ASSET_DIRS = ("comic_poses", "comic_refs", "comic_locations")


def _asset_files():
    base = folder_paths.get_input_directory()
    out = []
    for d in ASSET_DIRS:
        top = os.path.join(base, d)
        for dp, _, fs in os.walk(top):
            for f in fs:
                if f.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
                    out.append(os.path.relpath(os.path.join(dp, f), base).replace(os.sep, "/"))
    return sorted(out) or ["(no assets)"]


class ComicLoadImage:
    """Loads a project asset (input/comic_poses|comic_refs|comic_locations). Those folders are junctions into the
    comic-studio repo, and ComfyUI's LoadImage refuses files whose real path is outside input/."""
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": (_asset_files(),)}}

    RETURN_TYPES = ("IMAGE", "MASK")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Load Image for the Comic Studio assets (poses, refs, plates), which live in the comic-studio repo."

    @classmethod
    def IS_CHANGED(cls, image):
        p = cls._path(image)
        return os.path.getmtime(p) if os.path.isfile(p) else ""

    @staticmethod
    def _path(image):
        rel = os.path.normpath(image.replace("/", os.sep))
        if rel.startswith("..") or os.path.isabs(rel) or rel.split(os.sep)[0] not in ASSET_DIRS:
            raise ValueError(f"[ComicBank] not a comic asset: {image}")
        return os.path.join(folder_paths.get_input_directory(), rel)

    def run(self, image):
        im = ImageOps.exif_transpose(Image.open(self._path(image)))
        rgb = torch.from_numpy(np.array(im.convert("RGB")).astype(np.float32) / 255.0)[None,]
        if "A" in im.getbands():
            mask = 1.0 - torch.from_numpy(np.array(im.getchannel("A")).astype(np.float32) / 255.0)
        else:
            mask = torch.zeros((im.height, im.width), dtype=torch.float32)
        return (rgb, mask[None,])


class ComicPasteRegion:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"base": ("IMAGE",), "edited": ("IMAGE", {"tooltip": "e.g. Qwen-Edit output (any size; it is "
                                                                                "scaled to cover base, center crop)"}),
                             "mask": ("MASK", {"tooltip": "Where to take the edited pixels (soft mask, base size)"})}}

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Pastes 'edited' into 'base' only inside 'mask' (rest of the panel stays pixel-identical). Empty mask = no change."

    def run(self, base, edited, mask):
        import torch.nn.functional as F
        B = base[0:1]
        H, W = B.shape[1], B.shape[2]
        m = mask[0:1]
        if m.shape[-2:] != (H, W):
            m = F.interpolate(m[None].float(), size=(H, W), mode="bilinear", align_corners=False)[0]
        if float(m.max()) <= 0:
            return (B,)
        e = edited[0:1].permute(0, 3, 1, 2)
        s = max(W / e.shape[-1], H / e.shape[-2])
        nh, nw = max(H, round(e.shape[-2] * s)), max(W, round(e.shape[-1] * s))
        e = F.interpolate(e, size=(nh, nw), mode="bilinear", align_corners=False)
        y0, x0 = (nh - H) // 2, (nw - W) // 2
        e = e[..., y0:y0 + H, x0:x0 + W].permute(0, 2, 3, 1)
        mm = m[0].clamp(0, 1)[..., None]
        return ((B[0] * (1 - mm) + e[0] * mm)[None].clamp(0, 1),)


class ComicCompositeOnPlate:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {
            "plate": ("IMAGE",), "placed": ("IMAGE", {"tooltip": "The image with the character placed (e.g. Qwen-Edit output)"}),
            "person_mask": ("MASK", {"tooltip": "Mask of the character in 'placed' (person segmentation)"}),
            "shadow_strength": ("FLOAT", {"default": 0.45, "min": 0.0, "max": 1.0, "step": 0.05}),
            "shadow_height": ("INT", {"default": 16, "min": 2, "max": 200, "tooltip": "Vertical radius of the contact shadow in pixels"}),
            "edge_feather": ("INT", {"default": 2, "min": 0, "max": 20}),
            "edge_shrink": ("INT", {"default": 2, "min": 0, "max": 10, "tooltip": "Pull the cut-out edge inward (removes halos)"}),
            "height_scale": ("FLOAT", {"default": 1.0, "min": 0.3, "max": 3.0, "step": 0.01,
                                       "tooltip": "Character height / guide height (Comic Character > height_scale). Feet stay on the guide."}),
        }, "optional": {
            "keep": (["guide_person", "all_people"], {"default": "guide_person", "tooltip": "guide_person: paste only the "
                     "person standing on the guide. all_people: paste everyone as one group (two-person poses drawn together)."}),
            "guide": ("IMAGE", {"tooltip": "Placement guide (OpenPose figure in the plate). If connected, the character is scaled "
                                           "to the figure's height and stood on its feet, whatever size Qwen drew."}),
            "prev_mask": ("MASK", {"tooltip": "person_mask of the character already in the plate (previous composite)"}),
            "prev_guide": ("IMAGE", {"tooltip": "That character's placement guide. If they stand nearer the camera, they "
                                                "stay in front: this character is hidden behind them where they overlap."}),
        }}

    RETURN_TYPES = ("IMAGE", "MASK")
    RETURN_NAMES = ("image", "person_mask")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = ("Pastes the character from 'placed' into the untouched plate (the background stays pixel-identical) and adds a "
                   "soft contact shadow under the feet. Drops flat black shadow blobs that Qwen sometimes draws.")

    def run(self, plate, placed, person_mask, shadow_strength, shadow_height, edge_feather, edge_shrink=2, keep="guide_person",
            height_scale=1.0, guide=None, prev_mask=None, prev_guide=None):
        import torch.nn.functional as F
        P = plate[0:1]
        H, W = P.shape[1], P.shape[2]

        def cover(t, mode):                       # scale to cover the plate, then center-crop (like ImageScale crop=center)
            h, w = t.shape[-2], t.shape[-1]
            s = max(W / w, H / h)
            nh, nw = max(H, round(h * s)), max(W, round(w * s))
            t = F.interpolate(t, size=(nh, nw), mode=mode, **({} if mode == "nearest" else {"align_corners": False}))
            y0, x0 = (nh - H) // 2, (nw - W) // 2
            return t[..., y0:y0 + H, x0:x0 + W]

        img = cover(placed[0:1].permute(0, 3, 1, 2), "bilinear").permute(0, 2, 3, 1)
        m = cover(person_mask[0:1].unsqueeze(1).float(), "bilinear")[0, 0]
        m = (m > 0.5).float()
        if m.sum() < 10:
            raise ValueError("[ComicBank] no person found in the placed image")
        # several people in 'placed' (2nd+ character of a panel): pick the one standing on the guide. Per-instance
        # segmentation first: people who touch (hand on shoulder) merge into one blob in a combined mask.
        if guide is not None and keep == "guide_person":
            try:
                from ultralytics import YOLO
                import cv2
                if not hasattr(ComicCompositeOnPlate, "_yolo"):
                    ComicCompositeOnPlate._yolo = YOLO(os.path.join(folder_paths.models_dir, "ultralytics", "segm",
                                                                    "person_yolov8m-seg.pt"))
                arr = (img[0].clamp(0, 1).cpu().numpy() * 255).astype(np.uint8)[..., ::-1].copy()
                res = ComicCompositeOnPlate._yolo(arr, verbose=False, retina_masks=True)[0]
                gd1 = cover(guide[0:1].permute(0, 3, 1, 2), "bilinear")[0].max(0).values > 0.08
                if res.masks is not None and len(res.masks) > 1 and gd1.any():
                    gy1, gx1 = torch.nonzero(gd1, as_tuple=True)
                    gx0_, gy0_, gx1_, gy1_ = int(gx1.min()), int(gy1.min()), int(gx1.max()), int(gy1.max())
                    best, best_m = -1.0, None
                    for inst in res.masks.data.cpu().numpy():
                        im_ = cv2.resize(inst, (W, H)) > 0.5
                        ys_, xs_ = np.nonzero(im_)
                        if len(ys_) < 50:
                            continue
                        # overlap of the instance's box with the guide box, relative to the instance box
                        bx0, by0, bx1, by1 = xs_.min(), ys_.min(), xs_.max(), ys_.max()
                        ox = max(0, min(bx1, gx1_) - max(bx0, gx0_)); oy = max(0, min(by1, gy1_) - max(by0, gy0_))
                        score = ox * oy / float((bx1 - bx0 + 1) * (by1 - by0 + 1)) - abs((bx0 + bx1) / 2 - (gx0_ + gx1_) / 2) / W
                        if score > best:
                            best, best_m = score, im_
                    if best_m is not None:
                        m = torch.from_numpy(best_m.astype(np.float32)).to(m.device)
            except Exception as e:
                print(f"[ComicBank] instance selection skipped: {e}")
        if guide is not None and keep == "guide_person":
            import cv2
            gd0 = cover(guide[0:1].permute(0, 3, 1, 2), "bilinear")[0].max(0).values > 0.08
            if gd0.any():
                gy0, gx0 = torch.nonzero(gd0, as_tuple=True)
                gb = (int(gx0.min()), int(gy0.min()), int(gx0.max()), int(gy0.max()))
                pad_x, pad_y = int((gb[2] - gb[0]) * 0.25) + 10, int((gb[3] - gb[1]) * 0.15) + 10
                n_, lab_, st_, _ = cv2.connectedComponentsWithStats((m > 0).cpu().numpy().astype(np.uint8))
                best, keep_ids = 0, []
                for i in range(1, n_):
                    x, y, w, h, a = st_[i]
                    ox = max(0, min(x + w, gb[2] + pad_x) - max(x, gb[0] - pad_x))
                    oy = max(0, min(y + h, gb[3] + pad_y) - max(y, gb[1] - pad_y))
                    if ox * oy > 0 and a > 50:
                        keep_ids.append((ox * oy, i))
                if keep_ids:
                    keep_ids.sort(reverse=True)
                    main = keep_ids[0][1]
                    keep = np.isin(lab_, [i for ov, i in keep_ids if ov >= keep_ids[0][0] * 0.05 or i == main])
                    m = m * torch.from_numpy(keep).to(m.device).float()
        # Qwen's flat shadow under the feet: dark, colorless pixels in the bottom strip of the figure. Removed BEFORE
        # measuring, so the soles (and the guide scaling) use the real feet, not the shadow blob.
        ys, xs = torch.nonzero(m > 0, as_tuple=True)
        top, bot = int(ys.min()), int(ys.max())
        px = img[0]
        sat = px.max(-1).values - px.min(-1).values
        rows = torch.arange(H, device=m.device)[:, None]
        dark = ((px.mean(-1) < 0.3) & (sat < 0.12) & (rows > bot - int((bot - top) * 0.12)) & (m > 0)).cpu().numpy().astype("uint8")
        import cv2
        n, lab, st, _ = cv2.connectedComponentsWithStats(dark)
        disc = np.zeros_like(dark)
        mnp = (m > 0).cpu().numpy()
        low_rows = mnp[bot - int((bot - top) * 0.12):bot + 1]
        cols = np.nonzero(low_rows.any(0))[0]
        stance = (cols.max() - cols.min() + 1) if len(cols) else 1
        for i in range(1, n):                         # the shadow disc is a wide, flat blob spanning the whole stance;
            x, y, w, h, a = st[i]                     # shoes (even black ones) are compact and narrower
            # ...and it is the lowest thing in the figure; shoes have soles (or the floor) under them
            if a > max(400, int(m.sum().item() * 0.01)) and w >= 2.5 * h and w >= 0.8 * stance and y + h >= bot - 3:
                disc[lab == i] = 1
        if disc.any():                                # include its soft anti-aliased rim (dark-grey, colorless)
            rim = cv2.dilate(disc, np.ones((7, 7), np.uint8))
            soft = ((px.mean(-1) < 0.55) & (sat < 0.1)).cpu().numpy()
            disc = disc | (rim.astype(bool) & soft)
            m = m * ~torch.from_numpy(disc.astype(bool)).to(m.device)
        # halo: shrink the cut-out, then drop near-white, low-saturation pixels left at the edge
        if edge_shrink > 0:
            k2 = 2 * edge_shrink + 1
            m = 1 - F.max_pool2d((1 - m)[None, None], k2, 1, edge_shrink)[0, 0]
            band = m - (1 - F.max_pool2d((1 - m)[None, None], 7, 1, 3)[0, 0])
            px = img[0]
            whiteish = (px.min(-1).values > 0.70) & ((px.max(-1).values - px.min(-1).values) < 0.09)
            m = m * ~((band > 0) & whiteish)
        if guide is not None:                            # rescale the character to the guide figure and stand it on its feet
            gd = cover(guide[0:1].permute(0, 3, 1, 2), "bilinear")[0].max(0).values > 0.08
            if gd.any():
                gy, gx = torch.nonzero(gd, as_tuple=True)
                g_top, g_bot = int(gy.min()), int(gy.max())
                target_h = (g_bot - g_top) * 1.12 * height_scale       # eyes-to-ankles -> head-top-to-soles, x character height
                target_feet = g_bot + int((g_bot - g_top) * 0.035)
                target_cx = int(gx.float().median())
                ys, xs = torch.nonzero(m > 0, as_tuple=True)
                y0, y1, x0, x1 = int(ys.min()), int(ys.max()) + 1, int(xs.min()), int(xs.max()) + 1
                sc = target_h / (y1 - y0)
                crop_i = img[0, y0:y1, x0:x1].permute(2, 0, 1)[None]
                crop_m = m[y0:y1, x0:x1][None, None]
                nh, nw = max(2, round((y1 - y0) * sc)), max(2, round((x1 - x0) * sc))
                ci = F.interpolate(crop_i, size=(nh, nw), mode="bicubic", align_corners=False).clamp(0, 1)[0].permute(1, 2, 0)
                cm = F.interpolate(crop_m, size=(nh, nw), mode="bilinear", align_corners=False)[0, 0]
                cm = (cm > 0.5).float()
                pcx = (xs.float().median() - x0) * sc                    # character's own center inside the crop
                ty, tx = target_feet - nh, int(target_cx - pcx)
                new_img, new_m = torch.zeros_like(img[0]), torch.zeros_like(m)
                sy0, sx0 = max(0, -ty), max(0, -tx)
                dy0, dx0 = max(0, ty), max(0, tx)
                hh, ww = min(nh - sy0, H - dy0), min(nw - sx0, W - dx0)
                if hh > 0 and ww > 0:
                    new_img[dy0:dy0 + hh, dx0:dx0 + ww] = ci[sy0:sy0 + hh, sx0:sx0 + ww]
                    new_m[dy0:dy0 + hh, dx0:dx0 + ww] = cm[sy0:sy0 + hh, sx0:sx0 + ww]
                    img, m = new_img[None], new_m
        ys, xs = torch.nonzero(m > 0, as_tuple=True)
        feet = int(ys.max())
        low = xs[ys > feet - 40]
        cx = int(low.float().median()) if len(low) else int(xs.float().median())
        rx = max(4, int((int(xs.max()) - int(xs.min())) * 0.55))
        # soft elliptical contact shadow
        yy, xx = torch.meshgrid(torch.arange(H, device=m.device).float(), torch.arange(W, device=m.device).float(), indexing="ij")
        sh = (((xx - cx) / rx) ** 2 + ((yy - (feet - shadow_height * 0.5)) / shadow_height) ** 2) <= 1.0   # centered just above the soles
        sh = sh.float()[None, None]
        k = 41
        g = torch.exp(-((torch.arange(k, device=m.device).float() - k // 2) ** 2) / (2 * 9.0 ** 2)); g = g / g.sum()
        sh = F.conv2d(F.conv2d(sh, g.view(1, 1, 1, k), padding=(0, k // 2)), g.view(1, 1, k, 1), padding=(k // 2, 0))[0, 0]
        sh = sh / max(float(sh.max()), 1e-6) * shadow_strength
        mm = m[None, None]
        if edge_feather > 0:
            kf = 2 * edge_feather + 1
            mm = F.avg_pool2d(F.max_pool2d(1 - mm, 3, 1, 1) * -1 + 1, kf, 1, edge_feather)   # erode 1px, then soften
        mm = mm[0, 0].clamp(0, 1)
        if prev_mask is not None and prev_guide is not None and guide is not None:
            def feet_y(gimg):
                gg = cover(gimg[0:1].permute(0, 3, 1, 2), "bilinear")[0].max(0).values > 0.08
                return int(torch.nonzero(gg, as_tuple=True)[0].max()) if gg.any() else -1
            if feet_y(prev_guide) > feet_y(guide):          # the other person stands nearer: they cover this one
                pm = cover(prev_mask[0:1].unsqueeze(1).float(), "bilinear")[0, 0].clamp(0, 1)
                mm = mm * (1 - pm)
                sh = sh * (1 - pm)
        base = P[0] * (1 - sh[..., None])
        out = base * (1 - mm[..., None]) + img[0] * mm[..., None]
        return (out[None].clamp(0, 1), mm[None])


NODE_CLASS_MAPPINGS = {
    "ComicLoadImage": ComicLoadImage,
    "ComicPersonMasks": ComicPersonMasks,
    "ComicHooksFromStack": ComicHooksFromStack,
    "ComicPairPoseImage": ComicPairPoseImage,
    "ComicPasteRegion": ComicPasteRegion,
    "ComicPairGuide": ComicPairGuide,
    "ComicPlacementGuide": ComicPlacementGuide,
    "ComicLocation": ComicLocation,
    "ComicCompositeOnPlate": ComicCompositeOnPlate,
    "ComicCharacter": ComicCharacter,
    "ComicItem": ComicItem,
    "ComicEditInstruction": ComicEditInstruction,
    "ComicPanelSettings": ComicPanelSettings,
    "ComicApplyLoraStack": ComicApplyLoraStack,
    "ComicJoinText": ComicJoinText,
}
NODE_DISPLAY_NAME_MAPPINGS = {
    "ComicLoadImage": "Comic Load Image (assets)",
    "ComicPersonMasks": "Comic Person Masks (2 people, exact)",
    "ComicHooksFromStack": "Comic LoRA Stack to Hooks (regional)",
    "ComicPairPoseImage": "Comic Pair Pose Image (+ regions)",
    "ComicPasteRegion": "Comic Paste Region (masked)",
    "ComicPairGuide": "Comic Pair Guide (two-person pose)",
    "ComicPlacementGuide": "Comic Placement Guide (pose + spot)",
    "ComicLocation": "Comic Location",
    "ComicCompositeOnPlate": "Comic Composite On Plate",
    "ComicCharacter": "Comic Character",
    "ComicItem": "Comic Item",
    "ComicEditInstruction": "Comic Edit Instruction (Qwen)",
    "ComicPanelSettings": "Comic Panel Settings",
    "ComicApplyLoraStack": "Comic Apply LoRA Stack",
    "ComicJoinText": "Comic Join Text",
}


# --- small API so the UI can filter dropdowns to the selected character ---
try:
    from aiohttp import web
    from server import PromptServer

    @PromptServer.instance.routes.get("/comic_bank/options")
    async def _comic_bank_options(request):
        cid = request.rel_url.query.get("character", "")
        try:
            return web.json_response(_bank().options(cid))
        except Exception as e:
            return web.json_response({"error": str(e)}, status=404)
except Exception as e:  # running outside ComfyUI
    print(f"[ComicBank] options route not registered: {e}")
