// Air Guardian · laboratorio 3D: escena, modos (inmersivo y guiado), controles, HUD y misiones.
// Lo carga main.js (import dinámico) solo si el equipo tiene WebGL.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { DATA, predictPath, bandOf, smogLevel, MAE, LEAVES, iwsFromSlider, sliderFromIws, IWS_MIN, IWS_MAX } from './model.js';
import { buildCity } from './city.js';
import { buildLab, ROOM } from './lab.js';
import { SilhouettePass } from './fx.js';
import { createCrisis } from './crisis.js';
import { Q, PRESETS as QPRESETS, pixelRatio, sampleFrame, onQualityChange, getChoice, setChoice } from './quality.js';
import { $, fmt, clamp, esc, DEBUG } from './util.js';
import { touch } from './touch.js';

const RNG = DATA.ranges;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage = $('paperStage');
const modePick = $('modePick');

// ================================================================ estado
const S = { hour: 15, temp: 14, iws: 5.4, pm: 0, path: [0], leaf: 0 };
const discovered = new Set();
let refPm = null; // referencia para la misión del viento (misma hora y temperatura)
let mode = null;  // 'free' (inmersivo) | 'guided' (guiado) · null mientras se ve el periódico
let inLab = false;

// ================================================================ render
const EYE = 1.65;
const canvas = $('scene');
// Sin antialias del contexto salvo en calidad baja: con posprocesado se dibuja en un render target
// (que no lo usa), así que solo gastaría memoria.
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.antialias, powerPreference: 'high-performance' });
} catch (err) {
  err.agKind = 'webgl'; // boot.js muestra el aviso de equipo sin WebGL (el periódico sigue funcionando)
  throw err;
}
// Pérdida del contexto WebGL (suspensión del equipo, cambio de GPU, controlador reiniciado): se pausa el
// dibujo y se avisa. three.js vuelve a subir geometrías, texturas y shaders cuando el contexto vuelve.
let contextLost = false;
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); // permite que el navegador intente restaurarlo
  contextLost = true;
  $('glLost').hidden = false;
});
canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  $('glLost').hidden = true;
  boardsDirty = true;
});
$('glReload').addEventListener('click', () => location.reload());
renderer.setPixelRatio(pixelRatio());
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 4000);
camera.rotation.order = 'YXZ';
camera.position.set(0, EYE, 4.4);
// yaw/pitch = orientación mostrada; tYaw/tPitch = orientación pedida por el ratón (se suaviza hacia ella)
let yaw = 0, pitch = -0.06, tYaw = yaw, tPitch = pitch;
let baseFov = 68;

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

function resize(reframe = true) {
  const w = innerWidth, h = innerHeight, pr = pixelRatio();
  renderer.setPixelRatio(pr); composer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  baseFov = w / h < 0.9 ? 80 : 68;
  camera.fov = baseFov;
  camera.updateProjectionMatrix();
  if (reframe && mode === 'guided' && labApi && !tween && !crisis?.active) frameStop(STOPS[gi], true);
}
let city, labApi, crisis;
addEventListener('resize', () => resize());

// calidad: se aplica al arrancar y cada vez que cambia (menú o regulador automático)
function applyQuality() {
  silhouette.scale = Q.silScale;
  bloom.enabled = Q.bloom;
  document.body.classList.toggle('lowfx', !Q.blur);
  if (labApi) labApi.interact.forEach((it) => { if (it.light) it.light.visible = Q.accent; });
  resize(false);
  renderQualityMenu();
}
onQualityChange(applyQuality);
applyQuality();

const fontsReady = Promise.race([
  Promise.all(['700 52px Caveat', '800 40px "Libre Franklin"', '500 20px "Libre Franklin"'].map((f) => document.fonts.load(f))).catch(() => {}),
  new Promise((r) => setTimeout(r, 2500)),
]);
const ready = fontsReady.then(() => {
  city = buildCity(scene);
  labApi = buildLab(scene);
  buildLabels();
  pickables = labApi.interact.flatMap((i) => i.meshes);
  crisis = createCrisis({
    scene, S, setParams, labApi, city, panels: PANELS, reduceMotion,
    colors: Object.fromEntries(labApi.interact.map((i) => [i.id, i.color])),
    getMode: () => mode,
    complete,
    markDirty: () => { boardsDirty = true; },
    viewWindow: () => { tween = null; frameStop(CRISIS_VIEW); },
    onStart: () => {
      exitLock(); keys.clear(); vel.set(0, 0, 0); wasLocked = false;
      $('panel').hidden = true; $('zoom').hidden = true; $('cert').hidden = true;
      panelOpen = null; infoOpen = null; hovered = null;
      boardsDirty = true;
    },
    onEnd: (m) => { if (m) setMode(m); },
  });
  applyQuality();
  setParams({}, 'init');
  // compila los shaders mientras se lee el periódico (evita el tirón al entrar)
  const warmUp = renderer.extensions.has('KHR_parallel_shader_compile')
    ? renderer.compileAsync(scene, camera).catch(() => {})
    : new Promise((r) => setTimeout(() => { try { renderer.compile(scene, camera); } catch { /* se compilará al dibujar */ } r(); }, 50));
  Promise.race([warmUp, new Promise((r) => setTimeout(r, 4000))]).then(() => $('loading').classList.add('done'));
  requestAnimationFrame(loop);
  globalThis.AG_BOOT?.ready(); // desde aquí los errores se registran sin interrumpir
});

// ================================================================ etiquetas flotantes
const LABELS = {
  hour: ['Reloj', 'Hora del día'],
  temp: ['Termómetro', 'Temperatura'],
  iws: ['Acumulador eólico', 'Viento acumulado'],
  board: ['Corchera', 'Tendencias en directo'],
  tree: ['Holo-árbol', 'Cómo piensa el modelo'],
  paper: ['Periódico', 'Hallazgos del análisis'],
  alarm: ['Botón rojo', 'Simulador de crisis'],
};
const labelEls = {};
function buildLabels() {
  const host = $('labels');
  for (const it of labApi.interact) {
    const el = document.createElement('div');
    el.className = 'olabel';
    el.style.setProperty('--c', it.color);
    el.innerHTML = `<i></i><span><b></b><em></em><strong></strong></span>`;
    el.querySelector('b').textContent = LABELS[it.id][0];
    el.querySelector('em').textContent = LABELS[it.id][1];
    host.appendChild(el);
    el._s = el.querySelector('strong'); el._t = ''; el._o = -1;
    labelEls[it.id] = el;
  }
}
function labelValue(id) {
  if (id === 'hour') return `${String(S.hour).padStart(2, '0')}:00 h`;
  if (id === 'temp') return `${fmt(S.temp, 1)} °C`;
  if (id === 'iws') return `Iws ${fmt(S.iws, S.iws < 10 ? 1 : 0)}`;
  if (id === 'tree') return `${discovered.size}/${LEAVES.length} microclimas`;
  if (id === 'board') return 'clic para ampliar';
  if (id === 'alarm') return 'pulsar para empezar';
  return 'clic para leer';
}

