// DOM 层：首屏、HUD、待办、可点击光标、导航面板、底部弹层、结果页、降级页。
export function h(tag, attrs, children) {
  const n = document.createElement(tag);
  if (attrs) {
    for (const k in attrs) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'className') n.className = attrs[k];
      else if (k === 'disabled') n.disabled = !!attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
  }
  if (children) for (const c of children) if (c) n.appendChild(c);
  return n;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f1 = (v) => (Math.round(v * 10) / 10).toString();

export function createUI() {
  const $ = (id) => document.getElementById(id);
  const el = {
    title: $('title'), start: $('start'), titleStatus: $('title-status'), name: $('name'),
    hud: $('hud'), todoList: $('todo-list'), todoCount: $('todo-count'), leave: $('leave'), hint: $('hint'), act: $('act'),
    navBtn: $('nav-btn'), floorTag: $('floor-tag'), markers: $('markers'),
    map: $('map'), mapClose: $('map-close'), floorList: $('floor-list'), minimap: $('minimap'), eggList: $('egg-list'), eggCount: $('egg-count'),
    dailyList: $('daily-list'), dailyCount: $('daily-count'), achList: $('ach-list'), achCount: $('ach-count'), statBars: $('stat-bars'),
    toast: $('toast'), sheet: $('sheet'), sheetBody: $('sheet-body'),
    result: $('result'), card: $('card'), share: $('share-text'), invite: $('invite'), platformHint: $('platform-hint'), save: $('save'), post: $('post'),
    again: $('again'), resultStatus: $('result-status'),
    fallback: $('fallback'), fallbackDesc: $('fallback-desc'), fallbackCard: $('fallback-card'),
    fade: $('fade'), fadeText: $('fade-text'), stats: $('stats'),
    todo: $('todo'), todoNext: $('todo-next'), todoNextLabel: $('todo-next-label'), todoNextGo: $('todo-next-go'), todoToggle: $('todo-toggle'),
    startLabel: $('start-label'), clock: $('clock'), nameCount: $('name-count'), reticle: $('reticle'), reticleSvg: $('reticle-svg'),
    floorCode: $('floor-code'), floorName: $('floor-name'), floorEn: $('floor-en'), hdg: $('hdg'),
    todoSeg: $('todo-seg'), todoCount2: $('todo-count2'), actLabel: $('act-label'), toastText: $('toast-text'),
    toastTag: $('toast-tag'), note: $('note'), noteText: $('note-text'), app: $('app')
  };
  const pad2 = (n) => (n < 10 ? '0' : '') + n;
  let butlerName = '管家';
  // 管家的名字只在 config.js 里出现一次，界面上所有位置都从这里填
  function setButler(name) {
    butlerName = name;
    const ns = document.querySelectorAll('[data-butler]');
    for (let i = 0; i < ns.length; i++) ns[i].textContent = name;
  }

  // 首屏右上角的时钟：从 08:59:47 开始走，纯装饰
  const clock0 = Date.now();
  function tickClock() {
    if (el.title.hidden) return;
    const sec = 8 * 3600 + 59 * 60 + 47 + Math.floor((Date.now() - clock0) / 1000);
    el.clock.textContent = pad2(Math.floor(sec / 3600) % 24) + ':' + pad2(Math.floor(sec / 60) % 60) + ':' + pad2(sec % 60);
  }
  setInterval(tickClock, 1000); tickClock();
  el.name.addEventListener('input', function () { el.nameCount.textContent = el.name.value.length + '/8'; });

  // 首屏锁定环：几圈粗细、疏密不同的弧线和刻度
  (function buildReticle() {
    function arc(r, a0, a1) {
      const k = Math.PI / 180;
      return 'M' + (r * Math.cos(a0 * k)).toFixed(2) + ' ' + (r * Math.sin(a0 * k)).toFixed(2) + 'A' + r + ' ' + r + ' 0 ' + (a1 - a0 > 180 ? 1 : 0) + ' 1 ' + (r * Math.cos(a1 * k)).toFixed(2) + ' ' + (r * Math.sin(a1 * k)).toFixed(2);
    }
    let g = '<circle r="33" stroke-width="1" opacity=".55"/>';
    g += '<g class="r-fast"><path d="' + arc(33, -20, 40) + '" stroke-width="2.4"/><path d="' + arc(33, 160, 190) + '" stroke-width="2.4"/></g><g class="r-spin-r">';
    for (let i = 0; i < 72; i++) {
      const a = i * 5 * Math.PI / 180, r1 = i % 6 === 0 ? 48 : 44.5;
      g += '<line x1="' + (41 * Math.cos(a)).toFixed(2) + '" y1="' + (41 * Math.sin(a)).toFixed(2) + '" x2="' + (r1 * Math.cos(a)).toFixed(2) + '" y2="' + (r1 * Math.sin(a)).toFixed(2) + '" stroke-width="1" opacity="' + (i % 6 === 0 ? '.9' : '.45') + '"/>';
    }
    g += '</g><g class="r-spin"><path d="' + arc(56, 8, 82) + '" stroke-width="1.6"/><path d="' + arc(56, 128, 202) + '" stroke-width="1.6"/><path d="' + arc(56, 248, 322) + '" stroke-width="1.6"/>';
    g += '<path d="' + arc(60.5, 20, 48) + '" stroke-width="4" opacity=".4"/><path d="' + arc(60.5, 260, 300) + '" stroke-width="4" opacity=".4"/></g>';
    g += '<circle r="68" stroke-width="1" stroke-dasharray="1 5" opacity=".7"/>';
    g += '<path d="' + arc(76, -150, -100) + '" stroke-width="1" opacity=".6"/><path d="' + arc(76, 30, 100) + '" stroke-width="1" opacity=".6"/>';
    g += '<line x1="-96" y1="0" x2="-72" y2="0" stroke-width="1" opacity=".7"/><line x1="0" y1="72" x2="0" y2="92" stroke-width="1" opacity=".7"/>';
    el.reticleSvg.innerHTML = g;
  }());
  const ret = { x: -1, y: -1, on: null, s: -1, left: null };
  const retTag = el.reticle.querySelector('.reticle__tag');
  // x / y：标志在屏幕上的位置；scale：只缩放圆环（文字不跟着变大）；on=false 时淡出（标志转到背面或出屏）
  function setReticle(x, y, scale, on, vw) {
    if (on !== ret.on) { ret.on = on; el.reticle.hidden = false; el.reticle.classList.toggle('is-off', !on); }
    if (!on) return;
    const rx = Math.round(x), ry = Math.round(y), rs = Math.round(scale * 50) / 50;
    if (rx !== ret.x || ry !== ret.y) { ret.x = rx; ret.y = ry; el.reticle.style.transform = 'translate(' + rx + 'px,' + ry + 'px)'; }
    if (rs !== ret.s) {
      ret.s = rs;
      el.reticleSvg.style.transform = 'scale(' + rs + ')';
      // 引线从最外圈的右上方起：圆环放大多少，标注就往外挪多少
      const d = Math.round((rs - 1) * 44);
      retTag.style.margin = (-d) + 'px 0 0 ' + d + 'px';
    }
    // 标注固定在右上；右边放不下就只留圆环（翻到左边会压住标题文字）
    const left = rx + 168 + (rs - 1) * 44 > vw - 6;
    if (left !== ret.left) { ret.left = left; el.reticle.classList.toggle('is-bare', left); }
  }

  let hdgText = '';
  function setHeading(deg) {
    const t = (deg < 10 ? '00' : deg < 100 ? '0' : '') + deg + '°';
    if (t !== hdgText) { hdgText = t; el.hdg.textContent = t; }
  }
  let toastTimer = 0, noteTimer = 0;
  // 外部挂的回调（声音用）：onSheet(open)
  const hooks = {};
  const markerEls = {};

  function setPhase(phase) {
    el.title.hidden = phase !== 'title';
    el.hud.hidden = phase !== 'lobby';
    el.result.hidden = phase !== 'result';
    el.fallback.hidden = phase !== 'fallback';
    el.markers.hidden = phase !== 'lobby';
    if (phase !== 'lobby') { el.map.hidden = true; hideToast(); el.note.hidden = true; clearTimeout(noteTimer); }
  }

  function ready(statusText) {
    el.start.disabled = false;
    el.startLabel.textContent = '打卡上班';
    el.titleStatus.textContent = statusText;
  }

  // 待办面板：默认收成一行，只显示「下一件事」
  let nextGo = null;
  function setTodoOpen(open) {
    el.todo.classList.toggle('is-collapsed', !open);
    // 清单展开时把场景光标和播报收起来，免得透过清单叠在一起
    el.markers.classList.toggle('is-dim', !!open);
    if (open) { hideToast(); el.note.hidden = true; clearTimeout(noteTimer); }
    el.todoToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    el.todoToggle.setAttribute('aria-label', open ? '收起今日待办' : '展开今日待办');
  }
  el.todoToggle.addEventListener('click', function () { setTodoOpen(el.todo.classList.contains('is-collapsed')); });
  el.todoNext.addEventListener('click', function () { if (nextGo) nextGo(); });

  // 待办：每一条都可点击，点击后由外部执行「一键前往」
  function renderTodo(todo, tasks, onGo) {
    el.todoList.textContent = '';
    el.todoSeg.textContent = '';
    let done = 0, next = null;
    for (const t of todo) { if (tasks[t.id]) done++; else if (!next) next = t; }
    todo.forEach(function (t, i) {
      const isDone = !!tasks[t.id], isCur = t === next;
      const b = h('button', { type: 'button', className: 'mlist__item' + (isDone ? ' is-done' : '') + (isCur ? ' is-cur' : '') }, [
        h('span', { className: 'mlist__n', text: pad2(i + 1) }),
        h('span', { className: 'mlist__main' }, [
          h('span', { className: 'mlist__label', text: t.label }),
          h('span', { className: 'mlist__go', text: isDone ? '已完成' : (t.areaName || '') + (isCur ? ' · 前往' : '') })
        ])
      ]);
      b.addEventListener('click', function () { setTodoOpen(false); onGo(t.id); });
      el.todoList.appendChild(h('li', null, [b]));
      el.todoSeg.appendChild(h('i', { className: isDone ? 'is-done' : (isCur ? 'is-cur' : '') }));
    });
    el.todoCount.textContent = pad2(Math.min(done + 1, todo.length)) + '/' + pad2(todo.length);
    el.todoCount2.textContent = 'MISSIONS · ' + pad2(done) + '/' + pad2(todo.length);
    el.todo.classList.toggle('is-alldone', !next);
    if (next) {
      el.todoNextLabel.textContent = next.label;
      el.todoNextGo.textContent = '前往';
      nextGo = function () { setTodoOpen(false); onGo(next.id); };
    } else {
      el.todoNextLabel.textContent = '今日任务全部完成';
      el.todoNextGo.textContent = '下班打卡';
      nextGo = function () { el.leave.click(); };
    }
  }

  let hintText = null;
  function hint(text) {
    if (text === hintText) return;   // 每帧都会被调用，文案没变就不碰 DOM
    hintText = text;
    if (!text) { el.hint.hidden = true; return; }
    el.hint.hidden = false; el.hint.textContent = text;
  }

  function act(label, onClick) {
    if (!label) { el.act.hidden = true; el.act.onclick = null; return; }
    if (el.act.hidden || el.actLabel.textContent !== label) el.actLabel.textContent = label;
    el.act.hidden = false;
    el.act.onclick = onClick;
  }

  // 管家播报：屏幕下三分之一的字幕框。opt.tag 右上角的小标签（比如「发现彩蛋 · 冰箱贴 3/27」），opt.kind='egg' 换成橙色
  function hideToast() { el.toast.hidden = true; el.app.classList.remove('is-saying'); clearTimeout(toastTimer); }
  function toast(text, ms, opt) {
    // 文案里自带「管家名：」前缀的去掉，名字已经显示在播报条的抬头
    const pre = butlerName + '：';
    el.toastText.textContent = text.indexOf(pre) === 0 ? text.slice(pre.length) : text;
    el.toastTag.textContent = opt && opt.tag ? opt.tag : '';
    el.toast.className = 'say' + (opt && opt.kind ? ' say--' + opt.kind : '');
    el.toast.hidden = true; void el.toast.offsetWidth; el.toast.hidden = false;   // 连续两条时重放进场动画
    el.app.classList.add('is-saying');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, ms || 2600);
  }
  // 系统小提示：导航中、已到达、声音开关这类一句话的状态
  function note(text, ms) {
    el.noteText.textContent = text;
    el.note.hidden = true; void el.note.offsetWidth; el.note.hidden = false;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(function () { el.note.hidden = true; }, ms || 1800);
  }

  function openSheet(node) {
    el.sheetBody.textContent = '';
    el.sheetBody.appendChild(node);
    const was = el.sheet.hidden;
    el.sheet.hidden = false;
    el.app.classList.add('is-sheet');
    if (was && hooks.onSheet) hooks.onSheet(true);
  }
  function closeSheet() {
    const was = !el.sheet.hidden;
    el.sheet.hidden = true; el.sheetBody.textContent = '';
    el.app.classList.remove('is-sheet');
    if (was && hooks.onSheet) hooks.onSheet(false);
  }
  function sheetOpen() { return !el.sheet.hidden; }

  // 弹层抬头：左边管家声纹，右边这件事的名字
  function sheetHead(title) {
    return h('div', { className: 'sheet__head' }, [
      h('p', { className: 'sheet__who' }, [
        h('span', { className: 'wave' }, [h('i'), h('i'), h('i'), h('i'), h('i')]),
        h('span', { text: butlerName })
      ]),
      h('p', { className: 'sheet__tag', text: title })
    ]);
  }
  // 属性变化：gains = [{ name, en, value }]，每一格代表 1 点
  function gainList(gains) {
    const ul = h('ul', { className: 'gain' });
    for (const g of gains) {
      const cells = h('span', { className: 'gain__cells' });
      const n = Math.min(8, Math.abs(g.value));
      for (let i = 0; i < 8; i++) cells.appendChild(h('i', { className: i < n ? (g.value < 0 ? 'neg' : 'on') : '' }));
      ul.appendChild(h('li', null, [
        h('span', { className: 'gain__k' }, [document.createTextNode(g.name), h('em', { text: g.en || '' })]),
        cells,
        h('span', { className: 'gain__v' + (g.value < 0 ? ' is-neg' : ''), text: (g.value > 0 ? '+' : '') + g.value })
      ]));
    }
    return ul;
  }
  function extraNode(extra) {
    if (!extra) return null;
    if (typeof extra === 'string') return h('p', { className: 'sheet__note', text: extra });
    return extra.length ? gainList(extra) : null;
  }
  function ctaButton(label, en) {
    return h('button', { type: 'button', className: 'cta cta--s cf' }, [
      h('span', { className: 'cta__zh', text: label }), h('span', { className: 'cta__en', text: en || 'CONTINUE' }), h('i', { className: 'cta__sweep' })
    ]);
  }

  // 普通对话框：extra 是一行备注（字符串）或属性变化（数组）
  function dialog(title, text, actions, extra) {
    // 带换行的文案当清单排：字小一号、行距放开
    const box = h('div', null, [sheetHead(title), h('p', { className: 'sheet__text' + (text.indexOf('\n') >= 0 ? ' sheet__text--list' : ''), text: text })]);
    const ex = extraNode(extra);
    if (ex) box.appendChild(ex);
    const wrap = h('div', { className: 'sheet__actions' });
    actions.forEach(function (a, i) {
      const b = i === 0 ? ctaButton(a.label, a.en) : h('button', { type: 'button', className: 'btn btn--ghost', text: a.label });
      b.addEventListener('click', function () { a.onPick(); });
      wrap.appendChild(b);
    });
    box.appendChild(wrap);
    openSheet(box);
  }

  // 选项：每个选项等权重，带 A/B/C 编号，没有任何「推荐项」高亮
  function choice(title, text, options, extra) {
    const box = h('div', null, [sheetHead(title), h('p', { className: 'sheet__text', text: text })]);
    const wrap = h('div', { className: 'choices' });
    options.forEach(function (o) {
      const b = h('button', { type: 'button', className: 'choice cf' }, [
        h('span', { className: 'choice__tag', text: o.tag || '' }),
        h('span', { className: 'choice__label', text: o.label })
      ]);
      b.addEventListener('click', function () { o.onPick(); });
      wrap.appendChild(b);
    });
    box.appendChild(wrap);
    const ex = extraNode(extra);
    if (ex) box.appendChild(ex);
    openSheet(box);
  }

  function setEntering(on) { el.title.classList.toggle('is-entering', !!on); }

  function fade(on, text) {
    if (on) el.fadeText.textContent = text || '';
    el.fade.classList.toggle('is-on', !!on);
  }
  // name 形如「1F · 大堂」；en 是楼层的英文小字
  function setFloor(name, en) {
    const parts = String(name).split(' · ');
    el.floorCode.textContent = parts[0] || '';
    el.floorCode.style.fontSize = /[\u4e00-\u9fff]/.test(parts[0] || '') ? '16px' : '';   // 「顶层」这类中文楼层名用小一号
    el.floorName.textContent = parts[1] || '';
    el.floorEn.textContent = en || '';
  }

  function showResult(shareText) {
    el.share.textContent = shareText;
    el.resultStatus.textContent = '';
    setPhase('result');
    el.result.scrollTop = 0;
  }
  function resultStatus(text) { el.resultStatus.textContent = text; }

  function setStats(text) {
    if (!text) { el.stats.hidden = true; return; }
    el.stats.hidden = false; el.stats.textContent = text;
  }

  function fallback(reason, onCard) {
    if (reason === 'context') el.fallbackDesc.textContent = '图形上下文丢失次数过多，已停止 3D 渲染。可以先看看今天的工牌。';
    setPhase('fallback');
    el.fallbackCard.onclick = onCard;
  }

  // ---------- 可点击光标 ----------
  function setMarkers(list) {
    el.markers.textContent = '';
    for (const k in markerEls) delete markerEls[k];
    for (const m of list) {
      const b = h('button', { type: 'button', className: 'mk mk--' + m.kind, 'aria-label': m.label }, [
        h('span', { className: 'mk__ring' }), h('span', { className: 'mk__core' }), h('span', { className: 'mk__label', text: m.label })
      ]);
      if (m.found) b.classList.add('is-found');
      b.addEventListener('click', function (e) { e.stopPropagation(); m.onClick(); });
      el.markers.appendChild(b);
      markerEls[m.id] = b;
    }
  }
  function updateMarkers(list) {
    for (const m of list) {
      const b = markerEls[m.id];
      if (!b) continue;
      // 只在状态真的变了才写 DOM（原来每帧每个光标都改 5 次 class / style）
      const st = b._st || (b._st = { off: null, x: -1, y: -1, near: null, found: null, far: null });
      if (!m.show) { if (st.off !== true) { st.off = true; b.classList.add('is-off'); } continue; }
      if (st.off !== false) { st.off = false; b.classList.remove('is-off'); }
      const x = Math.round(m.x), y = Math.round(m.y);
      if (x !== st.x || y !== st.y) { st.x = x; st.y = y; b.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
      if (st.near !== !!m.near) { st.near = !!m.near; b.classList.toggle('is-near', st.near); }
      if (st.found !== !!m.found) { st.found = !!m.found; b.classList.toggle('is-found', st.found); }
      if (st.far !== !!m.far) { st.far = !!m.far; b.classList.toggle('is-far', st.far); }
      // 标签贴边时往里推，别被屏幕边缘切掉
      if (!st.far) {
        if (!st.lw) st.lw = b.lastChild.offsetWidth || 0;
        const half = st.lw / 2 + 6, vw = el.markers.parentNode.clientWidth || window.innerWidth;
        const shift = x < half ? Math.round(half - x) : (x > vw - half ? Math.round(vw - half - x) : 0);
        if (shift !== st.shift) { st.shift = shift; b.lastChild.style.marginLeft = shift + 'px'; }
      }
    }
  }

  // ---------- 导航面板 ----------
  function mapOpen() { return !el.map.hidden; }
  function openMap() { el.map.hidden = false; }
  function closeMap() { el.map.hidden = true; }

  function minimapSvg(d) {
    const B = d.bounds, pad = 1.2;
    const vx = B.x0 - pad, vz = B.z0 - pad, vw = B.x1 - B.x0 + pad * 2, vh = B.z1 - B.z0 + pad * 2;
    let s = '<svg viewBox="' + f1(vx) + ' ' + f1(vz) + ' ' + f1(vw) + ' ' + f1(vh) + '" preserveAspectRatio="xMidYMid meet">';
    s += '<rect x="' + f1(B.x0) + '" y="' + f1(B.z0) + '" width="' + f1(B.x1 - B.x0) + '" height="' + f1(B.z1 - B.z0) + '" style="fill:rgba(143,227,255,0.05);stroke:var(--accent)" stroke-width="0.12"/>';
    for (const b of d.boxes) s += '<rect x="' + f1(b[0]) + '" y="' + f1(b[2]) + '" width="' + f1(b[1] - b[0]) + '" height="' + f1(b[3] - b[2]) + '" style="fill:var(--accent);opacity:0.16"/>';
    for (const c of d.circles) s += '<circle cx="' + f1(c.x) + '" cy="' + f1(c.z) + '" r="' + f1(c.r) + '" style="fill:var(--accent);opacity:0.16"/>';
    for (const p of d.points) {
      const col = p.kind === 'egg' ? 'var(--warn)' : p.kind === 'elevator' ? '#ffffff' : 'var(--accent)';
      const op = p.done ? '0.35' : '1';
      const rr = p.kind === 'task' ? '0.52' : '0.42';
      s += '<circle cx="' + f1(p.x) + '" cy="' + f1(p.z) + '" r="' + rr + '" fill="none" style="stroke:' + col + ';opacity:' + op + '" stroke-width="0.14"/>';
      s += '<circle cx="' + f1(p.x) + '" cy="' + f1(p.z) + '" r="0.16" style="fill:' + col + ';opacity:' + op + '"/>';
    }
    const pl = d.player;
    if (pl) {
      const fx = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw), rx = -fz, rz = fx;
      const tip = [pl.x + fx * 0.7, pl.z + fz * 0.7], l = [pl.x - fx * 0.4 + rx * 0.4, pl.z - fz * 0.4 + rz * 0.4], r = [pl.x - fx * 0.4 - rx * 0.4, pl.z - fz * 0.4 - rz * 0.4];
      s += '<polygon points="' + f1(tip[0]) + ',' + f1(tip[1]) + ' ' + f1(l[0]) + ',' + f1(l[1]) + ' ' + f1(r[0]) + ',' + f1(r[1]) + '" fill="#ffffff"/>';
    }
    s += '</svg>';
    return s;
  }

  function renderMap(d) {
    el.floorList.textContent = '';
    for (const f of d.floors) {
      const b = h('button', { type: 'button', className: 'floor' + (f.current ? ' is-current' : ''), text: f.name });
      b.addEventListener('click', function () { d.onFloor(f.id); });
      el.floorList.appendChild(b);
    }
    el.minimap.innerHTML = minimapSvg(d.minimap);
    el.eggList.textContent = '';
    let found = 0;
    for (const e of d.eggs) {
      if (e.found) found++;
      const b = h('button', { type: 'button', className: 'egg' + (e.found ? ' is-found' : '') + (e.here ? ' is-here' : '') }, [
        h('i', { className: 'egg__dot' }),
        h('span', { className: 'egg__main' }, [
          h('span', { className: 'egg__name', text: e.name }),
          h('span', { className: 'egg__hint', text: e.hint })
        ]),
        h('span', { className: 'egg__go', text: e.found ? '已发现' : (e.area ? e.area + ' · 前往' : '前往') })
      ]);
      b.addEventListener('click', function () { if (d.onEgg) d.onEgg(e.id); });
      el.eggList.appendChild(h('li', null, [b]));
    }
    el.eggCount.textContent = found + '/' + d.eggs.length;

    // 日常（茶水间、吧台、厨房、沙发……）：影响属性与工牌，可点击直达
    if (el.dailyList) {
      el.dailyList.textContent = '';
      let dn = 0;
      for (const it of (d.daily || [])) {
        if (it.done) dn++;
        const b = h('button', { type: 'button', className: 'daily' + (it.done ? ' is-done' : '') }, [
          h('span', { className: 'daily__name', text: it.name }),
          h('span', { className: 'daily__area', text: it.area }),
          h('span', { className: 'daily__go', text: it.done ? (it.count > 1 ? '×' + it.count : '已做') : '前往' })
        ]);
        b.addEventListener('click', function () { d.onDaily(it.id); });
        el.dailyList.appendChild(h('li', null, [b]));
      }
      el.dailyCount.textContent = dn + '/' + (d.daily || []).length;
    }

    // 六维属性条
    if (el.statBars) {
      el.statBars.textContent = '';
      let mx = 1;
      for (const s of (d.stats || [])) mx = Math.max(mx, s.value);
      for (const s of (d.stats || [])) {
        const pct = Math.round(s.value / mx * 100);
        el.statBars.appendChild(h('div', { className: 'statbar' }, [
          h('span', { className: 'statbar__k', text: s.name }),
          h('span', { className: 'statbar__track' }, [h('i', { className: 'statbar__fill', style: 'width:' + pct + '%' })]),
          h('span', { className: 'statbar__v', text: String(s.value) })
        ]));
      }
    }

    // 成就清单
    if (el.achList) {
      el.achList.textContent = '';
      let an = 0;
      for (const a of (d.ach || [])) {
        if (a.earned) an++;
        el.achList.appendChild(h('li', { className: a.earned ? 'is-earned' : '' }, [
          h('span', { className: 'ach__badge', text: a.earned ? '★' : '☆' }),
          h('span', { className: 'ach__main' }, [
            h('span', { className: 'ach__name', text: a.name }),
            h('span', { className: 'ach__desc', text: a.desc })
          ])
        ]));
      }
      el.achCount.textContent = an + '/' + (d.ach || []).length;
    }
  }

  // 声音开关：首屏和顶栏各一个，状态同步
  const sndBtns = document.querySelectorAll('[data-snd]');
  function setSound(on, supported) {
    for (let i = 0; i < sndBtns.length; i++) {
      const b = sndBtns[i];
      b.hidden = !supported;
      b.classList.toggle('is-off', !on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.setAttribute('aria-label', on ? '关闭声音' : '打开声音');
      const t = b.querySelector('[data-snd-label]');
      if (t) t.textContent = on ? '声音 开' : '声音 关';
    }
  }
  function onSound(fn) { for (let i = 0; i < sndBtns.length; i++) sndBtns[i].addEventListener('click', fn); }

  return {
    hooks: hooks, note: note, hideToast: hideToast, setSound: setSound, onSound: onSound,
    el: el, setPhase: setPhase, ready: ready, renderTodo: renderTodo, hint: hint, act: act, toast: toast,
    openSheet: openSheet, closeSheet: closeSheet, sheetOpen: sheetOpen, dialog: dialog,
    fade: fade, setFloor: setFloor, choice: choice, setEntering: setEntering,
    setButler: setButler, setReticle: setReticle, setHeading: setHeading, sheetHead: sheetHead, ctaButton: ctaButton,
    showResult: showResult, resultStatus: resultStatus, setStats: setStats, fallback: fallback,
    setMarkers: setMarkers, updateMarkers: updateMarkers, setTodoOpen: setTodoOpen,
    mapOpen: mapOpen, openMap: openMap, closeMap: closeMap, renderMap: renderMap
  };
}
