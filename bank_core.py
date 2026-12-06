"""Comic bank core: load characters/items from YAML and assemble prompts. No ComfyUI imports here,
so the scripts in pipeline/ (also run from the command line) can use it too.

Assembly order: quality -> solo -> identity -> variant -> outfit -> items -> form (add/remove) -> extra.
"""
import glob, os
import yaml


def split(s):
    return [t.strip() for t in (s or "").split(",") if t.strip()]


def dedupe(tags):
    return list(dict.fromkeys(tags))


class BankError(ValueError):
    pass


class Bank:
    def __init__(self, root):
        self.root = root
        self.project = self._load("project.yaml")

    # ---------- loading ----------
    def _load(self, rel):
        path = os.path.join(self.root, rel)
        if not os.path.exists(path):
            raise BankError(f"comic bank file not found: {path}")
        with open(path, encoding="utf-8") as f:
            return yaml.safe_load(f) or {}

    def character(self, cid):
        return self._load(f"characters/{cid}/character.yaml")

    def item(self, iid):
        return self._load(f"items/{iid}/item.yaml")

    def _ids(self, kind, fname):
        return sorted(os.path.basename(os.path.dirname(p))
                      for p in glob.glob(os.path.join(self.root, kind, "*", fname))
                      if not os.path.basename(os.path.dirname(p)).startswith("_"))

    def character_ids(self):
        return self._ids("characters", "character.yaml")

    def item_ids(self):
        return self._ids("items", "item.yaml")

    def location(self, lid):
        L = self._load(f"locations/{lid}/location.yaml")
        extra = os.path.join(self.root, "locations", lid, "views.yaml")    # views made in Comic Studio (camera angles)
        if os.path.exists(extra):
            with open(extra, encoding="utf-8") as f:
                X = yaml.safe_load(f) or {}
            L["views"] = dict(L.get("views") or {}, **{k: v for k, v in X.items() if k != "default"})
        return L

    def location_ids(self):
        return self._ids("locations", "location.yaml")

    def location_names(self):
        """Union of view and lighting names over all locations (for static dropdowns)."""
        Vw, Lt = set(), set()
        for lid in self.location_ids():
            try:
                L = self.location(lid)
            except Exception:
                continue
            Vw |= {k for k in (L.get("views") or {}) if k != "default"}
            Lt |= {k for k in (L.get("lighting") or {}) if k != "default"}
        return sorted(Vw), sorted(Lt)

    def assemble_location(self, lid, view=None, lighting=None):
        """Tags/natural text for a location + its background plate (refs/<view>_<lighting>.png), if one exists."""
        L = self.location(lid)
        views, lights = L.get("views") or {}, L.get("lighting") or {}
        view = view or views.get("default")
        lighting = lighting or lights.get("default")
        if view and view not in views:
            raise BankError(f"location {lid} has no view '{view}' (has: {', '.join(k for k in views if k != 'default')})")
        if lighting and lighting not in lights:
            raise BankError(f"location {lid} has no lighting '{lighting}' (has: {', '.join(k for k in lights if k != 'default')})")
        v, lt = views.get(view) or {}, lights.get(lighting) or {}
        pos = dedupe(split(L.get("tags")) + split(v.get("tags")) + split(lt.get("tags")))
        natural = "; ".join(x for x in (L.get("natural"), v.get("natural"), lt.get("natural")) if x)
        plate = os.path.join(self.root, "locations", lid, "refs", f"{view}_{lighting}.png")
        return {"pos": ", ".join(pos), "neg": ", ".join(split(L.get("negative"))), "natural": natural,
                "plate": plate if os.path.isfile(plate) else None, "view": view, "lighting": lighting,
                "plate_tags": L.get("plate_tags", "")}

    def options(self, cid):
        """Valid choices for one character (used by the UI to filter dropdowns)."""
        c = self.character(cid)
        vs = {k: v for k, v in (c.get("variants") or {}).items() if k != "default"}
        return {"variants": list(vs), "default_variant": (c.get("variants") or {}).get("default"),
                "outfits": list(c.get("outfits") or {}), "forms": list(c.get("forms") or {}),
                "items": list(c.get("items") or []),
                "variant_outfits": {k: v.get("outfits", []) for k, v in vs.items()},
                "variant_forms": {k: v.get("forms", []) for k, v in vs.items()}}

    def all_names(self):
        """Union of variant/outfit/form names over all characters, and item states (for static dropdowns)."""
        V, O, F, S = set(), set(), set(), set()
        for cid in self.character_ids():
            try:
                o = self.options(cid)
            except Exception:
                continue
            V |= set(o["variants"]); O |= set(o["outfits"]); F |= set(o["forms"])
        for iid in self.item_ids():
            try:
                S |= {k for k in (self.item(iid).get("states") or {}) if k != "default"}
            except Exception:
                continue
        return sorted(V), sorted(O), sorted(F), sorted(S)

    # ---------- assembly ----------
    def assemble(self, cid, variant=None, form=None, outfit=None, items=None, item_states=None,
                 extra="", solo=True, mode=None, quality=True, full_body=False, simple_background=False,
                 colors=None):
        """Return dict(pos, neg, natural, variant, outfit, items, form, loras, refs, colors).
        colors: {slot: color} overrides for the outfit's color slots ({top}, {skirt}... in its text)."""
        p, c = self.project["prompt"], self.character(cid)
        vs = c.get("variants") or {}
        forms = c.get("forms") or {}
        if form and form not in forms:
            raise BankError(f"{cid} has no form '{form}'. Valid: {list(forms) or 'none'}")
        fm = forms.get(form) if form else None
        vname = (fm or {}).get("variant_override") or variant or vs.get("default")
        if vs and vname not in vs:
            raise BankError(f"{cid} has no variant '{vname}'. Valid: {[k for k in vs if k != 'default']}")
        v = vs.get(vname, {}) if vname else {}
        outfits = c.get("outfits") or {}
        # outfit "(none)": no bank outfit at all (the layer composes its own clothes, passed in extra)
        oname = None if outfit == "(none)" else (fm or {}).get("outfit") or outfit or (v.get("outfits") or [None])[0]
        if oname and oname not in outfits:
            raise BankError(f"{cid} has no outfit '{oname}'. Valid: {list(outfits)}")
        o = dict(outfits.get(oname, {}) if oname else {})
        # color slots: outfit `colors: {slot: [default, other options...]}`, text uses {slot}
        slots = {k: (v[0] if isinstance(v, list) and v else v) for k, v in (o.get("colors") or {}).items()}
        bad = [k for k in (colors or {}) if k not in slots]
        if bad:
            raise BankError(f"outfit '{oname}' has no color slot {bad}. Slots: {list(slots) or 'none'}")
        slots.update({k: v for k, v in (colors or {}).items() if v})
        if slots:
            for key in ("tags", "natural", "negative"):
                if o.get(key):
                    o[key] = o[key].format_map(slots)
        # respect the variant's allow-lists (e.g. no Bankai for the adult variant)
        if form and "forms" in v and form not in (v.get("forms") or []):
            raise BankError(f"{cid}/{vname} can't take form '{form}'. Allowed: {v.get('forms') or 'none'}")
        if outfit and outfit != "(none)" and "outfits" in v and outfit not in (v.get("outfits") or []):
            raise BankError(f"{cid}/{vname} doesn't use outfit '{outfit}'. Allowed: {v.get('outfits')} "
                            f"(add it to the variant's outfits list in character.yaml if intended)")

        inv = list(items if items is not None else v.get("items", c.get("items") or []))
        if fm:
            inv = [i for i in inv if i not in (fm.get("items_remove") or [])] + list(fm.get("items_add") or [])
        inv = dedupe(inv)
        item_states = item_states or {}

        pos = (split(p["quality_pos"]) if quality else []) + (split(p.get("solo_pos")) if solo else [])
        pos += split(c["identity"]["tags"]) + split(v.get("tags")) + split(o.get("tags"))
        neg = (split(p["quality_neg"]) if quality else []) + (split(p.get("solo_neg")) if solo else [])
        neg += split(c["identity"].get("negative")) + split(v.get("negative")) + split(o.get("negative"))
        nat = [c["identity"].get("natural", ""), v.get("natural", ""), o.get("natural", "")]
        loras, refs = [], {}

        vl = v.get("lora") or {}
        if vl.get("status") == "trained" and vl.get("file"):
            st = vl.get("strength") or {}
            loras.append((vl["file"], st.get("model", 0.8), st.get("clip", 0.8)))
            pos = [vl.get("trigger")] + pos if vl.get("trigger") else pos

        for iid in inv:
            it = self.item(iid)
            states = it.get("states") or {}
            st_name = item_states.get(iid) or states.get("default")
            st = states.get(st_name, {}) or {}
            pos += [t for t in split(it.get("tags")) if t not in set(split(st.get("tags_remove")))] + split(st.get("tags_add"))
            neg += split(it.get("negative"))
            nat += [it.get("natural", ""), st.get("natural", "")]
            il = it.get("lora") or {}
            if il.get("status") == "trained" and il.get("file"):
                s2 = il.get("strength") or {}
                loras.append((il["file"], s2.get("model", 0.8), s2.get("clip", 0.8)))
                if il.get("trigger"): pos.append(il["trigger"])

        if fm:
            rm = set(split(fm.get("tags_remove")))
            pos = [t for t in pos if t not in rm] + split(fm.get("tags_add"))
            neg += split(fm.get("negative_add"))
            nat.append(fm.get("natural", ""))
            if fm.get("lora"):
                loras.append((fm["lora"], 0.8, 0.8))

        pos += split(extra)
        toggles = self.project.get("toggles") or {}
        for on, key in ((full_body, "full_body"), (simple_background, "simple_background")):
            if on and key in toggles:
                t = toggles[key]
                rm = set(split(t.get("conflicts")))
                pos = [x for x in pos if x not in rm] + split(t.get("pos"))
                neg += split(t.get("neg"))
        if (mode or self.project.get("mode")) == "bw":
            pos += split(p.get("bw_pos"))
        # tag_rules: when a positive tag is present, add negatives that keep its side effects away
        # (e.g. "holding sword" -> "pointing, index finger raised")
        for tag, rule in (self.project.get("tag_rules") or {}).items():
            if (rule or {}).get("replace") and any(tag in t for t in pos):   # e.g. "forest green" -> "dark green"
                pos = [t.replace(tag, rule["replace"]) for t in pos]
            if any(tag in t for t in pos):                  # also inside a tag: "forest green" in "forest green sweater"
                neg += split((rule or {}).get("neg"))
        # default_off: effects that only happen on request (project.yaml > default_off), e.g. eye contact, glossy skin.
        # Each rule adds `neg` unless the positive prompt contains one of its `unless` tags.
        for rule in (self.project.get("default_off") or {}).values():
            if not any(t in pos for t in split((rule or {}).get("unless"))):
                neg += split((rule or {}).get("neg"))
        pos = dedupe(pos)
        neg = [t for t in dedupe(neg) if t not in set(pos)]   # never negate something we ask for

        cdir = os.path.join(self.root, "characters", cid)
        vrefs = v.get("refs") or ""
        for key, rel in (("turnaround", os.path.join(vrefs, "turnaround.png")), ("face", os.path.join(vrefs, "face.png")),
                         ("outfit", (o.get("ref") or "")), ("form", (fm or {}).get("ref") or "")):
            if rel:
                path = os.path.join(cdir, rel)
                if os.path.isfile(path):
                    refs[key] = path
        return {"pos": ", ".join(pos), "neg": ", ".join(neg),
                "natural": ". ".join(s.strip().rstrip(".") for s in nat if s and s.strip()) + ".",
                "variant": vname, "outfit": oname, "items": inv, "form": form, "loras": loras, "refs": refs,
                "colors": slots}

    EDIT_MODES = ["swap_held", "swap_anywhere", "add_to_character", "custom"]
    NOUNS = {"weapon": "weapon", "accessory": "accessory", "vehicle": "vehicle", "prop": "object",
             "clothing_piece": "piece of clothing"}
    STYLE = "Draw it in the same anime style and colors as image 1."
    KEEP = "Keep the character's face, hair, clothes, pose and the background unchanged."

    def edit_instruction(self, mode, iid=None, state=None, extra="", keep_unchanged=True):
        """Plain-English Qwen-Edit instruction (image 1 = panel, image 2 = item ref). Returns (text, item_dict|None)."""
        parts, a = [], None
        if iid and mode != "custom":
            it = self.item(iid)
            a = self.assemble_item(iid, state)
            noun = it.get("noun") or self.NOUNS.get(it.get("category"), "object")
            name = it.get("name") or iid
            desc = a["natural"]
            hold = (it.get("hold_hint") or "").strip()      # how it's held, e.g. grip behind the guard
            grip = (it.get("grip_part") or "handle").strip()  # the part the hands hold: hilt, handle, strap...
            if mode == "swap_held":
                parts.append(f"Replace the {noun} the character is holding in image 1 with {name}, the {noun} shown in image 2.")
                parts.append(f"The character in image 1 already holds the {noun} correctly by its {grip}: keep the hands, "
                             f"the {grip} and the {noun}'s position and direction exactly as they are, and only change how the {noun} looks.")
                parts.append(desc)
                parts.append(hold)
                parts.append(f"The character holds only this one {noun}.")
            elif mode == "swap_anywhere":
                parts.append(f"Replace the {noun} in image 1 with {name}, the {noun} shown in image 2.")
                parts.append(desc)
                parts.append(f"There is only this one {noun}.")
            elif mode == "add_to_character":
                parts.append(f"Give the character in image 1 {name}, the {noun} shown in image 2.")
                parts.append(desc)
                parts.append(hold)
            parts.append(self.STYLE)
        if extra and extra.strip():
            parts.append(extra.strip())
        if keep_unchanged:
            parts.append(self.KEEP)
        return " ".join(p.strip() for p in parts if p and p.strip()), a

    def assemble_item(self, iid, state=None, quality=False):
        it = self.item(iid)
        states = it.get("states") or {}
        sname = state or states.get("default")
        if states and sname not in states:
            raise BankError(f"item {iid} has no state '{sname}'. Valid: {[k for k in states if k != 'default']}")
        st = states.get(sname, {}) or {}
        pos = (split(self.project["prompt"]["quality_pos"]) if quality else [])
        pos += [t for t in split(it.get("tags")) if t not in set(split(st.get("tags_remove")))] + split(st.get("tags_add"))
        nat = ". ".join(s.strip().rstrip(".") for s in (it.get("natural", ""), st.get("natural", "")) if s and s.strip()) + "."
        loras, refs = [], {}
        il = it.get("lora") or {}
        if il.get("status") == "trained" and il.get("file"):
            s2 = il.get("strength") or {}
            loras.append((il["file"], s2.get("model", 0.8), s2.get("clip", 0.8)))
        idir = os.path.join(self.root, "items", iid)
        for key, rel in (it.get("refs") or {}).items():
            path = os.path.join(idir, rel)
            if os.path.isfile(path):
                refs[key] = path
        sref = st.get("ref")
        if sref and os.path.isdir(os.path.join(idir, sref)):
            d = os.path.join(idir, sref)
            preferred = [os.path.join(d, n) for n in ("front.png", "sheet.png", "in_hand.png", "carried_on_back.png")]
            others = sorted(glob.glob(os.path.join(d, "*.png"))) + sorted(glob.glob(os.path.join(d, "*.jpg"))) \
                + sorted(glob.glob(os.path.join(d, "*.webp")))
            for p in preferred + others:          # clean made refs first, raw downloads last
                if os.path.isfile(p):
                    refs["state"] = p
                    break
        return {"pos": ", ".join(dedupe(pos)), "neg": ", ".join(dedupe(split(it.get("negative")))), "natural": nat,
                "state": sname, "loras": loras, "refs": refs}
