"""Objects of a location view (furniture, doors, plants...), found with OneFormer ADE20K (150 classes) and placed in
depth with the view's calibrated depth map (reproject.metric_depth, the same camera model as the floor and the walls).

Per object: label, outline, box and distance. Per pixel (objects/<view>.png, RGBA): R,G = the pixel's distance in cm
(world Z: forward, along the floor; 16 bit), B = object number + 1, A = 255 on object pixels. With floor_z (the floor's
distance at every row) a character standing at row y is hidden behind every object pixel nearer than floor_z[y] - MARGIN:
the app redraws those plate pixels over the character, ComicPlaceLayers cuts them out of the layer.

The model (models/oneformer/oneformer_ade20k_swin_large, see requirements.MODELS "oneformer") is loaded from that
folder only: nothing is fetched from the internet at run time.
Saved in floor.json: "_objects_auto"[view] = {sig, objects, floor_z, map} and "_objects_hidden"[view] = [ids].
"""
import json
import os

import numpy as np

import reproject as RP

MARGIN_M = 0.3            # an object must be this much nearer than the feet to cover the character
MIN_AREA = 0.0015         # of the picture
MAX_OBJECTS = 48
# ADE20K "stuff" (structure, ground, sky, nature, the people themselves): not objects
SKIP = {0, 1, 2, 3, 5, 6, 9, 11, 12, 13, 16, 21, 25, 26, 29, 46, 48, 52, 54, 60, 61, 68, 84, 91, 94, 128}


def model_dir():
    import firstrun
    return firstrun.model_path("oneformer")


def segment(img):
    """img HxWx3 uint8 -> HxW class ids (uint8, ADE20K) and the class names. Frees the GPU afterwards."""
    import torch
    from PIL import Image
    from transformers import OneFormerForUniversalSegmentation, OneFormerProcessor
    d = model_dir()
    if not d:
        raise FileNotFoundError("the object model is not installed")
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    dt = torch.float16 if dev == "cuda" else torch.float32
    proc = OneFormerProcessor.from_pretrained(d, class_info_file=None, local_files_only=True)   # classes are in its config
    model = OneFormerForUniversalSegmentation.from_pretrained(d, torch_dtype=dt, local_files_only=True).to(dev).eval()
    try:
        im = Image.fromarray(img)
        inp = proc(images=im, task_inputs=["semantic"], return_tensors="pt")
        inp = {k: (v.to(dev, dt) if v.dtype.is_floating_point else v.to(dev)) for k, v in inp.items()}
        with torch.no_grad():
            out = model(**inp)
        seg = proc.post_process_semantic_segmentation(out, target_sizes=[im.size[::-1]])[0].cpu().numpy().astype(np.uint8)
        names = {int(k): str(v).split(",")[0].strip() for k, v in model.config.id2label.items()}
    finally:
        del model
        if dev == "cuda":
            torch.cuda.empty_cache()
    return seg, names


def floor_z(W, H, fov, hy, hc):
    """World distance (m) of the floor at every row (None above the horizon)."""
    f, tilt = RP.intrinsics(W, H, fov, hy)
    out = []
    R = RP._rot(0.0, tilt)
    for v in range(H):
        yn = (v + 0.5 - H / 2) / f
        dwy = -yn * np.cos(tilt) - np.sin(tilt)
        if dwy >= -1e-4:
            out.append(None)
            continue
        z = -hc / dwy
        out.append(float((np.array([0.0, yn * z, z]) @ R.T)[2]))
    return out


def detect(img, disp, floor_mask, W, H, fov, hy, hc):
    """-> (objects, per-pixel map RGBA uint8, floor_z per row in cm)."""
    import cv2
    import walls as WL
    seg, names = segment(img)
    Z, _ = RP.metric_depth(disp, floor_mask, W, H, fov, hy, hc)
    P, _, _ = WL._world(Z, W, H, fov, hy, hc)
    wz = P[..., 2].astype(np.float32)
    cands = []
    k3 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    for c in np.unique(seg):
        c = int(c)
        if c in SKIP:
            continue
        m = cv2.morphologyEx((seg == c).astype(np.uint8), cv2.MORPH_OPEN, k3)
        n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
        for i in range(1, n):
            if st[i, cv2.CC_STAT_AREA] >= MIN_AREA * W * H:
                cands.append((int(st[i, cv2.CC_STAT_AREA]), c, lab == i))
    cands.sort(key=lambda t: -t[0])
    cands = cands[:MAX_OBJECTS]
    rgba = np.zeros((H, W, 4), np.uint8)
    objs = []
    big = np.float32(1e4)
    for idx, (area, c, m) in enumerate(cands):
        # depth maps are soft at outlines (edges take the background's distance): each pixel takes the nearest
        # distance of the object around it, so the whole object covers what stands behind it
        zo = np.where(m, wz, big)
        zo = cv2.erode(zo, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
        zo = np.where(m, np.minimum(zo, wz), 0)
        zc = np.clip(np.round(zo * 100), 1, 65535).astype(np.uint16)
        rgba[m, 0] = zc[m] >> 8
        rgba[m, 1] = zc[m] & 255
        rgba[m, 2] = idx + 1
        rgba[m, 3] = 255
        ys, xs = np.nonzero(m)
        cs, _ = cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        cnt = max(cs, key=cv2.contourArea)
        cnt = cv2.approxPolyDP(cnt, max(1.5, 0.004 * (W + H)), True)[:, 0, :]
        objs.append({"id": f"o{idx + 1}", "n": idx + 1, "label": names.get(c, str(c)), "cls": c,
                     "box": [round(xs.min() / W, 4), round(ys.min() / H, 4), round((xs.max() + 1) / W, 4), round((ys.max() + 1) / H, 4)],
                     "poly": [[round(float(x) / W, 4), round(float(y) / H, 4)] for x, y in cnt],
                     "base": round(float(ys.max() + 1) / H, 4),
                     "dist_m": round(float(np.percentile(wz[m], 20)), 2), "area": round(area / (W * H), 4)})
    fz = [None if z is None else int(round(z * 100)) for z in floor_z(W, H, fov, hy, hc)]
    return objs, rgba, fz


# ------------------------------------------------------------------ storage (floor.json + objects/<view>.png)
def _read(loc_dir):
    p = os.path.join(loc_dir, "floor.json")
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}


