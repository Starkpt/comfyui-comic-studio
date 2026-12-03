"""Black & white manga look for a finished color panel: ink lines + solid blacks + screentone (or halftone / gray).

Pure numpy + OpenCV, no models. Used by the ComicScreentone node (studio_nodes.py) and testable on its own:
    python screentone.py in.png out.png [style] [tones] [dot] [lines] [blacks]
"""
import numpy as np

STYLES = ["screentone", "halftone", "gray"]


def _gray(rgb):
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def ink_lines(gray, strength=0.6, scale=1.0):
    """XDoG line art from the gray image: 1 = paper, 0 = ink. strength 0..1 (0 = no lines)."""
    import cv2
    if strength <= 0:
        return np.ones_like(gray)
    s = max(0.6, scale)
    g1 = cv2.GaussianBlur(gray, (0, 0), 0.9 * s)
    g2 = cv2.GaussianBlur(gray, (0, 0), 0.9 * s * 1.6)
    d = g1 - 0.985 * g2                                   # difference of Gaussians, slightly unbalanced (XDoG)
    eps = -0.004 - 0.02 * (1 - strength)                 # weaker = only the clearest edges
    phi = 120 + 380 * strength
    out = np.where(d >= eps, 1.0, 1.0 + np.tanh(phi * (d - eps)))
    return np.clip(out, 0, 1).astype(np.float32)


def flat_regions(t, ink, solid, max_std=0.09, min_px=60):
    """Areas enclosed by ink lines get one flat value when they are evenly lit (a wall, a shirt): manga tone follows
    shapes. Uneven areas (gradients, big connected spaces) keep their own smoothed values."""
    import cv2
    free = ((ink > 0.5) & (solid < 0.5)).astype(np.uint8)
    n, lab = cv2.connectedComponents(free, connectivity=4)
    lab = lab.ravel(); tv = t.ravel().astype(np.float64)
    cnt = np.bincount(lab, minlength=n).astype(np.float64)
    s1 = np.bincount(lab, tv, minlength=n); s2 = np.bincount(lab, tv * tv, minlength=n)
    mean = s1 / np.maximum(cnt, 1)
    std = np.sqrt(np.maximum(s2 / np.maximum(cnt, 1) - mean * mean, 0))
    flat = (std < max_std) & (cnt >= min_px)
    flat[0] = False                                       # label 0 = the lines themselves
    fm = flat[lab].reshape(t.shape)
    out = np.where(fm, mean[lab].reshape(t.shape), t)
    return out.astype(np.float32), fm


def _dots(H, W, period, coverage, angle=45.0):
    """Screen of round dots on a rotated grid; coverage (scalar or HxW array, 0..1) = fraction of ink. 1 = paper."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    a = np.deg2rad(angle)
    u = (xx * np.cos(a) + yy * np.sin(a)) / period
    v = (-xx * np.sin(a) + yy * np.cos(a)) / period
    du, dv = u - np.round(u), v - np.round(v)
    dist = np.sqrt(du * du + dv * dv)                     # distance to the nearest dot center, in periods
    cov = np.clip(coverage, 0, 1)
    r = np.sqrt(np.minimum(cov, 0.5) / np.pi)             # dot radius for that ink coverage
    paper = (dist > r).astype(np.float32)
    # past 50 %: white holes in black instead of black dots (so the dark tones stay even)
    hole = np.sqrt(np.clip(1 - cov, 0, 0.5) / np.pi)
    du2, dv2 = u - np.floor(u) - 0.5, v - np.floor(v) - 0.5
    dist2 = np.sqrt(du2 * du2 + dv2 * dv2)
    inv = (dist2 < hole).astype(np.float32)
    return np.where(cov > 0.5, inv, paper)


def screentone(rgb, style="screentone", tones=3, dot=6.0, lines=0.6, blacks=0.35, contrast=1.15, ss=2):
    """rgb: HxWx3 float 0..1 -> HxWx3 float 0..1 (B&W, anti-aliased). dot = screen period in output px."""
    import cv2
    H, W = rgb.shape[:2]
    g = np.clip((_gray(rgb.astype(np.float32)) - 0.5) * contrast + 0.5, 0, 1)
    scale = max(H, W) / 1200.0                            # line width follows the image size
    ink = ink_lines(g, lines, scale)
    b_thr = 0.06 + 0.22 * blacks                          # solid blacks below this gray
    solid = (cv2.GaussianBlur(g, (0, 0), 1.2 * scale) < b_thr).astype(np.uint8)
    solid = cv2.morphologyEx(solid, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(np.float32)
    # supersample for clean dots
    H2, W2 = H * ss, W * ss
    up = lambda x, m=cv2.INTER_LINEAR: cv2.resize(x, (W2, H2), interpolation=m)
    gs = cv2.GaussianBlur(g, (0, 0), 1.5 * scale)        # tones follow shapes, not texture
    if style == "gray":
        n = max(2, int(tones) + 1)
        tone = np.round(gs * (n - 1)) / (n - 1)
        tone2 = up(tone.astype(np.float32), cv2.INTER_NEAREST)
    elif style == "halftone":
        tone2 = _dots(H2, W2, dot * ss, up((1 - gs) * 0.92))
    else:                                                 # screentone: flat tone areas, one dot density each
        n = max(1, int(tones))
        lo = b_thr
        t = np.clip((gs - lo) / max(1e-3, 1 - lo), 0, 1)  # 0 = darkest non-black .. 1 = white
        t, flat = flat_regions(t, ink, solid)
        band = np.clip(((1 - t) * (n + 1) - 0.35).astype(np.int32), 0, n)   # 0 = paper, 1..n = darker (light bias)
        band = cv2.medianBlur(band.astype(np.uint8), 5)
        cov = np.array([0.0] + [0.12 + 0.5 * k / max(1, n) for k in range(1, n + 1)], np.float32)
        # uneven areas (shading, gradients): gradient tone = the same scale, continuous, from a smoother gray
        ts = cv2.GaussianBlur(t, (0, 0), 6 * scale)
        x = np.clip((1 - ts) * (n + 1) - 0.35, 0, n)
        # paper zone: light shading stays white, the gradient starts in the darker part of band 1
        grad = np.where(x < 0.75, 0.0, np.where(x < 1.25, (x - 0.75) / 0.5 * cov[1],
                        np.interp(x - 0.25, np.arange(n + 1), cov))).astype(np.float32)
        c = np.where(flat, cov[band], grad)
        tone2 = _dots(H2, W2, dot * ss, up(c.astype(np.float32)))
    out2 = tone2 * up(ink) * (1 - up(solid))
    out = cv2.resize(out2, (W, H), interpolation=cv2.INTER_AREA)
    return np.repeat(np.clip(out, 0, 1)[..., None], 3, axis=2).astype(np.float32)


if __name__ == "__main__":
    import sys
    from PIL import Image
    a = sys.argv
    im = np.array(Image.open(a[1]).convert("RGB")).astype(np.float32) / 255
    kw = {}
    for i, (k, f) in enumerate((("style", str), ("tones", int), ("dot", float), ("lines", float), ("blacks", float))):
        if len(a) > 3 + i:
            kw[k] = f(a[3 + i])
    Image.fromarray((screentone(im, **kw) * 255).astype(np.uint8)).save(a[2])
