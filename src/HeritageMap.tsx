import { useEffect } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { LatLngBoundsExpression } from "leaflet";
import "leaflet/dist/leaflet.css";

type MapSite = {
  id: string;
  name: string;
  category: string;
  wilaya: string;
  period: string;
  lat: number | null;
  lon: number | null;
};

const ALGERIA_BOUNDS: LatLngBoundsExpression = [
  [18.5, -9.5],
  [38.2, 12.2],
];

function MapFlight({ sites, focus }: { sites: MapSite[]; focus: boolean }) {
  const map = useMap();

  useEffect(() => {
    const located = sites.filter((site) => site.lat !== null && site.lon !== null);
    if (focus && located.length) {
      const bounds = located.map((site) => [site.lat as number, site.lon as number] as [number, number]);
      map.flyToBounds(bounds, { padding: [55, 55], maxZoom: 9, duration: 1.8 });
    } else {
      map.flyToBounds(ALGERIA_BOUNDS, { padding: [18, 18], duration: 1.8 });
    }
  }, [focus, map, sites]);

  return null;
}

export default function HeritageMap({
  sites,
  colors,
  focused,
  onSelect,
}: {
  sites: MapSite[];
  colors: Record<string, string>;
  focused: boolean;
  onSelect: (site: MapSite) => void;
}) {
  const located = sites.filter((site) => site.lat !== null && site.lon !== null);

  return (
    <MapContainer
      bounds={ALGERIA_BOUNDS}
      maxBounds={[[12, -18], [44, 22]]}
      minZoom={3}
      maxZoom={14}
      scrollWheelZoom
      zoomControl
      className="heritage-map"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <MapFlight sites={located} focus={focused} />
      {located.map((site) => (
        <CircleMarker
          key={site.id}
          center={[site.lat as number, site.lon as number]}
          radius={4}
          pathOptions={{
            color: "#ffffff",
            weight: 0.7,
            fillColor: colors[site.category] ?? "#d87854",
            fillOpacity: 0.78,
          }}
          eventHandlers={{ click: () => onSelect(site) }}
          className="heritage-marker"
        >
          <Tooltip direction="top" offset={[0, -5]} opacity={1}>
            <strong>{site.name}</strong>
            <span>{site.wilaya} · {site.period}</span>
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
