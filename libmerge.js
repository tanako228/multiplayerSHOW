/* ---------- Удалённый режим: два окна оператора правят одну библиотеку (компьютер A и управляющий им B) ----------
   Оба окна работают одновременно: одно листает, другое правит тему или следующую песню. Каждое сохраняет библиотеку
   как обычно (main.js: lib:patch — изменённые презентации строками, остальное «шапкой»). Здесь главный процесс A
   сводит их правки в одну библиотеку и рассылает их другому окну.
   Библиотека разбита на кусочки:
     i:<id>            — презентация (строка JSON, как её прислало окно);
     a:<ключ>␁<id>     — элемент списка с id (тема, плейлист, библиотека, экран, макрос, таймер…);
     o:<ключ>          — порядок такого списка (id по порядку);
     h:<ключ>          — остальное целиком (настройки вида themeFor, tplFor…).
   Правка окна — разница между тем, что оно прислало сейчас, и тем, что оно знало (base: прошлое сохранение плюс
   чужие правки, которые оно уже приняло). Кусочек поменяли оба, а другое окно успело раньше — побеждает раньше
   («кто раньше, тот и победил»): позднее окно получает правильное значение назад (fix) и ставит его у себя.
   Чужие правки окно принимает по номеру (v); номер последней принятой — в каждом сохранении (seen): по нему
   видно, что окно уже знает, а что ещё нет (иначе запоздалое сохранение «вернуло» бы чужую правку).
   Своё у каждого окна (не рассылается): открытый список (view), последний плейлист (lastPl).
   Файл грузится и в окно оператора (index.html → window.LibMerge): applyUnit ставит присланный кусочек (playlist.js). */
