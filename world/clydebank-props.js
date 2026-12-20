/* Clydebank / Scottish 3D Street Props & Hero Titan Crane (Skulpter handoff)
   Standalone additive module on origin/main (ab6d37a).
   Off-switch: ?noClydebankProps=1, window.__noClydebankProps = 1, or localStorage.noClydebankProps = '1'.
   Zero overlap:
     - Swaps ONLY geometry on mzP_prop_lamp_post (and G._propKit.light if active); leaves all X/Z placement untouched.
     - Hides old blocky TitanCrane group while enabled (restored cleanly when off).
     - Adds instanced SPT bus shelters & poles, UK Belisha beacon zebra crossings, Royal Mail red post boxes,
       and West Dunbartonshire pavement bins & bollards along real Clydebank / Dalmuir streets.
   Zero old code deleted. Mobile-friendly merged BufferGeometry + InstancedMesh. */
(function (W) {
  'use strict';
  try {
    if (/[?&](noClydebankProps|noclydebankprops)=1/i.test(W.location.search || '')) W.__noClydebankProps = 1;
    if (W.localStorage && W.localStorage.getItem('noClydebankProps') === '1') W.__noClydebankProps = 1;
  } catch (_) {}

  const CP = W.__clydebankProps = {
    ver: '1.0.0',
    on: false,
    ready: false,
    err: null,
    swappedLamps: false,
    swappedProps: [],
    hiddenOldTitan: false,
    titan: null,
    counts: {
      busShelters: 0,
      zebraCrossings: 0,
      belishaBeacons: 0,
      postBoxes: 0,
      litterBins: 0,
      bollards: 0
    },
    drawCalls: 0,
    triangles: 0
  };

  if (W.__noClydebankProps) return;
  CP.on = true;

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
  // armAlongZ: false => arm points along +X (for mzP_prop_lamp_post); true => arm points along +Z (for G._propKit.light)
  function buildUKLampGeo(armAlongZ) {
    const b = makeBuilder();
    const galvLight = 0xa7afb5;
    const galvMid = 0x8f989f;
    const galvDark = 0x737b82;
    const doorCol = 0x7e878e;
    const cowlCol = 0x2f343a;
    const finCol = 0x3f464d;
    const ledGlow = 0xfff5d8;

    // Ground root collar + tapered inspection-door base section (0..1.45 m)
    b.cyl(0.118, 0.132, 0.14, 8, galvDark, 0, 0.07, 0);
    b.cyl(0.098, 0.116, 1.32, 8, galvMid, 0, 0.78, 0);
    // Subtle inspection door recess panel on back of column
    if (armAlongZ) {
      b.box(0.085, 0.56, 0.025, doorCol, 0, 0.72, -0.105);
      b.box(0.022, 0.04, 0.032, cowlCol, 0, 0.88, -0.112);
    } else {
      b.box(0.025, 0.56, 0.085, doorCol, -0.105, 0.72, 0);
      b.box(0.032, 0.04, 0.022, cowlCol, -0.112, 0.88, 0);
    }
    // Step transition ring at 1.45 m
    b.cyl(0.092, 0.102, 0.10, 8, galvDark, 0, 1.46, 0);
    // Main slender tapered galvanised column shaft (1.50..6.85 m)
    b.cyl(0.050, 0.086, 5.35, 8, galvLight, 0, 4.18, 0);
    // Top spigot collar
    b.cyl(0.062, 0.058, 0.18, 8, galvDark, 0, 6.84, 0);

    // Swept outreach bracket arm + slim UK flat-glass LED lantern
    if (armAlongZ) {
      b.strut(0, 6.86, 0.02, 0, 7.12, 1.24, 0.058, galvMid);
      b.box(0.11, 0.055, 0.24, galvDark, 0, 7.12, 1.24);
      // Slim modern LED lantern head
      b.box(0.28, 0.085, 0.58, cowlCol, 0, 7.14, 1.52);
      b.box(0.24, 0.035, 0.44, finCol, 0, 7.195, 1.50);
      b.box(0.22, 0.025, 0.46, ledGlow, 0, 7.09, 1.54);
    } else {
      b.strut(0.02, 6.86, 0, 1.24, 7.12, 0, 0.058, galvMid);
      b.box(0.24, 0.055, 0.11, galvDark, 1.24, 7.12, 0);
      // Slim modern LED lantern head
      b.box(0.58, 0.085, 0.28, cowlCol, 1.52, 7.14, 0);
      b.box(0.44, 0.035, 0.24, finCol, 1.50, 7.195, 0);
      b.box(0.46, 0.025, 0.22, ledGlow, 1.54, 7.09, 0);
    }
    return b.build();
  }

  // ---- 2. SPT (Strathclyde) Bus Shelter + Orange/Black Flag Bus Stop Pole ----
  // Origin y=0, +Z faces road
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

  // ---- 3. UK Belisha Beacon Pole (black & white striped post + amber globe) ----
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
  function buildHeroTitanCraneGroup(x, y, z) {
    const grp = new THREE.Group();
    grp.name = 'clydebankTitanCrane';
    grp.position.set(x, y, z);
    // Align jib roughly along the fitting-out basin / Clyde waterfront (~28 deg)
    grp.rotation.y = 0.48;

    const steel = makeBuilder();   // Ochre-yellow painted lattice steelwork (1 draw call)
    const heavy = makeBuilder();   // Concrete quay, ballast, slewing ring, dark machinery & cables (1 draw call)
    const accent = makeBuilder();  // Glazed operator cab & red aviation warning lights (1 draw call)

    const yMain = 0xd9a11e;        // Iconic Titan Clydebank ochre-yellow
    const yBright = 0xe3b02c;      // Sunlit upper chords
    const yShade = 0xb88416;       // Inner lattice bracing
    const conc = 0x8a8c88;
    const concDark = 0x676b69;
    const darkSteel = 0x2d3238;
    const houseGrey = 0x525960;
    const cableCol = 0x202428;
    const hookYellow = 0xe5ae1c;
    const glassCol = 0x8bb6cc;
    const beaconRed = 0xff2020;

    // A. Concrete quay plinth & 4 corner pier footings (grounded down to y = -7 m so it never floats)
    heavy.box(19.5, 8.8, 19.5, conc, 0, -2.6, 0);
    heavy.box(20.2, 0.45, 20.2, concDark, 0, 1.95, 0);
    // Quay-edge mooring bollards
    for (const [bx, bz] of [[-8.6, 8.6], [0, 8.6], [8.6, 8.6], [-8.6, -8.6], [8.6, -8.6]]) {
      heavy.cyl(0.22, 0.28, 0.72, 8, darkSteel, bx, 2.5, bz);
    }

    const baseY = 2.1;
    const topY = 46.5;
    const H = topY - baseY;
    const bHalf = 6.8;  // 13.6 m square base
    const tHalf = 4.6;  // 9.2 m square top

    // Corner concrete plinths under the 4 tower legs
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        heavy.box(2.8, 2.4, 2.8, concDark, sx * bHalf, baseY + 0.3, sz * bHalf);
        heavy.box(2.2, 0.4, 2.2, darkSteel, sx * bHalf, baseY + 1.6, sz * bHalf);
      }
    }

    // B. Four-legged tapered steel lattice tower pier (5 tiers with full X-bracing on all 4 faces)
    const tiers = 5;
    const cornerAt = (tierIdx, sx, sz) => {
      const f = tierIdx / tiers;
      const half = bHalf + (tHalf - bHalf) * f;
      return [sx * half, baseY + 1.6 + (H - 1.6) * f, sz * half];
    };

    // 4 main corner box-girder legs
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p0 = cornerAt(0, sx, sz);
        const p1 = cornerAt(tiers, sx, sz);
        steel.strut(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.92, yMain);
      }
    }

    // Horizontal ring beams & full X-bracing on all 4 faces for every tier
    const faces = [
      [[-1, -1], [1, -1]],
      [[1, -1], [1, 1]],
      [[1, 1], [-1, 1]],
      [[-1, 1], [-1, -1]]
    ];
    for (let k = 0; k < tiers; k++) {
      for (const [cA, cB] of faces) {
        const a0 = cornerAt(k, cA[0], cA[1]);
        const b0 = cornerAt(k, cB[0], cB[1]);
        const a1 = cornerAt(k + 1, cA[0], cA[1]);
        const b1 = cornerAt(k + 1, cB[0], cB[1]);
        // Horizontal girder at top of tier
        steel.strut(a1[0], a1[1], a1[2], b1[0], b1[1], b1[2], 0.52, yMain);
        // X-bracing diagonals
        steel.strut(a0[0], a0[1], a0[2], b1[0], b1[1], b1[2], 0.34, yShade);
        steel.strut(b0[0], b0[1], b0[2], a1[0], a1[1], a1[2], 0.34, yShade);
      }
    }

    // Central visitor/service lift & stair shaft running up the core of the tower
    const shaftH = H - 2.0;
    for (const [sx, sz] of [[-1.15, -1.15], [1.15, -1.15], [1.15, 1.15], [-1.15, 1.15]]) {
      steel.box(0.24, shaftH, 0.24, yShade, sx, baseY + 1.6 + shaftH * 0.5, sz);
    }
    heavy.box(1.9, shaftH - 1.0, 1.9, darkSteel, 0, baseY + 1.6 + shaftH * 0.5, 0);

    // C. Circular Slewing Ring / Roller Path + Machinery House + Operator Cab
    heavy.cyl(6.2, 6.4, 1.7, 16, darkSteel, 0, topY + 0.85, 0);
    steel.cyl(6.45, 6.45, 0.38, 16, yMain, 0, topY + 1.75, 0);
    // Turntable deck platform
    heavy.box(13.2, 0.65, 11.4, darkSteel, -1.0, topY + 2.15, 0);

    // Machinery house cabin sitting on the slewing ring
    const jibBaseY = topY + 2.5;
    heavy.box(12.8, 5.4, 7.6, houseGrey, -6.5, jibBaseY + 3.0, 0);
    heavy.box(13.2, 0.45, 8.0, darkSteel, -6.5, jibBaseY + 5.85, 0);
    // Side window band on machinery house
    accent.box(9.0, 1.2, 7.72, glassCol, -6.5, jibBaseY + 3.8, 0);

    // Underslung glass-fronted operator cab at the forward throat
    heavy.box(3.8, 3.2, 3.4, darkSteel, 5.2, jibBaseY - 1.9, 2.2);
    accent.box(3.4, 1.6, 3.55, glassCol, 5.5, jibBaseY - 1.6, 2.2);

    // D. Huge Horizontal Cantilever Jib (72 m total: x = -26 m rear counter-jib to x = +46 m forward boom)
    const jibZ = 2.45; // half-width of the twin truss planes (4.9 m wide)
    const bays = [
      [-26, 4.6], [-19, 5.6], [-12, 7.0], [-5, 8.6], [0, 9.2],
      [6, 8.8], [13, 7.6], [20, 6.4], [27, 5.3], [34, 4.2], [40, 3.4], [46, 2.7]
    ];

    for (let i = 0; i < bays.length; i++) {
      const [bx, bh] = bays[i];
      const ty = jibBaseY + bh;
      // Vertical posts & top/bottom cross-beams across Z
      for (const sz of [-jibZ, jibZ]) {
        steel.strut(bx, jibBaseY, sz, bx, ty, sz, 0.42, yMain);
      }
      steel.strut(bx, jibBaseY, -jibZ, bx, jibBaseY, jibZ, 0.44, yShade);
      steel.strut(bx, ty, -jibZ, bx, ty, jibZ, 0.36, yBright);

      if (i < bays.length - 1) {
        const [nx, nh] = bays[i + 1];
        const nty = jibBaseY + nh;
        for (const sz of [-jibZ, jibZ]) {
          // Bottom chord
          steel.strut(bx, jibBaseY, sz, nx, jibBaseY, sz, 0.56, yMain);
          // Top tapered chord
          steel.strut(bx, ty, sz, nx, nty, sz, 0.50, yBright);
          // Diagonal web truss member (alternating Warren pattern)
          if (i % 2 === 0) {
            steel.strut(bx, jibBaseY, sz, nx, nty, sz, 0.30, yShade);
          } else {
            steel.strut(bx, ty, sz, nx, jibBaseY, sz, 0.30, yShade);
          }
        }
        // Top lateral wind bracing diagonal
        steel.strut(bx, ty, -jibZ, nx, nty, jibZ, 0.22, yShade);
      }
    }

    // Rear concrete ballast / counterweight block slung under counter-jib
    heavy.box(7.2, 5.6, 6.4, concDark, -23.0, jibBaseY + 0.6, 0);
    heavy.box(7.4, 0.5, 6.6, darkSteel, -23.0, jibBaseY + 3.4, 0);

    // Overhead trolley rails & travelling jigger trolley carriage at x = +26 m
    const tx = 26.0;
    for (const rz of [-1.7, 1.7]) {
      heavy.box(46.0, 0.22, 0.22, darkSteel, 21.0, jibBaseY - 0.28, rz);
    }
    heavy.box(4.4, 1.3, 4.2, darkSteel, tx, jibBaseY - 0.9, 0);
    steel.box(4.6, 0.35, 4.4, yBright, tx, jibBaseY - 0.15, 0);

    // Four taut hoist cables dropping ~22 m to the giant pulley block & forged crane hook
    const hookY = jibBaseY - 23.0;
    const cableLen = jibBaseY - 1.5 - hookY;
    for (const [cx, cz] of [[-0.55, -0.45], [0.55, -0.45], [-0.55, 0.45], [0.55, 0.45]]) {
      heavy.cyl(0.045, 0.045, cableLen, 6, cableCol, tx + cx, hookY + cableLen * 0.5, cz);
    }
    // Pulley sheave block (yellow & dark stripes)
    steel.box(1.65, 2.2, 1.35, hookYellow, tx, hookY, 0);
    heavy.box(1.70, 0.35, 1.40, darkSteel, tx, hookY + 0.45, 0);
    heavy.box(1.70, 0.35, 1.40, darkSteel, tx, hookY - 0.45, 0);
    // Forged steel crane hook below block
    heavy.cyl(0.24, 0.24, 1.2, 8, darkSteel, tx, hookY - 1.55, 0);
    heavy.box(0.36, 0.42, 1.35, darkSteel, tx, hookY - 2.35, 0.35);
    heavy.box(0.36, 1.05, 0.38, darkSteel, tx, hookY - 1.95, 0.88);

    // Twin red aviation warning beacons at apex (x=0) and forward boom tip (x=46)
    heavy.cyl(0.06, 0.08, 1.8, 6, darkSteel, 0, jibBaseY + 10.1, 0);
    accent.sphere(0.42, 10, 8, beaconRed, 0, jibBaseY + 11.15, 0);
    heavy.cyl(0.05, 0.07, 1.4, 6, darkSteel, 46, jibBaseY + 3.4, 0);
    accent.sphere(0.36, 10, 8, beaconRed, 46, jibBaseY + 4.25, 0);

    const matSteel = new THREE.MeshLambertMaterial({ vertexColors: true });
    const matHeavy = new THREE.MeshLambertMaterial({ vertexColors: true });
    const matAccent = new THREE.MeshBasicMaterial({ vertexColors: true });

    const mSteel = new THREE.Mesh(steel.build(), matSteel);
    const mHeavy = new THREE.Mesh(heavy.build(), matHeavy);
    const mAccent = new THREE.Mesh(accent.build(), matAccent);
    for (const m of [mSteel, mHeavy, mAccent]) {
      m.castShadow = false;
      m.receiveShadow = false;
      m.frustumCulled = false;
      m.__mcSkip = 1;
      m.userData.mcRole = 'none';
      grp.add(m);
    }

    grp.userData.__dcK = 3;
    grp.userData.__dcR = 1e9;
    return grp;
  }

  // ---- Coordinate & road snapping helpers ----
  function llToXZ(G, lat, lon) {
    const m = G._map;
    if (!m || !m.bbox) return null;
    const bb = m.bbox;
    const spanX = (m.NX || 3712) * 4;
    const spanZ = (m.NZ || 2432) * 4;
    return [
      (lon - bb[1]) / (bb[3] - bb[1]) * spanX,
      (bb[2] - lat) / (bb[2] - bb[0]) * spanZ
    ];
  }

  // Find nearest road segment in G._roads to (x, z), returning centreline point, tangent (ux, uz), normal (nx, nz), half-width hw
  function snapToRoad(G, x, z, maxDist) {
    const R = G._roads;
    if (!R || !R.ways) return null;
    const ways = R.ways;
    const lim = maxDist || 35;
    let best = null;
    let bestD = lim;
    for (let wi = 0; wi < ways.length; wi++) {
      const w = ways[wi];
      const bb = w.bb;
      if (!bb || bb[0] > x + lim || bb[2] < x - lim || bb[1] > z + lim || bb[3] < z - lim) continue;
      if (!(w.hw >= 2.2 && w.hw <= 12)) continue;
      const P = w.pts;
      const n = w.n || (P.length >> 1);
      for (let i = 0; i < n - 1; i++) {
        const ax = P[i * 2], az = P[i * 2 + 1], bx = P[i * 2 + 2], bz = P[i * 2 + 3];
        const dx = bx - ax, dz = bz - az;
        const L2 = dx * dx + dz * dz;
        if (L2 < 1) continue;
        let t = ((x - ax) * dx + (z - az) * dz) / L2;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const cx = ax + dx * t, cz = az + dz * t;
        const d = Math.hypot(x - cx, z - cz);
        if (d < bestD) {
          const L = Math.sqrt(L2);
          const ux = dx / L, uz = dz / L;
          bestD = d;
          best = { cx, cz, ux, uz, nx: -uz, nz: ux, hw: w.hw, d };
        }
      }
    }
    return best;
  }

  // ---- Real Clydebank / Dalmuir prop locations (lat, lon, side preference +1/-1) ----
  // Strictly inside Frankie's core Clydebank map (Dalmuir, Clydebank Centre, Mountblow, Duntocher, Hardgate, Faifley)
  // Zero overlap with Dalmuir Court towers!
  const SPT_BUS_STOPS = [
    // Dumbarton Road (A814) through Dalmuir & Clydebank Centre
    [55.91165, -4.43010,  1],
    [55.91130, -4.42552,  1],
    [55.91080, -4.42855,  1],
    [55.91015, -4.42580,  1],
    [55.90880, -4.42220, -1],
    [55.90690, -4.41840,  1],
    [55.90460, -4.41390, -1],
    [55.90230, -4.40960,  1],
    [55.90090, -4.40710, -1], // Clydebank Town Hall
    [55.89980, -4.40460,  1], // Glasgow Road / College
    // Kilbowie Road & Clydebank Shopping Centre / Chalmers St
    [55.90270, -4.40480,  1],
    [55.90480, -4.40520, -1],
    [55.90760, -4.40480,  1],
    [55.91040, -4.40450, -1], // Kilbowie Roundabout
    // Mountblow, Duntocher, Hardgate, Faifley
    [55.91820, -4.42380,  1],
    [55.92690, -4.41520, -1], // Duntocher
    [55.92660, -4.40240,  1], // Hardgate
    [55.92480, -4.39180, -1]  // Faifley
  ];

  const ZEBRA_LOCS = [
    // Real Dalmuir & Clydebank pedestrian crossings
    [55.911756, -4.430713], // Dalmuir Dumbarton Rd west
    [55.911339, -4.425297], // Dalmuir Dumbarton Rd / Station
    [55.910901, -4.429059], // Dalmuir Square
    [55.909945, -4.426569], // Dalmuir east
    [55.902550, -4.405100], // Clydebank Shopping Centre / Chalmers St
    [55.901150, -4.407650], // Clydebank Town Hall / Dumbarton Rd
    [55.899400, -4.404800], // Queen's Quay / West College Scotland
    [55.918600, -4.423500], // Mountblow Road
    [55.927300, -4.414900], // Duntocher Cross
    [55.926800, -4.402100]  // Hardgate Cross
  ];

  const POST_BOX_LOCS = [
    [55.91138, -4.42512, -1], // Dalmuir Station approach
    [55.91095, -4.42880, -1], // Dalmuir Dumbarton Rd
    [55.90975, -4.42590,  1], // Dalmuir east
    [55.90580, -4.41650, -1], // Dumbarton Rd mid
    [55.90240, -4.40550,  1], // Clydebank Mall
    [55.90105, -4.40785, -1], // Clydebank Town Hall
    [55.89960, -4.40520,  1], // Queen's Quay / College
    [55.90780, -4.40510, -1], // Kilbowie Rd
    [55.91840, -4.42410,  1], // Mountblow
    [55.92710, -4.41530, -1], // Duntocher
    [55.92650, -4.40180,  1], // Hardgate
    [55.92470, -4.39210, -1]  // Faifley
  ];

  // ---- Real ground height ----
  // G.heightAt() returns 0 until the terrain height data is loaded, and the cube ground (window.__cubeGround) is the surface the
  // player actually stands on. Sample the cube ground when it is ready, otherwise G.heightAt, and treat "not loaded yet" as null.
  function groundY(G, x, z) {
    let y = null;
    try {
      const C = W.__cubeGround;
      if (C && C.ready && !C.disabled && typeof C.heightAt === 'function') { const v = C.heightAt(x, z); if (Number.isFinite(v)) y = v; }
    } catch (_) {}
    if (y === null) { try { const v = G.heightAt(x, z); if (Number.isFinite(v)) y = v; } catch (_) {} }
    return y;
  }
  const PROBE = [[1913.9, 2619.3], [2010.2, 2686.2], [3108.7, 3835.6], [3052.5, 4234.7], [1775.4, 2734.9]];
  function groundLoaded(G) {
    if (!G || !G.heightAt) return false;
    const C = W.__cubeGround;
    if (C && !C.disabled && !C.ready) return false;          // cube ground still loading
    let good = 0;
    for (const [x, z] of PROBE) { const y = groundY(G, x, z); if (y !== null && y > 0.5) good++; }
    return good >= 3;
  }
  // registry of placements so every instance can be re-seated whenever the ground changes
  const REG = [];            // { im, list: [{x, z, lift}] }
  let zebra = null;          // { mesh, anchors: [{x, z, lift, gy}], idx, anchorY }
  let titanGrp = null, titanXZ = null;

  function sy0(sn, hAt) { return hAt(sn.cx, sn.cz); }

  // ---- Build & place all curated Clydebank props + Titan Crane ----
  let builtRoot = null;
  let ukLampGeoX = null;
  let ukLampGeoZ = null;
  let sptShelterGeoNoPole = null;
  let royalMailGeo = null;
  let bollardGeo = null;

  function ensureSharedGeos() {
    if (!ukLampGeoX) ukLampGeoX = buildUKLampGeo(false);
    if (!ukLampGeoZ) ukLampGeoZ = buildUKLampGeo(true);
    if (!sptShelterGeoNoPole) sptShelterGeoNoPole = buildSPTBusShelterGeo(false);
    if (!royalMailGeo) royalMailGeo = buildRoyalMailBoxGeo();
    if (!bollardGeo) bollardGeo = buildStreetBollardGeo();
  }

  // Upgrade geometry ONLY on mzProps340 (leaves all X/Z matrices & Earth Accuracy pavement shifts untouched!)
  function upgradeExistingPropMeshes() {
    if (typeof scene === 'undefined' || !scene) return;
    ensureSharedGeos();

    const mzGrp = scene.getObjectByName('mzProps340');
    if (mzGrp) {
      const swapMap = [
        ['mzP_prop_lamp_post', ukLampGeoX, 'lamp_post'],
        ['mzP_prop_bus_shelter', sptShelterGeoNoPole, 'bus_shelter'],
        ['mzP_prop_post_box', royalMailGeo, 'post_box'],
        ['mzP_prop_bollard', bollardGeo, 'bollard']
      ];
      for (const [nm, newGeo, tag] of swapMap) {
        const im = mzGrp.getObjectByName(nm);
        if (im && im.isInstancedMesh && im.geometry !== newGeo) {
          im.geometry = newGeo;
          if (tag === 'lamp_post') CP.swappedLamps = true;
          if (CP.swappedProps.indexOf(tag) === -1) CP.swappedProps.push(tag);
        }
      }
    }

    // Also upgrade G._propKit.light if active (when ?noMzProps=1 is set)
    const G = W.__gta1524;
    if (G && G._propKit && G._propKit.light && G._propKit.light !== ukLampGeoZ) {
      G._propKit.light = ukLampGeoZ;
      CP.swappedLamps = true;
    }
  }

  // Hide old blocky TitanCrane group so 0 old meshes draw in the same spot
  function hideOldTitanCrane() {
    if (typeof scene === 'undefined' || !scene) return;
    scene.traverse(function (o) {
      if (o && o.name === 'TitanCrane' && o !== builtRoot) {
        if (o.visible) o.visible = false;
        o.traverse(function (c) {
          if (c.layers && c.layers.mask !== 0) c.layers.mask = 0;
        });
        CP.hiddenOldTitan = true;
      }
    });
  }

  function buildAll(G) {
    if (builtRoot || typeof scene === 'undefined' || !scene || !G || !G._map || !G._roads || !G.heightAt) return;
    if (!groundLoaded(G)) { CP.waitingForGround = (CP.waitingForGround || 0) + 1; return; }
    ensureSharedGeos();

    const root = new THREE.Group();
    root.name = 'clydebankPropsRoot';
    root.userData.__dcR = 1e9;

    const hAt = function (x, z) {
      const y = groundY(G, x, z);
      return y === null ? 0 : y;
    };

    // ---- Part B: Hero Clydebank Titan Crane ----
    const titanPos = (G.titan && Number.isFinite(G.titan.x))
      ? [G.titan.x, G.titan.z]
      : llToXZ(G, 55.89741, -4.4086);
    if (titanPos) {
      const tx = titanPos[0], tz = titanPos[1];
      const tyRaw = hAt(tx, tz);
      const ty = Math.max(tyRaw, 2.5); // Keep quay plinth cleanly above Clyde water level
      titanGrp = buildHeroTitanCraneGroup(tx, ty, tz);
      titanXZ = [tx, tz];
      titanGrp.traverse(function (o) { o.frustumCulled = false; o.userData.__dcR = 1e9; o.userData.__dcK = 1; });
      root.add(titanGrp);
      CP.titan = { x: Math.round(tx * 10) / 10, y: Math.round(ty * 10) / 10, z: Math.round(tz * 10) / 10 };
    }

    // ---- Part A: Curated Authentic Clydebank Street Props (InstancedMesh = 1 draw call per type) ----
    const dummy = new THREE.Object3D();
    const shelterMats = [];
    const belishaMats = [];
    const postBoxMats = [];
    const binMats = [];
    const bollardMats = [];
    const zebraBuilder = makeBuilder(); // All zebra road stripes merged into 1 draw call!
    zebraBuilder.startTrack();
    const zebraAnchors = [];
    const shelterSpots = [], belishaSpots = [], postBoxSpots = [], binSpots = [], bollardSpots = [];

    // 1. SPT Bus Shelters + Poles (+ nearby West Dunbartonshire litter bin)
    for (const [lat, lon, side] of SPT_BUS_STOPS) {
      const p = llToXZ(G, lat, lon);
      if (!p) continue;
      const sn = snapToRoad(G, p[0], p[1], 45);
      if (!sn) continue;
      const off = sn.hw + 1.55;
      const x = sn.cx + sn.nx * off * side;
      const z = sn.cz + sn.nz * off * side;
      const yaw = side > 0 ? Math.atan2(-sn.nx, -sn.nz) : Math.atan2(sn.nx, sn.nz);
      dummy.position.set(x, hAt(x, z), z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      shelterMats.push(dummy.matrix.clone()); shelterSpots.push({ x, z, lift: 0 });

      // Companion West Dunbartonshire litter bin 2.7 m along pavement beside bus stop
      const bx = x - sn.ux * 2.7 * side;
      const bz = z - sn.uz * 2.7 * side;
      dummy.position.set(bx, hAt(bx, bz), bz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      binMats.push(dummy.matrix.clone()); binSpots.push({ x: bx, z: bz, lift: 0 });
    }

    // 2. UK Belisha Beacon Zebra Crossings + flanking pavement bollards
    let zebraCount = 0;
    for (const [lat, lon] of ZEBRA_LOCS) {
      const p = llToXZ(G, lat, lon);
      if (!p) continue;
      const sn = snapToRoad(G, p[0], p[1], 40);
      if (!sn) continue;
      zebraCount++;

      // Two Belisha beacons on opposite kerb edges
      for (const side of [1, -1]) {
        const off = sn.hw + 0.65;
        const bx = sn.cx + sn.nx * off * side;
        const bz = sn.cz + sn.nz * off * side;
        dummy.position.set(bx, hAt(bx, bz), bz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        belishaMats.push(dummy.matrix.clone()); belishaSpots.push({ x: bx, z: bz, lift: 0 });

        // 2 flanking reflective pavement bollards on each side of the crossing kerb
        for (const along of [-2.4, 2.4]) {
          const px = bx + sn.ux * along;
          const pz = bz + sn.uz * along;
          dummy.position.set(px, hAt(px, pz), pz);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          bollardMats.push(dummy.matrix.clone()); bollardSpots.push({ x: px, z: pz, lift: 0 });
        }
      }

      // Crisp white zebra road stripes across carriageway (flush +0.08 m above tarmac, no z-fighting)
      const roadAngle = Math.atan2(sn.ux, sn.uz); // +Z along road tangent, +X across road normal
      const fullW = Math.max(4.6, sn.hw * 1.92);
      const stripeCount = Math.max(4, Math.round(fullW / 1.05));
      const step = fullW / stripeCount;
      for (let s = 0; s < stripeCount; s++) {
        const frac = -fullW * 0.5 + (s + 0.5) * step;
        const sx = sn.cx + sn.nx * frac;
        const sz = sn.cz + sn.nz * frac;
        const sy = hAt(sn.cx, sn.cz) + 0.08;
        zebraBuilder.setAnchor(zebraAnchors.length); zebraAnchors.push({ x: sn.cx, z: sn.cz, lift: 0.08, gy: hAt(sn.cx, sn.cz) });
        // White stripe (0.50 m wide x 2.85 m long along road)
        zebraBuilder.box(0.50, 0.03, 2.85, 0xf2f4f6, sx, sy, sz, 0, roadAngle, 0);
      }
      // Subtle approach kerb studs
      for (const along of [-2.1, 2.1]) {
        for (let s = -2; s <= 2; s++) {
          const frac = s * (fullW * 0.19);
          const sx = sn.cx + sn.nx * frac + sn.ux * along;
          const sz = sn.cz + sn.nz * frac + sn.uz * along;
          zebraBuilder.setAnchor(zebraAnchors.length); zebraAnchors.push({ x: sn.cx, z: sn.cz, lift: 0.085, gy: hAt(sn.cx, sn.cz) });
          zebraBuilder.box(0.14, 0.035, 0.14, 0xe8ecf0, sx, sy0(sn, hAt) + 0.085, sz, 0, roadAngle, 0);
        }
      }
    }

    // 3. Royal Mail Red Post Boxes (+ extra West Dunbartonshire litter bins nearby)
    for (const [lat, lon, side] of POST_BOX_LOCS) {
      const p = llToXZ(G, lat, lon);
      if (!p) continue;
      const sn = snapToRoad(G, p[0], p[1], 40);
      if (!sn) continue;
      const off = sn.hw + 1.15;
      const x = sn.cx + sn.nx * off * side;
      const z = sn.cz + sn.nz * off * side;
      const yaw = side > 0 ? Math.atan2(-sn.nx, -sn.nz) : Math.atan2(sn.nx, sn.nz);
      dummy.position.set(x, hAt(x, z), z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postBoxMats.push(dummy.matrix.clone()); postBoxSpots.push({ x, z, lift: 0 });

      // Litter bin 2.2 m down the pavement
      const bx = x + sn.ux * 2.2;
      const bz = z + sn.uz * 2.2;
      dummy.position.set(bx, hAt(bx, bz), bz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      binMats.push(dummy.matrix.clone()); binSpots.push({ x: bx, z: bz, lift: 0 });
    }

    // Helper to create an InstancedMesh from a list of matrices
    const lambert = new THREE.MeshLambertMaterial({ vertexColors: true });
    const beaconMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const stripeMat = new THREE.MeshLambertMaterial({
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });

    function addInstanced(name, geo, mat, mats, spots) {
      if (!mats.length) return null;
      const im = new THREE.InstancedMesh(geo, mat, mats.length);
      im.name = name;
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      im.castShadow = false;
      im.receiveShadow = false;
      im.__mcSkip = 1;
      im.userData.mcRole = 'none';
      im.matrixAutoUpdate = false;
      im.userData.__dcR = 1e9; im.userData.__dcK = 1;
      im.computeBoundingSphere && im.computeBoundingSphere();
      root.add(im);
      if (spots) REG.push({ im, list: spots });
      return im;
    }

    addInstanced('cb_spt_shelters', buildSPTBusShelterGeo(true), lambert, shelterMats, shelterSpots);
    addInstanced('cb_belisha_poles', buildBelishaPoleGeo(), lambert, belishaMats, belishaSpots);
    addInstanced('cb_belisha_globes', buildBelishaGlobeGeo(), beaconMat, belishaMats, belishaSpots);
    addInstanced('cb_post_boxes', royalMailGeo, lambert, postBoxMats, postBoxSpots);
    addInstanced('cb_council_bins', buildCouncilBinGeo(), lambert, binMats, binSpots);
    addInstanced('cb_bollards', bollardGeo, lambert, bollardMats, bollardSpots);

    if (zebraCount > 0) {
      const zGeo = zebraBuilder.build();
      const zMesh = new THREE.Mesh(zGeo, stripeMat);
      const tr = zebraBuilder.track();
      zebra = { mesh: zMesh, anchors: zebraAnchors, idx: tr.idx, anchorY: tr.anchorY };
      zMesh.name = 'cb_zebra_stripes';
      zMesh.frustumCulled = false;
      zMesh.castShadow = false;
      zMesh.receiveShadow = false;
      zMesh.__mcSkip = 1;
      zMesh.userData.mcRole = 'none';
      zMesh.userData.__dcR = 1e9; zMesh.userData.__dcK = 1;
      root.add(zMesh);
    }

    // Count draw calls & triangles
    let dc = 0, tris = 0;
    root.traverse(function (o) {
      if (o.isMesh && o.geometry) {
        dc++;
        const posAttr = o.geometry.attributes.position;
        const idx = o.geometry.index;
        const baseTris = idx ? (idx.count / 3) : (posAttr ? posAttr.count / 3 : 0);
        const mult = o.isInstancedMesh ? o.count : 1;
        tris += Math.round(baseTris * mult);
      }
    });

    root.userData.__dcK = root.children.length;
    root.userData.__dcR = 1e9;
    scene.add(root);
    seatAll(G, true);
    builtRoot = root;

    CP.counts.busShelters = shelterMats.length;
    CP.counts.zebraCrossings = zebraCount;
    CP.counts.belishaBeacons = belishaMats.length;
    CP.counts.postBoxes = postBoxMats.length;
    CP.counts.litterBins = binMats.length;
    CP.counts.bollards = bollardMats.length;
    CP.drawCalls = dc;
    CP.triangles = tris;
    CP.ready = true;
  }

  // ---- Seat every prop + the Titan Crane on the real ground (runs at build and whenever the ground changes) ----
  const _m = () => new THREE.Matrix4();
  function seatAll(G, force) {
    if (!builtRoot) return;
    let moved = 0, worst = 0;
    const M = new THREE.Matrix4();
    for (const r of REG) {
      let dirty = false;
      for (let i = 0; i < r.list.length; i++) {
        const sp = r.list[i];
        const gy = groundY(G, sp.x, sp.z);
        if (gy === null) continue;
        r.im.getMatrixAt(i, M);
        const want = gy + sp.lift;
        if (force || Math.abs(M.elements[13] - want) > 0.01) { M.elements[13] = want; r.im.setMatrixAt(i, M); dirty = true; moved++; }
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
        an.gy = gy; dirty = true; moved++;
      }
      if (dirty) { zebra.mesh.geometry.attributes.position.needsUpdate = true; zebra.mesh.geometry.computeBoundingSphere(); zebra.mesh.geometry.computeBoundingBox(); }
    }
    if (titanGrp && titanXZ) {
      const gy = groundY(G, titanXZ[0], titanXZ[1]);
      if (gy !== null) {
        const want = Math.max(gy, 2.5);
        if (force || Math.abs(titanGrp.position.y - want) > 0.01) { titanGrp.position.y = want; moved++; }
        CP.titan = { x: Math.round(titanXZ[0] * 10) / 10, y: Math.round(titanGrp.position.y * 10) / 10, z: Math.round(titanXZ[1] * 10) / 10 };
      }
    }
    root_keepCull();
    CP.reseats = (CP.reseats || 0) + (moved ? 1 : 0);
    CP.lastSeatMoved = moved;
  }
  function root_keepCull() {
    if (!builtRoot) return;
    builtRoot.visible = true;
    builtRoot.userData.__dcR = 1e9; builtRoot.userData.__dcK = builtRoot.children.length;
    if (builtRoot.parent !== scene && typeof scene !== 'undefined' && scene) scene.add(builtRoot);
  }
  // proof helper for tests: every placed instance with its placed Y and the real ground Y
  CP.audit = function () {
    const G = W.__gta1524, out = [], M = new THREE.Matrix4();
    if (!builtRoot || !G) return out;
    builtRoot.updateMatrixWorld(true);
    for (const r of REG) for (let i = 0; i < r.list.length; i++) {
      r.im.getMatrixAt(i, M); M.premultiply(r.im.matrixWorld);
      const x = M.elements[12], y = M.elements[13], z = M.elements[14];
      out.push({ name: r.im.name, x: +x.toFixed(1), y: +y.toFixed(2), z: +z.toFixed(1), ground: groundY(G, x, z) });
    }
    if (zebra) {
      const arr = zebra.mesh.geometry.attributes.position.array;
      zebra.anchors.forEach((an, a) => {
        let mn = 1e9; for (let v = 0; v < zebra.idx.length; v++) if (zebra.idx[v] === a) mn = Math.min(mn, arr[v * 3 + 1]);
        out.push({ name: 'cb_zebra_stripes', x: +an.x.toFixed(1), y: +(mn + 0.015).toFixed(2), z: +an.z.toFixed(1), ground: groundY(G, an.x, an.z), lift: an.lift, stripeBottom: +mn.toFixed(2) });
      });
    }
    if (titanGrp) out.push({ name: 'clydebankTitanCrane', x: titanGrp.position.x, y: +titanGrp.position.y.toFixed(2), z: titanGrp.position.z, ground: groundY(G, titanGrp.position.x, titanGrp.position.z) });
    return out;
  };

  // ---- Lightweight lifecycle hook (waits for scene + G._map + G._roads + G.heightAt) ----
  function tick() {
    try {
      if (W.__noClydebankProps) return;
      if (typeof THREE === 'undefined' || typeof scene === 'undefined' || !scene) return;
      const G = W.__gta1524;
      if (!G || !G._map || !G._roads || !G.heightAt) return;

      if (!builtRoot) buildAll(G);
      if (builtRoot) seatAll(G, false);
      upgradeExistingPropMeshes();
      hideOldTitanCrane();
    } catch (e) {
      CP.err = String((e && e.stack) || e).slice(0, 300);
    }
  }

  // Run fast during boot, then gently keep old TitanCrane hidden / mzProps340 geometry synced
  let ticks = 0;
  const iv = setInterval(function () {
    tick();
    ticks++;
    if (CP.ready && CP.swappedLamps && CP.hiddenOldTitan && ticks > 20) {
      clearInterval(iv);
      // keep re-seating cheaply (a few hundred height lookups every 1.5 s) so late terrain / cube-ground loads never leave props buried
      setInterval(function () {
        if (!W.__noClydebankProps) {
          try { const G = W.__gta1524; if (builtRoot && G) seatAll(G, false); } catch (e) { CP.err = String(e).slice(0, 200); }
          upgradeExistingPropMeshes();
          hideOldTitanCrane();
        }
      }, 1500);
    }
  }, 400);

  CP.tick = tick;
})(window);
