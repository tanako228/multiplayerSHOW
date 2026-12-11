// Внешние устройства: API /ctl/… (ctlsrv.js) — ключ, доступ из сети, команды, состояние по WebSocket
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const path = require('path');
const WebSocket = require('ws');

const fresh = (m) => { const f = path.join(__dirname, '..', m); delete require.cache[require.resolve(f)]; return require(f); };
const KEY = 'k3y-for-tests-0123';
function req(port, p, opt = {}) {
  return new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method: opt.method || 'GET', headers: opt.headers || {} }, (res) => {
      let b = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { b += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} ok({ code: res.statusCode, j, h: res.headers }); });
    });
    r.on('error', no);
    if (opt.body) r.write(opt.body);
    r.end();
  });
}
async function start(over) {
  const ctl = fresh('ctlsrv.js');
  const calls = [];
  const wants = [];
  let ips = [];
  ctl.setup({
    call: async (a, x) => {
      calls.push({ a, x });
      if (a === 'boom') return { err: 'Сломалось' };
      if (a === 'nope') return { err: 'Неизвестная команда', unknown: true };
      if (a === 'state') return { state: { live: null, frozen: false } };
      return { ok: true };
    },
    want: (on) => wants.push(on), ips: () => ips, name: () => 'ПК', ...over,
  });
  const srv = http.createServer((q, r) => { if (!ctl.route(q, r, new URL(q.url, 'http://x'))) { r.writeHead(404); r.end(); } });
  srv.on('upgrade', (q, s, h) => { if (!ctl.upgrade(q, s, h)) s.destroy(); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { ctl, calls, wants, srv, port: srv.address().port, setIps: (x) => { ips = x; }, close: () => { ctl.stop(); srv.close(); } };
}

test('ctlsrv: выключено, ключ, команды, параметры', async () => {
  const t = await start();
  try {
    // Выключено — 503, чужие пути — не наши
    assert.strictEqual((await req(t.port, '/ctl/next?key=' + KEY)).code, 503);
    assert.strictEqual((await req(t.port, '/api/state')).code, 404);
    // Короткий ключ — всё равно выключено
    t.ctl.config({ on: true, key: 'short' });
    assert.strictEqual(t.ctl.on(), false);
    t.ctl.config({ on: true, key: KEY });
    assert.strictEqual(t.ctl.on(), true);
    // Без ключа и с чужим — 401, команда не дошла
    assert.strictEqual((await req(t.port, '/ctl/next')).code, 401);
    assert.strictEqual((await req(t.port, '/ctl/next?key=wrong')).code, 401);
    assert.strictEqual(t.calls.length, 0);
    // Ключ параметром, заголовком, Bearer
    let r = await req(t.port, '/ctl/next?key=' + KEY);
    assert.strictEqual(r.code, 200);
    assert.strictEqual(r.j.ok, true);
    assert.strictEqual(r.h['access-control-allow-origin'], '*');
    assert.strictEqual((await req(t.port, '/ctl/prev', { headers: { 'X-MP-Key': KEY } })).code, 200);
    assert.strictEqual((await req(t.port, '/ctl/goto?n=3', { headers: { Authorization: 'Bearer ' + KEY } })).code, 200);
    assert.deepStrictEqual(t.calls.map((c) => c.a), ['next', 'prev', 'goto']);
    assert.deepStrictEqual(t.calls[2].x, { n: '3' }, 'ключ в параметры команды не попадает');
    // POST: JSON и форма; параметры строки и тела вместе
    await req(t.port, '/ctl/msg?key=' + KEY + '&to=all', { method: 'POST', body: JSON.stringify({ text: 'Привет', key: 'x' }), headers: { 'Content-Type': 'application/json' } });
    assert.deepStrictEqual(t.calls.at(-1), { a: 'msg', x: { to: 'all', text: 'Привет' } });
    await req(t.port, '/ctl/macro', { method: 'POST', body: 'name=%D0%A1%D1%82%D0%B0%D1%80%D1%82&key=' + KEY, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    assert.deepStrictEqual(t.calls.at(-1), { a: 'macro', x: { name: 'Старт' } });
    // Ошибка окна — 400 с текстом, неизвестная — 404, плохое имя — 404 без вызова
    r = await req(t.port, '/ctl/boom?key=' + KEY);
    assert.strictEqual(r.code, 400);
    assert.strictEqual(r.j.message, 'Сломалось');
    assert.strictEqual((await req(t.port, '/ctl/nope?key=' + KEY)).code, 404);
    const n = t.calls.length;
    assert.strictEqual((await req(t.port, '/ctl/../main.js?key=' + KEY)).code, 404);
    assert.strictEqual((await req(t.port, '/ctl/A%20B?key=' + KEY)).code, 404);
    assert.strictEqual(t.calls.length, n);
    // /ctl — список команд (help)
    r = await req(t.port, '/ctl?key=' + KEY);
    assert.strictEqual(t.calls.at(-1).a, 'help');
    assert.strictEqual(r.j.api, 1);
    // Картинка зала: нет кадра — 204, есть — JPEG; ширина ограничена; без ключа — нет
    let frame = null;
    let askedW = 0;
    t.ctl.setup({ call: async () => ({ ok: true }), live: async (w) => { askedW = w; return frame; }, ips: () => [] });
    assert.strictEqual((await req(t.port, '/ctl/live.jpg?key=' + KEY)).code, 204);
    frame = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    r = await req(t.port, '/ctl/live.jpg?w=5000&key=' + KEY);
    assert.strictEqual(r.code, 200);
    assert.strictEqual(r.h['content-type'], 'image/jpeg');
    assert.strictEqual(askedW, 960);
    assert.strictEqual((await req(t.port, '/ctl/live.jpg')).code, 401);
    // Предзапрос браузера — без ключа
    assert.strictEqual((await req(t.port, '/ctl/next', { method: 'OPTIONS' })).code, 204);
    assert.ok(t.ctl.info().seen && t.ctl.info().seen.ip === '127.0.0.1');
  } finally { t.close(); }
});

test('ctlsrv: подбор ключа — 429, из сети — только с галочкой', async () => {
  const t = await start();
  try {
    t.ctl.config({ on: true, key: KEY });
    for (let i = 0; i < 20; i++) assert.strictEqual((await req(t.port, '/ctl/next?key=bad' + i)).code, 401);
    assert.strictEqual((await req(t.port, '/ctl/next?key=' + KEY)).code, 429, 'после 20 неверных и верный не пускает');
    // Адрес «из сети»: этот ПК знает только 10.0.0.5 своим, запросы идут с 127.0.0.1 — свой (loopback)
    const { isLocal } = t.ctl._t;
    t.setIps(['10.0.0.5']);
    assert.strictEqual(isLocal('127.0.0.1'), true);
    assert.strictEqual(isLocal('::1'), true);
    assert.strictEqual(isLocal('10.0.0.5'), true);
    assert.strictEqual(isLocal('10.0.0.9'), false);
  } finally { t.close(); }
});

test('ctlsrv: WebSocket — привет, состояние, команды; смена ключа отключает', async () => {
  const t = await start();
  try {
    t.ctl.config({ on: true, key: KEY });
    // Без ключа — отказ
    await assert.rejects(new Promise((ok, no) => { const w = new WebSocket(`ws://127.0.0.1:${t.port}/ctl/ws`); w.on('open', ok); w.on('error', no); w.on('unexpected-response', (_q, r) => no(new Error('HTTP ' + r.statusCode))); }), /401/);
    const ws = new WebSocket(`ws://127.0.0.1:${t.port}/ctl/ws?key=${KEY}`);
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
    await new Promise((ok, no) => { ws.on('open', ok); ws.on('error', no); });
    const until = async (f) => { const s = Date.now(); while (!f()) { if (Date.now() - s > 2000) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 10)); } };
    await until(() => msgs.some((m) => m.t === 'hello'));
    assert.strictEqual(msgs[0].name, 'ПК');
    await until(() => t.wants.at(-1) === true);
    assert.strictEqual(t.ctl.info().clients, 1);
    // Состояние — всем; то же самое второй раз не шлётся
    t.ctl.state({ live: { item: 'Песня', slide: 2 } });
    t.ctl.state({ live: { item: 'Песня', slide: 2 } });
    await until(() => msgs.some((m) => m.t === 'state'));
    await new Promise((r) => setTimeout(r, 50));
    assert.strictEqual(msgs.filter((m) => m.t === 'state').length, 1);
    // Команда с id — ответ с тем же id
    ws.send(JSON.stringify({ id: 7, a: 'freeze', x: { on: '1' } }));
    await until(() => msgs.some((m) => m.t === 'res' && m.id === 7));
    assert.deepStrictEqual(t.calls.at(-1), { a: 'freeze', x: { on: '1' } });
    ws.send(JSON.stringify({ id: 8, a: '../x' }));
    await until(() => msgs.some((m) => m.t === 'res' && m.id === 8));
    assert.ok(msgs.find((m) => m.id === 8).res.err);
    // Новый ключ — устройство отключается, окну больше не нужно считать состояние
    const closed = new Promise((r) => ws.on('close', (code) => r(code)));
    t.ctl.config({ on: true, key: KEY + 'new' });
    assert.strictEqual(await closed, 4001);
    await until(() => t.wants.at(-1) === false);
  } finally { t.close(); }
});
