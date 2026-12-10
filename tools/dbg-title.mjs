// 首屏出图：node tools/dbg-title.mjs [az 列表，逗号分隔]   例：node tools/dbg-title.mjs 0.62,1.5,-0.6,2.6
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const out = resolve(process.env.OUT || 'debug'); mkdirSync(out, { recursive: true });
const azs = (process.argv[2] || '0.62').split(',').map(Number);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[' + m.type() + ']', m.text()); });
await page.goto('file://' + resolve('dist/index.html') + '?debug=1&q=' + (process.env.Q || '3'), { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
for (const az of azs) {
  await page.evaluate((a) => window.__demo.orbit(a), az);
  await new Promise((r) => setTimeout(r, 900));
  if (process.env.HIDE_UI) await page.evaluate(() => { document.getElementById('title').style.visibility = 'hidden'; });
  await page.screenshot({ path: out + '/title-' + String(az).replace('.', '_') + '.png' });
  console.log('shot title az', az);
}
await browser.close();
