"""Walkable floor area of a location view: a polygon in plate fractions.

Saved polygons live in bank/locations/<id>/floor.json as {"<view>": [[x, y], ...]}. Without one, the floor is
detected from the plate: flood fill from the bottom center over similar colors, stopped by edges (walls,
baseboards, line art), largest region, simplified to a polygon. The app shows it and lets the user edit it.
"""
import json
import os

import numpy as np


def _path(loc_dir):
    return os.path.join(loc_dir, "floor.json")


def _fill(lab, edges, seed, tol=(6, 4, 4)):
    import cv2
    H, W = edges.shape
    mask = np.zeros((H + 2, W + 2), np.uint8)
    mask[1:-1, 1:-1] = edges > 0
    if mask[seed[1] + 1, seed[0] + 1]:
        return None
    cv2.floodFill(lab.copy(), mask, seed, (0, 0, 0), tol, tol, 4 | cv2.FLOODFILL_MASK_ONLY | (255 << 8))
    return (mask[1:-1, 1:-1] == 255).astype(np.uint8)


def depth_file(loc_dir, view):
    """bank/locations/<id>/depth/<view>.png (Depth Anything V2, bright = near), or None."""
    p = os.path.join(loc_dir, "depth", f"{view}.png")
    return p if os.path.exists(p) else None


def _plane_floor(d, hz_px, seed=0):
    """Visible floor from a depth map: on a flat floor the (relative) disparity grows linearly with the row
    (d = a*y + b*x + c, a > 0). Desks, chairs and walls do not follow that plane. RANSAC fit on the lower rows."""
    H, W = d.shape
    rng = np.random.default_rng(seed)
    y0 = int(max(hz_px + 0.03 * H, 0)) if hz_px is not None else int(H * 0.45)
    ys, xs = np.mgrid[y0:H:4, 0:W:4]
    ys, xs = ys.ravel(), xs.ravel()
    if len(ys) < 50:
        return None
    dv = d[ys, xs]
    w = (ys - y0) / max(1, H - y0)
    p = w ** 2 + 0.02; p /= p.sum()                     # sample low rows more (the floor is likelier there)
    best, best_n, tol = None, -1, 0.025
    for _ in range(400):
        i = rng.choice(len(ys), 3, replace=False, p=p)
        try:
            a, bx, c = np.linalg.solve(np.c_[ys[i], xs[i], np.ones(3)], dv[i])
        except np.linalg.LinAlgError:
            continue
        if a <= 0 or abs(bx) > a * 0.35:                # grows downward, little sideways tilt
            continue
        n = int((np.abs(ys * a + xs * bx + c - dv) < tol + 0.04 * dv).sum())
        if n > best_n:
            best, best_n = (a, bx, c), n
    if best is None:
        return None
    a, bx, c = best
    inl = np.abs(ys * a + xs * bx + c - dv) < tol + 0.04 * dv
    a, bx, c = np.linalg.lstsq(np.c_[ys[inl], xs[inl], np.ones(inl.sum())], dv[inl], rcond=None)[0]
    Y, X = np.mgrid[0:H, 0:W]
    pred = a * Y + bx * X + c
    m = (np.abs(pred - d) < tol + 0.05 * np.maximum(pred, 0)) & (pred > 0.02)
    if hz_px is not None:
        m[: max(0, int(hz_px) + 2)] = False
    return m.astype(np.uint8)


def _footprint(m):
    """Visible floor pieces -> the floor area: pieces reaching the lower part, each column filled from its highest
    floor pixel down (furniture standing on the floor is inside), then closed."""
    import cv2
    H, W = m.shape
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    keep = np.zeros_like(m)
    for i in range(1, n):
        x, y, w, h, area = st[i]
        if area > H * W * 0.002 and y + h > H * 0.6:
            keep[lab == i] = 1
    reg = keep.copy()
    for x in np.nonzero(keep.any(0))[0]:
        ys = np.nonzero(keep[:, x])[0]
        reg[ys.min(): (H if ys.max() > H * 0.8 else ys.max() + 1), x] = 1
    k = max(5, int(H * 0.03))
    return cv2.morphologyEx(reg, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))


