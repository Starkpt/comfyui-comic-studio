"""Character LoRA training with ComfyUI's built-in trainer (TrainLoraNode), driven by the comic bank.

Usage:
  python train.py stage <character_id> [--variant V]           # copy dataset/<variant>/ (png + txt) to input/comic_train/<id>/
  python train.py queue <character_id> [--steps 1600] [--rank 16] [--lr 1e-4] [--tag v1] [--smoke]
  python train.py install <character_id> <output/loras/... .safetensors> [--tag v1]   # copy into models/loras/characters/

Memory: ComfyUI 0.46's dynamic VRAM loader runs out of memory when training (12+ GB on an 8 GB card), so training goes
to a second server started from this install with dynamic VRAM off:
  COMIC_TRAIN_EPS_LOSS=1 .venv/Scripts/python.exe main.py --port 8189 --listen 127.0.0.1 --disable-dynamic-vram --disable-auto-launch --output-directory output
  then queue with --offload --depth 3 (fits 8 GB, ~2.3 s/step).
COMIC_TRAIN_EPS_LOSS=1 turns on custom_nodes/ComfyUI-ComicBank/train_patch.py, which fixes two trainer bugs in 0.46
(bucket mode trains on unscaled latents; x0 loss ignores low-noise steps). Without it LoRAs come out "fried" (v1/v2).
Healthy loss with the patch: roughly 0.005-0.3.
Base model: project.yaml generation.training_base (NoobAI-XL v1.1), so the LoRA works on Illustrious/NoobAI merges.
Images of different sizes are bucketed by resolution. Output: output/loras/<id>_<variant>_<tag>_<steps>_steps... and a
loss graph in output/loss_graphs/.
"""
import argparse, os, shutil, sys

sys.path.insert(0, os.path.dirname(__file__))
from bank import Bank
from creator import BANK_ROOT, queue

from paths import COMFY as ROOT  # noqa: E402


def graph(b, cid, folder, steps, rank, lr, prefix, seed=42, offload=False, depth=1, lora_dtype="fp32"):
    g = b.project["generation"]
    return {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": g["training_base"]}},
        "2": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["1", 1], "stop_at_clip_layer": -g["clip_skip"]}},
        "3": {"class_type": "LoadImageTextDataSetFromFolder", "inputs": {"folder": folder}},
        "4": {"class_type": "MakeTrainingDataset", "inputs": {"images": ["3", 0], "vae": ["1", 2], "clip": ["2", 0],
                                                              "texts": ["3", 1]}},
        "5": {"class_type": "ResolutionBucket", "inputs": {"latents": ["4", 0], "conditioning": ["4", 1]}},
        "6": {"class_type": "TrainLoraNode", "inputs": {
            "model": ["1", 0], "latents": ["5", 0], "positive": ["5", 1], "batch_size": 1,
            "grad_accumulation_steps": 1, "steps": steps, "learning_rate": lr, "rank": rank, "optimizer": "AdamW",
            "loss_function": "MSE", "seed": seed, "training_dtype": "bf16", "lora_dtype": lora_dtype,
            "quantized_backward": False, "algorithm": "LoRA", "gradient_checkpointing": True, "checkpoint_depth": depth,
            "offloading": offload, "existing_lora": "[None]", "bucket_mode": True, "bypass_mode": False}},
        "7": {"class_type": "SaveLoRA", "inputs": {"lora": ["6", 0], "prefix": prefix, "steps": ["6", 2]}},
        "8": {"class_type": "LossGraphNode", "inputs": {"loss": ["6", 1], "filename_prefix": prefix.replace("loras/", "loss_graphs/")}},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["stage", "queue", "install"])
    ap.add_argument("character")
    ap.add_argument("file", nargs="?")
    ap.add_argument("--variant")
    ap.add_argument("--steps", type=int, default=1600)
    ap.add_argument("--rank", type=int, default=16)
    ap.add_argument("--lr", type=float, default=1e-4)
    ap.add_argument("--tag", default="v1")
    ap.add_argument("--server", default="http://127.0.0.1:8189",
                    help="training server: a second ComfyUI started with --disable-dynamic-vram (see notes)")
    ap.add_argument("--depth", type=int, default=1, help="gradient checkpointing depth 1-5 (higher = less VRAM)")
    ap.add_argument("--offload", action="store_true", help="offload weights to CPU (slower, for out-of-memory errors)")
    ap.add_argument("--smoke", action="store_true", help="10-step run to check memory and wiring")
    a = ap.parse_args()
    b = Bank(BANK_ROOT)
    c = b.character(a.character)
    vname = a.variant or c["variants"]["default"]
    v = c["variants"][vname]
    train_dir = os.path.join(ROOT, "input", "comic_train", a.character)
    if a.mode == "stage":
        src = os.path.join(BANK_ROOT, "characters", a.character, v.get("dataset") or f"dataset/{vname}/")
        if os.path.isdir(train_dir):
            shutil.rmtree(train_dir)
        os.makedirs(train_dir)
        files = [f for f in os.listdir(src) if f.lower().endswith((".png", ".jpg", ".webp", ".txt"))]
        for f in files:
            shutil.copy2(os.path.join(src, f), train_dir)
        imgs = [f for f in files if not f.endswith(".txt")]
        missing = [f for f in imgs if os.path.splitext(f)[0] + ".txt" not in files]
        print(f"staged {len(imgs)} images to input/comic_train/{a.character}", f"(no caption: {missing})" if missing else "")
    elif a.mode == "queue":
        steps = 10 if a.smoke else a.steps
        prefix = f"loras/{a.character}_{vname}_{a.tag}" + ("_smoke" if a.smoke else "")
        import json, urllib.request, creator               # unload models on both servers: training needs the whole GPU
        for srv in {"http://127.0.0.1:8188", a.server}:
            try:
                urllib.request.urlopen(urllib.request.Request(f"{srv}/free", data=json.dumps(
                    {"unload_models": True, "free_memory": True}).encode(), headers={"Content-Type": "application/json"}))
            except OSError:
                pass
        creator.URL = a.server
        r = queue(graph(b, a.character, f"comic_train/{a.character}", steps, a.rank, a.lr, prefix, offload=a.offload, depth=a.depth))
        print(prefix, steps, "steps:", r.get("node_errors") or "queued")
    elif a.mode == "install":
        dst = os.path.join(ROOT, "models", "loras", "characters", f"{a.character}_{vname}_{a.tag}.safetensors")
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy2(a.file, dst)
        print("installed", dst, "- set the variant's lora.status to trained (and lora.file if the tag changed)")


if __name__ == "__main__":
    main()
