"""Asset creator (prototype): turnaround sheets for characters, driven by the comic bank.

Usage:
  python creator.py turnaround <character_id> [--variant V] [--outfit O] [--form F] [--seeds 1,2,3] [--tag name]
Queues jobs on the local ComfyUI server; images go to output/comic_creator/.
"""
import argparse, json, os, sys, urllib.request

sys.path.insert(0, os.path.dirname(__file__))
from bank import Bank, split

URL = "http://127.0.0.1:8188"
from paths import BANK_ROOT  # noqa: E402  (<ComfyUI>/user/comic_bank)

SHEET_POS = "multiple views, reference sheet, turnaround, front view, side view, from behind, full body, standing, " \
            "arms at sides, simple background, white background"
SHEET_NEG = "2boys, 3boys, 2girls, 3girls, multiple boys, multiple girls, different outfits, inconsistent clothes, " \
            "weapon, holding weapon, cropped, out of frame"

CONTROLNET = {"openpose": "noob_openpose_pre.safetensors"}


def turnaround_graph(b, pos, neg, seed, prefix, pose="comic_poses/turnaround3_1536x1024.png", W=1536, H=1024,
                     cn_strength=0.85, cn_end=0.75):
    g = b.project["generation"]
    return {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": g["checkpoint"]}},
        "2": {"class_type": "CLIPSetLastLayer", "inputs": {"clip": ["1", 1], "stop_at_clip_layer": -g["clip_skip"]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": pos}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": neg}},
        "10": {"class_type": "ControlNetLoader", "inputs": {"control_net_name": CONTROLNET["openpose"]}},
        "11": {"class_type": "LoadImage", "inputs": {"image": pose}},
        "12": {"class_type": "ControlNetApplyAdvanced", "inputs": {
            "positive": ["3", 0], "negative": ["4", 0], "control_net": ["10", 0], "image": ["11", 0],
            "strength": cn_strength, "start_percent": 0.0, "end_percent": cn_end, "vae": ["1", 2]}},
        "5": {"class_type": "EmptyLatentImage", "inputs": {"width": W, "height": H, "batch_size": 1}},
        "6": {"class_type": "KSampler", "inputs": {
            "model": ["1", 0], "positive": ["12", 0], "negative": ["12", 1], "latent_image": ["5", 0],
            "seed": seed, "steps": g["steps"], "cfg": g["cfg"], "sampler_name": g["sampler"],
            "scheduler": g["scheduler"], "denoise": 1.0}},
        "7": {"class_type": "VAEDecode", "inputs": {"samples": ["6", 0], "vae": ["1", 2]}},
        "8": {"class_type": "SaveImage", "inputs": {"images": ["7", 0], "filename_prefix": prefix}},
    }


def route_assets(graph):
    """LoadImage on a comic_* asset -> ComicLoadImage. Those input folders are junctions into the comic-studio repo, and
    ComfyUI's LoadImage refuses files whose real path is outside input/."""
    for n in graph.values():
        im = n.get("inputs", {}).get("image")
        if n.get("class_type") == "LoadImage" and isinstance(im, str) and im.split("/")[0] in (
                "comic_poses", "comic_refs", "comic_locations"):
            n["class_type"] = "ComicLoadImage"
            n["inputs"] = {"image": im}
    return graph


def queue(graph):
    route_assets(graph)
    req = urllib.request.Request(f"{URL}/prompt", data=json.dumps({"prompt": graph}).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        return json.loads(urllib.request.urlopen(req, timeout=30).read())
    except urllib.error.HTTPError as e:                     # ComfyUI explains validation errors in the body
        body = e.read().decode("utf-8", "replace")
        raise SystemExit(f"ComfyUI rejected the graph ({e.code}):\n{body}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["turnaround"])
    ap.add_argument("character")
    ap.add_argument("--variant"); ap.add_argument("--outfit"); ap.add_argument("--form")
    ap.add_argument("--seeds", default="1001,1002,1003")
    ap.add_argument("--tag", default="")
    ap.add_argument("--cn-strength", type=float, default=0.85)
    ap.add_argument("--cn-end", type=float, default=0.75)
    a = ap.parse_args()

    b = Bank(BANK_ROOT)
    asm = b.assemble(a.character, variant=a.variant, form=a.form, outfit=a.outfit, items=[], solo=False, extra=SHEET_POS)
    pos = asm["pos"]
    neg = ", ".join(dict.fromkeys(split(asm["neg"]) + [t for t in split(SHEET_NEG) if t not in set(split(pos))]))
    print(f"variant={asm['variant']} outfit={asm['outfit']} form={asm['form']}\n+ {pos}\n- {neg}")
    base = f"comic_creator/{a.character}/{asm['variant']}_{asm['form'] or asm['outfit']}_turnaround{('_' + a.tag) if a.tag else ''}"
    for s in [int(x) for x in a.seeds.split(",")]:
        r = queue(turnaround_graph(b, pos, neg, s, f"{base}_s{s}", cn_strength=a.cn_strength, cn_end=a.cn_end))
        print(f"seed {s}: {r.get('prompt_id', '')[:8]} errors: {r.get('node_errors') or 'none'}")


if __name__ == "__main__":
    main()
