// Pruebas del contrato de datos (web/js/contract.js) y del registro de variables (web/js/features.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate, SCHEMA_VERSION } from '../../web/js/contract.js';

const DATA = JSON.parse(readFileSync(new URL('../../web/data/model.json', import.meta.url), 'utf8'));
const clone = () => structuredClone(DATA);

test('los datos publicados cumplen el contrato', () => {
  assert.deepEqual(validate(DATA), []);
  assert.equal(DATA.meta.schema_version, SCHEMA_VERSION);
});

test('detecta una versión de esquema distinta', () => {
  const d = clone(); d.meta.schema_version = SCHEMA_VERSION + 1;
  assert.match(validate(d).join(), /versión de esquema/);
});

test('detecta variables que la web no sabe representar', () => {
  const d = clone(); d.model.features = ['hour', 'TEMP', 'DEWP'];
  assert.match(validate(d).join(), /variables/);
});

test('detecta nodos rotos', () => {
  const d = clone(); d.model.nodes[0].l = 9999;
  assert.match(validate(d).join(), /hijos fuera de rango/);
  const e = clone(); delete e.model.nodes[3].v;
  assert.match(validate(e).join(), /sin valor/);
});

test('v2: cada hoja necesita su error de prueba', () => {
  const d = clone();
  const leaf = d.model.nodes.findIndex((n) => n.f === -1);
  delete d.model.leaf_error[leaf];
  assert.match(validate(d).join(), new RegExp(`hoja ${leaf}: sin error de prueba`));
});

test('sin datos', () => {
  assert.deepEqual(validate(null), ['no hay datos']);
});

test('features.js: orden del modelo, límites y predicción por estado', async () => {
  globalThis.AG_DATA = DATA;
  const f = await import('../../web/js/features.js');
  const m = await import('../../web/js/model.js');
  assert.deepEqual(f.KEYS, ['hour', 'temp', 'iws']);
  assert.equal(f.clampFeature('hour', 30), 23);
  assert.equal(f.clampFeature('hour', 4.6), 5);
  assert.equal(f.clampFeature('iws', 10000), f.FEATURES.iws.max);
  assert.equal(f.predictState({ hour: 22, temp: -4, iws: 0.9 }).value, m.predict(22, -4, 0.9));
  assert.equal(f.FEATURES.hour.wheel(23, 1), 0);
  for (const k of f.KEYS) {
    const F = f.FEATURES[k];
    for (const s of [0, 0.25, 0.5, 1]) assert.ok(Math.abs(F.toS(F.fromS(s)) - s) < 0.03, `${k}: escala invertible`);
  }
  assert.ok(Math.abs(Object.values(DATA.model.importances).reduce((a, b) => a + b) - 1) < 0.01);
});
