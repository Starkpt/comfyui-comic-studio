"""Walls of a location view, found in the depth map (like the floor finder).

Camera and depth model = reproject.py: the relative depth map is calibrated on the floor into metres, every pixel is
back-projected into the world (X right, Y up, Z forward, floor at Y = 0). A wall is a vertical plane, so seen from
above its points lie on a straight line in (X, Z): RANSAC finds those lines one after another (biggest wall first),
keeping only ones that rise well above the floor. Per wall: its image mask (polygon), its base line on the floor (where
someone stands "against the wall"), its plane (metres) and which side it is (left / right / back).

Saved in floor.json under "_walls_auto" (cache) and "_walls" (hand edits: a list of hidden wall ids) per view.
"""
import math

import numpy as np

import reproject as RP


def _world(Z, W, H, fov, hy, hc, step=1):
    """World points (Hs x Ws x 3) of the pixels (every `step`-th) from the metric depth."""
    f, tilt = RP.intrinsics(W, H, fov, hy)
    vs, us = np.mgrid[0:H:step, 0:W:step]
    z = Z[vs, us].astype(np.float64)
    cam = np.stack([(us + 0.5 - W / 2) / f * z, (vs + 0.5 - H / 2) / f * z, z], -1)
    return cam @ RP._rot(0.0, tilt).T + np.array([0.0, hc, 0.0]), vs, us


def _project(P, W, H, fov, hy, hc):
    """World points (N x 3) -> image pixels (N x 2) and camera depth (N)."""
    f, tilt = RP.intrinsics(W, H, fov, hy)
    q = (np.asarray(P, float) - np.array([0.0, hc, 0.0])) @ RP._rot(0.0, tilt)
    return np.c_[q[:, 0] / q[:, 2] * f + W / 2, q[:, 1] / q[:, 2] * f + H / 2], q[:, 2]


def _upness(P):
    """|normal . up| per pixel of a world-point grid (0 = vertical surface like a wall, 1 = floor / ceiling / desk top)."""
    import cv2
    Pb = np.stack([cv2.GaussianBlur(P[..., i].astype(np.float32), (0, 0), 2) for i in range(3)], -1)
    du = np.stack([cv2.Sobel(Pb[..., i], cv2.CV_32F, 1, 0, ksize=3) for i in range(3)], -1)
    dv = np.stack([cv2.Sobel(Pb[..., i], cv2.CV_32F, 0, 1, ksize=3) for i in range(3)], -1)
    n = np.cross(du, dv)
    return np.abs(n[..., 1]) / np.maximum(np.linalg.norm(n, axis=-1), 1e-9)


STAND_M = 0.25                                     # feet this far in front of the wall (heels, back against it)


def _line(n, d, tdir, t0, t1, off, W, H, fov, hy, hc):
    """Image end points of the floor line parallel to the wall, `off` metres in front of it, cut where it goes behind
    the camera."""
    foot = [n * (d + off) + tdir * tt for tt in (t0, t1)]
    P3 = np.array([[p[0], 0.0, p[1]] for p in foot])
    uv, zq = _project(P3, W, H, fov, hy, hc)
    if (zq < 0.3).any():
        if (zq < 0.3).all():
            return None
        a, b = P3
        qa, qb = zq
        cut = a + (b - a) * np.clip((0.3 - qa) / (qb - qa), 0, 1)
        P3 = np.array([cut, b] if qa < 0.3 else [a, cut])
        uv, zq = _project(P3, W, H, fov, hy, hc)
    return uv


def _frac(uv, W, H):
    if uv is None:
        return None
    return [[round(float(np.clip(x, -W, 2 * W)) / W, 4), round(float(np.clip(y, -H, 2 * H)) / H, 4)] for x, y in uv]


def _tol(depth):
    return 0.06 + 0.035 * depth                    # depth-map noise grows with distance


