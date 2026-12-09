// 屏幕：场景里声明一次，烘焙期当发光面、运行时合成一张图集（一次 draw call）。
// 描述：{ c:[x,y,z], w, h, ry, rx, kind, title, lines, color:[r,g,b], seed }
// kind: list | graph | wave | radar | schematic | map | status | code | bars
const cy = Math.cos, sn = Math.sin;

// 局部点 → 世界：先绕 X 倾斜（rx），再绕 Y 偏航（ry）
function xf(s, v) {
  const rx = s.rx || 0, ry = s.ry || 0;
  const x1 = v[0], y1 = v[1] * cy(rx) - v[2] * sn(rx), z1 = v[1] * sn(rx) + v[2] * cy(rx);
  return [x1 * cy(ry) + z1 * sn(ry), y1, -x1 * sn(ry) + z1 * cy(ry)];
}

// 屏幕四边形的原点与两条边（u×v 朝向屏幕正面）
export function screenQuad(s) {
  const w = s.w, h = s.h;
  const o = xf(s, [-w / 2, -h / 2, 0]);
  return { o: [s.c[0] + o[0], s.c[1] + o[1], s.c[2] + o[2]], u: xf(s, [w, 0, 0]), v: xf(s, [0, h, 0]) };
}

export function addScreens(k, list) {
  const out = [];
  for (const s of list) {
    const q = screenQuad(s);
    k.grid('screenGlow', q.o, q.u, q.v, 1, 1);
    out.push(s);
  }
  return out;
}
