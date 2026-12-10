// 结果卡：用 Canvas 2D 画一张 3:4 的实体工牌（适合小红书首图比例）。
// 设计语言：挂绳孔 + 全息防伪条 + 头像 + 权限等级 + 英雄归属 + 六维雷达 + 行为记录 + 成就 + 条码。
// 抬头使用官方 A 字标矢量（shared/logo.js）；英雄徽记是几何图形，不使用各英雄的官方徽记。
// 证件照：十张原创的插画员工头像（src/avatars.jpg，5×2 图集，每格 340×408），按今日归属的类型取一张。
// 头像画的是「这一类同事」，不是电影里的角色本人。
import { IP } from './config.js';
import { drawLogo } from '../shared/logo.js';
import { hhmm, dateKey, hashString } from './game.js';

const FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const MONO = '"SF Mono", ui-monospace, Menlo, "Helvetica Neue", Arial, sans-serif';
const W = 1080, H = 1440, M = 64;
// 图集里的顺序（和 config.js 的 HEROES 一致）
const AVATAR_ORDER = ['iron', 'cap', 'thor', 'hulk', 'widow', 'hawkeye', 'spidey', 'strange', 'panther', 'wanda'];
const AV_W = 340, AV_H = 408, AV_COLS = 5;

// 头像图集：build 时转成 data URI 放在 window.__AVATARS（avatars.js）。用 data URI 是为了画进工牌后画布不被污染，还能导出保存。
let sheet = null, sheetOk = false;
export function loadAvatars(done) {
  const src = typeof window !== 'undefined' ? window.__AVATARS : null;
  if (!src || sheet) { if (done) done(sheetOk); return; }
  sheet = new Image();
  sheet.onload = function () { sheetOk = true; if (done) done(true); };
  sheet.onerror = function () { sheetOk = false; if (done) done(false); };
  sheet.src = src;
}

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
  g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r);
  g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r);
  g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r);
  g.closePath();
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
}
function wrap(g, text, x, y, maxW, lineH, maxLines) {
  let line = '', n = 0;
  for (let i = 0; i < text.length; i++) {
    const t = line + text[i];
    if (g.measureText(t).width > maxW && line) {
      if (maxLines && n === maxLines - 1) { g.fillText(line.slice(0, Math.max(1, line.length - 1)) + '…', x, y); return y + lineH; }
      g.fillText(line, x, y); y += lineH; n++; line = text[i];
    } else line = t;
  }
  if (line) { g.fillText(line, x, y); y += lineH; }
  return y;
}
// 逐字间距（Canvas 2D 的 letterSpacing 在老 WebView 上不可用）
function spaced(g, text, x, y, gap) {
  let cx = x;
  for (let i = 0; i < text.length; i++) { g.fillText(text[i], cx, y); cx += g.measureText(text[i]).width + gap; }
  return cx;
}
function spacedW(g, text, gap) {
  let w = 0;
  for (let i = 0; i < text.length; i++) w += g.measureText(text[i]).width + gap;
  return w - gap;
}

