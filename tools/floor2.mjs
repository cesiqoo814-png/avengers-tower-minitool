// 读回帧缓冲像素，判断是着色问题还是合成/截图问题：node tools/floor2.mjs [dpr]
import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
const dpr = parseFloat(process.argv[2] || '1');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error] ' + m.text()); });
await page.goto('file://' + resolve('dist/index.html') + '?debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await page.click('#start');
await new Promise((r) => setTimeout(r, 3000));
const res = await page.evaluate(() => {
  const d = window.__demo.dbg, r = d.renderer, gl = r.getContext();
  const scene = d.scene, cam = d.camera;
  r.render(scene, cam);
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
  const px = new Uint8Array(4);
  const read = (fx, fy) => { gl.readPixels(Math.round(fx * W), Math.round((1 - fy) * H), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return [px[0], px[1], px[2]]; };
  const out = { W: W, H: H, pts: {} };
  // 屏幕比例坐标（从左下起算的 readPixels y 已翻转）
  out.pts.floorBottom = read(0.5, 0.9);
  out.pts.floorLeft = read(0.15, 0.85);
  out.pts.floorMid = read(0.75, 0.75);
  out.pts.wall = read(0.7, 0.35);
  out.pts.ceiling = read(0.5, 0.08);
  out.err = gl.getError();
  out.prog = r.info.programs ? r.info.programs.length : -1;
  out.lost = gl.isContextLost();
  return out;
});
console.log(JSON.stringify(res));
await browser.close();
