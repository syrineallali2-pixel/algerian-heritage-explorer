import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import CinematicIntro from "./CinematicIntro";
import HeritageMap from "./HeritageMap";
import HeritageHierarchy from "./HeritageHierarchy";
import PeriodPortal from "./PeriodPortal";
import RegionalJourney from "./RegionalJourney";
import SpatialMorph from "./SpatialMorph";
import WilayaCategoryViz from "./WilayaCategoryViz";
import HeritageGallery from "./HeritageGallery";
import ScrollEffects from "./ScrollEffects";
import FoodGallery from "./FoodGallery";
import ClothingPage from "./ClothingPage";
import AlgeriaChatbot from "./AlgeriaChatbot";
import { HeritagePhoto } from "./HeritagePhoto";
import { hasDisplayableName } from "./heritageMapName";
import SaidaStories from "./SaidaStories";
import { useTranslation } from "react-i18next";
import i18n from "./i18n";

type Site = {
  id: string;
  name: string;
  nameFr: string;
  nameAr: string;
  category: string;
  wilaya: string;
  wilayaCode: string;
  lat: number | null;
  lon: number | null;
  period: string;
  year: number | null;
  description: string;
  source: string;
};

type HeritageData = {
  summary: {
    records: number;
    geocoded: number;
    wilayas: number;
    categories: Record<string, number>;
    periods: Record<string, number>;
  };
  sites: Site[];
};

const CATEGORY_META: Record<string, { color: string; label: string; icon: string }> = {
  "historical site": { color: "#f1a54b", label: "Historical sites", icon: "⌂" },
  monument: { color: "#ef6b52", label: "Monuments", icon: "◆" },
  fortress: { color: "#9477d6", label: "Fortresses", icon: "▰" },
  museum: { color: "#4eb7a5", label: "Museums", icon: "▣" },
  "natural-cultural": { color: "#92b85b", label: "Natural culture", icon: "≈" },
  religious: { color: "#4d8fc7", label: "Religious", icon: "✦" },
};

const CATEGORY_OPTIONS = Object.entries(CATEGORY_META).map(([key, meta]) => ({
  key,
  color: meta.color,
  label: meta.label,
}));

const PERIODS = [
  {
    id: "Prehistoric",
    image: "/gallery/Time%20leaves%20layers/optimized/first-traces.webp",
    color: "#e7aa4d",
    range: "Before 3,000 BCE",
    title: "First traces",
    copy: "Rock engravings, burial landscapes and the earliest marks of human presence across the vast Sahara.",
  },
  {
    id: "Ancient",
    image: "/gallery/Time%20leaves%20layers/optimized/crossroads-of-empires.webp",
    color: "#4eb7a5",
    range: "3,000 BCE — 7th c.",
    title: "Crossroads of empires",
    copy: "Numidian, Roman and Byzantine layers reveal Algeria as a Mediterranean center of exchange and power.",
  },
  {
    id: "Medieval",
    image: "/gallery/Time%20leaves%20layers/optimized/cities-of-knowledge.webp",
    color: "#9477d6",
    range: "7th — 16th c.",
    title: "Cities of knowledge",
    copy: "Ksour, mosques, citadels and trading towns connect the coast, high plateaus and desert routes.",
  },
  {
    id: "Modern",
    image: "/gallery/Time%20leaves%20layers/optimized/memory-and-nation.webp",
    color: "#ef6b52",
    range: "16th c. — today",
    title: "Memory & nation",
    copy: "Ottoman palaces, colonial architecture and memorials carry stories of resistance and independence.",
  },
];

