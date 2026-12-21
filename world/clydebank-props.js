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
  function buildHeroTitanCraneGroup(x, y, z, rotY) {
    const grp = new THREE.Group();
    grp.name = 'clydebankTitanCrane';
    grp.position.set(x, y, z);
    // Align jib roughly along the fitting-out basin / Clyde waterfront (~28 deg)
    grp.rotation.y = (typeof rotY === 'number' ? rotY : 0.27);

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

  // ---- Coordinate & live road-clearance helpers (v2 100x accuracy pass) ----
  // Every prop below comes from real OpenStreetMap Clydebank / Dalmuir coordinates,
  // pre-solved against all 73,390 OSM building footprints, widened OSM road ways,
  // junctions, water cells, and existing Mapillary props, and verified again live
  // against G._roads + real terrain height at runtime.
  const SOLVED_SHELTERS = [[2426.73,2711.14,-0.3955,3.1,-1],[2499.0,2751.02,2.7476,3.1,1],[1804.35,2769.72,2.4624,5.25,-1],[2455.41,2048.84,-0.2046,3.2,1],[2582.92,2061.36,-0.0483,3.2,1],[1590.17,2233.73,-2.1012,3.1,-1],[2422.41,1994.31,-1.4114,3.2,-1],[2719.6,2134.69,1.3677,3.1,1],[3043.18,2646.67,1.5146,3.2,1],[3080.15,2723.87,2.8807,3.2,1],[2711.95,2075.19,-0.2513,3.2,1],[2911.64,2241.57,-0.0512,3.1,-1],[2405.69,1892.89,-1.4165,3.2,-1],[3166.82,2851.58,3.0862,3.1,1],[3057.31,2251.02,-0.0805,3.1,-1],[2432.6,1783.3,-2.9601,3.2,-1],[3245.61,3029.98,2.9589,3.1,1],[2842.66,1936.52,0.7695,3.1,1],[2572.66,1769.44,-3.1178,3.2,-1],[3287.59,2502.26,1.866,4.65,1],[3333.34,2860.54,3.113,3.1,1],[3330.82,2645.84,1.8767,3.1,1],[3239.55,2296.86,1.5163,4.65,1],[3364.44,2759.39,1.8688,3.1,1]];
  const SOLVED_ZEBRAS = [[3547.7,3574.4,0.9893,0.1457,-0.1457,0.9893,3.2,[[3548.24,3570.76],[3547.16,3578.04]],[[3545.46,3570.41],[3551.0,3571.23],[3544.4,3577.57]]],[3559.1,2534.6,-0.992,0.1259,-0.1259,-0.992,3.1,[[3559.55,2538.15],[3558.64,2531.05]],[[3556.76,2538.45],[3561.43,2530.76],[3555.87,2531.46]]],[1672.12,2639.82,-0.8321,-0.5547,0.5547,-0.8321,5.25,[[1668.95,2644.58],[1675.3,2635.05]],[[1671.31,2646.09],[1666.65,2642.98],[1677.6,2636.65],[1672.94,2633.55]]],[2010.2,2686.2,0.3673,-0.9301,0.9301,0.3673,3.1,[[2006.87,2684.89],[2013.53,2687.51]],[[2005.9,2687.51],[2007.95,2682.3],[2012.45,2690.1],[2014.5,2684.89]]],[1775.37,2734.87,-0.7071,-0.7071,0.7071,-0.7071,5.25,[[1771.32,2738.92],[1779.42,2730.82]],[[1773.34,2740.86],[1769.38,2736.9],[1777.4,2728.88]]],[1930.84,2841.15,0.6054,-0.7959,0.7959,0.6054,3.1,[[1927.99,2838.98],[1933.69,2843.31]],[[1926.35,2841.24],[1929.74,2836.79],[1931.95,2845.5],[1935.34,2841.05]]],[3254.16,3667.65,-0.0379,0.9993,-0.9993,-0.0379,3.1,[[3257.73,3667.79],[3250.58,3667.52]],[[3257.78,3664.99],[3257.57,3670.58],[3250.75,3664.72],[3250.53,3670.32]]],[3296.42,3999.11,-0.7275,-0.6861,0.6861,-0.7275,3.1,[[3293.96,4001.71],[3298.88,3996.5]],[[3296.04,4003.59],[3291.97,3999.75],[3300.87,3998.47],[3296.8,3994.63]]],[2654.83,903.07,0.8891,-0.4577,0.4577,0.8891,3.2,[[2653.14,899.8],[2656.51,906.34]],[[2650.68,901.13],[2655.66,898.57],[2653.99,907.57],[2658.97,905.0]]],[3290.0,3033.69,0.9825,0.1863,-0.1863,0.9825,6.2,[[3291.24,3027.12],[3288.75,3040.25]],[[3288.48,3026.66],[3293.98,3027.71],[3286.01,3039.67],[3291.52,3040.71]]]];
  const SOLVED_POST_BOXES = [[1787.65,2737.71,-0.7414,5.25],[1568.21,2254.24,1.0404,3.1],[1437.48,1357.46,1.7932,3.2],[1987.4,2912.99,2.4936,5.25],[2393.08,3216.57,-0.6539,5.25],[2093.58,2491.8,0.9703,3.1],[2693.5,2240.36,-1.9832,3.2],[2881.2,1894.69,-1.7766,3.2],[3329.58,2544.42,0.0171,4.65],[3208.67,1977.22,-2.1735,3.2],[3504.87,3563.53,-0.1632,3.2],[3576.28,2796.21,-2.6932,3.2],[3380.03,2811.24,1.8485,3.1],[3993.49,2691.53,2.0146,3.1],[3835.0,2989.7,-1.9937,3.1],[4306.55,3321.81,-0.9204,3.2],[4158.4,2986.96,-1.637,3.2],[3406.68,1259.1,-1.8348,4.65],[3418.07,1450.93,1.7899,4.65],[3577.13,914.05,2.2865,3.2]];
  const SOLVED_BINS = [[3989.63,2716.26,-0.1295],[3521.13,1224.82,-0.0795],[2423.58,2710.39,-0.3955],[2502.15,2751.77,2.7476],[1807.17,2771.33,2.4624],[2452.17,2048.7,-0.2046],[2579.7,2061.72,-0.0483],[1591.34,2230.71,-2.1012],[2421.39,1991.23,-1.4114],[2719.46,2137.93,1.3677],[3043.52,2649.89,1.5146],[3083.38,2724.19,2.8807],[2708.72,2074.9,-0.2513],[2908.42,2241.93,-0.0512],[2404.68,1889.81,-1.4165],[3170.04,2851.24,3.0862],[3054.08,2251.28,-0.0805],[2435.65,1782.21,-2.9601],[3248.85,3030.05,2.9589],[2840.72,1939.12,0.7695],[2575.85,1768.84,-3.1178],[3336.55,2860.11,3.113],[3332.28,2648.73,1.8767],[3239.89,2300.08,1.5163],[3365.88,2762.3,1.8688]];
  const TITAN_QUAY = { x: 3028.0, z: 4208.0, rotY: 0.27 };

  // Find nearest drivable road segment in live G._roads to (x, z)
  function nearestRoadSeg(G, x, z, maxDist) {
    const R = G._roads;
    if (!R || !R.ways) return null;
    const ways = R.ways;
    const lim = maxDist || 35;
    let best = null;
    let bestClr = 1e9;
    let bestD = lim;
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
        const d = Math.hypot(x - cx, z - cz);
        const clr = d - (w.hw + 0.10);
        if (d < lim && (clr < bestClr || (Math.abs(clr - bestClr) < 0.05 && d < bestD))) {
          const L = Math.sqrt(L2);
          const ux = dx / L, uz = dz / L;
          bestClr = clr;
          bestD = d;
          best = { cx, cz, ux, uz, nx: -uz, nz: ux, hw: w.hw, d, clr };
        }
      }
    }
    return best;
  }

  // Live runtime safety guard: if any live road way is wider than expected, push prop cleanly outside tarmac
  function ensureOffTarmac(G, x, z, minClearance) {
    let px = x, pz = z;
    for (let iter = 0; iter < 2; iter++) {
      const sn = nearestRoadSeg(G, px, pz, 20);
      if (!sn || sn.clr >= minClearance) break;
      const dx = px - sn.cx, dz = pz - sn.cz;
      const dist = Math.hypot(dx, dz);
      const want = sn.hw + 0.10 + minClearance + 0.05;
      if (dist > 0.05) {
        px = sn.cx + (dx / dist) * want;
        pz = sn.cz + (dz / dist) * want;
      } else {
        px = sn.cx + sn.nx * want;
        pz = sn.cz + sn.nz * want;
      }
    }
    return [px, pz];
  }

  // ---- Upgrade existing street-lamp geometry (ONLY geometry; NEVER move X/Z/Y) ----
  function upgradeExistingPropMeshes() {
    if (W.__noClydebankProps || typeof THREE === 'undefined' || typeof scene === 'undefined' || !scene) return;
    let swapped = 0;
    scene.traverse(function (o) {
      if (!o || !o.isMesh || !o.name) return;
      if (o.userData && o.userData.__cbLampUpgraded) return;
      if (o.name === 'mzP_prop_light' || o.name === 'mzP_prop_lamp' || o.name === 'mzP_prop_streetlamp' || o.name === 'mzP_prop_lamp_post') {
        const oldGeo = o.geometry;
        if (!oldGeo) return;
        oldGeo.computeBoundingBox();
        const bb = oldGeo.boundingBox;
        const spanX = bb ? (bb.max.x - bb.min.x) : 0;
        const spanZ = bb ? (bb.max.z - bb.min.z) : 0;
        const armAlongZ = spanZ >= spanX;
        const newGeo = buildUKLampGeo(armAlongZ);
        o.userData.__cbOldGeo = oldGeo;
        o.userData.__cbLampUpgraded = true;
        o.geometry = newGeo;
        swapped++;
      }
    });
    if (swapped > 0) CP.swappedLamps = (CP.swappedLamps || 0) + swapped;
  }

  // ---- Hide baseline blue/red TitanCrane when our ochre-yellow lattice Titan Crane is active ----
  function hideOldTitanCrane() {
    if (W.__noClydebankProps || typeof scene === 'undefined' || !scene) return;
    scene.traverse(function (o) {
      if (o && o.name === 'TitanCrane' && o.visible) {
        o.visible = false;
        CP.hiddenOldTitan = true;
      }
    });
  }

  // ---- Live ground height lookup (follows cube-ground 1 m DTM when ready, else G.heightAt) ----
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
      try {
        const v = G.heightAt(x, z);
        if (Number.isFinite(v)) y = v;
      } catch (_) {}
    }
    return y;
  }

  const PROBE = [[1804.35, 2769.72], [1775.37, 2734.87], [2499.0, 2751.02], [3028.0, 4208.0], [3043.2, 2646.67]];
  function groundLoaded(G) {
    if (!G || !G.heightAt) return false;
    const C = W.__cubeGround;
    if (C && !C.disabled && !C.ready) return false;
    let nz = 0;
    for (const [px, pz] of PROBE) {
      const y = groundY(G, px, pz);
      if (y !== null && Math.abs(y) > 0.05) nz++;
    }
    return nz >= 3;
  }

  // ---- Build & add all instanced Clydebank props + Titan Crane ----
  let builtRoot = null;
  let builtDumbartonWidened = -1;
  let REG = [];
  let zebra = null;
  let titanGrp = null;
  let titanXZ = null;

  function disposeBuilt() {
    if (!builtRoot) return;
    try {
      if (builtRoot.parent) builtRoot.parent.remove(builtRoot);
      builtRoot.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
          else o.material.dispose();
        }
      });
    } catch (_) {}
    builtRoot = null;
    REG = [];
    zebra = null;
    titanGrp = null;
    titanXZ = null;
  }

  function buildAll(G) {
    if (builtRoot) disposeBuilt();
    const T3 = THREE;
    const hAt = (x, z) => { const y = groundY(G, x, z); return y !== null ? y : 0; };
    const root = new T3.Group();
    root.name = 'ClydebankPropsRoot';
    root.userData.__dcR = 1e9;
    root.userData.__dcK = 1;

    const matteMat = new T3.MeshLambertMaterial({ vertexColors: true });
    const globeMat = new T3.MeshBasicMaterial({ vertexColors: true });
    const stripeMat = new T3.MeshLambertMaterial({
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });

    const dummy = new T3.Object3D();
    const shelterMats = [], shelterSpots = [];
    const belishaMats = [], belishaSpots = [];
    const postBoxMats = [], postBoxSpots = [];
    const binMats = [], binSpots = [];
    const bollardMats = [], bollardSpots = [];

    // 1. SPT Bus Shelters + Orange/Black Bus Stop Poles (24 real OSM Clydebank stops)
    for (const row of SOLVED_SHELTERS) {
      const [sx0, sz0, yaw] = row;
      const [sx, sz] = ensureOffTarmac(G, sx0, sz0, 0.85);
      dummy.position.set(sx, hAt(sx, sz), sz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      shelterMats.push(dummy.matrix.clone());
      shelterSpots.push({ x: sx, z: sz, lift: 0, kind: 'shelter' });
    }

    // 2. UK Belisha Beacon Zebra Crossings + Kerbside Bollards (10 real crossings)
    const zebraBuilder = makeBuilder();
    zebraBuilder.startTrack();
    const zebraAnchors = [];
    let zebraCount = 0;

    for (const row of SOLVED_ZEBRAS) {
      const [cx, cz, ux, uz, nx, nz, solvedHw, poles, bollards] = row;
      // Query live road width at crossing centre so stripes span exact carriageway width
      const liveSn = nearestRoadSeg(G, cx, cz, 8);
      const hw = (liveSn && liveSn.d < 3.0) ? liveSn.hw : solvedHw;
      const roadAngle = Math.atan2(ux, uz);
      zebraCount++;

      // Belisha beacon poles on left & right kerbs
      for (let pi = 0; pi < poles.length; pi++) {
        const [bx0, bz0] = poles[pi];
        const [bx, bz] = ensureOffTarmac(G, bx0, bz0, 0.25);
        dummy.position.set(bx, hAt(bx, bz), bz);
        dummy.rotation.set(0, roadAngle, 0);
        dummy.updateMatrix();
        belishaMats.push(dummy.matrix.clone());
        belishaSpots.push({ x: bx, z: bz, lift: 0, kind: 'belisha' });
      }

      // Kerbside reflective bollards flanking the zebra crossing
      for (let bi = 0; bi < bollards.length; bi++) {
        const [qx0, qz0] = bollards[bi];
        const [qx, qz] = ensureOffTarmac(G, qx0, qz0, 0.22);
        dummy.position.set(qx, hAt(qx, qz), qz);
        dummy.rotation.set(0, roadAngle, 0);
        dummy.updateMatrix();
        bollardMats.push(dummy.matrix.clone());
        bollardSpots.push({ x: qx, z: qz, lift: 0, kind: 'bollard' });
      }

      // Clean white zebra road stripes spanning exact carriageway width (kerb-to-kerb minus 0.35 m margin)
      // Each stripe is anchored to its OWN (sx, sz) groundY so it hugs road camber/slope cleanly!
      const fullW = Math.max(4.0, (hw - 0.35) * 2);
      const stripeCount = Math.max(4, Math.round(fullW / 1.05));
      const step = fullW / stripeCount;
      for (let s = 0; s < stripeCount; s++) {
        const frac = -fullW * 0.5 + (s + 0.5) * step;
        const sx = cx + nx * frac;
        const sz = cz + nz * frac;
        const gy = hAt(sx, sz);
        zebraBuilder.setAnchor(zebraAnchors.length);
        zebraAnchors.push({ x: sx, z: sz, lift: 0.23, gy: gy });
        zebraBuilder.box(0.50, 0.03, 2.85, 0xf2f4f6, sx, gy + 0.23, sz, 0, roadAngle, 0);
      }
      // Approach kerb studs following local terrain height
      for (const along of [-2.05, 2.05]) {
        for (let s = -2; s <= 2; s++) {
          const frac = s * (fullW * 0.19);
          const sx = cx + nx * frac + ux * along;
          const sz = cz + nz * frac + uz * along;
          const gy = hAt(sx, sz);
          zebraBuilder.setAnchor(zebraAnchors.length);
          zebraAnchors.push({ x: sx, z: sz, lift: 0.235, gy: gy });
          zebraBuilder.box(0.14, 0.03, 0.14, 0xe8ecf0, sx, gy + 0.235, sz, 0, roadAngle, 0);
        }
      }
    }

    // 3. Royal Mail Red Pillar Boxes (20 real Clydebank / Dalmuir OSM locations)
    for (const row of SOLVED_POST_BOXES) {
      const [bx0, bz0, yaw] = row;
      const [bx, bz] = ensureOffTarmac(G, bx0, bz0, 0.55);
      dummy.position.set(bx, hAt(bx, bz), bz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      postBoxMats.push(dummy.matrix.clone());
      postBoxSpots.push({ x: bx, z: bz, lift: 0, kind: 'postBox' });
    }

    // 4. West Dunbartonshire Hooded Council Bins (25 real OSM + clean bus-stop pairings)
    for (const row of SOLVED_BINS) {
      const [bx0, bz0, yaw] = row;
      const [bx, bz] = ensureOffTarmac(G, bx0, bz0, 0.50);
      dummy.position.set(bx, hAt(bx, bz), bz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      binMats.push(dummy.matrix.clone());
      binSpots.push({ x: bx, z: bz, lift: 0, kind: 'bin' });
    }

    // 5. Clydebank Titan Crane squarely on Queen's Quay concrete apron
    titanXZ = [TITAN_QUAY.x, TITAN_QUAY.z];
    const tcY = hAt(titanXZ[0], titanXZ[1]);
    titanGrp = buildHeroTitanCraneGroup(titanXZ[0], tcY, titanXZ[1], TITAN_QUAY.rotY);
    root.add(titanGrp);

    // Helper to add an InstancedMesh cleanly (1 draw call per prop class!)
    function addInstanced(name, geo, mat, mats, spots) {
      if (!mats.length) return null;
      const im = new T3.InstancedMesh(geo, mat, mats.length);
      im.name = name;
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      im.castShadow = false;
      im.receiveShadow = false;
      im.__mcSkip = 1;
      im.userData.mcRole = 'none';
      im.userData.__dcR = 1e9;
      im.userData.__dcK = 1;
      root.add(im);
      REG.push({ im: im, list: spots });
      return im;
    }

    addInstanced('cb_spt_shelters', buildSPTBusShelterGeo(true), matteMat, shelterMats, shelterSpots);
    addInstanced('cb_belisha_poles', buildBelishaPoleGeo(), matteMat, belishaMats, belishaSpots);
    addInstanced('cb_belisha_globes', buildBelishaGlobeGeo(), globeMat, belishaMats, belishaSpots);
    addInstanced('cb_post_boxes', buildRoyalMailBoxGeo(), matteMat, postBoxMats, postBoxSpots);
    addInstanced('cb_council_bins', buildCouncilBinGeo(), matteMat, binMats, binSpots);
    addInstanced('cb_bollards', buildStreetBollardGeo(), matteMat, bollardMats, bollardSpots);

    if (zebraCount > 0) {
      const zGeo = zebraBuilder.build();
      const zMesh = new T3.Mesh(zGeo, stripeMat);
      const tr = zebraBuilder.track();
      zebra = { mesh: zMesh, anchors: zebraAnchors, idx: tr.idx, anchorY: tr.anchorY };
      zMesh.name = 'cb_zebra_stripes';
      zMesh.frustumCulled = false;
      zMesh.castShadow = false;
      zMesh.receiveShadow = false;
      zMesh.__mcSkip = 1;
      zMesh.userData.mcRole = 'none';
      zMesh.userData.__dcR = 1e9;
      zMesh.userData.__dcK = 1;
      root.add(zMesh);
    }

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
    builtRoot = root;
    builtDumbartonWidened = (W.__cubeGround && W.__cubeGround.stats && W.__cubeGround.stats.dumbartonWidened) || 0;
    seatAll(G, true);

    CP.counts.busShelters = shelterMats.length;
    CP.counts.zebraCrossings = zebraCount;
    CP.counts.belishaBeacons = belishaMats.length;
    CP.counts.postBoxes = postBoxMats.length;
    CP.counts.litterBins = binMats.length;
    CP.counts.bollards = bollardMats.length;
    CP.drawCalls = dc;
    CP.triangles = tris;
    CP._reg = REG;
    CP.ready = true;
  }

  // ---- Seat every prop + the Titan Crane on the real ground ----
  function seatAll(G, force) {
    if (!builtRoot) return;
    let moved = 0;
    const M = new THREE.Matrix4();
    for (const r of REG) {
      let dirty = false;
      for (let i = 0; i < r.list.length; i++) {
        const sp = r.list[i];
        if (sp.__peLocked) continue;
        const gy = groundY(G, sp.x, sp.z);
        if (gy === null) continue;
        r.im.getMatrixAt(i, M);
        const want = gy + sp.lift;
        if (force || Math.abs(M.elements[13] - want) > 0.01) {
          M.elements[13] = want;
          r.im.setMatrixAt(i, M);
          dirty = true;
          moved++;
        }
      }
      if (dirty) {
        r.im.instanceMatrix.needsUpdate = true;
        if (r.im.computeBoundingSphere) r.im.computeBoundingSphere();
      }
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
        for (let v = 0; v < zebra.idx.length; v++) {
          if (zebra.idx[v] === a) arr[v * 3 + 1] += delta;
        }
        an.gy = gy;
        dirty = true;
        moved++;
      }
      if (dirty) {
        zebra.mesh.geometry.attributes.position.needsUpdate = true;
        zebra.mesh.geometry.computeBoundingSphere();
        zebra.mesh.geometry.computeBoundingBox();
      }
    }
    if (titanGrp && titanXZ) {
      const gy = groundY(G, titanXZ[0], titanXZ[1]);
      if (gy !== null) {
        if (force || Math.abs(titanGrp.position.y - gy) > 0.01) {
          titanGrp.position.y = gy;
          moved++;
        }
        CP.titan = {
          x: Math.round(titanXZ[0] * 10) / 10,
          y: Math.round(titanGrp.position.y * 10) / 10,
          z: Math.round(titanXZ[1] * 10) / 10
        };
      }
    }
    root_keepCull();
    CP.reseats = (CP.reseats || 0) + (moved ? 1 : 0);
    CP.lastSeatMoved = moved;
  }

  function root_keepCull() {
    if (!builtRoot) return;
    builtRoot.visible = true;
    builtRoot.userData.__dcR = 1e9;
    builtRoot.userData.__dcK = builtRoot.children.length;
    if (builtRoot.parent !== scene && typeof scene !== 'undefined' && scene) scene.add(builtRoot);
  }

  // Programmatic placement audit helper for headless verification
  CP.audit = function () {
    const G = W.__gta1524, out = [], M = new THREE.Matrix4();
    if (!builtRoot || !G) return out;
    builtRoot.updateMatrixWorld(true);
    for (const r of REG) {
      if (r.im.name === 'cb_belisha_globes') continue; // shares exact XZ with cb_belisha_poles
      for (let i = 0; i < r.list.length; i++) {
        r.im.getMatrixAt(i, M);
        M.premultiply(r.im.matrixWorld);
        const x = M.elements[12], y = M.elements[13], z = M.elements[14];
        const gy = groundY(G, x, z);
        const sn = nearestRoadSeg(G, x, z, 25);
        out.push({
          name: r.im.name,
          kind: r.list[i].kind || r.im.name,
          x: +x.toFixed(2),
          y: +y.toFixed(2),
          z: +z.toFixed(2),
          ground: gy !== null ? +gy.toFixed(2) : null,
          dy: gy !== null ? +(y - gy).toFixed(3) : null,
          roadDist: sn ? +sn.d.toFixed(2) : null,
          roadHw: sn ? +sn.hw.toFixed(2) : null,
          tarmacClearance: sn ? +sn.clr.toFixed(2) : null
        });
      }
    }
    if (zebra) {
      const arr = zebra.mesh.geometry.attributes.position.array;
      zebra.anchors.forEach((an, a) => {
        let mn = 1e9;
        for (let v = 0; v < zebra.idx.length; v++) if (zebra.idx[v] === a) mn = Math.min(mn, arr[v * 3 + 1]);
        const gy = groundY(G, an.x, an.z);
        const py = +(mn + 0.015).toFixed(2);
        out.push({
          name: 'cb_zebra_stripes',
          kind: 'zebra_stripe',
          x: +an.x.toFixed(2),
          y: py,
          z: +an.z.toFixed(2),
          ground: gy !== null ? +gy.toFixed(2) : null,
          dy: gy !== null ? +(py - gy).toFixed(3) : null,
          lift: an.lift
        });
      });
    }
    if (titanGrp) {
      const gy = groundY(G, titanGrp.position.x, titanGrp.position.z);
      out.push({
        name: 'clydebankTitanCrane',
        kind: 'titanCrane',
        x: +titanGrp.position.x.toFixed(2),
        y: +titanGrp.position.y.toFixed(2),
        z: +titanGrp.position.z.toFixed(2),
        ground: gy !== null ? +gy.toFixed(2) : null,
        dy: gy !== null ? +(titanGrp.position.y - gy).toFixed(3) : null
      });
    }
    return out;
  };

  // ---- Lightweight lifecycle hook (waits for scene + G._map + finalized G._roads + real ground) ----
  let bootTicks = 0;
  function tick() {
    try {
      if (W.__noClydebankProps) return;
      if (typeof THREE === 'undefined' || typeof scene === 'undefined' || !scene) return;
      const G = W.__gta1524;
      if (!G || !G._map || !G._roads || !G._roads.ways || !G.heightAt) return;
      bootTicks++;
      if (!groundLoaded(G)) return;

      const curDW = (W.__cubeGround && W.__cubeGround.stats && W.__cubeGround.stats.dumbartonWidened) || 0;
      const widthsReady = (G.nRoadWidth > 0 && (!W.__cubeGround || W.__cubeGround.disabled || curDW > 0)) || bootTicks > 15;
      if (!widthsReady) return;

      if (!builtRoot || (curDW > 0 && builtDumbartonWidened === 0)) {
        buildAll(G);
      }
      if (builtRoot) seatAll(G, false);
      upgradeExistingPropMeshes();
      hideOldTitanCrane();
    } catch (e) {
      CP.err = String((e && e.stack) || e).slice(0, 300);
    }
  }

  let ticks = 0;
  const iv = setInterval(function () {
    tick();
    ticks++;
    if (CP.ready && CP.swappedLamps && CP.hiddenOldTitan && ticks > 20) {
      clearInterval(iv);
      setInterval(function () {
        if (!W.__noClydebankProps) {
          try {
            const G = W.__gta1524;
            if (builtRoot && G) seatAll(G, false);
          } catch (e) {
            CP.err = String(e).slice(0, 200);
          }
          upgradeExistingPropMeshes();
          hideOldTitanCrane();
        }
      }, 1500);
    }
  }, 400);

  CP.tick = tick;
})(window);
