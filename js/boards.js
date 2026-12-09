// Texturas dibujadas en canvas: corchera con gráficas vivas, árbol holográfico, letrero LED y esferas.
import * as THREE from 'three';
import { DATA, BANDS, bandOf, curveHour, curveTemp, curveIws, iwsFromSlider, sliderFromIws, predict, ruleFor, IWS_MIN, IWS_MAX } from './model.js';

const P = DATA.patterns;
const NODES = DATA.model.nodes;
const HAND = '"Caveat", "Segoe Print", "Comic Sans MS", cursive';
const SANS = '"Libre Franklin", "Helvetica Neue", Arial, sans-serif';
const fmt = (v, d = 0) => v.toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });

function canvasTex(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { c, x: c.getContext('2d'), t };
}

// ================================================================ corchera
export function makeCorkboard() {
  const W = 2048, H = 1280;
  const { c, x, t } = canvasTex(W, H);
  // fondo de corcho pre-renderizado
  const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
  const b = bg.getContext('2d');
  b.fillStyle = '#b98a57'; b.fillRect(0, 0, W, H);
  for (let i = 0; i < 26000; i++) {
    const l = Math.random();
    b.fillStyle = l < 0.5 ? `rgba(90,55,25,${Math.random() * 0.35})` : `rgba(235,200,150,${Math.random() * 0.3})`;
    b.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 4, 2 + Math.random() * 3);
  }
  b.strokeStyle = '#6b4a2b'; b.lineWidth = 44; b.strokeRect(0, 0, W, H);

  const history = [];

  function card(px, py, w, h, rot, title, sub, color = '#fbf8f1') {
    x.save();
    x.translate(px + w / 2, py + h / 2); x.rotate(rot); x.translate(-w / 2, -h / 2);
    x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 22; x.shadowOffsetY = 10;
    x.fillStyle = color; x.fillRect(0, 0, w, h);
    x.shadowColor = 'transparent';
    // chincheta
    x.fillStyle = '#d33c3c'; x.beginPath(); x.arc(w / 2, 22, 13, 0, 7); x.fill();
    x.fillStyle = 'rgba(255,255,255,.6)'; x.beginPath(); x.arc(w / 2 - 4, 18, 4, 0, 7); x.fill();
    x.fillStyle = '#1d1b18'; x.font = `700 52px ${HAND}`; x.fillText(title, 34, 84);
    x.fillStyle = '#6d665c'; x.font = `500 22px ${SANS}`; x.fillText(sub, 36, 116);
    return () => x.restore();
  }

  function axes(ox, oy, w, h, yMax, yTicks) {
    x.strokeStyle = '#d9d2c4'; x.lineWidth = 1.5; x.fillStyle = '#8b847a'; x.font = `500 20px ${SANS}`;
    x.textAlign = 'right';
    for (const v of yTicks) {
      const yy = oy + h - (v / yMax) * h;
      x.beginPath(); x.moveTo(ox, yy); x.lineTo(ox + w, yy); x.stroke();
      x.fillText(String(v), ox - 10, yy + 7);
    }
    x.textAlign = 'left';
  }

  function marker(px, py, val, color) {
    x.fillStyle = color; x.strokeStyle = '#1d1b18'; x.lineWidth = 3;
    x.beginPath(); x.arc(px, py, 13, 0, 7); x.fill(); x.stroke();
    x.font = `800 30px ${SANS}`; x.fillStyle = '#1d1b18';
    const txt = `${fmt(val)}`;
    const tw = x.measureText(txt).width;
    const lx = Math.min(px + 18, px + 18), ly = py - 22;
    x.fillStyle = 'rgba(255,255,255,.92)'; x.fillRect(lx - 6, ly - 28, tw + 12, 36);
    x.fillStyle = '#1d1b18'; x.fillText(txt, lx, ly);
  }

  function draw(s) {
    const { hour, temp, iws, pm } = s;
    x.drawImage(bg, 0, 0);
    const band = bandOf(pm);
    const yMax = 200, yT = [0, 50, 100, 150, 200];

    // 1 · por hora
    let done = card(70, 70, 900, 540, -0.012, 'PM2.5 según la hora', `Gris: media real 2010–14 · Color: modelo con ${fmt(temp)} °C e Iws ${fmt(iws, 1)}`);
    {
      const ox = 90, oy = 150, w = 760, h = 320;
      axes(ox, oy, w, h, yMax, yT);
      const X = (i) => ox + (i / 23) * w, Y = (v) => oy + h - (Math.min(v, yMax) / yMax) * h;
      x.strokeStyle = '#a39b8f'; x.lineWidth = 5; x.beginPath();
      P.by_hour.forEach((r, i) => (i ? x.lineTo(X(i), Y(r.mean)) : x.moveTo(X(i), Y(r.mean)))); x.stroke();
      const cv = curveHour(temp, iws);
      x.strokeStyle = band.color; x.lineWidth = 8; x.lineJoin = 'round'; x.beginPath();
      cv.forEach((v, i) => (i ? x.lineTo(X(i), Y(v)) : x.moveTo(X(i), Y(v)))); x.stroke();
      x.fillStyle = '#8b847a'; x.font = `500 20px ${SANS}`; x.textAlign = 'center';
      for (const hh of [0, 6, 12, 18, 23]) x.fillText(`${hh}h`, X(hh), oy + h + 34);
      x.textAlign = 'left';
      x.strokeStyle = 'rgba(29,27,24,.35)'; x.setLineDash([8, 8]); x.lineWidth = 2;
      x.beginPath(); x.moveTo(X(hour), oy); x.lineTo(X(hour), oy + h); x.stroke(); x.setLineDash([]);
      marker(X(hour), Y(pm), pm, band.color);
    }
    done();

    // 2 · viento
    done = card(1050, 60, 930, 560, 0.01, 'El viento limpia el aire', 'Barras: media real por tramo de Iws · Línea: modelo (escala logarítmica)');
    {
      const ox = 100, oy = 150, w = 780, h = 320;
      axes(ox, oy, w, h, yMax, yT);
      const L = (v) => Math.log(v / IWS_MIN) / Math.log(IWS_MAX / IWS_MIN);
      const X = (v) => ox + L(Math.max(v, IWS_MIN)) * w, Y = (v) => oy + h - (Math.min(v, yMax) / yMax) * h;
      for (const r of P.by_iws) {
        const x0 = X(Math.max(r.lo, IWS_MIN)), x1 = X(Math.min(r.hi, IWS_MAX));
        x.fillStyle = 'rgba(120,110,98,.28)'; x.fillRect(x0 + 2, Y(r.mean), x1 - x0 - 4, oy + h - Y(r.mean));
      }
      const cv = curveIws(hour, temp);
      x.strokeStyle = band.color; x.lineWidth = 8; x.beginPath();
      cv.forEach(([w2, v], i) => (i ? x.lineTo(X(w2), Y(v)) : x.moveTo(X(w2), Y(v)))); x.stroke();
      x.fillStyle = '#8b847a'; x.font = `500 20px ${SANS}`; x.textAlign = 'center';
      for (const v of [1, 5, 20, 100, 400]) x.fillText(String(v), X(v), oy + h + 34);
      x.textAlign = 'left';
      marker(X(iws), Y(pm), pm, band.color);
    }
    done();

    // 3 · temperatura
    done = card(80, 690, 880, 530, 0.008, 'Y la temperatura…', `Barras: media real por tramo · Línea: modelo a las ${hour} h con Iws ${fmt(iws, 1)}`);
    {
      const ox = 90, oy = 150, w = 740, h = 300;
      axes(ox, oy, w, h, yMax, yT);
      const X = (v) => ox + ((v + 15) / 55) * w, Y = (v) => oy + h - (Math.min(v, yMax) / yMax) * h;
      for (const r of P.by_temp) {
        if (r.n < 200) continue;
        const x0 = X(r.mid - 2.5), x1 = X(r.mid + 2.5);
        x.fillStyle = 'rgba(120,110,98,.28)'; x.fillRect(x0 + 2, Y(r.mean), x1 - x0 - 4, oy + h - Y(r.mean));
      }
      const cv = curveTemp(hour, iws);
      x.strokeStyle = band.color; x.lineWidth = 8; x.beginPath();
      cv.forEach(([tt, v], i) => (i ? x.lineTo(X(tt), Y(v)) : x.moveTo(X(tt), Y(v)))); x.stroke();
      x.fillStyle = '#8b847a'; x.font = `500 20px ${SANS}`; x.textAlign = 'center';
      for (const v of [-10, 0, 10, 20, 30, 40]) x.fillText(`${v}°`, X(v), oy + h + 34);
      x.textAlign = 'left';
      marker(X(Math.max(-15, Math.min(40, temp))), Y(pm), pm, band.color);
    }
    done();

    // 4 · mapa de calor hora × viento
    done = card(1030, 680, 620, 540, -0.015, 'Mapa hora × viento', `Modelo con ${fmt(temp)} °C · cada celda es una estimación`);
    {
      const ox = 80, oy = 140, w = 500, h = 330, nx = 24, ny = 30;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const wv = iwsFromSlider(j / (ny - 1));
        const v = predict(i, temp, wv);
        x.fillStyle = bandOf(v).color;
        x.globalAlpha = 0.35 + Math.min(1, v / 190) * 0.65;
        x.fillRect(ox + (i * w) / nx, oy + h - ((j + 1) * h) / ny, w / nx + 0.5, h / ny + 0.5);
      }
      x.globalAlpha = 1;
      const cx = ox + ((hour + 0.5) * w) / nx, cy = oy + h - (sliderFromIws(Math.max(IWS_MIN, iws)) * (ny - 1) + 0.5) * (h / ny);
      x.strokeStyle = '#1d1b18'; x.lineWidth = 4; x.beginPath(); x.arc(cx, cy, 16, 0, 7); x.stroke();
      x.fillStyle = '#8b847a'; x.font = `500 19px ${SANS}`;
      x.fillText('0h', ox, oy + h + 28); x.fillText('23h', ox + w - 34, oy + h + 28);
      x.save(); x.translate(ox - 18, oy + h); x.rotate(-Math.PI / 2); x.fillText('Iws →', 0, 0); x.restore();
    }
    done();

    // 5 · post-it con historial
    history.push(pm); if (history.length > 40) history.shift();
    done = card(1700, 700, 300, 320, 0.05, 'Tu rastro', 'Últimos escenarios', '#ffe873');
    {
      const ox = 28, oy = 140, w = 244, h = 120;
      x.strokeStyle = '#1d1b18'; x.lineWidth = 4; x.beginPath();
      history.forEach((v, i) => {
        const px = ox + (history.length < 2 ? 0 : (i / (history.length - 1)) * w), py = oy + h - (v / 200) * h;
        i ? x.lineTo(px, py) : x.moveTo(px, py);
      });
      x.stroke();
      x.font = `700 36px ${HAND}`; x.fillStyle = '#1d1b18';
      x.fillText(`mín ${fmt(Math.min(...history))} · máx ${fmt(Math.max(...history))}`, 28, 300);
    }
    done();

    // leyenda de bandas
    x.save(); x.translate(1700, 1080);
    BANDS.slice(0, 5).forEach((bd, i) => {
      x.fillStyle = bd.color; x.fillRect(0, i * 30, 24, 22);
      x.fillStyle = '#2b2118'; x.font = `600 20px ${SANS}`; x.fillText(bd.name, 34, i * 30 + 18);
    });
    x.restore();

    t.needsUpdate = true;
  }
  return { canvas: c, texture: t, draw };
}

