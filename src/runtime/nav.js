// 自动导航：把每个区域的可走范围栅格化，用 A* 找路，再做一次拉直，得到「一键前往」的行走路径。
const CELL = 0.25;

export function buildNav(bounds, circles, boxes, R) {
  const nx = Math.max(1, Math.ceil((bounds.x1 - bounds.x0) / CELL));
  const nz = Math.max(1, Math.ceil((bounds.z1 - bounds.z0) / CELL));
  const blocked = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = bounds.x0 + (i + 0.5) * CELL, z = bounds.z0 + (j + 0.5) * CELL;
      let b = x < bounds.x0 || x > bounds.x1 || z < bounds.z0 || z > bounds.z1;
      if (!b) for (let k = 0; k < circles.length; k++) {
        const c = circles[k], d = Math.hypot(x - c.x, z - c.z);
        if (d < c.r + R) { b = true; break; }
      }
      if (!b) for (let k = 0; k < boxes.length; k++) {
        const q = boxes[k];
        if (x > q[0] - R && x < q[1] + R && z > q[2] - R && z < q[3] + R) { b = true; break; }
      }
      blocked[j * nx + i] = b ? 1 : 0;
    }
  }
  return { x0: bounds.x0, z0: bounds.z0, nx: nx, nz: nz, blocked: blocked, cell: CELL };
}

function cellOf(nav, x, z) {
  const i = Math.min(nav.nx - 1, Math.max(0, Math.floor((x - nav.x0) / nav.cell)));
  const j = Math.min(nav.nz - 1, Math.max(0, Math.floor((z - nav.z0) / nav.cell)));
  return j * nav.nx + i;
}
function centerOf(nav, c) {
  return [nav.x0 + ((c % nav.nx) + 0.5) * nav.cell, nav.z0 + (Math.floor(c / nav.nx) + 0.5) * nav.cell];
}

// 目标落在障碍里时，找最近的可走格
export function nearestFree(nav, x, z) {
  const c = cellOf(nav, x, z);
  if (!nav.blocked[c]) return c;
  const ci = c % nav.nx, cj = Math.floor(c / nav.nx);
  for (let r = 1; r < 24; r++) {
    let best = -1, bd = 1e9;
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= nav.nx || j >= nav.nz) continue;
        const q = j * nav.nx + i;
        if (nav.blocked[q]) continue;
        const p = centerOf(nav, q), d = Math.hypot(p[0] - x, p[1] - z);
        if (d < bd) { bd = d; best = q; }
      }
    }
    if (best >= 0) return best;
  }
  return c;
}

export function lineClear(nav, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 0.08));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (nav.blocked[cellOf(nav, ax + (bx - ax) * t, az + (bz - az) * t)]) return false;
  }
  return true;
}

// 交互站位：在目标周围找一个「站得住、看得见、离得近」的点，玩家走到这里就停下，不会穿进物件里。
// 场景作者可以用 hotspot.stand 明确指定站位；没指定时自动挑。
export function approach(nav, sx, sz, tx, tz, standoff) {
  const s = standoff || 1.25;
  let best = null, bd = 1e9;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    for (let k = 0; k < 3; k++) {
      const rr = s * (1 + k * 0.4);
      const x = tx + ca * rr, z = tz + sa * rr;
      if (x < nav.x0 || z < nav.z0 || x > nav.x0 + nav.nx * nav.cell || z > nav.z0 + nav.nz * nav.cell) continue;
      if (nav.blocked[cellOf(nav, x, z)]) continue;
      // 朝目标方向前 60% 的路必须没被挡住，否则站过去也看不见目标
      const ex = tx + ca * rr * 0.4, ez = tz + sa * rr * 0.4;
      if (!lineClear(nav, x, z, ex, ez)) continue;
      const d = Math.hypot(x - sx, z - sz) + k * 0.6;
      if (d < bd) { bd = d; best = { x: x, z: z }; }
    }
  }
  if (best) return best;
  const p = centerOf(nav, nearestFree(nav, tx, tz));
  return { x: p[0], z: p[1] };
}

export function findPath(nav, sx, sz, tx, tz) {
  const start = nearestFree(nav, sx, sz), goal = nearestFree(nav, tx, tz);
  // 目标点落在障碍里（交互点常常贴着柜台）时，终点改用最近的可走格中心，否则会永远卡在碰撞边界
  const gp = centerOf(nav, goal);
  const goalPt = goal === cellOf(nav, tx, tz) ? { x: tx, z: tz } : { x: gp[0], z: gp[1] };
  if (start === goal) return [goalPt];
  const N = nav.nx * nav.nz;
  const g = new Float32Array(N).fill(1e9), f = new Float32Array(N).fill(1e9);
  const from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const gi = goal % nav.nx, gj = Math.floor(goal / nav.nx);
  const heur = function (c) { const dx = Math.abs((c % nav.nx) - gi), dz = Math.abs(Math.floor(c / nav.nx) - gj); return (dx + dz) + (1.4142 - 2) * Math.min(dx, dz); };
  const open = [start];
  g[start] = 0; f[start] = heur(start);
  const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
  let found = false;
  while (open.length) {
    let bi = 0;
    for (let k = 1; k < open.length; k++) if (f[open[k]] < f[open[bi]]) bi = k;
    const cur = open.splice(bi, 1)[0];
    if (cur === goal) { found = true; break; }
    if (closed[cur]) continue;
    closed[cur] = 1;
    const ci = cur % nav.nx, cj = Math.floor(cur / nav.nx);
    for (let k = 0; k < 8; k++) {
      const i = ci + NB[k][0], j = cj + NB[k][1];
      if (i < 0 || j < 0 || i >= nav.nx || j >= nav.nz) continue;
      const q = j * nav.nx + i;
      if (nav.blocked[q] || closed[q]) continue;
      // 斜向移动不允许擦过障碍的角
      if (k >= 4 && (nav.blocked[cj * nav.nx + i] || nav.blocked[j * nav.nx + ci])) continue;
      const ng = g[cur] + NB[k][2];
      if (ng < g[q]) { g[q] = ng; f[q] = ng + heur(q); from[q] = cur; open.push(q); }
    }
  }
  if (!found) return [goalPt];
  const pts = [];
  for (let c = goal; c !== -1; c = from[c]) { const p = centerOf(nav, c); pts.push({ x: p[0], z: p[1] }); }
  pts.reverse();
  pts[pts.length - 1] = goalPt;
  // 拉直：从起点出发，能直达的最远点作为下一个拐点
  const out = [];
  let ax = sx, az = sz, i = 0;
  while (i < pts.length) {
    let far = i;
    for (let k = pts.length - 1; k > i; k--) { if (lineClear(nav, ax, az, pts[k].x, pts[k].z)) { far = k; break; } }
    out.push(pts[far]); ax = pts[far].x; az = pts[far].z; i = far + 1;
  }
  return out;
}
