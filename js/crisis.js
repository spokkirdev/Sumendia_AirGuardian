// Simulación de crisis: el botón rojo lanza un episodio de contaminación extrema.
//
// Flujo: pulsar → alarma (sirenas, luces rojas, temblores) → la cámara va al ventanal → el modelo
// recibe el escenario más turbio que conoce → el jugador mueve una palanca cada vez (hora,
// temperatura o viento) y ve el efecto en la estimación, la ciudad y las personas afectadas →
// al bajar del objetivo, celebración (confeti, fuegos artificiales, luces) → informe con
// decisiones y gráficas → repetir o volver a explorar.
//
// Todo lo que se ve depende de la estimación del árbol (S.pm): la gravedad de la alerta, la
// sirena, los vehículos de emergencia, la bruma interior y el cartel de la ciudad.
// Rendimiento: ninguna luz nueva (se reutilizan las del techo), partículas en búferes fijos con
// mezcla aditiva y el confeti en un canvas 2D que solo trabaja durante la celebración.
import * as THREE from 'three';
import { DATA, BANDS, bandOf, predict, smogLevel, LEAVES, MAE } from './model.js';
import { Q } from './quality.js';
import { $, fmt, clamp, esc } from './util.js';
const KEYS = ['hour', 'temp', 'iws'];
const NAME = { hour: 'Hora', temp: 'Temperatura', iws: 'Viento acumulado' };
const ICON = { hour: 'ico-clock', temp: 'ico-temp', iws: 'ico-wind' };
const IMP = DATA.model.importances; // { hour, TEMP, Iws }
const IMP_K = { hour: IMP.hour, temp: IMP.TEMP, iws: IMP.Iws };

// Objetivo: salir de las bandas «Alto» y peores (≤ fin de «Elevado»).
const TARGET = BANDS[2].max;
// Indicador ilustrativo de personas con síntomas: crece con lo que la estimación supera el fin de
// «Moderado». No es un modelo epidemiológico: sirve para dar escala humana a cada decisión.
const SAFE = BANDS[1].max;
const CASES_K = 10;
const casesPerHour = (pm) => Math.max(0, pm - SAFE) * CASES_K;
// 1 s real = 1 minuto simulado
const SIM_MIN = 1;

/** La noche de invierno en calma que el modelo considera más turbia. */
function extremeScenario() {
  let best = null;
  for (const hour of [22, 23, 21, 0, 1, 2]) for (const temp of [-4, -6, -2, -8, 0, 2]) for (const iws of [0.9, 1.8, 2.7]) {
    const pm = predict(hour, temp, iws);
    if (!best || pm > best.pm) best = { hour, temp, iws, pm };
  }
  return best;
}

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// ---------------------------------------------------------------- partículas aditivas (chispas y fuegos)
// Búfer fijo: el color se multiplica por la vida restante, así que con mezcla aditiva se desvanecen
// sin necesidad de un shader propio.
class Sparks {
  constructor(parent, n, size, { gravity = -9, drag = 0.4, map } = {}) {
    this.n = n; this.g = gravity; this.drag = drag; this.next = 0; this.alive = 0;
    this.pos = new Float32Array(n * 3).fill(-9999); this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3); this.base = new Float32Array(n * 3);
    this.life = new Float32Array(n); this.max = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo = geo;
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size, map, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    }));
    this.points.frustumCulled = false; this.points.visible = false;
    parent.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, r, g, b, life) {
    const i = this.next; this.next = (this.next + 1) % this.n;
    const k = i * 3;
    if (this.life[i] <= 0) this.alive++;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    this.base[k] = r; this.base[k + 1] = g; this.base[k + 2] = b;
    this.life[i] = this.max[i] = life;
    this.points.visible = true;
  }
  update(dt) {
    if (!this.alive) return;
    const d = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      const k = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.alive--; this.col[k] = this.col[k + 1] = this.col[k + 2] = 0; this.pos[k + 1] = -9999; continue; }
      this.vel[k] *= d; this.vel[k + 1] = this.vel[k + 1] * d + this.g * dt; this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      const f = this.life[i] / this.max[i], a = f * f * (1.6 - f * 0.6);
      this.col[k] = this.base[k] * a; this.col[k + 1] = this.base[k + 1] * a; this.col[k + 2] = this.base[k + 2] * a;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    if (!this.alive) this.points.visible = false;
  }
}

