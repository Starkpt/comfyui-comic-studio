// Comic Studio, Assets > Create: the new step-by-step creator. Frame: left sidebar | center | right sidebar (both
// empty for now). The center starts with the type picker; picking a type turns the Create button into
// "Creating - <type>" and shows that type's settings in the top bar (a location: canvas size, print size, scale).
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const LS = {
    get: (k, d) => { try { const v = localStorage.getItem("comicStudio.cn." + k); return v === null ? d : v; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem("comicStudio.cn." + k, v); } catch (e) { /* ignore */ } },
  };
  const ICON = {
    character: `<svg viewBox="0 0 24 24"><circle cx="12" cy="6" r="3.2"/><path d="M5 21v-2.5A5.5 5.5 0 0 1 10.5 13h3a5.5 5.5 0 0 1 5.5 5.5V21"/></svg>`,
    location: `<svg viewBox="0 0 24 24"><path d="M2.5 20.5h19M4 20.5V11l5-3.5 5 3.5v9.5M14 20.5V6.5l3.5-2.5L21 6.5v14M7 13.5h4M7 16.5h4M16.5 9.5h1.5M16.5 13h1.5"/></svg>`,
    item: `<svg viewBox="0 0 24 24"><path d="M20.5 3.5l-9.8 9.8M20.5 3.5l-.6 4-8.4 8.4M20.5 3.5l-4 .6-8.4 8.4M8.1 12.5l3.4 3.4M6 14.6l3.4 3.4M7.7 16.3l-3.7 3.7"/></svg>`,
    pose: `<svg viewBox="0 0 24 24"><circle cx="12" cy="4.5" r="2"/><path d="M12 7v6M12 9l-5-3M12 9l4.5 3.5M12 13l-3.5 7.5M12 13l4 7"/></svg>`,
    creature: `<svg viewBox="0 0 24 24"><path d="M5 14c0-3 3-5 7-5s6 2 7 4l2-1-1 3-2 1c-1 2-3 3-6 3H9l-1 2H6l1-3c-1-1-2-2-2-4z"/><circle cx="17" cy="12" r=".6"/><path d="M15 9l1-3 1 3"/></svg>`,
    clothing: `<svg viewBox="0 0 24 24"><path d="M8.5 3.5L4 6.5l2 4 2-1V20.5h8V9.5l2 1 2-4-4.5-3c-.5 1.5-2 2.5-3.5 2.5S9 5 8.5 3.5z"/></svg>`,
    accessory: `<svg viewBox="0 0 24 24"><path d="M6 4c0 6 2.5 9 6 9s6-3 6-9"/><path d="M12 13v2"/><path d="M12 15l2.4 2.4L12 20l-2.4-2.6z"/></svg>`,
  };
  // top level: who / where / what; Item opens a second picker (the asset kinds stay clothing / accessory / item)
  const TYPES = [["character", "Character", "A person: body, face, hair, clothes"],
                 ["location", "Location", "A place: picture, floor, scale"],
                 ["items", "Item", "Clothing, accessories or objects"], ["creature", "Creature", "An animal, pet or monster"],
                 ["pose", "Pose", "A body pose for the pose library"]];
  const ITEM_TYPES = [["clothing", "Clothing", "A piece of clothing to wear"], ["accessory", "Accessory", "Jewelry, glasses, gloves..."],
                      ["item", "Object", "A held or placed object"]];
  const S = { kind: LS.get("kind", "") || null, W: +LS.get("W", 1216) || 1216, H: +LS.get("H", 832) || 832, dpi: +LS.get("dpi", 300) || 300 };
  const label = (k) => { const it = ITEM_TYPES.find((t) => t[0] === k); return it ? `Item &rsaquo; ${it[1]}` : (TYPES.find((t) => t[0] === k) || [])[1] || k; };
  const snap = (v) => Math.max(256, Math.min(4096, Math.round((+v || 0) / 8) * 8));   // latents need multiples of 8

  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function setKind(k) {
    if (k === "items") { S.kind = null; S.editing = null; S.picking = true; $("asCreate").innerHTML = "Creating - <i>Item</i>"; return render(); }
    S.picking = false;
    if (ITEM_TYPES.some(([t]) => t === k)) LS.set("itemSub", k);
    S.kind = k; S.editing = null; LS.set("kind", k || "");
    $("asCreate").innerHTML = k ? `Creating - <i>${label(k)}</i>` : "Create";
    $("asCreate").title = k ? "Click to pick another type" : "Create a new asset step by step";
    render();
  }
  async function edit(a) {                 // from the Library: reopen the asset's steps (assets saved from Create)
    let full = null;
    try { full = await fetch(`/comic/api/asset/${a.kind}/${a.id}`).then((r) => r.json()); } catch (e) { /* ignore */ }
    const steps = full && (a.kind === "character" ? window.CSCharStep : window.CSFlow && window.CSFlow.has(a.kind) && window.CSFlow);
    if (steps && !full.creator && steps.fromPicks) {           // made in the Library: rebuild the steps from its options
      const r = await steps.fromPicks(full);
      full.creator = r.creator;
      if (r.extraTags) full.extra_tags = [full.extra_tags, r.extraTags].filter(Boolean).join(", ");
      if (window.CS) window.CS.status(`"${a.name}" was made in the Library: its options were put back into the steps` +
        (r.extraTags ? "; the ones without a card are in Extra tags." : "."));
    }
    if (steps) { steps.loadAsset(full); S.kind = a.kind; S.editing = { ...a, steps: true }; LS.set("kind", a.kind); }
    else { S.editing = a; S.kind = null; }
    $("asCreate").innerHTML = `Editing - <i>${esc(a.name)}</i>`;
    $("asCreate").title = "Click to stop editing and pick a type to create";
    render();
  }
  function clearEditing() {               // after "New ...": back to "Creating - <type>"
    if (!S.editing) return;
    S.editing = null; $("asCreate").innerHTML = S.kind ? `Creating - <i>${label(S.kind)}</i>` : "Create";
  }
  window.CSCreateNew = { edit, clearEditing, size: () => [S.W, S.H],
    setSizeQuiet: (w, h) => { S.W = snap(w); S.H = snap(h); LS.set("W", S.W); LS.set("H", S.H); },
    setSize: (w, h) => { S.W = snap(w); S.H = snap(h); LS.set("W", S.W); LS.set("H", S.H); render(); } };

  // "Canvas & scale" box for the right sidebar of every creator (location: editable canvas; character / item: their
  // fixed render size + a real-world size). o = {hm, onHm} (character) or {cm, onCm} (item); o.redraw re-renders the box.
  const REF = 1.70, RENDER = { character: [896, 1152, "full body render"], item: [1024, 1024, "still life render"],
    clothing: [896, 1152, "worn render"], accessory: [1024, 1024, "close-up render"], creature: [1024, 1024, "full body render"] };
  function sizeBox(kind, o = {}) {
    const [w, h, what] = kind === "location" ? [S.W, S.H, ""] : RENDER[kind] || [S.W, S.H, ""];
    const mm = (px) => (px / S.dpi * 25.4).toFixed(0);
    const canvas = kind === "location"
      ? `<div class="cn-sizegrid"><label title="Picture width in pixels (multiple of 8)">W<input class="num" inputmode="decimal" id="sbW" value="${w}" step="8" min="256" max="4096"></label>
         <span class="x">x</span><label title="Picture height in pixels (multiple of 8)">H<input class="num" inputmode="decimal" id="sbH" value="${h}" step="8" min="256" max="4096"></label><span class="u">px</span></div>`
      : `<div class="cn-sizerow"><span>Render</span><b>${w} x ${h} px</b><i>${what}</i></div>`;
    let scale = "";
    if (kind === "location") scale = `<div class="cn-sizerow" title="The scale is measured with a person of this height; character heights are compared to it"><span>Scale</span><b>${REF.toFixed(2)} m person</b></div>
      <div class="cn-sizerow" title="Eye level of the camera; detected from the picture once it is rendered"><span>Horizon</span><b>after render</b></div>`;
    else if (kind === "character") { const hm = o.hm || REF;
      scale = `<div class="cn-sizerow"><span>Height</span><input class="num" inputmode="decimal" id="sbHm" step="0.01" min="0.5" max="3" value="${hm.toFixed(2)}"> m</div>
      <div class="cn-sizerow" title="Panel mode sizes characters against a ${REF.toFixed(2)} m reference person"><span>Scale</span><b>${Math.round(hm / REF * 100)}%</b><i>of the ${REF.toFixed(2)} m reference</i></div>`; }
    else if (kind === "creature") { const sm = o.sm;
      scale = `<div class="cn-sizerow"><span>Size</span><input class="num" inputmode="decimal" id="sbSm" step="0.05" min="0.02" max="50" value="${sm || ""}" placeholder="e.g. 0.5"> m</div>
      <div class="cn-sizerow" title="Real height / length, kept with the creature for sizing it next to characters"><span>Scale</span><b>${sm ? Math.round(sm / REF * 100) + "%" : "-"}</b><i>of a ${REF.toFixed(2)} m person</i></div>`; }
    else if (kind === "item") { const cm = o.cm;
      scale = `<div class="cn-sizerow"><span>Length</span><input class="num" inputmode="decimal" id="sbCm" step="1" min="1" max="2000" value="${cm || ""}" placeholder="e.g. 100"> cm</div>
      <div class="cn-sizerow" title="Real size, kept with the item for sizing it next to characters"><span>Scale</span><b>${cm ? Math.round(cm / (REF * 100) * 100) + "%" : "-"}</b><i>of a ${REF.toFixed(2)} m person</i></div>`; }
    return `<div class="cn-sidebox cn-sizebox"><h4>Canvas &amp; scale</h4>${canvas}
      <div class="cn-sizerow" title="How big the picture prints at this resolution"><span>Print</span><input class="num" inputmode="decimal" id="sbDpi" value="${S.dpi}"> DPI
        <b class="mm">${mm(w)} x ${mm(h)} mm</b></div>${scale}</div>`;
  }
  function bindSizeBox(kind, o = {}) {
    const el = (id) => document.getElementById(id);
    if (el("sbW")) el("sbW").onchange = (e) => { S.W = snap(e.target.value); LS.set("W", S.W); render(); };
    if (el("sbH")) el("sbH").onchange = (e) => { S.H = snap(e.target.value); LS.set("H", S.H); render(); };
    if (el("sbDpi")) el("sbDpi").onchange = (e) => { S.dpi = Math.max(1, +e.target.value || 300); LS.set("dpi", S.dpi); o.redraw && o.redraw(); };
    if (el("sbHm")) el("sbHm").onchange = (e) => o.onHm && o.onHm(Math.max(0.5, Math.min(3, +e.target.value || REF)));
    if (el("sbCm")) el("sbCm").onchange = (e) => o.onCm && o.onCm(Math.max(0, +e.target.value || 0) || null);
    if (el("sbSm")) el("sbSm").onchange = (e) => o.onSm && o.onSm(Math.max(0, +e.target.value || 0) || null);
  }
  window.CSCreateNew.sizeBox = sizeBox; window.CSCreateNew.bindSizeBox = bindSizeBox;

  function render() {
    const main = $("cnMain");
    const live = !S.editing || S.editing.steps;           // editing with steps looks like creating
    const flow = live && (S.kind === "character" || (window.CSFlow && window.CSFlow.has(S.kind)));   // creature uses a flow too
    main.classList.toggle("flow", !!flow);
    if (!(S.kind === "character" && live) && window.CSCharStep) window.CSCharStep.clearSide();
    if (S.editing && !S.editing.steps) {
      const E = S.editing;
      main.innerHTML = `<div class="cn-edit">${E.img ? `<img src="${E.img}">` : ""}<b>${esc(E.name)}</b>
        <span class="note">This ${esc(E.kind)} was made in the Library (not with Create), so it has no steps to reopen: use Quick edit in the Library.</span></div>`;
      return;
    }
    if (!S.kind) {
      const list = S.picking ? ITEM_TYPES : TYPES, last = LS.get("itemSub", "");
      main.innerHTML = `${S.picking ? `<div class="cn-typehead"><button id="cnTypeBack">&#x2039; All types</button><b>What kind of item?</b></div>` : ""}
        <div class="cn-types">${list.map(([k, name, sub]) => `
        <button class="cn-type ${S.picking && k === last ? "last" : ""}" data-k="${k}" title="${sub}">${ICON[k === "items" ? "item" : k]}<b>${name}</b><span>${sub}</span>
          ${S.picking && k === last ? '<i class="cn-lastused">last used</i>' : ""}</button>`).join("")}</div>`;
      if ($("cnTypeBack")) $("cnTypeBack").onclick = () => { S.picking = false; $("asCreate").innerHTML = "Create"; render(); };
      main.querySelectorAll(".cn-type").forEach((b) => b.onclick = () => setKind(b.dataset.k));
      return;
    }
    if (window.CSFlow && window.CSFlow.has(S.kind)) return window.CSFlow.render(main, S.kind);   // location, item
    if (S.kind === "character" && window.CSCharStep) return window.CSCharStep.render(main);
    if (S.kind === "pose" && window.CSPoseCreate) return window.CSPoseCreate.render(main);
    main.innerHTML = `<p class="note">${label(S.kind)}: the creation steps go here.</p>`;
  }

  // a click on "Creating - X" while already on the Create page goes back to the type picker
  // (the state is read on pointerdown, before the Library/Create switch runs)
  let wasOn = false;
  $("asCreate").addEventListener("pointerdown", () => { wasOn = document.body.classList.contains("as-create"); });
  $("asCreate").addEventListener("click", () => { if (wasOn && (S.kind || S.editing || S.picking)) setKind(null); else render(); wasOn = false; });
  $("modeCreate").addEventListener("click", () => render());

  setKind(S.kind);
})();
