// Touch Portal: мост tpbridge.js против поддельного Touch Portal (TCP, строки JSON) и настоящего ctlsrv.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const net = require('net');
const path = require('path');

const fresh = (m) => { const f = path.join(__dirname, '..', m); delete require.cache[require.resolve(f)]; return require(f); };
const until = async (fn, ms = 4000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) return false; await new Promise((r) => setTimeout(r, 20)); } return true; };

// Поддельный Touch Portal: принимает плагин, запоминает его строки, может ответить или молча закрыть
function fakeTp(answer = true) {
  const got = [];
  let sock = null;
  const srv = net.createServer((s) => {
    sock = s;
    let buf = '';
    s.setEncoding('utf8');
    s.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        got.push(m);
        if (m.type === 'pair') { if (answer) s.write(JSON.stringify({ type: 'info', sdkVersion: 6, tpVersionString: '4.4' }) + '\n'); else s.destroy(); }
      }
    });
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({
    srv, got, port: srv.address().port,
    send: (m) => sock.write(JSON.stringify(m) + '\n'),
    last: (type, id) => [...got].reverse().find((m) => m.type === type && (id == null || m.id === id)),
  })));
}

test('touchportal: описание плагина', () => {
  const D = fresh('tpdefs.js');
  const e = D.entry(100);
  const c = e.categories[0];
  assert.strictEqual(e.id, 'multiplayershow');
  assert.ok(!e.plugin_start_cmd, 'программа подключается сама — команды запуска нет');
  const ids = [...c.actions.map((a) => a.id), ...c.states.map((s) => s.id), ...c.events.map((x) => x.id), ...c.connectors.map((x) => x.id), ...c.actions.flatMap((a) => a.data.map((d) => d.id))];
  assert.strictEqual(new Set(ids).size, ids.length, 'id не повторяются');
  // каждое поле действия упомянуто в его строке
  for (const a of c.actions) for (const d of a.data) assert.ok(a.format.includes(`{$${d.id}$}`), `${a.id}: ${d.id}`);
  for (const x of c.events) assert.ok(c.states.some((s) => s.id === x.valueStateId), x.id);
  // Действия → команды
  const run = (id, d) => D.ACTIONS.find((a) => a.id === id).run(d);
  assert.deepStrictEqual(run('slide', { 'mps.slide.op': 'Previous playlist item' }), ['item.prev', {}]);
  assert.deepStrictEqual(run('clear', { 'mps.clear.what': 'Layer: Текст' }), ['clear', { what: 'Текст' }]);
  assert.deepStrictEqual(run('toggle', { 'mps.toggle.what': 'Output “Stage”', 'mps.toggle.mode': 'Turn off' }), ['stage', { on: '0' }]);
  assert.strictEqual(run('macro', { 'mps.macro.name': D.NONE }), null);
  assert.deepStrictEqual(run('plate', { 'mps.plate.name': D.PLATE_NONE }), ['plate', {}]);
  assert.deepStrictEqual(run('media', { 'mps.media.which': 'Video on screen', 'mps.media.op': 'Quieter (−10)' }), ['video.vol', { d: -10 }]);
  assert.deepStrictEqual(run('cmd', { 'mps.cmd.a': 'goto', 'mps.cmd.p': 'n=4' }), ['goto', { n: '4' }]);
});

