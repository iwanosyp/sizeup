"""The warning triangles on the maps (`docs/warnings-spec.md` (not in the public copy)), drawn for Sizeup, not VicEmergency's
symbols (its licence leaves images out, and G3). A triangle with a "!" in the level's national
colour; Emergency Warning has a white line outside it, the others a black one. Run from the repo:
python3 scripts/warning-icons.py  ->  app/assets/warning/<level>[@2x|@3x].png
"""
from pathlib import Path
from PIL import Image, ImageDraw

BASE = 24  # px at 1x
LEVELS = {
    "ew": ("#E0202F", "#FFFFFF", "#FFFFFF"),
    "wa": ("#FF8A1F", "#000000", "#000000"),
    "adv": ("#FBE032", "#000000", "#000000"),
    "cu": ("#5B7A99", "#000000", "#FFFFFF"),
    "other": ("#8A8F94", "#FFFFFF", "#FFFFFF"),
}
out = Path(__file__).resolve().parent.parent / "app" / "assets" / "warning"
out.mkdir(parents=True, exist_ok=True)
for name, (fill, edge, mark) in LEVELS.items():
    for k, suffix in ((1, ""), (2, "@2x"), (3, "@3x")):
        s = BASE * k * 4  # drawn large, then shrunk, for smooth edges
        im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        pad = s * 0.04
        outer = [(s / 2, pad), (s - pad, s - pad * 1.5), (pad, s - pad * 1.5)]
        d.polygon(outer, fill=edge)
        e = s * 0.12
        inner = [(s / 2, pad + e * 1.7), (s - pad - e * 1.45, s - pad * 1.5 - e * 0.85), (pad + e * 1.45, s - pad * 1.5 - e * 0.85)]
        d.polygon(inner, fill=fill)
        w = s * 0.085
        d.rounded_rectangle([s / 2 - w / 2, s * 0.36, s / 2 + w / 2, s * 0.64], radius=w / 2, fill=mark)
        d.ellipse([s / 2 - w * 0.6, s * 0.70, s / 2 + w * 0.6, s * 0.70 + w * 1.2], fill=mark)
        im.resize((BASE * k, BASE * k), Image.LANCZOS).save(out / f"{name}{suffix}.png")
print("wrote", sorted(p.name for p in out.iterdir()))
