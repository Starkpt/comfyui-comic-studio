"""360 panorama locations (BACKLOG 45, tested 2026-12-06 in output/comic_studio/tests/2026-12-06_turn_lora/).

One equirectangular picture holds every wall of a place: Qwen-Image 2512 + the Qwen 360 Diffusion LoRA render it once
(~5 min on 8 GB), then any camera view is cut out of it by plain math (cut_view: yaw / pitch / fov), so all views show
the same room. The cut views are photo-like and soft; restyle_graph repaints them with Illustrious (img2img at 0.6 +
the lineart ControlNet holding the layout: 0.75 starts inventing furniture).
The camera stands at the panorama's centre: views can look anywhere but not walk around (small moves: reproject.py).
"""
import os
import re

import numpy as np
from PIL import Image

MODELS = {
    "unet": "qwen-image-2512-Q4_K_S.gguf",
    "lora": "qwen/qwen-360-diffusion-2512-int8-bf16-v2.safetensors",       # MIT, ProGamerGov
    "clip": "qwen_2.5_vl_7b_fp8_scaled.safetensors",
    "vae": "qwen_image_vae.safetensors",
}
SIZE = (2048, 1024)                      # what the LoRA was trained at
TRIGGER = "360 degree panorama with equirectangular projection"
CAMERA_H = 1.6                           # metres; panoramas are shot at about eye height
ASPECTS = {"landscape": (1216, 912), "wide": (1344, 768), "portrait": (912, 1216), "square": (1024, 1024)}


def _plain(tags):
    """Illustrious tag list -> plain words for Qwen: drop weights "(x:1.2)" and escapes."""
    t = re.sub(r"\(([^():]+):[\d.]+\)", r"\1", tags or "")
    t = t.replace("\\(", "(").replace("\\)", ")").replace("(", "").replace(")", "")
    return ", ".join(x.strip() for x in t.split(",") if x.strip() and x.strip() not in ("scenery", "no humans"))


def missing():
    """Model files not installed yet (names), [] when the panorama render can run."""
    try:
        import folder_paths as fp
    except ImportError:
        return []
    out = []
    if not fp.get_full_path("unet", MODELS["unet"]) and not fp.get_full_path("diffusion_models", MODELS["unet"]):
        out.append(MODELS["unet"])
    if not fp.get_full_path("loras", MODELS["lora"].replace("/", os.sep)):
        out.append(MODELS["lora"])
    return out


def pano_graph(name, tags, notes="", seed=1, prefix="comic_studio/assets/pano", steps=20, cfg=3.0):
    """Text -> 2048x1024 equirectangular panorama (ComfyUI graph, output node "out")."""
    miss = missing()
    if miss:
        raise ValueError("the 360 panorama models are missing: " + ", ".join(miss) + " (Setup check, optional models)")
    pos = (f"{TRIGGER}, {_plain(tags)}" + (f". {notes.strip().rstrip('.')}" if notes and notes.strip() else "") +
           ". Seen from an open, empty spot in the middle of the place: clear floor space around the viewer, the main features "
           "(furniture, fountains, statues) stand at a distance, everything around the viewer, anime style illustration, clean lines, "
           "soft even light, no people")
    neg = "blurry, low quality, people, person, text, watermark, distorted, visible seam"
    return {
        "u": {"class_type": "UnetLoaderGGUF", "inputs": {"unet_name": MODELS["unet"]}},
        "l": {"class_type": "LoraLoaderModelOnly", "inputs": {"model": ["u", 0], "lora_name": MODELS["lora"].replace("/", os.sep),
                                                              "strength_model": 1.0}},
        "m": {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": ["l", 0], "shift": 3.1}},
        "c": {"class_type": "CLIPLoader", "inputs": {"clip_name": MODELS["clip"], "type": "qwen_image", "device": "default"}},
        "v": {"class_type": "VAELoader", "inputs": {"vae_name": MODELS["vae"]}},
        "p": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["c", 0], "text": pos}},
        "n": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["c", 0], "text": neg}},
        "e": {"class_type": "EmptySD3LatentImage", "inputs": {"width": SIZE[0], "height": SIZE[1], "batch_size": 1}},
        "k": {"class_type": "KSampler", "inputs": {"model": ["m", 0], "positive": ["p", 0], "negative": ["n", 0], "latent_image": ["e", 0],
              "seed": int(seed), "steps": steps, "cfg": cfg, "sampler_name": "euler", "scheduler": "simple", "denoise": 1.0}},
        "d": {"class_type": "VAEDecode", "inputs": {"samples": ["k", 0], "vae": ["v", 0]}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["d", 0], "filename_prefix": prefix}},
    }


