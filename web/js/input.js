// Entrada: teclado, ratón (con y sin pointer lock), táctil (mirar arrastrando y joystick) y rueda.
// Traduce los eventos a intenciones (mirar, caminar, usar, paso guiado) y se las pasa a app.js por
// callbacks; no conoce la escena ni la interfaz.
import * as THREE from 'three';
import { $ } from './util.js';
import { touch } from './touch.js';

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'];
const SENS_LOCK = 0.0022, SENS_DRAG = 0.0034, SENS_TOUCH = 0.006; // rad/px
const NONE = { x: 0, z: 0, speed: 0, run: false };

/**
 * @param {{ canvas: HTMLCanvasElement, rig: object, state: () => object, on: object }} deps
 *   state() → { inLab, mode, crisis, panelOpen, zoomOpen } (lo que bloquea o cambia cada entrada)
 *   on.escape(), on.step(±1) (modo guiado), on.use() (tecla E), on.click() (clic/toque en la escena),
 *   on.wheel(dir) → true si se ha usado.
 */
export function createInput({ canvas, rig, state, on }) {
  const keys = new Set();
  let locked = false, skipMoves = 0, wasLocked = false, drag = null;
  const mouse = new THREE.Vector2(0, 0);

  // ------------------------------------------------------------ pointer lock
  const exitLock = () => { if (document.pointerLockElement) document.exitPointerLock(); };
  function requestLock() {
    if (touch.on || state().mode !== 'free' || !canvas.requestPointerLock || locked) return;
    const plain = () => { try { const q = canvas.requestPointerLock(); if (q?.catch) q.catch(() => {}); } catch { /* sigue el modo arrastre */ } };
    try {
      // movimiento "en bruto" (sin aceleración del sistema) donde el navegador lo permite
      const p = canvas.requestPointerLock({ unadjustedMovement: true });
      if (p?.catch) p.catch(plain);
    } catch { plain(); }
  }
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    document.body.classList.toggle('locked', locked);
    if (locked) { skipMoves = 2; rig.cancelTween(); } else keys.clear();
  });
  document.addEventListener('pointerlockerror', () => { locked = false; });

  const look = (dx, dy, k) => { if (!state().crisis) rig.look(dx, dy, k); };

  // ------------------------------------------------------------ teclado
  addEventListener('keydown', (e) => {
    const st = state();
    // Esc primero: la tarjeta pone el foco en su deslizador y Esc debe cerrarla igualmente
    if (e.code === 'Escape') { if (!st.crisis) on.escape(); return; }
    // con el foco en un deslizador, las flechas lo mueven (salvo WASD, que siguen caminando)
    if (e.target.tagName === 'INPUT' && e.target.type === 'range' && !['KeyW', 'KeyS', 'KeyA', 'KeyD'].includes(e.code)) return;
    if (!st.inLab || st.zoomOpen || st.crisis) return;
    if (st.mode === 'guided') {
      if (e.code === 'ArrowLeft') { e.preventDefault(); on.step(-1); }
      if (e.code === 'ArrowRight') { e.preventDefault(); on.step(1); }
      return;
    }
    if (st.panelOpen) return;
    if (e.code === 'KeyE') { on.use(); return; }
    if (MOVE_KEYS.includes(e.code)) { keys.add(e.code); e.preventDefault(); }
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  // ------------------------------------------------------------ ratón y táctil sobre la escena
  canvas.addEventListener('pointerdown', (e) => {
    if (drag && drag.id !== e.pointerId) return; // un segundo dedo no roba la mirada
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, touch: e.pointerType !== 'mouse' };
    mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    if (!locked) canvas.setPointerCapture(e.pointerId);
  });
  // Con el ratón capturado, el giro viene de movementX/Y. Se descartan los primeros eventos tras
  // capturar y los saltos absurdos (algunos navegadores envían un pico al bloquear).
  document.addEventListener('mousemove', (e) => {
    if (!locked) return;
    if (skipMoves > 0) { skipMoves--; return; }
    if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
    look(e.movementX, e.movementY, SENS_LOCK);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (locked) return;
    if (drag && drag.id !== e.pointerId) return;
    mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX; drag.y = e.clientY;
    // Ratón: misma dirección que con el ratón capturado (no hay que "reaprender" al pasar de uno a
    // otro). Táctil: se arrastra el mundo, como en un mapa.
    if (drag.touch) look(-dx, -dy, SENS_TOUCH); else look(dx, dy, SENS_DRAG);
  });
  canvas.addEventListener('pointercancel', (e) => { if (drag && drag.id === e.pointerId) drag = null; });
  canvas.addEventListener('pointerup', (e) => {
    if (drag && drag.id !== e.pointerId) return;
    const click = drag && drag.moved < (drag.touch ? 12 : 6);
    drag = null;
    const st = state();
    if (click && st.inLab && !st.crisis) on.click();
  });
  canvas.addEventListener('wheel', (e) => {
    if (on.wheel(e.deltaY < 0 ? 1 : -1)) e.preventDefault();
  }, { passive: false });

  // ------------------------------------------------------------ joystick táctil (modo inmersivo)
  const stickEl = $('stick'), knob = stickEl.querySelector('i');
  const stick = { id: null, x: 0, y: 0, cx: 0, cy: 0, r: 1 };
  function moveStick(e) {
    let dx = (e.clientX - stick.cx) / stick.r, dy = (e.clientY - stick.cy) / stick.r;
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    stick.x = dx; stick.y = dy;
    knob.style.transform = `translate(${dx * stick.r * 0.55}px, ${dy * stick.r * 0.55}px)`;
  }
  stickEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    stickEl.setPointerCapture(e.pointerId);
    const r = stickEl.getBoundingClientRect();
    Object.assign(stick, { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2, r: r.width / 2 });
    moveStick(e); stickEl.classList.add('on');
    if (rig.busy) rig.cancelTween();
  });
  stickEl.addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) moveStick(e); });
  function endStick(e) {
    if (e.pointerId !== stick.id) return;
    stick.id = null; stick.x = stick.y = 0;
    knob.style.transform = ''; stickEl.classList.remove('on');
  }
  stickEl.addEventListener('pointerup', endStick);
  stickEl.addEventListener('pointercancel', endStick);

  return {
    mouse,
    get locked() { return locked; },
    get dragging() { return !!drag; },
    requestLock,
    exitLock,
    /** Suelta el ratón para abrir un panel y recuerda si estaba capturado. */
    suspendLock() { wasLocked = wasLocked || locked; exitLock(); },
    /** Al cerrar con un gesto del usuario, vuelve a capturarlo sin un clic extra. */
    resumeLock() { if (wasLocked) requestLock(); wasLocked = false; },
    forgetLock() { wasLocked = false; },
    get wasLocked() { return wasLocked; },
    /** Suelta todas las teclas (cambio de modo, periódico, crisis). */
    reset() { keys.clear(); },
    /**
     * Ejes de movimiento de este fotograma: teclado (con Shift para correr) o, si no se pulsa nada,
     * el joystick (la inclinación marca la velocidad; al fondo, casi como correr).
     */
    axes(enabled) {
      if (!enabled) return NONE;
      const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');
      const x = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const z = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      if (x || z) return { x, z, speed: shift ? 5.4 : 3.1, run: shift };
      const m = Math.min(1, Math.hypot(stick.x, stick.y));
      if (stick.id !== null && m > 0.12) return { x: stick.x, z: -stick.y, speed: 1.2 + 3.4 * m, run: m > 0.92 };
      return { x: 0, z: 0, speed: 0, run: shift };
    },
  };
}
