// Шаги быстрой анимации (inksteps.js): группы, время, дорожки
const test = require('node:test');
const assert = require('node:assert');
const S = require('../inksteps.js');

const ink = (n, x) => ({ t: 'pen', n, ms: 1000, ...x });
const cam = (n, z, x) => ({ t: 'view', n, v: { x: 0.5, y: 0.5, z }, ms: 1000, ...x });
const dur = (s) => s.ms || 1000;
const names = (l) => l.map((s, i) => ({ '': '|', after: '>', with: '+' }[S.go(l, i + 1)]) + s.n).join('');
const five = () => ['1', '2', '3', '4', '5'].map((n) => ink(n));
const ats = (p) => p.items.map((x) => x.at);

test('старые анимации: по «Дальше» и «сразу после» — как раньше', () => {
  const l = [cam('1', 2), ink('2', { go: 'after', delay: 300 }), ink('3'), ink('4', { go: 'after' })];
  assert.deepStrictEqual(S.sections(l), [{ first: 1, last: 2 }, { first: 3, last: 4 }]);
  assert.deepStrictEqual(ats(S.plan(l, 1, dur)), [0, 1300]);
  assert.strictEqual(S.plan(l, 1, dur).end, 2300);
  assert.strictEqual(S.clicks(l, 0), 2);
  assert.strictEqual(S.clicks(l, 2), 1);
  assert.strictEqual(S.clicks(l, 1), 2);
  assert.deepStrictEqual([1, 2, 3, 4].map((k) => S.num(l, k)), ['1', '2', '3', '4']);
  assert.deepStrictEqual(S.clean(l), l);
  assert.deepStrictEqual(S.lanes(l, S.plan(l, 3, dur).items), { 3: 1, 4: 1 });
});

test('точки 3, 4, 5 под первую: одно «Дальше» играет четыре, потом — вторая', () => {
  let l = five();
  for (let i = 0; i < 3; i++) l = S.join(l, S.blockEnd(l, 1) + 2, 1, { whole: true }).list;
  assert.strictEqual(names(l), '|1+3+4+5|2');
  assert.strictEqual(S.clicks(l, 0), 2);
  assert.deepStrictEqual(ats(S.plan(l, 1, dur)), [0, 0, 0, 0]);
  assert.deepStrictEqual([1, 2, 4, 5].map((k) => S.num(l, k)), ['1', '1.2', '1.4', '2']);
  assert.deepStrictEqual(S.lanes(l, S.plan(l, 1, dur).items), { 1: 1, 2: 2, 3: 3, 4: 4 });
  // Удалили главную — её место занимает следующая
  assert.strictEqual(names(S.remove(l, 1)), '|3+4+5|2');
  // Вытащили обратно в конец и между столбиками
  assert.strictEqual(names(S.own(l, 3, 5).list), '|1+3+5|2|4');
  assert.strictEqual(names(S.own(l, 3, 4).list), '|1+3+5|4|2');
  assert.strictEqual(names(S.own(l, 1, 0).list), '|1|3+4+5|2');
  // Весь столбик после второй
  assert.strictEqual(names(S.own(l, 1, 5, { whole: true }).list), '|2|1+3+4+5');
  // Порядок внутри, в том числе стать главным
  assert.strictEqual(names(S.join(l, 4, 1, { pos: 0 }).list), '|5+1+3+4|2');
  assert.strictEqual(names(S.join(l, 2, 1, { pos: 3 }).list), '|1+4+5+3|2');
  assert.strictEqual(names(S.join(l, 1, 1, { pos: 0 }).list), names(l));
});

test('вперёд и назад по списку: номера новых мест верные', () => {
  const l = five();
  for (let k = 1; k <= 5; k++) for (let t = 1; t <= 5; t++) {
    const r = S.join(l, k, t, { whole: true });
    assert.strictEqual(r.list[r.k - 1].n, String(k));
    if (k !== t) assert.strictEqual(r.list[S.blockStart(r.list, r.k) - 1].n, String(t));
    const o = S.own(l, k, t, { whole: true });
    assert.strictEqual(o.list[o.k - 1].n, String(k));
    assert.strictEqual(o.list.length, 5);
  }
});

