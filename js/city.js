// Pekín low poly visto desde el ventanal. Todo lo atmosférico depende de la estimación.
import * as THREE from 'three';
import { Q, lit } from './quality.js';

const GROUND_Y = -55;
const rand = mulberry32(2014);
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = (a, b) => a + rand() * (b - a);

// ---------------------------------------------------------------- utilidades de geometría
/** Une geometrías no indexadas (posición, normal, uv, color). */
function merge(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const total = parts.reduce((s, g) => s + g.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'color']) {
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
function paint(g, color) {
  g = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}
function place(g, x, y, z, ry = 0) {
  g.rotateY(ry); g.translate(x, y, z); return g;
}
/** Caja de edificio con UV escaladas para que las ventanas se repitan cada 4 m. */
function towerBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const uv = g.attributes.uv, nrm = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const ny = Math.abs(nrm.getY(i));
    if (ny > 0.5) { uv.setXY(i, 0.02, 0.02); continue; } // tejado: zona oscura de la textura
    const side = Math.abs(nrm.getX(i)) > 0.5 ? d : w;
    uv.setXY(i, uv.getX(i) * side / 4, uv.getY(i) * h / 4);
  }
  return g;
}

function windowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const on = rand();
    if (on < 0.35) continue;
    const warm = rand() < 0.75;
    const b = 0.5 + rand() * 0.5;
    x.fillStyle = warm ? `rgba(255,${190 + rand() * 40 | 0},120,${b})` : `rgba(170,210,255,${b})`;
    x.fillRect(i * 32 + 9, j * 32 + 8, 14, 16);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

