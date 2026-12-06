"""Build the creator's option trees (bank/taxonomy/<domain>.yaml) from Danbooru tag-group wiki pages.

    python taxonomy_build.py            # build from the cached pages + counts in bank/taxonomy/_raw
    python taxonomy_build.py --counts   # also (re)fetch post counts for all tags from danbooru.donmai.us

Raw pages: bank/taxonomy/_raw/tg_<group>.json ({"title", "body"} in DText). Post counts: _raw/counts.json.
Each tree = curated groups (gender, height, build, ...) + the relevant Danbooru groups with their own heading /
bullet structure. Tags the model barely knows (< MIN_COUNT posts) are dropped; explicit sexual tags are never
included (users can add their own entries via bank/taxonomy/user/<domain>.yaml).
"""
import json
import os
import re
import sys
import time

import yaml

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from paths import BANK_ROOT  # noqa: E402
TAX = os.path.join(BANK_ROOT, "taxonomy")
RAW = os.path.join(TAX, "_raw")
MIN_COUNT = 150

# never shipped in the generated lists (the user can add anything in the user overlay)
# prefix match (catches plurals: nipples, penises); short words that are prefixes of innocent tags get an explicit
# word end (cum -> not cummerbund, loli -> not lolita fashion)
BLOCK = re.compile(r"\b(cum\b|sex\b|loli\b|shota\b|gag\b|nude\b|anus\b|rape\b|spread legs|spread pussy|pussy|penis|"
                   r"vagina|clitoris|testicle|nipple|areola|genital|sexual|semen|erection|cock\b|precum|"
                   r"masturbat|orgasm|fellatio|cunnilingus|paizuri|ejaculat|bukkake|lactation|condom|dildo|"
                   r"vibrator|panties around|no panties|no bra|pubic|cameltoe|crotch|groin|breast grab|naked|"
                   r"topless|bottomless|ahegao|futanari|bulge|underboob|sideboob|grabbing own breast|breast press|"
                   r"breast squeeze|groping|molest|censor|mosaic|bdsm|bondage|leash|pasties|maebari|"
                   r"wardrobe malfunction|upskirt|pantyshot|undressing|breasts out|ass grab|presenting|fetish)", re.I)
SKIP_HEAD = re.compile(r"see also|related|table of contents|about|notes?$|other tag groups|external|sexual|nsfw|"
                       r"censorship|nudity|genitalia|breast|fetish|members|lewd", re.I)
ONE_HEAD = re.compile(r"\b(colou?r|length|size|gender|count)\b", re.I)


def slug(s):
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")[:48] or "x"


def parse(body):
    """DText -> nested nodes [{label, children, tags?}] following headings (h1-h6) and bullet depth (*, **, ...)."""
    root = {"label": "", "children": [], "lvl": 0}
    heads = [root]
    in_expand = False
    bullets = []                                   # stack of (depth, node)
    for raw in body.splitlines():
        line = raw.strip()
        if line.startswith("[expand"):
            in_expand = True
        if in_expand:
            if "[/expand]" in line:
                in_expand = False
            continue
        m = re.match(r"h([1-6])(?:#[\w-]+)?\.\s*(.+)", line)
        if m:
            lvl, title = int(m.group(1)), re.sub(r"\[\[([^\]|]+\|)?([^\]]+)\]\]", r"\2", m.group(2)).strip()
            while heads[-1]["lvl"] >= lvl:
                heads.pop()
            n = {"label": title, "children": [], "lvl": lvl, "skip": bool(SKIP_HEAD.search(title))}
            heads[-1]["children"].append(n)
            heads.append(n)
            bullets = []
            continue
        m = re.match(r"(\*+)\s*(.*)", line)
        if not m:
            continue
        depth, text = len(m.group(1)), m.group(2)
        text = re.sub(r"!post #\d+:\s*", "", text)
        links = re.findall(r"\[\[([^\]]+)\]\]", text)
        if not links:
            continue
        target = links[0].split("|")[0].strip()
        if target.lower().startswith(("tag group", "list of", "howto", "help:")):
            continue
        label = links[0].split("|")[-1].strip()
        node = {"label": label, "tag": target.lower().replace("_", " "), "children": [], "lvl": 99}
        while bullets and bullets[-1][0] >= depth:
            bullets.pop()
        (bullets[-1][1] if bullets else heads[-1])["children"].append(node)
        bullets.append((depth, node))
    return root["children"]


