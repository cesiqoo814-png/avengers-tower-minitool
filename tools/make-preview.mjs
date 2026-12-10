// 预览打包：把 dist/ 合成一个能直接双击打开的单文件 preview/index.html（样式、脚本、烘焙数据全部内联）。
// 用法：
//   node build.mjs && node tools/make-preview.mjs             只生成 preview/index.html
//   node build.mjs && node tools/make-preview.mjs --publish   另外把 dist/ 原样发布到 here.now，打印可访问的链接
//
// 注意：单文件版是「给人预览用」的，和上传小红书的 dist/ 不是一回事 —— 它用了内联脚本，过不了平台审计，也不需要过。
// 发布通道说明：here.now 是给 agent 用的静态托管，匿名发布不需要账号；匿名站点 24 小时后过期，
// 打开返回的 claimUrl 用邮箱登录认领后变成永久站点（认领链接只返回一次，记在 preview/published.json 里，别提交进仓库）。
// 发布的就是 dist/ 目录本身（多文件、无内联脚本），所以线上预览和平台包是同一份东西。
// HERENOW_API_KEY=<key> 可以直接发到自己的账号下（永久）；HERENOW_SLUG + HERENOW_CLAIM_TOKEN 可以更新同一个匿名站点。
//
// 缓存（第三轮踩过的坑）：here.now 给脚本和样式发的是 cache-control: max-age=3600，而 index.html 是 no-cache。
// 原地更新同一个站点时，回访的人会拿到「新 index.html + 旧 app.js」的混搭（选项按钮白底白字、新置景看不到）。
// 所以线上那份 index.html 里所有资源地址都带 ?v=<内容哈希>，内容一变地址就变。dist/ 本身不带（平台包保持干净）。
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = (f) => readFileSync('dist/' + f, 'utf8');
const html = read('index.html');
// 单文件版把字体也内联成 data URI
const css = read('style.css').replace(/url\(\.\/([\w-]+\.woff)\)/g, (m, f) => 'url(data:font/woff;base64,' + readFileSync('dist/' + f).toString('base64') + ')');
const scripts = ['boot-guard.js', 'baked-lobby.js', 'baked-workshop.js', 'baked-lounge.js', 'avatars.js', 'app.js'].map(read);
const safe = (js) => js.replace(/<\/script/gi, '<\\/script');

function page(headExtra, bodyTail) {
  // 替换串一律用函数返回：压缩后的 JS 里到处是 $&、$' 这类片段，直接当替换串会被 String.replace 当成占位符展开
  let out = html.replace('<link rel="stylesheet" href="./style.css">', () => '<style>\n' + css + '\n' + headExtra + '</style>');
  out = out.replace(/<script[^>]*src="\.\/[^"]+"[^>]*><\/script>\s*/g, '');
  return out.replace('</body>', () => bodyTail + '\n</body>');
}

// ---------- 1) 单文件离线版 ----------
mkdirSync('preview', { recursive: true });
const single = page('', scripts.map((s) => '<script>\n' + safe(s) + '\n</script>').join('\n'));
writeFileSync('preview/index.html', single);
console.log('preview/index.html', Math.round(single.length / 1024) + ' KB');

if (!process.argv.includes('--publish')) process.exit(0);

