"""First run and setup check.

ensure_bank()  creates the user's data folder (<ComfyUI>/user/comic_bank) and input/comic_* from the pack's seed/
               when they are missing; adds the starter characters / project to a bank without any, and the starter
               project's renders to output/. Never overwrites a file: an existing bank (or the dev junction) is left alone.
status()       what is missing: node packs, models (requirements.py), plus where things are.
download(id)   fetches one listed model into ComfyUI/models/ or the ControlNet Aux pack's ckpts/ (only URLs from
               requirements.MODELS; .part file, then renamed). Runs in the server; progress in DOWNLOADS.
install_pack(id) git clones one listed node pack into custom_nodes/ and pip installs its requirements.txt with the
               installed torch / numpy / transformers pinned (only packs from requirements.NODE_PACKS; one at a
               time). State in INSTALLS; ComfyUI needs a restart afterwards.
"""
import asyncio
import importlib.metadata
import importlib.util
import os
import shutil
import subprocess
import sys
import tempfile
import time

import yaml

from paths import BANK_ROOT, COMFY, INPUT_DIR, PACK
import requirements as REQ

SEED = os.path.join(PACK, "seed")
def _output_dir():
    try:
        import folder_paths
        return folder_paths.get_output_directory()
    except Exception:
        return os.path.join(COMFY, "output")


def _has(folder, test):
    return os.path.isdir(folder) and any(test(os.path.join(folder, d)) for d in os.listdir(folder))


EMPTY_DIRS = ["characters", "locations", "items", "assets", "projects", "styles", "taxonomy/user",
              "poses/1_person", "poses/2_people", "poses/3_people", "poses/group"]
INPUT_DIRS = {"comic_poses": True, "comic_locations": False, "comic_refs": False}   # True = seeded
DOWNLOADS = {}          # id -> {"state": running|done|error, "got": bytes, "total": bytes, "msg": str}
INSTALLS = {}           # node pack id -> {"state": queued|running|done|error, "msg": str}
# a pack's requirements must not swap these for other builds (a CPU torch, numpy 1.x...): kept at the installed version
PINNED = ["torch", "torchvision", "torchaudio", "numpy", "transformers"]
_install_lock = asyncio.Lock()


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
        # earlier installs (before the starter characters and project): add them to a bank that has none
        chars, seed_chars = os.path.join(BANK_ROOT, "characters"), os.path.join(SEED, "bank", "characters")
        if os.path.isdir(seed_chars) and not _has(chars, lambda d: os.path.isfile(os.path.join(d, "character.yaml"))):
            n = _copy_missing(seed_chars, chars)
            made.append(f"starter characters in {chars} ({n} files)")
        projs, seed_projs = os.path.join(BANK_ROOT, "projects"), os.path.join(SEED, "bank", "projects")
        if os.path.isdir(seed_projs) and not _has(projs, lambda p: p.endswith(".json")):
            if os.path.isdir(seed_locs) and all(os.path.isfile(os.path.join(locs, l, "location.yaml")) for l in os.listdir(seed_locs)):
                n = _copy_missing(seed_projs, projs)
                made.append(f"starter project in {projs} ({n} files)")
    seed_out = os.path.join(SEED, "output")
    if os.path.isdir(seed_out):                                  # the starter project's renders
        try:
            n = _copy_missing(seed_out, _output_dir())
            if n:
                made.append(f"starter renders in {_output_dir()} ({n} files)")
        except OSError:
            pass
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


