// 入口：渲染循环、区域切换、自动导航、交互与流程。
import * as THREE from 'three';
import { createWorld } from './world.js';
import { createArea } from './area3d.js';
import { shared } from './gfx.js';
import { createGlow, GLOW_LAYER } from './post.js';
import { createControls } from './controls.js';
import { createGame, dateKey, hhmm, daysUntil } from './game.js';
import { createUI, h } from './ui.js';
import { drawCard, loadAvatars } from './card.js';
import { createAudio } from './audio.js';
import { IP, TODO, SPOTS, STATS, EGGS, HEROES, COLLEAGUE_LINES, HAMMER_TEXT, EGG_LINES, ROSTER, DEMO } from './config.js';
import { buildNav, findPath, approach } from './nav.js';
import * as lobbyMod from '../shared/lobby.js';
import * as workshopMod from '../shared/workshop.js';
import * as loungeMod from '../shared/lounge.js';

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function turnToward(cur, want, maxStep) {
  let d = want - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return cur + clamp(d, -maxStep, maxStep);
}

const AREAS = {
  // elev：室内地板在世界里抬高的米数（外景整体下沉），让顶层真的能看到脚下的天际线
  // exposure：每层单独的曝光（烘焙数据不动，只在显示端提亮 / 压暗）；glow：辉光强度
  lobby: { mod: lobbyMod, name: '1F · 大堂', en: 'LOBBY', exterior: true, elev: 0, exposure: 1.3, glow: 0.8 },
  workshop: { mod: workshopMod, name: 'B1 · 战甲工坊', en: 'WORKSHOP', exterior: false, elev: 0, exposure: 1.75, glow: 1.25 },
  lounge: { mod: loungeMod, name: '顶层 · 休息区', en: 'LOUNGE', exterior: true, elev: 150, exposure: 1.22, glow: 0.9 }
};
const TITLE_LOOK = { exposure: 1.3, glow: 0.9 };
const ORDER = ['lobby', 'workshop', 'lounge'];
const R = 0.38;

