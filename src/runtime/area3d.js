// 区域运行时（通用）：把共用几何 + 烘焙顶点色变成网格，并加上光晕、全息同事、可动部件。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bakedMaterial, emissiveMaterial, glassMaterial, holoMaterial, dynamicMaterial, glowMesh, screenMaterial, shared } from './gfx.js';
import { screenQuad } from '../shared/screens.js';
import { LOGO_W, LOGO_H } from '../shared/logo.js';
import { logoMaterial } from './gfx.js';
import { GLOW_LAYER, occluderMaterial } from './post.js';

// 把若干「只有位置 + 索引」的部件合并成一个遮挡体网格（辉光图层专用，1 次 draw call）
// minArea：面积小于它的三角形直接丢掉（倒角条、螺丝之类）。辉光 RT 只有 1/4 分辨率，
// 这些碎面挡不挡光根本看不出来，却占了遮挡体将近一半的三角形。
function occluderFrom(parts, dx, dy, dz, minArea) {
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.pos.length / 3; ni += p.idx.length; }
  if (!nv) return null;
  const pos = new Float32Array(nv * 3);
  const tmp = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const min2 = 4 * (minArea || 0) * (minArea || 0);
  let vo = 0, io = 0;
  for (const p of parts) {
    const n = p.pos.length / 3, P = p.pos;
    for (let i = 0; i < n; i++) { pos[(vo + i) * 3] = P[i * 3] - dx; pos[(vo + i) * 3 + 1] = P[i * 3 + 1] - dy; pos[(vo + i) * 3 + 2] = P[i * 3 + 2] - dz; }
    for (let i = 0; i < p.idx.length; i += 3) {
      const a = p.idx[i], b = p.idx[i + 1], c = p.idx[i + 2];
      if (min2 > 0) {
        const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
        const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
        const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
        if (cx * cx + cy * cy + cz * cz < min2) continue;
      }
      tmp[io] = a + vo; tmp[io + 1] = b + vo; tmp[io + 2] = c + vo; io += 3;
    }
    vo += n;
  }
  const idx = tmp.slice(0, io);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const m = new THREE.Mesh(g, occluderMaterial());
  m.layers.set(GLOW_LAYER);
  m.name = 'occluder';
  return m;
}

function decodeBaked(key) {
  const src = window[key];
  if (!src || !src.data) return null;
  const bin = atob(src.data), arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return { arr: arr, counts: src.counts, scale: src.scale, lm: src.lm || null };
}

// 地面光照贴图：PNG（data URI）异步解码，解完才打开开关；解码失败就继续用顶点烘焙，不影响运行
function lightmapUniforms(lm, onReady) {
  const u = { uLM: { value: null }, uLMRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uLMInfo: { value: new THREE.Vector3(0, 1, 0) } };
  if (!lm || !lm.src || typeof Image === 'undefined') return u;
  const img = new Image();
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.NoColorSpace; tex.flipY = false;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  u.uLM.value = tex;
  u.uLMRect.value.set(lm.rect[0], lm.rect[1], 1 / (lm.rect[2] - lm.rect[0]), 1 / (lm.rect[3] - lm.rect[1]));
  img.onload = function () {
    tex.needsUpdate = true;
    u.uLMInfo.value.set(1, lm.scale, lm.y);
    if (onReady) onReady();
  };
  img.onerror = function () { /* 保持关闭 */ };
  img.src = lm.src;
  return u;
}

function panelTexture(title, lines) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 320);
  g.fillStyle = 'rgba(60,150,210,0.16)'; g.fillRect(6, 6, 500, 308);
  g.strokeStyle = 'rgba(140,225,255,0.95)'; g.lineWidth = 3; g.strokeRect(6, 6, 500, 308);
  g.fillStyle = 'rgba(170,238,255,1)'; g.font = 'bold 38px sans-serif'; g.fillText(title, 28, 62);
  g.fillRect(28, 78, 456, 2);
  g.font = '27px sans-serif';
  lines.forEach(function (t, i) { g.fillStyle = 'rgba(170,238,255,0.92)'; g.fillText('▸ ' + t, 28, 124 + i * 44); });
  for (let i = 0; i < 9; i++) {
    const hh = 14 + ((i * 37) % 46);
    g.fillStyle = 'rgba(140,225,255,0.75)'; g.fillRect(300 + i * 21, 292 - hh, 13, hh);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

function panelMaterial(map) {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uAlpha: { value: 1 }, uTime: shared.uTime },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'precision highp float; uniform sampler2D uMap; uniform float uAlpha; uniform float uTime; varying vec2 vUv;' +
      'void main(){ vec4 t = texture2D(uMap, vUv); float s = 0.82 + 0.18 * sin(vUv.y * 170.0 - uTime * 5.0); float a = t.a * uAlpha * s; gl_FragColor = vec4(t.rgb * a, a); }'
  });
}

