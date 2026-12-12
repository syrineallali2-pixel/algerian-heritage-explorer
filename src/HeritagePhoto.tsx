import { useEffect, useState } from "react";

export type HeritageImage = {
  thumbnailUrl: string;
  sourceUrl: string;
  creator: string;
  license: string;
  licenseUrl: string;
  credit: string;
  alt: string;
  matchMethod: string;
  verified: boolean;
};

type Index = Record<string, HeritageImage>;
let imageIndexPromise: Promise<Index> | null = null;

function loadImageIndex() {
  if (!imageIndexPromise) {
    imageIndexPromise = fetch("/data/heritage-image-index.json")
      .then((response) => {
        if (!response.ok) throw new Error("Image index unavailable");
        return response.json() as Promise<{ images?: Index }>;
      })
      .then((data) => data.images ?? {})
      .catch((error) => {
        imageIndexPromise = null;
        throw error;
      });
  }
  return imageIndexPromise;
}

export function HeritagePhoto({ recordId, alt }: { recordId: string; alt: string }) {
  const [image, setImage] = useState<HeritageImage | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setReady(false);
    setFailed(false);
    loadImageIndex()
      .then((index) => { if (active) setImage(index[recordId] ?? null); })
      .catch(() => { if (active) setImage(null); });
    return () => { active = false; };
  }, [recordId]);

  const photo = image?.verified ? image : null;
  return (
    <figure className="my-4 overflow-hidden rounded-xl border border-[#193c38]/10 bg-[#e8e5da]">
      <div className="relative aspect-[16/10] w-full">
        {photo && !failed ? (
          <img
            src={photo.thumbnailUrl}
            alt={photo.alt || alt}
            width={800}
            height={500}
            loading="lazy"
            decoding="async"
            onLoad={() => setReady(true)}
            onError={() => setFailed(true)}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${ready ? "opacity-100" : "opacity-0"}`}
          />
        ) : null}
        {(!photo || failed || !ready) && (
          <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-[#e8e5da] via-[#ede9df] to-[#dfe6dc]" aria-hidden="true">
            <span className="text-center font-serif text-sm text-[#193c38]/45">{failed ? "Image temporarily unavailable" : "No verified photograph yet"}</span>
          </div>
        )}
      </div>
      {photo && !failed && (photo.credit || photo.creator || photo.license) && (
        <figcaption className="px-3 py-2 text-[10px] leading-4 text-[#193c38]/55">
          {photo.credit || photo.creator || "Wikimedia Commons"}
          {photo.license && <> · {photo.license}</>}
          {photo.sourceUrl && <> · <a href={photo.sourceUrl} target="_blank" rel="noreferrer" className="text-[#a7553e] underline underline-offset-2">Image source</a></>}
          {photo.licenseUrl && <> · <a href={photo.licenseUrl} target="_blank" rel="noreferrer" className="text-[#a7553e] underline underline-offset-2">Licence</a></>}
        </figcaption>
      )}
    </figure>
  );
}
