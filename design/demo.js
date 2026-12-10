(function () {
  'use strict';
  var phone = document.getElementById('phone');
  var note = document.getElementById('note');
  var bar = document.getElementById('bar');
  var stage = document.getElementById('stage');
  var NOTES = {
    a: '方案 A · 全息管家 —— 不要卡片和底板，界面是管家投在你眼前的光：发光细线、环形刻度、读数，冰蓝 + 白，警示才用橙色。',
    b: '方案 B · 装甲涂装 —— 界面像一件装备：枪灰装甲板、斜切角、热棒红配金色描线、警示斜纹，按钮有分量感。',
    c: '方案 C · 电影片头 —— 界面尽量「不存在」：遮幅、金属质感片名、左下角地点字幕、字幕式对白，把画面让给场景。'
  };
  var DS = ['a', 'b', 'c'];
  var SS = ['title', 'hud', 'list', 'choice', 'result'];

  function qs(k) {
    var m = new RegExp('[?&]' + k + '=([^&]*)').exec(location.search);
    return m ? decodeURIComponent(m[1]) : '';
  }
  var d = DS.indexOf(qs('d')) >= 0 ? qs('d') : 'a';
  var s = SS.indexOf(qs('s')) >= 0 ? qs('s') : 'title';
  if (qs('bare') === '1') document.body.className += ' is-bare';

  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }

  function apply() {
    phone.setAttribute('data-d', d);
    phone.setAttribute('data-s', s);
    each('.tab[data-d]', function (el) { el.classList.toggle('is-on', el.getAttribute('data-d') === d); });
    each('.tab[data-s]', function (el) { el.classList.toggle('is-on', el.getAttribute('data-s') === s); });
    note.textContent = NOTES[d];
    if (history.replaceState && location.protocol !== 'file:') {
      try { history.replaceState(null, '', '?d=' + d + '&s=' + s + (qs('bare') === '1' ? '&bare=1' : '')); } catch (e) {}
    }
    fit();
  }

  function fit() {
    if (qs('bare') === '1') return;
    var side = window.innerWidth >= 900;
    var top = side ? 0 : bar.offsetHeight;
    var left = side ? bar.offsetWidth : 0;
    stage.style.top = top + 'px';
    stage.style.left = left + 'px';
    var w = window.innerWidth - left, h = window.innerHeight - top;
    var k = Math.min(w / 390, (h - (side ? 32 : 12)) / 844, 1.25);
    phone.style.transform = 'translateY(' + (side ? Math.max(16, (h - 844 * k) / 2) : (k < w / 390 ? 6 : 0)) + 'px) scale(' + k + ')';
  }

  each('.tab[data-d]', function (el) { el.addEventListener('click', function () { d = el.getAttribute('data-d'); apply(); }); });
  each('.tab[data-s]', function (el) { el.addEventListener('click', function () { s = el.getAttribute('data-s'); apply(); }); });
  each('.js-go', function (el) { el.addEventListener('click', function (e) { e.stopPropagation(); s = el.getAttribute('data-to'); apply(); }); });
  window.addEventListener('resize', fit);
  window.addEventListener('keydown', function (e) {
    if (e.target && e.target.tagName === 'INPUT') return;
    var i;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      i = SS.indexOf(s) + (e.key === 'ArrowRight' ? 1 : -1);
      s = SS[(i + SS.length) % SS.length]; apply();
    } else if (e.key === '1' || e.key === '2' || e.key === '3') { d = DS[+e.key - 1]; apply(); }
  });

  // 名字输入：三套方案共用一个值，B 的工牌预览跟着变
  var nameVal = qs('name');
  function syncName(from) {
    each('.js-name', function (el) { if (el !== from) el.value = nameVal; });
    each('.js-badge', function (el) { el.textContent = nameVal || '新同事'; });
    each('.a-field__n', function (el) { el.textContent = nameVal.length + '/8'; });
  }
  each('.js-name', function (el) { el.addEventListener('input', function () { nameVal = el.value; syncName(el); }); });
  syncName(null);

  // 时钟
  var t0 = Date.now();
  function tick() {
    var sec = 8 * 3600 + 59 * 60 + 47 + Math.floor((Date.now() - t0) / 1000);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    var txt = p(Math.floor(sec / 3600) % 24) + ':' + p(Math.floor(sec / 60) % 60) + ':' + p(sec % 60);
    each('.js-clock', function (el) { el.textContent = txt; });
  }
  setInterval(tick, 1000);

  // A 方案的锁定环：几圈粗细、疏密不同的弧线和刻度
  function arc(r, a0, a1) {
    var x0 = r * Math.cos(a0 * Math.PI / 180), y0 = r * Math.sin(a0 * Math.PI / 180);
    var x1 = r * Math.cos(a1 * Math.PI / 180), y1 = r * Math.sin(a1 * Math.PI / 180);
    return 'M' + x0.toFixed(2) + ' ' + y0.toFixed(2) + 'A' + r + ' ' + r + ' 0 ' + (a1 - a0 > 180 ? 1 : 0) + ' 1 ' + x1.toFixed(2) + ' ' + y1.toFixed(2);
  }
  function reticle() {
    var h = '';
    var i, a, r0, r1;
    h += '<circle r="33" stroke-width="1" opacity=".55"/>';
    h += '<g class="r-fast"><path d="' + arc(33, -20, 40) + '" stroke-width="2.4"/><path d="' + arc(33, 160, 190) + '" stroke-width="2.4"/></g>';
    h += '<g class="r-spin-r">';
    for (i = 0; i < 72; i++) {
      a = i * 5 * Math.PI / 180; r0 = 41; r1 = i % 6 === 0 ? 48 : 44.5;
      h += '<line x1="' + (r0 * Math.cos(a)).toFixed(2) + '" y1="' + (r0 * Math.sin(a)).toFixed(2) + '" x2="' + (r1 * Math.cos(a)).toFixed(2) + '" y2="' + (r1 * Math.sin(a)).toFixed(2) + '" stroke-width="1" opacity="' + (i % 6 === 0 ? '.9' : '.45') + '"/>';
    }
    h += '</g>';
    h += '<g class="r-spin"><path d="' + arc(56, 8, 82) + '" stroke-width="1.6"/><path d="' + arc(56, 128, 202) + '" stroke-width="1.6"/><path d="' + arc(56, 248, 322) + '" stroke-width="1.6"/>';
    h += '<path d="' + arc(60.5, 20, 48) + '" stroke-width="4" opacity=".4"/><path d="' + arc(60.5, 260, 300) + '" stroke-width="4" opacity=".4"/></g>';
    h += '<circle r="68" stroke-width="1" stroke-dasharray="1 5" opacity=".7"/>';
    h += '<path d="' + arc(76, -150, -100) + '" stroke-width="1" opacity=".6"/><path d="' + arc(76, 30, 100) + '" stroke-width="1" opacity=".6"/>';
    h += '<line x1="-96" y1="0" x2="-72" y2="0" stroke-width="1" opacity=".7"/><line x1="0" y1="72" x2="0" y2="92" stroke-width="1" opacity=".7"/>';
    return h;
  }
  each('.js-reticle', function (el) { el.innerHTML = reticle(); });

  apply();
  tick();
})();
