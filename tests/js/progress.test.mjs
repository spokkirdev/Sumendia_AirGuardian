// Pruebas del progreso guardado (web/js/progress.js) con un almacenamiento falso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProgress, saveProgress, clearProgress } from '../../web/js/progress.js';

const fake = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const valid = { missions: ['touch', 'blue'], seen: ['board', 'tree'], leaves: [5, 9, 12] };

test('guardar y leer', () => {
  const s = fake();
  saveProgress(s, { done: new Set(['blue']), seen: new Set(['tree']), leaves: new Set([12, 5]) });
  assert.deepEqual(loadProgress(s, valid), { done: ['blue'], seen: ['tree'], leaves: [5, 12] });
});

test('descarta lo desconocido, duplicados y otras versiones', () => {
  const s = fake({ 'ag-progress': JSON.stringify({ v: 1, done: ['blue', 'blue', 'hack'], seen: 'x', leaves: [9, 999, '5'] }) });
  assert.deepEqual(loadProgress(s, valid), { done: ['blue'], seen: [], leaves: [9] });
  const old = fake({ 'ag-progress': JSON.stringify({ v: 0, done: ['blue'] }) });
  assert.deepEqual(loadProgress(old, valid), { done: [], seen: [], leaves: [] });
});

test('datos corruptos o sin almacenamiento: progreso vacío y sin errores', () => {
  assert.deepEqual(loadProgress(fake({ 'ag-progress': '{no es json' }), valid).done, []);
  assert.deepEqual(loadProgress(null, valid).leaves, []);
  const full = { setItem() { throw new Error('QuotaExceededError'); }, getItem: () => null };
  assert.doesNotThrow(() => saveProgress(full, { done: [], seen: [], leaves: [] }));
  assert.doesNotThrow(() => saveProgress(null, { done: [], seen: [], leaves: [] }));
});

test('borrar', () => {
  const s = fake();
  saveProgress(s, { done: ['touch'], seen: [], leaves: [] });
  clearProgress(s);
  assert.equal(s.m.size, 0);
});
