// Air Guardian · laboratorio 3D. Este módulo solo compone: crea el estado, el render, la cámara, la
// entrada y la interfaz, construye la ciudad, el laboratorio y la crisis, gestiona los modos
// (inmersivo y guiado) y ejecuta el bucle. Lo carga main.js (import dinámico) solo si hay WebGL.
//
//   store.js  estado y estimación ── hud.js · panel.js · missions.js · pizarras (suscriptores)
//   view.js   render y calidad      rig.js  cámara y movimiento      input.js  teclado, ratón, táctil
//   guide.js  modo guiado           labels.js etiquetas flotantes     crisis.js simulación de crisis
import * as THREE from 'three';
import { smogLevel, sliderFromIws, LEAVES } from './model.js';
import { FEATURES } from './features.js';
import { INITIAL } from './config.js';
import { T } from './i18n/index.js';
import { buildCity } from './city.js';
import { buildLab, ROOM } from './lab.js';
import { createCrisis } from './crisis.js';
import { Q, sampleFrame, onQualityChange, setChoice } from './quality.js';
import { $, DEBUG } from './util.js';
import { touch } from './touch.js';
import { createStore } from './store.js';
import { createView } from './view.js';
import { createRig } from './rig.js';
import { createInput } from './input.js';
import { createHud, createQualityMenu } from './hud.js';
import { createMissions, MISSION_IDS, SEEN_IDS } from './missions.js';
import { browserStorage, loadProgress, saveProgress, clearProgress } from './progress.js';
import { createLabels, LABELS, labelValue } from './labels.js';
import { createPanel, PANELS } from './panel.js';
import { createGuide, CRISIS_VIEW } from './guide.js';
import { toast } from './toast.js';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage = $('paperStage');
const modePick = $('modePick');
const canvas = $('scene');

// ================================================================ composición
let mode = null;  // 'free' (inmersivo) | 'guided' (guiado) · null mientras se ve el periódico
let inLab = false;
let city, labApi, crisis, labels; // se crean cuando las fuentes están listas (ready)
let hovered = null, pickables = [];
// Lienzos vivos (texturas canvas): se marcan como sucios al cambiar el estado y se redibujan en el
// bucle solo si se ven (o están ampliados). Mirando por el ventanal no se dibuja la corchera.
const BOARDS = ['cork', 'holo', 'led', 'gauge', 'monitors'];
const dirty = Object.fromEntries(BOARDS.map((k) => [k, true]));
const boardDraws = Object.fromEntries(BOARDS.map((k) => [k, 0])); // contador (pruebas y depuración)
const markBoards = () => { for (const k of BOARDS) dirty[k] = true; };

// progreso guardado en este navegador (misiones, objetos ampliados y microclimas; nada sale del equipo)
const storage = browserStorage();
const saved = loadProgress(storage, { missions: MISSION_IDS, seen: SEEN_IDS, leaves: LEAVES });
const saveNow = () => saveProgress(storage, { ...missions.snapshot(), leaves: store.discovered });

const store = createStore(INITIAL, { discovered: saved.leaves });
const S = store.S;
const view = createView(canvas, { onRestored: markBoards });
const { scene, camera, silhouette } = view;
const rig = createRig(camera, { room: ROOM, obstacles: () => labApi?.obstacles ?? [], baseFov: () => view.baseFov, reduceMotion });
const hud = createHud({ store });
const missions = createMissions({
  store, initial: saved, onChange: saveNow,
  onAllDone: () => { $('cert').hidden = false; input.exitLock(); },
  onReset: () => { clearProgress(storage); store.discovered.clear(); store.setParams({}, 'init'); },
});
store.subscribe((_S, ev) => { if (ev.newLeaf) saveNow(); });
const input = createInput({
  canvas, rig,
  state: () => ({ inLab, mode, crisis: !!crisis?.active, panelOpen: !!panel.param, zoomOpen: panel.zoomOpen }),
  on: {
    escape() { if (panel.zoomOpen) panel.closeZoom(); else panel.close(); $('cert').hidden = true; },
    step: (d) => guide.step(d),
    use() { if (hovered) useObject(hovered); },
    click() {
      pick();
      if (hovered) useObject(hovered);
      else if (mode === 'free') input.requestLock();
    },
    wheel(dir) {
      if (!hovered || !PANELS[hovered] || crisis?.active) return false;
      store.setParams({ [hovered]: FEATURES[hovered].wheel(S[hovered], dir) }, 'wheel');
      return true;
    },
  },
});
const panel = createPanel({
  store, input,
  getMode: () => mode,
  colorOf: (id) => labApi.interact.find((i) => i.id === id).color,
  labelValue: (id) => labelValue(id, store),
  zoomCanvas: (id) => (id === 'board' ? labApi.parts.cork.canvas : labApi.parts.holo.canvas),
  actions: {
    board: () => panel.openZoom('board'),
    tree: () => panel.openZoom('tree'),
    alarm: () => crisis.start(),
    paper: () => showPaper(),
    goto: (id) => guide.goId(id),
    zoomed: (id) => missions.seen(id),
  },
});
const guide = createGuide({ camera, rig, panel, isGuided: () => mode === 'guided' });
const qualityMenu = createQualityMenu({ onOpen: () => input.exitLock() });
store.subscribe(markBoards); // pizarras y monitores se redibujan en el bucle (si se ven)

