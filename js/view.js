// Render: renderer WebGL, escena, cámara, posprocesado (silueta + bloom), tamaño de la ventana,
// calidad aplicada y pérdida/recuperación del contexto WebGL.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SilhouettePass } from './fx.js';
import { Q, pixelRatio } from './quality.js';
import { $ } from './util.js';

/** @param {HTMLCanvasElement} canvas @param {{ onRestored: () => void }} hooks */
export function createView(canvas, { onRestored }) {
  // Sin antialias del contexto salvo en calidad baja: con posprocesado se dibuja en un render target
  // (que no lo usa), así que solo gastaría memoria.
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.antialias, powerPreference: 'high-performance' });
  } catch (err) {
    err.agKind = 'webgl'; // boot.js muestra el aviso de equipo sin WebGL (el periódico sigue funcionando)
    throw err;
  }
  // Pérdida del contexto (suspensión, cambio de GPU, controlador reiniciado): se pausa el dibujo y se
  // avisa. three.js vuelve a subir geometrías, texturas y shaders cuando el contexto vuelve.
  let lost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); // permite que el navegador intente restaurarlo
    lost = true;
    $('glLost').hidden = false;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    $('glLost').hidden = true;
    onRestored();
  });
  $('glReload').addEventListener('click', () => location.reload());

  renderer.setPixelRatio(pixelRatio());
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 4000);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const silhouette = new SilhouettePass(scene, camera);
  composer.addPass(silhouette);
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.5, 0.45, 0.95);
  // el bloom trabaja a una fracción de la resolución según la calidad (Q.bloomScale)
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSetSize(Math.max(2, Math.round(w * Q.bloomScale)), Math.max(2, Math.round(h * Q.bloomScale)));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const view = {
    renderer, scene, camera, composer, silhouette, bloom,
    baseFov: 68,
    get lost() { return lost; },
    /** Ajusta resolución, aspecto y FOV (más abierto en vertical). */
    resize() {
      const w = innerWidth, h = innerHeight, pr = pixelRatio();
      renderer.setPixelRatio(pr); composer.setPixelRatio(pr);
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      camera.aspect = w / h;
      view.baseFov = w / h < 0.9 ? 80 : 68;
      camera.fov = view.baseFov;
      camera.updateProjectionMatrix();
    },
    /** Aplica el nivel de calidad actual (Q) a la silueta, el bloom, la interfaz y la resolución. */
    applyQuality() {
      silhouette.scale = Q.silScale;
      bloom.enabled = Q.bloom;
      document.body.classList.toggle('lowfx', !Q.blur);
      view.resize();
    },
    /** Dibuja: con posprocesado o, en calidad baja, directo. */
    render() {
      if (Q.post) composer.render(); else renderer.render(scene, camera);
    },
    /** Compila los shaders por adelantado (evita el tirón al entrar). Resuelve como mucho en 4 s. */
    warmUp() {
      const job = renderer.extensions.has('KHR_parallel_shader_compile')
        ? renderer.compileAsync(scene, camera).catch(() => {})
        : new Promise((r) => setTimeout(() => { try { renderer.compile(scene, camera); } catch { /* se compilará al dibujar */ } r(); }, 50));
      return Promise.race([job, new Promise((r) => setTimeout(r, 4000))]);
    },
  };
  return view;
}
