// Laboratorio low poly: sala, ventanal, mobiliario de laboratorio, luces y objetos interactivos.
//
// Rendimiento: todo el mobiliario estático se construye con piezas sencillas y al final se "hornea"
// (bake): las geometrías se fusionan por material, de modo que cientos de piezas acaban en unas
// pocas decenas de llamadas de dibujo. Solo los objetos interactivos y animados quedan sueltos.
import * as THREE from 'three';
import {
  makeClockFace, makeThermoScale, thermoY, makeGauge, makeLed, makeCorkboard, makeHoloTree,
  makeMonitor, makeWhiteboard, makePoster, makeExitSign, makeHazard, makeAlarmPlate,
} from './boards.js';
import { lit } from './quality.js';

export const ROOM = { x0: -9, x1: 9, z0: -6, z1: 7, h: 4.6 };

// Materiales únicos para lo interactivo (se animan por separado)…
const std = (color, o = {}) => lit({ color, roughness: 0.75, metalness: 0.05, flatShading: true, ...o });
// …y materiales compartidos para lo estático: mismo color → mismo material → una sola malla al hornear.
const MATS = new Map();
function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!MATS.has(key)) MATS.set(key, std(color, o));
  return MATS.get(key);
}
const glowBasic = (color) => mat(color, { emissive: color, emissiveIntensity: 1.4, roughness: 0.5 });

// Atajos de construcción (coordenadas locales del grupo g)
function box(g, m, w, h, d, x, y, z, ry = 0) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof m === 'string' ? mat(m) : m);
  o.position.set(x, y, z); o.rotation.y = ry; g.add(o); return o;
}
function cyl(g, m, rt, rb, h, seg, x, y, z) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), typeof m === 'string' ? mat(m) : m);
  o.position.set(x, y, z); g.add(o); return o;
}
function place(parent, x, z, ry = 0, y = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g); return g;
}

// Fusiona las mallas de `root` por material y devuelve un grupo con una malla por material.
function bake(root) {
  root.updateMatrixWorld(true);
  const byMat = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g);
    o.geometry.dispose();
  });
  const out = new THREE.Group();
  for (const [m, geos] of byMat) {
    const total = geos.reduce((s, g) => s + g.attributes.position.count, 0);
    const merged = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const arr = new Float32Array(total * size);
      let off = 0;
      for (const g of geos) {
        const a = g.attributes[name];
        if (a) arr.set(a.array, off);
        off += g.attributes.position.count * size;
      }
      merged.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    merged.computeBoundingSphere();
    geos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, m);
    mesh.matrixAutoUpdate = false;
    if (m.transparent) mesh.renderOrder = 1;
    out.add(mesh);
  }
  return out;
}

function floorTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d');
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const l = 214 + ((i + j) % 2) * 8 + Math.random() * 5;
    x.fillStyle = `rgb(${l - 6},${l - 2},${l + 2})`; x.fillRect(i * 128, j * 128, 128, 128);
  }
  x.strokeStyle = 'rgba(70,82,94,.35)'; x.lineWidth = 3;
  for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 128, 0); x.lineTo(i * 128, 512); x.stroke(); x.beginPath(); x.moveTo(0, i * 128); x.lineTo(512, i * 128); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 6.5); t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Sombra suave de contacto (sin sombras reales: una mancha difusa bajo cada mueble)
function shadowMaterial() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 8, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.42, depthWrite: false, color: '#000000' });
}

function glowRing(color) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  m.position.y = 0.02;
  return m;
}

// Paleta del laboratorio
const C = {
  body: '#e6ebee', door: '#d3dbe1', handle: '#7d8b96', top: '#34444f', plinth: '#26323b',
  teal: '#2b8a8a', steel: '#b9c4cc', dark: '#1c242b', amber: '#f3b23a', wood: '#7b5a3c',
};