def cut_view(pano, yaw=0.0, pitch=0.0, fov=80.0, size=(1216, 912)):
    """Equirectangular picture (path or PIL) -> perspective view. yaw: degrees to the right of the panorama's centre;
    pitch: degrees up (+) / down (-); fov: horizontal field of view in degrees. Bilinear, wraps around."""
    im = pano if isinstance(pano, Image.Image) else Image.open(pano)
    eq = np.asarray(im.convert("RGB")).astype(np.float32)
    h, w = eq.shape[:2]
    W, H = int(size[0]), int(size[1])
    f = (W / 2) / np.tan(np.radians(fov) / 2)
    x, y = np.meshgrid(np.arange(W) - W / 2 + 0.5, np.arange(H) - H / 2 + 0.5)
    d = np.stack([x, -y, np.full_like(x, f)], -1)
    d /= np.linalg.norm(d, axis=-1, keepdims=True)
    p, ya = np.radians(pitch), np.radians(yaw)
    Rx = np.array([[1, 0, 0], [0, np.cos(p), np.sin(p)], [0, -np.sin(p), np.cos(p)]])
    Ry = np.array([[np.cos(ya), 0, np.sin(ya)], [0, 1, 0], [-np.sin(ya), 0, np.cos(ya)]])
    d = d @ (Ry @ Rx).T
    lon, lat = np.arctan2(d[..., 0], d[..., 2]), np.arcsin(np.clip(d[..., 1], -1, 1))
    u = ((lon / (2 * np.pi) + 0.5) * w) % w
    v = np.clip((0.5 - lat / np.pi) * h, 0, h - 1.001)
    u0, v0 = np.floor(u).astype(int), np.floor(v).astype(int)
    du, dv = (u - u0)[..., None], (v - v0)[..., None]
    u1, v1 = (u0 + 1) % w, np.minimum(v0 + 1, h - 1)
    out = (eq[v0, u0] * (1 - du) * (1 - dv) + eq[v0, u1] * du * (1 - dv) + eq[v1, u0] * (1 - du) * dv + eq[v1, u1] * du * dv)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def view_camera(pitch, fov, size):
    """Camera of a cut view -> {horizon_y (pixels), fov_v (degrees), height_m}. The horizon is exact: the panorama's
    eye level projected through the view's tilt."""
    W, H = size
    f = (W / 2) / np.tan(np.radians(fov) / 2)
    return {"horizon_y": float(H / 2 + f * np.tan(np.radians(pitch))),     # looking down (pitch < 0) moves it up
            "fov_v": float(np.degrees(2 * np.arctan((H / 2) / f))), "height_m": CAMERA_H}


def restyle_graph(image, tags, quality_pos, quality_neg, seed=1, denoise=0.6, prefix="comic_studio/assets/pano_view"):
    """A cut view (file in input/) -> Illustrious picture in the app's style, same layout (lineart ControlNet)."""
    return {
        "set": {"class_type": "ComicPanelSettings", "inputs": {"aspect": "portrait"}},
        "ck": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ["set", 0]}},
        "cl": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["ck", 1], "stop_at_clip_layer": ["set", 7]}},
        "im": {"class_type": "LoadImage", "inputs": {"image": image}},
        "po": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text":
               f"{quality_pos}, {tags}, scenery, no humans, anime screencap, clean lineart, detailed background"}},
        "ne": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["cl", 0], "text":
               f"{quality_neg}, photorealistic, realistic, photo, 3d, render, 1girl, 1boy, people"}},
        "la": {"class_type": "LineartStandardPreprocessor", "inputs": {"image": ["im", 0], "guassian_sigma": 6.0,
               "intensity_threshold": 8, "resolution": 1024}},
        "cn1": {"class_type": "ControlNetLoader", "inputs": {"control_net_name": "noob_lineart_anime_fp16.safetensors"}},
        "cn": {"class_type": "ControlNetApplyAdvanced", "inputs": {"positive": ["po", 0], "negative": ["ne", 0], "control_net": ["cn1", 0],
               "image": ["la", 0], "strength": 0.7, "start_percent": 0.0, "end_percent": 0.8, "vae": ["ck", 2]}},
        "en": {"class_type": "VAEEncode", "inputs": {"pixels": ["im", 0], "vae": ["ck", 2]}},
        "ks": {"class_type": "KSampler", "inputs": {"model": ["ck", 0], "positive": ["cn", 0], "negative": ["cn", 1],
               "latent_image": ["en", 0], "seed": int(seed), "steps": ["set", 3], "cfg": ["set", 4], "sampler_name": ["set", 5],
               "scheduler": ["set", 6], "denoise": float(denoise)}},
        "de": {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["ck", 2]}},
        "out": {"class_type": "SaveImage", "inputs": {"images": ["de", 0], "filename_prefix": prefix}},
    }
