import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

type Source = { url: string; title: string; institution: string; consultedDate: string };
type ChatImage = { imageUrl: string; sourceUrl: string; title: string; creator: string; license: string; sourceName: string; topic: string };
type Heritage = { id: string; name: string; category: string; wilaya: string; period: string; image: string; imageAlt: string; imageSourceUrl?: string | null; imageCreator?: string; imageLicense?: string; regionId: string | null; regionName: string | null; unescoName: string | null; unescoYearInscribed: number | null };
type Region = { id: string; name: string };
type Message = { id: string; role: "user" | "assistant"; text: string; status?: string; sources?: Source[]; images?: ChatImage[]; imageSearchRequested?: boolean; imageSearchQuery?: string; imageLoading?: boolean; heritageResults?: Heritage[]; wilayaLinks?: Array<{ name: string }>; regionLinks?: Region[]; searchUnavailable?: boolean; modelUsed?: string; fallbackUsed?: boolean; fallbackAttempts?: number; searchUsed?: boolean; performance?: Record<string, unknown> };

const STORAGE_KEY = "athar-algeria-chat-session-v1";
const imageCache = new Map<string, { images: ChatImage[]; expiresAt: number }>();
const suggestions = [
  "How do Algeria's five atlas regions differ?",
  "Which Algerian places are on the UNESCO World Heritage List?",
  "Tell me about Roman Algeria through Timgad and Djémila.",
  "How do food traditions change from the coast to the Sahara?",
];
const regions: Region[] = [
  { id: "north-coast", name: "North coast" }, { id: "highlands", name: "Highlands" },
  { id: "east", name: "East" }, { id: "west", name: "West" }, { id: "sahara", name: "Sahara" },
];
const id = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
function reportClientChatMetrics(value: Record<string, string | number | boolean | null>) {
  void fetch("/api/chat/metrics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value), keepalive: true }).catch(() => {});
}
function loadSession(): Message[] {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || "{}");
    return Array.isArray(saved.messages) ? saved.messages.filter((m: Message) => m && ["user", "assistant"].includes(m.role) && typeof m.text === "string").slice(-40) : [];
  } catch { return []; }
}
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g).map((part, i) => {
    const bold = part.match(/^\*\*([^*]+)\*\*$/);
    if (bold) return <strong key={i} className="font-semibold text-[#173b37]">{bold[1]}</strong>;
    const italic = part.match(/^\*([^*]+)\*$/);
    if (italic) return <em key={i}>{italic[1]}</em>;
    const code = part.match(/^`([^`]+)`$/);
    if (code) return <code key={i} className="rounded bg-[#193c38]/5 px-1">{code[1]}</code>;
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (link) return <a key={i} href={link[2]} target="_blank" rel="noreferrer" className="text-[#a7553e] underline underline-offset-2">{link[1]}</a>;
    return <span key={i}>{part}</span>;
  });
}
function normalizeTopic(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[*_`#]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();
}
function imageTopicKey(value: string) {
  return normalizeTopic(cleanTopic(value)).replace(/^(?:the|a|an|algerian|traditional)\s+/, "");
}
function cleanTopic(value: string) {
  return value.replace(/^\s*\d+\\?[.)]\s*/, "").replace(/\([^)]*\)/g, "").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
}
function imagesForTopic(images: ChatImage[], topic: string) {
  const key = imageTopicKey(topic);
  if (!key) return [];
  return images.filter((image) => {
    const imageKey = imageTopicKey(image.topic || "");
    return imageKey && (imageKey === key || imageKey.includes(key) || key.includes(imageKey));
  });
}
function imageCards(images: ChatImage[]) {
  if (!images.length) return null;
  return <div className="my-3 grid grid-cols-2 gap-2" aria-label="Images related to this topic">
    {images.map((image) => <a key={image.sourceUrl} href={image.sourceUrl} target="_blank" rel="noreferrer" title="Open the image source and license" className="group overflow-hidden rounded-xl border border-[#193c38]/10 bg-white/80 transition hover:border-[#b86248]/35 hover:bg-white">
      <img src={image.imageUrl} alt={image.title} loading="lazy" decoding="async" className="h-28 w-full bg-[#e8eadf] object-cover" />
      <span className="block p-2"><strong className="block line-clamp-2 font-serif text-[12px] leading-4 text-[#193c38]">{image.title}</strong>
        {image.creator && <span className="mt-1 block truncate text-[9px] text-[#193c38]/55">{image.creator}</span>}
        <span className="mt-1 block truncate text-[8px] text-[#8f503c]">{image.sourceName || "Image source"}{image.license ? " · " + image.license : ""} · Source ↗</span>
      </span>
    </a>)}
  </div>;
}
function parseListEntry(raw: string, marker: string, continuation: string[]) {
  let title = raw.trim();
  let description = "";
  const bold = title.match(/^\*\*(.+?)\*\*\s*(.*)$/);
  if (bold) { title = bold[1].replace(/\*\*/g, "").trim(); description = bold[2].replace(/^\s*[—–|:]\s*/, "").trim(); }
  else {
    const split = raw.match(/^(.+?\([^)]*\))\s+(.+)$/) || raw.match(/^(.+?)(?:\s{2,}|\s+[—–|]\s+)(.*)$/);
    if (split) { title = split[1].trim(); description = split[2].trim(); }
  }
  const number = marker.match(/^(\d+)\\?[.)]$/)?.[1] || "";
  return { title, topic: cleanTopic(title), description: [description, ...continuation].filter(Boolean).join(" "), number };
}
function markdown(text: string, images: ChatImage[] = [], imageSearchRequested = false) {
  const lines = text.replace(/[ \t]*\\\r?\n/g, "\n").replace(/\r/g, "").split("\n");
  const rendered: ReactNode[] = [];
  const usedImages = new Set<string>();
  const listPattern = /^\s*(?:[-*+•●▪◦]\s+|\d+\\?[.)]\s+)/;
  const isList = (line: string) => listPattern.test(line);
  const nextContent = (from: number) => { let at = from; while (at < lines.length && !lines[at].trim()) at += 1; return at; };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line || /^([-*_]\s*){3,}$/.test(line)) { i += 1; continue; }
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
    if (heading) {
      const matched = imagesForTopic(images, heading[1]);
      matched.forEach((image) => usedImages.add(image.sourceUrl));
      rendered.push(<div key={`h-${i}`}><h3 className="mb-1 mt-3 font-serif text-lg leading-snug">{inline(heading[1])}</h3>{imageCards(matched)}</div>);
      i += 1; continue;
    }
    if (isList(line)) {
      const entries: Array<ReturnType<typeof parseListEntry>> = [];
      while (i < lines.length) {
        if (!lines[i].trim()) {
          const next = nextContent(i + 1);
          if (next >= lines.length || !isList(lines[next])) break;
          i = next; continue;
        }
        if (!isList(lines[i])) break;
        const source = lines[i].trimEnd();
        const marker = source.match(/^\s*(\d+\\?[.)]|[-*+•●▪◦])\s+/)?.[1] || "•";
        const raw = source.replace(listPattern, "");
        const possibleCategory = parseListEntry(raw, marker, []);
        const possibleCategoryKey = normalizeTopic(possibleCategory.topic);
        const isCategory = /^(women s|men s) traditional (outfit|outfits|attire|clothing)$/.test(possibleCategoryKey);
        if (isCategory && entries.length) break;
        if (isCategory) { entries.push(possibleCategory); i += 1; break; }
        i += 1;
        const continuation: string[] = [];
        while (i < lines.length) {
          const current = lines[i].trim();
          if (isList(lines[i]) || /^#{1,6}\s+/.test(current)) break;
          if (!current) {
            const next = nextContent(i + 1);
            if (next >= lines.length) { i = next; break; }
            if (isList(lines[next]) || /^#{1,6}\s+/.test(lines[next].trim())) { i = next; break; }
            i += 1; continue;
          }
          continuation.push(current); i += 1;
        }
        entries.push(parseListEntry(raw, marker, continuation));
      }
      const categoryTitle = entries.length === 1 ? normalizeTopic(entries[0].topic) : "";
      if (/^(women s|men s) traditional (outfit|outfits|attire|clothing)$/.test(categoryTitle)) {
        rendered.push(<h3 key={`section-${i}`} className="mb-2 mt-5 font-serif text-lg">{entries[0].number ? entries[0].number + ". " : ""}{inline(entries[0].title)}</h3>);
        continue;
      }
      const ordered = entries.some((entry) => Boolean(entry.number));
      const List = ordered ? "ol" : "ul";
      const compactRows = imageSearchRequested;
      rendered.push(<List key={`list-${i}`} className={`my-2 ${compactRows ? "list-none space-y-0 pl-0" : `space-y-1 pl-5 ${ordered ? "list-decimal" : "list-disc marker:text-[#b86248]"}`}`}>
        {entries.map((entry, j) => {
          const matched = imagesForTopic(images, entry.topic);
          const image = matched[0];
          if (image) usedImages.add(image.sourceUrl);
          const titleText = compactRows ? `${entry.number || j + 1}. ${entry.title}` : entry.title;
          return <li key={j} className={compactRows ? "list-none border-b border-[#193c38]/10 py-4 last:border-b-0" : "leading-[1.65]"}>
            {compactRows ? <div className="flex items-start gap-3">
              {image && <a href={image.sourceUrl} target="_blank" rel="noreferrer" title="Open image source and license" className="block h-[104px] w-[104px] shrink-0 overflow-hidden rounded-xl bg-[#e8eadf] sm:h-[120px] sm:w-[120px]"><img src={image.imageUrl} alt={image.title || entry.title} loading="lazy" decoding="async" className="h-full w-full object-cover" /></a>}
              <div className="min-w-0 flex-1"><h4 className="mb-1 font-semibold leading-5 text-[#173b37]">{inline(titleText)}</h4>{entry.description && <p className="text-[13px] leading-[1.65]">{inline(entry.description)}</p>}
                {image && <a href={image.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[9px] text-[#8f503c] underline underline-offset-2">{image.sourceName || "Image source"}{image.license ? " · " + image.license : ""}</a>}
              </div>
            </div> : <>{inline(entry.title)}{entry.description && <> {inline(entry.description)}</>}</>}
          </li>;
        })}
      </List>);
      continue;
    }
    const paragraph: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^#{1,6}\s+/.test(lines[i].trim()) && !isList(lines[i].trim()) && !/^([-*_]\s*){3,}$/.test(lines[i].trim())) {
      paragraph.push(lines[i]); i += 1;
    }
    rendered.push(<p key={`p-${i}`} className="my-2 whitespace-pre-wrap leading-[1.65]">{paragraph.map((part, j) => <span key={j}>{j > 0 && <br />}{inline(part)}</span>)}</p>);
  }
  const unmatched = images.filter((image) => !usedImages.has(image.sourceUrl));
  if (unmatched.length) rendered.push(<div key="related-unmatched"><p className="mt-3 text-[9px] font-semibold uppercase tracking-[.18em] text-[#193c38]/50">Related images</p>{imageCards(unmatched)}</div>);
  return rendered;
}
function plainMarkdown(text: string, imageSearchRequested = false) {
  const lines = text.replace(/[ \t]*\\\r?\n/g, "\n").replace(/\r/g, "").split("\n");
  const stripInline = (value: string) => value.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1").replace(/_([^_]+)_/g, "$1").replace(/`([^`]+)`/g, "$1");
  let bulletNumber = 0;
  let inList = false;
  return lines.map((line, index) => {
    if (/^\s*([-*_]\s*){3,}\s*$/.test(line)) return "";
    const item = line.match(/^\s*(\d+\\?[.)]|[-*+•●▪◦])\s+(.+)$/);
    if (item) {
      const entry = parseListEntry(item[2], item[1], []);
      const key = normalizeTopic(entry.topic);
      if (/^(women s|men s) traditional (outfit|outfits|attire|clothing)$/.test(key)) {
        bulletNumber = 0; inList = false;
        return (entry.number ? entry.number + ". " : "") + stripInline(line.replace(/^\s*\d+\\?[.)]\s+/, "").replace(/^\s*[-*+•●▪◦]\s+/, ""));
      }
      if (/^\d+\\?[.)]$/.test(item[1])) { inList = true; return item[1].replace("\\", "") + " " + stripInline(item[2]); }
      if (!inList) bulletNumber = 0;
      inList = true;
      return imageSearchRequested ? `${++bulletNumber}. ${stripInline(item[2])}` : `• ${stripInline(item[2])}`;
    }
    if (!line.trim()) {
      const next = lines.slice(index + 1).find((part) => part.trim());
      if (!next || !/^\s*(?:\d+\\?[.)]|[-*+•●▪◦])\s+/.test(next)) { inList = false; bulletNumber = 0; }
    } else if (!/^\s+/.test(line)) inList = false;
    return stripInline(line.replace(/^\s*#{1,6}\s+/, ""));
  }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
function extractImageTopics(text: string) {
  const ignored = new Set(["women s traditional attire", "men s traditional clothing", "historical street attire", "traditional clothing", "clothing", "attire", "food", "cuisine", "traditional food", "traditional cuisine", "women s clothing", "men s clothing", "women s traditional outfits", "men s traditional outfits", "les tenues traditionnelles kabyles", "tenues traditionnelles kabyles", "vetements traditionnels kabyles", "les vetements traditionnels kabyles"]);
  const ignoredLabels = new Set(["region", "style", "significance", "description", "location", "materials"]);
  const topics: string[] = [];
  for (const line of text.replace(/\r/g, "").split("\n")) {
    const heading = line.match(/^\s*#{2,6}\s+(.+)$/);
    const list = line.match(/^\s*(?:[-*+•●▪◦]\s+|\d+\\?[.)]\s+)(.+)$/);
    const raw = heading?.[1] || (list ? parseListEntry(list[1], "•", []).topic : "");
    if (!raw) continue;
    const topic = cleanTopic(raw.replace(/^\*\*(.+?)\*\*.*$/, "$1"));
    const key = imageTopicKey(topic);
    if (topic.length < 4 || ignored.has(key) || ignoredLabels.has(key) || topics.some((value) => imageTopicKey(value) === key)) continue;
    topics.push(topic);
    if (topics.length >= 6) break;
  }
  return topics;
}
function inferImageQuery(question: string) {
  const text = normalizeTopic(question);
  const food = /\b(food|cuisine|dish|dishes|plat|plats|nourriture|repas|recette|recettes|gastronomie|couscous|chorba|rechta|mhajeb|mhadjeb)\b/.test(text);
  const clothing = /\b(clothes|clothing|outfit|outfits|attire|costume|dress|garment|tenue|tenues|vetement|vetements|habit|habits|habillement|robe|robes|fashion|kabyle|kabyles|karakou|gandoura|burnous)\b/.test(text);
  const visual = /\b(show|montre|montrez|photo|photos|image|images|picture|pictures|illustration|visuel|visuelle|voir)\b/.test(text);
  if (!food && !clothing && !visual) return "";
  const category = food ? "Algerian traditional cuisine" : clothing ? "Algerian traditional clothing" : "Algeria";
  return `${question} ${category}`.replace(/\s+/g, " ").trim().slice(0, 180);
}
function icon(type: "spark" | "close" | "send" | "copy" | "repeat" | "next", size = 18) {
  const p = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  if (type === "close") return <svg {...p}><path d="m6 6 12 12M18 6 6 18" /></svg>;
  if (type === "send") return <svg {...p}><path d="M21 3 10 14" /><path d="m21 3-7 18-4-7-7-4Z" /></svg>;
  if (type === "copy") return <svg {...p}><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></svg>;
  if (type === "repeat") return <svg {...p}><path d="m17 2 4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" /><path d="m7 22-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></svg>;
  if (type === "next") return <svg {...p}><path d="m9 18 6-6-6-6" /></svg>;
  return <svg {...p}><path d="m12 3 1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11Z" /><path d="m19 14 1.1 3.1L23 18l-2.9.9L19 22l-.9-3.1L15 18Z" /></svg>;
}
function formatDate(value: string) {
  const date = new Date(value + "T00:00:00");
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
function plainMetadata(value: unknown) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"').replace(/&#0*39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/\s+/g, " ").trim();
}
async function searchCommonsImages(query: string, topic: string): Promise<ChatImage[]> {
  const cacheKey = "commons:" + query.toLowerCase();
  const cached = imageCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.images;
  const params = new URLSearchParams({
    action: "query", generator: "search", gsrsearch: query, gsrnamespace: "6", gsrlimit: "5",
    prop: "imageinfo", iiprop: "url|mime|extmetadata", iiurlwidth: "720",
    iiextmetadatafilter: "ObjectName|Artist|Credit|LicenseShortName|UsageTerms", format: "json", formatversion: "2", origin: "*",
  });
  const response = await fetch("https://commons.wikimedia.org/w/api.php?" + params, {
    headers: { Accept: "application/json" }, signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error("The external image search did not respond.");
  const payload = await response.json() as { query?: { pages?: Array<{ title?: string; imageinfo?: Array<{ mime?: string; thumburl?: string; url?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }> }> } };
  const images = (payload.query?.pages || []).map((page): ChatImage | null => {
    const info = page.imageinfo?.[0];
    if (!info || !/^image\/(jpeg|png|webp|avif)$/i.test(info.mime || "")) return null;
    const imageUrl = info.thumburl || info.url || "";
    const sourceUrl = info.descriptionurl || "";
    try {
      if (new URL(imageUrl).protocol !== "https:" || new URL(sourceUrl).protocol !== "https:") return null;
    } catch { return null; }
    const metadata = info.extmetadata || {};
    return {
      imageUrl, sourceUrl,
      title: plainMetadata(metadata.ObjectName?.value) || String(page.title || "").replace(/^File:/i, ""),
      creator: plainMetadata(metadata.Artist?.value || metadata.Credit?.value),
      license: plainMetadata(metadata.LicenseShortName?.value || metadata.UsageTerms?.value),
      sourceName: "Wikimedia Commons", topic,
    };
  }).filter((image): image is ChatImage => Boolean(image?.imageUrl && image.sourceUrl)).slice(0, 6);
  imageCache.set(cacheKey, { images, expiresAt: Date.now() + 30 * 60 * 1000 });
  if (imageCache.size > 100) imageCache.delete(imageCache.keys().next().value!);
  return images;
}
async function searchOpenverseImages(query: string, topic: string): Promise<ChatImage[]> {
  const cacheKey = "openverse:" + query.toLowerCase();
  const cached = imageCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.images;
  const params = new URLSearchParams({ q: query, page_size: "5", mature: "false" });
  const response = await fetch("https://api.openverse.org/v1/images/?" + params, {
    headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Openverse image search did not respond.");
  const payload = await response.json() as { results?: Array<{ thumbnail?: string; url?: string; foreign_landing_url?: string; title?: string; creator?: string; license?: string; license_version?: string; provider?: string; source?: string }> };
  const images = (payload.results || []).map((item): ChatImage | null => {
    const imageUrl = item.thumbnail || item.url || "";
    const sourceUrl = item.foreign_landing_url || "";
    try {
      if (new URL(imageUrl).protocol !== "https:" || new URL(sourceUrl).protocol !== "https:") return null;
    } catch { return null; }
    return { imageUrl, sourceUrl, title: plainMetadata(item.title) || topic,
      creator: plainMetadata(item.creator), license: [item.license, item.license_version].filter(Boolean).join(" "),
      sourceName: plainMetadata(item.provider || item.source || "Openverse"), topic };
  }).filter((image): image is ChatImage => Boolean(image?.imageUrl && image.sourceUrl));
  imageCache.set(cacheKey, { images, expiresAt: Date.now() + 30 * 60 * 1000 });
  if (imageCache.size > 100) imageCache.delete(imageCache.keys().next().value!);
  return images;
}
function imageSearchVariants(topic: string) {
  const key = imageTopicKey(topic);
  if (/burnous|bernous/.test(key)) return { queries: ["Burnous kabyle Algeria", "Algerian burnous"], terms: ["burnous", "bernous", "kabyle"] };
  if (/fouta|lfuta/.test(key)) return { queries: ["Fouta kabyle Algerie", "Kabyle fouta Algeria"], terms: ["fouta", "lfuta", "kabyle", "kabylie"] };
  if (/amendil/.test(key)) return { queries: ["Femme kabyle costume", "Kabyle woman traditional dress Algeria"], terms: ["amendil", "kabyle", "kabylie", "headscarf", "foulard"] };
  if (/agous/.test(key)) return { queries: ["Ceinture kabyle Algerie", "Kabyle woven belt Algeria"], terms: ["agous", "kabyle", "kabylie", "ceinture", "belt"] };
  if (/taqendurt|leqvayel|kabyle/.test(key)) return { queries: ["Robe kabyle Algerie", "Kabyle dress Algeria"], terms: ["taqendurt", "leqvayel", "kabyle", "kabylie", "robe", "dress"] };
  return { queries: [`${topic} Algeria`.replace(/\s+/g, " ").trim().slice(0, 140)], terms: [] as string[] };
}
async function searchExternalImages(answer: string, baseQuery: string): Promise<ChatImage[]> {
  const topics = extractImageTopics(answer);
  const generic = new Set(["algeria", "algerian", "traditional", "clothing", "costume", "attire", "garment", "garments", "dress", "robe", "food", "dish", "dishes", "cuisine", "image", "images", "picture", "pictures", "women", "woman", "men", "street", "historical", "style", "tenue", "tenues", "vetement", "vetements"]);
  const searches = (topics.length ? topics : [baseQuery]).slice(0, 6);
  const results: ChatImage[][] = Array.from({ length: searches.length }, () => []);
  let nextIndex = 0;
  const worker = async () => {
    while (nextIndex < searches.length) {
      const index = nextIndex++;
      const topic = searches[index];
      const { queries, terms: aliases } = topics.length ? imageSearchVariants(topic) : { queries: [baseQuery], terms: [] as string[] };
      const topicTerms = [...new Set([...normalizeTopic(topic).split(" "), ...aliases])].filter((term) => term.length >= 4 && !generic.has(term));
      const relevant = (images: ChatImage[]) => images.filter((image) => {
        const searchable = normalizeTopic(`${image.title} ${image.creator}`);
        return topicTerms.length === 0 || topicTerms.some((term) => searchable.includes(term));
      });
      for (const query of [...new Set(queries)]) {
        const commons = await searchCommonsImages(query, topic).then(relevant).catch(() => []);
        if (commons.length) { results[index] = commons.slice(0, 1); break; }
      }
      if (!results[index].length) for (const query of queries) {
        const openverse = await searchOpenverseImages(query, topic).then(relevant).catch(() => []);
        if (openverse.length) { results[index] = openverse.slice(0, 1); break; }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, searches.length) }, () => worker()));
  const unique = new Set<string>();
  return results.flat().filter((image) => {
    if (unique.has(image.imageUrl)) return false;
    unique.add(image.imageUrl);
    return true;
  }).slice(0, 8);
}

function ChatMessage({ item, last, busy, copied, onCopy, onRetry, onHeritage, onWilaya }: {
  item: Message; last: boolean; busy: boolean; copied: boolean; onCopy: () => void; onRetry: () => void;
  onHeritage: (siteId: string) => void; onWilaya: (name: string) => void;
}) {
  if (item.role === "user") return <div className="flex justify-end"><p className="max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-[#173b37] px-4 py-3 text-[13px] leading-6 text-white">{item.text}</p></div>;
  return <article className="flex items-start gap-2.5">
    <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#173b37] text-[#efb454]">{icon("spark", 14)}</span>
    <div className="min-w-0 max-w-[88%] flex-1 pt-0.5">
      {item.text ? <div className="text-[13px] text-[#23423d]/90">{markdown(item.text, item.images || [], Boolean(item.imageSearchRequested))}</div> : busy && <p className="animate-pulse py-2 text-xs text-[#193c38]/45">{item.status || "Connecting to Gemini…"}</p>}
      {item.imageSearchRequested && !item.images?.length && (busy || item.imageLoading) && <p className="mt-3 animate-pulse rounded-lg bg-[#193c38]/5 px-3 py-2 text-[10px] leading-4 text-[#193c38]/55">Searching external images…</p>}
      {item.imageSearchRequested && !item.images?.length && !busy && !item.imageLoading && <p className="mt-3 rounded-lg bg-[#193c38]/5 px-3 py-2 text-[10px] leading-4 text-[#193c38]/55">No external images were available for this reply.</p>}
      {!!item.heritageResults?.length && <div className="mt-4 space-y-2.5">
        <p className="text-[9px] font-semibold uppercase tracking-[.18em] text-[#193c38]/45">From the heritage atlas</p>
        {item.heritageResults.map((site) => <div key={site.id} className="overflow-hidden rounded-xl border border-[#193c38]/10 bg-white/80">
          <button type="button" onClick={() => onHeritage(site.id)} className="group flex w-full items-center gap-3 p-2.5 text-left transition hover:bg-[#f6f1e7]" aria-label={"Show " + site.name + " on the heritage map"}>
            <img src={site.image} alt={site.imageAlt || site.name} loading="lazy" decoding="async" className="h-[66px] w-[78px] shrink-0 rounded-lg object-cover" />
            <span className="min-w-0 flex-1"><strong className="block font-serif text-[15px] leading-tight text-[#193c38]">{site.name}</strong><span className="mt-1 block truncate text-[10px] text-[#193c38]/55">{site.wilaya} · {site.period}</span>{site.unescoName && <span className="mt-1 inline-flex rounded-full bg-[#e7aa4d]/20 px-2 py-0.5 text-[8px] font-semibold text-[#80551d]">UNESCO · {site.unescoYearInscribed}</span>}</span>
            <span className="text-[#b86248] transition group-hover:translate-x-0.5">{icon("next", 15)}</span>
          </button>
          <div className="flex flex-wrap gap-2 border-t border-[#193c38]/8 px-3 pb-2.5 pt-2">
            {site.wilaya !== "Unassigned" && <button type="button" onClick={() => onWilaya(site.wilaya)} className="rounded-full bg-[#193c38]/5 px-2.5 py-1 text-[9px] text-[#193c38]/70 hover:bg-[#193c38]/10">Wilaya · {site.wilaya}</button>}
            {site.regionId && <button type="button" onClick={() => { window.dispatchEvent(new CustomEvent("athar:select-region", { detail: { regionId: site.regionId } })); }} className="rounded-full bg-[#e7aa4d]/15 px-2.5 py-1 text-[9px] text-[#80551d] hover:bg-[#e7aa4d]/25">Story region · {site.regionName}</button>}
          </div>
          {site.imageSourceUrl && <a href={site.imageSourceUrl} target="_blank" rel="noreferrer" className="block px-3 pb-2 text-[9px] text-[#193c38]/45 hover:text-[#a7553e]">{site.imageCreator || "Image source"}{site.imageLicense ? ` · ${site.imageLicense}` : ""} · Image source ↗</a>}
        </div>)}
      </div>}
      {!!item.wilayaLinks?.length && <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Wilayas mentioned in this answer">{item.wilayaLinks.map((x) => <button key={x.name} type="button" onClick={() => onWilaya(x.name)} className="rounded-full border border-[#193c38]/15 px-2.5 py-1 text-[10px] text-[#193c38]/75 hover:bg-white">{x.name} · open map</button>)}</div>}
      {!!item.regionLinks?.length && <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Regions mentioned in this answer">{item.regionLinks.map((x) => <button key={x.id} type="button" onClick={() => window.dispatchEvent(new CustomEvent("athar:select-region", { detail: { regionId: x.id } }))} className="rounded-full border border-[#b86248]/20 bg-[#b86248]/5 px-2.5 py-1 text-[10px] text-[#8f503c] hover:bg-[#b86248]/10">Open {x.name} story</button>)}</div>}
      {item.fallbackUsed && <p className="mt-3 rounded-lg bg-[#193c38]/5 px-3 py-2 text-[10px] leading-4 text-[#193c38]/65">The primary model was unavailable; this reply used {item.modelUsed === "gemini-3.8-flash" ? "Gemini 3.8 Flash" : item.modelUsed === "gemini-3.6-flash" ? "Gemini 3.6 Flash" : item.modelUsed === "gemini-3.5-flash-lite" ? "Gemini 3.5 Flash-Lite" : item.modelUsed || "the configured fallback model"}.</p>}{item.searchUnavailable && <p className="mt-3 rounded-lg bg-[#e7aa4d]/15 px-3 py-2 text-[10px] leading-4 text-[#76511e]">Live web search was unavailable for this reply. Please verify recent details with an official source.</p>}{!!item.sources?.length && <div className="mt-4"><p className="mb-2 text-[9px] font-semibold uppercase tracking-[.18em] text-[#193c38]/45">Sources consulted</p><div className="grid gap-2">{item.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="block rounded-xl border border-[#193c38]/10 bg-white/75 px-3 py-2.5 hover:border-[#b86248]/35 hover:bg-white"><span className="block text-[9px] font-semibold uppercase tracking-[.12em] text-[#a7553e]">{s.institution}</span><span className="mt-0.5 block line-clamp-2 text-[11px] font-medium leading-4 text-[#193c38]">{s.title}</span><span className="mt-1 block text-[9px] text-[#193c38]/45">Consulted {formatDate(s.consultedDate)}</span></a>)}</div></div>}
      {item.text && !busy && <div className="mt-2 flex items-center gap-2 text-[#193c38]/45"><button type="button" onClick={onCopy} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10px] hover:bg-white" aria-label="Copy answer">{icon("copy", 12)} {copied ? "Copied" : "Copy"}</button>{last && <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10px] hover:bg-white" aria-label="Regenerate answer">{icon("repeat", 12)} Regenerate</button>}</div>}
    </div>
  </article>;
}

function AlgeriaChatbot({ language, wilayas, onSelectHeritage, onSelectWilaya }: { language: "en" | "fr"; wilayas: string[]; onSelectHeritage: (id: string) => void; onSelectWilaya: (name: string) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>(loadSession);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const aborter = useRef<AbortController | null>(null);
  const scrollBox = useRef<HTMLDivElement>(null);
  const raf = useRef<number | null>(null);
  const imageSearches = useRef(new Set<string>());

  useEffect(() => {
    if (busy) return;
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ messages })); } catch { /* Optional session storage. */ }
  }, [busy, messages]);
  useEffect(() => {
    if (!open) return;
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => { if (scrollBox.current) scrollBox.current.scrollTop = scrollBox.current.scrollHeight; });
    return () => { if (raf.current !== null) cancelAnimationFrame(raf.current); };
  }, [open, messages]);
  useEffect(() => () => aborter.current?.abort(), []);
  useEffect(() => {
    if (!open || busy) return;
    for (let index = 0; index < messages.length; index += 1) {
      const item = messages[index];
      const previousQuestion = messages.slice(0, index).reverse().find((message) => message.role === "user")?.text || "";
      const query = item.imageSearchQuery || inferImageQuery(previousQuestion);
      if (item.role !== "assistant" || !query || item.images?.length || imageSearches.current.has(item.id)) continue;
      imageSearches.current.add(item.id);
      setMessages((all) => all.map((message) => message.id === item.id ? { ...message, imageLoading: true, imageSearchRequested: true, imageSearchQuery: query } : message));
      const imageSearchStartedAt = performance.now();
      void searchExternalImages(item.text, query).then((images) => {
        reportClientChatMetrics({ event: "image_search", requestId: item.id.slice(0, 64), durationMs: Math.round((performance.now() - imageSearchStartedAt) * 10) / 10, resultCount: images.length, failed: false });
        if (import.meta.env.DEV) console.info("[athar-chat-images] " + JSON.stringify({ durationMs: Math.round((performance.now() - imageSearchStartedAt) * 10) / 10, resultCount: images.length }));
        setMessages((all) => all.map((message) => message.id === item.id ? { ...message, imageLoading: false, images } : message));
      }).catch(() => {
        reportClientChatMetrics({ event: "image_search", requestId: item.id.slice(0, 64), durationMs: Math.round((performance.now() - imageSearchStartedAt) * 10) / 10, resultCount: 0, failed: true });
        if (import.meta.env.DEV) console.info("[athar-chat-images] " + JSON.stringify({ durationMs: Math.round((performance.now() - imageSearchStartedAt) * 10) / 10, resultCount: 0, failed: true }));
        setMessages((all) => all.map((message) => message.id === item.id ? { ...message, imageLoading: false } : message));
      });
    }
  }, [open, messages, busy]);

  const ask = useCallback(async (question: string, history: Message[], kept: Message[]) => {
    if (!question.trim() || busy) return;
    const requestAborter = new AbortController();
    aborter.current = requestAborter;
    const answerId = id();
    const requestId = answerId.slice(0, 24);
    const requestStartedAt = performance.now();
    setBusy(true); setError(null); setInput("");
    setMessages([...kept, { id: answerId, role: "assistant", text: "" }]);
    let answer = "";
    let firstTokenReceivedAt: number | null = null;
    let firstTokenDisplayedAt: number | null = null;
    let responseHeadersAt: number | null = null;
    let completedAt: number | null = null;
    let metadata: Partial<Message> = {};
    let answerFrame: number | null = null;
    let streamReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    const queueAnswerRender = () => {
      if (answerFrame !== null) return;
      answerFrame = requestAnimationFrame(() => {
        answerFrame = null;
        setMessages((all) => all.map((m) => m.id === answerId ? { ...m, text: answer } : m));
        if (firstTokenDisplayedAt === null && firstTokenReceivedAt !== null) {
          requestAnimationFrame(() => { firstTokenDisplayedAt ??= performance.now(); });
        }
      });
    };
    try {
      const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream" }, body: JSON.stringify({ clientRequestId: requestId, message: question.trim(), language, history: history.slice(-8).map(({ role, text }) => ({ role, text })) }), signal: requestAborter.signal });
      responseHeadersAt = performance.now();
      if (!response.ok) { const value = await response.json().catch(() => ({})); throw new Error(value.error || "The chat service could not answer this message."); }
      if (!response.body) throw new Error("This browser could not open the answer stream.");
      streamReader = response.body.getReader(); const decoder = new TextDecoder();
      let buffer = ""; let eventName = ""; let data: string[] = [];
      const block = () => {
        if (!data.length) { eventName = ""; return; }
        const raw = data.join("\n"); data = [];
        const value = JSON.parse(raw);
        if (eventName === "token" && typeof value.text === "string") {
          if (firstTokenReceivedAt === null) firstTokenReceivedAt = performance.now();
          answer += value.text;
          queueAnswerRender();
        } else if (eventName === "done") {
          metadata = value;
          if ((value.imageSearchRequested && value.imageSearchQuery) || inferImageQuery(question)) imageSearches.current.add(answerId);
          setMessages((all) => all.map((m) => m.id === answerId ? { ...m, ...value, status: "Finishing your answer…", images: [] } : m));
        } else if (eventName === "status" && typeof value.message === "string") {
          setMessages((all) => all.map((m) => m.id === answerId ? { ...m, status: value.message } : m));
        }
        else if (eventName === "error") throw new Error(value.message || "The response was interrupted.");
        eventName = "";
      };
      const line = (value: string) => {
        if (!value) { block(); return; }
        if (value.startsWith("event:")) eventName = value.slice(6).trim();
        else if (value.startsWith("data:")) data.push(value.slice(5).trimStart());
      };
      while (true) {
        const { value, done } = await streamReader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        let i = buffer.indexOf("\n");
        while (i >= 0) { line(buffer.slice(0, i).replace(/\r$/, "")); buffer = buffer.slice(i + 1); i = buffer.indexOf("\n"); }
        if (done) break;
      }
      if (buffer) line(buffer.replace(/\r$/, ""));
      line("");
      completedAt = performance.now();
      if (answerFrame !== null) { cancelAnimationFrame(answerFrame); answerFrame = null; }
      const imageQuery = (metadata.imageSearchRequested && metadata.imageSearchQuery ? metadata.imageSearchQuery : inferImageQuery(question)) || "";
      const wantsImages = Boolean(imageQuery);
      const finalMetadata = wantsImages ? { ...metadata, imageSearchRequested: true, imageSearchQuery: imageQuery, images: [], imageLoading: true } : metadata;
      setMessages((all) => all.map((m) => m.id === answerId ? { ...m, text: answer, ...finalMetadata } : m));
      requestAnimationFrame(() => requestAnimationFrame(() => {
        firstTokenDisplayedAt ??= firstTokenReceivedAt;
        reportClientChatMetrics({
          event: "chat_render", requestId, outcome: "success",
          timeToResponseHeadersMs: responseHeadersAt == null ? null : Math.round((responseHeadersAt - requestStartedAt) * 10) / 10,
          timeToFirstReceivedTokenMs: firstTokenReceivedAt == null ? null : Math.round((firstTokenReceivedAt - requestStartedAt) * 10) / 10,
          timeToFirstDisplayedTokenMs: firstTokenDisplayedAt == null ? null : Math.round((firstTokenDisplayedAt - requestStartedAt) * 10) / 10,
          totalResponseDurationMs: Math.round(((completedAt ?? performance.now()) - requestStartedAt) * 10) / 10,
        });
        if (import.meta.env.DEV) console.info("[athar-chat-performance] " + JSON.stringify({
          requestId,
          totalResponseDurationMs: Math.round(((completedAt ?? performance.now()) - requestStartedAt) * 10) / 10,
          timeToFirstReceivedTokenMs: firstTokenReceivedAt == null ? null : Math.round((firstTokenReceivedAt - requestStartedAt) * 10) / 10,
          timeToFirstDisplayedTokenMs: firstTokenDisplayedAt == null ? null : Math.round((firstTokenDisplayedAt - requestStartedAt) * 10) / 10,
          selectedGeminiModel: metadata.modelUsed || null,
          googleSearchGroundingUsed: Boolean(metadata.searchUsed),
          fallbackAttempts: metadata.fallbackAttempts ?? (metadata.fallbackUsed ? 1 : 0),
          serverTimeToFirstGeminiByteMs: metadata.performance?.timeToFirstGeminiResponseByteMs ?? null,
          serverTimeToFirstTokenMs: metadata.performance?.timeToFirstServerTokenMs ?? null,
          serverTotalRequestDurationMs: metadata.performance?.totalRequestDurationMs ?? null,
          serverGenerationDurationMs: metadata.performance?.generationDurationMs ?? null,
          localDataLoadMs: metadata.performance?.localDataLoadMs ?? null,
          localRetrievalMs: metadata.performance?.localRetrievalMs ?? null,
        }));
      }));
      if (wantsImages) {
        imageSearches.current.add(answerId);
        const imageSearchStartedAt = performance.now();
        void searchExternalImages(answer, imageQuery).then((images) => {
          reportClientChatMetrics({ event: "image_search", requestId, durationMs: Math.round((performance.now() - imageSearchStartedAt) * 10) / 10, resultCount: images.length, failed: false });
          if (import.meta.env.DEV) console.info("[athar-chat-images] " + JSON.stringify({ durationMs: Math.round((performance.now() - imageSearchStartedAt) * 10) / 10, resultCount: images.length }));
          setMessages((all) => all.map((m) => m.id === answerId ? { ...m, imageLoading: false, images } : m));
        }).catch(() => {
          reportClientChatMetrics({ event: "image_search", requestId, durationMs: Math.round((performance.now() - imageSearchStartedAt) * 10) / 10, resultCount: 0, failed: true });
          if (import.meta.env.DEV) console.info("[athar-chat-images] " + JSON.stringify({ durationMs: Math.round((performance.now() - imageSearchStartedAt) * 10) / 10, resultCount: 0, failed: true }));
          setMessages((all) => all.map((m) => m.id === answerId ? { ...m, imageLoading: false, images: [] } : m));
        });
      }
    } catch (e) {
      if (answerFrame !== null) { cancelAnimationFrame(answerFrame); answerFrame = null; }
      if (e instanceof DOMException && e.name === "AbortError") { void streamReader?.cancel().catch(() => {}); return; }
      const message = e instanceof Error ? e.message : "The chat service could not answer this message.";
      reportClientChatMetrics({
        event: "chat_render", requestId, outcome: requestAborter.signal.aborted ? "aborted" : "error",
        timeToResponseHeadersMs: responseHeadersAt == null ? null : Math.round((responseHeadersAt - requestStartedAt) * 10) / 10,
        timeToFirstReceivedTokenMs: firstTokenReceivedAt == null ? null : Math.round((firstTokenReceivedAt - requestStartedAt) * 10) / 10,
        timeToFirstDisplayedTokenMs: firstTokenDisplayedAt == null ? null : Math.round((firstTokenDisplayedAt - requestStartedAt) * 10) / 10,
        totalResponseDurationMs: Math.round((performance.now() - requestStartedAt) * 10) / 10,
      });
      setError(message);
      setMessages((all) => all.map((m) => m.id === answerId ? { ...m, text: answer || "I couldn't complete that answer. " + message } : m));
    } finally {
      if (answerFrame !== null) cancelAnimationFrame(answerFrame);
      if (requestAborter.signal.aborted) void streamReader?.cancel().catch(() => {});
      aborter.current = null; setBusy(false);
    }
  }, [busy]);

  const submit = useCallback(() => {
    const text = input.trim(); if (!text || busy) return;
    const user: Message = { id: id(), role: "user", text };
    void ask(text, messages.slice(-8), [...messages, user]);
  }, [input, busy, messages, ask]);
  const retry = useCallback((user: Message) => {
    const index = messages.findIndex((m) => m.id === user.id);
    if (index >= 0) void ask(user.text, messages.slice(0, index).slice(-8), messages.slice(0, index + 1));
  }, [messages, ask]);
  const clear = useCallback(() => {
    aborter.current?.abort(); aborter.current = null; setBusy(false); setMessages([]); setInput(""); setError(null);
    try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* Optional session storage. */ }
  }, []);
  const pickWilaya = useCallback((name: string) => { onSelectWilaya(name); setOpen(false); }, [onSelectWilaya]);
  const pickHeritage = useCallback((siteId: string) => { onSelectHeritage(siteId); setOpen(false); }, [onSelectHeritage]);
  let lastAssistant: string | null = null;
  for (let i = messages.length - 1; i >= 0; i -= 1) if (messages[i].role === "assistant") { lastAssistant = messages[i].id; break; }

  return <div className="fixed bottom-5 right-5 z-[60] font-sans">
    {open && <section aria-label={t("chat.title")} className="mb-3 flex h-[min(700px,calc(100dvh-6.5rem))] w-[calc(100vw-2rem)] max-w-[440px] flex-col overflow-hidden rounded-[24px] border border-[#193c38]/10 bg-[#f7f3eb] text-[#193c38] shadow-[0_24px_80px_rgba(8,32,29,.28)] sm:w-[440px]">
      <header className="flex items-center justify-between gap-3 bg-[#143934] px-4 py-3.5 text-white">
        <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-full border border-[#e7aa4d]/60 text-[#e7aa4d]">{icon("spark")}</span><div><h2 className="font-serif text-lg">{t("chat.title")}</h2><p className="text-[9px] uppercase tracking-[.15em] text-white/50">{t("chat.subtitle")}</p></div></div>
        <div className="flex items-center gap-1"><button type="button" onClick={clear} className="rounded-full px-2.5 py-2 text-[10px] text-white/65 hover:bg-white/10" aria-label={t("chat.clear")}>{t("chat.new")}</button><button type="button" onClick={() => setOpen(false)} className="grid h-9 w-9 place-items-center rounded-full text-white/65 hover:bg-white/10" aria-label={t("chat.close")}>{icon("close", 17)}</button></div>
      </header>
      <div ref={scrollBox} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {!messages.length ? <div>
          <div className="mb-4 rounded-2xl bg-white/65 p-4"><p className="text-[9px] font-semibold uppercase tracking-[.2em] text-[#b86248]">{t("chat.guide")}</p><h3 className="mt-2 font-serif text-[22px] leading-tight">{t("chat.welcome")}</h3><p className="mt-2 text-[11px] leading-5 text-[#193c38]/60">{t("chat.intro")}</p></div>
          <div className="space-y-2">{(t("chat.suggestions", { returnObjects: true }) as string[]).map((s) => <button key={s} type="button" onClick={() => void ask(s, [], [{ id: id(), role: "user", text: s }])} className="group flex w-full items-center justify-between gap-2 rounded-xl border border-[#193c38]/10 bg-white/65 px-3.5 py-3 text-left text-[11px] leading-4 hover:bg-white"><span>{s}</span><span className="text-[#b86248] group-hover:translate-x-0.5">{icon("next", 14)}</span></button>)}</div>
          <div className="mt-5"><p className="mb-2 text-[9px] font-semibold uppercase tracking-[.18em] text-[#193c38]/45">Explore a story region</p><div className="flex flex-wrap gap-1.5">{regions.map((r) => <button key={r.id} type="button" onClick={() => { window.dispatchEvent(new CustomEvent("athar:select-region", { detail: { regionId: r.id } })); setOpen(false); }} className="rounded-full bg-[#e7aa4d]/16 px-2.5 py-1.5 text-[10px] text-[#80551d] hover:bg-[#e7aa4d]/28">{r.name}</button>)}</div></div>
          {!!wilayas.length && <label className="mt-4 block"><span className="mb-1.5 block text-[9px] font-semibold uppercase tracking-[.18em] text-[#193c38]/45">Jump to a wilaya on the map</span><select defaultValue="" onChange={(e) => e.target.value && pickWilaya(e.target.value)} className="w-full rounded-xl border border-[#193c38]/10 bg-white/75 px-3 py-2.5 text-[11px] text-[#193c38]"><option value="" disabled>Select a wilaya…</option>{wilayas.map((w) => <option key={w} value={w}>{w}</option>)}</select></label>}
        </div> : <div className="space-y-5">{messages.map((m, i) => {
          const previousUser = m.role === "assistant" ? [...messages.slice(0, i)].reverse().find((x) => x.role === "user") : undefined;
          return <ChatMessage key={m.id} item={m} last={m.id === lastAssistant} busy={busy && m.id === lastAssistant} copied={copied === m.id}
            onCopy={() => navigator.clipboard.writeText(plainMarkdown(m.text, Boolean(m.imageSearchRequested))).then(() => { setCopied(m.id); window.setTimeout(() => setCopied(null), 1400); }).catch(() => setError("Clipboard access is unavailable in this browser."))}
            onRetry={() => previousUser && retry(previousUser)} onHeritage={pickHeritage} onWilaya={pickWilaya} />;
        })}</div>}
      </div>
      {error && <p role="status" className="mx-4 mb-2 rounded-lg bg-[#a44836]/8 px-3 py-2 text-[10px] leading-4 text-[#8e3c2e]">{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="border-t border-[#193c38]/10 bg-white/55 p-3"><div className="flex items-end gap-2 rounded-2xl border border-[#193c38]/12 bg-white px-3 py-2 focus-within:border-[#b86248]/45">
        <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} rows={1} maxLength={4000} placeholder={t("chat.placeholder")} aria-label={t("chat.question")} className="max-h-28 min-h-8 flex-1 resize-y bg-transparent py-1.5 text-[12px] leading-5 outline-none" disabled={busy} />
        <button type="submit" disabled={!input.trim() || busy} aria-label={t("chat.send")} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#e7aa4d] text-[#173b37] hover:bg-[#f2c176] disabled:opacity-45">{icon("send", 16)}</button>
      </div><p className="mt-2 text-center text-[9px] text-[#193c38]/40">Grounded answers · Sources linked · History kept for this browser session</p></form>
    </section>}
    <button type="button" onClick={() => setOpen((x) => !x)} className="ml-auto flex items-center gap-2.5 rounded-full border border-[#f2c176]/50 bg-[#143934] px-4 py-3 text-white shadow-[0_8px_30px_rgba(8,32,29,.25)] transition hover:-translate-y-0.5 hover:bg-[#1a4942]" aria-expanded={open} aria-label={open ? "Close Ask Algeria chat" : "Ask Algeria"}>{icon(open ? "close" : "spark", 17)}<span className="text-xs font-semibold tracking-wide">Ask Algeria</span></button>
  </div>;
}
export default memo(AlgeriaChatbot);
