/* Districts Scottish street gear (Skulpter) - GlenTheftAuto v1.2.351
   Standalone additive module: SPT bus shelters + stop poles, UK Belisha zebra crossings, Royal Mail pillar boxes,
   West Dunbartonshire hooded council bins and wooden-slat benches across Clydebank centre (Kilbowie Rd, Town Hall,
   Clyde Shopping Centre, Clydebank & Singer stations, Queen's Quay side), Mountblow, Parkhall, Whitecrook, Faifley,
   Duntocher and Hardgate. Placements pre-solved offline against final road widths, all OSM building footprints,
   water/rail cells, and every existing world/clydebank-props.js spot (>= 12 m). Runtime seats every prop on groundY.
   Off-switch: ?noDistrictProps=1, window.__noDistrictProps = 1, or localStorage.noDistrictProps = '1'.
   Zero old code deleted. Buildings, castles, towers untouched. 8 draw calls total (InstancedMesh per prop class). */
(function (W) {
  'use strict';
  try {
    if (/[?&](noDistrictProps|nodistrictprops)=1/i.test(W.location.search || '')) W.__noDistrictProps = 1;
    if (W.localStorage && W.localStorage.getItem('noDistrictProps') === '1') W.__noDistrictProps = 1;
  } catch (_) {}

  const DP = W.__districtStreetGear = {
    ver: '1.0.0', on: false, ready: false, err: null, counts: {}, byDistrict: {}, drawCalls: 0, triangles: 0, placed: []
  };
  if (W.__noDistrictProps) return;
  DP.on = true;

  // ---- Geometry builder helpers (merged non-indexed vertex-coloured BufferGeometry) ----
  function makeBuilder() {
    const pos = [], nor = [], col = [];
    const tmpCol = new THREE.Color();
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const eu = new THREE.Euler();
    const vPos = new THREE.Vector3();
    const vSca = new THREE.Vector3(1, 1, 1);

    function pushGeo(rawGeo, hex, tx, ty, tz, rx, ry, rz) {
      const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
      eu.set(rx || 0, ry || 0, rz || 0, 'YXZ');
      q.setFromEuler(eu);
      vPos.set(tx || 0, ty || 0, tz || 0);
      m4.compose(vPos, q, vSca);
      g.applyMatrix4(m4);
      const a = g.attributes.position.array;
      const b = g.attributes.normal.array;
      tmpCol.setHex(hex);
      for (let i = 0; i < a.length; i += 3) {
        pos.push(a[i], a[i + 1], a[i + 2]);
        nor.push(b[i], b[i + 1], b[i + 2]);
        col.push(tmpCol.r, tmpCol.g, tmpCol.b);
      }
      g.dispose();
      rawGeo.dispose();
    }

    let track = null;   // zebra rebuild support: per emitted vertex remember which placement anchor it belongs to
    function box(w, h, d, hex, x, y, z, rx, ry, rz) {
      const before = pos.length / 3;
      pushGeo(new THREE.BoxGeometry(w, h, d), hex, x, y, z, rx, ry, rz);
      if (track) { const after = pos.length / 3; for (let i = before; i < after; i++) track.idx.push(track.cur); track.anchorY.push(y); }
    }

    function cyl(rt, rb, h, seg, hex, x, y, z, rx, ry, rz) {
      pushGeo(new THREE.CylinderGeometry(rt, rb, h, seg || 8), hex, x, y, z, rx, ry, rz);
    }

    function sphere(r, ws, hs, hex, x, y, z) {
      pushGeo(new THREE.SphereGeometry(r, ws || 10, hs || 8), hex, x, y, z, 0, 0, 0);
    }

    // Strut connecting point A to point B with square cross-section thickness t
    function strut(ax, ay, az, bx, by, bz, t, hex) {
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-4) return;
      const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5, mz = (az + bz) * 0.5;
      const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
      const up = new THREE.Vector3(0, 1, 0);
      const g = new THREE.BoxGeometry(t, len, t).toNonIndexed();
      const quat = new THREE.Quaternion().setFromUnitVectors(up, dir);
      const mat = new THREE.Matrix4().compose(new THREE.Vector3(mx, my, mz), quat, vSca);
      g.applyMatrix4(mat);
      const a = g.attributes.position.array;
      const b = g.attributes.normal.array;
      tmpCol.setHex(hex);
      for (let i = 0; i < a.length; i += 3) {
        pos.push(a[i], a[i + 1], a[i + 2]);
        nor.push(b[i], b[i + 1], b[i + 2]);
        col.push(tmpCol.r, tmpCol.g, tmpCol.b);
      }
      g.dispose();
    }

    function build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeBoundingBox();
      g.computeBoundingSphere();
      g.userData.shared = 1;
      g.userData.clydebankProp = 1;
      return g;
    }

    function startTrack() { track = { idx: [], anchorY: [], cur: -1 }; }
    function setAnchor(k) { if (track) track.cur = k; }
    return { box, cyl, sphere, strut, build, startTrack, setAnchor, track: () => track };
  }

  // ---- 1. UK Tapered Galvanised Street-Lamp Column & LED Lantern (GEOMETRY ONLY) ----

  function buildSPTBusShelterGeo(includePole) {
    const b = makeBuilder();
    const frameDark = 0x262b31;
    const frameMid = 0x3b424a;
    const alum = 0xa8b1b8;
    const glassBack = 0x6e8796;
    const roofTint = 0x455866;
    const sptOrange = 0xef6c00;
    const white = 0xf0f2f4;
    const black = 0x181b1f;

    // 4 upright steel stanchions with baseplates (back row z=-0.58, side end stanchions)
    const cols = [[-1.65, -0.58], [-0.55, -0.58], [0.55, -0.58], [1.65, -0.58], [-1.65, 0.48], [1.65, 0.48]];
    for (const [cx, cz] of cols) {
      b.box(0.14, 0.05, 0.14, frameDark, cx, 0.025, cz);
      b.box(0.085, 2.38, 0.085, frameDark, cx, 1.21, cz);
    }
    // Lower kick rails + upper transom bars along back wall
    b.box(3.38, 0.07, 0.06, frameMid, 0, 0.24, -0.58);
    b.box(3.38, 0.08, 0.07, frameDark, 0, 2.28, -0.58);
    // Side framing bars
    for (const sx of [-1.65, 1.65]) {
      b.box(0.06, 0.07, 1.12, frameMid, sx, 0.24, -0.05);
      b.box(0.07, 0.08, 1.14, frameDark, sx, 2.28, -0.05);
    }
    // Back glass panels (3 bays)
    for (const gx of [-1.1, 0, 1.1]) {
      b.box(0.98, 1.94, 0.025, glassBack, gx, 1.26, -0.58);
    }
    // Left side glass panel + right side timetable display case
    b.box(0.025, 1.94, 0.94, glassBack, -1.65, 1.26, -0.05);
    // Right side SPT display box (dark bezel + white timetable + orange SPT header)
    b.box(0.13, 1.38, 0.96, frameDark, 1.65, 1.30, -0.05);
    b.box(0.145, 0.92, 0.78, white, 1.65, 1.24, -0.05);
    b.box(0.148, 0.22, 0.78, sptOrange, 1.65, 1.80, -0.05);

    // Cantilevered gently pitched roof canopy with aluminium fascia & orange SPT accent stripe
    b.box(3.72, 0.07, 1.56, roofTint, 0, 2.44, 0.02, 0.07, 0, 0);
    b.box(3.76, 0.11, 0.08, frameDark, 0, 2.38, 0.78);
    b.box(3.76, 0.045, 0.086, sptOrange, 0, 2.41, 0.785);
    b.box(3.76, 0.09, 0.07, alum, 0, 2.49, -0.72);
    for (const rx of [-1.65, -0.55, 0.55, 1.65]) {
      b.box(0.06, 0.06, 1.48, frameMid, rx, 2.39, 0.02, 0.07, 0, 0);
    }

    // Perch bench rail along inside back wall
    b.box(2.2, 0.07, 0.28, frameMid, -0.2, 0.56, -0.36);
    b.box(2.2, 0.03, 0.04, alum, -0.2, 0.595, -0.23);
    for (const bx of [-1.05, 0.65]) {
      b.box(0.06, 0.54, 0.06, frameDark, bx, 0.27, -0.38);
    }

    // Iconic SPT Orange-and-Black Bus Stop Pole right beside shelter
    if (includePole) {
      const px = 2.25, pz = 0.22;
      b.cyl(0.048, 0.055, 0.12, 8, frameDark, px, 0.06, pz);
      b.cyl(0.036, 0.042, 3.12, 8, alum, px, 1.58, pz);
      b.cyl(0.044, 0.044, 0.08, 8, black, px, 2.45, pz);
      // Timetable clip case at eye level
      b.box(0.09, 0.44, 0.26, frameDark, px, 1.46, pz + 0.04);
      b.box(0.096, 0.34, 0.20, white, px, 1.46, pz + 0.04);
      // SPT flag sign (orange top + black lower panel + white bus band)
      b.box(0.56, 0.42, 0.045, black, px + 0.24, 2.88, pz);
      b.box(0.56, 0.16, 0.050, sptOrange, px + 0.24, 3.01, pz);
      b.box(0.42, 0.06, 0.052, white, px + 0.24, 2.84, pz);
      b.box(0.32, 0.04, 0.052, white, px + 0.24, 2.74, pz);
    }
    return b.build();
  }


  function buildBelishaPoleGeo() {
    const b = makeBuilder();
    const black = 0x17191c;
    const white = 0xf2f4f6;
    const grey = 0x5c636a;
    const capDark = 0x202429;
    // Base sleeve
    b.cyl(0.058, 0.068, 0.28, 8, grey, 0, 0.14, 0);
    // 8 alternating black & white bands up to 2.72 m
    const bandH = 0.305;
    for (let i = 0; i < 8; i++) {
      b.cyl(0.044, 0.044, bandH, 8, i % 2 === 0 ? black : white, 0, 0.28 + (i + 0.5) * bandH, 0);
    }
    // Gallery collar under globe
    b.cyl(0.072, 0.052, 0.10, 10, capDark, 0, 2.76, 0);
    return b.build();
  }

  function buildBelishaGlobeGeo() {
    const b = makeBuilder();
    b.sphere(0.18, 12, 10, 0xff9f00, 0, 2.95, 0);
    return b.build();
  }

  // ---- 4. Royal Mail Red Cast-Iron Pillar Box ----
  // Origin y=0, +Z faces road
  function buildRoyalMailBoxGeo() {
    const b = makeBuilder();
    const red = 0xc8102e;
    const redDark = 0xa80d25;
    const black = 0x181a1d;
    const white = 0xeeeeef;
    const brass = 0xd4b254;

    // Stepped black plinth base
    b.cyl(0.285, 0.305, 0.12, 12, black, 0, 0.06, 0);
    b.cyl(0.268, 0.282, 0.14, 12, black, 0, 0.19, 0);
    // Classic pillar-box red cylindrical body
    b.cyl(0.258, 0.262, 1.06, 12, red, 0, 0.79, 0);
    // Overhanging cornice rim & fluted collar
    b.cyl(0.305, 0.285, 0.085, 12, redDark, 0, 1.35, 0);
    b.cyl(0.295, 0.308, 0.055, 12, red, 0, 1.42, 0);
    // Classic domed cast-iron cap
    b.cyl(0.22, 0.29, 0.075, 12, red, 0, 1.48, 0);
    b.cyl(0.10, 0.22, 0.055, 12, red, 0, 1.54, 0);
    b.cyl(0.03, 0.08, 0.035, 10, redDark, 0, 1.58, 0);
    // Letter posting aperture + rain hood on +Z front
    b.box(0.24, 0.075, 0.055, redDark, 0, 1.15, 0.245);
    b.box(0.20, 0.038, 0.035, black, 0, 1.14, 0.265);
    // Collection-times plate frame + white timetable card
    b.box(0.17, 0.23, 0.028, black, 0, 0.87, 0.255);
    b.box(0.13, 0.18, 0.032, white, 0, 0.87, 0.258);
    // Small royal cipher accent & lock knob
    b.box(0.09, 0.08, 0.02, brass, 0, 0.64, 0.256);
    b.box(0.03, 0.05, 0.03, black, 0.13, 0.84, 0.235);
    return b.build();
  }

  // ---- 5. West Dunbartonshire Pavement Litter Bin & Street Bollard ----
  function buildCouncilBinGeo() {
    const b = makeBuilder();
    const slate = 0x252a30;
    const slateDark = 0x1b1f24;
    const crestGold = 0xc9a64c;
    const aperture = 0x0e1013;

    // Stepped base plinth
    b.cyl(0.245, 0.265, 0.10, 8, slateDark, 0, 0.05, 0);
    // Tapered hexagonal/octagonal cast-look body
    b.cyl(0.245, 0.225, 0.72, 8, slate, 0, 0.46, 0);
    // Council gold/brass waist band
    b.cyl(0.252, 0.252, 0.045, 8, crestGold, 0, 0.68, 0);
    // Recessed posting collar with front & back apertures
    b.cyl(0.225, 0.235, 0.16, 8, slateDark, 0, 0.90, 0);
    b.box(0.24, 0.13, 0.48, aperture, 0, 0.90, 0);
    // Hooded domed cap
    b.cyl(0.255, 0.262, 0.06, 8, slate, 0, 1.00, 0);
    b.cyl(0.14, 0.245, 0.075, 8, slateDark, 0, 1.06, 0);
    return b.build();
  }

  function buildStreetBollardGeo() {
    const b = makeBuilder();
    const body = 0x1f2328;
    const base = 0x2d333a;
    const refl = 0xedf2f6;
    // Base collar
    b.cyl(0.095, 0.105, 0.08, 10, base, 0, 0.04, 0);
    // Tapered steel body
    b.cyl(0.068, 0.086, 0.82, 10, body, 0, 0.49, 0);
    // Two crisp reflective collar bands near top
    b.cyl(0.073, 0.074, 0.055, 10, refl, 0, 0.78, 0);
    b.cyl(0.076, 0.077, 0.045, 10, refl, 0, 0.68, 0);
    // Rounded cap
    b.cyl(0.045, 0.068, 0.055, 10, body, 0, 0.93, 0);
    b.cyl(0.015, 0.045, 0.025, 10, base, 0, 0.97, 0);
    return b.build();
  }

  // ---- 6. Hero 3D Landmark: The Clydebank Titan Crane (John Brown's Shipyard) ----
  // Built in local coordinates with y=0 at quay ground level; 3 merged meshes = 3 draw calls total!

  // ---- Smooth wooden-slat pavement bench (local +Z faces the road) ----
  function buildBenchGeo() {
    const b = makeBuilder();
    const wood = 0x8a5a32, woodDark = 0x6e4526, iron = 0x1f2328;
    for (const sx of [-0.78, 0.78]) {
      b.box(0.06, 0.44, 0.56, iron, sx, 0.22, 0);
      b.box(0.06, 0.86, 0.06, iron, sx, 0.43, -0.25);
      b.box(0.07, 0.05, 0.5, iron, sx, 0.45, 0.0);
    }
    for (let i = 0; i < 3; i++) b.box(1.8, 0.04, 0.15, i % 2 ? woodDark : wood, 0, 0.46, -0.19 + i * 0.18);
    for (let i = 0; i < 3; i++) b.box(1.8, 0.13, 0.035, i % 2 ? wood : woodDark, 0, 0.62 + i * 0.16, -0.27);
    return b.build();
  }

  // ---- Pre-solved placements: [x, z, yaw, hw, district] ----
  const SOLVED_SHELTERS = [[3380.36,1332.88,1.7882,6.2,"hardgate"],[3691.28,3385.59,-2.3116,4.65,"clydebank_centre"],[3344.25,3094.34,1.3334,4.65,"clydebank_centre"],[3640.91,3597.26,-3.1081,4.65,"clydebank_centre"],[2157.63,1428.79,2.5553,4.65,"duntocher"],[1984.63,1347.71,2.8198,4.65,"duntocher"],[2254.08,1518.09,2.4614,4.65,"duntocher"],[3436.58,1575.75,-2.9824,4.65,"hardgate"],[3451.56,1483.73,-2.9283,4.65,"hardgate"],[3321.93,3190.73,1.3356,3.7,"clydebank_centre"],[3283.76,3404.35,1.4408,3.7,"clydebank_centre"],[3268.73,3514.35,1.32,3.7,"clydebank_centre"],[3299.51,3303.52,1.4198,3.7,"clydebank_centre"],[2395.68,2259.57,-0.4258,3.2,"parkhall"],[2883.67,3383.0,2.7217,3.2,"clydebank_centre"],[2813.7,2246.95,1.4467,3.2,"parkhall"],[2688.04,2335.32,0.0575,3.2,"parkhall"],[4343.49,4015.61,0.7868,3.2,"whitecrook"],[4270.21,4381.03,-2.3152,3.2,"whitecrook"],[4337.91,4307.1,-2.2772,3.2,"whitecrook"],[1469.51,1460.16,-1.3535,3.2,"mountblow"],[1440.01,1371.34,1.7932,3.2,"mountblow"],[1470.47,1744.36,0.0986,3.2,"mountblow"],[3541.74,609.14,2.7849,3.2,"faifley"],[3636.97,637.67,2.9922,3.2,"faifley"],[3736.56,465.49,0.0293,3.2,"faifley"]];
  const SOLVED_POST_BOXES = [[3395.0,1329.65,-1.3534,6.2,"hardgate"],[3355.82,3097.14,-1.8082,4.65,"clydebank_centre"],[3636.91,3412.45,2.5016,4.65,"clydebank_centre"],[3640.51,3585.37,0.0335,4.65,"clydebank_centre"],[2164.22,1418.88,-0.5863,4.65,"duntocher"],[1988.39,1336.42,-0.3218,4.65,"duntocher"],[3434.7,1564.0,0.1592,4.65,"hardgate"],[3311.24,3237.52,1.3356,3.7,"clydebank_centre"],[2391.96,2267.77,2.7158,3.2,"parkhall"],[2822.63,2248.06,-1.6948,3.2,"parkhall"],[4349.86,4021.97,-2.3547,3.2,"whitecrook"],[4263.59,4374.94,0.8264,3.2,"whitecrook"],[1460.73,1462.1,1.7881,3.2,"mountblow"],[1471.36,1753.32,-3.043,3.2,"mountblow"],[3544.88,600.71,-0.3567,3.2,"faifley"],[3684.51,644.32,2.9922,3.2,"faifley"]];
  const SOLVED_BINS = [[3399.49,1344.32,-1.1742,6.2,"hardgate"],[3375.16,1283.62,1.5594,6.2,"hardgate"],[3352.9,3108.78,-1.8082,4.65,"clydebank_centre"],[3668.89,3393.64,0.9161,4.65,"clydebank_centre"],[2171.19,1437.26,2.5356,4.65,"duntocher"],[1999.74,1340.31,-0.3218,4.65,"duntocher"],[2214.26,1469.96,-0.6654,4.65,"duntocher"],[3437.33,1474.73,0.2133,4.65,"hardgate"],[3325.31,3179.2,1.3356,3.7,"clydebank_centre"],[3292.02,3417.53,-1.7008,3.7,"clydebank_centre"],[3275.59,3475.88,1.4318,3.7,"clydebank_centre"],[3259.46,3551.55,1.2976,3.7,"clydebank_centre"],[2374.35,2262.3,3.05,3.2,"parkhall"],[2821.04,2259.96,-1.6948,3.2,"parkhall"],[2688.55,2344.2,-3.0841,3.2,"parkhall"],[4341.32,4030.39,-2.3547,3.2,"whitecrook"],[4293.07,4067.02,0.7868,3.2,"whitecrook"],[4271.8,4366.18,0.8264,3.2,"whitecrook"],[1458.24,1450.36,1.7881,3.2,"mountblow"],[1445.89,1394.61,1.7932,3.2,"mountblow"],[1452.58,1754.01,3.1116,3.2,"mountblow"],[3556.09,605.0,-0.3567,3.2,"faifley"],[3625.19,635.29,2.9922,3.2,"faifley"],[3685.76,636.01,-0.1493,3.2,"faifley"]];
  const SOLVED_BENCHES = [[3385.42,1350.21,1.9674,6.2,"hardgate"],[3341.09,3105.93,1.3334,4.65,"clydebank_centre"],[3644.23,3402.62,-0.64,4.65,"clydebank_centre"],[2178.11,1427.27,-0.606,4.65,"duntocher"],[1995.9,1351.84,2.8198,4.65,"duntocher"],[3439.91,1486.61,-2.9283,4.65,"hardgate"],[3332.49,3193.25,-1.806,3.7,"clydebank_centre"],[3281.85,3416.21,1.4408,3.7,"clydebank_centre"],[3279.24,3517.04,-1.8215,3.7,"clydebank_centre"],[2375.2,2253.09,-0.0916,3.2,"parkhall"],[2811.86,2258.82,1.4467,3.2,"parkhall"],[4334.77,4023.86,0.7868,3.2,"whitecrook"],[4278.6,4372.45,-2.3152,3.2,"whitecrook"],[1467.27,1448.37,-1.3535,3.2,"mountblow"],[1452.86,1744.76,-0.03,3.2,"mountblow"],[3552.86,613.66,2.7849,3.2,"faifley"],[3638.44,627.93,-0.1493,3.2,"faifley"]];
  // [cx, cz, ux, uz, nx, nz, hw, poles[], bollards[], district]
  const SOLVED_ZEBRAS = [[3344.63,3119.13,-0.2352,0.972,-0.972,-0.2352,4.65,[[3339.38,3117.86],[3349.88,3120.4]],[[3339.95,3115.32],[3338.72,3120.38],[3350.54,3117.88]],"clydebank_centre"],[3666.02,3406.56,-0.6089,0.7932,-0.7932,-0.6089,4.65,[[3661.74,3403.28],[3670.31,3409.85]],[[3663.28,3401.18],[3660.12,3405.31],[3671.93,3407.82]],"clydebank_centre"],[2009.36,1349.42,0.9487,0.3162,-0.3162,0.9487,4.65,[[2007.65,1354.54],[2011.07,1344.3]],[[2005.17,1353.77],[2010.1,1355.41],[2008.61,1343.43]],"duntocher"],[3461.97,1475.13,0.9773,-0.2117,0.2117,0.9773,4.65,[[3463.12,1480.4],[3460.83,1469.85]],[[3460.59,1481.0],[3465.67,1479.9],[3458.28,1470.35]],"hardgate"],[3278.53,3488.41,-0.1386,0.9903,-0.9903,-0.1386,3.7,[[3274.12,3487.79],[3282.94,3489.02]],[[3274.43,3485.21],[3273.71,3490.36],[3283.34,3486.46]],"clydebank_centre"],[2355.13,2256.39,-0.996,-0.0892,0.0892,-0.996,3.2,[[2355.48,2252.45],[2354.78,2260.32]],[[2358.08,2252.63],[2352.9,2252.17],[2357.36,2260.6]],"parkhall"],[4329.91,4035.96,-0.7061,0.7081,-0.7081,-0.7061,3.2,[[4327.11,4033.17],[4332.7,4038.75]],[[4328.91,4031.29],[4325.24,4034.98],[4334.57,4036.94]],"whitecrook"],[1459.7,1437.75,-0.2156,-0.9765,0.9765,-0.2156,3.2,[[1463.56,1436.9],[1455.85,1438.6]],[[1464.17,1439.43],[1463.05,1434.35],[1456.36,1441.15]],"mountblow"],[3565.89,613.07,0.937,0.3492,-0.3492,0.937,3.2,[[3564.51,616.78],[3567.26,609.37]],[[3562.05,615.91],[3566.93,617.73],[3564.85,608.42]],"faifley"]];

  function nearestRoadSeg(G, x, z, maxDist) {
    const R = G._roads;
    if (!R || !R.ways) return null;
    const ways = R.ways;
    const lim = maxDist || 35;
    let best = null, bestClr = 1e9, bestD = lim;
    for (let wi = 0; wi < ways.length; wi++) {
      const w = ways[wi];
      const bb = w.bb;
      if (!bb || bb[0] > x + lim || bb[2] < x - lim || bb[1] > z + lim || bb[3] < z - lim) continue;
      if (!(w.hw >= 1.4 && w.hw <= 14)) continue;
      const P = w.pts;
      const n = w.n || (P.length >> 1);
      for (let i = 0; i < n - 1; i++) {
        const ax = P[i * 2], az = P[i * 2 + 1], bx = P[i * 2 + 2], bz = P[i * 2 + 3];
        const dx = bx - ax, dz = bz - az;
        const L2 = dx * dx + dz * dz;
        if (L2 < 0.25) continue;
        let t = ((x - ax) * dx + (z - az) * dz) / L2;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const cx = ax + dx * t, cz = az + dz * t;
        const dd = Math.hypot(x - cx, z - cz);
        const clr = dd - (w.hw + 0.10);
        if (dd < lim && (clr < bestClr || (Math.abs(clr - bestClr) < 0.05 && dd < bestD))) {
          const L = Math.sqrt(L2);
          bestClr = clr; bestD = dd;
          best = { cx, cz, ux: dx / L, uz: dz / L, nx: -dz / L, nz: dx / L, hw: w.hw, d: dd, clr };
        }
      }
    }
    return best;
  }

  // Live safety guard: if a live road way ended up wider than the offline solve assumed, push the prop off the tarmac
  function ensureOffTarmac(G, x, z, minClearance) {
    let px = x, pz = z;
    for (let iter = 0; iter < 3; iter++) {
      const sn = nearestRoadSeg(G, px, pz, 20);
      if (!sn || sn.clr >= minClearance) break;
      const dx = px - sn.cx, dz = pz - sn.cz;
      const dist = Math.hypot(dx, dz);
      const want = sn.hw + 0.10 + minClearance + 0.05;
      if (dist > 0.05) { px = sn.cx + (dx / dist) * want; pz = sn.cz + (dz / dist) * want; }
      else { px = sn.cx + sn.nx * want; pz = sn.cz + sn.nz * want; }
      DP.nudged = (DP.nudged || 0) + 1;
    }
    return [px, pz];
  }

  function groundY(G, x, z) {
    let y = null;
    try {
      const C = W.__cubeGround;
      if (C && C.ready && !C.disabled && typeof C.heightAt === 'function') {
        const v = C.heightAt(x, z);
        if (Number.isFinite(v)) y = v;
      }
    } catch (_) {}
    if (y === null) {
      try { const v = G.heightAt(x, z); if (Number.isFinite(v)) y = v; } catch (_) {}
    }
    return y;
  }

  const PROBE = [[3268.7, 3514.3], [1440.0, 1371.3], [4337.9, 4307.1], [3637.0, 637.7], [2157.6, 1428.8]];
  function groundLoaded(G) {
    if (!G || !G.heightAt) return false;
    const C = W.__cubeGround;
    if (C && !C.disabled && !C.ready) return false;
    let nz = 0;
    for (const [px, pz] of PROBE) { const y = groundY(G, px, pz); if (y !== null && Math.abs(y) > 0.05) nz++; }
    return nz >= 3;
  }

  let builtRoot = null, REG = [], zebra = null;

  function skipFlags(m) {
    m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false;
    m.__mcSkip = 1;
    m.userData.__mcSkip = 1;
    m.userData.mcRole = 'none';
    m.userData.__dcR = 1e9;
    m.userData.__dcK = 1;
  }

  function buildAll(G) {
    const T3 = THREE;
    const hAt = (x, z) => { const y = groundY(G, x, z); return y !== null ? y : 0; };
    const root = new T3.Group();
    root.name = 'DistrictStreetGearRoot';
    root.userData.__dcR = 1e9;
    root.userData.__dcK = 1;
    const matteMat = new T3.MeshLambertMaterial({ vertexColors: true });
    const globeMat = new T3.MeshBasicMaterial({ vertexColors: true });
    const stripeMat = new T3.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const dummy = new T3.Object3D();
    const M = { shelter: [[], []], belisha: [[], []], postbox: [[], []], bin: [[], []], bench: [[], []], bollard: [[], []] };
    const placed = [];
    function put(kind, x, z, yaw, district, extra) {
      dummy.position.set(x, hAt(x, z), z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      M[kind][0].push(dummy.matrix.clone());
      M[kind][1].push({ x: x, z: z, lift: 0, kind: kind, d: district });
      placed.push(Object.assign({ kind: kind, d: district, x: +x.toFixed(2), z: +z.toFixed(2) }, extra || {}));
    }
    for (const r of SOLVED_SHELTERS) { const [x, z] = ensureOffTarmac(G, r[0], r[1], 0.85); put('shelter', x, z, r[2], r[4]); }
    for (const r of SOLVED_POST_BOXES) { const [x, z] = ensureOffTarmac(G, r[0], r[1], 0.55); put('postbox', x, z, r[2], r[4]); }
    for (const r of SOLVED_BINS) { const [x, z] = ensureOffTarmac(G, r[0], r[1], 0.5); put('bin', x, z, r[2], r[4]); }
    for (const r of SOLVED_BENCHES) { const [x, z] = ensureOffTarmac(G, r[0], r[1], 0.8); put('bench', x, z, r[2], r[4]); }

    const zebraBuilder = makeBuilder();
    zebraBuilder.startTrack();
    const zebraAnchors = [];
    let zebraCount = 0;
    for (const row of SOLVED_ZEBRAS) {
      const [cx, cz, ux, uz, nx, nz, solvedHw, poles, bollards, district] = row;
      const liveSn = nearestRoadSeg(G, cx, cz, 8);
      const hw = (liveSn && liveSn.d < 3.0) ? liveSn.hw : solvedHw;
      const roadAngle = Math.atan2(ux, uz);
      zebraCount++;
      for (const [bx0, bz0] of poles) { const [bx, bz] = ensureOffTarmac(G, bx0, bz0, 0.25); put('belisha', bx, bz, roadAngle, district); }
      for (const [qx0, qz0] of bollards) { const [qx, qz] = ensureOffTarmac(G, qx0, qz0, 0.22); put('bollard', qx, qz, roadAngle, district); }
      placed.push({ kind: 'zebra', d: district, x: cx, z: cz });
      const fullW = Math.max(4.0, (hw - 0.35) * 2);
      const stripeCount = Math.max(4, Math.round(fullW / 1.05));
      const step = fullW / stripeCount;
      for (let s = 0; s < stripeCount; s++) {
        const frac = -fullW * 0.5 + (s + 0.5) * step;
        const sx = cx + nx * frac, sz = cz + nz * frac;
        const gy = hAt(sx, sz);
        zebraBuilder.setAnchor(zebraAnchors.length);
        zebraAnchors.push({ x: sx, z: sz, lift: 0.23, gy: gy });
        zebraBuilder.box(0.50, 0.03, 2.85, 0xf2f4f6, sx, gy + 0.23, sz, 0, roadAngle, 0);
      }
    }
    function addInstanced(name, geo, mat, pair) {
      const mats = pair[0];
      if (!mats.length) return null;
      const im = new T3.InstancedMesh(geo, mat, mats.length);
      im.name = name;
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      skipFlags(im);
      root.add(im);
      REG.push({ im: im, list: pair[1] });
      return im;
    }
    addInstanced('dsg_spt_shelters', buildSPTBusShelterGeo(true), matteMat, M.shelter);
    addInstanced('dsg_belisha_poles', buildBelishaPoleGeo(), matteMat, M.belisha);
    addInstanced('dsg_belisha_globes', buildBelishaGlobeGeo(), globeMat, M.belisha);
    addInstanced('dsg_post_boxes', buildRoyalMailBoxGeo(), matteMat, M.postbox);
    addInstanced('dsg_council_bins', buildCouncilBinGeo(), matteMat, M.bin);
    addInstanced('dsg_benches', buildBenchGeo(), matteMat, M.bench);
    addInstanced('dsg_bollards', buildStreetBollardGeo(), matteMat, M.bollard);
    if (zebraCount > 0) {
      const zMesh = new T3.Mesh(zebraBuilder.build(), stripeMat);
      const tr = zebraBuilder.track();
      zebra = { mesh: zMesh, anchors: zebraAnchors, idx: tr.idx };
      zMesh.name = 'dsg_zebra_stripes';
      skipFlags(zMesh);
      root.add(zMesh);
    }
    let dc = 0, tris = 0;
    root.traverse(function (o) {
      if (o.isMesh && o.geometry) {
        dc++;
        const posAttr = o.geometry.attributes.position;
        const idx = o.geometry.index;
        const base = idx ? idx.count / 3 : (posAttr ? posAttr.count / 3 : 0);
        tris += Math.round(base * (o.isInstancedMesh ? o.count : 1));
      }
    });
    scene.add(root);
    builtRoot = root;
    DP.drawCalls = dc;
    DP.triangles = tris;
    DP.placed = placed;
    const counts = {}, byD = {};
    for (const p of placed) {
      counts[p.kind] = (counts[p.kind] || 0) + 1;
      byD[p.d] = byD[p.d] || {};
      byD[p.d][p.kind] = (byD[p.d][p.kind] || 0) + 1;
    }
    DP.counts = counts;
    DP.byDistrict = byD;
    seatAll(G, true);
    DP.ready = true;
  }

  function seatAll(G, force) {
    if (!builtRoot) return;
    const M4 = new THREE.Matrix4();
    for (const r of REG) {
      let dirty = false;
      for (let i = 0; i < r.list.length; i++) {
        const sp = r.list[i];
        if (sp.__peLocked) continue;
        const gy = groundY(G, sp.x, sp.z);
        if (gy === null) continue;
        r.im.getMatrixAt(i, M4);
        const want = gy + sp.lift;
        if (force || Math.abs(M4.elements[13] - want) > 0.01) { M4.elements[13] = want; r.im.setMatrixAt(i, M4); dirty = true; }
      }
      if (dirty) { r.im.instanceMatrix.needsUpdate = true; if (r.im.computeBoundingSphere) r.im.computeBoundingSphere(); }
    }
    if (zebra) {
      const arr = zebra.mesh.geometry.attributes.position.array;
      let dirty = false;
      for (let a = 0; a < zebra.anchors.length; a++) {
        const an = zebra.anchors[a];
        const gy = groundY(G, an.x, an.z);
        if (gy === null) continue;
        if (!force && Math.abs(gy - an.gy) <= 0.01) continue;
        const delta = gy - an.gy;
        for (let v = 0; v < zebra.idx.length; v++) if (zebra.idx[v] === a) arr[v * 3 + 1] += delta;
        an.gy = gy;
        dirty = true;
      }
      if (dirty) { zebra.mesh.geometry.attributes.position.needsUpdate = true; zebra.mesh.geometry.computeBoundingSphere(); }
    }
    if (builtRoot.parent !== scene) scene.add(builtRoot);
    builtRoot.visible = true;
  }

  // Live audit: dy to ground, clearance to nearest live road edge
  DP.audit = function () {
    const G = W.__gta1524, out = [], M4 = new THREE.Matrix4();
    if (!builtRoot || !G) return out;
    for (const r of REG) {
      for (let i = 0; i < r.list.length; i++) {
        const sp = r.list[i];
        r.im.getMatrixAt(i, M4);
        const x = M4.elements[12], y = M4.elements[13], z = M4.elements[14];
        const gy = groundY(G, x, z);
        const sn = nearestRoadSeg(G, x, z, 25);
        out.push({ kind: sp.kind, d: sp.d, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), dy: gy !== null ? +(y - gy).toFixed(3) : null, roadClr: sn ? +sn.clr.toFixed(2) : null });
      }
    }
    return out;
  };

  let bootTicks = 0;
  function tick() {
    try {
      if (W.__noDistrictProps) return;
      if (typeof THREE === 'undefined' || typeof scene === 'undefined' || !scene) return;
      const G = W.__gta1524;
      if (!G || !G._map || !G._roads || !G._roads.ways || !G.heightAt) return;
      bootTicks++;
      if (!groundLoaded(G)) return;
      const curDW = (W.__cubeGround && W.__cubeGround.stats && W.__cubeGround.stats.dumbartonWidened) || 0;
      const widthsReady = (G.nRoadWidth > 0 && (!W.__cubeGround || W.__cubeGround.disabled || curDW > 0)) || bootTicks > 15;
      if (!widthsReady) return;
      if (!builtRoot) buildAll(G);
      else seatAll(G, false);
    } catch (e) {
      DP.err = String((e && e.stack) || e).slice(0, 300);
    }
  }
  const iv = setInterval(function () {
    tick();
    if (DP.ready) { clearInterval(iv); setInterval(function () { if (!W.__noDistrictProps) { try { const G = W.__gta1524; if (builtRoot && G) seatAll(G, false); } catch (e) { DP.err = String(e).slice(0, 200); } } }, 1500); }
  }, 400);
  DP.tick = tick;
})(window);
