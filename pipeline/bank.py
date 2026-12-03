"""Thin wrapper: the bank logic lives in the Comic Bank node pack (custom_nodes/ComfyUI-ComicBank/bank_core.py),
so the nodes and these command-line tools always build identical prompts."""
import importlib.util, os

_core = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "bank_core.py")   # the pack's bank_core.py
_spec = importlib.util.spec_from_file_location("comic_bank_core", _core)
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)

Bank, BankError, split, dedupe = _mod.Bank, _mod.BankError, _mod.split, _mod.dedupe
