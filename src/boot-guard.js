// 仅在主脚本确实加载或执行失败时提示重新打开。准备较久时保留按钮与其标签。
(function () {
  'use strict';
  var start = document.getElementById('start');
  var label = document.getElementById('start-label');
  var status = document.getElementById('title-status');
  var title = document.getElementById('title');
  function preparing() { return start.disabled && !title.hidden; }
  var timer = setTimeout(function () {
    if (preparing()) status.textContent = '大厦还在准备中，首次打开可能需要多等一会儿。';
  }, 8000);
  window.addEventListener('error', function (event) {
    var source = (event.target && event.target.src) || event.filename || '';
    if (!preparing() || !/(^|\/)app\.js([?#]|$)/.test(source)) return;
    clearTimeout(timer);
    label.textContent = '资源未加载';
    status.textContent = '游戏资源加载失败，请重新打开小工具。';
  }, true);
})();
