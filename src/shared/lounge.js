// 顶层休息区（会客层）：程序化几何 + 烘焙光照，无 glTF 模型。
// 硬约束：材质名 ≤ 34（= draw call），三角形 ≤ 34k，唯一顶点 ≤ 30k。
// 坐标：y 向上，-z 为北，+z 为南（落地玻璃幕墙），+x 为东。
import { MeshKit } from './meshkit.js';
import { BASE_MATS } from './mats.js';
import { makeEnv } from './env.js';
import { addScreens } from './screens.js';

export const AREA = { id: 'lounge', name: '顶层 · 休息区' };

// 本区域追加的材质（其余复用共享表）
export const MATS = {
  ...BASE_MATS,
  rugWool:    { albedo: [0.21, 0.115, 0.105], rough: 1.0, metal: 0.0, tex: 'fabric', rep: 2.4 },
  leatherTan: { albedo: [0.35, 0.215, 0.115], rough: 0.55, metal: 0.0, tex: 'fabric', rep: 3 }
};

// 顶层：真实夕阳直射 + 天空光
export const ENV = makeEnv({ ambient: 0.06 });

export const ROOM = { x0: -12, x1: 12, z0: -9, z1: 9, h: 4.6 };
export const BOUNDS = { x0: -11.30, x1: 11.30, z0: -8.40, z1: 8.30 };
export const PLAYER_START = { x: 9.7, z: 4.6, yaw: 2.30 };
// 地面网格必须是 'wood' 部件里最先加入的 41x31 顶点，烘焙调试图才对得上
export const DEBUG_FLOOR = { part: 'wood', w: 41, h: 31 };

// ---------------- 关键坐标 ----------------
const BAR = { x0: -11.65, x1: -4.55, zF: -8.26, zB: -8.72, top: 1.11 };
const KIT = { x0: 1.55, x1: 9.45, zF: -8.30, zB: -8.96, top: 0.93 };
const FRIDGE = { x0: 9.60, x1: 11.60, zF: -8.22, zB: -8.96, top: 2.08 };
const ELEV = { z0: -1.45, z1: 1.65, h: 2.72 };
const HAMMER = { x: 0.40, z: -0.60, top: 0.45 };
const SOFA_W = { x: -11.45, z: 5.70, len: 4.20, yaw: Math.PI / 2 };   // 沿西墙，面向东
const SOFA_S = { x: -9.55, z: 7.95, len: 2.90, yaw: Math.PI };        // 沿南侧，面向北
const TABLE = { x: -8.10, z: 5.90, w: 1.50, d: 0.86, top: 0.44 };
const SHELF = { x: -11.70, z0: -1.70, z1: 2.30, h: 2.15 };
const DESK = { x: 11.15, z: 5.70, w: 0.90, d: 2.20, top: 0.76 };

const TAU = Math.PI * 2;

// ---------------- 通用工具 ----------------
const rotMatY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotVec = (R, v) => [
  R[0] * v[0] + R[1] * v[1] + R[2] * v[2],
  R[3] * v[0] + R[4] * v[1] + R[5] * v[2],
  R[6] * v[0] + R[7] * v[1] + R[8] * v[2]
];

// 带偏航的倒角盒
function rb(k, mat, c, h, yaw, opt) {
  const o = Object.assign({}, opt || {});
  if (yaw) o.rot = rotMatY(yaw);
  k.rbox(mat, c, h, o);
}
// 法线朝上的水平面片
function flatUp(k, mat, x0, z0, x1, z1, y, cell) {
  const nu = cell ? Math.max(1, Math.round((x1 - x0) / cell)) : 1;
  const nv = cell ? Math.max(1, Math.round((z1 - z0) / cell)) : 1;
  k.grid(mat, [x0, y, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], nu, nv);
}
// 法线朝下的水平面片（灯槽）
function flatDown(k, mat, x0, z0, x1, z1, y, cell) {
  const nu = cell ? Math.max(1, Math.round((x1 - x0) / cell)) : 1;
  const nv = cell ? Math.max(1, Math.round((z1 - z0) / cell)) : 1;
  k.grid(mat, [x0, y, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], nu, nv);
}
// 竖直墙片（法线朝 +z / -z）
function wallZ(k, mat, x0, x1, y0, y1, z, front, cell) {
  const nu = cell ? Math.max(1, Math.round((x1 - x0) / cell)) : 1;
  const nv = cell ? Math.max(1, Math.round((y1 - y0) / cell)) : 1;
  if (front) k.grid(mat, [x0, y0, z], [x1 - x0, 0, 0], [0, y1 - y0, 0], nu, nv);
  else k.grid(mat, [x1, y0, z], [-(x1 - x0), 0, 0], [0, y1 - y0, 0], nu, nv);
}
// 竖直墙片（法线朝 +x / -x）
function wallX(k, mat, z0, z1, y0, y1, x, front, cell) {
  const nu = cell ? Math.max(1, Math.round((z1 - z0) / cell)) : 1;
  const nv = cell ? Math.max(1, Math.round((y1 - y0) / cell)) : 1;
  if (front) k.grid(mat, [x, y0, z1], [0, 0, -(z1 - z0)], [0, y1 - y0, 0], nu, nv);
  else k.grid(mat, [x, y0, z0], [0, 0, z1 - z0], [0, y1 - y0, 0], nu, nv);
}
// 竖直圆环面（法线朝 ±x），在 YZ 平面
function ringYZ(k, mat, cx, cy, cz, r0, r1, seg, nr, facing) {
  k.grid(mat, [0, 0, 0], [0, 0, 0], [0, 0, 0], seg, nr, {
    flip: facing < 0,
    uvFn: (a, b) => [a * TAU * r1, b * (r1 - r0)],
    posFn: (a, b) => {
      const th = a * TAU, r = r0 + (r1 - r0) * b;
      return [cx, cy + r * Math.sin(th), cz + r * Math.cos(th)];
    },
    normalFn: () => [facing, 0, 0]
  });
}

