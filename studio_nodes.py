"""Nodes used by Comic Studio recipes: place rendered character layers on a plate (with shadows and defringing),
and give each layer's visible mask or the integration band."""
import json
import os

import numpy as np
import torch
from PIL import Image

import folder_paths

BANK_ROOT = os.path.abspath(os.environ.get("COMIC_BANK") or os.path.join(folder_paths.get_user_directory(), "comic_bank"))   # user/comic_bank (junction to the repo's bank/ in the dev setup)

CAT = "Comic Studio/Panel tools"


def _layer_rgba(spec):
    """Load a rendered layer (output/comic_studio/...) as RGBA float array."""
    sub = os.path.normpath(spec["subfolder"].replace("/", os.sep))
    if sub.startswith("..") or os.path.isabs(sub) or sub.split(os.sep)[0] != "comic_studio":
        raise ValueError(f"[ComicStudio] layer outside output/comic_studio: {spec['subfolder']}")
    p = os.path.join(folder_paths.get_output_directory(), sub, os.path.basename(spec["filename"]))
    return np.array(Image.open(p).convert("RGBA")).astype(np.float32) / 255.0


def _defringe(rgba, band=2):
    """Clean the edge colors of a cut-out rendered on a plain background, keeping the soft alpha (hair).
    Semi-transparent pixels are un-mixed from the background color: F = (C - (1 - a) * bg) / a.
    Hard-edged cut-outs (old layers) also get their outer ring recolored from the inside."""
    import cv2
    a = rgba[..., 3]
    rgb = rgba[..., :3]
    out = rgba.copy()
    bgpix = rgb[a < 0.03]
    bg = np.median(bgpix, 0) if len(bgpix) > 100 else np.array([1.0, 1.0, 1.0], np.float32)
    soft = (a > 0.02) & (a < 0.98)
    if soft.mean() > 0.002:                                     # matting alpha: un-mix the background
        aa = np.maximum(a[..., None], 0.08)
        f = ((rgb - (1 - aa) * bg) / aa).clip(0, 1)
        w = soft[..., None].astype(np.float32)
        out[..., :3] = rgb * (1 - w) + f * w
    else:                                                       # hard alpha: recolor the outer ring, pull in 1 px
        solid = (a > 0.5).astype(np.uint8)
        inner = cv2.erode(solid, np.ones((3, 3), np.uint8), iterations=band)
        wgt = cv2.GaussianBlur(inner.astype(np.float32), (0, 0), band + 1)
        col = np.stack([cv2.GaussianBlur(rgb[..., c] * inner, (0, 0), band + 1) for c in range(3)], -1) / np.maximum(wgt[..., None], 1e-4)
        edge = (solid > 0) & (inner == 0)
        out[edge, :3] = col[edge]
        out[..., 3] = cv2.GaussianBlur(cv2.erode(solid, np.ones((3, 3), np.uint8)).astype(np.float32), (0, 0), 0.7)
    return out


def _occlude(rgba, spec, W, H):
    """Hide the parts of a placed layer that are behind the location's objects (spec["occ"], pipeline/objects.py)."""
    occ = spec.get("occ")
    if not occ or not os.path.exists(str(occ.get("map", ""))):
        return rgba
    import sys
    pipe = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pipeline")
    if pipe not in sys.path:
        sys.path.insert(0, pipe)
    import objects
    rgba[..., 3] *= 1.0 - objects.cover_mask(occ, W, H)
    return rgba


def place_layers(W, H, layers):
    """Returns per-layer placed RGBA canvases (W x H) and feet info, in the given (back-to-front) order. A layer with
    "occ" is cut where the location's objects stand in front of it."""
    out = []
    for spec in layers:
        if spec.get("full"):                                    # plate-aligned layer (crowd): no scaling or moving
            rgba = _defringe(_layer_rgba(spec))
            if rgba.shape[:2] != (H, W):
                rgba = np.array(Image.fromarray((rgba * 255).astype(np.uint8), "RGBA").resize((W, H), Image.LANCZOS)).astype(np.float32) / 255.0
            figs = spec.get("figures") or []
            rgba = _occlude(rgba, spec, W, H)
            out.append({"rgba": rgba, "x": W / 2, "y": H, "h": 0, "foot_w": 0, "w": 0,
                        "shadows": [{"x": f["x"], "y": f["y"], "h": f["body_px"], "foot_w": f["w"] * 0.55, "w": f["w"]} for f in figs]})
            continue
        rgba = _defringe(_layer_rgba(spec))
        a = rgba[..., 3] > 0.5
        ys, xs = np.nonzero(a)
        if len(ys) == 0:
            continue
        y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
        band = max(3, int((y1 - y0) * 0.04))
        low = xs[ys >= y1 - band]
        feet_x = float(low.mean()) if len(low) else (x0 + x1) / 2
        foot_w = float(low.max() - low.min() + 1) if len(low) else (x1 - x0) * 0.5
        k = float(spec["h"]) / float(y1 - y0 + 1)
        im = Image.fromarray((rgba * 255).astype(np.uint8), "RGBA")
        if spec.get("flip"):
            im = im.transpose(Image.FLIP_LEFT_RIGHT)
            feet_x = im.width - 1 - feet_x
        nw, nh = max(1, round(im.width * k)), max(1, round(im.height * k))
        im = im.resize((nw, nh), Image.LANCZOS)
        left, top = int(round(spec["x"] - feet_x * k)), int(round(spec["y"] - y1 * k))
        lean = float(spec.get("lean") or 0)                     # tilted camera: shear about the feet line
        if abs(lean) > 1e-3:
            pad, fr = int(np.ceil(abs(lean) * nh)), y1 * k
            im = im.transform((nw + 2 * pad, nh), Image.AFFINE, (1, lean, -pad - lean * fr, 0, 1, 0), Image.BICUBIC)
            left -= pad
        canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        canvas.paste(im, (left, top))
        out.append({"rgba": _occlude(np.array(canvas).astype(np.float32) / 255.0, spec, W, H), "x": float(spec["x"]), "y": float(spec["y"]),
                    "h": float(spec["h"]), "foot_w": foot_w * k, "w": (x1 - x0 + 1) * k})
    return out


