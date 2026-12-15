// v1.2.286 GlenTheftAuto car grip: static checks + a numeric before/after of the real driveSub code.
// Usage: node tests/v286-gta-grip.mjs [path/to/game.html] [--before]   (--before: only print numbers, no asserts; use on the old file)
import fs from 'node:fs';
const file = process.argv.find(a => a.endsWith('.html')) || new URL('../game.html', import.meta.url).pathname;
const before = process.argv.includes('--before');
const html = fs.readFileSync(file, 'utf8');
function cut(from, to) { const a = html.indexOf(from); const b = html.indexOf(to, a); if (a < 0 || b < 0) throw new Error('anchor ' + from); return html.slice(a, b); }
const carSrc = cut('const CAR = {', 'const SFX =');
const sfSrc = cut('const SFX =', 'function drive(dt, mx, mz)');
const subSrc = cut('function driveSub(', 'function carPose(');
function build(flags) {
  const W = { ...flags, location: { search: '' } };
  const mk = new Function('W', 'G', 'sample', 'heightAt', 'bH', 'NX', 'NZ', 'CELL', carSrc + '\n' + sfSrc + '\n' + subSrc + '\nreturn { driveSub, CAR };');
  const G = { car: { x: 5000, z: 5000, yaw: 0, u: 0, v: 0, yawRate: 0, steerAng: 0, pitch: 0 } };
  const m = mk(W, G, () => 0, () => 0, [], 4000, 4000, 4);
  return { G, ...m };
}
function step(S, dt, th, st, hb, rev, abr) {
  const c = S.G.car, u = Math.abs(c.u);
  let n = Math.max(1, Math.min(8, Math.ceil(u * dt / 1.2))); n = Math.max(n, Math.min(6, Math.ceil(dt / 0.012)));
  for (let i = 0; i < n; i++) S.driveSub(dt / n, th, st, 0, hb, true, rev, abr);
}
function hold(S, u0) { const c = S.G.car; Object.assign(c, { u: u0, v: 0, yawRate: 0, steerAng: 0, yaw: 0 }); }
function cornerTest(flags, u0, dt = 1 / 60) {
  const S = build(flags); hold(S, u0); const c = S.G.car; let t = 0, rEnd = 0, t90 = null; const rs = [];
  for (let i = 0; i < 4 / dt; i++) {
    const th = Math.max(0, Math.min(1, (u0 - c.u) * 0.5 + 0.15));
    step(S, dt, th, 1, false, 0, 0); t += dt; rs.push(Math.abs(c.yawRate));
  }
  rEnd = rs[rs.length - 1]; for (let i = 0; i < rs.length; i++) if (rs[i] >= 0.9 * rEnd) { t90 = (i + 1) * dt; break; }
  const sp = Math.hypot(c.u, c.v);
  return { speed: sp, yawDegS: rEnd * 57.3, radius: sp / Math.max(rEnd, 1e-6), latG: Math.abs(c.u * rEnd) / 9.81, slipDeg: Math.abs(Math.atan2(c.v, c.u)) * 57.3, t90 };
}
function releaseTest(flags, u0) { // steer 3 s then let go: how long until the sideways slide is gone
  const S = build(flags); hold(S, u0); const c = S.G.car; const dt = 1 / 60; let peak = 0, tEnd = null;
  for (let i = 0; i < 3 / dt; i++) { step(S, dt, Math.max(0, Math.min(1, (u0 - c.u) * 0.5 + 0.15)), 1, false, 0, 0); peak = Math.max(peak, Math.abs(Math.atan2(c.v, c.u))); }
  for (let i = 0; i < 6 / dt; i++) { step(S, dt, Math.max(0, Math.min(1, (u0 - c.u) * 0.5 + 0.15)), 0, false, 0, 0); if (tEnd === null && Math.abs(c.v) < 0.5 && Math.abs(c.yawRate) < 0.1) tEnd = (i + 1) * dt; }
  return { peakSlipDeg: peak * 57.3, secondsToStraight: tEnd };
}
function driftTest(flags, u0) { const S = build(flags); hold(S, u0); const c = S.G.car; const dt = 1 / 60; let peak = 0;
  for (let i = 0; i < 1.5 / dt; i++) { step(S, dt, Math.max(0, Math.min(1, (u0 - c.u) * 0.5 + 0.15)), 1, true, 0, 0); peak = Math.max(peak, Math.abs(Math.atan2(c.v, c.u))); }
  return { peakSlipDeg: peak * 57.3, yawDegS: Math.abs(c.yawRate) * 57.3 }; }
