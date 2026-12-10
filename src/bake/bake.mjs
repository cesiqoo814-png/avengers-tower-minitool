// 构建期烘焙：对指定区域每个顶点做光线追踪，得到「辐照度 / π」并写成顶点色。
// 用法：node src/bake/bake.mjs <area>   （area = shared/<area>.js，默认 lobby）
// 区域模块需要导出：MATS、ENV（makeEnv() 的返回值）、build()，可选 DEBUG_FLOOR = { w, h }。
// 运行时着色器用 albedo * baked 得到漫反射，再叠加环境反射和高光。
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const AREA = process.argv[2] || 'lobby';
const mod = await import('../shared/' + AREA + '.js');
const MATS = mod.MATS, ENV = mod.ENV, build = mod.build;
if (!MATS || !ENV || !build) { console.error('区域模块缺少 MATS / ENV / build'); process.exit(1); }

const M = +(process.env.BAKE_M || 30);   // 每顶点 MxM 条半球采样（原来 22；30 时噪点明显更少，三层各多烤二十来秒）
const K = M * M;
const SUN_SAMPLES = 6;
const MAXB = 8;               // 编码上限
const MAX_RAY_L = 14;         // 单条光线亮度上限，抑制萤火虫噪点

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const t0 = Date.now();
const scene = build();
const kit = scene.kit;
const bakeParts = kit.order.filter((k) => !MATS[k].glass);
for (const k of kit.order) if (!MATS[k]) { console.error('未知材质: ' + k); process.exit(1); }

// 1) 全局去重顶点
const keyMap = new Map();
const gPos = [], gNrm = [], gMat = [];
const partVertGid = {};
for (const pk of bakeParts) {
  const p = kit.parts[pk];
  const map = new Int32Array(p.pos.length / 3);
  for (let i = 0; i < p.pos.length / 3; i++) {
    const x = p.pos[i * 3], y = p.pos[i * 3 + 1], z = p.pos[i * 3 + 2];
    const nx = p.nrm[i * 3], ny = p.nrm[i * 3 + 1], nz = p.nrm[i * 3 + 2];
    const key = Math.round(x * 500) + ',' + Math.round(y * 500) + ',' + Math.round(z * 500) + ',' +
      Math.round(nx * 8) + ',' + Math.round(ny * 8) + ',' + Math.round(nz * 8);
    let gid = keyMap.get(key);
    if (gid === undefined) {
      gid = gPos.length / 3; keyMap.set(key, gid);
      gPos.push(x, y, z); gNrm.push(nx, ny, nz); gMat.push(pk);
    }
    map[i] = gid;
  }
  partVertGid[pk] = map;
}
const NV = gPos.length / 3;
const idx = [];
for (const pk of bakeParts) {
  const p = kit.parts[pk], map = partVertGid[pk];
  for (let i = 0; i < p.idx.length; i += 3) {
    const a = map[p.idx[i]], b = map[p.idx[i + 1]], c = map[p.idx[i + 2]];
    // 跳过退化三角形（球极点等），避免重心坐标出现 NaN
    const ux = gPos[b * 3] - gPos[a * 3], uy = gPos[b * 3 + 1] - gPos[a * 3 + 1], uz = gPos[b * 3 + 2] - gPos[a * 3 + 2];
    const vx = gPos[c * 3] - gPos[a * 3], vy = gPos[c * 3 + 1] - gPos[a * 3 + 1], vz = gPos[c * 3 + 2] - gPos[a * 3 + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-12) continue;
    idx.push(a, b, c);
  }
}
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gPos), 3));
geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
const bvh = new MeshBVH(geo, { maxLeafTris: 6 });