function humanoidGeometry(h) {
  const parts = [];
  const add = function (g, x, y, z) { g.translate(x, y, z); parts.push(g); };
  add(new THREE.CylinderGeometry(0.085, 0.07, 0.86, 10), -0.11, 0.45, 0);
  add(new THREE.CylinderGeometry(0.085, 0.07, 0.86, 10), 0.11, 0.45, 0);
  add(new THREE.CapsuleGeometry(0.19, 0.4, 4, 12), 0, 1.14, 0);
  add(new THREE.CylinderGeometry(0.062, 0.05, 0.62, 8), -0.29, 1.04, 0);
  add(new THREE.CylinderGeometry(0.062, 0.05, 0.62, 8), 0.29, 1.04, 0);
  add(new THREE.SphereGeometry(0.13, 14, 10), 0, 1.62, 0);
  add(new THREE.CylinderGeometry(0.36, 0.4, 0.04, 24), 0, 0.02, 0);
  const g = mergeGeometries(parts, false);
  g.scale(h / 1.75, h / 1.75, h / 1.75);
  return g;
}


// ---------- 屏幕图集 ----------
const css = (c, a) => 'rgba(' + Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255) + ',' + (a === undefined ? 1 : a) + ')';
function drawScreen(g, x, y, w, h, s) {
  const col = s.color || [0.35, 0.85, 1.0];
  const hi = css(col, 1), mid = css(col, 0.72), lo = css(col, 0.28), bg = 'rgba(4,10,18,0.96)';
  const seed = s.seed === undefined ? 1 : s.seed;
  const rnd = (i) => { const q = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return q - Math.floor(q); };
  const u = Math.min(w, h) / 100;   // 以短边 100 为单位布局
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = bg; g.fillRect(x, y, w, h);
  g.strokeStyle = lo; g.lineWidth = Math.max(1, u * 0.8); g.strokeRect(x + u * 1.5, y + u * 1.5, w - u * 3, h - u * 3);
  // 标题条
  const th = u * 13;
  g.fillStyle = mid; g.fillRect(x + u * 4, y + u * 4, w - u * 8, u * 1.2);
  if (s.title) {
    g.fillStyle = hi; g.font = 'bold ' + Math.round(u * 8.5) + 'px -apple-system, "PingFang SC", sans-serif';
    g.textBaseline = 'middle'; g.fillText(s.title, x + u * 4, y + u * 11);
  }
  // 右上角状态点
  g.fillStyle = hi; g.beginPath(); g.arc(x + w - u * 8, y + u * 9, u * 2, 0, Math.PI * 2); g.fill();
  const top = y + th + u * 6, bh = h - th - u * 12, bx = x + u * 5, bw = w - u * 10;
  const kind = s.kind || 'list';
  if (kind === 'list') {
    const lines = s.lines || [];
    const lh = Math.min(u * 12, bh / Math.max(1, lines.length));
    g.font = Math.round(lh * 0.62) + 'px -apple-system, "PingFang SC", sans-serif';
    lines.forEach(function (t, i) {
      const yy = top + lh * (i + 0.5);
      g.fillStyle = hi; g.fillRect(bx, yy - lh * 0.12, u * 2.4, lh * 0.24);
      g.fillStyle = mid; g.fillText(t, bx + u * 5, yy);
    });
  } else if (kind === 'graph') {
    g.strokeStyle = lo; g.lineWidth = Math.max(1, u * 0.5);
    for (let i = 0; i <= 4; i++) { const yy = top + bh * i / 4; g.beginPath(); g.moveTo(bx, yy); g.lineTo(bx + bw, yy); g.stroke(); }
    for (let k = 0; k < 2; k++) {
      g.strokeStyle = k ? css([1.0, 0.72, 0.3], 0.95) : hi; g.lineWidth = Math.max(1.2, u * 1.4);
      g.beginPath();
      const n = 26;
      for (let i = 0; i <= n; i++) {
        const xx = bx + bw * i / n;
        const yy = top + bh * (0.5 + (k ? 0.22 : 0.3) * Math.sin(i * 0.6 + seed * (k + 1)) * (0.5 + 0.5 * rnd(i + k * 31)) + (k ? -0.18 : 0.02));
        if (i) g.lineTo(xx, yy); else g.moveTo(xx, yy);
      }
      g.stroke();
    }
  } else if (kind === 'bars') {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const v = 0.2 + 0.75 * rnd(i);
      const bw2 = bw / n * 0.62;
      g.fillStyle = i % 4 === 3 ? css([1.0, 0.72, 0.3], 0.95) : mid;
      g.fillRect(bx + bw / n * i + bw / n * 0.19, top + bh * (1 - v), bw2, bh * v);
    }
    g.strokeStyle = hi; g.lineWidth = Math.max(1, u * 0.7);
    g.beginPath(); g.moveTo(bx, top + bh); g.lineTo(bx + bw, top + bh); g.stroke();
  } else if (kind === 'wave') {
    g.strokeStyle = lo; g.lineWidth = Math.max(1, u * 0.5);
    g.beginPath(); g.moveTo(bx, top + bh / 2); g.lineTo(bx + bw, top + bh / 2); g.stroke();
    for (let k = 0; k < 3; k++) {
      g.strokeStyle = k === 0 ? hi : mid; g.lineWidth = Math.max(1, u * (1.5 - k * 0.35));
      g.beginPath();
      const n = 60;
      for (let i = 0; i <= n; i++) {
        const xx = bx + bw * i / n, t = i / n;
        const amp = (0.42 - k * 0.1) * bh * Math.exp(-Math.pow((t - 0.5) * 3.4, 2));
        const yy = top + bh / 2 + amp * Math.sin(t * 46 + seed * 3 + k * 1.3);
        if (i) g.lineTo(xx, yy); else g.moveTo(xx, yy);
      }
      g.stroke();
    }
  } else if (kind === 'radar') {
    const cx2 = x + w * 0.5, cy2 = top + bh * 0.5, rr = Math.min(bw, bh) * 0.48;
    g.strokeStyle = lo; g.lineWidth = Math.max(1, u * 0.6);
    for (let i = 1; i <= 4; i++) { g.beginPath(); g.arc(cx2, cy2, rr * i / 4, 0, Math.PI * 2); g.stroke(); }
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      g.beginPath(); g.moveTo(cx2, cy2); g.lineTo(cx2 + Math.cos(a) * rr, cy2 + Math.sin(a) * rr); g.stroke();
    }
    const sweep = seed * 2.1;
    const grd = g.createConicGradient ? null : null;
    g.fillStyle = mid;
    g.beginPath(); g.moveTo(cx2, cy2); g.arc(cx2, cy2, rr, sweep - 0.5, sweep); g.closePath(); g.fill();
    for (let i = 0; i < 6; i++) {
      const a = rnd(i) * Math.PI * 2, d = rr * (0.25 + 0.7 * rnd(i + 9));
      g.fillStyle = i % 2 ? css([1.0, 0.45, 0.3], 1) : hi;
      g.beginPath(); g.arc(cx2 + Math.cos(a) * d, cy2 + Math.sin(a) * d, u * 1.8, 0, Math.PI * 2); g.fill();
    }
  } else if (kind === 'schematic') {
    const cx2 = x + w * 0.5, cy2 = top + bh * 0.5, rr = Math.min(bw, bh) * 0.46;
    g.strokeStyle = hi; g.lineWidth = Math.max(1, u * 1.0);
    g.beginPath(); g.arc(cx2, cy2, rr, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = mid;
    g.beginPath(); g.arc(cx2, cy2, rr * 0.68, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = lo;
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      g.beginPath(); g.moveTo(cx2 + Math.cos(a) * rr * 0.68, cy2 + Math.sin(a) * rr * 0.68); g.lineTo(cx2 + Math.cos(a) * rr, cy2 + Math.sin(a) * rr); g.stroke();
    }
    g.fillStyle = css([1.0, 0.72, 0.3], 0.95);
    g.beginPath(); g.arc(cx2, cy2, rr * 0.3, 0, Math.PI * 2); g.fill();
    g.strokeStyle = mid; g.lineWidth = Math.max(1, u * 0.6);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.4;
      g.beginPath(); g.moveTo(cx2 + Math.cos(a) * rr, cy2 + Math.sin(a) * rr);
      g.lineTo(cx2 + Math.cos(a) * rr * 1.25, cy2 + Math.sin(a) * rr * 1.25);
      g.lineTo(cx2 + Math.cos(a) * rr * 1.25 + (Math.cos(a) > 0 ? 1 : -1) * u * 12, cy2 + Math.sin(a) * rr * 1.25);
      g.stroke();
    }
  } else if (kind === 'map') {
    g.strokeStyle = lo; g.lineWidth = Math.max(1, u * 0.6);
    const nx = 7, ny = 5;
    for (let i = 0; i <= nx; i++) { g.beginPath(); g.moveTo(bx + bw * i / nx, top); g.lineTo(bx + bw * i / nx, top + bh); g.stroke(); }
    for (let i = 0; i <= ny; i++) { g.beginPath(); g.moveTo(bx, top + bh * i / ny); g.lineTo(bx + bw, top + bh * i / ny); g.stroke(); }
    for (let i = 0; i < 9; i++) {
      const rw = bw / nx * (1 + Math.floor(rnd(i) * 2)), rh = bh / ny * (1 + Math.floor(rnd(i + 20) * 2));
      g.fillStyle = i === 4 ? hi : mid;
      g.fillRect(bx + bw / nx * Math.floor(rnd(i + 40) * (nx - 1)), top + bh / ny * Math.floor(rnd(i + 60) * (ny - 1)), rw * 0.9, rh * 0.9);
    }
  } else if (kind === 'status') {
    const cx2 = x + w * 0.3, cy2 = top + bh * 0.5, rr = Math.min(bw * 0.28, bh * 0.46);
    g.strokeStyle = lo; g.lineWidth = Math.max(2, u * 3);
    g.beginPath(); g.arc(cx2, cy2, rr, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = hi;
    g.beginPath(); g.arc(cx2, cy2, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (0.55 + 0.4 * rnd(1))); g.stroke();
    const lines = s.lines || [];
    g.font = Math.round(u * 8) + 'px -apple-system, "PingFang SC", sans-serif';
    lines.forEach(function (t, i) {
      const yy = top + bh * (i + 0.5) / Math.max(1, lines.length);
      g.fillStyle = i ? mid : hi; g.fillText(t, x + w * 0.52, yy);
    });
  } else if (kind === 'code') {
    const lines = s.lines || ['> init sequence', '> load module', '> ok'];
    const lh = Math.min(u * 10, bh / Math.max(1, lines.length));
    g.font = Math.round(lh * 0.6) + 'px ui-monospace, Menlo, monospace';
    lines.forEach(function (t, i) {
      g.fillStyle = i === lines.length - 1 ? css([0.4, 1.0, 0.6], 1) : mid;
      g.fillText(t, bx, top + lh * (i + 0.5));
    });
  }
  // 扫描线质感
  g.fillStyle = 'rgba(0,0,0,0.16)';
  for (let yy = y; yy < y + h; yy += 3) g.fillRect(x, yy, w, 1);
  g.restore();
}

