// Comic Studio Create mode: LoRA training set + training (C4). Card in the center column.
(() => {
  "use strict";
  const C = window.CSCreate, $ = (id) => document.getElementById(id), esc = (s) => C.esc(s);
  const T = { ds: {}, build: null, poll: null, status: {} };   // per asset key: dataset list / build state / training status
  const key = () => `${C.kind}/${C.draft.id}`;

  async function loadDs() {
    if (!C.draft.id) return;
    const k = key();
    T.ds[k] = await C.api(`/comic/api/dataset/${C.kind}/${C.draft.id}`);
    T.status[k] = C.draft.training || {};
    if (T.status[k].status === "running") startPoll();
  }

  async function build() {
    if (T.build) { T.build.stop = true; return; }
    if (!C.draft.id || C.dirty) { await C.saveDraft(); if (!C.draft.id) return; }
    const a = { ...C.draft, kind: C.kind };
    const n = +($("trN").value || 0) || undefined;
    const plan = await C.send("POST", "/comic/api/recipe/asset_dataset_plan", { asset: a, n });
    const start = (T.ds[key()] || []).length;
    T.build = { i: 0, n: plan.n, stop: false, k: key() }; redraw();
    for (let i = 0; i < plan.n && !T.build.stop; i++) {
      T.build.i = i; T.build.msg = `image ${i + 1}/${plan.n}: ${plan.jobs[i].caption.slice(0, 80)}...`; redraw();
      try {
        const seed = Math.floor(Math.random() * 1e9);
        const rec = await C.send("POST", "/comic/api/recipe/asset_dataset_job", { asset: a, i: start + i, seed });
        const r = await C.runJob("asset_dataset_job", { asset: a, i: start + i, seed }, (m) => { T.build.sub = m; const el = $("trMsg"); if (el) el.textContent = `${T.build.msg} (${m})`; });
        await C.send("POST", "/comic/api/dataset_add", { kind: a.kind, id: a.id, image: r.image, caption: rec.caption });
        T.ds[T.build.k] = await C.api(`/comic/api/dataset/${a.kind}/${a.id}`);
      } catch (e) { C.flash(`Dataset image ${i + 1} failed: ${e.message}`, true); }
    }
    T.build = null; redraw();
  }

  async function train(smoke) {
    const k = key(), n = (T.ds[k] || []).length;
    const steps = +$("trSteps").value, rank = +$("trRank").value, lr = +$("trLr").value;
    if (!smoke && !confirm(`Train a LoRA on ${n} images, ${steps} steps (~${Math.round(steps * 2.4 / 60)} min)?\n\n` +
      "Rendering is paused while it trains (the GPU is busy); the app stays usable for editing.")) return;
    try {
      T.status[k] = await C.send("POST", `/comic/api/train/${C.kind}/${C.draft.id}`, { steps, rank, lr, smoke });
      C.flash(smoke ? "Smoke test started (10 steps)." : "Training started.");
      startPoll();
    } catch (e) { C.flash("Training could not start: " + e.message, true); }
    redraw();
  }
  function startPoll() {
    clearInterval(T.poll);
    const kind = C.kind, id = C.draft.id, k = key();
    T.poll = setInterval(async () => {
      try {
        const s = await C.api(`/comic/api/train/${kind}/${id}`);
        T.status[k] = s;
        if (s.status !== "running") {
          clearInterval(T.poll); T.poll = null;
          if (C.draft.id === id) { C.draft = await C.api(`/comic/api/asset/${kind}/${id}`); await C.loadAssets(); C.render(); }
          C.flash(s.status === "done" ? `LoRA ready: ${s.file}` : `Training ${s.status}: ${s.error || ""}`, s.status !== "done");
        }
        if (C.draft.id === id) redraw();
      } catch (e) { /* server busy: try again next tick */ }
    }, 8000);
  }
  async function cancel() {
    if (!confirm("Stop the training? The partial result is discarded.")) return;
    T.status[key()] = await C.send("POST", `/comic/api/train_cancel/${C.kind}/${C.draft.id}`); clearInterval(T.poll); redraw();
  }

  function redraw() { const el = $("crTrainCard"); if (el) C.renderTrain(el); }

  C.renderTrain = (el) => {
    if (!el) return;
    const D = C.draft;
    if (!D.id) { el.innerHTML = `<div class="cr-card"><h3>LoRA training</h3><p class="note">Save the asset first.</p></div>`; return; }
    const k = key();
    if (!T.ds[k]) { el.innerHTML = `<div class="cr-card"><h3>LoRA training</h3><p class="note">loading...</p></div>`; loadDs().then(redraw); return; }
    const ds = T.ds[k], st = T.status[k] || D.training || {}, run = st.status === "running";
    const def = { character: 30, clothing: 24, accessory: 20, item: 20, location: 24 }[C.kind] || 24;
    const steps = Math.max(600, Math.min(2000, Math.round(ds.length * 30 / 100) * 100 || 1000));
    const B = T.build && T.build.k === k ? T.build : null;
    el.innerHTML = `<div class="cr-card"><h3>LoRA training set (${ds.length} images)</h3>
      <div class="row"><span>Images</span><span><input class="num" inputmode="decimal" id="trN" min="4" max="80" value="${def}"> per build
        <button id="trBuild" class="${B ? "danger" : ""}">${B ? "Stop" : ds.length ? "Add more" : "Build dataset"}</button></span></div>
      <div class="note" id="trMsg">${B ? esc(B.msg || "") : `Varied renders with captions written from the asset (${C.kind === "character" ? "poses, expressions, angles, backgrounds; identity tags left out so the trigger word learns them" :
        C.kind === "location" ? "times, weather, angles" : "worn/held by varied people and alone"}). Trigger word: <b>${esc(D.trigger || D.id)}</b>. Remove bad images before training.`}</div>
      ${ds.length ? `<div class="cr-ds">${ds.map((r) => `<figure title="${esc(r.caption)}"><img src="/comic/api/asset_file/${C.kind}/${D.id}/dataset/${r.file}" loading="lazy">
        <figcaption><a data-cap="${r.file}" title="Edit caption">&#x270E;</a><a data-rm="${r.file}" title="Remove from the set">&#x2715;</a></figcaption></figure>`).join("")}</div>` : ""}
      <h3 style="margin-top:12px">Train</h3>
      <div class="row"><span>Steps</span><input class="num" inputmode="decimal" id="trSteps" min="10" max="4000" step="50" value="${st.steps && !run ? st.steps : steps}"></div>
      <div class="row"><span>Rank / LR</span><span><input class="num" inputmode="decimal" id="trRank" value="${st.rank || 16}" min="4" max="64">
        <input class="num" inputmode="decimal" id="trLr" value="${st.lr || 0.001}" step="0.0001"></span></div>
      ${run ? `<div class="cr-bar"><i style="width:${Math.round(100 * (st.step || 0) / st.steps)}%"></i></div>
        <div class="note">Training ${esc(st.tag)}: step ${st.step || 0}/${st.steps}, ${Math.round((st.elapsed || 0) / 60)} min${st.step ? `, about ${Math.round((st.steps - st.step) * (st.elapsed / st.step) / 60)} min left` : ""}</div>
        <div class="btns"><button class="danger" id="trCancel">Cancel training</button></div>` :
        `<div class="btns"><button class="primary" id="trGo" ${ds.length < 8 || B ? "disabled" : ""}>Train LoRA</button>
          <button id="trSmoke" ${ds.length < 2 || B ? "disabled" : ""} title="10 steps: checks memory and wiring in ~2 min">Smoke test</button></div>`}
      ${st.status && !run ? `<div class="note ${st.status === "error" ? "bad" : ""}">Last: ${esc(st.tag || "")} ${esc(st.status)}${st.file ? " &rarr; " + esc(st.file) : ""}${st.error ? ": " + esc(st.error) : ""}</div>` : ""}
      ${D.lora ? `<div class="note">In use: <b>${esc(D.lora)}</b> (renders and panels use it with the trigger word).</div>` : ""}
      <p class="note">~2.4 s/step on the RTX 3070: 1000 steps &asymp; 40 min. Renders wait while it trains.</p></div>`;
    if ($("trBuild")) $("trBuild").onclick = build;
    if ($("trGo")) $("trGo").onclick = () => train(false);
    if ($("trSmoke")) $("trSmoke").onclick = () => train(true);
    if ($("trCancel")) $("trCancel").onclick = cancel;
    el.querySelectorAll("[data-rm]").forEach((a) => a.onclick = async () => {
      await C.send("POST", "/comic/api/dataset_edit", { kind: C.kind, id: D.id, file: a.dataset.rm, delete: true });
      T.ds[k] = await C.api(`/comic/api/dataset/${C.kind}/${D.id}`); redraw();
    });
    el.querySelectorAll("[data-cap]").forEach((a) => a.onclick = async () => {
      const r = ds.find((x) => x.file === a.dataset.cap), c = prompt("Caption:", r.caption); if (c === null) return;
      await C.send("POST", "/comic/api/dataset_edit", { kind: C.kind, id: D.id, file: r.file, caption: c });
      T.ds[k] = await C.api(`/comic/api/dataset/${C.kind}/${D.id}`); redraw();
    });
    el.querySelectorAll(".cr-ds img").forEach((im) => im.onclick = () => window.open(im.src, "_blank"));
  };
})();
