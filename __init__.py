"""ComfyUI Comic Bank: characters, items and panel settings from user/comic_bank, plus the Comic Studio app."""
from .nodes import NODE_CLASS_MAPPINGS, NODE_DISPLAY_NAME_MAPPINGS
from . import train_patch
from . import studio_nodes

train_patch.apply()     # no-op unless COMIC_TRAIN_EPS_LOSS=1 (training server only)
NODE_CLASS_MAPPINGS.update(studio_nodes.NODE_CLASS_MAPPINGS)
NODE_DISPLAY_NAME_MAPPINGS.update(studio_nodes.NODE_DISPLAY_NAME_MAPPINGS)

try:                    # Comic Studio app at http://127.0.0.1:8188/comic
    from . import studio_api  # noqa: F401
    print("[Comic Studio] open the app at /comic on this server (e.g. http://127.0.0.1:8188/comic), or ComfyUI menu > Comic Studio")
except Exception as e:
    print(f"[ComicBank] Comic Studio routes not registered: {e}")

WEB_DIRECTORY = "./web"
__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
