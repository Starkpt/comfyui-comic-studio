"""Test a trained character LoRA: the same prompts and seeds with and without the LoRA, on the panel checkpoint.

Usage: python lora_test.py <character_id> <lora file relative to models/loras> [--strength 0.85] [--seeds 11,12]
Prompts (each rendered with and without the LoRA):
  full    - the normal bank prompt (identity + outfit), as panels use it
  trigger - trigger word + outfit + scene only, NO identity tags: shows what the LoRA learned on its own
  new     - full prompt in an outfit/scene that is NOT in the dataset: checks that identity carries over
Output: output/lora_test/<id>/<prompt>_<lora|base>_s<seed>.png
"""
import argparse, os, sys

sys.path.insert(0, os.path.dirname(__file__))
from bank import Bank, split
from creator import BANK_ROOT, queue

NEW = {"1boy": "black leather jacket, white t-shirt, black pants, night, city, neon lights, rain, cowboy shot, walking",
       "1girl": "red winter coat, white scarf, black tights, snow, outdoors, winter, cowboy shot, walking"}


def graph(b, pos, neg, seed, prefix, lora=None, strength=0.85):
    g = b.project["generation"]
    G = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": g["checkpoint"]}},
        "2": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["1", 1], "stop_at_clip_layer": -g["clip_skip"]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": pos}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": neg}},
        "5": {"class_type": "EmptyLatentImage", "inputs": {"width": 896, "height": 1152, "batch_size": 1}},
        "6": {"class_type": "KSampler", "inputs": {
            "model": ["1", 0], "positive": ["3", 0], "negative": ["4", 0], "latent_image": ["5", 0], "seed": seed,
            "steps": g["steps"], "cfg": g["cfg"], "sampler_name": g["sampler"], "scheduler": g["scheduler"], "denoise": 1.0}},
        "7": {"class_type": "VAEDecode", "inputs": {"samples": ["6", 0], "vae": ["1", 2]}},
        "8": {"class_type": "SaveImage", "inputs": {"images": ["7", 0], "filename_prefix": prefix}},
    }
    if lora:                                         # LoRA on the model and on CLIP (the trigger word needs CLIP)
        G["9"] = {"class_type": "LoraLoader", "inputs": {"model": ["1", 0], "clip": ["2", 0], "lora_name": lora,
                                                         "strength_model": strength, "strength_clip": strength}}
        G["3"]["inputs"]["clip"] = G["4"]["inputs"]["clip"] = ["9", 1]
        G["6"]["inputs"]["model"] = ["9", 0]
    return G


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("character"); ap.add_argument("lora")
    ap.add_argument("--strength", type=float, default=0.85)
    ap.add_argument("--seeds", default="11,12")
    a = ap.parse_args()
    b = Bank(BANK_ROOT)
    c = b.character(a.character)
    v = c["variants"][c["variants"]["default"]]
    trigger = v["lora"]["trigger"]
    gender = "1girl" if "1girl" in c["identity"]["tags"] else "1boy"
    first = (v.get("outfits") or list(c["outfits"]))[0]
    full = b.assemble(a.character, outfit=first, extra="upper body, looking to the side, indoors, cafe")
    otags = c["outfits"][first]["tags"].format_map(full["colors"])
    q = b.project["prompt"]["quality_pos"]
    prompts = {
        "full": (f"{trigger}, " + full["pos"], full["neg"]),
        "trigger": (f"{q}, {trigger}, {gender}, solo, {otags}, upper body, looking to the side, indoors, cafe", full["neg"]),
        "new": (f"{q}, {trigger}, {c['identity']['tags']}, solo, {NEW[gender]}",   # identity only, no bank outfit
                ", ".join([b.project["prompt"]["quality_neg"], b.project["prompt"]["solo_neg"], c["identity"]["negative"],
                           "looking at viewer"])),
    }
    lora = a.lora.replace("/", os.sep)               # Windows: subfolder paths need backslashes in API calls
    for name, (pos, neg) in prompts.items():
        for s in [int(x) for x in a.seeds.split(",")]:
            for tag, l in (("lora", lora), ("base", None)):
                r = queue(graph(b, pos, neg, s, f"lora_test/{a.character}/{name}_{tag}_s{s}", l, a.strength))
                print(name, tag, s, r.get("node_errors") or "ok")


if __name__ == "__main__":
    main()
