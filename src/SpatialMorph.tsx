import { useEffect, useMemo, useRef, useState } from "react";

type Site = {
  id: string;
  name: string;
  wilaya: string;
  wilayaCode: string;
  lat: number | null;
  lon: number | null;
};

type Position = [number, number];
type BoundaryGeometry =
  | { type: "Polygon"; coordinates: Position[][] }
  | { type: "MultiPolygon"; coordinates: Position[][][] };

type WilayaMapping = {
  officialCode: number;
  catalogueCode: string;
  catalogueName: string;
  officialName: string;
};

type RegionMapping = { wilayas: WilayaMapping[] };
type BoundaryCollection = {
  features: Array<{
    geometry: BoundaryGeometry;
    properties: { code: number };
  }>;
};

type ViewMode = "scatter" | "clusters" | "hexbin" | "choropleth";
type SpatialPoint = { x: number; y: number; officialCode: number | null };
type Bin = { x: number; y: number; count: number };
type ProjectedWilaya = { code: number; path: Path2D; centroid: Position };
type SpatialData = {
  points: SpatialPoint[];
  clusters: Bin[];
  clusterPositions: Position[];
  hexagons: Bin[];
  hexagonPositions: Position[];
  wilayaPositions: Position[];
  countsByCode: Map<number, number>;
  matchedCount: number;
  maximumWilayaCount: number;
  maximumHexagonCount: number;
};
type ProjectedMap = { wilayas: ProjectedWilaya[]; project: (position: Position) => Position };

const MAP_WIDTH = 560;
const MAP_HEIGHT = 650;
const MAP_PADDING = 28;
const HEX_SIZE = 14;

const VIEW_MODES: Array<{
  id: ViewMode;
  name: string;
  question: string;
  method: string;
}> = [
  {
    id: "scatter",
    name: "Scatter",
    question: "Where is each geocoded record located?",
    method: "One point represents one catalogue record with coordinates.",
  },
  {
    id: "clusters",
    name: "Clusters",
    question: "Where do nearby records gather?",
    method: "Points group into 42-pixel grid cells; circle area grows with the record count.",
  },
  {
    id: "hexbin",
    name: "Hexbin density",
    question: "Where are mapped records most concentrated?",
    method:
      "Each hexagon counts records in a regular spatial bin; this is not a continuous density estimate.",
  },
  {
    id: "choropleth",
    name: "Wilaya choropleth",
    question: "Which wilayas contain the most geocoded records?",
    method: "Darker gold indicates more matched coordinates. Counts are not population-normalized.",
  },
];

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

function getRingCentroid(ring: Position[]): { center: Position; area: number } {
  let twiceArea = 0;
  let xTotal = 0;
  let yTotal = 0;

  for (let index = 0; index < ring.length; index += 1) {
    const current = ring[index];
    const next = ring[(index + 1) % ring.length];
    const cross = current[0] * next[1] - next[0] * current[1];
    twiceArea += cross;
    xTotal += (current[0] + next[0]) * cross;
    yTotal += (current[1] + next[1]) * cross;
  }

  if (Math.abs(twiceArea) > 0.001) {
    return {
      center: [xTotal / (3 * twiceArea), yTotal / (3 * twiceArea)],
      area: Math.abs(twiceArea / 2),
    };
  }

  const center = ring.reduce<Position>(
    (sum, point) => [sum[0] + point[0] / ring.length, sum[1] + point[1] / ring.length],
    [0, 0],
  );
  return { center, area: 0 };
}

