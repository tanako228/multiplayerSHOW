// Объединение слайдов (slidemerge.js, songs.js: join) и правки, которые не должны откатываться
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = vm.createContext({ console });
vm.runInContext(src('slides.js') + ';\n' + src('songs.js').split('/* ===== Типы частей песни')[0] + ';\n' + src('slidemerge.js') + ';this.S = Songs; this.M = SlideMerge;', ctx);
const { S, M } = ctx;
const j = (x) => JSON.parse(JSON.stringify(x));
const verse = (n, t, ref = `Иоанна 1:${n}`) => ({ id: 'v' + n, k: 'bible', label: String(n), ref, verses: [{ n: parseInt(n, 10), t }], translation: 'Син', trs: [{ ref, translation: 'Син', verses: [{ n: parseInt(n, 10), t }] }, { ref: `John 1:${n}`, translation: 'KJV', verses: [{ n: parseInt(n, 10), t: 'en ' + t }] }] });

test('место Писания: разбор и сборка', () => {
  assert.deepEqual(j(M.parseRef('1 Петра 3:5-7, 9; 4:1')), { book: '1 Петра', vs: [[3, 5], [3, 6], [3, 7], [3, 9], [4, 1]] });
  assert.equal(M.makeRef('1 Петра', [[4, 1], [3, 5], [3, 6], [3, 9]]), '1 Петра 3:5-6, 9; 4:1');
  assert.equal(M.parseRef('Свой текст'), null);
  assert.equal(M.joinRefs('Иоанна 1:1', 'Марка 1:1'), 'Иоанна 1:1; Марка 1:1');
});
test('стихи — на одном слайде во всех переводах, id и вид первого', () => {
  const item = { slides: [verse('1', 'а'), verse('2', 'б'), verse('3', 'в')] };
  item.slides[0].look = { id: 'L' };
  const base = M.merge(item, item.slides.slice(0, 2));
  assert.deepEqual(j(item.slides.map((s) => [s.id, s.ref, s.label])), [['v1', 'Иоанна 1:1-2', '1-2'], ['v3', 'Иоанна 1:3', '3']]);
  assert.deepEqual(j(base.verses), [{ n: 1, t: 'а' }, { n: 2, t: 'б' }]);
  assert.deepEqual(j(base.trs.map((t) => [t.ref, t.verses.length])), [['Иоанна 1:1-2', 2], ['John 1:1-2', 2]]);
  assert.equal(base.look.id, 'L');
  M.trim(base, (c, v) => v !== 2);
  assert.deepEqual(j([base.ref, base.label, base.verses, base.trs[1].ref]), ['Иоанна 1:1', '1', [{ n: 1, t: 'а' }], 'John 1:1']);
});
test('части одного стиха — снова один стих', () => {
  const item = { slides: [verse('7A', 'раз'), verse('7B', 'два')] };
  const b = M.merge(item, item.slides);
  assert.deepEqual(j([b.ref, b.verses]), ['Иоанна 1:7', [{ n: 7, t: 'раз два' }]]);
});
test('слайды разного вида не объединяются', () => {
  const item = { slides: [verse('1', 'а'), { id: 't', k: 'text', text: 'x' }] };
  assert.equal(M.merge(item, item.slides), null);
  assert.equal(item.slides.length, 2);
});
const T = '[Куплет 1]\nраз\n\nдва\n\nтри\n\n[Припев]\nла\n\n[Куплет 1]';
const songItem = (more) => { const song = { text: T, arrangements: [], arr: '', ...more }; return { song, slides: S.build(song) }; };
test('песня: слайды одной части — и в тексте песни, и в повторе; id остальных целы', () => {
  const item = songItem({ text2: '[Куплет 1]\none\n\ntwo\n\nthree' });
  const third = item.slides[2].id;
  item.slides[2].notes = 'заметка';
  M.merge(item, item.slides.slice(0, 2));
  assert.deepEqual(j(item.slides.map((s) => s.text)), ['раз\nдва', 'три', 'ла', 'раз\nдва', 'три']);
  assert.deepEqual(j([item.slides[0].text2, item.slides[1].text2, item.slides[1].id === third, item.slides[1].notes]), ['one\ntwo', 'three', true, 'заметка']);
  assert.equal(S.absorb(item), '');
  assert.ok(!item.song.loose);
});
test('песня: слайды из разных частей — только на слайдах, текст песни цел', () => {
  const item = songItem();
  M.merge(item, item.slides.slice(2, 4));
  assert.equal(S.absorb(item), 'loose');
  assert.deepEqual(j(item.slides.map((s) => s.text)), ['раз', 'два', 'три\nла', 'раз', 'два', 'три']);
  assert.equal(item.song.text, T);
});
test('песня: убранный со слайда текст не возвращается при следующей правке', () => {
  const item = songItem();
  item.slides[1].text = '';
  S.absorb(item);
  item.slides[0].text = 'раз\nдва';
  S.absorb(item);
  assert.equal(item.slides[1].text, '');
  assert.equal(item.slides[0].text, 'раз\nдва');
});
