import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const logs = [];
page.on('console', (m) => logs.push('[' + m.type() + '] ' + m.text()));
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
await page.goto('file://' + resolve('dist/index.html') + '?debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await page.click('#start');
await new Promise((r) => setTimeout(r, 3000));
const ids = (process.argv[2] || 'lobby').split(',');
for (const id of ids) {
  await page.evaluate((i) => window.__demo.area(i), id);
  await new Promise((r) => setTimeout(r, 1500));
  const p = await page.evaluate(() => window.__demo.probe());
  console.log('== ' + id + ' bakedOk=' + p.bakedOk + ' calls=' + p.info.calls + ' tris=' + p.info.triangles);
  for (const m of p.meshes) console.log(JSON.stringify(m));
}
console.log(logs.slice(0, 20).join('\n'));
await browser.close();