// ================================================================ parámetros → estimación → todo lo demás
let lastPm = null, boardsDirty = true;
function setParams(p, source) {
  const prev = { ...S };
  Object.assign(S, p);
  S.hour = Math.round(clamp(S.hour, 0, 23));
  S.temp = clamp(S.temp, RNG.TEMP.min, RNG.TEMP.max);
  S.iws = clamp(S.iws, IWS_MIN, IWS_MAX);
  const r = predictPath(S.hour, S.temp, S.iws);
  S.pm = r.value; S.path = r.path; S.leaf = r.leaf;
  const newLeaf = !discovered.has(r.leaf);
  discovered.add(r.leaf);

  if (source === 'init' || prev.hour !== S.hour || prev.temp !== S.temp) refPm = S.pm;

  // HUD
  const band = bandOf(S.pm);
  $('bandName').textContent = band.name;
  $('bandDot').style.background = band.color;
  $('reading').style.setProperty('--band', band.color);
  $('maeValue').textContent = fmt(MAE, 0);
  $('meterMark').style.left = `${Math.min(100, (S.pm / 200) * 100)}%`;
  $('vHour').textContent = `${String(S.hour).padStart(2, '0')}:00 h`;
  $('vTemp').textContent = `${fmt(S.temp, 1)} °C`;
  $('vIws').textContent = fmt(S.iws, S.iws < 10 ? 1 : 0);
  $('rTemp').textContent = rangeNote('TEMP', S.temp);
  $('rIws').textContent = rangeNote('Iws', S.iws);
  $('rTemp').classList.toggle('warn', outOfRange('TEMP', S.temp));
  $('rIws').classList.toggle('warn', outOfRange('Iws', S.iws));
  if (lastPm !== null && Math.abs(lastPm - S.pm) > 0.05) {
    const d = S.pm - lastPm;
    const el = $('delta');
    el.textContent = `${d > 0 ? '▲ +' : '▼ −'}${fmt(Math.abs(d))} µg/m³ ${d > 0 ? 'más turbio' : 'más limpio'}`;
    el.className = 'hud-delta show ' + (d > 0 ? 'up' : 'down');
    clearTimeout(el._t); el._t = setTimeout(() => (el.className = 'hud-delta'), 2600);
  }
  lastPm = S.pm;
  $('leafCount').textContent = `${discovered.size}/${LEAVES.length}`;
  $('leafFill').style.width = `${(discovered.size / LEAVES.length) * 100}%`;
  if (newLeaf && source !== 'init' && source !== 'crisis') toast(`Nuevo microclima descubierto (${discovered.size}/${LEAVES.length})`, 'leaf');

  if (!$('panel').hidden) syncPanel();
  checkMissions(source, prev);
  boardsDirty = true;
}
function outOfRange(k, v) { return v < RNG[k].p1 || v > RNG[k].p99; }
function rangeNote(k, v) {
  const r = RNG[k];
  if (outOfRange(k, v)) return 'fuera de lo habitual: el modelo extrapola';
  return k === 'TEMP' ? `habitual ${fmt(r.p5)} a ${fmt(r.p95)} °C` : `habitual ${fmt(r.p5, 1)} a ${fmt(r.p95)}`;
}

// ================================================================ misiones
const MISSIONS = [
  { id: 'touch', t: 'Primer ajuste', d: 'Cambia cualquier objeto brillante.' },
  { id: 'wind', t: 'El barrendero invisible', d: 'Con la misma hora y temperatura, reduce la estimación a la mitad solo con el viento.' },
  { id: 'blue', t: 'Cielo azul', d: 'Consigue una estimación por debajo de 35 µg/m³.' },
  { id: 'dark', t: 'Día gris', d: 'Encuentra un escenario por encima de 175 µg/m³.' },
  { id: 'leaves', t: 'Cazador de microclimas', d: `Descubre 12 de los ${LEAVES.length} microclimas del árbol.` },
  { id: 'read', t: 'Analista', d: 'Amplía la corchera y el holo-árbol.' },
  { id: 'crisis', t: 'Gestor de crisis', d: 'Pulsa el botón rojo y estabiliza la ciudad.' },
];
const done = new Set();
const seen = new Set();
function renderMissions() {
  $('missionList').innerHTML = MISSIONS.map((m) => `<li class="${done.has(m.id) ? 'ok' : ''}"><i></i><span><b>${esc(m.t)}</b><small>${esc(m.d)}</small></span></li>`).join('');
  $('missionCount').textContent = `${done.size}/${MISSIONS.length}`;
}
function complete(id) {
  if (done.has(id)) return;
  done.add(id);
  renderMissions();
  const m = MISSIONS.find((x) => x.id === id);
  toast(`Misión cumplida: ${m.t}`, 'mission');
  if (done.size === MISSIONS.length) setTimeout(() => { $('cert').hidden = false; exitLock(); }, 1400);
}
function checkMissions(source, prev) {
  if (source === 'init' || source === 'crisis') return;
  complete('touch');
  if (S.pm < 35) complete('blue');
  if (S.pm > 175) complete('dark');
  if (discovered.size >= 12) complete('leaves');
  if (prev.iws !== S.iws && prev.hour === S.hour && prev.temp === S.temp && refPm && S.pm <= refPm / 2) complete('wind');
}
renderMissions();
$('missionToggle').addEventListener('click', () => {
  const m = $('missions');
  m.classList.toggle('collapsed');
  $('missionToggle').setAttribute('aria-expanded', String(!m.classList.contains('collapsed')));
});

