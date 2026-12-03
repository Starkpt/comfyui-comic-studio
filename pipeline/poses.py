"""Generate OpenPose skeleton sheets (same drawing format as comfyui_controlnet_aux's draw_bodypose).

Keypoint order (COCO-18): 0 nose, 1 neck, 2 R shoulder, 3 R elbow, 4 R wrist, 5 L shoulder, 6 L elbow,
7 L wrist, 8 R hip, 9 R knee, 10 R ankle, 11 L hip, 12 L knee, 13 L ankle, 14 R eye, 15 L eye, 16 R ear, 17 L ear.
"R" = the person's right. Coordinates below are in figure units: x = offset from the body's center line,
y = 0 at the top of the head and 1 at the soles; both scaled by the figure height.

Usage: python poses.py <out.png> [layout] [width] [height]
"""
import math, sys
import numpy as np
import cv2

LIMBS = [[2, 3], [2, 6], [3, 4], [4, 5], [6, 7], [7, 8], [2, 9], [9, 10], [10, 11], [2, 12], [12, 13], [13, 14],
         [2, 1], [1, 15], [15, 17], [1, 16], [16, 18]]
COLORS = [[255, 0, 0], [255, 85, 0], [255, 170, 0], [255, 255, 0], [170, 255, 0], [85, 255, 0], [0, 255, 0],
          [0, 255, 85], [0, 255, 170], [0, 255, 255], [0, 170, 255], [0, 85, 255], [0, 0, 255], [85, 0, 255],
          [170, 0, 255], [255, 0, 255], [255, 0, 170], [255, 0, 85]]

# --- single-figure poses (relaxed standing, arms slightly away from the body) ---
FRONT = [(0, .070), (0, .160), (-.100, .170), (-.130, .330), (-.140, .470), (.100, .170), (.130, .330), (.140, .470),
         (-.060, .500), (-.065, .720), (-.065, .950), (.060, .500), (.065, .720), (.065, .950),
         (-.020, .055), (.020, .055), (-.045, .065), (.045, .065)]

# facing image-left: the person's LEFT side is toward the camera, so only the left eye/ear are visible
SIDE = [(-.050, .070), (0, .160), (.010, .170), (.015, .330), (.000, .470), (-.005, .170), (-.010, .330), (-.020, .470),
        (.008, .500), (.000, .720), (.010, .950), (-.004, .500), (-.012, .720), (-.002, .950),
        None, (-.030, .055), None, (.005, .065)]

# seen from behind: left/right are mirrored relative to FRONT, and the face points (nose, eyes) are missing
BACK = [None, (0, .160), (.100, .170), (.130, .330), (.140, .470), (-.100, .170), (-.130, .330), (-.140, .470),
        (.060, .500), (.065, .720), (.065, .950), (-.060, .500), (-.065, .720), (-.065, .950),
        None, None, (.045, .065), (-.045, .065)]

def _front(**over):
    """FRONT with some keypoints replaced: over = {index: (x, y) or None}."""
    p = list(FRONT)
    for k, v in over.items():
        p[int(k[1:])] = v
    return p


# --- single-figure library (dataset variety + panels). Index names: k3 = R elbow, k4 = R wrist, etc. ---
THREE_QUARTER = [(-.025, .070), (0, .160), (-.065, .172), (-.085, .330), (-.090, .470), (.085, .168), (.100, .330),
                 (.105, .470), (-.040, .500), (-.045, .720), (-.050, .950), (.050, .500), (.055, .720), (.060, .950),
                 (-.045, .055), (.002, .055), None, (.040, .065)]
POSES = {
    "standing_front": FRONT,
    "standing_three_quarter": THREE_QUARTER,
    "walking": _front(k3=(-.125, .320), k4=(-.105, .455), k6=(.135, .320), k7=(.170, .440),
                      k9=(-.070, .720), k10=(-.095, .950), k12=(.060, .730), k13=(.050, .930)),
    "hands_on_hips": _front(k3=(-.200, .310), k4=(-.080, .480), k6=(.200, .310), k7=(.080, .480)),
    "arms_crossed": _front(k3=(-.110, .320), k4=(.060, .285), k6=(.110, .320), k7=(-.060, .295)),
    "hands_in_pockets": _front(k3=(-.135, .330), k4=(-.085, .500), k6=(.135, .330), k7=(.085, .500)),
    "waving": _front(k3=(-.175, .220), k4=(-.200, .080)),
    "sitting": _front(k3=(-.130, .330), k4=(-.085, .560), k6=(.130, .330), k7=(.085, .560),
                      k8=(-.065, .520), k9=(-.085, .610), k10=(-.085, .900), k11=(.065, .520), k12=(.085, .610),
                      k13=(.085, .900)),
    "standing_back": BACK,
    "standing_side": SIDE,
    "walking_away": [None if i == 0 else q for i, q in enumerate(BACK[:9] + [(.070, .720), (.095, .950), (-.060, .500),
                                                                     (-.060, .730), (-.050, .930)] + BACK[14:])],
}

