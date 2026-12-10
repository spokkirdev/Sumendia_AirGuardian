// Utilidades de three.js compartidas por la ciudad, el laboratorio y la crisis: fusión de geometrías
// (menos llamadas de dibujo) y texturas de degradado dibujadas en canvas (puntos, sombras, haces).
import * as THREE from 'three';

/**
 * Une varias geometrías en una sola (no indexada). Los atributos que le falten a una geometría se
 * quedan a cero. attrs: atributos a copiar ('uv' tiene 2 componentes; el resto, 3).
 */
export function mergeGeometries(geos, attrs = ['position', 'normal', 'uv']) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const total = parts.reduce((s, g) => s + g.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const name of attrs) {
    const size = name === 'uv' ? 2 : 3;
    const arr = new Float32Array(total * size);
    let o = 0;
    for (const g of parts) {
      const a = g.attributes[name];
      if (a) arr.set(a.array, o);
      o += g.attributes.position.count * size;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return out;
}

function gradientTexture(w, h, gradient, stops) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  const g = gradient(x);
  for (const [at, color] of stops) g.addColorStop(at, color);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  return new THREE.CanvasTexture(c);
}

/** Degradado radial cuadrado (size × size) desde el centro; inner = radio donde empieza. */
export const radialTexture = (size, stops, inner = 0) =>
  gradientTexture(size, size, (x) => x.createRadialGradient(size / 2, size / 2, inner, size / 2, size / 2, size / 2), stops);

/** Degradado vertical (de arriba abajo) en un lienzo w × h. */
export const linearTexture = (w, h, stops) => gradientTexture(w, h, (x) => x.createLinearGradient(0, 0, 0, h), stops);
