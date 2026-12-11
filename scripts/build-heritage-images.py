import csv
import json
from pathlib import Path

ROOT = Path(r"E:\Algerian Heritage Explorer")
csv_path = ROOT / "public/data/raw/wikidata/wikidata_heritage.csv"
out_path = ROOT / "public/data/heritage-images.json"

rows = list(csv.DictReader(csv_path.open(encoding="utf-8")))
by_id = {}
for row in rows:
    image = (row.get("image") or "").strip()
    if not image:
        continue
    qid = row["item"].rsplit("/", 1)[-1]
    by_id.setdefault(qid, row)

wanted = [
    "Q500367",
    "Q459629",
    "Q3324913",
    "Q457362",
    "Q3330723",
    "Q190048",
    "Q3529269",
    "Q663776",
]


def commons_url(raw: str) -> str:
    url = raw.replace("http://", "https://")
    if "width=" not in url:
        url += ("&" if "?" in url else "?") + "width=1000"
    return url


slides = []
for index, qid in enumerate(wanted):
    row = by_id.get(qid)
    if not row:
        raise SystemExit(f"missing {qid}")
    slides.append(
        {
            "id": f"wikidata:{qid}",
            "pic": f"pic {index + 1}",
            "title": row["itemLabel"],
            "description": row.get("itemDescription") or "",
            "image": f"/gallery/photos/{qid}.webp",
            "image_source": commons_url(row["image"]),
            "source": row["item"],
        }
    )
    print(index + 1, row["itemLabel"])

out_path.write_text(
    json.dumps(
        {
            "source": "Wikidata P18 from public/data/raw/wikidata/wikidata_heritage.csv",
            "licenseNote": "Images remain on Wikimedia Commons; each file keeps its original license.",
            "slides": slides,
        },
        ensure_ascii=False,
        indent=2,
    )
    + "\n",
    encoding="utf-8",
)
print("wrote", out_path)
