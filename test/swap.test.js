'use strict';
// Обмен песнями между компьютерами через телефон: app/songkey.js и teamapi.js (/songs/import)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const K = require('../app/songkey');

const T = 'Великий Бог, когда на мир смотрю я,\nНа всё, что Ты создал рукой Творца';
const sl = (id, part, text) => ({ id, part, occ: 1, pi: 0, text });

test('та же песня: разметка частей, знаки, регистр и ё не мешают', () => {
  const a = { name: '12. Великий Бог', text: '[Куплет 1]\n' + T };
  const b = { name: 'Великий Бог!', text: '[Verse 1]\n' + T.toUpperCase().replace(/Ё/g, 'Е').replace(/,/g, '') };
  assert.strictEqual(K.key(a), K.key(b));
  assert.strictEqual(K.name(a.name), K.name(b.name));
  assert.notStrictEqual(K.key({ name: 'А', text: 'Аллилуйя' }), K.key({ name: 'Б', text: 'Аллилуйя' })); // короткий текст — вместе с названием
});

test('сравнение: новые, другой текст, уже есть', () => {
  const have = [{ id: 'h1', name: 'Одна', text: T }, { id: 'h2', name: 'Две', text: T + ' второй вариант' }];
  const r = K.compare([{ id: 'x1', name: 'Одна (дом)', text: T }, { id: 'x2', name: 'Две', text: 'Совсем другой текст этой песни, длинный-предлинный' }, { id: 'x3', name: 'Три', text: 'Третья песня, которой нигде больше нет, и её надо перенести' }, { id: 'h2', name: 'q', text: 'q' }], have);
  assert.deepStrictEqual(r.fresh.map((s) => s.id), ['x3']);
  assert.deepStrictEqual(r.other.map((s) => s.id), ['x2']);
});

test('пометки переходят на слайды той же песни; новее побеждает; удаление — тоже', () => {
  const map = K.slideMap([sl('a1', 'Куплет 1', 'раз два'), sl('a2', 'Припев', 'три')], [sl('b9', 'Припев', 'Три!'), sl('b1', 'Куплет 1', 'Раз, два')]);
  assert.strictEqual(map.get('a1'), 'b1');
  assert.strictEqual(map.get('a2'), 'b9');
  const A = { rec: { id: 'A', strokes: [{ k: 'ink', a: { s: 'a1', w: 1 }, p: [] }], note: 'тише', at: 10 }, at: 10 };
  const o = { map, id: 'B', link: 'A', now: 99 };
  const r = K.carry('marks', A, null, { ...o, lk: false }).rec;
  assert.deepStrictEqual([r.id, r.strokes[0].a.s, r.at, r.lk], ['B', 'b1', 10, 'A']);
  assert.strictEqual(K.carry('marks', A, { rec: r, at: 10 }, { ...o, lk: true }), null);           // уже перенесено
  assert.strictEqual(K.carry('marks', A, { rec: r, at: 20 }, { ...o, lk: true }), null);           // там новее
  assert.deepStrictEqual(K.carry('marks', { rec: null, at: 30 }, { rec: r, at: 20 }, { ...o, lk: true }), { del: 30 });
  assert.strictEqual(K.carry('marks', { rec: null, at: 30 }, { rec: r, at: 20 }, { ...o, lk: false }), null);
  // Были свои пометки и там и там — остаются все
  const both = K.carry('marks', A, { rec: { id: 'B', strokes: [{ k: 'pen', a: { s: 'b1', w: 2 }, p: [] }], note: 'громче', at: 50 }, at: 50 }, { ...o, lk: false }).rec;
  assert.strictEqual(both.strokes.length, 2);
  assert.strictEqual(both.note, 'громче\nтише');
  assert.strictEqual(both.at, 99);
  assert.strictEqual(K.carry('mine', { rec: { parts: {} }, at: 9 }, { rec: { parts: {} }, at: 1 }, { ...o, lk: false }), null);
});

