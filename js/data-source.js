// Fuente de datos del modelo. Es el único sitio que sabe de dónde salen los datos; el resto de la
// web solo ve el objeto ya validado (model.js → DATA).
//   1. window.AG_DATA, si data/model.js (script clásico) ya lo cargó: lo normal y lo más rápido.
//   2. Si no, pide el JSON (config.DATA_URL) con fetch: sirve si model.js falló o para servir los
//      datos desde una API propia en el futuro (misma forma que model.json; la CSP solo permite 'self').
const dataError = (msg) => Object.assign(new Error(msg), { agKind: 'data' }); // boot.js muestra el aviso

/**
 * @param {{ url: string, fetchFn?: typeof fetch, global?: object }} opts
 * @returns {Promise<{ data: object, from: string }>}
 */
export async function loadData({ url, fetchFn = globalThis.fetch, global = globalThis }) {
  if (global.AG_DATA) return { data: global.AG_DATA, from: 'script' };
  if (!fetchFn) throw dataError('Faltan los datos del modelo y no se pueden pedir.');
  let res;
  try {
    res = await fetchFn(url, { cache: 'no-cache', credentials: 'same-origin' });
  } catch (err) {
    throw dataError(`No se pudieron cargar los datos del modelo (${url}): ${err?.message || err}`);
  }
  if (!res.ok) throw dataError(`No se pudieron cargar los datos del modelo (${url}): HTTP ${res.status}. Ejecuta «uv run analysis/analyze.py».`);
  try {
    return { data: await res.json(), from: url };
  } catch {
    throw dataError(`Los datos del modelo (${url}) no son JSON válido.`);
  }
}