def _shadow_map(W, H, placed, strength=1.0):
    import cv2
    sh = np.zeros((H, W), np.float32)
    items = []
    for p in placed:
        items += p["shadows"] if "shadows" in p else [p]
    for p in items:
        h, cx, cy = p["h"], p["x"], p["y"]
        for rx, ry, s, blur in ((max(p["foot_w"] * 0.75, h * 0.07), max(2, h * 0.018), 0.55, h * 0.012),   # contact
                                (p["w"] * 0.65, max(3, h * 0.055), 0.22, h * 0.035)):                       # ambient
            m = np.zeros((H, W), np.float32)
            cv2.ellipse(m, (int(cx), int(cy - ry * 0.3)), (int(rx), int(ry)), 0, 0, 360, 1.0, -1)
            m = cv2.GaussianBlur(m, (0, 0), max(1.0, blur))
            sh = np.maximum(sh, m / max(float(m.max()), 1e-6) * s * strength)
    return sh


class ComicPlaceLayers:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"plate": ("IMAGE",), "layers_json": ("STRING", {"multiline": True, "default": "[]"}),
                             "shadow_strength": ("FLOAT", {"default": 1.0, "min": 0.0, "max": 2.0, "step": 0.05})}}

    RETURN_TYPES = ("IMAGE", "MASK", "MASK")
    RETURN_NAMES = ("image", "people_mask", "integrate_band")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = ("Places rendered character layers (Comic Studio) on the plate, back to front, with defringed edges and "
                   "soft contact/ambient shadows. integrate_band = where an edge-blend repaint should happen.")

    def run(self, plate, layers_json, shadow_strength):
        import cv2
        P = plate[0].cpu().numpy().astype(np.float32)
        H, W = P.shape[:2]
        placed = place_layers(W, H, json.loads(layers_json))
        sh = _shadow_map(W, H, placed, shadow_strength)
        img = P * (1 - sh[..., None])
        union = np.zeros((H, W), np.float32)
        for p in placed:
            a = p["rgba"][..., 3:4]
            img = img * (1 - a) + p["rgba"][..., :3] * a
            union = np.maximum(union, a[..., 0])
        solid = (union > 0.5).astype(np.uint8)
        outer = cv2.dilate(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
        inner = cv2.erode(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
        band = (outer - inner).astype(np.float32)
        feet = []
        for p in placed:
            feet += p["shadows"] if "shadows" in p else [p]
        for p in feet:                                              # feet zone: let the repaint ground them
            fh = int(p["h"] * 0.07); fw = int(max(p["foot_w"], p["w"] * 0.5) * 0.8)
            cv2.rectangle(band, (int(p["x"] - fw), int(p["y"] - fh)), (int(p["x"] + fw), int(p["y"] + fh * 0.6)), 1.0, -1)
        band = cv2.GaussianBlur(band, (0, 0), 3)
        return (torch.from_numpy(img.clip(0, 1))[None,], torch.from_numpy(union)[None,], torch.from_numpy(band.clip(0, 1))[None,])


class ComicLayerMask:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"plate": ("IMAGE",), "layers_json": ("STRING", {"multiline": True, "default": "[]"}),
                             "index": ("INT", {"default": 0, "min": 0, "max": 64}),
                             "scale": ("FLOAT", {"default": 1.0, "min": 0.25, "max": 4.0, "step": 0.25})},
                "optional": {"side": (["all", "left", "right"], {"default": "all", "tooltip": "Only the part left/right "
                             "of the layer's feet point (the two people of a pair layer)"})}}

    RETURN_TYPES = ("MASK",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Visible part of one placed layer (nearer layers cut it), optionally scaled (e.g. 2 for a 2x panel)."

    def run(self, plate, layers_json, index, scale, side="all"):
        import cv2
        H, W = plate.shape[1], plate.shape[2]
        placed = place_layers(W, H, json.loads(layers_json))
        if index >= len(placed):
            return (torch.zeros((1, int(H * scale), int(W * scale))),)
        m = placed[index]["rgba"][..., 3].copy()
        if side != "all":
            cx = int(round(placed[index]["x"]))
            if side == "left":
                m[:, cx:] = 0
            else:
                m[:, :cx] = 0
        for p in placed[index + 1:]:
            m *= 1 - p["rgba"][..., 3]
        if scale != 1.0:
            m = cv2.resize(m, (int(W * scale), int(H * scale)), interpolation=cv2.INTER_LINEAR)
        return (torch.from_numpy(m)[None,],)


class ComicCropForInpaint:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": ("IMAGE",), "mask": ("MASK",),
                             "padding": ("FLOAT", {"default": 0.6, "min": 0.0, "max": 3.0, "step": 0.05,
                                                   "tooltip": "Context around the mask, as a fraction of the mask size"}),
                             "target": ("INT", {"default": 1024, "min": 512, "max": 2048, "step": 64,
                                                "tooltip": "Long side of the crop while rendering"}),
                             "min_context": ("INT", {"default": 512, "min": 64, "max": 4096, "step": 32,
                                                     "tooltip": "Smallest crop side in image pixels (so a tiny fix is not "
                                                                "blown up into a whole new picture)"})}}

    RETURN_TYPES = ("IMAGE", "MASK", "STRING")
    RETURN_NAMES = ("crop", "crop_mask", "box")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Crops the area around a mask (plus context) and scales it to a good SDXL size, for detail inpainting."

    def run(self, image, mask, padding, target, min_context=512):
        import torch.nn.functional as F
        H, W = image.shape[1], image.shape[2]
        m = mask[0:1]
        if m.shape[-2:] != (H, W):
            m = F.interpolate(m[None].float(), size=(H, W), mode="bilinear", align_corners=False)[0]
        ys, xs = torch.nonzero(m[0] > 0.05, as_tuple=True)
        if len(ys) == 0:
            raise ValueError("[ComicStudio] the inpaint mask is empty: paint the area first")
        y0, y1, x0, x1 = int(ys.min()), int(ys.max()) + 1, int(xs.min()), int(xs.max()) + 1
        side = max(y1 - y0, x1 - x0)
        pad = max(int(side * padding) + 16, (min_context - side) // 2)   # small fixes still see their surroundings
        y0, y1, x0, x1 = max(0, y0 - pad), min(H, y1 + pad), max(0, x0 - pad), min(W, x1 + pad)
        ch, cw = y1 - y0, x1 - x0
        k = target / max(ch, cw)
        th, tw = max(64, int(round(ch * k / 8)) * 8), max(64, int(round(cw * k / 8)) * 8)
        crop = F.interpolate(image[0:1, y0:y1, x0:x1].permute(0, 3, 1, 2), size=(th, tw), mode="bicubic",
                             align_corners=False).clamp(0, 1).permute(0, 2, 3, 1)
        cm = F.interpolate(m[:, y0:y1, x0:x1][None], size=(th, tw), mode="bilinear", align_corners=False)[0]
        return (crop, cm, json.dumps({"x0": x0, "y0": y0, "x1": x1, "y1": y1}))


class ComicStitchCrop:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": ("IMAGE",), "crop": ("IMAGE",), "mask": ("MASK",), "box": ("STRING", {"forceInput": True}),
                             "feather": ("INT", {"default": 6, "min": 0, "max": 64})}}

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Puts an inpainted crop back into the full image, only inside the (feathered) mask."

    def run(self, image, crop, mask, box, feather):
        import cv2
        import torch.nn.functional as F
        b = json.loads(box)
        H, W = image.shape[1], image.shape[2]
        ch, cw = b["y1"] - b["y0"], b["x1"] - b["x0"]
        c = F.interpolate(crop[0:1].permute(0, 3, 1, 2), size=(ch, cw), mode="bicubic", align_corners=False).clamp(0, 1)[0].permute(1, 2, 0)
        m = mask[0:1]
        if m.shape[-2:] != (H, W):
            m = F.interpolate(m[None].float(), size=(H, W), mode="bilinear", align_corners=False)[0]
        mm = m[0, b["y0"]:b["y1"], b["x0"]:b["x1"]].cpu().numpy().astype(np.float32)
        if feather:
            mm = cv2.GaussianBlur(mm, (0, 0), feather / 2)
        mm = torch.from_numpy(mm.clip(0, 1))[..., None].to(c)
        out = image[0].clone()
        out[b["y0"]:b["y1"], b["x0"]:b["x1"]] = out[b["y0"]:b["y1"], b["x0"]:b["x1"]] * (1 - mm) + c * mm
        return (out[None],)


