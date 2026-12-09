// Portada tipo periódico: todos los números salen de data/model.json
import { DATA, BANDS } from './model.js';

const P = DATA.patterns, H = P.headlines, M = DATA.model.metrics;
const INK = '#171512', AMBER = '#c4631b', SKY = '#2f78b7', GREY = '#8b847a';
const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const MONTHS_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIRS = { cv: 'Calma / variable', SE: 'Sureste', NE: 'Noreste', NW: 'Noroeste' };
const fmt = (v, d = 0) => v.toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function svg(w, h, body) {
  return `<svg viewBox="0 0 ${w} ${h}" role="img" preserveAspectRatio="xMidYMid meet">${body}</svg>`;
}

/** Barras horizontales con etiqueta a la izquierda y valor a la derecha. */
function hbars(rows, { w = 520, rowH = 30, labelW = 120, colorFn, max }) {
  const mx = max ?? Math.max(...rows.map((r) => r.v));
  const h = rows.length * rowH + 6;
  let b = '';
  rows.forEach((r, i) => {
    const y = i * rowH + 4;
    const bw = ((w - labelW - 70) * r.v) / mx;
    b += `<text x="${labelW - 10}" y="${y + rowH / 2 + 5}" text-anchor="end" class="lbl">${esc(r.label)}</text>`;
    b += `<rect x="${labelW}" y="${y + 4}" width="${bw}" height="${rowH - 10}" fill="${colorFn ? colorFn(r, i) : INK}" rx="2"/>`;
    b += `<text x="${labelW + bw + 8}" y="${y + rowH / 2 + 5}" class="val">${fmt(r.v, r.v < 10 && r.v % 1 ? 1 : 0)}</text>`;
  });
  return svg(w, h, b);
}

/** Columnas verticales. */
function vbars(rows, { w = 360, h = 170, colorFn, hi }) {
  const mx = Math.max(...rows.map((r) => r.v)) * 1.12;
  const bw = (w - 10) / rows.length;
  let b = '';
  rows.forEach((r, i) => {
    const bh = ((h - 40) * r.v) / mx;
    const x = 5 + i * bw;
    b += `<rect x="${x + 3}" y="${h - 22 - bh}" width="${bw - 6}" height="${bh}" fill="${colorFn ? colorFn(r, i) : INK}" rx="1.5"/>`;
    b += `<text x="${x + bw / 2}" y="${h - 6}" text-anchor="middle" class="tick">${esc(r.label)}</text>`;
    if (hi && hi(r, i)) b += `<text x="${x + bw / 2}" y="${h - 28 - bh}" text-anchor="middle" class="val">${fmt(r.v)}</text>`;
  });
  return svg(w, h, b);
}

/** Línea por hora con área, marcando pico y valle. */
function hourLine(vals, { w = 360, h = 190, color = INK, annotate = true, small = false }) {
  const lo = small ? 50 : 70, hi = small ? 170 : 125;
  const padL = small ? 4 : 30, padR = small ? 4 : 10, padT = small ? 6 : 18, padB = small ? 6 : 24;
  const X = (i) => padL + (i * (w - padL - padR)) / 23;
  const Y = (v) => padT + ((hi - v) * (h - padT - padB)) / (hi - lo);
  const pts = vals.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  let b = '';
  if (!small) {
    for (const g of [80, 100, 120]) {
      b += `<line x1="${padL}" x2="${w - padR}" y1="${Y(g)}" y2="${Y(g)}" class="grid"/>`;
      b += `<text x="${padL - 6}" y="${Y(g) + 4}" text-anchor="end" class="tick">${g}</text>`;
    }
    for (const t of [0, 6, 12, 18, 23]) b += `<text x="${X(t)}" y="${h - 6}" text-anchor="middle" class="tick">${t}h</text>`;
    b += `<rect x="${X(6)}" y="${padT}" width="${X(18) - X(6)}" height="${h - padT - padB}" fill="#f4d58d" opacity=".28"/>`;
  }
  b += `<polygon points="${X(0)},${h - padB} ${pts} ${X(23)},${h - padB}" fill="${color}" opacity=".12"/>`;
  b += `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="${small ? 2 : 2.6}" stroke-linejoin="round"/>`;
  if (annotate) {
    const iMax = vals.indexOf(Math.max(...vals)), iMin = vals.indexOf(Math.min(...vals));
    b += `<circle cx="${X(iMax)}" cy="${Y(vals[iMax])}" r="4.5" fill="${AMBER}"/>`;
    b += `<text x="${X(iMax) + 8}" y="${Y(vals[iMax]) + 4}" class="ann">${iMax}h · ${fmt(vals[iMax])}</text>`;
    b += `<circle cx="${X(iMin)}" cy="${Y(vals[iMin])}" r="4.5" fill="${SKY}"/>`;
    b += `<text x="${X(iMin)}" y="${Y(vals[iMin]) + 20}" text-anchor="middle" class="ann">${iMin}h · ${fmt(vals[iMin])}</text>`;
  }
  return svg(w, h, b);
}

