# Comic Studio: User Manual

Comic Studio is a comic and manga panel editor with AI built in. You create characters, places, clothing, items and
creatures once, then place them in panels where they keep their look, their real-world size and their place in the
scene. Panels are rendered, blended, detailed and finally laid out on pages with speech bubbles.

It runs locally on your computer inside ComfyUI and opens in the browser at **http://127.0.0.1:8188/comic**.

---

## Contents

1. [Getting started](#1-getting-started)
2. [The screen](#2-the-screen)
3. [Projects, menus and shortcuts](#3-projects-menus-and-shortcuts)
4. [Assets: the Library](#4-assets-the-library)
5. [Assets: creating things](#5-assets-creating-things)
6. [Assets: renders, references and LoRA training](#6-assets-renders-references-and-lora-training)
7. [Panel mode: the canvas and the scene](#7-panel-mode-the-canvas-and-the-scene)
8. [Panel mode: characters](#8-panel-mode-characters)
9. [Panel mode: poses](#9-panel-mode-poses)
10. [Panel mode: creatures, pairs and crowds](#10-panel-mode-creatures-pairs-and-crowds)
11. [Panel mode: the location (plate) settings](#11-panel-mode-the-location-plate-settings)
12. [Making the panel](#12-making-the-panel)
13. [Finished panels: fixes, black & white, effect lines](#13-finished-panels-fixes-black--white-effect-lines)
14. [Page mode](#14-page-mode)
15. [Where your files are](#15-where-your-files-are)
16. [Limitations](#16-limitations)
17. [Troubleshooting](#17-troubleshooting)
18. [Glossary](#18-glossary)
19. [Credits](#19-credits)

---

## 1. Getting started

### What you need running
1. **ComfyUI** (the Comic Studio instance) must be running. Comic Studio is served by it on port 8188.
2. Open **http://127.0.0.1:8188/comic** in your browser.
3. **Setup check** (Documentation menu): lists the node packs and models the app needs and marks what is missing.
   It opens by itself (once per browser session) when something required is missing. Missing node packs: **Install**
   (or **Install all missing**) clones them from GitHub into `custom_nodes/` and installs their Python packages after
   you confirm, keeping torch, numpy and transformers at their current versions (needs git); then restart ComfyUI.
   ComfyUI Manager works too. Missing models: **Download** (or **Download all missing
   required**) fetches them from Hugging Face into the right folder after you confirm (the folder is shown next to each
   model: ComfyUI's `models/...`, or the ControlNet Aux pack's own `ckpts/...` for DWPose and Depth Anything). Models
   made of several files (the object model) are fetched file by file into their own folder. The panel checkpoint
   comes from Civitai; if Civitai asks for a login, the download fails with that message and a link: download it in
   your browser (logged in), move it into `models/checkpoints`, press **Check again**. Downloads keep running when you
   close the window. The object model (OneFormer, 0.9 GB) is optional: only **Objects** (11.11) needs it.
4. **First run on a new ComfyUI**: when there is no `ComfyUI/user/comic_bank` folder yet, the app creates it with the
   starter data: project defaults, option lists, the pose library with its gallery pictures, one location (an Office,
   with its depth map, walls and objects already found), two original characters (**Iris Halden** and **Dorian Vale**)
   and the **Starter: Office** project with both of them rendered and placed (Dorian behind a chair, to show the
   hiding behind objects). Their two renders go into `output/comic_studio/layers/`. A bank without any location,
   character or project gets the matching starter part too. Existing files are never overwritten. The starter
   characters come without their LoRAs: they render from their descriptions, so faces vary more between renders
   (train a LoRA for them in Assets to fix that).

### Your first panel in ten steps
1. Go to **Assets → Create → Character** and build a character step by step (race, gender, build, head, body, outfit).
   Render a preview, keep it, save. Switch **Use in panels** on so the character appears in Panel mode.
2. Go to **Assets → Create → Location**, build a place, render and keep a picture, then **Use as panel location**.
3. Switch to **Panel** mode. Pick the location in the **Location** menu of the top bar.
4. In the **Characters** list (left), pick your character, then click on the floor: a placeholder appears, already at
   the right size for the person's height and their distance from the camera.
5. Drag the placeholder along the floor: it grows when it comes nearer, shrinks when it goes further back.
6. With the character selected, choose a **Pose** (or open the **Gallery…**), outfit and other settings on the right.
7. Click **Render**. After about a minute the placeholder becomes the rendered, cut-out character.
8. Add more characters, a crowd, a creature, the same way.
9. Click **Make Panel** (Finish section, bottom of the right sidebar): the characters are blended into the scene, upscaled and their faces and hands
   are detailed.
10. Switch to **Page** mode, choose a layout, put the panel into a frame, add speech bubbles, **Export PNG**.

### How long things take (RTX 3070, 8 GB)
| Action | Time |
|---|---|
| Character or creature render | ~1 min |
| Pair (two people together) | ~3 min |
| Make Panel | ~1–2 min (+ ~2.5 min with Compose) |
| Edit by instruction (Qwen) | ~1.5 min, 2–3 min with an Image 2 |
| New camera angle (draw new areas) | ~2 min |
| Black & white, effect lines | a few seconds |
| Pose from picture | ~6 s (first time ~35 s) |
| Create → Pose: describe / skeleton preview | ~25–30 s |
| Create → Pose: adjust a pose (Qwen) | ~2 min |
| LoRA training (1000 steps) | ~40 min |

Jobs run one after another. While one is running the app stays usable; the status line (bottom of the canvas and
top-right) shows progress.

---

## 2. The screen

```
┌ menu bar: File · Edit · View ──────────────────────────── project status (saved / saving) ┐
├ project tabs ──────────────────────────────────────────────────────────────────────────────┤
├ mode bar: Assets | Panel · Page · Keyframes  + context bar (canvas size, print size, scale) ┤
├ location bar (Panel mode): Location · View · Lighting · Spots · Scale ruler · Horizon · Floor · Walls · Objects ┤
│ tools │ panels list │            canvas (zoom, pan, minimap)            │ Layers / Properties │
└───────┴─────────────┴───────────────────────────────────────────────────┴─────────────────────┘
```

- **Modes**: **Assets** (its own button on the left: Library and Create), then **Panel** (one panel at a time),
  **Page** (pages with frames and bubbles) and **Keyframes** (animation, coming soon; greyed out).
- **Each mode has its own address**: `/comic/panel`, `/comic/page`, `/comic/assets/library`, `/comic/assets/create`
  (after `http://127.0.0.1:8188`). The address follows the mode buttons, so the browser's **Back / Forward** switch
  modes, a **reload** stays in the same mode, and a bookmark opens that mode directly. `/comic` opens Panel mode.
  `/comic/keyframes` is reserved for the animation mode and opens Panel mode until then.
- **Project tabs**: one per open project; **+** starts a new one. Every tab can be closed (✕), the last one too: the
  project stays saved on disk. With no project open, Panel and Page mode show an empty workspace with **New project**
  and **Recent projects** (the 12 most recently changed, with their panel count); click one to open it. A reload keeps
  the workspace empty until you open a project. Assets mode works as usual without a project.
- **Tools** (left strip): Move (V), Place character (P), Pan (H), Brush (B; E toggles the eraser), Crowd (C), then
  after a line the **Area** tool (A; prompt areas, with its sub-tools Brush, Rectangle and Shape shown under it while
  it's on), and in Page mode the Bubble tool (T).
- **Panels list** (left, Panel mode) / **Pages list** (Page mode): thumbnails; drag to reorder; pencil = rename,
  copy = duplicate, × = delete. **+ Panel** (same location) / **+ Empty** (no location, see Panels in section 7) / **+ New page**. Toggle the list with **L**.
- **Characters list** (Place tool, Panel mode): the characters, creatures and Crowd to place. It opens as a second
  sidebar on the left when you pick the Place tool (P) and hides with the other tools. Click the Place tool again, or
  the list's ×, to hide it while placing; **P** shows it again. The **float** button in its header turns it into a
  box over the canvas: drag it by the header (a click on the header folds it), and the **dock** button puts it back as
  a sidebar. The choice, the box position and the sidebar width are remembered.
- **Right sidebar**: **Layers** (top) and **Properties** (middle); drag the divider between them. At the bottom, the
  **Finish** section, the same in every mode: what the result will use and the buttons that complete the work.
  - Panel mode, **Finish panel**: how many figures are rendered and how many still need a render, the Make Panel
    options in use (Compose or paste + blend, fix hands, B&W), the **Compose** switch with its scene text (the same
    setting as in the plate's properties), the **selected layer** with its **Render / Re-render** and **Delete**
    buttons (Unpair for a pair; not shown for the plate or a group), and **Render all new/changed**, **Make Panel**,
    **Export image** (downloads the newest visible finished panel, or the selected panel layer, as PNG).
  - Page mode, **Finish page**: frames filled and bubbles, and **Export PNG**.
  - Assets: the prompt and Save (Library), Save to Library (Create), Save to pose library (Create → Pose).
- **All sidebars work the same way** (Panel, Page, Library and Create): drag the inner edge to make a sidebar wider or
  narrower (each has limits, e.g. the right sidebar 240–720 px, the panels list 140–250 px); **double-click the edge**
  for its default width. Widths are remembered. Most sidebars can also **collapse** to a thin rail: click the strip
  with the arrow along the sidebar's inner edge; click the rail to open it again. (The panels list hides with **L** instead;
  Quick edit closes with its ×.) **View → Reset sidebar layout** restores every sidebar's default width and opens them.
- **Minimap** (bottom right of the canvas, **M**): the whole picture with the visible area; click to jump.
- **Render queue** (**Queue** button at the top right of the menu bar, or **Q**): every job the app sends to ComfyUI
  (layer renders, edits, Make Panel, black & white, Assets renders, dataset pictures...) in one list. The button shows
  how many jobs are waiting or running, with a thin progress line under it; it turns red when a job failed.
  - **Running**: the current job with its sampler step (e.g. step 12/28), its time and an estimate ("~1m 10s left";
    "longer than usual" when it runs past it). **✕** stops it.
  - **Waiting**: in the order ComfyUI will run them, each with when it should start ("starts in ~3m"). **⤒** = to the
    top, **▲ / ▼** = one up / down, **✕** = remove.
  - **Time estimates** are learned on your machine: each kind of job (character layer, edit, Make Panel...) remembers
    its last 5 times in this browser, and the estimate is their middle value. A kind that never finished here has no
    estimate yet, and neither has anything waiting behind it. The layer's status line shows the same estimate.
  - **Pause** holds this tab's waiting jobs (the running one finishes; new jobs wait too); **Resume** sends them back in
    the same order. **Cancel all** stops and removes all of this tab's jobs.
  - **Finished** (this session): a thumbnail and the time it took, or the error for a failed job. **Retry** runs a
    failed or stopped layer render again. **Clear** empties the list.
  - Jobs queued from elsewhere (ComfyUI's own graph page, another Comic Studio tab, the command-line scripts) are
    listed too, greyed; they can be removed or stopped but not moved or paused. ComfyUI sends their step progress only
    to whoever queued them, so they show a moving bar instead of steps; their estimate comes from earlier outside jobs
    of the same type (Qwen edit / Illustrious render). Stopping a job leaves the layer as it was (no error).

---

## 3. Projects, menus and shortcuts

A **project** holds all panels and pages of one story. Every change is saved automatically (the status shows
"saved"); **Ctrl+S** saves immediately. Several projects can be open as **tabs**.

### File menu
| Command | What it does |
|---|---|
| Save (Ctrl+S) | save now |
| New project… | a new, empty project in a new tab |
| Rename project… | rename the current project |
| Close tab | close the project (it stays on disk); closing the last one leaves an empty workspace |
| Clean unused renders… | finds the layer pictures in output/comic_studio/layers that no project uses (old versions, deleted layers; projects in the trash count as using theirs, pictures from the last hour are skipped) and deletes them after asking. The first-run starter pictures are never deleted |
| Pack project images | copy the images the project uses into the project folder of the repository, so the project opens complete on another computer |
| Export page PNG | (Page mode) the current page as a print-ready PNG |
| Delete project… | moves the project to the trash folder (not deleted for good); the next open tab takes its place, or the empty workspace when it was the last one |

### Edit menu
Undo (**Ctrl+Z**), Redo (**Ctrl+Y**), Add / Duplicate / Rename / Delete panel (Panel mode) or page (Page mode),
Delete selected (**Del**).

### View menu
Zoom in (**+**), Zoom out (**−**), Fit to window (**F**), Minimap (**M**), Reset sidebar layout.

### Documentation menu
**User manual** (**F1**) opens this manual as a page in its own browser tab, with a contents sidebar and search
(Enter / Shift+Enter jump between matches). **Getting started**, **Keyboard shortcuts**, **Limitations** and
**Troubleshooting** open it at that chapter. The page always shows the current manual.

### All shortcuts
| Key | Action |
|---|---|
| V / P / H | Move tool / Place character / Pan |
| C | Crowd tool (drag an area on the floor) |
| B / E | Brush / toggle eraser (for "Fix an area") |
| [ and ] | brush smaller / bigger (also the floor brush) |
| A | Area tool (prompt areas: Brush / Rectangle / Shape) |
| T | Bubble tool (Page mode) |
| Space (hold) | pan while held; mouse wheel = zoom |
| F / M / L | fit / minimap / panels list |
| Q | render queue (Esc closes it) |
| F1 | this user manual |
| + / − | zoom |
| Del or Backspace | delete the selection |
| Esc | cancel the current tool or action |
| Ctrl+Z / Ctrl+Y / Ctrl+S | undo / redo / save |

---

## 4. Assets: the Library

**Assets → Library** lists everything you have made.

- **Sections**: Characters, Locations, Items (with sub-sections Clothing, Accessories, Objects), Creatures and
  Poses (see below). Search by name at the top of the list.
- Click an asset to see it in the center: its main picture and its **reference gallery** (all kept renders).
- **Reference gallery**: grid or list view; **click a picture to view it full size** (arrow keys browse, Esc closes);
  the **checkbox** at its top left selects it; drag to reorder (newest first), delete selected
  (deleted pictures move to a trash folder, they are not destroyed). Click a picture to open it large; in the viewer
  you can make it the **main picture**.
- **Quick edit** (the sidebar button; hidden by default): the asset's Details (name, notes, extra tags, negative
  tags, height or size) and Options (the full option tree, see 5.7).
- **Use in panels** (characters): switches the character on for Panel mode (it appears in the Characters list there).
  Switch it off to hide it from Panel mode; nothing is deleted.
- **Outfits** (characters, in Quick edit): the outfits Panel mode offers in its Outfit list. Each has a name, tags,
  a description (for the edit / compose steps), negative tags and **color slots**: write `{slot}` in the text where a
  color goes, e.g. `({top} shirt:1.2), ({skirt} skirt:1.2)`, and list each slot's colors, one slot per line
  (`top: white, light blue, cream`; the first color is the default, and it is what panels render; a per-panel color
  control is planned). The slot names are yours to choose. **+ Add outfit**, **Make default** (the first choice in Panel mode),
  **Delete outfit**. Renaming or deleting an outfit breaks panels that use it. Clothes chosen in the options /
  creator steps become one more outfit, "creator".
- **Description** and **Face detail** (characters): the natural-language description used by the edit and compose
  steps, and the tags for the face / hand re-detail pass. Empty = built from the options.
- **Import** (under the Characters list): characters written by hand directly as Panel-mode files (not made in
  Assets) are listed there. Import makes one an editable Assets character with the same id: its identity tags become
  creator options where they match exactly (the rest stay as extra tags, so the prompt keeps every tag), and its
  outfits with their color slots, description, face-detail tags, palette, LoRA and turnaround / face references come
  along. Its Panel file is then rebuilt from the asset whenever you save; the original is kept next to it as
  `character.original.yaml`. Forms and items (e.g. a transformation) stay as they are in the Panel file.
- **Edit** reopens an asset in its step-by-step creator, with all choices restored, including assets that were made
  in the older Library editor.
- **Duplicate** makes a copy to start a variation; **Delete** moves the asset to the trash folder.

### Poses
**Library → Poses** has two tabs.
- **Library**: the poses the app uses (the ones in Panel mode → Pose). Each shows its figure and its skeleton (the
  stick figure pose control follows). **Edit skeleton** opens the skeleton editor; poses that came with the app stay
  as they are, so editing one saves your own copy (`my_...`). Your own poses can be replaced, mirrored, renamed and
  deleted.
- **Catalog**: every pose we know of (hundreds, from the option lists and comic poses), drawn as a blank figure from
  four sides: front, three-quarter, side, back. Switch between **1 person** and **groups**, and between **Body**
  (full and upper-body poses) and **Hands** (hand-gesture close-ups: picture references, no skeleton needed). The list
  filter shows all, not reviewed, use, don't use, **needs fix**, or poses with views still missing. Under each figure
  you see its skeleton with the figure's outline over it.
  - **Needs fix**: a view with no skeleton, or whose skeleton lacks a whole limb, gets a red **fix** tag in the list
    and "missing: wrists" (or knees, ...) under the view. Limbs can be legitimately hidden (hands behind the back, the
    far arm in a side view): then press **OK as is**, and the view stops counting (**Undo** flags it again).
    Otherwise fix it with **Edit skeleton** or **Re-render**.
  - **Review**: **Use** / **Don't use** / **Undecided** and a note per pose. Keys: up / down = previous / next pose,
    **y** use, **n** don't use, **u** undecided.
  - **Edit skeleton**: when a limb is in the drawing but not in the skeleton (common on hard poses: a raised leg seen
    from the side), drag the joints onto the outline. The old skeleton is kept in the tests folder.
  - **Re-render**: when the drawing itself is broken (a tangled body), draw that view again with another seed. It
    takes about 20 seconds (longer while other renders run). Only in a full Comic Studio repo checkout (it uses its
    `tools/` folder).

**The skeleton editor** shows the joints over a picture: the figure's outline (catalog) or the pose's figure
(library); the slider sets how strong it is. **names** writes each joint's name next to it (R / L = the person's own
right / left: in a back view their left is on your left). Drag a joint to move it; Alt+click removes one (a hidden
arm), **+ joint** puts it back; **Mirror** flips left and right; **Reset** goes back to the saved skeleton. Saving
keeps the 18 body joints; hand and face lines are dropped.

Limitations: the skeletons are read from the drawings by DWPose, which misses limbs it can't see clearly (raised legs
in side views, crossed limbs); the four views of a pose are drawn separately, so a loosely named pose (leg lift) can
come out as four different poses; review is how these get caught.

### The reference characters
Eight characters (Aria Windmere, Grok Ironjaw, Mika Tanaka, Unit K-7, Brannoc Stonebeard, Seraphine Lux, Kaito
Kurogane, Lady Vesper) are visual references for what the options look like when rendered. Keep them; use
**Duplicate** to start from one.

---

## 5. Assets: creating things

**Assets → Create** asks what to make: **Character**, **Location**, **Item** (then **Clothing**, **Accessory** or
**Object**), **Creature** or **Pose** (see 5.5). Every creator works the same way:

- **Steps** are listed in the left sidebar and in the stepper above the center; click any step to jump.
- The center shows **drawn tiles** for each choice (little pictures of the hairstyle, the body shape, the item…).
  Hover a tile to see the prompt tags it adds.
- The right sidebar shows **Review** (what you picked), **Save** (name, notes) and the **Prompt** that will be used.
- The **Canvas & scale** box (left, above the steps) sets the render size and, for characters and creatures, the real
  height or size in metres (used for scale in panels).
- **Clear this step** resets only the current step. Your work in progress is remembered when you leave and come back.

### 5.1 Character
| Step | Choices |
|---|---|
| **1 Base** | **Gender** first (Male, Female, Other), then **Race** (Human, Elf, Dark elf, Orc, Goblin, Dwarf, Angel, Demon, Succubus/Incubus, Oni, Vampire, Dragon-kin, Cat-, Fox-, Wolf- and Rabbit-folk, Anthro, Fairy, Merfolk, Lamia, Harpy, Centaur, Slime, Ghost, Undead, Android, Robot; races without that gender are greyed out, and a one-gender race such as Lamia or Robot sets the gender itself), then **Frame**, the proportions only (Petite, Long-limbed, Broad, Hourglass, Pear, Stocky; Petite and Hourglass not for male), and **Composition**, the muscle and fat on it (skinny … muscular, overweight). Both are optional and any frame goes with any composition. Characters saved with the old Somatotype open with the closest frame (Ectomorph → Long-limbed, Mesomorph → Broad, Endomorph → Pear). |
| **2 Head** | hair length, style, texture, bangs, extras, color (a second color for multicolored hair), eyes, face shape, facial hair (male), expression, face marks |
| **3 Body** | age, height (+ exact metres), skin tone, tan, chest, markings and tattoos, limbs (prosthetics, mechanical arm, wings…) |
| **4 Outfit** | your saved clothing/accessory/item pieces, full outfits, top / outerwear / bottom / legwear / footwear (each with a color), headwear, accessories, held items |
| **5 Extra details** | free tags and negative tags (written as typed), plus your own options from the Library trees |

- **Guided start**: everything after Race and Gender is **greyed out (not hidden)** until both are picked, because
  many options depend on them (some options look different or exist only for one gender). You can still look at
  everything.
- **One label per idea**: options such as "Mature", "Tall" or "Athletic" appear once; the character's gender decides
  the exact tags behind them (e.g. "mature male" / "mature female").
- **One-sided details**: limbs and markings that can be on one side (a mechanical arm, a tattoo, a scar) offer
  **Right / Both / Left** (the character's own right and left). They are painted onto that limb afterwards (see 16).
- **Base layer**: characters wear a plain base layer (simple underwear) until clothing is added; it can be switched
  off in Quick edit.
- **Held weapons**: single held weapons (one katana, one sword…) add "dual wielding" to the negatives so the
  character holds one. Very large items (80 % or more of the character's height) are described as huge/oversized.

### 5.2 Location
Steps cover **Interior / exterior**, the **place** (indoor places, outdoors & nature, buildings & landmarks, other
worlds such as space or underwater), **time of day**, **season**, **weather**, **light & shadow** and **light
sources**, the **canvas** size, the camera **angle**, **distance** (wide / very wide shot) and **lens & depth**,
**scene details** (cherry blossoms, falling leaves…), and free **extra** and **negative tags**. After rendering,
**Location tools** (center) offer:
- **Variants**: repaint the kept picture at another time of day, weather or season while the line art keeps the
  place (e.g. day → night). Each kept variant becomes a **lighting** of the location in Panel mode.
- **Depth**: a depth map of the picture (used for the horizon and the floor).
- **Use as panel location**: makes it available in Panel mode (horizon, floor and scale are detected
  automatically). Later changes: **Update from Assets** in Panel mode's location bar re-exports it.
- **Panorama views** (needs the two optional panorama models, see Setup): render **360° panorama** (Render card,
  about 5 minutes on 8 GB) and keep it. It is one picture of every wall of the place. In **Panorama views**, drag
  the picture to look around and scroll to zoom (lens 30-120°), pick a **shape** (landscape, wide, portrait,
  square), a **view name** and the **Repaint** amount (0.6 by default; 0.4-0.5 keeps the panorama's shapes closer but
  looks more like a photo; higher invents more), then **Make view**: that framing is cut out and repainted in the app's style
  (about 30 s). Keep the views you like: the first one becomes the main picture, the others become extra **views** of
  the panel location. Every view shows the same room, and its horizon and camera height are exact, so the scale
  works without guessing.
  Limits: the camera stands in the middle of the room, so it can look in any direction but cannot move around.
  Lenses wider than about 90° stretch the edges. The panorama is the main source of detail, so small objects can
  change a little between views after the repaint.

### 5.3 Clothing, accessories, objects
Pick the type of piece (by body slot for clothing: head, torso, legs, feet, hands…; by body spot for accessories),
its material, shape and color. Clothing renders **Worn** (on a plain model of the chosen gender) or **Laid out**;
accessories as a **Close-up**; objects as a **Still life**. Saved pieces can be put on characters (Outfit step) or used
as **Image 2** in edits and Compose.

### 5.4 Creature
Pick the animal or fantasy creature (dragon, wyvern, unicorn, griffin, phoenix, golem, slime…), its **pose**
(standing, sitting, lying, sleeping, running, flying, swimming), features (wings, horns, glowing eyes, collar,
scales, feathers) and color. Set its **size in metres** in the Canvas & scale box: Panel mode uses it to size the
creature against the scene.

### 5.5 Pose
Makes your own poses for the pose library, shown with the same plainly dressed neutral figure as the pose gallery.
Pick a method in the left sidebar:
- **Describe**: write the pose (*sitting on the floor, hugging her knees*), choose a **frame** (tall, wide, square)
  and a **seed**, then **Render pose**. The figure is drawn from your words and its skeleton is read from it.
  Not right? Change the words or the seed (🎲).
- **Adjust a pose**: pick a gallery pose that has a sample picture, write one change (*raise the left arm above the
  head*) and **Render pose**. Left and right are the person's own. Takes ~2 min (Qwen).
- **Skeleton editor**: **Start from** any library pose (**Load**), then drag the colored joints on the canvas.
  **Alt+click** a joint removes it (for hidden limbs); the **+ joint** buttons put it back. **Mirror** flips left and
  right. **Preview figure** renders the figure in that pose (the right sidebar's **tags** steer the details).
- A Describe or Adjust result shows the figure and its skeleton. **Edit skeleton** opens that skeleton in the editor
  for fine-tuning.

**Save to pose library** (right sidebar: name, tags) adds it as `my_<name>` with the figure as its gallery picture.
It then appears in Panel mode → Pose → Gallery under **Yours**, where you can rename it, mirror it, change its frame or
delete it. When you start from one of your own poses, **Replace** overwrites it instead of making a new one.
Only the body skeleton is saved from the editor (no hands or face lines). Describe and Adjust also keep the hands.

### 5.6 Editing what you made
Open an asset in the Library and click **Edit**: its creator opens with all steps filled in. Change anything, then
save (same asset) or save under a new name.

### 5.7 The option trees (advanced)
Under Quick edit → **Options** you see the full option tree of a domain (body, face, hair, clothing, accessories,
items, creatures, location): the curated groups first, then one folder **"More: Danbooru tag groups"** with every tag
people use (thousands). Search covers everything.
- **+** adds your own option (label + tags) inside a group; **✎** edits a label or tags; **×** hides an option
  (tick "show hidden options" to bring it back). Your changes are stored separately and survive updates of the lists.
- Options for another gender are hidden once a gender is picked.

---

## 6. Assets: renders, references and LoRA training

### Renders
The center of the Assets screen renders the current draft: **Render <name>** with a mode:

| Kind | Modes |
|---|---|
| Character | Full body, Turnaround sheet, Face close-up |
| Clothing | Worn, Laid out |
| Accessory | Close-up |
| Object | Still life |
| Location | Scenery |
| Creature | Full body |

New renders appear under **New renders (N)**. On each: the **✓** button keeps it (adds it to the asset's reference
gallery; the first kept picture becomes the main picture) and **Keep as main** keeps it and makes it the main
picture; the bin discards it. New renders use the same card as the reference gallery: click the picture to view it
full size, tick the checkbox to select it, then **Keep selected** or **Discard selected** for several at once (the grid
/ list switch applies to both). Renders you do not keep are simply not saved to the asset (they stay in the output
folder).

### LoRA training (making a character, item or place truly consistent)
A **LoRA** is a small add-on model that teaches the AI one specific character, outfit or object. Tags get you close;
a LoRA gets you the same face and design every time.
1. **LoRA training set**: the app plans a set of images (poses, angles, scenes) from the asset, renders them and
   writes their captions automatically. Review the set; delete bad images.
2. **Smoke test** (10 steps, ~2 min): checks memory and setup before a long run.
3. **Train LoRA**: about 2.4 s per step (1000 steps ≈ 40 min). Progress, elapsed time and time left are shown;
   **Cancel training** stops it. Other renders wait while training runs (one graphics card).
4. The trained LoRA is linked to the asset and used automatically in its renders and in Panel mode.

---

## 7. Panel mode: the canvas and the scene

### The context bar
- **Canvas**: the plate size in pixels (set by the location's picture).
- **Print size @ DPI**: how large the final panel prints (Make Panel outputs 2× the canvas).
- **Scale**: the reference person height (1.70 m); character heights are compared to it.
- **Horizon**: the camera's eye level, in pixels from the top.
- **Auto depth**: nearer characters (lower on the floor) are drawn in front automatically.

### The location bar
**Location** (your locations; ones made in Assets but not yet used are exported when picked), **Update from Assets**
(re-export after you changed the location in Assets), **View** (camera views of the place), **Lighting** (day, night,
variants), and overlays: **Spots** (scale spots and focal points), **Scale ruler** (shows how tall a 1.70 m person is
at the cursor's floor line), **Horizon**, **Floor**, **Walls** (11.10), **Objects** (11.11).

### The scene scale (why characters are the right size)
Every location view knows its floor perspective: how tall a person is at every floor line. Placing a character uses
their real height (e.g. 1.85 m vs 1.65 m); dragging them deeper shrinks them, nearer grows them. Crowds and
creatures use the same scale. See 11.4–11.5 for high and low camera angles.

### Panels
A project has any number of panels (left list). Each panel has its own location, view, lighting, characters,
framing and settings. **Duplicate panel** copies everything (handy for the next moment of the same scene).

**Empty panels** (**+ Empty**): a panel without a location, for blocking out a panel before you pick a place, plain or
abstract backgrounds, or a size of your own. Select its plate layer:
- **Size** (width x height, 256 to 2048 px, rounded to multiples of 8) or a **Preset** (square, portrait, 2:3, 3:2,
  16:9, 9:16, wide and tall strips), and a **Color**. **Apply size and color** gives a plain picture at that size;
  characters, crowds and prompt areas keep their place relative to the panel.
- A plain panel has a level camera (1.6 m) with the horizon in the middle and the floor below it, so characters
  still get smaller with distance. Drag the horizon and set the camera height as on any location (section 11).
- **Background**: describe the place ("a quiet park at sunset, benches, cherry trees") and **Render background**
  (about 30 s, in the app's style; **New seed** for another take). The picture becomes this panel's location: the
  horizon comes from its perspective, and the floor, depth, walls and objects are found like on any location (sit
  spots included). **Render again** or **Plain again** replace it. Prompt areas work on it too.
- To use a bank location instead, pick it in the Location menu. Each empty panel has its own location, stored in
  `bank/locations/<project>_ep_<panel>/` and listed as "Empty panel (this panel)"; duplicating the panel copies it.
- Limits: a new size or color drops the background (render it again); deleting the panel leaves its location folder
  on disk.

### Layers
The **Layers** list shows the plate (background, locked), characters, pairs, creatures, crowds and finished panels.
- Eye icon = visible / hidden; lock icon = locked.
- Type icon (after the lock) = what the layer is: character, creature, pair, crowd, person (from a split crowd),
  location plate, finished panel (its B&W and effect-line versions have their own), group; Page mode shows frame
  and speech-bubble icons. Hover it for the name.
- **Render** per layer (the cube-with-arrow icon on each row); **Render all new/changed** renders every layer that is new or whose settings changed since
  its last render (a badge "changed since render" marks them).
- Click a layer (or the figure on the canvas) to select it; its settings appear in **Properties**.
- **Toolbar** above the list: **+ New** adds an empty, transparent layer (for prompt areas, below); **Duplicate** copies the selected layer(s) next to the originals (characters, people, crowds,
  empty layers and groups; a duplicated whole crowd needs a new render); **Delete** removes them (also the Delete key).
- **Several layers at once**: **Ctrl+click** (Cmd on Mac) adds or removes a layer, in the list or on the canvas;
  **Shift+click** in the list selects everything between. Properties then lists them with **Group**, **Duplicate**
  and **Delete**; drag any of them on the canvas to move them together. A plain click goes back to one layer.
- **Prompt areas** (on an empty layer): add things to the location for this panel only, e.g. "a potted plant" in a
  corner or "a framed poster" on a wall. The quickest way is the **Area** tool (**A**) in the tools strip: pick its
  sub-tool (Brush, the default, Rectangle or Shape) and draw. It draws on the selected empty layer, else on the one it
  used last, else it makes a new one. Brush strokes go into the same area until you click Brush again. Or select an
  empty layer and use the tool buttons in its properties:
  - **Rectangle**: drag a box.
  - **Shape**: click point by point (click the first point, double-click or press Enter to close), or hold the button
    and trace the outline. Useful for walls seen in perspective. Esc cancels.
  - **Brush**: paint the area freehand; hold Alt (or tick Erase) to erase; [ and ] change the size. Click Brush again
    when done. **Paint** on a brush area adds to it later.
  Click an area on the canvas to select it. Rectangles and shapes have movable points: drag a point to reshape,
  double-click an edge to add a point, right-click (or Alt+click) a point to remove it, drag inside to move the whole
  area. Delete removes the selected area (press it again to delete the layer).
  Each area has **Add something** (new things appear; the area is repainted almost completely) or **Change what's
  there** (keeps the layout and changes the look, e.g. "the door is painted red"), a **seed** (**New seed** gives
  another take), an optional **LoRA** (a trained item, place or style LoRA, with its strength; put its trigger word in
  the prompt), an **on** switch and ✕ to delete it. Areas keep people out unless the prompt asks for them ("a man
  reading", "two girls"): the model otherwise likes to put someone in any empty spot.
  **Apply areas** paints them one after the other (about 15 s each) into the panel's own copy of the location. The
  canvas and **Make Panel** then use that copy; the location itself never changes, so other panels keep the plain one.
  Change an area and the note says **Areas changed**: Apply repaints from that area on (the ones before it are
  reused). Areas of every visible empty layer are painted, in layer order; hide a layer to leave its areas out.
  **Added things hide characters:** after painting, the app finds what each Add area actually drew (its outline, not
  the whole area) and stands it on the floor at its lowest point, like the objects found in the location. A character
  standing behind an added plant is hidden by it, on the canvas and in Make Panel; an added bench, chair or sofa
  gets sit spots. They appear in the plate's object list (tick off one so it hides nobody). Things above the horizon
  (on a wall) hide nobody.
  Limits: what you add fills the area you draw (draw it the size the thing should be, and make the box the thing's
  shape: a narrow tall box made "a tall potted plant" a tall white pot); an added thing hides as one flat piece at its
  base distance; a new location view or lighting needs Apply again.
- The order of the list can't be changed by hand: it follows the drawing order (location, crowds, characters by
  distance, panels).
- **Groups**: every character, pair, creature and crowd has a **Group** row at the top of its properties: pick a group
  or **+ New group...**. In the Layers list a group shows as a header (▾/▸ folds it) with its layers indented under
  it; its eye and lock act on the whole group. Click the header to select the group:
  - drag any of its members on the canvas to move them all (or **Shift**-drag a member while a single layer is
    selected); characters resize with depth as usual;
  - **Scale** (50–200 %) spreads or gathers the members around the group's centre; characters keep their size from
    depth (manual-size ones resize);
  - rename it, **Remove** a member, **Ungroup** (the layers stay), or **Delete group and its layers**.
  Groups only organise: the drawing order still follows depth (nearer in front), whatever the group.

---

## 8. Panel mode: characters

Select a character layer to see its **Properties**, in groups split by a line (creatures use the same order):

| Setting | Meaning |
|---|---|
| Group | which layer group it belongs to, or **+ New group…** |
| Character, Height | the character, and their height in metres (from the bank; change it for a child, a giant…) |
| Seed | the random seed; the dice gives a new one |
| Version | earlier renders and edits of this layer (the last 12); pick one to switch back. **Pin** keeps a version for good (marked ★; up to 6 per layer; pinned ones never drop out and survive deleting). **Delete this version** removes it and shows the one before; **Delete the others** keeps only the shown version plus pinned ones. A deleted version's picture is deleted too, unless a project still uses it (the status line says which were kept). When the list is full, a note names the version the next render will drop (the oldest unpinned); its picture goes the same way. Undo brings a deleted version back to the list but not its picture. Pairs and crowds have the same row |
| Outfit | **Base (from the character)**: one of the character's own outfits (Assets > Library > Outfits). **Composed**: pick the clothes for this layer only, see below |
| Items | their usual items, or none |
| Pose | the pose (dropdown), **Gallery…** (visual pose picker, chapter 9), **From picture…** (pose from any image) |
| Camera | where the camera stands around the character: a small 3D view, **Direction** and **Height** (see below) |
| Against wall | shown when Walls are found: puts the feet on that wall's stand line (11.10); "-" = free |
| Behind objects | shown when Objects are found (11.11): on = nearer objects hide this character; off = always in front |
| Seat | shown when seats are found (11.11): sit the character on a seat (moves them there, sitting pose) or "standing" |
| Feet x, y | exact position of the feet on the plate |
| Auto scale | size from height + depth (on) or by hand (off) |
| Extra tags | added to this character's prompt only (e.g. `smile, holding phone`) |

- **Composed outfit** (Outfit → Composed): a list of pieces, one per line: **where it is worn** (Headgear, Face,
  Neck, Torso, Hands & arms, Legs, Footwear), **the piece**, its **color** and a delete button. **+** under the last
  piece adds another. The piece list holds your Library clothing / accessory assets first, then every clothing and
  accessory option of the Create trees, grouped by kind (Hats, Eyewear, Pants and Bottomwear...). Color: type any
  color name or pick a suggestion; empty = as described. The character keeps their face, hair and body; the pieces
  replace their outfit in the render, in Make Panel's face and hand pass and in a **pair** made with this character.
  A Library piece with a trained LoRA adds its trigger word and LoRA; pieces' own negatives (e.g. "coat hanger") go
  into the negative prompt. The composition belongs to this layer only (not saved to the character); switching back
  to Base keeps the picks for later. An empty composed outfit is not rendered: pick at least one piece. Base outfits use
  their own colors (Assets > Library > Outfits); for other colors, compose the outfit.
- **Camera** (which side of the character we see): the small view shows the figure (orange = its face and chest),
  the ring around it and the camera. **Drag sideways** to walk the camera around, **drag up / down** to raise or lower
  it, or **click a dot** on the ring to jump there; it snaps to 8 directions and 4 heights when you let go. The inset
  on the right shows the figure as the camera sees it. The dropdowns do the same:
  - **Direction**: Front; Three-quarter, Profile and Back three-quarter, each *facing right* or *facing left* (the way
    the character faces on the picture); Back. The standing poses have a real skeleton for each direction; poses with
    a turned version use it; other poses keep their own skeleton and the direction is steered by the prompt (looser).
    Back three-quarter shows the back with the head turned over the shoulder (side of the face visible); Back hides
    the face.
  - **Height**: **Auto** follows the location camera (the readout below says what it sees); Low angle, Eye level,
    Elevated and High angle set it by hand for this character.
  - **Soften body** (back directions only, on by default): less definition of the bottom and inner thighs in back
    views (negative tags; Re-render to apply). It doesn't affect Turn.
  - **Re-render** draws the character again from that direction. **Turn this render to the camera** (shown once the
    layer is rendered) keeps the exact render (face, outfit, colors) and moves the camera around it with
    Qwen-Image-Edit and the Multiple Angles LoRA (about 1.5 min); the result becomes a new version. Picking a standing
    pose in the Pose list (standing side, back...) sets the matching direction.
  - Limits: Turn gives a full-body figure on white like other edits; very different angles can change small details
    (a print on the back, hidden accessories), since the back was never drawn. The LoRA was trained on objects, so
    check hands and faces. Old projects keep their "face left / right" choice as the matching three-quarter direction.
- **Flip** (mirror left / right): the arrows icon in the character's row of the Layers list, just before its
  **Render** button; it lights up while the layer is flipped.
- **Render / Re-render** and **Delete** for the selected layer are in the **Finish** section at the bottom of the
  sidebar (the row's Render button also works).

- **Size by eye**: a small square on top of the selected character's head is a **size handle**; drag it to size the
  character by eye (Auto scale switches off). Then **Fit camera to this size** works out the camera height that makes
  this size correct and resizes everyone else to match (see 11.5).
- **Camera angle readout**: when the view has a camera height, the properties say how the camera sees this
  character ("from above (+27°)"); renders then include that angle automatically (Camera > Height = Auto). With a
  height set by hand the readout says so.
- **Hands raised, sitting**: the character's size comes from their pose's body scale, not from the outline of the
  cut-out, so raised arms do not make them smaller and sitting figures are not stretched.

### Edit by instruction (Qwen)
At the bottom of a rendered character's (or creature's) properties:
1. Write what to change in plain English, e.g. *"Make her smile and cross her arms"* or *"Change the outfit to a red
   leather jacket, black jeans and boots"*. Quick buttons add common phrases (expressions, poses, "change the outfit
   to…", "hold a…").
2. Optional **Image 2**: a Library picture to copy (a jacket, a sword…).
3. **Apply edit** (~1.5 min). The result is a new **version** of the layer; earlier ones stay in Version. Edits are
   not "settings changes", so they do not mark the layer as changed. **Re-render** starts from scratch again.

---

## 9. Panel mode: poses

### The pose gallery
Character properties → Pose → **Gallery…** opens all poses as pictures.
- Each tile shows a **sample render** (a plainly dressed neutral figure in that pose) or the skeleton
  (tick **skeletons** to see them). **Make sample renders (N)** renders the missing samples (~25 s each).
- **Groups**: All, ★ Favourites, Recent, Standing, Sitting, Action, Lying, Yours. **Search** by name or tags.
- Click a pose to use it (the character needs a re-render). Click the ★ on a tile to make it a favourite.
- **Your poses** have buttons: ✎ rename and edit tags, ⇄ mirrored copy (facing the other way, left and right kept
  correct), ▭ frame (wide / tall / square), ✕ delete (moved to a trash folder). Built-in poses cannot be changed.

### Pose from picture
Character properties → Pose → **From picture…** (or in the gallery):
1. Pick any image: a photo, a manga page, a screenshot.
2. Every person found is shown as a skeleton (body, hands, face), left to right.
3. For the one you want: a **name**, **tags** that describe the pose for the prompt (e.g. *sitting, hugging knees*) and
   a **frame**: **auto** (fits the skeleton, with room for raised hands), **wide** (lying, kicking), tall, square.
4. **Save & use**: it joins the pose list as `my_<name>` for every character and is set on the selected one.

The render's picture shape follows the pose's frame (same pixel count), so a pose with extra headroom renders taller.

---

## 10. Panel mode: creatures, pairs and crowds

### Creatures
Creatures from the Library appear in the Characters list under **Creatures**. Place, size (from their real size) and
render them like characters. Their properties add:
- **Pose**: standing, sitting, lying, sleeping, running, flying, swimming (or "as in the Library"). Anything else:
  Edit by instruction ("rearing up", "leaping").
- **Rider**: pick a rendered character of the panel → **Seat them on its back** (~2 min). The character is drawn
  riding the creature (their render is the reference), the layer keeps the creature's real size (its height grows by
  the rider), and the character's own layer is hidden.

### Pairs
A **pair** layer renders two characters together in one picture, for poses where they touch (hug, handshake, carry).
Select one of the two characters; under **Pair (drawn together)** choose **With** (the other character in the panel)
and the pair **Pose** ("(touch)" marks touching poses), then **Make pair**. Both become one layer, rendered together
with each one's own LoRA and real height. In touch poses the person on the right does the action; use **Swap sides**
on the pair if needed. Make Panel details both faces separately.

### Crowds
Press **C** and drag an area on the floor. A **crowd** layer plans background people inside it:
- **Count**, **style** (e.g. street casual), **facing**, number of **look groups**, **seed**. Grey figures preview the
  plan; they are placed only on the floor (with space from walls), sized by the scene scale, and spaced so nobody is
  mostly hidden.
- **Render** draws the whole crowd in one pass into the real background (so light and size match), in up to three
  depth bands. If the area is too small, fewer people are placed and the layer says why (including "people here are
  about as tall as the whole picture" with a very low camera).
- **Split into people** (a rendered crowd): every person becomes their own layer, all in a new group "People (...)",
  in place of the crowd layer. Each person keeps the crowd's look and can then be handled on their own:
  - drag to move them along the floor (they resize with depth); drag the group to move everyone;
  - **Pose**, **Look** (the prompt text, editable), **Seed**; **Re-render** (row button or Finish section, ~1 min): only
    this person is drawn again, where they stand, in the same light;
  - **Edit by instruction** (Qwen, ~2 min): e.g. "make the jacket red", "make him wave"; the edit is done on a close
    crop of the person and put back in place;
  - **Version**, **Behind objects** and **Delete** (Finish section) work as for characters.

---

## 11. Panel mode: the location (plate) settings

Select the **plate** layer to see the location's settings.

### 11.1 Framing (this panel)
Shot: **Full, Wide, Medium, Close-up, Extreme close-up**, and an **Aspect** (same as the plate, 3:4 portrait, 4:3
landscape, 1:1 square, 9:16 tall, 16:9 wide, 3:1 strip, 1:3 tall strip). Medium and close-up shots center on the last character you selected. **Move frame** to adjust. Make Panel
crops the final image to the frame.

### 11.2 Compose (this panel)
Off: characters are pasted onto the plate and their edges blended (fast). **On**: Make Panel redraws them into the
scene as one picture, so they can touch, turn and gesture (~2.5 min more).
- **What happens**: e.g. *"Iris and Dorian face each other and shake hands, their friend waves at them"*. Use the
  characters' names; each is tagged with where they stand.
- **Background**: auto (kept exactly when there is no action text), keep exactly, or let it be redrawn.
- **Shadows**: soft (lighter), normal, strong (as drawn).
- **Image 2**: a Library picture that appears in the scene (the exact sword, a creature…).
- **Identity passes** (experimental): extra passes with each character's render for sharper faces; may zoom in.
- After Make Panel a **color check** compares each character's colors with their render and warns if an outfit
  changed ("Compose changed colors of: …"); see the panel layer's properties.

### 11.3 Detail passes
**Fix hands** (on by default): each character's hands are redrawn with their own LoRA (+~15 s per character).
Faces are always detailed at Make Panel.

### 11.4 Horizon
The camera's eye level. **Drag horizon** to move the yellow line, or type **Horizon y** (it may be above or below the
picture for steep shots). **Reset to auto** returns to the detected one.

### 11.5 Camera height
**Auto** assumes an eye-level camera. For shots from above or below choose a preset: Worm's-eye 0.3 m, Low 0.9 m,
Eye level 1.6 m, High 3.5 m, Very high 8 m, Bird's-eye 25 m, or type a height. **Lens** sets the angle of view;
**Tilt** shows how much the camera looks up or down (from the horizon). With a camera height, sizes follow a real
camera (a high camera makes people smaller toward the bottom, a low one makes them tower), cut-outs lean toward the
picture's vertical vanishing point in tilted shots, and characters are rendered seen from above or below.

### 11.6 This view's lightings
For views made with **New camera angle**: the location's lightings with **Make** for missing ones (~2.5 min). The
other lighting is made with the same camera move, and the new areas are drawn to match the view's first picture.

### 11.7 New camera angle (same room, another shot)
Sliders: **Turn** (±45°), **Tilt** (±30°), **Forward**, **Sideways** (±4 m), **Height** (−1.4 to +6 m).
1. **Preview** (~2 s): the room re-drawn from the new position using its depth; pink = what the old camera never saw.
2. **Draw the new areas** (~2 min): the AI fills only those parts; **Draw again** for another version.
3. **Save as new view**: it appears in the View menu with its own horizon, camera and scale; depth and floor are
   found automatically when you open it.

**Add a picture as a view…**: any picture of the same place (a photo, a sketch, a render) becomes a new view: cropped
to the location's size and, by default, redrawn in the location's own style from its lines (~30 s). Pick which
lighting it shows. Horizon detected automatically (eye-level camera assumed).

### 11.8 Focal points
**Add focal point**, then click the canvas: composition guides for where the eye should go (shown with Spots).

### 11.9 Floor (where people can stand)
Detected automatically (by color and from a depth map, so floor between and under furniture is found).
- **Edit points**: drag points; double-click an edge to add one; right-click a point to remove it.
- **Paint floor**: a brush; **Add floor** / **Erase** (or hold Alt), **[ ]** for size, **Save floor**.
- **Auto-detect**: detect again.
Crowds only stand on the floor; characters dragged off it get a "feet off the floor" warning.

### 11.10 Walls
Turn on **Walls** in the location bar: the room's walls are found from the depth map, the same way as the floor
(~4 s the first time, then instant; a depth map is made first if the view has none). Each wall is tinted with a label
(*left wall*, *back wall*, *right wall*), and a dashed white **stand line** runs along its foot, a little in front of
it, where someone with their back against the wall would stand.
- **Snap**: with Walls on, dragging a character near a stand line snaps their feet onto it. Hold **Alt** while dragging
  to place them freely.
- **Against wall** (character properties): pick a wall and the character moves onto its stand line.
- **Plate → Walls**: a checkbox per wall. Untick a wrong one (a cupboard front, a window seen as a wall) to hide it.
  **Find again** detects the walls once more (after you changed the floor or the horizon).
Walls are vertical: something only counts if it rises above about 1.6 m (or reaches the top of the picture), so
desks, beds and counters are not walls.

### 11.11 Objects
Turn on **Objects** in the location bar: the furniture and other things in the picture (desks, chairs, doors, plants,
cupboards, screens...; 150 kinds) are found and placed in depth (~7 s the first time, then instant; needs the optional
object model, see the Setup check). Each object gets an outline and its name.
- **Hidden behind objects**: a character standing behind a desk is hidden by it, legs or more, on the canvas while you
  drag and in **Make Panel** (also Compose, the face passes and crowds, figure by figure). What counts is distance: an
  object hides a character when it is at least 30 cm nearer to the camera than the character's feet. This works
  whether Objects is switched on or not, once the view's objects have been found.
- **Click an object** (with Objects on) to pick it: it lights up, its name and distance show in the status bar and in
  the plate's list.
- **Plate → Objects**: the list with distances. Untick an object so it hides nobody (e.g. a rug, or a wrongly found
  shape). **Find again** looks once more (after a new depth map, floor or horizon).
- **Behind objects** (character properties): untick it to keep that character in front of everything (someone
  sitting on a desk, standing on a chair).
- **Sit spots**: every seat found (chairs, swivel chairs, armchairs, stools, sofas, benches, beds) gets a green **sit**
  mark at its front edge, where a sitter's feet go; sofas, benches and beds get one per 60 cm. Drag a character onto a
  mark and it snaps there and switches to the **sitting** pose (render to use it); the mark turns orange while taken.
  Drag it off again and it gets its previous pose back. **Alt**-drag places freely without snapping. The **Seat** row
  in the character properties picks a seat from a list (or "standing"). The character's own seat never hides them.
- **Feet inside furniture**: when a character's feet stand inside a desk, cupboard or other object, the properties
  show a warning with **Move to free floor**, which moves them to the nearest free floor spot.

### 11.12 Black & white (this panel)
**Make Panel outputs black & white**: the panel is finished in manga black & white (the color version is saved too).
Settings as in 13.2.

---

## 12. Making the panel

**Make Panel** (Finish section at the bottom of the right sidebar) takes everything visible in the layout:
1. Places the rendered layers on the plate (back to front), cleans their edges, adds contact shadows.
2. Blends them in: an edge repaint, or with **Compose** a full redraw into one picture (11.2).
3. Upscales to 2× and details every face (each with the character's own LoRA, camera angle and current outfit),
   then every character's hands (11.3). Crowds get a light generic face pass; creatures none.
4. Crops to the panel's framing; optional black & white.

The result is a **panel layer** on top (locked). Hide it (eye icon) to edit the layout below; make another panel
any time: older ones stay in the layer list. Unrendered placeholders are skipped (you are asked first).

---

## 13. Finished panels: fixes, black & white, effect lines

Select a **panel** layer.

### 13.1 Fix an area (inpaint)
1. Brush tool (**B**): paint over the area to redo; **E** or Alt = eraser; **[ ]** = brush size. Or **Rectangle** /
   **Shape** (buttons in the panel's properties): drag a box, or click points / trace an outline; each adds to the
   area.
2. **Describe** what should be there (e.g. *black hair, plain wall behind*).
3. **Character**: pick the character when repainting part of them (hand, hair, face) so their LoRA is used; leave
   "none" for background and edges (a character's prompt there would draw a new tiny person).
4. Optional **LoRA** (an item, place or style LoRA; its trigger word goes in Describe) and its strength.
5. **Strength** (0.3–1), then **Inpaint**. The result is a new panel version.

### 13.2 Black & white (manga)
**Make B&W version** (a few seconds, no AI): ink lines, solid blacks and tones. Settings:
- **Style**: Screentone (flat tones per area, classic manga), Halftone (dot size follows the shading), Gray ink wash.
- **Tones**, **Dot size**, **Ink lines**, **Blacks**.
A new panel layer is made; the color one stays. On a B&W layer the button reads **Redo from the color panel**.

### 13.3 Manga effect lines
- **Focus lines**: lines from the edges toward a center you set with **Pick on the panel**, with a clear area around
  it (size, ragged edge).
- **Speed lines**: tapered parallel strokes (direction, length).
- Density, thickness, black or white lines; **Characters stay in front** (on by default: people are detected and the
  lines run behind them).
**Add effect lines** makes a new panel layer (a few seconds); each run draws new random lines.

---

## 14. Page mode

### Page settings (click empty page space)
- **Size**: Manga B5 (182 × 257 mm), A4, US comic (168 × 260 mm), Square; **DPI**; **Bleed** and **margin** (mm);
  **Gutter** and **border** (mm); **Reading** direction: left to right, or right to left (manga).
- **Layout**: 1 splash, 2 tiers, 3 tiers, 2×2 grid, 2×3 grid, Big top + 2, Manga 5, Manga 6 (or custom after
  splitting). **Fill frames with panels in order** assigns panels in reading order.
- Red dashes = trim (page edge), blue = safe area.
- **Credit mark**: a small, faint "Made with Comic Studio" at the bottom right of the page, inside the trim and
  in the margin. On by default for every page, shown on screen and in the export; untick it to remove it.
- **Black & white page**: every panel on the page in black & white with one setting. The page keeps its own B&W
  versions (your panels stay in color); it shows how many panels need an update, **Make / update B&W** refreshes them,
  and Export makes any missing ones.

### Frames
Click a frame: choose its **Panel**, **Zoom** (1–3×), drag inside the frame to move the image, **Reset framing**,
**Split |** / **Split ―** (into two frames), **Delete frame**. A frame shows its panel's newest final image.

### Speech bubbles
Bubble tool (**T** or 💬), click to add. Properties: **Type** (speech, thought, shout, caption), **Text**, **Font**
(default, Comic Sans MS, Segoe UI, Arial, Arial Black, Georgia), **Size** (pt), **Line** (outline width, mm),
**Width, height**; drag the bubble to move it and its tail tip to point it at the speaker; **To front**; Delete.

### Export
**Export PNG** (Finish section at the bottom of the right sidebar, or File → Export page PNG): the page at its print size and DPI including bleed. It is
downloaded and also saved to `output/comic_studio/pages/`. The credit mark is included unless you turned it off in the page settings.

---

## 15. Where your files are

| What | Where (inside the Comic Studio folder) |
|---|---|
| Projects | `bank/projects/<project>.json` (deleted ones in `bank/projects/_trash/`) |
| Panels, layers, renders | `ComfyUI/output/comic_studio/` (panels, layers, views, pages…) |
| Exported pages | `ComfyUI/output/comic_studio/pages/` |
| Library assets | `bank/assets/<kind>/<id>/` (picture gallery in `refs/`, training set in `dataset/`) |
| Panel-mode characters / locations | `bank/characters/`, `bank/locations/` (views, floor, depth maps) |
| Poses | `assets/comic_poses/single/` (+ samples in `assets/comic_poses/samples/`), tags in `bank/poses/single.yaml` |
| Option lists | `bank/taxonomy/` (your own additions in `bank/taxonomy/user/`) |
| LoRAs | `ComfyUI/models/loras/` |
| Everything above that starts with `bank/` | is `ComfyUI/user/comic_bank/` as ComfyUI sees it |

Renders live in ComfyUI's `output/` folder, not in the project file. Use **File → Pack project images** before moving
a project to another computer.

---

## 16. Limitations

Comic Studio runs large AI models on one consumer graphics card. These are the known limits, grouped by feature.

### Hardware and speed
- Built and tuned for an RTX 3070 (8 GB VRAM) with 16 GB RAM. The Qwen editing model needs about 21 GB of model data
  per job and leans on RAM: it works, but 32 GB RAM would make it faster and safer.
- One job at a time; renders wait while a LoRA trains. Times in chapter 1 are typical, not guaranteed.

### Characters and consistency
- Without a trained LoRA, a character is defined by tags: the face and small details can vary between renders.
  Train a LoRA for characters you use a lot.
- More than about three LoRAs at once fight each other; outfits and signature items are best trained together with
  the character.
- Back views and some turned poses often come out facing forward (the model tends to ignore back-facing skeletons);
  the sample pictures of "standing back" and "walking away" show this too.
- One-sided details (a mechanical arm) are painted inside the limb's mask from the pose skeleton; the render only
  roughly follows the skeleton, so the detail can spill a little or miss part of the limb.
- Very large items are described as "huge/oversized"; exact sizes of objects are not guaranteed.

### Poses
- Pose from picture finds people only, not animals (animal poses would need another model, and there is no animal
  pose guide for these image models).
- Raised hands far above the head can touch the frame edge; your own poses have a mirrored copy only if you make one.
- Only single-person poses are in the gallery; pair poses are chosen in the pair layer.
- Create → Pose: the figure only roughly follows words and instructions; left/right and unusual poses may need a few
  seeds or a fix in the skeleton editor. The editor is 2D (no depth): crossing limbs and turned bodies are guesses for
  the model. It edits body joints only (no fingers).

### Edits and Compose (Qwen)
- Edits keep identity well but not perfectly; very different poses or outfits can change details (hair color, shoe
  style). Image 2 copies what its picture shows (a coat picture with shoes brings the shoes).
- Never put names into instructions you expect to be drawn literally: the model can letter words onto the picture.
  The app avoids this in its own instructions.
- Compose can move people slightly and redraw small details; identity passes can zoom in (experimental).
- The color check compares each person's main colors: outfit changes are caught, small parts (hair, accessories) can
  slip through.
- Cast shadows: "soft" and "normal" limit how much darker things get outside the people, but shadows can still be
  heavier than wanted.

### Scene, scale and camera
- The floor is one area: painted separate pieces keep only the biggest.
- Walls: up to four flat, upright walls per view, found from the depth map. Curved walls, walls far down a corridor
  and walls hidden behind furniture can be missed; big cupboards or shelves can count as a wall (untick them).
  Snapping places the feet only: the pose is not changed to lean against the wall.
- Objects: found by shape and colour, so drawn styles can confuse it (a chalkboard may be called a screen), and small
  things (cups, books) are often merged into what they stand on. Distances come from the depth map: thin parts (chair
  legs, plant leaves) and objects whose outline blends into the background can hide a little too much or too little.
  Sit spots: the character is rendered on its own, so the render brings its own seat and covers the plate's chair
  (Make Panel blends it in); the pose is the library's one sitting pose, seen from the front. Only the feet position
  is checked against furniture, not the whole body.
- The scale assumes a flat floor; stairs, slopes and several floor levels are not modelled.
- High/low camera: cut-outs lean but are not truly foreshortened; the angle-aware render helps but a top-down view of a
  standing character remains an approximation.
- New camera angles: only moderate moves; everything outside the original picture is invented (turning 20° already
  leaves half the frame to the AI; reverse shots are not possible). Thin smears can remain on sharp edges. Each extra
  lighting of a new view is drawn separately.
- A picture added as a view is cropped to the location's proportions; its horizon is estimated (check it) and an
  eye-level camera is assumed.

### Crowds, creatures, pairs
- Crowds use generic looks (no LoRAs) and get only a light face pass; with a very low camera nobody may fit.
- Split crowds: people who overlap are divided along a straight line between them, so a strip of one person's
  clothes can end up on the neighbour (re-render or edit either one to clean it up). The person's name and Look come
  from the planned look, which the render does not always follow (e.g. hair length). Make Panel gives each person
  their own light face pass, so many split people make it a little slower.
- Creatures get no face pass; a rider's size relative to the creature is decided by the AI.
- Pair poses are a fixed list; two characters touching outside those poses need Compose.

### Finishing
- Black & white is made from the color image: busy textures can turn into noisy ink (lower Ink lines), and the
  result depends on the color panel's quality.
- Effect lines are drawn, not AI: each run is random; the "characters in front" mask comes from person detection and
  can miss unusual figures.
- Fix an area works on the panel picture; large repaints may not match the surrounding style perfectly.

### Pages and files
- Pages show each panel's newest visible final image; a page can mix color and B&W unless "Black & white page" is on.
- Speech bubbles are simple shapes (speech, thought, shout, caption) with five system fonts; there is no automatic
  lettering, text fitting or hyphenation, and no hand-lettered comic fonts are included.
- Renders live in ComfyUI's output folder: copying only the project file to another computer loses the images unless
  you **Pack project images** first.

---

## 17. Troubleshooting

| Problem | Try |
|---|---|
| The app does not load | Is ComfyUI running? Open http://127.0.0.1:8188 first. |
| A render fails with a missing node or model | **Documentation → Setup check** shows what is missing and downloads models. |
| "waiting in queue" for a long time | Another job (or a LoRA training) is running; it continues automatically. |
| A render failed | The status line shows the error. Re-render with a new seed; for memory errors close other GPU programs. |
| Characters are too big / small toward the back | Move the horizon (11.4) or set a camera height (11.5); or size one character by eye and **Fit camera to this size**. |
| Characters float or stand in walls | Check the floor (11.9); the "feet off the floor" badge shows it. |
| White edges around characters | Make Panel blends them; with Compose on they are redrawn into the scene. |
| Wrong colors after Compose | See the color check; Make Panel again (new seed) or use identity passes. |
| A pose is not followed | Lower complexity (fewer crossed limbs), try another seed, or use Edit by instruction. |
| Shadows too dark | Compose → Shadows: soft. |
| Location changed in Assets but not in panels | Location bar → **Update from Assets**. |
| A character is missing in Panel mode | Library → the character → **Use in panels** on. |

---

## 18. Glossary

| Term | Meaning |
|---|---|
| Asset | anything you create in Assets: character, location, clothing, accessory, object, creature |
| Plate | the location's background picture for a view and lighting |
| View | one camera position of a location (made in Assets, by New camera angle, or from a picture) |
| Lighting | a version of a view at another time, weather or season |
| Layer | one element of a panel (plate, character, pair, creature, crowd, finished panel) |
| Render | the AI drawing a layer (about a minute for a character) |
| Make Panel | turning the layout into one finished picture |
| Compose | Make Panel's AI redraw that blends characters into one picture |
| Seed | the random number behind a render; same seed + same settings = same result |
| Tags | the short keywords the image model understands (e.g. `long hair, red scarf`) |
| LoRA | a small trained add-on that teaches the model one specific character, item or place |
| Pose skeleton | the colored stick figure that guides a character's pose |
| Horizon | the camera's eye level in the picture |
| Scale | how tall a person is at each floor line of a view |
| Screentone | the dot patterns used for grey tones in printed manga |
| Qwen (Qwen-Image-Edit) | the AI model used for edits, Compose and new camera angles |

---

## 19. Credits
Third-party artwork in the app keeps its own license (the full list is in CREDITS.md, next to the pack's README):

- Render by Fahad Hashmi from <a href="https://thenounproject.com/browse/icons/term/render/" target="_blank" title="Render Icons">Noun Project</a> (CC BY 3.0): adapted (the cube and arrow redrawn) for the icon on the **Render** / **Re-render** buttons.
