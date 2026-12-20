// v1.2.345 GLX-LOADPLAYBTN: Play button on the GlenTheftAuto loading screen.
// Usage: node tests/v345-gta-load-play.mjs http://localhost:PORT/game.html
import {createRequire} from 'node:module';
let chromium; for (const b of ['/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/x.js', '/workspace/qa/gta-lag/x.js']) { try { ({chromium} = createRequire(b)('playwright-core')); break; } catch (_) {} }
if (!chromium) throw new Error('playwright-core not found');
const BASE = process.argv[2] || 'http://localhost:8791/game.html';
let fails = 0, n = 0; const ok = (c, l, extra) => { n++; if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + l + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };
const browser = await chromium.launch({executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required']});

const state = () => { const G = window.__gta1524, l = document.getElementById('scr-gta-load'), m = document.getElementById('scr-gta'), b = document.getElementById('gtaLoadPlayBtn'), a = document.getElementById('gtaThemeAudio'), s = document.getElementById('gtaStart');
  return { menu: !!(m && m.classList.contains('on')), startVis: !!(s && s.offsetParent), load: !!(l && l.classList.contains('on')), btn: !!(b && b.offsetParent), btnText: b ? b.textContent : null,
    active: !!(G && G.active), ready: !!(G && G.ready), menuHidden: !!(document.getElementById('menu') || {}).classList?.contains('hidden'),
    lp: window.__loadPlayBtn ? { on: __loadPlayBtn.on, off: __loadPlayBtn.off, queued: __loadPlayBtn.queued, taps: __loadPlayBtn.taps, entered: __loadPlayBtn.entered, via: __loadPlayBtn.via, err: __loadPlayBtn.err } : null,
    theme: a ? { t: +a.currentTime.toFixed(2), paused: a.paused, src: (a.currentSrc || a.src).split('/').slice(-1)[0] } : null,
    px: typeof P !== 'undefined' && P ? [+P.x.toFixed(1), +P.y.toFixed(1), +P.z.toFixed(1)] : null, ver: typeof GAME_VERSION !== 'undefined' ? GAME_VERSION : null }; };
const ev = (page, f, a) => page.evaluate(f, a).catch(e => ({ evalErr: String(e).slice(0, 160) }));
async function until(page, pred, ms) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await ev(page, state); if (v && !v.evalErr && pred(v)) return v; await page.waitForTimeout(200); } return v; }

async function open(tag, { q = '', init = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror ' + String(e).slice(0, 240)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console ' + m.text().slice(0, 240)); });
  page.on('response', r => { if (r.status() >= 400) errs.push('http ' + r.status() + ' ' + r.url().slice(-70)); });
  if (init) await page.addInitScript(init);
  await page.goto(BASE + q, { waitUntil: 'commit', timeout: 300000 });
  const s = await until(page, v => v.startVis || v.load, 240000);
  return { ctx, page, errs, s, tag };
}
async function pressMenuPlay(page) { await page.tap('#gtaStart').catch(async () => { await page.click('#gtaStart'); }); }
async function inGame(page, ms = 300000) { return until(page, v => v.active && !v.load && v.menuHidden, ms); }
async function playable(page) {
  const a = await ev(page, state); await page.keyboard.down('w'); await page.waitForTimeout(1500); await page.keyboard.up('w'); await page.waitForTimeout(300);
  const b = await ev(page, state); const moved = a.px && b.px ? Math.hypot(b.px[0] - a.px[0], b.px[2] - a.px[2]) : 0;
  const drawn = await ev(page, () => { try { const c = renderer.domElement; return { w: c.width, h: c.height, calls: renderer.info.render.calls, tiles: window.__gta1524.nTiles }; } catch (e) { return { e: String(e) }; } });
  return { moved: +moved.toFixed(2), drawn };
}