def _aux_dir():
    """The ControlNet Aux pack's model folder (where it looks before downloading), or None when the pack is missing."""
    env = os.environ.get("AUX_ANNOTATOR_CKPTS_PATH")
    if env:
        return env
    try:
        import folder_paths
        roots = folder_paths.get_folder_paths("custom_nodes")
    except Exception:
        roots = [os.path.join(COMFY, "custom_nodes")]
    for r in roots:
        pack = os.path.join(r, "comfyui_controlnet_aux")
        if os.path.isdir(pack):
            try:                                   # the pack's config.yaml may move its model folder
                with open(os.path.join(pack, "config.yaml"), encoding="utf-8") as f:
                    v = (yaml.safe_load(f) or {}).get("annotator_ckpts_path")
                if isinstance(v, str) and v.strip():
                    return v if os.path.isabs(v) else os.path.normpath(os.path.join(pack, v))
            except Exception:
                pass
            return os.path.join(pack, "ckpts")
    return None


def _dest(m, file=None):
    """Where a listed model goes (a folder for multi-file models), or None (ControlNet Aux pack not installed)."""
    base = _aux_dir() if m.get("root") == "aux" else _models_dir()
    if not base:
        return None
    return os.path.join(base, m["folder"].replace("/", os.sep), (file or m["file"]).replace("/", os.sep))


def _where(m):
    return ("ControlNet Aux ckpts/" if m.get("root") == "aux" else "models/") + m["folder"]


def _find(m, file):
    """Full path of a model file (or folder), or None. Looks in ComfyUI's registered folders (extra_model_paths too)."""
    if m.get("files") and file == m["file"]:
        d = _dest(m)
        return d if d and all(os.path.isfile(os.path.join(d, x["file"])) for x in m["files"]) else None
    if m.get("root") != "aux":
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
    p = _dest(m, file)
    return p if p and os.path.isfile(p) else None


def model_path(model_id):
    """Path of an installed listed model (folder for multi-file models), or None."""
    m = next((x for x in REQ.MODELS if x["id"] == model_id), None)
    return _find(m, m["file"]) if m else None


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
        note = None
        if m.get("root") == "aux" and not _aux_dir():
            url, note = None, "install the ControlNet Aux pack first"
        rows.append({"id": m["id"], "folder": m["folder"], "where": _where(m), "file": file,
                     "gb": m["gb"] if file == m["file"] else None, "need": m["need"], "for": m["for"],
                     "present": bool(path), "url": url, "note": note,
                     "page": m.get("page") if file == m["file"] else None, "download": d or None})
    return rows


def status(loaded_node_types):
    rows = _model_rows()
    miss_req = [r for r in rows if not r["present"] and r["need"] == "required"]
    packs = REQ.missing_node_packs(loaded_node_types)
    return {"ok": not packs and not miss_req, "bank": BANK_ROOT, "comfy": COMFY, "models_dir": _models_dir(),
            "node_packs": REQ.NODE_PACKS, "missing_node_packs": packs, "installs": INSTALLS, "models": rows,
            "missing_required_gb": round(sum(r["gb"] or 0 for r in miss_req if r["url"]), 2)}