let toastQ = [], toastBusy = false;
function toast(msg, kind = '') {
  toastQ.push([msg, kind]);
  if (!toastBusy) nextToast();
}
function nextToast() {
  const t = $('toast');
  if (!toastQ.length) { toastBusy = false; t.hidden = true; return; }
  toastBusy = true;
  const [msg, kind] = toastQ.shift();
  t.textContent = msg; t.className = kind; t.hidden = false;
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  setTimeout(nextToast, 2600);
}

// ================================================================ tarjeta de ajuste
// Doble uso: en modo inmersivo es un panel modal que se abre al usar un objeto;
// en modo guiado es una tarjeta fija abajo que acompaña al objeto destacado.
const PANELS = {
  hour: {
    kicker: 'Reloj de 24 h', title: 'Hora del día',
    desc: 'En los datos, la noche concentra más PM2.5 que la tarde: de madrugada el aire se queda pegado a la ciudad. El cielo del ventanal sigue a la hora; la bruma, a la estimación.',
    toS: (v) => v / 23, fromS: (s) => Math.round(s * 23), show: (v) => `${String(v).padStart(2, '0')}:00 h`,
    ticks: [0, 6, 12, 18, 23].map((h) => [h / 23, `${h} h`]), zone: null, range: 'Rango válido: 0 a 23 h.', step: 1 / 23,
  },
  temp: {
    kicker: 'Termómetro', title: 'Temperatura',
    desc: 'Sola apenas explica el PM2.5, pero el árbol la combina con el viento: los días fríos en calma suelen ser los más turbios.',
    toS: (v) => (v - RNG.TEMP.min) / (RNG.TEMP.max - RNG.TEMP.min), fromS: (s) => Math.round((RNG.TEMP.min + s * (RNG.TEMP.max - RNG.TEMP.min)) * 2) / 2,
    show: (v) => `${fmt(v, 1)} °C`, step: 0.5 / (RNG.TEMP.max - RNG.TEMP.min),
    ticks: [-15, 0, 15, 30, 40].map((v) => [(v - RNG.TEMP.min) / (RNG.TEMP.max - RNG.TEMP.min), `${v}°`]),
    zone: [RNG.TEMP.p5, RNG.TEMP.p95],
    range: `Registrado en 2010–14: ${fmt(RNG.TEMP.min)} a ${fmt(RNG.TEMP.max)} °C. La franja clara marca el 90 % central (${fmt(RNG.TEMP.p5)} a ${fmt(RNG.TEMP.p95)} °C).`,
  },
  iws: {
    kicker: 'Acumulador eólico', title: 'Viento acumulado (Iws)',
    desc: 'El depósito se llena mientras el viento sopla en la misma dirección y se vacía cuando cambia. Cuanto más lleno, más tiempo lleva el viento barriendo la ciudad.',
    toS: (v) => sliderFromIws(v), fromS: (s) => iwsFromSlider(s), show: (v) => `${fmt(v, v < 10 ? 1 : 0)} m/s acum.`, step: 0.004,
    ticks: [1, 5, 20, 100, 400].map((v) => [sliderFromIws(v), String(v)]),
    zone: [RNG.Iws.p5, RNG.Iws.p95],
    range: `Escala logarítmica. Registrado: ${fmt(RNG.Iws.min, 2)} a ${fmt(RNG.Iws.max)}. Franja clara: 90 % central (${fmt(RNG.Iws.p5, 1)} a ${fmt(RNG.Iws.p95)}). Mediana: ${fmt(RNG.Iws.p50, 1)}.`,
  },
};
// Objetos que no son parámetros: la tarjeta explica y ofrece una acción.
const INFO = {
  window: {
    color: '#9fd3ff', kicker: 'Vista a Pekín', title: 'El ventanal',
    desc: 'La bruma, el color del cielo, las partículas y la distancia a la que se ven las montañas siguen a la estimación del modelo. Cambia un parámetro y observa la ciudad.',
  },
  board: {
    color: '#f3b23a', kicker: 'Corchera', title: 'Tendencias en directo',
    desc: 'Cinco tarjetas comparan las medias reales de 2010–2014 (en gris) con lo que estima el modelo con tus valores (en color). Se redibujan con cada cambio.',
    actions: [['Ampliar la corchera', () => openZoom('board')]],
  },
  tree: {
    color: '#7fe8ff', kicker: 'Holo-árbol', title: 'Cómo piensa el modelo',
    desc: `El árbol hace hasta ${DATA.model.max_depth} preguntas sobre la hora, la temperatura y el viento. Tu escenario recorre el camino iluminado hasta uno de los ${LEAVES.length} microclimas.`,
    actions: [['Ampliar el árbol', () => openZoom('tree')]],
  },
  alarm: {
    color: '#ff4d4d', kicker: 'Simulador de emergencias', title: 'El botón rojo',
    desc: 'Lanza un episodio de contaminación extrema: sirenas, alerta en la ciudad y gente que enferma. Tendrás que mover la hora, la temperatura o el viento hasta estabilizar Pekín.',
    actions: [['Iniciar la simulación', () => crisis.start()]],
  },
  paper: {
    color: '#ffffff', kicker: 'Periódico', title: 'El Observador del Aire',
    desc: 'La portada resume los patrones que encontramos en los datos de 2010 a 2014: hora, estación, temperatura y viento.',
    actions: [['Leer el periódico', () => showPaper()]],
  },
};
const PRESETS = [
  { n: 'Noche de invierno en calma', p: { hour: 23, temp: -2, iws: 0.9 } },
  { n: 'Tarde de verano con brisa', p: { hour: 15, temp: 29, iws: 25 } },
  { n: 'Mañana tras un frente del noroeste', p: { hour: 9, temp: 2, iws: 180 } },
  { n: 'Noche de otoño sin viento', p: { hour: 22, temp: 12, iws: 0.9 } },
];
let panelOpen = null; // id del parámetro que muestra la tarjeta (hour/temp/iws) o null
let infoOpen = null;  // id del objeto informativo que muestra la tarjeta en modo guiado
let wasLocked = false;
const slider = $('panelSlider');