export function buildLab(scene) {
  const lab = new THREE.Group();
  scene.add(lab);
  const ST = new THREE.Group(); // todo lo estático, se hornea al final
  const { x0, x1, z0, z1, h } = ROOM;
  const W = x1 - x0, D = z1 - z0;
  const shadowM = shadowMaterial();
  const shadow = (x, z, w, d, ry = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), shadowM);
    m.position.set(x, 0.012, z); m.rotation.y = ry; ST.add(m);
  };

  // ================================================================ sala
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), lit({ map: floorTexture(), roughness: 0.5, metalness: 0.05 }));
  floor.position.set(0, 0, (z0 + z1) / 2); lab.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2), mat('#d3dadf', { emissive: '#3a4148', emissiveIntensity: 1 }));
  ceil.position.set(0, h, (z0 + z1) / 2); ST.add(ceil);
  const wallM = mat('#bccad2', { flatShading: false, roughness: 0.95 });
  const mkWall = (w, px, pz, ry) => {
    const g = place(ST, px, pz, ry);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallM); m.position.y = h / 2; g.add(m);
    box(g, '#2f4858', w, 1.0, 0.06, 0, 0.5, 0.03);
    box(g, C.amber, w, 0.06, 0.1, 0, 1.03, 0.05);
    box(g, '#9fb0bb', w, 0.12, 0.08, 0, h - 0.06, 0.04); // moldura del techo
  };
  mkWall(D, x0, (z0 + z1) / 2, Math.PI / 2);
  mkWall(D, x1, (z0 + z1) / 2, -Math.PI / 2);
  mkWall(W, 0, z1, Math.PI);

  // ================================================================ ventanal
  const frameM = mat('#26323b', { metalness: 0.2, roughness: 0.75 });
  box(ST, frameM, W, 0.35, 0.5, 0, 0.175, z0 + 0.1);
  box(ST, frameM, W, 0.3, 0.4, 0, h - 0.15, z0);
  for (let i = 0; i <= 6; i++) box(ST, frameM, 0.12, h, 0.25, x0 + (i * W) / 6, h / 2, z0);
  box(ST, frameM, W, 0.08, 0.2, 0, 3.5, z0);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(W, h), new THREE.MeshBasicMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.06, depthWrite: false }));
  glass.position.set(0, h / 2, z0 - 0.02); lab.add(glass);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(W + 2, 56, 2), mat('#53606b'));
  tower.position.set(0, -28, z0 - 1); ST.add(tower);

  // ================================================================ techo: luminarias, rejillas y tira LED perimetral
  const panelM = new THREE.MeshBasicMaterial({ color: '#fff6e8', toneMapped: false });
  for (const pz of [-2.4, 3.6]) for (const px of [-5, 0, 5]) {
    box(ST, C.dark, 2.7, 0.08, 0.5, px, h - 0.04, pz);
    box(ST, panelM, 2.5, 0.03, 0.32, px, h - 0.09, pz);
  }
  for (const [px, pz] of [[-2.5, 0.6], [2.5, 0.6], [-6.5, 1], [6.5, 1]]) box(ST, '#aab6be', 0.7, 0.03, 0.7, px, h - 0.015, pz);
  const coveM = new THREE.MeshBasicMaterial({ color: '#ffd9a8', toneMapped: false });
  box(ST, coveM, 0.03, 0.03, D, x0 + 0.1, h - 0.14, (z0 + z1) / 2);
  box(ST, coveM, 0.03, 0.03, D, x1 - 0.1, h - 0.14, (z0 + z1) / 2);
  box(ST, coveM, W, 0.03, 0.03, 0, h - 0.14, z1 - 0.1);

  // ================================================================ luces
  // Base fría y tenue + cuatro puntos cálidos de techo + luz del ventanal (que sigue a la ciudad).
  const ambient = new THREE.AmbientLight('#dfe8f0', 0.2);
  lab.add(ambient);
  const ceilLights = []; // la simulación de crisis las tiñe de rojo (alarma) o de colores (fiesta)
  for (const [px, pz] of [[-4.6, -2.3], [4.6, -2.3], [-4.2, 3.9], [4.2, 3.9]]) {
    const l = new THREE.PointLight('#fff0dc', 5.2, 13.5, 1.6); l.position.set(px, h - 0.45, pz); lab.add(l); ceilLights.push(l);
  }
  // Luz que entra por el ventanal: su color e intensidad los fija main.js a partir del cielo
  // (es decir, de la hora y de la estimación de PM2.5). Apunta hacia el fondo de la sala.
  const windowLight = new THREE.DirectionalLight('#cfe3ff', 0.6);
  windowLight.position.set(0, 3.2, -14);
  windowLight.target.position.set(0, 0.6, 5);
  lab.add(windowLight, windowLight.target);

  // ================================================================ mobiliario
  // --- isla de laboratorio genérica: armarios, encimera de resina y tira LED a ras de suelo
  function island(px, pz, w, d) {
    const g = place(ST, px, pz);
    box(g, C.plinth, w - 0.12, 0.1, d - 0.12, 0, 0.05, 0);
    box(g, C.body, w, 0.8, d, 0, 0.5, 0);
    const n = Math.round(w / 0.6);
    for (let i = 0; i < n; i++) {
      const dx = -w / 2 + (i + 0.5) * (w / n);
      for (const s of [-1, 1]) {
        box(g, C.door, w / n - 0.04, 0.68, 0.02, dx, 0.5, s * (d / 2 + 0.01));
        box(g, C.handle, 0.16, 0.025, 0.03, dx, 0.8, s * (d / 2 + 0.03));
      }
    }
    box(g, C.top, w + 0.08, 0.06, d + 0.08, 0, 0.93, 0);
    const led = glowBasic('#5fe0ff');
    for (const s of [-1, 1]) box(g, led, w - 0.3, 0.02, 0.02, 0, 0.11, s * (d / 2 - 0.05));
    shadow(px, pz, w + 0.9, d + 0.9);
    return g;
  }
  // --- mueble adosado a pared (mismo estilo, sin puertas traseras)
  function counter(px, pz, w, d, ry = 0) {
    const g = place(ST, px, pz, ry);
    box(g, C.plinth, w - 0.1, 0.1, d - 0.1, 0, 0.05, 0.03);
    box(g, C.body, w, 0.8, d, 0, 0.5, 0);
    const n = Math.round(w / 0.6);
    for (let i = 0; i < n; i++) {
      const dx = -w / 2 + (i + 0.5) * (w / n);
      box(g, C.door, w / n - 0.04, 0.68, 0.02, dx, 0.5, -(d / 2 + 0.01));
      box(g, C.handle, 0.16, 0.025, 0.03, dx, 0.8, -(d / 2 + 0.03));
    }
    box(g, C.top, w + 0.04, 0.06, d + 0.04, 0, 0.93, 0);
    return g;
  }
  const TOP = 0.96;
  const glassM = mat('#cfeeff', { transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0 });
  const liquids = ['#4fd1c5', '#f6ad55', '#9f7aea', '#68d391', '#fc8181', '#63b3ed'];
  const liquidM = (i) => mat(liquids[i % liquids.length], { emissive: liquids[i % liquids.length], emissiveIntensity: 0.35 });
  function beaker(g, x, z, r, hh, i, y = TOP) {
    cyl(g, liquidM(i), r * 0.9, r * 0.9, hh * 0.55, 8, x, y + hh * 0.28, z);
    cyl(g, glassM, r, r, hh, 8, x, y + hh / 2, z);
  }
  function flask(g, x, z, s, i, y = TOP) {
    const liq = new THREE.Mesh(new THREE.ConeGeometry(0.085 * s, 0.1 * s, 7), liquidM(i)); liq.position.set(x, y + 0.05 * s, z); g.add(liq);
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.1 * s, 0.18 * s, 7), glassM); body.position.set(x, y + 0.09 * s, z); g.add(body);
    cyl(g, glassM, 0.025 * s, 0.025 * s, 0.1 * s, 6, x, y + 0.22 * s, z);
  }
  function bottle(g, x, y, z, col, s = 1) {
    cyl(g, col, 0.06 * s, 0.06 * s, 0.2 * s, 7, x, y + 0.1 * s, z);
    cyl(g, col, 0.025 * s, 0.04 * s, 0.06 * s, 6, x, y + 0.23 * s, z);
    cyl(g, C.dark, 0.028 * s, 0.028 * s, 0.03 * s, 6, x, y + 0.275 * s, z);
  }
  function microscope(g, x, z, ry = 0) {
    const m = place(g, x, z, ry, TOP);
    box(m, '#eef1f3', 0.26, 0.05, 0.34, 0, 0.025, 0);
    box(m, '#eef1f3', 0.08, 0.42, 0.1, 0, 0.25, -0.12);
    box(m, C.dark, 0.22, 0.025, 0.2, 0, 0.17, 0.03);
    cyl(m, C.dark, 0.04, 0.04, 0.16, 8, 0, 0.21, 0.03).rotation.z = Math.PI / 2;
    const head = box(m, '#eef1f3', 0.13, 0.11, 0.24, 0, 0.45, -0.03); head.rotation.x = -0.35;
    cyl(m, C.steel, 0.035, 0.035, 0.14, 8, 0, 0.35, 0.04);
    cyl(m, C.dark, 0.055, 0.055, 0.05, 8, 0, 0.29, 0.04);
    for (const s of [-1, 1]) { const e = cyl(m, C.dark, 0.022, 0.022, 0.12, 6, s * 0.035, 0.54, -0.13); e.rotation.x = -0.6; }
    box(m, C.teal, 0.085, 0.04, 0.105, 0, 0.12, -0.12);
  }
  function tubeRack(g, x, z) {
    const r = place(g, x, z, 0, TOP);
    box(r, C.steel, 0.42, 0.02, 0.12, 0, 0.02, 0);
    box(r, C.steel, 0.42, 0.02, 0.12, 0, 0.14, 0);
    for (const s of [-1, 1]) box(r, C.steel, 0.02, 0.16, 0.12, s * 0.2, 0.08, 0);
    for (let i = 0; i < 6; i++) {
      cyl(r, liquidM(i), 0.017, 0.017, 0.1, 6, -0.16 + i * 0.064, 0.08, 0);
      cyl(r, glassM, 0.02, 0.02, 0.2, 6, -0.16 + i * 0.064, 0.12, 0);
    }
  }
  function burner(g, x, z) {
    cyl(g, C.dark, 0.07, 0.08, 0.03, 8, x, TOP + 0.015, z);
    cyl(g, C.steel, 0.02, 0.02, 0.16, 6, x, TOP + 0.11, z);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.09, 6), mat('#4aa8ff', { emissive: '#3c8dff', emissiveIntensity: 2.2, transparent: true, opacity: 0.85 }));
    flame.position.set(x, TOP + 0.235, z); g.add(flame);
  }
  function centrifuge(g, x, z) {
    cyl(g, '#dfe5ea', 0.2, 0.22, 0.2, 10, x, TOP + 0.1, z);
    cyl(g, C.teal, 0.17, 0.17, 0.03, 10, x, TOP + 0.215, z);
    box(g, C.dark, 0.12, 0.05, 0.02, x, TOP + 0.1, z - 0.21);
  }
  function sink(g, x, z) {
    box(g, '#9aa8b2', 0.5, 0.012, 0.38, x, TOP + 0.002, z);
    box(g, '#5e6b75', 0.42, 0.01, 0.3, x, TOP + 0.009, z);
    cyl(g, C.steel, 0.018, 0.018, 0.36, 6, x, TOP + 0.18, z + 0.2);
    box(g, C.steel, 0.03, 0.03, 0.2, x, TOP + 0.36, z + 0.1);
  }
  function monitor(g, x, z, screenTex, w = 0.86, hh = 0.5) {
    const m = place(g, x, z, Math.PI, TOP);
    box(m, C.dark, 0.28, 0.02, 0.2, 0, 0.01, -0.04);
    box(m, C.dark, 0.05, 0.3, 0.04, 0, 0.16, -0.03);
    box(m, C.dark, w + 0.05, hh + 0.05, 0.04, 0, 0.32 + hh / 2, 0.02);
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: screenTex, color: '#d8e2e8', toneMapped: false }));
    sc.position.set(0, 0.32 + hh / 2, 0.045); m.add(sc);
    m.userData.screen = sc;
    return m;
  }
  function chair(px, pz, ry) {
    const c = place(ST, px, pz, ry);
    for (let i = 0; i < 5; i++) box(c, C.dark, 0.05, 0.04, 0.3, 0, 0.06, 0, (i / 5) * Math.PI * 2).geometry.translate(0, 0, 0.15);
    cyl(c, C.steel, 0.03, 0.03, 0.38, 6, 0, 0.27, 0);
    box(c, '#3a5566', 0.48, 0.08, 0.46, 0, 0.5, 0);
    box(c, '#3a5566', 0.46, 0.5, 0.07, 0, 0.84, -0.24);
    box(c, C.dark, 0.06, 0.3, 0.06, 0, 0.6, -0.24);
    shadow(px, pz, 0.8, 0.8);
  }
  function stool(px, pz) {
    const c = place(ST, px, pz);
    cyl(c, C.dark, 0.2, 0.24, 0.03, 8, 0, 0.02, 0);
    cyl(c, C.steel, 0.03, 0.03, 0.62, 6, 0, 0.33, 0);
    cyl(c, C.teal, 0.2, 0.18, 0.07, 8, 0, 0.67, 0);
    shadow(px, pz, 0.6, 0.6);
  }
  function plant(px, pz, s = 1) {
    const g = place(ST, px, pz);
    cyl(g, '#c4663b', 0.28 * s, 0.2 * s, 0.45 * s, 7, 0, 0.22 * s, 0);
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(new THREE.IcosahedronGeometry((0.38 - i * 0.07) * s, 0), mat(i % 2 ? '#3e8e5a' : '#2f7a4b'));
      f.position.set(Math.sin(i * 2.1) * 0.08 * s, (0.7 + i * 0.32) * s, Math.cos(i * 1.7) * 0.08 * s); g.add(f);
    }
    shadow(px, pz, 0.9 * s, 0.9 * s);
  }

  // --- Isla izquierda: química y microscopía (al fondo, lejos del ventanal)
  const IZ = 4.8, IW = 3.6, ID = 1.3;
  const L = island(-3.4, IZ, IW, ID);
  microscope(L, -1.25, -0.15, Math.PI);
  microscope(L, 0.95, 0.2, 0.25);
  tubeRack(L, -0.35, -0.3);
  [[-0.1, 0.25], [0.15, 0.3], [-0.45, 0.32]].forEach(([x, z], i) => beaker(L, x, z, 0.06 + i * 0.015, 0.16 + i * 0.05, i + 1));
  flask(L, 0.3, -0.3, 1.1, 4); flask(L, 0.55, -0.22, 0.9, 0);
  burner(L, 0.55, 0.3);
  centrifuge(L, 1.45, -0.25);
  sink(L, -0.75, 0.32);
  stool(-4.4, IZ - 1.05); stool(-2.4, IZ - 1.05);

  // --- Isla derecha: puesto de análisis con dos monitores vivos
  const R = island(3.4, IZ, IW, ID);
  const monA = makeMonitor('console'), monB = makeMonitor('curve');
  const monScreens = [monitor(R, -0.7, 0.2, monA.texture), monitor(R, 0.55, 0.25, monB.texture)].map((m) => m.userData.screen);
  box(R, '#2b3036', 0.46, 0.02, 0.15, -0.7, TOP + 0.01, -0.3);
  box(R, '#2b3036', 0.46, 0.02, 0.15, 0.55, TOP + 0.01, -0.28);
  box(R, '#2b3036', 0.06, 0.02, 0.1, -0.3, TOP + 0.01, -0.3);
  cyl(R, '#f3efe6', 0.045, 0.04, 0.1, 8, 1.15, TOP + 0.05, -0.2); // taza
  // portátil
  const lap = place(R, 1.35, 0.15, Math.PI + 0.3, TOP);
  box(lap, '#9aa8b2', 0.38, 0.02, 0.26, 0, 0.01, 0);
  const lid = box(lap, '#9aa8b2', 0.38, 0.25, 0.015, 0, 0.13, -0.13); lid.rotation.x = -0.25;
  const lapScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.21), mat('#2a9dff', { emissive: '#1d6fd1', emissiveIntensity: 1.1 }));
  lapScreen.position.set(0, 0.13, -0.12); lapScreen.rotation.x = -0.25; lap.add(lapScreen);
  // documentos
  box(R, '#f7f5ef', 0.24, 0.03, 0.32, -1.4, TOP + 0.015, -0.15, 0.2);
  box(R, '#f3b23a', 0.22, 0.01, 0.3, -1.4, TOP + 0.035, -0.15, 0.35);
  chair(2.7, IZ - 1.1, 0); chair(3.95, IZ - 1.1, 0.2);

  // --- Fondo izquierda: campana extractora sobre mueble adosado
  const HX = -7.1, HZ = z1 - 0.5, HW = 3.0, HD = 0.9;
  const hood = counter(HX, HZ, HW, HD);
  for (const s of [-1, 1]) box(hood, C.body, 0.1, 1.5, HD, s * (HW / 2 - 0.05), TOP + 0.75, 0);
  box(hood, C.body, HW, 0.5, HD, 0, TOP + 1.75, 0);
  box(hood, '#cfd8de', HW - 0.2, 1.5, 0.05, 0, TOP + 0.75, HD / 2 - 0.05);
  box(hood, new THREE.MeshBasicMaterial({ color: '#f2fbff', toneMapped: false }), HW - 0.3, 0.03, 0.12, 0, TOP + 1.47, 0.1);
  box(hood, C.teal, HW, 0.08, 0.04, 0, TOP + 1.62, -HD / 2 - 0.01);
  const sash = new THREE.Mesh(new THREE.PlaneGeometry(HW - 0.2, 0.85), mat('#bfe6ff', { transparent: true, opacity: 0.22, roughness: 0.05 }));
  sash.position.set(0, TOP + 1.05, -HD / 2 + 0.02); sash.rotation.y = Math.PI; hood.add(sash);
  box(hood, C.steel, HW - 0.2, 0.05, 0.05, 0, TOP + 0.62, -HD / 2 + 0.02);
  cyl(hood, '#aab6be', 0.22, 0.22, h - (TOP + 2.0), 8, 0.6, TOP + 2.0 + (h - TOP - 2.0) / 2, 0.05);
  for (let i = 0; i < 5; i++) bottle(hood, -1.0 + i * 0.42, TOP, 0.15, i % 2 ? '#7a4a22' : '#cfeeff', 0.9 + (i % 3) * 0.15);
  flask(hood, 0.35, -0.15, 1.2, 2);
  shadow(HX, HZ, HW + 0.6, HD + 0.6);

  // --- Fondo: estantería con frascos, archivadores y cajas
  const SX = -2.7, SW = 2.2;
  const shelf = place(ST, SX, z1 - 0.23);
  for (const s of [-1, 1]) box(shelf, C.wood, 0.05, 2.4, 0.42, s * (SW / 2), 1.2, 0);
  for (let i = 0; i < 5; i++) box(shelf, C.wood, SW, 0.04, 0.42, 0, 0.1 + i * 0.56, 0);
  const binders = ['#2f4858', '#f3b23a', '#c4663b', '#2b8a8a', '#e6ebee'];
  for (let i = 0; i < 9; i++) box(shelf, binders[i % 5], 0.09, 0.42, 0.3, -1.0 + i * 0.11, 0.33, -0.02);
  for (let i = 0; i < 6; i++) bottle(shelf, -0.95 + i * 0.36, 0.68, -0.05, i % 2 ? '#7a4a22' : '#e9f6ff', 1.1);
  box(shelf, '#c9a36b', 0.6, 0.32, 0.34, -0.6, 1.4, 0); box(shelf, '#b8925c', 0.5, 0.26, 0.34, 0.15, 1.37, 0);
  for (let i = 0; i < 5; i++) beaker(shelf, 0.55 + i * 0.12, -0.05, 0.045, 0.14, i, 1.24);
  for (let i = 0; i < 7; i++) box(shelf, binders[(i + 2) % 5], 0.1, 0.38, 0.28, -0.95 + i * 0.13, 1.99, -0.02);
  cyl(shelf, '#dfe5ea', 0.12, 0.12, 0.3, 8, 0.6, 1.94, 0);
  shadow(SX, z1 - 0.3, SW + 0.5, 0.9);

  // --- Puerta de entrada con cartel de salida
  const door = place(ST, 0, z1 - 0.04, Math.PI);
  box(door, C.plinth, 1.32, 0.1, 0.1, 0, 2.27, 0);
  for (const s of [-1, 1]) box(door, C.plinth, 0.1, 2.3, 0.1, s * 0.62, 1.15, 0);
  box(door, '#4f6b7c', 1.12, 2.2, 0.05, 0, 1.1, -0.01);
  box(door, '#9fc7e0', 0.36, 0.6, 0.06, -0.25, 1.55, -0.01);
  box(door, C.steel, 0.2, 0.04, 0.06, 0.4, 1.05, 0.04);
  const exitSign = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.06), [mat('#0f8a45'), mat('#0f8a45'), mat('#0f8a45'), mat('#0f8a45'),
    new THREE.MeshBasicMaterial({ map: makeExitSign(), toneMapped: false }), mat('#0f8a45')]);
  exitSign.position.set(0, 2.6, z1 - 0.08); exitSign.rotation.y = Math.PI; lab.add(exitSign);

  // --- Batas colgadas junto a la puerta
  const coats = place(ST, 1.35, z1 - 0.05, Math.PI);
  box(coats, C.wood, 0.8, 0.06, 0.04, 0, 1.95, 0);
  for (const s of [-1, 1]) {
    box(coats, '#f4f6f7', 0.34, 0.8, 0.12, s * 0.2, 1.42, 0.07);
    box(coats, '#e3e8eb', 0.08, 0.6, 0.1, s * 0.2 - 0.2, 1.5, 0.07);
    box(coats, '#e3e8eb', 0.08, 0.6, 0.1, s * 0.2 + 0.2, 1.5, 0.07);
    box(coats, C.teal, 0.1, 0.04, 0.02, s * 0.2 - 0.08, 1.62, 0.14);
  }

  // --- Pizarra blanca con el resumen del modelo (cifras de DATA)
  const wb = place(ST, 3.4, z1 - 0.04, Math.PI);
  box(wb, '#c8d2da', 3.12, 1.52, 0.05, 0, 2.0, 0);
  const wbFace = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.4), lit({ map: makeWhiteboard(), roughness: 0.45 }));
  wbFace.position.set(0, 2.0, 0.03); wb.add(wbFace);
  box(wb, '#c8d2da', 1.6, 0.04, 0.1, 0, 1.22, 0.05);
  for (const [i, col] of ['#1f5fa8', '#c0392b', '#2b8a8a'].entries()) box(wb, col, 0.14, 0.03, 0.03, -0.4 + i * 0.2, 1.255, 0.06);

  // --- Fondo derecha: armario de servidores y nevera de muestras
  const rack = place(ST, x1 - 0.48, 5.05, -Math.PI / 2);
  box(rack, '#1a2128', 0.7, 2.1, 0.9, 0, 1.05, 0);
  box(rack, '#262f37', 0.62, 1.9, 0.02, 0, 1.05, 0.46);
  const ledA = mat('#38f28a', { emissive: '#38f28a', emissiveIntensity: 1.5 });
  const ledB = mat('#ffb547', { emissive: '#ffb547', emissiveIntensity: 1.5 });
  for (let i = 0; i < 9; i++) {
    box(rack, '#0f1418', 0.56, 0.14, 0.02, 0, 0.3 + i * 0.19, 0.475);
    box(rack, i % 3 ? ledA : ledB, 0.04, 0.025, 0.01, -0.2, 0.3 + i * 0.19, 0.487);
    box(rack, i % 2 ? ledA : ledB, 0.04, 0.025, 0.01, -0.13, 0.3 + i * 0.19, 0.487);
  }
  shadow(x1 - 0.5, 5.05, 1.4, 1.2);
  const fridge = place(ST, x1 - 0.5, 6.3, -Math.PI / 2);
  box(fridge, '#eef1f3', 0.85, 2.0, 0.9, 0, 1.0, 0);
  box(fridge, new THREE.MeshBasicMaterial({ color: '#cfefff', toneMapped: false }), 0.66, 1.3, 0.02, 0, 1.15, 0.43);
  for (let i = 0; i < 4; i++) {
    box(fridge, C.steel, 0.66, 0.02, 0.05, 0, 0.6 + i * 0.36, 0.42);
    for (let k = 0; k < 4; k++) cyl(fridge, liquidM(i + k), 0.035, 0.035, 0.14, 6, -0.24 + k * 0.16, 0.68 + i * 0.36, 0.41);
  }
  const fGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.35), mat('#bfe6ff', { transparent: true, opacity: 0.25, roughness: 0.05 }));
  fGlass.position.set(0, 1.15, 0.455); fridge.add(fGlass);
  box(fridge, C.steel, 0.04, 0.5, 0.05, 0.36, 1.2, 0.48);
  shadow(x1 - 0.5, 6.3, 1.3, 1.3);

  // --- Pared izquierda, entre el reloj y el holo-árbol: póster, extintor y botiquín
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.98), lit({ map: makePoster(), roughness: 0.8 }));
  poster.position.set(x0 + 0.045, 2.3, -0.1); poster.rotation.y = Math.PI / 2; ST.add(poster);
  box(ST, C.dark, 0.02, 1.04, 1.46, x0 + 0.02, 2.3, -0.1);
  const ext = place(ST, x0 + 0.25, 0.7);
  cyl(ext, '#d8434e', 0.11, 0.11, 0.55, 8, 0, 0.3, 0);
  cyl(ext, C.dark, 0.05, 0.08, 0.08, 6, 0, 0.62, 0);
  box(ext, C.dark, 0.18, 0.03, 0.04, 0.04, 0.68, 0);
  shadow(x0 + 0.25, 0.7, 0.5, 0.5);
  box(ST, '#f4f6f7', 0.12, 0.36, 0.42, x0 + 0.08, 1.45, 0.78);
  box(ST, '#d8434e', 0.02, 0.2, 0.06, x0 + 0.15, 1.45, 0.78);
  box(ST, '#d8434e', 0.02, 0.06, 0.2, x0 + 0.15, 1.45, 0.78);

  // --- plantas en las esquinas
  plant(-8.3, -5.2, 1.2); plant(8.3, -5.2, 1.2); plant(-1.15, z1 - 0.45, 0.85);

  // --- alfombra central (zona de pie frente al ventanal)
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.9, 8).rotateX(-Math.PI / 2), mat('#2b6f7a', { roughness: 1 }));
  rug.position.set(0, 0.01, 0.6); ST.add(rug);
  const rugIn = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.65, 8).rotateX(-Math.PI / 2), mat(C.amber));
  rugIn.position.set(0, 0.015, 0.6); ST.add(rugIn);

  // sombras de los objetos interactivos (son estáticos en planta)
  shadow(-4.2, -3.6, 1.9, 1.9); shadow(4.3, -3.5, 2.4, 2.4); shadow(x0 + 1.15, 3.4, 1.6, 1.6); shadow(0, 5.55, 1.0, 1.0);

  // ================================================================ objetos interactivos
  const interact = []; // { id, group, meshes, anchor, ring, light, glowMats, color }
  const glowMat = (color) => lit({ color, emissive: color, emissiveIntensity: 0.6, flatShading: true, roughness: 0.4 });

  // lightPos/lightK: posición e intensidad relativa de la luz de acento (las de pared van más
  // separadas y más suaves para no quemar la textura con un punto de brillo)
  // lightPos === false: sin luz de acento (cada PointLight encarece todos los materiales)
  function register(id, group, anchor, color, ringPos, lightPos, lightK = 1) {
    const ring = glowRing(color);
    if (ringPos) { ring.position.x = ringPos.x; ring.position.z = ringPos.z; lab.add(ring); }
    let light = null;
    if (lightPos !== false) {
      light = new THREE.PointLight(color, 1.2, lightPos ? 6 : 4, 2);
      light.position.copy(lightPos || (ringPos ? ringPos.clone().setY(1.2) : anchor.clone().setY(anchor.y - 2.2)));
      lab.add(light);
    }
    const meshes = [];
    group.traverse((o) => { if (o.isMesh) { o.userData.id = id; meshes.push(o); } });
    const glowMats = [];
    group.traverse((o) => { if (o.isMesh && o.material.userData?.glow) glowMats.push(o.material); });
    interact.push({ id, group, meshes, anchor, ring: ringPos ? ring : null, light, lightK, glowMats, color });
  }

  // ---------------- RELOJ (pared izquierda)
  const clock = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.22, 32).rotateX(Math.PI / 2), Object.assign(glowMat('#ffb547'), { userData: { glow: true } }));
  clock.add(rim);
  const face = new THREE.Mesh(new THREE.CircleGeometry(1.12, 48), new THREE.MeshBasicMaterial({ map: makeClockFace(), color: '#d4d0c8' }));
  face.position.z = 0.115; clock.add(face);
  const hand = new THREE.Group();
  const handM = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.09, 0.03), std('#1d1b18'));
  handM.position.x = 0.4; hand.add(handM);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 3).rotateZ(-Math.PI / 2), std('#d8434e', { emissive: '#d8434e', emissiveIntensity: 0.5 }));
  tip.position.x = 0.92; hand.add(tip);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12).rotateX(Math.PI / 2), std('#1d1b18'));
  hand.add(hub);
  hand.position.z = 0.15; clock.add(hand);
  clock.position.set(x0 + 0.15, 2.55, -2.6); clock.rotation.y = Math.PI / 2;
  lab.add(clock);
  register('hour', clock, new THREE.Vector3(x0 + 0.4, 4.05, -2.6), '#ffb547', new THREE.Vector3(x0 + 1.2, 0, -2.6));

  // ---------------- TERMÓMETRO (junto al ventanal, izquierda)
  const thermo = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.3, 8), std('#2f4858')); base.position.y = 0.15; thermo.add(base);
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.6, 0.08), lit({ map: makeThermoScale(), roughness: 0.7 }));
  board.position.set(0, 1.85, -0.12); thermo.add(board);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.5, 14), lit({ color: '#dff3ff', transparent: true, opacity: 0.35, roughness: 0.1 }));
  tube.position.set(0, 1.85, 0.02); thermo.add(tube);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), Object.assign(glowMat('#ff4d4d'), { userData: { glow: true } }));
  bulb.position.set(0, 0.55, 0.02); thermo.add(bulb);
  const liquidT = Object.assign(glowMat('#ff4d4d'), { userData: { glow: true } });
  const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1, 10).translate(0, 0.5, 0), liquidT);
  liquid.position.set(0, 0.6, 0.02); thermo.add(liquid);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 6), std('#c8d2da', { metalness: 0.6 })); cap.position.set(0, 3.12, 0.02); thermo.add(cap);
  thermo.position.set(-4.2, 0, -3.6); thermo.rotation.y = 0.35;
  lab.add(thermo);
  register('temp', thermo, new THREE.Vector3(-4.2, 3.5, -3.6), '#ff5a4d', new THREE.Vector3(-4.2, 0, -3.6), null, 0.7);
  const THERMO_LEN = 2.45;

  // ---------------- ACUMULADOR EÓLICO (junto al ventanal, derecha)
  const acc = new THREE.Group();
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, 0.5, 8), std('#2f4858')); pedestal.position.y = 0.25; acc.add(pedestal);
  const gauge = makeGauge();
  const gface = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), new THREE.MeshBasicMaterial({ map: gauge.texture, toneMapped: false }));
  const gbox = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 0.18), std('#1c2730'));
  gbox.position.set(0, 0.95, 0.75); gface.position.set(0, 0.95, 0.845);
  acc.add(gbox, gface);
  const tankH = 1.9, tankR = 0.62;
  const tankGlass = new THREE.Mesh(new THREE.CylinderGeometry(tankR, tankR, tankH, 20, 1, true), lit({ color: '#bfe6ff', transparent: true, opacity: 0.22, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
  tankGlass.position.y = 0.5 + tankH / 2; acc.add(tankGlass);
  for (const yy of [0.5, 0.5 + tankH]) { const r = new THREE.Mesh(new THREE.TorusGeometry(tankR, 0.06, 6, 24).rotateX(Math.PI / 2), std('#c8d2da', { metalness: 0.7, roughness: 0.3 })); r.position.y = yy; acc.add(r); }
  const fillM = lit({ color: '#3fb6ff', emissive: '#2a9dff', emissiveIntensity: 0.9, transparent: true, opacity: 0.75, flatShading: true, userData: { glow: true } });
  const fill = new THREE.Mesh(new THREE.CylinderGeometry(tankR - 0.05, tankR - 0.05, 1, 20).translate(0, 0.5, 0), fillM);
  fill.position.y = 0.52; acc.add(fill);
  const swirl = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const tor = new THREE.Mesh(new THREE.TorusGeometry(0.35 - i * 0.07, 0.025, 4, 24, Math.PI * 1.5), new THREE.MeshBasicMaterial({ color: '#b9f3ff', transparent: true, opacity: 0.7, toneMapped: false }));
    tor.rotation.x = Math.PI / 2; tor.position.y = 0.9 + i * 0.45; swirl.add(tor);
  }
  acc.add(swirl);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.2, 6), std('#c8d2da', { metalness: 0.6 })); mast.position.y = 0.5 + tankH + 0.6; acc.add(mast);
  const rotor = new THREE.Group();
  const nacelle = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.35, 4, 8).rotateX(Math.PI / 2), std('#f3b23a', { emissive: '#f3b23a', emissiveIntensity: 0.3 }));
  rotor.add(nacelle);
  const blades = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.02).translate(0, 0.5, 0), Object.assign(glowMat('#7cffe0'), { userData: { glow: true } }));
    b.rotation.z = (i * Math.PI * 2) / 3; blades.add(b);
  }
  blades.position.z = 0.3; rotor.add(blades);
  rotor.position.y = 0.5 + tankH + 1.25; acc.add(rotor);
  acc.position.set(4.3, 0, -3.5); acc.rotation.y = -0.35;
  lab.add(acc);
  register('iws', acc, new THREE.Vector3(4.3, 4.0, -3.5), '#3fd0ff', new THREE.Vector3(4.3, 0, -3.5));

  // ---------------- LETRERO LED (sobre el ventanal)
  const led = makeLed();
  const ledMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.77), new THREE.MeshBasicMaterial({ map: led.texture, toneMapped: false }));
  ledMesh.position.set(0, 3.95, z0 + 0.35); lab.add(ledMesh);
  for (const sx of [-1.4, 1.4]) cyl(ST, '#333333', 0.01, 0.01, 0.3, 4, sx, 4.45, z0 + 0.35);

  // ---------------- CORCHERA (pared derecha)
  const cork = makeCorkboard();
  const corkG = new THREE.Group();
  const corkFrame = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.6, 0.1), std('#6b4a2b'));
  const corkFace = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.38), lit({ map: cork.texture, roughness: 0.9 }));
  corkFace.position.z = 0.06;
  corkG.add(corkFrame, corkFace);
  corkG.position.set(x1 - 0.08, 2.35, 1.4); corkG.rotation.y = -Math.PI / 2;
  lab.add(corkG);
  register('board', corkG, new THREE.Vector3(x1 - 0.6, 4.3, 1.4), '#f3b23a', null, new THREE.Vector3(x1 - 2.2, 3.4, 1.4), 0.55);

  // ---------------- ÁRBOL HOLOGRÁFICO (pared izquierda, al fondo)
  const holo = makeHoloTree();
  const holoG = new THREE.Group();
  const proj = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.9, 8), std('#1c2730')); proj.position.set(0.9, 0.45, 0); holoG.add(proj);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 16), new THREE.MeshBasicMaterial({ color: '#7fe8ff', toneMapped: false })); lens.position.set(0.9, 0.92, 0); holoG.add(lens);
  const holoMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.59), new THREE.MeshBasicMaterial({ map: holo.texture, transparent: true, opacity: 0.95, side: THREE.DoubleSide, toneMapped: false }));
  holoMesh.position.set(0, 2.35, 0); holoMesh.rotation.y = Math.PI / 2; holoG.add(holoMesh);
  holoG.position.set(x0 + 0.25, 0, 3.4);
  lab.add(holoG);
  register('tree', holoG, new THREE.Vector3(x0 + 0.6, 4.1, 3.4), '#7fe8ff', null, new THREE.Vector3(x0 + 1.4, 1.2, 3.4), 0.7);

  // ---------------- PERIÓDICO (atril frente a la puerta, mirando al ventanal)
  const stand = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 1.1, 6), std('#2f4858')); post.position.y = 0.55; stand.add(post);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.05, 8), std('#2f4858')); foot.position.y = 0.025; stand.add(foot);
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.6), std('#2f4858')); tray.position.y = 1.12; tray.rotation.x = -0.5; stand.add(tray);
  const npc = document.createElement('canvas'); npc.width = 256; npc.height = 192;
  const nx = npc.getContext('2d'); nx.fillStyle = '#f3efe6'; nx.fillRect(0, 0, 256, 192);
  nx.fillStyle = '#171512'; nx.font = '700 22px serif'; nx.fillText('El Observador del Aire', 14, 30); nx.fillRect(14, 40, 228, 3);
  for (let i = 0; i < 9; i++) nx.fillRect(14 + (i % 3) * 78, 56 + Math.floor(i / 3) * 40, 66, 4 + (i % 2) * 20);
  const ntex = new THREE.CanvasTexture(npc); ntex.colorSpace = THREE.SRGBColorSpace;
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.55), lit({ map: ntex, emissive: '#ffffff', emissiveMap: ntex, emissiveIntensity: 0.08 }));
  paper.position.set(0, 1.16, 0.02); paper.rotation.x = -1.07;
  stand.add(paper);
  stand.position.set(0, 0, 5.55); stand.rotation.y = Math.PI;
  lab.add(stand);
  register('paper', stand, new THREE.Vector3(0, 1.75, 5.55), '#ffe2b0', new THREE.Vector3(0, 0, 5.55), null, 0.4);

  // ---------------- BALIZAS GIRATORIAS (apagadas salvo en la simulación de crisis)
  // Cúpula emisiva + dos haces aditivos que barren la sala. Sin luces reales: solo emisivo y bloom.
  const beaconM = std('#4a0a0a', { emissive: '#ff1a1a', emissiveIntensity: 0.12, roughness: 0.35 });
  const beamTex = (() => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 128;
    const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#fff'); g.addColorStop(0.5, '#555'); g.addColorStop(1, '#000');
    x.fillStyle = g; x.fillRect(0, 0, 4, 128); return new THREE.CanvasTexture(c);
  })();
  const beamM = new THREE.MeshBasicMaterial({ color: '#ff2a1a', alphaMap: beamTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const beamGeo = (len) => new THREE.ConeGeometry(len * 0.2, len, 14, 1, true).translate(0, -len / 2, 0).rotateZ(Math.PI / 2);
  const beacons = [];
  function beacon(parent, x, y, z, len = 2.6) {
    const g = place(parent, x, z, 0, y);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.07, 10), mat(C.dark)); foot.position.y = 0.035; g.add(foot);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.5, 1), beaconM);
    dome.position.y = 0.07; g.add(dome);
    const rotor = new THREE.Group(); rotor.position.y = 0.13;
    const bg = beamGeo(len);
    for (const a of [0, Math.PI]) { const b = new THREE.Mesh(bg, beamM); b.rotation.y = a; b.renderOrder = 2; rotor.add(b); }
    rotor.visible = false; g.add(rotor);
    beacons.push(rotor);
    return g;
  }
  for (const sx of [-1, 1]) { // en las paredes laterales, junto al ventanal
    box(ST, C.dark, 0.3, 0.05, 0.22, sx * (x1 - 0.15), 3.67, -5.2);
    beacon(lab, sx * (x1 - 0.2), 3.7, -5.2);
  }
  box(ST, C.dark, 0.22, 0.05, 0.3, 0, 3.17, z1 - 0.15); // sobre la puerta
  beacon(lab, 0, 3.2, z1 - 0.2);

  // ---------------- BOTÓN ROJO (pared derecha, junto al ventanal): lanza la simulación de crisis
  const AX = x1 - 0.75, AZ = -2.9;
  const alarmG = new THREE.Group();
  const darkA = std('#1c242b');
  const plA = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 0.68), darkA); plA.position.y = 0.04; alarmG.add(plA);
  const column = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.0, 0.5), lit({ map: makeHazard(), roughness: 0.7 }));
  column.position.y = 0.58; alarmG.add(column);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.156), lit({ map: makeAlarmPlate(), roughness: 0.5 }));
  plate.position.set(0, 0.86, 0.252); alarmG.add(plate);
  const deck = new THREE.Group(); deck.position.set(0, 1.12, 0); deck.rotation.x = 0.38; alarmG.add(deck);
  deck.add(new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.07, 0.6), darkA));
  const chrome = std('#c8d2da', { metalness: 0.7, roughness: 0.3 });
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.06, 20), chrome); housing.position.y = 0.06; deck.add(housing);
  const btnCap = new THREE.Group(); btnCap.position.y = 0.1; deck.add(btnCap);
  const capM = Object.assign(glowMat('#ff2a2a'), { userData: { glow: true } });
  btnCap.add(new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.15, 0.06, 20), capM));
  const capTop = new THREE.Mesh(new THREE.SphereGeometry(0.145, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 1), capM);
  capTop.position.y = 0.03; btnCap.add(capTop);
  // tapa de seguridad transparente con bisagra trasera
  const safetyLid = new THREE.Group(); safetyLid.position.set(0, 0.04, -0.24); deck.add(safetyLid);
  const lidBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.46), lit({ color: '#ffd9d9', transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }));
  lidBox.position.set(0, 0.1, 0.235); safetyLid.add(lidBox);
  const lidEdge = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.025, 0.025), std('#f3b23a')); lidEdge.position.set(0, 0.2, 0.46); safetyLid.add(lidEdge);
  const poleA = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.25, 6), chrome); poleA.position.set(0, 1.72, -0.2); alarmG.add(poleA);
  beacon(alarmG, 0, 2.34, -0.2, 2.2);
  alarmG.position.set(AX, 0, AZ); alarmG.rotation.y = -Math.PI / 2;
  lab.add(alarmG);
  shadow(AX, AZ, 1.3, 1.4);
  register('alarm', alarmG, new THREE.Vector3(AX, 2.95, AZ), '#ff4d4d', new THREE.Vector3(AX - 1.0, 0, AZ), false, 0.7);

  // ================================================================ hornear lo estático
  // Esferas envolventes (en el mundo) de cada lienzo vivo: app.js solo los redibuja si se ven.
  // Las pantallas se hornean con el mobiliario, así que su esfera se calcula antes de fusionarlas.
  const sphereOf = (...objs) => {
    const box = new THREE.Box3();
    for (const o of objs) { o.updateWorldMatrix(true, true); box.expandByObject(o); }
    return box.getBoundingSphere(new THREE.Sphere());
  };
  const spots = { monitors: sphereOf(...monScreens) };
  lab.add(bake(ST));

  // ================================================================ colisiones (círculos y rectángulos en XZ)
  const obstacles = [
    { x: -4.2, z: -3.6, r: 0.9 }, { x: 4.3, z: -3.5, r: 1.2 }, { x: x0 + 1.15, z: 3.4, r: 0.75 },
    { x: 0, z: 5.55, r: 0.45 }, { x: -8.3, z: -5.2, r: 0.45 }, { x: 8.3, z: -5.2, r: 0.45 }, { x: -1.15, z: z1 - 0.45, r: 0.35 },
    { x: -4.4, z: IZ - 1.05, r: 0.25 }, { x: -2.4, z: IZ - 1.05, r: 0.25 }, { x: 2.7, z: IZ - 1.1, r: 0.32 }, { x: 3.95, z: IZ - 1.1, r: 0.32 },
    { x0: -3.4 - IW / 2, x1: -3.4 + IW / 2, z0: IZ - ID / 2, z1: IZ + ID / 2 },
    { x0: 3.4 - IW / 2, x1: 3.4 + IW / 2, z0: IZ - ID / 2, z1: IZ + ID / 2 },
    { x0: HX - HW / 2, x1: HX + HW / 2, z0: HZ - HD / 2, z1: z1 },
    { x0: SX - SW / 2 - 0.05, x1: SX + SW / 2 + 0.05, z0: z1 - 0.45, z1 },
    { x0: x1 - 0.95, x1, z0: 4.65, z1 },
    { x0: x0, x1: x0 + 0.4, z0: 0.5, z1: 0.9 },
    { x0: AX - 0.36, x1, z0: AZ - 0.42, z1: AZ + 0.42 },
  ];

  Object.assign(spots, { cork: sphereOf(corkFace), holo: sphereOf(holoMesh), led: sphereOf(ledMesh), gauge: sphereOf(gface) });

  return {
    lab, interact, obstacles,
    parts: {
      spots, // { cork, holo, led, gauge, monitors }: THREE.Sphere de cada lienzo vivo
      hand, liquid, THERMO_LEN, thermoY, fill, tankH, swirl, blades, gauge, led, cork, holo, liquidM: liquidT,
      monitors: [monA, monB], windowLight, rackLeds: [ledA, ledB],
      // simulación de crisis
      alarm: { lid: safetyLid, cap: btnCap, beacons, beaconM, beamM },
      lights: { ceil: ceilLights, ambient, cove: coveM, panel: panelM },
    },
  };
}