function makeBins(points: SpatialPoint[], kind: "cluster" | "hexagon") {
  const groups = new Map<string, { x: number; y: number; indices: number[] }>();
  const positions: Position[] = new Array(points.length);

  points.forEach((point, index) => {
    let x: number;
    let y: number;
    let key: string;

    if (kind === "cluster") {
      const column = Math.floor(point.x / 42);
      const row = Math.floor(point.y / 42);
      x = (column + 0.5) * 42;
      y = (row + 0.5) * 42;
      key = `${column}:${row}`;
    } else {
      const q = ((2 / 3) * point.x) / HEX_SIZE;
      const r = ((-1 / 3) * point.x + (Math.sqrt(3) / 3) * point.y) / HEX_SIZE;
      let cubeX = Math.round(q);
      let cubeZ = Math.round(r);
      let cubeY = Math.round(-q - r);
      const xError = Math.abs(cubeX - q);
      const yError = Math.abs(cubeY + q + r);
      const zError = Math.abs(cubeZ - r);
      if (xError > yError && xError > zError) cubeX = -cubeY - cubeZ;
      else if (yError > zError) cubeY = -cubeX - cubeZ;
      else cubeZ = -cubeX - cubeY;
      x = HEX_SIZE * 1.5 * cubeX;
      y = HEX_SIZE * Math.sqrt(3) * (cubeZ + cubeX / 2);
      key = `${cubeX}:${cubeZ}`;
    }

    const group = groups.get(key);
    if (group) group.indices.push(index);
    else groups.set(key, { x, y, indices: [index] });
  });

  const bins: Bin[] = [];
  groups.forEach((group) => {
    bins.push({ x: group.x, y: group.y, count: group.indices.length });
    group.indices.forEach((index) => {
      positions[index] = [group.x, group.y];
    });
  });

  return { bins, positions };
}

function drawHexagon(context: CanvasRenderingContext2D, x: number, y: number, size: number) {
  context.moveTo(x + size, y);
  for (let side = 1; side < 6; side += 1) {
    const angle = (side * Math.PI) / 3;
    context.lineTo(x + Math.cos(angle) * size, y + Math.sin(angle) * size);
  }
  context.closePath();
}

