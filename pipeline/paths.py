"""Where things are, for the server and for the command-line scripts alike.

COMFY      the ComfyUI folder (main.py, input/, output/, models/, user/)
BANK_ROOT  the user's Comic Studio data: <ComfyUI>/user/comic_bank (characters, locations, assets, projects, poses...)
PACK       this node pack (ComfyUI-ComicBank), PIPELINE = its pipeline/ folder (these scripts)

Overrides: environment variables COMFYUI_ROOT and COMIC_BANK.
"""
import os

PIPELINE = os.path.dirname(os.path.abspath(__file__))
PACK = os.path.dirname(PIPELINE)


def _is_comfy(d):
    return os.path.isfile(os.path.join(d, "main.py")) and os.path.isfile(os.path.join(d, "folder_paths.py"))


def _find_comfy():
    if os.environ.get("COMFYUI_ROOT"):
        return os.path.abspath(os.environ["COMFYUI_ROOT"])
    try:                                    # inside ComfyUI: ask it
        import folder_paths
        return os.path.dirname(os.path.abspath(folder_paths.__file__))
    except Exception:
        pass
    # command line: walk up from this file (custom_nodes/<pack>/pipeline), its real location (a repo inside the
    # ComfyUI folder, linked in) and the working folder
    for start in (PIPELINE, os.path.realpath(PIPELINE), os.getcwd()):
        d = start
        for _ in range(8):
            if _is_comfy(d):
                return d
            p = os.path.dirname(d)
            if p == d:
                break
            d = p
    raise RuntimeError("ComfyUI folder not found: set the COMFYUI_ROOT environment variable")


COMFY = _find_comfy()
def _user_dir():
    try:                                    # inside the server: ComfyUI's user directory (honours --user-directory)
        import folder_paths
        return folder_paths.get_user_directory()
    except Exception:                       # command line scripts
        return os.path.join(COMFY, "user")


BANK_ROOT = os.path.abspath(os.environ.get("COMIC_BANK") or os.path.join(_user_dir(), "comic_bank"))
INPUT_DIR = os.path.join(COMFY, "input")
