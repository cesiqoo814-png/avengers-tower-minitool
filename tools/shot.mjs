// 无头 Chrome 出图与冒烟测试：node tools/shot.mjs [title|areas|views|flow] [筛选]
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const scenario = process.argv[2] || 'title';
const filter = process.argv[3] || '';
const out = resolve(process.env.OUT || 'debug'); mkdirSync(out, { recursive: true });
// URL=<地址> 可以改测别的入口（单文件预览包、线上预览链接）
const url = (process.env.URL || 'file://' + resolve('dist/index.html')) + '?debug=1' + (process.env.Q ? '&q=' + process.env.Q : '') + (process.env.EXTRA || '');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
const logs = [];
page.on('console', (m) => logs.push('[' + m.type() + '] ' + m.text()));
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const snap = async (name) => { await page.screenshot({ path: out + '/' + name + '.png' }); console.log('shot', name); };
const state = () => page.evaluate(() => window.__demo.state());
const pose = (x, z, yaw, pitch) => page.evaluate((a, b, c, d) => window.__demo.pose(a, b, c, d), x, z, yaw, pitch || 0);
const area = (id) => page.evaluate((i) => window.__demo.area(i), id);
const clickText = async (t) => {
  const ok = await page.evaluate((txt) => {
    const b = Array.from(document.querySelectorAll('#sheet button, #act')).find((x) => !x.hidden && x.textContent.indexOf(txt) >= 0);
    if (!b) return false; const r = b.getBoundingClientRect();
    window.__btn = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; return true;
  }, t);
  if (!ok) { console.log('button not found:', t); return false; }
  const p = await page.evaluate(() => window.__btn);
  await page.mouse.click(p.x, p.y);
  return true;
};
const waitFor = async (fn, ms) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await page.evaluate(fn)) return true; await wait(300); }
  return false;
};

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await wait(2500);
await snap('01-title');

if (scenario === 'areas') {
  await page.click('#start'); await wait(2600);
  await snap('02-lobby');
  await area('workshop'); await wait(1800); await snap('03-workshop');
  await area('lounge'); await wait(1800); await snap('04-lounge');
}

if (scenario === 'views') {
  const VIEWS = {
    lobby: [['lobby-north', 0, 6.6, 0, 0], ['lobby-desk', 0, 3.2, 0, -8], ['lobby-east', -6, -1, -90, -4], ['lobby-west', 6, 2, 90, -2], ['lobby-logo', 0, -5.5, 0, 12]],
    workshop: [['ws-hall', 0, 6.5, 0, 0], ['ws-platform', 0, 3.4, 0, -6], ['ws-left', 7, 2, 60, -2], ['ws-right', -7, 2, -60, -2], ['ws-bench', 0, 0, 180, -8]],
    lounge: [['lg-main', 0, 6.5, 0, 0], ['lg-bar', 0, -2.5, 0, -4], ['lg-hammer', -3, 3, -90, -8], ['lg-window', 3, 4, 150, -4], ['lg-sofa', 0, 2, 60, -8]]
  };
  await page.click('#start'); await wait(2400);
  for (const id of Object.keys(VIEWS)) {
    if (filter && filter.indexOf(id) < 0) continue;
    await area(id); await wait(1200);
    for (const [name, x, z, yaw, pitch] of VIEWS[id]) {
      await pose(x, z, yaw, pitch); await wait(700); await snap(name);
    }
  }
}