def load_group(g):
    p = os.path.join(RAW, f"tg_{g}.json")
    if not os.path.exists(p):
        p = os.path.join(RAW, f"w_{g}.json")
    return parse(json.load(open(p, encoding="utf-8"))["body"]) if os.path.exists(p) else []


def head_candidates(label):
    """A heading like "Ponytails" / "Hair buns" usually names the main tag of its section (ponytail, hair bun)."""
    l = re.sub(r"\(.*?\)", "", label).strip().lower()
    c = [l]
    if l.endswith("es"):
        c.append(l[:-2])
    if l.endswith("s"):
        c.append(l[:-1])
    return [x for x in c if x and len(x) < 40]


def all_tags():
    out = set()

    def walk(ns):
        for n in ns:
            if n.get("tag"):
                out.add(n["tag"])
            elif n.get("label"):
                out.update(head_candidates(n["label"]))
            walk(n["children"])
    for f in os.listdir(RAW):
        if f.endswith(".json") and f != "counts.json":
            walk(parse(json.load(open(os.path.join(RAW, f), encoding="utf-8")).get("body", "")))
    return sorted(out)


def fetch_counts():
    import urllib.request
    path = os.path.join(RAW, "counts.json")
    counts = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {}
    todo = [t for t in all_tags() + extra_tags() if t not in counts]
    for i in range(0, len(todo), 100):
        batch = todo[i:i + 100]
        names = ",".join(t.replace(" ", "_") for t in batch)
        url = "https://danbooru.donmai.us/tags.json?limit=1000&search[hide_empty]=no&search[name_comma]=" + \
              urllib.request.quote(names, safe=",")
        rows = json.loads(urllib.request.urlopen(urllib.request.Request(url, headers={
            "User-Agent": "comic-studio-taxonomy/0.1"}), timeout=60).read())
        got = {r["name"].replace("_", " "): r["post_count"] for r in rows}
        for t in batch:
            counts[t] = got.get(t, 0)
        print(f"counts {i + len(batch)}/{len(todo)}")
        time.sleep(1.0)
    json.dump(counts, open(path, "w", encoding="utf-8"), indent=0, sort_keys=True)


# ---------------------------------------------------------------- curated groups (hand-written, Claude)
def L(label, tags, **kw):
    return dict({"label": label, "tags": tags}, **kw)


def R_(label, tags, genders):
    """A race: tags for every gender (str) or per gender (dict), and the genders it offers."""
    g = genders.split()
    if isinstance(tags, dict):
        return {"label": label, "tags": next(iter(tags.values())), "tags_by_gender": tags, "genders": g}
    return {"label": label, "tags": tags, "genders": g}


