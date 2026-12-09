// 渲染层：全部使用自写的轻量 ShaderMaterial（无实时阴影、无后处理通道），以适配移动端 WebView。
// 画面质感靠三件事：构建期烘焙的顶点光照、程序化细节贴图 + 细节法线、每个材质统一做的色调映射 / 暗角 / 胶片颗粒。
import * as THREE from 'three';
import { SUN, SKY } from '../shared/env.js';
import { drawLogo, LOGO_W, LOGO_H } from '../shared/logo.js';

export const shared = {
  uExposure: { value: 1.3 },
  uEnv: { value: null },
  uEnvInt: { value: 1.0 },
  uTime: { value: 0 },
  uRes: { value: new THREE.Vector2(390, 844) },
  uVig: { value: 0.55 },
  uGrain: { value: 0.035 },
  uSunSpec: { value: 1.0 },
  uSunDir: { value: new THREE.Vector3(SUN.dir[0], SUN.dir[1], SUN.dir[2]) },
  uSunColor: { value: new THREE.Vector3(SUN.color[0] * SUN.strength, SUN.color[1] * SUN.strength, SUN.color[2] * SUN.strength) },
  uZenith: { value: new THREE.Vector3(SKY.zenith[0], SKY.zenith[1], SKY.zenith[2]) },
  uHorizonWarm: { value: new THREE.Vector3(SKY.horizonWarm[0], SKY.horizonWarm[1], SKY.horizonWarm[2]) },
  uHorizonCool: { value: new THREE.Vector3(SKY.horizonCool[0], SKY.horizonCool[1], SKY.horizonCool[2]) },
  uGround: { value: new THREE.Vector3(SKY.ground[0], SKY.ground[1], SKY.ground[2]) },
  uSunGlow: { value: new THREE.Vector3(SKY.sunGlow[0], SKY.sunGlow[1], SKY.sunGlow[2]) }
};

// 统一的收尾：曝光 → ACES → 伽马 → 暗角 → 颗粒。所有材质都走这里，画面才有一致的电影感。
const TONE = `
uniform float uExposure; uniform float uTime; uniform vec2 uRes; uniform float uVig; uniform float uGrain;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 toDisplay(vec3 c) {
  vec3 d = sqrt(aces(c * uExposure));
  vec2 q = gl_FragCoord.xy / uRes - 0.5;
  float v = 1.0 - uVig * dot(q, q) * 1.7;
  float g = (hash12(gl_FragCoord.xy + fract(uTime) * 91.7) - 0.5) * uGrain;
  return clamp(d * v + g, 0.0, 1.0);
}
`;
function toneUniforms() {
  return { uExposure: shared.uExposure, uTime: shared.uTime, uRes: shared.uRes, uVig: shared.uVig, uGrain: shared.uGrain };
}

const SKYFN = `
uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uHorizonWarm; uniform vec3 uHorizonCool; uniform vec3 uGround; uniform vec3 uSunGlow;
vec3 skyColor(vec3 d) {
  if (d.y < 0.0) return uGround;
  vec2 a = normalize(d.xz + vec2(1e-5)); vec2 s = normalize(uSunDir.xz);
  float az = max(0.0, dot(a, s));
  vec3 hz = mix(uHorizonCool, uHorizonWarm, az * az);
  vec3 col = mix(hz, uZenith, pow(d.y, 0.45));
  float sd = max(0.0, dot(d, uSunDir));
  col += uSunGlow * pow(sd, 48.0) * 3.0;
  return col;
}
`;

