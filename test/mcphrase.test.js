// Макросы фразой (mcphrase.js): наборы языков полные, схема ↔ фраза без потерь
const test = require('node:test');
const assert = require('node:assert');
const P = require('../mcphrase.js');

const slots = (v) => [...new Set((typeof v === 'object' ? [v.one, v.few, v.many, v.other].filter(Boolean) : [v]).flatMap((s) => P.parse(s).filter((x) => x.slot).map((x) => x.slot)))].sort().join();
let seq = 0;
const newId = () => 'x' + ++seq;
const lang = Object.keys(P.LANGS);

test('у всех языков одни и те же фразы и места для подстановки', () => {
  for (const l of lang) {
    assert.deepStrictEqual(Object.keys(P.LANGS[l].t).sort(), Object.keys(P.LANGS.en.t).sort(), l);
    assert.deepStrictEqual(Object.keys(P.LANGS[l].ui).sort(), Object.keys(P.LANGS.en.ui).sort(), l);
    for (const k of Object.keys(P.LANGS.en.t)) assert.strictEqual(slots(P.LANGS[l].t[k]), slots(P.LANGS.en.t[k]), `${l} ${k}`);
  }
});

test('у всего, что предлагает список, есть фраза', () => {
  for (const g of ['trig', 'acts', 'conds']) for (const [, list] of P.PICK[g]) for (const [type, p, ask] of list) assert.ok(P.hasKey(P.keyOf(type, { ...(p || {}), ...(ask ? { [ask]: 'x' } : {}) })), type + JSON.stringify(p));
  for (const c of P.CONDS) assert.ok(P.hasKey(P.keyOf(c.type, {})), c.type);
});

test('схема → фраза → схема: события, условия, действия, «иначе»', () => {
  const m = { nodes: [], links: [] };
  const x = { trig: { id: 't', type: 'trig.song', p: { song: 'S1' } }, conds: [P.cond('if.lastSlideNo', newId), P.cond('if.left', newId), P.cond('if.layer', newId)],
    acts: [{ id: 'a', type: 'act.showItem', p: { item: 'I' } }, { id: 'b', type: 'log.delay', p: { sec: 3 } }, { id: 'c', type: 'act.goSlide', p: {} }], els: [{ id: 'd', type: 'act.message', p: { text: 'нет' } }] };
  P.write(m, x, newId);
  const y = P.read(m);
  assert.strictEqual(y.trig.id, 't');
  assert.deepStrictEqual(y.conds.map((c) => c.type), ['if.lastSlideNo', 'if.left', 'if.layer']);
  assert.deepStrictEqual(y.acts.map((n) => n.id), ['a', 'b', 'c']);
  assert.deepStrictEqual(y.els.map((n) => n.id), ['d']);
  // Повторная запись ничего не меняет, кроме id линий; ноды — те же объекты
  const before = m.nodes.map((n) => n.id).sort();
  P.write(m, y, newId);
  assert.deepStrictEqual(m.nodes.map((n) => n.id).sort(), before);
  y.conds = [y.conds[0]];
  P.write(m, y, newId);
  assert.ok(!m.nodes.some((n) => n.type === 'log.and'));
  assert.ok(P.read(m));
});

test('сложная схема фразой не становится', () => {
  const n = (id, type) => ({ id, type, p: {} });
  const l = (a, b) => ({ id: a + b, from: a.split('.'), to: b.split('.') });
  assert.strictEqual(P.read({ nodes: [n('t', 'trig.manual'), n('u', 'trig.song')], links: [] }), null, 'два события');
  assert.strictEqual(P.read({ nodes: [n('t', 'trig.manual'), n('a', 'act.stop'), n('b', 'act.stop')], links: [l('t.out', 'a.in'), l('t.out', 'b.in')] }), null, 'параллельно');
  assert.strictEqual(P.read({ nodes: [n('t', 'trig.manual'), n('a', 'log.loop')], links: [l('t.out', 'a.in')] }), null, 'повтор');
  assert.strictEqual(P.read({ nodes: [n('t', 'trig.manual'), n('a', 'act.stop')], links: [] }), null, 'лишняя нода');
  assert.strictEqual(P.read({ nodes: [n('t', 'trig.song'), n('a', 'act.message')], links: [l('t.out', 'a.in'), l('t.name', 'a.text')] }), null, 'данные по линии');
  assert.strictEqual(P.read({ nodes: [n('t', 'trig.manual'), n('a', 'act.stop')], links: [l('t.out', 'a.in'), l('a.out', 'a.in')] }), null, 'кольцо');
  assert.ok(P.read({ nodes: [], links: [] }));
});

test('фразы на трёх языках; неизвестный язык — английский', () => {
  const v = { song: { text: 'Великий Бог' }, item: { text: 'Объявления' }, b: { text: '2', raw: true }, sec: { text: '3', raw: true } };
  const line = (l) => (x) => P.plain(P.parts(x.type, x.sen ? { b: 2 } : x.p, l, (k) => v[k] || null));
  const x = { trig: { type: 'trig.song', p: { song: 'S' } }, conds: [P.cond('if.left', newId)], acts: [{ type: 'act.showItem', p: { item: 'I' } }, { type: 'log.delay', p: { sec: 3 } }], els: [] };
  assert.strictEqual(P.sentence(x, 'ru', line('ru')), 'Когда начинается песня «Великий Бог», если до конца осталось 2 слайда или меньше: показать презентацию «Объявления», затем подождать 3 с');
  assert.strictEqual(P.sentence(x, 'en', line('en')), 'When the song “Великий Бог” starts, if 2 slides or fewer are left, show the presentation “Объявления”, then wait 3 s');
  assert.strictEqual(P.sentence(x, 'et', line('et')), 'Kui algab laul „Великий Бог“ ja lõpuni on jäänud 2 slaidi või vähem, siis näita esitlust „Объявления“, seejärel oota 3 s');
  assert.strictEqual(P.sentence(x, 'fi', line('fi')), P.sentence(x, 'en', line('en')));
  assert.strictEqual(P.plain(P.parts('if.left', { b: 5 }, 'ru', () => ({ text: '5', raw: true }))), 'до конца осталось 5 слайдов или меньше');
  assert.deepStrictEqual(P.parts('trig.song', {}, 'ru', () => null)[1], { slot: 'song', text: 'любая песня', lit: true });
  assert.ok(P.parts('act.showItem', {}, 'ru', () => null)[1].empty);
});
