// 手机尺寸下从真实触摸事件走开屏、下班与重玩。只在本机替换容器存储。
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio']
});
const url = pathToFileURL(resolve('dist/index.html')).href + '?debug=1&q=0';
try {
  for (const [scenario, width, height] of [['slow', 390, 844], ['denied', 360, 740], ['late-sound', 375, 667]]) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({ width, height, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.evaluateOnNewDocument((scenario) => {
      window.db = JSON.parse(sessionStorage.getItem('test-db') || '{"profile":"{\\"days\\":4}"}');
      localStorage.setItem('avengers-sound', '0');
      window.xhs = { launchOptions: { miniToolEnv: { buildVersion: 9530000 } }, miniTool: {
        async getStorage({ key }) {
          if (scenario === 'denied') throw Error('denied');
          if (!sessionStorage.getItem('reopen') && ((key === 'profile' && scenario === 'slow') || (key === 'sound' && scenario === 'late-sound'))) {
            const previous = db[key] || '';
            await new Promise(r => { window.releaseRead = r; });
            return { data: previous };
          }
          return { data: db[key] || '' };
        },
        async setStorage({ key, data }) {
          db[key] = data;
          sessionStorage.setItem('test-db', JSON.stringify(db));
        }
      }};
    }, scenario);
    await page.goto(url);
    await page.waitForSelector('#start:not(:disabled)');
    assert.match(await page.$eval('#start', e => e.innerText), /打卡上班/);
    if (scenario === 'slow') {
      await page.waitForFunction(() => db.sound === '0');
      await new Promise(r => setTimeout(r, 8500));
      assert.match(await page.$eval('#start', e => e.innerText), /打卡上班/);
    }
    if (scenario === 'late-sound') {
      await page.tap('.snd--title');
      await page.waitForFunction(() => db.sound === '1');
      await page.evaluate(() => releaseRead());
      await page.waitForFunction(() => window.__demo.dbg.audio.isEnabled());
    }
    await page.tap('#start');
    await page.waitForSelector('#hud:not([hidden])');
    if (scenario !== 'late-sound') {
      assert.equal(await page.evaluate(() => window.__demo.dbg.audio.state().ctx), 'none');
    }
    await page.tap('#todo-toggle');
    await page.waitForSelector('#leave', {visible:true});
    await page.tap('#leave');
    await page.waitForSelector('#result:not([hidden])');
    if (scenario === 'slow') {
      await page.evaluate(() => releaseRead());
      await page.waitForFunction(() => JSON.parse(db.profile).days === 5);
      await page.tap('#again');
      await page.waitForFunction(() => !document.querySelector('#title').hidden && document.querySelector('#title-status').textContent.includes('已出勤 5 天'));
      await page.tap('.snd--title');
      await page.waitForFunction(() => db.sound === '1');
      await page.tap('.snd--title');
      await page.waitForFunction(() => db.sound === '0');
      await page.evaluate(() => sessionStorage.setItem('reopen','1'));
      await page.reload();
      await page.waitForSelector('#start:not(:disabled)');
      await page.tap('#start');
      await page.waitForSelector('#hud:not([hidden])');
      assert.equal(await page.evaluate(() => window.__demo.dbg.audio.state().ctx), 'none');
    }
    if (scenario === 'denied') assert.equal(await page.evaluate(() => JSON.parse(db.profile).days), 4);
    assert.deepEqual(errors, []);
    console.log(scenario, width, height, 'passed');
    await context.close();
  }
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', req => req.url().endsWith('/app.js') ? req.abort() : req.continue());
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#start-label').textContent === '资源未加载');
  console.log('missing main script passed');
} finally { await browser.close(); }
