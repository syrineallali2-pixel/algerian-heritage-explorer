import { useEffect, useMemo, useRef, useState } from "react";

type SiteCoordinate = {
  lat: number | null;
  lon: number | null;
};

type IntroSummary = {
  records: number;
  geocoded: number;
  wilayas: number;
  categories: Record<string, number>;
};

type Position = [number, number];
type BoundaryGeometry =
  | { type: "Polygon"; coordinates: Position[][] }
  | { type: "MultiPolygon"; coordinates: Position[][][] };

type BoundaryCollection = {
  type: "FeatureCollection";
  features: Array<{
    geometry: BoundaryGeometry;
    properties: { code: number };
  }>;
};

type MapPath = {
  code: number;
  d: string;
};

type Props = {
  sites: SiteCoordinate[];
  summary: IntroSummary | null;
  dataError: string | null;
};

const MAP_WIDTH = 560;
const MAP_HEIGHT = 650;
const MAP_PADDING = 28;

const formatNumber = (value: number) => new Intl.NumberFormat("en").format(value);

function getRings(geometry: BoundaryGeometry): Position[][] {
  return geometry.type === "Polygon" ? geometry.coordinates : geometry.coordinates.flat();
}

function useCountUp(target: number) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }

    let frame = 0;
    let startedAt: number | null = null;
    const duration = 1500;

    const animate = (time: number) => {
      if (startedAt === null) startedAt = time;
      const progress = Math.min((time - startedAt) / duration, 1);
      setValue(Math.round(target * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = window.requestAnimationFrame(animate);
    };

    frame = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frame);
  }, [target]);

  return value;
}

function IntroCounter({ value, label }: { value: number; label: string }) {
  const count = useCountUp(value);

  return (
    <div className="intro-counter">
      <strong aria-hidden="true">{formatNumber(count)}</strong>
      <span aria-hidden="true">{label}</span>
      <span className="sr-only">{formatNumber(value)} {label}</span>
    </div>
  );
}

