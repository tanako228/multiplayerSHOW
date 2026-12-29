// Язык песни на телефоне группы (app/songlang.js)
const test = require('node:test');
const assert = require('node:assert');
const S = require('../app/songlang.js');

test('выбор языка: первый, второй, оба; второго нет — первый', () => {
  const two = [{ text: 'a', text2: 'b' }, { text: 'c' }];
  assert.deepStrictEqual([null, 1, 2, 'b'].map((w) => S.pick(two, w)), [1, 1, 2, 'b']);
  assert.deepStrictEqual([2, 'b'].map((w) => S.pick([{ text: 'a' }], w)), [1, 1]);
});
test('аккорд переходит на тот же слог', () => {
  assert.strictEqual(S.chordAt('Велик наш Бог', 0, 'Suur on me Jumal'), 0);
  const at = S.chordAt('Велик наш Бог', 10, 'Suur on me Jumal');
  assert.ok(at > 7 && at < 14, String(at));
  assert.strictEqual(S.chordAt('Бог', 3, 'God'), 3);
});