def detect(disp, floor_mask, W, H, fov, hy, hc, max_walls=4, seed=0):
    """-> list of walls: {"id", "side", "poly" [[fx, fy]...], "base" [[fx, fy], [fx, fy]], "plane" [nx, nz, d],
    "height_m", "coverage"}. Empty list when there is nothing wall-like."""
    import cv2
    Z, _cal = RP.metric_depth(disp, floor_mask, W, H, fov, hy, hc)
    step = 4
    P, vs, us = _world(Z, W, H, fov, hy, hc, step)
    zc = Z[vs, us]
    gz = np.hypot(cv2.Sobel(Z, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(Z, cv2.CV_32F, 0, 1, ksize=3)) / 8
    smooth = ((gz / Z) < 0.06)[vs, us]                                   # no depth edges (flying pixels)
    up = _upness(P)
    cand = (P[..., 1] > 0.15) & (P[..., 1] < 6.0) & (zc < 60) & smooth & (floor_mask[vs, us] == 0) & (up < 0.45)
    pts, ys, zs = P[cand][:, [0, 2]], P[cand][:, 1], zc[cand]
    pix = np.c_[vs[cand], us[cand]]
    if len(pts) < 200:
        return []
    rng = np.random.default_rng(seed)
    free = np.ones(len(pts), bool)
    found = []
    for _ in range(max_walls):
        idx = np.nonzero(free)[0]
        if len(idx) < 200:
            break
        best, best_n = None, 0
        for _ in range(600):
            i, j = rng.choice(idx, 2, replace=False)
            dvec = pts[j] - pts[i]
            L = np.hypot(*dvec)
            if L < 0.3:
                continue
            n = np.array([-dvec[1], dvec[0]]) / L
            d = n @ pts[i]
            r = np.abs(pts[idx] @ n - d)
            inl = r < _tol(zs[idx])
            cnt = int(inl.sum())
            if cnt > best_n:
                best, best_n = (n, d), cnt
        if best is None or best_n < max(150, 0.04 * len(pts)):
            break
        n, d = best
        r = np.abs(pts[idx] @ n - d)
        inl = idx[r < _tol(zs[idx])]
        c0 = pts[inl].mean(0)
        _u, _s, vt = np.linalg.svd(pts[inl] - c0)
        n = vt[-1]; d = n @ c0
        r = np.abs(pts[idx] @ n - d)
        inl = idx[r < _tol(zs[idx])]
        free[inl] = False
        span = np.percentile(ys[inl], 95) - np.percentile(ys[inl], 5)
        if span < 0.9:                                                    # low things (desks, sofas) are not walls
            continue
        # one connected surface in the image (a plane can also catch scattered furniture behind it)
        m = np.zeros((H // step + 1, W // step + 1), np.uint8)
        m[pix[inl, 0] // step, pix[inl, 1] // step] = 1
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
        nl, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
        if nl < 2:
            continue
        k = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
        if st[k, cv2.CC_STAT_AREA] < 0.015 * m.size:
            continue
        found.append({"n": n, "d": float(d), "lab": (lab == k)})
    if not found:
        return []
    # full-resolution masks: each pixel goes to the wall plane it fits best, inside that wall's region
    Pf, _v, _u = _world(Z, W, H, fov, hy, hc, 1)
    xz, yw = Pf[..., [0, 2]], Pf[..., 1]
    tol = _tol(Z)
    upf = cv2.resize(up.astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)
    walls = []
    C = np.array([0.0, 0.0])                                              # camera position seen from above (X, Z)
    for wi, w in enumerate(found):
        res = np.abs(xz @ w["n"] - w["d"])
        region = cv2.resize(w["lab"].astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST)
        region = cv2.dilate(region, np.ones((15, 15), np.uint8))
        mk = ((res < tol) & (yw > 0.02) & (region > 0) & (floor_mask == 0) & (upf < 0.6)).astype(np.uint8)
        mk = cv2.morphologyEx(mk, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        mk = cv2.morphologyEx(mk, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
        cs, _ = cv2.findContours(mk, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not cs:
            continue
        c = max(cs, key=cv2.contourArea)
        if cv2.contourArea(c) < 0.01 * W * H:
            continue
        poly = cv2.approxPolyDP(c, 0.008 * cv2.arcLength(c, True), True)[:, 0]
        n, d = w["n"], w["d"]
        if n @ C - d < 0:                                                 # normal towards the camera
            n, d = -n, -d
        # base line: the wall's foot on the floor, over the wall's extent along the plane
        sel = mk > 0
        tdir = np.array([-n[1], n[0]])
        t = xz[sel] @ tdir
        t0, t1 = np.percentile(t, 1), np.percentile(t, 99)
        uv = _line(n, d, tdir, t0, t1, 0.0, W, H, fov, hy, hc)              # the wall's foot
        st_uv = _line(n, d, tdir, t0, t1, STAND_M, W, H, fov, hy, hc)       # where someone stands against it
        top_m = float(np.percentile(yw[sel], 97))
        if top_m < 1.6 and not mk[: max(2, H // 50)].any():             # desks, cabinets, sofas: too low for a wall
            continue
        side = "back" if abs(n[1]) > abs(n[0]) * 1.5 else ("left" if n[0] > 0 else "right")
        walls.append({"id": f"w{wi + 1}", "side": side,
                      "poly": [[round(float(x) / W, 4), round(float(y) / H, 4)] for x, y in poly],
                      "base": _frac(uv, W, H), "stand": _frac(st_uv, W, H),
                      "plane": [round(float(n[0]), 4), round(float(n[1]), 4), round(float(d), 3)],
                      "height_m": round(top_m, 2),
                      "coverage": round(float(sel.mean()), 4)})
    walls.sort(key=lambda w: -w["coverage"])
    for i, w in enumerate(walls):
        w["id"] = f"w{i + 1}"
    return walls


# ------------------------------------------------------------------ storage (floor.json, next to the floor)
def _read(loc_dir):
    import json, os
    p = os.path.join(loc_dir, "floor.json")
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}


def cached(loc_dir, view, sig):
    """The cached walls of a view when they were found with the same inputs (sig), else None."""
    e = (_read(loc_dir).get("_walls_auto") or {}).get(view)
    return e["walls"] if e and e.get("sig") == sig else None


def store(loc_dir, view, sig, walls):
    import floor as F
    data = _read(loc_dir)
    data.setdefault("_walls_auto", {})[view] = {"sig": sig, "walls": walls}
    F._save(loc_dir, data)


def hidden(loc_dir, view):
    return list((_read(loc_dir).get("_walls_hidden") or {}).get(view) or [])


def set_hidden(loc_dir, view, ids):
    import floor as F
    data = _read(loc_dir)
    h = data.setdefault("_walls_hidden", {})
    if ids:
        h[view] = sorted(set(ids))
    else:
        h.pop(view, None)
        if not h:
            data.pop("_walls_hidden")
    F._save(loc_dir, data)


def forget(loc_dir, view):
    """Drop the cached walls of a view (re-detect next time)."""
    import floor as F
    data = _read(loc_dir)
    (data.get("_walls_auto") or {}).pop(view, None)
    F._save(loc_dir, data)
