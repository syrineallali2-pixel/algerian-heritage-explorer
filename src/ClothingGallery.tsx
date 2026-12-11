import PhotoTransitionGallery, { type TransitionSlide } from "./PhotoTransitionGallery";

const CLOTHING_SLIDES: TransitionSlide[] = [
  { id: "jabador", title: "Jabador algérien", image: "/gallery/cloths_pics/optimized/jabador.webp" },
  { id: "gandoura-masculine", title: "Gandoura masculine", image: "/gallery/cloths_pics/optimized/gandoura-masculine.webp" },
  { id: "burnous", title: "Burnous", image: "/gallery/cloths_pics/optimized/burnous.webp" },
  { id: "caftan", title: "Caftan", image: "/gallery/cloths_pics/optimized/caftan.webp" },
  { id: "gandoura-annabiya", title: "Gandoura annabiya", image: "/gallery/cloths_pics/optimized/gandoura-annabiya.webp" },
  { id: "tenue-kabyle", title: "Tenue kabyle", image: "/gallery/cloths_pics/optimized/tenue-kabyle.webp" },
  { id: "karakou", title: "Karakou", image: "/gallery/cloths_pics/optimized/karakou.webp" },
  { id: "melhfa-chaouia", title: "Melhfa chaouia", image: "/gallery/cloths_pics/optimized/melhfa-chaouia.webp" },
];

export default function ClothingGallery() {
  return (
    <PhotoTransitionGallery
      id="clothing-gallery"
      heading="Algerian traditional clothing gallery"
      itemLabel="Traditional Algerian clothing"
      orientation="portrait"
      slides={CLOTHING_SLIDES}
    />
  );
}

