// Etiquetas flotantes sobre los objetos (3D → 2D): nombre, función y valor actual.
import * as THREE from 'three';
import { LEAVES } from './model.js';
import { FEATURES } from './features.js';
import { T } from './i18n/index.js';
import { $ } from './util.js';

export const LABELS = T.labels;

/** Texto del valor actual de un objeto (etiqueta flotante y chips del ventanal). */
export function labelValue(id, store) {
  const v = T.labelValue[id] ?? T.labelValue.paper;
  if (FEATURES[id]) return v(store.S[id]);
  if (id === 'tree') return v(store.discovered.size, LEAVES.length);
  return v;
}

/** @param {{ interact: object[], camera: THREE.Camera, store: object }} deps */
export function createLabels({ interact, camera, store }) {
  const els = {};
  const proj = new THREE.Vector3();
  const host = $('labels');
  for (const it of interact) {
    const el = document.createElement('div');
    el.className = 'olabel';
    el.style.setProperty('--c', it.color);
    el.innerHTML = '<i></i><span><b></b><em></em><strong></strong></span>';
    el.querySelector('b').textContent = LABELS[it.id][0];
    el.querySelector('em').textContent = LABELS[it.id][1];
    host.appendChild(el);
    el._s = el.querySelector('strong'); el._t = ''; el._o = -1;
    els[it.id] = el;
  }

  /**
   * Cada fotograma. show: se pueden ver; isHot(id): resaltada; isHidden(id): oculta (la parada guiada).
   */
  function update(show, isHot, isHidden) {
    for (const it of interact) {
      const el = els[it.id];
      proj.copy(it.anchor).project(camera);
      const dist = camera.position.distanceTo(it.anchor);
      const vis = show && proj.z < 1 && Math.abs(proj.x) < 1.2 && Math.abs(proj.y) < 1.2 && dist < 16 && !isHidden(it.id);
      if (!vis) { if (el._o !== 0) { el._o = 0; el.style.opacity = 0; } continue; }
      const x = (proj.x * 0.5 + 0.5) * innerWidth, y = (-proj.y * 0.5 + 0.5) * innerHeight;
      const s = Math.max(0.65, Math.min(1.1, 6 / dist)) * (innerWidth < 720 ? 0.8 : 1);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${s.toFixed(3)})`;
      const o = Math.round(Math.min(1, (16 - dist) / 4) * 50) / 50;
      if (o !== el._o) { el._o = o; el.style.opacity = o; }
      const hot = isHot(it.id);
      if (hot !== el._h) { el._h = hot; el.classList.toggle('hot', hot); }
      const t = labelValue(it.id, store);
      if (t !== el._t) { el._t = t; el._s.textContent = t; }
    }
  }

  return { update };
}
