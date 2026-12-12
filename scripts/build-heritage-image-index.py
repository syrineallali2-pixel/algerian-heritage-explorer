import csv
import difflib
import html
import json
import math
import os
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "public" / "data"
CATALOG = DATA / "heritage.json"
WIKIDATA = DATA / "raw" / "wikidata" / "wikidata_heritage.csv"
OSM = DATA / "raw" / "osm" / "osm_heritage.geojson"
INDEX = DATA / "heritage-image-index.json"
REVIEW = DATA / "heritage-image-candidates.csv"
USER_AGENT = "AlgerianHeritageExplorer/1.0 (educational image-index preparation)"


def norm(value):
    import unicodedata
    value = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", value).strip()


def file_title(value):
    value = urllib.parse.unquote(str(value or "").strip())
    if not value:
        return ""
    parsed = urllib.parse.urlparse(value)
    if parsed.scheme:
        path = urllib.parse.unquote(parsed.path)
        if "Special:FilePath/" in path:
            value = path.split("Special:FilePath/", 1)[1]
        elif "/wiki/" in path:
            value = path.split("/wiki/", 1)[1]
        else:
            value = path.rsplit("/", 1)[-1]
    value = value.replace("_", " ").strip()
    return value if value.lower().startswith("file:") else "File:" + value


def commons_info(titles):
    result = {}
    titles = list(dict.fromkeys(title for title in titles if title))
    for start in range(0, len(titles), 40):
        batch = titles[start : start + 40]
        params = urllib.parse.urlencode({
            "action": "query", "titles": "|".join(batch), "prop": "imageinfo",
            "iiprop": "url|extmetadata", "iiurlwidth": "640", "format": "json",
        })
        request = urllib.request.Request("https://commons.wikimedia.org/w/api.php?" + params, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                pages = json.load(response).get("query", {}).get("pages", {}).values()
            for page in pages:
                info = (page.get("imageinfo") or [{}])[0]
                metadata = info.get("extmetadata") or {}
                def field(name):
                    value = str((metadata.get(name) or {}).get("value") or "")
                    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", value))).strip()
                thumb = info.get("thumburl") or ""
                source = info.get("descriptionurl") or ""
                if not thumb.startswith("https://") or not source.startswith("https://"):
                    continue
                result[norm(page.get("title"))] = {
                    "thumbnailUrl": thumb,
                    "sourceUrl": source,
                    "creator": field("Artist") or field("Credit"),
                    "license": field("LicenseShortName") or field("UsageTerms") or "",
                    "licenseUrl": field("LicenseUrl"),
                    "credit": field("Credit"),
                    "objectName": field("ObjectName"),
                }
        except Exception as exc:
            print(f"Commons batch {start // 40 + 1} failed: {type(exc).__name__}")
        if start + 40 < len(titles):
            time.sleep(0.15)
    return result


def distance_km(a, b):
    if a is None or b is None:
        return None
    lat1, lon1, lat2, lon2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    dlat, dlon = lat2 - lat1, lon2 - lon1
    hav = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(hav))


def geometry_center(feature):
    points = []
    def visit(value):
        if isinstance(value, list) and len(value) >= 2 and all(isinstance(part, (int, float)) for part in value[:2]):
            points.append((float(value[1]), float(value[0])))
        elif isinstance(value, list):
            for child in value:
                visit(child)
    visit((feature.get("geometry") or {}).get("coordinates"))
    if not points:
        return None
    return (sum(point[0] for point in points) / len(points), sum(point[1] for point in points) / len(points))


