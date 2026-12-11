// Модуль Companion (companion-src/): клиент WebSocket и определения кнопок — против настоящего сервера /ctl (ctlsrv.js)
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const path = require('path');

const fresh = (m) => { const f = path.join(__dirname, '..', m); delete require.cache[require.resolve(f)]; return require(f); };
const KEY = 'companion-test-key-42';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms = 3000) { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timeout'); await wait(10); } }

const STATE = {
  frozen: true, hall: true, stage: false, label: 'Песня', bible: '',
  live: { item: 'Великий Бог', id: 'i1', slide: 2, count: 7, part: 'Припев', text: 'Слава', next: { part: 'Куплет 2', text: 'Когда' } },
  layers: [{ id: 'pres', name: 'Презентация', on: true }, { id: 'media', name: 'Медиа', on: false }],
  macros: [{ id: 'm1', name: 'Начало служения' }],
  timers: [{ id: 't1', name: 'Проповедь', run: true, text: '24:10', over: false }, { id: 't2', name: 'Пауза', run: false, text: '−0:05', over: true }],
  plates: { list: [{ id: 'p1', name: 'Пастор' }], live: 'p1' }, msg: 'Время!',
  music: { name: 'Фон', play: true, vol: 70, mute: false, t: 83, d: 245 }, video: null,
};

test('companion: клиент подключается, получает состояние, шлёт команды; неверный ключ — понятная ошибка', async () => {
  const ctl = fresh('ctlsrv.js');
  const calls = [];
  ctl.setup({ call: async (a, x) => { calls.push({ a, x }); return a === 'bad' ? { err: 'Нет' } : { ok: true }; }, want: () => {}, ips: () => [] });
  ctl.config({ on: true, key: KEY });
  const srv = http.createServer((q, r) => { if (!ctl.route(q, r, new URL(q.url, 'http://x'))) { r.writeHead(404); r.end(); } });
  srv.on('upgrade', (q, s, h) => { if (!ctl.upgrade(q, s, h)) s.destroy(); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const { MpClient } = fresh('companion-src/client.js');
  const stat = [];
  let got = null;
  const c = new MpClient({ host: '127.0.0.1', port, key: KEY, onStatus: (s, t) => stat.push([s, t]), onState: (s) => { got = s; } });
  const bad = new MpClient({ host: '127.0.0.1', port, key: 'wrong-key', onStatus: (s, t) => stat.push(['bad:' + s, t]) });
  try {
    c.start();
    await until(() => c.connected);
    ctl.state(STATE);
    await until(() => got);
    assert.strictEqual(got.live.item, 'Великий Бог');
    assert.deepStrictEqual(await c.send('freeze', { on: '0' }), { ok: true });
    assert.deepStrictEqual(calls.at(-1), { a: 'freeze', x: { on: '0' } });
    assert.strictEqual((await c.send('bad')).err, 'Нет');
    bad.start();
    await until(() => stat.some(([s]) => s === 'bad:bad_config'));
    assert.match(stat.find(([s]) => s === 'bad:bad_config')[1], /Wrong key/);
    // Ключ сменили в программе — клиент переподключается и снова работает с новым ключом
    ctl.config({ on: true, key: KEY + 'x' });
    await until(() => !c.connected);
    c.opt.key = KEY + 'x';
    await until(() => c.connected, 5000);
  } finally { c.stop(); bad.stop(); ctl.stop(); srv.close(); }
  // Без ключа — сразу «настройте»
  const none = new MpClient({ host: '127.0.0.1', port: 1, key: '', onStatus: (s) => stat.push(['none:' + s]) });
  none.start();
  assert.ok(stat.some(([s]) => s === 'none:bad_config'));
});

test('companion: действия, кнопки, переменные, подсветка — из состояния программы', async () => {
  const defs = fresh('companion-src/defs.js');
  const sent = [];
  const mod = { st: STATE, lang: 'ru', label: 'mpshow', send: async (a, x) => { sent.push({ a, x }); return { ok: true }; }, log: () => {} };
  const ctx = { parseVariablesInString: async (s) => s.replace('$(x:y)', '5') };
  const acts = defs.actions(mod);
  const fbs = defs.feedbacks(mod);
  const pre = defs.presets(mod);
  // Все кнопки ссылаются на существующие действия и подсветки
  for (const [id, p] of Object.entries(pre)) {
    for (const a of p.steps[0].down) assert.ok(acts[a.actionId], `${id}: нет действия ${a.actionId}`);
    for (const f of p.feedbacks) assert.ok(fbs[f.feedbackId], `${id}: нет подсветки ${f.feedbackId}`);
  }
  assert.strictEqual(pre.next.style.text, 'ДАЛЬШЕ ▶');
  assert.strictEqual(pre.macro_0.steps[0].down[0].options.macro, 'm1');
  assert.ok(pre.timer_1.style.text.includes('$(mpshow:timer2_time)'));
  assert.strictEqual(pre.next.category, 'Слайды');
  // Выпадающие списки — названия из программы
  assert.deepStrictEqual(acts.macro.options[0].choices, [{ id: 'm1', label: 'Начало служения' }]);
  // Действия → команды программы
  await acts.next.callback({ options: {} }, ctx);
  await acts.goto.callback({ options: { n: '$(x:y)' } }, ctx);
  await acts.music_vol.callback({ options: { mode: 'step', value: -10 } }, ctx);
  await acts.timer.callback({ options: { timer: 't1', op: 'restart' } }, ctx);
  await acts.custom.callback({ options: { a: 'show', p: 'name=Intro&slide=2' } }, ctx);
  assert.deepStrictEqual(sent, [
    { a: 'next', x: {} }, { a: 'goto', x: { n: '5' } }, { a: 'music.vol', x: { d: -10 } },
    { a: 'timer', x: { id: 't1', op: 'restart' } }, { a: 'show', x: { name: 'Intro', slide: '2' } },
  ]);
  // Подсветка
  const fb = (id, options) => fbs[id].callback({ options: options || {} });
  assert.strictEqual(fb('frozen'), true);
  assert.strictEqual(fb('stage_on'), false);
  assert.strictEqual(fb('timer_running', { timer: 't1' }), true);
  assert.strictEqual(fb('timer_over', { timer: 'Пауза' }), true, 'по названию тоже');
  assert.strictEqual(fb('plate_live', { plate: 'p1' }), true);
  assert.strictEqual(fb('layer_on', { layer: 'media' }), false);
  assert.strictEqual(fb('live_item', { name: 'великий бог' }), true);
  assert.strictEqual(fb('video_playing'), false);
  // Переменные
  const v = defs.variableValues(STATE);
  assert.strictEqual(v.live_pos, '2/7');
  assert.strictEqual(v.next_part, 'Куплет 2');
  assert.strictEqual(v.music_time, '1:23 / 4:05');
  assert.strictEqual(v.timer2_time, '−0:05');
  assert.strictEqual(v.plate, 'Пастор');
  const ids = defs.variableDefs(mod).map((d) => d.variableId);
  for (const k of Object.keys(v)) assert.ok(ids.includes(k), 'переменная без описания: ' + k);
  // Пустое состояние (программа только подключилась) — ничего не падает
  const empty = { ...mod, st: {} };
  assert.ok(defs.presets(empty).next);
  defs.feedbacks(empty).frozen.callback({ options: {} });
  defs.variableValues({});
  assert.notStrictEqual(defs.listsSig(STATE), defs.listsSig({}));
});