def auto_floor(plate_path, horizon=None, depth_path=None):
    """Floor polygon (fractions): the color flood fill below, merged with the depth-plane floor when the view has a
    depth map (that one also finds floor between and under furniture)."""
    import cv2
    col = _color_floor(plate_path, horizon)
    if col is None and not depth_path:
        return None
    if depth_path:
        img = cv2.imread(plate_path)
        H, W = img.shape[:2]
        d = cv2.resize(cv2.imread(depth_path, cv2.IMREAD_GRAYSCALE), (W, H), interpolation=cv2.INTER_LINEAR).astype(np.float32) / 255
        m = _plane_floor(d, horizon * H if horizon else None)
        if m is not None and m.mean() > 0.01:
            reg = _footprint(m)
            if col is not None:
                reg |= col
            col = reg
    if col is None or not col.any():
        return None
    if horizon:
        col[: int(col.shape[0] * horizon)] = 0
    H, W = col.shape
    cs, _ = cv2.findContours(col, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    c = max(cs, key=cv2.contourArea)
    poly = cv2.approxPolyDP(c, 0.006 * cv2.arcLength(c, True), True)[:, 0]
    return [[round(float(x) / W, 4), round(float(y) / H, 4)] for x, y in poly]


def _color_floor(plate_path, horizon=None):
    """Floor mask (H x W uint8) by color. Flood fill from the bottom center over similar colors, stopped by edges; then it
    grows past interruptions (crosswalk stripes, rugs): seeds just above the region's top edge are filled too and
    kept when their color matches the floor. Gaps between the pieces are closed; nothing above the horizon."""
    import cv2
    img = cv2.imread(plate_path)
    if img is None:
        return None
    H, W = img.shape[:2]
    hz = int(H * horizon) if horizon else 0
    lab = cv2.cvtColor(cv2.GaussianBlur(img, (0, 0), 2), cv2.COLOR_BGR2LAB)
    edges = cv2.dilate(cv2.Canny(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), 40, 120), np.ones((3, 3), np.uint8))
    best = None
    for sx in (0.5, 0.4, 0.6):                       # bottom-center seed, with fallbacks if something sits there
        fl = _fill(lab, edges, (int(W * sx), int(H * 0.97)))
        if fl is not None and (best is None or fl.sum() > best.sum()):
            best = fl
    if best is None or best.mean() < 0.02:
        return None
    region = best.copy()
    ref = lab[best > 0].astype(np.float32).mean(0)
    for _ in range(4):                                # grow past stripes / small breaks
        added = False
        ys = np.nonzero(region.any(1))[0]                 # the floor continues forward, not sideways into a wall:
        top = region[ys.min(): ys.min() + max(3, int((ys.max() - ys.min()) * 0.06))]   # seeds only within the span
        xs = np.nonzero(top.any(0))[0]                                                    # of its top band
        for fx in np.linspace(0.15, 0.85, 9):
            x = int(W * fx)
            if not (xs.min() <= x <= xs.max()):
                continue
            col = np.nonzero(region[:, x])[0]
            if not len(col):
                continue
            for off in (0.03, 0.06, 0.10):                # hop over a band of another color (crosswalk stripes)
                y = int(col.min() - H * off)
                if y <= hz + 2 or y < 2:
                    break
                fl = _fill(lab, edges, (x, y))
                if fl is None or fl.sum() < H * W * 0.002 or (fl & region).any():
                    continue
                if np.linalg.norm(lab[fl > 0].astype(np.float32).mean(0) - ref) < 14:
                    region |= fl
                    added = True
                    break
        if not added:
            break
    for x in np.nonzero(region.any(0))[0]:               # close the bands that were hopped: per column, top to bottom
        ys = np.nonzero(region[:, x])[0]
        region[ys.min(): (H if ys.max() > H * 0.85 else ys.max() + 1), x] = 1   # down to the edge when it nearly is
    k = max(5, int(H * 0.04))
    region = cv2.morphologyEx(region, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    if hz:
        region[:hz] = 0
    return region


def vp_horizon(path):
    """Horizon (fraction of the height) = height of the main vanishing point: oblique line segments are intersected
    pairwise and the densest, length-weighted cluster of intersections wins. Returns (horizon or None, confidence 0-1).
    Checked on the apartment hallway: 0.403 against 0.391 from its hand-measured spots."""
    import cv2
    img = cv2.imread(path)
    if img is None:
        return None, 0.0
    H, W = img.shape[:2]
    e = cv2.Canny(cv2.GaussianBlur(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), (5, 5), 0), 50, 150)
    L = cv2.HoughLinesP(e, 1, np.pi / 360, threshold=60, minLineLength=int(H * 0.08), maxLineGap=8)
    if L is None:
        return None, 0.0
    segs = []
    for x1, y1, x2, y2 in L.reshape(-1, 4).astype(float):
        ang = abs(np.degrees(np.arctan2(y2 - y1, x2 - x1))) % 180
        ang = min(ang, 180 - ang)
        if 8 < ang < 82:                                    # oblique only (not horizontal/vertical)
            segs.append((x1, y1, x2, y2, np.hypot(x2 - x1, y2 - y1)))
    segs = sorted(segs, key=lambda s: -s[4])[:160]
    pts, wts = [], []
    for i in range(len(segs)):
        x1, y1, x2, y2, l1 = segs[i]
        for j in range(i + 1, len(segs)):
            x3, y3, x4, y4, l2 = segs[j]
            den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
            if abs(den) < 1e-6:
                continue
            px = ((x1 * y2 - y1 * x2) * (x3 - x4) - (x1 - x2) * (x3 * y4 - y3 * x4)) / den
            py = ((x1 * y2 - y1 * x2) * (y3 - y4) - (y1 - y2) * (x3 * y4 - y3 * x4)) / den
            if -0.25 * W < px < 1.25 * W and 0.05 * H < py < 0.95 * H:
                pts.append((px, py)); wts.append(l1 * l2)
    if len(pts) < 10:
        return None, 0.0
    pts, wts = np.array(pts), np.array(wts)
    hist, xe, ye = np.histogram2d(pts[:, 0], pts[:, 1], bins=(30, 40), range=[[-0.25 * W, 1.25 * W], [0.05 * H, 0.95 * H]],
                                  weights=wts)
    hist = cv2.GaussianBlur(hist.astype(np.float32), (3, 3), 0)
    ix, iy = np.unravel_index(np.argmax(hist), hist.shape)
    cx, cy = (xe[ix] + xe[ix + 1]) / 2, (ye[iy] + ye[iy + 1]) / 2
    near = np.hypot(pts[:, 0] - cx, pts[:, 1] - cy) < 0.06 * H
    if not near.any():
        return None, 0.0
    return float(np.average(pts[near, 1], weights=wts[near])) / H, float(wts[near].sum() / wts.sum())


