# Comic Studio for ComfyUI

A comic and manga panel app that runs inside ComfyUI. Build a panel the way you would in a layer-based editor: place
your characters on a location, pick poses, render, compose, then lay the panels out on a page. ComfyUI does all the
rendering in the background; you never touch a node graph.

**Open it:** start ComfyUI, then go to `http://127.0.0.1:8188/comic` (or use **Comic Studio → Open Comic Studio** in
ComfyUI's top menu).

## What it does

- **Panel mode**: layers for characters, pairs, crowds, creatures and the location plate. Characters stand on the
  real floor of the location and are sized by their height in metres and their distance from the camera.
- **Consistent characters**: a character bank (look, outfits, items, LoRA), per-character detail passes, and
  edits by instruction (Qwen-Image-Edit) for outfit, expression and pose changes.
- **Locations**: recurring places with several views, lightings, a detected floor, and new camera angles of the same
  room (depth re-projection plus Qwen to fill in the new areas).
- **Poses**: a pose gallery with sample pictures, pose from any picture (DWPose), and **Create → Pose** (describe a
  pose, adjust one by instruction, or drag the joints of a skeleton).
- **Assets**: step-by-step creators for characters, creatures, clothing, accessories, objects and locations, with
  reference renders, turnaround sheets and **character LoRA training** from inside the app.
- **Make Panel**: composes everything, blends edges, adds contact shadows, upscales 2x and re-details faces and hands.
- **Finishing**: fix an area (inpaint), black & white manga screentone, focus and speed lines.
- **Page mode**: page sizes, layouts, frames, speech bubbles, reading direction, B&W pages, PNG export.

Full manual: [docs/USER_MANUAL.md](docs/USER_MANUAL.md) (also in the app under **Documentation**).

## Requirements

- ComfyUI 0.46 or newer (Desktop or portable). Tested on Windows with an RTX 3070 (8 GB VRAM) and 16 GB RAM;
  32 GB RAM is recommended for the Qwen edits.
- Node packs: [Impact Pack](https://github.com/ltdrdata/ComfyUI-Impact-Pack),
  [Impact Subpack](https://github.com/ltdrdata/ComfyUI-Impact-Subpack),
  [ControlNet Aux](https://github.com/Fannovel16/comfyui_controlnet_aux), [ComfyUI-GGUF](https://github.com/city96/ComfyUI-GGUF).
- Models, about 35 GB, plus 7 GB for LoRA training: an Illustrious/NoobAI checkpoint, NoobAI OpenPose and lineart
  ControlNets, Qwen-Image-Edit 2511 (GGUF Q4) with its text encoder, VAE and Lightning LoRAs, 4x-AnimeSharp, BiRefNet
  and the adetailer YOLO detectors.

You don't need to collect these by hand. On first start, **Documentation → Setup check** lists what's missing and
downloads the models into the right folders. The checkpoint comes from Civitai, so it opens in your browser instead.

## Install

1. ComfyUI Manager: search for **Comic Studio** and install. Or clone this repository into `ComfyUI/custom_nodes/`
   and run `pip install -r requirements.txt` with ComfyUI's Python.
2. Install the node packs above (Manager → Install Missing Custom Nodes does not see them, as the app builds its graphs
   itself; the Setup check lists them).
3. Restart ComfyUI, open `/comic`, run the Setup check.

Your data (characters, locations, poses, projects) lives in `ComfyUI/user/comic_bank/` and is created with starter
content on first start. Renders go to `ComfyUI/output/comic_studio/`.

## License

See [LICENSE](LICENSE). The models are not part of this repository and keep their own licenses.
