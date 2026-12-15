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

# GlenTheftAuto photo facades, rails and trees (v1.2.225)

- **Facade parameters** (`world/gta-facades-params.bin.gz`, v1.2.229): 8 bytes per building, measured by `tools/gta-facades/` from freely licensed **Wikimedia Commons / Geograph** photos and **Mapillary** street-level photographs (© Mapillary contributors, CC BY-SA 4.0). Authors and licences in `world/FACADE-PARAMS-CREDITS.md`. Other buildings are inferred from **OpenStreetMap** tags (ODbL) and LiDAR heights. No photo pixels, no Mapillary tokens, and no Google imagery are used.
 8 bytes per building (wall colour, window grid, shopfront, door) measured by `tools/gta-facades/` from freely licensed **Wikimedia Commons / Geograph** photos (authors in `world/FACADE-PARAMS-CREDITS.md`), otherwise inferred from **OpenStreetMap** tags (ODbL) and LiDAR heights. No photo pixels and no Google imagery are used.
- **Trees, road names, Dalmuir railway** (`world/gta-trees.bin.gz`, `world/gta-roadnames.json`, `world/gta-dalmuir.json`): © OpenStreetMap contributors (ODbL), baked with `tools/gta-bake/bake-trees.py`, `bake-roadnames.py` and `bake-dalmuir.py`. Only trees mapped in OSM (nodes, rows, sparse instances inside mapped woods and parks) are placed.
- **Building heights and roof shapes** (`world/gta-buildings.bin.gz`, ~6,300 Clydebank/Dalmuir buildings): derived from the Scottish Public Sector LiDAR Dataset (Phases 1-3, DSM minus DTM), Crown copyright Scottish Government, SEPA and Fugro (2020), Open Government Licence v3, https://remotesensingdata.gov.scot. Baked with `tools/gta-bake/bake-lidar-ndsm.py` and `bake-lidar-heights.py`. Footprints are unchanged OSM (ODbL).

`gta-roads.json.gz` is the drivable OpenStreetMap road network (motorway to residential, living streets and links; no service roads, parking aisles, paths or tunnels) for the same bbox, baked by `tools/gta-bake/bake-roads.py` from the Overpass API. © OpenStreetMap contributors, ODbL 1.0.

# GlenTheftAuto per-building overrides (v1.2.269)

`gta-overrides.json` holds hand-checked corrections for single buildings (height, storeys, roof, wall colour, bands). Ids are matched to **OpenStreetMap** footprints (© OpenStreetMap contributors, ODbL 1.0). Facts come from cited public sources: Structherm, The Construction Index, Tower Block UK (University of Edinburgh, CC BY 4.0) and SKYDB. Colours were read by eye and sampled from **Geograph** photos (CC BY-SA 2.0), which are listed per entry. No photo pixels, Street View or Mapillary imagery are used.

# Micro-cubes look (v1.2.271, GLX-MICROCUBE, off by default: ?microcubes=1)

The micro-cube / voxel look, voxel trees and voxel clouds are drawn procedurally in the game's own shaders and code. They use only the
data already credited above (OpenStreetMap roads, buildings and trees; open elevation). No aerial imagery, no Google Earth, Google Maps,
Google 3D tiles or Street View data is used. No new third-party assets were added.
world/microcube/tree_*.glb are cube-built tree models made in-house for GlenTheftAuto by the Glencraft team (Modelz), procedurally
generated with no third-party assets. They are loaded only when ?microcubes=1 is on.
world/microcube/lidar-trees.bin.gz: about 42.9k real tree-top positions and canopy heights (Dalmuir, Mountblow, Duntocher) picked from the
Scottish Public Sector LiDAR Phase 5 nDSM (remotesensingdata.gov.scot). Contains Scottish Government data (c) Crown copyright, licensed under
the Open Government Licence v3.0. Building footprints used as a mask: (c) OpenStreetMap contributors, ODbL.

