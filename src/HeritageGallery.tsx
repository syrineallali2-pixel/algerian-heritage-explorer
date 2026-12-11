import { useEffect, useLayoutEffect, useRef, useState } from "react";

type Slide = {
  id: string;
  pic: string;
  title: string;
  description: string;
  image: string;
  source: string;
};

type GalleryData = { slides: Slide[] };
const LINE_ASSETS = ["/gallery/line-305.svg", "/gallery/line-306.svg", "/gallery/line-305-stroke.svg"];
function clamp(value: number, min = 0, max = 1) { return Math.min(max, Math.max(min, value)); }
function warmImage(src: string | undefined, cache: Set<string>) {
  if (!src || cache.has(src)) return;
  cache.add(src);
  const image = new Image();
  image.decoding = "async";
  image.src = src;
  void image.decode().catch(() => undefined);
}

function HeritageGallery() {
  const [slides, setSlides] = useState<Slide[]>([]);
  const [reducedMotion, setReducedMotion] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const capsuleRefs = useRef<Array<HTMLDivElement | null>>([]);
  const photoRefs = useRef<Array<HTMLDivElement | null>>([]);
  const titleRefs = useRef<Array<HTMLParagraphElement | null>>([]);
  const descriptionRef = useRef<HTMLParagraphElement>(null);
  const metricsRef = useRef({ center: 430, pitch: 803 });
  const warmedImagesRef = useRef(new Set<string>());

  useEffect(() => {
    const controller = new AbortController();
    fetch("/data/heritage-images.json", { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error("Heritage images request failed."); return response.json() as Promise<GalleryData>; })
      .then((data) => setSlides(data.slides ?? []))
      .catch((error: unknown) => { if (error instanceof DOMException && error.name === "AbortError") return; });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    slides.slice(0, 2).forEach((slide) => warmImage(slide.image, warmedImagesRef.current));
  }, [slides]);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const first = capsuleRefs.current[0];
    if (!section || !first) return;

    const lastIndex = Math.max(slides.length - 1, 0);
    const measure = () => {
      const firstCapsule = capsuleRefs.current[0];
      const secondCapsule = capsuleRefs.current[1];
      if (!firstCapsule) return;
      const center = firstCapsule.offsetTop + firstCapsule.offsetHeight / 2;
      const pitch = secondCapsule
        ? secondCapsule.offsetTop - firstCapsule.offsetTop
        : firstCapsule.offsetHeight;
      metricsRef.current = { center, pitch };
      section.style.height = reducedMotion
        ? ""
        : `${window.innerHeight + lastIndex * pitch}px`;
    };

    measure();
    window.addEventListener("resize", measure, { passive: true });
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(measure);
    if (columnRef.current) observer?.observe(columnRef.current);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [slides.length, reducedMotion]);

  useEffect(() => {
    if (reducedMotion || slides.length === 0) return;
    const section = sectionRef.current;
    if (!section) return;
    const lastIndex = Math.max(slides.length - 1, 0);
    let frame = 0;
    let lastActive = -1;

    const updateFrame = () => {
      frame = 0;
      const total = Math.max(section.offsetHeight - window.innerHeight, 0);
      const scrolled = clamp(-section.getBoundingClientRect().top, 0, total);
      const floatIndex = total > 0 ? (scrolled / total) * lastIndex : 0;
      const activeIndex = Math.round(clamp(floatIndex, 0, lastIndex));
      warmImage(slides[activeIndex + 1]?.image, warmedImagesRef.current);
      warmImage(slides[activeIndex + 2]?.image, warmedImagesRef.current);

      const { center, pitch } = metricsRef.current;
      if (columnRef.current) {
        columnRef.current.style.transform = `translate3d(-50%, ${-(center + floatIndex * pitch)}px, 0)`;
      }

      // Only the current slide and its neighbors change scale/opacity. All other
      // slides remain at their initial scale/opacity and need no per-frame writes.
      for (let index = Math.max(0, activeIndex - 1); index <= Math.min(lastIndex, activeIndex + 1); index += 1) {
        const distance = Math.abs(floatIndex - index);
        const photo = photoRefs.current[index];
        if (photo) photo.style.transform = `scale(${1 + 0.2 * clamp(distance, 0, 1)})`;
        const title = titleRefs.current[index];
        if (title) {
          const opacity = distance < 0.08 ? 1 : distance > 0.55 ? 0 : clamp(1 - (distance - 0.08) / 0.47);
          title.style.opacity = String(opacity);
        }
      }
      if (activeIndex !== lastActive && descriptionRef.current) {
        const slide = slides[activeIndex];
        descriptionRef.current.textContent = `${slide?.title ?? ""}. ${slide?.description ?? ""}`;
        lastActive = activeIndex;
      }
    };
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(updateFrame); };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [reducedMotion, slides]);

  if (slides.length === 0) return null;
  const lastIndex = Math.max(slides.length - 1, 0);
  const initialCenter = metricsRef.current.center;

  return (
    <section id="gallery" ref={sectionRef} className={`heritage-gallery${reducedMotion ? " heritage-gallery--static" : ""}`} style={reducedMotion ? undefined : { height: "100vh" }}>
      <div className="heritage-gallery-stage" data-node-id="1:71">
        <div ref={columnRef} className="heritage-gallery-column" data-node-id="1:72" style={reducedMotion ? undefined : { transform: `translate3d(-50%, ${-initialCenter}px, 0)` }}>
          {slides.map((slide, index) => (
            <article key={slide.id} className="heritage-gallery-slide" data-node-id="1:73">
              <div className="heritage-gallery-label"><p>{slide.pic}</p><div className="heritage-gallery-rule"><img alt="" src={LINE_ASSETS[index % LINE_ASSETS.length]} /></div></div>
              <div ref={(node) => { capsuleRefs.current[index] = node; }} className="heritage-gallery-capsule">
                <div ref={(node) => { photoRefs.current[index] = node; }} className="heritage-gallery-photo" style={{ transform: "scale(1.2)" }}>
                  <img src={slide.image} alt={slide.title} loading={index === 0 ? "eager" : "lazy"} decoding="async" fetchPriority={index === 0 ? "high" : "auto"} />
                </div>
              </div>
            </article>
          ))}
        </div>
        <div className="heritage-gallery-titles" aria-live="polite">
          {slides.map((slide, index) => <p ref={(node) => { titleRefs.current[index] = node; }} key={slide.id} className="heritage-gallery-title" style={{ opacity: index === 0 ? 1 : 0 }}>{slide.title}</p>)}
        </div>
        <p ref={descriptionRef} className="sr-only">{slides[0]?.title}. {slides[0]?.description}</p>
      </div>
    </section>
  );
}

export default HeritageGallery;
