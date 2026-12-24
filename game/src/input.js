// input.js — keyboard and mouse: WASD/arrows to walk, drag to orbit the
// camera, wheel to zoom, click the ground to drop a waypoint flag.
// One-shot key presses are queued so main.js can consume them per frame.

export function makeInput(canvas, hooks) {
  const keys = new Set();
  const pressed = new Set();
  const state = { keys, pressed, dragging: false, dragMoved: 0 };

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (!keys.has(k)) pressed.add(k);
    keys.add(k);
    hooks.onAnyKey?.();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  let lastX = 0, lastY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    state.dragging = true;
    state.dragMoved = 0;
    lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    hooks.onPointerDown?.(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!state.dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    state.dragMoved += Math.abs(dx) + Math.abs(dy);
    hooks.onDrag?.(dx, dy);
  });
  canvas.addEventListener('pointerup', (e) => {
    state.dragging = false;
    if (state.dragMoved < 6) hooks.onClick?.(e);
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    hooks.onZoom?.(Math.sign(e.deltaY));
  }, { passive: false });

  // Movement axes in camera space: forward is where the camera looks.
  state.axes = () => {
    let f = 0, r = 0;
    if (keys.has('w') || keys.has('arrowup')) f += 1;
    if (keys.has('s') || keys.has('arrowdown')) f -= 1;
    if (keys.has('d') || keys.has('arrowright')) r += 1;
    if (keys.has('a') || keys.has('arrowleft')) r -= 1;
    const len = Math.hypot(f, r) || 1;
    return { f: f / len, r: r / len, active: f !== 0 || r !== 0 };
  };
  state.sprinting = () => keys.has('shift');
  state.consume = (k) => {
    if (pressed.has(k)) { pressed.delete(k); return true; }
    return false;
  };
  state.endFrame = () => pressed.clear();
  return state;
}
