// Pruebas del estado único (web/js/store.js): límites, estimación, hojas y avisos a los suscriptores.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.AG_DATA = JSON.parse(readFileSync(new URL('../../web/data/model.json', import.meta.url), 'utf8'));
const { createStore } = await import('../../web/js/store.js');
const { predict } = await import('../../web/js/model.js');
const INITIAL = { hour: 15, temp: 14, iws: 5.4 };

test('setParams limita, estima y avisa en orden', () => {
  const store = createStore(INITIAL);
  const calls = [];
  store.subscribe((S, ev) => calls.push(['a', S.pm, ev.source]));
  store.subscribe(() => calls.push(['b']));
  store.setParams({ hour: 40, temp: -100 }, 'panel');
  assert.equal(store.S.hour, 23);
  assert.equal(store.S.temp, AG_DATA.ranges.TEMP.min);
  assert.equal(store.S.pm, predict(23, store.S.temp, 5.4));
  assert.deepEqual(calls.map((c) => c[0]), ['a', 'b']);
  assert.equal(calls[0][2], 'panel');
});

test('hojas descubiertas y aviso de hoja nueva', () => {
  const store = createStore(INITIAL);
  const news = [];
  store.subscribe((_S, ev) => news.push(ev.newLeaf));
  store.setParams({}, 'init');
  store.setParams({}, 'panel'); // misma hoja
  store.setParams({ iws: 300 }, 'panel'); // otra hoja
  assert.deepEqual(news, [true, false, true]);
  assert.equal(store.discovered.size, 2);
});

test('progreso guardado: hojas ya descubiertas', () => {
  const store = createStore(INITIAL, { discovered: [3, 9] });
  assert.ok(store.discovered.has(9));
});

test('referencia de la misión del viento: solo cambia con hora o temperatura', () => {
  const store = createStore(INITIAL);
  const evs = [];
  store.subscribe((_S, ev) => evs.push(ev));
  store.setParams({}, 'init');
  const ref = evs[0].refPm;
  store.setParams({ iws: 200 }, 'panel');
  assert.equal(evs[1].refPm, ref);
  assert.equal(evs[1].onlyWind, true);
  store.setParams({ hour: 3 }, 'panel');
  assert.equal(evs[2].refPm, store.S.pm);
  assert.equal(evs[2].onlyWind, false);
});
