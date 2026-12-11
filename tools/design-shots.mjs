// 把界面设计 demo 的每个方案 × 每个画面渲染成图，再拼成每个方案一张总览板。
// 用法：node tools/design-shots.mjs [a,b,c] [title,hud,list,choice,result]   → design/shots/<方案>-<画面>.png
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const out = resolve('design/shots'); mkdirSync(out, { recursive: true });
const ds = (process.argv[2] || 'a,b,c').split(',');
const ss = (process.argv[3] || 'title,hud,list,choice,result').split(',');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('[console]', m.text()); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (const d of ds) for (const s of ss) {
  await page.goto('file://' + resolve('design/demo.html') + '?bare=1&d=' + d + '&s=' + s + '&name=' + encodeURIComponent(process.env.NAME || ''), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await wait(s === 'title' ? 4200 : s === 'result' ? 3200 : 1600);
  await page.screenshot({ path: out + '/' + d + '-' + s + '.png' });
  console.log(d, s);
}
await browser.close();
