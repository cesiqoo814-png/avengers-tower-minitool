// 工具箱自检：逐三角形比较「几何法线」与「顶点法线」，并检查是否朝外。
// 用法：node tools/kit-check.mjs
import { MeshKit } from '../src/shared/meshkit.js';

function check(name, k, outward) {
  let bad = 0, tri = 0, out = 0, inward = 0;
  for (const key of k.order) {
    const p = k.parts[key];
    for (let i = 0; i < p.idx.length; i += 3) {
      const ia = p.idx[i], ib = p.idx[i + 1], ic = p.idx[i + 2];
      const P = (j) => [p.pos[j * 3], p.pos[j * 3 + 1], p.pos[j * 3 + 2]];
      const N = (j) => [p.nrm[j * 3], p.nrm[j * 3 + 1], p.nrm[j * 3 + 2]];
      const a = P(ia), b = P(ib), c = P(ic);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const g = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const gl = Math.hypot(g[0], g[1], g[2]);
      if (gl < 1e-9) continue;
      tri++;
      const na = N(ia), nb = N(ib), nc = N(ic);
      const m = [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]];
      if (g[0] * m[0] + g[1] * m[1] + g[2] * m[2] < 0) bad++;
      if (outward) {
        const ctr = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
        const o = outward(ctr);
        const ol = Math.hypot(o[0], o[1], o[2]) || 1;
        if (g[0] * o[0] + g[1] * o[1] + g[2] * o[2] > -0.15 * gl * ol) out++; else inward++;
      }
    }
  }
  return { name, tris: tri, windingMismatch: bad, outward: out, inward: inward };
}

const res = [];
{
  const k = new MeshKit();
  k.rbox('m', [0, 0, 0], [0.5, 0.3, 0.8], { bevel: 0.04 });
  res.push(check('rbox', k, (c) => c));
}
{
  const k = new MeshKit();
  k.lathe('m', [0, 0, 0], [[0.0, 0], [0.3, 0], [0.35, 0.1], [0.2, 0.5], [0.25, 0.8], [0.0, 0.9]], 24);
  res.push(check('lathe', k, (c) => [c[0] - 0, c[1] - 0.45, c[2] - 0]));
}
{
  const k = new MeshKit();
  k.tube('m', [[0, 0, 0], [0, 1, 0], [1, 1.5, 0], [2, 1.5, 1]], 0.05, 8, { caps: true });
  res.push(check('tube', k, null));
}
{
  const k = new MeshKit();
  k.torus('m', [0, 0, 0], 0.5, 0.08, 32, 12, { axis: 'y' });
  res.push(check('torus-y', k, null));
}
{
  const k = new MeshKit();
  k.torus('m', [0, 0, 0], 0.5, 0.08, 32, 12, { axis: 'z' });
  res.push(check('torus-z', k, null));
}
{
  const k = new MeshKit();
  k.torus('m', [0, 0, 0], 0.5, 0.08, 32, 12, { axis: 'x' });
  res.push(check('torus-x', k, null));
}
{
  const k = new MeshKit();
  k.extrude('m', [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]], 0, 0.5);
  res.push(check('extrude-ccw', k, null));
}
{
  const k = new MeshKit();
  k.extrude('m', [[0, 2], [1, 2], [1, 1], [2, 1], [2, 0], [0, 0]], 0, 0.5);
  res.push(check('extrude-cw', k, null));
}
{
  const k = new MeshKit();
  k.rbox('m', [0, 0, 0], [0.5, 0.3, 0.8], { bevel: 0.04, rot: [0, 0, 1, 0, 1, 0, -1, 0, 0] });
  res.push(check('rbox-rot', k, null));
}
{
  const k = new MeshKit();
  k.lathe('m', [0, 0, 0], [[0.0, 0], [0.3, 0], [0.3, 1]], 16, { smooth: false });
  res.push(check('lathe-sharp', k, (c) => [c[0], c[1] - 0.5, c[2]]));
}
let fail = 0;
for (const r of res) {
  const bad = r.windingMismatch > 0 || r.inward > 0;
  if (bad) fail++;
  console.log((bad ? 'FAIL ' : 'ok   ') + r.name + '  tris=' + r.tris + ' windingMismatch=' + r.windingMismatch + ' outward=' + r.outward + ' inward=' + r.inward);
}
process.exit(fail ? 1 : 0);
