"""Qwen-Image-Edit 2511 (GGUF) edit job, following the official ComfyUI 2511 template.

Usage:
  python qwen_edit.py "<instruction>" <image1> [--image2 X] [--image3 X] [--prefix P] [--seed N]
                      [--steps 4|8|N] [--no-lightning] [--megapixels 1.0]
Images are paths relative to ComfyUI's input/ folder. image1 is the image being edited.
"""
import argparse, os, sys

sys.path.insert(0, os.path.dirname(__file__))
from creator import queue

QWEN = {
    "unet_gguf": "qwen-image-edit-2511-Q4_K_S.gguf",
    "clip": "qwen_2.5_vl_7b_fp8_scaled.safetensors",
    "vae": "qwen_image_vae.safetensors",
    "lightning": {4: "qwen/Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors",
                  8: "qwen/Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors"},
    "shift": 3.1,
    "angles": "qwen/qwen-image-edit-2511-multiple-angles-lora.safetensors",   # fal, Apache-2.0: "<sks> <az> <el> <dist>"
}


def edit_graph(prompt, image1, image2=None, image3=None, prefix="comic_edit/edit", seed=1, steps=4,
               lightning=True, negative="", ids="", size=None, loras=None):
    """size: (w, h) to edit at instead of Qwen's preferred size (use for edits that must line up with the input).
    prompt / image1 / image2 / image3 may be plain values (file names in input/, text) or links [node_id, slot]
    from a bigger graph. `ids` prefixes this block's node ids so it can be merged into another graph.
    loras: [(file in models/loras, strength)] chained after Lightning (e.g. the multiple-angles LoRA)."""
    k = lambda n: f"{ids}{n}"
    is_link = lambda v: isinstance(v, list) and len(v) == 2
    G = {
        k(1): {"class_type": "UnetLoaderGGUF", "inputs": {"unet_name": QWEN["unet_gguf"]}},
        k(2): {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": [k(1), 0], "shift": QWEN["shift"]}},
        k(3): {"class_type": "CFGNorm", "inputs": {"model": [k(2), 0], "strength": 1.0}},
        k(5): {"class_type": "CLIPLoader", "inputs": {"clip_name": QWEN["clip"], "type": "qwen_image", "device": "default"}},
        k(6): {"class_type": "VAELoader", "inputs": {"vae_name": QWEN["vae"]}},
    }
    if is_link(image1):
        src1 = image1
    else:
        G[k(10)] = {"class_type": "LoadImage", "inputs": {"image": image1}}
        src1 = [k(10), 0]
    if size:      # exact (w, h), multiples of 16: keeps image 1's framing so the result lines up with it again
        G[k(11)] = {"class_type": "ImageScale", "inputs": {"image": src1, "upscale_method": "lanczos", "width": int(size[0]),
                                                           "height": int(size[1]), "crop": "disabled"}}
    else:
        G[k(11)] = {"class_type": "FluxKontextImageScale", "inputs": {"image": src1}}
    model = [k(3), 0]
    if lightning:
        # ComfyUI lists subfolder models with the OS separator (backslash on Windows)
        G[k(4)] = {"class_type": "LoraLoaderModelOnly", "inputs": {"model": [k(3), 0], "lora_name": QWEN["lightning"][steps].replace("/", os.sep),
                                                                   "strength_model": 1.0}}
        model = [k(4), 0]
    for i, (name, w) in enumerate(loras or []):
        G[k(f"l{i}")] = {"class_type": "LoraLoaderModelOnly", "inputs": {"model": model, "lora_name": name.replace("/", os.sep),
                                                                       "strength_model": float(w)}}
        model = [k(f"l{i}"), 0]
    enc = {"clip": [k(5), 0], "vae": [k(6), 0], "image1": [k(11), 0]}
    for slot, img, nid in (("image2", image2, k(12)), ("image3", image3, k(13))):
        if is_link(img):
            enc[slot] = img
        elif img:
            G[nid] = {"class_type": "LoadImage", "inputs": {"image": img}}
            enc[slot] = [nid, 0]
    G.update({
        k(20): {"class_type": "TextEncodeQwenImageEditPlus", "inputs": {**enc, "prompt": prompt}},
        k(21): {"class_type": "TextEncodeQwenImageEditPlus", "inputs": {**enc, "prompt": negative}},
        k(22): {"class_type": "FluxKontextMultiReferenceLatentMethod", "inputs": {"conditioning": [k(20), 0], "reference_latents_method": "index_timestep_zero"}},
        k(23): {"class_type": "FluxKontextMultiReferenceLatentMethod", "inputs": {"conditioning": [k(21), 0], "reference_latents_method": "index_timestep_zero"}},
        k(30): {"class_type": "VAEEncode", "inputs": {"pixels": [k(11), 0], "vae": [k(6), 0]}},
        k(31): {"class_type": "KSampler", "inputs": {
            "model": model, "positive": [k(22), 0], "negative": [k(23), 0], "latent_image": [k(30), 0], "seed": seed,
            "steps": steps if lightning else 40, "cfg": 1.0 if lightning else 3.0, "sampler_name": "euler",
            "scheduler": "simple", "denoise": 1.0}},
        k(32): {"class_type": "VAEDecode", "inputs": {"samples": [k(31), 0], "vae": [k(6), 0]}},
        k(33): {"class_type": "SaveImage", "inputs": {"images": [k(32), 0], "filename_prefix": prefix}},
    })
    return G


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("prompt"); ap.add_argument("image1")
    ap.add_argument("--image2"); ap.add_argument("--image3")
    ap.add_argument("--prefix", default="comic_edit/edit"); ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--steps", type=int, default=4); ap.add_argument("--no-lightning", action="store_true")
    a = ap.parse_args()
    r = queue(edit_graph(a.prompt, a.image1, a.image2, a.image3, a.prefix, a.seed, a.steps, not a.no_lightning))
    print("queued", r.get("prompt_id", "")[:8], "errors:", r.get("node_errors") or "none")


if __name__ == "__main__":
    main()
