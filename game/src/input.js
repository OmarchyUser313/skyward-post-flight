// Keyboard, pointer and wheel input. The keyboard holds a set of pressed codes; the mouse can
// drag to steer (bank and pitch), the wheel trims the throttle, and on-screen buttons are hit-
// tested by the game loop through clickAt(). Key state is read every frame by the flight model.

const KEY_BINDINGS = {
  throttleUp: ['KeyW', 'ShiftLeft', 'ShiftRight'],
  throttleDown: ['KeyS', 'ControlLeft', 'ControlRight'],
  rollLeft: ['KeyA', 'ArrowLeft'],
  rollRight: ['KeyD', 'ArrowRight'],
  pitchUp: ['ArrowDown'],     // stick back: nose up
  pitchDown: ['ArrowUp'],     // stick forward: nose down
  brake: ['Space'],
  view: ['KeyV'],
  pause: ['KeyP', 'Escape'],
  mute: ['KeyM'],
  confirm: ['Enter', 'NumpadEnter'],
  retry: ['KeyR'],
  help: ['KeyH'],
};

const PREVENT_DEFAULT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight']);

export function createInput(canvas) {
  const pressed = new Set();
  const taps = new Set();
  const mouse = { x: 0, y: 0, down: false, dragging: false, lastX: 0, lastY: 0, dragX: 0, dragY: 0, wheel: 0 };
  const drag = { x: 0, y: 0 };

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if (PREVENT_DEFAULT.has(event.code)) event.preventDefault();
      return;
    }
    if (PREVENT_DEFAULT.has(event.code)) event.preventDefault();
    pressed.add(event.code);
    taps.add(event.code);
  });

  window.addEventListener('keyup', (event) => {
    pressed.delete(event.code);
  });

  window.addEventListener('blur', () => {
    pressed.clear();
    mouse.down = false;
    mouse.dragging = false;
  });

  function toCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.clientWidth,
      y: ((event.clientY - rect.top) / rect.height) * canvas.clientHeight,
    };
  }

  canvas.addEventListener('pointerdown', (event) => {
    const p = toCanvas(event);
    mouse.x = p.x; mouse.y = p.y;
    mouse.down = true;
    mouse.dragging = true;
    mouse.lastX = p.x; mouse.lastY = p.y;
    mouse.dragX = 0; mouse.dragY = 0;
    try { canvas.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
  });

  canvas.addEventListener('pointermove', (event) => {
    const p = toCanvas(event);
    mouse.x = p.x; mouse.y = p.y;
    if (mouse.down && mouse.dragging) {
      const dx = p.x - mouse.lastX;
      const dy = p.y - mouse.lastY;
      mouse.lastX = p.x; mouse.lastY = p.y;
      mouse.dragX += dx; mouse.dragY += dy;
      // A drag steers like a stick: right = bank right, back = nose up. The sum decays each
      // frame so the stick recentres itself when the hand stops.
      drag.x = clamp(drag.x + dx * 0.012, -1, 1);
      drag.y = clamp(drag.y + dy * 0.012, -1, 1);
    }
  });

  function endPointer(event) {
    const p = toCanvas(event);
    mouse.x = p.x; mouse.y = p.y;
    mouse.down = false;
    mouse.dragging = false;
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    mouse.wheel += Math.sign(event.deltaY);
  }, { passive: false });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  function isDown(action) {
    const codes = KEY_BINDINGS[action];
    for (const code of codes) if (pressed.has(code)) return true;
    return false;
  }

  function wasTapped(action) {
    const codes = KEY_BINDINGS[action];
    for (const code of codes) if (taps.has(code)) return true;
    return false;
  }

  function consumeTaps() {
    taps.clear();
  }

  function endFrame(dt) {
    // Decay the drag stick so the aircraft settles when the mouse stops moving.
    const decay = Math.exp(-dt * 5.5);
    drag.x *= decay;
    drag.y *= decay;
    if (Math.abs(drag.x) < 0.002) drag.x = 0;
    if (Math.abs(drag.y) < 0.002) drag.y = 0;
  }

  return {
    mouse, drag, isDown, wasTapped, consumeTaps, endFrame,
    takeWheel() { const w = mouse.wheel; mouse.wheel = 0; return w; },
    axis(neg, pos) {
      let value = 0;
      if (isDown(neg)) value -= 1;
      if (isDown(pos)) value += 1;
      return value;
    },
    clear() { pressed.clear(); taps.clear(); },
  };
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