CURATED = {
    # Only tags with real Danbooru posts (the model learned them). Danbooru has no tags for subjective builds like
    # "slim" or "tall", so those options map to the closest real tags; height itself comes from height_m (scale).
    "body": [
        # Race tags checked on Danbooru 2026-12-02 (all >1,700 posts). Race: tags differ by gender ("cat girl" / "cat boy"); "genders" = which genders the race offers (Create tab).
        {"label": "Race", "pick": "one", "children": [
            R_("Human", "", "male female"),
            R_("Elf", "elf, pointy ears", "male female"),
            R_("Dark elf", {"female": "dark elf, dark skin, pointy ears", "male": "dark elf, dark-skinned male, pointy ears"}, "male female"),
            R_("Orc", "orc, colored skin, green skin, tusks", "male female"),
            R_("Goblin", "goblin, colored skin, green skin, pointy ears", "male female"),
            R_("Dwarf", {"female": "dwarf", "male": "dwarf, beard"}, "male female"),
            R_("Angel", "angel, angel wings, halo", "male female other"),
            R_("Demon", {"female": "demon girl, demon horns, demon tail", "male": "demon boy, demon horns, demon tail"}, "male female"),
            R_("Succubus / Incubus", {"female": "demon girl, demon wings, demon tail, demon horns",     # succubus/incubus: 0 posts
                                       "male": "demon boy, demon wings, demon tail, demon horns"}, "male female"),
            R_("Oni", "oni, oni horns, colored skin", "male female"),
            R_("Vampire", "vampire, fangs, pale skin, red eyes", "male female"),
            R_("Dragon-kin", {"female": "dragon girl, dragon horns, dragon tail", "male": "dragon boy, dragon horns, dragon tail"}, "male female"),
            R_("Cat-folk", {"female": "cat girl, cat ears, cat tail", "male": "cat boy, cat ears, cat tail"}, "male female"),
            R_("Fox-folk", {"female": "fox girl, fox ears, fox tail", "male": "fox boy, fox ears, fox tail"}, "male female"),
            R_("Wolf-folk", {"female": "wolf girl, wolf ears, wolf tail", "male": "wolf boy, wolf ears, wolf tail"}, "male female"),
            R_("Rabbit-folk", {"female": "rabbit girl, rabbit ears", "male": "rabbit boy, rabbit ears"}, "male female"),
            R_("Anthro (furry)", {"female": "furry female, snout, animal nose", "male": "furry male, snout, animal nose"}, "male female"),
            R_("Fairy", "fairy, fairy wings", "male female other"),
            R_("Merfolk", {"female": "mermaid, monster girl", "male": "merman"}, "male female"),
            R_("Lamia", "lamia, monster girl", "female"),
            R_("Harpy", "harpy, monster girl, feathered wings, winged arms, bird legs", "female"),
            R_("Centaur", {"female": "centaur, monster girl", "male": "centaur"}, "male female"),
            R_("Slime", {"female": "slime girl, monster girl", "other": "slime (creature), androgynous"}, "female other"),
            R_("Ghost", "ghost, transparent, floating", "male female other"),
            R_("Undead", "zombie, stitches, grey skin", "male female"),
            R_("Android", "android, robot joints", "male female other"),
            R_("Robot", {"other": "humanoid robot, robot"}, "other")]},
        {"label": "Gender", "pick": "one", "children": [
            L("Male", "1boy, male focus", gender="male", neg="1girl, breasts, androgynous"),
            L("Female", "1girl", gender="female", neg="1boy, male focus"),
            L("Other", "1other, androgynous", gender="other", neg="1boy, 1girl, breasts")]},
        {"label": "Age (adult)", "pick": "one", "children": [
            L("Young adult", ""), L("Adult", ""), L("Mature", "mature male", when={"gender": "male"}),
            L("Mature", "mature female", when={"gender": "female"}), L("Old", "old man", when={"gender": "male"}),
            L("Old", "old woman", when={"gender": "female"}), L("Old", "old", when={"gender": "other"})]},
        {"label": "Height", "pick": "one", "children": [
            L("Very short", "petite"), L("Short", ""), L("Average", ""), L("Tall", "tall female", when={"gender": "female"}),
            L("Tall", "", when={"gender": "male"}), L("Very tall", "tall female, long legs", when={"gender": "female"}),
            L("Very tall", "long legs", when={"gender": "male"}), L("Tall", "", when={"gender": "other"}),
            L("Very tall", "long legs", when={"gender": "other"})]},
        # Frame = proportions only (shoulders, waist, hips, limbs); muscle and fat are Composition, so any frame goes
        # with any composition. Danbooru has few frame tags: broad shoulders, narrow waist, wide hips, long legs, petite.
        {"label": "Frame", "pick": "one", "children": [
            L("Petite", "petite", genders=["female", "other"]),
            L("Long-limbed", "long legs"),
            L("Broad", "broad shoulders, narrow waist", when={"gender": "male"}),
            L("Broad", "broad shoulders", when={"gender": "female"}), L("Broad", "broad shoulders", when={"gender": "other"}),
            L("Hourglass", "narrow waist, wide hips", genders=["female", "other"]),
            L("Pear", "wide hips"),
            L("Stocky", "stocky, broad shoulders, short legs")]},
        {"label": "Composition", "pick": "one", "children": [
            L("Skinny", "skinny"), L("Slim", "(skinny:0.6)"), L("Slender", "(skinny:0.8)"),
            L("Fit", "(toned male:0.7)", when={"gender": "male"}), L("Fit", "(toned:0.5)", when={"gender": "female"}),
            L("Athletic", "toned male, abs", when={"gender": "male"}), L("Athletic", "toned, abs", when={"gender": "female"}),
            L("Muscular", "muscular male", when={"gender": "male"}, children=[
                L("Very muscular", "muscular male, large pectorals, biceps, veins")]),
            L("Muscular", "muscular female", when={"gender": "female"}, children=[
                L("Very muscular", "muscular female, abs, biceps")]),
            L("Fit", "(toned:0.5)", when={"gender": "other"}), L("Athletic", "toned", when={"gender": "other"}),
            L("Muscular", "muscular", when={"gender": "other"}),
            L("Curvy", "curvy, thick thighs"), L("Plump", "plump"),
            L("Overweight", "fat man", when={"gender": "male"}), L("Overweight", "fat", when={"gender": "female"}),
            L("Overweight", "fat", when={"gender": "other"}),
            L("Obese", "obese")]},
        {"label": "Chest", "pick": "one", "when": {"gender": "female"}, "children": [
            L("Flat", "flat chest"), L("Small", "small breasts"), L("Medium", "medium breasts"), L("Large", "large breasts"),
            L("Huge", "huge breasts")]},
        {"label": "Chest", "pick": "one", "when": {"gender": "male"}, "children": [
            L("Flat", ""), L("Defined pecs", "pectorals"), L("Large pecs", "large pectorals")]},
        {"label": "Tan", "pick": "one", "children": [
            L("None", ""), L("Light tan", "(tan:0.6)"), L("Tan", "tan"), L("Tanlines", "tan, tanlines")]},
        {"label": "Markings", "children": [
            L("Tattoo", "tattoo", side=True, children=[L("Arm tattoo", "arm tattoo", side=True),
                                                       L("Back tattoo", "back tattoo"), L("Chest tattoo", "chest tattoo"),
                                                       L("Leg tattoo", "leg tattoo", side=True),
                                                       L("Neck tattoo", "neck tattoo"), L("Face tattoo", "facial tattoo"),
                                                       L("Full-body tattoo", "full-body tattoo")]),
            L("Scar", "scar", side=True, children=[L("Scar on face", "scar on face"), L("Scar across eye", "scar across eye", side=True),
                                                   L("Scar on chest", "scar on chest"), L("Scar on arm", "scar on arm", side=True)]),
            L("Freckles", "freckles"), L("Mole", "mole"), L("Mole under eye", "mole under eye"),
            L("Body markings", "body markings"), L("Bandages", "bandages", side=True), L("Bruise", "bruise"),
            L("Veins", "veins")]},
        {"label": "Limbs", "children": [
            {"label": "Arms", "children": [
                L("Prosthetic arm", "prosthetic arm", side=True), L("Mechanical arm", "single mechanical arm", side=True),
                L("Mechanical arms (both)", "mechanical arms"), L("Amputee (arm)", "amputee", side=True),
                L("Bandaged arm", "bandaged arm", side=True), L("Arm wrap", "arm wrap", side=True)]},
            {"label": "Legs", "children": [
                L("Prosthetic leg", "prosthetic leg", side=True), L("Mechanical legs", "mechanical legs"),
                L("Amputee (leg)", "amputee", side=True), L("Bandaged leg", "bandaged leg", side=True)]},
            {"label": "Hands", "children": [L("Claws", "claws"), L("Long fingernails", "long fingernails")]}]},
    ],
    "face": [
        {"label": "Nose", "children": [
            L("Aquiline", "aquiline nose"), L("Nose bandage", "bandaid on nose"), L("Nosebleed", "nosebleed")]},
        {"label": "Lips", "pick": "one", "children": [
            L("Full", "thick lips"), L("Lipstick", "lipstick"), L("Parted lips", "parted lips")]},
        {"label": "Teeth", "children": [
            L("Fangs", "fangs"), L("Sharp teeth", "sharp teeth"), L("Fang out", "fang out"), L("Missing tooth", "missing tooth"),
            L("Braces", "braces")]},
        {"label": "Facial hair", "when": {"gender": "male"}, "children": [
            L("Stubble", "stubble"), L("Beard", "beard", children=[L("Full beard", "full beard"), L("Goatee", "goatee")]),
            L("Mustache", "mustache"), L("Sideburns", "sideburns")]},
    ],
    "items": [
        {"label": "Size", "pick": "one", "children": [
            L("Miniature", "miniature"), L("Normal", ""), L("Oversized", "oversized object"), L("Huge (weapon)", "huge weapon")]},
        {"label": "Condition", "pick": "one", "children": [
            L("New", "shiny"), L("Worn", "damaged, scratches"), L("Broken", "broken"), L("Bloody", "blood on weapon"),
            L("Rusty", "rust")]},
        # common props the Danbooru groups don't list as items (used by Create > Item)
        {"label": "Common props", "children": [
            L("Shield", "shield"), L("Book", "book"), L("Bag", "bag"), L("Key", "key"), L("Wand", "wand"),
            L("Staff", "staff"), L("Handgun", "handgun"), L("Camera", "camera"), L("Umbrella", "umbrella"),
            L("Lantern", "lantern")]},
        # one weapon in hand: Danbooru has no "holding katana/spear", so holding + the weapon, and keep a second one out
        {"label": "Held weapons", "children": [
            L("Katana (held)", "holding sword, katana", neg="dual wielding, multiple swords"),
            L("Spear (held)", "holding polearm, spear", neg="dual wielding"),
            L("Staff (held)", "holding staff, staff", neg="dual wielding")]},
    ],
    "creatures": [
        {"label": "Fantasy creatures", "children": [
            L("Dragon", "dragon"), L("Wyvern", "wyvern"), L("Unicorn", "unicorn"), L("Pegasus", "pegasus"),
            L("Griffin", "griffin"), L("Phoenix", "phoenix"), L("Golem", "golem"), L("Slime", "slime (creature)")]},
        {"label": "Pose", "pick": "one", "children": [
            L("Standing", "standing"), L("Sitting", "sitting"), L("Lying", "lying"), L("Sleeping", "sleeping, lying"),
            L("Running", "running"), L("Flying", "flying"), L("Swimming", "swimming")]},
        {"label": "Features", "children": [
            L("Wings", "wings"), L("Horns", "horns"), L("Glowing eyes", "glowing eyes"), L("Collar", "collar"),
            L("Scales", "scales"), L("Feathers", "feathers")]},
    ],
    "location": [
        {"label": "Season", "pick": "one", "children": [
            L("Spring", "spring (season), cherry blossoms"), L("Summer", "summer"), L("Autumn", "autumn, autumn leaves"),
            L("Winter", "winter, snow")]},
        {"label": "Time", "pick": "one", "children": [
            L("Morning", "morning"), L("Day", "day"), L("Sunset", "sunset, evening"), L("Twilight", "twilight"),
            L("Night", "night"), L("Dark night", "night, dark")]},
        {"label": "Weather", "pick": "one", "children": [
            L("Clear", "blue sky"), L("Cloudy", "cloudy sky"), L("Overcast", "overcast"), L("Rain", "rain"),
            L("Storm", "storm, lightning"), L("Snow", "snowing"), L("Fog", "fog"), L("Wind", "wind")]},
        {"label": "Interior / exterior", "pick": "one", "children": [L("Indoors", "indoors"), L("Outdoors", "outdoors")]},
        {"label": "Scene details", "children": [
            L("Cherry blossoms", "cherry blossoms"), L("Falling leaves", "falling leaves"), L("Falling petals", "falling petals"),
            L("Puddle", "puddle"), L("Sunlight", "sunlight"), L("Light particles", "light particles")]},
    ],
}