// ---------------------------------------------------------------- sonido (Web Audio, todo sintetizado)
class Sound {
  constructor() { this.ctx = null; this.muted = false; }
  init() {
    if (this.ctx) { this.wake(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = new AC();
    this.ctx = c;
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.5; this.master.connect(c.destination);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // sirena: dos osciladores que ululan con un LFO lento
    this.sirenG = c.createGain(); this.sirenG.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    this.sirenG.connect(lp); lp.connect(this.master);
    this.lfo = c.createOscillator(); this.lfo.frequency.value = 0.45;
    const lfoG = c.createGain(); lfoG.gain.value = 250; this.lfo.connect(lfoG);
    for (const [type, det, vol] of [['sawtooth', 0, 0.55], ['square', 9, 0.3]]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = 700; o.detune.value = det;
      lfoG.connect(o.frequency);
      const g = c.createGain(); g.gain.value = vol; o.connect(g); g.connect(this.sirenG); o.start();
    }
    this.lfo.start();
    // retumbo grave de los temblores
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const rl = c.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 85;
    this.rumbleG = c.createGain(); this.rumbleG.gain.value = 0;
    src.connect(rl); rl.connect(this.rumbleG); this.rumbleG.connect(this.master); src.start();
  }
  /** Suspende el contexto de audio cuando no suena nada (los osciladores no gastan CPU ni batería). */
  sleep() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }
  wake() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05);
  }
  /** siren y rumble de 0 a 1; rate = velocidad del ululato (Hz). */
  set(siren, rumble, rate = 0.45) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sirenG.gain.setTargetAtTime(siren * 0.15, t, 0.3);
    this.rumbleG.gain.setTargetAtTime(rumble * 0.8, t, 0.25);
    this.lfo.frequency.setTargetAtTime(rate, t, 0.6);
  }
  tone(f, at, dur, type = 'triangle', vol = 0.2, slide = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  burst(at, dur, freq, vol = 0.3, q = 0.8) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  click() { this.burst(0, 0.06, 2800, 0.5, 2); this.tone(130, 0, 0.12, 'square', 0.12, 60); }
  klaxon() { for (let i = 0; i < 3; i++) { this.tone(466, i * 0.36, 0.26, 'square', 0.1); this.tone(587, i * 0.36, 0.26, 'square', 0.07); } }
  boom() { this.tone(70, 0, 0.7, 'sine', 0.5, 30); this.burst(0, 0.6, 180, 0.5, 0.6); }
  good(big) {
    const notes = big ? [523, 659, 784, 1047, 1319] : [523, 659, 784];
    notes.forEach((f, i) => this.tone(f, i * 0.085, big ? 0.5 : 0.35, 'triangle', 0.16));
    if (big) this.tone(1568, 0.45, 0.6, 'sine', 0.06);
  }
  bad(big) {
    this.tone(big ? 196 : 247, 0, 0.55, 'sawtooth', 0.14, big ? 82 : 140);
    this.tone(big ? 207 : 262, 0.02, 0.55, 'sawtooth', 0.1, big ? 87 : 150);
    if (big) this.boom();
  }
  flat() { this.tone(392, 0, 0.14, 'triangle', 0.12); this.tone(392, 0.2, 0.14, 'triangle', 0.12); }
  pop() { this.burst(0, 0.45, 500 + Math.random() * 900, 0.35, 0.7); this.tone(80 + Math.random() * 40, 0, 0.25, 'sine', 0.25, 40); }
  fanfare() {
    [[523, 659, 784], [587, 740, 880], [659, 831, 988], [784, 988, 1175, 1568]].forEach((ch, i) =>
      ch.forEach((f) => this.tone(f, i * 0.2, i === 3 ? 1.3 : 0.28, 'triangle', 0.08)));
  }
}

// ---------------------------------------------------------------- confeti (canvas 2D, solo en la celebración)
class Confetti {
  constructor(canvas) { this.c = canvas; this.x = canvas.getContext('2d'); this.p = []; this.on = false; }
  fire(n) {
    const w = innerWidth, h = innerHeight;
    this.c.width = w; this.c.height = h;
    const cols = ['#f3b23a', '#3ecf8e', '#4aa8ff', '#ff5a7a', '#c7d93b', '#ffffff', '#9f7aea'];
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : 0;
      this.p.push({
        x: side ? w + 10 : -10, y: h * (0.55 + Math.random() * 0.35),
        vx: (side ? -1 : 1) * (380 + Math.random() * 520), vy: -(520 + Math.random() * 620),
        r: Math.random() * 6, vr: (Math.random() - 0.5) * 14, s: 6 + Math.random() * 7, c: cols[i % cols.length], t: 0,
      });
    }
    this.on = true; this.c.hidden = false;
  }
  update(dt) {
    if (!this.on) return;
    const x = this.x, h = this.c.height;
    x.clearRect(0, 0, this.c.width, h);
    let live = 0;
    for (const p of this.p) {
      p.t += dt;
      p.vx *= Math.exp(-1.6 * dt); p.vy = p.vy * Math.exp(-1.1 * dt) + 620 * dt;
      p.x += (p.vx + Math.sin(p.t * 4 + p.r) * 40) * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      if (p.y > h + 20) continue;
      live++;
      x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.scale(1, Math.cos(p.t * 6 + p.r));
      x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore();
    }
    if (!live) { this.p = []; this.on = false; x.clearRect(0, 0, this.c.width, h); this.c.hidden = true; }
  }
  clear() { this.p = []; this.on = false; this.x.clearRect(0, 0, this.c.width, this.c.height); this.c.hidden = true; }
}

// ================================================================ simulación
/**
 * ctx = { scene, S, setParams, labApi, city, panels, colors, getMode, onStart(), onEnd(choice),
 *         complete(id), markDirty(), reduceMotion }
 */
