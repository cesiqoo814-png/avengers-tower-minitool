// 世界：天空、地面、城市（实例化）、大厦外景。室内外共用天空与城市。
// 大厦轮廓按电影剧照还原：左侧直上、屋顶向右斜切、上部向东挑出一段（挂 A 字标志）、
// 挑出段下方是一条长长的弧形斜撑，右侧挑出圆形停机坪。
import * as THREE from 'three';
import { skyMaterial, facadeMaterial, groundMaterial, emissiveMaterial, logoMaterial } from './gfx.js';
import { LOGO_W, LOGO_H } from '../shared/logo.js';
import { GLOW_LAYER } from './post.js';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 把 (x,y) 平面上的简单多边形沿 z 拉伸成棱柱，法线一律朝外（支持凹多边形）。
function prismZ(profile, z0, z1) {
  const n = profile.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = profile[i], b = profile[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const ccw = area > 0;
  const pos = [], nrm = [], idx = [];
  for (let i = 0; i < n; i++) {
    const a = profile[i], b = profile[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const nx = ccw ? dy / l : -dy / l, ny = ccw ? -dx / l : dx / l;
    const base = pos.length / 3;
    pos.push(a[0], a[1], z0, b[0], b[1], z0, b[0], b[1], z1, a[0], a[1], z1);
    for (let k = 0; k < 4; k++) nrm.push(nx, ny, 0);
    if (ccw) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  // 耳切三角化
  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  const tris = [];
  const inside = (p, a, b, c) => {
    const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]);
    const d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]);
    const d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  let guard = 0;
  while (order.length > 3 && guard++ < 5000) {
    let cut = false;
    for (let i = 0; i < order.length; i++) {
      const i0 = order[(i + order.length - 1) % order.length], i1 = order[i], i2 = order[(i + 1) % order.length];
      const a = profile[i0], b = profile[i1], c = profile[i2];
      const cr = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if ((ccw ? cr : -cr) <= 1e-10) continue;
      let ok = true;
      for (const j of order) {
        if (j === i0 || j === i1 || j === i2) continue;
        if (inside(profile[j], a, b, c)) { ok = false; break; }
      }
      if (!ok) continue;
      tris.push([i0, i1, i2]);
      order.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (order.length === 3) tris.push([order[0], order[1], order[2]]);
  for (const t of tris) {
    const A = profile[t[0]], B = profile[t[1]], C = profile[t[2]];
    for (const [z, nz] of [[z1, 1], [z0, -1]]) {
      const base = pos.length / 3;
      pos.push(A[0], A[1], z, B[0], B[1], z, C[0], C[1], z);
      for (let k = 0; k < 3; k++) nrm.push(0, 0, nz);
      const front = (ccw ? 1 : -1) === nz;
      if (front) idx.push(base, base + 1, base + 2); else idx.push(base, base + 2, base + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

function boxAt(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

// 车削体（绕 y 轴），prof: [[r, y], ...]，外侧在右手边
function latheAt(prof, x, y, z, seg) {
  const pts = prof.map((p) => new THREE.Vector2(p[0], p[1]));
  const g = new THREE.LatheGeometry(pts, seg || 48);
  g.translate(x, y, z);
  return g;
}

// 大厦主轮廓（x 向右 / 东，y 向上），沿 z 拉伸
const TOWER = [
  [-14, 0], [-14, 244],
  [-6, 238], [8, 226], [22, 214], [34, 204],
  [44, 197], [47, 192], [47, 179],
  [43, 173], [36, 168],
  [30, 160], [25.5, 150], [22, 139], [19.4, 127], [17.6, 114], [16.4, 100],
  [15.7, 86], [15.3, 72], [15, 58], [15, 0]
];

export function createWorld() {
  const group = new THREE.Group();
  const rnd = mulberry32(20261218);

  // 天空
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), skyMaterial());
  sky.renderOrder = -10; sky.frustumCulled = false;
  group.add(sky);

  // 地面
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30000, 30000), groundMaterial());
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.06;
  group.add(ground);

  // ---------- 城市 ----------
  // 镜头在大厦 220–620 m 外环绕，所以近处只放矮楼（低于镜头高度，不挡大厦），
  // 高楼全部放在大厦背后（北侧），天际线才有层次。
  const list = [];
  const BLOCK = 76;
  for (let bx = -9; bx <= 9; bx++) {
    for (let bz = -9; bz <= 9; bz++) {
      const cx = bx * BLOCK, cz = bz * BLOCK, d = Math.hypot(cx, cz);
      if (d < 150) continue;
      const n = 2 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const w = 16 + rnd() * 26, dp = 16 + rnd() * 26;
        const ox = (rnd() - 0.5) * (BLOCK - 22 - w), oz = (rnd() - 0.5) * (BLOCK - 22 - dp);
        const dd = Math.hypot(cx + ox, cz + oz);
        if (dd < 150) continue;
        let h;
        if (dd < 340) h = 10 + rnd() * 24;
        else if (dd < 520) h = 20 + rnd() * 46;
        else h = 14 + rnd() * 40;
        list.push({ x: cx + ox, z: cz + oz, w: w, d: dp, h: h, seed: rnd() });
      }
    }
  }
  // 剧照里那几栋有性格的邻居：全部在北侧 / 东西两侧，不挡默认视角
  for (const [lx, lz, lw, ld, lh] of [
    [150, -300, 40, 36, 152], [172, -318, 26, 24, 178],
    [-190, -250, 46, 34, 118], [-250, -120, 38, 38, 132],
    [-150, -400, 34, 34, 168], [120, -420, 40, 30, 196], [10, -470, 30, 30, 150],
    [300, -180, 36, 36, 132], [-330, -160, 38, 34, 118], [280, 120, 34, 34, 104]
  ]) list.push({ x: lx, z: lz, w: lw, d: ld, h: lh, seed: rnd() });
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  const seeds = new Float32Array(list.length);
  const city = new THREE.InstancedMesh(box, facadeMaterial({ lit: 0.26, cellW: 1.9, cellH: 3.5, fx: 0.12, fy: 0.2 }), list.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  list.forEach((b, i) => {
    m.compose(p.set(b.x, 0, b.z), q.identity(), s.set(b.w, b.h, b.d));
    city.setMatrixAt(i, m); seeds[i] = b.seed;
  });
  city.instanceMatrix.needsUpdate = true;
  box.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  city.frustumCulled = false;
  group.add(city);

  // ---------- 大厦 ----------
  const tower = new THREE.Group();
  const shaftMat = facadeMaterial({
    cellW: 1.5, cellH: 4.4, lit: 0.05, glass: [0.014, 0.022, 0.038], refl: 0.30,
    frame: [0.008, 0.01, 0.014], hazeK: 0.00045, fx: 0.028, fy: 0.014
  });
  const finMat = facadeMaterial({
    cellW: 1.8, cellH: 4.4, lit: 0.06, glass: [0.016, 0.024, 0.04], refl: 0.42,
    frame: [0.012, 0.014, 0.02], hazeK: 0.00045, fx: 0.04, fy: 0.02
  });
  const podiumMat = facadeMaterial({
    cellW: 3.2, cellH: 4.0, lit: 0.24, glass: [0.05, 0.06, 0.08], refl: 0.6,
    frame: [0.02, 0.02, 0.024], hazeK: 0.00045, fx: 0.1, fy: 0.18
  });

  // 裙楼 + 入口雨棚
  tower.add(new THREE.Mesh(boxAt(54, 18, 54, 0, 9, 0), podiumMat));
  tower.add(new THREE.Mesh(boxAt(26, 0.8, 12, 0, 7.4, 31), podiumMat));
  tower.add(new THREE.Mesh(boxAt(22, 0.3, 0.4, 0, 7.0, 36.9), emissiveMaterial([1.0, 0.86, 0.62], 9)));

  // 主体（挑出段 + 弧形斜撑 + 斜切屋顶）
  tower.add(new THREE.Mesh(prismZ(TOWER, -15, 15), shaftMat));
  // 背侧收进去的一片，让侧影有两层厚度
  tower.add(new THREE.Mesh(boxAt(8, 206, 22, -18, 103, 0), finMat));
  tower.add(new THREE.Mesh(boxAt(10, 150, 20, 19, 75, 0), finMat));

  // 停机坪：薄圆盘 + 向内收的弧形底
  const padX = 50, padY = 174;
  // 轮廓必须自下而上（LatheGeometry 在这个方向才生成朝外的面）
  tower.add(new THREE.Mesh(latheAt([
    [0, -9], [5, -7.6], [10, -5.2], [14.2, -2.4], [16.8, -0.6], [17.5, 0.5], [17, 1.4], [0, 1.4]
  ], padX, padY, 0, 56), podiumMat));
  const padRing = new THREE.Mesh(new THREE.RingGeometry(11.2, 12.0, 64), emissiveMaterial([1.0, 0.85, 0.6], 8));
  padRing.rotation.x = -Math.PI / 2; padRing.position.set(padX, padY + 1.45, 0); tower.add(padRing);
  const padMark = new THREE.Mesh(new THREE.RingGeometry(4.2, 4.9, 48), emissiveMaterial([0.55, 0.85, 1.0], 6));
  padMark.rotation.x = -Math.PI / 2; padMark.position.set(padX, padY + 1.45, 0); tower.add(padMark);

  // 竖向灯带：贴在前立面的两条棱上（剧照里最抢眼的那两道光）
  const eLine = emissiveMaterial([1.0, 0.9, 0.72], 10);
  const eCool = emissiveMaterial([0.55, 0.85, 1.0], 6);
  for (const sx of [-13.4, 14.4]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.45, 168, 0.45), eLine);
    strip.position.set(sx, 84, 15.25); tower.add(strip);
  }
  // 挑出段上下沿的灯线
  for (const [y, x0, x1] of [[197, -14, 44], [179, -14, 46]]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.5, 0.4), eCool);
    band.position.set((x0 + x1) / 2, y, 15.25); tower.add(band);
  }
  // 楼层灯带
  for (const y of [42, 84, 126, 168]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(29.6, 0.45, 0.4), eCool);
    band.position.set(0.5, y, 15.25); tower.add(band);
  }

  // A 字标志：官方 A 字标矢量（形状来自 shared/logo.js，贴图由 gfx.logoMaterial 绘制）
  const LX = 16, LY = 188, LZ = 15.3;
  const SIGN_H = 31;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(SIGN_H * LOGO_W / LOGO_H, SIGN_H), logoMaterial([0.78, 0.92, 1.0], 3.3));
  sign.position.set(LX, LY, LZ + 0.25); tower.add(sign);

  // 塔顶天线与航空障碍灯
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.8, 40, 10), podiumMat);
  mast.position.set(-9, 262, 0); tower.add(mast);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.0, 12, 8), emissiveMaterial([1.0, 0.85, 0.6], 10));
  beacon.position.set(-9, 282.5, 0); tower.add(beacon);
  group.add(tower);

  // 外景全部进辉光图层：天空的太阳、幕墙亮窗、灯带都靠亮度阈值筛出来
  group.traverse(function (o) { o.layers.enable(GLOW_LAYER); });

  return { group: group, tower: tower, sky: sky, city: city, ground: ground, sign: sign };
}
