// HTML на слайд: соседние файлы вкладываются внутрь, посторонние — нет (htmlpack.js)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pack } = require('../htmlpack.js');

test('стили, картинки и скрипты рядом — внутрь; чужие файлы и интернет не трогаем', () => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'mps-html-'));
  const dir = path.join(top, 'page');
  fs.mkdirSync(path.join(dir, 'img'), { recursive: true });
  fs.writeFileSync(path.join(top, 'secret.json'), '{"секрет":1}');
  fs.writeFileSync(path.join(dir, 'img', 'a.png'), 'PNGDATA');
  fs.writeFileSync(path.join(dir, 's.css'), 'body{background:url(img/a.png)}');
  fs.writeFileSync(path.join(dir, 'x.js'), 'let a = 1 < 2;');
  fs.writeFileSync(path.join(dir, 'p.html'), '<html><head><link rel="stylesheet" href="s.css"></head><body><img src="img/a.png"><img src="../secret.json"><img src="https://site.ee/a.png"><a href="x.js">x</a><script src="x.js"></script></body></html>');
  const r = pack(path.join(dir, 'p.html'));
  const b64 = Buffer.from('PNGDATA').toString('base64');
  assert.equal(r.html.split(b64).length - 1, 2); // картинка и фон из стиля
  assert.ok(!r.html.includes('<link'));
  assert.match(r.html, /<meta charset="utf-8">/);
  assert.match(r.html, /<script src="data:text\/javascript;base64,/);
  assert.match(r.html, /src="\.\.\/secret\.json"/); // из папки выше не берём
  assert.match(r.html, /src="https:\/\/site\.ee\/a\.png"/);
  assert.match(r.html, /<a href="x\.js">/);
  assert.deepEqual(r.miss, ['../secret.json']);
  fs.rmSync(top, { recursive: true, force: true });
});