// ---------- 2) 发布 dist/ 到 here.now ----------
const BASE = 'https://here.now';
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp', gif: 'image/gif', woff: 'font/woff' };
const names = readdirSync('dist').filter((f) => statSync('dist/' + f).isFile() && f !== '.DS_Store').sort();
const hash = createHash('sha1');
for (const f of names) hash.update(f).update(readFileSync('dist/' + f));
const ver = hash.digest('hex').slice(0, 10);
// 线上用的 index.html / style.css：资源地址带版本号
const stamp = (text) => text.replace(/((?:href|src)="\.\/[\w.-]+\.(?:css|js))"/g, (m, a) => a + '?v=' + ver + '"');
writeFileSync('preview/site-index.html', stamp(read('index.html')));
writeFileSync('preview/site-style.css', read('style.css').replace(/url\(\.\/([\w-]+\.woff)\)/g, (m, f) => 'url(./' + f + '?v=' + ver + ')'));
const SITE_SRC = { 'index.html': 'preview/site-index.html', 'style.css': 'preview/site-style.css' };
const files = names.map((f) => {
  const src = SITE_SRC[f] || 'dist/' + f;
  return { path: f, src: src, size: statSync(src).size, contentType: TYPES[f.split('.').pop()] || 'application/octet-stream' };
});
console.log('asset version', ver);
// 界面设计 demo（node tools/design-build.mjs 生成的单文件）一起挂在 /design/ 下；它只是给人看的，不进平台包
if (existsSync('design/dist/index.html')) files.push({ path: 'design/index.html', src: 'design/dist/index.html', size: statSync('design/dist/index.html').size, contentType: TYPES.html });
const headers = { 'content-type': 'application/json', 'X-HereNow-Client': 'claude-code/direct-api' };
if (process.env.HERENOW_API_KEY) headers.Authorization = 'Bearer ' + process.env.HERENOW_API_KEY;
const slug0 = process.env.HERENOW_SLUG;
const body = { files: files.map((f) => ({ path: f.path, size: f.size, contentType: f.contentType })) };
if (slug0 && process.env.HERENOW_CLAIM_TOKEN) body.claimToken = process.env.HERENOW_CLAIM_TOKEN;
async function call(method, url, payload) {
  const r = await fetch(url, { method, headers, body: JSON.stringify(payload) });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch (e) { throw new Error(method + ' ' + url + ' → ' + r.status + ' ' + t.slice(0, 300)); }
  if (!r.ok) throw new Error(method + ' ' + url + ' → ' + r.status + ' ' + t.slice(0, 500));
  return j;
}
const created = await call(slug0 ? 'PUT' : 'POST', BASE + '/api/v1/publish' + (slug0 ? '/' + slug0 : ''), body);
const slug = created.slug || slug0;
const up = created.upload || {};
for (const u of (up.uploads || [])) {
  const f = files.find((x) => x.path === u.path);
  const r = await fetch(u.url, { method: u.method || 'PUT', headers: Object.assign({ 'Content-Type': f.contentType }, u.headers || {}), body: readFileSync(f.src) });
  if (!r.ok) throw new Error('upload ' + u.path + ' → ' + r.status + ' ' + (await r.text()).slice(0, 300));
  console.log('uploaded', u.path, f.size);
}
const fin = await call('POST', up.finalizeUrl || (BASE + '/api/v1/publish/' + slug + '/finalize'), Object.assign({ versionId: up.versionId }, body.claimToken ? { claimToken: body.claimToken } : {}));
// 更新已有匿名站点时接口不再返回认领链接和过期时间：沿用上一次记下的
let prev = {};
try { prev = JSON.parse(readFileSync('preview/published.json', 'utf8')); } catch (e) { /* 第一次发布 */ }
if (prev.slug !== slug) prev = {};
const out = {
  siteUrl: fin.siteUrl || created.siteUrl || prev.siteUrl, slug: slug,
  claimUrl: created.claimUrl || fin.claimUrl || prev.claimUrl || null,
  claimToken: created.claimToken || process.env.HERENOW_CLAIM_TOKEN || prev.claimToken || null,
  expiresAt: created.expiresAt || fin.expiresAt || prev.expiresAt || null, at: new Date().toISOString(), version: ver
};
writeFileSync('preview/published.json', JSON.stringify(out, null, 2) + '\n');
console.log('PREVIEW URL', out.siteUrl);
if (out.claimUrl) console.log('CLAIM URL  ', out.claimUrl, '（匿名站点，过期时间 ' + out.expiresAt + '）');