function buildScreens(list) {
  if (!list || !list.length) return null;
  const AW = 1024, AH = 1024, PAD = 4;
  const cv = document.createElement('canvas'); cv.width = AW; cv.height = AH;
  const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, AW, AH);
  // 每块屏幕在图集里占多大：按宽高比分配。屏幕多到排不下时整体缩一档再排，保证一块都不丢
  const cell = (s, base) => {
    const cw = Math.max(96, Math.min(512, Math.round(base * Math.min(2.4, Math.max(0.4, s.w / s.h)))));
    return [cw, Math.max(64, Math.round(cw * s.h / s.w))];
  };
  const fits = (base) => {
    let x = PAD, y = PAD, rh = 0;
    for (const s of list) {
      const c = cell(s, base);
      if (x + c[0] + PAD > AW) { x = PAD; y += rh + PAD; rh = 0; }
      if (y + c[1] + PAD > AH) return false;
      x += c[0] + PAD; rh = Math.max(rh, c[1]);
    }
    return true;
  };
  let BASE = 220;
  while (BASE > 140 && !fits(BASE)) BASE -= 10;
  let cx = PAD, cyy = PAD, rowH = 0;
  const pos = [], uv = [], seed = [], idx = [];
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const cc = cell(s, BASE), cw = cc[0], ch = cc[1];
    if (cx + cw + PAD > AW) { cx = PAD; cyy += rowH + PAD; rowH = 0; }
    if (cyy + ch + PAD > AH) continue;   // 图集满了，这块屏幕不画
    drawScreen(g, cx, cyy, cw, ch, s);
    const q = screenQuad(s);
    const b = pos.length / 3;
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const c of corners) {
      pos.push(q.o[0] + q.u[0] * c[0] + q.v[0] * c[1], q.o[1] + q.u[1] * c[0] + q.v[1] * c[1], q.o[2] + q.u[2] * c[0] + q.v[2] * c[1]);
      uv.push((cx + cw * c[0]) / AW, 1 - (cyy + ch * (1 - c[1])) / AH);
      seed.push((i * 0.37) % 1);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    cx += cw + PAD; rowH = Math.max(rowH, ch);
    n++;
  }
  if (!n) return null;
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  geo.setIndex(idx);
  return new THREE.Mesh(geo, screenMaterial(t));
}

