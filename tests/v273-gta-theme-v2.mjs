// v1.2.273 GLX-GTATHEMEV2: new GlenTheftAuto theme "Clyde Grey" plays the whole song; never faded or stopped once the city is up.
// Static checks plus a small simulation of the GLX-GTALOADOST script. Usage: node tests/v273-gta-theme-v2.mjs
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url'; import assert from 'node:assert/strict';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'game.html'), 'utf8');
let k = 0; const ok = (c, l) => { assert.ok(c, l); console.log('ok ' + (++k) + ' ' + l); };

// ---- files ----
const ogg = fs.readFileSync(path.join(root, 'music/gta/gta_theme_v2.ogg'));
ok(ogg.slice(0, 4).toString('ascii') === 'OggS' && ogg.includes(Buffer.from('OpusHead')), 'gta_theme_v2.ogg is an Ogg Opus file (same codec as Firth in Grey)');
ok(ogg.length > 1.5e6 && ogg.length < 3.0e6, 'gta_theme_v2.ogg is a sensible size for a phone (' + ogg.length + ' bytes)');
ok(crypto.createHash('md5').update(ogg).digest('hex') === 'f98dbaf4394026137b35626a09f6939b', 'gta_theme_v2.ogg is the approved master (md5 f98dbaf4...)');
ok(fs.existsSync(path.join(root, 'music/gta/firth_in_grey.ogg')) && fs.existsSync(path.join(root, 'music/gta/firth_in_grey_boot.ogg')), 'Firth in Grey files are still there');

// ---- wiring ----
ok(html.includes('music/gta/gta_theme_v2.ogg') && html.includes('music/gta/firth_in_grey_boot.ogg') && html.includes('music/gta/firth_in_grey.ogg'), 'new and old theme paths are all referenced');
ok(html.includes('window.__gtaThemeV2Boot') && html.includes("getElementById('gtaThemeAudio').src"), 'boot audio element takes its source from the V2 switch');
for (const f of ['__noGtaThemeV2', 'nogtathemev2', 'glen_nogtathemev2']) ok((html.split(f).length - 1) >= 2, 'off switch ' + f + ' is in the boot script and the loading-theme script');
ok(html.includes('window.__noGtaLoadOst') && html.includes('nogtaloadost'), 'the old __noGtaLoadOst / ?nogtaloadost switch is still there');
const ver = (html.match(/const GAME_VERSION = '([\d.]+)'/) || [])[1], vj = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).v;
const top = (html.match(/window\.PATCH_NOTES = \[\n\{"v":"v([\d.]+)"/) || [])[1];
ok(ver === vj && ver === top && ver >= '1.2.273', 'GAME_VERSION, version.json and the top patch note agree (' + ver + ')');
const n0 = html.indexOf('{"v":"v1.2.273"'), n1 = html.indexOf('\n', n0);
ok(n0 > 0 && !/haggis|food|sausage|pie\b|bread|meat|stew|chips|pudding|soup/i.test(html.slice(n0, n1)), 'the 1.2.273 patch note has no food words');
ok(/__noGtaThemeV2/.test(html.slice(n0, n1)), 'the patch note names the off switch');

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
// default: new theme, never faded or stopped, plays to the end once
{
  // v1.2.332: v3 is now the default theme; the v2 file and its full-song behaviour are reached with ?nogtathemev3
  const S = sim({search: '?nogtathemev3'}); const {U, audio, on, G} = S;
  ok(U.v2 === 1 && U.src === 'music/gta/gta_theme_v2.ogg', 'v3 switched off: V2 on, loading theme source is gta_theme_v2.ogg');
  on.add('scr-gta-load'); G._starting = true; S.run(3);
  ok(!audio.paused && audio.loop === true && audio.volume > 0.4, 'loading screen: theme playing and looping (loading may be longer than the song)');
  on.delete('scr-gta-load'); G._starting = false; G.active = true; S.run(1);
  ok(audio.loop === false, 'city loaded: looping is turned off so the song finishes');
  on.add('scr-gta'); on.add('gtaPause'); S.run(10);
  ok(!audio.paused && audio.volume > 0.4 && U.state !== 'fading' && U.state !== 'idle', 'city / pause menu: not faded, not paused, not stopped (volume ' + audio.volume.toFixed(2) + ')');
  on.clear(); S.SET.music = 0.2; S.run(1);
  ok(Math.abs(audio.volume - 0.17) < 0.01 && !audio.paused, 'the music volume setting is respected live (volume ' + audio.volume.toFixed(2) + ')');
  const nPlays = S.plays.length; audio.paused = true; audio.ended = true; audio.currentTime = 146; (S.handlers.ended || []).forEach(f => f());
  S.run(5);
  ok(U.finished === 1 && S.plays.length === nPlays && audio.paused, 'song ended in the city: it is not restarted, and the game audio carries on');
  on.add('scr-gta-load'); G.active = false; G._starting = true; G.start(); S.run(2);
  ok(S.plays.length === nPlays + 1 && U.finished === 0 && !audio.paused, 'pressing Play again starts the song from the beginning');
}
// off switches fall back to Firth in Grey (old fade-out behaviour)
for (const [name, opt] of [['window.__noGtaThemeV2', {flags: {__noGtaThemeV2: 1}}], ['?nogtathemev2', {search: '?gta=1&nogtathemev2'}], ['localStorage glen_nogtathemev2', {ls: {glen_nogtathemev2: '1'}}]]) {
  const S = sim(opt);
  ok(S.U.v2 === 0 && S.U.src === 'music/gta/firth_in_grey.ogg', name + ': back to Firth in Grey');
  S.on.add('scr-gta-load'); S.run(2); S.on.delete('scr-gta-load'); S.on.add('scr-gta'); S.run(8);
  ok(S.audio.paused, name + ': old behaviour kept (the play menu still fades the theme out)');
}
{ const S = sim({ls: {glen_nogtathemev2: '0'}}); ok(S.U.v2 === 1, "localStorage glen_nogtathemev2 = '0' leaves V2 on"); }
{ const S = sim({loadOstOff: true}); ok(S.U.on === 0 && S.U.a === null && typeof S.U.shouldDuck === 'function', '__noGtaLoadOst still silences the loading theme and keeps the duck hook'); }
console.log(k + ' checks passed');
