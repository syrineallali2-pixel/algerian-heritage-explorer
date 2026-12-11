import json
from io import BytesIO
from pathlib import Path
from urllib.request import Request, urlopen

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "public/data/heritage-images.json"
OUT = ROOT / "public/gallery/photos"
OUT.mkdir(parents=True, exist_ok=True)
data = json.loads(MANIFEST.read_text(encoding="utf-8"))
for slide in data["slides"]:
    source = slide.get("image_source")
    if not source:
        raise SystemExit(f"Missing Wikimedia source URL for {slide['id']}")
    request = Request(source, headers={"User-Agent": "AlgerianHeritageGallery/1.0 (educational project)"})
    with urlopen(request, timeout=30) as response:
        image = Image.open(BytesIO(response.read())).convert("RGB")
    image.thumbnail((1200, 900), Image.Resampling.LANCZOS)
    target = OUT / f"{slide['id'].split(':')[-1]}.webp"
    image.save(target, "WEBP", quality=82, method=6)
    print(f"{target.name}: {image.width}x{image.height}, {target.stat().st_size // 1024} KB")
MANIFEST.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