// ---------- 英雄徽记：全部是几何图形 ----------
function glyph(g, kind, cx, cy, s, color) {
  g.save();
  g.translate(cx, cy); g.scale(s / 100, s / 100);
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 5; g.lineJoin = 'round'; g.lineCap = 'round';
  const poly = (pts) => { g.beginPath(); for (let i = 0; i < pts.length; i++) { if (i) g.lineTo(pts[i][0], pts[i][1]); else g.moveTo(pts[i][0], pts[i][1]); } g.closePath(); };
  if (kind === 'hex') {
    const p = []; for (let i = 0; i < 6; i++) p.push([Math.cos(i * Math.PI / 3) * 40, Math.sin(i * Math.PI / 3) * 40]);
    poly(p); g.stroke();
    poly([[0, -18], [16, -9], [16, 9], [0, 18], [-16, 9], [-16, -9]]); g.fill();
  } else if (kind === 'shield') {
    for (const r of [40, 27, 14]) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.fill();
  } else if (kind === 'bolt') {
    poly([[8, -42], [-20, 4], [-2, 4], [-10, 42], [22, -8], [4, -8]]); g.fill();
  } else if (kind === 'fist') {
    rr(g, -34, -22, 68, 52, 12); g.stroke();
    for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-22 + i * 15, -22); g.lineTo(-22 + i * 15, -2); g.stroke(); }
    rr(g, -26, 30, 52, 14, 6); g.stroke();
  } else if (kind === 'hourglass') {
    poly([[-26, -40], [26, -40], [0, 0]]); g.stroke();
    poly([[-26, 40], [26, 40], [0, 0]]); g.stroke();
    g.beginPath(); g.moveTo(-26, -40); g.lineTo(26, -40); g.moveTo(-26, 40); g.lineTo(26, 40); g.stroke();
  } else if (kind === 'target') {
    for (const r of [40, 22]) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(-48, 0); g.lineTo(-30, 0); g.moveTo(30, 0); g.lineTo(48, 0);
    g.moveTo(0, -48); g.lineTo(0, -30); g.moveTo(0, 30); g.lineTo(0, 48); g.stroke();
    g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.fill();
  } else if (kind === 'web') {
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 42, Math.sin(a) * 42); g.stroke(); }
    for (const r of [16, 28, 40]) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); }
  } else if (kind === 'eye') {
    g.beginPath(); g.moveTo(-44, 0); g.quadraticCurveTo(0, -40, 44, 0); g.quadraticCurveTo(0, 40, -44, 0); g.closePath(); g.stroke();
    g.beginPath(); g.arc(0, 0, 13, 0, Math.PI * 2); g.fill();
  } else if (kind === 'claw') {
    for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(i * 22 - 8, -40); g.quadraticCurveTo(i * 22 + 10, 0, i * 22 - 6, 40); g.stroke(); }
  } else {
    g.beginPath(); g.arc(0, 0, 16, 0, Math.PI * 2); g.fill();
    for (const r of [27, 38]) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); }
  }
  g.restore();
}

function chip(g, x, y, text, color, filled) {
  g.font = '600 26px ' + FONT;
  const w = g.measureText(text).width + 36, h = 44;
  rr(g, x, y, w, h, 12);
  g.fillStyle = filled ? hexA(color, 0.92) : hexA(color, 0.14); g.fill();
  g.strokeStyle = hexA(color, filled ? 0 : 0.6); g.lineWidth = 2; if (!filled) g.stroke();
  g.fillStyle = filled ? '#06131c' : color;
  g.textBaseline = 'middle'; g.fillText(text, x + 18, y + h / 2 + 1); g.textBaseline = 'alphabetic';
  return w;
}

