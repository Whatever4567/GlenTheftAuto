/* Smooth Street Pack for GlenTheftAuto (Skulpter)
   Upgrades cars/vans, street trees, kerbside Scottish privet hedges, and kerbside Scottish street details
   from blocky cube meshes to smooth sculpted 3D BufferGeometry.
   Additive & reversible: zero old code deleted, zero building/castle/Clansmen touches.
   Off-switch: ?noSmoothStreet=1, window.__noSmoothStreet = 1, or localStorage.noSmoothStreet = '1'. */
(function (W) {
  'use strict';

  function isOff() {
    try {
      if (W.__noSmoothStreet) return true;
      if (/[?&](noSmoothStreet|nosmoothstreet)=1/i.test((W.location && W.location.search) || '')) return true;
      if (W.localStorage && W.localStorage.getItem('noSmoothStreet') === '1') return true;
    } catch (_) {}
    return false;
  }

  const SP = W.__smoothStreetPack = {
    ver: '1.0.0',
    on: 0,
    ready: false,
    carsUpgraded: 0,
    propsUpgraded: 0,
    treesUpgraded: 0,
    hedgesPlaced: 0,
    audit: {
      hedgesAttempted: 0,
      hedgesPlaced: 0,
      tarmacViolations: 0,
      buildingViolations: 0,
      floatingViolations: 0
    },
    err: null
  };

  if (isOff()) {
    SP.on = 0;
    return;
  }
  SP.on = 1;

  // Deterministic PRNG
  function rng(seed) {
    let s = (seed | 0) || 1;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      return ((s >>> 0) / 4294967296);
    };
  }

  // ---- Smooth BufferGeometry Builder (vertex colors + smooth/faceted normals) ----
  function makeBuilder() {
    const pos = [];
    const nor = [];
    const col = [];
    const cTmp = new THREE.Color();
    const vTmp = new THREE.Vector3();
    const mTmp = new THREE.Matrix4();
    const qTmp = new THREE.Quaternion();
    const eTmp = new THREE.Euler();
    const sTmp = new THREE.Vector3(1, 1, 1);

    function pushGeo(geo, hex, x, y, z, rx, ry, rz, sx, sy, sz, shadeFn) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      eTmp.set(rx || 0, ry || 0, rz || 0);
      qTmp.setFromEuler(eTmp);
      sTmp.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
      mTmp.compose(vTmp.set(x || 0, y || 0, z || 0), qTmp, sTmp);
      g.applyMatrix4(mTmp);
      const a = g.attributes.position.array;
      const b = g.attributes.normal.array;
      cTmp.setHex(hex);
      const r0 = cTmp.r, g0 = cTmp.g, b0 = cTmp.b;
      for (let i = 0; i < a.length; i += 3) {
        const px = a[i], py = a[i + 1], pz = a[i + 2];
        const nx = b[i], ny = b[i + 1], nz = b[i + 2];
        pos.push(px, py, pz);
        nor.push(nx, ny, nz);
        if (shadeFn) {
          const k = shadeFn(px, py, pz, nx, ny, nz);
          col.push(Math.min(1, r0 * k), Math.min(1, g0 * k), Math.min(1, b0 * k));
        } else {
          col.push(r0, g0, b0);
        }
      }
      g.dispose();
    }

    function pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, r, g, b) {
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      col.push(r, g, b, r, g, b, r, g, b);
    }

    function pushQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, hex, shadeMul) {
      cTmp.setHex(hex);
      const k = shadeMul == null ? 1 : shadeMul;
      const r = Math.min(1, cTmp.r * k), g = Math.min(1, cTmp.g * k), b = Math.min(1, cTmp.b * k);
      pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, r, g, b);
      pushTri(ax, ay, az, cx, cy, cz, dx, dy, dz, r, g, b);
    }

    // Loft a smooth closed 2D profile [(z, y, halfW), ...] symmetrically across X
    // Each ring point gives (z, y, halfWidth). Creates smooth curved side shells + top/front/rear/under strips.
    function pushLoftBody(pts, hex, shadeFn) {
      const n = pts.length;
      cTmp.setHex(hex);
      const r0 = cTmp.r, g0 = cTmp.g, b0 = cTmp.b;
      function colAt(x, y, z, ny) {
        const k = shadeFn ? shadeFn(x, y, z, ny) : (0.86 + 0.16 * Math.max(0, ny));
        return [Math.min(1, r0 * k), Math.min(1, g0 * k), Math.min(1, b0 * k)];
      }
      // Compute profile centroid for side cap fan
      let cz = 0, cy = 0;
      for (let i = 0; i < n; i++) { cz += pts[i][0]; cy += pts[i][1]; }
      cz /= n; cy /= n;
      let cxSide = 0;
      for (let i = 0; i < n; i++) cxSide = Math.max(cxSide, pts[i][2]);
      cxSide *= 0.98;

      for (let i = 0; i < n; i++) {
        const p0 = pts[i], p1 = pts[(i + 1) % n];
        const z0 = p0[0], y0 = p0[1], w0 = p0[2];
        const z1 = p1[0], y1 = p1[1], w1 = p1[2];
        // Cross-span strip from -X to +X (top/front/rear/bottom shell)
        const dz = z1 - z0, dy = y1 - y0;
        const ny = dz / (Math.hypot(dz, dy) || 1);
        const c = colAt(0, (y0 + y1) * 0.5, (z0 + z1) * 0.5, ny);
        pushTri(-w0, y0, z0, w0, y0, z0, w1, y1, z1, c[0], c[1], c[2]);
        pushTri(-w0, y0, z0, w1, y1, z1, -w1, y1, z1, c[0], c[1], c[2]);

        // +X side fan
        const cs = colAt(cxSide, (y0 + y1) * 0.5, (z0 + z1) * 0.5, 0.25);
        pushTri(cxSide, cy, cz, w1, y1, z1, w0, y0, z0, cs[0], cs[1], cs[2]);
        // -X side fan
        pushTri(-cxSide, cy, cz, -w0, y0, z0, -w1, y1, z1, cs[0], cs[1], cs[2]);
      }
    }

    function box(w, h, d, hex, x, y, z, rx, ry, rz, shadeFn) {
      pushGeo(new THREE.BoxGeometry(w, h, d), hex, x, y, z, rx, ry, rz, 1, 1, 1, shadeFn);
    }

    function cyl(rt, rb, h, seg, hex, x, y, z, rx, ry, rz, shadeFn) {
      pushGeo(new THREE.CylinderGeometry(rt, rb, h, seg || 12), hex, x, y, z, rx, ry, rz, 1, 1, 1, shadeFn);
    }

    function sphere(r, ws, hs, hex, x, y, z, sx, sy, sz, shadeFn) {
      pushGeo(new THREE.SphereGeometry(r, ws || 12, hs || 8), hex, x, y, z, 0, 0, 0, sx, sy, sz, shadeFn);
    }

    function ico(r, detail, hex, x, y, z, sx, sy, sz, jitterSeed, shadeFn) {
      const g = new THREE.IcosahedronGeometry(r, detail == null ? 1 : detail);
      if (jitterSeed) {
        const R = rng(jitterSeed);
        const pa = g.attributes.position;
        const map = new Map();
        for (let i = 0; i < pa.count; i++) {
          const vx = pa.getX(i), vy = pa.getY(i), vz = pa.getZ(i);
          const key = Math.round(vx * 50) + ',' + Math.round(vy * 50) + ',' + Math.round(vz * 50);
          let k = map.get(key);
          if (k === undefined) { k = 0.86 + R() * 0.28; map.set(key, k); }
          pa.setXYZ(i, vx * k, vy * k, vz * k);
        }
        g.computeVertexNormals();
      }
      pushGeo(g, hex, x, y, z, 0, 0, 0, sx, sy, sz, shadeFn);
      g.dispose();
    }

    function build(transformFn) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      if (transformFn) transformFn(g);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      g.userData.shared = 1;
      g.userData.smoothStreet = 1;
      return g;
    }

    return { pushGeo, pushQuad, pushLoftBody, box, cyl, sphere, ico, build };
  }

  // =========================================================================
  // 1. SMOOTH SCULPTED CARS & VANS (front = +Z, bottom of tyres = Y = 0)
  // =========================================================================
  const CAR_SPECS = {
    car_hatchback:       { kind: 'hatch',  len: 4.0, wid: 1.8, h: 1.50, paint: 0x9c2222 },
    car_hatchback_blue:  { kind: 'hatch',  len: 4.0, wid: 1.8, h: 1.50, paint: 0x2254a4 },
    car_hatchback_white: { kind: 'hatch',  len: 4.0, wid: 1.8, h: 1.50, paint: 0xe6eaf0 },
    car_saloon:          { kind: 'saloon', len: 4.8, wid: 2.0, h: 1.50, paint: 0xb6bcc4 },
    car_saloon_black:    { kind: 'saloon', len: 4.8, wid: 2.0, h: 1.50, paint: 0x1d2026 },
    car_estate:          { kind: 'estate', len: 4.8, wid: 2.0, h: 1.60, paint: 0x224c30 },
    car_estate_grey:     { kind: 'estate', len: 4.8, wid: 2.0, h: 1.60, paint: 0x525a64 },
    car_police:          { kind: 'police', len: 4.8, wid: 2.0, h: 1.60, paint: 0xedf0f4 },
    car_black_cab:       { kind: 'cab',    len: 4.6, wid: 1.8, h: 1.98, paint: 0x1a1c21 },
    car_van:             { kind: 'van',    len: 5.2, wid: 2.2, h: 2.10, paint: 0xedf0f4 },
    car_van_blue:        { kind: 'van',    len: 5.2, wid: 2.2, h: 2.10, paint: 0x225092 }
  };

  function buildSmoothCarGeo(spec, rotateToPlusX, shiftY) {
    const b = makeBuilder();
    const L = spec.len, W0 = spec.wid, H = spec.h;
    const hL = L * 0.5, hW = W0 * 0.5;
    const kind = spec.kind;
    const paint = spec.paint;
    const glassCol = 0x1c2530;
    const trimCol = 0x22252a;
    const bumperCol = kind === 'van' ? 0x282c32 : 0x202328;
    const tyreCol = 0x181a1e;
    const rimCol = 0xc8ced6;
    const hubCol = 0x5a6068;
    const headCol = 0xfff7dc;
    const ambCol = 0xf0a020;
    const tailCol = 0xc81c1c;
    const plateF = 0xf2f4f6;
    const plateR = 0xf2d030;

    // Subtle vertical body shading (sunlit roof/bonnet, slightly darker lower sill)
    const bodyShade = (x, y, z, ny) => {
      const yf = Math.max(0, Math.min(1, (y - 0.22) / (H - 0.22)));
      return 0.80 + 0.22 * yf + 0.08 * Math.max(0, ny || 0);
    };

    // Wheel parameters (tyres sit strictly on Y = 0.0!)
    const wRad = kind === 'van' ? 0.37 : (kind === 'cab' ? 0.35 : 0.33);
    const wWid = kind === 'van' ? 0.26 : 0.23;
    const wZFront = kind === 'van' ? hL * 0.62 : hL * 0.61;
    const wZRear = kind === 'van' ? -hL * 0.60 : -hL * 0.61;
    const wX = hW - wWid * 0.48;

    // 1. Sculpted side-silhouette lofted body profile (clockwise in Z-Y so normals face outward)
    const sillY = kind === 'van' ? 0.32 : 0.26;
    const beltY = kind === 'van' ? 1.12 : (kind === 'cab' ? 0.96 : 0.86);
    const roofW = kind === 'van' ? hW * 0.86 : (kind === 'cab' ? hW * 0.78 : hW * 0.74);
    const beltW = hW * 0.96;
    const sillW = hW * 0.90;
    const noseW = hW * 0.82;

    let profile;
    if (kind === 'hatch') {
      profile = [
        [ hL * 0.96, sillY + 0.06, noseW],
        [ hL * 1.00, sillY + 0.28, noseW * 1.04],
        [ hL * 0.95, beltY - 0.10, beltW * 0.92],
        [ hL * 0.50, beltY + 0.02, beltW],
        [ hL * 0.16, H * 0.96, roofW],
        [-hL * 0.54, H * 0.97, roofW],
        [-hL * 0.88, beltY + 0.08, beltW * 0.94],
        [-hL * 0.98, sillY + 0.36, beltW * 0.95],
        [-hL * 0.96, sillY + 0.06, noseW],
        [-hL * 0.72, sillY, sillW],
        [ hL * 0.72, sillY, sillW]
      ];
    } else if (kind === 'saloon') {
      profile = [
        [ hL * 0.96, sillY + 0.06, noseW],
        [ hL * 1.00, sillY + 0.28, noseW * 1.04],
        [ hL * 0.94, beltY - 0.08, beltW * 0.93],
        [ hL * 0.44, beltY + 0.02, beltW],
        [ hL * 0.10, H * 0.97, roofW],
        [-hL * 0.38, H * 0.97, roofW],
        [-hL * 0.66, beltY + 0.04, beltW * 0.96],
        [-hL * 0.96, beltY - 0.04, beltW * 0.92],
        [-hL * 1.00, sillY + 0.30, beltW * 0.94],
        [-hL * 0.96, sillY + 0.06, noseW],
        [-hL * 0.74, sillY, sillW],
        [ hL * 0.74, sillY, sillW]
      ];
    } else if (kind === 'estate' || kind === 'police') {
      profile = [
        [ hL * 0.96, sillY + 0.06, noseW],
        [ hL * 1.00, sillY + 0.30, noseW * 1.04],
        [ hL * 0.94, beltY - 0.06, beltW * 0.94],
        [ hL * 0.44, beltY + 0.04, beltW],
        [ hL * 0.12, H * 0.97, roofW * 1.04],
        [-hL * 0.68, H * 0.96, roofW * 1.02],
        [-hL * 0.94, beltY + 0.06, beltW * 0.95],
        [-hL * 0.99, sillY + 0.34, beltW * 0.96],
        [-hL * 0.96, sillY + 0.06, noseW],
        [-hL * 0.74, sillY, sillW],
        [ hL * 0.74, sillY, sillW]
      ];
    } else if (kind === 'cab') {
      profile = [
        [ hL * 0.95, sillY + 0.08, noseW],
        [ hL * 0.99, sillY + 0.36, noseW * 1.05],
        [ hL * 0.92, beltY - 0.06, beltW * 0.93],
        [ hL * 0.46, beltY + 0.04, beltW],
        [ hL * 0.24, H * 0.96, roofW],
        [-hL * 0.60, H * 0.96, roofW],
        [-hL * 0.88, beltY + 0.16, beltW * 0.95],
        [-hL * 0.98, sillY + 0.34, beltW * 0.95],
        [-hL * 0.95, sillY + 0.06, noseW],
        [-hL * 0.72, sillY, sillW],
        [ hL * 0.72, sillY, sillW]
      ];
    } else {
      // Transit Van
      profile = [
        [ hL * 0.96, sillY + 0.06, noseW * 1.04],
        [ hL * 1.00, sillY + 0.42, beltW * 0.94],
        [ hL * 0.94, beltY - 0.08, beltW * 0.96],
        [ hL * 0.66, beltY + 0.08, beltW],
        [ hL * 0.42, H * 0.96, roofW],
        [-hL * 0.88, H * 0.97, roofW],
        [-hL * 0.98, H * 0.86, beltW * 0.94],
        [-hL * 1.00, sillY + 0.32, beltW * 0.97],
        [-hL * 0.96, sillY + 0.06, noseW * 1.04],
        [-hL * 0.74, sillY, sillW],
        [ hL * 0.74, sillY, sillW]
      ];
    }

    b.pushLoftBody(profile, paint, bodyShade);

    // 2. Smooth recessed cabin windows (windscreen, rear screen, side glass)
    const winZFrontBot = kind === 'van' ? hL * 0.66 : (kind === 'hatch' ? hL * 0.48 : hL * 0.44);
    const winZFrontTop = kind === 'van' ? hL * 0.44 : (kind === 'cab' ? hL * 0.25 : hL * 0.14);
    const winZRearTop = kind === 'van' ? hL * 0.02 : (kind === 'saloon' ? -hL * 0.37 : (kind === 'hatch' ? -hL * 0.52 : -hL * 0.65));
    const winZRearBot = kind === 'van' ? -hL * 0.95 : (kind === 'saloon' ? -hL * 0.64 : (kind === 'hatch' ? -hL * 0.84 : -hL * 0.90));
    const winYBot = beltY + 0.06;
    const winYTop = H * 0.91;

    // Angled front windscreen panel
    const wsWBot = beltW * 0.84, wsWTop = roofW * 0.88;
    b.pushQuad(
      -wsWBot, winYBot, winZFrontBot + 0.02,
       wsWBot, winYBot, winZFrontBot + 0.02,
       wsWTop, winYTop, winZFrontTop + 0.02,
      -wsWTop, winYTop, winZFrontTop + 0.02,
      glassCol, 1.15
    );

    // Rear windscreen (not on solid panel vans, except twin rear door glass on vans)
    if (kind !== 'van') {
      b.pushQuad(
         wsWTop, winYTop, winZRearTop - 0.02,
         wsWBot, winYBot, winZRearBot - 0.02,
        -wsWBot, winYBot, winZRearBot - 0.02,
        -wsWTop, winYTop, winZRearTop - 0.02,
        glassCol, 0.95
      );
    } else {
      // Twin recessed rear door glass panels on transit van
      for (const sgn of [-1, 1]) {
        b.box(hW * 0.68, (H - beltY) * 0.52, 0.04, glassCol, sgn * hW * 0.40, beltY + (H - beltY) * 0.46, -hL * 0.995);
      }
      // Subtle side swage/rubbing strip along van flank
      for (const sgn of [-1, 1]) {
        b.box(0.04, 0.12, L * 0.72, bumperCol, sgn * (beltW + 0.01), sillY + 0.34, -0.10);
      }
    }

    // Side cabin windows (sloped flush along tumblehome)
    const sideGlassZ1 = kind === 'van' ? hL * 0.56 : winZFrontBot - 0.10;
    const sideGlassZ0 = kind === 'van' ? hL * 0.08 : winZRearTop - (kind === 'saloon' ? 0.12 : 0.16);
    const sideTopZ1 = kind === 'van' ? hL * 0.38 : winZFrontTop - 0.04;
    const sideTopZ0 = kind === 'van' ? hL * 0.08 : winZRearTop + 0.02;
    for (const sgn of [-1, 1]) {
      const xBot = sgn * (beltW * 0.965);
      const xTop = sgn * (roofW * 1.015);
      if (sgn > 0) {
        b.pushQuad(xBot, winYBot, sideGlassZ0, xBot, winYBot, sideGlassZ1, xTop, winYTop, sideTopZ1, xTop, winYTop, sideTopZ0, glassCol, 1.02);
      } else {
        b.pushQuad(xBot, winYBot, sideGlassZ1, xBot, winYBot, sideGlassZ0, xTop, winYTop, sideTopZ0, xTop, winYTop, sideTopZ1, glassCol, 1.02);
      }
      // Slim dark B-pillar divider
      if (kind !== 'van') {
        const bpZ = (sideGlassZ0 + sideGlassZ1) * 0.5 + 0.06;
        b.box(0.04, winYTop - winYBot, 0.09, trimCol, sgn * ((beltW + roofW) * 0.495), (winYBot + winYTop) * 0.5, bpZ, 0, 0, sgn * 0.18);
      }
      // Wing mirrors on slim stalks
      const mirZ = winZFrontBot - 0.04;
      b.box(0.14, 0.04, 0.05, trimCol, sgn * (beltW + 0.05), beltY + 0.06, mirZ);
      b.sphere(0.075, 8, 6, paint, sgn * (beltW + 0.13), beltY + 0.08, mirZ - 0.02, 1.15, 0.78, 0.85);
    }

    // 3. Rounded front & rear bumpers + front slatted grille + UK number plates
    b.cyl(0.11, 0.11, W0 * 0.86, 10, bumperCol, 0, sillY + 0.11, hL * 0.98, 0, 0, Math.PI * 0.5);
    b.cyl(0.11, 0.11, W0 * 0.86, 10, bumperCol, 0, sillY + 0.11, -hL * 0.98, 0, 0, Math.PI * 0.5);
    // Front grille
    b.box(W0 * 0.46, 0.18, 0.06, trimCol, 0, sillY + 0.34, hL * 0.985);
    b.box(W0 * 0.42, 0.03, 0.07, rimCol, 0, sillY + 0.38, hL * 0.99);
    // UK number plates (white front, yellow rear)
    b.box(0.46, 0.11, 0.03, plateF, 0, sillY + 0.16, hL * 1.015);
    b.box(0.46, 0.11, 0.03, plateR, 0, sillY + 0.24, -hL * 1.015);

    // 4. Sculpted headlights & corner-swept red taillights
    const hlY = kind === 'van' ? sillY + 0.48 : sillY + 0.38;
    const tlY = kind === 'van' ? sillY + 0.56 : sillY + 0.42;
    for (const sgn of [-1, 1]) {
      b.box(0.32, 0.13, 0.08, headCol, sgn * (hW * 0.62), hlY, hL * 0.965);
      b.box(0.08, 0.10, 0.09, ambCol, sgn * (hW * 0.80), hlY, hL * 0.945);
      b.box(0.30, 0.14, 0.08, tailCol, sgn * (hW * 0.64), tlY, -hL * 0.975);
    }

    // 5. Special vehicle roof/livery details
    if (kind === 'estate' || kind === 'police') {
      // Sleek roof rails
      for (const sgn of [-1, 1]) {
        b.cyl(0.025, 0.025, L * 0.44, 6, trimCol, sgn * (roofW * 0.82), H * 0.995, -0.20, Math.PI * 0.5, 0, 0);
      }
    }
    if (kind === 'police') {
      // Police Scotland blue roof lightbar + yellow/blue battenburg side chequers
      b.box(0.96, 0.11, 0.22, 0x1a5cff, 0, H + 0.04, 0.10);
      b.box(0.24, 0.12, 0.23, 0xeef2ff, 0, H + 0.04, 0.10);
      for (const sgn of [-1, 1]) {
        for (let k = -3; k <= 3; k++) {
          const sqCol = (k & 1) ? 0x1044b8 : 0xe8d020;
          b.box(0.03, 0.18, 0.34, sqCol, sgn * (beltW + 0.005), sillY + 0.32, k * 0.36);
        }
      }
    }
    if (kind === 'cab') {
      // Classic glowing amber TAXI roof sign
      b.box(0.36, 0.12, 0.14, 0xf8b428, 0, H + 0.04, hL * 0.22);
    }

    // 6. Sculpted wheel arches + smooth cylindrical tyres & silver alloy rims (Y = 0 exact!)
    const wheelZ = [wZFront, wZRear];
    for (let wi = 0; wi < 2; wi++) {
      const wz = wheelZ[wi];
      for (const sgn of [-1, 1]) {
        const wx = sgn * wX;
        // Dark wheel-well backing cylinder
        b.cyl(wRad * 1.12, wRad * 1.12, wWid * 1.05, 12, 0x111316, wx - sgn * 0.04, wRad + 0.03, wz, 0, 0, Math.PI * 0.5);
        // Smooth cylindrical tyre (radius = wRad, center Y = wRad => bottom = 0.000!)
        b.cyl(wRad, wRad, wWid, 14, tyreCol, wx, wRad, wz, 0, 0, Math.PI * 0.5);
        // Silver alloy rim
        b.cyl(wRad * 0.60, wRad * 0.60, wWid + 0.02, 12, rimCol, wx, wRad, wz, 0, 0, Math.PI * 0.5);
        // Centre hub cap
        b.cyl(wRad * 0.22, wRad * 0.22, wWid + 0.035, 8, hubCol, wx, wRad, wz, 0, 0, Math.PI * 0.5);
      }
    }

    return b.build(function (g) {
      if (rotateToPlusX) g.rotateY(Math.PI * 0.5);
      if (shiftY) g.translate(0, shiftY, 0);
    });
  }

  // =========================================================================
  // 2. SMOOTH SCULPTED STREET TREES (tapered flared trunk + boughs + smooth foliage)
  // =========================================================================
  function buildSmoothTreeGeo(seed, big, pal, lowLod) {
    const b = makeBuilder();
    const R = rng(2100 + seed * 37 + (big ? 13 : 0));
    const BK = big ? 1.55 : 1.0;
    const BW = big ? 1.65 : 1.0;
    const th = (1.95 + R() * 0.45) * BK;

    const barkHex = pal === 'win' ? 0x4d3c2c : (pal === 'con' ? 0x3f2b1c : 0x4a3320);
    const trunkShade = (x, y, z, nx, ny) => 0.78 + 0.22 * Math.max(0, (y + 0.2) / (th + 0.6)) + 0.08 * Math.max(0, ny);

    // Flared root base extending slightly below Y = 0 (-0.20) so it seats firmly even on slopes
    const rBase = (big ? 0.34 : 0.22);
    const rTop = (big ? 0.17 : 0.11);
    const segT = lowLod ? 6 : 8;
    b.cyl(rBase * 0.85, rBase * 1.38, 0.55, segT, barkHex, 0, 0.08, 0, 0, 0, 0, trunkShade);
    b.cyl(rTop, rBase * 0.88, th, segT, barkHex, 0, th * 0.5 + 0.15, 0, (R() - 0.5) * 0.05, 0, (R() - 0.5) * 0.05, trunkShade);

    // Organic angled branches reaching into crown (near LOD)
    if (!lowLod && pal !== 'con') {
      const nBr = big ? 4 : 3;
      for (let i = 0; i < nBr; i++) {
        const ang = (i / nBr) * Math.PI * 2 + R() * 0.6;
        const brLen = (0.95 + R() * 0.45) * BK;
        const tilt = 0.42 + R() * 0.22;
        const bx = Math.cos(ang) * brLen * 0.35;
        const bz = Math.sin(ang) * brLen * 0.35;
        const by = th * 0.84 + brLen * 0.32;
        b.cyl(rTop * 0.42, rTop * 0.78, brLen, 6, barkHex, bx, by, bz, Math.sin(ang) * tilt, 0, -Math.cos(ang) * tilt, trunkShade);
      }
    }

    // Palette matching Clydebank Scottish foliage
    const palCols = pal === 'con'
      ? [0x1c4a26, 0x22562d, 0x163d1f]
      : pal === 'cop'
        ? [0x5e3424, 0x6e3e2c, 0x4c281c]
        : pal === 'win'
          ? [0x52642a, 0x627434, 0x445422]
          : [[0x2b6222, 0x357229, 0x22521b], [0x366e26, 0x42802f, 0x2a5a1e], [0x26581e, 0x326a26, 0x1d4716], [0x3e742a, 0x4b8634, 0x305e20]][seed & 3];

    if (pal === 'con') {
      // Smooth tiered Scottish spruce/pine conifer
      const tiers = lowLod ? 3 : 5;
      const hCone = 4.2 * (big ? 1.45 : 1.0);
      for (let t = 0; t < tiers; t++) {
        const f = t / (tiers - 1);
        const rad = (1.55 * BW) * (1 - f * 0.68);
        const hSeg = (hCone / tiers) * 1.45;
        const cy = th * 0.85 + f * hCone * 0.78 + hSeg * 0.3;
        const hex = palCols[t % palCols.length];
        const shade = (x, y, z, nx, ny) => 0.72 + 0.36 * Math.max(0, ny * 0.5 + 0.5);
        b.pushGeo(new THREE.ConeGeometry(rad, hSeg, lowLod ? 7 : 10), hex, 0, cy, 0, 0, t * 0.5, 0, 1, 1, 1, shade);
      }
    } else {
      // Multi-lobed smooth organic broadleaf crown (icosahedral organic clusters + sunlit-top / shaded-underside gradient)
      const crownCy = th + 0.92 * BK;
      const crownR = 1.28 * BW;
      const shadeLeaf = (x, y, z, nx, ny) => {
        const up = Math.max(0, Math.min(1, (y - (th - 0.1)) / (2.5 * BK)));
        const nUp = ny * 0.5 + 0.5;
        return 0.64 + 0.28 * up + 0.22 * nUp;
      };
      const det = lowLod ? 0 : 1;
      // Central crown mass
      b.ico(crownR * 0.96, det, palCols[0], 0, crownCy + 0.12 * BK, 0, 1.08, 0.88, 1.08, 500 + seed * 11, shadeLeaf);
      // Surrounding organic lobes
      const nLobes = lowLod ? 4 : (big ? 7 : 5);
      for (let i = 0; i < nLobes; i++) {
        const ang = (i / nLobes) * Math.PI * 2 + R() * 0.55;
        const dist = (0.58 + R() * 0.34) * BW;
        const lx = Math.cos(ang) * dist;
        const lz = Math.sin(ang) * dist;
        const ly = th + (0.45 + R() * 0.95) * BK;
        const lr = (0.64 + R() * 0.32) * BW;
        const hex = palCols[i % palCols.length];
        b.ico(lr, det, hex, lx, ly, lz, 1.08, 0.82 + R() * 0.22, 1.08, 700 + seed * 31 + i * 7, shadeLeaf);
      }
      // Sunlit upper crown tuft
      b.ico(crownR * 0.62, det, palCols[1], (R() - 0.5) * 0.3 * BW, crownCy + 0.82 * BK, (R() - 0.5) * 0.3 * BW, 1.05, 0.80, 1.05, 900 + seed * 17, shadeLeaf);
    }

    return b.build();
  }

  // =========================================================================
  // 3. SMOOTH KERBSIDE SCOTTISH STREET FURNITURE (mzP_prop_* exact bboxes, Y = 0)
  // =========================================================================
  function buildSmoothPropGeo(name) {
    const b = makeBuilder();
    const darkMetal = 0x2a2f36;
    const galvSteel = 0x86909a;
    const sptAmber = 0xe85a14;
    const rmRed = 0xb8181c;
    const glassTint = 0x7a96aa;
    const woodWarm = 0x825532;
    const whiteRef = 0xf2f4f6;

    if (name === 'prop_lamp_post') {
      // Exact E6BASE: post at x = -0.35, arm reaches +X to x = +0.55, height 5.6 m
      b.cyl(0.085, 0.115, 1.10, 10, galvSteel, -0.35, 0.55, 0);
      b.cyl(0.048, 0.080, 4.35, 10, galvSteel, -0.35, 3.25, 0);
      // Smooth curved bracket elbow + outreach arm
      b.cyl(0.036, 0.044, 0.52, 8, galvSteel, -0.14, 5.42, 0, 0, 0, -1.18);
      b.cyl(0.032, 0.036, 0.50, 8, galvSteel, 0.24, 5.54, 0, 0, 0, -Math.PI * 0.5);
      // Sleek rounded modern LED luminaire head
      b.sphere(0.18, 10, 8, darkMetal, 0.44, 5.54, 0, 1.15, 0.34, 0.62);
      b.cyl(0.14, 0.12, 0.03, 10, 0xfff6dc, 0.44, 5.49, 0);
    } else if (name === 'prop_bus_shelter') {
      // Smooth barrel-roof SPT Clydebank bus shelter (bbox [-2..2, 0..2.5, -0.7..0.7])
      // 3 tapered charcoal columns
      for (const px of [-1.82, 0, 1.82]) {
        b.cyl(0.05, 0.06, 2.22, 10, darkMetal, px, 1.11, -0.52);
      }
      // Side cantilevered arms
      for (const px of [-1.82, 1.82]) {
        b.cyl(0.045, 0.055, 2.22, 10, darkMetal, px, 1.11, 0.46);
        b.box(0.08, 1.75, 0.92, glassTint, px, 1.12, -0.02);
      }
      // Curved barrel polycarbonate roof (5 angled segments forming a smooth arch)
      const segs = 5;
      for (let i = 0; i < segs; i++) {
        const a0 = -0.55 + (i / segs) * 1.10;
        const a1 = -0.55 + ((i + 1) / segs) * 1.10;
        const am = (a0 + a1) * 0.5;
        const rz = Math.sin(am) * 1.15;
        const ry = 2.24 + (Math.cos(am) - 0.85) * 1.10;
        b.box(3.96, 0.06, 0.30, 0x3b444e, 0, ry, rz, -am * 0.85, 0, 0);
      }
      // SPT amber header trim bar
      b.box(3.92, 0.14, 0.07, sptAmber, 0, 2.24, 0.62);
      // Recessed back glass + timetable case
      b.box(3.52, 1.78, 0.04, glassTint, 0, 1.16, -0.52);
      b.box(0.68, 0.88, 0.08, sptAmber, -1.10, 1.32, -0.46);
      b.box(0.56, 0.72, 0.09, whiteRef, -1.10, 1.32, -0.45);
      // Smooth rounded wooden-slat waiting bench
      b.cyl(0.04, 0.04, 2.40, 8, woodWarm, 0.25, 0.50, -0.26, 0, 0, Math.PI * 0.5);
      b.cyl(0.04, 0.04, 2.40, 8, woodWarm, 0.25, 0.50, -0.14, 0, 0, Math.PI * 0.5);
      for (const lx of [-0.75, 1.25]) b.cyl(0.03, 0.035, 0.50, 8, darkMetal, lx, 0.25, -0.20);
    } else if (name === 'prop_post_box') {
      // Smooth cylindrical Royal Mail pillar box (bbox [-0.3..0.3, 0..1.45, -0.3..0.3])
      b.cyl(0.24, 0.27, 0.18, 14, 0x1e2024, 0, 0.09, 0);
      b.cyl(0.22, 0.23, 1.06, 14, rmRed, 0, 0.71, 0);
      // Overhanging moulded cornice + smooth domed cap
      b.cyl(0.27, 0.25, 0.06, 14, rmRed, 0, 1.25, 0);
      b.sphere(0.25, 14, 8, rmRed, 0, 1.27, 0, 1.0, 0.70, 1.0);
      // Letter slot + collection plate
      b.box(0.22, 0.055, 0.06, 0x16181c, 0, 1.08, 0.21);
      b.box(0.16, 0.20, 0.03, whiteRef, 0, 0.86, 0.22);
    } else if (name === 'prop_bollard') {
      // Smooth cylindrical dark cast-iron bollard with domed cap & twin white reflective bands
      b.cyl(0.085, 0.10, 0.90, 12, darkMetal, 0, 0.45, 0);
      b.sphere(0.085, 12, 8, darkMetal, 0, 0.90, 0);
      b.cyl(0.089, 0.089, 0.07, 12, whiteRef, 0, 0.74, 0);
      b.cyl(0.091, 0.091, 0.05, 12, whiteRef, 0, 0.62, 0);
    } else if (name === 'prop_bench') {
      // Smooth curved cast-iron ends + rounded warm timber slats (bbox [-0.9..0.9, 0..0.95, -0.28..0.28])
      for (const sx of [-0.74, 0.74]) {
        b.cyl(0.03, 0.035, 0.46, 8, darkMetal, sx, 0.23, 0.18);
        b.cyl(0.03, 0.035, 0.90, 8, darkMetal, sx, 0.45, -0.18, -0.12, 0, 0);
        b.cyl(0.025, 0.025, 0.42, 8, darkMetal, sx, 0.46, 0, Math.PI * 0.5, 0, 0);
      }
      // 3 rounded seat slats
      for (const sz of [-0.10, 0.03, 0.16]) {
        b.cyl(0.036, 0.036, 1.76, 8, woodWarm, 0, 0.47, sz, 0, 0, Math.PI * 0.5);
      }
      // 3 rounded backrest slats
      for (let k = 0; k < 3; k++) {
        b.cyl(0.034, 0.034, 1.76, 8, woodWarm, 0, 0.64 + k * 0.12, -0.20 - k * 0.015, 0, 0, Math.PI * 0.5);
      }
    } else if (name === 'prop_fence_railing') {
      // Smooth UK pedestrian crossing guardrail (bbox [-1.02..1.02, 0..1.1, -0.05..0.05])
      for (const px of [-0.96, 0.96]) b.cyl(0.032, 0.036, 1.06, 8, darkMetal, px, 0.53, 0);
      b.cyl(0.026, 0.026, 1.96, 8, darkMetal, 0, 1.04, 0, 0, 0, Math.PI * 0.5);
      b.cyl(0.022, 0.022, 1.96, 8, darkMetal, 0, 0.18, 0, 0, 0, Math.PI * 0.5);
      for (let x = -0.78; x <= 0.79; x += 0.195) {
        b.cyl(0.012, 0.012, 0.84, 6, galvSteel, x, 0.61, 0);
      }
    } else if (name === 'prop_traffic_light') {
      // Smooth cylindrical pole + rounded visor signal head (bbox [-0.2..0.2, 0..3.05, -0.15..0.15])
      b.cyl(0.055, 0.072, 2.95, 10, darkMetal, 0, 1.475, 0);
      b.cyl(0.06, 0.06, 0.08, 10, whiteRef, 0, 1.15, 0);
      // Rounded signal housing
      b.box(0.32, 0.90, 0.24, 0x1b1e22, 0, 2.52, 0.02);
      b.box(0.36, 0.94, 0.03, whiteRef, 0, 2.52, -0.08);
      // Red / Amber / Green circular lenses
      b.cyl(0.085, 0.085, 0.04, 12, 0xe82420, 0, 2.78, 0.13, Math.PI * 0.5, 0, 0);
      b.cyl(0.085, 0.085, 0.04, 12, 0xf2a818, 0, 2.52, 0.13, Math.PI * 0.5, 0, 0);
      b.cyl(0.085, 0.085, 0.04, 12, 0x20c848, 0, 2.26, 0.13, Math.PI * 0.5, 0, 0);
    } else if (name === 'prop_phone_box') {
      // Classic Scottish red K6 phone box with smooth domed roof (bbox [-0.55..0.55, 0..2.7, -0.55..0.55])
      b.box(1.06, 0.16, 1.06, 0x24262a, 0, 0.08, 0);
      b.box(0.96, 2.16, 0.96, rmRed, 0, 1.24, 0);
      // Recessed dark glass panels on 4 sides
      b.box(0.68, 1.56, 1.00, glassTint, 0, 1.32, 0);
      b.box(1.00, 1.56, 0.68, glassTint, 0, 1.32, 0);
      // Cornice + smooth domed K6 roof
      b.box(1.08, 0.12, 1.08, rmRed, 0, 2.34, 0);
      b.sphere(0.52, 12, 8, rmRed, 0, 2.38, 0, 1.02, 0.58, 1.02);
    } else if (name === 'prop_road_cone') {
      // Smooth tapered road cone on bevelled base
      b.cyl(0.18, 0.21, 0.08, 8, 0x222428, 0, 0.04, 0);
      b.cyl(0.045, 0.155, 0.67, 12, 0xf25814, 0, 0.415, 0);
      b.cyl(0.085, 0.118, 0.20, 12, whiteRef, 0, 0.44, 0);
    } else if (name.indexOf('prop_wheelie_bin') === 0) {
      // Smooth tapered West Dunbartonshire council wheelie bin with curved lid & wheels
      const binCol = name.indexOf('blue') > 0 ? 0x245698 : (name.indexOf('brown') > 0 ? 0x5c3e26 : 0x384248);
      b.cyl(0.32, 0.26, 0.88, 10, binCol, 0, 0.48, 0);
      b.sphere(0.32, 10, 6, darkMetal, 0, 0.92, 0, 1.02, 0.34, 1.08);
      // Smooth rear wheels
      for (const sx of [-0.26, 0.26]) {
        b.cyl(0.10, 0.10, 0.06, 10, 0x16181c, sx, 0.10, -0.26, 0, 0, Math.PI * 0.5);
      }
      b.cyl(0.022, 0.022, 0.52, 8, darkMetal, 0, 0.96, -0.32, 0, 0, Math.PI * 0.5);
    } else if (name === 'prop_shop_sign') {
      b.box(2.58, 0.54, 0.14, 0x243448, 0, 2.86, 0);
      b.box(2.44, 0.38, 0.16, 0xeef0f2, 0, 2.86, 0);
    } else {
      return null;
    }
    return b.build();
  }

  // =========================================================================
  // 4. SMOOTH KERBSIDE SCOTTISH PRIVET HEDGE GEOMETRY + STRICT VERIFIED PLACEMENT
  // =========================================================================
  function buildSmoothHedgeGeo() {
    const b = makeBuilder();
    const shadeHedge = (x, y, z, nx, ny) => {
      const yf = Math.max(0, Math.min(1, (y + 0.1) / 1.05));
      return 0.66 + 0.30 * yf + 0.18 * Math.max(0, ny * 0.5 + 0.5);
    };
    // Chamfered core hedge body seated to Y = -0.18 so slopes never expose an air gap
    b.cyl(0.32, 0.34, 2.60, 8, 0x265620, 0, 0.42, 0, 0, 0, Math.PI * 0.5, shadeHedge);
    b.box(2.60, 0.60, 0.56, 0x224c1c, 0, 0.14, 0, 0, 0, 0, shadeHedge);
    // Overlapping smooth organic foliage tufts along length & rounded ends
    const xs = [-1.22, -0.82, -0.40, 0.02, 0.44, 0.84, 1.22];
    const cols = [0x2a5e22, 0x336c28, 0x24521e, 0x38742c];
    for (let i = 0; i < xs.length; i++) {
      const cx = xs[i];
      const r = (i === 0 || i === xs.length - 1) ? 0.38 : 0.42;
      b.ico(r, 1, cols[i % cols.length], cx, 0.56 + ((i & 1) ? 0.06 : -0.02), ((i % 3) - 1) * 0.04, 1.15, 0.92, 0.92, 4100 + i * 19, shadeHedge);
      b.ico(r * 0.85, 1, cols[(i + 1) % cols.length], cx, 0.24, ((i & 1) ? 0.06 : -0.06), 1.12, 0.85, 0.94, 4200 + i * 23, shadeHedge);
    }
    return b.build();
  }

  // ---- Geometry caches ----
  const carGeos = {};
  const propGeos = {};
  const treeGeos = {};
  let voxCarGeo = null;
  let hedgeGeo = null;
  let sharedMat = null;
  let hedgeMesh = null;
  let hedgesBuilt = false;

  function getMat() {
    if (!sharedMat) {
      sharedMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    }
    return sharedMat;
  }

  function getCarGeo(name) {
    if (carGeos[name]) return carGeos[name];
    const spec = CAR_SPECS[name];
    if (!spec) return null;
    carGeos[name] = buildSmoothCarGeo(spec, false, 0);
    return carGeos[name];
  }

  function getVoxCarGeo() {
    if (!voxCarGeo) {
      // Matches carVoxel(): front = +X, bottom = Y = -0.5, white paint so instanceColor tints cleanly
      voxCarGeo = buildSmoothCarGeo({ kind: 'hatch', len: 4.0, wid: 1.8, h: 1.48, paint: 0xffffff }, true, -0.5);
    }
    return voxCarGeo;
  }

  function getPropGeo(name) {
    if (propGeos[name] !== undefined) return propGeos[name];
    propGeos[name] = buildSmoothPropGeo(name);
    return propGeos[name];
  }

  function getTreeGeo(seed, big, pal, lowLod) {
    const key = [seed, big ? 1 : 0, pal || '', lowLod ? 1 : 0].join('_');
    if (!treeGeos[key]) treeGeos[key] = buildSmoothTreeGeo(seed, big, pal, lowLod);
    return treeGeos[key];
  }

  // ---- Strict geometric collision checks for kerbside hedges ----
  function ptInRing(px, pz, ring) {
    let inside = false;
    const n = ring.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = ring[i * 2], zi = ring[i * 2 + 1];
      const xj = ring[j * 2], zj = ring[j * 2 + 1];
      const intersect = ((zi > pz) !== (zj > pz)) && (px < (xj - xi) * (pz - zi) / ((zj - zi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function ptSegDist2(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz;
    if (l2 < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
    const qx = ax + t * dx, qz = az + t * dz;
    return (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
  }

  function hitsAnyBuilding(G, px, pz, pad) {
    const B = G._bld;
    if (!B || !B.tiles || !B.tilesX) return false;
    const cellM = 4 * 64; // TS = 64, CELL = 4 => 256 m tile
    const tx0 = Math.floor((px - 32) / cellM), tx1 = Math.floor((px + 32) / cellM);
    const tz0 = Math.floor((pz - 32) / cellM), tz1 = Math.floor((pz + 32) / cellM);
    const pad2 = pad * pad;
    for (let tz = tz0; tz <= tz1; tz++) {
      if (tz < 0 || tz >= B.tilesZ) continue;
      for (let tx = tx0; tx <= tx1; tx++) {
        if (tx < 0 || tx >= B.tilesX) continue;
        const tile = B.tiles[tz * B.tilesX + tx];
        if (!tile) continue;
        for (let bi = 0; bi < tile.length; bi++) {
          const bld = tile[bi];
          if (!bld || !bld.rings || !bld.rings[0]) continue;
          const r = bld.rings[0];
          if (ptInRing(px, pz, r)) return true;
          const n = r.length / 2;
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            if (ptSegDist2(px, pz, r[i * 2], r[i * 2 + 1], r[j * 2], r[j * 2 + 1]) < pad2) return true;
          }
        }
      }
    }
    return false;
  }

  function buildVerifiedHedges(G) {
    if (hedgesBuilt || !G || !G._roads || !G._roads.ways || !G.heightAt || !G._bld || !G._bld.tiles) return;
    if (typeof scene === 'undefined' || !scene) return;
    const ways = G._roads.ways;
    if (!ways.length) return;

    // Spatial hash of all road segments for fast exact tarmac clearance checks
    const segs = [];
    const grid = new Map();
    const CS = 32;
    for (let wi = 0; wi < ways.length; wi++) {
      const w = ways[wi];
      if (!w || !w.pts || w.pts.length < 4) continue;
      const hw = (w.hw || 3.5);
      const pts = w.pts;
      for (let i = 0; i + 2 < pts.length; i += 2) {
        const ax = pts[i], az = pts[i + 1], bx = pts[i + 2], bz = pts[i + 3];
        const seg = { ax, az, bx, bz, hw };
        const idx = segs.length;
        segs.push(seg);
        const gx0 = Math.floor((Math.min(ax, bx) - hw - 6) / CS);
        const gx1 = Math.floor((Math.max(ax, bx) + hw + 6) / CS);
        const gz0 = Math.floor((Math.min(az, bz) - hw - 6) / CS);
        const gz1 = Math.floor((Math.max(az, bz) + hw + 6) / CS);
        for (let gz = gz0; gz <= gz1; gz++) {
          for (let gx = gx0; gx <= gx1; gx++) {
            const k = gx + ',' + gz;
            let arr = grid.get(k);
            if (!arr) { arr = []; grid.set(k, arr); }
            arr.push(idx);
          }
        }
      }
    }

    function onAnyRoad(px, pz, margin) {
      const gx = Math.floor(px / CS), gz = Math.floor(pz / CS);
      const arr = grid.get(gx + ',' + gz);
      if (!arr) return false;
      for (let i = 0; i < arr.length; i++) {
        const s = segs[arr[i]];
        const req = s.hw + margin;
        if (ptSegDist2(px, pz, s.ax, s.az, s.bx, s.bz) < req * req) return true;
      }
      return false;
    }

    // Focus along Dalmuir / Dumbarton Rd / Kilbowie Rd residential & park verges (within active Clydebank core)
    const placed = [];
    const maxHedges = 220;
    const minSpacing2 = 16.0; // >= 4 m between hedge centres

    for (let wi = 0; wi < ways.length && placed.length < maxHedges; wi++) {
      const w = ways[wi];
      if (!w || !w.pts || w.pts.length < 4) continue;
      // Place along residential, tertiary, secondary, primary verges
      const hw = w.hw || 3.5;
      if (hw < 2.2 || hw > 7.5) continue;
      const pts = w.pts;
      for (let i = 0; i + 2 < pts.length && placed.length < maxHedges; i += 2) {
        const ax = pts[i], az = pts[i + 1], bx = pts[i + 2], bz = pts[i + 3];
        // Stay within Dalmuir & Clydebank town core
        if (ax < 1100 || ax > 3400 || az < 1800 || az > 3600) continue;
        const dx = bx - ax, dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 12) continue;
        const ux = dx / len, uz = dz / len;
        const nx = -uz, nz = ux;
        const yaw = Math.atan2(-uz, ux);

        // Deterministic stride along segment
        for (let d = 6; d < len - 6 && placed.length < maxHedges; d += 18) {
          const side = ((wi + i + Math.floor(d)) & 1) ? 1 : -1;
          const off = hw + 2.65;
          const cx = ax + ux * d + nx * side * off;
          const cz = az + uz * d + nz * side * off;
          SP.audit.hedgesAttempted++;

          // Check centre + both ends (half-length = 1.55 m) against ALL roads and ALL buildings
          const ptsCheck = [
            [cx, cz],
            [cx + ux * 1.55, cz + uz * 1.55],
            [cx - ux * 1.55, cz - uz * 1.55]
          ];
          let ok = true;
          for (let k = 0; k < 3; k++) {
            const qx = ptsCheck[k][0], qz = ptsCheck[k][1];
            if (onAnyRoad(qx, qz, 1.85)) { ok = false; break; }
            if (hitsAnyBuilding(G, qx, qz, 0.95)) { ok = false; break; }
          }
          if (!ok) continue;

          // Keep clean spacing from already-placed hedges
          for (let p = 0; p < placed.length; p++) {
            const pdx = placed[p].x - cx, pdz = placed[p].z - cz;
            if (pdx * pdx + pdz * pdz < minSpacing2) { ok = false; break; }
          }
          if (!ok) continue;

          // Terrain seating & slope check (reject steep walls, seat lower end flush)
          const yC = G.heightAt(cx, cz);
          const y1 = G.heightAt(ptsCheck[1][0], ptsCheck[1][1]);
          const y2 = G.heightAt(ptsCheck[2][0], ptsCheck[2][1]);
          if (!isFinite(yC) || !isFinite(y1) || !isFinite(y2)) continue;
          if (yC < 1.2 || Math.abs(y1 - y2) > 0.65) continue;

          const ySeat = Math.min(yC, y1, y2) - 0.04;
          const sc = 0.92 + ((wi * 13 + i * 7) % 10) * 0.022;
          placed.push({ x: cx, y: ySeat, z: cz, ry: yaw, sc: sc });
        }
      }
    }

    hedgesBuilt = true;
    if (!placed.length) return;

    if (!hedgeGeo) hedgeGeo = buildSmoothHedgeGeo();
    hedgeMesh = new THREE.InstancedMesh(hedgeGeo, getMat(), placed.length);
    hedgeMesh.name = 'ssp_kerbHedges';
    hedgeMesh.frustumCulled = false;
    hedgeMesh.castShadow = false;
    hedgeMesh.receiveShadow = false;
    hedgeMesh.__mcSkip = 1;
    hedgeMesh.userData.mcRole = 'none';
    hedgeMesh.userData.smoothStreet = 1;

    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const scV = new THREE.Vector3();
    for (let i = 0; i < placed.length; i++) {
      const h = placed[i];
      e.set(0, h.ry, 0);
      q.setFromEuler(e);
      v.set(h.x, h.y, h.z);
      scV.set(h.sc, h.sc, h.sc);
      m4.compose(v, q, scV);
      hedgeMesh.setMatrixAt(i, m4);
    }
    hedgeMesh.instanceMatrix.needsUpdate = true;
    scene.add(hedgeMesh);
    SP.hedgesPlaced = placed.length;
    SP.audit.hedgesPlaced = placed.length;
  }

  // =========================================================================
  // 5. LIVE SCENE UPGRADE SWEEP (cars, trees, kerbside props — zero extra draws!)
  // =========================================================================
  function upgradeMesh(o, newGeo, cloneMat) {
    if (!o || !newGeo) return false;
    if (!o.userData.__sspOrigGeo) o.userData.__sspOrigGeo = o.geometry;
    if (!o.userData.__sspOrigMat) o.userData.__sspOrigMat = o.material;
    o.geometry = newGeo;
    if (cloneMat) {
      const m = getMat().clone();
      if (o.material && o.material.color) m.color.copy(o.material.color);
      o.material = m;
    } else if (o.material !== getMat()) {
      o.material = getMat();
    }
    o.__mcSkip = 1;
    o.userData.mcRole = 'none';
    o.userData.__sspUpgraded = 1;
    return true;
  }

  function sweepScene() {
    if (isOff() || typeof THREE === 'undefined' || typeof scene === 'undefined' || !scene) return;
    const G = W.__gta1524;
    let carsN = 0, propsN = 0, treesN = 0;

    scene.traverse(function (o) {
      if (!o || !o.isMesh || !o.name) return;
      if (o.userData && o.userData.__sspUpgraded) return;
      const nm = o.name;

      // 1. mzProps340 cars (11 vehicle types) -> smooth sculpted 3D cars/vans
      if (nm.indexOf('mzP_car_') === 0) {
        const key = nm.slice(4);
        const g = getCarGeo(key);
        if (g && upgradeMesh(o, g, false)) carsN++;
        return;
      }

      // 2. Parking-lot cars, fallback parked cars & drivable car shell
      if (nm === 'mcCarLot' || nm === 'mcCarVox' || nm === 'mcCarVoxShell') {
        const g = getVoxCarGeo();
        if (g && upgradeMesh(o, g, nm === 'mcCarVoxShell')) carsN++;
        return;
      }

      // 3. mzProps340 kerbside Scottish street props
      if (nm.indexOf('mzP_prop_') === 0) {
        const key = nm.slice(4);
        const g = getPropGeo(key);
        if (g && upgradeMesh(o, g, false)) {
          if (key === 'prop_lamp_post') o.userData.__cbLampUpgraded = true;
          propsN++;
        }
        return;
      }

      // 4. OSM near & far trees (mcTree0..5, mcTree0f..5f)
      if (nm.indexOf('mcTree') === 0) {
        const far = nm.charAt(nm.length - 1) === 'f';
        const idx = parseInt(nm.slice(6), 10) || 0;
        const pal = idx === 3 ? 'con' : (idx === 4 ? 'win' : (idx === 5 ? 'cop' : null));
        const g = getTreeGeo(idx & 3, true, pal, far);
        if (upgradeMesh(o, g, false)) treesN++;
        return;
      }

      // 5. LiDAR trees (mcLidar_ct*, mcLidar_ctt*, mcLidar_cf*, mcLidarG*)
      if (nm.indexOf('mcLidar_') === 0) {
        const sub = nm.slice(8);
        const big = sub.indexOf('ctt') === 0;
        const idx = parseInt(sub.replace(/D/g, ''), 10) || 0;
        const g = getTreeGeo(idx & 3, big, null, false);
        if (upgradeMesh(o, g, false)) treesN++;
        return;
      }
      if (nm.indexOf('mcLidarG') === 0) {
        const k = parseInt(nm.slice(8), 10) || 0;
        const sd = [0, 1, 2, 3, 2, 1][k % 6];
        const pal = [null, null, null, 'con', 'win', 'cop'][k % 6];
        const g = getTreeGeo(sd, true, pal, true);
        if (upgradeMesh(o, g, false)) treesN++;
        return;
      }
    });

    if (carsN) SP.carsUpgraded += carsN;
    if (propsN) SP.propsUpgraded += propsN;
    if (treesN) SP.treesUpgraded += treesN;

    if (G && G.active && !hedgesBuilt) {
      try { buildVerifiedHedges(G); } catch (e) { SP.err = 'hedge ' + String(e); }
    }
    if (SP.carsUpgraded > 0 || SP.treesUpgraded > 0 || SP.propsUpgraded > 0) SP.ready = true;
  }

  SP.sweep = sweepScene;
  setInterval(function () {
    try { sweepScene(); } catch (e) { SP.err = String(e && e.stack || e).slice(0, 300); }
  }, 600);
})(window);
