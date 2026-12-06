# Data enrichment provenance

## Wilaya boundaries

`wilaya-boundaries.geojson` is the v69 boundary dataset from [algeria-wilayas-geojson](https://github.com/namrouche993/algeria-wilayas-geojson/tree/ca64d02ad28fae074b8d8dfa242763606641db78/v69). Its attribution file identifies the geometry as derived from [geoalgeria](https://github.com/yasserstudio/geoalgeria), based on OpenStreetMap data, and licensed under the [Open Data Commons Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

Attribution: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The GeoJSON contains 69 features keyed by the numeric wilaya code (`properties.code`).

## Story-region mapping

`wilaya-regions.json` uses the 69-wilaya numbering, region class, coastal flag, and names from [algeria_69_wilayas](https://github.com/Mohamed-gp/algeria_69_wilayas/tree/168514d11b44fdc1adcd821361139380fa4c798e), whose README states an MIT license.

The five story regions are project-defined groupings, not official administrative regions. The source's Sahara and High Plateaus classes are retained. Coastal wilayas in its North class become “North coast”; the remaining North wilayas are split at 3.0°E using the source's approximate wilaya-capital longitude (west < 3.0°E, east ≥ 3.0°E). This produces 14 North coast, 24 Highlands, 5 East, 6 West, and 20 Sahara wilayas.

The catalogue's `wilaya_code` values for several newer wilayas do not match the official 69-wilaya numbering used by the boundary file. `wilaya-regions.json` therefore keeps both `catalogueCode` and `officialCode`: use the former to join catalogue records and the latter to join GeoJSON features. The crosswalk is matched by wilaya name, with five spelling/name aliases documented in the JSON.

## UNESCO properties

`unesco-sites.json` uses the [UNESCO World Heritage Convention's Algeria page](https://whc.unesco.org/en/statesparties/dz/) and links each of its seven inscribed properties to its official property page. One high-confidence catalogue record is flagged for each property; alternate name candidates are listed but left unflagged to avoid counting duplicate catalogue records as separate UNESCO properties. The Tipasa catalogue match has no wilaya code in the source data.