// ---------- default: early tap is queued, enters as soon as the city is ready ----------
{
  const S = await open('default'); const { page } = S;
  ok(S.s && S.s.ver >= '1.2.346', 'default: game reports v1.2.346 or later', S.s && S.s.ver);
  ok(S.s && S.s.startVis, 'default: main menu Play is shown first');
  await pressMenuPlay(page);
  const L = await until(page, v => v.load && v.btn, 60000);
  ok(L.load, 'default: loading screen is shown after menu Play');
  ok(L.btn, 'default: the new Play button appears on the loading screen', L.btnText);
  const before = L.theme;
  await page.tap('#gtaLoadPlayBtn');
  await page.waitForTimeout(400);
  const Q = await ev(page, state);
  ok(Q.lp && Q.lp.taps >= 1, 'default: tap on the loading Play button is registered', Q.lp);
  if (!Q.active) ok(Q.load && Q.lp.queued === 1 && /Starting/.test(Q.btnText || ''), 'default: early tap is queued, loading screen stays up while the city builds', { load: Q.load, btn: Q.btnText, lp: Q.lp });
  else ok(true, 'default: city was already ready at tap time, entered straight away');
  const tTap = Date.now();
  const G = await inGame(page, 300000);
  ok(G.active && !G.load && G.menuHidden, 'default: after the tap the game is entered and the loading screen is gone', { ms: Date.now() - tTap, lp: G.lp });
  const E = await until(page, v => v.lp && v.lp.entered >= 1 && v.lp.queued === 0, 5000);
  ok(E.lp && E.lp.entered >= 1 && E.lp.queued === 0, 'default: entry came through the queued Play tap (queue cleared after entry)', E.lp);
  const after = G.theme;
  ok(before && after && after.src === before.src && after.t >= before.t && !after.paused, 'default: theme keeps playing without restarting across the skip', { before, after });
  await page.waitForTimeout(1500);
  const pl = await playable(page);
  ok(pl.moved > 0.3, 'default: player can move in the city (W)', pl.moved);
  ok(pl.drawn && pl.drawn.calls > 0, 'default: the city is drawn (render calls > 0)', pl.drawn);
  ok(S.errs.length <= 2, 'default: no new console/page errors (baseline resource 404s allowed)', S.errs);
  console.log('   default errors:', JSON.stringify(S.errs));
  await S.ctx.close();
}

// ---------- default: Enter key on the loading screen ----------
{
  const S = await open('enter'); const { page } = S;
  await pressMenuPlay(page);
  const L = await until(page, v => v.load && v.btn, 60000);
  ok(L.btn, 'Enter: Play button visible on loading screen');
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const Q = await ev(page, state);
  ok(Q.lp && Q.lp.taps >= 1 && Q.lp.via === 'key', 'Enter: key press on the loading screen counts as Play', Q.lp);
  const G = await inGame(page, 300000);
  ok(G.active && !G.load, 'Enter: game entered after the city is ready');
  ok(S.errs.length <= 2, 'Enter: no new console/page errors', S.errs);
  await S.ctx.close();
}

// ---------- default: no tap, normal flow still enters by itself ----------
{
  const S = await open('notap'); const { page } = S;
  await pressMenuPlay(page);
  const L = await until(page, v => v.load && v.btn, 60000);
  ok(L.btn, 'no tap: Play button visible on loading screen');
  const G = await inGame(page, 300000);
  ok(G.active && !G.load && G.lp && G.lp.taps === 0, 'no tap: original loading flow still enters the city by itself', G.lp);
  await S.ctx.close();
}

// ---------- off switches ----------
for (const [tag, o] of [['?noloadplaybtn', { q: '?noloadplaybtn' }], ['window.__noLoadPlayBtn', { init: () => { window.__noLoadPlayBtn = 1; } }], ["localStorage glen_noloadplaybtn", { init: () => { try { localStorage.setItem('glen_noloadplaybtn', '1'); } catch (_) {} } }]]) {
  const S = await open(tag, o); const { page } = S;
  await pressMenuPlay(page);
  const L = await until(page, v => v.load, 60000);
  ok(L.load, tag + ': loading screen is shown');
  let sawBtn = false; const end = Date.now() + 300000; let G;
  while (Date.now() < end) { G = await ev(page, state); if (G.btn || (await page.$('#gtaLoadPlayBtn'))) sawBtn = true; if (G.active && !G.load) break; if (G.load) { await page.keyboard.press('Enter').catch(() => {}); } await page.waitForTimeout(500); }
  ok(!sawBtn, tag + ': Play button never appears on the loading screen');
  ok(G && G.active && !G.load, tag + ': original loading flow enters the city by itself');
  ok(!G.lp || G.lp.off === 1, tag + ': feature reports off', G.lp);
  const pl = await playable(page);
  ok(pl.moved > 0.3, tag + ': player can move in the city', pl.moved);
  ok(S.errs.length <= 2, tag + ': no new console/page errors', S.errs);
  await S.ctx.close();
}
await browser.close();
console.log((fails ? 'FAILED ' : 'ALL PASSED ') + (n - fails) + '/' + n);
process.exit(fails ? 1 : 0);
