import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Site = {
  id: string;
  name: string;
  category: string;
  wilaya: string;
  wilayaCode: string;
  lat: number | null;
  lon: number | null;
};

type RegionId = "north-coast" | "highlands" | "east" | "west" | "sahara";

type WilayaMapping = {
  officialCode: number;
  catalogueCode: string;
  catalogueName: string;
  officialName: string;
  storyRegion: RegionId;
};

type RegionMapping = {
  wilayas: WilayaMapping[];
};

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

type RegionBounds = { minX: number; maxX: number; minY: number; maxY: number };
type MapPath = { code: number; region: RegionId; d: string };
type CanvasPoint = { x: number; y: number; region: RegionId | null };

const MAP_WIDTH = 560;
const MAP_HEIGHT = 650;
const MAP_PADDING = 28;

const REGIONS: Array<{
  id: RegionId;
  name: string;
  heading: string;
  copy: string;
  method: string;
}> = [
  {
    id: "north-coast",
    name: "North coast",
    heading: "Where the land meets the Mediterranean",
    copy: "Coastal wilayas form the northern edge of this atlas. Each point marks a geocoded catalogue record, not a measure of visitor activity.",
    method: "Coastal wilayas marked by the source dataset are grouped here.",
  },
  {
    id: "highlands",
    name: "Highlands",
    heading: "Across the High Plateaus",
    copy: "The High Plateaus grouping carries the story inland. Counts show how many catalogue records are assigned to these wilayas.",
    method: "The source dataset's High Plateaus class is retained.",
  },
  {
    id: "east",
    name: "East",
    heading: "An eastern lens on the interior",
    copy: "This project-defined group brings together inland northern wilayas east of the mapping threshold. It is a visual grouping, not an administrative region.",
    method: "Inland northern wilayas at or east of 3°E are grouped here.",
  },
  {
    id: "west",
    name: "West",
    heading: "West across the interior",
    copy: "The western interior completes the north's project-defined split. Compare its catalogue count with the other regions without treating records as a measure of heritage value.",
    method: "Inland northern wilayas west of 3°E are grouped here.",
  },
  {
    id: "sahara",
    name: "Sahara",
    heading: "Across the Sahara",
    copy: "The Saharan grouping spans the south of the map. Its plotted points are records with coordinates; gaps may reflect catalogue coverage rather than absence of heritage.",
    method: "The source dataset's Sahara class is retained.",
  },
];

