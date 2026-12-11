// 彩蛋视角走查：每层逐个点彩蛋光标，等走到并触发后截一张，确认「到了之后镜头正对着物件」→ debug/eggviews/<层>-<id>.png + 拼图
// 用法：node build.mjs && node tools/egg-views.mjs
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const out = resolve('debug/eggviews'); mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files', '--mute-audio']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto('file://' + resolve('dist/index.html') + '?debug=1&q=' + (process.env.Q || '1'), { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await page.click('#start'); await wait(3800);
const only = process.argv[2];
for (const area of ['lobby', 'workshop', 'lounge']) {
  if (only && only !== area) continue;
  await page.evaluate((a) => window.__demo.area(a), area); await wait(1500);
  const eggs = await page.evaluate(() => window.__demo.dbg.areas[window.__demo.state().area].rt.scene.eggs.map((e) => ({ id: e.id, label: e.label })));
  for (const e of eggs) {
    const n0 = await page.evaluate(() => document.getElementById('toast-text').textContent + '|' + !document.getElementById('sheet').hidden + '|' + document.getElementById('note-text').textContent);
    const clicked = await page.evaluate((l, id) => { const bs = Array.from(document.querySelectorAll('#markers .mk')).filter((x) => x.getAttribute('aria-label') === l); const b = bs[id === 'colleagueB' ? bs.length - 1 : 0]; if (!b) return false; b.click(); return true; }, e.label, e.id);
    const t0 = Date.now();
    while (clicked && Date.now() - t0 < 40000) { if (await page.evaluate(() => !window.__demo.state().plan)) break; await wait(200); }
    await wait(1500);
    await page.screenshot({ path: out + '/' + area + '-' + e.id + '.png' });
    console.log(area, e.id, e.label, clicked ? 'ok' : 'no-marker', Math.round((Date.now() - t0) / 100) / 10 + 's');
    await page.evaluate(() => { const b = Array.from(document.querySelectorAll('#sheet button')).find((x) => /知道了|好的/.test(x.textContent)); if (b) b.click(); });
    await wait(300);
  }
}
await browser.close();
