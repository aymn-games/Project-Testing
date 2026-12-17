// اختبارات بيانات الليفلات وحفظ التقدّم: node --test games/robo-cleaner/tests/
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear(),
};
const { LEVELS, nextLevel, levelLayout, buildLayout, loadLevel, saveLevel, clearLevel, LEVEL_KEY } = await import('../robo-levels.js');

test('levels order', () => {
  assert.deepEqual(LEVELS.map(l => l.id), ['supermarket', 'yard']);
  assert.equal(nextLevel('supermarket'), 'yard');
  assert.equal(nextLevel('yard'), null);
});

test('supermarket layout unchanged', () => {
  const L = levelLayout('supermarket');
  assert.deepEqual(L.bounds, { x0: -36, x1: 36, z0: -24, z1: 24 });
  assert.deepEqual(L.colliders, buildLayout().colliders);
  assert.deepEqual(L.start, { x: 20, z: 20 });
});

test('yard layout inside bounds and start is free', () => {
  const L = levelLayout('yard');
  assert.deepEqual(L.bounds, { x0: -44, x1: 44, z0: 24.4, z1: 50 });
  for (const c of L.colliders) assert.ok(c.x1 > L.bounds.x0 && c.x0 < L.bounds.x1 && c.z1 > L.bounds.z0 && c.z0 < L.bounds.z1);
  assert.ok(!L.colliders.some(c => L.start.x > c.x0 - 0.6 && L.start.x < c.x1 + 0.6 && L.start.z > c.z0 - 0.6 && L.start.z < c.z1 + 0.6));
  assert.ok(L.trees.length >= 10 && L.benches.length >= 4 && L.lamps.length >= 6);
});

test('yard layout deterministic', () => assert.deepEqual(levelLayout('yard'), levelLayout('yard')));

test('level persistence', () => {
  localStorage.clear();
  assert.equal(loadLevel(), 'supermarket');
  saveLevel('yard'); assert.equal(loadLevel(), 'yard');
  localStorage.setItem(LEVEL_KEY, '{bad'); assert.equal(loadLevel(), 'supermarket');
  localStorage.setItem(LEVEL_KEY, JSON.stringify({ level: 'moon' })); assert.equal(loadLevel(), 'supermarket');
  saveLevel('yard'); clearLevel(); assert.equal(loadLevel(), 'supermarket');
});