function resize() {
  view.resize();
  if (mode === 'guided' && labApi && !rig.busy && !crisis?.active) guide.frame(guide.current, true);
}
addEventListener('resize', resize);
// calidad: se aplica al arrancar y cada vez que cambia (menú o regulador automático)
function applyQuality() {
  view.applyQuality();
  if (labApi) labApi.interact.forEach((it) => { if (it.light) it.light.visible = Q.accent; });
  qualityMenu.render();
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
  labels = createLabels({ interact: labApi.interact, camera, store });
  pickables = labApi.interact.flatMap((i) => i.meshes);
  crisis = createCrisis({
    scene, S, setParams: store.setParams, labApi, city, panels: PANELS, reduceMotion,
    colors: Object.fromEntries(labApi.interact.map((i) => [i.id, i.color])),
    getMode: () => mode,
    complete: missions.complete,
    markDirty: markBoards,
    viewWindow: () => { rig.cancelTween(); guide.frame(CRISIS_VIEW); },
    onStart: () => {
      input.exitLock(); input.reset(); input.forgetLock(); rig.stop();
      panel.hide(); $('zoom').hidden = true; $('cert').hidden = true;
      hovered = null; markBoards();
    },
    onEnd: (m) => { if (m) setMode(m); },
  });
  applyQuality();
  store.setParams({}, 'init');
  // compila los shaders mientras se lee el periódico (evita el tirón al entrar)
  view.warmUp().then(() => $('loading').classList.add('done'));
  requestAnimationFrame(loop);
  globalThis.AG_BOOT?.ready(); // desde aquí los errores se registran sin interrumpir
});

// ================================================================ objetos, periódico y modos
function useObject(id) {
  if (mode === 'guided' && id !== guide.current.id) return guide.goId(id);
  if (PANELS[id]) { if (mode === 'free') panel.openParam(id); }
  else if (id === 'board' || id === 'tree') panel.openZoom(id);
  else if (id === 'paper') showPaper();
  else if (id === 'alarm') crisis.start();
}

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
  input.exitLock();
  input.reset();
  stage.hidden = false; modePick.hidden = false;
  stage.scrollTop = 0;
  inLab = false;
}
function setMode(m, entering = false) {
  mode = m;
  document.body.classList.toggle('guided', m === 'guided');
  document.body.classList.toggle('free', m === 'free');
  $('modeTitle').textContent = m === 'guided' ? T.mode.toFree : T.mode.toGuided;
  $('modeSub').textContent = m === 'guided' ? T.mode.toFreeSub : T.mode.toGuidedSub;
  input.reset(); rig.stop();
  if (m === 'guided') {
    input.exitLock(); input.forgetLock();
    $('zoom').hidden = true;
    missions.setCollapsed(true); // deja libre la flecha derecha
    guide.go(entering ? 0 : guide.nearest());
    if (entering) setTimeout(() => toast(T.toasts.guided), 900);
  } else {
    panel.hide();
    missions.setCollapsed(!(innerWidth > 980 && innerHeight > 620)); // en pantallas pequeñas, plegadas
    rig.cancelTween();
    if (touch.on) setTimeout(() => toast(T.toasts.touch), entering ? 900 : 200);
  }
}
$('modeBtn').addEventListener('click', () => setMode(mode === 'guided' ? 'free' : 'guided'));
$('certClose').addEventListener('click', () => ($('cert').hidden = true));

// barra «Ir a» (viajes de cámara) y barra de parámetros del HUD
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
  guide.frame(guide.byId(b.dataset.go));
});
document.querySelector('.hud-params').addEventListener('click', (e) => {
  const b = e.target.closest('[data-open]');
  if (b) panel.openParam(b.dataset.open);
});

// ================================================================ objeto apuntado (raycast)
const ray = new THREE.Raycaster();
const CENTER = new THREE.Vector2(0, 0);
function pick() {
  if (!labApi) return;
  ray.setFromCamera(input.locked ? CENTER : input.mouse, camera);
  ray.far = 9;
  const hit = ray.intersectObjects(pickables, false)[0];
  hovered = hit ? hit.object.userData.id : null;
}

