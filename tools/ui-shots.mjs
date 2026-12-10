// 新界面走查：首屏、进入后、清单、选项、结果、举锤、导航、工牌页各截一张 → debug/ui/*.png
// 用法：node build.mjs && node tools/ui-shots.mjs [mobile|desktop]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const mode = process.argv[2] || 'mobile';
const out = resolve('debug/ui'); mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
if (mode === 'desktop') await page.setViewport({ width: 1100, height: 760, deviceScaleFactor: 1 });
else await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('[console]', m.text()); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const snap = async (n) => { await page.screenshot({ path: out + '/' + mode + '-' + n + '.png' }); console.log(n); };
const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn)) return true; await wait(250); } return false; };
await page.goto('file://' + resolve('dist/index.html') + '?debug=1&q=' + (process.env.Q || '2'), { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await page.evaluate(() => window.__demo.orbit(0.62)); await wait(2600);
await snap('1-title');
await page.click('#start'); await wait(4200);
await snap('2-hud');
await page.evaluate(() => document.getElementById('todo-toggle').click()); await wait(500);
await snap('3-list');
await page.evaluate(() => document.getElementById('todo-toggle').click()); await wait(200);
await page.evaluate(() => document.getElementById('todo-next').click());
await waitFor(() => !document.getElementById('sheet').hidden && document.querySelectorAll('#sheet .choice').length > 0, 40000);
await wait(900); await snap('4-choice');
await page.evaluate(() => document.querySelectorAll('#sheet .choice')[0].click());
await waitFor(() => !document.getElementById('sheet').hidden && !!Array.from(document.querySelectorAll('#sheet button')).find((x) => x.textContent.indexOf('好的') >= 0), 8000);
await wait(1200); await snap('5-result');
await page.evaluate(() => Array.from(document.querySelectorAll('#sheet button')).find((x) => x.textContent.indexOf('好的') >= 0).click()); await wait(700);
await snap('6-say');
await page.evaluate(() => document.getElementById('nav-btn').click()); await wait(700); await snap('7-map');
await page.evaluate(() => document.getElementById('map-close').click()); await wait(300);
await page.evaluate(() => window.__demo.card()); await wait(900); await snap('8-card');
await browser.close();
