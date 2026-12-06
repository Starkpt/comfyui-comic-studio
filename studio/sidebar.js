// Shared sidebar component: every sidebar of the app behaves the same way.
//   - drag grip on the inner edge (resize within limits), double-click it = default width
//   - width remembered (localStorage comicStudio.sb.<key>.w)
//   - optional collapse to a thin rail (button on the inner edge, or click the rail to open it again)
// The width lives in the CSS variable --sb-<key> on <html>; the layouts (studio.css) use it, so restyling the app
// does not touch this behaviour. Sidebars that the app re-renders get their grip back automatically.
(() => {
  const RAIL = 16;                               // collapsed width = the toggle strip (--sb-tog in studio.css)
  const CFG = [
    // key        element                            side     min  max  default  collapsible
    { key: "panel", sel: "#panels", side: "right", min: 240, max: 720, def: 300, collapsible: true, old: "sideW" },
    { key: "plist", sel: "#panelList", side: "left", min: 140, max: 250, def: 200, collapsible: false, old: "plW" },
    { key: "place", sel: "#placeSide", side: "left", min: 180, max: 420, def: 230, collapsible: false },
    { key: "lib-left", sel: "#create .cr-left", side: "left", min: 240, max: 560, def: 340, collapsible: true },
    { key: "lib-right", sel: "#create .cr-right", side: "right", min: 300, max: 680, def: 370, collapsible: false },
    { key: "cn-left", sel: "#createNew .cn-left", side: "left", min: 200, max: 440, def: 260, collapsible: true },
    { key: "cn-right", sel: "#createNew .cn-right", side: "right", min: 240, max: 720, def: 300, collapsible: true },
  ];
  const root = document.documentElement, byKey = {};
  const store = {
    get: (k) => { try { return localStorage.getItem("comicStudio.sb." + k); } catch (e) { return null; } },
    set: (k, v) => { try { v == null ? localStorage.removeItem("comicStudio.sb." + k) : localStorage.setItem("comicStudio.sb." + k, v); } catch (e) { /* private window */ } },
  };
  const clamp = (c, w) => Math.round(Math.max(c.min, Math.min(c.max, w)));
  const width = (c) => clamp(c, +store.get(c.key + ".w") || c.def);
  const isCollapsed = (c) => c.collapsible && store.get(c.key + ".c") === "1";
  const notify = () => window.dispatchEvent(new Event("resize"));      // canvases re-fit (Panel mode listens)

  function apply(c) {
    const col = isCollapsed(c);
    root.style.setProperty("--sb-" + c.key, (col ? RAIL : width(c)) + "px");
    const el = document.querySelector(c.sel);
    if (el) {
      el.classList.toggle("sb-collapsed", col);
      const b = el.querySelector(":scope > .sb-tog");
      if (b) {
        const toLeft = (c.side === "left") !== col;                    // the arrow points where the edge will move
        b.innerHTML = toLeft ? "&#x2039;" : "&#x203A;";
        b.title = col ? "Show the sidebar" : "Collapse the sidebar";
      }
    }
  }
  function attach(c) {
    const el = document.querySelector(c.sel);
    if (!el || el.querySelector(":scope > .sb-grip")) return;
    el.classList.add("sb", "sb-" + c.side);
    const g = document.createElement("div");
    g.className = "sb-grip"; g.title = "Drag to resize; double-click for the default width";
    g.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || isCollapsed(c)) return;
      e.preventDefault(); document.body.classList.add("dragging");
      const r = el.getBoundingClientRect();
      const move = (ev) => { store.set(c.key + ".w", clamp(c, c.side === "left" ? ev.clientX - r.left : r.right - ev.clientX)); apply(c); notify(); };
      const up = () => { document.body.classList.remove("dragging"); window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
      window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
    });
    g.addEventListener("dblclick", () => { store.set(c.key + ".w", null); apply(c); notify(); });
    el.appendChild(g);
    if (c.collapsible) {
      const b = document.createElement("button");
      b.className = "sb-tog"; el.classList.add("sb-hastog");
      b.addEventListener("click", (e) => { e.stopPropagation(); toggle(c.key); });
      el.appendChild(b);
      el.addEventListener("click", () => { if (isCollapsed(c)) toggle(c.key, false); });
    }
    apply(c);
  }
  function toggle(key, collapse) {
    const c = byKey[key]; if (!c || !c.collapsible) return;
    const v = collapse == null ? !isCollapsed(c) : collapse;
    store.set(c.key + ".c", v ? "1" : null); apply(c); notify();
  }
  function reset() { CFG.forEach((c) => { store.set(c.key + ".w", null); store.set(c.key + ".c", null); apply(c); }); notify(); }

  CFG.forEach((c) => {
    byKey[c.key] = c;
    if (c.old && store.get(c.key + ".w") == null) {                    // widths saved before the component existed
      try { const v = localStorage.getItem("comicStudio." + c.old); if (v) store.set(c.key + ".w", v); } catch (e) { /* ignore */ }
    }
    apply(c);
  });
  let queued = false;
  const scan = () => { queued = false; CFG.forEach(attach); };
  function start() {
    scan();
    new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(scan); } })
      .observe(document.getElementById("work") || document.body, { childList: true, subtree: true });
  }
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
  window.CSSidebar = { toggle, reset, width: (key) => width(byKey[key]), collapsed: (key) => isCollapsed(byKey[key]) };
})();
