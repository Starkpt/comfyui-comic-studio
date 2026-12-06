// Comic Studio, Assets > Create > Character: the step-by-step character creator. Steps are listed in the left
// sidebar; each step is a set of cards with drawn tiles. Choices map to option ids of bank/taxonomy (body, hair,
// face), so the prompt is assembled exactly like a Library asset (library.assemble).
//   1 Base: gender, race (races without that gender are greyed out), frame (proportions), composition (muscle / fat; variants resolve per gender)
//   2 Head: hair length / style / texture / bangs / extras / color, eyes, facial hair (male), expression, face marks
//   3 Body: age, height (+ meters), skin, tan, chest, markings & tattoos, limbs (one-sided ones: right / both / left)
//   4 Outfit: saved library pieces, full outfits, top / outerwear / bottom / legwear / footwear (+ color), headwear,
//     accessories, held items
//   5 Extra details: free tags and negative tags (written as typed), plus your own options from the Library trees
//   Review & save sits in the right sidebar on every step; a stepper at the top of the center navigates.
//   Save -> Library character asset (the step choices are kept in the asset as "creator" so they can be reopened)
(() => {
  "use strict";
  if (!document.getElementById("cnLockCss")) {      // greyed-out (not hidden) until race + gender are picked
    const css = document.createElement("style"); css.id = "cnLockCss";
    css.textContent = `.cn-locked{opacity:.42;filter:grayscale(.6);pointer-events:none;user-select:none}
      .cn-lockmsg{background:#3a3320;border:1px solid #6b5a2a;color:#e8d9a8;border-radius:6px;padding:8px 10px;margin:0 0 10px}
      .cn-lockmsg a{color:#ffd76a;cursor:pointer;text-decoration:underline}
      .cn-stepbtn.lockd,.cn-stepper .st.lockd{opacity:.5}`;
    document.head.appendChild(css);
  }
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const KEY = "comicStudio.cn.char";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } };
  const st = load();          // base: race, gender (ids), soma (= frame), comp (labels); head: {key: id | [ids]}; step
  // Somatotype became Frame (2026-12-04): old labels -> the frame option that kept their proportions
  const OLD_FRAME = { Ectomorph: "Long-limbed", Mesomorph: "Broad", Endomorph: "Pear" };
  if (OLD_FRAME[st.soma]) st.soma = OLD_FRAME[st.soma];
  st.head = st.head || {};
  st.body = st.body || {};
  st.body.marks = st.body.marks || {};
  st.outfit = st.outfit || {};
  st.outfit.colors = st.outfit.colors || {};
  st.outfit.wear = st.outfit.wear || {};
  st.meta = st.meta || { base_layer: true };
  st.extra = st.extra || { own: [] };
  if (st.step === "review") st.step = "extra";
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } };
  let T = null, main = null, promptTimer = null;

  const STEPS = [["base", "Base", "gender, race, build"], ["head", "Head", "hair, eyes, face"], ["body", "Body", "age, height, skin, marks"],
    ["outfit", "Outfit", "clothes, accessories, items"], ["extra", "Extra details", "your own tags"]];
  // step 4 data: options = [ids, label, shapes]; a shape is [kind, default color]; "C" = the card's chosen color
  const COLORS = [["black", "#2b2b31"], ["white", "#ececf2"], ["grey", "#8d9098"], ["red", "#b8322e"], ["orange", "#e07a2e"],
    ["yellow", "#e6c23a"], ["green", "#3f8a4a"], ["blue", "#3f6fd0"], ["navy blue", "#2a3550"], ["purple", "#7a4cb0"],
    ["pink", "#e88ab0"], ["brown", "#6b4a32"]];
  const hexOf = (name) => (COLORS.find(([n]) => n === name) || [])[1];
  const OP = (ids, label, shapes, d) => ({ ids: [].concat(ids), label, shapes, d });
  const OUTFIT = [
    { key: "full", title: "Full outfits", d: "clothing", one: true, color: true, note: "a whole set; the color goes on its main piece", opts: [
      OP("school_uniform", "School uniform", [["long", "#ececf2"], ["jacket", "C#2a3550"], ["BOTTOM", "#2a3550"], ["necktie", "#b8322e"]]),
      OP("serafuku", "Serafuku", [["long", "#ececf2"], ["sailor", "C#2a3550"], ["pleated", "#2a3550"]]),
      OP("suit", "Suit", [["long", "#ececf2"], ["jacket", "C#2b2b31"], ["pants", "C#2b2b31"], ["necktie", "#b8322e"]]),
      OP("maid", "Maid", [["long_dress", "C#2b2b31"], ["apron", "#f2f2f2"], ["hairband", "#f2f2f2"]]),
      OP("military_uniform", "Military uniform", [["jacket", "C#5a6a3a"], ["pants", "C#5a6a3a"], ["belt", "#6b4a32"], ["cap", "C#5a6a3a"]]),
      OP("armor", "Armor", [["plate", "C#9aa0aa"], ["pants", "#4a4b52"], ["boots", "#5d6570"]]),
      OP("kimono", "Kimono", [["robe", "C#b8322e"], ["obi", "#e6c23a"]]),
      OP("yukata", "Yukata", [["robe", "C#3f6fd0"], ["obi", "#e88ab0"]]),
      OP("qipao", "Qipao", [["long_dress", "C#b8322e"], ["mandarin", "C#b8322e"]]),
      OP("gym_uniform", "Gym uniform", [["tee", "#ececf2"], ["short_shorts", "C#2a3550"], ["sneakers", "#ececf2"]])] },
    { key: "top", title: "Top", d: "clothing", one: true, color: true, opts: [
      OP("shirt", "Shirt", [["tee", "C#ececf2"]]), OP("t_shirt", "T-shirt", [["tee", "C#ececf2"]]),
      OP("collared_shirt", "Collared shirt", [["long", "C#ececf2"]]), OP("dress_shirt", "Dress shirt", [["long", "C#ececf2"]]),
      OP("blouse", "Blouse", [["long", "C#f2e6ee"]]), OP("sweater", "Sweater", [["long", "C#8a6a5a"]]), OP("hoodie", "Hoodie", [["hoodie", "C#8d9098"]]),
      OP("turtleneck", "Turtleneck", [["turtleneck", "C#2b2b31"]]), OP("crop_top", "Crop top", [["crop", "C#ececf2"]]),
      OP("tank_top", "Tank top", [["sleeveless", "C#ececf2"]]), OP("camisole", "Camisole", [["sleeveless", "C#f2e6ee"]]),
      OP("vest", "Vest", [["vest", "C#3a3f4f"]]), OP("sweater_vest", "Sweater vest", [["vest", "C#8a6a5a"]]),
      OP("dress", "Dress", [["dress", "C#5a6ad0"]])] },
    { key: "outer", title: "Outerwear", d: "clothing", one: true, color: true, opts: [
      OP("jacket", "Jacket", [["jacket", "C#3a3f4f"]]), OP("blazer", "Blazer", [["jacket", "C#2a3550"]]),
      OP("cardigan", "Cardigan", [["jacket", "C#b8a890"]]), OP("coat", "Coat", [["coat", "C#6b5a4a"]]),
      OP("trench_coat", "Trench coat", [["trench", "C#b8a070"]]), OP("cape", "Cape", [["cape", "C#8a2a2a"]]), OP("cloak", "Cloak", [["cloak", "C#4a3a5a"]])] },
    { key: "bottom", title: "Bottom", d: "clothing", one: true, color: true, opts: [
      OP("pants", "Pants", [["pants", "C#3d4f7a"]]), OP("jeans", "Jeans", [["pants", "C#4a6aa0"]]), OP("skirt", "Skirt", [["skirt", "C#3a3a4a"]]),
      OP("pleated_skirt", "Pleated skirt", [["pleated", "C#3a3a4a"]]), OP("miniskirt", "Miniskirt", [["mini", "C#3a3a4a"]]),
      OP("long_skirt", "Long skirt", [["long_skirt", "C#5a4a6a"]]), OP("shorts", "Shorts", [["shorts", "C#3d4f7a"]]),
      OP("short_shorts", "Short shorts", [["short_shorts", "C#3d4f7a"]]), OP("denim_shorts", "Denim shorts", [["shorts", "C#4a6aa0"]])] },
    { key: "legwear", title: "Legwear", d: "clothing", one: true, color: true, opts: [
      OP("thighhighs", "Thighhighs", [["thighhighs", "C#2b2b31"]]), OP("pantyhose", "Pantyhose", [["pantyhose", "C#2b2b31"]]),
      OP("kneehighs", "Kneehighs", [["kneehighs", "C#ececf2"]]), OP("socks", "Socks", [["socks", "C#ececf2"]]), OP("leggings", "Leggings", [["leggings", "C#2b2b31"]])] },
    { key: "feet", title: "Footwear", d: "clothing", one: true, color: true, opts: [
      OP("shoes", "Shoes", [["shoes", "C#3a2f2a"]]), OP("sneakers", "Sneakers", [["sneakers", "C#ececf2"]]), OP("loafers", "Loafers", [["shoes", "C#4a3020"]]),
      OP("boots", "Boots", [["boots", "C#4a3a2a"]]), OP("knee_boots", "Knee boots", [["knee_boots", "C#2b2b31"]]),
      OP("thigh_boots", "Thigh boots", [["thigh_boots", "C#2b2b31"]]), OP("high_heels", "High heels", [["heels", "C#2b2b31"]]), OP("sandals", "Sandals", [["sandals", "C#6b4a32"]])] },
    { key: "head", title: "Headwear", d: "clothing", color: true, note: "any number; the color goes on all of them", opts: [
      OP("hat", "Hat", [["hat", "C#3a3b40"]]), OP("baseball_cap", "Baseball cap", [["cap", "C#3f6fd0"]]), OP("beret", "Beret", [["beret", "C#b8322e"]]),
      OP("beanie", "Beanie", [["beanie", "C#5a6a3a"]]), OP("witch_hat", "Witch hat", [["witch", "C#2b2b31"]]), OP("top_hat", "Top hat", [["hat", "C#2b2b31"]]),
      OP("straw_hat", "Straw hat", [["hat", "C#d9c070"]]), OP("hood", "Hood", [["hood", "C#4a3a5a"]]), OP("helmet", "Helmet", [["helmet", "C#8d9098"]]),
      OP("crown", "Crown", [["crown", "C#e6c23a"]]), OP("hairband", "Hairband", [["hairband", "C#b8322e"]]), OP("headband", "Headband", [["hairband", "C#ececf2"]]),
      OP("hair_ribbon", "Hair ribbon", [["ribbon", "C#b8322e"]])] },
    { key: "acc", title: "Accessories", d: "clothing", color: true, note: "any number; the color goes on all of them", opts: [
      OP("glasses", "Glasses", [["glasses", "C#2b2b31"]]), OP("sunglasses", "Sunglasses", [["sunglasses", "C#2b2b31"]], "accessories"),
      OP("earrings", "Earrings", [["earrings", "C#e6c23a"]]), OP("necklace", "Necklace", [["necklace", "C#e6c23a"]]), OP("choker", "Choker", [["choker", "C#2b2b31"]]),
      OP("gloves", "Gloves", [["gloves", "C#2b2b31"]]), OP("fingerless_gloves", "Fingerless gloves", [["fingerless", "C#2b2b31"]]),
      OP("belt", "Belt", [["belt", "C#4a3020"]]), OP("scarf", "Scarf", [["scarf", "C#b8322e"]]), OP("necktie", "Necktie", [["necktie", "C#b8322e"]]),
      OP("bowtie", "Bowtie", [["bowtie", "C#b8322e"]]), OP("bracelet", "Bracelet", [["bracelet", "C#e6c23a"]]),
      OP("wristwatch", "Wristwatch", [["bracelet", "C#8d9098"]], "accessories")] },
    { key: "held", title: "Held items", d: "items", note: "in hand; any number (two at most reads best)", opts: [
      OP("holding_sword", "Sword", [["held_sword"]]), OP("katana_held", "Katana", [["held_katana"]]),
      OP("holding_knife", "Knife", [["held_knife"]]), OP("holding_dagger", "Dagger", [["held_dagger"]]), OP("holding_gun", "Gun", [["held_gun"]]),
      OP("holding_bow_weapon", "Bow", [["held_bow"]]), OP("spear_held", "Spear", [["held_polearm"]]), OP("holding_axe", "Axe", [["held_axe"]]),
      OP("holding_shield", "Shield", [["held_shield", "#8a6a44"]]), OP("holding_umbrella", "Umbrella", [["held_umbrella", "#3f6fd0"]]),
      OP("holding_phone", "Phone", [["held_phone"]]), OP("holding_book", "Book", [["held_book", "#8a2a2a"]]), OP("holding_bag", "Bag", [["held_bag", "#6b4a32"]]),
      OP("holding_cup", "Cup", [["held_cup"]]), OP("holding_flower", "Flower", [["held_flower"]]), OP("holding_microphone", "Microphone", [["held_microphone"]]),
      OP("holding_cigarette", "Cigarette", [["held_cigarette"]]), OP("holding_food", "Food", [["held_food"]])] },
  ];
  const optKey = (o) => o.ids.join("+");             // unique per option (Sword and Katana both use "holding sword")
  // step 3 data
  const SKIN = { albino: "#f6eeee", pale_skin: "#f1dfd6", tan_3: "#c99a73", dark_skin: "#8a5a3c", very_dark_skin: "#4e3324",
    white_skin: "#f4f4f8", blue_skin: "#6f93d6", green_skin: "#7fae6a", grey_skin: "#9a9ca4", red_skin: "#c8605a", purple_skin: "#9a74c8",
    black_skin: "#2e2e34", pink_skin: "#eaa0bc", yellow_skin: "#e6cf6a", orange_skin: "#e0965a", aqua_skin: "#6fcac8", silver_skin: "#c4c8d0" };
  const TAN = { light_tan: "#d9b08e", tan_2: "#c49470", tanlines: "#c49470" };
  const HEIGHT = { "Very short": [0.86, -0.17], Short: [0.93, -0.08], Average: [1, 0], Tall: [1.07, 0.08], "Very tall": [1.14, 0.17] };
  const BASE_H = { male: 1.75, female: 1.63, other: 1.68 };
  const CHEST = { Flat: [0, 0], Small: [1.4], Medium: [2.4], Large: [3.4], Huge: [4.4], "Defined pecs": [0, 1], "Large pecs": [0, 2] };
  const MK = (part, style) => ({ part, style });
  const MARKS = {   // id -> where/how it is drawn on the figure
    tattoo: MK("torso", "tattoo"), arm_tattoo: MK("arm", "tattoo"), back_tattoo: MK("back", "tattoo"), chest_tattoo: MK("chest", "tattoo"),
    leg_tattoo: MK("leg", "tattoo"), neck_tattoo: MK("neck", "tattoo"), face_tattoo: MK("head", "tattoo"), full_body_tattoo: MK("all", "tattoo"),
    body_markings: MK("arm", "markings"), scar: MK("torso", "scar"), scar_on_chest: MK("chest", "scar"), scar_on_arm: MK("arm", "scar"),
    mole: MK("torso", "mole"), bandages: MK("arm", "bandage"), bruise: MK("torso", "bruise"), veins: MK("arm", "veins"),
    prosthetic_arm: MK("arm", "metal"), mechanical_arm: MK("arm", "metal"), mechanical_arms_both: MK("arm", "metal"),
    amputee_arm: MK("arm", "missing"), bandaged_arm: MK("arm", "bandage"), arm_wrap: MK("arm", "wrap"),
    prosthetic_leg: MK("leg", "metal"), mechanical_legs: MK("leg", "metal"), amputee_leg: MK("leg", "missing"),
    bandaged_leg: MK("leg", "bandage"), claws: MK("hand", "claws"), long_fingernails: MK("hand", "claws"),
  };
  const MARK_CARDS = [
    { key: "ink", title: "Markings & tattoos", ids: ["tattoo", "arm_tattoo", "back_tattoo", "chest_tattoo", "leg_tattoo", "neck_tattoo",
      "face_tattoo", "full_body_tattoo", "body_markings", "scar", "scar_on_chest", "scar_on_arm", "mole", "bandages", "bruise", "veins"] },
    { key: "limbs", title: "Limbs", ids: ["prosthetic_arm", "mechanical_arm", "mechanical_arms_both", "amputee_arm", "bandaged_arm",
      "arm_wrap", "prosthetic_leg", "mechanical_legs", "amputee_leg", "bandaged_leg", "claws", "long_fingernails"] },
  ];
  const GENDER_INFO = { male: "&#x2642;", female: "&#x2640;", other: "&#x26A7;" };
  const o = (id, label) => [id, label];
  // Head cards: d = taxonomy domain; one = pick one (with an optional "none" tile), else several
  const HEAD = [
    { key: "len", title: "Hair length", d: "hair", one: true, note: "how far it falls", opts: [o("very_short_hair", "Very short"),
      o("short_hair", "Short"), o("medium_hair", "Medium"), o("long_hair", "Long"), o("very_long_hair", "Very long"),
      o("absurdly_long_hair", "Absurdly long"), o("bald", "Bald")] },
    { key: "style", title: "Hairstyle", d: "hair", one: true, none: "Loose", note: "how it is worn", opts: [o("ponytails", "Ponytail"),
      o("high_ponytail", "High ponytail"), o("side_ponytail", "Side ponytail"), o("twintails", "Twintails"), o("two_side_up", "Two side up"),
      o("half_updo", "Half updo"), o("braids", "Braid"), o("twin_braids", "Twin braids"), o("hair_buns", "Bun"), o("double_bun", "Double bun"),
      o("bob_cut", "Bob cut"), o("hime_cut", "Hime cut"), o("pixie_cut", "Pixie cut"), o("undercut", "Undercut"), o("mohawk", "Mohawk"),
      o("afro", "Afro"), o("dreadlocks", "Dreadlocks"), o("drill_hair", "Drill hair")] },
    { key: "texture", title: "Texture", d: "hair", one: true, none: "Default", opts: [o("straight_hair", "Straight"), o("wavy_hair", "Wavy"),
      o("curly_hair", "Curly"), o("messy_hair", "Messy"), o("spiked_hair", "Spiked")] },
    { key: "bangs", title: "Bangs", d: "hair", one: true, none: "Default", opts: [o("blunt_bangs", "Blunt"), o("swept_bangs", "Swept"),
      o("parted_bangs", "Parted"), o("crossed_bangs", "Crossed"), o("hair_between_eyes", "Between the eyes"),
      o("hair_over_one_eye", "Over one eye"), o("asymmetrical_bangs", "Asymmetrical"), o("forehead", "None (forehead)")] },
    { key: "extras", title: "Hair extras", d: "hair", note: "any number", opts: [o("sidelocks", "Sidelocks"), o("ahoge", "Ahoge"),
      o("hair_intakes", "Hair intakes")] },
    { key: "hair", title: "Hair color", d: "hair", one: true, opts: [o("black_hair", "Black"), o("brown_hair", "Brown"),
      o("blonde_hair", "Blonde"), o("red_hair", "Red"), o("orange_hair", "Orange"), o("pink_hair", "Pink"), o("purple_hair", "Purple"),
      o("blue_hair", "Blue"), o("aqua_hair", "Aqua"), o("green_hair", "Green"), o("grey_hair", "Grey"), o("white_hair", "White")] },
    { key: "multi", title: "Hair color effects", d: "hair", note: "any number; then pick the second color below", opts: [
      o("two_tone_hair", "Two-tone"), o("gradient_hair", "Gradient"), o("streaked_hair", "Streaked"), o("colored_inner_hair", "Inner color")] },
    { key: "hair2", title: "Second hair color", d: "hair", one: true, needMulti: true, note: "the other color of the two-tone / gradient / streaks", opts: [
      o("black_hair", "Black"), o("brown_hair", "Brown"), o("blonde_hair", "Blonde"), o("red_hair", "Red"), o("orange_hair", "Orange"),
      o("pink_hair", "Pink"), o("purple_hair", "Purple"), o("blue_hair", "Blue"), o("aqua_hair", "Aqua"), o("green_hair", "Green"),
      o("grey_hair", "Grey"), o("white_hair", "White")] },
    { key: "eyes", title: "Eye color", d: "face", one: true, zoom: true, opts: [o("black_eyes", "Black"), o("brown_eyes", "Brown"), o("red_eyes", "Red"),
      o("orange_eyes", "Orange"), o("yellow_eyes", "Yellow"), o("green_eyes", "Green"), o("aqua_eyes", "Aqua"), o("blue_eyes", "Blue"),
      o("purple_eyes", "Purple"), o("pink_eyes", "Pink"), o("grey_eyes", "Grey"), o("white_eyes", "White"), o("heterochromia", "Heterochromia")] },
    { key: "shape", title: "Eye shape", d: "face", one: true, zoom: true, none: "Default", opts: [o("tsurime", "Upturned (tsurime)"),
      o("tareme", "Droopy (tareme)"), o("jitome", "Half-lidded (jitome)"), o("sanpaku", "Small iris (sanpaku)")] },
    { key: "facial", title: "Facial hair", d: "face", male: true, zoom: true, note: "any number", opts: [o("stubble", "Stubble"), o("beard", "Beard"),
      o("full_beard", "Full beard"), o("goatee", "Goatee"), o("mustache", "Mustache"), o("sideburns", "Sideburns")] },
    { key: "expr", title: "Default expression", d: "face", one: true, zoom: true, none: "Neutral", note: "panels can still change it", opts: [
      o("smile", "Smile"), o("light_smile", "Light smile"), o("expressionless", "Expressionless"), o("serious", "Serious"),
      o("smug", "Smug"), o("frown", "Frown"), o("blush", "Blush")] },
    { key: "marks", title: "Face marks", d: "body", zoom: true, note: "any number", opts: [o("freckles", "Freckles"), o("mole_under_eye", "Mole under eye"),
      o("scar_on_face", "Scar on face"), o("scar_across_eye", "Scar across eye")] },
  ];

  async function tree() {
    if (T) return T;
    const get = (d) => fetch(`/comic/api/taxonomy/${d}`).then((r) => r.json());
    const [body, hair, face] = await Promise.all(["body", "hair", "face"].map(get));
    // by id, and by tag for ids that are only headings (e.g. "smile" heading vs the "smile" tag under it)
    const index = (t) => { const ix = {}, tag = {};
      const walk = (ns) => ns.forEach((n) => { ix[n.id] = n; if (n.tags && !tag[n.tags]) tag[n.tags] = n; walk(n.children || []); });
      walk(t.nodes);
      for (const [a, b] of Object.entries(t.aliases || {})) if (!ix[a] && ix[b]) ix[a] = ix[b];   // merged / renamed options
      return new Proxy(ix, { get: (o, id) => (o[id] && o[id].tags ? o[id] : tag[String(id).replace(/_/g, " ")] || o[id]) }); };
    const grp = (id) => (body.nodes.find((n) => n.id === id) || { children: [] }).children;
    const flat = (ns) => ns.flatMap((n) => [n, ...(n.children || []).map((c) => ({ ...c, when: c.when || n.when, genders: c.genders || n.genders, parentLabel: n.label }))]);
    const find = (id) => { let r = null; const w = (ns) => ns.forEach((n) => { if (n.id === id) r = n; else if (!r) w(n.children || []); }); w(body.nodes); return r; };
    const chestF = (find("chest_female") || { children: [] }).children.map((c) => ({ ...c, when: { gender: "female" } }));
    const chestM = (find("chest_male") || { children: [] }).children.map((c) => ({ ...c, when: { gender: "male" } }));
    const [clothing, accessories, items, assets] = await Promise.all([get("clothing"), get("accessories"), get("items"),
      fetch("/comic/api/assets").then((r) => r.json()).catch(() => [])]);
    const own = [];
    for (const [d, t] of [["body", body], ["face", face], ["hair", hair], ["clothing", clothing], ["accessories", accessories], ["items", items]]) {
      const w = (ns, path) => ns.forEach((n) => { if (n.source === "user" && n.tags) own.push({ d, n, path: path.join(" > ") }); w(n.children || [], path.concat(n.label)); });
      w(t.nodes, []);
    }
    T = { own, race: grp("race"), gender: grp("gender"), assets: assets.filter((a) => ["clothing", "accessory", "item"].includes(a.kind)), soma: flat(grp("frame")), comp: flat(grp("composition")),
      age: grp("age_adult"), height: grp("height"), tan: grp("tan"), chest: (find("chest") || {}).children || chestF.concat(chestM),
      skinNat: ((find("natural_colors") || {}).children || []), skinCol: ((find("colored_skin") || {}).children || []),
      ix: { body: index(body), hair: index(hair), face: index(face), clothing: index(clothing), accessories: index(accessories), items: index(items) } };
    return T;
  }
  const raceNode = () => T.race.find((r) => r.id === st.race);
  const allowed = () => { const r = raceNode(); return r && r.genders ? r.genders : ["male", "female", "other"]; };
  const labels = (list) => [...new Set(list.map((n) => n.label))];
  const fits = (n) => !st.gender || ((!n.when || n.when.gender === st.gender) && (!n.genders || n.genders.includes(st.gender)));
  function resolve(list, label) {                  // the option for this label and the chosen gender (tags per gender inside)
    const c = list.filter((n) => n.label === label);
    return c.find((n) => n.when && n.when.gender === st.gender) || c.find(fits) || (!st.gender ? c[0] : null);
  }
  const locked = () => !st.race || !st.gender;     // everything after Gender and Race depends on them
  const headCards = () => HEAD.filter((c) => (!c.male || st.gender === "male") && (!c.needMulti || (st.head.multi || []).length));
  function picks() {
    const p = [];
    if (st.race) p.push({ d: "body", id: st.race });
    if (st.gender) p.push({ d: "body", id: st.gender });
    for (const [k, list] of [["soma", T.soma], ["comp", T.comp]]) { const n = st[k] && resolve(list, st[k]); if (n) p.push({ d: "body", id: n.id }); }
    for (const c of headCards()) for (const id of [].concat(st.head[c.key] || [])) { const n = T.ix[c.d][id]; if (n && n.tags) p.push({ d: c.d, id: n.id }); }
    const B = st.body;
    for (const [k, list] of [["age", T.age], ["height", T.height], ["chest", T.chest]]) { const n = B[k] && resolve(list, B[k]); if (n && n.tags) p.push({ d: "body", id: n.id }); }
    if (B.skin) { p.push({ d: "body", id: B.skin });
      if (B.skin === "dark_skin" && (st.gender === "female" || st.gender === "male")) p.push({ d: "body", id: `dark_skinned_${st.gender}` }); }
    if (B.tan && B.tan !== "none") p.push({ d: "body", id: B.tan });
    for (const [id, side] of Object.entries(B.marks)) p.push({ d: "body", id, ...(side && side !== "both" ? { side } : {}) });
    for (const k of st.extra.own) { const [d, id] = k.split(":"); p.push({ d, id }); }
    for (const c of OUTFIT) for (const k of [].concat(st.outfit[c.key] || [])) {
      const o = c.opts.find((x) => optKey(x) === k); if (!o) continue;
      o.ids.forEach((id, i) => { const n = T.ix[o.d || c.d][id]; if (!n || !n.tags) return;
        p.push({ d: o.d || c.d, id: n.id, ...(i === 0 && c.color && st.outfit.colors[c.key] ? { color: st.outfit.colors[c.key] } : {}) }); });
    }
    return p;
  }

  const wearList = () => Object.entries(st.outfit.wear).map(([k, v]) => { const [kind, id] = k.split("/"); return { kind, id, ...(kind === "item" ? { held: v.held !== false } : {}) }; });
  function tile(group, value, svg, label, { sel, dis, title, sub } = {}) {
    return `<button class="cn-opt ${sel ? "sel" : ""}" data-g="${group}" data-v="${esc(value)}" ${dis ? "disabled" : ""} title="${esc(title || "")}">
      ${svg}<span class="lb">${esc(label)}</span>${sub ? `<span class="sub">${sub}</span>` : ""}</button>`;
  }
  // rendered tiles (tools/make_tiles.py, served from output/ by ComfyUI's /view); the drawing shows when there is none
  // sets: race (race__gender), frame (race__gender__frame), comp (race__gender[__frame]__comp)
  const TILES = (set) => `/view?type=output&subfolder=comic_studio/tiles/${set}/236x184&filename=`;
  const pic = (key, svg, set = "race") => `<span class="cn-pic"><img class="sil scene" src="${TILES(set)}${encodeURIComponent(key)}.png" alt=""
    onerror="this.parentNode.classList.add('nopic')">${svg}</span>`;
  function card(n, title, note, body, extraClass = "") {
    return `<div class="cr-card cn-step ${extraClass}"><h3><span class="num">${n}</span>${title}<span class="note">${note}</span></h3><div class="cn-opts">${body}</div></div>`;
  }

  // ---------------------------------------------------------------- step 1: base
  function baseCards() {
    const SH = window.CSShapes, g = st.gender || "other", r = raceNode();
    const has = (n, gd) => !n.genders || n.genders.includes(gd);
    const genders = T.gender.map((n) => tile("gender", n.id, pic(`${r && has(r, n.id) ? r.id : "human"}__${n.id}`, SH.body(n.id)), n.label,
      { sel: st.gender === n.id, sub: GENDER_INFO[n.id] || "", title: n.tags })).join("");
    const races = T.race.map((n) => tile("race", n.id, pic(`${n.id}__${has(n, st.gender) ? st.gender : (n.genders || [])[0]}`,
      SH.race(n.id)), n.label, { sel: st.race === n.id, dis: !!st.gender && !has(n, st.gender),
      title: (st.gender && !has(n, st.gender) ? `Not available as ${st.gender}\n` : "") +
        (n.tags_by_gender ? Object.entries(n.tags_by_gender).map(([k, v]) => `${k}: ${v}`).join("\n") : n.tags || "no extra tags") +
        `\nGenders: ${(n.genders || []).join(", ")}` })).join("");
    const nRaces = st.gender ? T.race.filter((n) => has(n, st.gender)).length : T.race.length;
    const somas = labels(T.soma).map((l) => { const n = resolve(T.soma, l);
      const fkey = `${r && has(r, g) ? r.id : "human"}__${g}__${n ? n.id : ""}`;
      return tile("soma", l, n ? pic(fkey, SH.body(g, l), "frame") : SH.body(g, l), l, { sel: st.soma === l, dis: !n, title: n ? n.tags : "Not for this gender" }); }).join("");
    const comps = labels(T.comp).map((l) => { const n = resolve(T.comp, l);
      const fr = st.soma && resolve(T.soma, st.soma);   // tiles follow the picked frame (tools/make_tiles.py --set comp)
      const ckey = [r && has(r, g) ? r.id : "human", g, ...(fr ? [fr.id] : []), n ? n.id : ""].join("__");
      return tile("comp", l, n ? pic(ckey, SH.body(g, st.soma, l), "comp") : SH.body(g, st.soma, l), l, { sel: st.comp === l, dis: !n, title: n ? n.tags : "Not for this gender" }); }).join("");
    return card(1, "Gender", "pick one; it decides which races are available", genders) +
      card(2, "Race", st.gender ? `${nRaces} races as ${st.gender}` : "pick a gender first to see which apply (a one-gender race sets it)", races) +
      card(3, "Frame", locked() ? "pick a gender and a race first: the options depend on them" : "proportions: shoulders, waist, hips, legs (optional)", somas, locked() ? "cn-locked" : "") +
      card(4, "Composition", locked() ? "pick a gender and a race first" : "muscle and fat on that frame (optional)", comps, locked() ? "cn-locked" : "");
  }
  // ---------------------------------------------------------------- step 2: head
  function headState() {             // what the head drawings show: the current choices
    const h = st.head;
    return { len: h.len, style: h.style, texture: h.texture, bangs: h.bangs, extras: h.extras || [], hair: h.hair, eyes: h.eyes,
      shape: h.shape, facial: h.facial || [], expr: h.expr, marks: h.marks || [], multi: h.multi || [], hair2: h.hair2 };
  }
  function headCardsHtml() {
    const SH = window.CSShapes, base = headState();
    return headCards().map((c, i) => {
      const cur = st.head[c.key], isSel = (id) => (c.one ? cur === id : [].concat(cur || []).includes(id));
      const draw = (id) => { const s = { ...base };
        if (c.one) s[c.key] = id; else s[c.key] = [...new Set([...(base[c.key] || []), ...(id ? [id] : [])])];
        return SH.head(s, c.zoom); };
      const tiles = (c.none ? [tile("head:" + c.key, "", draw(undefined), c.none, { sel: !cur, title: "No tag" })] : [])
        .concat(c.opts.map(([id, label]) => { const n = T.ix[c.d][id];
          return tile("head:" + c.key, id, draw(id), label, { sel: isSel(id), dis: !n, title: n ? n.tags : "not in the option list" }); }));
      return card(i + 1, c.title, c.one ? (c.note || "pick one") : (c.note || "any number"), tiles.join(""), "cn-heads");
    }).join("");
  }

  // ---------------------------------------------------------------- step 3: body
  const markList = (extra) => Object.entries({ ...st.body.marks, ...(extra || {}) }).filter(([id]) => MARKS[id])
    .map(([id, side]) => ({ ...MARKS[id], side: side || "both" }));
  function bodyCardsHtml() {
    const SH = window.CSShapes, B = st.body, g = st.gender || "other", mods = [st.soma, st.comp];
    const skinHex = SKIN[B.skin] || (B.tan && TAN[B.tan]) || "#d8c3b2";
    const fig = (o = {}) => SH.figure(g, mods, { color: skinHex, marks: markList(), ...o });
    const ageCue = (l) => (/old/i.test(l) ? "old" : /mature/i.test(l) ? "mature" : null);
    const ages = labels(T.age).map((l) => { const n = resolve(T.age, l);
      return tile("body:age", l, SH.head({ ...headState(), age: ageCue(l) }), l, { sel: B.age === l, dis: !n, title: n ? (n.tags || "no extra tag") : "Not for this gender" }); }).join("");
    const hm = B.hm || BASE_H[g];
    const heights = labels(T.height).map((l) => { const n = resolve(T.height, l), [sc] = HEIGHT[l] || [1];
      return tile("body:height", l, fig({ scale: sc, ref: 1 }), l, { sel: B.height === l, dis: !n,
        title: (n && n.tags ? n.tags : "no tag: the height comes from the meters") }); }).join("");
    const skin = [tile("body:skin", "", fig({ color: "#d8c3b2" }), "Default", { sel: !B.skin, title: "No skin tag (the race may set one)" })]
      .concat(T.skinNat.concat(T.skinCol).filter((n) => SKIN[n.id]).map((n) => tile("body:skin", n.id, fig({ color: SKIN[n.id] }), n.label.replace(/ skin$/, ""),
        { sel: B.skin === n.id, title: n.tags }))).join("");
    const tans = T.tan.map((n) => tile("body:tan", n.id, fig({ color: n.id === "none" ? (SKIN[B.skin] || "#d8c3b2") : TAN[n.id] }), n.label,
      { sel: (B.tan || "none") === n.id, title: n.tags || "no tan" })).join("");
    const chestOpts = labels(T.chest.filter((n) => (!n.when || n.when.gender === g) && (!n.genders || n.genders.includes(g))));
    const chest = chestOpts.map((l) => { const n = resolve(T.chest, l), [br, pc] = CHEST[l] || [];
      return tile("body:chest", l, fig({ breast: br, pecs: pc }), l, { sel: B.chest === l, title: n ? (n.tags || "no tag") : "" }); }).join("");
    const markCard = (c, num) => card(num, c.title, "any number; one-sided ones get Right / Both / Left", c.ids.map((id) => {
      const n = T.ix.body[id]; if (!n) return "";
      const on = id in B.marks, side = B.marks[id] || "both";
      const sw = on && n.side ? `<span class="sidesel">${["right", "both", "left"].map((s) => `<a data-side="${s}" class="${side === s ? "on" : ""}" title="The character's ${s === "both" ? "both sides" : s}">${s === "both" ? "Both" : s[0].toUpperCase()}</a>`).join("")}</span>` : "";
      return tile("body:mark", id, SH.figure(g, mods, { color: skinHex, marks: markList({ [id]: side }) }), n.label, { sel: on, title: n.tags + (n.side ? "\n(can be on one side)" : "") })
        .replace("</button>", `${sw}</button>`);
    }).join(""));
    let i = 0;
    return card(++i, "Age", "adult ages", ages) +
      card(++i, "Height", `the scale uses meters: <input class="num" inputmode="decimal" id="cnHm" step="0.01" min="0.5" max="3" value="${hm.toFixed(2)}"> m
        <span class="note">(dashed line = average)</span>`, heights) +
      card(++i, "Skin", "natural tones and colored skin", skin) +
      card(++i, "Tan", "pick one", tans) +
      (chestOpts.length ? card(++i, "Chest", "pick one", chest) : "") +
      markCard(MARK_CARDS[0], ++i) + markCard(MARK_CARDS[1], ++i);
  }

  // ---------------------------------------------------------------- step 4: outfit
  function shapesOf(c, o, colorName) {         // drawable pieces of one option, with colors resolved
    const chosen = hexOf(colorName);
    return o.shapes.map(([kind, col]) => {
      if (kind === "BOTTOM") kind = st.gender === "male" ? "pants" : "pleated";
      const def = (col || "").replace(/^C/, "");
      return { shape: kind, color: col && col.startsWith("C") && chosen ? chosen : def || undefined };
    });
  }
  function wearShapes(replaceKey, extra) {     // everything currently worn (one card's selection can be swapped out)
    const out = [];
    for (const c of OUTFIT) {
      let sel = [].concat(st.outfit[c.key] || []);
      if (c.key === replaceKey) sel = c.one ? [] : sel.filter((k) => !extra || k !== optKey(extra));
      for (const k of sel) { const o = c.opts.find((x) => optKey(x) === k); if (o) out.push(...shapesOf(c, o, st.outfit.colors[c.key])); }
    }
    return out;
  }
  function outfitCardsHtml() {
    const SH = window.CSShapes, B = st.body, g = st.gender || "other", mods = [st.soma, st.comp];
    const skinHex = SKIN[B.skin] || (B.tan && TAN[B.tan]) || "#d8c3b2";
    let i = 0;
    const lib = T.assets.length ? card(++i, "From your library", "saved clothing, accessories and items (Library > Items)", T.assets.map((a) => {
      const k = `${a.kind}/${a.id}`, on = k in st.outfit.wear, held = on && st.outfit.wear[k].held !== false;
      const img = a.preview ? `<img class="cn-thumb" src="/comic/api/asset_file/${a.kind}/${a.id}/refs/${a.preview}">` : `<span class="cn-thumb"></span>`;
      const sw = on && a.kind === "item" ? `<span class="sidesel">${[["held", "Held"], ["carried", "Carried"]].map(([v, l]) => `<a data-side="${v}" class="${(held ? "held" : "carried") === v ? "on" : ""}">${l}</a>`).join("")}</span>` : "";
      return tile("outfit:wear", k, img, a.name, { sel: on, title: `${a.kind}${a.slot ? " (" + a.slot + ")" : ""}${a.lora ? ", has a LoRA" : ""}` }).replace("</button>", `${sw}</button>`);
    }).join("")) : "";
    const cards = OUTFIT.map((c) => {
      const cur = [].concat(st.outfit[c.key] || []), col = st.outfit.colors[c.key];
      const tiles = (c.one ? [tile(`outfit:${c.key}`, "", SH.figure(g, mods, { color: skinHex, wear: wearShapes(c.key) }), "None", { sel: !cur.length })] : [])
        .concat(c.opts.map((o) => { const n = T.ix[o.d || c.d][o.ids[0]];
          const wear = wearShapes(c.key, o).concat(shapesOf(c, o, col));
          return tile(`outfit:${c.key}`, optKey(o), SH.figure(g, mods, { color: skinHex, wear }), o.label,
            { sel: cur.includes(optKey(o)), dis: !n, title: n ? o.ids.map((id) => (T.ix[o.d || c.d][id] || {}).tags).filter(Boolean).join(", ") : "not in the option list" }); }));
      const colors = c.color ? `<span class="cn-colors">${COLORS.map(([n, h]) => `<a data-card="${c.key}" data-color="${n}" class="${col === n ? "on" : ""}" title="${n}" style="background:${h}"></a>`).join("")}
        <a data-card="${c.key}" data-color="" class="none ${!col ? "on" : ""}" title="No color tag">&#x2715;</a></span>` : "";
      return card(++i, c.title, (c.note || (c.one ? "pick one" : "any number")) + colors, tiles.join(""), "cn-outfit");
    }).join("");
    return lib + cards;
  }

  // ---------------------------------------------------------------- step 5: review & save
  function summary() {             // [step id, step label, [[label, detail]]]
    const lab = (list, id) => (list.find((n) => n.id === id) || {}).label || id;
    const B = st.body, out = [];
    out.push(["base", "Base", [["Gender", st.gender && lab(T.gender, st.gender)], ["Race", st.race && lab(T.race, st.race)],
      ["Frame", st.soma], ["Composition", st.comp]].filter((x) => x[1])]);
    out.push(["head", "Head", headCards().flatMap((c) => [].concat(st.head[c.key] || []).map((id) =>
      [c.title, (c.opts.find(([i]) => i === id) || [, id])[1]]))]);
    const marks = Object.entries(B.marks).map(([id, side]) => [(T.ix.body[id] || {}).label || id, side !== "both" ? side : ""]);
    out.push(["body", "Body", [["Age", B.age], ["Height", B.height ? `${B.height}` : ""], ["Meters", (B.hm || (st.gender && BASE_H[st.gender]) || 0).toFixed(2) + " m"],
      ["Skin", B.skin && ((T.ix.body[B.skin] || {}).label || B.skin)], ["Tan", B.tan && B.tan !== "none" && (T.ix.body[B.tan] || {}).label],
      ["Chest", B.chest]].filter((x) => x[1]).concat(marks)]);
    const outfit = OUTFIT.flatMap((c) => [].concat(st.outfit[c.key] || []).map((k) => { const o = c.opts.find((x) => optKey(x) === k) || { label: k };
      return [c.title, `${c.color && st.outfit.colors[c.key] ? st.outfit.colors[c.key] + " " : ""}${o.label}`]; }));
    for (const w of wearList()) { const a = T.assets.find((x) => x.kind === w.kind && x.id === w.id); outfit.push(["Library", (a ? a.name : w.id) + (w.kind === "item" ? (w.held ? " (held)" : " (carried)") : "")]); }
    out.push(["outfit", "Outfit", outfit]);
    return out;
  }
  function extraCardsHtml() {
    const M = st.meta;
    const own = T.own.length ? T.own.map(({ d, n, path }) => tile("extra:own", `${d}:${n.id}`, `<span class="cn-owntag">${esc(n.tags)}</span>`, n.label,
      { sel: st.extra.own.includes(`${d}:${n.id}`), title: `${d} > ${path}` })).join("")
      : `<p class="note">Options you add in Library &gt; Quick edit &gt; Options (the + buttons) show up here, so you can reuse them.</p>`;
    return `<div class="cr-card cn-step"><h3><span class="num">1</span>Extra tags<span class="note">anything the cards don't offer; added to the prompt as written</span></h3>
        <textarea id="cnExtra" rows="3" placeholder="e.g. black and red hair, eyepatch, tribal tattoo on the right shoulder, (glowing eyes:0.8)">${esc(M.extra_tags || "")}</textarea>
        <p class="note">Comma separated. Use (tag:1.2) to strengthen or (tag:0.6) to soften. Repeated tags are merged into one.</p></div>
      <div class="cr-card cn-step"><h3><span class="num">2</span>Negative tags<span class="note">what to keep out</span></h3>
        <textarea id="cnNeg" rows="2" placeholder="e.g. hat, glasses, extra fingers">${esc(M.extra_neg || "")}</textarea></div>
      ${T.own.length ? card(3, "Your own options", "options you added to the Library lists; any number", own, "cn-own")
        : `<div class="cr-card cn-step"><h3><span class="num">3</span>Your own options<span class="note">none yet</span></h3>${own}</div>`}`;
  }
  function sideHtml() {
    const SH = window.CSShapes, B = st.body, g = st.gender || "other", M = st.meta;
    const skinHex = SKIN[B.skin] || (B.tan && TAN[B.tan]) || "#d8c3b2";
    const big = SH.figure(g, [st.soma, st.comp], { color: skinHex, marks: markList(), wear: wearShapes() });
    const face = SH.head({ ...headState(), age: /old/i.test(B.age || "") ? "old" : /mature/i.test(B.age || "") ? "mature" : null });
    const race = st.race ? SH.race(st.race) : "";
    const rows = summary().map(([id, label, items]) => `<div class="cn-sumrow"><b>${label}</b> <a data-goto="${id}">edit</a>
      <div class="cn-chips">${items.length ? items.map(([k, v]) => `<span class="chip" title="${esc(k)}">${esc(v || k)}${v && k !== v ? `<i>${esc(k)}</i>` : ""}</span>`).join("") : '<span class="note">nothing picked</span>'}</div></div>`).join("");
    const extra = [M.extra_tags, M.extra_neg && "neg: " + M.extra_neg].filter(Boolean).concat(st.extra.own.map((k) => { const o = T.own.find((x) => `${x.d}:${x.n.id}` === k); return o ? o.n.label : k; }));
    const xrow = `<div class="cn-sumrow"><b>Extra</b> <a data-goto="extra">edit</a><div class="cn-chips">${extra.length ? extra.map((t) => `<span class="chip">${esc(t)}</span>`).join("") : '<span class="note">none</span>'}</div></div>`;
    return `<div class="cn-sidescroll"><div class="cn-sidebox"><h4>Review</h4>
        <div class="cn-revtop"><div class="cn-revfig">${big}</div><div class="cn-revside"><div class="cn-revface">${face}</div>${race ? `<div class="cn-revrace">${race}</div>` : ""}</div></div>
        <div class="cn-revsum">${rows}${xrow}</div></div>
      <div class="cn-sidebox"><h4>Save</h4>
        <label class="cn-lbl">Name<input id="cnName" value="${esc(M.name || "")}" placeholder="e.g. Mara Voss"></label>
        <label class="chk cn-lbl2"><input type="checkbox" id="cnBaseLayer" ${M.base_layer !== false ? "checked" : ""}> plain underwear when no clothing is picked</label>
        <label class="cn-lbl">Notes<input id="cnNotes" value="${esc(M.notes || "")}" placeholder="personality, story role..."></label></div></div>
      <div class="cr-rfoot"><h4>Prompt</h4><div id="cnPrompt" class="cr-prompt"><span class="note">...</span></div>
        <div class="btns"><button class="primary" id="cnSave">Save to Library</button>
          ${M.savedId ? `<button id="cnOpen" title="Open it in the Library to render, train and use in panels">Open in Library</button>` : ""}
          <button id="cnNew" title="Clear every step and start another character">New character</button></div>
        <div id="cnMsg" class="cr-msg">${M.savedId ? `Saved as <b>${esc(M.savedName)}</b>. In the Library: Full body to render it, then Use in panels.` : ""}</div></div>`;
  }
  function assetBody() {
    const M = st.meta, B = st.body;
    const creator = JSON.parse(JSON.stringify({ race: st.race, gender: st.gender, soma: st.soma, comp: st.comp, head: st.head, body: st.body, outfit: st.outfit, extra: st.extra }));
    return { kind: "character", name: M.name, picks: picks(), wear: wearList(), height_m: +(B.hm || BASE_H[st.gender || "other"]).toFixed(2),
      base_layer: M.base_layer !== false, extra_tags: M.extra_tags || "", extra_neg: M.extra_neg || "", notes: M.notes || "", creator, source: "create" };
  }
  async function save() {
    const M = st.meta, msg = $("cnMsg");
    if (!M.name || !M.name.trim()) { msg.textContent = "Give the character a name first."; msg.className = "cr-msg bad"; $("cnName").focus(); return; }
    const slug = M.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    const list = await fetch("/comic/api/assets?kind=character").then((r) => r.json()).catch(() => []);
    const clash = list.find((a) => a.id === slug);
    if (clash && clash.id !== M.savedId && !confirm(`A character "${clash.name}" already exists. Replace its choices with these? (Its renders and LoRA stay.)`)) return;
    try {
      const r = await fetch("/comic/api/asset/character", { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...assetBody(), ...(clash ? { id: clash.id } : {}) }) });
      const a = await r.json(); if (!r.ok) throw new Error(a.error || r.status);
      M.savedId = a.id; M.savedName = a.name; keep(); draw();
      if (window.CSCreate && window.CSCreate.loadAssets) window.CSCreate.loadAssets().catch(() => {});
    } catch (e) { msg.textContent = "Save failed: " + e.message; msg.className = "cr-msg bad"; }
  }
  async function openInLibrary() {
    const C = window.CSCreate; if (!C) return;
    C.setSub("library"); await C.initLib();
    if (C.kind !== "character") { C.kind = "character"; await C.loadAssets(); }
    await C.openAsset("character", st.meta.savedId);
  }

  // ---------------------------------------------------------------- frame: steps (left sidebar), cards, prompt, nav
  function drawSteps() {
    const side = document.querySelector("#createNew .cn-left"); if (!side) return;
    const n = stepCounts(), done = { base: n.base + "/4" };
    for (const k of ["head", "body", "outfit", "extra"]) done[k] = n[k] + " set";
    side.innerHTML = `<div class="cn-leftsize">${window.CSCreateNew.sizeBox("character", { hm: st.body.hm || BASE_H[st.gender || "other"] })}</div><div class="cn-steps"><h4>Character</h4>${STEPS.map(([id, label, sub], i) => `
      <button class="cn-stepbtn ${st.step === id ? "on" : ""} ${id !== "base" && locked() ? "lockd" : ""}" data-step="${id}" ${id !== "base" && locked() ? 'title="Pick a race and a gender first"' : ""}><span class="num">${i + 1}</span>
        <span class="tx"><b>${label}</b><i>${sub}</i></span><span class="ct">${done[id]}</span></button>`).join("")}</div>`;
    side.querySelectorAll("[data-step]").forEach((b) => b.onclick = () => go(b.dataset.step));
    window.CSCreateNew.bindSizeBox("character", { redraw: drawSteps, onHm: (hm) => { st.body.hm = +hm.toFixed(2); keep(); draw(); } });
  }
  function stepCounts() {
    return { base: [st.race, st.gender, st.soma, st.comp].filter(Boolean).length,
      head: Object.values(st.head).filter((v) => (Array.isArray(v) ? v.length : v)).length,
      body: ["age", "height", "skin", "tan", "chest"].filter((k) => st.body[k]).length + Object.keys(st.body.marks).length,
      outfit: OUTFIT.reduce((n, c) => n + [].concat(st.outfit[c.key] || []).length, 0) + Object.keys(st.outfit.wear).length,
      extra: (st.meta.extra_tags ? 1 : 0) + (st.meta.extra_neg ? 1 : 0) + st.extra.own.length };
  }
  function stepperHtml() {
    const n = stepCounts(), cur = STEPS.findIndex(([id]) => id === st.step);
    return `<div class="cn-stepper">${STEPS.map(([id, label], i) => `${i ? `<span class="ln ${i <= cur ? "past" : ""}"></span>` : ""}
      <button class="st ${id === st.step ? "on" : ""} ${n[id] ? "has" : ""} ${id !== "base" && locked() ? "lockd" : ""}" data-step="${id}" title="${label}${n[id] ? ` (${n[id]} set)` : ""}">
        <span class="dot">${n[id] && id !== st.step ? "&#x2713;" : i + 1}</span><span class="lb">${label}</span></button>`).join("")}</div>`;
  }
  function drawRight() {
    const side = document.querySelector("#createNew .cn-right"); if (!side) return;
    const old = side.querySelector(".cn-sidescroll"), y = old ? old.scrollTop : 0;
    side.innerHTML = sideHtml(); side.querySelector(".cn-sidescroll").scrollTop = y;
    side.querySelectorAll("[data-goto]").forEach((a) => a.onclick = () => go(a.dataset.goto));
    const M = st.meta;
    $("cnName").oninput = (e) => { M.name = e.target.value; keep(); };
    $("cnNotes").oninput = (e) => { M.notes = e.target.value; keep(); };
    $("cnBaseLayer").onchange = (e) => { M.base_layer = e.target.checked; keep(); refreshPrompt(); };
    $("cnSave").onclick = save;
    if ($("cnOpen")) $("cnOpen").onclick = openInLibrary;
    $("cnNew").onclick = () => { if (!confirm("Clear every step and start a new character? (Saved characters stay in the Library.)")) return;
      if (window.CSCreateNew) window.CSCreateNew.clearEditing();
      for (const k of Object.keys(st)) delete st[k];
      Object.assign(st, { step: "base", head: {}, body: { marks: {} }, outfit: { colors: {}, wear: {} }, meta: { base_layer: true }, extra: { own: [] } }); keep(); draw(); };
  }
  function go(step) { st.step = step; keep(); draw(); main.scrollTop = 0; }
  function draw() {
    if (!STEPS.some(([id]) => id === st.step)) st.step = "base";
    const i = STEPS.findIndex(([id]) => id === st.step);
    const lockStep = locked() && st.step !== "base";
    main.innerHTML = `${stepperHtml()}<div class="cn-flow">${lockStep ? `<div class="cn-lockmsg">Pick a <b>race</b> and a <b>gender</b> in
        <a id="cnToBase">Base</a> first. Everything below depends on them (some options differ per gender), so it is shown
        greyed out until then.</div><div class="cn-locked">` : ""}${st.step === "head" ? headCardsHtml() : st.step === "body" ? bodyCardsHtml() : st.step === "outfit" ? outfitCardsHtml() : st.step === "extra" ? extraCardsHtml() : baseCards()}${lockStep ? "</div>" : ""}
      <div class="cn-nav"><div class="btns">${i > 0 ? `<button id="cnBack">&#x2039; ${STEPS[i - 1][1]}</button>` : ""}
          ${i < STEPS.length - 1 ? `<button id="cnNext" class="primary">${STEPS[i + 1][1]} &#x203A;</button>` : ""}
          <span class="grow"></span><button id="cnReset" title="Clear this step's choices">Clear this step</button></div></div></div>`;
    main.querySelectorAll(".cn-opt").forEach((b) => b.onclick = (e) => choose(b.dataset.g, b.dataset.v, (e.target.closest("[data-side]") || {}).dataset));
    main.querySelectorAll("[data-color]").forEach((a) => a.onclick = (e) => { e.stopPropagation();
      st.outfit.colors[a.dataset.card] = a.dataset.color || undefined; const y = main.scrollTop; keep(); draw(); main.scrollTop = y; });
    main.querySelectorAll(".cn-stepper [data-step]").forEach((b) => b.onclick = () => go(b.dataset.step));
    for (const [id, k] of [["cnExtra", "extra_tags"], ["cnNeg", "extra_neg"]]) if ($(id)) $(id).oninput = (e) => { st.meta[k] = e.target.value; keep(); refreshPrompt(); };
    if ($("cnExtra")) $("cnExtra").onchange = $("cnNeg").onchange = () => { drawRight(); drawSteps(); };
    if ($("cnHm")) $("cnHm").onchange = (e) => { st.body.hm = Math.max(0.5, Math.min(3, +e.target.value || BASE_H[st.gender || "other"])); keep(); refreshPrompt(); drawRight(); };
    if ($("cnToBase")) $("cnToBase").onclick = () => go("base");
    if ($("cnBack")) $("cnBack").onclick = () => go(STEPS[i - 1][0]);
    if ($("cnNext")) $("cnNext").onclick = () => go(STEPS[i + 1][0]);
    $("cnReset").onclick = () => {
      if (st.step === "head") st.head = {}; else if (st.step === "body") st.body = { marks: {} };
      else if (st.step === "outfit") st.outfit = { colors: {}, wear: {} };
      else if (st.step === "extra") { st.meta.extra_tags = ""; st.meta.extra_neg = ""; st.extra = { own: [] }; }
      else { delete st.race; delete st.gender; delete st.soma; delete st.comp; }
      keep(); draw();
    };
    drawSteps(); drawRight(); refreshPrompt();
  }
  function choose(group, v, sideEl) {
    if (group === "extra:own") { const s = new Set(st.extra.own); s.has(v) ? s.delete(v) : s.add(v); st.extra.own = [...s]; }
    else if (group.startsWith("outfit:")) {
      const key = group.slice(7), O = st.outfit;
      if (key === "wear") {
        if (sideEl && sideEl.side) O.wear[v] = { held: sideEl.side === "held" };
        else if (v in O.wear) delete O.wear[v]; else O.wear[v] = { held: true };
      } else {
        const c = OUTFIT.find((x) => x.key === key);
        if (c.one) O[key] = !v || O[key] === v ? undefined : v;
        else { const s = new Set([].concat(O[key] || [])); s.has(v) ? s.delete(v) : s.add(v); O[key] = [...s]; }
      }
    } else if (group.startsWith("body:")) {
      const key = group.slice(5), B = st.body;
      if (key === "mark") {
        if (sideEl && sideEl.side) B.marks[v] = sideEl.side;                 // the Right / Both / Left switch
        else if (v in B.marks) delete B.marks[v]; else B.marks[v] = "both";
      } else if (key === "height") {
        B.height = B.height === v ? undefined : v;
        const g = st.gender || "other", [, dh] = HEIGHT[v] || [0, 0];
        if (B.height) B.hm = +(BASE_H[g] + dh).toFixed(2); else delete B.hm;
      } else B[key] = !v || B[key] === v ? undefined : v;
    } else if (group.startsWith("head:")) {
      const key = group.slice(5), c = HEAD.find((x) => x.key === key);
      if (c.one) st.head[key] = !v || st.head[key] === v ? undefined : v;
      else { const s = new Set([].concat(st.head[key] || [])); s.has(v) ? s.delete(v) : s.add(v); st.head[key] = [...s]; }
    } else {
      st[group] = st[group] === v ? undefined : v;     // click again = unselect
      if (group === "race") {
        const ok = allowed();
        if (st.gender && !ok.includes(st.gender)) delete st.gender;
        if (!st.gender && ok.length === 1) st.gender = ok[0];      // e.g. Lamia -> female, Robot -> other
      }
      if (group === "gender" && st.race && st.gender && !allowed().includes(st.gender)) delete st.race;   // e.g. Lamia, then Male
    }
    const y = main.scrollTop; keep(); draw(); main.scrollTop = y;
  }
  function refreshPrompt() {
    clearTimeout(promptTimer);
    promptTimer = setTimeout(async () => {
      const el = $("cnPrompt"); if (!el) return;
      const p = picks();
      if (!p.length && !wearList().length) { el.innerHTML = `<span class="note">Pick options to see the tags.</span>`; return; }
      try {
        const r = await fetch("/comic/api/asset_prompt", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "character", picks: p, wear: wearList(), base_layer: st.meta.base_layer !== false,
            extra_tags: st.meta.extra_tags || "", extra_neg: st.meta.extra_neg || "" }) }).then((x) => x.json());
        const hm = st.body.hm || (st.gender && BASE_H[st.gender]);
        el.innerHTML = `<div><span class="dl">+</span>${esc(r.pos)}</div>${r.neg ? `<div><span class="dl">&minus;</span>${esc(r.neg)}</div>` : ""}` +
          ((r.sides || []).length ? `<div class="note">One-sided (${r.sides.map((s) => esc(s.label) + " " + s.side).join(", ")}): painted on that limb after the base render.</div>` : "") +
          (hm ? `<div class="note">Height (Canvas &amp; scale) sets the size in panels; it is not a prompt tag.</div>` : "");
      } catch (e) { el.textContent = e.message; }
    }, 150);
  }

  window.CSCharStep = {
    async render(el) {
      main = el; el.innerHTML = `<p class="note">Loading options...</p>`;
      try { await tree(); draw(); } catch (e) { el.innerHTML = `<p class="note bad">${esc(e.message)}</p>`; }
    },
    clearSide() { document.querySelectorAll("#createNew .cn-left, #createNew .cn-right").forEach((s) => (s.innerHTML = "")); },
    // Library > Edit: reopen the steps from the choices stored in the asset ("creator")
    loadAsset(a) {
      const c = a.creator || {};
      for (const k of Object.keys(st)) delete st[k];
      Object.assign(st, { step: "base", race: c.race, gender: c.gender, soma: OLD_FRAME[c.soma] || c.soma, comp: c.comp, head: c.head || {},
        body: c.body || { marks: {} }, outfit: c.outfit || { colors: {}, wear: {} }, extra: c.extra || { own: [] },
        meta: { name: a.name, notes: a.notes || "", extra_tags: a.extra_tags || "", extra_neg: a.extra_neg || "",
          base_layer: a.base_layer !== false, savedId: a.id, savedName: a.name } });
      st.body.marks = st.body.marks || {}; st.outfit.colors = st.outfit.colors || {}; st.outfit.wear = st.outfit.wear || {};
      if (a.height_m) st.body.hm = a.height_m;
      if (!st.race && st.gender) st.race = "human";       // saved before races existed: Human adds no tags
      keep();
    },
    // Library-made characters: rebuild the step choices from the picks; anything without a card -> extra tags
    async fromPicks(a) {
      await tree();
      const picks = a.picks || [], used = new Set(), take = (p) => used.add(p);
      const c = { head: {}, body: { marks: {} }, outfit: { colors: {}, wear: {} }, extra: { own: [] } };
      const labelOf = (list, id) => { const real = ((T.ix.body[id] || {}).id) || id;      // old ids -> merged option
        return (list.find((n) => n.id === real || n.id === id) || {}).label; };
      const match = (d, oid, p) => { const n = T.ix[d] && T.ix[d][oid]; return p.d === d && (oid === p.id || (n && n.id === p.id)); };
      for (const p of picks) {
        if (p.d !== "body") continue;
        if (T.race.some((n) => n.id === p.id)) { c.race = p.id; take(p); }
        else if (["male", "female", "other"].includes(p.id)) { c.gender = p.id; take(p); }
      }
      for (const p of picks) {
        if (p.d !== "body" || used.has(p)) continue;
        const soma = labelOf(T.soma, p.id), comp = labelOf(T.comp, p.id), age = labelOf(T.age, p.id), hgt = labelOf(T.height, p.id), chest = labelOf(T.chest, p.id);
        if (soma) c.soma = soma; else if (comp) c.comp = comp; else if (age) c.body.age = age; else if (hgt) c.body.height = hgt;
        else if (chest) c.body.chest = chest; else if (SKIN[p.id]) c.body.skin = p.id; else if (T.tan.some((n) => n.id === p.id)) c.body.tan = p.id;
        else if (MARKS[p.id]) c.body.marks[p.id] = p.side || "both"; else continue;
        take(p);
      }
      for (const card of HEAD) for (const p of picks) {
        if (used.has(p)) continue;
        const opt = card.opts.find(([oid]) => match(card.d, oid, p)); if (!opt) continue;
        if (card.one) { if (c.head[card.key]) continue; c.head[card.key] = opt[0]; } else c.head[card.key] = [...(c.head[card.key] || []), opt[0]];
        take(p);
      }
      for (const card of OUTFIT) for (const p of picks) {
        if (used.has(p)) continue;
        const op = card.opts.find((x) => x.ids.some((id) => match(x.d || card.d, id, p))); if (!op) continue;
        const k = optKey(op);
        if (card.one) { if (c.outfit[card.key] && c.outfit[card.key] !== k) continue; c.outfit[card.key] = k; }
        else c.outfit[card.key] = [...new Set([...(c.outfit[card.key] || []), k])];
        if (p.color && card.color) c.outfit.colors[card.key] = p.color;
        take(p);
      }
      for (const w of a.wear || []) c.outfit.wear[`${w.kind}/${w.id}`] = { held: w.held !== false };
      const rest = picks.filter((p) => !used.has(p)).map((p) => { const n = T.ix[p.d] && T.ix[p.d][p.id]; return n && n.tags; }).filter(Boolean);
      return { creator: c, extraTags: rest.join(", ") };
    },
    // shapes of an outfit option for other creators (Create > Clothing tiles)
    shapesFor(id, colorName, gender) {
      for (const c of OUTFIT) { const op = c.opts.find((x) => x.ids[0] === id); if (!op) continue;
        const saveG = st.gender; st.gender = gender; const out = shapesOf(c, op, colorName); st.gender = saveG; return out; }
      return [];
    },
  };
})();
