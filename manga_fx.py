"""Manga effect lines drawn on a finished panel (numpy + OpenCV, no model).

focus lines (shuuchuu-sen): thin wedges from the panel edge toward a point, stopping at a clear ellipse around it.
speed lines (kouka-sen): parallel tapered strokes in one direction.
keep: optional HxW mask (1 = keep the picture there, e.g. the characters) so the lines stay behind people.
CLI test: python manga_fx.py in.png out.png focus|speed
"""
import math

import numpy as np


def _wedge(cv2, img, p0, p1, w0, w1):
    """Tapered stroke p0 (width w0) -> p1 (width w1), filled into img (uint8 0/255)."""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    L = math.hypot(dx, dy) or 1.0
    nx, ny = -dy / L, dx / L
    pts = np.array([(p0[0] + nx * w0 / 2, p0[1] + ny * w0 / 2), (p1[0] + nx * w1 / 2, p1[1] + ny * w1 / 2),
                    (p1[0] - nx * w1 / 2, p1[1] - ny * w1 / 2), (p0[0] - nx * w0 / 2, p0[1] - ny * w0 / 2)])
    cv2.fillPoly(img, [np.round(pts * 4).astype(np.int32)], 255, lineType=cv2.LINE_AA, shift=2)


def focus_lines(H, W, cx=0.5, cy=0.45, clear=0.35, density=0.6, thickness=0.5, jitter=0.5, seed=1, ss=2):
    """Alpha (H x W float 0..1) of focus lines toward (cx, cy) (fractions); clear = size of the empty ellipse."""
    import cv2
    rng = np.random.default_rng(seed)
    H2, W2 = H * ss, W * ss
    out = np.zeros((H2, W2), np.uint8)
    c = np.array([cx * W2, cy * H2])
    R = math.hypot(max(c[0], W2 - c[0]), max(c[1], H2 - c[1])) * 1.05        # reaches every corner
    rx, ry = clear * W2 * 0.5, clear * H2 * 0.5
    n = int(80 + 420 * density)
    base = max(1.0, (2 + 10 * thickness) * ss * max(H, W) / 1500)
    for a in np.sort(rng.uniform(0, 2 * math.pi, n)):
        ca, sa = math.cos(a), math.sin(a)
        e = 1.0 / math.sqrt((ca / max(rx, 1)) ** 2 + (sa / max(ry, 1)) ** 2)    # ellipse radius on this ray
        inner = e * (1 + rng.uniform(0, 0.9) * jitter) if rng.random() > 0.15 else e * (1.0 + rng.uniform(0.9, 2.2) * jitter)
        w = base * rng.uniform(0.4, 1.6)
        _wedge(cv2, out, c + R * np.array([ca, sa]), c + inner * np.array([ca, sa]), w, 0.3)
    return cv2.resize(out, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255


def speed_lines(H, W, angle=0.0, density=0.6, thickness=0.4, length=0.6, seed=1, ss=2):
    """Alpha of parallel speed lines; angle in degrees (0 = horizontal motion)."""
    import cv2
    rng = np.random.default_rng(seed)
    H2, W2 = H * ss, W * ss
    out = np.zeros((H2, W2), np.uint8)
    a = math.radians(angle)
    d = np.array([math.cos(a), math.sin(a)]); nrm = np.array([-d[1], d[0]])
    diag = math.hypot(W2, H2)
    n = int(60 + 340 * density)
    base = max(1.0, (1.5 + 8 * thickness) * ss * max(H, W) / 1500)
    ctr = np.array([W2 / 2, H2 / 2])
    for _ in range(n):
        off = rng.uniform(-diag / 2, diag / 2)
        L = diag * length * rng.uniform(0.25, 1.0)
        s = rng.uniform(-diag / 2, diag / 2 - L * 0.3)
        p0 = ctr + nrm * off + d * s
        p1 = p0 + d * L
        w = base * rng.uniform(0.3, 1.5)
        mid = (p0 + p1) / 2                                                         # thick in the middle, sharp ends
        _wedge(cv2, out, p0, mid, 0.3, w)
        _wedge(cv2, out, mid, p1, w, 0.3)
    return cv2.resize(out, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255


def apply_lines(rgb, alpha, color="black", keep=None, strength=1.0):
    """rgb HxWx3 float 0..1; lines in black or white; keep (HxW, 1 = protect) e.g. a soft person mask."""
    a = np.clip(alpha * strength, 0, 1)
    if keep is not None:
        a = a * (1 - np.clip(keep, 0, 1))
    col = 0.0 if color == "black" else 1.0
    return (rgb * (1 - a[..., None]) + col * a[..., None]).astype(np.float32)


if __name__ == "__main__":
    import sys
    from PIL import Image
    im = np.array(Image.open(sys.argv[1]).convert("RGB")).astype(np.float32) / 255
    H, W = im.shape[:2]
    al = focus_lines(H, W) if (sys.argv[3] if len(sys.argv) > 3 else "focus") == "focus" else speed_lines(H, W, angle=-10)
    Image.fromarray((apply_lines(im, al) * 255).astype(np.uint8)).save(sys.argv[2])
