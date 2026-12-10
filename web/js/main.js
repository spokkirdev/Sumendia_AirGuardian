// Air Guardian · punto de entrada.
// 1. Pinta el periódico (solo necesita los datos, no WebGL).
// 2. Si el equipo tiene WebGL, carga el laboratorio 3D (app.js) en segundo plano mientras se lee.
//    Si no lo tiene, boot.js lo explica y el periódico sigue siendo usable.
// 3. En la versión compilada (tools/build.py), registra el service worker para funcionar sin conexión.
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

// Sin conexión: solo en la versión compilada (lleva <meta name="ag-build">) y en contexto seguro
// (https o localhost). En desarrollo no, para no servir archivos viejos desde la caché.
if (document.querySelector('meta[name="ag-build"]') && 'serviceWorker' in navigator && globalThis.isSecureContext) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch((err) => console.warn('Sin modo sin conexión:', err));
  });
}