test('пауза: под главной точкой начинается вместе с ней, вынутая — без паузы', () => {
  const l = [ink('1', { delay: 500 }), ink('2')];
  const r = S.join(l, 2, 1);
  assert.deepStrictEqual(ats(S.plan(r.list, 1, dur)), [500, 500]);
  assert.strictEqual(S.own(r.list, 2, 2).list[1].delay, undefined);
});

test('камера одна: второй крупный план ждёт, рисунки — сразу', () => {
  const l = [cam('1', 2), cam('2', 3, { go: 'with', delay: 400 }), ink('3', { go: 'with' })];
  const p = S.plan(l, 1, dur);
  assert.deepStrictEqual(p.items.map((x) => [x.at, x.wait]), [[0, false], [1000, true], [0, false]]);
  assert.strictEqual(p.end, 2000);
  assert.strictEqual(S.state(l, 3).v.z, 3);
  // Первым в списке стоит тот, что начинается позже: последним на экране останется он
  const m = [cam('1', 2, { delay: 1500 }), cam('2', 3, { go: 'with' })];
  assert.strictEqual(S.state(m, 2).v.z, 2);
  assert.deepStrictEqual(S.plan(m, 1, dur).items.map((x) => x.at), [1500, 0]);
});

test('«сразу после» ждёт весь столбик', () => {
  const l = [ink('1'), ink('2', { go: 'with', delay: 700 }), ink('3', { go: 'after' })];
  assert.deepStrictEqual(ats(S.plan(l, 1, dur)), [0, 700, 1700]);
  assert.deepStrictEqual(ats(S.plan(l, 3, dur)), [0]);
});

test('шкала: время, наложение, другая часть', () => {
  const l = [ink('1'), ink('2', { go: 'after' }), ink('3')];
  let r = S.moveTo(l, 2, 0, 1400, dur);
  assert.deepStrictEqual([names(r.list), ats(S.plan(r.list, 1, dur))], ['|1>2|3', [0, 1400]]);
  r = S.moveTo(l, 2, 0, 400, dur);
  assert.deepStrictEqual([names(r.list), ats(S.plan(r.list, 1, dur))], ['|1+2|3', [0, 400]]);
  r = S.moveTo(l, 3, 0, 250, dur);
  assert.deepStrictEqual([names(r.list), r.k, ats(S.plan(r.list, 1, dur))], ['|1+3>2', 2, [0, 250, 1250]]);
  r = S.moveTo(l, 3, 0, 2300, dur);
  assert.deepStrictEqual([names(r.list), ats(S.plan(r.list, 1, dur))], ['|1>2>3', [0, 1000, 2300]]);
  r = S.moveTo(l, 1, 1, 100, dur);
  assert.deepStrictEqual([names(r.list), ats(S.plan(r.list, 2, dur))], ['|2|3+1', [0, 100]]);
  r = S.moveTo(l, 1, 1, 1000, dur);
  assert.strictEqual(names(r.list), '|2|3>1');
});

test('меню: вместе, сразу после, по «Дальше», раньше и позже', () => {
  const l = five();
  const w = S.setGo(l, 2, 'with').list;
  assert.strictEqual(names(w), '|1+2|3|4|5');
  assert.strictEqual(names(S.setGo(w, 2, '').list), '|1|2|3|4|5');
  assert.strictEqual(names(S.setGo(w, 2, 'after').list), '|1>2|3|4|5');
  assert.strictEqual(names(S.setGo(w, 3, 'after').list), '|1+2>3|4|5');
  assert.strictEqual(names(S.setGo(w, 1, 'with').list), names(w));
  assert.strictEqual(names(S.shift(w, 1, 1).list), '|3|1+2|4|5');
  assert.strictEqual(names(S.shift(w, 3, -1).list), '|3|1+2|4|5');
  assert.strictEqual(names(S.shift(w, 2, -1).list), '|2+1|3|4|5');
  assert.strictEqual(names(S.shift(w, 5, 1).list), names(w));
});

test('новый шаг не разрывает группу, дорожка запоминается', () => {
  const l = S.setGo(five(), 2, 'with').list;
  const r = S.insert(l, 1, ink('6'));
  assert.deepStrictEqual([names(r.list), r.k], ['|1+2|6|3|4|5', 3]);
  assert.strictEqual(names(S.insert(l, 0, ink('6')).list), '|6|1+2|3|4|5');
  l[1] = { ...l[1], lane: 4 };
  assert.deepStrictEqual(S.lanes(l, S.plan(l, 1, dur).items), { 1: 1, 2: 4 });
});
