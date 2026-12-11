// 彩蛋冒烟：每层逐个点新物件的光标，确认能自动走到并触发（彩蛋记入状态）。
// 用法：node build.mjs && node tools/egg-check.mjs
import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
const PLAN = {
  lobby: [['银色手提箱', 'case'], ['电梯口的告示', 'notice'], ['今日值班牌', 'roster'], ['全息大厦模型', 'model']],
  workshop: [['灭火器', 'ext'], ['两团全息球', 'orbs'], ['箭头试制盘', 'arrows']],
  lounge: [['漏沙的沙袋', 'bag'], ['老式留声机', 'gramophone'], ['飞镖盘和弓', 'darts'], ['地板上的坑', 'dent'], ['外卖纸袋', 'takeout'], ['冥想角', 'yoga'], ['大号饮料杯', 'mug'], ['一双旧舞鞋', 'shoes'], ['窗外的停机坪', 'pad']]
};
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto((process.env.URL || 'file://' + resolve('dist/index.html')) + '?debug=1&q=0', { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await page.click('#start'); await wait(3600);
let bad = 0;
for (const area of Object.keys(PLAN)) {
  await page.evaluate((a) => window.__demo.area(a), area); await wait(1500);
  for (const [label, id] of PLAN[area]) {
    const clicked = await page.evaluate((l) => { const b = Array.from(document.querySelectorAll('#markers .mk')).find((x) => x.getAttribute('aria-label') === l); if (!b) return false; b.click(); return true; }, label);
    let ok = false; const t0 = Date.now();
    while (clicked && Date.now() - t0 < 45000) {
      if (await page.evaluate((i) => window.__demo.state().eggs.indexOf(i) >= 0, id)) { ok = true; break; }
      await wait(300);
    }
    const say = await page.evaluate(() => { const t = document.getElementById('toast'), s = document.getElementById('sheet'); return !s.hidden ? '[弹层] ' + s.textContent.slice(0, 40) : (t.hidden ? '' : document.getElementById('toast-text').textContent.slice(0, 40)); });
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + area + ' / ' + label + (clicked ? '' : '（找不到光标）') + '  ' + Math.round((Date.now() - t0) / 100) / 10 + 's  ' + say);
    if (!ok) bad++;
    await page.evaluate(() => { const b = Array.from(document.querySelectorAll('#sheet button')).find((x) => x.textContent.indexOf('知道了') >= 0); if (b) b.click(); });
    await wait(300);
  }
}
console.log(bad ? 'egg-check FAILED: ' + bad : 'egg-check passed');
await browser.close();
process.exit(bad ? 1 : 0);