const ray = new THREE.Ray();
const hitOut = { ia: 0, ib: 0, ic: 0, u: 0, v: 0, w: 0, mat: '', dist: 0, back: false };
function trace(ox, oy, oz, dx, dy, dz) {
  ray.origin.set(ox, oy, oz); ray.direction.set(dx, dy, dz);
  const h = bvh.raycastFirst(ray, THREE.DoubleSide);
  if (!h) return null;
  // 注意：BVH 构建会重排索引，faceIndex 不可直接反查；用 face.a/b/c 的顶点索引。
  const ia = h.face.a, ib = h.face.b, ic = h.face.c;
  const ax = gPos[ia * 3], ay = gPos[ia * 3 + 1], az = gPos[ia * 3 + 2];
  const v0x = gPos[ib * 3] - ax, v0y = gPos[ib * 3 + 1] - ay, v0z = gPos[ib * 3 + 2] - az;
  const v1x = gPos[ic * 3] - ax, v1y = gPos[ic * 3 + 1] - ay, v1z = gPos[ic * 3 + 2] - az;
  const v2x = h.point.x - ax, v2y = h.point.y - ay, v2z = h.point.z - az;
  const d00 = v0x * v0x + v0y * v0y + v0z * v0z;
  const d01 = v0x * v1x + v0y * v1y + v0z * v1z;
  const d11 = v1x * v1x + v1y * v1y + v1z * v1z;
  const d20 = v2x * v0x + v2y * v0y + v2z * v2z;
  const d21 = v2x * v1x + v2y * v1y + v2z * v1z;
  const den = d00 * d11 - d01 * d01;
  if (!(den > 1e-12)) return null;
  let v = (d11 * d20 - d01 * d21) / den;
  let w = (d00 * d21 - d01 * d20) / den;
  if (!isFinite(v) || !isFinite(w)) return null;
  // 命中点可能因为数值误差落在三角形外一点点，重心坐标出现负数。
  // 不夹住的话，插值出的直接光 / 间接光会是负数，再被顶点平滑扩散到邻居身上，
  // 表现为整片材质发黑（曾经把顶层的天花板烤成一片黑）。
  let u = 1 - v - w;
  if (u < 0 || v < 0 || w < 0) {
    u = Math.max(0, u); v = Math.max(0, v); w = Math.max(0, w);
    const sum = u + v + w || 1;
    u /= sum; v /= sum; w /= sum;
  }
  hitOut.ia = ia; hitOut.ib = ib; hitOut.ic = ic;
  hitOut.u = u; hitOut.v = v; hitOut.w = w;
  hitOut.mat = gMat[ia]; hitOut.dist = h.distance;
  // 打到的是背面（射线方向与面法线同向）：说明起点在某个封闭物体里面
  hitOut.back = !!(h.face && h.face.normal && (h.face.normal.x * dx + h.face.normal.y * dy + h.face.normal.z * dz) > 0);
  return hitOut;
}

const direct = new Float32Array(NV * 3);
const ind1 = new Float32Array(NV * 3);
const final = new Float32Array(NV * 3);
const dirs = new Float32Array(K * 3);
const rnd = mulberry32(20261218);
const INV_PI = 1 / Math.PI;
const SUN = ENV.sun;
const AMBIENT = ENV.ambient || 0;   // 区域可配置的常数补光