def extra_tags():
    out = set()

    def walk(ns):
        for n in ns:
            for t in (n.get("tags") or "").split(","):
                if t.strip():
                    out.add(t.strip())
            walk(n.get("children") or [])
    for v in CURATED.values():
        walk(v)
    return sorted(out)


# ---------------------------------------------------------------- which Danbooru groups go where
DOMAINS = {
    "body": ("Body", ["skin_color", "body_parts", "shoulders", "hands", "feet", "wings", "posture", "gestures"]),
    "face": ("Face", ["face_tags", "eyes_tags", "ears_tags", "makeup"]),
    "hair": ("Hair", ["hair_styles", "hair_color"]),
    "clothing": ("Clothing", ["attire", "headwear", "legwear", "handwear", "sleeves", "neck_and_neckwear",
                              "cultural_clothing", "fashion_style", "patterns"]),
    "accessories": ("Accessories", ["accessories", "eyewear"]),
    "items": ("Items", ["list_of_weapons", "holding_tags", "technology", "food_tags", "flowers", "sports",
                        "audio_tags"]),
    "creatures": ("Creatures", ["list_of_animals"]),
    "location": ("Location", ["locations", "backgrounds", "image_composition", "lighting", "focus_tags", "water",
                              "fire", "doors_and_gates"]),
}
GROUP_LABEL = {"list_of_weapons": "Weapons", "list_of_animals": "Animals", "holding_tags": "Held objects",
               "audio_tags": "Music & audio", "image_composition": "Shot & composition", "face_tags": "Face & expression",
               "eyes_tags": "Eyes", "ears_tags": "Ears", "neck_and_neckwear": "Neck & neckwear",
               "food_tags": "Food", "body_parts": "Body parts"}