test('сервер: /songs/import — право, пропуск уже имеющихся, номера прежние', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mps-swap-'));
  const lib = { items: { s1: { id: 's1', kind: 'song', name: 'Одна', song: { text: T, text2: '[Куплет 1]\nTwo' }, slides: [] } }, libraries: [{ id: 'l1', name: 'Общая', items: ['s1'] }], playlists: [] };
  fs.writeFileSync(path.join(dir, 'library.json'), JSON.stringify(lib));
  const api = require('../teamapi');
  let got = null;
  api.init({ dir, libFile: path.join(dir, 'library.json'), ver: 't', name: () => 'Церковь', on: () => true, notify() {}, cmd() {},
    songs: async (c) => { got = c; return { ids: c.songs.map((s) => s.id) }; }, store: {
      read: () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'team.json'), 'utf8')); } catch { return {}; } },
      write: (j) => fs.writeFileSync(path.join(dir, 'team.json'), JSON.stringify(j)) } });
  const srv = http.createServer((q, r) => api.handle(q, r, new URL(q.url, 'http://x')));
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const call = (p, body, tok) => fetch(`http://127.0.0.1:${srv.address().port}/api/v1${p}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (r) => ({ code: r.status, j: await r.json() }));
  try {
    const a = await call('/join', { name: 'Тест', pw: 'test-only', did: 'aaaaaaaaaa' });
    assert.strictEqual(a.j.me.server.pc, 'Церковь');
    const tok = a.j.token;
    const ch = await call('/songs/changes?since=0', null, tok);
    assert.strictEqual(ch.j.songs[0].text2, '[Куплет 1]\nTwo');
    const N = { id: 'mabc12', name: 'Новая', text: '[Куплет 1]\nТретья песня, которой нигде больше нет, и её надо перенести', ln: 'Дом', slides: [{ id: 'zabc12', part: 'Куплет 1', occ: 1, pi: 0 }] };
    assert.strictEqual((await call('/songs/import', { songs: [N] }, tok)).code, 403);
    await api.act({ act: 'person', id: a.j.me.person.id, chd: true });
    const r = await call('/songs/import', { songs: [N, { ...N, id: 'other1' }, { id: 'xx1234', name: 'Одна 2', text: T }, { id: '__proto__', name: 'x', text: 'y' }] }, tok);
    assert.strictEqual(r.code, 200, JSON.stringify(r.j));
    assert.deepStrictEqual(r.j.added, ['mabc12']);
    assert.deepStrictEqual(r.j.same, ['other1', 'xx1234']);
    assert.deepStrictEqual(r.j.bad, ['__proto__']);
    assert.strictEqual(got.songs[0].slides[0].id, 'zabc12');
  } finally { srv.close(); api.shutdown(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('сервер: доступ только к сетлистам и предложенные песни', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mps-offer-'));
  const song = (id, t) => ({ id, kind: 'song', name: 'Песня ' + id, song: { text: t }, slides: [] });
  const items = { s1: song('s1', T), s2: song('s2', T + ' второй вариант'), s3: song('s3', T + ' третий вариант') };
  const pl = (id, item) => ({ id, name: id, team: { date: '' }, entries: [{ eid: 'e' + id, item }] });
  fs.writeFileSync(path.join(dir, 'library.json'), JSON.stringify({ items, libraries: [{ id: 'l1', name: 'Общая', items: ['s1', 's2', 's3'] }], playlists: [pl('p1', 's1'), pl('p2', 's2')] }));
  const api = require('../teamapi');
  let got = null;
  let file = {};
  api.init({ dir, libFile: path.join(dir, 'library.json'), ver: 't', name: () => 'Церковь', on: () => true, notify() {}, cmd() {},
    songs: async (c) => { got = c; return { ids: c.songs.map((s) => s.id) }; }, store: { read: () => file, write: (j) => { file = JSON.parse(JSON.stringify(j)); } } });
  const srv = http.createServer((q, r) => api.handle(q, r, new URL(q.url, 'http://x')));
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  let tok = '';
  const call = (p, body) => fetch(`http://127.0.0.1:${srv.address().port}/api/v1${p}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (r) => ({ code: r.status, j: await r.json() }));
  const ids = async () => (await call('/songs/changes?since=0')).j.songs.map((s) => s.id).sort();
  try {
    await api.act({ act: 'accNew', acc: 'sets' });
    const a = (await call('/join', { guest: true, name: 'Гость', did: 'bbbbbbbbbb' })).j;
    tok = a.token;
    assert.deepStrictEqual(await ids(), ['s1', 's2']); // новый человек — только сетлисты
    const id = a.me.person.id;
    const before = (await call('/me')).j;
    assert.strictEqual(before.limited, true);
    await api.act({ act: 'person', id, acc: { sets: ['p2'] }, chd: true });
    assert.deepStrictEqual(await ids(), ['s2']);
    assert.strictEqual((await call(`/songs/changes?since=${before.seq}&lib=${before.lib}`)).j.reset, true); // набор поменялся — телефон начинает с нуля
    assert.strictEqual((await call('/songs/chords', { id: 's1', chords: 'C' })).code, 404);
    await api.act({ act: 'person', id, acc: null });
    assert.deepStrictEqual(await ids(), ['s1', 's2', 's3']);

    // Гость предлагает песни: ничего не попадает в библиотеку, пока оператор не добавит
    const N = { id: 'mabc12', name: 'Новая', text: 'Третья песня, которой нигде больше нет, и её надо перенести', lns: ['Дом', 'Хор'] };
    const oid = 'of-test-0001';
    assert.strictEqual((await call('/songs/offer', { oid, pc: 'Дом', sid: 'abcdef123456', songs: [N, { id: 'x12345', name: 'Та же', text: T, lns: ['Дом'] }] })).j.n, 2);
    assert.strictEqual(api.state().offers.length, 0); // ещё не всё пришло
    assert.strictEqual((await call('/songs/offer/sheet', { oid, id: 'mabc12', f: 'a.png', name: 'Лист', data: Buffer.alloc(200, 1).toString('base64') })).j.ok, true);
    await call('/songs/offer/done', { oid });
    const [o] = api.state().offers;
    assert.deepStrictEqual([o.n, o.pc, got], [2, 'Дом', null]);
    const info = await api.act({ act: 'offer', id: o.id });
    assert.deepStrictEqual(info.songs.map((s) => [s.id, s.same, s.sheets]), [['mabc12', '', 1], ['x12345', 'Песня s1', 0]]);
    const r = await api.act({ act: 'offerTake', id: o.id, ids: ['mabc12', 'x12345'], mode: 'theirs' });
    assert.deepStrictEqual([r.n, r.have, r.left], [1, 1, 0]);
    assert.strictEqual(got.songs[0].sheets[0].buf.length, 200);
    assert.deepStrictEqual(got.have, [{ id: 's1', lns: ['Дом'] }]);
    assert.strictEqual(api.state().offers.length, 0);
    assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'team-offers')), []);
    await api.act({ act: 'offerOn', on: false });
    assert.strictEqual((await call('/songs/offer', { oid: 'of-test-0002', songs: [N] })).code, 403);
  } finally { srv.close(); api.shutdown(); fs.rmSync(dir, { recursive: true, force: true }); }
});