// ---------- 程序化细节贴图 ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeValueNoise(seed) {
  const rnd = mulberry32(seed), P = 128, g = new Float32Array(P * P);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  return function (x, y, per, perY) {
    const py = perY || per;
    const fx = x * per, fy = y * per;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const i0 = ((x0 % per) + per) % per, i1 = (i0 + 1) % per;
    const j0 = ((y0 % py) + py) % py, j1 = (j0 + 1) % py;
    const a = g[j0 * P + i0], b = g[j0 * P + i1], c = g[j1 * P + i0], d = g[j1 * P + i1];
    const top = a + (b - a) * sx, bot = c + (d - c) * sx;
    return top + (bot - top) * sy;
  };
}
const S = 256;
function noiseTexture(kind, seed) {
  const cv = document.createElement('canvas'); cv.width = S; cv.height = S;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
  const n1 = makeValueNoise(seed), n2 = makeValueNoise(seed + 77), rnd = mulberry32(seed + 5);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      let r = 0.5, g = 0.5, b = 0.5, a = 0.5;
      if (kind === 'stone') {
        r = 0.25 * n1(u, v, 8) + 0.35 * n1(u, v, 32) + 0.4 * n1(u, v, 128);
        g = 0.5 + (rnd() - 0.5) * 0.25 + (rnd() < 0.03 ? -0.3 : 0);
        b = 0.5 * n2(u, v, 8) + 0.5 * n2(u, v, 32);
        a = 0.5 * n2(u, v, 6) + 0.5 * n2(u, v, 24) + 0.25 * (n1(u, v, 128) - 0.5);
      } else if (kind === 'concrete') {
        r = 0.5 * n1(u, v, 3) + 0.3 * n1(u, v, 12) + 0.2 * n1(u, v, 48);
        g = rnd() < 0.05 ? 0.15 : 0.5 + (rnd() - 0.5) * 0.2;
        b = 0.6 * n2(u, v, 5) + 0.4 * n2(u, v, 20);
        a = 0.5 * n2(u, v, 10) + 0.5 * n2(u, v, 40) + 0.3 * (n1(u, v, 96) - 0.5);
      } else if (kind === 'wood') {
        const warp = n1(u, v, 4) * 0.05;
        r = 0.55 * n1(u + warp, v, 48, 3) + 0.45 * n2(u + warp * 0.5, v, 96, 6);
        g = 0.5 + (n2(u, v, 128, 8) - 0.5) * 0.4;
        b = n1(u, v, 8);
        a = 0.5 * n2(u, v, 32, 4) + 0.5 * n2(u, v, 12);
      } else if (kind === 'brushed') {
        r = 0.5 + (n1(u * 0.12, v, 120) - 0.5) * 0.7;
        g = 0.5 + (n2(u * 0.2, v, 96) - 0.5) * 0.5;
        b = n1(u, v, 4);
        a = 0.5 * n2(u * 0.3, v, 60) + 0.5 * n2(u, v, 6);
      } else if (kind === 'tiles') {
        // 4x4 块砖：砖缝压暗压低，砖面带轻微色差
        const tx = u * 4, ty = v * 4;
        const fx = tx - Math.floor(tx), fy = ty - Math.floor(ty);
        const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
        const grout = edge < 0.018 ? 1 : 0;
        const id = (Math.floor(tx) * 7 + Math.floor(ty) * 13) >>> 0;
        const tone = 0.5 + (((id * 2654435761) >>> 0) / 4294967296 - 0.5) * 0.18;
        r = grout ? 0.1 : tone * (0.84 + 0.32 * n1(u, v, 24));
        g = 0.5 + (rnd() - 0.5) * 0.12;
        b = 0.5 * n2(u, v, 6) + 0.5 * n2(u, v, 30);
        a = grout ? 0.04 : 0.6 + 0.22 * n1(u, v, 48) + 0.1 * n2(u, v, 96);
      } else if (kind === 'panel') {
        // 2x2 墙板：板缝 + 四角铆钉 + 拉丝
        const tx = u * 2, ty = v * 2;
        const fx = tx - Math.floor(tx), fy = ty - Math.floor(ty);
        const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
        const seam = edge < 0.012 ? 1 : 0;
        const dx = Math.min(fx, 1 - fx) - 0.06, dy = Math.min(fy, 1 - fy) - 0.06;
        const rivet = (dx * dx + dy * dy) < 0.0004 ? 1 : 0;
        r = seam ? 0.08 : 0.5 + (n1(u * 0.2, v, 80) - 0.5) * 0.32 + rivet * 0.12;
        g = 0.5 + (rnd() - 0.5) * 0.1;
        b = n1(u, v, 5);
        a = seam ? 0.04 : (rivet ? 0.88 : 0.6 + 0.12 * n2(u, v, 40));
      } else if (kind === 'grate') {
        // 金属格栅：方孔
        const tx = u * 16, ty = v * 16;
        const fx = tx - Math.floor(tx), fy = ty - Math.floor(ty);
        const hole = fx > 0.2 && fx < 0.8 && fy > 0.2 && fy < 0.8 ? 1 : 0;
        r = hole ? 0.08 : 0.5 + (n1(u, v, 64) - 0.5) * 0.3;
        g = 0.5 + (rnd() - 0.5) * 0.15;
        b = n1(u, v, 6);
        a = hole ? 0.08 : 0.72;
      } else if (kind === 'fabric') {
        const w = 0.5 + 0.25 * Math.sin(u * Math.PI * 2 * 64) * Math.sin(v * Math.PI * 2 * 64);
        r = 0.7 * w + 0.3 * n1(u, v, 32);
        g = 0.5 + (rnd() - 0.5) * 0.3;
        b = n2(u, v, 8);
        a = n1(u, v, 16);
      }
      const i = (y * S + x) * 4;
      d[i] = Math.round(Math.min(1, Math.max(0, r)) * 255);
      d[i + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255);
      d[i + 2] = Math.round(Math.min(1, Math.max(0, b)) * 255);
      d[i + 3] = Math.round(Math.min(1, Math.max(0, a)) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

let texCache = null;
export function detailTextures() {
  if (!texCache) {
    texCache = {
      stone: noiseTexture('stone', 11), concrete: noiseTexture('concrete', 23),
      wood: noiseTexture('wood', 37), brushed: noiseTexture('brushed', 41),
      fabric: noiseTexture('fabric', 53), none: noiseTexture('none', 61),
      tiles: noiseTexture('tiles', 71), panel: noiseTexture('panel', 83), grate: noiseTexture('grate', 97)
    };
  }
  return texCache;
}

// ---------- 烘焙表面 ----------
const BAKED_VS = `
attribute vec3 baked;
uniform float uBakeScale;
varying vec3 vBaked; varying vec3 vWorld; varying vec3 vNrm; varying vec2 vUv;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNrm = normalize(mat3(modelMatrix) * normal);
  vBaked = baked * baked * uBakeScale;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const BAKED_FS = `
precision highp float;
uniform vec3 uTint; uniform float uRough; uniform float uMetal; uniform float uRep;
uniform sampler2D uTex; uniform float uTexAmt; uniform float uRoughVar; uniform float uBump;
uniform samplerCube uEnv; uniform float uEnvInt; uniform float uFlat; uniform float uSpec;
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunSpec;
varying vec3 vBaked; varying vec3 vWorld; varying vec3 vNrm; varying vec2 vUv;
${TONE}
void main() {
  vec3 N = normalize(vNrm);
  vec3 V = normalize(cameraPosition - vWorld);
  vec2 uvp = vUv * uRep;
  vec4 t = texture2D(uTex, uvp);
  // 细节法线：用细节贴图的高度通道做两个方向的差分，沿切向扰动法线
  float e = 1.0 / 256.0;
  float hx = texture2D(uTex, uvp + vec2(e, 0.0)).a - t.a;
  float hy = texture2D(uTex, uvp + vec2(0.0, e)).a - t.a;
  vec3 t1 = normalize(abs(N.y) > 0.9 ? cross(N, vec3(1.0, 0.0, 0.0)) : cross(N, vec3(0.0, 1.0, 0.0)));
  vec3 t2 = cross(N, t1);
  vec3 Np = normalize(N + uBump * (hx * t1 + hy * t2));

  vec3 albedo = uTint * mix(1.0, 0.55 + 0.9 * t.r, uTexAmt);
  float rough = clamp(uRough + (t.a - 0.5) * uRoughVar, 0.04, 1.0);
  float NdV = max(dot(Np, V), 0.0);
  vec3 F0 = mix(vec3(0.04), albedo, uMetal);
  vec3 light = mix(vBaked, vec3(uFlat), step(0.5, uFlat));
  vec3 diff = albedo * (1.0 - uMetal) * light;
  vec3 R = reflect(-V, Np);
  vec3 env = textureCube(uEnv, R, rough * 5.0).rgb;
  env = env * env;
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - NdV, 5.0);
  float occ = clamp(dot(light, vec3(0.3333)) * 1.4 + 0.12, 0.0, 1.0);
  vec3 spec = env * F * uEnvInt * occ * (1.0 - rough * 0.65) * uSpec;
  // 太阳高光（GGX 分布，截断避免萤火虫）
  float NdL = max(dot(Np, uSunDir), 0.0);
  if (uSunSpec > 0.0 && NdL > 0.0) {
    vec3 H = normalize(uSunDir + V);
    float NdH = max(dot(Np, H), 0.0);
    float a = max(rough * rough, 0.02), a2 = a * a;
    float dd = NdH * NdH * (a2 - 1.0) + 1.0;
    float D = min(a2 / (3.14159 * dd * dd), 6.0);
    spec += uSunColor * F * (D * NdL * 0.16 * uSunSpec * occ);
  }
  // 掠射角的一点点边缘光，让金属和深色石材有轮廓
  spec += F * pow(1.0 - NdV, 4.0) * light * 0.35;
  gl_FragColor = vec4(toDisplay(diff + spec), 1.0);
}`;

const TEX_AMT = { stone: 0.24, concrete: 0.5, wood: 0.42, brushed: 0.3, fabric: 0.5, tiles: 0.36, panel: 0.3, grate: 0.5, none: 0 };
const ROUGH_VAR = { stone: 0.16, concrete: 0.1, wood: 0.14, brushed: 0.18, fabric: 0.02, tiles: 0.2, panel: 0.16, grate: 0.12, none: 0 };
const BUMP = { stone: 0.35, concrete: 0.8, wood: 0.45, brushed: 0.3, fabric: 0.5, tiles: 0.9, panel: 0.8, grate: 1.0, none: 0 };

export function bakedMaterial(def, bakeScale) {
  const kind = def.tex || 'none';
  const tex = detailTextures()[kind];
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({
      uTint: { value: new THREE.Vector3(def.albedo[0], def.albedo[1], def.albedo[2]) },
      uRough: { value: def.rough }, uMetal: { value: def.metal }, uRep: { value: def.rep || 1 },
      uTex: { value: tex }, uTexAmt: { value: TEX_AMT[kind] }, uRoughVar: { value: ROUGH_VAR[kind] },
      uBump: { value: BUMP[kind] },
      uBakeScale: { value: bakeScale }, uFlat: { value: 0 }, uSpec: { value: def.spec || 1 },
      uEnv: shared.uEnv, uEnvInt: shared.uEnvInt,
      uSunDir: shared.uSunDir, uSunColor: shared.uSunColor, uSunSpec: shared.uSunSpec
    }, toneUniforms()),
    vertexShader: BAKED_VS, fragmentShader: BAKED_FS
  });
}

// 动态部件（战锤、机械臂、中央战甲等）：没有烘焙数据，用固定环境亮度。
export function dynamicMaterial(albedo, rough, metal, flat) {
  const m = bakedMaterial({ albedo: albedo, rough: rough, metal: metal, tex: 'brushed', rep: 3 }, 1);
  m.uniforms.uFlat.value = flat;
  return m;
}

// ---------- 自发光 ----------
export function emissiveMaterial(color, power, display) {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({
      uColor: { value: new THREE.Vector3(color[0], color[1], color[2]) },
      uPower: { value: power * (display === undefined ? 0.3 : display) },
      uFlicker: { value: 0 }, uPulse: { value: 0 }
    }, toneUniforms()),
    vertexShader: `varying vec3 vNrm; varying vec3 vWorld;
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vNrm = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `precision highp float;
uniform vec3 uColor; uniform float uPower; uniform float uFlicker; uniform float uPulse;
varying vec3 vNrm; varying vec3 vWorld;
${TONE}
void main() {
  float f = 1.0 - uFlicker * (0.5 + 0.5 * sin(uTime * 9.0 + vWorld.y * 3.0)) * 0.25;
  f *= 1.0 + uPulse * (0.5 + 0.5 * sin(uTime * 3.2));
  gl_FragColor = vec4(toDisplay(uColor * uPower * 0.3 * f), 1.0);
}`
  });
}

