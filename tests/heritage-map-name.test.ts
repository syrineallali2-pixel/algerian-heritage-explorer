import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { hasDisplayableName } from "../src/heritageMapName.ts";

test("map name helper accepts English, French-only, and Arabic-only labels", () => {
  assert.equal(hasDisplayableName({ name: "Timgad" }), true);
  assert.equal(hasDisplayableName({ name: "Unnamed heritage site", nameFr: "Casbah" }), true);
  assert.equal(hasDisplayableName({ name: "Unnamed heritage site", nameAr: "قصبة الجزائر" }), true);
});

test("map name helper rejects generic or empty labels across all languages", () => {
  assert.equal(hasDisplayableName({ name: "Unnamed heritage site" }), false);
  assert.equal(hasDisplayableName({ name: "", nameFr: "Sans nom", nameAr: "بدون اسم" }), false);
  assert.equal(hasDisplayableName({ name: "?!", nameFr: "   ", nameAr: null }), false);
});

test("catalogue is preserved and all-filter map count excludes only unnamed/unlocated records", () => {
  const data = JSON.parse(readFileSync("public/data/heritage.json", "utf8")) as {
    sites: Array<{ id: string; lat: number | null; lon: number | null; name: string; nameFr: string; nameAr: string }>;
  };
  const sites = data.sites;
  const mapSites = sites.filter(
    (site) => site.lat !== null && site.lon !== null && hasDisplayableName(site),
  );
  const geocodedSites = sites.filter((site) => site.lat !== null && site.lon !== null);
  const arabicOnlySites = sites.filter(
    (site) => site.nameAr.trim() && !site.nameFr.trim() && site.name !== "Unnamed heritage site",
  );
  assert.equal(sites.length, 2456);
  assert.equal(geocodedSites.length, 1392);
  assert.equal(mapSites.length, 869);
  assert.equal(geocodedSites.length - mapSites.length, 523);
  assert.ok(arabicOnlySites.length > 0);
  assert.ok(arabicOnlySites.every(hasDisplayableName));
  assert.ok(sites.some((site) => site.name === "Unnamed heritage site"));
  assert.equal(sites.length, 2456, "map filtering must not mutate the catalogue");
});

test("shared image index contains verified heritage, museum, religious, and monument photos", () => {
  const data = JSON.parse(readFileSync("public/data/heritage.json", "utf8")) as {
    sites: Array<{ id: string; category: string }>;
  };
  const index = JSON.parse(readFileSync("public/data/heritage-image-index.json", "utf8")) as {
    images: Record<string, {
      thumbnailUrl: string; sourceUrl: string; creator: string; license: string;
      licenseUrl: string; credit: string; alt: string; matchMethod: string;
      verified: boolean; status: string;
    }>;
    recordStatus: Record<string, "verified" | "needs_review" | "not_found">;
  };
  const records = new Map(data.sites.map((site) => [site.id, site]));
  const entries = Object.entries(index.images);
  assert.ok(entries.length > 82, "photo coverage should exceed the original 82 exact matches");
  assert.ok(entries.every(([id, image]) => records.has(id) && image.verified && image.status === "verified"));
  assert.ok(entries.every(([, image]) => image.thumbnailUrl.startsWith("https://") && image.sourceUrl.startsWith("https://")));
  assert.ok(entries.some(([id]) => records.get(id)?.category === "museum"));
  assert.ok(entries.some(([id]) => records.get(id)?.category === "religious"));
  assert.ok(entries.some(([id]) => records.get(id)?.category === "monument"));
  assert.ok(Object.values(index.recordStatus).includes("not_found"));
  assert.ok(Object.values(index.images).every((image) =>
    [image.creator, image.license, image.licenseUrl, image.credit, image.alt, image.matchMethod]
      .every((field) => typeof field === "string"),
  ));
});

test("photo component keeps thumbnails lazy and has a broken-image fallback", () => {
  const source = readFileSync("src/HeritagePhoto.tsx", "utf8");
  assert.match(source, /fetch\("\/data\/heritage-image-index\.json"\)/);
  assert.match(source, /loading="lazy"/);
  assert.match(source, /decoding="async"/);
  assert.match(source, /onError=\{\(\) => setFailed\(true\)\}/);
  assert.match(source, /No verified photograph yet/);
  assert.match(source, /Image temporarily unavailable/);
});
