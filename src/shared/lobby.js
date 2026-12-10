// 大堂场景定义：运行时建模与构建期烘焙共用同一份代码。
// 画风取向：程序化几何密度 + 烘焙光照，做「高科技总部中庭」而不是乐高积木。
// 坐标：y 向上，-z 为北（标志墙），+z 为南（入口 / 落地幕墙），+x 为东。
// 预算纪律：家具 / 设备一律用倒角盒 rbox；薄板、灯带、分缝等贴面件用平板（单面四边形），
// 因为 rbox 每个就要 120 顶点，而这个场景的贴面件有上百件。
import { MeshKit } from './meshkit.js';
import { BASE_MATS } from './mats.js';
import { makeEnv } from './env.js';
import { addScreens } from './screens.js';
import { LOGO_W, LOGO_H } from './logo.js';

export const AREA = { id: 'lobby', name: '1F · 大堂' };
export const MATS = { ...BASE_MATS };
export const ENV = makeEnv({ skyScale: 1.12 });
export const DEBUG_FLOOR = { part: 'tileDark', w: 49, h: 37 };

export const ROOM = { x0: -12, x1: 12, z0: -9, z1: 9, h: 7.2 };
export const BOUNDS = { x0: -11.55, x1: 11.55, z0: -8.55, z1: 8.55 };
export const PLAYER_START = { x: 0, z: 6.6, yaw: 0 };

const PI = Math.PI, TAU = PI * 2;
const DEG = PI / 180;

// 行主序 3x3 旋转矩阵
const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
// 局部 +x 轴对齐圆周切向
const tanR = (t) => rotY(-(t + PI / 2));
// 局部 +z 轴朝圆外
const radR = (t) => rotY(PI / 2 - t);
const polar = (cx, cz, r, t) => [cx + r * Math.cos(t), cz + r * Math.sin(t)];
const polarY = (cx, cz, r, t, y) => [cx + r * Math.cos(t), y, cz + r * Math.sin(t)];
const applyR = (R, v) => [
  R[0] * v[0] + R[1] * v[1] + R[2] * v[2],
  R[3] * v[0] + R[4] * v[1] + R[5] * v[2],
  R[6] * v[0] + R[7] * v[1] + R[8] * v[2]
];

// ---------------- 平板件（单面四边形，最省顶点） ----------------
// 水平面：up=true 朝上
function qXZ(k, mat, cx, y, cz, w, d, up) {
  const o = up ? [cx - w / 2, y, cz + d / 2] : [cx - w / 2, y, cz - d / 2];
  k.grid(mat, o, [w, 0, 0], [0, 0, up ? -d : d], 1, 1);
}
// 竖直面（XY 平面）：front=+1 朝 +z
function qXY(k, mat, cx, cy, cz, w, h, front) {
  const o = front > 0 ? [cx - w / 2, cy - h / 2, cz] : [cx + w / 2, cy - h / 2, cz];
  k.grid(mat, o, front > 0 ? [w, 0, 0] : [-w, 0, 0], [0, h, 0], 1, 1);
}
// 竖直面（ZY 平面）：front=+1 朝 +x
function qZY(k, mat, cx, cy, cz, d, h, front) {
  const o = front > 0 ? [cx, cy - h / 2, cz + d / 2] : [cx, cy - h / 2, cz - d / 2];
  k.grid(mat, o, [0, 0, front > 0 ? -d : d], [0, h, 0], 1, 1);
}

// 屏幕朝向矩阵：先绕 X 倾斜(rx)，再绕 Y 偏航(ry)。局部 +z 即屏幕正面。
function screenRot(ry, rx) {
  const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
  return [cy, sy * sx, sy * cx, 0, cx, -sx, -sy, cy * sx, cy * cx];
}

// 环形前台：中心在 (0,-2)，缺口朝南（入口方向）
const DESK = { x: 0, z: -2.0, rOut: 2.72, rIn: 2.18, top: 1.06, a0: 120 * DEG, a1: 420 * DEG };
const PODIUM = { x: 0, z: -2.0, r: 0.95, h: 0.16 };

// ---------------- 复用小件 ----------------

// 花盆 + 绿植
function planter(k, cx, cz, R, H, tall) {
  k.lathe('concrete', [cx, 0, cz], [
    [0, 0], [R * 0.74, 0], [R * 0.84, 0.035], [R, 0.11],
    [R, H - 0.05], [R * 0.97, H], [R * 0.9, H], [R * 0.9, H - 0.09], [0, H - 0.09]
  ], 14);
  k.ring('metalDark', cx, H - 0.09, cz, R * 0.88, R * 0.94, 0, TAU, 14, 1);
  if (tall) {
    k.cyl('woodDark', cx, cz, H - 0.09, H + 1.25, 0.065, 6);
    k.sphere('plant', [cx, H + 1.56, cz], 0.78, 8, 5, { sy: 0.82 });
    k.sphere('plant', [cx + 0.5, H + 1.2, cz + 0.22], 0.54, 7, 4, { sy: 0.8 });
    k.sphere('plant', [cx - 0.46, H + 1.26, cz - 0.2], 0.5, 7, 4, { sy: 0.8 });
  } else {
    k.sphere('plant', [cx, H + 0.2, cz], R * 0.84, 8, 5, { sy: 0.78 });
    k.sphere('plant', [cx + R * 0.48, H + 0.08, cz - R * 0.3], R * 0.48, 7, 4, { sy: 0.8 });
  }
}

// 沙发（局部坐标：长边沿 x，背靠 -z）
function sofa(k, cx, cz, yaw, L, Dp) {
  const R = rotY(yaw);
  const at = (v) => { const w = applyR(R, v); return [cx + w[0], w[1], cz + w[2]]; };
  k.rbox('metalDark', at([0, 0.075, 0]), [L / 2 - 0.04, 0.075, Dp / 2 - 0.02], { bevel: 0.02, rot: R });
  k.rbox('fabric', at([0, 0.28, 0.03]), [L / 2 - 0.03, 0.11, Dp / 2 - 0.08], { bevel: 0.045, rot: R });
  k.rbox('fabric', at([0, 0.53, -Dp / 2 + 0.1]), [L / 2 - 0.03, 0.32, 0.1], { bevel: 0.045, rot: R });
  for (const s of [-1, 1]) {
    k.rbox('fabric', at([s * (L / 2 - 0.1), 0.42, 0.02]), [0.1, 0.22, Dp / 2 - 0.06], { bevel: 0.04, rot: R });
  }
  k.rbox('fabricLight', at([-L / 4 + 0.1, 0.55, -Dp / 2 + 0.2]), [0.19, 0.17, 0.05], { bevel: 0.03, rot: R });
}

// 吧凳 / 高脚凳
function stool(k, cx, cz, h) {
  k.lathe('metalDark', [cx, 0, cz], [
    [0, 0], [0.19, 0], [0.19, 0.025], [0.05, 0.07], [0.04, h - 0.06],
    [0.16, h - 0.02], [0.18, h], [0, h]
  ], 12);
  k.torus('chrome', [cx, h * 0.42, cz], 0.15, 0.012, 12, 5, { axis: 'y' });
}

// 立式导览牌
function pylon(k, cx, cz, ry) {
  k.box('metalDark', [cx, 0.03, cz], [0.26, 0.03, 0.2], { rot: rotY(ry) });
  k.rbox('panelDark', [cx, 0.72, cz], [0.24, 0.72, 0.06], { bevel: 0.02, rot: rotY(ry) });
  k.box('metal', [cx, 1.46, cz], [0.26, 0.03, 0.08], { rot: rotY(ry) });
}

// 垃圾桶
function bin(k, cx, cz) {
  k.lathe('metalDark', [cx, 0, cz], [
    [0, 0], [0.19, 0], [0.2, 0.03], [0.21, 0.62], [0.225, 0.66], [0.19, 0.66],
    [0.185, 0.06], [0, 0.06]
  ], 12);
  k.ring('eCyan', cx, 0.645, cz, 0.2, 0.216, 0, TAU, 12, 1);
}

// 排队护栏立柱
function stanchion(k, cx, cz) {
  k.lathe('metalDark', [cx, 0, cz], [[0, 0], [0.13, 0], [0.13, 0.03], [0.035, 0.07], [0.028, 0.88], [0.05, 0.93], [0.05, 0.98], [0, 0.99]], 10);
  k.ring('chrome', cx, 0.015, cz, 0.1, 0.135, 0, TAU, 10, 1);
}