// ---------- 玻璃 ----------
export function glassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({ uEnv: shared.uEnv, uEnvInt: shared.uEnvInt }, toneUniforms()),
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec3 vNrm; varying vec3 vWorld;
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vNrm = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `precision highp float;
uniform samplerCube uEnv; uniform float uEnvInt;
varying vec3 vNrm; varying vec3 vWorld;
${TONE}
void main() {
  vec3 N = normalize(vNrm);
  vec3 V = normalize(cameraPosition - vWorld);
  float f = pow(1.0 - abs(dot(N, V)), 4.0);
  vec3 env = textureCube(uEnv, reflect(-V, N), 0.0).rgb;
  env = env * env;
  vec3 col = env * (0.2 + 0.8 * f) * uEnvInt + vec3(0.012, 0.018, 0.024);
  gl_FragColor = vec4(toDisplay(col), clamp(0.05 + 0.6 * f, 0.0, 0.85));
}`
  });
}

// ---------- 全息投影 ----------
export function holoMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({
      uColor: { value: new THREE.Vector3(color[0], color[1], color[2]) }, uAlpha: { value: 1 }
    }, toneUniforms()),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `uniform float uTime; varying vec3 vNrm; varying vec3 vWorld;
void main() {
  vec3 p = position;
  p.x += sin(uTime * 2.3 + p.y * 5.0) * 0.006;
  vec4 wp = modelMatrix * vec4(p, 1.0); vWorld = wp.xyz; vNrm = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    fragmentShader: `precision highp float;
