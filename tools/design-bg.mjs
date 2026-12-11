// 给界面设计 demo 抓「没有任何界面」的场景底图：首屏大厦、大堂入口视角、前台打卡站位。
// 用法：node build.mjs && node tools/design-bg.mjs   → design/bg/*.png + markers.json
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const out = resolve('design/bg'); mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const hide = () => page.evaluate(() => { for (const id of ['title', 'hud', 'markers', 'toast', 'sheet', 'map']) { const n = document.getElementById(id); if (n) n.style.visibility = 'hidden'; } });
const show = () => page.evaluate(() => { for (const id of ['title', 'hud', 'markers', 'toast', 'sheet', 'map']) { const n = document.getElementById(id); if (n) n.style.visibility = ''; } });
await page.goto('file://' + resolve('dist/index.html') + '?debug=1&q=3', { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await page.evaluate(() => window.__demo.orbit(0.62)); await wait(1200);
await hide(); await page.screenshot({ path: out + '/title.png' }); await show();
console.log('title');
await page.click('#start'); await wait(4200);
// 大堂入口视角 + 各光标的屏幕坐标
const marks = await page.evaluate(() => Array.from(document.querySelectorAll('#markers .mk')).filter((b) => !b.classList.contains('is-off')).map((b) => {
  const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(b.style.transform) || [0, 0, 0];
  return { label: b.getAttribute('aria-label'), kind: b.className.replace(/\s*is-\w+/g, '').replace('mk mk--', ''), far: b.classList.contains('is-far'), x: +m[1], y: +m[2] };
}));
writeFileSync(out + '/markers.json', JSON.stringify(marks, null, 1));
await hide(); await wait(300); await page.screenshot({ path: out + '/lobby.png' }); await show();
console.log('lobby', marks.length, 'markers');
// 走到前台打卡站位，弹出选择时的镜头
await page.evaluate(() => document.getElementById('todo-next').click());
const t0 = Date.now();
while (Date.now() - t0 < 40000) { if (await page.evaluate(() => !document.getElementById('sheet').hidden)) break; await wait(300); }
await wait(900);
await hide(); await wait(300); await page.screenshot({ path: out + '/desk.png' });
console.log('desk');
await browser.close();
