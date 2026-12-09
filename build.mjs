// 构建：打包成单个经典脚本（ES2017 / Chrome 61），并整理出可直接上传的 dist 目录。
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
const r = await build({
  entryPoints: ['src/runtime/main.js'], bundle: true, format: 'iife', target: ['chrome61'],
  minify: true, legalComments: 'none', outfile: 'dist/app.js', logLevel: 'warning', metafile: true
});
cpSync('src/index.html', 'dist/index.html');
cpSync('src/boot-guard.js', 'dist/boot-guard.js');
cpSync('src/style.css', 'dist/style.css');
for (const area of ['lobby', 'workshop', 'lounge']) {
  if (existsSync('src/generated/baked-' + area + '.js')) cpSync('src/generated/baked-' + area + '.js', 'dist/baked-' + area + '.js');
}
const bytes = Object.values(r.metafile.outputs).reduce((a, o) => a + o.bytes, 0);
console.log('bundle bytes', bytes);