uniform vec3 uColor; uniform float uAlpha;
varying vec3 vNrm; varying vec3 vWorld;
${TONE}
void main() {
  vec3 N = normalize(vNrm);
  vec3 V = normalize(cameraPosition - vWorld);
  float rim = pow(1.0 - abs(dot(N, V)), 2.0);
  float scan = 0.6 + 0.4 * sin(vWorld.y * 110.0 - uTime * 7.0);
  float a = (0.22 + 0.78 * rim) * scan * uAlpha;
  vec3 col = uColor * (0.5 + 0.9 * rim);
  gl_FragColor = vec4(toDisplay(col) * a, a);
}`
  });
}

// ---------- 灯具光晕（实例化公告板，一次 draw call） ----------
export function glowMesh(glows) {
  const n = glows.length;
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index;
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('uv', quad.getAttribute('uv'));
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), sp = new Float32Array(n * 2);
  glows.forEach(function (gl, i) {
    pos[i * 3] = gl.pos[0]; pos[i * 3 + 1] = gl.pos[1]; pos[i * 3 + 2] = gl.pos[2];
    col[i * 3] = gl.color[0]; col[i * 3 + 1] = gl.color[1]; col[i * 3 + 2] = gl.color[2];
    sp[i * 2] = gl.size; sp[i * 2 + 1] = gl.power === undefined ? 0.5 : gl.power;
  });
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.InstancedBufferAttribute(col, 3));
  g.setAttribute('aSP', new THREE.InstancedBufferAttribute(sp, 2));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 aPos; attribute vec3 aColor; attribute vec2 aSP;
varying vec2 vUv; varying vec3 vCol; varying float vFade;
void main() {
  vUv = uv; vCol = aColor * aSP.y;
  vec4 mv = viewMatrix * vec4(aPos, 1.0);
  vFade = smoothstep(0.25, 1.6, -mv.z);
  mv.xy += position.xy * aSP.x;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `precision highp float;
