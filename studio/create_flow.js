// Comic Studio, Assets > Create > Location / Item: step-by-step creators on one engine (same frame as the
// character creator: stepper on top, steps in the left sidebar, drawn tiles in the center, review + save + prompt
// in the right sidebar). A flow is a list of steps; a step is a list of cards; a card picks taxonomy options
// (one or several; cards may share a key, e.g. all the "place" cards of a location write the same pick).
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const SH = () => window.CSShapes;
  const COLORS = [["black", "#2b2b31"], ["white", "#ececf2"], ["grey", "#8d9098"], ["red", "#b8322e"], ["orange", "#e07a2e"],
    ["yellow", "#e6c23a"], ["green", "#3f8a4a"], ["blue", "#3f6fd0"], ["navy blue", "#2a3550"], ["purple", "#7a4cb0"],
    ["pink", "#e88ab0"], ["brown", "#6b4a32"], ["gold", "#d9b850"], ["silver", "#c4c8d0"]];
  const hexOf = (n) => (COLORS.find(([k]) => k === n) || [])[1];
  const o = (id, label) => [id, label];
  const PRESETS = [["portrait", "Portrait", 896, 1152], ["landscape", "Landscape", 1216, 832], ["square", "Square", 1024, 1024],
    ["wide", "Wide", 1344, 768], ["tall", "Tall", 768, 1344]];

  // ---------------------------------------------------------------- flows
  const sceneOf = (sel, size) => ({ loc: sel.loc, io: sel.io, time: sel.time, season: sel.season, weather: sel.weather,
    light: [].concat(sel.light || [], sel.sources || []), camera: [sel.angle, sel.dist].concat(sel.lens || []).filter(Boolean),
    details: [].concat(sel.details || []), ...(size || {}) });
  const FLOWS = {
    location: {
      domains: ["location"], label: "Location",
      steps: [
        { id: "place", label: "Place", sub: "where it is", cards: [
          { key: "io", title: "Interior / exterior", one: true, opts: [o("indoors", "Indoors"), o("outdoors", "Outdoors")] },
          { key: "loc", name: "Place", title: "Indoor places", one: true, note: "pick one place (from any of these cards)", show: (s) => s.io !== "outdoors", opts: [
            o("classroom", "Classroom"), o("bedroom", "Bedroom"), o("living_room", "Living room"), o("kitchen", "Kitchen"), o("bathroom", "Bathroom"),
            o("office", "Office"), o("hallway", "Hallway"), o("library", "Library"), o("cafe", "Cafe"), o("restaurant", "Restaurant"),
            o("bar_place", "Bar"), o("shop", "Shop"), o("hospital", "Hospital"), o("church", "Church"), o("stage", "Stage"),
            o("locker_room", "Locker room"), o("pool", "Indoor pool"), o("onsen", "Onsen"), o("prison", "Prison"), o("dungeon", "Dungeon"),
            o("train_interior", "Train"), o("car_interior", "Car")] },
          { key: "loc", title: "Outdoors & nature", one: true, show: (s) => s.io !== "indoors", opts: [
            o("street", "Street"), o("city", "City"), o("cityscape", "Cityscape"), o("alley", "Alley"), o("road", "Road"), o("park", "Park"),
            o("garden", "Garden"), o("forest", "Forest"), o("field", "Field"), o("flower_field", "Flower field"), o("mountain", "Mountain"),
            o("cliff", "Cliff"), o("cave", "Cave"), o("waterfall", "Waterfall"), o("river", "River"), o("lake", "Lake"), o("beach", "Beach"),
            o("ocean", "Ocean"), o("desert", "Desert"), o("bridge", "Bridge"), o("village", "Village")] },
          { key: "loc", title: "Buildings & landmarks", one: true, show: (s) => s.io !== "indoors", opts: [
            o("house", "House"), o("school", "School"), o("skyscraper", "Skyscraper"), o("rooftop", "Rooftop"), o("castle", "Castle"),
            o("ruins", "Ruins"), o("tower", "Tower"), o("shrine", "Shrine"), o("temple", "Temple")] },
          { key: "loc", title: "Other worlds", one: true, opts: [o("space", "Space"), o("moon", "Moon"), o("underwater", "Underwater")] },
        ] },
        { id: "time", label: "Time & weather", sub: "time, season, weather", cards: [
          { key: "time", title: "Time of day", one: true, opts: [o("morning", "Morning"), o("day", "Day"), o("sunset", "Sunset"), o("twilight", "Twilight"),
            o("night", "Night"), o("dark_night", "Dark night")] },
          { key: "season", title: "Season", one: true, opts: [o("spring", "Spring"), o("summer", "Summer"), o("autumn", "Autumn"), o("winter", "Winter")] },
          { key: "weather", title: "Weather", one: true, opts: [o("clear", "Clear"), o("cloudy", "Cloudy"), o("overcast", "Overcast"), o("rain", "Rain"),
            o("storm", "Storm"), o("snow", "Snow"), o("fog", "Fog"), o("wind", "Wind")] },
        ] },
        { id: "light", label: "Lighting", sub: "light and mood", cards: [
          { key: "light", title: "Light & shadow", note: "any number", opts: [o("light_rays", "Light rays"), o("dappled_sunlight", "Dappled sunlight"),
            o("spotlight", "Spotlight"), o("moonlight", "Moonlight"), o("window_shadow", "Window shadow"), o("dim_lighting", "Dim lighting"),
            o("shadow", "Shadow"), o("dark", "Dark")] },
          { key: "sources", title: "Light sources", note: "any number", opts: [o("fire", "Fire"), o("lantern", "Lantern"), o("lamp", "Lamp"),
            o("lamppost", "Lamppost"), o("chandelier", "Chandelier"), o("ceiling_light", "Ceiling light"), o("candle", "Candle"), o("torch", "Torch")] },
        ] },
        { id: "camera", label: "Camera", sub: "canvas, angle, lens", cards: [
          { key: "_canvas", title: "Canvas", note: "sets W x H in the top bar (exact size there)", canvas: true },
          { key: "angle", title: "Angle", one: true, none: "Default", opts: [o("straight_on", "Straight on"), o("from_above", "From above"),
            o("from_below", "From below"), o("from_side", "From the side"), o("dutch_angle", "Dutch angle")] },
          { key: "dist", title: "Distance", one: true, none: "Default", opts: [o("wide_shot", "Wide shot"), o("very_wide_shot", "Very wide shot")] },
          { key: "lens", title: "Lens & depth", note: "any number", opts: [o("depth_of_field", "Depth of field"), o("blurry_background", "Blurry background"),
            o("vanishing_point", "Vanishing point"), o("foreshortening", "Foreshortening"), o("fisheye", "Fisheye"), o("isometric", "Isometric")] },
        ] },
        { id: "details", label: "Details", sub: "elements, your own tags", cards: [
          { key: "details", title: "Scene details", note: "any number", opts: [o("cherry_blossoms", "Cherry blossoms"), o("falling_leaves", "Falling leaves"),
            o("falling_petals", "Falling petals"), o("puddle", "Puddle"), o("sunlight", "Sunlight"), o("light_particles", "Light particles"),
            o("fireflies", "Fireflies"), o("star_sky", "Starry sky"), o("fireworks", "Fireworks"), o("campfire", "Campfire"), o("fireplace", "Fireplace"),
            o("torii", "Torii"), o("sliding_doors", "Sliding doors"), o("open_door", "Open door"), o("doorway", "Doorway")] },
          { key: "_extra", title: "Extra tags", text: "extra_tags", note: "anything the cards don't offer; added as written", placeholder: "e.g. neon signs, vending machine, graffiti" },
          { key: "_neg", title: "Negative tags", text: "extra_neg", note: "what to keep out", placeholder: "e.g. people, text, cars" },
        ] },
      ],
      tileArt: (sel, size) => SH().scene(sceneOf(sel, size)),
      preview: (sel, size) => SH().scene(sceneOf(sel, size)),
      extra: () => { const [w, h] = window.CSCreateNew.size(); const r = w / h;
        const near = PRESETS.reduce((a, p) => (Math.abs(p[2] / p[3] - r) < Math.abs(a[2] / a[3] - r) ? p : a));
        return { size: [w, h], aspect: near[0] }; },
    },
    clothing: {
      domains: ["clothing", "accessories"], label: "Clothing",
      steps: [
        { id: "type", label: "Type", sub: "what piece", cards: [
          { key: "type", name: "Piece", title: "Tops", one: true, note: "pick one piece (from any of these cards)", opts: [o("shirt", "Shirt"), o("t_shirt", "T-shirt"),
            o("collared_shirt", "Collared shirt"), o("dress_shirt", "Dress shirt"), o("blouse", "Blouse"), o("sweater", "Sweater"), o("hoodie", "Hoodie"),
            o("turtleneck", "Turtleneck"), o("crop_top", "Crop top"), o("tank_top", "Tank top"), o("camisole", "Camisole"), o("vest", "Vest"), o("sweater_vest", "Sweater vest")] },
          { key: "type", title: "Outerwear", one: true, opts: [o("jacket", "Jacket"), o("blazer", "Blazer"), o("cardigan", "Cardigan"), o("coat", "Coat"),
            o("trench_coat", "Trench coat"), o("cape", "Cape"), o("cloak", "Cloak")] },
          { key: "type", title: "Bottoms", one: true, opts: [o("pants", "Pants"), o("jeans", "Jeans"), o("skirt", "Skirt"), o("pleated_skirt", "Pleated skirt"),
            o("miniskirt", "Miniskirt"), o("long_skirt", "Long skirt"), o("shorts", "Shorts"), o("short_shorts", "Short shorts"), o("denim_shorts", "Denim shorts")] },
          { key: "type", title: "Dresses & full outfits", one: true, opts: [o("dress", "Dress"), o("school_uniform", "School uniform"), o("serafuku", "Serafuku"),
            o("suit", "Suit"), o("maid", "Maid"), o("military_uniform", "Military uniform"), o("armor", "Armor"), o("kimono", "Kimono"), o("yukata", "Yukata"),
            o("qipao", "Qipao"), o("gym_uniform", "Gym uniform")] },
          { key: "type", title: "Legwear", one: true, opts: [o("thighhighs", "Thighhighs"), o("pantyhose", "Pantyhose"), o("kneehighs", "Kneehighs"),
            o("socks", "Socks"), o("leggings", "Leggings")] },
          { key: "type", title: "Footwear", one: true, opts: [o("shoes", "Shoes"), o("sneakers", "Sneakers"), o("loafers", "Loafers"), o("boots", "Boots"),
            o("knee_boots", "Knee boots"), o("thigh_boots", "Thigh boots"), o("high_heels", "High heels"), o("sandals", "Sandals")] },
          { key: "type", title: "Headwear", one: true, opts: [o("hat", "Hat"), o("baseball_cap", "Baseball cap"), o("beret", "Beret"), o("beanie", "Beanie"),
            o("witch_hat", "Witch hat"), o("top_hat", "Top hat"), o("straw_hat", "Straw hat"), o("hood", "Hood"), o("helmet", "Helmet"), o("crown", "Crown")] },
        ] },
        { id: "look", label: "Look", sub: "color, pattern, details", cards: [
          { key: "_color", title: "Color", note: "goes on the piece's main tag (e.g. 'red jacket')", colors: true },
          { key: "pattern", title: "Pattern", one: true, none: "Plain", opts: [o("floral_print", "Floral"), o("animal_print", "Animal print"),
            o("polka_dot", "Polka dot"), o("camouflage", "Camouflage")] },
          { key: "sleeves", title: "Sleeves", one: true, none: "Default", opts: [o("long_sleeves", "Long"), o("short_sleeves", "Short"),
            o("puffy_sleeves", "Puffy"), o("sleeves_rolled_up", "Rolled up")] },
          { key: "trim", title: "Trim & state", note: "any number", opts: [o("frills", "Frills"), o("fur_trim", "Fur trim"), o("lace_trim", "Lace trim"),
            o("ribbon_trim", "Ribbon trim"), o("gold_trim", "Gold trim"), o("torn_clothes", "Torn")] },
        ] },
        { id: "details", label: "Details", sub: "model, your own tags", cards: [
          { key: "_model", title: "Shown on", one: true, model: true, note: "who wears it in the Worn render", opts: [o("female", "Female model"), o("male", "Male model")] },
          { key: "_extra", title: "Extra tags", text: "extra_tags", note: "anything the cards don't offer; added as written", placeholder: "e.g. high collar, silver buttons, double-breasted" },
          { key: "_neg", title: "Negative tags", text: "extra_neg", note: "what to keep out", placeholder: "e.g. hood, logo" },
        ] },
      ],
      tileArt: (sel, _s, color) => clothArt(sel, color),
      preview: (sel, _s, color) => clothArt(sel, color),
      extra: (st) => ({ ...(st.color ? { color: st.color } : {}), model: st.sel._model || "female" }),
    },
    accessory: {
      domains: ["clothing", "accessories"], label: "Accessory",
      steps: [
        { id: "type", label: "Type", sub: "what accessory", cards: [
          { key: "type", name: "Accessory", title: "Head & hair", one: true, note: "pick one (from any of these cards)", opts: [o("hairband", "Hairband"),
            o("hair_ribbon", "Hair ribbon"), o("headband", "Headband"), o("hairclip", "Hairclip"), o("hair_ornament", "Hair ornament"),
            o("hair_flower", "Hair flower"), o("crown", "Crown")] },
          { key: "type", title: "Face", one: true, opts: [o("glasses", "Glasses"), o("sunglasses", "Sunglasses"), o("mask", "Mask")] },
          { key: "type", title: "Neck", one: true, opts: [o("necklace", "Necklace"), o("choker", "Choker"), o("scarf", "Scarf"), o("necktie", "Necktie"), o("bowtie", "Bowtie")] },
          { key: "type", title: "Arms & hands", one: true, opts: [o("gloves", "Gloves"), o("fingerless_gloves", "Fingerless gloves"), o("bracelet", "Bracelet"),
            o("wristwatch", "Wristwatch"), o("ring", "Ring")] },
          { key: "type", title: "Waist & ears", one: true, opts: [o("belt", "Belt"), o("earrings", "Earrings")] },
        ] },
        { id: "look", label: "Look", sub: "color", cards: [
          { key: "_color", title: "Color", note: "goes on the accessory's main tag (e.g. 'gold necklace')", colors: true },
        ] },
        { id: "details", label: "Details", sub: "your own tags", cards: [
          { key: "_extra", title: "Extra tags", text: "extra_tags", note: "anything the cards don't offer; added as written", placeholder: "e.g. heart pendant, pearl, spiked" },
          { key: "_neg", title: "Negative tags", text: "extra_neg", note: "what to keep out", placeholder: "" },
        ] },
      ],
      tileArt: (sel, _s, color) => accArt(sel, color),
      preview: (sel, _s, color) => accArt(sel, color),
      extra: (st) => (st.color ? { color: st.color } : {}),
    },
    creature: {
      domains: ["creatures"], label: "Creature",
      steps: [
        { id: "type", label: "Type", sub: "what animal", cards: [
          { key: "type", name: "Creature", title: "Pets & small animals", one: true, note: "pick one (from any of these cards)", opts: [o("cat", "Cat"),
            o("black_cat", "Black cat"), o("kitten", "Kitten"), o("dog", "Dog"), o("puppy", "Puppy"), o("rabbit", "Rabbit"), o("hamster", "Hamster"),
            o("mouse_animal", "Mouse"), o("squirrel", "Squirrel"), o("hedgehog", "Hedgehog"), o("ferret", "Ferret")] },
          { key: "type", title: "Wild & farm animals", one: true, opts: [o("fox", "Fox"), o("wolf", "Wolf"), o("bear", "Bear"), o("panda", "Panda"),
            o("deer", "Deer"), o("horse", "Horse"), o("cow", "Cow"), o("sheep", "Sheep"), o("pig", "Pig"), o("goat", "Goat"), o("monkey", "Monkey"),
            o("tiger", "Tiger"), o("lion", "Lion"), o("elephant", "Elephant")] },
          { key: "type", title: "Birds & bugs", one: true, opts: [o("bird", "Bird"), o("butterfly", "Butterfly"), o("bee", "Bee"), o("spider", "Spider"),
            o("dragonfly", "Dragonfly"), o("ladybug", "Ladybug")] },
          { key: "type", title: "Water & reptiles", one: true, opts: [o("fish", "Fish"), o("goldfish", "Goldfish"), o("koi", "Koi"), o("shark", "Shark"),
            o("dolphin", "Dolphin"), o("orca", "Orca"), o("whale", "Whale"), o("octopus", "Octopus"), o("squid", "Squid"), o("starfish", "Starfish"),
            o("snake", "Snake"), o("lizard", "Lizard"), o("turtle", "Turtle"), o("frog", "Frog"), o("crocodilian", "Crocodile")] },
          { key: "type", title: "Fantasy creatures", one: true, opts: [o("dragon", "Dragon"), o("wyvern", "Wyvern"), o("unicorn", "Unicorn"),
            o("pegasus", "Pegasus"), o("griffin", "Griffin"), o("phoenix", "Phoenix"), o("golem", "Golem"), o("slime", "Slime")] },
        ] },
        { id: "look", label: "Look", sub: "color, pose", cards: [
          { key: "_color", title: "Color", note: "goes on the creature's main tag (e.g. 'white wolf')", colors: true },
          { key: "pose", title: "Pose", one: true, opts: [o("standing", "Standing"), o("sitting", "Sitting"), o("lying", "Lying"), o("sleeping", "Sleeping"),
            o("running", "Running"), o("flying", "Flying"), o("swimming", "Swimming")] },
        ] },
        { id: "details", label: "Details", sub: "features, your own tags", cards: [
          { key: "features", title: "Features", note: "any number", opts: [o("wings", "Wings"), o("horns", "Horns"), o("glowing_eyes", "Glowing eyes"),
            o("collar", "Collar"), o("scales", "Scales"), o("feathers", "Feathers")] },
          { key: "_extra", title: "Extra tags", text: "extra_tags", note: "anything the cards don't offer; added as written", placeholder: "e.g. three tails, fluffy, battle scars" },
          { key: "_neg", title: "Negative tags", text: "extra_neg", note: "what to keep out", placeholder: "e.g. human, anthro" },
        ] },
      ],
      tileArt: (sel, _s, color) => SH().creature(sel.type, { color: hexOf(color), pose: sel.pose, features: sel.features || [] }),
      preview: (sel, _s, color) => SH().creature(sel.type, { color: hexOf(color), pose: sel.pose, features: sel.features || [] }),
      extra: (st) => ({ ...(st.color ? { color: st.color } : {}), ...(st.meta.size_m ? { size_m: st.meta.size_m } : {}) }),
    },
    item: {
      domains: ["items", "accessories", "location"], label: "Object",
      steps: [
        { id: "type", label: "Type", sub: "what it is", cards: [
          { key: "type", name: "Item", title: "Melee weapons", one: true, note: "pick one item (from any of these cards)", opts: [o("sword", "Sword"), o("katana", "Katana"),
            o("energy_sword", "Energy sword"), o("rapier", "Rapier"), o("knife", "Knife"), o("dagger", "Dagger"), o("axe", "Axe"), o("hammer", "Hammer"),
            o("spear", "Spear"), o("polearm", "Polearm"), o("trident", "Trident"), o("scythe", "Scythe")] },
          { key: "type", title: "Ranged & firearms", one: true, opts: [o("bow_weapon", "Bow"), o("crossbow", "Crossbow"), o("shuriken", "Shuriken"),
            o("handgun", "Handgun"), o("revolver", "Revolver"), o("assault_rifle", "Assault rifle"), o("sniper_rifle", "Sniper rifle"), o("shotgun", "Shotgun")] },
          { key: "type", title: "Gear & tools", one: true, opts: [o("shield", "Shield"), o("staff", "Staff"), o("wand", "Wand"), o("sheath", "Sheath"),
            o("lantern", "Lantern"), o("umbrella", "Umbrella"), o("key", "Key"), o("book", "Book"), o("bag", "Bag"), o("camera", "Camera")] },
          { key: "type", title: "Tech & music", one: true, opts: [o("cellphone", "Phone"), o("laptop", "Laptop"), o("headphones", "Headphones"),
            o("microphone", "Microphone"), o("guitar", "Guitar")] },
          { key: "type", title: "Food, drink & more", one: true, opts: [o("cup", "Cup"), o("bottle", "Bottle"), o("drink", "Drink"), o("fruit", "Fruit"),
            o("cake", "Cake"), o("rose", "Rose"), o("sunflower", "Sunflower"), o("ball", "Ball")] },
        ] },
        { id: "look", label: "Look", sub: "color, size, condition", cards: [
          { key: "_color", title: "Color", note: "goes on the item's main tag (e.g. 'red umbrella')", colors: true },
          { key: "size", title: "Size", one: true, opts: [o("miniature", "Miniature"), o("normal", "Normal"), o("oversized", "Oversized"), o("huge_weapon", "Huge (weapon)")] },
          { key: "condition", title: "Condition", one: true, opts: [o("new", "New"), o("worn", "Worn"), o("broken", "Broken"), o("bloody", "Bloody"), o("rusty", "Rusty")] },
        ] },
        { id: "details", label: "Details", sub: "design, your own tags", cards: [
          { key: "traits", title: "Design", note: "any number", opts: [o("glowing_weapon", "Glowing"), o("ornate_weapon", "Ornate"), o("cute_weapon", "Cute")] },
          { key: "_extra", title: "Extra tags", text: "extra_tags", note: "anything the cards don't offer; added as written", placeholder: "e.g. crystal blade, engraved runes, leather grip" },
          { key: "_neg", title: "Negative tags", text: "extra_neg", note: "what to keep out", placeholder: "e.g. hands, person" },
        ] },
      ],
      tileArt: (sel, _s, color) => SH().item(sel.type, { color: hexOf(color), size: sel.size, condition: sel.condition, traits: sel.traits || [] }),
      preview: (sel, _s, color) => SH().item(sel.type, { color: hexOf(color), size: sel.size, condition: sel.condition, traits: sel.traits || [] }),
      extra: (st) => ({ ...(st.color ? { color: st.color } : {}), ...(st.meta.length_cm ? { length_cm: st.meta.length_cm } : {}) }),
    },
  };

  // clothing / accessory drawings: the piece on a plain model (shapes shared with the character Outfit step)
  const ACC_SHAPE = { hairband: "hairband", hair_ribbon: "ribbon", headband: "hairband", hairclip: "hairclip", hair_ornament: "hair_ornament",
    hair_flower: "hair_flower", crown: "crown", glasses: "glasses", sunglasses: "sunglasses", mask: "mask", necklace: "necklace", choker: "choker",
    scarf: "scarf", necktie: "necktie", bowtie: "bowtie", gloves: "gloves", fingerless_gloves: "fingerless", bracelet: "bracelet", wristwatch: "bracelet",
    ring: "ring", belt: "belt", earrings: "earrings" };
  const ACC_CROP = { hairband: "head", hair_ribbon: "head", headband: "head", hairclip: "head", hair_ornament: "head", hair_flower: "head", crown: "head",
    glasses: "head", sunglasses: "head", mask: "head", earrings: "head", necklace: "upper", choker: "upper", scarf: "upper", necktie: "upper", bowtie: "upper" };
  function clothArt(sel, color) {
    const g = sel._model || "female", wear = sel.type && window.CSCharStep ? window.CSCharStep.shapesFor(sel.type, color, g) : [];
    return SH().figure(g, [], { color: "#d8c3b2", wear });
  }
  function accArt(sel, color) {
    const sh = ACC_SHAPE[sel.type];
    return SH().figure("female", [], { color: "#d8c3b2", crop: ACC_CROP[sel.type] || (sel.type ? undefined : "upper"),
      wear: sh ? [{ shape: sh, color: hexOf(color) || "#d9b850" }] : [] });
  }

  // ---------------------------------------------------------------- state + trees
  let main = null, kind = null, F = null, st = null, T = {}, promptTimer = null;
  const key = (k) => "comicStudio.cn.flow." + k;
  const load = (k) => { try { return JSON.parse(localStorage.getItem(key(k)) || "{}") || {}; } catch (e) { return {}; } };
  const keep = () => { try { localStorage.setItem(key(kind), JSON.stringify(st)); } catch (e) { /* ignore */ } };
  const fresh = () => ({ step: F.steps[0].id, sel: {}, meta: {}, color: null });
  async function trees() {
    for (const d of F.domains) {
      if (T[d]) continue;
      const t = await fetch(`/comic/api/taxonomy/${d}`).then((r) => r.json());
      const ix = {}, tag = {};
      const walk = (ns) => ns.forEach((n) => { ix[n.id] = n; if (n.tags && !tag[n.tags]) tag[n.tags] = n; walk(n.children || []); });
      walk(t.nodes);
      T[d] = new Proxy(ix, { get: (x, id) => (x[id] && x[id].tags != null ? x[id] : tag[String(id).replace(/_/g, " ")] || x[id]) });
    }
  }
  const nodeOf = (id) => { for (const d of F.domains) { const n = T[d] && T[d][id]; if (n) return [d, n]; } return [null, null]; };
  const sizeNow = () => (kind === "location" && window.CSCreateNew ? (([w, h]) => ({ w, h }))(window.CSCreateNew.size()) : {});
  function picks() {
    const p = [], seen = new Set();
    for (const s of F.steps) for (const c of s.cards) {
      if (c.text || c.colors || c.canvas || c.model || seen.has(c.key)) continue;
      seen.add(c.key);
      for (const id of [].concat(st.sel[c.key] || [])) { const [d, n] = nodeOf(id); if (n && n.tags) p.push({ d, id: n.id }); }
    }
    return p;
  }

  // ---------------------------------------------------------------- rendering
  const tile = (g, v, art, label, { sel, dis, title } = {}) => `<button class="cn-opt ${sel ? "sel" : ""}" data-g="${g}" data-v="${esc(v)}" ${dis ? "disabled" : ""}
    title="${esc(title || "")}">${art}<span class="lb">${esc(label)}</span></button>`;
  const card = (n, title, note, body, cls = "") => `<div class="cr-card cn-step ${cls}"><h3><span class="num">${n}</span>${title}<span class="note">${note || ""}</span></h3>${body}</div>`;
  function cardHtml(c, n) {
    const size = sizeNow();
    if (c.text) return card(n, c.title, c.note, `<textarea data-text="${c.text}" rows="${c.text === "extra_tags" ? 3 : 2}" placeholder="${esc(c.placeholder || "")}">${esc(st.meta[c.text] || "")}</textarea>`);
    if (c.canvas) {
      const [w, h] = window.CSCreateNew.size();
      return card(n, c.title, `${c.note.replace("in the top bar", "in Canvas & scale")} (now ${w} x ${h})`, `<div class="cn-opts">${PRESETS.map(([id, label, pw, ph]) =>
        tile("canvas", id, F.tileArt(st.sel, { w: pw, h: ph }).replace('class="sil scene"', `class="sil scene" style="width:${Math.round(pw * Math.min(104 / pw, 78 / ph))}px;height:${Math.round(ph * Math.min(104 / pw, 78 / ph))}px"`),
          `${label} ${pw}x${ph}`, { sel: pw === w && ph === h })).join("")}</div>`);
    }
    if (c.colors) return card(n, c.title, c.note, `<div class="cn-opts">${[["", "None"]].concat(COLORS.map(([k]) => [k, k])).map(([k, label]) =>
      tile("color", k, F.tileArt(st.sel, size, k || null), label, { sel: (st.color || "") === k })).join("")}</div>`);
    if (c.show && !c.show(st.sel)) return "";
    if (c.model) { const cur = st.sel._model || "female";
      return card(n, c.title, c.note, `<div class="cn-opts">${c.opts.map(([id, label]) => { const s = { ...st.sel, _model: id };
        return tile("k:_model", id, F.tileArt(s, size, st.color), label, { sel: cur === id }); }).join("")}</div>`); }
    const cur = [].concat(st.sel[c.key] || []);
    const art = (v) => { const s = { ...st.sel }; if (c.one) s[c.key] = v; else s[c.key] = [...new Set(cur.concat(v ? [v] : []))]; return F.tileArt(s, size, st.color); };
    const tiles = (c.none ? [tile("k:" + c.key, "", art(undefined), c.none, { sel: !cur.length })] : []).concat(c.opts.map(([id, label]) => {
      const [, nd] = nodeOf(id);
      return tile("k:" + c.key, id, art(id), label, { sel: cur.includes(id), dis: !nd, title: nd ? nd.tags || "no tag" : "not in the option list" });
    }));
    return card(n, c.title, c.note || (c.one ? "pick one" : "any number"), `<div class="cn-opts">${tiles.join("")}</div>`, `cn-flowcard cn-${kind}`);
  }
  const counts = () => Object.fromEntries(F.steps.map((s) => [s.id, s.cards.reduce((n, c) =>
    n + (c.text ? (st.meta[c.text] ? 1 : 0) : c.colors ? (st.color ? 1 : 0) : c.canvas ? 0 : 0), 0) +
    [...new Set(s.cards.filter((c) => !c.text && !c.colors && !c.canvas).map((c) => c.key))].reduce((n, k) => n + [].concat(st.sel[k] || []).length, 0)]));
  function stepperHtml() {
    const n = counts(), cur = F.steps.findIndex((s) => s.id === st.step);
    return `<div class="cn-stepper">${F.steps.map((s, i) => `${i ? `<span class="ln ${i <= cur ? "past" : ""}"></span>` : ""}
      <button class="st ${s.id === st.step ? "on" : ""} ${n[s.id] ? "has" : ""}" data-step="${s.id}" title="${s.label}${n[s.id] ? ` (${n[s.id]} set)` : ""}">
        <span class="dot">${n[s.id] && s.id !== st.step ? "&#x2713;" : i + 1}</span><span class="lb">${s.label}</span></button>`).join("")}</div>`;
  }
  function drawLeft() {
    const side = document.querySelector("#createNew .cn-left"); if (!side) return;
    const n = counts();
    side.innerHTML = `<div class="cn-leftsize">${window.CSCreateNew.sizeBox(kind, { cm: st.meta.length_cm, sm: st.meta.size_m })}</div><div class="cn-steps"><h4>${F.label}</h4>${F.steps.map((s, i) => `
      <button class="cn-stepbtn ${st.step === s.id ? "on" : ""}" data-step="${s.id}"><span class="num">${i + 1}</span>
        <span class="tx"><b>${s.label}</b><i>${s.sub}</i></span><span class="ct">${n[s.id]} set</span></button>`).join("")}</div>`;
    side.querySelectorAll("[data-step]").forEach((b) => b.onclick = () => go(b.dataset.step));
    window.CSCreateNew.bindSizeBox(kind, { redraw: drawLeft, onCm: (cm) => { st.meta.length_cm = cm; keep(); drawLeft(); drawRight(); },
      onSm: (sm) => { st.meta.size_m = sm; keep(); drawLeft(); drawRight(); } });
  }
  function summary() {
    return F.steps.map((s) => {
      const items = [], seen = new Set();
      for (const c of s.cards) {
        if (c.text) { if (st.meta[c.text]) items.push([c.title, st.meta[c.text]]); continue; }
        if (c.colors) { if (st.color) items.push(["Color", st.color]); continue; }
        if (c.canvas) { const [w, h] = window.CSCreateNew.size(); items.push(["Canvas", `${w} x ${h}`]); continue; }
        if (seen.has(c.key)) continue; seen.add(c.key);
        const all = F.steps.flatMap((x) => x.cards).filter((x) => x.key === c.key).flatMap((x) => x.opts || []);
        for (const id of [].concat(st.sel[c.key] || [])) items.push([c.name || c.title, (all.find(([i]) => i === id) || [, id])[1]]);
      }
      return [s.id, s.label, items];
    });
  }
  function drawRight() {
    const side = document.querySelector("#createNew .cn-right"); if (!side) return;
    const old = side.querySelector(".cn-sidescroll"), y = old ? old.scrollTop : 0, M = st.meta;
    const rows = summary().map(([id, label, items]) => `<div class="cn-sumrow"><b>${label}</b> <a data-goto="${id}">edit</a>
      <div class="cn-chips">${items.length ? items.map(([k, v]) => `<span class="chip" title="${esc(k)}">${esc(v)}<i>${esc(k)}</i></span>`).join("") : '<span class="note">nothing picked</span>'}</div></div>`).join("");
    side.innerHTML = `<div class="cn-sidescroll"><div class="cn-sidebox"><h4>Review</h4><div class="cn-revbig cn-${kind}">${F.preview(st.sel, sizeNow(), st.color)}</div>
        <div class="cn-revsum">${rows}</div></div>
      <div class="cn-sidebox"><h4>Save</h4>
        <label class="cn-lbl">Name<input id="cfName" value="${esc(M.name || "")}" placeholder="${kind === "location" ? "e.g. Rainy rooftop" : "e.g. Grandfather's katana"}"></label>
        <label class="cn-lbl">Notes<input id="cfNotes" value="${esc(M.notes || "")}" placeholder="story notes..."></label></div></div>
      <div class="cr-rfoot"><h4>Prompt</h4><div id="cfPrompt" class="cr-prompt"><span class="note">...</span></div>
        <div class="btns"><button class="primary" id="cfSave">Save to Library</button>
          ${M.savedId ? `<button id="cfOpen" title="Open it in the Library to render${kind === "location" ? ", make variants and use it in panels" : " and train it"}">Open in Library</button>` : ""}
          <button id="cfNew" title="Clear every step and start another ${F.label.toLowerCase()}">New ${F.label.toLowerCase()}</button></div>
        <div id="cfMsg" class="cr-msg">${M.savedId ? `Saved as <b>${esc(M.savedName)}</b>. In the Library: ${kind === "location" ? "Scenery to render it, then Use as panel location" : kind === "creature" ? "Full body to render it (Library > Creatures)" : "render it, then wear it from a character"}.` : ""}</div></div>`;
    side.querySelector(".cn-sidescroll").scrollTop = y;
    side.querySelectorAll("[data-goto]").forEach((a) => a.onclick = () => go(a.dataset.goto));
    $("cfName").oninput = (e) => { M.name = e.target.value; keep(); };
    $("cfNotes").oninput = (e) => { M.notes = e.target.value; keep(); };
    $("cfSave").onclick = save;
    if ($("cfOpen")) $("cfOpen").onclick = openInLibrary;
    $("cfNew").onclick = () => { if (!confirm(`Clear every step and start a new ${kind}? (Saved ones stay in the Library.)`)) return;
      window.CSCreateNew.clearEditing(); st = fresh(); keep(); draw(); };
  }
  function draw() {
    if (!F.steps.some((s) => s.id === st.step)) st.step = F.steps[0].id;
    const i = F.steps.findIndex((s) => s.id === st.step), step = F.steps[i];
    main.innerHTML = `${stepperHtml()}<div class="cn-flow">${step.cards.map((c, k) => cardHtml(c, k + 1)).join("")}
      <div class="cn-nav"><div class="btns">${i > 0 ? `<button id="cfBack">&#x2039; ${F.steps[i - 1].label}</button>` : ""}
        ${i < F.steps.length - 1 ? `<button id="cfNext" class="primary">${F.steps[i + 1].label} &#x203A;</button>` : ""}
        <span class="grow"></span><button id="cfReset">Clear this step</button></div></div></div>`;
    main.querySelectorAll(".cn-stepper [data-step]").forEach((b) => b.onclick = () => go(b.dataset.step));
    main.querySelectorAll(".cn-opt").forEach((b) => b.onclick = () => choose(b.dataset.g, b.dataset.v));
    main.querySelectorAll("[data-text]").forEach((t) => { t.oninput = () => { st.meta[t.dataset.text] = t.value; keep(); refreshPrompt(); };
      t.onchange = () => { drawRight(); drawLeft(); }; });
    if ($("cfBack")) $("cfBack").onclick = () => go(F.steps[i - 1].id);
    if ($("cfNext")) $("cfNext").onclick = () => go(F.steps[i + 1].id);
    $("cfReset").onclick = () => {
      for (const c of step.cards) { if (c.text) delete st.meta[c.text]; else if (c.colors) st.color = null; else if (!c.canvas) delete st.sel[c.key]; }
      keep(); draw();
    };
    drawLeft(); drawRight(); refreshPrompt();
  }
  function go(step) { st.step = step; keep(); draw(); main.scrollTop = 0; }
  function choose(g, v) {
    if (g === "canvas") { const p = PRESETS.find(([id]) => id === v); window.CSCreateNew.setSize(p[2], p[3]); return; }   // re-renders via create_new
    if (g === "color") st.color = v || null;
    else {
      const k = g.slice(2), c = F.steps.flatMap((s) => s.cards).find((x) => x.key === k);
      if (c.one) st.sel[k] = !v || st.sel[k] === v ? undefined : v;
      else { const s = new Set([].concat(st.sel[k] || [])); s.has(v) ? s.delete(v) : s.add(v); st.sel[k] = [...s]; }
    }
    const y = main.scrollTop; keep(); draw(); main.scrollTop = y;
  }
  function body() {
    return { kind, picks: picks(), extra_tags: st.meta.extra_tags || "", extra_neg: st.meta.extra_neg || "", ...F.extra(st) };
  }
  function refreshPrompt() {
    clearTimeout(promptTimer);
    promptTimer = setTimeout(async () => {
      const el = $("cfPrompt"); if (!el) return;
      const b = body();
      if (!b.picks.length && !b.extra_tags) { el.innerHTML = `<span class="note">Pick options to see the tags.</span>`; return; }
      try {
        const r = await fetch("/comic/api/asset_prompt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then((x) => x.json());
        el.innerHTML = `<div><span class="dl">+</span>${esc(r.pos)}</div>${r.neg ? `<div><span class="dl">&minus;</span>${esc(r.neg)}</div>` : ""}` +
          (kind === "location" ? `<div class="note">Scenery framing (no people) is added at render time.</div>` :
           kind === "creature" ? `<div class="note">Animal-focus framing (no people) is added at render time.</div>` : "");
      } catch (e) { el.textContent = e.message; }
    }, 150);
  }
  async function save() {
    const M = st.meta, msg = $("cfMsg");
    if (!M.name || !M.name.trim()) { msg.textContent = "Give it a name first."; msg.className = "cr-msg bad"; $("cfName").focus(); return; }
    const slug = M.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    const list = await fetch(`/comic/api/assets?kind=${kind}`).then((r) => r.json()).catch(() => []);
    const clash = list.find((a) => a.id === slug);
    if (clash && clash.id !== M.savedId && !confirm(`"${clash.name}" already exists. Replace its choices with these? (Its renders stay.)`)) return;
    try {
      const creator = JSON.parse(JSON.stringify({ sel: st.sel, color: st.color }));
      const r = await fetch(`/comic/api/asset/${kind}`, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body(), name: M.name, notes: M.notes || "", creator, source: "create", ...(clash ? { id: clash.id } : {}) }) });
      const a = await r.json(); if (!r.ok) throw new Error(a.error || r.status);
      M.savedId = a.id; M.savedName = a.name; keep(); draw();
    } catch (e) { msg.textContent = "Save failed: " + e.message; msg.className = "cr-msg bad"; }
  }
  async function openInLibrary() {
    const C = window.CSCreate; if (!C) return;
    C.setSub("library"); await C.initLib();
    C.kind = kind; await C.loadAssets();
    await C.openAsset(kind, st.meta.savedId);
  }

  window.CSFlow = {
    has: (k) => !!FLOWS[k],
    // Library-made assets: rebuild the step choices from the picks; anything without a card -> extra tags
    async fromPicks(a) {
      kind = a.kind; F = FLOWS[a.kind]; await trees();
      const sel = {}, used = new Set();
      for (const s of F.steps) for (const card of s.cards) {
        if (card.text || card.colors || card.canvas) continue;
        if (card.model) { if (a.model) sel._model = a.model; continue; }
        for (const p of a.picks || []) {
          if (used.has(p)) continue;
          const opt = (card.opts || []).find(([oid]) => { const [, n] = nodeOf(oid); return oid === p.id || (n && n.id === p.id); });
          if (!opt) continue;
          if (card.one) { if (sel[card.key]) continue; sel[card.key] = opt[0]; } else sel[card.key] = [...new Set([...(sel[card.key] || []), opt[0]])];
          used.add(p);
        }
      }
      if (a.kind === "location" && !a.size && a.aspect) { const p = PRESETS.find(([id]) => id === a.aspect); if (p) a.size = [p[2], p[3]]; }
      const rest = (a.picks || []).filter((p) => !used.has(p)).map((p) => { const [, n] = nodeOf(p.id); return n && n.tags; }).filter(Boolean);
      return { creator: { sel, color: a.color || null }, extraTags: rest.join(", ") };
    },
    // Library > Edit: reopen the steps from the choices stored in the asset ("creator")
    loadAsset(a) {
      const c = a.creator || {};
      const s = { step: FLOWS[a.kind].steps[0].id, sel: c.sel || {}, color: c.color || null,
        meta: { name: a.name, notes: a.notes || "", extra_tags: a.extra_tags || "", extra_neg: a.extra_neg || "",
          ...(a.length_cm ? { length_cm: a.length_cm } : {}), ...(a.size_m ? { size_m: a.size_m } : {}), savedId: a.id, savedName: a.name } };
      try { localStorage.setItem(key(a.kind), JSON.stringify(s)); } catch (e) { /* ignore */ }
      if (a.kind === "location" && a.size) window.CSCreateNew.setSizeQuiet(a.size[0], a.size[1]);
    },
    async render(el, k) {
      main = el; kind = k; F = FLOWS[k]; st = load(k);
      if (!st.sel) st = fresh();
      el.innerHTML = `<p class="note">Loading options...</p>`;
      try { await trees(); draw(); } catch (e) { el.innerHTML = `<p class="note bad">${esc(e.message)}</p>`; }
    },
  };
})();
