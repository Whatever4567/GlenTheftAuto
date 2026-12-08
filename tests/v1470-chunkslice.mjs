// t1470: GLX-CHUNKSLICE1470 - new land never freezes the game.
//  part 1: one shared chunk-meshing budget per frame (token bucket) for every chunk builder; far chunks queued nearest/in-view first,
//          chunks within 10 blocks still built at once; loading screen / reset / before start unchanged.
//  part 2: background world generation after Quick Resume uses short slices while you play (__noGenSlice1470).
//  part 3: the C74 silver-ore conversion uses native indexOf (same result) (__noFastConv1470).
// Off: window.__noChunkSlice1470 / ?nochunkslice.
// Usage: node tests/v1470-chunkslice.mjs                       static + node simulation
//        node tests/v1470-chunkslice.mjs --browser [PORT] [OUT]  adds a phone-mode headless walk (Chrome + playwright-core)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import http from 'node:http';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'game.html'), 'latin1');
let n = 0, fail = 0;
function ok(cond, msg) { n++; if (!cond) { fail++; console.error('FAIL', msg); } else console.log('ok', msg); }

/* ---------- static ---------- */
const TAG = '<script id="glx-chunkSlice1470">';
const bi = html.indexOf(TAG);
ok(bi > 0 && html.indexOf(TAG, bi + 1) < 0, 'GLX-CHUNKSLICE1470 block is present once');
const be = html.indexOf('</script>', bi);
const src = html.slice(bi + TAG.length, be);
ok(!/buildChunk\s*=[^=]/.test(html.slice(be)), 'no later script reassigns buildChunk (outermost buildChunk wrapper)');
for (const s of ['__noChunkSlice1470', 'nochunkslice', '__noGenSlice1470', '__noFastConv1470', '__chunkSlice1470']) ok(src.includes(s), 'block handles ' + s);
const code = src.replace(/\/\*[\s\S]*?\*\//g, '');
ok(!/anisotropy|minFilter|magFilter|generateMipmaps|texImage|texSubImage|\.image\s*=|\.map\s*=|needsUpdate/.test(code), 'no texture, filter or image change in the block');
ok(!/__fpa|__vm\b|GRASS|grass\w*\s*\(|MAINOST|menuAmb|uiSfx|menuBird|spawnMob|updateMobs|MOB_CAP/.test(code.replace(/'[^'\n]*'/g, "''")), 'block does not touch the FP rig, guns, grass, menu audio, soundtrack or mobs');
ok(!/(^|[^.\w])delete\s/.test(code), 'no delete operator in the block');
const ver = (html.match(/const GAME_VERSION = '([\d.]+)'/) || [])[1];
const vj = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).v;
const top = (html.match(/\{"v":"v([\d.]+)","d":"[^"]*","notes":\[/) || [])[1];
ok(ver && ver === vj && ver === top, 'GAME_VERSION, version.json and the top patch-notes entry agree (' + ver + ' / ' + vj + ' / ' + top + ')');
ok(src.includes('(v1.2.254)'), 'block header names the release version (1.2.254, when the block shipped)');
const notes = (html.match(/\{"v":"v1\.2\.254","d":"[^"]*","notes":\[[^\n]*\]\},/) || [''])[0];
ok(!/\b(food|cake|pie|bread|cookie|pizza|burger|snack|tasty|delicious|sweet|candy|cream|butter|sugar)\b/i.test(notes), 'patch notes have no food words');
ok(/__noChunkSlice1470/.test(notes), 'v1.2.254 patch notes name the off switch');
const conv = html.match(/function convertWorld\(\) \{[^\n]*/);
ok(/window\.__csSlice1470 \? __csSlice1470\(200\) : 200/.test(html) && (html.match(/__csSlice1470\(200\) : 200\)\) && \(Date/g) || []).length === 2, 'settle and ore yield checks ask __csSlice1470 with the old 200 ms default');
ok(conv && /__noFastConv1470/.test(conv[0]) && /for \(let i = 0; i < world\.length; i\+\+\) if \(world\[i\] === 179\)/.test(conv[0]), 'convertWorld keeps the old loop behind the off switch');
ok(/\['CHUNKSLICE1470', 'view'/.test(html), 'registered in window.__lagHub');
let lm = ''; try { lm = fs.readFileSync(path.join(root, 'docs/LAG-MAP.md'), 'utf8'); } catch (_) {}
ok(/\| CHUNKSLICE1470 \|/.test(lm), 'listed in docs/LAG-MAP.md');

/* convertWorld fast path gives the same result as the old loop */
{ const a = new Uint8Array(200000); for (let i = 0; i < a.length; i++) a[i] = (i * 2654435761 >>> 0) % 7 === 0 ? 179 : (i % 251); const b = a.slice();
  let n1 = 0; for (let i = 0; i < a.length; i++) if (a[i] === 179) { a[i] = 181; n1++; }
  let n2 = 0; for (let i = b.indexOf(179); i >= 0; i = b.indexOf(179, i + 1)) { b[i] = 181; n2++; }
  ok(n1 === n2 && n1 > 0 && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0, 'native search conversion == old loop (' + n1 + ' blocks)'); }

/* ---------- node simulation of the scheduler ---------- */
function sim(opt = {}) {
  let clock = 1000; const raf = []; const built = []; const perFrame = [];
  const chunkObjs = new Map(), dirtyCh = new Set();
  const GL = {held: 0, _softHold: 0, _inPosts1415: 0, live: 0, sliceMs() { return 350; }};
  const ctx = {
    window: null, performance: {now: () => clock}, requestAnimationFrame: f => { raf.push(f); return raf.length; }, setTimeout: (f) => { f(); return 1; },
    chunkObjs, dirtyCh, CH: 26, P: {x: 13, z: 20, yaw: 0}, started: true, screen: 'game', dirtyAll: false, STREAM_R: 4,
    rebuild: Object.assign(function () { ctx.__syncs = (ctx.__syncs || 0) + 1; }, {}),
    location: {search: opt.qs || ''}, navigator: {userAgent: 'Mozilla/5.0 (Linux; Android 12) Mobile'}, __glenLoad: GL,
  };
  ctx.buildChunk = function (cx, cz) { clock += opt.cost || 20; const id = cx * 64 + cz; chunkObjs.set(id, {userData: {}}); built.push(id); };
  ctx.window = ctx; if (!opt.noOptIn && !(opt.pre && opt.pre.__chunkSlice1470 === true)) ctx.__chunkSlice1470 = true; Object.assign(ctx, opt.pre || {});
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  const frame = () => { clock += 16.7; const b0 = built.length; const q = raf.splice(0); for (const f of q) f(clock); perFrame.push(built.length - b0); };
  return {ctx, U: ctx.__chunkSlice1470, built, perFrame, frame, GL, adv: ms => { clock += ms; }};
}
{ const S = sim();
  ok(S.U.on === 1 && S.ctx.buildChunk.__chunkSlice1470 === 1, 'wraps buildChunk and turns on');
  ok(S.U.low === true && S.U.budget === 4 && S.U.genMs === 10, 'phone UA: 4 ms meshing budget, 10 ms generation slices');
  S.frame();
  S.ctx.buildChunk(0, 0); ok(S.built.length === 1 && S.U.now === 1, 'chunk under the player builds at once');
  S.ctx.buildChunk(0, 1); ok(S.built.length === 2, 'neighbour chunk within 10 blocks builds at once even with the budget spent');
  for (const [cx, cz] of [[3, 3], [3, 2], [2, 3], [4, 4], [3, 4]]) S.ctx.buildChunk(cx, cz);
  ok(S.built.length === 2 && S.U.q === 5, 'far chunks requested in a burst are queued, not built in the same frame (' + S.U.q + ' queued)');
  for (let i = 0; i < 40 && S.U.q; i++) S.frame();
  ok(S.U.q === 0 && S.built.length === 7, 'queue drains over the next frames (' + S.U.drained + ' drained)');
  ok(Math.max(...S.perFrame) <= 1, 'never more than one 20 ms chunk in a frame (max ' + Math.max(...S.perFrame) + ')');
  ok(S.built[2] === 2 * 64 + 3 || S.built[2] === 3 * 64 + 2, 'nearest queued chunk is built first');
  ok(S.ctx.__syncs >= 1, 'block entities synced after the queue empties');
}
{ const S = sim({cost: 0.5}); S.frame(); for (let i = 0; i < 6; i++) S.ctx.buildChunk(4, i); ok(S.built.length >= 6, 'cheap chunks are not held back (' + S.built.length + ' built at once)'); }
{ const S = sim(); S.frame(); S.ctx.buildChunk(3, 3); S.ctx.buildChunk(3, 2); ok(S.U.q === 1, 'one queued'); S.ctx.P.x = 1000; S.ctx.P.z = 1000; S.frame();
  ok(S.U.q === 0 && S.U.dropped === 1 && S.ctx.dirtyCh.has(3 * 64 + 2), 'a queued chunk you walked away from is handed back to the streamer (dirty)'); }
{ const S = sim(); S.ctx.started = false; S.frame(); for (let i = 0; i < 5; i++) S.ctx.buildChunk(4, i); ok(S.built.length === 5 && S.U.q === 0, 'before the game starts every build runs at once'); }
{ const S = sim(); S.ctx.screen = 'loading'; S.frame(); for (let i = 0; i < 5; i++) S.ctx.buildChunk(4, i); ok(S.built.length === 5, 'loading screen builds run at once'); }
{ const S = sim(); S.frame(); S.ctx.buildChunk.__now = 1; for (let i = 0; i < 5; i++) S.ctx.buildChunk(4, i); ok(S.built.length === 5, 'world-reset drain (buildChunk.__now) runs at once'); }
{ const S = sim({pre: {__noChunkSlice1470: 1}}); ok(S.U.off === 1 && !S.ctx.buildChunk.__chunkSlice1470, 'window.__noChunkSlice1470 = 1 leaves buildChunk alone'); }
{ const S = sim({qs: '?nochunkslice'}); ok(S.U.off === 1, '?nochunkslice turns it off'); }
{ const S = sim(); S.frame(); S.ctx.buildChunk(3, 3); S.ctx.buildChunk(3, 2); S.ctx.__noChunkSlice1470 = 1; S.frame(); ok(S.U.q === 0 && S.ctx.dirtyCh.has(3 * 64 + 2), 'switching off at runtime hands the queue back to the streamer'); }
{ const S = sim(); const g = S.GL;
  ok(g.sliceMs() === 350, 'generation slice unchanged when nothing runs in the background');
  g._softHold = 1; ok(g.sliceMs() === 10, 'background generation while playing: 10 ms slices on phones');
  g.held = 1; ok(g.sliceMs() === 350, 'loading screen keeps the old slices');
  g.held = 0; g.live = 1; ok(g.sliceMs() === 350, 'loader still showing keeps the old slices');
  g.live = 0; ok(S.ctx.__csSlice1470(200) === 10, 'settle/ore 200 ms slices become 10 ms while playing');
  S.ctx.__noGenSlice1470 = 1; ok(g.sliceMs() === 350, '__noGenSlice1470 restores the old slices'); ok(S.ctx.__csSlice1470(200) === 200, '__noGenSlice1470 restores the 200 ms settle/ore slices'); }
{ const S = sim({pre: {__noGenSlice1470: 1}}); S.GL._softHold = 1; ok(S.GL.sliceMs() === 350 && !S.GL.sliceMs.__cs1470, '__noGenSlice1470 before load does not wrap the slice'); }


/* ---------- GLX-POSTSCAN1470: C131 post() column scan in memory order, same result ---------- */
{
  const a = html.indexOf('/* GLX-POSTSCAN1470'), b = html.indexOf('/* end GLX-POSTSCAN1470 */');
  ok(a > 0 && b > a, 'GLX-POSTSCAN1470 block present');
  const body = html.slice(a, b);
  ok(body.includes('__noPostScan1470') && body.includes('nopostscan'), 'POSTSCAN1470 has its off switches');
  ok(body.includes('world[idx(x, y, z)]'), 'old column loop kept as fallback');
  const run = (off, optIn) => {
    const W = 37, D = 37, H = 50, T = {WATER: 9, LAVA: 10, TORCH: 50};
    const world = new Uint16Array(W * H * D); let s = 12345; const r = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < world.length; i++) { const v = r(); world[i] = v < 0.45 ? 0 : v < 0.6 ? 9 : v < 0.65 ? 10 : v < 0.7 ? 20 : v < 0.72 ? 50 : 1 + ((v * 1000) | 0) % 30; }
    const N = W * D, ctx = {W, D, H, T, world, idx: (x, y, z) => (x * H + y) * D + z, PLANT: {20: 1}, LEAFY: {21: 1}, LOGGY: {22: 1}, performance, location: {search: (off ? '?nopostscan' : '') + (optIn ? (off ? '&' : '?') + 'chunkslice' : '')}, window: {__csOn1470: (noFlag, noUrl) => { const q = ctx0.location.search; return /[?&]chunkslice(?:[=&]|$)/.test(q) && !(noUrl && new RegExp('[?&]' + noUrl + '(?:[=&]|$)').test(q)) ? 1 : 0; }},
      surf: new Int16Array(N), wet: new Uint8Array(N), lowW: new Int16Array(N), hiW: new Int16Array(N)};
    ctx.ground = b => b && b !== T.WATER && b !== T.LAVA && !ctx.PLANT[b] && !ctx.LEAFY[b] && !ctx.LOGGY[b] && b !== T.TORCH;
    const ctx0 = ctx;
    vm.runInNewContext('with (this) {' + html.slice(a, b) + '}', ctx);
    return ctx;
  };
  const f = run(false), o = run(true);
  ok(f.window.__postScan1470.on === 0 && o.window.__postScan1470.on === 0, 'DEFAULT OFF: with no ?chunkslice the old column loop runs (no fast-path state recorded)');
  const f2 = run(false, true);
  ok(f2.window.__postScan1470 && f2.window.__postScan1470.on === 1, '?chunkslice opts the fast column scan in');
  ok(['surf', 'wet', 'lowW', 'hiW'].every(k => f2[k].every((v, i) => v === o[k][i])), '?chunkslice fast scan == old loop');
  const same = ['surf', 'wet', 'lowW', 'hiW'].every(k => f[k].every((v, i) => v === o[k][i]));
  ok(same && f.wet.some(v => v) && f.surf.some(v => v), 'fast column scan gives exactly the old surf / wet / lowW / hiW');
}


/* ---------- GLX-GENTHROTTLE1470: background slices wait for a frame with headroom, or every 3rd frame on phones ---------- */
{ const S = sim(); const g = S.GL; S.frame(); S.frame();
  ok(typeof S.ctx.__gt1470 === 'function', 'throttle hook installed');
  ok(S.ctx.__gt1470() === null, 'no throttle when nothing runs in the background');
  g._softHold = 1; let n = 0; const ask = () => { const p = S.ctx.__gt1470(); if (p) p.then(() => { n++; }); return p; };
  ok(!!ask(), 'background phase in play: the next slice waits for a frame');
  await Promise.resolve(); ok(n === 0, 'slice does not start before a frame');
  S.frame(); await Promise.resolve(); await Promise.resolve(); ok(n === 1, 'fast frame (headroom) lets the slice run at once');
  let runs = 0, pend = false; for (let i = 0; i < 9; i++) { if (!pend) { const p = S.ctx.__gt1470(); if (p) { pend = true; p.then(() => { runs++; pend = false; }); } } S.adv(100); S.frame(); await Promise.resolve(); await Promise.resolve(); }
  ok(runs === 3, 'slow frames: one slice every 3rd frame on phones (' + runs + '/9)');
  g.held = 1; ok(S.ctx.__gt1470() === null, 'loading screen keeps the old path'); g.held = 0;
  S.ctx.__noGenThrottle1470 = 1; ok(S.ctx.__gt1470() === null, '__noGenThrottle1470 restores the old path'); }
{ const i = html.indexOf('function playYield1415() {'); const seg = html.slice(i, i + 700);
  ok(seg.includes('__noGenThrottle1470') && seg.includes('__gt1470'), 'playYield1415 asks the throttle hook (with its off switch)'); }

/* ---------- GLX-POSTSLICE1470: C131 post() as resumable steps, identical code ---------- */
{
  const a = html.indexOf('\n  function post() {\n    const t0 = performance.now(), st = {}; let s = ((gSeed | 0) ^ 0x2c1b3c6d)');
  const b = html.indexOf('\n  function* post1470g() {');
  ok(a > 0 && b > a, 'C131 post() and its resumable copy post1470g are present');
  const end = (k) => html.indexOf('\n    return st; }', k) + '\n    return st; }'.length;
  const p0 = html.slice(a, end(a)).replace('function post()', 'F'), p1 = html.slice(b, end(b)).replace('function* post1470g()', 'F');
  const strip = t => t.replace(/\n    yield 0;/g, '').replace(/ \{ yield 0;/g, ' {');
  const ny = (p1.match(/yield 0;/g) || []).length;
  ok(ny >= 10, 'post1470g yields between steps (' + ny + ' points)');
  ok(strip(p1) === p0, 'post1470g is exactly post() plus yield points (same code, same order)');
  ok(!/yield/.test(p0), 'old post() is unchanged (no yields)');
  const w = html.indexOf('U.st = postSliced1470()');
  ok(w > 0 && html.slice(html.indexOf('function postSliced1470()'), w).includes('return post();'), 'wrapper uses the sliced path, old post() when off');
  const ps = html.slice(html.indexOf('function postSliced1470()'), html.indexOf('/* end GLX-POSTSLICE1470 */'));
  ok(ps.includes('__noPostSlice1470') && ps.includes('nopostslice') && ps.includes("GL.coop('c131post1470'"), 'POSTSLICE1470 off switches and coop resume');
  /* drive the generator protocol on a stand-in generator: yields until done, result cached by coop */
  const ON1470 = () => 1;
  const ctx = {performance: {now: () => 0}, window: {__csOn1470: ON1470}, location: {search: ''}, out: null};
  let calls = 0; const GL = {held: 1, YIELD: {y: 1}, _passed: {}, sliceMs: () => -1, coop(id, l, p, fn) { this._r = this._r || {}; if (this._r[id]) return this._r[id].v; for (;;) { try { const v = fn(); this._r[id] = {v}; return v; } catch (e) { if (e !== this.YIELD) throw e; calls++; } } }};
  ctx.window.__glenLoad = GL;
  const src = 'function post() { return "old"; }\n  function* post1470g() { let x = 0; x++; yield 0; x++; yield 0; x++; return "new" + x; }\n' + ps.replace(/const GL = window.__glenLoad;/, 'const GL = window.__glenLoad;') + '\nout = postSliced1470();';
  vm.runInNewContext('const PS1470 = window.__postSlice1470 = {on: 0, steps: 0, slices: 0, runs: 0, err: null};\n' + src.replace(/^\s*const PS1470[^\n]*\n/m, ''), ctx);
  ok(ctx.out === 'new3' && calls === 2, 'sliced post resumes after each yield and returns the same result (' + ctx.out + ', ' + calls + ' yields)');
  const c2 = {performance: {now: () => 0}, window: {__csOn1470: ON1470, __noPostSlice1470: 1, __glenLoad: GL}, location: {search: ''}, out: null};
  vm.runInNewContext('const PS1470 = window.__postSlice1470 = {};\n' + src, c2);
  ok(c2.out === 'old', '__noPostSlice1470 calls the old post()');
  const c3 = {performance: {now: () => 0}, window: {__glenLoad: GL}, location: {search: ''}, out: null};
  vm.runInNewContext('const PS1470 = window.__postSlice1470 = {};\n' + src, c3);
  ok(c3.out === 'old', 'DEFAULT OFF: with no ?chunkslice the old post() runs');
}


/* ---------- GLX-CHUNKSLICE-OPTIN1470: everything default OFF, ?chunkslice / window.__chunkSlice1470 = true opt in, kill switches win ---------- */
{
  const st = (opt) => { const S = sim(Object.assign({noOptIn: true}, opt)); return S; };
  let S = st(); ok(!S.U.on && S.U.off === 1 && S.U.defaultOff === 1 && S.ctx.__csOptIn1470 === 0, 'DEFAULT OFF: block stays off with no ?chunkslice');
  S.ctx.buildChunk(4, 4); S.ctx.buildChunk(4, 5); ok(S.built.length === 2 && S.U.q === 0, 'DEFAULT OFF: chunks build exactly as before (no queue)');
  ok(typeof S.ctx.__csOn1470 === 'function' && S.ctx.__csOn1470('__noPostScan1470', 'nopostscan') === 0, 'DEFAULT OFF: opt-in helper says off');
  ok(typeof S.ctx.__gt1470 !== 'function', 'DEFAULT OFF: no generation-throttle hook');
  S = st({qs: '?glen=1&chunkslice'}); ok(S.U.on === 1 && S.ctx.__csOptIn1470 === 1 && S.ctx.__csOn1470('x') === 1, '?chunkslice turns the block on');
  S = st({qs: '?chunkslice=1'}); ok(S.U.on === 1, '?chunkslice=1 turns the block on');
  S = st({qs: '?chunkslices'}); ok(!S.U.on, '?chunkslices does not count as the opt-in');
  S = st({pre: {__chunkSlice1470: true}}); ok(S.U.on === 1 && S.ctx.__csOptIn1470 === 1, 'window.__chunkSlice1470 = true before load turns it on');
  S = st({qs: '?chunkslice&nochunkslice'}); ok(!S.U.on && S.U.off === 1 && S.ctx.__csOn1470('x') === 0, '?nochunkslice wins over ?chunkslice');
  S = st({qs: '?chunkslice', pre: {__noChunkSlice1470: 1}}); ok(!S.U.on && S.ctx.__csOn1470('x') === 0, 'window.__noChunkSlice1470 wins over ?chunkslice');
  S = st({qs: '?chunkslice&nopostscan'}); ok(S.U.on === 1 && S.ctx.__csOn1470('__noPostScan1470', 'nopostscan') === 0 && S.ctx.__csOn1470('__noPostSlice1470', 'nopostslice') === 1, '?nopostscan turns off only the column scan, opt-in kept for the rest');
  S = st({qs: '?chunkslice', pre: {__noPostSlice1470: 1}}); ok(S.ctx.__csOn1470('__noPostSlice1470', 'nopostslice') === 0, 'window.__noPostSlice1470 turns off only the sliced carving');
}

/* ---------- browser (phone mode) ---------- */
const bix = process.argv.indexOf('--browser');
if (bix > 0) {
  const PORT = Number(process.argv[bix + 1] || 15480), OUT = process.argv[bix + 2] || '/tmp';
  const {chromium} = await import('playwright-core');
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm'};
  const server = http.createServer((q, s) => { const p = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(p.endsWith('/') ? p + 'index.html' : p, (e, d) => { if (e) { s.writeHead(404); s.end(); return; } s.writeHead(200, {'content-type': types[path.extname(p)] || 'application/octet-stream'}); s.end(d); }); }).listen(PORT);
  const browser = await chromium.launch({executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-sandbox', '--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required']});
  const run = async (q) => {
    const ctx = await browser.newContext({viewport: {width: 844, height: 390}, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 12; SM-A125F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'});
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e).slice(0, 200)));
    await page.goto(`http://127.0.0.1:${PORT}/game.html?nosw=1${q}`, {waitUntil: 'domcontentloaded', timeout: 180000});
    await page.waitForFunction(() => typeof screen !== 'undefined' && screen === 'title', null, {timeout: 240000});
    await page.waitForTimeout(2000);
    await page.evaluate(() => { try { document.getElementById('worldName').value = 'ChunkSlice'; } catch (_) {} newMode = 'survival'; createWorld(); });
    await page.waitForFunction(() => started && screen !== 'loading', null, {timeout: 900000, polling: 1000});
    await page.waitForTimeout(5000);
    const r = await page.evaluate(async () => { const t0 = performance.now(); let last = t0, mx = 0, h100 = 0;
      await new Promise(res => { const step = () => { const t = performance.now(), dt = t - last; last = t; if (dt > mx) mx = dt; if (dt > 100) h100++; try { paused = false; P.x += -Math.sin(P.yaw) * 4.3 * Math.min(dt, 200) / 1000; P.z += -Math.cos(P.yaw) * 4.3 * Math.min(dt, 200) / 1000; } catch (_) {} if (t - t0 > 20000) res(); else requestAnimationFrame(step); }; requestAnimationFrame(step); });
      const U = window.__chunkSlice1470 || {}; const hub = window.__lagHub && __lagHub.list ? __lagHub.list().find(x => x.id === 'CHUNKSLICE1470') : null;
      return {gen: U.genSlices || 0, on: U.on, off: U.off, err: U.err, deferred: U.deferred, drained: U.drained, q: U.q, now: U.now, chunks: chunkObjs.size, mx: Math.round(mx), h100, ver: GAME_VERSION, hub: hub ? {on: hub.on} : null}; });
    await ctx.close(); return {r, errs};
  };
  const a = await run('');
  console.log('BROWSER on', JSON.stringify(a));
  ok(a.r.on === 1 && !a.r.err, 'phone mode: block on, no error (' + a.r.err + ')');
  ok(a.errs.length === 0, 'phone mode: no page errors (' + a.errs.join(' | ') + ')');
  ok(a.r.chunks > 4 && a.r.q < 200, 'phone mode: world meshed while walking (' + a.r.chunks + ' chunks, queue ' + a.r.q + ')');
  ok(a.r.hub && a.r.hub.on !== undefined, 'phone mode: listed in __lagHub');
  const b = await run('&nochunkslice');
  console.log('BROWSER off', JSON.stringify(b));
  ok(b.r.off === 1 && b.errs.length === 0 && b.r.chunks > 4, '?nochunkslice: old behaviour, world meshed, no page errors');
  await browser.close(); server.close();
}
console.log(`\n${n - fail}/${n} passed`);
process.exit(fail ? 1 : 0);
