/* Одна и та же песня на разных компьютерах (01.01.2027). Номер песни (id) у каждого компьютера свой, если её заводили
   отдельно, — узнаём по тексту: буквы и цифры без регистра, ё = е, без разметки частей, тегов и знаков.
   Нужен телефону (db.js: пометки переходят на ту же песню; swap.js: каких песен нет) и программе (teamapi.js: не заводить вторую). */
'use strict';
const SongKey = (() => {
  const letters = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '');
  // Название без номера впереди: «12. Песнь» и «Песнь» — одно
  const name = (s) => letters(String(s || '').replace(/^\s*\d+\s*[.)]?\s+(?=\S)/, ''));
  const body = (t) => letters(String(t || '').replace(/^[ \t]*\[[^\]\n]*\]/gm, '').replace(/<\/?[a-z]+>/gi, ''));
  // Текст целиком; без него (старая запись) — слайды без повторов. Очень короткий текст («Аллилуйя») — вместе с названием
  function key(s) {
    const t = typeof s.text === 'string' && s.text.trim() ? body(s.text) : body((s.slides || []).filter((z) => (z.occ || 1) <= 1).map((z) => z.text).join('\n'));
    return t.length >= 40 ? t : t ? name(s.name) + '|' + t : '';
  }
  // Слайды песни a → слайды той же песни b: по месту (часть, повтор, слайд части) или по такому же тексту
  function slideMap(a, b) {
    const m = new Map();
    const at = (z) => (z.part ? z.part + '|' + (z.occ || 1) + '|' + (z.pi || 0) : '');
    const free = new Set(b.map((z) => z.id));
    const take = (x, y) => { m.set(x.id, y.id); free.delete(y.id); };
    for (const x of a) { const y = b.find((z) => free.has(z.id) && at(z) && at(z) === at(x) && body(z.text) === body(x.text)); if (y) take(x, y); }
    for (const x of a) if (!m.has(x.id)) { const y = b.find((z) => free.has(z.id) && body(z.text) === body(x.text)); if (y) take(x, y); }
    return m;
  }
  // Какие песни from можно добавить туда, где уже есть have: fresh — таких нет, other — такое название есть, но текст другой
  function compare(from, have) {
    const ids = new Set();
    const keys = new Set();
    const names = new Set();
    for (const s of have) { ids.add(s.id); const k = key(s); if (k) keys.add(k); const n = name(s.name); if (n) names.add(n); }
    const fresh = [];
    const other = [];
    for (const s of from) {
      const k = key(s);
      if (!k || ids.has(s.id) || keys.has(k)) continue;
      keys.add(k); // две одинаковые в списке — одна
      (names.has(name(s.name)) ? other : fresh).push(s);
    }
    return { fresh, other };
  }

  /* Своя запись человека (пометки marks или «Моя версия» mine) песни a → той же песне b.
     a, b — { rec, at } (rec: null — удалено) или null (не было); lk — записи уже связаны (одна сделана из другой);
     map — slideMap(a → b); id — ключ записи у b, link — метка связи. Ответ: null (ничего), { rec } или { del: время }. */
  function carry(st, a, b, { lk, map, id, link, now }) {
    if (!a || (b && a.at <= b.at && (lk || !b.rec || !a.rec))) return null;
    if (!a.rec) return lk && b && b.rec ? { del: a.at } : null;
    const sid = (x) => map.get(x) || x;
    if (st === 'mine') {
      if (b && b.rec && !lk) return null; // на обоих компьютерах своя версия — не трогаем ни ту, ни другую
      const keys = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [sid(k), v]));
      return { rec: { ...a.rec, id, parts: keys(a.rec.parts), base: keys(a.rec.base), lk: link, at: a.at } };
    }
    const strokes = (a.rec.strokes || []).map((s) => (s && s.a ? { ...s, a: { ...s.a, s: sid(s.a.s) } } : s));
    const note = String(a.rec.note || '');
    if (b && b.rec && !lk) {
      // Пометки были и там и там, сделаны отдельно — оставить все
      const was = new Set((b.rec.strokes || []).map((s) => JSON.stringify(s)));
      const add = strokes.filter((s) => !was.has(JSON.stringify(s)));
      const n0 = String(b.rec.note || '');
      return { rec: { ...b.rec, id, strokes: [...(b.rec.strokes || []), ...add], note: !note || n0.includes(note) ? n0 : n0 ? n0 + '\n' + note : note, lk: link, at: now } };
    }
    return { rec: { ...a.rec, id, strokes, note, lk: link, at: a.at } };
  }
  return { key, name, slideMap, compare, carry };
})();
if (typeof module !== 'undefined') module.exports = SongKey;
