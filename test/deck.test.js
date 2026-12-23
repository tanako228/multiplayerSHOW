// Пульт кнопок: страница /deck/ (decksrv.js) и плагин Stream Dock (Fifine, Mirabox) против настоящего ctlsrv.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.join(__dirname, '..');

const get = (port, p, opt = {}) => new Promise((ok, no) => {
  http.request({ host: '127.0.0.1', port, path: p, method: opt.method || 'GET', headers: opt.headers || {} }, (res) => { let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => ok({ code: res.statusCode, h: res.headers, b })); }).on('error', no).end();
});
const until = async (fn, ms = 8000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) return false; await new Promise((r) => setTimeout(r, 50)); } return true; };

test('decksrv: только файлы пульта, свой адрес, CSP', async () => {
  const deck = require('../decksrv.js');
  deck.setup({});
  const srv = http.createServer((q, r) => { if (!deck.route(q, r, new URL(q.url, 'http://x'))) { r.writeHead(418); r.end(); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    assert.strictEqual((await get(port, '/ctl/next')).code, 418, 'чужой путь — не наш');
    assert.strictEqual((await get(port, '/deck')).code, 301);
    const page = await get(port, '/deck/');
    assert.strictEqual(page.code, 200);
    assert.match(page.h['content-security-policy'], /script-src 'self'/);
    for (const f of ['deck.js', 'deck.css', 'lang.js', 'manifest.webmanifest', 'lib/icons.js', 'lib/iconlib.js', 'lib/icon-256.png']) assert.strictEqual((await get(port, '/deck/' + f)).code, 200, f);
    for (const f of ['lib/main.js', '..%2fmain.js', '%2e%2e/main.js', 'lib/constructor', 'constructor', '../package.json']) assert.notStrictEqual((await get(port, '/deck/' + f)).code, 200, f);
    assert.strictEqual((await get(port, '/deck/', { method: 'POST' })).code, 405);
    assert.strictEqual((await get(port, '/deck/', { headers: { host: 'evil.example' } })).code, 403, 'подмена DNS');
    assert.strictEqual((await get(port, '/deck/deck.js', { headers: { 'if-none-match': (await get(port, '/deck/deck.js')).h.etag } })).code, 304);
  } finally { srv.close(); }
});

const DOCK = path.join(ROOT, 'streamdock', 'com.multiplayershow.streamdeck.sdPlugin');
test('Stream Dock: manifest и картинки — только PNG', () => {
  const m = JSON.parse(fs.readFileSync(path.join(DOCK, 'manifest.json'), 'utf8'));
  assert.strictEqual(m.CodePathWin, 'bin/plugin.js');
  assert.ok(m.Actions.some((a) => a.UUID.endsWith('.function')));
  for (const f of [m.Icon, m.CategoryIcon, ...m.Actions.flatMap((a) => [a.Icon, a.States[0].Image])]) {
    assert.match(f, /\.png$/);
    assert.strictEqual(fs.readFileSync(path.join(DOCK, f)).subarray(1, 4).toString(), 'PNG', f);
  }
});

test('Stream Dock: плагин находит программу, рисует PNG, шлёт команды и каталог', async () => {
  const KEY = 'dock-test-key-01234';
  const ctl = require('../ctlsrv.js');
  const calls = [];
  ctl.setup({ call: async (a, x) => { calls.push({ a, x }); return a === 'png' ? { png: 'data:image/png;base64,' + Buffer.from(x.svg).toString('base64') } : a === 'cat' ? { groups: [{ name: 'Г', list: [] }] } : { ok: true }; }, want: () => {}, ips: () => [], name: () => 'ПК' });
  const srv = http.createServer((q, r) => { if (!ctl.route(q, r, new URL(q.url, 'http://x'))) { r.writeHead(404); r.end(); } });
  srv.on('upgrade', (q, s, h) => { if (!ctl.upgrade(q, s, h)) s.destroy(); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  ctl.config({ on: true, key: KEY });
  const appdata = fs.mkdtempSync(path.join(os.tmpdir(), 'mps-dock-'));
  fs.mkdirSync(path.join(appdata, 'MP Show'));
  fs.writeFileSync(path.join(appdata, 'MP Show', 'ctl-local.json'), JSON.stringify({ port: srv.address().port, key: KEY }));
  const sd = new WebSocket.Server({ port: 0, host: '127.0.0.1' });
  const got = [];
  let sock = null;
  sd.on('connection', (s) => { sock = s; s.on('message', (d) => { const m = JSON.parse(String(d)); got.push(m); if (m.event === 'getGlobalSettings') s.send(JSON.stringify({ event: 'didReceiveGlobalSettings', payload: { settings: {} } })); }); });
  await new Promise((r) => sd.on('listening', r));
  const child = spawn(process.execPath, [path.join(DOCK, 'bin', 'plugin.js'), '-port', String(sd.address().port), '-pluginUUID', 'PLUG', '-registerEvent', 'registerPlugin', '-info', JSON.stringify({ application: { language: 'ru' } })],
    { cwd: DOCK, env: { ...process.env, APPDATA: appdata }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  const ev = (event, action, context, settings, payload) => sock.send(JSON.stringify({ event, action: 'com.multiplayershow.streamdeck.' + action, context, payload: payload || { settings: settings || {} } }));
  const imgs = (c) => got.filter((m) => m.event === 'setImage' && m.context === c).map((m) => m.payload.image);
  try {
    assert.ok(await until(() => got.some((m) => m.event === 'registerPlugin' && m.uuid === 'PLUG')), 'не зарегистрировался: ' + err);
    ev('willAppear', 'toggle', 'K1');
    ev('willAppear', 'function', 'K2', { fn: 'act.volume', x: { to: 'music', v: 30 }, auto: 'Громкость' });
    assert.ok(await until(() => ctl.info().clients > 0), 'не подключился: ' + err);
    ctl.state({ frozen: true, macros: [], timers: [], plates: { list: [], live: '' }, layers: [] });
    assert.ok(await until(() => imgs('K1').some((s) => Buffer.from(s.split(',')[1], 'base64').toString().includes('#c62828'))), 'стоп-кадр не подсвечен');
    assert.ok([...imgs('K1'), ...imgs('K2')].every((s) => s.startsWith('data:image/png;base64,')), 'ушла не PNG');
    ev('keyDown', 'function', 'K2', { fn: 'act.volume', x: { to: 'music', v: 30 } });
    assert.ok(await until(() => calls.some((c) => c.a === 'act.volume')), 'команда не дошла');
    assert.deepStrictEqual(calls.find((c) => c.a === 'act.volume').x, { to: 'music', v: 30 });
    ev('sendToPlugin', 'function', 'K2', null, { type: 'cat' });
    assert.ok(await until(() => got.some((m) => m.event === 'sendToPropertyInspector' && m.payload.type === 'cat' && m.payload.res.groups)), 'каталог не пришёл в окно настроек');
  } finally {
    child.kill(); sd.close(); ctl.stop(); srv.close();
    fs.rmSync(appdata, { recursive: true, force: true });
  }
});
