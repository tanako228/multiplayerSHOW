const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const dd = require('../datadir');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mps-dd-'));

test('первый запуск — сразу новая папка', () => {
  const root = tmp();
  const r = dd.resolve(root);
  assert.equal(r.dir, path.join(root, 'MP Show'));
  assert.equal(r.migrated, false);
});

test('старая папка переносится, пути в JSON переписываются, остаётся ссылка', () => {
  const root = tmp();
  const old = path.join(root, 'church-presenter');
  fs.mkdirSync(path.join(old, 'media'), { recursive: true });
  fs.mkdirSync(path.join(old, 'profiles', 'abc'), { recursive: true });
  fs.writeFileSync(path.join(old, 'media', 'a b.jpg'), 'x');
  const f = path.join(old, 'media', 'a b.jpg');
  const lib = { items: [{ path: f, url: pathToFileURL(f).href, other: 'C:\\church-presenter-не-наше' }] };
  fs.writeFileSync(path.join(old, 'library.json'), JSON.stringify(lib));
  fs.writeFileSync(path.join(old, 'profiles', 'abc', 'settings-backup.json'), JSON.stringify({ 'cp.settings': JSON.stringify({ bg: f }) }));

  const r = dd.resolve(root);
  const nw = path.join(root, 'MP Show');
  assert.equal(r.dir, nw);
  assert.equal(r.migrated, true);
  assert.ok(fs.existsSync(path.join(nw, 'media', 'a b.jpg')));
  const nf = path.join(nw, 'media', 'a b.jpg');
  const got = JSON.parse(fs.readFileSync(path.join(nw, 'library.json'), 'utf8'));
  assert.equal(got.items[0].path, nf);
  assert.equal(got.items[0].url, pathToFileURL(nf).href);
  assert.equal(got.items[0].other, 'C:\\church-presenter-не-наше');
  const ls = JSON.parse(fs.readFileSync(path.join(nw, 'profiles', 'abc', 'settings-backup.json'), 'utf8'));
  assert.equal(JSON.parse(ls['cp.settings']).bg, nf);
  // старые пути работают через ссылку
  assert.ok(fs.existsSync(f));
  // второй запуск: ничего не переносится
  const r2 = dd.resolve(root);
  assert.equal(r2.dir, nw);
  assert.equal(r2.migrated, false);
});

test('новая уже есть — старую настоящую папку не трогаем', () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'MP Show'));
  fs.mkdirSync(path.join(root, 'church-presenter'));
  fs.writeFileSync(path.join(root, 'church-presenter', 'library.json'), '{}');
  const r = dd.resolve(root);
  assert.equal(r.dir, path.join(root, 'MP Show'));
  assert.ok(fs.existsSync(path.join(root, 'church-presenter', 'library.json')));
});
