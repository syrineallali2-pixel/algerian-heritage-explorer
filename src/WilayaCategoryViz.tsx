import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { FocusEvent, KeyboardEvent } from "react";

type Site = {
  category: string;
  wilaya: string;
  wilayaCode: string;
};

type CategoryOption = { key: string; label: string; color: string };
type WilayaMapping = {
  officialCode: number;
  catalogueCode: string;
  catalogueName: string;
  officialName: string;
};
type RegionMapping = { wilayas: WilayaMapping[] };
type Position = [number, number];
type BoundaryGeometry =
  | { type: "Polygon"; coordinates: Position[][] }
  | { type: "MultiPolygon"; coordinates: Position[][][] };
type BoundaryCollection = {
  features: Array<{
    geometry: BoundaryGeometry;
    properties: { code: number };
  }>;
};
type WilayaRow = WilayaMapping & { counts: number[]; total: number };
type ProjectedWilaya = { code: number; name: string; d: string };
type ActiveCell = {
  officialCode: number;
  wilaya: string;
  category: string;
  count: number;
  rowIndex: number;
  categoryIndex: number;
};

const MAP_WIDTH = 560;
const MAP_HEIGHT = 650;
const MAP_PADDING = 28;
const CELL_REVEAL_STAGGER = 2.6;
const CELL_REVEAL_DURATION = 320;

function getPolygons(geometry: BoundaryGeometry): Position[][][] {
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

function normalizeCode(value: string) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? String(parsed).padStart(2, "0") : null;
}

