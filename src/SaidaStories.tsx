const places = [
  {
    number: "01",
    title: "The Saïda Sundial",
    subtitle: "A public lesson in time",
    image: "/gallery/wilaya_de_saida/Le%20cadran%20solaire.png",
    alt: "The historic sundial in central Saïda",
    story: "At the heart of the city, this stone instrument turns sunlight into a moving clock. Saïda’s tourism office says it was commissioned by Dr. Rehm and completed by members of the French Foreign Legion in April 1935. Its engraved lines and changing shadow make astronomy part of the everyday streetscape. Local sources call it one of Africa’s oldest sundials; the exact superlative is not independently established.",
    source: "https://officetourisme-saida.dz/OTS/fr/patrimoine-et-culture/sites-et-monuments-historiques/monuments-historiques",
    credit: "Saïda Tourism Office",
  },
  {
    number: "02",
    title: "La Route des Palmiers",
    subtitle: "A street shaped by shade",
    image: "/gallery/wilaya_de_saida/La%20route%20des%20palmiers.png",
    alt: "Date palms lining a street in Saïda",
    story: "Here, the story is written in the present tense. Date palms line an ordinary city street, casting shade over homes, storefronts and passing traffic. Their rhythm softens the built-up avenue and gives this corner of Saïda a distinct sense of place—a reminder that heritage can live in the landscape people use every day, not only in monuments with a recorded date.",
    source: "https://www.officetourisme-saida.dz/OTS/fr/decouvrir-saida/sites-touristiques/tourisme-de-villegiature",
    credit: "Saïda Tourism Office · city context",
  },
  {
    number: "03",
    title: "The Former Town Hall",
    subtitle: "A civic landmark still in use",
    image: "/gallery/wilaya_de_saida/ancienne%20mairie.jpg",
    alt: "Historic town hall building in Saïda",
    story: "Built in 1885, Saïda’s former town hall first served as the seat of the colonial mixed commune. After independence, the building continued as the seat of the municipal people’s assembly. The structure therefore carries two layers of civic history: a colonial-era origin and an enduring role in the city’s public life. It was later approved for classification as national material heritage.",
    source: "https://officetourisme-saida.dz/OTS/fr/patrimoine-et-culture/sites-et-monuments-historiques/monuments-historiques",
    credit: "Saïda Tourism Office · municipal history",
  },
];

export default function SaidaStories() {
  return <section id="saida" className="relative overflow-hidden bg-[#e9eee5] px-5 py-24 text-[#193c38] md:py-32 lg:px-10">
    <div className="pointer-events-none absolute -right-28 top-12 h-80 w-80 rounded-full border border-[#193c38]/10" />
    <div className="pointer-events-none absolute -right-12 top-28 h-48 w-48 rounded-full border border-[#b86248]/15" />
    <div className="relative mx-auto max-w-[1440px]">
      <div className="mb-12 max-w-3xl">
        <p className="mb-5 flex items-center gap-3 text-[10px] uppercase tracking-[.3em] text-[#a45b42]"><span className="h-px w-10 bg-[#a45b42]" />A city, three traces · Saïda</p>
        <h2 className="font-serif text-[clamp(2.8rem,6vw,5.5rem)] leading-[.94] tracking-[-.045em]">Stories held in <em className="font-light text-[#a45b42]">the streets.</em></h2>
        <p className="mt-6 max-w-2xl text-sm leading-7 text-[#193c38]/70 md:text-base">From a sundial that follows the sun to palms that shade daily life and a civic landmark that outlasted its first purpose, discover three distinct chapters of Saïda.</p>
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        {places.map((place, index) => <article key={place.number} className="saida-card group relative overflow-hidden rounded-[22px] border border-[#193c38]/10 bg-[#f7f5ee] transition duration-500 hover:-translate-y-2 hover:shadow-[0_24px_60px_rgba(25,60,56,.14)]" style={{ transitionDelay: `${index * 70}ms` }}>
          <div className="relative aspect-[4/3] overflow-hidden bg-[#d9dfd7]"><img src={place.image} alt={place.alt} loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.045]"/><span className="absolute left-4 top-4 rounded-full border border-white/35 bg-[#143934]/75 px-3 py-1.5 text-[9px] uppercase tracking-[.2em] text-white backdrop-blur">Saïda · {place.number}</span></div>
          <div className="p-6 md:p-7"><p className="text-[9px] uppercase tracking-[.22em] text-[#a45b42]">{place.subtitle}</p><h3 className="mt-2 font-serif text-2xl leading-tight">{place.title}</h3><p className="mt-4 text-[13px] leading-6 text-[#193c38]/70">{place.story}</p><a href={place.source} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-2 text-[10px] font-semibold text-[#a45b42] underline decoration-[#a45b42]/30 underline-offset-4 transition hover:decoration-[#a45b42]">{place.credit}<span aria-hidden="true">↗</span></a></div>
        </article>)}
      </div>
      <div className="mt-10 flex items-center gap-3 text-[9px] uppercase tracking-[.2em] text-[#193c38]/45"><span className="h-px w-10 bg-[#193c38]/25"/>Saïda, Algeria<span className="h-px flex-1 bg-[#193c38]/10"/></div>
    </div>
    <style>{`@media (prefers-reduced-motion: no-preference) { .saida-card { animation: saida-rise .7s both; } @keyframes saida-rise { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } } }`}</style>
  </section>;
}
