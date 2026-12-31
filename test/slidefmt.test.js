// Быстрое оформление (slidefmt.js): поправки поверх темы и удержание прежнего вида в зале
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const j = (x) => JSON.parse(JSON.stringify(x));
const theme = () => ({ id: 'T', name: 'Т', bg: { type: 'color', color: '#123456' }, objs: [
  { id: 'a', kind: 'text', bind: 'content', size: 10, max: 10, min: 1, fit: 'both', upper: false, case: '', tfill: { type: 'gradient', color: '#ffffff' }, tstroke: { w: 0 }, tshadow: { on: false } },
  { id: 'b', kind: 'text', bind: 'title', size: 4 }, { id: 'c', kind: 'rect' }] });
function make() {
  const ctx = vm.createContext({ console, addEventListener() {}, layerOn: {}, settings: {}, T: theme() });
  vm.runInContext(src('slides.js') + ';\n' + src('themes.js') + `;
    const Scene = { pickTpl: (c) => (c.style.tpls || [])[0] || null, bibleRoles: () => new Map() };
    const styleFor = () => ({ tpls: [T] });
    const contentOf = (item, slide) => ({ ...Slides.content(slide, styleFor(), { fmt: item.fmt, meta: {} }), sid: slide.id });
    const teMakeLook = (item, slide) => Themes.tpl({ objs: (slide.elements || []).map((e) => ({ kind: 'text', bind: 'static', text: e.text, size: e.size })) });
    ` + src('songs.js').split('/* ===== Типы частей песни')[0] + ';\n' + src('slidefmt.js') + ';this.F = SlideFmt; this.S = Songs; this.contentOf = contentOf; this.Slides = Slides;', ctx);
  return ctx;
}
const song = () => ({ id: 'i', slides: ['s1', 's2', 's3'].map((id) => ({ id, k: 'text', text: id })) });
const pairs = (item, ids) => item.slides.filter((s) => !ids || ids.includes(s.id)).map((slide) => ({ item, slide }));
const main = (x, item, i) => x.contentOf(item, item.slides[i]).style.tpls[0].objs[0];