// ================================================================ árbol holográfico
export function makeHoloTree() {
  const W = 1600, H = 900;
  const { c, x, t } = canvasTex(W, H);
  // posiciones: hojas en orden, nodos internos al centro de sus hijos
  const pos = [];
  let leafI = 0;
  const nLeaves = NODES.filter((n) => n.f === -1).length;
  (function lay(i, d) {
    const n = NODES[i];
    if (n.f === -1) { pos[i] = { x: 70 + (leafI++ * (W - 140)) / (nLeaves - 1), y: 150 + d * 105, d }; return; }
    lay(n.l, d + 1); lay(n.r, d + 1);
    pos[i] = { x: (pos[n.l].x + pos[n.r].x) / 2, y: 150 + d * 105, d };
  })(0, 0);
  const FN = ['hora', 'temp', 'Iws'];

  function draw(s, discovered) {
    const { path, pm } = s;
    const on = new Set(path);
    x.clearRect(0, 0, W, H);
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(10,40,60,.92)'); g.addColorStop(1, 'rgba(4,18,30,.96)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(80,220,255,.08)'; x.lineWidth = 1;
    for (let yy = 0; yy < H; yy += 6) { x.beginPath(); x.moveTo(0, yy); x.lineTo(W, yy); x.stroke(); }

    x.fillStyle = '#7fe8ff'; x.font = `800 38px ${SANS}`;
    x.fillText('Cómo piensa el modelo', 60, 70);
    x.fillStyle = 'rgba(160,230,255,.75)'; x.font = `500 22px ${SANS}`;
    x.fillText(`Árbol de decisión · 5 preguntas · ${nLeaves} microclimas · MAE ${fmt(DATA.model.metrics.mae, 1)} µg/m³`, 60, 106);

    // aristas
    NODES.forEach((n, i) => {
      if (n.f === -1) return;
      for (const ch of [n.l, n.r]) {
        const act = on.has(i) && on.has(ch);
        x.strokeStyle = act ? '#7fe8ff' : 'rgba(127,232,255,.18)';
        x.lineWidth = act ? 6 : 2;
        x.beginPath(); x.moveTo(pos[i].x, pos[i].y); x.lineTo(pos[ch].x, pos[ch].y); x.stroke();
      }
    });
    // nodos
    NODES.forEach((n, i) => {
      const p = pos[i], act = on.has(i);
      if (n.f === -1) {
        const disc = discovered.has(i);
        x.fillStyle = disc ? bandOf(n.v).color : 'rgba(127,232,255,.12)';
        x.beginPath(); x.arc(p.x, p.y, act ? 18 : 11, 0, 7); x.fill();
        if (act) { x.strokeStyle = '#fff'; x.lineWidth = 4; x.stroke(); }
        if (!disc) { x.fillStyle = 'rgba(160,230,255,.6)'; x.font = `700 14px ${SANS}`; x.textAlign = 'center'; x.fillText('?', p.x, p.y + 5); x.textAlign = 'left'; }
      } else {
        x.fillStyle = act ? '#7fe8ff' : 'rgba(127,232,255,.35)';
        x.beginPath(); x.arc(p.x, p.y, act ? 9 : 6, 0, 7); x.fill();
        if (act && p.d < 5) {
          x.font = `600 19px ${SANS}`; x.fillStyle = '#dff8ff'; x.textAlign = 'center';
          x.fillText(`${FN[n.f]} ≤ ${fmt(n.t, 1)}`, p.x, p.y - 16); x.textAlign = 'left';
        }
      }
    });
    // regla activa
    const rule = ruleFor(path);
    x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(40, H - 150, W - 80, 110);
    x.fillStyle = bandOf(pm).color; x.font = `800 44px ${SANS}`;
    x.fillText(`${fmt(pm)} µg/m³`, 70, H - 82);
    x.fillStyle = '#dff8ff'; x.font = `500 25px ${SANS}`;
    x.fillText(`Microclima activo: ${rule.join('  ·  ')}`, 330, H - 90);
    x.fillStyle = 'rgba(160,230,255,.7)'; x.font = `500 21px ${SANS}`;
    x.fillText(`Basado en ${NODES[path[path.length - 1]].n.toLocaleString('es-ES')} horas de entrenamiento con condiciones parecidas · descubiertos ${discovered.size}/${nLeaves}`, 330, H - 56);
    t.needsUpdate = true;
  }
  return { canvas: c, texture: t, draw };
}

