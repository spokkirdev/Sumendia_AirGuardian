// Estado único de la simulación: parámetros, estimación y microclimas descubiertos.
// Sin DOM ni three.js (se prueba con node --test). Toda modificación pasa por setParams; la interfaz
// (HUD, tarjeta, misiones, pizarras) se suscribe y reacciona, en el orden en que se suscribió.
import { KEYS, clampFeature, predictState } from './features.js';

/**
 * @param {object} initial  valores iniciales de los parámetros ({ hour, temp, iws })
 * @param {{ discovered?: Iterable<number> }} [opts]  hojas ya descubiertas (progreso guardado)
 */
export function createStore(initial, { discovered: known = [] } = {}) {
  const S = { ...initial, pm: 0, path: [0], leaf: 0 };
  const discovered = new Set(known);
  const subs = [];
  // Referencia de la misión del viento: la estimación con la hora y la temperatura actuales.
  // Se renueva cuando cambia cualquier parámetro que no sea el viento.
  const notWind = KEYS.filter((k) => k !== 'iws');
  let refPm = null;

  /**
   * Cambia parámetros, recalcula la estimación y avisa a los suscriptores.
   * @param {object} p  parámetros a cambiar (se limitan al rango de la interfaz)
   * @param {'init'|'panel'|'preset'|'wheel'|'crisis'} source  quién hace el cambio
   */
  function setParams(p, source) {
    const prev = { ...S };
    Object.assign(S, p);
    for (const k of KEYS) S[k] = clampFeature(k, S[k]);
    const r = predictState(S);
    S.pm = r.value; S.path = r.path; S.leaf = r.leaf;
    const newLeaf = !discovered.has(r.leaf);
    discovered.add(r.leaf);
    if (source === 'init' || notWind.some((k) => prev[k] !== S[k])) refPm = S.pm;
    const ev = { prev, source, newLeaf, refPm, onlyWind: prev.iws !== S.iws && !notWind.some((k) => prev[k] !== S[k]) };
    for (const fn of subs) fn(S, ev);
  }

  return {
    S,
    discovered,
    setParams,
    /** fn(S, { prev, source, newLeaf, refPm, onlyWind }) tras cada cambio. */
    subscribe(fn) { subs.push(fn); },
  };
}