// ================================================================ bucle
const clock = new THREE.Timer();
const vis = { smog: 0.45, hour: 15, wind: 0, liquid: 0, pm: 0 }; // valores suavizados hacia el estado
const WHITE = new THREE.Color('#ffffff');
let selId, hintOn = null, cursorNow = '', lastT = 0, lastBoards = -Infinity, warm = 0;
const frustum = new THREE.Frustum(), projView = new THREE.Matrix4();
const drawBoard = {
  cork: (P) => P.cork.draw(S),
  holo: (P) => P.holo.draw(S, store.discovered),
  led: (P) => P.led.draw(S.pm, crisis.active && crisis.phase !== 'win' && crisis.phase !== 'summary'),
  gauge: (P) => P.gauge.draw(S.iws),
  monitors: (P) => P.monitors.forEach((m) => m.draw(S)),
};
const setCursor = (c) => { if (c !== cursorNow) { cursorNow = c; canvas.style.cursor = c; } };
const isHot = (id) => hovered === id || selId === id;
const isGuideStop = (id) => mode === 'guided' && selId === id; // su etiqueta sobra: la tarjeta ya lo nombra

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
  if (view.lost || (covered && warm >= 2)) return;
  warm++;
  const raw = Math.max(0, clock.getDelta());
  const dt = Math.min(0.05, raw);
  const time = clock.getElapsed();
  if (inLab && !covered) sampleFrame(raw);
  const free = inLab && mode === 'free' && !crisis.active;

  // --- cámara: viajes, mirada suavizada y caminar
  rig.update(dt, free, input.axes(free && !panel.param));
  crisis.update(dt, time);
  rig.applyRotation(crisis.shakeRot);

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
  if (inLab && !panel.param && !crisis.active && (input.locked || !touch.on)) pick();
  else if (!inLab || crisis.active) hovered = null;
  const sel = crisis.active ? null : mode === 'guided' ? guide.current.id : (free && !panel.param ? hovered : null);
  if (sel !== selId) {
    selId = sel;
    const it = labApi.interact.find((i) => i.id === sel);
    silhouette.select(it ? [it.group] : [], it?.color);
  }
  const pulse = 0.5 + 0.5 * Math.sin(time * 2.6);
  silhouette.uniforms.strength.value = 0.7 + 0.3 * pulse;
  for (const it of labApi.interact) {
    const hv = isHot(it.id);
    it.glowMats.forEach((m) => (m.emissiveIntensity = hv ? 1.15 : 0.45 + pulse * 0.45));
    if (it.ring) { it.ring.material.opacity = Math.min(1, it.lightK + 0.25) * (hv ? 0.9 : 0.35 + pulse * 0.4); it.ring.scale.setScalar(1 + pulse * 0.06); }
    if (it.light) it.light.intensity = it.lightK * (hv ? 1.9 : 0.8 + pulse * 0.7);
  }

  // --- pizarras y pantallas (como mucho cada Q.boardsEvery s)
  if (time - lastBoards > Q.boardsEvery && BOARDS.some((b) => dirty[b])) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let drew = false;
    for (const b of BOARDS) {
      if (!dirty[b] || !(panel.zoomed === b || (inLab && frustum.intersectsSphere(P.spots[b])))) continue;
      dirty[b] = false; drew = true; boardDraws[b]++;
      drawBoard[b](P);
    }
    if (drew) lastBoards = time;
  }

  // --- interfaz (solo se toca el DOM cuando el valor cambia)
  hud.frame(vis.pm);
  if (inLab) labels.update(!crisis.active, isHot, isGuideStop);
  qualityMenu.tick(time);
  const pr = $('prompt');
  if (hovered && free && !panel.param) {
    pr.hidden = false;
    const txt = PANELS[hovered] ? T.prompt.adjust(LABELS[hovered][1]) : (T.prompt[hovered] ?? T.prompt.zoom);
    if (pr.textContent !== txt) pr.textContent = txt;
    setCursor('pointer');
  } else {
    pr.hidden = true;
    setCursor(input.locked ? 'none' : hovered ? 'pointer' : (free ? 'crosshair' : 'grab'));
  }
  // aviso "haz clic para tomar el control" cuando el ratón está libre en modo inmersivo
  const hint = free && !input.locked && !touch.on && !input.dragging && !panel.open && !panel.zoomOpen && $('cert').hidden;
  if (hint !== hintOn) { hintOn = hint; $('lookHint').classList.toggle('show', hint); }

  // temblor: desplazamiento solo durante el render (no se acumula en la posición)
  camera.position.add(crisis.shakePos);
  view.render();
  camera.position.sub(crisis.shakePos);
}

// acceso de depuración / pruebas automáticas: solo con ?debug en la URL (o localStorage['ag-debug'] = '1')
if (DEBUG) window.__ag = {
  setParams: store.setParams, state: S, store, camera, setMode, enter: enterLab,
  fx: { silhouette, bloom: view.bloom, renderer: view.renderer }, quality: { Q, setChoice },
  go: (i, instant) => { guide.go(i); if (instant) guide.frame(guide.current, true); },
  view: (pos, at) => rig.viewAt(pos, at),
  get mode() { return mode; },
  vis,
  boards: { draws: boardDraws, dirty },
  crisis: () => crisis,
};
