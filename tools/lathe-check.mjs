import * as THREE from 'three';
const prof = [[0,-18],[4,-15.5],[8,-9.5],[12.5,-4.2],[16.6,-0.6],[17.5,0.5],[17,1.4],[0,1.4]].map(p => new THREE.Vector2(p[0], p[1]));
const g = new THREE.LatheGeometry(prof, 32);
const pos = g.getAttribute('position'), idx = g.getIndex();
let out = 0, inn = 0;
for (let i = 0; i < idx.count; i += 3) {
  const a = new THREE.Vector3().fromBufferAttribute(pos, idx.getX(i));
  const b = new THREE.Vector3().fromBufferAttribute(pos, idx.getX(i+1));
  const c = new THREE.Vector3().fromBufferAttribute(pos, idx.getX(i+2));
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
  if (n.length() < 1e-9) continue;
  const ctr = a.clone().add(b).add(c).multiplyScalar(1/3);
  // 参考方向：从轴心指向三角形中心（对侧面），顶/底面用 y
  const ref = Math.abs(n.y) > Math.abs(n.x) + Math.abs(n.z) ? new THREE.Vector3(0, Math.sign(ctr.y - 0), 0) : new THREE.Vector3(ctr.x, 0, ctr.z);
  if (n.dot(ref) > 0) out++; else inn++;
}
console.log(JSON.stringify({ out, inn }));