# clothing slot per heading keyword (for the character creator's slots)
SLOTS = [("head", r"head|hat|hair"), ("face", r"face|eye|mask"), ("neck", r"neck|scar"), ("torso", r"shirt|top|torso|jacket|coat|vest|dress"),
         ("legs", r"pants|bottom|skirt|shorts|leg"), ("feet", r"shoe|foot|feet|sock"), ("hands", r"hand|glove|wrist|arm|limb|sleeve"),
         ("full", r"uniform|costume|swimsuit|bodysuit|traditional|cultural")]


def convert(ns, counts, slot=None, used=None):
    """Raw parsed nodes -> tree nodes; drop unknown/rare/blocked tags and empty headings."""
    out = []
    for n in ns:
        if n.get("skip"):
            continue
        s = slot
        if "tag" not in n and n["label"]:
            for name, rx in SLOTS:
                if re.search(rx, n["label"], re.I):
                    s = name; break
        kids = convert(n["children"], counts, s, used)
        if "tag" in n:
            t = n["tag"]
            c = counts.get(t, 0)
            if BLOCK.search(t) or c < MIN_COUNT or t in used:
                if kids:
                    out.extend(kids)                     # keep its good children
                continue
            used.add(t)
            node = {"id": slug(t), "label": n["label"][:1].upper() + n["label"][1:], "tags": t, "count": c}
        else:
            if not kids:
                continue
            node = {"id": slug(n["label"]), "label": n["label"]}
            for cand in head_candidates(n["label"]):       # the heading names its main tag: make it pickable
                if counts.get(cand, 0) >= MIN_COUNT * 10 and cand not in used and not BLOCK.search(cand):
                    used.add(cand); node["tags"] = cand; node["count"] = counts[cand]; break
            if ONE_HEAD.search(n["label"]):
                node["pick"] = "one"
        if s:
            node["slot"] = s
        if kids:
            node["children"] = sorted(kids, key=lambda k: -k.get("count", 10 ** 9)) if "tag" in n else kids
        node["source"] = "danbooru"
        out.append(node)
    return out


