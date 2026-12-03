// Comic Studio Create mode, center column: renders of the current asset (C2), training (C4 adds a card here).
(() => {
  "use strict";
  const C = window.CSCreate, $ = (id) => document.getElementById(id);
  const esc = (s) => C.esc(s);
  const clientId = "comic-create-" + Math.random().toString(36).slice(2);
  const MODES = {
    character: [["preview", "Full body"], ["turnaround", "Turnaround sheet"], ["face", "Face close-up"]],
    clothing: [["preview", "Worn"], ["flat", "Laid out"]],
    accessory: [["preview", "Close-up"]],
    item: [["preview", "Still life"]],
    location: [["preview", "Scenery"]],
    creature: [["preview", "Full body"]],
  };
  C.fresh = C.fresh || [];            // renders not kept yet: [{url, image, mode, seed, kind, id}]

  async function runJob(recipe, body, onMsg) {
    const rec = await C.send("POST", `/comic/api/recipe/${recipe}`, body);
    const pr = await fetch("/prompt", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: rec.prompt, client_id: clientId }) });
    const pj = await pr.json();
    if (!pr.ok || !pj.prompt_id) throw new Error(pj.error ? (pj.error.message || JSON.stringify(pj.error)) : "ComfyUI rejected the job");
    const t0 = Date.now();
    for (;;) {
      await new Promise((r) => setTimeout(r, 1500));
      const h = await C.api(`/history/${pj.prompt_id}`), e = h[pj.prompt_id];
      if (!e) {
        const q = await C.api("/queue");
        onMsg(`${q.queue_running.some((x) => x[1] === pj.prompt_id) ? "rendering" : "waiting in queue"} ${Math.round((Date.now() - t0) / 1000)}s`);
        continue;
      }
      if (e.status && e.status.status_str === "error") {
        const m = (e.status.messages || []).find((x) => x[0] === "execution_error");
        throw new Error(m ? `${m[1].node_type}: ${m[1].exception_message}` : "render failed");
      }
      const im = ((e.outputs[rec.output_node] || {}).images || [])[0];
      if (!im) throw new Error("finished without an image");
      return { image: im, url: `/view?filename=${encodeURIComponent(im.filename)}&subfolder=${encodeURIComponent(im.subfolder)}&type=${im.type}` };
    }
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
          role: f.mode, seed: f.seed, main: main && f.mode !== "variant", label: f.label });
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
      C.flash(`Panel location ready (${r.path}; lightings: ${r.lightings.join(", ")}; horizon ${Math.round(r.horizon * 100)}%). Reload the page to pick it.`);
    } catch (e) { C.flash(e.message, true); }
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
  const refCap = (r) => `${esc(r.role)}${r.label ? ": " + esc(r.label) : ""}${r.seed != null ? ", seed " + r.seed : ""}`;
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
        const i = C.fresh.indexOf(f), cap = `${esc(f.mode)}${f.label ? ": " + esc(f.label) : ""}, seed ${f.seed}`;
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
          (eye-level camera assumed); the floor is detected when Panel mode opens it.</p></div>` : ""}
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
    if (C.renderTrain) C.renderTrain($("crTrainCard"));
  };
})();
