import PhotoTransitionGallery, { type TransitionSlide } from "./PhotoTransitionGallery";

const FOOD_SLIDES: TransitionSlide[] = [
  { id: "couscous", title: "Couscous algérien", image: "/gallery/food_pic/optimized/couscous.webp" },
  { id: "mhajeb", title: "Mhajeb", image: "/gallery/food_pic/optimized/mhajeb.webp" },
  { id: "patisseries", title: "Pâtisseries algériennes", image: "/gallery/food_pic/optimized/patisseries-algeriennes.webp" },
  { id: "baghrir", title: "Baghrir", image: "/gallery/food_pic/optimized/baghrir.webp" },
  { id: "bourek", title: "Bourek algérien", image: "/gallery/food_pic/optimized/bourek.webp" },
];

export default function FoodGallery() {
  return (
    <PhotoTransitionGallery
      id="food-gallery"
      heading="Algerian food gallery"
      itemLabel="Algerian dishes"
      slides={FOOD_SLIDES}
    />
  );
}