function fillCard({ color, kicker, title, desc, param }) {
  const p = $('panel');
  p.hidden = false;
  p.setAttribute('aria-modal', mode === 'guided' ? 'false' : 'true');
  p.style.setProperty('--c', color);
  $('panelKicker').textContent = kicker;
  $('panelTitle').textContent = title;
  $('panelDesc').textContent = desc;
  $('panelParam').hidden = !param;
  $('panelValue').hidden = !param;
  $('presets').hidden = !param;
  const card = p.querySelector('.panel-card');
  card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
}
function openPanel(id) {
  const cfg = PANELS[id];
  panelOpen = id; infoOpen = null;
  if (mode === 'free') { wasLocked = wasLocked || locked; exitLock(); }
  fillCard({ color: labApi.interact.find((i) => i.id === id).color, kicker: cfg.kicker, title: cfg.title, desc: cfg.desc, param: true });
  $('panelActions').hidden = true;
  $('panelRange').textContent = cfg.range;
  slider.step = cfg.step;
  const z = $('sliderZone');
  if (cfg.zone) { const a = cfg.toS(cfg.zone[0]), b = cfg.toS(cfg.zone[1]); z.hidden = false; z.style.left = `${a * 100}%`; z.style.width = `${(b - a) * 100}%`; }
  else z.hidden = true;
  $('sliderTicks').innerHTML = cfg.ticks.map(([s, l]) => `<span style="left:${s * 100}%">${esc(l)}</span>`).join('');
  $('presetList').innerHTML = PRESETS.map((p, i) => `<button data-preset="${i}">${esc(p.n)}</button>`).join('');
  syncPanel();
  if (mode === 'free' && !touch.on) slider.focus({ preventScroll: true });
}
function openInfo(id) {
  const cfg = INFO[id];
  panelOpen = null; infoOpen = id;
  fillCard({ ...cfg, param: false });
  const acts = $('panelActions');
  acts.hidden = false;
  if (id === 'window') {
    // accesos directos a los tres parámetros, con su valor actual
    acts.innerHTML = ['hour', 'temp', 'iws'].map((k) => `<button class="chip" data-goto="${k}" style="--c:${labApi.interact.find((i) => i.id === k).color}"><b>${esc(LABELS[k][1])}</b><span data-chip="${k}">${esc(labelValue(k))}</span></button>`).join('');
  } else {
    acts.innerHTML = cfg.actions.map(([t], i) => `<button class="cta small" data-act="${i}">${esc(t)} →</button>`).join('');
  }
  syncPanel();
}
function syncPanel() {
  if (panelOpen) {
    const cfg = PANELS[panelOpen];
    slider.value = cfg.toS(S[panelOpen]);
    $('panelValue').textContent = cfg.show(S[panelOpen]);
  }
  if (infoOpen === 'window') document.querySelectorAll('[data-chip]').forEach((el) => (el.textContent = labelValue(el.dataset.chip)));
  const band = bandOf(S.pm);
  $('panelPm').textContent = `${fmt(S.pm)} µg/m³ · ${band.name}`;
  $('panelPm').style.color = band.color;
}
slider.addEventListener('input', () => setParams({ [panelOpen]: PANELS[panelOpen].fromS(Number(slider.value)) }, 'panel'));
$('presetList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-preset]');
  if (b) setParams(PRESETS[b.dataset.preset].p, 'preset');
});
$('panelActions').addEventListener('click', (e) => {
  const g = e.target.closest('[data-goto]');
  if (g) return guideGoId(g.dataset.goto);
  const a = e.target.closest('[data-act]');
  if (a && infoOpen) INFO[infoOpen].actions[a.dataset.act][1]();
});
function closePanel(gesture = false) {
  if (mode === 'guided') return; // en modo guiado la tarjeta siempre acompaña al objeto
  $('panel').hidden = true; panelOpen = null; infoOpen = null;
  if (gesture && wasLocked) requestLock(); // vuelve a dar el control sin un clic extra
  wasLocked = false;
}
$('panelClose').addEventListener('click', () => closePanel(true));
$('panel').addEventListener('click', (e) => { if (e.target.id === 'panel') closePanel(true); });

// zoom de corchera / árbol
function openZoom(id) {
  if (mode === 'free') { wasLocked = wasLocked || locked; exitLock(); }
  const host = $('zoomHost');
  host.innerHTML = '';
  host.appendChild(id === 'board' ? labApi.parts.cork.canvas : labApi.parts.holo.canvas);
  $('zoomNote').textContent = id === 'board'
    ? 'Las líneas de color son el modelo evaluado con tus valores actuales; las grises, las medias reales de 2010–2014. Se actualizan en directo.'
    : 'Cada pregunta del árbol divide los datos en dos. Tu escenario recorre el camino iluminado hasta un microclima: su valor es la media de las horas de entrenamiento que cayeron ahí.';
  $('zoom').hidden = false;
  seen.add(id);
  if (seen.has('board') && seen.has('tree')) complete('read');
}
function closeZoom(gesture = false) {
  $('zoom').hidden = true;
  if (gesture && mode === 'free' && wasLocked && $('panel').hidden) { requestLock(); wasLocked = false; }
}
$('zoomClose').addEventListener('click', () => closeZoom(true));
$('zoom').addEventListener('click', (e) => { if (e.target.id === 'zoom') closeZoom(true); });
$('certClose').addEventListener('click', () => ($('cert').hidden = true));

function useObject(id) {
  if (mode === 'guided' && id !== STOPS[gi].id) return guideGoId(id);
  if (PANELS[id]) { if (mode === 'free') openPanel(id); }
  else if (id === 'board' || id === 'tree') openZoom(id);
  else if (id === 'paper') showPaper();
  else if (id === 'alarm') crisis.start();
}

// ================================================================ entrar / periódico / modos
/** Entra al laboratorio desde el periódico (main.js conecta los botones [data-mode]). */
export function enterLab(m) {
  if (!labApi) { ready.then(() => enterLab(m)); return; }
  stage.classList.add('leave'); modePick.classList.add('leave');
  setTimeout(() => {
    stage.hidden = true; modePick.hidden = true;
    stage.classList.remove('leave', 'spin'); modePick.classList.remove('leave');
  }, reduceMotion ? 0 : 700);
  $('hud').hidden = false;
  inLab = true;
  setMode(m, true);
}
function showPaper() {
  exitLock();
  keys.clear();
  stage.hidden = false; modePick.hidden = false;
  stage.scrollTop = 0;
  inLab = false;
}
function setMode(m, entering = false) {
  mode = m;
  document.body.classList.toggle('guided', m === 'guided');
  document.body.classList.toggle('free', m === 'free');
  $('modeTitle').textContent = m === 'guided' ? 'Pasar a modo libre' : 'Pasar a modo guiado';
  $('modeSub').textContent = m === 'guided' ? 'Muévete en primera persona' : 'Recorre los objetos con flechas';
  keys.clear(); vel.set(0, 0, 0);
  if (m === 'guided') {
    exitLock(); wasLocked = false;
    $('zoom').hidden = true;
    $('missions').classList.add('collapsed'); $('missionToggle').setAttribute('aria-expanded', 'false'); // deja libre la flecha derecha
    guideGo(entering ? 0 : nearestStop());
    if (entering) setTimeout(() => toast('Usa las flechas ◀ ▶ para recorrer los objetos'), 900);
  } else {
    $('panel').hidden = true; panelOpen = null; infoOpen = null;
    const roomy = innerWidth > 980 && innerHeight > 620; // en pantallas pequeñas las misiones empiezan plegadas
    $('missions').classList.toggle('collapsed', !roomy); $('missionToggle').setAttribute('aria-expanded', String(roomy));
    tween = null; tYaw = yaw; tPitch = pitch;
    if (touch.on) setTimeout(() => toast('Joystick para caminar · arrastra para mirar · toca un objeto'), entering ? 900 : 200);
  }
}
$('modeBtn').addEventListener('click', () => setMode(mode === 'guided' ? 'free' : 'guided'));

