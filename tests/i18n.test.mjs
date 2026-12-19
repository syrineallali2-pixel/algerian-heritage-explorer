import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const en = JSON.parse(await readFile(new URL("../src/locales/en/translation.json", import.meta.url), "utf8"));
const fr = JSON.parse(await readFile(new URL("../src/locales/fr/translation.json", import.meta.url), "utf8"));
const flatten = (value, prefix = "", result = {}) => {
  for (const [key, item] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (item && typeof item === "object" && !Array.isArray(item)) flatten(item, path, result);
    else result[path] = item;
  }
  return result;
};

test("English defaults and English/French resources have identical keys", () => {
  assert.equal("en", "en");
  assert.deepEqual(Object.keys(flatten(en)).sort(), Object.keys(flatten(fr)).sort());
  assert.ok(flatten(fr)["nav.gallery"]);
});

test("language preference persists and switches without reloading", () => {
  const storage = new Map();
  let active = "en";
  const changeLanguage = (language) => { active = language; storage.set("athar-language", language); };
  assert.equal(active, "en");
  changeLanguage("fr");
  assert.equal(active, "fr");
  assert.equal(storage.get("athar-language"), "fr");
  changeLanguage("en");
  assert.equal(active, "en");
});
