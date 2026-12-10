// 验证「世界地面盖住室内地板」假设：node tools/floor4.mjs [dpr]
import puppeteer from 'puppeteer-core';
import { resolve } from 'node:path';
const dpr = parseFloat(process.argv[2] || '1.5');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'),
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => console.log('[pageerror] ' + e.message));
await page.goto('file://' + resolve('dist/index.html') + '?debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await page.click('#start');
await new Promise((r) => setTimeout(r, 2500));
for (const id of ['lobby', 'lounge']) {
  await page.evaluate((i) => window.__demo.area(i), id);
  await new Promise((r) => setTimeout(r, 1200));
  const res = await page.evaluate(() => {
    const d = window.__demo.dbg, r = d.renderer, gl = r.getContext();
    const scene = d.scene, cam = d.camera;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(4);
    const read = (fx, fy) => { gl.readPixels(Math.round(fx * W), Math.round((1 - fy) * H), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[0] + ',' + px[1] + ',' + px[2]; };
    const shot = () => { r.render(scene, cam); return read(0.5, 0.9) + ' | ' + read(0.15, 0.85) + ' | ' + read(0.75, 0.75) + ' | ' + read(0.3, 0.6); };
    let ground = null, city = null;
    scene.traverse((o) => { if (o.material && o.material.uniforms && o.material.uniforms.uHazeK && o.geometry.type === 'PlaneGeometry') ground = o; });
    const out = {};
    out.base = shot();
    if (ground) { const y = ground.position.y; ground.visible = false; out.noGround = shot(); ground.visible = true; ground.position.y = -1.0; out.groundMinus1 = shot(); ground.position.y = y; }
    return out;
  });
  console.log(id, JSON.stringify(res));
}
await browser.close();
