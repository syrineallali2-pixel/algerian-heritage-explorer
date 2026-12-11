import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";

export type TransitionSlide = {
  id: string;
  title: string;
  image: string;
};

type PhotoTransitionGalleryProps = {
  id: string;
  heading: string;
  itemLabel: string;
  slides: TransitionSlide[];
  orientation?: "landscape" | "portrait";
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function warmImage(source: string | undefined, cache: Set<string>) {
  if (!source || cache.has(source)) return;
  cache.add(source);
  const image = new Image();
  image.decoding = "async";
  image.src = source;
  void image.decode().catch(() => undefined);
}

function PhotoTransitionGallery({
  id,
  heading,
  itemLabel,
  slides,
  orientation = "landscape",
}: PhotoTransitionGalleryProps) {
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLElement | null>>([]);
  const titleRefs = useRef<Array<HTMLHeadingElement | null>>([]);
  const descriptionRef = useRef<HTMLParagraphElement>(null);
  const metricsRef = useRef({ firstCenter: 0, pitch: 0, scrollRange: 0 });
  const warmedImagesRef = useRef(new Set<string>());

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const warmFirstSlides = () => {
      slides.slice(0, 2).forEach((slide) => warmImage(slide.image, warmedImagesRef.current));
    };
    if (typeof IntersectionObserver === "undefined") {
      warmFirstSlides();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        warmFirstSlides();
        observer.disconnect();
      },
      { rootMargin: "700px 0px" },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, [slides]);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const track = trackRef.current;
    const firstSlide = slideRefs.current[0];
    if (!section || !stage || !track || !firstSlide || slides.length === 0) return;

    const lastIndex = slides.length - 1;
    const measure = () => {
      const first = slideRefs.current[0];
      const second = slideRefs.current[1];
      if (!first) return;

      const firstCenter = first.offsetLeft + first.offsetWidth / 2;
      const pitch = second ? second.offsetLeft - first.offsetLeft : first.offsetWidth;
      const scrollRange = pitch * lastIndex;
      metricsRef.current = { firstCenter, pitch, scrollRange };

      section.style.height = reducedMotion ? "auto" : `${stage.offsetHeight + scrollRange}px`;
      if (!reducedMotion) {
        track.style.transform = `translate3d(${stage.clientWidth / 2 - firstCenter}px, -50%, 0)`;
      }
    };

    measure();
    window.addEventListener("resize", measure, { passive: true });
    return () => window.removeEventListener("resize", measure);
  }, [reducedMotion, slides.length]);

  useEffect(() => {
    if (reducedMotion || slides.length === 0) return;
    const section = sectionRef.current;
    const stage = stageRef.current;
    const track = trackRef.current;
    if (!section || !stage || !track) return;

    let frame = 0;
    let sectionIsVisible = typeof IntersectionObserver === "undefined";
    let lastActive = -1;
    const lastIndex = slides.length - 1;

    const updateFrame = () => {
      frame = 0;
      const { firstCenter, pitch, scrollRange } = metricsRef.current;
      const scrollProgress = clamp(-section.getBoundingClientRect().top, 0, scrollRange);
      const floatIndex = scrollRange > 0 ? (scrollProgress / scrollRange) * lastIndex : 0;
      const activeIndex = Math.round(floatIndex);
      const translateX = stage.clientWidth / 2 - (firstCenter + floatIndex * pitch);
      track.style.transform = `translate3d(${translateX}px, -50%, 0)`;

      warmImage(slides[activeIndex]?.image, warmedImagesRef.current);
      warmImage(slides[activeIndex + 1]?.image, warmedImagesRef.current);
      warmImage(slides[activeIndex + 2]?.image, warmedImagesRef.current);

      const firstToUpdate = Math.max(0, Math.min(activeIndex, lastActive) - 1);
      const lastToUpdate = Math.min(lastIndex, Math.max(activeIndex, lastActive) + 1);
      for (let index = firstToUpdate; index <= lastToUpdate; index += 1) {
        const title = titleRefs.current[index];
        if (!title) continue;
        const distance = Math.abs(floatIndex - index);
        title.style.opacity = String(Math.max(0.34, 0.78 - distance * 0.48));
      }

      if (activeIndex !== lastActive && descriptionRef.current) {
        descriptionRef.current.textContent = slides[activeIndex].title;
        lastActive = activeIndex;
      }
    };

    const scheduleFrame = () => {
      if (sectionIsVisible && !frame) frame = window.requestAnimationFrame(updateFrame);
    };
    const visibilityObserver = typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver((entries) => {
          sectionIsVisible = entries.some((entry) => entry.isIntersecting);
          if (sectionIsVisible) scheduleFrame();
        });
    visibilityObserver?.observe(section);
    scheduleFrame();
    window.addEventListener("scroll", scheduleFrame, { passive: true });
    window.addEventListener("resize", scheduleFrame, { passive: true });
    return () => {
      window.removeEventListener("scroll", scheduleFrame);
      window.removeEventListener("resize", scheduleFrame);
      visibilityObserver?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [reducedMotion, slides]);

  if (slides.length === 0) return null;

  return (
    <section
      id={id}
      ref={sectionRef}
      className={`photo-gallery${orientation === "portrait" ? " photo-gallery--portrait" : ""}${reducedMotion ? " photo-gallery--static" : ""}`}
      style={reducedMotion ? undefined : { height: "100vh" }}
      aria-labelledby={`${id}-heading`}
    >
      <h2 id={`${id}-heading`} className="sr-only">
        {heading}
      </h2>
      <div ref={stageRef} className="photo-gallery-stage">
        <div
          ref={trackRef}
          className="photo-gallery-track"
          role="list"
          aria-label={itemLabel}
          tabIndex={reducedMotion ? 0 : undefined}
        >
          {slides.map((slide, index) => (
            <div className="photo-gallery-item" key={slide.id}>
              <article
                className="photo-gallery-slide"
                ref={(node) => {
                  slideRefs.current[index] = node;
                }}
                role="listitem"
              >
                <div className="photo-gallery-photo">
                  <img
                    src={slide.image}
                    alt={slide.title}
                    loading="lazy"
                    decoding="async"
                    fetchPriority={index === 0 ? "high" : "auto"}
                  />
                </div>
                <h3
                  className="photo-gallery-title"
                  ref={(node) => {
                    titleRefs.current[index] = node;
                  }}
                >
                  {slide.title}
                </h3>
              </article>
              {index < slides.length - 1 && (
                <div className="photo-gallery-divider" aria-hidden="true">
                  <span>PIC {index + 1}</span>
                  <i />
                </div>
              )}
            </div>
          ))}
        </div>
        <p ref={descriptionRef} className="sr-only" aria-live="polite">
          {slides[0].title}
        </p>
      </div>
    </section>
  );
}

export default memo(PhotoTransitionGallery);





