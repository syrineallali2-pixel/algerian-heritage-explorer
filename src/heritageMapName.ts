export type HeritageNameFields = {
  name?: unknown;
  nameEn?: unknown;
  nameFr?: unknown;
  nameAr?: unknown;
};

const GENERIC_PLACEHOLDER_NAMES = new Set([
  "unnamed heritage site",
  "unnamed site",
  "unknown",
  "unknown heritage site",
  "unknown site",
  "no name",
  "not named",
  "sans nom",
  "site sans nom",
  "site inconnu",
  "غير مسمى",
  "غير معروف",
  "بدون اسم",
]);

export function hasDisplayableName(site: HeritageNameFields): boolean {
  return [site.name, site.nameEn, site.nameFr, site.nameAr].some((value) => {
    if (typeof value !== "string") return false;
    const normalized = value
      .normalize("NFKC")
      .toLocaleLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
    return normalized.length > 0 && !GENERIC_PLACEHOLDER_NAMES.has(normalized);
  });
}
