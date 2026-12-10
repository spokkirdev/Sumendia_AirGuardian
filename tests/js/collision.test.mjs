// Pruebas de la geometría del jugador (web/js/collision.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collide, aim, PLAYER_R } from '../../web/js/collision.js';

const ROOM = { x0: -9, x1: 9, z0: -6, z1: 7 };
const near = (a, b) => Math.abs(a - b) < 1e-9;

test('las paredes contienen al jugador', () => {
  const p = collide({ x: 50, z: -50 }, [], ROOM);
  assert.equal(p.x, ROOM.x1 - 0.5);
  assert.equal(p.z, ROOM.z0 + 0.7);
});

test('un círculo empuja hacia fuera', () => {
  const p = collide({ x: 0.1, z: 0 }, [{ x: 0, z: 0, r: 1 }], ROOM);
  assert.ok(near(Math.hypot(p.x, p.z), 1 + PLAYER_R));
});

test('un rectángulo empuja por el lado más cercano', () => {
  const box = { x0: -1, x1: 1, z0: -1, z1: 1 };
  const inside = collide({ x: 0.9, z: 0 }, [box], ROOM);
  assert.equal(inside.x, 1 + PLAYER_R);
  const edge = collide({ x: 1.2, z: 0 }, [box], ROOM);
  assert.ok(near(edge.x, 1 + PLAYER_R));
  const free = collide({ x: 3, z: 3 }, [box], ROOM);
  assert.deepEqual(free, { x: 3, z: 3 });
});

test('aim: orientación hacia un punto', () => {
  assert.ok(near(aim([0, 0, 0], [0, 0, -5]).yaw, 0)); // −Z = de frente
  assert.ok(near(aim([0, 0, 0], [-5, 0, 0]).yaw, Math.PI / 2)); // izquierda
  assert.ok(near(aim([0, 0, 0], [0, 5, -5]).pitch, Math.PI / 4));
});
