import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
for (const st of ['holo', 'amber', 'card']) {
  await page.goto('file://' + resolve('dist/index.html') + '?debug=1&style=' + st, { waitUntil: 'load' });
  await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
  await new Promise((r) => setTimeout(r, 2200));
  await page.screenshot({ path: 'debug/title-' + st + '.png' });
  console.log('shot', st);
}
console.log(logs.join('\n'));
await browser.close();
