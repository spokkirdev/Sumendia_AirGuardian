// Modelo exportado desde analysis/analyze.py (DecisionTreeRegressor, max_depth=5)
if (!globalThis.AG_DATA) {
  const err = new Error('Faltan los datos del modelo (window.AG_DATA): ejecuta «uv run analysis/analyze.py».');
  err.agKind = 'data'; // boot.js muestra el aviso adecuado
  throw err;
}
export const DATA = globalThis.AG_DATA;
const NODES = DATA.model.nodes;
const FEAT = DATA.model.features; // ["hour","TEMP","Iws"]

/** Recorre el árbol exactamente igual que scikit-learn (x <= umbral → izquierda). */
export function predictPath(hour, temp, iws) {
  const x = [hour, temp, iws];
  const path = [0];
  let i = 0;
  while (NODES[i].f !== -1) {
    i = x[NODES[i].f] <= NODES[i].t ? NODES[i].l : NODES[i].r;
    path.push(i);
  }
  return { value: NODES[i].v, leaf: i, path, n: NODES[i].n };
}
export const predict = (h, t, w) => predictPath(h, t, w).value;

export const LEAVES = NODES.map((n, i) => (n.f === -1 ? i : -1)).filter((i) => i >= 0);
export const MAE = DATA.model.metrics.mae;

/** Regla legible de la hoja actual (condiciones combinadas por variable). */
export function ruleFor(path) {
  const lim = { hour: [-Infinity, Infinity], TEMP: [-Infinity, Infinity], Iws: [-Infinity, Infinity] };
  for (let k = 0; k < path.length - 1; k++) {
    const n = NODES[path[k]];
    const name = FEAT[n.f];
    if (path[k + 1] === n.l) lim[name][1] = Math.min(lim[name][1], n.t);
    else lim[name][0] = Math.max(lim[name][0], n.t);
  }
  const fmt = { hour: (v) => `${v}h`, TEMP: (v) => `${v} °C`, Iws: (v) => `${v}` };
  const label = { hour: 'Hora', TEMP: 'Temp.', Iws: 'Viento acum.' };
  const parts = [];
  for (const k of FEAT) {
    const [lo, hi] = lim[k];
    if (lo === -Infinity && hi === Infinity) continue;
    const r = (v) => fmt[k](Math.round(v * 10) / 10);
    if (lo === -Infinity) parts.push(`${label[k]} ≤ ${r(hi)}`);
    else if (hi === Infinity) parts.push(`${label[k]} > ${r(lo)}`);
    else parts.push(`${r(lo)} < ${label[k]} ≤ ${r(hi)}`);
  }
  return parts;
}

/** Escala de referencia (cortes de la EPA para PM2.5, solo orientativa). */
export const BANDS = [
  { max: 12, name: 'Aire limpio', color: '#3ecf8e' },
  { max: 35.4, name: 'Moderado', color: '#c7d93b' },
  { max: 55.4, name: 'Elevado', color: '#f5b83d' },
  { max: 150.4, name: 'Alto', color: '#f07a3a' },
  { max: 250.4, name: 'Muy alto', color: '#d8434e' },
  { max: Infinity, name: 'Extremo', color: '#8e3b9e' },
];
export const bandOf = (p) => BANDS.find((b) => p <= b.max);

/** 0 = cielo limpio, 1 = la peor niebla que puede dar el modelo. */
export function smogLevel(p) {
  const t = Math.min(1, Math.max(0, (p - 15) / 170));
  return Math.pow(t, 0.9);
}

// --- curvas de dependencia: el modelo evaluado variando una sola variable
export const IWS_MIN = 0.45, IWS_MAX = 400;
export const iwsFromSlider = (s) => IWS_MIN * Math.pow(IWS_MAX / IWS_MIN, s);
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