# OpenPose 18-point order: 0 nose, 1 neck, 2-4 right arm, 5-7 left arm, 8-10 right leg, 11-13 left leg,
# 14/15 right/left eye, 16/17 right/left ear. Mirroring swaps the sides so limb colors stay correct.
_MIRROR = [0, 1, 5, 6, 7, 2, 3, 4, 11, 12, 13, 8, 9, 10, 15, 14, 17, 16]


def mirror(pts):
    """The same pose facing the other way (left/right keypoints swapped, x negated)."""
    return [None if pts[j] is None else (-pts[j][0], pts[j][1]) for j in _MIRROR]


# turned poses face image-LEFT as drawn; *_right versions face image-right (for two people facing each other)
for _n in ("standing_three_quarter", "standing_side", "hands_in_pockets", "arms_crossed", "walking"):
    POSES[f"{_n}_right"] = mirror(POSES[_n])

# ---- two-person poses: (A, B, gap). A stands on the left facing right, B on the right facing left; gap = distance
# between their centers in figure heights. Each half is written alone to input/comic_poses/pair/<name>_a|b.png.
def _arm(base, **over):
    p = list(base)
    for k, v in over.items():
        p[int(k[1:])] = v
    return p

_TQ = THREE_QUARTER                                   # faces image-left
PAIRS = {
    "talking":          (mirror(_TQ), _TQ, 0.30),
    "hand_on_shoulder": (mirror(_TQ), _arm(_TQ, k3=(-.120, .250), k4=(-.170, .190)), 0.24),
    "handing_item":     (mirror(_arm(_TQ, k3=(-.120, .290), k4=(-.175, .300))), _arm(_TQ, k3=(-.120, .290), k4=(-.175, .300)), 0.36),
    "walking_together": (POSES["walking"], POSES["walking"], 0.32),
}


def write_pairs(folder, W=896, H=1152):
    import os
    os.makedirs(folder, exist_ok=True)
    for name, (a, b, gap) in PAIRS.items():
        for tag, fig in (("a", a), ("b", b)):
            img = sheet([fig], W, H, fig_h=0.86, top=0.06)
            cv2.imwrite(os.path.join(folder, f"{name}_{tag}.png"), cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
    return sorted(PAIRS)


LAYOUTS = {
    "turnaround3": [FRONT, SIDE, BACK],           # front / side / back
    "front": [FRONT],
}


def draw(canvas, pts):
    H, W, _ = canvas.shape
    for (a, b), col in zip(LIMBS, COLORS):
        p1, p2 = pts[a - 1], pts[b - 1]
        if p1 is None or p2 is None:
            continue
        X = np.array([p1[1], p2[1]]) * H
        Y = np.array([p1[0], p2[0]]) * W
        length = ((X[0] - X[1]) ** 2 + (Y[0] - Y[1]) ** 2) ** 0.5
        angle = math.degrees(math.atan2(X[0] - X[1], Y[0] - Y[1]))
        poly = cv2.ellipse2Poly((int(np.mean(Y)), int(np.mean(X))), (int(length / 2), 4), int(angle), 0, 360, 1)
        cv2.fillConvexPoly(canvas, poly, [int(c * 0.6) for c in col])
    for p, col in zip(pts, COLORS):
        if p is not None:
            cv2.circle(canvas, (int(p[0] * W), int(p[1] * H)), 4, col, thickness=-1)
    return canvas


def sheet(figures, W=1536, H=1024, fig_h=0.88, top=0.06):
    canvas = np.zeros((H, W, 3), dtype=np.uint8)
    n = len(figures)
    fh = fig_h * H
    for i, fig in enumerate(figures):
        cx = (i + 0.5) * W / n
        pts = [None if p is None else ((cx + p[0] * fh) / W, (top * H + p[1] * fh) / H) for p in fig]
        draw(canvas, pts)
    return canvas


def write_library(folder, W=896, H=1152):
    """One PNG per pose in POSES (portrait canvas), e.g. input/comic_poses/single/walking.png."""
    import os
    os.makedirs(folder, exist_ok=True)
    for name, fig in POSES.items():
        img = sheet([fig], W, H, fig_h=0.86, top=0.06)
        cv2.imwrite(os.path.join(folder, f"{name}.png"), cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
    return sorted(POSES)


if __name__ == "__main__":
    if sys.argv[1] == "--library":
        print(write_library(sys.argv[2] if len(sys.argv) > 2 else "input/comic_poses/single"))
        print(write_pairs("input/comic_poses/pair"))
        sys.exit()
    out = sys.argv[1]
    layout = sys.argv[2] if len(sys.argv) > 2 else "turnaround3"
    W = int(sys.argv[3]) if len(sys.argv) > 3 else 1536
    H = int(sys.argv[4]) if len(sys.argv) > 4 else 1024
    img = sheet(LAYOUTS[layout], W, H)
    cv2.imwrite(out, cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
    print("wrote", out, img.shape)