// ================================================================ modo guiado
// Paradas en el orden en que aparecen al girar a la derecha desde el ventanal.
const STOPS = [
  { id: 'window', name: 'Ventanal', pos: [0, EYE, -0.6], at: [0, 2.6, -30], flat: true },
  { id: 'iws', name: 'Acumulador', pos: [2.45, 1.95, 1.55], at: [4.3, 2.15, -3.5] },
  { id: 'alarm', name: 'Botón rojo', pos: [5.75, 1.95, -0.85], at: [ROOM.x1 - 0.75, 1.55, -2.9] },
  { id: 'board', name: 'Corchera', pos: [4.3, 1.85, 1.4], at: [ROOM.x1, 2.4, 1.4] },
  { id: 'paper', name: 'Periódico', pos: [0, 1.95, 3.35], at: [0, 1.25, 5.55] },
  { id: 'tree', name: 'Holo-árbol', pos: [-5.35, 1.85, 3.4], at: [ROOM.x0, 2.35, 3.4] },
  { id: 'hour', name: 'Reloj', pos: [-5.0, 1.8, -2.0], at: [ROOM.x0, 2.55, -2.6] },
  { id: 'temp', name: 'Termómetro', pos: [-2.55, 1.85, 0.95], at: [-4.2, 1.8, -3.6] },
];
let gi = 0;
// Vista del ventanal durante la crisis: algo desplazada para que el cartel de la ciudad no quede
// partido por el montante central.
const CRISIS_VIEW = { id: 'window', pos: [1.5, EYE, -0.9], at: [1.5, 3.3, -30], flat: true };
function guideGo(i) {
  gi = (i + STOPS.length) % STOPS.length;
  const st = STOPS[gi];
  if (PANELS[st.id]) openPanel(st.id); else openInfo(st.id);
  const n = STOPS.length;
  $('guidePrevName').textContent = STOPS[(gi - 1 + n) % n].name;
  $('guideNextName').textContent = STOPS[(gi + 1) % n].name;
  $('guideSteps').innerHTML = STOPS.map((s, k) => `<i class="${k === gi ? 'on' : ''}" title="${esc(s.name)}"></i>`).join('') + `<span>${gi + 1} / ${n}</span>`;
  frameStop(st);
}
function guideGoId(id) {
  const i = STOPS.findIndex((s) => s.id === id);
  if (i >= 0) guideGo(i);
}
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
function frameStop(st, instant = false) {
  const to = new THREE.Vector3(...st.pos), at = new THREE.Vector3(...st.at);
  const d = at.clone().sub(to);
  let ty = Math.atan2(-d.x, -d.z);
  let tp = Math.atan2(d.y, Math.hypot(d.x, d.z));
  if (mode === 'guided' && !st.flat) {
    const f = freeArea(), tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    tp -= Math.atan(f.y * tv);
    ty += Math.atan(f.x * tv * camera.aspect);
  }
  startTween(to, ty, tp, instant);
}
function nearestStop() {
  const f = new THREE.Vector3(); camera.getWorldDirection(f);
  let best = 0, bs = Infinity;
  STOPS.forEach((s, i) => {
    const v = new THREE.Vector3(...s.at).sub(camera.position);
    const score = f.angleTo(v.clone().normalize()) + Math.min(v.length(), 30) * 0.03;
    if (score < bs) { bs = score; best = i; }
  });
  return best;
}
$('guidePrev').addEventListener('click', () => guideGo(gi - 1));
$('guideNext').addEventListener('click', () => guideGo(gi + 1));
$('windowBtn').addEventListener('click', () => guideGo(0));

