// 置景走查：把镜头摆到每个新物件前面各截一张 → debug/props/<层>-<名字>.png
// 用法：node build.mjs && node tools/prop-shots.mjs lounge|lobby|workshop
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const VIEWS = {
  lounge: [['bag', 3.2, 3.3, 180, -8], ['gramophone', -9.9, -4.6, 90, -8], ['darts', 9.9, -3.5, -90, 2], ['dent', -7.0, -2.3, 0, -28],
    ['takeout', 4.9, -7.0, 0, -10], ['yoga', 6.6, 5.7, 180, -30], ['mug', -7.3, -6.9, 0, -6], ['shoes', -10.2, 2.9, 80, -4], ['pad', 0.6, 6.6, 180, -4], ['wide', 9.0, -6.0, 135, -6]],
  lobby: [['case', 0, 0, 0, 0]],
  workshop: [['x', 0, 0, 0, 0]]
};
const area = process.argv[2] || 'lounge';
const views = process.env.VIEWS ? JSON.parse(process.env.VIEWS) : VIEWS[area];
const out = resolve('debug/props'); mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 900, height: 620, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto('file://' + resolve('dist/index.html') + '?debug=1&q=' + (process.env.Q || '2'), { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await page.click('#start'); await wait(3600);
await page.evaluate((a) => window.__demo.area(a), area); await wait(2500);
if (process.env.HIDE_UI !== '0') await page.evaluate(() => { for (const id of ['hud', 'toast']) document.getElementById(id).style.visibility = 'hidden'; });
for (const [name, x, z, yaw, pitch] of views) {
  await page.evaluate((x, z, yaw, pitch) => window.__demo.pose(x, z, yaw, pitch), x, z, yaw, pitch);
  await wait(900);
  await page.screenshot({ path: out + '/' + area + '-' + name + '.png' });
  console.log(name);
}
await browser.close();
