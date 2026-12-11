// 鼠标转视角自检：不按键移动不该转；按住拖动才转；在界面元素上松手之后再移动也不该转。
// 用法：node tools/mouse-check.mjs   （URL=<地址> 可测线上版本）
import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
const url = (process.env.URL || 'file://' + resolve('dist/index.html')) + '?debug=1&q=0';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 1100, height: 720, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await page.click('#start'); await wait(3600);
const yaw = async () => (await page.evaluate(() => { const s = window.__demo.state(); return s.yaw === undefined ? window.__demo.dbg.camera.rotation.y : s.yaw; }));
const fmt = (v) => v.toFixed(3);
let ok = true;
const check = (name, cond, detail) => { console.log((cond ? 'ok  ' : 'FAIL') + ' ' + name + '  ' + detail); if (!cond) ok = false; };

await page.mouse.move(700, 500); await wait(150);
let y0 = await yaw();
await page.mouse.move(400, 480, { steps: 12 }); await wait(250);
let y1 = await yaw();
check('不按键移动 → 视角不动', Math.abs(y1 - y0) < 1e-4, fmt(y0) + ' → ' + fmt(y1));

await page.mouse.move(700, 500); await page.mouse.down(); await page.mouse.move(500, 500, { steps: 10 }); await wait(250);
let y2 = await yaw();
check('按住拖动 200px → 视角转动', Math.abs(y2 - y1) > 0.2, fmt(y1) + ' → ' + fmt(y2));
await page.mouse.up(); await wait(100);

// 在界面元素（左上角「导航」按钮）上松手，再移动
const nav = await page.evaluate(() => { const r = document.getElementById('floor-tag').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await page.mouse.move(700, 500); await page.mouse.down(); await page.mouse.move(nav.x, nav.y, { steps: 10 }); await page.mouse.up(); await wait(200);
let y3 = await yaw();
await page.mouse.move(800, 450, { steps: 14 }); await wait(250);
let y4 = await yaw();
check('在界面上松手后再移动 → 视角不动', Math.abs(y4 - y3) < 1e-4, fmt(y3) + ' → ' + fmt(y4));
console.log(ok ? 'mouse-check passed' : 'mouse-check FAILED');
await browser.close();
process.exit(ok ? 0 : 1);
