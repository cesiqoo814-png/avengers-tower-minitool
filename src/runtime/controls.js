// 输入：触屏摇杆 + 拖拽视角 + 点按；桌面端 WASD + 鼠标按住左键拖拽（不按键只移动不会转视角）。
export function createControls(canvas, stick, knob) {
  const state = { moveX: 0, moveY: 0, lookDX: 0, lookDY: 0, zoom: 0, tap: null, keys: {}, enabled: false };
  const pointers = {};
  let primary = null, moved = 0, downAt = 0, lastX = 0, lastY = 0, pinchDist = 0;

  // 视角只在「按住拖动」时转。原来松手如果落在画布以外（光标按钮、面板、窗口外面），
  // 画布收不到 pointerup，这根指针就一直算按着 —— 之后鼠标光是移动就会带着视角乱转。
  // 现在：按下时捕获指针；鼠标移动时发现没有键按着就当作松手；窗口失焦 / 丢失捕获也一律松手。
  function release(id, tap, x, y) {
    if (!pointers[id]) return;
    delete pointers[id];
    if (id === primary) {
      primary = null;
      canvas.classList.remove('is-dragging');
      if (tap && moved < 12 && performance.now() - downAt < 400) state.tap = { x: x, y: y };
    }
    if (Object.keys(pointers).length < 2) pinchDist = 0;
  }
  function releaseAll() { for (const id of Object.keys(pointers)) release(+id, false, 0, 0); primary = null; pinchDist = 0; }

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;   // 只认左键
    // 同一根指针上一次没正常松手（极端情况）：先清掉，别带着旧坐标跳一下
    if (pointers[e.pointerId]) release(e.pointerId, false, 0, 0);
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 旧内核忽略 */ } }
    if (primary === null) {
      primary = e.pointerId; moved = 0; downAt = performance.now();
      lastX = e.clientX; lastY = e.clientY;
      canvas.classList.add('is-dragging');
    }
    const ids = Object.keys(pointers);
    if (ids.length === 2) {
      const a = pointers[ids[0]], b = pointers[ids[1]];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      moved = 999;   // 双指手势不算点按
    }
  }
  function onMove(e) {
    if (!pointers[e.pointerId]) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) { release(e.pointerId, false, 0, 0); return; }
    pointers[e.pointerId].x = e.clientX; pointers[e.pointerId].y = e.clientY;
    const ids = Object.keys(pointers);
    if (ids.length === 2) {
      const a = pointers[ids[0]], b = pointers[ids[1]];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) state.zoom += pinchDist - d;
      pinchDist = d;
      return;
    }
    if (e.pointerId !== primary) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    // 鼠标一次能甩很远，灵敏度比手指低一档
    const k = e.pointerType === 'mouse' ? 0.55 : 1;
    state.lookDX += dx * k; state.lookDY += dy * k;
  }
  function onUp(e) { release(e.pointerId, e.type === 'pointerup', e.clientX, e.clientY); }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('lostpointercapture', function (e) { release(e.pointerId, false, 0, 0); });
  window.addEventListener('pointerup', function (e) { if (e.target !== canvas) release(e.pointerId, false, 0, 0); });
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', function () { if (document.hidden) releaseAll(); });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  canvas.addEventListener('wheel', function (e) { state.zoom += e.deltaY * 0.5; e.preventDefault(); }, { passive: false });

  // 摇杆
  let stickId = null;
  function stickMove(e) {
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const max = r.width / 2 - 12, d = Math.hypot(dx, dy);
    if (d > max) { dx = dx / d * max; dy = dy / d * max; }
    knob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
    state.moveX = dx / max; state.moveY = -dy / max;
  }
  stick.addEventListener('pointerdown', function (e) {
    stickId = e.pointerId; stick.setPointerCapture(stickId); stickMove(e); e.preventDefault();
  });
  stick.addEventListener('pointermove', function (e) { if (e.pointerId === stickId) stickMove(e); });
  const stickEnd = function (e) {
    if (e.pointerId !== stickId) return;
    stickId = null; state.moveX = 0; state.moveY = 0; knob.style.transform = 'translate(0,0)';
  };
  stick.addEventListener('pointerup', stickEnd);
  stick.addEventListener('pointercancel', stickEnd);

  // 键盘
  const MAP = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
  window.addEventListener('keydown', function (e) { if (MAP[e.code]) state.keys[MAP[e.code]] = true; });
  window.addEventListener('keyup', function (e) { if (MAP[e.code]) state.keys[MAP[e.code]] = false; });
  window.addEventListener('blur', function () { state.keys = {}; });

  return state;
}
