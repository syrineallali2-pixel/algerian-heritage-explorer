import csv
import importlib.util
import json
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(r"E:\Algerian Heritage Explorer")
builder_path = ROOT / "scripts" / "build-heritage-image-index.py"
builder_spec = importlib.util.spec_from_file_location("heritage_image_builder", builder_path)
builder = importlib.util.module_from_spec(builder_spec)
builder_spec.loader.exec_module(builder)
commons_info = builder.commons_info
file_title = builder.file_title
norm = builder.norm

DATA = ROOT / "public" / "data"
CATALOG = DATA / "heritage.json"
INDEX = DATA / "heritage-image-index.json"
REVIEW = DATA / "heritage-image-candidates.csv"
P18_CACHE = DATA / "raw" / "wikidata" / "osm_catalog_p18.json"
CURATED = DATA / "raw" / "wikidata" / "osm_catalog_p18_approved.json"


def main():
    sites = json.loads(CATALOG.read_text(encoding="utf-8"))["sites"]
    by_id = {site["id"]: site for site in sites}
    osm = json.loads((DATA / "raw" / "osm" / "osm_heritage.geojson").read_text(encoding="utf-8"))
    qid_sites = defaultdict(list)
    osm_feature_by_record = {}
    for feature in osm.get("features", []):
        feature_id = str(feature.get("id") or "")
        site = by_id.get("osm:" + feature_id)
        qid = str((feature.get("properties") or {}).get("wikidata") or "").strip()
        if site:
            osm_feature_by_record[site["id"]] = feature
            if qid.startswith("Q"):
                qid_sites[qid].append(site)

    p18_cache = json.loads(P18_CACHE.read_text(encoding="utf-8"))["entities"]
    curated = json.loads(CURATED.read_text(encoding="utf-8"))
    titles = sorted(set(curated.values()))
    commons = commons_info([file_title(title) for title in titles])
    index = json.loads(INDEX.read_text(encoding="utf-8"))
    images = index.setdefault("images", {})
    for entry in images.values():
        entry["status"] = "verified"
        entry["verified"] = True

    added = 0
    missing_metadata = []
    for qid, filename in curated.items():
        entity = p18_cache.get(qid) or {}
        p18_values = [
            statement.get("mainsnak", {}).get("datavalue", {}).get("value")
            for statement in (entity.get("claims", {}).get("P18") or [])
        ]
        if filename not in p18_values:
            raise ValueError(f"Curated file is not the entity's P18 value: {qid} / {filename}")
        metadata = commons.get(norm(file_title(filename)))
        if not metadata:
            missing_metadata.append((qid, filename))
            continue
        for site in qid_sites.get(qid, []):
            if site["id"] in images:
                continue
            label = site.get("nameFr") or site.get("name") or site.get("nameAr") or "Heritage place"
            wilaya = site.get("wilaya") or "Algeria"
            images[site["id"]] = {
                "thumbnailUrl": metadata["thumbnailUrl"],
                "sourceUrl": metadata["sourceUrl"],
                "creator": metadata["creator"],
                "license": metadata["license"],
                "licenseUrl": metadata["licenseUrl"],
                "credit": metadata["credit"],
                "alt": f"{label}, {wilaya}",
                "matchMethod": "osm_exact_wikidata_qid_p18",
                "verified": True,
                "status": "verified",
            }
            added += 1

    old_columns = [
        "record_id", "record_name", "wilaya", "osm_id", "osm_name", "osm_lat", "osm_lon",
        "wikidata", "wikimedia_commons", "image_url_candidate", "candidate_record_id",
        "candidate_name", "candidate_lat", "candidate_lon", "distance_km", "name_similarity",
        "same_wilaya", "match_method", "status", "candidate_title", "source_url",
        "source_snippet", "search_query",
    ]
    review_rows = []
    if REVIEW.exists():
        with REVIEW.open(encoding="utf-8-sig", newline="") as handle:
            for row in csv.DictReader(handle):
                if row.get("status") != "verified":
                    row["status"] = "needs_review"
                review_rows.append(row)

    known = {(row.get("record_id"), row.get("wikidata"), row.get("wikimedia_commons")) for row in review_rows}
    for qid, entity in p18_cache.items():
        files = [
            statement.get("mainsnak", {}).get("datavalue", {}).get("value")
            for statement in (entity.get("claims", {}).get("P18") or [])
        ]
        files = [filename for filename in files if filename]
        for site in qid_sites.get(qid, []):
            for filename in files:
                if qid in curated and filename == curated[qid]:
                    continue
                key = (site["id"], qid, "File:" + filename)
                if key in known:
                    continue
                feature = osm_feature_by_record.get(site["id"], {})
                props = feature.get("properties") or {}
                review_rows.append({
                    "record_id": site["id"], "record_name": site.get("name", ""),
                    "wilaya": site.get("wilaya", ""),
                    "osm_id": str(feature.get("id") or ""),
                    "osm_name": props.get("name", ""),
                    "osm_lat": "", "osm_lon": "", "wikidata": qid,
                    "wikimedia_commons": "File:" + filename,
                    "image_url_candidate": "", "candidate_record_id": "",
                    "candidate_name": "", "candidate_lat": "", "candidate_lon": "",
                    "distance_km": "", "name_similarity": "", "same_wilaya": "",
                    "match_method": "wikidata_exact_p18_alternative",
                    "status": "needs_review",
                })
                known.add(key)

    review_ids = set()
    for row in review_rows:
        for key in ("record_id", "candidate_record_id"):
            if row.get(key) in by_id:
                review_ids.add(row[key])
    statuses = {
        site["id"]: "verified" if site["id"] in images else "needs_review" if site["id"] in review_ids else "not_found"
        for site in sites
    }
    index.update({
        "version": 2,
        "source": "Wikidata P18 exact IDs, exact OSM Wikidata tags, and Commons imageinfo metadata",
        "recordStatus": statuses,
        "statusSummary": {
            status: sum(1 for value in statuses.values() if value == status)
            for status in ("verified", "needs_review", "not_found")
        },
        "images": images,
    })
    INDEX.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    with REVIEW.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=old_columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(review_rows)
    print(json.dumps({
        "approved_before": len(images) - added,
        "approved_added": added,
        "approved_after": len(images),
        "needs_review_records": index["statusSummary"]["needs_review"],
        "not_found_records": index["statusSummary"]["not_found"],
        "review_rows": len(review_rows),
        "missing_commons_metadata": missing_metadata,
    }, ensure_ascii=True))


if __name__ == "__main__":
    main()
