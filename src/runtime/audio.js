// 声音：背景音乐、环境声、音效全部用 WebAudio 实时合成，包里不带任何音频文件
// （平台白名单里没有音频格式，也不能联网）。
// 音乐是为这个项目写的原创曲子：C 小调，100 拍 / 分钟，A、B 两段各 8 小节。
// 没有引用任何电影配乐的旋律；要换曲子只改下面的 SONG。
// 用法：const audio = createAudio(); 第一次用户手势里调 audio.unlock()；
//       audio.music('title' | 'play' | 'result' | 'off')、audio.ambience(areaId)、audio.sfx(name)。
// 离线渲染（出试听文件）：createAudio({ ctx: new OfflineAudioContext(...) }).renderSong(mode, bars)。

const A4 = 440;
const hz = (m) => A4 * Math.pow(2, (m - 69) / 12);

// ---------- 曲谱 ----------
// 和弦：根音（MIDI）+ 三和弦音程
const CH = {
  Cm: [36, [0, 3, 7]], Ab: [32, [0, 4, 7]], Bb: [34, [0, 4, 7]], Eb: [39, [0, 4, 7]],
  Fm: [29, [0, 3, 7]], G: [31, [0, 4, 7]]
};
const SONG = {
  bpm: 100,
  // 每段 8 小节，每小节 4 拍。mel：[MIDI 音高, 起拍, 时值（拍）]
  A: {
    chords: ['Cm', 'Cm', 'Ab', 'Bb', 'Cm', 'Cm', 'Ab', 'G'],
    mel: [[60, 0, 3], [62, 3, 1], [63, 4, 4], [60, 8, 2], [63, 10, 2], [62, 12, 3], [65, 15, 1],
      [67, 16, 3], [65, 19, 1], [63, 20, 2], [62, 22, 2], [60, 24, 3], [63, 27, 1], [62, 28, 4]]
  },
  B: {
    chords: ['Cm', 'Ab', 'Eb', 'Bb', 'Fm', 'Ab', 'Bb', 'G'],
    mel: [[67, 0, 1.5], [63, 1.5, 0.5], [65, 2, 1], [67, 3, 1], [68, 4, 2], [72, 6, 1], [70, 7, 1],
      [67, 8, 1.5], [70, 9.5, 0.5], [75, 10, 2], [74, 12, 3],
      [72, 16, 1.5], [68, 17.5, 0.5], [70, 18, 1], [72, 19, 1], [75, 20, 2], [74, 22, 1], [72, 23, 1],
      [74, 24, 1.5], [77, 25.5, 0.5], [74, 26, 2], [74, 28, 2], [71, 30, 1], [67, 31, 1]]
  }
};
// 各场合的段落编排：sec 段落；mel 是否有主旋律；lv 配器厚度 0 轻 / 1 中 / 2 满
const FORMS = {
  title: [{ sec: 'A', mel: true, lv: 0 }],
  play: [{ sec: 'A', mel: true, lv: 1 }, { sec: 'B', mel: true, lv: 2 }, { sec: 'A', mel: false, lv: 0 }, { sec: 'A', mel: true, lv: 1 }, { sec: 'B', mel: true, lv: 2 }, { sec: 'A', mel: false, lv: 0 }],
  result: [{ sec: 'B', mel: true, lv: 2 }, { sec: 'A', mel: true, lv: 1 }]
};