// ================================================================ letrero LED
export function makeLed() {
  const { c, x, t } = canvasTex(1024, 220);
  // alert = true durante la simulación de crisis: cabecera roja de alerta
  function draw(pm, alert = false) {
    const bd = bandOf(pm);
    x.fillStyle = alert ? '#1a0405' : '#07090c'; x.fillRect(0, 0, 1024, 220);
    x.fillStyle = alert ? 'rgba(255,60,60,.07)' : 'rgba(255,255,255,.04)';
    for (let i = 0; i < 1024; i += 8) for (let j = 0; j < 220; j += 8) x.fillRect(i, j, 5, 5);
    x.fillStyle = alert ? '#ff5a4d' : '#8aa0b5'; x.font = `700 30px ${SANS}`;
    x.fillText(alert ? '⚠ ALERTA · EPISODIO DE CONTAMINACIÓN' : 'PM2.5 ESTIMADO · PEKÍN', 40, 56);
    x.fillStyle = bd.color; x.shadowColor = bd.color; x.shadowBlur = 30;
    x.font = `800 128px ${SANS}`; x.fillText(fmt(pm), 40, 186);
    const w = x.measureText(fmt(pm)).width;
    x.shadowBlur = 0; x.font = `700 40px ${SANS}`; x.fillText('µg/m³', 60 + w, 184);
    x.textAlign = 'right'; x.font = `800 58px ${SANS}`; x.shadowBlur = 20;
    x.fillText(bd.name.toUpperCase(), 990, 170); x.textAlign = 'left'; x.shadowBlur = 0;
    t.needsUpdate = true;
  }
  return { texture: t, draw };
}

