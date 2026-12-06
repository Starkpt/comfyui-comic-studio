# Comic Studio for ComfyUI

**A comic and manga panel app that runs inside ComfyUI.** Place your characters on a location, pick poses, render,
compose the panel and lay it out on a page, with consistent characters, outfits and places from panel to panel.
ComfyUI renders everything in the background, so you never touch a node graph.

![Page mode: a five-panel manga page](docs/images/page_mode.jpg)

**Open it:** start ComfyUI and go to `http://127.0.0.1:8188/comic`, or use **Comic Studio → Open Comic Studio** in
ComfyUI's menu. &nbsp;·&nbsp; [User manual](docs/USER_MANUAL.md) &nbsp;·&nbsp; [Report a bug](https://github.com/Starkpt/comfyui-comic-studio/issues)

Free and open source (GPL-3.0). Early release.

### What's new in 0.1.4
- **Prompt areas:** draw an area on the location (brush, rectangle or a shape with movable points) and say what goes
  there ("a potted plant", "a framed poster"). It's painted into the panel's own copy of the location, and what you
  add hides characters standing behind it like real furniture. Optional LoRA per area. New **Area** tool (A).
- **Empty panels:** a panel without a location, at any size (presets from square to wide strips), plain or with a
  background rendered from a prompt; floor, depth, walls and objects are then found like on any location.
- **Fix an area** on a finished panel: rectangle and shape tools besides the brush, and an optional LoRA.

Earlier (0.1.3): camera gizmo and Turn, 360° panorama locations, layer multi-select and Duplicate, outfits piece by
piece, sit spots, render queue.

---

## Panel mode

![Panel mode](docs/images/panel_mode.jpg)

- **Layers** for characters, pairs (two people interacting), crowds, creatures and the location plate. Move, flip,
  hide, lock, group and duplicate them; select several with Ctrl / Shift+click and move them together. Crowds can be
  split into individual people.
- **Real scale and depth.** Each location has a detected floor and horizon. Drag a character along the floor and it
  resizes with distance, and nearer characters are drawn in front automatically.
- **Camera gizmo** on every character: drag around a small figure to pick the direction (front, three-quarter,
  profile, back three-quarter, back) and the camera height. **Turn this render** keeps the exact render and moves the
  camera around it (Qwen + Multiple Angles LoRA, optional).
- **Walls and objects.** Walls are found in the depth map, so characters snap to stand against them. Furniture, doors
  and other objects are recognised and placed in depth, so a character behind a desk is hidden by it, while you drag and
  in the finished panel. **Sit spots** seat a character on a recognised chair or sofa.
- **Make Panel** composes everything, blends the edges, adds contact shadows, upscales 2× and re-details faces and
  hands with each character's own LoRA, so background characters get the same detail as the foreground.
- **Prompt areas:** draw areas on the location (brush, rectangle or shape) with their own prompt and optional LoRA;
  they're painted into this panel's copy only, and added things hide characters behind them.
- **Empty panels** at any size, plain or with a background rendered from a prompt.
- **Compose with Qwen** (optional) makes people interact naturally, e.g. "they face each other and shake hands".
- **Edit by instruction** (Qwen-Image-Edit 2511) changes an outfit, expression, item or pose while keeping identity.
- **Outfits** from the character's own outfits, or composed piece by piece with a color per piece.
- **Version history** for each character layer: pin, delete, and clean up renders no project uses.
- **Render queue** with progress and time estimates; jobs run one at a time and can be cancelled or retried.

## Characters and assets

![Character creator](docs/images/create_character.jpg)

- **Step-by-step creators** for characters (humans plus 25+ fantasy races), creatures, clothing, accessories, objects
  and locations, with drawn option tiles and the exact prompt shown as you go.
- **Library** with reference renders, turnaround sheets and face close-ups for every asset.
- **LoRA training inside the app:** build a captioned dataset from a character, train its LoRA (about 40 min on an
  8 GB card) and use it in panels automatically.

## Poses

![Pose gallery](docs/images/pose_gallery.jpg)

- **Pose gallery** with sample pictures, groups, favourites and search.
- **Pose from picture:** every person in any photo or manga page becomes a reusable pose (DWPose).
- **Create → Pose:** describe a pose in words, adjust one by instruction ("raise the left arm"), or drag the joints of
  a skeleton and preview the figure.

![Skeleton editor](docs/images/pose_editor.jpg)

## Locations, finishing and pages

- **Location bank** for recurring places, each with several views and lightings (day, evening, night...).
- **360° panorama locations:** render the whole place once (Qwen-Image 2512 + a 360 LoRA, optional), look around it
  in the browser and make views; each view is repainted in the app's style and keeps an exact horizon and camera.
- **New camera angle** of the same room: depth re-projection plus Qwen fills in the newly visible areas.
- **Fix an area** (inpaint, by brush, rectangle or shape), **black & white manga** (screentone, flat tones, ink lines), **focus and speed lines**.
- **Page mode:** page size presets, ready-made layouts, gutters and bleed, reading direction, speech, thought and
  shout bubbles, a black & white page switch, a small switchable credit mark, and PNG export at print DPI.

## Requirements

- **ComfyUI 0.46 or newer** (Desktop or portable). Built and tested on Windows with an **NVIDIA RTX 3070 (8 GB VRAM)**
  and 16 GB RAM. 32 GB RAM is recommended for the Qwen steps.
