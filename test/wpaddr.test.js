// Удалённое управление: у компьютера A сменился адрес (роутер выдал другой) — B находит его по id
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const path = require('path');

const FILE = require.resolve('../workplace.js');
const fresh = () => { delete require.cache[FILE]; return require(FILE); };
const DISC = 20000 + (process.pid % 20000); // не 8099: настоящие компьютеры в сети не трогаем; свой у каждого прогона: два сразу находили друг друга

function side(name, saved, extra) {
  const wp = fresh();
  const mem = { ...saved };
  wp.setup({ name: () => name, ips: () => ['127.0.0.1'], port: () => 0, saved: () => mem, save: (p) => Object.assign(mem, p), discPort: () => DISC, ...extra });
  return { wp, mem };
}

test('знакомый компьютер по устаревшему адресу: находится в сети и подключается ключом', async () => {
  const srv = http.createServer();
  await new Promise((r) => srv.listen(0, '0.0.0.0', r));
  const port = srv.address().port;
  const dead = http.createServer(); // порт, который точно закрыт
  await new Promise((r) => dead.listen(0, '127.0.0.1', r));
  const old = '127.0.0.1:' + dead.address().port;
  await new Promise((r) => dead.close(r));

  const A = side('A', { id: 'a'.repeat(16) }, { port: () => port });
  srv.on('upgrade', (q, s, h) => { if (!A.wp.upgrade(q, s, h)) s.destroy(); });
  const B = side('B', { id: 'b'.repeat(16) });
  try {
    const code = A.wp.hostSet(true).host.code;
    assert.equal((await B.wp.connect({ addr: '127.0.0.1:' + port, code })).ok, true);
    await B.wp.disconnect();
    const id = 'a'.repeat(16);
    B.mem.keys[id].addr = old;
    // Незнакомый по мёртвому адресу — ошибка, как раньше
    assert.equal((await B.wp.connect({ addr: old, code: '000000' })).ok, false);
    const r = await B.wp.connect({ addr: old, id });
    assert.equal(r.ok, true, r.error);
    assert.match(B.mem.keys[id].addr, new RegExp(':' + port + '$')); // новый адрес запомнен
  } finally {
    await B.wp.disconnect();
    A.wp.hostSet(false);
    srv.closeAllConnections();
    srv.close();
  }
});

test('список: адрес из «Найти» важнее запомненного', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'wpui.js'), 'utf8').replace(/\r\n/g, '\n');
  const body = src.match(/ {4}function peers\(\) \{\n[\s\S]*?\n {4}\}\n/)[0];
  const st = { client: { known: [{ id: 'x1', name: 'peeteli', addr: '192.168.8.80:8090' }, { id: 'x2', name: 'Дом', addr: '10.0.0.2:8090' }] }, host: {} };
  const peers = new Function('st', 'found', 'manual', 'sameAddr', body + 'return peers();');
  const out = peers(st, [{ id: 'x1', name: 'peeteli', addr: '192.168.8.90:8090', known: true }], [], (a, b) => a === b);
  assert.equal(out.length, 2);
  assert.equal(out[0].addr, '192.168.8.90:8090');
  assert.equal(out[0].known, true);
  assert.ok(!out[0].away);
  assert.equal(out[1].away, true);
});
