/* ---------- Шаги «Быстрой анимации»: группы и время ----------
   Чистые функции без экрана (тест — test/inksteps.test.js). Список шагов — cp.animPts слайда, номера шагов k — с 1.
   Поле go говорит, когда шаг начинается:
     ''      — по «Дальше» (новая часть шкалы); у первого шага всегда так;
     'after' — сам, когда закончилось всё, что было раньше в этой части;
     'with'  — вместе с шагом, под которым стоит: от того же начала, что и он.
   delay — пауза от этого начала, ms — сколько длится, lane — дорожка рисунка на шкале (нет — первая свободная).
   Блок — главный шаг и все 'with' за ним (столбик точек). Часть — всё, что играет одно «Дальше» (блоки 'after' подряд).
   Камера одна: два крупных плана в одно время не играют — второй ждёт, пока закончится первый (wait в plan()). */
const InkSteps = (() => {
  const go = (list, k) => { const s = list[k - 1]; return !s || k < 2 ? '' : s.go === 'after' || s.go === 'with' ? s.go : ''; };
  const pause = (s) => Math.max(0, Number(s && s.delay) || 0);
  const isCam = (s) => !!s && s.t === 'view';
  const blockStart = (list, k) => { while (k > 1 && go(list, k) === 'with') k--; return k; };
  const blockEnd = (list, k) => { while (k > 0 && k < list.length && go(list, k + 1) === 'with') k++; return k; };
  const secStart = (list, k) => { while (k > 1 && go(list, k)) k--; return k; };
  const secEnd = (list, k) => { while (k > 0 && k < list.length && go(list, k + 1)) k++; return k; };
  const split = (list, end) => { const out = []; for (let k = 1; k <= list.length; k = end(list, k) + 1) out.push({ first: k, last: end(list, k) }); return out; };
  const blocks = (list) => split(list, blockEnd);
  const sections = (list) => split(list, secEnd);
  // Лишнее не хранить: нули и пустые поля, «когда» у первого шага
  function clean(list) {
    return list.map((s, i) => {
      const o = { ...s };
      if (!i || !['after', 'with'].includes(o.go)) delete o.go;
      for (const x of ['ms', 'delay', 'lane']) if (!o[x]) delete o[x];
      return o;
    });
  }
  // Номер для человека: «2» — второй столбик, «2.3» — третья точка в нём
  function num(list, k) {
    if (!k) return '0';
    const i = blocks(list).findIndex((b) => k >= b.first && k <= b.last);
    const b = blockStart(list, k);
    return String(i + 1) + (k > b ? '.' + (k - b + 1) : '');
  }
  // Сколько нажатий «Дальше» осталось после шага k
  const clicks = (list, k) => { let n = 0; for (let i = k + 1; i <= list.length; i++) if (i === k + 1 || !go(list, i)) n++; return n; };
  /* Что на экране после шага k: весь рисунок и последнее движение камеры. Внутри блока последним
     считается то, что началось позже, а не то, что ниже в списке */
  function state(list, k) {
    let v = null;
    const s = [];
    let late = -1;
    for (let i = 1; i <= k && i <= list.length; i++) {
      const x = list[i - 1];
      if (go(list, i) !== 'with') late = -1;
      if (!isCam(x)) s.push(x);
      else if (pause(x) >= late) { late = pause(x); v = x.v || null; }
    }
    return { v: v ? { ...v } : null, s };
  }
  /* Расписание с шага first до конца его части: items [{ k, at, dur, want, base, cam, wait }] по порядку списка, end — когда всё закончится.
     want — когда шаг хотел начаться, at — когда начнётся на самом деле */
  function plan(list, first, durOf) {
    const last = secEnd(list, first);
    const items = [];
    let end = 0;
    let camFree = 0;
    for (let b = blockStart(list, first); b && b <= last; b = blockEnd(list, b) + 1) {
      const base = end;
      const own = [];
      for (let k = b; k <= blockEnd(list, b); k++) {
        if (k < first) continue;
        const s = list[k - 1];
        const want = base + pause(s);
        own.push({ k, at: want, want, base, dur: Math.max(0, durOf(s)), cam: isCam(s), wait: false });
      }
      for (const x of own.filter((y) => y.cam).sort((p, q) => p.want - q.want || p.k - q.k)) {
        if (x.want < camFree) { x.at = camFree; x.wait = true; }
        camFree = x.at + x.dur;
      }
      for (const x of own) end = Math.max(end, x.at + x.dur);
      items.push(...own);
    }
    return { first, last, items, end };
  }
  // Дорожки рисунков одной части: { шаг: дорожка с 1 }. Выбранная вручную (lane) — если там свободно
  function lanes(list, items) {
    const busy = [];
    const out = {};
    const free = (l, x) => !(busy[l] || []).some((y) => x.at < y.at + y.dur && y.at < x.at + x.dur);
    const put = (x) => {
      let l = Number(list[x.k - 1].lane) || 1;
      if (!free(l, x)) { l = 1; while (!free(l, x)) l++; }
      (busy[l] = busy[l] || []).push(x);
      out[x.k] = l;
    };
    const ink = items.filter((x) => !x.cam);
    ink.filter((x) => Number(list[x.k - 1].lane)).forEach(put);
    ink.filter((x) => !Number(list[x.k - 1].lane)).forEach(put);
    return out;
  }

  const RANK = { '': 2, after: 1, with: 0 };
  // Убрать шаг. Был главным — его место занимает следующий из той же группы или цепочки
  function remove(list, k) {
    const out = list.slice();
    if (!out[k - 1]) return out;
    const was = go(list, k);
    if (k < list.length && go(list, k + 1) && RANK[was] > RANK[go(list, k + 1)]) out[k] = { ...out[k], go: was };
    out.splice(k - 1, 1);
    return clean(out);
  }
  // Новый шаг — своей частью после той, где открытый шаг sel (0 — в самое начало)
  function insert(list, sel, step) {
    const at = sel > 0 ? secEnd(list, Math.min(sel, list.length)) : 0;
    const out = list.slice();
    const s = { ...step };
    delete s.go;
    out.splice(at, 0, s);
    return { list: clean(out), k: at + 1 };
  }
  // Вынуть шаг k (whole и он главный — весь столбик): что вынули и что осталось
  function take(list, k, whole) {
    const last = whole && blockStart(list, k) === k ? blockEnd(list, k) : k;
    const moved = list.slice(k - 1, last);
    let rest = list;
    for (let i = last; i >= k; i--) rest = remove(rest, i);
    return { moved, rest, last };
  }
  /* Поставить под шаг target (в его блок): начнутся вместе. whole — главный шаг уводит с собой весь свой столбик.
     pos — место в столбике (0 — стать главным), нет — в конец */
  function join(list, k, target, { whole = false, pos = null } = {}) {
    const tb = blockStart(list, target);
    const te = blockEnd(list, target);
    const { moved, rest, last } = take(list, k, whole);
    if (tb >= k && te <= last) return { list, k }; // сам в себя
    const inBlock = k >= tb && k <= te;
    const b = tb > last ? tb - moved.length : tb;
    const size = te - tb + 1 - (inBlock ? 1 : 0);
    const p = pos == null ? size : Math.max(0, Math.min(size, pos));
    const out = rest.slice();
    const head = out[b - 1];
    const shift = inBlock ? 0 : pause(head) - pause(moved[0]);
    const put = moved.map((s) => ({ ...s, go: 'with', delay: Math.max(0, pause(s) + shift) }));
    if (!p) { put[0].go = go(rest, b); out[b - 1] = { ...head, go: 'with' }; }
    out.splice(b - 1 + p, 0, ...put);
    return { list: clean(out), k: b + p };
  }
  /* Поставить своим столбиком после шага gap (0 — в начало; gap — конец чьего-то блока).
     when — '' или 'after'; нет — как у того, перед кем встали: внутри цепочки «сразу после» остаётся в цепочке */
  function own(list, k, gap, { whole = false, when = null } = {}) {
    const { moved, rest, last } = take(list, k, whole);
    if (whole && blockStart(list, k) === k && gap >= k - 1 && gap <= last && when == null) return { list, k };
    const alone = blockStart(list, k) !== k || last !== blockEnd(list, k); // вынули одну точку из столбика
    const at = gap - Math.max(0, Math.min(moved.length, gap - k + 1));
    const w = when != null ? when : gap > 0 && gap < list.length && go(list, gap + 1) === 'after' ? 'after' : '';
    const put = moved.map((s, i) => (i ? s : { ...s, go: w, ...(alone ? { delay: 0 } : {}) }));
    const out = rest.slice();
    out.splice(at, 0, ...put);
    return { list: clean(out), k: at + 1 };
  }
  // «Когда начнётся» из меню
  function setGo(list, k, when) {
    const main = blockStart(list, k) === k;
    if (k < 2 || go(list, k) === when) return { list, k };
    if (when === 'with') return join(list, k, k - 1, { whole: true });
    if (main) { const out = list.slice(); out[k - 1] = { ...out[k - 1], go: when }; return { list: clean(out), k }; }
    return own(list, k, when ? blockEnd(list, k) : secEnd(list, k), { when });
  }
  // Раньше или позже: главный шаг — всем столбиком через соседний, остальные — внутри своего столбика
  function shift(list, k, d) {
    const b = blockStart(list, k);
    const e = blockEnd(list, k);
    if (k !== b) { const p = k - b + d; return p < 0 || p > e - b ? { list, k } : join(list, k, k, { pos: p }); }
    if (d < 0) return b < 2 ? { list, k } : own(list, k, blockStart(list, b - 1) - 1, { whole: true });
    return e >= list.length ? { list, k } : own(list, k, blockEnd(list, e + 1), { whole: true });
  }
  /* Перетащили полоску: шаг k начинается в части sec (с 0) в момент at.
     Раньше, чем закончилось прошлое, — значит одновременно с ним ('with'); в другой части после всего — 'after' */
  function moveTo(list, k, sec, at, durOf) {
    const secs = sections(list);
    const mine = secs.findIndex((x) => k >= x.first && k <= x.last);
    const t = secs[sec];
    if (!t) return { list, k };
    const baseAt = (l, items) => { let p = items[0]; for (const x of items) if (x.base <= at && go(l, x.k) !== 'with') p = x; return p; };
    const set = (l, i, delay) => { const out = l.slice(); out[i - 1] = { ...out[i - 1], delay }; return { list: clean(out), k: i }; };
    if (sec === mine) {
      const p = plan(list, t.first, durOf);
      const me = p.items.find((x) => x.k === k);
      if (at >= me.base) return set(list, k, at - me.base);
      const b = baseAt(list, p.items);
      const r = join(list, k, b.k);
      return set(r.list, r.k, at - b.base);
    }
    const rest = remove(list, k);
    const first = t.first > k ? t.first - 1 : t.first;
    const p = plan(rest, first, durOf);
    if (at >= p.end) { const r = own(list, k, t.last, { when: 'after' }); return set(r.list, r.k, at - p.end); }
    const b = baseAt(rest, p.items);
    const r = join(list, k, b.k >= k ? b.k + 1 : b.k);
    return set(r.list, r.k, at - b.base);
  }
  // Рисунок без «когда и сколько»: поменяли время — на экране тот же рисунок
  const look = (s) => { const { go: g, delay, lane, ms, ...o } = s; return o; };
  return { go, pause, isCam, blockStart, blockEnd, secStart, secEnd, blocks, sections, clean, num, clicks, state, plan, lanes, remove, insert, join, own, setGo, shift, moveTo, look };
})();
if (typeof module !== 'undefined') module.exports = InkSteps;
