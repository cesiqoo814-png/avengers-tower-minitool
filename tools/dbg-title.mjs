import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
const url = 'file://' + resolve('dist/index.html') + '?debug=1';
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
const logs = [];
page.on('console', (m) => logs.push('[' + m.type() + '] ' + m.text()));
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await new Promise((r) => setTimeout(r, 2500));
const info = await page.evaluate(() => {
  const d = window.__demo;
  const st = d && d.state ? d.state() : null;
  const c = document.getElementById('gl');
  return { st, w: c.width, h: c.height };
});
console.log(JSON.stringify(info));
// 隐藏 UI，只看 3D
await page.evaluate(() => { document.getElementById('title').style.display = 'none'; });
await new Promise((r) => setTimeout(r, 600));
await page.screenshot({ path: 'debug/dbg-3d.png' });
console.log(logs.filter((l) => l.indexOf('warn') < 0).join('\n'));
await browser.close();