// ================================================================ esfera de reloj 24 h
export function makeClockFace() {
  const { c, x, t } = canvasTex(1024, 1024);
  const cx = 512;
  x.fillStyle = '#fbf6ea'; x.beginPath(); x.arc(cx, cx, 500, 0, 7); x.fill();
  // arco día/noche
  const g = x.createConicGradient(Math.PI / 2, cx, cx);
  g.addColorStop(0, '#1c2b4f'); g.addColorStop(0.2, '#1c2b4f'); g.addColorStop(0.3, '#f6c46a');
  g.addColorStop(0.5, '#ffe7a3'); g.addColorStop(0.72, '#f6a35a'); g.addColorStop(0.8, '#1c2b4f'); g.addColorStop(1, '#1c2b4f');
  x.strokeStyle = g; x.lineWidth = 46; x.beginPath(); x.arc(cx, cx, 440, 0, 7); x.stroke();
  for (let h = 0; h < 24; h++) {
    const a = (h / 24) * Math.PI * 2 + Math.PI / 2; // 0 h abajo, 12 h arriba
    const r1 = h % 6 === 0 ? 360 : 380;
    x.strokeStyle = '#1d1b18'; x.lineWidth = h % 6 === 0 ? 12 : 6;
    x.beginPath(); x.moveTo(cx + Math.cos(a) * r1, cx + Math.sin(a) * r1); x.lineTo(cx + Math.cos(a) * 410, cx + Math.sin(a) * 410); x.stroke();
    x.fillStyle = '#1d1b18'; x.font = `${h % 6 === 0 ? 800 : 600} ${h % 6 === 0 ? 64 : 40}px ${SANS}`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(String(h), cx + Math.cos(a) * 300, cx + Math.sin(a) * 300);
  }
  x.font = `700 44px ${HAND}`; x.fillStyle = '#6d665c'; x.fillText('reloj de 24 h', cx, cx + 170);
  t.needsUpdate = true;
  return t;
}

