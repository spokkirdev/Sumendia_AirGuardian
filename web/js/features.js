// Registro de variables de entrada: lo que la interfaz necesita saber de cada una (columna del modelo,
// rango, escala del deslizador, marcas, franja habitual e icono). La tarjeta de ajuste, el HUD, la
// simulación de crisis y la predicción se construyen a partir de aquí, así que añadir o cambiar una
// variable se hace en este archivo (más sus textos en i18n y, si tiene objeto 3D, en lab.js).
import { DATA, predictVector, iwsFromSlider, sliderFromIws } from './model.js';
import { IWS_RANGE } from './config.js';

const R = DATA.ranges;
const lin = (lo, hi) => ({ toS: (v) => (v - lo) / (hi - lo), fromS: (s) => lo + s * (hi - lo) });

const temp = lin(R.TEMP.min, R.TEMP.max);

/** Variables por clave de estado (S.hour, S.temp, S.iws). */
export const FEATURES = {
  hour: {
    key: 'hour', col: 'hour', icon: 'ico-clock',
    min: 0, max: 23, normalize: (v) => Math.round(v),
    toS: (v) => v / 23, fromS: (s) => Math.round(s * 23), step: 1 / 23,
    ticks: [0, 6, 12, 18, 23].map((h) => [h / 23, `${h} h`]),
    zone: null, range: null,
    wheel: (v, d) => (v + d + 24) % 24, // la rueda da la vuelta al reloj
  },
  temp: {
    key: 'temp', col: 'TEMP', icon: 'ico-temp',
    min: R.TEMP.min, max: R.TEMP.max, normalize: (v) => v,
    toS: temp.toS, fromS: (s) => Math.round(temp.fromS(s) * 2) / 2, step: 0.5 / (R.TEMP.max - R.TEMP.min),
    ticks: [-15, 0, 15, 30, 40].map((v) => [temp.toS(v), `${v}°`]),
    zone: [R.TEMP.p5, R.TEMP.p95], range: R.TEMP,
    wheel: (v, d) => v + d, // 1 °C por paso
  },
  iws: {
    key: 'iws', col: 'Iws', icon: 'ico-wind',
    min: IWS_RANGE.min, max: IWS_RANGE.max, normalize: (v) => v,
    toS: sliderFromIws, fromS: iwsFromSlider, step: 0.004,
    ticks: [1, 5, 20, 100, 400].map((v) => [sliderFromIws(v), String(v)]),
    zone: [R.Iws.p5, R.Iws.p95], range: R.Iws,
    wheel: (v, d) => iwsFromSlider(Math.min(1, Math.max(0, sliderFromIws(v) + d * 0.03))),
  },
};

/** Claves en el orden del modelo (DATA.model.features). */
export const KEYS = DATA.model.features.map((col) => {
  const f = Object.values(FEATURES).find((x) => x.col === col);
  if (!f) throw Object.assign(new Error(`Variable del modelo sin registrar en features.js: ${col}`), { agKind: 'data' });
  return f.key;
});

/** Importancia de la variable en el árbol (0–1). */
export const importance = (key) => DATA.model.importances[FEATURES[key].col];

/** Limita y normaliza un valor al rango de la interfaz. */
export const clampFeature = (key, v) => {
  const f = FEATURES[key];
  return f.normalize(Math.min(f.max, Math.max(f.min, v)));
};

/** ¿Está fuera de lo habitual (percentiles 1–99)? */
export const outOfRange = (key, v) => {
  const r = FEATURES[key].range;
  return !!r && (v < r.p1 || v > r.p99);
};

/** Estimación para un estado { hour, temp, iws } (el orden lo pone el modelo, no el código). */
export const predictState = (s) => predictVector(KEYS.map((k) => s[k]));
