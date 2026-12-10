// Modo guiado: paradas, flechas, puntos de progreso y encuadre de cada objeto en el hueco que deja
// la tarjeta. También encuadra los viajes de la barra «Ir a» y la vista de la crisis.
import * as THREE from 'three';
import { ROOM } from './lab.js';
import { EYE, aim } from './collision.js';
import { T } from './i18n/index.js';
import { $, clamp, esc } from './util.js';

// Paradas en el orden en que aparecen al girar a la derecha desde el ventanal.
export const STOPS = [
  { id: 'window', pos: [0, EYE, -0.6], at: [0, 2.6, -30], flat: true },
  { id: 'iws', pos: [2.45, 1.95, 1.55], at: [4.3, 2.15, -3.5] },
  { id: 'alarm', pos: [5.75, 1.95, -0.85], at: [ROOM.x1 - 0.75, 1.55, -2.9] },
  { id: 'board', pos: [4.3, 1.85, 1.4], at: [ROOM.x1, 2.4, 1.4] },
  { id: 'paper', pos: [0, 1.95, 3.35], at: [0, 1.25, 5.55] },
  { id: 'tree', pos: [-5.35, 1.85, 3.4], at: [ROOM.x0, 2.35, 3.4] },
  { id: 'hour', pos: [-5.0, 1.8, -2.0], at: [ROOM.x0, 2.55, -2.6] },
  { id: 'temp', pos: [-2.55, 1.85, 0.95], at: [-4.2, 1.8, -3.6] },
].map((s) => ({ ...s, name: T.stops[s.id] }));
// Vista del ventanal durante la crisis: algo desplazada para que el cartel de la ciudad no quede
// partido por el montante central.
export const CRISIS_VIEW = { id: 'window', pos: [1.5, EYE, -0.9], at: [1.5, 3.3, -30], flat: true };

// Centro (en coordenadas de cámara, -1…1) del hueco libre que deja la tarjeta: encima de ella si
// está abajo, o a su izquierda si es una hoja lateral (móvil en horizontal).
function freeArea() {
  const r = $('panel').querySelector('.panel-card').getBoundingClientRect();
  if (!r.height) return { x: 0, y: 0 };
  if (r.left > innerWidth * 0.35 && r.height > innerHeight * 0.55) return { x: clamp(r.left / innerWidth - 1, -0.6, 0), y: 0 };
  if (r.top <= 0) return { x: 0, y: 0 };
  const centerPx = r.top / 2 + 24;
  return { x: 0, y: clamp(1 - (2 * centerPx) / innerHeight, 0, 0.6) };
}

/** @param {{ camera: THREE.PerspectiveCamera, rig: object, panel: object, isGuided: () => boolean }} deps */
export function createGuide({ camera, rig, panel, isGuided }) {
  let gi = 0;
  const n = STOPS.length;

  /** Encuadra una parada (o cualquier {pos, at, flat}); en modo guiado, sobre la tarjeta. */
  function frame(st, instant = false) {
    let { yaw: ty, pitch: tp } = aim(st.pos, st.at);
    if (isGuided() && !st.flat) {
      const f = freeArea(), tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      tp -= Math.atan(f.y * tv);
      ty += Math.atan(f.x * tv * camera.aspect);
    }
    rig.startTween(new THREE.Vector3(...st.pos), ty, tp, instant);
  }
  function go(i) {
    gi = (i + n) % n;
    const st = STOPS[gi];
    panel.show(st.id);
    $('guidePrevName').textContent = STOPS[(gi - 1 + n) % n].name;
    $('guideNextName').textContent = STOPS[(gi + 1) % n].name;
    $('guideSteps').innerHTML = `${STOPS.map((s, k) => `<i class="${k === gi ? 'on' : ''}" title="${esc(s.name)}"></i>`).join('')}<span>${gi + 1} / ${n}</span>`;
    frame(st);
  }
  function goId(id) {
    const i = STOPS.findIndex((s) => s.id === id);
    if (i >= 0) go(i);
  }
  /** Parada más cercana a donde se mira (al pasar de inmersivo a guiado). */
  const fwd = new THREE.Vector3(), v = new THREE.Vector3();
  function nearest() {
    camera.getWorldDirection(fwd);
    let best = 0, bs = Infinity;
    STOPS.forEach((s, i) => {
      v.set(...s.at).sub(camera.position);
      const score = fwd.angleTo(v) + Math.min(v.length(), 30) * 0.03;
      if (score < bs) { bs = score; best = i; }
    });
    return best;
  }

  $('guidePrev').addEventListener('click', () => go(gi - 1));
  $('guideNext').addEventListener('click', () => go(gi + 1));
  $('windowBtn').addEventListener('click', () => go(0));

  return {
    go, goId, frame, nearest,
    step(d) { go(gi + d); },
    get index() { return gi; },
    get current() { return STOPS[gi]; },
    byId: (id) => STOPS.find((s) => s.id === id),
  };
}
