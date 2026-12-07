// Keyboard + mouse. Tombol arah yang ditahan memberi vektor gerak; tekanan sekali
// (tembak, oper, jeda, mulai, main lagi) diantre sebagai bit flag dan diambil sekali
// oleh loop, supaya tekanan di antara dua frame tidak hilang dan tidak terhitung dua kali.
import { FIELD } from './config.js';

export const ACTION_SHOOT = 1;
export const ACTION_PASS = 2;
export const ACTION_PAUSE = 4;
export const ACTION_RESTART = 8;
export const ACTION_CONFIRM = 16;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const SHOOT = new Set(['Space']);
const PASS = new Set(['KeyX']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);
const CONFIRM = new Set(['Enter']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);

export function createInput(target, toLogical) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let sprint = false;
  let actions = 0;
  let click = null;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (SPRINT.has(event.code)) sprint = true;
    else if (SHOOT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SHOOT;
    } else if (PASS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PASS;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (SPRINT.has(event.code)) sprint = false;
  });
  // Tombol yang dilepas saat tab tersembunyi tidak mengirim keyup: lepas semuanya saat blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
    sprint = false;
  });
  target.addEventListener('pointerdown', (event) => {
    const point = toLogical ? toLogical(event.clientX, event.clientY) : { x: FIELD.width / 2, y: FIELD.height / 2 };
    click = point;
    actions |= ACTION_PASS;
  });

  return {
    /** Vektor gerak ternormalisasi {x, y} dari tombol arah yang ditahan. */
    direction() {
      const x = (right ? 1 : 0) - (left ? 1 : 0);
      const y = (down ? 1 : 0) - (up ? 1 : 0);
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    sprintHeld() {
      return sprint;
    },
    /** Tekanan sekali sejak panggilan terakhir, sebagai bit ACTION_*. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Titik klik terakhir (koordinat logis lapangan), sekali ambil. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
  };
}
