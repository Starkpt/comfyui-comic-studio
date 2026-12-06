// Assets > Library > Poses: browse and fix poses.
//   Library  the poses the app uses (input/comic_poses/single + bank/poses/single.yaml): picture, skeleton, edit the
//            skeleton (saves your own my_* copy, or replaces a my_* pose), mirror / rename / delete your own poses.
//   Catalog  every known pose rendered as a blank dummy in 4 views (tools/pose_dummies.py): review them (use yes / no,
//            notes), fix a view's skeleton in the editor over the dummy's outline, or re-render a bad view.
//            Two lists: Body (needs a skeleton per view; "needs fix" = no skeleton or a whole limb missing, unless
//            marked "OK as is") and Hands (hand-gesture close-ups: picture references, no skeleton needed).
// The skeleton editor draws the joints over a picture (the outline, or the pose's figure) so they can be put exactly
// on the body. Keys in Catalog: up / down = previous / next pose, y = use, n = don't use, u = undecided.
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const api = async (url, opt) => { const r = await fetch(url, opt); const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || r.statusText); return j; };
  const send = (method, url, body) => api(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const VIEWS = [["front", "Front"], ["three_quarter", "3/4"], ["side", "Side"], ["back", "Back"]];
  const LIMBS = [[2, 3], [2, 6], [3, 4], [4, 5], [6, 7], [7, 8], [2, 9], [9, 10], [10, 11], [2, 12], [12, 13], [13, 14],
                 [2, 1], [1, 15], [15, 17], [1, 16], [16, 18]];
  const MIRROR = [[2, 5], [3, 6], [4, 7], [8, 11], [9, 12], [10, 13], [14, 15], [16, 17]];
  const SHORT = ["nose", "neck", "R shoulder", "R elbow", "R wrist", "L shoulder", "L elbow", "L wrist", "R hip", "R knee",
                 "R ankle", "L hip", "L knee", "L ankle", "R eye", "L eye", "R ear", "L ear"];
  const ls = (k, d) => { try { return localStorage.getItem("comicStudio.poses." + k) || d; } catch (e) { return d; } };
  const lss = (k, v) => { try { localStorage.setItem("comicStudio.poses." + k, v); } catch (e) { /* ignore */ } };

  const S = { sub: ls("sub", "catalog"), set: ls("set", "single"), filter: ls("filter", "all"), kind: ls("kind", "body"), q: "", sel: null,
              cat: null, lib: null, ed: null, msg: "", busy: {}, head: "", root: null };
  let K = null;                                  // editor: {points, colors, joints, frame, removed, bg, bgOn, op}

  const dummyUrl = (v, f, t) => `/comic/api/pose_dummy/${v}/${encodeURIComponent(f)}?t=${t || 0}`;
  async function loadCat(force) { if (!S.cat || force || S.cat.set !== S.set) S.cat = await api(`/comic/api/pose_catalog?set=${S.set}`); }
  async function loadLib(force) { if (!S.lib || force) S.lib = await api("/comic/api/pose_list"); }
  const isHands = (p) => p.framing === "hands";
  const items = () => S.sub === "catalog" ? (S.cat ? S.cat.poses.filter((p) => isHands(p) === (S.kind === "hands")) : []) : (S.lib || []);
  const needsFix = (w) => w.t && w.miss && w.miss.length && !w.ok;   // a catalog view: no skeleton / limb missing, not marked OK
  const fixCount = (p) => isHands(p) ? 0 : VIEWS.filter(([v]) => needsFix(p.views[v])).length;
  function filtered() {
    const q = S.q.trim().toLowerCase();
    return items().filter((p) => {
      if (q && !`${p.id} ${p.label || ""} ${p.tags || ""}`.toLowerCase().includes(q)) return false;
      if (S.sub !== "catalog" || S.filter === "all") return true;
      if (S.filter === "todo") return p.use == null;
      if (S.filter === "use") return p.use === true;
      if (S.filter === "skip") return p.use === false;
      if (S.filter === "missing") return VIEWS.some(([v]) => !p.views[v].t);
      if (S.filter === "fix") return fixCount(p) > 0;
      return true;
    });
  }
  const selected = () => items().find((p) => p.id === S.sel) || null;
  function status(m) { S.msg = m; const el = $("psMsg"); if (el) el.textContent = m; if (window.CS && CS.status) CS.status(m); }

  // ------------------------------------------------------------------ layout
  async function render(root, headHtml, wireHead) {
    if (root) { S.root = root; S.head = headHtml; S.wireHead = wireHead; }
    root = S.root;
    root.classList.add("rside");
    root.innerHTML = `
      <div class="cr-col cr-left">${S.head}
        <div class="cr-sub"><button data-ps="library" class="${S.sub === "library" ? "active" : ""}">Library</button><button data-ps="catalog" class="${S.sub === "catalog" ? "active" : ""}">Catalog</button></div>
        ${S.sub === "catalog" ? `<div class="ps-catbar">
          <span class="seg">${["single", "group"].map((s) => `<button data-set="${s}" class="${S.set === s ? "active" : ""}">${s === "single" ? "1 person" : "groups"}</button>`).join("")}</span>
          <span class="seg" title="Body: full and upper-body poses (skeleton per view). Hands: hand-gesture close-ups (picture references, no skeleton needed)">${[["body", "Body"], ["hands", "Hands"]].map(([k, l]) => `<button data-kind="${k}" class="${S.kind === k ? "active" : ""}">${l}</button>`).join("")}</span>
          <select id="psFilter">${[["all", "all"], ["todo", "not reviewed"], ["use", "use"], ["skip", "don't use"], ["fix", "needs fix"], ["missing", "views missing"]].map(([k, l]) => `<option value="${k}" ${S.filter === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
          <div class="note ps-counts" id="psCounts"></div>` : ""}
        <div class="cr-search"><input id="psQ" placeholder="Search poses..." value="${esc(S.q)}"></div>
        <div id="psList" class="cr-list"><p class="note">Loading...</p></div>
      </div>
      <div class="cr-col cr-center" id="psCenter"></div>
      <div class="cr-col cr-right"><div class="cr-rbody ps-right" id="psRight"></div></div>`;
    if (S.wireHead) S.wireHead();
    root.querySelectorAll("[data-ps]").forEach((b) => b.onclick = () => { S.sub = b.dataset.ps; lss("sub", S.sub); S.sel = null; K = null; S.ed = null; render(); });
    root.querySelectorAll("[data-set]").forEach((b) => b.onclick = async () => { S.set = b.dataset.set; lss("set", S.set); S.sel = null; K = null; S.ed = null; await loadCat(true); render(); });
    root.querySelectorAll("[data-kind]").forEach((b) => b.onclick = () => { S.kind = b.dataset.kind; lss("kind", S.kind); S.sel = null; K = null; S.ed = null; render(); });
    if ($("psFilter")) $("psFilter").onchange = (e) => { S.filter = e.target.value; lss("filter", S.filter); renderList(); };
    $("psQ").oninput = (e) => { S.q = e.target.value; renderList(); };
    try { S.sub === "catalog" ? await loadCat() : await loadLib(); } catch (e) { $("psList").innerHTML = `<p class="note bad">${esc(e.message)}</p>`; return; }
    if (!S.sel || !selected()) { const f = filtered()[0]; S.sel = f ? f.id : null; }
    renderList(); renderCenter(); renderRight();
  }

  function renderList() {
    const el = $("psList"); if (!el) return;
    const list = filtered();
    if (S.sub === "catalog" && S.cat && $("psCounts")) {
      const all = items(), use = all.filter((p) => p.use === true).length, skip = all.filter((p) => p.use === false).length;
      const fix = all.reduce((n, p) => n + fixCount(p), 0);
      $("psCounts").textContent = `${all.length} poses; use ${use}, don't use ${skip}, not reviewed ${all.length - use - skip}` +
        (S.kind === "hands" ? " (hand references: no skeleton needed)" : `; ${fix} views need a fix`);
    }
    el.innerHTML = list.length ? list.map((p) => {
      const thumb = S.sub === "catalog"
        ? (p.views.front.t ? dummyUrl("front", p.id + ".png", p.views.front.t) : "")
        : (p.sample ? `/comic/api/pose_image/${p.id}?kind=sample&t=${p.sample}` : `/comic/api/pose_image/${p.id}`);
      const badge = S.sub === "catalog"
        ? `<i class="ps-use ${p.use === true ? "yes" : p.use === false ? "no" : ""}" title="${p.use === true ? "use" : p.use === false ? "don't use" : "not reviewed"}">${p.use === true ? "&#x2713;" : p.use === false ? "&#x2715;" : "&bull;"}</i>
           ${fixCount(p) ? `<i class="tag bad" title="views without a skeleton or with a whole limb missing">fix ${fixCount(p)}</i>` : ""}<i class="tag">${VIEWS.filter(([v]) => p.views[v].t).length}/4</i>`
        : (p.mine ? '<i class="tag">yours</i>' : "");
      return `<div class="cr-asset ${p.id === S.sel ? "sel" : ""}" data-id="${esc(p.id)}" title="${esc(p.tags || "")}">
        <span class="thumb ps-thumb" style="${thumb ? `background-image:url('${thumb}')` : ""}"></span>
        <span class="nm">${esc(p.label || p.id)}</span>${badge}</div>`;
    }).join("") : `<p class="note">${items().length ? "Nothing matches." : S.sub === "catalog" ? "No catalog yet (tools/pose_catalog.py)." : "No poses."}</p>`;
    el.querySelectorAll(".cr-asset").forEach((r) => r.onclick = () => select(r.dataset.id));
    const s = el.querySelector(".sel"); if (s) s.scrollIntoView({ block: "nearest" });
  }
  function select(id) {
    if (S.ed && !confirm("Leave the skeleton editor without saving?")) return;
    S.sel = id; K = null; S.ed = null; S.msg = ""; renderList(); renderCenter(); renderRight();
  }

  // ------------------------------------------------------------------ center
  function renderCenter() {
    const el = $("psCenter"); if (!el) return;
    const p = selected();
    if (!p) { el.innerHTML = `<p class="note">Pick a pose on the left.</p>`; return; }
    if (S.ed) return renderEditor(el, p);
    if (S.sub === "catalog") {
      el.innerHTML = `<div class="cr-card"><h3>${esc(p.label || p.id)} <span class="note">${esc(p.id)}</span></h3>
        <div class="ps-views">${VIEWS.map(([v, lab]) => {
          const w = p.views[v];
          if (!w.t) return `<div class="ps-view"><div class="ps-vh">${lab}</div><p class="note">not rendered yet</p></div>`;
          return `<div class="ps-view"><div class="ps-vh">${lab}${w.seed != null ? ` <span class="note">seed ${w.seed}</span>` : ""}</div>
            <img class="ps-dummy" src="${dummyUrl(v, p.id + ".png", w.t)}" title="the dummy (click: full size)" data-full="${dummyUrl(v, p.id + ".png", w.t)}">
            ${w.skeleton ? `<div class="ps-stack" title="skeleton with the outline over it: what pose control gets">
              <img src="${dummyUrl(v, p.id + "_skeleton.png", Date.now())}">${w.line ? `<img class="ps-line" src="${dummyUrl(v, p.id + "_line.png", w.t)}">` : ""}</div>`
              : isHands(p) ? "" : `<p class="note bad">no skeleton found</p>`}
            ${!isHands(p) && w.skeleton && w.miss && w.miss.length ? `<p class="note ${w.ok ? "" : "bad"} ps-miss">${w.ok ? "marked OK: " : "missing: "}${esc(w.miss.join(", "))}
              <button class="mini" data-ok="${v}" title="${w.ok ? "Flag this view again" : "The limb is hidden in this view: the skeleton is fine as it is"}">${w.ok ? "Undo" : "OK as is"}</button></p>` : ""}
            <div class="btns">${w.skeleton ? `<button class="mini" data-edit="${v}" title="Move the joints over the outline">Edit skeleton</button>` : ""}
              ${S.cat.tool ? `<button class="mini" data-reroll="${v}" ${S.busy[v + "/" + p.id] ? "disabled" : ""} title="Render this view again with another seed (the old files are kept in tests)">${S.busy[v + "/" + p.id] ? "Rendering..." : "Re-render"}</button>` : ""}</div>
          </div>`;
        }).join("")}</div>
        ${isHands(p) ? `<p class="note">Hand reference: the picture is what counts, no skeleton is needed.</p>` : ""}
        <p class="note">Below each dummy: the skeleton (what pose control uses) with the dummy's outline over it. A limb
          that is in the drawing but not in the skeleton (or the other way round) needs <b>Edit skeleton</b>; a broken
          drawing needs <b>Re-render</b>.</p></div>`;
      el.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => openEditor({ view: b.dataset.edit }));
      el.querySelectorAll("[data-reroll]").forEach((b) => b.onclick = () => reroll(p, b.dataset.reroll));
      el.querySelectorAll("[data-ok]").forEach((b) => b.onclick = () => setViewOk(p, b.dataset.ok, !p.views[b.dataset.ok].ok));
      el.querySelectorAll("[data-full]").forEach((im) => im.onclick = () => window.open(im.dataset.full, "_blank"));
    } else {
      el.innerHTML = `<div class="cr-card"><h3>${esc(p.id)}${p.mine ? ' <i class="tag">yours</i>' : ""}</h3>
        <div class="ps-libview">
          ${p.sample ? `<figure><img src="/comic/api/pose_image/${p.id}?kind=sample&t=${p.sample}"><figcaption>figure</figcaption></figure>` : ""}
          <figure><img class="sk" src="/comic/api/pose_image/${p.id}?t=${Date.now()}"><figcaption>skeleton (what pose control uses)</figcaption></figure></div>
        <div class="btns"><button class="mini" id="psLibEdit">Edit skeleton</button></div></div>`;
      $("psLibEdit").onclick = () => openEditor({ lib: p.id });
    }
  }

  // ------------------------------------------------------------------ skeleton editor (with a picture under it)
  async function openEditor(ed) {
    const p = selected(); if (!p) return;
    try {
      K = await api(`/comic/api/pose_keypoints/${encodeURIComponent(p.id)}${ed.view ? `?dummy=${ed.view}` : ""}`);
    } catch (e) { return status("Can't load the skeleton: " + e.message); }
    K.removed = K.points.map((q) => q === null); K.op = +ls("bgop", "0.75"); K.bgOn = true; K.names = ls("names", "1") === "1";
    const src = ed.view ? (p.views[ed.view].line ? dummyUrl(ed.view, p.id + "_line.png", p.views[ed.view].t) : null)
      : (p.sample ? `/comic/api/pose_image/${p.id}?kind=sample&t=${p.sample}` : null);
    K.bg = null;
    if (src) { const im = new Image(); im.onload = () => { K.bg = im; const cv = $("psCanvas"); if (cv) draw(cv); }; im.src = src; }
    S.ed = ed; K.dirty = false; status("");
    renderCenter(); renderRight();
  }
  function draw(cv) {
    const [W, H] = K.frame, box = cv.parentElement.getBoundingClientRect();
    const s = Math.min((box.width - 10) / W, (Math.max(300, window.innerHeight - 260)) / H, 1.2);
    cv.width = Math.round(W * s); cv.height = Math.round(H * s); K.s = s;
    const g = cv.getContext("2d");
    const lineBg = S.ed && S.ed.view;                              // outline (black lines): light paper under it
    g.fillStyle = lineBg ? "#e9e7e2" : "#000"; g.fillRect(0, 0, cv.width, cv.height);
    if (K.bg && K.bgOn) { g.globalAlpha = K.op; g.drawImage(K.bg, 0, 0, cv.width, cv.height); g.globalAlpha = 1; }
    const p = K.points, col = (c, k = 1) => `rgb(${c.map((v) => Math.round(v * k)).join(",")})`;
    LIMBS.forEach(([a, b], i) => {
      const A = p[a - 1], B = p[b - 1]; if (!A || !B) return;
      g.beginPath(); g.moveTo(A[0] * s, A[1] * s); g.lineTo(B[0] * s, B[1] * s);
      g.lineWidth = Math.max(3, 6 * s); g.lineCap = "round"; g.strokeStyle = col(K.colors[i], 0.8); g.stroke();
    });
    p.forEach((q, i) => {
      if (!q) return;
      g.beginPath(); g.arc(q[0] * s, q[1] * s, Math.max(5, 8 * s), 0, Math.PI * 2);
      g.fillStyle = col(K.colors[i]); g.fill();
      g.lineWidth = i === K.hover || i === K.drag ? 3 : 1; g.strokeStyle = i === K.hover || i === K.drag ? "#fff" : "#000"; g.stroke();
    });
    if (K.names) {                                                // joint names (R = the person's right)
      g.font = `${Math.max(10, Math.round(12 * Math.min(1, s * 1.4)))}px sans-serif`; g.textBaseline = "middle";
      p.forEach((q, i) => {
        if (!q) return;
        const t = SHORT[i] || K.joints[i], x = q[0] * s + Math.max(7, 10 * s), y = q[1] * s;
        g.lineWidth = 3; g.strokeStyle = lineBg ? "#fff" : "#000"; g.strokeText(t, x, y);
        g.fillStyle = lineBg ? "#111" : "#fff"; g.fillText(t, x, y);
      });
    }
  }
  function wire(cv) {
    const at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / K.s, (e.clientY - r.top) / K.s]; };
    const near = (x, y) => { let best = -1, bd = 16 / K.s; K.points.forEach((q, i) => { if (q) { const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = i; } } }); return best; };
    cv.onmousedown = (e) => {
      const [x, y] = at(e), i = near(x, y); if (i < 0) return;
      if (e.altKey) { K.points[i] = null; K.removed[i] = true; K.dirty = true; renderCenter(); return; }
      K.drag = i; e.preventDefault();
    };
    cv.onmousemove = (e) => {
      const [x, y] = at(e);
      if (K.drag != null) {
        const [W, H] = K.frame;
        K.points[K.drag] = [Math.max(0, Math.min(W - 1, Math.round(x))), Math.max(0, Math.min(H - 1, Math.round(y)))];
        K.dirty = true; draw(cv); return;
      }
      const i = near(x, y); if (i !== K.hover) { K.hover = i; cv.title = i >= 0 ? `${K.joints[i]} (drag; Alt+click removes it)` : ""; draw(cv); }
    };
  }
  function renderEditor(el, p) {
    const ed = S.ed, what = ed.view ? `${VIEWS.find(([v]) => v === ed.view)[1]} view of ${p.label || p.id}` : p.id;
    el.innerHTML = `<div class="cr-card ps-editor"><h3>Edit skeleton: ${esc(what)}</h3>
      <div class="row"><span>Under it</span><span>
        <label class="chk"><input type="checkbox" id="psBgOn" ${K.bgOn ? "checked" : ""}> ${ed.view ? "the dummy's outline" : "the pose's figure"}</label>
        <input type="range" id="psBgOp" min="0.1" max="1" step="0.05" value="${K.op}" title="How strong the picture under the joints is"></span></div>
      <div class="row"><span>Tools</span><span><label class="chk" title="Write each joint's name next to it (R / L = the person's own right / left)"><input type="checkbox" id="psNames" ${K.names ? "checked" : ""}> names</label>
        <button class="mini" id="psMirror" title="Flip left / right">Mirror</button>
        <button class="mini" id="psReset" title="Back to the saved skeleton">Reset</button></span></div>
      ${K.removed.some(Boolean) ? `<div class="row"><span>Removed</span><span>${K.removed.map((r, i) => r ? `<button class="mini" data-add="${i}" title="Put it back">+ ${esc(K.joints[i])}</button>` : "").join(" ")}</span></div>` : ""}
      <p class="note">Drag a joint onto the body; Alt+click removes one (a hidden arm). The person's right side is orange /
        yellow-green, the left side green / blue.${K.hands ? " Saving keeps the 18 body joints only: hand and face lines are dropped." : ""}</p>
      <div class="ps-stage"><canvas id="psCanvas"></canvas></div></div>`;
    const cv = $("psCanvas"); draw(cv); wire(cv);
    $("psBgOn").onchange = (e) => { K.bgOn = e.target.checked; draw(cv); };
    $("psBgOp").oninput = (e) => { K.op = +e.target.value; lss("bgop", K.op); draw(cv); };
    $("psNames").onchange = (e) => { K.names = e.target.checked; lss("names", K.names ? "1" : "0"); draw(cv); };
    $("psMirror").onclick = () => {
      const W = K.frame[0], q = K.points.map((x) => x && [W - 1 - x[0], x[1]]);
      for (const [a, b] of MIRROR) { const t = q[a]; q[a] = q[b]; q[b] = t; }
      K.points = q; K.removed = q.map((x) => x === null); K.dirty = true; renderCenter();
    };
    $("psReset").onclick = () => { if (!K.dirty || confirm("Drop your changes?")) openEditor(S.ed); };
    el.querySelectorAll("[data-add]").forEach((b) => b.onclick = () => {
      const i = +b.dataset.add, lb = LIMBS.find(([a, c]) => (a - 1 === i && K.points[c - 1]) || (c - 1 === i && K.points[a - 1]));
      const j = lb ? (lb[0] - 1 === i ? lb[1] - 1 : lb[0] - 1) : 1, q = K.points[j] || [K.frame[0] / 2, K.frame[1] / 2];
      K.points[i] = [q[0] + 30, q[1] + 30]; K.removed[i] = false; K.dirty = true; renderCenter();
    });
  }
  async function saveEditor() {
    const p = selected(), ed = S.ed; if (!p || !ed || !K) return;
    try {
      if (ed.view) {
        const d = await send("POST", "/comic/api/pose_draw", { points: K.points, frame: K.frame });
        await send("POST", `/comic/api/pose_catalog/${encodeURIComponent(p.id)}/skeleton`, { view: ed.view, subfolder: d.subfolder, filename: d.filename });
        status(`Saved the ${ed.view} skeleton of ${p.id} (the old one is kept in tests/pose_dummies_reroll).`);
      } else {
        const mine = /^my_/.test(p.id), replace = mine && $("psReplace") && $("psReplace").checked;
        const name = replace ? p.id.replace(/^my_/, "") : ($("psName").value.trim() || p.id.replace(/^my_/, "") + " edited");
        const d = await send("POST", "/comic/api/pose_draw", { points: K.points, frame: K.frame, save: { name, tags: p.tags, replace: replace ? p.id : null } });
        status(`Saved as ${d.id}. Its gallery picture is made in Panel mode (Pose gallery > Make samples).`);
        await loadLib(true); S.sel = d.id;
      }
      K = null; S.ed = null; renderList(); renderCenter(); renderRight();
    } catch (e) { status("Save failed: " + e.message); }
  }

  // ------------------------------------------------------------------ actions
  async function setUse(use) {
    const p = selected(); if (!p || S.sub !== "catalog") return;
    try {
      await send("PUT", `/comic/api/pose_catalog/${encodeURIComponent(p.id)}`, { set: S.set, use });
      const was = p.use; p.use = use;
      const c = S.cat.counts; c.use += (use === true) - (was === true); c.skip += (use === false) - (was === false);
      renderList(); renderRight();
    } catch (e) { status(e.message); }
  }
  async function setViewOk(p, v, ok) {
    try {
      const r = await send("PUT", `/comic/api/pose_catalog/${encodeURIComponent(p.id)}`, { set: S.set, view_ok: { [v]: ok } });
      VIEWS.forEach(([x]) => { p.views[x].ok = r.view_ok.includes(x); });
      status(ok ? `${v} view of ${p.id} marked OK as it is.` : `${v} view of ${p.id} flagged again.`);
      renderList(); renderCenter();
    } catch (e) { status(e.message); }
  }
  async function saveNotes(v) {
    const p = selected(); if (!p) return;
    try { const r = await send("PUT", `/comic/api/pose_catalog/${encodeURIComponent(p.id)}`, { set: S.set, notes: v }); p.notes = r.notes; status("Notes saved."); }
    catch (e) { status(e.message); }
  }
  async function reroll(p, v) {
    const old = p.views[v].seed != null ? p.views[v].seed : 7;
    const seed = prompt(`Re-render the ${v} view of ${p.id} with seed:`, String(old + 1)); if (seed === null) return;
    const key = v + "/" + p.id, t0 = p.views[v].t;
    try { await send("POST", `/comic/api/pose_catalog/${encodeURIComponent(p.id)}/reroll`, { set: S.set, view: v, seed: +seed || old + 1 }); }
    catch (e) { return status("Re-render failed: " + e.message); }
    S.busy[key] = true; renderCenter(); status(`Re-rendering ${key} (about 20 s; the batches share the queue)...`);
    const until = Date.now() + 5 * 60e3;
    const poll = async () => {
      try {
        const c = await api(`/comic/api/pose_catalog?set=${S.set}`);
        const np = c.poses.find((x) => x.id === p.id);
        if (np && np.views[v].t && np.views[v].t !== t0 && np.views[v].skeleton) {
          delete S.busy[key]; S.cat = c; status(`${key} re-rendered with seed ${np.views[v].seed}.`);
          if (S.sel === p.id && !S.ed) { renderList(); renderCenter(); renderRight(); }
          return;
        }
      } catch (e) { /* keep polling */ }
      if (Date.now() < until) setTimeout(poll, 4000); else { delete S.busy[key]; status(`${key}: no new render after 5 min (see the server log).`); renderCenter(); }
    };
    setTimeout(poll, 6000);
  }
  async function libAction(a) {
    const p = selected(); if (!p) return;
    try {
      if (a === "mirror") { const r = await send("PUT", `/comic/api/poses/${p.id}`, { mirror: true }); await loadLib(true); S.sel = r.id; }
      if (a === "rename") { const n = prompt("New name:", p.id.replace(/^my_/, "")); if (!n) return; const r = await send("PUT", `/comic/api/poses/${p.id}`, { name: n }); await loadLib(true); S.sel = r.id; }
      if (a === "delete") { if (!confirm(`Move ${p.id} to the poses' trash?`)) return; await send("DELETE", `/comic/api/poses/${p.id}`); await loadLib(true); S.sel = null; }
      render();
    } catch (e) { status(e.message); }
  }

  // ------------------------------------------------------------------ right sidebar
  function renderRight() {
    const el = $("psRight"); if (!el) return;
    const p = selected();
    if (!p) { el.innerHTML = `<div class="cn-sidebox"><p class="note">No pose selected.</p></div>`; return; }
    const msg = `<div class="note" id="psMsg">${esc(S.msg)}</div>`;
    if (S.ed) {
      const mine = /^my_/.test(p.id);
      el.innerHTML = `<div class="ps-box"><h4>Save the skeleton</h4>
        ${S.ed.view ? `<p class="note">Replaces the ${esc(S.ed.view)} skeleton of <b>${esc(p.id)}</b> in the catalog. The old one is kept in output/comic_studio/tests/pose_dummies_reroll/.</p>`
          : mine ? `<label class="chk"><input type="checkbox" id="psReplace" checked> Replace ${esc(p.id)}</label>
              <div class="row"><span>Or new</span><input id="psName" placeholder="name of a new pose"></div>`
          : `<p class="note">Library poses that came with the app stay as they are: this saves your own copy (my_...).</p>
              <div class="row"><span>Name</span><input id="psName" value="${esc(p.id)} edited"></div>`}
        <div class="btns"><button class="primary" id="psSave">Save</button><button id="psCancel">Cancel</button></div>${msg}</div>`;
      $("psSave").onclick = saveEditor;
      $("psCancel").onclick = () => { if (K && K.dirty && !confirm("Drop your changes?")) return; K = null; S.ed = null; renderCenter(); renderRight(); };
      return;
    }
    if (S.sub === "catalog") {
      el.innerHTML = `<div class="ps-box"><h4>Pose</h4>
          <div class="row"><span>Name</span><b>${esc(p.label || p.id)}</b></div>
          <div class="row"><span>Id</span><code>${esc(p.id)}</code></div>
          <div class="row"><span>Tags</span><span>${esc(p.tags || "")}</span></div>
          <div class="row"><span>Group</span><span class="note">${esc(p.group || "")}</span></div>
          <div class="row"><span>Framing</span><span>${esc(p.framing || "")}${p.people > 1 ? `, ${p.people === 3 ? "3+" : p.people} people` : ""}</span></div>
          <div class="row"><span>Source</span><span>${esc(p.source || "")}</span></div></div>
        <div class="ps-box"><h4>Review</h4>
          <div class="seg ps-useseg"><button data-use="true" class="${p.use === true ? "active" : ""}" title="y">Use</button><button data-use="false" class="${p.use === false ? "active" : ""}" title="n">Don't use</button><button data-use="null" class="${p.use == null ? "active" : ""}" title="u">Undecided</button></div>
          <div class="row"><span>Notes</span><input id="psNotes" value="${esc(p.notes || "")}" placeholder="e.g. side view: raised leg missing"></div>
          <p class="note">Keys: up / down = previous / next pose, <b>y</b> use, <b>n</b> don't use, <b>u</b> undecided.</p>${msg}</div>`;
      el.querySelectorAll("[data-use]").forEach((b) => b.onclick = () => setUse(JSON.parse(b.dataset.use)));
      $("psNotes").onchange = (e) => saveNotes(e.target.value);
    } else {
      el.innerHTML = `<div class="ps-box"><h4>Pose</h4>
          <div class="row"><span>Id</span><code>${esc(p.id)}</code></div>
          <div class="row"><span>Tags</span><span>${esc(p.tags || "")}</span></div>
          <div class="row"><span>Group</span><span class="note">${esc(p.group || "")}</span></div>
          <div class="row"><span>Frame</span><span>${esc((p.frame || []).join(" x "))}</span></div></div>
        <div class="ps-box"><h4>Actions</h4><div class="btns">
          <button id="psEdit2">Edit skeleton</button>
          ${p.mine ? `<button data-la="mirror">Mirror</button><button data-la="rename">Rename</button><button class="danger" data-la="delete">Delete</button>` : ""}</div>
          ${p.mine ? "" : `<p class="note">Poses that came with the app can't be changed; editing saves your own copy.</p>`}${msg}</div>`;
      $("psEdit2").onclick = () => openEditor({ lib: p.id });
      el.querySelectorAll("[data-la]").forEach((b) => b.onclick = () => libAction(b.dataset.la));
    }
  }

  // ------------------------------------------------------------------ keys (Catalog review)
  window.addEventListener("keydown", (e) => {
    if (!S.root || !document.body.classList.contains("create-mode") || !S.root.querySelector("#psList") || S.ed) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || "")) return;
    const list = filtered(), i = list.findIndex((p) => p.id === S.sel);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const j = Math.max(0, Math.min(list.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
      if (list[j]) { e.preventDefault(); select(list[j].id); }
    } else if (S.sub === "catalog" && ["y", "n", "u"].includes(e.key)) {
      e.preventDefault(); setUse(e.key === "y" ? true : e.key === "n" ? false : null);
    }
  });
  window.addEventListener("mouseup", () => { const cv = $("psCanvas"); if (K && K.drag != null) { K.drag = null; if (cv) draw(cv); } });
  window.addEventListener("resize", () => { const cv = $("psCanvas"); if (cv && K) draw(cv); });

  window.CSPoses = { render, _state: S, _editor: () => K };
})();
