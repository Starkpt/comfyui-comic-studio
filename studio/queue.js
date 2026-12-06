// Render queue: every ComfyUI job of the app goes through CSQueue.run(), and the Queue panel (menu bar button) shows
// and controls them: running job with step progress, waiting jobs (move up / down / to top, cancel), pause / resume,
// finished jobs (thumbnail, time, Retry for failed layer renders), and jobs queued from elsewhere (ComfyUI graph,
// another tab, the command-line scripts: cancel only).
// How the controls work with ComfyUI's API: the app picks each job's prompt_id (UUID) and keeps its graph, so a
// waiting job can be taken out of ComfyUI's queue (POST /queue delete) and put back with the same id at another
// position (POST /prompt with "number": lower runs first). Pause = take the app's waiting jobs out and hold them
// here; Resume = put them back in order. Cancel running = POST /interrupt { prompt_id }.
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const clientId = "comic-studio-" + Math.random().toString(36).slice(2);
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g,
    (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16)));
  const KEEP_DONE = 30;

  const Q = { seen: new Map(),       // prompt id -> first seen (jobs queued outside the app)
    runSeen: new Map(),     // outside jobs seen running: id -> { t, sig } (their time is learned when they end)
    jobs: new Map(),        // prompt_id -> job (this tab's jobs, also finished ones)
    order: [],              // prompt_ids, newest last
    paused: false,
    server: { running: [], pending: [] },   // last /queue answer
    prog: null,             // { id, v, m, node }
    open: false,
  };

  // ------------------------------------------------------------------ time estimates
  // Each finished job's running time is kept per kind (this browser, last 5): the median gives "~1m 10s left" and the
  // waiting jobs' start times. Jobs queued elsewhere are sorted by their nodes (Qwen edit / Illustrious / other).
  const TKEY = "csQueueTimes";
  const times = (() => { try { return JSON.parse(localStorage.getItem(TKEY)) || {}; } catch (e) { return {}; } })();
  function sigOf(extra, graph) {
    if (extra.comic && extra.comic.kind) return extra.comic.kind;
    const ct = Object.values(graph || {}).map((n) => n && n.class_type);
    return ct.includes("TextEncodeQwenImageEditPlus") ? "outside: Qwen" : ct.includes("CheckpointLoaderSimple") ? "outside: Illustrious" : "outside: other";
  }
  function remember(sig, ms) {
    if (!sig || !(ms > 1000)) return;
    times[sig] = [...(times[sig] || []), Math.round(ms / 1000)].slice(-5);
    try { localStorage.setItem(TKEY, JSON.stringify(times)); } catch (e) { /* storage full: no estimates */ }
  }
  function typical(sig) {                    // seconds, or null when this kind never finished here
    const a = [...(times[sig] || [])].sort((x, y) => x - y);
    return a.length ? a[Math.floor(a.length / 2)] : null;
  }
  const fmt = (sec) => (sec >= 60 ? `${Math.floor(sec / 60)}m ${String(Math.round(sec % 60)).padStart(2, "0")}s` : `${Math.round(sec)}s`);
  function leftOf(sig, t0) {                 // running job -> seconds left (null = unknown, -1 = longer than usual)
    const t = typical(sig); if (t == null) return null;
    const left = t - (Date.now() - t0) / 1000;
    return left > 0 ? left : -1;
  }
  const leftText = (l) => (l == null ? "" : l < 0 ? "longer than usual" : `~${fmt(l)} left`);

  // ------------------------------------------------------------------ ComfyUI calls
  const post = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  async function submit(j, number) {
    const body = { prompt: j.prompt, prompt_id: j.id, client_id: clientId, extra_data: { comic: { label: j.label, kind: j.kind } } };
    if (number != null) body.number = number;
    const r = await post("/prompt", body), pj = await r.json().catch(() => ({}));
    if (!r.ok || !pj.prompt_id) throw new Error(pj.error ? (pj.error.message || JSON.stringify(pj.error)) : "ComfyUI rejected the job");
    j.number = pj.number; j.state = "pending"; j.gone = 0;
  }
  async function readQueue() {
    const q = await (await fetch("/queue")).json();
    const row = (x) => ({ number: x[0], id: x[1], extra: x[3] || {}, sig: sigOf(x[3] || {}, x[2]) });
    Q.server = { running: q.queue_running.map(row), pending: q.queue_pending.map(row).sort((a, b) => a.number - b.number) };
    return Q.server;
  }
  // take a waiting job out of ComfyUI's queue; false if it started meanwhile
  async function pull(j) {
    await post("/queue", { delete: [j.id] });
    const s = await readQueue();
    if (s.running.some((x) => x.id === j.id)) { j.state = "running"; return false; }
    return true;
  }

  // ------------------------------------------------------------------ public: run a job
  function run(prompt, opt = {}) {
    const j = { id: uuid(), prompt, label: opt.label || opt.kind || "job", kind: opt.kind || "", onMsg: opt.onMsg || (() => {}),
      retry: opt.retry || null, state: "new", t0: Date.now(), gone: 0 };
    Q.jobs.set(j.id, j); Q.order.push(j.id);
    const p = new Promise((res, rej) => { j.resolve = res; j.reject = rej; });
    (async () => {
      try {
        if (Q.paused) { j.state = "held"; j.onMsg("paused (Queue panel: Resume)"); }
        else { await submit(j); j.onMsg("queued in ComfyUI"); }
      } catch (e) { finish(j, "error", null, e.message); }
      kick(); render();
    })();
    return p;
  }

  function finish(j, state, entry, err) {
    if (j.state === "done" || j.state === "error" || j.state === "cancelled") return;
    j.state = state; j.tEnd = Date.now(); j.err = err || null;
    if (state === "done" && j.tStart) remember(j.kind, j.tEnd - j.tStart);
    if (entry) {
      for (const o of Object.values(entry.outputs || {})) {
        const im = (o.images || []).find((x) => x.type === "output") || (o.images || [])[0];
        if (im) { j.thumb = `/view?filename=${encodeURIComponent(im.filename)}&subfolder=${encodeURIComponent(im.subfolder)}&type=${im.type}`; break; }
      }
    }
    if (state === "done") j.resolve(entry);
    else { const e = new Error(state === "cancelled" ? "cancelled" : err || "job failed"); e.cancelled = state === "cancelled"; j.reject(e); }
    j.prompt = state === "error" ? j.prompt : null;               // keep memory small
    const old = Q.order.filter((id) => ["done", "error", "cancelled"].includes(Q.jobs.get(id).state));
    old.slice(0, Math.max(0, old.length - KEEP_DONE)).forEach((id) => { Q.jobs.delete(id); Q.order.splice(Q.order.indexOf(id), 1); });
    render();
  }

  // ------------------------------------------------------------------ polling (1.5 s while busy, 5 s idle)
  let timer = null, busyPoll = false;
  const active = () => [...Q.jobs.values()].filter((j) => ["pending", "running", "cancelling"].includes(j.state));
  function kick(ms) { clearTimeout(timer); timer = setTimeout(poll, ms == null ? 300 : ms); }
  async function poll() {
    if (busyPoll) return kick(500);
    busyPoll = true;
    try {
      const s = await readQueue();
      const runSet = new Set(s.running.map((x) => x.id)), pend = new Set(s.pending.map((x) => x.id));
      for (const x of s.running) if (!Q.jobs.has(x.id) && !Q.runSeen.has(x.id)) Q.runSeen.set(x.id, { t: Date.now(), sig: x.sig });
      for (const [id, r] of Q.runSeen) if (!runSet.has(id)) { Q.runSeen.delete(id); if (!pend.has(id)) remember(r.sig, Date.now() - r.t); }
      const ahead = (id) => s.pending.filter((x) => x.number < (s.pending.find((y) => y.id === id) || {}).number).length + s.running.length;
      for (const j of active()) {
        if (runSet.has(j.id)) {
          if (j.state === "pending") { j.state = "running"; j.tStart = Date.now(); }
          const p = Q.prog && Q.prog.id === j.id ? ` ${Q.prog.v}/${Q.prog.m}` : "";
          const lt = leftText(leftOf(j.kind, j.tStart || j.t0));
          j.onMsg(`rendering${p} ${secs(j.tStart || j.t0)}${lt ? ", " + lt : ""}`); j.gone = 0; continue;
        }
        if (pend.has(j.id)) { const n = ahead(j.id), w = startsIn(j.id); j.onMsg((n ? `waiting (${n} ahead)` : "waiting") + (w != null ? `, starts in ~${fmt(w)}` : "")); j.gone = 0; continue; }
        const h = await (await fetch(`/history/${j.id}`)).json(), e = h[j.id];
        if (!e) { if (++j.gone >= 3) finish(j, "cancelled"); continue; }   // deleted from outside the app
        const st = e.status || {};
        if (st.status_str === "error") {
          const msgs = st.messages || [];
          if (msgs.some((x) => x[0] === "execution_interrupted")) finish(j, "cancelled");
          else { const m = msgs.find((x) => x[0] === "execution_error"); finish(j, "error", null, m ? `${m[1].node_type}: ${m[1].exception_message}` : "job failed"); }
        } else finish(j, "done", e);
      }
    } catch (e) { /* server restarting: try again */ }
    busyPoll = false;
    render();
    kick(active().length || Q.open ? 1500 : 5000);
  }
  const secs = (t) => `${Math.round((Date.now() - t) / 1000)}s`;
  function startsIn(id) {                    // seconds until a waiting job starts (null = some job ahead has no estimate)
    const S = Q.server, me = S.pending.find((x) => x.id === id); if (!me) return null;
    let sum = 0;
    for (const x of S.running) {
      const j = Q.jobs.get(x.id), r = Q.runSeen.get(x.id);
      const l = leftOf(x.sig, j ? j.tStart || j.t0 : r ? r.t : Date.now());
      if (l == null) return null; sum += Math.max(0, l);
    }
    for (const x of S.pending) { if (x.number >= me.number) break; const t = typical(x.sig); if (t == null) return null; sum += t; }
    return sum;
  }

  // websocket: step progress of this tab's jobs (ComfyUI sends it to the client that queued the job)
  function socket() {
    let ws;
    try { ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?clientId=${clientId}`); }
    catch (e) { return; }
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") return;                    // binary = live previews (not used)
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      const d = m.data || {};
      if (m.type === "progress") { Q.prog = { id: d.prompt_id, v: d.value, m: d.max }; renderProgress(); }
      else if (m.type === "executing" && d.node == null) { Q.prog = null; kick(100); }
      else if (["execution_start", "execution_success", "execution_error", "execution_interrupted"].includes(m.type)) { if (m.type !== "execution_start") Q.prog = null; kick(100); }
      else if (m.type === "status") kick(200);
    };
    ws.onclose = () => setTimeout(socket, 3000);
  }

  // ------------------------------------------------------------------ controls
  async function cancel(id) {
    const j = Q.jobs.get(id);
    if (j && j.state === "held") return finish(j, "cancelled");
    const running = Q.server.running.some((x) => x.id === id);
    if (running) { await post("/interrupt", { prompt_id: id }); if (j) j.state = "cancelling"; }
    else { await post("/queue", { delete: [id] }); if (j && j.state === "pending") finish(j, "cancelled"); }
    kick(100); render();
  }
  async function move(id, where) {                    // where: "up" | "down" | "top"
    const j = Q.jobs.get(id);
    if (!j || j.state !== "pending") return;
    const s = await readQueue(), P = s.pending, i = P.findIndex((x) => x.id === id);
    if (i < 0) return;
    let num;
    if (where === "top" || (where === "up" && i === 1)) { if (i === 0) return; num = P[0].number - 1; }
    else if (where === "up") { if (i === 0) return; num = (P[i - 2].number + P[i - 1].number) / 2; }
    else { if (i === P.length - 1) return; num = i + 2 < P.length ? (P[i + 1].number + P[i + 2].number) / 2 : P[i + 1].number + 1; }
    if (!(await pull(j))) return render();
    try { await submit(j, num); } catch (e) { finish(j, "error", null, e.message); }
    kick(100);
  }
  async function setPaused(p) {
    Q.paused = p;
    if (p) {
      await readQueue();
      const mine = Q.server.pending.filter((x) => Q.jobs.has(x.id)).map((x) => Q.jobs.get(x.id));
      for (const j of mine) if (await pull(j)) { j.state = "held"; j.onMsg("paused (Queue panel: Resume)"); }
    } else {
      const held = Q.order.map((id) => Q.jobs.get(id)).filter((j) => j.state === "held")
        .sort((a, b) => (a.number == null) - (b.number == null) || (a.number || 0) - (b.number || 0));
      for (const j of held) { try { await submit(j, j.number); j.onMsg("queued in ComfyUI"); } catch (e) { finish(j, "error", null, e.message); } }
    }
    kick(100); render();
  }
  function clearDone() {
    Q.order.filter((id) => ["done", "error", "cancelled"].includes(Q.jobs.get(id).state))
      .forEach((id) => { Q.jobs.delete(id); Q.order.splice(Q.order.indexOf(id), 1); });
    render();
  }
  async function cancelMine() {
    const mine = [...Q.jobs.values()].filter((j) => ["held", "pending", "running"].includes(j.state));
    for (const j of mine.filter((j) => j.state !== "running")) await cancel(j.id);
    for (const j of mine.filter((j) => j.state === "running")) await cancel(j.id);
  }

  // ------------------------------------------------------------------ UI
  function counts() {
    const mine = [...Q.jobs.values()], other = [...Q.server.running, ...Q.server.pending].filter((x) => !Q.jobs.has(x.id)).length;
    const n = mine.filter((j) => ["held", "pending", "running", "cancelling"].includes(j.state)).length + other;
    return { n, failed: mine.filter((j) => j.state === "error" && !j.seen).length };
  }
  function renderButton() {
    const b = $("qBtn"); if (!b) return;
    const c = counts();
    $("qCount").textContent = c.n ? c.n : "";
    b.classList.toggle("busy", c.n > 0); b.classList.toggle("failed", c.failed > 0); b.classList.toggle("paused", Q.paused);
    b.title = `Render queue: ${c.n} job${c.n === 1 ? "" : "s"}${Q.paused ? " (paused)" : ""}${c.failed ? `, ${c.failed} failed` : ""} (Q)`;
    renderProgress();
  }
  function renderProgress() {
    const bar = $("qBar"); if (!bar) return;
    const runJ = Q.server.running.find((x) => Q.jobs.has(x.id));
    const p = Q.prog && runJ && Q.prog.id === runJ.id ? Q.prog.v / Q.prog.m : null;
    bar.style.width = p == null ? "0" : Math.round(p * 100) + "%";
    const rb = document.querySelector("#qPanel .q-run .q-prog i");
    if (rb && p != null) rb.style.width = Math.round(p * 100) + "%";
    const rs = document.querySelector("#qPanel .q-run .q-step");
    if (rs && Q.prog) rs.textContent = `step ${Q.prog.v}/${Q.prog.m}`;
  }
  const otherLabel = (x) => (x.extra.comic && x.extra.comic.label ? `${x.extra.comic.label} (another tab)` :
    String(x.extra.client_id || "").startsWith("comic-") ? "Comic Studio job (another tab)" : "ComfyUI job (not from Comic Studio)");
  function render() {
    renderButton();
    const el = $("qPanel");
    if (!el || !Q.open) return;
    const S = Q.server;
    const runRows = S.running.map((x) => {
      const j = Q.jobs.get(x.id), lab = j ? j.label : otherLabel(x);
      const p = Q.prog && Q.prog.id === x.id ? Q.prog : null;
      // jobs queued elsewhere: ComfyUI sends their step progress only to that client -> busy bar, time since first seen
      if (!j && !Q.seen.has(x.id)) Q.seen.set(x.id, Date.now());
      const busy = !j && !p, lt = leftText(leftOf(x.sig, j ? j.tStart || j.t0 : (Q.runSeen.get(x.id) || {}).t || Q.seen.get(x.id)));
      return `<div class="q-row q-run" data-id="${x.id}"><div class="q-main"><b>${esc(lab)}</b>
        <span class="q-sub">${j ? esc(j.kind) + " · " : ""}<span class="q-step">${p ? `step ${p.v}/${p.m}` : busy ? "running (no step info)" : "starting"}</span> · ${secs(j ? j.tStart || j.t0 : Q.seen.get(x.id))}${lt ? " · " + lt : ""}</span>
        <div class="q-prog${busy ? " busy" : ""}"><i style="width:${p ? Math.round(p.v / p.m * 100) : busy ? 30 : 0}%"></i></div></div>
        <button class="mini" data-q="cancel" title="Stop this job">&#x2715;</button></div>`;
    });
    const held = Q.order.map((id) => Q.jobs.get(id)).filter((j) => j.state === "held");
    const pendRows = S.pending.map((x, i) => {
      const j = Q.jobs.get(x.id);
      if (!j) return `<div class="q-row q-other" data-id="${x.id}"><span class="q-num">${i + 1}</span><div class="q-main">${esc(otherLabel(x))}${(() => { const w = startsIn(x.id); return w != null ? `<span class="q-sub">starts in ~${fmt(w)}</span>` : ""; })()}</div>
        <button class="mini" data-q="cancel" title="Remove from the queue">&#x2715;</button></div>`;
      return `<div class="q-row" data-id="${x.id}"><span class="q-num">${i + 1}</span><div class="q-main"><b>${esc(j.label)}</b><span class="q-sub">${esc(j.kind)} · waiting ${secs(j.t0)}${(() => { const w = startsIn(x.id); return w != null ? ` · starts in ~${fmt(w)}` : ""; })()}</span></div>
        <button class="mini" data-q="top" title="Move to the top" ${i ? "" : "disabled"}>&#x2912;</button>
        <button class="mini" data-q="up" title="Move up" ${i ? "" : "disabled"}>&#x25B2;</button>
        <button class="mini" data-q="down" title="Move down" ${i < S.pending.length - 1 ? "" : "disabled"}>&#x25BC;</button>
        <button class="mini" data-q="cancel" title="Remove from the queue">&#x2715;</button></div>`;
    });
    const heldRows = held.map((j) => `<div class="q-row q-held" data-id="${j.id}"><span class="q-num">&#x23F8;</span><div class="q-main"><b>${esc(j.label)}</b>
      <span class="q-sub">${esc(j.kind)} · held while paused</span></div><button class="mini" data-q="cancel" title="Drop this job">&#x2715;</button></div>`);
    const done = Q.order.map((id) => Q.jobs.get(id)).filter((j) => ["done", "error", "cancelled"].includes(j.state)).reverse();
    done.forEach((j) => { if (j.state === "error") j.seen = true; });
    const doneRows = done.map((j) => `<div class="q-row q-${j.state}" data-id="${j.id}">
      <span class="q-thumb" ${j.thumb ? `style="background-image:url('${j.thumb}')"` : ""}></span>
      <div class="q-main"><b>${esc(j.label)}</b><span class="q-sub">${j.state === "done" ? `done in ${Math.round((j.tEnd - (j.tStart || j.t0)) / 1000)}s`
        : j.state === "cancelled" ? "cancelled" : `<span class="q-err" title="${esc(j.err)}">failed: ${esc(j.err)}</span>`}</span></div>
      ${j.state !== "done" && j.retry ? `<button class="mini" data-q="retry" title="Run it again">Retry</button>` : ""}
      <button class="mini" data-q="forget" title="Remove from this list">&#x2715;</button></div>`);
    const anyMine = [...Q.jobs.values()].some((j) => ["held", "pending", "running"].includes(j.state));
    el.innerHTML = `
      <div class="q-head"><b>Render queue</b><span class="grow"></span>
        <button class="mini" data-q="pause" title="${Q.paused ? "Send the held jobs back to ComfyUI" : "Hold this tab's waiting jobs (the running one finishes)"}">${Q.paused ? "&#x25B6; Resume" : "&#x23F8; Pause"}</button>
        <button class="mini" data-q="cancelMine" ${anyMine ? "" : "disabled"} title="Stop and remove all of this tab's jobs">Cancel all</button>
        <button class="mini" data-q="close" title="Close (Q)">&#x2715;</button></div>
      <div class="q-body">
        <div class="q-sec">Running</div>${runRows.join("") || `<div class="q-empty">Nothing running.</div>`}
        <div class="q-sec">Waiting${S.pending.length + held.length ? ` (${S.pending.length + held.length})` : ""}</div>
        ${heldRows.join("")}${pendRows.join("") || (held.length ? "" : `<div class="q-empty">No jobs waiting.</div>`)}
        <div class="q-sec">Finished<span class="grow"></span>${done.length ? `<button class="mini" data-q="clear">Clear</button>` : ""}</div>
        ${doneRows.join("") || `<div class="q-empty">Finished jobs show here (this session).</div>`}
      </div>`;
  }
  function toggle(open) {
    Q.open = open == null ? !Q.open : open;
    $("qPanel").classList.toggle("show", Q.open);
    if (Q.open) { render(); kick(0); }
    renderButton();
  }

  function init() {
    const bar = $("menubar"), st = $("saved");
    if (!bar || $("qBtn")) return;
    const b = document.createElement("button");
    b.id = "qBtn"; b.className = "qbtn"; b.innerHTML = `Queue <span id="qCount"></span><span class="q-bar"><i id="qBar"></i></span>`;
    bar.insertBefore(b, st);
    const pan = document.createElement("div");
    pan.id = "qPanel"; pan.className = "float";
    document.body.appendChild(pan);
    b.onclick = (e) => { e.stopPropagation(); toggle(); };
    pan.addEventListener("click", async (e) => {
      const t = e.target.closest("[data-q]"); if (!t) return;
      e.stopPropagation();
      const row = t.closest(".q-row"), id = row ? row.dataset.id : null, act = t.dataset.q;
      t.disabled = true;
      try {
        if (act === "close") toggle(false);
        else if (act === "pause") await setPaused(!Q.paused);
        else if (act === "cancelMine") await cancelMine();
        else if (act === "clear") clearDone();
        else if (act === "cancel") await cancel(id);
        else if (act === "top" || act === "up" || act === "down") await move(id, act);
        else if (act === "forget") { Q.jobs.delete(id); Q.order.splice(Q.order.indexOf(id), 1); render(); }
        else if (act === "retry") { const j = Q.jobs.get(id); Q.jobs.delete(id); Q.order.splice(Q.order.indexOf(id), 1); render(); if (j && j.retry) j.retry(); }
      } finally { render(); }
    });
    document.addEventListener("mousedown", (e) => { if (Q.open && !e.target.closest("#qPanel") && !e.target.closest("#qBtn")) toggle(false); });
    window.addEventListener("keydown", (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || "") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "q" || e.key === "Q") toggle();
      else if (e.key === "Escape" && Q.open) toggle(false);
    });
    socket(); kick(0);
  }
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", init) : init();

  // outputs of a finished job -> the first image of a node, as /view URLs (what the callers used to build themselves)
  const view = (x) => `/view?filename=${encodeURIComponent(x.filename)}&subfolder=${encodeURIComponent(x.subfolder)}&type=${x.type}`;
  window.CSQueue = { run, clientId, view, toggle, cancel, move, setPaused, _state: Q, _est: { typical, leftOf, startsIn, remember, sigOf } };
})();