def _crowd_figures(layout):
    """Each crowd figure's OpenPose drawing (plate-size uint8 RGB) and its region mask (float)."""
    import cv2
    from PIL import Image as _I
    from .nodes import _place_figure, POSE_DIR
    W, H = int(layout["width"]), int(layout["height"])
    out = []
    for f in layout["figures"]:
        src = _I.open(os.path.join(POSE_DIR, f"{f['pose']}.png")).convert("RGB")
        sp = {"feet": [f["x"] / W, f["y"] / H], "height": f["body_px"] / 1.12 / H}
        fig = np.array(_place_figure(src, W, H, sp))
        m = (fig.max(-1) > 20).astype(np.uint8)
        r = max(3, int(f["body_px"] * 0.10))
        m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
        # feet/shoes reach below the ankle keypoints: add a floor ellipse so the keep mask does not clip them
        cv2.ellipse(m, (int(f["x"]), int(f["y"] - f["body_px"] * 0.01)), (int(f["w"] * 0.45), max(2, int(f["body_px"] * 0.045))),
                    0, 0, 360, 1, -1)
        # lower body column: the model often draws legs a little longer/lower than the skeleton
        cv2.rectangle(m, (int(f["x"] - f["w"] * 0.35), int(f["y"] - f["body_px"] * 0.5)),
                      (int(f["x"] + f["w"] * 0.35), int(f["y"] + f["body_px"] * 0.06)), 1, -1)
        m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), r / 3)
        out.append((fig, m.clip(0, 1), f))
    return out


class ComicCrowdGuide:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"layout_json": ("STRING", {"multiline": True})}}

    RETURN_TYPES = ("IMAGE", "MASK")
    RETURN_NAMES = ("pose_image", "people_region")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Draws all crowd figures (recipes.crowd_layout) as one OpenPose image at plate size + the union of their regions."

    def run(self, layout_json):
        lay = json.loads(layout_json)
        W, H = int(lay["width"]), int(lay["height"])
        img = np.zeros((H, W, 3), np.uint8); reg = np.zeros((H, W), np.float32)
        for fig, m, _ in _crowd_figures(lay):
            img = np.maximum(img, fig); reg = np.maximum(reg, m)
        return (torch.from_numpy(img.astype(np.float32) / 255.0)[None,], torch.from_numpy(reg)[None,])