async def download(model_id):
    """Download one model from requirements.MODELS (never an arbitrary URL); all its files for multi-file models."""
    import aiohttp
    m = next((x for x in REQ.MODELS if x["id"] == model_id), None)
    if not m or not m.get("url"):
        raise ValueError("no direct download for this model")
    if DOWNLOADS.get(model_id, {}).get("state") == "running":
        return
    dst = _dest(m)
    if not dst:
        raise ValueError("install the ControlNet Aux pack first")
    if _find(m, m["file"]):
        DOWNLOADS[model_id] = {"state": "done", "got": 0, "total": 0, "msg": "already there"}
        return
    parts = [(os.path.join(dst, x["file"]), x["url"]) for x in m["files"]] if m.get("files") else [(dst, m["url"])]
    st = DOWNLOADS[model_id] = {"state": "running", "got": 0, "total": int(m["gb"] * 1e9), "msg": "", "t": time.time()}
    part = None
    try:
        timeout = aiohttp.ClientTimeout(total=None, sock_read=120)
        async with aiohttp.ClientSession(timeout=timeout, headers={"User-Agent": "comic-studio-setup"}) as s:
            done = 0                                   # bytes of the files already finished
            for path, url in parts:
                if os.path.isfile(path):
                    continue
                os.makedirs(os.path.dirname(path), exist_ok=True)
                part = path + ".part"
                got = 0
                async with s.get(url, allow_redirects=True) as r:
                    # a site that wants a login answers 401/403, or a login page that must not be saved as the model
                    if r.status in (401, 403):
                        raise IOError(f"{r.url.host} wants a login for this file (HTTP {r.status})")
                    r.raise_for_status()
                    if r.content_type == "text/html" or (r.content_type == "application/json" and not path.endswith(".json")):
                        raise IOError(f"{r.url.host} sent a web page instead of the file (it probably wants a login)")
                    size = int(r.headers.get("Content-Length") or 0)
                    if len(parts) == 1 and size:
                        st["total"] = size
                    with open(part, "wb") as f:
                        async for chunk in r.content.iter_chunked(1 << 20):
                            f.write(chunk)
                            got += len(chunk)
                            st["got"] = done + got
                if size and got < size * 0.99:
                    raise IOError(f"incomplete: {got} of {size} bytes ({os.path.basename(path)})")
                os.replace(part, path)
                part = None
                done += got
        st.update(state="done", got=max(st["got"], st["total"]), msg="saved to " + dst)
    except Exception as e:
        st.update(state="error", msg=str(e))
        if part:
            try:
                os.remove(part)
            except OSError:
                pass


def _custom_nodes_dir():
    try:
        import folder_paths
        return folder_paths.get_folder_paths("custom_nodes")[0]
    except Exception:
        return os.path.join(COMFY, "custom_nodes")


def _run(cmd, cwd=None):
    """Run a command; raise with the end of its output when it fails."""
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode:
        raise RuntimeError((r.stderr or r.stdout).strip()[-400:] or f"exit code {r.returncode}")


def _install_pack(p):
    st = INSTALLS[p["id"]]
    dst = os.path.join(_custom_nodes_dir(), p["url"].rstrip("/").rsplit("/", 1)[1])
    if not os.path.isdir(dst):                     # a folder already there (earlier try, no restart yet) is reused
        if not shutil.which("git"):
            raise RuntimeError("git is not installed: install it (git-scm.com) or use ComfyUI Manager")
        st["msg"] = "downloading the pack (git clone)"
        _run(["git", "clone", "--depth", "1", p["url"], dst])
    req = os.path.join(dst, "requirements.txt")
    if os.path.isfile(req):
        st["msg"] = "installing its Python packages"
        pins = []
        for name in PINNED:
            try:
                pins.append(f"{name}=={importlib.metadata.version(name)}")
            except importlib.metadata.PackageNotFoundError:
                pass
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as f:
            f.write("\n".join(pins) + "\n")
        try:
            pip = ([sys.executable, "-m", "uv", "pip", "install", "--python", sys.executable]
                   if importlib.util.find_spec("uv") else [sys.executable, "-m", "pip", "install"])
            _run(pip + ["-r", req, "-c", f.name], cwd=dst)
        finally:
            os.remove(f.name)
    st.update(state="done", msg="installed: restart ComfyUI to load it")


async def install_pack(pack_id):
    """Install one node pack from requirements.NODE_PACKS (never an arbitrary URL). The pack's install.py is not run:
    it only downloads models, which the setup check offers itself."""
    p = next((x for x in REQ.NODE_PACKS if x["id"] == pack_id), None)
    if not p:
        raise ValueError("unknown node pack")
    if INSTALLS.get(pack_id, {}).get("state") in ("queued", "running", "done"):
        return
    st = INSTALLS[pack_id] = {"state": "queued", "msg": "waiting for the other install"}
    async with _install_lock:                      # two pip runs at once would fight over the same environment
        st.update(state="running", msg="starting")
        try:
            await asyncio.to_thread(_install_pack, p)
        except Exception as e:
            st.update(state="error", msg=str(e))
