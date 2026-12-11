import ClothingGallery from "./ClothingGallery";

export default function ClothingPage() {
  return (
    <>
      <section
        id="clothing"
        className="clothing-hero relative flex min-h-[calc(100svh-72px)] items-center overflow-hidden bg-[#143934] pt-[72px] text-white"
        style={{
          backgroundImage:
            "linear-gradient(90deg, rgba(7, 32, 28, .28) 0%, rgba(7, 32, 28, .08) 48%, rgba(7, 32, 28, 0) 100%), url('/gallery/cloths_pics/optimized/algerian-culture-background.webp')",
          backgroundSize: "cover",
          backgroundPosition: "center 38%",
        }}
      >
        <div className="relative z-10 mx-auto grid w-full max-w-[1440px] gap-12 px-5 py-24 lg:grid-cols-[1.08fr_.92fr] lg:px-10 lg:py-28">
          <div className="max-w-3xl">
            <div className="mb-7 flex items-center gap-3 text-[11px] uppercase tracking-[.32em] text-[#f1b75b] [text-shadow:0_1px_12px_rgba(0,0,0,.65)]">
              <span className="h-px w-12 bg-[#f1b75b]" /> Algerian dress · craft &amp; identity
            </div>
            <h2 className="font-serif text-[clamp(3.7rem,8vw,7.6rem)] leading-[.84] tracking-[-.06em] [text-shadow:0_2px_24px_rgba(0,0,0,.62)]">
              Algeria,
              <br />
              <em className="font-light text-[#a85f3d]">woven in stories.</em>
            </h2>
            <p className="mt-8 max-w-xl text-base leading-7 text-white [text-shadow:0_1px_12px_rgba(0,0,0,.72)] md:text-lg">
              Explore garments shaped by regional craft, embroidery and everyday life. Each piece
              offers a glimpse of the creativity and traditions carried across generations.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-5">
              <a
                href="#clothing-gallery"
                className="group flex items-center gap-4 rounded-full bg-[#e7aa4d] px-6 py-3.5 text-sm font-semibold text-[#173b37] transition hover:bg-[#f2c176]"
              >
                Explore clothing
                <span className="transition group-hover:translate-x-1" aria-hidden="true">
                  →
                </span>
              </a>
              <span className="text-xs text-white [text-shadow:0_1px_10px_rgba(0,0,0,.72)]">
                Dress, craft and cultural memory
              </span>
            </div>
          </div>
          <div className="hidden items-end justify-end lg:flex">
            <div className="rounded-2xl border border-[#193c38]/20 bg-white/75 px-6 py-5 text-right shadow-xl backdrop-blur-sm">
              <p className="text-[9px] uppercase tracking-[.28em] text-[#8b5219]">Cloth &amp; culture</p>
              <p className="mt-2 font-serif text-2xl text-[#193c38]">Tradition, made visible</p>
            </div>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 h-1 w-full bg-gradient-to-r from-[#e7aa4d] via-[#eb7459] to-[#4eb7a5]" />
      </section>
      <ClothingGallery />
    </>
  );
}