test('размер одного слайда: тема цела, название и соседи не тронуты', () => {
  const x = make(), item = song();
  x.F.edit(pairs(item, ['s1']), 't', { size: 6 }, false);
  const o = x.contentOf(item, item.slides[0]).style.tpls[0].objs;
  assert.deepEqual([o[0].size, o[0].max, o[1].size], [6, 6, 4]);
  assert.equal(main(x, item, 1).size, 10);
  assert.equal(x.T.objs[0].size, 10);
});
test('вся песня: поправка у песни, свои поля слайда уступают, новые слайды такие же', () => {
  const x = make(), item = song();
  x.F.edit(pairs(item, ['s2']), 't', { size: 5, weight: 800 }, false);
  x.F.edit(pairs(item), 't', { size: 7 }, true);
  assert.deepEqual(j(item.fmt), { t: { size: 7 } });
  assert.deepEqual(j(item.slides.map((s) => s.fmt || null)), [null, { t: { weight: 800 } }, null]);
  item.slides.push({ id: 's4', k: 'text', text: 'x' });
  assert.equal(main(x, item, 3).size, 7);
  x.F.reset(pairs(item), true);
  assert.equal(main(x, item, 1).size, 10);
  assert.equal(main(x, item, 1).weight, undefined);
});
test('у слайдов разный размер — каждому на шаг от своего', () => {
  const x = make(), item = song();
  x.F.edit(pairs(item, ['s1']), 't', { size: 5 }, false);
  x.F.edit(pairs(item), 't', (o) => ({ size: o.size + 1 }), true);
  assert.deepEqual([0, 1, 2].map((i) => main(x, item, i).size), [6, 11, 11]);
});
test('цвет, регистр и контур', () => {
  const x = make(), item = song();
  x.F.edit(pairs(item, ['s1']), 't', { 'tfill.color': '#ff0000', case: 'upper', 'tstroke.w': 0.3 }, false);
  const o = main(x, item, 0);
  assert.deepEqual(j([o.tfill, o.upper, o.tstroke.w]), [{ type: 'color', color: '#ff0000' }, true, 0.3]);
});
test('зал: при пересборке слоёв — прежний вид, лента — новый; освободили — новый', () => {
  const x = make(), item = song();
  const slide = item.slides[0];
  const build = () => x.contentOf(item, slide);
  x.layerOn.main = { build, content: build() };
  const was = JSON.stringify(build());
  x.F.edit(pairs(item, ['s1']), 't', { size: 6 }, false);
  x.F.edit(pairs(item), 't', { size: 8 }, true);
  assert.equal(JSON.stringify(x.layerOn.main.build()), was);
  assert.equal(main(x, item, 0).size, 8);
  assert.deepEqual(j([item.fmt, slide.fmt || null]), [{ t: { size: 8 } }, null]);
  x.F.release(['s1']);
  assert.equal(x.layerOn.main.build().style.tpls[0].objs[0].size, 8);
});
test('свой вид слайда правится сам, прежний объект вида цел; у своего слайда блоки становятся видом', () => {
  const x = make(), item = song();
  const look = { id: 'L', objs: [{ id: 'q', kind: 'text', bind: 'content', size: 9 }] };
  item.slides[0].look = look;
  item.slides[1] = { id: 's2', k: 'custom', elements: [{ text: 'раз', size: 3 }, { text: 'два', size: 5 }] };
  x.F.edit(pairs(item), 't', (o) => ({ size: o.size + 1 }), false);
  assert.deepEqual([look.objs[0].size, item.slides[0].look.objs[0].size, item.slides[0].fmt], [9, 10, undefined]);
  assert.deepEqual(j([item.slides[1].elements, item.slides[1].look.objs.map((o) => [o.text, o.size])]), [[], [['раз', 4], ['два', 6]]]);
});
test('тема без шаблонов: два показа подряд дают одинаковое содержимое', () => {
  const x = make(), item = song();
  x.T = undefined;
  const c = { type: 'text', text: 'а', style: { bg: '#000000', color: '#ffffff', scale: 1 } };
  const a = x.F.dress(c, null, { t: { size: 5 } });
  assert.equal(JSON.stringify(a), JSON.stringify(x.F.dress(c, null, { t: { size: 5 } })));
  assert.deepEqual([a.style.tpls[0].bg.color, a.style.tpls[0].objs[0].size], ['#000000', 5]);
});
test('правка текста песни не стирает быстрое оформление', () => {
  const x = make();
  const s = { text: '[Куплет 1]\nраз\n\nдва', arrangements: [], arr: '' };
  const item = { song: s, slides: x.S.build(s) };
  item.slides[1].fmt = { t: { size: 5 } };
  item.slides[0].text = 'раз!';
  x.S.absorb(item);
  assert.deepEqual(j(item.slides.map((y) => y.fmt || null)), [null, { t: { size: 5 } }]);
});
test('остальные надписи темы: каждая сама по себе, пустые поля не предлагаются', () => {
  const x = make(), item = song();
  const c = { type: 'text', text: 'а', meta: { title: 'Песня', ccli: '' }, style: {} };
  const t = { objs: [{ id: 'a', kind: 'text', bind: 'content' }, { id: 'b', kind: 'text', bind: 'title' }, { id: 'c', kind: 'text', bind: 'ccli' }, { id: 'd', kind: 'text', bind: 'static', text: 'Гость' }, { id: 'e', kind: 'text', bind: 'timer' }] };
  assert.deepEqual([...x.F.roles(c, t)].map(([o, r]) => [o.id, r]), [['a', 't'], ['b', 'o:b'], ['d', 'o:d'], ['e', 'o:e']]);
  const d = x.F.dress({ ...c, style: { tpls: [t] } }, null, { 'o:b': { size: 3 } });
  assert.equal(d.style.tpls[0].objs[1].size, 3);
  assert.equal(item.fmt, undefined);
});
test('карта: карточка и подписи точек', () => {
  const M = require('../mapview.js');
  const map = M.normMap({ id: 'm', name: 'К', w: 100, h: 100, points: [{ id: 'p', name: 'Вифания', x: 0.5, y: 0.5 }] });
  const all = M.content(map, { layout: 'map' }), card = M.content(map, { point: 'p', layout: 'card' }), side = M.content(map, { point: 'p', layout: 'side' });
  assert.deepEqual([all, card, side].map((c) => Object.keys(M.texts(c))), [['n'], ['t'], ['t', 'n']]);
  const x = make();
  assert.equal(x.F.dress(all, null, null), all);
  assert.deepEqual(j(x.F.dress(side, { t: { size: 5 }, r: { size: 1 } }, { n: { size: 3 } }).fmt), { t: { size: 5 }, n: { size: 3 } });
});