for (let vi = 0; vi < NV; vi++) {
  const nx = gNrm[vi * 3], ny = gNrm[vi * 3 + 1], nz = gNrm[vi * 3 + 2];
  const ox = gPos[vi * 3] + nx * 0.02, oy = gPos[vi * 3 + 1] + ny * 0.02, oz = gPos[vi * 3 + 2] + nz * 0.02;

  // 直射：太阳
  if (SUN) {
    const cs = nx * SUN.dir[0] + ny * SUN.dir[1] + nz * SUN.dir[2];
    if (cs > 0) {
      let lit = 0;
      for (let s = 0; s < SUN_SAMPLES; s++) {
        // 半影故意放大：顶点分辨率有限，过硬的阴影边缘会被网格切成台阶
        const jx = (rnd() - 0.5) * 0.11, jy = (rnd() - 0.5) * 0.11, jz = (rnd() - 0.5) * 0.11;
        const dx = SUN.dir[0] + jx, dy = SUN.dir[1] + jy, dz = SUN.dir[2] + jz;
        if (!trace(ox, oy, oz, dx, dy, dz)) lit++;
      }
      const k = SUN.strength * cs * (lit / SUN_SAMPLES);
      direct[vi * 3] += SUN.color[0] * k; direct[vi * 3 + 1] += SUN.color[1] * k; direct[vi * 3 + 2] += SUN.color[2] * k;
    }
  }

  // 直射：点光源（筒灯、落地灯、标志辉光）
  for (const L of scene.pointLights) {
    let acc = 0;
    for (let s = 0; s < 3; s++) {
      const tx = L.pos[0] + (rnd() - 0.5) * 2 * L.r, ty = L.pos[1] + (rnd() - 0.5) * 2 * L.r, tz = L.pos[2] + (rnd() - 0.5) * 2 * L.r;
      let dx = tx - ox, dy = ty - oy, dz = tz - oz;
      const d = Math.hypot(dx, dy, dz);
      dx /= d; dy /= d; dz /= d;
      const c = nx * dx + ny * dy + nz * dz;
      if (c <= 0) continue;
      if (!trace(ox, oy, oz, dx, dy, dz)) acc += c / Math.max(d * d, 0.3);
    }
    const k = L.power * (acc / 3);
    direct[vi * 3] += L.color[0] * k; direct[vi * 3 + 1] += L.color[1] * k; direct[vi * 3 + 2] += L.color[2] * k;
  }

  // 余弦加权半球采样方向（分层采样降低噪点）
  let tx, ty, tz;
  if (Math.abs(nx) > 0.9) { tx = -ny; ty = nx; tz = 0; } else { tx = 0; ty = -nz; tz = ny; }
  const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
  const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
  for (let i = 0; i < M; i++) {
    for (let j = 0; j < M; j++) {
      const r1 = (i + rnd()) / M, r2 = (j + rnd()) / M;
      const phi = 2 * Math.PI * r1, ct = Math.sqrt(1 - r2), st = Math.sqrt(r2);
      const a = st * Math.cos(phi), b = st * Math.sin(phi);
      const o = (i * M + j) * 3;
      dirs[o] = tx * a + bx * b + nx * ct;
      dirs[o + 1] = ty * a + by * b + ny * ct;
      dirs[o + 2] = tz * a + bz * b + nz * ct;
    }
  }

  // 第一次间接：天空 + 发光面 + 一次反弹（仅直射）
  // 第二次间接：天空 + 发光面 + 反弹（直射 + 第一次间接）
  const a1 = [0, 0, 0], a2 = [0, 0, 0];
  for (let s = 0; s < K; s++) {
    const dx = dirs[s * 3], dy = dirs[s * 3 + 1], dz = dirs[s * 3 + 2];
    const h = trace(ox, oy, oz, dx, dy, dz);
    if (!h) {
      const L = ENV.sky([dx, dy, dz]);
      a1[0] += L[0]; a1[1] += L[1]; a1[2] += L[2];
      a2[0] += L[0]; a2[1] += L[1]; a2[2] += L[2];
      continue;
    }
    const m = MATS[h.mat];
    if (m.emissive) {
      const p = m.power;
      const L0 = Math.min(m.emissive[0] * p, MAX_RAY_L), L1 = Math.min(m.emissive[1] * p, MAX_RAY_L), L2 = Math.min(m.emissive[2] * p, MAX_RAY_L);
      a1[0] += L0; a1[1] += L1; a1[2] += L2;
      a2[0] += L0; a2[1] += L1; a2[2] += L2;
      continue;
    }
    const al = m.albedo, u = h.u, v = h.v, w = h.w;
    const ia = h.ia * 3, ib = h.ib * 3, ic = h.ic * 3;
    for (let c = 0; c < 3; c++) {
      const dl = direct[ia + c] * u + direct[ib + c] * v + direct[ic + c] * w;
      const i1 = ind1[ia + c] * u + ind1[ib + c] * v + ind1[ic + c] * w;
      a1[c] += Math.min(al[c] * INV_PI * dl, MAX_RAY_L);
      a2[c] += Math.min(al[c] * INV_PI * (dl + i1), MAX_RAY_L);
    }
  }
  for (let c = 0; c < 3; c++) {
    ind1[vi * 3 + c] = Math.max(0, a1[c] / K);
    final[vi * 3 + c] = Math.max(0, direct[vi * 3 + c] + a2[c] / K + AMBIENT);
  }
  if (vi % 4000 === 0) console.error('bake ' + AREA, vi + '/' + NV, ((Date.now() - t0) / 1000).toFixed(1) + 's');
}

