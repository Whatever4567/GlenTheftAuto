// v1.2.339 GLX-GTAAMB1: Glencraft ambience sounds in GlenTheftAuto. Copy of the saved handoff test, with two test-script fixes (missing 'let g;' and the sound-volume restore). playwright-core is loaded from /workspace/qa/gta-lag if present, else from the box runtime.

// Headless check for the GlenTheftAuto ambience port. Usage: node gta-ambience-headless-test.mjs http://localhost:PORT/game.html
// Needs playwright-core and Chrome; edit the two paths below if they move.
import {createRequire} from 'node:module';
let chromium; for (const b of ['/workspace/qa/gta-lag/x.js', '/var/tmp/sand-playwright-runtime/6580c6483f9b8ed7466755519db094c7/x.js']) { try { ({chromium} = createRequire(b)('playwright-core')); break; } catch (_) {} }
if (!chromium) throw new Error('playwright-core not found');
const BASE = process.argv[2] || 'http://localhost:8766/game.html';
const results = []; const ok = (c, l, extra) => { results.push({ok: !!c, l}); console.log((c ? 'PASS ' : 'FAIL ') + l + (extra ? '  ' + extra : '')); };
const browser = await chromium.launch({executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
const BASE_404 = 2; // the unmodified game already logs two 404 resource loads (checked on main)

async function session(tag, {url = BASE, init = null} = {}) {
  const ctx = await browser.newContext({viewport: {width: 844, height: 390}, isMobile: true, hasTouch: true});
  const page = await ctx.newPage(); const errs = [], c404 = [];
  page.on('pageerror', e => errs.push('pageerror ' + String(e).slice(0, 240)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console ' + m.text().slice(0, 240)); });
  page.on('response', r => { if (r.status() >= 400) c404.push(r.status() + ' ' + r.url().slice(-60)); });
  await page.addInitScript(() => { window.__bufBytes = 0; const cb = BaseAudioContext.prototype.createBuffer; BaseAudioContext.prototype.createBuffer = function (ch, n, sr) { window.__bufBytes += ch * n * 4; return cb.apply(this, arguments); }; });
  if (init) await page.addInitScript(init);
  await page.goto(url, {waitUntil: 'commit', timeout: 600000});
  const t0 = Date.now(); let active = false;
  while ((Date.now() - t0) < 240000) {
    let cs = await page.evaluate(() => { const G = window.__gta1524; if (G && G.active && typeof P !== 'undefined' && P) return 'active'; const b = document.getElementById('gtaStart'); return (b && b.offsetParent) ? 'click' : 'wait'; }).catch(() => 'err');
    if (cs === 'click') await page.click('#gtaStart').catch(() => {});
    if (cs === 'active') { active = true; break; }
    await page.waitForTimeout(1000);
  }
  return {ctx, page, errs, c404, active, tag};
}
const ev = (page, f, a) => page.evaluate(f, a).catch(e => ({evalErr: String(e).slice(0, 120)}));
// the headless page runs slowly when the box is busy, so poll instead of waiting a fixed time
const poll = async (page, f, pred, ms = 45000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await ev(page, f); if (pred(v)) return v; await page.waitForTimeout(1500); } return v; };

// ---------- 1) off switches: nothing starts, game boots clean ----------
for (const [tag, o] of [['?nogtaambience', {url: BASE + '?nogtaambience'}], ['window.__noGtaAmbience', {init: () => { window.__noGtaAmbience = 1; }}], ['localStorage glen_nogtaambience', {init: () => { try { localStorage.setItem('glen_nogtaambience', '1'); } catch (e) {} }}]]) {
  const S = await session(tag, o); const {page} = S;
  ok(S.active, 'off via ' + tag + ': city loads');
  await page.mouse.click(420, 200); await page.touchscreen.tap(420, 200); await page.waitForTimeout(6000);
  const st = await ev(page, () => ({s: window.__gtaAmbience && window.__gtaAmbience.status(), ac: typeof AC !== 'undefined' && AC ? AC.state : 'none', wamb: window.__weatherAmb && {on: window.__weatherAmb.on, off: window.__weatherAmb.off}, beds: window.__ambBeds && {on: window.__ambBeds.on, off: window.__ambBeds.off}, uks: window.__uks && window.__uks.on}));
  ok(st.s && st.s.off === 1 && !st.s.created && st.ac === 'none', 'off via ' + tag + ': nothing created (no audio context, nothing started)', JSON.stringify({ac: st.ac, wamb: st.wamb, beds: st.beds}));
  ok(st.wamb && st.wamb.on === 0 && st.beds && st.beds.on === 0 && !st.uks, 'off via ' + tag + ': both engines stay switched off, old birds/wind loop not started');
  ok(S.errs.length === 0, 'off via ' + tag + ': no console errors', S.errs.slice(0, 3).join(' | '));
  await S.ctx.close();
}

// ---------- 2) on: starts after the first gesture, follows weather, pauses, volume ----------
const S = await session('on'); const {page} = S;
ok(S.active, 'on: city loads');
const pre = await ev(page, () => ({ac: typeof AC !== 'undefined' && AC ? AC.state : 'none', wamb: !!window.__weatherAmb, beds: !!window.__ambBeds, off: window.__gtaAmbOff}));
ok(pre.ac === 'none' && pre.wamb && pre.beds && pre.off === 0, 'on: engines are loaded, but no audio context exists before a gesture', JSON.stringify(pre));
await page.waitForTimeout(3000);
await page.mouse.click(420, 200); await page.touchscreen.tap(420, 200); await page.waitForTimeout(5000);
let st = await ev(page, () => window.__gtaAmbience.status());
ok(st.ac === 'running' && st.unlocked === 1 && st.created === 1, 'on: first gesture in the city creates and runs the audio context', JSON.stringify(st).slice(0, 300));
await page.waitForTimeout(2500);
st = await ev(page, () => ({s: window.__gtaAmbience.status(), uks: {enc: __uks.enc, cave: __uks.cave, rev: __uks.rev}, vol: SET.sfx, mob: window.__v1251 && window.__v1251.songOn}));
ok(st.uks.enc === 0 && st.uks.cave === 0 && st.uks.rev === 'none', 'on: city is treated as open air (no cave echo on every sound)', JSON.stringify(st.uks));
ok(st.s.weather && st.s.beds && !st.s.weather.err && !st.s.beds.err, 'on: both engines tick without internal errors', JSON.stringify(st.s).slice(0, 300));
// weather hook: window.__weatherState (what a weather system sets)
await ev(page, () => { window.__weatherState = {type: 'rain', intensity: 0.8, wind: 0.6, sheltered: 0}; });
// the rain textures are generated a slice at a time (about 20 s on this slow headless CPU), so wait until the loops are awake
for (let i = 0; i < 60; i++) { await page.waitForTimeout(2500); const a = await ev(page, () => window.__weatherAmb.status().awake); if (a === 1) break; }
let w = await ev(page, () => { const a = window.__weatherAmb.status(); return {why: a.why, src: a.src, S: a.S, awake: a.awake, active: a.active, lv: a.lv}; });
ok(w.why === '' && w.src === 'weatherState' && w.S.type === 'rain' && w.awake === 1 && w.S.inten > 0.4 && w.lv && (w.lv.pat > 0 || w.lv.wash > 0), 'weather hook: __weatherState rain is picked up and the rain/wind loops are running', JSON.stringify(w).slice(0, 360));
await ev(page, () => { window.dispatchEvent(new CustomEvent('glencraft-lightning', {detail: {distance: 200, intensity: 0.8}})); });
await page.waitForTimeout(1500);
w = await ev(page, () => ({ev: window.__weatherAmb.lightningEv, th: window.__weatherAmb.thunders}));
ok(w.ev >= 1, 'weather hook: lightning event is received', JSON.stringify(w));
await ev(page, () => { window.__rainWet = 0.8; window.__weatherState = {type: 'clear', intensity: 0, wind: 0.2}; });
w = await poll(page, () => window.__weatherAmb.status().S, v => v && (v.type === 'clear' || v.inten < 0.5), 90000);
ok(w.type === 'clear' || w.inten < 0.5, 'weather hook: clearing the weather eases the rain back', JSON.stringify(w));
// without any weather system the game's own weather still drives it
await ev(page, () => { window.__weatherState = null; });
w = await poll(page, () => ({src: window.__weatherAmb.status().src}), v => v && v.src === 'game');
ok(w.src === 'game', 'weather hook: with no weather system present it falls back to the game weather', JSON.stringify(w));
// beds: trees and water from the GTA map
const spots = await ev(page, () => { const G = window.__gta1524, M = G._map, s = M.L.s, C = M.cell, NX = M.NX, NZ = M.NZ; let water = null;
  const ix0 = Math.floor(P.x / C), iz0 = Math.floor(P.z / C);
  for (let r = 1; r < 200 && !water; r++) for (let a = 0; a < 32; a++) { const i = ix0 + Math.round(Math.cos(a / 32 * 6.283) * r), j = iz0 + Math.round(Math.sin(a / 32 * 6.283) * r); if (i < 0 || j < 0 || i >= NX || j >= NZ) continue; const c = s[j * NX + i] & 127; if (c === 5 || c === 6) { water = [i * C, j * C, Math.cos(a / 32 * 6.283), Math.sin(a / 32 * 6.283)]; break; } }
  const Tr = G._trees; let tree = null; for (let i = 0; i < Tr.n && !tree; i++) if (Math.abs(Tr.x[i] - P.x) < 400 && Math.abs(Tr.z[i] - P.z) < 400) tree = [Tr.x[i], Tr.z[i]]; return {water, tree, nTrees: Tr.n}; });
console.log('spots', JSON.stringify(spots));
if (spots.water) {
  await ev(page, (sp) => { const w = sp.water; P.x = w[0] - w[2] * 14; P.z = w[1] - w[3] * 14; }, spots);
  await page.waitForTimeout(5000);   // (Dec 16: on a busy box the player can be moved back before the scan; hold the spot and poll instead of one fixed wait)
  const b = await poll(page, new Function('const w = ' + JSON.stringify(spots.water) + ', tx = w[0] - w[2] * 14, tz = w[1] - w[3] * 14; if (Math.hypot(P.x - tx, P.z - tz) > 3) { P.x = tx; P.z = tz; } return {S: window.__ambBeds.status().S, lv: window.__ambBeds.status().lv, awake: window.__ambBeds.status().awake, why: window.__ambBeds.status().why, near: window.__gtaAmbience.nearWater, px: Math.round(P.x), pz: Math.round(P.z)};'), v => v && v.S && v.S.sea > 0.2 && v.awake === 1, 30000);
  ok(b.S && b.S.sea > 0.2 && b.awake === 1, 'beds: standing 14 m from the river brings the water wash in', JSON.stringify(b).slice(0, 300));
}
if (spots.tree) {
  await ev(page, (sp) => { P.x = sp.tree[0] + 2; P.z = sp.tree[1] + 1; }, spots);
  const b = await poll(page, () => ({S: window.__ambBeds.status().S, awake: window.__ambBeds.status().awake, lv: window.__ambBeds.status().lv}), v => v && v.S && v.S.leaves > 0.2);
  ok(b.S && b.S.leaves > 0.2, 'beds: standing by a tree brings wind-in-the-leaves in', JSON.stringify(b).slice(0, 300));
}
let g;   // (fixed Dec 16: g was used below without being declared)
// pause / hide / volume
await ev(page, () => { window.__gta1524.paused = true; });
g = await poll(page, () => ({w: window.__weatherAmb.status().why, b: window.__ambBeds.status().why}), v => v && v.w === 'paused' && v.b === 'paused');
ok(g.w === 'paused' && g.b === 'paused', 'pause: both engines rest while the game is paused', JSON.stringify(g));
await ev(page, () => { window.__gta1524.paused = false; });
await ev(page, () => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'hidden'}); document.dispatchEvent(new Event('visibilitychange')); });
g = await poll(page, () => ({w: window.__weatherAmb.status().why, b: window.__ambBeds.status().why}), v => v && v.w === 'hidden' && v.b === 'hidden');
ok(g.w === 'hidden' && g.b === 'hidden', 'tab hide: both engines go quiet', JSON.stringify(g));
await ev(page, () => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'visible'}); document.dispatchEvent(new Event('visibilitychange')); });
await ev(page, () => { SET.sfx = 0; });
g = await poll(page, () => ({w: window.__weatherAmb.status().why, b: window.__ambBeds.status().why, sfx: SET.sfx}), v => v && v.w === 'sfx0' && v.b === 'sfx0');
ok(g.w === 'sfx0' && g.b === 'sfx0', 'volume: sound volume 0 silences both engines', JSON.stringify(g));
await ev(page, () => { SET.sfx = window.__sfxKeep == null ? 0.8 : window.__sfxKeep; });   // (fixed Dec 16: __sfxKeep was never saved, so this set undefined)
g = await poll(page, () => ({w: window.__weatherAmb.status().why, b: window.__ambBeds.status().why}), v => v && v.w === '' && v.b === '');
ok(g.w === '' && g.b === '', 'volume: restoring it brings them back', JSON.stringify(g));
const routing = await ev(page, () => ({wOut: window.__weatherAmb.E && !!window.__weatherAmb.E.out, bOut: window.__ambBeds.E && !!window.__ambBeds.E.out}));
// cost
const cost = await ev(page, () => ({bufMB: +(window.__bufBytes / 1048576).toFixed(1), heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, scanMs: +window.__ambBeds.status().scanMs, genMs: window.__weatherAmb.genMs, gen: window.__weatherAmb.gen && window.__weatherAmb.gen.length, mob: window.__v1251 && {songOn: window.__v1251.songOn, loading: window.__v1251._loadingSong}}));
console.log('cost', JSON.stringify(cost));
ok(S.errs.length === 0, 'on: no console errors during the whole session', S.errs.slice(0, 4).join(' | '));
ok(S.c404.length <= BASE_404, 'on: no new failed resource loads (' + S.c404.length + ' vs ' + BASE_404 + ' already on main)', S.c404.join(' | '));
await S.ctx.close(); await browser.close();
const bad = results.filter(r => !r.ok).length; console.log('\n' + (results.length - bad) + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