// 显示器（含支架）。ry = 偏航角（弧度），面板正面朝局部 +z。
function monitor(k, cx, cy, cz, ry, w, h) {
  const R = rotY(ry);
  const at = (v) => { const w2 = applyR(R, v); return [cx + w2[0], cy + w2[1], cz + w2[2]]; };
  k.rbox('plasticBlack', at([0, 0, 0]), [w / 2 + 0.012, h / 2 + 0.012, 0.022], { bevel: 0.012, rot: R });
  k.box('metalDark', at([0, -h / 2 - 0.05, 0.03]), [0.035, 0.05, 0.035], { rot: R });
  k.box('metalDark', at([0, -h / 2 - 0.1, 0.05]), [0.09, 0.012, 0.07], { rot: R });
}

// 纸杯
function cup(k, cx, cy, cz, s) {
  k.lathe('ceramic', [cx, cy, cz], [
    [0, 0], [0.035 * s, 0], [0.04 * s, 0.012 * s], [0.046 * s, 0.09 * s],
    [0.043 * s, 0.09 * s], [0.033 * s, 0.014 * s], [0, 0.014 * s]
  ], 10);
}

// 台面小盆栽
function deskPlant(k, cx, cy, cz) {
  k.lathe('ceramic', [cx, cy, cz], [[0, 0], [0.06, 0], [0.075, 0.02], [0.08, 0.1], [0.07, 0.11], [0.066, 0.1], [0.055, 0.02], [0, 0.02]], 10);
  k.sphere('plant', [cx, cy + 0.17, cz], 0.1, 7, 4, { sy: 0.9 });
}

