// Mac, «Запись экрана»: сами не просим, по кнопке — один раз; подпись привязана к сертификату
const test = require('node:test');
const assert = require('node:assert');
const { create } = require('../macscreen');

function rig(platform, st) {
  const log = [];
  const s = { v: st };
  return { log, s, a: create({ platform, status: () => s.v, list: async () => { log.push('list'); }, reset: async () => { log.push('reset'); }, open: async () => { log.push('open'); } }) };
}

test('без разрешения ничего не запрашивается, пока не нажали кнопку', async () => {
  const { a, log } = rig('darwin', 'denied');
  assert.equal(a.ok(), false);
  assert.equal(a.state(), 'need');
  assert.deepEqual(log, []);
  assert.equal(await a.ask(), 'restart');
  assert.deepEqual(log, ['reset', 'list', 'open']);
  await a.ask(); // повторно — свежее разрешение не стираем
  assert.equal(log.length, 3);
});

test('разрешение есть или не Mac — работает как раньше', async () => {
  for (const r of [rig('darwin', 'granted'), rig('win32', 'denied')]) {
    assert.equal(r.a.state(), 'ok');
    await r.a.ask();
    assert.deepEqual(r.log, []);
  }
});

test('подпись: условие — номер программы и сертификат', () => {
  const h = 'a'.repeat(40);
  const x = require('../mac/after-sign').args('/x.app', 'org.multiplayershow.app', h);
  assert.ok(x.includes(`-r=designated => identifier "org.multiplayershow.app" and certificate leaf = H"${h}"`));
});
