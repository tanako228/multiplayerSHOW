// PPTX → редактируемые слайды (pptx.js). fixtures/slides.pptx сделан в PowerPoint: титул, список по щелчкам, фото с фигурами, таблица, скрытый слайд
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { parse, xml, color } = require('../pptx.js');

const saved = [];
const { slides } = parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'slides.pptx')), { save: (name, data) => { saved.push([name, data.length]); return { url: 'u/' + name, path: 'p/' + name }; } });
const texts = (s) => s.objs.filter((o) => o.kind === 'text');

test('слайды, названия, фон', () => {
  assert.deepEqual(slides.map((s) => s.name), ['Добро пожаловать в церковь', 'План проповеди', 'Иоанна 3:16', 'Расписание', 'Скрытый слайд']);
  assert.deepEqual(slides[0].bg, { type: 'color', color: '#142346' });
  assert.deepEqual([slides[4].hidden, slides[4].bg.type, slides[4].bg.a, slides[4].bg.b], [true, 'gradient', '#fac878', '#5a1e3c']);
});

test('текст: размер и место из макета, цвет, жирный внутри абзаца, маркеры', () => {
  const [t, sub] = texts(slides[0]);
  assert.deepEqual([t.align, t.size, t.tfill.color], ['center', 11.111, '#ffdc82']); // 60 пт из 540
  assert.equal(sub.text, 'Воскресное служение\nНачало в 11:00');
  assert.equal(texts(slides[1])[1].text, '•\u00a0<b>Вера</b> без дел мертва');
});

test('анимации: по щелчку, «вместе с предыдущим», по абзацам', () => {
  const a = (o) => [o.anim.in.type, o.anim.in.trigger, o.anim.in.order];
  assert.deepEqual(texts(slides[0]).map(a), [['fade', 'cmd', 1], ['fly', 'cmd', 2]]);
  assert.deepEqual(texts(slides[1]).slice(1).map(a), [['wipe', 'cmd', 1], ['wipe', 'cmd', 2], ['wipe', 'cmd', 2]]);
  const poly = slides[2].objs.find((o) => o.kind === 'poly'), round = slides[2].objs.find((o) => o.kind === 'ellipse');
  assert.deepEqual([a(poly)[2], a(round)[2]], [1, 1]);
});

test('фото, фигуры, линия со стрелкой', () => {
  const o = slides[2].objs;
  assert.deepEqual([o[0].kind, o[0].x, o[0].w, o[0].h], ['image', 0, 100, 100]);
  assert.equal(saved.length, 1);
  const box = o.find((x) => x.text === 'Иоанна 3:16');
  assert.deepEqual([box.fill.color, box.weight, box.radius > 0], ['#a02832', 700, true]);
  assert.deepEqual([o.find((x) => x.kind === 'poly').rot, o.filter((x) => x.kind === 'arrow').length], [20, 1]);
});

test('всё перенеслось, картинкой не остался ни один слайд', () => {
  assert.deepEqual(slides.map((s) => s.hard), [[], [], [], [], []]);
});

const file = (n) => parse(fs.readFileSync(path.join(__dirname, 'fixtures', n)), { save: (x) => ({ url: x, path: x }) }).slides;
const hard = file('hard.pptx');
const ch = file('charts.pptx');

test('таблица: ячейки с местом, заголовок из стиля таблицы', () => {
  const cells = hard[2].objs.filter((o) => o.tb);
  assert.equal(cells.length, 12);
  assert.equal(new Set(cells.map((o) => o.group)).size, 1);
  assert.deepEqual([cells[0].text, cells[0].tb, cells[0].fill.color, cells[0].weight, cells[0].tfill.color], ['День', { r: 0, c: 0 }, '#156082', 700, '#ffffff']);
  assert.deepEqual([cells[11].text, cells[11].tb], ['Молодёжь', { r: 3, c: 2 }]);
});

