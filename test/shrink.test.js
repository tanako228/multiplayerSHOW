'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSync, sha1 } = require('../sync/core.js');
const { shrunk, count } = require('../sync/shrink.js');
const { memoryProvider } = require('../sync/providers/memory.js');

function pc(id, provider) {
  const docs = new Map();
  let saved = null;
  const clock = { t: 1000 };
  const source = {
    async scan() { return new Map([...docs].map(([k, b]) => [k, { h: sha1(b), t: clock.t, z: b.length }])); },
    async read(k) { return docs.get(k); },
    async apply(k, b) { if (b) docs.set(k, b); else docs.delete(k); },
    async keep() {},
  };
  const s = createSync({ provider, source, deviceId: id, now: () => ++clock.t, guard: 'lib/items/', state: { load: async () => saved && JSON.parse(saved), save: async (o) => { saved = JSON.stringify(o); } } });
  return { docs, sync: s.sync, fill(n) { for (let i = 0; i < n; i++) docs.set('lib/items/' + i, Buffer.from('песня ' + i)); docs.set('lib/themes', Buffer.from('темы')); } };
}

test('порог: пусто или меньше половины', () => {
  assert.equal(shrunk(5, 0), true);
  assert.equal(shrunk(4, 0), false);
  assert.equal(shrunk(100, 49), true);
  assert.equal(shrunk(100, 50), false);
  assert.equal(shrunk(10, 2), false);
  assert.equal(shrunk(0, 0), false);
  assert.equal(count(undefined), 0);
});

test('облако: опустевшая библиотека ничего не стирает; «Скачать» возвращает своё же', async () => {
  const p = memoryProvider();
  const A = pc('A', p);
  A.fill(30);
  await A.sync({ mode: 'send' });
  A.docs.clear();
  for (const run of [{ pushOnly: true }, {}, { mode: 'send' }]) {
    const r = await A.sync(run);
    assert.deepEqual(r.shrink, { was: 30, now: 0 });
    assert.equal(r.deleted.length, 0);
  }
  const r = await A.sync({ mode: 'get' });
  assert.equal(r.pulled.length, 31);
  assert.equal(A.docs.get('lib/items/7').toString(), 'песня 7');
  assert.equal((await A.sync({ pushOnly: true })).idle, true);
});

test('облако: пропавшее, отправленное другим компьютером, тоже возвращается', async () => {
  const p = memoryProvider();
  const A = pc('A', p), B = pc('B', p);
  A.fill(30);
  await A.sync({ mode: 'send' });
  await B.sync({ mode: 'get' });
  B.docs.clear();
  assert.ok((await B.sync()).shrink);
  assert.equal((await B.sync({ mode: 'get' })).pulled.length, 31);
});

test('облако: force — удаление подтверждено; обычное удаление проходит без вопросов', async () => {
  const p = memoryProvider();
  const A = pc('A', p);
  A.fill(30);
  await A.sync({ mode: 'send' });
  A.docs.delete('lib/items/0');
  assert.deepEqual((await A.sync()).deleted, ['lib/items/0']);
  assert.equal((await A.sync({ mode: 'get' })).pulled.length, 0); // удалённое само не возвращается
  A.docs.clear();
  assert.equal((await A.sync({ mode: 'send', force: true })).deleted.length, 30);
});
