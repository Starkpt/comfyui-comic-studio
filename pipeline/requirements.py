"""What Comic Studio needs besides itself: node packs (checked through the node types the server has loaded) and
models (checked in ComfyUI's model folders; firstrun.py downloads them on request). Keep in step with
docs/custom_nodes.md and docs/models.md."""

NODE_PACKS = [
    {"id": "impact-pack", "name": "ComfyUI Impact Pack", "url": "https://github.com/ltdrdata/ComfyUI-Impact-Pack",
     "nodes": ["FaceDetailer", "DetailerForEach", "BboxDetectorSEGS", "ImpactSegsAndMask", "SegmDetectorCombined_v2"],
     "for": "face and hand detail passes, person masks"},
    {"id": "impact-subpack", "name": "ComfyUI Impact Subpack", "url": "https://github.com/ltdrdata/ComfyUI-Impact-Subpack",
     "nodes": ["UltralyticsDetectorProvider"], "for": "face, hand and person detectors"},
    {"id": "controlnet-aux", "name": "ComfyUI ControlNet Auxiliary Preprocessors", "url": "https://github.com/Fannovel16/comfyui_controlnet_aux",
     "nodes": ["DWPreprocessor", "DepthAnythingV2Preprocessor", "LineartStandardPreprocessor"],
     "for": "pose from picture, depth maps (floor, new camera angles), line art"},
    {"id": "gguf", "name": "ComfyUI-GGUF", "url": "https://github.com/city96/ComfyUI-GGUF",
     "nodes": ["UnetLoaderGGUF"], "for": "the quantized Qwen-Image-Edit model (fits 8 GB)"},
]


def missing_node_packs(loaded_node_types):
    """loaded_node_types: the server's node type names (nodes.NODE_CLASS_MAPPINGS keys). -> packs with a missing node."""
    have = set(loaded_node_types)
    out = []
    for p in NODE_PACKS:
        miss = [n for n in p["nodes"] if n not in have]
        if miss:
            out.append({**p, "missing_nodes": miss})
    return out


