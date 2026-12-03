"""Check the comic bank for broken references. Usage: python check_bank.py <bank_root>"""
import glob, os, sys
import yaml

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paths import BANK_ROOT  # noqa: E402
root = sys.argv[1] if len(sys.argv) > 1 else BANK_ROOT
load = lambda f: yaml.safe_load(open(f, encoding="utf-8"))
issues = []
items = {os.path.basename(os.path.dirname(f)) for f in glob.glob(os.path.join(root, "items", "*", "item.yaml"))} - {"_template"}

for f in sorted(glob.glob(os.path.join(root, "items", "*", "item.yaml"))):
    iid = os.path.basename(os.path.dirname(f))
    it = load(f)
    if iid == "_template": continue
    if it.get("id") != iid: issues.append(f"item {iid}: id field is '{it.get('id')}'")
    st = it.get("states") or {}
    if st.get("default") and st["default"] not in st: issues.append(f"item {iid}: default state '{st['default']}' missing")

for f in sorted(glob.glob(os.path.join(root, "characters", "*", "character.yaml"))):
    cid = os.path.basename(os.path.dirname(f))
    if cid == "_template": continue
    c = load(f)
    if c.get("id") != cid: issues.append(f"{cid}: id field is '{c.get('id')}'")
    outfits, forms = set(c.get("outfits") or {}), c.get("forms") or {}
    variants = {k: v for k, v in (c.get("variants") or {}).items() if k != "default"}
    d = (c.get("variants") or {}).get("default")
    if d and d not in variants: issues.append(f"{cid}: default variant '{d}' missing")
    for i in c.get("items") or []:
        if i not in items: issues.append(f"{cid}: unknown item '{i}'")
    for vn, v in variants.items():
        for o in v.get("outfits", []):
            if o not in outfits: issues.append(f"{cid}/{vn}: unknown outfit '{o}'")
        for fm in v.get("forms", []):
            if fm not in forms: issues.append(f"{cid}/{vn}: unknown form '{fm}'")
        for i in v.get("items") or []:
            if i not in items: issues.append(f"{cid}/{vn}: unknown item '{i}'")
    for fn, fm in forms.items():
        if fm.get("outfit") and fm["outfit"] not in outfits: issues.append(f"{cid} form {fn}: unknown outfit '{fm['outfit']}'")
        if fm.get("variant_override") and fm["variant_override"] not in variants: issues.append(f"{cid} form {fn}: unknown variant '{fm['variant_override']}'")
        for i in (fm.get("items_add") or []) + (fm.get("items_remove") or []):
            if i not in items: issues.append(f"{cid} form {fn}: unknown item '{i}'")
    print(f"{cid}: {len(variants)} variants, {len(forms)} forms, {len(outfits)} outfits, items {c.get('items')}")

print(f"items in bank: {sorted(items)}")
print("\n".join(issues) if issues else "no issues")
sys.exit(1 if issues else 0)
