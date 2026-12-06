// Comic Studio Create mode, center column: renders of the current asset (C2), training (C4 adds a card here).
(() => {
  "use strict";
  const C = window.CSCreate, $ = (id) => document.getElementById(id);
  const esc = (s) => C.esc(s);
  const MODES = {
    character: [["preview", "Full body"], ["turnaround", "Turnaround sheet"], ["face", "Face close-up"]],
    clothing: [["preview", "Worn"], ["flat", "Laid out"]],
    accessory: [["preview", "Close-up"]],
    item: [["preview", "Still life"]],
    location: [["preview", "Scenery"], ["pano", "360° panorama"]],
    creature: [["preview", "Full body"]],
  };
  C.fresh = C.fresh || [];            // renders not kept yet: [{url, image, mode, seed, kind, id}]

  async function runJob(recipe, body, onMsg) {
    const rec = await C.send("POST", `/comic/api/recipe/${recipe}`, body);
    const a = body && body.asset, label = (a && (a.name || a.id)) ? `${a.name || a.id}: ${recipe.replace(/^asset_/, "").replace(/_/g, " ")}` : recipe.replace(/_/g, " ");
    const e = await CSQueue.run(rec.prompt, { label, kind: recipe.replace(/_/g, " "), onMsg: onMsg || (() => {}) });
    const im = ((e.outputs[rec.output_node] || {}).images || [])[0];
    if (!im) throw new Error("finished without an image");
    return { image: im, url: CSQueue.view(im) };
  }
  C.runJob = runJob;

  async function render(mode) {
    const D = C.draft, seed = Math.floor(Math.random() * 1e9), key = mode;
    if (C.jobs[key]) return;
    C.jobs[key] = { msg: "starting..." }; C.renderCenter_();
    try {
      const r = await runJob("asset_render", { asset: { ...D, kind: C.kind }, mode, seed }, (m) => { C.jobs[key].msg = m; const el = $(`crJob_${key}`); if (el) el.textContent = m; });
      C.fresh.unshift({ ...r, mode, seed, kind: C.kind, id: D.id || null, name: D.name });
      C.fresh = C.fresh.slice(0, 8);
    } catch (e) { C.flash("Render failed: " + e.message, true); }
    delete C.jobs[key]; C.renderCenter_();
  }
  async function keep(list, main) {            // list of C.fresh entries; main only for a single one
    if (!list.length) return;
    if (!C.draft.id || C.dirty) { await C.saveDraft(); if (!C.draft.id) return; }
    try {
      for (const f of list) {
        C.draft = await C.send("POST", "/comic/api/asset_attach", { kind: C.kind, id: C.draft.id, image: { subfolder: f.image.subfolder, filename: f.image.filename },
          role: f.mode, seed: f.seed, main: main && !["variant", "pano"].includes(f.mode), label: f.label, ...(f.cam ? { cam: f.cam } : {}) });
        C.fresh.splice(C.fresh.indexOf(f), 1); C.freshSel.delete(f.url);
      }
      await C.loadAssets(); C.render();
      C.flash(list.length > 1 ? `Kept ${list.length} renders in the asset's references.` : "Kept in the asset's references.");
    } catch (e) { C.flash(e.message, true); await C.loadAssets(); C.render(); }
  }
  C.freshSel = C.freshSel || new Set();        // selected new renders (by url)
  async function setMain(file) {
    C.draft = await C.send("POST", "/comic/api/asset_main", { kind: C.kind, id: C.draft.id, file }); await C.loadAssets(); C.render();
  }
  async function togglePanels(cb) {            // "Use in panels" switch
    const D = C.draft;
    if (cb.checked) { await exportChar(); D.in_panels = true; }
    else {
      if (!confirm(`Remove "${D.name}" from Panel mode? Panels that already use it keep their rendered layers; the exported file moves to bank/assets/_trash.`)) { cb.checked = true; return; }
      try { await C.send("DELETE", `/comic/api/asset_export/${D.id}`); D.in_panels = false; C.flash(`"${D.name}" is no longer listed in Panel mode.`); }
      catch (e) { cb.checked = true; C.flash(e.message, true); }
    }
  }
  async function exportChar() {
    if (!C.draft.id || C.dirty) { await C.saveDraft(); if (!C.draft.id) return; }
    try { const r = await C.send("POST", `/comic/api/asset_export/${C.draft.id}`); C.flash(`Ready in Panel mode (${r.path}): it is in the character list (Place tool).`); }
    catch (e) { C.flash(e.message, true); }
  }

  function variantOptions() {
    const ix = C.idx.location || {}, out = [];
    for (const top of ["season", "time", "weather"]) {
      const g = ix[top] && ix[top].n; if (!g) continue;
      (g.children || []).forEach((c) => c.tags && out.push(`<option value="${esc(c.tags)}">${esc(g.label)}: ${esc(c.label)}</option>`));
    }
    return out.join("");
  }
  async function variant(tags, label) {
    if (C.jobs.variant) return;
    if (C.dirty) await C.saveDraft();
    const D = C.draft, seed = Math.floor(Math.random() * 1e9);
    C.jobs.variant = { msg: "starting..." }; C.renderCenter_();
    try {
      const r = await runJob("location_variant", { asset: { ...D, kind: "location" }, tags, seed }, (m) => { C.jobs.variant.msg = m; const el = $("crJob_variant"); if (el) el.textContent = m; });
      C.fresh.unshift({ ...r, mode: "variant", label: label.split(": ").pop().toLowerCase(), seed, kind: "location", id: D.id, name: D.name });
    } catch (e) { C.flash("Variant failed: " + e.message, true); }
    delete C.jobs.variant; C.renderCenter_();
  }
  async function depth() {
    if (C.jobs.depth) return;
    const D = C.draft;
    C.jobs.depth = { msg: "starting (the first run downloads the small depth model, ~100 MB)..." }; C.renderCenter_();
    try {
      const r = await runJob("asset_depth", { asset: { ...D, kind: "location" } }, (m) => { C.jobs.depth.msg = m; const el = $("crJob_depth"); if (el) el.textContent = m; });
      C.draft = await C.send("POST", "/comic/api/asset_attach", { kind: "location", id: D.id, image: r.image, role: "depth" });
      C.flash("Depth map kept (used for the horizon when exporting).");
    } catch (e) { C.flash("Depth map failed: " + e.message, true); }
    delete C.jobs.depth; C.render();
  }
  async function exportLoc() {
    if (C.dirty) await C.saveDraft();
    try {
      const r = await C.send("POST", `/comic/api/asset_export_location/${C.draft.id}`);
      C.flash(`Panel location ready (${r.path}; views: ${(r.views || ["main"]).join(", ")}; lightings: ${r.lightings.join(", ")}; horizon ${Math.round(r.horizon * 100)}%). Reload the page to pick it.`);
    } catch (e) { C.flash(e.message, true); }
  }

  // ---------- 360 panorama views (BACKLOG 45; server side pipeline/panorama.py) ----------
  // The kept panorama is shown through a live camera: drag = look around, wheel = zoom (field of view). "Make view"
  // cuts that framing on the server (same math) and restyles it with Illustrious; kept views become Panel views.
  const PANO_SHAPES = [["landscape", "Landscape 4:3", 4 / 3], ["wide", "Wide 16:9", 16 / 9], ["portrait", "Portrait 3:4", 3 / 4], ["square", "Square", 1]];
  C.panoCam = C.panoCam || {};               // per asset: {file, yaw, pitch, fov, aspect, name}
  const panoPix = {};                        // file url -> {w, h, data} (panorama pixels at 1024 x 512)
  function panoState(D) {
    const panos = (D.refs || []).filter((r) => r.role === "pano");
    if (!panos.length) return null;
    const st = C.panoCam[D.id] || (C.panoCam[D.id] = { yaw: 0, pitch: -8, fov: 80, aspect: "landscape", name: "", repaint: 0.6 });
    if (!panos.some((r) => r.file === st.file)) st.file = panos[panos.length - 1].file;
    return { st, panos };
  }
  function panoCard(D) {
    const ps = panoState(D);
    if (!ps) return `<h3 style="margin-top:12px">Panorama views</h3><p class="note">Render a <b>360° panorama</b> (Render card) and keep
      it: every wall of the place in one picture. Then look around it here and make views; they all show the same place.</p>`;
    const { st, panos } = ps, busy = !!C.jobs.pview;
    return `<h3 style="margin-top:12px">Panorama views</h3>
      ${panos.length > 1 ? `<div class="row"><span>Panorama</span><select id="pvFile">${panos.map((r) => `<option ${r.file === st.file ? "selected" : ""}>${esc(r.file)}</option>`).join("")}</select></div>` : ""}
      <canvas id="pvCanvas" class="pano-view" width="640" height="${Math.round(640 / PANO_SHAPES.find((s) => s[0] === st.aspect)[2])}"
        title="Drag to look around; mouse wheel to zoom"></canvas>
      <div class="kv" id="pvRead">${panoRead(st)}</div>
      <div class="row"><span>Shape</span><select id="pvShape">${PANO_SHAPES.map(([k, t]) => `<option value="${k}" ${k === st.aspect ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      <div class="row"><span>Repaint</span><span><input id="pvRepaint" class="num" inputmode="decimal" value="${st.repaint ?? 0.6}"
        title="How much of the view is repainted in the app's style: 0.6 default; lower (0.4-0.5) keeps the panorama's shapes closer but looks more like a photo; higher invents more"> <i class="note">0.6 default · lower = closer to the panorama</i></span></div>
      <div class="row"><span>View name</span><input id="pvName" placeholder="e.g. sofa, window, door" value="${esc(st.name)}"></div>
      <div class="btns"><button class="primary" id="pvGo" ${busy ? "disabled" : ""}>${busy ? "..." : "Make view"}</button>
        <button id="pvReset" title="Straight ahead, slightly down, normal lens">Reset camera</button></div>
      ${busy ? `<div class="note" id="crJob_pview">${esc(C.jobs.pview.msg)}</div>` : ""}
      <p class="note">Drag to look around, scroll to zoom. <b>Make view</b> cuts this framing and repaints it in the app's
        style (about 30 s); keep it under New renders. Kept views become views of the panel location (horizon and camera
        known exactly). The camera stands in the middle of the place: it can look anywhere but not walk around. A wide
        lens (over 90°) stretches the edges.</p>`;
  }
  const panoRead = (st) => `Direction <b>${Math.round(((st.yaw % 360) + 540) % 360 - 180)}°</b> · tilt <b>${Math.round(st.pitch)}°</b> · lens <b>${Math.round(st.fov)}°</b>`;
  function panoLoad(url) {
    if (panoPix[url]) return Promise.resolve(panoPix[url]);
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => {
        const w = 1024, h = 512, c = document.createElement("canvas"); c.width = w; c.height = h;
        const g = c.getContext("2d"); g.drawImage(im, 0, 0, w, h);
        res(panoPix[url] = { w, h, data: g.getImageData(0, 0, w, h).data });
      };
      im.onerror = () => rej(new Error("panorama not loaded")); im.src = url;
    });
  }
  function panoPaint(cv, P, st) {            // same projection as panorama.cut_view (yaw right +, pitch up +)
    const W = cv.width, H = cv.height, g = cv.getContext("2d"), out = g.createImageData(W, H), o = out.data;
    const f = (W / 2) / Math.tan(st.fov * Math.PI / 360), p = st.pitch * Math.PI / 180, y = st.yaw * Math.PI / 180;
    const cp = Math.cos(p), sp = Math.sin(p), cy = Math.cos(y), sy = Math.sin(y), TW = 2 * Math.PI;
    for (let j = 0; j < H; j++) {
      const vy = -(j - H / 2 + 0.5);
      for (let i = 0; i < W; i++) {
        const vx = i - W / 2 + 0.5, n = 1 / Math.hypot(vx, vy, f);
        const dx = vx * n, dy0 = vy * n, dz0 = f * n;
        const dy = dy0 * cp + dz0 * sp, dz = -dy0 * sp + dz0 * cp;           // pitch
        const ex = dx * cy + dz * sy, ez = -dx * sy + dz * cy;               // yaw
        const lon = Math.atan2(ex, ez), lat = Math.asin(Math.max(-1, Math.min(1, dy)));
        const u = Math.floor(((lon / TW + 0.5) * P.w) % P.w), v = Math.min(P.h - 1, Math.max(0, Math.floor((0.5 - lat / Math.PI) * P.h)));
        const s = (v * P.w + u) * 4, t = (j * W + i) * 4;
        o[t] = P.data[s]; o[t + 1] = P.data[s + 1]; o[t + 2] = P.data[s + 2]; o[t + 3] = 255;
      }
    }
    g.putImageData(out, 0, 0);
  }
  function wirePano(D) {
    const cv = $("pvCanvas"); if (!cv) return;
    const { st } = panoState(D), url = `/comic/api/asset_file/location/${D.id}/refs/${st.file}`;
    let P = null, raf = 0;
    const paint = () => { raf = 0; if (P) panoPaint(cv, P, st); const r = $("pvRead"); if (r) r.innerHTML = panoRead(st); };
    const later = () => { if (!raf) raf = requestAnimationFrame(paint); };
    panoLoad(url).then((x) => { P = x; paint(); }).catch((e) => C.flash(e.message, true));
    let drag = null;
    cv.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, yaw: st.yaw, pitch: st.pitch }; cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = (e) => {
      if (!drag) return;
      const k = st.fov / (cv.getBoundingClientRect().width || cv.width);   // degrees per screen pixel
      st.yaw = drag.yaw - (e.clientX - drag.x) * k;
      st.pitch = Math.max(-85, Math.min(85, drag.pitch + (e.clientY - drag.y) * k));
      later();
    };
    cv.onpointerup = () => { drag = null; };
    cv.onwheel = (e) => { e.preventDefault(); st.fov = Math.max(30, Math.min(120, st.fov + (e.deltaY > 0 ? 5 : -5))); later(); };
    if ($("pvFile")) $("pvFile").onchange = (e) => { st.file = e.target.value; C.renderCenter_(); };
    $("pvShape").onchange = (e) => { st.aspect = e.target.value; C.renderCenter_(); };
    $("pvName").oninput = (e) => { st.name = e.target.value; };
    $("pvRepaint").onchange = (e) => { const v = parseFloat(String(e.target.value).replace(",", ".")); st.repaint = isFinite(v) ? Math.min(0.85, Math.max(0.2, v)) : 0.6; e.target.value = st.repaint; };
    $("pvReset").onclick = () => { Object.assign(st, { yaw: 0, pitch: -8, fov: 80 }); paint(); };
    $("pvGo").onclick = () => panoMakeView(D, st);
  }
  async function panoMakeView(D, st) {
    if (C.jobs.pview) return;
    const cam = { yaw: +st.yaw.toFixed(2), pitch: +st.pitch.toFixed(2), fov: +st.fov.toFixed(2) }, label = (st.name || "").trim() || `view ${Math.round(((st.yaw % 360) + 360) % 360)}°`;
    C.jobs.pview = { msg: "cutting the view..." }; C.renderCenter_();
    try {
      const v = await C.send("POST", "/comic/api/pano_view", { id: D.id, file: st.file, ...cam, aspect: st.aspect });
      const seed = Math.floor(Math.random() * 1e9);
      const r = await runJob("pano_restyle", { asset: { ...D, kind: "location" }, image: v.image, seed, denoise: st.repaint ?? 0.6 },
        (m) => { C.jobs.pview.msg = m; const el = $("crJob_pview"); if (el) el.textContent = m; });
      C.fresh.unshift({ ...r, mode: "view", label, repaint: st.repaint ?? 0.6, seed, cam, kind: "location", id: D.id, name: D.name });
      st.name = "";
    } catch (e) { C.flash("View failed: " + e.message, true); }
    delete C.jobs.pview; C.renderCenter_();
  }

  // references: selection (kept per asset while it is open), delete one/many, drag to reorder
  async function refsCall(body) {
    const D = C.draft;
    try {
      const a = await C.send("POST", "/comic/api/asset_refs", { kind: C.kind, id: D.id, ...body });
      D.refs = a.refs; D.preview = a.preview; C.refSel.clear(); await C.loadAssets(); C.render();
    } catch (e) { C.flash(e.message, true); }
  }
  function deleteRefs(files) {
    if (!files.length) return;
    const main = files.includes(C.draft.preview) ? " This includes the main picture; the newest remaining one becomes main." : "";
    if (!confirm(`Delete ${files.length} reference${files.length > 1 ? "s" : ""}? The files move to bank/assets/_trash.${main}`)) return;
    refsCall({ delete: files });
  }
  // full-size viewer: overlay with previous/next (arrows), Esc or a click outside closes it
  function viewer(items, i) {
    let v = $("crView");
    if (!v) {
      v = document.createElement("div"); v.id = "crView";
      v.innerHTML = `<button class="vx" title="Close (Esc)">&#x2715;</button><button class="vp" title="Previous">&#x2039;</button>
        <figure><img><figcaption></figcaption></figure><button class="vn" title="Next">&#x203A;</button>`;
      document.body.appendChild(v);
      v.onclick = (e) => { if (e.target === v || e.target.classList.contains("vx")) close(); };
      window.addEventListener("keydown", (e) => {
        if (!v.classList.contains("on")) return;
        if (e.key === "Escape") close(); else if (e.key === "ArrowLeft") v.querySelector(".vp").click(); else if (e.key === "ArrowRight") v.querySelector(".vn").click();
      });
    }
    function close() { v.classList.remove("on"); }
    const show = () => { v.querySelector("img").src = items[i].url; v.querySelector("figcaption").innerHTML = items[i].cap + ` <span class="note">${i + 1} / ${items.length}</span>`; };
    v.querySelector(".vp").onclick = () => { i = (i - 1 + items.length) % items.length; show(); };
    v.querySelector(".vn").onclick = () => { i = (i + 1) % items.length; show(); };
    v.querySelector(".vp").style.display = v.querySelector(".vn").style.display = items.length > 1 ? "" : "none";
    show(); v.classList.add("on");
  }
  C.viewer = viewer;
  const CHECK = `<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
  const refCap = (r) => `${esc(r.role === "pano" ? "360° panorama" : r.role)}${r.label ? ": " + esc(r.label) : ""}${r.seed != null ? ", seed " + r.seed : ""}`;
  function wireRefs(el) {
    const box = el.querySelector("#crRefs"); if (!box) return;
    const D = C.draft, sel = C.refSel, shown = D.refs.slice().reverse();
    box.querySelectorAll(".cr-ref").forEach((f) => f.onclick = (e) => {      // click = viewer; the checkbox selects
      const a = (e.target.closest("button[data-ra]") || {}).dataset, file = f.dataset.file;
      if (a && a.ra) {
        if (a.ra === "edit") return C.editInCreate();
        if (a.ra === "quick") return C.quickEdit(true);
        if (a.ra === "main") return setMain(file);
        if (a.ra === "del") return deleteRefs([file]);
        return;
      }
      if (e.target.closest(".rchk")) { sel.has(file) ? sel.delete(file) : sel.add(file); return C.renderCenter_(); }
      viewer(shown.map((r) => ({ url: `/comic/api/asset_file/${C.kind}/${D.id}/refs/${r.file}`, cap: refCap(r) })), shown.findIndex((r) => r.file === file));
    });
    $("crRefGrid").onclick = () => { localStorage.setItem("comicStudio.refView", "grid"); C.renderCenter_(); };
    $("crRefList").onclick = () => { localStorage.setItem("comicStudio.refView", "list"); C.renderCenter_(); };
    $("crRefAll").onclick = () => { if (sel.size === D.refs.length) sel.clear(); else D.refs.forEach((r) => sel.add(r.file)); C.renderCenter_(); };
    $("crRefDel").onclick = () => deleteRefs([...sel]);
    let from = null;
    const figs = [...box.querySelectorAll(".cr-ref")];
    const clear = () => figs.forEach((f) => f.classList.remove("drop-before", "drop-after"));
    const after = (f, e) => { const r = f.getBoundingClientRect(); return e.clientX > r.left + r.width / 2; };
    figs.forEach((f, i) => {
      f.ondragstart = (e) => { from = i; f.classList.add("dragsrc"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", f.dataset.file); };
      f.ondragend = () => { from = null; f.classList.remove("dragsrc"); clear(); };
      f.ondragover = (e) => { if (from === null) return; e.preventDefault(); clear(); f.classList.add(after(f, e) ? "drop-after" : "drop-before"); };
      f.ondrop = (e) => {
        e.preventDefault(); if (from === null) return;
        let to = i + (after(f, e) ? 1 : 0); if (from < to) to--;
        const fr = from; from = null; clear(); if (to === fr) return;
        const shown = figs.map((x) => x.dataset.file); const [m] = shown.splice(fr, 1); shown.splice(to, 0, m);
        refsCall({ order: shown.reverse() });          // shown newest first; stored oldest first
      };
    });
  }

  C.renderCenter = (el) => {
    const D = C.draft, k = C.kind, refs = D.refs || [];
    if (C.refSelFor !== `${k}/${D.id}`) { C.refSel = new Set(); C.refSelFor = `${k}/${D.id}`; }
    const sel = C.refSel, rv = localStorage.getItem("comicStudio.refView") === "list" ? "list" : "grid";
    for (const f of [...sel]) if (!refs.some((r) => r.file === f)) sel.delete(f);
    const fresh = C.fresh.filter((f) => f.kind === k && (f.id === (D.id || null)));
    for (const u of [...C.freshSel]) if (!fresh.some((f) => f.url === u)) C.freshSel.delete(u);
    const fsel = fresh.filter((f) => C.freshSel.has(f.url));
    // one card for new renders and references: click = full-size viewer, the checkbox (top left) selects
    const card = (o) => `<figure class="cr-ref ${o.cls || ""} ${o.picked ? "picked" : ""}" ${o.attrs} title="Click to view full size">
      <span class="rchk" title="Select">${o.picked ? "&#x2713;" : ""}</span>
      <img src="${o.url}" data-dim draggable="false">
      <figcaption>${rv === "list" ? `<div class="rinfo"><div class="rt"><b>${o.cap}</b></div>${o.info || ""}<span class="rctl">${o.ctl}</span></div>` : `<div class="rt">${o.cap}</div><span class="rctl">${o.ctl}</span>`}</figcaption></figure>`;
    el.innerHTML = `
      <div id="crTrainCard"></div>
      <div class="cr-card"><h3>Render ${esc(D.name || "this draft")}</h3>
        ${k === "clothing" ? `<div class="row"><span>Shown on</span><select id="crModel">${["female", "male"].map((m) =>
          `<option ${m === (D.model || "female") ? "selected" : ""}>${m}</option>`).join("")}</select></div>` : ""}
        <div class="btns">${MODES[k].map(([m, lab]) => `<button data-m="${m}" ${C.jobs[m] ? "disabled" : ""}>${C.jobs[m] ? "..." : lab}</button>`).join("")}
          ${k === "character" ? `<label class="cr-switch" title="${D.id ? "On: Panel mode lists this character (kept in step when you save). Off: removed from Panel mode." : "Save the character first"}">
            <input type="checkbox" id="crExport" ${D.in_panels ? "checked" : ""} ${D.id ? "" : "disabled"}><span class="knob"></span>Use in panels</label>` : ""}</div>
        ${Object.entries(C.jobs).map(([m, j]) => `<div class="note" id="crJob_${m}">${esc(j.msg)}</div>`).join("")}
        <p class="note">${k === "character" ? "Full body uses the standing guide pose; left/right details are painted into that limb afterwards. Characters wear a plain base layer until clothing is added (switch: Quick edit > Details > Base layer)." :
          k === "clothing" ? "Worn = on a plain model; Laid out = the piece alone. Keep the best ones: they become the training set." :
          "Keep the renders you like; they are the references and the training set."}</p>
      ${fresh.length ? `<hr class="cr-sep"><h3 class="cr-refhead">New renders (${fresh.length})<span class="grow"></span>
        <button class="mini" id="crFreshAll">${fsel.length === fresh.length ? "Select none" : "Select all"}</button>
        <button class="mini" id="crFreshKeep" ${fsel.length ? "" : "disabled"}>Keep selected${fsel.length ? ` (${fsel.length})` : ""}</button>
        <button class="mini danger" id="crFreshDrop" ${fsel.length ? "" : "disabled"}>Discard selected${fsel.length ? ` (${fsel.length})` : ""}</button></h3>
        <div class="cr-imgs ${rv} cr-freshs" id="crFresh">${fresh.map((f) => {
        const i = C.fresh.indexOf(f), cap = `${esc(f.mode)}${f.label ? ": " + esc(f.label) : ""}${f.repaint != null ? ", repaint " + f.repaint : ""}, seed ${f.seed}`;
        return card({ url: f.url, picked: C.freshSel.has(f.url), attrs: `data-fi="${i}"`, cap: cap + ' <i class="tag new">new</i>',
          info: `<div class="kv">not kept yet</div><div class="kv dim"></div>`,
          ctl: `<button data-keep="${i}" class="ok" title="Keep (add to references)">${CHECK}</button>
            <button data-keepmain="${i}" title="Keep as main">${C.IC.main}</button>
            <button data-drop="${i}" class="del" title="Discard">${C.IC.del}</button>` });
      }).join("")}</div>` : ""}
      <hr class="cr-sep"><h3 class="cr-refhead">References (${refs.length})<span class="grow"></span>
        ${refs.length ? `<span class="seg cr-viewseg"><button id="crRefGrid" class="${rv === "grid" ? "active" : ""}" title="Grid view">${C.IC.grid}</button><button id="crRefList" class="${rv === "list" ? "active" : ""}" title="List view">${C.IC.list}</button></span>
          <button class="mini" id="crRefAll">${sel.size === refs.length ? "Select none" : "Select all"}</button>
          <button class="mini danger" id="crRefDel" ${sel.size ? "" : "disabled"}>Delete selected${sel.size ? ` (${sel.size})` : ""}</button>` : ""}</h3>
        ${refs.length ? `<div class="cr-imgs ${rv}" id="crRefs">${refs.slice().reverse().map((r) => {
          const u = `/comic/api/asset_file/${k}/${D.id}/refs/${r.file}`, isMain = r.file === D.preview;
          return card({ url: u, picked: sel.has(r.file), cls: isMain ? "main" : "", attrs: `draggable="true" data-file="${r.file}"`,
            cap: refCap(r) + (isMain ? ' <i class="tag main">main</i>' : ""),
            info: `<div class="kv">${esc(r.file)}</div><div class="kv dim"></div>${r.t ? `<div class="kv">${esc(r.t)}</div>` : ""}`,
            ctl: `<button data-ra="edit" title="Edit (Create tab)">${C.IC.edit}</button><button data-ra="quick" title="Quick edit (sidebar)">${C.IC.quick}</button>
              <button data-ra="main" title="${isMain ? "This is the main picture" : "Set as main"}" ${isMain ? "disabled" : ""}>${C.IC.main}</button>
              <button data-ra="del" class="del" title="Delete">${C.IC.del}</button>` });
        }).join("")}</div><p class="note">Click a picture to view it full size; the checkbox selects it. Drag to reorder (newest first). Deleted files move to bank/assets/_trash.</p>` : `<p class="note">Kept renders show up here.</p>`}
      </div>
      ${k === "location" ? `<div class="cr-card"><h3>Location tools</h3>
        <div class="row"><span>Variant</span><span><select id="crVar">${variantOptions()}</select>
          <button id="crVarGo" ${C.jobs.variant || !D.preview ? "disabled" : ""}>${C.jobs.variant ? "..." : "Make variant"}</button></span></div>
        <div class="btns"><button id="crDepth" ${C.jobs.depth || !D.preview ? "disabled" : ""}>${C.jobs.depth ? "..." : "Depth map"}</button>
          <button id="crLocExport" ${!D.preview ? "disabled" : ""} title="Plate (+ kept variants as lightings), scale spots and floor for Panel mode">Use as panel location</button></div>
        ${["variant", "depth"].filter((m) => C.jobs[m]).map((m) => `<div class="note" id="crJob_${m}">${esc(C.jobs[m].msg)}</div>`).join("")}
        <p class="note">Variants repaint the main render with another time, weather or season while the lineart keeps the place.
          Kept variants become the lightings of the panel location. The depth map sets the horizon for the scale
          (eye-level camera assumed); the floor is detected when Panel mode opens it.</p>
        ${panoCard(D)}</div>` : ""}
`;
    el.querySelectorAll("[data-m]").forEach((b) => b.onclick = () => render(b.dataset.m));
    el.querySelectorAll("[data-main]").forEach((b) => b.onclick = () => setMain(b.dataset.main));
    wireRefs(el);
    const fbox = $("crFresh");                  // new renders: same card as the references
    if (fbox) {
      fbox.querySelectorAll(".cr-ref").forEach((f) => f.onclick = (e) => {
        const it = C.fresh[+f.dataset.fi], b = e.target.closest("button");
        if (!it) return;
        if (b) {
          if (b.dataset.keep != null) return keep([it], false);
          if (b.dataset.keepmain != null) return keep([it], true);
          if (b.dataset.drop != null) { C.fresh.splice(C.fresh.indexOf(it), 1); C.freshSel.delete(it.url); return C.renderCenter_(); }
          return;
        }
        if (e.target.closest(".rchk")) { C.freshSel.has(it.url) ? C.freshSel.delete(it.url) : C.freshSel.add(it.url); return C.renderCenter_(); }
        viewer(fresh.map((x) => ({ url: x.url, cap: `new render: ${esc(x.mode)}, seed ${x.seed}` })), fresh.indexOf(it));
      });
      $("crFreshAll").onclick = () => { if (fsel.length === fresh.length) fresh.forEach((f) => C.freshSel.delete(f.url)); else fresh.forEach((f) => C.freshSel.add(f.url)); C.renderCenter_(); };
      $("crFreshKeep").onclick = () => keep(fsel, false);
      $("crFreshDrop").onclick = () => { if (!confirm(`Discard ${fsel.length} new render${fsel.length > 1 ? "s" : ""}? They stay in the output folder.`)) return;
        fsel.forEach((f) => { C.fresh.splice(C.fresh.indexOf(f), 1); C.freshSel.delete(f.url); }); C.renderCenter_(); };
    }
    el.querySelectorAll(".cr-ref img[data-dim]").forEach((im) => { const s = () => { const t = im.closest(".cr-ref").querySelector(".dim"); if (t) t.textContent = `${im.naturalWidth} x ${im.naturalHeight} px`; };
      im.complete ? s() : (im.onload = s); });
    if ($("crModel")) $("crModel").onchange = (e) => { D.model = e.target.value; C.dirty = true; };
    if ($("crExport")) $("crExport").onchange = (e) => togglePanels(e.target);
    if ($("crVarGo")) $("crVarGo").onclick = () => variant($("crVar").value, $("crVar").selectedOptions[0].textContent);
    if ($("crDepth")) $("crDepth").onclick = depth;
    if ($("crLocExport")) $("crLocExport").onclick = exportLoc;
    if (k === "location" && D.id) wirePano(D);
    if (C.renderTrain) C.renderTrain($("crTrainCard"));
  };
})();
