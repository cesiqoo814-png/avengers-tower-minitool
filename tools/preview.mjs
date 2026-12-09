// 离线预览：用 CPU 光栅化把某个区域的静态几何画成 PNG（带烘焙顶点色），不依赖浏览器。
// 用法：node tools/preview.mjs <area> [x,y,z,yawDeg,pitchDeg;...]   输出 debug/preview-<area>-<i>.png
// yaw=0 朝 -z，yaw=90 朝 -x（与运行时一致：forward = (-sin yaw, 0, -cos yaw)）。
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const AREA = process.argv[2] || 'lobby';
const mod = await import('../src/shared/' + AREA + '.js');
const MATS = mod.MATS, ENV = mod.ENV;
const scene = mod.build();
const kit = scene.kit;
const W = 640, H = 400, FOV = 70 * Math.PI / 180;

let baked = null;
const bfile = new URL('../src/generated/baked-' + AREA + '.js', import.meta.url);
if (existsSync(bfile)) {
  const txt = readFileSync(bfile, 'utf8');
  const json = JSON.parse(txt.slice(txt.indexOf('=') + 1, txt.lastIndexOf(';')));
  const bin = Buffer.from(json.data, 'base64');
  baked = { arr: new Uint8Array(bin), counts: json.counts, scale: json.scale };
}

// ---- 组装三角形 ----
const tris = [];   // 每项：[x,y,z, r,g,b] x3
let off = 0;
for (const pk of kit.order) {
  const p = kit.parts[pk], def = MATS[pk], n = p.pos.length / 3;
  if (pk === 'bakeOnly') { off += n * 3; continue; }
  const useBake = baked && !def.glass && baked.counts[pk] === n;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    let r, g, b;
    if (def.emissive) { const d = def.display === undefined ? 0.3 : def.display; r = def.emissive[0] * def.power * d; g = def.emissive[1] * def.power * d; b = def.emissive[2] * def.power * d; }
    else if (useBake) {
      const k = (off + i * 3);
      const b0 = baked.arr[k] / 255, b1 = baked.arr[k + 1] / 255, b2 = baked.arr[k + 2] / 255;
      r = def.albedo[0] * b0 * b0 * baked.scale; g = def.albedo[1] * b1 * b1 * baked.scale; b = def.albedo[2] * b2 * b2 * baked.scale;
    } else if (def.glass) { r = 0.02; g = 0.05; b = 0.08; }
    else { r = def.albedo[0] * 0.5; g = def.albedo[1] * 0.5; b = def.albedo[2] * 0.5; }
    col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
  }
  off += n * 3;
  if (def.glass) continue;
  for (let i = 0; i < p.idx.length; i += 3) {
    const a = p.idx[i], b = p.idx[i + 1], c = p.idx[i + 2];
    tris.push([p.pos[a * 3], p.pos[a * 3 + 1], p.pos[a * 3 + 2], col[a * 3], col[a * 3 + 1], col[a * 3 + 2],
      p.pos[b * 3], p.pos[b * 3 + 1], p.pos[b * 3 + 2], col[b * 3], col[b * 3 + 1], col[b * 3 + 2],
      p.pos[c * 3], p.pos[c * 3 + 1], p.pos[c * 3 + 2], col[c * 3], col[c * 3 + 1], col[c * 3 + 2]]);
  }
}

function png(w, h, rgb) {
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xFFFFFFFF; for (const b of buf) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, cr]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const aces = (x) => Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
function render(cam, fov) {
  const img = Buffer.alloc(W * H * 3), zbuf = new Float32Array(W * H).fill(1e9);
  for (let i = 0; i < W * H; i++) { img[i * 3] = 12; img[i * 3 + 1] = 14; img[i * 3 + 2] = 18; }
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  // 相机基：forward f，right r，up u
  const f = [-sy * cp, sp, -cy * cp], r = [cy, 0, -sy];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const fz = 1 / Math.tan(fov / 2), fx = fz * H / W;
  const proj = (x, y, z) => {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const cz = dx * f[0] + dy * f[1] + dz * f[2];
    if (cz < 0.08) return null;
    const cx = dx * r[0] + dy * r[1] + dz * r[2], cyy = dx * u[0] + dy * u[1] + dz * u[2];
    return [(cx / cz) * fx * 0.5 * W + W / 2, H / 2 - (cyy / cz) * fz * 0.5 * H, cz];
  };
  for (const t of tris) {
    const A = proj(t[0], t[1], t[2]), B = proj(t[6], t[7], t[8]), C = proj(t[12], t[13], t[14]);
    if (!A || !B || !C) continue;
    const minX = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), maxX = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0])));
    const minY = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), maxY = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
    const den = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
    if (Math.abs(den) < 1e-9) continue;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((B[1] - C[1]) * (px - C[0]) + (C[0] - B[0]) * (py - C[1])) / den;
        const w1 = ((C[1] - A[1]) * (px - C[0]) + (A[0] - C[0]) * (py - C[1])) / den;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * A[2] + w1 * B[2] + w2 * C[2];
        const o = y * W + x;
        if (z >= zbuf[o]) continue;
        zbuf[o] = z;
        for (let c = 0; c < 3; c++) {
          const v = w0 * t[3 + c] + w1 * t[9 + c] + w2 * t[15 + c];
          img[o * 3 + c] = Math.round(255 * Math.sqrt(aces(v * 1.3)));
        }
      }
    }
  }
  return img;
}

const B = mod.BOUNDS || { x0: -10, x1: 10, z0: -8, z1: 8 };
const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
let views = [];
if (process.argv[3]) {
  views = process.argv[3].split(';').map((s) => { const p = s.split(',').map(Number); return { x: p[0], y: p[1], z: p[2], yaw: (p[3] || 0) * Math.PI / 180, pitch: (p[4] || 0) * Math.PI / 180 }; });
} else {
  views = [
    { x: cx, y: 1.62, z: B.z1 - 0.6, yaw: 0, pitch: 0 },
    { x: cx, y: 1.62, z: B.z0 + 0.6, yaw: Math.PI, pitch: 0 },
    { x: B.x0 + 0.6, y: 1.62, z: cz, yaw: -Math.PI / 2, pitch: 0 },
    { x: B.x1 - 0.6, y: 1.62, z: cz, yaw: Math.PI / 2, pitch: 0 },
    { x: cx, y: 1.62, z: cz, yaw: Math.PI / 4, pitch: 0.15 }
  ];
}
mkdirSync(new URL('../debug/', import.meta.url), { recursive: true });
views.forEach((v, i) => {
  const out = new URL('../debug/preview-' + AREA + '-' + i + '.png', import.meta.url);
  writeFileSync(out, png(W, H, render(v, FOV)));
});
console.log(JSON.stringify({ area: AREA, stats: kit.stats(), baked: !!baked, views: views.length, out: 'debug/preview-' + AREA + '-*.png' }));