def get_floor(loc_dir, view, plate_path, horizon=None):
    """{"points": [[fx, fy], ...] or None, "auto": bool}. Auto results are cached in floor.json under "_auto"."""
    data = {}
    if os.path.exists(_path(loc_dir)):
        data = json.load(open(_path(loc_dir), encoding="utf-8"))
    if data.get(view):
        return {"points": data[view], "auto": False}
    auto = data.get("_auto", {})
    if view not in auto and plate_path:
        auto[view] = auto_floor(plate_path, horizon, depth_file(loc_dir, view))
        data["_auto"] = auto
        _save(loc_dir, data)
    return {"points": auto.get(view), "auto": True}


def set_floor(loc_dir, view, points):
    """Save an edited polygon (fractions); points=None goes back to the automatic one."""
    data = json.load(open(_path(loc_dir), encoding="utf-8")) if os.path.exists(_path(loc_dir)) else {}
    if points:
        data[view] = [[round(float(x), 4), round(float(y), 4)] for x, y in points]
    else:
        data.pop(view, None)
        data.get("_auto", {}).pop(view, None)          # re-detect
    _save(loc_dir, data)


def _save(loc_dir, data):
    tmp = _path(loc_dir) + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1)
    os.replace(tmp, _path(loc_dir))


def floor_mask(points, W, H):
    """uint8 W x H mask (1 = floor) from fraction points; None if there is no floor."""
    if not points:
        return None
    import cv2
    m = np.zeros((H, W), np.uint8)
    cv2.fillPoly(m, [np.array([[x * W, y * H] for x, y in points], np.int32)], 1)
    return m


def get_horizon(loc_dir, view):
    """Hand-set horizon of a view (fraction of the plate height), or None (= fitted from the scale spots)."""
    data = json.load(open(_path(loc_dir), encoding="utf-8")) if os.path.exists(_path(loc_dir)) else {}
    return (data.get("_horizon") or {}).get(view)


def set_horizon(loc_dir, view, frac):
    data = json.load(open(_path(loc_dir), encoding="utf-8")) if os.path.exists(_path(loc_dir)) else {}
    h = data.setdefault("_horizon", {})
    if frac is None:
        h.pop(view, None)
        if not h:
            data.pop("_horizon")                       # leave no empty key behind
    else:
        h[view] = round(float(frac), 4)
    _save(loc_dir, data)


def get_focal(loc_dir, view):
    data = json.load(open(_path(loc_dir), encoding="utf-8")) if os.path.exists(_path(loc_dir)) else {}
    return (data.get("_focal") or {}).get(view) or []


def set_focal(loc_dir, view, points):
    """Focal points of a view (fractions): composition guides shown on the canvas."""
    data = json.load(open(_path(loc_dir), encoding="utf-8")) if os.path.exists(_path(loc_dir)) else {}
    data.setdefault("_focal", {})[view] = [[round(float(x), 4), round(float(y), 4)] for x, y in points or []]
    _save(loc_dir, data)