(function () {
  'use strict';
  const ui = createUI();
  const canvas = document.getElementById('gl');
  const game = createGame();
  // 声音：全部实时合成（见 audio.js）。浏览器规定要等第一次点按之后才能出声。
  const audio = createAudio();
  loadAvatars();

  // ---------- 降级路径（无 WebGL） ----------
  function bindFallback() {
    ui.fallback('webgl', function () {
      const now = new Date();
      game.clockIn(now); game.choose('brief', 'diligent'); game.choose('armor', 'calibrate');
      drawCard(ui.el.card, game.result(now));
      ui.showResult(shareText(game.result(now)));
    });
  }
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (err) { renderer = null; }
  if (!renderer) { bindFallback(); return; }
  renderer.info.autoReset = false;   // 一帧里有多次 render（辉光管线），统计要手动清零
  const DEBUG = /[?&]debug=1/.test(location.search);
  const SHOW_STATS = DEBUG || /[?&]stats=1/.test(location.search);
  const FINE_POINTER = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  const REDUCED_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const controls = createControls(canvas, document.getElementById('stick'), document.getElementById('knob'));
  const scene = new THREE.Scene();
  const world = createWorld(); scene.add(world.group);

  // ---------- 区域（按需构建） ----------
  // 三层的几何都是运行时程序化生成的，一口气全建要卡住主线程好一阵。
  // 现在首屏只等大堂；工坊和休息区趁首屏空闲时在后台补建，真要提前用到就当场建（此时画面是黑场过渡）。
  const areas = {};
  function ensureArea(id) {
    if (areas[id]) return areas[id];
    const def = AREAS[id];
    const t0 = performance.now();
    // 地面光照贴图是异步解码的：解完后这一层的环境反射要重抓一次（否则反射里的地面还是旧光照）
    const rt = createArea(def.mod, function () {
      const e = envCache[id];
      if (e) { e.rt.dispose(); delete envCache[id]; }
      if (curId === id && mode === 'play') captureEnv(id);
    });
    rt.group.visible = false;
    scene.add(rt.group);
    areas[id] = { id: id, name: def.name, en: def.en, mod: def.mod, rt: rt, nav: buildNav(def.mod.BOUNDS, rt.scene.circles, rt.scene.boxes, R), exterior: def.exterior };
    if (DEBUG && typeof console !== 'undefined') console.log('[area] ' + id + ' built in ' + Math.round(performance.now() - t0) + 'ms');
    return areas[id];
  }
  let curId = 'lobby';
  function cur() { return ensureArea(curId); }

  const camera = new THREE.PerspectiveCamera(70, 1, 0.08, 3000);
  camera.rotation.order = 'YXZ';
  const player = { x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0 };
  const orbit = { az: 0.62, el: 0.06, r: 280 };

  let mode = 'title';
  let busy = false;
  let currentHotspot = null;
  let hintTimer = 0;
  let lostCount = 0;
  let plan = null;            // 自动导航计划
  let lastLook = 0;
  let markers = [];
  let fx = { arms: 0, suit: 0, hammer: 0 };
  let mapTick = 0;
  const bob = { phase: 0, amp: 0, step: 0 };

  // ---------- 画质档位 ----------
  // 最高档比原来多一条辉光管线；掉帧时先关辉光，再降分辨率
  const TIERS = [
    { dpr: 0.75, px: 900000, glow: false, env: 128 },
    { dpr: 1, px: 1000000, glow: false, env: 128 },
    { dpr: 1.5, px: 2000000, glow: false, env: 256 },
    { dpr: 1.5, px: 2000000, glow: true, env: 256 }
  ];
  let tier = TIERS.length - 1;
  // ?q=0..3 锁定画质档位（调试 / 出图用；锁定后不再自动升降档）；?glow=0 强制关闭辉光
  let tierLock = false;
  { const mq = /[?&]q=([0-3])/.exec(location.search); if (mq) { tier = +mq[1]; tierLock = true; } }
  const glowOff = /[?&]glow=0/.test(location.search);
  let glow = null, glowGain = TITLE_LOOK.glow;
  function resize() {
    const w = canvas.clientWidth || window.innerWidth, hh = canvas.clientHeight || window.innerHeight;
    const t = TIERS[tier];
    const dpr = Math.min(window.devicePixelRatio || 1, t.dpr);
    let bw = Math.max(1, Math.round(w * dpr)), bh = Math.max(1, Math.round(hh * dpr));
    const px = bw * bh;
    if (px > t.px) { const k = Math.sqrt(t.px / px); bw = Math.round(bw * k); bh = Math.round(bh * k); }
    renderer.setSize(bw, bh, false);
    shared.uRes.value.set(bw, bh);
    if (t.glow && !glowOff) {
      if (!glow) { try { glow = createGlow(renderer); } catch (e) { glow = null; } }
      if (glow) glow.setSize(bw, bh);
    } else if (glow) { glow.dispose(); glow = null; }
    camera.aspect = w / hh;
    camera.fov = w > hh ? 62 : 78;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);

  // ---------- 环境反射：把当前区域渲染进一张立方体贴图 ----------
  // 每个区域只抓一次并缓存（原来每次换层都新建一张立方体贴图且从不释放）。
  // 抓两遍：第一遍没有反射，第二遍用第一遍的结果当环境，这样地面里也能看到「带反光的地面」。
  const envCache = {};
  function captureEnv(key) {
    const isTitle = key === 'title';
    const a = isTitle ? null : ensureArea(key);
    let e = envCache[key];
    if (!e) {
      const size = TIERS[tier].env;
      const opt = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter };
      const probe = new THREE.Vector3(0, 60, 0);
      if (a) { const s = a.mod.PLAYER_START; probe.set(s.x * 0.4, 2.4, s.z * 0.4); }
      const prevTower = world.tower.visible, prevCity = world.city.visible, prevGround = world.ground.visible;
      const prevVig = shared.uVig.value, prevGrain = shared.uGrain.value, prevEnv = shared.uEnv.value, prevInt = shared.uEnvInt.value, prevBox = shared.uBoxOn.value;
      world.tower.visible = false; world.city.visible = !a || a.exterior; world.ground.visible = !a || a.exterior;
      shared.uVig.value = 0; shared.uGrain.value = 0; shared.uBoxOn.value = 0;
      const rtA = new THREE.WebGLCubeRenderTarget(size, opt);
      const camA = new THREE.CubeCamera(0.1, 2500, rtA);
      camA.position.copy(probe);
      shared.uEnvInt.value = 0;
      camA.update(renderer, scene);
      let tex = rtA.texture, keep = rtA;
      if (a) {
        const rtB = new THREE.WebGLCubeRenderTarget(size, opt);
        const camB = new THREE.CubeCamera(0.1, 2500, rtB);
        camB.position.copy(probe);
        shared.uEnv.value = rtA.texture; shared.uEnvInt.value = prevInt;
        if (a.mod.ROOM) setBox(a, probe);
        camB.update(renderer, scene);
        rtA.dispose();
        tex = rtB.texture; keep = rtB;
      }
      world.tower.visible = prevTower; world.city.visible = prevCity; world.ground.visible = prevGround;
      shared.uVig.value = prevVig; shared.uGrain.value = prevGrain; shared.uEnv.value = prevEnv; shared.uEnvInt.value = prevInt; shared.uBoxOn.value = prevBox;
      renderer.setRenderTarget(null);
      e = envCache[key] = { rt: keep, tex: tex, probe: probe };
    }
    shared.uEnv.value = e.tex;
    if (a && a.mod.ROOM) setBox(a, e.probe); else shared.uBoxOn.value = 0;
    shared.uSunSpec.value = !a || (a.mod.ENV && a.mod.ENV.sun) ? 1 : 0;
  }
  function setBox(a, probe) {
    const r = a.mod.ROOM;
    shared.uBoxMin.value.set(r.x0, 0, r.z0); shared.uBoxMax.value.set(r.x1, r.h, r.z1);
    shared.uProbe.value.copy(probe); shared.uBoxOn.value = 1;
  }
  function applyLook(look) {
    shared.uExposure.value = look.exposure || 1.3;
    glowGain = look.glow === undefined ? 1 : look.glow;
  }

  // ---------- 碰撞 ----------
  function collide(nx, nz) {
    const a = cur(), B = a.mod.BOUNDS;
    nx = clamp(nx, B.x0, B.x1); nz = clamp(nz, B.z0, B.z1);
    const circles = a.rt.scene.circles, boxes = a.rt.scene.boxes;
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i], dx = nx - c.x, dz = nz - c.z, d = Math.hypot(dx, dz), min = c.r + R;
      if (d < min) { const k = min / (d || 1e-6); nx = c.x + dx * k; nz = c.z + dz * k; }
    }
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (nx > b[0] - R && nx < b[1] + R && nz > b[2] - R && nz < b[3] + R) {
        const pl = nx - (b[0] - R), pr = (b[1] + R) - nx, pt = nz - (b[2] - R), pb = (b[3] + R) - nz;
        const m = Math.min(pl, pr, pt, pb);
        if (m === pl) nx = b[0] - R; else if (m === pr) nx = b[1] + R; else if (m === pt) nz = b[2] - R; else nz = b[3] + R;
      }
    }
    return [nx, nz];
  }

  // ---------- 流程 ----------
  function shareText(r) {
    return '我在' + IP.tower + '上一天班，工牌称号【' + r.title + '】，绩效 ' + r.grade + '。你也来打卡 → 小红书搜索「' + IP.searchKeyword + '」';
  }
  // 管家开口：字幕框 + 一声提示音
  function say(text, ms, opt, quiet) {
    ui.toast(text, ms, opt);
    if (!quiet) audio.sfx('say');
  }
  // 彩蛋：橙色字幕框，右上角写明是哪一个、现在集了几个；第一次发现时多一声提示音
  const EGG_TOTAL = Object.keys(EGGS).length;
  function eggSay(id, line, ms) {
    const fresh = game.addEgg(id);
    const text = line || ('已记录：' + EGGS[id].name + '。');
    say(text, ms || Math.max(3400, 1500 + text.length * 170), { kind: 'egg', tag: (fresh ? '发现彩蛋 · ' : '彩蛋 · ') + EGGS[id].name + ' ' + game.eggCount() + '/' + EGG_TOTAL }, true);
    if (fresh) { audio.sfx('egg', null, 0.45); refreshMap(); buildMarkers(); }
    return fresh;
  }
  // 每个彩蛋物件自己的声音
  const EGG_SFX = {
    logo: 'shimmer', arms: 'servo', bike: 'engine', reactor: 'pulse', shield: 'ring', fridge: 'pop', pager: 'beeper', tesseract: 'shimmer',
    bag: 'punch', gramophone: 'vinyl', darts: 'darts', dent: 'crack', takeout: 'paper', yoga: 'bowl', mug: 'clink', shoes: 'soft', pad: 'wind',
    'case': 'latch', notice: 'paper', model: 'holo', ext: 'servo', orbs: 'orbs', arrows: 'ping', roster: 'paper', window: 'wind'
  };
  const floorHinted = {};
  function taskDone(id) { return !!game.state.tasks[id]; }
  function spotOf(hs) { return SPOTS[hs.id] || null; }

  function showArea(id) {
    ensureArea(id);
    for (const k of ORDER) if (areas[k]) areas[k].rt.group.visible = (k === id);
    curId = id;
    const a = cur();
    applyLook(AREAS[id]);
    world.tower.visible = false;
    world.city.visible = a.exterior; world.ground.visible = a.exterior;
    world.city.layers.disable(GLOW_LAYER);   // 室内看出去的城市不进辉光通道，省一半外景三角形
    // 室内模式下把外景整体下沉：1F 让出地面高度差（否则世界地面会赢深度测试盖住地板），顶层下沉到真实高度
    world.group.position.y = -(a.elev || 0);
    world.ground.position.y = a.exterior ? -1.2 : -0.06;
    const s = a.mod.PLAYER_START;
    player.x = s.x; player.z = s.z; player.yaw = s.yaw; player.pitch = 0; player.vx = player.vz = 0; player.yawTarget = null; player.pitchTarget = null;
    controls.lookDX = controls.lookDY = 0; controls.tap = null;
    captureEnv(id);
    audio.ambience(id);
    ui.setFloor(a.name, a.en);
    buildMarkers();
    refreshMap();
  }

  // 点击「打卡上班」：镜头从环绕位推近到大厦南立面，再淡入大堂
  let flyIn = null;
  function enterLobby() {
    if (busy || mode !== 'title') return;
    busy = true;
    game.state.name = (ui.el.name.value || '').replace(/^\s+|\s+$/g, '') || '新同事';
    ui.setEntering(true);
    audio.sfx('engage'); audio.music('play');
    const TAU = Math.PI * 2;
    flyIn = {
      t: 0, dur: 2.3,
      az0: orbit.az, el0: orbit.el, r0: orbit.r,
      az1: Math.round(orbit.az / TAU) * TAU, el1: 0.012, r1: 44,
      y0: 96 + Math.sin(orbit.el) * orbit.r, y1: 9,
      look0: 160, look1: 16
    };
    setTimeout(function () { ui.fade(true); }, 1750);
    setTimeout(function () {
      flyIn = null;
      mode = 'play'; game.state.phase = 'lobby'; game.state.startTime = Date.now();
      showArea('lobby');
      ui.setEntering(false);
      ui.setPhase('lobby');
      renderTodo();
      ui.fade(false);
      hintTimer = 10;
      floorHinted.lobby = true;
      say('欢迎入职。先去前台打个卡，点上面的任务可以直接带路。橙色菱形是彩蛋，走近点一下试试。', 6400);
      busy = false;
    }, 2250);
  }

  function leaveWork() {
    if (busy || mode !== 'play') return;
    busy = true;
    plan = null;
    ui.closeSheet(); ui.closeMap();
    ui.fade(true);
    setTimeout(function () {
      const r = game.result(new Date());
      mode = 'result';
      ui.act(null); ui.hint(null);
      drawCard(ui.el.card, r);
      ui.showResult(shareText(r));
      audio.ambience('off'); audio.music('result'); audio.sfx('badge');
      ui.fade(false);
      saveProfile(r);
      busy = false;
    }, 480);
  }

  function resetDay() {
    if (busy) return;
    busy = true;
    ui.fade(true);
    setTimeout(function () {
      // 修复：原来这里手抄了一份过期的初始状态（漏了 stats / picks / logs），
      // 第二天一做选择就会抛异常卡死；统一走 game.reset。
      game.reset(game.state.name);
      mode = 'title'; plan = null; fx = { arms: 0, suit: 0, hammer: 0 };
      for (const k in floorHinted) delete floorHinted[k];
      audio.music('title'); audio.ambience('title');
      currentHotspot = null; ui.act(null); ui.hint(null);
      for (const k of ORDER) {
        if (!areas[k]) continue;
        areas[k].rt.group.visible = false;
        const dy = areas[k].rt.dynamics;
        for (const dk in dy) { dy[dk].group.rotation.set(0, 0, 0); dy[dk].group.position.set(dy[dk].pivot[0], dy[dk].pivot[1], dy[dk].pivot[2]); for (const em of dy[dk].emissives) em.uniforms.uPulse.value = 0; }
      }
      applyLook(TITLE_LOOK); captureEnv('title');
      renderTodo();
      world.tower.visible = true; world.city.visible = true; world.ground.visible = true;
      world.city.layers.enable(GLOW_LAYER);
      world.group.position.y = 0; world.ground.position.y = -0.06;
      shared.uSunSpec.value = 1;
      ui.setPhase('title');
      ui.ready(titleStatus());
      ui.fade(false);
      busy = false;
    }, 480);
  }

  function renderTodo() {
    ui.renderTodo(TODO, game.state.tasks, function (id) {
      const t = TODO.find(function (x) { return x.id === id; });
      if (!t) return;
      const hs = ensureArea(t.area).rt.scene.hotspots.find(function (x) { return x.id === t.target; });
      if (!hs) return;
      goTo(t.area, hs.pos, t.target, hs.stand);
    });
  }

  // ---------- 可点击光标 ----------
  function buildMarkers() {
    const a = cur(), list = [];
    for (const hs of a.rt.scene.hotspots) {
      const spot = spotOf(hs);
      const done = spot ? game.spotDone(hs.id) : false;
      list.push({
        id: 'hs:' + hs.id, kind: hs.id === 'elevator' ? 'elevator' : (spot && spot.main ? 'task' : 'spot'),
        label: hs.label, pos: hs.pos, r: hs.r,
        found: done, hide: done && !!(spot && spot.main),
        onClick: function () { goTo(curId, hs.pos, hs.id, hs.stand); }
      });
    }
    for (const e of (a.rt.scene.eggs || [])) {
      const isEggDone = e.id === 'window' ? false : !!game.state.eggs[e.id === 'colleagueA' || e.id === 'colleagueB' ? 'colleague' : e.id];
      list.push({
        id: 'egg:' + e.id, kind: 'egg', label: e.label, pos: e.pos, r: 2.4, found: isEggDone, hide: false,
        onClick: function () { goTo(curId, e.pos, 'egg:' + e.id, e.stand); }
      });
    }
    markers = list;
    ui.setMarkers(list);
  }
  const vTmp = new THREE.Vector3();
  function updateMarkers() {
    const w = canvas.clientWidth, hh = canvas.clientHeight;
    const hideAll = ui.sheetOpen() || ui.mapOpen();
    const out = [];
    for (const m of markers) {
      if (m.hide) { out.push({ id: m.id, show: false }); continue; }
      vTmp.set(m.pos[0], m.pos[1] + 0.3, m.pos[2]).applyMatrix4(camera.matrixWorldInverse);
      if (vTmp.z > -0.3) { out.push({ id: m.id, show: false }); continue; }
      vTmp.applyMatrix4(camera.projectionMatrix);
      const show = !hideAll && Math.abs(vTmp.x) < 1.02 && Math.abs(vTmp.y) < 1.02;
      const dist = Math.hypot(player.x - m.pos[0], player.z - m.pos[2]);
      out.push({
        id: m.id, show: show, found: m.found,
        x: (vTmp.x * 0.5 + 0.5) * w, y: (-vTmp.y * 0.5 + 0.5) * hh,
        near: dist < m.r, far: m.kind !== 'task' && dist > 8.5
      });
    }
    ui.updateMarkers(out);
  }

  // ---------- 导航面板 ----------
  function refreshMap() {
    if (!ui.mapOpen()) return;
    const a = cur(), sc = a.rt.scene;
    const points = [];
    for (const hs of sc.hotspots) {
      const spot = spotOf(hs);
      points.push({ x: hs.pos[0], z: hs.pos[2], kind: hs.id === 'elevator' ? 'elevator' : (spot && spot.main ? 'task' : 'spot'), done: spot ? game.spotDone(hs.id) : false });
    }
    for (const e of (sc.eggs || [])) points.push({ x: e.pos[0], z: e.pos[2], kind: 'egg', done: !!game.state.eggs[e.id === 'colleagueA' || e.id === 'colleagueB' ? 'colleague' : e.id] });
    const daily = Object.keys(SPOTS).filter(function (k) { return !SPOTS[k].main; }).map(function (k) {
      return { id: k, name: SPOTS[k].title, area: AREAS[SPOTS[k].area].name, done: game.spotDone(k), count: game.spotCount(k) };
    });
    ui.renderMap({
      floors: ORDER.map(function (id) { return { id: id, name: AREAS[id].name, current: id === curId }; }),
      onFloor: function (id) { ui.closeMap(); if (id !== curId) rideTo(id, null); },
      minimap: { bounds: a.mod.BOUNDS, circles: sc.circles, boxes: sc.boxes, points: points, player: { x: player.x, z: player.z, yaw: player.yaw } },
      daily: daily,
      onDaily: function (id) {
        ui.closeMap();
        const sp = SPOTS[id], hs = ensureArea(sp.area).rt.scene.hotspots.find(function (x) { return x.id === sp.target; });
        if (hs) goTo(sp.area, hs.pos, hs.id, hs.stand);
      },
      // 彩蛋：当前楼层的排前面，没发现的排前面；点一下直接带路（跨层会自己坐电梯）
      eggs: Object.keys(EGGS).map(function (id, i) {
        const e = EGGS[id];
        return { id: id, name: e.name, found: !!game.state.eggs[id], hint: e.hint, here: e.area === curId, area: e.area === curId ? '' : AREAS[e.area].name.split(' · ')[1], i: i };
      }).sort(function (x, y) { return (x.found - y.found) || (y.here - x.here) || (x.i - y.i); }),
      onEgg: function (id) { ui.closeMap(); goEgg(id); },
      ach: game.achievements(),
      stats: STATS.map(function (s) { return { id: s.id, name: s.name, value: game.state.stats[s.id] }; })
    });
  }
  // 彩蛋清单里点一行：带路到那件东西跟前
  function goEgg(id) {
    const meta = EGGS[id];
    if (!meta) return;
    const sc = ensureArea(meta.area).rt.scene;
    if (id === 'hammer') {
      const hs = sc.hotspots.find(function (x) { return x.id === 'hammer'; });
      if (hs) goTo(meta.area, hs.pos, 'hammer', hs.stand);
      return;
    }
    let eid = id;
    if (id === 'colleague') eid = game.state.colleagueTalks.colleagueA ? 'colleagueB' : 'colleagueA';
    const e = (sc.eggs || []).find(function (x) { return x.id === eid; });
    if (e) goTo(meta.area, e.pos, 'egg:' + e.id, e.stand);
  }
  // ---------- 自动导航（一键前往） ----------
  function goTo(areaId, pos, action, stand) {
    if (mode !== 'play' || busy || ui.sheetOpen()) return;
    const steps = [];
    if (areaId !== curId) {
      const el = cur().rt.scene.elevator;
      steps.push({ type: 'walk', to: [el.pos[0], el.pos[2]], stand: el.stand || null });
      steps.push({ type: 'ride', to: areaId });
    }
    steps.push({ type: 'walk', to: [pos[0], pos[2]], stand: stand || null });
    plan = { steps: steps, i: 0, action: action };
    player.yawTarget = null; player.pitchTarget = null;
    startStep();
    ui.note(FINE_POINTER ? '自动导航中 · 按 WASD 可取消' : '自动导航中 · 推一下摇杆可取消', 2200);
    audio.sfx('nav');
  }

  function startStep() {
    const st = plan.steps[plan.i];
    if (st.type === 'walk') {
      const nav = cur().nav;
      // 走到「站位点」而不是目标本身：目标常常在柜台、电梯门这类碰撞体里
      const goal = st.stand ? { x: st.stand[0], z: st.stand[1] } : approach(nav, player.x, player.z, st.to[0], st.to[1], st.standoff);
      st.path = findPath(nav, player.x, player.z, goal.x, goal.z);
      st.k = 0; st.stuck = 0;
    } else if (st.type === 'ride') {
      rideTo(st.to, function () { nextStep(); }, true);
    }
  }
  function nextStep() {
    plan.i++;
    if (plan.i >= plan.steps.length) {
      const act = plan.action; plan = null;
      audio.sfx('arrive');
      if (act) setTimeout(function () { runAction(act); }, 140);
      return;
    }
    startStep();
  }

  // keepPlan：作为「一键前往」其中一步时不能清空计划，否则换层后剩下的走位步骤会丢
  function rideTo(id, done, keepPlan) {
    if (busy) return;
    busy = true;
    if (!keepPlan) plan = null;
    ui.closeSheet();
    ui.fade(true, '电梯运行中 · ' + AREAS[id].name);
    audio.sfx('elevator');
    setTimeout(function () {
      showArea(id);
      game.state.floorRides += 1;
      // 新楼层第一帧要编译着色器、上传网格：先在黑场里画一帧，再淡入，避免淡入时卡顿
      setTimeout(function () {
        ui.fade(false);
        busy = false;
        ui.note('已到达 ' + AREAS[id].name, 2000);
        // 第一次到这一层：提醒一句这层有几处彩蛋（上一轮加的置景很多人没注意到）
        if (!floorHinted[id]) {
          floorHinted[id] = true;
          let left = 0;
          for (const k in EGGS) if (EGGS[k].area === id && !game.state.eggs[k]) left++;
          if (left) say('这一层有 ' + left + ' 处彩蛋没发现。橙色菱形标记的都能点，导航里有完整清单。', 4600);
        }
        if (done) done();
      }, 220);
    }, 460);
  }

  function updateAuto(dt) {
    if (!plan || busy) return;
    const st = plan.steps[plan.i];
    if (st.type !== 'walk') return;
    const p = st.path[st.k];
    if (!p) { nextStep(); return; }
    const dx = p.x - player.x, dz = p.z - player.z, d = Math.hypot(dx, dz);
    if (d < 0.14) { st.k++; st.stuck = 0; return; }
    const step = Math.min(d, 4.4 * dt);
    const np = collide(player.x + dx / d * step, player.z + dz / d * step);
    const moved = Math.hypot(np[0] - player.x, np[1] - player.z);
    player.x = np[0]; player.z = np[1];
    // 卡住保护：被碰撞体挡住时直接跳到下一个拐点，保证「一键前往」一定能走到
    st.stuck = moved < step * 0.35 ? (st.stuck || 0) + dt : 0;
    if (st.stuck > 0.45) { st.k++; st.stuck = 0; }
    if (performance.now() - lastLook > 500) {
      player.yaw = turnToward(player.yaw, Math.atan2(-dx, -dz), dt * 3.6);
      player.pitch += (0 - player.pitch) * Math.min(1, dt * 2.5);
    }
  }

  function cancelAuto() {
    if (!plan) return;
    plan = null;
    ui.note('已取消自动导航', 1400);
  }

  // ---------- 交互 ----------
  const STAT_NAME = {}, STAT_EN = {};
  STATS.forEach(function (s) { STAT_NAME[s.id] = s.name; STAT_EN[s.id] = s.en; });

  function runAction(id) {
    if (busy || mode !== 'play') return;
    // 到了之后转头看向目标：交互点和彩蛋物件都要（原来彩蛋不转头，人走到了，镜头却还对着走路的方向，物件根本不在画面里）
    const sc = cur().rt.scene;
    const tgt = id.indexOf('egg:') === 0 ? (sc.eggs || []).find(function (x) { return x.id === id.slice(4); }) : sc.hotspots.find(function (x) { return x.id === id; });
    if (tgt) {
      const dx = tgt.pos[0] - player.x, dz = tgt.pos[2] - player.z, d = Math.hypot(dx, dz);
      if (d > 0.05) {
        player.yawTarget = Math.atan2(-dx, -dz);
        // 彩蛋物件有高有低（地上的坑、墙上的镖盘）：连俯仰一起对准，再略微压低一点，让它落在画面中间偏上、不被字幕框挡住。
        // 主任务 / 日常的交互点保持平视（下半屏是弹层，低头反而看不到全息管家）。
        if (id.indexOf('egg:') === 0) player.pitchTarget = clamp(Math.atan2(tgt.pos[1] - 1.62, d) * 0.9 - 0.09, -0.8, 0.5);
      }
    }
    if (id === 'elevator') openElevator();
    else if (id.indexOf('egg:') === 0) triggerEgg(id.slice(4));
    else if (SPOTS[id]) openSpot(id);
  }

  function openSpot(id) {
    const spot = SPOTS[id];
    if (!spot) return;
    if (id === 'clockin' && game.state.tasks.clockin) { say('已经打过卡了（' + hhmm(game.state.clockIn) + '）。', 2600, null, true); audio.sfx('deny'); return; }
    if (!spot.repeat && game.spotDone(id)) {
      const opt = spot.options.find(function (o) { return o.id === game.state.picks[id]; });
      ui.dialog(spot.title, (opt ? opt.reply : '') + '（这一项今天已经做过了）', [{ label: '好的', onPick: ui.closeSheet }]);
      return;
    }
    ui.choice(spot.title, spot.q, spot.options.map(function (o, i) {
      return { tag: String.fromCharCode(65 + i), label: o.label, onPick: function () { applyChoice(id, o.id); } };
    }));
  }

  function gainText(gain) {
    const parts = [];
    for (const k in gain) if (gain[k]) parts.push({ name: STAT_NAME[k], en: STAT_EN[k], value: gain[k] });
    return parts;
  }

  function applyChoice(spotId, optionId) {
    const res = game.choose(spotId, optionId);
    if (!res) return;
    const gain = gainText(res.gain);
    // 打卡：先收起选项弹层，让人看得到工牌划过读卡器的那一下
    if (spotId === 'clockin') { ui.closeSheet(); playClockIn(function () { afterChoice(res, gain); }); return; }
    if (spotId === 'armor') { fx.suit = 3.2; audio.sfx('scan'); }
    if (spotId === 'hammer') { openHammerHold(res); return; }
    afterChoice(res, gain);
  }

  function afterChoice(res, gain) {
    buildMarkers(); renderTodo();
    // 主任务完成是一小段号角，日常只是属性跳格的几声
    if (res.spot.main) audio.sfx('task'); else if (gain.length) audio.sfx('gain');
    ui.dialog(res.spot.title, res.opt.reply, [{ label: '好的', onPick: function () {
      ui.closeSheet();
      if (res.spot.id === 'brief') say('简报完成。接下来去 B1 战甲工坊。', 3200);
    } }], gain);
  }

  // 打卡：工牌在读卡器上划过的动画
  function playClockIn(done) {
    const card = ensureArea('lobby').rt.card;
    if (!card) { finishClockIn(); if (done) done(); return; }
    // 读卡器位置由大堂场景给出；沿读卡器所在台面的切向划卡
    const cr = areas.lobby.rt.scene.cardReader || [0, 1.07, 1.05];
    const dir = areas.lobby.rt.scene.cardDir || [1, 0];
    busy = true;
    card.visible = true;
    setTimeout(function () { audio.sfx('card'); }, 300);
    const t0 = performance.now();
    (function anim() {
      const k = Math.min(1, (performance.now() - t0) / 900);
      const s = -0.28 + k * 0.56, lift = Math.sin(k * Math.PI) * 0.05;
      card.position.set(cr[0] + dir[0] * s, cr[1] + lift, cr[2] + dir[1] * s);
      card.rotation.y = Math.atan2(-dir[1], dir[0]);
      if (k < 1) { requestAnimationFrame(anim); return; }
      card.visible = false; busy = false;
      finishClockIn();
      if (done) done();
    })();
  }
  function finishClockIn() {
    const now = new Date();
    if (game.clockIn(now)) say('打卡成功 ' + hhmm(now) + '。接下来去简报台。', 3400, null, true);
  }

  function openHammerHold(res) {
    if (busy) return;
    const hm = cur().rt.dynamics.hammer;
    const baseY = hm ? hm.group.position.y : 0;
    let holding = false, progress = 0, finished = false, timer = 0;
    const fill = h('div', { className: 'meter__fill' });
    const bar = h('div', { className: 'hold__bar' });
    const label = h('span', { className: 'hold__label', text: HAMMER_TEXT.hold });
    const holdBtn = h('button', { type: 'button', className: 'cta cta--s cf hold' }, [bar, label]);
    const text = h('p', { className: 'sheet__text', text: res ? res.opt.reply : HAMMER_TEXT.intro });
    const closeBtn = h('button', { type: 'button', className: 'btn btn--ghost', text: '算了' });
    ui.openSheet(h('div', null, [ui.sheetHead('举锤挑战'), text, h('div', { className: 'meter' }, [fill]), holdBtn, h('div', { className: 'sheet__actions' }, [closeBtn])]));
    const ceiling = game.hammerCeiling();
    timer = setInterval(function () {
      if (finished) return;
      if (holding && progress < ceiling) progress = Math.min(ceiling, progress + 0.022);
      else if (!holding && progress > 0) progress = Math.max(0, progress - 0.03);
      const w = Math.round(progress * 100) + '%';
      fill.style.width = w; bar.style.width = w;
      if (progress > 0.01) audio.holdSet(progress); else audio.holdEnd();
      if (hm) {
        hm.group.rotation.z = progress * 1.15 + (holding && progress >= ceiling ? Math.sin(performance.now() * 0.05) * 0.03 : 0);
        hm.group.position.y = baseY + progress * 0.12;
      }
    }, 33);
    function finish() {
      if (finished) return;
      finished = true; clearInterval(timer);
      const outcome = game.hammerOutcome(progress);
      game.recordHammer(outcome);
      text.textContent = outcome === 'lift' ? HAMMER_TEXT.lift : outcome === 'wobble' ? HAMMER_TEXT.wobble : HAMMER_TEXT.fail;
      holdBtn.disabled = true; closeBtn.textContent = '继续';
      buildMarkers(); renderTodo();
      audio.holdEnd();
      if (outcome === 'lift') { audio.sfx('thunder'); audio.sfx('task', null, 0.9); }
      else audio.sfx(outcome === 'wobble' ? 'wobble' : 'thud');
      say(outcome === 'lift' ? '成功举起。这一条我会如实记进档案。' : '挑战已记录。', 3600, { kind: 'egg', tag: '彩蛋 · ' + EGGS.hammer.name + ' ' + game.eggCount() + '/' + EGG_TOTAL }, true);
      refreshMap();
    }
    holdBtn.addEventListener('pointerdown', function (e) {
      if (finished) return;
      holding = true;
      if (holdBtn.setPointerCapture) holdBtn.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    const release = function () { if (!holding) return; holding = false; if (progress > 0.2) finish(); };
    holdBtn.addEventListener('pointerup', release);
    holdBtn.addEventListener('pointercancel', release);
    closeBtn.addEventListener('click', function () {
      clearInterval(timer); ui.closeSheet(); audio.holdEnd();
      if (hm) { hm.group.position.y = baseY; hm.group.rotation.z = 0; }
    });
  }

  function openElevator() {
    ui.choice('电梯', '选择楼层：', ORDER.map(function (id) {
      return { tag: id === curId ? '●' : '○', label: AREAS[id].name + (id === curId ? '（当前）' : ''), onPick: function () { ui.closeSheet(); if (id !== curId) rideTo(id, null); } };
    }));
  }

  function talkTo(id) {
    const lines = COLLEAGUE_LINES[id] || ['……'];
    const n = game.state.colleagueTalks[id] || 0;
    game.state.colleagueTalks[id] = n + 1;
    audio.sfx('holo');
    ui.dialog('全息同事', lines[n % lines.length], [{ label: '好的', onPick: function () {
      ui.closeSheet();
      if (game.state.colleagueTalks.colleagueA && game.state.colleagueTalks.colleagueB && !game.state.eggs.colleague) eggSay('colleague', '两位全息同事你都聊过了。社交这一项，记你一笔。');
    } }]);
  }

  function triggerEgg(id) {
    if (id === 'colleagueA' || id === 'colleagueB' || id === 'tech' || id === 'colleagueC') { talkTo(id); return; }
    if (id === 'window') { player.yawTarget = Math.PI; player.pitchTarget = 0; ui.note('在窗前朝外站一会儿……', 2600); return; }
    if (EGG_SFX[id]) audio.sfx(EGG_SFX[id]);
    if (id === 'logo') game.state.logoTaps += 1;
    if (id === 'arms' || id === 'ext') fx.arms = 3.5;
    if (id === 'ext') audio.sfx('spray');
    if (id === 'roster') { if (game.addEgg('roster')) { audio.sfx('egg', null, 0.45); refreshMap(); } ui.dialog(ROSTER.title, ROSTER.text, [{ label: '知道了', onPick: ui.closeSheet }]); }
    else if (EGG_LINES[id]) eggSay(id, EGG_LINES[id]);
    buildMarkers();
  }

  // 直接点 3D 物件（标志、全息同事、锤子）
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function handleTap(t) {
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((t.x - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((t.y - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const a = cur();
    const targets = [];
    if (a.rt.meshes.eLogo) targets.push(a.rt.meshes.eLogo);
    for (const k in a.rt.holoMeshes) targets.push(a.rt.holoMeshes[k]);
    if (a.rt.dynamics.hammer) targets.push(a.rt.dynamics.hammer.group);
    const hits = raycaster.intersectObjects(targets, true);
    if (!hits.length) return;
    const hg = a.rt.dynamics.hammer ? a.rt.dynamics.hammer.group : null;
    let o = hits[0].object;
    while (o && o !== hg && o.parent && o.parent !== a.rt.group && o.parent !== hg) o = o.parent;
    if (a.rt.meshes.eLogo && o === a.rt.meshes.eLogo) triggerEgg('logo');
    else if (hg && (o === hg || o.parent === hg)) runAction('hammer');
    else for (const k in a.rt.holoMeshes) if (a.rt.holoMeshes[k] === o) { triggerEgg(k); return; }
  }

  // 首屏的锁定环跟着大厦上的标志走；标志转到背面就淡出
  const signPos = new THREE.Vector3(), signN = new THREE.Vector3(), signV = new THREE.Vector3();
  function updateReticle() {
    if (!world.sign) return;
    camera.updateMatrixWorld();
    world.sign.getWorldPosition(signPos);
    signN.set(0, 0, 1).transformDirection(world.sign.matrixWorld);
    signV.copy(camera.position).sub(signPos);
    const dist = signV.length();
    const facing = signN.dot(signV) / dist;
    signV.copy(signPos).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    const w = canvas.clientWidth, hh = canvas.clientHeight;
    const on = !flyIn && facing > 0.22 && Math.abs(signV.x) < 0.9 && Math.abs(signV.y) < 0.9;
    // 标志在屏幕上的半径：按视角换算，环比标志略大一圈
    const px = 15.5 / (dist * Math.tan(camera.fov * Math.PI / 360)) * hh * 0.5;
    ui.setReticle((signV.x * 0.5 + 0.5) * w, (-signV.y * 0.5 + 0.5) * hh, clamp(px / 21, 0.7, w < 480 ? 1.25 : 1.5), on, w);
  }

  // ---------- 每帧 ----------
  function updateTitle(dt) {
    if (flyIn) {
      const f = flyIn;
      f.t = Math.min(1, f.t + dt / f.dur);
      const e = f.t < 0.5 ? 4 * f.t * f.t * f.t : 1 - Math.pow(-2 * f.t + 2, 3) / 2;
      orbit.az = f.az0 + (f.az1 - f.az0) * e;
      orbit.el = f.el0 + (f.el1 - f.el0) * e;
      orbit.r = f.r0 * Math.pow(f.r1 / f.r0, e);
      const cy = f.y0 + (f.y1 - f.y0) * e, ly = f.look0 + (f.look1 - f.look0) * e;
      const ce = Math.cos(orbit.el), se = Math.sin(orbit.el);
      camera.position.set(Math.sin(orbit.az) * ce * orbit.r, cy, Math.cos(orbit.az) * ce * orbit.r);
      camera.lookAt(0, ly, 0);
      controls.lookDX = controls.lookDY = controls.zoom = 0; controls.tap = null;
      updateReticle();
      return;
    }
    orbit.az -= controls.lookDX * 0.005;
    orbit.el = clamp(orbit.el + controls.lookDY * 0.003, -0.02, 0.55);
    orbit.r = clamp(orbit.r * (1 + controls.zoom * 0.0012), 220, 620);
    controls.lookDX = controls.lookDY = controls.zoom = 0; controls.tap = null;
    orbit.az += dt * 0.04;
    const ce = Math.cos(orbit.el), se = Math.sin(orbit.el);
    camera.position.set(Math.sin(orbit.az) * ce * orbit.r, 96 + se * orbit.r, Math.cos(orbit.az) * ce * orbit.r);
    camera.lookAt(0, 160, 0);
    updateReticle();
  }

  function updatePlay(dt) {
    if (controls.lookDX || controls.lookDY) { lastLook = performance.now(); player.yawTarget = null; player.pitchTarget = null; }
    player.yaw -= controls.lookDX * 0.0042;
    player.pitch = clamp(player.pitch - controls.lookDY * 0.0035, -1.05, 1.05);
    controls.lookDX = controls.lookDY = 0; controls.zoom = 0;
    // 顶栏的航向读数：yaw=0 朝 -Z 记作 000°，顺时针递增
    ui.setHeading(((Math.round(-player.yaw * 180 / Math.PI) % 360) + 360) % 360);
    // 到达交互点后自动转向目标
    if (player.yawTarget !== null && player.yawTarget !== undefined) {
      player.yaw = turnToward(player.yaw, player.yawTarget, dt * 5.5);
      let d = player.yawTarget - player.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) < 0.02) player.yawTarget = null;
    }
    if (player.pitchTarget !== null && player.pitchTarget !== undefined) {
      player.pitch += (player.pitchTarget - player.pitch) * Math.min(1, dt * 6);
      if (Math.abs(player.pitchTarget - player.pitch) < 0.01) player.pitchTarget = null;
    }
    let mx = controls.moveX, my = controls.moveY;
    const k = controls.keys;
    if (k.left) mx -= 1; if (k.right) mx += 1; if (k.up) my += 1; if (k.down) my -= 1;
    if (mx || my) cancelAuto();
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    const fwx = -Math.sin(player.yaw), fwz = -Math.cos(player.yaw), rtx = Math.cos(player.yaw), rtz = -Math.sin(player.yaw);
    const speed = 3.4, accel = Math.min(1, dt * 10);
    player.vx += ((fwx * my + rtx * mx) * speed - player.vx) * accel;
    player.vz += ((fwz * my + rtz * mx) * speed - player.vz) * accel;
    const px0 = player.x, pz0 = player.z;
    const p = collide(player.x + player.vx * dt, player.z + player.vz * dt);
    player.x = p[0]; player.z = p[1];
    updateAuto(dt);

    // 走路时一点点视点起伏（系统开了「减弱动态效果」就不加）
    const spd = Math.hypot(player.x - px0, player.z - pz0) / dt;
    bob.amp += (Math.min(1, spd / 3) - bob.amp) * Math.min(1, dt * 6);
    bob.phase += spd * dt * 2.9;
    // 脚步声：跟着视点起伏的节拍走（每 1.5π 一步，正常走大约一秒两步）
    const stepNo = Math.floor(bob.phase / (Math.PI * 1.5));
    if (stepNo !== bob.step) { bob.step = stepNo; if (bob.amp > 0.4) audio.sfx('step', curId); }
    const bobY = REDUCED_MOTION ? 0 : Math.sin(bob.phase) * 0.02 * bob.amp;
    camera.position.set(player.x, 1.62 + bobY, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
    camera.updateMatrixWorld();
    const ar = cur();
    ar.rt.update(shared.uTime.value);

    // 区域内的动态部件
    if (ar.rt.dynamics.armL) {
      const boost = fx.arms > 0 ? 2.4 : 0.18;
      ar.rt.dynamics.armL.group.rotation.y += dt * boost;
      ar.rt.dynamics.armR.group.rotation.y -= dt * boost * 0.8;
    }
    if (ar.rt.dynamics.suit) {
      const s = ar.rt.dynamics.suit;
      s.group.rotation.y += dt * (fx.suit > 0 ? 2.2 : (game.state.tasks.armor ? 0.25 : 0));
      const pulse = fx.suit > 0 ? 1 : (game.state.tasks.armor ? 0.35 : 0);
      for (const m of s.emissives) m.uniforms.uPulse.value = pulse;
    }
    if (fx.arms > 0) fx.arms -= dt;
    if (fx.suit > 0) fx.suit -= dt;

    // 最近的交互点 → 底部操作按钮
    let near = null;
    const hs = ar.rt.scene.hotspots;
    for (let i = 0; i < hs.length; i++) {
      const spot = spotOf(hs[i]);
      if (spot && spot.main && !spot.repeat && game.spotDone(hs[i].id) && hs[i].id !== 'hammer' && hs[i].id !== 'elevator') continue;
      const d = Math.hypot(player.x - hs[i].pos[0], player.z - hs[i].pos[2]);
      if (d < hs[i].r && (!near || d < near.d)) near = { id: hs[i].id, label: hs[i].label, d: d };
    }
    if (!ui.sheetOpen() && !ui.mapOpen()) {
      if (near) { if (!currentHotspot || currentHotspot.id !== near.id) { currentHotspot = near; ui.act(near.label, function () { runAction(near.id); }); } }
      else if (currentHotspot) { currentHotspot = null; ui.act(null); }
    } else if (currentHotspot) { currentHotspot = null; ui.act(null); }

    if (hintTimer > 0) {
      hintTimer -= dt;
      ui.hint(FINE_POINTER ? '点光标自动带路 · 按住鼠标拖动转视角 · WASD 走动' : '点光标自动带路 · 拖动转视角 · 摇杆走动');
      if (hintTimer <= 0) ui.hint(null);
    }

    // 彩蛋：在大堂落地窗前朝外站 4 秒
    if (curId === 'lobby' && player.z > 7.0 && Math.abs(Math.atan2(Math.sin(player.yaw - Math.PI), Math.cos(player.yaw - Math.PI))) < 0.9) {
      game.state.windowTime += dt;
      if (game.state.windowTime > 4 && !game.state.eggs.window) { audio.sfx('wind'); eggSay('window', EGG_LINES.window); }
    }

    updateMarkers();
    if (ui.mapOpen()) { mapTick++; if (mapTick % 20 === 0) refreshMap(); }

    if (controls.tap) { const tp = controls.tap; controls.tap = null; if (!ui.sheetOpen() && !ui.mapOpen()) handleTap(tp); }
  }

  let last = performance.now(), acc = 0, frames = 0, low = 0, high = 0, downs = 0, ups = 0, running = true, lastFps = 0;
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now;
    if (dt <= 0) return;
    if (dt > 0.1) dt = 0.1;
    shared.uTime.value += dt;
    if (mode === 'title') updateTitle(dt); else if (mode === 'play') updatePlay(dt);
    renderer.info.reset();
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    if (glow && mode !== 'result') glow.render(scene, camera, glowGain);

    acc += dt; frames++;
    if (acc >= 1.5) {
      const fps = frames / acc; acc = 0; frames = 0;
      // 自动画质：连续两个窗口低于 24 帧降一档（低于 15 帧直接降两档，弱机不用熬 9 秒）；
      // 降过档之后如果连续 9 秒都在 50 帧以上，说明刚才只是编译着色器之类的瞬时卡顿，试着升回一档（最多两次）。
      if (!tierLock && mode !== 'result') {
        if (fps < 24 && tier > 0) {
          low++; high = 0;
          if (low >= 2) { tier = Math.max(0, tier - (fps < 15 ? 2 : 1)); low = 0; downs++; resize(); }
        } else {
          low = 0;
          if (fps >= 50 && tier < TIERS.length - 1 && downs > 0 && ups < 2) { high++; if (high >= 6) { tier++; ups++; high = 0; resize(); } } else high = 0;
        }
      }
      lastFps = fps;
      // 帧率 / draw call 读数只在 ?debug=1 或 ?stats=1 时显示（原来对所有人常显）
      if (DEMO.showStats && SHOW_STATS) {
        const info = renderer.info.render;
        ui.setStats(Math.round(fps) + ' FPS · ' + info.calls + ' DC · ' + Math.round(info.triangles / 1000) + 'k tris · 档位 ' + tier);
      }
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { running = false; }
    else if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  });
  canvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault(); running = false; lostCount++;
    if (lostCount > 2) { ui.fallback('context', function () { drawCard(ui.el.card, game.result(new Date())); ui.showResult(shareText(game.result(new Date()))); }); }
  });
  canvas.addEventListener('webglcontextrestored', function () {
    if (lostCount > 2) return;
    // 上下文恢复后 RT 里的内容都没了：环境反射缓存清空重抓
    for (const k in envCache) { envCache[k].rt.dispose(); delete envCache[k]; }
    captureEnv(mode === 'title' ? 'title' : curId);
    running = true; last = performance.now(); requestAnimationFrame(frame);
  });

  // ---------- 存档（容器内用 Storage API，普通浏览器演示用 localStorage） ----------
  function loadProfile() {
    const mt = window.xhs && window.xhs.miniTool;
    if (mt && typeof mt.getStorage === 'function') {
      return mt.getStorage({ key: 'profile' }).then(function (r) {
        try { return r && r.data ? JSON.parse(r.data) : null; } catch (e) { return null; }
      }).catch(function () { return null; });
    }
    if (window.xhs) return Promise.resolve(null);
    try { return Promise.resolve(JSON.parse(localStorage.getItem('avengers-demo-profile') || 'null')); } catch (e) { return Promise.resolve(null); }
  }
  function saveProfile(r) {
    const data = { days: attendanceDays + 1, eggs: Object.keys(game.state.eggs), last: dateKey(new Date()), best: r.title };
    attendanceDays = data.days;
    const mt = window.xhs && window.xhs.miniTool;
    if (mt && typeof mt.setStorage === 'function') {
      profileWrite = profileWrite.then(function () {
        return mt.setStorage({ key: 'profile', data: JSON.stringify(data) });
      }).catch(function () {});
      return;
    }
    if (window.xhs) return;
    try { localStorage.setItem('avengers-demo-profile', JSON.stringify(data)); } catch (e) { /* 演示环境忽略 */ }
  }
  let attendanceDays = 0;
  let profileWrite = Promise.resolve();

  // ---------- 分享 ----------
  async function cardDataUrl() { return ui.el.card.toDataURL('image/png'); }
  async function cardFilePath() {
    const mt = window.xhs && window.xhs.miniTool;
    const url = await cardDataUrl();
    if (mt && typeof mt.writeTempFile === 'function') {
      try { const w = await mt.writeTempFile({ data: url }); if (w && w.filePath) return w.filePath; } catch (e) { /* 退回 data URI */ }
    }
    return url;
  }
  async function saveCard() {
    const mt = window.xhs && window.xhs.miniTool;
    if (mt && typeof mt.saveImageToPhotosAlbum === 'function') {
      try { await mt.saveImageToPhotosAlbum({ filePath: await cardFilePath() }); ui.resultStatus('已保存到相册。'); }
      catch (e) { ui.resultStatus('保存失败：可能未授权相册权限，或你取消了保存。'); }
      return;
    }
    if (window.xhs) { ui.resultStatus('当前客户端版本不支持保存图片，请长按工牌图片保存。'); return; }
    const a = document.createElement('a');
    a.href = await cardDataUrl(); a.download = 'avengers-badge.png';
    document.body.appendChild(a); a.click(); a.remove();
    ui.resultStatus('已触发下载（浏览器演示环境）。');
  }
  async function postNote() {
    const mt = window.xhs && window.xhs.miniTool;
    if (!mt || typeof mt.postNote !== 'function') { ui.resultStatus('当前环境不支持直接发笔记，请先保存图片后手动发布。'); return; }
    try {
      await mt.postNote({
        title: '我在' + IP.tower + '上班的一天',
        content: shareText(game.result(game.state.clockOut || new Date())),
        pageType: 'photo_publish',
        mediaInfo: { image_resources: [{ url: await cardFilePath() }] }
      });
      ui.resultStatus('已唤起发布页，编辑后发布即可。');
    } catch (e) { ui.resultStatus('没有唤起发布页，可能被取消或客户端版本过低。'); }
  }

  // ---------- 启动 ----------
  ui.el.start.addEventListener('click', enterLobby);
  ui.el.leave.addEventListener('click', leaveWork);
  ui.el.save.addEventListener('click', saveCard);
  ui.el.post.addEventListener('click', postNote);
  ui.el.again.addEventListener('click', resetDay);
  ui.el.navBtn.addEventListener('click', function () {
    if (ui.mapOpen()) { ui.closeMap(); return; }
    ui.closeSheet();
    ui.openMap(); mapTick = 0; refreshMap();
  });
  ui.el.mapClose.addEventListener('click', ui.closeMap);
  // ---------- 声音 ----------
  ui.setSound(audio.isEnabled(), audio.supported);
  ui.onSound(function () {
    const on = !audio.isEnabled();
    audio.unlock(); audio.setEnabled(on);
    ui.setSound(on, audio.supported);
    if (on) audio.sfx('choose');
    if (mode === 'play') ui.note(on ? '声音已打开' : '已静音', 1400);
  });
  // 第一次点按（以及从后台回来之后的点按）解锁声音；所有按钮统一带一声轻响
  const onGesture = function () { audio.unlock(); };
  document.addEventListener('touchend', onGesture, true);
  document.addEventListener('keydown', onGesture, true);
  document.addEventListener('click', function (e) {
    audio.unlock();
    const b = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!b || b.disabled || b.hasAttribute('data-snd') || b.id === 'start' || b.classList.contains('mk') || b.classList.contains('hold')) return;
    audio.sfx(b.classList.contains('choice') ? 'choose' : 'tap');
  }, true);
  // 弹层收起来的一声（马上又弹出下一张的时候不响）
  ui.hooks.onSheet = function (open) {
    if (open) { audio.sfx('open'); return; }
    setTimeout(function () { if (!ui.sheetOpen()) audio.sfx('close'); }, 60);
  };
  audio.music('title'); audio.ambience('title');

  ui.setPhase('title');
  ui.renderTodo(TODO, game.state.tasks, function () {});
  ui.setButler(IP.butler);

  resize();
  applyLook(TITLE_LOOK);
  captureEnv('title');
  // 首屏先出画面，再建大堂；按钮在大堂就绪后才可点。其余两层排在空闲时段。
  function titleStatus() {
    const controlsHint = FINE_POINTER ? '按住鼠标拖动旋转视角，滚轮缩放' : '拖动旋转视角，双指缩放';
    return (attendanceDays > 0 ? '已出勤 ' + attendanceDays + ' 天 · ' : '') + controlsHint;
  }
  let lobbyReady = false, profileReady = false;
  function maybeReady() { if (lobbyReady && profileReady) ui.ready(titleStatus()); }
  loadProfile().then(function (p) {
    if (p && Number.isSafeInteger(p.days) && p.days > 0) attendanceDays = p.days;
  }).catch(function () { /* 用默认文案 */ }).then(function () { profileReady = true; maybeReady(); });
  const idle = window.requestIdleCallback ? function (fn) { window.requestIdleCallback(fn, { timeout: 1500 }); } : function (fn) { setTimeout(fn, 350); };
  function warmRest() {
    const next = ORDER.find(function (id) { return !areas[id]; });
    if (!next) return;
    // 推近镜头的两秒里别建，免得动画卡顿
    if (flyIn || busy) { setTimeout(warmRest, 900); return; }
    idle(function () { if (!flyIn && !busy) ensureArea(next); setTimeout(warmRest, 250); });
  }
  setTimeout(function () {
    ensureArea('lobby'); lobbyReady = true; maybeReady();
    setTimeout(warmRest, 400);
  }, 60);
  if (DEBUG) {
    window.__demo = {
      // 调试：直接出一张「打满一天」的工牌，用来检查卡面排版
      card: function (heroId) {
        const now = new Date();
        game.reset('见习特工');
        game.clockIn(now);
        [['clockin', 'early'], ['brief', 'social'], ['reception', 'probe'], ['pantry', 'coffee'], ['pantry', 'treat'],
          ['armor', 'calibrate'], ['bench', 'finish'], ['sim', 'tactics'], ['datacrux', 'files'],
          ['hammer', 'twohands'], ['bar', 'mix'], ['kitchen', 'cook'], ['sofa', 'cards']].forEach(function (p) { game.choose(p[0], p[1]); });
        game.recordHammer('lift');
        ['logo', 'arms', 'bike', 'reactor', 'shield', 'fridge', 'pager', 'tesseract', 'colleague', 'window'].forEach(function (e) { game.addEgg(e); });
        const res = game.result(now);
        if (heroId) { const h = HEROES.find(function (x) { return x.id === heroId; }); if (h) { res.hero = h; res.title = h.name + '型 · ' + h.title; } }
        drawCard(ui.el.card, res);
        ui.showResult(shareText(res));
        return res.title;
      },
      // 调试：打开导航面板
      map: function () { ui.setPhase('lobby'); ui.openMap(); mapTick = 0; refreshMap(); },
      // 调试：直接弹一个选项卡，检查弹层排版与等权重样式
      sheet: function () {
        ui.setPhase('lobby');
        ui.choice('前台打卡', '早上好。打卡有三种方式，你选哪种？', [
          { tag: 'A', label: '提前十分钟到，在门口等前台开门', onPick: function () { ui.closeSheet(); } },
          { tag: 'B', label: '准点刷工牌，一秒不差', onPick: function () { ui.closeSheet(); } },
          { tag: 'C', label: '踩着点冲进来，工牌差点没刷上', onPick: function () { ui.closeSheet(); } }
        ], '每个选项对今天的属性和工牌结局影响不同，选完就改不了了。');
      },
      pose: function (x, z, yawDeg, pitchDeg) { player.x = x; player.z = z; player.yaw = yawDeg * Math.PI / 180; player.pitch = (pitchDeg || 0) * Math.PI / 180; player.vx = player.vz = 0; player.yawTarget = null; player.pitchTarget = null; plan = null; },
      area: function (id) { showArea(id); },
      state: function () { return { area: curId, mode: mode, x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch, tasks: game.state.tasks, eggs: Object.keys(game.state.eggs), plan: !!plan, tier: tier, glow: !!glow, fps: Math.round(lastFps), stats: game.state.stats, built: Object.keys(areas) }; },
      orbit: function (az, el, r) { orbit.az = az; if (el !== undefined) orbit.el = el; if (r !== undefined) orbit.r = r; },
      look: function (exposure, glowK) { if (exposure) shared.uExposure.value = exposure; if (glowK !== undefined) glowGain = glowK; },
      dbg: { scene: scene, areas: areas, renderer: renderer, shared: shared, camera: camera, audio: audio },
      probe: function () {
        const a = cur(), out = [];
        a.rt.group.traverse(function (o) {
          if (!o.isMesh || !o.geometry) return;
          const g = o.geometry, pos = g.getAttribute('position'), bk = g.getAttribute('baked');
          let bmin = null, bmax = null, bmean = 0;
          if (bk) { bmin = [9, 9, 9]; bmax = [0, 0, 0]; for (let i = 0; i < bk.count; i++) { const v = [bk.getX(i), bk.getY(i), bk.getZ(i)]; for (let k = 0; k < 3; k++) { if (v[k] < bmin[k]) bmin[k] = v[k]; if (v[k] > bmax[k]) bmax[k] = v[k]; bmean += v[0] + v[1] + v[2]; } bmean /= bk.count * 3; } }
          const u = o.material.uniforms || {};
          out.push({ name: o.name || o.type, tris: (g.index ? g.index.count : pos.count) / 3, verts: pos.count, vis: o.visible, baked: !!bk, bmin: bmin, bmax: bmax, bmean: bmean, flat: u.uFlat ? u.uFlat.value : null, scale: u.uBakeScale ? u.uBakeScale.value : null, culled: o.frustumCulled });
        });
        return { area: curId, bakedOk: a.rt.bakedOk, info: renderer.info.render, meshes: out };
      }
    };
  }

  last = performance.now();
  requestAnimationFrame(frame);
}());
