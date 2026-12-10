import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text()); });
await page.goto('file://' + resolve('dist/index.html') + '?debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await new Promise((r) => setTimeout(r, 1200));
for (const h of ['', 'thor', 'widow']) {
  const t = await page.evaluate((id) => window.__demo.card(id || undefined), h);
  await new Promise((r) => setTimeout(r, 500));
  const data = await page.evaluate(() => document.getElementById('card').toDataURL('image/png'));
  const fs = await import('node:fs');
  fs.writeFileSync('debug/card-' + (h || 'auto') + '.png', Buffer.from(data.split(',')[1], 'base64'));
  console.log('card', h || 'auto', t);
}
console.log(logs.join('\n'));
await browser.close();
