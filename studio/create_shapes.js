// Comic Studio: silhouettes for the step-by-step creator (no icon library). Race busts (60x60) show what sets
// each race apart (ears, horns, wings, tusks, tails, skin tint); body figures (60x100) are built from a few
// widths (shoulders, chest, waist, hips, limbs) that gender, frame and composition change.
(() => {
  "use strict";
  const BASE = "currentColor";
  const mirror = (d) => d.replace(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g, (m, x, y) => `${+(60 - +x).toFixed(2)} ${y}`);
  const both = (d, fill, extra = "") => `<path d="${d}" fill="${fill}" ${extra}/><path d="${mirror(d)}" fill="${fill}" ${extra}/>`;

  // ---------------------------------------------------------------- race busts
  const SHOULDERS = "M8 60 C8 47 17 41 30 41 C43 41 52 47 52 60 Z";
  const BROAD = "M4 60 C4 45 15 39 30 39 C45 39 56 45 56 60 Z";
  const parts = {
    elfEars: (f) => both("M21 25 L7 12 L20.5 20 Z", f),
    goblinEars: (f) => both("M22 27 L3 19 L21 23 Z", f),
    tusks: both("M26 31.5 L27 27.5 L28.2 31.5 Z", "#f4efe0"),
    halo: `<ellipse cx="30" cy="10.5" rx="9" ry="2.6" fill="none" stroke="#e8c35a" stroke-width="1.8"/>`,
    angelWings: both("M21 46 C8 43 2 31 3 15 C7 21 9 25 12 27 C9 22 9 18 10 14 C14 24 17 31 24 40 Z", "#e9e9f2", 'opacity=".9"'),
    batWings: (f) => both("M20 45 L4 31 L9 34 L6 24 L12 30 L13 20 L23 38 Z", f),
    demonHorns: (f) => both("M23 17 C19 11 20 6 24 3 C23 8 24.5 11 27.5 14.5 Z", f),
    oniHorns: both("M24 16.5 L25.5 5.5 L28.2 15.5 Z", "#efe2bd"),
    dragonHorns: both("M22.5 18 C16 14 13 9 11 4 C16 8 20 11 25.5 15 Z", "#6f9a86"),
    tail: (c) => `<path d="M45 59 C55 55 51 46 56 41" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/>`,
    bushyTail: (c) => `<ellipse cx="50" cy="49" rx="5" ry="11" transform="rotate(28 50 49)" fill="${c}"/>`,
    catEars: (f) => both("M21 18.5 L21.5 6 L28 15 Z", f),
    foxEars: (f) => both("M19.5 20 L17 3 L28 14 Z", f),
    wolfEars: (f) => both("M20.5 18 L19.5 4.5 L27.5 13.5 Z", f),
    rabbitEars: (f) => `<ellipse cx="25" cy="6" rx="2.8" ry="9.5" transform="rotate(-12 25 6)" fill="${f}"/><ellipse cx="35" cy="6" rx="2.8" ry="9.5" transform="rotate(12 35 6)" fill="${f}"/>`,
    fangs: both("M27.3 30.2 L28 33 L28.8 30.2 Z", "#ffffff"),
    collar: both("M12 50 L8 21 L23 37 Z", "#7a2230"),
    fairyWings: both("M22 38 C8 22 4 26 6 36 C8 44 16 44 23 41 Z M22 42 C12 46 10 54 16 56 C20 57 23 50 24 44 Z", "#b9a8f0", 'opacity=".75"'),
    beard: `<path d="M19.5 25 C19.5 40 26 48 30 50 C34 48 40.5 40 40.5 25 C36 31 24 31 19.5 25 Z" fill="#a0703f"/>`,
    finEars: (f) => both("M20 26 C14 22 12.5 17 12 12 C16 16 19 18 21 21.5 Z", f),
    waves: `<path d="M6 57 Q10 54 14 57 T22 57 T30 57 T38 57 T46 57 T54 57" fill="none" stroke="#6fb4e0" stroke-width="1.6"/>`,
    snake: `<path d="M8 60 C8 52 20 49 30 54 C40 59 50 53 53 45" fill="none" stroke="#8aa05a" stroke-width="5.5" stroke-linecap="round"/>`,
    harpyWings: both("M16 44 C6 40 2 31 1 20 C5 26 8 30 11 31 C8 27 7 23 7 18 C11 26 15 33 22 40 Z", "#a88b6a"),
    stitches: `<path d="M23 19.5 L37 17.5 M25 17.6 l.6 3.6 M28.5 17.1 l.6 3.6 M32 16.6 l.6 3.6 M35.4 16.2 l.6 3.6" stroke="#4d5a45" stroke-width="1" fill="none"/>`,
    visor: `<rect x="21" y="21.5" width="18" height="4" rx="2" fill="#4a9eff" opacity=".9"/><circle cx="19.6" cy="25.5" r="2.6" fill="#7d8a99"/><circle cx="40.4" cy="25.5" r="2.6" fill="#7d8a99"/><path d="M26 35h8 M26 38h8" stroke="#7d8a99" stroke-width="1"/>`,
    snout: `<ellipse cx="30" cy="30.5" rx="5.8" ry="4.2" fill="currentColor"/><circle cx="30" cy="28.4" r="1.5" fill="#3a3b40"/>`,
  };
  function bust({ tint = BASE, back = "", ears = "", body = SHOULDERS, head = "", front = "", r = 10.5, cy = 25 }) {
    return `<svg viewBox="0 0 60 60" class="sil">${back}${ears}<g fill="${tint}"><path d="${body}"/><rect x="26" y="${cy + 6}" width="8" height="11"/>
      ${head || `<circle cx="30" cy="${cy}" r="${r}"/>`}</g>${front}</svg>`;
  }
  const RACE = {
    human: () => bust({}),
    elf: () => bust({ ears: parts.elfEars(BASE) }),
    dark_elf: () => bust({ tint: "#8b7fa8", ears: parts.elfEars("#8b7fa8") }),
    orc: () => bust({ tint: "#86a86a", body: BROAD, r: 11, front: parts.tusks }),
    goblin: () => bust({ tint: "#8fb36a", ears: parts.goblinEars("#8fb36a"), r: 9, cy: 27 }),
    dwarf: () => bust({ body: BROAD, front: parts.beard }),
    angel: () => bust({ back: parts.angelWings, front: parts.halo }),
    demon: () => bust({ back: parts.tail("#b0484a"), front: parts.demonHorns("#b0484a") }),
    succubus_incubus: () => bust({ back: parts.batWings("#7a3a55") + parts.tail("#7a3a55"), front: parts.demonHorns("#7a3a55") }),
    oni: () => bust({ tint: "#d0806f", front: parts.oniHorns }),
    vampire: () => bust({ tint: "#dcdde8", back: parts.collar, front: parts.fangs }),
    dragon_kin: () => bust({ back: parts.batWings("#6f9a86") + parts.tail("#6f9a86"), front: parts.dragonHorns }),
    cat_folk: () => bust({ back: parts.tail(BASE), front: parts.catEars(BASE) }),
    fox_folk: () => bust({ back: parts.bushyTail("#d98a4a"), front: parts.foxEars("#d98a4a") }),
    wolf_folk: () => bust({ back: parts.bushyTail("#8d9098"), front: parts.wolfEars("#8d9098") }),
    rabbit_folk: () => bust({ front: parts.rabbitEars(BASE) }),
    anthro_furry: () => bust({ front: parts.wolfEars(BASE) + parts.snout }),
    fairy: () => bust({ back: parts.fairyWings, r: 10 }),
    merfolk: () => bust({ tint: "#8fb6c9", ears: parts.finEars("#8fb6c9"), front: parts.waves }),
    lamia: () => bust({ front: parts.snake }),
    harpy: () => bust({ back: parts.harpyWings }),
    centaur: () => `<svg viewBox="0 0 60 60" class="sil"><g fill="currentColor"><ellipse cx="36" cy="44" rx="17" ry="7"/>
      <path d="M24 46 L22 59 M28 48 L27 59 M45 47 L46 59 M50 45 L52 58" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
      <path d="M13 46 C13 38 17 33 24 33 C29 33 31 37 31 44 Z"/><rect x="20" y="25" width="6" height="9"/><circle cx="23" cy="19" r="7.5"/>
      <path d="M53 42 C58 44 58 50 56 54" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></g></svg>`,
    slime: () => `<svg viewBox="0 0 60 60" class="sil"><g fill="#6fb4e0" opacity=".9"><path d="M8 60 C8 47 17 41 30 41 C43 41 52 47 52 60 L47 60 C47 55 44 55 44 60 L37 60 C37 56 34 56 34 60 Z"/>
      <rect x="26" y="31" width="8" height="11"/><path d="M19.5 25 A10.5 10.5 0 1 1 40.5 25 C40.5 30 39 33 37 34 C37 37 35 37 35 34 L25 34 C23 33 19.5 30 19.5 25 Z"/></g>
      <ellipse cx="25" cy="20" rx="2.5" ry="3.5" fill="#fff" opacity=".7"/></svg>`,
    ghost: () => bust({ tint: "#e8ecf5", body: "M10 58 C10 46 18 41 30 41 C42 41 50 46 50 58 Q46 53 42 58 Q38 53 34 58 Q30 53 26 58 Q22 53 18 58 Q14 53 10 58 Z" })
      .replace('<g fill="#e8ecf5">', '<g fill="#e8ecf5" opacity=".75">'),
    undead: () => bust({ tint: "#9aa88f", front: parts.stitches }),
    android: () => bust({ tint: "#c9d3de", front: parts.visor }),
    robot: () => `<svg viewBox="0 0 60 60" class="sil"><g fill="#aab4bf"><path d="M8 60 L10 46 L20 41 L40 41 L50 46 L52 60 Z"/><rect x="26" y="32" width="8" height="10"/>
      <rect x="19" y="13" width="22" height="20" rx="3"/><circle cx="30" cy="6" r="2"/></g><path d="M30 8 V13" stroke="#aab4bf" stroke-width="1.5"/>
      <rect x="23" y="19" width="4.5" height="3" rx="1" fill="#4a9eff"/><rect x="32.5" y="19" width="4.5" height="3" rx="1" fill="#4a9eff"/>
      <path d="M24.5 27.5 h11 M24.5 29.8 h11" stroke="#6b7682" stroke-width="1"/></svg>`,
  };
  const race = (id) => (RACE[id] || RACE.human)();

  // ---------------------------------------------------------------- body figures
  const GBASE = {
    male: { sh: 15.5, ch: 12.5, wa: 9.5, hi: 10.5, arm: 4.2, leg: 5.6, breast: 0, hair: "short" },
    female: { sh: 12.5, ch: 11, wa: 8, hi: 12.5, arm: 3.4, leg: 5.8, breast: 2.6, hair: "long" },
    other: { sh: 13.5, ch: 11, wa: 8.5, hi: 11, arm: 3.6, leg: 5.4, breast: 0, hair: "bob" },
  };
  const scale = (p, w, l) => { p.sh *= w; p.ch *= w; p.wa *= w; p.hi *= w; p.arm *= l; p.leg *= l; p.breast *= w; };
  const MOD = {   // by option label (lower case)
    // frame (proportions only)
    petite: (p) => { scale(p, 0.86, 0.88); },
    "long-limbed": (p) => { scale(p, 0.93, 0.88); },
    broad: (p) => { p.sh += 3.5; p.ch += 1.5; p.wa -= 0.5; },
    hourglass: (p) => { p.wa -= 1.5; p.hi += 3; p.ch += 1; },
    pear: (p) => { p.sh -= 1; p.hi += 3.5; p.leg *= 1.1; },
    stocky: (p) => { p.sh += 3; p.ch += 2.5; p.wa += 2.5; p.hi += 2.5; p.arm *= 1.2; p.leg *= 1.3; },
    // old somatotype labels (characters saved before Frame)
    ectomorph: (p) => { scale(p, 0.78, 0.68); },
    mesomorph: (p) => { p.sh += 4; p.ch += 2; p.wa -= 1; p.arm *= 1.35; p.leg *= 1.2; },
    endomorph: (p) => { p.sh += 1.5; p.ch += 2.5; p.wa += 6; p.hi += 4.5; p.arm *= 1.5; p.leg *= 1.5; p.belly = 4; p.breast *= 1.3; },
    skinny: (p) => { scale(p, 0.8, 0.65); },
    slim: (p) => { scale(p, 0.9, 0.82); },
    slender: (p) => { scale(p, 0.88, 0.78); },
    fit: (p) => { p.wa -= 0.3; p.arm *= 1.08; p.leg *= 1.05; },
    athletic: (p) => { p.sh += 1.5; p.arm *= 1.18; p.leg *= 1.12; p.abs = 1; },
    muscular: (p) => { p.sh += 3; p.ch += 1.5; p.arm *= 1.45; p.leg *= 1.3; p.abs = 1; p.pecs = 1; },
    "very muscular": (p) => { p.sh += 4.5; p.ch += 2.5; p.arm *= 1.7; p.leg *= 1.45; p.abs = 1; p.pecs = 1; },
    curvy: (p) => { p.hi += 1.5; p.breast += 1.2; p.leg *= 1.3; },
    plump: (p) => { p.wa += 3; p.hi += 2; p.arm *= 1.25; p.leg *= 1.25; p.belly = 2.5; p.breast += 0.8; },
    overweight: (p) => { p.wa += 6; p.hi += 3.5; p.ch += 2; p.arm *= 1.45; p.leg *= 1.45; p.belly = 5; p.breast += 1; },
    obese: (p) => { p.wa += 9.5; p.hi += 5.5; p.ch += 3.5; p.sh += 1.5; p.arm *= 1.75; p.leg *= 1.7; p.belly = 8; p.breast += 1.5; },
  };
  // figure(gender, mods, opts): opts.scale (height), opts.breast / opts.pecs (chest), opts.marks: [{part, style, side}]
  //   part: arm | leg | hand | torso | chest | back | neck | head | all; style: tattoo | scar | metal | missing |
  //   bandage | wrap | veins | bruise | markings | claws | freckles | mole; side: left | right | both (the character's)
  function figure(gender, mods = [], opts = {}) {
    const p = { ...(GBASE[gender] || GBASE.other), belly: 0, abs: 0, pecs: 0 };
    mods.forEach((m) => m && MOD[m.toLowerCase()] && MOD[m.toLowerCase()](p));
    if (opts.breast != null) p.breast = opts.breast;
    if (opts.pecs != null) p.pecs = opts.pecs;
    const X = (w) => (30 - w).toFixed(2), Xr = (w) => (30 + w).toFixed(2);
    const torso = `M${X(3.2)} 17.5 L${X(p.sh)} 21.5 L${X(p.ch)} 30 L${X(p.wa)} 43 L${X(p.hi)} 54 L28 60 L32 60 L${Xr(p.hi)} 54 L${Xr(p.wa)} 43 L${Xr(p.ch)} 30 L${Xr(p.sh)} 21.5 L${Xr(3.2)} 17.5 Z`;
    const limb = (pts, w, c = "currentColor", extra = "") => `<polyline points="${pts}" fill="none" stroke="${c}" stroke-width="${w.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
    // geometry per side: s = +1 is the character's left (the viewer's right, front view)
    const G = {};
    for (const s of [-1, 1]) {
      G[s] = { sx: 30 + s * (p.sh - p.arm * 0.35), ex: 30 + s * (p.sh + 0.8 + p.arm * 0.2), hx: 30 + s * (p.sh + 0.2 + p.arm * 0.1),
        tx: 30 + s * Math.max(p.leg * 0.55, p.hi * 0.5), kx: 30 + s * Math.max(p.leg * 0.5, p.hi * 0.4), fx: 30 + s * Math.max(p.leg * 0.45, p.hi * 0.33) };
    }
    const marks = opts.marks || [];
    const sidesOf = (m) => (m.side === "left" ? [1] : m.side === "right" ? [-1] : [-1, 1]);
    const missing = (part, s) => marks.some((m) => m.style === "missing" && m.part === part && sidesOf(m).includes(s));
    const arms = [-1, 1].map((s) => { const g = G[s];
      return limb(`${g.sx},23 ${g.ex},39`, p.arm) + (missing("arm", s) ? "" : limb(`${g.ex},39 ${g.hx},55`, p.arm * 0.8)); }).join("");
    const legs = [-1, 1].map((s) => { const g = G[s];
      return limb(`${g.tx},55 ${g.kx},76`, p.leg) + (missing("leg", s) ? "" : limb(`${g.kx},76 ${g.fx},95`, p.leg * 0.7)); }).join("");
    const hair = p.hair === "long" ? `<path d="M23.5 9 C22 18 21.5 25 22.5 29 L37.5 29 C38.5 25 38 18 36.5 9 Z" fill="currentColor" opacity=".55"/>`
      : p.hair === "bob" ? `<path d="M23.4 8 C22.6 14 23 18.5 24.4 20 L35.6 20 C37 18.5 37.4 14 36.6 8 Z" fill="currentColor" opacity=".55"/>` : "";
    const acc = "rgba(20,21,24,.45)";
    const belly = p.belly ? `<ellipse cx="30" cy="${46 + p.belly * 0.3}" rx="${(p.wa + p.belly * 0.55).toFixed(2)}" ry="${(7 + p.belly * 0.6).toFixed(2)}" fill="currentColor"/>` : "";
    const breasts = p.breast > 0.4 ? [-1, 1].map((s) => { const x = 30 + s * p.ch * 0.42, r = p.breast;   // under-curve only
      return `<path d="M${(x - r).toFixed(2)} ${(29 + r * 0.3).toFixed(2)} Q${x.toFixed(2)} ${(29 + r * 1.5).toFixed(2)} ${(x + r).toFixed(2)} ${(29 + r * 0.3).toFixed(2)}" stroke="${acc}" stroke-width=".8" fill="none"/>`; }).join("") : "";
    const abs = p.abs ? `<path d="M30 33 V47 M27 37 h6 M27 41 h6 M27.4 45 h5.2" stroke="${acc}" stroke-width=".7" fill="none"/>` : "";
    const pecs = p.pecs ? `<path d="M${30 - p.ch * 0.8} 29 Q30 ${33 + (p.pecs > 1 ? 1.5 : 0)} ${30 + p.ch * 0.8} 29" stroke="${acc}" stroke-width="${p.pecs > 1 ? 1.1 : 0.7}" fill="none"/>` : "";
    // marks on top
    const INK = "#2f5d7c", SCAR = "#c0504d", METAL = "#8d96a3";
    const zig = (x0, y0, x1, y1, n, a) => { let d = `M${x0} ${y0}`; for (let i = 1; i <= n; i++) { const t = i / n; d += ` L${(x0 + (x1 - x0) * t + (i % 2 ? a : -a)).toFixed(2)} ${(y0 + (y1 - y0) * t).toFixed(2)}`; } return d; };
    let over = "";
    for (const m of marks) {
      for (const s of (["arm", "leg", "hand"].includes(m.part) ? sidesOf(m) : [0])) {
        const g = G[s] || {};
        const seg = m.part === "arm" ? [[g.sx, 23, g.ex, 39, p.arm], [g.ex, 39, g.hx, 55, p.arm * 0.8]]
          : m.part === "leg" ? [[g.tx, 55, g.kx, 76, p.leg], [g.kx, 76, g.fx, 95, p.leg * 0.7]] : [];
        if (m.style === "tattoo" || m.style === "markings") {
          const c = m.style === "markings" ? "#7a3a8a" : INK;
          if (seg.length) over += seg.map(([a, b, c2, d, w]) => `<path d="${zig(a, b + 2, c2, d - 2, 6, w * 0.3)}" stroke="${c}" stroke-width=".9" fill="none"/>`).join("");
          if (m.part === "chest" || m.part === "torso" || m.part === "all") over += `<path d="M24 25 Q30 30 36 25 M26 28 Q30 32 34 28" stroke="${c}" stroke-width=".9" fill="none"/>`;
          if (m.part === "back") over += `<path d="M27 24 L33 24 L30 36 Z" stroke="${c}" stroke-width=".8" fill="none" stroke-dasharray="1.2 1"/>`;
          if (m.part === "neck" || m.part === "all") over += `<path d="M27.5 16 L32.5 18 M27.5 18 L32.5 16" stroke="${c}" stroke-width=".8"/>`;
          if (m.part === "head" || m.part === "all") over += `<path d="M26 9 l2 3 M34 9 l-2 3" stroke="${c}" stroke-width=".8"/>`;
          if (m.part === "all") for (const s2 of [-1, 1]) { const g2 = G[s2];
            over += `<path d="${zig(g2.sx, 25, g2.hx, 53, 8, p.arm * 0.3)}" stroke="${c}" stroke-width=".9" fill="none"/><path d="${zig(g2.tx, 57, g2.fx, 93, 9, p.leg * 0.25)}" stroke="${c}" stroke-width=".9" fill="none"/>`; }
        } else if (m.style === "scar") {
          if (seg.length) { const [a, b, c2, d] = seg[0]; over += `<path d="M${a - 1.5} ${b + 6} L${c2 + 1.5} ${d - 6}" stroke="${SCAR}" stroke-width="1"/>`; }
          else if (m.part === "chest") over += `<path d="M24 24 L35 33" stroke="${SCAR}" stroke-width="1.1"/>`;
          else over += `<path d="M25 34 L33 41 M27 39 l1 -1.5" stroke="${SCAR}" stroke-width="1"/>`;
        } else if (m.style === "metal") {
          over += seg.map(([a, b, c2, d, w], i) => (m.lower && i === 0 ? "" : limb(`${a},${b} ${c2},${d}`, w, METAL) + `<circle cx="${a}" cy="${b}" r="${w * 0.45}" fill="#5d6570"/>`)).join("");
        } else if (m.style === "missing") {
          if (seg.length) { const [, , c2, d, w] = seg[0]; over += `<circle cx="${c2}" cy="${d}" r="${w * 0.55}" fill="${METAL}" opacity=".6"/>`;
            over += limb(`${seg[1][0]},${seg[1][1]} ${seg[1][2]},${seg[1][3]}`, seg[1][4], "currentColor", 'opacity=".15" stroke-dasharray="2 1.5"'); }
        } else if (m.style === "bandage" || m.style === "wrap") {
          const c = m.style === "wrap" ? "#c9b48a" : "#f2f2f2";
          over += seg.slice(m.style === "wrap" ? 1 : 0).map(([a, b, c2, d, w]) => [0.25, 0.5, 0.75].map((t) => {
            const x = a + (c2 - a) * t, y = b + (d - b) * t; return `<path d="M${(x - w * 0.6).toFixed(2)} ${(y - 0.8).toFixed(2)} L${(x + w * 0.6).toFixed(2)} ${(y + 0.8).toFixed(2)}" stroke="${c}" stroke-width="1.6"/>`; }).join("")).join("");
        } else if (m.style === "veins") {
          over += [-1, 1].map((s2) => { const g2 = G[s2]; return `<path d="M${g2.ex} 41 l-0.8 4 l1 3 l-0.6 4" stroke="#4a6aa0" stroke-width=".6" fill="none"/>`; }).join("");
        } else if (m.style === "bruise") over += `<ellipse cx="34" cy="40" rx="2.5" ry="2" fill="#7a5a9a" opacity=".7"/>`;
        else if (m.style === "claws") over += [-1, 1].map((s2) => { const x = G[s2].hx; return `<path d="M${x - 1.5} 56 l-.5 3 M${x} 56.5 l0 3 M${x + 1.5} 56 l.5 3" stroke="#f2f2f2" stroke-width=".7"/>`; }).join("");
        else if (m.style === "freckles") over += [[25, 22], [27, 23.5], [33, 23.5], [35, 22], [24, 24.5], [36, 24.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".45" fill="#a0603a"/>`).join("");
        else if (m.style === "mole") over += `<circle cx="34" cy="27" r=".7" fill="#3a2a22"/>`;
      }
    }
    // clothing on top: opts.wear = [{shape, color}] (outfit step). Shapes are generic per kind of piece.
    let cl = "";
    const W = (w) => w + 0.9;
    const band = (y0, y1, wf) => { const wAt = (y) => (y <= 30 ? p.sh + (p.ch - p.sh) * ((y - 21.5) / 8.5) : y <= 43 ? p.ch + (p.wa - p.ch) * ((y - 30) / 13) : p.wa + (p.hi - p.wa) * Math.min(1, (y - 43) / 11));
      const ys = [y0, ...[21.5, 30, 43, 54].filter((y) => y > y0 && y < y1), y1];
      const L = ys.map((y) => `${(30 - W(wAt(y)) * (wf || 1)).toFixed(2)},${y}`), R = ys.slice().reverse().map((y) => `${(30 + W(wAt(y)) * (wf || 1)).toFixed(2)},${y}`);
      return L.concat(R).join(" "); };
    const poly = (pts, c, extra = "") => `<polygon points="${pts}" fill="${c}" stroke="${c}" stroke-width="1" stroke-linejoin="round" ${extra}/>`;
    const sleeve = (c, len) => [-1, 1].map((s2) => { const g = G[s2];
      if (len === "short") { const mx = (g.sx + g.ex) / 2; return limb(`${g.sx},23 ${mx},31`, p.arm + 1.3, c); }
      const wx = g.ex + (g.hx - g.ex) * 0.88; return limb(`${g.sx},23 ${g.ex},39`, p.arm + 1.3, c) + limb(`${g.ex},39 ${wx},53`, p.arm * 0.8 + 1.2, c); }).join("");
    const legs2 = (c, y1, wAdd = 1.1, op = 1) => [-1, 1].map((s2) => { const g = G[s2];
      const pts = [[g.tx, 55], [g.kx, 76], [g.fx, 95]]; const seg = [];
      for (let i = 0; i < 2; i++) { const [a, b] = pts[i], [c2, d] = pts[i + 1]; if (y1 <= b) break;
        const t = Math.min(1, (y1 - b) / (d - b)); seg.push(limb(`${a},${b} ${(a + (c2 - a) * t).toFixed(2)},${(b + (d - b) * t).toFixed(2)}`, (i ? p.leg * 0.7 : p.leg) + wAdd, c, `opacity="${op}"`)); }
      return seg.join(""); }).join("");
    const legsFrom = (c, y0, y1, wAdd = 0.9, op = 1) => [-1, 1].map((s2) => { const g = G[s2]; const pts = [[g.tx, 55], [g.kx, 76], [g.fx, 95]]; let out = "";
      for (let i = 0; i < 2; i++) { const [a, b] = pts[i], [c2, d] = pts[i + 1]; const lo = Math.max(y0, b), hi = Math.min(y1, d); if (hi <= lo) continue;
        const P = (y) => `${(a + (c2 - a) * ((y - b) / (d - b))).toFixed(2)},${y}`; out += limb(`${P(lo)} ${P(hi)}`, (i ? p.leg * 0.7 : p.leg) + wAdd, c, `opacity="${op}"`); }
      return out; }).join("");
    const skirt = (c, y1, flare) => poly(`${30 - W(p.wa)},43 ${30 + W(p.wa)},43 ${30 + W(p.hi) + flare},${y1} ${30 - W(p.hi) - flare},${y1}`, c);
    const feet = (c, kind) => [-1, 1].map((s2) => { const x = G[s2].fx;
      if (kind === "heels") return `<path d="M${x - 2.6} 96.5 L${x + 2.6} 96.5 L${x + 2.6} 94.5 L${x - 1} 94 Z M${x - 2.2} 96.5 v2.5" fill="${c}" stroke="${c}" stroke-width=".9"/>`;
      if (kind === "sandals") return `<path d="M${x - 2.4} 96.8 H${x + 2.6} M${x - 1.6} 95 L${x + 1.6} 96.6" stroke="${c}" stroke-width="1"/>`;
      return `<ellipse cx="${x}" cy="96" rx="${p.leg * 0.45 + 1.6}" ry="1.8" fill="${c}"/>` + (kind === "sneakers" ? `<path d="M${x - 2} 96.8 H${x + 2}" stroke="#fff" stroke-width=".7"/>` : ""); }).join("");
    const HY = 10;    // head center
    for (const w of opts.wear || []) {
      const c = w.color || "#8b8fa0", k = w.shape;
      if (k === "tee" || k === "crop" || k === "long" || k === "sleeveless" || k === "hoodie" || k === "turtleneck") {
        cl += poly(band(19.5, k === "crop" ? 35 : 47), c) + (k === "sleeveless" ? "" : sleeve(c, k === "tee" || k === "crop" ? "short" : "long"));
        if (k === "hoodie") cl += `<path d="M${30 - 7.5} ${HY + 4} A7.5 7.5 0 0 1 ${30 + 7.5} ${HY + 4}" stroke="${c}" stroke-width="2.2" fill="none"/>`;
        if (k === "turtleneck") cl += `<rect x="26.5" y="14.5" width="7" height="5" rx="1" fill="${c}"/>`;
      } else if (k === "vest") cl += poly(band(20, 46), c) + `<path d="M27 20 L30 28 L33 20" stroke="${opts.color || "#ddd"}" stroke-width="1.4" fill="none"/>`;
      else if (k === "dress" || k === "long_dress" || k === "robe") {
        const y1 = k === "dress" ? 70 : 92; cl += poly(band(19.5, 43), c) + skirt(c, y1, k === "robe" ? 1 : 4);
        if (k === "robe") cl += sleeve(c, "long") + `<path d="M26 19.5 L32 34" stroke="rgba(0,0,0,.35)" stroke-width=".8"/>`;
      } else if (k === "jacket" || k === "coat" || k === "trench") {
        const y1 = k === "jacket" ? 50 : k === "coat" ? 70 : 84;
        cl += [-1, 1].map((s2) => { const x0 = 30 + s2 * 1.4, xs = 30 + s2 * W(p.sh), xc = 30 + s2 * W(p.ch), xh = 30 + s2 * (W(p.hi) + (y1 > 56 ? 3 : 0.5));
          return poly(`${x0},19.5 ${xs},21.5 ${xc},30 ${xh},${y1} ${x0},${y1}`, c); }).join("") + sleeve(c, "long");
      } else if (k === "cape" || k === "cloak") {
        const y1 = k === "cape" ? 58 : 88;
        cl += [-1, 1].map((s2) => poly(`${30 + s2 * 3},18 ${30 + s2 * (W(p.sh) + 1.5)},21 ${30 + s2 * (W(p.sh) + 5)},${y1} ${30 + s2 * (W(p.sh) + 1)},${y1}`, c)).join("");
        if (k === "cloak") cl += `<path d="M${30 - 7.5} ${HY + 4} A7.5 7.5 0 0 1 ${30 + 7.5} ${HY + 4}" stroke="${c}" stroke-width="2.2" fill="none"/>`;
      } else if (k === "pants" || k === "shorts" || k === "short_shorts") {
        const y1 = k === "pants" ? 94 : k === "shorts" ? 70 : 62;
        cl += poly(band(43, 56), c) + legs2(c, y1);
      } else if (k === "skirt" || k === "mini" || k === "long_skirt" || k === "pleated") {
        const y1 = k === "mini" ? 60 : k === "long_skirt" ? 92 : 68;
        cl += skirt(c, y1, k === "long_skirt" ? 5 : 3.5);
        if (k === "pleated") cl += [-2, 0, 2].map((dx) => `<path d="M${30 + dx * 2.5} 45 L${30 + dx * 3.6} ${y1}" stroke="rgba(0,0,0,.3)" stroke-width=".6"/>`).join("");
      } else if (k === "thighhighs") cl += legsFrom(c, 63, 95);
      else if (k === "pantyhose") cl += legsFrom(c, 55, 95, 0.5, 0.55);
      else if (k === "kneehighs") cl += legsFrom(c, 76, 95);
      else if (k === "socks") cl += legsFrom(c, 89, 95);
      else if (k === "leggings") cl += legsFrom(c, 55, 93, 0.5);
      else if (k === "boots") cl += legsFrom(c, 86, 95, 1.4) + feet(c);
      else if (k === "knee_boots") cl += legsFrom(c, 76, 95, 1.4) + feet(c);
      else if (k === "thigh_boots") cl += legsFrom(c, 63, 95, 1.3) + feet(c);
      else if (k === "shoes" || k === "sneakers" || k === "heels" || k === "sandals") cl += feet(c, k);
      // headwear (head circle at 30,10 r 6.2)
      else if (k === "hat") cl += `<ellipse cx="30" cy="${HY - 4}" rx="10" ry="1.8" fill="${c}"/><rect x="25" y="${HY - 10}" width="10" height="6" rx="1.5" fill="${c}"/>`;
      else if (k === "cap") cl += `<path d="M23.8 ${HY - 1} A6.2 6.2 0 0 1 36.2 ${HY - 1} Z" fill="${c}"/><path d="M33 ${HY - 1.4} h7" stroke="${c}" stroke-width="1.6"/>`;
      else if (k === "beret") cl += `<ellipse cx="29" cy="${HY - 5}" rx="7.5" ry="2.4" transform="rotate(-10 29 ${HY - 5})" fill="${c}"/>`;
      else if (k === "beanie") cl += `<path d="M23.6 ${HY - 0.5} A6.4 7 0 0 1 36.4 ${HY - 0.5} Z" fill="${c}"/><rect x="23.4" y="${HY - 1.5}" width="13.2" height="2.2" fill="${c}"/>`;
      else if (k === "witch") cl += `<ellipse cx="30" cy="${HY - 4}" rx="10" ry="1.8" fill="${c}"/><path d="M25 ${HY - 4} L33 ${HY - 17} L35 ${HY - 4} Z" fill="${c}"/>`;
      else if (k === "hood") cl += `<path d="M${30 - 7.8} ${HY + 5} C21 ${HY - 9} 39 ${HY - 9} ${30 + 7.8} ${HY + 5}" stroke="${c}" stroke-width="2.4" fill="none"/>`;
      else if (k === "helmet") cl += `<path d="M23 ${HY + 2} A7 7.5 0 0 1 37 ${HY + 2} Z" fill="${c}"/><rect x="25" y="${HY - 0.5}" width="10" height="2" fill="#4a9eff" opacity=".7"/>`;
      else if (k === "crown") cl += `<path d="M24.5 ${HY - 4} L25 ${HY - 9} L27.7 ${HY - 6} L30 ${HY - 10} L32.3 ${HY - 6} L35 ${HY - 9} L35.5 ${HY - 4} Z" fill="${c}"/>`;
      else if (k === "hairband") cl += `<path d="M24 ${HY - 2} A6.4 6.4 0 0 1 36 ${HY - 2}" stroke="${c}" stroke-width="1.4" fill="none"/>`;
      else if (k === "ribbon") cl += `<path d="M34 ${HY - 5} l4 -2 l0 4 Z M34 ${HY - 5} l-3 -3 l-1 4 Z" fill="${c}"/>`;
      // accessories
      else if (k === "glasses" || k === "sunglasses") cl += `<circle cx="27.6" cy="${HY}" r="1.7" fill="${k === "sunglasses" ? "#1b1b1f" : "none"}" stroke="${c}" stroke-width=".6"/><circle cx="32.4" cy="${HY}" r="1.7" fill="${k === "sunglasses" ? "#1b1b1f" : "none"}" stroke="${c}" stroke-width=".6"/><path d="M29.3 ${HY} h1.4" stroke="${c}" stroke-width=".6"/>`;
      else if (k === "earrings") cl += `<circle cx="23.6" cy="${HY + 2.5}" r=".9" fill="${c}"/><circle cx="36.4" cy="${HY + 2.5}" r=".9" fill="${c}"/>`;
      else if (k === "necklace") cl += `<path d="M26.5 18 Q30 25 33.5 18" stroke="${c}" stroke-width=".7" fill="none"/><circle cx="30" cy="22" r="1" fill="${c}"/>`;
      else if (k === "choker") cl += `<rect x="26.8" y="16.2" width="6.4" height="1.5" fill="${c}"/>`;
      else if (k === "gloves" || k === "fingerless") cl += [-1, 1].map((s2) => `<circle cx="${G[s2].hx}" cy="55" r="${p.arm * 0.55 + (k === "gloves" ? 1 : 0.4)}" fill="${c}"/>` + (k === "gloves" ? limb(`${G[s2].hx},50 ${G[s2].hx},54`, p.arm * 0.8 + 0.9, c) : "")).join("");
      else if (k === "belt") cl += `<rect x="${30 - W(p.wa) - 0.2}" y="43" width="${2 * W(p.wa) + 0.4}" height="2.2" fill="${c}"/><rect x="28.8" y="42.8" width="2.4" height="2.6" fill="#d9c060"/>`;
      else if (k === "scarf") cl += `<rect x="25.8" y="15.5" width="8.4" height="3.6" rx="1.5" fill="${c}"/><path d="M31.5 18 L33.5 30 L31 30 L30 19 Z" fill="${c}"/>`;
      else if (k === "necktie") cl += `<path d="M29.2 19 L30.8 19 L31.5 33 L30 35 L28.5 33 Z" fill="${c}"/>`;
      else if (k === "bowtie") cl += `<path d="M30 19.5 l-3 -1.6 v3.2 Z M30 19.5 l3 -1.6 v3.2 Z" fill="${c}"/>`;
      else if (k === "bracelet") cl += `<rect x="${G[-1].hx - 1.8}" y="50.8" width="3.6" height="1.4" fill="${c}"/>`;
      else if (k === "ring") cl += `<circle cx="${G[-1].hx + 0.6}" cy="56" r=".9" fill="none" stroke="${c}" stroke-width=".7"/>`;
      else if (k === "mask") cl += `<path d="M24.6 ${HY + 1.5} Q30 ${HY + 0.5} 35.4 ${HY + 1.5} L34.5 ${HY + 5} Q30 ${HY + 7} 25.5 ${HY + 5} Z" fill="${c}"/>`;
      else if (k === "hairclip") cl += `<path d="M33.5 ${HY - 4} l3.6 -1.6" stroke="${c}" stroke-width="1.4"/>`;
      else if (k === "hair_ornament" || k === "hair_flower") cl += `<circle cx="35" cy="${HY - 4.5}" r="1.6" fill="${c}"/><circle cx="35" cy="${HY - 4.5}" r=".6" fill="#fff"/>`;
      // outfit details
      else if (k === "apron") cl += `<rect x="25" y="34" width="10" height="34" rx="1.5" fill="${c}"/><path d="M26 34 L28 25 M34 34 L32 25" stroke="${c}" stroke-width="1"/>`;
      else if (k === "sailor") cl += `<path d="M24 20 L36 20 L35 26 L30 30 L25 26 Z" fill="${c}"/><path d="M28 30 l2 3 l2 -3" stroke="#c8302e" stroke-width="1.2" fill="none"/>`;
      else if (k === "obi") cl += `<rect x="${30 - W(p.wa) - 0.5}" y="38" width="${2 * W(p.wa) + 1}" height="6" fill="${c}"/>`;
      else if (k === "mandarin") cl += `<rect x="27" y="16" width="6" height="2.8" fill="${c}"/>`;
      else if (k === "plate") cl += poly(band(20, 44), c) + [-1, 1].map((s2) => `<circle cx="${30 + s2 * W(p.sh)}" cy="22" r="3.4" fill="${c}" stroke="#5d6570" stroke-width=".6"/>`).join("") + `<path d="M30 21 V43" stroke="#5d6570" stroke-width=".6"/>`;
      // held: in the character's right hand (viewer's left)
      else if (k.startsWith("held_")) {
        const hx = G[-1].hx, hy = 55, it = k.slice(5);
        const metal = "#c4c8d0", wood = "#8a6a44";
        cl += ({
          sword: `<path d="M${hx} ${hy} L${hx - 3} ${hy - 26}" stroke="${metal}" stroke-width="1.6"/><path d="M${hx - 2.2} ${hy - 1} l4 1" stroke="#6b4a32" stroke-width="1.4"/>`,
          katana: `<path d="M${hx} ${hy} Q${hx - 4} ${hy - 14} ${hx - 2} ${hy - 28}" stroke="${metal}" stroke-width="1.3" fill="none"/><circle cx="${hx}" cy="${hy - 1}" r="1" fill="#d9c060"/>`,
          knife: `<path d="M${hx} ${hy} L${hx - 1} ${hy - 7}" stroke="${metal}" stroke-width="1.4"/>`,
          dagger: `<path d="M${hx} ${hy} L${hx - 1.5} ${hy - 9}" stroke="${metal}" stroke-width="1.5"/><path d="M${hx - 1.8} ${hy - 1} h3.6" stroke="#6b4a32" stroke-width="1"/>`,
          gun: `<path d="M${hx - 1} ${hy - 1} h-6 v2.4 h4 v3" stroke="#3a3b40" stroke-width="2" fill="none"/>`,
          bow: `<path d="M${hx - 2} ${hy - 16} Q${hx - 9} ${hy} ${hx - 2} ${hy + 16}" stroke="${wood}" stroke-width="1.2" fill="none"/><path d="M${hx - 2} ${hy - 16} V${hy + 16}" stroke="#ddd" stroke-width=".4"/>`,
          polearm: `<path d="M${hx} ${hy + 40} V${hy - 40}" stroke="${wood}" stroke-width="1.3"/><path d="M${hx} ${hy - 40} l-1.5 -5 l1.5 -2 l1.5 2 Z" fill="${metal}"/>`,
          axe: `<path d="M${hx} ${hy + 3} L${hx - 2} ${hy - 16}" stroke="${wood}" stroke-width="1.4"/><path d="M${hx - 2} ${hy - 16} q-6 1 -5 6 q3 -2 5.6 -2.6 Z" fill="${metal}"/>`,
          shield: `<path d="M${hx - 1} ${hy - 12} h-9 v6 q0 7 4.5 9 q4.5 -2 4.5 -9 Z" fill="${c}"/>`,
          umbrella: `<path d="M${hx} ${hy} V${hy - 22}" stroke="#3a3b40" stroke-width=".9"/><path d="M${hx - 11} ${hy - 22} A11 7 0 0 1 ${hx + 11} ${hy - 22} Z" fill="${c}"/>`,
          phone: `<rect x="${hx - 1.6}" y="${hy - 4}" width="3.2" height="5.2" rx=".6" fill="#2b2b31" stroke="#8d9098" stroke-width=".4"/>`,
          book: `<rect x="${hx - 4}" y="${hy - 3}" width="5" height="6.5" fill="${c}"/>`,
          bag: `<path d="M${hx} ${hy} L${hx - 1} ${hy + 6}" stroke="#3a3b40" stroke-width=".7"/><rect x="${hx - 4}" y="${hy + 6}" width="7" height="6" rx="1" fill="${c}"/>`,
          cup: `<path d="M${hx - 2.2} ${hy - 3.5} h4.4 l-.6 4.5 h-3.2 Z" fill="#f2f2f2"/>`,
          flower: `<path d="M${hx} ${hy} L${hx - 1} ${hy - 9}" stroke="#3f8a4a" stroke-width=".8"/><circle cx="${hx - 1}" cy="${hy - 10}" r="2" fill="#e88ab0"/>`,
          microphone: `<path d="M${hx} ${hy} L${hx - 0.5} ${hy - 5}" stroke="#3a3b40" stroke-width="1.1"/><circle cx="${hx - 0.6}" cy="${hy - 6}" r="1.6" fill="#8d9098"/>`,
          cigarette: `<path d="M${hx - .5} ${hy - 1} l-3 -1" stroke="#f2f2f2" stroke-width=".8"/><circle cx="${hx - 3.6}" cy="${hy - 2}" r=".5" fill="#e07a2e"/>`,
          food: `<circle cx="${hx - 1}" cy="${hy - 2.5}" r="2.4" fill="#e0965a"/>`,
        })[it] || "";
      }
    }
    const sc = opts.scale || 1, wrap = (inner) => (sc === 1 ? inner : `<g transform="translate(30 100) scale(${sc}) translate(-30 -100)">${inner}</g>`);
    const ref = opts.ref ? `<path d="M2 ${100 - 90 * opts.ref} H58" stroke="#7b68ee" stroke-width=".6" stroke-dasharray="2 1.5"/>` : "";
    const color = opts.color ? ` style="color:${opts.color}"` : "";
    const vbox = opts.crop === "upper" ? "12 0 36 42" : opts.crop === "head" ? "19 1 22 22" : "0 0 60 100";
    return `<svg viewBox="${vbox}" class="sil body${opts.crop ? " crop" : ""}"${color}>${ref}${wrap(`${hair}${arms}${legs}<path d="${torso}" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
      ${belly}${breasts}${pecs}${abs}<rect x="27" y="14" width="6" height="6" fill="currentColor"/><circle cx="30" cy="10" r="6.2" fill="currentColor"/>${over}${cl}`)}</svg>`;
  }
  const body = (gender, ...mods) => figure(gender, mods);
  // ---------------------------------------------------------------- heads (60x60, front view, in color)
  // o: {len, style, texture, bangs, extras[], hair (color id), eyes (color id), shape, facial[], expr, marks[], male}
  const HAIR = { black_hair: "#2b2b31", brown_hair: "#6b4a32", blonde_hair: "#e3c46a", red_hair: "#b8322e", orange_hair: "#e07a2e",
    pink_hair: "#f0a0c0", purple_hair: "#8a5cc0", blue_hair: "#3f6fd0", aqua_hair: "#4fc8c8", green_hair: "#4a9a50",
    grey_hair: "#9a9ca4", white_hair: "#ececf2" };
  const EYES = { black_eyes: "#26262b", brown_eyes: "#7a4f2e", red_eyes: "#c8302e", orange_eyes: "#e07a2e", yellow_eyes: "#e6c23a",
    green_eyes: "#3f9a4a", aqua_eyes: "#3fc0c0", blue_eyes: "#3f6fd0", purple_eyes: "#8a5cc0", pink_eyes: "#e88ab0",
    grey_eyes: "#8d9098", white_eyes: "#f2f2f5" };
  const SKIN = "#e3c9b5", LINE = "#3a2f2a";
  const lighten = (hex, k) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + 255 * k).toString(16).padStart(2, "0")).join("");
  let uid = 0;
  function head(o = {}, zoom) {
    const base = o.age === "old" && !o.hair ? "#c3c5cc" : HAIR[o.hair] || "#55565e", ec = EYES[o.eyes] || "#5a5b62", ex = o.extras || [], len = o.len || "medium_hair";
    const fx = o.multi || [], gid = "hg" + (++uid);
    // hair color effects: two-tone (hard split), gradient (soft), streaked (light strands, drawn on top)
    const second = HAIR[o.hair2] || lighten(base, .6);          // the second hair color (Head step), else a lighter shade
    const defs = fx.includes("two_tone_hair") ? `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="0" y1="8" x2="0" y2="58"><stop offset=".5" stop-color="${base}"/><stop offset=".5" stop-color="${second}"/></linearGradient>`
      : fx.includes("gradient_hair") ? `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="0" y1="8" x2="0" y2="58"><stop offset=".15" stop-color="${base}"/><stop offset="1" stop-color="${second}"/></linearGradient>` : "";
    const hc = defs ? `url(#${gid})` : base;
    const wave = (x0, y0, x1, y1, n, a) => { let d = `M${x0} ${y0}`; for (let i = 1; i <= n; i++) { const y = y0 + (y1 - y0) * i / n; d += ` Q${x0 + (i % 2 ? a : -a)} ${y - (y1 - y0) / n / 2} ${x0} ${y}`; } return d; };
    let back = "", front = "", cap = "";
    // back hair by length (texture changes the outline)
    const reach = { bald: 0, very_short_hair: 0, short_hair: 37, medium_hair: 46, long_hair: 58, very_long_hair: 60, absurdly_long_hair: 60 }[len] ?? 46;
    const wide = len === "absurdly_long_hair" ? 6 : len === "very_long_hair" ? 3 : 0;
    const flowing = !["ponytails", "high_ponytail", "side_ponytail", "twintails", "braids", "twin_braids", "hair_buns", "double_bun",
      "bob_cut", "pixie_cut", "undercut", "mohawk", "afro", "dreadlocks"].includes(o.style);
    if (reach && flowing) {
      const L = 16 - wide, R = 44 + wide;
      if (o.texture === "curly_hair" || o.texture === "wavy_hair") {
        const a = o.texture === "curly_hair" ? 3 : 1.8, n = o.texture === "curly_hair" ? 7 : 4;
        back = `<path d="M30 9 C${L} 9 ${L} 18 ${L} 22 L${L} ${reach} Q30 ${reach + 3} ${R} ${reach} L${R} 22 C${R} 18 ${R} 9 30 9 Z" fill="${hc}"/>` +
          `<path d="${wave(L, 22, L, reach, n, -a)}" stroke="${hc}" stroke-width="3" fill="none"/><path d="${wave(R, 22, R, reach, n, a)}" stroke="${hc}" stroke-width="3" fill="none"/>`;
      } else {
        back = `<path d="M30 9 C${L} 9 ${L} 18 ${L} 22 L${L - (reach > 50 ? 1 : 0)} ${reach} ${o.texture === "messy_hair" ? `L${L + 3} ${reach - 3} L${L + 5} ${reach}` : ""} Q30 ${reach + 2} ${R} ${reach} L${R} 22 C${R} 18 ${R} 9 30 9 Z" fill="${hc}"/>`;
      }
    }
    // hairstyles
    const tail = (x, y, dx, l, w = 5) => `<path d="M${x} ${y} C${x + dx} ${y + 6} ${x + dx * 1.4} ${y + l * 0.5} ${x + dx * 0.8} ${y + l} C${x + dx * 0.2} ${y + l * 0.6} ${x - w * 0.2} ${y + 8} ${x - w * 0.6} ${y + 2} Z" fill="${hc}"/>`;
    const braid = (x, y, n, s = 1) => Array.from({ length: n }, (_, i) => `<ellipse cx="${x + s * (i % 2 ? 0.8 : -0.8)}" cy="${y + i * 4.2}" rx="2.6" ry="2.6" fill="${hc}" stroke="rgba(0,0,0,.25)" stroke-width=".5"/>`).join("");
    const S_ = {
      ponytails: tail(40, 14, 6, 34), high_ponytail: tail(36, 8, 10, 34), side_ponytail: tail(43, 20, 6, 30),
      twintails: tail(42, 16, 7, 36) + tail(18, 16, -7, 36), braids: braid(41, 36, 6), twin_braids: braid(41, 36, 6) + braid(19, 36, 6, -1),
      hair_buns: `<circle cx="30" cy="7" r="6" fill="${hc}"/>`, double_bun: `<circle cx="20" cy="9" r="5" fill="${hc}"/><circle cx="40" cy="9" r="5" fill="${hc}"/>`,
      afro: `<circle cx="30" cy="22" r="20" fill="${hc}"/>`,
      dreadlocks: [16, 20, 24, 36, 40, 44].map((x) => `<path d="M${x} 18 V${45 + (x % 3) * 3}" stroke="${hc}" stroke-width="3" stroke-linecap="round"/>`).join(""),
      drill_hair: [16, 44].map((x) => `<path d="M${x} 24 ${Array.from({ length: 5 }, (_, i) => `q${x < 30 ? -3 : 3} 2.5 0 5`).join(" ")}" stroke="${hc}" stroke-width="4" fill="none" stroke-linecap="round"/>`).join(""),
      two_side_up: tail(41, 12, 5, 12) + tail(19, 12, -5, 12),
      half_updo: `<circle cx="30" cy="8" r="3" fill="${hc}"/>`,
      bob_cut: `<path d="M30 9 C16 9 15 20 16 37 L44 37 C45 20 44 9 30 9 Z" fill="${hc}"/>`,
      hime_cut: `<rect x="17" y="24" width="4" height="${Math.max(reach, 40) - 24}" fill="${hc}"/><rect x="39" y="24" width="4" height="${Math.max(reach, 40) - 24}" fill="${hc}"/>`,
    };
    back += S_[o.style] && !["hime_cut", "half_updo"].includes(o.style) ? S_[o.style] : "";
    // the cap of hair on top of the head
    const bald = len === "bald";
    if (!bald) {
      if (o.style === "mohawk") cap = `<path d="M27 6 L33 6 L33 22 L27 22 Z" fill="${hc}"/><path d="M27 7 l1.5-4 1.5 4 1.5-4 1.5 4" fill="${hc}"/>`;
      else if (o.style === "undercut") cap = `<path d="M19.5 22 C19 12 24 9 30 9 C36 9 41 12 40.5 22 L37 18 L23 18 Z" fill="${hc}"/><path d="M19 23 h3 v6 h-3z M38 23 h3 v6 h-3z" fill="${hc}" opacity=".35"/>`;
      else if (o.style === "pixie_cut" || len === "very_short_hair") cap = `<path d="M18.5 26 C17.5 13 23 9 30 9 C37 9 42.5 13 41.5 26 C39 20 36 18 30 18 C24 18 21 20 18.5 26 Z" fill="${hc}"/>`;
      else cap = `<path d="M18 28 C16.5 13 23 8.5 30 8.5 C37 8.5 43.5 13 42 28 C40 21 36 18.5 30 18.5 C24 18.5 20 21 18 28 Z" fill="${hc}"/>`;
      if (o.texture === "spiked_hair" || o.texture === "messy_hair") {
        const sp = o.texture === "spiked_hair" ? 5 : 2.5;
        cap += `<path d="M18 22 L${16 - sp} 14 L22 15 L${21} ${6 - sp} L27 11 L${30} ${4 - sp} L33 11 L${39} ${6 - sp} L38 15 L${44 + sp} 14 L42 22 Z" fill="${hc}"/>`;
      }
      if (S_[o.style] && ["hime_cut", "half_updo"].includes(o.style)) cap += S_[o.style];
    }
    // bangs
    const B = {
      blunt_bangs: `<path d="M18.5 22 C19 14 24 11 30 11 C36 11 41 14 41.5 22 L41 25 L19 25 Z" fill="${hc}"/>`,
      swept_bangs: `<path d="M18.5 24 C19 13 25 10 32 11 C38 12 42 16 41.5 22 C36 20 28 22 22 28 Z" fill="${hc}"/>`,
      parted_bangs: `<path d="M30 11 C23 11 19 15 18.5 27 C22 21 26 17 30 14 C34 17 38 21 41.5 27 C41 15 37 11 30 11 Z" fill="${hc}"/>`,
      crossed_bangs: `<path d="M18.5 24 C20 13 26 11 30 11 C34 11 40 13 41.5 24 L36 20 L31 27 L29 27 L24 20 Z" fill="${hc}"/>`,
      hair_between_eyes: `<path d="M18.5 24 C19 13 25 11 30 11 C35 11 41 13 41.5 24 L37 21 L31.5 31 L30 31 L28.5 31 L23 21 Z" fill="${hc}"/>`,
      hair_over_one_eye: `<path d="M18.5 23 C19 13 25 11 30 11 C37 11 42 14 42 22 L42 36 C38 37 34 33 31 26 C27 22 22 21 18.5 23 Z" fill="${hc}"/>`,
      asymmetrical_bangs: `<path d="M18.5 22 C19 13 25 11 30 11 C36 11 41 14 41.5 22 L41.5 28 L30 24 L19 24 Z" fill="${hc}"/>`,
    };
    front += bald ? "" : (B[o.bangs] || (o.bangs === "forehead" ? "" : `<path d="M18.5 24 C19 14 25 11 30 11 C35 11 41 14 41.5 24 C37 20 33 19 30 19 C27 19 23 20 18.5 24 Z" fill="${hc}"/>`));
    if (!bald && ex.includes("sidelocks")) front += `<path d="M18 24 L16.5 44 L20 44 L21 26 Z M42 24 L43.5 44 L40 44 L39 26 Z" fill="${hc}"/>`;
    if (!bald && ex.includes("ahoge")) front += `<path d="M30 9 C28 3 33 1 35 2 C32 3 31 5 31.5 9 Z" fill="${hc}"/>`;
    if (!bald && ex.includes("hair_intakes")) front += `<path d="M24 12 l2 -4 l2 4 Z M32 12 l2 -4 l2 4 Z" fill="${hc}"/>`;
    if (!bald && fx.includes("streaked_hair")) front += `<path d="M24 11 C22 16 21 21 20.5 27 M33 10.5 C36 14 38.5 19 40 25" stroke="${second}" stroke-width="1.6" fill="none"/>`;
    if (!bald && fx.includes("colored_inner_hair")) back += `<path d="M19 26 L18 ${Math.max(36, (len === "short_hair" ? 37 : 50))} M41 26 L42 ${Math.max(36, (len === "short_hair" ? 37 : 50))}" stroke="${second}" stroke-width="3"/>`;
    // face: eyes (shape + color), brows, mouth (expression), facial hair, marks
    const eye = (x, s) => {
      const up = o.shape === "tsurime" ? -1.4 : o.shape === "tareme" ? 1.4 : 0;
      const lid = o.shape === "jitome" ? `<path d="M${x - 3.4} ${30} H${x + 3.4}" stroke="${LINE}" stroke-width="1.6"/>` : "";
      const ir = o.shape === "sanpaku" ? 1.5 : 2.1;
      return `<path d="M${x - 3.6} 31 Q${x} ${27.6} ${x + 3.6} ${31 + up * s}" stroke="${LINE}" stroke-width="1" fill="#fff"/>` +
        `<path d="M${x - 3.6} 31 Q${x} 33.6 ${x + 3.6} ${31 + up * s}" fill="#fff" stroke="${LINE}" stroke-width=".5"/>` +
        `<circle cx="${x + s * 0.2}" cy="${31 + (o.shape === "sanpaku" ? -0.3 : 0)}" r="${ir}" fill="${o.eyes === "heterochromia" ? (s < 0 ? "#3f6fd0" : "#e6c23a") : ec}"/><circle cx="${x + s * 0.2}" cy="31" r="${ir * 0.45}" fill="#1b1b1f"/>${lid}`;
    };
    const brows = o.expr === "serious" || o.expr === "frown" ? `<path d="M22.5 26 L27.5 27.2 M37.5 26 L32.5 27.2" stroke="${LINE}" stroke-width="1.1"/>`
      : `<path d="M22.5 26.4 Q25 25.2 27.5 26.2 M37.5 26.4 Q35 25.2 32.5 26.2" stroke="${LINE}" stroke-width="1" fill="none"/>`;
    const M = { smile: "M26 37.5 Q30 41 34 37.5", light_smile: "M27 38 Q30 39.6 33 38", expressionless: "M27.5 38.3 H32.5",
      serious: "M27 38.5 H33", smug: "M27 38.5 Q31 39.4 34 36.8", frown: "M26.5 39.5 Q30 36.8 33.5 39.5" };
    const mouth = `<path d="${M[o.expr] || "M28 38.4 Q30 39.2 32 38.4"}" stroke="${LINE}" stroke-width="1.1" fill="none" stroke-linecap="round"/>`;
    const blush = o.expr === "blush" ? `<ellipse cx="22.5" cy="35" rx="3" ry="1.4" fill="#f08a9a" opacity=".7"/><ellipse cx="37.5" cy="35" rx="3" ry="1.4" fill="#f08a9a" opacity=".7"/>` : "";
    const fh = o.facial || [], fcol = base;
    let facial = "";
    if (fh.includes("stubble")) facial += `<path d="M20 34 C21 44 26 46.5 30 46.5 C34 46.5 39 44 40 34 C38 40 34 42 30 42 C26 42 22 40 20 34 Z" fill="${fcol}" opacity=".3"/>`;
    if (fh.includes("beard") || fh.includes("full_beard")) facial += `<path d="M19.5 32 C19.5 ${fh.includes("full_beard") ? 52 : 47} 26 ${fh.includes("full_beard") ? 54 : 49} 30 ${fh.includes("full_beard") ? 54 : 49} C34 ${fh.includes("full_beard") ? 54 : 49} 40.5 ${fh.includes("full_beard") ? 52 : 47} 40.5 32 C38 40 34 41 30 41 C26 41 22 40 19.5 32 Z" fill="${fcol}"/>`;
    if (fh.includes("goatee")) facial += `<path d="M27 40.5 Q30 47 33 40.5 Q30 42 27 40.5 Z" fill="${fcol}"/>`;
    if (fh.includes("mustache")) facial += `<path d="M25.5 37 Q30 34.5 34.5 37 Q30 36 25.5 37 Z" fill="${fcol}" stroke="${fcol}" stroke-width="1"/>`;
    if (fh.includes("sideburns")) facial += `<path d="M18.6 24 h2.4 v11 h-2.4z M39 24 h2.4 v11 h-2.4z" fill="${fcol}"/>`;
    const mk = o.marks || [];
    let marks = "";
    if (mk.includes("freckles")) marks += [[23, 34], [25, 35.2], [22, 36], [37, 34], [35, 35.2], [38, 36]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".55" fill="#a0603a"/>`).join("");
    if (mk.includes("mole_under_eye")) marks += `<circle cx="36.5" cy="34.6" r=".8" fill="#3a2a22"/>`;
    if (mk.includes("scar_on_face")) marks += `<path d="M21.5 32.5 L25.5 37.5 M22 34.5 l1.4-1 M23.4 36.2 l1.4-1" stroke="#b06060" stroke-width=".9"/>`;
    if (mk.includes("scar_across_eye")) marks += `<path d="M35.6 24.5 L37.2 37.5" stroke="#b06060" stroke-width="1"/>`;
    const face = `<path d="M18.6 24 C18.6 38 23 46 30 46 C37 46 41.4 38 41.4 24 C41.4 15 36.5 10 30 10 C23.5 10 18.6 15 18.6 24 Z" fill="${SKIN}"/>` +
      `<ellipse cx="18.2" cy="30" rx="1.6" ry="3" fill="${SKIN}"/><ellipse cx="41.8" cy="30" rx="1.6" ry="3" fill="${SKIN}"/>`;
    const age = o.age === "old" ? `<path d="M24 16 q6 -1.5 12 0 M24.5 18.2 q5.5 -1.2 11 0 M21.5 34 q1.5 3 4 4 M38.5 34 q-1.5 3 -4 4 M22.5 33 l-1.5 -.8 M37.5 33 l1.5 -.8" stroke="#a07a68" stroke-width=".6" fill="none"/>`
      : o.age === "mature" ? `<path d="M22.5 34 q1.5 2.5 3.5 3.5 M37.5 34 q-1.5 2.5 -3.5 3.5" stroke="#b08a78" stroke-width=".5" fill="none"/>` : "";
    const neck = `<rect x="26" y="42" width="8" height="10" fill="${SKIN}"/><path d="M12 60 C12 53 20 50 30 50 C40 50 48 53 48 60 Z" fill="#7a7c86"/>`;
    return `<svg viewBox="${zoom ? "15 16 30 30" : "0 0 60 60"}" class="sil head">${defs ? `<defs>${defs}</defs>` : ""}${back}${neck}${face}${cap}${eye(25, -1)}${eye(35, 1)}${brows}${mouth}${blush}${age}${facial}${marks}${front}</svg>`;
  }
  const swatch = (hex) => `<svg viewBox="0 0 60 60" class="sil"><circle cx="30" cy="30" r="20" fill="${hex}" stroke="rgba(255,255,255,.25)"/></svg>`;
  window.CSShapes = { race, body, figure, head, HAIR, EYES, swatch };
})();