function geometryFrom(part, dx, dy, dz) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(part.pos);
  if (dx || dy || dz) for (let i = 0; i < pos.length; i += 3) { pos[i] -= dx; pos[i + 1] -= dy; pos[i + 2] -= dz; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(part.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(part.uv, 2));
  g.setIndex(part.idx);
  return g;
}

export function createArea(mod, onLightmap) {
  const id = mod.AREA.id;
  const scene = mod.build();
  const kit = scene.kit, MATS = mod.MATS;
  const baked = decodeBaked('__BAKED_' + id.toUpperCase());
  const lmU = lightmapUniforms(baked && baked.lm, onLightmap);
  const group = new THREE.Group();
  const meshes = {};
  const occ = [];
  let offset = 0, ok = !!baked;
  for (const key of kit.order) {
    const part = kit.parts[key], def = MATS[key], n = part.pos.length / 3;
    if (baked) {
      if (baked.counts[key] !== n) ok = false;
      offset += n * 3;
    }
    // 场景里出现了材质表没有的名字：跳过这一块，别让整个场景挂掉（烘焙脚本会明确报错）
    if (!def) { if (typeof console !== 'undefined') console.warn('未知材质，已跳过: ' + key); continue; }
    if (key === 'bakeOnly' || def.hide) continue;
    const g = geometryFrom(part, 0, 0, 0);
    if (baked && ok) g.setAttribute('baked', new THREE.BufferAttribute(baked.arr.subarray(offset - n * 3, offset), 3, true));
    let mat;
    if (def.glass) mat = glassMaterial();
    else if (def.emissive) mat = emissiveMaterial(def.emissive, def.power, def.display);
    else { mat = bakedMaterial(def, ok ? baked.scale : 1, lmU); if (!ok) mat.uniforms.uFlat.value = 0.55; }
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = key;
    if (def.glass) mesh.renderOrder = 10;
    // 辉光图层：发光体照常画，其余不透明表面合并进黑色遮挡体
    if (def.emissive) mesh.layers.enable(GLOW_LAYER);
    else if (!def.glass) occ.push(part);
    group.add(mesh);
    meshes[key] = mesh;
  }
  const occMesh = occluderFrom(occ, 0, 0, 0, 0.01);
  if (occMesh) group.add(occMesh);

  // 屏幕图集
  const screenMesh = buildScreens(scene.screens);
  if (screenMesh) { screenMesh.layers.enable(GLOW_LAYER); group.add(screenMesh); }

  // 官方 A 字标（场景声明 logo: { c, h }，贴图由 gfx.logoMaterial 绘制）
  let logoMesh = null;
  if (scene.logo) {
    const L = scene.logo;
    const lh = L.h, lw = L.w || lh * LOGO_W / LOGO_H;
    logoMesh = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), logoMaterial(L.color || [0.5, 0.82, 1.0], L.power || 2.6));
    logoMesh.position.set(L.c[0], L.c[1], L.c[2]);
    logoMesh.rotation.y = L.ry || 0;
    logoMesh.name = 'logo';
    logoMesh.layers.enable(GLOW_LAYER);
    group.add(logoMesh);
    meshes.eLogo = logoMesh;   // 供「标志保养」彩蛋的射线检测使用
  }

  // 灯具光晕
  if (scene.glows && scene.glows.length) group.add(glowMesh(scene.glows));

  // 可动部件（不烘焙）
  const dynamics = {};
  for (const d of (scene.dynamics || [])) {
    const dg = new THREE.Group();
    dg.position.set(d.pivot[0], d.pivot[1], d.pivot[2]);
    const emissives = [];
    // 约定：动态部件的 kit 用「以 pivot 为原点的局部坐标」；若模块声明 world:true 则按世界坐标减去 pivot
    const ox = d.world ? d.pivot[0] : 0, oy = d.world ? d.pivot[1] : 0, oz = d.world ? d.pivot[2] : 0;
    const docc = [];
    for (const key of d.kit.order) {
      const def = MATS[key];
      const g = geometryFrom(d.kit.parts[key], ox, oy, oz);
      let mat;
      if (def.emissive) { mat = emissiveMaterial(def.emissive, def.power, def.display); emissives.push(mat); }
      else { mat = dynamicMaterial(def.albedo, def.rough, def.metal, 0.75); docc.push(d.kit.parts[key]); }
      const dm = new THREE.Mesh(g, mat);
      if (def.emissive) dm.layers.enable(GLOW_LAYER);
      dg.add(dm);
    }
    const dOcc = occluderFrom(docc, ox, oy, oz, 0.004);
    if (dOcc) dg.add(dOcc);
    group.add(dg);
    dynamics[d.id] = { group: dg, emissives: emissives, pivot: d.pivot };
  }

  // 全息同事 / 管家
  const holoMeshes = {};
  let butler = null;
  for (const hh of (scene.holos || [])) {
    if (hh.kind === 'butler') {
      butler = new THREE.Group();
      butler.position.set(hh.pos[0], 0, hh.pos[2]);
      const hmat = holoMaterial([0.45, 0.85, 1.0]);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 16), hmat); core.position.y = 1.5;
      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.012, 8, 48), hmat); ring1.position.y = 1.5;
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.01, 8, 48), hmat); ring2.position.y = 1.5;
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.1, 1.0, 28, 1, true), holoMaterial([0.3, 0.7, 1.0]));
      cone.position.y = 0.95; cone.material.uniforms.uAlpha.value = 0.45;
      butler.add(core, ring1, ring2, cone);
      core.layers.enable(GLOW_LAYER); ring1.layers.enable(GLOW_LAYER); ring2.layers.enable(GLOW_LAYER);
      butler.userData = { core: core, ring1: ring1, ring2: ring2 };
      group.add(butler);
      continue;
    }
    const m = new THREE.Mesh(humanoidGeometry(hh.h), holoMaterial([0.35, 0.75, 1.0]));
    m.position.set(hh.pos[0], hh.pos[1], hh.pos[2]);
    m.layers.enable(GLOW_LAYER);
    group.add(m); holoMeshes[hh.id] = m;
  }

  // 大堂专属：打卡时划过读卡器的工牌（位置由场景的 cardReader 指定）
  const panels = [];
  let card = null;
  if (id === 'lobby') {
    const cr = scene.cardReader || [0, 1.07, 1.05];
    card = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.004, 0.07), dynamicMaterial([0.9, 0.92, 0.95], 0.3, 0.0, 1.6));
    card.position.set(cr[0], cr[1], cr[2]); card.visible = false;
    group.add(card);
  }

  function update(t) {
    if (butler) {
      const u = butler.userData;
      u.ring1.rotation.x = t * 0.9; u.ring1.rotation.y = t * 0.5;
      u.ring2.rotation.x = Math.PI / 2 + t * 0.6; u.ring2.rotation.z = t * 0.8;
      u.core.position.y = 1.5 + Math.sin(t * 1.7) * 0.03;
    }
    for (const k in holoMeshes) holoMeshes[k].rotation.y = Math.sin(t * 0.4 + k.length) * 0.25;
    panels.forEach(function (p, i) { p.position.y = 1.95 + Math.sin(t * 1.1 + i * 2.0) * 0.03; });
  }

  return {
    id: id, group: group, scene: scene, meshes: meshes, dynamics: dynamics,
    holoMeshes: holoMeshes, butler: butler, panels: panels, card: card, logoMesh: logoMesh, bakedOk: ok, update: update
  };
}