// ================================================================ controles
const keys = new Set();
let locked = false, skipMoves = 0;
function exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }
function requestLock() {
  if (touch.on || mode !== 'free' || !canvas.requestPointerLock || locked) return;
  const plain = () => { try { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch { /* sigue el modo arrastre */ } };
  try {
    // movimiento "en bruto" (sin aceleración del sistema) donde el navegador lo permite
    const p = canvas.requestPointerLock({ unadjustedMovement: true });
    if (p && p.catch) p.catch(plain);
  } catch { plain(); }
}
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  document.body.classList.toggle('locked', locked);
  if (locked) { skipMoves = 2; tYaw = yaw; tPitch = pitch; }
  else keys.clear();
});
document.addEventListener('pointerlockerror', () => { locked = false; });

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'];
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type === 'range' && !['KeyW', 'KeyS', 'KeyA', 'KeyD'].includes(e.code)) return;
  if (e.code === 'Escape') {
    if (crisis?.active) return;
    if (!$('zoom').hidden) closeZoom(); else closePanel();
    $('cert').hidden = true;
    return;
  }
  if (!inLab || !$('zoom').hidden || crisis?.active) return;
  if (mode === 'guided') {
    if (e.code === 'ArrowLeft') { e.preventDefault(); guideGo(gi - 1); }
    if (e.code === 'ArrowRight') { e.preventDefault(); guideGo(gi + 1); }
    return;
  }
  if (panelOpen) return;
  if (e.code === 'KeyE' && hovered) { useObject(hovered); return; }
  if (MOVE_KEYS.includes(e.code)) { keys.add(e.code); e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const SENS_LOCK = 0.0022, SENS_DRAG = 0.0034, SENS_TOUCH = 0.006;
let drag = null;
const mouse = new THREE.Vector2(0, 0);
canvas.addEventListener('pointerdown', (e) => {
  if (drag && drag.id !== e.pointerId) return; // un segundo dedo no roba la mirada
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, touch: e.pointerType !== 'mouse' };
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (!locked) canvas.setPointerCapture(e.pointerId);
});
// Con el ratón capturado, el giro viene de movementX/Y. Se descartan los primeros eventos
// tras capturar y los saltos absurdos (algunos navegadores envían un pico al bloquear).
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
  // Ratón: misma dirección que con el ratón capturado (no hay que "reaprender" al pasar de uno a otro).
  // Táctil: se arrastra el mundo, como en un mapa.
  if (drag.touch) look(-dx, -dy, SENS_TOUCH); else look(dx, dy, SENS_DRAG);
});
canvas.addEventListener('pointercancel', (e) => { if (drag && drag.id === e.pointerId) drag = null; });
canvas.addEventListener('pointerup', (e) => {
  if (drag && drag.id !== e.pointerId) return;
  const click = drag && drag.moved < (drag.touch ? 12 : 6);
  drag = null;
  if (!click || !inLab || crisis.active) return;
  pick();
  if (hovered) useObject(hovered);
  else if (mode === 'free') requestLock();
});
function look(dx, dy, k) {
  if (crisis?.active) return;
  if (tween) { tween = null; tYaw = yaw; tPitch = pitch; }
  tYaw -= dx * k;
  tPitch = clamp(tPitch - dy * k, -1.35, 1.35);
}
canvas.addEventListener('wheel', (e) => {
  if (!hovered || !PANELS[hovered] || crisis.active) return;
  e.preventDefault();
  const dir = e.deltaY < 0 ? 1 : -1;
  if (hovered === 'hour') setParams({ hour: (S.hour + dir + 24) % 24 }, 'wheel');
  else if (hovered === 'temp') setParams({ temp: S.temp + dir }, 'wheel');
  else setParams({ iws: iwsFromSlider(clamp(sliderFromIws(S.iws) + dir * 0.03, 0, 1)) }, 'wheel');
}, { passive: false });

// viajes de cámara (barra "Ir a" del modo inmersivo y flechas del modo guiado)
let tween = null;
function startTween(to, ty, tp, instant = false) {
  let dy = ty - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  if (instant || reduceMotion) {
    camera.position.copy(to); yaw = tYaw = yaw + dy; pitch = tPitch = tp; tween = null; return;
  }
  const dist = camera.position.distanceTo(to);
  tween = { from: camera.position.clone(), to, y0: yaw, y1: yaw + dy, p0: pitch, p1: tp, t: 0, dur: clamp(0.65 + dist * 0.09 + Math.abs(dy) * 0.12, 0.8, 1.7) };
}
document.querySelector('.hud-travel').addEventListener('click', (e) => {
  const tr = e.currentTarget;
  if (e.target.closest('#travelToggle')) {
    tr.classList.toggle('open');
    $('travelToggle').setAttribute('aria-expanded', String(tr.classList.contains('open')));
    return;
  }
  const b = e.target.closest('[data-go]');
  if (!b) return;
  tr.classList.remove('open'); $('travelToggle').setAttribute('aria-expanded', 'false');
  if (b.dataset.go === 'paper') return showPaper();
  frameStop(STOPS.find((s) => s.id === b.dataset.go));
});
document.querySelector('.hud-params').addEventListener('click', (e) => {
  const b = e.target.closest('[data-open]');
  if (b) openPanel(b.dataset.open);
});

// ================================================================ joystick táctil (modo inmersivo)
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
  if (tween) { tween = null; tYaw = yaw; tPitch = pitch; }
});
stickEl.addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) moveStick(e); });
function endStick(e) {
  if (e.pointerId !== stick.id) return;
  stick.id = null; stick.x = stick.y = 0;
  knob.style.transform = ''; stickEl.classList.remove('on');
}
stickEl.addEventListener('pointerup', endStick);
stickEl.addEventListener('pointercancel', endStick);

// ================================================================ menú de calidad gráfica
function renderQualityMenu() {
  const c = getChoice();
  document.querySelectorAll('#qualityMenu [data-q]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.q === c)));
  const fps = Q.fps ? ` · ${fmt(Q.fps)} FPS` : '';
  const res = Q.scale < 0.999 ? ` · resolución ${fmt(Q.scale * 100)} %` : '';
  const note = (Q.tier === 'low') !== Q.lambert ? ' Los materiales simplificados cambian al recargar la página.' : '';
  $('qualityNow').textContent = `Ahora: ${QPRESETS[Q.tier].name}${fps}${res}.${note}`;
}
$('qualityBtn').addEventListener('click', () => {
  const m = $('qualityMenu');
  m.hidden = !m.hidden;
  $('qualityBtn').setAttribute('aria-expanded', String(!m.hidden));
  if (!m.hidden) { exitLock(); renderQualityMenu(); }
});
$('qualityMenu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-q]');
  if (b) setChoice(b.dataset.q);
});

// ================================================================ colisiones
const PR = 0.35; // radio del jugador
function collide(p) {
  p.x = clamp(p.x, ROOM.x0 + 0.5, ROOM.x1 - 0.5);
  p.z = clamp(p.z, ROOM.z0 + 0.7, ROOM.z1 - 0.5);
  for (const o of labApi.obstacles) {
    if (o.r !== undefined) {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + PR;
      if (d < m && d > 1e-6) { p.x = o.x + (dx / d) * m; p.z = o.z + (dz / d) * m; }
      continue;
    }
    const cx = clamp(p.x, o.x0, o.x1), cz = clamp(p.z, o.z0, o.z1);
    const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d >= PR) continue;
    if (d > 1e-6) { p.x = cx + (dx / d) * PR; p.z = cz + (dz / d) * PR; }
    else { // dentro del mueble: sale por el lado más cercano
      const l = p.x - o.x0, r = o.x1 - p.x, f = p.z - o.z0, b = o.z1 - p.z, mn = Math.min(l, r, f, b);
      if (mn === l) p.x = o.x0 - PR; else if (mn === r) p.x = o.x1 + PR; else if (mn === f) p.z = o.z0 - PR; else p.z = o.z1 + PR;
    }
  }
}

