# Glencraft Clean (GlenTheftAuto) lag map

Performance / lag fixes in `game.html` (GLX-LAGHUB1469 registry, `window.__lagHub`). Search for the id; line numbers drift.

| id | line | off switch | what it does | added in |
|---|---:|---|---|---|
| CHUNKSLICE1470 | 118103 | `window.__noChunkSlice1470` / `?nochunkslice` (parts: `window.__noGenSlice1470`, `window.__noFastConv1470`, `window.__noGenThrottle1470`) | DEFAULT OFF (opt-in ?chunkslice). New land never freezes: one shared chunk-meshing budget per frame for all chunk builders (far chunks queued, nearest/in-view first; chunks within 10 blocks still built at once); background world generation after Quick Resume runs in 10-16 ms slices while you play instead of 300-400 ms, and only after frames with headroom (or every 3rd frame on phones); the one-off silver-ore conversion scan uses native search | v1.2.254 (default OFF, opt-in ?chunkslice) |
| POSTSLICE1470 | 38120 | `window.__noPostSlice1470` / `?nopostslice` | DEFAULT OFF (opt-in ?chunkslice). New worlds: the C131 cave/tunnel/ravine carving runs as resumable steps that pause between frames (exact copy of post() plus yield points) instead of one multi-second freeze | v1.2.254 (default OFF, opt-in ?chunkslice) |
| POSTSCAN1470 | 37941 | `window.__noPostScan1470` / `?nopostscan` | DEFAULT OFF (opt-in ?chunkslice). New worlds: the C131 column scan reads the world in memory order with a lookup table (same result, much faster) | v1.2.254 (default OFF, opt-in ?chunkslice) |
| GTALAG1 | 120781 | `window.__noGtaLag1` / `?nogtalag1` | GlenTheftAuto: the whole-map 16 m terrain only sends the quads inside the camera's far plane (+96 m) to the GPU, rebuilt every 64 m, sharing the same vertex buffers and material (was ~0.66-1.1 M triangles every frame on phones). Same picture: the rest was past the far plane | v1.2.259 |
| GTALAG2 | 120832 | `window.__noGtaLag2` / `?nogtalag2` | GlenTheftAuto: the whole-map water (84,000 merged boxes, ~1.0 M transparent triangles every frame) only sends boxes inside the camera's far plane (+160 m), rebuilt every 64 m, sharing the same buffers and material. Same picture | v1.2.259 |
