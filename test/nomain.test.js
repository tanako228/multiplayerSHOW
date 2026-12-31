// Перенос прежнего «Основного» экрана в обычный «Зал» (screens.js: scNoMain)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'screens.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = (name) => { const i = src.indexOf('function ' + name + '('); return src.slice(i, src.indexOf('\n}\n', i) + 2); };

function run({ screens = [], scenes = [], set = {}, client = false, displays = [] }) {
  const lib = { screens, scenes };
  const settings = { outDisplay: 0, outDisplayKey: '', res: 'auto', ...set };
  let saved = 0;
  new Function('lib', 'settings', 'displays', 'window', 'saveLib', 'saveSettings', 'newId', 'displayMax', fn('scNewScreen') + fn('scNoMain') + 'scNoMain();')(
    lib, settings, displays, { wpIsClient: () => client }, () => saved++, () => {}, () => 'x', (d) => ({ W: d.pw, H: d.ph }));
  return { s: lib.screens, settings, saved };
}
const TV = 'TV|1920x1080@1920,0';
const out = { kind: 'display', display: 2, dkey: TV };

test('чистая установка: экранов нет и не появляется', () => {
  const r = run({});
  assert.deepEqual(r.s, []);
  assert.equal(r.saved, 0);
});
test('монитор зала был у «Основного» — обычный экран «Зал» с ним же', () => {
  const r = run({ screens: [{ id: 'main', name: 'Основной', outputs: [], theme: 't1' }], set: { outDisplay: 2, outDisplayKey: TV } });
  assert.equal(r.s.length, 1);
  assert.deepEqual([r.s[0].id, r.s[0].name, r.s[0].w, r.s[0].h, r.s[0].theme, r.s[0].sound, r.s[0].enabled], ['hall', 'Зал', 1920, 1080, 't1', true, false]);
  assert.deepEqual(r.s[0].outputs, [out]);
  assert.equal(r.settings.outDisplay, 0);
});
test('«Основной» не нужен: без монитора или монитор уже у своего экрана', () => {
  const own = { id: 'e2', name: 'Свой', outputs: [out] };
  assert.deepEqual(run({ screens: [{ id: 'main', outputs: [] }, own] }).s, [own]);
  assert.deepEqual(run({ screens: [{ id: 'main', outputs: [], theme: 't1', layers: ['a'] }, own] }).s, [own]); // свой вид без монитора — пустой «Зал» не нужен
  assert.deepEqual(run({ screens: [{ id: 'main', outputs: [] }, own], set: { outDisplay: 2, outDisplayKey: TV } }).s, [own]);
});
test('второй компьютер: «Зал» пришёл из облака, монитор берётся свой, экран не раздваивается', () => {
  const r = run({ screens: [{ id: 'hall', name: 'Зал', w: 1920, h: 1080, outputs: [] }], set: { outDisplay: 2, outDisplayKey: TV } });
  assert.equal(r.s.length, 1);
  assert.deepEqual(r.s[0].outputs, [out]);
});
test('управляем другим компьютером: свой монитор в чужие экраны не попадает', () => {
  const r = run({ screens: [], set: { outDisplay: 2, outDisplayKey: TV }, client: true });
  assert.deepEqual(r.s, []);
  assert.equal(r.settings.outDisplay, 2);
});