// ---------------------------------------------------------------- landmarks
function templeOfHeaven(x, z) {
  const gs = [];
  const white = '#e9e4d8', red = '#b8322a', blue = '#2c4f9e', gold = '#d9a93a';
  [[18, 2], [15, 2], [12, 2]].reduce((y, [r, h]) => { gs.push(paint(new THREE.CylinderGeometry(r, r + 0.6, h, 24), white).translate(0, y + h / 2, 0)); return y + h; }, 0);
  let y = 6;
  for (const [r, h, rr] of [[7, 5, 10], [5.6, 3.5, 8], [4.2, 3, 6]]) {
    gs.push(paint(new THREE.CylinderGeometry(r, r, h, 16), red).translate(0, y + h / 2, 0)); y += h;
    gs.push(paint(new THREE.ConeGeometry(rr, 2.6, 16), blue).translate(0, y + 1.3, 0)); y += 2.2;
  }
  gs.push(paint(new THREE.SphereGeometry(0.9, 8, 6), gold).translate(0, y + 1.2, 0));
  return merge(gs.map((g) => g.translate(x, GROUND_Y, z)));
}
function palaceHall(x, z, s = 1) {
  const gs = [];
  gs.push(paint(new THREE.BoxGeometry(40 * s, 3, 22 * s), '#e5ddd0').translate(0, 1.5, 0));
  gs.push(paint(new THREE.BoxGeometry(32 * s, 7, 15 * s), '#a7261f').translate(0, 6.5, 0));
  const roof = new THREE.ConeGeometry(1, 1, 4, 1).rotateY(Math.PI / 4);
  roof.scale(25 * s, 8, 13 * s);
  gs.push(paint(roof, '#e0a92c').translate(0, 13.5, 0));
  gs.push(paint(new THREE.BoxGeometry(36 * s, 0.8, 18 * s), '#c98f1e').translate(0, 10.2, 0));
  // muralla
  gs.push(paint(new THREE.BoxGeometry(110 * s, 6, 2), '#9e2a22').translate(0, 3, 30 * s));
  gs.push(paint(new THREE.BoxGeometry(110 * s, 6, 2), '#9e2a22').translate(0, 3, -30 * s));
  return merge(gs.map((g) => g.translate(x, GROUND_Y, z)));
}
function pagoda(x, z) {
  const gs = [];
  let y = 0;
  for (let i = 0; i < 7; i++) {
    const w = 9 - i * 0.9;
    gs.push(paint(new THREE.CylinderGeometry(w * 0.55, w * 0.6, 4, 8), '#c9b48f').translate(0, y + 2, 0)); y += 4;
    gs.push(paint(new THREE.CylinderGeometry(w * 0.4, w * 0.95, 1.6, 8), '#3d4a3a').translate(0, y + 0.6, 0)); y += 1.2;
  }
  gs.push(paint(new THREE.ConeGeometry(1.2, 6, 8), '#d9a93a').translate(0, y + 3, 0));
  return merge(gs.map((g) => g.translate(x, GROUND_Y, z)));
}
function loopTower(x, z) { // torre en bucle inspirada en la arquitectura del CBD
  const c = '#5d6b78';
  const gs = [
    paint(new THREE.BoxGeometry(16, 130, 16), c).translate(-14, 65, 0),
    paint(new THREE.BoxGeometry(16, 150, 16), c).translate(22, 75, 8),
    paint(new THREE.BoxGeometry(56, 16, 18), c).translate(4, 142, 4),
    paint(new THREE.BoxGeometry(56, 16, 34), c).translate(4, 8, 4),
  ];
  gs[0].rotateZ(0.06); gs[1].rotateZ(-0.05);
  return merge(gs.map((g) => g.rotateY(0.4).translate(x, GROUND_Y, z)));
}
function needleTower(x, z) {
  const gs = [
    paint(new THREE.CylinderGeometry(3, 7, 150, 8), '#d6d2c8').translate(0, 75, 0),
    paint(new THREE.CylinderGeometry(9, 9, 10, 12), '#6f7f8e').translate(0, 140, 0),
    paint(new THREE.CylinderGeometry(0.6, 1.4, 50, 6), '#d6d2c8').translate(0, 170, 0),
  ];
  return merge(gs.map((g) => g.translate(x, GROUND_Y, z)));
}
function superTall(x, z) { // rascacielos con cintura, al estilo de las torres del CBD
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const r = 14 - 6 * Math.sin(t * Math.PI * 0.85) + (t > 0.9 ? 2 : 0);
    pts.push(new THREE.Vector2(r, t * 240));
  }
  const g = new THREE.LatheGeometry(pts, 8).toNonIndexed();
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 20, uv.getY(i) * 60);
  return paint(g, '#8fb3c9').translate(x, GROUND_Y, z);
}

