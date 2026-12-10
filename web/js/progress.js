// Progreso del jugador (misiones, objetos ampliados y microclimas descubiertos), guardado solo en este
// navegador (localStorage). Nunca sale del dispositivo. Se valida al leer: ids desconocidos, hojas que
// no existen o un formato de otra versión se descartan sin romper nada. Sin DOM: se prueba con Node.
const KEY = 'ag-progress';
const VERSION = 1;
const empty = () => ({ done: [], seen: [], leaves: [] });

/** localStorage, o null si el navegador lo bloquea (modo privado estricto, cookies desactivadas…). */
export function browserStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

/**
 * @param {Storage|null} storage
 * @param {{ missions: string[], seen: string[], leaves: number[] }} valid  valores admitidos
 */
export function loadProgress(storage, valid) {
  try {
    const p = JSON.parse(storage?.getItem(KEY) ?? 'null');
    if (!p || p.v !== VERSION) return empty();
    const keep = (list, ok) => (Array.isArray(list) ? [...new Set(list)].filter((x) => ok.includes(x)) : []);
    return { done: keep(p.done, valid.missions), seen: keep(p.seen, valid.seen), leaves: keep(p.leaves, valid.leaves) };
  } catch {
    return empty();
  }
}

/** Guarda (sin fallar si no hay espacio o el almacenamiento está bloqueado). */
export function saveProgress(storage, { done, seen, leaves }) {
  try {
    storage?.setItem(KEY, JSON.stringify({ v: VERSION, done: [...done], seen: [...seen], leaves: [...leaves].sort((a, b) => a - b) }));
  } catch { /* sin almacenamiento: el progreso dura lo que la pestaña */ }
}

export function clearProgress(storage) {
  try { storage?.removeItem(KEY); } catch { /* nada que borrar */ }
}