// 1.5) 顶点平滑：沿每个部件的网格邻接关系做两轮均值，抹掉蒙特卡洛噪点
for (const pk of bakeParts) {
  const m = MATS[pk];
  if (m.emissive || !m.albedo) continue;
  const p = kit.parts[pk], map = partVertGid[pk], n = p.pos.length / 3;
  const nb = new Array(n);
  for (let i = 0; i < n; i++) nb[i] = [];
  for (let i = 0; i < p.idx.length; i += 3) {
    const a = p.idx[i], b = p.idx[i + 1], c = p.idx[i + 2];
    nb[a].push(b, c); nb[b].push(a, c); nb[c].push(a, b);
  }
  let cur = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const g = map[i] * 3; cur[i * 3] = final[g]; cur[i * 3 + 1] = final[g + 1]; cur[i * 3 + 2] = final[g + 2]; }
  for (let it = 0; it < 2; it++) {
    const nxt = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const list = nb[i];
      let r = 0, g = 0, b = 0, cnt = 0;
      for (let j = 0; j < list.length; j++) {
        const q = list[j] * 3;
        if (j > 0 && list.indexOf(list[j]) !== j) continue;
        r += cur[q]; g += cur[q + 1]; b += cur[q + 2]; cnt++;
      }
      const o = i * 3;
      if (cnt) { nxt[o] = 0.5 * cur[o] + 0.5 * r / cnt; nxt[o + 1] = 0.5 * cur[o + 1] + 0.5 * g / cnt; nxt[o + 2] = 0.5 * cur[o + 2] + 0.5 * b / cnt; }
      else { nxt[o] = cur[o]; nxt[o + 1] = cur[o + 1]; nxt[o + 2] = cur[o + 2]; }
    }
    cur = nxt;
  }
  for (let i = 0; i < n; i++) { const g = map[i] * 3; final[g] = cur[i * 3]; final[g + 1] = cur[i * 3 + 1]; final[g + 2] = cur[i * 3 + 2]; }
}

