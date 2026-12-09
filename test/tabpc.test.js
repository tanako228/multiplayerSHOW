// Планшет выбирает компьютер в сети (07.12.2026): компьютер-«дверь» (tabsrv.js) пересылает /tab/pc/<id>/… другому
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');

const fresh = (m) => { const f = path.join(__dirname, '..', m); delete require.cache[require.resolve(f)]; return require(f); };
const req = (port, p, opt = {}) => new Promise((ok, no) => {
  const r = http.request({ host: '127.0.0.1', port, path: p, method: opt.method || 'GET', headers: opt.headers || {} }, (res) => {
    let b = ''; res.setEncoding('utf8'); res.on('data', (c) => { b += c; }); res.on('end', () => ok({ code: res.statusCode, body: b, h: res.headers }));
  });
  r.on('error', no);
  r.end(opt.body || undefined);
});

test('дверь: список компьютеров, пересылка файлов, PUT, WebSocket; чужая страница и сам себе — нет', async () => {
  // Компьютер Y: отвечает, что увидел (Host, Origin, путь), и WebSocket /wp — эхо
  const seen = [];
  const y = http.createServer((q, r) => {
    let b = '';
    q.on('data', (c) => { b += c; });
    q.on('end', () => { seen.push({ url: q.url, host: q.headers.host, origin: q.headers.origin || '', method: q.method, body: b }); r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify({ url: q.url })); });
  });
  const wss = new WebSocketServer({ noServer: true });
  y.on('upgrade', (q, s, h) => {
    seen.push({ url: q.url, host: q.headers.host, origin: q.headers.origin || '', ws: true });
    wss.handleUpgrade(q, s, h, (ws) => ws.on('message', (m) => ws.send('эхо:' + m)));
  });
  await new Promise((r) => y.listen(0, '127.0.0.1', r));
  const yAddr = '127.0.0.1:' + y.address().port;

  // Дверь X
  const tab = fresh('tabsrv.js');
  tab.setup({ ver: '1', name: () => 'Дверь', on: () => true, selfId: () => 'aaaa1111',
    pcSelf: () => ({ id: 'aaaa1111', name: 'Дверь', on: true, busy: false }),
    pcs: async () => [{ id: 'bbbb2222', name: 'Зал', addr: yAddr, busy: true }],
    pcAddr: async (id) => (id === 'bbbb2222' ? yAddr : '') });
  const x = http.createServer((q, r) => { if (!tab.route(q, r, new URL(q.url, 'http://x'))) { r.writeHead(404); r.end(); } });
  x.on('upgrade', (q, s, h) => { if (!tab.upgrade(q, s, h)) s.destroy(); });
  await new Promise((r) => x.listen(0, '127.0.0.1', r));
  const xp = x.address().port;
  const xHost = '127.0.0.1:' + xp;
  try {
    const l = await req(xp, '/tab/pcs');
    assert.deepStrictEqual(JSON.parse(l.body), { self: { id: 'aaaa1111', name: 'Дверь', on: true, busy: false }, list: [{ id: 'bbbb2222', name: 'Зал', busy: true }] });

    const g = await req(xp, '/tab/pc/bbbb2222/tab/ping?a=1');
    assert.strictEqual(g.code, 200);
    assert.strictEqual(seen.at(-1).url, '/tab/ping?a=1');
    assert.strictEqual(seen.at(-1).host, yAddr, 'Host — адрес того компьютера');

    await req(xp, '/tab/pc/bbbb2222/wpf/0123/abc');
    assert.strictEqual(seen.at(-1).url, '/wpf/0123/abc');

    // PUT с планшета (страница двери) — Origin подменён адресом того компьютера
    const pu = await req(xp, '/tab/pc/bbbb2222/wpu/k/t/n', { method: 'PUT', body: 'файл', headers: { origin: 'http://' + xHost } });
    assert.strictEqual(pu.code, 200);
    assert.strictEqual(seen.at(-1).origin, 'http://' + yAddr);
    assert.strictEqual(seen.at(-1).body, 'файл');

    // Чужая страница, PUT не туда, неизвестный и сам себе — нет
    const n0 = seen.length;
    assert.strictEqual((await req(xp, '/tab/pc/bbbb2222/tab/ping', { headers: { origin: 'http://evil.example' } })).code, 403);
    assert.strictEqual((await req(xp, '/tab/pc/bbbb2222/tab/ping', { method: 'PUT', headers: { origin: 'http://' + xHost } })).code, 403);
    assert.strictEqual((await req(xp, '/tab/pc/bbbb2222/api/v1/x')).code, 404, 'только планшетные пути');
    assert.strictEqual((await req(xp, '/tab/pc/cccc3333/tab/ping')).code, 502);
    assert.strictEqual((await req(xp, '/tab/pc/aaaa1111/tab/ping')).code, 404);
    assert.strictEqual(seen.length, n0, 'ничего не дошло');

    // WebSocket через дверь
    const ws = new WebSocket('ws://' + xHost + '/tab/pc/bbbb2222/wp', { origin: 'http://' + xHost });
    const msg = await new Promise((ok, no) => { ws.on('open', () => ws.send('привет')); ws.on('message', (m) => ok(String(m))); ws.on('error', no); });
    assert.strictEqual(msg, 'эхо:привет');
    assert.strictEqual(seen.at(-1).url, '/wp');
    assert.strictEqual(seen.at(-1).origin, 'http://' + yAddr);
    ws.close();
    // С чужой страницы — нет
    const bad = new WebSocket('ws://' + xHost + '/tab/pc/bbbb2222/wp', { origin: 'http://evil.example' });
    await new Promise((ok) => { bad.on('error', ok); bad.on('close', ok); });
  } finally {
    x.close(); y.close(); wss.close();
  }
});
