// 纯数组几何构建器：运行时与构建期烘焙共用，保证顶点顺序一致。
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const rotY = (a) => [Math.cos(a), 0, -Math.sin(a)];
const rotZ = (a) => [Math.cos(a), Math.sin(a), 0];

export class MeshKit {
  constructor() { this.parts = {}; this.order = []; }

  part(m) {
    let p = this.parts[m];
    if (!p) { p = this.parts[m] = { pos: [], nrm: [], uv: [], idx: [] }; this.order.push(m); }
    return p;
  }

  // 参数化网格：o 原点，u/v 边向量，nu/nv 细分数。默认法线 = normalize(u x v)。
  grid(mat, o, u, v, nu, nv, opt) {
    opt = opt || {};
    const p = this.part(mat);
    const n0 = norm(cross(u, v));
    const base = p.pos.length / 3;
    const uLen = len(u), vLen = len(v);
    const s = opt.uvScale || 1;
    const ou = opt.uvOff ? opt.uvOff[0] : 0, ov = opt.uvOff ? opt.uvOff[1] : 0;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const a = i / nu, b = j / nv;
        if (opt.posFn) {
          const q = opt.posFn(a, b);
          p.pos.push(q[0], q[1], q[2]);
        } else {
          p.pos.push(o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b);
        }
        const n = opt.normalFn ? opt.normalFn(a, b) : n0;
        p.nrm.push(n[0], n[1], n[2]);
        if (opt.uvFn) { const q = opt.uvFn(a, b); p.uv.push(q[0] / s + ou, q[1] / s + ov); }
        else p.uv.push((a * uLen) / s + ou, (b * vLen) / s + ov);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b = a + 1, c = a + (nu + 1), d = c + 1;
        if (opt.flip) p.idx.push(a, d, b, a, c, d); else p.idx.push(a, b, d, a, d, c);
      }
    }
  }

  // 轴对齐或绕中心旋转的盒子。c 中心，h 半尺寸，opt.rot 为 3x3 行主序矩阵。
  box(mat, c, h, opt) {
    opt = opt || {};
    const cell = opt.cell || 0;
    const skip = opt.skip || [];
    const R = opt.rot || null;
    const x0 = c[0] - h[0], x1 = c[0] + h[0], y0 = c[1] - h[1], y1 = c[1] + h[1], z0 = c[2] - h[2], z1 = c[2] + h[2];
    const dx = h[0] * 2, dy = h[1] * 2, dz = h[2] * 2;
    const faces = {
      px: [[x1, y0, z1], [0, 0, -dz], [1, 0, 0], dz, dy],
      nx: [[x0, y0, z0], [0, 0, dz], [-1, 0, 0], dz, dy],
      py: [[x0, y1, z1], [dx, 0, 0], [0, 1, 0], dx, dz],
      ny: [[x0, y0, z0], [dx, 0, 0], [0, -1, 0], dx, dz],
      pz: [[x0, y0, z1], [dx, 0, 0], [0, 0, 1], dx, dy],
      nz: [[x1, y0, z0], [-dx, 0, 0], [0, 0, -1], dx, dy]
    };
    const names = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
    for (let k = 0; k < 6; k++) {
      const f = faces[names[k]];
      if (skip.indexOf(names[k]) >= 0) continue;
      let o = f[0], u = f[1], n = f[2];
      // v 的方向 = n × û，长度取该面的另一条边长（f[4]），否则方盒会被拉成巨大的三角形
      const ul = len(u) || 1;
      let v = cross(n, [u[0] / ul, u[1] / ul, u[2] / ul]).map((x) => x * f[4]);
      if (R) {
        const mv = (a) => [R[0] * a[0] + R[1] * a[1] + R[2] * a[2], R[3] * a[0] + R[4] * a[1] + R[5] * a[2], R[6] * a[0] + R[7] * a[1] + R[8] * a[2]];
        const d = mv(sub(o, c));
        o = [c[0] + d[0], c[1] + d[1], c[2] + d[2]];
        u = mv(u); v = mv(v);
      }
      const nu = cell ? Math.max(1, Math.round(f[3] / cell)) : 1;
      const nv = cell ? Math.max(1, Math.round(f[4] / cell)) : 1;
      this.grid(mat, o, u, v, nu, nv, opt);
    }
  }

  // 竖直圆柱侧面（可只取一段弧）。角度：点 = (cx + r cosθ, y, cz + r sinθ)。
  cyl(mat, cx, cz, y0, y1, r, seg, opt) {
    opt = opt || {};
    const a0 = opt.a0 === undefined ? 0 : opt.a0, a1 = opt.a1 === undefined ? Math.PI * 2 : opt.a1;
    const inward = !!opt.inward;
    const cell = opt.cell || 0;
    const nv = cell ? Math.max(1, Math.round((y1 - y0) / cell)) : 1;
    // 注意：绕序在 inward=false 时正面朝外，所以法线也要朝外（曾经写反，导致圆柱被当成内表面打光）
    const sgn = inward ? -1 : 1;
    this.grid(mat, [cx, y0, cz], [0, 0, 0], [0, y1 - y0, 0], seg, nv, {
      flip: !inward,
      uvScale: opt.uvScale,
      uvFn: (a, b) => [a * (a1 - a0) * r, b * (y1 - y0)],
      normalFn: (a) => {
        const th = a0 + (a1 - a0) * a;
        const c = Math.cos(th), s = Math.sin(th);
        return [c * sgn, 0, s * sgn];
      },
      posFn: (a, b) => {
        const th = a0 + (a1 - a0) * a;
        return [cx + r * Math.cos(th), y0 + (y1 - y0) * b, cz + r * Math.sin(th)];
      }
    });
  }

  // 水平圆环面。up=true 朝上，false 朝下。
  ring(mat, cx, y, cz, r0, r1, a0, a1, seg, nr, opt) {
    opt = opt || {};
    const up = opt.up !== false;
    this.grid(mat, [cx, y, cz], [0, 0, 0], [0, 0, 0], seg, nr, {
      flip: !up,
      uvScale: opt.uvScale,
      normalFn: () => (up ? [0, 1, 0] : [0, -1, 0]),
      uvFn: (a, b) => { const th = a0 + (a1 - a0) * a, r = r0 + (r1 - r0) * b; return [r * Math.cos(th), r * Math.sin(th)]; },
      posFn: (a, b) => {
        const th = a0 + (a1 - a0) * a, r = r0 + (r1 - r0) * b;
        return [cx + r * Math.cos(th), y, cz + r * Math.sin(th)];
      }
    });
  }

  // 竖直圆环面（XY 平面），facing=1 朝 +z，-1 朝 -z。
  ringXY(mat, cx, cy, z, r0, r1, a0, a1, seg, nr, opt) {
    opt = opt || {};
    const facing = opt.facing === undefined ? 1 : opt.facing;
    this.grid(mat, [cx, cy, z], [0, 0, 0], [0, 0, 0], seg, nr, {
      flip: facing > 0,
      uvScale: opt.uvScale,
      normalFn: () => [0, 0, facing > 0 ? 1 : -1],
      uvFn: (a, b) => { const th = a0 + (a1 - a0) * a, r = r0 + (r1 - r0) * b; return [r * Math.cos(th), r * Math.sin(th)]; },
      posFn: (a, b) => {
        const th = a0 + (a1 - a0) * a, r = r0 + (r1 - r0) * b;
        return [cx + r * Math.cos(th), cy + r * Math.sin(th), z];
      }
    });
  }

  // 球（可压扁），法线朝外。
  sphere(mat, c, r, seg, rows, opt) {
    opt = opt || {};
    const cx = c[0], cy = c[1], cz = c[2];
    const sy = opt.sy || 1;
    this.grid(mat, [cx, cy, cz], [0, 0, 0], [0, 0, 0], seg, rows, {
      flip: false,
      uvScale: opt.uvScale,
      uvFn: (a, b) => [a * Math.PI * 2 * r, b * Math.PI * r],
      posFn: (a, b) => {
        const th = a * Math.PI * 2, ph = b * Math.PI;
        return [cx + r * Math.sin(ph) * Math.cos(th), cy + r * sy * Math.cos(ph), cz + r * Math.sin(ph) * Math.sin(th)];
      },
      normalFn: (a, b) => {
        const th = a * Math.PI * 2, ph = b * Math.PI;
        return norm([Math.sin(ph) * Math.cos(th), Math.cos(ph) / sy, Math.sin(ph) * Math.sin(th)]);
      }
    });
  }

  // ---------- 底层：自动定向三角形 ----------
  // 按三个顶点法线的均值决定绕序，调用方不用再操心 u×v 的方向
  triAuto(mat, pa, pb, pc, na, nb, nc, ua, ub, uc) {
    const p = this.part(mat);
    const ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2];
    const vx = pc[0] - pa[0], vy = pc[1] - pa[1], vz = pc[2] - pa[2];
    const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
    const mx = na[0] + nb[0] + nc[0], my = na[1] + nb[1] + nc[1], mz = na[2] + nb[2] + nc[2];
    const base = p.pos.length / 3;
    p.pos.push(pa[0], pa[1], pa[2], pb[0], pb[1], pb[2], pc[0], pc[1], pc[2]);
    p.nrm.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
    p.uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    if (gx * mx + gy * my + gz * mz >= 0) p.idx.push(base, base + 1, base + 2);
    else p.idx.push(base, base + 2, base + 1);
  }
  quadAuto(mat, p0, p1, p2, p3, n0, n1, n2, n3, u0, u1, u2, u3) {
    this.triAuto(mat, p0, p1, p2, n0, n1, n2, u0, u1, u2);
    this.triAuto(mat, p0, p2, p3, n0, n2, n3, u0, u2, u3);
  }

  // ---------- 倒角盒 ----------
  // 6 个内缩面 + 12 条倒角边 + 8 个角。倒角顶点沿用相邻面的法线，
  // 于是高光会在棱上「滚」过去 —— 这是把「乐高块」变成真实物件最有效的一步。
  // opt: bevel 倒角宽度（默认 0.02），rot 3x3 行主序旋转，cell 面细分，skip 跳过的面名
  rbox(mat, c, h, opt) {
    opt = opt || {};
    const b = Math.max(0, Math.min(opt.bevel === undefined ? 0.02 : opt.bevel, h[0] * 0.49, h[1] * 0.49, h[2] * 0.49));
    const R = opt.rot || null, cell = opt.cell || 0, skip = opt.skip || [], s = opt.uvScale || 1;
    const mv = (a) => (R ? [R[0] * a[0] + R[1] * a[1] + R[2] * a[2], R[3] * a[0] + R[4] * a[1] + R[5] * a[2], R[6] * a[0] + R[7] * a[1] + R[8] * a[2]] : a);
    const W = (v) => { const w = mv(v); return [c[0] + w[0], c[1] + w[1], c[2] + w[2]]; };
    const N = (v) => mv(v);
    const AX = ['x', 'y', 'z'];
    // 6 个面
    for (let a = 0; a < 3; a++) {
      for (let sg = 1; sg >= -1; sg -= 2) {
        if (skip.indexOf((sg > 0 ? 'p' : 'n') + AX[a]) >= 0) continue;
        const up = sg > 0 ? (a + 1) % 3 : (a + 2) % 3, uq = sg > 0 ? (a + 2) % 3 : (a + 1) % 3;
        const o = [0, 0, 0], u = [0, 0, 0], v = [0, 0, 0];
        o[a] = sg * h[a]; o[up] = -(h[up] - b); o[uq] = -(h[uq] - b);
        u[up] = 2 * (h[up] - b); v[uq] = 2 * (h[uq] - b);
        const ul = u[up], vl = v[uq];
        this.grid(mat, W(o), mv(u), mv(v), cell ? Math.max(1, Math.round(ul / cell)) : 1, cell ? Math.max(1, Math.round(vl / cell)) : 1, { uvScale: s });
      }
    }
    if (b <= 1e-6) return;
    // 12 条倒角边
    for (let a1 = 0; a1 < 3; a1++) {
      for (let a2 = a1 + 1; a2 < 3; a2++) {
        const a3 = 3 - a1 - a2;
        for (let s1 = -1; s1 <= 1; s1 += 2) {
          for (let s2 = -1; s2 <= 1; s2 += 2) {
            const n1 = [0, 0, 0], n2 = [0, 0, 0]; n1[a1] = s1; n2[a2] = s2;
            const mk = (onA1, end) => {
              const q = [0, 0, 0];
              q[a1] = s1 * (onA1 ? h[a1] : h[a1] - b);
              q[a2] = s2 * (onA1 ? h[a2] - b : h[a2]);
              q[a3] = end * (h[a3] - b);
              return q;
            };
            const p0 = mk(true, -1), p1 = mk(true, 1), p2 = mk(false, 1), p3 = mk(false, -1);
            const uv = (q) => [q[a3] / s, (q[a1] + q[a2]) / s];
            this.quadAuto(mat, W(p0), W(p1), W(p2), W(p3), N(n1), N(n1), N(n2), N(n2), uv(p0), uv(p1), uv(p2), uv(p3));
          }
        }
      }
    }
    // 8 个角
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        for (let sz = -1; sz <= 1; sz += 2) {
          const px = [sx * h[0], sy * (h[1] - b), sz * (h[2] - b)];
          const py = [sx * (h[0] - b), sy * h[1], sz * (h[2] - b)];
          const pz = [sx * (h[0] - b), sy * (h[1] - b), sz * h[2]];
          this.triAuto(mat, W(px), W(py), W(pz), N([sx, 0, 0]), N([0, sy, 0]), N([0, 0, sz]), [px[2] / s, px[1] / s], [py[2] / s, py[0] / s], [pz[0] / s, pz[1] / s]);
        }
      }
    }
  }

  // ---------- 车削体 ----------
  // prof: [[r, y], ...]。约定：沿轮廓走时「外侧在右手边」，即外壁自下而上、顶面由外向内。
  // opt: a0/a1 角度范围，inward 内表面，smooth 关节处平滑法线（默认 true），uvScale
  lathe(mat, c, prof, seg, opt) {
    opt = opt || {};
    const a0 = opt.a0 === undefined ? 0 : opt.a0, a1 = opt.a1 === undefined ? Math.PI * 2 : opt.a1;
    const sgn = opt.inward ? -1 : 1, smooth = opt.smooth !== false, s = opt.uvScale || 1;
    const n = prof.length;
    // 每段轮廓的外法线（在 r-y 半平面内）
    const segN = [];
    for (let i = 0; i < n - 1; i++) {
      const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1];
      const l = Math.hypot(dr, dy) || 1;
      segN.push([dy / l * sgn, -dr / l * sgn]);
    }
    // 关节 i：jointN[i] = [上一段在此处的法线, 下一段在此处的法线]
    const jointN = [];
    for (let i = 0; i < n; i++) {
      const prev = i > 0 ? segN[i - 1] : null, next = i < n - 1 ? segN[i] : null;
      const p = prev || next, q = next || prev;
      if (smooth) {
        const x = p[0] + q[0], y = p[1] + q[1], l = Math.hypot(x, y) || 1;
        jointN.push([[x / l, y / l], [x / l, y / l]]);
      } else jointN.push([p, q]);
    }
    let acc = 0;
    for (let i = 0; i < n - 1; i++) {
      const r0 = prof[i][0], y0 = prof[i][1], r1 = prof[i + 1][0], y1 = prof[i + 1][1];
      const len = Math.hypot(r1 - r0, y1 - y0);
      const nA = jointN[i][1], nB = jointN[i + 1][0];
      const va = acc, vb = acc + len, rm = Math.max(r0, r1);
      this.grid(mat, [c[0], c[1], c[2]], [0, 0, 0], [0, 0, 0], seg, 1, {
        flip: !opt.inward,
        uvFn: (a, b) => [a * (a1 - a0) * rm / s, (b ? vb : va) / s],
        posFn: (a, b) => {
          const th = a0 + (a1 - a0) * a, rr = b ? r1 : r0;
          return [c[0] + rr * Math.cos(th), c[1] + (b ? y1 : y0), c[2] + rr * Math.sin(th)];
        },
        normalFn: (a, b) => {
          const th = a0 + (a1 - a0) * a, nn = b ? nB : nA;
          return [nn[0] * Math.cos(th), nn[1], nn[0] * Math.sin(th)];
        }
      });
      acc = vb;
    }
  }

  // ---------- 管状体 ----------
  // pts: [[x,y,z], ...] 折线；r 半径或与 pts 等长的半径数组；opt.seg 截面分段，opt.caps 封口
  tube(mat, pts, r, seg, opt) {
    opt = opt || {};
    seg = seg || 8;
    const n = pts.length;
    if (n < 2) return;
    const rad = (i) => (typeof r === 'number' ? r : r[i]);
    const s = opt.uvScale || 1;
    // 平行移动标架，避免扭转
    const T = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const l = len(d) || 1;
      T.push([d[0] / l, d[1] / l, d[2] / l]);
    }
    let up = Math.abs(T[0][1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let Nn = norm(cross(up, T[0]));
    const frames = [];
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        // 把上一帧法线投影到当前切线的垂面上
        const d = Nn[0] * T[i][0] + Nn[1] * T[i][1] + Nn[2] * T[i][2];
        Nn = norm([Nn[0] - T[i][0] * d, Nn[1] - T[i][1] * d, Nn[2] - T[i][2] * d]);
      }
      frames.push([Nn, cross(T[i], Nn)]);
    }
    let acc = 0;
    for (let i = 0; i < n - 1; i++) {
      const A = pts[i], B = pts[i + 1], fa = frames[i], fb = frames[i + 1];
      const ra = rad(i), rb = rad(i + 1);
      const L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
      const va = acc, vb = acc + L;
      const p = this.part(mat);
      const base = p.pos.length / 3;
      for (let j = 0; j <= seg; j++) {
        const th = j / seg * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
        const na = [fa[0][0] * cs + fa[1][0] * sn, fa[0][1] * cs + fa[1][1] * sn, fa[0][2] * cs + fa[1][2] * sn];
        const nb = [fb[0][0] * cs + fb[1][0] * sn, fb[0][1] * cs + fb[1][1] * sn, fb[0][2] * cs + fb[1][2] * sn];
        p.pos.push(A[0] + na[0] * ra, A[1] + na[1] * ra, A[2] + na[2] * ra);
        p.nrm.push(na[0], na[1], na[2]);
        p.uv.push(j / seg * Math.PI * 2 * ra / s, va / s);
        p.pos.push(B[0] + nb[0] * rb, B[1] + nb[1] * rb, B[2] + nb[2] * rb);
        p.nrm.push(nb[0], nb[1], nb[2]);
        p.uv.push(j / seg * Math.PI * 2 * rb / s, vb / s);
      }
      for (let j = 0; j < seg; j++) {
        const a = base + j * 2, b = a + 1, c = a + 2, d = a + 3;
        p.idx.push(a, c, b, b, c, d);
      }
      acc = vb;
    }
    if (opt.caps) {
      for (const e of [0, n - 1]) {
        const P = pts[e], Tn = T[e], fr = frames[e], rr = rad(e), dir = e === 0 ? -1 : 1;
        const cn = [Tn[0] * dir, Tn[1] * dir, Tn[2] * dir];
        const ctr = [P[0] + cn[0] * rr * 0, P[1], P[2]];
        for (let j = 0; j < seg; j++) {
          const t0 = j / seg * Math.PI * 2, t1 = (j + 1) / seg * Math.PI * 2;
          const q = (th) => {
            const cs = Math.cos(th), sn = Math.sin(th);
            return [P[0] + (fr[0][0] * cs + fr[1][0] * sn) * rr, P[1] + (fr[0][1] * cs + fr[1][1] * sn) * rr, P[2] + (fr[0][2] * cs + fr[1][2] * sn) * rr];
          };
          const p0 = q(t0), p1 = q(t1);
          this.triAuto(mat, ctr, p0, p1, cn, cn, cn, [0, 0], [0.1, 0], [0.1, 0.1]);
        }
      }
    }
  }

  // ---------- 圆环面 ----------
  // opt.axis 'y'（默认，水平环）| 'z'（竖直环，朝 ±z）| 'x'；a0/a1 角度范围；r1 截面半径
  torus(mat, c, R0, r1, seg, tseg, opt) {
    opt = opt || {};
    const a0 = opt.a0 === undefined ? 0 : opt.a0, a1 = opt.a1 === undefined ? Math.PI * 2 : opt.a1;
    const axis = opt.axis || 'y', s = opt.uvScale || 1;
    this.grid(mat, [c[0], c[1], c[2]], [0, 0, 0], [0, 0, 0], seg, tseg, {
      flip: axis !== 'z',
      uvFn: (a, b) => [a * (a1 - a0) * R0 / s, b * Math.PI * 2 * r1 / s],
      posFn: (a, b) => {
        const th = a0 + (a1 - a0) * a, ph = b * Math.PI * 2;
        const rr = R0 + r1 * Math.cos(ph), yy = r1 * Math.sin(ph);
        const x = rr * Math.cos(th), z = rr * Math.sin(th);
        if (axis === 'y') return [c[0] + x, c[1] + yy, c[2] + z];
        if (axis === 'z') return [c[0] + x, c[1] + z, c[2] + yy];
        return [c[0] + yy, c[1] + z, c[2] + x];
      },
      normalFn: (a, b) => {
        const th = a0 + (a1 - a0) * a, ph = b * Math.PI * 2;
        const nx = Math.cos(ph) * Math.cos(th), nz = Math.cos(ph) * Math.sin(th), ny = Math.sin(ph);
        if (axis === 'y') return [nx, ny, nz];
        if (axis === 'z') return [nx, nz, ny];
        return [ny, nz, nx];
      }
    });
  }

  // ---------- 挤出体 ----------
  // poly: [[x, z], ...] 简单多边形（凸或凹均可）；y0..y1 高度；opt.smooth 转角阈值（弧度）内平滑
  extrude(mat, poly, y0, y1, opt) {
    opt = opt || {};
    const n = poly.length;
    if (n < 3) return;
    const s = opt.uvScale || 1;
    let area = 0;
    for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const ccw = area > 0;
    const en = [];
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      // 外法线：CCW 多边形的外侧在边的右手边（z 轴朝下时取 (dz, -dx)）
      en.push(ccw ? [dz / l, -dx / l] : [-dz / l, dx / l]);
    }
    const sm = opt.smooth === undefined ? 0 : opt.smooth;
    const jn = [];
    for (let i = 0; i < n; i++) {
      const a = en[(i + n - 1) % n], b = en[i];
      const dot = a[0] * b[0] + a[1] * b[1];
      const ang = Math.acos(Math.max(-1, Math.min(1, dot)));
      if (ang < sm) { const x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z) || 1; jn.push([[x / l, z / l], [x / l, z / l]]); }
      else jn.push([a, b]);
    }
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const na = jn[i][1], nb = jn[(i + 1) % n][0];
      this.grid(mat, [a[0], y0, a[1]], [b[0] - a[0], 0, b[1] - a[1]], [0, y1 - y0, 0], 1, 1, {
        flip: ccw,
        uvFn: (u, v) => [(acc + u * L) / s, v * (y1 - y0) / s],
        normalFn: (u) => { const q = u ? nb : na; return [q[0], 0, q[1]]; }
      });
      acc += L;
    }
    if (opt.caps === false) return;
    // 耳切三角化
    const idx = [];
    for (let i = 0; i < n; i++) idx.push(i);
    const tris = [];
    const isIn = (p, a, b, c) => {
      const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]);
      const d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]);
      const d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]);
      return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
    };
    let guard = 0;
    while (idx.length > 3 && guard++ < 4000) {
      let cut = false;
      for (let i = 0; i < idx.length; i++) {
        const i0 = idx[(i + idx.length - 1) % idx.length], i1 = idx[i], i2 = idx[(i + 1) % idx.length];
        const a = poly[i0], b = poly[i1], c = poly[i2];
        const cr = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        if ((ccw ? cr : -cr) <= 1e-12) continue;
        let ok = true;
        for (const j of idx) {
          if (j === i0 || j === i1 || j === i2) continue;
          if (isIn(poly[j], a, b, c)) { ok = false; break; }
        }
        if (!ok) continue;
        tris.push([i0, i1, i2]);
        idx.splice(i, 1);
        cut = true;
        break;
      }
      if (!cut) break;
    }
    if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
    const up = [0, 1, 0], dn = [0, -1, 0];
    const p = this.part(mat);
    for (const t of tris) {
      const A = poly[t[0]], B = poly[t[1]], C = poly[t[2]];
      if (opt.capBottom !== false) this.triAuto(mat, [A[0], y0, A[1]], [B[0], y0, B[1]], [C[0], y0, C[1]], dn, dn, dn, [A[0] / s, A[1] / s], [B[0] / s, B[1] / s], [C[0] / s, C[1] / s]);
      if (opt.capTop !== false) this.triAuto(mat, [A[0], y1, A[1]], [B[0], y1, B[1]], [C[0], y1, C[1]], up, up, up, [A[0] / s, A[1] / s], [B[0] / s, B[1] / s], [C[0] / s, C[1] / s]);
    }
  }

  stats() {
    let v = 0, t = 0;
    for (const k of this.order) { v += this.parts[k].pos.length / 3; t += this.parts[k].idx.length / 3; }
    return { verts: v, tris: t, parts: this.order.length };
  }
}

export { sub, cross, len, norm, rotY, rotZ };