// ================================================================ escala del termómetro
export function makeThermoScale() {
  const { c, x, t } = canvasTex(256, 1024);
  x.fillStyle = '#f4efe4'; x.fillRect(0, 0, 256, 1024);
  for (let v = -20; v <= 45; v += 5) {
    const y = 980 - ((v + 20) / 65) * 940;
    x.fillStyle = '#1d1b18'; x.fillRect(150, y - 2, v % 10 === 0 ? 80 : 50, 5);
    if (v % 10 === 0) { x.font = `800 48px ${SANS}`; x.textAlign = 'right'; x.fillText(`${v}°`, 140, y + 16); }
  }
  t.needsUpdate = true;
  return t;
}
export const thermoY = (v) => (v + 20) / 65; // 0..1 a lo largo de la escala

// ================================================================ esfera del medidor de viento
export function makeGauge() {
  const { c, x, t } = canvasTex(512, 512);
  function draw(iws) {
    x.fillStyle = '#10181f'; x.beginPath(); x.arc(256, 256, 250, 0, 7); x.fill();
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    x.lineWidth = 34; x.strokeStyle = '#23323e'; x.beginPath(); x.arc(256, 256, 190, a0, a1); x.stroke();
    const s = sliderFromIws(Math.max(IWS_MIN, iws));
    const g = x.createLinearGradient(60, 0, 450, 0); g.addColorStop(0, '#3fa7ff'); g.addColorStop(1, '#7cffe0');
    x.strokeStyle = g; x.beginPath(); x.arc(256, 256, 190, a0, a0 + (a1 - a0) * s); x.stroke();
    x.fillStyle = '#9fb4c4'; x.font = `600 26px ${SANS}`; x.textAlign = 'center';
    for (const v of [1, 5, 20, 100, 400]) {
      const a = a0 + (a1 - a0) * sliderFromIws(v);
      x.fillText(String(v), 256 + Math.cos(a) * 130, 256 + Math.sin(a) * 130 + 9);
    }
    x.fillStyle = '#e8f6ff'; x.font = `800 74px ${SANS}`; x.fillText(fmt(iws, iws < 10 ? 1 : 0), 256, 300);
    x.fillStyle = '#7cffe0'; x.font = `700 28px ${SANS}`; x.fillText('Iws · m/s acum.', 256, 350);
    x.textAlign = 'left';
    t.needsUpdate = true;
  }
  return { texture: t, draw };
}

