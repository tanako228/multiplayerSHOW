// Удалённый режим: два окна оператора (A и B) правят одну библиотеку одновременно — libmerge.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../libmerge');

const clone = (x) => JSON.parse(JSON.stringify(x));

/* Окно — как playlist.js: держит lib, присылает lib:patch (изменённые презентации строками и шапку),
   принимает правки другого окна (lib:remote) и помнит номер последней (seen) */
function win(eng, who, lib) {
  const w = { lib: clone(lib), sent: null, seen: 0, inbox: [], fixes: 0 };
  w.save = () => {
    const items = {};
    const ids = Object.keys(w.lib.items);
    const full = !w.sent;
    const now = new Map(ids.map((id) => [id, JSON.stringify(w.lib.items[id])]));
    for (const [id, s] of now) if (full || w.sent.get(id) !== s) items[id] = s;
    const head = {};
    for (const k of Object.keys(w.lib)) if (k !== 'items') head[k] = w.lib[k];
    const r = eng.patch(who, { gen: who + '1', full, ids, items, head: JSON.stringify(head), seen: w.seen });
    if (r.resend) { w.sent = null; return w.save(); }
    w.sent = now;
    return r;
  };
  // Принять пришедшие правки (как libRemote: порядок списков — после элементов)
  w.take = () => {
    for (const m of w.inbox.splice(0)) {
      const ents = Object.entries(m.u).sort((a, b) => (a[0][0] === 'o') - (b[0][0] === 'o'));
      for (const [u, s] of ents) L.applyUnit(w.lib, u, s);
      if (m.v > w.seen) w.seen = m.v;
      if (m.fix) w.fixes++;
    }
  };
  return w;
}

function setup(lib) {
  let disk = clone(lib);
  const wins = {};
  const eng = L.create({
    load: () => clone(disk),
    write: (text) => { disk = JSON.parse(text); return { ok: true }; },
    send: (who, m) => wins[who].inbox.push(m),
  });
  eng.reset('A'); // окно A работало до подключения; B загрузило библиотеку после
  wins.A = win(eng, 'A', disk);
  eng.reset('B');
  wins.B = win(eng, 'B', disk);
  return { eng, A: wins.A, B: wins.B, disk: () => disk };
}

const base = () => ({
  items: { s1: { id: 's1', name: 'Песня 1' }, s2: { id: 's2', name: 'Песня 2' } },
  themes: [{ id: 't1', name: 'Тема 1', size: 40 }, { id: 't2', name: 'Тема 2', size: 50 }],
  playlists: [{ id: 'p1', items: ['s1'] }],
  themeFor: { song: 't1' },
  view: { kind: 'pl', id: 'p1' },
});

test('правки разных презентаций и тем с двух окон — обе в библиотеке, каждое окно видит чужую', () => {
  const { A, B, disk } = setup(base());
  A.lib.items.s1.name = 'Песня 1 (A)';
  B.lib.themes[1].size = 60; // B правит тему, пока A листает и правит песню
  A.save();
  B.save(); // B ещё не видел правку A — и не затирает её
  assert.equal(disk().items.s1.name, 'Песня 1 (A)');
  assert.equal(disk().themes[1].size, 60);
  A.take(); B.take();
  assert.equal(A.lib.themes[1].size, 60);
  assert.equal(B.lib.items.s1.name, 'Песня 1 (A)');
  // Дальше — ничего лишнего: правки не ходят туда-обратно
  A.save(); B.save();
  assert.equal(A.inbox.length + B.inbox.length, 0);
});

