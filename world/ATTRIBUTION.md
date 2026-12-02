# Clydebank map data

`clydebank.bin.gz` is a block-grid bake (1168 x 1168 cells, 4 m per block) of:

- **OpenStreetMap** data, © OpenStreetMap contributors, available under the Open Database License (ODbL) 1.0 — https://www.openstreetmap.org/copyright.
  Extract: Geofabrik `scotland-latest.osm.pbf` (October 2026), bbox 55.894..55.9355 N, -4.4575..-4.3826 E.
  This derived database is likewise offered under the ODbL.
- **Elevation**: AWS Open Data Terrain Tiles (Mapzen terrarium, z15), built from SRTM, EU-DEM (Copernicus), OS Terrain 50 and other open sources.

No Google data is used.

# GlenTheftAuto Clydebank–Glasgow map

`gta-clyde-glasgow.bin.gz` is a rectangular 4 m cell bake (3712 x 2432 cells) of the same sources, extending the Clydebank extract east along the Clyde to Glasgow city centre (Broomielaw, George Square and the core grid):

- **OpenStreetMap** data, © OpenStreetMap contributors, available under the Open Database License (ODbL) 1.0 — https://www.openstreetmap.org/copyright.
  Extract: Geofabrik `scotland-latest.osm.pbf` (28 November 2026), bbox 55.848..55.9355 N, -4.4575..-4.2196 E.
  This derived database is likewise offered under the ODbL.
- **Elevation**: AWS Open Data Terrain Tiles (Mapzen terrarium, z15), built from SRTM, EU-DEM (Copernicus), OS Terrain 50 and other open sources.

The original `clydebank.bin.gz` file is unchanged (the block-game Clydebank preset still uses it). No Google data, Street View, or San Andreas / gta-reversed / SA-MP assets are used.

# GlenTheftAuto building footprints

`gta-buildings.bin.gz` (v1.2.222) holds the real building outlines, courtyards, heights (`height`, `building:levels`, `roof:levels`, `min_height`), `roof:shape` and `building:colour` for the same bbox and projection as `gta-clyde-glasgow.bin.gz`, baked by `tools/gta-bake/bake-buildings.py`:

- **OpenStreetMap** data, © OpenStreetMap contributors, available under the Open Database License (ODbL) 1.0 — https://www.openstreetmap.org/copyright.
  Extract: Geofabrik `scotland-latest.osm.pbf` (30 November 2026), bbox 55.848..55.9355 N, -4.4575..-4.2196 E.
  This derived database is likewise offered under the ODbL.

No Google data, Street View, aerial or 3D-tile imagery is used.
