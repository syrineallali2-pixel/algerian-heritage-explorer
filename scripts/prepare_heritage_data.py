"""Prepare the Algerian heritage CSV for the interactive web dashboard.

The script uses only Python's standard library so the analysis is reproducible:
    python scripts/prepare_heritage_data.py
"""

from __future__ import annotations

import csv
import json
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "public" / "data" / "heritage_sites.csv"
OUTPUT = ROOT / "public" / "data" / "heritage.json"


def optional_float(value: str) -> float | None:
    try:
        return float(value) if value else None
    except ValueError:
        return None


def main() -> None:
    with INPUT.open(encoding="utf-8-sig", newline="") as source:
        rows = list(csv.DictReader(source))

    sites = []
    for row in rows:
        sites.append(
            {
                "id": row["id"],
                "name": row["name_en"] or row["name_fr"] or row["name_ar"] or "Unnamed heritage site",
                "nameFr": row["name_fr"],
                "nameAr": row["name_ar"],
                "category": row["category"],
                "wilaya": row["wilaya"] or "Unassigned",
                "wilayaCode": row["wilaya_code"],
                "lat": optional_float(row["lat"]),
                "lon": optional_float(row["lon"]),
                "period": row["period"] or "Unspecified",
                "year": optional_float(row["year_start"]),
                "description": row["description"],
                "source": row["source_url"],
            }
        )

    summary = {
        "records": len(sites),
        "geocoded": sum(site["lat"] is not None and site["lon"] is not None for site in sites),
        "wilayas": len({site["wilayaCode"] for site in sites if site["wilayaCode"]}),
        "categories": Counter(site["category"] for site in sites),
        "periods": Counter(site["period"] for site in sites),
    }

    OUTPUT.write_text(
        json.dumps({"summary": summary, "sites": sites}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"Prepared {summary['records']:,} records ({summary['geocoded']:,} geocoded) → {OUTPUT}")


if __name__ == "__main__":
    main()
