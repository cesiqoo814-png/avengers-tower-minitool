// 构建：打包成单个经典脚本（ES2017 / Chrome 61），并整理出可直接上传的 dist 目录。
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
const r = await build({
  entryPoints: ['src/runtime/main.js'], bundle: true, format: 'iife', target: ['chrome61'],
  banner: { js: '/*!\n' + readFileSync('node_modules/three/LICENSE', 'utf8') + '\n*/' },
  minify: true, legalComments: 'inline', outfile: 'dist/app.js', logLevel: 'warning', metafile: true
});
cpSync('src/index.html', 'dist/index.html');
cpSync('src/boot-guard.js', 'dist/boot-guard.js');
const fontLicenses = ['OFL-BarlowCondensed.txt', 'OFL-Michroma.txt']
  .map(name => readFileSync('src/fonts/' + name, 'utf8'));
writeFileSync('dist/style.css', readFileSync('src/style.css', 'utf8') + '\n/*!\n' + fontLicenses.join('\n\n') + '\n*/\n');
// 界面用的拉丁字体（OFL，已裁成只含基本拉丁字符）：平铺在包的根目录
for (const f of ['BarlowCondensed-Medium.woff', 'BarlowCondensed-SemiBold.woff', 'Michroma-Regular.woff']) cpSync('src/fonts/' + f, 'dist/' + f);
for (const area of ['lobby', 'workshop', 'lounge']) {
  if (existsSync('src/generated/baked-' + area + '.js')) cpSync('src/generated/baked-' + area + '.js', 'dist/baked-' + area + '.js');
}
// 工牌头像图集：转成 data URI 放进一个普通脚本（画进 canvas 不会污染画布，file:// 下也能导出工牌）
if (existsSync('src/avatars.jpg')) writeFileSync('dist/avatars.js', 'window.__AVATARS="data:image/jpeg;base64,' + readFileSync('src/avatars.jpg').toString('base64') + '";\n');
else writeFileSync('dist/avatars.js', 'window.__AVATARS=null;\n');
const bytes = Object.values(r.metafile.outputs).reduce((a, o) => a + o.bytes, 0);
console.log('bundle bytes', bytes);