// ---------------- 小物件 ----------------
// 酒瓶：腹、肩、颈、口一体成型
function bottle(k, mat, x, z, base, h, seed) {
  const r = 0.030 + (seed % 4) * 0.005;
  const sh = 0.60 + ((seed * 3) % 5) * 0.04;
  k.lathe(mat, [x, 0, z], [
    [r, base], [r * 1.05, base + h * 0.34], [r * 0.64, base + h * sh],
    [r * 0.34, base + h * 0.80], [r * 0.34, base + h * 0.93], [r * 0.44, base + h * 0.97]
  ], 8);
}
// 玻璃杯（外壁 → 杯口 → 内壁 → 杯底）
function tumbler(k, x, z, base, h) {
  k.lathe('glass', [x, 0, z], [
    [0.030, base], [0.035, base + h * 0.5], [0.036, base + h], [0.032, base + h],
    [0.029, base + 0.006], [0.001, base + 0.005]
  ], 8);
}
// 马克杯
function mug(k, mat, x, z, base, h) {
  k.lathe(mat, [x, 0, z], [
    [0.040, base], [0.043, base + h * 0.5], [0.044, base + h], [0.038, base + h],
    [0.036, base + 0.008], [0.001, base + 0.006]
  ], 8);
  k.torus('ceramic', [x + 0.048, base + h * 0.55, z], 0.020, 0.006, 8, 4, { axis: 'z' });
}
// 盆栽：陶盆 + 土 + 主干 + 叶片
function plant(k, x, z, potR, potH, leafR, leafY, seed, base) {
  const y0 = base || 0;
  k.lathe('ceramic', [x, 0, z], [
    [potR * 0.62, y0], [potR * 0.68, y0 + potH * 0.1], [potR * 0.95, y0 + potH * 0.82],
    [potR, y0 + potH], [potR * 0.86, y0 + potH], [potR * 0.82, y0 + potH * 0.86]
  ], 12);
  k.ring('soil', x, y0 + potH - 0.03, z, potR * 0.1, potR * 0.84, 0, TAU, 12, 1);
  k.tube('woodDark', [[x, y0 + potH - 0.05, z], [x + 0.02, y0 + leafY - 0.35, z - 0.01]], 0.022, 5);
  const n = 5;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (seed % 7) * 0.4;
    const hy = y0 + leafY - 0.28 + (i % 3) * 0.20;
    const rr = leafR * (0.60 + ((i * 5) % 4) * 0.13);
    const px = x + Math.cos(a) * leafR * 0.52;
    const pz = z + Math.sin(a) * leafR * 0.52;
    k.tube('plant', [[x, hy - 0.18, z], [px, hy, pz]], 0.010, 4);
    k.sphere('plant', [px, hy + 0.04, pz], rr, 7, 5, { sy: 0.24 });
  }
}
// 一排书（沿 z 排列，厚度方向在 x）
function bookRow(k, z0, x, y, n, depth, mats) {
  let z = z0;
  for (let i = 0; i < n; i++) {
    const w = 0.032 + ((i * 3) % 4) * 0.015;
    const hgt = 0.17 + ((i * 7) % 5) * 0.024;
    rb(k, mats[i % mats.length], [x, y + hgt / 2, z + w / 2], [depth / 2, hgt / 2, w / 2], 0, { bevel: 0.006 });
    z += w + 0.005;
  }
}
// 墙上装饰画：外框 + 卡纸 + 画面
function picture(k, x, y, z, w, h, faceMat, dir, s) {
  if (dir === 'z') {
    rb(k, 'gold', [x, y, z + 0.03 * s], [w / 2, h / 2, 0.022], 0, { bevel: 0.012 });
    rb(k, 'inlay', [x, y, z + 0.05 * s], [w / 2 - 0.05, h / 2 - 0.05, 0.008], 0, { bevel: 0.004 });
    rb(k, faceMat, [x, y, z + 0.058 * s], [w / 2 - 0.12, h / 2 - 0.12, 0.006], 0, { bevel: 0.003 });
  } else {
    rb(k, 'gold', [x + 0.03 * s, y, z], [0.022, h / 2, w / 2], 0, { bevel: 0.012 });
    rb(k, 'inlay', [x + 0.05 * s, y, z], [0.008, h / 2 - 0.05, w / 2 - 0.05], 0, { bevel: 0.004 });
    rb(k, faceMat, [x + 0.058 * s, y, z], [0.006, h / 2 - 0.12, w / 2 - 0.12], 0, { bevel: 0.003 });
  }
}
// 吊灯
function pendant(k, x, z, yTop, drop, shadeR) {
  k.tube('metalDark', [[x, yTop, z], [x, yTop - drop + 0.26, z]], 0.011, 5);
  k.lathe('copper', [x, 0, z], [
    [shadeR, yTop - drop], [shadeR * 0.22, yTop - drop + 0.20], [0.055, yTop - drop + 0.26], [0.050, yTop - drop + 0.27]
  ], 14);
  k.ring('eWhite', x, yTop - drop + 0.004, z, 0.03, shadeR * 0.94, 0, TAU, 14, 1, { up: false });
}
// 沙发一段：脚垫 / 底座 / 坐垫 / 靠背 / 靠垫 / 扶手 / 卷边
function sofa(k, cx, cz, yaw, L, seatMat, trimMat) {
  const R = rotMatY(yaw);
  const at = (v) => { const w = rotVec(R, v); return [cx + w[0], v[1], cz + w[2]]; };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    rb(k, 'metalDark', at([sx * (L / 2 - 0.14), 0.035, sz * 0.32]), [0.038, 0.035, 0.038], yaw, { bevel: 0.010 });
  }
  rb(k, 'woodDark', at([0, 0.115, 0]), [L / 2 - 0.02, 0.05, 0.42], yaw, { bevel: 0.018 });
  const n = Math.max(2, Math.round(L / 0.95));
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + (L / n) * (i + 0.5);
    rb(k, seatMat, at([x, 0.275, 0.03]), [(L / n) * 0.45, 0.10, 0.40], yaw, { bevel: 0.055 });
  }
  rb(k, seatMat, at([0, 0.60, -0.37]), [L / 2 - 0.03, 0.28, 0.11], yaw, { bevel: 0.05, cell: 0.8 });
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + (L / n) * (i + 0.5);
    rb(k, trimMat, at([x, 0.63, -0.27]), [(L / n) * 0.40, 0.22, 0.05], yaw, { bevel: 0.04 });
  }
  rb(k, 'woodDark', at([0, 0.52, -0.46]), [L / 2, 0.30, 0.03], yaw, { bevel: 0.010 });
  for (const sx of [-1, 1]) {
    rb(k, seatMat, at([sx * (L / 2 - 0.10), 0.44, 0.0]), [0.095, 0.21, 0.45], yaw, { bevel: 0.055 });
    rb(k, trimMat, at([sx * (L / 2 - 0.10), 0.645, 0.0]), [0.085, 0.035, 0.43], yaw, { bevel: 0.028 });
  }
}
// 抱枕
function pillow(k, x, y, z, yaw, w, h, mat) {
  rb(k, mat, [x, y, z], [w, h, 0.085], yaw, { bevel: 0.055 });
}
// 吧椅
function stool(k, x, z) {
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const dx = Math.cos(a) * 0.155, dz = Math.sin(a) * 0.155;
    k.tube('metalDark', [[x + dx * 1.12, 0.01, z + dz * 1.12], [x + dx, 0.70, z + dz]], 0.017, 5);
  }
  k.ring('metalDark', x, 0.24, z, 0.145, 0.165, 0, TAU, 12, 1);
  k.lathe('leather', [x, 0, z], [
    [0.175, 0.70], [0.195, 0.72], [0.198, 0.76], [0.180, 0.785], [0.001, 0.79]
  ], 12);
}

