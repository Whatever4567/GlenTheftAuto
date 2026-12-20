// v1.2.347 GLX-GTATHEMEV4: new GlenTheftAuto theme v4 (music/gta/gta_theme_v4.ogg) plays with the same full-song behaviour as v2 and v3.
// Off switches __noGtaThemeV4 / ?nogtathemev4 / glen_nogtathemev4 fall back to the v3 file; the older switches still work.
// Usage: node tests/v347-gta-theme-v4.mjs [http://localhost:PORT/game.html]   (browser part runs when a URL is given)
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url'; import assert from 'node:assert/strict';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'game.html'), 'utf8');
let k = 0; const ok = (c, l) => { assert.ok(c, l); console.log('ok ' + (++k) + ' ' + l); };
const md5 = b => crypto.createHash('md5').update(b).digest('hex');

// ---- files ----
const ogg = fs.readFileSync(path.join(root, 'music/gta/gta_theme_v4.ogg'));
ok(ogg.slice(0, 4).toString('ascii') === 'OggS' && ogg.includes(Buffer.from('OpusHead')), 'gta_theme_v4.ogg is an Ogg Opus file');
ok(ogg.length > 1.5e6 && ogg.length < 3.0e6, 'gta_theme_v4.ogg is a sensible size for a phone (' + ogg.length + ' bytes)');
ok(md5(ogg) === '617a36f640592fb4b4e85722f0f81be2', 'gta_theme_v4.ogg is the approved v4 master (md5 617a36f6...)');
ok(md5(fs.readFileSync(path.join(root, 'music/gta/gta_theme_v3.ogg'))) === 'df4569429cae82c2a14b21e3e3354107', 'gta_theme_v3.ogg is still there, unchanged');
ok(md5(fs.readFileSync(path.join(root, 'music/gta/gta_theme_v2.ogg'))) === 'f98dbaf4394026137b35626a09f6939b', 'gta_theme_v2.ogg is still there, unchanged');
ok(fs.existsSync(path.join(root, 'music/gta/firth_in_grey.ogg')) && fs.existsSync(path.join(root, 'music/gta/firth_in_grey_boot.ogg')), 'Firth in Grey files are still there');