class ComicCrowdMask:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"layout_json": ("STRING", {"multiline": True}), "group": ("INT", {"default": 0, "min": 0, "max": 32})}}

    RETURN_TYPES = ("MASK",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Region of the crowd figures of one look group (for that group's prompt)."

    def run(self, layout_json, group):
        lay = json.loads(layout_json)
        W, H = int(lay["width"]), int(lay["height"])
        reg = np.zeros((H, W), np.float32)
        for _, m, f in _crowd_figures(lay):
            if f["group"] == group:
                reg = np.maximum(reg, m)
        return (torch.from_numpy(reg)[None,],)


class ComicCrowdPlateCrop:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"plate": ("IMAGE",), "crop_json": ("STRING", {"multiline": True}),
                             "width": ("INT", {"default": 1024, "min": 64, "max": 4096}),
                             "height": ("INT", {"default": 1024, "min": 64, "max": 4096})}}

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "The part of the plate a crowd is rendered in, scaled to the render size (edges past the plate are repeated)."

    def run(self, plate, crop_json, width, height):
        import cv2
        c = json.loads(crop_json)
        P = (plate[0].cpu().numpy() * 255).clip(0, 255).astype(np.uint8)
        s, x0, y0 = float(c["s"]), float(c["x0"]), float(c["y0"])
        M = np.float32([[s, 0, -x0 * s], [0, s, -y0 * s]])               # plate px -> render px
        out = cv2.warpAffine(P, M, (int(width), int(height)), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        return (torch.from_numpy(out.astype(np.float32) / 255.0)[None,],)


# OpenPose limb hues (standard colors; the pose library draws them at 60% brightness). Sides are the PERSON's sides.
LIMB_HUES = {"right_arm": (40, 60), "left_arm": (80, 100), "right_leg": (140, 160), "left_leg": (200, 220),
             "right_eye": (260,), "right_ear": (280,), "left_eye": (300,), "left_ear": (320,), "head": (240, 260, 280, 300, 320),
             "torso": (120, 180, 0, 20),
             # lower half only (elbow->wrist+hand, knee->ankle): for one-sided limbs under clothing, keeps the sleeve.
             # The two hues of a limb overlap on some guides, so the limb is cut at its midpoint instead (standing pose).
             "right_forearm": (40, 60), "left_forearm": (80, 100), "right_shin": (140, 160), "left_shin": (200, 220)}


def _aux_pose():
    """comfyui_controlnet_aux's pose drawing (same look as its OpenPose/DWPose output)."""
    import sys
    try:
        from custom_controlnet_aux.dwpose import util, body
    except ImportError:
        sys.path.insert(0, os.path.join(os.path.dirname(folder_paths.__file__), "custom_nodes", "comfyui_controlnet_aux", "src"))
        from custom_controlnet_aux.dwpose import util, body
    return util, body


def _pose_ref():
    """The library frame, from standing_front.png: figure scale (px per figure height), soles y, center x."""
    from .nodes import POSE_DIR
    a = np.array(Image.open(os.path.join(POSE_DIR, "standing_front.png")).convert("L"))
    ys, xs = np.nonzero(a > 20)
    S = (ys.max() - ys.min()) / (0.95 - 0.055)              # poses.py units: eyes/ears ~0.055 .. soles 0.95
    return {"W": a.shape[1], "H": a.shape[0], "S": float(S), "feet": float(ys.max()), "cx": float(xs.mean()),
            "top": float(ys.min() - 0.055 * S)}


class ComicPoseNormalize:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"pose_kps": ("POSE_KEYPOINT",), "hands": ("BOOLEAN", {"default": True}),
                             "face": ("BOOLEAN", {"default": True})},
                # back view: DWPose still puts a nose / eyes on the back of the head -> ControlNet draws a face
                "optional": {"back_view": ("BOOLEAN", {"default": False, "tooltip": "Seen from behind: drop the nose, eyes and face points (ears stay)"})}}

    RETURN_TYPES = ("IMAGE", "STRING")
    RETURN_NAMES = ("poses", "info")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = ("DWPose keypoints -> one skeleton per person, redrawn in the pose library frame (896 x 1152, the size "
                   "and place of standing_front: torso length matched, soles on the same line). Left to right.")

    def run(self, pose_kps, hands, face, back_view=False):
        util, body = _aux_pose()
        K = body.Keypoint
        R = _pose_ref()
        d = pose_kps[0] if isinstance(pose_kps, list) else pose_kps
        cw, ch = float(d.get("canvas_width") or 1), float(d.get("canvas_height") or 1)

        def pts(arr):
            if not arr:
                return None
            v = np.array(arr, np.float32).reshape(-1, 3)
            norm = v[:, :2].max() <= 1.5                          # normalized coordinates or pixels
            return [None if c < 0.3 else ((x * cw, y * ch) if norm else (float(x), float(y))) for x, y, c in v]

        people = []
        for p in d.get("people") or []:
            b = pts(p.get("pose_keypoints_2d"))
            if not b or sum(q is not None for q in b) < 5:
                continue
            if back_view:
                b = [None if i in (0, 14, 15) else q for i, q in enumerate(b)]
            people.append({"body": b, "lh": pts(p.get("hand_left_keypoints_2d")), "rh": pts(p.get("hand_right_keypoints_2d")),
                           "face": None if back_view else pts(p.get("face_keypoints_2d"))})
        if not people:
            raise ValueError("no person found in the picture")
        people.sort(key=lambda p: np.mean([q[0] for q in p["body"] if q]))
        info = []
        torso_ref = 0.34 * R["S"]                                    # poses.py: neck 0.16 -> hips 0.50
        plans = []
        for p in people:
            b = p["body"]
            hips = [q for q in (b[8], b[11]) if q]
            ank = [q for q in (b[10], b[13]) if q]
            vis = np.array([q for q in b if q])
            seg = lambda a, c: float(np.hypot(a[0] - c[0], a[1] - c[1])) if a and c else None
            chains = []                                           # neck-hip-knee-ankle, per side: bending keeps lengths
            for h, kn, an in ((8, 9, 10), (11, 12, 13)):
                parts = [seg(b[1], b[h]), seg(b[h], b[kn]), seg(b[kn], b[an])]
                if all(parts):
                    chains.append(sum(parts))
            if chains and b[1] and hips:
                mh = np.mean(hips, 0)
                k = 0.79 * R["S"] / max(1.0, max(chains))         # poses.py: neck 0.16 -> ankles 0.95
            elif b[1] and hips:
                mh = np.mean(hips, 0)
                k = torso_ref / max(1.0, float(np.hypot(*(np.array(b[1]) - mh))))
            else:                                                    # no torso: match the visible height
                mh = vis.mean(0)
                k = 0.85 * R["S"] / max(1.0, float(vis[:, 1].max() - vis[:, 1].min()))
            if ank:                                                  # ankles on the library's ankle line
                ty = R["feet"] - 0.012 * R["S"] - max(q[1] for q in ank) * k
            else:                                                    # cut-off legs: hips at the library's hip height
                ty = R["top"] + 0.50 * R["S"] - mh[1] * k
            tx = R["cx"] - mh[0] * k
            allp = [q for grp in (b, p["lh"] or [], p["rh"] or [], p["face"] or []) for q in grp if q]
            ax = np.array([q[0] for q in allp]) * k + tx; ay = np.array([q[1] for q in allp]) * k + ty
            plans.append((p, k, tx, ty, ax.min(), ax.max(), ay.min(), ay.max()))
        m = 0.06 * R["S"]                                            # room around the skeleton (head, fingertips)
        pl = max(0.0, m - min(t[4] for t in plans)); pr = max(0.0, max(t[5] for t in plans) + m - R["W"])
        pt = max(0.0, m - min(t[6] for t in plans)); pb = max(0.0, max(t[7] for t in plans) + m * 0.4 - R["H"])
        W2 = int(np.ceil((R["W"] + pl + pr) / 64) * 64); H2 = int(np.ceil((R["H"] + pt + pb) / 64) * 64)
        ox = pl + (W2 - (R["W"] + pl + pr)) / 2; oy = pt + (H2 - (R["H"] + pt + pb))   # extra px go to the top
        imgs = []
        for p, k, tx, ty, *_ in plans:
            b = p["body"]
            T = lambda q, k=k, tx=tx, ty=ty: None if q is None else K(q[0] * k + tx + ox, q[1] * k + ty + oy)
            canvas = np.zeros((H2, W2, 3), np.uint8)
            canvas = util.draw_bodypose(canvas, [T(q) for q in b])
            if hands:
                for h in (p["lh"], p["rh"]):
                    if h and any(h):
                        canvas = util.draw_handpose(canvas, [T(q) for q in h])
            if face and p["face"] and any(p["face"]):
                canvas = util.draw_facepose(canvas, [T(q) for q in p["face"]])
            imgs.append(torch.from_numpy(canvas.astype(np.float32) / 255.0))
            info.append({"frame": [W2, H2], "hands": bool(p["lh"] or p["rh"]),
                         # source picture -> frame: x' = x * k + dx (source px, canvas = src size); lets a caller
                         # place the picture the skeleton came from (pose dummies) on the skeleton
                         "k": float(k), "dx": float(tx + ox), "dy": float(ty + oy), "src": [cw, ch]})
        return (torch.stack(imgs), json.dumps(info))


