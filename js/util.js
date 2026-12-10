// Utilidades compartidas por todos los módulos (sin dependencias: se pueden probar con `node --test`).

export const LOCALE = 'es-ES';

/** Número con formato local y un número fijo de decimales (coma decimal en español). */
export const fmt = (v, d = 0) => v.toLocaleString(LOCALE, { maximumFractionDigits: d, minimumFractionDigits: d });

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Elemento por id (atajo). */
export const $ = (id) => document.getElementById(id);

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/**
 * Escapa texto para insertarlo en plantillas HTML (innerHTML).
 * Regla del proyecto: todo valor que no sea un literal del propio código pasa por aquí o por textContent.
 */
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

/** Marcas de un deslizador: [[posición 0–1, texto], …] → etiquetas HTML posicionadas (texto escapado). */
export const ticksHtml = (ticks) => ticks.map(([s, l]) => `<span style="left:${s * 100}%">${esc(l)}</span>`).join('');

/** Vuelve a lanzar la animación CSS de una clase (la quita, fuerza un reflujo y la pone de nuevo). */
export function replayAnim(el, cls) {
  el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
}

/** Hora con dos cifras: 7 → "07:00 h". */
export const hourLabel = (h) => `${String(h).padStart(2, '0')}:00 h`;

/** Opción de depuración: ?debug en la URL o localStorage['ag-debug'] = '1'. */
export const DEBUG = (() => {
  try {
    return new URLSearchParams(location.search).has('debug') || localStorage.getItem('ag-debug') === '1';
  } catch { return false; }
})();
