// Portada tipo periódico: todos los números salen de los datos del modelo (data/model.js, generado)
import { DATA, BANDS } from './model.js';
import { $, fmt, esc, LOCALE } from './util.js';
import { T } from './i18n/index.js';

const P = DATA.patterns, H = P.headlines, M = DATA.model.metrics;
const INK = '#171512', AMBER = '#c4631b', SKY = '#2f78b7';
const TX = T.paper;
const MONTHS = TX.months, MONTHS_L = TX.monthsLong, DIRS = TX.dirs;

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
    if (hi?.(r, i)) b += `<text x="${x + bw / 2}" y="${h - 28 - bh}" text-anchor="middle" class="val">${fmt(r.v)}</text>`;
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
  $('paperDate').textContent = today.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('paperRows').textContent = TX.rows(DATA.source.rows_clean);
  $('paperKicker').textContent = TX.kicker(DATA.source.rows_clean);

  // --- titular principal: el viento
  const imp = DATA.model.importances, pct = (v) => Math.round(v * 100);
  $('leadTitle').textContent = TX.leadTitle;
  $('leadDek').textContent = TX.leadDek(H.calm_mean, H.windy_mean, H.calm_vs_windy_ratio);
  $('leadBody').textContent = TX.leadBody(pct(imp.Iws), pct(imp.TEMP), pct(imp.hour));
  const iwsRows = P.by_iws.map((r) => ({ label: `Iws ${r.key}`, v: r.mean }));
  $('chIws').innerHTML = hbars(iwsRows, { w: 560, rowH: 34, labelW: 110, colorFn: (r) => bandColor(r.v) });

  // --- hora
  const hv = P.by_hour.map((r) => r.mean);
  $('hourTitle').textContent = TX.hourTitle;
  $('hourBody').textContent = TX.hourBody(H.peak_hour, H.peak_hour_mean, H.low_hour, H.low_hour_mean);
  $('chHour').innerHTML = hourLine(hv, {});
  const seasonCol = { Invierno: SKY, Primavera: '#4c9a5b', Verano: AMBER, Otoño: '#8a5a2b' };
  $('chSeasons').innerHTML = ['Invierno', 'Primavera', 'Verano', 'Otoño']
    .map((s) => {
      const v = P.hour_season[s];
      const avg = v.reduce((a, b) => a + b, 0) / v.length;
      return `<div><span>${esc(TX.seasons[s] ?? s)} <b>${fmt(avg)}</b></span>${hourLine(v, { w: 120, h: 48, small: true, annotate: false, color: seasonCol[s] })}</div>`;
    })
    .join('');

  // --- mes
  const mRows = P.by_month.map((r) => ({ label: MONTHS[r.key - 1], v: r.mean }));
  const topM = [...P.by_month].sort((a, b) => b.mean - a.mean).slice(0, 2).map((r) => MONTHS_L[r.key - 1]);
  $('monthTitle').textContent = TX.monthTitle(cap(topM[0]), topM[1]);
  $('monthBody').textContent = TX.monthBody(cap(MONTHS_L[H.best_month - 1]), H.best_month_mean, H.worst_month_mean, MONTHS_L[H.worst_month - 1]);
  const top2 = [...mRows].sort((a, b) => b.v - a.v).slice(0, 2).map((r) => r.label);
  $('chMonth').innerHTML = vbars(mRows, { colorFn: (r) => (top2.includes(r.label) ? AMBER : '#3c3833'), hi: (r) => top2.includes(r.label) || r.label === MONTHS[H.best_month - 1] });

  $('dirTitle').textContent = TX.dirTitle;
  const dRows = [...P.by_dir].sort((a, b) => b.mean - a.mean).map((r) => ({ label: DIRS[r.key] || r.key, v: r.mean }));
  $('chDir').innerHTML = hbars(dRows, { w: 360, rowH: 28, labelW: 120, colorFn: (r, i) => (i === 0 ? AMBER : r.label === DIRS.NW ? SKY : '#3c3833') });

  // --- temperatura
  const tRows = P.by_temp.filter((r) => r.n > 200).map((r) => ({ label: r.key.split('…')[0], v: r.mean }));
  const tMax = P.by_temp.filter((r) => r.n > 200).reduce((a, b) => (b.mean > a.mean ? b : a));
  $('tempTitle').textContent = TX.tempTitle;
  $('tempBody').textContent = TX.tempBody(P.spearman.TEMP, tMax.key, tMax.mean);
  $('chTemp').innerHTML = vbars(tRows, { colorFn: (r) => (Number(r.label) < 5 ? SKY : Number(r.label) >= 30 ? AMBER : '#3c3833'), hi: (r) => r.v === tMax.mean });
  $('recordVal').textContent = `${fmt(H.max_value)} µg/m³`;
  const [d, hr] = H.max_date.split(' ');
  const [y, mo, dd] = d.split('-').map(Number);
  $('recordDate').textContent = TX.recordDate(dd, MONTHS_L[mo - 1], y, hr, H.pct_over_150);

  // --- método
  const gain = (1 - M.mae / M.mae_baseline_mean) * 100;
  const sp = DATA.model.split;
  $('methodBody').textContent = TX.methodBody(DATA.model.max_depth, DATA.model.n_leaves, fmtDate(sp.test_from), fmtDate(sp.test_to), gain);
  $('maeRow').innerHTML = `${[
    [TX.mae.tree, M.mae, true],
    [TX.mae.mean, M.mae_baseline_mean],
    [TX.mae.hour, M.mae_baseline_hour],
  ]
    .map(([l, v, hl]) => `<div class="${hl ? 'hl' : ''}"><b>${fmt(v, 1)}</b><span>${esc(l)}</span></div>`)
    .join('')}<p>${esc(TX.maeNote(M.r2))}</p>`;

  // --- distribución
  const hRows = P.hist.map((r) => ({ label: r.hi >= 1000 ? `> ${r.lo}` : `${r.lo}–${r.hi}`, v: r.pct }));
  $('chHist').innerHTML = hbars(hRows, { w: 380, rowH: 22, labelW: 80, colorFn: (_r, i) => bandColor(P.hist[i].lo + 0.1) }).replace(/class="val">([\d.,]+)</g, 'class="val">$1 %<');
  // (porcentajes con un decimal)
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function fmtDate(s) {
  const [year, m, day] = s.split('-').map(Number);
  return TX.date({ day, month: MONTHS_L[m - 1], year });
}
