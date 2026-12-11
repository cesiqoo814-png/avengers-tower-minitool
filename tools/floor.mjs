// 地面明暗定量调试：node tools/floor.mjs [dpr]
import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
const dpr = parseFloat(process.argv[2] || '1');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('[pageerror] ' + e.message));
await page.goto('file://' + resolve('dist/index.html') + '?debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await page.click('#start');
await new Promise((r) => setTimeout(r, 3000));
const info = await page.evaluate(() => {
  const d = window.__demo.dbg, r = d.renderer, c = r.domElement;
  const p = window.__demo.probe();
  return { buf: [c.width, c.height], css: [c.clientWidth, c.clientHeight], uRes: d.shared.uRes.value.toArray(), pr: r.getPixelRatio(), calls: p.info.calls, tris: p.info.triangles, dpr: window.devicePixelRatio, tier: document.getElementById('stats').textContent };
});
console.log(JSON.stringify(info));
await page.screenshot({ path: resolve('debug/floor-dpr' + dpr + '.png') });
await browser.close();