export function build() {
  const k = new MeshKit();
  const R = ROOM, W = R.x1 - R.x0, D = R.z1 - R.z0, H = R.h;
  const X0 = R.x0, X1 = R.x1, Z0 = R.z0, Z1 = R.z1;
  const pointLights = [];
  const glows = [];
  const screens = [];

  // ==================== 地面 ====================
  // 主地面：深色亮面瓷砖，0.5 m 细分（烘焙阴影需要足够顶点密度）
  k.grid('tileDark', [X0, 0, Z1], [W, 0, 0], [0, 0, -D], 48, 36);
  // 入口浅色石材带（迎宾轴线）
  k.grid('tileLight', [-3.4, 0.004, Z1 - 0.2], [6.8, 0, 0], [0, 0, -4.2], 8, 5);
  // 电梯厅 / 茶水间地面分区
  k.grid('tileMid', [-11.9, 0.004, Z0 + 0.6], [2.6, 0, 0], [0, 0, D - 1.2], 4, 12);
  k.grid('tileMid', [9.9, 0.004, Z0 + 0.4], [2.0, 0, 0], [0, 0, 5.6], 3, 9);
  // 环形前台下的浅色石材圆盘
  const discPoly = [];
  for (let i = 0; i < 32; i++) { const a = i / 32 * TAU; discPoly.push([DESK.x + 3.55 * Math.cos(a), DESK.z + 3.55 * Math.sin(a)]); }
  k.extrude('tileLight', discPoly, 0.006, 0.02, { smooth: 0.6 });
  // 黄铜镶边：圆环 + 入口轴线
  k.ring('inlay', DESK.x, 0.022, DESK.z, 3.57, 3.66, 0, TAU, 48, 1);
  k.ring('inlay', DESK.x, 0.022, DESK.z, 6.05, 6.11, 0, TAU, 56, 1);
  k.grid('inlay', [-0.07, 0.022, Z1 - 0.3], [0.14, 0, 0], [0, 0, -5.4], 1, 12);
  k.grid('inlay', [-3.0, 0.022, Z1 - 0.3], [0.12, 0, 0], [0, 0, -5.4], 1, 12);
  k.grid('inlay', [2.88, 0.022, Z1 - 0.3], [0.12, 0, 0], [0, 0, -5.4], 1, 12);

  // ==================== 天花 ====================
  k.grid('ceiling', [X0, H, Z0], [W, 0, 0], [0, 0, D], 26, 19);
  // 前台上方的主灯槽（圆筒 + 发光环）
  k.cyl('metalDark', DESK.x, DESK.z, 6.32, H, 3.28, 48, { inward: true });
  k.cyl('metalDark', DESK.x, DESK.z, 6.18, 6.34, 3.30, 48);
  k.ring('eRing', DESK.x, 6.17, DESK.z, 2.42, 3.18, 0, TAU, 48, 1, { up: false });
  k.ring('eCyan', DESK.x, 6.30, DESK.z, 2.36, 2.42, 0, TAU, 48, 1, { up: false });
  // 天花格栅 + 线性灯带
  for (const gx of [-9, -6, -3, 3, 6, 9]) {
    k.grid('metalDark', [gx - 0.09, H - 0.07, Z1 - 0.6], [0.18, 0, 0], [0, 0, -(D - 1.2)], 1, 18);
  }
  for (const gz of [-6.6, 6.6, 3.2]) {
    k.grid('metalDark', [X0 + 0.6, H - 0.07, gz + 0.09], [W - 1.2, 0, 0], [0, 0, -0.18], 28, 1);
    k.grid('eStrip', [X0 + 0.7, H - 0.075, gz + 0.07], [W - 1.4, 0, 0], [0, 0, -0.045], 28, 1);
  }
  // 筒灯
  const downs = [];
  for (const gx of [-10.2, -7.4, -4.6, 4.6, 7.4, 10.2]) for (const gz of [-7.2, -3.6, 0, 3.6, 7.2]) downs.push([gx, gz]);
  for (const [gx, gz] of downs) {
    k.grid('metalDark', [gx - 0.15, H - 0.005, gz + 0.15], [0.3, 0, 0], [0, 0, -0.3], 1, 1);
    k.grid('eWash', [gx - 0.095, H - 0.012, gz + 0.095], [0.19, 0, 0], [0, 0, -0.19], 1, 1);
  }
  // 天花通风带
  k.grid('grate', [-11.4, H - 0.02, -0.5], [1.6, 0, 0], [0, 0, -0.9], 4, 2);
  k.grid('grate', [9.8, H - 0.02, -5.6], [1.6, 0, 0], [0, 0, -0.9], 4, 2);

  // ==================== 墙体 ====================
  // 北墙：石材 + 竖向金属分缝 + 标志背景
  k.grid('wallStone', [X0, 0, Z0], [W, 0, 0], [0, H, 0], 34, 11);
  for (let x = X0 + 1.5; x < X1 - 1.0; x += 1.5) {
    k.grid('metalDark', [x - 0.03, 0, Z0 + 0.02], [0.06, 0, 0], [0, H, 0], 1, 10);
  }
  k.rbox('panelDark', [0, 4.45, -8.94], [4.7, 2.85, 0.05], { bevel: 0.02 });
  k.box('metal', [0, 4.45, -8.96], [4.9, 3.05, 0.02]);
  // 标志两侧的竖向灯刃（高技企业务感）
  for (const bx of [-4.35, -3.55, 3.55, 4.35]) {
    k.box('metalDark', [bx, 4.3, Z0 + 0.09], [0.09, 2.55, 0.02]);
    qXY(k, 'eCyan', bx, 4.3, Z0 + 0.12, 0.05, 5.0, 1);
  }
  // 标志墙两侧的绿植与坐凳
  planter(k, -6.2, -8.0, 0.5, 0.66, true);
  planter(k, 6.2, -8.0, 0.5, 0.66, true);
  for (const bx of [-6.0, 6.0]) {
    k.rbox('woodDark', [bx, 0.44, -7.0], [0.9, 0.05, 0.22], { bevel: 0.02 });
    for (const s of [-1, 1]) k.cyl('metalDark', bx + s * 0.7, -7.0, 0, 0.44, 0.032, 6);
  }
  k.grid('eWash', [X0 + 0.6, H - 0.09, Z0 + 0.05], [W - 1.2, 0, 0], [0, 0, -0.12], 24, 1);
  k.grid('eWash', [X0 + 0.6, 0.07, Z0 + 0.05], [W - 1.2, 0, 0], [0, 0, -0.08], 24, 1);
  k.box('metalDark', [0, 0.07, Z0 + 0.06], [W / 2, 0.07, 0.06]);

  // 西墙：电梯厅（浅色金属板）
  k.grid('panelLight', [X0, 0, Z1], [0, 0, -D], [0, H, 0], 26, 10);
  k.box('metalDark', [X0 + 0.08, 3.6, 0], [0.08, 0.1, D / 2 - 0.4]);
  k.grid('eStrip', [X0 + 0.13, 3.52, Z1 - 0.6], [0, 0, -(D - 1.2)], [0, 0.07, 0], 1, 14);

  // 东墙：深色金属板 + 木饰面壁龛
  k.grid('panel', [X1, 0, Z0], [0, 0, D], [0, H, 0], 26, 10);
  for (const wz of [-7.0, -1.4, 2.6]) {
    k.rbox('wood', [X1 - 0.07, 3.3, wz], [0.05, 1.9, 1.7], { bevel: 0.02 });
    k.box('metalDark', [X1 - 0.02, 3.3, wz], [0.02, 2.05, 1.85]);
    k.grid('eWash', [X1 - 0.13, 5.42, wz - 1.72], [0, 0, 3.44], [0, 0.07, 0], 1, 6);
  }
  k.box('metalDark', [X1 - 0.06, 0.07, 0], [0.06, 0.07, D / 2]);

  // 南侧玻璃幕墙
  k.grid('glass', [X1, 0.1, Z1 + 0.02], [-W, 0, 0], [0, H - 0.1, 0], 24, 8);
  for (let x = X0; x <= X1 + 0.01; x += 2) {
    k.box('metalDark', [x, H / 2, Z1], [0.09, H / 2, 0.13]);
  }
  for (const ty of [2.4, 4.8]) k.box('metalDark', [0, ty, Z1], [W / 2, 0.07, 0.12]);
  k.box('metalDark', [0, 0.07, Z1], [W / 2, 0.07, 0.14]);
  // 入口门（两扇玻璃 + 金属边框）
  for (const s of [-1, 1]) {
    k.box('glass', [s * 0.62, 1.35, Z1 - 0.03], [0.55, 1.28, 0.02]);
    k.box('metal', [s * 0.62, 1.35, Z1 - 0.06], [0.57, 1.3, 0.012]);
    k.cyl('chrome', s * 0.62, Z1 - 0.09, 0.87, 1.43, 0.022, 8);
  }
  // 室外露台 + 栏杆
  k.grid('terrace', [-13.5, -0.02, Z1 + 4.2], [27, 0, 0], [0, 0, -4.0], 14, 2);
  k.box('metalDark', [0, 0.5, Z1 + 4.1], [13.5, 0.5, 0.06]);
  for (let x = -13; x <= 13; x += 1.6) k.cyl('metal', x, Z1 + 4.1, 0, 1.1, 0.035, 6);
  k.box('chrome', [0, 1.12, Z1 + 4.1], [13.5, 0.035, 0.05]);

  // ==================== 结构柱 ====================
  for (const [cx, cz] of [[-7.2, -5.4], [7.2, -5.4], [-7.2, 5.4], [7.2, 5.4]]) {
    k.lathe('concrete', [cx, 0, cz], [
      [0, 0], [0.46, 0], [0.46, 0.1], [0.4, 0.16], [0.38, 0.18], [0.38, H - 0.5],
      [0.42, H - 0.42], [0.46, H - 0.36], [0.46, H], [0, H]
    ], 16);
    k.ring('metalDark', cx, 0.24, cz, 0.385, 0.415, 0, TAU, 16, 1);
    k.ring('eCyan', cx, 0.2, cz, 0.40, 0.425, 0, TAU, 16, 1);
    k.ring('metalDark', cx, H - 0.5, cz, 0.385, 0.42, 0, TAU, 16, 1);
  }

  // ==================== 环形前台 ====================
  const a0 = DESK.a0, a1 = DESK.a1;
  k.cyl('metalDark', DESK.x, DESK.z, 0, 0.14, DESK.rOut + 0.03, 48, { a0, a1 });
  k.cyl('woodDark', DESK.x, DESK.z, 0.14, DESK.top - 0.07, DESK.rOut, 48, { a0, a1 });
  k.cyl('woodDark', DESK.x, DESK.z, 0.14, DESK.top - 0.07, DESK.rIn, 48, { a0, a1, inward: true });
  k.ring('marble', DESK.x, DESK.top, DESK.z, DESK.rIn - 0.05, DESK.rOut + 0.07, a0, a1, 48, 2);
  k.cyl('eCyan', DESK.x, DESK.z, DESK.top - 0.10, DESK.top - 0.07, DESK.rOut + 0.012, 48, { a0, a1 });
  k.cyl('eCyan', DESK.x, DESK.z, 0.15, 0.18, DESK.rOut + 0.035, 48, { a0, a1 });
  // 台面细分压条
  for (const t of [140 * DEG, 190 * DEG, 240 * DEG, 290 * DEG, 340 * DEG, 390 * DEG]) {
    const p = polarY(DESK.x, DESK.z, (DESK.rIn + DESK.rOut) / 2, t, DESK.top + 0.012);
    k.box('metal', p, [0.02, 0.012, (DESK.rOut - DESK.rIn) / 2 + 0.03], { rot: tanR(t) });
  }
  // 台身竖向金属饰条：让环台不是一堵光板
  for (let i = 0; i < 26; i++) {
    const t = a0 + (a1 - a0) * (i + 0.5) / 26;
    const p = polarY(DESK.x, DESK.z, DESK.rOut + 0.02, t, 0.56);
    k.box('metalDark', p, [0.035, 0.4, 0.022], { rot: tanR(t) });
  }
  // 台面陈设：文件夹、桌牌、笔筒
  const fp = polarY(DESK.x, DESK.z, DESK.rIn - 0.26, 196 * DEG, DESK.top + 0.03);
  for (let i = 0; i < 3; i++) k.box('fabricLight', [fp[0], fp[1] + i * 0.013, fp[2]], [0.11, 0.006, 0.15], { rot: tanR(196 * DEG) });
  const np = polarY(DESK.x, DESK.z, DESK.rIn - 0.24, 232 * DEG, DESK.top + 0.07);
  k.rbox('chrome', np, [0.07, 0.06, 0.012], { bevel: 0.004, rot: tanR(232 * DEG) });
  const lp = polarY(DESK.x, DESK.z, DESK.rIn - 0.22, 288 * DEG, DESK.top);
  k.cyl('metalDark', lp[0], lp[2], lp[1], lp[1] + 0.3, 0.055, 8);
  k.lathe('copper', [lp[0], lp[1] + 0.24, lp[2]], [[0.02, 0], [0.05, 0.08], [0.052, 0.09], [0.01, 0.09], [0.02, 0]], 10);
  // 前台内侧工作站（朝外的小屏 + 键盘）
  for (const t of [150 * DEG, 205 * DEG, 260 * DEG, 320 * DEG]) {
    const p = polarY(DESK.x, DESK.z, DESK.rIn - 0.30, t, DESK.top);
    monitor(k, p[0], p[1] + 0.19, p[2], PI / 2 - t + PI, 0.42, 0.27);
    const kb = polarY(DESK.x, DESK.z, DESK.rIn - 0.42, t, DESK.top + 0.015);
    k.box('plasticBlack', kb, [0.16, 0.008, 0.05], { rot: tanR(t) });
  }
  // 读卡器（打卡）
  const CARD_T = 145 * DEG;
  const cr = polarY(DESK.x, DESK.z, DESK.rOut - 0.16, CARD_T, DESK.top + 0.028);
  k.rbox('plasticBlack', cr, [0.075, 0.026, 0.11], { bevel: 0.008, rot: tanR(CARD_T) });
  qXZ(k, 'eCyan', cr[0], cr[1] + 0.028, cr[2], 0.1, 0.024, true);
  k.box('metal', [cr[0], cr[1] - 0.02, cr[2]], [0.08, 0.02, 0.115], { rot: tanR(CARD_T) });
  // 打卡提示牌
  const signT = 158 * DEG;
  const sp = polarY(DESK.x, DESK.z, DESK.rOut - 0.22, signT, DESK.top + 0.14);
  k.cyl('metalDark', sp[0], sp[2], DESK.top, DESK.top + 0.1, 0.025, 6);
  k.box('plasticBlack', [sp[0], sp[1] + 0.05, sp[2]], [0.2, 0.17, 0.014], { rot: radR(signT) });

  // 悬挂导向牌
  for (const [sx, sz, ry] of [[-5.2, 3.4, 0.2], [5.2, -3.6, -0.2]]) {
    k.cyl('metalDark', sx - 0.6, sz, 4.95, 6.9, 0.012, 6);
    k.cyl('metalDark', sx + 0.6, sz, 4.95, 6.9, 0.012, 6);
    k.rbox('plasticBlack', [sx, 4.75, sz], [0.85, 0.28, 0.05], { bevel: 0.02, rot: rotY(ry) });
    k.box('eStrip', [sx, 4.5, sz], [0.8, 0.012, 0.04], { rot: rotY(ry) });
  }

  // ==================== 全息简报台 ====================
  const pdPoly = [];
  for (let i = 0; i < 28; i++) { const a = i / 28 * TAU; pdPoly.push([PODIUM.x + PODIUM.r * Math.cos(a), PODIUM.z + PODIUM.r * Math.sin(a)]); }
  k.extrude('metalDark', pdPoly, 0, PODIUM.h - 0.02, { smooth: 0.6 });
  k.extrude('marble', pdPoly.map(p => [p[0] * 0.985 + PODIUM.x * 0.015, p[1] * 0.985 + PODIUM.z * 0.015]), PODIUM.h - 0.02, PODIUM.h, { smooth: 0.6 });
  k.torus('eCyan', [PODIUM.x, PODIUM.h + 0.02, PODIUM.z], 0.74, 0.018, 32, 6, { axis: 'y' });
  k.torus('eRing', [PODIUM.x, PODIUM.h + 0.05, PODIUM.z], 0.9, 0.012, 32, 6, { axis: 'y' });
  k.torus('metalDark', [PODIUM.x, PODIUM.h + 0.03, PODIUM.z], 0.82, 0.022, 32, 6, { axis: 'y' });
  // 倾斜控制台
  k.rbox('panelDark', [0, 0.80, PODIUM.z + 0.58], [0.5, 0.30, 0.24], { bevel: 0.025, rot: rotX(50 * DEG) });
  k.box('metalDark', [0, 0.40, PODIUM.z + 0.50], [0.40, 0.24, 0.26]);
  k.box('metal', [0, 0.17, PODIUM.z + 0.5], [0.56, 0.08, 0.32]);
  qXY(k, 'eCyan', 0, 0.17, PODIUM.z + 0.665, 1.0, 0.024, 1);

  // ==================== 电梯厅（西墙） ====================
  const ELEV_Z = [-3.2, 0.4, 4.0];
  for (let i = 0; i < ELEV_Z.length; i++) {
    const ez = ELEV_Z[i];
    // 门套（实心金属墙）+ 门扇必须完全在门套前面，否则门扇被埋住、受不到光
    k.rbox('metalDark', [X0 + 0.1, 1.62, ez], [0.1, 1.62, 1.22], { bevel: 0.025 });
    for (const s of [-1, 1]) {
      k.rbox('metal', [X0 + 0.235, 1.42, ez + s * 0.52], [0.03, 1.42, 0.5], { bevel: 0.012 });
      k.box('metalDark', [X0 + 0.215, 1.42, ez + s * 1.02], [0.04, 1.42, 0.04]);
    }
    k.box('chrome', [X0 + 0.30, 0.02, ez], [0.1, 0.02, 1.02]);
    k.box('plasticBlack', [X0 + 0.17, 3.38, ez], [0.05, 0.29, 0.29]);
    k.box('plasticBlack', [X0 + 0.22, 1.22, ez + 1.38], [0.04, 0.17, 0.1]);
    qZY(k, 'eCyan', X0 + 0.245, 1.30, ez + 1.38, 0.12, 0.024, 1);
    k.lathe('chrome', [X0 + 0.26, 1.1, ez + 1.38], [[0, 0], [0.022, 0], [0.022, 0.012], [0, 0.014]], 8);
    qZY(k, 'eWash', X0 + 0.215, 3.02, ez, 2.2, 0.04, 1);
    qXZ(k, 'eWash', X0 + 0.34, 0.014, ez, 0.1, 1.96, true);
  }
  k.grid('grate', [-10.6, 0.008, -1.0], [1.6, 0, 0], [0, 0, -0.8], 4, 2);
  k.grid('rubber', [-11.4, 0.008, -0.2], [1.2, 0, 0], [0, 0, -3.4], 3, 6);
  // 电梯厅壁灯 + 壁钟
  for (const ez of [-6.6, 6.8]) {
    k.rbox('metalDark', [X0 + 0.17, 2.15, ez], [0.08, 0.34, 0.15], { bevel: 0.015 });
    qZY(k, 'eWash', X0 + 0.26, 2.15, ez, 0.22, 0.56, 1);
  }
  k.lathe('metalDark', [X0 + 0.14, 4.65, 7.9], [[0.02, 0], [0.26, 0], [0.28, 0.02], [0.28, 0.04], [0.02, 0.04]], 16);
  qZY(k, 'eWash', X0 + 0.16, 4.65, 7.9, 0.44, 0.44, 1);
  k.rbox('woodDark', [-10.0, 0.42, 6.6], [1.1, 0.05, 0.24], { bevel: 0.02 });
  for (const s of [-1, 1]) k.cyl('metalDark', -10.0 + s * 0.9, 6.6, 0, 0.42, 0.035, 6);

  // ==================== 安保闸机（西侧通道） ====================
  const GATE_X = -7.0, GATE_Z = [-8.3, -6.9, -5.5, -4.1];
  for (const gz of GATE_Z) {
    k.rbox('panel', [GATE_X, 0.48, gz], [0.15, 0.48, 0.55], { bevel: 0.03 });
    k.box('chrome', [GATE_X, 0.97, gz], [0.16, 0.018, 0.56]);
    qZY(k, 'eCyan', GATE_X + 0.158, 0.9, gz, 1.0, 0.024, 1);
    k.box('metalDark', [GATE_X, 0.02, gz], [0.17, 0.02, 0.57]);
    k.box('plasticBlack', [GATE_X + 0.13, 1.03, gz + 0.28], [0.04, 0.11, 0.06]);
  }
  for (let i = 0; i < GATE_Z.length - 1; i++) {
    const mz = (GATE_Z[i] + GATE_Z[i + 1]) / 2;
    k.box('glass', [GATE_X, 0.72, mz], [0.012, 0.26, 0.56]);
  }
  k.box('metalDark', [GATE_X, 1.5, -6.2], [0.06, 0.22, 2.9]);
  qZY(k, 'eStrip', GATE_X + 0.068, 1.5, -6.2, 5.4, 0.08, 1);

  // ==================== 访客登记台（东南） ====================
  const RC = { x: 5.2, z: 3.6 };
  k.rbox('panelDark', [RC.x, 0.5, RC.z], [1.5, 0.5, 0.4], { bevel: 0.035 });
  k.rbox('marble', [RC.x, 1.03, RC.z], [1.62, 0.035, 0.46], { bevel: 0.014 });
  k.box('woodDark', [RC.x, 0.78, RC.z + 0.42], [1.4, 0.025, 0.16]);
  qXY(k, 'eCyan', RC.x, 0.68, RC.z + 0.412, 2.72, 0.024, 1);
  k.box('copper', [RC.x, 0.03, RC.z], [1.52, 0.03, 0.42]);
  // 访客屏（两台，朝南）
  for (const s of [-1, 1]) {
    k.box('plasticBlack', [RC.x + s * 0.52, 1.32, RC.z - 0.08], [0.32, 0.24, 0.02]);
    k.cyl('metalDark', RC.x + s * 0.52, RC.z - 0.08, 1.07, 1.2, 0.03, 6);
    k.box('metalDark', [RC.x + s * 0.52, 1.07, RC.z - 0.08], [0.09, 0.012, 0.07]);
  }
  // 访客证打印机 + 托盘 + 笔筒 + 台面植物
  k.box('plasticWhite', [RC.x + 1.12, 1.12, RC.z + 0.08], [0.1, 0.055, 0.08]);
  k.box('plasticBlack', [RC.x + 1.12, 1.075, RC.z + 0.08], [0.075, 0.006, 0.05]);
  k.box('metal', [RC.x - 1.14, 1.09, RC.z + 0.04], [0.11, 0.012, 0.09]);
  cup(k, RC.x - 1.14, 1.1, RC.z + 0.04, 0.8);
  deskPlant(k, RC.x - 1.42, 1.07, RC.z - 0.02);
  // 台灯
  k.lathe('metalDark', [RC.x - 1.3, 1.07, RC.z - 0.28], [[0, 0], [0.075, 0], [0.075, 0.012], [0.014, 0.03], [0.012, 0.34], [0, 0.34]], 8);
  k.tube('metal', [[RC.x - 1.3, 1.41, RC.z - 0.28], [RC.x - 1.16, 1.56, RC.z - 0.22]], 0.011, 6);
  k.lathe('copper', [RC.x - 1.14, 1.5, RC.z - 0.21], [[0, 0], [0.06, 0.09], [0.062, 0.1], [0.012, 0.1], [0, 0.09]], 10);
  // 排队护栏
  stanchion(k, 3.4, 4.9); stanchion(k, 3.4, 2.5);
  stanchion(k, 7.0, 4.9); stanchion(k, 7.0, 2.5);
  k.box('fabric', [3.4, 0.86, 3.7], [0.015, 0.035, 1.2]);
  k.box('fabric', [7.0, 0.86, 3.7], [0.015, 0.035, 1.2]);
  // 员工椅
  k.rbox('fabric', [RC.x - 0.5, 0.48, RC.z - 0.75], [0.24, 0.06, 0.24], { bevel: 0.03 });
  k.rbox('fabric', [RC.x - 0.5, 0.78, RC.z - 0.97], [0.22, 0.25, 0.05], { bevel: 0.03 });
  k.lathe('metalDark', [RC.x - 0.5, 0, RC.z - 0.75], [[0, 0], [0.26, 0], [0.26, 0.03], [0.04, 0.06], [0.035, 0.42], [0, 0.42]], 10);

  // ==================== 茶水间（东北） ====================
  const PX = 11.2;
  k.rbox('panel', [PX, 0.46, -5.8], [0.65, 0.46, 2.45], { bevel: 0.025 });
  k.rbox('tileLight', [PX - 0.02, 0.94, -5.8], [0.69, 0.03, 2.5], { bevel: 0.012 });
  k.box('tileLight', [X1 - 0.06, 1.28, -5.8], [0.03, 0.33, 2.45]);
  k.box('metalDark', [PX, 0.05, -5.8], [0.66, 0.05, 2.46]);
  for (let i = 0; i < 5; i++) {
    k.box('metalDark', [PX - 0.66, 0.6, -8.1 + i * 1.16], [0.012, 0.26, 0.012]);
  }
  // 咖啡机
  k.rbox('plasticWhite', [11.02, 1.24, -7.3], [0.21, 0.27, 0.25], { bevel: 0.025 });
  k.box('plasticBlack', [11.02, 1.55, -7.3], [0.15, 0.06, 0.17]);
  k.box('plasticBlack', [10.81, 1.26, -7.3], [0.012, 0.1, 0.17]);
  qXY(k, 'eCyan', 10.80, 1.12, -7.3, 0.22, 0.024, -1);
  k.tube('chrome', [[10.86, 1.14, -7.36], [10.79, 1.05, -7.36]], 0.011, 6);
  k.box('metal', [10.83, 1.0, -7.3], [0.07, 0.012, 0.15]);
  cup(k, 10.82, 1.01, -7.3, 1);
  // 微波炉
  k.rbox('plasticWhite', [11.12, 1.13, -5.5], [0.24, 0.16, 0.33], { bevel: 0.02 });
  k.box('glass', [10.88, 1.13, -5.5], [0.008, 0.1, 0.24]);
  k.box('plasticBlack', [10.88, 1.13, -5.24], [0.01, 0.1, 0.04]);
  qXY(k, 'eCyan', 10.87, 1.24, -5.5, 0.16, 0.028, -1);
  // 饮水机
  k.rbox('plasticWhite', [11.08, 1.28, -4.5], [0.18, 0.31, 0.2], { bevel: 0.025 });
  k.lathe('glass', [11.08, 1.58, -4.5], [[0, 0], [0.13, 0], [0.15, 0.05], [0.15, 0.34], [0.1, 0.4], [0, 0.41]], 12);
  k.box('plasticBlack', [10.9, 1.16, -4.5], [0.012, 0.09, 0.08]);
  // 吊杯架
  k.tube('chrome', [[11.6, 1.9, -4.4], [11.6, 1.9, -2.9]], 0.014, 6);
  for (const cz2 of [-4.2, -3.85, -3.5, -3.15]) {
    k.lathe('ceramic', [11.52, 1.62, cz2], [[0, 0], [0.033, 0], [0.04, 0.02], [0.044, 0.085], [0.04, 0.085], [0.03, 0.022], [0, 0.022]], 8);
  }
  // 上柜
  k.rbox('panel', [11.62, 2.35, -7.3], [0.27, 0.42, 1.1], { bevel: 0.02 });
  k.rbox('panel', [11.62, 2.35, -6.05], [0.27, 0.42, 1.1], { bevel: 0.02 });
  k.box('metalDark', [11.62, 1.9, -6.2], [0.26, 0.02, 1.2]);
  qZY(k, 'eStrip', 11.34, 1.92, -6.7, 2.4, 0.045, -1);
  // 冰箱
  k.rbox('plasticWhite', [11.15, 1.05, -8.35], [0.34, 1.05, 0.36], { bevel: 0.03 });
  k.box('glass', [10.79, 1.05, -8.35], [0.012, 0.72, 0.3]);
  k.box('metalDark', [10.77, 1.05, -8.35], [0.016, 0.78, 0.34]);
  for (const sy of [0.62, 1.02, 1.42]) {
    k.box('chrome', [10.9, sy, -8.35], [0.2, 0.008, 0.28]);
  }
  for (let i = 0; i < 3; i++) {
    k.lathe('ceramic', [10.95 + i * 0.07, 0.63, -8.5 + i * 0.06], [[0, 0], [0.028, 0], [0.028, 0.16], [0.012, 0.2], [0.012, 0.24], [0, 0.24]], 6);
  }
  k.cyl('chrome', 10.74, -8.05, 0.75, 1.35, 0.014, 6);
  // 吧凳
  stool(k, 10.0, -6.3, 0.68); stool(k, 10.0, -5.5, 0.68); stool(k, 10.0, -4.7, 0.68);
  k.grid('rubber', [-1.7, 0.008, Z1 - 0.25], [3.4, 0, 0], [0, 0, -1.9], 4, 3);
  bin(k, 9.55, -3.1);

  // ==================== 休息区（东南，靠近落地窗） ====================
  k.grid('fabricLight', [8.7, 0.006, 1.0], [2.9, 0, 0], [0, 0, -3.8], 6, 8);
  sofa(k, 10.85, 2.6, -PI / 2, 2.3, 0.9);
  sofa(k, 9.3, 4.35, PI, 0.95, 0.9);
  k.rbox('marble', [9.75, 0.4, 2.75], [0.42, 0.025, 0.3], { bevel: 0.012 });
  k.lathe('metalDark', [9.75, 0, 2.75], [[0, 0], [0.26, 0], [0.26, 0.02], [0.05, 0.06], [0.04, 0.37], [0, 0.37]], 10);
  cup(k, 9.6, 0.425, 2.7, 0.9);
  k.box('plasticBlack', [9.92, 0.44, 2.8], [0.07, 0.012, 0.1]);
  // 落地灯
  k.lathe('metalDark', [11.2, 0, 0.9], [[0, 0], [0.18, 0], [0.18, 0.025], [0.03, 0.05], [0.022, 1.42], [0, 1.42]], 10);
  k.lathe('metalDark', [11.2, 1.42, 0.9], [[0.1, 0], [0.16, 0.28], [0.165, 0.3], [0.155, 0.3], [0.095, 0.01]], 12);
  k.lathe('eWash', [11.2, 1.42, 0.9], [[0.09, 0], [0.15, 0.26]], 12);
  planter(k, 11.1, 0.05, 0.34, 0.5, false);

  // 休息区补充：边几、杂志架
  k.rbox('marble', [11.12, 0.46, 4.0], [0.24, 0.025, 0.24], { bevel: 0.01 });
  k.cyl('metalDark', 11.12, 4.0, 0, 0.44, 0.045, 8);
  k.cyl('metalDark', 11.12, 4.0, 0, 0.02, 0.17, 10);
  k.box('metalDark', [8.92, 0.6, 3.3], [0.17, 0.3, 0.02]);
  for (let i = 0; i < 3; i++) k.box('fabricLight', [8.92, 0.48 + i * 0.07, 3.28], [0.13, 0.032, 0.006]);

  // ==================== 入口区 ====================
  planter(k, -3.9, 7.5, 0.5, 0.68, true);
  planter(k, 3.9, 7.5, 0.5, 0.68, true);
  for (const bx of [-2.7, 2.7]) {
    k.cyl('metalDark', bx, 6.3, 0, 0.05, 0.16, 10);
    k.cyl('chrome', bx, 6.3, 0.05, 1.15, 0.028, 8);
    k.lathe('eWash', [bx, 1.1, 6.3], [[0.03, 0], [0.09, 0.14], [0.092, 0.15]], 10);
  }
  pylon(k, -4.6, 5.6, 0.25);
  pylon(k, 7.9, 6.6, -0.25);
  planter(k, -6.6, 6.6, 0.46, 0.62, false);
  planter(k, 6.6, 6.6, 0.46, 0.62, false);
  planter(k, -10.3, 7.4, 0.52, 0.7, true);
  planter(k, 10.3, 7.4, 0.52, 0.7, true);
  planter(k, -9.6, -7.6, 0.5, 0.66, true);
  planter(k, 8.9, -7.5, 0.46, 0.6, true);
  bin(k, -5.0, 7.9);
  bin(k, 5.0, 7.9);
  // 入口雕塑：抛光钢环
  k.lathe('marble', [-8.6, 0, 6.4], [[0, 0], [0.42, 0], [0.45, 0.04], [0.4, 0.08], [0.34, 0.09], [0, 0.09]], 16);
  k.ring('eCyan', -8.6, 0.1, 6.4, 0.32, 0.37, 0, TAU, 16, 1);
  k.torus('chrome', [-8.6, 0.92, 6.4], 0.42, 0.045, 24, 7, { axis: 'z' });
  k.torus('chrome', [-8.6, 0.92, 6.4], 0.3, 0.035, 20, 7, { axis: 'y' });
  k.lathe('metalDark', [-8.6, 0.09, 6.4], [[0.1, 0], [0.1, 0.55], [0, 0.55]], 8);

  // 西北角（闸机之后）：消防柜 + 长凳 + 指示牌
  k.rbox('plasticRed', [11.74, 1.05, 6.6], [0.14, 0.36, 0.16], { bevel: 0.02 });
  k.box('metalDark', [11.59, 1.05, 6.6], [0.02, 0.4, 0.2]);
  k.rbox('woodDark', [-10.2, 0.42, -8.2], [0.9, 0.05, 0.22], { bevel: 0.02 });
  for (const s of [-1, 1]) k.cyl('metalDark', -10.2 + s * 0.7, -8.2, 0, 0.42, 0.032, 6);
  qXY(k, 'eWash', -11.82, 2.1, -6.4, 0.05, 1.4, 1);

  // ==================== 屏幕 ====================
  const SC = [];
  for (let i = 0; i < 3; i++) {
    SC.push({
      c: [X0 + 0.225, 3.38, ELEV_Z[i]], w: 0.52, h: 0.52, ry: PI / 2, kind: 'status', nobezel: true,
      title: 'ELEVATOR', lines: ['01  LOBBY', 'LIFT 0' + (i + 1)], color: [0.4, 0.85, 1.0], seed: 3 + i
    });
  }
  SC.push({
    c: [X0 + 0.045, 2.25, 6.9], w: 0.55, h: 0.62, ry: PI / 2, kind: 'map',
    title: 'DIRECTORY', lines: ['LOBBY  1F', 'WORKSHOP  B1', 'LOUNGE  TOP'], color: [0.35, 0.8, 1.0], seed: 11
  });
  SC.push({
    c: [-7.0, 4.2, Z0 + 0.045], w: 1.1, h: 1.05, ry: 0, kind: 'graph',
    title: 'AVENGERS TOWER', lines: ['POWER GRID  98%', 'SHIELD ARRAY  NOMINAL'], color: [0.35, 0.82, 1.0], seed: 5
  });
  SC.push({
    c: [7.0, 4.2, Z0 + 0.045], w: 1.1, h: 1.05, ry: 0, kind: 'bars',
    title: 'TOWER STATUS', lines: ['FLOORS  12', 'ALERT  ORANGE'], color: [0.4, 0.85, 1.0], seed: 7
  });
  SC.push({
    c: [RC.x - 0.52, 1.32, RC.z - 0.058], w: 0.5, h: 0.42, ry: 0, kind: 'list', nobezel: true,
    title: 'VISITOR', lines: ['Please sign in', 'Badge required'], color: [0.45, 0.86, 1.0], seed: 13
  });
  SC.push({
    c: [RC.x + 0.52, 1.32, RC.z - 0.058], w: 0.5, h: 0.42, ry: 0, kind: 'status', nobezel: true,
    title: 'QUEUE', lines: ['WAIT  03 MIN', 'DESK  02'], color: [0.45, 0.86, 1.0], seed: 17
  });
  SC.push({
    c: [sp[0] + Math.cos(signT) * 0.018, sp[1] + 0.05, sp[2] + Math.sin(signT) * 0.018], w: 0.38, h: 0.34, ry: PI / 2 - signT, kind: 'code', nobezel: true,
    title: 'CHECK-IN', lines: ['> READER READY', '> SWIPE BADGE'], color: [0.5, 1.0, 0.7], seed: 23
  });
  SC.push({
    c: [X1 - 0.045, 1.9, -4.3], w: 0.44, h: 0.38, ry: -PI / 2, kind: 'list',
    title: 'PANTRY', lines: ['Coffee  Ready', 'Micro  Ready'], color: [0.95, 0.78, 0.5], seed: 29
  });
  SC.push({
    c: [-4.6, 1.44, 5.64], w: 0.4, h: 0.6, ry: 0, kind: 'map',
    title: '1F GUIDE', lines: ['RECEPTION', 'ELEVATORS', 'PANTRY'], color: [0.4, 0.85, 1.0], seed: 31
  });
  SC.push({
    c: [7.9, 1.44, 6.64], w: 0.4, h: 0.6, ry: 0, kind: 'radar',
    title: 'SECURITY', lines: ['ALL CLEAR', 'GATES ARMED'], color: [0.45, 1.0, 0.7], seed: 37
  });
  SC.push({
    c: [GATE_X + 0.175, 1.03, GATE_Z[1] + 0.28], w: 0.1, h: 0.2, ry: PI / 2, kind: 'wave', nobezel: true,
    title: 'GATE', lines: ['OK'], color: [0.4, 1.0, 0.6], seed: 41
  });
  SC.push({
    c: [GATE_X + 0.175, 1.03, GATE_Z[2] + 0.28], w: 0.1, h: 0.2, ry: PI / 2, kind: 'wave', nobezel: true,
    title: 'GATE', lines: ['OK'], color: [0.4, 1.0, 0.6], seed: 43
  });
  // 简报台主屏（倾斜）
  SC.push({
    c: [0, 0.998, PODIUM.z + 0.816], w: 0.62, h: 0.44, ry: 0, rx: -40 * DEG, kind: 'list',
    title: 'DAILY BRIEF', lines: ['ALERT LEVEL  ORANGE', 'REPORT TO  PODIUM'], color: [0.45, 0.88, 1.0], seed: 51
  });
  // 前台工作站屏（朝向台内）
  for (const t of [205 * DEG, 320 * DEG]) {
    const p = polarY(DESK.x, DESK.z, DESK.rIn - 0.30, t, DESK.top);
    SC.push({
      c: [p[0] - Math.cos(t) * 0.026, p[1] + 0.19, p[2] - Math.sin(t) * 0.026],
      w: 0.30, h: 0.24, ry: PI / 2 - t + PI, kind: 'status', nobezel: true,
      title: 'TASK', lines: ['QUEUE  02'], color: [0.45, 0.86, 1.0], seed: 55
    });
  }
  // 屏幕背板（不让屏幕悬空）
  for (const s of SC) {
    if (s.nobezel) continue;
    const R = screenRot(s.ry, s.rx || 0);
    const nrm = [R[2], R[5], R[8]];
    const w = s.w / 2 + 0.03, h = s.h / 2 + 0.03;
    k.box('plasticBlack', [s.c[0] - nrm[0] * 0.024, s.c[1] - nrm[1] * 0.024, s.c[2] - nrm[2] * 0.024], [w, h, 0.018], { rot: R });
  }
  screens.push(...SC);

  // ==================== 标志（官方 A 字标矢量，形状由 runtime 贴图绘制） ====================
  const LZ = Z0 + 0.13;
  const SIGN_H = 5.4, SIGN_W = SIGN_H * LOGO_W / LOGO_H;
  const SY = 4.45, SHW = SIGN_W / 2 + 0.26, SHH = SIGN_H / 2 + 0.26;
  // 深色底板：标志直接发光在暗底上。底板只有边缘顶点，旁边不能放发光边框，否则整块板会被顶到亮度上限变成灰白。
  k.rbox('plasticBlack', [0, SY, LZ - 0.02], [SHW, SHH, 0.02], { bevel: 0.02 });
  const logo = { c: [0, SY, LZ + 0.03], h: SIGN_H, power: 1.9 };

  // ==================== 灯光 ====================
  pointLights.push({ pos: [0, 3.4, -2], color: [0.72, 0.86, 1.0], power: 6.0, r: 1.4 });
  pointLights.push({ pos: [0, 4.5, -6.2], color: [0.5, 0.8, 1.0], power: 3.2, r: 1.2 });   // 离墙远一点，否则标志背后的墙会被打成过曝
  pointLights.push({ pos: [-11.0, 2.8, 0.4], color: [1.0, 0.88, 0.68], power: 3.2, r: 1.0 });
  pointLights.push({ pos: [10.6, 2.1, -5.8], color: [1.0, 0.95, 0.88], power: 3.6, r: 0.8 });
  pointLights.push({ pos: [RC.x, 2.3, RC.z], color: [0.86, 0.92, 1.0], power: 3.4, r: 0.8 });
  pointLights.push({ pos: [0, 2.4, 1.6], color: [0.8, 0.88, 1.0], power: 3.2, r: 0.9 });
  pointLights.push({ pos: [0, 2.6, 6.4], color: [0.85, 0.9, 1.0], power: 3.2, r: 1.0 });
  pointLights.push({ pos: [-5.0, 2.6, -6.0], color: [0.55, 0.8, 1.0], power: 2.8, r: 0.9 });
  pointLights.push({ pos: [5.0, 2.6, -6.0], color: [0.55, 0.8, 1.0], power: 2.8, r: 0.9 });
  pointLights.push({ pos: [-8.2, 2.4, 2.0], color: [0.7, 0.85, 1.0], power: 2.6, r: 0.9 });
  pointLights.push({ pos: [9.8, 2.4, 2.4], color: [1.0, 0.88, 0.7], power: 2.8, r: 0.9 });
  pointLights.push({ pos: [11.2, 1.7, 0.9], color: [1.0, 0.86, 0.64], power: 2.4, r: 0.25 });
  pointLights.push({ pos: [-8.6, 1.1, 6.4], color: [0.8, 0.9, 1.0], power: 2.2, r: 0.25 });
  pointLights.push({ pos: [-7.0, 3.0, -6.2], color: [0.6, 0.85, 1.0], power: 2.8, r: 0.9 });
  pointLights.push({ pos: [0, 2.2, -6.4], color: [0.55, 0.8, 1.0], power: 2.6, r: 0.8 });
  pointLights.push({ pos: [-4.6, 2.2, 5.6], color: [0.6, 0.84, 1.0], power: 2.2, r: 0.6 });
  pointLights.push({ pos: [7.9, 2.2, 6.6], color: [0.6, 0.84, 1.0], power: 2.2, r: 0.6 });
  for (const [gx, gz] of [[-7.4, -3.6], [7.4, -3.6], [-7.4, 3.6], [7.4, 3.6], [-4.6, 0], [4.6, 0], [-10.2, 0], [10.2, 0], [-4.6, -6], [4.6, -6]]) {
    pointLights.push({ pos: [gx, 6.6, gz], color: [1.0, 0.88, 0.72], power: 2.4, r: 0.1 });
  }

  glows.push({ pos: [0, 6.1, DESK.z], color: [1.0, 0.93, 0.82], size: 7.0, power: 0.15 });
  glows.push({ pos: [0, 4.45, Z0 + 0.4], color: [0.35, 0.7, 1.0], size: 7.0, power: 0.06 });   // 标志自带发光，这里只留一点很淡的晕
  glows.push({ pos: [11.2, 1.62, 0.9], color: [1.0, 0.85, 0.62], size: 2.2, power: 0.4 });
  glows.push({ pos: [-8.6, 0.95, 6.4], color: [0.4, 0.85, 1.0], size: 2.0, power: 0.3 });
  for (const [gx, gz] of downs) glows.push({ pos: [gx, 6.88, gz], color: [1.0, 0.9, 0.75], size: 1.3, power: 0.2 });
  for (const ez of ELEV_Z) glows.push({ pos: [X0 + 0.5, 1.4, ez], color: [1.0, 0.85, 0.55], size: 1.6, power: 0.32 });
  glows.push({ pos: [0, 0.5, PODIUM.z], color: [0.4, 0.85, 1.0], size: 2.4, power: 0.4 });
  glows.push({ pos: [10.7, 1.2, -7.3], color: [1.0, 0.9, 0.75], size: 1.2, power: 0.25 });

  // ==================== 碰撞体 ====================
  const circles = [];
  const nArc = 20;
  for (let i = 0; i < nArc; i++) {
    const t = a0 + (a1 - a0) * (i + 0.5) / nArc;
    const p = polar(DESK.x, DESK.z, (DESK.rIn + DESK.rOut) / 2, t);
    circles.push({ x: p[0], z: p[1], r: 0.5 });
  }
  circles.push({ x: PODIUM.x, z: PODIUM.z, r: PODIUM.r + 0.05 });
  for (const [cx, cz] of [[-7.2, -5.4], [7.2, -5.4], [-7.2, 5.4], [7.2, 5.4]]) circles.push({ x: cx, z: cz, r: 0.48 });
  circles.push({ x: 10.0, z: -6.3, r: 0.22 }); circles.push({ x: 10.0, z: -5.5, r: 0.22 }); circles.push({ x: 10.0, z: -4.7, r: 0.22 });
  circles.push({ x: -6.6, z: 6.6, r: 0.5 }); circles.push({ x: 6.6, z: 6.6, r: 0.5 });
  circles.push({ x: -10.3, z: 7.4, r: 0.56 }); circles.push({ x: 10.3, z: 7.4, r: 0.56 });
  circles.push({ x: -9.6, z: -7.6, r: 0.54 }); circles.push({ x: 8.9, z: -7.5, r: 0.5 });
  circles.push({ x: -8.6, z: 6.4, r: 0.5 });
  circles.push({ x: -5.0, z: 7.9, r: 0.22 }); circles.push({ x: 5.0, z: 7.9, r: 0.22 });
  circles.push({ x: 9.55, z: -3.1, r: 0.22 });
  circles.push({ x: 3.4, z: 4.9, r: 0.14 }); circles.push({ x: 3.4, z: 2.5, r: 0.14 });
  circles.push({ x: 7.0, z: 4.9, r: 0.14 }); circles.push({ x: 7.0, z: 2.5, r: 0.14 });
  circles.push({ x: 9.75, z: 2.75, r: 0.3 });
  circles.push({ x: 11.2, z: 0.9, r: 0.2 });
  circles.push({ x: 11.1, z: 0.05, r: 0.36 });
  circles.push({ x: -4.6, z: 5.6, r: 0.28 }); circles.push({ x: 7.9, z: 6.6, r: 0.28 });
  circles.push({ x: 11.74, z: 6.6, r: 0.18 });
  circles.push({ x: -6.2, z: -8.0, r: 0.54 }); circles.push({ x: 6.2, z: -8.0, r: 0.54 });
  circles.push({ x: -3.9, z: 7.5, r: 0.54 }); circles.push({ x: 3.9, z: 7.5, r: 0.54 });
  circles.push({ x: -2.7, z: 6.3, r: 0.16 }); circles.push({ x: 2.7, z: 6.3, r: 0.16 });
  circles.push({ x: 11.12, z: 4.0, r: 0.26 });

  const boxes = [];
  boxes.push([RC.x - 1.55, RC.x + 1.55, RC.z - 0.45, RC.z + 0.45]);
  boxes.push([10.5, 11.9, -8.7, -3.3]);
  for (const gz of GATE_Z) boxes.push([GATE_X - 0.18, GATE_X + 0.18, gz - 0.57, gz + 0.57]);
  for (const ez of ELEV_Z) boxes.push([X0, X0 + 0.28, ez - 1.08, ez + 1.08]);
  boxes.push([10.35, 11.35, 1.4, 3.8]);
  boxes.push([8.75, 9.85, 3.85, 4.85]);
  boxes.push([-11.2, -8.8, 6.35, 6.85]);
  boxes.push([-11.3, -9.1, -8.5, -7.9]);
  boxes.push([-6.95, -5.05, -7.25, -6.75]);
  boxes.push([5.05, 6.95, -7.25, -6.75]);
  boxes.push([-4.15, -3.65, 7.05, 7.95]);
  boxes.push([3.65, 4.15, 7.05, 7.95]);

  // ==================== 大堂里的几件原创物件（靠标签和管家的话点题，不做角色形象和徽记） ====================
  // 长凳上的银色手提箱
  k.rbox('chrome', [6.25, 0.57, -7.0], [0.25, 0.075, 0.17], { bevel: 0.022 });
  k.box('metalDark', [6.25, 0.57, -6.828], [0.255, 0.012, 0.004]);
  for (const sx of [-0.13, 0.13]) k.box('metalDark', [6.25 + sx, 0.585, -6.824], [0.022, 0.018, 0.006]);
  k.tube('metalDark', [[6.17, 0.57, -6.83], [6.17, 0.57, -6.79], [6.33, 0.57, -6.79], [6.33, 0.57, -6.83]], 0.008, 4);
  // 电梯口的落地告示牌
  const NT = { x: -11.25, z: -1.40 };
  k.rbox('plasticWhite', [NT.x, 0.62, NT.z], [0.022, 0.40, 0.26], { bevel: 0.010 });
  k.box('plasticRed', [NT.x + 0.024, 0.90, NT.z], [0.003, 0.055, 0.26]);
  for (const dy of [0.70, 0.60, 0.50]) k.box('plasticBlack', [NT.x + 0.024, dy, NT.z], [0.003, 0.012, 0.19]);
  for (const sz of [-0.2, 0.2]) k.box('metalDark', [NT.x, 0.11, NT.z + sz], [0.14, 0.11, 0.018]);
  // 今日值班牌：入口西侧的立牌，朝南（进门就能看到）
  const RS = { x: -1.12, z: 4.35 };
  k.rbox('panelDark', [RS.x, 0.98, RS.z], [0.36, 0.98, 0.055], { bevel: 0.02 });
  k.box('metalDark', [RS.x, 0.02, RS.z], [0.42, 0.02, 0.18]);
  qXY(k, 'eCyan', RS.x, 1.90, RS.z + 0.058, 0.60, 0.014, 1);
  screens.push({ c: [RS.x, 1.32, RS.z + 0.060], w: 0.58, h: 0.92, ry: 0, kind: 'list', title: 'DUTY ROSTER', lines: ['6 on file', '2 on site', '3 off world', '1 in vents'], color: [0.45, 0.85, 1.0] });
  boxes.push([RS.x - 0.42, RS.x + 0.42, RS.z - 0.16, RS.z + 0.16]);
  // 全息大厦模型：入口东侧的展示台，线框勾出这栋楼的轮廓
  const MD = { x: 2.20, z: 5.20 };
  k.lathe('metalDark', [MD.x, 0, MD.z], [[0, 0], [0.42, 0], [0.42, 0.05], [0.30, 0.10], [0.26, 0.78], [0.34, 0.84], [0.34, 0.88], [0, 0.88]], 14);
  k.ring('eCyan', MD.x, 0.884, MD.z, 0.27, 0.325, 0, TAU, 20, 1);
  const mdP = (lx, ly, lz) => [MD.x + lx, 0.96 + ly, MD.z + lz];
  const lv = [[0.00, 0.13, 0.10], [0.36, 0.12, 0.095], [0.66, 0.10, 0.085], [0.92, 0.085, 0.07]];
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    k.tube('eCyan', lv.map((l) => mdP(sx * l[1], l[0], sz * l[2])), 0.005, 3);
  }
  for (const l of lv) k.tube('eCyan', [mdP(-l[1], l[0], -l[2]), mdP(l[1], l[0], -l[2]), mdP(l[1], l[0], l[2]), mdP(-l[1], l[0], l[2]), mdP(-l[1], l[0], -l[2])], 0.004, 3);
  k.tube('eCyan', [mdP(-0.02, 0.92, 0), mdP(-0.02, 1.08, 0)], 0.004, 3);
  k.ring('eCyan', MD.x + 0.16, 0.96 + 0.66, MD.z + 0.02, 0.035, 0.075, 0, TAU, 10, 1);
  circles.push({ x: MD.x, z: MD.z, r: 0.46 });

  // ==================== 交互点 ====================
  const cardReader = [cr[0], cr[1] + 0.03, cr[2]];
  const cardDir = [-Math.sin(CARD_T), Math.cos(CARD_T)];

  const hotspots = [
    { id: 'clockin', pos: [cr[0], cr[1] + 0.16, cr[2]], r: 2.4, label: '前台 · 刷工牌打卡', stand: [-3.25, 0.28] },
    { id: 'brief', pos: [0, 1.02, PODIUM.z + 0.83], r: 3.0, label: '全息简报台', stand: [0, -0.45] },
    { id: 'reception', pos: [RC.x, 1.16, RC.z + 0.42], r: 2.4, label: '访客登记台', stand: [RC.x, 5.2] },
    { id: 'pantry', pos: [11.0, 1.36, -7.3], r: 2.2, label: '茶水间', stand: [9.7, -7.3] },
    { id: 'elevator', pos: [X0 + 0.5, 1.45, ELEV_Z[1]], r: 2.4, label: '电梯', stand: [-10.3, 0.4] }
  ];

  const eggs = [
    { id: 'logo', pos: [0, 4.45, Z0 + 0.24], r: 2.6, label: 'A 字标志', stand: [0, -4.9] },
    { id: 'colleagueA', pos: [4.6, 1.35, 1.2], r: 2.4, label: '全息同事', stand: [4.6, 2.5] },
    { id: 'colleagueB', pos: [-4.6, 1.35, -1.6], r: 2.4, label: '全息同事', stand: [-4.6, -0.3] },
    { id: 'window', pos: [0, 1.3, Z1 - 0.15], r: 2.4, label: '落地窗', stand: [0, 7.4] },
    { id: 'case', pos: [6.25, 0.75, -7.0], r: 2.4, label: '银色手提箱', stand: [6.25, -5.85] },
    { id: 'notice', pos: [NT.x, 0.95, NT.z], r: 2.4, label: '电梯口的告示', stand: [NT.x + 1.25, NT.z] },
    { id: 'roster', pos: [RS.x, 1.90, RS.z + 0.06], r: 2.4, label: '今日值班牌', stand: [RS.x, RS.z + 1.25] },
    { id: 'model', pos: [MD.x, 1.45, MD.z], r: 2.4, label: '全息大厦模型', stand: [MD.x + 0.1, MD.z + 1.2] }
  ];

  const holos = [
    { id: 'butler', pos: [PODIUM.x, 0, PODIUM.z], h: 1.75, kind: 'butler' },
    { id: 'colleagueA', pos: [4.6, 0, 1.2], h: 1.72, kind: 'agent' },
    { id: 'colleagueB', pos: [-4.6, 0, -1.6], h: 1.78, kind: 'agent' }
  ];

  const elevator = { pos: [X0 + 0.5, 1.45, ELEV_Z[1]], r: 2.4, stand: [-10.3, 0.4] };

  return {
    kit: k,
    pointLights: pointLights,
    circles: circles,
    boxes: boxes,
    hotspots: hotspots,
    eggs: eggs,
    holos: holos,
    glows: glows,
    elevator: elevator,
    dynamics: [],
    screens: addScreens(k, screens),
    cardReader: cardReader,
    cardDir: cardDir,
    logo: logo
  };
}
