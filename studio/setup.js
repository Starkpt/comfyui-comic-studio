// Setup check: which node packs and models the app needs, what is missing, download buttons (GET /comic/api/setup,
// POST /comic/api/setup/download). Opens from Documentation > Setup check, and by itself once per browser session when
// something required is missing.
(() => {
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const gb = (v) => v == null ? "" : v >= 1 ? v.toFixed(1) + " GB" : Math.round(v * 1000) + " MB";
  const NEED = { required: "required", training: "for LoRA training", optional: "optional" };
  let timer = null;

  async function get() { const r = await fetch("/comic/api/setup", { cache: "no-store" }); return r.json(); }

  function rowHtml(m) {
    const d = m.download;
    let act;
    if (m.present) act = `<span class="su-ok">&#x2713; installed</span>`;
    else if (d && d.state === "running") act = `<span class="su-prog"><i style="width:${d.total ? Math.min(100, d.got / d.total * 100) : 0}%"></i></span>
      <span class="note">${gb(d.got / 1e9)}${d.total ? " / " + gb(d.total / 1e9) : ""}</span>`;
    else if (m.url) act = `<button class="mini" data-dl="${m.id}">Download</button>${d && d.state === "error" ? `<span class="su-err" title="${esc(d.msg)}">failed: ${esc(d.msg).slice(0, 60)}</span>` : ""}`;
    else if (m.page) act = `<a href="${esc(m.page)}" target="_blank" rel="noopener">Get it (opens the browser)</a>`;
    else if (m.note) act = `<span class="su-err">${esc(m.note)}</span>`;
    else act = `<span class="su-err">missing: put it in ${esc(m.where)}</span>`;
    return `<tr class="${m.present ? "" : "miss"}"><td><b>${esc(m.file)}</b><div class="note">${esc(m.for)}</div></td>
      <td class="note">${esc(m.where)}</td><td class="note">${gb(m.gb)}</td><td class="note">${NEED[m.need] || m.need}</td><td>${act}</td></tr>`;
  }

  function render(ov, s) {
    const miss = s.missing_node_packs.map((p) => p.id);
    const reqMiss = s.models.filter((m) => !m.present && m.need === "required");
    const dlAll = reqMiss.filter((m) => m.url && !(m.download && m.download.state === "running"));
    ov.querySelector(".su-body").innerHTML = `
      <p class="${s.ok ? "su-ok" : "su-err"}">${s.ok ? "Everything the app needs is installed." :
        `Missing: ${[miss.length ? miss.length + " node pack" + (miss.length > 1 ? "s" : "") : "", reqMiss.length ? reqMiss.length + " required model" + (reqMiss.length > 1 ? "s" : "") : ""].filter(Boolean).join(" and ")}.`}</p>
      <h4>Node packs</h4>
      <table class="su-tab">${s.node_packs.map((p) => { const m = s.missing_node_packs.find((x) => x.id === p.id);
        return `<tr class="${m ? "miss" : ""}"><td><b>${esc(p.name)}</b><div class="note">${esc(p.for)}</div></td><td>${m ? `<span class="su-err">missing</span>
          <div class="note">Install it with ComfyUI Manager (search "${esc(p.name)}") or <a href="${esc(p.url)}" target="_blank" rel="noopener">from GitHub</a>, then restart ComfyUI.</div>` : `<span class="su-ok">&#x2713; installed</span>`}</td></tr>`; }).join("")}</table>
      <h4>Models <span class="note">(in ${esc(s.models_dir)})</span>${dlAll.length ? ` <button class="mini primary" id="suAll">Download all missing required (${gb(dlAll.reduce((a, m) => a + (m.gb || 0), 0))})</button>` : ""}</h4>
      <table class="su-tab">${s.models.map(rowHtml).join("")}</table>
      <p class="note">Each model goes into the folder shown next to it (the "ControlNet Aux ckpts" ones are the ControlNet
        pack's own models; it would also fetch them by itself the first time they are used). Your data: ${esc(s.bank)}.
        Downloads keep running if you close this window.</p>`;
    ov.querySelectorAll("[data-dl]").forEach((b) => b.onclick = () => start([s.models.find((m) => m.id === b.dataset.dl)], ov));
    const all = ov.querySelector("#suAll"); if (all) all.onclick = () => start(dlAll, ov);
    const running = s.models.some((m) => m.download && m.download.state === "running");
    clearTimeout(timer); if (running && document.body.contains(ov)) timer = setTimeout(() => refresh(ov), 1500);
  }
  async function refresh(ov) { try { render(ov, await get()); } catch (e) { ov.querySelector(".su-body").textContent = "Setup check failed: " + e.message; } }
  async function start(list, ov) {
    const total = list.reduce((a, m) => a + (m.gb || 0), 0);
    const src = [...new Set(list.map((m) => { try { return new URL(m.url).hostname; } catch (e) { return "?"; } }))].join(", ");
    if (!confirm(`Download ${list.length} model${list.length > 1 ? "s" : ""} (${gb(total)}) from ${src}?\n\n${list.map((m) => "- " + m.file + "  ->  " + m.where).join("\n")}`)) return;
    for (const m of list) await fetch("/comic/api/setup/download", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: m.id }) });
    refresh(ov);
  }

  async function open() {
    let ov = document.getElementById("setupDlg");
    if (!ov) {
      ov = document.createElement("div"); ov.id = "setupDlg";
      ov.innerHTML = `<div class="su-box"><div class="su-head"><h3>Setup check</h3><span class="grow"></span>
        <button class="mini" id="suRe">Check again</button><button class="mini" id="suX" title="Close (Esc)">&#x2715;</button></div><div class="su-body">Checking...</div></div>`;
      document.body.appendChild(ov);
      const key = (e) => { if (e.key === "Escape") close(); };
      const close = () => { clearTimeout(timer); window.removeEventListener("keydown", key); ov.remove(); };
      window.addEventListener("keydown", key);
      ov.onclick = (e) => { if (e.target === ov) close(); };
      ov.querySelector("#suX").onclick = close;
      ov.querySelector("#suRe").onclick = () => refresh(ov);
    }
    refresh(ov);
  }
  window.CSSetup = { open };
  // once per browser session: open by itself when something required is missing
  window.addEventListener("load", async () => {
    try {
      if (sessionStorage.getItem("comicStudio.setupShown")) return;
      const s = await get();
      if (!s.ok) { sessionStorage.setItem("comicStudio.setupShown", "1"); open(); }
    } catch (e) { /* the server answers the app; a failed check must not block it */ }
  });
})();
