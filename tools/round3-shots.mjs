// 第三轮走查截图：新的管家字幕框、彩蛋字幕、系统小提示、彩蛋清单、带头像的工牌、弹层开着时字幕的位置 → debug/r3/*.png
// 用法：node build.mjs && node tools/round3-shots.mjs [mobile|desktop]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const mode = process.argv[2] || 'mobile';
const out = resolve('debug/r3'); mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files', '--mute-audio']
});
const page = await browser.newPage();
if (mode === 'desktop') await page.setViewport({ width: 1100, height: 760, deviceScaleFactor: 1 });
else await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const snap = async (n) => { await page.screenshot({ path: out + '/' + mode + '-' + n + '.png' }); console.log(n); };
const waitFor = async (fn, ms, arg) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn, arg)) return true; await wait(200); } return false; };
const clickMarker = (label) => page.evaluate((l) => { const b = Array.from(document.querySelectorAll('#markers .mk')).find((x) => x.getAttribute('aria-label') === l); if (b) b.click(); return !!b; }, label);
await page.goto('file://' + resolve('dist/index.html') + '?debug=1&q=' + (process.env.Q || '2'), { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await page.click('#start'); await wait(4200);
// 1) 点任务带路：系统小提示 + 欢迎字幕
await page.evaluate(() => document.getElementById('todo-next').click()); await wait(700);
await snap('1-note');
await waitFor(() => !document.getElementById('sheet').hidden && document.querySelectorAll('#sheet .choice').length > 0, 40000);
await page.evaluate(() => document.querySelectorAll('#sheet .choice')[1].click());
await waitFor(() => !document.getElementById('sheet').hidden && !!Array.from(document.querySelectorAll('#sheet button')).find((x) => x.textContent.indexOf('好的') >= 0), 8000);
await wait(700); await snap('2-sheet-and-caption');
await page.evaluate(() => Array.from(document.querySelectorAll('#sheet button')).find((x) => x.textContent.indexOf('好的') >= 0).click()); await wait(400);
// 2) 大堂彩蛋：全息大厦模型
await clickMarker('全息大厦模型');
await waitFor(() => window.__demo.state().eggs.indexOf('model') >= 0, 30000); await wait(900);
await snap('3-egg-lobby');
// 3) 休息区彩蛋：留声机
await page.evaluate(() => window.__demo.area('lounge')); await wait(1800);
await clickMarker('老式留声机');
await waitFor(() => window.__demo.state().eggs.indexOf('gramophone') >= 0, 40000); await wait(900);
await snap('4-egg-lounge');
// 4) 工坊：战甲舱
await page.evaluate(() => window.__demo.area('workshop')); await wait(1800);
await page.evaluate(() => { document.getElementById('toast').hidden = true; window.__demo.pose(2.3, -6.2, 0, 2); }); await wait(900);
await snap('5-pods');
// 5) 导航面板里的彩蛋清单
await page.evaluate(() => document.getElementById('nav-btn').click()); await wait(600);
await page.evaluate(() => { const m = document.getElementById('map'); const t = document.getElementById('egg-list'); m.scrollTop = t.offsetTop - 90; }); await wait(400);
await snap('6-egg-list');
await page.evaluate(() => document.getElementById('map-close').click()); await wait(300);
// 6) 工牌
for (const id of ['iron', 'widow', 'strange']) { await page.evaluate((i) => window.__demo.card(i), id); await wait(700); await snap('7-card-' + id); }
await browser.close();