HF = "https://huggingface.co/"
# folder: under ComfyUI/models/ (key = the folder_paths name when it differs). file: the name the app uses.
# url: direct download (None = manual). page: opens in the browser when there is no url or its download fails.
# need: "required" | "training" | "optional". "project" = the file name comes from bank/project.yaml.
# root "aux": the folder is under the ControlNet Aux pack's model folder (its ckpts/, where the pack looks first)
# instead of ComfyUI/models/. files: a model made of several files; "file" is then its folder, present when all are.
MODELS = [
    {"id": "checkpoint", "folder": "checkpoints", "file": "Diving-Illustrious Anime_v13+VAE.safetensors", "gb": 6.6,
     "project": "generation.checkpoint", "need": "required",
     # Civitai, model version 2161441: downloads without login today; the uploader can require one, then "page" is the
     # way (the browser, logged in), and the setup check says so
     "url": "https://civitai.com/api/download/models/2161441", "page": "https://civitai.com/api/download/models/2161441",
     "for": "every character, location and panel render (any Illustrious/NoobAI checkpoint works: set it in project.yaml)"},
    {"id": "training_base", "folder": "checkpoints", "file": "NoobAI-XL-v1.1.safetensors", "gb": 6.8,
     "project": "generation.training_base", "need": "training",
     "url": HF + "Laxhar/noobai-XL-1.1/resolve/main/NoobAI-XL-v1.1.safetensors", "for": "LoRA training base"},
    {"id": "cn_openpose", "folder": "controlnet", "file": "noob_openpose_pre.safetensors", "gb": 2.5, "need": "required",
     "url": HF + "Laxhar/noob_openpose/resolve/main/openpose_pre.safetensors", "for": "poses (characters, pose gallery)"},
    {"id": "cn_lineart", "folder": "controlnet", "file": "noob_lineart_anime_fp16.safetensors", "gb": 2.5, "need": "required",
     "url": HF + "Eugeoter/noob-sdxl-controlnet-lineart_anime/resolve/main/diffusion_pytorch_model.fp16.safetensors",
     "for": "location variants, picture as view"},
    {"id": "qwen_unet", "folder": "unet", "key": "diffusion_models", "file": "qwen-image-edit-2511-Q4_K_S.gguf", "gb": 12.0,
     "need": "required", "url": HF + "unsloth/Qwen-Image-Edit-2511-GGUF/resolve/main/qwen-image-edit-2511-Q4_K_S.gguf",
     "for": "Qwen edits: compose, edit by instruction, new camera angles, left/right repaint"},
    {"id": "qwen_clip", "folder": "text_encoders", "file": "qwen_2.5_vl_7b_fp8_scaled.safetensors", "gb": 9.4, "need": "required",
     "url": HF + "Comfy-Org/Qwen-Image/resolve/main/split_files/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors",
     "for": "Qwen edits (text encoder)"},
    {"id": "qwen_vae", "folder": "vae", "file": "qwen_image_vae.safetensors", "gb": 0.25, "need": "required",
     "url": HF + "Comfy-Org/Qwen-Image/resolve/main/split_files/vae/qwen_image_vae.safetensors", "for": "Qwen edits (VAE)"},
    {"id": "qwen_light4", "folder": "loras", "file": "qwen/Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors", "gb": 0.85,
     "need": "required", "url": HF + "lightx2v/Qwen-Image-Edit-2511-Lightning/resolve/main/Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors",
     "for": "fast Qwen edits (4 steps)"},
    {"id": "qwen_light8", "folder": "loras", "file": "qwen/Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors", "gb": 0.85,
     "need": "required", "url": HF + "lightx2v/Qwen-Image-Edit-2511-Lightning/resolve/main/Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors",
     "for": "Qwen edits (8 steps, the default)"},
    {"id": "qwen_angles", "folder": "loras", "file": "qwen/qwen-image-edit-2511-multiple-angles-lora.safetensors", "gb": 0.3,
     "need": "optional", "url": HF + "fal/Qwen-Image-Edit-2511-Multiple-Angles-LoRA/resolve/main/qwen-image-edit-2511-multiple-angles-lora.safetensors",
     "for": "Camera > Turn this render (Multiple Angles LoRA, Apache-2.0)"},
    {"id": "pano_unet", "folder": "unet", "key": "diffusion_models", "file": "qwen-image-2512-Q4_K_S.gguf", "gb": 12.3,
     "need": "optional", "url": HF + "unsloth/Qwen-Image-2512-GGUF/resolve/main/qwen-image-2512-Q4_K_S.gguf",
     "for": "Locations: 360° panorama render (Qwen-Image 2512)"},
    {"id": "pano_lora", "folder": "loras", "file": "qwen/qwen-360-diffusion-2512-int8-bf16-v2.safetensors", "gb": 0.76,
     "need": "optional", "url": HF + "ProGamerGov/qwen-360-diffusion/resolve/main/qwen-360-diffusion-2512-int8-bf16-v2.safetensors",
     "for": "Locations: 360° panorama render (Qwen 360 Diffusion LoRA, MIT)"},
    {"id": "upscale", "folder": "upscale_models", "file": "4x-AnimeSharp.safetensors", "gb": 0.03, "project": "upscale_model",
     "need": "required", "url": HF + "Kim2091/AnimeSharp/resolve/main/4x-AnimeSharp.safetensors", "for": "Make Panel upscale"},
    {"id": "birefnet", "folder": "background_removal", "file": "birefnet-matting.safetensors", "gb": 0.45, "need": "required",
     "url": HF + "ZhengPeng7/BiRefNet_HR-matting/resolve/main/model.safetensors", "for": "character / creature cut-outs"},
    {"id": "yolo_face", "folder": "ultralytics/bbox", "file": "face_yolov8m.pt", "gb": 0.05, "need": "required",
     "url": HF + "Bingsu/adetailer/resolve/main/face_yolov8m.pt", "for": "face detail pass"},
    {"id": "yolo_hand", "folder": "ultralytics/bbox", "file": "hand_yolov8s.pt", "gb": 0.02, "need": "required",
     "url": HF + "Bingsu/adetailer/resolve/main/hand_yolov8s.pt", "for": "hand detail pass"},
    {"id": "yolo_person", "folder": "ultralytics/segm", "file": "person_yolov8m-seg.pt", "gb": 0.05, "need": "required",
     "url": HF + "Bingsu/adetailer/resolve/main/person_yolov8m-seg.pt", "for": "person masks (compose, effect lines, crowds)"},
    # the ControlNet Aux pack downloads these itself on first use; listed so they can be fetched up front
    {"id": "aux_dwpose", "root": "aux", "folder": "hr16/DWPose-TorchScript-BatchSize5", "file": "dw-ll_ucoco_384_bs5.torchscript.pt",
     "gb": 0.14, "need": "required", "url": HF + "hr16/DWPose-TorchScript-BatchSize5/resolve/main/dw-ll_ucoco_384_bs5.torchscript.pt",
     "for": "pose from picture, pose library (DWPose)"},
    {"id": "aux_yolox", "root": "aux", "folder": "yzd-v/DWPose", "file": "yolox_l.onnx", "gb": 0.22, "need": "required",
     "url": HF + "yzd-v/DWPose/resolve/main/yolox_l.onnx", "for": "pose from picture (person finder for DWPose)"},
    {"id": "aux_depth", "root": "aux", "folder": "depth-anything/Depth-Anything-V2-Small", "file": "depth_anything_v2_vits.pth",
     "gb": 0.1, "need": "required", "url": HF + "depth-anything/Depth-Anything-V2-Small/resolve/main/depth_anything_v2_vits.pth",
     "for": "depth maps (floor, walls, new camera angles)"},
    {"id": "oneformer", "folder": "oneformer", "file": "oneformer_ade20k_swin_large", "gb": 0.88, "need": "optional",
     "url": HF + "shi-labs/oneformer_ade20k_swin_large/resolve/main/pytorch_model.bin",
     "files": [{"file": f, "url": HF + "shi-labs/oneformer_ade20k_swin_large/resolve/main/" + f} for f in
               ["config.json", "preprocessor_config.json", "tokenizer_config.json", "special_tokens_map.json", "vocab.json",
                "merges.txt", "pytorch_model.bin"]],
     "for": "object recognition in locations (furniture, doors, windows: hiding people behind objects)"},
]
