// Filters the Comic Character dropdowns (variant / outfit / form) to the selected character.
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const DEFAULT = "(default)", NONE = "(none)";

async function refresh(node) {
  const w = (n) => node.widgets?.find((x) => x.name === n);
  const ch = w("character"), va = w("variant"), ou = w("outfit"), fo = w("form");
  if (!ch || !va || !ou || !fo) return;
  let o;
  try {
    const r = await api.fetchApi(`/comic_bank/options?character=${encodeURIComponent(ch.value)}`);
    if (!r.ok) return;
    o = await r.json();
  } catch { return; }
  const variant = va.value === DEFAULT ? o.default_variant : va.value;
  const outfits = (variant && o.variant_outfits?.[variant]) || o.outfits || [];
  const forms = (variant && o.variant_forms?.[variant]) || o.forms || [];
  const set = (widget, first, values) => {
    widget.options.values = [first, ...values];
    if (!widget.options.values.includes(widget.value)) widget.value = first;
  };
  set(va, DEFAULT, o.variants || []);
  set(ou, DEFAULT, outfits);
  set(fo, NONE, forms);
  node.setDirtyCanvas?.(true, true);
}

app.registerExtension({
  name: "comic_bank.character_filter",
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== "ComicCharacter") return;
    const onCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      const r = onCreated?.apply(this, arguments);
      for (const name of ["character", "variant"]) {
        const widget = this.widgets?.find((x) => x.name === name);
        if (!widget) continue;
        const cb = widget.callback;
        widget.callback = (...args) => { const res = cb?.apply(widget, args); refresh(this); return res; };
      }
      setTimeout(() => refresh(this), 0);
      return r;
    };
    const onConfigure = nodeType.prototype.onConfigure;
    nodeType.prototype.onConfigure = function () {
      const r = onConfigure?.apply(this, arguments);
      setTimeout(() => refresh(this), 0);
      return r;
    };
  },
});

// "Comic Studio" in ComfyUI's top menu (and the command palette): opens the app in a new tab.
app.registerExtension({
  name: "comic_studio.open",
  commands: [{ id: "ComicStudio.Open", label: "Open Comic Studio", icon: "pi pi-book",
               function: () => window.open(new URL("comic", window.location.href.replace(/[^/]*$/, "")).href, "_blank") }],
  menuCommands: [{ path: ["Comic Studio"], commands: ["ComicStudio.Open"] }],
});