export function drawCard(canvas, r) {
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const hero = r.hero;
  const accent = hero ? hero.color : '#7fe3ff';
  const seed = hashString(r.id + r.name);

  // ---------- 卡面底 ----------
  const bg = g.createLinearGradient(0, 0, W * 0.4, H);
  bg.addColorStop(0, '#16202c'); bg.addColorStop(0.5, '#0c131c'); bg.addColorStop(1, '#06090e');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // 细网格
  g.strokeStyle = 'rgba(160,215,255,0.045)'; g.lineWidth = 1;
  for (let x = 0; x < W; x += 36) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke(); }
  for (let y = 0; y < H; y += 36) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }
  // 英雄色晕
  const gl = g.createRadialGradient(W * 0.82, 120, 0, W * 0.82, 120, 620);
  gl.addColorStop(0, hexA(accent, 0.3)); gl.addColorStop(1, hexA(accent, 0));
  g.fillStyle = gl; g.fillRect(0, 0, W, 700);

  // 挂绳孔
  rr(g, W / 2 - 92, 30, 184, 34, 17);
  g.fillStyle = '#03060a'; g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 2; g.stroke();

  // 全息防伪条
  const holo = g.createLinearGradient(0, 0, W, 0);
  holo.addColorStop(0, '#5ee7ff'); holo.addColorStop(0.25, '#b98cff'); holo.addColorStop(0.5, '#ffb454');
  holo.addColorStop(0.75, '#7ee08a'); holo.addColorStop(1, '#5ee7ff');
  g.globalAlpha = 0.5; g.fillStyle = holo; g.fillRect(0, 82, W, 5); g.globalAlpha = 1;

  // ---------- 抬头 ----------
  // 官方 A 字标（矢量形状，与大厦外立面、大堂标志同一份数据）
  drawLogo(g, M, 92, 118, accent);
  const HEAD_X = M + 126;
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = accent; g.font = '600 26px ' + MONO;
  spaced(g, IP.towerEn, HEAD_X, 136, 6);
  g.fillStyle = '#ffffff'; g.font = 'bold 50px ' + FONT;
  g.fillText(IP.tower + ' · ' + IP.badge, HEAD_X, 196);
  g.textAlign = 'right';
  g.fillStyle = 'rgba(234,246,255,0.62)'; g.font = '26px ' + MONO;
  g.fillText(dateKey(r.clockOut || new Date()), W - M, 136);
  g.fillStyle = accent; g.font = '600 24px ' + MONO;
  spaced(g, 'STAFF ACCESS', W - M - spacedW(g, 'STAFF ACCESS', 5), 196, 5);
  g.textAlign = 'left';

  // ---------- 头像 ----------
  const PX = M, PY = 224, PW = 340, PH = 408;
  g.save();
  rr(g, PX, PY, PW, PH, 22); g.clip();
  const av = hero ? AVATAR_ORDER.indexOf(hero.id) : -1;
  if (sheetOk && av >= 0) {
    g.drawImage(sheet, (av % AV_COLS) * AV_W, Math.floor(av / AV_COLS) * AV_H, AV_W, AV_H, PX, PY, PW, PH);
    // 底部压一点暗角，角标和描边更清楚
    const sh = g.createLinearGradient(0, PY + PH - 120, 0, PY + PH);
    sh.addColorStop(0, 'rgba(4,10,16,0)'); sh.addColorStop(1, 'rgba(4,10,16,0.5)');
    g.fillStyle = sh; g.fillRect(PX, PY + PH - 120, PW, 120);
  } else {
    const pg = g.createLinearGradient(PX, PY, PX + PW, PY + PH);
    pg.addColorStop(0, '#1d3550'); pg.addColorStop(1, '#0a141f');
    g.fillStyle = pg; g.fillRect(PX, PY, PW, PH);
    // 剪影：肩 + 头
    g.fillStyle = hexA(accent, 0.28);
    g.beginPath(); g.arc(PX + PW / 2, PY + 170, 74, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(PX + 40, PY + PH); g.quadraticCurveTo(PX + PW / 2, PY + 250, PX + PW - 40, PY + PH); g.closePath(); g.fill();
  }
  g.restore();
  g.strokeStyle = hexA(accent, 0.8); g.lineWidth = 3; rr(g, PX, PY, PW, PH, 22); g.stroke();
  // 头像角标
  g.fillStyle = hexA(accent, 0.92);
  g.beginPath(); g.moveTo(PX + PW - 96, PY + PH); g.lineTo(PX + PW, PY + PH - 96); g.lineTo(PX + PW, PY + PH); g.closePath(); g.fill();
  g.fillStyle = '#06131c'; g.font = 'bold 24px ' + MONO; g.textAlign = 'right';
  g.fillText('ID', PX + PW - 12, PY + PH - 12); g.textAlign = 'left';

  // ---------- 身份信息 ----------
  const X = PX + PW + 48, RW = W - M - X;
  // dy：标签到数值的基线距离，随字号加大，避免大字顶到标签上
  const field = (label, value, y, vfont, vcolor, dy) => {
    g.fillStyle = 'rgba(234,246,255,0.55)'; g.font = '24px ' + FONT;
    spaced(g, label, X, y, 4);
    g.fillStyle = vcolor || '#ffffff'; g.font = vfont;
    g.fillText(value, X, y + (dy || 48));
  };
  field('姓名', r.name, 250, 'bold 66px ' + FONT, null, 68);
  field('工号', r.id, 362, '600 42px ' + MONO, accent, 48);
  field('部门', r.dept, 458, '38px ' + FONT, null, 46);
  // 权限等级：8 格
  g.fillStyle = 'rgba(234,246,255,0.55)'; g.font = '24px ' + FONT;
  spaced(g, '权限', X, 556, 4);
  g.fillStyle = '#ffffff'; g.font = '600 34px ' + MONO;
  g.fillText('LEVEL ' + r.level, X + 100, 558);
  for (let i = 0; i < 8; i++) {
    const bw = (RW - 7 * 8) / 8;
    rr(g, X + i * (bw + 8), 576, bw, 16, 4);
    g.fillStyle = i < r.level ? accent : 'rgba(255,255,255,0.1)'; g.fill();
  }

  // ---------- 数据条 ----------
  const TY = 660, TH = 92, TW = (W - M * 2 - 3 * 20) / 4;
  const tiles = [
    ['出勤', hhmm(r.clockIn) + '–' + hhmm(r.clockOut)],
    ['今日绩效', r.grade + ' 级'],
    ['彩蛋', r.eggs + ' / ' + r.eggsTotal],
    ['成就', r.achCount + ' / ' + r.achTotal]
  ];
  tiles.forEach((t, i) => {
    const x = M + i * (TW + 20);
    rr(g, x, TY, TW, TH, 14);
    g.fillStyle = 'rgba(255,255,255,0.05)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.1)'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = 'rgba(234,246,255,0.55)'; g.font = '22px ' + FONT; g.fillText(t[0], x + 18, TY + 32);
    g.fillStyle = '#ffffff'; g.font = (i === 0 ? 'bold 26px ' + MONO : 'bold 34px ' + FONT); g.fillText(t[1], x + 18, TY + 70);
  });

  // ---------- 英雄归属 + 六维雷达 ----------
  const HY = 780, HH = 320;
  rr(g, M, HY, W - M * 2, HH, 20);
  const hb = g.createLinearGradient(M, HY, W - M, HY + HH);
  hb.addColorStop(0, hexA(accent, 0.2)); hb.addColorStop(1, hexA(accent, 0.04));
  g.fillStyle = hb; g.fill();
  g.strokeStyle = hexA(accent, 0.55); g.lineWidth = 2; g.stroke();

  g.fillStyle = 'rgba(234,246,255,0.6)'; g.font = '24px ' + FONT;
  spaced(g, '今日归属', M + 32, HY + 44, 4);
  // 徽记
  const GX = M + 32 + 90, GY = HY + 180;
  g.beginPath(); g.arc(GX, GY, 90, 0, Math.PI * 2);
  g.fillStyle = 'rgba(4,10,16,0.55)'; g.fill();
  g.strokeStyle = hexA(accent, 0.7); g.lineWidth = 3; g.stroke();
  glyph(g, hero ? hero.glyph : 'hex', GX, GY, 120, accent);

  const HX = M + 32 + 210;
  g.fillStyle = accent; g.font = 'bold 84px ' + FONT;
  g.fillText(hero ? hero.name : '适应期新人', HX, HY + 150);
  g.fillStyle = '#ffffff'; g.font = '600 36px ' + FONT;
  g.fillText(hero ? hero.title : '还没找到自己的超能力', HX, HY + 204);
  g.fillStyle = 'rgba(234,246,255,0.78)'; g.font = '28px ' + FONT;
  wrap(g, hero ? '「' + hero.motto + '」' : '「多走几个地方，多做几件事，答案会自己出现。」', HX, HY + 252, 316, 40, 2);

  // 雷达
  const RCX = W - M - 186, RCY = HY + 158, RR = 104;
  const st = r.stats, n = st.length;
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1.5;
  for (const k of [0.33, 0.66, 1]) {
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / n;
      const x = RCX + Math.cos(a) * RR * k, y = RCY + Math.sin(a) * RR * k;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.stroke();
  }
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + i * Math.PI * 2 / n;
    g.beginPath(); g.moveTo(RCX, RCY); g.lineTo(RCX + Math.cos(a) * RR, RCY + Math.sin(a) * RR); g.stroke();
  }
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const s = st[i % n], a = -Math.PI / 2 + i * Math.PI * 2 / n;
    const k = Math.max(0.14, s.value / (s.max || 1));
    const x = RCX + Math.cos(a) * RR * k, y = RCY + Math.sin(a) * RR * k;
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.fillStyle = hexA(accent, 0.34); g.fill();
  g.strokeStyle = accent; g.lineWidth = 3; g.stroke();
  for (let i = 0; i < n; i++) {
    const s = st[i], a = -Math.PI / 2 + i * Math.PI * 2 / n;
    const k = Math.max(0.14, s.value / (s.max || 1));
    g.beginPath(); g.arc(RCX + Math.cos(a) * RR * k, RCY + Math.sin(a) * RR * k, 5, 0, Math.PI * 2);
    g.fillStyle = '#ffffff'; g.fill();
    g.font = '600 24px ' + FONT; g.fillStyle = s.value > 0 ? '#ffffff' : 'rgba(234,246,255,0.5)';
    g.textAlign = 'center';
    g.fillText(s.name + ' ' + s.value, RCX + Math.cos(a) * (RR + 30), RCY + Math.sin(a) * (RR + 30) + 8);
  }
  g.textAlign = 'left';

  // ---------- 管家评语 ----------
  let y = HY + HH + 44;
  g.fillStyle = accent; g.fillRect(M, y - 26, 5, 74);
  g.fillStyle = 'rgba(234,246,255,0.92)'; g.font = '28px ' + FONT;
  y = wrap(g, IP.butler + '：' + r.comment, M + 24, y, W - M * 2 - 24, 42, 2);

  // ---------- 行为记录 ----------
  y = HY + HH + 122;
  g.fillStyle = 'rgba(234,246,255,0.55)'; g.font = '24px ' + FONT;
  spaced(g, '行为记录', M, y, 4);
  let cx = M + 150;
  const logs = r.logs && r.logs.length ? r.logs : [{ text: '四处闲逛', count: 1 }];
  for (let i = 0; i < logs.length && i < 4; i++) {
    const t = logs[i].text + (logs[i].count > 1 ? ' ×' + logs[i].count : '');
    const w = g.measureText(t).width + 36;
    if (cx + w > W - M) break;
    cx += chip(g, cx, y - 32, t, '#7fe3ff', false) + 12;
  }

  // ---------- 成就 ----------
  y += 76;
  g.fillStyle = 'rgba(234,246,255,0.55)'; g.font = '24px ' + FONT;
  spaced(g, '成就', M, y, 4);
  cx = M + 150;
  if (r.ach && r.ach.length) {
    for (let i = 0; i < r.ach.length; i++) {
      const t = '★ ' + r.ach[i].name;
      const w = g.measureText(t).width + 36;
      if (cx + w > W - M) break;
      cx += chip(g, cx, y - 32, t, '#ffb454', false) + 12;
    }
  } else {
    g.fillStyle = 'rgba(234,246,255,0.45)'; g.font = '26px ' + FONT;
    g.fillText('今天一个成就都没拿到', M + 150, y - 4);
  }

  // ---------- 底栏 ----------
  const FY = H - 56;
  g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(M, FY - 40, W - M * 2, 2);
  g.fillStyle = 'rgba(234,246,255,0.7)'; g.font = '24px ' + FONT;
  g.fillText('小红书搜索「' + IP.searchKeyword + '」', M, FY);
  // 条码
  let bx = W - M - 36 * 7;
  g.fillStyle = 'rgba(234,246,255,0.85)';
  for (let i = 0; i < 36; i++) {
    const h = hashString(r.id + ':' + i) % 7;
    const w = h < 2 ? 5 : h < 5 ? 3 : 2;
    if (i % 2 === 0 || h > 3) g.fillRect(bx + i * 7, FY - 28, w, 34);
  }
}
