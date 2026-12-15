// v1.2.286 GLX-CAMROLL286: GTA third-person camera is built from yaw and pitch only (no roll), pitch clamped to +/-1.5.
// Static checks plus a small simulation of the old look-at against the new yaw/pitch build. Usage: node tests/v286-gta-cam-roll.mjs
import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url'; import assert from 'node:assert/strict';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'game.html'), 'utf8');
let k = 0; const ok = (c, l) => { assert.ok(c, l); console.log('ok ' + (++k) + ' ' + l); };

const a0 = html.indexOf('/* >>> GLX-CAMROLL286'), a1 = html.indexOf('/* <<< GLX-CAMROLL286 */');
ok(a0 > 0 && a1 > a0, 'GLX-CAMROLL286 block is marked');
const blk = html.slice(a0, a1);
ok(blk.includes('window.__noCamRoll') && blk.includes('nocamroll'), 'off switches __noCamRoll and ?nocamroll are in the block');
ok(blk.includes("camera.up.set(0, 1, 0)") && blk.includes("'YXZ'") && /rotation\.set\(pit286, [^)]*, 0, 'YXZ'\)/.test(blk), 'camera.up reset, order YXZ, roll 0');
ok(/1\.5\b/.test(blk) && blk.includes('-1.5'), 'pitch is clamped to +/-1.5 rad');
ok(html.includes('camera.lookAt(cp.x + fx * lb267 * cq * 10') && html.includes('const LIM = 1.4835'), 'the old look-at and the 1.4835 clamp are still there (nothing deleted)');
const ver = (html.match(/const GAME_VERSION = '([\d.]+)'/) || [])[1], vj = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).v;
const top = (html.match(/window\.PATCH_NOTES = \[\n\{"v":"v([\d.]+)"/) || [])[1];
ok(ver === vj && ver === top && ver >= '1.2.286', 'GAME_VERSION, version.json, top patch note agree (' + ver + '/' + vj + '/' + top + ')');
const n0 = html.indexOf('{"v":"v1.2.286"'), n1 = html.indexOf('\n', n0);
ok(n0 > 0 && !/haggis|food|sausage|pie\b|bread|meat|stew|chips|pudding|soup/i.test(html.slice(n0, n1)) && /nocamroll/.test(html.slice(n0, n1)), 'patch note has no food words and names the off switch');

// ---- simulation: three.js Matrix4.lookAt, camera looks down -Z ----
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
function lookAtFwd(eye, tgt) { // returns forward (-z column) and right (x column) as three.js builds them
  let z = [eye[0] - tgt[0], eye[1] - tgt[1], eye[2] - tgt[2]]; if (Math.hypot(...z) === 0) z[2] = 1; z = norm(z);
  let x = cross([0, 1, 0], z); if (Math.hypot(...x) === 0) { z[2] += 1e-4; z = norm(z); x = cross([0, 1, 0], z); } x = norm(x);
  return {fwd: z.map(v => -v), right: x};
}
function oldFwd(Ppitch, Pyaw, up, back, lb) { // the old on-foot look-at
  const fx = -Math.sin(Pyaw), fz = -Math.cos(Pyaw), LIM = 1.4835; const p = Math.max(-LIM, Math.min(LIM, Ppitch));
  const q = p + Math.atan2(1.35 - up, 4 + back), cq = Math.cos(q);
  return lookAtFwd([0, 0, 0], [fx * lb * cq * 10, Math.sin(q) * 10, fz * lb * cq * 10]).fwd;
}
function newFwd(Ppitch, Pyaw, up, back, lb) { // the new build: YXZ euler (pitch, yaw, 0)
  const LIM = 1.4835, p = Math.max(-LIM, Math.min(LIM, Ppitch)); let q = p + Math.atan2(1.35 - up, 4 + Math.abs(back)); q = Math.max(-1.5, Math.min(1.5, q));
  const yaw = lb < 0 ? Pyaw + Math.PI : Pyaw;
  return [-Math.cos(q) * Math.sin(yaw), Math.sin(q), -Math.cos(q) * Math.cos(yaw)];
}
let flips = 0, flipsFront = 0, flipsDown = 0, newBad = 0, cases = 0;
for (const portrait of [false, true]) for (const kk of [0.55, 1, 1.6]) for (const lb of [1, -1]) {
  const back = (portrait ? 7.2 : 5.5) * kk * lb, up = (portrait ? 2.4 : 2.0) * (0.6 + 0.4 * kk);
  for (let yaw = -3; yaw <= 3; yaw += 0.7) {
    // the player's own forward on the ground: the view should always face this way (or the opposite one for look-behind)
    const gx = -Math.sin(yaw) * lb, gz = -Math.cos(yaw) * lb;
    for (let pit = -1.55; pit <= 1.55; pit += 0.05) {
      cases++;
      const o = oldFwd(pit, yaw, up, back, lb), n = newFwd(pit, yaw, up, back, lb);
      if (o[0] * gx + o[2] * gz < 0) { flips++; if (lb < 0) flipsFront++; else flipsDown++; }   // old view turned to face away from the intended heading
      if (n[0] * gx + n[2] * gz < 0 || Math.abs(n[1]) > Math.sin(1.5) + 1e-9) newBad++;
    }
  }
}
console.log('simulated ' + cases + ' look directions: old build flipped heading in ' + flips + ' (front view ' + flipsFront + ', look-down past vertical ' + flipsDown + '), new build in ' + newBad);
ok(flipsDown > 0, 'old look-at flips the heading when looking right down in the far view / portrait');
ok(flipsFront > 0, 'old look-at points the front (look-behind) view the wrong way in the mid and far views');
ok(newBad === 0, 'new yaw/pitch build never flips and never goes past 1.5 rad');
console.log(k + ' checks passed');
