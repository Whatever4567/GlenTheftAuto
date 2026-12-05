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

# GlenTheftAuto Clydebank look (v1.2.224)

- Building families, colours, window rhythms, shopfronts and landmark shapes are hand-built procedural art, tuned by eye against the owner's own reference views. No Google Street View or other Google pixels are in the textures or the repo.
- Landmark positions (Town Hall, college, shopping centre, Titan Crane) come from geotags on Wikimedia Commons / Geograph photos (only coordinates were read; no photos are used).
- **Optional photo facades** (`world/facades/`, not shipped until baked): `tools/gta-facades/bake-facades.py` rectifies street-level images from **Mapillary** (© Mapillary contributors, CC-BY-SA 4.0, https://www.mapillary.com) into texture atlases. The baker writes the contributor names into `index.json` (`credits`); show or keep that file with the atlases. Atlases built from Mapillary imagery are CC-BY-SA 4.0 derivatives.

# GlenTheftAuto photo facades, rails and trees (v1.2.225)

- **Facade atlases** (`world/facades/atlas0.webp`): rectified crops of freely licensed photos from **Wikimedia Commons / Geograph** (mostly CC BY-SA 2.0, some CC BY / CC0) and **KartaView** (CC BY-SA 4.0). Every photo's author, licence and source page is listed in `world/facades/index.json` (`credits`) and `world/facades/CREDITS.md`. The atlas is a derivative and stays CC BY-SA 4.0 compatible. No Google imagery. Baker: `tools/gta-facades/bake-facades.py` (keyless).
- **Trees, road names, Dalmuir railway** (`world/gta-trees.bin.gz`, `world/gta-roadnames.json`, `world/gta-dalmuir.json`): © OpenStreetMap contributors (ODbL), baked with `tools/gta-bake/bake-trees.py`, `bake-roadnames.py` and `bake-dalmuir.py`. Only trees mapped in OSM (nodes, rows, sparse instances inside mapped woods and parks) are placed.
- **Building heights and roof shapes** (`world/gta-buildings.bin.gz`, ~6,300 Clydebank/Dalmuir buildings): derived from the Scottish Public Sector LiDAR Dataset (Phases 1-3, DSM minus DTM), Crown copyright Scottish Government, SEPA and Fugro (2020), Open Government Licence v3, https://remotesensingdata.gov.scot. Baked with `tools/gta-bake/bake-lidar-ndsm.py` and `bake-lidar-heights.py`. Footprints are unchanged OSM (ODbL).

`gta-roads.json.gz` is the drivable OpenStreetMap road network (motorway to residential, living streets and links; no service roads, parking aisles, paths or tunnels) for the same bbox, baked by `tools/gta-bake/bake-roads.py` from the Overpass API. © OpenStreetMap contributors, ODbL 1.0.