# ------------------------------------------------------------------ scale: how tall a person is at each floor line
def get_camera(loc_dir, view):
    """Hand-set camera of a view: {"height_m", "fov_deg"} or None (= auto: the straight-line fit from the spots)."""
    data = json.load(open(_path(loc_dir), encoding="utf-8")) if os.path.exists(_path(loc_dir)) else {}
    return (data.get("_camera") or {}).get(view)


def set_camera(loc_dir, view, cam):
    data = json.load(open(_path(loc_dir), encoding="utf-8")) if os.path.exists(_path(loc_dir)) else {}
    c = data.setdefault("_camera", {})
    if not cam:
        c.pop(view, None)
        if not c:
            data.pop("_camera")
    else:
        c[view] = {"height_m": round(float(cam["height_m"]), 3), "fov_deg": round(float(cam.get("fov_deg") or 50), 1)}
    _save(loc_dir, data)


def scale_model(b, lid, view, bank_root):
    """Scale of a location view, shared by the app and the recipes. A reference-height person standing with feet on
    floor line y is body_px(m, y) tall. Auto: a straight line a*y + c fitted from the view's spots (eye-level camera),
    with a hand-set horizon keeping the size near the bottom. With a camera height: exact pinhole camera, tilted so that
    the horizon sits where it is set (high angle = horizon above the middle, low angle = below)."""
    from PIL import Image
    L = b.location(lid)
    views = L.get("views") or {}
    vname = view or views.get("default")
    spots = (views.get(vname) or {}).get("spots") or {}
    a = b.assemble_location(lid, vname, None)
    W, H = Image.open(a["plate"]).size if a["plate"] else (896, 1152)
    ys = np.array([s["feet"][1] * H for s in spots.values()], float)
    hs = np.array([s["height"] * H * 1.12 for s in spots.values()], float)   # guide eyes..ankles -> head..soles
    if len(set(ys.round(1))) >= 2:
        A, C = np.polyfit(ys, hs, 1)
    else:
        A, C = 0.0, float(hs.mean()) if len(hs) else H * 0.5
    m = {"view": vname, "width": W, "height": H, "a": float(A), "c": float(C), "horizon_y": -C / A if A else None,
         "reference_height_m": float(b.project.get("reference_height_m") or 1.70),
         "spots": {k: {"x": v["feet"][0] * W, "y": v["feet"][1] * H} for k, v in spots.items()}}
    loc_dir = os.path.join(bank_root, "locations", lid)
    m["horizon_auto"] = m["horizon_y"]
    frac = get_horizon(loc_dir, vname)
    m["horizon_edited"] = frac is not None
    if frac is not None:
        horizon_fit(m, frac * H)
    m["camera"] = get_camera(loc_dir, vname) if m["horizon_y"] is not None else None
    m["camera_auto_m"] = auto_camera_height(m)
    return m


def horizon_fit(m, hy):
    """Auto scale with a new horizon: a person standing near the bottom (90% of the height) keeps their size."""
    y0 = m["height"] * 0.9
    b0 = m["a"] * y0 + m["c"]
    if b0 <= 1 or y0 - hy <= 1:
        return m
    a = b0 / (y0 - hy)
    m.update({"a": float(a), "c": float(-a * hy), "horizon_y": float(hy)})
    return m


def auto_camera_height(m):
    """Camera height (m) that the auto line amounts to, for a level camera: body = (y - horizon) * ref / cam_h."""
    return round(m["reference_height_m"] / m["a"], 2) if m.get("a") and m["a"] > 0 else None


def body_px(m, y):
    """Full-body pixel height of a reference-height person whose feet are on floor line y (0 above the horizon)."""
    cam = m.get("camera")
    if not cam:
        return max(0.0, m["a"] * y + m["c"])
    import math
    H, hy, hc, ref = m["height"], m["horizon_y"], cam["height_m"], m["reference_height_m"]
    f = (H / 2) / math.tan(math.radians(cam.get("fov_deg") or 50) / 2)
    cy = H / 2
    tilt = math.atan((cy - hy) / f)                       # > 0: looking down
    alpha = math.atan((y - cy) / f) + tilt                # feet: angle below the horizontal
    if alpha <= 1e-4:
        return 0.0
    d = hc / math.tan(alpha)                              # distance along the floor
    head = math.atan2(hc - ref, d) - tilt                 # head: angle below the optical axis
    if head <= -math.pi / 2 + 1e-3:
        return 0.0
    return max(0.0, y - (cy + f * math.tan(head)))
