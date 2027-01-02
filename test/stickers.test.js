// Стикеры и иконки (stickers.js): разметка каждой картинки — правильный XML без внешних адресов
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { xml } = require('../pptx.js');

test('стикеры, эмодзи и иконки', () => {
  const el = { addEventListener() {} };
  const ctx = vm.createContext({ document: { documentElement: { classList: { contains: () => false } }, addEventListener() {}, createElement: () => ({ style: {} }) }, $: () => el, window: {}, console, MutationObserver: function () { this.observe = () => {}; } });
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  vm.runInContext('const Icons = { tile: (a, b, g) => `<svg viewBox="0 0 24 24">${g.replace(/\\{d\\}/g, b)}</svg>`, svg: () => "", el: () => null };' + read('iconlib.js') + ';' + read('stickers.js') + ';this.S = Stickers; this.L = IconLib;', ctx);
  const { S, L } = ctx;
  assert.ok(S.LIST.length >= 30 && new Set(S.LIST.map((x) => x[0])).size === S.LIST.length);
  const ok = (s, name) => { assert.ok(!/NaN|undefined/.test(s), name); assert.ok(!/(href|src)=/.test(s), name); assert.equal((s.match(/<g[\s>]/g) || []).length, (s.match(/<\/g>/g) || []).length, name); assert.ok(xml(`<a>${s}</a>`), name); };
  for (const [, name, words, mark, css] of S.LIST) { assert.ok(name && words); ok(mark, name); assert.ok(!/url\(/.test(css || ''), name); }
  for (const [, , l] of L.GROUPS) for (const [g, name] of l) for (const k of ['flat', 'tile']) ok(S.iconSvg({ g, k, c: k === 'flat' ? '#ff0000' : '' }), name);
  assert.ok(S.EMOJI.every(([e, n]) => e && n));
});