class ComicShadowLimit:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": ("IMAGE",), "layout": ("IMAGE",), "people": ("MASK",),
                             "strength": ("FLOAT", {"default": 0.8, "min": 0.0, "max": 1.0, "step": 0.05,
                                                    "tooltip": "how much of the new darkening outside the people stays (1 = all)"})}}

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = ("Compose (Qwen) can paint heavy cast shadows: outside the people, keep only part of how much darker the "
                   "picture got compared to the pasted layout. Lighter changes and the people themselves are untouched.")

    def run(self, image, layout, people, strength):
        if strength >= 0.999:
            return (image,)
        import cv2
        r = image[0].cpu().numpy(); l = layout[0].cpu().numpy()
        if l.shape != r.shape:
            l = cv2.resize(l, (r.shape[1], r.shape[0]), interpolation=cv2.INTER_AREA)
        m = people[0].cpu().numpy()
        if m.shape != r.shape[:2]:
            m = cv2.resize(m, (r.shape[1], r.shape[0]), interpolation=cv2.INTER_LINEAR)
        H = r.shape[0]
        m = cv2.GaussianBlur(cv2.dilate((m > 0.5).astype(np.uint8), np.ones((15, 15), np.uint8)).astype(np.float32), (0, 0), max(2, H / 300))
        drop = np.clip(l.mean(-1) - r.mean(-1), 0, 1)                 # how much darker the result got
        drop = cv2.GaussianBlur(drop, (0, 0), max(1, H / 600))
        lift = drop * (1 - strength) * (1 - m)                          # give back part of it, outside the people
        out = np.clip(r + lift[..., None], 0, 1).astype(np.float32)
        return (torch.from_numpy(out)[None],)


class ComicColorCheck:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": ("IMAGE",), "layers_json": ("STRING", {"multiline": True, "default": "[]"}),
                             "threshold": ("FLOAT", {"default": 18.0, "min": 1.0, "max": 100.0})}}

    RETURN_TYPES = ("IMAGE",)
    OUTPUT_NODE = True
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = ("After Compose: for each character, are the main colors of its render still around it in the picture? "
                   "Reports the biggest color difference (CIE Lab) per character as text; passes the image through.")

    def run(self, image, layers_json, threshold):
        import cv2
        img = (image[0].cpu().numpy() * 255).astype(np.uint8)
        H, W = img.shape[:2]
        lab = cv2.cvtColor(img, cv2.COLOR_RGB2LAB).astype(np.float32)
        layers = json.loads(layers_json)
        placed = place_layers(W, H, layers)
        report = []
        for l, p in zip(layers, placed):
            if l.get("full") or not l.get("name"):
                continue
            a = p["rgba"][..., 3]
            if a.max() < 0.5:
                continue
            src = (np.clip(p["rgba"][..., :3], 0, 1) * 255).astype(np.uint8)
            sl = cv2.cvtColor(src, cv2.COLOR_RGB2LAB).astype(np.float32)[a > 0.6]
            area = cv2.dilate((a > 0.5).astype(np.uint8), np.ones((int(H * 0.05) | 1,) * 2, np.uint8)) > 0  # poses may move
            rl = lab[area]
            if len(sl) < 50 or len(rl) < 50:
                continue
            def clusters(x, k):
                x = x[np.random.default_rng(0).choice(len(x), min(len(x), 6000), replace=False)]
                crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 0.5)
                _, lbl, c = cv2.kmeans(x, k, None, crit, 2, cv2.KMEANS_PP_CENTERS)
                share = np.bincount(lbl.ravel(), minlength=k) / len(lbl)
                return c, share
            sc, ss = clusters(sl, 4)
            rc, _ = clusters(rl, 8)
            worst = 0.0
            for c, s in zip(sc, ss):
                if s < 0.12:                                             # ignore small details
                    continue
                d = float(np.min(np.linalg.norm(rc - c, axis=1)) * 100 / 255)    # Lab distance (L scaled 0..100)
                worst = max(worst, d)
            report.append({"name": l["name"], "delta": round(worst, 1), "changed": worst > threshold})
        return {"ui": {"text": [json.dumps(report)]}, "result": (image,)}


