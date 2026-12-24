// input.js — keyboard and mouse: WASD/arrows to walk, drag to orbit the
// camera, wheel (or two-finger pinch) to zoom, click the ground to drop
// a waypoint flag. One-shot key presses are queued so main.js can
// consume them per frame; key auto-repeat never re-fires a one-shot.

export function makeInput(canvas, hooks) {
  const keys = new Set();
  const pressed = new Set();
  const state = { keys, pressed, dragging: false, dragMoved: 0 };
  const pointers = new Map();          // active pointers, for pinch zoom
  let pinchDist = 0;

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (!e.repeat && !keys.has(k)) pressed.add(k);
    keys.add(k);
    hooks.onAnyKey?.();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => { keys.clear(); pressed.clear(); });

  let lastX = 0, lastY = 0;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    state.dragging = true;
    state.dragMoved = 0;
    lastX = e.clientX; lastY = e.clientY;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
    canvas.setPointerCapture(e.pointerId);
    hooks.onPointerDown?.(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      // Pinch: spread zooms in, squeeze zooms out, in wheel-sized steps.
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (Math.abs(d - pinchDist) > 26) {
        hooks.onZoom?.(d > pinchDist ? -1 : 1);
        pinchDist = d;
        state.dragMoved = 99;          // a pinch is never a click
      }
      return;
    }
    if (!state.dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    state.dragMoved += Math.abs(dx) + Math.abs(dy);
    hooks.onDrag?.(dx, dy);
  });
  const release = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      state.dragging = false;
      if (state.dragMoved < 6) hooks.onClick?.(e);
    }
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) state.dragging = false;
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
