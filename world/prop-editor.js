/* GlenTheftAuto - Low Car Density Stats & Sims-Style Y Prop Mover/Saver Tool
   Standalone additive module.
   Off-switches:
     - ?fullTraffic=1 (or window.__fullTraffic = 1) restores full parked car density
     - ?noPropEditor=1 (or window.__noPropEditor = 1) disables the Sims prop mover completely
   Zero old code deleted. Castles untouched. */
(function (W) {
  'use strict';

  // ---- Feature 1: Low Car Density helper & stats API ----
  function isFullTraffic() {
    try {
      if (W.__fullTraffic) return true;
      if (/[?&]fullTraffic=1/i.test(W.location.search || '')) return true;
      if (W.localStorage && W.localStorage.getItem('fullTraffic') === '1') return true;
    } catch (_) {}
    return false;
  }
  W.__eadIsFullTraffic = isFullTraffic;

  W.__eadCarStats = function () {
    const full = isFullTraffic();
    let mzParked = 0, lotCars = 0, oldParked = 0, activeTraffic = 0;
    try {
      const MP = W.__mzProps;
      if (MP && MP.on && Array.isArray(MP.cars)) {
        mzParked = MP.cars.length;
      }
    } catch (_) {}
    try {
      if (typeof scene !== 'undefined' && scene && typeof THREE !== 'undefined') {
        const M = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
        scene.traverse(function (o) {
          if (!o || !o.isInstancedMesh || !o.visible || !o.count) return;
          if (o.layers && o.layers.mask === 0) return;
          if (o.name === 'mcCarLot') {
            for (let i = 0; i < o.count; i++) {
              o.getMatrixAt(i, M);
              M.decompose(v, q, sc);
              if (sc.x > 0.01) lotCars++;
            }
          } else if (o.name === 'mcCarVox') {
            for (let i = 0; i < o.count; i++) {
              o.getMatrixAt(i, M);
              M.decompose(v, q, sc);
              if (sc.x > 0.01) oldParked++;
            }
          }
        });
      }
    } catch (_) {}
    return {
      activeTraffic: activeTraffic,
      parkedCars: mzParked + lotCars + oldParked,
      lowDensityOn: !full,
      breakdown: { mzParked: mzParked, lotCars: lotCars, oldParked: oldParked }
    };
  };

  // ---- Feature 2: Sims-Style Y Prop Mover & Saver ----
  try {
    if (/[?&](noPropEditor|nopropeditor)=1/i.test(W.location.search || '')) W.__noPropEditor = 1;
    if (W.localStorage && W.localStorage.getItem('noPropEditor') === '1') W.__noPropEditor = 1;
  } catch (_) {}

  const STORAGE_KEY = 'gta_prop_edits_v1';

  const LABELS = {
    cb_spt_shelters: 'SPT Bus Shelter',
    cb_belisha_poles: 'Belisha Beacon',
    cb_post_boxes: 'Royal Mail Post Box',
    cb_council_bins: 'Council Bin',
    cb_bollards: 'Street Bollard',
    prop_lamp_post: 'Lamp Post',
    prop_wheelie_bin_grey: 'Grey Bin',
    prop_wheelie_bin_blue: 'Blue Bin',
    prop_wheelie_bin_brown: 'Brown Bin',
    prop_bollard: 'Bollard',
    prop_traffic_light: 'Traffic Light',
    prop_bench: 'Street Bench',
    prop_bus_shelter: 'Bus Shelter',
    prop_phone_box: 'Phone Box',
    prop_post_box: 'Post Box',
    prop_road_cone: 'Road Cone',
    prop_fence_railing: 'Railing',
    prop_shop_sign: 'Shop Sign'
  };

  function labelFor(type) {
    if (!type) return 'Street Prop';
    if (LABELS[type]) return LABELS[type];
    return String(type).replace(/^(cb_|mzP_|prop_)/, '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  function makeId(source, type, ox, oz) {
    return source + ':' + type + ':' + Math.round(ox * 2) + ':' + Math.round(oz * 2);
  }

  function loadEdits() {
    try {
      const raw = W.localStorage && W.localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (_) { return {}; }
  }

  function saveEdits(map) {
    try {
      if (W.localStorage) W.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  if (W.__noPropEditor) {
    W.__eadPropEditor = {
      enabled: false,
      active: false,
      getSavedCount: function () { return Object.keys(loadEdits()).length; },
      onYPress: function () { return false; }
    };
    return;
  }

  let edits = loadEdits();
  let held = null;       // { id, source, type, label, im, idx, linkedIm, obj, origX, origY, origZ, origYaw, baseLift, x, y, z, yaw, dy, hidden, snapBefore, followDist, lastPx, lastPz, lastCamYaw }
  let hoverProp = null;
  let ringGrp = null;
  let boxWire = null;
  let toolbarEl = null;
  let hintEl = null;
  let toastEl = null;
  let toastTimer = null;
  let resetConfirmAt = 0;
  let gpPrev = { lb: false, rb: false, up: false, down: false, b: false };
  let appliedCb = false;

  function getG() { return W.__gta1524 || null; }

  function groundH(x, z) {
    const G = getG();
    try {
      if (G && typeof G.heightAt === 'function') {
        const h = G.heightAt(x, z);
        if (Number.isFinite(h)) return h;
      }
      if (typeof terrainHeight === 'function') {
        const h = terrainHeight(x, z);
        if (Number.isFinite(h)) return h;
      }
    } catch (_) {}
    return 0;
  }

  function getPlayerPos() {
    const G = getG();
    if (G && G.inCar && G.car) return { x: G.car.x, y: G.car.y || 0, z: G.car.z };
    if (typeof P !== 'undefined' && P) return { x: P.x, y: P.y || 0, z: P.z };
    if (typeof camera !== 'undefined' && camera) return { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    return { x: 0, y: 0, z: 0 };
  }

  function getCamDir() {
    const d = new THREE.Vector3(0, 0, -1);
    try {
      if (typeof camera !== 'undefined' && camera) camera.getWorldDirection(d);
    } catch (_) {}
    return d;
  }

  function showToast(msg) {
    ensureUI();
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.style.opacity = '1';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (toastEl) toastEl.style.opacity = '0';
    }, 2200);
  }

  // ---- Build Sims-style glowing ground ring + subtle wireframe bounding box ----
  function ensureHelpers() {
    if (typeof THREE === 'undefined' || typeof scene === 'undefined' || !scene) return false;
    if (!ringGrp) {
      ringGrp = new THREE.Group();
      ringGrp.name = '__eadPropRing';
      ringGrp.visible = false;
      ringGrp.renderOrder = 999;

      const outerGeo = new THREE.RingGeometry(0.95, 1.18, 40);
      outerGeo.rotateX(-Math.PI / 2);
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0x00ffc8, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false
      });
      const outer = new THREE.Mesh(outerGeo, outerMat);
      outer.name = 'outerRing';
      ringGrp.add(outer);

      const innerGeo = new THREE.CircleGeometry(0.95, 40);
      innerGeo.rotateX(-Math.PI / 2);
      const innerMat = new THREE.MeshBasicMaterial({
        color: 0x00e6a8, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false
      });
      const inner = new THREE.Mesh(innerGeo, innerMat);
      ringGrp.add(inner);

      // Forward facing chevron arrow on ring (+Z)
      const arrowShape = new THREE.Shape();
      arrowShape.moveTo(0, 1.55);
      arrowShape.lineTo(-0.28, 1.16);
      arrowShape.lineTo(0.28, 1.16);
      arrowShape.closePath();
      const arrowGeo = new THREE.ShapeGeometry(arrowShape);
      arrowGeo.rotateX(Math.PI / 2);
      const arrowMat = new THREE.MeshBasicMaterial({
        color: 0x66ffdd, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false
      });
      const arrow = new THREE.Mesh(arrowGeo, arrowMat);
      ringGrp.add(arrow);

      scene.add(ringGrp);
    }
    if (!boxWire) {
      const bGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
      const bMat = new THREE.LineBasicMaterial({ color: 0x00ffc8, transparent: true, opacity: 0.9 });
      boxWire = new THREE.LineSegments(bGeo, bMat);
      boxWire.name = '__eadPropBox';
      boxWire.visible = false;
      boxWire.renderOrder = 999;
      scene.add(boxWire);
    }
    return true;
  }

  function updateHelpers() {
    if (!held || !ensureHelpers()) {
      if (ringGrp) ringGrp.visible = false;
      if (boxWire) boxWire.visible = false;
      return;
    }
    const gy = groundH(held.x, held.z);
    let bw = 1.2, bh = 2.0, bd = 1.2, cy = held.y + 1.0, radius = 1.1;
    try {
      if (held.im && held.im.geometry) {
        if (!held.im.geometry.boundingBox) held.im.geometry.computeBoundingBox();
        const bb = held.im.geometry.boundingBox;
        if (bb) {
          bw = Math.max(0.55, bb.max.x - bb.min.x);
          bh = Math.max(0.6, bb.max.y - bb.min.y);
          bd = Math.max(0.55, bb.max.z - bb.min.z);
          cy = held.y + (bb.min.y + bb.max.y) * 0.5;
          radius = Math.max(0.75, Math.min(3.2, Math.hypot(bw, bd) * 0.58));
        }
      } else if (held.obj) {
        const bb = new THREE.Box3().setFromObject(held.obj);
        if (!bb.isEmpty()) {
          const sz = new THREE.Vector3(), ct = new THREE.Vector3();
          bb.getSize(sz); bb.getCenter(ct);
          bw = Math.max(0.55, sz.x); bh = Math.max(0.6, sz.y); bd = Math.max(0.55, sz.z);
          cy = ct.y;
          radius = Math.max(0.75, Math.min(3.2, Math.hypot(bw, bd) * 0.58));
        }
      }
    } catch (_) {}

    ringGrp.visible = true;
    ringGrp.position.set(held.x, Math.max(gy, held.y) + 0.05, held.z);
    ringGrp.rotation.set(0, held.yaw, 0);
    ringGrp.scale.set(radius, 1, radius);

    boxWire.visible = true;
    boxWire.position.set(held.x, cy, held.z);
    boxWire.rotation.set(0, held.yaw, 0);
    boxWire.scale.set(bw + 0.08, bh + 0.08, bd + 0.08);
  }

  // ---- Write transform to the underlying prop mesh/instance ----
  const _M4 = new THREE.Matrix4();
  const _Q = new THREE.Quaternion();
  const _E = new THREE.Euler();
  const _V = new THREE.Vector3();
  const _S1 = new THREE.Vector3(1, 1, 1);
  const _S0 = new THREE.Vector3(0, 0, 0);

  function composeMat(x, y, z, yaw, hidden) {
    _E.set(0, yaw || 0, 0);
    _Q.setFromEuler(_E);
    _V.set(x, y, z);
    _M4.compose(_V, _Q, hidden ? _S0 : _S1);
    return _M4;
  }

  function applyTransformToProp(p) {
    if (!p) return;
    if (p.source === 'cb' && p.im) {
      composeMat(p.x, p.y, p.z, p.yaw, !!p.hidden);
      p.im.setMatrixAt(p.idx, _M4);
      p.im.instanceMatrix.needsUpdate = true;
      if (p.im.computeBoundingSphere) p.im.computeBoundingSphere();
      if (p.cbSpot) {
        p.cbSpot.__peLocked = 1;
        p.cbSpot.x = p.x;
        p.cbSpot.z = p.z;
        p.cbSpot.yaw = p.yaw;
      }
      if (p.linkedIm) {
        p.linkedIm.setMatrixAt(p.idx, _M4);
        p.linkedIm.instanceMatrix.needsUpdate = true;
        if (p.linkedIm.computeBoundingSphere) p.linkedIm.computeBoundingSphere();
      }
      if (p.linkedSpot) {
        p.linkedSpot.__peLocked = 1;
        p.linkedSpot.x = p.x;
        p.linkedSpot.z = p.z;
        p.linkedSpot.yaw = p.yaw;
      }
    } else if (p.source === 'mz' && p.im) {
      composeMat(p.x, p.y, p.z, p.yaw, !!p.hidden);
      p.im.setMatrixAt(p.idx, _M4);
      p.im.instanceMatrix.needsUpdate = true;
      if (p.mzRec) {
        p.mzRec.x = p.x;
        p.mzRec.y = p.y;
        p.mzRec.z = p.z;
        p.mzRec.yaw = p.yaw;
        p.mzRec.hidden = !!p.hidden;
      }
    } else if (p.source === 'obj' && p.obj) {
      p.obj.position.set(p.x, p.y, p.z);
      p.obj.rotation.y = p.yaw;
      p.obj.visible = !p.hidden;
    }
  }

  // ---- Hook called by glx-mzprops340 on every refresh() ----
  function applyToMzItem(it, Pv, E, S1) {
    if (!it || it[4] !== 'prop') return false;
    const id = makeId('mz', it[0], it[1], it[2]);
    // If currently held, use live held coordinates
    if (held && held.id === id) {
      if (held.hidden) { S1.set(0, 0, 0); return true; }
      Pv.set(held.x, held.y, held.z);
      E.set(0, held.yaw, 0);
      S1.set(1, 1, 1);
      return true;
    }
    const ed = edits[id];
    if (!ed) return false;
    if (ed.hidden) { S1.set(0, 0, 0); return true; }
    const gy = groundH(ed.x, ed.z);
    const y = (typeof ed.dy === 'number') ? (gy + 0.18 + ed.dy) : ed.y;
    Pv.set(ed.x, y, ed.z);
    E.set(0, ed.yaw, 0);
    S1.set(1, 1, 1);
    return true;
  }

  // ---- Re-apply all saved edits to clydebank-props & standalone objects ----
  function reapplyClydebankProps() {
    const CP = W.__clydebankProps;
    if (!CP || !CP.ready || !Array.isArray(CP._reg)) return false;
    let belishaGlobes = null;
    for (const r of CP._reg) {
      if (r.im && r.im.name === 'cb_belisha_globes') belishaGlobes = r;
    }
    let applied = 0;
    for (const r of CP._reg) {
      if (!r || !r.im || !Array.isArray(r.list)) continue;
      if (r.im.name === 'cb_belisha_globes') continue;
      let dirty = false, gDirty = false;
      for (let i = 0; i < r.list.length; i++) {
        const sp = r.list[i];
        if (sp.__origX == null) { sp.__origX = sp.x; sp.__origZ = sp.z; sp.__origYaw = sp.yaw || 0; }
        const id = makeId('cb', r.im.name, sp.__origX, sp.__origZ);
        const ed = edits[id];
        if (!ed) continue;
        const gy = groundH(ed.x, ed.z);
        const y = ed.hidden ? gy : (gy + (sp.lift || 0) + (ed.dy || 0));
        composeMat(ed.x, y, ed.z, ed.yaw, !!ed.hidden);
        r.im.setMatrixAt(i, _M4);
        sp.__peLocked = 1;
        sp.x = ed.x; sp.z = ed.z; sp.yaw = ed.yaw;
        dirty = true;
        if (r.im.name === 'cb_belisha_poles' && belishaGlobes && i < belishaGlobes.list.length) {
          belishaGlobes.im.setMatrixAt(i, _M4);
          belishaGlobes.list[i].__peLocked = 1;
          belishaGlobes.list[i].x = ed.x; belishaGlobes.list[i].z = ed.z;
          gDirty = true;
        }
        applied++;
      }
      if (dirty) {
        r.im.instanceMatrix.needsUpdate = true;
        if (r.im.computeBoundingSphere) r.im.computeBoundingSphere();
      }
      if (gDirty && belishaGlobes) {
        belishaGlobes.im.instanceMatrix.needsUpdate = true;
        if (belishaGlobes.im.computeBoundingSphere) belishaGlobes.im.computeBoundingSphere();
      }
    }
    appliedCb = true;
    return applied > 0;
  }

  function reapplyAll() {
    reapplyClydebankProps();
    try {
      const MP = W.__mzProps;
      if (MP && typeof MP.forceRefresh === 'function') MP.forceRefresh();
    } catch (_) {}
  }

  // ---- Discover all candidate props near player ----
  function collectCandidates(px, pz, maxDist) {
    const out = [];
    const M = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3(), eu = new THREE.Euler();

    // 1. Clydebank street props (SPT shelters, Belisha beacons, Royal Mail post boxes, council bins, bollards)
    const CP = W.__clydebankProps;
    if (CP && CP.ready && Array.isArray(CP._reg)) {
      let globeReg = null;
      for (const r of CP._reg) if (r.im && r.im.name === 'cb_belisha_globes') globeReg = r;
      for (const r of CP._reg) {
        if (!r || !r.im || !Array.isArray(r.list) || r.im.name === 'cb_belisha_globes') continue;
        for (let i = 0; i < r.list.length; i++) {
          const sp = r.list[i];
          if (sp.__origX == null) { sp.__origX = sp.x; sp.__origZ = sp.z; sp.__origYaw = sp.yaw || 0; }
          r.im.getMatrixAt(i, M);
          M.decompose(pos, quat, scl);
          if (scl.x < 0.01) continue; // hidden
          const d = Math.hypot(pos.x - px, pos.z - pz);
          if (d > maxDist) continue;
          eu.setFromQuaternion(quat, 'YXZ');
          const id = makeId('cb', r.im.name, sp.__origX, sp.__origZ);
          const gy = groundH(pos.x, pos.z);
          out.push({
            id: id,
            source: 'cb',
            type: r.im.name,
            label: labelFor(r.im.name),
            im: r.im,
            idx: i,
            cbSpot: sp,
            linkedIm: (r.im.name === 'cb_belisha_poles' && globeReg) ? globeReg.im : null,
            linkedSpot: (r.im.name === 'cb_belisha_poles' && globeReg && i < globeReg.list.length) ? globeReg.list[i] : null,
            origX: sp.__origX,
            origZ: sp.__origZ,
            origYaw: sp.__origYaw,
            baseLift: sp.lift || 0,
            x: pos.x,
            y: pos.y,
            z: pos.z,
            yaw: eu.y,
            dy: pos.y - (gy + (sp.lift || 0)),
            dist: d
          });
        }
      }
    }

    // 2. Modelz street props (lamp posts, bins, benches, bollards, traffic lights, phone boxes, post boxes, etc.)
    const MP = W.__mzProps;
    if (MP && MP.on && Array.isArray(MP._propItems)) {
      for (let i = 0; i < MP._propItems.length; i++) {
        const rec = MP._propItems[i];
        if (!rec || rec.hidden || !rec.im) continue;
        const d = Math.hypot(rec.x - px, rec.z - pz);
        if (d > maxDist) continue;
        const id = makeId('mz', rec.nm, rec.origX, rec.origZ);
        const gy = groundH(rec.x, rec.z);
        out.push({
          id: id,
          source: 'mz',
          type: rec.nm,
          label: labelFor(rec.nm),
          im: rec.im,
          idx: rec.k,
          mzRec: rec,
          origX: rec.origX,
          origZ: rec.origZ,
          origYaw: rec.origYaw,
          baseLift: 0.18,
          x: rec.x,
          y: rec.y,
          z: rec.z,
          yaw: rec.yaw,
          dy: rec.y - (gy + 0.18),
          dist: d
        });
      }
    }

    // 3. Standalone THREE.Mesh / THREE.Group props marked with userData.isProp
    try {
      if (typeof scene !== 'undefined' && scene) {
        scene.traverse(function (o) {
          if (!o || !o.visible || o.isInstancedMesh || !o.userData || !o.userData.isProp) return;
          const d = Math.hypot(o.position.x - px, o.position.z - pz);
          if (d > maxDist) return;
          if (o.userData.__origX == null) { o.userData.__origX = o.position.x; o.userData.__origZ = o.position.z; }
          const nm = o.name || 'street_prop';
          const gy = groundH(o.position.x, o.position.z);
          out.push({
            id: makeId('obj', nm, o.userData.__origX, o.userData.__origZ),
            source: 'obj',
            type: nm,
            label: labelFor(nm),
            obj: o,
            origX: o.userData.__origX,
            origZ: o.userData.__origZ,
            origYaw: o.rotation.y || 0,
            baseLift: 0,
            x: o.position.x,
            y: o.position.y,
            z: o.position.z,
            yaw: o.rotation.y || 0,
            dy: o.position.y - gy,
            dist: d
          });
        });
      }
    } catch (_) {}

    return out;
  }

  function findTargetProp(maxDist, anyDir) {
    const pp = getPlayerPos();
    const list = collectCandidates(pp.x, pp.z, maxDist || 8.5);
    if (!list.length) return null;
    const camPos = (typeof camera !== 'undefined' && camera) ? camera.position : new THREE.Vector3(pp.x, pp.y + 1.6, pp.z);
    const camDir = getCamDir();
    let best = null, bestScore = 1e9;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const dx = c.x - camPos.x, dy = (c.y + 0.9) - camPos.y, dz = c.z - camPos.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      const dot = (dx * camDir.x + dy * camDir.y + dz * camDir.z) / len;
      if (!anyDir && dot < 0.15 && c.dist > 3.2) continue;
      // Lower score is better: strongly favor props near the crosshair ray
      const anglePenalty = (1 - Math.max(-1, Math.min(1, dot))) * 6.5;
      const score = c.dist + anglePenalty;
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  // ---- Pick / Move / Rotate / Height / Hide / Save / Cancel ----
  function startHold(cand) {
    if (!cand) return null;
    const pp = getPlayerPos();
    const camDir = getCamDir();
    held = Object.assign({}, cand, {
      hidden: false,
      snapBefore: { x: cand.x, y: cand.y, z: cand.z, yaw: cand.yaw, dy: cand.dy, hidden: false },
      followDist: Math.max(2.6, Math.min(6.0, cand.dist)),
      lastPx: pp.x,
      lastPz: pp.z,
      lastCamYaw: Math.atan2(camDir.x, camDir.z)
    });
    ensureUI();
    updateToolbar();
    updateHelpers();
    if (hintEl) hintEl.style.display = 'none';
    showToast('Moving ' + held.label + ' - press Y or Place & Save');
    return held;
  }

  function pickNearest() {
    if (held) return held;
    const cand = findTargetProp(8.5, false) || findTargetProp(120, true);
    if (!cand) return null;
    return startHold(cand);
  }

  function moveBy(dx, dz) {
    if (!held) return false;
    held.x += (dx || 0);
    held.z += (dz || 0);
    const gy = groundH(held.x, held.z);
    held.y = gy + held.baseLift + (held.dy || 0);
    applyTransformToProp(held);
    updateHelpers();
    updateToolbar();
    return true;
  }

  function rotateBy(deg) {
    if (!held) return false;
    held.yaw += ((deg || 0) * Math.PI) / 180;
    applyTransformToProp(held);
    updateHelpers();
    updateToolbar();
    return true;
  }

  function nudgeHeight(deltaY) {
    if (!held) return false;
    held.dy = Math.max(-2.5, Math.min(6.0, (held.dy || 0) + (deltaY || 0)));
    const gy = groundH(held.x, held.z);
    held.y = gy + held.baseLift + held.dy;
    applyTransformToProp(held);
    updateHelpers();
    updateToolbar();
    return true;
  }

  function persistHeld(asHidden) {
    if (!held) return false;
    held.hidden = !!asHidden;
    applyTransformToProp(held);
    edits[held.id] = {
      id: held.id,
      source: held.source,
      type: held.type,
      label: held.label,
      origX: +held.origX.toFixed(3),
      origZ: +held.origZ.toFixed(3),
      x: +held.x.toFixed(3),
      y: +held.y.toFixed(3),
      z: +held.z.toFixed(3),
      yaw: +held.yaw.toFixed(4),
      dy: +(held.dy || 0).toFixed(3),
      hidden: !!held.hidden,
      updatedAt: new Date().toISOString()
    };
    saveEdits(edits);
    const lbl = held.label;
    held = null;
    updateHelpers();
    updateToolbar();
    showToast((asHidden ? 'Hidden & Saved: ' : 'Saved: ') + lbl + ' (' + Object.keys(edits).length + ' total)');
    return true;
  }

  function placeAndSave() { return persistHeld(false); }
  function hideCurrent() { return persistHeld(true); }

  function cancel() {
    if (!held) return false;
    const b = held.snapBefore;
    held.x = b.x; held.y = b.y; held.z = b.z; held.yaw = b.yaw; held.dy = b.dy; held.hidden = false;
    applyTransformToProp(held);
    held = null;
    updateHelpers();
    updateToolbar();
    showToast('Cancelled move');
    return true;
  }

  function exportJson() {
    const payload = {
      version: 'gta_prop_edits_v1',
      exportedAt: new Date().toISOString(),
      count: Object.keys(edits).length,
      edits: Object.values(edits)
    };
    const text = JSON.stringify(payload, null, 2);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(function () {});
      }
    } catch (_) {}
    try {
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'glentheftauto-prop-layout.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 300);
    } catch (_) {}
    showToast('Exported ' + payload.count + ' saved prop edits!');
    return text;
  }

  function clearSaved() {
    edits = {};
    saveEdits(edits);
    if (held) cancel();
    // Restore locked Clydebank props back to original spots
    const CP = W.__clydebankProps;
    if (CP && CP.ready && Array.isArray(CP._reg)) {
      let globeReg = null;
      for (const r of CP._reg) if (r.im && r.im.name === 'cb_belisha_globes') globeReg = r;
      for (const r of CP._reg) {
        if (!r || !r.im || !Array.isArray(r.list) || r.im.name === 'cb_belisha_globes') continue;
        let dirty = false, gDirty = false;
        for (let i = 0; i < r.list.length; i++) {
          const sp = r.list[i];
          if (sp.__origX != null && sp.__peLocked) {
            sp.x = sp.__origX; sp.z = sp.__origZ; sp.yaw = sp.__origYaw || 0;
            sp.__peLocked = 0;
            const gy = groundH(sp.x, sp.z);
            composeMat(sp.x, gy + (sp.lift || 0), sp.z, sp.yaw, false);
            r.im.setMatrixAt(i, _M4);
            dirty = true;
            if (r.im.name === 'cb_belisha_poles' && globeReg && i < globeReg.list.length) {
              globeReg.im.setMatrixAt(i, _M4);
              globeReg.list[i].__peLocked = 0;
              gDirty = true;
            }
          }
        }
        if (dirty) r.im.instanceMatrix.needsUpdate = true;
        if (gDirty && globeReg) globeReg.im.instanceMatrix.needsUpdate = true;
      }
    }
    try {
      const MP = W.__mzProps;
      if (MP && typeof MP.forceRefresh === 'function') MP.forceRefresh();
    } catch (_) {}
    showToast('Reset all saved prop edits');
    return true;
  }

  // ---- Compact Mobile-Friendly Sims Toolbar & Subtle HUD Hint ----
  function ensureUI() {
    if (toolbarEl) return;
    const style = document.createElement('style');
    style.id = 'ead-prop-editor-css';
    style.textContent = `
      #eadPropBar {
        position: fixed; top: 10px; left: 50%; transform: translateX(-50%);
        z-index: 99990; display: none; flex-direction: column; align-items: center; gap: 6px;
        background: rgba(10, 18, 26, 0.86); border: 1.5px solid rgba(0, 255, 200, 0.65);
        border-radius: 12px; padding: 7px 10px; color: #eafff9;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        box-shadow: 0 6px 24px rgba(0, 255, 200, 0.22); backdrop-filter: blur(6px);
        max-width: 96vw; pointer-events: auto; user-select: none; -webkit-user-select: none;
      }
      #eadPropBar .pe-title {
        font-size: 12px; font-weight: 700; letter-spacing: 0.4px; color: #66ffdd;
        display: flex; align-items: center; gap: 8px; white-space: nowrap;
      }
      #eadPropBar .pe-row {
        display: flex; flex-wrap: wrap; justify-content: center; gap: 5px;
      }
      #eadPropBar button {
        background: rgba(255, 255, 255, 0.10); color: #f2fffa; border: 1px solid rgba(102, 255, 221, 0.35);
        border-radius: 8px; padding: 5px 9px; font-size: 12px; font-weight: 600;
        cursor: pointer; touch-action: manipulation; line-height: 1.15;
      }
      #eadPropBar button:active { transform: scale(0.95); }
      #eadPropBar button.pe-save {
        background: linear-gradient(135deg, #00c996, #009e78); border-color: #66ffdd; color: #041c15; font-weight: 800;
      }
      #eadPropBar button.pe-danger {
        background: rgba(220, 50, 60, 0.28); border-color: rgba(255, 110, 120, 0.55); color: #ffd4d8;
      }
      #eadPropHint {
        position: fixed; bottom: 86px; left: 50%; transform: translateX(-50%);
        z-index: 99980; display: none; pointer-events: none;
        background: rgba(10, 18, 26, 0.78); border: 1px solid rgba(0, 255, 200, 0.55);
        color: #80ffe6; border-radius: 999px; padding: 5px 13px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 12px; font-weight: 700; letter-spacing: 0.3px;
        box-shadow: 0 3px 12px rgba(0, 0, 0, 0.4);
      }
      #eadPropToast {
        position: fixed; top: 96px; left: 50%; transform: translateX(-50%);
        z-index: 99995; pointer-events: none; opacity: 0; transition: opacity 0.25s ease;
        background: rgba(0, 42, 34, 0.90); border: 1px solid #00ffc8;
        color: #b8fff0; border-radius: 8px; padding: 5px 12px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 12px; font-weight: 600;
      }
    `;
    document.head.appendChild(style);

    toolbarEl = document.createElement('div');
    toolbarEl.id = 'eadPropBar';
    toolbarEl.innerHTML = `
      <div class="pe-title"><span id="eadPropLbl">SIMS PROP MOVER</span><span id="eadPropMeta" style="opacity:.82;font-weight:500;"></span></div>
      <div class="pe-row">
        <button data-pe="rotL" title="Rotate Left (Q / LB)">&#x21BA; -15&deg;</button>
        <button data-pe="rotR" title="Rotate Right (E / RB)">&#x21BB; +15&deg;</button>
        <button data-pe="up" title="Raise (+0.1m)">&#x2191; Up</button>
        <button data-pe="down" title="Lower (-0.1m)">&#x2193; Down</button>
        <button data-pe="hide" class="pe-danger" title="Hide Prop">&#x1F5D1; Hide</button>
        <button data-pe="save" class="pe-save" title="Place & Save (Y)">&#x2713; Place &amp; Save</button>
        <button data-pe="cancel" title="Cancel (Esc)">&#x2715; Cancel</button>
        <button data-pe="export" title="Export JSON">&#x1F4CB; Export</button>
        <button data-pe="reset" id="eadPropResetBtn" class="pe-danger" title="Reset All Saved">&#x21BA; Reset All</button>
      </div>
    `;
    toolbarEl.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    toolbarEl.addEventListener('click', function (e) {
      e.stopPropagation();
      const btn = e.target && e.target.closest ? e.target.closest('button[data-pe]') : null;
      if (!btn) return;
      const act = btn.getAttribute('data-pe');
      if (act === 'rotL') rotateBy(-15);
      else if (act === 'rotR') rotateBy(15);
      else if (act === 'up') nudgeHeight(0.1);
      else if (act === 'down') nudgeHeight(-0.1);
      else if (act === 'hide') hideCurrent();
      else if (act === 'save') placeAndSave();
      else if (act === 'cancel') cancel();
      else if (act === 'export') exportJson();
      else if (act === 'reset') {
        const now = Date.now();
        if (now - resetConfirmAt < 4000) {
          resetConfirmAt = 0;
          btn.textContent = '\u21BA Reset All';
          clearSaved();
        } else {
          resetConfirmAt = now;
          btn.textContent = 'Confirm Reset?';
          setTimeout(function () {
            if (resetConfirmAt && Date.now() - resetConfirmAt >= 3900) {
              resetConfirmAt = 0;
              btn.textContent = '\u21BA Reset All';
            }
          }, 4000);
        }
      }
    });
    document.body.appendChild(toolbarEl);

    hintEl = document.createElement('div');
    hintEl.id = 'eadPropHint';
    document.body.appendChild(hintEl);

    toastEl = document.createElement('div');
    toastEl.id = 'eadPropToast';
    document.body.appendChild(toastEl);
  }

  function updateToolbar() {
    if (!toolbarEl) return;
    if (!held) {
      toolbarEl.style.display = 'none';
      return;
    }
    toolbarEl.style.display = 'flex';
    const lbl = document.getElementById('eadPropLbl');
    const meta = document.getElementById('eadPropMeta');
    const deg = Math.round(((held.yaw * 180 / Math.PI) % 360 + 360) % 360);
    if (lbl) lbl.textContent = 'SIMS PROP MOVER \u00B7 ' + held.label;
    if (meta) meta.textContent = 'X ' + held.x.toFixed(1) + '  Z ' + held.z.toFixed(1) + '  ' + deg + '\u00B0  (' + Object.keys(edits).length + ' saved)';
  }

  // ---- Keyboard shortcuts while holding a prop ----
  document.addEventListener('keydown', function (e) {
    if (!held) return;
    if (e.code === 'KeyQ') { rotateBy(-15); e.stopImmediatePropagation(); e.preventDefault(); }
    else if (e.code === 'KeyE') { rotateBy(15); e.stopImmediatePropagation(); e.preventDefault(); }
    else if (e.code === 'BracketRight' || e.code === 'PageUp') { nudgeHeight(0.1); e.stopImmediatePropagation(); e.preventDefault(); }
    else if (e.code === 'BracketLeft' || e.code === 'PageDown') { nudgeHeight(-0.1); e.stopImmediatePropagation(); e.preventDefault(); }
    else if (e.code === 'Escape') { cancel(); e.stopImmediatePropagation(); e.preventDefault(); }
    else if (e.code === 'Delete' || e.code === 'Backspace') { hideCurrent(); e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);

  // ---- Main Y-button integration (never breaks entering/exiting cars!) ----
  function onYPress(enterScoreFn) {
    const G = getG();
    if (!G || !G.active) return false;
    if (G.inCar) return false;
    if (held) {
      placeAndSave();
      return true;
    }
    let carHit = null;
    try { if (typeof enterScoreFn === 'function') carHit = enterScoreFn(true); } catch (_) {}
    const prop = findTargetProp(8.5, false);
    if (carHit && carHit.d < 6 && (!prop || carHit.d <= prop.dist)) {
      return false; // let normal car-enter take priority
    }
    if (prop) {
      startHold(prop);
      return true;
    }
    return false;
  }

  // ---- Animation / tick loop: smooth walk/look follow, ring pulse, gamepad LB/RB, subtle HUD hint ----
  let lastHintScan = 0;
  function frameTick() {
    requestAnimationFrame(frameTick);
    const G = getG();
    if (!G || !G.active) {
      if (hintEl) hintEl.style.display = 'none';
      return;
    }
    if (!appliedCb && W.__clydebankProps && W.__clydebankProps.ready) {
      reapplyClydebankProps();
    }

    const now = performance.now();
    if (held) {
      // Smoothly glide held prop in front of player when player walks or turns camera
      const pp = getPlayerPos();
      const camDir = getCamDir();
      const camYaw = Math.atan2(camDir.x, camDir.z);
      const movedP = Math.hypot(pp.x - held.lastPx, pp.z - held.lastPz);
      const turnedC = Math.abs(Math.atan2(Math.sin(camYaw - held.lastCamYaw), Math.cos(camYaw - held.lastCamYaw)));
      if (movedP > 0.04 || turnedC > 0.025) {
        const flatLen = Math.hypot(camDir.x, camDir.z) || 1;
        const fx = camDir.x / flatLen, fz = camDir.z / flatLen;
        const tx = pp.x + fx * held.followDist;
        const tz = pp.z + fz * held.followDist;
        held.x += (tx - held.x) * 0.35;
        held.z += (tz - held.z) * 0.35;
        const gy = groundH(held.x, held.z);
        held.y = gy + held.baseLift + (held.dy || 0);
        held.lastPx = pp.x;
        held.lastPz = pp.z;
        held.lastCamYaw = camYaw;
        applyTransformToProp(held);
        updateHelpers();
        updateToolbar();
      }

      // Gentle pulse on Sims selection ring
      if (ringGrp && ringGrp.visible) {
        const pulse = 0.78 + 0.22 * Math.sin(now * 0.006);
        const outer = ringGrp.getObjectByName('outerRing');
        if (outer && outer.material) outer.material.opacity = pulse;
      }

      // Gamepad controls while holding: LB (-15 deg), RB (+15 deg), DPad Up/Down (height), B (cancel)
      try {
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        for (let i = 0; i < pads.length; i++) {
          const gp = pads[i];
          if (!gp || !gp.buttons) continue;
          const lb = !!(gp.buttons[4] && gp.buttons[4].pressed);
          const rb = !!(gp.buttons[5] && gp.buttons[5].pressed);
          const up = !!(gp.buttons[12] && gp.buttons[12].pressed);
          const dn = !!(gp.buttons[13] && gp.buttons[13].pressed);
          const bb = !!(gp.buttons[1] && gp.buttons[1].pressed);
          if (lb && !gpPrev.lb) rotateBy(-15);
          if (rb && !gpPrev.rb) rotateBy(15);
          if (up && !gpPrev.up) nudgeHeight(0.1);
          if (dn && !gpPrev.down) nudgeHeight(-0.1);
          if (bb && !gpPrev.b) cancel();
          gpPrev = { lb, rb, up, down: dn, b: bb };
          break;
        }
      } catch (_) {}
    } else if (now - lastHintScan > 250) {
      lastHintScan = now;
      if (G.inCar) {
        if (hintEl) hintEl.style.display = 'none';
      } else {
        hoverProp = findTargetProp(8.0, false);
        ensureUI();
        if (hoverProp && hintEl) {
          hintEl.textContent = 'Y: Move Prop (' + hoverProp.label + ')';
          hintEl.style.display = 'block';
        } else if (hintEl) {
          hintEl.style.display = 'none';
        }
      }
    }
  }
  requestAnimationFrame(frameTick);

  // ---- Public API ----
  W.__eadPropEditor = {
    enabled: true,
    get active() { return !!held; },
    pickNearest: pickNearest,
    moveBy: moveBy,
    rotateBy: rotateBy,
    nudgeHeight: nudgeHeight,
    hideCurrent: hideCurrent,
    placeAndSave: placeAndSave,
    cancel: cancel,
    getSavedCount: function () { return Object.keys(edits).length; },
    exportJson: exportJson,
    clearSaved: clearSaved,
    reapplyAll: reapplyAll,
    applyToMzItem: applyToMzItem,
    onYPress: onYPress,
    getState: function () {
      return {
        enabled: true,
        active: !!held,
        savedCount: Object.keys(edits).length,
        held: held ? {
          id: held.id, source: held.source, type: held.type, label: held.label,
          x: +held.x.toFixed(3), y: +held.y.toFixed(3), z: +held.z.toFixed(3),
          yaw: +held.yaw.toFixed(4), dy: +(held.dy || 0).toFixed(3)
        } : null,
        edits: edits
      };
    }
  };
})(window);