const bandColor = (v) => BANDS.find((b) => v <= b.max).color;

export function renderNewspaper() {
  const today = new Date();
  $('paperDate').textContent = today.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('paperRows').textContent = `${fmt(DATA.source.rows_clean)} horas válidas`;

  // --- titular principal: el viento
  $('leadTitle').textContent = `El viento barre Pekín: sin él, el PM2.5 casi se triplica`;
  $('leadDek').textContent = `Con el viento acumulado en calma (Iws < 5) la concentración media es de ${fmt(H.calm_mean)} µg/m³; cuando supera 50, baja a ${fmt(H.windy_mean)}. Es ${fmt(H.calm_vs_windy_ratio, 1)} veces menos.`;
  $('leadBody').textContent = `Iws suma la velocidad del viento hora a hora mientras sopla en la misma dirección. Cuanto más tiempo lleva soplando, más partículas se ha llevado. Es, con diferencia, la variable que más pesa en nuestro modelo: ${Math.round(DATA.model.importances.Iws * 100)} % de la importancia, frente al ${Math.round(DATA.model.importances.TEMP * 100)} % de la temperatura y el ${Math.round(DATA.model.importances.hour * 100)} % de la hora.`;
  const iwsRows = P.by_iws.map((r) => ({ label: `Iws ${r.key}`, v: r.mean }));
  $('chIws').innerHTML = hbars(iwsRows, { w: 560, rowH: 34, labelW: 110, colorFn: (r) => bandColor(r.v) });

  // --- hora
  const hv = P.by_hour.map((r) => r.mean);
  $('hourTitle').textContent = 'La ciudad respira peor de noche';
  $('hourBody').textContent = `El pico medio llega a la ${H.peak_hour} h (${fmt(H.peak_hour_mean)} µg/m³) y el valle a las ${H.low_hour} h (${fmt(H.low_hour_mean)}). Por la tarde la capa de aire es más alta y dispersa mejor; de noche se aplasta sobre la ciudad. El patrón se repite en las cuatro estaciones, con el invierno muy por encima.`;
  $('chHour').innerHTML = hourLine(hv, {});
  const seasonCol = { Invierno: SKY, Primavera: '#4c9a5b', Verano: AMBER, Otoño: '#8a5a2b' };
  $('chSeasons').innerHTML = ['Invierno', 'Primavera', 'Verano', 'Otoño']
    .map((s) => {
      const v = P.hour_season[s];
      const avg = v.reduce((a, b) => a + b, 0) / v.length;
      return `<div><span>${s} <b>${fmt(avg)}</b></span>${hourLine(v, { w: 120, h: 48, small: true, annotate: false, color: seasonCol[s] })}</div>`;
    })
    .join('');

  // --- mes
  const mRows = P.by_month.map((r) => ({ label: MONTHS[r.key - 1], v: r.mean }));
  const topM = [...P.by_month].sort((a, b) => b.mean - a.mean).slice(0, 2).map((r) => MONTHS_L[r.key - 1]);
  $('monthTitle').textContent = `${cap(topM[0])} y ${topM[1]}, los meses más turbios`;
  $('monthBody').textContent = `Los meses de calefacción y de estancamiento otoñal destacan. ${cap(MONTHS_L[H.best_month - 1])} es el más limpio (${fmt(H.best_month_mean)} µg/m³) frente a los ${fmt(H.worst_month_mean)} de ${MONTHS_L[H.worst_month - 1]}.`;
  const top2 = [...mRows].sort((a, b) => b.v - a.v).slice(0, 2).map((r) => r.label);
  $('chMonth').innerHTML = vbars(mRows, { colorFn: (r) => (top2.includes(r.label) ? AMBER : '#3c3833'), hi: (r) => top2.includes(r.label) || r.label === MONTHS[H.best_month - 1] });

  $('dirTitle').textContent = 'Si el viento no decide, el aire se queda';
  const dRows = [...P.by_dir].sort((a, b) => b.mean - a.mean).map((r) => ({ label: DIRS[r.key] || r.key, v: r.mean }));
  $('chDir').innerHTML = hbars(dRows, { w: 360, rowH: 28, labelW: 120, colorFn: (r, i) => (i === 0 ? AMBER : r.label === 'Noroeste' ? SKY : '#3c3833') });

  // --- temperatura
  const tRows = P.by_temp.filter((r) => r.n > 200).map((r) => ({ label: r.key.split('…')[0], v: r.mean }));
  const tMax = P.by_temp.filter((r) => r.n > 200).reduce((a, b) => (b.mean > a.mean ? b : a));
  $('tempTitle').textContent = 'La temperatura, sola, engaña';
  $('tempBody').textContent = `Su correlación con el PM2.5 es casi nula (ρ = ${fmt(P.spearman.TEMP, 2)}), pero el patrón no es plano: el máximo aparece entre ${tMax.key} °C (${fmt(tMax.mean)} µg/m³), con las inversiones térmicas de invierno, y el aire mejora por encima de 30 °C. Combinada con el viento, el árbol sí la aprovecha.`;
  $('chTemp').innerHTML = vbars(tRows, { colorFn: (r) => (Number(r.label) < 5 ? SKY : Number(r.label) >= 30 ? AMBER : '#3c3833'), hi: (r) => r.v === tMax.mean });
  $('recordVal').textContent = `${fmt(H.max_value)} µg/m³`;
  const [d, hr] = H.max_date.split(' ');
  const [y, mo, dd] = d.split('-').map(Number);
  $('recordDate').textContent = `${dd} de ${MONTHS_L[mo - 1]} de ${y}, ${hr} h. El ${fmt(H.pct_over_150, 1)} % de las horas superó 150 µg/m³.`;

  // --- método
  const gain = ((1 - M.mae / M.mae_baseline_mean) * 100).toFixed(1);
  const sp = DATA.model.split;
  $('methodBody').textContent = `Árbol de decisión de 5 niveles (${DATA.model.n_leaves} hojas) con solo tres variables: hora, temperatura y viento acumulado. Entrenado con el 80 % más antiguo de los datos y evaluado en el 20 % final (${fmtDate(sp.test_from)} a ${fmtDate(sp.test_to)}). Mejora un ${gain.replace('.', ',')} % a predecir siempre la media, pero el error sigue siendo alto: capta tendencias, no episodios extremos.`;
  $('maeRow').innerHTML = [
    ['MAE del árbol', M.mae, true],
    ['Siempre la media', M.mae_baseline_mean],
    ['Media por hora', M.mae_baseline_hour],
  ]
    .map(([l, v, hl]) => `<div class="${hl ? 'hl' : ''}"><b>${fmt(v, 1)}</b><span>${l}</span></div>`)
    .join('') + `<p>µg/m³ de error absoluto medio en el periodo de prueba · R² = ${fmt(M.r2, 2)}</p>`;

  // --- distribución
  const hRows = P.hist.map((r) => ({ label: r.hi >= 1000 ? `> ${r.lo}` : `${r.lo}–${r.hi}`, v: r.pct }));
  $('chHist').innerHTML = hbars(hRows, { w: 380, rowH: 22, labelW: 80, colorFn: (r, i) => bandColor(P.hist[i].lo + 0.1) }).replace(/class="val">([\d.,]+)</g, 'class="val">$1 %<');
  // (porcentajes con un decimal)
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function fmtDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return `${d} de ${MONTHS_L[m - 1]} de ${y}`;
}