// ================================================================ raycast
const ray = new THREE.Raycaster();
let hovered = null, pickables = [];
const CENTER = new THREE.Vector2(0, 0);
function pick() {
  if (!labApi) return;
  ray.setFromCamera(locked ? CENTER : mouse, camera);
  ray.far = 9;
  const hit = ray.intersectObjects(pickables, false)[0];
  hovered = hit ? hit.object.userData.id : null;
}

// ================================================================ bucle
const clock = new THREE.Timer();
const vis = { smog: 0.45, hour: 15, wind: 0, liquid: 0, pm: 0 };
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), wish = new THREE.Vector3(), vel = new THREE.Vector3();
const WHITE = new THREE.Color('#ffffff');
let bobPhase = 0, bobAmp = 0, selId = undefined, hintOn = null;

let lastT = 0, warm = 0, lastMenu = 0;
const hudCache = { pm: null, fill: -1 };
function loop(now = performance.now()) {
  requestAnimationFrame(loop);
  // límite de FPS (calidad media/baja): en pantallas de 90–144 Hz se dibuja a ~60 y se ahorra batería
  if (Q.fpsCap) {
    const iv = 1000 / Q.fpsCap, el = now - lastT;
    if (el < iv - 1.5) return;
    lastT = el > iv * 4 ? now : lastT + iv * Math.max(1, Math.floor((el + 1.5) / iv));
  }
  // mientras el periódico tapa la escena no se dibuja nada (salvo los primeros fotogramas, que suben
  // texturas y geometrías a la GPU)
  const covered = !stage.hidden && !stage.classList.contains('leave');
  // el reloj usa performance.now(): la marca de tiempo de rAF puede ser anterior al arranque del
  // reloj en los primeros fotogramas y daría un paso negativo
  clock.update();
  if (contextLost || (covered && warm >= 2)) return;
  warm++;
  const raw = Math.max(0, clock.getDelta());
  const dt = Math.min(0.05, raw);
  const time = clock.getElapsed();
  if (inLab && !covered) sampleFrame(raw);
  const free = inLab && mode === 'free' && !crisis.active;

  // --- teclado → velocidad deseada (con aceleración y frenada suaves)
  wish.set(0, 0, 0);
  if (free && !panelOpen) {
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    if (keys.has('KeyW') || keys.has('ArrowUp')) wish.add(fwd);
    if (keys.has('KeyS') || keys.has('ArrowDown')) wish.sub(fwd);
    if (keys.has('KeyD') || keys.has('ArrowRight')) wish.add(right);
    if (keys.has('KeyA') || keys.has('ArrowLeft')) wish.sub(right);
  }
  // joystick: la inclinación marca la velocidad (al fondo, casi como correr)
  const sMag = Math.min(1, Math.hypot(stick.x, stick.y));
  const useStick = free && !panelOpen && stick.id !== null && sMag > 0.12 && wish.lengthSq() === 0;
  if (useStick) wish.addScaledVector(fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)), -stick.y).addScaledVector(right.set(Math.cos(yaw), 0, -Math.sin(yaw)), stick.x);
  const moving = wish.lengthSq() > 1e-6;
  const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || (useStick && sMag > 0.92);
  if (moving) { wish.normalize().multiplyScalar(useStick ? 1.2 + 3.4 * sMag : (run ? 5.4 : 3.1)); if (tween) { tween = null; tYaw = yaw; tPitch = pitch; } }

  // --- cámara
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / tween.dur);
    const t = tween.t, k = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    camera.position.lerpVectors(tween.from, tween.to, k);
    yaw = tYaw = tween.y0 + (tween.y1 - tween.y0) * k;
    pitch = tPitch = tween.p0 + (tween.p1 - tween.p0) * k;
    if (tween.t >= 1) tween = null;
  } else {
    const kl = 1 - Math.exp(-dt * 30); // suavizado muy corto: quita tirones sin notar retraso
    yaw += (tYaw - yaw) * kl; pitch += (tPitch - pitch) * kl;
    if (free) {
      vel.lerp(wish, 1 - Math.exp(-dt * (moving ? 9 : 11)));
      if (vel.lengthSq() > 1e-5) { camera.position.addScaledVector(vel, dt); collide(camera.position); }
      else vel.set(0, 0, 0);
      const sp = vel.length();
      bobPhase += dt * sp * 4.3;
      bobAmp += ((sp > 0.25 ? Math.min(1, sp / 3.1) : 0) - bobAmp) * (1 - Math.exp(-dt * 8));
      const ty = EYE + Math.sin(bobPhase) * 0.024 * bobAmp;
      camera.position.y += (ty - camera.position.y) * (1 - Math.exp(-dt * 12));
      const fovT = baseFov + (run && sp > 3.6 ? 5 : 0);
      if (Math.abs(camera.fov - fovT) > 0.01) { camera.fov += (fovT - camera.fov) * (1 - Math.exp(-dt * 6)); camera.updateProjectionMatrix(); }
    }
  }
  crisis.update(dt, time);
  const sr = crisis.shakeRot;
  camera.rotation.set(pitch + sr.x, yaw + sr.y, sr.z);

  // --- atmósfera: se suaviza hacia la estimación
  const k = 1 - Math.exp(-dt * 3);
  vis.smog += (smogLevel(S.pm) - vis.smog) * k;
  let dh = S.hour - vis.hour; if (dh > 12) dh -= 24; if (dh < -12) dh += 24;
  vis.hour = (vis.hour + dh * k + 24) % 24;
  vis.wind += (sliderFromIws(S.iws) - vis.wind) * k;
  vis.pm += (S.pm - vis.pm) * Math.min(1, k * 1.6);
  city.setState({ smog: vis.smog, hour: vis.hour, wind: vis.wind });
  city.update(dt, time);

  // --- luz del ventanal: toma el color del horizonte y se apaga con la noche y con la bruma
  const P = labApi.parts, out = city.outside;
  P.windowLight.color.copy(out.horizon).lerp(WHITE, 0.35);
  P.windowLight.intensity = 0.12 + out.day * (1.05 - out.smog * 0.6);

  // --- objetos
  P.hand.rotation.z = -((vis.hour / 24) * Math.PI * 2 + Math.PI / 2);
  vis.liquid += (0.062 + 2.387 * P.thermoY(S.temp) - vis.liquid) * k;
  P.liquid.scale.y = Math.max(0.02, vis.liquid);
  P.liquidM.color.setHSL(0.0 + (S.temp < 5 ? 0.58 : 0), 0.8, 0.55);
  P.liquidM.emissive.copy(P.liquidM.color);
  P.fill.scale.y = Math.max(0.03, vis.wind * (P.tankH - 0.1));
  P.blades.rotation.z -= dt * (0.4 + vis.wind * 14);
  P.swirl.rotation.y += dt * (0.5 + vis.wind * 6);
  P.swirl.children.forEach((c, i) => (c.visible = vis.wind * 3 > i * 0.6));
  P.rackLeds[0].emissiveIntensity = Math.sin(time * 5.3) > 0.1 ? 1.8 : 0.5;
  P.rackLeds[1].emissiveIntensity = Math.sin(time * 3.1 + 1.3) > 0.4 ? 1.8 : 0.5;

  // --- objeto apuntado, silueta y brillo
  if (inLab && !panelOpen && !crisis.active && (locked || !touch.on)) pick();
  else if (!inLab || crisis.active) hovered = null;
  const sel = crisis.active ? null : mode === 'guided' ? STOPS[gi].id : (free && !panelOpen ? hovered : null);
  if (sel !== selId) {
    selId = sel;
    const it = labApi.interact.find((i) => i.id === sel);
    silhouette.select(it ? [it.group] : [], it && it.color);
  }
  const pulse = 0.5 + 0.5 * Math.sin(time * 2.6);
  silhouette.uniforms.strength.value = 0.7 + 0.3 * pulse;
  for (const it of labApi.interact) {
    const hv = hovered === it.id || selId === it.id;
    it.glowMats.forEach((m) => (m.emissiveIntensity = hv ? 1.15 : 0.45 + pulse * 0.45));
    if (it.ring) { it.ring.material.opacity = Math.min(1, it.lightK + 0.25) * (hv ? 0.9 : 0.35 + pulse * 0.4); it.ring.scale.setScalar(1 + pulse * 0.06); }
    if (it.light) it.light.intensity = it.lightK * (hv ? 1.9 : 0.8 + pulse * 0.7);
  }

  // --- pizarras y pantallas (como mucho ~6 veces por segundo)
  if (boardsDirty && (!loop.lastB || time - loop.lastB > Q.boardsEvery)) {
    boardsDirty = false; loop.lastB = time;
    P.cork.draw(S);
    P.holo.draw(S, discovered);
    P.led.draw(S.pm, crisis.active && crisis.phase !== 'win' && crisis.phase !== 'summary');
    P.gauge.draw(S.iws);
    P.monitors.forEach((m) => m.draw(S));
  }

  // --- HUD (solo se toca el DOM cuando el valor cambia)
  const pmR = Math.round(vis.pm);
  if (pmR !== hudCache.pm) { hudCache.pm = pmR; $('pmValue').textContent = fmt(pmR); }
  const fill = Math.round(Math.min(100, (vis.pm / 200) * 100) * 4) / 4;
  if (fill !== hudCache.fill) { hudCache.fill = fill; $('meterFill').style.clipPath = `inset(0 ${100 - fill}% 0 0 round 99px)`; }
  if (inLab) updateLabels();
  if (!$('qualityMenu').hidden && time - lastMenu > 1) { lastMenu = time; renderQualityMenu(); }
  const pr = $('prompt');
  if (hovered && free && !panelOpen) {
    pr.hidden = false;
    pr.textContent = PANELS[hovered] ? `Clic: ajustar ${LABELS[hovered][1].toLowerCase()} · Rueda: ajuste rápido` : `Clic: ${hovered === 'paper' ? 'leer el periódico' : hovered === 'alarm' ? 'iniciar la simulación de crisis' : 'ampliar'}`;
    canvas.style.cursor = 'pointer';
  } else {
    pr.hidden = true;
    canvas.style.cursor = locked ? 'none' : hovered ? 'pointer' : (free ? 'crosshair' : 'grab');
  }
  // aviso "haz clic para tomar el control" cuando el ratón está libre en modo inmersivo
  const hint = free && !locked && !touch.on && !drag && $('panel').hidden && $('zoom').hidden && $('cert').hidden;
  if (hint !== hintOn) { hintOn = hint; $('lookHint').classList.toggle('show', hint); }

  // temblor: desplazamiento solo durante el render (no se acumula en la posición)
  camera.position.add(crisis.shakePos);
  if (Q.post) composer.render(); else renderer.render(scene, camera);
  camera.position.sub(crisis.shakePos);
}