// ---------------------------------------------------------------- ciudad
export function buildCity(scene) {
  const group = new THREE.Group();
  scene.add(group);

  // cielo
  const skyU = {
    top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 0.3, -1) }, sunColor: { value: new THREE.Color() },
    sunStrength: { value: 1 }, stars: { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1600, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `
        uniform vec3 top, horizon, sunColor, sunDir; uniform float sunStrength, stars; varying vec3 vDir;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
        void main(){
          float y = clamp(vDir.y, -0.2, 1.0);
          vec3 col = mix(horizon, top, smoothstep(-0.02, 0.55, y));
          float d = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
          col += sunColor * (pow(d, 900.0) * 2.2 + pow(d, 12.0) * 0.35) * sunStrength;
          vec3 cell = floor(vDir * 260.0);
          float s = step(0.9965, h(cell)) * smoothstep(0.05, 0.4, y);
          col += vec3(s) * stars;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  group.add(sky);

  // suelo y montañas
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2),
    lit({ color: '#6c7a5e', roughness: 1, flatShading: true }));
  ground.position.y = GROUND_Y - 0.1;
  group.add(ground);

  // montañas: una sola malla con color por vértice (antes, 26 mallas y 26 llamadas de dibujo).
  // Las llamadas a rand() van en el mismo orden de siempre, así que la ciudad no cambia.
  const mGeos = [];
  for (let i = 0; i < 26; i++) {
    const a = -0.95 + (i / 25) * 1.9;
    const dist = R(820, 1050);
    const rad = R(90, 190), hgt = R(110, 260);
    const col = rand() < 0.5 ? '#5d6c86' : '#6d7a8f';
    const g = new THREE.ConeGeometry(rad, hgt, 6, 1).rotateY(rand() * 3);
    mGeos.push(paint(g.translate(Math.sin(a) * dist, GROUND_Y + hgt / 2 - 10, -Math.cos(a) * dist), col));
  }
  group.add(new THREE.Mesh(merge(mGeos), lit({ vertexColors: true, flatShading: true, roughness: 1 })));

  // calles: también fusionadas en una malla
  const roadMat = lit({ color: '#3b3f45', roughness: 1 });
  const roads = [];
  for (let z = -40; z > -720; z -= 60) roads.push({ axis: 'x', c: z });
  for (let x = -480; x <= 480; x += 80) roads.push({ axis: 'z', c: x });
  group.add(new THREE.Mesh(merge(roads.map((r) =>
    (r.axis === 'x' ? new THREE.PlaneGeometry(1000, 7) : new THREE.PlaneGeometry(7, 720)).rotateX(-Math.PI / 2)
      .translate(r.axis === 'x' ? 0 : r.c, GROUND_Y + 0.05, r.axis === 'x' ? r.c : -380))), roadMat));

  // edificios
  const palette = ['#c7c1b4', '#b8b2a6', '#d8cfbd', '#9aa6b0', '#8fa9bf', '#c99f83', '#a8a39a', '#e2dccd', '#7f8c99'];
  const keepClear = [[-90, -160, 40], [40, -120, 70], [-40, -80, 14], [130, -320, 50], [-210, -400, 20], [60, -380, 26]];
  const boxes = [];
  const roofs = []; // azoteas altas: balizas rojas durante la alerta (sin llamadas extra a rand)
  for (let bx = -480; bx < 480; bx += 80) {
    for (let bz = -40; bz > -720; bz -= 60) {
      const n = 2 + (rand() * 3 | 0);
      for (let k = 0; k < n; k++) {
        const x = bx + R(10, 70), z = bz - R(10, 50);
        if (keepClear.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r)) continue;
        const dCenter = Math.hypot(x - 80, z + 360);
        const tall = dCenter < 160 ? R(50, 140) : R(10, 55);
        const w = R(10, 22), d = R(10, 22);
        const g = paint(towerBox(w, tall, d), palette[(rand() * palette.length) | 0]);
        boxes.push(place(g, x, GROUND_Y + tall / 2, z, R(-0.08, 0.08)));
        if (tall > 45) roofs.push(x, GROUND_Y + tall + 2, z);
        if (rand() < 0.25) { // pequeño remate
          const g2 = paint(towerBox(w * 0.6, R(4, 12), d * 0.6), '#8b8f94');
          const hh = g2.boundingBox ? 0 : 0;
          boxes.push(place(g2, x, GROUND_Y + tall + 4 + hh, z));
        }
      }
    }
  }
  boxes.push(superTall(60, -380), loopTower(130, -320));
  const winTex = windowTexture();
  const bMat = lit({
    vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0.05,
    emissive: '#ffffff', emissiveMap: winTex, emissiveIntensity: 0,
  });
  const city = new THREE.Mesh(merge(boxes), bMat);
  city.geometry.computeBoundingSphere();
  group.add(city);

  const lmMat = lit({ vertexColors: true, flatShading: true, roughness: 0.8 });
  const landmarks = new THREE.Mesh(merge([templeOfHeaven(-90, -160), palaceHall(40, -120, 0.9), pagoda(-40, -80), needleTower(-210, -400)]), lmMat);
  group.add(landmarks);

  // árboles (instanciados)
  const treeG = new THREE.ConeGeometry(3, 9, 6).translate(0, 4.5, 0);
  const trees = new THREE.InstancedMesh(treeG, lit({ color: '#3f6b43', flatShading: true }), 600);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 600; i++) {
    const r = roads[(rand() * roads.length) | 0];
    const along = R(-480, 480), side = rand() < 0.5 ? -6 : 6;
    const x = r.axis === 'x' ? along : r.c + side, z = r.axis === 'x' ? r.c + side : -40 - Math.abs(along) * 0.7;
    const s = R(0.7, 1.3);
    m4.compose(new THREE.Vector3(x, GROUND_Y, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
    trees.setMatrixAt(i, m4);
  }
  group.add(trees);

  // coches (puntos que se mueven por las calles) y farolas
  const dot = dotTexture();
  const CARS = 700;
  const carPos = new Float32Array(CARS * 3), carCol = new Float32Array(CARS * 3), cars = [];
  for (let i = 0; i < CARS; i++) {
    const r = roads[(rand() * roads.length) | 0];
    const dir = rand() < 0.5 ? 1 : -1;
    cars.push({ r, dir, s: R(-500, 500), v: R(10, 22) });
    const c = new THREE.Color(dir > 0 ? '#fff1c9' : '#ff4a3a');
    carCol.set([c.r, c.g, c.b], i * 3);
  }
  const carGeo = new THREE.BufferGeometry();
  carGeo.setAttribute('position', new THREE.BufferAttribute(carPos, 3));
  carGeo.setAttribute('color', new THREE.BufferAttribute(carCol, 3));
  const carMat = new THREE.PointsMaterial({ size: 3.2, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const carPts = new THREE.Points(carGeo, carMat);
  group.add(carPts);

  const lampPos = [];
  for (const r of roads) for (let s = -480; s < 480; s += 22) {
    const x = r.axis === 'x' ? s : r.c + 5, z = r.axis === 'x' ? r.c + 5 : -40 + (s - 480) * 0.7;
    if (z > -30) continue;
    lampPos.push(x, GROUND_Y + 6, z);
  }
  const lampGeo = new THREE.BufferGeometry();
  lampGeo.setAttribute('position', new THREE.Float32BufferAttribute(lampPos, 3));
  const lampMat = new THREE.PointsMaterial({ size: 4, map: dot, color: '#ffb14a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  group.add(new THREE.Points(lampGeo, lampMat));

  // partículas de PM2.5 en suspensión delante del ventanal
  const PN = 5000;
  const pPos = new Float32Array(PN * 3), pSeed = new Float32Array(PN);
  for (let i = 0; i < PN; i++) {
    pPos[i * 3] = R(-160, 160); pPos[i * 3 + 1] = R(GROUND_Y + 2, 40); pPos[i * 3 + 2] = R(-22, -260);
    pSeed[i] = rand();
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ size: 1.6, map: dot, color: '#b59468', transparent: true, opacity: 0.4, depthWrite: false, sizeAttenuation: true });
  const particles = new THREE.Points(pGeo, pMat);
  particles.frustumCulled = false;
  group.add(particles);

  // capas de bruma (cúpula de contaminación)
  const hazeTex = (() => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.55, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,1)');
    x.fillStyle = g; x.fillRect(0, 0, 4, 256); return new THREE.CanvasTexture(c);
  })();
  const hazeLayers = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1400, 120),
      new THREE.MeshBasicMaterial({ map: hazeTex, transparent: true, depthWrite: false, opacity: 0, color: '#b49a6a', fog: false }));
    m.position.set(0, GROUND_Y + 50, -120 - i * 110);
    group.add(m); hazeLayers.push(m);
  }

  // luces exteriores
  const sun = new THREE.DirectionalLight('#ffffff', 2);
  sun.position.set(-200, 300, -400);
  const hemi = new THREE.HemisphereLight('#bcd8ff', '#5a5040', 1);
  scene.add(sun, hemi);

  scene.fog = new THREE.FogExp2('#a9c8e6', 0.002);

  // ---------------------------------------------------------------- simulación de crisis
  // Todo está apagado (invisible) fuera del evento. alert: 0…1 (gravedad de la estimación),
  // party: 0…1 (celebración), emergency: 0…1 (proporción de vehículos de emergencia).
  const fx = { alert: 0, party: 0, emergency: 0 };
  // balizas de azotea en dos grupos que parpadean alternados; atraviesan la niebla
  const roofMats = [0, 1].map(() => new THREE.PointsMaterial({ size: 9, map: dot, color: '#ff2a1a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
  const roofPts = roofMats.map((m, k) => {
    const arr = roofs.filter((_, i) => Math.floor(i / 3) % 2 === k);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    const pts = new THREE.Points(g, m); pts.visible = false; group.add(pts); return pts;
  });
  // reflectores de emergencia que barren el cielo
  const beamTex = (() => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 128;
    const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#000'); g.addColorStop(0.6, '#666'); g.addColorStop(1, '#fff');
    x.fillStyle = g; x.fillRect(0, 0, 4, 128); return new THREE.CanvasTexture(c);
  })();
  const searchGeo = new THREE.CylinderGeometry(1.2, 18, 320, 14, 1, true).translate(0, 160, 0);
  const searchlights = [[-130, -210], [55, -150], [170, -290], [-40, -330], [-230, -300]].map(([x, z], i) => {
    const m = new THREE.Mesh(searchGeo, new THREE.MeshBasicMaterial({ color: i % 2 ? '#ffffff' : '#ff3322', alphaMap: beamTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
    m.position.set(x, GROUND_Y, z); m.visible = false; group.add(m); return m;
  });
  // cartel holográfico sobre la ciudad (lo dibuja crisis.js con la estimación)
  const bbCanvas = document.createElement('canvas'); bbCanvas.width = 1024; bbCanvas.height = 300;
  const bbTex = new THREE.CanvasTexture(bbCanvas); bbTex.colorSpace = THREE.SRGBColorSpace;
  const billboard = new THREE.Mesh(new THREE.PlaneGeometry(96, 28.1), new THREE.MeshBasicMaterial({ map: bbTex, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }));
  billboard.position.set(1.5, 24, -230); billboard.renderOrder = 3; billboard.visible = false;
  group.add(billboard);
  const ALERT_HOR = new THREE.Color('#9a1b12'), ALERT_TOP = new THREE.Color('#3a0806');
  const RED = new THREE.Color('#ff2a1a'), BLUE = new THREE.Color('#2a6bff'), WHITE = new THREE.Color('#ffffff');
  const EMER = 160; // los primeros coches pueden convertirse en vehículos de emergencia
  const carBase = carCol.slice(0, EMER * 3);
  let carsTinted = false;
  function setFx(f) { Object.assign(fx, f); }

  // ---------------------------------------------------------------- update
  const C = (h) => new THREE.Color(h);
  const SKY = {
    dayTop: C('#1f6fd6'), dayHor: C('#8cc4f0'),
    smogTop: C('#8a8170'), smogHor: C('#c6a679'),
    nightTop: C('#040916'), nightHor: C('#16233f'),
    nSmogTop: C('#16110b'), nSmogHor: C('#4a3a23'),
    dusk: C('#f08a4b'),
  };
  const tmp1 = new THREE.Color(), tmp2 = new THREE.Color(), tmp3 = new THREE.Color();
  let wind = 0, smog = 0, hour = 12;
  // lo que ve el interior a través del ventanal (lo usa la luz del laboratorio)
  const outside = { day: 1, smog: 0, horizon: new THREE.Color() };

  function setState(s) { smog = s.smog; hour = s.hour; wind = s.wind; }
  const sunV = new THREE.Vector3();
  const SUN_W = C('#fff3d6'), SUN_O = C('#ff7a3a'), PM_DAY = C('#b59468'), PM_NIGHT = C('#8c7550'), PM_CLEAN = C('#d9d4c8');

  function update(dt, time) {
    // posición del sol según la hora (amanecer 6 h, mediodía 12 h, ocaso 18 h)
    const a = ((hour - 6) / 12) * Math.PI;
    const elev = Math.sin(a);
    const sunDir = sunV.set(-Math.cos(a) * 0.9, elev, -0.75).normalize();
    const day = THREE.MathUtils.smoothstep(elev, -0.12, 0.22);
    const duskF = Math.max(0, 1 - Math.abs(elev) / 0.3) * (hour > 4 && hour < 21 ? 1 : 0);

    tmp1.copy(SKY.nightTop).lerp(SKY.nSmogTop, smog);
    tmp2.copy(SKY.dayTop).lerp(SKY.smogTop, smog);
    skyU.top.value.copy(tmp1).lerp(tmp2, day);
    tmp1.copy(SKY.nightHor).lerp(SKY.nSmogHor, smog);
    tmp2.copy(SKY.dayHor).lerp(SKY.smogHor, smog);
    skyU.horizon.value.copy(tmp1).lerp(tmp2, day).lerp(SKY.dusk, duskF * 0.45 * (1 - smog * 0.5));
    // alerta: el cielo se enrojece y late con la sirena
    const strobe = 0.5 + 0.5 * Math.sin(time * 5.2);
    if (fx.alert > 0.001) {
      skyU.horizon.value.lerp(ALERT_HOR, fx.alert * (0.3 + 0.3 * strobe));
      skyU.top.value.lerp(ALERT_TOP, fx.alert * 0.35);
    }
    skyU.sunDir.value.copy(sunDir);
    skyU.sunColor.value.copy(SUN_W).lerp(SUN_O, Math.min(1, smog * 0.8 + duskF * 0.6));
    skyU.sunStrength.value = (elev > -0.05 ? 1 : 0) * (1 - smog * 0.75);
    skyU.stars.value = (1 - day) * (1 - smog) * 0.9;

    // niebla: la visibilidad es la estimación
    scene.fog.color.copy(skyU.horizon.value).multiplyScalar(0.92 + 0.08 * day);
    scene.fog.density = 0.0005 + Math.pow(smog, 1.2) * 0.0042;

    sun.position.copy(sunDir).multiplyScalar(500);
    sun.color.copy(skyU.sunColor.value);
    sun.intensity = day * (1.7 - smog * 1.1);
    hemi.intensity = 0.25 + day * (1.1 - smog * 0.35);
    hemi.color.copy(skyU.horizon.value);
    outside.day = day; outside.smog = smog; outside.horizon.copy(skyU.horizon.value);

    bMat.emissiveIntensity = (1 - day) * 1.6 + 0.05;
    // ventanas: rojo intermitente en la alerta, colores que giran en la fiesta
    if (fx.alert > 0.001 || fx.party > 0.001) {
      bMat.emissive.copy(WHITE).lerp(RED, fx.alert * strobe);
      if (fx.party > 0.001) bMat.emissive.lerp(tmp3.setHSL((time * 0.15) % 1, 0.8, 0.62), fx.party * 0.7);
      bMat.emissiveIntensity += fx.alert * (0.25 + 0.9 * strobe) + fx.party * 0.5;
    } else bMat.emissive.copy(WHITE);
    lampMat.opacity = 1 - day * 0.95;
    carMat.size = 2.4 + (1 - day) * 1.6;
    carMat.opacity = 0.35 + (1 - day) * 0.65;

    // partículas: cantidad, opacidad y color siguen a la estimación; la deriva, al viento.
    // Con menos calidad se dibujan menos (Q.particles), algo más grandes y opacas para no perder densidad.
    const qp = Q.particles, comp = 1 / Math.pow(qp, 0.3);
    const visible = Math.floor(PN * qp * (0.02 + 0.98 * smog));
    pGeo.setDrawRange(0, visible);
    pMat.opacity = Math.min(0.95, (0.15 + smog * 0.6) * (0.55 + 0.45 * day) * comp);
    pMat.size = (0.8 + smog * 1.2) * (0.6 + 0.4 * day) * comp;
    pMat.color.copy(day > 0.5 ? PM_DAY : PM_NIGHT).lerp(PM_CLEAN, 1 - smog);
    const speed = 1.5 + wind * 38;
    for (let i = 0; i < visible; i++) {
      const k = i * 3, sd = pSeed[i];
      pPos[k] += (speed * (0.6 + sd * 0.8)) * dt;
      pPos[k + 1] += Math.sin(time * 0.6 + sd * 40) * 0.6 * dt;
      if (pPos[k] > 160) pPos[k] = -160;
    }
    pGeo.attributes.position.needsUpdate = true;

    const nh = Q.hazeLayers, hk = Math.sqrt(hazeLayers.length / nh);
    hazeLayers.forEach((m, i) => {
      m.visible = i < nh;
      m.material.opacity = Math.min(0.85, Math.pow(smog, 1.3) * (0.42 - i * 0.03) * hk);
      m.material.color.copy(scene.fog.color);
      m.position.x = Math.sin(time * 0.02 + i) * 40 * (0.3 + wind);
    });

    // tráfico (con menos calidad, menos coches: Q.cars)
    const nCars = Math.max(EMER, Math.floor(CARS * Q.cars));
    carGeo.setDrawRange(0, nCars);
    for (let i = 0; i < nCars; i++) {
      const c = cars[i], j = i * 3;
      c.s += c.v * c.dir * dt;
      if (c.s > 500) c.s = -500; else if (c.s < -500) c.s = 500;
      const off = c.dir * 1.6;
      if (c.r.axis === 'x') { carPos[j] = c.s; carPos[j + 1] = GROUND_Y + 1; carPos[j + 2] = c.r.c + off; }
      else { carPos[j] = c.r.c + off; carPos[j + 1] = GROUND_Y + 1; carPos[j + 2] = -380 + c.s * 0.68; }
    }
    carGeo.attributes.position.needsUpdate = true;

    // --- crisis: balizas, vehículos de emergencia, reflectores y cartel
    const on = fx.alert > 0.001, any = on || fx.party > 0.001;
    roofPts.forEach((p, k) => {
      p.visible = on;
      if (on) roofMats[k].opacity = fx.alert * ((Math.sin(time * 6.5) > 0) === (k === 0) ? 1 : 0.12);
    });
    if (on) {
      const n = Math.floor(EMER * Math.min(1, fx.emergency));
      for (let i = 0; i < EMER; i++) {
        if (i < n) { const c = ((time * 7 + i * 0.37) | 0) % 2 ? RED : BLUE; carCol[i * 3] = c.r; carCol[i * 3 + 1] = c.g; carCol[i * 3 + 2] = c.b; }
        else { carCol[i * 3] = carBase[i * 3]; carCol[i * 3 + 1] = carBase[i * 3 + 1]; carCol[i * 3 + 2] = carBase[i * 3 + 2]; }
      }
      carGeo.attributes.color.needsUpdate = true; carsTinted = true;
    } else if (carsTinted) {
      carCol.set(carBase, 0); carGeo.attributes.color.needsUpdate = true; carsTinted = false;
    }
    searchlights.forEach((m, i) => {
      m.visible = any;
      if (!any) return;
      m.rotation.z = Math.sin(time * 0.55 + i * 1.7) * 0.4;
      m.rotation.x = Math.cos(time * 0.43 + i * 2.3) * 0.25 - 0.12;
      if (fx.party > fx.alert) m.material.color.setHSL((time * 0.2 + i * 0.21) % 1, 0.9, 0.6);
      else m.material.color.set(i % 2 ? '#ffffff' : '#ff3322');
      m.material.opacity = Math.max(fx.alert * (0.12 + 0.1 * strobe), fx.party * 0.2);
    });
    const bbOp = Math.max(fx.alert, fx.party);
    billboard.visible = bbOp > 0.01;
    billboard.material.opacity = bbOp * (0.86 + 0.14 * Math.sin(time * 23) * Math.sin(time * 3.1));
  }

  return { setState, setFx, update, sunLight: sun, outside, billboard: { canvas: bbCanvas, texture: bbTex, mesh: billboard } };
}
