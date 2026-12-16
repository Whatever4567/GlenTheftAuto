# assets/models/ktx2: vendored decoders for GLX-KTX2PLAYER (v1.2.287)

Everything here is served from the game itself (no CDN). Used only when a KTX2 + meshopt player GLB is loaded (see game.html, `<script id="glx-ktx2player">`).

| file | what | source |
|---|---|---|
| `ktx2loader-r128.js` | `THREE.KTX2Loader` for the game's embedded three r128, one classic script (BasisTextureLoader + KTX2Loader + ktx-parse + zstddec). Loaded lazily. | built by `build.py` from the unmodified three@0.128.0 npm files (MIT): `examples/js/loaders/BasisTextureLoader.js`, `examples/jsm/loaders/KTX2Loader.js`, `examples/jsm/libs/ktx-parse.module.js`, `examples/jsm/libs/zstddec.module.js` |
| `basis_transcoder.js`, `basis_transcoder.wasm` | Basis Universal transcoder (63 KB + 440 KB) | three@0.128.0 `examples/js/libs/basis/` (Binomial / Apache-2.0) |
| `meshopt_decoder.js` | MeshoptDecoder (22 KB), only used if `window.MeshoptDecoder` (from `assets/models/lib.js`) is missing | three@0.128.0 `examples/js/libs/meshopt_decoder.js` (zeux, MIT) |

Off switch: `?noKtx2Player=1` or `window.__noKtx2Player = true`. Nothing is switched on by default: map a compressed player GLB with
`window.__ktx2PlayerMap = {'<part of the original url>': '<compressed glb url>'}`, or try one with `?ktx2test=<compressed glb url>`.
Making a compressed GLB (same resolution): `gltf-transform etc1s` for colour/ORM, `gltf-transform uastc` for normals, then `gltf-transform meshopt --quantization-volume scene` (the default `mesh` volume splits the skin).