const proj = new THREE.Vector3();
function updateLabels() {
  for (const it of labApi.interact) {
    const el = labelEls[it.id];
    proj.copy(it.anchor).project(camera);
    const dist = camera.position.distanceTo(it.anchor);
    const vis2 = proj.z < 1 && Math.abs(proj.x) < 1.2 && Math.abs(proj.y) < 1.2 && inLab && !crisis.active && dist < 16 && !(mode === 'guided' && selId === it.id);
    if (!vis2) { if (el._o !== 0) { el._o = 0; el.style.opacity = 0; } continue; }
    const x = (proj.x * 0.5 + 0.5) * innerWidth, y = (-proj.y * 0.5 + 0.5) * innerHeight;
    const s = Math.max(0.65, Math.min(1.1, 6 / dist)) * (innerWidth < 720 ? 0.8 : 1);
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${s.toFixed(3)})`;
    const o = Math.round(Math.min(1, (16 - dist) / 4) * 50) / 50;
    if (o !== el._o) { el._o = o; el.style.opacity = o; }
    el.classList.toggle('hot', hovered === it.id || selId === it.id);
    const t = labelValue(it.id);
    if (t !== el._t) { el._t = t; el._s.textContent = t; }
  }
}

// acceso de depuración / pruebas automáticas: solo con ?debug en la URL (o localStorage['ag-debug'] = '1')
if (DEBUG) window.__ag = {
  setParams, state: S, camera, setMode, enter: enterLab, fx: { silhouette, bloom, renderer }, quality: { Q, setChoice },
  go: (i, instant) => { guideGo(i); if (instant) frameStop(STOPS[gi], true); },
  view: (pos, at) => { tween = null; startTween(new THREE.Vector3(...pos), Math.atan2(-(at[0] - pos[0]), -(at[2] - pos[2])), Math.atan2(at[1] - pos[1], Math.hypot(at[0] - pos[0], at[2] - pos[2])), true); },
  get mode() { return mode; },
  vis,
  crisis: () => crisis,
};
