// ゲームごとに 1ファイルの HTML を作る
//   ころん  : src/js/*.js        + src/template.html      + src/style.css      → docs/koron/index.html
//   カート  : src/kart/js/*.js   + src/kart/template.html + src/kart/style.css → docs/kart/index.html
//   えらぶ画面: src/launcher.html → docs/index.html（どちらのゲームを遊ぶか選ぶだけの軽いページ）
// JS は各フォルダの *.js をファイル名の順に連結し、1つの即時関数に包む
// 使い方: npm run build（全部）／ node build.mjs koron ／ node build.mjs kart
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('./', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

function buildGame(name, srcDir, outDir) {
  const dir = new URL(srcDir + 'js/', root);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
  const body = files.map((f) => `// ===== ${f} =====\n` + readFileSync(new URL(f, dir), 'utf8')).join('\n');
  // 曲などのファイル（srcDir/assets/）を base64 で埋めこむ
  let assets = '';
  const adir = new URL(srcDir + 'assets/', root);
  if (existsSync(adir)) {
    const list = readdirSync(adir).filter((f) => !f.startsWith('.')).sort();
    assets = 'const ASSETS = {\n' + list.map((f) => `  ${JSON.stringify(f)}: '${readFileSync(new URL(f, adir)).toString('base64')}',`).join('\n') + '\n};\n';
  }
  const js = `(() => {\n'use strict';\n${assets}${body}\n})();`;
  const html = read(srcDir + 'template.html').replace('%%CSS%%', () => read(srcDir + 'style.css')).replace('%%JS%%', () => js);
  mkdirSync(new URL(outDir, root), { recursive: true });
  writeFileSync(new URL(outDir + 'index.html', root), html);
  console.log(`built ${outDir}index.html (${html.length} bytes, ${files.length} files) [${name}]`);
}

const only = process.argv[2];
if (!only || only === 'koron') buildGame('koron', 'src/', 'docs/koron/');
if ((!only || only === 'kart') && existsSync(new URL('src/kart/js/', root))) buildGame('kart', 'src/kart/', 'docs/kart/');
if (!only || only === 'launcher') {
  const html = read('src/launcher.html');
  writeFileSync(new URL('docs/index.html', root), html);
  console.log(`built docs/index.html (${html.length} bytes) [launcher]`);
}