test('фигуры с кривыми, слова другого цвета и размера', () => {
  assert.deepEqual(hard[0].hard, []);
  assert.equal(hard[0].objs.length, 35);
  assert.equal(hard[0].objs.find((o) => o.shape === 'donut').rings.length, 2);
  assert.equal(hard[1].objs[0].text, 'Бог есть <c=#dc1e28><b>любовь</b></c> и <s=1.5>свет</s>');
});

test('исчезновение, выделение, траектория — в одном счёте шагов', () => {
  const a = anim.objs.map((o) => o.anim || {});
  assert.deepEqual(a.flatMap((x) => [x.in && ['in', x.in.type, x.in.order], ...(x.more || []).map((m) => ['more', m.type, m.order]), x.out && ['out', x.out.type, x.out.trigger, x.out.order]].filter(Boolean)),
    [['in', 'fade', 1], ['more', 'turn', 2], ['more', 'grow', 3], ['more', 'path', 4], ['out', 'fade', 'cmd', 5]]);
  const p = a.flatMap((x) => x.more || []).find((m) => m.type === 'path');
  assert.ok(p.pts.length >= 1 && p.pts.every((q) => q.length === 2));
});
const anim = file('anim.pptx')[0];

test('SmartArt и диаграммы — фигурами', () => {
  assert.ok(ch.every((s) => !s.hard.length && s.objs.length));
  assert.ok(ch[0].objs.some((o) => o.text === 'Надежда'));
  const Chart = require('../chart.js');
  const c = ch[2].objs.find((o) => o.kind === 'chart').chart;
  assert.deepEqual([c.type, c.cats.length, c.series.map((s) => s.name), c.series[0].vals], ['col', 4, ['Series 1', 'Series 2', 'Series 3'], [4.3, 2.5, 3.5, 4.5]]);
  const bars = Chart.draw({ ...c, legend: '' }, 100, 60).filter((p) => p.t === 'rect');
  assert.equal(bars.length, 12); // 3 ряда × 4 категории, высота — по числу
  assert.ok(Math.abs(bars[0].h / bars[1].h - 4.3 / 2.5) < 0.02);
  assert.deepEqual(ch.slice(2).map((s) => s.objs.find((o) => o.kind === 'chart').chart.type), ['col', 'line', 'donut', 'area', 'bar', 'pie', 'col', 'bar', 'area']);
});

test('слайд 16:9 на экране 4:3 — по центру, с полями сверху и снизу', () => {
  const r = parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'slides.pptx')), { save: (n) => ({ url: n, path: n }), ratio: 4 / 3 });
  const im = r.slides[2].objs[0];
  assert.deepEqual([im.x, im.y, im.w, im.h], [0, 12.5, 100, 75]);
});

test('XML и цвета; не презентация — понятная ошибка', () => {
  const d = xml('<?xml version="1.0"?><a:r x="1 &amp; 2"><a:t>А &lt;б&gt;</a:t><b/></a:r>');
  assert.deepEqual([d.c[0].a.x, d.c[0].c[0].t, d.c[0].c.length], ['1 & 2', 'А <б>', 2]);
  const c = xml('<a:solidFill><a:schemeClr val="accent1"><a:lumMod val="50000"/><a:alpha val="40000"/></a:schemeClr></a:solidFill>').c[0];
  assert.deepEqual(color(c, { clr: { accent1: 'ff0000' }, map: {} }), { color: '#800000', op: 0.4 });
  assert.throws(() => parse(Buffer.from('не архив'), { save() {} }), /архив/);
});

