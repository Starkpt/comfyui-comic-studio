"""New camera angles of a location plate from its depth map: back-project to 3D, move/turn the camera, re-project.

Camera model = floor.py body_px: pinhole, vertical field of view `fov` (deg), principal point at the image center,
tilted so the horizon is at row `hy` (looking down when hy is above the middle), `hc` metres above the floor, no roll.
Depth Anything gives relative disparity d (bright = near), affine to true inverse depth: d = s / Z + t. The floor's
pixels (depth-plane fit) have a known Z from the camera model, which calibrates s and t, so every pixel gets a depth in
metres. The re-projection splats the points into the new camera with a depth buffer; what the original camera never
saw stays empty (holes, filled later by Qwen-Image-Edit).
"""
import math

import numpy as np


def _rot(yaw, pitch):
    """Camera -> world rotation (world: X right, Y up, Z forward; camera: x right, y down, z forward).
    pitch > 0 looks down, yaw > 0 turns right (radians)."""
    cp, sp, cy, sy = math.cos(pitch), math.sin(pitch), math.cos(yaw), math.sin(yaw)
    R_pitch = np.array([[1, 0, 0], [0, -cp, -sp], [0, -sp, cp]], np.float64)   # columns: x_c, y_c, z_c in world
    R_yaw = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], np.float64)
    return R_yaw @ R_pitch


def intrinsics(W, H, fov, hy):
    f = (H / 2) / math.tan(math.radians(fov) / 2)
    tilt = math.atan(((H / 2) - hy) / f)
    return f, tilt


def metric_depth(disp, floor_mask, W, H, fov, hy, hc):
    """Depth along the camera axis (m) for every pixel, from the relative disparity map + the floor pixels."""
    f, tilt = intrinsics(W, H, fov, hy)
    ys, xs = np.nonzero(floor_mask)
    if len(ys) < 200:
        raise ValueError("no floor found to measure the depth with (edit the floor or set the horizon)")
    yn = (ys - H / 2) / f
    dwy = -yn * math.cos(tilt) - math.sin(tilt)                  # world-up part of each floor ray (per unit camera z)
    ok = dwy < -1e-3
    Z = -hc / dwy[ok]
    d = disp[ys[ok], xs[ok]]
    keep = Z < np.percentile(Z, 95)                               # the far floor is noisy in 8-bit depth
    A = np.c_[1.0 / Z[keep], np.ones(keep.sum())]
    s, t = np.linalg.lstsq(A, d[keep], rcond=None)[0]
    for _ in range(2):                                            # drop outliers, refit
        r = np.abs(A @ (s, t) - d[keep]); good = r < max(0.02, np.percentile(r, 80))
        s, t = np.linalg.lstsq(A[good], d[keep][good], rcond=None)[0]
    if s <= 0:
        raise ValueError("the depth map does not fit the floor (try another horizon / camera height)")
    with np.errstate(divide="ignore"):
        Zall = s / np.maximum(disp - t, 1e-4)
    return np.clip(Zall, 0.2, 300.0).astype(np.float32), {"s": float(s), "t": float(t)}


def reproject(img, Z, fov, hy, hc, yaw=0.0, dpitch=0.0, fwd=0.0, side=0.0, up=0.0, edge=0.08):
    """img HxWx3 uint8, Z HxW metres. Returns (new image, hole mask, new Z, new horizon row, new camera height).
    yaw / dpitch in degrees (right / down positive), fwd / side / up in metres (along the new heading)."""
    import cv2
    H, W = Z.shape
    f, tilt = intrinsics(W, H, fov, hy)
    # flying pixels on depth edges (soft depth maps blur foreground into background): left out, they become holes
    gz = np.hypot(cv2.Sobel(Z, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(Z, cv2.CV_32F, 0, 1, ksize=3)) / 8
    valid = (gz / Z) < edge
    valid = cv2.erode(valid.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0     # a wider band: mixed edge pixels out
    # supersample 2x so neighbouring points close the gaps when the view gets nearer
    k = 2
    Zs = cv2.resize(Z, (W * k, H * k), interpolation=cv2.INTER_NEAREST)
    Is = cv2.resize(img, (W * k, H * k), interpolation=cv2.INTER_LINEAR)
    Vs = cv2.resize(valid.astype(np.uint8), (W * k, H * k), interpolation=cv2.INTER_NEAREST) > 0
    vv, uu = np.nonzero(Vs)
    z = Zs[vv, uu].astype(np.float64)
    cam = np.stack([((uu + 0.5) / k - W / 2) / f * z, ((vv + 0.5) / k - H / 2) / f * z, z], 1)
    C = np.array([0.0, hc, 0.0])
    P = cam @ _rot(0.0, tilt).T + C                              # world points
    yaw_r, t2 = math.radians(yaw), tilt + math.radians(dpitch)
    fwd_v = np.array([math.sin(yaw_r), 0, math.cos(yaw_r)]); right_v = np.array([math.cos(yaw_r), 0, -math.sin(yaw_r)])
    C2 = C + fwd * fwd_v + side * right_v + np.array([0, up, 0])
    if C2[1] < 0.05:
        raise ValueError("the camera would be under the floor")
    R2 = _rot(yaw_r, t2)
    q = (P - C2) @ R2                                             # world -> new camera
    front = q[:, 2] > 0.15
    q, cols = q[front], Is[vv[front], uu[front]]
    u2 = np.round(q[:, 0] / q[:, 2] * f + W / 2 - 0.5).astype(np.int64)
    v2 = np.round(q[:, 1] / q[:, 2] * f + H / 2 - 0.5).astype(np.int64)
    inside = (u2 >= 0) & (u2 < W) & (v2 >= 0) & (v2 < H)
    u2, v2, zq, cols = u2[inside], v2[inside], q[inside, 2], cols[inside]
    idx = v2 * W + u2
    order = np.lexsort((zq, idx))                                 # per pixel the nearest point first
    idx_s = idx[order]
    first = np.r_[True, idx_s[1:] != idx_s[:-1]]
    sel = order[first]
    out = np.zeros((H * W, 3), np.uint8); zb = np.full(H * W, np.inf, np.float32)
    out[idx[sel]] = cols[sel]; zb[idx[sel]] = zq[sel]
    out = out.reshape(H, W, 3); zb = zb.reshape(H, W)
    hole = ~np.isfinite(zb)
    # 1-2 px cracks: close them from the neighbours; bigger holes stay for the AI fill
    small = cv2.morphologyEx(hole.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)) == 0
    crack = hole & small
    if crack.any():
        out = cv2.inpaint(out, crack.astype(np.uint8), 2, cv2.INPAINT_TELEA)
    big = hole & ~crack
    # depth edges of the NEW view: stretched / zebra pixels gather there; repainted along with the holes
    zf = np.where(np.isfinite(zb), zb, np.nanmax(np.where(np.isfinite(zb), zb, np.nan)) if np.isfinite(zb).any() else 1.0).astype(np.float32)
    zf = cv2.medianBlur(zf, 5)
    g2 = np.hypot(cv2.Sobel(zf, cv2.CV_32F, 1, 0, ksize=3), cv2.Sobel(zf, cv2.CV_32F, 0, 1, ksize=3)) / 8
    band = cv2.dilate(((g2 / np.maximum(zf, 0.2)) > 0.05).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0   # wider: Qwen leaves big blurred areas blurry
    hy2 = H / 2 - f * math.tan(t2)
    return out, big, zb, float(hy2), float(C2[1]), band
