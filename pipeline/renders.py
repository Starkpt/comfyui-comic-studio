"""Layer render files in output/comic_studio/layers: which ones a project still uses, and deleting the rest
(BACKLOG 10). A picture counts as used when any project file names it: bank/projects/*.json, the trash folder included
(a trashed project can be restored). Only this one folder is ever touched: its pictures are made for layers and are
referenced by projects only (layer images and their versions)."""
import os
import re
import time
import glob
from urllib.parse import urlparse, parse_qs

from paths import COMFY, BANK_ROOT

SUBFOLDER = "comic_studio/layers"
try:                                # inside ComfyUI: its real output folder (--output-directory)
    import folder_paths
    _OUT = folder_paths.get_output_directory()
except Exception:
    _OUT = os.path.join(COMFY, "output")
LAYERS = os.path.join(_OUT, "comic_studio", "layers")
PROJECTS = os.path.join(BANK_ROOT, "projects")
KEEP = ("starter_",)               # first-run starter renders (firstrun.py copies them here): never cleaned
MIN_AGE_S = 3600                    # the cleaner skips newer files: a render may not be saved into its project yet


def _project_texts():
    out = {}
    for f in glob.glob(os.path.join(PROJECTS, "*.json")) + glob.glob(os.path.join(PROJECTS, "_trash", "*.json")):
        try:
            out[f] = open(f, encoding="utf-8").read()
        except OSError:
            continue
    return out


def _used_in(name, texts):
    """Project files that name this picture (filename= in a /view URL, or a quoted / path-joined file name)."""
    pat = re.compile(r"(?:^|[=\"'/\\]|%5C|%2F)" + re.escape(name) + r"(?![\w.-])", re.I)
    return [os.path.splitext(os.path.basename(f))[0] + (" (trash)" if os.sep + "_trash" + os.sep in f else "")
            for f, t in texts.items() if pat.search(t)]


def file_of(url):
    """A /view URL -> the file name when it is a layer render (comic_studio/layers), else None."""
    q = parse_qs(urlparse(url or "").query)
    name, sub = (q.get("filename") or [""])[0], (q.get("subfolder") or [""])[0].replace("\\", "/").strip("/")
    if (q.get("type") or ["output"])[0] != "output" or sub != SUBFOLDER:
        return None
    if not name or os.path.basename(name) != name:
        return None
    return name


def delete_unused(urls):
    """Delete the layer pictures behind these URLs that no project uses any more.
    -> {deleted: [name], kept: [{name, used_by: [project]}], skipped: [url]} (skipped = not a layer render)."""
    texts, out = _project_texts(), {"deleted": [], "kept": [], "skipped": []}
    for u in urls or []:
        name = file_of(u)
        path = name and os.path.join(LAYERS, name)
        if not name or not os.path.isfile(path) or name.startswith(KEEP):
            out["skipped"].append(u)
            continue
        used = _used_in(name, texts)
        if used:
            out["kept"].append({"name": name, "used_by": used})
            continue
        os.remove(path)
        out["deleted"].append(name)
    return out


def unused(min_age_s=MIN_AGE_S):
    """Layer pictures no project uses, older than min_age_s. -> {files: [name], bytes, total}."""
    texts, now, files, size = _project_texts(), time.time(), [], 0
    names = sorted(os.listdir(LAYERS)) if os.path.isdir(LAYERS) else []
    blob = "\n".join(texts.values())
    for n in names:
        p = os.path.join(LAYERS, n)
        if not os.path.isfile(p) or n.startswith(KEEP) or now - os.path.getmtime(p) < min_age_s:
            continue
        if n not in blob or not _used_in(n, texts):           # quick substring test first, exact test only on hits
            files.append(n); size += os.path.getsize(p)
    return {"files": files, "bytes": size, "total": len(names)}


def clean(min_age_s=MIN_AGE_S):
    """Delete every unused layer picture (see unused()). -> {deleted, bytes}."""
    u = unused(min_age_s)
    for n in u["files"]:
        try:
            os.remove(os.path.join(LAYERS, n))
        except OSError:
            pass
    return {"deleted": len(u["files"]), "bytes": u["bytes"]}