// ================================================================ monitores del puesto de análisis
// Dos pantallas vivas: una consola con los parámetros y la estimación, y la curva horaria del modelo.
export function makeMonitor(kind = 'console') {
  const W = 512, H = 300;
  const { c, x, t } = canvasTex(W, H);
  function draw(s) {
    const bd = bandOf(s.pm);
    x.fillStyle = '#0a1219'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#132330'; x.fillRect(0, 0, W, 34);
    for (const [i, col] of ['#ff5f57', '#febc2e', '#28c840'].entries()) { x.fillStyle = col; x.beginPath(); x.arc(20 + i * 20, 17, 6, 0, 7); x.fill(); }
    x.fillStyle = '#8fb3c9'; x.font = `600 16px ${SANS}`;
    if (kind === 'console') {
      x.fillText('air-guardian · árbol de decisión', 86, 23);
      const rows = [['hora', `${String(s.hour).padStart(2, '0')}:00 h`], ['TEMP', `${fmt(s.temp, 1)} °C`], ['Iws', fmt(s.iws, s.iws < 10 ? 1 : 0)]];
      x.font = `500 20px ui-monospace, Consolas, monospace`;
      rows.forEach(([k, v], i) => {
        x.fillStyle = '#5c7f96'; x.fillText(`> ${k}`, 24, 76 + i * 32);
        x.fillStyle = '#d6ecf7'; x.fillText(v, 130, 76 + i * 32);
      });
      x.fillStyle = '#5c7f96'; x.fillText('> PM2.5 estimado', 24, 186);
      x.fillStyle = bd.color; x.shadowColor = bd.color; x.shadowBlur = 18;
      x.font = `800 64px ${SANS}`; x.fillText(fmt(s.pm), 24, 258);
      const w = x.measureText(fmt(s.pm)).width;
      x.shadowBlur = 0; x.font = `700 22px ${SANS}`; x.fillText(`µg/m³ · ${bd.name}`, 36 + w, 254);
      // mini barra de la escala de referencia
      BANDS.forEach((b, i) => { x.fillStyle = b.color; x.globalAlpha = b === bd ? 1 : 0.28; x.fillRect(300 + i * 32, 70, 28, 96); });
      x.globalAlpha = 1;
    } else {
      x.fillText('curva horaria del modelo (tus valores)', 86, 23);
      const cv = curveHour(s.temp, s.iws);
      const yMax = Math.max(200, ...cv) * 1.05;
      const ox = 40, oy = 56, w = W - 64, h = H - 96;
      x.strokeStyle = '#1d3344'; x.lineWidth = 1;
      for (let v = 0; v <= yMax; v += 50) { const yy = oy + h - (v / yMax) * h; x.beginPath(); x.moveTo(ox, yy); x.lineTo(ox + w, yy); x.stroke(); }
      x.fillStyle = '#5c7f96'; x.font = `500 14px ${SANS}`;
      for (const hh of [0, 6, 12, 18, 23]) x.fillText(String(hh), ox + (hh / 23) * w - 4, oy + h + 22);
      x.strokeStyle = '#7fe8ff'; x.lineWidth = 3; x.beginPath();
      cv.forEach((v, i) => { const px = ox + (i / 23) * w, py = oy + h - (v / yMax) * h; i ? x.lineTo(px, py) : x.moveTo(px, py); });
      x.stroke();
      const px = ox + (s.hour / 23) * w, py = oy + h - (s.pm / yMax) * h;
      x.fillStyle = bd.color; x.shadowColor = bd.color; x.shadowBlur = 14;
      x.beginPath(); x.arc(px, py, 8, 0, 7); x.fill(); x.shadowBlur = 0;
    }
    t.needsUpdate = true;
  }
  return { texture: t, draw };
}

