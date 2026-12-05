# GTA facade params pipeline (v1.2.228)
Free-licensed photos only (Wikimedia Commons / Geograph; KartaView/Mapillary optional). No Google imagery, no photo pixels shipped.
Run in a scratch dir `W` (needs numpy, Pillow; OSM tag/POI extraction needs pyosmium + scotland-latest.osm.pbf):
1. `fetch_commons.py` (reads commons-geo.json from a geosearch quadtree, writes cache/commons.json)
2. `match_photos.py world/gta-buildings.bin.gz cache/commons.json cache/matches.json` — ray-cast camera->subject to an OSM wall
3. `download_photos.py` — 1280 px thumbnails of matched photos into cache/img
4. `parse_facades.py <bin> cache/commons.json cache/matches.json cache/img cache/parsed.json [dbgdir]` — rectify + cheap CV per wall
5. `bake_params.py <bin> osm-tags.json osm-pois.json cache/parsed.json world/gta-facades-params.bin.gz report.json world/FACADE-PARAMS-CREDITS.md`
Record layout is documented at the top of bake_params.py; palettes live in facade_common.py and are mirrored in index.html (FP_WALL/FP_FRAME/FP_SHOP).

## Mapillary upgrade (v1.2.229)

`python3 tools/gta-facades/bake_mapillary.py --cache /path/outside/repo --out-dir world`

Reads the client token at runtime from `MAPILLARY_TOKEN` or the file `MAPILLARY_TOKEN_FILE` (a local file, not in the repo). Never commit the token. Thumbs and metadata stay in the cache folder; only `world/gta-facades-params.bin.gz` and credit text go in the repo. Stages (`meta,match,download,parse,bake`) are resumable.

## Open-photo town-centre re-bake (v1.2.231)

`python3 tools/gta-facades/bake_open_photos.py --cache <streetphotos cache> --work <scratch> --tags osm-tags.json --pois osm-pois.json --base-parsed merged-parsed.json`

Cache layout (outside the repo): `mapillary/images-meta.json` + `mapillary/img_2048/<id>.jpg`, `kartaview/images-meta.json` + `kartaview/img_2048/<id>.jpg`. Re-matches every photo to OSM walls (town-centre box), re-parses, merges over `--base-parsed` (Commons / Geograph walls, which have no camera heading) and rewrites `world/gta-facades-params.bin.gz` in the same format.

Street furniture: `python3 tools/gta-bake/bake-props.py --fetch features.json` then `--features features.json` writes `world/gta-props.json.gz` (type, x, z, heading; snapped to OSM roads, outside buildings). The game stands each prop on `heightAt(x, z)`; `?nogtaprops` turns them off.
