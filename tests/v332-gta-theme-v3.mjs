// v1.2.332 GLX-GTATHEMEV3: new GlenTheftAuto theme v3 (music/gta/gta_theme_v3.ogg) plays with the same full-song behaviour as v2.
// Off switches __noGtaThemeV3 / ?nogtathemev3 / glen_nogtathemev3 fall back to the v2 file. Usage: node tests/v332-gta-theme-v3.mjs
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url'; import assert from 'node:assert/strict';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'game.html'), 'utf8');
let k = 0; const ok = (c, l) => { assert.ok(c, l); console.log('ok ' + (++k) + ' ' + l); };
const md5 = b => crypto.createHash('md5').update(b).digest('hex');

// ---- files ----
const ogg = fs.readFileSync(path.join(root, 'music/gta/gta_theme_v3.ogg'));
ok(ogg.slice(0, 4).toString('ascii') === 'OggS' && ogg.includes(Buffer.from('OpusHead')), 'gta_theme_v3.ogg is an Ogg Opus file');
ok(ogg.length > 1.5e6 && ogg.length < 3.0e6, 'gta_theme_v3.ogg is a sensible size for a phone (' + ogg.length + ' bytes)');
ok(md5(ogg) === 'df4569429cae82c2a14b21e3e3354107', 'gta_theme_v3.ogg is the approved v3 master (md5 df456942...)');
ok(md5(fs.readFileSync(path.join(root, 'music/gta/gta_theme_v2.ogg'))) === 'f98dbaf4394026137b35626a09f6939b', 'gta_theme_v2.ogg is still there, unchanged');
ok(fs.existsSync(path.join(root, 'music/gta/firth_in_grey.ogg')) && fs.existsSync(path.join(root, 'music/gta/firth_in_grey_boot.ogg')), 'Firth in Grey files are still there');