// ---- wiring ----
for (const f of ['__noGtaThemeV4', 'nogtathemev4', 'glen_nogtathemev4']) ok((html.split(f).length - 1) >= 3, 'off switch ' + f + ' is in the boot script, the loading-theme script and the patch note');
for (const f of ['__noGtaThemeV3', 'nogtathemev3', 'glen_nogtathemev3', '__noGtaThemeV2', 'nogtathemev2', 'glen_nogtathemev2']) ok((html.split(f).length - 1) >= 2, 'older off switch ' + f + ' is still there');
ok(html.includes('window.__noGtaLoadOst') && html.includes('nogtaloadost'), 'the old __noGtaLoadOst / ?nogtaloadost switch is still there');
ok(html.includes('glx-loadplaybtn') || html.includes('gtaLoadPlayBtn'), 'the loading-screen Play button is still there');
ok(html.includes("getElementById('gtaThemeAudio').src = (window.__gtaThemeV2Boot"), 'boot audio element takes its source from the theme switch');
const ver = (html.match(/const GAME_VERSION = '([\d.]+)'/) || [])[1], vj = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).v;
const top = (html.match(/window\.PATCH_NOTES = \[\n\{"v":\s*"v([\d.]+)"/) || [])[1];
ok(ver === vj && ver === top && ver === '1.2.347', 'GAME_VERSION, version.json and the top patch note agree (' + ver + ')');
const n0 = html.indexOf('{"v":"v1.2.347"'), n1 = html.indexOf('\n', n0);
ok(n0 > 0 && !/haggis|food|sausage|pie\b|bread|meat|stew|chips|pudding|soup|cake|sweet|sugar|jam\b|toast|butter|cheese|bacon|tart\b/i.test(html.slice(n0, n1)), 'the 1.2.347 patch note has no food words');

// ---- boot script: which file the title element gets ----
const b0 = html.indexOf('<script>/* v1.2.273 GLX-GTATHEMEV2'), b1 = html.indexOf('</' + 'script>', b0);
const boot = html.slice(b0 + 8, b1);
function bootSrc({flags = {}, search = '', ls = {}} = {}) {
  let link = null; const WIN = {...flags};
  const ctx = vm.createContext({window: WIN, location: {search}, localStorage: {getItem: k => ls[k] ?? null},
    document: {createElement: () => (link = {}), head: {appendChild() {}}, documentElement: {appendChild() {}}}});
  vm.runInContext(boot, ctx); return link.href;
}
ok(bootSrc() === 'music/gta/gta_theme_v4.ogg', 'boot default: title/boot element uses gta_theme_v4.ogg');
ok(bootSrc({flags: {__noGtaThemeV4: 1}}) === 'music/gta/gta_theme_v3.ogg', 'boot window.__noGtaThemeV4: back to gta_theme_v3.ogg');
ok(bootSrc({search: '?gta=1&nogtathemev4'}) === 'music/gta/gta_theme_v3.ogg', 'boot ?nogtathemev4: back to gta_theme_v3.ogg');
ok(bootSrc({ls: {glen_nogtathemev4: '1'}}) === 'music/gta/gta_theme_v3.ogg', 'boot localStorage glen_nogtathemev4: back to gta_theme_v3.ogg');
ok(bootSrc({ls: {glen_nogtathemev4: '0'}}) === 'music/gta/gta_theme_v4.ogg', "boot localStorage glen_nogtathemev4 = '0' leaves v4 on");
ok(bootSrc({flags: {__noGtaThemeV3: 1}}) === 'music/gta/gta_theme_v2.ogg', 'boot window.__noGtaThemeV3 still goes back to gta_theme_v2.ogg');
ok(bootSrc({search: '?nogtathemev3&nogtathemev4'}) === 'music/gta/gta_theme_v2.ogg', 'boot ?nogtathemev3 still goes back to gta_theme_v2.ogg');
ok(bootSrc({flags: {__noGtaThemeV2: 1}}) === 'music/gta/firth_in_grey_boot.ogg', 'boot window.__noGtaThemeV2 still goes back to Firth in Grey');
ok(bootSrc({search: '?nogtathemev2', ls: {glen_nogtathemev4: '1'}}) === 'music/gta/firth_in_grey_boot.ogg', 'boot ?nogtathemev2 still wins over the v4 switch');

// ---- simulate GLX-GTALOADOST ----
const a0 = html.indexOf('<script id="glx-gtaloadost">'), a1 = html.indexOf('</' + 'script>', a0);
const code = html.slice(a0 + '<script id="glx-gtaloadost">'.length, a1);
function sim({flags = {}, search = '', ls = {}, loadOstOff = false} = {}) {
  let t = 0; const timers = []; const plays = []; const handlers = {};
  const audio = {id: 'gtaThemeAudio', loop: true, paused: false, ended: false, volume: 0.6, currentTime: 12, duration: 146, preload: 'auto', style: {},
    setAttribute() {}, play() { plays.push(t); this.paused = false; this.ended = false; return Promise.resolve(); }, pause() { this.paused = true; }, load() {},
    addEventListener(e, f) { (handlers[e] = handlers[e] || []).push(f); }};
  const on = new Set(); const el = id => ({id, classList: {contains: c => c === 'on' && on.has(id)}});
  const doc = {getElementById: id => id === 'gtaThemeAudio' ? audio : el(id), createElement: () => ({...audio, id: '', addEventListener() {}}), addEventListener() {}, visibilityState: 'visible', body: {classList: {contains: () => false}, appendChild() {}}, documentElement: {}};
  const SET = {music: 0.6}; const WIN = {...flags}; WIN.__gta1524 = {choice: 'gta', active: false, _starting: false, start() {}};
  const ctx = vm.createContext({window: WIN, document: doc, location: {search}, localStorage: {getItem: k => ls[k] ?? null}, performance: {now: () => t},
    SET, setInterval: f => { timers.push(f); return 1; }, Date, Math, Promise, console});
  if (loadOstOff) WIN.__noGtaLoadOst = 1;
  vm.runInContext(code, ctx);
  const tick = (ms = 200) => { t += ms; timers.forEach(f => f()); };
  return {SET, WIN, U: WIN.__gtaLoadOst, audio, on, plays, handlers, tick, G: WIN.__gta1524, run: (s) => { for (let i = 0; i < s * 5; i++) tick(200); }};
}
function fullSong(S, label, src) {
  const {U, audio, on, G} = S;
  ok(U.v2 === 1 && U.src === src, label + ': full-song mode on, loading theme source is ' + src.split('/').pop());
  on.add('scr-gta-load'); G._starting = true; S.run(3);
  ok(!audio.paused && audio.loop === true && audio.volume > 0.4, label + ': loading screen: theme playing and looping');
  on.delete('scr-gta-load'); G._starting = false; G.active = true; S.run(1);
  ok(audio.loop === false, label + ': city loaded: looping is turned off so the song finishes');
  on.add('scr-gta'); on.add('gtaPause'); S.run(10);
  ok(!audio.paused && audio.volume > 0.4 && U.state !== 'fading' && U.state !== 'idle', label + ': city / pause menu: not faded, not paused, not stopped');
  const nPlays = S.plays.length; audio.paused = true; audio.ended = true; audio.currentTime = 146; (S.handlers.ended || []).forEach(f => f());
  S.run(5);
  ok(U.finished === 1 && S.plays.length === nPlays && audio.paused, label + ': song ended in the city: not restarted');
  on.add('scr-gta-load'); G.active = false; G._starting = true; G.start(); S.run(2);
  ok(S.plays.length === nPlays + 1 && U.finished === 0 && !audio.paused, label + ': pressing Play again starts the song from the beginning');
}
{ const S = sim(); ok(S.U.v4 === 1 && S.U.v3 === 0, 'default: v4 on'); fullSong(S, 'v4', 'music/gta/gta_theme_v4.ogg'); }
for (const [name, opt] of [['window.__noGtaThemeV4', {flags: {__noGtaThemeV4: 1}}], ['?nogtathemev4', {search: '?gta=1&nogtathemev4'}], ['localStorage glen_nogtathemev4', {ls: {glen_nogtathemev4: '1'}}]]) {
  const S = sim(opt); ok(S.U.v4 === 0 && S.U.v3 === 1 && S.U.v2 === 1, name + ': v4 off, falls back to v3 with the same behaviour');
  fullSong(S, name, 'music/gta/gta_theme_v3.ogg');
}
{ const S = sim({ls: {glen_nogtathemev4: '0'}}); ok(S.U.v4 === 1 && S.U.src === 'music/gta/gta_theme_v4.ogg', "localStorage glen_nogtathemev4 = '0' leaves v4 on"); }
for (const [name, opt] of [['window.__noGtaThemeV3', {flags: {__noGtaThemeV3: 1}}], ['?nogtathemev3', {search: '?gta=1&nogtathemev3'}], ['localStorage glen_nogtathemev3', {ls: {glen_nogtathemev3: '1'}}]]) {
  const S = sim(opt); ok(S.U.v4 === 0 && S.U.v3 === 0 && S.U.v2 === 1 && S.U.src === 'music/gta/gta_theme_v2.ogg', name + ': still back to gta_theme_v2.ogg');
}
for (const [name, opt] of [['window.__noGtaThemeV2', {flags: {__noGtaThemeV2: 1}}], ['?nogtathemev2', {search: '?nogtathemev2'}], ['localStorage glen_nogtathemev2', {ls: {glen_nogtathemev2: '1'}}]]) {
  const S = sim(opt);
  ok(S.U.v2 === 0 && S.U.v3 === 0 && S.U.v4 === 0 && S.U.src === 'music/gta/firth_in_grey.ogg', name + ': still back to Firth in Grey');
  S.on.add('scr-gta-load'); S.run(2); S.on.delete('scr-gta-load'); S.on.add('scr-gta'); S.run(8);
  ok(S.audio.paused, name + ': old behaviour kept (the play menu still fades the theme out)');
}
{ const S = sim({flags: {__noGtaThemeV2: 1, __noGtaThemeV3: 1, __noGtaThemeV4: 1}}); ok(S.U.src === 'music/gta/firth_in_grey.ogg', 'v2, v3 and v4 off: Firth in Grey'); }
{ const S = sim({loadOstOff: true}); ok(S.U.on === 0 && S.U.a === null && typeof S.U.shouldDuck === 'function', '__noGtaLoadOst still silences the loading theme and keeps the duck hook'); }

// ---- browser: real page loads the right file ----
const BASE = process.argv[2];
if (BASE) {
  const {createRequire} = await import('node:module');
  let chromium; for (const b of ['/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/x.js', '/workspace/qa/gta-lag/x.js']) { try { ({chromium} = createRequire(b)('playwright-core')); break; } catch (_) {} }
  if (!chromium) throw new Error('playwright-core not found');
  const browser = await chromium.launch({executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required']});
  const state = () => { const a = document.getElementById('gtaThemeAudio'), U = window.__gtaLoadOst, G = window.__gta1524;
    return { src: a ? (a.currentSrc || a.src).split('/').slice(-1)[0] : null, paused: a ? a.paused : null, loop: a ? a.loop : null, t: a ? +a.currentTime.toFixed(2) : null,
      ready: a ? a.readyState : null, err: a && a.error ? a.error.code : null, U: U ? {src: U.src, v4: U.v4, v3: U.v3, v2: U.v2, err: U.err} : null,
      active: !!(G && G.active), load: !!document.getElementById('scr-gta-load')?.classList.contains('on'), startVis: !!document.getElementById('gtaStart')?.offsetParent,
      ver: typeof GAME_VERSION !== 'undefined' ? GAME_VERSION : null }; };
  const ev = (page, f) => page.evaluate(f).catch(e => ({ evalErr: String(e).slice(0, 160) }));
  async function until(page, pred, ms) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await ev(page, state); if (v && !v.evalErr && pred(v)) return v; await page.waitForTimeout(250); } return v; }
  async function run(name, {q = '', init = null, want, city = false}) {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage(); const errs = []; const audio = [];
    page.on('pageerror', e => errs.push('pageerror ' + String(e).slice(0, 200)));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console ' + m.text().slice(0, 200)); });
    page.on('response', r => { const u = r.url(); if (/music\/gta\//.test(u)) audio.push(r.status() + ' ' + u.split('/').slice(-1)[0]); if (r.status() >= 400 && !/favicon/.test(u)) errs.push('http ' + r.status() + ' ' + u.slice(-70)); });
    if (init) await page.addInitScript(init);
    await page.goto(BASE + q, { waitUntil: 'commit', timeout: 300000 });
    const s = await until(page, v => (v.startVis || v.load) && v.src, 240000);
    ok(s && s.src === want, name + ': theme element plays ' + want + ' (' + (s && s.src) + ')');
    ok(s && s.err === null && s.ready >= 1, name + ': theme file decoded with no audio error');
    ok(audio.some(x => x.startsWith('200') && x.endsWith(want) || x.startsWith('206') && x.endsWith(want)), name + ': ' + want + ' fetched OK ' + JSON.stringify(audio));
    if (city) {
      await page.tap('#gtaStart').catch(async () => { await page.click('#gtaStart'); });
      const l = await until(page, v => v.load, 60000);
      ok(l && l.load && l.loop === true && l.src === want, name + ': loading screen: theme looping (' + JSON.stringify({loop: l && l.loop, paused: l && l.paused}) + ')');
      const c = await until(page, v => v.active && !v.load, 300000);
      await page.waitForTimeout(1500);
      const c2 = await ev(page, state);
      ok(c && c.active && c2.loop === false && !c2.paused && c2.src === want, name + ': city loaded: full song plays once (loop off, still playing) ' + JSON.stringify({loop: c2.loop, paused: c2.paused, t: c2.t}));
      ok(c2.U && c2.U.err === null, name + ': loading-theme script reports no error');
    }
    ok(errs.length === 0, name + ': 0 console/page errors ' + JSON.stringify(errs));
    await ctx.close();
  }
  await run('browser default', {want: 'gta_theme_v4.ogg', city: true});
  await run('browser ?nogtathemev4', {q: '?nogtathemev4', want: 'gta_theme_v3.ogg'});
  await run('browser window.__noGtaThemeV4', {init: () => { window.__noGtaThemeV4 = 1; }, want: 'gta_theme_v3.ogg'});
  await run('browser localStorage glen_nogtathemev4', {init: () => { try { localStorage.setItem('glen_nogtathemev4', '1'); } catch (_) {} }, want: 'gta_theme_v3.ogg', city: true});
  await run('browser ?nogtathemev3 (older switch)', {q: '?nogtathemev3', want: 'gta_theme_v2.ogg'});
  await browser.close();
}
console.log(k + ' checks passed');
