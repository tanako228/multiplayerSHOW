// Приложение для планшета: раздача окна программы (tabsrv.js) и вход в ядро удалённого управления кадрами JSON (workplace.js)
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const path = require('path');
const crypto = require('crypto');

const fresh = (m) => { const f = path.join(__dirname, '..', m); delete require.cache[require.resolve(f)]; return require(f); };
const get = (port, p, headers) => new Promise((ok, no) => {
  http.get({ host: '127.0.0.1', port, path: p, headers }, (r) => { let b = ''; r.setEncoding('utf8'); r.on('data', (c) => { b += c; }); r.on('end', () => ok({ code: r.statusCode, body: b, h: r.headers })); }).on('error', no);
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms = 3000) { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timeout'); await wait(10); } }

test('tabsrv: окно программы со своим мостом, чужие файлы и адреса — нет', async () => {
  const tab = fresh('tabsrv.js');
  tab.setup({ ver: '1', name: () => 'ПК', on: () => true });
  const srv = http.createServer((q, r) => { if (!tab.route(q, r, new URL(q.url, 'http://x'))) { r.writeHead(404); r.end(); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    const ui = await get(port, '/tab/ui/index.html');
    assert.strictEqual(ui.code, 200);
    assert.ok(ui.body.indexOf('src="../shim.js') >= 0 && ui.body.indexOf('../shim.js') < ui.body.indexOf('src="i18n.js"'), 'мост — первым скриптом, путь от окна (через дверь — тот же компьютер)');
    assert.ok(ui.body.includes('__preload.js'));
    assert.ok(!/img-src[^;]*file:/.test(ui.body), 'CSP окна — без file:');
    const pre = await get(port, '/tab/ui/__preload.js');
    assert.ok(pre.body.startsWith('(function (require) {') && pre.body.includes("exposeInMainWorld('api'"));
    assert.strictEqual((await get(port, '/tab/ui/renderer.js')).code, 200);
    assert.strictEqual((await get(port, '/tab/ui/brand/icon-256.png')).code, 200);
    assert.strictEqual((await get(port, '/tab/')).code, 200);
    assert.strictEqual((await get(port, '/tab/manifest.webmanifest')).code, 200);
    for (const bad of ['/tab/ui/node_modules/ws/package.json','/tab/ui/output.html', '/tab/ui/../package.json', '/tab/ui/%2e%2e/package.json', '/tab/ui/test/tabsrv.test.js', '/tab/ui/app/app.js', '/tab/../main.js']) {
      assert.strictEqual((await get(port, bad)).code, 404, bad);
    }
    const ping = JSON.parse((await get(port, '/tab/ping')).body);
    assert.strictEqual(ping.name, 'ПК');
    // Подменённый DNS (чужое имя в Host) — нельзя
    assert.strictEqual((await get(port, '/tab/ui/index.html', { host: 'evil.example' })).code, 403);
    // Origin: только этот же адрес
    const req = (h) => ({ headers: h });
    assert.strictEqual(tab.originOk(req({ host: '127.0.0.1:8090', origin: 'http://127.0.0.1:8090' })), true);
    assert.strictEqual(tab.originOk(req({ host: '127.0.0.1:8090', origin: 'http://evil.example' })), false);
    assert.strictEqual(tab.originOk(req({ host: 'evil.example', origin: 'http://evil.example' })), false);
    assert.strictEqual(tab.originOk(req({ host: '127.0.0.1:8090' })), false);
  } finally { srv.close(); }
});

test('планшет: вход кадрами JSON, вызовы с байтами и датами, события, ping, загрузка файла', async () => {
  const wp = fresh('workplace.js');
  const tab = fresh('tabsrv.js');
  tab.setup({});
  const h = new Map();
  const ipc = { handle(ch, fn) { h.set(ch, fn); }, removeHandler(ch) { h.delete(ch); }, on() { return this; } };
  wp.hook(ipc);
  ipc.handle('lib:load', () => ({ bin: Buffer.from([1, 2, 3]), at: new Date(5), src: 'file:///C:/a%20b.jpg' }));
  ipc.handle('echo', (_e, ...a) => a);
  const upDir = require('fs').mkdtempSync(path.join(require('os').tmpdir(), 'tabup-'));
  const log = { peer: [] };
  const srv = http.createServer((q, r) => { if (!wp.serveFile(q, r, new URL(q.url, 'http://x'))) { r.writeHead(404); r.end(); } });
  srv.on('upgrade', (req, sock, head) => { if (!wp.upgrade(req, sock, head)) sock.destroy(); });
  wp.setup({ name: () => 'A', port: () => srv.address().port, ips: () => ['127.0.0.1'], flush: async () => ({}), peer: (on) => log.peer.push(on), lsRead: () => ({ 'cp.settings': '{}' }), event: () => ({ sender: null }), upDir: () => upDir, originOk: (q) => tab.originOk(q) });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const WebSocket = require('ws');
  try {
    wp.hostSet(true);
    const code = wp.state().host.code;
    // Страница с чужого адреса — нельзя; со своего — можно
    const bad = new WebSocket('ws://127.0.0.1:' + port + '/wp', { origin: 'http://evil.example' });
    const badErr = await new Promise((r) => { bad.on('error', () => r('err')); bad.on('open', () => r('open')); });
    assert.strictEqual(badErr, 'err');
    const ws = new WebSocket('ws://127.0.0.1:' + port + '/wp', { origin: 'http://127.0.0.1:' + port });
    const got = [];
    ws.on('message', (d, bin) => { assert.strictEqual(bin, false, 'планшету — только текст'); got.push(JSON.parse(String(d))); });
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ t: 'hello', v: 1, fmt: 'json', name: 'iPad', code }));
    await until(() => got.some((m) => m.t === 'welcome'));
    const w = got.find((m) => m.t === 'welcome');
    assert.ok(/^[0-9a-f]{64}$/.test(w.key) && /^[0-9a-f]{32}$/.test(w.fkey));
    assert.strictEqual(wp.state().host.peer.kind, 'tablet');
    assert.deepStrictEqual(w.ls, { 'cp.settings': '{}' });
    ws.send(JSON.stringify({ t: 'call', i: 1, ch: 'lib:load', a: [] }));
    await until(() => got.some((m) => m.t === 'res' && m.i === 1));
    const r1 = got.find((m) => m.t === 'res' && m.i === 1);
    assert.deepStrictEqual(r1.v.bin, { $b: Buffer.from([1, 2, 3]).toString('base64') });
    assert.deepStrictEqual(r1.v.at, { $d: 5 });
    // Байты и даты с планшета приходят обработчику как Buffer и Date
    ws.send(JSON.stringify({ t: 'call', i: 2, ch: 'echo', a: [{ $b: 'AAE=' }, { $d: 7 }, 'x'] }));
    await until(() => got.some((m) => m.t === 'res' && m.i === 2));
    assert.deepStrictEqual(got.find((m) => m.i === 2).v, [{ $b: 'AAE=' }, { $d: 7 }, 'x']);
    // События окна оператора — планшету
    wp.hostEvent('output:state', { a: 1 });
    await until(() => got.some((m) => m.t === 'ev' && m.ch === 'output:state'));
    ws.send(JSON.stringify({ t: 'ping' }));
    await until(() => got.some((m) => m.t === 'pong'));
    // Загрузка файла с планшета: Origin этого же адреса, ответ — путь на A
    const body = crypto.randomBytes(1000);
    const name = Buffer.from('фото.jpg').toString('base64url');
    const put = await new Promise((ok, no) => {
      const q = http.request({ host: '127.0.0.1', port, method: 'PUT', path: '/wpu/' + w.fkey + '/0123456789/' + name, headers: { origin: 'http://127.0.0.1:' + port, 'content-length': body.length } }, (r) => { r.resume(); r.on('end', () => ok(r)); });
      q.on('error', no);
      q.end(body);
    });
    assert.strictEqual(put.statusCode, 200);
    const where = decodeURIComponent(put.headers['x-path']);
    assert.strictEqual(where, path.join(upDir, '0123456789', 'фото.jpg'));
    assert.ok(require('fs').readFileSync(where).equals(body));
    ws.send(JSON.stringify({ t: 'bye' }));
    await until(() => !wp.state().host.peer);
    ws.close();
  } finally { wp.shutdown(); srv.close(); }
});

test('кадры JSON: байты и даты туда и обратно', () => {
  const wp = fresh('workplace.js');
  const m = { a: Buffer.from([9, 8]), u: new Uint8Array([1, 2]), d: new Date(42), s: 'x', n: [1, { b: Buffer.from('hi') }] };
  const back = wp._t.jdec(wp._t.jenc(m));
  assert.ok(Buffer.isBuffer(back.a) && back.a.equals(Buffer.from([9, 8])));
  assert.ok(back.u.equals(Buffer.from([1, 2])));
  assert.ok(back.d instanceof Date && back.d.getTime() === 42);
  assert.strictEqual(back.n[1].b.toString(), 'hi');
  assert.deepStrictEqual(wp._t.jdec('{"$b":"AA==","x":1}'), { $b: 'AA==', x: 1 }, 'похожий объект с другими полями — как есть');
});