function getRings(geometry: BoundaryGeometry): Position[][] {
  return geometry.type === "Polygon" ? geometry.coordinates : geometry.coordinates.flat();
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

function getSiteRegion(
  site: Site,
  codeToRegion: Map<string, RegionId>,
  nameToRegion: Map<string, RegionId>,
) {
  const code = normalizeCode(site.wilayaCode);
  return (
    (code ? codeToRegion.get(code) : undefined) ?? nameToRegion.get(normalizeName(site.wilaya))
  );
}

export default function RegionalJourney({
  sites,
  dataReady,
  dataError,
}: {
  sites: Site[];
  dataReady: boolean;
  dataError: string | null;
}) {
  const [mapping, setMapping] = useState<RegionMapping | null>(null);
  const [boundaries, setBoundaries] = useState<BoundaryCollection | null>(null);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [canvasError, setCanvasError] = useState<string | null>(null);
  const [activeRegion, setActiveRegion] = useState<RegionId>("north-coast");
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
  const mapFrameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stepRefs = useRef<Array<HTMLElement | null>>([]);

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
          error instanceof Error ? error.message : "Unknown regional map loading error.",
        );
      });

    return () => controller.abort();
  }, []);

  const codeToRegion = useMemo(
    () =>
      new Map(
        mapping?.wilayas.map((wilaya) => [
          normalizeCode(wilaya.catalogueCode) ?? "",
          wilaya.storyRegion,
        ]) ?? [],
      ),
    [mapping],
  );
  const nameToRegion = useMemo(
    () =>
      new Map(
        mapping?.wilayas.flatMap((wilaya) => [
          [normalizeName(wilaya.catalogueName), wilaya.storyRegion],
          [normalizeName(wilaya.officialName), wilaya.storyRegion],
        ]) ?? [],
      ),
    [mapping],
  );

  const mapData = useMemo(() => {
    if (!mapping || !boundaries?.features.length) return null;

    const allCoordinates = boundaries.features.flatMap((feature) =>
      getRings(feature.geometry).flat(),
    );
    if (!allCoordinates.length) return null;

    const referenceLatitude =
      allCoordinates.reduce((sum, point) => sum + point[1], 0) / allCoordinates.length;
    const longitudeScale = Math.cos((referenceLatitude * Math.PI) / 180);
    const xValues = allCoordinates.map(([longitude]) => longitude * longitudeScale);
    const yValues = allCoordinates.map(([, latitude]) => latitude);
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
    const officialCodeToRegion = new Map(
      mapping.wilayas.map((wilaya) => [wilaya.officialCode, wilaya.storyRegion]),
    );
    const regionBounds = new Map<RegionId, RegionBounds>();
    const paths: MapPath[] = boundaries.features.map((feature) => {
      const region = officialCodeToRegion.get(feature.properties.code);
      if (!region)
        throw new Error(
          `No story region is mapped for official wilaya code ${feature.properties.code}.`,
        );

      const rings = getRings(feature.geometry).map((ring) => ring.map(project));
      rings.flat().forEach(([x, y]) => {
        const bounds = regionBounds.get(region);
        if (bounds) {
          bounds.minX = Math.min(bounds.minX, x);
          bounds.maxX = Math.max(bounds.maxX, x);
          bounds.minY = Math.min(bounds.minY, y);
          bounds.maxY = Math.max(bounds.maxY, y);
        } else {
          regionBounds.set(region, { minX: x, maxX: x, minY: y, maxY: y });
        }
      });

      const d = rings
        .map((ring) => {
          if (!ring.length) return "";
          const [first, ...rest] = ring;
          return `M${first[0].toFixed(2)},${first[1].toFixed(2)}${rest
            .map(([x, y]) => `L${x.toFixed(2)},${y.toFixed(2)}`)
            .join("")}Z`;
        })
        .join("");

      return { code: feature.properties.code, region, d };
    });

    return { paths, project, regionBounds };
  }, [boundaries, mapping]);

  const regionalSites = useMemo(() => {
    const counts = new Map(
      REGIONS.map((region) => [
        region.id,
        {
          records: 0,
          geocoded: 0,
          wilayas:
            mapping?.wilayas.filter((wilaya) => wilaya.storyRegion === region.id).length ?? 0,
        },
      ]),
    );
    sites.forEach((site) => {
      const region = getSiteRegion(site, codeToRegion, nameToRegion);
      if (!region) return;
      const count = counts.get(region);
      if (!count) return;
      count.records += 1;
      if (
        typeof site.lat === "number" &&
        Number.isFinite(site.lat) &&
        typeof site.lon === "number" &&
        Number.isFinite(site.lon)
      ) {
        count.geocoded += 1;
      }
    });

    return REGIONS.map((region) => ({ ...region, ...counts.get(region.id)! }));
  }, [sites, mapping, codeToRegion, nameToRegion]);

  const projectedSites = useMemo((): CanvasPoint[] => {
    if (!mapData) return [];
    return sites.flatMap((site) => {
      if (
        typeof site.lat !== "number" ||
        !Number.isFinite(site.lat) ||
        typeof site.lon !== "number" ||
        !Number.isFinite(site.lon)
      ) {
        return [];
      }
      const region = getSiteRegion(site, codeToRegion, nameToRegion) ?? null;
      const [x, y] = mapData.project([site.lon, site.lat]);
      return [{ x, y, region }];
    });
  }, [sites, mapData, codeToRegion, nameToRegion]);

  const active = regionalSites.find((region) => region.id === activeRegion) ?? regionalSites[0];
  const maxRecords = Math.max(1, ...regionalSites.map((region) => region.records));
  const assignedRecords = regionalSites.reduce((sum, region) => sum + region.records, 0);
  const geocodedRecords = sites.filter(
    (site) =>
      typeof site.lat === "number" &&
      Number.isFinite(site.lat) &&
      typeof site.lon === "number" &&
      Number.isFinite(site.lon),
  ).length;
  const assignedGeocodedRecords = regionalSites.reduce((sum, region) => sum + region.geocoded, 0);
  const unassignedGeocodedRecords = Math.max(0, geocodedRecords - assignedGeocodedRecords);

  useEffect(() => {
    const frame = mapFrameRef.current;
    if (!frame) return;

    const observer = new ResizeObserver(([entry]) => {
      setFrameSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visibleStep = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        const region = visibleStep?.target.getAttribute("data-region");
        if (region && REGIONS.some((item) => item.id === region))
          setActiveRegion(region as RegionId);
      },
      { rootMargin: "-34% 0px -44% 0px", threshold: 0.1 },
    );

    stepRefs.current.forEach((step) => step && observer.observe(step));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const frame = mapFrameRef.current;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!frame || !canvas || !context) {
      if (canvas)
        setCanvasError("The browser could not create a canvas for the regional site markers.");
      return;
    }

    setCanvasError(null);
    const { width, height } = frame.getBoundingClientRect();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(
      (width / MAP_WIDTH) * pixelRatio,
      0,
      0,
      (height / MAP_HEIGHT) * pixelRatio,
      0,
      0,
    );
    context.clearRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

    projectedSites.forEach((point) => {
      const isActive = point.region === activeRegion;
      context.globalAlpha = isActive ? 0.92 : point.region === null ? 0.32 : 0.12;
      context.fillStyle = isActive ? "#e7aa4d" : point.region === null ? "#ffffff" : "#f4f0e8";
      context.beginPath();
      context.arc(point.x, point.y, isActive ? 2 : 1.25, 0, Math.PI * 2);
      context.fill();
    });
    context.globalAlpha = 1;
  }, [projectedSites, activeRegion, frameSize]);

  const cameraTransform = useMemo(() => {
    const bounds = mapData?.regionBounds.get(activeRegion);
    if (!bounds || !frameSize.width || !frameSize.height) return "matrix(1, 0, 0, 1, 0, 0)";

    const scaleX = frameSize.width / MAP_WIDTH;
    const scaleY = frameSize.height / MAP_HEIGHT;
    const regionWidth = Math.max(1, (bounds.maxX - bounds.minX) * scaleX);
    const regionHeight = Math.max(1, (bounds.maxY - bounds.minY) * scaleY);
    const zoom = Math.min(
      (frameSize.width - 72) / regionWidth,
      (frameSize.height - 72) / regionHeight,
      4,
    );
    const centerX = ((bounds.minX + bounds.maxX) / 2) * scaleX;
    const centerY = ((bounds.minY + bounds.maxY) / 2) * scaleY;
    const translateX = frameSize.width / 2 - centerX * zoom;
    const translateY = frameSize.height / 2 - centerY * zoom;
    return `matrix(${zoom}, 0, 0, ${zoom}, ${translateX}, ${translateY})`;
  }, [mapData, activeRegion, frameSize]);

  const selectRegion = useCallback((region: RegionId) => {
    setActiveRegion(region);
    const step = stepRefs.current.find((item) => item?.getAttribute("data-region") === region);
    step?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "center",
    });
  }, []);

  useEffect(() => {
    const handleRegionSelection = (event: Event) => {
      const regionId = (event as CustomEvent<{ regionId?: string }>).detail?.regionId;
      if (["north-coast", "highlands", "east", "west", "sahara"].includes(regionId || "")) {
        selectRegion(regionId as RegionId);
      }
    };
    window.addEventListener("athar:select-region", handleRegionSelection);
    return () => window.removeEventListener("athar:select-region", handleRegionSelection);
  }, [selectRegion]);

  return (
    <section
      id="regional-journey"
      className="regional-journey px-5 py-20 lg:px-10 lg:py-28"
      aria-labelledby="regional-journey-title"
    >
      <div className="mx-auto max-w-[1440px]">
        <div className="regional-heading mb-12 max-w-3xl">
          <p className="eyebrow">
            <span className="h-px w-8 bg-[#b86248]" /> A journey through the atlas · 05 regions
          </p>
          <h2 id="regional-journey-title" className="section-title">
            One country, <em>five lenses</em>
          </h2>
          <p className="mt-5 max-w-2xl text-sm leading-7 text-[#193c38]/65">
            Follow the catalogue from the coast to the Sahara. The regional groups are a
            project-defined reading of the 69 wilayas, not official administrative regions.
          </p>
        </div>

        <div className="regional-layout">
          <div className="regional-map-sticky">
            <div className="regional-map-card">
              <div className="regional-map-window" ref={mapFrameRef}>
                <div className="regional-map-plane" style={{ transform: cameraTransform }}>
                  <svg
                    viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                    role="img"
                    aria-labelledby="regional-map-title regional-map-description"
                  >
                    <title id="regional-map-title">{active?.name ?? "Algeria"} heritage map</title>
                    <desc id="regional-map-description">
                      Wilaya boundaries with geocoded catalogue sites.{" "}
                      {active?.name ?? "The active region"} is highlighted.
                    </desc>
                    <g>
                      {mapData?.paths.map((path) => {
                        const selected = path.region === activeRegion;
                        return (
                          <path
                            key={path.code}
                            d={path.d}
                            fill={selected ? "#e7aa4d" : "#f4f0e8"}
                            fillOpacity={selected ? 0.42 : 0.035}
                            stroke={selected ? "#f2c176" : "rgba(255,255,255,.3)"}
                            strokeWidth={selected ? 1.15 : 0.55}
                            vectorEffect="non-scaling-stroke"
                          />
                        );
                      })}
                    </g>
                  </svg>
                  <canvas ref={canvasRef} className="regional-sites-canvas" aria-hidden="true" />
                </div>
                <div className="regional-map-label">
                  <span>
                    {String(REGIONS.findIndex((region) => region.id === activeRegion) + 1).padStart(
                      2,
                      "0",
                    )}{" "}
                    / 05
                  </span>
                  <strong>{active?.name}</strong>
                  <small>{active?.geocoded ?? 0} geocoded records</small>
                </div>
                {!mapping || !boundaries ? (
                  <div className="regional-map-status" role={assetError ? "alert" : "status"}>
                    {assetError ?? "Loading verified wilaya boundaries…"}
                  </div>
                ) : null}
                {canvasError ? (
                  <p className="regional-canvas-error" role="alert">
                    {canvasError}
                  </p>
                ) : null}
              </div>

              <div className="regional-chart">
                <div className="mb-3 flex items-end justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-lg text-white">Catalogue by region</h3>
                    <p className="mt-1 text-[9px] leading-4 text-white/45">
                      Records assigned by wilaya · not visitor counts
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[9px] text-[#e7aa4d]">
                    {assignedRecords.toLocaleString("en")} assigned
                  </span>
                </div>
                <div className="grid gap-1.5" role="group" aria-label="Select a region to explore">
                  {regionalSites.map((region) => (
                    <button
                      key={region.id}
                      type="button"
                      aria-pressed={region.id === activeRegion}
                      aria-label={`${region.name}: ${region.records} catalogue records. Explore this region.`}
                      onClick={() => selectRegion(region.id)}
                      className={`regional-bar-row ${region.id === activeRegion ? "is-active" : ""}`}
                    >
                      <span className="regional-bar-name">{region.name}</span>
                      <span className="regional-bar-track">
                        <i style={{ width: `${(region.records / maxRecords) * 100}%` }} />
                      </span>
                      <strong>{region.records.toLocaleString("en")}</strong>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <p className="regional-source-note">
              {dataReady
                ? `${assignedRecords.toLocaleString("en")} of ${sites.length.toLocaleString("en")} catalogue records map to these story regions; ${unassignedGeocodedRecords.toLocaleString("en")} geocoded records have no regional crosswalk.`
                : (dataError ?? "Loading catalogue records…")}
            </p>
          </div>

          <div className="regional-steps">
            {regionalSites.map((region, index) => (
              <article
                key={region.id}
                ref={(element) => {
                  stepRefs.current[index] = element;
                }}
                data-region={region.id}
                className={`regional-step ${region.id === activeRegion ? "is-active" : ""}`}
                aria-labelledby={`regional-step-title-${region.id}`}
              >
                <div className="regional-step-number">{String(index + 1).padStart(2, "0")}</div>
                <p className="eyebrow">
                  {region.name} · {index + 1} of 5
                </p>
                <h3 id={`regional-step-title-${region.id}`} className="regional-step-title">
                  {region.heading}
                </h3>
                <p className="regional-step-copy">{region.copy}</p>
                <div className="regional-step-stats">
                  <div>
                    <strong>{region.records.toLocaleString("en")}</strong>
                    <span>catalogue records</span>
                  </div>
                  <div>
                    <strong>{region.geocoded.toLocaleString("en")}</strong>
                    <span>with coordinates</span>
                  </div>
                  <div>
                    <strong>{region.wilayas}</strong>
                    <span>wilayas grouped</span>
                  </div>
                  <p>{region.method}</p>
                </div>
                <button
                  type="button"
                  className="regional-focus-button"
                  aria-pressed={region.id === activeRegion}
                  onClick={() => selectRegion(region.id)}
                >
                  {region.id === activeRegion ? "Region in focus" : "Focus this region"}
                  <span aria-hidden="true">↗</span>
                </button>
              </article>
            ))}
          </div>
        </div>

        <div className="regional-endnote mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#193c38]/15 pt-5">
          <p className="text-[10px] leading-5 text-[#193c38]/50">
            Regional counts describe this catalogue and its wilaya crosswalk; they do not measure
            site quality or visitor activity.
          </p>
          <a
            href="#home"
            className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#b86248] underline decoration-[#b86248]/35 underline-offset-4"
          >
            Continue to the dashboard
          </a>
        </div>
      </div>
    </section>
  );
}
