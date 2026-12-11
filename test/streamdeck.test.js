// Плагин Stream Deck (streamdeck-src/): команды клавиш, картинки и живой прогон собранного плагина
// против настоящего ctlsrv.js и поддельной программы Stream Deck (её WebSocket).
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC = path.join(__dirname, '..', 'streamdeck-src');
const BIN = path.join(SRC, 'dist', 'com.multiplayershow.streamdeck.sdPlugin', 'bin', 'plugin.js');
const load = () => Promise.all([import('../streamdeck-src/src/core.js'), import('../streamdeck-src/src/keys.js')]);

test('streamdeck: команды клавиш и вид', async () => {
  const [{ ACTIONS, byId, renderKey, uuidOf, idOf }, { keySvg, wrap }] = await load();
  const cmd = (id, s, st) => byId[id].cmd(s || {}, st || null);
  assert.deepStrictEqual(cmd('slide'), ['next', {}]);
  assert.deepStrictEqual(cmd('slide', { op: 'goto', n: 4 }), ['goto', { n: '4' }]);
  assert.deepStrictEqual(cmd('clear', { what: 'media' }), ['clear', { what: 'media' }]);
  assert.deepStrictEqual(cmd('toggle', { what: 'hall', mode: '0' }), ['hall', { on: '0' }]);
  assert.deepStrictEqual(cmd('toggle'), ['freeze', { on: 'toggle' }]);
  assert.strictEqual(cmd('macro'), null, 'макрос не выбран — ничего не шлём');
  assert.deepStrictEqual(cmd('timer', { timer: 't1', op: 'reset' }), ['timer', { id: 't1', op: 'reset' }]);
  assert.deepStrictEqual(cmd('bible', { op: 'ref', text: 'Ин 3:16' }), ['bible.ref', { text: 'Ин 3:16' }]);
  assert.deepStrictEqual(cmd('media', { which: 'video', op: 'down' }), ['video.vol', { d: -10 }]);
  assert.strictEqual(cmd('media', { which: 'video', op: 'next' }), null, 'у видео нет «следующей»');
  assert.deepStrictEqual(cmd('plate'), ['plate', {}]);
  assert.deepStrictEqual(cmd('command', { a: 'music.vol', p: 'v=40' }), ['music.vol', { v: '40' }]);
  assert.strictEqual(idOf(uuidOf('macro')), 'macro');
  // Состояние подсвечивает клавиши
  const st = { frozen: true, hall: true, stage: false, live: { item: 'Великий Бог', slide: 2, count: 5, part: 'Куплет 1', next: { part: 'Припев' } },
    macros: [{ id: 'm1', name: 'Начало' }], timers: [{ id: 't1', name: 'Проповедь', run: true, text: '12:00', over: false }], plates: { list: [], live: '' }, layers: [], music: { play: true, vol: 70, mute: false, name: 'Song' } };
  assert.strictEqual(renderKey('toggle', {}, st, 'ru', true).bg, '#c62828');
  assert.strictEqual(renderKey('toggle', { what: 'stage' }, st, 'ru', true).bg, '#1d2230');
  assert.strictEqual(renderKey('slide', {}, st, 'ru', true).small, 'Припев');
  assert.strictEqual(renderKey('slide', {}, st, 'ru', true).badge, '2/5');
  assert.strictEqual(renderKey('macro', { macro: 'm1' }, st, 'ru', true).text, 'Начало');
  assert.strictEqual(renderKey('timer', { timer: 't1' }, st, 'ru', true).text, '12:00');
  assert.strictEqual(renderKey('media', { op: 'up' }, st, 'en', true).bar, 0.7);
  assert.strictEqual(renderKey('now', {}, st, 'ru', false).small, 'Нет связи');
  // Каждое действие рисуется с состоянием и без
  for (const a of ACTIONS) for (const s of [st, null]) {
    const url = keySvg(renderKey(a.id, {}, s, 'et', !!s));
    assert.ok(url.startsWith('data:image/svg+xml,'));
    assert.ok(decodeURIComponent(url).includes('</svg>'), a.id);
  }
  // Текст: экранирование и перенос
  assert.ok(!decodeURIComponent(keySvg({ text: '<b>&' })).includes('<b>'));
  assert.ok(wrap('Слово очень-очень-длинноеслово', 30, 132, 2).length <= 2);
});

