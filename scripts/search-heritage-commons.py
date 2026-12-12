import argparse
import csv
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(r"E:\Algerian Heritage Explorer")
DATA = ROOT / "public" / "data"
CATALOG = DATA / "heritage.json"
INDEX = DATA / "heritage-image-index.json"
REVIEW = DATA / "heritage-image-candidates.csv"
RAW_DIR = DATA / "raw" / "commons"
RAW_CACHE = RAW_DIR / "heritage_place_search.json"
USER_AGENT = "AlgerianHeritageExplorer/1.0 (educational image candidate preparation)"
GENERIC = {
    "unnamed heritage site", "unnamed site", "unknown", "unknown heritage site",
    "unknown site", "no name", "not named", "sans nom", "site sans nom",
    "site inconnu", "غير مسمى", "غير معروف", "بدون اسم",
}


def normalize(value):
    return re.sub(r"[^\w\u0600-\u06ff]+", " ", str(value or "").casefold()).strip()


def usable_name(site):
    for key in ("name", "nameFr", "nameAr"):
        name = str(site.get(key) or "").strip()
        norm = normalize(name)
        if norm and norm not in GENERIC:
            return name
    return ""


def query_for(site):
    name = usable_name(site)
    wilaya = str(site.get("wilaya") or "").strip()
    parts = [f'"{name}"', wilaya if wilaya and wilaya != "Unassigned" else "", "Algeria"]
    return " ".join(part for part in parts if part)