- **Node packs:** [Impact Pack](https://github.com/ltdrdata/ComfyUI-Impact-Pack),
  [Impact Subpack](https://github.com/ltdrdata/ComfyUI-Impact-Subpack),
  [ControlNet Aux](https://github.com/Fannovel16/comfyui_controlnet_aux) and
  [ComfyUI-GGUF](https://github.com/city96/ComfyUI-GGUF).
- **Models,** about 35 GB plus 7 GB for LoRA training: an Illustrious/NoobAI checkpoint, NoobAI OpenPose and lineart
  ControlNets, Qwen-Image-Edit 2511 (GGUF Q4) with its text encoder, VAE and Lightning LoRAs, 4x-AnimeSharp, BiRefNet
  and the adetailer YOLO detectors. Optional: the Multiple Angles LoRA (0.3 GB, Turn) and Qwen-Image 2512 GGUF plus
  the Qwen 360 Diffusion LoRA (13 GB, panorama locations).

You don't need to collect these by hand. On first start, **Documentation → Setup check** lists what's missing and
downloads the models into the right folders. The checkpoint comes from Civitai, so it opens in your browser instead.

| Typical times on an RTX 3070 | |
|---|---|
| Character render | ~1 min |
| Make Panel | 1–2 min (+2.5 min with Compose) |
| Prompt area / empty-panel background | ~15 s each / ~20 s |
| Edit by instruction (Qwen) | ~1.5 min |
| New camera angle | ~2 min |
| Turn this render (Qwen) | ~1.5 min |
| 360° panorama (once per place) / a view from it | ~5 min / ~30 s |
| Black & white, effect lines | seconds |
| LoRA training (1000 steps) | ~40 min |

## Install

1. **ComfyUI Manager:** search for **Comic Studio** and install. Or clone this repository into `ComfyUI/custom_nodes/`
   and run `pip install -r requirements.txt` with ComfyUI's Python.
2. Install the four node packs above. Manager's "Install Missing Custom Nodes" doesn't list them, because the app
   builds its graphs itself; the Setup check does.
3. Restart ComfyUI, open `/comic` and run the Setup check.

Your data (characters, locations, poses, projects) lives in `ComfyUI/user/comic_bank/` and starts with starter
content: the pose library, option lists, an office location (walls and objects already found), two original characters
(Iris and Dorian) and a ready **Starter: Office** project with both rendered, so you can try Panel mode and Make Panel
right away. They come without their LoRAs, so new renders of them vary more in the face than a trained character. Renders go to `ComfyUI/output/comic_studio/`.

## Limitations

- **Hardware:** tuned for 8 GB VRAM; the Qwen steps lean on system RAM. One job runs at a time, and renders wait
  while a LoRA trains. Only tested on Windows with NVIDIA.
- **Identity:** without a trained LoRA, faces and small details vary between renders. More than about three LoRAs at
  once fight each other.
- **Back views:** the standing poses turn reliably (the back three-quarter shows the head over the shoulder); other
  poses are steered by tags and can come out less turned.
- **Qwen edits** keep identity well but not perfectly; very different outfits or poses can change small details.
- **Camera:** new angles work for moderate moves only (no reverse shots), and everything outside the original picture
  is invented. High and low cameras are approximations. Panorama views can look anywhere but the camera stays at the
  centre of the place, and the repaint can change small or cut-off objects.
- **Scene model:** one flat floor. No stairs, slopes or multiple levels.
- **Prompt areas:** what you add fills the area you draw (its size and shape steer the result), and it hides
  characters as one flat piece at its base distance.
- **Objects** are recognised from shape and colour (150 everyday kinds); drawn styles can confuse it, and thin parts
  (chair legs, leaves) can hide a little too much or too little. Object recognition is optional (0.9 GB model).
- **Crowds** use generic looks (no LoRAs) and a light face pass. Creatures get no face pass.
- **Pair poses** are a fixed list; other contact between characters needs Compose.
- **Poses:** people only (no animal poses). The skeleton editor is 2D and body-only (no fingers).
- **Lettering:** simple bubbles with system fonts. No automatic text fitting, and no comic fonts are included.
- **Style:** anime/manga models out of the box. Another checkpoint can be set in `project.yaml`, but only the default
  is tested.

The [user manual](docs/USER_MANUAL.md) lists the limits of every feature.

## Roadmap

- **Keyframes / motion comics:** a timeline with keyframes on layer position, scale and rotation, camera pan and zoom,
  depth parallax and MP4 export. Later, AI in-betweens between two panels and pose-driven character animation.
- **Light sources:** place a lamp, window, sun, candle or neon light by point and direction, and get matching light
  and shadows.
- **Group and scene camera:** turn the camera around a group or the whole scene, the panorama background included.
- **Model presets:** tested profiles for other checkpoints, LoRAs and ControlNets.
- **Rendered option tiles** in the character creator, replacing the drawn icons.

## License

[GPL-3.0](LICENSE), like ComfyUI. The models are not part of this repository and keep their own licenses.

Third-party artwork (icons) keeps its own license: see [CREDITS.md](CREDITS.md).

Render by Fahad Hashmi from <a href="https://thenounproject.com/browse/icons/term/render/" target="_blank" title="Render Icons">Noun Project</a> (CC BY 3.0), adapted (cube and arrow redrawn)