test('touchportal: подключение, состояния, списки, кнопки, ползунок, переподключение', async () => {
  const ctl = fresh('ctlsrv.js');
  const calls = [];
  const wants = [];
  ctl.setup({ call: async (a, x) => { calls.push({ a, x }); return { ok: true }; }, want: (w) => wants.push(w), ips: () => [] });
  const tpb = fresh('tpbridge.js');
  const tp = await fakeTp();
  tpb.setup({ call: ctl.call, subscribe: ctl.subscribe, changed: () => {} });
  try {
    tpb.config({ on: true, port: tp.port });
    assert.ok(await until(() => tp.got.some((m) => m.type === 'pair' && m.id === 'multiplayershow')), 'нет pair');
    assert.ok(await until(() => tpb.info().status === 'ok'));
    // Подписались — программа начала считать состояние (ctl:want), хотя устройств по WebSocket нет
    assert.strictEqual(wants[wants.length - 1], true);
    ctl.state({ frozen: true, hall: true, live: { item: 'Великий Бог', slide: 2, count: 5, part: 'Куплет 1', next: { part: 'Припев' } },
      macros: [{ id: 'm1', name: 'Начало' }], timers: [{ id: 't1', name: 'Проповедь', text: '12:00', run: true }], plates: { list: [{ id: 'p1', name: 'Пастор' }], live: 'p1' }, layers: [{ id: 'l1', name: 'Текст' }], music: { play: true, vol: 70, name: 'Song' } });
    // сразу после подключения — «пусто» (состояния ещё нет), затем настоящее
    assert.ok(await until(() => (tp.last('stateUpdate', 'mps.st.frozen') || {}).value === 'On'), 'стоп-кадр не дошёл');
    assert.strictEqual(tp.last('stateUpdate', 'mps.st.slidepos').value, '2/5');
    assert.strictEqual(tp.last('stateUpdate', 'mps.st.nextpart').value, 'Припев');
    assert.strictEqual(tp.last('stateUpdate', 'mps.st.plate').value, 'Пастор');
    assert.deepStrictEqual(tp.last('choiceUpdate', 'mps.macro.name').value, ['Начало']);
    assert.ok(tp.last('choiceUpdate', 'mps.clear.what').value.includes('Layer: Текст'));
    assert.ok(tp.got.some((m) => m.type === 'createState' && m.id === 'mps.timer.t1'), 'состояние таймера');
    assert.strictEqual(tp.last('stateUpdate', 'mps.timer.t1').value, '12:00');
    assert.ok(tp.got.some((m) => m.type === 'connectorUpdate' && m.connectorId.includes('mps.vol.which=Music') && m.value === 70));
    // То же состояние ещё раз — ничего лишнего не шлём
    const n = tp.got.length;
    ctl.state({ frozen: true, hall: true, extra: 1, live: { item: 'Великий Бог', slide: 2, count: 5, part: 'Куплет 1', next: { part: 'Припев' } },
      macros: [{ id: 'm1', name: 'Начало' }], timers: [{ id: 't1', name: 'Проповедь', text: '12:00', run: true }], plates: { list: [{ id: 'p1', name: 'Пастор' }], live: 'p1' }, layers: [{ id: 'l1', name: 'Текст' }], music: { play: true, vol: 70, name: 'Song' } });
    await new Promise((r) => setTimeout(r, 100));
    assert.strictEqual(tp.got.length, n);
    // Кнопка Touch Portal → команда программе
    tp.send({ type: 'action', pluginId: 'multiplayershow', actionId: 'mps.macro', data: [{ id: 'mps.macro.name', value: 'Начало' }] });
    tp.send({ type: 'action', pluginId: 'multiplayershow', actionId: 'mps.toggle', data: [{ id: 'mps.toggle.what', value: 'Freeze' }, { id: 'mps.toggle.mode', value: 'Toggle' }] });
    tp.send({ type: 'action', pluginId: 'other.plugin', actionId: 'mps.slide', data: [] });
    assert.ok(await until(() => calls.length >= 2));
    assert.deepStrictEqual(calls[0], { a: 'macro', x: { name: 'Начало' } });
    assert.deepStrictEqual(calls[1], { a: 'freeze', x: { on: 'toggle' } });
    // Ползунок: поток значений → не чаще 10 раз в секунду, последнее значение доходит
    calls.length = 0;
    for (let v = 0; v <= 40; v += 2) tp.send({ type: 'connectorChange', pluginId: 'multiplayershow', connectorId: 'mps.vol', value: v, data: [{ id: 'mps.vol.which', value: 'Music' }] });
    assert.ok(await until(() => calls.some((c) => c.a === 'music.vol' && c.x.v === '40')), 'последняя громкость');
    assert.ok(calls.length <= 4, 'громкость прорежена: ' + calls.length);
    // Touch Portal закрылся — ждём и подключаемся снова (через 5 с; здесь — только состояние)
    tp.send({ type: 'closePlugin', pluginId: 'multiplayershow' });
    assert.ok(await until(() => tpb.info().status === 'wait'));
    assert.strictEqual(wants[wants.length - 1], false, 'отписались — состояние больше не считается');
    // Выключили галочку
    tpb.config({ on: false });
    assert.strictEqual(tpb.info().status, 'off');
  } finally {
    tpb.stop();
    tp.srv.close();
    ctl.stop();
  }
});

test('touchportal: плагин не установлен — Touch Portal молча закрывает', async () => {
  const tpb = fresh('tpbridge.js');
  const tp = await fakeTp(false);
  tpb.setup({ call: async () => ({ ok: true }), subscribe: () => () => {} });
  try {
    tpb.config({ on: true, port: tp.port });
    assert.ok(await until(() => tpb.info().status === 'noplugin'), tpb.info().status);
  } finally {
    tpb.stop();
    tp.srv.close();
  }
});