// ---- wiring ----
for (const f of ['__noGtaThemeV3', 'nogtathemev3', 'glen_nogtathemev3']) ok((html.split(f).length - 1) >= 3, 'off switch ' + f + ' is in the boot script, the loading-theme script and the patch note');
for (const f of ['__noGtaThemeV2', 'nogtathemev2', 'glen_nogtathemev2']) ok((html.split(f).length - 1) >= 2, 'older off switch ' + f + ' is still there');
ok(html.includes('window.__noGtaLoadOst') && html.includes('nogtaloadost'), 'the old __noGtaLoadOst / ?nogtaloadost switch is still there');
ok(html.includes("getElementById('gtaThemeAudio').src = (window.__gtaThemeV2Boot"), 'boot audio element takes its source from the theme switch');
const ver = (html.match(/const GAME_VERSION = '([\d.]+)'/) || [])[1], vj = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).v;
const top = (html.match(/window\.PATCH_NOTES = \[\n\{"v":"v([\d.]+)"/) || [])[1];
ok(ver === vj && ver === top && ver >= '1.2.332', 'GAME_VERSION, version.json and the top patch note agree (' + ver + ')');
const n0 = html.indexOf('{"v":"v1.2.332"'), n1 = html.indexOf('\n', n0);
ok(n0 > 0 && !/haggis|food|sausage|pie\b|bread|meat|stew|chips|pudding|soup|cake|sweet|sugar|jam\b|toast|butter|cheese|bacon|tart\b/i.test(html.slice(n0, n1)), 'the 1.2.332 patch note has no food words');

// ---- boot script: which file the title element gets ----
const b0 = html.indexOf('<script>/* v1.2.273 GLX-GTATHEMEV2'), b1 = html.indexOf('</' + 'script>', b0);
const boot = html.slice(b0 + 8, b1);
// v1.2.347: v4 is now the default theme; the v3 file is reached with ?nogtathemev4 (added here unless the case sets its own v4 switch)
const v4q = o => /nogtathemev4/.test(o.search || '') ? (o.search || '') : ((o.search ? o.search + '&' : '?') + 'nogtathemev4');
function bootSrc(o = {}) {
  const {flags = {}, ls = {}} = o; const search = v4q(o);
  let link = null; const WIN = {...flags};
  const ctx = vm.createContext({window: WIN, location: {search}, localStorage: {getItem: k => ls[k] ?? null},
    document: {createElement: () => (link = {}), head: {appendChild() {}}, documentElement: {appendChild() {}}}});
  vm.runInContext(boot, ctx); return link.href;
}
ok(bootSrc() === 'music/gta/gta_theme_v3.ogg', 'boot default: title/boot element uses gta_theme_v3.ogg');
ok(bootSrc({flags: {__noGtaThemeV3: 1}}) === 'music/gta/gta_theme_v2.ogg', 'boot window.__noGtaThemeV3: back to gta_theme_v2.ogg');
ok(bootSrc({search: '?gta=1&nogtathemev3'}) === 'music/gta/gta_theme_v2.ogg', 'boot ?nogtathemev3: back to gta_theme_v2.ogg');
ok(bootSrc({ls: {glen_nogtathemev3: '1'}}) === 'music/gta/gta_theme_v2.ogg', 'boot localStorage glen_nogtathemev3: back to gta_theme_v2.ogg');
ok(bootSrc({ls: {glen_nogtathemev3: '0'}}) === 'music/gta/gta_theme_v3.ogg', "boot localStorage glen_nogtathemev3 = '0' leaves v3 on");
ok(bootSrc({flags: {__noGtaThemeV2: 1}}) === 'music/gta/firth_in_grey_boot.ogg', 'boot window.__noGtaThemeV2 still goes back to Firth in Grey');
ok(bootSrc({search: '?nogtathemev2', ls: {glen_nogtathemev3: '1'}}) === 'music/gta/firth_in_grey_boot.ogg', 'boot ?nogtathemev2 still wins over the v3 switch');

// ---- simulate GLX-GTALOADOST ----
const a0 = html.indexOf('<script id="glx-gtaloadost">'), a1 = html.indexOf('</' + 'script>', a0);
const code = html.slice(a0 + '<script id="glx-gtaloadost">'.length, a1);
function sim(o = {}) {
  const {flags = {}, ls = {}, loadOstOff = false} = o; const search = v4q(o);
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
{ const S = sim(); ok(S.U.v3 === 1, 'default: v3 on'); fullSong(S, 'v3', 'music/gta/gta_theme_v3.ogg'); }
for (const [name, opt] of [['window.__noGtaThemeV3', {flags: {__noGtaThemeV3: 1}}], ['?nogtathemev3', {search: '?gta=1&nogtathemev3'}], ['localStorage glen_nogtathemev3', {ls: {glen_nogtathemev3: '1'}}]]) {
  const S = sim(opt); ok(S.U.v3 === 0 && S.U.v2 === 1, name + ': v3 off, v2 behaviour kept');
  fullSong(S, name, 'music/gta/gta_theme_v2.ogg');
}
{ const S = sim({ls: {glen_nogtathemev3: '0'}}); ok(S.U.v3 === 1 && S.U.src === 'music/gta/gta_theme_v3.ogg', "localStorage glen_nogtathemev3 = '0' leaves v3 on"); }
for (const [name, opt] of [['window.__noGtaThemeV2', {flags: {__noGtaThemeV2: 1}}], ['?nogtathemev2', {search: '?nogtathemev2'}], ['localStorage glen_nogtathemev2', {ls: {glen_nogtathemev2: '1'}}]]) {
  const S = sim(opt);
  ok(S.U.v2 === 0 && S.U.v3 === 0 && S.U.src === 'music/gta/firth_in_grey.ogg', name + ': still back to Firth in Grey');
  S.on.add('scr-gta-load'); S.run(2); S.on.delete('scr-gta-load'); S.on.add('scr-gta'); S.run(8);
  ok(S.audio.paused, name + ': old behaviour kept (the play menu still fades the theme out)');
}
{ const S = sim({flags: {__noGtaThemeV2: 1, __noGtaThemeV3: 1}}); ok(S.U.src === 'music/gta/firth_in_grey.ogg', 'both v2 and v3 off: Firth in Grey'); }
{ const S = sim({loadOstOff: true}); ok(S.U.on === 0 && S.U.a === null && typeof S.U.shouldDuck === 'function', '__noGtaLoadOst still silences the loading theme and keeps the duck hook'); }
console.log(k + ' checks passed');