### Micro-cube terrain-to-blocks land cover (v1.2.273, GLX-MICROCUBE, flag only)
- world/microcube/landcover.png (1168 x 1168, 4 m cells, Dalmuir / Duntocher / Mountblow / Hardgate / Faifley / Clydebank) is baked by
  tools/gta-bake/bake-landcover.py from the game's own OpenStreetMap surface layer in world/clydebank.bin.gz
  (Map data (c) OpenStreetMap contributors, ODbL) and toned on vegetated cells with Copernicus Sentinel-2 L2A true colour
  (scene S2A_30UVG_20260715_1_L2A, 10 m, via Skulpter's s2_overview.png). **Contains modified Copernicus Sentinel data 2026.**
- Front-garden cube hedges are placed from the same OSM surface layer (residential garden next to pavement or road).
- No Google data of any kind. Apple Maps and KartaView street photos were only looked at for reference; no pixels were used.

### Micro-cube train (v1.2.273)
- world/microcube/scotrail_emu_driving.glb and scotrail_emu_intermediate.glb: cube-built Scotrail-style EMU made by Modelz for GlenTheftAuto
  (original work, no third-party assets). Placed on the OSM rail way at Dalmuir station.

### Building reference sheet (v1.2.273, flag only)
- world/microcube/buildings-ref.bin.gz is baked by tools/gta-bake/bake-buildings-ref.py from Skulpter s buildings-ref.json: OSM footprints (ODbL), heights from Scottish Public Sector LiDAR Phase 5 (Contains Scottish Government data (c) Crown copyright, OGL v3), wall/roof notes from Geograph photos (CC BY-SA 2.0, reference only, no pixels) and local inference. Photo credits are listed in that sheet.
- Building sheet reference photos (looked at only, no pixels used): Geograph, CC BY-SA 2.0, photographers Richard Sutcliffe and Stephen Sweeney.
- world/microcube/glx-atlas.webp (v1.2.274): block textures copied read-only from Frankie's own Glencraft repo (Whatever4567/glencraft, assets/tex: house_brick, sandstone, harl, concrete, slate_roof, tile_roof, stone, asphalt, pavement, kerb, grass_top, moss_block, peat, red_sandstone, stone_bricks, white_stone). Their credits are in that repo's CREDITS.md.
- world/microcube/height-fix.json (v1.2.279): building heights from Skulpter's nDSM (Scottish Public Sector LiDAR, Contains Scottish Government data (c) Crown copyright, OGL v3) on OSM footprints (ODbL). Footprints and new-build houses checked by eye against Esri World Imagery (Esri, Maxar, Earthstar Geographics and the GIS User Community), reference only, no imagery pixels used or shipped. No Google data.

# GlenTheftAuto real ground (cube-ground/, v1.2.283)

`cube-ground/dtm4.bin.gz` (4 m) and `cube-ground/dtm1_x*_z*.bin.gz` (1 m, 512 m tiles) hold bare-earth ground heights for game x 512-5632, z 0-4096 (Dalmuir, Mountblow, Duntocher, Hardgate, Clydebank), in 5 cm steps, baked by `tools/gta-bake/bake-cube-ground.py` from Skulpter's terrain share. `cube-ground/tex32.png` is the game's own grass, dirt and stone textures shrunk to 32x32.

- Contains Scottish Government data © Crown copyright, OGL v3 (Scottish Public Sector LiDAR Phase 5 DTM, Crown copyright Scottish Government, SEPA and Fugro; https://remotesensingdata.gov.scot/).
- Contains modified Copernicus Sentinel data 2026.

## v1.2.300 GLX-BLDG-RESCAN (Visualz): all-buildings real-data rescan
- Heights, roof shapes and roof rise re-measured per building from the Scottish Public Sector LiDAR Phase 5 (2020-21) DSM/DTM/nDSM at 1 m: Contains Scottish Government data © Crown copyright, Open Government Licence v3.0 (Scottish Government, SEPA, Fugro). Resampled by Skulpter (gta-microcube-share/terrain).
- Footprints, shop/amenity nodes (Dalmuir shops, Co-op, library): © OpenStreetMap contributors, ODbL 1.0 (Overpass mirror maps.mail.ru, 15 Dec 2026).
- Wall/roof material and colour: Skulpter's buildings-ref.json (OSM + LiDAR + Geograph photos + inference), plus Geograph Britain and Ireland photos looked at for the Dalmuir landmarks (reference only, no pixels used), all CC BY-SA 2.0: 7586010 and 7076431 (Richard Sutcliffe), 4136385 (Leslie Barrie), 7077310 (Richard Sutcliffe), 670816 (Stephen Sweeney).
- No Google data of any kind.

## v1.2.301 GLX-MALL2 (Visualz): Clyde Shopping Centre real shops, walk-in units
- Shop positions, centre footprint (way 897327718), indoor corridors and entrances: © OpenStreetMap contributors, ODbL 1.0 (OSM API 0.6 map call, 15 Dec 2026).
- Shop names and unit numbers / street (Sylvania Way, Sylvania Way South, Carinthia Way, Britannia Way): the centre's own public store directory, clyde-shoppingcentre.co.uk/stores (facts only; no logos, photos or text copied). Fascia colours are plain brand-ish colours with plain text, no logos.
- Interiors are generic per shop type (made in code). Baked by tools/gta-bake/bake-mall-shops.py into world/gta-mall-shops.json. No Google data of any kind.
