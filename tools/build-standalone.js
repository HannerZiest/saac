/* =========================================================================
   tools/build-standalone.js

   Bundles the game into a single self-contained HTML file (dist/saac.html)
   for hosting somewhere that wants one file -- an artifact page, a gist, an
   email attachment. The normal way to play is still to open index.html;
   nothing in the game requires this script.

   Usage:  node tools/build-standalone.js
   ========================================================================= */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'dist');
const OUT = path.join(OUT_DIR, 'saac.html');

/* Same order as the script tags in index.html. */
const FILES = [
  'utils.js', 'input.js', 'projectile.js', 'particles.js', 'items.js',
  'pickups.js', 'player.js', 'enemies.js', 'boss.js', 'room.js',
  'floor.js', 'ui.js', 'game.js'
];

const shell = fs.readFileSync(path.join(__dirname, 'standalone-shell.html'), 'utf8');

/* One <script> per source file: top-level `const`/`class` share the global
   lexical scope across classic scripts exactly as they do via script tags,
   and keeping them separate preserves file names in stack traces. */
const bundle = FILES.map(function (f) {
  const src = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
  if (src.indexOf('</script') !== -1) throw new Error('cannot inline ' + f + ': contains </script');
  return '<script>\n/* ---- js/' + f + ' ---- */\n' + src + '</script>';
}).join('\n');

if (shell.indexOf('<!--GAME_JS-->') === -1) throw new Error('shell is missing the <!--GAME_JS--> marker');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT, shell.replace('<!--GAME_JS-->', bundle));

console.log('wrote ' + path.relative(ROOT, OUT) + '  (' +
  Math.round(fs.statSync(OUT).size / 1024) + ' kB, ' + FILES.length + ' scripts inlined)');