class ComicMangaLines:
    @classmethod
    def INPUT_TYPES(cls):
        f = lambda d, lo=0.0, hi=1.0, st=0.01: ("FLOAT", {"default": d, "min": lo, "max": hi, "step": st})
        return {"required": {"image": ("IMAGE",), "kind": (["focus", "speed"],), "cx": f(0.5), "cy": f(0.45),
                             "clear": f(0.35), "density": f(0.5), "thickness": f(0.45), "jitter": f(0.5),
                             "angle": f(0.0, -180.0, 180.0, 1.0), "length": f(0.6), "color": (["black", "white"],),
                             "seed": ("INT", {"default": 1, "min": 0, "max": 2 ** 31 - 1})},
                "optional": {"keep": ("MASK",)}}

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Manga focus lines (toward cx, cy) or speed lines (angle), optionally behind a mask (the characters)."

    def run(self, image, kind, cx, cy, clear, density, thickness, jitter, angle, length, color, seed, keep=None):
        from .manga_fx import focus_lines, speed_lines, apply_lines
        out = []
        for i, im in enumerate(image):
            rgb = im.cpu().numpy()
            H, W = rgb.shape[:2]
            al = focus_lines(H, W, cx, cy, clear, density, thickness, jitter, seed) if kind == "focus" else \
                speed_lines(H, W, angle, density, thickness, length, seed)
            k = None
            if keep is not None:
                k = keep[min(i, len(keep) - 1)].cpu().numpy()
                if k.shape != (H, W):
                    k = np.array(Image.fromarray((k * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR)).astype(np.float32) / 255
            out.append(torch.from_numpy(apply_lines(rgb, al, color, k)))
        return (torch.stack(out),)


class ComicScreentone:
    @classmethod
    def INPUT_TYPES(cls):
        from .screentone import STYLES
        return {"required": {"image": ("IMAGE",), "style": (STYLES,),
                             "tones": ("INT", {"default": 3, "min": 1, "max": 5, "tooltip": "tone levels besides white and black"}),
                             "dot": ("FLOAT", {"default": 6.0, "min": 2.0, "max": 30.0, "step": 0.5, "tooltip": "screen period in px"}),
                             "lines": ("FLOAT", {"default": 0.6, "min": 0.0, "max": 1.0, "step": 0.05, "tooltip": "ink line strength"}),
                             "blacks": ("FLOAT", {"default": 0.35, "min": 0.0, "max": 1.0, "step": 0.05, "tooltip": "how much becomes solid black"})}}

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Manga black & white: ink lines (XDoG), solid blacks and screentone / halftone / gray tones. No model."

    def run(self, image, style, tones, dot, lines, blacks):
        from .screentone import screentone
        out = [torch.from_numpy(screentone(im.cpu().numpy(), style, tones, dot, lines, blacks)) for im in image]
        return (torch.stack(out),)


class ComicStudioLayer:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"subfolder": ("STRING", {"default": "comic_studio/layers"}), "filename": ("STRING", {"default": ""}),
                             "background": ("FLOAT", {"default": 1.0, "min": 0.0, "max": 1.0, "step": 0.05})}}

    RETURN_TYPES = ("IMAGE", "MASK")
    RETURN_NAMES = ("image", "alpha")
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "A rendered Comic Studio layer (output/comic_studio/...) flattened on a plain gray level (1 = white), plus its alpha."

    @classmethod
    def IS_CHANGED(cls, subfolder, filename, background):
        return f"{subfolder}/{filename}"

    def run(self, subfolder, filename, background):
        rgba = _layer_rgba({"subfolder": subfolder, "filename": filename})
        a = rgba[..., 3:4]
        rgb = rgba[..., :3] * a + background * (1 - a)
        return (torch.from_numpy(rgb.astype(np.float32))[None,], torch.from_numpy(a[..., 0].astype(np.float32))[None,])


class ComicAssetImage:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"kind": ("STRING", {"default": "location"}), "asset_id": ("STRING", {"default": ""}),
                             "file": ("STRING", {"default": ""})}}

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "An image from a Create-mode asset (bank/assets/<kind>/<id>/refs/<file>)."

    @classmethod
    def IS_CHANGED(cls, kind, asset_id, file):
        p = os.path.join(BANK_ROOT, "assets", kind, asset_id, "refs", os.path.basename(file))
        return os.path.getmtime(p) if os.path.exists(p) else 0

    def run(self, kind, asset_id, file):
        import re as _re
        if not _re.fullmatch(r"[a-z0-9_]+", kind) or not _re.fullmatch(r"[a-z0-9_]+", asset_id):
            raise ValueError("bad asset")
        p = os.path.join(BANK_ROOT, "assets", kind, asset_id, "refs", os.path.basename(file))
        im = np.array(Image.open(p).convert("RGB")).astype(np.float32) / 255.0
        return (torch.from_numpy(im)[None,],)


