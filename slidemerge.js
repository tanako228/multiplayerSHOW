/* ===== Объединение слайдов: два-три коротких стиха или куплета — на одном слайде =====
   Правая кнопка по слайду в ленте и список слайдов в редакторе («Изменить в редакторе») → «Объединить».
   Первый слайд остаётся (id, свой вид, анимация, заметки), остальные отдают ему текст и убираются.
   Объединяются только слайды одного вида: текст с текстом, Библия с Библией (во всех переводах слайда).
   Место Писания объединённого слайда — «Иоанна 1:1-2»; по нему ‹ › и смена перевода в шапке ленты узнают слайд (playlist.js: brefApply). */

const SlideMerge = (() => {
  const clone = (x) => JSON.parse(JSON.stringify(x));

  // «Иоанна 1:1-2, 4; 2:1» → { book, vs: [[глава, стих]…] }; не место Писания — null. Буква части («7A») не учитывается
  function parseRef(ref) {
    const m = /^(.*?\S)\s+(\d+:\d.*)$/.exec(String(ref || '').trim());
    if (!m) return null;
    const vs = [];
    for (const ch of m[2].split(';')) {
      const c = /^\s*(\d+):(.+)$/.exec(ch);
      if (!c) return null;
      for (const r of c[2].split(',')) {
        const v = /^\s*(\d+)[A-Z]?(?:\s*[-–]\s*(\d+)[A-Z]?)?\s*$/.exec(r);
        if (!v) return null;
        const to = Number(v[2] || v[1]);
        if (to - v[1] > 400) return null;
        for (let n = Number(v[1]); n <= to; n++) vs.push([Number(c[1]), n]);
      }
    }
    return vs.length ? { book: m[1], vs } : null;
  }
  const byPlace = (a, b) => a[0] - b[0] || a[1] - b[1];
  function makeRef(book, vs) {
    const chs = new Map();
    for (const [c, v] of vs.slice().sort(byPlace)) {
      if (!chs.has(c)) chs.set(c, []);
      const l = chs.get(c);
      if (l[l.length - 1] !== v) l.push(v);
    }
    const runs = (l) => {
      const out = [];
      for (const v of l) { const r = out[out.length - 1]; if (r && r[1] === v - 1) r[1] = v; else out.push([v, v]); }
      return out.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ');
    };
    return `${book} ` + [...chs].map(([c, l]) => `${c}:${runs(l)}`).join('; ');
  }
  function joinRefs(a, b) {
    if (!a || !b || a === b) return a || b || '';
    const x = parseRef(a);
    const y = parseRef(b);
    return x && y && x.book === y.book ? makeRef(x.book, x.vs.concat(y.vs)) : `${a}; ${b}`;
  }
  const labelOf = (ref) => ref.slice(ref.lastIndexOf(':') + 1).trim();

  // Стихи b — к стихам a. Части одного длинного стиха (7A и 7B) — снова один стих
  function addVerses(a, b, refA, refB) {
    const part = /[A-Z]$/.test(refA || '') && /[A-Z]$/.test(refB || '') && refA !== refB && refA.slice(0, -1) === refB.slice(0, -1);
    const last = a[a.length - 1];
    if (part && last && b.length === 1 && last.n === b[0].n) last.t = `${last.t} ${b[0].t}`.trim();
    else a.push(...clone(b));
  }
  function bibleInto(base, s) {
    const trs = Array.isArray(base.trs) ? base.trs : [];
    const other = Array.isArray(s.trs) && s.trs.length ? s.trs : [{ ref: s.ref, verses: s.verses || [], translation: s.translation }].concat(s.par ? [s.par] : []);
    const same = (t, i) => other.find((x) => x.translation && x.translation === t.translation) || other[i];
    trs.forEach((t, i) => {
      const x = same(t, i);
      if (!x) return;
      t.verses = t.verses || [];
      addVerses(t.verses, x.verses || [], t.ref, x.ref);
      t.ref = joinRefs(t.ref, x.ref);
    });
    if (base.par && other[1]) {
      base.par.verses = base.par.verses || [];
      addVerses(base.par.verses, other[1].verses || [], base.par.ref, other[1].ref);
      base.par.ref = joinRefs(base.par.ref, other[1].ref);
    }
    base.verses = base.verses || [];
    addVerses(base.verses, s.verses || [], base.ref, s.ref);
    base.ref = joinRefs(base.ref, s.ref);
    base.label = labelOf(base.ref);
    if (base.extra && !s.extra) delete base.extra;
  }
  const glue = (...t) => t.map((x) => String(x || '').trim()).filter(Boolean).join('\n');
  // Содержимое остальных слайдов — в первый (list[0] меняется на месте)
  function into(list) {
    const [base, ...rest] = list;
    for (const s of rest) {
      if (base.k === 'bible') bibleInto(base, s);
      else {
        base.text = glue(base.text, s.text);
        const t2 = glue(base.text2, s.text2);
        if (t2) { base.text2 = t2; if (!base.view2 && s.view2) base.view2 = s.view2; }
      }
    }
    return base;
  }
  const can = (list) => list.length > 1 && ['text', 'bible'].includes(list[0].k) && list.every((s) => s.k === list[0].k);

  // Объединить слайды презентации; возвращает оставшийся слайд или null
  function merge(item, list) {
    list = item.slides.filter((s) => list.includes(s));
    if (!can(list)) return null;
    if (item.song && Songs.join(item, list)) return list[0]; // подряд в одной части — объединено и в тексте песни
    into(list);
    item.slides = item.slides.filter((s) => s === list[0] || !list.includes(s));
    return list[0];
  }

  // Слайд Библии: оставить только стихи, для которых keep(глава, стих); подписи — заново
  function trim(slide, keep) {
    const cut = (o) => {
      const p = parseRef(o.ref);
      if (!p || !Array.isArray(o.verses) || o.verses.length !== p.vs.length) return;
      const at = p.vs.map(([c, v]) => keep(c, v));
      if (at.every(Boolean) || !at.some(Boolean)) return;
      o.verses = o.verses.filter((_, i) => at[i]);
      o.ref = makeRef(p.book, p.vs.filter((_, i) => at[i]));
    };
    (slide.trs || []).forEach(cut);
    if (slide.par) cut(slide.par);
    cut(slide);
    slide.label = labelOf(slide.ref);
    return slide;
  }

  return { parseRef, makeRef, joinRefs, into, can, merge, trim };
})();