export function createAudio(opts) {
  opts = opts || {};
  const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
  let ctx = opts.ctx || null;
  const offline = !!opts.ctx;
  let master = null, musicBus = null, sfxBus = null, ambBus = null, verb = null, noiseBuf = null;
  let enabled = true;
  try { if (!offline && window.localStorage.getItem('avengers-sound') === '0') enabled = false; } catch (e) { /* 存储不可用就默认开 */ }

  // ---------- 基础设施 ----------
  function build() {
    master = ctx.createGain(); master.gain.value = enabled ? 1 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22;
    master.connect(comp); comp.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 0.55; ambBus.connect(master);
    // 白噪声
    const n = Math.floor(ctx.sampleRate * 2);
    noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[i] = seed / 0x3fffffff - 1; }
    // 混响：衰减噪声当脉冲响应（约 2.6 秒的大厅）
    const len = Math.floor(ctx.sampleRate * 2.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const o = ir.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        const w = seed / 0x3fffffff - 1, t = i / len;
        lp += (w - lp) * (0.55 - 0.4 * t);                     // 越往后越闷
        o[i] = lp * Math.pow(1 - t, 2.4) * (i < 400 ? i / 400 : 1);
      }
    }
    verb = ctx.createConvolver(); verb.buffer = ir;
    const vg = ctx.createGain(); vg.gain.value = 0.9;
    verb.connect(vg); vg.connect(master);
  }
  function ready() {
    if (ctx && master) return true;
    if (!ctx) { if (!AC) return false; try { ctx = new AC(); } catch (e) { return false; } }
    build();
    return true;
  }
  // 每个声音的出口：dry 进总线，wet 进混响
  function out(bus, dry, wet) {
    const g = ctx.createGain(); g.gain.value = dry;
    g.connect(bus);
    if (wet) { const s = ctx.createGain(); s.gain.value = wet * bus.gain.value; g.connect(s); s.connect(verb); }
    return g;
  }
  function outM(dry, wet) {     // 音乐的混响量不跟着音乐音量走（由 musicBus 统一管）
    const g = ctx.createGain(); g.gain.value = dry;
    g.connect(musicBus);
    if (wet) { const s = ctx.createGain(); s.gain.value = wet; g.connect(s); s.connect(musicVerb); }
    return g;
  }
  let musicVerb = null;
  function ensureMusicVerb() {
    if (musicVerb) return;
    musicVerb = ctx.createGain(); musicVerb.gain.value = 0;
    musicVerb.connect(verb);
  }
  function env(param, t, a, peak, d, sus, dur, r) {
    // 起音 a 秒到 peak，d 秒落到 sus，持续到 t+dur，再 r 秒收掉
    param.setValueAtTime(0.0001, t);
    param.linearRampToValueAtTime(peak, t + a);
    param.linearRampToValueAtTime(sus, t + a + d);
    param.setValueAtTime(sus, Math.max(t + a + d, t + dur));
    param.linearRampToValueAtTime(0.0001, Math.max(t + a + d, t + dur) + r);
  }
  function osc(type, f, t, stop, det) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (det) o.detune.setValueAtTime(det, t);
    o.start(t); o.stop(stop);
    return o;
  }
  function noise(t, stop, rate) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    if (rate) s.playbackRate.value = rate;
    s.start(t, (t * 0.37) % 1.5); s.stop(stop);
    return s;
  }
  function filt(type, f, q) {
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q === undefined ? 0.7 : q;
    return b;
  }

  // ---------- 乐器 ----------
  // 弦乐：两支失谐锯齿波过低通。short=true 是跳弓（固定音型），否则是长音铺底
  function strings(dest, t, f, dur, vel, short) {
    const end = t + dur + (short ? 0.25 : 0.7);
    const lp = filt('lowpass', short ? 800 + vel * 2800 : 700 + vel * 2600, 0.6);
    const g = ctx.createGain();
    if (short) env(g.gain, t, 0.012, vel * 0.5, 0.16, vel * 0.05, dur, 0.18);
    else env(g.gain, t, 0.35, vel * 0.3, 0.3, vel * 0.26, dur, 0.6);
    for (const det of [-7, 6]) osc('sawtooth', f, t, end, det).connect(lp);
    lp.connect(g); g.connect(dest);
  }
  // 铜管：锯齿波 + 少量方波，低通的截止频率跟着起音「吹开」，长音带一点颤音
  function brass(dest, t, f, dur, vel) {
    const end = t + dur + 0.4;
    const lp = filt('lowpass', 300, 1.1);
    const top = 900 + vel * 3000;
    lp.frequency.setValueAtTime(260, t);
    lp.frequency.linearRampToValueAtTime(top, t + 0.07);
    lp.frequency.linearRampToValueAtTime(top * 0.62, t + 0.30);
    lp.frequency.setValueAtTime(top * 0.62, t + dur);
    lp.frequency.linearRampToValueAtTime(260, t + dur + 0.25);
    const g = ctx.createGain();
    env(g.gain, t, 0.045, vel * 0.42, 0.14, vel * 0.32, dur, 0.22);
    const o1 = osc('sawtooth', f, t, end, -4), o2 = osc('sawtooth', f, t, end, 5), o3 = osc('square', f, t, end, 0);
    const sq = ctx.createGain(); sq.gain.value = 0.22;
    o1.connect(lp); o2.connect(lp); o3.connect(sq); sq.connect(lp);
    if (dur > 0.5) {
      const l = osc('sine', 5.2, t, end), lg = ctx.createGain();
      lg.gain.setValueAtTime(0, t); lg.gain.setValueAtTime(0, t + 0.28); lg.gain.linearRampToValueAtTime(7, t + 0.6);
      l.connect(lg); lg.connect(o1.detune); lg.connect(o2.detune); lg.connect(o3.detune);
    }
    lp.connect(g); g.connect(dest);
  }
  // 定音鼓 / 大鼓：下滑的正弦 + 一小段闷噪声
  function drum(dest, t, f, vel, len) {
    const L = len || 0.9;
    const o = osc('sine', f * 1.7, t, t + L + 0.1);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + L);
    o.connect(g); g.connect(dest);
    const n = noise(t, t + 0.12), nl = filt('lowpass', 420, 0.5), ng = ctx.createGain();
    ng.gain.setValueAtTime(vel * 0.5, t); ng.gain.exponentialRampToValueAtTime(0.0008, t + 0.1);
    n.connect(nl); nl.connect(ng); ng.connect(dest);
  }
  function snare(dest, t, vel) {
    const n = noise(t, t + 0.16), hp = filt('highpass', 1400, 0.6), bp = filt('peaking', 2600, 1), g = ctx.createGain();
    bp.gain.value = 6;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.11);
    n.connect(hp); hp.connect(bp); bp.connect(g); g.connect(dest);
  }
  // 镲：rise>0 是渐强的滚奏，之后一声亮的再慢慢散
  function cymbal(dest, t, rise, vel, tail) {
    const T = tail || 1.6;
    const n = noise(t, t + rise + T + 0.1, 1.3), hp = filt('highpass', 5200, 0.5), g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    if (rise > 0) g.gain.exponentialRampToValueAtTime(vel * 0.6, t + rise);
    g.gain.linearRampToValueAtTime(vel, t + rise + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0006, t + rise + T);
    n.connect(hp); hp.connect(g); g.connect(dest);
  }
  // 钟 / 提示音：基音 + 一个不谐和的泛音
  function bell(dest, t, f, vel, dec, ratio) {
    const D = dec || 0.9;
    for (const p of [[1, 1], [ratio || 2.76, 0.32], [5.4, 0.08]]) {
      const o = osc('sine', f * p[0], t, t + D + 0.05), g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel * p[1], t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0006, t + D / (p[0] > 1 ? 1.8 : 1));
      o.connect(g); g.connect(dest);
    }
  }
  // 扫频：从 f0 滑到 f1 的一个音（界面提示、扫描）
  function sweep(dest, t, type, f0, f1, dur, vel, lpf) {
    const o = osc(type, f0, t, t + dur + 0.05), g = ctx.createGain();
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + Math.min(0.02, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
    if (lpf) { const l = filt('lowpass', lpf, 0.7); o.connect(l); l.connect(g); } else o.connect(g);
    g.connect(dest);
  }
  // 一阵噪声：type/f0→f1 是滤波器扫过的范围（风声、门、喷雾、纸）
  function whoosh(dest, t, type, f0, f1, dur, vel, q, a) {
    const n = noise(t, t + dur + 0.05), f = filt(type, f0, q === undefined ? 1.2 : q), g = ctx.createGain();
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const at = a === undefined ? dur * 0.35 : a;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + at); g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
    n.connect(f); f.connect(g); g.connect(dest);
  }

  // ---------- 音乐 ----------
  const beat = 60 / SONG.bpm, bar = beat * 4;
  let mode = 'off', form = null, secIdx = 0, barIdx = 0, nextBar = 0, timer = 0, pendingMode = null;

  function scheduleBar(t, plan, b, isLastOfSection, nextPlan) {
    const S = SONG[plan.sec], ch = CH[S.chords[b]], root = ch[0], iv = ch[1], lv = plan.lv;
    const sDry = outM(1, 0.35), bDry = outM(1, 0.5), pDry = outM(1, 0.55);
    // 低音固定音型（八分音符）：根 根 五 根 高八度根 五 根 五
    const pat = [0, 0, iv[2], 0, 12, iv[2], 0, iv[2]];
    // 主体放在大提琴音区（高一个八度），手机扬声器也听得到；低八度只在一、三拍垫一下
    for (let i = 0; i < 8; i++) {
      const acc = i === 0 ? 1 : (i === 4 ? 0.8 : 0.55);
      strings(sDry, t + i * beat / 2, hz(root + 12 + pat[i]), beat * 0.32, (0.3 + lv * 0.11) * acc, true);
      if (i === 0 || i === 4) strings(sDry, t + i * beat / 2, hz(root + pat[i]), beat * 0.34, (0.26 + lv * 0.08) * acc, true);
    }
    // 中声部跳弓（lv≥1）：和弦内音交替，后半拍更轻
    if (lv >= 1) {
      for (let i = 0; i < 8; i++) {
        const n = root + 24 + (i % 2 ? iv[2] : iv[1]);
        strings(sDry, t + i * beat / 2, hz(n), beat * 0.26, (0.13 + lv * 0.05) * (i % 2 ? 0.7 : 1), true);
      }
    }
    // 长音铺底：三和弦 + 高八度根音
    for (const n of [root + 24, root + 24 + iv[1], root + 24 + iv[2], root + 36]) strings(sDry, t, hz(n), bar * 0.96, 0.12 + lv * 0.035, false);
    // 低铜管：每小节一个根音长音（lv≥1）
    if (lv >= 1) brass(bDry, t, hz(root + 12), bar * 0.9, 0.16 + lv * 0.05);
    // 主旋律：A 段圆号音区，B 段小号 + 低八度圆号
    if (plan.mel) {
      for (const m of S.mel) {
        if (m[1] < b * 4 || m[1] >= b * 4 + 4) continue;
        const mt = t + (m[1] - b * 4) * beat, md = m[2] * beat * 0.94;
        if (plan.sec === 'B') { brass(bDry, mt, hz(m[0]), md, 0.5); brass(bDry, mt, hz(m[0] - 12), md, 0.34); }
        else brass(bDry, mt, hz(m[0] - (lv === 0 ? 12 : 0)), md, 0.26 + lv * 0.08);
      }
    }
    // 打击
    if (lv === 0) { if (b % 2 === 0) drum(pDry, t, hz(root), 0.34, 1.1); }
    else {
      drum(pDry, t, hz(root), 0.42 + lv * 0.1, 1.1);
      drum(pDry, t + beat * 2.5, hz(root + iv[2] - 12), 0.26 + lv * 0.08, 0.7);
      if (lv >= 2) {
        drum(pDry, t + beat * 2, hz(root), 0.4, 0.8);
        const sp = [1, 0, 0.5, 0.5, 0.9, 0, 0.5, 0.5, 1, 0, 0.5, 0.5, 0.9, 0.5, 0.7, 0.6];
        for (let i = 0; i < 16; i++) if (sp[i]) snare(pDry, t + i * beat / 4, 0.11 * sp[i]);
      }
    }
    // 段落交接：下一段更满就在这一小节滚一声镲，新段落第一拍再亮一下
    if (isLastOfSection && nextPlan && nextPlan.lv > lv) {
      cymbal(pDry, t + bar * 0.25, bar * 0.75, 0.16, 2.2);
      for (let i = 0; i < 4; i++) drum(pDry, t + bar - (4 - i) * beat / 4, hz(root), 0.22 + i * 0.09, 0.5);
    }
    if (b === 0 && lv >= 2) cymbal(pDry, t, 0, 0.12, 1.8);
  }

  function tick() {
    if (!ctx || mode === 'off' || !form) return;
    if (nextBar < ctx.currentTime - 0.3) nextBar = ctx.currentTime + 0.05;   // 页面被挂起过：别把落下的小节一口气全补上
    while (nextBar < ctx.currentTime + 0.45) {
      if (pendingMode) { form = FORMS[pendingMode]; secIdx = 0; barIdx = 0; pendingMode = null; }
      const plan = form[secIdx % form.length], np = form[(secIdx + 1) % form.length];
      scheduleBar(Math.max(nextBar, ctx.currentTime + 0.02), plan, barIdx, barIdx === 7, np);
      nextBar += bar; barIdx++;
      if (barIdx >= 8) { barIdx = 0; secIdx++; }
    }
  }
  const MUSIC_GAIN = { title: 0.42, play: 0.3, result: 0.46 };
  function music(m) {
    if (!FORMS[m]) m = 'off';
    if (m === mode) return;
    const prev = mode; mode = m;
    if (!ctx || !master) return;      // 还没解锁：记下来，unlock 时再起
    ensureMusicVerb();
    const now = ctx.currentTime;
    if (m === 'off') {
      musicBus.gain.cancelScheduledValues(now); musicBus.gain.setTargetAtTime(0, now, 0.25);
      musicVerb.gain.setTargetAtTime(0, now, 0.25);
      clearInterval(timer); timer = 0; form = null;
      return;
    }
    musicBus.gain.cancelScheduledValues(now); musicBus.gain.setTargetAtTime(MUSIC_GAIN[m], now, 0.5);
    musicVerb.gain.setTargetAtTime(MUSIC_GAIN[m], now, 0.5);
    if (prev === 'off' || !form) { form = FORMS[m]; secIdx = 0; barIdx = 0; nextBar = now + 0.08; pendingMode = null; }
    else pendingMode = m;             // 已经在放：下一小节的头上换编排，不打断当前小节
    if (!timer) timer = setInterval(tick, 110);
    tick();
  }
  // 离线渲染：把某个场合的编排连续排 bars 小节
  function renderSong(m, bars) {
    if (!ready()) return 0;
    ensureMusicVerb();
    musicBus.gain.value = MUSIC_GAIN[m] * 1.9; musicVerb.gain.value = MUSIC_GAIN[m] * 1.9;
    const f = FORMS[m];
    for (let i = 0; i < bars; i++) {
      const s = Math.floor(i / 8), b = i % 8;
      scheduleBar(0.1 + i * bar, f[s % f.length], b, b === 7, f[(s + 1) % f.length]);
    }
    return 0.1 + bars * bar + 2.5;
  }

  // ---------- 环境声 ----------
  const AMB = {
    // 噪声床：滤波类型、频率、Q、音量；hum：低频嗡声 [频率, 音量]；lfo：音量起伏 [周期秒, 深度]
    title: { f: ['bandpass', 420, 0.6], g: 0.16, lfo: [7, 0.55] },
    lobby: { f: ['lowpass', 520, 0.5], g: 0.075, hum: [[96, 0.012]] },
    workshop: { f: ['bandpass', 900, 0.8], g: 0.03, hum: [[55, 0.05], [110, 0.022], [165, 0.008]], lfo: [3.1, 0.15] },
    lounge: { f: ['lowpass', 300, 0.5], g: 0.06, lfo: [9, 0.4] }
  };
  let ambCur = null, ambId = 'off';
  function ambience(id) {
    if (id === ambId) return;
    ambId = id;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    if (ambCur) { const old = ambCur; old.g.gain.setTargetAtTime(0, now, 0.3); setTimeout(function () { old.stop(); }, 1600); ambCur = null; }
    const a = AMB[id];
    if (!a) return;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(1, now, 0.6); g.connect(ambBus);
    const nodes = [];
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; n.start(now);
    const f = filt(a.f[0], a.f[1], a.f[2]), ng = ctx.createGain(); ng.gain.value = a.g;
    n.connect(f); f.connect(ng); ng.connect(g); nodes.push(n);
    if (a.lfo) {
      const l = ctx.createOscillator(); l.frequency.value = 1 / a.lfo[0]; const lg = ctx.createGain(); lg.gain.value = a.g * a.lfo[1];
      l.connect(lg); lg.connect(ng.gain); l.start(now); nodes.push(l);
    }
    for (const h of (a.hum || [])) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = h[0]; const og = ctx.createGain(); og.gain.value = h[1];
      o.connect(og); og.connect(g); o.start(now); nodes.push(o);
    }
    ambCur = { g: g, stop: function () { for (const x of nodes) { try { x.stop(); } catch (e) { /* 已停 */ } } g.disconnect(); } };
  }

  // ---------- 音效 ----------
  // 每个音效是一个函数 (t, d, w)：t 起始时间，d 干声出口，w 带混响的出口
  const N = (m) => hz(m);
  const FX = {
    // 界面
    tap: function (t, d) { sweep(d, t, 'sine', 1500, 2100, 0.045, 0.1); },
    open: function (t, d, w) { sweep(d, t, 'sine', 620, 1240, 0.09, 0.13); sweep(w, t + 0.06, 'sine', 1240, 1860, 0.1, 0.09); whoosh(d, t, 'bandpass', 900, 3200, 0.16, 0.05, 1.5); },
    close: function (t, d) { sweep(d, t, 'sine', 1400, 700, 0.1, 0.1); },
    choose: function (t, d, w) { bell(w, t, N(79), 0.16, 0.5, 2); bell(w, t + 0.07, N(84), 0.16, 0.7, 2); },
    gain: function (t, d, w) { for (let i = 0; i < 3; i++) sweep(d, t + 0.32 + i * 0.12, 'square', 1800 + i * 300, 2000 + i * 300, 0.035, 0.035, 5000); bell(w, t + 0.7, N(91), 0.07, 0.6, 2); },
    deny: function (t, d) { sweep(d, t, 'square', 220, 196, 0.11, 0.08, 1400); sweep(d, t + 0.14, 'square', 196, 165, 0.16, 0.08, 1400); },
    // 管家开口前的一声提示
    say: function (t, d, w) { sweep(w, t, 'sine', 880, 1320, 0.06, 0.075); sweep(w, t + 0.07, 'sine', 1320, 1760, 0.07, 0.06); },
    // 导航
    nav: function (t, d, w) { bell(w, t, N(74), 0.1, 0.5, 2); sweep(d, t + 0.05, 'sine', 700, 1500, 0.22, 0.05); },
    arrive: function (t, d, w) { bell(w, t, N(79), 0.1, 0.5, 2); bell(w, t + 0.1, N(86), 0.1, 0.8, 2); },
    step: function (t, d, w, a) {
      const wood = a === 'lounge', f = (wood ? 190 : 260) * (0.9 + Math.random() * 0.25);
      whoosh(d, t, 'bandpass', f * 2.2, f, 0.07, wood ? 0.1 : 0.07, 1.4, 0.004);
      drum(d, t, wood ? 82 : 110, wood ? 0.07 : 0.045, 0.09);
    },
    // 进场：推近大厦的一声呼啸 + 落地的闷响
    engage: function (t, d, w) { whoosh(w, t, 'bandpass', 180, 2400, 1.9, 0.34, 0.9, 1.5); sweep(d, t, 'sawtooth', 55, 220, 1.8, 0.1, 500); drum(w, t + 1.95, 46, 0.8, 1.6); cymbal(w, t + 1.95, 0, 0.1, 1.4); },
    // 打卡：读卡器两声短嘀 + 通过
    card: function (t, d, w) { sweep(d, t, 'square', 1760, 1760, 0.05, 0.06, 4200); sweep(d, t + 0.09, 'square', 1760, 1760, 0.05, 0.06, 4200); bell(w, t + 0.26, N(84), 0.14, 0.7, 2); bell(w, t + 0.34, N(91), 0.12, 0.9, 2); },
    // 主任务完成：四个音的小号角（原创，C 小调上行到主音）
    task: function (t, d, w) { const s = [60, 67, 70, 72]; for (let i = 0; i < 4; i++) brass(w, t + i * 0.13, N(s[i]), i === 3 ? 0.7 : 0.11, 0.42); drum(w, t + 0.39, 65, 0.4, 1.0); cymbal(w, t + 0.39, 0, 0.07, 1.4); },
    // 彩蛋
    egg: function (t, d, w) { const s = [79, 84, 86, 91]; for (let i = 0; i < 4; i++) bell(w, t + i * 0.075, N(s[i]), 0.13, 1.1, 2); },
    // 电梯：门合上 → 运行 → 到站一声「叮」
    elevator: function (t, d, w) { whoosh(d, t, 'lowpass', 2400, 500, 0.4, 0.16, 0.8, 0.05); drum(d, t + 0.38, 70, 0.3, 0.25); sweep(d, t + 0.4, 'sine', 70, 130, 0.55, 0.12); whoosh(d, t + 0.4, 'bandpass', 300, 900, 0.6, 0.06, 1); bell(w, t + 0.98, N(87), 0.22, 1.6, 2); bell(w, t + 0.98, N(94), 0.1, 1.2, 2); },
    // 结算：工牌出卡
    badge: function (t, d, w) { whoosh(w, t, 'highpass', 2000, 9000, 0.7, 0.08, 0.7); const s = [72, 75, 79, 84]; for (let i = 0; i < 4; i++) bell(w, t + 0.25 + i * 0.09, N(s[i]), 0.12, 1.4, 2); },
    // 工坊
    scan: function (t, d, w) { sweep(w, t, 'sine', 300, 2400, 1.5, 0.07); for (let i = 0; i < 10; i++) sweep(d, t + 0.15 + i * 0.14, 'square', 2600, 2600, 0.02, 0.03, 6000); bell(w, t + 1.6, N(86), 0.1, 0.8, 2); },
    servo: function (t, d) { for (let i = 0; i < 3; i++) { const o = t + i * 0.42; sweep(d, o, 'sawtooth', 140 + i * 30, 320 + i * 40, 0.3, 0.07, 1500); whoosh(d, o, 'bandpass', 1200, 2600, 0.3, 0.03, 4); } },
    spray: function (t, d) { whoosh(d, t + 0.9, 'highpass', 2500, 5200, 0.9, 0.2, 0.6, 0.03); },
    engine: function (t, d, w) { sweep(d, t, 'sawtooth', 48, 130, 0.5, 0.16, 700); sweep(d, t + 0.5, 'sawtooth', 130, 60, 0.9, 0.14, 600); whoosh(d, t, 'lowpass', 300, 900, 1.3, 0.07, 0.6); },
    pulse: function (t, d, w) { for (let i = 0; i < 3; i++) { sweep(w, t + i * 0.4, 'sine', 90, 60, 0.35, 0.2); sweep(w, t + i * 0.4, 'sine', 720, 540, 0.3, 0.04); } },
    orbs: function (t, d, w) { bell(w, t, N(68), 0.12, 1.4, 2); bell(w, t + 0.35, N(75), 0.12, 1.6, 2.01); sweep(w, t + 0.35, 'sine', N(75), N(75) * 1.012, 1.0, 0.03); },
    ping: function (t, d, w) { for (let i = 0; i < 4; i++) bell(w, t + i * 0.11, 2100 + i * 380, 0.07, 0.4, 3.1); },
    // 休息区
    thud: function (t, d, w) { drum(w, t, 52, 0.7, 0.5); whoosh(d, t, 'lowpass', 500, 120, 0.2, 0.12, 0.6, 0.005); },
    punch: function (t, d, w) { for (const o of [0, 0.22, 0.36]) { drum(d, t + o, 70, 0.5, 0.18); whoosh(d, t + o, 'bandpass', 1400, 500, 0.08, 0.14, 1, 0.003); } whoosh(d, t + 0.6, 'highpass', 3000, 6000, 0.9, 0.035, 0.6, 0.2); },
    wobble: function (t, d, w) { for (let i = 0; i < 5; i++) bell(w, t + i * 0.07, 310 + (i % 2) * 40, 0.1 - i * 0.015, 0.25, 3.3); drum(w, t + 0.38, 60, 0.4, 0.4); },
    thunder: function (t, d, w) {
      whoosh(w, t, 'highpass', 1800, 6000, 0.12, 0.5, 0.6, 0.004);                       // 劈下来的一声
      for (let i = 0; i < 6; i++) whoosh(w, t + 0.05 + i * 0.045 + Math.random() * 0.02, 'bandpass', 2600, 900, 0.06, 0.2, 2, 0.003);
      whoosh(w, t + 0.1, 'lowpass', 900, 90, 2.4, 0.6, 0.5, 0.06);                         // 滚雷
      drum(w, t + 0.08, 38, 0.9, 2.0);
    },
    vinyl: function (t, d, w) {                                                               // 唱片底噪 + 一小段原创的三拍子旋律
      whoosh(d, t, 'highpass', 4000, 4200, 2.6, 0.02, 0.5, 0.2);
      for (let i = 0; i < 9; i++) sweep(d, t + 0.1 + i * 0.29 + Math.random() * 0.1, 'square', 3000, 2000, 0.004, 0.03);
      const s = [[70, 0, 1], [75, 1, 1], [79, 2, 1], [77, 3, 2], [75, 5, 1], [72, 6, 3]];
      for (const m of s) { const o = t + 0.25 + m[1] * 0.26, lp = filt('bandpass', 1500, 1.4), g = ctx.createGain(); g.gain.value = 1; lp.connect(g); g.connect(w); sweep(lp, o, 'triangle', N(m[0]), N(m[0]), m[2] * 0.26, 0.2); }
    },
    darts: function (t, d, w) { for (const o of [0, 0.19, 0.36]) { whoosh(d, t + o, 'highpass', 4000, 7000, 0.05, 0.05, 0.6, 0.03); drum(d, t + o + 0.05, 150, 0.3, 0.08); bell(d, t + o + 0.05, 900, 0.03, 0.12, 2.4); } },
    crack: function (t, d, w) { for (let i = 0; i < 5; i++) whoosh(d, t + i * 0.09 + Math.random() * 0.04, 'bandpass', 1800 - i * 200, 500, 0.07, 0.14, 2.4, 0.003); drum(w, t + 0.5, 44, 0.5, 0.9); },
    paper: function (t, d) { for (let i = 0; i < 4; i++) whoosh(d, t + i * 0.11, 'highpass', 2800 + i * 300, 5200, 0.09, 0.07, 0.6, 0.02); },
    bowl: function (t, d, w) { bell(w, t, 392, 0.2, 3.4, 2.71); sweep(w, t, 'sine', 392, 393.5, 3.0, 0.05); },
    clink: function (t, d, w) { bell(w, t, 2350, 0.1, 0.9, 2.3); bell(w, t + 0.06, 3120, 0.07, 0.7, 2.6); },
    soft: function (t, d, w) { whoosh(d, t, 'lowpass', 900, 300, 0.25, 0.06, 0.6, 0.05); bell(w, t + 0.1, N(79), 0.05, 1.2, 2); bell(w, t + 0.32, N(82), 0.05, 1.4, 2); },
    wind: function (t, d, w) { whoosh(w, t, 'bandpass', 300, 900, 1.4, 0.22, 0.8, 0.7); whoosh(w, t + 0.9, 'bandpass', 900, 250, 1.6, 0.2, 0.8, 0.3); sweep(d, t + 0.3, 'sawtooth', 70, 95, 2.0, 0.04, 400); },
    shimmer: function (t, d, w) { for (let i = 0; i < 6; i++) bell(w, t + i * 0.06, N(84 + [0, 7, 12, 3, 15, 19][i]), 0.05, 1.0, 2); sweep(w, t, 'sine', 180, 240, 1.2, 0.05); },
    ring: function (t, d, w) { bell(w, t, 784, 0.2, 2.6, 2.4); bell(w, t, 1175, 0.07, 2.0, 2.1); },
    beeper: function (t, d) { for (let i = 0; i < 3; i++) sweep(d, t + i * 0.16, 'square', 2093, 2093, 0.09, 0.05, 5000); },
    pop: function (t, d) { sweep(d, t, 'sine', 300, 900, 0.05, 0.14); whoosh(d, t + 0.05, 'lowpass', 600, 300, 0.25, 0.04, 0.5, 0.05); },
    latch: function (t, d, w) { for (const o of [0, 0.12]) { whoosh(d, t + o, 'bandpass', 3200, 1800, 0.03, 0.2, 3, 0.002); bell(d, t + o, 1500, 0.04, 0.1, 2.9); } },
    holo: function (t, d, w) { sweep(w, t, 'sine', 400, 1600, 0.5, 0.06); sweep(w, t + 0.1, 'sine', 600, 2400, 0.5, 0.04); whoosh(w, t, 'highpass', 5000, 9000, 0.6, 0.03, 0.5); }
  };
  function sfx(name, arg, delay) {
    const f = FX[name];
    if (!f || !ctx || !master || !enabled) return;
    // 上下文被挂起时（切过后台）不排音效，免得回来时一口气全响；刚解锁的那一下例外（状态还没来得及变成 running）
    if (!offline && ctx.state !== 'running' && Date.now() - unlockAt > 900) return;
    const t = ctx.currentTime + 0.01 + (delay || 0);
    try { f(t, out(sfxBus, 1, 0), out(sfxBus, 1, 0.5), arg); } catch (e) { /* 个别浏览器不支持某个节点参数：这一声不响而已 */ }
  }
  // 离线渲染用：在指定时间点放一个音效
  function sfxAt(name, t, arg) { if (ready() && FX[name]) FX[name](t, out(sfxBus, 1, 0), out(sfxBus, 1, 0.5), arg); }

  // 举锤蓄力：一直响的低鸣，音高和音量跟着进度走
  let hold = null, unlockAt = 0;
  function holdSet(p) {
    if (!ctx || !master || !enabled) return;
    if (!hold) {
      const t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 50;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 100;
      const lp = filt('lowpass', 300, 2), g = ctx.createGain(); g.gain.value = 0;
      const tr = ctx.createOscillator(); tr.frequency.value = 9; const tg = ctx.createGain(); tg.gain.value = 0;
      tr.connect(tg); tg.connect(g.gain);
      o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(sfxBus);
      o.start(t); o2.start(t); tr.start(t);
      hold = { o: o, o2: o2, lp: lp, g: g, tr: tr, tg: tg };
    }
    const now = ctx.currentTime, k = Math.max(0, Math.min(1, p));
    hold.o.frequency.setTargetAtTime(50 + k * 95, now, 0.05);
    hold.o2.frequency.setTargetAtTime(100 + k * 190, now, 0.05);
    hold.lp.frequency.setTargetAtTime(260 + k * 1500, now, 0.05);
    hold.g.gain.setTargetAtTime(0.02 + k * 0.16, now, 0.05);
    hold.tg.gain.setTargetAtTime(k * 0.05, now, 0.05);
  }
  function holdEnd() {
    if (!hold) return;
    const h = hold, now = ctx.currentTime; hold = null;
    h.g.gain.cancelScheduledValues(now); h.g.gain.setTargetAtTime(0, now, 0.05);
    setTimeout(function () { try { h.o.stop(); h.o2.stop(); h.tr.stop(); } catch (e) { /* 已停 */ } }, 400);
  }

  // ---------- 开关 ----------
  // 浏览器规定：声音只能在用户手势之后开始。第一次点按时调用。
  // 外面要的音乐 / 环境声先记在 want 里：静音时不排任何音符（省电），打开时从这里恢复
  const want = { music: 'off', amb: 'off' };
  function unlock() {
    if (!enabled) return false;       // 静音状态下连 AudioContext 都不建
    if (!ready()) return false;
    if (ctx.state !== 'running') unlockAt = Date.now();
    if (ctx.state === 'suspended' && ctx.resume) { try { ctx.resume(); } catch (e) { /* 忽略 */ } }
    if (want.music !== 'off' && !timer) { mode = 'off'; music(want.music); }
    if (want.amb !== 'off' && !ambCur) { ambId = 'off'; ambience(want.amb); }
    return true;
  }
  function setEnabled(v) {
    enabled = !!v;
    try { window.localStorage.setItem('avengers-sound', enabled ? '1' : '0'); } catch (e) { /* 忽略 */ }
    if (enabled) { unlock(); if (ctx && master) master.gain.setTargetAtTime(1, ctx.currentTime, 0.08); }
    else {
      holdEnd(); music('off'); ambience('off');
      if (ctx && master) master.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    }
  }
  // 切到后台就停，回来再继续
  if (!offline && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', function () {
      if (!ctx) return;
      if (document.hidden) { if (ctx.suspend) ctx.suspend(); } else if (ctx.resume) ctx.resume();
    });
  }

  return {
    unlock: unlock,
    music: function (m) { want.music = FORMS[m] ? m : 'off'; if (enabled) music(m); },
    ambience: function (id) { want.amb = AMB[id] ? id : 'off'; if (enabled) ambience(id); },
    state: function () { return { enabled: enabled, ctx: ctx ? ctx.state : 'none', music: mode, want: want.music, amb: ambId, bar: barIdx, sec: secIdx }; },
    sfx: sfx, holdSet: holdSet, holdEnd: holdEnd,
    setEnabled: setEnabled, isEnabled: function () { return enabled; }, supported: !!(AC || opts.ctx),
    renderSong: renderSong, sfxAt: sfxAt, names: Object.keys(FX), barSeconds: bar, now: function () { return ctx ? ctx.currentTime : 0; }
  };
}
