// 界面设计 demo 的打包和出图。
//   node tools/design-build.mjs            → design/dist/index.html（单文件：样式、脚本、字体、底图全部内联，可双击打开，也会随预览站点发布到 /design/）
//   node tools/design-build.mjs --boards   → 另外用 design/shots/*.png 拼出 design/boards/方案总览.jpg 和每个方案一张大图
//                                            （先跑 node tools/design-shots.mjs 生成 shots）
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const D = 'design/';
const b64 = (f) => readFileSync(D + f).toString('base64');
let css = readFileSync(D + 'demo.css', 'utf8');
css = css.replace(/url\(\.\/fonts\/([\w-]+\.woff)\)/g, (m, f) => 'url(data:font/woff;base64,' + b64('fonts/' + f) + ')');
css = css.replace(/url\(\.\/bg\/(\w+\.jpg)\)/g, (m, f) => 'url(data:image/jpeg;base64,' + b64('bg/' + f) + ')');
const js = readFileSync(D + 'demo.js', 'utf8').replace(/<\/script/gi, '<\\/script');
let html = readFileSync(D + 'demo.html', 'utf8');
html = html.replace('<link rel="stylesheet" href="./demo.css">', () => '<style>\n' + css + '\n</style>');
html = html.replace('<script src="./demo.js"></script>', () => '<script>\n' + js + '\n</script>');
mkdirSync(D + 'dist', { recursive: true });
writeFileSync(D + 'dist/index.html', html);
console.log('design/dist/index.html', Math.round(html.length / 1024) + ' KB');
if (!process.argv.includes('--boards')) process.exit(0);

const puppeteer = (await import('puppeteer-core')).default;
const DIRS = [
  ['a', '方案 A', '全息管家', 'J.A.R.V.I.S. HOLOGRAPHIC HUD', '不要卡片和底板，界面是管家投在你眼前的光：发光细线、环形刻度、读数。冰蓝 + 白，只有警示才用橙色。'],
  ['b', '方案 B', '装甲涂装', 'ARMOR PLATING', '界面像一件装备：枪灰装甲板、斜切角、热棒红配金色描线、警示斜纹。按钮有分量，像能按下去的硬件。'],
  ['c', '方案 C', '电影片头', 'CINEMATIC TITLE', '界面尽量「不存在」：遮幅、金属质感片名、左下角地点字幕、字幕式对白。把画面完全让给场景。']
];
const SCR = [['title', '开屏'], ['hud', '进入后 · 任务条 / 管家提示 / 场景光标'], ['list', '待办清单展开'], ['choice', '选择弹窗'], ['result', '结果反馈']];
const shot = (d, s) => 'file://' + resolve(D + 'shots/' + d + '-' + s + '.png');
const base = `*{box-sizing:border-box;margin:0;padding:0}body{background:#0b0d10;color:#e8ecf0;font-family:"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",sans-serif;-webkit-font-smoothing:antialiased}
h1{font-size:44px;font-weight:600;letter-spacing:.04em}h1 b{display:inline-block;margin-right:18px;padding:2px 16px;font-size:30px;vertical-align:6px;color:#0b0d10;background:#e8ecf0}
h1 em{font-style:normal;font-size:20px;letter-spacing:.3em;color:#6f7a85;margin-left:20px}.desc{margin-top:14px;font-size:22px;line-height:1.6;color:#aab3bd;max-width:1500px}
figure{display:inline-block;vertical-align:top}figure img{display:block;width:100%;border-radius:6px}figcaption{margin-top:12px;font-size:19px;color:#8f99a4;letter-spacing:.06em}`;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
const page = await browser.newPage();
mkdirSync(D + 'boards', { recursive: true });
async function render(name, width, body, extra) {
  const tmp = resolve(D + 'shots/_board.html');
  writeFileSync(tmp, '<!DOCTYPE html><html lang="zh-CN"><meta charset="UTF-8"><style>' + base + (extra || '') + '</style><body>' + body + '</body></html>');
  await page.setViewport({ width, height: 800, deviceScaleFactor: 1 });
  await page.goto('file://' + tmp, { waitUntil: 'load' });
  await page.screenshot({ path: D + 'boards/' + name, type: 'jpeg', quality: 88, fullPage: true });
  console.log('design/boards/' + name);
}
for (const [d, k, zh, en, desc] of DIRS) {
  await render(k.replace(' ', '') + '-' + zh + '.jpg', 2400,
    '<div style="padding:56px 60px 60px"><h1><b>' + k + '</b>' + zh + '<em>' + en + '</em></h1><p class="desc">' + desc + '</p><div style="margin-top:40px;white-space:nowrap">' +
    SCR.map(([s, cap], i) => '<figure style="width:432px;margin-right:' + (i < 4 ? 30 : 0) + 'px"><img src="' + shot(d, s) + '"><figcaption>' + cap + '</figcaption></figure>').join('') + '</div></div>');
}
await render('方案总览.jpg', 2000,
  '<div style="padding:50px 50px 20px"><h1>界面重做 · 三套方向<em>同一批画面，三种电影语言</em></h1><p class="desc">每行一套方案，从左到右：开屏 → 进入后 → 待办清单 → 选择弹窗 → 结果反馈。底图是游戏里的真实画面，界面是这次新画的。</p>' +
  DIRS.map(([d, k, zh, en, desc]) => '<div class="row"><div class="side"><b>' + k + '</b><h2>' + zh + '</h2><em>' + en + '</em><p>' + desc + '</p></div>' +
    SCR.map(([s]) => '<figure style="width:292px;margin-left:20px"><img src="' + shot(d, s) + '"></figure>').join('') + '</div>').join('') + '</div>',
  '.row{margin-top:40px;white-space:nowrap;padding-bottom:34px;border-bottom:1px solid #1d2228}.row:last-child{border:0}.side{display:inline-block;vertical-align:top;width:320px;white-space:normal;padding-right:20px}.side b{display:inline-block;padding:2px 12px;font-size:22px;color:#0b0d10;background:#e8ecf0}.side h2{margin-top:16px;font-size:40px;font-weight:600}.side em{display:block;margin-top:6px;font-style:normal;font-size:14px;letter-spacing:.24em;color:#6f7a85}.side p{margin-top:18px;font-size:18px;line-height:1.75;color:#aab3bd}');
await browser.close();