uniform float uTime;
varying vec2 vUv; varying vec3 vCol; varying float vFade;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 2.4) * vFade;
  gl_FragColor = vec4(vCol * a, 1.0);
}`
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  return mesh;
}

// ---------- 天空 ----------
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({
      uSunDir: shared.uSunDir, uZenith: shared.uZenith, uHorizonWarm: shared.uHorizonWarm,
      uHorizonCool: shared.uHorizonCool, uGround: shared.uGround, uSunGlow: shared.uSunGlow,
      uCloud: { value: detailTextures().concrete }
    }, toneUniforms()),
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vDir;
void main() { vDir = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `precision highp float;
uniform sampler2D uCloud;
varying vec3 vDir;
${TONE}
${SKYFN}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyColor(d);
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.12) * 0.05 + vec2(uTime * 0.0006, 0.0);
    float c = texture2D(uCloud, uv).r * 0.65 + texture2D(uCloud, uv * 2.7 + 0.31).r * 0.35;
    float m = smoothstep(0.4, 0.68, c) * smoothstep(0.02, 0.2, d.y);
    vec3 lit = mix(uHorizonCool, uHorizonWarm, 0.72) * 1.3 + uSunGlow * 0.7;
    col = mix(col, lit, m * 0.85);
    // 云底压暗，让云有体积
    col *= 1.0 - 0.35 * smoothstep(0.55, 0.3, c) * smoothstep(0.02, 0.2, d.y);
  }
  // 地平线暖光带
  col += uHorizonWarm * pow(1.0 - max(d.y, 0.0), 7.0) * 0.4;
  float sd = max(0.0, dot(d, uSunDir));
  col += uSunGlow * pow(sd, 900.0) * 40.0;
  gl_FragColor = vec4(toDisplay(col), 1.0);
}`
  });
}

// ---------- 城市 / 大厦幕墙（实例化） ----------
export function facadeMaterial(opt) {
  opt = opt || {};
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({
      uSunDir: shared.uSunDir, uZenith: shared.uZenith, uHorizonWarm: shared.uHorizonWarm,
      uHorizonCool: shared.uHorizonCool, uGround: shared.uGround, uSunGlow: shared.uSunGlow,
      uCell: { value: new THREE.Vector2(opt.cellW || 3.4, opt.cellH || 3.6) },
      uLit: { value: opt.lit === undefined ? 0.3 : opt.lit },
      uGlass: { value: new THREE.Vector3(opt.glass ? opt.glass[0] : 0.10, opt.glass ? opt.glass[1] : 0.13, opt.glass ? opt.glass[2] : 0.17) },
      uRefl: { value: opt.refl === undefined ? 0.55 : opt.refl },
      uFrame: { value: new THREE.Vector3(opt.frame ? opt.frame[0] : 0.03, opt.frame ? opt.frame[1] : 0.03, opt.frame ? opt.frame[2] : 0.035) },
      uHaze: { value: new THREE.Vector3(0.30, 0.24, 0.26) },
      uHazeK: { value: opt.hazeK === undefined ? 0.0011 : opt.hazeK },
      uFx: { value: opt.fx === undefined ? 0.1 : opt.fx }, uFy: { value: opt.fy === undefined ? 0.16 : opt.fy }
    }, toneUniforms()),
    vertexShader: `attribute float aSeed;
