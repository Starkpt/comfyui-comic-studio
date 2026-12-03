"""First run and setup check.

ensure_bank()  creates the user's data folder (<ComfyUI>/user/comic_bank) and input/comic_* from the pack's seed/
               when they are missing. Never overwrites a file: an existing bank (or the dev junction) is left alone.
status()       what is missing: node packs, models (requirements.py), plus where things are.
download(id)   fetches one listed model into ComfyUI/models/ (only URLs from requirements.MODELS; .part file, then
               renamed). Runs in the server; progress in DOWNLOADS.
"""
import os
import shutil
import time

import yaml

from paths import BANK_ROOT, COMFY, INPUT_DIR, PACK
import requirements as REQ

SEED = os.path.join(PACK, "seed")
EMPTY_DIRS = ["characters", "locations", "items", "assets", "projects", "styles", "taxonomy/user",
              "poses/1_person", "poses/2_people", "poses/3_people", "poses/group"]
INPUT_DIRS = {"comic_poses": True, "comic_locations": False, "comic_refs": False}   # True = seeded
DOWNLOADS = {}          # id -> {"state": running|done|error, "got": bytes, "total": bytes, "msg": str}


def _copy_missing(src, dst):
    """Copy a folder tree, skipping files that already exist. -> number of files copied."""
    n = 0
    for root, _dirs, files in os.walk(src):
        rel = os.path.relpath(root, src)
        out = os.path.join(dst, rel) if rel != "." else dst
        os.makedirs(out, exist_ok=True)
        for f in files:
            t = os.path.join(out, f)
            if not os.path.exists(t):
                shutil.copy2(os.path.join(root, f), t)
                n += 1
    return n


def ensure_bank():
    """-> list of what was created (empty when everything was there)."""
    made = []
    if not os.path.isfile(os.path.join(BANK_ROOT, "project.yaml")) and os.path.isdir(os.path.join(SEED, "bank")):
        n = _copy_missing(os.path.join(SEED, "bank"), BANK_ROOT)
        made.append(f"starter data in {BANK_ROOT} ({n} files)")
    if os.path.isdir(BANK_ROOT):
        for d in EMPTY_DIRS:
            os.makedirs(os.path.join(BANK_ROOT, d), exist_ok=True)
        locs, seed_locs = os.path.join(BANK_ROOT, "locations"), os.path.join(SEED, "bank", "locations")
        has_loc = any(os.path.isfile(os.path.join(locs, d, "location.yaml")) for d in os.listdir(locs))
        if not has_loc and os.path.isdir(seed_locs):             # Panel mode needs at least one plate
            n = _copy_missing(seed_locs, locs)
            made.append(f"starter location in {locs} ({n} files)")
    for name, seeded in INPUT_DIRS.items():
        p = os.path.join(INPUT_DIR, name)
        if os.path.exists(p):
            continue
        src = os.path.join(SEED, "input", name)
        if seeded and os.path.isdir(src):
            n = _copy_missing(src, p)
            made.append(f"input/{name} ({n} files)")
        else:
            os.makedirs(p, exist_ok=True)
            made.append(f"input/{name} (empty)")
    return made


def _project():
    try:
        with open(os.path.join(BANK_ROOT, "project.yaml"), encoding="utf-8") as f:
            return yaml.safe_load(f) or {}
    except Exception:
        return {}


def _models_dir():
    try:
        import folder_paths
        return folder_paths.models_dir
    except Exception:
        return os.path.join(COMFY, "models")


def _find(m, file):
    """Full path of a model file, or None. Looks in ComfyUI's registered folders (extra_model_paths too)."""
    try:
        import folder_paths
        for key in [k for k in (m.get("key"), m["folder"]) if k and "/" not in k]:
            try:
                p = folder_paths.get_full_path(key, file)
                if p and os.path.isfile(p):
                    return p
            except Exception:
                pass
    except Exception:
        pass
    p = os.path.join(_models_dir(), m["folder"], file.replace("/", os.sep))
    return p if os.path.isfile(p) else None


def _model_rows():
    proj = _project()
    rows = []
    for m in REQ.MODELS:
        file, url = m["file"], m.get("url")
        if m.get("project"):                       # the file name the project actually uses
            v = proj
            for k in m["project"].split("."):
                v = v.get(k) if isinstance(v, dict) else None
            if isinstance(v, str) and v.strip() and v.strip() != file:
                file, url = v.strip(), None        # the user's own choice: no download offered
        path = _find(m, file)
        d = DOWNLOADS.get(m["id"], {})
        rows.append({"id": m["id"], "folder": m["folder"], "file": file, "gb": m["gb"] if file == m["file"] else None,
                     "need": m["need"], "for": m["for"], "present": bool(path), "url": url,
                     "page": m.get("page") if file == m["file"] else None, "download": d or None})
    return rows


def status(loaded_node_types):
    rows = _model_rows()
    miss_req = [r for r in rows if not r["present"] and r["need"] == "required"]
    packs = REQ.missing_node_packs(loaded_node_types)
    return {"ok": not packs and not miss_req, "bank": BANK_ROOT, "comfy": COMFY, "models_dir": _models_dir(),
            "node_packs": REQ.NODE_PACKS, "missing_node_packs": packs, "models": rows, "auto_models": REQ.AUTO_MODELS,
            "missing_required_gb": round(sum(r["gb"] or 0 for r in miss_req if r["url"]), 2)}


async def download(model_id):
    """Download one model from requirements.MODELS (never an arbitrary URL)."""
    import aiohttp
    m = next((x for x in REQ.MODELS if x["id"] == model_id), None)
    if not m or not m.get("url"):
        raise ValueError("no direct download for this model")
    if DOWNLOADS.get(model_id, {}).get("state") == "running":
        return
    dst = os.path.join(_models_dir(), m["folder"], m["file"].replace("/", os.sep))
    if os.path.isfile(dst):
        DOWNLOADS[model_id] = {"state": "done", "got": 0, "total": 0, "msg": "already there"}
        return
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    part = dst + ".part"
    st = DOWNLOADS[model_id] = {"state": "running", "got": 0, "total": int(m["gb"] * 1e9), "msg": "", "t": time.time()}
    try:
        timeout = aiohttp.ClientTimeout(total=None, sock_read=120)
        async with aiohttp.ClientSession(timeout=timeout, headers={"User-Agent": "comic-studio-setup"}) as s:
            async with s.get(m["url"], allow_redirects=True) as r:
                r.raise_for_status()
                st["total"] = int(r.headers.get("Content-Length") or st["total"])
                with open(part, "wb") as f:
                    async for chunk in r.content.iter_chunked(1 << 20):
                        f.write(chunk)
                        st["got"] += len(chunk)
        if st["total"] and st["got"] < st["total"] * 0.99:
            raise IOError(f"incomplete: {st['got']} of {st['total']} bytes")
        os.replace(part, dst)
        st.update(state="done", msg="saved to " + dst)
    except Exception as e:
        st.update(state="error", msg=str(e))
        try:
            os.remove(part)
        except OSError:
            pass
