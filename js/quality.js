// Calidad gráfica adaptable: la misma web en un ordenador potente, un portátil modesto o un móvil.
//
// 1. Al arrancar se elige un nivel (alta, media o baja) según el equipo: GPU, memoria, núcleos y
//    si es un móvil. La elección manual del usuario (menú ⚙) se guarda en localStorage y manda.
// 2. En modo automático, un regulador mide los FPS reales en el laboratorio: si no llegan, baja
//    primero la resolución interna y después el nivel; si sobran, la recupera.
// 3. Los demás módulos leen `Q` (resolución, posprocesado, partículas, luces de acento…) en cada
//    fotograma, así que los cambios se aplican en marcha. La única decisión de arranque es el tipo
//    de material (`lit`): en nivel bajo se usa Lambert, mucho más barato que el PBR estándar.
import * as THREE from 'three';

export const PRESETS = {
  high: {
    name: 'Alta', maxDpr: 1.75, minScale: 0.7, post: true, bloom: true, bloomScale: 1, silScale: 1,
    accent: true, particles: 1, cars: 1, fx: 1, hazeLayers: 6, boardsEvery: 0.16, blur: true, fpsCap: 0,
  },
  medium: {
    name: 'Media', maxDpr: 1.25, minScale: 0.65, post: true, bloom: true, bloomScale: 0.6, silScale: 0.5,
    accent: true, particles: 0.6, cars: 0.7, fx: 0.7, hazeLayers: 4, boardsEvery: 0.25, blur: false, fpsCap: 60,
  },
  low: {
    name: 'Baja', maxDpr: 1, minScale: 0.55, post: false, bloom: false, bloomScale: 0.5, silScale: 0.5,
    accent: false, particles: 0.32, cars: 0.4, fx: 0.45, hazeLayers: 3, boardsEvery: 0.4, blur: false, fpsCap: 60,
  },
};
const ORDER = ['low', 'medium', 'high'];
const KEY = 'ag-quality';

/** Lee la GPU con un contexto temporal (antes de crear el renderer, para decidir el antialias).
 *  boot.js ya lo hace al arrancar: se reutiliza su resultado para no crear un segundo contexto. */
function gpuInfo() {
  const boot = globalThis.AG_BOOT;
  if (boot && typeof boot.gpu === 'string') return { gpu: boot.gpu, ok: boot.webgl };
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return { gpu: '', ok: false };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { gpu, ok: true };
  } catch { return { gpu: '', ok: false }; }
}

const ua = navigator.userAgent;
export const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

function detect() {
  const { gpu } = gpuInfo();
  const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 4;
  const software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu);
  let tier;
  if (software || mem <= 2 || cores <= 2) tier = 'low';
  else if (IS_MOBILE) tier = (mem <= 4 || /mali-?(4|t|g[57]\d\b)|adreno[^0-9]*[2-5]\d\d|powervr|videocore/i.test(gpu)) ? 'low' : 'medium';
  else if (/intel|iris|uhd|hd graphics|radeon\(tm\) graphics|radeon graphics|vega \d\b/i.test(gpu)) tier = 'medium';
  else tier = 'high';
  return { tier, gpu, software };
}

const saved = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
const det = detect();
/** 'auto' o un nivel fijo elegido por el usuario. */
let choice = saved && (saved === 'auto' || PRESETS[saved]) ? saved : 'auto';
const startTier = choice === 'auto' ? det.tier : choice;

/** Ajustes vigentes (mutables). `scale` = fracción de la resolución máxima del nivel. */
export const Q = {
  tier: startTier, scale: 1, fps: 0, gpu: det.gpu,
  lambert: startTier === 'low',                        // decidido al arrancar (materiales)
  antialias: startTier === 'low' && !det.software,     // decidido al arrancar (contexto WebGL)
  ...PRESETS[startTier],
};

const listeners = new Set();
export const onQualityChange = (fn) => listeners.add(fn);
const emit = (why) => listeners.forEach((fn) => fn(why));

function setTier(t, why = 'tier') {
  Object.assign(Q, PRESETS[t], { tier: t });
  Q.scale = 1;
  resetWindow(2.5);
  emit(why);
}
export function getChoice() { return choice; }
export function setChoice(c) {
  choice = c;
  try { localStorage.setItem(KEY, c); } catch { /* modo privado: no se recuerda */ }
  setTier(c === 'auto' ? det.tier : c, 'choice');
}
/** Píxeles por píxel CSS con los que se renderiza ahora mismo. */
export function pixelRatio() {
  return Math.max(0.5, Math.min(devicePixelRatio || 1, Q.maxDpr) * Q.scale);
}

// ---------------------------------------------------------------- regulador de FPS (solo en automático)
let acc = 0, frames = 0, worst = 0, grace = 3, good = 0, downgraded = false;
function resetWindow(g = 1.5) { acc = 0; frames = 0; worst = 0; grace = g; }
/** Llamar una vez por fotograma renderizado del laboratorio con su duración real (s). */
export function sampleFrame(dt) {
  if (grace > 0) { grace -= dt; return; }
  if (dt > 0.25) { resetWindow(0.5); return; } // pestaña oculta, compilación de shaders…
  acc += dt; frames++; worst = Math.max(worst, dt);
  if (acc < 1.6) return;
  const fps = frames / acc;
  Q.fps = fps;
  resetWindow(0);
  if (choice !== 'auto') return;
  const target = Q.fpsCap || 60;
  if (fps < Math.min(42, target * 0.7)) {
    good = 0;
    if (Q.scale > Q.minScale + 0.01) { Q.scale = Math.max(Q.minScale, Q.scale - (fps < 25 ? 0.2 : 0.12)); grace = 0.6; emit('scale'); }
    else if (Q.tier !== 'low') { downgraded = true; setTier(ORDER[ORDER.indexOf(Q.tier) - 1], 'auto-down'); }
  } else if (fps > target * 0.93) {
    good++;
    if (Q.scale < 1 && good >= 2) { Q.scale = Math.min(1, Q.scale + 0.1); good = 0; grace = 0.6; emit('scale'); }
    // subir de nivel solo si nunca se ha bajado y el equipo va sobrado durante un buen rato
    else if (Q.scale >= 1 && good >= 6 && !downgraded && Q.tier !== 'high' && !Q.lambert) { good = 0; setTier(ORDER[ORDER.indexOf(Q.tier) + 1], 'auto-up'); }
  } else good = 0;
}

// ---------------------------------------------------------------- materiales
/** Material iluminado: PBR estándar o Lambert (nivel bajo). Acepta las mismas opciones. */
export function lit(o = {}) {
  if (!Q.lambert) return new THREE.MeshStandardMaterial(o);
  const { roughness, metalness, ...rest } = o; // Lambert no tiene rugosidad ni metal
  return new THREE.MeshLambertMaterial(rest);
}
