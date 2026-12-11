import { useEffect, useMemo, useRef, useState } from "react";

type Site = { period: string };
type Period = {
  id: string;
  range: string;
  title: string;
  copy: string;
  color: string;
  image: string;
};

function formatCount(value: number) {
  return new Intl.NumberFormat("en").format(value);
}

function PeriodPortal({
  sites,
  periods,
  dataReady,
  dataError,
}: {
  sites: Site[];
  periods: Period[];
  dataReady: boolean;
  dataError: string | null;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLElement | null>>([]);

  const counts = useMemo(
    () => periods.map((period) => sites.filter((site) => site.period === period.id).length),
    [periods, sites],
  );
  const namedTotal = counts.reduce((sum, count) => sum + count, 0);
  const unspecifiedCount = sites.filter((site) => site.period === "Unspecified").length;
  const outsideNamedPeriods = Math.max(0, sites.length - namedTotal);
  const otherUnspecifiedCount = Math.max(0, outsideNamedPeriods - unspecifiedCount);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || !("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const mostVisible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        const index = Number((mostVisible?.target as HTMLElement | undefined)?.dataset.periodIndex);
        if (Number.isInteger(index)) setActiveIndex(index);
      },
      { root: track, threshold: [0.45, 0.65, 0.85] },
    );

    slideRefs.current.forEach((slide) => slide && observer.observe(slide));
    return () => observer.disconnect();
  }, [periods.length]);

  const goToIndex = (index: number) => {
    const track = trackRef.current;
    const slide = slideRefs.current[index];
    if (!track || !slide) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({
      left: index * track.clientWidth,
      behavior: reducedMotion ? "auto" : "smooth",
    });
    setActiveIndex(index);
  };

  const statusMessage = dataError ?? (!dataReady ? "Loading catalogue period counts…" : null);

  return (
    <section
      id="period-portal"
      className="period-portal-section px-5 py-20 lg:px-10 lg:py-28"
      aria-labelledby="period-portal-title"
    >
      <div className="mx-auto max-w-[1440px]">
        <div className="period-portal-heading">
          <div className="max-w-3xl">
            <p className="eyebrow">
              <span className="h-px w-8 bg-[#b86248]" /> Four named periods · catalogue records
            </p>
            <h2 id="period-portal-title" className="section-title">
              Time leaves <em>layers</em>
            </h2>
            <p className="mt-5 max-w-2xl text-sm leading-7 text-[#193c38]/62">
              Move across the four periods named in the catalogue. Counts show records tagged to
              each period—not the full history of every site.
            </p>
          </div>
          <div className="period-portal-controls" role="group" aria-label="Period navigation">
            <span className="period-portal-position" aria-live="polite">
              {String(activeIndex + 1).padStart(2, "0")}{" "}
              <span>/ {String(periods.length).padStart(2, "0")}</span>
            </span>
            <button
              type="button"
              aria-label="Previous period"
              onClick={() => goToIndex(Math.max(0, activeIndex - 1))}
              disabled={activeIndex === 0}
            >
              <span aria-hidden="true">←</span> Previous
            </button>
            <button
              type="button"
              aria-label="Next period"
              onClick={() => goToIndex(Math.min(periods.length - 1, activeIndex + 1))}
              disabled={activeIndex >= periods.length - 1}
            >
              Next <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>

        <div
          ref={trackRef}
          className="period-portal-track"
          role="region"
          aria-label="Scroll through four catalogue periods"
          tabIndex={0}
        >
          {periods.map((period, index) => {
            const count = counts[index] ?? 0;
            const share = namedTotal > 0 ? (count / namedTotal) * 100 : 0;
            return (
              <article
                key={period.id}
                ref={(element) => {
                  slideRefs.current[index] = element;
                }}
                data-period-index={index}
                data-period={period.id.toLowerCase()}
                className={`period-portal-card ${activeIndex === index ? "is-active" : ""}`}
                aria-label={`${period.id}: ${period.range}`}
                style={{ backgroundImage: `url("${period.image}")` }}
              >
                <div className="period-portal-story">
                  <p className="period-portal-eyebrow" style={{ color: period.color }}>
                    CHAPTER {String(index + 1).padStart(2, "0")} /{" "}
                    {String(periods.length).padStart(2, "0")}
                  </p>
                  <p className="period-portal-range">{period.range}</p>
                  <h3>{period.title}</h3>
                  <p className="period-portal-copy">{period.copy}</p>
                  <div className="period-portal-count">
                    <span>CATALOGUED RECORDS</span>
                    <strong>{dataReady ? formatCount(count) : "—"}</strong>
                  </div>
                </div>

                <div
                  className="period-portal-visual"
                  role="img"
                  style={{
                    background: `radial-gradient(ellipse at 68% 32%, ${period.color}35, transparent 53%), linear-gradient(145deg, rgba(23,59,55,.72), rgba(16,47,44,.82)), url("${period.image}") center / cover no-repeat`,
                  }}
                  aria-label={`${share.toFixed(1)} percent of records with a named period`}
                >
                  <div className="period-portal-visual-kicker">SHARE OF NAMED-PERIOD RECORDS</div>
                  <div className="period-portal-glyph" style={{ color: period.color }}>
                    {String(index + 1).padStart(2, "0")}
                  </div>
                  <div className="period-portal-measure">
                    <div className="period-portal-bar" aria-hidden="true">
                      <span
                        style={{
                          width: `${share}%`,
                          backgroundColor: period.color,
                        }}
                      />
                    </div>
                    <div className="period-portal-share-row">
                      <strong>{dataReady ? `${share.toFixed(1)}%` : "—"}</strong>
                      <span>of records with a named period</span>
                    </div>
                    <p>
                      {dataReady
                        ? `${formatCount(count)} of ${formatCount(namedTotal)} named-period records`
                        : "Catalogue counts will appear when data is ready"}
                    </p>
                  </div>
                  <div className="period-portal-side-label">{period.id.toUpperCase()}</div>
                </div>
              </article>
            );
          })}
        </div>

        <div className="period-portal-footer">
          <div className="period-portal-pagination" role="group" aria-label="Choose a period">
            {periods.map((period, index) => (
              <button
                key={period.id}
                type="button"
                aria-label={`Go to ${period.id}`}
                aria-current={activeIndex === index ? "step" : undefined}
                onClick={() => goToIndex(index)}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                <i style={{ backgroundColor: activeIndex === index ? period.color : undefined }} />
              </button>
            ))}
          </div>
          <p className="period-portal-data-note" role={dataError ? "alert" : "status"}>
            {statusMessage ??
              `${formatCount(namedTotal)} records carry one of these four named periods; ${formatCount(unspecifiedCount)} are marked “Unspecified”${otherUnspecifiedCount ? `, with ${formatCount(otherUnspecifiedCount)} carrying other period labels` : ""}.`}
          </p>
        </div>
      </div>
    </section>
  );
}

export default PeriodPortal;


