// Песни на двух языках (songs.js): части второго языка, слайды, правка на слайде, файл
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = vm.createContext({ console });
const cut = src('songs.js').split('/* ===== Типы частей песни')[0];
vm.runInContext(src('slides.js') + ';\n' + cut + ';this.S = Songs;', ctx);
const S = ctx.S;
const j = (x) => JSON.parse(JSON.stringify(x));
const T1 = '[Куплет 1]\nраз\n\nдва\n\n[Припев]\nтри\n\n[Куплет 2]\nчетыре\n\n[Припев]';

test('перевод без обозначений получает части первого языка', () => {
  assert.equal(S.alignText2(T1, 'one\n\ntwo\n\nthree\n\nfour'), '[Куплет 1]\none\n\ntwo\n\n[Припев]\nthree\n\n[Куплет 2]\nfour');
  assert.equal(S.alignText2(T1, '[Припев]\nthree'), '[Припев]\nthree');
});
test('слайды несут второй язык, повтор припева тоже', () => {
  const song = { text: T1, text2: S.alignText2(T1, 'one\n\ntwo\n\nthree\n\nfour'), view2: 'cols', arrangements: [], arr: '' };
  const sl = S.build(song);
  assert.deepEqual(j(sl.map((s) => [s.text, s.text2])), [['раз', 'one'], ['два', 'two'], ['три', 'three'], ['четыре', 'four'], ['три', 'three']]);
  assert.equal(sl[0].view2, 'cols');
  assert.equal(S.check2(S.parse(song.text), song.text2).length, 0);
});
test('нет перевода у части — слайд на одном языке и предупреждение', () => {
  const song = { text: T1, text2: '[Припев]\nthree', arrangements: [], arr: '' };
  assert.equal(S.build(song)[0].text2, undefined);
  assert.equal(S.check2(S.parse(T1), song.text2).length, 2);
});
test('правка второго языка на слайде уходит в песню и в повторы', () => {
  const item = { song: { text: T1, text2: '[Припев]\nthree', arrangements: [], arr: '' } };
  item.slides = S.build(item.song);
  item.slides[2].text2 = 'THREE';
  assert.equal(S.absorb(item), 'text');
  assert.equal(item.song.text2, '[Припев]\nTHREE');
  assert.equal(item.slides[4].text2, 'THREE');
  assert.equal(item.song.text, T1);
});
test('файл TXT и JSON: туда и обратно', () => {
  const song = { text: T1, text2: '[Припев]\nthree', view2: 'lines', arrangements: [], arr: '' };
  const back = S.fromText(S.toText({ name: 'Песня', song }))[0].song;
  assert.equal(back.text, T1);
  assert.equal(back.text2, song.text2);
  assert.equal(S.fromJson(j(S.toJson([{ name: 'П', song }])))[0].song.view2, 'lines');
});