test('одно и то же поменяли оба — побеждает тот, кто раньше; позднее окно получает правильное назад', () => {
  const { A, B, disk } = setup(base());
  A.lib.themes[0].size = 70;
  B.lib.themes[0].size = 33;
  A.save(); // раньше
  const r = B.save();
  assert.equal(r.fixed, 1);
  assert.equal(disk().themes[0].size, 70);
  B.take();
  assert.equal(B.fixes, 1);
  assert.equal(B.lib.themes[0].size, 70, 'у B — как у A');
  A.take();
  assert.equal(A.lib.themes[0].size, 70);
  // После этого B правит ту же тему уже по-настоящему — проходит
  B.lib.themes[0].size = 80;
  B.save();
  assert.equal(disk().themes[0].size, 80);
  A.take();
  assert.equal(A.lib.themes[0].size, 80);
});

test('оба добавили по теме и по песне, один удалил — ничего не теряется и не воскресает', () => {
  const { A, B, disk } = setup(base());
  A.lib.themes.push({ id: 'tA', name: 'Новая A' });
  B.lib.themes.push({ id: 'tB', name: 'Новая B' });
  A.lib.items.s3 = { id: 's3', name: 'Новая песня A' };
  B.lib.items.s4 = { id: 's4', name: 'Новая песня B' };
  B.lib.playlists[0].items.push('s4');
  A.save(); B.save();
  assert.deepEqual(disk().themes.map((t) => t.id).sort(), ['t1', 't2', 'tA', 'tB']);
  assert.deepEqual(Object.keys(disk().items).sort(), ['s1', 's2', 's3', 's4']);
  A.take(); B.take();
  assert.deepEqual(A.lib.themes.map((t) => t.id).sort(), ['t1', 't2', 'tA', 'tB']);
  assert.deepEqual(B.lib.themes.map((t) => t.id).sort(), ['t1', 't2', 'tA', 'tB']);
  assert.ok(A.lib.items.s4 && B.lib.items.s3);
  assert.deepEqual(A.lib.playlists[0].items, ['s1', 's4']);
  // A удалил песню и тему — у B они исчезают; запоздалое сохранение B их не возвращает
  delete A.lib.items.s2;
  A.lib.themes = A.lib.themes.filter((t) => t.id !== 't2');
  A.save();
  B.lib.items.s1.name = 'B правит, ещё не зная об удалении';
  B.save();
  assert.equal(disk().items.s2, undefined);
  assert.equal(disk().themes.some((t) => t.id === 't2'), false);
  B.take();
  assert.equal(B.lib.items.s2, undefined);
  assert.equal(B.lib.themes.some((t) => t.id === 't2'), false);
  A.take();
  assert.equal(A.lib.items.s1.name, 'B правит, ещё не зная об удалении');
});

test('открытый список у каждого окна свой; общие настройки (themeFor) — общие', () => {
  const { A, B, disk } = setup(base());
  B.lib.view = { kind: 'lib', id: 'x' };
  B.lib.themeFor = { song: 't2' };
  B.save();
  A.take();
  assert.deepEqual(A.lib.view, { kind: 'pl', id: 'p1' }, 'вид A не сменился');
  assert.deepEqual(A.lib.themeFor, { song: 't2' });
  assert.deepEqual(disk().themeFor, { song: 't2' });
});

test('окно приняло чужую правку позже, чем отправило своё сохранение, — правка не откатывается', () => {
  const { A, B, disk } = setup(base());
  A.lib.items.s1.name = 'v1';
  A.save();
  A.lib.items.s1.name = 'v2';
  A.save();
  // B принимает только первую правку (вторая ещё в пути) и сохраняет своё
  B.inbox.splice(1).forEach((m) => B.later = m);
  B.take();
  B.lib.items.s2.name = 'B';
  B.save();
  assert.equal(disk().items.s1.name, 'v2', 'B не вернул v1');
  B.inbox.push(B.later);
  B.take();
  assert.equal(B.lib.items.s1.name, 'v2');
  A.take();
  assert.equal(A.lib.items.s1.name, 'v2');
  assert.equal(A.lib.items.s2.name, 'B');
});

test('build: кусочки → тот же файл (items строками, порядок списков, ключи шапки)', () => {
  const lib = base();
  const { text } = L.build(L.unitsOf(lib));
  assert.deepEqual(JSON.parse(text), lib);
});
