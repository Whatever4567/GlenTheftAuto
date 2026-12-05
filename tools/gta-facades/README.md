# GTA facade params pipeline (v1.2.228)
Free-licensed photos only (Wikimedia Commons / Geograph; KartaView/Mapillary optional). No Google imagery, no photo pixels shipped.
Run in a scratch dir `W` (needs numpy, Pillow; OSM tag/POI extraction needs pyosmium + scotland-latest.osm.pbf):
1. `fetch_commons.py` (reads commons-geo.json from a geosearch quadtree, writes cache/commons.json)
2. `match_photos.py world/gta-buildings.bin.gz cache/commons.json cache/matches.json` — ray-cast camera->subject to an OSM wall
3. `download_photos.py` — 1280 px thumbnails of matched photos into cache/img
4. `parse_facades.py <bin> cache/commons.json cache/matches.json cache/img cache/parsed.json [dbgdir]` — rectify + cheap CV per wall
5. `bake_params.py <bin> osm-tags.json osm-pois.json cache/parsed.json world/gta-facades-params.bin.gz report.json world/FACADE-PARAMS-CREDITS.md`
Record layout is documented at the top of bake_params.py; palettes live in facade_common.py and are mirrored in index.html (FP_WALL/FP_FRAME/FP_SHOP).
