// 本地替身只记录调用，不发送消息、不发布笔记。运行前先 node build.mjs。
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio']
});
const url = pathToFileURL(resolve('dist/index.html')).href + '?debug=1&q=0';
try {
  for (const scenario of ['native', 'fallback', 'old', 'unknown', 'browser']) {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.evaluateOnNewDocument((scenario) => {
      if (scenario !== 'native') {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return type.includes('webgl') ? null : original.call(this, type, ...args);
        };
      }
      if (scenario === 'browser') return;
      const options = { miniToolEnv: { buildVersion: scenario === 'old' ? 9529000 : scenario === 'unknown' ? 'invalid' : '9530000' } };
      window.calls = [];
      window.xhs = {
        launchOptions: scenario === 'native' ? options : null,
        miniTool: {
          getLaunchOptions: async () => options,
          share: (params) => {
            window.calls.push(['share', params]);
            return new Promise((resolve, reject) => { window.finishShare = resolve; window.failShare = reject; });
          },
          writeTempFile: async ({ data }) => {
            if (!data.startsWith('data:image/png;base64,')) throw Error('expected PNG');
            return { filePath: 'test-badge.png' };
          },
          postNote: async (params) => window.calls.push(['post', params]),
          saveImageToPhotosAlbum: async (params) => window.calls.push(['save', params])
        }
      };
    }, scenario);
    await page.goto(url);
    if (scenario === 'native') {
      await page.waitForFunction(() => window.__demo && !document.querySelector('#start').disabled);
      await page.evaluate(() => window.__demo.card('thor'));
    } else {
      await page.click('#fallback-card');
    }
    await page.waitForSelector('#result', { visible: true });
    const supported = scenario === 'native' || scenario === 'fallback';
    if (supported) {
      await page.waitForSelector('#invite:not(:disabled)');
      await page.click('#invite');
      assert.equal(await page.$eval('#invite', b => b.disabled), true);
      await page.evaluate(() => { document.querySelector('#invite').click(); window.finishShare(); });
      await page.waitForSelector('#invite:not(:disabled)');
      assert.deepEqual(await page.evaluate(() => window.calls), [['share', { type: 'card' }]]);
      assert.equal(await page.$eval('#result-status', el => el.textContent), '');
      await page.click('#invite');
      await page.evaluate(() => window.failShare({ errCode: 15503 }));
      await page.waitForFunction(() => document.querySelector('#result-status').textContent.includes('次数'));
    } else {
      await page.waitForSelector('#platform-hint', { visible: true });
      assert.equal(await page.$eval('#invite', b => b.disabled), true);
    }
    if (scenario !== 'browser') {
      await page.click('#post');
      await page.waitForSelector('#save:not(:disabled)');
      await page.$eval('#save', button => button.click());
      assert.equal(await page.evaluate(() => window.calls.filter(([name]) => name === 'save').length), 0);
      await page.click('#save');
      await page.waitForFunction(() => document.querySelector('#result-status').textContent.includes('已保存'));
      const caption = await page.$eval('#share-text', el => el.textContent);
      assert.ok(!caption.includes('搜索'));
      const calls = await page.evaluate(() => window.calls);
      const note = calls.find(([name]) => name === 'post')[1];
      assert.equal(note.content, caption);
      assert.equal(note.pageType, 'photo_publish');
      assert.deepEqual(note.mediaInfo.image_resources, [{ url: 'test-badge.png' }]);
      assert.equal(calls.filter(([name]) => name === 'save').length, 1);
      assert.equal(calls.at(-1)[1].filePath, await page.$eval('#card', card => card.toDataURL('image/png')));
      if (scenario === 'native') {
        await page.evaluate(() => window.__demo.card('thor'));
        await page.waitForSelector('#invite:not(:disabled)');
        mkdirSync('debug', { recursive: true });
        await page.screenshot({ path: 'debug/result-share.png' });
      }
    } else {
      assert.equal(await page.$eval('#post', el => el.disabled), true);
      assert.equal(await page.$eval('#save', el => el.disabled), false);
    }
    await page.close();
    console.log(scenario + ' passed');
  }
} finally { await browser.close(); }