if (scenario === 'flow') {
  // 新交互：每个交互点都是「先选 A/B/C → 再执行」，所以脚本要点 .choice 卡片
  const pickChoice = async (idx) => {
    const ok = await page.evaluate((i) => {
      const list = Array.from(document.querySelectorAll('#sheet .choice'));
      if (!list.length) return false;
      const b = list[Math.min(i, list.length - 1)];
      const r = b.getBoundingClientRect();
      window.__btn = { x: r.left + r.width / 2, y: r.top + r.height / 2, n: list.length };
      return true;
    }, idx || 0);
    if (!ok) { console.log('no choice card found'); return false; }
    const p = await page.evaluate(() => window.__btn);
    console.log('choice cards:', p.n, 'pick', idx || 0);
    await page.mouse.click(p.x, p.y);
    return true;
  };
  const todo = (i) => page.evaluate((k) => document.querySelectorAll('#todo-list .mlist__item')[k].click(), i);
  await page.click('#start'); await wait(2600);
  await snap('02-lobby');
  // 一键前往：点第一条待办 → 自动走到前台 → 选打卡方式
  await todo(0);
  await waitFor(() => !document.getElementById('sheet').hidden, 40000);
  await wait(400); await snap('03-clockin-choice');
  await pickChoice(0);
  const okClock = await waitFor(() => window.__demo.state().tasks.clockin, 12000);
  console.log('clockin:', okClock, JSON.stringify(await state()));
  // 选完后弹层会先收起、播 0.9 秒划卡动画，再弹结果；等到「好的」出现再点
  await waitFor(() => !document.getElementById('sheet').hidden && !!Array.from(document.querySelectorAll('#sheet button')).find((x) => x.textContent.indexOf('好的') >= 0), 8000);
  await snap('03-after-clockin');
  await clickText('好的'); await wait(400);   // 关掉结果弹窗，否则下一步的待办点击会被忽略
  // 第二条：简报
  await todo(1);
  await waitFor(() => !document.getElementById('sheet').hidden, 40000);
  await wait(400); await snap('04-brief');
  await pickChoice(1); await wait(1200);
  console.log('after brief:', JSON.stringify(await state()));
  await clickText('好的'); await wait(400);
  // 导航面板
  await page.evaluate(() => document.getElementById('nav-btn').click()); await wait(700); await snap('05-map');
  await page.evaluate(() => document.getElementById('map-close').click()); await wait(300);
  // 第三条：战甲诊断（跨楼层自动导航）
  await todo(2);
  const okArmor = await waitFor(() => !document.getElementById('sheet').hidden, 60000);
  await wait(500);
  console.log('armor dialog reached:', okArmor, JSON.stringify(await state()));
  await snap('06-armor');
  await pickChoice(0);
  const okArmorDone = await waitFor(() => window.__demo.state().tasks.armor, 12000);
  console.log('after armor:', okArmorDone, JSON.stringify(await state()));
  await clickText('好的'); await wait(400);
  // 第四条：举锤（先选举法，再按住蓄力）
  await todo(3);
  await waitFor(() => !document.getElementById('sheet').hidden, 60000);
  await wait(400); await snap('07-hammer');
  await pickChoice(0); await wait(900);
  const hold = await page.evaluate(() => { const b = document.querySelector('#sheet .hold'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  console.log('hold button:', JSON.stringify(hold));
  if (hold) { await page.mouse.move(hold.x, hold.y); await page.mouse.down(); await wait(3200); await page.mouse.up(); await wait(700); await snap('08-hammer-result'); }
  console.log('after hammer:', JSON.stringify(await state()));
  await clickText('继续'); await wait(500);
  await page.evaluate(() => document.getElementById('leave').click());
  await wait(2600); await snap('09-result');
  console.log('final:', JSON.stringify(await state()));
}

// 第二天：结果页 → 再上一天班 → 重新打卡并做一个选择（曾经在这里因为状态没重置干净而抛异常）
if (scenario === 'replay') {
  const pick = async (i) => { await page.evaluate((k) => document.querySelectorAll('#sheet .choice')[k].click(), i); };
  const daysOnTitle = () => page.$eval('#title-status', (el) => {
    const match = /已出勤 (\d+) 天/.exec(el.textContent);
    return match ? Number(match[1]) : 0;
  });
  const startingDays = await daysOnTitle();
  for (let day = 1; day <= 2; day++) {
    await page.click('#start'); await wait(2800);
    await page.evaluate(() => document.getElementById('todo-next').click());
    const ok = await waitFor(() => !document.getElementById('sheet').hidden && document.querySelectorAll('#sheet .choice').length > 0, 40000);
    await pick(day - 1);
    const done = await waitFor(() => window.__demo.state().tasks.clockin, 12000);
    console.log('day', day, 'sheet:', ok, 'clockin:', done, JSON.stringify((await state()).stats));
    await waitFor(() => !document.getElementById('sheet').hidden && !!Array.from(document.querySelectorAll('#sheet button')).find((x) => x.textContent.indexOf('好的') >= 0), 8000);
    await snap('replay-day' + day + '-dialog');
    await clickText('好的'); await wait(300);
    await page.evaluate(() => document.getElementById('todo-toggle').click()); await wait(200);
    await snap('replay-day' + day + '-todo');
    await page.evaluate(() => document.getElementById('leave').click()); await wait(1500);
    await snap('replay-day' + day + '-result');
    if (day === 1) {
      await page.click('#again');
      await page.waitForSelector('#title', { visible: true });
      assert.equal(await daysOnTitle(), startingDays + 1, '再次上班前，首页显示刚完成的出勤');
      await snap('replay-title');
    }
  }
  console.log('replay final:', JSON.stringify(await state()));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !document.getElementById('start').disabled);
  assert.equal(await daysOnTitle(), startingDays + 2, '重新打开后，两次出勤都已保存');
  console.log('replay attendance passed');
}

const stats = await page.evaluate(() => { const s = document.getElementById('stats'); return s.hidden ? null : s.textContent; });
console.log('stats:', stats);
console.log('logs:\n' + logs.slice(0, 40).join('\n'));
await browser.close();