varying vec3 vWorld; varying vec3 vNrm; varying float vSeed;
void main() {
  #ifdef USE_INSTANCING
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vNrm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  #else
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNrm = normalize(mat3(modelMatrix) * normal);
  #endif
  vWorld = wp.xyz; vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    fragmentShader: `precision highp float;
uniform vec2 uCell; uniform float uLit; uniform vec3 uGlass; uniform float uRefl; uniform vec3 uFrame; uniform vec3 uHaze; uniform float uHazeK; uniform float uFx; uniform float uFy;
varying vec3 vWorld; varying vec3 vNrm; varying float vSeed;
${TONE}
${SKYFN}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 N = normalize(vNrm);
  vec3 V = normalize(cameraPosition - vWorld);
  float dist = length(cameraPosition - vWorld);
  vec3 col;
  if (N.y > 0.5) {
    col = vec3(0.045, 0.045, 0.05);
  } else {
    float u = abs(N.x) > 0.5 ? vWorld.z : vWorld.x;
    vec2 cell = vec2(u / uCell.x, vWorld.y / uCell.y);
    vec2 f = fract(cell); vec2 id = floor(cell);
    float win = step(uFx, f.x) * step(f.x, 1.0 - uFx) * step(uFy, f.y) * step(f.y, 1.0 - uFy);
    // 实例种子是插值量，哈希对微小变化极敏感，必须先量化
    float seed = floor(vSeed * 997.0 + 0.5);
    float h = hash(id + seed * 37.0);
    float lit = step(1.0 - uLit, h);
    vec3 refl = skyColor(reflect(-V, N)) * uRefl;
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 glass = uGlass + refl * (0.35 + 0.65 * fres);
    vec3 warm = mix(vec3(1.0, 0.66, 0.36), vec3(0.70, 0.82, 1.0), step(0.8, hash(id * 1.7 + seed)));
    float lv = 0.45 + 0.75 * hash(id * 3.1 + seed * 11.0);
    col = mix(uFrame, mix(glass, warm * lv, lit), win);
    col *= 0.82 + 0.18 * hash(vec2(id.y, seed));
    // 朝向太阳的一面带一点暖色受光，背光面压暗，拉开体积感
    col += uSunGlow * max(dot(N, uSunDir), 0.0) * 0.09;
    col *= 0.75 + 0.25 * smoothstep(0.0, 60.0, vWorld.y);
  }
  float fog = 1.0 - exp(-dist * uHazeK);
  col = mix(col, uHaze, fog);
  gl_FragColor = vec4(toDisplay(col), 1.0);
}`
  });
}