function coastTest(flags) { const S = build(flags); hold(S, 25); const c = S.G.car; const dt = 1 / 30; let t = 0; while (Math.abs(c.u) > 0.01 && t < 60) { step(S, dt, 0, 0, false, 0, 0); t += dt; } return { secondsToStop: t, creep: c.u }; }
function brakeThenReverse(flags) { const S = build(flags); hold(S, 20); const c = S.G.car; const dt = 1 / 30; let tStop = null, minU = 20;
  for (let i = 0; i < 20 / dt; i++) { step(S, dt, 0, 0, false, 1, 0); minU = Math.min(minU, c.u); if (tStop === null && c.u <= 0.8) tStop = (i + 1) * dt; } return { secondsToStopped: tStop, endSpeed: c.u, reversed: minU < -1 }; }
function fpsTest(flags) { const out = {}; for (const f of [20, 30, 60]) { const S = build(flags); hold(S, 20); const c = S.G.car; for (let i = 0; i < 2 * f; i++) step(S, 1 / f, Math.max(0, Math.min(1, (20 - c.u) * 0.5 + 0.15)), 1, false, 0, 0); out[f + 'fps'] = +(Math.abs(c.yawRate) * 57.3).toFixed(1); } return out; }

const report = {};
for (const [name, flags] of [['now', {}], ['off', { __noGrip: 1 }]]) {
  const R = { corner: {}, release: {}, drift: {}, coast: coastTest(flags), brakeReverse: brakeThenReverse(flags), fpsYawDegS: fpsTest(flags) };
  for (const u of [8, 15, 25, 40]) { const x = cornerTest(flags, u); R.corner[u] = Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v == null ? v : +v.toFixed(2)])); }
  for (const u of [15, 30]) { R.release[u] = releaseTest(flags, u); R.drift[u] = driftTest(flags, u); }
  report[name] = R;
}
console.log(JSON.stringify(report, null, 1));
if (!before) {
  let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
  ok(html.includes('GLX-GRIP286') && html.includes('__noGrip') && /nogrip/.test(html), 'marker block + off switches');
  const gv = html.match(/const GAME_VERSION = '([^']+)'/)[1];
  ok(gv === '1.2.286' && html.includes('{"v":"v1.2.286"'), 'GAME_VERSION and top patch note = 1.2.286');
  const note = html.match(/\{"v":"v1\.2\.286"[^\n]*/)[0];
  ok(!/\b(pie|cake|bread|jam|toast|soup|pizza|cookie|sandwich|burger|apple|banana)\b/i.test(note), 'no food words in the patch note');
  const now = report.now, off = report.off;
  ok(JSON.stringify(report.off.corner[25]) !== JSON.stringify(report.now.corner[25]), 'switch changes behaviour');
  for (const u of [15, 25]) { ok(now.corner[u].yawDegS > off.corner[u].yawDegS * 1.15, 'turns faster at ' + u + ' m/s'); ok(now.corner[u].slipDeg < off.corner[u].slipDeg || now.corner[u].slipDeg < 6, 'less sideways slip at ' + u); }
  ok(now.coast.secondsToStop < 12 && Math.abs(now.coast.creep) < 0.01, 'coasts to a stop with nothing held');
  ok(now.brakeReverse.reversed && now.brakeReverse.secondsToStopped < 4, 'left trigger brakes then reverses');
  const f = now.fpsYawDegS; ok(Math.abs(f['20fps'] - f['60fps']) / f['60fps'] < 0.1, 'same turn rate at 20 and 60 fps');
  ok(['gtaPedAcc', 'gtaPedBrk', 'gtaPedRvs', 'pBrk', 'pRvs', 'glx286car'].every(k => html.includes(k)), 'pedal HUD present (ACC / BRK / RVS wired)');
  ok(html.includes('id="gtaAccel">Accel') && html.includes('id="gtaBrake">Brake'), 'old Accel / Brake buttons still in the page (shown again with ?nogrip)');
  ok(/'ACC'/.test(html) && /'BRK'/.test(html) && /'RVS'/.test(html), 'pedal labels ACC / BRK / RVS');
  process.exit(fails ? 1 : 0);
}