GENDERS = ["male", "female", "other"]


def merge_gender(ns):
    """Curated siblings with the same label that only differ by gender (when: {gender}) -> ONE option with tags per
    gender (tags_by_gender) and the genders it exists for (genders). Children follow their parent's gender and are
    merged the same way. So a picker shows "Mature" once; the character's gender decides the tags."""
    out, by = [], {}
    for n in ns:
        n = dict(n)
        g = (n.get("when") or {}).get("gender")
        if not g or set(n["when"]) != {"gender"}:
            if n.get("children"):
                n["children"] = merge_gender(n["children"])
            out.append(n)
            continue
        kids = [dict(c, when=c.get("when") or {"gender": g}) for c in n.get("children") or []]
        m = by.get(n["label"])
        if m is None:
            m = {k: v for k, v in n.items() if k not in ("when", "children", "tags")}
            m["_tags"], m["genders"], m["_kids"] = {}, [], []
            by[n["label"]] = m
            out.append(m)
        m["_tags"][g] = n.get("tags", "")
        m["genders"].append(g)
        m["_kids"] += kids
    for m in by.values():
        T = m.pop("_tags")
        vals = set(T.values())
        if len(vals) == 1:
            m["tags"] = next(iter(vals))
        else:
            m["tags"] = T.get("other", next(iter(T.values())))
            m["tags_by_gender"] = T
        m["genders"] = [x for x in GENDERS if x in m["genders"]]
        if len(m["genders"]) == len(GENDERS):
            del m["genders"]                                       # available for everyone
        kids = m.pop("_kids")
        if kids:
            m["children"] = merge_gender(kids)
    return out


def _tagset(n):
    return {n.get("tags") or ""} | set((n.get("tags_by_gender") or {}).values())


# options replaced by others (not just re-labelled): old id -> new id, so saved picks keep working
RENAMED = {"body": {"ectomorph": "long_limbed", "mesomorph": "broad", "endomorph": "pear", "somatotype": "frame"}}