def map_path(loc_dir, view):
    return os.path.join(loc_dir, "objects", f"{view}.png")


def cached(loc_dir, view, sig=None):
    """{objects, floor_z, map} of a view (None if not found yet, or found with other inputs when sig is given)."""
    e = (_read(loc_dir).get("_objects_auto") or {}).get(view)
    if not e or (sig is not None and e.get("sig") != sig) or not os.path.exists(map_path(loc_dir, view)):
        return None
    return e


def store(loc_dir, view, sig, objects, rgba, fz):
    import floor as F
    from PIL import Image
    os.makedirs(os.path.join(loc_dir, "objects"), exist_ok=True)
    Image.fromarray(rgba, "RGBA").save(map_path(loc_dir, view))
    data = _read(loc_dir)
    data.setdefault("_objects_auto", {})[view] = {"sig": sig, "objects": objects, "floor_z": fz}
    F._save(loc_dir, data)


def hidden(loc_dir, view):
    return list((_read(loc_dir).get("_objects_hidden") or {}).get(view) or [])


def set_hidden(loc_dir, view, ids):
    import floor as F
    data = _read(loc_dir)
    h = data.setdefault("_objects_hidden", {})
    if ids:
        h[view] = sorted(set(ids))
    else:
        h.pop(view, None)
        if not h:
            data.pop("_objects_hidden")
    F._save(loc_dir, data)


def forget(loc_dir, view):
    import floor as F
    data = _read(loc_dir)
    (data.get("_objects_auto") or {}).pop(view, None)
    F._save(loc_dir, data)


# ------------------------------------------------------------------ occlusion for Make Panel (ComicPlaceLayers)
def occ_spec(loc_dir, view, feet_y, figures=None):
    """What ComicPlaceLayers needs to hide a layer behind the view's objects: {map, z_cm (nearest distance that still
    covers the feet), hide (object numbers switched off)}; crowds: z_cm per figure box. None when nothing is known."""
    e = cached(loc_dir, view)
    if not e:
        return None
    fz = e["floor_z"]
    hid = set(hidden(loc_dir, view))
    hide = [o["n"] for o in e["objects"] if o["id"] in hid]

    def lim(y):
        r = min(len(fz) - 1, max(0, int(round(y))))
        z = fz[r]
        return None if z is None else int(z - MARGIN_M * 100)
    spec = {"map": map_path(loc_dir, view), "hide": hide}
    if figures:
        spec["figs"] = [{"x0": f["x"] - f["w"] * 0.6, "x1": f["x"] + f["w"] * 0.6, "y0": f["y"] - f["body_px"] * 1.1,
                         "y1": f["y"] + 4, "z_cm": lim(f["y"])} for f in figures if lim(f["y"]) is not None]
    else:
        z = lim(feet_y)
        if z is None:
            return None
        spec["z_cm"] = z
    return spec


def cover_mask(spec, W, H):
    """Float HxW mask (1 = an object in front) for one occ_spec."""
    import cv2
    from PIL import Image
    a = np.array(Image.open(spec["map"]).convert("RGBA"))
    if a.shape[:2] != (H, W):
        a = cv2.resize(a, (W, H), interpolation=cv2.INTER_NEAREST)
    z = a[..., 0].astype(np.int32) * 256 + a[..., 1]
    on = a[..., 3] > 0
    if spec.get("hide"):
        on &= ~np.isin(a[..., 2], spec["hide"])
    if "figs" in spec:
        lim = np.zeros((H, W), np.int32)
        for f in spec["figs"]:
            x0, x1 = max(0, int(f["x0"])), min(W, int(f["x1"]) + 1)
            y0, y1 = max(0, int(f["y0"])), min(H, int(f["y1"]) + 1)
            lim[y0:y1, x0:x1] = np.maximum(lim[y0:y1, x0:x1], f["z_cm"])
        m = on & (z < lim)
    else:
        m = on & (z < spec["z_cm"])
    return cv2.GaussianBlur(m.astype(np.float32), (0, 0), 0.8)
