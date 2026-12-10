// 声音冒烟：确认第一次点按后音频上下文在跑、音乐按场合切换、每个音效都能排进去不报错、
// 开关能真的停掉 / 恢复；另外从导航面板的彩蛋清单点一行，确认能带路并触发。
// 用法：node build.mjs && node tools/sound-check.mjs      （URL=<线上地址> 可以测线上）
import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files', '--mute-audio']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
let errors = 0;
page.on('pageerror', (e) => { errors++; console.log('[pageerror]', e.message); });
page.on('console', (m) => { if (m.type() === 'error') { errors++; console.log('[console]', m.text()); } });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const st = () => page.evaluate(() => window.__demo.dbg.audio.state());
let bad = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (extra ? '  ' + extra : '')); if (!ok) bad++; };

await page.goto((process.env.URL || 'file://' + resolve('dist/index.html')) + '?debug=1&q=0', { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
let s = await st();
check('点按之前不出声（上下文还没建）', s.ctx === 'none' && s.want === 'title', JSON.stringify(s));
check('声音开关可见', await page.evaluate(() => !document.querySelector('.snd--title').hidden));
// 第一次点按：点一下标题区域
await page.tap('.brand__name'); await wait(600);
s = await st();
check('第一次点按后开始放首屏音乐', s.ctx === 'running' && s.music === 'title', JSON.stringify(s));
await page.tap('#start'); await wait(5200);
s = await st();
check('进大堂后切到游玩编排 + 大堂环境声', s.music === 'play' && s.amb === 'lobby', JSON.stringify(s));
// 每个音效排一遍
const names = await page.evaluate(() => window.__demo.dbg.audio.names);
const failed = await page.evaluate((ns) => { const a = window.__demo.dbg.audio, out = []; for (const n of ns) { try { a.sfxAt(n, a.now() + 0.05, 'lobby'); } catch (e) { out.push(n + ': ' + e.message); } } return out; }, names);
check(names.length + ' 个音效都能合成', failed.length === 0, failed.join(' | '));
await wait(400);
// 关 / 开
await page.evaluate(() => document.querySelector('.hud__r .snd').click()); await wait(500);
s = await st();
check('关掉：音乐和环境声真的停了', !s.enabled && s.music === 'off' && s.amb === 'off', JSON.stringify(s));
check('关掉的状态记住了', await page.evaluate(() => localStorage.getItem('avengers-sound') === '0'));
await page.evaluate(() => document.querySelector('.hud__r .snd').click()); await wait(700);
s = await st();
check('再打开：回到当前场合的音乐和环境声', s.enabled && s.music === 'play' && s.amb === 'lobby', JSON.stringify(s));
// 彩蛋清单带路：本层一个、跨层一个
for (const [id, name] of [['model', '全息大厦模型'], ['arrows', '箭头试制盘']]) {
  await page.evaluate(() => document.getElementById('nav-btn').click()); await wait(500);
  const clicked = await page.evaluate((n) => { const b = Array.from(document.querySelectorAll('#egg-list .egg')).find((x) => x.querySelector('.egg__name').textContent === n); if (!b) return false; b.click(); return true; }, name);
  let ok = false; const t0 = Date.now();
  while (clicked && Date.now() - t0 < 60000) { if (await page.evaluate((i) => window.__demo.state().eggs.indexOf(i) >= 0, id)) { ok = true; break; } await wait(300); }
  const cap = await page.evaluate(() => { const t = document.getElementById('toast'); return t.hidden ? '' : t.className + ' | ' + document.getElementById('toast-tag').textContent + ' | ' + document.getElementById('toast-text').textContent.slice(0, 24); });
  check('彩蛋清单带路：' + name, ok, Math.round((Date.now() - t0) / 100) / 10 + 's  ' + cap);
  await wait(600);
}
s = await st();
check('跨层后环境声换成工坊', s.amb === 'workshop', JSON.stringify(s));
// 下班：结算音乐
await page.evaluate(() => document.getElementById('leave').click()); await wait(1500);
s = await st();
check('下班后切到结算编排', s.music === 'result' && s.amb === 'off', JSON.stringify(s));
check('工牌上画了头像', await page.evaluate(() => { const c = document.getElementById('card'), g = c.getContext('2d'); const d = g.getImageData(64 + 170, 224 + 190, 1, 1).data; return d[0] + d[1] + d[2] > 120; }));
check('工牌还能导出（画布没被污染）', await page.evaluate(() => { try { return document.getElementById('card').toDataURL('image/png').length > 10000; } catch (e) { return false; } }));
check('没有脚本报错', errors === 0);
console.log(bad ? 'sound-check FAILED: ' + bad : 'sound-check passed');
await browser.close();
process.exit(bad ? 1 : 0);
