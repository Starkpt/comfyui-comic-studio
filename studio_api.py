"""Comic Studio: app routes served by ComfyUI (http://127.0.0.1:8188/comic). See user/comic_bank/_docs/comic_studio_design.md."""
import os

import numpy as np
from aiohttp import web
from PIL import Image
from server import PromptServer

from . import nodes as _n

STUDIO_DIR = os.path.join(os.path.dirname(__file__), "studio")
PIPELINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pipeline")   # render recipes, prompts, floor, camera...
R = PromptServer.instance.routes


def _scale_model(b, lid, view):
    """Scale of a location view (horizon, camera, a/c line): see nodes/ComfyUI-ComicBank/pipeline/floor.py scale_model."""
    return _floor().scale_model(b, lid, view, _n.BANK_ROOT)


# the app's own files: the browser must check for a newer copy each time (after an update it used a cached page
# without the new Documentation menu); unchanged files still come back as a quick 304
NO_CACHE = {"Cache-Control": "no-cache"}


@R.get("/comic")
async def studio_index(request):
    return web.FileResponse(os.path.join(STUDIO_DIR, "index.html"), headers=NO_CACHE)


# every mode has its own address (studio/nav.js reads the path and switches the mode); same page for all of them
for _mode_path in ("/comic/panel", "/comic/page", "/comic/keyframes", "/comic/assets", "/comic/assets/library",
                   "/comic/assets/create"):
    R.get(_mode_path)(studio_index)


@R.get("/comic/docs")
async def studio_docs(request):
    """The user manual as a page (studio/docs.html renders the pack's docs/USER_MANUAL.md in the browser)."""
    return web.FileResponse(os.path.join(STUDIO_DIR, "docs.html"), headers=NO_CACHE)


@R.get("/comic/api/manual")
async def studio_manual(request):
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "docs", "USER_MANUAL.md")   # ships with the pack
    if not os.path.isfile(p):
        return web.Response(status=404, text="docs/USER_MANUAL.md not found")
    return web.Response(text=open(p, encoding="utf-8").read(), content_type="text/markdown", charset="utf-8",
                        headers={"Cache-Control": "no-cache"})


@R.get("/comic/static/{name}")
async def studio_static(request):
    name = os.path.basename(request.match_info["name"])
    path = os.path.join(STUDIO_DIR, name)
    if not os.path.isfile(path):
        return web.Response(status=404)
    return web.FileResponse(path, headers=NO_CACHE)


@R.get("/comic/static/icons/{name}")
async def studio_icon(request):
    """App icons (studio/icons/*.svg), e.g. the Render button's stencil."""
    path = os.path.join(STUDIO_DIR, "icons", os.path.basename(request.match_info["name"]))
    if not os.path.isfile(path):
        return web.Response(status=404)
    return web.FileResponse(path, headers=NO_CACHE)


@R.get("/comic/api/bank")
async def studio_bank(request):
    b = _n._bank()
    chars = []
    for cid in b.character_ids():
        try:
            c = b.character(cid)
            o = b.options(cid)
            slots = {on: {k: (v[0] if isinstance(v, list) and v else v) for k, v in ((od or {}).get("colors") or {}).items()}
                     for on, od in (c.get("outfits") or {}).items()}       # color slots per outfit (Panel Colors field)
            chars.append({"id": cid, "name": c.get("name", cid), "height_m": (c.get("identity") or {}).get("height_m"),
                          "outfits": o["outfits"], "default_variant": o["default_variant"], "slots": slots})
        except Exception as e:
            chars.append({"id": cid, "error": str(e)})
    locs = []
    for lid in b.location_ids():
        L = b.location(lid)
        locs.append({"id": lid, "name": L.get("name", lid), "empty_panel": L.get("source") == "empty_panel",
                     "views": [k for k in (L.get("views") or {}) if k != "default"],
                     "lighting": [k for k in (L.get("lighting") or {}) if k != "default"],
                     "default_view": (L.get("views") or {}).get("default"),
                     "default_lighting": (L.get("lighting") or {}).get("default")})
    # locations made in the Assets tool: exported ones are flagged stale when the asset changed after the export;
    # ones with a picture but no export yet are listed too (Panel mode exports them when picked)
    try:
        lib = _lib()
        by_id = {l["id"]: l for l in locs}
        for a in lib.list_assets("location"):
            ay = os.path.join(lib._apath("location", a["id"]), "asset.yaml")
            if a["id"] in by_id:
                ly = os.path.join(lib.BANK, "locations", a["id"], "location.yaml")
                by_id[a["id"]]["asset"] = a["id"]
                by_id[a["id"]]["stale"] = os.path.exists(ay) and os.path.exists(ly) and os.path.getmtime(ay) > os.path.getmtime(ly) + 1
            elif a.get("preview"):
                locs.append({"id": a["id"], "name": a.get("name") or a["id"], "asset": a["id"], "asset_only": True,
                             "views": [], "lighting": [], "default_view": None, "default_lighting": None})
    except Exception as e:
        print("[comic studio] location assets:", e)
    poses = sorted(os.path.splitext(f)[0] for f in os.listdir(_n.POSE_DIR) if f.endswith(".png")) \
        if os.path.isdir(_n.POSE_DIR) else []
    frames = {}                                     # poses whose skeleton frame is not 896 x 1152 (headroom, wide)
    for pid in poses:
        try:
            sz = Image.open(os.path.join(_n.POSE_DIR, f"{pid}.png")).size
            if sz != (896, 1152):
                frames[pid] = list(sz)
        except Exception:
            pass
    return web.json_response({"characters": chars, "locations": locs, "poses": poses, "pose_frames": frames,
                              "aspect_presets": b.project.get("aspect_presets") or {}})


@R.get("/comic/api/location/{lid}")
async def studio_location(request):
    b = _n._bank()
    lid = request.match_info["lid"]
    view = request.rel_url.query.get("view") or None
    lighting = request.rel_url.query.get("lighting") or None
    try:
        a = b.assemble_location(lid, view, lighting)
        m = _scale_model(b, lid, a["view"])
    except Exception as e:
        return web.json_response({"error": str(e)}, status=404)
    try:                                                     # views made from a camera move: how, and which lightings exist
        Lx = b.location(lid)
        vv = (Lx.get("views") or {}).get(a["view"]) or {}
        m["made_from"] = vv.get("made_from")
        m["plates"] = [lt for lt in (Lx.get("lighting") or {}) if lt != "default" and
                       os.path.isfile(os.path.join(_n.BANK_ROOT, "locations", lid, "refs", f"{a['view']}_{lt}.png"))]
        m["lightings"] = [lt for lt in (Lx.get("lighting") or {}) if lt != "default"]
    except Exception:
        pass
    try:
        Ly = b.location(lid)
        if Ly.get("source") == "empty_panel":
            m["empty_panel"] = {"size": Ly.get("size"), "color": Ly.get("color"), "background": Ly.get("background")}
        m["plate_v"] = int(os.path.getmtime(a["plate"])) if a["plate"] else 0
    except Exception:
        pass
    m.update({"lighting": a["lighting"], "has_plate": bool(a["plate"]),
              "plate_url": f"/comic/api/plate/{lid}/{a['view']}/{a['lighting']}"})
    try:
        hz = ((b.location(lid).get("views") or {}).get(a["view"]) or {}).get("horizon")    # set by creator exports
        f = _floor().get_floor(os.path.join(_n.BANK_ROOT, "locations", lid), a["view"], a["plate"], hz)
        m["floor"] = [[x * m["width"], y * m["height"]] for x, y in (f["points"] or [])] or None
        m["floor_auto"] = f["auto"]
        m["has_depth"] = bool(_floor().depth_file(os.path.join(_n.BANK_ROOT, "locations", lid), a["view"]))
        m["focal"] = [[x * m["width"], y * m["height"]] for x, y in _floor().get_focal(
            os.path.join(_n.BANK_ROOT, "locations", lid), a["view"])]
    except Exception as e:                                   # the floor is optional: never break the location
        m["floor"], m["floor_auto"], m["floor_error"] = None, True, str(e)
    return web.json_response(m)


@R.put("/comic/api/location/{lid}/horizon")
async def studio_location_horizon(request):
    """{view, y (plate px) | null}: hand-set horizon of a view, null = back to the one fitted from the scale spots."""
    lid = request.match_info["lid"]
    d = await request.json()
    try:
        b = _n._bank()
        a = b.assemble_location(lid, d.get("view"), None)
        H = Image.open(a["plate"]).size[1] if a["plate"] else 1152
        y = d.get("y")
        _floor().set_horizon(os.path.join(_n.BANK_ROOT, "locations", lid), a["view"],
                             None if y is None else max(-3.0, min(3.0, float(y) / H)))   # off-picture for tilted cameras
        return web.json_response({"ok": True})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


@R.put("/comic/api/location/{lid}/camera")
async def studio_location_camera(request):
    """{view, height_m, fov_deg} | {view, height_m: null}: camera height of a view; null = auto (eye level)."""
    lid = request.match_info["lid"]
    d = await request.json()
    try:
        b = _n._bank()
        a = b.assemble_location(lid, d.get("view"), None)
        h = d.get("height_m")
        _floor().set_camera(os.path.join(_n.BANK_ROOT, "locations", lid), a["view"], None if h in (None, "") else
                            {"height_m": max(0.05, min(500.0, float(h))), "fov_deg": max(10.0, min(120.0, float(d.get("fov_deg") or 50)))})
        return web.json_response({"ok": True})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


def _floor():
    import importlib, sys
    tools = PIPELINE
    if tools not in sys.path:
        sys.path.insert(0, tools)
    import floor
    return importlib.reload(floor)


@R.put("/comic/api/location/{lid}/floor")
async def studio_floor(request):
    """Save the walkable floor polygon of a view (plate px); points = null goes back to auto-detect."""
    b = _n._bank()
    lid = request.match_info["lid"]
    d = await request.json()
    try:
        a = b.assemble_location(lid, d.get("view"), d.get("lighting"))
        W, H = Image.open(a["plate"]).size
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)
    pts = d.get("points")
    _floor().set_floor(os.path.join(_n.BANK_ROOT, "locations", lid), a["view"],
                       [[x / W, y / H] for x, y in pts] if pts and len(pts) >= 3 else None)
    return web.json_response({"ok": True})


@R.put("/comic/api/location/{lid}/depth")
async def studio_location_depth(request):
    """{view, subfolder, filename}: keep a rendered depth map (output/comic_studio/depth/...) as the view's depth
    (bank/locations/<id>/depth/<view>.png) and re-detect the automatic floor with it."""
    import shutil, folder_paths
    lid = request.match_info["lid"]
    d = await request.json()
    try:
        b = _n._bank()
        a = b.assemble_location(lid, d.get("view"), None)
        sub = os.path.normpath(str(d.get("subfolder", "")).replace("/", os.sep))
        if sub.split(os.sep)[0] != "comic_studio" or ".." in sub.split(os.sep):
            raise ValueError("depth must come from output/comic_studio")
        src = os.path.join(folder_paths.get_output_directory(), sub, os.path.basename(d["filename"]))
        ldir = os.path.join(_n.BANK_ROOT, "locations", lid)
        os.makedirs(os.path.join(ldir, "depth"), exist_ok=True)
        shutil.copyfile(src, os.path.join(ldir, "depth", f"{a['view']}.png"))
        F = _floor()
        p = os.path.join(ldir, "floor.json")
        if os.path.exists(p):                                 # drop the cached auto floor (a hand-edited one stays)
            import json as _j
            data = _j.load(open(p, encoding="utf-8"))
            (data.get("_auto") or {}).pop(a["view"], None)
            F._save(ldir, data)
        return web.json_response({"ok": True})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


