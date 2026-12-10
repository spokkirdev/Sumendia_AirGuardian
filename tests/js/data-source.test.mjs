// Pruebas de la fuente de datos (web/js/data-source.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../web/js/data-source.js';

const ok = (body) => async () => ({ ok: true, status: 200, json: async () => body });

test('usa window.AG_DATA si existe', async () => {
  const r = await loadData({ url: 'x.json', global: { AG_DATA: { a: 1 } }, fetchFn: () => assert.fail('no debe pedir') });
  assert.deepEqual(r, { data: { a: 1 }, from: 'script' });
});

test('si falta, pide el JSON', async () => {
  const r = await loadData({ url: 'data/model.json', global: {}, fetchFn: ok({ b: 2 }) });
  assert.deepEqual(r, { data: { b: 2 }, from: 'data/model.json' });
});

test('errores de red, HTTP y JSON son errores de datos', async () => {
  const cases = [
    async () => { throw new Error('sin red'); },
    async () => ({ ok: false, status: 404 }),
    async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('x'); } }),
  ];
  for (const fetchFn of cases) {
    await assert.rejects(loadData({ url: 'u', global: {}, fetchFn }), (e) => e.agKind === 'data');
  }
  await assert.rejects(loadData({ url: 'u', global: {}, fetchFn: null }), (e) => e.agKind === 'data');
});
