// Comic Studio: drawings for Create > Location (scenes, 80x60) and Create > Item (items, 60x60). No icon library.
// scene(o): o = {loc, io, time, season, weather, light[], camera[], details[], w, h} -> a little picture of the place
// item(id, o): o = {color, size, condition, traits[]} -> the item, tinted, scaled and marked by condition
(() => {
  "use strict";
  let uid = 0;
  // ---------------------------------------------------------------- scenes
  const SKY = { morning: ["#f6d9a8", "#9cc8f0"], day: ["#bfe0fa", "#7fb8ec"], sunset: ["#f6a35a", "#7a4a8a"], twilight: ["#7a6aa8", "#2c3060"],
    night: ["#2a3460", "#0f1430"], dark_night: ["#11152a", "#05060d"] };
  const INDOOR = new Set(["indoors", "indoors_2", "classroom", "bedroom", "bathroom", "kitchen", "office", "hallway", "library", "stage", "locker_room",
    "pool", "bar_place", "restaurant", "church", "shop", "train_interior", "car_interior", "living_room", "cafe", "hospital", "prison", "dungeon", "onsen"]);
  const GROUND = { beach: "#e8d29a", desert: "#e3c27a", ocean: "#3f78b8", lake: "#4a86c0", river: "#4a86c0", underwater: "#2a5a8a", city: "#7d8088",
    street: "#6d7078", road: "#5d6068", alley: "#5a5c62", bridge: "#4a86c0", rooftop: "#8a8c92", mountain: "#7a8a6a", cliff: "#8a8070", cave: "#4a4440",
    space: "#05060d", moon: "#9a9aa0", ruins: "#a89a80", castle: "#7a9a6a", skyscraper: "#6d7078" };
  function scene(o = {}) {
    const W = 80, H = 60, id = "s" + (++uid), loc = o.loc || (o.io === "indoors" ? "indoors_2" : "outdoors_2");
    const indoor = INDOOR.has(loc) || (o.io === "indoors" && !o.loc);
    const t = o.time || "day", [s0, s1] = SKY[t] || SKY.day, wx = o.weather;
    const grey = wx === "overcast" || wx === "storm" || wx === "rain" || wx === "fog";
    const sky0 = grey ? mix(s0, "#9a9ca4", 0.55) : s0, sky1 = grey ? mix(s1, "#6d7078", 0.55) : s1;
    const night = t === "night" || t === "dark_night" || t === "twilight";
    const season = o.season, winter = season === "winter" || wx === "snow";
    const leaf = season === "autumn" ? "#d9822b" : season === "spring" ? "#7fbf6a" : winter ? "#e8eef4" : "#4f9a4a";
    let bg = "", fg = "", over = "";
    const defs = `<linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky0}"/><stop offset="1" stop-color="${sky1}"/></linearGradient>` +
      `<filter id="${id}b"><feGaussianBlur stdDeviation="1.6"/></filter><clipPath id="${id}c"><rect width="${W}" height="${H}" rx="3"/></clipPath>`;
    const tree = (x, y, s = 1) => `<rect x="${x - 0.8 * s}" y="${y}" width="${1.6 * s}" height="${6 * s}" fill="#6b4a32"/><circle cx="${x}" cy="${y - 1}" r="${5 * s}" fill="${leaf}"/>` +
      (season === "spring" ? `<circle cx="${x - 2 * s}" cy="${y - 2}" r="${1 * s}" fill="#f4b6cf"/><circle cx="${x + 2 * s}" cy="${y}" r="${0.9 * s}" fill="#f4b6cf"/>` : "");
    const bldg = (x, w, h, c = "#8a8c96") => `<rect x="${x}" y="${44 - h}" width="${w}" height="${h}" fill="${night ? mix(c, "#1b1d2a", 0.5) : c}"/>` +
      Array.from({ length: Math.floor(h / 6) }, (_, i) => `<rect x="${x + 1.5}" y="${44 - h + 2 + i * 6}" width="${w - 3}" height="2" fill="${night ? "#f2d27a" : "#c8dcf0"}" opacity=".8"/>`).join("");
    if (indoor) {
      const wall = night ? "#4a4658" : "#d8cfc2", floor = night ? "#3a3640" : "#a88a6a";
      bg = `<rect width="${W}" height="${H}" fill="${wall}"/><polygon points="0,${H} ${W},${H} ${W - 14},40 14,40" fill="${floor}"/>` +
        `<polygon points="0,0 14,8 14,40 0,${H}" fill="${mix(wall, "#000", 0.12)}"/><polygon points="${W},0 ${W - 14},8 ${W - 14},40 ${W},${H}" fill="${mix(wall, "#000", 0.12)}"/>` +
        (["car_interior", "train_interior", "dungeon", "prison", "stage"].includes(loc) ? "" : `<rect x="44" y="13" width="16" height="13" fill="url(#${id}g)" stroke="#6b5a4a" stroke-width="1"/><path d="M52 13 V26 M44 19.5 H60" stroke="#6b5a4a" stroke-width=".8"/>`);
      const I = {
        classroom: `<rect x="20" y="12" width="20" height="10" fill="#2f5a3a" stroke="#6b4a32"/><rect x="22" y="44" width="10" height="2" fill="#8a6a44"/><rect x="40" y="46" width="12" height="2" fill="#8a6a44"/><path d="M23 46v5 M31 46v5 M41 48v5 M51 48v5" stroke="#6b4a32"/>`,
        bedroom: `<rect x="18" y="42" width="26" height="8" rx="1.5" fill="#e8e8f2"/><rect x="18" y="38" width="6" height="12" fill="#8a6a44"/><rect x="25" y="41" width="18" height="3" fill="#7a9ad0"/>`,
        bathroom: `<path d="M18 44 h30 v3 q0 5 -6 5 h-18 q-6 0 -6 -5 Z" fill="#f2f2f5"/><path d="M45 38 v6" stroke="#8d9098" stroke-width="1.4"/>`,
        kitchen: `<rect x="16" y="34" width="34" height="14" fill="#c8c8d0"/><rect x="16" y="32" width="34" height="2" fill="#8a8c92"/><circle cx="24" cy="31" r="2" fill="#3a3b40"/><circle cx="32" cy="31" r="2" fill="#3a3b40"/>`,
        office: `<rect x="20" y="40" width="26" height="2.4" fill="#8a6a44"/><rect x="26" y="32" width="12" height="8" fill="#2b2b31"/><rect x="27" y="33" width="10" height="6" fill="#4a9eff"/><path d="M22 42v8 M44 42v8" stroke="#6b4a32" stroke-width="1.2"/>`,
        hallway: `<polygon points="30,14 50,14 66,${H} 14,${H}" fill="${floor}"/><rect x="34" y="16" width="12" height="16" fill="${mix(wall, "#000", 0.25)}"/><path d="M22 24 v18 M58 24 v18" stroke="#6b5a4a" stroke-width="2"/>`,
        library: [18, 26].map((x) => `<rect x="${x}" y="14" width="7" height="34" fill="#6b4a32"/>` + [18, 26, 34, 42].map((y) => `<rect x="${x + 1}" y="${y}" width="5" height="6" fill="${["#b8322e", "#3f6fd0", "#3f8a4a", "#e6c23a"][(x + y) % 4]}"/>`).join("")).join(""),
        stage: `<rect width="${W}" height="${H}" fill="#2a1a24"/><rect x="8" y="40" width="64" height="8" fill="#6b4a32"/><path d="M0 0 h18 q-4 20 0 40 h-18 Z M${W} 0 h-18 q4 20 0 40 h18 Z" fill="#9a2a3a"/>`,
        locker_room: Array.from({ length: 5 }, (_, i) => `<rect x="${18 + i * 9}" y="14" width="8" height="30" fill="#7a8aa8" stroke="#5a6a88"/>`).join(""),
        pool: `<polygon points="10,48 70,48 62,38 18,38" fill="#5ab8e0"/><path d="M20 43 q5 -2 10 0 t10 0 t10 0" stroke="#fff" stroke-width=".6" fill="none"/>`,
        bar_place: `<rect x="14" y="38" width="44" height="10" fill="#6b4a32"/><rect x="14" y="16" width="44" height="3" fill="#6b4a32"/>` + [18, 26, 34, 42, 50].map((x) => `<rect x="${x}" y="10" width="3" height="6" fill="#3f8a4a"/>`).join(""),
        restaurant: `<ellipse cx="30" cy="44" rx="10" ry="3" fill="#f2f2f2"/><ellipse cx="52" cy="46" rx="9" ry="2.6" fill="#f2f2f2"/><path d="M30 47v5 M52 49v4" stroke="#6b4a32"/>`,
        church: `<path d="M26 40 V20 L32 12 L38 20 V40" fill="#c8b8f0" opacity=".7"/><rect x="34" y="42" width="12" height="3" fill="#6b4a32"/>`,
        shop: `<rect x="16" y="20" width="16" height="20" fill="#e8e0d0" stroke="#8a6a44"/><rect x="36" y="38" width="24" height="8" fill="#8a6a44"/>` + [20, 26].map((x) => `<rect x="${x}" y="24" width="4" height="4" fill="#e07a2e"/>`).join(""),
        train_interior: `<rect width="${W}" height="${H}" fill="#b8bcc4"/><rect x="6" y="10" width="20" height="14" fill="url(#${id}g)"/><rect x="30" y="10" width="20" height="14" fill="url(#${id}g)"/><rect x="54" y="10" width="20" height="14" fill="url(#${id}g)"/><rect x="0" y="34" width="${W}" height="10" fill="#3f6fd0"/>`,
        car_interior: `<rect width="${W}" height="${H}" fill="#2b2b31"/><path d="M8 34 Q40 10 72 34 Z" fill="url(#${id}g)"/><circle cx="26" cy="48" r="9" fill="none" stroke="#8d9098" stroke-width="2.4"/>`,
        living_room: `<rect x="18" y="38" width="30" height="10" rx="2" fill="#7a5a8a"/><rect x="18" y="34" width="30" height="6" rx="2" fill="#8a6a9a"/>`,
        cafe: `<circle cx="28" cy="42" r="5" fill="#8a6a44"/><rect x="25" y="36" width="5" height="4" fill="#f2f2f2"/><circle cx="50" cy="44" r="5" fill="#8a6a44"/>`,
        hospital: `<rect x="18" y="40" width="28" height="7" fill="#f2f2f5"/><rect x="18" y="37" width="6" height="10" fill="#c8c8d0"/><path d="M54 18 h6 M57 15 v6" stroke="#c8302e" stroke-width="2"/>`,
        prison: `<rect width="${W}" height="${H}" fill="#5a5c62"/>` + Array.from({ length: 9 }, (_, i) => `<path d="M${10 + i * 7.5} 6 V${H - 6}" stroke="#2b2b31" stroke-width="1.6"/>`).join(""),
        dungeon: `<rect width="${W}" height="${H}" fill="#3a3430"/>` + Array.from({ length: 4 }, (_, r) => Array.from({ length: 6 }, (_, c) => `<rect x="${c * 14 + (r % 2) * 7 - 4}" y="${r * 10}" width="13" height="9" fill="#4a4440"/>`).join("")).join("") + `<path d="M22 22 v-4 M58 22 v-4" stroke="#e07a2e" stroke-width="2"/>`,
        onsen: `<ellipse cx="40" cy="46" rx="26" ry="7" fill="#7ac0d8"/><path d="M30 38 q2 -4 0 -8 M40 37 q2 -4 0 -8 M50 38 q2 -4 0 -8" stroke="#fff" stroke-width=".8" fill="none" opacity=".8"/>`,
      };
      fg = I[loc] || "";
    } else {
      const g = GROUND[loc] || (winter ? "#e8eef4" : season === "autumn" ? "#a89a5a" : "#6aa860");
      bg = `<rect width="${W}" height="${H}" fill="url(#${id}g)"/>` +
        (night ? Array.from({ length: 14 }, (_, i) => `<circle cx="${(i * 37) % 80}" cy="${(i * 13) % 26 + 2}" r=".5" fill="#fff" opacity=".8"/>`).join("") +
          `<circle cx="64" cy="10" r="4" fill="#f2f2e0"/>` : t === "sunset" || t === "morning" ? `<circle cx="${t === "sunset" ? 60 : 18}" cy="34" r="6" fill="#ffd98a"/>` : `<circle cx="64" cy="10" r="4.5" fill="#fff6c8"/>`) +
        `<rect y="40" width="${W}" height="${H - 40}" fill="${loc === "space" ? "transparent" : g}"/>`;
      const O = {
        beach: `<path d="M0 40 q10 -2 20 0 t20 0 t20 0 t20 0 V46 H0 Z" fill="#3f78b8"/><path d="M0 44 q10 -1.5 20 0 t20 0 t20 0 t20 0" stroke="#fff" stroke-width=".7" fill="none"/>`,
        ocean: `<rect y="36" width="${W}" height="24" fill="#3f78b8"/><path d="M0 44 q5 -2 10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0 t10 0" stroke="#fff" stroke-width=".6" fill="none"/>`,
        forest: [8, 18, 30, 44, 56, 68].map((x, i) => tree(x, 34 + (i % 2) * 3, 1.1)).join(""),
        nature: tree(20, 36) + tree(58, 35),
        park: tree(16, 35) + tree(64, 36) + `<path d="M30 48 h20" stroke="#8a6a44" stroke-width="2"/>`,
        garden: tree(14, 36) + [26, 34, 42, 50, 58].map((x) => `<circle cx="${x}" cy="46" r="2" fill="#e88ab0"/>`).join(""),
        city: bldg(4, 12, 24) + bldg(18, 10, 32) + bldg(30, 14, 20) + bldg(46, 10, 36) + bldg(58, 16, 26),
        cityscape: bldg(2, 10, 20) + bldg(14, 8, 28) + bldg(24, 12, 34) + bldg(38, 9, 24) + bldg(49, 13, 38) + bldg(64, 14, 22),
        skyscraper: bldg(28, 18, 40, "#7a8aa8") + bldg(8, 12, 18) + bldg(56, 14, 22),
        street: bldg(0, 18, 28) + bldg(62, 18, 30) + `<polygon points="18,60 62,60 46,40 34,40" fill="#4a4c52"/><path d="M40 42 V58" stroke="#e6c23a" stroke-dasharray="2 2"/>`,
        road: `<polygon points="10,60 70,60 44,40 36,40" fill="#4a4c52"/><path d="M40 42 V60" stroke="#f2f2f2" stroke-dasharray="2.5 2.5"/>`,
        alley: bldg(0, 28, 40, "#6a5a5a") + bldg(52, 28, 40, "#5a5a6a") + `<polygon points="28,60 52,60 46,44 34,44" fill="#3a3c42"/>`,
        mountain: `<polygon points="0,40 22,14 40,40" fill="#7a8a9a"/><polygon points="26,40 50,8 76,40" fill="#6a7a8a"/><polygon points="44,16 50,8 56,16" fill="#fff"/>`,
        field: `<path d="M0 46 h80 M0 52 h80" stroke="#8ab070" stroke-width=".6"/>`,
        flower_field: Array.from({ length: 22 }, (_, i) => `<circle cx="${(i * 17) % 80}" cy="${42 + (i * 7) % 16}" r="1.2" fill="${["#e88ab0", "#f2f2f2", "#e6c23a"][i % 3]}"/>`).join(""),
        bridge: `<rect y="40" width="${W}" height="20" fill="#4a86c0"/><path d="M0 34 H80 M6 34 Q40 10 74 34" stroke="#b8322e" stroke-width="2" fill="none"/><path d="M10 34 V44 M70 34 V44" stroke="#b8322e" stroke-width="2"/>`,
        desert: `<path d="M0 44 q20 -6 40 0 t40 0" fill="#d9b468"/><path d="M60 44 v-8 M60 40 h-3 M60 38 h3" stroke="#4f8a4a" stroke-width="2"/>`,
        river: `<path d="M30 40 Q44 50 36 60 H52 Q58 50 42 40 Z" fill="#4a86c0"/>` + tree(14, 36) + tree(66, 36),
        lake: `<ellipse cx="40" cy="48" rx="30" ry="6" fill="#4a86c0"/>` + tree(8, 37) + tree(72, 37),
        cave: `<rect width="${W}" height="${H}" fill="#2a2420"/><path d="M8 60 Q10 10 40 8 Q70 10 72 60 Z" fill="url(#${id}g)"/>`,
        cliff: `<polygon points="0,30 34,30 30,60 0,60" fill="#8a8070"/><rect x="34" y="40" width="46" height="20" fill="#3f78b8"/>`,
        waterfall: `<polygon points="0,20 30,20 30,60 0,60" fill="#7a8a6a"/><polygon points="50,20 80,20 80,60 50,60" fill="#7a8a6a"/><rect x="30" y="20" width="20" height="40" fill="#bfe0fa"/>`,
        village: `<path d="M12 40 v-8 l6 -5 l6 5 v8 Z M40 40 v-9 l7 -6 l7 6 v9 Z" fill="#c8a880"/>` + tree(68, 36),
        house: `<rect x="26" y="26" width="28" height="16" fill="#e8dcc8"/><polygon points="22,27 40,14 58,27" fill="#a8463a"/><rect x="36" y="32" width="6" height="10" fill="#6b4a32"/>`,
        ruins: `<path d="M18 40 V22 h5 V40 M34 40 V28 h5 V40 M50 40 V18 h5 V40" fill="#c8bca0"/><rect x="14" y="38" width="50" height="3" fill="#a89a80"/>`,
        castle: `<rect x="22" y="20" width="36" height="20" fill="#9a9aa4"/><path d="M22 20 v-3 h4 v3 h4 v-3 h4 v3 h4 v-3 h4 v3 h4 v-3 h4 v3 h4 v-3 h4 v3" fill="#9a9aa4"/><rect x="36" y="30" width="8" height="10" fill="#4a4c52"/><rect x="16" y="12" width="8" height="28" fill="#8a8a94"/><rect x="56" y="12" width="8" height="28" fill="#8a8a94"/>`,
        school: `<rect x="14" y="22" width="52" height="18" fill="#e8dcc8"/><rect x="34" y="14" width="12" height="8" fill="#e8dcc8"/><circle cx="40" cy="18" r="2.4" fill="#fff" stroke="#6b4a32" stroke-width=".5"/>` + [18, 26, 50, 58].map((x) => `<rect x="${x}" y="26" width="5" height="5" fill="#9cc8f0"/>`).join(""),
        rooftop: `<rect y="40" width="${W}" height="20" fill="#9a9ca4"/><path d="M0 40 H80" stroke="#5d6570" stroke-width="2"/>` + Array.from({ length: 10 }, (_, i) => `<path d="M${i * 9 + 2} 32 V40" stroke="#5d6570" stroke-width="1"/>`).join("") + `<path d="M0 32 H80" stroke="#5d6570" stroke-width="1"/>` + bldg(4, 10, 12) + bldg(60, 12, 16),
        shrine: `<path d="M18 40 V28 h44 V40" fill="#e8dcc8"/><path d="M12 28 L40 16 L68 28 Z" fill="#5a3a2a"/><path d="M30 40 V30 M50 40 V30" stroke="#b8322e" stroke-width="2"/>`,
        temple: `<path d="M20 40 V30 h40 V40" fill="#e8dcc8"/><path d="M14 30 L40 18 L66 30 Z M20 22 L40 12 L60 22 Z" fill="#5a3a2a"/>`,
        tower: `<rect x="34" y="8" width="12" height="32" fill="#9a9aa4"/><polygon points="32,9 40,1 48,9" fill="#a8463a"/>`,
        space: Array.from({ length: 24 }, (_, i) => `<circle cx="${(i * 29) % 80}" cy="${(i * 17) % 60}" r="${i % 5 ? 0.4 : 0.8}" fill="#fff"/>`).join("") + `<circle cx="22" cy="40" r="10" fill="#c8805a"/><ellipse cx="22" cy="40" rx="16" ry="3" fill="none" stroke="#e8c89a" stroke-width="1"/>`,
        underwater: `<rect width="${W}" height="${H}" fill="#2a6a9a"/>` + [14, 30, 52, 66].map((x, i) => `<circle cx="${x}" cy="${12 + i * 7}" r="1.4" fill="none" stroke="#bfe0fa" stroke-width=".6"/>`).join("") + `<path d="M10 60 q2 -10 0 -16 M66 60 q-2 -12 2 -18" stroke="#3f8a4a" stroke-width="2" fill="none"/>`,
        moon: `<rect width="${W}" height="${H}" fill="#05060d"/>` + Array.from({ length: 12 }, (_, i) => `<circle cx="${(i * 29) % 80}" cy="${(i * 11) % 30}" r=".5" fill="#fff"/>`).join("") + `<rect y="40" width="${W}" height="20" fill="#9a9aa0"/><circle cx="62" cy="14" r="6" fill="#3f78b8"/><ellipse cx="30" cy="48" rx="6" ry="2" fill="#7a7a80"/>`,
      };
      fg = O[loc] || (loc === "outdoors_2" ? tree(18, 36) + tree(62, 37) : "");
      if (winter && !["space", "moon", "underwater", "ocean"].includes(loc)) fg += `<rect y="40" width="${W}" height="3" fill="#fff" opacity=".85"/>`;
    }
    // weather (outdoors, or seen through the window indoors)
    const wclip = indoor ? `<clipPath id="${id}w"><rect x="44" y="13" width="16" height="13"/></clipPath>` : "";
    let wxl = "";
    if (wx === "rain" || wx === "storm") wxl = Array.from({ length: 26 }, (_, i) => `<path d="M${(i * 13) % 80} ${(i * 7) % 50} l-2 6" stroke="#cfe0f0" stroke-width=".5" opacity=".8"/>`).join("") + (wx === "storm" ? `<path d="M50 4 l-4 10 h4 l-3 9" stroke="#fff6a0" stroke-width="1.2" fill="none"/>` : "");
    else if (wx === "snow") wxl = Array.from({ length: 30 }, (_, i) => `<circle cx="${(i * 19) % 80}" cy="${(i * 11) % 56}" r=".7" fill="#fff"/>`).join("");
    else if (wx === "fog") wxl = `<rect y="26" width="${W}" height="22" fill="#e8ecf2" opacity=".55"/>`;
    else if (wx === "cloudy" || wx === "overcast") wxl = `<g fill="#f2f2f5" opacity="${wx === "overcast" ? .9 : .85}"><ellipse cx="18" cy="10" rx="9" ry="3.5"/><ellipse cx="24" cy="8" rx="6" ry="3"/><ellipse cx="54" cy="14" rx="10" ry="3.5"/></g>`;
    else if (wx === "wind") wxl = `<path d="M8 12 q14 -3 26 0 M40 22 q14 -3 30 0 M14 30 q10 -2 20 0" stroke="#fff" stroke-width=".8" fill="none" opacity=".85"/>`;
    over += indoor && wxl ? `<g clip-path="url(#${id}w)">${wxl}</g>` : wxl;
    // lighting
    for (const L of o.light || []) {
      over += ({
        light_rays: `<path d="M${indoor ? 46 : 60} ${indoor ? 20 : 0} L12 60 L30 60 Z" fill="#fff6c8" opacity=".28"/>`,
        dappled_sunlight: Array.from({ length: 9 }, (_, i) => `<ellipse cx="${(i * 23) % 76 + 4}" cy="${44 + (i * 5) % 14}" rx="3" ry="1.2" fill="#fff6c8" opacity=".55"/>`).join(""),
        spotlight: `<path d="M40 0 L22 60 L58 60 Z" fill="#fff6c8" opacity=".3"/><ellipse cx="40" cy="54" rx="18" ry="4" fill="#fff6c8" opacity=".35"/>`,
        moonlight: `<rect width="${W}" height="${H}" fill="#3a5aa0" opacity=".25"/><circle cx="${indoor ? 56 : 64}" cy="${indoor ? 17 : 10}" r="3.4" fill="#f2f2e0"/>`,
        window_shadow: `<g opacity=".35" fill="#1b1b22"><polygon points="24,50 40,50 36,58 18,58"/><polygon points="42,50 56,50 54,58 38,58"/></g>`,
        dim_lighting: `<rect width="${W}" height="${H}" fill="#000" opacity=".35"/>`,
        fire: `<path d="M34 58 q-2 -8 4 -12 q-1 5 2 6 q1 -4 4 -6 q4 6 0 12 Z" fill="#f08a2e"/><rect width="${W}" height="${H}" fill="#f08a2e" opacity=".12"/>`,
        lantern: `<rect x="20" y="22" width="5" height="7" rx="1" fill="#f2c25a"/><circle cx="22.5" cy="25.5" r="9" fill="#f2c25a" opacity=".2"/>`,
        lamp: `<path d="M18 30 h8 l-2 -6 h-4 Z" fill="#f2e6a0"/><path d="M22 30 v14" stroke="#5d6570"/><circle cx="22" cy="30" r="9" fill="#f2e6a0" opacity=".18"/>`,
        lamppost: `<path d="M16 58 V24" stroke="#3a3b40" stroke-width="1.2"/><circle cx="16" cy="23" r="2" fill="#fff2b0"/><circle cx="16" cy="23" r="10" fill="#fff2b0" opacity=".2"/>`,
        chandelier: `<path d="M40 0 v6 M32 9 h16" stroke="#c8a85a" stroke-width="1"/><circle cx="32" cy="10" r="1.4" fill="#fff2b0"/><circle cx="40" cy="10" r="1.4" fill="#fff2b0"/><circle cx="48" cy="10" r="1.4" fill="#fff2b0"/><circle cx="40" cy="10" r="14" fill="#fff2b0" opacity=".15"/>`,
        ceiling_light: `<rect x="32" y="2" width="16" height="2" fill="#f2f2f5"/><path d="M32 4 L20 30 L60 30 L48 4 Z" fill="#fff" opacity=".12"/>`,
        candle: `<rect x="56" y="44" width="2.4" height="6" fill="#f2f2e0"/><path d="M57.2 44 q-1 -2 0 -3.4 q1 1.4 0 3.4" fill="#f0a02e"/><circle cx="57" cy="43" r="7" fill="#f0a02e" opacity=".18"/>`,
        torch: `<path d="M12 32 l2 10" stroke="#6b4a32" stroke-width="1.6"/><path d="M11 32 q0 -5 2 -7 q2 3 1 7 Z" fill="#f08a2e"/><circle cx="12.5" cy="29" r="9" fill="#f08a2e" opacity=".2"/>`,
        shadow: `<rect width="${W}" height="${H}" fill="url(#${id}s)"/>`,
        dark: `<rect width="${W}" height="${H}" fill="#000" opacity=".5"/>`,
      })[L] || "";
    }
    const shade = `<linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset=".6" stop-color="#000" stop-opacity="0"/></linearGradient>`;
    // details
    for (const D of o.details || []) {
      over += ({
        torii: `<path d="M26 50 V30 M54 50 V30 M22 28 H58 M24 33 H56" stroke="#c8302e" stroke-width="2.2"/>`,
        sliding_doors: `<rect x="16" y="14" width="22" height="30" fill="#efe6d0" stroke="#6b4a32"/><path d="M27 14 V44 M16 24 H38 M16 34 H38" stroke="#6b4a32" stroke-width=".6"/>`,
        open_door: `<rect x="18" y="16" width="12" height="26" fill="#2b2b31"/><polygon points="18,16 12,19 12,44 18,42" fill="#8a6a44"/>`,
        doorway: `<rect x="34" y="14" width="12" height="28" fill="#1b1b22"/>`,
        fireworks: [[18, 10], [60, 14]].map(([x, y], i) => Array.from({ length: 8 }, (_, k) => { const a = k * Math.PI / 4; return `<path d="M${x} ${y} l${(Math.cos(a) * 5).toFixed(1)} ${(Math.sin(a) * 5).toFixed(1)}" stroke="${["#f2c25a", "#e88ab0"][i]}" stroke-width=".8"/>`; }).join("")).join(""),
        campfire: `<path d="M36 54 l8 -3 M36 51 l8 3" stroke="#6b4a32" stroke-width="1.4"/><path d="M37 51 q0 -6 3 -8 q3 4 2 8 Z" fill="#f08a2e"/>`,
        fireflies: Array.from({ length: 10 }, (_, i) => `<circle cx="${(i * 23) % 76 + 2}" cy="${20 + (i * 9) % 30}" r=".8" fill="#e8ff7a"/>`).join(""),
        fireplace: `<rect x="16" y="30" width="20" height="16" fill="#8a5a4a"/><rect x="19" y="35" width="14" height="11" fill="#1b1b22"/><path d="M22 46 q0 -5 3 -7 q3 4 2 7 Z" fill="#f08a2e"/>`,
        star_sky: Array.from({ length: 18 }, (_, i) => `<circle cx="${(i * 31) % 80}" cy="${(i * 13) % 28}" r=".6" fill="#fff"/>`).join(""),
        cherry_blossoms: Array.from({ length: 14 }, (_, i) => `<circle cx="${(i * 19) % 80}" cy="${(i * 11) % 50 + 4}" r="1" fill="#f4b6cf"/>`).join(""),
        falling_leaves: Array.from({ length: 10 }, (_, i) => `<ellipse cx="${(i * 21) % 80}" cy="${(i * 13) % 50 + 4}" rx="1.4" ry=".7" fill="#d9822b" transform="rotate(${i * 37} ${(i * 21) % 80} ${(i * 13) % 50 + 4})"/>`).join(""),
        falling_petals: Array.from({ length: 12 }, (_, i) => `<ellipse cx="${(i * 17) % 80}" cy="${(i * 9) % 50 + 4}" rx="1.2" ry=".6" fill="#f2c8dc"/>`).join(""),
        puddle: `<ellipse cx="46" cy="53" rx="10" ry="2.4" fill="#9cc8f0" opacity=".8"/>`,
        sunlight: `<path d="M80 0 L40 60 L60 60 Z" fill="#fff6c8" opacity=".25"/>`,
        light_particles: Array.from({ length: 16 }, (_, i) => `<circle cx="${(i * 23) % 80}" cy="${(i * 17) % 56 + 2}" r=".7" fill="#fff6c8" opacity=".9"/>`).join(""),
      })[D] || "";
    }
    // camera: changes how the picture itself is shown
    const cam = new Set(o.camera || []);
    let inner = `${bg}<g ${cam.has("depth_of_field") || cam.has("blurry_background") ? `filter="url(#${id}b)"` : ""}>${fg}</g>${over}`;
    let tf = "";
    if (cam.has("dutch_angle")) tf = `rotate(-10 40 30) scale(1.18) translate(-6 -5)`;
    if (cam.has("from_above")) tf += ` translate(0 6) scale(1 .8) skewX(-6)`;
    if (cam.has("from_below")) tf += ` translate(0 -4) scale(1 1.15)`;
    if (cam.has("fisheye")) inner = `<g transform="translate(40 30) scale(1.15) translate(-40 -30)">${inner}</g><circle cx="40" cy="30" r="40" fill="none" stroke="#000" stroke-width="22" opacity=".7"/>`;
    let guide = "";
    if (cam.has("vanishing_point") || cam.has("foreshortening")) guide += `<g stroke="#fff" stroke-width=".4" opacity=".7">${[0, 20, 60, 80].map((x) => `<path d="M${x} 60 L40 30"/>`).join("")}<path d="M0 0 L40 30 M80 0 L40 30"/></g>`;
    if (cam.has("isometric")) guide += `<g stroke="#fff" stroke-width=".35" opacity=".5">${Array.from({ length: 8 }, (_, i) => `<path d="M${i * 12 - 20} 60 L${i * 12 + 20} 0"/><path d="M${i * 12 - 20} 0 L${i * 12 + 20} 60"/>`).join("")}</g>`;
    const fig = cam.has("very_wide_shot") ? 3 : cam.has("wide_shot") ? 6 : cam.has("straight_on") || cam.has("from_side") ? 12 : 0;
    if (fig) guide += `<g fill="#2b2b31"><circle cx="40" cy="${52 - fig}" r="${fig * 0.14}"/><rect x="${40 - fig * 0.12}" y="${52 - fig * 0.86}" width="${fig * 0.24}" height="${fig * 0.86}" rx="${fig * 0.05}"/></g>`;
    if (cam.has("from_side")) guide += `<path d="M60 30 h12 l-3 -2 M72 30 l-3 2" stroke="#fff" stroke-width=".8" fill="none"/>`;
    const vb = o.w && o.h ? (() => { const r = o.w / o.h; return r >= 80 / 60 ? `0 ${(30 - 40 / r).toFixed(2)} 80 ${(80 / r).toFixed(2)}` : `${(40 - 30 * r).toFixed(2)} 0 ${(60 * r).toFixed(2)} 60`; })() : `0 0 ${W} ${H}`;
    return `<svg viewBox="${vb}" class="sil scene"><defs>${defs}${shade}${wclip}</defs><g clip-path="url(#${id}c)"><g transform="${tf}">${inner}</g>${guide}</g></svg>`;
  }
  // dark drawings on the dark tiles get a soft light outline (CSS class), e.g. a black cat or a black sword
  const lum = (hex) => { const p = (i) => parseInt(hex.slice(i, i + 2), 16) / 255; return 0.2126 * p(1) + 0.7152 * p(3) + 0.0722 * p(5); };
  const darkCls = (hex) => (hex && /^#[0-9a-f]{6}$/i.test(hex) && lum(hex) < 0.22 ? " darkfill" : "");
  function mix(a, b, k) {
    const p = (h, i) => parseInt(h.slice(i, i + 2), 16);
    return "#" + [1, 3, 5].map((i) => Math.round(p(a, i) * (1 - k) + p(b, i) * k).toString(16).padStart(2, "0")).join("");
  }

  // ---------------------------------------------------------------- items (diagonal: grip bottom-left, tip top-right)
  const METAL = "#c4c8d0", WOOD = "#8a6a44", DARK = "#3a3b40", GOLD = "#d9b850";
  function item(id, o = {}) {
    const c = o.color, k = "i" + (++uid);
    const m = c || METAL, w = c || WOOD;
    const G = {
      sword: `<path d="M14 46 L46 14 L49 11 L48 16 L17 47 Z" fill="${m}"/><path d="M12 40 L20 48" stroke="${DARK}" stroke-width="3"/><path d="M8 52 L15 45" stroke="#6b4a32" stroke-width="3" stroke-linecap="round"/>`,
      katana: `<path d="M14 46 Q30 22 50 8 Q34 26 17 48 Z" fill="${m}"/><circle cx="15" cy="46" r="3" fill="${GOLD}"/><path d="M6 55 L14 47" stroke="${c ? DARK : "#2b2b31"}" stroke-width="3" stroke-linecap="round"/>`,
      energy_sword: `<path d="M16 44 L46 14" stroke="${c || "#4ae0ff"}" stroke-width="4" stroke-linecap="round"/><path d="M16 44 L46 14" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/><path d="M8 52 L16 44" stroke="${DARK}" stroke-width="4" stroke-linecap="round"/>`,
      rapier: `<path d="M16 44 L50 10" stroke="${m}" stroke-width="1.6"/><path d="M12 40 q2 6 8 8" stroke="${GOLD}" stroke-width="1.6" fill="none"/><path d="M8 52 L15 45" stroke="#6b4a32" stroke-width="3" stroke-linecap="round"/>`,
      knife: `<path d="M24 36 L40 20 L42 22 L28 38 Z" fill="${m}"/><path d="M16 46 L25 37" stroke="#2b2b31" stroke-width="4" stroke-linecap="round"/>`,
      dagger: `<path d="M22 38 L42 16 L40 24 L26 40 Z" fill="${m}"/><path d="M19 34 L27 42" stroke="${GOLD}" stroke-width="2"/><path d="M14 48 L22 40" stroke="#6b4a32" stroke-width="3.4" stroke-linecap="round"/>`,
      axe: `<path d="M14 50 L40 18" stroke="${w}" stroke-width="3" stroke-linecap="round"/><path d="M36 14 Q50 12 50 26 Q44 24 38 26 Z" fill="${c || METAL}"/>`,
      spear: `<path d="M8 54 L46 16" stroke="${WOOD}" stroke-width="2.2"/><path d="M44 18 L52 8 L50 20 Z" fill="${m}"/>`,
      polearm: `<path d="M8 54 L44 18" stroke="${WOOD}" stroke-width="2.2"/><path d="M40 16 Q54 8 50 24 Q46 20 42 22 Z" fill="${m}"/>`,
      trident: `<path d="M8 54 L42 20" stroke="${WOOD}" stroke-width="2"/><path d="M38 18 L50 6 M42 22 L54 10 M34 22 L46 10 M36 24 L44 16" stroke="${m}" stroke-width="1.8"/>`,
      scythe: `<path d="M14 54 L38 10" stroke="${WOOD}" stroke-width="2.2"/><path d="M38 10 Q54 10 56 26 Q48 16 37 14 Z" fill="${m}"/>`,
      hammer: `<path d="M16 50 L36 22" stroke="${WOOD}" stroke-width="3"/><rect x="28" y="10" width="20" height="10" rx="1" fill="${c || METAL}" transform="rotate(35 38 15)"/>`,
      bow_weapon: `<path d="M18 50 Q8 18 46 10" stroke="${w}" stroke-width="2.4" fill="none"/><path d="M18 50 L46 10" stroke="#ddd" stroke-width=".6"/>`,
      crossbow: `<path d="M16 46 L42 20" stroke="${w}" stroke-width="3"/><path d="M26 18 Q34 22 40 34" stroke="${DARK}" stroke-width="2" fill="none"/><path d="M26 18 L40 34" stroke="#ddd" stroke-width=".5"/>`,
      shuriken: `<path d="M30 14 L34 26 L46 30 L34 34 L30 46 L26 34 L14 30 L26 26 Z" fill="${c || "#5d6570"}"/><circle cx="30" cy="30" r="2" fill="#1b1b1f"/>`,
      revolver: `<path d="M14 24 H46 V30 H24 L22 42 H14 L16 30 Z" fill="${c || "#868b96"}"/><circle cx="26" cy="30" r="4" fill="#5d6570"/>`,
      handgun: `<path d="M12 22 H46 V30 H26 L24 44 H14 L16 30 H12 Z" fill="${c || "#868b96"}"/>`,
      assault_rifle: `<path d="M4 26 H52 V30 H40 L38 38 H32 L33 30 H18 L14 36 H6 L10 30 H4 Z" fill="${c || "#868b96"}"/><rect x="30" y="30" width="4" height="10" fill="#5d6570"/>`,
      sniper_rifle: `<path d="M2 28 H56 V31 H20 L14 38 H6 L10 31 H2 Z" fill="${c || "#868b96"}"/><rect x="22" y="22" width="14" height="4" rx="2" fill="#5d6570"/>`,
      shotgun: `<path d="M2 26 H54 V31 H20 L14 38 H6 L10 31 H2 Z" fill="${c || "#868b96"}"/><rect x="28" y="31" width="10" height="3" fill="${WOOD}"/>`,
      shield: `<path d="M30 8 L48 14 V30 Q48 46 30 54 Q12 46 12 30 V14 Z" fill="${c || "#8a6a44"}" stroke="${METAL}" stroke-width="2"/><path d="M30 14 V48 M18 28 H42" stroke="${GOLD}" stroke-width="1.6"/>`,
      cellphone: `<rect x="22" y="10" width="16" height="40" rx="3" fill="${c || "#2b2b31"}"/><rect x="24" y="14" width="12" height="30" fill="#4a9eff"/>`,
      laptop: `<path d="M12 40 H48 L52 46 H8 Z" fill="${c || "#8d9098"}"/><rect x="16" y="18" width="28" height="22" rx="1" fill="${c || "#5d6570"}"/><rect x="18" y="20" width="24" height="18" fill="#4a9eff"/>`,
      camera: `<rect x="12" y="20" width="36" height="24" rx="3" fill="${c || "#2b2b31"}"/><circle cx="30" cy="32" r="8" fill="#5d6570"/><circle cx="30" cy="32" r="4" fill="#1b1b1f"/><rect x="16" y="16" width="8" height="4" fill="${c || "#2b2b31"}"/>`,
      headphones: `<path d="M16 34 Q16 12 30 12 Q44 12 44 34" stroke="${c || "#2b2b31"}" stroke-width="3" fill="none"/><rect x="12" y="32" width="8" height="12" rx="3" fill="${c || "#2b2b31"}"/><rect x="40" y="32" width="8" height="12" rx="3" fill="${c || "#2b2b31"}"/>`,
      microphone: `<path d="M26 48 L34 26" stroke="${c || DARK}" stroke-width="4" stroke-linecap="round"/><circle cx="36" cy="20" r="7" fill="#8d9098"/>`,
      guitar: `<path d="M24 48 Q12 46 16 36 Q12 28 22 28 Q28 26 30 32 Q36 38 30 44 Q30 50 24 48 Z" fill="${c || "#b8642e"}"/><path d="M26 36 L48 12" stroke="${WOOD}" stroke-width="2.4"/><circle cx="23" cy="38" r="2.4" fill="#2b2b31"/>`,
      umbrella: `<path d="M8 28 A22 18 0 0 1 52 28 Z" fill="${c || "#3f6fd0"}"/><path d="M30 28 V48 q0 4 -4 4" stroke="${DARK}" stroke-width="1.8" fill="none"/>`,
      lantern: `<rect x="22" y="18" width="16" height="24" rx="3" fill="${c || "#f2c25a"}" opacity=".9"/><path d="M22 18 h16 M22 42 h16" stroke="${DARK}" stroke-width="2.4"/><path d="M30 18 V10" stroke="${DARK}" stroke-width="1.4"/><circle cx="30" cy="30" r="14" fill="#f2c25a" opacity=".2"/>`,
      book: `<path d="M14 16 H40 Q44 16 44 20 V46 H18 Q14 46 14 42 Z" fill="${c || "#8a2a2a"}"/><path d="M18 46 V20 H44" stroke="#f2e6d0" stroke-width="1.4" fill="none"/>`,
      bag: `<path d="M18 22 Q18 12 30 12 Q42 12 42 22" stroke="${DARK}" stroke-width="2" fill="none"/><rect x="12" y="22" width="36" height="26" rx="3" fill="${c || "#6b4a32"}"/>`,
      key: `<circle cx="20" cy="22" r="7" fill="none" stroke="${c || GOLD}" stroke-width="3"/><path d="M25 27 L46 48 M38 40 l4 -4 M42 44 l4 -4" stroke="${c || GOLD}" stroke-width="3"/>`,
      wand: `<path d="M12 50 L42 20" stroke="${c || WOOD}" stroke-width="2.4" stroke-linecap="round"/><path d="M44 10 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 l6 -2 Z" fill="#fff6a0"/>`,
      staff: `<path d="M10 56 L42 16" stroke="${c || WOOD}" stroke-width="3" stroke-linecap="round"/><circle cx="44" cy="13" r="5" fill="#7a5ad0"/>`,
      sheath: `<path d="M14 48 L44 18 L48 20 L18 50 Z" fill="${c || "#2b2b31"}"/><path d="M10 52 L16 46" stroke="${GOLD}" stroke-width="3"/>`,
      cup: `<path d="M18 22 H40 L38 46 H20 Z" fill="${c || "#f2f2f2"}"/><path d="M40 26 Q48 28 46 36 Q44 40 39 40" stroke="${c || "#f2f2f2"}" stroke-width="2.4" fill="none"/>`,
      bottle: `<path d="M26 10 h8 v8 q6 4 6 10 V50 H20 V28 q0 -6 6 -10 Z" fill="${c || "#3f8a4a"}" opacity=".9"/>`,
      drink: `<path d="M20 18 H40 L37 50 H23 Z" fill="${c || "#e0965a"}" opacity=".85"/><path d="M34 8 L32 30" stroke="#f2f2f2" stroke-width="1.6"/>`,
      fruit: `<circle cx="30" cy="34" r="14" fill="${c || "#c8302e"}"/><path d="M30 20 q2 -6 6 -6" stroke="#3f8a4a" stroke-width="2" fill="none"/>`,
      cake: `<rect x="12" y="30" width="36" height="16" rx="2" fill="${c || "#f2e6d0"}"/><path d="M12 34 q6 4 12 0 t12 0 t12 0" fill="#f2b6cf"/><circle cx="30" cy="25" r="3" fill="#c8302e"/>`,
      rose: `<path d="M30 54 V28" stroke="#3f8a4a" stroke-width="2"/><circle cx="30" cy="22" r="8" fill="${c || "#c8302e"}"/><path d="M26 22 q4 -5 8 0" stroke="rgba(0,0,0,.25)" fill="none"/>`,
      sunflower: `<path d="M30 54 V30" stroke="#3f8a4a" stroke-width="2"/>${Array.from({ length: 10 }, (_, i) => `<ellipse cx="30" cy="12" rx="2.6" ry="5" fill="${c || "#e6c23a"}" transform="rotate(${i * 36} 30 22)"/>`).join("")}<circle cx="30" cy="22" r="5" fill="#6b4a32"/>`,
      ball: `<circle cx="30" cy="30" r="16" fill="${c || "#f2f2f2"}"/><path d="M14 30 H46 M30 14 Q22 30 30 46 M30 14 Q38 30 30 46" stroke="${DARK}" stroke-width="1" fill="none"/>`,
    };
    const body = G[id] || `<circle cx="30" cy="30" r="12" fill="${c || "#8d9098"}"/><path d="M24 30 h12 M30 24 v12" stroke="#fff" stroke-width="2"/>`;
    // size: scale around the center; condition: marks on top
    const sc = { miniature: 0.6, oversized: 1.2, huge_weapon: 1.35 }[o.size] || 1;
    const tr = o.traits || [];
    let marks = "";
    if (o.condition === "new") marks += `<path d="M46 8 l1.5 4 l4 1.5 l-4 1.5 l-1.5 4 l-1.5 -4 l-4 -1.5 l4 -1.5 Z" fill="#fff"/>`;
    if (o.condition === "worn") marks += `<path d="M24 34 l6 -2 M30 28 l5 -3 M36 24 l4 -1" stroke="#5d6570" stroke-width=".8"/>`;
    if (o.condition === "broken") marks += `<path d="M26 22 L32 30 L28 32 L36 40" stroke="#1b1b1f" stroke-width="1.6" fill="none"/>`;
    if (o.condition === "bloody") marks += `<path d="M34 24 q2 6 0 10 M40 18 q1 4 0 7" stroke="#a8201e" stroke-width="2" stroke-linecap="round"/><circle cx="34" cy="35" r="1.4" fill="#a8201e"/>`;
    if (o.condition === "rusty") marks += [[28, 32], [34, 26], [40, 20], [22, 38]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2" fill="#b0602a" opacity=".85"/>`).join("");
    const glow = tr.includes("glowing_weapon") ? `<filter id="${k}g"><feGaussianBlur stdDeviation="2.4"/></filter><g filter="url(#${k}g)" opacity=".9">${body.replace(/fill="[^"]+"/g, 'fill="#7ae0ff"').replace(/stroke="[^"]+"/g, 'stroke="#7ae0ff"')}</g>` : "";
    if (tr.includes("ornate_weapon")) marks += `<circle cx="18" cy="42" r="2" fill="${GOLD}"/><circle cx="26" cy="34" r="1.4" fill="#c8302e"/><path d="M30 30 l4 -4" stroke="${GOLD}" stroke-width="1.4"/>`;
    if (tr.includes("cute_weapon")) marks += `<path d="M44 40 q-2 -3 -4 0 q-2 3 4 6 q6 -3 4 -6 q-2 -3 -4 0" fill="#f08ab0"/>`;
    const dk = darkCls(c || (/revolver|handgun|rifle|shotgun|cellphone|camera|headphones/.test(id) ? "#868b96" : null));
    return `<svg viewBox="0 0 60 60" class="sil item${dk}">${glow}<g transform="translate(30 30) scale(${sc}) translate(-30 -30)">${body}${marks}</g></svg>`;
  }
  // ---------------------------------------------------------------- creatures (60x60, side view facing right)
  // body plans: quad (four legs), bird, fish, serpent, bug, octopus, star, blob, golem; per species: color, ears, tail, extras
  const CR = {
    cat: ["quad", "#d9a066", "cat"], black_cat: ["quad", "#2b2b31", "cat"], kitten: ["quad", "#e0b07a", "cat", { s: 0.75 }],
    dog: ["quad", "#b0804a", "dog"], puppy: ["quad", "#c8945a", "dog", { s: 0.75 }], rabbit: ["quad", "#e8e2da", "rabbit", { s: 0.8 }],
    hamster: ["quad", "#e0b070", "round", { s: 0.6, short: 1 }], mouse_animal: ["quad", "#a8a8b0", "round", { s: 0.6, tailLong: 1 }],
    squirrel: ["quad", "#b8642e", "cat", { s: 0.7, bushy: 1 }], hedgehog: ["quad", "#8a6a4a", "round", { s: 0.7, spikes: 1 }],
    ferret: ["quad", "#d8c0a0", "round", { s: 0.75, long: 1 }], fox: ["quad", "#e07a2e", "fox", { bushy: 1 }], wolf: ["quad", "#8d9098", "fox", { bushy: 1 }],
    bear: ["quad", "#6b4a32", "round", { big: 1 }], panda: ["quad", "#f2f2f2", "round", { big: 1, panda: 1 }], deer: ["quad", "#b8804a", "deer", { tall: 1, antlers: 1 }],
    horse: ["quad", "#8a5a3a", "horse", { tall: 1, mane: 1 }], cow: ["quad", "#f2f2f2", "cow", { big: 1, spots: 1 }], sheep: ["quad", "#ececf2", "round", { wool: 1 }],
    pig: ["quad", "#f0b0b8", "round", { short: 1 }], goat: ["quad", "#d8d0c4", "deer", { horns: 1 }], monkey: ["quad", "#8a6040", "round", { tailLong: 1 }],
    tiger: ["quad", "#e08a2e", "cat", { big: 1, stripes: 1 }], lion: ["quad", "#d9a85a", "cat", { big: 1, mane: 1 }], elephant: ["quad", "#9a9ca4", "round", { big: 1, trunk: 1 }],
    bird: ["bird", "#5a8ad0"], butterfly: ["bug", "#e88ab0", "butterfly"], bee: ["bug", "#e6c23a", "bee"], spider: ["bug", "#2b2b31", "spider"],
    dragonfly: ["bug", "#4fa8c8", "dragonfly"], ladybug: ["bug", "#c8302e", "ladybug"],
    fish: ["fish", "#5a8ad0"], goldfish: ["fish", "#f08a2e", null, { s: 0.75 }], koi: ["fish", "#f2f2f2", null, { koi: 1 }], shark: ["fish", "#7d8a99", null, { fin: 1, big: 1 }],
    dolphin: ["fish", "#8aa0b8", null, { fin: 1, beak: 1 }], orca: ["fish", "#2b2b31", null, { fin: 1, orca: 1, big: 1 }], whale: ["fish", "#3f5a80", null, { big: 2 }],
    octopus: ["octopus", "#c8605a"], squid: ["octopus", "#e8d0c8", null, { squid: 1 }], starfish: ["star", "#e0965a"],
    snake: ["serpent", "#4f8a4a"], lizard: ["quad", "#6aa060", "lizard", { low: 1, tailLong: 1, s: 0.75 }], turtle: ["quad", "#5a8a4a", "turtle", { low: 1, shell: 1 }],
    frog: ["quad", "#4f9a4a", "frog", { low: 1, s: 0.7 }], crocodilian: ["quad", "#4a6a3a", "lizard", { low: 1, tailLong: 1, long: 1 }],
    dragon: ["quad", "#b8322e", "lizard", { big: 1, wings: 1, horns: 1, tailLong: 1 }], wyvern: ["quad", "#4a7a5a", "lizard", { wings: 1, horns: 1, tailLong: 1 }],
    unicorn: ["quad", "#f2f2f5", "horse", { tall: 1, mane: 1, horn: 1 }], pegasus: ["quad", "#f2f2f5", "horse", { tall: 1, mane: 1, wings: 1 }],
    griffin: ["quad", "#c8a060", "cat", { wings: 1, beakHead: 1 }], phoenix: ["bird", "#e0602e", null, { flame: 1 }], golem: ["golem", "#8d8a80"], slime: ["blob", "#6fb4e0"],
  };
  function creature(id, o = {}) {
    const [plan, base, ears, x0] = CR[id] || ["quad", "#8d9098", "round", {}];
    const X = x0 || {}, c = o.color || base, dark = mix(c, "#000000", 0.35), feat = new Set(o.features || []);
    const pose = o.pose || "standing", fly = pose === "flying", lie = pose === "lying" || pose === "sleeping", sit = pose === "sitting";
    const wings = X.wings || feat.has("wings") || (plan === "bird") || (plan === "bug" && ears !== "spider");
    let body = "", back = "";
    const eye = (x, y, r = 1.3) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${feat.has("glowing_eyes") ? "#7ae0ff" : "#1b1b1f"}"/>` +
      (feat.has("glowing_eyes") ? `<circle cx="${x}" cy="${y}" r="${r * 2.6}" fill="#7ae0ff" opacity=".3"/>` : "");
    const wingShape = (x, y, s = 1, col = mix(c, "#ffffff", 0.25)) => `<path d="M${x} ${y} C${x - 6 * s} ${y - 14 * s} ${x - 18 * s} ${y - 16 * s} ${x - 22 * s} ${y - (fly ? 22 : 10) * s} C${x - 14 * s} ${y - 6 * s} ${x - 8 * s} ${y - 2 * s} ${x} ${y + 2} Z" fill="${col}" stroke="${dark}" stroke-width=".6"/>`;
    if (plan === "quad") {
      const big = X.big ? 1.25 : 1, tall = X.tall ? 1.25 : 1, low = X.low ? 0.55 : 1, lg = X.long ? 1.35 : 1;
      const bw = 15 * big * lg, bh = 8 * big, by = 34 - (tall - 1) * 6, hx = 30 + bw + 2, hy = by - 6 * tall * (X.low ? 0.4 : 1);
      const leg = (x, len) => `<rect x="${x}" y="${by + bh * 0.4}" width="${3.2 * big}" height="${len}" rx="1.4" fill="${c}"/>`;
      const legLen = (X.short ? 6 : 12) * tall * low;
      if (!lie) body += sit ? leg(hx - 9, legLen) + leg(hx - 13, legLen) : [30 - bw + 3, 30 - bw + 8, 30 + bw - 9, 30 + bw - 4].map((x) => leg(x, legLen)).join("");
      const tail = X.tailLong ? `<path d="M${30 - bw} ${by} q-12 ${X.low ? 2 : -6} -18 ${X.low ? 6 : -2}" stroke="${c}" stroke-width="${X.low ? 4 : 2.2}" fill="none" stroke-linecap="round"/>`
        : X.bushy ? `<ellipse cx="${30 - bw - 5}" cy="${by - 4}" rx="6" ry="3.4" transform="rotate(-30 ${30 - bw - 5} ${by - 4})" fill="${c}"/>`
        : `<path d="M${30 - bw} ${by - 2} q-5 -3 -7 -8" stroke="${c}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
      back += tail;
      if (X.wings || feat.has("wings")) back += wingShape(30 + 4, by - bh * 0.6, big);
      body += `<ellipse cx="30" cy="${by}" rx="${bw}" ry="${bh * low + (X.wool ? 2 : 0)}" fill="${c}"/>`;
      if (X.wool) body += Array.from({ length: 7 }, (_, i) => `<circle cx="${30 - bw + 4 + i * (bw * 2 - 8) / 6}" cy="${by - bh}" r="2.6" fill="${c}"/>`).join("");
      if (X.shell) body += `<ellipse cx="30" cy="${by - 3}" rx="${bw * 0.85}" ry="${bh * 0.9}" fill="${dark}"/><path d="M${30 - bw * 0.5} ${by - 3} h${bw} M30 ${by - 9} v12" stroke="${c}" stroke-width=".8"/>`;
      if (X.stripes) body += [-8, -2, 4, 10].map((dx) => `<path d="M${30 + dx} ${by - bh + 1} q2 ${bh * 0.6} 0 ${bh * 1.4}" stroke="#1b1b1f" stroke-width="1.2" fill="none"/>`).join("");
      if (X.spots) body += `<ellipse cx="26" cy="${by - 2}" rx="4" ry="3" fill="#2b2b31"/><ellipse cx="36" cy="${by + 2}" rx="3" ry="2" fill="#2b2b31"/>`;
      if (X.spikes) body += Array.from({ length: 8 }, (_, i) => `<path d="M${30 - bw + 2 + i * 3.6} ${by - bh + 2} l1.6 -4 l1.6 4" fill="${dark}"/>`).join("");
      if (X.panda) body += `<ellipse cx="30" cy="${by + 1}" rx="${bw * 0.5}" ry="${bh * 0.9}" fill="#2b2b31"/>`;
      if (feat.has("scales")) body += Array.from({ length: 6 }, (_, i) => `<path d="M${30 - bw + 5 + i * 4} ${by} q2 2 4 0" stroke="${dark}" stroke-width=".7" fill="none"/>`).join("");
      if (feat.has("feathers")) body += `<path d="M${30 - 4} ${by - bh} l-2 -4 M30 ${by - bh} l0 -4 M${30 + 4} ${by - bh} l2 -4" stroke="${dark}" stroke-width="1"/>`;
      // head
      const hr = 6 * big * (X.low ? 0.8 : 1);
      if (X.mane) body += `<circle cx="${hx - 1}" cy="${hy}" r="${hr + 3.4}" fill="${id === "lion" ? "#a8642e" : dark}"/>`;
      if (X.beakHead) body += `<circle cx="${hx}" cy="${hy}" r="${hr}" fill="#f2f2f2"/><path d="M${hx + hr - 1} ${hy - 1} l5 2 l-5 2 Z" fill="#e6c23a"/>`;
      else if (ears === "horse" || ears === "deer" || ears === "cow") body += `<ellipse cx="${hx + 3}" cy="${hy + 1}" rx="${hr + 2}" ry="${hr * 0.7}" transform="rotate(25 ${hx + 3} ${hy + 1})" fill="${c}"/>`;
      else if (ears === "lizard" || ears === "frog") body += `<ellipse cx="${hx + 2}" cy="${hy + 1}" rx="${hr + (ears === "lizard" ? 3 : 0)}" ry="${hr * 0.62}" fill="${c}"/>`;
      else if (ears === "turtle") body += `<circle cx="${hx}" cy="${hy + 2}" r="${hr * 0.7}" fill="${c}"/>`;
      else body += `<circle cx="${hx}" cy="${hy}" r="${hr}" fill="${c}"/>`;
      const E = {
        cat: `<path d="M${hx - 4} ${hy - hr + 2} l1 -6 l4 4 Z M${hx + 2} ${hy - hr + 2} l1.6 -6 l3 5 Z" fill="${c}"/>`,
        fox: `<path d="M${hx - 4} ${hy - hr + 2} l0 -8 l5 6 Z M${hx + 2} ${hy - hr + 2} l2 -8 l3 7 Z" fill="${c}"/><path d="M${hx + hr - 1} ${hy} l5 2 l-5 2 Z" fill="${c}"/>`,
        dog: `<ellipse cx="${hx - 4}" cy="${hy}" rx="2" ry="4.6" fill="${dark}"/><path d="M${hx + hr - 1} ${hy} l4 1.6 l-4 1.6 Z" fill="${c}"/>`,
        rabbit: `<ellipse cx="${hx - 1}" cy="${hy - hr - 5}" rx="1.8" ry="6" fill="${c}"/><ellipse cx="${hx + 2.4}" cy="${hy - hr - 4}" rx="1.8" ry="6" transform="rotate(14 ${hx + 2.4} ${hy - hr - 4})" fill="${c}"/>`,
        round: `<circle cx="${hx - 3}" cy="${hy - hr + 1}" r="2.2" fill="${X.panda ? "#2b2b31" : c}"/><circle cx="${hx + 3}" cy="${hy - hr + 1}" r="2.2" fill="${X.panda ? "#2b2b31" : c}"/>`,
        horse: `<path d="M${hx - 1} ${hy - hr + 1} l1 -4 l2 3.6 Z" fill="${c}"/>`,
        deer: `<path d="M${hx - 1} ${hy - hr + 1} l1 -4 l2 3.6 Z" fill="${c}"/>`,
        cow: `<path d="M${hx - 3} ${hy - hr + 1} l-3 -3 M${hx + 2} ${hy - hr + 1} l3 -3" stroke="#e8dcc8" stroke-width="1.6"/>`,
      };
      body += E[ears] || "";
      if (X.antlers) body += `<path d="M${hx} ${hy - hr} l-2 -7 m1 3 l-3 -2 M${hx + 2} ${hy - hr} l2 -7 m-1 3 l3 -2" stroke="#8a6a44" stroke-width="1.2" fill="none"/>`;
      if (X.horns || feat.has("horns")) body += `<path d="M${hx - 2} ${hy - hr + 1} q-3 -5 -6 -6 M${hx + 2} ${hy - hr + 1} q2 -6 5 -7" stroke="#e8dcc8" stroke-width="1.6" fill="none"/>`;
      if (X.horn) body += `<path d="M${hx + 3} ${hy - hr + 1} l4 -9 l0 9 Z" fill="#e6c23a"/>`;
      if (X.trunk) body += `<path d="M${hx + hr - 1} ${hy + 1} q5 6 1 12" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
      if (feat.has("collar")) body += `<path d="M${hx - hr + 1} ${hy + hr - 2} q${hr} 3 ${hr * 1.6} -1" stroke="#c8302e" stroke-width="1.8" fill="none"/>`;
      body += eye(hx + hr * 0.35, hy - 1);
    } else if (plan === "bird") {
      if (X.flame) back += `<path d="M18 32 q-10 4 -14 14 q8 -4 12 -2 q-4 6 -2 12 q6 -8 12 -12 Z" fill="#f2c25a"/>`;
      back += wingShape(32, 30, 1);
      body = `<ellipse cx="30" cy="32" rx="11" ry="8" fill="${c}"/><circle cx="41" cy="24" r="6" fill="${c}"/><path d="M46 23 l6 2 l-6 2 Z" fill="#e6c23a"/>` +
        `<path d="M19 32 l-8 -4 l2 6 Z" fill="${dark}"/>` + (fly ? "" : `<path d="M28 40 v7 M33 40 v7" stroke="#e0965a" stroke-width="1.2"/>`) + eye(42.5, 23);
    } else if (plan === "fish") {
      const big = X.big ? 1 + X.big * 0.18 : 1;
      body = `<ellipse cx="30" cy="30" rx="${16 * big}" ry="${8 * big}" fill="${c}"/><path d="M${30 - 15 * big} 30 l-9 -7 v14 Z" fill="${c}"/>` +
        (X.fin ? `<path d="M${28} ${30 - 8 * big} l4 -9 l4 9 Z" fill="${c}"/>` : `<path d="M28 ${30 - 8 * big} q4 -5 8 0 Z" fill="${dark}"/>`) +
        (X.orca ? `<ellipse cx="38" cy="33" rx="8" ry="3" fill="#f2f2f2"/><ellipse cx="40" cy="26" rx="2.4" ry="1.4" fill="#f2f2f2"/>` : "") +
        (X.koi ? `<ellipse cx="26" cy="27" rx="4" ry="2.4" fill="#e0602e"/><ellipse cx="35" cy="31" rx="3" ry="2" fill="#e0602e"/>` : "") +
        (X.beak ? `<path d="M${30 + 16 * big - 1} 30 l5 1 l-5 1.6 Z" fill="${c}"/>` : "") + eye(30 + 11 * big, 28);
    } else if (plan === "octopus") {
      body = `<ellipse cx="30" cy="${X.squid ? 18 : 22}" rx="${X.squid ? 7 : 11}" ry="${X.squid ? 13 : 10}" fill="${c}"/>` +
        Array.from({ length: 6 }, (_, i) => `<path d="M${22 + i * 3.2} 30 q${(i % 2 ? 3 : -3)} 10 ${(i - 2.5) * 2} 20" stroke="${c}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`).join("") + eye(27, 24) + eye(33, 24);
    } else if (plan === "star") body = `<path d="M30 10 L35 24 L50 25 L38 34 L42 49 L30 40 L18 49 L22 34 L10 25 L25 24 Z" fill="${c}"/>`;
    else if (plan === "serpent") body = `<path d="M10 44 C20 36 22 50 32 42 S44 28 50 22" stroke="${c}" stroke-width="5.5" fill="none" stroke-linecap="round"/><circle cx="50" cy="21" r="4" fill="${c}"/>` +
      `<path d="M53 22 l4 1 M53 22 l4 -1" stroke="#c8302e" stroke-width=".7"/>` + eye(51, 20, 1);
    else if (plan === "bug") {
      if (ears === "butterfly") body = `<path d="M30 30 C18 10 6 18 12 30 C6 40 20 46 30 32 Z M30 30 C42 10 54 18 48 30 C54 40 40 46 30 32 Z" fill="${c}"/><path d="M30 20 V44" stroke="#2b2b31" stroke-width="2"/>`;
      else if (ears === "spider") body = Array.from({ length: 4 }, (_, i) => `<path d="M30 32 q-12 ${-10 + i * 6} -18 ${-6 + i * 8} M30 32 q12 ${-10 + i * 6} 18 ${-6 + i * 8}" stroke="${c}" stroke-width="1.2" fill="none"/>`).join("") + `<circle cx="30" cy="32" r="6" fill="${c}"/><circle cx="30" cy="24" r="3.6" fill="${c}"/>`;
      else if (ears === "dragonfly") body = `<path d="M14 30 H48" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="32" cy="24" rx="9" ry="3" fill="#bfe0fa" opacity=".8"/><ellipse cx="32" cy="36" rx="9" ry="3" fill="#bfe0fa" opacity=".8"/>`;
      else if (ears === "ladybug") body = `<circle cx="30" cy="32" r="11" fill="${c}"/><path d="M30 21 V43" stroke="#1b1b1f" stroke-width="1"/><circle cx="25" cy="29" r="2" fill="#1b1b1f"/><circle cx="35" cy="35" r="2" fill="#1b1b1f"/><circle cx="30" cy="20" r="4" fill="#1b1b1f"/>`;
      else body = `<ellipse cx="22" cy="20" rx="7" ry="4" fill="#e8f4fc" opacity=".8"/><ellipse cx="30" cy="32" rx="11" ry="7" fill="${c}"/><path d="M26 26 v12 M32 25.5 v13" stroke="#1b1b1f" stroke-width="2"/><circle cx="42" cy="30" r="4" fill="#1b1b1f"/>`;
    } else if (plan === "blob") body = `<path d="M12 46 C12 28 20 18 30 18 C40 18 48 28 48 46 L44 46 C44 42 41 42 41 46 L34 46 C34 43 31 43 31 46 Z" fill="${c}" opacity=".9"/><ellipse cx="24" cy="26" rx="3" ry="4" fill="#fff" opacity=".6"/>` + eye(26, 32, 1.6) + eye(35, 32, 1.6);
    else if (plan === "golem") body = `<rect x="20" y="14" width="20" height="16" rx="2" fill="${c}"/><rect x="16" y="30" width="28" height="16" rx="2" fill="${c}"/><rect x="10" y="30" width="6" height="16" fill="${dark}"/><rect x="44" y="30" width="6" height="16" fill="${dark}"/><rect x="20" y="46" width="7" height="8" fill="${dark}"/><rect x="33" y="46" width="7" height="8" fill="${dark}"/>` + eye(26, 21, 1.4) + eye(34, 21, 1.4);
    // pose: lying / sleeping flatten, sitting tilts, running leans, flying lifts with a shadow, swimming adds water
    let tf = "", extra = "";
    if (lie) tf = "translate(0 8) scale(1 .78)";
    if (sit && plan === "quad") tf = "rotate(-14 30 40)";
    if (pose === "running") tf = "skewX(-10) translate(4 0)";
    if (fly) { tf = "translate(0 -8)"; extra += `<ellipse cx="30" cy="54" rx="14" ry="2.2" fill="#000" opacity=".25"/>`; }
    if (pose === "sleeping") extra += `<text x="46" y="14" font-size="9" fill="#b9aef5">z</text><text x="51" y="9" font-size="6" fill="#b9aef5">z</text>`;
    if (pose === "swimming") extra += `<path d="M2 44 q5 -3 10 0 t10 0 t10 0 t10 0 t10 0 t10 0" stroke="#7ac0e0" stroke-width="1.4" fill="none"/>`;
    return `<svg viewBox="0 0 60 60" class="sil item creature${darkCls(c)}"><g transform="${tf}">${back}${body}</g>${extra}</svg>`;
  }
  window.CSShapes = Object.assign(window.CSShapes || {}, { scene, item, creature });
})();