def main():
    sites = json.loads(CATALOG.read_text(encoding="utf-8"))["sites"]
    by_id = {site["id"]: site for site in sites}
    by_qid = {site["id"].split(":", 1)[1]: site for site in sites if site["id"].startswith("wikidata:")}
    with WIKIDATA.open(encoding="utf-8-sig", newline="") as handle:
        wikidata_rows = list(csv.DictReader(handle))
    qid_rows = {}
    for row in wikidata_rows:
        qid = (row.get("item") or "").rsplit("/", 1)[-1]
        if qid in by_qid and row.get("image"):
            qid_rows.setdefault(qid, row)

    osm_data = json.loads(OSM.read_text(encoding="utf-8"))
    osm_features = osm_data.get("features", [])
    osm_by_id = {feature.get("id"): feature for feature in osm_features if feature.get("id")}
    pending = {}
    for qid, row in qid_rows.items():
        title = file_title(row.get("image"))
        if title:
            pending.setdefault(title, []).append((by_qid[qid]["id"], "wikidata_qid_exact", by_qid[qid]["name"], True))

    # Exact OSM object IDs and exact Wikidata tags are usable evidence. Category
    # tags and arbitrary external image URLs are review candidates only.
    candidates = []
    for feature in osm_features:
        object_id = str(feature.get("id") or "")
        tags = feature.get("properties", {})
        commons = str(tags.get("wikimedia_commons") or "").strip()
        image = str(tags.get("image") or "").strip()
        qid = str(tags.get("wikidata") or "").strip()
        osm_site = by_id.get("osm:" + object_id)
        qid_site = by_qid.get(qid)
        osm_center = geometry_center(feature)
        if commons.lower().startswith("file:") and qid_site:
            pending.setdefault(file_title(commons), []).append((qid_site["id"], "osm_wikidata_qid_exact", qid_site["name"], True))
        if commons or image:
            site = osm_site or qid_site
            if site:
                candidates.append({"record_id": site["id"], "record_name": site["name"], "wilaya": site["wilaya"],
                    "osm_id": object_id, "osm_name": tags.get("name") or "", "wikidata": qid,
                    "osm_lat": osm_center[0] if osm_center else "", "osm_lon": osm_center[1] if osm_center else "",
                    "wikimedia_commons": commons, "image_url_candidate": image,
                    "match_method": "exact_osm_object_review", "status": "manual_review"})

    info = commons_info(pending.keys())
    approved = {}
    for title, assignments in pending.items():
        metadata = info.get(norm(title))
        if not metadata:
            continue
        for record_id, method, alt, verified in assignments:
            approved.setdefault(record_id, {
                "thumbnailUrl": metadata["thumbnailUrl"],
                "sourceUrl": metadata["sourceUrl"],
                "creator": metadata["creator"],
                "license": metadata["license"],
                "licenseUrl": metadata["licenseUrl"],
                "credit": metadata["credit"],
                "alt": f"{alt} in Algeria",
                "matchMethod": method,
                "verified": verified,
            })

    # Produce conservative name/wilaya candidates for the small set of OSM
    # objects that already carries an image or Commons reference. Never assign
    # these automatically based on similarity.
    similarity_rows = []
    for candidate in list(candidates):
        osmn = norm(candidate["osm_name"])
        if not osmn:
            continue
        osm_center = (float(candidate["osm_lat"]), float(candidate["osm_lon"])) if candidate.get("osm_lat") != "" and candidate.get("osm_lon") != "" else None
        ranked = []
        for site in sites:
            names = [norm(site.get("name")), norm(site.get("nameFr"))]
            similarity = max((difflib.SequenceMatcher(None, osmn, name).ratio() for name in names if name), default=0)
            if similarity < 0.55:
                continue
            same_wilaya = norm(site.get("wilaya")) == norm(candidate["wilaya"]) and norm(site.get("wilaya")) not in {"", "unassigned"}
            site_coords = (site["lat"], site["lon"]) if site.get("lat") is not None and site.get("lon") is not None else None
            distance = distance_km(osm_center, site_coords)
            geo_adjust = 0.15 if same_wilaya else 0
            if distance is not None and distance > 50:
                geo_adjust -= min(0.45, distance / 250)
            ranked.append((similarity + geo_adjust, site, similarity, same_wilaya, distance))
        for score, site, similarity, same_wilaya, distance in sorted(ranked, key=lambda row: row[0], reverse=True)[:3]:
            if site["id"] == candidate["record_id"]:
                continue
            similarity_rows.append({**candidate, "candidate_record_id": site["id"], "candidate_name": site["name"],
                "name_similarity": round(similarity, 3), "same_wilaya": same_wilaya,
                "candidate_lat": site.get("lat") if site.get("lat") is not None else "",
                "candidate_lon": site.get("lon") if site.get("lon") is not None else "",
                "distance_km": round(distance, 2) if distance is not None else "",
                "status": "manual_review"})
    candidates.extend(similarity_rows)

    INDEX.parent.mkdir(parents=True, exist_ok=True)
    INDEX.write_text(json.dumps({"version": 1, "source": "Wikidata P18 exact QID matches and exact OSM object/QID file tags; Wikimedia Commons imageinfo metadata", "images": approved}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    with REVIEW.open("w", encoding="utf-8-sig", newline="") as handle:
        columns = ["record_id", "record_name", "wilaya", "osm_id", "osm_name", "osm_lat", "osm_lon", "wikidata", "wikimedia_commons", "image_url_candidate", "candidate_record_id", "candidate_name", "candidate_lat", "candidate_lon", "distance_km", "name_similarity", "same_wilaya", "match_method", "status"]
        writer = csv.DictWriter(handle, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(candidates)
    print(json.dumps({"approved": len(approved), "unmatched": len(sites) - len(approved), "review_candidates": len(candidates), "catalog_records": len(sites)}, ensure_ascii=True))


if __name__ == "__main__":
    main()