// 1.8) 地面光照贴图：顶点色的分辨率撑不起地面上的影子（家具投影、窗框切出来的夕阳光斑），
// 所以地面单独按「每米 PPM 个像素」烤一张贴图。直射（太阳 + 点光源）按全分辨率算，保证影子边缘清楚；
// 间接光（天空 + 发光面 + 反弹）变化慢、噪点多，按低分辨率多采样再放大。
// 落在家具 / 墙体内部的像素没有意义，用周围有效像素向内填充，避免双线性采样把黑边带出来。
const LMCFG = mod.LIGHTMAP === undefined ? {} : mod.LIGHTMAP;
let lmInfo = null;
if (LMCFG && mod.ROOM) {
  const tL = Date.now();
  const RM = mod.ROOM, PPM = LMCFG.ppm || 16, PPI = LMCFG.ppmIndirect || 4, LY = 0.045, LM_MAX = 4;
  const W = Math.round((RM.x1 - RM.x0) * PPM), H = Math.round((RM.z1 - RM.z0) * PPM);
  const WI = Math.round((RM.x1 - RM.x0) * PPI), HI = Math.round((RM.z1 - RM.z0) * PPI);
  const rl = mulberry32(90210);
  const PROBE = [[0, 1, 0]];
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; PROBE.push([Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6]); }
  // 起点是否在物体内部：9 条探测射线里多数打到背面
  function inside(x, z) {
    let back = 0;
    for (const d of PROBE) { const h = trace(x, LY, z, d[0], d[1], d[2]); if (h && h.back) back++; }
    return back >= 5;
  }
  // 向内填充无效像素
  function dilate(buf, ok, w, h, rounds) {
    for (let r = 0; r < rounds; r++) {
      const nb = buf.slice(), nok = ok.slice();
      let left = 0;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const q = j * w + i;
        if (ok[q]) continue;
        let s0 = 0, s1 = 0, s2 = 0, c = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
          const t = jj * w + ii;
          if (!ok[t]) continue;
          s0 += buf[t * 3]; s1 += buf[t * 3 + 1]; s2 += buf[t * 3 + 2]; c++;
        }
        if (c) { nb[q * 3] = s0 / c; nb[q * 3 + 1] = s1 / c; nb[q * 3 + 2] = s2 / c; nok[q] = 1; } else left++;
      }
      buf.set(nb); ok.set(nok);
      if (!left) break;
    }
  }
  function blur3(buf, w, h) {
    const out = new Float32Array(buf.length);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let c = 0; c < 3; c++) {
      let s = 0, ws = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = Math.min(w - 1, Math.max(0, i + di)), jj = Math.min(h - 1, Math.max(0, j + dj));
        const wt = (di ? 1 : 2) * (dj ? 1 : 2);
        s += buf[(jj * w + ii) * 3 + c] * wt; ws += wt;
      }
      out[(j * w + i) * 3 + c] = s / ws;
    }
    return out;
  }

  // --- 直射：全分辨率 ---
  // 太阳和点光源分开存：太阳的影子要锐，点光源（多被灯罩半遮）噪点大，要多模糊几遍
  const dirL = new Float32Array(W * H * 3), ptL = new Float32Array(W * H * 3), okD = new Uint8Array(W * H);
  const SUN_S = 24, PL_S = 8;
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const x = RM.x0 + (i + 0.5) / PPM, z = RM.z0 + (j + 0.5) / PPM, q = (j * W + i) * 3;
      if (inside(x, z)) continue;
      okD[j * W + i] = 1;
      if (SUN && SUN.dir[1] > 0) {
        let lit = 0;
        for (let sI = 0; sI < SUN_S; sI++) {
          const dx = SUN.dir[0] + (rl() - 0.5) * 0.03, dy = SUN.dir[1] + (rl() - 0.5) * 0.03, dz = SUN.dir[2] + (rl() - 0.5) * 0.03;
          if (!trace(x, LY, z, dx, dy, dz)) lit++;
        }
        const k = SUN.strength * SUN.dir[1] * (lit / SUN_S);
        dirL[q] += SUN.color[0] * k; dirL[q + 1] += SUN.color[1] * k; dirL[q + 2] += SUN.color[2] * k;
      }
      for (const L of scene.pointLights) {
        const ddx = L.pos[0] - x, ddy = L.pos[1] - LY, ddz = L.pos[2] - z;
        const d0 = Math.hypot(ddx, ddy, ddz);
        if (ddy <= 0 || L.power * (ddy / d0) / Math.max(d0 * d0, 0.3) < 0.004) continue;
        let acc = 0;
        for (let sI = 0; sI < PL_S; sI++) {
          let dx = ddx + (rl() - 0.5) * 2 * L.r, dy = ddy + (rl() - 0.5) * 2 * L.r, dz = ddz + (rl() - 0.5) * 2 * L.r;
          const d = Math.hypot(dx, dy, dz);
          dx /= d; dy /= d; dz /= d;
          if (dy <= 0) continue;
          if (!trace(x, LY, z, dx, dy, dz)) acc += dy / Math.max(d * d, 0.3);
        }
        const k = L.power * (acc / PL_S);
        ptL[q] += L.color[0] * k; ptL[q + 1] += L.color[1] * k; ptL[q + 2] += L.color[2] * k;
      }
    }
    if (j % 48 === 0) console.error('lightmap direct ' + AREA, j + '/' + H, ((Date.now() - tL) / 1000).toFixed(1) + 's');
  }
  dilate(ptL, okD.slice(), W, H, 12);
  dilate(dirL, okD, W, H, 12);
  const sunS = blur3(blur3(dirL, W, H), W, H), ptS = blur3(blur3(blur3(blur3(ptL, W, H), W, H), W, H), W, H);
  const dirS = new Float32Array(W * H * 3);
  for (let i = 0; i < dirS.length; i++) dirS[i] = sunS[i] + ptS[i];

  // --- 间接：低分辨率，多采样 ---
  const MI = LMCFG.samples || 42, KI = MI * MI;
  let indL = new Float32Array(WI * HI * 3);
  const okI = new Uint8Array(WI * HI);
  for (let j = 0; j < HI; j++) {
    for (let i = 0; i < WI; i++) {
      const x = RM.x0 + (i + 0.5) / PPI, z = RM.z0 + (j + 0.5) / PPI, q = (j * WI + i) * 3;
      if (inside(x, z)) continue;
      okI[j * WI + i] = 1;
      const acc = [0, 0, 0];
      for (let a = 0; a < MI; a++) for (let b = 0; b < MI; b++) {
        const r1 = (a + rl()) / MI, r2 = (b + rl()) / MI;
        const phi = 2 * Math.PI * r1, ct = Math.sqrt(1 - r2), st = Math.sqrt(r2);
        const dx = st * Math.cos(phi), dy = ct, dz = st * Math.sin(phi);
        const h = trace(x, LY, z, dx, dy, dz);
        if (!h) { const L = ENV.sky([dx, dy, dz]); acc[0] += L[0]; acc[1] += L[1]; acc[2] += L[2]; continue; }
        const m = MATS[h.mat];
        if (m.emissive) {
          acc[0] += Math.min(m.emissive[0] * m.power, MAX_RAY_L); acc[1] += Math.min(m.emissive[1] * m.power, MAX_RAY_L); acc[2] += Math.min(m.emissive[2] * m.power, MAX_RAY_L);
          continue;
        }
        const al = m.albedo, ia = h.ia * 3, ib = h.ib * 3, ic = h.ic * 3;
        for (let c = 0; c < 3; c++) {
          const dl = direct[ia + c] * h.u + direct[ib + c] * h.v + direct[ic + c] * h.w;
          const i1 = ind1[ia + c] * h.u + ind1[ib + c] * h.v + ind1[ic + c] * h.w;
          acc[c] += Math.min(al[c] * INV_PI * (dl + i1), MAX_RAY_L);
        }
      }
      indL[q] = acc[0] / KI + AMBIENT; indL[q + 1] = acc[1] / KI + AMBIENT; indL[q + 2] = acc[2] / KI + AMBIENT;
    }
    if (j % 24 === 0) console.error('lightmap indirect ' + AREA, j + '/' + HI, ((Date.now() - tL) / 1000).toFixed(1) + 's');
  }
  dilate(indL, okI, WI, HI, 8);
  indL = blur3(blur3(indL, WI, HI), WI, HI);

  // --- 合成 + 编码（开方编码；不加抖动，否则 PNG 压不动，暗部条带交给运行时的胶片颗粒去打散） ---
  const rgb = Buffer.alloc(W * H * 3);
  let lmSum = 0, lmMax = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const fx = Math.min(WI - 1, Math.max(0, (i + 0.5) / PPM * PPI - 0.5)), fz = Math.min(HI - 1, Math.max(0, (j + 0.5) / PPM * PPI - 0.5));
    const i0 = Math.floor(fx), j0 = Math.floor(fz), i1 = Math.min(WI - 1, i0 + 1), j1 = Math.min(HI - 1, j0 + 1), tx = fx - i0, tz = fz - j0;
    for (let c = 0; c < 3; c++) {
      const ind = (indL[(j0 * WI + i0) * 3 + c] * (1 - tx) + indL[(j0 * WI + i1) * 3 + c] * tx) * (1 - tz) +
        (indL[(j1 * WI + i0) * 3 + c] * (1 - tx) + indL[(j1 * WI + i1) * 3 + c] * tx) * tz;
      const val = Math.min(LM_MAX, Math.max(0, dirS[(j * W + i) * 3 + c] + ind));
      lmSum += val; lmMax = Math.max(lmMax, val);
      rgb[(j * W + i) * 3 + c] = Math.min(255, Math.max(0, Math.round(255 * Math.sqrt(val / LM_MAX))));
    }
  }
  lmInfo = { w: W, h: H, rect: [RM.x0, RM.z0, RM.x1, RM.z1], scale: LM_MAX, y: 0.035, rgb: rgb };
  console.error('lightmap ' + AREA, W + 'x' + H, 'mean', (lmSum / (W * H * 3)).toFixed(3), 'max', lmMax.toFixed(2), ((Date.now() - tL) / 1000).toFixed(1) + 's');
}

