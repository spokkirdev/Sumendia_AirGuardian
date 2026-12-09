// Air Guardian · punto de entrada.
// 1. Pinta el periódico (solo necesita los datos, no WebGL).
// 2. Si el equipo tiene WebGL, carga el laboratorio 3D (app.js) en segundo plano mientras se lee.
//    Si no lo tiene, boot.js lo explica y el periódico sigue siendo usable.
import { $ } from './util.js';
import { renderNewspaper } from './newspaper.js';
import { initTouch } from './touch.js';

initTouch();
renderNewspaper();
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) $('paperStage').classList.add('spin');

const boot = globalThis.AG_BOOT;
let app = null;
if (boot && !boot.webgl) {
  boot.fatal('webgl');
} else {
  app = import('./app.js').catch((err) => {
    boot?.fatal(err?.agKind || 'load', err?.message);
    return null;
  });
}

document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
  app?.then((m) => m?.enterLab(b.dataset.mode));
}));
