// 辉光（bloom）：不改主渲染路径。
// 主画面照旧直接画进默认帧缓冲（移动端 tile GPU 上默认帧缓冲的 MSAA 几乎免费，
// 自建多重采样 RT 反而要显式 resolve，又慢又占显存），辉光另走一条 1/4 分辨率的小管线：
//   1) 用 GLOW 图层把「发光体 + 黑色遮挡体」画进 1/4 分辨率 RT（遮挡体是整间屋子合并成的一个网格，1 次 draw call）
//   2) 亮度阈值 + 两级降采样高斯模糊（1/8、1/16）
//   3) 一张全屏三角形以叠加混合盖到主画面上
// 全程 8 位 RT，不依赖浮点纹理扩展；额外显存 < 1.5MiB，额外 draw call ≈ 发光材质数 + 8。
import * as THREE from 'three';
import { shared } from './gfx.js';

export const GLOW_LAYER = 1;

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

function pass(fragment, uniforms, extra) {
  return new THREE.ShaderMaterial(Object.assign({
    uniforms: uniforms, vertexShader: VS, fragmentShader: 'precision highp float; varying vec2 vUv;\n' + fragment,
    depthTest: false, depthWrite: false
  }, extra || {}));
}

export function createGlow(renderer) {
  const rtOpt = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false };
  const rtScene = new THREE.WebGLRenderTarget(4, 4, Object.assign({}, rtOpt, { depthBuffer: true }));
  const a1 = new THREE.WebGLRenderTarget(4, 4, rtOpt), b1 = new THREE.WebGLRenderTarget(4, 4, rtOpt);
  const a2 = new THREE.WebGLRenderTarget(4, 4, rtOpt), b2 = new THREE.WebGLRenderTarget(4, 4, rtOpt);

  // 全屏三角形
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new THREE.Mesh(tri, null);
  quad.frustumCulled = false;
  const qScene = new THREE.Scene(); qScene.add(quad);
  const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // 阈值 + 2x2 降采样（软膝，避免亮度一过线就突然炸开）
  const mBright = pass(
    'uniform sampler2D uMap; uniform vec2 uTexel; uniform float uThreshold; uniform float uKnee;\n' +
    'vec3 pick(vec2 uv){ vec3 c = texture2D(uMap, uv).rgb; float l = max(c.r, max(c.g, c.b)); float w = smoothstep(uThreshold - uKnee, uThreshold + uKnee, l); return c * w; }\n' +
    'void main(){ vec2 d = uTexel * 0.5; vec3 c = pick(vUv + vec2(-d.x, -d.y)) + pick(vUv + vec2(d.x, -d.y)) + pick(vUv + vec2(-d.x, d.y)) + pick(vUv + vec2(d.x, d.y)); gl_FragColor = vec4(c * 0.25, 1.0); }',
    { uMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0.62 }, uKnee: { value: 0.2 } });
  // 9 抽头高斯，用 5 次双线性采样完成
  const mBlur = pass(
    'uniform sampler2D uMap; uniform vec2 uDir;\n' +
    'void main(){ vec3 c = texture2D(uMap, vUv).rgb * 0.227027;\n' +
    ' c += (texture2D(uMap, vUv + uDir * 1.384615).rgb + texture2D(uMap, vUv - uDir * 1.384615).rgb) * 0.316216;\n' +
    ' c += (texture2D(uMap, vUv + uDir * 3.230769).rgb + texture2D(uMap, vUv - uDir * 3.230769).rgb) * 0.070270;\n' +
    ' gl_FragColor = vec4(c, 1.0); }',
    { uMap: { value: null }, uDir: { value: new THREE.Vector2() } });
  const mDown = pass(
    'uniform sampler2D uMap; uniform vec2 uTexel;\n' +
    'void main(){ vec2 d = uTexel * 0.5; vec3 c = texture2D(uMap, vUv + vec2(-d.x, -d.y)).rgb + texture2D(uMap, vUv + vec2(d.x, -d.y)).rgb + texture2D(uMap, vUv + vec2(-d.x, d.y)).rgb + texture2D(uMap, vUv + vec2(d.x, d.y)).rgb; gl_FragColor = vec4(c * 0.25, 1.0); }',
    { uMap: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const mComp = pass(
    'uniform sampler2D uNear; uniform sampler2D uFar; uniform float uGain;\n' +
    'void main(){ vec3 c = texture2D(uNear, vUv).rgb * 0.4 + texture2D(uFar, vUv).rgb * 0.5; gl_FragColor = vec4(c * uGain, 1.0); }',
    { uNear: { value: a1.texture }, uFar: { value: a2.texture }, uGain: { value: 1.0 } },
    { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });

  let W = 0, H = 0;
  function setSize(bw, bh) {
    // 以主画面的 1/4 为基准，长边不超过 480，够用且省
    let w = Math.max(32, Math.round(bw / 4)), h = Math.max(32, Math.round(bh / 4));
    const k = Math.min(1, 480 / Math.max(w, h));
    w = Math.max(32, Math.round(w * k)); h = Math.max(32, Math.round(h * k));
    if (w === W && h === H) return;
    W = w; H = h;
    rtScene.setSize(w, h);
    const w1 = Math.max(16, w >> 1), h1 = Math.max(16, h >> 1), w2 = Math.max(8, w >> 2), h2 = Math.max(8, h >> 2);
    a1.setSize(w1, h1); b1.setSize(w1, h1); a2.setSize(w2, h2); b2.setSize(w2, h2);
  }

  function run(mat, target) {
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(qScene, qCam);
  }

  const resKeep = new THREE.Vector2();
  // 在主画面画完之后调用：scene / camera 与主画面相同
  function render(scene, camera, gain) {
    if (!W) return;
    // 1) 发光体进小 RT（暗角与颗粒按小 RT 的尺寸算；颗粒关掉，否则会被模糊成脏斑）
    resKeep.copy(shared.uRes.value);
    const grain = shared.uGrain.value;
    shared.uRes.value.set(W, H); shared.uGrain.value = 0; shared.uGlowPass.value = 1;
    const mask = camera.layers.mask;
    camera.layers.set(GLOW_LAYER);
    renderer.setRenderTarget(rtScene);
    renderer.render(scene, camera);
    camera.layers.mask = mask;
    shared.uRes.value.copy(resKeep); shared.uGrain.value = grain; shared.uGlowPass.value = 0;

    // 2) 阈值降采样 + 两级模糊
    mBright.uniforms.uMap.value = rtScene.texture; mBright.uniforms.uTexel.value.set(1 / W, 1 / H);
    run(mBright, a1);
    mBlur.uniforms.uMap.value = a1.texture; mBlur.uniforms.uDir.value.set(1 / a1.width, 0); run(mBlur, b1);
    mBlur.uniforms.uMap.value = b1.texture; mBlur.uniforms.uDir.value.set(0, 1 / a1.height); run(mBlur, a1);
    mDown.uniforms.uMap.value = a1.texture; mDown.uniforms.uTexel.value.set(1 / a1.width, 1 / a1.height); run(mDown, a2);
    mBlur.uniforms.uMap.value = a2.texture; mBlur.uniforms.uDir.value.set(1 / a2.width, 0); run(mBlur, b2);
    mBlur.uniforms.uMap.value = b2.texture; mBlur.uniforms.uDir.value.set(0, 1 / a2.height); run(mBlur, a2);

    // 3) 叠加到主画面（不清屏）
    mComp.uniforms.uGain.value = gain === undefined ? 1 : gain;
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    run(mComp, null);
    renderer.autoClear = ac;
  }

  function dispose() {
    rtScene.dispose(); a1.dispose(); b1.dispose(); a2.dispose(); b2.dispose();
    tri.dispose(); mBright.dispose(); mBlur.dispose(); mDown.dispose(); mComp.dispose();
    W = H = 0;
  }

  return { setSize: setSize, render: render, dispose: dispose, bright: mBright };
}

// 黑色遮挡材质：辉光图层里所有不发光的东西都用它，只负责挡住后面的光
export function occluderMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: 'void main(){ gl_Position = projectionMatrix * viewMatrix * (modelMatrix * vec4(position, 1.0)); }',
    fragmentShader: 'precision mediump float; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }'
  });
}