export default function SpatialMorph({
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
  const [activeMode, setActiveMode] = useState<ViewMode>("scatter");
  const [transitioning, setTransitioning] = useState(false);
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
  const mapFrameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previousModeRef = useRef<ViewMode>("scatter");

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
          error instanceof Error ? error.message : "Unknown spatial map loading error.",
        );
      });

    return () => controller.abort();
  }, []);

  const projectedMap = useMemo((): ProjectedMap | null => {
    if (!boundaries?.features.length) return null;

    const coordinates = boundaries.features.flatMap((feature) =>
      getPolygons(feature.geometry).flatMap((polygon) => polygon.flat()),
    );
    if (!coordinates.length) return null;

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

    const wilayas: ProjectedWilaya[] = boundaries.features.map((feature) => {
      const polygons = getPolygons(feature.geometry).map((polygon) =>
        polygon.map((ring) => ring.map(project)),
      );
      const path = new Path2D();
      polygons.forEach((polygon) =>
        polygon.forEach((ring) => {
          if (!ring.length) return;
          path.moveTo(ring[0][0], ring[0][1]);
          ring.slice(1).forEach(([x, y]) => path.lineTo(x, y));
          path.closePath();
        }),
      );

      const outerCentroids = polygons
        .map((polygon) => getRingCentroid(polygon[0] ?? []))
        .filter((centroid) => centroid.area > 0);
      const totalArea = outerCentroids.reduce((sum, item) => sum + item.area, 0);
      const centroid: Position = totalArea
        ? [
            outerCentroids.reduce((sum, item) => sum + item.center[0] * item.area, 0) / totalArea,
            outerCentroids.reduce((sum, item) => sum + item.center[1] * item.area, 0) / totalArea,
          ]
        : [MAP_WIDTH / 2, MAP_HEIGHT / 2];

      return { code: feature.properties.code, path, centroid };
    });

    return { wilayas, project };
  }, [boundaries]);

  const spatialData = useMemo((): SpatialData | null => {
    if (!projectedMap || !mapping) return null;

    const codeToOfficial = new Map(
      mapping.wilayas.map((wilaya) => [
        normalizeCode(wilaya.catalogueCode) ?? "",
        wilaya.officialCode,
      ]),
    );
    const nameToOfficial = new Map<string, number>(
      mapping.wilayas.flatMap((wilaya) => [
        [normalizeName(wilaya.catalogueName), wilaya.officialCode] as [string, number],
        [normalizeName(wilaya.officialName), wilaya.officialCode] as [string, number],
      ]),
    );
    const points = sites.flatMap((site) => {
      if (
        typeof site.lat !== "number" ||
        !Number.isFinite(site.lat) ||
        typeof site.lon !== "number" ||
        !Number.isFinite(site.lon)
      ) {
        return [];
      }

      const catalogueCode = normalizeCode(site.wilayaCode);
      const officialCode =
        (catalogueCode ? codeToOfficial.get(catalogueCode) : undefined) ??
        nameToOfficial.get(normalizeName(site.wilaya)) ??
        null;
      const [x, y] = projectedMap.project([site.lon, site.lat]);
      return [{ x, y, officialCode }];
    });

    const { bins: clusters, positions: clusterPositions } = makeBins(points, "cluster");
    const { bins: hexagons, positions: hexagonPositions } = makeBins(points, "hexagon");
    const wilayaCentroids = new Map(
      projectedMap.wilayas.map((wilaya) => [wilaya.code, wilaya.centroid]),
    );
    const countsByCode = new Map<number, number>();
    points.forEach((point) => {
      if (point.officialCode !== null) {
        countsByCode.set(point.officialCode, (countsByCode.get(point.officialCode) ?? 0) + 1);
      }
    });
    const maximumWilayaCount = Math.max(1, ...countsByCode.values());

    return {
      points,
      clusters,
      clusterPositions,
      hexagons,
      hexagonPositions,
      wilayaPositions: points.map((point) =>
        point.officialCode === null
          ? [point.x, point.y]
          : (wilayaCentroids.get(point.officialCode) ?? [point.x, point.y]),
      ),
      countsByCode,
      matchedCount: [...countsByCode.values()].reduce((sum, count) => sum + count, 0),
      maximumWilayaCount,
      maximumHexagonCount: Math.max(1, ...hexagons.map((bin) => bin.count)),
    };
  }, [projectedMap, mapping, sites]);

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
    const frame = mapFrameRef.current;
    const canvas = canvasRef.current;
    if (!frame || !canvas || !projectedMap || !spatialData || !frameSize.width || !frameSize.height)
      return;

    const context = canvas.getContext("2d");
    if (!context) {
      setCanvasError("The browser could not create a canvas for the spatial views.");
      return;
    }
    setCanvasError(null);

    const bounds = frame.getBoundingClientRect();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(bounds.width * pixelRatio);
    canvas.height = Math.round(bounds.height * pixelRatio);
    context.setTransform(
      (bounds.width / MAP_WIDTH) * pixelRatio,
      0,
      0,
      (bounds.height / MAP_HEIGHT) * pixelRatio,
      0,
      0,
    );

    const drawBase = () => {
      context.clearRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
      projectedMap.wilayas.forEach((wilaya) => {
        context.fillStyle = "rgba(255,255,255,.025)";
        context.fill(wilaya.path, "evenodd");
      });
    };

    const drawBoundaries = () => {
      context.save();
      context.lineWidth = 0.6;
      context.strokeStyle = "rgba(255,255,255,.3)";
      projectedMap.wilayas.forEach((wilaya) => context.stroke(wilaya.path));
      context.restore();
    };

    const drawPoints = (fromMode: ViewMode, toMode: ViewMode, progress: number, alpha: number) => {
      const positionFor = (point: SpatialPoint, index: number, mode: ViewMode): Position => {
        if (mode === "clusters") return spatialData.clusterPositions[index];
        if (mode === "hexbin") return spatialData.hexagonPositions[index];
        if (mode === "choropleth") return spatialData.wilayaPositions[index];
        return [point.x, point.y];
      };

      context.save();
      context.fillStyle = "#e7aa4d";
      context.globalAlpha = alpha;
      spatialData.points.forEach((point, index) => {
        const from = positionFor(point, index, fromMode);
        const to = positionFor(point, index, toMode);
        const x = from[0] + (to[0] - from[0]) * progress;
        const y = from[1] + (to[1] - from[1]) * progress;
        context.beginPath();
        context.arc(x, y, 1.65, 0, Math.PI * 2);
        context.fill();
      });
      context.restore();
    };

    const drawClusters = (alpha: number) => {
      context.save();
      context.globalAlpha = alpha;
      spatialData.clusters.forEach((cluster) => {
        const radius = Math.min(20, Math.max(3.2, Math.sqrt(cluster.count) * 1.6));
        context.beginPath();
        context.arc(cluster.x, cluster.y, radius, 0, Math.PI * 2);
        context.fillStyle = "rgba(231,170,77,.66)";
        context.fill();
        if (cluster.count >= 10) {
          context.fillStyle = "#173b37";
          context.font = "500 9px 'DM Mono', monospace";
          context.textAlign = "center";
          context.textBaseline = "middle";
          context.fillText(String(cluster.count), cluster.x, cluster.y);
        }
      });
      context.restore();
    };

    const drawHexagons = (alpha: number) => {
      context.save();
      context.globalAlpha = alpha;
      spatialData.hexagons.forEach((hexagon) => {
        const intensity = 0.12 + 0.72 * (hexagon.count / spatialData.maximumHexagonCount);
        context.beginPath();
        drawHexagon(context, hexagon.x, hexagon.y, HEX_SIZE - 0.6);
        context.fillStyle = `rgba(231,170,77,${intensity})`;
        context.fill();
        context.strokeStyle = "rgba(255,255,255,.18)";
        context.lineWidth = 0.45;
        context.stroke();
      });
      context.restore();
    };

    const drawChoropleth = (alpha: number) => {
      context.save();
      context.globalAlpha = alpha;
      projectedMap.wilayas.forEach((wilaya) => {
        const count = spatialData.countsByCode.get(wilaya.code) ?? 0;
        const intensity = count ? 0.1 + 0.78 * (count / spatialData.maximumWilayaCount) : 0.025;
        context.fillStyle = `rgba(231,170,77,${intensity})`;
        context.fill(wilaya.path, "evenodd");
      });
      context.restore();
    };

    const drawFrame = (fromMode: ViewMode, toMode: ViewMode, progress: number) => {
      drawBase();
      if (fromMode === "clusters") drawClusters(1 - progress);
      if (fromMode === "hexbin") drawHexagons(1 - progress);
      if (fromMode === "choropleth") drawChoropleth(1 - progress);
      if (toMode === "clusters" && toMode !== fromMode) drawClusters(progress);
      if (toMode === "hexbin" && toMode !== fromMode) drawHexagons(progress);
      if (toMode === "choropleth" && toMode !== fromMode) drawChoropleth(progress);

      if (fromMode === toMode) {
        if (toMode === "scatter") drawPoints("scatter", "scatter", 1, 1);
        else if (toMode === "clusters") drawClusters(1);
        else if (toMode === "hexbin") drawHexagons(1);
        else drawChoropleth(1);
      } else if (fromMode === "scatter") {
        drawPoints(fromMode, toMode, progress, 1 - progress);
      } else if (toMode === "scatter") {
        drawPoints(fromMode, toMode, progress, progress);
      } else {
        drawPoints(fromMode, toMode, progress, 0.24 * Math.sin(Math.PI * progress));
      }

      drawBoundaries();
    };

    const fromMode = previousModeRef.current;
    const toMode = activeMode;
    if (fromMode === toMode || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      drawFrame(toMode, toMode, 1);
      previousModeRef.current = toMode;
      setTransitioning(false);
      return;
    }

    let frameId = 0;
    let startedAt: number | null = null;
    const duration = 900;
    const animate = (time: number) => {
      if (startedAt === null) startedAt = time;
      const rawProgress = Math.min((time - startedAt) / duration, 1);
      const progress = 1 - (1 - rawProgress) ** 3;
      drawFrame(fromMode, toMode, progress);
      if (rawProgress < 1) {
        frameId = window.requestAnimationFrame(animate);
      } else {
        previousModeRef.current = toMode;
        setTransitioning(false);
      }
    };

    setTransitioning(true);
    frameId = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frameId);
  }, [projectedMap, spatialData, activeMode, frameSize]);

  const selectMode = (mode: ViewMode) => {
    if (transitioning || mode === activeMode || !spatialData) return;
    setTransitioning(true);
    setActiveMode(mode);
  };

  const activeModeDetails = VIEW_MODES.find((mode) => mode.id === activeMode) ?? VIEW_MODES[0];
  const dataIsLoading = !dataReady && !dataError;
  const resourcesAreLoading = !projectedMap || !spatialData;
  const pointCount = spatialData?.points.length ?? 0;
  const unmatchedCount = spatialData ? spatialData.points.length - spatialData.matchedCount : 0;

  return (
    <section
      id="spatial-morph"
      className="spatial-morph px-5 py-20 text-white lg:px-10 lg:py-28"
      aria-labelledby="spatial-morph-title"
    >
      <div className="mx-auto max-w-[1440px]">
        <div className="mb-12 max-w-3xl">
          <p className="eyebrow eyebrow--light">
            <span className="h-px w-8 bg-[#e7aa4d]" /> Spatial views · one coordinate set
          </p>
          <h2 id="spatial-morph-title" className="section-title text-white">
            Same places, <em>new questions</em>
          </h2>
          <p className="mt-5 max-w-2xl text-sm leading-7 text-white/55">
            Change the visual form without changing the source: the geocoded catalogue records move
            from individual locations to spatial summaries.
          </p>
        </div>

        <div className="spatial-morph-layout">
          <div className="spatial-map-card">
            <div className="spatial-map-heading">
              <span>ALGERIA · GEOCODED RECORDS</span>
              <strong>
                {pointCount.toLocaleString("en")} <small>points</small>
              </strong>
            </div>
            <div className="spatial-map-frame" ref={mapFrameRef}>
              <canvas
                ref={canvasRef}
                role="img"
                aria-label={`${activeModeDetails.name} map of geocoded Algerian heritage records.`}
                aria-describedby="spatial-map-caption"
              />
              {resourcesAreLoading && (
                <div
                  className="spatial-map-status"
                  role={assetError || dataError ? "alert" : "status"}
                >
                  {assetError ??
                    dataError ??
                    (dataIsLoading ? "Loading catalogue records…" : "Loading spatial data…")}
                </div>
              )}
              {canvasError && (
                <p className="spatial-map-status spatial-map-error" role="alert">
                  {canvasError}
                </p>
              )}
            </div>
            <div className="spatial-map-footer">
              <span className="spatial-legend-mark" aria-hidden="true" />
              <p id="spatial-map-caption">
                {activeMode === "choropleth"
                  ? `${spatialData?.matchedCount.toLocaleString("en") ?? 0} of ${pointCount.toLocaleString("en")} points joined to a wilaya`
                  : "Each marker derives from a catalogue coordinate"}
              </p>
              {activeMode === "choropleth" && (
                <span className="spatial-legend-scale">
                  LOW <i /> HIGH
                </span>
              )}
            </div>
          </div>

          <aside className="spatial-view-panel">
            <div className="spatial-current-view">
              <span>
                VIEW{" "}
                {String(VIEW_MODES.findIndex((mode) => mode.id === activeMode) + 1).padStart(
                  2,
                  "0",
                )}{" "}
                / 04
              </span>
              <h3>{activeModeDetails.question}</h3>
              <p>{activeModeDetails.method}</p>
            </div>

            <div
              className="spatial-mode-list"
              role="group"
              aria-label="Choose a spatial visualization"
            >
              {VIEW_MODES.map((mode, index) => (
                <button
                  key={mode.id}
                  type="button"
                  className={`spatial-mode-button ${activeMode === mode.id ? "is-active" : ""}`}
                  aria-pressed={activeMode === mode.id}
                  aria-disabled={transitioning || !spatialData}
                  onClick={() => selectMode(mode.id)}
                >
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <strong>{mode.name}</strong>
                  <i aria-hidden="true">{activeMode === mode.id ? "●" : "↗"}</i>
                </button>
              ))}
            </div>

            <div className="spatial-count-note" aria-live="polite">
              {activeMode === "choropleth" ? (
                <>
                  <strong>{spatialData?.matchedCount.toLocaleString("en") ?? "—"}</strong>
                  <span>coordinates assigned to a wilaya</span>
                </>
              ) : (
                <>
                  <strong>{pointCount.toLocaleString("en")}</strong>
                  <span>geocoded records in this view</span>
                </>
              )}
            </div>

            <p className="spatial-caveat">
              {activeMode === "choropleth"
                ? `${unmatchedCount.toLocaleString("en")} geocoded records could not be assigned to a wilaya; they are excluded from polygon counts.`
                : `${unmatchedCount.toLocaleString("en")} geocoded records lack a wilaya match but remain visible in this view.`}
            </p>
            {transitioning && (
              <p className="spatial-transition-status" role="status">
                Morphing the same records…
              </p>
            )}
            <a className="spatial-dashboard-link" href="#home">
              Continue to the dashboard <span aria-hidden="true">↗</span>
            </a>
          </aside>
        </div>
      </div>
    </section>
  );
}
