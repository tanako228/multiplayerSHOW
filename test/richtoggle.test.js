// Ж/К/Ч в тексте песни (richtext.js: toggleIn)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'richtext.js'), 'utf8') + ';this.R = RichText;', ctx);
const skip = (l) => /^\[[^\]]+\]$/.test(l.trim());
// «|» — границы выделения
function run(src, tag) {
  const a = src.indexOf('|');
  const b = src.lastIndexOf('|');
  const text = src.replace(/\|/g, '');
  const r = ctx.R.toggleIn(text, a, a === b ? a : b - 1, tag, skip);
  if (!r) return null;
  const out = text.slice(0, r.from) + r.ins + text.slice(r.to);
  return out.slice(0, r.a) + '|' + out.slice(r.a, r.b) + '|' + out.slice(r.b);
}
test('выделить, снять, слово под курсором', () => {
  assert.equal(run('Мир, |душа|, храни', 'b'), 'Мир, <b>|душа|</b>, храни');
  assert.equal(run('Мир, <b>|душа|</b>, храни', 'b'), 'Мир, |душа|, храни');
  assert.equal(run('Мир, ду|ша, храни', 'u'), 'Мир, <u>|душа|</u>, храни');
  assert.equal(run('Мир, | | храни', 'b'), null);
});
test('часть жирного слова — снять только с неё; два вида сразу', () => {
  assert.equal(run('<b>один |два| три</b>', 'b'), '<b>один </b>|два|<b> три</b>');
  assert.equal(run('<b>один |два| три</b>', 'i'), '<b>один <i>|два|</i> три</b>');
});
test('несколько строк и слайдов: обозначения частей и пустые строки не тронуты', () => {
  assert.equal(run('|[Куплет 1]\nраз\nдва\n\nтри|\n\n[Припев]\nла', 'b').replace(/\|/g, ''), '[Куплет 1]\n<b>раз</b>\n<b>два</b>\n\n<b>три</b>\n\n[Припев]\nла');
  assert.equal(run('<b>раз\n|два|</b>\n\nтри', 'b').replace(/\|/g, ''), '<b>раз</b>\nдва\n\nтри');
});
