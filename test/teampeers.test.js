'use strict';
// teampeers.js: пересылка запросов телефона к выбранному компьютеру сети (/pc/<sid>/…) и доверие к x-mps-ip
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const net = require('net');
const peers = require('../teampeers');

const listen = (srv) => new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv.address().port)));
const get = (port, path, headers) => new Promise((ok, no) => {
  http.get({ host: '127.0.0.1', port, path, headers }, (r) => { let s = ''; r.on('data', (d) => { s += d; }); r.on('end', () => ok({ code: r.statusCode, body: s })); }).on('error', no);
});

test('пересылка: путь, ключ и адрес телефона доходят; чужого компьютера нет — 502 pc', async () => {
  // «Другой компьютер»: отвечает тем, что получил; адрес телефона берёт только от известного компьютера сети
  const far = http.createServer((req, res) => {
    peers.trust(req);
    res.end(JSON.stringify({ url: req.url, auth: req.headers.authorization || '', host: req.headers.host, ip: req.mpsIp || '' }));
  });
  far.on('upgrade', (req, sock) => { sock.end(`HTTP/1.1 101 Switching Protocols\r\nx-origin: ${req.headers.origin}\r\nx-path: ${req.url}\r\n\r\nhi`); });
  const farPort = await listen(far);
  peers._peers.set('aaaaaaaaaaaa', { sid: 'aaaaaaaaaaaa', name: 'Сцена', ip: '127.0.0.1', port: farPort, at: Date.now() });
  // «Дверь»
  const door = http.createServer((req, res) => {
    const m = /^\/pc\/([0-9a-f]{12})(\/.*)$/.exec(req.url);
    peers.proxy(req, res, m[1], m[2]);
  });
  door.on('upgrade', (req, sock, head) => peers.upgrade(req, sock, head, 'aaaaaaaaaaaa', '/ws'));
  const doorPort = await listen(door);
  try {
    const r = await get(doorPort, '/pc/aaaaaaaaaaaa/api/v1/me?x=1', { Authorization: 'Bearer k123', 'x-mps-ip': '6.6.6.6' });
    assert.strictEqual(r.code, 200);
    const j = JSON.parse(r.body);
    assert.strictEqual(j.url, '/api/v1/me?x=1');
    assert.strictEqual(j.auth, 'Bearer k123');
    assert.strictEqual(j.host, '127.0.0.1:' + farPort);
    assert.strictEqual(j.ip, '127.0.0.1'); // подделанный x-mps-ip телефона заменён настоящим адресом

    const g = await get(doorPort, '/pc/bbbbbbbbbbbb/api/v1/me');
    assert.strictEqual(g.code, 502);
    assert.strictEqual(JSON.parse(g.body).error, 'pc');

    // WebSocket: тот же upgrade, Origin — адрес того компьютера
    const out = await new Promise((ok, no) => {
      const c = net.connect(doorPort, '127.0.0.1', () => c.write('GET /pc/aaaaaaaaaaaa/ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nOrigin: http://x\r\n\r\n'));
      let s = '';
      c.on('data', (d) => { s += d; });
      c.on('close', () => ok(s));
      c.on('error', no);
    });
    assert.match(out, /^HTTP\/1\.1 101/);
    assert.match(out, new RegExp('x-origin: http://127\\.0\\.0\\.1:' + farPort));
    assert.match(out, /x-path: \/ws/);
  } finally {
    peers._peers.clear();
    door.close();
    far.close();
    peers.shutdown();
  }
});

test('доверие: x-mps-ip — только от компьютера из списка', () => {
  peers._peers.set('cccccccccccc', { sid: 'cccccccccccc', name: 'A', ip: '192.168.1.5', port: 8090, at: Date.now() });
  const mk = (from, fw) => ({ socket: { remoteAddress: from }, headers: { 'x-mps-ip': fw } });
  const a = mk('::ffff:192.168.1.5', '192.168.1.77');
  peers.trust(a);
  assert.strictEqual(a.mpsIp, '192.168.1.77');
  const b = mk('192.168.1.9', '192.168.1.77');
  peers.trust(b);
  assert.strictEqual(b.mpsIp, undefined);
  const c = mk('192.168.1.5', 'не адрес');
  peers.trust(c);
  assert.strictEqual(c.mpsIp, undefined);
  peers._peers.clear();
});