// 2) 编码输出
const counts = {};
const chunks = [];
let total = 0;
for (const pk of kit.order) {
  const p = kit.parts[pk];
  const n = p.pos.length / 3;
  counts[pk] = n;
  const out = new Uint8Array(n * 3);
  if (!MATS[pk].glass) {
    const map = partVertGid[pk];
    for (let i = 0; i < n; i++) {
      const g = map[i] * 3;
      for (let c = 0; c < 3; c++) {
        const val = Math.min(Math.max(final[g + c], 0), MAXB);
        out[i * 3 + c] = Math.round(255 * Math.sqrt(val / MAXB));
      }
    }
  }
  chunks.push(out); total += out.length;
}
const all = new Uint8Array(total);
let off = 0;
for (const c of chunks) { all.set(c, off); off += c.length; }
mkdirSync(new URL('../generated/', import.meta.url), { recursive: true });
const b64 = Buffer.from(all).toString('base64');

// 3) 调试图：地面烘焙亮度俯视图（区域提供 DEBUG_FLOOR 时才画）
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
  // 行滤波用 Sub（与左侧像素求差）：平滑渐变的差值几乎全是 0，压缩后体积只有不滤波的三分之一
  for (let y = 0; y < h; y++) {
    const ro = y * (w * 3 + 1), so = y * w * 3;
    raw[ro] = 1;
    for (let i = 0; i < w * 3; i++) raw[ro + 1 + i] = (rgb[so + i] - (i >= 3 ? rgb[so + i - 3] : 0)) & 255;
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
// 写出烘焙数据：顶点色 + 地面光照贴图（PNG 以 data URI 内嵌，不新增文件类型，file:// 下也不会污染画布）
const payload = { scale: MAXB, counts: counts, data: b64 };
if (lmInfo) {
  const lmPng = png(lmInfo.w, lmInfo.h, lmInfo.rgb);
  payload.lm = { w: lmInfo.w, h: lmInfo.h, rect: lmInfo.rect, scale: lmInfo.scale, y: lmInfo.y, src: 'data:image/png;base64,' + lmPng.toString('base64') };
  mkdirSync(new URL('../../debug/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../../debug/' + AREA + '-lightmap.png', import.meta.url), lmPng);
  console.error('lightmap png bytes', lmPng.length);
}
writeFileSync(new URL('../generated/baked-' + AREA + '.js', import.meta.url),
  'window.__BAKED_' + AREA.toUpperCase() + '=' + JSON.stringify(payload) + ';\n');

const DF = mod.DEBUG_FLOOR;
if (DF && kit.parts[DF.part || 'floor']) {
  const fp = kit.parts[DF.part || 'floor'], fmap = partVertGid[DF.part || 'floor'];
  const FW = DF.w, FH = DF.h, img = Buffer.alloc(FW * FH * 3);
  for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
    const g = fmap[j * FW + i] * 3;
    for (let c = 0; c < 3; c++) img[(j * FW + i) * 3 + c] = Math.round(255 * Math.pow(Math.min(1, final[g + c] * 0.9), 1 / 2.2));
  }
  mkdirSync(new URL('../../debug/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../../debug/' + AREA + '-floor.png', import.meta.url), png(FW, FH, img));
}

let sum = 0, mx = 0, nan = 0;
for (let i = 0; i < NV * 3; i++) { if (!isFinite(final[i])) { nan++; continue; } sum += final[i]; mx = Math.max(mx, final[i]); }
const perPart = {};
for (const pk of bakeParts) {
  const map = partVertGid[pk]; let s = 0, m2 = 0;
  for (let i = 0; i < map.length; i++) { const g = map[i] * 3; const l = (final[g] + final[g + 1] + final[g + 2]) / 3; s += l; m2 = Math.max(m2, l); }
  perPart[pk] = [+(s / map.length).toFixed(2), +m2.toFixed(2)];
}
console.log(JSON.stringify({ area: AREA, uniqueVerts: NV, tris: idx.length / 3, nan: nan, meanB: +(sum / (NV * 3)).toFixed(3), maxB: +mx.toFixed(2), bytes: total, seconds: +((Date.now() - t0) / 1000).toFixed(1) }));
console.log('part mean/max:', JSON.stringify(perPart));
