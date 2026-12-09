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
    result: $('result'), card: $('card'), share: $('share-text'), save: $('save'), post: $('post'),
    again: $('again'), resultStatus: $('result-status'),
    fallback: $('fallback'), fallbackDesc: $('fallback-desc'), fallbackCard: $('fallback-card'),
    fade: $('fade'), stats: $('stats')
  };
  let toastTimer = 0;
  const markerEls = {};

  function setPhase(phase) {
    el.title.hidden = phase !== 'title';
    el.hud.hidden = phase !== 'lobby';
    el.result.hidden = phase !== 'result';
    el.fallback.hidden = phase !== 'fallback';
    el.markers.hidden = phase !== 'lobby';
    if (phase !== 'lobby') { el.map.hidden = true; }
  }

  function ready(statusText) {
    el.start.disabled = false;
    el.start.textContent = '打卡上班';
    el.titleStatus.textContent = statusText;
  }

  // 待办：每一条都可点击，点击后由外部执行「一键前往」
  function renderTodo(todo, tasks, onGo) {
    el.todoList.textContent = '';
    let done = 0;
    for (const t of todo) {
      const isDone = !!tasks[t.id];
      if (isDone) done++;
      const b = h('button', { type: 'button', className: 'todo__item' + (isDone ? ' is-done' : '') }, [
        h('span', { className: 'todo__dot' }),
        h('span', { className: 'todo__label', text: t.label }),
        h('span', { className: 'todo__go', text: isDone ? '已完成' : (t.areaName ? '前往 ' + t.areaName : '前往') })
      ]);
      b.addEventListener('click', function () { onGo(t.id); });
      el.todoList.appendChild(h('li', null, [b]));
    }
    el.todoCount.textContent = done + '/' + todo.length;
  }

  function hint(text) {
    if (!text) { el.hint.hidden = true; return; }
    el.hint.hidden = false; el.hint.textContent = text;
  }

  function act(label, onClick) {
    if (!label) { el.act.hidden = true; el.act.onclick = null; return; }
    if (el.act.hidden || el.act.textContent !== label) el.act.textContent = label;
    el.act.hidden = false;
    el.act.onclick = onClick;
  }

  function toast(text, ms) {
    el.toast.textContent = text; el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.hidden = true; }, ms || 2600);
  }

  function openSheet(node) {
    el.sheetBody.textContent = '';
    el.sheetBody.appendChild(node);
    el.sheet.hidden = false;
  }
  function closeSheet() { el.sheet.hidden = true; el.sheetBody.textContent = ''; }
  function sheetOpen() { return !el.sheet.hidden; }

  // 普通对话框：actions 全部等权重，不高亮任何一项
  function dialog(title, text, actions, extra) {
    const box = h('div', null, [
      h('p', { className: 'sheet__title', text: title }),
      h('p', { className: 'sheet__text', text: text })
    ]);
    if (extra) box.appendChild(h('p', { className: 'sheet__gain', text: extra }));
    const wrap = h('div', { className: 'sheet__actions' });
    for (const a of actions) {
      const b = h('button', { type: 'button', className: 'btn', text: a.label });
      b.addEventListener('click', function () { a.onPick(); });
      wrap.appendChild(b);
    }
    box.appendChild(wrap);
    openSheet(box);
  }

  // 选项卡：每个选项都是一张等权重的卡片，带 A/B/C 编号，没有任何「推荐项」高亮
  function choice(title, text, options, extra) {
    const box = h('div', null, [
      h('p', { className: 'sheet__title', text: title }),
      h('p', { className: 'sheet__text', text: text })
    ]);
    if (extra) box.appendChild(h('p', { className: 'sheet__gain', text: extra }));
    const wrap = h('div', { className: 'choices' });
    options.forEach(function (o) {
      const b = h('button', { type: 'button', className: 'choice' }, [
        h('span', { className: 'choice__tag', text: o.tag || '' }),
        h('span', { className: 'choice__label', text: o.label })
      ]);
      b.addEventListener('click', function () { o.onPick(); });
      wrap.appendChild(b);
    });
    box.appendChild(wrap);
    openSheet(box);
  }

  function setEntering(on) { el.title.classList.toggle('is-entering', !!on); }
  function setStyle(id) {
    document.getElementById('app').setAttribute('data-style', id);
    const btns = document.querySelectorAll('.styles__btn');
    for (let i = 0; i < btns.length; i++) btns[i].classList.toggle('is-on', btns[i].getAttribute('data-style') === id);
  }

  function fade(on) { el.fade.classList.toggle('is-on', !!on); }
  function setFloor(name) { el.floorTag.textContent = name; }

  function showResult(shareText) {
    el.share.textContent = shareText;
    el.resultStatus.textContent = '';
    setPhase('result');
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
      if (!m.show) { b.classList.add('is-off'); continue; }
      b.classList.remove('is-off');
      b.style.transform = 'translate(' + Math.round(m.x) + 'px,' + Math.round(m.y) + 'px)';
      b.classList.toggle('is-near', !!m.near);
      b.classList.toggle('is-found', !!m.found);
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
    s += '<rect x="' + f1(B.x0) + '" y="' + f1(B.z0) + '" width="' + f1(B.x1 - B.x0) + '" height="' + f1(B.z1 - B.z0) + '" style="fill:rgba(127,227,255,0.05);stroke:var(--accent)" stroke-width="0.12"/>';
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
      el.eggList.appendChild(h('li', { className: e.found ? 'is-found' : '' }, [
        h('span', { className: 'eggs__name', text: e.name }),
        h('span', { className: 'eggs__state', text: e.found ? '已发现' : e.hint })
      ]));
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

  return {
    el: el, setPhase: setPhase, ready: ready, renderTodo: renderTodo, hint: hint, act: act, toast: toast,
    openSheet: openSheet, closeSheet: closeSheet, sheetOpen: sheetOpen, dialog: dialog,
    fade: fade, setFloor: setFloor, choice: choice, setEntering: setEntering, setStyle: setStyle,
    showResult: showResult, resultStatus: resultStatus, setStats: setStats, fallback: fallback,
    setMarkers: setMarkers, updateMarkers: updateMarkers,
    mapOpen: mapOpen, openMap: openMap, closeMap: closeMap, renderMap: renderMap
  };
}