export function groundMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({ uHaze: { value: new THREE.Vector3(0.30, 0.24, 0.26) }, uHazeK: { value: 0.0011 } }, toneUniforms()),
    vertexShader: `varying vec3 vWorld;
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `precision highp float;
uniform vec3 uHaze; uniform float uHazeK;
varying vec3 vWorld;
${TONE}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 b = vWorld.xz / 80.0;
  vec2 f = fract(b);
  float road = 1.0 - step(0.14, f.x) * step(0.14, f.y);
  vec3 col = mix(vec3(0.05, 0.05, 0.055), vec3(0.022, 0.022, 0.025), road);
  vec2 lane = fract(vWorld.xz / 8.0);
  col += vec3(0.5, 0.42, 0.3) * 0.05 * road * step(0.92, lane.x) * step(0.5, lane.y);
  float lamp = step(0.985, hash(floor(vWorld.xz / 14.0)));
  col += vec3(1.0, 0.75, 0.45) * lamp * 0.5;
  float dist = length(cameraPosition - vWorld);
  col = mix(col, uHaze, 1.0 - exp(-dist * uHazeK));
  gl_FragColor = vec4(toDisplay(col), 1.0);
}`
  });
}

// ---------- 官方 A 字标（矢量路径画进贴图，外景标志与大堂标志共用） ----------
let _logoTex = null;
export function logoTexture() {
  if (_logoTex) return _logoTex;
  const H = 512, W = Math.round(H * LOGO_W / LOGO_H);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  drawLogo(g, 0, 0, H, '#ffffff');
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  _logoTex = t;
  return t;
}
export function logoMaterial(color, power) {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({ uMap: { value: logoTexture() }, uColor: { value: new THREE.Vector3(color[0], color[1], color[2]) }, uPower: { value: power || 2.2 } }, toneUniforms()),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float;
uniform sampler2D uMap; uniform vec3 uColor; uniform float uPower;
varying vec2 vUv;
${TONE}
void main() {
  float a = texture2D(uMap, vUv).a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(toDisplay(uColor * uPower), a);
}`
  });
}

// ---------- 屏幕图集（一个区域所有屏幕合成一张贴图、一次 draw call） ----------
export function screenMaterial(map) {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({ uMap: { value: map }, uPower: { value: 1.55 } }, toneUniforms()),
    vertexShader: `attribute float aSeed; varying vec2 vUv; varying float vSeed;
void main() { vUv = uv; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float;
uniform sampler2D uMap; uniform float uPower;
varying vec2 vUv; varying float vSeed;
${TONE}
void main() {
  vec4 t = texture2D(uMap, vUv);
  float scan = 0.86 + 0.14 * sin(vUv.y * 1400.0 - uTime * 5.0);
  float fl = 0.95 + 0.05 * sin(uTime * (1.7 + vSeed * 4.0) + vSeed * 40.0);
  vec3 col = t.rgb * t.rgb * uPower * scan * fl + vec3(0.003, 0.005, 0.008);
  gl_FragColor = vec4(toDisplay(col), 1.0);
}`
  });
}