// ================================================================ pizarra blanca (estática, cifras de DATA)
export function makeWhiteboard() {
  const W = 1024, H = 480;
  const { c, x, t } = canvasTex(W, H);
  const M = DATA.model;
  x.fillStyle = '#f7f9fa'; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(120,140,160,.08)'; x.fillRect(30, 30, W - 60, H - 60);
  x.fillStyle = '#1f5fa8'; x.font = `700 52px ${HAND}`;
  x.fillText(`Árbol de decisión · profundidad ${M.max_depth}`, 40, 76);
  x.fillStyle = '#2b2723'; x.font = `600 38px ${HAND}`;
  x.fillText(`entradas: hora, TEMP, Iws  →  PM2.5`, 40, 130);
  x.fillStyle = '#c0392b';
  x.fillText(`MAE test ≈ ${fmt(M.metrics.mae)} µg/m³   ·   R² ${fmt(M.metrics.r2, 2)}`, 40, 184);
  x.fillStyle = '#2b2723';
  x.fillText(`${M.n_leaves} hojas = ${M.n_leaves} microclimas`, 40, 238);
  // boceto de árbol
  x.strokeStyle = '#2b8a8a'; x.lineWidth = 4; x.fillStyle = '#2b8a8a';
  const node = (px, py) => { x.beginPath(); x.arc(px, py, 12, 0, 7); x.fill(); };
  const lv = [[[780, 70]], [[680, 160], [880, 160]], [[630, 250], [730, 250], [830, 250], [930, 250]]];
  for (let l = 0; l < lv.length - 1; l++) lv[l].forEach(([px, py], i) => {
    for (const [qx, qy] of lv[l + 1].slice(i * 2, i * 2 + 2)) { x.beginPath(); x.moveTo(px, py); x.lineTo(qx, qy); x.stroke(); }
  });
  lv.flat().forEach(([px, py]) => node(px, py));
  x.fillStyle = '#2b2723'; x.font = `600 32px ${HAND}`;
  x.fillText('¿Iws ≤ …?', 800, 60);
  // importancias como barras a mano
  const imp = M.importances;
  x.font = `600 34px ${HAND}`;
  [['Iws', imp.Iws, '#1f5fa8'], ['TEMP', imp.TEMP, '#c0392b'], ['hora', imp.hour, '#d68910']].forEach(([k, v, col], i) => {
    const yy = 300 + i * 52;
    x.fillStyle = '#2b2723'; x.fillText(k, 40, yy + 26);
    x.fillStyle = col; x.fillRect(150, yy + 4, v * 520, 26);
    x.fillStyle = '#2b2723'; x.fillText(`${fmt(v * 100)} %`, 160 + v * 520, yy + 28);
  });
  x.fillStyle = '#6d665c'; x.font = `600 28px ${HAND}`; x.fillText('importancia de cada variable', 600, 440);
  t.needsUpdate = true;
  return t;
}