export default function CinematicIntro({ sites, summary, dataError }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [boundaries, setBoundaries] = useState<BoundaryCollection | null>(null);
  const [boundaryError, setBoundaryError] = useState<string | null>(null);
  const [canvasError, setCanvasError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch("/data/wilaya-boundaries.geojson", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Boundary request failed (${response.status}).`);
        return response.json() as Promise<BoundaryCollection>;
      })
      .then(setBoundaries)
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setBoundaryError(error instanceof Error ? error.message : "Unknown boundary loading error.");
      });

    return () => controller.abort();
  }, []);

  const locatedSites = useMemo(
    () =>
      sites.filter(
        (site): site is { lat: number; lon: number } =>
          typeof site.lat === "number" &&
          Number.isFinite(site.lat) &&
          typeof site.lon === "number" &&
          Number.isFinite(site.lon),
      ),
    [sites],
  );

  const map = useMemo(() => {
    if (!boundaries?.features.length) return null;

    const allCoordinates = boundaries.features.flatMap((feature) => getRings(feature.geometry).flat());
    const referenceLatitude = allCoordinates.reduce((sum, point) => sum + point[1], 0) / allCoordinates.length;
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
    const paths: MapPath[] = boundaries.features.map((feature) => ({
      code: feature.properties.code,
      d: getRings(feature.geometry)
        .map((ring) => {
          if (!ring.length) return "";
          const [first, ...rest] = ring;
          const start = project(first);
          return `M${start[0].toFixed(2)},${start[1].toFixed(2)}${rest
            .map((point) => {
              const [x, y] = project(point);
              return `L${x.toFixed(2)},${y.toFixed(2)}`;
            })
            .join("")}Z`;
        })
        .join(""),
    }));

    return { paths, project };
  }, [boundaries]);

  const projectedSites = useMemo(
    () => (map ? locatedSites.map((site) => map.project([site.lon, site.lat])) : []),
    [locatedSites, map],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !map || !projectedSites.length) return;

    const context = canvas.getContext("2d");
    if (!context) {
      setCanvasError("The browser could not create a canvas for the plotted coordinates.");
      return;
    }

    setCanvasError(null);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = MAP_WIDTH * pixelRatio;
    canvas.height = MAP_HEIGHT * pixelRatio;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

    const sprite = document.createElement("canvas");
    sprite.width = 24;
    sprite.height = 24;
    const spriteContext = sprite.getContext("2d");
    if (!spriteContext) {
      setCanvasError("The browser could not create the site marker texture.");
      return;
    }
    const glow = spriteContext.createRadialGradient(12, 12, 0, 12, 12, 12);
    glow.addColorStop(0, "rgba(255,244,204,1)");
    glow.addColorStop(0.24, "rgba(231,170,77,.95)");
    glow.addColorStop(0.62, "rgba(231,170,77,.38)");
    glow.addColorStop(1, "rgba(231,170,77,0)");
    spriteContext.fillStyle = glow;
    spriteContext.fillRect(0, 0, 24, 24);

    const draw = (progress: number) => {
      context.clearRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
      const eased = 1 - (1 - progress) ** 3;

      projectedSites.forEach(([targetX, targetY], index) => {
        const angle = index * 2.399963229728653;
        const radius = 150 + (index % 17) * 13;
        const startX = MAP_WIDTH / 2 + Math.cos(angle) * radius;
        const startY = MAP_HEIGHT / 2 + Math.sin(angle) * radius;
        const x = startX + (targetX - startX) * eased;
        const y = startY + (targetY - startY) * eased;
        context.globalAlpha = 0.5 + eased * 0.5;
        context.drawImage(sprite, x - 6, y - 6, 12, 12);
      });

      context.globalAlpha = 1;
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      draw(1);
      return;
    }

    let frame = 0;
    let startedAt: number | null = null;
    const animate = (time: number) => {
      if (startedAt === null) startedAt = time;
      const progress = Math.min((time - startedAt) / 2100, 1);
      draw(progress);
      if (progress < 1) frame = window.requestAnimationFrame(animate);
    };

    frame = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frame);
  }, [map, projectedSites]);

  const categoryCount = summary ? Object.keys(summary.categories).length : 0;

  return (
    <section id="story-intro" className="cinematic-intro relative isolate overflow-hidden text-white">
      <div className="cinematic-inner mx-auto grid min-h-[100svh] max-w-[1440px] items-center gap-8 px-5 pb-10 pt-28 lg:grid-cols-[.9fr_1.1fr] lg:gap-10 lg:px-10 lg:pb-16 lg:pt-24">
        <div className="cinematic-copy relative z-10">
          <p className="cinematic-kicker eyebrow eyebrow--light">
            <span className="h-px w-9 bg-[#e7aa4d]" />
            An atlas of recorded heritage
          </p>
          <h1 className="cinematic-title mt-6 font-serif text-[clamp(3.2rem,7vw,6.8rem)] leading-[.88] tracking-[-.055em]">
            A country<br />
            <em className="font-light text-[#e7aa4d]">in many layers.</em>
          </h1>
          <p className="cinematic-subtitle mt-6 max-w-lg text-sm leading-6 text-white/60 md:text-base md:leading-7">
            Before the charts, begin with the places the catalogue can locate. Each light is a recorded coordinate, gathered across Algeria.
          </p>

          {summary ? (
            <div className="intro-counters mt-8 grid max-w-xl grid-cols-3 divide-x divide-white/15 border-y border-white/15 py-4">
              <IntroCounter value={summary.records} label="catalogue records" />
              <IntroCounter value={summary.wilayas} label="wilayas" />
              <IntroCounter value={categoryCount} label="categories" />
            </div>
          ) : dataError ? (
            <p className="mt-8 max-w-lg text-sm text-[#f2a28b]" role="alert">
              The heritage catalogue could not be loaded: {dataError}
            </p>
          ) : (
            <p className="mt-8 text-sm text-white/55" role="status">Loading the heritage catalogue…</p>
          )}

          <a className="intro-begin mt-8 inline-flex items-center gap-4 rounded-full bg-[#e7aa4d] px-6 py-3.5 text-sm font-semibold text-[#173b37] transition hover:bg-[#f2c176] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f2c176]" href="#regional-journey">
            Begin the journey
            <span aria-hidden="true" className="text-lg">↓</span>
          </a>
          <p className="intro-scroll-cue mt-5 flex items-center gap-3 text-[9px] uppercase tracking-[.22em] text-white/40">
            <span className="intro-scroll-line" aria-hidden="true" />
            Or scroll to continue
          </p>
        </div>

        <figure className="cinematic-figure relative mx-auto w-full max-w-[560px]">
          <div
            className="cinematic-map relative mx-auto"
            role="img"
            aria-label={`Algeria’s 69 wilaya boundaries with ${formatNumber(locatedSites.length)} geocoded heritage records.`}
          >
            {map ? (
              <>
                <svg className="cinematic-map-svg absolute inset-0 h-full w-full" viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} aria-hidden="true">
                  <defs>
                    <linearGradient id="intro-land-fill" x1="0" y1="0" x2="1" y2="1">
                      <stop stopColor="#285b51" />
                      <stop offset="1" stopColor="#102f2c" />
                    </linearGradient>
                  </defs>
                  {map.paths.map((path, index) => (
                    <path
                      key={path.code}
                      className="intro-boundary-path"
                      d={path.d}
                      pathLength="1"
                      style={{ animationDelay: `${Math.min(index * 5, 340)}ms` }}
                    />
                  ))}
                </svg>
                <canvas className="cinematic-particles absolute inset-0 h-full w-full" ref={canvasRef} aria-hidden="true" />
              </>
            ) : boundaryError ? (
              <div className="cinematic-map-error" role="alert">
                Boundary data could not be loaded: {boundaryError}
              </div>
            ) : (
              <div className="cinematic-map-loading" role="status">Drawing the wilaya outline…</div>
            )}
            {canvasError && <p className="cinematic-map-error" role="alert">{canvasError}</p>}
            <span className="cinematic-coordinate-label cinematic-coordinate-label--top">35° N · 3° E</span>
            <span className="cinematic-coordinate-label cinematic-coordinate-label--bottom">ALGERIA / RECORDED LOCATIONS</span>
          </div>
          <figcaption className="cinematic-caption mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 text-[9px] uppercase tracking-[.16em] text-white/45">
            <span><strong className="font-mono text-[#e7aa4d]">{formatNumber(locatedSites.length)}</strong> geocoded records</span>
            <span>Some coordinates fall outside the boundary layer</span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
