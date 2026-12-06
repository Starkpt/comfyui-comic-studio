// Assets > Create > Pose: make your own library poses, with the Pose gallery's dressed neutral figure.
//   Describe        the figure drawn from words -> its skeleton (DWPose)            recipe pose_describe
//   Adjust a pose   Qwen edits a gallery pose's sample by instruction -> skeleton  recipe pose_adjust
//   Skeleton editor drag the 18 body joints (start from any library pose)          POST /comic/api/pose_draw
// Saved poses are my_* poses (Pose gallery: mirror, rename, tags, frame) with the figure as their gallery sample.
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const METHODS = [["describe", "Describe", "words -> pose"], ["adjust", "Adjust a pose", "change one by instruction"],
                   ["draw", "Skeleton editor", "drag the joints"]];
  // OpenPose body drawing (same as comfyui_controlnet_aux draw_bodypose): limbs at 60% color, joints full color
  const LIMBS = [[2, 3], [2, 6], [3, 4], [4, 5], [6, 7], [7, 8], [2, 9], [9, 10], [10, 11], [2, 12], [12, 13], [13, 14],
                 [2, 1], [1, 15], [15, 17], [1, 16], [16, 18]];
  const MIRROR = [[2, 5], [3, 6], [4, 7], [8, 11], [9, 12], [10, 13], [14, 15], [16, 17]];   // 0-based right <-> left
  const P = { method: "describe", text: "", frame: "tall", seed: 1, base: "standing_front", instr: "", job: null, msg: "",
              res: null, list: null, kp: null, name: "", tags: "", saved: null, dirtyPts: false };
  let K = null;                                   // editor: {points, colors, joints, frame:[W,H], hands}

  const api = async (url, opt) => { const r = await fetch(url, opt); const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || r.statusText); return j; };
  const post = (url, body) => api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const view = (x) => `/view?filename=${encodeURIComponent(x.filename)}&subfolder=${encodeURIComponent(x.subfolder)}&type=output&t=${Date.now()}`;
  async function poses() { if (!P.list) P.list = await api("/comic/api/pose_list"); return P.list; }

  // ------------------------------------------------------------------ sidebars
  function drawLeft() {
    const side = document.querySelector("#createNew .cn-left"); if (!side) return;
    side.innerHTML = `<div class="cn-steps"><h4>Pose</h4>${METHODS.map(([id, label, sub], i) => `
      <button class="cn-stepbtn ${P.method === id ? "on" : ""}" data-pm="${id}"><span class="num">${i + 1}</span>
        <span class="tx"><b>${label}</b><i>${sub}</i></span></button>`).join("")}
      <p class="note" style="padding:8px 4px">Poses you save here are your own (<b>my_</b>) poses: they show up in the Pose gallery of
        Panel mode, with the figure as their picture.</p></div>`;
    side.querySelectorAll("[data-pm]").forEach((b) => b.onclick = () => { P.method = b.dataset.pm; P.res = null; P.saved = null; render(); });
  }
  function drawRight() {
    const side = document.querySelector("#createNew .cn-right"); if (!side) return;
    const skel = P.method === "draw" ? null : P.res && P.res.skel;
    const fig = P.res && P.res.fig;
    const mine = P.method === "draw" && /^my_/.test(P.base || "");
    side.innerHTML = `<div class="cn-sidescroll"><div class="cn-sidebox"><h4>Review</h4>
        ${fig || skel ? `<div class="cp-review">${fig ? `<img src="${fig.url}" title="The figure (becomes the gallery picture)">` : ""}${skel ? `<img class="sk" src="${skel.url}" title="The skeleton">` : ""}</div>`
          : `<p class="note">${P.method === "draw" ? "Drag the joints, then Preview figure (optional) or save." : "Render a pose first."}</p>`}</div>
      <div class="cn-sidebox"><h4>Save</h4>
        <div class="row"><span>Name</span><input id="cpName" value="${esc(P.name)}" placeholder="e.g. hugging knees"></div>
        <div class="row"><span>Tags</span><input id="cpTags" value="${esc(P.tags)}" placeholder="prompt words for this pose"></div>
        ${mine ? `<label class="chk"><input type="checkbox" id="cpReplace" ${P.replace ? "checked" : ""}> Replace ${esc(P.base)} (instead of a new pose)</label>` : ""}</div></div>
      <div class="cr-rfoot"><h4>Prompt</h4><div class="cr-prompt">${P.tags ? esc(P.tags) : '<span class="note">the Tags above</span>'}</div>
        <div class="btns"><button class="primary" id="cpSave" ${(P.method === "draw" ? K : P.res) && !P.job ? "" : "disabled"}>Save to pose library</button></div>
        <div class="cr-msg" id="cpSaved">${P.saved ? `Saved as <b>${esc(P.saved)}</b>. Panel mode: select a character, Pose &rsaquo; Gallery.` : ""}</div></div>`;
    $("cpName").oninput = (e) => { P.name = e.target.value; };
    $("cpTags").oninput = (e) => { P.tags = e.target.value; const pr = side.querySelector(".cr-rfoot .cr-prompt"); if (pr) pr.textContent = P.tags || "the Tags above"; };
    if ($("cpReplace")) $("cpReplace").onchange = (e) => { P.replace = e.target.checked; };
    $("cpSave").onclick = save;
  }

  // ------------------------------------------------------------------ jobs
  function status(m) { P.msg = m; const el = $("cpMsg"); if (el) el.textContent = m; }
  async function runJob(recipe, params) {
    if (!window.CS || !window.CS.runRecipe) throw new Error("the app is still loading");
    P.job = recipe; P.saved = null; render();
    try {
      const r = await window.CS.runRecipe(recipe, params, (m) => status(m));
      const pick = (node) => { const im = ((r.outputs[node] || {}).images || [])[0]; return im ? { ...im, url: view(im) } : null; };
      return { skel: pick("out"), fig: pick("fig"), r };
    } finally { P.job = null; }
  }
  async function renderDescribe() {
    if (!P.text.trim()) return status("Describe the pose first.");
    try {
      const res = await runJob("pose_describe", { text: P.text.trim(), frame: P.frame, seed: P.seed });
      if (!res.skel) throw new Error("no person was found in the picture: try another seed or wording");
      P.res = res; if (!P.tags) P.tags = P.text.trim(); if (!P.name) P.name = P.text.trim().split(",")[0].slice(0, 30);
      status("Done. Not right? Change the words or the seed, or Edit skeleton.");
    } catch (e) { status("Failed: " + e.message); }
    render();
  }
  async function renderAdjust() {
    if (!P.instr.trim()) return status("Write what should change first.");
    try {
      const res = await runJob("pose_adjust", { pose: P.base, instruction: P.instr.trim(), seed: P.seed });
      if (!res.skel) throw new Error("no person was found in the edited picture: try another seed");
      P.res = res;
      const base = (P.list || []).find((p) => p.id === P.base);
      if (!P.tags) P.tags = [base && base.tags, P.instr.trim()].filter(Boolean).join(", ");
      if (!P.name) P.name = `${P.base.replace(/^my_/, "")} adjusted`;
      status("Done. Not right? Rephrase (the person's own left / right) or change the seed.");
    } catch (e) { status("Failed: " + e.message); }
    render();
  }
  async function previewDrawn() {
    try {
      const d = await post("/comic/api/pose_draw", { points: K.points, frame: K.frame });
      const res = await runJob("pose_sample", { skeleton: { subfolder: d.subfolder, filename: d.filename }, tags: P.tags || "standing", seed: P.seed });
      P.res = { fig: res.skel, drawn: d }; P.dirtyPts = false;            // pose_sample's output node is the figure
      status("Figure ready. It follows the skeleton; the tags steer the details.");
    } catch (e) { status("Failed: " + e.message); }
    render();
  }
  async function save() {
    const name = (P.name || "").trim() || "pose";
    try {
      let id;
      if (P.method === "draw") {
        const d = await post("/comic/api/pose_draw", { points: K.points, frame: K.frame,
          save: { name, tags: P.tags, replace: P.replace && /^my_/.test(P.base) ? P.base : null } });
        id = d.id;
        let fig = P.res && !P.dirtyPts ? P.res.fig : null;
        if (!fig) {                                                        // no up-to-date preview: render the sample now
          status("Saved; rendering its gallery picture...");
          const res = await runJob("pose_sample", { pose: id, seed: P.seed });
          fig = res.skel;
        }
        if (fig) await post(`/comic/api/pose_sample/${id}`, { subfolder: fig.subfolder, filename: fig.filename });
      } else {
        const d = await post("/comic/api/poses", { name, tags: P.tags, subfolder: P.res.skel.subfolder, filename: P.res.skel.filename, frame: "auto" });
        id = d.id;
        if (P.res.fig) await post(`/comic/api/pose_sample/${id}`, { subfolder: P.res.fig.subfolder, filename: P.res.fig.filename });
      }
      P.saved = id; P.list = null; P.name = ""; P.tags = ""; P.replace = false; status(`Saved as ${id}.`);
    } catch (e) { status("Save failed: " + e.message); }
    render();
  }

  // ------------------------------------------------------------------ skeleton editor
  async function loadBase(id, fromOutput) {
    const q = fromOutput ? `?subfolder=${encodeURIComponent(fromOutput.subfolder)}&filename=${encodeURIComponent(fromOutput.filename)}` : "";
    K = await api(`/comic/api/pose_keypoints/${encodeURIComponent(id || "standing_front")}${q}`);
    K.removed = K.points.map((q2) => q2 === null);
    P.dirtyPts = true; P.res = null;
  }
  function drawCanvas(cv) {
    const [W, H] = K.frame, box = cv.parentElement.getBoundingClientRect();
    const s = Math.min((box.width - 20) / W, (box.height - 20) / H, 1);
    cv.width = Math.round(W * s); cv.height = Math.round(H * s); K.s = s;
    const g = cv.getContext("2d");
    g.fillStyle = "#000"; g.fillRect(0, 0, cv.width, cv.height);
    const p = K.points, col = (c, k = 1) => `rgb(${c.map((v) => Math.round(v * k)).join(",")})`;
    LIMBS.forEach(([a, b], i) => {
      const A = p[a - 1], B = p[b - 1]; if (!A || !B) return;
      const mx = (A[0] + B[0]) / 2 * s, my = (A[1] + B[1]) / 2 * s, len = Math.hypot(A[0] - B[0], A[1] - B[1]) * s / 2;
      g.beginPath(); g.ellipse(mx, my, Math.max(1, len), Math.max(2, 4 * s), Math.atan2(A[1] - B[1], A[0] - B[0]), 0, Math.PI * 2);
      g.fillStyle = col(K.colors[i], 0.6); g.fill();
    });
    p.forEach((q, i) => {
      if (!q) return;
      g.beginPath(); g.arc(q[0] * s, q[1] * s, Math.max(5, 7 * s), 0, Math.PI * 2);
      g.fillStyle = col(K.colors[i]); g.fill();
      if (i === K.hover || i === K.drag) { g.lineWidth = 2; g.strokeStyle = "#fff"; g.stroke(); }
    });
  }
  function wireCanvas(cv) {
    const at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / K.s, (e.clientY - r.top) / K.s]; };
    const near = (x, y) => { let best = -1, bd = 14 / K.s; K.points.forEach((q, i) => { if (q) { const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = i; } } }); return best; };
    cv.onmousedown = (e) => {
      const [x, y] = at(e), i = near(x, y); if (i < 0) return;
      if (e.altKey) { K.points[i] = null; K.removed[i] = true; P.dirtyPts = true; return render(); }      // Alt+click removes
      K.drag = i; e.preventDefault();
    };
    cv.onmousemove = (e) => {
      const [x, y] = at(e);
      if (K.drag != null) {
        const [W, H] = K.frame;
        K.points[K.drag] = [Math.max(0, Math.min(W - 1, Math.round(x))), Math.max(0, Math.min(H - 1, Math.round(y)))];
        P.dirtyPts = true; drawCanvas(cv); return;
      }
      const i = near(x, y); if (i !== K.hover) { K.hover = i; cv.title = i >= 0 ? `${K.joints[i]} (drag; Alt+click removes it)` : ""; drawCanvas(cv); }
    };
  }
  function mirror() {
    const W = K.frame[0], p = K.points.map((q) => q && [W - 1 - q[0], q[1]]);
    for (const [a, b] of MIRROR) { const t = p[a]; p[a] = p[b]; p[b] = t; }
    K.points = p; K.removed = p.map((q) => q === null); P.dirtyPts = true;
  }
  function addBack(i) {                            // put a removed joint back near its limb partner
    const partner = LIMBS.find(([a, b]) => (a - 1 === i && K.points[b - 1]) || (b - 1 === i && K.points[a - 1]));
    const j = partner ? (partner[0] - 1 === i ? partner[1] - 1 : partner[0] - 1) : 1;
    const q = K.points[j] || [K.frame[0] / 2, K.frame[1] / 2];
    K.points[i] = [q[0] + 30, q[1] + 30]; K.removed[i] = false; P.dirtyPts = true;
  }

  // ------------------------------------------------------------------ center
  const seedRow = () => `<div class="row"><span>Seed</span><span><input class="num" inputmode="decimal" id="cpSeed" value="${P.seed}" min="0" style="width:90px">
    <button class="mini" id="cpDice" title="Random seed">&#x1F3B2;</button></span></div>`;
  async function render() {
    const main = $("cnMain"); if (!main) return;
    main.classList.add("flow");
    drawLeft();
    if (P.method === "describe") {
      main.innerHTML = `<div class="cp-wrap"><div class="cr-card"><h3>Describe the pose</h3>
        <textarea id="cpText" rows="3" placeholder="e.g. sitting on the floor, hugging her knees, looking up">${esc(P.text)}</textarea>
        <div class="row"><span>Frame</span><span class="seg">${["tall", "wide", "square"].map((f) => `<button data-fr="${f}" class="${P.frame === f ? "active" : ""}">${f}</button>`).join("")}</span></div>
        ${seedRow()}
        <div class="btns"><button class="primary" id="cpGo" ${P.job ? "disabled" : ""}>${P.job ? "Rendering..." : "Render pose"}</button></div>
        <div class="note" id="cpMsg">${esc(P.msg)}</div>
        <p class="note">Plain pose words work best (sitting, kneeling, arms raised, looking back). About 30 s: the figure is drawn,
          then its skeleton is read from it. Wide suits lying or reaching poses.</p></div>${resultHtml()}</div>`;
      $("cpText").oninput = (e) => { P.text = e.target.value; };
      main.querySelectorAll("[data-fr]").forEach((b) => b.onclick = () => { P.frame = b.dataset.fr; render(); });
      $("cpGo").onclick = renderDescribe;
    } else if (P.method === "adjust") {
      const list = await poses();
      const withSample = list.filter((p) => p.sample);
      if (!withSample.some((p) => p.id === P.base) && withSample[0]) P.base = withSample[0].id;
      main.innerHTML = `<div class="cp-wrap"><div class="cr-card"><h3>Adjust a pose</h3>
        <div class="cp-pick">${withSample.map((p) => `<button class="cp-pose ${p.id === P.base ? "on" : ""}" data-pb="${p.id}" title="${esc(p.tags || p.id)}">
          <img src="/comic/api/pose_image/${p.id}?kind=sample&t=${p.sample}"><span>${esc(p.id.replace(/^my_/, "my "))}</span></button>`).join("")}</div>
        ${list.length > withSample.length ? `<p class="note">${list.length - withSample.length} pose(s) have no gallery picture yet (Panel mode &rsaquo; Pose gallery &rsaquo; Make samples) and are not listed.</p>` : ""}
        <div class="row"><span>Change</span><input id="cpInstr" value="${esc(P.instr)}" placeholder="e.g. raise the left arm above the head"></div>
        ${seedRow()}
        <div class="btns"><button class="primary" id="cpGo" ${P.job || !P.base ? "disabled" : ""}>${P.job ? "Rendering..." : "Render pose"}</button></div>
        <div class="note" id="cpMsg">${esc(P.msg)}</div>
        <p class="note">Qwen edits the pose's figure (about 1.5 min), then the skeleton is read from it. Left and right are the
          person's own (their left arm is on your right when they face you). Do not use names.</p></div>${resultHtml()}</div>`;
      main.querySelectorAll("[data-pb]").forEach((b) => b.onclick = () => { P.base = b.dataset.pb; render(); });
      $("cpInstr").oninput = (e) => { P.instr = e.target.value; };
      $("cpGo").onclick = renderAdjust;
    } else {
      const list = await poses();
      if (!K) { try { await loadBase(P.base); } catch (e) { P.base = "standing_front"; await loadBase(P.base); } }
      main.innerHTML = `<div class="cp-wrap cp-editor"><div class="cr-card"><h3>Skeleton editor</h3>
        <div class="row"><span>Start from</span><span><select id="cpBase">${list.map((p) => `<option value="${p.id}" ${p.id === P.base ? "selected" : ""}>${esc(p.id)}</option>`).join("")}</select>
          <button class="mini" id="cpLoad">Load</button> <button class="mini" id="cpMirror" title="Flip left / right">Mirror</button></span></div>
        ${K.removed.some(Boolean) ? `<div class="row"><span>Removed</span><span>${K.removed.map((r, i) => r ? `<button class="mini" data-add="${i}" title="Put it back">+ ${esc(K.joints[i])}</button>` : "").join(" ")}</span></div>` : ""}
        ${K.hands ? `<p class="note">This pose has hand lines: the editor keeps body joints only (hands and face are not drawn).</p>` : ""}
        ${seedRow()}
        <div class="btns"><button id="cpPrev" ${P.job ? "disabled" : ""}>${P.job ? "Rendering..." : "Preview figure"}</button></div>
        <div class="note" id="cpMsg">${esc(P.msg)}</div>
        <p class="note">Drag a joint to move it; Alt+click removes it (e.g. a hidden arm). Joints follow OpenPose colors:
          the person's right side is orange / green-yellow, the left side green / blue.</p></div>
        <div class="cp-stage"><canvas id="cpCanvas"></canvas></div>
        ${P.res && P.res.fig ? `<figure class="cp-prevfig"><img src="${P.res.fig.url}"><figcaption>${P.dirtyPts ? "preview (the skeleton changed since)" : "preview"}</figcaption></figure>` : ""}</div>`;
      const cv = $("cpCanvas"); drawCanvas(cv); wireCanvas(cv);
      const pf = main.querySelector(".cp-prevfig img"); if (pf) pf.onload = () => drawCanvas(cv);
      $("cpLoad").onclick = async () => { P.base = $("cpBase").value; await loadBase(P.base); render(); };
      $("cpMirror").onclick = () => { mirror(); render(); };
      main.querySelectorAll("[data-add]").forEach((b) => b.onclick = () => { addBack(+b.dataset.add); render(); });
      $("cpPrev").onclick = previewDrawn;
    }
    if ($("cpSeed")) $("cpSeed").onchange = (e) => { P.seed = Math.max(0, +e.target.value || 0); };
    if ($("cpDice")) $("cpDice").onclick = () => { P.seed = Math.floor(Math.random() * 1e9); $("cpSeed").value = P.seed; };
    main.querySelectorAll("[data-editsk]").forEach((b) => b.onclick = async () => {
      const sk = P.res.skel; P.method = "draw"; await loadBase("standing_front", sk); P.base = "standing_front"; render();
    });
    drawRight();
  }
  function resultHtml() {
    if (!P.res || !P.res.skel) return "";
    return `<div class="cr-card"><h3>Result</h3><div class="cp-result">
      ${P.res.fig ? `<figure><img src="${P.res.fig.url}"><figcaption>figure</figcaption></figure>` : ""}
      <figure><img class="sk" src="${P.res.skel.url}"><figcaption>skeleton (what is saved)</figcaption></figure></div>
      <div class="btns"><button class="mini" data-editsk>Edit skeleton</button></div></div>`;
  }

  window.addEventListener("mouseup", () => { const cv = $("cpCanvas"); if (K && K.drag != null) { K.drag = null; if (cv) drawCanvas(cv); } });
  window.CSPoseCreate = { render, _state: P, _editor: () => K };
  window.addEventListener("resize", () => { const cv = $("cpCanvas"); if (cv && K) drawCanvas(cv); });
})();