function normalizeName(value: string) {
  return value
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function colorWithAlpha(color: string, alpha: number) {
  const value = Number.parseInt(color.slice(1), 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function MatrixCell({
  row,
  category,
  count,
  maximum,
  rowIndex,
  categoryIndex,
  categoryCount,
  mode,
  stackLeft,
  stackWidth,
  revealed,
  tabIndex,
  active,
  registerRef,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
  onClick,
  onKeyDown,
}: {
  row: WilayaRow;
  category: CategoryOption;
  count: number;
  maximum: number;
  rowIndex: number;
  categoryIndex: number;
  categoryCount: number;
  mode: "heatmap" | "stacked";
  stackLeft: number;
  stackWidth: number;
  revealed: boolean;
  tabIndex: number;
  active: boolean;
  registerRef: (key: string, element: HTMLButtonElement | null) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onFocus: () => void;
  onBlur: (event: FocusEvent<HTMLButtonElement>) => void;
  onClick: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const heatLeft = (categoryIndex / categoryCount) * 100;
  const heatWidth = 100 / categoryCount;
  const opacity = count === 0 ? 0.04 : 0.13 + (count / maximum) * 0.74;
  const key = `${rowIndex}-${categoryIndex}`;

  return (
    <button
      ref={(element) => registerRef(key, element)}
      type="button"
      className={`wilaya-matrix-cell ${revealed ? "is-revealed" : ""} ${mode === "stacked" ? "is-stacked" : ""} ${active ? "is-active" : ""}`}
      style={{
        left: `${heatLeft}%`,
        width: `${heatWidth}%`,
        backgroundColor:
          mode === "stacked" ? category.color : colorWithAlpha(category.color, opacity),
        animationDelay: `${Math.min((rowIndex * categoryCount + categoryIndex) * CELL_REVEAL_STAGGER, 1080)}ms`,
      }}
      data-heat-left={`${heatLeft}%`}
      data-heat-width={`${heatWidth}%`}
      data-stack-left={`${stackLeft}%`}
      data-stack-width={`${stackWidth}%`}
      tabIndex={tabIndex}
      aria-label={`${row.catalogueName}, ${category.label}: ${count} catalogue records`}
      aria-pressed={active}
      title={`${row.catalogueName} · ${category.label}: ${count} records`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      onClick={onClick}
      onKeyDown={onKeyDown}
    />
  );
}

function WilayaCategoryViz({
  sites,
  categories,
  dataReady,
  dataError,
}: {
  sites: Site[];
  categories: CategoryOption[];
  dataReady: boolean;
  dataError: string | null;
}) {
  const [mapping, setMapping] = useState<RegionMapping | null>(null);
  const [boundaries, setBoundaries] = useState<BoundaryCollection | null>(null);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [revealComplete, setRevealComplete] = useState(false);
  const [mode, setMode] = useState<"heatmap" | "stacked">("heatmap");
  const [morphing, setMorphing] = useState(false);
  const [hoveredCell, setHoveredCell] = useState<ActiveCell | null>(null);
  const [focusedCell, setFocusedCell] = useState<ActiveCell | null>(null);
  const [focusPosition, setFocusPosition] = useState({ row: 0, category: 0 });
  const sectionRef = useRef<HTMLElement>(null);
  const cellRefs = useRef(new Map<string, HTMLButtonElement>());
  const previousModeRef = useRef<"heatmap" | "stacked">("heatmap");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/data/wilaya-regions.json", { signal: controller.signal }),
      fetch("/data/wilaya-boundaries.geojson", { signal: controller.signal }),
    ])
      .then(async ([mappingResponse, boundaryResponse]) => {
        if (!mappingResponse.ok)
          throw new Error(`Region mapping request failed (${mappingResponse.status}).`);
        if (!boundaryResponse.ok)
          throw new Error(`Boundary request failed (${boundaryResponse.status}).`);
        return Promise.all([
          mappingResponse.json() as Promise<RegionMapping>,
          boundaryResponse.json() as Promise<BoundaryCollection>,
        ]);
      })
      .then(([regionData, boundaryData]) => {
        setMapping(regionData);
        setBoundaries(boundaryData);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setAssetError(
          error instanceof Error ? error.message : "Unknown category matrix loading error.",
        );
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    let revealTimer: number | undefined;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setVisible(true);
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setRevealComplete(true);
        else {
          revealTimer = window.setTimeout(
            () => setRevealComplete(true),
            CELL_REVEAL_STAGGER * 413 + CELL_REVEAL_DURATION,
          );
        }
        observer.disconnect();
      },
      { threshold: 0.15 },
    );
    observer.observe(section);
    return () => {
      observer.disconnect();
      if (revealTimer !== undefined) window.clearTimeout(revealTimer);
    };
  }, []);

  const rows = useMemo((): WilayaRow[] => {
    if (!mapping) return [];

    const codeToWilaya = new Map(
      mapping.wilayas.map((wilaya) => [normalizeCode(wilaya.catalogueCode) ?? "", wilaya]),
    );
    const nameToWilaya = new Map<string, WilayaMapping>(
      mapping.wilayas.flatMap((wilaya) => [
        [normalizeName(wilaya.catalogueName), wilaya] as [string, WilayaMapping],
        [normalizeName(wilaya.officialName), wilaya] as [string, WilayaMapping],
      ]),
    );
    const counts = new Map(
      mapping.wilayas.map((wilaya) => [wilaya.officialCode, categories.map(() => 0)]),
    );

    sites.forEach((site) => {
      const code = normalizeCode(site.wilayaCode);
      const wilaya =
        (code ? codeToWilaya.get(code) : undefined) ?? nameToWilaya.get(normalizeName(site.wilaya));
      const categoryIndex = categories.findIndex((category) => category.key === site.category);
      if (!wilaya || categoryIndex < 0) return;

      const wilayaCounts = counts.get(wilaya.officialCode);
      if (wilayaCounts) wilayaCounts[categoryIndex] += 1;
    });

    return [...mapping.wilayas]
      .sort((a, b) => a.officialCode - b.officialCode)
      .map((wilaya) => {
        const wilayaCounts = counts.get(wilaya.officialCode) ?? categories.map(() => 0);
        return {
          ...wilaya,
          counts: wilayaCounts,
          total: wilayaCounts.reduce((sum, count) => sum + count, 0),
        };
      });
  }, [mapping, sites, categories]);

  const projectedWilayas = useMemo((): ProjectedWilaya[] => {
    if (!boundaries?.features.length) return [];

    const coordinates = boundaries.features.flatMap((feature) =>
      getPolygons(feature.geometry).flatMap((polygon) => polygon.flat()),
    );
    if (!coordinates.length) return [];

    const referenceLatitude =
      coordinates.reduce((sum, point) => sum + point[1], 0) / coordinates.length;
    const longitudeScale = Math.cos((referenceLatitude * Math.PI) / 180);
    const xValues = coordinates.map(([longitude]) => longitude * longitudeScale);
    const yValues = coordinates.map(([, latitude]) => latitude);
    const minX = Math.min(...xValues);
    const maxX = Math.max(...xValues);
    const minY = Math.min(...yValues);
    const maxY = Math.max(...yValues);
    const scale = Math.min(
      (MAP_WIDTH - MAP_PADDING * 2) / (maxX - minX),
      (MAP_HEIGHT - MAP_PADDING * 2) / (maxY - minY),
    );
    const offsetX = (MAP_WIDTH - (maxX - minX) * scale) / 2;
    const offsetY = (MAP_HEIGHT - (maxY - minY) * scale) / 2;
    const project = ([longitude, latitude]: Position): Position => [
      offsetX + (longitude * longitudeScale - minX) * scale,
      MAP_HEIGHT - (offsetY + (latitude - minY) * scale),
    ];
    const names = new Map(
      mapping?.wilayas.map((wilaya) => [wilaya.officialCode, wilaya.officialName]) ?? [],
    );

    return boundaries.features.map((feature) => ({
      code: feature.properties.code,
      name: names.get(feature.properties.code) ?? `Wilaya ${feature.properties.code}`,
      d: getPolygons(feature.geometry)
        .flatMap((polygon) =>
          polygon.map((ring) => {
            if (!ring.length) return "";
            const [first, ...rest] = ring.map(project);
            return `M${first[0].toFixed(2)},${first[1].toFixed(2)}${rest
              .map(([x, y]) => `L${x.toFixed(2)},${y.toFixed(2)}`)
              .join("")}Z`;
          }),
        )
        .join(""),
    }));
  }, [boundaries, mapping]);

  const activeCell = hoveredCell ?? focusedCell;
  const maxCell = Math.max(1, ...rows.flatMap((row) => row.counts));
  const maxRowTotal = Math.max(1, ...rows.map((row) => row.total));
  const includedRecords = rows.reduce((sum, row) => sum + row.total, 0);
  const activeWilaya = activeCell
    ? rows.find((row) => row.officialCode === activeCell.officialCode)
    : null;
  const dataIsLoading = !dataReady && !dataError;
  const mapIsLoading = !boundaries || !mapping;

  useEffect(() => {
    if (!rows.length) return;
    const previousMode = previousModeRef.current;
    previousModeRef.current = mode;
    if (previousMode === mode) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const morphCells = () => {
      const position = mode === "stacked" ? "stack" : "heat";
      cellRefs.current.forEach((element) => {
        element.style.left = element.dataset[`${position}Left`] ?? element.style.left;
        element.style.width = element.dataset[`${position}Width`] ?? element.style.width;
      });
    };

    if (reducedMotion) {
      morphCells();
      setMorphing(false);
      return;
    }

    setMorphing(true);
    const animationFrame = window.requestAnimationFrame(morphCells);
    const timer = window.setTimeout(() => setMorphing(false), 880);
    return () => {
      window.cancelAnimationFrame(animationFrame);
      window.clearTimeout(timer);
    };
  }, [mode, rows.length]);

  const registerCell = (key: string, element: HTMLButtonElement | null) => {
    if (element) cellRefs.current.set(key, element);
    else cellRefs.current.delete(key);
  };

  const makeActiveCell = (row: WilayaRow, rowIndex: number, categoryIndex: number): ActiveCell => ({
    officialCode: row.officialCode,
    wilaya: row.catalogueName,
    category: categories[categoryIndex]?.label ?? "Category",
    count: row.counts[categoryIndex] ?? 0,
    rowIndex,
    categoryIndex,
  });

  const focusCell = (rowIndex: number, categoryIndex: number) => {
    if (!rows.length || !categories.length) return;
    const nextRow = Math.max(0, Math.min(rowIndex, rows.length - 1));
    const nextCategory = Math.max(0, Math.min(categoryIndex, categories.length - 1));
    setFocusPosition({ row: nextRow, category: nextCategory });
    cellRefs.current.get(`${nextRow}-${nextCategory}`)?.focus();
  };

  const handleCellKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    rowIndex: number,
    categoryIndex: number,
  ) => {
    let nextRow = rowIndex;
    let nextCategory = categoryIndex;
    let handled = true;

    if (event.key === "ArrowRight") nextCategory += 1;
    else if (event.key === "ArrowLeft") nextCategory -= 1;
    else if (event.key === "ArrowDown") nextRow += 1;
    else if (event.key === "ArrowUp") nextRow -= 1;
    else if (event.key === "Home") {
      if (event.ctrlKey) nextRow = 0;
      nextCategory = 0;
    } else if (event.key === "End") {
      if (event.ctrlKey) nextRow = rows.length - 1;
      nextCategory = categories.length - 1;
    } else handled = false;

    if (!handled) return;
    event.preventDefault();
    focusCell(nextRow, nextCategory);
  };

  const cellHeaders = (
    <>
      <tr className="wilaya-matrix-group-heading">
        <th scope="col" rowSpan={2}>
          Wilaya
        </th>
        <th scope="colgroup" colSpan={categories.length}>
          Heritage category
        </th>
        <th scope="col" rowSpan={2}>
          Total
        </th>
      </tr>
      <tr className="wilaya-matrix-category-heading">
        {categories.map((category) => (
          <th key={category.key} scope="col">
            {category.label}
          </th>
        ))}
      </tr>
    </>
  );

  return (
    <section
      id="wilaya-category"
      ref={sectionRef}
      className="wilaya-category-section px-5 py-20 lg:px-10 lg:py-28"
      aria-labelledby="wilaya-category-title"
    >
      <div className="mx-auto max-w-[1440px]">
        <div className="mb-12 max-w-3xl">
          <p className="eyebrow">
            <span className="h-px w-8 bg-[#b86248]" /> Categorical distribution · 69 wilayas
          </p>
          <h2 id="wilaya-category-title" className="section-title">
            A catalogue in <em>six colors</em>
          </h2>
          <p className="mt-5 max-w-2xl text-sm leading-7 text-[#193c38]/62">
            Compare the six catalogue categories across wilayas. Each cell is a record count; hover
            or focus it to locate that wilaya on the map.
          </p>
        </div>

        <div className="wilaya-category-layout">
          <div className="wilaya-matrix-panel">
            <div className="wilaya-matrix-toolbar">
              <div>
                <p className="wilaya-matrix-label">
                  {mode === "heatmap"
                    ? "CELL INTENSITY · RECORD COUNT"
                    : "STACKED TOTAL · ABSOLUTE RECORD COUNT"}
                </p>
                <p className="mt-1 text-[9px] text-[#193c38]/45">
                  {mode === "heatmap"
                    ? "The same category cells are arranged by wilaya."
                    : "Segments share one scale; total bar length compares catalogue size."}
                </p>
              </div>
              <button
                type="button"
                className="wilaya-morph-button"
                onClick={() => setMode(mode === "heatmap" ? "stacked" : "heatmap")}
                disabled={!revealComplete || morphing || !rows.length}
                aria-label={
                  mode === "heatmap"
                    ? "Morph the heatmap into stacked bars"
                    : "Return to the heatmap"
                }
              >
                {morphing
                  ? "Morphing…"
                  : mode === "heatmap"
                    ? "Morph to stacked bars"
                    : "Return to heatmap"}
                <span aria-hidden="true">↗</span>
              </button>
            </div>

            <div className={`wilaya-matrix-scroll ${visible ? "is-visible" : ""}`}>
              <table className="wilaya-matrix">
                <caption className="sr-only">
                  Counts of catalogue records in each heritage category for every wilaya. Select a
                  cell to highlight the wilaya on the map.
                </caption>
                <colgroup>
                  <col className="wilaya-name-column" />
                  {categories.map((category) => (
                    <col key={category.key} />
                  ))}
                  <col className="wilaya-total-column" />
                </colgroup>
                <thead>{cellHeaders}</thead>
                <tbody>
                  {rows.map((row, rowIndex) => {
                    let cumulative = 0;
                    const stackPositions = row.counts.map((count) => {
                      const left = (cumulative / maxRowTotal) * 100;
                      cumulative += count;
                      const width = (count / maxRowTotal) * 100;
                      return { left, width };
                    });

                    return (
                      <tr
                        key={row.officialCode}
                        className={
                          activeCell?.officialCode === row.officialCode ? "is-highlighted" : ""
                        }
                      >
                        <th scope="row" title={row.catalogueName}>
                          {row.catalogueName}
                        </th>
                        {mode === "stacked" ? (
                          <td className="wilaya-matrix-data-cell" colSpan={categories.length}>
                            <div className="wilaya-matrix-track">
                              {categories.map((category, categoryIndex) => {
                                const cell = makeActiveCell(row, rowIndex, categoryIndex);
                                const focused =
                                  focusPosition.row === rowIndex &&
                                  focusPosition.category === categoryIndex;
                                const active =
                                  activeCell?.officialCode === row.officialCode &&
                                  activeCell.categoryIndex === categoryIndex;
                                const stack = stackPositions[categoryIndex];

                                return (
                                  <MatrixCell
                                    key={category.key}
                                    row={row}
                                    category={category}
                                    count={row.counts[categoryIndex]}
                                    maximum={maxCell}
                                    rowIndex={rowIndex}
                                    categoryIndex={categoryIndex}
                                    categoryCount={categories.length}
                                    mode={mode}
                                    stackLeft={stack.left}
                                    stackWidth={stack.width}
                                    revealed={visible}
                                    tabIndex={focused ? 0 : -1}
                                    active={active}
                                    registerRef={registerCell}
                                    onMouseEnter={() => setHoveredCell(cell)}
                                    onMouseLeave={() => setHoveredCell(null)}
                                    onFocus={() => {
                                      setFocusPosition({ row: rowIndex, category: categoryIndex });
                                      setFocusedCell(cell);
                                    }}
                                    onBlur={(event) => {
                                      const next = event.relatedTarget;
                                      if (
                                        !(next instanceof Node) ||
                                        !event.currentTarget.closest("table")?.contains(next)
                                      ) {
                                        setFocusedCell(null);
                                      }
                                    }}
                                    onClick={() => setFocusedCell(cell)}
                                    onKeyDown={(event) =>
                                      handleCellKeyDown(event, rowIndex, categoryIndex)
                                    }
                                  />
                                );
                              })}
                            </div>
                          </td>
                        ) : (
                          categories.map((category, categoryIndex) => {
                            const cell = makeActiveCell(row, rowIndex, categoryIndex);
                            const focused =
                              focusPosition.row === rowIndex &&
                              focusPosition.category === categoryIndex;
                            const active =
                              activeCell?.officialCode === row.officialCode &&
                              activeCell.categoryIndex === categoryIndex;
                            const stack = stackPositions[categoryIndex];

                            return (
                              <td key={category.key} className="wilaya-matrix-data-cell">
                                <div className="wilaya-matrix-track">
                                  <MatrixCell
                                    key={category.key}
                                    row={row}
                                    category={category}
                                    count={row.counts[categoryIndex]}
                                    maximum={maxCell}
                                    rowIndex={rowIndex}
                                    categoryIndex={categoryIndex}
                                    categoryCount={categories.length}
                                    mode={mode}
                                    stackLeft={stack.left}
                                    stackWidth={stack.width}
                                    revealed={visible}
                                    tabIndex={focused ? 0 : -1}
                                    active={active}
                                    registerRef={registerCell}
                                    onMouseEnter={() => setHoveredCell(cell)}
                                    onMouseLeave={() => setHoveredCell(null)}
                                    onFocus={() => {
                                      setFocusPosition({ row: rowIndex, category: categoryIndex });
                                      setFocusedCell(cell);
                                    }}
                                    onBlur={(event) => {
                                      const next = event.relatedTarget;
                                      if (
                                        !(next instanceof Node) ||
                                        !event.currentTarget.closest("table")?.contains(next)
                                      ) {
                                        setFocusedCell(null);
                                      }
                                    }}
                                    onClick={() => setFocusedCell(cell)}
                                    onKeyDown={(event) =>
                                      handleCellKeyDown(event, rowIndex, categoryIndex)
                                    }
                                  />
                                </div>
                              </td>
                            );
                          })
                        )}
                        <td className="wilaya-matrix-total">{row.total.toLocaleString("en")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!rows.length && (
                <div
                  className="wilaya-matrix-status"
                  role={assetError || dataError ? "alert" : "status"}
                >
                  {assetError ??
                    dataError ??
                    (dataIsLoading ? "Loading catalogue records…" : "Loading wilaya mapping…")}
                </div>
              )}
            </div>

            <div className="wilaya-category-legend" aria-label="Category color legend">
              {categories.map((category) => (
                <span key={category.key}>
                  <i style={{ backgroundColor: category.color }} />
                  {category.label}
                </span>
              ))}
            </div>
            <p className="wilaya-matrix-footnote">
              {includedRecords.toLocaleString("en")} catalogue records are counted across the 69
              mapped wilayas and six categories; unmatched records are excluded.
            </p>
          </div>

          <aside className="wilaya-highlight-panel">
            <div className="wilaya-highlight-map">
              <svg
                viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                role="img"
                aria-labelledby="category-map-title"
              >
                <title id="category-map-title">
                  {activeWilaya
                    ? `${activeWilaya.catalogueName} highlighted on the wilaya map`
                    : "Algeria wilaya boundaries"}
                </title>
                {projectedWilayas.map((wilaya) => {
                  const highlighted = activeCell?.officialCode === wilaya.code;
                  return (
                    <path
                      key={wilaya.code}
                      d={wilaya.d}
                      fill={highlighted ? "#e7aa4d" : "#f4f0e8"}
                      fillOpacity={highlighted ? 0.88 : 0.12}
                      stroke={highlighted ? "#fff0ce" : "rgba(255,255,255,.56)"}
                      strokeWidth={highlighted ? 1.6 : 0.8}
                      vectorEffect="non-scaling-stroke"
                    >
                      <title>{wilaya.name}</title>
                    </path>
                  );
                })}
              </svg>
              {mapIsLoading && (
                <div
                  className="wilaya-highlight-status"
                  role={assetError || dataError ? "alert" : "status"}
                >
                  {assetError ??
                    dataError ??
                    (dataIsLoading ? "Loading catalogue data…" : "Loading wilaya boundaries…")}
                </div>
              )}
            </div>
            <p className="wilaya-highlight-kicker">{activeCell ? "SELECTED CELL" : "MAP LINK"}</p>
            <h3 className="wilaya-highlight-title">
              {activeCell?.wilaya ?? "Hover or focus a cell"}
            </h3>
            <p className="wilaya-highlight-detail">
              {activeCell
                ? `${activeCell.category} · ${activeCell.count.toLocaleString("en")} catalogue records`
                : "A category cell lights up its corresponding wilaya."}
            </p>
            <div className="wilaya-summary-strip">
              <span>
                <strong>{rows.length}</strong> wilayas
              </span>
              <span>
                <strong>{categories.length}</strong> categories
              </span>
              <span>
                <strong>{includedRecords.toLocaleString("en")}</strong> counted records
              </span>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}

export default memo(WilayaCategoryViz);
