// GLX-GTALAG1/2: windowed coarse terrain + water (static checks). Usage: node tests/gtalag-gpu.mjs
import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'game.html'), 'latin1');
let n = 0, fail = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.error('FAIL', m); } else console.log('ok', m); };
for (const [id, sw, q, fn] of [['GTALAG1', '__noGtaLag1', 'nogtalag1', 'terrWin1580'], ['GTALAG2', '__noGtaLag2', 'nogtalag2', 'watWin1581']]) {
  const a = html.indexOf('===== GLX-' + id + ' ('), b = html.indexOf('===== /GLX-' + id + ' =====');
  ok(a > 0 && b > a, id + ' block marked');
  const src = html.slice(a, b);
  ok(src.includes(sw) && src.includes(q), id + ' has window flag and ?url off switch');
  ok(!/anisotropy|minFilter|magFilter|generateMipmaps|texImage|\.image\s*=|\.map\s*=|(^|[^.\w])delete\s/.test(src.replace(/\/\/[^\n]*/g, '')), id + ' touches no texture and deletes nothing');
  ok(html.includes("['" + id + "', 'gpu'"), id + ' registered in __lagHub');
  ok(fs.readFileSync(path.join(root, 'docs/LAG-MAP.md'), 'utf8').includes('| ' + id + ' |'), id + ' in docs/LAG-MAP.md');
  ok(html.includes(fn + '('), id + ' is called from refreshNear');
}
const ver = (html.match(/const GAME_VERSION = '([\d.]+)'/) || [])[1], vj = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).v;
const top = (html.match(/window\.PATCH_NOTES = \[\n\{"v": ?"v([\d.]+)"/) || [])[1];
ok(ver === vj && ver === top, 'GAME_VERSION, version.json, top patch note agree (' + ver + '/' + vj + '/' + top + ')');
console.log((n - fail) + '/' + n + ' passed'); process.exit(fail ? 1 : 0);