test('Формулы, индексы, EMF, встроенный Excel, точки, радар и пузырьки', () => {
  const s = parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'more.pptx')), { save: (n) => ({ url: n, path: n }), raster: true }).slides;
  assert.ok(s.every((x) => !x.hard.length), JSON.stringify(s.map((x) => x.hard)));
  const t = s[0].objs.filter((o) => o.kind === 'text').map((o) => o.text);
  assert.ok(t.includes('H₂O и E=mc²') && t.includes('x=(−b±√(b²−4ac))/(2a)'), t.join(' | '));
  assert.equal(s[0].objs.filter((o) => o.kind === 'image').length, 2); // EMF и картинка таблицы Excel
  assert.deepEqual(s[0].objs.flatMap((o) => (o.anim && o.anim.more) || []).map((m) => m.type + ':' + m.on), ['color:fill', 'color:text']);
  const c = s.slice(1).map((x) => x.objs[0].chart);
  assert.deepEqual(c.map((x) => x.type), ['scatter', 'radar', 'scatter']);
  assert.deepEqual([c[0].series[0].xs, c[2].series[0].sz], [[0.7, 1.8, 2.6], [10, 4, 8]]);
});

test('Сохранить в PPTX и прочитать обратно: текст, таблица, диаграмма, анимации', () => {
  const { build } = require('../pptxout.js');
  const Chart = require('../chart.js');
  const box = (x, y, w, h) => ({ x, y, w, h });
  const cell = (r, c, text) => ({ id: 'c' + r + c, kind: 'text', group: 'g', tb: { r, c }, text, size: 4, ...box(10 + c * 20, 50 + r * 10, 20, 10), fill: { type: 'color', color: '#dbe7ec', op: 1 } });
  const types = Chart.TYPES.map((x) => x[0]);
  const deck = { ratio: 16 / 9, slides: [
    { bg: { type: 'gradient', a: '#101820', b: '#aa7452', angle: 90 }, trans: { type: 'push', ms: 600 }, objs: [
      { kind: 'text', text: 'Бог есть <c=#ff0000>любовь</c> & <b>свет</b>\nвторая <s=1.5>строка</s>', size: 8, weight: 400, tfill: { type: 'color', color: '#ffffff', op: 1 }, align: 'left', ...box(10, 10, 60, 20), anim: { in: { type: 'fly', dir: 'left', ms: 700, trigger: 'cmd', order: 1 }, out: { type: 'fade', ms: 400, trigger: 'cmd', order: 3 }, more: [{ type: 'turn', deg: 180, ms: 900, trigger: 'cmd', order: 2 }] } },
      cell(0, 0, 'А'), cell(0, 1, 'Б'), cell(1, 0, 'В'), cell(1, 1, 'Г'),
      { kind: 'poly', rings: [[[0, 0], [1, 0], [0.5, 1]]], ...box(70, 10, 20, 20), fill: { type: 'color', color: '#00ff00', op: 0.5 } }] },
    ...types.map((type) => ({ bg: { type: 'color', color: '#ffffff' }, objs: [{ kind: 'chart', ...box(5, 5, 90, 90), chart: { ...Chart.SAMPLE, type } }] })),
  ] };
  const r = parse(build(deck, () => null).data, { save: (n) => ({ url: n, path: n }) }).slides;
  assert.equal(r.length, 1 + types.length);
  const o = r[0].objs;
  const t = o.find((x) => /любовь/.test(x.text || ''));
  assert.match(t.text, /<c=#ff0000>любовь<\/c>/);
  assert.match(t.text, /<b>свет<\/b>/);
  assert.ok(Math.abs(t.x - 10) < 0.1 && Math.abs(t.w - 60) < 0.1);
  assert.deepEqual([t.anim.in.type, t.anim.in.dir, t.anim.in.trigger, t.anim.out.trigger, t.anim.more[0].type, t.anim.more[0].deg], ['fly', 'left', 'cmd', 'cmd', 'turn', 180]);
  assert.deepEqual(o.filter((x) => x.tb).map((x) => x.text), ['А', 'Б', 'В', 'Г']);
  assert.equal(r[0].trans.type, 'push');
  assert.deepEqual(r.slice(1).map((s) => s.objs[0].chart.type), types);
  assert.deepEqual(r[1].objs[0].chart.series.map((s) => [s.name, s.vals, s.color]), Chart.SAMPLE.series.map((s) => [s.name, s.vals, s.color]));
  assert.deepEqual(r[1].objs[0].chart.cats, Chart.SAMPLE.cats);
});
