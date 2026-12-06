// Addresses per mode: /comic/panel, /comic/page, /comic/assets/library, /comic/assets/create (/comic/keyframes is
// reserved for the animation mode; until then it opens Panel). /comic and /comic/assets open the default.
// The address follows the mode buttons (history entries, so Back / Forward switch modes) and a reload or a link
// opens that mode. The server serves the same page for all of them (studio_api.py).
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const body = document.body;
  let applying = false;

  function current() {                       // the address for what is on screen
    if (body.classList.contains("create-mode")) return "/comic/assets/" + (body.classList.contains("as-create") ? "create" : "library");
    return window.CS && CS.S.mode === "page" ? "/comic/page" : "/comic/panel";
  }
  function parse(path) {
    const p = path.replace(/\/+$/, "").toLowerCase();
    if (p === "/comic/page") return { mode: "page" };
    if (p === "/comic/assets/create") return { mode: "assets", sub: "create" };
    if (p === "/comic/assets/library") return { mode: "assets", sub: "library" };
    if (p === "/comic/assets") return { mode: "assets" };
    return { mode: "panel" };                // /comic, /comic/panel, /comic/keyframes (not built yet), anything else
  }
  function apply(path) {
    const t = parse(path), inAssets = body.classList.contains("create-mode");
    applying = true;
    try {
      if (t.mode === "assets") {
        if (!inAssets) $("modeCreate").click();
        if (t.sub && body.classList.contains("as-create") !== (t.sub === "create")) $(t.sub === "create" ? "asCreate" : "asLib").click();
      } else {
        const want = t.mode === "page" ? "modePage" : "modePanel";
        if (inAssets || (CS.S.mode === "page") !== (t.mode === "page")) $(want).click();
      }
    } finally { applying = false; }
  }
  function sync() {                          // after a mode button: one history entry per change
    if (applying) return;
    const want = current();
    if (location.pathname !== want) history.pushState({ comic: want }, "", want + location.search + location.hash);
  }

  ["modePanel", "modePage", "modeCreate", "asLib", "asCreate"].forEach((id) => $(id).addEventListener("click", () => setTimeout(sync, 0)));
  window.addEventListener("popstate", () => { apply(location.pathname); });
  (window.CS && CS.ready ? CS.ready : Promise.resolve()).then(() => {
    apply(location.pathname);
    const want = current();                  // tidy the address (/comic -> /comic/panel, keyframes -> panel...)
    if (location.pathname !== want) history.replaceState({ comic: want }, "", want + location.search + location.hash);
  });
  window.CSNav = { current, apply };
})();