function ctlServer() {
  const ctl = require('../ctlsrv.js');
  const calls = [];
  ctl.setup({ call: async (a, x) => { calls.push({ a, x }); return a === 'state' ? { state: {} } : { ok: true }; }, want: () => {}, ips: () => [], name: () => 'ПК' });
  const srv = http.createServer((q, r) => { if (!ctl.route(q, r, new URL(q.url, 'http://x'))) { r.writeHead(404); r.end(); } });
  srv.on('upgrade', (q, s, h) => { if (!ctl.upgrade(q, s, h)) s.destroy(); });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ ctl, srv, calls, port: srv.address().port })));
}
const until = async (fn, ms = 8000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) return false; await new Promise((r) => setTimeout(r, 50)); } return true; };

test('streamdeck: собранный плагин сам находит программу, рисует клавиши, шлёт команды', { skip: !fs.existsSync(BIN) && 'нет сборки: node streamdeck-src/build.mjs' }, async () => {
  const KEY = 'plugin-test-key-0123';
  const app = await ctlServer();
  app.ctl.config({ on: true, key: KEY });
  // Файл, по которому плагин находит программу на этом компьютере (main.js: ctlLocalWrite)
  const appdata = fs.mkdtempSync(path.join(os.tmpdir(), 'mps-sd-'));
  fs.mkdirSync(path.join(appdata, 'MP Show'));
  fs.writeFileSync(path.join(appdata, 'MP Show', 'ctl-local.json'), JSON.stringify({ port: app.port, key: KEY }));
  // Поддельная программа Stream Deck
  const sd = new WebSocket.Server({ port: 0, host: '127.0.0.1' });
  const got = [];
  let sock = null;
  sd.on('connection', (s) => { sock = s; s.on('message', (d) => got.push(JSON.parse(String(d)))); });
  await new Promise((r) => sd.on('listening', r));
  const PL = 'com.multiplayershow.streamdeck';
  const info = { application: { font: 'x', language: 'ru', platform: 'windows', platformVersion: '10', version: '7.1.0' }, plugin: { uuid: PL, version: '1.0.0.0' }, devicePixelRatio: 2, colors: {}, devices: [{ id: 'D1', name: 'SD', size: { columns: 5, rows: 3 }, type: 0 }] };
  const child = spawn(process.execPath, [BIN, '-port', String(sd.address().port), '-pluginUUID', 'PLUG', '-registerEvent', 'registerPlugin', '-info', JSON.stringify(info)],
    { cwd: path.dirname(path.dirname(BIN)), env: { ...process.env, APPDATA: appdata }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  const ev = (event, action, context, payload) => sock.send(JSON.stringify({ event, action: `${PL}.${action}`, context, device: 'D1', payload }));
  const kp = (settings) => ({ controller: 'Keypad', coordinates: { column: 0, row: 0 }, isInMultiAction: false, settings, state: 0 });
  const images = (ctx) => got.filter((m) => m.event === 'setImage' && m.context === ctx).map((m) => decodeURIComponent(m.payload.image));
  try {
    assert.ok(await until(() => got.some((m) => m.event === 'registerPlugin')), 'плагин не зарегистрировался: ' + err);
    ev('willAppear', 'toggle', 'K1', kp({}));
    ev('willAppear', 'macro', 'K2', kp({ macro: 'm1' }));
    // Связь с программой появилась → состояние → клавиша стоп-кадра красная, макрос подписан
    assert.ok(await until(() => app.ctl.info && app.ctl.info().clients > 0), 'плагин не подключился к программе: ' + err);
    app.ctl.state({ frozen: true, macros: [{ id: 'm1', name: 'Начало служения' }], timers: [], plates: { list: [], live: '' }, layers: [] });
    assert.ok(await until(() => images('K1').some((s) => s.includes('#c62828'))), 'стоп-кадр не подсвечен');
    assert.ok(await until(() => images('K2').some((s) => s.includes('Начало'))), 'макрос не подписан');
    // Нажатия доходят до программы с параметрами клавиши
    ev('keyDown', 'toggle', 'K1', kp({}));
    ev('keyDown', 'macro', 'K2', kp({ macro: 'm1' }));
    assert.ok(await until(() => app.calls.some((c) => c.a === 'freeze') && app.calls.some((c) => c.a === 'macro')), 'команды не дошли');
    assert.deepStrictEqual(app.calls.find((c) => c.a === 'macro').x, { id: 'm1' });
    // Программа выключила управление — клавиши «Нет связи»
    app.ctl.config({ on: false, key: KEY });
    assert.ok(await until(() => images('K1').some((s) => s.includes('Нет связи'))), 'нет пометки «Нет связи»');
  } finally {
    child.kill();
    sd.close();
    app.ctl.stop();
    app.srv.close();
    fs.rmSync(appdata, { recursive: true, force: true });
  }
});
