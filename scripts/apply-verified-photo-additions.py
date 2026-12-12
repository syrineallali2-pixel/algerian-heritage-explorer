import csv
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "public" / "data"
SCRIPTS = ROOT / "scripts"
INDEX = DATA / "heritage-image-index.json"
CATALOG = DATA / "heritage.json"
REVIEW = DATA / "heritage-image-candidates.csv"
MANIFEST = DATA / "raw" / "commons" / "heritage-verified-photo-additions.json"

builder_spec = importlib.util.spec_from_file_location("heritage_image_builder", SCRIPTS / "build-heritage-image-index.py")
builder = importlib.util.module_from_spec(builder_spec)
builder_spec.loader.exec_module(builder)


def main():
    sites = json.loads(CATALOG.read_text(encoding="utf-8"))["sites"]
    by_id = {site["id"]: site for site in sites}
    additions = json.loads(MANIFEST.read_text(encoding="utf-8"))
    for item in additions:
        if item["recordId"] not in by_id:
            raise ValueError(f"Unknown catalogue record: {item['recordId']}")

    old_index = json.loads(INDEX.read_text(encoding="utf-8"))
    images = old_index["images"]
    new_items = [item for item in additions if item["recordId"] not in images]
    metadata_by_file = builder.commons_info([builder.file_title(item["file"]) for item in new_items])
    for item in new_items:
        record_id = item["recordId"]
        metadata = metadata_by_file.get(builder.norm(builder.file_title(item["file"])))
        if not metadata:
            raise RuntimeError(f"Commons imageinfo metadata unavailable: {item['file']}")
        site = by_id[record_id]
        images[record_id] = {
            "thumbnailUrl": metadata["thumbnailUrl"],
            "sourceUrl": metadata["sourceUrl"],
            "creator": metadata["creator"],
            "license": metadata["license"],
            "licenseUrl": metadata["licenseUrl"],
            "credit": metadata["credit"],
            "alt": item["alt"],
            "matchMethod": item["matchMethod"],
            "verified": True,
            "status": "verified",
            "verificationBasis": item["verificationBasis"],
        }

    columns = [
        "record_id", "record_name", "wilaya", "osm_id", "osm_name", "osm_lat", "osm_lon",
        "wikidata", "wikimedia_commons", "image_url_candidate", "candidate_record_id",
        "candidate_name", "candidate_lat", "candidate_lon", "distance_km", "name_similarity",
        "same_wilaya", "match_method", "status", "candidate_title", "source_url",
        "source_snippet", "search_query",
    ]
    with REVIEW.open(encoding="utf-8-sig", newline="") as handle:
        review_rows = list(csv.DictReader(handle))
    # Verified rows no longer need to appear in the candidate review queue.
    review_rows = [
        row for row in review_rows
        if row.get("record_id") not in images and row.get("candidate_record_id") not in images
    ]
    needs_review = set()
    for row in review_rows:
        for field in ("record_id", "candidate_record_id"):
            if row.get(field) in by_id:
                needs_review.add(row[field])
    statuses = {
        site["id"]: "verified" if site["id"] in images
        else "needs_review" if site["id"] in needs_review
        else "not_found"
        for site in sites
    }
    old_index.update({
        "version": 2,
        "recordStatus": statuses,
        "statusSummary": {
            state: sum(value == state for value in statuses.values())
            for state in ("verified", "needs_review", "not_found")
        },
        "images": images,
    })
    INDEX.write_text(json.dumps(old_index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    with REVIEW.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(review_rows)
    print(json.dumps({
        "verified_before": len(images) - len(new_items),
        "verified_added": len(new_items),
        "verified_after": len(images),
        "status_summary": old_index["statusSummary"],
        "review_rows": len(review_rows),
    }, ensure_ascii=True))


if __name__ == "__main__":
    main()