def aliases_for(old_tree, new_nodes):
    """Old option ids that no longer exist -> the new option with the same label/tags (saved picks keep working)."""
    def idx(ns, out):
        for n in ns:
            out[n["id"]] = n; idx(n.get("children") or [], out)
        return out
    old, new = idx((old_tree or {}).get("nodes") or [], {}), idx(new_nodes, {})
    al, lost = {}, []
    for oid, on in old.items():
        if oid in new:
            continue
        lab, tg = (on.get("label") or "").lower(), _tagset(on)
        cand = [n for n in new.values() if (n.get("label") or "").lower() == lab and tg & _tagset(n)] or \
               [n for n in new.values() if (n.get("label") or "").lower() == lab] or \
               [n for n in new.values() if on.get("tags") and on.get("tags") == n.get("tags")]
        if cand:
            al[oid] = cand[0]["id"]
        else:
            lost.append(oid)
    for a, b in ((old_tree or {}).get("aliases") or {}).items():   # keep earlier aliases, re-pointed
        if a not in new:
            al.setdefault(a, b if b in new else al.get(b, b))
    return al, lost


def curated(ns):
    out = []
    for n in ns:
        node = {"id": slug(n["label"] + ("_" + n["when"]["gender"] if n.get("when") else "")), "label": n["label"]}
        for k in ("tags", "neg", "pick", "when", "side", "gender", "tags_by_gender", "genders"):
            if n.get(k) not in (None, ""):
                node[k] = n[k]
        if n.get("tags") == "":
            node["tags"] = ""
        if n.get("children"):
            node["children"] = curated(n["children"])
        node["source"] = "claude"
        out.append(node)
    return out


def dedupe_ids(ns, seen=None):
    seen = set() if seen is None else seen
    for n in ns:
        base, i = n["id"], 2
        while n["id"] in seen:
            n["id"] = f"{base}_{i}"; i += 1
        seen.add(n["id"])
        dedupe_ids(n.get("children") or [], seen)


def build():
    counts = json.load(open(os.path.join(RAW, "counts.json"), encoding="utf-8"))
    stats = {}
    for dom, (label, groups) in DOMAINS.items():
        nodes = curated(merge_gender(CURATED.get(dom, [])))
        used = set()                                    # curated tags win: the raw lists do not repeat them

        def seed(ns):
            for n in ns:
                lab = (n.get("label") or "").lower()                 # only true duplicates: same label as tag
                used.update(t.strip() for t in _tagset(n) if t and t.strip().lower() == lab)
                seed(n.get("children") or [])
        seed(nodes)
        for g in groups:
            kids = convert(load_group(g), counts, None, used)
            if not kids:
                continue
            nodes.append({"id": slug(GROUP_LABEL.get(g, g)), "label": GROUP_LABEL.get(g, g.replace("_", " ").capitalize()),
                          "children": kids, "source": "danbooru"})
        dedupe_ids(nodes)
        old_path = os.path.join(TAX, f"{dom}.yaml")
        old_tree = yaml.safe_load(open(old_path, encoding="utf-8")) if os.path.exists(old_path) else None
        al, lost = aliases_for(old_tree, nodes)
        ren = RENAMED.get(dom, {})
        old_al = (old_tree or {}).get("aliases") or {}
        al = {a: ren.get(old_al.get(a), ren.get(b, b)) for a, b in al.items()}   # also old aliases that pointed at them
        al.update(ren)                                  # explicit replacements win over the label / tag match
        lost = [x for x in lost if x not in ren]
        tree = {"id": dom, "label": label, "version": 2, "nodes": nodes, "aliases": al}
        if lost:
            print(f"  {dom}: {len(lost)} old ids without a match:", lost[:12])
        head = (f"# Generated by nodes/ComfyUI-ComicBank/pipeline/taxonomy_build.py from Danbooru tag groups (+ curated groups). Do not edit:\n"
                f"# put additions/changes in bank/taxonomy/user/{dom}.yaml (kept across rebuilds).\n")
        with open(os.path.join(TAX, f"{dom}.yaml"), "w", encoding="utf-8") as f:
            f.write(head + yaml.safe_dump(tree, allow_unicode=True, sort_keys=False, width=120))
        stats[dom] = len(used)
    print("tags per domain:", stats)


if __name__ == "__main__":
    if "--counts" in sys.argv:
        fetch_counts()
    build()
