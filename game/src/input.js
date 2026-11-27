// Keyboard and mouse input. Held keys give a steering direction; one-shot
// presses (start, restart, pause) are queued as bit flags and taken once by
// the loop, so a press between two frames is never lost and never counted
// twice. Dragging with the mouse steers too: the pointer's offset from the
// centre of the screen banks and pitches the plane.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const PITCH_UP = new Set(['ArrowUp', 'KeyW']);
const PITCH_DOWN = new Set(['ArrowDown', 'KeyS']);
const ROLL_LEFT = new Set(['ArrowLeft', 'KeyA']);
const ROLL_RIGHT = new Set(['ArrowRight', 'KeyD']);
const THROTTLE_UP = new Set(['ShiftLeft', 'ShiftRight', 'KeyE']);
const THROTTLE_DOWN = new Set(['ControlLeft', 'ControlRight', 'KeyQ']);
const BRAKE = new Set(['KeyB']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);

export function createInput(target) {
  const held = new Set();
  let actions = 0;
  let mouseSteer = false;
  let mouseX = 0;
  let mouseY = 0;

  function hasAny(set) {
    for (const code of set) if (held.has(code)) return true;
    return false;
  }

  window.addEventListener('keydown', (event) => {
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (
      PITCH_UP.has(event.code) || PITCH_DOWN.has(event.code) ||
      ROLL_LEFT.has(event.code) || ROLL_RIGHT.has(event.code) ||
      THROTTLE_UP.has(event.code) || THROTTLE_DOWN.has(event.code) ||
      BRAKE.has(event.code)
    ) {
      held.add(event.code);
    } else {
      return;
    }
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.clear();
    mouseSteer = false;
  });

  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    mouseSteer = true;
    mouseX = event.clientX;
    mouseY = event.clientY;
  });
  window.addEventListener('pointermove', (event) => {
    if (!mouseSteer) return;
    mouseX = event.clientX;
    mouseY = event.clientY;
  });
  window.addEventListener('pointerup', () => {
    mouseSteer = false;
  });

  return {
    /** Steering for this frame: pitch -1..1 (up positive), roll -1..1, throttle change, brake. */
    controls() {
      let pitch = (hasAny(PITCH_UP) ? 1 : 0) - (hasAny(PITCH_DOWN) ? 1 : 0);
      let roll = (hasAny(ROLL_RIGHT) ? 1 : 0) - (hasAny(ROLL_LEFT) ? 1 : 0);
      if (mouseSteer) {
        const nx = (mouseX / window.innerWidth - 0.5) * 2;
        const ny = (mouseY / window.innerHeight - 0.5) * 2;
        roll = Math.max(-1, Math.min(1, nx * 1.4));
        pitch = Math.max(-1, Math.min(1, -ny * 1.2));
      }
      const throttle = (hasAny(THROTTLE_UP) ? 1 : 0) - (hasAny(THROTTLE_DOWN) ? 1 : 0);
      return { pitch, roll, throttle, brake: hasAny(BRAKE) };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
