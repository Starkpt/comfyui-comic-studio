"""Empty panels (BACKLOG 37): a panel without a bank location gets a small location of its own,
bank/locations/<project>_ep_<panel>/ (source: empty_panel), so everything that works on a location works on it:
floor, scale, horizon and camera, depth, walls, objects, occlusion, prompt areas, Make Panel.

Plain: a one-color picture at the panel's size, a level camera (1.6 m, horizon at the middle) and a hand-set floor
below the horizon. With a background (rendered from a prompt, recipes.panel_background): the picture becomes the plate,
the horizon comes from its vanishing point and the floor, depth, walls and objects are found like on any location.
The id starts with the project id, so zz_* test projects stay git-ignored like their locations."""
import os
import re
import shutil

import yaml
from PIL import Image

import floor as F

VIEW, LIGHTING = "main", "plain"
DEFAULT_COLOR = "#e8e4dc"


def loc_id(project, panel):
    return re.sub(r"[^a-z0-9_]+", "_", f"{project}_ep_{panel}".lower()).strip("_")[:80]


def clamp_size(size):
    return [max(256, min(2048, int(float(v)) // 8 * 8)) for v in size[:2]]


def is_empty_panel(bank_root, lid):
    p = os.path.join(bank_root, "locations", lid, "location.yaml")
    if not os.path.isfile(p):
        return False
    return (yaml.safe_load(open(p, encoding="utf-8")) or {}).get("source") == "empty_panel"


def info(bank_root, lid):
    return yaml.safe_load(open(os.path.join(bank_root, "locations", lid, "location.yaml"), encoding="utf-8")) or {}


def _spots(H, hy, cam_h, fov, ref):
    """Scale spots (feet + guide height) a level pinhole camera gives, like a kept camera angle (studio_api views)."""
    mm = {"height": H, "horizon_y": hy, "reference_height_m": ref, "camera": {"height_m": cam_h, "fov_deg": fov},
          "a": 0.0, "c": 0.0}
    spots = {}
    for name, fx, fy in (("near", 0.5, 0.97), ("center", 0.5, 0.92), ("left", 0.33, 0.92), ("right", 0.67, 0.92),
                         ("far", 0.5, 0.80)):
        bp = F.body_px(mm, fy * H)
        if bp > H * 0.03:
            spots[name] = {"feet": [fx, fy], "height": round(bp / (H * 1.12), 4)}
    if len({s["feet"][1] for s in spots.values()}) < 2:          # horizon very low: keep a usable line anyway
        spots = {"near": {"feet": [0.5, 0.97], "height": 0.3}, "far": {"feet": [0.5, 0.8], "height": 0.2}}
    return spots


def write(bank_root, lid, *, name, size, color=None, owner=None, picture=None, background=None, horizon=None,
          camera_h=None, fov=None, ref_height=1.70):
    """(Re)write an empty panel's location. picture = path of a rendered background (else a plain plate in color).
    horizon = fraction of the height (None: from the picture's vanishing point, else the middle)."""
    ldir = os.path.join(bank_root, "locations", lid)
    if os.path.isdir(ldir) and not is_empty_panel(bank_root, lid):
        raise ValueError(f"{lid} is a normal location, not an empty panel's")
    old = info(bank_root, lid) if os.path.isdir(ldir) else {}
    W, H = clamp_size(size)
    color = color or old.get("color") or DEFAULT_COLOR
    os.makedirs(os.path.join(ldir, "refs"), exist_ok=True)
    plate = os.path.join(ldir, "refs", f"{VIEW}_{LIGHTING}.png")
    if picture:
        im = Image.open(picture).convert("RGB")
        if im.size != (W, H):
            im = im.resize((W, H), Image.LANCZOS)
        im.save(plate)
    else:
        Image.new("RGB", (W, H), color).save(plate)
    for p in (os.path.join(ldir, "depth", f"{VIEW}.png"), os.path.join(ldir, "objects", f"{VIEW}.png")):
        if os.path.isfile(p):
            os.remove(p)                                   # a new picture: depth and objects are found again
    cam_old = F.get_camera(ldir, VIEW) or {}
    cam_h = float(camera_h or cam_old.get("height_m") or 1.6)
    fov = float(fov or cam_old.get("fov_deg") or 50)
    if horizon is None and picture:
        hz, conf = F.vp_horizon(plate)
        horizon = hz if hz is not None and conf >= 0.2 else None
    if horizon is None:
        horizon = F.get_horizon(ldir, VIEW) if os.path.isfile(os.path.join(ldir, "floor.json")) else None
    hy = float(horizon if horizon is not None else 0.5)
    L = {
        "id": lid, "name": name, "source": "empty_panel", "owner": owner or old.get("owner"),
        "size": [W, H], "color": color, "background": background,
        "tags": (background or {}).get("prompt", ""), "natural": "",
        "negative": "people, crowd, 1girl, 1boy, text, watermark", "plate_tags": "no humans, scenery",
        "lighting": {"default": LIGHTING, LIGHTING: {"tags": "", "natural": ""}},
        "views": {"default": VIEW, VIEW: {"tags": "", "natural": "", "horizon": round(hy, 4),
                                          "spots": _spots(H, hy * H, cam_h, fov, ref_height)}},
    }
    with open(os.path.join(ldir, "location.yaml"), "w", encoding="utf-8") as f:
        f.write("# An empty panel's own location (Comic Studio, Panel mode > + Empty). Rewritten by the app.\n")
        yaml.safe_dump(L, f, sort_keys=False, allow_unicode=True)
    data = {"_camera": {VIEW: {"height_m": round(cam_h, 3), "fov_deg": round(fov, 1)}}, "_horizon": {VIEW: round(hy, 4)}}
    if not picture:                                        # plain: the floor is everything below the horizon
        y = min(0.98, max(0.0, hy) + 0.01)
        data[VIEW] = [[0.0, round(y, 4)], [1.0, round(y, 4)], [1.0, 1.0], [0.0, 1.0]]
    F._save(ldir, data)
    return {"id": lid, "view": VIEW, "lighting": LIGHTING, "size": [W, H]}


def copy(bank_root, src, lid, owner=None, name=None):
    """A duplicated empty panel gets its own copy of the location (editing one never changes the other)."""
    if not is_empty_panel(bank_root, src):
        raise ValueError("not an empty panel's location")
    dst = os.path.join(bank_root, "locations", lid)
    if os.path.isdir(dst):
        raise ValueError(f"{lid} exists already")
    shutil.copytree(os.path.join(bank_root, "locations", src), dst)
    p = os.path.join(dst, "location.yaml")
    L = yaml.safe_load(open(p, encoding="utf-8")) or {}
    L.update({"id": lid, "owner": owner, "name": name or L.get("name")})
    with open(p, "w", encoding="utf-8") as f:
        f.write("# An empty panel's own location (Comic Studio, Panel mode > + Empty). Rewritten by the app.\n")
        yaml.safe_dump(L, f, sort_keys=False, allow_unicode=True)
    return {"id": lid, "view": VIEW, "lighting": LIGHTING, "size": L.get("size")}


def remove(bank_root, lid):
    """Delete an empty panel's location (only those)."""
    if is_empty_panel(bank_root, lid):
        shutil.rmtree(os.path.join(bank_root, "locations", lid), ignore_errors=True)
        return True
    return False
