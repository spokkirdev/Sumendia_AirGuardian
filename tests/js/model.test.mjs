// Pruebas unitarias de web/js/model.js (inferencia del árbol, bandas, escalas): node --test tests/js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.AG_DATA = JSON.parse(readFileSync(new URL('../../web/data/model.json', import.meta.url), 'utf8'));
const m = await import('../../web/js/model.js');
const NODES = AG_DATA.model.nodes;

test('predictVector termina en una hoja y el camino es continuo', () => {
  for (const [h, t, w] of [[0, -10, 0.5], [15, 14, 5.4], [22, -4, 0.9], [12, 35, 300]]) {
    const r = m.predictVector([h, t, w]);
    assert.equal(NODES[r.leaf].f, -1);
    assert.equal(r.path[0], 0);
    assert.equal(r.path.at(-1), r.leaf);
    for (let k = 0; k < r.path.length - 1; k++) {
      const n = NODES[r.path[k]];
      assert.ok(r.path[k + 1] === n.l || r.path[k + 1] === n.r, 'cada paso baja a un hijo');
    }
    assert.equal(r.value, NODES[r.leaf].v);
  }
});

test('el umbral va a la izquierda (x <= t), igual que scikit-learn', () => {
  const root = NODES[0];
  const x = [12, 10, 10];
  x[root.f] = root.t;
  const r = m.predictVector(x);
  assert.equal(r.path[1], root.l);
});

test('LEAVES contiene todas las hojas', () => {
  assert.equal(m.LEAVES.length, AG_DATA.model.n_leaves);
});

test('bandOf cubre todo el rango y respeta los cortes', () => {
  assert.equal(m.bandOf(0).name, m.BANDS[0].name);
  assert.equal(m.bandOf(12).name, m.BANDS[0].name);
  assert.equal(m.bandOf(12.01).name, m.BANDS[1].name);
  assert.equal(m.bandOf(5000).name, m.BANDS.at(-1).name);
});

test('smogLevel está acotado entre 0 y 1 y no decrece', () => {
  assert.equal(m.smogLevel(0), 0);
  assert.equal(m.smogLevel(10000), 1);
  let prev = -1;
  for (let p = 0; p <= 300; p += 5) {
    const s = m.smogLevel(p);
    assert.ok(s >= prev && s >= 0 && s <= 1);
    prev = s;
  }
});

test('la escala logarítmica de Iws es invertible', () => {
  for (const s of [0, 0.1, 0.5, 0.9, 1]) assert.ok(Math.abs(m.sliderFromIws(m.iwsFromSlider(s)) - s) < 1e-12);
  assert.ok(Math.abs(m.iwsFromSlider(0) - m.IWS_MIN) < 1e-12);
  assert.ok(Math.abs(m.iwsFromSlider(1) - m.IWS_MAX) < 1e-9);
});

test('ruleFor describe la hoja con condiciones coherentes', () => {
  const r = m.predictVector([22, -4, 0.9]);
  const rules = m.ruleFor(r.path);
  assert.ok(rules.length >= 1 && rules.length <= 3);
  assert.ok(rules.some((t) => t.includes('Viento')));
});

test('curvas: 24 horas y valores del árbol', () => {
  const c = m.curveHour(14, 5.4);
  assert.equal(c.length, 24);
  assert.ok(c.every((v) => m.LEAVES.some((i) => NODES[i].v === v)));
});

test('leafError: error de la hoja o, con pocos datos de prueba, el global', () => {
  const LE = AG_DATA.model.leaf_error;
  for (const leaf of m.LEAVES) {
    const e = m.leafError(leaf), raw = LE[leaf];
    if (raw.n >= 30 && raw.mae !== null) assert.deepEqual(e, { mae: raw.mae, n: raw.n, local: true });
    else assert.deepEqual(e, { mae: m.MAE, n: raw.n, local: false });
  }
});
