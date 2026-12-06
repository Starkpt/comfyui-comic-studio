// Comic Studio, M1: shell + scene scale. Coordinates are in plate pixels; the view maps them to the screen.
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const LS = {                                   // remembered UI state (never required: private windows may block it)
    get: (k, d) => { try { const v = localStorage.getItem("comicStudio." + k); return v === null ? d : v; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem("comicStudio." + k, v); } catch (e) { /* ignore */ } },
  };
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // right-side sections: collapsible (state remembered), content wrapped so each section scrolls on its own
  document.querySelectorAll("#panels section").forEach((sec) => {
    const h = sec.querySelector("h3"), body = document.createElement("div"), key = "fold." + h.firstChild.textContent.trim();
    body.className = "sbody";
    while (h.nextSibling) body.appendChild(h.nextSibling);
    sec.appendChild(body);
    if (LS.get(key) === "1") sec.classList.add("collapsed");
    h.title = "Click to collapse / expand";
    h.onclick = (e) => { if (e.target.closest("button")) return; LS.set(key, sec.classList.toggle("collapsed") ? "1" : "0"); layoutSide(); };
  });
  // headings inside Properties (Fix an area, Floor, Focal points, Pair...): each folds what follows it, remembered by name
  function foldSubs() {
    const box = $("props");
    for (const h of [...box.querySelectorAll(":scope > h3, :scope > .kvwrap > h3")]) {
      if (h.parentElement.classList.contains("sub")) continue;
      const sub = document.createElement("div"), body = document.createElement("div"), key = "fold.sub." + h.textContent.replace(/\(.*\)/, "").trim();
      sub.className = "sub"; body.className = "subbody";
      h.parentNode.insertBefore(sub, h);
      while (h.nextSibling && h.nextSibling.tagName !== "H3") body.appendChild(h.nextSibling);
      sub.appendChild(h); sub.appendChild(body);
      if (LS.get(key) === "1") sub.classList.add("folded");
      h.title = "Click to collapse / expand";
      h.onclick = () => LS.set(key, sub.classList.toggle("folded") ? "1" : "0");
    }
  }
  new MutationObserver(foldSubs).observe($("props"), { childList: true });
  { // character palette (shown with the Place tool): docked left sidebar, or a floating box dragged by its header
    const pal = $("charPal"), h = pal.querySelector("h3");
    if (LS.get("fold.palette") === "1") pal.classList.add("collapsed");
    $("palDock").onclick = (e) => { e.stopPropagation(); LS.set("palette.dock", palDocked() ? "0" : "1"); palApply(); };
    $("palClose").onclick = (e) => { e.stopPropagation(); S.palHidden = true; palApply(); };
    h.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      if (palDocked()) return;
      e.preventDefault();
      const st = $("stage").getBoundingClientRect(), r = pal.getBoundingClientRect();
      const ox = e.clientX - r.left, oy = e.clientY - r.top, x0 = e.clientX, y0 = e.clientY;
      let moved = false;
      const move = (ev) => {
        if (!moved && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 4) return;
        moved = true; document.body.classList.add("dragging");
        palPos(ev.clientX - st.left - ox, ev.clientY - st.top - oy);
      };
      const up = () => {
        window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up);
        document.body.classList.remove("dragging");
        if (moved) LS.set("palette.pos", parseInt(pal.style.left) + "," + parseInt(pal.style.top));
        else LS.set("fold.palette", pal.classList.toggle("collapsed") ? "1" : "0");   // a click folds it
      };
      window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
    });
    window.addEventListener("resize", () => { if (!palDocked() && pal.classList.contains("show")) palPos(parseInt(pal.style.left) || 10, parseInt(pal.style.top) || 10); });
  }
  function palDocked() { return LS.get("palette.dock", "1") === "1"; }
  function palPos(x, y) {                          // keep the floating box (at least its header) inside the stage
    const pal = $("charPal"), st = $("stage");
    pal.style.left = Math.round(Math.max(0, Math.min(st.clientWidth - pal.offsetWidth, x))) + "px";
    pal.style.top = Math.round(Math.max(0, Math.min(st.clientHeight - 32, y))) + "px";
  }
  function palApply() {
    const pal = $("charPal"), docked = palDocked();
    const want = (S.tool === "place" || S.tool === "crowd") && S.mode !== "page" && !S.palHidden;
    const host = docked ? $("placeSide") : $("stage");
    if (pal.parentNode !== host) host.insertBefore(pal, host.firstChild);
    pal.classList.toggle("docked", docked);
    pal.classList.toggle("show", want);
    const b = $("palDock");
    b.innerHTML = docked ? "&#x29C9;" : "&#x2759;";
    b.title = docked ? "Float: turn the list into a box you can drag over the canvas" : "Dock: put the list back as a sidebar on the left";
    if (docked) { pal.style.left = pal.style.top = ""; }
    else if (want) { const p = (LS.get("palette.pos", "10,10") + "").split(","); palPos(+p[0] || 0, +p[1] || 0); }
    const open = want && docked;
    if (document.body.classList.contains("place-open") !== open) {
      document.body.classList.toggle("place-open", open);
      window.dispatchEvent(new Event("resize"));   // the stage changed width: canvases re-fit
    }
  }
  // Layers / Properties split (dragged with the grip, at least 200 px per open section); width: sidebar.js
  function layoutSide() {
    const side = $("panels"), a = $("secLayers"), b = $("secProps");
    const both = !a.classList.contains("collapsed") && !b.classList.contains("collapsed");
    $("secGrip").style.display = both ? "" : "none";
    a.classList.toggle("fill", b.classList.contains("collapsed"));
    const total = side.clientHeight - ($("secFinish") ? $("secFinish").offsetHeight : 0), want = +LS.get("layersH", 0) || Math.round(total * 0.45);
    a.style.height = both ? Math.max(200, Math.min(total - 200, want)) + "px" : "";
  }
  function grip(el, onMove) {
    el.addEventListener("mousedown", (e) => {
      e.preventDefault(); document.body.classList.add("dragging");
      const up = () => { document.body.classList.remove("dragging"); window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", up); resize(); };
      window.addEventListener("mousemove", onMove); window.addEventListener("mouseup", up);
    });
  }
  grip($("secGrip"), (e) => { LS.set("layersH", Math.round(e.clientY - $("secLayers").getBoundingClientRect().top)); layoutSide(); });
  const cv = $("canvas"), ctx = cv.getContext("2d");

  const S = {
    bank: null, loc: null, scale: null, plate: null,
    view: { z: 1, x: 0, y: 0 },
    layers: [],                 // [{id, type:'plate'|'character', ...}]  index 0 = bottom
    sel: null, multi: new Set(), tool: "move", pick: null,   // multi: more selected layers besides sel (BACKLOG 34)
    autoDepth: true, mouse: null, drag: null, spaceDown: false, dpi: 300,
    brush: 40, erase: false,          // inpaint brush (screen px at 100%), eraser toggle
  };
  let uid = 1;

  // ---------- helpers ----------
  const api = (p) => fetch(p).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); });
  const status = (t) => ($("status").textContent = t || "");
  const hint = (t) => ($("hint").textContent = t || "");
  const colorOf = (id) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 60% 58%)`; };
  function bodyPx(y) {                       // ref-height person at floor line y (same as nodes/ComfyUI-ComicBank/pipeline/floor.py body_px)
    const m = S.scale; if (!m) return 0;
    const cam = m.camera;
    if (!cam || m.horizon_y == null) return Math.max(0, m.a * y + m.c);
    const H = m.height, cy = H / 2, f = cy / Math.tan((cam.fov_deg || 50) * Math.PI / 360);
    const tilt = Math.atan((cy - m.horizon_y) / f), alpha = Math.atan((y - cy) / f) + tilt;
    if (alpha <= 1e-4) return 0;
    const d = cam.height_m / Math.tan(alpha), head = Math.atan2(cam.height_m - m.reference_height_m, d) - tilt;
    if (head <= -Math.PI / 2 + 1e-3) return 0;
    return Math.max(0, y - (cy + f * Math.tan(head)));
  }
  const CAMS = [["0.3", "Worm's-eye (0.3 m)"], ["0.9", "Low (0.9 m)"], ["1.6", "Eye level (1.6 m)"], ["3.5", "High (3.5 m)"],
    ["8", "Very high (8 m)"], ["25", "Bird's-eye (25 m)"]];
  const refH = () => (S.scale ? S.scale.reference_height_m : 1.7);
  const charOf = (id) => S.bank.characters.find((c) => c.id === id) || (S.creatures || []).find((c) => c.id === id);
  async function loadCreatures() {           // Library > Creatures, placeable like characters (size = real size in m)
    const list = await api("/comic/api/assets?kind=creature").catch(() => []);
    S.creatures = list.map((a) => ({ id: "cr:" + a.id, aid: a.id, name: a.name, creature: true, outfits: [],
      preview: a.preview ? `/comic/api/asset_file/creature/${a.id}/refs/${a.preview}` : "", height_m: null }));
    await Promise.all(S.creatures.map(async (c) => {
      try { const f = await api(`/comic/api/asset/creature/${c.aid}`); c.height_m = f.size_m || null; } catch (e) { /* ignore */ }
    }));
  }
  function onFloor(x, y) {                       // point in the location's walkable floor polygon (no floor = anywhere)
    const P = S.scale && S.scale.floor; if (!P || P.length < 3) return true;
    let inside = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [xi, yi] = P[i], [xj, yj] = P[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  const toScreen = (x, y) => [x * S.view.z + S.view.x, y * S.view.z + S.view.y];
  const toPlate = (sx, sy) => [(sx - S.view.x) / S.view.z, (sy - S.view.y) / S.view.z];
  // ---------- projects (M5) ----------
  let saveTimer = null, saving = null;
  const curPanel = () => S.project && S.project.panels.find((p) => p.id === S.panelId);
  const serialLayers = () => S.layers.filter((l) => l.type !== "plate").map((l) => {
    const { img, job, mask, _tint, maskUsed, fixJob, err, preview, _pkey, ...keep } = l; return keep; });
  function storePanel() { const p = curPanel(); if (p && S.loc && !S.loading) { p.loc = { ...S.loc }; p.layers = serialLayers(); } }
  const setSaved = (t) => { const el = $("saved"); if (el) el.textContent = t; };
  // ---------- undo / redo ----------
  const H = { undo: [], redo: [], max: 100 };
  const snapshot = () => JSON.stringify({ panels: S.project.panels, pages: S.project.pages || [] });
  function pushHistory() {
    const snap = snapshot();
    if (H.undo[H.undo.length - 1] === snap) return;
    H.undo.push(snap); if (H.undo.length > H.max) H.undo.shift();
    H.redo = []; updateUndoUi();
  }
  function resetHistory() { H.undo = [snapshot()]; H.redo = []; updateUndoUi(); }
  const busy = () => S.layers.some((l) => l.job || l.fixJob) || (document.getElementById("makePanel") || {}).disabled;
  function updateUndoUi() {
    const u = $("undo"), r = $("redo"); if (!u) return;
    u.disabled = H.undo.length < 2; r.disabled = !H.redo.length;
  }
  async function restore(snap) {
    const dd = JSON.parse(snap);
    S.project.panels = dd.panels; S.project.pages = dd.pages;
    if (!S.project.panels.find((x) => x.id === S.panelId)) S.panelId = S.project.panels[0].id;
    const keepSel = S.sel, keepPsel = S.psel;
    S.loading = true;                                         // openPanel must not store the old canvas over the restored state
    await openPanel(S.panelId);
    if (S.layers.find((l) => l.id === keepSel)) S.sel = keepSel;
    if (S.mode === "page" && window.CSPages) { window.CSPages.ensurePage(); window.CSPages.renderPageBar(); S.psel = keepPsel; }
    renderProjectBar(); renderLayers(); renderProps(); draw();
    clearTimeout(saveTimer); saveTimer = setTimeout(flushSave, 300); setSaved("unsaved");
  }
  async function undo() {
    if (busy()) { status("Undo is paused while a render is running."); return; }
    if (H.undo.length < 2) return;
    storePanel();
    const cur = snapshot();
    if (cur !== H.undo[H.undo.length - 1]) H.undo.push(cur);     // unsaved edits count as a step
    H.redo.push(H.undo.pop());
    await restore(H.undo[H.undo.length - 1]); updateUndoUi(); status("Undo");
  }
  async function redo() {
    if (busy()) { status("Redo is paused while a render is running."); return; }
    if (!H.redo.length) return;
    const snap = H.redo.pop(); H.undo.push(snap);
    await restore(snap); updateUndoUi(); status("Redo");
  }

  const save = () => {
    if (!S.project || S.loading) return;
    storePanel(); pushHistory(); setSaved("unsaved");
    clearTimeout(saveTimer); saveTimer = setTimeout(flushSave, 800);
  };
  async function flushSave() {
    clearTimeout(saveTimer); saveTimer = null;
    if (!S.project) return;
    const body = JSON.stringify({ name: S.project.name, panels: S.project.panels, pages: S.project.pages || [] });
    saving = fetch(`/comic/api/project/${S.project.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body })
      .then((r) => { setSaved(r.ok ? "saved" : "save failed"); renderPanelList(); }).catch(() => setSaved("save failed"));
    await saving; saving = null;
  }
  const postJson = (url, data) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data) }).then((r) => r.json());

  async function openProject(pid) {
    if (saveTimer) await flushSave();
    S.project = await api(`/comic/api/project/${pid}`);
    if (!S.project.panels.length) S.project.panels.push({ id: "p1", name: "Panel 1", loc: null, layers: [] });
    localStorage.setItem("comicStudio.project", pid); LS.set("noProject", "");
    document.body.classList.remove("no-project");
    S.project.pages = S.project.pages || [];
    S.panelId = null; S.pageId = null; S.psel = null;
    await openPanel(S.project.panels[0].id);
    resetHistory();
    if (S.mode === "page" && window.CSPages) { window.CSPages.ensurePage(); window.CSPages.renderPageBar(); fit(); renderLayers(); renderProps(); draw(); }
  }

  async function openPanel(id) {
    storePanel();
    S.loading = true; S.panelId = id; S.sel = null; S.multi.clear(); S.layers = [];
    let noLoc = false;
    const p = curPanel(), loc = p.loc && S.bank.locations.find((l) => l.id === p.loc.id && !l.asset_only) ? p.loc : null;
    try {
      const first = S.bank.locations.find((l) => !l.asset_only && !l.empty_panel) || S.bank.locations[0];
      if (loc || first) await loadLocation(loc ? loc.id : first.id, loc && loc.view, loc && loc.lighting);
      else noLoc = true;
      for (const saved of p.layers || []) {
        const l = { ...saved, id: saved.id || uid++ }; uid = Math.max(uid, l.id + 1); S.layers.push(l);
        if (l.type === "panel" && l.imgUrl) { const img = new Image(); img.onload = () => { l.img = img; draw(); renderLayers(); }; img.src = l.imgUrl; }
        else if (l.imgUrl) loadLayerImage(l, l.imgUrl).catch(() => {});
        if (l.type === "crowd") crowdPreview(l);
      }
      const pl = S.layers.find((x) => x.type === "plate");           // the plate got its id before the saved layers
      if (pl && S.layers.some((x) => x !== pl && x.id === pl.id)) pl.id = uid++;
    } finally { S.loading = false; }
    renderProjectBar(); renderLayers(); renderProps(); draw(); setSaved("saved");
    if (noLoc) setTimeout(() => status("No location yet: make one in Assets > Create > Location, then pick it in the Location bar."), 500);
  }

  const tabIds = () => { try { return JSON.parse(LS.get("tabs", "[]")) || []; } catch (e) { return []; } };
  function renderProjectBar() {
    api("/comic/api/projects").then((list) => {
      const cur = S.project ? S.project.id : null;
      const tabs = tabIds().filter((id) => list.some((p) => p.id === id));
      if (cur && !tabs.includes(cur)) tabs.push(cur);
      LS.set("tabs", JSON.stringify(tabs));
      const nm = (id) => esc((id === cur ? S.project : list.find((x) => x.id === id)).name);
      $("tabs").innerHTML = tabs.map((id) => `<div class="ptab ${id === cur ? "active" : ""}" data-id="${id}" title="${nm(id)}">
          <span class="nm">${nm(id)}</span><span class="x" data-x="1" title="Close tab (the project stays saved; File > Open project)">&#x2715;</span></div>`).join("")
        + `<div class="ptab add" title="New project">+</div>`;
      $("tabs").querySelectorAll(".ptab").forEach((el) => el.onclick = (e) => {
        if (el.classList.contains("add")) return newProject();
        if (e.target.closest("[data-x]")) return closeTab(el.dataset.id);
        if (el.dataset.id !== cur) openProject(el.dataset.id);
      });
      $("projList").innerHTML = list.map((p) => `<button data-pid="${p.id}" class="${p.id === cur ? "cur" : ""}">${esc(p.name)}</button>`).join("");
      $("projList").querySelectorAll("button").forEach((b) => b.onclick = () => { closeMenus(); openProject(b.dataset.pid); });
      if (!S.project) renderEmpty(list);
    });
    renderPanelList();
  }
  const newPanelId = () => "p" + Date.now().toString(36);

  async function newProject() {
    const name = prompt("Name of the new project:", "New project"); if (!name) return;
    if (saveTimer) await flushSave();
    const pr = await postJson("/comic/api/projects", { name });
    await openProject(pr.id);
  }
  async function saveNow() {             // projects also save themselves ~1 s after every change
    if (!S.project) return;
    storePanel(); await flushSave();
    status(`Saved to bank/projects/${S.project.id}.json`);
  }
  async function packProject() {           // the project's images into the repo, links rewritten to the copies
    if (!S.project) return;
    if (!confirm(`Copy the images "${S.project.name}" uses into the repo (bank/projects/files/${S.project.id})?\n\n` +
      "The originals in output/ stay. Run it again later to add new renders.")) return;
    storePanel(); await flushSave();
    status("Packing images...");
    try {
      const r = await fetch(`/comic/api/project/${S.project.id}/pack`, { method: "POST" }).then((x) => x.json());
      if (r.error) throw new Error(r.error);
      const mb = (r.bytes / 1048576).toFixed(1);
      const msg = `Packed: ${r.copied} image(s) copied (${mb} MB), ${r.kept} already packed` +
        (r.missing.length ? `, ${r.missing.length} missing from output/ (left as they were)` : "") + ` -> ${r.folder}`;
      await openProject(S.project.id);                      // reload with the new links
      setTimeout(() => status(msg), 1500);                  // after the reload's own status messages
      alert(msg);
    } catch (e) { status("Pack failed: " + e.message); }
  }
  async function closeTab(id) {
    const tabs = tabIds(), i = tabs.indexOf(id); if (i < 0) return;
    tabs.splice(i, 1); LS.set("tabs", JSON.stringify(tabs));
    if (!S.project || id !== S.project.id) return renderProjectBar();
    if (tabs.length) await openProject(tabs[Math.max(0, i - 1)]); else await closeWorkspace();
  }
  async function closeWorkspace() {          // no project open: the work area shows New project / recent projects
    if (saveTimer) { storePanel(); await flushSave(); }
    S.project = null; S.layers = []; S.sel = null; S.panelId = null; S.pageId = null; S.psel = null;
    localStorage.removeItem("comicStudio.project"); LS.set("noProject", "1");
    H.undo = []; H.redo = []; updateUndoUi();
    document.body.classList.add("no-project");
    renderProjectBar(); status("");
  }
  function renderEmpty(list) {
    const ago = (t) => { if (!t) return ""; const d = (Date.now() / 1000 - t) / 86400;
      return d < 1 ? "today" : d < 2 ? "yesterday" : d < 30 ? `${Math.floor(d)} days ago` : new Date(t * 1000).toLocaleDateString(); };
    $("emptyWs").innerHTML = `<div class="ew-box">
      <h2>No project open</h2>
      <p>Start a new comic project, or open one you saved.</p>
      <div class="btns"><button class="primary" id="ewNew">New project</button></div>
      ${list.length ? `<h4>Recent projects</h4><div class="ew-list">${list.slice(0, 12).map((p) =>
        `<button data-pid="${p.id}"><span class="nm">${esc(p.name)}</span><span class="meta">${p.panels} panel${p.panels === 1 ? "" : "s"}${p.updated ? " · " + ago(p.updated) : ""}</span></button>`).join("")}</div>` : ""}
    </div>`;
    $("ewNew").onclick = () => newProject();
    $("emptyWs").querySelectorAll("[data-pid]").forEach((b) => (b.onclick = () => openProject(b.dataset.pid)));
  }
  async function deleteProject() {
    if (!confirm(`Delete the project "${S.project.name}"? The file is moved to bank/projects/_trash (not erased).`)) return;
    const id = S.project.id; clearTimeout(saveTimer); saveTimer = null;
    await fetch(`/comic/api/project/${id}`, { method: "DELETE" });
    const list = await api("/comic/api/projects");
    const tabs = tabIds().filter((t) => t !== id && list.some((p) => p.id === t)); LS.set("tabs", JSON.stringify(tabs));
    S.project = null;
    if (tabs[0]) await openProject(tabs[0]); else await closeWorkspace();    // no other tab: empty workspace
  }
  async function renameProject() {
    const name = prompt("Project name:", S.project.name); if (!name) return;
    S.project.name = name; await flushSave(); renderProjectBar();
  }
  async function addPanel(copyCurrent) {
    storePanel();
    const cur = curPanel();
    const p = copyCurrent
      ? { id: newPanelId(), name: cur.name + " copy", loc: { ...cur.loc }, layers: JSON.parse(JSON.stringify(cur.layers || [])) }
      : { id: newPanelId(), name: `Panel ${S.project.panels.length + 1}`, loc: cur ? { ...cur.loc } : null, layers: [] };
    if (cur && cur.loc && isEmptyLoc(cur.loc.id)) {           // an empty panel's location is never shared
      if (!copyCurrent) p.loc = null;
      else {
        const r = await postJson("/comic/api/empty_location", { project: S.project.id, panel: p.id, name: `Empty: ${p.name}`, copy_from: cur.loc.id });
        if (r.error) { status("Duplicate: " + r.error); return; }
        p.loc = { id: r.id, view: r.view, lighting: r.lighting }; await reloadBank();
      }
    }
    const i = S.project.panels.indexOf(cur);
    S.project.panels.splice(i + 1, 0, p);
    await openPanel(p.id); save();
  }
  // ---------- empty panels (BACKLOG 37): a panel with a location of its own (pipeline/empty_panel.py) ----------
  const EP_PRESETS = [["square", "Square", 1024, 1024], ["portrait", "Portrait 7:9", 896, 1152], ["p23", "Portrait 2:3", 832, 1248],
    ["landscape", "Landscape 3:2", 1248, 832], ["wide", "Wide 16:9", 1344, 768], ["tall", "Tall 9:16", 768, 1344],
    ["wstrip", "Wide strip", 1536, 640], ["tstrip", "Tall strip", 640, 1536]];
  const isEmptyLoc = (id) => !!(S.bank.locations.find((l) => l.id === (id || (S.loc && S.loc.id))) || {}).empty_panel;
  async function addEmptyPanel() {
    storePanel();
    const cur = curPanel();
    const p = { id: newPanelId(), name: `Panel ${S.project.panels.length + 1}`, loc: null, layers: [] };
    const size = S.scale ? [S.scale.width, S.scale.height] : [896, 1152];
    const r = await postJson("/comic/api/empty_location", { project: S.project.id, panel: p.id, name: `Empty: ${p.name}`, size });
    if (r.error) { status("Empty panel: " + r.error); return; }
    p.loc = { id: r.id, view: r.view, lighting: r.lighting };
    S.project.panels.splice(S.project.panels.indexOf(cur) + 1, 0, p);
    await reloadBank();
    await openPanel(p.id); save();
    S.sel = (S.layers.find((l) => l.type === "plate") || {}).id; renderLayers(); renderProps();
    status("Empty panel: set its size and color, or render a background, in the plate's properties.");
  }
  function scaleLayers(kx, ky) {               // the panel changed size: everything keeps its place relative to it
    for (const l of S.layers) {
      if ((l.type === "character" || l.type === "pair") && l.x != null) { l.x *= kx; l.y *= ky; l.seat = null; l.wall = null; }
      if (l.type === "crowd") {
        if (l.region) l.region = l.region.map((v, i) => v * (i % 2 ? ky : kx));
        if (l.figures) l.figures = l.figures.map((f) => ({ ...f, x: f.x * kx, y: f.y * ky }));
        l._pkey = null;
      }
      if (l.type === "blank") (l.areas || []).forEach((a) => {
        if (a.pts) a.pts = a.pts.map(([x, y]) => [Math.round(x * kx), Math.round(y * ky)]);
        if (a.bbox) a.bbox = a.bbox.map((v, i) => Math.round(v * (i % 2 ? ky : kx)));
      });
    }
    areaCv = new WeakMap(); areaTint = new WeakMap();
    const P = curPanel(); if (P) delete P.crop;
  }
  async function reloadEmptyLoc() {
    if (S.depthTried) delete S.depthTried[S.loc.id + "/" + S.loc.view];
    await loadLocation(S.loc.id, S.loc.view, S.loc.lighting);
  }
  async function resizeEmpty(W, H, color) {
    const E = S.scale.empty_panel || {}, [W0, H0] = [S.scale.width, S.scale.height];
    if (E.background && !confirm("A new size or color makes the panel plain again (the background is dropped; render it again after). Go on?")) return;
    const r = await fetch(`/comic/api/empty_location/${S.loc.id}`, { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ size: [W, H], color }) }).then((x) => x.json());
    if (r.error) { status("Empty panel: " + r.error); return; }
    if (r.size[0] !== W0 || r.size[1] !== H0) scaleLayers(r.size[0] / W0, r.size[1] / H0);
    await reloadEmptyLoc();
    status(`Empty panel: ${r.size[0]} x ${r.size[1]} px, plain.`);
  }
  async function renderBackground() {
    const lid = S.loc.id, prompt = ($("epPrompt").value || "").trim(), seed = parseInt($("epSeed").value, 10) || 1;
    if (!prompt) { status("Describe the background first."); return; }
    S.epDraft = { lid, prompt, seed }; S.epBusy = true; renderProps();
    try {
      const im = await runRecipe("panel_background", { location: lid, prompt, seed }, (m) => status("Background: " + m), "panel background");
      const r = await postJson(`/comic/api/empty_location/${lid}/background`, { subfolder: im.subfolder, filename: im.filename, prompt, seed });
      if (r.error) throw new Error(r.error);
      S.epDraft = null;
      if (S.loc && S.loc.id === lid) { S.epFind = lid; await reloadEmptyLoc(); }
      status("Background rendered. The floor, walls and objects are found like on any location.");
    } catch (e) { status("Background: " + e.message); }
    finally { S.epBusy = false; renderProps(); }
  }
  function emptyPanelHtml() {
    const E = S.scale.empty_panel; if (!E) return "";
    const bg = E.background || {}, d = S.epDraft && S.epDraft.lid === S.loc.id ? S.epDraft : null;
    const W = S.scale.width, H = S.scale.height, pre = EP_PRESETS.find((x) => x[2] === W && x[3] === H);
    return `<h3 style="margin-top:4px">Empty panel</h3>
      <div class="row"><span>Size</span><span><input id="epW" class="num" inputmode="decimal" value="${W}" style="width:70px"> x
        <input id="epH" class="num" inputmode="decimal" value="${H}" style="width:70px"> px</span></div>
      <div class="row"><span>Preset</span><select id="epPreset"><option value="">custom</option>${EP_PRESETS.map(([id, lb, w, h]) =>
        `<option value="${id}" ${pre && pre[0] === id ? "selected" : ""}>${lb} (${w} x ${h})</option>`).join("")}</select></div>
      <div class="row"><span>Color</span><input type="color" id="epColor" value="${esc(E.color || "#e8e4dc")}"></div>
      <div class="btns"><button id="epApply">Apply size and color</button></div>
      <p class="note">A new size or color gives a plain picture again; characters, crowds and prompt areas keep their place
        relative to the panel. Sizes are rounded to multiples of 8 (256 to 2048).</p>
      <h3 style="margin-top:10px">Background</h3>
      <textarea id="epPrompt" rows="3" style="width:100%" placeholder="e.g. a quiet park at sunset, benches, cherry trees">${esc(d ? d.prompt : bg.prompt || "")}</textarea>
      <div class="row ar" style="display:flex;gap:6px;align-items:center"><span>Seed</span><input id="epSeed" class="num" inputmode="decimal" value="${d ? d.seed : bg.seed || Math.floor(Math.random() * 1e6)}" style="width:90px">
        <button id="epNewSeed" class="mini">New seed</button></div>
      <div class="btns"><button id="epRender" class="primary"${S.epBusy ? " disabled" : ""}>${S.epBusy ? "Rendering..." : bg.prompt ? "Render again" : "Render background"}</button>
        ${bg.prompt ? `<button id="epPlain"${S.epBusy ? " disabled" : ""}>Plain again</button>` : ""}</div>
      <p class="note">${bg.prompt ? "The background is this panel's location picture. " : ""}About 30 s, in the app's style. Afterwards the
        floor, depth, walls and objects are found like on any location; the horizon and camera below can be adjusted.
        To use a bank location instead, pick it in the Location menu.</p>`;
  }
  function bindEmptyPanel() {
    if (!S.scale.empty_panel || !$("epApply")) return;
    $("epPreset").onchange = (e) => { const p = EP_PRESETS.find((x) => x[0] === e.target.value); if (p) { $("epW").value = p[2]; $("epH").value = p[3]; } };
    $("epApply").onclick = () => {
      const W = parseInt($("epW").value, 10), H = parseInt($("epH").value, 10);
      if (!(W >= 256 && W <= 2048 && H >= 256 && H <= 2048)) { status("Size: 256 to 2048 px each way."); return; }
      resizeEmpty(W, H, $("epColor").value);
    };
    $("epNewSeed").onclick = () => ($("epSeed").value = Math.floor(Math.random() * 1e6));
    $("epRender").onclick = renderBackground;
    if ($("epPlain")) $("epPlain").onclick = () => resizeEmpty(S.scale.width, S.scale.height, $("epColor").value);
  }
  const panelOf = (id) => (id ? S.project.panels.find((x) => x.id === id) : curPanel());
  async function dupPanel(id) { if (id && id !== S.panelId) await openPanel(id); return addPanel(true); }
  function renamePanel(id) {
    const p = panelOf(id); const name = prompt("Panel name:", p.name); if (!name) return;
    p.name = name; renderPanelList(); save();
  }
  async function deletePanel(id) {
    if (S.project.panels.length < 2) { status("A project needs at least one panel."); return; }
    const p = panelOf(id);
    if (!confirm(`Delete "${p.name}" from this project? (Rendered images stay in output/comic_studio.)`)) return;
    const i = S.project.panels.indexOf(p);
    S.project.panels.splice(i, 1);
    if (p.id === S.panelId) { S.panelId = null; await openPanel(S.project.panels[Math.max(0, i - 1)].id); }
    else renderPanelList();
    save();
  }
  // panels sub-sidebar: a card per panel (newest final image, else its plate), click = open
  function panelThumb(p) {
    const fin = (p.layers || []).filter((l) => l.type === "panel" && l.imgUrl).pop();
    if (fin) return fin.imgUrl;
    return p.loc ? `/comic/api/plate/${p.loc.id}/${p.loc.view}/${p.loc.lighting}?v=${p.plateV || 0}` : "";
  }
  function renderPanelList() {
    if (!S.project) return;
    const pg = S.mode === "page" && window.CSPages;
    $("plTitle").textContent = pg ? "Pages" : "Panels";
    $("plAdd").textContent = pg ? "+ New page" : "+ Panel";
    $("plAdd").title = pg ? "Add a new page after the current one" : "Add a new panel after the current one (same location, no characters yet)";
    $("plEmpty").classList.toggle("hidden", !!pg);
    if (pg) return window.CSPages.renderList();
    $("plItems").innerHTML = S.project.panels.map((p, i) => `
      <div class="pl-item ${p.id === S.panelId ? "cur" : ""}" data-id="${p.id}" title="${esc(p.name)}">
        <div class="pl-thumb" style="${panelThumb(p) ? `background-image:url('${panelThumb(p)}')` : ""}"><span class="pl-num">${i + 1}</span></div>
        <div class="pl-row"><span class="pl-name">${esc(p.name)}</span>
          <button data-a="ren" title="Rename">&#x270E;</button><button data-a="dup" title="Duplicate">&#x29C9;</button>
          <button data-a="del" class="del" title="Delete">&#x2715;</button></div>
      </div>`).join("");
    $("plItems").querySelectorAll(".pl-item").forEach((el) => el.onclick = (e) => {
      const a = (e.target.closest("button[data-a]") || {}).dataset, id = el.dataset.id;
      if (a && a.a === "ren") return renamePanel(id);
      if (a && a.a === "dup") return dupPanel(id);
      if (a && a.a === "del") return deletePanel(id);
      if (id !== S.panelId) openPanel(id).then(save);
    });
    enableReorder($("plItems"), (f, t) => { moveItem(S.project.panels, f, t); renderPanelList(); save(); });
  }
  // drag a card onto another to reorder (drop on its upper/lower half = before/after it)
  function enableReorder(box, move) {
    let from = null;
    const clear = () => box.querySelectorAll(".drop-before, .drop-after").forEach((x) => x.classList.remove("drop-before", "drop-after"));
    const after = (el, e) => { const r = el.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
    box.querySelectorAll(".pl-item").forEach((el, i) => {
      el.draggable = true;
      el.ondragstart = (e) => { from = i; el.classList.add("dragsrc"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); };
      el.ondragend = () => { from = null; el.classList.remove("dragsrc"); clear(); };
      el.ondragover = (e) => { if (from === null) return; e.preventDefault(); clear(); el.classList.add(after(el, e) ? "drop-after" : "drop-before"); };
      el.ondrop = (e) => {
        e.preventDefault(); if (from === null) return;
        let to = i + (after(el, e) ? 1 : 0); if (from < to) to--;
        const f = from; from = null; clear();
        if (to !== f) move(f, to);
      };
    });
  }
  const moveItem = (arr, f, t) => { const [x] = arr.splice(f, 1); arr.splice(t, 0, x); };
  function togglePanelList(on) {
    const v = on == null ? !document.body.classList.contains("pl-open") : on;
    document.body.classList.toggle("pl-open", v); $("plToggle").classList.toggle("active", v);
    LS.set("panelList", v ? "1" : "0"); resize();
  }


  // ---------- per-panel framing (shot + aspect) and the hand-set horizon ----------
  const ASPECTS = [["plate", "Same as the plate"], ["3:4", "3:4 portrait"], ["4:3", "4:3 landscape"], ["1:1", "1:1 square"],
    ["9:16", "9:16 tall"], ["16:9", "16:9 wide"], ["3:1", "3:1 strip"], ["1:3", "1:3 tall strip"]];
  const SHOTS = [["full", "Full"], ["wide", "Wide"], ["medium", "Medium"], ["close", "Close-up"], ["xclose", "Extreme close-up"]];
  const panelRect = (l) => (l && l.crop) || { x: 0, y: 0, w: S.scale.width, h: S.scale.height };
  function frameFor(shot, aspect) {
    const W = S.scale.width, H = S.scale.height;
    if (shot === "full") return null;
    const ar = aspect === "plate" || !aspect ? W / H : (([a, b]) => a / b)(aspect.split(":").map(Number));
    const sel = S.layers.find((x) => x.id === S.lastFig && shown(x) && (x.type === "character" || x.type === "pair"));   // last selected character
    const b = sel ? charBox(sel) : null, f0 = (S.scale.focal || [])[0];
    let h = shot === "wide" ? H : b ? b.h * { medium: 0.62, close: 0.34, xclose: 0.17 }[shot] : H * { medium: 0.6, close: 0.35, xclose: 0.2 }[shot];
    let w = h * ar;
    if (w > W) { w = W; h = W / ar; }
    if (h > H) { h = H; w = H * ar; }
    const cx = b ? sel.x : f0 ? f0[0] : W / 2, cy = b ? b.y + h * 0.42 : f0 ? f0[1] : H / 2;
    const x = Math.max(0, Math.min(W - w, cx - w / 2)), y = Math.max(0, Math.min(H - h, cy - h / 2));
    return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), shot, aspect: aspect || "plate", on: sel ? sel.name : null };
  }
  function setFraming(shot, aspect, keepCenter) {
    const p = curPanel(); if (!p) return;
    const old = p.crop;
    if (keepCenter && old) {                 // aspect change: same center and height, new width
      const W = S.scale.width, H = S.scale.height, ar = aspect === "plate" ? W / H : (([a, b]) => a / b)(aspect.split(":").map(Number));
      let h = old.h, w = h * ar; if (w > W) { w = W; h = W / ar; } if (h > H) { h = H; w = H * ar; }
      const cx = old.x + old.w / 2, cy = old.y + old.h / 2;
      p.crop = { ...old, aspect, w: Math.round(w), h: Math.round(h), x: Math.round(Math.max(0, Math.min(W - w, cx - w / 2))),
        y: Math.round(Math.max(0, Math.min(H - h, cy - h / 2))) };
    } else p.crop = frameFor(shot, aspect || (old && old.aspect) || "plate");
    if (!p.crop) S.cropEdit = false;
    renderProps(); draw(); save();
  }
  function hzFit(hy) {                       // same rule as the server: people near the bottom keep their size
    if (S.scale.camera) { S.scale.horizon_y = hy; return; }        // camera set: the horizon only tilts it
    const B = S.hzBase || S.scale, y0 = S.scale.height * 0.9, b0 = B.a * y0 + B.c;
    if (b0 <= 1 || y0 - hy <= 1) return;
    S.scale.a = b0 / (y0 - hy); S.scale.c = -S.scale.a * hy; S.scale.horizon_y = hy;
  }
  async function saveHorizon(y) {
    await fetch(`/comic/api/location/${S.loc.id}/horizon`, { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ view: S.loc.view, y }) });
    await reloadScale();
    status(y == null ? "Horizon back to the one fitted from the scale spots." : `Horizon saved for this view (y ${Math.round(y)}).`);
  }
  async function reloadScale() {
    const q = new URLSearchParams({ view: S.loc.view, lighting: S.loc.lighting });
    const m = await api(`/comic/api/location/${S.loc.id}?${q}`);
    for (const k of ["a", "c", "horizon_y", "horizon_edited", "horizon_auto", "camera", "camera_auto_m"]) S.scale[k] = m[k];
    S.layers.filter((x) => x.type === "crowd").forEach((x) => { x._pkey = null; crowdPreview(x); });   // crowds re-plan on the new scale
    renderScene(); renderProps(); draw();
  }
  async function saveCamera(h, fov) {         // h = null: auto (eye-level line from the scale spots)
    const r = await fetch(`/comic/api/location/${S.loc.id}/camera`, { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ view: S.loc.view, height_m: h, fov_deg: fov }) }).then((x) => x.json());
    if (r.error) { status("Camera: " + r.error); return; }
    await reloadScale();
    status(h == null ? "Camera back to auto (eye level, from the scale spots)." : `Camera saved for this view: ${h} m high.`);
  }

  function viewAngle(l) {                    // camera elevation on a character's middle, degrees (+ = seen from above)
    const m = S.scale, cam = m && m.camera;
    if (!cam || m.horizon_y == null) return 0;
    const H = m.height, cy = H / 2, f = cy / Math.tan((cam.fov_deg || 50) * Math.PI / 360);
    const alpha = Math.atan((l.y - cy) / f) + Math.atan((cy - m.horizon_y) / f);
    if (alpha <= 1e-4) return 0;
    const d = cam.height_m / Math.tan(alpha);
    return Math.atan2(cam.height_m - (l.height_m || refH()) * 0.5, d) * 180 / Math.PI;
  }
  function angleOf(l) {                      // bucket used for the render (tags + pose strength), see recipes.ANGLES
    if (l.type === "pair" || l.type === "crowd") return "";
    if (l.cam && l.cam.el !== "auto" && l.cam.el != null) return CAM_EL_ANGLE[l.cam.el] || "";   // set by hand (camera gizmo)
    const a = viewAngle(l);
    return a >= 50 ? "above_steep" : a >= 20 ? "above" : a <= -40 ? "below_steep" : a <= -15 ? "below" : "";
  }
  const ANGLE_LABEL = { above: "from above", above_steep: "steeply from above", below: "from below", below_steep: "steeply from below" };
  function leanOf(l) {                       // tilted camera: verticals converge, so upright figures lean toward the
    const m = S.scale, cam = m && m.camera;   // vertical vanishing point. Head x-shift per px of height (0 = upright).
    if (!cam || m.horizon_y == null || l.type !== "character") return 0;
    const H = m.height, cy = H / 2, f = cy / Math.tan((cam.fov_deg || 50) * Math.PI / 360), t = Math.atan((cy - m.horizon_y) / f);
    if (Math.abs(t) < 0.05) return 0;         // under ~3 degrees: keep upright
    const yv = cy + f / Math.tan(t);
    if (Math.abs(yv - l.y) < 1) return 0;
    return Math.max(-0.35, Math.min(0.35, (l.x - m.width / 2) / (yv - l.y)));
  }
  function fitCamera(l) {
    const m = S.scale;
    if (m.horizon_y == null || l.y <= m.horizon_y + 2) { hint("This location has no horizon below the character: set the horizon first."); return; }
    const target = l.h * refH() / l.height_m, fov = (m.camera || {}).fov_deg || 50, keep = m.camera;
    const at = (hc) => { m.camera = { height_m: hc, fov_deg: fov }; const b = bodyPx(l.y);
      return b === 0 && hc < refH() ? Infinity : b; };          // camera below the head, head past straight up: huge
    let lo = Math.log(0.05), hi = Math.log(500);                     // body shrinks as the camera goes up
    if (at(0.05) < target || at(500) > target) { m.camera = keep; hint("That size can't come from a camera on this horizon: move the horizon or the character."); return; }
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (at(Math.exp(mid)) > target) lo = mid; else hi = mid; }
    m.camera = keep;
    const hc = Math.round(Math.exp((lo + hi) / 2) * 100) / 100;
    l.autoScale = true; save();
    saveCamera(hc, fov);
  }

  // character size: height on screen comes from the floor line (feet y) unless the layer's scale is unlocked
  // pose skeletons are drawn 1000 px tall in their frame (standard frame 896 x 1152); a render spans that scale x its
  // height / frame height, and the character (hair, shoes) about 1.12x the skeleton (measured on standing renders)
  const FIG_PX = 1000, FIG_STD_H = 1152, FIG_CAL = 1.12;
  function figurePx(l) {                     // full-height px of the person inside the render, or 0 = unknown
    if (l.type !== "character" || l.creature || !l.img) return 0;
    const pose = ((l.renderedSpec || {}).pose || l.pose || "").replace(/_right$/, "");
    const fr = ((S.bank && S.bank.pose_frames) || {})[pose] || ((S.bank && S.bank.pose_frames) || {})[pose + "_right"];
    const fh = fr ? fr[1] : FIG_STD_H;
    return FIG_CAL * FIG_PX * l.img.height / fh;
  }
  function charBox(l) {
    const h = l.autoScale ? Math.max(4, bodyPx(l.y) * (l.height_m / refH())) : l.h;
    if (l.img && l.imgBox && figurePx(l)) {    // rendered person: body scale from the pose, outline may be taller/shorter
      const k = h / figurePx(l), w = l.imgBox.w * k, sh = l.imgBox.h * k;
      const fx = (l.flip ? l.imgBox.x1 - l.imgBox.feetX : l.imgBox.feetX - l.imgBox.x0) * k;
      return { x: l.x - fx, y: l.y - sh, w, h: sh };
    }
    let w = h * (l.type === "pair" ? 0.62 : l.creature ? 1.3 : 0.30), x = l.x - w / 2;
    if (l.img && l.imgBox) {                     // rendered: width from the silhouette, feet at l.x
      const k = h / l.imgBox.h; w = l.imgBox.w * k;
      const fx = (l.flip ? l.imgBox.x1 - l.imgBox.feetX : l.imgBox.feetX - l.imgBox.x0) * k;
      x = l.x - fx;
    }
    return { x, y: l.y - h, w, h };
  }

  // ---------- data loading ----------
  async function init() {
    status("loading bank...");
    S.bank = await api("/comic/api/bank"); await loadCreatures();
    S.pairTypes = (await fetch("/comic/api/recipe/pair_types", { method: "POST", headers: { "Content-Type": "application/json" },
      body: "{}" }).then((r) => r.json())).pairs || [];
    S.crowdOpts = await fetch("/comic/api/recipe/crowd_styles", { method: "POST", headers: { "Content-Type": "application/json" },
      body: "{}" }).then((r) => r.json()).catch(() => ({ styles: [], facing: ["mixed"] }));
    renderLocOptions();
    renderChars();
    const list = await api("/comic/api/projects");
    let pid = localStorage.getItem("comicStudio.project");
    if (!list.find((p) => p.id === pid)) {
      if (list.length && LS.get("noProject", "") === "1") { await closeWorkspace(); status(""); return; }
      pid = list.length ? list[0].id : null;
    }
    if (!pid) {                                   // first run: the M1-M4 browser layout becomes Panel 1
      const old = JSON.parse(localStorage.getItem("comicStudio.m1") || "null");
      const pr = await postJson("/comic/api/projects", { name: "My first project",
        panels: [{ id: "p1", name: "Panel 1", loc: old ? old.loc : null, layers: old ? old.layers : [] }] });
      pid = pr.id;
    }
    await openProject(pid);
    status("");
  }

  function renderLocOptions(cur) {
    cur = cur || (S.loc && S.loc.id);
    const opt = (l) => `<option value="${l.id}">${l.empty_panel ? "Empty panel (this panel)" : esc(l.name)}</option>`;
    const made = S.bank.locations.filter((l) => !l.asset_only && (!l.empty_panel || l.id === cur)), todo = S.bank.locations.filter((l) => l.asset_only);
    $("loc").innerHTML = made.map(opt).join("") +
      (todo.length ? `<optgroup label="In Assets, not exported yet (exported when picked)">${todo.map(opt).join("")}</optgroup>` : "");
    if (S.loc) $("loc").value = S.loc.id;
  }
  async function reloadBank() {                 // after the Assets tool exported characters or locations
    S.bank = await api("/comic/api/bank"); await loadCreatures();
    renderLocOptions(); renderChars();
    const L = S.loc && S.bank.locations.find((l) => l.id === S.loc.id);
    $("locUpdate").classList.toggle("hidden", !(L && L.stale));
  }
  async function exportLocAsset(id) {
    status("exporting the location from Assets (horizon, floor, scale)...");
    const r = await fetch(`/comic/api/asset_export_location/${id}`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { status("export failed: " + (j.error || r.status)); return false; }
    await reloadBank(); return true;
  }
  async function loadLocation(id, view, lighting) {
    let L = S.bank.locations.find((l) => l.id === id);
    if (L && L.asset_only) {
      if (!(await exportLocAsset(id))) { if (S.loc) $("loc").value = S.loc.id; return; }
      L = S.bank.locations.find((l) => l.id === id);
    }
    renderLocOptions(id);
    $("loc").value = id;
    $("locUpdate").classList.toggle("hidden", !L.stale);
    $("view").innerHTML = L.views.map((v) => `<option>${v}</option>`).join("");
    $("lighting").innerHTML = L.lighting.map((v) => `<option>${v}</option>`).join("");
    $("view").value = view || L.default_view;
    $("lighting").value = lighting || L.default_lighting;
    const q = new URLSearchParams({ view: $("view").value, lighting: $("lighting").value });
    status("loading location...");
    S.scale = await api(`/comic/api/location/${id}?${q}`);
    S.loc = { id, view: $("view").value, lighting: $("lighting").value };
    { const cp = curPanel(); if (cp && cp.plateV !== S.scale.plate_v) { cp.plateV = S.scale.plate_v; renderPanelList(); } }
    S.walls = null; S.objects = null; S.objPick = null;
    const findAll = S.epFind === id; S.epFind = null;          // a new empty-panel background: find everything, like a location
    setTimeout(async () => { await ensureDepth(false); if ($("showWalls").checked || findAll) loadWalls(); loadObjects(false, $("showObjects").checked || findAll); }, 300);
    S.layers = S.layers.filter((l) => l.type !== "plate");
    S.layers.unshift({ id: uid++, type: "plate", name: `Plate: ${L.name}`, visible: true, locked: true });
    S.plate = null;
    if (S.scale.has_plate) {
      const img = new Image();
      img.onload = () => { S.plate = img; fit(); draw(); status(""); };
      img.onerror = () => status("plate image failed to load");
      img.src = S.scale.plate_url + "?v=" + (S.scale.plate_v || 0);
    } else {
      status(`no plate for ${S.scale.view}_${S.scale.lighting}`);
      fit();
    }
    renderLayers(); renderScene(); renderProps(); save();
  }

  // ---------- panels ----------
  function renderChars() {
    $("chars").innerHTML = S.bank.characters.filter((c) => !c.error).map((c) => `
      <div class="char ${S.pick === c.id ? "sel" : ""}" data-id="${c.id}">
        <span><span class="sw" style="background:${colorOf(c.id)}"></span>${c.name}</span>
        <span class="h">${c.height_m ? c.height_m.toFixed(2) + " m" : "no height"}</span>
      </div>`).join("") + ((S.creatures || []).length ? `<div class="pal-grp">Creatures</div>` + S.creatures.map((c) => `
      <div class="char ${S.pick === c.id ? "sel" : ""}" data-id="${c.id}" title="Library > Creatures">
        <span><span class="sw" style="background:${colorOf(c.id)}"></span>${esc(c.name)}</span>
        <span class="h">${c.height_m ? c.height_m.toFixed(2) + " m" : "size?"}</span></div>`).join("") : "") + `<div class="pal-grp">Generic</div>
      <div class="char ${S.tool === "crowd" ? "sel" : ""}" data-crowd="1" title="Background people without LoRAs (C)">
        <span><span class="sw" style="background:#8a8f98"></span>Crowd</span><span class="h">background people</span></div>`;
    $("chars").querySelectorAll(".char").forEach((el) => el.onclick = () => {
      if (el.dataset.crowd) { S.pick = null; setTool(S.tool === "crowd" ? "place" : "crowd"); renderChars(); return; }
      S.pick = S.pick === el.dataset.id ? null : el.dataset.id;
      setTool("place"); renderChars();
    });
  }

  // ---------- layer groups: a "group" layer (name, visible, locked, open) that figure layers point to with l.group.
  // Groups organise only: the drawing order stays plate, crowds, characters by depth, panels.
  const groupOf = (l) => (l && l.group ? S.layers.find((g) => g.id === l.group && g.type === "group") || null : null);
  const membersOf = (g) => S.layers.filter((l) => l.group === g.id && l.type !== "group");
  const shown = (l) => !!l.visible && !(groupOf(l) && !groupOf(l).visible);
  const lockedOf = (l) => !!l.locked || !!(groupOf(l) && groupOf(l).locked);
  function newGroup(name) {
    const g = { id: uid++, type: "group", name: name || `Group ${S.layers.filter((x) => x.type === "group").length + 1}`, visible: true, locked: false, open: true };
    S.layers.push(g); return g;
  }
  function groupBase(g) { return baseOf(membersOf(g)); }
  function baseOf(ms) { return ms.map((m) => m.single ? { m, f0: { ...m.figures[0] }, x: m.figures[0].x, y: m.figures[0].y }
    : { m, x: m.x, y: m.y, h: m.h, region: m.region ? m.region.slice() : null }); }
  function placePerson(b, x, y) {               // a split crowd's person at feet (x, y), size from the floor depth
    const bp = b.f0.body_px * bodyPx(y) / bodyPx(b.f0.y);
    b.m.figures = [{ ...b.f0, x, y, body_px: bp, w: bp * 0.3 }]; b.m.region = personRect(b.m);
  }
  function groupCenter(base) {                  // feet centre of the members (crowds: bottom centre of their area)
    const pts = base.map((b) => b.region && !b.f0 ? [(b.region[0] + b.region[2]) / 2, b.region[3]] : [b.x, b.y]);
    return pts.length ? [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length] : [0, 0];
  }
  function groupMove(base, dx, dy) {
    const top = S.scale.horizon_y !== null ? S.scale.horizon_y + 10 : -1e9;
    for (const b of base) {
      if (b.f0) { placePerson(b, b.x + dx, Math.min(S.scale.height, Math.max(top, b.y + dy))); continue; }
      if (b.region) b.m.region = [b.region[0] + dx, b.region[1] + dy, b.region[2] + dx, b.region[3] + dy];
      else { b.m.x = b.x + dx; b.m.y = Math.min(S.scale.height, Math.max(top, b.y + dy)); b.m.seat = null; b.m.wall = null; }
    }
  }
  function groupScale(base, k) {                // spacing around the group's centre; manual-size figures also resize
    const [cx, cy] = groupCenter(base), top = S.scale.horizon_y !== null ? S.scale.horizon_y + 10 : -1e9;
    for (const b of base) {
      if (b.f0) { placePerson(b, cx + (b.x - cx) * k, Math.min(S.scale.height, Math.max(top, cy + (b.y - cy) * k))); continue; }
      if (b.region) { const r = b.region; b.m.region = [cx + (r[0] - cx) * k, cy + (r[1] - cy) * k, cx + (r[2] - cx) * k, cy + (r[3] - cy) * k]; continue; }
      b.m.x = cx + (b.x - cx) * k; b.m.y = Math.min(S.scale.height, Math.max(top, cy + (b.y - cy) * k)); b.m.seat = null; b.m.wall = null;
      if (!b.m.autoScale && b.h) b.m.h = b.h * k;
    }
  }
  function orderedLayers() {           // drawing order (bottom first); characters by depth when autoDepth is on
    const plate = S.layers.filter((l) => l.type === "plate");
    const panels = S.layers.filter((l) => l.type === "panel");
    const crowds = S.layers.filter((l) => l.type === "crowd");     // background extras: always behind the characters
    const rest = S.layers.filter((l) => (l.type === "character" || l.type === "pair"));
    if (S.autoDepth) rest.sort((a, b) => a.y - b.y);   // higher on the floor = farther = drawn first
    const blanks = S.layers.filter((l) => l.type === "blank");     // empty layers (prompt areas, BACKLOG 35)
    return plate.concat(crowds, rest, panels, blanks);
  }
  // ---------- multi-select (BACKLOG 34): S.sel = the main one (its properties), S.multi = the others ----------
  const selList = () => [...new Set([S.sel, ...S.multi])].map((id) => S.layers.find((x) => x.id === id)).filter(Boolean);
  function toggleSel(id) {
    if (id === S.sel) { const nx = [...S.multi][0]; S.sel = nx != null ? nx : null; S.multi.delete(nx); }
    else if (S.multi.has(id)) S.multi.delete(id);
    else if (S.sel == null || (S.layers.find((x) => x.id === S.sel) || {}).type === "plate") S.sel = id;
    else S.multi.add(id);
  }
  function rangeSel(ids, id) {                  // ids = the rows as listed; from the main selection to id
    const a = ids.indexOf(S.sel), b = ids.indexOf(id);
    if (a < 0 || b < 0) { S.sel = id; S.multi.clear(); return; }
    S.multi = new Set(ids.slice(Math.min(a, b), Math.max(a, b) + 1).filter((x) => x !== S.sel &&
      (S.layers.find((y) => y.id === x) || {}).type !== "plate"));
  }
  const movable = (l) => (l.type === "character" || l.type === "pair" || l.type === "crowd") && shown(l) && !lockedOf(l);
  function selMovers() {                        // selected figures + the members of selected groups
    const out = new Set();
    for (const l of selList()) (l.type === "group" ? membersOf(l) : [l]).filter(movable).forEach((m) => out.add(m));
    return [...out];
  }
  function newBlank() {
    const n = S.layers.filter((x) => x.type === "blank").length + 1;
    const l = { id: uid++, type: "blank", name: `Layer ${n}`, visible: true, locked: false };
    S.layers.push(l); S.sel = l.id; S.multi.clear(); renderLayers(); renderProps(); draw(); save();
    status(`Added "${l.name}": an empty layer. Use Draw area in its properties to add prompt areas.`);
  }
  // ---------- prompt areas (BACKLOG 35/49): shapes (movable points) or brush masks on an empty layer, each with its own
  // prompt, painted one after the other into this panel's own copy of the plate (the location itself never changes).
  // Steps are cached by a cumulative key, so changing one area repaints only from that area on. ----------
  let areaCv = new WeakMap(), areaTint = new WeakMap();      // brush areas: mask canvas (plate size) + its pink tint
  function normArea(a) {                       // round-1 rectangles (box) become 4-point shapes
    if (!a.shape) {
      a.shape = "poly";
      if (a.box && !a.pts) { const [x0, y0, x1, y1] = a.box; a.pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; }
      delete a.box;
    }
    return a;
  }
  const areaLayers = () => S.layers.filter((l) => l.type === "blank" && shown(l));
  const hasShape = (a) => (a.shape === "brush" ? !!a.brush : (a.pts || []).length >= 3);
  const areaOn = (a) => a.on !== false && (a.prompt || "").trim() && hasShape(a);
  const areaList = () => areaLayers().flatMap((l) => (l.areas || []).map(normArea).filter(areaOn));
  const hashMemo = new Map();
  const memoHash = (s) => { let h = hashMemo.get(s); if (!h) { h = strHash(s); if (hashMemo.size > 200) hashMemo.clear(); hashMemo.set(s, h); } return h; };
  function strHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + "." + s.length; }
  const shapeKey = (a) => (a.shape === "brush" ? "b" + memoHash(a.brush) : a.pts.map((p) => p.map(Math.round).join(",")).join(";"));
  function areaKeys() {
    let k = S.loc ? `${S.loc.id}/${S.loc.view}/${S.loc.lighting}/${S.scale.plate_v || 0}` : "";
    return areaList().map((a) => (k += `#${shapeKey(a)}|${a.mode}|${a.seed}|${a.prompt.trim()}${a.lora ? `|${a.lora}@${a.loraW ?? 0.8}` : ""}`));
  }
  function areaState() {                       // done = how many steps can be reused; current = the painted copy matches
    const keys = areaKeys(), steps = ((curPanel() || {}).areaPlate || {}).steps || [];
    let done = 0; while (done < keys.length && steps[done] && steps[done].key === keys[done]) done++;
    return { keys, steps, done, current: keys.length > 0 && done === keys.length };
  }
  function plateImg() {                        // what the canvas shows as the location: the painted copy when it's current
    if (S.mode === "page" || !S.loc) return S.plate;
    const st = areaState();
    if (!st.current) return S.plate;
    const src = CSQueue.view({ type: "output", ...st.steps[st.keys.length - 1].image });
    if (!S.areaImg || S.areaImg.src !== src) {
      const img = new Image(); S.areaImg = { src, img: null };
      img.onload = () => { if (S.areaImg && S.areaImg.src === src) { S.areaImg.img = img; draw(); } };
      img.src = src;
    }
    return S.areaImg.img || S.plate;
  }
  function areaOcc() {                         // the added things of the painted copy, as objects (when it's current)
    const st = areaState();
    if (!st.current) return null;
    const oc = ((curPanel() || {}).areaPlate || {}).occ;
    return oc && oc.key === st.keys[st.keys.length - 1] ? oc : null;
  }
  async function areaObjects(list, steps, loc) {
    const body = { location: loc.id, view: loc.view, lighting: loc.lighting, steps: list.map((a, i) => ({
      before: i ? steps[i - 1].image : null, after: steps[i].image, mode: a.mode, prompt: a.prompt.trim(),
      ...(a.shape === "brush" ? { mask: a.brush } : { points: a.pts }) })) };
    const r = await postJson("/comic/api/area_objects", body);
    if (r.error) throw new Error(r.error);
    return { key: steps[steps.length - 1].key, map: r.map, objects: r.objects, floor_z: r.floor_z, margin: r.margin_cm };
  }
  function areaPlateParam() {                  // for Make Panel: the painted copy, only when it's current
    const st = areaState();
    if (!st.current) return null;
    const im = st.steps[st.keys.length - 1].image;
    return { subfolder: im.subfolder, filename: im.filename };
  }
  // geometry
  const clampPt = (x, y) => [Math.max(0, Math.min(S.scale.width, x)), Math.max(0, Math.min(S.scale.height, y))];
  const polyArea = (P) => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  function inPoly(P, x, y) {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [xi, yi] = P[i], [xj, yj] = P[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function simplify(P, eps) {                  // Ramer-Douglas-Peucker: a traced outline -> a few movable points
    if (P.length < 4) return P;
    const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1;
    const st = [[0, P.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(), [ax, ay] = P[a], [bx, by] = P[b], vx = bx - ax, vy = by - ay, L = Math.hypot(vx, vy);
      let md = 0, mi = -1;
      for (let i = a + 1; i < b; i++) {
        const d = L < 1 ? Math.hypot(P[i][0] - ax, P[i][1] - ay) : Math.abs((P[i][0] - ax) * vy - (P[i][1] - ay) * vx) / L;
        if (d > md) { md = d; mi = i; }
      }
      if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    const out = P.filter((_, i) => keep[i]);
    if (out.length > 3 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < eps * 2) out.pop();
    return out;
  }
  function areaBBox(a) {
    if (a.shape === "brush") return a.bbox || [0, 0, 0, 0];
    const xs = a.pts.map((p) => p[0]), ys = a.pts.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  function brushCanvas(a) {
    let c = areaCv.get(a);
    if (c) return c;
    c = document.createElement("canvas"); c.width = S.scale.width; c.height = S.scale.height; areaCv.set(a, c);
    if (a.brush) {
      const img = new Image();
      img.onload = () => { c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); areaTint.delete(a); draw(); };
      img.src = a.brush;
    }
    return c;
  }
  function brushTint(a) {
    let t = areaTint.get(a);
    if (t) return t;
    const c = brushCanvas(a); t = document.createElement("canvas"); t.width = c.width; t.height = c.height;
    const g = t.getContext("2d"); g.drawImage(c, 0, 0); g.globalCompositeOperation = "source-in";
    g.fillStyle = "rgba(255,120,200,.42)"; g.fillRect(0, 0, t.width, t.height);
    areaTint.set(a, t); return t;
  }
  function brushPaint(a, px, py, last, erase) {
    const g = brushCanvas(a).getContext("2d"), r = S.brush / 2 / S.view.z;
    g.globalCompositeOperation = erase ? "destination-out" : "source-over";
    g.strokeStyle = g.fillStyle = "#fff"; g.lineCap = "round"; g.lineWidth = r * 2;
    if (last) { g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(px, py); g.stroke(); }
    g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
    if (!erase) { const b = a.bbox || [px, py, px, py]; a.bbox = [Math.min(b[0], px - r), Math.min(b[1], py - r), Math.max(b[2], px + r), Math.max(b[3], py + r)].map((v, i) => Math.max(0, Math.min(i % 2 ? S.scale.height : S.scale.width, v))); }
    areaTint.delete(a);
  }
  function areaHit(a, px, py) {
    if (!hasShape(a) && !(a.shape === "brush" && areaCv.has(a))) return false;
    if (a.shape !== "brush") return inPoly(a.pts, px, py);
    const b = areaBBox(a);
    if (px < b[0] || px > b[2] || py < b[1] || py > b[3]) return false;
    return brushCanvas(a).getContext("2d", { willReadFrequently: true }).getImageData(Math.floor(px), Math.floor(py), 1, 1).data[3] > 20;
  }
  function newArea(l, props, focus) {
    l.areas = l.areas || [];
    const a = { id: Math.max(0, ...l.areas.map((x) => x.id)) + 1, prompt: "", mode: "add", seed: Math.floor(Math.random() * 1e6), on: true, ...props };
    l.areas.push(a); S.areaSel = a.id; if (focus) S.areaFocus = a.id;
    renderProps(); draw(); save();
    status("Area added: describe what goes there, then Apply areas.");
    return a;
  }
  function finishLasso() {
    const L = S.areaLasso; S.areaLasso = null; S.areaDraw = null;
    const l = L && S.layers.find((x) => x.id === L.lid);
    if (!l) { renderProps(); draw(); return; }
    const pts = simplify(L.pts.map((p) => clampPt(p[0], p[1])), 2 / S.view.z).map((p) => p.map(Math.round));
    if (pts.length < 3 || polyArea(pts) < 64) { status("That shape is too small: draw a bigger one."); renderProps(); draw(); return; }
    if (l.type === "panel") return fillPanelPoly(l, pts);
    newArea(l, { shape: "poly", pts }, true);
  }
  // mouse: drawing tools (S.areaDraw = {lid, tool: rect | lasso | brush, aid}) and editing the selected layer's areas
  function areaMouseDown(e, px, py) {
    const D = S.areaDraw, near = 9 / S.view.z;
    if (D) {
      const l = S.layers.find((x) => x.id === D.lid);
      if (!l || (l.locked && !D.panel) || !shown(l)) { S.areaDraw = null; S.areaLasso = null; return false; }
      if (e.button !== 0) return true;
      if (D.tool === "rect") { S.drag = { area: "rect", l, x0: px, y0: py, x1: px, y1: py }; return true; }
      if (D.tool === "lasso") {
        const L = S.areaLasso;
        if (L && L.pts.length >= 3 && Math.hypot(px - L.pts[0][0], py - L.pts[0][1]) < near) { finishLasso(); return true; }
        if (L) L.pts.push([px, py]); else S.areaLasso = { lid: l.id, pts: [[px, py]] };
        S.drag = { area: "lasso", traced: 0 }; return true;
      }
      if (D.tool === "brush") {
        let a = (l.areas || []).find((x) => x.id === D.aid && x.shape === "brush");
        if (!a) { a = newArea(l, { shape: "brush", brush: "" }); D.aid = a.id; }
        S.drag = { area: "brush", a, erase: e.altKey || !!D.erase, last: [px, py] };
        brushPaint(a, px, py, null, S.drag.erase); return true;
      }
    }
    const l = S.layers.find((x) => x.id === S.sel);
    if (!l || l.type !== "blank" || l.locked || !shown(l) || !(l.areas || []).length) return false;
    const sel = l.areas.find((a) => a.id === S.areaSel);
    if (sel && normArea(sel).shape === "poly") {
      const i = sel.pts.findIndex((p) => Math.hypot(p[0] - px, p[1] - py) < near);
      if (i >= 0 && (e.button === 2 || e.altKey)) {
        if (sel.pts.length > 3) { sel.pts.splice(i, 1); save(); renderProps(); draw(); } else status("A shape needs at least 3 points.");
        return true;
      }
      if (i >= 0 && e.button === 0) { S.drag = { area: "pt", a: sel, i, k0: shapeKey(sel) }; return true; }
    }
    if (e.button !== 0) return false;
    const hit = [...l.areas].reverse().find((a) => areaHit(normArea(a), px, py));
    if (!hit) return false;
    if (S.areaSel !== hit.id) { S.areaSel = hit.id; renderProps(); }
    S.drag = hit.shape === "poly" ? { area: "move", a: hit, p0: [px, py], pts0: hit.pts.map((p) => p.slice()), k0: shapeKey(hit) } : { area: "noop" };
    draw(); return true;
  }
  function areaMouseMove(d, px, py) {
    if (d.area === "rect") { d.x1 = px; d.y1 = py; }
    else if (d.area === "lasso") {
      const L = S.areaLasso, q = L.pts[L.pts.length - 1];
      if (Math.hypot(px - q[0], py - q[1]) > 5 / S.view.z) { L.pts.push([px, py]); d.traced++; }
    }
    else if (d.area === "brush") { brushPaint(d.a, px, py, d.last, d.erase); d.last = [px, py]; }
    else if (d.area === "pt") d.a.pts[d.i] = clampPt(px, py);
    else if (d.area === "move") {
      const b = d.pts0.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.max(m[2], p[0]), Math.max(m[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
      const dx = Math.max(-b[0], Math.min(S.scale.width - b[2], px - d.p0[0])), dy = Math.max(-b[1], Math.min(S.scale.height - b[3], py - d.p0[1]));
      d.a.pts = d.pts0.map((p) => [p[0] + dx, p[1] + dy]);
    }
  }
  function areaMouseUp(e) {
    const d = S.drag; S.drag = null;
    if (d.area === "rect") {
      const r = cv.getBoundingClientRect(); [d.x1, d.y1] = toPlate(e.clientX - r.left, e.clientY - r.top); S.areaDraw = null;
      const [x0, x1] = [d.x0, d.x1].map((v) => Math.round(Math.max(0, Math.min(S.scale.width, v)))).sort((a, b) => a - b);
      const [y0, y1] = [d.y0, d.y1].map((v) => Math.round(Math.max(0, Math.min(S.scale.height, v)))).sort((a, b) => a - b);
      if (x1 - x0 < 8 || y1 - y0 < 8) { status("That area is too small: drag a bigger rectangle."); renderProps(); draw(); return; }
      if (d.l.type === "panel") return fillPanelPoly(d.l, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
      newArea(d.l, { shape: "poly", pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }, true); return;
    }
    if (d.area === "lasso") { if (d.traced >= 5) finishLasso(); draw(); return; }
    if (d.area === "brush") { d.a.brush = brushCanvas(d.a).toDataURL("image/png"); d.a.bbox = d.a.bbox && d.a.bbox.map(Math.round); save(); renderProps(); draw(); return; }
    if (d.area === "pt" || d.area === "move") {
      d.a.pts = d.a.pts.map((p) => p.map(Math.round));
      if (shapeKey(d.a) !== d.k0) { save(); renderProps(); }
      draw();
    }
  }
  function areaDblClick(px, py) {
    if (S.areaLasso) { finishLasso(); return true; }
    const l = S.layers.find((x) => x.id === S.sel), a = l && l.type === "blank" && !l.locked && (l.areas || []).find((x) => x.id === S.areaSel);
    if (!a || normArea(a).shape !== "poly") return false;
    const P = a.pts; let best = -1, bd = 10 / S.view.z;
    for (let i = 0; i < P.length; i++) {
      const [ax, ay] = P[i], [bx, by] = P[(i + 1) % P.length], vx = bx - ax, vy = by - ay;
      const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)));
      const dd = Math.hypot(px - ax - t * vx, py - ay - t * vy); if (dd < bd) { bd = dd; best = i; }
    }
    if (best < 0) return false;
    P.splice(best + 1, 0, [Math.round(px), Math.round(py)]); save(); renderProps(); draw(); return true;
  }
  async function applyAreas() {
    const st = areaState(), list = areaList(), P = curPanel();
    if (!list.length) { status("No areas to paint: draw one and give it a prompt."); return; }
    if (st.current && areaOcc()) { status("The areas are already painted."); return; }
    const loc = { ...S.loc }, steps = st.steps.slice(0, st.done);
    S.areaBusy = true; renderProps();
    try {
      for (let i = st.done; i < list.length; i++) {
        const a = list[i], prev = i ? steps[i - 1].image : null;
        const im = await runRecipe("area_paint", { location: loc.id, view: loc.view, lighting: loc.lighting, image: prev,
          ...(a.shape === "brush" ? { mask: a.brush } : { points: a.pts }), prompt: a.prompt.trim(), mode: a.mode, seed: a.seed,
          ...(a.lora ? { lora: a.lora, lora_weight: a.loraW ?? 0.8 } : {}) },
          (m) => status(`Area ${i + 1} of ${list.length}: ${m}`), `prompt area ${i + 1}`);
        steps.push({ key: st.keys[i], image: { subfolder: im.subfolder, filename: im.filename, type: "output" } });
        P.areaPlate = { steps: steps.slice() };
        if (P === curPanel()) save();
        draw();
      }
      let added = 0;
      try {
        status("Finding what the areas added (so it can hide characters)...");
        const oc = await areaObjects(list, steps, loc);
        P.areaPlate = { steps: steps.slice(), occ: oc }; added = oc.objects.length;
        if (P === curPanel()) { save(); await loadObjects(false, false); }
      } catch (e) { console.warn("area objects", e); }
      status(`Painted ${list.length - st.done} area${list.length - st.done > 1 ? "s" : ""}${st.done ? ` (${st.done} reused)` : ""}` +
        `${added ? `; ${added} added thing${added > 1 ? "s" : ""} can hide characters` : ""}. Make Panel uses this copy of the location.`);
    } catch (e) { status("Prompt areas: " + e.message); }
    finally { S.areaBusy = false; renderProps(); draw(); }
  }
  function drawAreas() {
    const [ox, oy] = toScreen(0, 0), W = S.scale.width * S.view.z, H = S.scale.height * S.view.z;
    ctx.save(); ctx.font = "12px Segoe UI"; ctx.textAlign = "left";
    const label = (x, y, col, t) => {
      const [sx, sy] = toScreen(x, y), tw = ctx.measureText(t).width + 8;
      ctx.setLineDash([]); ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(sx, sy - 16, tw, 16); ctx.fillStyle = col; ctx.fillText(t, sx + 4, sy - 4);
    };
    const path = (P) => { ctx.beginPath(); P.forEach(([x, y], i) => { const [sx, sy] = toScreen(x, y); i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }); };
    let n = 0;
    for (const l of areaLayers()) {
      const on = l.id === S.sel || S.multi.has(l.id);
      for (const a of (l.areas || []).map(normArea)) {
        const live = areaOn(a); if (live) n++;
        if (!hasShape(a) && !areaCv.has(a)) continue;
        const sel = l.id === S.sel && a.id === S.areaSel, col = !live ? "rgba(175,175,175,.95)" : on ? "rgba(255,120,200,1)" : "rgba(255,120,200,.55)";
        const bb = areaBBox(a);
        if (a.shape === "brush") {
          ctx.globalAlpha = sel ? 1 : on ? 0.8 : 0.45; ctx.drawImage(brushTint(a), ox, oy, W, H); ctx.globalAlpha = 1;
          if (sel) { const [x0, y0] = toScreen(bb[0], bb[1]), [x1, y1] = toScreen(bb[2], bb[3]); ctx.setLineDash([3, 3]); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); }
        } else {
          path(a.pts); ctx.closePath();
          if (sel) { ctx.fillStyle = "rgba(255,120,200,.12)"; ctx.fill(); }
          ctx.setLineDash(sel ? [] : on ? [6, 4] : [3, 4]); ctx.strokeStyle = col; ctx.lineWidth = sel ? 2 : 1.5; ctx.stroke();
          if (sel && !l.locked) for (const [x, y] of a.pts) {
            const [sx, sy] = toScreen(x, y); ctx.setLineDash([]); ctx.fillStyle = "#fff"; ctx.strokeStyle = "#b0307a"; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.rect(sx - 4, sy - 4, 8, 8); ctx.fill(); ctx.stroke();
          }
        }
        if (on || S.areaDraw) label(bb[0], bb[1], col, `${live ? n : "–"} ${(a.prompt || "(no prompt)").trim().slice(0, 40)}`);
      }
    }
    const d = S.drag;
    if (d && d.area === "rect") {
      const [x0, y0] = toScreen(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1)), [x1, y1] = toScreen(Math.max(d.x0, d.x1), Math.max(d.y0, d.y1));
      ctx.setLineDash([4, 3]); ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    }
    if (S.areaLasso) {
      const P = S.areaLasso.pts; path(S.mouse && !(d && d.area === "lasso" && d.traced) ? P.concat([S.mouse]) : P);
      ctx.setLineDash([4, 3]); ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke();
      const [fx, fy] = toScreen(P[0][0], P[0][1]); ctx.setLineDash([]); ctx.fillStyle = "#ff78c8"; ctx.beginPath(); ctx.arc(fx, fy, 6, 0, 7); ctx.fill();
    }
    if (((S.areaDraw && S.areaDraw.tool === "brush") || (S.tool === "area" && S.areaSub === "brush" && !S.areaDraw)) && S.mouse) {
      const [sx, sy] = toScreen(S.mouse[0], S.mouse[1]); ctx.setLineDash([]); ctx.strokeStyle = S.areaDraw && S.areaDraw.erase ? "#ff7070" : "#ff9ad5";
      ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(sx, sy, S.brush / 2, 0, 7); ctx.stroke();
    }
    ctx.restore();
  }
  S.areaSub = LS.get("areaSub", "brush");
  function areaToolTarget() {                  // the Area tool draws on the selected empty layer, else the one it used last, else a new one
    let l = S.layers.find((x) => x.id === S.sel);
    const ok = (x) => x && x.type === "blank" && !x.locked && shown(x);
    if (!ok(l)) l = S.layers.find((x) => x.id === S.areaLayer && ok(x));
    if (!l) { newBlank(); l = S.layers[S.layers.length - 1]; }
    S.areaLayer = l.id;
    if (S.sel !== l.id || S.multi.size) { S.sel = l.id; S.multi.clear(); renderLayers(); renderProps(); }
    return l;
  }
  function areaToolDown() {
    const l = areaToolTarget(), D = S.areaDraw;
    if (!D || D.lid !== l.id || D.tool !== S.areaSub) S.areaDraw = { lid: l.id, tool: S.areaSub, paint: false, erase: false, fromTool: true };
  }
  function setAreaSub(sub) {
    S.areaSub = sub; LS.set("areaSub", sub);
    if (S.areaDraw && S.areaDraw.fromTool) { S.areaDraw = null; S.areaLasso = null; }
    setTool("area"); draw();
  }
  async function areaLoras() {                // SDXL LoRAs for prompt areas (Qwen ones and the _archive folder left out)
    if (!S.loraList) {
      S.loraList = [];
      try { S.loraList = (await api("/models/loras")).filter((f) => !/^(_archive|qwen)[\\/]/i.test(f) && !/_steps_\d+_?\.safetensors$/i.test(f)); } catch (e) { /* none */ }
      renderProps();
    }
    return S.loraList;
  }
  function setAreaTool(l, tool, aid) {
    const D = S.areaDraw;
    S.areaLasso = null;
    const same = D && D.lid === l.id && D.tool === tool && (aid ? D.paint && D.aid === aid : !D.paint);   // clicking the active tool turns it off
    S.areaDraw = same ? null : { lid: l.id, tool, aid, paint: !!aid, erase: false };
    renderProps(); draw();
  }
  function blankProps(l) {
    if (!S.loraList) areaLoras();
    const st = areaState(), list = areaList(), D = S.areaDraw && S.areaDraw.lid === l.id ? S.areaDraw : null;
    const mine = (l.areas || []).map(normArea), num = (a) => list.indexOf(a) + 1;
    const tb = (t, txt, tip) => `<button class="aTool${D && D.tool === t && !D.paint ? " cur" : ""}" data-t="${t}" title="${tip}"${l.locked ? " disabled" : ""}>${txt}</button>`;
    const help = !D ? `Pick a tool, then draw on the location. Click an area to select it: drag its points to reshape it, double-click
        an edge to add a point, right-click (or Alt+click) a point to remove it, drag inside to move it.`
      : D.tool === "rect" ? "Drag a rectangle on the location. Its 4 corners can be moved afterwards."
      : D.tool === "lasso" ? "Click point by point (click the first point, double-click or press Enter to close), or hold the button and trace the outline. Esc cancels."
      : `Paint the area; hold Alt (or tick Erase) to erase. [ and ] change the size. Click the tool again when done.`;
    $("props").innerHTML = `<div class="row"><span>Name</span><input id="bName" value="${esc(l.name)}"></div>
      <h3 style="margin-top:10px">Prompt areas</h3>
      <p class="note">Draw an area on the location and say what goes there ("a potted plant", "a framed poster"). The areas are
        painted into this panel's own copy of the location; the location itself doesn't change.</p>
      <div class="btns area-tools">${tb("rect", "Rectangle", "Drag a rectangle")}${tb("lasso", "Shape", "Click points or trace an outline")}${tb("brush", "Brush", "Paint a new area")}</div>
      ${D && D.tool === "brush" ? `<div class="row"><span>Brush size</span><input type="range" id="aBrush" min="4" max="200" value="${S.brush}"></div>
        <label class="note" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="aErase"${D.erase ? " checked" : ""}> Erase (or hold Alt)</label>` : ""}
      <p class="note">${help}</p>
      ${mine.map((a) => `<div class="area-item${a.id === S.areaSel ? " cur" : ""}" data-a="${a.id}">
        <div class="row ar"><b class="aPick" style="min-width:16px;cursor:pointer" title="Select it on the canvas">${areaOn(a) ? num(a) : "–"}</b>
          <span class="aKind note" title="${a.shape === "brush" ? "Painted with the brush" : "A shape with movable points"}">${a.shape === "brush" ? "brush" : `${(a.pts || []).length} pts`}</span>
          <label title="Use this area"><input type="checkbox" class="aOn" ${a.on !== false ? "checked" : ""}> on</label>
          <select class="aMode" title="Add something: new things appear (repaint 0.95). Change what's there: keeps the layout (0.75).">
            <option value="add"${a.mode === "add" ? " selected" : ""}>Add something</option>
            <option value="change"${a.mode === "change" ? " selected" : ""}>Change what's there</option></select>
          <button class="aDel mini danger" title="Delete this area">✕</button></div>
        <textarea class="aPrompt" rows="2" placeholder="What goes in this area">${esc(a.prompt || "")}</textarea>
        <div class="row ar"><span>Seed</span><input class="aSeed num" inputmode="decimal" value="${a.seed}">
          <button class="aNew mini" title="Another seed: a different take">New seed</button>
          ${a.shape === "brush" ? `<button class="aPaint mini${D && D.paint && D.aid === a.id ? " cur" : ""}" title="Paint more of this area (or erase)"${l.locked ? " disabled" : ""}>${D && D.paint && D.aid === a.id ? "Painting" : "Paint"}</button>` : ""}
          <span class="note">${(() => { const b = areaBBox(a); return `${Math.round(b[2] - b[0])} x ${Math.round(b[3] - b[1])} px`; })()}</span></div>
        <div class="row ar"><span>LoRA</span><select class="aLora" title="Optional: a trained item, place or style LoRA for this area (put its trigger word in the prompt)">
          <option value="">none</option>${(S.loraList || []).concat(a.lora && !(S.loraList || []).includes(a.lora) ? [a.lora] : []).map((f) =>
            `<option value="${esc(f)}" ${a.lora === f ? "selected" : ""}>${esc(f.replace(/\.safetensors$/, ""))}</option>`).join("")}</select>
          ${a.lora ? `<input class="aLoraW num" inputmode="decimal" value="${a.loraW ?? 0.8}" title="LoRA strength" style="width:52px">` : ""}</div></div>`).join("")}
      <div class="btns"><button id="aApply"${S.areaBusy || !list.length || (st.current && areaOcc()) ? " disabled" : ""}>${S.areaBusy ? "Painting..." : "Apply areas"}</button></div>
      <p class="note aState">${!list.length ? "No areas with a prompt yet." : st.current ? `Painted: the canvas and Make Panel use this copy (${list.length} area${list.length > 1 ? "s" : ""}).`
        : `Areas changed: Apply to paint ${list.length - st.done} of ${list.length}${st.done ? ` (the first ${st.done} are reused)` : ""}, about 15 s each. Until then the canvas and Make Panel use the plain location.`}</p>
      <p class="note">Areas of all visible empty layers are painted in layer order. Limits: things you add aren't known to the
        walls and objects (characters aren't hidden behind them), and they fill the area you draw.</p>`;
    $("bName").onchange = (e) => { l.name = e.target.value.trim() || l.name; renderLayers(); save(); };
    document.querySelectorAll("#props .aTool").forEach((b) => (b.onclick = () => setAreaTool(l, b.dataset.t)));
    if ($("aBrush")) $("aBrush").oninput = (e) => { S.brush = +e.target.value; draw(); };
    if ($("aErase")) $("aErase").onchange = (e) => { D.erase = e.target.checked; draw(); };
    $("aApply").onclick = applyAreas;
    document.querySelectorAll("#props .area-item").forEach((el) => {
      const a = mine.find((x) => x.id === +el.dataset.a), q = (s) => el.querySelector(s);
      const ch = (fn, re) => (e) => { fn(e); save(); draw(); if (re) renderProps(); else refreshAreaNote(); };
      q(".aPick").onclick = () => { S.areaSel = a.id; renderProps(); draw(); };
      q(".aOn").onchange = ch((e) => (a.on = e.target.checked), true);
      q(".aMode").onchange = ch((e) => (a.mode = e.target.value));
      q(".aPrompt").oninput = ch((e) => (a.prompt = e.target.value));
      q(".aPrompt").onchange = () => renderProps();
      q(".aSeed").onchange = ch((e) => { const v = parseInt(e.target.value, 10); if (Number.isFinite(v) && v >= 0) a.seed = v; e.target.value = a.seed; });
      q(".aNew").onclick = ch(() => (a.seed = Math.floor(Math.random() * 1e6)), true);
      q(".aDel").onclick = ch(() => { l.areas = l.areas.filter((x) => x !== a); if (S.areaDraw && S.areaDraw.aid === a.id) S.areaDraw = null; }, true);
      if (q(".aPaint")) q(".aPaint").onclick = () => { S.areaSel = a.id; setAreaTool(l, "brush", a.id); };
      q(".aLora").onchange = ch((e) => { a.lora = e.target.value || undefined; if (!a.lora) delete a.loraW; }, true);
      if (q(".aLoraW")) q(".aLoraW").onchange = ch((e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) a.loraW = Math.max(-2, Math.min(2, v)); e.target.value = a.loraW ?? 0.8; });
    });
    if (S.areaFocus) { const t = document.querySelector(`#props .area-item[data-a="${S.areaFocus}"] .aPrompt`); S.areaFocus = null; if (t) t.focus(); }
  }
  function refreshAreaNote() {                 // while typing: only the Apply button state, no re-render (keeps the caret)
    const b = $("aApply"); if (!b) return;
    const st = areaState(); b.disabled = S.areaBusy || !areaList().length || (st.current && !!areaOcc());
  }
  function deleteArea() {                      // Delete key with an area selected: only that area, not the layer
    const l = S.layers.find((x) => x.id === S.sel), a = l && l.type === "blank" && !l.locked && (l.areas || []).find((x) => x.id === S.areaSel);
    if (!a) return false;
    l.areas = l.areas.filter((x) => x !== a); S.areaSel = null; renderProps(); draw(); save(); status("Area deleted.");
    return true;
  }
  function cloneLayer(l, dx) {
    const { img, job, mask, _tint, maskUsed, fixJob, err, preview, _pkey, ...keep } = l;
    const c = JSON.parse(JSON.stringify(keep));
    c.id = uid++; c.name = `${l.name} copy`;
    if (c.type === "character") { c.x += dx; c.seat = null; c.wall = null; }
    if (c.type === "crowd" && c.single && c.figures) { c.figures = c.figures.map((f) => ({ ...f, x: f.x + dx })); c.region = personRect(c); }
    else if (c.type === "crowd") { c.region = c.region.map((v, i) => (i % 2 === 0 ? v + dx : v)); c.imgUrl = null; delete c.history; }   // whole crowd: render it again
    S.layers.push(c);
    if (c.imgUrl) loadLayerImage(c, c.imgUrl).then(() => { if (c.type === "crowd" && c.single) bakeMove(c); }).catch(() => {});
    if (c.type === "crowd" && !c.single) crowdPreview(c);
    return c;
  }
  const dupOk = (l) => (l.type === "character" && !l.pairedIn) || l.type === "crowd" || l.type === "blank" || l.type === "group";
  function duplicateSel() {
    const ls = selList().filter(dupOk), dx = Math.round(S.scale.width * 0.05), made = [];
    const skipped = selList().length - ls.length;
    if (!ls.length) { status("Duplicate works on characters, people, crowds, empty layers and groups (not the location, pairs or panels)."); return; }
    for (const l of ls) {
      if (l.type === "group") {
        const g = newGroup(`${l.name} copy`);
        membersOf(l).filter(dupOk).forEach((m) => { const c = cloneLayer(m, dx); c.group = g.id; });
        made.push(g);
      } else { const c = cloneLayer(l, dx); if (selList().some((x) => x.type === "group" && x.id === l.group)) delete c.group; made.push(c); }
    }
    S.sel = made[0].id; S.multi = new Set(made.slice(1).map((x) => x.id));
    renderLayers(); renderProps(); draw(); save();
    status(`Duplicated ${made.length} layer${made.length > 1 ? "s" : ""}${skipped ? ` (${skipped} skipped: the location, pairs and panels can't be duplicated)` : ""}.`);
  }
  function groupSel() {
    const ms = new Set();
    for (const l of selList()) (l.type === "group" ? membersOf(l) : [l]).filter((m) => (isFigure(m) && !m.pairedIn) || m.type === "blank").forEach((m) => ms.add(m));
    if (!ms.size) { status("Select characters, people, crowds or empty layers to group."); return; }
    const name = prompt("Name of the new group:", `Group ${S.layers.filter((x) => x.type === "group").length + 1}`);
    if (!name) return;
    const old = selList().filter((x) => x.type === "group");
    const g = newGroup(name.trim()); ms.forEach((m) => (m.group = g.id));
    S.layers = S.layers.filter((x) => !(x.type === "group" && old.includes(x) && !membersOf(x).length));   // emptied groups go
    S.sel = g.id; S.multi.clear(); renderLayers(); renderProps(); draw(); save();
  }
  function multiProps() {
    const ls = selList();
    $("props").innerHTML = `<div class="kv"><b>${ls.length} layers selected</b></div>
      ${ls.map((l) => `<div class="row msel-row">${layerIcon(l)}<span class="gm" data-id="${l.id}" style="cursor:pointer;text-decoration:underline">${esc(l.name)}</span>
        <button class="mOut mini" data-id="${l.id}" title="Take it out of the selection">Deselect</button></div>`).join("")}
      <div class="btns"><button id="mGroup" title="Put them in a new group">Group</button><button id="mDup" title="Copies next to the originals">Duplicate</button>
        <button class="danger" id="mDel">Delete</button></div>
      <p class="note">Ctrl+click (Cmd on Mac) adds or removes a layer; Shift+click in the list selects a range. Drag any of them on
        the canvas to move them together. Click one name to edit only that layer.</p>`;
    document.querySelectorAll("#props .gm").forEach((el) => (el.onclick = () => { S.sel = +el.dataset.id; S.multi.clear(); renderLayers(); renderProps(); draw(); }));
    document.querySelectorAll("#props .mOut").forEach((b) => (b.onclick = () => { toggleSel(+b.dataset.id); renderLayers(); renderProps(); draw(); }));
    $("mGroup").onclick = groupSel; $("mDup").onclick = duplicateSel; $("mDel").onclick = () => deleteSel();
  }

  // Render icon = studio/icons/render.svg used as a stencil (CSS .ic-render); edit that file to change it.
  // Adapted from "Render" by Fahad Hashmi from Noun Project (CC BY 3.0): credits in CREDITS.md
  const RENDER_IC = `<span class="ic-render" aria-hidden="true"></span>`;
  const EYE = `<svg viewBox="0 0 24 24"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>`;
  const LOCK = `<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/></svg>`;
  // Layer type icons (BACKLOG 41): one table keyed by kind; a new layer / asset type only adds an entry here
  // (and a case in layerKind). Unknown kinds get "default". Page mode uses the same table through CS.layerIcon.
  const svgI = (body) => `<svg viewBox="0 0 24 24">${body}</svg>`;
  const LAYER_ICONS = {
    character: ["Character", svgI('<circle cx="12" cy="7" r="3.5"/><path d="M5 21c0-4.4 3.1-7.5 7-7.5s7 3.1 7 7.5"/>')],
    creature: ["Creature", svgI('<circle cx="12" cy="15" r="4"/><circle cx="5.5" cy="9.5" r="2"/><circle cx="9.5" cy="5.5" r="2"/><circle cx="14.5" cy="5.5" r="2"/><circle cx="18.5" cy="9.5" r="2"/>')],
    pair: ["Pair (two characters)", svgI('<circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="8" r="3"/><path d="M2.5 20c0-3.6 2.4-6 5.5-6s5.5 2.4 5.5 6M12.5 14.6c1.1-.4 2.5-.6 4-.6 3.1 0 5 2.4 5 6"/>')],
    crowd: ["Crowd", svgI('<circle cx="6" cy="9" r="2.3"/><circle cx="12" cy="7" r="2.6"/><circle cx="18" cy="9" r="2.3"/><path d="M2 19c0-3 1.8-5 4-5M22 19c0-3-1.8-5-4-5M7.5 20c0-3.4 2-5.8 4.5-5.8s4.5 2.4 4.5 5.8"/>')],
    person: ["Person (from a split crowd)", svgI('<circle cx="12" cy="7" r="3"/><path d="M7 21c0-4 2.2-7 5-7s5 3 5 7"/><path d="M3 21h3M18 21h3" opacity=".6"/>')],
    plate: ["Location (plate)", svgI('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/><circle cx="16" cy="8.5" r="1.6"/>')],
    panel: ["Finished panel", svgI('<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M3 12h9M12 3v18M12 15h9"/>')],
    panel_bw: ["Finished panel, black & white", svgI('<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M3 3l18 18" /><circle cx="8" cy="15" r="1" fill="currentColor"/><circle cx="11" cy="18" r="1" fill="currentColor"/><circle cx="7" cy="19" r=".8" fill="currentColor"/>')],
    panel_fx: ["Finished panel with effect lines", svgI('<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M12 12L5 5M12 12l7-7M12 12l-7 7M12 12l7 7M12 12V4M12 12h8"/>')],
    group: ["Group", svgI('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>')],
    item: ["Item", svgI('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>')],
    pose: ["Pose", svgI('<circle cx="12" cy="4.5" r="2"/><path d="M12 7v7M12 9l-5 3M12 9l5-4M12 14l-4 7M12 14l4 6"/>')],
    frame: ["Frame", svgI('<rect x="3" y="3" width="18" height="18" rx="1.5"/><rect x="6.5" y="6.5" width="11" height="11"/>')],
    bubble: ["Speech bubble", svgI('<path d="M4 5h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>')],
    default: ["Layer", svgI('<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>')],
  };
  function layerKind(l) {
    if (l.type === "character") return l.creature ? "creature" : "character";
    if (l.type === "crowd") return l.single ? "person" : "crowd";
    if (l.type === "panel") return l.fxOf ? "panel_fx" : l.bwOf ? "panel_bw" : "panel";
    return l.type || "default";
  }
  function layerIcon(kind) {                   // kind = layer object or kind string
    const k = typeof kind === "string" ? kind : layerKind(kind), [lb, svg] = LAYER_ICONS[k] || LAYER_ICONS.default;
    return `<span class="ltype ltype-${LAYER_ICONS[k] ? k : "default"}" title="${lb}">${svg}</span>`;
  }
  const FLIP = `<svg viewBox="0 0 24 24"><path d="M12 3v18"/><path d="M9 7 3 17h6z"/><path d="M15 7l6 10h-6z"/></svg>`;
  const UNLOCK = `<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 7.7-1.5"/></svg>`;
  // ---------- Finish (bottom of the right sidebar): what Make Panel will use + the finishing actions ----------
  const finPanel = () => { const sel = S.layers.find((x) => x.id === S.sel && x.type === "panel");
    return sel || S.layers.filter((x) => x.type === "panel" && x.visible).pop() || S.layers.filter((x) => x.type === "panel").pop(); };
  function renderFinish() {
    const info = $("finInfo"); if (!info || !S.project) return;
    const h0 = $("secFinish").offsetHeight;
    if (S.mode === "page") {
      const p = (S.project.pages || []).find((x) => x.id === S.pageId);
      const fr = p ? p.frames || [] : [], filled = fr.filter((f) => f.panelId).length;
      info.innerHTML = p ? `<b>${esc(p.name)}</b> · ${fr.length} frame${fr.length === 1 ? "" : "s"}, ${filled} with a panel · ${(p.bubbles || []).length} bubble${(p.bubbles || []).length === 1 ? "" : "s"}` : "";
    } else {
      const figs = S.layers.filter((l) => isFigure(l) && shown(l)), todo = figs.filter(needsRender).length;
      const P = curPanel() || {}, c = P.compose || {}, fp = finPanel();
      const opts = [c.on ? "Compose" : "paste + blend", P.hands !== false ? "fix hands" : null, P.bw && P.bw.on ? "B&W" : null].filter(Boolean);
      info.innerHTML = figs.length ? `${figs.length - todo} of ${figs.length} figure${figs.length === 1 ? "" : "s"} rendered${todo ? ` · <b>${todo} to render</b>` : ""} · ${opts.join(", ")}`
        : `No characters placed yet (Place tool, P).`;
      const el = $("finPrompt"), focused = el.contains(document.activeElement);
      if (!focused) el.innerHTML = `<label class="chk"><input type="checkbox" id="finCmp" ${c.on ? "checked" : ""}> Compose with Qwen (what happens in the scene)</label>
        ${c.on ? `<textarea id="finTxt" rows="2" placeholder="e.g. Iris and Dorian talk, Ichigo waves at them (optional)">${esc(c.text || "")}</textarea>` : ""}`;
      const cmSet = (f) => { const Pn = curPanel(); if (!Pn) return; Pn.compose = Pn.compose || {}; f(Pn.compose); save(); };
      if (!focused) {
        $("finCmp").onchange = (e) => { cmSet((c2) => (c2.on = e.target.checked)); renderFinish(); if (S.layers.find((x) => x.id === S.sel && x.type === "plate")) renderProps(); };
        if ($("finTxt")) $("finTxt").onchange = (e) => { cmSet((c2) => (c2.text = e.target.value)); if (S.layers.find((x) => x.id === S.sel && x.type === "plate")) renderProps(); };
      }
      const sl = S.layers.find((x) => x.id === S.sel), fl = $("finLayer");
      if (sl && sl.type !== "plate" && sl.type !== "group") {
        const fig = isFigure(sl), what = sl.type === "pair" ? "Unpair" : "Delete";
        fl.innerHTML = `<span class="fin-name" title="${esc(sl.name)}">${esc(sl.name)}</span>
          ${fig ? `<button id="finRender" ${sl.job ? "disabled" : ""} title="Render the selected layer (new image, same settings)">${RENDER_IC}${sl.job ? "Rendering..." : sl.img ? "Re-render" : "Render"}</button>` : ""}
          <button class="danger" id="finDel" title="${what} the selected layer">${what}</button>`;
        fl.hidden = false;
        if ($("finRender")) $("finRender").onclick = () => renderLayer(sl);
        $("finDel").onclick = () => deleteSel();
      } else { fl.hidden = true; fl.innerHTML = ""; }
      $("renderAll").disabled = !todo;
      $("panelExport").disabled = !fp;
      $("panelExport").title = fp ? `Download "${fp.name}" as PNG` : "Make Panel first";
    }
    if ($("secFinish").offsetHeight !== h0) layoutSide();
  }
  function exportPanel() {
    const fp = finPanel(); if (!fp || !fp.imgUrl) return;
    const a = document.createElement("a");
    a.href = fp.imgUrl; a.download = `${S.project.id}_${(curPanel() || {}).name || "panel"}_${fp.name}`.replace(/[^\w.-]+/g, "_") + ".png";
    document.body.appendChild(a); a.click(); a.remove();
    status(`Downloaded "${fp.name}".`);
  }

  function renderLayers() {
    renderFinish();
    if (!S.project) { $("layers").innerHTML = ""; return; }
    if (S.mode === "page" && window.CSPages) return window.CSPages.renderLayers();
    const list = orderedLayers().slice().reverse();   // top of the list = front
    const rows = [], done = new Set();             // a group's header + members sit where its frontmost member is
    const groups = S.layers.filter((x) => x.type === "group");
    groups.filter((g) => !membersOf(g).length).forEach((g) => rows.push(g));
    for (const l of list) {
      const g = groupOf(l);
      if (!g) { rows.push(l); continue; }
      if (done.has(g.id)) continue;
      done.add(g.id); rows.push(g);
      if (g.open) list.filter((x) => x.group === g.id).forEach((x) => rows.push(x));
    }
    const groupRow = (g) => `
      <div class="layer group ${S.sel === g.id ? "sel" : ""}" data-id="${g.id}">
        ${layerIcon("group")}
        <span class="fold" data-act="fold" title="${g.open ? "Fold" : "Unfold"}">${g.open ? "&#x25BE;" : "&#x25B8;"}</span>
        <span class="name" title="${esc(g.name)}"><b>${esc(g.name)}</b> <i class="gcount">${membersOf(g).length}</i></span>
        <span class="eye ${g.visible ? "" : "off"}" data-act="eye" title="Show / hide the whole group">${EYE}</span>
        <span class="lock ${g.locked ? "on" : ""}" data-act="lock" title="Lock / unlock the whole group">${g.locked ? LOCK : UNLOCK}</span>
      </div>`;
    const nSel = selList().filter((x) => x.type !== "plate").length;
    const tools = `<div class="ltools">
      <button id="lNew" title="New empty layer (prompt areas will draw on it)">+ New</button>
      <button id="lDup" ${nSel ? "" : "disabled"} title="Duplicate the selected layer(s)">Duplicate</button>
      <button id="lDel" class="danger" ${nSel ? "" : "disabled"} title="Delete the selected layer(s) (Delete key)">Delete</button>
      <span class="grow"></span>${nSel > 1 ? `<span class="kv">${nSel} selected</span>` : ""}</div>`;
    $("layers").innerHTML = tools + rows.map((l) => l.type === "group" ? groupRow(l).replace('class="layer group ', `class="layer group ${S.multi.has(l.id) ? "msel" : ""} `) : `
      <div class="layer ${S.sel === l.id ? "sel" : ""} ${S.multi.has(l.id) ? "msel" : ""} ${groupOf(l) ? "member" : ""}" data-id="${l.id}">
        ${layerIcon(l)}
        <span class="thumb" style="background:${thumbOf(l)}"></span>
        <span class="name" title="${esc(l.name)}">${esc(l.name)}</span>
        ${l.type === "character" ? `<span class="flip ${l.flip ? "on" : ""}" data-act="flip" title="Flip left / right${l.flip ? " (flipped)" : ""}">${FLIP}</span>` : ""}
        ${isFigure(l) ? `<button class="lr ${needsRender(l) ? "todo" : ""}" data-act="render" ${l.job ? "disabled" : ""}
          title="${l.job ? "Rendering..." : needsRender(l) ? "New or changed: render it" : "Render again (new image, same settings)"}" aria-label="Render">${l.job ? "..." : RENDER_IC}</button>` : ""}
        <span class="eye ${l.visible ? "" : "off"}" data-act="eye" title="Show / hide">${EYE}</span>
        <span class="lock ${l.locked ? "on" : ""}" ${l.type === "plate" ? 'title="The plate is always locked"' : 'data-act="lock" title="Lock / unlock (a locked layer cannot be dragged)"'}>${l.locked ? LOCK : UNLOCK}</span>
      </div>`).join("") + `<p class="note">${S.autoDepth ? "Auto depth: nearer characters are drawn in front." : ""}</p>`;
    $("layers").querySelectorAll(".layer").forEach((el) => el.onclick = (e) => {
      const l = S.layers.find((x) => x.id === +el.dataset.id), act = (e.target.closest("[data-act]") || {}).dataset;
      if (act && act.act === "render") { renderLayer(l); return; }
      if (act && act.act === "flip") { l.flip = !l.flip; save(); renderLayers(); draw(); return; }
      if (act && act.act === "fold") { l.open = !l.open; save(); renderLayers(); return; }
      if (act && act.act === "eye") { l.visible = !l.visible; save(); }
      else if (act && act.act === "lock") { l.locked = !l.locked; save(); }
      else if (e.ctrlKey || e.metaKey) toggleSel(l.id);
      else if (e.shiftKey && S.sel != null) rangeSel(rows.map((x) => x.id), l.id);
      else { S.sel = l.id; S.multi.clear(); }
      renderLayers(); renderProps(); draw();
    });
    $("lNew").onclick = newBlank; $("lDup").onclick = duplicateSel; $("lDel").onclick = () => deleteSel();
  }

  const EDIT_CHIPS = [
    ["Expression", ["smile happily", "laugh", "look angry", "look sad", "look surprised", "blush, embarrassed", "close the eyes"]],
    ["Pose", ["cross the arms", "put the hands on the hips", "wave with one hand", "point forward", "sit on the floor", "run", "turn to show the back"]],
    ["Outfit / item", ["change the outfit to ", "hold a ", "remove the ", "add a "]]];
  // ---- composed outfits (BACKLOG 40): the layer picks its own clothes instead of one of the character's outfits
  const COLOR_NAMES = ["white", "black", "gray", "red", "dark red", "burgundy", "pink", "orange", "yellow", "beige", "brown",
    "green", "dark green", "olive", "teal", "light blue", "blue", "navy blue", "purple", "lavender", "gold", "silver"];
  const TRASH = `<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/></svg>`;
  const composedOn = (l) => l.outfitMode === "composed";
  const composedParts = (l) => (l.composed || []).filter((p) => p.v).map((p) => ({ slot: p.slot, v: p.v, color: (p.color || "").trim() }));
  async function loadWardrobe() {
    if (S.wardrobe) return S.wardrobe;
    const w = await api("/comic/api/wardrobe").catch(() => null); if (!w) return null;
    S.wardrobe = w; S.wardOpts = {};
    S.wardSlots = (w._slots || []).filter(([k]) => (w[k] || []).length);
    for (const [k] of S.wardSlots) {               // option html per slot, built once (hundreds of entries)
      const groups = [];
      for (const e of w[k]) { let g = groups.find((x) => x.name === e.group); if (!g) groups.push(g = { name: e.group, items: [] }); g.items.push(e); }
      S.wardOpts[k] = `<option value="">-</option>` + groups.map((g) => `<optgroup label="${esc(g.name)}">${g.items.map((e) =>
        `<option value="${esc(e.v)}">${esc(e.label)}</option>`).join("")}</optgroup>`).join("");
    }
    return w;
  }
  const slotOfPart = (p) => S.wardOpts[p.slot] ? p.slot                // older entries: find the slot by the piece
    : (S.wardSlots.find(([k]) => (S.wardrobe[k] || []).some((e) => e.v === p.v)) || ["torso"])[0];
  function composedUi(l) {
    if (!S.wardOpts) { loadWardrobe().then(() => S.sel === l.id && renderProps()); return `<p class="note">Loading clothes...</p>`; }
    const parts = l.composed || (l.composed = []);
    if (!parts.length) parts.push({ slot: "torso", v: "", color: "" });
    parts.forEach((p) => (p.slot = slotOfPart(p)));
    return parts.map((p, i) => `<div class="row cp-part">
        <select class="cpS" data-i="${i}" title="Where it is worn">${S.wardSlots.map(([k, lb]) => `<option value="${k}" ${k === p.slot ? "selected" : ""}>${esc(lb)}</option>`).join("")}</select>
        <span><select class="cpV" data-i="${i}">${S.wardOpts[p.slot]}</select>
        <input class="cpCol" data-i="${i}" list="cpColors" value="${esc(p.color || "")}" placeholder="color" title="Color (any name; empty = as described)">
        <button class="cpDel icon" data-i="${i}" title="Remove this piece">${TRASH}</button></span></div>`).join("")
      + `<div class="row"><span></span><button class="cpAdd" title="Add another piece">+</button></div>`
      + (composedParts(l).length ? "" : `<p class="note warn">Pick at least one piece (or switch back to Base): an empty outfit is not rendered.</p>`)
      + `<datalist id="cpColors">${COLOR_NAMES.map((c) => `<option value="${c}">`).join("")}</datalist>`;
  }
  function wireComposedUi(l, upd) {
    document.querySelectorAll("#props .cpS").forEach((el) => (el.onchange = upd((t) => { const p = l.composed[+t.dataset.i]; p.slot = t.value; p.v = ""; })));
    document.querySelectorAll("#props .cpV").forEach((el) => { el.value = l.composed[+el.dataset.i].v || "";
      el.onchange = upd((t) => (l.composed[+t.dataset.i].v = t.value)); });
    document.querySelectorAll("#props .cpCol").forEach((el) => (el.onchange = upd((t) => (l.composed[+t.dataset.i].color = t.value.trim()))));
    document.querySelectorAll("#props .cpDel").forEach((el) => (el.onclick = upd((t) => l.composed.splice(+t.closest("[data-i]").dataset.i, 1))));
    document.querySelectorAll("#props .cpAdd").forEach((el) => (el.onclick = upd(() => {
      const used = new Set(l.composed.map((p) => p.slot)), order = ["torso", "legs", "feet", "head", "face", "neck", "hands"];
      const last = l.composed[l.composed.length - 1];
      l.composed.push({ slot: order.find((k) => !used.has(k) && S.wardOpts[k]) || (last ? last.slot : "torso"), v: "", color: "" }); })));
  }
  async function loadEditRefs() {             // Library pictures usable as image 2
    if (S.editRefs) return S.editRefs;
    const kinds = ["clothing", "accessory", "item", "creature", "character"];
    const lists = await Promise.all(kinds.map((k) => api(`/comic/api/assets?kind=${k}`).catch(() => [])));
    S.editRefs = kinds.flatMap((k, i) => lists[i].filter((a) => a.preview).map((a) => ({ kind: k, id: a.id, name: a.name || a.id })));
    return S.editRefs;
  }
  function editUi(l) {
    const refs = S.editRefs || [];
    return `<h3 style="margin-top:12px">Edit by instruction (Qwen)</h3>
      ${l.img ? `<textarea id="eTxt" rows="3" style="width:100%; resize:vertical" placeholder="e.g. Make her smile and cross her arms / Change the outfit to a red leather jacket">${esc(l.editDraft || "")}</textarea>
      ${EDIT_CHIPS.map(([g, xs]) => `<div class="note" style="margin:4px 0 2px">${g}</div><div class="btns" style="flex-wrap:wrap">${xs.map((x) =>
        `<button class="eChip" data-t="${esc(x)}">${esc(x.trim())}${x.endsWith(" ") ? "..." : ""}</button>`).join("")}</div>`).join("")}
      <div class="row" style="margin-top:6px"><span>Image 2</span><select id="eRef"><option value="">none</option>${refs.map((r) =>
        `<option value="${r.kind}/${r.id}" ${l.editRef === r.kind + "/" + r.id ? "selected" : ""}>${esc(r.kind)}: ${esc(r.name)}</option>`).join("")}</select></div>
      <div class="btns"><button class="primary" id="eGo" ${l.job ? "disabled" : ""}>${l.job ? "Working..." : "Apply edit"}</button></div>
      <p class="note">Changes this render and keeps the character (about 1.5 min, Qwen-Image-Edit 2511). The result becomes a new
        version; pick older ones under Version. Image 2: a Library picture to copy (a jacket, a sword...). Re-render starts
        from scratch again.</p>` : `<p class="note">Render the layer first, then describe what to change (expression, pose, outfit, items).</p>`}`;
  }
  function wireEditUi(l) {
    if (!$("eTxt")) return;
    if (!S.editRefs) loadEditRefs().then(() => { if (S.sel === l.id) renderProps(); });
    $("eTxt").oninput = (e) => { l.editDraft = e.target.value; };
    document.querySelectorAll(".eChip").forEach((b) => (b.onclick = () => {
      const t = b.dataset.t, cur = (l.editDraft || "").trim();
      l.editDraft = t.endsWith(" ") ? (cur ? cur + ", " : "") + t : (cur ? cur + ", " + t : t.charAt(0).toUpperCase() + t.slice(1));
      $("eTxt").value = l.editDraft; $("eTxt").focus();
    }));
    $("eRef").onchange = (e) => { l.editRef = e.target.value; save(); };
    $("eGo").onclick = () => {
      const txt = (l.editDraft || "").trim();
      if (!txt) { hint("Write what to change first."); return; }
      const q = new URLSearchParams(l.imgUrl.split("?")[1] || "");
      const [rk, rid] = (l.editRef || "").split("/");
      if (l.single) return renderLayer(l, { edit: txt, recipe: ["edit_crowd_figure", { subfolder: q.get("subfolder"), filename: q.get("filename"),
        box: personRect(l), instruction: txt, seed: Math.floor(Math.random() * 1e9) }] });
      renderLayer(l, { edit: txt, recipe: ["edit_layer", { subfolder: q.get("subfolder"), filename: q.get("filename"), instruction: txt,
        seed: Math.floor(Math.random() * 1e9), ref_kind: rk || "", ref_id: rid || "" }] });
    };
  }
  const BW_DEF = { style: "screentone", tones: 3, dot: 6, lines: 0.6, blacks: 0.35 };
  function bwFields(c, id) {                 // c: settings object; id: prefix for element ids
    const v = { ...BW_DEF, ...(c || {}) };
    return `<div class="row"><span>Style</span><select id="${id}St">${[["screentone", "Screentone (flat tones)"], ["halftone", "Halftone (dots follow shading)"], ["gray", "Gray ink wash"]].map(([k, lb]) =>
        `<option value="${k}" ${v.style === k ? "selected" : ""}>${lb}</option>`).join("")}</select></div>
      <div class="row"><span>Tones</span><span><input type="range" id="${id}To" min="1" max="5" step="1" value="${v.tones}"> <b>${v.tones}</b></span></div>
      <div class="row"><span>Dot size</span><span><input type="range" id="${id}Do" min="3" max="16" step="0.5" value="${v.dot}"> <b>${v.dot} px</b></span></div>
      <div class="row"><span>Ink lines</span><span><input type="range" id="${id}Li" min="0" max="1" step="0.05" value="${v.lines}"> <b>${v.lines}</b></span></div>
      <div class="row"><span>Blacks</span><span><input type="range" id="${id}Bl" min="0" max="1" step="0.05" value="${v.blacks}"> <b>${v.blacks}</b></span></div>`;
  }
  function wireBwFields(id, get, onChange) {  // get(): the settings object to write into
    for (const [suf, key, num] of [["St", "style", false], ["To", "tones", true], ["Do", "dot", true], ["Li", "lines", true], ["Bl", "blacks", true]]) {
      const el = $(id + suf); if (!el) continue;
      el.onchange = (e) => { const c = get(); c[key] = num ? +e.target.value : e.target.value; onChange(); };
      if (num) el.oninput = (e) => { const b = e.target.parentElement.querySelector("b"); if (b) b.textContent = e.target.value + (key === "dot" ? " px" : ""); };
    }
  }
  async function makeBw(l) {                 // B&W version of a finished panel layer (seconds)
    const u = new URL(l.imgUrl, location.origin);
    l.bw = { ...BW_DEF, ...(l.bw || (curPanel() || {}).bw || {}) };
    status("Making the black & white version...");
    try {
      const im = await runRecipe("screentone_panel", { subfolder: u.searchParams.get("subfolder").replace(/\\/g, "/"),
        filename: u.searchParams.get("filename"), bw: l.bw }, (m) => status("B&W: " + m));
      const nl = { id: uid++, type: "panel", name: `${l.name.replace(/ B&W$/, "")} B&W`, visible: true, locked: true, imgUrl: im.url,
        seed: l.seed, nChars: l.nChars, w: l.w, h: l.h, bwOf: l.id, bw: { ...l.bw }, ...(l.crop ? { crop: { ...l.crop } } : {}) };
      await new Promise((res, rej) => { const img = new Image(); img.onload = () => { nl.img = img; res(); };
        img.onerror = () => rej(new Error("could not load the B&W panel")); img.src = im.url; });
      S.layers.forEach((x) => { if (x.type === "panel") x.visible = false; });
      S.layers.push(nl); S.sel = nl.id;
      status("B&W version done (the color panel is kept: eye icon to switch).");
    } catch (err) { status("B&W failed: " + err.message); console.error(err); }
    renderLayers(); renderProps(); draw(); save();
  }
  // ---------- pose gallery: thumbnails (sample render of a mannequin, or the skeleton), groups, favourites, your poses
  const PG_GROUPS = [["all", "All"], ["fav", "\u2605 Favourites"], ["recent", "Recent"], ["standing", "Standing"], ["sitting", "Sitting"],
    ["action", "Action"], ["lying", "Lying"], ["yours", "Yours"]];
  const pgLS = (k, d) => { try { return JSON.parse(localStorage.getItem("comicStudio.pose" + k) || "null") || d; } catch (e) { return d; } };
  const pgSet = (k, v) => localStorage.setItem("comicStudio.pose" + k, JSON.stringify(v));
  async function poseGallery(l) {
    const st = { group: pgLS("Group", "all"), q: "", skel: false, list: [], busy: false };
    const ov = document.createElement("div"); ov.id = "poseGal";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:999;display:flex;align-items:center;justify-content:center";
    document.body.appendChild(ov);
    const load = async () => { st.list = await api("/comic/api/pose_list"); draw2(); };
    const pick = (id) => {
      l.pose = id; pgSet("Recent", [id, ...pgLS("Recent", []).filter((x) => x !== id)].slice(0, 12));
      ov.remove(); renderProps(); renderLayers(); draw(); save(); status(`Pose ${id} set on ${l.name}. Render to use it.`);
    };
    const shown = () => {
      const fav = pgLS("Fav", []), rec = pgLS("Recent", []), q = st.q.toLowerCase();
      let xs = st.list;
      if (st.group === "fav") xs = xs.filter((p) => fav.includes(p.id));
      else if (st.group === "recent") xs = rec.map((id) => xs.find((p) => p.id === id)).filter(Boolean);
      else if (st.group !== "all") xs = xs.filter((p) => p.group === st.group);
      if (q) xs = xs.filter((p) => (p.id + " " + p.tags).toLowerCase().includes(q));
      return xs;
    };
    function draw2() {
      const fav = pgLS("Fav", []), xs = shown(), missing = st.list.filter((p) => !p.sample).length;
      ov.innerHTML = `<div style="background:#26282c;border:1px solid #444;border-radius:8px;padding:12px;width:min(1100px,94vw);max-height:92vh;display:flex;flex-direction:column;color:#ddd">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <b style="margin-right:6px">Poses</b>
          <span class="seg">${PG_GROUPS.map(([k, lb]) => `<button data-g="${k}" class="${st.group === k ? "active" : ""}">${lb}</button>`).join("")}</span>
          <input id="pgQ" placeholder="search name or tags" value="${esc(st.q)}" style="width:170px">
          <label class="chk"><input type="checkbox" id="pgSk" ${st.skel ? "checked" : ""}> skeletons</label>
          <span style="flex:1"></span>
          <button id="pgPic">From picture...</button>
          <button id="pgSamples" ${st.busy || !missing ? "disabled" : ""} title="A render of the plainly dressed figure per pose (about 25 s each)">${st.busy ? "Rendering..." : `Make sample renders (${missing})`}</button>
          <button id="pgClose">Close</button></div>
        <div id="pgMsg" class="note" style="margin:4px 0">${l.name}: current pose <b>${esc(l.pose || "-")}</b>. Click a pose to use it.</div>
        <div style="overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;padding:2px">
          ${xs.map((p) => `<div class="pgTile" data-id="${p.id}" style="background:${p.id === l.pose ? "#2f4a6e" : "#1e1f22"};border:1px solid ${p.id === l.pose ? "#4a9eff" : "#3a3c40"};border-radius:6px;padding:6px;cursor:pointer;position:relative">
            <img src="/comic/api/pose_image/${p.id}?kind=${p.sample && !st.skel ? "sample&t=" + p.sample : "skeleton"}" style="width:100%;height:170px;object-fit:contain;background:${p.sample && !st.skel ? "#fff" : "#000"};border-radius:4px">
            <div style="font-size:12px;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(p.tags)}">${esc(p.id.replace(/^my_/, ""))}</div>
            <div class="note" style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.tags || "")}</div>
            <a class="pgFav" data-id="${p.id}" style="position:absolute;top:6px;right:8px;font-size:16px;color:${fav.includes(p.id) ? "#ffd76a" : "#777"}" title="Favourite">\u2605</a>
            ${p.mine ? `<div style="display:flex;gap:4px;margin-top:4px">${[["edit", "\u270E", "Rename / tags"], ["mirror", "\u21C4", "Mirrored copy"], ["frame", "\u25AD", "Frame"],
              ["del", "\u2715", "Delete"]].map(([a, ic, t]) => `<button class="pgAct" data-a="${a}" data-id="${p.id}" title="${t}" style="padding:1px 6px">${ic}</button>`).join("")}</div>` : ""}
          </div>`).join("") || `<p class="note">No poses here.</p>`}</div></div>`;
      ov.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => { st.group = b.dataset.g; pgSet("Group", st.group); draw2(); }));
      const q = ov.querySelector("#pgQ"); q.oninput = () => { st.q = q.value; const pos = q.selectionStart; draw2(); const q2 = ov.querySelector("#pgQ"); q2.focus(); q2.setSelectionRange(pos, pos); };
      ov.querySelector("#pgSk").onchange = (e) => { st.skel = e.target.checked; draw2(); };
      ov.querySelector("#pgClose").onclick = () => ov.remove();
      ov.querySelector("#pgPic").onclick = () => { ov.remove(); poseFromPicture(l); };
      ov.querySelector("#pgSamples").onclick = () => makeSamples();
      ov.querySelectorAll(".pgTile").forEach((t) => (t.onclick = (e) => { if (e.target.closest(".pgFav,.pgAct")) return; pick(t.dataset.id); }));
      ov.querySelectorAll(".pgFav").forEach((a) => (a.onclick = () => { const f = pgLS("Fav", []);
        pgSet("Fav", f.includes(a.dataset.id) ? f.filter((x) => x !== a.dataset.id) : [...f, a.dataset.id]); draw2(); }));
      ov.querySelectorAll(".pgAct").forEach((b) => (b.onclick = () => poseAction(b.dataset.a, b.dataset.id)));
    }
    async function poseAction(a, id) {
      const p = st.list.find((x) => x.id === id), msg = (t) => (ov.querySelector("#pgMsg").textContent = t);
      let body = null;
      if (a === "edit") {
        const name = prompt("Name of the pose (letters, numbers):", id.replace(/^my_/, "")); if (name == null) return;
        const tags = prompt("Tags for the prompt (e.g. sitting, hugging knees):", p.tags || ""); if (tags == null) return;
        body = { name, tags };
      } else if (a === "mirror") body = { mirror: true };
      else if (a === "frame") { const f = prompt("Frame: wide, tall or square", "wide"); if (!f || !["wide", "tall", "square"].includes(f)) return; body = { frame: f }; }
      else if (a === "del") {
        if (!confirm(`Delete your pose "${id}"? (It goes to assets/comic_poses/_trash.)`)) return;
        const r = await fetch(`/comic/api/poses/${id}`, { method: "DELETE" }).then((x) => x.json());
        if (r.error) { msg(r.error); return; }
        S.bank.poses = S.bank.poses.filter((x) => x !== id); await load(); return;
      }
      const r = await fetch(`/comic/api/poses/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json());
      if (r.error) { msg(r.error); return; }
      const nb = await api("/comic/api/bank"); S.bank.poses = nb.poses; S.bank.pose_frames = nb.pose_frames;
      if (a === "edit" && l.pose === id) { l.pose = r.id; save(); }
      await load(); msg(a === "mirror" ? `Mirrored copy: ${r.id}` : a === "frame" ? "Frame changed (make its sample again)." : `Saved as ${r.id}.`);
    }
    async function makeSamples() {
      st.busy = true; draw2();
      const todo = st.list.filter((p) => !p.sample);
      for (let i = 0; i < todo.length; i++) {
        const p = todo[i];
        try {
          const im = await runRecipe("pose_sample", { pose: p.id, seed: 7 }, (m) => { const el = ov.querySelector("#pgMsg"); if (el) el.textContent = `Sample ${i + 1}/${todo.length} (${p.id}): ${m}`; });
          await fetch(`/comic/api/pose_sample/${p.id}`, { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ subfolder: im.subfolder.replace(/\\/g, "/"), filename: im.filename }) });
          p.sample = Date.now();
          if (document.body.contains(ov)) draw2();
        } catch (err) { const el = ov.querySelector("#pgMsg"); if (el) el.textContent = `Sample of ${p.id} failed: ${err.message}`; }
      }
      st.busy = false; if (document.body.contains(ov)) { await load(); }
    }
    await load();
  }
  async function poseFromPicture(l, file) {   // picture -> DWPose -> skeletons -> name + tags -> pose library
    if (!file) {
      const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
      inp.onchange = () => inp.files[0] && poseFromPicture(l, inp.files[0]); inp.click(); return;
    }
    status("Reading the pose from the picture...");
    try {
      const fd = new FormData(); fd.append("image", file, file.name.replace(/[^\w.-]+/g, "_")); fd.append("subfolder", "comic_pose_src"); fd.append("overwrite", "true");
      const up = await fetch("/upload/image", { method: "POST", body: fd }).then((r) => r.json());
      const res = await runRecipe("pose_extract", { image: `${up.subfolder}/${up.name}` }, (m) => status("Pose: " + m));
      showPoseDialog(l, res.all, URL.createObjectURL(file), file.name.replace(/\.[^.]+$/, ""));
      status(`${res.all.length} pose(s) found.`);
    } catch (err) { status("Pose from picture failed: " + err.message); console.error(err); }
  }
  function showPoseDialog(l, poses, srcUrl, base) {
    const ov = document.createElement("div");
    ov.id = "poseDlg";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:999;display:flex;align-items:center;justify-content:center";
    ov.innerHTML = `<div style="background:#26282c;border:1px solid #444;border-radius:8px;padding:14px;max-width:92vw;max-height:90vh;overflow:auto;color:#ddd">
      <h3 style="margin:0 0 8px">Pose from picture: ${poses.length} ${poses.length === 1 ? "person" : "people"} found</h3>
      <div style="display:flex;gap:12px;align-items:flex-start">
        <img src="${srcUrl}" style="max-height:340px;max-width:260px;border-radius:4px">
        ${poses.map((p, i) => `<div style="width:200px">
          <img src="${p.url}" style="width:200px;background:#000;border-radius:4px">
          <input class="pdName" data-i="${i}" value="${esc(base + (poses.length > 1 ? "_" + (i + 1) : ""))}" style="width:100%;margin-top:4px" placeholder="name">
          <input class="pdTags" data-i="${i}" style="width:100%;margin-top:4px" placeholder="tags, e.g. standing, leaning, arms crossed">
          <select class="pdFrame" data-i="${i}" style="width:100%;margin-top:4px" title="Picture shape for this pose (the render follows it)">
            <option value="auto">Frame: auto (fits the skeleton)</option><option value="wide">Frame: wide (lying, kicking)</option>
            <option value="tall">Frame: tall</option><option value="square">Frame: square</option></select>
          <button class="pdSave primary" data-i="${i}" style="margin-top:4px;width:100%">Save &amp; use</button></div>`).join("")}
      </div>
      <p class="note" style="max-width:700px">Saved poses go to the pose list for every character (as my_&lt;name&gt;). The tags
        describe the pose in the prompt (e.g. "sitting, hugging knees"). Left to right as in the picture.</p>
      <div class="btns"><button id="pdClose">Close</button></div></div>`;
    document.body.appendChild(ov);
    ov.querySelector("#pdClose").onclick = () => ov.remove();
    ov.querySelectorAll(".pdSave").forEach((b) => (b.onclick = async () => {
      const i = +b.dataset.i, p = poses[i];
      const name = ov.querySelector(`.pdName[data-i="${i}"]`).value, tags = ov.querySelector(`.pdTags[data-i="${i}"]`).value,
        frame = ov.querySelector(`.pdFrame[data-i="${i}"]`).value;
      const r = await fetch("/comic/api/poses", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, tags, frame, subfolder: p.subfolder.replace(/\\/g, "/"), filename: p.filename }) }).then((x) => x.json());
      if (r.error) { status("Saving the pose failed: " + r.error); return; }
      const nb = await api("/comic/api/bank"); S.bank.poses = nb.poses; S.bank.pose_frames = nb.pose_frames;   // frame sizes
      l.pose = r.id; ov.remove(); renderProps(); renderLayers(); draw(); save();
      status(`Pose saved as ${r.id} and set on ${l.name}. Render to use it.`);
    }));
  }
  const NEWCAM = [["yaw", "Turn", -45, 45, 1, "&deg; (right +)"], ["pitch", "Tilt", -30, 30, 1, "&deg; (down +)"], ["fwd", "Forward", -4, 4, 0.1, "m"],
    ["side", "Sideways", -4, 4, 0.1, "m (right +)"], ["up", "Height", -1.4, 6, 0.1, "m (up +)"]];
  async function pictureAsView(file) {      // a picture of the same place -> (restyled) -> a new view
    if (!file) { const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
      inp.onchange = () => inp.files[0] && pictureAsView(inp.files[0]); inp.click(); return; }
    const loc = { ...S.loc }, src = URL.createObjectURL(file);
    const ov = document.createElement("div"); ov.id = "picDlg";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:999;display:flex;align-items:center;justify-content:center";
    ov.innerHTML = `<div style="background:#26282c;border:1px solid #444;border-radius:8px;padding:14px;max-width:94vw;max-height:92vh;overflow:auto;color:#ddd">
      <h3 style="margin:0 0 8px">Add a picture as a view of ${esc(loc.id)}</h3>
      <div style="display:flex;gap:12px;align-items:flex-start">
        <div><div class="note">This location now</div><img src="${S.scale.plate_url}" style="height:340px;border-radius:4px"></div>
        <div><div class="note">Your picture</div><img id="pvImg" src="${src}" style="height:340px;border-radius:4px"></div></div>
      <div class="row" style="margin-top:8px"><span>View name</span><input id="pvName" value="${esc(file.name.replace(/\.[^.]+$/, ""))}"></div>
      <div class="row"><span>Shows lighting</span><select id="pvLt">${(S.scale.lightings || [loc.lighting]).map((lt) => `<option ${lt === loc.lighting ? "selected" : ""}>${esc(lt)}</option>`).join("")}</select></div>
      <label class="chk"><input type="checkbox" id="pvStyle" checked> Redraw it in this location's art style (its lines + this location's own model and tags, about 30 s)</label>
      <div class="btns"><button class="primary" id="pvGo">Make the view</button><button id="pvClose">Close</button></div>
      <div class="kv" id="pvMsg">It is cropped to this location's picture size (centered). Horizon from its vanishing point; depth and floor
        are found when you open the view.</div></div>`;
    document.body.appendChild(ov);
    ov.querySelector("#pvClose").onclick = () => ov.remove();
    ov.querySelector("#pvGo").onclick = async () => {
      const msg = (t) => (ov.querySelector("#pvMsg").textContent = t), b = ov.querySelector("#pvGo"); b.disabled = true;
      try {
        const fd = new FormData(); fd.append("image", file, file.name.replace(/[^\w.-]+/g, "_")); fd.append("subfolder", "comic_view_src"); fd.append("overwrite", "true");
        const up = await fetch("/upload/image", { method: "POST", body: fd }).then((r) => r.json());
        const im = await runRecipe("view_picture", { location: loc.id, image: `${up.subfolder}/${up.name}`, view: loc.view,
          lighting: loc.lighting, restyle: ov.querySelector("#pvStyle").checked, seed: Math.floor(Math.random() * 1e9) }, (m) => msg("Working: " + m));
        ov.querySelector("#pvImg").src = im.url;
        const res = await fetch(`/comic/api/location/${loc.id}/views`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: ov.querySelector("#pvName").value, lighting: ov.querySelector("#pvLt").value,
            subfolder: im.subfolder.replace(/\\/g, "/"), filename: im.filename, horizon_y: null, picture: file.name }) }).then((x) => x.json());
        if (res.error) throw new Error(res.error);
        msg(`Saved as view "${res.view}". Opening it...`);
        await reloadBank(); await loadLocation(loc.id, res.view, res.lighting); save();
        setTimeout(() => ov.remove(), 1200);
        status(`New view "${res.view}" from your picture (check the horizon and floor in the plate settings).`);
      } catch (err) { msg("Failed: " + err.message); b.disabled = false; }
    };
  }
  async function makeViewLighting(lt) {      // another lighting for a view made from a camera move
    const loc = { ...S.loc }, ref = (S.scale.plates || [])[0];
    if (!ref) { status("This view has no picture yet."); return; }
    S.vlJob = lt; renderProps();
    try {
      status(`${lt}: re-projecting...`);
      const r = await fetch(`/comic/api/location/${loc.id}/view_lighting`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ view: loc.view, lighting: lt }) }).then((x) => x.json());
      if (r.error) throw new Error(r.error);
      const im = await runRecipe("view_fill", { location: loc.id, subfolder: r.subfolder, warp: r.warp, mask: r.mask,
        seed: Math.floor(Math.random() * 1e9), ref_view: loc.view, ref_lighting: ref }, (m) => status(`${lt}: drawing ${m}`));
      const s = await fetch(`/comic/api/location/${loc.id}/view_plate`, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ view: loc.view, lighting: lt, subfolder: im.subfolder.replace(/\\/g, "/"), filename: im.filename }) }).then((x) => x.json());
      if (s.error) throw new Error(s.error);
      if (S.loc.id === loc.id && S.loc.view === loc.view) { const q = new URLSearchParams({ view: loc.view, lighting: S.loc.lighting });
        const m = await api(`/comic/api/location/${loc.id}?${q}`); S.scale.plates = m.plates; }
      status(`"${loc.view}" now has a ${lt} picture (switch it in the Lighting menu).`);
    } catch (err) { status(`${lt}: failed: ${err.message}`); }
    S.vlJob = null; renderProps();
  }
  async function previewAngle() {             // re-project this view for the slider values (a few seconds, no AI)
    const c = S.newCam || {};
    status("Re-projecting the view...");
    const r = await fetch(`/comic/api/location/${S.loc.id}/reproject`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ view: S.loc.view, lighting: S.loc.lighting, ...c }) }).then((x) => x.json());
    if (r.error) { status("New camera angle: " + r.error); return; }
    status(`Preview ready: ${(r.holes * 100).toFixed(0)}% new area to draw.`);
    showAngleDialog(r, { ...c });
  }
  function showAngleDialog(r, move) {
    const ov = document.createElement("div");
    ov.id = "angleDlg";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:999;display:flex;align-items:center;justify-content:center";
    const desc = NEWCAM.filter(([k]) => +move[k]).map(([k, lb, , , , u]) => `${lb} ${move[k]}${u.replace(/&deg;/, "°").replace(/ \(.*\)/, "")}`).join(", ") || "no change";
    ov.innerHTML = `<div style="background:#26282c;border:1px solid #444;border-radius:8px;padding:14px;max-width:94vw;max-height:92vh;overflow:auto;color:#ddd">
      <h3 style="margin:0 0 8px">New camera angle: ${esc(desc)}</h3>
      <div style="display:flex;gap:12px;align-items:flex-start">
        <div><div class="note">Now (${esc(S.loc.view)})</div><img src="${S.scale.plate_url}" style="height:380px;border-radius:4px"></div>
        <div><div class="note">New angle: <b>${(r.holes * 100).toFixed(0)}%</b> never seen (pink), the AI draws it</div><img id="agImg" src="${r.preview_url}" style="height:380px;border-radius:4px"></div>
      </div>
      <div class="row" style="margin-top:8px"><span>View name</span><input id="agName" value="angle_${Object.keys(S.scale.spots ? {} : {}).length || ""}${Date.now() % 1000}"></div>
      <div class="row"><span>Extra hint</span><input id="agTxt" placeholder="optional, e.g. the right wall has a bookshelf"></div>
      <div class="btns"><button class="primary" id="agFill">Draw the new areas (about 2.5 min)</button><button id="agSave" disabled>Save as new view</button>
        <button id="agClose">Close</button></div>
      <div class="kv" id="agMsg">Horizon ${Math.round(r.horizon_y)} px, camera ${r.camera_h.toFixed(2)} m high. ${r.holes > 0.35 ? "Large new area: the AI invents a lot; smaller moves stay closer to the original." : ""}</div></div>`;
    document.body.appendChild(ov);
    let filled = null;
    ov.querySelector("#agClose").onclick = () => ov.remove();
    ov.querySelector("#agFill").onclick = async () => {
      const b = ov.querySelector("#agFill"); b.disabled = true;
      try {
        filled = await runRecipe("view_fill", { location: S.loc.id, subfolder: r.subfolder, warp: r.warp, mask: r.mask,
          seed: Math.floor(Math.random() * 1e9), text: ov.querySelector("#agTxt").value }, (m) => (ov.querySelector("#agMsg").textContent = "Drawing: " + m));
        ov.querySelector("#agImg").src = filled.url;
        ov.querySelector("#agMsg").textContent = "Done. Save it as a view of this location, or draw again for another version.";
        ov.querySelector("#agSave").disabled = false;
      } catch (err) { ov.querySelector("#agMsg").textContent = "Failed: " + err.message; }
      b.disabled = false; b.textContent = "Draw again";
    };
    ov.querySelector("#agSave").onclick = async () => {
      if (!filled) return;
      const res = await fetch(`/comic/api/location/${S.loc.id}/views`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: ov.querySelector("#agName").value, lighting: r.lighting, from_view: r.from_view,
          subfolder: filled.subfolder.replace(/\\/g, "/"), filename: filled.filename, horizon_y: r.horizon_y, camera_h: r.camera_h,
          fov: r.fov, move }) }).then((x) => x.json());
      if (res.error) { ov.querySelector("#agMsg").textContent = "Saving failed: " + res.error; return; }
      ov.remove();
      await reloadBank();
      await loadLocation(S.loc.id, res.view, res.lighting);
      save();
      status(`New view "${res.view}" saved and opened (switch views in the View menu).`);
    };
  }
  const FX_DEF = { kind: "focus", cx: 0.5, cy: 0.45, clear: 0.35, density: 0.5, thickness: 0.45, jitter: 0.5, angle: 0, length: 0.6, color: "black", behind: true };
  async function makeFx(l) {                  // manga effect lines on a finished panel -> new panel layer (seconds)
    const u = new URL(l.imgUrl, location.origin), fx = { ...FX_DEF, ...(l.fx || {}), seed: Math.floor(Math.random() * 1e9) };
    status("Drawing the effect lines...");
    try {
      const im = await runRecipe("manga_lines_panel", { subfolder: u.searchParams.get("subfolder").replace(/\\/g, "/"),
        filename: u.searchParams.get("filename"), fx }, (m) => status("Effect lines: " + m));
      const nl = { id: uid++, type: "panel", name: `${l.name.replace(/ \+ .* lines$/, "")} + ${fx.kind} lines`, visible: true, locked: true,
        imgUrl: im.url, seed: l.seed, nChars: l.nChars, w: l.w, h: l.h, fxOf: l.id, fx, ...(l.bwOf ? { bwOf: l.bwOf } : {}),
        ...(l.crop ? { crop: { ...l.crop } } : {}) };
      await new Promise((res, rej) => { const img = new Image(); img.onload = () => { nl.img = img; res(); };
        img.onerror = () => rej(new Error("could not load the result")); img.src = im.url; });
      S.layers.forEach((x) => { if (x.type === "panel") x.visible = false; });
      S.layers.push(nl); S.sel = nl.id;
      status("Effect lines added as a new panel layer (the one without stays: eye icon).");
    } catch (err) { status("Effect lines failed: " + err.message); console.error(err); }
    renderLayers(); renderProps(); draw(); save();
  }
  function fxUi(l) {
    const f = { ...FX_DEF, ...(l.fx || {}) }, rng = (id, lb, k, mn, mx, st, u = "") => `<div class="row"><span>${lb}</span><span>
      <input type="range" id="${id}" data-k="${k}" min="${mn}" max="${mx}" step="${st}" value="${f[k]}"> <b>${f[k]}${u}</b></span></div>`;
    return `<h3 style="margin-top:12px">Manga effect lines</h3>
      <div class="seg"><button data-fxk="focus" class="${f.kind === "focus" ? "active" : ""}">Focus lines</button><button data-fxk="speed" class="${f.kind === "speed" ? "active" : ""}">Speed lines</button></div>
      ${rng("fxDen", "Density", "density", 0, 1, 0.05)}${rng("fxTh", "Thickness", "thickness", 0, 1, 0.05)}
      ${f.kind === "focus" ? `${rng("fxCl", "Clear area", "clear", 0.05, 0.9, 0.05)}${rng("fxJi", "Ragged edge", "jitter", 0, 1, 0.05)}
        <div class="row"><span>Center</span><span><b>${Math.round(f.cx * 100)}%, ${Math.round(f.cy * 100)}%</b>
          <button id="fxPick" class="${S.fxPick === l.id ? "primary" : ""}">${S.fxPick === l.id ? "Click the panel..." : "Pick on the panel"}</button></span></div>`
        : `${rng("fxAn", "Direction", "angle", -180, 180, 1, "&deg;")}${rng("fxLe", "Length", "length", 0.1, 1, 0.05)}`}
      <div class="row"><span>Color</span><select id="fxCol"><option value="black" ${f.color === "black" ? "selected" : ""}>black</option>
        <option value="white" ${f.color === "white" ? "selected" : ""}>white (on dark scenes)</option></select></div>
      <label class="chk"><input type="checkbox" id="fxBeh" ${f.behind ? "checked" : ""}> Characters stay in front (lines behind them)</label>
      <div class="btns"><button class="primary" id="fxGo">Add effect lines</button></div>
      <p class="note">A few seconds, no AI. Makes a new panel layer; this one stays (eye icon). Each run draws new random lines.</p>`;
  }
  function wireFx(l) {
    const set = (k, v) => { l.fx = { ...FX_DEF, ...(l.fx || {}), [k]: v }; save(); };
    document.querySelectorAll("[data-fxk]").forEach((b) => (b.onclick = () => { set("kind", b.dataset.fxk); renderProps(); }));
    document.querySelectorAll("#props input[type=range][data-k]").forEach((el) => {
      el.oninput = (e) => { const b = e.target.parentElement.querySelector("b"); if (b) b.innerHTML = e.target.value + (e.target.dataset.k === "angle" ? "&deg;" : ""); };
      el.onchange = (e) => set(e.target.dataset.k, +e.target.value); });
    $("fxCol").onchange = (e) => set("color", e.target.value);
    $("fxBeh").onchange = (e) => set("behind", e.target.checked);
    if ($("fxPick")) $("fxPick").onclick = () => { S.fxPick = S.fxPick === l.id ? null : l.id; renderProps(); };
    $("fxGo").onclick = () => makeFx(l.fxOf ? (S.layers.find((x) => x.id === l.fxOf) || l) : l);
  }
  // ---------- camera gizmo (BACKLOG 45): where the camera stands around a character ----------
  // az 0-7 = front, then clockwise seen from above toward the character's right (recipes.TURN_KIND / TURN_AZ);
  // el "auto" (from the location camera) or -30 / 0 / 30 / 60 degrees (the multiple-angles LoRA's heights).
  const CAM_AZ = ["Front", "Three-quarter, facing right", "Profile, facing right", "Back three-quarter, facing right", "Back",
    "Back three-quarter, facing left", "Profile, facing left", "Three-quarter, facing left"];       // facing = on the picture
  const CAM_EL = [["auto", "Auto (location camera)"], [-30, "Low angle (from below)"], [0, "Eye level"], [30, "Elevated"], [60, "High angle (from above)"]];
  const CAM_EL_ANGLE = { "-30": "below", 0: "", 30: "above", 60: "above_steep" };
  const GZ_OA = 35, GZ_OE = 30;              // the gizmo's own viewpoint (azimuth, elevation)
  const STAND_AZ = { standing_front: 0, standing_three_quarter_right: 1, standing_side_right: 2, standing_back: 4, standing_side: 6, standing_three_quarter: 7 };
  function camOf(l) {
    return l.cam || { az: l.face === "right" ? 1 : l.face === "left" ? 7 : 0, el: "auto" };
  }
  function setCam(l, c) {                    // keeps the old face field in step (canvas arrow, older code paths)
    l.cam = { az: ((c.az % 8) + 8) % 8, el: c.el };
    l.face = l.cam.az >= 1 && l.cam.az <= 3 ? "right" : l.cam.az >= 5 ? "left" : "none";
  }
  function camUi(l) {
    const c = camOf(l);
    return `<div class="row stack"><span>Camera</span><canvas id="pCamG" class="cam-gizmo" width="560" height="300"
        title="Drag sideways to walk the camera around, up / down to raise or lower it. Click a dot on the ring to jump there."></canvas></div>
      <div class="row"><span>Direction</span><select id="pCamAz">${CAM_AZ.map((t, i) => `<option value="${i}" ${i === c.az ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      <div class="row"><span>Height</span><select id="pCamEl">${CAM_EL.map(([v, t]) => `<option value="${v}" ${String(v) === String(c.el) ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      ${[3, 4, 5].includes(c.az) ? `<div class="row"><span>Soften body</span><label class="chk" title="Back views: less definition of the bottom and inner thighs (negative tags). Re-render to apply."><input type="checkbox" id="pCamSoft" ${l.softBack === false ? "" : "checked"}>
        less bottom / thigh detail</label></div>` : ""}
      ${l.img && !l.single ? `<div class="btns"><button id="pCamTurn" ${l.job ? "disabled" : ""} title="Qwen-Image-Edit + the multiple-angles LoRA: the same render (face, outfit, colors) seen from the camera set above; about 1.5 min">Turn this render to the camera</button></div>
      <p class="note">Re-render draws the character again in this direction (new picture). <b>Turn</b> keeps this exact
        render and moves the camera around it; the result becomes a new version.</p>` : ""}`;
  }
  function turnRender(l) {                  // BACKLOG 45: recipes.turn_layer (multiple-angles LoRA)
    const c = camOf(l), q = new URLSearchParams(l.imgUrl.split("?")[1] || "");
    const el = c.el === "auto" ? [-30, 0, 30, 60].reduce((a, b) => (Math.abs(b - viewAngle(l)) < Math.abs(a - viewAngle(l)) ? b : a)) : +c.el;
    renderLayer(l, { edit: `turn: ${CAM_AZ[c.az].toLowerCase()}${el ? `, ${el > 0 ? "from above" : "from below"}` : ""}`,
      recipe: ["turn_layer", { subfolder: q.get("subfolder"), filename: q.get("filename"), az: c.az, el, dist: "wide",
        seed: Math.floor(Math.random() * 1e9) }] });
  }
  function gizmoDraw(cv, az, el, auto) {     // az, el in degrees (continuous while dragging)
    const g = cv.getContext("2d"), W = cv.width, H = cv.height, R = 1.5, rad = Math.PI / 180;
    g.clearRect(0, 0, W, H);
    const view = (oa, oe, cx, cy, s, y0 = 0) => (p) => {   // observer at azimuth oa / elevation oe, looking at height y0
      const a = oa * rad, e = oe * rad, py = p[1] - y0;
      const x1 = p[0] * Math.cos(a) + p[2] * Math.sin(a), z1 = -p[0] * Math.sin(a) + p[2] * Math.cos(a);
      const y2 = py * Math.cos(e) - z1 * Math.sin(e), z2 = py * Math.sin(e) + z1 * Math.cos(e);
      const f = 7 / (7 - z2);
      return [cx + x1 * s * f, cy - y2 * s * f, z2];
    };
    const camPos = (a, e, r) => [-Math.sin(a * rad) * Math.cos(e * rad) * r, 0.9 + Math.sin(e * rad) * r, Math.cos(a * rad) * Math.cos(e * rad) * r];
    const line = (P, a, b, col, w) => { const p = P(a), q = P(b); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); };
    const figure = (P, k) => {               // simple figure facing +z: body grey, face / chest / toes orange
      const body = "#d8dce4", front = "#ffb454";
      const segs = [[[-0.1, 0.9, 0], [-0.12, 0.05, 0], 13], [[0.1, 0.9, 0], [0.12, 0.05, 0], 13],
        [[-0.12, 0.03, 0], [-0.12, 0.03, 0.16], 10], [[0.12, 0.03, 0], [0.12, 0.03, 0.16], 10],
        [[0, 0.92, 0], [0, 1.38, 0], 30], [[-0.2, 1.38, 0], [0.2, 1.38, 0], 13],
        [[-0.21, 1.38, 0], [-0.27, 0.88, 0.03], 10], [[0.21, 1.38, 0], [0.27, 0.88, 0.03], 10]];
      const mid = (s2) => P([(s2[0][0] + s2[1][0]) / 2, (s2[0][1] + s2[1][1]) / 2, (s2[0][2] + s2[1][2]) / 2])[2];
      g.lineCap = "round";
      segs.sort((x, y) => mid(x) - mid(y)).forEach(([a, b, w]) => line(P, a, b, body, w * k));
      const c1 = P([0, 1.18, 0.06]), c2 = P([0, 1.18, 0.2]);
      if (c2[2] > c1[2]) { g.strokeStyle = front; g.lineWidth = 9 * k; g.beginPath(); g.moveTo(c1[0], c1[1]); g.lineTo(c2[0], c2[1]); g.stroke(); }
      const h = P([0, 1.58, 0]), n = P([0, 1.58, 0.15]), hr = 23 * k;
      g.fillStyle = body; g.beginPath(); g.arc(h[0], h[1], hr, 0, 7); g.fill();
      if (n[2] > h[2] - 0.03) { g.fillStyle = front; g.beginPath(); g.arc(h[0] + (n[0] - h[0]) * 0.9, h[1] + (n[1] - h[1]) * 0.9, 8 * k, 0, 7); g.fill(); }
      g.lineCap = "butt";
    };
    // main view: from front-right of the screen, above
    const P = view(GZ_OA, GZ_OE, W * 0.36, H * 0.74, H * 0.26);
    g.strokeStyle = "#3a3f48"; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i <= 64; i++) { const t = i / 64 * 2 * Math.PI, q = P([Math.sin(t) * R, 0, Math.cos(t) * R]); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }
    g.stroke();
    const snap = Math.round(az / 45);
    for (let i = 0; i < 8; i++) {
      const q = P(camPos(i * 45, 0, R).map((v, j) => (j === 1 ? 0 : v)));
      g.fillStyle = ((snap % 8) + 8) % 8 === i ? "#ffb454" : "#59606b"; g.beginPath(); g.arc(q[0], q[1], i % 2 ? 6 : 8, 0, 7); g.fill();
    }
    const cp = camPos(az, el, R), foot = [cp[0], 0, cp[2]];
    const drawCam = () => {
      g.setLineDash([6, 6]); line(P, foot, cp, "#59606b", 2); g.setLineDash([]);
      line(P, cp, [0, 0.9, 0], auto ? "#7aa2f7" : "#ffb454", 2);
      const q = P(cp); g.fillStyle = auto ? "#7aa2f7" : "#ffb454"; g.fillRect(q[0] - 11, q[1] - 8, 22, 16);
      g.fillStyle = "#15171b"; g.beginPath(); g.arc(q[0], q[1], 4.5, 0, 7); g.fill();
    };
    const camBehind = P(cp)[2] < P([0, 0.9, 0])[2];
    if (camBehind) drawCam();
    figure(P, 1);
    if (!camBehind) drawCam();
    // inset: what the camera sees
    const iw = W * 0.26, ih = H * 0.82, ix = W - iw - 10, iy = 8;
    g.fillStyle = "#0e1013"; g.fillRect(ix, iy, iw, ih); g.strokeStyle = "#3a3f48"; g.lineWidth = 2; g.strokeRect(ix, iy, iw, ih);
    g.save(); g.beginPath(); g.rect(ix, iy, iw, ih); g.clip();
    figure(view(az, el, ix + iw / 2, iy + ih * 0.5, ih * 0.44, 0.85), 0.7);
    g.restore();
    g.fillStyle = "#8b919c"; g.font = "18px sans-serif"; g.fillText("camera view", ix + 6, iy + ih + 22);
  }
  function wireCamUi(l, upd) {
    const cv = $("pCamG"); if (!cv) return;
    const c = camOf(l), elNum = (v) => (v === "auto" ? Math.max(-30, Math.min(60, viewAngle(l))) : +v);
    let az = c.az * 45, el = elNum(c.el), auto = c.el === "auto", drag = null;
    const paint = () => gizmoDraw(cv, az, el, auto);
    paint();
    const commit = (nc) => { setCam(l, nc); renderProps(); renderLayers(); draw(); save(); };
    cv.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, az, el, moved: false }; cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      az = drag.az - dx * 1.2;
      if (Math.abs(dy) > 6 || !auto) { auto = false; el = Math.max(-30, Math.min(60, drag.el - dy * 0.6)); }
      paint();
    };
    cv.onpointerup = (e) => {
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.moved) {                         // click: nearest ring dot
        const b = cv.getBoundingClientRect(), k = cv.width / b.width, mx = (e.clientX - b.left) * k, my = (e.clientY - b.top) * k;
        const W = cv.width, H = cv.height, a0 = GZ_OA * Math.PI / 180, e0 = GZ_OE * Math.PI / 180;
        let best = null;
        for (let i = 0; i < 8; i++) {
          const t = i * 45 * Math.PI / 180, p = [-Math.sin(t) * 1.5, 0, Math.cos(t) * 1.5];
          const x1 = p[0] * Math.cos(a0) + p[2] * Math.sin(a0), z1 = -p[0] * Math.sin(a0) + p[2] * Math.cos(a0);
          const y2 = -z1 * Math.sin(e0), z2 = z1 * Math.cos(e0), f = 7 / (7 - z2);
          const sx = W * 0.36 + x1 * H * 0.26 * f, sy = H * 0.74 - y2 * H * 0.26 * f, dd = Math.hypot(sx - mx, sy - my);
          if (!best || dd < best.d) best = { i, d: dd };
        }
        if (best && best.d < 30) commit({ az: best.i, el: c.el });
        return;
      }
      const snapEl = auto ? "auto" : [-30, 0, 30, 60].reduce((a, b) => (Math.abs(b - el) < Math.abs(a - el) ? b : a));
      commit({ az: Math.round(az / 45), el: snapEl });
    };
    $("pCamAz").onchange = (e) => commit({ az: +e.target.value, el: camOf(l).el });
    $("pCamEl").onchange = (e) => commit({ az: camOf(l).az, el: e.target.value === "auto" ? "auto" : +e.target.value });
    if ($("pCamSoft")) $("pCamSoft").onchange = (e) => { if (e.target.checked) delete l.softBack; else l.softBack = false; renderProps(); renderLayers(); draw(); save(); };
    if ($("pCamTurn")) $("pCamTurn").onclick = () => { if (!l.cam) setCam(l, camOf(l)); turnRender(l); };
  }

  function angleKv(l) {
    if (l.cam && l.cam.el !== "auto" && l.cam.el != null) { const k = angleOf(l);
      return `<div class="kv">Camera height <b>set by hand</b>: ${k ? ANGLE_LABEL[k] : "eye level"}. Height = Auto follows the location camera again.</div>`; }
    if (!S.scale || !S.scale.camera) return "";
    const a = viewAngle(l), k = angleOf(l);
    return `<div class="kv">Camera sees them <b>${k ? ANGLE_LABEL[k] : "about level"}</b> (${a >= 0 ? "+" : ""}${a.toFixed(0)}&deg;)${k ? ": rendered with that angle" : ""}.</div>`;
  }
  const CREATURE_POSES = [["standing", "Standing"], ["sitting", "Sitting"], ["lying", "Lying"], ["sleeping", "Sleeping"],
    ["running", "Running"], ["flying", "Flying"], ["swimming", "Swimming"]];
  function renderCreatureProps(l) {
    const upd = (f) => (e) => { f(e.target); renderProps(); renderLayers(); draw(); save(); };
    $("props").innerHTML = `<div class="kv">Creature <b>${esc(l.name)}</b> <span class="note">(Library &gt; Creatures)</span></div>
      <div class="row"><span>Size</span><span><input class="num" inputmode="decimal" id="pH" step="0.05" min="0.05" max="50" value="${l.height_m}"> m tall</span></div>
      <hr class="psep">
      <div class="row"><span>Seed</span><span><input class="num" inputmode="decimal" id="pSeed" value="${l.seed}"> <button id="pDice" title="New seed">&#x2684;</button></span></div>
      <hr class="psep">
      <div class="row"><span>Pose</span><span class="btns" style="flex-wrap:wrap;margin:0">${[["", "as in the Library"], ...CREATURE_POSES].map(([id, lb]) =>
        `<button class="crPose ${(l.cpose || "") === id ? "primary" : ""}" data-p="${id}">${lb}</button>`).join("")}</span></div>
      <p class="note">Re-render after changing it. For anything else ("leaping", "rearing up") use Edit by instruction below.</p>
      <hr class="psep">
      ${angleKv(l)}
      <p class="note">Size comes from the creature's real size (Library), against the scene scale; drag it along the floor.</p>
      <hr class="psep">
      <div class="row stack"><span>Extra tags</span><textarea id="pTags" class="tags" placeholder="e.g. growling, looking at viewer">${esc(l.tags || "")}</textarea></div>
      <div class="kv" id="pJob">${jobText(l)}</div>
      <h3 style="margin-top:12px">Rider</h3>
      ${(() => { const riders = S.layers.filter((x) => x.type === "character" && !x.creature && x.img && x.imgUrl);
        return l.img ? (riders.length ? `<div class="row"><span>Who</span><select id="crRider">${riders.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select></div>
          <div class="btns"><button class="primary" id="crRide" ${l.job ? "disabled" : ""}>Seat them on its back (about 2 min)</button></div>
          <p class="note">Qwen draws the rendered character riding this creature (their render is the reference). The result is a
            new version of this layer; the character's own layer is hidden.</p>`
          : `<p class="note">Render a character in this panel first; then it can ride this creature.</p>`)
          : `<p class="note">Render the creature first.</p>`; })()}
      ${editUi(l)}`;
    wireEditUi(l);
    document.querySelectorAll(".crPose").forEach((b) => (b.onclick = () => { l.cpose = b.dataset.p || ""; renderProps(); renderLayers(); draw(); save(); }));
    if ($("crRide")) $("crRide").onclick = () => {
      const r = S.layers.find((x) => x.id === +$("crRider").value); if (!r) return;
      const q = new URLSearchParams(l.imgUrl.split("?")[1] || ""), rq = new URLSearchParams(r.imgUrl.split("?")[1] || "");
      // no names in the instruction: Qwen tends to letter them onto the picture (a saddle cloth said "ZZ" in the test)
      const txt = "Put the person from image 2 on the back of the creature in image 1, riding it: sitting astride, holding on, " +
        "at a natural size for a human rider. Keep the person exactly as in image 2 (face, hair, clothes, colors) and the creature " +
        "exactly as in image 1. No text, letters or logos";
      renderLayer(l, { edit: `rider: ${r.name}`, recipe: ["edit_layer", { subfolder: q.get("subfolder"), filename: q.get("filename"),
        instruction: txt, seed: Math.floor(Math.random() * 1e9), ref_layer: { subfolder: rq.get("subfolder").replace(/\\/g, "/"), filename: rq.get("filename") },
        keep_size: true }], after: (lay, oldBox, oldH) => {          // same framing: keep the creature's size, the rider adds height
          if (oldBox && lay.imgBox) lay.height_m = Math.round(lay.height_m * (lay.imgBox.h / lay.img.height) / (oldBox.h / oldH) * 100) / 100;
          r.visible = false; lay.rider = r.charId;
          status(`${r.name} now rides the ${lay.name} (${r.name}'s own layer is hidden; size kept: ${lay.height_m} m incl. rider).`);
        } });
    };
    $("pH").onchange = upd((t) => (l.height_m = Math.max(0.05, +t.value || l.height_m)));
    $("pTags").onchange = upd((t) => (l.tags = t.value.replace(/\s*\n+\s*/g, ", ").trim()));
    $("pSeed").onchange = upd((t) => (l.seed = +t.value || 1));
    $("pDice").onclick = upd(() => (l.seed = Math.floor(Math.random() * 1e9)));
  }
  function renderProps() {
    renderFinish();
    if (!S.project) { $("props").innerHTML = ""; return; }
    if (S.mode !== "page" && selList().length > 1) return multiProps();
    renderPropsInner();
    if (S.mode === "page") return;
    const l = S.layers.find((x) => x.id === S.sel);
    if (l && l.type === "group") return groupProps(l);
    if (!l || !isFigure(l) || !$("props")) return;
    const gs = S.layers.filter((x) => x.type === "group");
    const row = document.createElement("div"); row.className = "row";
    row.innerHTML = `<span>Group</span><select id="pGroup"><option value="">none</option>${gs.map((g) =>
      `<option value="${g.id}" ${l.group === g.id ? "selected" : ""}>${esc(g.name)}</option>`).join("")}<option value="new">+ New group...</option></select>`;
    const sep = document.createElement("hr"); sep.className = "psep";
    $("props").prepend(row, sep);
    $("pGroup").onchange = (e) => {
      if (e.target.value === "new") {
        const name = prompt("Name of the new group:", `Group ${gs.length + 1}`);
        if (!name) { renderProps(); return; }
        l.group = newGroup(name.trim()).id;
      } else if (e.target.value) l.group = +e.target.value; else delete l.group;
      renderLayers(); renderProps(); draw(); save();
    };
  }
  function groupProps(g) {
    const ms = membersOf(g);
    $("props").innerHTML = `
      <div class="row"><span>Group</span><input id="gName" value="${esc(g.name)}"></div>
      <div class="kv">${ms.length} layer${ms.length === 1 ? "" : "s"}${g.visible ? "" : " &middot; hidden"}${g.locked ? " &middot; locked" : ""}</div>
      ${ms.map((m) => `<div class="row"><span class="gm" data-id="${m.id}" style="cursor:pointer;text-decoration:underline">${esc(m.name)}</span>
        <button class="gOut" data-id="${m.id}" title="Take it out of the group (the layer stays)">Remove</button></div>`).join("")}
      <div class="row"><span>Scale</span><span><input type="range" id="gScale" min="0.5" max="2" step="0.01" value="1" ${g.locked || !ms.length ? "disabled" : ""}> <b id="gScaleV">100%</b></span></div>
      <div class="btns"><button id="gUngroup">Ungroup</button><button class="danger" id="gDelAll" ${ms.length ? "" : "disabled"}>Delete group and its layers</button></div>
      <p class="note">Drag any member on the canvas to move the whole group (or Shift-drag a member when a single layer is
        selected). Scale changes the spacing around the group's centre; characters keep their size from depth (manual-size
        ones resize). The eye and lock in the Layers list act on the whole group. Drawing order still follows depth.</p>`;
    $("gName").onchange = (e) => { g.name = e.target.value.trim() || g.name; renderLayers(); save(); };
    document.querySelectorAll(".gm").forEach((el) => (el.onclick = () => { S.sel = +el.dataset.id; renderLayers(); renderProps(); draw(); }));
    document.querySelectorAll(".gOut").forEach((b) => (b.onclick = () => {
      const m = S.layers.find((x) => x.id === +b.dataset.id); if (m) delete m.group; renderLayers(); renderProps(); draw(); save(); }));
    let base = null;
    $("gScale").oninput = (e) => { base = base || groupBase(g); groupScale(base, +e.target.value); $("gScaleV").textContent = Math.round(e.target.value * 100) + "%"; draw(); };
    $("gScale").onchange = () => { if (base) base.forEach((b) => b.m.type === "crowd" && (b.m.single ? bakeMove(b.m) : crowdPreview(b.m))); base = null; renderProps(); renderLayers(); draw(); save(); };
    $("gUngroup").onclick = () => { ms.forEach((m) => delete m.group); S.layers = S.layers.filter((x) => x !== g); S.sel = null; renderLayers(); renderProps(); draw(); save(); };
    $("gDelAll").onclick = () => {
      if (!confirm(`Delete the group "${g.name}" and its ${ms.length} layer${ms.length === 1 ? "" : "s"}?`)) return;
      const gone = new Set([g.id, ...ms.map((m) => m.id)]);
      ms.filter((m) => m.type === "pair").forEach((m) => { unpair(m); });
      S.layers = S.layers.filter((x) => !gone.has(x.id)); S.sel = null; renderLayers(); renderProps(); draw(); save();
    };
  }
  function renderPropsInner() {
    if (S.mode === "page" && window.CSPages) return window.CSPages.renderProps();
    const l = S.layers.find((x) => x.id === S.sel);
    if (l && l.type === "group") return;
    if (l && (l.type === "character" || l.type === "pair")) S.lastFig = l.id;
    if (!l) { $("props").innerHTML = `<p class="note">Select a layer.</p>`; return; }
    if (l.type === "blank") return blankProps(l);
    if (l.type === "panel") {
      const onCanvas = [...new Set(S.layers.filter((x) => x.type === "character" && !x.creature).map((x) => x.charId))];
      const fx = l.fix || (l.fix = { prompt: "", character: "", denoise: 0.75 });
      $("props").innerHTML = `${(l.colorCheck || []).length ? `<div class="kv">Colors after Compose: ${l.colorCheck.map((x) =>
          `${esc(x.name)} <b style="color:${x.changed ? "#ff8a6a" : "#8fd18f"}">${x.changed ? "changed" : "ok"}</b> (${x.delta})`).join(", ")}</div>` : ""}
        <div class="kv">Panel <b>${l.w || "?"} x ${l.h || "?"} px</b>${l.parent ? " (fix)" : ""}<br>
        Hide it (eye) to see and edit the layout below.</div>
        <div class="btns"><a href="${l.imgUrl}" target="_blank"><button>Open full size</button></a></div>
        <h3 style="margin-top:12px">Fix an area (inpaint)</h3>
        <p class="note">Brush tool (B) paints the area to redo; hold Alt or press E to erase. [ and ] change the size.
          Or draw it: <b>Rectangle</b> or <b>Shape</b> (click points, or trace; they add to the mask).</p>
        <div class="btns">${[["rect", "Rectangle"], ["lasso", "Shape"]].map(([t, lb]) => `<button class="fShape${S.areaDraw && S.areaDraw.panel && S.areaDraw.lid === l.id && S.areaDraw.tool === t ? " cur aTool" : ""}" data-t="${t}">${lb}</button>`).join("")}</div>
        <div class="row"><span>Brush</span><input type="range" id="fBrush" min="4" max="200" value="${S.brush}"></div>
        <div class="row"><span>Describe</span><input id="fPrompt" value="${fx.prompt.replace(/"/g, "&quot;")}" placeholder="e.g. black hair, plain wall behind"></div>
        <div class="row"><span>Character</span><select id="fChar"><option value="">none (background / edges)</option>
          ${onCanvas.map((c) => `<option value="${c}" ${c === fx.character ? "selected" : ""}>${(charOf(c) || {}).name || c} (use LoRA)</option>`).join("")}
        </select></div>
        <div class="row"><span>LoRA</span><select id="fLora" title="Optional: an item, place or style LoRA (put its trigger word in Describe)"><option value="">none</option>
          ${(S.loraList || []).concat(fx.lora && !(S.loraList || []).includes(fx.lora) ? [fx.lora] : []).map((f) => `<option value="${esc(f)}" ${fx.lora === f ? "selected" : ""}>${esc(f.replace(/\.safetensors$/, ""))}</option>`).join("")}</select></div>
        ${fx.lora ? `<div class="row"><span>LoRA strength</span><input id="fLoraW" class="num" inputmode="decimal" value="${fx.loraW ?? 0.8}"></div>` : ""}
        <div class="row"><span>Strength</span><span><input type="range" id="fDen" min="0.3" max="1" step="0.05" value="${fx.denoise}">
          <b id="fDenV">${fx.denoise}</b></span></div>
        <div class="btns"><button class="primary" id="fGo" ${l.fixJob ? "disabled" : ""}>${l.fixJob ? "Working..." : "Inpaint"}</button>
          <button id="fClear">Clear mask</button></div>
        <div class="kv" id="fMsg">${l.fixMsg || ""}</div>
        <p class="note">"none" for background and edge fixes (a character's prompt there draws a new mini person).
          Pick the character when repainting part of them (hand, hair, face).</p>
        <h3 style="margin-top:12px">Black &amp; white (manga)</h3>
        ${bwFields(l.bw || (curPanel() || {}).bw, "lb")}
        <div class="btns"><button class="primary" id="lbGo">${l.bwOf ? "Redo from the color panel" : "Make B&amp;W version"}</button></div>
        <p class="note">A few seconds, no AI: ink lines, solid blacks and screentone from this panel. Makes a new panel
          layer; the color one stays (eye icon). Tune the sliders and run again.</p>
        ${fxUi(l)}`;
      $("fBrush").oninput = (e) => { S.brush = +e.target.value; draw(); };
      $("fPrompt").onchange = (e) => (fx.prompt = e.target.value);
      $("fChar").onchange = (e) => (fx.character = e.target.value);
      $("fDen").oninput = (e) => { fx.denoise = +e.target.value; $("fDenV").textContent = fx.denoise; };
      $("fClear").onclick = () => { clearMask(l); draw(); };
      $("fGo").onclick = () => inpaintPanel(l);
      if (!S.loraList) areaLoras();
      $("fLora").onchange = (e) => { fx.lora = e.target.value || undefined; if (!fx.lora) delete fx.loraW; renderProps(); save(); };
      if ($("fLoraW")) $("fLoraW").onchange = (e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) fx.loraW = Math.max(-2, Math.min(2, v)); e.target.value = fx.loraW ?? 0.8; save(); };
      document.querySelectorAll("#props .fShape").forEach((b) => (b.onclick = () => {
        const D = S.areaDraw, on = D && D.panel && D.lid === l.id && D.tool === b.dataset.t;
        S.areaLasso = null; S.areaDraw = on ? null : { lid: l.id, tool: b.dataset.t, panel: true }; renderProps(); draw();
      }));
      wireFx(l);
      wireBwFields("lb", () => (l.bw = { ...BW_DEF, ...(l.bw || (curPanel() || {}).bw || {}) }), () => save());
      $("lbGo").onclick = () => { const src = l.bwOf ? S.layers.find((x) => x.id === l.bwOf) : l;
        if (!src) { status("The color panel of this B&W layer was deleted."); return; }
        src.bw = { ...(l.bw || {}) }; makeBw(src); };
      return;
    }
    if (l.type === "plate") {
      const F = S.scale.floor, ed = !!S.floorEdit;
      const P = curPanel(), cr = P && P.crop, he = !!S.hzEdit, ce = !!S.cropEdit;
      $("props").innerHTML = `${emptyPanelHtml()}${S.scale.empty_panel ? "" : `<div class="kv">Location <b>${S.loc.id}</b><br>View <b>${S.loc.view}</b>, lighting <b>${S.loc.lighting}</b>
        <br>The plate is never altered; characters are placed on top.</div>`}
        <h3 style="margin-top:12px">Framing (this panel)</h3>
        <div class="seg cn-shots">${SHOTS.map(([id, label]) => `<button data-shot="${id}" class="${(cr ? cr.shot : "full") === id ? "active" : ""}">${label}</button>`).join("")}</div>
        <div class="row" style="margin-top:6px"><span>Aspect</span><select id="crAspect">${ASPECTS.map(([id, label]) => `<option value="${id}" ${(cr ? cr.aspect : "plate") === id ? "selected" : ""}>${label}</option>`).join("")}</select></div>
        <div class="kv">${cr ? `Frame <b>${cr.w} x ${cr.h} px</b> (panel ${cr.w * 2} x ${cr.h * 2})${cr.on ? `, on <b>${cr.on}</b>` : ""}` : "The whole plate."}</div>
        <div class="btns">${cr ? `<button id="crEdit" class="${ce ? "primary" : ""}">${ce ? "Done" : "Move frame"}</button>` : ""}</div>
        <p class="note">${(() => { const lf = S.layers.find((x) => x.id === S.lastFig); return lf ? `Medium and close-up shots center on <b>${lf.name}</b> (the last character you selected).` : "Select a character first, then come back here: medium and close-up shots center on them."; })()}
          Make Panel crops the final image to the frame.</p>
        <h3 style="margin-top:12px">Compose (this panel)</h3>
        ${(() => { const c = (P && P.compose) || {}; return `
        <label class="chk"><input type="checkbox" id="cmOn" ${c.on ? "checked" : ""}> Compose with Qwen at Make Panel</label>
        ${c.on ? `<textarea id="cmTxt" rows="3" style="width:100%;margin-top:4px" placeholder="What happens (optional), e.g. Iris and Dorian talk, Ichigo waves at them">${esc(c.text || "")}</textarea>
        <div class="row"><span>Background</span><select id="cmBg"><option value="" ${c.keep == null ? "selected" : ""}>auto</option>
          <option value="1" ${c.keep === true ? "selected" : ""}>keep exactly</option><option value="0" ${c.keep === false ? "selected" : ""}>let Qwen redraw</option></select></div>
        <div class="row"><span>Shadows</span><select id="cmSh">${[["soft", "soft (lighter)"], ["normal", "normal"], ["strong", "strong (as Qwen draws them)"]].map(([v, lb]) =>
          `<option value="${v}" ${(c.shadows || "normal") === v ? "selected" : ""}>${lb}</option>`).join("")}</select></div>
        <div class="row"><span>Image 2</span><select id="cmRef"><option value="">none</option>${(S.editRefs || []).map((r) =>
          `<option value="${r.kind}/${r.id}" ${c.ref === r.kind + "/" + r.id ? "selected" : ""}>${esc(r.kind)}: ${esc(r.name)}</option>`).join("")}</select></div>
        <label class="chk"><input type="checkbox" id="cmRes" ${c.restore ? "checked" : ""}> Identity passes with each character's render (experimental: may zoom in)</label>` : ""}
        <p class="note">${c.on ? "Make Panel draws the placed characters into the scene as one picture (shadows, contact, the action above), about 2.5 min more. Use names: each is tagged with where that character stands. Auto background: kept exactly when there is no action text." :
          "Off: characters are pasted and their edges blended (fast). On: Qwen redraws them into the scene, so they can touch, turn or gesture."}</p>`; })()}
        <h3 style="margin-top:12px">Detail passes (this panel)</h3>
        <label class="chk"><input type="checkbox" id="hdOn" ${!P || P.hands !== false ? "checked" : ""}> Fix hands (each character's hands, with their LoRA; about +15 s per character)</label>
        <h3 style="margin-top:12px">Black &amp; white (this panel)</h3>
        <label class="chk"><input type="checkbox" id="bwOn" ${P && P.bw && P.bw.on ? "checked" : ""}> Make Panel outputs black &amp; white (manga)</label>
        ${P && P.bw && P.bw.on ? bwFields(P.bw, "pb") : ""}
        <p class="note">The color version is saved too. Finished panels also have a "Make B&amp;W version" button.</p>
        <h3 style="margin-top:12px">Horizon</h3>
        <div class="kv">${S.scale.horizon_y != null ? `y <b>${Math.round(S.scale.horizon_y)} px</b> (${S.scale.horizon_edited ? "set by hand" : "from the scale spots"})` : "none"}</div>
        <div class="btns"><button id="hzEdit" class="${he ? "primary" : ""}">${he ? "Done" : "Drag horizon"}</button>
          ${S.scale.horizon_edited ? `<button id="hzReset">Reset to auto</button>` : ""}</div>
        <div class="row"><span>Horizon y</span><span><input class="num" inputmode="decimal" id="hzY" step="10" value="${S.scale.horizon_y != null ? Math.round(S.scale.horizon_y) : ""}"> px</span></div>
        <p class="note">${he ? (S.scale.camera ? "Drag the yellow line: it sets how much the camera tilts." : "Drag the yellow line. People near the bottom keep their size; everyone resizes with depth as you move it.") :
          "Eye level of the camera. Shots from above can have it above the picture (negative y), shots from below under it: type the value."}</p>
        <h3 style="margin-top:12px">Camera height</h3>
        <div class="row"><span>Camera</span><select id="camPre"><option value="">Auto${S.scale.camera_auto_m ? ` (~${S.scale.camera_auto_m} m, eye level)` : ""}</option>
          ${CAMS.map(([v, lb]) => `<option value="${v}" ${S.scale.camera && +v === S.scale.camera.height_m ? "selected" : ""}>${lb}</option>`).join("")}
          ${S.scale.camera && !CAMS.some(([v]) => +v === S.scale.camera.height_m) ? `<option value="${S.scale.camera.height_m}" selected>Custom (${S.scale.camera.height_m} m)</option>` : ""}</select></div>
        ${S.scale.camera ? `<div class="row"><span>Height</span><span><input class="num" inputmode="decimal" id="camH" step="0.1" min="0.05" value="${S.scale.camera.height_m}"> m</span></div>
        <div class="row"><span>Lens</span><span><input class="num" inputmode="decimal" id="camF" step="5" min="10" max="120" value="${S.scale.camera.fov_deg}"> &deg; (tall side)</span></div>
        <div class="kv">Tilt <b>${(() => { const H = S.scale.height, f = H / 2 / Math.tan(S.scale.camera.fov_deg * Math.PI / 360); const t = Math.atan((H / 2 - S.scale.horizon_y) / f) * 180 / Math.PI; return Math.abs(t) < 1 ? "level" : `${Math.abs(t).toFixed(0)}&deg; ${t > 0 ? "down" : "up"}`; })()}</b> (from the horizon)</div>` : ""}
        <p class="note">${S.scale.camera ? "Characters get their size from the camera height and the horizon: a high camera makes everyone smaller toward the bottom; a low one makes them tower. Wider lens = stronger effect of the tilt." :
          "Auto assumes the camera is at eye level. For shots from above or below, pick a height that matches the picture."}</p>
        ${S.scale.made_from ? `<h3 style="margin-top:12px">This view's lightings</h3>
          ${(S.scale.lightings || []).map((lt) => `<div class="row"><span>${esc(lt)}</span><span>${(S.scale.plates || []).includes(lt)
            ? "ready" : `<button class="vlMake" data-lt="${esc(lt)}" ${S.vlJob ? "disabled" : ""}>${S.vlJob === lt ? "Working..." : "Make (about 2 min)"}</button>`}</span></div>`).join("")}
          <p class="note">Made from "${esc(S.scale.made_from.view)}" with a camera move. Another lighting = the same move on that
            lighting's picture; the new areas are drawn to match this view's existing picture.</p>` : ""}
        <h3 style="margin-top:12px">New camera angle</h3>
        ${NEWCAM.map(([k, lb, mn, mx, st, u]) => `<div class="row"><span>${lb}</span><span><input type="range" id="nc_${k}" min="${mn}" max="${mx}" step="${st}" value="${(S.newCam || {})[k] || 0}">
          <b>${(S.newCam || {})[k] || 0}</b> ${u}</span></div>`).join("")}
        <div class="btns"><button class="primary" id="ncGo">Preview</button><button id="ncReset">Reset</button>
          <button id="ncPic" title="A photo, sketch or render of the same place, from another angle">Add a picture as a view...</button></div>
        <p class="note">Moves the camera inside this location using its depth map: same room, same style, from another angle
          (turn, tilt, step in, step aside, go higher). The preview is instant; the AI then draws what the old camera never saw.
          Small moves look best. Saved as a new view.</p>
        <h3 style="margin-top:12px">Focal points (${(S.scale.focal || []).length})</h3>
        <div class="btns"><button id="fcAdd" class="${S.focalAdd ? "primary" : ""}">${S.focalAdd ? "Click the canvas..." : "Add focal point"}</button>
          ${(S.scale.focal || []).length ? `<button id="fcClear">Clear</button>` : ""}</div>
        <p class="note">Where the eye should go in this view (composition guides, shown with Spots).</p>
        <h3 style="margin-top:12px">Floor (where people can stand)</h3>
        <div class="kv">${F ? `${F.length} points, ${S.scale.floor_auto ? `auto-detected${S.scale.has_depth ? " (color + depth)" : " (color only)"}` : "edited"}` : "none detected: crowds can go anywhere"}</div>
        <div class="btns"><button id="flEdit" class="${ed ? "primary" : ""}" ${S.floorPaint ? "disabled" : ""}>${ed ? "Done editing" : "Edit points"}</button>
          <button id="flPaint" class="${S.floorPaint ? "primary" : ""}" ${ed ? "disabled" : ""}>${S.floorPaint ? "Painting..." : "Paint floor"}</button>
          ${ed ? `<button id="flSave">Save</button>` : ""}<button id="flAuto">Auto-detect</button></div>
        ${S.floorPaint ? `<div class="seg" style="margin-top:6px"><button id="fpAdd" class="${S.floorPaint.erase ? "" : "active"}">Add floor</button>
          <button id="fpErase" class="${S.floorPaint.erase ? "active" : ""}">Erase</button></div>
          <div class="row"><span>Brush</span><input type="range" id="fpSize" min="6" max="300" value="${S.brush}"></div>
          <div class="btns"><button class="primary" id="fpSave">Save floor</button><button id="fpCancel">Cancel</button></div>
          <p class="note">Paint where people can stand; Erase (or hold Alt) removes. [ and ] change the brush. Saved as one
            outline: if the painting has separate pieces, the biggest one is kept.</p>` : ""}
        ${ed ? `<p class="note">Drag the points. Double-click an edge to add a point; right-click a point to remove it. Keep
          the outline on the floor's edge where it meets the walls (baseboards).</p>` : `<p class="note">Crowds only place people
          whose feet and footprint are on the floor, with some space from the walls. Characters dragged off the floor get a
          warning.</p>`}
        <h3 style="margin-top:12px">Walls</h3>
        <div class="kv">${!S.walls || S.walls.key !== wallKey() ? "not looked for yet" : S.walls.busy ? "finding..."
          : S.walls.reason ? esc(S.walls.reason) : `${S.walls.list.length} found in the depth map`}</div>
        ${S.walls && S.walls.key === wallKey() && !S.walls.busy ? S.walls.list.map((w) => `<label class="chk"><input type="checkbox" data-wall="${w.id}" ${w.hidden ? "" : "checked"}>
          ${esc(w.side)} wall <span class="note">(${w.height_m} m high)</span></label>`).join("<br>") : ""}
        <div class="btns"><button id="wlFind" ${S.walls && S.walls.busy ? "disabled" : ""}>${S.walls && S.walls.key === wallKey() && !S.walls.busy ? "Find again" : "Find walls"}</button></div>
        <p class="note">Found in the depth map, like the floor. With Walls on (location bar), a character dragged near a wall
          stands against it (hold Alt to drag freely). Untick a wall that was found by mistake.</p>
        <h3 style="margin-top:12px">Objects</h3>
        <div class="kv">${!S.objects || S.objects.key !== wallKey() ? "not looked for yet" : S.objects.busy ? "finding..."
          : S.objects.reason ? esc(S.objects.reason) : `${S.objects.list.length} found; people behind them are hidden by them`}</div>
        ${objOn() && S.objects.list.length ? `<div class="oblist" style="max-height:190px;overflow:auto">${S.objects.list.map((o) =>
          `<label class="chk" ${o.id === S.objPick ? 'style="font-weight:600"' : ""}><input type="checkbox" data-obj="${o.id}" ${o.hidden ? "" : "checked"}>
          ${esc(o.label)} <span class="note">(${o.dist_m} m)</span></label>`).join("<br>")}</div>` : ""}
        <div class="btns"><button id="obFind" ${S.objects && S.objects.busy ? "disabled" : ""}>${objOn() ? "Find again" : "Find objects"}</button></div>
        <p class="note">Found in the picture (furniture, doors, plants...) and placed in depth. A character standing behind an
          object is hidden by it, on the canvas and in Make Panel. With Objects on, click one on the canvas to pick it.
          Untick an object so it hides nobody.</p>`;
      bindEmptyPanel();
      $("flEdit").onclick = () => {
        if (ed) { S.floorEdit = null; saveFloor(); }
        else { S.floorEdit = { pts: (F || [[S.scale.width * 0.1, S.scale.height * 0.98], [S.scale.width * 0.9, S.scale.height * 0.98],
          [S.scale.width * 0.6, S.scale.height * 0.6], [S.scale.width * 0.4, S.scale.height * 0.6]]).map((p) => p.slice()) };
          S.scale.floor = S.floorEdit.pts; $("showFloor").checked = true; }
        renderProps(); draw();
      };
      if ($("flSave")) $("flSave").onclick = () => saveFloor();
      $("flPaint").onclick = () => { if (S.floorPaint) return; startFloorPaint(); renderProps(); draw(); };
      if ($("fpAdd")) { $("fpAdd").onclick = () => { S.floorPaint.erase = false; renderProps(); };
        $("fpErase").onclick = () => { S.floorPaint.erase = true; renderProps(); };
        $("fpSize").oninput = (e) => { S.brush = +e.target.value; draw(); };
        $("fpSave").onclick = () => saveFloorPaint();
        $("fpCancel").onclick = () => { S.floorPaint = null; renderProps(); draw(); }; }
      $("fcAdd").onclick = () => { S.focalAdd = !S.focalAdd; $("showSpots").checked = true; renderProps(); draw(); };
      if ($("fcClear")) $("fcClear").onclick = () => { S.scale.focal = []; saveFocal(); };
      $("flAuto").onclick = () => saveFloor(true);
      $("wlFind").onclick = () => { $("showWalls").checked = true; loadWalls(!!(S.walls && S.walls.key === wallKey())); };
      document.querySelectorAll("[data-wall]").forEach((c) => c.onchange = () => hideWall(c.dataset.wall, !c.checked));
      $("obFind").onclick = () => { $("showObjects").checked = true; loadObjects(objOn(), true); };
      document.querySelectorAll("[data-obj]").forEach((c) => c.onchange = () => hideObject(c.dataset.obj, !c.checked));
      const pk = document.querySelector(`[data-obj="${S.objPick}"]`); if (pk) pk.scrollIntoView({ block: "nearest" });
      document.querySelectorAll("[data-shot]").forEach((b) => b.onclick = () => setFraming(b.dataset.shot, $("crAspect").value));
      $("crAspect").onchange = (e) => setFraming(cr ? cr.shot : "wide", e.target.value, !!cr);
      if ($("crEdit")) $("crEdit").onclick = () => { S.cropEdit = !S.cropEdit; renderProps(); draw(); };
      const cmSet = (f) => { const Pn = curPanel(); if (!Pn) return; Pn.compose = Pn.compose || {}; f(Pn.compose); save(); };
      $("hdOn").onchange = (e) => { const Pn = curPanel(); if (Pn) { Pn.hands = e.target.checked; save(); } };
      $("bwOn").onchange = (e) => { const Pn = curPanel(); if (!Pn) return; Pn.bw = { ...BW_DEF, ...(Pn.bw || {}), on: e.target.checked }; save(); renderProps(); };
      wireBwFields("pb", () => curPanel().bw, () => save());
      $("cmOn").onchange = (e) => { cmSet((c) => (c.on = e.target.checked)); renderProps(); };
      if ($("cmTxt")) $("cmTxt").onchange = (e) => cmSet((c) => (c.text = e.target.value));
      if ($("cmBg")) $("cmBg").onchange = (e) => cmSet((c) => (c.keep = e.target.value === "" ? null : e.target.value === "1"));
      if ($("cmRes")) $("cmRes").onchange = (e) => cmSet((c) => (c.restore = e.target.checked));
      if ($("cmSh")) $("cmSh").onchange = (e) => cmSet((c) => (c.shadows = e.target.value));
      if ($("cmRef")) { if (!S.editRefs) loadEditRefs().then(() => renderProps()); $("cmRef").onchange = (e) => cmSet((c) => (c.ref = e.target.value)); }
      NEWCAM.forEach(([k]) => { const el = $("nc_" + k);
        el.oninput = (e) => { S.newCam = { ...(S.newCam || {}), [k]: +e.target.value }; e.target.parentElement.querySelector("b").textContent = e.target.value; }; });
      $("ncGo").onclick = () => previewAngle();
      $("ncPic").onclick = () => pictureAsView();
      document.querySelectorAll(".vlMake").forEach((b) => (b.onclick = () => makeViewLighting(b.dataset.lt)));
      $("ncReset").onclick = () => { S.newCam = {}; renderProps(); };
      $("hzEdit").onclick = () => { S.hzEdit = !S.hzEdit; if (S.hzEdit) $("showHorizon").checked = true; renderProps(); draw(); };
      if ($("hzReset")) $("hzReset").onclick = () => saveHorizon(null);
      $("hzY").onchange = (e) => { const v = e.target.value === "" ? null : +e.target.value; if (v == null || isFinite(v)) saveHorizon(v); };
      $("camPre").onchange = (e) => saveCamera(e.target.value === "" ? null : +e.target.value, (S.scale.camera || {}).fov_deg || 50);
      if ($("camH")) $("camH").onchange = (e) => saveCamera(Math.max(0.05, +e.target.value || S.scale.camera.height_m), S.scale.camera.fov_deg);
      if ($("camF")) $("camF").onchange = (e) => saveCamera(S.scale.camera.height_m, Math.max(10, Math.min(120, +e.target.value || 50)));
      return;
    }
    if (l.type === "pair") return renderPairProps(l);
    if (l.type === "crowd") return renderCrowdProps(l);
    if (l.creature) return renderCreatureProps(l);
    const c = charOf(l.charId) || { outfits: [] };
    const b = charBox(l);
    const poses = S.bank.poses.map((p) => `<option ${p === l.pose ? "selected" : ""}>${p}</option>`).join("");
    const outfits = c.outfits.map((o) => `<option ${o === l.outfit ? "selected" : ""}>${o}</option>`).join("");
    $("props").innerHTML = `
      <div class="row"><span>Character</span><b>${c.name || l.charId}</b></div>
      <div class="row"><span>Height</span><input class="num" inputmode="decimal" step="0.01" id="pH" value="${l.height_m}"> </div>
      <hr class="psep">
      <div class="row"><span>Seed</span><span><input class="num" inputmode="decimal" id="pSeed" value="${l.seed}">
        <button id="pDice" title="New seed">&#x1F3B2;</button></span></div>
      ${versionUi(l, (h) => h.spec.edit ? "edit: " + esc(h.spec.edit.slice(0, 40)) : `seed ${h.spec.seed}, ${h.spec.pose}`)}
      <hr class="psep">
      <div class="row"><span>Outfit</span><select id="pOutMode"><option value="base">Base (from the character)</option>
        <option value="composed" ${composedOn(l) ? "selected" : ""}>Composed</option></select></div>
      ${composedOn(l) ? composedUi(l) : `<div class="row"><span>Base</span><select id="pOut">${outfits}</select></div>`}
      <div class="row"><span>Items</span><select id="pItems"><option value="(inventory)" ${l.items == null || l.items === "(inventory)" ? "selected" : ""}>
        their usual items</option><option value="" ${l.items === "" ? "selected" : ""}>none</option></select></div>
      ${""/* Colors field removed 2026-12-06 (a better color control is planned: BACKLOG 39); saved l.colors still render */}
      <hr class="psep">
      <div class="row"><span>Pose</span><span><select id="pPose">${poses}</select> <button id="pPoseGal" title="All poses as pictures: groups, favourites, search">Gallery...</button> <button id="pPoseImg" title="Take the pose from any picture (photo, manga page, screenshot)">From picture...</button></span></div>
      ${camUi(l)}
      ${wallList().length ? `<div class="row"><span>Against wall</span><select id="pWall"><option value="">-</option>${wallList().map((w) =>
        `<option value="${w.id}" ${l.wall === w.id ? "selected" : ""}>${esc(w.side)} wall</option>`).join("")}</select></div>` : ""}
      ${objOn() ? `<div class="row"><span>Behind objects</span><label class="chk"><input type="checkbox" id="pOcc" ${l.occlude === false ? "" : "checked"}>
        hidden by nearer objects</label></div>
        ${!l.creature && seatSpots().length ? `<div class="row"><span>Seat</span><select id="pSeat"><option value="">standing (no seat)</option>${seatSpots().filter((sp) => !sp.obj.hidden).map((sp) =>
          `<option value="${sp.obj.id}:${sp.k}" ${l.seat === `${sp.obj.id}:${sp.k}` ? "selected" : ""}>${esc(sp.obj.label)} ${sp.obj.n}${sp.k ? ` (place ${sp.k + 1})` : ""}</option>`).join("")}</select></div>` : ""}
        ${(() => { const b = blockedBy(l.x, l.y, l); return b ? `<div class="row" style="color:#ffb454"><span>Feet</span><span>inside the ${esc(b.obj ? b.obj.label : b.label)} <button id="pFree" title="Move the character to the nearest free floor">Move to free floor</button></span></div>` : ""; })()}` : ""}
      <hr class="psep">
      <div class="row"><span>Feet x, y</span><span><input class="num" inputmode="decimal" id="pX" value="${Math.round(l.x)}">
        <input class="num" inputmode="decimal" id="pY" value="${Math.round(l.y)}"></span></div>
      <div class="row"><span>Auto scale</span><label class="chk"><input type="checkbox" id="pAuto" ${l.autoScale ? "checked" : ""}>
        from height + depth</label></div>
      ${angleKv(l)}
      ${l.autoScale ? `<div class="kv">On canvas: <b>${Math.round(b.h)} px</b> tall (1 m = ${Math.round(b.h / l.height_m)} px at this depth).
        Drag the square on top of the head to size by eye.</div>`
      : `<div class="row"><span>Size by hand</span><span><input class="num" inputmode="decimal" id="pPx" min="8" value="${Math.round(l.h)}"> px</span></div>
        <div class="btns"><button id="pFitCam" title="Work out the camera height from this character's size, then size everyone from it">Fit camera to this size</button></div>
        <p class="note">Sized by hand. <b>Fit camera</b> makes this the scale for the whole view (all auto-scaled characters and crowds follow).</p>`}
      <hr class="psep">
      <div class="row stack"><span>Extra tags</span><textarea id="pTags" class="tags" placeholder="e.g. smile, holding phone">${esc(l.tags || "")}</textarea></div>
      <div class="kv" id="pJob">${jobText(l)}</div>
      ${pairUi(l)}
      ${editUi(l)}`;
    const upd = (f) => (e) => { f(e.target); renderProps(); renderLayers(); draw(); save(); };
    wirePairUi(l); wireEditUi(l);
    $("pH").onchange = upd((t) => (l.height_m = Math.max(0.3, +t.value || l.height_m)));
    $("pOutMode").onchange = upd((t) => { if (t.value === "composed") l.outfitMode = "composed"; else delete l.outfitMode; });
    if (composedOn(l)) wireComposedUi(l, upd);
    if ($("pOut")) $("pOut").onchange = upd((t) => {                 // colors of slots the new outfit doesn't have would fail the render
      l.outfit = t.value; const sl = (c.slots || {})[l.outfit] || {};
      if ((l.colors || "").split(",").some((x) => x.includes("=") && !(x.split("=")[0].trim() in sl))) l.colors = "";
      setTimeout(renderProps, 0);
    });
    $("pPose").onchange = upd((t) => { l.pose = t.value; if (t.value in STAND_AZ) setCam(l, { az: STAND_AZ[t.value], el: camOf(l).el }); });
    $("pPoseImg").onclick = () => poseFromPicture(l);
    $("pPoseGal").onclick = () => poseGallery(l);
    wireCamUi(l, upd);
    if ($("pWall")) $("pWall").onchange = upd((t) => {
      const sn = t.value ? wallSnap(l.x, l.y, t.value) : null;
      if (sn) { l.x = sn.q[0]; l.y = sn.q[1]; }
      l.wall = sn ? sn.w.id : null;
    });
    if ($("pOcc")) $("pOcc").onchange = upd((t) => (l.occlude = t.checked));
    if ($("pSeat") && l.type === "character") $("pSeat").onchange = (e) => {
      const before = l.seat, sp = seatSpots().find((q) => `${q.obj.id}:${q.k}` === e.target.value);
      if (sp) { l.x = sp.x; l.y = sp.y; l.wall = null; l.seat = e.target.value; } else l.seat = null;
      seatChanged(l, before); renderProps(); renderLayers(); draw(); save();
    };
    if ($("pFree")) $("pFree").onclick = () => {
      const f = freeSpot(l); if (!f) return status("No free floor found nearby.");
      l.x = f[0]; l.y = f[1]; renderProps(); draw(); save();
    };
    $("pX").onchange = upd((t) => (l.x = +t.value));
    $("pY").onchange = upd((t) => (l.y = +t.value));
    $("pAuto").onchange = upd((t) => { if (!t.checked) l.h = charBox(l).h; l.autoScale = t.checked; });
    if ($("pPx")) $("pPx").onchange = upd((t) => (l.h = Math.max(8, +t.value || l.h)));
    if ($("pFitCam")) $("pFitCam").onclick = () => fitCamera(l);
    $("pSeed").onchange = upd((t) => (l.seed = +t.value || 1));
    $("pDice").onclick = upd(() => (l.seed = Math.floor(Math.random() * 1e9)));
    $("pTags").onchange = upd((t) => (l.tags = t.value.replace(/\s*\n+\s*/g, ", ").trim()));
    $("pItems").onchange = upd((t) => (l.items = t.value));
    wireVersionUi(l, async (h) => {
      await loadLayerImage(l, h.imgUrl).catch((err) => (l.err = err.message));
      l.renderedSpec = h.spec; Object.assign(l, { outfit: h.spec.outfit, colors: h.spec.colors, pose: h.spec.pose,
        face: h.spec.face, seed: h.spec.seed, tags: h.spec.tags });
      if (h.spec.turn != null) setCam(l, { az: h.spec.turn, el: camOf(l).el });
      if (h.spec.composed) { l.outfitMode = "composed"; l.composed = h.spec.composed.map((p) => ({ ...p })); } else delete l.outfitMode;
      renderProps(); renderLayers(); draw(); save();
    });
  }

  function renderScene() {
    const s = S.scale; if (!s) return;
    const mm = (px) => (px / S.dpi * 25.4).toFixed(0);
    const tip = (s.camera ? `Camera ${s.camera.height_m} m high: a ${s.reference_height_m.toFixed(2)} m person is ` : `Scale is fitted from the location's spots: a ${s.reference_height_m.toFixed(2)} m person is `) +
      `${Math.round(bodyPx(s.height * 0.9))} px tall near the bottom and shrinks toward the horizon.`;
    $("scene").innerHTML = `
      <label title="Plate size (set by the location's picture)">Canvas <b>${s.width} x ${s.height} px</b></label><span class="sep"></span>
      <label title="How big the final panel prints at this resolution (Make Panel output: 2x the canvas, ${s.width * 2} x ${s.height * 2} px)">Print size @ <input class="num" inputmode="decimal" id="sDpi" value="${S.dpi}"> DPI =
        <b>${mm(s.width * 2)} x ${mm(s.height * 2)} mm</b></label><span class="sep"></span>
      <label title="${tip} Character heights are compared to this person.">Scale <b>${s.reference_height_m.toFixed(2)} m person</b></label><span class="sep"></span>
      <label title="Eye level of the camera, in plate pixels from the top">Horizon <b>${s.horizon_y !== null ? "y " + Math.round(s.horizon_y) : "n/a"}</b></label><span class="sep"></span>
      <label class="chk" title="Nearer characters (lower on the floor) are drawn in front"><input type="checkbox" id="sAuto" ${S.autoDepth ? "checked" : ""}> Auto depth</label>`;
    $("sDpi").onchange = (e) => { S.dpi = Math.max(1, +e.target.value || 300); renderScene(); };
    $("sAuto").onchange = (e) => { S.autoDepth = e.target.checked; renderLayers(); draw(); };
  }

  // ---------- view ----------
  function resize() {
    const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    cv.width = r.width * d; cv.height = r.height * d; ctx.setTransform(d, 0, 0, d, 0, 0); draw();
  }
  function fit() {
    const [FW, FH] = contentSize();
    if (!FW) return;
    const r = cv.getBoundingClientRect(), m = 30;
    if (r.width < 2 * m + 20 || r.height < 2 * m + 20) return;            // stage hidden (Assets mode)
    const z = Math.min((r.width - 2 * m) / FW, (r.height - 2 * m) / FH);
    S.view = { z, x: (r.width - FW * z) / 2, y: (r.height - FH * z) / 2 };
    $("zoomInfo").textContent = Math.round(z * 100) + "%"; draw();
  }
  function contentSize() {
    return S.mode === "page" && window.CSPages ? window.CSPages.size() : S.scale ? [S.scale.width, S.scale.height] : [0, 0];
  }
  const zoomBy = (f) => { const r = cv.getBoundingClientRect(); zoomAt(f, r.width / 2, r.height / 2); };
  function zoomAt(f, sx, sy) {
    const [px, py] = toPlate(sx, sy);
    S.view.z = Math.min(8, Math.max(0.05, S.view.z * f));
    S.view.x = sx - px * S.view.z; S.view.y = sy - py * S.view.z;
    $("zoomInfo").textContent = Math.round(S.view.z * 100) + "%"; draw();
  }

  // ---------- drawing ----------
  function drawRendered(l, sel) {
    const b = charBox(l), B = l.imgBox, k = b.h / B.h, z = S.view.z;
    const [fx, fy] = toScreen(l.x, l.y);
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,.28)";                                   // provisional contact shadow (M3 replaces it)
    ctx.beginPath(); ctx.ellipse(fx, fy, b.w * z * 0.45, Math.max(2, b.h * z * 0.018), 0, 0, 7); ctx.fill();
    ctx.translate(fx, fy); ctx.transform(1, 0, -leanOf(l), 1, 0, 0); ctx.translate(0, -B.y1 * k * z);
    if (l.flip) ctx.scale(-1, 1);
    ctx.drawImage(l.img, -B.feetX * k * z, 0, l.img.width * k * z, l.img.height * k * z);
    ctx.restore();
    if (sel) {
      const [x, y] = toScreen(b.x, b.y);
      ctx.strokeStyle = "#4a9eff"; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]);
      ctx.strokeRect(x - 3, y - 3, b.w * z + 6, b.h * z + 6); ctx.setLineDash([]);
      drawSizeHandle(l);
    }
    if (l.job) drawBadge(l, "rendering " + Math.round((Date.now() - l.job.t0) / 1000) + "s");
    else if (stale(l)) drawBadge(l, "changed since render");
    else if (!onFloor(l.x, l.y)) drawBadge(l, "feet off the floor");
  }

  function drawBadge(l, text) {
    const b = charBox(l), [x, y] = toScreen(b.x + b.w / 2, b.y);
    ctx.font = "11px Segoe UI, sans-serif"; ctx.textAlign = "center";
    const tw = ctx.measureText(text).width + 10;
    ctx.fillStyle = l.job ? "rgba(47,111,184,.9)" : "rgba(160,110,20,.9)"; ctx.fillRect(x - tw / 2, y - 38, tw, 16);
    ctx.fillStyle = "#fff"; ctx.fillText(text, x, y - 26);
  }

  function sizeHandleAt(l) { const b = charBox(l), [x, y] = toScreen(b.x + b.w / 2, b.y); return [x, y - 3]; }
  function drawSizeHandle(l) {
    if (lockedOf(l) || l.type !== "character") return;
    const [hx, hy] = sizeHandleAt(l);
    ctx.save(); ctx.fillStyle = "#fff"; ctx.strokeStyle = "#4a9eff"; ctx.lineWidth = 1.5;
    ctx.fillRect(hx - 5, hy - 5, 10, 10); ctx.strokeRect(hx - 5, hy - 5, 10, 10); ctx.restore();
  }
  function drawFigure(l, sel) {
    if (l.img && l.imgBox) return drawRendered(l, sel);
    const b = charBox(l), col = colorOf(l.charId);
    const [x, y] = toScreen(b.x, b.y), w = b.w * S.view.z, h = b.h * S.view.z;
    const head = h * 0.13;
    ctx.save();
    { const [fx, fy] = toScreen(l.x, l.y); ctx.translate(fx, fy); ctx.transform(1, 0, -leanOf(l), 1, 0, 0); ctx.translate(-fx, -fy); }
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = "rgba(0,0,0,.35)";                                   // contact shadow
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + h, w * 0.7, Math.max(2, h * 0.02), 0, 0, 7); ctx.fill();
    ctx.fillStyle = col; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x + w / 2, y + head * 0.55, head * 0.5, 0, 7); ctx.fill(); ctx.stroke();      // head
    const bw = w * 0.85, bx = x + (w - bw) / 2;
    ctx.beginPath(); ctx.roundRect(bx, y + head * 1.12, bw, h * 0.42, w * 0.2); ctx.fill(); ctx.stroke(); // torso
    ctx.beginPath(); ctx.roundRect(bx + bw * 0.08, y + head * 1.12 + h * 0.40, bw * 0.38, h - head * 1.12 - h * 0.40, 3);
    ctx.roundRect(bx + bw * 0.54, y + head * 1.12 + h * 0.40, bw * 0.38, h - head * 1.12 - h * 0.40, 3); ctx.fill(); ctx.stroke();
    if (l.face && l.face !== "none") {                                    // facing arrow
      const dir = l.face === "right" ? 1 : -1, ax = x + w / 2, ay = y + head * 0.55;
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(ax, ay); ctx.lineTo(ax + dir * head * 1.1, ay); ctx.lineTo(ax + dir * head * 0.8, ay - head * 0.25);
      ctx.moveTo(ax + dir * head * 1.1, ay); ctx.lineTo(ax + dir * head * 0.8, ay + head * 0.25); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (sel) { ctx.strokeStyle = "#4a9eff"; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.strokeRect(x - 3, y - 3, w + 6, h + 6); ctx.setLineDash([]); }
    if (sel) drawSizeHandle(l);
    const c = charOf(l.charId);
    ctx.font = "12px Segoe UI, sans-serif"; ctx.textAlign = "center";
    const label = l.type === "pair" ? `${l.name} · ${l.pair}` : `${c ? c.name : l.charId} · ${l.height_m.toFixed(2)} m`;
    const tw = ctx.measureText(label).width + 10;
    ctx.fillStyle = "rgba(0,0,0,.65)"; ctx.fillRect(x + w / 2 - tw / 2, y - 20, tw, 16);
    ctx.fillStyle = "#fff"; ctx.fillText(label, x + w / 2, y - 8);
    ctx.restore();
    if (l.job) drawBadge(l, "rendering " + Math.round((Date.now() - l.job.t0) / 1000) + "s");
    else if (!onFloor(l.x, l.y)) drawBadge(l, "feet off the floor");
  }

  async function saveFocal() {
    await fetch(`/comic/api/location/${S.loc.id}/focal`, { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ view: S.loc.view, lighting: S.loc.lighting, points: S.scale.focal || [] }) });
    renderProps(); draw();
  }
  // ---------- walls (found in the depth map, like the floor): overlay, "stand against the wall" snapping
  const wallKey = () => (S.loc ? S.loc.id + "/" + S.loc.view : "");
  const wallList = () => (S.walls && !S.walls.busy && S.walls.key === wallKey() ? S.walls.list.filter((w) => !w.hidden && w.stand) : []);
  async function loadWalls(redo) {
    if (!S.loc) return;
    const key = wallKey();
    S.walls = { key, list: [], busy: true }; renderProps();
    if (!S.scale.has_depth) await ensureDepth(true);
    if (wallKey() !== key) return;
    status("Finding the walls (depth map)...");
    try {
      const q = new URLSearchParams({ view: S.loc.view, lighting: S.loc.lighting });
      if (redo) q.set("redo", "1");
      const r = await fetch(`/comic/api/location/${S.loc.id}/walls?${q}`).then((x) => x.json());
      if (r.error) throw new Error(r.error);
      if (wallKey() !== key) return;
      const W = S.scale.width, H = S.scale.height, px = (p) => p && p.map(([x, y]) => [x * W, y * H]);
      S.walls = { key, reason: r.reason || "", list: r.walls.map((w) => ({ ...w, poly: px(w.poly), base: px(w.base), stand: px(w.stand) })) };
      status(r.reason ? "Walls: " + r.reason : `${S.walls.list.length} wall${S.walls.list.length === 1 ? "" : "s"} found.`);
    } catch (e) { S.walls = { key, list: [], reason: e.message }; status("Walls failed: " + e.message); }
    renderProps(); draw();
  }
  function nearestOnSeg(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
    return [a[0] + t * dx, a[1] + t * dy];
  }
  function wallSnap(x, y, any) {                 // feet near a wall's stand line (14 screen px) -> on it
    let best = null, bd = any ? Infinity : 14 / S.view.z;
    for (const w of wallList()) {
      if (any && any !== w.id) continue;
      const q = nearestOnSeg([x, y], w.stand[0], w.stand[1]), d = Math.hypot(q[0] - x, q[1] - y);
      if (d < bd) { bd = d; best = { w, q }; }
    }
    return best;
  }
  async function hideWall(id, off) {
    const w = (S.walls.list || []).find((x) => x.id === id); if (!w) return;
    w.hidden = off;
    await fetch(`/comic/api/location/${S.loc.id}/walls`, { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ view: S.loc.view, hidden: S.walls.list.filter((x) => x.hidden).map((x) => x.id) }) });
    renderProps(); draw();
  }
  // ---------- objects (OneFormer labels + depth map): overlay, click to pick, people hidden behind nearer objects.
  // The map has per pixel R,G = distance (cm), B = object number, A = object; fz = the floor's distance per row.
  function objOn() {
    if (!(S.objects && !S.objects.busy && S.objects.key === wallKey())) return false;
    const k = S.mode === "page" ? S.objects.areaKey : (areaOcc() || {}).key || "";
    if ((S.objects.areaKey || "") !== k && !S.objReload) {   // the painted copy changed: its objects come and go with it
      S.objReload = true; S.objects.areaKey = k;
      setTimeout(() => loadObjects(false, false).finally(() => (S.objReload = false)), 0);
    }
    return !!S.objects.px;
  }
  async function loadObjects(redo, find) {
    if (!S.loc) return;
    if (!S.poseGroups) api("/comic/api/pose_list").then((L) => { S.poseGroups = Object.fromEntries(L.map((p) => [p.id, p.group])); }).catch(() => {});
    const key = wallKey();
    if (find) {
      S.objects = { key, list: [], busy: true }; renderProps();
      if (!S.scale.has_depth) await ensureDepth(true);
      if (wallKey() !== key) return;
      status("Finding the objects...");
    }
    try {
      const q = new URLSearchParams({ view: S.loc.view, lighting: S.loc.lighting });
      if (redo) q.set("redo", "1");
      if (!find) q.set("find", "0");
      const r = await fetch(`/comic/api/location/${S.loc.id}/objects?${q}`).then((x) => x.json());
      if (r.error) throw new Error(r.error);
      if (wallKey() !== key) return;
      const W = S.scale.width, H = S.scale.height, ao = areaOcc();
      const toPx = (x) => ({ ...x, poly: x.poly.map(([a, b]) => [a * W, b * H]) });
      const o = { key, reason: r.reason || "", list: r.objects.map(toPx), areaKey: ao ? ao.key : "",
        fz: r.floor_z, margin: r.margin_cm || 30, occ: new Map() };
      if (ao) {                                  // prompt areas: + the added things, with the painted copy's own map
        const hid = new Set(o.list.filter((x) => x.hidden).map((x) => x.id));
        o.list = o.list.concat(ao.objects.map((x) => toPx({ ...x, hidden: hid.has(x.id) })));
        o.fz = o.fz || ao.floor_z; o.margin = ao.margin || o.margin; o.reason = "";
      }
      const mapUrl = ao ? CSQueue.view(ao.map) : r.map_url;
      if (mapUrl) {
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i);
          i.onerror = () => rej(new Error("the object map did not load")); i.src = mapUrl; });
        const c = document.createElement("canvas"); c.width = W; c.height = H;
        const g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, W, H);
        o.px = g.getImageData(0, 0, W, H).data;
      }
      if (wallKey() !== key) return;
      S.objects = o;
      if (find) status(r.reason ? "Objects: " + r.reason : `${o.list.length} object${o.list.length === 1 ? "" : "s"} found.`);
    } catch (e) { S.objects = { key, list: [], reason: e.message, areaKey: (areaOcc() || {}).key || "" }; if (find) status("Objects failed: " + e.message); }
    renderProps(); draw();
  }
  function objLimit(y) {                       // distance (cm) an object must be nearer than to cover feet at row y
    const o = S.objects, z = o.fz[Math.max(0, Math.min(o.fz.length - 1, Math.round(y)))];
    return z == null ? null : z - o.margin;
  }
  function objAt(x, y) {
    if (!objOn()) return null;
    const W = S.scale.width, i = (Math.round(y) * W + Math.round(x)) * 4, P = S.objects.px;
    if (x < 0 || y < 0 || x >= W || y >= S.scale.height || !P[i + 3]) return null;
    return S.objects.list.find((o) => o.n === P[i + 2]) || null;
  }
  function occluder(zl, skip) {                // the plate's pixels of the switched-on objects nearer than zl (10 cm steps)
    const o = S.objects, b = Math.floor(zl / 10) * 10, hs = new Set(o.list.filter((x) => x.hidden).map((x) => x.n));
    if (skip) hs.add(skip);                    // a sitter's own seat never covers them
    const pl = plateImg(), key = `${b}|${[...hs].join(",")}|${pl.src}`;
    let c = o.occ.get(key);
    if (c) return c;
    const W = S.scale.width, H = S.scale.height;
    if (o.plateSrc !== pl.src) {
      const t = document.createElement("canvas"); t.width = W; t.height = H;
      const g = t.getContext("2d", { willReadFrequently: true }); g.drawImage(pl, 0, 0, W, H);
      o.platePx = g.getImageData(0, 0, W, H).data; o.plateSrc = pl.src;
    }
    c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d"), id = g.createImageData(W, H), d = id.data, m = o.px, p = o.platePx;
    for (let i = 0; i < d.length; i += 4) {
      if (m[i + 3] && m[i] * 256 + m[i + 1] < b && !hs.has(m[i + 2])) { d[i] = p[i]; d[i + 1] = p[i + 1]; d[i + 2] = p[i + 2]; d[i + 3] = 255; }
    }
    g.putImageData(id, 0, 0);
    if (o.occ.size > 40) o.occ.clear();
    o.occ.set(key, c);
    return c;
  }
  function drawOccluders(l, rects) {           // after a figure: the objects in front of it, drawn again over it
    if (l.occlude === false || !objOn() || !S.plate) return;
    const [ox, oy] = toScreen(0, 0), z = S.view.z;
    for (const r of rects) {
      const zl = objLimit(r.feet);
      if (zl == null) continue;
      const [x, y] = toScreen(r.x, r.y);
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, r.w * z, r.h * z); ctx.clip();
      ctx.drawImage(occluder(zl, (seatOf(l) || { obj: {} }).obj.n), ox, oy, S.scale.width * z, S.scale.height * z); ctx.restore();
    }
  }
  function figRects(l) {
    if (l.type === "crowd") return l.img && l.figures ? l.figures.map((f) => ({ x: f.x - f.w * 0.6, y: f.y - f.body_px * 1.1,
      w: f.w * 1.2, h: f.body_px * 1.1 + 4, feet: f.y })) : [];
    const b = charBox(l), pad = b.w * 0.25 + Math.abs(leanOf(l)) * b.h;
    return [{ x: b.x - pad, y: b.y, w: b.w + 2 * pad, h: b.h + 4, feet: l.y }];
  }
  async function hideObject(id, off) {
    const o = (S.objects.list || []).find((x) => x.id === id); if (!o) return;
    o.hidden = off;
    await fetch(`/comic/api/location/${S.loc.id}/objects`, { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ view: S.loc.view, hidden: S.objects.list.filter((x) => x.hidden).map((x) => x.id) }) });
    renderProps(); draw();
  }
  // ---------- sit / stand spots (from the objects): seats get sit spots (feet on the floor at the seat's front edge;
  // dragging a character there snaps it and switches to a sitting pose); feet inside furniture are flagged.
  const SEAT_RE = /chair|sofa|couch|bench|stool|seat|ottoman|\bbed\b/i;
  const SIT_W_M = 0.6;                          // one sitter per 60 cm of sofa / bench / bed
  const isSitPose = (id) => /sit|kneel|squat|seiza/i.test(id || "") || ((S.poseGroups || {})[(id || "").replace(/_right$/, "")] === "sitting");
  function seatSpots() {
    if (!objOn()) return [];
    const o = S.objects;
    if (o.seats) return o.seats;
    const W = S.scale.width, H = S.scale.height, out = [];
    for (const ob of o.list) {
      if (!SEAT_RE.test(ob.label)) continue;
      const y = ob.box[3] * H, x0 = ob.box[0] * W, x1 = ob.box[2] * W;
      if (S.scale.horizon_y !== null && y <= S.scale.horizon_y + 10) continue;
      const ppm = bodyPx(y) / refH(), wide = /sofa|couch|bench|bed/i.test(ob.label);
      const n = wide ? Math.max(1, Math.min(4, Math.floor((x1 - x0) / ppm / SIT_W_M))) : 1;
      for (let k = 0; k < n; k++) out.push({ obj: ob, k, x: x0 + (x1 - x0) * (k + 0.5) / n, y: y - 2, r: Math.max(14, ppm * 0.35) });
    }
    return (o.seats = out);
  }
  const seatOf = (l) => (l.seat && objOn() ? seatSpots().find((s) => `${s.obj.id}:${s.k}` === l.seat) || null : null);
  function seatSnap(x, y) {
    let best = null, bd = 1e9;
    for (const sp of seatSpots()) {
      if (sp.obj.hidden) continue;
      const d = Math.hypot(sp.x - x, sp.y - y);
      if (d < sp.r && d < bd) { bd = d; best = sp; }
    }
    return best;
  }
  function blockedBy(x, y, l) {                // the object whose floor footprint holds (x, y): feet inside furniture
    if (!objOn()) return null;
    const W = S.scale.width, H = S.scale.height, P = S.objects.px, own = seatOf(l);
    for (const dy of [2, 6]) {
      const yy = Math.round(y - dy), xx = Math.round(x);
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const i = (yy * W + xx) * 4;
      if (!P[i + 3]) continue;
      const ob = S.objects.list.find((q) => q.n === P[i + 2]);
      if (!ob || ob.hidden || (own && own.obj === ob)) continue;
      const fz = S.objects.fz[yy], z = P[i] * 256 + P[i + 1];
      if (fz != null && Math.abs(z - fz) < S.objects.margin) return ob;
    }
    return null;
  }
  function freeSpot(l) {                       // nearest floor point (rings of 6 px) where the feet are not in furniture
    for (let r = 6; r < 400; r += 6)
      for (let a = 0; a < 24; a++) {
        const x = l.x + r * Math.cos(a * Math.PI / 12), y = l.y + r * Math.sin(a * Math.PI / 12);
        if (S.scale.horizon_y !== null && y <= S.scale.horizon_y + 10) continue;
        if (x >= 0 && y >= 0 && x < S.scale.width && y <= S.scale.height && onFloor(x, y) && !blockedBy(x, y, l)) return [x, y];
      }
    return null;
  }
  function seatChanged(l, before) {             // after a drag: sit down on a new seat / stand up again
    const sp = seatOf(l);
    if (sp && l.seat !== before) {
      if (!isSitPose(l.pose)) { l.poseStand = l.pose; l.pose = "sitting"; }
      status(`${l.name} sits on the ${sp.obj.label}${l.poseStand ? " (pose: sitting)" : ""}. Render to use it; Alt-drag places freely.`);
    } else if (!l.seat && before) {
      if (l.poseStand && isSitPose(l.pose)) { l.pose = l.poseStand; status(`${l.name} stands again (pose: ${l.pose}).`); }
      delete l.poseStand;
    }
  }
  async function ensureDepth(force) {          // depth map of this view -> floor detection also finds floor around furniture
    if (!S.loc || (!force && (S.scale.has_depth || !S.scale.floor_auto))) return false;
    const key = S.loc.id + "/" + S.loc.view;
    S.depthTried = S.depthTried || {};
    if (!force && S.depthTried[key]) return false;
    S.depthTried[key] = true;
    try {
      status("Finding the floor (depth map)...");
      const im = await runRecipe("location_depth", { location: S.loc.id, view: S.loc.view, lighting: S.loc.lighting }, (m) => status("Depth: " + m));
      const u = new URL(im.url, location.origin);
      const r = await fetch(`/comic/api/location/${S.loc.id}/depth`, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ view: S.loc.view, subfolder: u.searchParams.get("subfolder").replace(/\\/g, "/"), filename: u.searchParams.get("filename") }) }).then((x) => x.json());
      if (r.error) throw new Error(r.error);
      const q = new URLSearchParams({ view: S.loc.view, lighting: S.loc.lighting });
      const sc = await api(`/comic/api/location/${S.loc.id}?${q}`);
      if (S.loc.id + "/" + S.loc.view !== key) return true;            // switched location meanwhile
      S.scale.floor = sc.floor; S.scale.floor_auto = sc.floor_auto; S.scale.has_depth = sc.has_depth;
      S.layers.filter((l) => l.type === "crowd").forEach((l) => { l._pkey = null; crowdPreview(l); });
      status("Floor detected with the depth map (also between and under furniture).");
      renderProps(); draw();
      return true;
    } catch (err) { status("Depth map failed: " + err.message + " (the color-based floor is kept)"); return false; }
  }
  async function saveFloor(auto) {
    const pts = auto ? null : (S.floorEdit ? S.floorEdit.pts : S.scale.floor);
    S.floorEdit = null;
    const r = await fetch(`/comic/api/location/${S.loc.id}/floor`, { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ view: S.loc.view, lighting: S.loc.lighting, points: pts }) });
    if (!r.ok) { status("Saving the floor failed"); return; }
    const q = new URLSearchParams({ view: S.loc.view, lighting: S.loc.lighting });
    const sc = await api(`/comic/api/location/${S.loc.id}?${q}`);
    S.scale.floor = sc.floor; S.scale.floor_auto = sc.floor_auto; S.scale.has_depth = sc.has_depth;
    S.layers.filter((l) => l.type === "crowd").forEach((l) => { l._pkey = null; crowdPreview(l); });   // re-plan crowds
    status(auto ? `Floor re-detected from the plate${sc.has_depth ? " and its depth map" : ""}.` : "Floor saved for this view.");
    renderProps(); draw();
    if (auto && !sc.has_depth) ensureDepth(true);
  }
  function startFloorPaint() {                // mask at half the plate size, starting from the current floor outline
    const c = document.createElement("canvas"), k = 0.5;
    c.width = Math.round(S.scale.width * k); c.height = Math.round(S.scale.height * k);
    const g = c.getContext("2d"), F = S.scale.floor;
    if (F && F.length >= 3) { g.fillStyle = "#fff"; g.beginPath(); F.forEach(([x, y], i) => (i ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k))); g.closePath(); g.fill(); }
    S.floorPaint = { c, k, erase: false, tint: null };
    $("showFloor").checked = true;
  }
  function paintFloor(px, py, last, erase) {
    const P = S.floorPaint, g = P.c.getContext("2d"), r = (S.brush / 2) / S.view.z * P.k;
    g.globalCompositeOperation = erase ? "destination-out" : "source-over";
    g.strokeStyle = g.fillStyle = "#fff"; g.lineCap = "round"; g.lineWidth = r * 2;
    if (last) { g.beginPath(); g.moveTo(last[0] * P.k, last[1] * P.k); g.lineTo(px * P.k, py * P.k); g.stroke(); }
    g.beginPath(); g.arc(px * P.k, py * P.k, r, 0, 7); g.fill();
    P.tint = null;
  }
  async function saveFloorPaint() {
    const P = S.floorPaint; if (!P) return;
    const out = document.createElement("canvas"); out.width = P.c.width; out.height = P.c.height;
    const g = out.getContext("2d"); g.fillStyle = "#000"; g.fillRect(0, 0, out.width, out.height); g.drawImage(P.c, 0, 0);
    const r = await fetch(`/comic/api/location/${S.loc.id}/floor_mask`, { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ view: S.loc.view, lighting: S.loc.lighting, png: out.toDataURL("image/png") }) }).then((x) => x.json());
    if (r.error) { status("Floor: " + r.error); return; }
    S.floorPaint = null;
    const q = new URLSearchParams({ view: S.loc.view, lighting: S.loc.lighting });
    const sc = await api(`/comic/api/location/${S.loc.id}?${q}`);
    S.scale.floor = sc.floor; S.scale.floor_auto = sc.floor_auto;
    S.layers.filter((l) => l.type === "crowd").forEach((l) => { l._pkey = null; crowdPreview(l); });
    renderProps(); draw();
    status(`Floor saved (${r.points} points)${r.dropped ? `; ${r.dropped} separate piece(s) left out: the floor is one area` : ""}.`);
  }
  function floorHandle(sx, sy) {
    const P = S.floorEdit.pts;
    return P.findIndex(([x, y]) => { const [a, b] = toScreen(x, y); return Math.abs(a - sx) < 7 && Math.abs(b - sy) < 7; });
  }

  function draw() { if (!S.project) return; drawMain(); drawMinimap(); }

  // ---------- minimap: the whole plate/page with the visible area; click or drag to move there ----------
  let mmOn = LS.get("minimap", "1") === "1";
  const mmc = $("mmCanvas"), mg = mmc.getContext("2d");
  function toggleMinimap(on) {
    mmOn = on == null ? !mmOn : on; LS.set("minimap", mmOn ? "1" : "0");
    $("minimap").classList.toggle("hidden", !mmOn); $("mMinimap").classList.toggle("cur", mmOn); draw();
  }
  function drawMinimap() {
    if (!mmOn) return;
    const [FW, FH] = contentSize(); if (!FW) return;
    const k = Math.min(200 / FW, 150 / FH), w = Math.max(1, Math.round(FW * k)), h = Math.max(1, Math.round(FH * k)), d = window.devicePixelRatio || 1;
    if (mmc.width !== Math.round(w * d) || mmc.height !== Math.round(h * d)) {
      mmc.width = Math.round(w * d); mmc.height = Math.round(h * d); mmc.style.width = w + "px"; mmc.style.height = h + "px";
      $("minimap").style.width = Math.max(w + 10, 190) + "px";
    }
    mg.setTransform(d, 0, 0, d, 0, 0); mg.clearRect(0, 0, w, h);
    if (S.mode === "page" && window.CSPages) window.CSPages.drawThumb(mg, k);
    else {
      mg.fillStyle = "#333"; mg.fillRect(0, 0, w, h);
      if (S.plate) mg.drawImage(plateImg(), 0, 0, w, h);
      for (const l of orderedLayers()) {
        if (!shown(l) || l.type === "plate" || l.type === "blank") continue;
        if (l.type === "panel") { if (l.img) { const pr = panelRect(l); mg.drawImage(l.img, pr.x * k, pr.y * k, pr.w * k, pr.h * k); } continue; }
        if (l.type === "crowd") {
          if (l.img) { mg.drawImage(l.img, 0, 0, w, h); continue; }
          const [x0, y0, x1, y1] = l.region; mg.fillStyle = "rgba(170,180,195,.45)"; mg.fillRect(x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k); continue;
        }
        const b = charBox(l);
        if (l.img && l.imgBox) {                     // the rendered figure, placed like drawRendered does
          const B = l.imgBox, s = (b.h / B.h) * k;
          mg.save(); mg.translate(l.x * k, l.y * k - B.y1 * s); if (l.flip) mg.scale(-1, 1);
          mg.drawImage(l.img, -B.feetX * s, 0, l.img.width * s, l.img.height * s); mg.restore();
        } else {
          mg.globalAlpha = 0.85; mg.fillStyle = colorOf(l.charId || (l.a && l.a.charId) || "pair");
          mg.fillRect(b.x * k, b.y * k, Math.max(1.5, b.w * k), Math.max(2, b.h * k)); mg.globalAlpha = 1;
        }
      }
    }
    const r = cv.getBoundingClientRect(), [ax, ay] = toPlate(0, 0), [bx, by] = toPlate(r.width, r.height);
    mg.fillStyle = "rgba(74,158,255,.10)"; mg.fillRect(ax * k, ay * k, (bx - ax) * k, (by - ay) * k);
    mg.strokeStyle = "#4a9eff"; mg.lineWidth = 1.5; mg.strokeRect(ax * k, ay * k, (bx - ax) * k, (by - ay) * k);
    S.mmK = k;
  }
  function mmGo(e) {
    const r = mmc.getBoundingClientRect(), k = S.mmK || 1, c = cv.getBoundingClientRect();
    S.view.x = c.width / 2 - ((e.clientX - r.left) / k) * S.view.z;
    S.view.y = c.height / 2 - ((e.clientY - r.top) / k) * S.view.z; draw();
  }
  mmc.addEventListener("mousedown", (e) => {
    e.preventDefault(); mmGo(e);
    const up = () => { window.removeEventListener("mousemove", mmGo); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", mmGo); window.addEventListener("mouseup", up);
  });

  function drawMain() {
    if (S.mode === "page" && window.CSPages) return window.CSPages.draw(ctx, cv);
    const r = cv.getBoundingClientRect();
    ctx.clearRect(0, 0, r.width, r.height);
    if (!S.scale) return;
    const [ox, oy] = toScreen(0, 0), W = S.scale.width * S.view.z, H = S.scale.height * S.view.z;
    ctx.fillStyle = "#000"; ctx.fillRect(ox, oy, W, H);
    for (const l of orderedLayers()) {
      if (!shown(l)) continue;
      if (l.type === "plate" && S.plate) ctx.drawImage(plateImg(), ox, oy, W, H);
      const on = l.id === S.sel || S.multi.has(l.id) || (l.group && (l.group === S.sel || S.multi.has(l.group)));   // selected groups highlight their members
      if (l.type === "character" || l.type === "pair") { drawFigure(l, on); drawOccluders(l, figRects(l)); }
      if (l.type === "crowd") { drawCrowd(l, on, ox, oy, W, H); if (!(S.drag && S.drag.layer === l)) drawOccluders(l, figRects(l)); }
      if (l.type === "panel" && l.img) {
        const pr = panelRect(l), [px0, py0] = toScreen(pr.x, pr.y), pw = pr.w * S.view.z, ph = pr.h * S.view.z;
        ctx.drawImage(l.img, px0, py0, pw, ph);
        if (l.mask && l.maskUsed) { ctx.save(); ctx.globalAlpha = 0.45; ctx.drawImage(maskTint(l), px0, py0, pw, ph); ctx.restore(); }
      }
    }
    drawAreas();
    ctx.strokeStyle = "#555"; ctx.lineWidth = 1; ctx.strokeRect(ox, oy, W, H);
    const FP = S.scale.floor;
    if (S.floorPaint) {                        // paint mode: the mask, tinted green
      const P = S.floorPaint;
      if (!P.tint) { P.tint = document.createElement("canvas"); P.tint.width = P.c.width; P.tint.height = P.c.height;
        const t = P.tint.getContext("2d"); t.drawImage(P.c, 0, 0); t.globalCompositeOperation = "source-in"; t.fillStyle = "rgba(60,220,110,.42)"; t.fillRect(0, 0, P.tint.width, P.tint.height); }
      const [x0, y0] = toScreen(0, 0); ctx.drawImage(P.tint, x0, y0, S.scale.width * S.view.z, S.scale.height * S.view.z);
      if (S.mouse) { const [sx, sy] = toScreen(S.mouse[0], S.mouse[1]); ctx.save(); ctx.strokeStyle = P.erase ? "#ff7070" : "#7dffa8";
        ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(sx, sy, S.brush / 2, 0, 7); ctx.stroke(); ctx.restore(); }
    } else if (FP && FP.length >= 3 && ($("showFloor").checked || S.tool === "crowd" || S.floorEdit)) {
      ctx.save(); ctx.beginPath();
      FP.forEach(([x, y], i) => { const [sx, sy] = toScreen(x, y); i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
      ctx.closePath(); ctx.fillStyle = "rgba(80,200,120,.16)"; ctx.fill();
      ctx.strokeStyle = "rgba(80,220,120,.9)"; ctx.lineWidth = 1.5; ctx.setLineDash(S.floorEdit ? [] : [6, 4]); ctx.stroke();
      if (S.floorEdit) for (const [x, y] of FP) {
        const [sx, sy] = toScreen(x, y); ctx.fillStyle = "#fff"; ctx.strokeStyle = "#1a7a3a";
        ctx.beginPath(); ctx.rect(sx - 4, sy - 4, 8, 8); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
    if ($("showWalls").checked && S.walls && S.walls.key === wallKey()) {
      ctx.save();
      S.walls.list.forEach((w, i) => {
        const col = w.hidden ? "150,150,150" : ["255,140,60", "90,170,255", "200,120,255", "255,210,70"][i % 4];
        ctx.beginPath(); w.poly.forEach(([x, y], k) => { const [sx, sy] = toScreen(x, y); k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }); ctx.closePath();
        ctx.fillStyle = `rgba(${col},${w.hidden ? 0.05 : 0.16})`; ctx.fill();
        ctx.strokeStyle = `rgba(${col},.85)`; ctx.lineWidth = 1.5; ctx.setLineDash(w.hidden ? [3, 4] : []); ctx.stroke();
        if (!w.hidden && w.stand) {
          const a = toScreen(...w.stand[0]), b = toScreen(...w.stand[1]);
          ctx.setLineDash([7, 5]); ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        }
        const c = w.poly.reduce((s, p) => [s[0] + p[0] / w.poly.length, s[1] + p[1] / w.poly.length], [0, 0]), [lx, ly] = toScreen(c[0], c[1]);
        ctx.setLineDash([]); ctx.font = "12px Segoe UI"; ctx.textAlign = "center"; ctx.fillStyle = `rgba(${col},1)`;
        ctx.fillText(`${w.side} wall${w.hidden ? " (off)" : ""}`, lx, ly);
      });
      ctx.restore();
    }
    if ($("showObjects").checked && objOn()) {
      ctx.save(); ctx.font = "11px Segoe UI"; ctx.textAlign = "center";
      for (const o of S.objects.list) {
        const pick = o.id === S.objPick, col = o.hidden ? "150,150,150" : pick ? "255,230,80" : "80,230,230";
        ctx.beginPath(); o.poly.forEach(([x, y], k) => { const [sx, sy] = toScreen(x, y); k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }); ctx.closePath();
        ctx.fillStyle = `rgba(${col},${pick ? 0.25 : 0.08})`; ctx.fill();
        ctx.strokeStyle = `rgba(${col},.9)`; ctx.lineWidth = pick ? 2.5 : 1.2; ctx.setLineDash(o.hidden ? [3, 4] : []); ctx.stroke();
        const W0 = S.scale.width, H0 = S.scale.height, [lx, ly] = toScreen((o.box[0] + o.box[2]) / 2 * W0, (o.box[1] + o.box[3]) / 2 * H0);
        ctx.setLineDash([]); ctx.fillStyle = "rgba(0,0,0,.55)";
        const t = o.label + (o.hidden ? " (off)" : ""), tw = ctx.measureText(t).width + 8;
        ctx.fillRect(lx - tw / 2, ly - 8, tw, 15); ctx.fillStyle = `rgb(${col})`; ctx.fillText(t, lx, ly + 3);
      }
      for (const sp of seatSpots()) {                     // sit spots: drag a character onto one
        if (sp.obj.hidden) continue;
        const [sx, sy] = toScreen(sp.x, sp.y), taken = S.layers.some((l) => l.seat === `${sp.obj.id}:${sp.k}`);
        ctx.beginPath(); ctx.ellipse(sx, sy, Math.max(5, sp.r * S.view.z * 0.6), Math.max(3, sp.r * S.view.z * 0.22), 0, 0, 7);
        ctx.fillStyle = taken ? "rgba(255,170,60,.45)" : "rgba(120,255,160,.35)"; ctx.fill();
        ctx.strokeStyle = taken ? "rgba(255,170,60,.95)" : "rgba(120,255,160,.95)"; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(sx - 11, sy + 5, 22, 13);
        ctx.fillStyle = "#cfffdc"; ctx.font = "10px Segoe UI"; ctx.fillText("sit", sx, sy + 15);
      }
      ctx.restore();
    }
    if ($("showHorizon").checked && S.scale.horizon_y !== null) {
      const [, hy] = toScreen(0, S.scale.horizon_y);
      ctx.strokeStyle = "rgba(255,200,0,.7)"; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.moveTo(ox, hy); ctx.lineTo(ox + W, hy); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = "rgba(255,200,0,.9)"; ctx.font = "11px Segoe UI"; ctx.textAlign = "left"; ctx.fillText((S.hzEdit ? "horizon: drag me" : "horizon") + (S.scale.horizon_y < 0 ? " (above the picture)" : S.scale.horizon_y > S.scale.height ? " (below the picture)" : ""), ox + 6, hy - 4);
      if (S.hzEdit) { ctx.fillStyle = "rgba(255,200,0,.95)"; for (const fx of [0.25, 0.5, 0.75]) { ctx.beginPath(); ctx.arc(ox + W * fx, hy, 5, 0, 7); ctx.fill(); } }
    }
    const fr = (curPanel() || {}).crop;
    if (fr && S.mode !== "page") {                           // the panel's framing: dim what falls outside
      const [fx0, fy0] = toScreen(fr.x, fr.y), fw = fr.w * S.view.z, fh = fr.h * S.view.z;
      ctx.save(); ctx.fillStyle = "rgba(10,10,14,.55)";
      ctx.fillRect(ox, oy, W, fy0 - oy); ctx.fillRect(ox, fy0 + fh, W, oy + H - fy0 - fh);
      ctx.fillRect(ox, fy0, fx0 - ox, fh); ctx.fillRect(fx0 + fw, fy0, ox + W - fx0 - fw, fh);
      ctx.strokeStyle = S.cropEdit ? "#7b68ee" : "rgba(255,255,255,.85)"; ctx.lineWidth = S.cropEdit ? 2 : 1.2; ctx.strokeRect(fx0, fy0, fw, fh);
      ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.font = "11px Segoe UI"; ctx.textAlign = "left";
      ctx.fillText(`${(SHOTS.find(([id]) => id === fr.shot) || [, fr.shot])[1]} · ${fr.aspect === "plate" ? "plate aspect" : fr.aspect}${S.cropEdit ? " · drag to move" : ""}`, fx0 + 6, fy0 + 15);
      ctx.restore();
    }
    if ($("showSpots").checked) {
      ctx.font = "11px Segoe UI"; ctx.textAlign = "center";
      for (const [name, p] of Object.entries(S.scale.spots)) {
        const [sx, sy] = toScreen(p.x, p.y);
        ctx.fillStyle = "rgba(74,158,255,.9)"; ctx.beginPath(); ctx.arc(sx, sy, 4, 0, 7); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fillText(name, sx, sy + 15);
      }
    }
    if (S.drag && S.drag.crowdNew) {
      const d = S.drag.crowdNew, [ax, ay] = toScreen(d.x0, d.y0), [bx, by] = toScreen(d.x1, d.y1);
      ctx.strokeStyle = "#ffb347"; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
      ctx.strokeRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)); ctx.setLineDash([]);
    }
    if ($("showSpots").checked) for (const [fx, fy] of S.scale.focal || []) {      // focal points: target marks
      const [sx, sy] = toScreen(fx, fy);
      ctx.save(); ctx.strokeStyle = "rgba(255,120,200,.95)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, sy, 9, 0, 7); ctx.moveTo(sx - 14, sy); ctx.lineTo(sx + 14, sy); ctx.moveTo(sx, sy - 14); ctx.lineTo(sx, sy + 14); ctx.stroke();
      ctx.restore();
    }
    if (S.tool === "brush" && S.mouse) {
      const [sx, sy] = toScreen(S.mouse[0], S.mouse[1]);
      ctx.strokeStyle = S.erase ? "#ffcc33" : "#ff4d4d"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, sy, S.brush / 2, 0, 7); ctx.stroke();
    }
    if ($("showRuler").checked && S.mouse && !S.drag && S.tool !== "brush") {
      const [px, py] = S.mouse;
      if (px >= 0 && py >= 0 && px <= S.scale.width && py <= S.scale.height && bodyPx(py) > 2) {
        const h = bodyPx(py), [sx, sy] = toScreen(px, py), hs = h * S.view.z, tick = 6;
        ctx.strokeStyle = "rgba(255,90,90,.95)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - hs);
        for (let m = 0; m <= Math.floor(refH() * 2); m++) {            // half-meter ticks
          const ty = sy - hs * (m * 0.5 / refH()); ctx.moveTo(sx - tick, ty); ctx.lineTo(sx + tick, ty);
        }
        ctx.moveTo(sx - tick * 1.6, sy - hs); ctx.lineTo(sx + tick * 1.6, sy - hs); ctx.stroke();
        ctx.fillStyle = "#fff"; ctx.font = "11px Segoe UI"; ctx.textAlign = "left";
        ctx.fillText(`${refH().toFixed(2)} m = ${Math.round(h)} px`, sx + 10, sy - hs + 4);
      }
    }
  }

  // ---------- pairs (two characters drawn together) ----------
  const partners = (l) => S.layers.filter((x) => x.type === "character" && x.id !== l.id && shown(x) && x.charId !== l.charId);
  function pairUi(l) {
    const ps = partners(l);
    if (!ps.length || !S.pairTypes.length) return "";
    return `<h3 style="margin-top:12px">Pair (drawn together)</h3>
      <div class="row"><span>With</span><select id="prWith">${ps.map((x) => `<option value="${x.id}">${x.name}</option>`).join("")}</select></div>
      <div class="row"><span>Pose</span><select id="prType">${S.pairTypes.map((t) =>
        `<option value="${t.id}">${t.id.replace(/_/g, " ")}${t.touch ? " (touch)" : ""}</option>`).join("")}</select></div>
      <div class="btns"><button id="prMake">Make pair</button></div>
      <p class="note">Both become one layer, rendered together with each one's own LoRA and real height. The person on the
        right does the action in touch poses (use Swap sides on the pair if needed).</p>`;
  }
  function wirePairUi(l) {
    if (!$("prMake")) return;
    $("prMake").onclick = () => {
      const other = S.layers.find((x) => x.id === +$("prWith").value);
      makePair(l, other, $("prType").value);
    };
  }
  const personOf = (x) => ({ layerId: x.id, charId: x.charId, name: x.name, outfit: x.outfit, colors: x.colors || "", height_m: x.height_m,
    ...(composedOn(x) && composedParts(x).length ? { composed: composedParts(x) } : {}) });
  function makePair(l1, l2, type) {
    const [A, B] = l1.x <= l2.x ? [l1, l2] : [l2, l1];
    const pr = { id: uid++, type: "pair", name: `${A.name} + ${B.name}`, pair: type, a: personOf(A), b: personOf(B),
      charId: A.charId, x: (A.x + B.x) / 2, y: Math.max(A.y, B.y), height_m: Math.max(A.height_m, B.height_m),
      seed: Math.floor(Math.random() * 1e9), autoScale: true, visible: true, locked: false, flip: false };
    A.visible = false; B.visible = false; A.pairedIn = B.pairedIn = pr.id;
    S.layers.push(pr); S.sel = pr.id;
    renderLayers(); renderProps(); draw(); save();
  }
  function unpair(pr) {
    const off = charBox(pr).w * 0.28;
    for (const [p, dx] of [[pr.a, -off], [pr.b, off]]) {
      const x = S.layers.find((y) => y.id === p.layerId);
      if (x) { x.visible = true; x.pairedIn = null; x.x = pr.x + dx; x.y = pr.y; }
    }
    S.layers = S.layers.filter((y) => y.id !== pr.id); S.sel = null;
    renderLayers(); renderProps(); draw(); save();
  }
  function renderPairProps(l) {
    $("props").innerHTML = `
      <div class="row"><span>Pair</span><b>${l.a.name} (left) + ${l.b.name} (right)</b></div>
      <div class="row"><span>Pose</span><select id="prType">${S.pairTypes.map((t) =>
        `<option value="${t.id}" ${t.id === l.pair ? "selected" : ""}>${t.id.replace(/_/g, " ")}${t.touch ? " (touch)" : ""}</option>`).join("")}</select></div>
      <div class="row"><span>Outfits</span><span class="kv">${l.a.outfit}${l.a.colors ? " (" + l.a.colors + ")" : ""}<br>
        ${l.b.outfit}${l.b.colors ? " (" + l.b.colors + ")" : ""}</span></div>
      ${objOn() ? `<div class="row"><span>Behind objects</span><label class="chk"><input type="checkbox" id="pOcc" ${l.occlude === false ? "" : "checked"}>
        hidden by nearer objects</label></div>` : ""}
      <div class="row"><span>Feet x, y</span><span><input class="num" inputmode="decimal" id="pX" value="${Math.round(l.x)}">
        <input class="num" inputmode="decimal" id="pY" value="${Math.round(l.y)}"></span></div>
      ${versionUi(l, (h) => `seed ${h.spec.seed}, ${h.spec.pair}`)}
      <div class="row"><span>Seed</span><span><input class="num" inputmode="decimal" id="pSeed" value="${l.seed}">
        <button id="pDice" title="New seed">&#x1F3B2;</button></span></div>
      <div class="btns"><button id="prSwap">Swap sides</button><button id="prUn">Unpair</button></div>
      <div class="kv" id="pJob">${jobText(l)}</div>
      <p class="note">Outfits come from the two characters at pairing time: unpair, change, and pair again to update them.
        A pair takes ~3 min to render.</p>`;
    const upd = (f) => (e) => { f(e.target); renderProps(); renderLayers(); draw(); save(); };
    $("prType").onchange = upd((t) => (l.pair = t.value));
    if ($("pOcc")) $("pOcc").onchange = upd((t) => (l.occlude = t.checked));
    if ($("pSeat") && l.type === "character") $("pSeat").onchange = (e) => {
      const before = l.seat, sp = seatSpots().find((q) => `${q.obj.id}:${q.k}` === e.target.value);
      if (sp) { l.x = sp.x; l.y = sp.y; l.wall = null; l.seat = e.target.value; } else l.seat = null;
      seatChanged(l, before); renderProps(); renderLayers(); draw(); save();
    };
    if ($("pFree")) $("pFree").onclick = () => {
      const f = freeSpot(l); if (!f) return status("No free floor found nearby.");
      l.x = f[0]; l.y = f[1]; renderProps(); draw(); save();
    };
    $("pX").onchange = upd((t) => (l.x = +t.value));
    $("pY").onchange = upd((t) => (l.y = +t.value));
    $("pSeed").onchange = upd((t) => (l.seed = +t.value || 1));
    $("pDice").onclick = upd(() => (l.seed = Math.floor(Math.random() * 1e9)));
    $("prSwap").onclick = upd(() => { [l.a, l.b] = [l.b, l.a]; l.name = `${l.a.name} + ${l.b.name}`; l.charId = l.a.charId; });
    $("prUn").onclick = () => unpair(l);
    wireVersionUi(l, async (h) => {
      await loadLayerImage(l, h.imgUrl).catch((err) => (l.err = err.message));
      l.renderedSpec = h.spec; Object.assign(l, { pair: h.spec.pair, a: h.spec.a, b: h.spec.b, seed: h.spec.seed });
      renderProps(); renderLayers(); draw(); save();
    });
  }

  // ---------- crowd (generic background people in a floor area) ----------
  const crowdBody = (l) => ({ location: S.loc.id, view: S.loc.view, lighting: S.loc.lighting, region: l.region.map((v) => Math.round(v)), count: l.count,
    style: l.style, facing: l.facing, groups: l.groups, seed: l.seed,
    ...(l.single ? { figures: [{ x: l.figures[0].x, y: l.figures[0].y, height_m: l.figures[0].height_m || 1.7, pose: l.pose, group: 0 }],
      looks: [{ text: lookText(l.look) }] } : {}) });
  async function crowdPreview(l) {
    if (l.single) return;                      // one person of a split crowd: no layout to plan
    const key = JSON.stringify(crowdBody(l));
    if (l._pkey === key) return; l._pkey = key;
    try {
      const lay = await postJson("/comic/api/recipe/crowd_layout", crowdBody(l));
      if (l._pkey !== key) return;
      l.preview = lay; l.note = lay.note || "";
    } catch (err) { l.note = "preview failed: " + err.message; }
    if (S.sel === l.id) renderProps();
    draw();
  }
  function newCrowd(x0, y0, x1, y1) {
    const hz = S.scale.horizon_y !== null ? S.scale.horizon_y + 10 : 0;
    const r = [Math.min(x0, x1), Math.max(hz, Math.min(y0, y1)), Math.max(x0, x1), Math.min(S.scale.height, Math.max(y0, y1))];
    if (r[2] - r[0] < 20 || r[3] - r[1] < 6) { hint("Drag a wider area on the floor for the crowd."); return; }
    const st = (S.crowdOpts.styles[0] || {}).id || "street_casual";
    const l = { id: uid++, type: "crowd", name: `Crowd (${st.replace(/_/g, " ")})`, region: r, count: 6, style: st, facing: "mixed",
      groups: 4, seed: Math.floor(Math.random() * 1e9), visible: true, locked: false };
    S.layers.push(l); S.sel = l.id; crowdPreview(l);
    renderLayers(); renderProps(); draw(); save();
  }
  function drawCrowd(l, sel, ox, oy, W, H) {
    const z = S.view.z;
    if (l.single) {
      const f = l.figures[0], b = l.baked || { x: f.x, y: f.y, bp: f.body_px }, k = f.body_px / b.bp;
      if (l.img) ctx.drawImage(l.img, ox + (f.x - b.x * k) * z, oy + (f.y - b.y * k) * z, W * k, H * k);
      if (sel) { const r = personRect(l), [ax, ay] = toScreen(r[0], r[1]);
        ctx.strokeStyle = "#4a9eff"; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.strokeRect(ax, ay, (r[2] - r[0]) * z, (r[3] - r[1]) * z); ctx.setLineDash([]); }
      return;
    }
    if (l.img && !(sel && S.drag && S.drag.layer === l)) ctx.drawImage(l.img, ox, oy, W, H);
    else if (l.preview) {                                  // placeholder: grey figures at the planned spots
      ctx.save(); ctx.globalAlpha = 0.7; ctx.fillStyle = "#8a8f98"; ctx.strokeStyle = "rgba(0,0,0,.6)";
      const dx = l.region[0] - l.preview.region[0], dy = l.region[1] - l.preview.region[1];
      for (const f of l.preview.figures) {
        const h = f.body_px, w = f.w, [x, y] = toScreen(f.x + dx - w / 2, f.y + dy - h), hw = w * z, hh = h * z;
        ctx.beginPath(); ctx.arc(x + hw / 2, y + hh * 0.07, hh * 0.065, 0, 7); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.roundRect(x + hw * 0.1, y + hh * 0.14, hw * 0.8, hh * 0.86, hw * 0.25); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
    if (sel || !l.img) {
      const [ax, ay] = toScreen(l.region[0], l.region[1]);
      ctx.strokeStyle = sel ? "#4a9eff" : "rgba(255,179,71,.8)"; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
      ctx.strokeRect(ax, ay, (l.region[2] - l.region[0]) * z, (l.region[3] - l.region[1]) * z); ctx.setLineDash([]);
      ctx.font = "11px Segoe UI, sans-serif"; ctx.textAlign = "left"; ctx.fillStyle = "rgba(0,0,0,.65)";
      const t = l.job ? `rendering ${Math.round((Date.now() - l.job.t0) / 1000)}s` : stale(l) ? "changed since render" : `${l.name} · ${l.count}`;
      const tw = ctx.measureText(t).width + 10; ctx.fillRect(ax, ay + (l.region[3] - l.region[1]) * z + 2, tw, 16);
      ctx.fillStyle = "#fff"; ctx.fillText(t, ax + 5, ay + (l.region[3] - l.region[1]) * z + 14);
    }
  }
  const personRect = (l) => { const f = l.figures[0]; return [f.x - f.w * 1.25, f.y - f.body_px * 1.12, f.x + f.w * 1.25, f.y + f.body_px * 0.06]; };
  const inCrowd = (l, px, py) => l.single ? (([a, b, c, d]) => px >= a && px <= c && py >= b && py <= d)(personRect(l)) : px >= l.region[0] && px <= l.region[2] && py >= l.region[1] - 0.6 * bodyPx(l.region[1]) && py <= l.region[3];
  // ---------- split crowd: one layer per person, in a group ----------
  const lookText = (lk) => !lk ? "" : lk.text || [lk.gender, lk.age, lk.build, lk.hair, `${lk.color || ""} ${lk.outfit || ""}`.trim()].filter(Boolean).join(", ");
  const lookShort = (lk) => !lk ? "person" : lk.text ? lk.text.split(",").slice(0, 2).join(",") : `${(lk.gender || "").replace(/^1/, "")}, ${lk.outfit || ""}`;
  async function splitCrowd(l) {
    if (!l.img || !l.imgUrl || !(l.figures || []).length) return;
    const rs = l.renderedSpec || specOf(l);
    status("Splitting the crowd into people...");
    try {
      const lay = await postJson("/comic/api/recipe/crowd_layout", { location: S.loc.id, view: S.loc.view, lighting: S.loc.lighting,
        region: rs.region, count: rs.count, style: rs.style, facing: rs.facing, groups: rs.groups, seed: rs.seed });
      const q = new URLSearchParams(l.imgUrl.split("?")[1] || "");
      const r = await postJson("/comic/api/recipe/crowd_split", { subfolder: q.get("subfolder"), filename: q.get("filename"), figures: l.figures });
      if (r.error) throw new Error(r.error);
      const g = newGroup(l.name.replace(/^Crowd/, "People"));
      const made = [];
      l.figures.forEach((f, i) => {
        const pp = r.people[i]; if (!pp || pp.pixels < 30) return;
        const look = (lay.looks || [])[f.group] || null;
        const nl = { id: uid++, type: "crowd", single: true, name: `Person ${made.length + 1} (${lookShort(look)})`, count: 1, style: l.style,
          facing: l.facing, groups: 1, seed: (l.seed + 7919 * (i + 1)) % 1e9, pose: f.pose, look: look ? { ...look } : { text: "adult, casual clothes" },
          figures: [{ ...f, group: 0 }], baked: { x: f.x, y: f.y, bp: f.body_px }, visible: true, locked: false, group: g.id,
          ...(l.occlude === false ? { occlude: false } : {}) };
        nl.region = personRect(nl);
        nl.renderedSpec = specOf(nl);
        const url = `/view?filename=${encodeURIComponent(pp.filename)}&subfolder=${encodeURIComponent(pp.subfolder)}&type=output`;
        nl.history = [{ imgUrl: url, spec: nl.renderedSpec, t: Date.now(), n: 1, figures: nl.figures }];
        made.push([nl, url]);
      });
      await Promise.all(made.map(([nl, url]) => loadLayerImage(nl, url).catch((e) => (nl.err = e.message))));
      made.forEach(([nl]) => S.layers.push(nl));
      S.layers = S.layers.filter((x) => x !== l); S.sel = g.id;
      status(`Split into ${made.length} people (group "${g.name}"). Click one to edit it; drag the group to move them all.`);
    } catch (e) { status("Split failed: " + e.message); }
    renderLayers(); renderProps(); draw(); save();
  }
  async function bakeMove(l) {                 // a moved person: scale + shift its picture on the server
    const f = l.figures[0], b = l.baked;
    if (!b || !l.imgUrl || (Math.abs(f.x - b.x) < 0.5 && Math.abs(f.y - b.y) < 0.5)) return;
    const q = new URLSearchParams(l.imgUrl.split("?")[1] || "");
    try {
      const r = await postJson("/comic/api/recipe/crowd_figure_move", { subfolder: q.get("subfolder"), filename: q.get("filename"),
        fx: b.x, fy: b.y, k: f.body_px / b.bp, tx: f.x, ty: f.y });
      if (r.error) throw new Error(r.error);
      const old = l.imgUrl, url = `/view?filename=${encodeURIComponent(r.filename)}&subfolder=${encodeURIComponent(r.subfolder)}&type=output`;
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("the moved picture did not load")); i.src = url; });
      l.img = img; l.imgUrl = url; l.baked = { x: f.x, y: f.y, bp: f.body_px };
      (l.history || []).forEach((h) => { if (h.imgUrl === old) { h.imgUrl = url; h.figures = l.figures; } });
      renderLayers(); draw(); save();
    } catch (e) { l.err = e.message; status("Moving the person failed: " + e.message); renderProps(); }
  }
  const PERSON_POSES = ["standing_front", "standing_three_quarter", "standing_three_quarter_right", "standing_side", "standing_side_right",
    "standing_back", "walking", "walking_right", "walking_away", "hands_in_pockets", "arms_crossed", "hands_on_hips", "waving", "sitting"];
  function renderPersonProps(l) {
    const poses = [...new Set([...PERSON_POSES, ...(S.bank.poses || [])])];
    $("props").innerHTML = `
      <div class="row"><span>Name</span><input id="cpName" value="${esc(l.name)}"></div>
      <div class="row"><span>Pose</span><select id="cpPose">${poses.map((p) => `<option ${p === l.pose ? "selected" : ""}>${p}</option>`).join("")}</select></div>
      <div class="row"><span>Look</span><textarea id="cpLook" rows="3" style="width:100%">${esc(lookText(l.look))}</textarea></div>
      ${versionUi(l, (h) => h.spec.edit ? "edit: " + esc(h.spec.edit.slice(0, 40)) : `seed ${h.spec.seed}, ${h.spec.pose || ""}`)}
      <div class="row"><span>Seed</span><span><input class="num" inputmode="decimal" id="pSeed" value="${l.seed}">
        <button id="pDice" title="A new look with the same description">&#x1F3B2;</button></span></div>
      ${objOn() ? `<div class="row"><span>Behind objects</span><label class="chk"><input type="checkbox" id="cpOcc" ${l.occlude === false ? "" : "checked"}>
        hidden by nearer objects</label></div>` : ""}
      <div class="kv" id="pJob">${jobText(l)}</div>
      <p class="note">One person of a split crowd (no LoRA). Drag to move them; the size follows the floor depth. Re-render
        (Finish section) draws only this person again where they stand (pose, look, seed; ~1 min).</p>
      ${editUi(l)}`;
    const upd = (f) => (e) => { f(e.target); renderProps(); renderLayers(); draw(); save(); };
    $("cpName").onchange = upd((t) => (l.name = t.value.trim() || l.name));
    $("cpPose").onchange = upd((t) => (l.pose = t.value));
    $("cpLook").onchange = upd((t) => (l.look = { text: t.value.trim() }));
    $("pSeed").onchange = upd((t) => (l.seed = +t.value || 1));
    $("pDice").onclick = upd(() => (l.seed = Math.floor(Math.random() * 1e9)));
    if ($("cpOcc")) $("cpOcc").onchange = upd((t) => (l.occlude = t.checked));
    wireVersionUi(l, async (h) => {
      await loadLayerImage(l, h.imgUrl).catch((err) => (l.err = err.message));
      l.renderedSpec = h.spec; if (h.figures) { l.figures = h.figures; const f = l.figures[0]; l.baked = { x: f.x, y: f.y, bp: f.body_px }; l.region = personRect(l); }
      l.pose = h.spec.pose || l.pose; l.seed = h.spec.seed; if (h.spec.look) l.look = { text: h.spec.look };
      renderProps(); renderLayers(); draw(); save();
    });
    wireEditUi(l);
  }
  function renderCrowdProps(l) {
    if (l.single) return renderPersonProps(l);
    const O = S.crowdOpts;
    $("props").innerHTML = `
      <div class="row"><span>Crowd</span><b>${Math.round(l.region[2] - l.region[0])} x ${Math.round(l.region[3] - l.region[1])} px floor area</b></div>
      <div class="row"><span>People</span><input class="num" inputmode="decimal" id="cCount" min="1" max="16" value="${l.count}"></div>
      <div class="row"><span>Style</span><select id="cStyle">${O.styles.map((t) =>
        `<option value="${t.id}" ${t.id === l.style ? "selected" : ""}>${t.name}</option>`).join("")}</select></div>
      <div class="row"><span>Facing</span><select id="cFace">${O.facing.map((v) => `<option ${v === l.facing ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div class="row"><span>Looks</span><input class="num" inputmode="decimal" id="cGroups" min="1" max="8" value="${l.groups}" title="How many different looks (gender, hair, outfit) are mixed"></div>
      ${versionUi(l, (h) => `seed ${h.spec.seed}, ${h.spec.count} people`)}
      <div class="row"><span>Seed</span><span><input class="num" inputmode="decimal" id="pSeed" value="${l.seed}">
        <button id="pDice" title="New layout and looks">&#x1F3B2;</button></span></div>
      ${l.img && !stale(l) && (l.figures || []).length > 1 ? `<div class="btns"><button id="cSplit" title="One layer per person, in a group: select, move, re-render or edit each person">Split into people</button></div>` : ""}
      <div class="kv" id="pJob">${jobText(l)}</div>
      ${l.note ? `<div class="kv" style="color:#e0a040">${l.note}</div>` : ""}
      <p class="note">Generic background people, no LoRAs; sizes follow the floor scale. Drag the area to move it
        (the layout is re-planned). The seed changes positions, poses and looks. ~1.5 min to render.</p>`;
    const upd = (f) => (e) => { f(e.target); crowdPreview(l); renderProps(); renderLayers(); draw(); save(); };
    $("cCount").onchange = upd((t) => (l.count = Math.max(1, Math.min(16, +t.value || 6))));
    $("cStyle").onchange = upd((t) => { l.style = t.value; l.name = `Crowd (${t.value.replace(/_/g, " ")})`; });
    $("cFace").onchange = upd((t) => (l.facing = t.value));
    $("cGroups").onchange = upd((t) => (l.groups = Math.max(1, Math.min(8, +t.value || 4))));
    $("pSeed").onchange = upd((t) => (l.seed = +t.value || 1));
    $("pDice").onclick = upd(() => (l.seed = Math.floor(Math.random() * 1e9)));
    if ($("cSplit")) $("cSplit").onclick = () => splitCrowd(l);
    wireVersionUi(l, async (h) => {
      await loadLayerImage(l, h.imgUrl).catch((err) => (l.err = err.message));
      l.renderedSpec = h.spec; l.figures = h.figures;
      Object.assign(l, { region: h.spec.region, count: h.spec.count, style: h.spec.style, facing: h.spec.facing,
        groups: h.spec.groups, seed: h.spec.seed });
      crowdPreview(l); renderProps(); renderLayers(); draw(); save();
    });
  }

  // ---------- versions (the renders of a layer): pick, pin, delete. Only the list changes: the picture files stay in
  // output/ (other panels, projects or panel layers may use them).
  const MAX_VERSIONS = 12;                     // newest unpinned ones are kept; pinned ones never drop out
  const MAX_PINS = 6;                          // so the list never grows past MAX_VERSIONS
  // pictures of versions that left the list: deleted when no project uses them any more (server checks every project)
  async function dropPictures(entries, what) {
    const urls = [...new Set(entries.map((h) => h.imgUrl).filter(Boolean))];
    if (!urls.length) return null;
    if (saveTimer) { storePanel(); await flushSave(); }          // the project file must not name them any more
    try {
      const r = await postJson("/comic/api/renders/delete", { urls });
      const kept = r.kept || [];
      status(`${what}${r.deleted.length ? ` · ${r.deleted.length} picture${r.deleted.length > 1 ? "s" : ""} deleted` : ""}` +
        (kept.length ? ` · ${kept.length} kept (still used in ${[...new Set(kept.flatMap((k) => k.used_by))].join(", ")})` : ""));
      return r;
    } catch (e) { status(`${what} (pictures not deleted: ${e.message})`); return null; }
  }
  const numberVersions = (H) => H.forEach((h, i) => { if (!h.n) h.n = i + 1; });
  function addVersion(l, entry) {
    const H = (l.history || []).slice();
    numberVersions(H);
    H.push({ ...entry, n: H.reduce((m, h) => Math.max(m, h.n), 0) + 1 });
    const dropped = [];
    while (H.length > MAX_VERSIONS) {
      const k = H.findIndex((h) => !h.pin);
      if (k < 0 || k === H.length - 1) break;
      dropped.push(...H.splice(k, 1));
    }
    l.history = H;
    if (dropped.length) setTimeout(() => dropPictures(dropped,
      `${l.name}: v${dropped.map((h) => h.n).join(", v")} dropped (a layer keeps ${MAX_VERSIONS} versions)`), 1500);
  }
  function versionUi(l, desc) {
    const H = l.history || [];
    if (H.length < 2) return "";
    numberVersions(H);
    const cur = H.find((h) => h.imgUrl === l.imgUrl), others = H.filter((h) => h !== cur && !h.pin).length;
    return `<div class="row"><span>Version</span><select id="pVer">${H.map((h, i) => `<option value="${i}" ${h === cur ? "selected" : ""}>${h.pin ? "&#x2605; " : ""}v${h.n}: ${desc(h)}</option>`).join("")}</select></div>
      ${(() => { const pins = H.filter((h) => h.pin).length, next = H.find((h) => !h.pin && h !== H[H.length - 1]);
        return H.length >= MAX_VERSIONS && next ? `<p class="note warn">${H.length} of ${MAX_VERSIONS} versions: the next render drops
          v${next.n} (the oldest unpinned) and deletes its picture. Pin it to keep it.</p>` : ""; })()}
      ${cur ? `<div class="row"><span></span><span><button id="pVerPin" ${!cur.pin && H.filter((h) => h.pin).length >= MAX_PINS ? `disabled title="${MAX_PINS} versions are pinned already (the most a layer can keep): unpin one first"` : `title="A pinned version is never dropped (a layer keeps its last ${MAX_VERSIONS} renders, up to ${MAX_PINS} pinned) and stays when you delete the others"`}>${cur.pin ? "Unpin" : "Pin"}</button>
        <button id="pVerOthers" class="danger" ${others ? "" : "disabled"} title="Remove every other version except pinned ones">Delete the others</button>
        <button id="pVerDel" class="danger" ${cur.pin ? 'disabled title="Unpin it first"' : 'title="Remove this version from the list and show the one before it"'}>Delete this version</button></span></div>` : ""}`;
  }
  function wireVersionUi(l, apply) {             // apply(h): show version h (type-specific: settings, image, redraw)
    const H = l.history || [], cur = () => H.find((h) => h.imgUrl === l.imgUrl);
    if ($("pVer")) $("pVer").onchange = (e) => apply(H[+e.target.value]);
    if ($("pVerPin")) $("pVerPin").onclick = () => { const c = cur(); if (!c) return;
      if (!c.pin && H.filter((h) => h.pin).length >= MAX_PINS) return status(`${MAX_PINS} versions are pinned already: unpin one first.`);
      c.pin = !c.pin; renderProps(); save(); };
    if ($("pVerDel")) $("pVerDel").onclick = async () => {
      const c = cur(); if (!c || c.pin) return;
      if (!confirm(`Delete version v${c.n} of "${l.name}"? Its picture is deleted too, unless another project uses it.`)) return;
      const i = H.indexOf(c);
      l.history = H.filter((h) => h !== c);
      await apply(l.history[Math.max(0, i - 1)]);
      await dropPictures([c], `Version v${c.n} deleted`);
    };
    if ($("pVerOthers")) $("pVerOthers").onclick = () => {
      const c = cur(); if (!c) return;
      const gone = H.filter((h) => h !== c && !h.pin);
      if (!gone.length || !confirm(`Delete ${gone.length} other version${gone.length > 1 ? "s" : ""} of "${l.name}" and their pictures? Pinned versions stay; pictures another project uses are kept.`)) return;
      l.history = H.filter((h) => h === c || h.pin);
      renderProps(); save();
      dropPictures(gone, `${gone.length} version${gone.length > 1 ? "s" : ""} deleted`);
    };
  }

  // ---------- rendering (M2) ----------
  const specOf = (l) => l.type === "crowd" && l.single ? { single: true, pose: l.pose, look: lookText(l.look), seed: l.seed }
    : l.type === "crowd" ? { region: l.region.map((v) => Math.round(v)), count: l.count, style: l.style,
      facing: l.facing, groups: l.groups, seed: l.seed }
    : l.type === "pair" ? { pair: l.pair, a: l.a, b: l.b, seed: l.seed }
    : { outfit: l.outfit, colors: l.colors || "", pose: l.pose, face: l.face, ...(l.cam ? { turn: l.cam.az } : {}), ...(l.softBack === false ? { soft: false } : {}), seed: l.seed, tags: l.tags || "",
        items: l.items == null ? "(inventory)" : l.items, ...(angleOf(l) ? { angle: angleOf(l) } : {}), ...(l.cpose ? { cpose: l.cpose } : {}),
        ...(composedOn(l) ? { composed: composedParts(l) } : {}) };
  const stale = (l) => { if (!l.renderedSpec) return false; const { edit, ...r } = l.renderedSpec; return JSON.stringify(specOf(l)) !== JSON.stringify(r); };
  const thumbOf = (l) => l.type === "plate" ? "#555" : l.type === "blank" ? "repeating-conic-gradient(#4a4d55 0 25%, #33363c 0 50%) 0 0 / 8px 8px" : l.type === "panel" ? `#333 url('${l.imgUrl}') center/cover` : l.imgUrl ? `#333 url('${l.imgUrl}') center/contain no-repeat` : l.type === "crowd" ? "#8a8f98" : colorOf(l.charId);

  function jobText(l) {
    if (l.job) return l.job.msg || "queued";
    if (l.err) return `<span style="color:#e25c5c">${l.err}</span>`;
    if (l.img) return stale(l) ? "Changed since the last render: re-render to apply." : `Rendered (seed ${l.renderedSpec ? l.renderedSpec.seed : "?"}).`;
    return l.type === "crowd" ? "Placeholder: Render draws the crowd (~1.5 min)." : "Placeholder: Render turns it into the real character (~1 min).";
  }

  function analyzeAlpha(img) {             // silhouette box + where the feet are (center of the lowest rows)
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      if (d[(y * c.width + x) * 4 + 3] > 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    const band = Math.max(3, Math.round((y1 - y0) * 0.04)); let sx = 0, n = 0;
    for (let y = y1 - band; y <= y1; y++) for (let x = x0; x <= x1; x++) if (d[(y * c.width + x) * 4 + 3] > 128) { sx += x; n++; }
    return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, feetX: n ? sx / n : (x0 + x1) / 2 };
  }

  function loadLayerImage(l, url) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const box = analyzeAlpha(img);
        if (!box) return rej(new Error("the render has no visible person"));
        l.img = img; l.imgBox = box; l.imgUrl = url; renderLayers(); draw(); res();
      };
      img.onerror = () => rej(new Error("could not load the rendered image"));
      img.src = url;
    });
  }

  async function renderLayer(l, opt) {
    if (l.type === "character" && !l.creature && composedOn(l) && !composedParts(l).length && !(opt && opt.recipe)) {
      status(`${l.name}: the composed outfit is empty. Pick at least one piece, or switch the outfit back to Base.`); return;
    }        // opt: { recipe: [name, body], edit: "instruction" } for an edit job
    if (l.job) return;
    const spec = specOf(l), oldBox = l.imgBox ? { ...l.imgBox } : null, oldH = l.img ? l.img.height : 0;
    l.err = null; l.job = { t0: Date.now(), msg: "building job..." }; renderProps(); renderLayers(); draw();
    const tick = setInterval(draw, 1000);
    try {
      const [rname, rbody] = opt && opt.recipe ? opt.recipe : l.type === "crowd" ? ["crowd_layer", crowdBody(l)]
        : l.type === "pair"
        ? ["pair_layer", { pair: l.pair, seed: l.seed, a: { ...l.a, character: l.a.charId }, b: { ...l.b, character: l.b.charId } }]
        : l.creature ? ["creature_layer", { creature: l.creature, seed: l.seed, tags: l.tags || "", angle: angleOf(l), pose: l.cpose || "" }]
        : ["character_layer", { character: l.charId, outfit: l.outfit, colors: l.colors || "", pose: l.pose, face: l.face,
            ...(l.cam ? { turn: l.cam.az } : {}), ...(l.softBack === false ? { soft: false } : {}), seed: l.seed, tags: l.tags || "", items: l.items == null ? "(inventory)" : l.items, angle: angleOf(l),
            ...(composedOn(l) ? { composed: composedParts(l) } : {}) }];
      const rr = await fetch(`/comic/api/recipe/${rname}`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rbody) });
      const recipe = await rr.json();
      if (!rr.ok) throw new Error(recipe.error || "recipe failed");
      const e = await CSQueue.run(recipe.prompt, { label: l.name || rname, kind: opt && opt.edit ? "edit" : rname.replace(/_/g, " "),
        retry: () => renderLayer(l, opt),
        onMsg: (m) => { if (!l.job) return; l.job.msg = m; if (S.sel === l.id) $("pJob") && ($("pJob").innerHTML = jobText(l)); } });
      {
        const im = ((e.outputs[recipe.output_node] || {}).images || [])[0];
        if (!im) throw new Error("render finished without an image");
        const url = `/view?filename=${encodeURIComponent(im.filename)}&subfolder=${encodeURIComponent(im.subfolder)}&type=${im.type}`;
        await loadLayerImage(l, url);
        l.renderedSpec = spec;
        if (l.type === "crowd" && recipe.layout) l.figures = recipe.layout.figures;
        if (l.single) { const f = l.figures[0]; l.baked = { x: f.x, y: f.y, bp: f.body_px }; l.region = personRect(l); }
        if (opt && opt.edit) l.renderedSpec = { ...spec, edit: opt.edit };
        if (opt && opt.after) opt.after(l, oldBox, oldH);
        addVersion(l, { imgUrl: url, spec: l.renderedSpec, t: Date.now(), ...(l.figures && l.type === "crowd" ? { figures: l.figures } : {}) });
      }
    } catch (err) {
      if (!err.cancelled) { l.err = err.message; console.error(err); }
    } finally {
      clearInterval(tick); l.job = null; renderProps(); renderLayers(); draw(); save();
    }
  }

  // ---------- make panel (M3) ----------
  async function runRecipe(name, params, onMsg, label) {
    const rr = await fetch(`/comic/api/recipe/${name}`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params) });
    const recipe = await rr.json();
    if (!rr.ok) throw new Error(recipe.error || "recipe failed");
    const e = await CSQueue.run(recipe.prompt, { label: label || name.replace(/_/g, " "), kind: name.replace(/_/g, " "), onMsg: onMsg || (() => {}) });
    const ims = (e.outputs[recipe.output_node] || {}).images || [], im = ims[0];
    if (!im) throw new Error("finished without an image");
    return { ...im, url: CSQueue.view(im), all: ims.map((x) => ({ ...x, url: CSQueue.view(x) })), outputs: e.outputs };
  }

  const isFigure = (l) => l.type === "character" || l.type === "pair" || l.type === "crowd";
  const needsRender = (l) => isFigure(l) && shown(l) && !l.job && (!l.img || stale(l));
  function renderAll() {
    const todo = S.layers.filter(needsRender);
    if (!todo.length) { status("Everything is rendered and up to date."); return 0; }
    todo.forEach((l) => renderLayer(l));
    status(`Rendering ${todo.length} layer(s); they wait in ComfyUI's queue (~1 min per character, ~2 min per pair or crowd).`);
    return todo.length;
  }

  async function makePanel() {
    const pending = S.layers.filter(needsRender);
    if (pending.length && !confirm(`${pending.length} character/pair layer(s) are not rendered yet or changed since their ` +
        `render.

OK = make the panel with what is rendered now
Cancel = render them first (Render all)`)) {
      renderAll(); return;
    }
    if (S.layers.some((l) => l.job)) { status("Wait for the running renders to finish, then Make Panel."); return; }
    const chars = orderedLayers().filter((l) => isFigure(l) && shown(l));
    const ready = chars.filter((l) => l.img && l.imgUrl && (l.type !== "crowd" || l.figures));
    if (!ready.length) { status("Render at least one character first."); return; }
    const skipped = chars.length - ready.length;
    const layers = ready.map((l) => {
      const u = new URL(l.imgUrl, location.origin);
      const file = { subfolder: u.searchParams.get("subfolder").replace(/\\/g, "/"), filename: u.searchParams.get("filename") };
      if (l.type === "crowd") return { ...file, full: true, crowd: true, figures: l.figures, x: S.scale.width / 2, y: S.scale.height,
        h: S.scale.height, flip: false, occlude: l.occlude !== false };
      return { ...file, occlude: l.occlude !== false, ...(seatOf(l) ? { seat_n: seatOf(l).obj.n } : {}),
        x: l.x, y: l.y, h: charBox(l).h, flip: !!l.flip, lean: Math.round(leanOf(l) * 1000) / 1000, ...(l.creature ? { creature: l.creature } : { character: l.charId }),
        outfit: l.outfit, colors: l.colors || "", tags: l.tags || "", angle: angleOf(l), edited: !!(l.renderedSpec && l.renderedSpec.edit),
        ...(composedOn(l) && composedParts(l).length ? { composed: composedParts(l) } : {}),
        ...(l.type === "pair" ? { pair_chars: [{ character: l.a.charId, outfit: l.a.outfit, colors: l.a.colors || "", side: "left", ...(l.a.composed ? { composed: l.a.composed } : {}) },
                                               { character: l.b.charId, outfit: l.b.outfit, colors: l.b.colors || "", side: "right", ...(l.b.composed ? { composed: l.b.composed } : {}) }] } : {}) };
    });
    const seed = Math.floor(Math.random() * 1e9);
    $("makePanel").disabled = true;
    try {
      const crop = (curPanel() || {}).crop || null, comp = (curPanel() || {}).compose;
      const ap = areaPlateParam();
      const im = await runRecipe("make_panel", { location: S.loc.id, view: S.loc.view, lighting: S.loc.lighting, layers, seed,
        ...(ap ? { plate: ap } : {}),
        ...(crop ? { crop: { x: crop.x, y: crop.y, w: crop.w, h: crop.h } } : {}),
        ...((curPanel() || {}).bw && curPanel().bw.on ? { bw: curPanel().bw } : {}),
        hands: (curPanel() || {}).hands !== false,
        ...(comp && comp.on ? { compose: { text: comp.text || "", keep_background: comp.keep == null ? null : comp.keep, restore: !!comp.restore,
          shadows: comp.shadows || "normal", ref: comp.ref || "" } } : {}) },
        (m) => status(`Make Panel: ${m}${skipped ? ` (${skipped} unrendered placeholder(s) skipped)` : ""}`));
      const l = { id: uid++, type: "panel", name: `Panel ${new Date().toLocaleTimeString()}`, visible: true, locked: true,
        imgUrl: im.url, seed, nChars: ready.length, w: im.metadata && im.metadata.width, h: im.metadata && im.metadata.height,
        ...(crop ? { crop: { ...crop } } : {}) };
      await new Promise((res, rej) => { const img = new Image(); img.onload = () => { l.img = img; res(); };
        img.onerror = () => rej(new Error("could not load the panel")); img.src = im.url; });
      S.layers.forEach((x) => { if (x.type === "panel") x.visible = false; });   // newest panel visible
      S.layers.push(l); S.sel = l.id;
      const cc = Object.values(im.outputs || {}).map((o) => o.text && o.text[0]).filter(Boolean)[0];
      if (cc) { try { l.colorCheck = JSON.parse(cc); } catch (e) { /* ignore */ } }
      const drift = (l.colorCheck || []).filter((x) => x.changed);
      status(drift.length ? `Panel done, but Compose changed colors of: ${drift.map((x) => `${x.name} (${x.delta})`).join(", ")}. ` +
        "Re-run Make Panel (new seed) or turn on identity passes." : `Panel done${skipped ? ` (${skipped} placeholder(s) skipped)` : ""}. Hide it to edit the layout.`);
    } catch (err) {
      status("Make Panel failed: " + err.message); console.error(err);
    } finally {
      $("makePanel").disabled = false; renderLayers(); renderProps(); draw(); save();
    }
  }

  // ---------- inpaint (M4) ----------
  const activePanel = () => { const l = S.layers.find((x) => x.id === S.sel);
    return l && l.type === "panel" && l.visible && l.img ? l : null; };
  function ensureMask(l) {
    if (!l.mask) { l.mask = document.createElement("canvas"); l.mask.width = l.img.width; l.mask.height = l.img.height; l.maskUsed = false; }
    return l.mask;
  }
  function clearMask(l) { if (l.mask) l.mask.getContext("2d").clearRect(0, 0, l.mask.width, l.mask.height); l.maskUsed = false; l._tint = null; }
  function maskTint(l) {                       // red overlay version of the mask, rebuilt after painting
    if (!l._tint) {
      const t = document.createElement("canvas"); t.width = l.mask.width; t.height = l.mask.height;
      const g = t.getContext("2d"); g.drawImage(l.mask, 0, 0); g.globalCompositeOperation = "source-in";
      g.fillStyle = "#ff3030"; g.fillRect(0, 0, t.width, t.height); l._tint = t;
    }
    return l._tint;
  }
  function paintAt(l, px, py, last) {
    const m = ensureMask(l), g = m.getContext("2d"), pr = panelRect(l), k = m.width / pr.w;
    const r = (S.brush / 2) / S.view.z * k;
    px -= pr.x; py -= pr.y; if (last) last = [last[0] - pr.x, last[1] - pr.y];
    g.globalCompositeOperation = S.erase ? "destination-out" : "source-over";
    g.strokeStyle = g.fillStyle = "#fff"; g.lineCap = "round"; g.lineWidth = r * 2;
    g.beginPath();
    if (last) { g.moveTo(last[0] * k, last[1] * k); g.lineTo(px * k, py * k); g.stroke(); }
    g.beginPath(); g.arc(px * k, py * k, r, 0, 7); g.fill();
    l.maskUsed = true; l._tint = null;
  }
  function fillPanelPoly(l, pts) {             // Fix an area: a rectangle or shape drawn on the finished panel joins its mask
    const m = ensureMask(l), g = m.getContext("2d"), pr = panelRect(l), k = m.width / pr.w;
    g.globalCompositeOperation = "source-over"; g.fillStyle = "#fff"; g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo : g.moveTo).call(g, (x - pr.x) * k, (y - pr.y) * k));
    g.closePath(); g.fill();
    l.maskUsed = true; l._tint = null; renderProps(); draw();
    status("Added to the area to fix: describe it and press Inpaint.");
  }
  function maskPng(l) {                        // white = repaint, on black
    const c = document.createElement("canvas"); c.width = l.mask.width; c.height = l.mask.height;
    const g = c.getContext("2d"); g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height); g.drawImage(l.mask, 0, 0);
    return c.toDataURL("image/png");
  }
  async function inpaintPanel(l) {
    if (!l.maskUsed) { l.fixMsg = "Paint the area first (Brush tool, B)."; renderProps(); return; }
    const fx = l.fix;
    if (!fx.prompt) { l.fixMsg = "Describe what the area should become."; renderProps(); return; }
    const u = new URL(l.imgUrl, location.origin);
    const ch = fx.character ? S.layers.find((x) => x.type === "character" && x.charId === fx.character) : null;
    l.fixJob = true; l.fixMsg = "starting..."; renderProps();
    try {
      const seed = Math.floor(Math.random() * 1e9);
      const im = await runRecipe("inpaint", {
        image: { subfolder: u.searchParams.get("subfolder").replace(/\\/g, "/"), filename: u.searchParams.get("filename") },
        mask_png: maskPng(l), prompt: fx.prompt, character: fx.character || null, outfit: ch ? ch.outfit : null,
        colors: ch ? ch.colors || "" : "", location: S.loc.id, denoise: fx.denoise, seed,
        ...(fx.lora ? { loras: [{ file: fx.lora, weight: fx.loraW ?? 0.8 }] } : {}),
      }, (m) => { l.fixMsg = m; const el = $("fMsg"); if (el && S.sel === l.id) el.textContent = m; });
      const n = { id: uid++, type: "panel", name: `${l.name.replace(/ \(fix.*\)$/, "")} (fix ${new Date().toLocaleTimeString()})`,
        visible: true, locked: true, imgUrl: im.url, seed, nChars: l.nChars, w: l.w, h: l.h, parent: l.imgUrl,
        fix: { ...fx }, ...(l.crop ? { crop: { ...l.crop } } : {}) };
      await new Promise((res, rej) => { const img = new Image(); img.onload = () => { n.img = img; res(); };
        img.onerror = () => rej(new Error("could not load the result")); img.src = im.url; });
      l.visible = false; clearMask(l); l.fixMsg = "";
      S.layers.push(n); S.sel = n.id;
      status("Fix done: new panel version on top (the previous one is hidden, not deleted).");
    } catch (err) {
      l.fixMsg = "Failed: " + err.message; console.error(err);
    } finally {
      l.fixJob = false; renderLayers(); renderProps(); draw(); save();
    }
  }

  // ---------- interaction ----------
  function hit(px, py) {
    const list = orderedLayers().filter((l) => (l.type === "character" || l.type === "pair") && shown(l)).reverse();
    return list.find((l) => { const b = charBox(l); return px >= b.x && px <= b.x + b.w && py >= b.y - 6 && py <= b.y + b.h + 4; })
      || S.layers.filter((l) => l.type === "crowd" && shown(l)).reverse().find((l) => inCrowd(l, px, py));
  }
  function setTool(t) {
    const wasPlace = S.tool === "place" || S.tool === "crowd";
    S.tool = t;
    if (!wasPlace) S.palHidden = false;              // entering the Place tool always shows the list
    palApply();
    document.querySelectorAll(".tool[data-tool]").forEach((b) => b.classList.toggle("active", b.dataset.tool === (t === "crowd" ? "place" : t)));
    if (t !== "area" && S.areaDraw && S.areaDraw.fromTool) { S.areaDraw = null; S.areaLasso = null; }
    $("areaSubs").classList.toggle("hidden", t !== "area");
    document.querySelectorAll("#areaSubs [data-sub]").forEach((b) => b.classList.toggle("active", b.dataset.sub === S.areaSub));
    if (S.bank) renderChars();
    cv.style.cursor = t === "pan" ? "grab" : t === "place" || t === "crowd" || (t === "area" && S.areaSub !== "brush") ? "crosshair"
      : t === "brush" || t === "area" ? "none" : "default";
    hint(t === "place" ? (S.pick ? `Click the floor to place ${charOf(S.pick).name}` : "Pick a character in the list first") :
      t === "pan" ? "Drag to pan" :
      t === "bubble" ? "Click on the page to add a speech bubble" :
      t === "crowd" ? "Drag an area on the floor where the background people stand" :
      t === "brush" ? "Paint the area to fix on the selected panel. Alt/E = erase, [ ] = size" :
      t === "area" ? (S.areaSub === "rect" ? "Drag a rectangle: a new prompt area" : S.areaSub === "lasso" ? "Click points (click the first one, double-click or Enter to close) or trace an outline" :
        "Paint a prompt area; Alt = erase, [ ] = size. Then describe it in the layer's properties") :
      S.mode === "page" ? "Click a frame or bubble to select it; drag inside a frame to move its image. Wheel = zoom, Space = pan" :
      "Drag characters along the floor; they resize with depth. Wheel = zoom, Space = pan");
  }
  function deleteSel() {
    const many = selList().filter((x) => x.type !== "plate");
    if (many.length > 1) {
      if (!confirm(`Delete ${many.length} layers?${many.some((x) => x.type === "pair") ? " Pairs are split back into their two characters." : ""}${many.some((x) => x.type === "group") ? " Groups are removed; their other layers stay." : ""}`)) return;
      many.filter((x) => x.type === "pair").forEach((x) => unpair(x));
      many.filter((x) => x.type === "group").forEach((g) => membersOf(g).forEach((m) => { if (!many.includes(m)) delete m.group; }));
      const gone = new Set(many.filter((x) => x.type !== "pair").map((x) => x.id));
      const hadMembers = S.layers.filter((g) => g.type === "group" && membersOf(g).length).map((g) => g.id);
      S.layers = S.layers.filter((x) => !gone.has(x.id));
      S.layers = S.layers.filter((g) => !(g.type === "group" && hadMembers.includes(g.id) && !membersOf(g).length));   // emptied groups go too
      S.sel = null; S.multi.clear();
      renderLayers(); renderProps(); draw(); save(); return;
    }
    S.multi.clear();
    const l = S.layers.find((x) => x.id === S.sel);
    if (!l || l.type === "plate") return;
    if (l.type === "pair") return unpair(l);
    if (l.type === "group") { membersOf(l).forEach((m) => delete m.group); }
    S.layers = S.layers.filter((x) => x.id !== l.id); S.sel = null;
    renderLayers(); renderProps(); draw(); save();
  }

  cv.addEventListener("mousedown", (e) => {
    const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    const [px, py] = toPlate(sx, sy);
    if (S.tool === "pan" || S.spaceDown || e.button === 1) { S.drag = { pan: true, sx, sy, vx: S.view.x, vy: S.view.y }; return; }
    if (S.mode === "page" && window.CSPages) return window.CSPages.mousedown(e, px, py);
    if (S.tool === "area" && S.mode !== "page" && e.button === 0) areaToolDown();
    if (areaMouseDown(e, px, py)) { draw(); return; }
    if (S.hzEdit && S.scale.horizon_y != null && Math.abs(sy - toScreen(0, S.scale.horizon_y)[1]) < 9) {   // drag the horizon
      S.hzBase = { a: S.scale.a, c: S.scale.c }; S.drag = { hz: true }; return;
    }
    const fr0 = (curPanel() || {}).crop;
    if (S.cropEdit && fr0 && px >= fr0.x && px <= fr0.x + fr0.w && py >= fr0.y && py <= fr0.y + fr0.h) {   // move the frame
      S.drag = { crop: fr0, dx: px - fr0.x, dy: py - fr0.y }; return;
    }
    if (S.fxPick) {                                         // focus lines: center picked on the panel
      const fl = S.layers.find((x) => x.id === S.fxPick); S.fxPick = null;
      if (fl) { const pr = panelRect(fl);
        fl.fx = { ...FX_DEF, ...(fl.fx || {}), cx: Math.max(0, Math.min(1, (px - pr.x) / pr.w)), cy: Math.max(0, Math.min(1, (py - pr.y) / pr.h)) };
        S.sel = fl.id; renderProps(); save(); }
      return;
    }
    if (S.focalAdd) {                                       // focal point placement
      S.scale.focal = (S.scale.focal || []).concat([[px, py]]); S.focalAdd = false; saveFocal(); return;
    }
    if (S.floorPaint) {                                     // floor painting
      const er = S.floorPaint.erase || e.altKey;
      paintFloor(px, py, null, er); S.drag = { fpaint: true, last: [px, py], erase: er }; draw(); return;
    }
    if (S.floorEdit) {
      const i = floorHandle(sx, sy);
      if (i >= 0 && e.button === 2) { if (S.floorEdit.pts.length > 3) S.floorEdit.pts.splice(i, 1); draw(); return; }
      if (i >= 0) { S.drag = { floorPt: i }; return; }
      return;
    }
    if (S.tool === "brush") {
      const pl = activePanel();
      if (!pl) { hint("Select a visible panel layer to paint on (Make Panel first)."); return; }
      S.erase = S.erase || e.altKey;
      paintAt(pl, px, py, null); S.drag = { brush: pl, last: [px, py], alt: e.altKey }; draw(); return;
    }
    if (S.tool === "crowd") { S.drag = { crowdNew: { x0: px, y0: py, x1: px, y1: py } }; return; }
    if (S.tool === "place" && S.pick) {
      if (S.scale.horizon_y !== null && py <= S.scale.horizon_y + 5) { hint("That's above the horizon: click on the floor."); return; }
      const c = charOf(S.pick);
      const l = { id: uid++, type: "character", charId: c.id, name: c.name, height_m: c.height_m || (c.creature ? 0.8 : refH()), x: px, y: py,
        outfit: c.outfits[0], pose: "standing_front", face: "none", flip: false, autoScale: true, visible: true, locked: false,
        seed: Math.floor(Math.random() * 1e9), tags: "", ...(c.creature ? { creature: c.aid, pose: "", face: "" } : {}) };
      S.layers.push(l); S.sel = l.id; renderLayers(); renderProps(); draw(); save();
      return;
    }
    const panelOn = S.layers.some((x) => x.type === "panel" && x.visible);
    const sl = S.layers.find((x) => x.id === S.sel);
    if (!panelOn && sl && sl.type === "character" && !lockedOf(sl) && shown(sl)) {     // size handle on the head
      const [hx, hy] = sizeHandleAt(sl);
      if (Math.abs(sx - hx) < 8 && Math.abs(sy - hy) < 8) { S.drag = { size: sl }; return; }
    }
    const l = panelOn ? null : hit(px, py);
    if (l && (e.ctrlKey || e.metaKey)) { toggleSel(l.id); renderLayers(); renderProps(); draw(); return; }   // multi-select (BACKLOG 34)
    if (l && S.multi.size && !e.shiftKey && selMovers().includes(l)) {     // drag one of the selected: move them all
      S.drag = { grp: { multi: true }, px, py, base: baseOf(selMovers()) }; renderLayers(); draw(); return;
    }
    S.multi.clear();
    const gsel = l && (sl && sl.type === "group" && l.group === sl.id ? sl : e.shiftKey ? groupOf(l) : null);
    if (gsel) {                                             // move the whole group
      S.sel = gsel.id;
      if (!gsel.locked) S.drag = { grp: gsel, px, py, base: groupBase(gsel) };
      renderLayers(); renderProps(); draw(); return;
    }
    if (panelOn && S.tool === "move") hint("A panel layer is visible: hide it (eye icon) to edit the layout.");
    S.sel = l ? l.id : (S.layers.find((x) => x.type === "plate") || {}).id;
    if (!l && !panelOn && $("showObjects").checked) { const ob = objAt(px, py); S.objPick = ob ? ob.id : null;
      if (ob) status(`${ob.label}, ${ob.dist_m} m away${ob.hidden ? " (switched off)" : ""}`); }
    if (l && !lockedOf(l)) S.drag = l.type === "crowd" ? { layer: l, crowd: true, px, py, r0: l.region.slice(), f0: l.single ? { ...l.figures[0] } : null }
      : { layer: l, dx: px - l.x, dy: py - l.y, seat0: l.seat || null, x0: l.x, y0: l.y };
    renderLayers(); renderProps(); draw();
  });
  window.addEventListener("mousemove", (e) => {
    const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    S.mouse = toPlate(sx, sy);
    const d = S.drag;
    if (d && d.pan) { S.view.x = d.vx + sx - d.sx; S.view.y = d.vy + sy - d.sy; }
    else if (d && d.brush) { paintAt(d.brush, S.mouse[0], S.mouse[1], d.last); d.last = S.mouse; }
    else if (d && d.page && S.mode === "page" && window.CSPages) window.CSPages.mousemove(e, S.mouse);
    else if (d && d.fpaint) { paintFloor(S.mouse[0], S.mouse[1], d.last, d.erase); d.last = S.mouse; }
    else if (d && d.floorPt !== undefined) S.floorEdit.pts[d.floorPt] = [Math.max(0, Math.min(S.scale.width, S.mouse[0])),
      Math.max(0, Math.min(S.scale.height, S.mouse[1]))];
    else if (d && d.crowdNew) { d.crowdNew.x1 = S.mouse[0]; d.crowdNew.y1 = S.mouse[1]; }
    else if (d && d.area) areaMouseMove(d, S.mouse[0], S.mouse[1]);
    else if (d && d.hz) hzFit(S.scale.camera ? Math.max(-S.scale.height * 3, Math.min(S.scale.height * 3, S.mouse[1]))
      : Math.max(S.scale.height * 0.02, Math.min(S.scale.height * 0.85, S.mouse[1])));
    else if (d && d.crop) { d.crop.x = Math.round(Math.max(0, Math.min(S.scale.width - d.crop.w, S.mouse[0] - d.dx)));
      d.crop.y = Math.round(Math.max(0, Math.min(S.scale.height - d.crop.h, S.mouse[1] - d.dy))); }
    else if (d && d.crowd && d.layer.single) {
      const f0 = d.f0, hz = S.scale.horizon_y !== null ? S.scale.horizon_y + 10 : 0;
      const ny = Math.max(hz, Math.min(S.scale.height, f0.y + S.mouse[1] - d.py)), bp = f0.body_px * bodyPx(ny) / bodyPx(f0.y);
      d.layer.figures = [{ ...f0, x: f0.x + S.mouse[0] - d.px, y: ny, body_px: bp, w: bp * 0.3 }];
      d.layer.region = personRect(d.layer);
    }
    else if (d && d.crowd) {
      const hz = S.scale.horizon_y !== null ? S.scale.horizon_y + 10 : 0;
      const ddx = S.mouse[0] - d.px, ddy = Math.max(hz - d.r0[1], Math.min(S.scale.height - d.r0[3], S.mouse[1] - d.py));
      d.layer.region = [d.r0[0] + ddx, d.r0[1] + ddy, d.r0[2] + ddx, d.r0[3] + ddy];
    }
    else if (d && d.grp) { groupMove(d.base, S.mouse[0] - d.px, S.mouse[1] - d.py); }
    else if (d && d.size) { d.size.autoScale = false; d.size.h = Math.max(8, d.size.y - S.mouse[1]); renderProps(); }
    else if (d && d.layer) {
      let ny = S.mouse[1] - d.dy;
      if (S.scale.horizon_y !== null) ny = Math.max(S.scale.horizon_y + 10, ny);
      d.layer.x = S.mouse[0] - d.dx; d.layer.y = Math.min(S.scale.height, ny);
      if (d.layer.type === "character" && $("showWalls").checked) {
        const sn = e.altKey ? null : wallSnap(d.layer.x, d.layer.y);
        if (sn) { d.layer.x = sn.q[0]; d.layer.y = sn.q[1]; }
        d.layer.wall = sn ? sn.w.id : null;
      }
      if (d.layer.type === "character" && !d.layer.creature && $("showObjects").checked && objOn()) {
        const sp = e.altKey ? null : seatSnap(d.layer.x, d.layer.y);
        if (sp) { d.layer.x = sp.x; d.layer.y = sp.y; d.layer.wall = null; }
        d.layer.seat = sp ? `${sp.obj.id}:${sp.k}` : null;
      } else if (d.layer.seat && Math.hypot(d.layer.x - d.x0, d.layer.y - d.y0) > 3) d.layer.seat = null;   // moved off it
      renderProps();
    }
    draw();
  });
  window.addEventListener("mouseup", (e) => {
    if (S.drag && S.drag.page && S.mode === "page" && window.CSPages) { S.drag = null; return window.CSPages.mouseup(); }
    if (S.drag && S.drag.area) { areaMouseUp(e); return; }
    if (S.drag && S.drag.crowdNew) { const c = S.drag.crowdNew; S.drag = null; newCrowd(c.x0, c.y0, c.x1, c.y1); setTool("move"); return; }
    if (S.drag && S.drag.crowd) { if (S.drag.layer.single) bakeMove(S.drag.layer); else crowdPreview(S.drag.layer); renderProps(); }
    if (S.drag && S.drag.hz) { const y = S.scale.horizon_y; S.drag = null; S.hzBase = null; saveHorizon(y); return; }
    if (S.drag && S.drag.crop) { S.drag = null; renderProps(); save(); return; }
    if (S.drag && S.drag.grp) { S.drag.base.map((b) => b.m).filter((m) => m.type === "crowd").forEach((m) => (m.single ? bakeMove(m) : crowdPreview(m))); renderProps(); renderLayers(); save(); }
    if (S.drag && S.drag.layer) { if (S.drag.layer.type === "character") seatChanged(S.drag.layer, S.drag.seat0); renderProps(); renderLayers(); save(); }
    if (S.drag && S.drag.size) { renderProps(); save(); }
    if (S.drag && S.drag.brush && S.drag.alt) S.erase = false;
    S.drag = null;
  });
  cv.addEventListener("wheel", (e) => {
    e.preventDefault(); const r = cv.getBoundingClientRect();
    zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  cv.addEventListener("mouseleave", () => { S.mouse = null; draw(); });
  cv.addEventListener("contextmenu", (e) => { if (S.floorEdit || S.areaDraw || (S.layers.find((x) => x.id === S.sel) || {}).type === "blank") e.preventDefault(); });
  cv.addEventListener("dblclick", (e) => {                 // floor editing / prompt areas: add a point on the nearest edge
    const r = cv.getBoundingClientRect(), [px, py] = toPlate(e.clientX - r.left, e.clientY - r.top);
    if (S.mode !== "page" && areaDblClick(px, py)) return;
    if (!S.floorEdit) return;
    const P = S.floorEdit.pts;
    let best = 0, bd = Infinity;
    for (let i = 0; i < P.length; i++) {
      const [ax, ay] = P[i], [bx, by] = P[(i + 1) % P.length], vx = bx - ax, vy = by - ay;
      const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)));
      const d = Math.hypot(px - ax - t * vx, py - ay - t * vy); if (d < bd) { bd = d; best = i; }
    }
    P.splice(best + 1, 0, [px, py]); draw();
  });

  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA") return;
    if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) { e.preventDefault(); if (!document.body.classList.contains("create-mode") && S.project) saveNow(); return; }
    if (document.body.classList.contains("create-mode")) return;      // the Assets mode has its own controls
    if (!S.project) return;                                             // empty workspace: nothing to edit
    if ((e.ctrlKey || e.metaKey) && (e.key === "z" || e.key === "Z")) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === "y" || e.key === "Y")) { e.preventDefault(); redo(); return; }
    if (S.areaLasso && e.key === "Enter") { finishLasso(); return; }
    if ((S.areaLasso || S.areaDraw) && e.key === "Escape") { S.areaLasso = null; S.areaDraw = null; renderProps(); draw(); return; }
    if (e.code === "Space") { S.spaceDown = true; cv.style.cursor = "grab"; e.preventDefault(); }
    else if (e.key === "v" || e.key === "V") setTool("move");
    else if (e.key === "p" || e.key === "P") { S.palHidden = false; setTool("place"); }
    else if (e.key === "h" || e.key === "H") setTool("pan");
    else if ((e.key === "a" || e.key === "A") && S.mode !== "page") setTool("area");
    else if ((e.key === "c" || e.key === "C") && S.mode !== "page") setTool("crowd");
    else if (e.key === "f" || e.key === "F") fit();
    else if (e.key === "m" || e.key === "M") toggleMinimap();
    else if (e.key === "l" || e.key === "L") togglePanelList();
    else if (e.key === "b" || e.key === "B") { S.erase = false; setTool("brush"); }
    else if (e.key === "e" || e.key === "E") { setTool("brush"); S.erase = !S.erase; hint(S.erase ? "Eraser" : "Brush"); draw(); }
    else if (e.key === "[") { S.brush = Math.max(4, S.brush - 6); draw(); if ($("fBrush")) $("fBrush").value = S.brush; if ($("fpSize")) $("fpSize").value = S.brush; if ($("aBrush")) $("aBrush").value = S.brush; }
    else if (e.key === "]") { S.brush = Math.min(S.floorPaint ? 300 : 200, S.brush + 6); draw(); if ($("fBrush")) $("fBrush").value = S.brush; if ($("fpSize")) $("fpSize").value = S.brush; if ($("aBrush")) $("aBrush").value = S.brush; }
    else if (e.key === "+" || e.key === "=") { const r = cv.getBoundingClientRect(); zoomAt(1.2, r.width / 2, r.height / 2); }
    else if (e.key === "-") { const r = cv.getBoundingClientRect(); zoomAt(1 / 1.2, r.width / 2, r.height / 2); }
    else if (e.key === "Delete" || e.key === "Backspace") S.mode === "page" && window.CSPages ? window.CSPages.deleteSel() : (deleteArea() || deleteSel());
    else if ((e.key === "t" || e.key === "T") && S.mode === "page") setTool("bubble");
    else if (e.key === "Escape") { S.pick = null; renderChars(); setTool("move"); }
  });
  window.addEventListener("keyup", (e) => { if (e.code === "Space") { S.spaceDown = false; setTool(S.tool); } });

  document.querySelectorAll(".tool[data-tool]").forEach((b) => b.onclick = () => {
    if (b.dataset.tool === "place" && (S.tool === "place" || S.tool === "crowd")) { S.palHidden = !S.palHidden; palApply(); return; }  // toggles the list
    setTool(b.dataset.tool);
  });
  $("plToggle").onclick = () => togglePanelList();
  $("plAdd").onclick = () => (S.mode === "page" && window.CSPages ? window.CSPages.addPage() : addPanel(false));
  $("plEmpty").onclick = () => addEmptyPanel();
  document.querySelectorAll("#areaSubs [data-sub]").forEach((b) => (b.onclick = () => setAreaSub(b.dataset.sub)));
  $("fit").onclick = fit;
  $("makePanel").onclick = makePanel;
  $("renderAll").onclick = renderAll;
  $("panelExport").onclick = exportPanel;
  // app menu (File / Edit / View): click to open, hover to switch while one is open
  function closeMenus() { document.querySelectorAll(".menu.open").forEach((m) => m.classList.remove("open")); }
  document.querySelectorAll(".menu > .mtop").forEach((b) => {
    b.onclick = (e) => { const m = b.parentElement, was = m.classList.contains("open"); closeMenus(); if (!was) m.classList.add("open"); e.stopPropagation(); };
    b.onmouseenter = () => { const m = b.parentElement; if (document.querySelector(".menu.open") && !m.classList.contains("open")) { closeMenus(); m.classList.add("open"); } };
  });
  window.addEventListener("mousedown", (e) => { if (!e.target.closest(".menu")) closeMenus(); });
  const CMD = {
    projSave: saveNow, projPack: packProject, cleanRenders, projNew: newProject, projRen: renameProject, projClose: () => S.project && closeTab(S.project.id), projDel: deleteProject,
    pageExport: () => $("pageExport").click(), undo, redo,
    panelAdd: () => addPanel(false), panelDup: () => addPanel(true), panelRen: () => renamePanel(), panelDel: () => deletePanel(),
    pageAdd: () => window.CSPages.addPage(), pageDup: () => window.CSPages.dupPage(S.pageId),
    pageRen: () => window.CSPages.renamePage(S.pageId), pageDel: () => window.CSPages.deletePage(S.pageId),
    delSel: () => (S.mode === "page" && window.CSPages ? window.CSPages.deleteSel() : deleteSel()),
    zoomIn: () => zoomBy(1.2), zoomOut: () => zoomBy(1 / 1.2), fit, minimap: () => toggleMinimap(),
    resetLayout: () => { LS.set("layersH", 0); if (window.CSSidebar) CSSidebar.reset(); layoutSide(); resize(); },
    // the user manual opens in its own tab (reused by later clicks), at a section
    docs: () => openDocs(""), docsStart: () => openDocs("1-getting-started"), docsKeys: () => openDocs("all-shortcuts"),
    docsLimits: () => openDocs("16-limitations"), docsTrouble: () => openDocs("17-troubleshooting"),
    setupCheck: () => window.CSSetup && CSSetup.open(),
  };
  function openDocs(section) { const w = window.open("/comic/docs" + (section ? "#" + section : ""), "comicStudioDocs"); if (w) w.focus(); }
  window.addEventListener("keydown", (e) => { if (e.key === "F1") { e.preventDefault(); openDocs(""); } });
  async function cleanRenders() {
    if (saveTimer && S.project) { storePanel(); await flushSave(); }
    const u = await api("/comic/api/renders/unused").catch((e) => ({ error: e.message }));
    if (u.error) return status("Could not check the renders: " + u.error);
    const mb = (u.bytes / 1048576).toFixed(1);
    if (!u.count) return alert(`No unused layer renders: all ${u.total} pictures in output/comic_studio/layers are used by a project (or are less than an hour old).`);
    if (!confirm(`${u.count} of ${u.total} layer pictures (${mb} MB) in output/comic_studio/layers are not used by any project` +
      ` (trash included; pictures from the last hour are skipped).\n\nDelete them? This cannot be undone.`)) return;
    const r = await postJson("/comic/api/renders/clean", {});
    status(`Deleted ${r.deleted} unused layer picture${r.deleted === 1 ? "" : "s"} (${(r.bytes / 1048576).toFixed(1)} MB).`);
  }
  const NO_PROJECT_OK = new Set(["cleanRenders", "projNew", "zoomIn", "zoomOut", "resetLayout", "docs", "docsStart", "docsKeys", "docsLimits", "docsTrouble", "setupCheck"]);
  document.querySelectorAll(".mdrop button[data-cmd]").forEach((b) => b.onclick = () => {
    closeMenus();
    if (!S.project && !NO_PROJECT_OK.has(b.dataset.cmd)) return status("No project open: start one with New project, or open a recent one.");
    CMD[b.dataset.cmd]();
  });
  $("mmClose").onclick = () => toggleMinimap(false);
  $("locUpdate").onclick = async () => {
    const { id, view, lighting } = S.loc;
    if (await exportLocAsset(id)) { await loadLocation(id, view, lighting); status("Location updated from Assets."); }
  };
  window.addEventListener("beforeunload", () => { if (saveTimer && S.project) { storePanel();
    navigator.sendBeacon && fetch(`/comic/api/project/${S.project.id}`, { method: "PUT", keepalive: true,
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: S.project.name, panels: S.project.panels, pages: S.project.pages || [] }) }); } });
  $("zoomIn").onclick = () => zoomBy(1.2);
  $("zoomOut").onclick = () => zoomBy(1 / 1.2);
  ["showSpots", "showRuler", "showHorizon", "showFloor"].forEach((id) => ($(id).onchange = draw));
  $("showObjects").onchange = () => { if ($("showObjects").checked && !objOn()) loadObjects(false, true); renderProps(); draw(); };
  $("showWalls").onchange = () => { if ($("showWalls").checked && !(S.walls && S.walls.key === wallKey())) loadWalls(); renderProps(); draw(); };
  $("loc").onchange = () => loadLocation($("loc").value);
  $("view").onchange = $("lighting").onchange = () => loadLocation($("loc").value, $("view").value, $("lighting").value);
  window.addEventListener("resize", () => { layoutSide(); resize(); });

  S.mode = "panel";
  window.CS = { S, $, api, status, hint, save, draw, fit, renderLayers, renderProps, runRecipe, renderLayer, pictureAsView, poseGallery, bwFields, wireBwFields, BW_DEF, poseFromPicture, charBox, figurePx, previewAngle, storePanel, setTool, ctx, reloadBank, resize, esc, renderPanelList, enableReorder, moveItem, renderFinish, layerIcon, layerKind, gizmoDraw };
  layoutSide(); toggleMinimap(mmOn); togglePanelList(LS.get("panelList", "1") === "1"); setTool("move");
  CS.ready = init().catch((e) => { status("error: " + e.message); console.error(e); });   // nav.js waits for it
})();