// ================================================================
export function build() {
  const k = new MeshKit();
  const R = ROOM, W = R.x1 - R.x0, D = R.z1 - R.z0, H = R.h;

  // ---------------- 地面 ----------------
  // 必须是 'wood' 部件的第一个几何（DEBUG_FLOOR 依赖它）
  k.grid('wood', [R.x0, 0, R.z1], [W, 0, 0], [0, 0, -D], 40, 30);
  // 四周石材镶边
  flatUp(k, 'inlay', R.x0, R.z0, R.x0 + 0.34, R.z1, 0.006, 0.6);
  flatUp(k, 'inlay', R.x1 - 0.34, R.z0, R.x1, R.z1, 0.006, 0.6);
  flatUp(k, 'inlay', R.x0, R.z0, R.x1, R.z0 + 0.34, 0.006, 0.6);
  // 厨房区瓷砖
  flatUp(k, 'tileLight', 1.30, -8.66, 11.70, -7.30, 0.009, 0.6);
  // 电梯厅石材
  flatUp(k, 'marble', 10.10, -1.90, R.x1, 2.10, 0.010, 0.6);
  // 沙发区地毯
  k.extrude('rugWool', [
    [-11.90, 3.45], [-6.55, 3.45], [-6.30, 3.70], [-6.30, 8.25], [-6.55, 8.42],
    [-11.65, 8.42], [-11.92, 8.15], [-11.92, 3.72]
  ], 0.012, 0.026, { smooth: 0.6 });
  // 书房小地毯
  k.extrude('rugWool', [
    [9.10, 4.05], [11.60, 4.05], [11.60, 7.40], [9.10, 7.40]
  ], 0.012, 0.024, { smooth: 0.6 });

  // ---------------- 天花 ----------------
  k.grid('panelLight', [R.x0, H, R.z0], [W, 0, 0], [0, 0, D], 27, 20);
  flatDown(k, 'panelLight', -7.2, -5.0, 7.2, 5.0, H - 0.09, 0.9);   // 中央吊顶用浅色板：金属度高的深色板在室内只会读成一块黑洞
  // 暗藏灯带
  flatDown(k, 'eStrip', -11.6, -8.6, -11.2, 8.6, H - 0.16, 0.9);
  flatDown(k, 'eStrip', 11.2, -8.6, 11.6, 8.6, H - 0.16, 0.9);
  flatDown(k, 'eStrip', -11.6, -8.6, 11.6, -8.2, H - 0.16, 0.9);
  flatDown(k, 'eStrip', -7.25, -5.05, 7.25, -4.85, H - 0.115, 0.9);
  flatDown(k, 'eStrip', -7.25, 4.85, 7.25, 5.05, H - 0.115, 0.9);
  flatDown(k, 'eStrip', -7.25, -5.05, -7.05, 5.05, H - 0.115, 0.9);
  flatDown(k, 'eStrip', 7.05, -5.05, 7.25, 5.05, H - 0.115, 0.9);

  // ---------------- 墙 ----------------
  wallZ(k, 'panelLight', R.x0, R.x1, 0, H, R.z0, true, 0.6);
  wallX(k, 'panelLight', R.z0, R.z1, 0, H, R.x0, true, 0.6);
  wallX(k, 'panelLight', R.z0, ELEV.z0, 0, H, R.x1, false, 0.6);
  wallX(k, 'panelLight', ELEV.z1, R.z1, 0, H, R.x1, false, 0.6);
  wallX(k, 'panelLight', ELEV.z0, ELEV.z1, ELEV.h, H, R.x1, false, 0.6);
  // 吧台背景石墙
  wallZ(k, 'wallStone', BAR.x0 - 0.30, BAR.x1 + 0.30, 0, 4.05, R.z0 + 0.012, true, 0.6);
  // 墙脚线
  rb(k, 'woodDark', [R.x0 + 0.03, 0.05, 0], [0.03, 0.05, D / 2], 0, { bevel: 0.012 });
  rb(k, 'woodDark', [R.x1 - 0.03, 0.05, 0], [0.03, 0.05, D / 2], 0, { bevel: 0.012 });
  rb(k, 'woodDark', [0, 0.05, R.z0 + 0.03], [W / 2, 0.05, 0.03], 0, { bevel: 0.012 });
  // 墙面分缝
  rb(k, 'panelDark', [-6.0, 2.02, R.z0 + 0.02], [6.0, 0.018, 0.02], 0, { bevel: 0.006 });
  rb(k, 'panelDark', [R.x0 + 0.02, 2.02, 0], [0.02, 0.018, 8.0], 0, { bevel: 0.006 });

  // ---------------- 南侧落地玻璃幕墙 ----------------
  const GLZ = R.z1;
  for (let i = 0; i < 16; i++) {
    wallZ(k, 'glass', R.x0 + i * 1.5, R.x0 + (i + 1) * 1.5, 0.14, 4.06, GLZ, false, 0);
  }
  for (let i = 0; i <= 16; i++) {
    rb(k, 'metalDark', [R.x0 + i * 1.5, 2.10, GLZ - 0.02], [0.045, 2.10, 0.11], 0, { bevel: 0.016 });
  }
  rb(k, 'metalDark', [0, 0.07, GLZ - 0.02], [W / 2, 0.07, 0.12], 0, { bevel: 0.018 });
  rb(k, 'metalDark', [0, 2.10, GLZ - 0.02], [W / 2, 0.055, 0.10], 0, { bevel: 0.016 });
  rb(k, 'metalDark', [0, 4.14, GLZ - 0.02], [W / 2, 0.10, 0.13], 0, { bevel: 0.020 });
  wallZ(k, 'panelLight', R.x0, R.x1, 4.24, H, GLZ, false, 0.6);
  // 窗帘
  for (const cx of [-10.9, 10.9]) {
    const x0 = cx - 0.72, x1 = cx + 0.72;
    k.grid('fabricLight', [x0, 0.02, GLZ - 0.18], [0, 4.30, 0], [x1 - x0, 0, 0], 6, 9, {
      posFn: (a, b) => [x0 + (x1 - x0) * b, 0.02 + 4.30 * a, GLZ - 0.18 + 0.055 * Math.sin(b * 9 * Math.PI)],
      normalFn: (a, b) => {
        const nx = 0.055 * 9 * Math.PI * Math.cos(b * 9 * Math.PI);
        const l = Math.hypot(nx, x1 - x0);
        return [nx / l, 0, -(x1 - x0) / l];
      }
    });
    rb(k, 'metalDark', [cx, 4.40, GLZ - 0.18], [0.80, 0.022, 0.035], 0, { bevel: 0.008 });
  }

  // ---------------- 电梯 ----------------
  const EZ = (ELEV.z0 + ELEV.z1) / 2;
  rb(k, 'metalDark', [R.x1 - 0.06, ELEV.h / 2, ELEV.z0 - 0.09], [0.06, ELEV.h / 2 + 0.09, 0.09], 0, { bevel: 0.016 });
  rb(k, 'metalDark', [R.x1 - 0.06, ELEV.h / 2, ELEV.z1 + 0.09], [0.06, ELEV.h / 2 + 0.09, 0.09], 0, { bevel: 0.016 });
  rb(k, 'metalDark', [R.x1 - 0.06, ELEV.h + 0.09, EZ], [0.06, 0.09, (ELEV.z1 - ELEV.z0) / 2 + 0.18], 0, { bevel: 0.016 });
  rb(k, 'chrome', [R.x1 - 0.14, ELEV.h + 0.02, EZ], [0.03, 0.025, (ELEV.z1 - ELEV.z0) / 2 + 0.10], 0, { bevel: 0.008 });
  for (const s of [-1, 1]) {
    rb(k, 'metal', [R.x1 - 0.13, ELEV.h / 2, EZ + s * 0.755], [0.035, ELEV.h / 2 - 0.04, 0.75], 0, { bevel: 0.010, cell: 0.7 });
    rb(k, 'metalDark', [R.x1 - 0.165, ELEV.h / 2, EZ + s * 0.755], [0.012, ELEV.h / 2 - 0.10, 0.02], 0, { bevel: 0.005 });
  }
  rb(k, 'metalDark', [R.x1 - 0.175, ELEV.h / 2, EZ], [0.012, ELEV.h / 2 - 0.04, 0.022], 0, { bevel: 0.005 });
  rb(k, 'chrome', [R.x1 - 0.22, 0.012, EZ], [0.20, 0.012, 1.50], 0, { bevel: 0.006 });
  rb(k, 'plasticBlack', [R.x1 - 0.13, 1.15, ELEV.z1 + 0.42], [0.035, 0.20, 0.11], 0, { bevel: 0.012 });
  rb(k, 'eCyan', [R.x1 - 0.17, 1.20, ELEV.z1 + 0.42], [0.008, 0.035, 0.035], 0, { bevel: 0.004 });
  rb(k, 'eCyan', [R.x1 - 0.17, 1.08, ELEV.z1 + 0.42], [0.008, 0.035, 0.035], 0, { bevel: 0.004 });

  // ---------------- 吧台 ----------------
  const BCX = (BAR.x0 + BAR.x1) / 2, BHW = (BAR.x1 - BAR.x0) / 2;
  const BCZ = (BAR.zF + BAR.zB) / 2, BD = (BAR.zB - BAR.zF) / 2;
  rb(k, 'woodDark', [BCX, 0.50, BCZ], [BHW, 0.50, BD], 0, { bevel: 0.030 });
  for (let x = BAR.x0 + 0.22; x < BAR.x1 - 0.12; x += 0.38) {
    k.cyl('woodDark', x, BAR.zF + 0.005, 0.08, 1.00, 0.048, 8, { a0: 0, a1: Math.PI });
  }
  rb(k, 'gold', [BCX, 1.045, BAR.zF + 0.02], [BHW, 0.012, 0.018], 0, { bevel: 0.005 });
  rb(k, 'gold', [BCX, 0.12, BAR.zF + 0.02], [BHW, 0.012, 0.018], 0, { bevel: 0.005 });
  rb(k, 'marble', [BCX, 1.085, BCZ - 0.02], [BHW + 0.06, 0.028, BD + 0.06], 0, { bevel: 0.010 });
  // 脚踏杆
  k.tube('chrome', [[BAR.x0 + 0.3, 0.23, BAR.zF + 0.40], [BAR.x1 - 0.3, 0.23, BAR.zF + 0.40]], 0.022, 7);
  for (const x of [BAR.x0 + 0.5, BCX, BAR.x1 - 0.5]) {
    k.tube('chrome', [[x, 0.23, BAR.zF + 0.06], [x, 0.23, BAR.zF + 0.40]], 0.014, 5);
  }
  // 背后酒架（挂墙，层板在台面之上）
  const BKR = 0.11;                       // 酒架深度中心 z = -8.89
  for (const x of [BAR.x0 + 0.35, BAR.x0 + 2.3, BAR.x0 + 4.25, BAR.x1 - 0.35]) {
    rb(k, 'metalDark', [x, 2.05, -8.89], [0.035, 1.30, BKR], 0, { bevel: 0.012 });
  }
  for (const y of [1.25, 1.80, 2.35]) {
    rb(k, 'woodDark', [BCX, y, -8.89], [BHW - 0.28, 0.022, BKR], 0, { bevel: 0.008 });
    rb(k, 'eWarm', [BCX, y + 0.042, -8.86], [BHW - 0.34, 0.006, 0.04], 0, { bevel: 0.002 });
  }
  rb(k, 'woodDark', [BCX, 2.92, -8.89], [BHW - 0.20, 0.03, BKR + 0.02], 0, { bevel: 0.010 });
  // 酒架上的瓶子
  let bs = 0;
  for (const y of [1.272, 1.822]) {
    for (let x = BAR.x0 + 0.60; x < BAR.x1 - 0.55; x += 0.30) {
      if ((bs % 6) === 4) { bs++; continue; }
      bottle(k, (bs % 3 === 0) ? 'bottleAmber' : 'bottleGreen', x, -8.89, y, 0.23 + (bs % 4) * 0.03, bs);
      bs++;
    }
  }
  for (let x = BAR.x0 + 0.62; x < BAR.x0 + 2.4; x += 0.30) {
    bottle(k, (bs % 3 === 0) ? 'bottleAmber' : 'bottleGreen', x, -8.89, 2.372, 0.22 + (bs % 3) * 0.03, bs);
    bs++;
  }
  // 台面上的瓶子 / 杯 / 冰桶
  bottle(k, 'bottleAmber', -10.30, -8.50, 1.113, 0.30, 1);
  bottle(k, 'bottleGreen', -10.05, -8.56, 1.113, 0.26, 2);
  bottle(k, 'bottleAmber', -9.82, -8.46, 1.113, 0.32, 3);
  tumbler(k, -9.35, -8.50, 1.113, 0.13);
  tumbler(k, -9.12, -8.58, 1.113, 0.13);
  tumbler(k, -8.92, -8.48, 1.113, 0.13);
  mug(k, 'ceramic', -6.30, -8.52, 1.113, 0.11);
  k.lathe('chrome', [-5.55, 0, -8.52], [
    [0.075, 1.113], [0.115, 1.16], [0.135, 1.30], [0.128, 1.30], [0.108, 1.17], [0.070, 1.12]
  ], 12);
  k.ring('chrome', -5.55, 1.302, -8.52, 0.10, 0.135, 0, TAU, 12, 1);
  bottle(k, 'bottleGreen', -5.55, -8.52, 1.16, 0.22, 5);
  // 酒头塔
  rb(k, 'chrome', [-11.05, 1.38, -8.66], [0.07, 0.28, 0.07], 0, { bevel: 0.014 });
  rb(k, 'metalDark', [-11.05, 1.16, -8.66], [0.12, 0.03, 0.12], 0, { bevel: 0.010 });
  for (let i = 0; i < 3; i++) {
    const x = -11.05 + (i - 1) * 0.10;
    k.tube('chrome', [[x, 1.62, -8.66], [x, 1.44, -8.66], [x, 1.38, -8.54]], 0.012, 5);
    rb(k, 'copper', [x, 1.56, -8.66], [0.014, 0.06, 0.014], 0, { bevel: 0.005 });
  }
  // 吧台角小几 + 老式传呼机
  rb(k, 'woodDark', [-4.15, 0.90, -8.58], [0.26, 0.025, 0.26], 0, { bevel: 0.010 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    rb(k, 'metalDark', [-4.15 + sx * 0.20, 0.44, -8.58 + sz * 0.20], [0.016, 0.44, 0.016], 0, { bevel: 0.005 });
  }
  rb(k, 'plasticBlack', [-4.15, 0.955, -8.58], [0.075, 0.028, 0.11], 0, { bevel: 0.008 });
  rb(k, 'eWarm', [-4.15, 0.985, -8.64], [0.048, 0.004, 0.020], 0, { bevel: 0.002 });
  for (let i = 0; i < 3; i++) {
    rb(k, 'metalDark', [-4.19 + i * 0.04, 0.925, -8.48], [0.012, 0.006, 0.012], 0, { bevel: 0.003 });
  }
  // 吧椅
  for (const x of [-10.9, -9.5, -8.1, -6.7]) stool(k, x, -7.70);
  // 吧台吊灯
  for (const x of [-10.4, -8.6, -6.8]) pendant(k, x, -8.10, H, 1.35, 0.30);
  // 吧台上方几何徽记（纯几何，非官方标志）
  rb(k, 'woodDark', [-11.05, 3.42, -8.94], [0.40, 0.40, 0.025], 0, { bevel: 0.014 });
  k.ringXY('gold', -11.05, 3.42, -8.90, 0.28, 0.34, 0, TAU, 26, 1);
  k.ringXY('eCyan', -11.05, 3.42, -8.89, 0.13, 0.16, 0, TAU, 22, 1);
  for (let i = 0; i < 3; i++) {
    rb(k, 'gold', [-11.05 + (i - 1) * 0.10, 3.42, -8.89], [0.017, 0.095, 0.012], 0, { bevel: 0.004 });
  }

  // ---------------- 厨房 ----------------
  const KCX = (KIT.x0 + KIT.x1) / 2, KHW = (KIT.x1 - KIT.x0) / 2;
  const KCZ = (KIT.zF + KIT.zB) / 2, KD = (KIT.zB - KIT.zF) / 2;
  rb(k, 'panelDark', [KCX, 0.44, KCZ], [KHW, 0.44, KD], 0, { bevel: 0.020 });
  for (let i = 0; i < 6; i++) {
    const x = KIT.x0 + 0.66 + i * 1.30;
    rb(k, 'panelDark', [x, 0.45, KIT.zF + 0.012], [0.61, 0.40, 0.014], 0, { bevel: 0.008 });
    k.tube('chrome', [[x - 0.20, 0.78, KIT.zF + 0.035], [x + 0.20, 0.78, KIT.zF + 0.035]], 0.010, 5);
  }
  rb(k, 'marble', [KCX, 0.905, KCZ], [KHW + 0.05, 0.028, KD + 0.05], 0, { bevel: 0.010 });
  wallZ(k, 'tileLight', KIT.x0 - 0.05, KIT.x1 + 0.05, 0.93, 1.52, -8.93, true, 0.5);
  // 水槽
  rb(k, 'metal', [3.85, 0.86, -8.62], [0.32, 0.10, 0.22], 0, { bevel: 0.020 });
  rb(k, 'chrome', [3.85, 0.955, -8.62], [0.34, 0.008, 0.24], 0, { bevel: 0.004 });
  k.tube('chrome', [[3.85, 0.93, -8.86], [3.85, 1.22, -8.86], [3.85, 1.26, -8.70], [3.85, 1.10, -8.66]], 0.016, 6);
  rb(k, 'chrome', [3.85, 0.96, -8.88], [0.045, 0.02, 0.022], 0, { bevel: 0.006 });
  // 灶台 + 锅
  rb(k, 'plasticBlack', [6.45, 0.945, -8.60], [0.38, 0.012, 0.26], 0, { bevel: 0.006 });
  for (const dx of [-0.19, 0.19]) for (const dz of [-0.13, 0.13]) {
    k.ring('metal', 6.45 + dx, 0.960, -8.60 + dz, 0.055, 0.085, 0, TAU, 12, 1);
  }
  k.lathe('metal', [6.26, 0, -8.47], [
    [0.105, 0.960], [0.125, 1.00], [0.132, 1.14], [0.126, 1.14], [0.100, 1.005], [0.001, 0.985]
  ], 12);
  k.tube('metalDark', [[6.38, 1.12, -8.47], [6.70, 1.16, -8.47]], 0.014, 5);
  // 抽油烟机
  k.lathe('metal', [6.45, 0, -8.60], [
    [0.46, 1.62], [0.19, 2.14], [0.165, 2.14], [0.42, 1.62]
  ], 16);
  k.cyl('metal', 6.45, -8.60, 2.14, H - 0.05, 0.16, 12);
  // 吊柜
  rb(k, 'panelLight', [3.10, 1.94, -8.78], [1.30, 0.40, 0.19], 0, { bevel: 0.014 });
  rb(k, 'panelLight', [4.90, 1.94, -8.78], [0.42, 0.40, 0.19], 0, { bevel: 0.014 });
  for (const x of [2.45, 3.30, 4.90]) {
    k.tube('chrome', [[x - 0.18, 1.60, -8.60], [x + 0.18, 1.60, -8.60]], 0.010, 5);
  }
  rb(k, 'eCyan', [3.10, 1.535, -8.64], [1.24, 0.006, 0.05], 0, { bevel: 0.002 });
  // 开架 + 罐子
  rb(k, 'woodDark', [6.45, 1.72, -8.84], [1.30, 0.022, 0.14], 0, { bevel: 0.008 });
  for (let i = 0; i < 6; i++) {
    k.lathe('ceramic', [5.35 + i * 0.42, 0, -8.84], [
      [0.055, 1.742], [0.062, 1.78], [0.058, 1.88], [0.050, 1.90], [0.001, 1.905]
    ], 8);
  }
  bottle(k, 'bottleAmber', 5.05, -8.84, 1.742, 0.26, 8);
  bottle(k, 'bottleGreen', 7.95, -8.84, 1.742, 0.24, 9);
  // 台面小物
  rb(k, 'wood', [2.20, 0.945, -8.55], [0.24, 0.012, 0.16], 0.12, { bevel: 0.008 });
  rb(k, 'plasticBlack', [8.95, 1.08, -8.58], [0.17, 0.18, 0.14], 0, { bevel: 0.020 });
  rb(k, 'metal', [8.95, 1.20, -8.44], [0.10, 0.03, 0.03], 0, { bevel: 0.008 });
  rb(k, 'eCyan', [8.95, 1.14, -8.43], [0.06, 0.02, 0.006], 0, { bevel: 0.003 });
  k.lathe('chrome', [8.20, 0, -8.55], [
    [0.085, 0.933], [0.095, 0.99], [0.070, 1.10], [0.052, 1.14], [0.048, 1.16]
  ], 10);
  k.tube('metalDark', [[8.20, 1.15, -8.55], [8.34, 1.20, -8.52]], 0.010, 4);
  for (let i = 0; i < 3; i++) {
    k.lathe('ceramic', [2.85 + i * 0.16, 0, -8.88], [
      [0.035, 0.933], [0.040, 0.98], [0.036, 1.05], [0.030, 1.065]
    ], 8);
  }
  mug(k, 'ceramic', 7.20, -8.52, 0.933, 0.10);
  plant(k, 1.85, -8.56, 0.15, 0.22, 0.26, 0.74, 11, 0.933);
  // 冰箱
  const FCX = (FRIDGE.x0 + FRIDGE.x1) / 2;
  rb(k, 'metal', [FCX, FRIDGE.top / 2, (FRIDGE.zF + FRIDGE.zB) / 2], [(FRIDGE.x1 - FRIDGE.x0) / 2, FRIDGE.top / 2, (FRIDGE.zB - FRIDGE.zF) / 2], 0, { bevel: 0.030 });
  rb(k, 'metalDark', [FCX, 1.24, FRIDGE.zF + 0.004], [0.95, 0.010, 0.012], 0, { bevel: 0.004 });
  rb(k, 'metalDark', [FCX, 0.02, FRIDGE.zF + 0.004], [0.95, 0.012, 0.012], 0, { bevel: 0.004 });
  k.tube('chrome', [[FCX + 0.80, 1.30, FRIDGE.zF + 0.05], [FCX + 0.80, 1.30, FRIDGE.zF + 0.12]], 0.018, 6);
  k.tube('chrome', [[FCX + 0.80, 0.72, FRIDGE.zF + 0.05], [FCX + 0.80, 0.72, FRIDGE.zF + 0.12]], 0.018, 6);
  rb(k, 'plasticWhite', [FCX - 0.30, 1.52, FRIDGE.zF + 0.012], [0.055, 0.055, 0.006], 0.05, { bevel: 0.003 });
  rb(k, 'plasticRed', [FCX - 0.06, 1.40, FRIDGE.zF + 0.012], [0.045, 0.045, 0.006], -0.08, { bevel: 0.003 });
  rb(k, 'plasticBlue', [FCX + 0.16, 1.56, FRIDGE.zF + 0.012], [0.050, 0.050, 0.006], 0.10, { bevel: 0.003 });
  rb(k, 'plasticWhite', [FCX + 0.02, 1.66, FRIDGE.zF + 0.012], [0.040, 0.040, 0.006], 0.03, { bevel: 0.003 });
  pendant(k, 4.90, -8.05, H, 1.90, 0.24);
  pendant(k, 8.60, -8.05, H, 1.90, 0.24);

  // ---------------- 沙发区 ----------------
  sofa(k, SOFA_W.x, SOFA_W.z, SOFA_W.yaw, SOFA_W.len, 'fabric', 'fabricLight');
  sofa(k, SOFA_S.x, SOFA_S.z, SOFA_S.yaw, SOFA_S.len, 'fabric', 'fabricLight');
  pillow(k, -11.05, 0.55, 4.55, 0.35, 0.17, 0.17, 'leatherTan');
  pillow(k, -11.05, 0.55, 6.55, -0.25, 0.16, 0.16, 'plasticRed');
  pillow(k, -9.10, 0.55, 8.00, 0.2, 0.16, 0.16, 'leatherTan');
  pillow(k, -8.35, 0.55, 8.00, -0.3, 0.15, 0.15, 'plasticBlue');
  rb(k, 'fabricLight', [-11.30, 0.47, 7.10], [0.22, 0.05, 0.30], 0.1, { bevel: 0.02 });
  // 茶几
  rb(k, 'woodDark', [TABLE.x, TABLE.top - 0.015, TABLE.z], [TABLE.w / 2, 0.025, TABLE.d / 2], 0, { bevel: 0.012 });
  rb(k, 'marble', [TABLE.x, TABLE.top + 0.012, TABLE.z], [TABLE.w / 2 - 0.06, 0.010, TABLE.d / 2 - 0.05], 0, { bevel: 0.006 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    rb(k, 'metalDark', [TABLE.x + sx * (TABLE.w / 2 - 0.12), 0.19, TABLE.z + sz * (TABLE.d / 2 - 0.10)], [0.018, 0.19, 0.018], 0, { bevel: 0.005 });
  }
  rb(k, 'woodDark', [TABLE.x, 0.14, TABLE.z], [TABLE.w / 2 - 0.14, 0.014, 0.03], 0, { bevel: 0.005 });
  // 没打完的牌
  for (let i = 0; i < 5; i++) {
    rb(k, 'plasticWhite', [TABLE.x - 0.36 + i * 0.17, TABLE.top + 0.028, TABLE.z - 0.10 + (i % 2) * 0.05], [0.032, 0.004, 0.046], 0.2 * i, { bevel: 0.002 });
  }
  rb(k, 'plasticRed', [TABLE.x + 0.42, TABLE.top + 0.026, TABLE.z + 0.12], [0.055, 0.012, 0.055], 0, { bevel: 0.008 });
  rb(k, 'plasticBlue', [TABLE.x + 0.42, TABLE.top + 0.044, TABLE.z + 0.12], [0.055, 0.010, 0.055], 0.3, { bevel: 0.006 });
  // 靠在茶几东侧的圆盾（同心圆几何，不含徽记）
  const SHX2 = TABLE.x + TABLE.w / 2 + 0.10;
  ringYZ(k, 'metal', SHX2, 0.44, TABLE.z, 0.001, 0.36, 26, 1, 1);
  ringYZ(k, 'metalDark', SHX2 - 0.012, 0.44, TABLE.z, 0.16, 0.30, 24, 1, 1);
  ringYZ(k, 'chrome', SHX2 - 0.020, 0.44, TABLE.z, 0.001, 0.10, 18, 1, 1);
  ringYZ(k, 'metalDark', SHX2 - 0.024, 0.44, TABLE.z, 0.001, 0.045, 14, 1, 1);
  rb(k, 'metalDark', [SHX2 - 0.035, 0.44, TABLE.z], [0.035, 0.355, 0.355], 0, { bevel: 0.02 });
  // 落地灯
  k.lathe('metalDark', [-5.55, 0, 3.10], [
    [0.20, 0], [0.20, 0.03], [0.03, 0.05], [0.022, 1.42], [0.020, 1.45]
  ], 10);
  k.lathe('eWarm', [-5.55, 0, 3.10], [
    [0.26, 1.42], [0.19, 1.78], [0.185, 1.78], [0.255, 1.42]
  ], 14);
  k.ring('eWarm', -5.55, 1.424, 3.10, 0.03, 0.255, 0, TAU, 14, 1, { up: false });
  // 书架（西墙）
  const SHZ0 = SHELF.z0, SHZ1 = SHELF.z1, SHM = (SHZ0 + SHZ1) / 2, SHL = (SHZ1 - SHZ0) / 2;
  rb(k, 'woodDark', [SHELF.x - 0.20, SHELF.h / 2, SHM], [0.02, SHELF.h / 2, SHL], 0, { bevel: 0.010 });
  rb(k, 'woodDark', [SHELF.x, 0.06, SHM], [0.19, 0.06, SHL], 0, { bevel: 0.010 });
  rb(k, 'woodDark', [SHELF.x, SHELF.h, SHM], [0.19, 0.03, SHL], 0, { bevel: 0.010 });
  for (const z of [SHZ0, SHM, SHZ1]) {
    rb(k, 'woodDark', [SHELF.x, SHELF.h / 2, z], [0.19, SHELF.h / 2, 0.025], 0, { bevel: 0.008 });
  }
  const shelfY = [0.12, 0.58, 1.04, 1.50, 1.94];
  for (const y of shelfY) {
    rb(k, 'woodDark', [SHELF.x, y, SHM], [0.19, 0.018, SHL - 0.03], 0, { bevel: 0.006 });
  }
  const bookMats = ['plasticBlue', 'plasticRed', 'leatherTan', 'woodDark', 'bottleGreen'];
  bookRow(k, SHZ0 + 0.10, SHELF.x, shelfY[1] + 0.018, 6, 0.16, bookMats);
  bookRow(k, SHZ0 + 0.95, SHELF.x, shelfY[1] + 0.018, 5, 0.16, bookMats);
  bookRow(k, SHZ0 + 0.10, SHELF.x, shelfY[2] + 0.018, 5, 0.16, bookMats);
  bookRow(k, SHZ0 + 0.90, SHELF.x, shelfY[2] + 0.018, 6, 0.16, bookMats);
  bookRow(k, SHZ0 + 0.10, SHELF.x, shelfY[3] + 0.018, 5, 0.16, bookMats);
  // 书架上的蓝色发光方块
  rb(k, 'eCyan', [SHELF.x, 1.11, SHZ0 + 0.55], [0.052, 0.052, 0.052], 0.35, { bevel: 0.010 });
  rb(k, 'metalDark', [SHELF.x, 1.036, SHZ0 + 0.55], [0.07, 0.012, 0.07], 0, { bevel: 0.005 });
  // 书架摆件
  k.lathe('ceramic', [SHELF.x, 0, SHZ1 - 0.28], [
    [0.06, 1.558], [0.075, 1.62], [0.055, 1.74], [0.030, 1.80]
  ], 10);
  rb(k, 'gold', [SHELF.x, 1.66, SHZ0 + 1.75], [0.05, 0.05, 0.05], 0.4, { bevel: 0.010 });
  // 边几 + 台灯
  rb(k, 'woodDark', [-5.30, 0.50, 6.60], [0.26, 0.022, 0.26], 0, { bevel: 0.010 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    rb(k, 'metalDark', [-5.30 + sx * 0.20, 0.24, 6.60 + sz * 0.20], [0.014, 0.24, 0.014], 0, { bevel: 0.004 });
  }
  k.lathe('metalDark', [-5.30, 0, 6.60], [[0.075, 0.522], [0.020, 0.58], [0.016, 0.80]], 8);
  k.lathe('eWarm', [-5.30, 0, 6.60], [[0.155, 0.80], [0.10, 0.97], [0.095, 0.97], [0.150, 0.80]], 12);
  k.ring('eWarm', -5.30, 0.804, 6.60, 0.02, 0.15, 0, TAU, 12, 1, { up: false });
  // 绿植
  plant(k, -3.05, 7.30, 0.30, 0.44, 0.52, 1.35, 3);
  plant(k, -6.90, 8.70, 0.24, 0.36, 0.40, 1.05, 5);
  plant(k, 11.00, 8.10, 0.34, 0.50, 0.58, 1.50, 7);
  plant(k, 11.70, 4.10, 0.16, 0.24, 0.26, 0.72, 13, 2.02);

  // ---------------- 举锤台 ----------------
  k.lathe('metalDark', [HAMMER.x, 0, HAMMER.z], [
    [0.38, 0], [0.38, 0.05], [0.30, 0.09], [0.16, 0.30], [0.145, 0.35]
  ], 16);
  k.cyl('marble', HAMMER.x, HAMMER.z, 0.345, 0.425, 0.60, 36);
  k.ring('metalDark', HAMMER.x, 0.428, HAMMER.z, 0.545, 0.605, 0, TAU, 36, 1);
  k.ring('eCyan', HAMMER.x, 0.432, HAMMER.z, 0.34, 0.375, 0, TAU, 32, 1);
  k.ring('eCyan', HAMMER.x, 0.014, HAMMER.z, 0.78, 0.845, 0, TAU, 40, 1);
  k.cyl('leather', HAMMER.x, HAMMER.z, 0.425, 0.452, 0.17, 16);

  // ---------------- 东南书角 ----------------
  rb(k, 'woodDark', [DESK.x, DESK.top - 0.02, DESK.z], [DESK.w / 2, 0.020, DESK.d / 2], 0, { bevel: 0.010 });
  for (const sz of [-1, 1]) {
    rb(k, 'metalDark', [DESK.x - 0.30, 0.37, DESK.z + sz * (DESK.d / 2 - 0.12)], [0.025, 0.37, 0.025], 0, { bevel: 0.006 });
    rb(k, 'metalDark', [DESK.x + 0.30, 0.37, DESK.z + sz * (DESK.d / 2 - 0.12)], [0.025, 0.37, 0.025], 0, { bevel: 0.006 });
  }
  rb(k, 'metalDark', [DESK.x, 0.12, DESK.z], [0.02, 0.02, DESK.d / 2 - 0.14], 0, { bevel: 0.005 });
  for (const z of [5.30, 6.60]) {
    rb(k, 'metalDark', [11.45, 0.80, z], [0.10, 0.02, 0.14], 0, { bevel: 0.006 });
    rb(k, 'metalDark', [11.47, 0.98, z], [0.022, 0.17, 0.022], 0, { bevel: 0.006 });
  }
  rb(k, 'plasticBlack', [11.05, 0.755, 5.95], [0.10, 0.012, 0.22], 0, { bevel: 0.006 });
  rb(k, 'plasticBlack', [11.05, 0.765, 6.60], [0.05, 0.018, 0.035], 0, { bevel: 0.010 });
  rb(k, 'plasticWhite', [10.95, 0.746, 5.30], [0.14, 0.008, 0.10], 0.18, { bevel: 0.003 });
  mug(k, 'ceramic', 10.98, 6.30, 0.741, 0.10);
  // 转椅
  const CHX = 10.10, CHZ = 5.90;
  k.lathe('metalDark', [CHX, 0, CHZ], [[0.05, 0.06], [0.04, 0.40], [0.03, 0.44]], 8);
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5 + 0.4;
    k.tube('metalDark', [[CHX, 0.09, CHZ], [CHX + Math.cos(a) * 0.30, 0.05, CHZ + Math.sin(a) * 0.30]], 0.018, 4);
    k.sphere('plasticBlack', [CHX + Math.cos(a) * 0.32, 0.035, CHZ + Math.sin(a) * 0.32], 0.035, 6, 4);
  }
  rb(k, 'fabric', [CHX, 0.47, CHZ], [0.24, 0.045, 0.24], 0, { bevel: 0.030 });
  rb(k, 'fabric', [CHX + 0.22, 0.72, CHZ], [0.035, 0.26, 0.22], 0, { bevel: 0.030 });
  // 台灯
  k.lathe('metalDark', [11.55, 0, 4.75], [[0.10, 0.741], [0.018, 0.78], [0.014, 1.02]], 8);
  k.lathe('eWarm', [11.55, 0, 4.75], [[0.14, 1.00], [0.09, 1.14], [0.085, 1.14], [0.135, 1.00]], 10);
  k.ring('eWarm', 11.55, 1.004, 4.75, 0.02, 0.135, 0, TAU, 10, 1, { up: false });
  // 墙搁板 + 书
  rb(k, 'woodDark', [11.86, 2.02, 6.90], [0.13, 0.02, 0.80], 0, { bevel: 0.008 });
  bookRow(k, 6.30, 11.80, 2.04, 6, 0.13, bookMats);
  bookRow(k, 7.35, 11.80, 2.04, 5, 0.13, bookMats);

  // ---------------- 装饰画 ----------------
  picture(k, -3.75, 2.35, -8.95, 1.05, 1.42, 'plasticBlue', 'z', 1);
  picture(k, 0.95, 2.30, -8.95, 1.25, 0.95, 'bottleGreen', 'z', 1);
  picture(k, -11.95, 2.45, -4.20, 1.35, 0.95, 'plasticRed', 'x', 1);
  picture(k, 11.95, 2.45, 3.35, 1.10, 0.85, 'ceramic', 'x', -1);
  picture(k, -11.95, 2.40, 6.60, 0.95, 1.25, 'bottleAmber', 'x', 1);

  // ---------------- 屏幕 ----------------
  const screens = addScreens(k, [
    { c: [-1.40, 2.45, -8.86], w: 2.90, h: 1.62, ry: 0, kind: 'wave', title: 'TOWER FEED', lines: ['city uplink', 'perimeter stable'], color: [0.35, 0.78, 1.0] },
    { c: [-8.00, 3.30, -8.90], w: 1.05, h: 0.62, ry: 0, kind: 'list', title: 'BAR MENU', lines: ['aged bourbon', 'midnight soda', 'cold brew'], color: [1.0, 0.72, 0.32] },
    { c: [7.40, 2.05, -8.90], w: 0.95, h: 0.55, ry: 0, kind: 'bars', title: 'COOK LINE', lines: ['prep queue'], color: [0.45, 0.95, 0.70] },
    { c: [11.86, 1.78, -6.60], w: 0.66, h: 0.48, ry: -Math.PI / 2, kind: 'status', title: 'FLOOR', lines: ['lounge open'], color: [0.45, 0.85, 1.0] },
    { c: [11.86, 2.80, 0.10], w: 0.95, h: 0.34, ry: -Math.PI / 2, kind: 'status', title: 'LIFT', lines: ['L12'], color: [1.0, 0.80, 0.35] },
    { c: [11.86, 1.50, 2.25], w: 0.52, h: 0.78, ry: -Math.PI / 2, kind: 'map', title: 'DIR', lines: ['L12 lounge', 'L11 labs'], color: [0.40, 0.85, 1.0] },
    { c: [11.24, 1.32, 5.30], w: 1.12, h: 0.68, ry: -Math.PI / 2, kind: 'code', title: 'OPS', lines: ['> sync tower', '> 3 devices'], color: [0.45, 0.95, 0.72] },
    { c: [11.24, 1.28, 6.60], w: 0.86, h: 0.52, ry: -Math.PI / 2, kind: 'graph', title: 'LOAD', lines: ['reactor'], color: [0.45, 0.85, 1.0] },
    { c: [-11.40, 1.32, 1.40], w: 0.50, h: 0.34, ry: Math.PI / 2, kind: 'code', title: 'LOG', lines: ['> ok'], color: [0.45, 0.95, 0.72] },
    { c: [-11.86, 1.62, -6.20], w: 0.82, h: 0.52, ry: Math.PI / 2, kind: 'radar', title: 'SCAN', lines: ['perimeter'], color: [0.40, 0.85, 1.0] },
    { c: [-11.86, 1.66, -2.60], w: 0.62, h: 0.92, ry: Math.PI / 2, kind: 'schematic', title: 'GRID', lines: ['level 12', 'power 88%'], color: [0.55, 0.80, 1.0] },
    { c: [-7.85, TABLE.top + 0.030, 5.55], w: 0.24, h: 0.17, rx: -Math.PI / 2, kind: 'list', title: 'NOTES', lines: ['game night'], color: [0.45, 0.85, 1.0] }
  ]);
  // 屏幕边框（不悬空）
  const bezZ = (c, w, h) => rb(k, 'panelDark', [c[0], c[1], c[2]], [w / 2 + 0.03, h / 2 + 0.03, 0.014], 0, { bevel: 0.006 });
  const bezX = (c, w, h) => rb(k, 'panelDark', [c[0], c[1], c[2]], [0.014, h / 2 + 0.03, w / 2 + 0.03], 0, { bevel: 0.006 });
  bezZ([-1.40, 2.45, -8.88], 2.90, 1.62);
  bezZ([-8.00, 3.30, -8.92], 1.05, 0.62);
  bezZ([7.40, 2.05, -8.92], 0.95, 0.55);
  bezX([11.90, 1.78, -6.60], 0.66, 0.48);
  bezX([11.90, 2.80, 0.10], 0.95, 0.34);
  bezX([11.90, 1.50, 2.25], 0.52, 0.78);
  bezX([11.30, 1.32, 5.30], 1.12, 0.68);
  bezX([11.30, 1.28, 6.60], 0.86, 0.52);
  bezX([-11.34, 1.32, 1.40], 0.50, 0.34);
  bezX([-11.92, 1.62, -6.20], 0.82, 0.52);
  bezX([-11.92, 1.66, -2.60], 0.62, 0.92);
  rb(k, 'panelDark', [-7.85, TABLE.top + 0.026, 5.55], [0.145, 0.012, 0.105], 0.3, { bevel: 0.006 });

  // ---------------- 灯光 ----------------
  const pointLights = [
    { pos: [-10.4, 3.24, -8.10], color: [1.00, 0.82, 0.55], power: 12, r: 0.16 },
    { pos: [-8.6, 3.24, -8.10], color: [1.00, 0.82, 0.55], power: 12, r: 0.16 },
    { pos: [-6.8, 3.24, -8.10], color: [1.00, 0.82, 0.55], power: 12, r: 0.16 },
    { pos: [4.90, 2.70, -8.05], color: [1.00, 0.84, 0.60], power: 9, r: 0.14 },
    { pos: [8.60, 2.70, -8.05], color: [1.00, 0.84, 0.60], power: 9, r: 0.14 },
    { pos: [-8.1, 2.55, -8.85], color: [1.00, 0.80, 0.52], power: 7, r: 0.30 },
    { pos: [-5.55, 1.62, 3.10], color: [1.00, 0.84, 0.58], power: 9, r: 0.16 },
    { pos: [-5.30, 0.95, 6.60], color: [1.00, 0.82, 0.55], power: 5, r: 0.12 },
    { pos: [11.55, 1.08, 4.75], color: [1.00, 0.84, 0.58], power: 4, r: 0.12 },
    { pos: [3.10, 1.50, -8.62], color: [0.70, 0.88, 1.00], power: 4, r: 0.20 },
    { pos: [HAMMER.x, 0.72, HAMMER.z], color: [0.35, 0.80, 1.00], power: 3.2, r: 0.30 },
    { pos: [11.70, 2.40, 0.10], color: [0.45, 0.82, 1.00], power: 3, r: 0.30 },
    { pos: [-6.0, 4.35, -1.0], color: [1.00, 0.90, 0.76], power: 9, r: 0.40 },
    { pos: [2.0, 4.35, 4.0], color: [1.00, 0.90, 0.76], power: 9, r: 0.40 },
    { pos: [-6.0, 4.35, 6.5], color: [1.00, 0.90, 0.76], power: 8, r: 0.40 },
    { pos: [7.0, 4.35, 0.5], color: [1.00, 0.90, 0.76], power: 8, r: 0.40 },
    { pos: [-11.2, 4.30, -6.0], color: [1.00, 0.88, 0.74], power: 6, r: 0.30 },
    { pos: [-11.2, 4.30, 6.0], color: [1.00, 0.88, 0.74], power: 6, r: 0.30 },
    { pos: [11.2, 4.30, 6.0], color: [1.00, 0.88, 0.74], power: 6, r: 0.30 },
    { pos: [11.2, 4.30, -6.0], color: [1.00, 0.88, 0.74], power: 6, r: 0.30 }
  ];

  const glows = [
    { pos: [-10.4, 3.22, -8.10], color: [1.0, 0.82, 0.55], size: 0.62, power: 2.0 },
    { pos: [-8.6, 3.22, -8.10], color: [1.0, 0.82, 0.55], size: 0.62, power: 2.0 },
    { pos: [-6.8, 3.22, -8.10], color: [1.0, 0.82, 0.55], size: 0.62, power: 2.0 },
    { pos: [4.90, 2.68, -8.05], color: [1.0, 0.84, 0.58], size: 0.52, power: 1.6 },
    { pos: [8.60, 2.68, -8.05], color: [1.0, 0.84, 0.58], size: 0.52, power: 1.6 },
    { pos: [-5.55, 1.60, 3.10], color: [1.0, 0.84, 0.58], size: 0.55, power: 1.8 },
    { pos: [-5.30, 0.93, 6.60], color: [1.0, 0.82, 0.55], size: 0.40, power: 1.2 },
    { pos: [11.55, 1.06, 4.75], color: [1.0, 0.84, 0.58], size: 0.38, power: 1.1 },
    { pos: [HAMMER.x, 0.46, HAMMER.z], color: [0.35, 0.82, 1.0], size: 1.00, power: 1.4 },
    { pos: [11.70, 2.78, 0.10], color: [0.45, 0.82, 1.0], size: 0.46, power: 1.0 },
    { pos: [-11.05, 3.42, -8.86], color: [0.55, 0.85, 1.0], size: 0.85, power: 1.1 },
    { pos: [-8.1, 1.85, -8.82], color: [1.0, 0.80, 0.52], size: 0.70, power: 0.9 },
    { pos: [3.10, 1.50, -8.62], color: [0.70, 0.88, 1.0], size: 0.55, power: 0.8 }
  ];

  // ---------------- 碰撞 ----------------
  const circles = [
    { x: HAMMER.x, z: HAMMER.z, r: 0.62 },
    { x: -5.55, z: 3.10, r: 0.20 },
    { x: -5.30, z: 6.60, r: 0.26 },
    { x: -3.05, z: 7.30, r: 0.32 },
    { x: -6.90, z: 8.70, r: 0.26 },
    { x: 11.00, z: 8.10, r: 0.36 },
    { x: 10.10, z: 5.90, r: 0.34 },
    { x: -4.15, z: -8.58, r: 0.28 },
    { x: 11.70, z: 4.10, r: 0.18 }
  ];
  for (const x of [-10.9, -9.5, -8.1, -6.7]) circles.push({ x: x, z: -7.70, r: 0.21 });

  const boxes = [
    [BAR.x0 - 0.05, BAR.x1 + 0.05, BAR.zB - 0.05, BAR.zF + 0.05],
    [KIT.x0 - 0.05, KIT.x1 + 0.05, KIT.zB - 0.05, KIT.zF + 0.06],
    [FRIDGE.x0 - 0.05, FRIDGE.x1 + 0.05, FRIDGE.zB - 0.05, FRIDGE.zF + 0.02],
    [-11.95, -10.98, 3.55, 7.85],
    [-11.05, -8.05, 7.48, 8.42],
    [TABLE.x - TABLE.w / 2 - 0.02, TABLE.x + TABLE.w / 2 + 0.14, TABLE.z - TABLE.d / 2 - 0.02, TABLE.z + TABLE.d / 2 + 0.02],
    [SHELF.x - 0.24, SHELF.x + 0.22, SHELF.z0 - 0.05, SHELF.z1 + 0.05],
    [DESK.x - DESK.w / 2 - 0.05, DESK.x + DESK.w / 2, DESK.z - DESK.d / 2 - 0.05, DESK.z + DESK.d / 2 + 0.05],
    [11.62, 11.90, 4.30, 7.10]
  ];

  // ---------------- 交互点 / 彩蛋 / 全息 ----------------
  const hotspots = [
    { id: 'hammer', pos: [HAMMER.x, 0.80, HAMMER.z], r: 2.4, label: '举锤挑战', stand: [HAMMER.x, HAMMER.z + 1.30] },
    { id: 'bar', pos: [-5.30, 1.18, BAR.zF - 0.05], r: 2.4, label: '吧台', stand: [-5.30, BAR.zF + 1.21] },
    { id: 'kitchen', pos: [5.60, 1.32, KIT.zF - 0.06], r: 2.4, label: '厨房', stand: [5.60, KIT.zF + 1.25] },
    { id: 'sofa', pos: [-10.90, 0.66, 5.60], r: 2.4, label: '沙发区', stand: [-9.80, 5.60] },
    { id: 'elevator', pos: [11.60, 1.30, 0.10], r: 2.2, label: '电梯', stand: [10.50, 0.10] }
  ];
  const eggs = [
    { id: 'shield', pos: [SHX2, 0.48, TABLE.z], label: '圆盾', stand: [SHX2 + 1.30, TABLE.z] },
    { id: 'fridge', pos: [FCX - 0.06, 1.42, FRIDGE.zF + 0.02], label: '冰箱贴', stand: [FCX - 0.06, FRIDGE.zF + 1.20] },
    { id: 'pager', pos: [-4.15, 0.99, -8.58], label: '传呼机', stand: [-4.15, -7.42] },
    { id: 'tesseract', pos: [SHELF.x, 1.12, SHZ0 + 0.55], label: '宇宙魔方', stand: [SHELF.x + 1.22, SHZ0 + 0.55] }
  ];
  const holos = [{ id: 'colleagueC', pos: [-2.60, 0, -3.20], h: 1.75, kind: 'agent' }];

  // ---------------- 战锤（可动部件：局部坐标，pivot 在柄底） ----------------
  const hk = new MeshKit();
  hk.lathe('woodDark', [0, 0, 0], [
    [0.031, 0], [0.033, 0.05], [0.029, 0.30], [0.030, 0.52], [0.026, 0.70]
  ], 10);
  hk.lathe('leather', [0, 0, 0], [
    [0.038, 0.012], [0.041, 0.06], [0.039, 0.17], [0.034, 0.25], [0.030, 0.26]
  ], 10);
  const helix = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20, a = t * TAU * 3.1 + 0.4;
    helix.push([Math.cos(a) * 0.041, 0.03 + t * 0.115, Math.sin(a) * 0.041]);
  }
  hk.tube('leather', helix, 0.008, 5, { caps: true });
  hk.rbox('metalDark', [0, 0.795, 0], [0.160, 0.082, 0.082], { bevel: 0.020 });
  hk.rbox('metalDark', [0, 0.795, 0], [0.095, 0.098, 0.070], { bevel: 0.018 });
  hk.rbox('chrome', [-0.163, 0.795, 0], [0.016, 0.084, 0.084], { bevel: 0.010 });
  hk.rbox('chrome', [0.163, 0.795, 0], [0.016, 0.084, 0.084], { bevel: 0.010 });
  hk.rbox('chrome', [0, 0.795, -0.084], [0.150, 0.078, 0.014], { bevel: 0.008 });
  hk.rbox('chrome', [0, 0.795, 0.084], [0.150, 0.078, 0.014], { bevel: 0.008 });
  hk.lathe('chrome', [0, 0, 0], [[0.033, 0.685], [0.041, 0.700], [0.041, 0.715], [0.033, 0.730]], 10);
  hk.rbox('eCyan', [0, 0.878, 0], [0.110, 0.004, 0.026], { bevel: 0.002 });

  const dynamics = [{ id: 'hammer', pivot: [HAMMER.x, HAMMER.top, HAMMER.z], kit: hk }];

  // 顶面补光：现有灯都贴近天花板，顶面只能靠地面反弹，整体偏黑；加一组低位向上补光
  for (const [ux, uz] of [[-7, -4], [0, -4], [7, -4], [-7, 4], [0, 4], [7, 4]]) {
    pointLights.push({ pos: [ux, 0.9, uz], color: [1.0, 0.94, 0.86], power: 7, r: 0.5 });
  }

  return {
    kit: k,
    pointLights: pointLights,
    circles: circles,
    boxes: boxes,
    hotspots: hotspots,
    eggs: eggs,
    holos: holos,
    glows: glows,
    elevator: { pos: [11.60, 1.30, 0.10], r: 2.2, stand: [10.50, 0.10] },
    dynamics: dynamics,
    screens: screens
  };
}