class ComicLimbMask:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"pose": ("IMAGE",), "part": (list(LIMB_HUES),),
                             "grow": ("FLOAT", {"default": 0.045, "min": 0.0, "max": 0.3, "step": 0.005,
                                                "tooltip": "how far the mask reaches around the bones (fraction of the image height)"})}}

    RETURN_TYPES = ("MASK",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Mask of one limb (person's left/right arm, leg, eye, ear...) from an OpenPose image, by the standard limb colors."

    def run(self, pose, part, grow):
        import cv2
        img = (pose[0].cpu().numpy() * 255).astype(np.uint8)
        hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV_FULL)
        h = hsv[..., 0].astype(np.float32) * 360 / 256
        on = hsv[..., 2] > 60
        m = np.zeros(on.shape, np.uint8)
        for hue in LIMB_HUES[part]:
            d = np.abs((h - hue + 180) % 360 - 180)
            m |= (on & (d < 7)).astype(np.uint8)
        if m.any():                                                  # the limb itself: its biggest connected piece
            n_, lab, st, _ = cv2.connectedComponentsWithStats(cv2.dilate(m, np.ones((7, 7), np.uint8)), 8)
            if n_ > 2:                     # joint dots of other limbs share these colors: drop the small pieces
                areas = st[1:, cv2.CC_STAT_AREA]
                keep = [i + 1 for i, a in enumerate(areas) if a >= 0.25 * areas.max()]
                m = (m & np.isin(lab, keep)).astype(np.uint8)
        if part.endswith(("forearm", "shin")):                     # keep the half of the limb away from the body
            ys, xs = np.nonzero(m)
            if len(ys) > 4:
                tm = np.zeros(on.shape, bool)                       # torso / neck / hip lines of this figure
                for hue in LIMB_HUES["torso"]:
                    tm |= on & (np.abs((h - hue + 180) % 360 - 180) < 7)
                P = np.c_[xs, ys].astype(np.float32); c = P.mean(0)
                u, s_, vt = np.linalg.svd(P - c, full_matrices=False)
                ax = vt[0]                                          # the limb's main direction
                t = (P - c) @ ax
                ty, tx = np.nonzero(tm)
                if len(ty):                                          # which end touches the body (shoulder / hip)?
                    near = np.c_[tx, ty].astype(np.float32)
                    end_a, end_b = c + ax * t.min(), c + ax * t.max()
                    da = np.min(np.hypot(*(near - end_a).T)); db = np.min(np.hypot(*(near - end_b).T))
                    keep = t > 0 if da < db else t < 0
                else:                                                # no torso found: old rule (lower half)
                    keep = ys > (ys.min() + ys.max()) / 2
                m[ys[~keep], xs[~keep]] = 0
        H = img.shape[0]
        r = max(2, int(H * grow * (0.45 if part.endswith(("eye", "ear")) else 1.0)))
        if part.endswith("arm") or part.endswith("forearm"):          # reach past the wrist to the hand
            r = int(r * 1.25)
        m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
        m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), max(1, r / 4))
        return (torch.from_numpy(m.clip(0, 1))[None,],)


class ComicAlphaOver:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"back": ("IMAGE",), "front": ("IMAGE",)}}

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Stacks two same-size RGBA images (front over back)."

    def run(self, back, front):
        b, f = back[0], front[0]
        ba, fa = b[..., 3:4], f[..., 3:4]
        a = fa + ba * (1 - fa)
        rgb = (f[..., :3] * fa + b[..., :3] * ba * (1 - fa)) / a.clamp(min=1e-6)
        return (torch.cat([rgb, a], -1)[None,],)


class ComicCrowdUncrop:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": ("IMAGE",), "alpha": ("MASK",), "crop_json": ("STRING", {"multiline": True})}}

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "run"
    CATEGORY = CAT
    DESCRIPTION = "Puts a crowd rendered in a scaled crop back at plate size as an RGBA image (transparent elsewhere)."

    def run(self, image, alpha, crop_json):
        c = json.loads(crop_json)
        W, H, s = int(c["W"]), int(c["H"]), float(c["s"])
        rgb = (image[0].cpu().numpy() * 255).clip(0, 255).astype(np.uint8)
        a = alpha[0].cpu().numpy()
        if a.shape != rgb.shape[:2]:
            a = np.array(Image.fromarray((a * 255).astype(np.uint8)).resize((rgb.shape[1], rgb.shape[0]), Image.BILINEAR)) / 255.0
        im = Image.fromarray(np.dstack([rgb, (a * 255).clip(0, 255).astype(np.uint8)]), "RGBA")
        cw, ch = max(1, round(im.width / s)), max(1, round(im.height / s))
        im = im.resize((cw, ch), Image.LANCZOS)
        out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        out.paste(im, (int(round(c["x0"])), int(round(c["y0"]))))
        return (torch.from_numpy(np.array(out).astype(np.float32) / 255.0)[None,],)


class ComicSegsByCenter:
    """Keeps only the detections (SEGS, e.g. faces) whose CENTER lies inside the mask, so in a crowded panel each face
    is detailed exactly once, with the character it belongs to (overlap-based filters also hand a face to whoever
    overlaps its box)."""
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"segs": ("SEGS",), "mask": ("MASK",),
                             "threshold": ("FLOAT", {"default": 0.5, "min": 0.0, "max": 1.0, "step": 0.05})}}

    RETURN_TYPES = ("SEGS",)
    FUNCTION = "run"
    CATEGORY = CAT

    def run(self, segs, mask, threshold):
        size, items = segs
        m = mask[0] if mask.dim() == 3 else mask
        H, W = m.shape[-2], m.shape[-1]
        sh, sw = size[0], size[1]
        keep = []
        for sg in items:
            x0, y0, x1, y1 = sg.bbox
            cx, cy = (x0 + x1) / 2 * W / sw, (y0 + y1) / 2 * H / sh
            xi, yi = min(W - 1, max(0, int(cx))), min(H - 1, max(0, int(cy)))
            if float(m[yi, xi]) > threshold:
                keep.append(sg)
        return ((size, keep),)


class ComicFreeVRAM:
    """Pass-through that unloads ComfyUI's models from VRAM first. For nodes that load their own models outside
    ComfyUI's memory management (e.g. Pixaroma's BiRefNet at 2048 px needs ~3.8 GB next to a loaded SDXL)."""
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": ("IMAGE",)}}

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "run"
    CATEGORY = CAT

    def run(self, image):
        import comfy.model_management as mm
        mm.unload_all_models()
        mm.soft_empty_cache()
        return (image,)