const Icon = ({
  name,
  size = 18,
}: {
  name: "map" | "layers" | "timeline" | "data" | "search" | "arrow" | "close";
  size?: number;
}) => {
  const paths = {
    map: (
      <>
        <path d="m3 6 5-3 8 3 5-3v15l-5 3-8-3-5 3Z" />
        <path d="M8 3v15M16 6v15" />
      </>
    ),
    layers: (
      <>
        <path d="m12 3-9 5 9 5 9-5Z" />
        <path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
      </>
    ),
    timeline: (
      <>
        <path d="M4 6h16M4 12h12M4 18h8" />
        <circle cx="20" cy="12" r="2" />
        <circle cx="14" cy="18" r="2" />
      </>
    ),
    data: (
      <>
        <path d="M5 20V10M12 20V4M19 20v-7" />
        <path d="M3 20h18" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    arrow: (
      <>
        <path d="M5 12h14M13 6l6 6-6 6" />
      </>
    ),
    close: (
      <>
        <path d="m6 6 12 12M18 6 6 18" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
};

const format = (n: number) => new Intl.NumberFormat("en").format(n);

export default function App() {
  const { t } = useTranslation();
  const [data, setData] = useState<HeritageData | null>(null);
  const [category, setCategory] = useState("all");
  const [wilaya, setWilaya] = useState("all");
  const [period, setPeriod] = useState("all");
  const [selected, setSelected] = useState<Site | null>(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch("/data/heritage.json", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Heritage data request failed (${response.status}).`);
        return response.json() as Promise<HeritageData>;
      })
      .then(setData)
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setDataError(
          error instanceof Error ? error.message : "Unknown heritage data loading error.",
        );
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach(
          (entry) => entry.isIntersecting && entry.target.classList.add("is-visible"),
        ),
      { threshold: 0.14 },
    );
    document.querySelectorAll(".reveal").forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  const wilayas = useMemo(
    () =>
      [
        ...new Set(
          data?.sites.map((site) => site.wilaya).filter((name) => name !== "Unassigned") ?? [],
        ),
      ].sort(),
    [data],
  );

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.sites.filter(
      (site) =>
        (category === "all" || site.category === category) &&
        (wilaya === "all" || site.wilaya === wilaya) &&
        (period === "all" || site.period === period),
    );
  }, [data, category, wilaya, period]);

  const searchResults = useMemo(() => {
    if (!query.trim() || !data) return [];
    const needle = query.toLocaleLowerCase();
    return data.sites
      .filter((site) =>
        `${site.name} ${site.nameFr} ${site.nameAr} ${site.wilaya}`
          .toLocaleLowerCase()
          .includes(needle),
      )
      .slice(0, 6);
  }, [data, query]);

  const wilayaCounts = useMemo(() => {
    const counts = new Map<string, number>();
    filtered.forEach((site) => counts.set(site.wilaya, (counts.get(site.wilaya) ?? 0) + 1));
    return [...counts]
      .filter(([name]) => name !== "Unassigned")
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [filtered]);

  const categoryCounts = useMemo(
    () =>
      Object.keys(CATEGORY_META).map((key) => ({
        key,
        count: filtered.filter((site) => site.category === key).length,
      })),
    [filtered],
  );

  const centuryData = useMemo(() => {
    const bins = new Map<number, number>();
    filtered.forEach((site) => {
      if (site.year === null || site.year < 0 || site.year > 2100) return;
      const century = Math.floor(site.year / 100) * 100;
      bins.set(century, (bins.get(century) ?? 0) + 1);
    });
    return [...bins].sort((a, b) => a[0] - b[0]).map(([year, records]) => ({ year, records }));
  }, [filtered]);

  const periodCounts = useMemo(
    () => [
      ...PERIODS.map((item) => ({
        id: item.id,
        name: item.id,
        value: filtered.filter((site) => site.period === item.id).length,
      })),
      {
        id: "Unspecified",
        name: "Period not recorded",
        value: filtered.filter((site) => site.period === "Unspecified").length,
      },
    ],
    [filtered],
  );

  const mapSites = filtered.filter((site) => site.lat !== null && site.lon !== null && hasDisplayableName(site));
  const maxWilaya = Math.max(1, ...wilayaCounts.map((item) => item[1]));
  const total = data?.summary.records ?? 2456;

  const selectChatHeritage = useCallback((id: string) => {
    const site = data?.sites.find((item) => item.id === id);
    if (!site) return;
    setCategory("all");
    setPeriod("all");
    setWilaya(site.wilaya === "Unassigned" ? "all" : site.wilaya);
    setSelected(site);
    document.getElementById("explore")?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start",
    });
  }, [data]);

  const selectChatWilaya = useCallback((name: string) => {
    setWilaya(name);
    setCategory("all");
    setPeriod("all");
    document.getElementById("explore")?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start",
    });
  }, []);
  const resetFilters = () => {
    setCategory("all");
    setWilaya("all");
    setPeriod("all");
  };

  return (
    <div className="min-h-screen bg-[#f4f0e8] text-[#193c38] selection:bg-[#e8a94c] selection:text-[#173b37]">
      <ScrollEffects />

      <header className="fixed inset-x-0 top-0 z-40 border-b border-white/10 bg-[#143934]/90 text-white backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between px-5 lg:px-10">
          <a href="#home" className="group flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-full border border-[#e7aa4d]/70 text-[#e7aa4d] transition group-hover:rotate-12">
              A
            </span>
            <span>
              <strong className="block font-serif text-lg leading-none tracking-wide">ATHAR</strong>
              <small className="text-[9px] uppercase tracking-[.28em] text-white/50">
                Algerian heritage atlas
              </small>
            </span>
          </a>
          <nav className="hidden items-center gap-8 text-xs uppercase tracking-[.16em] text-white/65 md:flex">
            <a className="nav-link" href="#gallery">
              {t("nav.gallery")}
            </a>
            <a className="nav-link" href="#clothing">
              {t("nav.clothing")}
            </a>
            <a className="nav-link" href="#explore">
              {t("nav.explore")}
            </a>
            <a className="nav-link" href="#regional-journey">
              {t("nav.regions")}
            </a>
            <a className="nav-link" href="#distribution">
              {t("nav.insights")}
            </a>
            <a className="nav-link" href="#journey">
              {t("nav.timeline")}
            </a>
            <a className="nav-link" href="#method">
              {t("nav.method")}
            </a>
          </nav>
          <div className="flex items-center rounded-full border border-white/15 p-0.5 text-[10px]" role="group" aria-label={t("language.label")}>
            {(["en", "fr"] as const).map((language) => <button key={language} type="button" aria-pressed={i18n.language === language} onClick={() => void i18n.changeLanguage(language)} className={`rounded-full px-2.5 py-1.5 transition ${i18n.language === language ? "bg-[#e7aa4d] font-bold text-[#173b37]" : "text-white/60 hover:text-white"}`}>{language.toUpperCase()}</button>)}
          </div>
          <button
            onClick={() => setSearchOpen(true)}
            className="flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-xs text-white/75 transition hover:border-[#e7aa4d]/70 hover:text-white"
          >
            <Icon name="search" size={15} />
            <span className="hidden sm:inline">{t("nav.search")}</span>
          </button>
        </div>
      </header>

      <main>
        <CinematicIntro
          summary={data?.summary ?? null}
          sites={data?.sites ?? []}
          dataError={dataError}
        />
        <RegionalJourney
          sites={data?.sites ?? []}
          dataReady={Boolean(data)}
          dataError={dataError}
        />
        <SpatialMorph sites={data?.sites ?? []} dataReady={Boolean(data)} dataError={dataError} />
        <WilayaCategoryViz
          sites={data?.sites ?? []}
          categories={CATEGORY_OPTIONS}
          dataReady={Boolean(data)}
          dataError={dataError}
        />
        <HeritageHierarchy
          sites={data?.sites ?? []}
          categories={CATEGORY_OPTIONS}
          dataReady={Boolean(data)}
          dataError={dataError}
        />
        <PeriodPortal
          sites={data?.sites ?? []}
          periods={PERIODS}
          dataReady={Boolean(data)}
          dataError={dataError}
        />
        <HeritageGallery />
        <SaidaStories />

        <section
          id="home"
          className="food-hero relative flex min-h-[calc(100svh-72px)] items-center overflow-hidden bg-[#143934] pt-[72px] text-white"
          style={{
            backgroundImage:
              "linear-gradient(90deg, rgba(10, 34, 30, .94) 0%, rgba(10, 34, 30, .78) 43%, rgba(10, 34, 30, .22) 100%), url('/gallery/food_pic/food_background.jpg')",
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a221e]/35 via-transparent to-[#0a221e]/10" />
          <div className="relative z-10 mx-auto grid w-full max-w-[1440px] gap-12 px-5 py-24 lg:grid-cols-[1.08fr_.92fr] lg:px-10 lg:py-28">
            <div className="max-w-3xl">
              <div className="mb-7 flex items-center gap-3 text-[11px] uppercase tracking-[.32em] text-[#e7aa4d]">
                <span className="h-px w-12 bg-[#e7aa4d]" /> A taste of Algeria · Food &amp; tradition
              </div>
              <h1 className="font-serif text-[clamp(3.7rem,8vw,7.6rem)] leading-[.84] tracking-[-.06em]">
                Algeria,
                <br />
                <em className="font-light text-[#e7aa4d]">served with stories.</em>
              </h1>
              <p className="mt-8 max-w-xl text-base leading-7 text-white/75 md:text-lg">
                Gather around fragrant couscous, warming chorba, crisp bourek and honeyed sweets.
                From the coast to the Sahara, discover the flavors and traditions that make an Algerian table feel like home.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-5">
                <a
                  href="#food-gallery"
                  className="group flex items-center gap-4 rounded-full bg-[#e7aa4d] px-6 py-3.5 text-sm font-semibold text-[#173b37] transition hover:bg-[#f2c176]"
                >
                  Explore food{" "}
                  <span className="transition group-hover:translate-x-1">
                    <Icon name="arrow" size={17} />
                  </span>
                </a>
                <span className="text-xs text-white/60">Recipes, regions and stories to share</span>
              </div>
            </div>
            <div className="hidden items-end justify-end lg:flex">
              <div className="rounded-2xl border border-white/20 bg-[#0a221e]/45 px-6 py-5 text-right shadow-xl backdrop-blur-sm">
                <p className="text-[9px] uppercase tracking-[.28em] text-[#e7aa4d]">From place to plate</p>
                <p className="mt-2 font-serif text-2xl text-white">A country of many tables</p>
              </div>
            </div>
          </div>
          <div className="absolute bottom-0 left-0 h-1 w-full bg-gradient-to-r from-[#e7aa4d] via-[#eb7459] to-[#4eb7a5]" />
        </section>

        <FoodGallery />
        <ClothingPage />

        <section className="border-b border-[#193c38]/10 bg-[#efe8da]">
          <div className="mx-auto grid max-w-[1440px] grid-cols-2 divide-x divide-[#193c38]/10 px-5 md:grid-cols-4 lg:px-10">
            {[
              [format(total), "documented places"],
              [format(data?.summary.geocoded ?? 1392), "mapped coordinates"],
              ["69", "wilayas represented"],
              ["4", "historical periods"],
            ].map(([value, label], index) => (
              <div
                key={label}
                className="metric-reveal px-4 py-8 md:px-8"
                style={{ animationDelay: `${index * 0.12}s` }}
              >
                <strong className="font-serif text-3xl text-[#193c38] md:text-4xl">{value}</strong>
                <span className="mt-1 block text-[10px] uppercase tracking-[.2em] text-[#193c38]/50">
                  {label}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section id="explore" className="scroll-mt-[72px] px-5 py-24 lg:px-10 lg:py-32">
          <div className="mx-auto max-w-[1440px]">
            <div className="reveal reveal-up mb-12 flex flex-col justify-between gap-7 lg:flex-row lg:items-end">
              <div>
                <p className="eyebrow">
                  <Icon name="map" size={15} /> Spatial exploration
                </p>
                <h2 className="section-title">
                  Where heritage <em>lives</em>
                </h2>
                <p className="mt-4 max-w-2xl text-sm leading-6 text-[#193c38]/60">
                  Each point is a geocoded record. Filter the collection to reveal how cultural
                  forms gather along the coast, across the Atlas and throughout the Sahara.
                </p>
              </div>
              <button
                onClick={resetFilters}
                className="self-start text-xs font-semibold uppercase tracking-[.15em] text-[#b86248] underline decoration-[#b86248]/30 underline-offset-4"
              >
                Reset all filters
              </button>
            </div>

            <div className="reveal reveal-up mb-5 grid gap-3 rounded-2xl border border-[#193c38]/10 bg-white/55 p-3 shadow-[0_15px_50px_rgba(25,60,56,.06)] md:grid-cols-3">
              <Filter
                label="Wilaya"
                value={wilaya}
                onChange={setWilaya}
                options={wilayas.map((name) => [name, name])}
              />
              <Filter
                label="Category"
                value={category}
                onChange={setCategory}
                options={Object.entries(CATEGORY_META).map(([key, meta]) => [key, meta.label])}
              />
              <Filter
                label="Period"
                value={period}
                onChange={setPeriod}
                options={[
                  ...PERIODS.map((item) => [item.id, item.id]),
                  ["Unspecified", "Period not recorded"],
                ]}
              />
            </div>

            <div className="reveal reveal-scale grid overflow-hidden rounded-[28px] border border-[#193c38]/10 bg-[#173b37] shadow-[0_25px_80px_rgba(20,57,52,.16)] lg:grid-cols-[1fr_310px]">
              <div className="relative min-h-[560px] overflow-hidden">
                <div className="absolute left-6 top-6 z-[500] rounded-full border border-white/20 bg-[#0e2d2a]/85 px-4 py-2 text-xs text-white/70 shadow-xl backdrop-blur">
                  <strong className="text-white">{format(mapSites.length)}</strong> visible named map
                  points
                </div>
                <HeritageMap
                  sites={mapSites}
                  colors={Object.fromEntries(
                    Object.entries(CATEGORY_META).map(([key, meta]) => [key, meta.color]),
                  )}
                  focused={wilaya !== "all"}
                  onSelect={(site) => setSelected(site as Site)}
                />
                <div className="absolute bottom-5 left-5 right-5 z-[500] flex flex-wrap gap-x-5 gap-y-2 rounded-xl border border-white/15 bg-[#0e2d2a]/85 p-3 shadow-xl backdrop-blur">
                  {Object.entries(CATEGORY_META).map(([key, meta]) => (
                    <span key={key} className="flex items-center gap-2 text-[10px] text-white/60">
                      <i className="h-2 w-2 rounded-full" style={{ background: meta.color }} />
                      {meta.label}
                    </span>
                  ))}
                </div>
              </div>
              <aside className="border-t border-white/10 bg-[#102f2c] p-6 text-white lg:border-l lg:border-t-0">
                <p className="text-[10px] uppercase tracking-[.22em] text-[#e7aa4d]">
                  Live selection
                </p>
                <div className="mt-5 border-b border-white/10 pb-6">
                  <strong className="font-serif text-5xl">{format(filtered.length)}</strong>
                  <p className="mt-2 text-xs leading-5 text-white/45">
                    records match the current filter combination
                  </p>
                </div>
                <div className="space-y-4 py-6">
                  {categoryCounts.map(({ key, count }) => (
                    <button
                      key={key}
                      onClick={() => setCategory(category === key ? "all" : key)}
                      className="group flex w-full items-center gap-3 text-left"
                    >
                      <span
                        className="grid h-7 w-7 place-items-center rounded-md text-xs"
                        style={{
                          background: `${CATEGORY_META[key].color}22`,
                          color: CATEGORY_META[key].color,
                        }}
                      >
                        {CATEGORY_META[key].icon}
                      </span>
                      <span className="flex-1 text-xs text-white/62 transition group-hover:text-white">
                        {CATEGORY_META[key].label}
                      </span>
                      <span className="font-mono text-xs text-white/80">{count}</span>
                    </button>
                  ))}
                </div>
                <div className="border-t border-white/10 pt-5 text-[10px] leading-5 text-white/35">
                  Map includes records with valid latitude and longitude. Click any point for
                  details.
                </div>
              </aside>
            </div>
          </div>
        </section>

        <section id="distribution" className="bg-[#ece4d5] px-5 py-24 lg:px-10 lg:py-32">
          <div className="mx-auto max-w-[1440px]">
            <div className="grid gap-12 lg:grid-cols-[.72fr_1.28fr]">
              <div className="reveal reveal-left">
                <p className="eyebrow">
                  <Icon name="data" size={15} /> Distribution analysis
                </p>
                <h2 className="section-title">
                  A collection
                  <br />
                  of <em>contrasts</em>
                </h2>
                <p className="mt-6 max-w-md text-sm leading-7 text-[#193c38]/60">
                  The coast has the densest documentation, while the Sahara holds fewer but
                  spatially expansive records. This is both a cultural pattern and a reminder that
                  recorded data is not the same as total heritage.
                </p>
                <div className="mt-10 rounded-2xl border border-[#193c38]/10 bg-[#f6f2ea] p-6">
                  <span className="text-[10px] uppercase tracking-[.2em] text-[#b86248]">
                    Reading the data
                  </span>
                  <p className="mt-3 font-serif text-xl leading-7">
                    “Visibility in a dataset reflects documentation effort as much as historical
                    importance.”
                  </p>
                </div>
              </div>
              <div className="reveal reveal-right rounded-[28px] bg-[#f8f5ee] p-6 shadow-[0_20px_60px_rgba(25,60,56,.08)] md:p-9">
                <div className="mb-8 flex items-end justify-between">
                  <div>
                    <h3 className="font-serif text-2xl">Leading wilayas</h3>
                    <p className="mt-1 text-xs text-[#193c38]/45">Records under current filters</p>
                  </div>
                  <span className="rounded-full bg-[#193c38]/5 px-3 py-1 text-[10px] uppercase tracking-wider">
                    Top 8
                  </span>
                </div>
                <div className="space-y-5">
                  {wilayaCounts.map(([name, count], index) => (
                    <button
                      key={name}
                      onClick={() => setWilaya(name)}
                      className="group grid w-full grid-cols-[24px_100px_1fr_40px] items-center gap-3 text-left md:grid-cols-[24px_130px_1fr_50px]"
                    >
                      <span className="font-mono text-[10px] text-[#193c38]/35">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="truncate text-xs font-semibold">{name}</span>
                      <span className="h-2 overflow-hidden rounded-full bg-[#193c38]/7">
                        <span
                          className="bar-grow block h-full rounded-full bg-gradient-to-r from-[#d87854] to-[#e9b24e]"
                          style={{
                            width: `${(count / maxWilaya) * 100}%`,
                            animationDelay: `${index * 0.08}s`,
                          }}
                        />
                      </span>
                      <span className="text-right font-mono text-xs">{count}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-9 grid grid-cols-3 gap-2 border-t border-[#193c38]/10 pt-7">
                  <MiniStat
                    value={`${Math.round((mapSites.length / Math.max(filtered.length, 1)) * 100)}%`}
                    label="geocoded"
                  />
                  <MiniStat
                    value={String(
                      new Set(filtered.map((site) => site.wilayaCode).filter(Boolean)).size,
                    )}
                    label="wilayas"
                  />
                  <MiniStat
                    value={String(
                      new Set(
                        filtered.map((site) => site.period).filter((p) => p !== "Unspecified"),
                      ).size,
                    )}
                    label="periods"
                  />
                </div>
              </div>
            </div>

            <div className="mt-8 grid gap-5 lg:grid-cols-[1fr_.8fr]">
              <div className="reveal reveal-left chart-card min-h-[390px] rounded-[28px] bg-[#f8f5ee] p-6 md:p-8">
                <div className="mb-5 flex items-start justify-between">
                  <div>
                    <h3 className="font-serif text-2xl">Heritage inventory</h3>
                    <p className="mt-1 text-xs text-[#193c38]/45">
                      Click a bar to filter the entire dashboard
                    </p>
                  </div>
                  <span className="chart-live">LIVE</span>
                </div>
                <ResponsiveContainer width="100%" height={290}>
                  <BarChart
                    data={categoryCounts.map((item) => ({
                      ...item,
                      name: CATEGORY_META[item.key].label,
                    }))}
                    layout="vertical"
                    margin={{ left: 10, right: 22 }}
                  >
                    <CartesianGrid stroke="#193c38" strokeOpacity={0.08} horizontal={false} />
                    <XAxis
                      type="number"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 10, fill: "#193c3888" }}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={110}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 10, fill: "#193c38" }}
                    />
                    <ChartTooltip cursor={{ fill: "#193c3808" }} content={<HeritageTooltip />} />
                    <Bar
                      dataKey="count"
                      radius={[0, 8, 8, 0]}
                      animationDuration={1200}
                      onClick={(entry) => setCategory(entry.key === category ? "all" : entry.key)}
                    >
                      {categoryCounts.map((item) => (
                        <Cell
                          key={item.key}
                          fill={CATEGORY_META[item.key].color}
                          className="cursor-pointer"
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="reveal reveal-right chart-card relative min-h-[390px] overflow-hidden rounded-[28px] bg-[#173b37] p-6 text-white md:p-8">
                <div>
                  <h3 className="font-serif text-2xl">Historical layers</h3>
                  <p className="mt-1 text-xs text-white/40">
                    All records grouped by documented period
                  </p>
                </div>
                <div className="relative h-[290px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={periodCounts}
                        dataKey="value"
                        nameKey="name"
                        innerRadius="58%"
                        outerRadius="84%"
                        paddingAngle={3}
                        stroke="none"
                        animationDuration={1500}
                        onClick={(entry) => setPeriod(entry.id === period ? "all" : entry.id)}
                      >
                        {periodCounts.map((item, index) => (
                          <Cell
                            key={item.name}
                            fill={["#f1a54b", "#ef6b52", "#9477d6", "#4eb7a5", "#66817c"][index]}
                            className="cursor-pointer outline-none"
                          />
                        ))}
                      </Pie>
                      <ChartTooltip content={<HeritageTooltip dark />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                    <span>
                      <strong className="block font-serif text-4xl">
                        {format(filtered.length)}
                      </strong>
                      <small className="text-[9px] uppercase tracking-[.2em] text-white/35">
                        records in this view
                      </small>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="reveal reveal-up chart-card mt-5 rounded-[28px] bg-[#f8f5ee] p-6 md:p-8">
              <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <div>
                  <h3 className="font-serif text-2xl">Source-recorded dates</h3>
                  <p className="mt-1 text-xs text-[#193c38]/45">
                    Available start years grouped by century
                  </p>
                </div>
                <span className="text-[10px] uppercase tracking-widest text-[#b86248]">
                  {centuryData.reduce((sum, item) => sum + item.records, 0)} records include an
                  exact year
                </span>
              </div>
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={centuryData} margin={{ left: -15, right: 8, top: 15 }}>
                  <defs>
                    <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#d87854" stopOpacity=".72" />
                      <stop offset="1" stopColor="#e7aa4d" stopOpacity=".05" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#193c38" strokeOpacity={0.1} vertical={false} />
                  <XAxis
                    dataKey="year"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fill: "#193c3888" }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fill: "#193c3888" }}
                  />
                  <ChartTooltip content={<HeritageTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="records"
                    stroke="#bd5e42"
                    strokeWidth={3}
                    fill="url(#areaFill)"
                    dot={{ r: 4, fill: "#bd5e42", strokeWidth: 0 }}
                    activeDot={{ r: 8, fill: "#e7aa4d", stroke: "#fff", strokeWidth: 3 }}
                    animationDuration={1800}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        <section
          id="journey"
          className="overflow-hidden bg-[#173b37] px-5 py-24 text-white lg:px-10 lg:py-32"
        >
          <div className="mx-auto max-w-[1440px]">
            <div className="reveal reveal-left mb-16 max-w-3xl">
              <p className="eyebrow eyebrow--light">
                <Icon name="timeline" size={15} /> Chronological storytelling
              </p>
              <h2 className="section-title text-white">
                Four chapters,
                <br />
                <em>one living memory</em>
              </h2>
              <p className="mt-5 text-sm leading-7 text-white/50">
                Move through time to see how Algeria’s cultural landscape accumulated rather than
                replaced its histories.
              </p>
            </div>
            <div className="relative">
              <div className="absolute left-4 top-0 h-full w-px bg-gradient-to-b from-[#e7aa4d] via-[#ef6b52] to-transparent md:left-1/2" />
              {PERIODS.map((item, index) => {
                const count = data?.sites.filter((site) => site.period === item.id).length ?? 0;
                const isActive = period === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setPeriod(isActive ? "all" : item.id);
                      document.querySelector("#explore")?.scrollIntoView({ behavior: "smooth" });
                    }}
                    className={`reveal ${index % 2 ? "reveal-right" : "reveal-left"} timeline-row group relative mb-10 grid w-full pl-12 text-left md:grid-cols-2 md:gap-20 md:pl-0 ${index % 2 ? "md:text-left" : "md:text-right"}`}
                  >
                    <span
                      className={`absolute left-[10px] top-7 z-10 h-3 w-3 rounded-full border-2 border-[#e7aa4d] bg-[#173b37] transition-all group-hover:scale-150 md:left-1/2 md:-translate-x-1/2 ${isActive ? "scale-150 bg-[#e7aa4d]" : ""}`}
                    />
                    <div
                      className={`${index % 2 ? "md:col-start-2" : ""} rounded-2xl border border-white/10 bg-white/[.035] p-6 transition duration-500 group-hover:-translate-y-1 group-hover:border-[#e7aa4d]/40 group-hover:bg-white/[.06]`}
                    >
                      <span className="font-mono text-[10px] uppercase tracking-[.18em] text-[#e7aa4d]">
                        {item.range}
                      </span>
                      <h3 className="mt-2 font-serif text-3xl">{item.title}</h3>
                      <p className="mt-3 text-xs leading-6 text-white/48">{item.copy}</p>
                      <div
                        className={`mt-5 flex items-center gap-3 ${index % 2 ? "" : "md:justify-end"}`}
                      >
                        <strong className="font-serif text-2xl text-[#e7aa4d]">{count}</strong>
                        <span className="text-[9px] uppercase tracking-widest text-white/35">
                          catalogued records
                        </span>
                      </div>
                    </div>
                    {index % 2 ? <div className="hidden md:block" /> : null}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section id="method" className="px-5 py-24 lg:px-10 lg:py-32">
          <div className="mx-auto max-w-[1440px]">
            <div className="grid gap-12 lg:grid-cols-[1fr_1.2fr]">
              <div className="reveal reveal-left">
                <p className="eyebrow">
                  <Icon name="layers" size={15} /> Visualization method
                </p>
                <h2 className="section-title">
                  From raw data
                  <br />
                  to <em>meaning</em>
                </h2>
                <p className="mt-5 max-w-md text-sm leading-7 text-[#193c38]/60">
                  This dashboard applies the course’s core principles: appropriate marks for each
                  data type, coordinated interaction, annotation, visual hierarchy and narrative
                  sequencing.
                </p>
              </div>
              <div className="reveal reveal-right grid gap-3 sm:grid-cols-2">
                {[
                  [
                    "01",
                    "Spatial data",
                    "Projected point map for latitude and longitude; color encodes category.",
                  ],
                  [
                    "02",
                    "Categorical data",
                    "Ranked bars compare wilayas without the distortion of pie charts.",
                  ],
                  [
                    "03",
                    "Temporal data",
                    "A sequenced timeline reveals the four documented historical periods.",
                  ],
                  [
                    "04",
                    "Interactivity",
                    "Linked filters update every view to support exploration and comparison.",
                  ],
                  [
                    "05",
                    "Storytelling",
                    "Annotations, transitions and editorial chapters guide interpretation.",
                  ],
                  [
                    "06",
                    "Python workflow",
                    "A reproducible Python script cleans, types and summarizes the source CSV.",
                  ],
                ].map(([number, title, copy]) => (
                  <div
                    key={number}
                    className="method-card rounded-2xl border border-[#193c38]/10 bg-white/45 p-6"
                  >
                    <span className="font-mono text-[10px] text-[#b86248]">{number}</span>
                    <h3 className="mt-5 font-serif text-xl">{title}</h3>
                    <p className="mt-2 text-xs leading-5 text-[#193c38]/52">{copy}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-16 flex flex-col justify-between gap-5 border-t border-[#193c38]/15 pt-7 text-[10px] uppercase tracking-[.14em] text-[#193c38]/45 md:flex-row">
              <span>Source: Algerian Ministry of Culture & OpenStreetMap records</span>
              <span>2,456 records · 1,392 geocoded · prepared with Python</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#0d2c29] px-5 py-10 text-white lg:px-10">
        <div className="mx-auto flex max-w-[1440px] flex-col justify-between gap-6 sm:flex-row sm:items-center">
          <div>
            <strong className="font-serif text-2xl">ATHAR</strong>
            <p className="mt-1 text-[10px] tracking-widest text-white/35">
              A journey through Algerian heritage
            </p>
          </div>
          <a href="#home" className="flex items-center gap-2 text-xs text-[#e7aa4d]">
            Back to the beginning{" "}
            <span className="-rotate-90">
              <Icon name="arrow" size={15} />
            </span>
          </a>
        </div>
      </footer>

      <AlgeriaChatbot
        language={i18n.language === "fr" ? "fr" : "en"}
        wilayas={wilayas}
        onSelectHeritage={selectChatHeritage}
        onSelectWilaya={selectChatWilaya}
      />
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end bg-[#08201d]/50 p-4 backdrop-blur-sm md:p-8"
          onClick={() => setSelected(null)}
        >
          <article
            className="detail-panel max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-[24px] bg-[#f5f0e7] p-7 text-[#193c38] shadow-2xl md:max-h-[calc(100dvh-4rem)]"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              onClick={() => setSelected(null)}
              className="float-right grid h-9 w-9 place-items-center rounded-full bg-[#193c38]/5 transition hover:rotate-90"
            >
              <Icon name="close" size={16} />
            </button>
            <span
              className="inline-flex rounded-full px-3 py-1 text-[9px] uppercase tracking-widest text-white"
              style={{ background: CATEGORY_META[selected.category]?.color }}
            >
              {CATEGORY_META[selected.category]?.label ?? selected.category}
            </span>
            <HeritagePhoto key={selected.id} recordId={selected.id} alt={selected.name} />
            <h3 className="mt-5 pr-8 font-serif text-3xl leading-tight">{selected.name}</h3>
            {selected.nameAr && (
              <p className="mt-2 text-xl text-[#193c38]/55" dir="rtl">
                {selected.nameAr}
              </p>
            )}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <Detail label="Wilaya" value={selected.wilaya} />
              <Detail label="Period" value={selected.period} />
            </div>
            <p className="mt-6 max-h-36 overflow-auto text-sm leading-6 text-[#193c38]/60">
              {selected.description ||
                "This record has no additional description in the source dataset."}
            </p>
            {selected.source && (
              <a
                href={selected.source}
                target="_blank"
                rel="noreferrer"
                className="mt-6 inline-flex items-center gap-2 text-xs font-semibold text-[#b86248]"
              >
                Open original source <Icon name="arrow" size={14} />
              </a>
            )}
          </article>
        </div>
      )}

      {searchOpen && (
        <div className="fixed inset-0 z-50 bg-[#092a27]/95 px-5 pt-[12vh] text-white backdrop-blur-xl">
          <button
            onClick={() => {
              setSearchOpen(false);
              setQuery("");
            }}
            className="absolute right-6 top-6 grid h-11 w-11 place-items-center rounded-full border border-white/15 transition hover:rotate-90"
          >
            <Icon name="close" />
          </button>
          <div className="mx-auto max-w-3xl">
            <p className="text-[10px] uppercase tracking-[.25em] text-[#e7aa4d]">
              {t("search.count", { count: format(total) })}
            </p>
            <div className="mt-5 flex items-center border-b border-white/20 pb-4">
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("search.placeholder")}
                className="w-full bg-transparent font-serif text-3xl outline-none placeholder:text-white/20 md:text-5xl"
              />
              <Icon name="search" size={30} />
            </div>
            <div className="mt-8 divide-y divide-white/10">
              {searchResults.map((site) => (
                <button
                  key={site.id}
                  onClick={() => {
                    setSelected(site);
                    setSearchOpen(false);
                    setQuery("");
                  }}
                  className="group flex w-full items-center gap-4 py-4 text-left"
                >
                  <i
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: CATEGORY_META[site.category]?.color }}
                  />
                  <span className="flex-1">
                    <strong className="block font-serif text-xl">{site.name}</strong>
                    <small className="text-white/35">
                      {site.wilaya} · {site.period}
                    </small>
                  </span>
                  <span className="opacity-0 transition group-hover:translate-x-1 group-hover:opacity-100">
                    <Icon name="arrow" />
                  </span>
                </button>
              ))}
              {query && searchResults.length === 0 && (
                <p className="py-8 text-white/40">{t("search.empty")}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Filter({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[][];
}) {
  return (
    <label className="relative rounded-xl border border-[#193c38]/8 bg-[#f8f5ee] px-4 py-2">
      <span className="block text-[9px] uppercase tracking-[.18em] text-[#193c38]/40">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-0.5 w-full cursor-pointer appearance-none bg-transparent pr-6 text-sm font-semibold outline-none"
      >
        <option value="all">All {label.toLowerCase()}s</option>
        {options.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute bottom-3 right-4 text-[10px]">▼</span>
    </label>
  );
}

function MiniStat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <strong className="font-serif text-2xl">{value}</strong>
      <span className="block text-[9px] uppercase tracking-widest text-[#193c38]/40">{label}</span>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#193c38]/5 p-3">
      <span className="text-[9px] uppercase tracking-widest text-[#193c38]/40">{label}</span>
      <strong className="mt-1 block text-sm">{value || "Unspecified"}</strong>
    </div>
  );
}

function HeritageTooltip({
  active,
  payload,
  label,
  dark = false,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; payload?: { name?: string } }>;
  label?: string | number;
  dark?: boolean;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0];
  return (
    <div
      className={`rounded-xl border px-4 py-3 shadow-xl backdrop-blur ${dark ? "border-white/10 bg-[#0d2c29]/95 text-white" : "border-[#193c38]/10 bg-[#fffdf8]/95 text-[#193c38]"}`}
    >
      <span className="block text-[9px] uppercase tracking-widest opacity-45">
        {item.payload?.name ?? label ?? item.name}
      </span>
      <strong className="mt-1 block font-serif text-2xl">{format(Number(item.value ?? 0))}</strong>
      <small className="opacity-45">heritage records</small>
    </div>
  );
}



