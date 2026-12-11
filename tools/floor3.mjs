// 地面着色实验矩阵：node tools/floor3.mjs [dpr]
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
await page.goto('file://' + resolve('dist/index.html') + '?debug=1', { waitUntil: 'load' });
await page.waitForFunction(() => { const b = document.getElementById('start'); return b && !b.disabled; }, { timeout: 90000 });
await page.click('#start');
await new Promise((r) => setTimeout(r, 3000));
const res = await page.evaluate(() => {
  const d = window.__demo.dbg, r = d.renderer, gl = r.getContext();
  const scene = d.scene, cam = d.camera, sh = d.shared;
  const m = d.areas.lobby.rt.meshes.floor, u = m.material.uniforms;
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(4);
  const read = (fx, fy) => { gl.readPixels(Math.round(fx * W), Math.round((1 - fy) * H), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[0] + ',' + px[1] + ',' + px[2]; };
  const shot = () => { r.render(scene, cam); return read(0.5, 0.9) + ' | ' + read(0.15, 0.85) + ' | ' + read(0.75, 0.75); };
  const out = {};
  out.base = shot();
  const save = { vig: sh.uVig.value, grain: sh.uGrain.value, env: sh.uEnvInt.value, spec: u.uSpec.value, tint: u.uTint.value.clone(), bump: u.uBump.value, texAmt: u.uTexAmt.value, res: sh.uRes.value.clone(), sun: sh.uSunSpec.value };
  sh.uVig.value = 0; out.noVig = shot(); sh.uVig.value = save.vig;
  sh.uGrain.value = 0; out.noGrain = shot(); sh.uGrain.value = save.grain;
  sh.uEnvInt.value = 0; out.noEnv = shot(); sh.uEnvInt.value = save.env;
  sh.uSunSpec.value = 0; out.noSun = shot(); sh.uSunSpec.value = save.sun;
  u.uSpec.value = 0; out.noSpec = shot(); u.uSpec.value = save.spec;
  u.uBump.value = 0; out.noBump = shot(); u.uBump.value = save.bump;
  u.uTexAmt.value = 0; out.noTex = shot(); u.uTexAmt.value = save.texAmt;
  u.uTint.value.set(0.21, 0.21, 0.24); out.tint2x = shot(); u.uTint.value.copy(save.tint);
  sh.uRes.value.set(390, 844); out.staleRes = shot(); sh.uRes.value.copy(save.res);
  out.meta = { W: W, H: H, uRes: sh.uRes.value.toArray(), tex: u.uTex.value.image ? [u.uTex.value.image.width, u.uTex.value.image.height] : null, bakeAttr: { n: m.geometry.getAttribute('baked').count, norm: m.geometry.getAttribute('baked').normalized, type: m.geometry.getAttribute('baked').array.constructor.name }, pos: { n: m.geometry.getAttribute('position').count }, tier: document.getElementById('stats').textContent };
  return out;
});
console.log(JSON.stringify(res, null, 1));
await browser.close();
