// Comic Studio: Create mode (creator library). Option trees from bank/taxonomy (Danbooru tag groups + curated +
// user overlay), assets in bank/assets/<kind>/<id>. See docs/creator_design.md.
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const api = (p, opt) => fetch(p, opt).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `${p}: ${r.status}`); return j; });
  const send = (method, p, body) => api(p, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const fmt = (n) => n == null ? "" : n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "k" : String(n);
  const KIND_LABEL = { character: "Character", clothing: "Clothing", accessory: "Accessory", item: "Item", location: "Location", creature: "Creature", pose: "Pose" };
  const IC = {                                 // small stroke icons (no icon library)
    edit: `<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/></svg>`,
    quick: `<svg viewBox="0 0 24 24"><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg>`,
    view: `<svg viewBox="0 0 24 24"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>`,
    main: `<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>`,
    del: `<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>`,
    grid: `<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/></svg>`,
    list: `<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="5" height="4" rx="1"/><rect x="3.5" y="10" width="5" height="4" rx="1"/><rect x="3.5" y="15.5" width="5" height="4" rx="1"/><path d="M11 6.5h9.5M11 12h9.5M11 17.5h9.5"/></svg>`,
  };

  // Library sections (left sidebar); Items groups clothing, accessories and objects
  const SECTIONS = { characters: ["Characters", ["character"]], locations: ["Locations", ["location"]],
                     items: ["Items", ["clothing", "accessory", "item"]], creatures: ["Creatures", ["creature"]],
                     poses: ["Poses", ["pose"]] };            // Poses: create_poses.js (pose library + catalog review)
  const ITEM_LABEL = { clothing: "Clothing", accessory: "Accessories", item: "Objects" };
  const sectionOf = (k) => Object.keys(SECTIONS).find((s) => SECTIONS[s][1].includes(k)) || "characters";
  const DOM_LABEL = { creatures: "Creatures", body: "Body", face: "Face", hair: "Hair", clothing: "Clothing", accessories: "Accessories", items: "Items", location: "Location" };

  const C = {
    kind: "character", dom: "body", kinds: null, trees: {}, idx: {}, assets: [], allAssets: [],
    draft: null, dirty: false, open: new Set(JSON.parse(localStorage.getItem("comicStudio.createOpen") || "[]")),
    q: "", showHidden: false, prompt: null, jobs: {}, aq: "",
    rtab: localStorage.getItem("comicStudio.createTab") || "details", rside: false,   // quick-edit sidebar: closed by default
  };
  window.CSCreate = C; C.IC = IC;

  // ---------------------------------------------------------------- mode switch
  function enter() {
    if (window.CS && CS.storePanel) CS.storePanel();
    document.body.classList.add("create-mode");
    ["modePanel", "modePage"].forEach((id) => $(id).classList.remove("active"));
    $("modeCreate").classList.add("active");
    if (!C.kinds) init(); else render();
  }
  // Assets sub-sections: Library (the asset browser/editor) and Create (new step-by-step creator, empty for now)
  function setSub(sub) {
    document.body.classList.toggle("as-create", sub === "create");
    $("asLib").classList.toggle("active", sub !== "create"); $("asCreate").classList.toggle("active", sub === "create");
    try { localStorage.setItem("comicStudio.assetsSub", sub); } catch (e) { /* ignore */ }
  }
  $("asLib").onclick = () => setSub("library");
  $("asCreate").onclick = () => setSub("create");
  try { setSub(localStorage.getItem("comicStudio.assetsSub") || "library"); } catch (e) { setSub("library"); }
  function leave() {                       // back to Panel/Page: pick up characters and locations exported meanwhile
    document.body.classList.remove("create-mode"); $("modeCreate").classList.remove("active");
    if (window.CS && CS.reloadBank) { CS.resize(); CS.fit(); CS.reloadBank().then(() => CS.draw()).catch(() => {}); }
  }

  async function init() {
    $("create").innerHTML = `<div class="cr-load">Loading the option library...</div>`;
    const t = await api("/comic/api/taxonomy");
    C.kinds = t.kinds;
    await loadAssets();
    if (!C.draft) newDraft();
    await ensureTree(C.dom);
    render();
  }
  async function loadAssets() {
    C.allAssets = await api("/comic/api/assets"); C.assets = C.allAssets.filter((a) => a.kind === C.kind);
    if (C.kind === "character") C.importable = await api("/comic/api/asset_importable").catch(() => []);
  }
  async function ensureTree(dom, force) {
    if (C.trees[dom] && !force) return;
    const t = await api(`/comic/api/taxonomy/${dom}${C.showHidden ? "?hidden=1" : ""}`);
    C.trees[dom] = t;
    const idx = {};
    const walk = (ns, pid) => ns.forEach((n) => { idx[n.id] = { n, pid }; walk(n.children || [], n.id); });
    walk(t.nodes, null);
    C.idx[dom] = idx;
  }

  // ---------------------------------------------------------------- draft
  function newDraft(kind) {
    C.kind = kind || C.kind;
    C.draft = { kind: C.kind, name: "", picks: [], wear: [], extra_tags: "", extra_neg: "", notes: "",
      ...(C.kind === "character" ? { height_m: 1.7, base_layer: true } : {}) };
    C.dom = C.kinds[C.kind][0]; C.dirty = false; C.prompt = null; refreshPrompt();
  }
  const picked = (d, id) => C.draft.picks.find((p) => p.d === d && p.id === id);
  const gender = () => { const g = C.draft.picks.find((p) => p.d === "body" && (p.id === "male" || p.id === "female" || p.id === "other")); return g && g.id; };
  const visible = (n) => { const g = gender(); if (!g) return true;          // options for other genders hide once one is picked
    return (!n.when || !n.when.gender || n.when.gender === g) && (!n.genders || n.genders.includes(g)); };
  function togglePick(d, id) {
    const ix = C.idx[d], e = ix && ix[id]; if (!e) return;
    if (picked(d, id)) C.draft.picks = C.draft.picks.filter((p) => !(p.d === d && p.id === id));
    else {
      const par = e.pid && ix[e.pid].n;
      if (par && par.pick === "one") {                                   // exclusive group: drop the siblings
        const sib = new Set((par.children || []).map((c) => c.id));
        C.draft.picks = C.draft.picks.filter((p) => !(p.d === d && sib.has(p.id)));
      } else if (!par) {                                                  // top-level curated group like Gender
        const g = C.trees[d].nodes.find((x) => (x.children || []).some((c) => c.id === id));
        if (g && g.pick === "one") { const sib = new Set(g.children.map((c) => c.id)); C.draft.picks = C.draft.picks.filter((p) => !(p.d === d && sib.has(p.id))); }
      }
      C.draft.picks.push({ d, id, ...(e.n.side ? { side: "both" } : {}) });
    }
    changed();
  }
  function changed() { C.dirty = true; renderDraft(); renderTree(); refreshPrompt(); }
  let pt = null;
  function refreshPrompt() {
    clearTimeout(pt);
    pt = setTimeout(async () => {
      try { C.prompt = await send("POST", "/comic/api/asset_prompt", C.draft); } catch (e) { C.prompt = { pos: "", neg: "", error: e.message }; }
      renderPrompt();
    }, 250);
  }
  async function openAsset(kind, id) {
    if (C.dirty && !confirm("Discard the unsaved changes of this draft?")) return;
    C.draft = await api(`/comic/api/asset/${kind}/${id}`); C.kind = kind; C.dom = C.kinds[kind][0]; C.dirty = false;
    C.draft.picks = C.draft.picks || []; C.draft.wear = C.draft.wear || [];
    await Promise.all([C.dom, ...new Set(C.draft.picks.map((p) => p.d))].map((d) => ensureTree(d)));   // chip labels
    render(); refreshPrompt();
  }
  async function saveDraft() {
    if (!C.draft.name) { const n = prompt(`Name of this ${KIND_LABEL[C.kind].toLowerCase()}:`); if (!n) return; C.draft.name = n; }
    try {
      C.draft = await send("PUT", `/comic/api/asset/${C.kind}`, C.draft); C.dirty = false;
      await loadAssets(); render(); flash(`Saved "${C.draft.name}".`);
    } catch (e) { flash("Save failed: " + e.message, true); }
  }
  async function deleteDraft() {
    if (!C.draft.id) { newDraft(); render(); return; }
    if (!confirm(`Move "${C.draft.name}" to the bank's trash?`)) return;
    await send("DELETE", `/comic/api/asset/${C.kind}/${C.draft.id}`);
    await loadAssets(); newDraft(); render();
  }
  function duplicate() {
    const d = JSON.parse(JSON.stringify(C.draft)); delete d.id; delete d.lora; delete d.preview; delete d.refs; delete d.training;
    d.name = (d.name || "Untitled") + " copy"; C.draft = d; C.dirty = true; C.rside = true; render(); refreshPrompt();
  }
  function flash(t, bad) { const el = $("crMsg"); if (el) { el.textContent = t; el.className = "cr-msg" + (bad ? " bad" : ""); } if (window.CS) CS.status(t); }

  // ---------------------------------------------------------------- user options (overlay)
  async function userEdit(d, body) {
    try { await send("POST", `/comic/api/taxonomy/${d}/user`, body); await ensureTree(d, true); renderTree(); refreshPrompt(); }
    catch (e) { flash(e.message, true); }
  }
  function addOption(d, parent) {
    const label = prompt(`New option${parent ? ` under "${C.idx[d][parent].n.label}"` : ""}: name`); if (!label) return;
    const tags = prompt("Tags it adds to the prompt (comma separated; leave empty for a group/folder):", label.toLowerCase());
    if (tags === null) return;
    const node = { label, tags };
    if (confirm("Can it be applied to the left or right side separately (arm, leg, eye, ear...)?")) node.side = true;
    userEdit(d, { op: "add", parent: parent || null, node });
  }
  function editOption(d, id) {
    const n = C.idx[d][id].n;
    const label = prompt("Label:", n.label); if (label === null) return;
    const tags = prompt("Tags:", n.tags || ""); if (tags === null) return;
    userEdit(d, { op: "set", id, fields: { label, tags } });
  }

  // ---------------------------------------------------------------- rendering
  async function switchKind(k) {
    if (k === C.kind) return;
    if (C.dirty && !confirm("Discard the unsaved changes of this draft?")) return;
    if (k === "pose") { C.kind = "pose"; C.dirty = false; return render(); }
    newDraft(k); await loadAssets(); await ensureTree(C.dom); render();
  }
  function render() {
    const sec = sectionOf(C.kind), kinds = SECTIONS[sec][1], one = KIND_LABEL[C.kind].toLowerCase();
    const kindsBar = `<div class="cr-kinds">${Object.entries(SECTIONS).map(([s, [lab]]) => `<button data-s="${s}" class="${s === sec ? "active" : ""}">${lab}</button>`).join("")}</div>`;
    const wireKinds = () => document.querySelectorAll(".cr-kinds button").forEach((b) => b.onclick = () => {
      const s = b.dataset.s; if (s === sec) return;
      switchKind(SECTIONS[s][1][0]);
    });
    if (C.kind === "pose") return window.CSPoses.render($("create"), kindsBar, wireKinds);
    $("create").innerHTML = `
      <div class="cr-col cr-left">
        ${kindsBar}
        ${kinds.length > 1 ? `<div class="cr-sub">${kinds.map((k) => `<button data-k="${k}" class="${k === C.kind ? "active" : ""}">${ITEM_LABEL[k]}</button>`).join("")}</div>` : ""}
        <div class="cr-search"><input id="crAQ" placeholder="Search ${sec === "items" ? ITEM_LABEL[C.kind].toLowerCase() : SECTIONS[sec][0].toLowerCase()} by name..." value="${esc(C.aq)}">
          <button id="crNew" title="New ${one}">+ New</button></div>
        <div id="crAssetList" class="cr-list"></div>
      </div>
      <div class="cr-col cr-center" id="crCenter"></div>
      <div class="cr-col cr-right">
        <div class="cr-rtabs"><button data-t="details" class="${C.rtab === "details" ? "active" : ""}">Details</button><button data-t="options" class="${C.rtab === "options" ? "active" : ""}">Options</button>
          <button class="cr-rclose" id="crRClose" title="Close quick edit">&#x2715;</button></div>
        <div class="cr-rbody">
          <div class="cr-pane cr-details ${C.rtab === "details" ? "" : "hidden"}" id="crDraft"></div>
          <div class="cr-pane cr-options ${C.rtab === "options" ? "" : "hidden"}">
            <div class="cr-doms">${C.kinds[C.kind].map((d) => `<button data-d="${d}" class="${d === C.dom ? "active" : ""}">${DOM_LABEL[d]}</button>`).join("")}</div>
            <div class="cr-search"><input id="crQ" placeholder="Search ${DOM_LABEL[C.dom].toLowerCase()} options..." value="${esc(C.q)}">
              <button id="crAddTop" title="Add your own option at the top level">+</button></div>
            <div id="crTree" class="cr-tree"></div>
            <label class="chk cr-hid"><input type="checkbox" id="crHidden" ${C.showHidden ? "checked" : ""}> show hidden options</label>
          </div>
        </div>
        <div class="cr-rfoot">
          <h4>Prompt</h4><div id="crPrompt" class="cr-prompt"></div>
          <div class="btns"><button class="primary" id="crSave">Save</button><button id="crDup">Duplicate</button><button class="danger" id="crDel">Delete</button></div>
          <div id="crMsg" class="cr-msg"></div>
        </div>
      </div>`;
    wireKinds();
    document.querySelectorAll(".cr-sub button").forEach((b) => b.onclick = () => switchKind(b.dataset.k));
    document.querySelectorAll(".cr-rtabs button").forEach((b) => b.onclick = () => {
      C.rtab = b.dataset.t; localStorage.setItem("comicStudio.createTab", C.rtab);
      document.querySelectorAll(".cr-rtabs button").forEach((x) => x.classList.toggle("active", x === b));
      document.querySelector(".cr-details").classList.toggle("hidden", C.rtab !== "details");
      document.querySelector(".cr-options").classList.toggle("hidden", C.rtab !== "options");
    });
    document.querySelectorAll(".cr-doms button").forEach((b) => b.onclick = async () => { C.dom = b.dataset.d; await ensureTree(C.dom); render(); });
    $("crNew").onclick = () => { if (C.dirty && !confirm("Discard the unsaved changes of this draft?")) return; newDraft(); C.rside = true; C.rtab = "details"; render(); };
    let qt = null;
    $("crQ").oninput = (e) => { C.q = e.target.value; clearTimeout(qt); qt = setTimeout(renderTree, 150); };
    $("crAQ").oninput = (e) => { C.aq = e.target.value; renderAssets(); };
    $("crAddTop").onclick = () => addOption(C.dom, null);
    $("crHidden").onchange = async (e) => { C.showHidden = e.target.checked; C.trees = {}; await ensureTree(C.dom); renderTree(); };
    $("crSave").onclick = saveDraft; $("crDup").onclick = duplicate; $("crDel").onclick = deleteDraft;
    $("crRClose").onclick = () => quickEdit(false);
    $("create").classList.toggle("rside", C.rside);
    renderAssets(); renderTree(); renderDraft(); renderCenter(); renderPrompt();
  }

  function renderAssets() {
    const el = $("crAssetList"); if (!el) return;
    const q = C.aq.trim().toLowerCase(), list = C.assets.filter((a) => !q || (a.name || a.id).toLowerCase().includes(q));
    el.innerHTML = list.length ? list.map((a) => `
      <div class="cr-asset ${C.draft && a.id === C.draft.id ? "sel" : ""}" data-id="${a.id}" title="${esc(a.name)}">
        <span class="thumb" style="${a.preview ? `background-image:url('/comic/api/asset_file/${a.kind}/${a.id}/refs/${a.preview}')` : ""}"></span>
        <span class="nm">${esc(a.name)}${a.base ? ' <i class="tag">base</i>' : ""}</span>${a.lora ? '<i class="tag lora">LoRA</i>' : ""}
        <span class="ac"><button data-a="edit" title="Edit (Create tab)">${IC.edit}</button><button data-a="quick" title="Quick edit (sidebar)">${IC.quick}</button><button data-a="dup" title="Duplicate">&#x29C9;</button><button data-a="del" class="del" title="Delete">${IC.del}</button></span>
      </div>`).join("")
      : `<p class="note">${C.assets.length ? "No name matches." : "None yet. Pick options (right sidebar, Options tab) and Save."}</p>`;
    if (C.kind === "character" && (C.importable || []).length) el.insertAdjacentHTML("beforeend", `
      <div class="cr-import"><div class="note">Hand-written Panel characters, not in Assets yet:</div>
        ${C.importable.map((c) => `<div class="row"><span>${esc(c.name)}</span><button class="mini" data-imp="${c.id}"
          title="Make it an editable Assets character (same id). Its Panel file is rebuilt from the asset; the original is kept as character.original.yaml${c.forms || c.items ? ". Its forms / items stay as they are in the Panel file" : ""}">Import</button></div>`).join("")}</div>`);
    el.querySelectorAll("[data-imp]").forEach((b) => b.onclick = async (e) => {
      e.stopPropagation(); b.disabled = true; b.textContent = "importing...";
      try { const a = await send("POST", `/comic/api/asset_import/${b.dataset.imp}`, {}); await loadAssets(); await openAsset("character", a.id); flash(`Imported "${a.name}". Check its outfits and prompt.`); }
      catch (err) { flash("Import failed: " + err.message, true); b.disabled = false; b.textContent = "Import"; }
    });
    el.querySelectorAll(".cr-asset").forEach((r) => r.onclick = async (e) => {
      const a = (e.target.closest("button[data-a]") || {}).dataset, id = r.dataset.id;
      if (a && a.a === "del") return deleteAsset(id);
      if (!C.draft || C.draft.id !== id) { await openAsset(C.kind, id); if (!C.draft || C.draft.id !== id) return; }
      if (a && a.a === "dup") { duplicate(); return quickEdit(true); }
      if (a && a.a === "quick") return quickEdit(true);
      if (a && a.a === "edit") return editInCreate();
    });
  }
  // quick edit = the right sidebar (Details/Options + prompt + Save); edit = the Create tab ("Editing - <name>")
  function quickEdit(on) {
    C.rside = on; $("create").classList.toggle("rside", on);
    if (on) { C.rtab = "details"; document.querySelectorAll(".cr-rtabs button[data-t]").forEach((x) => x.classList.toggle("active", x.dataset.t === "details"));
      document.querySelector(".cr-details").classList.remove("hidden"); document.querySelector(".cr-options").classList.add("hidden"); }
  }
  function editInCreate() {
    const D = C.draft; if (!D || !D.id) return;
    setSub("create");
    if (window.CSCreateNew) window.CSCreateNew.edit({ kind: C.kind, id: D.id, name: D.name,
      img: D.preview ? `/comic/api/asset_file/${C.kind}/${D.id}/refs/${D.preview}` : "" });
  }
  C.quickEdit = quickEdit; C.editInCreate = editInCreate;
  async function deleteAsset(id) {
    const a = C.assets.find((x) => x.id === id); if (!a) return;
    if (!confirm(`Move "${a.name}" to the bank's trash?`)) return;
    await send("DELETE", `/comic/api/asset/${C.kind}/${id}`);
    await loadAssets();
    if (C.draft && C.draft.id === id) newDraft();
    render();
  }

  function nodeRow(d, n, depth) {
    const has = (n.children || []).length, pk = n.tags != null && n.tags !== undefined && (n.tags !== "" || !has);
    const on = !!picked(d, n.id), open = C.open.has(d + ":" + n.id);
    return `<div class="cr-node ${on ? "on" : ""} ${n.hidden ? "hid" : ""}" data-id="${n.id}" style="padding-left:${6 + depth * 14}px">
      <span class="car">${has ? (open ? "&#x25BE;" : "&#x25B8;") : ""}</span>
      ${pk ? `<span class="mk">${on ? "&#x25C9;" : "&#x25CB;"}</span>` : `<span class="mk grp"></span>`}
      <span class="lb" title="${esc(n.tags || "")}">${esc(n.label)}${n.pick === "one" ? ' <i class="one">pick one</i>' : ""}${n.source === "user" ? ' <i class="usr">yours</i>' : ""}</span>
      <span class="ct">${fmt(n.count)}</span>
      <span class="ed"><a data-a="add" title="Add an option inside">+</a><a data-a="edit" title="Edit">&#x270E;</a><a data-a="${n.hidden ? "unhide" : "hide"}" title="${n.hidden ? "Unhide" : "Hide"}">${n.hidden ? "&#x21BA;" : "&#x2715;"}</a></span>
    </div>` + (has && open ? (n.children || []).filter(visible).map((c) => nodeRow(d, c, depth + 1)).join("") : "");
  }
  function renderTree() {
    const el = $("crTree"); if (!el || !C.trees[C.dom]) return;
    const d = C.dom, q = C.q.trim().toLowerCase();
    if (q) {
      const res = [];
      for (const [id, { n }] of Object.entries(C.idx[d])) {
        if (!visible(n)) continue;
        if ((n.label || "").toLowerCase().includes(q) || (n.tags || "").toLowerCase().includes(q)) res.push(n);
        if (res.length > 300) break;
      }
      res.sort((a, b) => ((b.label || "").toLowerCase().startsWith(q) - (a.label || "").toLowerCase().startsWith(q)) || ((b.count || 0) - (a.count || 0)));
      el.innerHTML = res.length ? res.slice(0, 150).map((n) => {
        const path = []; let p = C.idx[d][n.id].pid; while (p) { path.unshift(C.idx[d][p].n.label); p = C.idx[d][p].pid; }
        return nodeRow(d, { ...n, children: [] }, 0).replace('<span class="ct">', `<span class="path">${esc(path.join(" › "))}</span><span class="ct">`);
      }).join("") : `<p class="note">Nothing found. Use + to add it as your own option.</p>`;
    } else {
      // curated groups first; the big raw Danbooru groups in one folder (search still finds everything)
      const top = C.trees[d].nodes.filter(visible), cur = top.filter((n) => n.source !== "danbooru"), raw = top.filter((n) => n.source === "danbooru");
      const rawOpen = C.open.has(d + ":__raw");
      el.innerHTML = cur.map((n) => nodeRow(d, n, 0)).join("") + (raw.length ? `<div class="cr-rawfold" style="padding:4px 6px;cursor:pointer;opacity:.85">
        <span class="car">${rawOpen ? "&#x25BE;" : "&#x25B8;"}</span> <b>More: Danbooru tag groups</b> <span class="note">(${raw.length} groups, every tag people use)</span></div>` +
        (rawOpen ? raw.map((n) => nodeRow(d, n, 1)).join("") : "") : "");
      const rf = el.querySelector(".cr-rawfold");
      if (rf) rf.onclick = () => { rawOpen ? C.open.delete(d + ":__raw") : C.open.add(d + ":__raw");
        localStorage.setItem("comicStudio.createOpen", JSON.stringify([...C.open].slice(-300))); renderTree(); };
    }
    el.querySelectorAll(".cr-node").forEach((r) => r.onclick = (e) => {
      const id = r.dataset.id, a = e.target.dataset.a, n = C.idx[d][id].n;
      if (a === "add") return addOption(d, id);
      if (a === "edit") return editOption(d, id);
      if (a === "hide") return confirm(`Hide "${n.label}" from the lists? (Show hidden options to bring it back.)`) && userEdit(d, { op: "hide", id });
      if (a === "unhide") return userEdit(d, { op: "unhide", id });
      const key = d + ":" + id, has = (n.children || []).length && !q;
      const pickable = n.tags != null && (n.tags !== "" || !(n.children || []).length);
      if (has && (e.target.classList.contains("car") || !pickable)) {      // caret (or a plain folder): expand
        C.open.has(key) ? C.open.delete(key) : C.open.add(key);
        localStorage.setItem("comicStudio.createOpen", JSON.stringify([...C.open].slice(-300)));
        return renderTree();
      }
      if (pickable) togglePick(d, id);
    });
  }

  function renderDraft() {
    const el = $("crDraft"); if (!el) return;
    const D = C.draft, isChar = C.kind === "character";
    const byDom = {};
    D.picks.forEach((p) => (byDom[p.d] = byDom[p.d] || []).push(p));
    const wearable = C.allAssets.filter((a) => ["clothing", "accessory", "item"].includes(a.kind));
    el.innerHTML = `
      <div class="cr-head"><b>${D.id ? esc(D.name) : "New " + KIND_LABEL[C.kind].toLowerCase()}</b>${C.dirty ? '<i class="tag">unsaved</i>' : ""}</div>
      <div class="row"><span>Name</span><input id="crName" value="${esc(D.name)}" placeholder="e.g. ${isChar ? "Mara Voss" : C.kind === "item" ? "Grandfather's flask" : "Black trench coat"}"></div>
      ${["clothing", "accessory", "item"].includes(C.kind) ? `<div class="row"><span>Color</span><input id="crColor" value="${esc(D.color || "")}" placeholder="e.g. black, navy blue, gold"></div>` : ""}
      ${C.kind === "location" ? `<div class="row"><span>Aspect</span><select id="crAspect">${["portrait", "landscape", "square", "wide", "tall"].map((x) =>
        `<option ${x === (D.aspect || "portrait") ? "selected" : ""}>${x}</option>`).join("")}</select></div>` : ""}
      ${isChar ? `<div class="row"><span>Height</span><span><input class="num" inputmode="decimal" step="0.01" id="crH" value="${D.height_m || 1.7}"> m</span></div>
        <div class="row"><span>Base layer</span><label class="chk"><input type="checkbox" id="crBase" ${D.base_layer !== false ? "checked" : ""}> plain underwear when nothing is worn</label></div>` : ""}
      <h4>Chosen options</h4>
      ${Object.keys(byDom).length ? Object.entries(byDom).map(([d, ps]) => `<div class="cr-chips"><span class="dl">${DOM_LABEL[d] || d}</span>${ps.map((p) => {
        const e = C.idx[d] && C.idx[d][p.id]; const n = e ? e.n : { label: p.id };
        return `<span class="chip" data-d="${d}" data-id="${p.id}">${esc(n.label)}${p.side ? `<select data-side>${["both", "left", "right"].map((s) => `<option ${s === p.side ? "selected" : ""}>${s}</option>`).join("")}</select>` : ""}<a data-x>&#x2715;</a></span>`;
      }).join("")}</div>`).join("") : `<p class="note">Pick options in the Options tab.</p>`}
      ${isChar ? `<h4>Wears / carries</h4>
        <div class="cr-chips">${(D.wear || []).map((w, i) => { const a = C.allAssets.find((x) => x.kind === w.kind && x.id === w.id);
          const slot = a && a.slot ? a.slot : w.kind;
          const clash = a && a.slot && a.slot !== "other" && D.wear.some((v, j) => j !== i && (C.allAssets.find((x) => x.kind === v.kind && x.id === v.id) || {}).slot === a.slot);
          return `<span class="chip ${clash ? "clash" : ""}" data-w="${i}" title="${clash ? "Another piece uses the same slot" : ""}">${esc(a ? a.name : w.id)} <i class="tag">${esc(slot)}</i>${w.kind === "item" ? `<label class="chk" title="Held in hand"><input type="checkbox" data-held ${w.held !== false ? "checked" : ""}>held</label>` : ""}<a data-wx>&#x2715;</a></span>`; }).join("") || '<span class="note">nothing from the library yet</span>'}</div>
        ${wearable.length ? `<div class="row"><span>Add</span><select id="crWear"><option value="">choose a saved piece...</option>${wearable.map((a) => `<option value="${a.kind}/${a.id}">${KIND_LABEL[a.kind]}: ${esc(a.name)}</option>`).join("")}</select></div>` : `<p class="note">Saved clothing, accessories and items can be worn here.</p>`}` : ""}
      ${isChar ? outfitsHtml(D) : ""}
      <h4>Extra</h4>
      <div class="row"><span>Tags</span><input id="crTags" value="${esc(D.extra_tags)}" placeholder="anything not in the lists"></div>
      ${isChar ? `<div class="row"><span>Description</span><textarea id="crNat" rows="3" placeholder="natural-language description for the edit / compose steps (empty = built from the options)">${esc(D.identity_natural || "")}</textarea></div>
      <div class="row"><span>Face detail</span><input id="crDet" value="${esc(D.detailer_tags || "")}" placeholder="tags for the face / hand re-detail pass (empty = the identity tags)"></div>` : ""}
      <div class="row"><span>Negative</span><input id="crNeg" value="${esc(D.extra_neg)}"></div>
      <div class="row"><span>Notes</span><input id="crNotes" value="${esc(D.notes)}"></div>
`;
    if ($("crDel")) $("crDel").textContent = D.id ? "Delete" : "Clear";
    const upd = (f) => (e) => { f(e.target); C.dirty = true; refreshPrompt(); const h = el.querySelector(".cr-head"); if (h && !h.querySelector(".tag")) h.insertAdjacentHTML("beforeend", '<i class="tag">unsaved</i>'); };
    $("crName").oninput = upd((t) => (D.name = t.value));
    if ($("crAspect")) $("crAspect").onchange = upd((t) => (D.aspect = t.value));
    if ($("crColor")) $("crColor").onchange = upd((t) => (D.color = t.value));
    if ($("crH")) $("crH").onchange = upd((t) => (D.height_m = Math.max(0.3, +t.value || 1.7)));
    if ($("crBase")) $("crBase").onchange = upd((t) => (D.base_layer = t.checked));
    $("crTags").onchange = upd((t) => (D.extra_tags = t.value));
    $("crNeg").onchange = upd((t) => (D.extra_neg = t.value));
    $("crNotes").onchange = upd((t) => (D.notes = t.value));
    if ($("crNat")) $("crNat").onchange = upd((t) => (D.identity_natural = t.value));
    if ($("crDet")) $("crDet").onchange = upd((t) => (D.detailer_tags = t.value));
    if (isChar) wireOutfits(el, D, upd);
    el.querySelectorAll(".chip[data-id]").forEach((c) => {
      c.querySelector("[data-x]").onclick = () => togglePick(c.dataset.d, c.dataset.id);
      const s = c.querySelector("[data-side]"); if (s) s.onchange = () => { picked(c.dataset.d, c.dataset.id).side = s.value; changed(); };
    });
    el.querySelectorAll(".chip[data-w]").forEach((c) => {
      c.querySelector("[data-wx]").onclick = () => { D.wear.splice(+c.dataset.w, 1); changed(); };
      const h = c.querySelector("[data-held]"); if (h) h.onchange = () => { D.wear[+c.dataset.w].held = h.checked; changed(); };
    });
    if ($("crWear")) $("crWear").onchange = (e) => { if (!e.target.value) return; const [kind, id] = e.target.value.split("/");
      D.wear = D.wear || []; if (!D.wear.some((w) => w.kind === kind && w.id === id)) D.wear.push({ kind, id }); changed(); };
    renderPrompt(); renderAssets();
  }
  // ---------------------------------------------------------------- named outfits (Panel mode)
  // D.outfits = {name: {tags, natural, negative, colors: {slot: [default, other options...]}}}; text uses {slot}
  const slotLines = (o) => Object.entries(o.colors || {}).map(([k, v]) => `${k}: ${(Array.isArray(v) ? v : [v]).join(", ")}`).join("\n");
  function outfitsHtml(D) {
    const O = D.outfits || {}, names = Object.keys(O), def = D.default_outfit && O[D.default_outfit] ? D.default_outfit : names[0];
    const hasCreator = (D.picks || []).some((p) => p.d === "clothing") || (D.wear || []).some((w) => w.kind !== "item");
    return `<h4>Outfits <span class="note">(Panel mode)</span></h4>
      <p class="note">Each outfit is a choice in Panel mode's Outfit list. Write <code>{slot}</code> where a color goes, e.g.
        <code>({top} shirt:1.2)</code>, and list the slot's colors below (first = default); Panel mode's Colors field
        changes them per panel.${hasCreator ? " The clothes chosen above become one more outfit, \"creator\"." : ""}
        Renaming an outfit breaks panels that use the old name.</p>
      ${names.map((n) => { const o = O[n] || {}; return `
      <details class="cr-outfit" data-o="${esc(n)}" ${names.length === 1 ? "open" : ""}>
        <summary><b>${esc(n)}</b>${n === def ? ' <i class="tag">default</i>' : ""} <span class="note">${esc(Object.keys(o.colors || {}).join(", "))}</span></summary>
        <div class="row"><span>Name</span><input data-f="name" value="${esc(n)}"></div>
        <div class="row"><span>Tags</span><textarea data-f="tags" rows="3">${esc(o.tags || "")}</textarea></div>
        <div class="row"><span>Description</span><textarea data-f="natural" rows="2">${esc(o.natural || "")}</textarea></div>
        <div class="row"><span>Negative</span><textarea data-f="negative" rows="2">${esc(o.negative || "")}</textarea></div>
        <div class="row"><span>Colors</span><textarea data-f="colors" rows="${Math.max(2, Object.keys(o.colors || {}).length)}" placeholder="top: white, light blue&#10;skirt: beige, cream">${esc(slotLines(o))}</textarea></div>
        <div class="row"><span></span><span>${n === def ? "" : '<button class="mini" data-oa="def">Make default</button> '}<button class="mini" data-oa="del">Delete outfit</button></span></div>
      </details>`; }).join("")}
      <div class="row"><span></span><button class="mini" id="crAddOutfit">+ Add outfit</button></div>`;
  }
  function wireOutfits(el, D, upd) {
    const parseSlots = (txt) => { const c = {};
      txt.split("\n").forEach((line) => { const m = line.match(/^\s*([A-Za-z0-9_ ]+?)\s*[:=]\s*(.+)$/); if (!m) return;
        const k = m[1].trim().toLowerCase().replace(/\s+/g, "_"), v = m[2].split(",").map((x) => x.trim()).filter(Boolean); if (v.length) c[k] = v; });
      return c; };
    el.querySelectorAll(".cr-outfit").forEach((box) => {
      const n = box.dataset.o;
      box.querySelectorAll("[data-f]").forEach((f) => f.onchange = upd((t) => {
        const O = D.outfits = D.outfits || {}, o = O[n] = O[n] || {};
        if (t.dataset.f === "name") {
          const nn = t.value.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
          if (!nn || nn === n) { t.value = n; return; }
          if (O[nn]) { alert(`There is already an outfit "${nn}".`); t.value = n; return; }
          const copy = {}; Object.keys(O).forEach((k) => (copy[k === n ? nn : k] = O[k])); D.outfits = copy;
          if (D.default_outfit === n) D.default_outfit = nn;
          setTimeout(renderDraft, 0);
        } else if (t.dataset.f === "colors") o.colors = parseSlots(t.value);
        else o[t.dataset.f] = t.value;
      }));
      box.querySelectorAll("[data-oa]").forEach((b) => b.onclick = (e) => {
        e.preventDefault();
        if (b.dataset.oa === "def") D.default_outfit = n;
        else { if (!confirm(`Delete the outfit "${n}"? Panels that use it will need another outfit.`)) return;
          delete D.outfits[n]; if (D.default_outfit === n) D.default_outfit = Object.keys(D.outfits)[0] || null; }
        C.dirty = true; renderDraft(); refreshPrompt();
      });
    });
    $("crAddOutfit").onclick = () => {
      const O = D.outfits = D.outfits || {}; let n = "outfit", i = 2; while (O[n]) n = `outfit_${i++}`;
      O[n] = { tags: "", natural: "", negative: "", colors: {} }; if (!D.default_outfit) D.default_outfit = n;
      C.dirty = true; renderDraft();
      const box = el.querySelector(`.cr-outfit[data-o="${n}"]`); if (box) box.open = true;
    };
  }
  function renderPrompt() {
    const el = $("crPrompt"); if (!el) return;
    const P = C.prompt;
    if (!P) { el.innerHTML = '<span class="note">...</span>'; return; }
    el.innerHTML = `<div><span class="dl">+</span>${esc(P.pos) || '<i class="note">empty</i>'}</div>
      ${P.neg ? `<div><span class="dl">&minus;</span>${esc(P.neg)}</div>` : ""}
      ${(P.sides || []).length ? `<div class="note">Left/right details (${P.sides.map((s) => esc(s.label) + " " + s.side).join(", ")}) are drawn by a targeted repaint after the base render.</div>` : ""}
      ${(P.loras || []).length ? `<div class="note">LoRAs: ${P.loras.map((l) => esc(l.file)).join(", ")}</div>` : ""}
      ${P.error ? `<div class="bad">${esc(P.error)}</div>` : ""}`;
  }
  // center column: previews/renders/training (filled by the C2-C4 hooks below)
  function renderCenter() {
    const el = $("crCenter"); if (!el) return;
    if (C.renderCenter) return C.renderCenter(el);
    el.innerHTML = `<p class="note">Previews appear here.</p>`;
  }
  C.render = render; C.renderCenter_ = renderCenter; C.flash = flash; C.api = api; C.send = send; C.esc = esc; C.loadAssets = loadAssets;
  C.saveDraft = saveDraft; C.ensureTree = ensureTree; C.KIND_LABEL = KIND_LABEL;
  C.openAsset = openAsset; C.setSub = (sub) => setSub(sub); C.initLib = async () => { if (!C.kinds) await init(); };

  // ---------------------------------------------------------------- wiring
  $("modeCreate").onclick = enter;
  ["modePanel", "modePage"].forEach((id) => $(id).addEventListener("click", leave));
  window.addEventListener("beforeunload", (e) => { if (C.dirty && document.body.classList.contains("create-mode")) { e.preventDefault(); e.returnValue = ""; } });
})();
