import { MeshKit } from '../src/shared/meshkit.js';
function check(name, build) {
  const k = new MeshKit();
  build(k);
  const p = k.parts.test;
  let agree = 0, disagree = 0, degenerate = 0;
  for (let i = 0; i < p.idx.length; i += 3) {
    const a = p.idx[i], b = p.idx[i + 1], c = p.idx[i + 2];
    const P = (j) => [p.pos[j * 3], p.pos[j * 3 + 1], p.pos[j * 3 + 2]];
    const N = (j) => [p.nrm[j * 3], p.nrm[j * 3 + 1], p.nrm[j * 3 + 2]];
    const A = P(a), B = P(b), C = P(c);
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const g = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const gl = Math.hypot(g[0], g[1], g[2]);
    if (gl < 1e-9) { degenerate++; continue; }
    const n = [N(a)[0] + N(b)[0] + N(c)[0], N(a)[1] + N(b)[1] + N(c)[1], N(a)[2] + N(b)[2] + N(c)[2]];
    const d = (g[0] * n[0] + g[1] * n[1] + g[2] * n[2]) / gl;
    if (d > 0) agree++; else disagree++;
  }
  console.log(name.padEnd(18), 'agree', agree, 'disagree', disagree, 'degenerate', degenerate);
}
check('cyl outward', (k) => k.cyl('test', 0, 0, 0, 2, 1, 12));
check('cyl inward', (k) => k.cyl('test', 0, 0, 0, 2, 1, 12, { inward: true }));
check('ring up', (k) => k.ring('test', 0, 1, 0, 0.5, 1, 0, Math.PI * 2, 12, 1));
check('ring down', (k) => k.ring('test', 0, 1, 0, 0.5, 1, 0, Math.PI * 2, 12, 1, { up: false }));
check('ringXY +z', (k) => k.ringXY('test', 0, 1, 0, 0.5, 1, 0, Math.PI * 2, 12, 1));
check('ringXY -z', (k) => k.ringXY('test', 0, 1, 0, 0.5, 1, 0, Math.PI * 2, 12, 1, { facing: -1 }));
check('sphere', (k) => k.sphere('test', [0, 1, 0], 1, 12, 8));
check('grid +y', (k) => k.grid('test', [0, 0, 0], [1, 0, 0], [0, 0, 1], 2, 2));
check('grid flip', (k) => k.grid('test', [0, 0, 0], [1, 0, 0], [0, 0, 1], 2, 2, { flip: true }));
check('box', (k) => k.box('test', [0, 1, 0], [1, 1, 1]));