class ComicGrowMaskBlur:
    """Grow (or shrink) a mask, optionally fill its holes, then blur it. Same result as KJNodes' GrowMaskWithBlur for
    the settings the studio uses, so the app needs no KJNodes."""
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"mask": ("MASK",),
                             "expand": ("INT", {"default": 4, "min": -256, "max": 256, "tooltip": "pixels to grow (negative = shrink)"}),
                             "blur_radius": ("FLOAT", {"default": 0.0, "min": 0.0, "max": 100.0, "step": 0.1}),
                             "tapered_corners": ("BOOLEAN", {"default": True}),
                             "fill_holes": ("BOOLEAN", {"default": False})}}

    RETURN_TYPES = ("MASK", "MASK")
    RETURN_NAMES = ("mask", "inverted")
    FUNCTION = "run"
    CATEGORY = CAT

    def run(self, mask, expand, blur_radius, tapered_corners, fill_holes):
        import cv2
        from PIL import ImageFilter
        ms = mask.reshape((-1, mask.shape[-2], mask.shape[-1])).cpu().numpy().astype(np.float32)
        k = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], np.uint8) if tapered_corners else np.ones((3, 3), np.uint8)
        out = []
        for m in ms:
            if expand and m.max() > 0:
                m = (cv2.dilate if expand > 0 else cv2.erode)(m, k, iterations=abs(int(expand)))
            if fill_holes:
                import scipy.ndimage
                m = scipy.ndimage.binary_fill_holes(m > 0).astype(np.float32)
            if blur_radius > 0:
                im = Image.fromarray(np.clip(m * 255.0, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur_radius))
                m = np.asarray(im).astype(np.float32) / 255.0
            out.append(torch.from_numpy(np.ascontiguousarray(m)))
        r = torch.stack(out)
        return (r, 1.0 - r)


_BG_CACHE = {}


class ComicRemoveBackground:
    """Background removal with a BiRefNet model through ComfyUI's own loader (comfy.bg_removal_model). Matting / HR
    models run at 2048 px (hair, fine edges), others at 1024. Outputs in the same order as Pixaroma's node."""
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": ("IMAGE",),
                             "model": (sorted(folder_paths.get_filename_list("background_removal")),)}}

    RETURN_TYPES = ("IMAGE", "MASK", "MASK")
    RETURN_NAMES = ("image_rgba", "mask", "inverted")
    FUNCTION = "run"
    CATEGORY = CAT

    def run(self, image, model):
        import comfy.bg_removal_model
        path = folder_paths.get_full_path_or_raise("background_removal", model)
        low = os.path.splitext(model)[0].lower()
        size = 2048 if ("matt" in low or "hr" in low.replace("-", "_").split("_")) else 1024
        key = (path, size)
        bg = _BG_CACHE.get(key)
        if bg is None:
            _BG_CACHE.clear()                       # keep one model in memory
            bg = comfy.bg_removal_model.load(path)
            if bg is None:
                raise RuntimeError(f"{model} is not a BiRefNet background removal model")
            bg.image_size = size
            _BG_CACHE[key] = bg
        mask = bg.encode_image(image)
        if mask.ndim == 4:
            mask = mask.squeeze(1) if mask.shape[1] == 1 else mask.squeeze(-1)
        mask = mask.to(device=image.device, dtype=image.dtype)
        return (torch.cat([image[..., :3], mask.unsqueeze(-1)], dim=-1), mask, 1.0 - mask)


NODE_CLASS_MAPPINGS = {"ComicGrowMaskBlur": ComicGrowMaskBlur, "ComicRemoveBackground": ComicRemoveBackground, "ComicShadowLimit": ComicShadowLimit, "ComicColorCheck": ComicColorCheck, "ComicMangaLines": ComicMangaLines, "ComicPoseNormalize": ComicPoseNormalize, "ComicScreentone": ComicScreentone, "ComicStudioLayer": ComicStudioLayer, "ComicAssetImage": ComicAssetImage, "ComicLimbMask": ComicLimbMask, "ComicAlphaOver": ComicAlphaOver, "ComicCrowdPlateCrop": ComicCrowdPlateCrop, "ComicCrowdUncrop": ComicCrowdUncrop, "ComicCrowdGuide": ComicCrowdGuide, "ComicCrowdMask": ComicCrowdMask, "ComicSegsByCenter": ComicSegsByCenter, "ComicFreeVRAM": ComicFreeVRAM, "ComicPlaceLayers": ComicPlaceLayers, "ComicLayerMask": ComicLayerMask,
                       "ComicCropForInpaint": ComicCropForInpaint, "ComicStitchCrop": ComicStitchCrop}
NODE_DISPLAY_NAME_MAPPINGS = {"ComicGrowMaskBlur": "Comic Grow Mask + Blur (studio)", "ComicRemoveBackground": "Comic Remove Background (studio)", "ComicShadowLimit": "Comic Shadow Limit (studio)", "ComicColorCheck": "Comic Color Check (studio)", "ComicMangaLines": "Comic Manga Lines (studio)", "ComicPoseNormalize": "Comic Pose Normalize (studio)", "ComicScreentone": "Comic Screentone B&W (studio)", "ComicStudioLayer": "Comic Studio Layer (studio)", "ComicAssetImage": "Comic Asset Image (studio)", "ComicLimbMask": "Comic Limb Mask (studio)", "ComicAlphaOver": "Comic Alpha Over (studio)", "ComicCrowdPlateCrop": "Comic Crowd Plate Crop (studio)", "ComicCrowdUncrop": "Comic Crowd Uncrop (studio)", "ComicCrowdGuide": "Comic Crowd Guide (studio)", "ComicCrowdMask": "Comic Crowd Mask (studio)", "ComicSegsByCenter": "Comic SEGS By Center (studio)", "ComicFreeVRAM": "Comic Free VRAM (pass-through)", "ComicPlaceLayers": "Comic Place Layers (studio)", "ComicLayerMask": "Comic Layer Mask (studio)",
                              "ComicCropForInpaint": "Comic Crop For Inpaint (studio)", "ComicStitchCrop": "Comic Stitch Crop (studio)"}
