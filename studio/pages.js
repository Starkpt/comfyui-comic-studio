// Comic Studio: pages (layout, frames with panel images, speech bubbles, export).
// Page coordinates are page pixels at the page's DPI, origin = top-left of the bleed area.
(() => {
  "use strict";
  const CS = window.CS, S = CS.S, $ = CS.$;

  const SIZES = {
    manga_b5: { name: "Manga B5 (182 x 257 mm)", w: 182, h: 257 },
    a4: { name: "A4 (210 x 297 mm)", w: 210, h: 297 },
    us_comic: { name: "US comic (168 x 260 mm)", w: 168, h: 260 },
    square: { name: "Square (210 x 210 mm)", w: 210, h: 210 },
  };
  // rows of frames: h = relative row height, cols = relative column widths
  const TEMPLATES = {
    splash: { name: "1 splash", rows: [{ h: 1, cols: [1] }] },
    tiers2: { name: "2 tiers", rows: [{ h: 1, cols: [1] }, { h: 1, cols: [1] }] },
    tiers3: { name: "3 tiers", rows: [{ h: 1, cols: [1] }, { h: 1, cols: [1] }, { h: 1, cols: [1] }] },
    grid4: { name: "2 x 2 grid", rows: [{ h: 1, cols: [1, 1] }, { h: 1, cols: [1, 1] }] },
    grid6: { name: "2 x 3 grid", rows: [{ h: 1, cols: [1, 1] }, { h: 1, cols: [1, 1] }, { h: 1, cols: [1, 1] }] },
    bigtop: { name: "Big top + 2", rows: [{ h: 1.5, cols: [1] }, { h: 1, cols: [1, 1] }] },
    manga5: { name: "Manga 5", rows: [{ h: 1, cols: [1, 1.4] }, { h: 1.3, cols: [1] }, { h: 1, cols: [1.6, 1] }] },
    manga6: { name: "Manga 6", rows: [{ h: 1, cols: [1.5, 1] }, { h: 1, cols: [1, 1, 1] }, { h: 1.2, cols: [1, 1.5] }] },
  };
  const BUBBLES = ["speech", "thought", "shout", "caption"];
  const FONTS = ["Comic Sans MS", "Segoe UI", "Arial", "Arial Black", "Georgia"];
  const mm = (p, v) => (v * p.dpi) / 25.4;
  const imgCache = {};
  let puid = 1;

  // ---------- model ----------
  function newPage(name) {
    const p = { id: "pg" + Date.now().toString(36), name, size: "manga_b5", dpi: 300, bleed: 3, margin: 10, gutter: 4,
      border: 0.6, dir: "ltr", template: "manga5", frames: [], bubbles: [] };
    applyTemplate(p, p.template);
    return p;
  }
  const dims = (p) => { const z = SIZES[p.size] || SIZES.a4; return [mm(p, z.w + 2 * p.bleed), mm(p, z.h + 2 * p.bleed)]; };
  const trim = (p) => { const z = SIZES[p.size] || SIZES.a4, b = mm(p, p.bleed); return { x: b, y: b, w: mm(p, z.w), h: mm(p, z.h) }; };
  function live(p) { const t = trim(p), m = mm(p, p.margin); return { x: t.x + m, y: t.y + m, w: t.w - 2 * m, h: t.h - 2 * m }; }

  function applyTemplate(p, tid) {
    const T = TEMPLATES[tid] || TEMPLATES.splash, L = live(p), g = mm(p, p.gutter);
    const old = p.frames.map((f) => f.panelId);
    const tot = T.rows.reduce((a, r) => a + r.h, 0), avail = L.h - g * (T.rows.length - 1);
    const frames = []; let y = L.y;
    for (const r of T.rows) {
      const rh = (avail * r.h) / tot, ct = r.cols.reduce((a, c) => a + c, 0), aw = L.w - g * (r.cols.length - 1);
      let x = L.x;
      const row = r.cols.map((c) => { const w = (aw * c) / ct, f = { x, y, w, h: rh }; x += w + g; return f; });
      if (p.dir === "rtl") row.forEach((f) => (f.x = L.x + L.w - (f.x - L.x) - f.w));
      frames.push(...row); y += rh + g;
    }
    p.template = tid;
    p.frames = readingOrder(p, frames).map((f, i) => ({ id: puid++, ...f, panelId: old[i] || null, zoom: 1, ox: 0, oy: 0 }));
  }
  function readingOrder(p, frames) {
    return frames.slice().sort((a, b) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : p.dir === "rtl" ? b.x - a.x : a.x - b.x));
  }
  function splitFrame(p, f, vertical) {
    const g = mm(p, p.gutter), i = p.frames.indexOf(f);
    let a, b;
    if (vertical) { const w = (f.w - g) / 2; a = { ...f, w }; b = { ...f, id: puid++, x: f.x + w + g, w, panelId: null }; }
    else { const h = (f.h - g) / 2; a = { ...f, h }; b = { ...f, id: puid++, y: f.y + h + g, h, panelId: null }; }
    p.frames.splice(i, 1, a, b); p.frames = readingOrder(p, p.frames); p.template = "custom";
  }

  // final image of a project panel: its newest visible "panel" layer, else the newest one
  function colorImageUrl(panelId) {
    const pn = S.project.panels.find((x) => x.id === panelId); if (!pn) return null;
    const ps = (pn.layers || []).filter((l) => l.type === "panel" && l.imgUrl);
    const vis = ps.filter((l) => l.visible);
    return (vis[vis.length - 1] || ps[ps.length - 1] || {}).imgUrl || null;
  }
  const bwKey = (p) => JSON.stringify({ ...CS.BW_DEF, ...(p.bw || {}), on: undefined });
  function pageBw(p, panelId) {                // the page's B&W version of this panel, if it is up to date
    const e = p && p.bw && p.bw.on && (p.bwImgs || {})[panelId];
    return e && e.src === colorImageUrl(panelId) && e.key === bwKey(p) ? e.url : null;
  }
  function panelImageUrl(panelId, p) {
    return (p && pageBw(p, panelId)) || colorImageUrl(panelId);
  }
  async function updatePageBw(p) {
    const ids = [...new Set(p.frames.map((f) => f.panelId).filter(Boolean))];
    p.bwImgs = p.bwImgs || {};
    let n = 0;
    for (const id of ids) {
      const src = colorImageUrl(id); if (!src || pageBw(p, id)) continue;
      const u = new URL(src, location.origin);
      CS.status(`B&W page: panel ${++n}...`);
      try {
        const im = await CS.runRecipe("screentone_panel", { subfolder: u.searchParams.get("subfolder").replace(/\\/g, "/"),
          filename: u.searchParams.get("filename"), bw: { ...CS.BW_DEF, ...(p.bw || {}) } }, (m) => CS.status(`B&W page, panel ${n}: ${m}`));
        p.bwImgs[id] = { src, url: im.url, key: bwKey(p) };
      } catch (err) { CS.status("B&W page failed: " + err.message); return; }
      CS.draw();
    }
    CS.save(); renderProps(); CS.draw();
    CS.status(n ? `B&W page: ${n} panel(s) converted.` : "B&W page: everything is up to date.");
  }
  function getImg(url, cb) {
    if (!url) return null;
    if (imgCache[url]) return imgCache[url].complete ? imgCache[url] : null;
    const im = new Image(); im.onload = () => cb && cb(); im.src = url; imgCache[url] = im; return null;
  }

  // ---------- drawing (shared by screen and export; k = output px per page px, o = offset) ----------
  // Credit mark: small, low-opacity "Made with Comic Studio" at the bottom right, inside the trim (bleed gets cut off)
  // and in the margin, so it sits below the panels. On by default; the page's "Credit mark" switch turns it off.
  const CREDIT = "Made with Comic Studio";
  function drawCredit(g, p, k, ox, oy) {
    const [W, H] = dims(p), b = mm(p, p.bleed), pad = mm(p, Math.min(3, Math.max(1, (p.margin || 0) / 2)));
    const size = Math.max(6, mm(p, 2)) * k;                       // ~2 mm tall text (about 6 pt)
    g.save();
    g.font = `${size}px "Segoe UI", Arial, sans-serif`; g.textAlign = "right"; g.textBaseline = "alphabetic";
    g.globalAlpha = 0.5; g.lineJoin = "round";
    const x = ox + (W - b - pad) * k, y = oy + (H - b - pad) * k;
    g.lineWidth = size / 4; g.strokeStyle = "#fff"; g.strokeText(CREDIT, x, y);   // light halo: readable on art too
    g.fillStyle = "#222"; g.fillText(CREDIT, x, y);
    g.restore();
  }
  function drawPage(g, p, k, ox, oy, screen) {
    const [W, H] = dims(p), T = trim(p);
    g.fillStyle = "#fff"; g.fillRect(ox, oy, W * k, H * k);
    for (const [i, f] of p.frames.entries()) drawFrame(g, p, f, k, ox, oy, screen, i + 1);
    for (const b of p.bubbles) drawBubble(g, p, b, k, ox, oy);
    if (p.credit !== false) drawCredit(g, p, k, ox, oy);
    if (screen) {
      g.save(); g.lineWidth = 1;
      g.strokeStyle = "rgba(255,0,0,.55)"; g.setLineDash([6, 4]); g.strokeRect(ox + T.x * k, oy + T.y * k, T.w * k, T.h * k);
      const L = live(p); g.strokeStyle = "rgba(0,140,255,.45)"; g.strokeRect(ox + L.x * k, oy + L.y * k, L.w * k, L.h * k);
      g.restore();
    }
  }
  function drawFrame(g, p, f, k, ox, oy, screen, n) {
    const x = ox + f.x * k, y = oy + f.y * k, w = f.w * k, h = f.h * k;
    const url = f.panelId && panelImageUrl(f.panelId, p), im = url && getImg(url, CS.draw);
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    if (im) {
      const s = Math.max(w / im.width, h / im.height) * (f.zoom || 1), iw = im.width * s, ih = im.height * s;
      g.drawImage(im, x + (w - iw) / 2 + (f.ox || 0) * w, y + (h - ih) / 2 + (f.oy || 0) * h, iw, ih);
    } else {
      g.fillStyle = "#e9e9ee"; g.fillRect(x, y, w, h);
      g.fillStyle = "#888"; g.font = `${Math.max(10, 14 * k * 3)}px Segoe UI`; g.textAlign = "center";
      const pn = f.panelId && S.project.panels.find((q) => q.id === f.panelId);
      g.fillText(pn ? `${pn.name}: no final image yet (Make Panel)` : "empty frame: assign a panel", x + w / 2, y + h / 2);
    }
    g.restore();
    g.lineWidth = Math.max(1, mm(p, p.border) * k); g.strokeStyle = "#000"; g.strokeRect(x, y, w, h);
    if (screen) {
      g.fillStyle = "rgba(0,0,0,.6)"; g.fillRect(x + 4, y + 4, 22, 16);
      g.fillStyle = "#fff"; g.font = "11px Segoe UI"; g.textAlign = "center"; g.fillText(String(n), x + 15, y + 16);
      if (S.psel && S.psel.kind === "frame" && S.psel.id === f.id) {
        g.strokeStyle = "#4a9eff"; g.lineWidth = 2; g.setLineDash([6, 4]); g.strokeRect(x + 2, y + 2, w - 4, h - 4); g.setLineDash([]);
      }
    }
  }

  function wrapLines(g, text, maxW) {
    const out = [];
    for (const para of String(text || "").split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/)) {
        const t = line ? line + " " + word : word;
        if (g.measureText(t).width > maxW && line) { out.push(line); line = word; } else line = t;
      }
      out.push(line);
    }
    return out;
  }
  function bubblePath(g, b, k, ox, oy) {
    const cx = ox + (b.x + b.w / 2) * k, cy = oy + (b.y + b.h / 2) * k, rx = (b.w / 2) * k, ry = (b.h / 2) * k;
    g.beginPath();
    if (b.type === "caption") { g.rect(ox + b.x * k, oy + b.y * k, b.w * k, b.h * k); return; }
    if (b.type === "shout") {
      const n = 22;
      for (let i = 0; i <= n * 2; i++) {
        const a = (i / (n * 2)) * Math.PI * 2, r = i % 2 ? 1.0 : 0.78;
        const px = cx + Math.cos(a) * rx * r * 1.08, py = cy + Math.sin(a) * ry * r * 1.12;
        i ? g.lineTo(px, py) : g.moveTo(px, py);
      }
      g.closePath(); return;
    }
    if (b.type === "thought") {
      const n = 13;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, px = cx + Math.cos(a) * rx * 0.86, py = cy + Math.sin(a) * ry * 0.82;
        g.moveTo(px + rx * 0.3, py); g.ellipse(px, py, rx * 0.3, ry * 0.36, 0, 0, Math.PI * 2);
      }
      g.moveTo(cx + rx * 0.86, cy); g.ellipse(cx, cy, rx * 0.86, ry * 0.82, 0, 0, Math.PI * 2);
      return;
    }
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  }
  function tailPath(g, b, k, ox, oy) {
    if (b.type === "caption" || !b.tail) return false;
    const cx = ox + (b.x + b.w / 2) * k, cy = oy + (b.y + b.h / 2) * k, tx = ox + b.tail.x * k, ty = oy + b.tail.y * k;
    if (b.type === "thought") {                                   // trail of shrinking circles
      for (let i = 1; i <= 3; i++) {
        const t = 0.45 + i * 0.17, r = (b.h * k) * (0.11 - i * 0.025);
        g.moveTo(cx + (tx - cx) * t + r, cy + (ty - cy) * t); g.ellipse(cx + (tx - cx) * t, cy + (ty - cy) * t, r, r, 0, 0, Math.PI * 2);
      }
      return true;
    }
    const a = Math.atan2(ty - cy, tx - cx), wdt = Math.min(b.w, b.h) * k * 0.13;
    g.moveTo(cx + Math.cos(a + Math.PI / 2) * wdt, cy + Math.sin(a + Math.PI / 2) * wdt);
    g.lineTo(tx, ty);
    g.lineTo(cx + Math.cos(a - Math.PI / 2) * wdt, cy + Math.sin(a - Math.PI / 2) * wdt);
    g.closePath();
    return true;
  }
  function drawBubble(g, p, b, k, ox, oy) {
    const sw = Math.max(0.5, mm(p, b.line == null ? 0.35 : b.line) * k);
    g.save();
    g.lineJoin = "round"; g.strokeStyle = "#000"; g.fillStyle = b.type === "caption" ? "#fff9d6" : "#fff";
    g.lineWidth = sw * 2;                                              // outline of the merged shape: stroke all, then fill all
    if (b.line !== 0) {
      bubblePath(g, b, k, ox, oy); g.stroke();
      g.beginPath(); if (tailPath(g, b, k, ox, oy)) g.stroke();
    }
    bubblePath(g, b, k, ox, oy); g.fill();
    g.beginPath(); if (tailPath(g, b, k, ox, oy)) g.fill();
    const fs = ((b.size || 9) * p.dpi / 72) * k;                       // points -> page px -> output px
    g.font = `${b.type === "shout" ? "bold " : ""}${fs}px "${b.font || (b.type === "caption" ? "Segoe UI" : "Comic Sans MS")}"`;
    g.fillStyle = "#000"; g.textAlign = "center"; g.textBaseline = "middle";
    const inner = b.w * k * (b.type === "caption" ? 0.88 : 0.72);
    const lines = wrapLines(g, b.text, inner), lh = fs * 1.18;
    const cx = ox + (b.x + b.w / 2) * k, cy = oy + (b.y + b.h / 2) * k;
    lines.forEach((t, i) => g.fillText(t, cx, cy + (i - (lines.length - 1) / 2) * lh));
    g.restore();
    if (k !== 1 && S.psel && S.psel.kind === "bubble" && S.psel.id === b.id && g === CS.ctx) {
      g.strokeStyle = "#4a9eff"; g.setLineDash([5, 4]); g.lineWidth = 1.5;
      g.strokeRect(ox + b.x * k - 3, oy + b.y * k - 3, b.w * k + 6, b.h * k + 6); g.setLineDash([]);
      if (b.tail && b.type !== "caption") { g.fillStyle = "#4a9eff"; g.beginPath(); g.arc(ox + b.tail.x * k, oy + b.tail.y * k, 6, 0, 7); g.fill(); }
    }
  }

  // ---------- page mode hooks (called by studio.js) ----------
  const page = () => S.project && (S.project.pages || []).find((p) => p.id === S.pageId);
  function size() { const p = page(); return p ? dims(p) : [1000, 1400]; }
  function draw(g, cv) {
    const r = cv.getBoundingClientRect(); g.clearRect(0, 0, r.width, r.height);
    const p = page(); if (!p) return;
    drawPage(g, p, S.view.z, S.view.x, S.view.y, true);
  }
  function hitBubble(p, x, y) {
    for (let i = p.bubbles.length - 1; i >= 0; i--) {
      const b = p.bubbles[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
    }
    return null;
  }
  const hitFrame = (p, x, y) => p.frames.find((f) => x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h);
  function mousedown(e, x, y) {
    const p = page(); if (!p) return;
    if (S.tool === "bubble") {
      const w = mm(p, 42), h = mm(p, 24);
      const b = { id: puid++, type: "speech", x: x - w / 2, y: y - h / 2, w, h, text: "Text", size: 9, font: "",
        tail: { x: x - w * 0.15, y: y + h * 1.1 } };
      p.bubbles.push(b); S.psel = { kind: "bubble", id: b.id }; CS.setTool("move");
      CS.renderLayers(); CS.renderProps(); CS.draw(); CS.save(); return;
    }
    const sel = S.psel && S.psel.kind === "bubble" && p.bubbles.find((b) => b.id === S.psel.id);
    const tol = 10 / S.view.z;
    if (sel && sel.tail && Math.hypot(x - sel.tail.x, y - sel.tail.y) < tol) { S.drag = { page: true, tail: sel }; return; }
    const b = hitBubble(p, x, y);
    if (b) { S.psel = { kind: "bubble", id: b.id }; S.drag = { page: true, bubble: b, dx: x - b.x, dy: y - b.y, tdx: b.tail ? b.tail.x - b.x : 0, tdy: b.tail ? b.tail.y - b.y : 0 }; }
    else {
      const f = hitFrame(p, x, y);
      S.psel = f ? { kind: "frame", id: f.id } : null;
      if (f) S.drag = { page: true, frame: f, sx: x, sy: y, ox: f.ox || 0, oy: f.oy || 0 };
    }
    CS.renderLayers(); CS.renderProps(); CS.draw();
  }
  function mousemove(e, m) {
    const d = S.drag; if (!d || !d.page) return;
    const [x, y] = m;
    if (d.tail) { d.tail.tail = { x, y }; }
    else if (d.bubble) { const b = d.bubble; b.x = x - d.dx; b.y = y - d.dy; if (b.tail) b.tail = { x: b.x + d.tdx, y: b.y + d.tdy }; }
    else if (d.frame) { d.frame.ox = d.ox + (x - d.sx) / d.frame.w; d.frame.oy = d.oy + (y - d.sy) / d.frame.h; }
  }
  function mouseup() { CS.renderProps(); CS.save(); }

  function deleteSel() {
    const p = page(); if (!p || !S.psel) return;
    if (S.psel.kind === "bubble") p.bubbles = p.bubbles.filter((b) => b.id !== S.psel.id);
    if (S.psel.kind === "frame") p.frames = p.frames.filter((f) => f.id !== S.psel.id);
    S.psel = null; CS.renderLayers(); CS.renderProps(); CS.draw(); CS.save();
  }

  function renderLayers() {
    const p = page(); if (!p) { $("layers").innerHTML = ""; return; }
    const isSel = (k, id) => S.psel && S.psel.kind === k && S.psel.id === id;
    $("layers").innerHTML =
      p.bubbles.slice().reverse().map((b) => `<div class="layer ${isSel("bubble", b.id) ? "sel" : ""}" data-k="bubble" data-id="${b.id}">
        ${CS.layerIcon("bubble")}<span class="thumb" style="background:#fff;border-radius:50%"></span><span class="name">${b.type}: ${String(b.text).slice(0, 26)}</span></div>`).join("") +
      p.frames.map((f, i) => {
        const pn = f.panelId && S.project.panels.find((q) => q.id === f.panelId), url = f.panelId && panelImageUrl(f.panelId);
        return `<div class="layer ${isSel("frame", f.id) ? "sel" : ""}" data-k="frame" data-id="${f.id}">
          ${CS.layerIcon("frame")}<span class="thumb" style="background:${url ? `#333 url('${url}') center/cover` : "#666"}"></span>
          <span class="name">Frame ${i + 1}: ${pn ? pn.name : "(empty)"}</span></div>`;
      }).join("");
    $("layers").querySelectorAll(".layer").forEach((el) => el.onclick = () => {
      S.psel = { kind: el.dataset.k, id: +el.dataset.id }; renderLayers(); CS.renderProps(); CS.draw();
    });
  }

  function renderProps() {
    const p = page(); if (!p) { $("props").innerHTML = `<p class="note">No page.</p>`; return; }
    const upd = (f) => (e) => { f(e.target); renderLayers(); renderProps(); CS.draw(); CS.save(); };
    const sel = S.psel;
    if (sel && sel.kind === "frame") {
      const f = p.frames.find((x) => x.id === sel.id); if (!f) { S.psel = null; return renderProps(); }
      $("props").innerHTML = `
        <div class="row"><span>Panel</span><select id="fPanel"><option value="">(empty)</option>
          ${S.project.panels.map((q) => `<option value="${q.id}" ${q.id === f.panelId ? "selected" : ""}>${q.name}${panelImageUrl(q.id) ? "" : " (no final image)"}</option>`).join("")}</select></div>
        <div class="row"><span>Zoom</span><input type="range" id="fZoom" min="1" max="3" step="0.02" value="${f.zoom || 1}"></div>
        <div class="btns"><button id="fReset">Reset framing</button><button id="fSplitV">Split |</button><button id="fSplitH">Split &#x2015;</button>
          <button class="danger" id="fDel">Delete frame</button></div>
        <p class="note">Drag inside the frame to move the image; zoom with the slider. The frame shows the panel's newest
          final image (Make Panel / fixes).</p>`;
      $("fPanel").onchange = upd((t) => (f.panelId = t.value || null));
      $("fZoom").oninput = (e) => { f.zoom = +e.target.value; CS.draw(); }; $("fZoom").onchange = () => CS.save();
      $("fReset").onclick = upd(() => { f.zoom = 1; f.ox = 0; f.oy = 0; });
      $("fSplitV").onclick = upd(() => splitFrame(p, f, true));
      $("fSplitH").onclick = upd(() => splitFrame(p, f, false));
      $("fDel").onclick = () => deleteSel();
      return;
    }
    if (sel && sel.kind === "bubble") {
      const b = p.bubbles.find((x) => x.id === sel.id); if (!b) { S.psel = null; return renderProps(); }
      $("props").innerHTML = `
        <div class="row"><span>Type</span><select id="bType">${BUBBLES.map((t) => `<option ${t === b.type ? "selected" : ""}>${t}</option>`).join("")}</select></div>
        <div class="row"><span>Text</span><textarea id="bText" rows="4" style="width:100%">${String(b.text).replace(/</g, "&lt;")}</textarea></div>
        <div class="row"><span>Font</span><select id="bFont"><option value="">(default)</option>${FONTS.map((f) => `<option ${f === b.font ? "selected" : ""}>${f}</option>`).join("")}</select></div>
        <div class="row"><span>Size (pt)</span><input class="num" inputmode="decimal" id="bSize" min="4" max="48" value="${b.size || 9}"></div>
        <div class="row"><span>Line (mm)</span><input class="num" inputmode="decimal" id="bLine" min="0" max="3" step="0.05" value="${b.line == null ? 0.35 : b.line}"></div>
        <div class="row"><span>Width, height</span><span><input class="num" inputmode="decimal" id="bW" value="${Math.round(b.w / p.dpi * 25.4)}">
          <input class="num" inputmode="decimal" id="bH" value="${Math.round(b.h / p.dpi * 25.4)}"> mm</span></div>
        <div class="btns"><button id="bFront">To front</button><button class="danger" id="bDel">Delete</button></div>
        <p class="note">Drag the bubble to move it; drag the blue dot to aim the tail at the speaker.</p>`;
      $("bType").onchange = upd((t) => { b.type = t.value; if (!b.tail && b.type !== "caption") b.tail = { x: b.x, y: b.y + b.h * 1.4 }; });
      $("bText").oninput = (e) => { b.text = e.target.value; CS.draw(); renderLayers(); }; $("bText").onchange = () => CS.save();
      $("bFont").onchange = upd((t) => (b.font = t.value));
      $("bSize").onchange = upd((t) => (b.size = Math.max(4, +t.value || 9)));
      $("bLine").onchange = upd((t) => (b.line = Math.max(0, +t.value)));
      $("bW").onchange = upd((t) => (b.w = mm(p, Math.max(5, +t.value))));
      $("bH").onchange = upd((t) => (b.h = mm(p, Math.max(5, +t.value))));
      $("bFront").onclick = upd(() => { p.bubbles = p.bubbles.filter((x) => x !== b).concat([b]); });
      $("bDel").onclick = () => deleteSel();
      return;
    }
    const [W, H] = dims(p);
    $("props").innerHTML = `
      <div class="row"><span>Size</span><select id="pgSize">${Object.entries(SIZES).map(([k, z]) => `<option value="${k}" ${k === p.size ? "selected" : ""}>${z.name}</option>`).join("")}</select></div>
      <div class="row"><span>DPI</span><input class="num" inputmode="decimal" id="pgDpi" value="${p.dpi}"></div>
      <div class="row"><span>Bleed, margin</span><span><input class="num" inputmode="decimal" id="pgBleed" value="${p.bleed}"> <input class="num" inputmode="decimal" id="pgMargin" value="${p.margin}"> mm</span></div>
      <div class="row"><span>Gutter, border</span><span><input class="num" inputmode="decimal" id="pgGutter" step="0.5" value="${p.gutter}"> <input class="num" inputmode="decimal" id="pgBorder" step="0.1" value="${p.border}"> mm</span></div>
      <div class="row"><span>Reading</span><select id="pgDir"><option value="ltr" ${p.dir === "ltr" ? "selected" : ""}>left to right</option>
        <option value="rtl" ${p.dir === "rtl" ? "selected" : ""}>right to left (manga)</option></select></div>
      <div class="row"><span>Layout</span><select id="pgTpl">${Object.entries(TEMPLATES).map(([k, t]) => `<option value="${k}" ${k === p.template ? "selected" : ""}>${t.name}</option>`).join("")}
        ${p.template === "custom" ? `<option value="custom" selected>(custom)</option>` : ""}</select></div>
      <div class="kv">${Math.round(W)} x ${Math.round(H)} px incl. bleed &middot; ${p.frames.length} frames, ${p.bubbles.length} bubbles</div>
      <div class="btns"><button id="pgAuto">Fill frames with panels in order</button></div>
      <label class="chk" title="A small &quot;${CREDIT}&quot; at the bottom right of the page (shown here and in the export)"><input type="checkbox" id="pgCredit" ${p.credit !== false ? "checked" : ""}> Credit mark (&quot;${CREDIT}&quot;)</label>
      <h3 style="margin-top:12px">Black &amp; white page</h3>
      <label class="chk"><input type="checkbox" id="pgBw" ${p.bw && p.bw.on ? "checked" : ""}> Every panel on this page in black &amp; white (manga)</label>
      ${p.bw && p.bw.on ? CS.bwFields(p.bw, "pg") + `<div class="btns"><button class="primary" id="pgBwGo">Make / update B&amp;W</button></div>
        <div class="kv">${(() => { const ids = [...new Set(p.frames.map((f) => f.panelId).filter((id) => id && colorImageUrl(id)))];
          const stale = ids.filter((id) => !pageBw(p, id)).length; return stale ? `<b>${stale}</b> of ${ids.length} panel(s) need an update` : `${ids.length} panel(s) up to date`; })()}</div>
        <p class="note">Same settings for every panel. Your panels stay in color; the page keeps its own B&amp;W versions
          and redoes a panel when it changes. Export updates what is missing.</p>` : ""}
      <p class="note">Red dashes = trim (page edge), blue = safe area. Changing the layout keeps panel assignments in
        reading order. Bubble tool (&#x1F4AC;, T) adds speech bubbles.</p>`;
    const relayout = (f) => upd((t) => { f(t); applyTemplate(p, p.template === "custom" ? "splash" : p.template); });
    $("pgSize").onchange = relayout((t) => (p.size = t.value));
    $("pgDpi").onchange = upd((t) => { const k = Math.max(72, +t.value || 300) / p.dpi; p.dpi = Math.max(72, +t.value || 300);
      p.frames.forEach((f) => { f.x *= k; f.y *= k; f.w *= k; f.h *= k; });
      p.bubbles.forEach((b) => { b.x *= k; b.y *= k; b.w *= k; b.h *= k; if (b.tail) b.tail = { x: b.tail.x * k, y: b.tail.y * k }; }); });
    $("pgBleed").onchange = relayout((t) => (p.bleed = Math.max(0, +t.value)));
    $("pgMargin").onchange = relayout((t) => (p.margin = Math.max(0, +t.value)));
    $("pgGutter").onchange = relayout((t) => (p.gutter = Math.max(0, +t.value)));
    $("pgBorder").onchange = upd((t) => (p.border = Math.max(0, +t.value)));
    $("pgDir").onchange = relayout((t) => (p.dir = t.value));
    $("pgTpl").onchange = upd((t) => { if (t.value !== "custom") applyTemplate(p, t.value); });
    $("pgBw").onchange = (e) => { p.bw = { ...CS.BW_DEF, ...(p.bw || {}), on: e.target.checked }; CS.save(); renderProps(); CS.draw(); };
    if ($("pgBwGo")) $("pgBwGo").onclick = () => updatePageBw(p);
    if (p.bw && p.bw.on) CS.wireBwFields("pg", () => p.bw, () => { CS.save(); renderProps(); CS.draw(); });
    $("pgCredit").onchange = upd((t) => (p.credit = t.checked));
    $("pgAuto").onclick = upd(() => p.frames.forEach((f, i) => (f.panelId = (S.project.panels[i] || {}).id || f.panelId)));
  }

  // ---------- export ----------
  async function exportPage() {
    const p = page(); if (!p) return;
    if (p.bw && p.bw.on && p.frames.some((f) => f.panelId && colorImageUrl(f.panelId) && !pageBw(p, f.panelId))) await updatePageBw(p);
    const urls = p.frames.map((f) => f.panelId && panelImageUrl(f.panelId, p)).filter(Boolean);
    CS.status("Export: loading images...");
    await Promise.all(urls.map((u) => new Promise((res) => { const im = getImg(u, res); if (im) res(); else imgCache[u].onload = res; imgCache[u].onerror = res; })));
    const [W, H] = dims(p), c = document.createElement("canvas");
    c.width = Math.round(W); c.height = Math.round(H);
    drawPage(c.getContext("2d"), p, 1, 0, 0, false);
    const png = c.toDataURL("image/png");
    const a = document.createElement("a"); a.href = png; a.download = `${S.project.id}_${p.name.replace(/\W+/g, "_")}.png`; a.click();
    const r = await fetch("/comic/api/page_export", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project: S.project.id, page: p.name, png }) }).then((x) => x.json()).catch(() => null);
    CS.status(r && r.ok ? `Exported ${c.width} x ${c.height} px: downloaded, and saved to ${r.file}` : "Exported (download only; saving on the server failed)");
  }

  // ---------- page list / mode ----------
  function renderPageBar() { CS.renderPanelList(); CS.renderFinish(); }
  const refresh = () => { renderPageBar(); CS.fit(); CS.renderLayers(); CS.renderProps(); CS.draw(); };
  const pageById = (id) => (S.project.pages || []).find((p) => p.id === id) || page();
  function selectPage(id) { S.pageId = id; S.psel = null; refresh(); }
  function addPage() {
    ensurePage(); const p = newPage(`Page ${S.project.pages.length + 1}`);
    S.project.pages.splice(S.project.pages.indexOf(page()) + 1, 0, p); S.pageId = p.id; S.psel = null; refresh(); CS.save();
  }
  function renamePage(id) {
    const p = pageById(id); if (!p) return; const n = prompt("Page name:", p.name); if (!n) return;
    p.name = n; renderPageBar(); CS.save();
  }
  function dupPage(id) {                     // deep copy; frames and bubbles get fresh ids
    const src = pageById(id); if (!src) return; bumpIds();
    const p = JSON.parse(JSON.stringify(src)); p.id = "pg" + Date.now().toString(36); p.name = src.name + " copy";
    for (const o of [...p.frames, ...p.bubbles]) o.id = puid++;
    S.project.pages.splice(S.project.pages.indexOf(src) + 1, 0, p); S.pageId = p.id; S.psel = null; refresh(); CS.save();
  }
  function deletePage(id) {
    const ps = S.project.pages || []; if (ps.length < 2) return CS.status("A project keeps at least one page.");
    const p = pageById(id); if (!confirm(`Delete "${p.name}"? (Exported PNGs stay.)`)) return;
    const i = ps.indexOf(p); S.project.pages = ps.filter((x) => x !== p);
    if (S.pageId === p.id) S.pageId = S.project.pages[Math.max(0, i - 1)].id;
    refresh(); CS.save();
  }
  function thumbUrl(p) {                     // small drawing of the page for the list
    const [W, H] = dims(p), k = Math.min(170 / W, 124 / H), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
    try { drawPage(c.getContext("2d"), p, k, 0, 0, false); return c.toDataURL(); } catch (e) { return ""; }
  }
  function renderList() {
    const el = $("plItems"), pages = S.project.pages || [];
    el.innerHTML = pages.map((p, i) => `
      <div class="pl-item ${p.id === S.pageId ? "cur" : ""}" data-id="${p.id}" title="${CS.esc(p.name)}">
        <div class="pl-thumb" style="background-image:url('${thumbUrl(p)}')"><span class="pl-num">${i + 1}</span></div>
        <div class="pl-row"><span class="pl-name">${CS.esc(p.name)}</span>
          <button data-a="ren" title="Rename">&#x270E;</button><button data-a="dup" title="Duplicate">&#x29C9;</button>
          <button data-a="del" class="del" title="Delete">&#x2715;</button></div>
      </div>`).join("");
    el.querySelectorAll(".pl-item").forEach((it) => it.onclick = (e) => {
      const a = (e.target.closest("button[data-a]") || {}).dataset, id = it.dataset.id;
      if (a && a.a === "ren") return renamePage(id);
      if (a && a.a === "dup") return dupPage(id);
      if (a && a.a === "del") return deletePage(id);
      if (id !== S.pageId) selectPage(id);
    });
    CS.enableReorder(el, (f, t) => { CS.moveItem(S.project.pages, f, t); renderPageBar(); CS.save(); });
  }
  function bumpIds() {                       // new frame/bubble ids must stay above the saved ones
    for (const pg of S.project.pages || []) for (const o of [...pg.frames, ...pg.bubbles]) puid = Math.max(puid, (o.id || 0) + 1);
  }
  function ensurePage() {
    S.project.pages = S.project.pages || [];
    bumpIds();
    if (!S.project.pages.length) S.project.pages.push(newPage("Page 1"));
    if (!S.project.pages.find((p) => p.id === S.pageId)) S.pageId = S.project.pages[0].id;
  }
  function setMode(m) {
    CS.storePanel();
    S.mode = m; document.body.classList.toggle("page-mode", m === "page");
    $("modePanel").classList.toggle("active", m === "panel"); $("modePage").classList.toggle("active", m === "page");
    if (!S.project) { CS.renderPanelList(); CS.renderLayers(); CS.renderProps(); return; }   // empty workspace
    if (m === "page") { ensurePage(); renderPageBar(); S.psel = null; CS.setTool("move"); } else CS.setTool(S.tool === "bubble" ? "move" : S.tool);
    CS.renderPanelList();
    CS.resize(); CS.fit(); CS.renderLayers(); CS.renderProps(); CS.draw();
  }
  function wire() {
    $("modePanel").onclick = () => setMode("panel");
    $("modePage").onclick = () => setMode("page");
    $("pageExport").onclick = exportPage;
  }

  function drawThumb(g, k) { const p = page(); if (p) drawPage(g, p, k, 0, 0, false); }   // minimap

  window.CSPages = { draw, drawThumb, size, mousedown, mousemove, mouseup, deleteSel, renderLayers, renderProps, setMode, renderPageBar, ensurePage, renderList, addPage, renamePage, dupPage, deletePage };
  wire();
})();