(function (root) {
'use strict';
const SEP = '\u0001';
const OWN = new Set(['h:view', 'h:lastPl']);

const isIdArr = (v) => Array.isArray(v) && v.every((e) => e && typeof e === 'object' && typeof e.id === 'string') && new Set(v.map((e) => e.id)).size === v.length;

// Шапка (всё, кроме items) → кусочки
function headUnits(head, out = new Map()) {
  for (const [k, v] of Object.entries(head || {})) {
    if (k === 'items' || v === undefined) continue;
    if (isIdArr(v)) {
      out.set('o:' + k, JSON.stringify(v.map((e) => e.id)));
      for (const e of v) out.set('a:' + k + SEP + e.id, JSON.stringify(e));
    } else out.set('h:' + k, JSON.stringify(v));
  }
  return out;
}
// Вся библиотека (объект) → кусочки
function unitsOf(data) {
  const out = new Map();
  for (const [id, it] of Object.entries((data && data.items) || {})) out.set('i:' + id, JSON.stringify(it));
  return headUnits(data, out);
}
// Кусочки → текст файла (items — готовыми строками, без разбора) и шапка объектом
function build(C) {
  const parts = [];
  const head = {};
  const arrs = new Map(); // ключ → { order, els: Map }
  for (const [u, s] of C) {
    const t = u[0];
    if (t === 'i') { parts.push(JSON.stringify(u.slice(2)) + ':' + s); continue; }
    if (t === 'h') { head[u.slice(2)] = JSON.parse(s); continue; }
    if (t === 'o' || t === 'a') {
      const rest = u.slice(2);
      const i = t === 'a' ? rest.indexOf(SEP) : -1;
      const k = t === 'a' ? rest.slice(0, i) : rest;
      if (!(k in head)) head[k] = null; // место ключа — как в файле
      let x = arrs.get(k);
      if (!x) { x = { order: [], els: new Map() }; arrs.set(k, x); }
      if (t === 'o') x.order = JSON.parse(s); else x.els.set(rest.slice(i + 1), s);
    }
  }
  for (const [k, x] of arrs) {
    if (C.has('h:' + k)) continue; // список стал «целиком» — он главнее
    const out = [];
    const used = new Set();
    for (const id of x.order) { const s = x.els.get(id); if (s !== undefined && !used.has(id)) { out.push(JSON.parse(s)); used.add(id); } }
    for (const [id, s] of x.els) if (!used.has(id)) out.push(JSON.parse(s)); // добавили, а в порядок не попал (порядок — чужой)
    head[k] = out;
  }
  for (const k of Object.keys(head)) if (head[k] === null) delete head[k];
  const hs = JSON.stringify(head);
  return { text: '{"items":{' + parts.join(',') + '}' + (hs.length > 2 ? ',' + hs.slice(1) : '}'), head };
}

// Объект — на месте: открытый редактор держит ту же презентацию или тему
function swap(old, v) {
  if (!old || typeof old !== 'object' || Array.isArray(old) || !v || typeof v !== 'object' || Array.isArray(v)) return v;
  for (const k of Object.keys(old)) if (!(k in v)) delete old[k];
  return Object.assign(old, v);
}
// Кусочек (s — строка JSON, null — удалено) → в объект вида библиотеки. Порядок списка (o:) ставить после элементов
function applyUnit(o, u, s) {
  const v = s == null ? undefined : JSON.parse(s);
  const t = u[0];
  const rest = u.slice(2);
  if (t === 'i') {
    if (!o.items) o.items = {};
    if (v === undefined) delete o.items[rest]; else o.items[rest] = swap(o.items[rest], v);
  } else if (t === 'h') {
    if (v === undefined) delete o[rest]; else o[rest] = v;
  } else if (t === 'a') {
    const i = rest.indexOf(SEP);
    const k = rest.slice(0, i);
    const id = rest.slice(i + 1);
    if (!Array.isArray(o[k])) o[k] = [];
    const arr = o[k];
    const j = arr.findIndex((e) => e && e.id === id);
    if (v === undefined) { if (j >= 0) arr.splice(j, 1); } else if (j >= 0) arr[j] = swap(arr[j], v); else arr.push(v);
  } else if (t === 'o') {
    if (v === undefined) { delete o[rest]; return; }
    if (!Array.isArray(v)) return;
    if (!Array.isArray(o[rest])) o[rest] = [];
    const arr = o[rest];
    const pos = new Map(v.map((id, n) => [id, n]));
    const known = arr.filter((e) => e && pos.has(e.id)).sort((a, b) => pos.get(a.id) - pos.get(b.id));
    arr.splice(0, arr.length, ...known, ...arr.filter((e) => !(e && pos.has(e.id))));
  }
}
// Какой ключ библиотеки задевает кусочек
const keyOf = (u) => (u[0] === 'i' ? 'items' : u[0] === 'a' ? u.slice(2, u.indexOf(SEP)) : u.slice(2));

let ver = 0; // номера правок — общие для всех запусков (окно могло принять номер прошлого сеанса)

/* create({ load, write, send }):
   load() — библиотека с диска (объект), write(text, head) — записать, send(who, { v, u }) — правки окну who */
function create(opt) {
  const C = unitsOf(opt.load() || {});
  const C0 = new Map(C);
  const parts = new Map(); // who → { gen, sent: Map id → строка, base: Map, pending: [{ v, u }], seen }
  const part = (who) => {
    let P = parts.get(who);
    if (!P) { P = { gen: null, sent: null, base: new Map(C0), pending: [], seen: 0 }; parts.set(who, P); }
    return P;
  };

  // Окно загрузило библиотеку (lib:load): знает всё, что есть сейчас
  function reset(who) { parts.set(who, { gen: null, sent: null, base: new Map(C), pending: [], seen: 0 }); }

  function apply(who, N, seen) {
    const P = part(who);
    if (typeof seen === 'number' && seen > P.seen) P.seen = seen;
    while (P.pending.length && P.pending[0].v <= P.seen) {
      for (const [u, s] of P.pending.shift().u) { if (s == null) P.base.delete(u); else P.base.set(u, s); }
    }
    const delta = new Map();
    const fix = new Map();
    let own = false;
    const look = (u) => {
      const n = N.get(u);
      const b = P.base.get(u);
      if (n === b) return;
      const c = C.get(u);
      if (OWN.has(u)) { if (n === undefined) C.delete(u); else C.set(u, n); own = true; return; }
      if (n === c) return; // уже так (другое окно сделало то же или окно приняло чужую правку)
      if (b === c) { if (n === undefined) C.delete(u); else C.set(u, n); delta.set(u, n === undefined ? null : n); return; }
      fix.set(u, c === undefined ? null : c); // другое окно успело раньше
    };
    for (const u of N.keys()) look(u);
    for (const u of P.base.keys()) if (!N.has(u)) look(u);
    P.base = N;
    // Чужие правки, которые окно ещё не приняло, остаются в base после того, как примет
    if (delta.size) {
      const v = ++ver;
      for (const [w, Q] of parts) if (w !== who) { Q.pending.push({ v, u: delta }); opt.send(w, { v, u: Object.fromEntries(delta) }); }
    }
    if (fix.size) {
      const v = ++ver;
      P.pending.push({ v, u: fix });
      opt.send(who, { v, u: Object.fromEntries(fix), fix: true });
    }
    if (!delta.size && !own) return { ok: true, same: true, fixed: fix.size };
    const { text, head } = build(C);
    const r = opt.write(text, head) || { ok: true };
    return { ...r, fixed: fix.size };
  }

  // lib:patch окна: { gen, full, ids, items, head, seen }. Не знаем его строк — { resend } (пришлёт целиком)
  function patch(who, p) {
    if (!p || !Array.isArray(p.ids) || typeof p.head !== 'string') return { ok: false };
    const P = part(who);
    if (p.full) { P.gen = p.gen; P.sent = new Map(); } else if (!P.sent || p.gen !== P.gen) return { resend: true };
    for (const [id, s] of Object.entries(p.items || {})) P.sent.set(id, s);
    const N = new Map();
    for (const id of p.ids) {
      const s = P.sent.get(id);
      if (s === undefined) { P.gen = null; P.sent = null; return { resend: true }; }
      N.set('i:' + id, s);
    }
    if (P.sent.size > p.ids.length) { const keep = new Set(p.ids); for (const id of [...P.sent.keys()]) if (!keep.has(id)) P.sent.delete(id); }
    let head;
    try { head = JSON.parse(p.head); } catch { return { ok: false }; }
    headUnits(head, N);
    return apply(who, N, p.seen);
  }
  // lib:save — вся библиотека объектом
  const save = (who, data) => apply(who, unitsOf(data || {}), typeof (data && data.__seen) === 'number' ? data.__seen : undefined);

  // Окно ушло насовсем (управляющее устройство отключилось): ему больше ничего не рассылать
  const drop = (who) => parts.delete(who);

  return { reset, patch, save, drop, units: () => C, _parts: parts };
}

const api = { create, unitsOf, build, applyUnit, keyOf, SEP };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LibMerge = api;
})(typeof window !== 'undefined' ? window : globalThis);
