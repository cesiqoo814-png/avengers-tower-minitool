// 全站共享的太阳与天空。黄昏低角度太阳，从西南方向射入。
import { norm } from './meshkit.js';

export const SUN = { dir: norm([-0.80, 0.36, 0.48]), color: [1.0, 0.68, 0.42], strength: 2.8 };

export const SKY = {
  zenith: [0.13, 0.25, 0.55],
  horizonWarm: [1.05, 0.60, 0.32],
  horizonCool: [0.44, 0.42, 0.55],
  ground: [0.30, 0.24, 0.26],
  sunGlow: [1.0, 0.72, 0.42]
};

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function skyRadiance(d) {
  if (d[1] < 0) return SKY.ground;
  const sd = Math.max(0, d[0] * SUN.dir[0] + d[1] * SUN.dir[1] + d[2] * SUN.dir[2]);
  const hl = Math.hypot(SUN.dir[0], SUN.dir[2]) || 1;
  const az = Math.max(0, (d[0] * SUN.dir[0] + d[2] * SUN.dir[2]) / hl);
  const hz = mix(SKY.horizonCool, SKY.horizonWarm, az * az);
  const base = mix(hz, SKY.zenith, Math.pow(d[1], 0.45));
  const glow = Math.pow(sd, 48) * 3.0;
  return [base[0] + SKY.sunGlow[0] * glow, base[1] + SKY.sunGlow[1] * glow, base[2] + SKY.sunGlow[2] * glow];
}

// 区域可以覆盖：sun: null 表示该区域没有直射阳光（地下工坊），skyScale 用来整体压暗或提亮天空光。
export function makeEnv(opt) {
  opt = opt || {};
  const k = opt.skyScale === undefined ? 1 : opt.skyScale;
  return {
    // ambient：烘焙时给每个顶点加的常数补光（地下层或灯位被灯罩/桁架真实遮挡的区域用它提亮整体）
    ambient: opt.ambient || 0,
    sun: opt.sun === null ? null : { dir: SUN.dir, color: SUN.color, strength: SUN.strength * (opt.sunScale === undefined ? 1 : opt.sunScale) },
    sky: function (d) { const c = skyRadiance(d); return [c[0] * k, c[1] * k, c[2] * k]; }
  };
}
