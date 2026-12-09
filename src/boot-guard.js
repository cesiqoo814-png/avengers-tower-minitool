// 兜底：如果主脚本没加载出来（比如打开了源码目录里的 index.html，缺 app.js / baked-lobby.js），
// 不要让按钮永远停在“正在准备场景…”，几秒后给出明确提示。主脚本一旦就绪会覆盖这里的文案。
(function () {
  'use strict';
  var waited = 0;
  function tick() {
    var start = document.getElementById('start');
    var status = document.getElementById('title-status');
    var title = document.getElementById('title');
    var fallback = document.getElementById('fallback');
    if (!start || !status) return;
    var appReady = !start.disabled || (title && title.hidden) || (fallback && !fallback.hidden);
    if (appReady) return;
    waited += 500;
    if (waited >= 8000) {
      start.textContent = '资源未加载';
      status.textContent = '3D 资源没有加载出来：请确认打开的是与 app.js、baked-lobby.js 同一目录的 index.html，然后刷新重试。';
      return;
    }
    setTimeout(tick, 500);
  }
  setTimeout(tick, 500);
})();