export function createCrisis(ctx) {
  const { S, labApi, city, panels } = ctx;
  const P = labApi.parts, A = P.alarm, L = P.lights;
  const sound = new Sound();
  const dot = dotTexture();
  const sparks = new Sparks(labApi.lab, 220, 0.06, { gravity: -6, drag: 1.2, map: dot });
  const fireworks = new Sparks(ctx.scene, 3200, 4.2, { gravity: -14, drag: 0.7, map: dot });
  const FW_GAIN = 2.4; // colores por encima de 1: el bloom los hace brillar, también de día
  const confetti = new Confetti($('confetti'));
  const rockets = [];

  // bruma que se cuela en la sala: su opacidad sigue a la estimación
  const HN = 900;
  const hPos = new Float32Array(HN * 3), hSeed = new Float32Array(HN);
  for (let i = 0; i < HN; i++) {
    hPos[i * 3] = -8.5 + Math.random() * 17; hPos[i * 3 + 1] = 0.2 + Math.random() * 4.2; hPos[i * 3 + 2] = -5.8 + Math.random() * 9;
    hSeed[i] = Math.random();
  }
  const hGeo = new THREE.BufferGeometry(); hGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
  const hMat = new THREE.PointsMaterial({ size: 0.09, map: dot, color: '#9a7a52', transparent: true, opacity: 0, depthWrite: false });
  const haze = new THREE.Points(hGeo, hMat); haze.frustumCulled = false; haze.visible = false;
  labApi.lab.add(haze);

  // estado base de las luces del laboratorio (se restaura al terminar)
  const base = {
    ceilC: L.ceil[0].color.clone(), ceilI: L.ceil[0].intensity, ambC: L.ambient.color.clone(), ambI: L.ambient.intensity,
    coveC: L.cove.color.clone(), panelC: L.panel.color.clone(), beaconE: A.beaconM.emissive.clone(), beaconI: A.beaconM.emissiveIntensity,
  };
  const RED = new THREE.Color('#ff2418'), RED_DIM = new THREE.Color('#3a0505'), RED_AMB = new THREE.Color('#ff3a2a');
  const tmp = new THREE.Color(), tmp2 = new THREE.Color();
  const capPos = new THREE.Vector3();

  const ext = extremeScenario();
  const S0 = { hour: ext.hour, temp: ext.temp, iws: ext.iws };

  let active = false, phase = 'idle', pt = 0, elapsed = 0;
  let prevMode = null, lever = null, pending = null;
  let lidA = 0, lidT = 0;
  const vis = { alert: 0, party: 0, shake: 0, pm: 0, cases: 0 };
  let rec = null, idleClean = true, lastBanner = 0, lastBB = null, fwUntil = 0, nextRocket = 0;
  const shakeRot = new THREE.Vector3(), shakePos = new THREE.Vector3();

  // ------------------------------------------------------------ DOM
  const root = $('crisis'), slider = $('ccSlider');
  $('ccLevers').addEventListener('click', (e) => { const b = e.target.closest('[data-lever]'); if (b) chooseLever(b.dataset.lever); });
  $('ccBack').addEventListener('click', () => showChoose());
  $('ccApply').addEventListener('click', () => applyDecision());
  slider.addEventListener('input', () => {
    pending = panels[lever].fromS(Number(slider.value));
    $('ccAdjTo').textContent = panels[lever].show(pending);
    $('ccApply').disabled = Math.abs(pending - S[lever]) < 1e-6;
  });
  $('cbMute').addEventListener('click', () => {
    sound.setMuted(!sound.muted);
    $('cbMute').classList.toggle('off', sound.muted);
    $('cbMute').setAttribute('aria-label', sound.muted ? 'Activar sonido' : 'Silenciar');
  });
  $('cbExit').addEventListener('click', () => end(prevMode));
  // pestaña oculta: silencio total (la sirena no debe sonar en segundo plano)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) sound.sleep(); else if (active) sound.wake();
  });
  $('csRepeat').addEventListener('click', () => end('repeat'));
  $('csFree').addEventListener('click', () => end('free'));
  $('csGuided').addEventListener('click', () => end('guided'));

  // ------------------------------------------------------------ arranque
  function start(again = false) {
    if (active) return;
    sound.init();
    active = true; idleClean = false;
    if (!again) prevMode = ctx.getMode();
    rec = { decisions: [], samples: [], cases: 0, startPm: 0, tWin: 0, used: { hour: 0, temp: 0, iws: 0 } };
    elapsed = 0; vis.cases = 0;
    confetti.clear(); rockets.length = 0; fwUntil = 0;
    ctx.onStart();
    lidT = 1;
    root.hidden = false;
    document.body.classList.add('crisis'); document.body.classList.remove('crisis-win');
    ['crisisIntro', 'crisisCard', 'crisisSummary', 'crisisBanner'].forEach((id) => ($(id).hidden = true));
    $('crisisFeedback').className = '';
    if (again) goAlarm(); else { phase = 'press'; pt = 0; sound.click(); }
  }

  function goAlarm() {
    phase = 'intro'; pt = 0;
    ctx.viewWindow();
    ctx.setParams(S0, 'crisis');
    rec.startPm = S.pm; vis.pm = S.pm;
    rec.samples.push({ t: 0, pm: S.pm, cases: 0 });
    vis.shake = 1.4;
    sound.klaxon(); sound.boom();
    capPos.set(0, 0, 0); A.cap.getWorldPosition(capPos);
    for (let i = 0; i < 160; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random(), sp = 1.5 + Math.random() * 3.5;
      const hot = Math.random() < 0.3;
      sparks.emit(capPos.x, capPos.y + 0.05, capPos.z, Math.cos(a) * sp * (1 - u * 0.5), 1.5 + u * 3.5, Math.sin(a) * sp * (1 - u * 0.5), 1, hot ? 0.95 : 0.45, hot ? 0.7 : 0.1, 0.5 + Math.random() * 0.9);
    }
    $('crisisBanner').hidden = false;
    setBanner('alert');
    $('ciText').innerHTML = `Noche de invierno sin viento: <b>${String(S0.hour).padStart(2, '0')}:00 h</b> · <b>${fmt(S0.temp)} °C</b> · <b>Iws ${fmt(S0.iws, 1)}</b>.<br>El modelo estima <b>${fmt(S.pm)} µg/m³</b>, el peor de sus ${LEAVES.length} microclimas.`;
    $('ciGoal').textContent = `Tu misión: bajar de ${fmt(TARGET, 1)} µg/m³ moviendo una palanca cada vez.`;
    const intro = $('crisisIntro');
    intro.hidden = false; intro.classList.remove('out');
    drawBillboard(true);
  }

  // ------------------------------------------------------------ decisiones
  function showChoose() {
    lever = null;
    const n = rec.decisions.length + 1;
    $('ccStep').textContent = `Decisión ${n}`;
    $('ccTitle').textContent = n === 1 ? '¿Qué palanca mueves primero?' : '¿Qué palanca mueves ahora?';
    const top = KEYS.reduce((a, b) => (IMP_K[b] > IMP_K[a] ? b : a));
    const noGain = rec.decisions.length >= 2 && rec.decisions.slice(-2).every((d) => d.after >= d.before - 0.5);
    $('ccDesc').textContent = noGain
      ? `Pista: en el árbol, «${NAME[top].toLowerCase()}» explica el ${fmt(IMP_K[top] * 100)} % de las decisiones. Prueba con cambios grandes.`
      : `Elige una variable y ajústala. El modelo recalculará la estimación y verás el efecto en la ciudad.`;
    $('ccLevers').innerHTML = KEYS.map((k) => `<button class="cc-lever" data-lever="${k}" style="--c:${ctx.colors[k]}">
      <span class="p-ico ${ICON[k]}"></span><span class="p-txt"><b>${esc(NAME[k])}</b><em>${esc(panels[k].show(S[k]))}</em><small>${rec.used[k] ? `usada ${rec.used[k]} ${rec.used[k] === 1 ? 'vez' : 'veces'}` : 'sin usar'}</small></span></button>`).join('');
    $('ccLevers').hidden = false; $('ccAdjust').hidden = true;
    const card = $('crisisCard');
    card.hidden = false; card.classList.remove('busy');
    card.style.setProperty('--c', '#ff5a4d');
    pop(card);
  }
  function chooseLever(k) {
    if (phase !== 'decide') return;
    lever = k; pending = S[k];
    const cfg = panels[k];
    $('crisisCard').style.setProperty('--c', ctx.colors[k]);
    $('ccAdjName').textContent = NAME[k];
    $('ccAdjFrom').textContent = cfg.show(S[k]);
    $('ccAdjTo').textContent = cfg.show(S[k]);
    slider.step = cfg.step; slider.value = cfg.toS(S[k]);
    $('ccTicks').innerHTML = cfg.ticks.map(([s, l]) => `<span style="left:${s * 100}%">${esc(l)}</span>`).join('');
    $('ccApply').disabled = true;
    $('ccLevers').hidden = true; $('ccAdjust').hidden = false;
    if (!matchMedia('(pointer: coarse)').matches) slider.focus({ preventScroll: true });
  }
  function applyDecision() {
    if (phase !== 'decide' || !lever || pending === null) return;
    const k = lever, before = S.pm, from = S[k];
    sample();
    ctx.setParams({ [k]: pending }, 'crisis');
    const after = S.pm;
    rec.used[k]++;
    rec.decisions.push({ n: rec.decisions.length + 1, k, from, to: S[k], before, after, t: elapsed, rateB: casesPerHour(before), rateA: casesPerHour(after) });
    sample();
    feedback(after - before, casesPerHour(before), casesPerHour(after));
    $('crisisCard').classList.add('busy');
    phase = 'feedback'; pt = 0;
    drawBillboard(true);
  }
  function feedback(d, rB, rA) {
    const el = $('crisisFeedback'), dr = rA - rB, a = Math.abs(d);
    let kind, title, ico;
    if (d <= -40) { kind = 'great'; title = '¡Gran mejora!'; ico = '▼'; sound.good(true); vis.shake = Math.max(vis.shake, 0.25); }
    else if (d < -0.5) { kind = 'good'; title = 'Mejora'; ico = '▼'; sound.good(false); }
    else if (d >= 30) { kind = 'awful'; title = '¡Empeora mucho!'; ico = '▲'; sound.bad(true); vis.shake = Math.max(vis.shake, 1.3); }
    else if (d > 0.5) { kind = 'bad'; title = 'Empeora'; ico = '▲'; sound.bad(false); vis.shake = Math.max(vis.shake, 0.7); }
    else { kind = 'flat'; title = 'Sin efecto'; ico = '='; sound.flat(); }
    let people;
    if (Math.abs(d) <= 0.5) people = 'El árbol funciona por escalones: este cambio no cruza ningún umbral del modelo.';
    else if (dr < 0) people = `${fmt(-dr)} personas menos enferman cada hora`;
    else if (dr > 0) people = `${fmt(dr)} personas más enferman cada hora`;
    else people = 'El aire ya está por debajo del umbral de afectados';
    el.innerHTML = `<b><i>${ico}</i>${esc(title)}</b>${Math.abs(d) > 0.5 ? `<strong>${d < 0 ? '−' : '+'}${fmt(a)} µg/m³</strong>` : ''}<span>${esc(people)}</span>`;
    el.style.setProperty('--s', String(1 + Math.min(1, a / 120) * 0.45));
    el.className = ''; void el.offsetWidth; el.className = `show ${kind}`;
    const fx = $('crisisFx');
    fx.classList.remove('flash-bad', 'flash-good'); void fx.offsetWidth;
    if (kind === 'great' || kind === 'good') fx.classList.add('flash-good');
    if (kind === 'bad' || kind === 'awful') fx.classList.add('flash-bad');
  }
  function sample() { rec.samples.push({ t: elapsed, pm: S.pm, cases: rec.cases }); }

  // ------------------------------------------------------------ victoria e informe
  function win() {
    phase = 'win'; pt = 0;
    rec.tWin = elapsed; sample();
    document.body.classList.add('crisis-win');
    $('crisisCard').hidden = true;
    setBanner('ok');
    sound.fanfare();
    confetti.fire(Math.round((ctx.reduceMotion ? 60 : 260) * Math.max(0.5, Q.fx)));
    fwUntil = 11; nextRocket = 0;
    drawBillboard(true);
    ctx.markDirty();
    ctx.complete('crisis');
  }
  function showSummary() {
    phase = 'summary';
    const d = rec.decisions, t = rec.tWin;
    const best = d.reduce((a, b) => (b.after - b.before < (a ? a.after - a.before : 0) ? b : a), null);
    const avoided24 = (casesPerHour(rec.startPm) - casesPerHour(S.pm)) * 24;
    $('csSub').textContent = best
      ? `Tu mejor decisión: ${NAME[best.k].toLowerCase()} de ${panels[best.k].show(best.from)} a ${panels[best.k].show(best.to)} (−${fmt(best.before - best.after)} µg/m³).`
      : 'La ciudad vuelve a respirar.';
    const kpi = (v, l, s = '') => `<div><b>${esc(v)}</b><span>${esc(l)}</span>${s ? `<small>${esc(s)}</small>` : ''}</div>`;
    $('csKpis').innerHTML = [
      kpi(`${fmt(t * SIM_MIN)} min`, 'Duración de la crisis', 'tiempo simulado'),
      kpi(fmt(d.length), d.length === 1 ? 'Decisión' : 'Decisiones', d.length === 1 ? 'a la primera' : ''),
      kpi(`${fmt(rec.startPm)} → ${fmt(S.pm)}`, 'PM2.5 estimado (µg/m³)', bandOf(S.pm).name),
      kpi(fmt(rec.cases), 'Personas con síntomas', 'durante la crisis*'),
      kpi(fmt(avoided24), 'Casos evitados en 24 h', 'frente a no actuar*'),
    ].join('');
    $('csChartPm').innerHTML = chartPm();
    $('csChartCases').innerHTML = chartCases();
    $('csChartImpact').innerHTML = chartImpact();
    $('csTable').innerHTML = `<table><thead><tr><th>#</th><th>Palanca</th><th>Cambio</th><th>PM2.5 (µg/m³)</th><th>Efecto</th><th>Personas/h</th></tr></thead><tbody>${d.map((x) => {
      const dd = x.after - x.before, cls = dd < -0.5 ? 'good' : dd > 0.5 ? 'bad' : 'flat';
      return `<tr><td>${x.n}</td><td><i class="dot" style="background:${ctx.colors[x.k]}"></i>${esc(NAME[x.k])}</td><td>${esc(panels[x.k].show(x.from))} → ${esc(panels[x.k].show(x.to))}</td><td>${fmt(x.before)} → ${fmt(x.after)}</td><td class="${cls}">${dd < -0.5 ? '▼ −' : dd > 0.5 ? '▲ +' : '= '}${fmt(Math.abs(dd))}</td><td>${fmt(x.rateB)} → ${fmt(x.rateA)}</td></tr>`;
    }).join('')}</tbody></table>`;
    $('csNote').textContent = `* Indicador ilustrativo: ${fmt(CASES_K)} personas con síntomas por hora por cada µg/m³ por encima de ${fmt(SAFE, 1)}. No es un modelo sanitario ni una alerta real. La estimación es del árbol de decisión (MAE ± ${fmt(MAE)} µg/m³). 1 s de juego = 1 min simulado.`;
    const box = $('crisisSummary');
    box.hidden = false; box.scrollTop = 0;
    $('csRepeat').focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ gráficas del informe (SVG)
  const W = 380, H = 200, M = { l: 40, r: 14, t: 14, b: 28 };
  const ax = (v, a, b) => M.l + ((v - a) / (b - a || 1)) * (W - M.l - M.r);
  const ay = (v, a, b) => H - M.b - ((v - a) / (b - a || 1)) * (H - M.t - M.b);
  const grid = (ticks, y0, y1, tx) => ticks.map((v) => `<line class="g" x1="${M.l}" x2="${W - M.r}" y1="${ay(v, y0, y1)}" y2="${ay(v, y0, y1)}"/><text class="tk" x="${M.l - 6}" y="${ay(v, y0, y1) + 4}" text-anchor="end">${tx ? tx(v) : fmt(v)}</text>`).join('');
  const xAxis = (t1) => {
    const step = t1 > 120 ? 60 : t1 > 40 ? 20 : 10;
    const vs = [];
    for (let v = 0; v <= t1 + 0.01; v += step) vs.push(v);
    return vs.map((v, i) => `<text class="tk" x="${ax(v, 0, t1)}" y="${H - 8}" text-anchor="${i === vs.length - 1 && i ? 'end' : 'middle'}">${fmt(v)}${i === vs.length - 1 ? ' min' : ''}</text>`).join('');
  };
  function chartPm() {
    const t1 = Math.max(rec.tWin, 1), y1 = Math.max(200, Math.ceil(rec.startPm / 50) * 50);
    const pts = [[0, rec.startPm]];
    rec.decisions.forEach((d) => { pts.push([d.t, d.before], [d.t, d.after]); });
    pts.push([t1, S.pm]);
    const line = pts.map(([t, v], i) => `${i ? 'L' : 'M'}${ax(t, 0, t1).toFixed(1)} ${ay(v, 0, y1).toFixed(1)}`).join('');
    const ty = ay(TARGET, 0, y1);
    const marks = rec.decisions.map((d) => {
      const dd = d.after - d.before, c = dd < -0.5 ? '#3ecf8e' : dd > 0.5 ? '#ff6a5a' : '#9fb1bf';
      return `<g class="hv"><circle cx="${ax(d.t, 0, t1)}" cy="${ay(d.after, 0, y1)}" r="5" fill="${c}" stroke="#0e161e" stroke-width="2"/><circle cx="${ax(d.t, 0, t1)}" cy="${ay(d.after, 0, y1)}" r="12" fill="transparent"/><text class="lb" x="${ax(d.t, 0, t1) + 7}" y="${ay(d.after, 0, y1) - 7}">D${d.n}</text><title>Decisión ${d.n} · ${NAME[d.k]}: ${fmt(d.before)} → ${fmt(d.after)} µg/m³</title></g>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="PM2.5 estimado durante la crisis">
      ${grid([0, 50, 100, 150, 200].filter((v) => v <= y1), 0, y1)}
      <rect x="${M.l}" y="${ty}" width="${W - M.l - M.r}" height="${H - M.b - ty}" fill="#3ecf8e" opacity=".08"/>
      <line x1="${M.l}" x2="${W - M.r}" y1="${ty}" y2="${ty}" stroke="#3ecf8e" stroke-width="1.5" stroke-dasharray="5 4"/>
      <text class="lb" x="${M.l + 6}" y="${ty - 5}">Objetivo ${fmt(TARGET, 1)}</text>
      <path d="${line}" fill="none" stroke="#ff8a5c" stroke-width="2.5" stroke-linejoin="round"/>
      ${marks}${xAxis(t1)}</svg>`;
  }
  function chartCases() {
    const t1 = Math.max(rec.tWin, 1);
    const noAct = (casesPerHour(rec.startPm) / 60) * t1;
    const y1 = Math.max(10, noAct, rec.cases) * 1.08;
    const sm = rec.samples.filter((s) => s.t <= t1 + 0.01);
    const p = sm.map((s, i) => `${i ? 'L' : 'M'}${ax(s.t, 0, t1).toFixed(1)} ${ay(s.cases, 0, y1).toFixed(1)}`).join('');
    const area = `${p}L${ax(sm[sm.length - 1].t, 0, t1)} ${ay(0, 0, y1)}L${ax(0, 0, t1)} ${ay(0, 0, y1)}Z`;
    const nice = niceTicks(y1);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Personas con síntomas acumuladas frente a no actuar">
      ${grid(nice, 0, y1)}
      <line x1="${ax(0, 0, t1)}" y1="${ay(0, 0, y1)}" x2="${ax(t1, 0, t1)}" y2="${ay(noAct, 0, y1)}" stroke="#9fb1bf" stroke-width="2" stroke-dasharray="5 4"/>

      <path d="${area}" fill="#ff8a5c" opacity=".18"/><path d="${p}" fill="none" stroke="#ff8a5c" stroke-width="2.5"/>
      <g class="hv"><circle cx="${ax(t1, 0, t1)}" cy="${ay(rec.cases, 0, y1)}" r="5" fill="#ff8a5c" stroke="#0e161e" stroke-width="2"/><title>Con tus decisiones: ${fmt(rec.cases)} personas</title></g>
      <g transform="translate(${M.l + 8} ${M.t + 4})">
        <line x1="0" x2="18" y1="0" y2="0" stroke="#ff8a5c" stroke-width="2.5"/><text class="lb" x="24" y="4">Con tus decisiones: ${fmt(rec.cases)}</text>
        <line x1="0" x2="18" y1="17" y2="17" stroke="#9fb1bf" stroke-width="2" stroke-dasharray="5 4"/><text class="lb mute" x="24" y="21">Sin actuar: ${fmt(noAct)}</text>
      </g>
      ${xAxis(t1)}</svg>`;
  }
  function chartImpact() {
    // nombres a la izquierda; el valor va al otro lado de la línea de cero para no chocar con ellos
    const d = rec.decisions;
    const rowH = 30, h = Math.max(90, d.length * rowH + 30);
    const neg = Math.max(0, ...d.map((x) => x.before - x.after)), pos = Math.max(0, ...d.map((x) => x.after - x.before));
    const x0 = 150, x1 = W - 8, avail = x1 - x0 - 100, tot = neg + pos || 1;
    const cx = x0 + 50 + (neg || pos ? avail * (neg / tot) : avail / 2), sc = avail / tot;
    const rows = d.map((x, i) => {
      const dd = x.after - x.before, y = 14 + i * rowH, w = Math.abs(dd) * sc;
      const c = dd < -0.5 ? '#3ecf8e' : dd > 0.5 ? '#ff6a5a' : '#9fb1bf';
      const lbl = `${dd < -0.5 ? '▼ −' : dd > 0.5 ? '▲ +' : '= '}${fmt(Math.abs(dd))}`;
      return `<g class="hv"><text class="lb" x="8" y="${y + 15}">D${x.n} · ${esc(NAME[x.k])}</text>
        <rect x="${dd < 0 ? cx - w : cx}" y="${y + 3}" width="${Math.max(2, w)}" height="${rowH - 12}" rx="4" fill="${c}"/>
        <text class="lb" x="${dd < 0 ? cx + 6 : cx - 6}" y="${y + 15}" text-anchor="${dd < 0 ? 'start' : 'end'}">${lbl}</text>
        <rect x="0" y="${y}" width="${W}" height="${rowH}" fill="transparent"/><title>${esc(`${NAME[x.k]}: ${panels[x.k].show(x.from)} → ${panels[x.k].show(x.to)}`)} · ${fmt(x.before)} → ${fmt(x.after)} µg/m³</title></g>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${h}" role="img" aria-label="Efecto de cada decisión en µg/m³">
      <line x1="${cx}" x2="${cx}" y1="6" y2="${h - 18}" stroke="#5d6b78" stroke-width="1"/>
      ${rows}<text class="tk" x="${cx}" y="${h - 4}" text-anchor="middle">◀ más limpio · más turbio ▶</text></svg>`;
  }
  function niceTicks(max) {
    const raw = max / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    const out = []; for (let v = 0; v <= max; v += step) out.push(v); return out;
  }

  // ------------------------------------------------------------ cartel, banner y salida
  function setBanner(kind) {
    const b = $('crisisBanner');
    b.classList.toggle('ok', kind === 'ok');
    $('cbKicker').textContent = kind === 'ok' ? 'Situación controlada' : 'Alerta atmosférica';
    $('cbTitle').textContent = kind === 'ok' ? 'Ciudad estabilizada' : 'Episodio de contaminación extrema';
    $('cbGoal').textContent = `Objetivo: bajar de ${fmt(TARGET, 1)} µg/m³`;
  }
  function updateBanner(sev) {
    const band = bandOf(vis.pm);
    $('cbPm').textContent = fmt(vis.pm);
    $('cbPm').style.color = band.color;
    $('cbBand').textContent = band.name;
    const prog = clamp((rec.startPm - vis.pm) / (rec.startPm - TARGET), 0, 1);
    $('cbGoalFill').style.width = `${prog * 100}%`;
    $('cbCases').textContent = fmt(rec.cases);
    const rate = casesPerHour(S.pm);
    $('cbRate').textContent = rate > 0 ? `+${fmt(rate)} por hora` : 'sin nuevos casos';
    if (phase !== 'win' && phase !== 'summary') {
      $('cbTitle').textContent = sev > 0.66 ? 'Episodio de contaminación extrema' : sev > 0.33 ? 'La situación sigue siendo grave' : 'Casi controlada: un empujón más';
    }
    $('crisisBanner').style.setProperty('--sev', String(sev));
  }
  function drawBillboard(force) {
    const key = `${phase === 'win' || phase === 'summary'}|${Math.round(S.pm)}`;
    if (!force && key === lastBB) return;
    lastBB = key;
    const bb = city.billboard, x = bb.canvas.getContext('2d'), w = 1024, h = 300;
    const ok = phase === 'win' || phase === 'summary', band = bandOf(S.pm);
    const col = ok ? '#3ecf8e' : band.color;
    x.clearRect(0, 0, w, h);
    x.fillStyle = ok ? 'rgba(4,30,18,.62)' : 'rgba(40,4,4,.62)';
    x.beginPath(); x.roundRect(8, 8, w - 16, h - 16, 26); x.fill();
    x.lineWidth = 8; x.strokeStyle = col; x.shadowColor = col; x.shadowBlur = 24; x.stroke(); x.shadowBlur = 0;
    for (let y = 14; y < h - 14; y += 6) { x.fillStyle = 'rgba(255,255,255,.035)'; x.fillRect(14, y, w - 28, 2); }
    // icono
    x.save(); x.translate(130, 150);
    if (ok) {
      x.fillStyle = col; x.beginPath(); x.arc(0, 0, 78, 0, 7); x.fill();
      x.strokeStyle = '#04150c'; x.lineWidth = 20; x.lineCap = 'round'; x.lineJoin = 'round';
      x.beginPath(); x.moveTo(-36, 2); x.lineTo(-8, 30); x.lineTo(40, -26); x.stroke();
    } else {
      x.fillStyle = '#ffcf3a'; x.beginPath(); x.moveTo(0, -84); x.lineTo(90, 72); x.lineTo(-90, 72); x.closePath(); x.fill();
      x.fillStyle = '#2a0606'; x.fillRect(-9, -36, 18, 64); x.beginPath(); x.arc(0, 50, 11, 0, 7); x.fill();
    }
    x.restore();
    const F = '"Libre Franklin", Arial, sans-serif';
    x.fillStyle = '#ffffff'; x.font = `800 46px ${F}`; x.fillText(ok ? 'AIRE ESTABILIZADO' : 'ALERTA PM2.5 · PEKÍN', 250, 82);
    x.fillStyle = col; x.font = `900 112px ${F}`; x.shadowColor = col; x.shadowBlur = 20;
    const v = fmt(S.pm); x.fillText(v, 250, 196); const vw = x.measureText(v).width; x.shadowBlur = 0;
    x.font = `700 40px ${F}`; x.fillText('µg/m³', 266 + vw, 192);
    x.fillStyle = '#ffffff'; x.font = `600 32px ${F}`;
    const rate = casesPerHour(S.pm);
    x.fillText(ok ? `${band.name} · gracias por actuar` : `${band.name} · ${fmt(rate)} personas con síntomas por hora`, 250, 252);
    bb.texture.needsUpdate = true;
  }
  function end(choice) {
    if (!active) return;
    active = false; phase = 'idle';
    sound.set(0, 0);
    // tras el fundido de la sirena, se suspende el audio (salvo que se haya vuelto a empezar)
    setTimeout(() => { if (!active) sound.sleep(); }, 1200);
    lidT = 0;
    document.body.classList.remove('crisis', 'crisis-win');
    ['crisisIntro', 'crisisCard', 'crisisSummary', 'crisisBanner'].forEach((id) => ($(id).hidden = true));
    $('crisisFeedback').className = '';
    if (choice !== 'repeat') { confetti.clear(); fwUntil = 0; }
    ctx.onEnd(choice === 'repeat' ? null : choice);
    ctx.markDirty();
    if (choice === 'repeat') start(true);
  }

  function pop(el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }

  // ------------------------------------------------------------ fuegos artificiales
  const FW_COLS = [[1, 0.75, 0.25], [0.3, 1, 0.6], [0.35, 0.65, 1], [1, 0.35, 0.55], [0.85, 0.5, 1], [1, 1, 1], [0.8, 1, 0.3]];
  function launchRocket() {
    rockets.push({
      x: -160 + Math.random() * 320, y: -55, z: -150 - Math.random() * 150,
      vx: (Math.random() - 0.5) * 10, vy: 70 + Math.random() * 25, vz: (Math.random() - 0.5) * 6,
      fuse: 1.0 + Math.random() * 0.6, c: FW_COLS[(Math.random() * FW_COLS.length) | 0],
    });
  }
  function explode(r) {
    const n = Math.round((110 + Math.random() * 60) * Q.fx), sp = 26 + Math.random() * 16, two = Math.random() < 0.35 ? FW_COLS[(Math.random() * FW_COLS.length) | 0] : r.c;
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u), v = sp * (0.85 + Math.random() * 0.3);
      const c = i % 3 ? r.c : two;
      fireworks.emit(r.x, r.y, r.z, s * Math.cos(a) * v, u * v + 4, s * Math.sin(a) * v, c[0] * FW_GAIN, c[1] * FW_GAIN, c[2] * FW_GAIN, 1.5 + Math.random() * 1.0);
    }
    for (let i = 0; i < 14 * Q.fx; i++) fireworks.emit(r.x, r.y, r.z, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, 3, 3, 3, 0.35);
    sound.pop();
  }
  function updateFireworks(dt) {
    if (fwUntil > 0) {
      fwUntil -= dt; nextRocket -= dt;
      if (nextRocket <= 0) { launchRocket(); if (Math.random() < 0.35) launchRocket(); nextRocket = 0.3 + Math.random() * 0.45; }
    }
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.vy -= 22 * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt; r.fuse -= dt;
      fireworks.emit(r.x, r.y, r.z, (Math.random() - 0.5) * 2, -4, (Math.random() - 0.5) * 2, 1.8, 1.35, 0.8, 0.45);
      if (r.fuse <= 0) { explode(r); rockets.splice(i, 1); }
    }
    fireworks.update(dt);
  }

  // ------------------------------------------------------------ luces del laboratorio
  function updateLights(dt, time) {
    const a = vis.alert, p = vis.party, strobe = 0.5 + 0.5 * Math.sin(time * 6.2);
    L.ceil.forEach((l, i) => {
      const f = Math.max(0, Math.sin(time * 6.2 + i * 1.6)); // como si la luz girara
      l.color.copy(base.ceilC).lerp(RED, a);
      let I = base.ceilI * (1 - a * 0.8) + base.ceilI * a * 1.1 * f * f;
      if (p > 0.001) {
        l.color.lerp(tmp.setHSL((time * 0.3 + i * 0.25) % 1, 0.9, 0.6), p);
        I = I * (1 - p) + base.ceilI * p * (0.75 + 0.35 * Math.sin(time * 5 + i * 1.3));
      }
      l.intensity = I;
    });
    L.ambient.color.copy(base.ambC).lerp(RED_AMB, a * 0.6);
    L.ambient.intensity = base.ambI * (1 + a * 0.4);
    L.cove.color.copy(base.coveC).lerp(RED, a * (0.4 + 0.6 * strobe));
    L.panel.color.copy(base.panelC).lerp(tmp2.copy(RED_DIM).lerp(RED, strobe * 0.7), a);
    if (p > 0.001) {
      L.cove.color.lerp(tmp.setHSL((time * 0.4) % 1, 0.9, 0.62), p);
      L.panel.color.lerp(tmp.setHSL((time * 0.25 + 0.5) % 1, 0.6, 0.75), p * 0.6);
    }
    const on = a + p > 0.01;
    A.beacons.forEach((r) => { r.visible = on; if (on) r.rotation.y += dt * (5.5 + p * 2); });
    A.beaconM.emissive.copy(base.beaconE);
    if (p > 0.001) A.beaconM.emissive.lerp(tmp.setHSL((time * 0.35) % 1, 1, 0.55), p);
    A.beaconM.emissiveIntensity = base.beaconI + (a + p) * 2.6;
    A.beamM.color.set('#ff2a1a');
    if (p > 0.001) A.beamM.color.lerp(tmp.setHSL((time * 0.35) % 1, 1, 0.55), p);
    A.beamM.opacity = a * 0.32 + p * 0.26;
  }
  function restoreLights() {
    L.ceil.forEach((l) => { l.color.copy(base.ceilC); l.intensity = base.ceilI; });
    L.ambient.color.copy(base.ambC); L.ambient.intensity = base.ambI;
    L.cove.color.copy(base.coveC); L.panel.color.copy(base.panelC);
    A.beaconM.emissive.copy(base.beaconE); A.beaconM.emissiveIntensity = base.beaconI;
    A.beamM.opacity = 0; A.beacons.forEach((r) => (r.visible = false));
    haze.visible = false;
    city.setFx({ alert: 0, party: 0, emergency: 0 });
  }

  // ------------------------------------------------------------ bucle (lo llama main.js)
  function update(dt, time) {
    // tapa de seguridad y botón
    lidA += (lidT - lidA) * (1 - Math.exp(-dt * 7));
    A.lid.rotation.x = -1.95 * lidA;
    A.cap.position.y = 0.1 - (phase === 'press' && pt > 0.32 ? 0.045 : 0);

    sparks.update(dt);
    updateFireworks(dt);
    confetti.update(dt);

    if (!active && vis.alert < 0.002 && vis.party < 0.002) {
      shakeRot.set(0, 0, 0); shakePos.set(0, 0, 0);
      if (!idleClean) { restoreLights(); idleClean = true; vis.alert = vis.party = 0; }
      return;
    }

    pt += dt;
    const live = active && phase !== 'press' && phase !== 'idle';
    if (phase === 'press' && pt > 0.55) goAlarm();
    if (phase === 'intro' && pt > 4.2) { $('crisisIntro').classList.add('out'); phase = 'decide'; pt = 0; showChoose(); }
    if (phase === 'intro' && pt > 3.7) $('crisisIntro').classList.add('out');
    if (phase === 'feedback' && pt > 2.0) {
      if (S.pm <= TARGET) win();
      else { phase = 'decide'; pt = 0; showChoose(); }
    }
    if (phase === 'win' && pt > 3.6) showSummary();

    // afectados: crecen mientras dura la crisis (hasta estabilizar)
    const crisisOn = live && phase !== 'win' && phase !== 'summary';
    if (crisisOn) {
      elapsed += dt;
      rec.cases += (casesPerHour(S.pm) / 60) * SIM_MIN * dt;
      if (!rec.samples.length || elapsed - rec.samples[rec.samples.length - 1].t > 0.5) sample();
    }

    // gravedad: 1 en el escenario inicial, 0 al llegar al objetivo
    const sev = rec && rec.startPm > TARGET ? clamp((S.pm - TARGET) / (rec.startPm - TARGET), 0, 1) : 0;
    const k = 1 - Math.exp(-dt * 2.5);
    const alertT = crisisOn ? 0.3 + 0.7 * sev : 0;
    const partyT = active && (phase === 'win' || phase === 'summary') ? 1 : 0;
    vis.alert += (alertT - vis.alert) * k;
    vis.party += (partyT - vis.party) * (1 - Math.exp(-dt * (partyT ? 2 : 0.8)));
    vis.pm += (S.pm - vis.pm) * Math.min(1, k * 1.8);
    city.setFx({ alert: vis.alert, party: vis.party, emergency: crisisOn ? Math.max(0.15, sev) : 0 });
    updateLights(dt, time);

    // bruma interior: sigue a la estimación
    haze.visible = vis.alert > 0.01;
    if (haze.visible) {
      const hn = Math.floor(HN * Q.particles);
      hGeo.setDrawRange(0, hn);
      hMat.opacity = Math.min(0.9, vis.alert * smogLevel(vis.pm) * 0.55 / Q.particles ** 0.3);
      for (let i = 0; i < hn; i++) {
        const j = i * 3, s = hSeed[i];
        hPos[j] += (0.12 + s * 0.25) * dt; hPos[j + 1] += Math.sin(time * 0.7 + s * 30) * 0.05 * dt;
        if (hPos[j] > 8.5) hPos[j] = -8.5;
      }
      hGeo.attributes.position.needsUpdate = true;
    }

    // sonido: la sirena se acelera y sube con la gravedad; se apaga al estabilizar
    sound.set(crisisOn ? 0.35 + 0.65 * sev : 0, crisisOn ? 0.15 + 0.5 * sev + vis.shake * 0.4 : 0, 0.3 + sev * 0.35);

    // temblores
    vis.shake *= Math.exp(-dt * 1.5);
    const amp = ctx.reduceMotion ? 0 : Math.max(vis.shake, crisisOn ? 0.05 + 0.12 * sev : 0);
    const t = time;
    shakeRot.set(
      amp * 0.018 * (Math.sin(t * 31) + 0.6 * Math.sin(t * 57.3)),
      amp * 0.018 * (Math.sin(t * 27.7 + 1) + 0.5 * Math.sin(t * 49.1)),
      amp * 0.012 * Math.sin(t * 23.3 + 2),
    );
    shakePos.set(amp * 0.03 * Math.sin(t * 41 + 3), amp * 0.03 * Math.sin(t * 37.4), 0);

    if (rec && live && time - lastBanner > 0.1) { lastBanner = time; updateBanner(sev); drawBillboard(false); }
  }

  return {
    start, update, shakeRot, shakePos,
    get active() { return active; },
    get phase() { return phase; },
    TARGET,
  };
}
