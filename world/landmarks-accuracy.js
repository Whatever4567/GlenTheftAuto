/* Clydebank / Dalmuir landmark accuracy pass (Skulpter) - GlenTheftAuto v1.2.350
   Standalone additive module. Zero old code deleted. Buildings, castles and Clansmen untouched.
   Off-switch: ?noLandmarksFix=1, window.__noLandmarksFix = 1, or localStorage.noLandmarksFix = '1'.
   Fixes:
     - Titan Crane (Queen's Quay): the live hero crane stood at (3028.0, 4208.0), ~36 m inland from the
       real crane spot (OSM / minimap POI 55.89741, -4.4086 = 3052.5, 4234.7). It is moved back onto the
       real spot, aligned with the quay axis, seated on the concrete apron.
   Exposes window.__landmarksAccuracy with a live audit of every checked landmark. */
(function (W) {
  'use strict';
  function isOff() {
    try {
      if (W.__noLandmarksFix) return true;
      if (/[?&](noLandmarksFix|nolandmarksfix)=1/i.test((W.location && W.location.search) || '')) return true;
      if (W.localStorage && W.localStorage.getItem('noLandmarksFix') === '1') return true;
    } catch (_) {}
    return false;
  }
  const LA = W.__landmarksAccuracy = { ver: '1.0.0', on: false, ready: false, err: null, titan: null, audit: null, added: [] };
  if (isOff()) return;
  LA.on = true;

  // Real Titan Crane position: OSM crane node / game minimap POI, placed 5.0 m inland along the quay so the whole 20.2 m concrete plinth stays on the apron clear of the water.
  const TITAN_REAL = { x: 3047.5, z: 4234.5, rotY: 0.27 };
  const TOWNHALL_ID = 3612682, MALL_ID = 3375104, DALMUIR_STN_BLD = 2404371;
  const PHANTOM_TITAN_SLAB = 3846144;   // skipped by the game itself when realism is on

  function G_() { return W.__gta1524 || null; }
  function groundY(x, z) {
    let y = null;
    try {
      const C = W.__cubeGround;
      if (C && C.ready && !C.disabled && typeof C.heightAt === 'function') { const v = C.heightAt(x, z); if (Number.isFinite(v)) y = v; }
    } catch (_) {}
    if (y === null) { try { const G = G_(); const v = G && G.heightAt ? G.heightAt(x, z) : null; if (Number.isFinite(v)) y = v; } catch (_) {} }
    return y;
  }
  const r2 = v => Math.round(v * 100) / 100;

  // ---------- Titan Crane ----------
  let titanDone = false, titanOrig = null;
  function fixTitan() {
    if (typeof scene === 'undefined' || !scene) return false;
    const t = scene.getObjectByName('clydebankTitanCrane');
    if (!t) return false;
    if (!titanOrig) titanOrig = { x: t.position.x, z: t.position.z, ry: t.rotation.y };
    const gy = groundY(TITAN_REAL.x, TITAN_REAL.z);
    if (gy === null) return false;
    if (Math.abs(t.position.x - TITAN_REAL.x) > 0.01 || Math.abs(t.position.z - TITAN_REAL.z) > 0.01) {
      t.position.x = TITAN_REAL.x; t.position.z = TITAN_REAL.z;
    }
    t.rotation.y = TITAN_REAL.rotY;
    t.position.y = gy;
    t.updateMatrixWorld(true);
    LA.titan = { x: r2(t.position.x), y: r2(t.position.y), z: r2(t.position.z), rotY: r2(t.rotation.y), ground: r2(gy), dy: r2(t.position.y - gy), from: { x: r2(titanOrig.x), z: r2(titanOrig.z) } };
    titanDone = true;
    return true;
  }

  // ---------- geometry helpers for the audit ----------
  function bldById(id) {
    const G = G_(), B = G && G._bld; if (!B || typeof bldTile !== 'function') return null;
    const ti = Math.floor(id / 4096);
    try { const arr = bldTile(ti, true); for (const b of arr) if (b.id === id) return b; } catch (_) {}
    return null;
  }
  function ringOf(b) { const p = b.rings[0], o = []; for (let i = 0; i < p.length; i += 2) o.push([p[i], p[i + 1]]); if (o.length > 1 && o[0][0] === o[o.length - 1][0] && o[0][1] === o[o.length - 1][1]) o.pop(); return o; }
  function cen(r) { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1]; } return [x / r.length, z / r.length]; }
  function pip(r, x, z) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  function segDist(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1; let t = ((px - ax) * dx + (pz - az) * dz) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (ax + dx * t), pz - (az + dz * t)); }
  function insideOrNear(r, x, z, m) { if (pip(r, x, z)) return true; if (m > 0) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if (segDist(x, z, a[0], a[1], b[0], b[1]) <= m) return true; } return false; }

  // collect world-space vertices of visible meshes (optionally filtered) inside a radius
  function vertsNear(cx, cz, R, filter) {
    const out = [];
    if (typeof scene === 'undefined' || !scene || typeof THREE === 'undefined') return out;
    const v = new THREE.Vector3();
    scene.updateMatrixWorld(true);
    scene.traverse(o => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
      let p = o, vis = true; while (p) { if (!p.visible) { vis = false; break; } p = p.parent; }
      if (!vis) return;
      if (filter && !filter(o)) return;
      if (o.isInstancedMesh) return;
      if (!o.geometry.boundingSphere) { try { o.geometry.computeBoundingSphere(); } catch (_) { return; } }
      const bs = o.geometry.boundingSphere; if (!bs) return;
      v.copy(bs.center).applyMatrix4(o.matrixWorld);
      const sc = o.matrixWorld.getMaxScaleOnAxis ? o.matrixWorld.getMaxScaleOnAxis() : 1;
      if (Math.hypot(v.x - cx, v.z - cz) > R + bs.radius * sc) return;
      const a = o.geometry.attributes.position, step = Math.max(1, Math.floor(a.count / 6000));
      for (let i = 0; i < a.count; i += step) { v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); if (Math.hypot(v.x - cx, v.z - cz) <= R) out.push([v.x, v.y, v.z, o.name || (o.parent && o.parent.name) || '']); }
    });
    return out;
  }
  function inLandmarkExtras(o) { let p = o; while (p) { if (p.name === 'landmarksAccuracy') return true; p = p.parent; } return false; }

  LA.runAudit = function () {
    const A = { landmarks: [], overlaps: 0, floating: 0, notes: [] };
    try {
      // Titan Crane
      const t = (typeof scene !== 'undefined' && scene) ? scene.getObjectByName('clydebankTitanCrane') : null;
      const old = (typeof scene !== 'undefined' && scene) ? scene.getObjectByName('TitanCrane') : null;
      if (t) {
        const gy = groundY(t.position.x, t.position.z);
        const box = new THREE.Box3().setFromObject(t);
        const dOsm = Math.hypot(t.position.x - 3052.5, t.position.z - 4234.7);
        const e = { name: 'Titan Crane (Queen\'s Quay)', x: r2(t.position.x), y: r2(t.position.y), z: r2(t.position.z), rotY: r2(t.rotation.y), scale: r2(t.scale.x),
          ground: gy === null ? null : r2(gy), dy: gy === null ? null : r2(t.position.y - gy), distToRealSpot_m: r2(dOsm), oldCraneVisible: !!(old && old.visible),
          baseY: r2(box.min.y), phantomSlabNote: 'OSM footprint ' + PHANTOM_TITAN_SLAB + ' beside the crane is skipped by the game (realism pass)' };
        if (e.dy !== null && Math.abs(e.dy) > 0.25) A.floating++;
        A.landmarks.push(e);
      } else A.notes.push('hero Titan Crane group not found (clydebank props off?)');

      // Town Hall clock tower + shopping centre extras: vertices of unnamed landmark boxes above roof / outside footprint
      const th = bldById(TOWNHALL_ID);
      if (th) {
        const r = ringOf(th), c = cen(r);
        const vs = vertsNear(3117.4, 3835.9, 7.5, o => !inLandmarkExtras(o));
        let top = -1e9, n = 0, sx = 0, sz = 0;
        for (const q of vs) { if (q[1] > top) top = q[1]; }
        for (const q of vs) { if (q[1] > top - 26 && q[1] > (groundY(3117.4, 3835.9) || 0) + 15) { sx += q[0]; sz += q[2]; n++; } }
        const clock = n ? { x: r2(sx / n), z: r2(sz / n), top: r2(top), verts: n } : null;
        A.landmarks.push({ name: 'Clydebank Town Hall (footprint ' + TOWNHALL_ID + ')', footprintCentre: [r2(c[0]), r2(c[1])], h: th.h, clockTowerExpected: [3117.4, 3835.9], clockTowerSeen: clock,
          clockOffset_m: clock ? r2(Math.hypot(clock.x - 3117.4, clock.z - 3835.9)) : null });
      }
      const mall = bldById(MALL_ID);
      if (mall) { const r = ringOf(mall), c = cen(r); A.landmarks.push({ name: 'Clyde Shopping Centre (footprint ' + MALL_ID + ')', footprintCentre: [r2(c[0]), r2(c[1])], h: mall.h, canalSideEntrance: [3342.8, 3592.3] }); }

      // Railway groups
      const rail = (typeof scene !== 'undefined' && scene) ? scene.getObjectByName('DalmuirRail') : null;
      const ead1 = (typeof scene !== 'undefined' && scene) ? scene.getObjectByName('ead1Dalmuir') : null;
      A.landmarks.push({ name: 'Dalmuir / Singer station rail group', dalmuirRailPresent: !!rail, ead1Present: !!ead1 });
      for (const nm of ['eadHeroDalmuirTerrace', 'eadHeroBeardmoreHouse']) {
        const o = (typeof scene !== 'undefined' && scene) ? scene.getObjectByName(nm) : null;
        if (o) { const wp = new THREE.Vector3(); o.getWorldPosition(wp); A.landmarks.push({ name: nm, x: r2(wp.x), y: r2(wp.y), z: r2(wp.z), rotY: r2(o.rotation.y), visible: o.visible }); }
        else A.landmarks.push({ name: nm, present: false });
      }
      const mine = (typeof scene !== 'undefined' && scene) ? scene.getObjectByName('landmarksAccuracy') : null;
      A.addedGroup = mine ? { children: mine.children.length, visible: mine.visible } : null;
    } catch (e) { A.err = String(e && e.stack || e).slice(0, 300); }
    LA.audit = A;
    return A;
  };

  let ticks = 0;
  const iv = setInterval(() => {
    ticks++;
    try {
      const G = G_();
      if (G && G.active && !isOff()) {
        fixTitan();
        if (titanDone && ticks % 4 === 0) LA.runAudit();
        if (titanDone) LA.ready = true;
      }
    } catch (e) { LA.err = String(e && e.stack || e).slice(0, 300); }
    if (ticks > 3000) clearInterval(iv);
  }, 500);
  setInterval(() => { try { if (!isOff() && titanDone) fixTitan(); } catch (_) {} }, 2000);
})(window);
