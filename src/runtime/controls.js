// 输入：触屏摇杆 + 拖拽视角 + 点按；桌面端 WASD + 鼠标拖拽。
export function createControls(canvas, stick, knob) {
  const state = { moveX: 0, moveY: 0, lookDX: 0, lookDY: 0, zoom: 0, tap: null, keys: {}, enabled: false };
  const pointers = {};
  let primary = null, moved = 0, downAt = 0, lastX = 0, lastY = 0, pinchDist = 0;

  function onDown(e) {
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (primary === null) {
      primary = e.pointerId; moved = 0; downAt = performance.now();
      lastX = e.clientX; lastY = e.clientY;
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
    state.lookDX += dx; state.lookDY += dy;
  }
  function onUp(e) {
    if (!pointers[e.pointerId]) return;
    delete pointers[e.pointerId];
    if (e.pointerId === primary) {
      primary = null;
      if (moved < 12 && performance.now() - downAt < 400 && e.type === 'pointerup') state.tap = { x: e.clientX, y: e.clientY };
    }
    if (Object.keys(pointers).length < 2) pinchDist = 0;
  }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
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