def commons_search(record):
    record_id, site, query = record
    params = urllib.parse.urlencode({
        "action": "query", "list": "search", "srsearch": query,
        "srnamespace": "6", "srlimit": "5", "format": "json",
    })
    request = urllib.request.Request(
        "https://commons.wikimedia.org/w/api.php?" + params,
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
    )
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=25) as response:
                payload = json.load(response)
            return record_id, query, payload.get("query", {}).get("search", []), None
        except urllib.error.HTTPError as exc:
            if exc.code == 429 or 500 <= exc.code < 600:
                time.sleep(1.5 * (attempt + 1))
                continue
            return record_id, query, [], f"http_{exc.code}"
        except Exception as exc:
            if attempt < 2:
                time.sleep(2.0 * (attempt + 1))
                continue
            return record_id, query, [], f"{type(exc).__name__}:{str(exc)[:120]}"
    return record_id, query, [], "retries_exhausted"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--finalize", action="store_true", help="use cached Commons responses without making API requests")
    args = parser.parse_args()
    sites = json.loads(CATALOG.read_text(encoding="utf-8"))["sites"]
    by_id = {site["id"]: site for site in sites}
    index = json.loads(INDEX.read_text(encoding="utf-8"))
    status = index.get("recordStatus", {})
    existing = {}
    if RAW_CACHE.exists():
        existing = json.loads(RAW_CACHE.read_text(encoding="utf-8"))

    tasks = []
    for site in sites:
        if site["id"] in index.get("images", {}) or status.get(site["id"]) != "not_found" or not usable_name(site):
            continue
        query = query_for(site)
        tasks.append((site["id"], site, query))

    results = dict(existing)
    todo = [] if args.finalize else [task for task in tasks if task[0] not in results or results[task[0]].get("error")]
    print(f"Commons named-place searches: {len(todo)} remaining of {len(tasks)} candidates", flush=True)
    completed = 0
    with ThreadPoolExecutor(max_workers=3) as pool:
        futures = [pool.submit(commons_search, task) for task in todo]
        for future in as_completed(futures):
            record_id, query, hits, error = future.result()
            results[record_id] = {"query": query, "hits": hits, "error": error}
            completed += 1
            if completed % 100 == 0:
                print(f"Commons search progress: {completed}/{len(todo)}", flush=True)
                RAW_DIR.mkdir(parents=True, exist_ok=True)
                RAW_CACHE.write_text(json.dumps(results, ensure_ascii=False) + "\n", encoding="utf-8")

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    RAW_CACHE.write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    columns = [
        "record_id", "record_name", "wilaya", "osm_id", "osm_name", "osm_lat", "osm_lon",
        "wikidata", "wikimedia_commons", "image_url_candidate", "candidate_record_id",
        "candidate_name", "candidate_lat", "candidate_lon", "distance_km", "name_similarity",
        "same_wilaya", "match_method", "status", "candidate_title", "source_url",
        "source_snippet", "search_query",
    ]
    rows = []
    if REVIEW.exists():
        with REVIEW.open(encoding="utf-8-sig", newline="") as handle:
            for row in csv.DictReader(handle):
                row["status"] = "needs_review"
                rows.append(row)

    existing_keys = {
        (row.get("record_id"), row.get("candidate_title"), row.get("source_url"))
        for row in rows
    }
    candidate_records = set()
    search_hit_records = {
        row.get("record_id") for row in rows
        if row.get("match_method") == "commons_named_place_search"
    }
    search_hit_rows = 0
    for record_id, search in results.items():
        site = by_id.get(record_id)
        if not site:
            continue
        if search.get("error"):
            error_title = "Commons search unavailable"
            key = (record_id, error_title, "")
            if key not in existing_keys:
                rows.append({
                    "record_id": record_id, "record_name": site.get("name", ""),
                    "wilaya": site.get("wilaya", ""), "osm_id": "", "osm_name": "",
                    "osm_lat": site.get("lat") if site.get("lat") is not None else "",
                    "osm_lon": site.get("lon") if site.get("lon") is not None else "",
                    "wikidata": record_id.split(":", 1)[1] if record_id.startswith("wikidata:") else "",
                    "wikimedia_commons": "", "image_url_candidate": "",
                    "candidate_record_id": "", "candidate_name": "", "candidate_lat": "",
                    "candidate_lon": "", "distance_km": "", "name_similarity": "",
                    "same_wilaya": "", "match_method": "commons_search_unavailable",
                    "status": "needs_review", "candidate_title": error_title,
                    "source_url": "", "source_snippet": search["error"],
                    "search_query": search.get("query", ""),
                })
                existing_keys.add(key)
            candidate_records.add(record_id)
            continue
        hits = search.get("hits") or []
        for hit in hits:
            title = str(hit.get("title") or "")
            page_title = title.replace(" ", "_")
            source_url = "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(page_title, safe="()'!,.-_~")
            key = (record_id, title, source_url)
            if key in existing_keys:
                continue
            rows.append({
                "record_id": record_id, "record_name": site.get("name", ""),
                "wilaya": site.get("wilaya", ""), "osm_id": "", "osm_name": "",
                "osm_lat": site.get("lat") if site.get("lat") is not None else "",
                "osm_lon": site.get("lon") if site.get("lon") is not None else "",
                "wikidata": record_id.split(":", 1)[1] if record_id.startswith("wikidata:") else "",
                "wikimedia_commons": "", "image_url_candidate": "",
                "candidate_record_id": "", "candidate_name": "", "candidate_lat": "",
                "candidate_lon": "", "distance_km": "", "name_similarity": "",
                "same_wilaya": "", "match_method": "commons_named_place_search",
                "status": "needs_review", "candidate_title": title,
                "source_url": source_url,
                "source_snippet": re.sub(r"<[^>]+>", " ", hit.get("snippet", "")),
                "search_query": search.get("query", ""),
            })
            existing_keys.add(key)
            candidate_records.add(record_id)
            search_hit_records.add(record_id)
            search_hit_rows += 1

    for row in rows:
        if row.get("record_id") in by_id:
            candidate_records.add(row["record_id"])
        if row.get("candidate_record_id") in by_id:
            candidate_records.add(row["candidate_record_id"])
    statuses = {
        site["id"]: "verified" if site["id"] in index.get("images", {})
        else "needs_review" if site["id"] in candidate_records
        else "not_found"
        for site in sites
    }
    index["recordStatus"] = statuses
    index["statusSummary"] = {
        state: sum(value == state for value in statuses.values())
        for state in ("verified", "needs_review", "not_found")
    }
    INDEX.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    with REVIEW.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    print(json.dumps({
        "named_records_searched": len(tasks),
        "search_results_cached": len(results),
        "records_with_search_hits": len(search_hit_records),
        "new_search_candidate_rows": search_hit_rows,
        "review_rows_total": len(rows),
        "status_summary": index["statusSummary"],
        "search_errors": sum(bool(value.get("error")) for value in results.values()),
    }, ensure_ascii=True))


if __name__ == "__main__":
    main()
