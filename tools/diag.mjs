import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => logs.push('[' + m.type() + '] ' + m.text()));
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(0, 4).join(' | ')));
page.on('requestfailed', (r) => logs.push('[reqfail] ' + r.url()));
await page.goto('file://' + resolve('dist/index.html') + '?debug=1', { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 12000));
const info = await page.evaluate(() => ({ start: document.getElementById('start').textContent, disabled: document.getElementById('start').disabled, status: document.getElementById('title-status').textContent, hasDemo: !!window.__demo }));
console.log(JSON.stringify(info));
console.log(logs.slice(0, 30).join('\n'));
await browser.close();