def _reframe_pose(src, dst, frame):
    """auto: keep the extracted frame. wide / tall / square: move the skeleton (same scale) into a canvas of that shape,
    centered, grown when the skeleton does not fit (multiples of 64)."""
    im = Image.open(src).convert("RGB")
    if frame not in ("wide", "tall", "square"):
        im.save(dst); return
    a = np.array(im.convert("L")); ys, xs = np.nonzero(a > 20)
    if not len(ys):
        im.save(dst); return
    fig = im.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    W, H = {"wide": (1344, 768), "tall": (768, 1344), "square": (1024, 1024)}[frame]
    m = 60
    while fig.width + 2 * m > W or fig.height + 2 * m > H:         # keep the shape, grow until it fits
        W, H = int(W * 1.1 / 64 + 1) * 64, int(H * 1.1 / 64 + 1) * 64
    out = Image.new("RGB", (W, H), "black")
    out.paste(fig, ((W - fig.width) // 2, (H - fig.height) // 2))
    out.save(dst)


def _depth_inputs(lid, view, lighting):
    """Everything the depth-based tools need for a view: plate pixels, smoothed relative depth, the depth-plane floor
    and the camera (fov, horizon row, height). Raises ValueError with a user-facing reason."""
    import cv2
    F = _floor()
    b = _n._bank()
    a = b.assemble_location(lid, view, lighting)
    if not a["plate"]:
        raise ValueError("this view has no plate")
    ldir = os.path.join(_n.BANK_ROOT, "locations", lid)
    dp = F.depth_file(ldir, a["view"])
    if not dp:
        raise ValueError("no depth map for this view yet: Panel mode makes it when the floor is automatic "
                         "(plate > Floor > Auto-detect)")
    m = F.scale_model(b, lid, a["view"], _n.BANK_ROOT)
    if m.get("horizon_y") is None:
        raise ValueError("set the horizon of this view first")
    cam = m.get("camera") or {}
    hc = float(cam.get("height_m") or m.get("camera_auto_m") or 1.6)
    fov = float(cam.get("fov_deg") or 50)
    img = np.array(Image.open(a["plate"]).convert("RGB"))
    H, W = img.shape[:2]
    disp = cv2.resize(cv2.imread(dp, cv2.IMREAD_GRAYSCALE), (W, H), interpolation=cv2.INTER_LINEAR).astype(np.float32) / 255
    disp = cv2.bilateralFilter(disp, 7, 0.03, 3)              # 8-bit depth steps -> smooth surfaces, edges kept
    fm = F._plane_floor(disp, m["horizon_y"])
    if fm is None:
        raise ValueError("no floor found in the depth map")
    import zlib                                                 # depth file by content (git does not keep file times,
    with open(dp, "rb") as f:                                   # so shipped walls/objects caches still match)
        crc = zlib.crc32(f.read())
    sig = f"{crc:08x}|{m['horizon_y']:.1f}|{hc:.3f}|{fov:.1f}|{W}x{H}"
    return {"a": a, "img": img, "disp": disp, "fm": fm, "W": W, "H": H, "fov": fov, "hy": m["horizon_y"], "hc": hc,
            "ldir": ldir, "sig": sig}


def _walls_job(lid, view, lighting, redo=False):
    """Walls of a view (cached in floor.json with the inputs they were found with)."""
    import importlib
    import walls as WL
    WL = importlib.reload(WL)
    a = _n._bank().assemble_location(lid, view, lighting)
    ldir = os.path.join(_n.BANK_ROOT, "locations", lid)
    try:
        D = _depth_inputs(lid, view, lighting)
    except ValueError as e:
        return {"view": a["view"], "walls": [], "reason": str(e)}
    if redo:
        WL.forget(ldir, D["a"]["view"])
    ws = WL.cached(ldir, D["a"]["view"], D["sig"])
    if ws is None:
        ws = WL.detect(D["disp"], D["fm"], D["W"], D["H"], D["fov"], D["hy"], D["hc"])
        WL.store(ldir, D["a"]["view"], D["sig"], ws)
    hid = WL.hidden(ldir, D["a"]["view"])
    for w in ws:
        w["hidden"] = w["id"] in hid
    return {"view": D["a"]["view"], "walls": ws, "size": [D["W"], D["H"]]}


def _reproject_job(lid, d):
    """Blocking part of the camera-angle preview (numpy): depth -> metres -> new camera -> files in output/."""
    import time as _t, cv2, folder_paths
    import importlib
    import reproject as RP
    RP = importlib.reload(RP)                          # edits to nodes/ComfyUI-ComicBank/pipeline/reproject.py apply without a restart
    D = _depth_inputs(lid, d.get("view"), d.get("lighting"))
    a, img, disp, fm, W, H, fov, hc, m = D["a"], D["img"], D["disp"], D["fm"], D["W"], D["H"], D["fov"], D["hc"], {"horizon_y": D["hy"]}
    Z, cal = RP.metric_depth(disp, fm, W, H, fov, m["horizon_y"], hc)
    g = lambda k: float(d.get(k) or 0)
    out, hole, zb, hy2, hc2, band = RP.reproject(img, Z, fov, m["horizon_y"], hc, yaw=g("yaw"), dpitch=g("pitch"), fwd=g("fwd"),
                                                side=g("side"), up=g("up"))
    grown = cv2.dilate(hole.astype(np.uint8), np.ones((9, 9), np.uint8)) | band.astype(np.uint8)   # holes + edge band
    small = cv2.resize(out, (W // 4, H // 4), interpolation=cv2.INTER_AREA)      # holes: blurry guess as Qwen's input
    sm = cv2.resize(grown, (W // 4, H // 4), interpolation=cv2.INTER_NEAREST)
    fill = cv2.resize(cv2.inpaint(small, sm, 5, cv2.INPAINT_TELEA), (W, H), interpolation=cv2.INTER_CUBIC)
    blur = np.where(grown[..., None] > 0, fill, out)
    prev = out.copy(); prev[hole] = (255, 0, 255)
    sub = os.path.join("comic_studio", "views"); odir = os.path.join(folder_paths.get_output_directory(), sub)
    os.makedirs(odir, exist_ok=True)
    stem = f"{lid}_{a['view']}_{int(_t.time() * 1000)}"
    Image.fromarray(blur).save(os.path.join(odir, stem + "_warp.png"))
    Image.fromarray(grown * 255).save(os.path.join(odir, stem + "_mask.png"))
    Image.fromarray(prev).save(os.path.join(odir, stem + "_preview.png"))
    url = lambda f: f"/view?filename={f}&subfolder=comic_studio%2Fviews&type=output"
    return {"subfolder": "comic_studio/views", "warp": stem + "_warp.png", "mask": stem + "_mask.png",
            "preview_url": url(stem + "_preview.png"), "holes": round(float(hole.mean()), 4), "horizon_y": hy2,
            "camera_h": hc2, "fov": fov, "from_view": a["view"], "lighting": a["lighting"], "size": [W, H]}


@R.post("/comic/api/location/{lid}/reproject")
async def studio_location_reproject(request):
    """{view, lighting, yaw, pitch (deg), fwd, side, up (m)}: preview of a new camera angle from the depth map."""
    import asyncio
    lid = request.match_info["lid"]
    d = await request.json()
    try:
        r = await asyncio.get_running_loop().run_in_executor(None, _reproject_job, lid, d)
        return web.json_response(r)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


@R.get("/comic/api/location/{lid}/walls")
async def studio_location_walls(request):
    """?view=&lighting=&redo=1: the view's walls from its depth map (cached): [{id, side, poly, base, stand, plane,
    height_m, coverage, hidden}] in plate fractions, or walls [] + reason."""
    import asyncio
    lid, q = request.match_info["lid"], request.query
    try:
        r = await asyncio.get_running_loop().run_in_executor(None, _walls_job, lid, q.get("view"), q.get("lighting"),
                                                             q.get("redo") == "1")
        return web.json_response(r)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


@R.put("/comic/api/location/{lid}/walls")
async def studio_location_walls_hide(request):
    """{view, hidden: [wall ids]}: walls the user switched off (wrongly detected)."""
    import walls as WL
    lid = request.match_info["lid"]
    d = await request.json()
    WL.set_hidden(os.path.join(_n.BANK_ROOT, "locations", lid), d["view"], d.get("hidden") or [])
    return web.json_response({"ok": True})


def _objects_job(lid, view, lighting, redo=False, find=True):
    """Objects of a view (OneFormer + depth; cached in floor.json + objects/<view>.png). find=False: cache only."""
    import importlib
    import objects as OB
    OB = importlib.reload(OB)
    a = _n._bank().assemble_location(lid, view, lighting)
    ldir = os.path.join(_n.BANK_ROOT, "locations", lid)
    try:
        D = _depth_inputs(lid, view, lighting)
    except ValueError as e:
        return {"view": a["view"], "objects": [], "reason": str(e)}
    v = D["a"]["view"]
    sig = D["sig"]
    if redo:
        OB.forget(ldir, v)
    e = OB.cached(ldir, v, sig)
    if e is None and find:
        if not OB.model_dir():
            return {"view": v, "objects": [], "reason": "needs the object model (OneFormer): Documentation > Setup check"}
        from server import PromptServer
        if PromptServer.instance.prompt_queue.get_tasks_remaining():
            return {"view": v, "objects": [], "busy": True, "reason": "a render is running: try again when it is done"}
        import comfy.model_management as mm
        mm.unload_all_models()
        mm.soft_empty_cache()
        objs, rgba, fz = OB.detect(D["img"], D["disp"], D["fm"], D["W"], D["H"], D["fov"], D["hy"], D["hc"])
        OB.store(ldir, v, sig, objs, rgba, fz)
        e = OB.cached(ldir, v, sig)
    if e is None:
        return {"view": v, "objects": [], "reason": "not looked for yet"}
    hid = set(OB.hidden(ldir, v))
    objs = [dict(o, hidden=o["id"] in hid) for o in e["objects"]]
    return {"view": v, "objects": objs, "floor_z": e["floor_z"], "margin_cm": int(OB.MARGIN_M * 100),
            "map_url": f"/comic/api/location/{lid}/objects_map?view={v}&t={int(os.path.getmtime(OB.map_path(ldir, v)))}",
            "size": [D["W"], D["H"]]}


@R.get("/comic/api/location/{lid}/objects")
async def studio_location_objects(request):
    """?view=&lighting=&redo=1&find=0: the view's objects (OneFormer ADE20K labels + depth): [{id, n, label, box, poly,
    base, dist_m, area, hidden}] in plate fractions, floor_z (cm per row), map_url (per-pixel distance + object number)."""
    import asyncio
    lid, q = request.match_info["lid"], request.query
    try:
        r = await asyncio.get_running_loop().run_in_executor(None, _objects_job, lid, q.get("view"), q.get("lighting"),
                                                             q.get("redo") == "1", q.get("find") != "0")
        return web.json_response(r)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


def _area_objects_job(d):
    """Prompt areas: the things the "add" areas painted become objects of the panel's copy (pipeline/objects.py
    area_objects); writes <last step>_objects.png + .json next to the last painted picture."""
    import importlib, json as _j
    import numpy as _np
    import folder_paths
    import objects as OB
    OB = importlib.reload(OB)
    RC = _recipes()
    b = _n._bank()
    lid = d["location"]
    a = b.assemble_location(lid, d.get("view"), d.get("lighting"))
    ldir = os.path.join(_n.BANK_ROOT, "locations", lid)
    out = folder_paths.get_output_directory()

    def path(im):
        sub = os.path.normpath(str(im["subfolder"]).replace("/", os.sep))
        if sub.split(os.sep)[:2] != ["comic_studio", "areas"]:
            raise ValueError("area pictures must come from output/comic_studio/areas")
        return os.path.join(out, sub, os.path.basename(im["filename"]))
    steps = d.get("steps") or []
    if not steps:
        raise ValueError("no painted areas")
    W, H = Image.open(path(steps[-1]["after"])).size
    e = OB.cached(ldir, a["view"])
    if e:
        fz, base_objs, base_map = e["floor_z"], e["objects"], OB.map_path(ldir, a["view"])
    else:                                                    # no objects found on the location: the floor from the camera
        F = _floor()
        m = F.scale_model(b, lid, a["view"], _n.BANK_ROOT)
        if m.get("horizon_y") is None:
            raise ValueError("set the horizon of this view first")
        cam = m.get("camera") or {}
        fz = [None if z is None else int(round(z * 100)) for z in OB.floor_z(
            W, H, float(cam.get("fov_deg") or 50), m["horizon_y"], float(cam.get("height_m") or m.get("camera_auto_m") or 1.6))]
        base_objs, base_map = [], None
    todo = []
    for s in steps:
        if s.get("mode") != "add":
            continue
        mk = RC.area_mask(W, H, points=s.get("points"), mask=s.get("mask"))
        todo.append({"before": path(s["before"]) if s.get("before") else a["plate"], "after": path(s["after"]),
                     "mask": (_np.array(mk) > 127).astype(_np.uint8), "prompt": s.get("prompt", "")})
    start = max([o["n"] for o in base_objs] or [0])
    objs, rgba = OB.area_objects(base_map, fz, todo, W, H, start)
    last = path(steps[-1]["after"])
    stem = os.path.splitext(last)[0] + "_objects"
    Image.fromarray(rgba, "RGBA").save(stem + ".png")
    with open(stem + ".json", "w", encoding="utf-8") as f:
        _j.dump({"floor_z": fz, "objects": objs}, f)
    sub = os.path.relpath(os.path.dirname(last), out).replace(os.sep, "/")
    return {"objects": objs, "floor_z": fz, "margin_cm": int(OB.MARGIN_M * 100),
            "map": {"subfolder": sub, "filename": os.path.basename(stem + ".png"), "type": "output"}}


@R.post("/comic/api/area_objects")
async def studio_area_objects(request):
    """{location, view, lighting, steps: [{before, after ({subfolder, filename} in output/comic_studio/areas; before
    null = the plate), points | mask, mode, prompt}]} -> {objects (the added ones), floor_z, map}."""
    import asyncio
    d = await request.json()
    try:
        r = await asyncio.get_running_loop().run_in_executor(None, _area_objects_job, d)
        return web.json_response(r)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


@R.get("/comic/api/location/{lid}/objects_map")
async def studio_location_objects_map(request):
    import objects as OB
    lid = request.match_info["lid"]
    view = os.path.basename(request.query.get("view", ""))
    if "/" in lid or "\\" in lid or ".." in lid:
        return web.Response(status=400)
    p = OB.map_path(os.path.join(_n.BANK_ROOT, "locations", lid), view)
    if not os.path.exists(p):
        return web.Response(status=404)
    return web.FileResponse(p, headers={"Cache-Control": "no-store"})


@R.put("/comic/api/location/{lid}/objects")
async def studio_location_objects_hide(request):
    """{view, hidden: [object ids]}: objects the user switched off (they no longer hide anyone)."""
    import objects as OB
    lid = request.match_info["lid"]
    d = await request.json()
    OB.set_hidden(os.path.join(_n.BANK_ROOT, "locations", lid), d["view"], d.get("hidden") or [])
    return web.json_response({"ok": True})


@R.post("/comic/api/location/{lid}/view_lighting")
async def studio_location_view_lighting(request):
    """{view, lighting}: preview of another lighting for a view made from a camera move: the source view's plate in
    that lighting, re-projected with the same move (fill it with view_fill + ref_view/ref_lighting = the view's
    existing plate, then PUT /view_plate)."""
    import asyncio
    lid = request.match_info["lid"]
    d = await request.json()
    try:
        L = _n._bank().location(lid)
        vv = (L.get("views") or {}).get(d.get("view")) or {}
        mf = vv.get("made_from") or {}
        if not mf.get("view"):
            raise ValueError("this view was not made from a camera move")
        job = {"view": mf["view"], "lighting": d.get("lighting"), **{k: mf.get(k) for k in ("yaw", "pitch", "fwd", "side", "up")}}
        r = await asyncio.get_running_loop().run_in_executor(None, _reproject_job, lid, job)
        return web.json_response(r)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


def _ep():
    """pipeline/empty_panel.py (BACKLOG 37), reloaded each call with floor.py."""
    import importlib, sys
    if PIPELINE not in sys.path:
        sys.path.insert(0, PIPELINE)
    _floor()
    import empty_panel
    return importlib.reload(empty_panel)


@R.post("/comic/api/empty_location")
async def studio_empty_location(request):
    """{project, panel, name, size: [w, h], color}: make an empty panel's own location (plain picture)."""
    d = await request.json()
    try:
        EP = _ep()
        lid = EP.loc_id(str(d["project"]), str(d["panel"]))
        if d.get("copy_from"):                                   # duplicated panel: its own copy of the location
            r = EP.copy(_n.BANK_ROOT, str(d["copy_from"]), lid, owner={"project": d["project"], "panel": d["panel"]},
                        name=str(d.get("name") or "Empty panel"))
            return web.json_response(r)
        r = EP.write(_n.BANK_ROOT, lid, name=str(d.get("name") or "Empty panel"), size=d.get("size") or [896, 1152],
                     color=d.get("color"), owner={"project": d["project"], "panel": d["panel"]},
                     ref_height=float(_n._bank().project.get("reference_height_m") or 1.70))
        return web.json_response(r)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


@R.put("/comic/api/empty_location/{lid}")
async def studio_empty_location_edit(request):
    """{size, color, name}: new size or color = a plain picture again (the horizon and camera stay)."""
    lid = request.match_info["lid"]
    d = await request.json()
    try:
        EP = _ep()
        if not EP.is_empty_panel(_n.BANK_ROOT, lid):
            raise ValueError("not an empty panel's location")
        old = EP.info(_n.BANK_ROOT, lid)
        r = EP.write(_n.BANK_ROOT, lid, name=str(d.get("name") or old.get("name") or "Empty panel"),
                     size=d.get("size") or old.get("size") or [896, 1152], color=d.get("color"),
                     ref_height=float(_n._bank().project.get("reference_height_m") or 1.70))
        return web.json_response(r)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


@R.post("/comic/api/empty_location/{lid}/background")
async def studio_empty_location_bg(request):
    """{subfolder, filename, prompt, seed}: a rendered background (output/comic_studio/views) becomes the picture."""
    import folder_paths
    lid = request.match_info["lid"]
    d = await request.json()
    try:
        EP = _ep()
        if not EP.is_empty_panel(_n.BANK_ROOT, lid):
            raise ValueError("not an empty panel's location")
        sub = os.path.normpath(str(d.get("subfolder", "")).replace("/", os.sep))
        if sub.split(os.sep)[:2] != ["comic_studio", "views"]:
            raise ValueError("the picture must come from output/comic_studio/views")
        src = os.path.join(folder_paths.get_output_directory(), sub, os.path.basename(d["filename"]))
        old = EP.info(_n.BANK_ROOT, lid)
        r = EP.write(_n.BANK_ROOT, lid, name=old.get("name") or "Empty panel", size=old.get("size") or [896, 1152],
                     picture=src, background={"prompt": str(d.get("prompt") or ""), "seed": int(d.get("seed") or 1)},
                     ref_height=float(_n._bank().project.get("reference_height_m") or 1.70))
        return web.json_response(r)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


@R.put("/comic/api/location/{lid}/view_plate")
async def studio_location_view_plate(request):
    """{view, lighting, subfolder, filename}: keep a filled picture as that view's plate for that lighting."""
    import shutil, folder_paths
    lid = request.match_info["lid"]
    d = await request.json()
    try:
        L = _n._bank().location(lid)
        if d.get("view") not in (L.get("views") or {}) or d.get("lighting") not in (L.get("lighting") or {}):
            raise ValueError("unknown view or lighting")
        sub = os.path.normpath(str(d.get("subfolder", "")).replace("/", os.sep))
        if sub.split(os.sep)[:2] != ["comic_studio", "views"]:
            raise ValueError("the picture must come from output/comic_studio/views")
        src = os.path.join(folder_paths.get_output_directory(), sub, os.path.basename(d["filename"]))
        shutil.copyfile(src, os.path.join(_n.BANK_ROOT, "locations", lid, "refs", f"{d['view']}_{d['lighting']}.png"))
        return web.json_response({"ok": True})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


@R.post("/comic/api/location/{lid}/views")
async def studio_location_view_save(request):
    """{name, lighting, from_view, subfolder, filename, horizon_y, camera_h, fov, move}: keep a filled camera angle as
    a new view (refs/<name>_<lighting>.png, views.yaml with scale spots from the camera, camera + horizon in floor.json)."""
    import shutil, yaml, folder_paths
    lid = request.match_info["lid"]
    d = await request.json()
    try:
        b = _n._bank()
        L = b.location(lid)
        ldir = os.path.join(_n.BANK_ROOT, "locations", lid)
        name = _re.sub(r"[^a-z0-9]+", "_", str(d.get("name") or "").lower()).strip("_")[:32] or "angle"
        base, i = name, 2
        while name in (L.get("views") or {}):
            name = f"{base}_{i}"; i += 1
        lighting = d.get("lighting") or (L.get("lighting") or {}).get("default")
        sub = os.path.normpath(str(d.get("subfolder", "")).replace("/", os.sep))
        if sub.split(os.sep)[:2] != ["comic_studio", "views"]:
            raise ValueError("the picture must come from output/comic_studio/views")
        src = os.path.join(folder_paths.get_output_directory(), sub, os.path.basename(d["filename"]))
        W, H = Image.open(src).size
        shutil.copyfile(src, os.path.join(ldir, "refs", f"{name}_{lighting}.png"))
        F = _floor()
        if d.get("horizon_y") is None:                         # a picture: horizon from its vanishing point, eye level
            hz, conf = F.vp_horizon(src)
            d["horizon_y"] = (hz if hz is not None and conf >= 0.2 else 0.5) * H
            d["camera_h"] = d.get("camera_h") or 1.6
        hy, hc, fov = float(d["horizon_y"]), float(d["camera_h"]), float(d.get("fov") or 50)
        mm = {"height": H, "horizon_y": hy, "reference_height_m": float(b.project.get("reference_height_m") or 1.70),
              "camera": {"height_m": hc, "fov_deg": fov}, "a": 0.0, "c": 0.0}
        spots = {}
        for sname, fx, fy in (("near", 0.5, 0.97), ("center", 0.5, 0.92), ("left", 0.33, 0.92), ("right", 0.67, 0.92), ("far", 0.5, 0.80)):
            bp = F.body_px(mm, fy * H)
            if bp > H * 0.03:
                spots[sname] = {"feet": [fx, fy], "height": round(bp / (H * 1.12), 4)}
        vf = os.path.join(ldir, "views.yaml")
        X = (yaml.safe_load(open(vf, encoding="utf-8")) or {}) if os.path.exists(vf) else {}
        X[name] = {"tags": "", "natural": "", "spots": spots, "horizon": round(hy / H, 4), "size": [W, H],
                   "made_from": ({"picture": d["picture"]} if d.get("picture") else
                                 {"view": d.get("from_view"), **{k: float(v) for k, v in (d.get("move") or {}).items()}})}
        with open(vf, "w", encoding="utf-8") as f:
            f.write("# Camera angles made in Comic Studio (Panel mode > plate > New camera angle). Merged into location.yaml's views.\n")
            yaml.safe_dump(X, f, sort_keys=False, allow_unicode=True)
        F.set_camera(ldir, name, {"height_m": hc, "fov_deg": fov})
        F.set_horizon(ldir, name, max(-3.0, min(3.0, hy / H)))
        return web.json_response({"ok": True, "view": name, "lighting": lighting})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


SAMPLE_DIR = os.path.join(os.path.dirname(_n.POSE_DIR), "samples")      # assets/comic_poses/samples/<id>.jpg


def _pose_group(pid, tags):
    t = f"{pid} {tags}".lower()
    if pid.startswith("my_"):
        return "yours"
    if any(w in t for w in ("lying", "sleeping", "on back", "on stomach")):
        return "lying"
    if any(w in t for w in ("sitting", "kneeling", "squatting", "seiza")):
        return "sitting"
    if any(w in t for w in ("walking", "running", "waving", "jumping", "kick", "punch", "fighting", "dancing", "reaching")):
        return "action"
    return "standing"


def _pose_tags():
    import yaml
    f = os.path.join(_n.BANK_ROOT, "poses", "single.yaml")
    return (yaml.safe_load(open(f, encoding="utf-8")) or {}) if os.path.exists(f) else {}


def _pose_tags_save(pid, tags=None, rename=None, delete=False):
    """single.yaml keeps its comments: only the line of this pose is rewritten / removed / added."""
    import json as _j
    f = os.path.join(_n.BANK_ROOT, "poses", "single.yaml")
    lines = open(f, encoding="utf-8").read().split("\n") if os.path.exists(f) else []
    out, found = [], False
    for ln in lines:
        if _re.match(rf"^{_re.escape(pid)}\s*:", ln):
            found = True
            if delete:
                continue
            old = _pose_tags().get(pid, "")
            ln = f"{rename or pid}: {_j.dumps(old if tags is None else tags)}"
        out.append(ln)
    if not found and not delete:
        if "# your poses" not in "\n".join(out):
            out.append("# your poses (Panel mode > Pose from picture)")
        out.append(f"{rename or pid}: {_j.dumps(tags or '')}")
    if not any(_re.match(r"^my_\w*\s*:", x) for x in out):         # no own poses left: drop their heading too
        out = [x for x in out if x.strip() != "# your poses (Panel mode > Pose from picture)"]
    open(f, "w", encoding="utf-8", newline="\n").write("\n".join(x for x in out if x is not None).rstrip("\n") + "\n")


@R.get("/comic/api/pose_list")
async def studio_pose_list(request):
    """Pose gallery: [{id, tags, group, frame, sample, mine}] (mirrored *_right variants hidden)."""
    tags = _pose_tags()
    out = []
    for f in sorted(os.listdir(_n.POSE_DIR)) if os.path.isdir(_n.POSE_DIR) else []:
        pid, ext = os.path.splitext(f)
        if ext != ".png" or (pid.endswith("_right") and os.path.exists(os.path.join(_n.POSE_DIR, pid[:-6] + ".png"))):
            continue
        sz = Image.open(os.path.join(_n.POSE_DIR, f)).size
        sp = os.path.join(SAMPLE_DIR, pid + ".jpg")
        out.append({"id": pid, "tags": tags.get(pid, ""), "group": _pose_group(pid, tags.get(pid, "")), "frame": list(sz),
                    "sample": int(os.path.getmtime(sp)) if os.path.exists(sp) else 0, "mine": pid.startswith("my_")})
    return web.json_response(out)


@R.get("/comic/api/pose_image/{pid}")
async def studio_pose_image(request):
    pid = os.path.basename(request.match_info["pid"])
    kind = request.rel_url.query.get("kind", "skeleton")
    p = os.path.join(SAMPLE_DIR, pid + ".jpg") if kind == "sample" else os.path.join(_n.POSE_DIR, pid + ".png")
    return web.FileResponse(p) if os.path.isfile(p) else web.Response(status=404)


@R.post("/comic/api/pose_sample/{pid}")
async def studio_pose_sample_save(request):
    """{subfolder, filename} of a pose_sample render -> assets/comic_poses/samples/<id>.jpg (small)."""
    import folder_paths
    pid = os.path.basename(request.match_info["pid"])
    d = await request.json()
    try:
        sub = os.path.normpath(str(d.get("subfolder", "")).replace("/", os.sep))
        if sub.split(os.sep)[0] != "comic_studio":
            raise ValueError("bad source")
        im = Image.open(os.path.join(folder_paths.get_output_directory(), sub, os.path.basename(d["filename"]))).convert("RGB")
        im.thumbnail((360, 480))
        os.makedirs(SAMPLE_DIR, exist_ok=True)
        im.save(os.path.join(SAMPLE_DIR, pid + ".jpg"), quality=86)
        return web.json_response({"ok": True})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


@R.put("/comic/api/poses/{pid}")
async def studio_pose_edit(request):
    """Your poses only (my_*): {name} rename, {tags}, {frame: wide|tall|square}, {mirror: true} (a mirrored copy)."""
    import shutil
    pid = os.path.basename(request.match_info["pid"])
    d = await request.json()
    try:
        if not pid.startswith("my_"):
            raise ValueError("only your own poses (my_*) can be changed")
        src = os.path.join(_n.POSE_DIR, pid + ".png")
        if not os.path.exists(src):
            raise ValueError("no such pose")
        if d.get("mirror"):
            import cv2
            img = np.array(Image.open(src).convert("RGB"))[:, ::-1].copy()
            hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV_FULL)
            h = hsv[..., 0].astype(np.float32) * 360 / 256
            on = hsv[..., 2] > 60
            from .studio_nodes import LIMB_HUES
            swap = [("right_arm", "left_arm"), ("right_leg", "left_leg"), ("right_eye", "left_eye"), ("right_ear", "left_ear")]
            new = h.copy()
            for a, b in swap:                               # flipped picture: the person's left becomes their right
                for ha, hb in zip(LIMB_HUES[a], LIMB_HUES[b]):
                    ma = on & (np.abs((h - ha + 180) % 360 - 180) < 7); mb = on & (np.abs((h - hb + 180) % 360 - 180) < 7)
                    new[ma] = hb; new[mb] = ha
            hsv[..., 0] = (np.round(new * 256 / 360) % 256).astype(np.uint8)
            out = cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB_FULL)
            nid, i = pid + "_mirrored", 2
            while os.path.exists(os.path.join(_n.POSE_DIR, nid + ".png")):
                nid = f"{pid}_mirrored_{i}"; i += 1
            Image.fromarray(out).save(os.path.join(_n.POSE_DIR, nid + ".png"))
            _pose_tags_save(nid, _pose_tags().get(pid, ""))
            return web.json_response({"ok": True, "id": nid})
        if d.get("frame"):
            tmp = src + ".tmp.png"; shutil.copyfile(src, tmp)
            _reframe_pose(tmp, src, d["frame"]); os.remove(tmp)
            sp = os.path.join(SAMPLE_DIR, pid + ".jpg")
            if os.path.exists(sp):
                os.remove(sp)                                # the sample no longer matches
        nid = pid
        if d.get("name"):
            nid = "my_" + (_re.sub(r"[^a-z0-9]+", "_", str(d["name"]).lower()).strip("_")[:40] or "pose")
            if nid != pid:
                if os.path.exists(os.path.join(_n.POSE_DIR, nid + ".png")):
                    raise ValueError(f"'{nid}' already exists")
                os.replace(src, os.path.join(_n.POSE_DIR, nid + ".png"))
                sp = os.path.join(SAMPLE_DIR, pid + ".jpg")
                if os.path.exists(sp):
                    os.replace(sp, os.path.join(SAMPLE_DIR, nid + ".jpg"))
        if d.get("name") or d.get("tags") is not None:
            _pose_tags_save(pid, d.get("tags"), rename=nid if nid != pid else None)
        return web.json_response({"ok": True, "id": nid})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


@R.delete("/comic/api/poses/{pid}")
async def studio_pose_delete(request):
    """Your poses only: moved to assets/comic_poses/_trash/ (with its sample); its tags line removed."""
    pid = os.path.basename(request.match_info["pid"])
    if not pid.startswith("my_"):
        return web.json_response({"error": "only your own poses (my_*) can be deleted"}, status=400)
    trash = os.path.join(os.path.dirname(_n.POSE_DIR), "_trash")
    os.makedirs(trash, exist_ok=True)
    import time as _t
    for src in (os.path.join(_n.POSE_DIR, pid + ".png"), os.path.join(SAMPLE_DIR, pid + ".jpg")):
        if os.path.exists(src):
            os.replace(src, os.path.join(trash, f"{int(_t.time())}_{os.path.basename(src)}"))
    _pose_tags_save(pid, delete=True)
    return web.json_response({"ok": True})


def _save_pose(src, name, tags, frame="auto", replace=None):
    """A skeleton picture -> the pose library as my_<name> (input/comic_poses/single/<id>.png + tags in
    bank/poses/single.yaml). replace = an existing my_* id to overwrite (its old gallery sample is dropped)."""
    import json as _j
    if replace:
        if not str(replace).startswith("my_") or not os.path.exists(os.path.join(_n.POSE_DIR, f"{replace}.png")):
            raise ValueError("only your own poses (my_*) can be replaced")
        pid = replace
    else:
        base = "my_" + (_re.sub(r"[^a-z0-9]+", "_", str(name or "").lower()).strip("_")[:40] or "pose")
        pid, i = base, 2
        while os.path.exists(os.path.join(_n.POSE_DIR, f"{pid}.png")):
            pid = f"{base}_{i}"; i += 1
    _reframe_pose(src, os.path.join(_n.POSE_DIR, f"{pid}.png"), frame or "auto")
    tags = " ".join(str(tags or "").split())
    yf = os.path.join(_n.BANK_ROOT, "poses", "single.yaml")
    txt = open(yf, encoding="utf-8").read() if os.path.exists(yf) else ""
    txt = "".join(ln for ln in txt.splitlines(True) if not ln.startswith(pid + ":"))   # replacing: drop the old line
    if "# your poses" not in txt:
        txt = txt.rstrip("\n") + "\n# your poses (Pose from picture, Create > Pose)\n"
    open(yf, "w", encoding="utf-8").write(txt + f"{pid}: {_j.dumps(tags)}\n")
    sp = os.path.join(SAMPLE_DIR, pid + ".jpg")
    if replace and os.path.exists(sp):
        os.remove(sp)
    return pid


@R.post("/comic/api/poses")
async def studio_pose_save(request):
    """{name, tags, subfolder, filename, frame, replace}: keep a skeleton made by the app (output/comic_studio/poses/...)
    in the pose library."""
    import folder_paths
    d = await request.json()
    try:
        sub = os.path.normpath(str(d.get("subfolder", "")).replace("/", os.sep))
        if sub.split(os.sep)[:2] != ["comic_studio", "poses"]:
            raise ValueError("the skeleton must come from output/comic_studio/poses")
        src = os.path.join(folder_paths.get_output_directory(), sub, os.path.basename(d["filename"]))
        return web.json_response({"ok": True, "id": _save_pose(src, d.get("name"), d.get("tags"), d.get("frame"), d.get("replace"))})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


# OpenPose body joints (DWPose / OpenPose drawing order and colors): each joint is a filled circle of its own color
BODY_JOINTS = ["nose", "neck", "right shoulder", "right elbow", "right wrist", "left shoulder", "left elbow", "left wrist",
               "right hip", "right knee", "right ankle", "left hip", "left knee", "left ankle", "right eye", "left eye",
               "right ear", "left ear"]
BODY_COLORS = [[255, 0, 0], [255, 85, 0], [255, 170, 0], [255, 255, 0], [170, 255, 0], [85, 255, 0], [0, 255, 0],
               [0, 255, 85], [0, 255, 170], [0, 255, 255], [0, 170, 255], [0, 85, 255], [0, 0, 255], [85, 0, 255],
               [170, 0, 255], [255, 0, 255], [255, 0, 170], [255, 0, 85]]


def _pose_keypoints(path):
    """A skeleton picture -> its 18 body joints [[x, y] | None] (read back from the joint dots' colors). Only round dots
    count: DWPose skeletons with hands also have thin hand lines in the same colors, and blue hand dots like the left
    knee's (that one is told apart by the thigh line)."""
    from scipy import ndimage
    a = np.array(Image.open(path).convert("RGB")).astype(np.int16)
    disk = np.array([[0, 1, 1, 1, 0], [1, 1, 1, 1, 1], [1, 1, 1, 1, 1], [1, 1, 1, 1, 1], [0, 1, 1, 1, 0]], bool)
    out = [None] * 18
    near = lambda lab, mask, n, ref: lab == 1 + min(range(n), key=lambda j: (lambda c: (c[1] - ref[0]) ** 2 + (c[0] - ref[1]) ** 2)(
        ndimage.center_of_mass(mask, lab, j + 1)))
    for i in list(range(1, 14)) + [0, 14, 15, 16, 17]:              # body first: the face points are found near it
        m = np.abs(a - np.array(BODY_COLORS[i], np.int16)).sum(2) < 40
        if m.sum() < 12:
            continue
        ref = (out[1] if i == 0 else (out[0] or out[1])) if (i == 0 or i >= 14) else None
        dots = ndimage.binary_opening(m, structure=disk)              # thin lines go, dots (radius 4) stay
        lab, n = ndimage.label(dots)
        if n == 0:                                                    # no clean dot (broken up by the face dots):
            dots = m; lab, n = ndimage.label(m)                       # pieces of the raw color
        if n == 1:
            sel = lab == 1
        elif ref is not None:                                         # nose near the neck, eyes / ears near the nose
            sel = near(lab, dots, n, ref)
        elif i == 12:
            sel = _knee_dot(a, dots, out[11])
        else:
            sel = lab == (np.bincount(lab.ravel())[1:].argmax() + 1)
        ys, xs = np.nonzero(sel)
        out[i] = [round(float(xs.mean()), 1), round(float(ys.mean()), 1)] if len(xs) >= 6 else None
    return out, a.shape[1], a.shape[0]


def _knee_dot(a, dots, hip):
    """Several blue dots (the left knee + hand dots): the knee's is the one at the end of the left thigh line (limb
    color [0, 170, 255] at 60%) farthest from the hip."""
    from scipy import ndimage
    lab, n = ndimage.label(dots)
    thigh = np.abs(a - np.array([0, 102, 153], np.int16)).sum(2) < 30
    ys, xs = np.nonzero(thigh)
    if not len(xs) or hip is None:
        return lab == (np.bincount(lab.ravel())[1:].argmax() + 1)
    k = int(np.argmax((xs - hip[0]) ** 2 + (ys - hip[1]) ** 2))
    cs = ndimage.center_of_mass(dots, lab, range(1, n + 1))
    best = min(range(n), key=lambda j: (cs[j][1] - xs[k]) ** 2 + (cs[j][0] - ys[k]) ** 2)
    return lab == best + 1


def _dummy_points(view, pid):
    """A catalog view's exact joints: DWPose's keypoints (<id>_kps.json) moved into the skeleton frame with the
    transform saved next to them (<id>_frame.json, written by tools/pose_dummies.py). None if either is missing."""
    import json as _j
    base = os.path.join(_dummy_dir(), view, pid)
    if not (os.path.exists(base + "_frame.json") and os.path.exists(base + "_kps.json")):
        return None
    fr = _j.load(open(base + "_frame.json", encoding="utf-8"))
    d = _j.load(open(base + "_kps.json", encoding="utf-8"))
    d = d[0] if isinstance(d, list) else d
    if not d.get("people"):
        return None
    cw, ch = float(d.get("canvas_width") or 1), float(d.get("canvas_height") or 1)
    v = np.array(d["people"][0]["pose_keypoints_2d"], float).reshape(-1, 3)
    norm = v[:, :2].max() <= 1.5
    pts = []
    for x, y, c in v[:18]:
        if c < 0.3:
            pts.append(None); continue
        if norm:
            x, y = x * cw, y * ch
        pts.append([round(x * fr["k"] + fr["dx"], 1), round(y * fr["k"] + fr["dy"], 1)])
    return pts, int(fr["frame"][0]), int(fr["frame"][1])


@R.get("/comic/api/pose_keypoints/{pid}")
async def studio_pose_keypoints(request):
    """Skeleton editor: {joints (names), colors, points [[x, y] | None] x 18, frame [W, H], hands} of a library pose."""
    import folder_paths
    pid = os.path.basename(request.match_info["pid"])
    p = os.path.join(_n.POSE_DIR, pid + ".png")
    q = request.rel_url.query
    if q.get("filename"):                                  # a skeleton the app just made (output/comic_studio/poses/)
        sub = os.path.normpath(str(q.get("subfolder", "")).replace("/", os.sep))
        if sub.split(os.sep)[:2] != ["comic_studio", "poses"]:
            return web.json_response({"error": "the skeleton must come from output/comic_studio/poses"}, status=400)
        p = os.path.join(folder_paths.get_output_directory(), sub, os.path.basename(q["filename"]))
    elif q.get("dummy"):                                   # a catalog view's skeleton (?dummy=<view>): Library > Poses
        if q["dummy"] not in CAT_VIEWS:
            return web.json_response({"error": "bad view"}, status=400)
        p = os.path.join(_dummy_dir(), q["dummy"], pid + "_skeleton.png")
    if not os.path.isfile(p):
        return web.json_response({"error": "no such pose"}, status=404)
    exact = _dummy_points(q["dummy"], pid) if q.get("dummy") and not q.get("filename") else None
    pts, W, H = exact if exact else _pose_keypoints(p)
    a = np.array(Image.open(p).convert("RGB")).astype(np.int16)
    hand = int((np.abs(a - np.array([0, 0, 255], np.int16)).sum(2) < 40).sum())   # hand joints are blue dots
    return web.json_response({"joints": BODY_JOINTS, "colors": BODY_COLORS, "points": pts, "frame": [W, H],
                              "hands": hand > 60})


@R.post("/comic/api/pose_draw")
async def studio_pose_draw(request):
    """{points [[x, y] | None] x 18, frame [W, H]} -> the skeleton drawn exactly like DWPose (comfyui_controlnet_aux) into
    output/comic_studio/poses/drawn_*.png -> {subfolder, filename}. With {save: {name, tags, replace}} it also goes into
    the pose library -> {id}."""
    import folder_paths
    d = await request.json()
    try:
        from .studio_nodes import _aux_pose
        util, body = _aux_pose()
        W, H = [int(v) for v in d["frame"]]
        if not (128 <= W <= 4096 and 128 <= H <= 4096):
            raise ValueError("bad frame size")
        pts = d["points"]
        if len(pts) != 18 or sum(q is not None for q in pts) < 5:
            raise ValueError("a skeleton needs at least 5 joints")
        kp = [None if q is None else body.Keypoint(float(q[0]), float(q[1])) for q in pts]
        canvas = util.draw_bodypose(np.zeros((H, W, 3), np.uint8), kp)
        sub = os.path.join("comic_studio", "poses")
        od = os.path.join(folder_paths.get_output_directory(), sub)
        os.makedirs(od, exist_ok=True)
        fn = f"drawn_{int(_time.time() * 1000)}.png"
        Image.fromarray(canvas).save(os.path.join(od, fn))
        out = {"ok": True, "subfolder": sub.replace(os.sep, "/"), "filename": fn}
        sv = d.get("save")
        if sv:
            out["id"] = _save_pose(os.path.join(od, fn), sv.get("name"), sv.get("tags"), "auto", sv.get("replace"))
        return web.json_response(out)
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


# ---- pose catalog (Assets > Library > Poses > Catalog): every known pose rendered as a blank dummy in 4 views by
# comic-studio/tools/pose_dummies.py (bank/poses/catalog_<set>.yaml, output/comic_studio/pose_dummies/<view>/)
CAT_VIEWS = ["front", "three_quarter", "side", "back"]
CAT_SETS = ("single", "group")


def _cat_file(cset):
    if cset not in CAT_SETS:
        raise ValueError("set must be single or group")
    return os.path.join(_n.BANK_ROOT, "poses", f"catalog_{cset}.yaml")


def _dummy_dir():
    import folder_paths
    return os.path.join(folder_paths.get_output_directory(), "comic_studio", "pose_dummies")


def _pose_tool():
    """tools/pose_dummies.py of the comic-studio repo (dev checkout only; not part of the published pack)."""
    t = os.path.join(os.path.dirname(os.path.realpath(_n.BANK_ROOT)), "tools", "pose_dummies.py")
    return t if os.path.isfile(t) else None


_LIMBS = {"full": [(2, 5, "shoulders"), (3, 6, "elbows"), (4, 7, "wrists"), (8, 11, "hips"), (9, 12, "knees"),
                   (10, 13, "ankles")],
          "upper": [(2, 5, "shoulders"), (3, 6, "elbows"), (4, 7, "wrists")]}


def _cat_check(p, view, base):
    """What the view's skeleton lacks (same rule as tools/pose_dummies.py skeleton_check): [] = complete, ["skeleton"]
    = none. A limb counts as missing when it's gone entirely: front / back need both sides, three-quarter / side one
    side (the far limb can be hidden). Hand close-ups (framing "hands") need no body skeleton."""
    import json as _j
    if p.get("framing") == "hands":
        return []
    if not os.path.exists(base + "_skeleton.png") or not os.path.exists(base + "_kps.json"):
        return ["skeleton"]
    try:
        kp = _j.load(open(base + "_kps.json", encoding="utf-8"))
        pe = kp[0]["people"][0] if kp and kp[0].get("people") else {}
    except Exception:
        return ["skeleton"]
    pts = pe.get("pose_keypoints_2d") or []
    have = {i for i in range(len(pts) // 3) if pts[i * 3 + 2] > 0}
    both = view in ("front", "back")
    miss = [] if 1 in have else ["neck"]
    for a, b, name in _LIMBS.get(p.get("framing"), _LIMBS["full"]):
        n = (a in have) + (b in have)
        if n == 0:
            miss.append(name)                             # "wrists": both gone
        elif both and n == 1:
            miss.append("one " + name[:-1])               # "one wrist" (front / back views show both)
    return miss


@R.get("/comic/api/pose_catalog")
async def studio_pose_catalog(request):
    """{set, poses: [{id, label, group, tags, people, framing, source, use, notes, views: {view: {t, skeleton, line,
    seed}}}], counts, tool} (explicit entries are never listed). t = the dummy's mtime (0 = not rendered yet)."""
    import json as _j
    import yaml
    cset = request.rel_url.query.get("set", "single")
    try:
        f = _cat_file(cset)
    except ValueError as e:
        return web.json_response({"error": str(e)}, status=400)
    poses = (yaml.safe_load(open(f, encoding="utf-8")) or {}).get("poses", []) if os.path.exists(f) else []
    D = _dummy_dir()
    ip = os.path.join(D, "index.json")
    index = _j.load(open(ip, encoding="utf-8")) if os.path.exists(ip) else {}
    out = []
    for p in poses:
        if p.get("flag") == "explicit":
            continue
        views = {}
        for v in CAT_VIEWS:
            base = os.path.join(D, v, p["id"])
            t = int(os.path.getmtime(base + ".png")) if os.path.exists(base + ".png") else 0
            views[v] = {"t": t, "skeleton": os.path.exists(base + "_skeleton.png"), "line": os.path.exists(base + "_line.png"),
                        "seed": index.get(f"{v}/{p['id']}", {}).get("seed"),
                        "miss": _cat_check(p, v, base) if t else [], "ok": v in (p.get("view_ok") or [])}
        out.append({k: p.get(k) for k in ("id", "label", "group", "tags", "people", "framing", "source", "use", "notes")} | {"views": views})
    done = sum(1 for p in out for v in p["views"].values() if v["t"])
    return web.json_response({"set": cset, "poses": out, "tool": bool(_pose_tool()),
                              "counts": {"poses": len(out), "renders": done, "jobs": len(out) * len(CAT_VIEWS),
                                         "use": sum(1 for p in out if p["use"] is True),
                                         "skip": sum(1 for p in out if p["use"] is False)}})


@R.get("/comic/api/pose_dummy/{view}/{name}")
async def studio_pose_dummy(request):
    """A catalog render: <view>/<id>.png (dummy), <id>_skeleton.png, <id>_line.png."""
    v, name = request.match_info["view"], os.path.basename(request.match_info["name"])
    if v not in CAT_VIEWS or not name.endswith(".png"):
        return web.Response(status=404)
    p = os.path.join(_dummy_dir(), v, name)
    return web.FileResponse(p, headers=NO_CACHE) if os.path.isfile(p) else web.Response(status=404)


@R.put("/comic/api/pose_catalog/{pid}")
async def studio_pose_catalog_edit(request):
    """{set, use: true | false | null, notes, view_ok: {view: bool}}: the user's verdict on a catalog pose; view_ok
    marks a flagged view as fine as it is (hidden limb). The file's header comments stay."""
    import yaml
    pid = request.match_info["pid"]
    d = await request.json()
    try:
        f = _cat_file(d.get("set", "single"))
        txt = open(f, encoding="utf-8").read()
        head = "".join(ln for ln in txt.splitlines(True) if ln.startswith("#"))
        data = yaml.safe_load(txt) or {}
        e = next((p for p in data.get("poses", []) if p["id"] == pid), None)
        if not e:
            raise ValueError("no such pose")
        if "use" in d:
            if d["use"] not in (True, False, None):
                raise ValueError("use must be true, false or null")
            e["use"] = d["use"]
        for v, ok in (d.get("view_ok") or {}).items():
            if v not in CAT_VIEWS:
                raise ValueError("unknown view")
            cur = [x for x in (e.get("view_ok") or []) if x != v] + ([v] if ok else [])
            if cur:
                e["view_ok"] = [x for x in CAT_VIEWS if x in cur]
            else:
                e.pop("view_ok", None)
        if "notes" in d:
            n = " ".join(str(d["notes"] or "").split())
            if n:
                e["notes"] = n
            else:
                e.pop("notes", None)
        open(f, "w", encoding="utf-8", newline="\n").write(head + yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=120))
        return web.json_response({"ok": True, "use": e.get("use"), "notes": e.get("notes"), "view_ok": e.get("view_ok") or []})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


@R.post("/comic/api/pose_catalog/{pid}/skeleton")
async def studio_pose_catalog_skeleton(request):
    """{view, subfolder, filename}: a skeleton fixed in the editor (POST /comic/api/pose_draw, same frame) replaces the
    view's <id>_skeleton.png. The old one is kept in output/comic_studio/tests/pose_dummies_reroll/<view>/."""
    import folder_paths, shutil
    pid = os.path.basename(request.match_info["pid"])
    d = await request.json()
    try:
        v = d.get("view")
        if v not in CAT_VIEWS:
            raise ValueError("bad view")
        sub = os.path.normpath(str(d.get("subfolder", "")).replace("/", os.sep))
        if sub.split(os.sep)[:2] != ["comic_studio", "poses"]:
            raise ValueError("the skeleton must come from output/comic_studio/poses")
        src = os.path.join(folder_paths.get_output_directory(), sub, os.path.basename(d["filename"]))
        dst = os.path.join(_dummy_dir(), v, pid + "_skeleton.png")
        if not os.path.exists(os.path.join(_dummy_dir(), v, pid + ".png")):
            raise ValueError("this view is not rendered yet")
        if os.path.exists(dst):
            arch = os.path.join(folder_paths.get_output_directory(), "comic_studio", "tests", "pose_dummies_reroll", v)
            os.makedirs(arch, exist_ok=True)
            shutil.copyfile(dst, os.path.join(arch, f"{pid}_skeleton_before_edit_{int(_time.time())}.png"))
        shutil.copyfile(src, dst)
        fr = os.path.join(_dummy_dir(), v, pid + "_frame.json")       # DWPose's joints no longer match: the editor
        if os.path.exists(fr):                                        # reads the edited skeleton picture from now on
            os.replace(fr, os.path.join(arch, f"{pid}_frame_before_edit_{int(_time.time())}.json"))
        return web.json_response({"ok": True})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


_REROLLS = {}


@R.post("/comic/api/pose_catalog/{pid}/reroll")
async def studio_pose_catalog_reroll(request):
    """{set, view, seed}: render one view again with another seed (tools/pose_dummies.py --reroll, in the background;
    the old files go to tests/pose_dummies_reroll/). Poll GET /comic/api/pose_catalog: the view's t changes."""
    import subprocess, sys as _sys
    pid = request.match_info["pid"]
    d = await request.json()
    tool = _pose_tool()
    if not tool:
        return web.json_response({"error": "re-rendering needs the comic-studio repo's tools/pose_dummies.py"}, status=400)
    v, cset = d.get("view"), d.get("set", "single")
    if v not in CAT_VIEWS or cset not in CAT_SETS or not _re.fullmatch(r"[a-z0-9_]+", pid):
        return web.json_response({"error": "bad pose, view or set"}, status=400)
    key = f"{v}/{pid}"
    if key in _REROLLS and _REROLLS[key].poll() is None:
        return web.json_response({"error": "already re-rendering"}, status=400)
    seed = int(d.get("seed") or 8)
    _REROLLS[key] = subprocess.Popen([_sys.executable, tool, "--set", cset, "--reroll", pid, "--view", v, "--seed", str(seed)],
                                     cwd=os.path.dirname(os.path.dirname(tool)), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return web.json_response({"ok": True, "seed": seed})


@R.put("/comic/api/location/{lid}/floor_mask")
async def studio_floor_mask(request):
    """{view, lighting, png (data URL, white = floor)}: a painted floor -> its outline -> saved like an edited floor.
    The floor is one area: when the painting has separate pieces, the biggest one is kept (and reported)."""
    import base64, io, cv2
    lid = request.match_info["lid"]
    d = await request.json()
    try:
        b = _n._bank()
        a = b.assemble_location(lid, d.get("view"), d.get("lighting"))
        data = str(d.get("png", ""))
        data = data.split(",", 1)[1] if data.startswith("data:") else data
        m = np.array(Image.open(io.BytesIO(base64.b64decode(data))).convert("L")) > 127
        h, w = m.shape
        m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        cs = sorted(cs, key=cv2.contourArea, reverse=True)
        if not cs or cv2.contourArea(cs[0]) < h * w * 0.002:
            raise ValueError("nothing painted: paint the floor area first")
        c = cs[0]
        poly = cv2.approxPolyDP(c, 0.004 * cv2.arcLength(c, True), True)[:, 0]
        dropped = sum(1 for x in cs[1:] if cv2.contourArea(x) > h * w * 0.002)
        _floor().set_floor(os.path.join(_n.BANK_ROOT, "locations", lid), a["view"],
                           [[round(float(x) / w, 4), round(float(y) / h, 4)] for x, y in poly])
        return web.json_response({"ok": True, "points": len(poly), "dropped": dropped})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=400)


@R.get("/comic/api/plate/{lid}/{view}/{lighting}")
async def studio_plate(request):
    b = _n._bank()
    mi = request.match_info
    a = b.assemble_location(mi["lid"], mi["view"], mi["lighting"])
    if not a["plate"]:
        return web.Response(status=404)
    return web.FileResponse(a["plate"])


def _recipes():
    """Recipe module from the pack's pipeline/ (reloaded each call, so recipe edits need no restart)."""
    import importlib, sys
    tools = PIPELINE
    if tools not in sys.path:
        sys.path.insert(0, tools)
    import recipes
    for name in ("bank", "creator", "regional", "qwen_edit", "library", "floor", "panorama", "empty_panel"):   # helper modules too, so edits apply without a restart
        if name in sys.modules:
            importlib.reload(sys.modules[name])
    return importlib.reload(recipes)


@R.post("/comic/api/recipe/{name}")
async def studio_recipe(request):
    """Build a ComfyUI job from a recipe; the app posts the returned graph to /prompt itself."""
    name = request.match_info["name"]
    try:
        params = await request.json()
        rec = _recipes().RECIPES[name]
        return web.json_response(rec(**params))
    except KeyError:
        return web.json_response({"error": f"unknown recipe {name}"}, status=404)
    except Exception as e:
        return web.json_response({"error": f"{type(e).__name__}: {e}"}, status=400)


# ---------- projects (M5): bank/projects/<id>.json ----------
import json as _json
import re as _re
import time as _time

PROJECTS_DIR = os.path.join(_n.BANK_ROOT, "projects")
_SLUG = _re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")


def _slug(name):
    s = _re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")[:48] or "project"
    base, i = s, 2
    while os.path.exists(os.path.join(PROJECTS_DIR, f"{s}.json")):
        s = f"{base}_{i}"; i += 1
    return s


def _ppath(pid):
    if not _SLUG.match(pid or ""):
        raise web.HTTPBadRequest(text="bad project id")
    return os.path.join(PROJECTS_DIR, f"{pid}.json")


def _write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        _json.dump(data, f, indent=1, ensure_ascii=False)
    os.replace(tmp, path)                       # atomic: a crash never leaves half a project file


# ---------------------------------------------------------------- pack: a project's images into the repo
PACK_DIR = os.path.join(PROJECTS_DIR, "files")


@R.post("/comic/api/project/{pid}/pack")
async def studio_project_pack(request):
    """Copies every output image a project uses (layers, their history, panels and fixes, exported pages) into
    bank/projects/files/<pid>/ and points the project at the copies, so a fresh clone of the repo has them.
    The originals in output/ stay. Already packed images are skipped."""
    import shutil, urllib.parse
    import folder_paths
    pid = request.match_info["pid"]
    path = _ppath(pid)
    d = _json.load(open(path, encoding="utf-8"))
    out = os.path.realpath(folder_paths.get_output_directory())
    dst_root = os.path.join(PACK_DIR, pid)
    stats = {"copied": 0, "kept": 0, "missing": [], "bytes": 0}

    def pack(url):
        q = dict(urllib.parse.parse_qsl(urllib.parse.urlparse(url).query))
        if q.get("type", "output") != "output" or not q.get("filename"):
            return url
        sub = q.get("subfolder", "").replace("\\", "/").strip("/")
        src = os.path.realpath(os.path.join(out, sub, q["filename"]))
        if not src.startswith(out):
            return url
        rel = "/".join(x for x in (sub, os.path.basename(q["filename"])) if x)
        dst = os.path.join(dst_root, *rel.split("/"))
        if not os.path.exists(dst):
            if not os.path.isfile(src):
                stats["missing"].append(rel)
                return url
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(src, dst)
            stats["copied"] += 1
            stats["bytes"] += os.path.getsize(dst)
        else:
            stats["kept"] += 1
        return f"/comic/api/packed/{pid}/{urllib.parse.quote(rel)}"

    def walk(o):
        if isinstance(o, dict):
            return {k: (pack(v) if isinstance(v, str) and v.startswith("/view?") else walk(v)) for k, v in o.items()}
        if isinstance(o, list):
            return [walk(v) for v in o]
        return o

    d = walk(d)
    pages = os.path.join(out, "comic_studio", "pages")             # exported pages of this project
    if os.path.isdir(pages):
        for fn in os.listdir(pages):
            if fn.startswith(pid + "_") and fn.endswith(".png"):
                dst = os.path.join(dst_root, "pages", fn)
                if not os.path.exists(dst):
                    os.makedirs(os.path.dirname(dst), exist_ok=True)
                    shutil.copy2(os.path.join(pages, fn), dst)
                    stats["copied"] += 1
                    stats["bytes"] += os.path.getsize(dst)
    _write(path, d)
    stats["folder"] = f"bank/projects/files/{pid}"
    return web.json_response(stats)


@R.get("/comic/api/packed/{pid}/{rel:.+}")
async def studio_packed_file(request):
    import urllib.parse
    pid = request.match_info["pid"]
    _ppath(pid)                                                   # validates the id
    root = os.path.realpath(os.path.join(PACK_DIR, pid))
    p = os.path.realpath(os.path.join(root, *urllib.parse.unquote(request.match_info["rel"]).split("/")))
    if not p.startswith(root + os.sep) or not os.path.isfile(p):
        raise web.HTTPNotFound()
    return web.FileResponse(p)


@R.get("/comic/api/projects")
async def studio_projects(request):
    out = []
    if os.path.isdir(PROJECTS_DIR):
        for fn in os.listdir(PROJECTS_DIR):
            if not fn.endswith(".json"):
                continue
            try:
                d = _json.load(open(os.path.join(PROJECTS_DIR, fn), encoding="utf-8"))
                out.append({"id": fn[:-5], "name": d.get("name", fn[:-5]), "updated": d.get("updated", 0),
                            "panels": len(d.get("panels") or [])})
            except Exception:
                continue
    out.sort(key=lambda p: -p["updated"])
    return web.json_response(out)


@R.post("/comic/api/projects")
async def studio_project_new(request):
    body = await request.json()
    name = (body.get("name") or "Untitled").strip()[:80]
    pid = _slug(name)
    now = _time.time()
    data = {"id": pid, "name": name, "created": now, "updated": now, "version": 1,
            "panels": body.get("panels") or [{"id": "p1", "name": "Panel 1", "loc": None, "layers": []}]}
    _write(_ppath(pid), data)
    return web.json_response(data)


@R.get("/comic/api/project/{pid}")
async def studio_project_get(request):
    p = _ppath(request.match_info["pid"])
    if not os.path.isfile(p):
        return web.json_response({"error": "not found"}, status=404)
    return web.json_response(_json.load(open(p, encoding="utf-8")))


@R.put("/comic/api/project/{pid}")
async def studio_project_put(request):
    pid = request.match_info["pid"]
    p = _ppath(pid)
    body = await request.json()
    old = _json.load(open(p, encoding="utf-8")) if os.path.isfile(p) else {}
    data = {"id": pid, "name": (body.get("name") or old.get("name") or pid)[:80], "created": old.get("created", _time.time()),
            "updated": _time.time(), "version": 1, "panels": body.get("panels") or [],
            "pages": body.get("pages") if body.get("pages") is not None else old.get("pages", [])}
    _write(p, data)
    return web.json_response({"ok": True, "updated": data["updated"]})


@R.delete("/comic/api/project/{pid}")
async def studio_project_delete(request):
    """Moves the project file to projects/_trash/ (nothing is destroyed)."""
    p = _ppath(request.match_info["pid"])
    if os.path.isfile(p):
        trash = os.path.join(PROJECTS_DIR, "_trash")
        os.makedirs(trash, exist_ok=True)
        os.replace(p, os.path.join(trash, f"{os.path.basename(p)[:-5]}_{int(_time.time())}.json"))
    return web.json_response({"ok": True})



@R.post("/comic/api/page_export")
async def studio_page_export(request):
    """Saves an exported page (PNG data URL) to output/comic_studio/pages/<project>_<page>_<n>.png."""
    import base64
    import folder_paths
    body = await request.json()
    pid = body.get("project") or "project"
    page = _re.sub(r"[^a-zA-Z0-9_-]+", "_", body.get("page") or "page")[:40]
    if not _SLUG.match(pid):
        raise web.HTTPBadRequest(text="bad project id")
    data = body.get("png", "")
    data = data.split(",", 1)[1] if data.startswith("data:") else data
    out = os.path.join(folder_paths.get_output_directory(), "comic_studio", "pages")
    os.makedirs(out, exist_ok=True)
    n = 1
    while os.path.exists(os.path.join(out, f"{pid}_{page}_{n:03d}.png")):
        n += 1
    fn = f"{pid}_{page}_{n:03d}.png"
    with open(os.path.join(out, fn), "wb") as f:
        f.write(base64.b64decode(data))
    return web.json_response({"ok": True, "file": f"output/comic_studio/pages/{fn}",
                              "url": f"/view?filename={fn}&subfolder=comic_studio/pages&type=output"})


# ---------------------------------------------------------------- creator library (C1+): option trees + assets
_LIB = {"mod": None, "mtime": 0}


def _lib():
    """nodes/ComfyUI-ComicBank/pipeline/library.py, reloaded only when the file changes (its tree cache survives between calls)."""
    import importlib, sys
    tools = PIPELINE
    if tools not in sys.path:
        sys.path.insert(0, tools)
    mt = os.path.getmtime(os.path.join(tools, "library.py"))
    if _LIB["mod"] is None:
        import library
        _LIB["mod"] = library
    elif mt != _LIB["mtime"]:
        _LIB["mod"] = importlib.reload(_LIB["mod"])
    _LIB["mtime"] = mt
    return _LIB["mod"]


def _err(e, status=400):
    return web.json_response({"error": str(e)}, status=status)


@R.get("/comic/api/taxonomy")
async def studio_taxonomy(request):
    L = _lib()
    return web.json_response({"domains": [{"id": d, "label": L.tree(d).get("label", d)} for d in L.DOMAINS],
                              "kinds": L.KINDS})


@R.get("/comic/api/taxonomy/{dom}")
async def studio_taxonomy_tree(request):
    try:
        L = _lib()
        q = request.rel_url.query.get("q")
        if q is not None:
            return web.json_response({"results": L.search(request.match_info["dom"], q)})
        return web.json_response(L.tree(request.match_info["dom"], request.rel_url.query.get("hidden") == "1"))
    except KeyError as e:
        return _err(e, 404)


@R.post("/comic/api/taxonomy/{dom}/user")
async def studio_taxonomy_edit(request):
    """User overlay edit: {op: add|set|hide|unhide|move|remove, id?, parent?, node?, fields?}."""
    try:
        d = await request.json()
        op = d.pop("op")
        return web.json_response(_lib().edit_overlay(request.match_info["dom"], op, **d))
    except Exception as e:
        return _err(e)


@R.get("/comic/api/assets")
async def studio_assets(request):
    return web.json_response(_lib().list_assets(request.rel_url.query.get("kind") or None))


@R.get("/comic/api/asset/{kind}/{aid}")
async def studio_asset_get(request):
    try:
        kind, aid = request.match_info["kind"], request.match_info["aid"]
        a = _lib().get_asset(kind, aid)
        if kind == "character":
            a["in_panels"] = _lib().in_panels(aid)          # not stored: read from bank/characters each time
        return web.json_response(a)
    except (KeyError, ValueError) as e:
        return _err(e, 404)


@R.put("/comic/api/asset/{kind}")
async def studio_asset_put(request):
    try:
        d = await request.json(); d.pop("in_panels", None)
        a = _lib().save_asset(request.match_info["kind"], d)
        if request.match_info["kind"] == "character" and a.get("id") and _lib().in_panels(a["id"]):
            _lib().export_character(a["id"])                 # keep the Panel-mode copy in step with the asset
            a["in_panels"] = True
        return web.json_response(a)
    except Exception as e:
        return _err(e)


@R.delete("/comic/api/asset/{kind}/{aid}")
async def studio_asset_delete(request):
    try:
        return web.json_response(_lib().delete_asset(request.match_info["kind"], request.match_info["aid"]))
    except (KeyError, ValueError) as e:
        return _err(e, 404)


@R.post("/comic/api/asset_prompt")
async def studio_asset_prompt(request):
    """Assembled prompt of an unsaved draft (live preview in the creator)."""
    try:
        return web.json_response(_lib().assemble(await request.json()))
    except Exception as e:
        return _err(e)


@R.get("/comic/api/asset_file/{kind}/{aid}/{sub}/{name}")
async def studio_asset_file(request):
    """Images inside an asset folder (refs/, dataset/)."""
    mi = request.match_info
    if mi["sub"] not in ("refs", "dataset") or not _re.fullmatch(r"[\w.-]+", mi["name"]):
        raise web.HTTPBadRequest()
    try:
        p = os.path.join(_lib()._apath(mi["kind"], mi["aid"]), mi["sub"], mi["name"])
    except ValueError:
        raise web.HTTPBadRequest()
    if not os.path.isfile(p):
        raise web.HTTPNotFound()
    return web.FileResponse(p)


@R.post("/comic/api/asset_attach")
async def studio_asset_attach(request):
    """Keep a render: {kind, id, image: {subfolder, filename} (in output/), role, seed, main} -> copied into refs/."""
    import folder_paths
    d = await request.json()
    im = d.get("image") or {}
    out = os.path.realpath(folder_paths.get_output_directory())
    src = os.path.realpath(os.path.join(out, im.get("subfolder", ""), im.get("filename", "")))
    if not src.startswith(out) or not os.path.isfile(src):
        return _err("render not found in output/")
    try:
        return web.json_response(_lib().attach_ref(d["kind"], d["id"], src, _re.sub(r"\W+", "", d.get("role") or "preview"),
                                                   d.get("seed"), bool(d.get("main")), d.get("label"), d.get("cam")))
    except Exception as e:
        return _err(e)


@R.post("/comic/api/pano_view")
async def studio_pano_view(request):
    """{id, file, yaw, pitch, fov, aspect}: cut a view out of a location asset's kept 360 panorama (refs/<file>) ->
    input/comic_pano/<id>_<n>.png (the restyle job loads it from there) -> {image, url, size}."""
    import sys, folder_paths
    d = await request.json()
    try:
        sys.path.insert(0, os.path.join(os.path.dirname(__file__), "pipeline"))
        import panorama as PANO
        L = _lib()
        aid = _re.sub(r"[^\w-]", "", str(d["id"]))
        a = L.get_asset("location", aid)
        f = os.path.basename(str(d["file"]))
        if not any(r.get("file") == f and r.get("role") == "pano" for r in a.get("refs") or []):
            raise ValueError("that picture is not a kept panorama of this location")
        size = PANO.ASPECTS.get(d.get("aspect") or "landscape", PANO.ASPECTS["landscape"])
        im = PANO.cut_view(os.path.join(L._apath("location", aid), "refs", f), float(d.get("yaw") or 0),
                           float(d.get("pitch") or 0), max(30.0, min(120.0, float(d.get("fov") or 80))), size)
        odir = os.path.join(folder_paths.get_input_directory(), "comic_pano")
        os.makedirs(odir, exist_ok=True)
        n = 1
        while os.path.exists(os.path.join(odir, f"{aid}_{n:03d}.png")):
            n += 1
        name = f"{aid}_{n:03d}.png"
        im.save(os.path.join(odir, name))
        return web.json_response({"image": f"comic_pano/{name}", "size": list(size),
                                  "url": f"/view?filename={name}&subfolder=comic_pano&type=input"})
    except Exception as e:
        return _err(e)


@R.post("/comic/api/asset_main")
async def studio_asset_main(request):
    """Set which refs/ image is the asset's main picture (thumbnail, dataset seed image)."""
    d = await request.json()
    try:
        return web.json_response(_lib().update_fields(d["kind"], d["id"], preview=d["file"]))
    except Exception as e:
        return _err(e)


@R.post("/comic/api/asset_refs")
async def studio_asset_refs(request):
    """References of an asset: {kind, id, order: [files]} reorders, {kind, id, delete: [files]} moves them to _trash."""
    d = await request.json()
    try:
        if d.get("delete"):
            return web.json_response(_lib().delete_refs(d["kind"], d["id"], [str(f) for f in d["delete"]]))
        return web.json_response(_lib().reorder_refs(d["kind"], d["id"], [str(f) for f in d.get("order") or []]))
    except Exception as e:
        return _err(e)


@R.delete("/comic/api/asset_export/{aid}")
async def studio_asset_unexport(request):
    """Character asset out of Panel mode (bank/characters/<id> -> bank/assets/_trash)."""
    try:
        return web.json_response(_lib().unexport_character(request.match_info["aid"]))
    except Exception as e:
        return _err(e)


def _renders():
    """pipeline/renders.py, reloaded on every call (small; edits apply without a restart)."""
    import importlib, sys
    if PIPELINE not in sys.path:
        sys.path.insert(0, PIPELINE)
    import renders
    return importlib.reload(renders)


@R.post("/comic/api/renders/delete")
async def studio_renders_delete(request):
    """Delete the layer pictures behind these /view URLs that no project uses any more (BACKLOG 10)."""
    body = await request.json()
    return web.json_response(_renders().delete_unused(body.get("urls") or []))


@R.get("/comic/api/renders/unused")
async def studio_renders_unused(request):
    """Layer pictures (output/comic_studio/layers) no project uses, older than an hour: {files, bytes, total}."""
    u = _renders().unused()
    return web.json_response({"count": len(u["files"]), "bytes": u["bytes"], "total": u["total"], "files": u["files"][:50]})


@R.post("/comic/api/renders/clean")
async def studio_renders_clean(request):
    return web.json_response(_renders().clean())


@R.get("/comic/api/wardrobe")
async def studio_wardrobe(request):
    """What a Panel layer can compose an outfit from (BACKLOG 40): {torso, legs, feet, acc: [{v, label, group}]}."""
    return web.json_response(_lib().wardrobe())


@R.get("/comic/api/asset_importable")
async def studio_asset_importable(request):
    """Hand-written Panel characters (bank/characters, not made in Assets) that have no Assets copy yet."""
    lib = _lib()
    have = {a["id"] for a in lib.list_assets("character")}
    out = []
    root = os.path.join(lib.BANK, "characters")
    for cid in sorted(os.listdir(root)) if os.path.isdir(root) else []:
        c = lib._yload(os.path.join(root, cid, "character.yaml")) or {}
        if c and c.get("source") != "creator" and cid not in have and not cid.startswith("_"):
            out.append({"id": cid, "name": c.get("name", cid), "forms": len(c.get("forms") or {}), "items": len(c.get("items") or [])})
    return web.json_response(out)


@R.post("/comic/api/asset_import/{cid}")
async def studio_asset_import(request):
    """Hand-written Panel character -> editable Assets character (same id); its Panel file is regenerated from the
    asset (the original is kept as character.original.yaml)."""
    try:
        return web.json_response(_lib().import_bank_character(request.match_info["cid"]))
    except Exception as e:
        return _err(e)


@R.post("/comic/api/asset_export/{aid}")
async def studio_asset_export(request):
    """Character asset -> bank/characters/<id>/character.yaml (usable in Panel mode after a page reload)."""
    try:
        return web.json_response(_lib().export_character(request.match_info["aid"]))
    except Exception as e:
        return _err(e)


# ---------------------------------------------------------------- datasets + LoRA training (C4)
@R.get("/comic/api/dataset/{kind}/{aid}")
async def studio_dataset(request):
    try:
        return web.json_response(_lib().dataset_list(request.match_info["kind"], request.match_info["aid"]))
    except Exception as e:
        return _err(e)


@R.post("/comic/api/dataset_add")
async def studio_dataset_add(request):
    """{kind, id, image: {subfolder, filename} in output/, caption} -> dataset/NNN.png + NNN.txt"""
    import folder_paths
    d = await request.json()
    im = d.get("image") or {}
    out = os.path.realpath(folder_paths.get_output_directory())
    src = os.path.realpath(os.path.join(out, im.get("subfolder", ""), im.get("filename", "")))
    if not src.startswith(out) or not os.path.isfile(src):
        return _err("render not found in output/")
    try:
        return web.json_response(_lib().dataset_add(d["kind"], d["id"], src, d.get("caption", "")))
    except Exception as e:
        return _err(e)


@R.post("/comic/api/dataset_edit")
async def studio_dataset_edit(request):
    d = await request.json()
    try:
        return web.json_response(_lib().dataset_edit(d["kind"], d["id"], d["file"], d.get("caption"), bool(d.get("delete"))))
    except Exception as e:
        return _err(e)


TRAIN = {"proc": None, "log": None}
TRAIN_URL = "http://127.0.0.1:8189"


def _http_json(url, body=None, timeout=5):
    import json as J, urllib.request as U
    r = U.Request(url, data=J.dumps(body).encode() if body is not None else None, headers={"Content-Type": "application/json"})
    return J.loads(U.urlopen(r, timeout=timeout).read())


def _train_up():
    try:
        _http_json(f"{TRAIN_URL}/system_stats", timeout=2)
        return True
    except Exception:
        return False


def _start_train_server():
    """Second ComfyUI on 8189 for training: dynamic VRAM off (0.46's loader runs out of memory when training) and the
    trainer fixes of train_patch.py on (COMIC_TRAIN_EPS_LOSS=1)."""
    import subprocess, sys, time as T
    import folder_paths
    if _train_up():
        return
    root = os.path.dirname(os.path.abspath(folder_paths.__file__))
    out = folder_paths.get_output_directory()
    logp = os.path.join(out, "comic_studio", "train_server.log")
    os.makedirs(os.path.dirname(logp), exist_ok=True)
    TRAIN["log"] = logp
    env = dict(os.environ, COMIC_TRAIN_EPS_LOSS="1")
    TRAIN["proc"] = subprocess.Popen([sys.executable, "main.py", "--port", "8189", "--listen", "127.0.0.1",
                                      "--disable-dynamic-vram", "--disable-auto-launch", "--output-directory", out],
                                     cwd=root, env=env, stdout=open(logp, "w", encoding="utf-8", errors="replace"),
                                     stderr=subprocess.STDOUT)
    for _ in range(120):
        if _train_up():
            return
        if TRAIN["proc"].poll() is not None:
            raise RuntimeError("the training server stopped while starting; see output/comic_studio/train_server.log")
        T.sleep(2)
    raise RuntimeError("the training server did not start in 4 minutes")


def _stop_train_server():
    p = TRAIN.get("proc")
    if p and p.poll() is None:
        p.terminate()
        try:
            p.wait(20)
        except Exception:
            p.kill()
    TRAIN["proc"] = None


def _train_progress(steps):
    """Last 'n/steps' of the trainer's progress bar in the training server's log."""
    import re as RE
    p = TRAIN.get("log")
    if not p or not os.path.exists(p):
        return 0
    with open(p, "rb") as f:
        f.seek(max(0, os.path.getsize(p) - 20000))
        tail = f.read().decode("utf-8", "replace")
    m = RE.findall(r"(\d+)/" + str(steps) + r"\b", tail)
    return int(m[-1]) if m else 0


def _train_start(kind, aid, steps, rank, lr, smoke):
    import shutil, sys, time as T
    import folder_paths
    import comfy.model_management as mm
    L = _lib()
    a = L.get_asset(kind, aid)
    ds = L.dataset_list(kind, aid)
    if len(ds) < (2 if smoke else 8):
        raise ValueError(f"the dataset has {len(ds)} images; build at least 8 (about 20-30 is best)")
    stage = os.path.join(folder_paths.get_input_directory(), "comic_train", f"{kind}_{aid}")
    if os.path.isdir(stage):
        shutil.rmtree(stage)
    os.makedirs(stage)
    src = os.path.join(L._apath(kind, aid), "dataset")
    for r in ds:
        shutil.copy2(os.path.join(src, r["file"]), stage)
        shutil.copy2(os.path.join(src, r["file"][:-4] + ".txt"), stage)
    # training needs the whole GPU and as much RAM as possible: same as ComfyUI's /free (unload + drop the cache)
    q = PromptServer.instance.prompt_queue
    q.set_flag("unload_models", True)
    q.set_flag("free_memory", True)
    mm.soft_empty_cache()
    T.sleep(3)
    _start_train_server()
    tools = PIPELINE
    if tools not in sys.path:
        sys.path.insert(0, tools)
    import train as TR
    from bank import Bank
    hist = (a.get("training") or {}).get("history") or []
    tag = "smoke" if smoke else f"v{len([h for h in hist if str(h.get('tag', '')).startswith('v')]) + 1}"
    steps = 10 if smoke else int(steps)
    prefix = f"loras/creator/{kind}_{aid}_{tag}"
    g = TR.graph(Bank(_n.BANK_ROOT), aid, f"comic_train/{kind}_{aid}", steps, int(rank), float(lr), prefix,
                 offload=True, depth=3)
    r = _http_json(f"{TRAIN_URL}/prompt", {"prompt": g, "client_id": "comic-studio-train"}, timeout=30)
    if not r.get("prompt_id"):
        raise RuntimeError(f"the training server rejected the job: {r.get('node_errors') or r}")
    tr = {"status": "running", "prompt_id": r["prompt_id"], "prefix": prefix, "tag": tag, "steps": steps, "rank": int(rank),
          "lr": float(lr), "images": len(ds), "started": T.time(), "history": hist}
    L.update_fields(kind, aid, training=tr)
    return tr


def _train_status(kind, aid):
    import glob, shutil, time as T
    import folder_paths
    L = _lib()
    a = L.get_asset(kind, aid)
    tr = a.get("training") or {}
    if tr.get("status") != "running":
        return tr
    out = dict(tr, step=_train_progress(tr["steps"]), elapsed=int(T.time() - tr["started"]))
    try:
        h = _http_json(f"{TRAIN_URL}/history/{tr['prompt_id']}")
    except Exception:
        if not _train_up():
            tr.update(status="error", error="the training server is not running (stopped or crashed); see train_server.log")
            L.update_fields(kind, aid, training=tr)
            return tr
        return out
    e = h.get(tr["prompt_id"])
    if not e:
        return out
    if e.get("status", {}).get("status_str") == "error":
        m = next((x for x in e["status"].get("messages", []) if x[0] == "execution_error"), None)
        tr.update(status="error", error=(m[1]["exception_message"][:400] if m else "training failed"))
    else:
        root = folder_paths.get_output_directory()
        files = sorted(glob.glob(os.path.join(root, tr["prefix"].replace("/", os.sep) + "*.safetensors")), key=os.path.getmtime)
        if not files:
            tr.update(status="error", error="training finished but no LoRA file was saved")
        else:
            # models/loras/characters is the repo's loras/characters (junction, Git LFS), like the hand-made LoRAs
            dst_rel = f"characters/creator_{kind}_{aid}_{tr['tag']}.safetensors"
            dst = os.path.join(folder_paths.get_folder_paths("loras")[0], "characters", f"creator_{kind}_{aid}_{tr['tag']}.safetensors")
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(files[-1], dst)
            tr.update(status="done", file=dst_rel, finished=T.time())
            if tr["tag"] != "smoke":                                   # a smoke test checks the wiring; don't use it
                L.update_fields(kind, aid, lora=dst_rel)
    tr["history"] = (tr.get("history") or []) + [{k: tr.get(k) for k in ("tag", "steps", "rank", "lr", "images", "status",
                                                                         "file", "error")}]
    L.update_fields(kind, aid, training=tr)
    _stop_train_server()
    return tr


@R.post("/comic/api/train/{kind}/{aid}")
async def studio_train(request):
    """Start LoRA training of an asset's dataset: {steps, rank, lr, smoke}."""
    import asyncio
    d = await request.json()
    mi = request.match_info
    try:
        tr = await asyncio.get_running_loop().run_in_executor(None, lambda: _train_start(
            mi["kind"], mi["aid"], d.get("steps", 1000), d.get("rank", 16), d.get("lr", 1e-3), bool(d.get("smoke"))))
        return web.json_response(tr)
    except Exception as e:
        return _err(e)


@R.get("/comic/api/train/{kind}/{aid}")
async def studio_train_status(request):
    import asyncio
    mi = request.match_info
    try:
        return web.json_response(await asyncio.get_running_loop().run_in_executor(None, lambda: _train_status(mi["kind"], mi["aid"])))
    except Exception as e:
        return _err(e)


@R.post("/comic/api/train_cancel/{kind}/{aid}")
async def studio_train_cancel(request):
    mi = request.match_info
    L = _lib()
    try:
        _http_json(f"{TRAIN_URL}/interrupt", {})
    except Exception:
        pass
    _stop_train_server()
    tr = L.get_asset(mi["kind"], mi["aid"]).get("training") or {}
    tr.update(status="cancelled")
    L.update_fields(mi["kind"], mi["aid"], training=tr)
    return web.json_response(tr)



@R.put("/comic/api/location/{lid}/focal")
async def studio_focal(request):
    """Focal points of a view (plate px): composition guides."""
    b = _n._bank()
    lid = request.match_info["lid"]
    d = await request.json()
    try:
        a = b.assemble_location(lid, d.get("view"), d.get("lighting"))
        W, H = Image.open(a["plate"]).size
    except Exception as e:
        return _err(e)
    _floor().set_focal(os.path.join(_n.BANK_ROOT, "locations", lid), a["view"], [[x / W, y / H] for x, y in d.get("points") or []])
    return web.json_response({"ok": True})


@R.post("/comic/api/asset_export_location/{aid}")
async def studio_asset_export_location(request):
    """Location asset -> bank/locations/<id>/ (plate per kept main/variant render, scale spots, floor auto-detected)."""
    try:
        return web.json_response(_lib().export_location(request.match_info["aid"]))
    except Exception as e:
        return _err(e)


# ---------------------------------------------------------------- first run + setup check (pipeline/firstrun.py)
def _firstrun():
    import sys
    if PIPELINE not in sys.path:
        sys.path.insert(0, PIPELINE)
    import firstrun
    return firstrun


try:                                                   # starter data when the user's bank / input folders are missing
    for _m in _firstrun().ensure_bank():
        print(f"[ComicBank] first run: created {_m}")
except Exception as _e:
    print(f"[ComicBank] first-run setup failed: {_e}")


@R.get("/comic/api/setup")
async def studio_setup(request):
    """What the app needs and what is missing: node packs and models (requirements.py)."""
    import nodes as comfy_nodes                        # ComfyUI's own nodes module: every loaded node type
    try:
        return web.json_response(_firstrun().status(comfy_nodes.NODE_CLASS_MAPPINGS.keys()))
    except Exception as e:
        return _err(e)


@R.post("/comic/api/setup/download")
async def studio_setup_download(request):
    """Start downloading one listed model (by id) in the background; progress in GET /comic/api/setup."""
    import asyncio
    d = await request.json()
    fr = _firstrun()
    m = next((x for x in fr.REQ.MODELS if x["id"] == d.get("id")), None)
    if not m or not m.get("url"):
        return web.json_response({"error": "no direct download for this model"}, status=400)
    asyncio.get_running_loop().create_task(fr.download(m["id"]))
    return web.json_response({"ok": True})


@R.post("/comic/api/setup/install")
async def studio_setup_install(request):
    """Start installing one listed node pack (by id) in the background; state in GET /comic/api/setup."""
    import asyncio
    d = await request.json()
    fr = _firstrun()
    if not any(p["id"] == d.get("id") for p in fr.REQ.NODE_PACKS):
        return web.json_response({"error": "unknown node pack"}, status=400)
    asyncio.get_running_loop().create_task(fr.install_pack(d["id"]))
    return web.json_response({"ok": True})
