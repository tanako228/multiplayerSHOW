/* ---------- Копировать и вставить оформление, готовые стили текста ----------
   Оформление слайда или презентации: тема, шаблон, свой вид слайда, переход. Текст, быстрая анимация, заметки и макросы не трогаются.
   В редакторе тем — вид объекта (шрифт, цвета, обводка, тень, подложка), без текста и места на слайде.
   Клавиши — в «Настройки → Горячие клавиши» (copyLook, pasteLook); меню показывает назначенные сейчас. */
const Looks = (() => {
  let clip = null;    // { from, kind, theme, tpl, look, custom, trans }
  let objClip = null; // { kind, st } — вид объекта в редакторе тем
  const TEXTY = ['text', 'bible', 'custom'];
  const LETTERS = ['tfill', 'tstroke', 'tshadow', 'plate', 'glow'];
  const FONT = ['font', 'size', 'weight', 'italic', 'underline', 'strike', 'case', 'upper', 'lh', 'ls', 'align', 'valign'];
  const BOX = ['fill', 'stroke', 'shadow', 'radius', 'feather', 'featherRound', 'glow', 'fx', 'opacity', 'blend'];
  const key = (id) => { const c = (keymap()[id] || [])[0]; return c ? prettyCombo(c).replace(/ \+ /g, '+') : ''; };
  const put = (o, k, v) => { if (v === undefined || v === null || v === '') delete o[k]; else o[k] = v; };
  // Надписи, вписанные в сам вид слайда (не текст слайда)
  const captions = (look) => (look && look.objs ? look.objs.filter((o) => o.kind === 'text' && o.bind === 'static' && String(o.text || '').trim()) : []);

  /* ----- Слайды и презентации (fmt — «Быстрое оформление», slidefmt.js) ----- */
  function copySlide(x) {
    const { item, slide } = x;
    const texty = TEXTY.includes(slide.k);
    clip = { name: slide.label || item.name, texty, theme: texty ? themeIdFor(Slides.themeKind(slide), item, slide) : '', tpl: slide.tpl || item.tpl || '',
      look: slide.look ? clone(slide.look) : null, fmt: slide.look ? null : SlideFmt.both(item, slide), custom: slide.k === 'custom', trans: slide.trans || item.trans ? clone(slide.trans || item.trans) : null };
    flashStatus(`Оформление скопировано. Выделите другие слайды или песню и нажмите ${key('pasteLook') || '«Вставить оформление»'}`);
  }
  function copyItem(item) {
    const s = item.slides.find((y) => TEXTY.includes(y.k));
    clip = { name: item.name, texty: !!s, theme: s ? themeIdFor(Slides.themeKind(s), item, {}) : '', tpl: item.tpl || '', look: null, fmt: item.fmt ? clone(item.fmt) : null, custom: false, trans: item.trans ? clone(item.trans) : null };
    flashStatus(`Оформление скопировано. Выделите другие слайды или песню и нажмите ${key('pasteLook') || '«Вставить оформление»'}`);
  }
  // Оформить слайд: своя тема пишется, только если без неё вышло бы не то
  function dress(item, slide, withCaps, whole) {
    if (clip.trans && !whole) slide.trans = clone(clip.trans); else delete slide.trans;
    if (!clip.texty || !TEXTY.includes(slide.k)) return;
    delete slide.theme;
    if (clip.theme && themeIdFor(Slides.themeKind(slide), item, slide) !== clip.theme) slide.theme = clip.theme;
    put(slide, 'tpl', whole ? '' : clip.tpl);
    put(slide, 'fmt', whole || !clip.fmt ? null : clone(clip.fmt));
    if (slide.k === 'custom') { // у своего слайда блоки — его содержимое: меняется только фон
      if (clip.look && slide.look) { slide.look.bg = clone(clip.look.bg); slide.look.media = clip.look.media ? clone(clip.look.media) : null; }
      return;
    }
    if (clip.look && !clip.custom) {
      const c = clone(clip.look);
      c.id = newId();
      if (!withCaps) { const drop = new Set(captions(c).map((o) => o.id)); c.objs = c.objs.filter((o) => !drop.has(o.id)); }
      slide.look = c;
    } else delete slide.look;
  }
  async function paste(target) {
    if (!clip) { flashStatus(`Сначала скопируйте оформление: правая кнопка по слайду или ${key('copyLook')}`); return; }
    const caps = clip.custom ? [] : captions(clip.look);
    const withCaps = caps.length ? await askYes('Перенести и надписи? В оформлении есть свой текст: «' + String(caps[0].text).slice(0, 60) + '». Без надписей перенесутся только фон, шрифты и расположение.', 'С надписями') : false;
    let n = 0;
    if (target.items) {
      for (const it of target.items) {
        if (clip.texty) { put(it, 'theme', clip.theme); put(it, 'tpl', clip.tpl); put(it, 'fmt', clip.fmt ? clone(clip.fmt) : null); }
        put(it, 'trans', clip.trans ? clone(clip.trans) : null);
        it.slides.forEach((s) => { dress(it, s, withCaps, true); n++; });
      }
    } else for (const x of target.slides) { dress(x.item, x.slide, withCaps, false); n++; }
    if (!n) return;
    saveLib();
    renderService();
    const ids = new Set(target.items ? target.items.flatMap((i) => i.slides.map((s) => s.id)) : target.slides.map((x) => x.slide.id));
    if (plShown && ids.has(plShown.sid)) showSlide(plShown.key, plShown.sid, plShown.view);
    flashStatus(`Оформление вставлено, слайдов: ${n} · Ctrl+Z — вернуть`);
  }

  /* ----- Объекты редактора тем ----- */
  function copyObj() {
    const o = teSelObjs()[0];
    if (!o) { flashStatus('Выберите объект, с которого взять оформление'); return; }
    const st = {};
    for (const k of o.kind === 'text' ? [...FONT, ...LETTERS, ...BOX] : BOX) if (o[k] !== undefined) st[k] = clone(o[k]);
    objClip = { kind: o.kind, st };
    flashStatus(`Вид объекта «${o.name}» скопирован`);
  }
  function pasteObj() {
    const list = teSelObjs();
    if (!objClip) { flashStatus('Сначала скопируйте оформление объекта'); return; }
    if (!list.length) { flashStatus('Выберите, на какой объект перенести оформление'); return; }
    teEdit(() => list.forEach((o) => {
      for (const k of Object.keys(objClip.st)) {
        if (o.kind !== 'text' && (FONT.includes(k) || (LETTERS.includes(k) && k !== 'glow'))) continue; // у фигуры букв нет
        if (o.kind === 'text' && objClip.kind !== 'text' && k === 'fill') continue; // заливка фигуры закрыла бы текст
        o[k] = clone(objClip.st[k]);
      }
    }), { insp: true });
  }

  /* ----- Что выделено: клавиши ----- */
  function target() {
    if (selFocus === 'items' && selItems.length) return { items: selectedItems().map((x) => x.item) };
    const slides = selectedSlides();
    return slides.length ? { slides } : null;
  }
  function doCopy() {
    if (tab === 'themes') { copyObj(); return; }
    const t = tab === 'service' ? target() : null;
    if (!t) { flashStatus('Выделите слайд или песню, с которой взять оформление'); return; }
    if (t.items) copyItem(t.items[0]); else copySlide(t.slides[0]);
  }
  function doPaste() {
    if (tab === 'themes') { pasteObj(); return; }
    const t = tab === 'service' ? target() : null;
    if (!t) { flashStatus('Выделите слайды или песню, куда вставить оформление'); return; }
    paste(t);
  }
  const slideItems = (item, slide) => [
    { label: 'Копировать оформление', key: key('copyLook'), title: 'Тема, шаблон, свой вид и переход этого слайда', fn: () => copySlide({ item, slide }) },
    { label: 'Вставить оформление' + (sel.length > 1 ? ` (${sel.length})` : ''), key: key('pasteLook'), disabled: !clip, fn: () => paste({ slides: selectedSlides() }) },
  ];
  const itemItems = (item) => [
    { label: 'Копировать оформление', key: key('copyLook'), title: 'Тема, шаблон и переход', fn: () => copyItem(item) },
    { label: 'Вставить оформление' + (selItems.length > 1 ? ` (${selItems.length})` : ''), key: key('pasteLook'), disabled: !clip, title: 'На все слайды', fn: () => paste({ items: selectedItems().map((x) => x.item) }) },
  ];
  const objItems = () => [
    { label: 'Копировать оформление', key: key('copyLook'), disabled: !teSelObjs().length, fn: copyObj },
    { label: 'Вставить оформление', key: key('pasteLook'), disabled: !objClip || !teSelObjs().length, fn: pasteObj },
  ];

  /* ----- Готовые стили текста: меняется только вид букв — не текст, шрифт, размер и место ----- */
  const colorOf = (o) => (o.tfill.type === 'gradient' ? o.tfill.a : o.tfill.color) || '#ffffff';
  // Свет ли это цвет: тёмному тексту — светлая обводка и подложка
  const light = (c) => { const m = /^#(..)(..)(..)/.exec(c || ''); return !m || parseInt(m[1], 16) * 0.3 + parseInt(m[2], 16) * 0.59 + parseInt(m[3], 16) * 0.11 > 128; };
  function base(o) {
    const c = colorOf(o);
    const back = light(c) ? '#000000' : '#ffffff';
    if (o.tfill.type === 'cut' || !(o.tfill.op > 0.05)) o.tfill = { ...o.tfill, type: 'color', op: 1, color: c };
    o.tstroke = { ...o.tstroke, w: 0, op: 1 };
    o.tshadow = { ...o.tshadow, on: false };
    o.plate = { ...o.plate, on: false };
    o.glow = { ...o.glow, on: false };
    return { c, back };
  }
  const STYLES = [
    ['clean', 'Чистый', (o) => { base(o); }],
    ['shadow', 'С тенью', (o) => { const { back } = base(o); o.tshadow = { on: true, color: back, op: 0.75, blur: 0.8, angle: 90, dist: 0.25 }; }],
    ['stroke', 'С обводкой', (o) => { const { back } = base(o); o.tstroke = { w: 0.28, color: back, op: 1 }; }],
    ['plate', 'На плашке', (o) => { const { back } = base(o); o.plate = { ...o.plate, on: true, mode: 'block', full: false, color: back, op: 0.6, blur: 0, pad: 2, radius: 1.5 }; }],
    ['lines', 'Полосы', (o) => { const { back } = base(o); o.plate = { ...o.plate, on: true, mode: 'lines', full: false, color: back, op: 0.75, blur: 0, pad: 1.2, radius: 0.6 }; }],
    ['glow', 'Свечение', (o) => { const { c } = base(o); o.tshadow = { on: true, color: c, op: 0.95, blur: 2.4, angle: 90, dist: 0 }; }],
    ['outline', 'Контур', (o) => { const { c } = base(o); o.tfill = { ...o.tfill, type: 'color', color: c, op: 0 }; o.tstroke = { w: 0.16, color: c, op: 1 }; }],
  ];
  if (!Array.isArray(settings.textStyles)) settings.textStyles = [];
  const own = () => settings.textStyles;
  const applyOwn = (s) => (o) => { for (const k of LETTERS) if (s.st[k]) o[k] = clone(s.st[k]); };
  // Показать на холсте, не меняя тему
  function peek(list, fn) {
    const was = list.map((o) => LETTERS.map((k) => o[k]));
    const back = () => list.forEach((o, i) => LETTERS.forEach((k, j) => { o[k] = was[i][j]; }));
    try { list.forEach(fn); teRenderCanvas(); } finally { back(); }
  }
  function css(o) { // образец «Аа» — тем же видом, что на слайде (примерно)
    const rgba = (c, op) => `color-mix(in srgb, ${c} ${Math.round((op == null ? 1 : op) * 100)}%, transparent)`;
    const c = colorOf(o);
    const p = o.plate || {};
    return { color: rgba(c, o.tfill.op), webkitTextStroke: o.tstroke.w > 0 ? `${Math.max(1, o.tstroke.w * 5)}px ${rgba(o.tstroke.color, o.tstroke.op)}` : '',
      paintOrder: 'stroke fill', textShadow: o.tshadow.on ? `0 ${o.tshadow.dist * 5}px ${Math.max(2, o.tshadow.blur * 3)}px ${rgba(o.tshadow.color, o.tshadow.op)}` : '',
      background: p.on ? rgba(p.color, p.op) : '', borderRadius: p.on ? (p.mode === 'lines' ? '2px' : '6px') : '', padding: p.on ? '1px 7px' : '' };
  }
  function strip(list) {
    const box = teEl('div', 'txs');
    const tile = (name, fn, s) => {
      const b = teEl('button', 'txs-b');
      const pic = teEl('span', 'txs-pic');
      const a = teEl('b', null, 'Аа');
      const probe = {};
      LETTERS.forEach((k) => { probe[k] = clone(list[0][k]); });
      fn(probe);
      Object.assign(a.style, css(probe));
      pic.append(a);
      pic.classList.toggle('dark', light(colorOf(probe)));
      const nm = teEl('span', 'txs-nm', name);
      if (s) nm.dataset.noi18n = '1';
      b.append(pic, nm);
      b.title = s ? 'Свой стиль. Правая кнопка — переименовать, заменить или удалить' : 'Меняет только вид букв: текст, шрифт, размер и место остаются';
      b.addEventListener('mouseenter', () => peek(list, fn));
      b.addEventListener('mouseleave', () => teRenderCanvas());
      b.addEventListener('click', () => teEdit(() => list.forEach(fn), { insp: true }));
      if (s) b.addEventListener('contextmenu', (e) => { e.preventDefault(); ownMenu(e, s, list[0]); });
      box.append(b);
    };
    STYLES.forEach(([, name, fn]) => tile(name, fn));
    own().forEach((s) => tile(s.name, applyOwn(s), s));
    const add = teEl('button', 'txs-b txs-add');
    add.append(teEl('span', 'txs-pic', '＋'), teEl('span', 'txs-nm', 'Свой стиль'));
    add.title = 'Запомнить вид букв этого текста как свой стиль';
    add.addEventListener('click', async () => {
      const name = await askName('Название стиля', `Стиль ${own().length + 1}`);
      if (!name) return;
      own().push({ id: newId(), name, st: grab(list[0]) });
      saveSettings();
      teRenderInsp();
    });
    box.append(add);
    return box;
  }
  const grab = (o) => Object.fromEntries(LETTERS.map((k) => [k, clone(o[k])]));
  function ownMenu(e, s, o) {
    showMenu(e, [
      { label: 'Переименовать…', fn: async () => { const n = await askName('Название стиля', s.name); if (n) { s.name = n; saveSettings(); teRenderInsp(); } } },
      { label: 'Заменить видом этого текста', fn: () => { s.st = grab(o); saveSettings(); teRenderInsp(); flashStatus(`Стиль «${s.name}» обновлён`); } },
      '-',
      { label: 'Удалить стиль', icon: 'trash', fn: () => {
        const i = own().indexOf(s);
        own().splice(i, 1);
        saveSettings();
        teRenderInsp();
        Notify.show({ kind: 'ok', text: `Стиль «${s.name}» удалён`, actions: [{ label: 'Вернуть', run: () => { own().splice(i, 0, s); saveSettings(); teRenderInsp(); } }] });
      } },
    ]);
  }
  return { copy: doCopy, paste: doPaste, slideItems, itemItems, objItems, strip, key, LETTERS };
})();
