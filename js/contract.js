// Contrato de datos entre analysis/analyze.py y la web (web/data/model.json / model.js).
// La web comprueba al arrancar que los datos tienen la forma que espera. Si no, se muestra un aviso
// claro en vez de fallar más tarde con un error incomprensible.
//
// Versionado: SCHEMA_VERSION sube cuando cambia algo que la web lee (claves, formato de los nodos,
// variables). Python escribe la misma cifra en meta.schema_version; una prueba compara ambos lados.
// Historial: 1 = primera versión con meta · 2 = model.leaf_error (error de prueba por hoja).

export const SCHEMA_VERSION = 2;

/** Variables que la web sabe representar (columnas del CSV, en el orden del modelo). */
export const SUPPORTED_FEATURES = ['hour', 'TEMP', 'Iws'];

/** Devuelve la lista de problemas encontrados (vacía si los datos son válidos). */
export function validate(data) {
  const errs = [];
  if (!data || typeof data !== 'object') return ['no hay datos'];
  const v = data.meta?.schema_version;
  if (v !== SCHEMA_VERSION) errs.push(`versión de esquema ${v ?? 'ausente'}; esta web espera la ${SCHEMA_VERSION}`);
  for (const k of ['source', 'ranges', 'patterns', 'model']) if (!data[k]) errs.push(`falta «${k}»`);
  const m = data.model;
  if (!m) return errs;
  if (JSON.stringify(m.features) !== JSON.stringify(SUPPORTED_FEATURES)) {
    errs.push(`variables ${JSON.stringify(m.features)}; esta web representa ${JSON.stringify(SUPPORTED_FEATURES)}`);
  }
  const nodes = m.nodes;
  if (!Array.isArray(nodes) || !nodes.length) errs.push('el árbol no tiene nodos');
  else {
    const n = nodes.length;
    nodes.forEach((d, i) => {
      if (typeof d.v !== 'number') errs.push(`nodo ${i}: sin valor`);
      if (d.f === -1) return;
      if (!(d.f >= 0 && d.f < (m.features?.length ?? 0))) errs.push(`nodo ${i}: variable ${d.f} inexistente`);
      if (typeof d.t !== 'number') errs.push(`nodo ${i}: sin umbral`);
      if (!(d.l > i && d.l < n && d.r > i && d.r < n)) errs.push(`nodo ${i}: hijos fuera de rango`);
    });
    // v2: error de prueba de cada hoja (n horas de prueba; mae null si no hubo ninguna)
    nodes.forEach((d, i) => {
      if (d.f !== -1) return;
      const e = m.leaf_error?.[i];
      if (!e || !Number.isInteger(e.n) || (e.mae !== null && typeof e.mae !== 'number')) errs.push(`hoja ${i}: sin error de prueba`);
    });
  }
  for (const f of ['TEMP', 'Iws']) if (!data.ranges?.[f]) errs.push(`faltan los rangos de ${f}`);
  if (typeof m.metrics?.mae !== 'number') errs.push('falta el MAE');
  return errs.slice(0, 8);
}