// ================================================================ póster de tabla periódica (decorativo, sin cifras del análisis)
export function makePoster() {
  const W = 512, H = 360;
  const { c, x, t } = canvasTex(W, H);
  x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#1d1b18'; x.font = `800 26px ${SANS}`; x.fillText('Tabla periódica', 24, 40);
  const cols = ['#f6ad55', '#68d391', '#63b3ed', '#fc8181', '#b794f4', '#f6e05e'];
  const layout = ['1.................1', '11..........111111', '11..........111111', '111111111111111111', '111111111111111111', '11.1111111111111111', '11.1111111111111111'];
  layout.forEach((row, r) => [...row].forEach((ch, k) => {
    if (ch !== '1' || k > 17) return;
    x.fillStyle = cols[(k < 2 ? 0 : k > 11 ? 3 + (k % 3) : 1 + (r % 2))];
    x.fillRect(24 + k * 26, 62 + r * 30, 23, 26);
  }));
  x.fillStyle = '#6d665c'; x.font = `500 15px ${SANS}`; x.fillText('Laboratorio Air Guardian', 24, 340);
  t.needsUpdate = true;
  return t;
}

// ================================================================ cartel luminoso de salida
export function makeExitSign() {
  const { c, x, t } = canvasTex(256, 96);
  x.fillStyle = '#0f8a45'; x.fillRect(0, 0, 256, 96);
  x.fillStyle = '#eafff1'; x.font = `800 44px ${SANS}`; x.textAlign = 'center'; x.fillText('SALIDA', 128, 64);
  t.needsUpdate = true;
  return t;
}

// ================================================================ consola del botón rojo
/** Franjas diagonales amarillas y negras (señal de peligro). */
export function makeHazard() {
  const { c, x, t } = canvasTex(256, 256);
  x.fillStyle = '#f3b23a'; x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#1c1a17';
  for (let i = -256; i < 512; i += 64) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 32, 0); x.lineTo(i + 32 - 256, 256); x.lineTo(i - 256, 256); x.closePath(); x.fill(); }
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
/** Placa de la consola: «SIMULADOR DE CRISIS». */
export function makeAlarmPlate() {
  const { c, x, t } = canvasTex(512, 160);
  x.fillStyle = '#d8232a'; x.fillRect(0, 0, 512, 160);
  x.strokeStyle = '#fff'; x.lineWidth = 8; x.strokeRect(10, 10, 492, 140);
  x.fillStyle = '#fff'; x.textAlign = 'center';
  x.font = `800 56px ${SANS}`; x.fillText('EMERGENCIA', 256, 78);
  x.font = `700 30px ${SANS}`; x.fillText('SIMULADOR DE CRISIS', 256, 124);
  t.needsUpdate = true;
  return t;
}
