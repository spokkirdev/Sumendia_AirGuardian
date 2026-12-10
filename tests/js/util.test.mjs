// Pruebas unitarias de web/js/util.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmt, esc, clamp, hourLabel, ticksHtml, DEBUG } from '../../web/js/util.js';

test('esc neutraliza HTML', () => {
  assert.equal(esc('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(esc("O'Brien & co"), 'O&#39;Brien &amp; co');
  assert.equal(esc(42), '42');
});

test('fmt usa coma decimal y punto de millares (es-ES)', () => {
  assert.equal(fmt(64.2234, 1), '64,2');
  assert.equal(fmt(41757), '41.757');
  assert.equal(fmt(3), '3');
});

test('clamp', () => {
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-5, 0, 1), 0);
  assert.equal(clamp(0.5, 0, 1), 0.5);
});

test('hourLabel', () => {
  assert.equal(hourLabel(7), '07:00 h');
  assert.equal(hourLabel(23), '23:00 h');
});

test('ticksHtml posiciona las marcas y escapa el texto', () => {
  assert.equal(ticksHtml([[0, '0 h'], [0.5, '<b>']]), '<span style="left:0%">0 h</span><span style="left:50%">&lt;b&gt;</span>');
  assert.equal(ticksHtml([]), '');
});

test('DEBUG es falso fuera del navegador', () => {
  assert.equal(DEBUG, false);
});
