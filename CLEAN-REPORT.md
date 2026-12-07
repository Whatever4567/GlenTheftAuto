# Glencraft Clean Edition

A source-only copy of [Whatever4567/glencraft](https://github.com/Whatever4567/glencraft) `main`, with no Git history of the original repo.

**This clean repo is now the main target for future fixes.** Ship playable updates here (https://whatever4567.github.io/GlenTheftAuto/ (renamed from glencraft-clean; it is now GlenTheftAuto only)). The original [glencraft](https://github.com/Whatever4567/glencraft) site remains live as well, but new work should land here first.

| | |
| --- | --- |
| Source commit | `5c616eeb4275e85acf8958ce4b606c35b6c66b54` (Whatever4567/glencraft `main`, merge of PR #221) |
| Game version | **1.2.222** |
| Built | 1 Dec 2026, Europe/London (UTC+0) |
| Last synced | 2 Dec 2026, Europe/London (UTC+0) |

## Synced to 1.2.222 (2 Dec 2026)

Copied from glencraft `main` and re-applied the Clean Edition soundtrack wiring:

- **1.2.220** lag fix (no item popups at spawn, chunked autosave, lighter snow-cap and lighting scans)
- **1.2.221** GlenTheftAuto pause menu settings (controls, audio, graphics), in GTA's own look
- **1.2.222** real OSM building footprints (`world/gta-buildings.bin.gz`, `world/ATTRIBUTION.md`)

Still dropped in this copy only: `music/album/` and `music/main/` (old fallback). `music/main-warm/` is kept and is always the main soundtrack `BASE`. `tools/` and `tests/` stay out. `index.html` has the same four Clean Edition remaps as 1.2.218 (Album button hidden, `soundtrack('album')` / `setSoundtrack('album')` map to `'main'`, album IIFE returns at once, `BASE` is always `music/main-warm/`).

## Size

| | Files | Content size | On disk (`du`) |
| --- | ---: | ---: | ---: |
| GitHub repo of origin (with history) | — | — | ~1.16 GB (as reported by GitHub) |
| Working tree of `main` (before) | 1,073 | 743.37 MiB | ~746 MB |
| After dead-file cleanup only | 401 | 684.23 MiB | 686 MB |
| **Clean Edition (after soundtrack cuts)** | **313** | **353.37 MiB** | **355 MB** |
| Total removed from `main` | 760 | 390.00 MiB | — |

The 300 MB target is **close but not met** (353 MiB of file content). The remainder is the playable game: `music/main-warm/` (126 MB), other still-referenced music (~46 MB), `index.html` (36.5 MB), models, guns, textures, TV clips and world bins.

## What was excluded, and why

### Dead / unreferenced files (59.15 MiB)

Only paths that were not fetched at runtime:

| What | Files | Size | Why it went |
| --- | ---: | ---: | --- |
| `tools/` (including `pre-loader.html`, 31.8 MB) | 379 | 56.20 MiB | Bake/build scripts, source photos, checkpoints. Comments only, never fetched. |
| `tests/` | 247 | 1.54 MiB | QA suites. Not loaded by the game or `sw.js`. |
| Unused textures | 2 | 0.75 MiB | `stone_bricks-1470.webp` and `mossy_cobble-1478.webp`, both explicitly unused in comments. |
| Replaced / unused HD models | 3 | 0.40 MiB | `sheep.glb`, `haggis.glb` (overwritten to `sheep2` / `haggis2` at parse time), `clansman.glb` (no HD model). |
| Unused favicons / unused OG webp | 4 | 0.14 MiB | Not in `<head>` or the manifest. |
| Model provenance / docs | 15 | 0.08 MiB | `pilot-v1/`, `scottish-base-v1/` markdown and checksums; v1 geometry is already embedded. |
| `artifacts/`, `docs/LAG-MAP.md`, root dev notes | 23 | 0.03 MiB | Verification logs and notes, not fetched. |

A SHA-256 pass over music found **no byte-identical duplicates**. Nothing was re-encoded.

### Soundtrack packs dropped in this copy only (331 MB)

To get nearer 300 MB, this copy also drops two **working** packs that the original game still ships. `index.html` in **this copy only** was edited just enough so nothing requests them.

| Pack | Size | What the clean copy does instead |
| --- | ---: | --- |
| `music/album/` | 201 MB | Album mode is remapped to the main soundtrack (`soundtrack('album')` and `setSoundtrack('album')` become `'main'`). The album player IIFE returns immediately and never fetches `music/album/`. The Album settings button is hidden. |
| `music/main/` (old fallback) | 130 MB | The main soundtrack `BASE` is always `music/main-warm/`, including `?nomainostwarm` and `window.__noMainOstWarm`. |

Kept: `music/main-warm/` (default soundtrack), classic / Hardcore / mood / menu / GTA / sand tracks, and all referenced models, guns, textures and world bins.

## Minimal code changes (this copy only)

In `index.html`:

- Main Ost `BASE` is always `'music/main-warm/'`.
- `soundtrack()` and `setSoundtrack()` map `'album'` → `'main'`.
- The GLX-V126X album IIFE returns at once (`U.tick` / `U.stop` are no-ops).
- The Album settings button is `hidden`.

The original `Whatever4567/glencraft` `index.html` was not changed.

## What is still large

| Path | Size | Why it stays |
| --- | ---: | --- |
| `music/main-warm/` | 126 MB | Default main soundtrack (11 overworld + 5 cave pieces) |
| Other `music/*` (classic, Hardcore, moods, menu, GTA, sand) | ~46 MB | Explicitly referenced modes and cues |
| `index.html` | 36.5 MB | The game (only the soundtrack wiring above was edited) |
| `assets/models/` | 50 MB | Player + HD mob GLBs that are loaded |
| `assets/guns/` | 28 MB | 2k/4k rifle and pistol + samples |
| `assets/tex/` | 25 MB | Block textures |
| `assets/tv/` | 13 MB | In-game TV clips |
| `world/` | 9.7 MB | Clydebank / spawn / GTA map bins |

## Smoke test (local, headless)

Served from this folder. Europe/London, 1 Dec 2026, about 12:05–12:09.

**Glencraft** (`http://127.0.0.1:18085/`, 11 checks on the playable path):

- Choose-a-game screen; menu tune `music/menu/choose_a_game.ogg` playing (200).
- New world playable in **48.8 s**. `started === true`, hotbar visible.
- Music **playing**. Server 200 for `music/main-warm/01_glencraft_theme.ogg` and `music/highland_mist.mp3`. `__mainOst.state === "playing"`.
- No requests for `music/album/` or `music/main/`.

**GlenTheftAuto** (`http://127.0.0.1:18086/`, 5/5):

- Play menu, then in-world: 6036 buildings, 6236 road tiles, no error.
- **Zero 404s** on this path. No dropped-pack requests (162 successful hits).

Screenshots: `/workspace/glencraft-clean-notes/`.

The only 404s seen on a Glencraft *new world* path (in earlier runs of the same copy) are the pre-existing optional probes `assets/world_default.json.gz` and `assets/world_default.json`. Those files have never been in `main`. `fetchTpl()` continues with a generated world if both fail.

## How to run this copy

```bash
python3 -m http.server 8080
# open http://127.0.0.1:8080/
```

Keep `.nojekyll` if you publish it on GitHub Pages. Pages is deployed from `main` via `.github/workflows/pages.yml` (Actions, long timeout — needed for the 36.5 MB `index.html`).
