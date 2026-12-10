// Modelo exportado desde analysis/analyze.py (DecisionTreeRegressor, max_depth=5)
import { validate } from './contract.js';
import { loadData } from './data-source.js';
import { SMOG, IWS_RANGE, DATA_URL, LEAF_ERROR_MIN_HOURS } from './config.js';
import { T } from './i18n/index.js';

// Los datos llegan por la fuente de datos (window.AG_DATA o, si falta, el JSON) y se validan contra
// el contrato antes de que ningún módulo los use. La espera de nivel superior hace que los módulos
// que importan DATA esperen a tenerlos; un error aquí lo convierte boot.js en el aviso de datos.
const { data } = await loadData({ url: DATA_URL });
const problems = validate(data);
if (problems.length) throw Object.assign(new Error(`Datos del modelo incompatibles: ${problems.join('; ')}`), { agKind: 'data' });

export const DATA = data;
const NODES = DATA.model.nodes;
const FEAT = DATA.model.features; // ["hour","TEMP","Iws"]

/** Recorre el árbol exactamente igual que scikit-learn (x <= umbral → izquierda). x en el orden de FEAT. */
export function predictVector(x) {
  const path = [0];
  let i = 0;
  while (NODES[i].f !== -1) {
    i = x[NODES[i].f] <= NODES[i].t ? NODES[i].l : NODES[i].r;
    path.push(i);
  }
  return { value: NODES[i].v, leaf: i, path, n: NODES[i].n };
}
/** Atajo posicional (hora, temperatura, viento): el orden de FEAT. */
export const predictPath = (...x) => predictVector(x);
export const predict = (...x) => predictVector(x).value;

export const LEAVES = NODES.map((n, i) => (n.f === -1 ? i : -1)).filter((i) => i >= 0);
export const MAE = DATA.model.metrics.mae;

/**
 * Error típico del árbol en un microclima: MAE del periodo de prueba en esa hoja. Si la hoja apenas
 * aparece en la prueba (menos de LEAF_ERROR_MIN_HOURS horas), devuelve el MAE global.
 * @returns {{ mae: number, n: number, local: boolean }}  local = es el error de la hoja
 */
export function leafError(leaf) {
  const e = DATA.model.leaf_error[leaf];
  const local = !!e && e.mae !== null && e.n >= LEAF_ERROR_MIN_HOURS;
  return { mae: local ? e.mae : MAE, n: e?.n ?? 0, local };
}

/** Regla legible de la hoja actual (condiciones combinadas por variable). */
export function ruleFor(path) {
  const lim = Object.fromEntries(FEAT.map((f) => [f, [-Infinity, Infinity]]));
  for (let k = 0; k < path.length - 1; k++) {
    const n = NODES[path[k]];
    const name = FEAT[n.f];
    if (path[k + 1] === n.l) lim[name][1] = Math.min(lim[name][1], n.t);
    else lim[name][0] = Math.max(lim[name][0], n.t);
  }
  const parts = [];
  for (const k of FEAT) {
    const [lo, hi] = lim[k];
    if (lo === -Infinity && hi === Infinity) continue;
    const { label, value } = T.columns[k];
    const r = (v) => value(Math.round(v * 10) / 10);
    if (lo === -Infinity) parts.push(`${label} ≤ ${r(hi)}`);
    else if (hi === Infinity) parts.push(`${label} > ${r(lo)}`);
    else parts.push(`${r(lo)} < ${label} ≤ ${r(hi)}`);
  }
  return parts;
}

/** Escala de referencia (cortes de la EPA para PM2.5, solo orientativa). Nombres en i18n. */
export const BANDS = [
  { max: 12, name: T.bands[0], color: '#3ecf8e' },
  { max: 35.4, name: T.bands[1], color: '#c7d93b' },
  { max: 55.4, name: T.bands[2], color: '#f5b83d' },
  { max: 150.4, name: T.bands[3], color: '#f07a3a' },
  { max: 250.4, name: T.bands[4], color: '#d8434e' },
  { max: Infinity, name: T.bands[5], color: '#8e3b9e' },
];
export const bandOf = (p) => BANDS.find((b) => p <= b.max);

/** 0 = cielo limpio, 1 = la peor niebla que puede dar el modelo. */
export function smogLevel(p) {
  const t = Math.min(1, Math.max(0, (p - SMOG.start) / SMOG.span));
  return t ** SMOG.gamma;
}

// --- curvas de dependencia: el modelo evaluado variando una sola variable
export const IWS_MIN = IWS_RANGE.min, IWS_MAX = IWS_RANGE.max;
export const iwsFromSlider = (s) => IWS_MIN * (IWS_MAX / IWS_MIN) ** s;
export const sliderFromIws = (v) => Math.log(v / IWS_MIN) / Math.log(IWS_MAX / IWS_MIN);

export function curveHour(temp, iws) {
  return Array.from({ length: 24 }, (_, h) => predict(h, temp, iws));
}
export function curveTemp(hour, iws, lo = -15, hi = 40) {
  const out = [];
  for (let t = lo; t <= hi; t += 0.5) out.push([t, predict(hour, t, iws)]);
  return out;
}
export function curveIws(hour, temp, n = 120) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const w = iwsFromSlider(i / n);
    out.push([w, predict(hour, temp, w)]);
  }
  return out;
}
