/* Песня на двух языках: у каждого телефона свой язык. Из программы у слайда приходит text2 (teamapi.js: songPay).
   Кнопки — «Язык 1», «Язык 2», «Оба» (решение владельца: без названий языков, язык может быть любой).
   Выбор — localStorage mps.sl = 1 | 2 | 'b', один на все песни; не выбирали — первый. */
'use strict';
const SongLang = (() => {
  const has2 = (slides) => (slides || []).some((z) => z.text2);
  const pick = (slides, want) => (has2(slides) && (want === 2 || want === 'b') ? want : 1);

  // Аккорд с первого языка на второй: слова другие, но слогов в поющемся переводе почти столько же —
  // считаем гласные до аккорда и ставим его на тот же слог второй строки (с поправкой, если слогов больше или меньше)
  const VOW = /[aeiouyà-æè-ïò-öø-üõаеёиоуыэюяіїє]+/giu;
  const vowels = (s) => [...String(s).matchAll(VOW)].map((m) => m.index);
  function chordAt(from, at, to) {
    const a = vowels(from);
    const b = vowels(to);
    const k = a.filter((i) => i < at).length;
    if (!k || !a.length || !b.length) return 0;
    if (at >= from.trimEnd().length) return to.length;
    const j = Math.min(b.length - 1, Math.round((k * b.length) / a.length));
    // к началу слога: согласная перед гласной того же слова
    const i = b[j];
    return i > 0 && /\p{L}/u.test(to[i - 1]) ? i - 1 : i;
  }
  return { has2, pick, chordAt };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SongLang;
