/* «Пустой блок» в плейлисте — место под будущее содержимое (объявление, «тут будет видео», перерыв).
   Блок — обычная презентация в lib.items, только с item.blk = { icon } и без слайдов (kind 'block').
   Название — item.name, цвет — item.color (тот же, что «Цвет в списке»), иконка — item.blk.icon.
   В блок перетаскивают что угодно: файлы медиапула, песни и презентации, стихи из «Библии», источники, слайды —
   содержимое ложится в него копией, и дальше блок работает как обычная презентация (название, цвет и иконка остаются).
   Пустой блок на экран ничего не выводит: слайдов нет, переход стрелками к следующему пункту его пропускает.
   Всё сохраняется вместе с плейлистом (lib). Куда бросать (внутрь или между пунктами) — playlist.js: entryDropAt. */

const BLOCK_NAME = 'Пустой блок';
const isBlock = (item) => !!item && !!item.blk;
const blockEmpty = (item) => isBlock(item) && !item.slides.length;

// Иконки блока: рисуются цветом блока (currentColor)
const BLOCK_ICONS = {
  block: { t: 'Блок', d: '<rect x="1.8" y="1.8" width="12.4" height="12.4" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2.6 1.9"/>' },
  star: { t: 'Звезда', d: '<path d="M8 1.2l2.1 4.3 4.7.7-3.4 3.3.8 4.7L8 12l-4.2 2.2.8-4.7L1.2 6.2l4.7-.7z" fill="currentColor"/>' },
  heart: { t: 'Сердце', d: '<path d="M8 14.2S1.3 10 1.3 5.6A3.4 3.4 0 0 1 8 4.2a3.4 3.4 0 0 1 6.7 1.4C14.7 10 8 14.2 8 14.2z" fill="currentColor"/>' },
  cross: { t: 'Крест', d: '<path d="M6.8 1h2.4v3.6h3.4V7H9.2v8H6.8V7H3.4V4.6h3.4z" fill="currentColor"/>' },
  dove: { t: 'Голубь', d: '<path d="M1 8.6c2.2-.3 3.6.4 4.7 1.5L9 4.3c.6-1 1.7-1.6 2.9-1.6.9 0 1.6.4 2.1 1l1 .3-1 .6c-.1 3.7-2.7 6.8-6.6 7.6l-.9 2.3-1-2.1C3.7 12.2 1.8 10.8 1 8.6z" fill="currentColor"/>' },
  music: { t: 'Музыка', d: '<path d="M6 2.6l8-1.6v9.6a2.2 2.2 0 1 1-1.6-2.1V4.2L7.6 5.2v7a2.2 2.2 0 1 1-1.6-2.1z" fill="currentColor"/>' },
  mic: { t: 'Микрофон', d: '<rect x="5.4" y="1" width="5.2" height="8.6" rx="2.6" fill="currentColor"/><path d="M3.3 7.6a4.7 4.7 0 0 0 9.4 0M8 12.3V15M5.4 15h5.2" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round"/>' },
  book: { t: 'Книга', d: '<path d="M1 3c2.6-.9 4.9-.6 6.3.8v10.4C5.9 13 3.6 12.8 1 13.6zM15 3c-2.6-.9-4.9-.6-6.3.8v10.4c1.4-1.2 3.7-1.4 6.3-.6z" fill="currentColor"/>' },
  pray: { t: 'Молитва', d: '<path d="M7.4 1.6v7.2L4.6 14.6H2.4l1.9-4.3V6.4zM8.6 1.6v7.2l2.8 5.8h2.2l-1.9-4.3V6.4z" fill="currentColor"/>' },
  bell: { t: 'Колокол', d: '<path d="M8 1.2a1 1 0 0 1 1 1v.6a4.6 4.6 0 0 1 3.6 4.5v3.2l1.6 1.9H1.8l1.6-1.9V7.3A4.6 4.6 0 0 1 7 2.8v-.6a1 1 0 0 1 1-1zM6.2 13.4h3.6a1.8 1.8 0 0 1-3.6 0z" fill="currentColor"/>' },
  megaphone: { t: 'Объявление', d: '<path d="M1.2 6h2.6l7.4-4v12L3.8 10H1.2zM4.2 10.4l1.1 4h2L6.6 11zM12.6 5.6a2.6 2.6 0 0 1 0 4.8z" fill="currentColor"/>' },
  people: { t: 'Люди', d: '<circle cx="5.3" cy="4.4" r="2.5" fill="currentColor"/><circle cx="11.4" cy="5" r="2.1" fill="currentColor"/><path d="M.8 13.6c0-3 2-4.9 4.5-4.9s4.5 1.9 4.5 4.9zM10.8 13.6c0-1.7-.5-3.2-1.4-4.2a3.6 3.6 0 0 1 5.8 3.2v1z" fill="currentColor"/>' },
  child: { t: 'Дети', d: '<circle cx="8" cy="3.3" r="2.3" fill="currentColor"/><path d="M3 6.4l3.4.8h3.2l3.4-.8.4 1.4-3.2 1.1v2.3l1.4 4H9.9L8 11.3l-1.9 3.9H4.4l1.4-4V8.9L2.6 7.8z" fill="currentColor"/>' },
  cup: { t: 'Перерыв', d: '<path d="M1.6 5.4h9.6v4.2a3.6 3.6 0 0 1-3.6 3.6H5.2a3.6 3.6 0 0 1-3.6-3.6zM11.2 6.2h1a2.1 2.1 0 0 1 0 4.2h-1.3l.2-1.4h1.1a.7.7 0 0 0 0-1.4h-1zM1 14h11.6v1.2H1zM4.3 1c.9.9-.9 1.6 0 2.8M7 1c.9.9-.9 1.6 0 2.8" fill="currentColor" stroke="currentColor" stroke-width=".2"/>' },
  gift: { t: 'Подарок', d: '<path d="M1.4 5h13.2v3H1.4zM2.4 8.8h5v6.2h-5zM8.6 8.8h5v6.2h-5zM7.4 5V15h1.2V5zM8 5C6.6 2.3 3.4 2 3.6 3.6 3.8 5 6.4 5 8 5zm0 0c1.4-2.7 4.6-3 4.4-1.4C12.2 5 9.6 5 8 5z" fill="currentColor"/>' },
  money: { t: 'Пожертвования', d: '<path fill-rule="evenodd" d="M2.4 3.6h11.2A1.4 1.4 0 0 1 15 5v6a1.4 1.4 0 0 1-1.4 1.4H2.4A1.4 1.4 0 0 1 1 11V5a1.4 1.4 0 0 1 1.4-1.4zM8 5.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z" fill="currentColor"/>' },
  candle: { t: 'Свеча', d: '<path d="M8 1c1.4 1.6 1.6 2.8.9 3.7a1.2 1.2 0 0 1-1.8 0C6.4 3.8 6.6 2.6 8 1zM5.8 6.2h4.4V15H5.8z" fill="currentColor"/>' },
  video: { t: 'Видео', d: '<rect x="1" y="3.4" width="10" height="9.2" rx="1.6" fill="currentColor"/><path d="M11.8 7l3.2-2.2v6.4L11.8 9z" fill="currentColor"/>' },
  photo: { t: 'Фото', d: '<path fill-rule="evenodd" d="M1 4.6h3.2l1.3-2h5l1.3 2H15v9H1zM8 6.2a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2z" fill="currentColor"/>' },
  clock: { t: 'Время', d: '<circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 4.2V8l2.6 1.6" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>' },
  info: { t: 'Важно', d: '<path fill-rule="evenodd" d="M8 1.2a6.8 6.8 0 1 1 0 13.6A6.8 6.8 0 0 1 8 1.2zM7.1 3.6l.3 6h1.2l.3-6zM7 11.2V13h2v-1.8z" fill="currentColor"/>' },
  bolt: { t: 'Молния', d: '<path d="M9.4.8L2.6 9h4.2l-1.2 6.2L13.4 7H9.2z" fill="currentColor"/>' },
  flag: { t: 'Флаг', d: '<path d="M2.4 1h1.6v14H2.4zM4.6 1.8c3-1.2 5.2 1 8.8-.2v7.2c-3.6 1.2-5.8-1-8.8.2z" fill="currentColor"/>' },
  globe: { t: 'Миссия', d: '<circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M1.8 8h12.4M8 1.6c-2.4 3.6-2.4 9.2 0 12.8M8 1.6c2.4 3.6 2.4 9.2 0 12.8" stroke="currentColor" stroke-width="1.3" fill="none"/>' },
};
// Цвета блока: спокойные (как «Цвет в списке») и яркие, насыщенные
const BLOCK_COLORS = [...MARKS, '#ff1744', '#ff9100', '#ffea00', '#00e676', '#1de9b6', '#00b0ff', '#2962ff', '#d500f9', '#ff4081', '#76ff03'];

/* Свои иконки (lib.blkIcons: [{ id, name, src }]): картинка с диска, уменьшенная до 64×64 PNG, хранится в библиотеке —
   сохраняется вместе с плейлистами, видна во всех блоках. У блока — item.blk.icon = 'u:<id>'. Свои — в своих цветах */
const blkIcons = () => (lib && Array.isArray(lib.blkIcons) ? lib.blkIcons : []);
const blkIconOwn = (k) => (typeof k === 'string' && k.startsWith('u:') ? blkIcons().find((x) => x.id === k.slice(2)) || null : null);
// Всё для строки «Иконка» в меню (showMenu): встроенные, затем свои
function blockIconChoices() {
  return [
    ...Object.entries(BLOCK_ICONS).map(([k, ic]) => ({ k, t: ic.t, html: `<svg viewBox="0 0 16 16" aria-hidden="true">${ic.d}</svg>` })),
    ...blkIcons().map((x) => ({ k: 'u:' + x.id, t: x.name + ' · правая кнопка — удалить', own: true, html: `<img src="${x.src}" alt="" draggable="false">` })),
  ];
}
function blockIconEl(item) {
  const own = blkIconOwn(item.blk.icon);
  const s = Object.assign(document.createElement('span'), { className: 'ico blk-ico' + (own ? ' own' : '') });
  if (own) { s.append(Object.assign(document.createElement('img'), { src: own.src, alt: '', draggable: false })); return s; }
  const k = BLOCK_ICONS[item.blk.icon] ? item.blk.icon : 'block';
  if (item.color) s.style.color = item.color;
  s.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${BLOCK_ICONS[k].d}</svg>`;
  return s;
}
// «＋ Своя…»: выбрать картинки (PNG, JPG, SVG, ICO, WebP) — добавляются в набор; первая сразу ставится блоку
function blockIconAdd(item) {
  const inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*,.svg,.ico', multiple: true });
  inp.addEventListener('change', async () => {
    const added = [];
    for (const f of inp.files) {
      const src = await blockIconRead(f).catch(() => null);
      if (!src) { showNotice(`Не удалось открыть картинку «${f.name}»`, true); continue; }
      const same = blkIcons().find((x) => x.src === src); // ту же картинку второй раз не кладём
      if (same) { added.push(same); continue; }
      const ic = { id: newId(), name: f.name.replace(/\.[^.]+$/, ''), src };
      if (!Array.isArray(lib.blkIcons)) lib.blkIcons = [];
      lib.blkIcons.push(ic);
      added.push(ic);
    }
    if (!added.length) return;
    if (item) item.blk.icon = 'u:' + added[0].id;
    saveLib();
    renderService();
    flashStatus(added.length > 1 ? `Своих иконок добавлено: ${added.length}` : `Иконка «${added[0].name}» добавлена`);
  });
  inp.click();
}
// Картинка → PNG 64×64 (вписана по центру, прозрачный фон).
// Читаем в data: — адреса blob: политика безопасности окна (CSP img-src в index.html) не пускает
function blockIconRead(file) {
  return new Promise((ok, fail) => {
    const fr = new FileReader();
    fr.onerror = () => fail(new Error('read'));
    fr.onload = () => {
      let url = String(fr.result || '');
      // SVG без типа (иногда Windows не знает .svg) — иначе картинка не откроется
      if (/\.svg$/i.test(file.name) && !url.startsWith('data:image/svg')) url = url.replace(/^data:[^;,]*/, 'data:image/svg+xml');
      const im = new Image();
      im.onload = () => {
        try {
          const N = 64, c = Object.assign(document.createElement('canvas'), { width: N, height: N });
          const w = im.naturalWidth || N, h = im.naturalHeight || N, k = Math.min(N / w, N / h);
          c.getContext('2d').drawImage(im, (N - w * k) / 2, (N - h * k) / 2, w * k, h * k);
          ok(c.toDataURL('image/png'));
        } catch (e) { fail(e); }
      };
      im.onerror = () => fail(new Error('img'));
      im.src = url;
    };
    fr.readAsDataURL(file);
  });
}
// Убрать свою иконку из набора; блоки с ней получают обычную
async function blockIconRemove(k) {
  const own = blkIconOwn(k);
  if (!own) return;
  const used = Object.values(lib.items).filter((it) => isBlock(it) && it.blk.icon === k);
  if (!(await askYes(`Удалить свою иконку «${own.name}»?` + (used.length ? ` Блоков с ней: ${used.length} — у них станет обычная.` : ''), 'Удалить', true))) return;
  lib.blkIcons = blkIcons().filter((x) => x !== own);
  used.forEach((it) => { it.blk.icon = ''; });
  saveLib();
  renderService();
}

// «＋ Пустой блок» — в открытый плейлист, перед пунктом before (null — в конец). Решение владельца: блок — единственное,
// что создаётся прямо в плейлисте (правило PL_ONLY_DRAG его не касается: в нём ничего нет, он не живёт в библиотеке)
function addEmptyBlock(before) {
  const v = findView();
  if (!v || lib.view.kind !== 'pl') { showNotice('Пустой блок ставится в плейлист: откройте плейлист слева', true); return; }
  const it = { id: newId(), type: 'pres', kind: 'block', name: BLOCK_NAME, slides: [], blk: { icon: '' } };
  lib.items[it.id] = it;
  const eid = newId();
  const at = before ? v.entries.findIndex((x) => x.eid === before) : -1;
  v.entries.splice(at < 0 ? v.entries.length : at, 0, { eid, item: it.id });
  selItems = [eid];
  selFocus = 'items';
  saveLib();
  renderService();
  const row = contentRowEl(eid);
  if (row) { row.scrollIntoView({ block: 'nearest' }); if (window.UiMotion && UiMotion.cascade) UiMotion.cascade([row]); }
  flashStatus('Пустой блок · перетащите в него фото, видео, музыку, песню, место Писания или презентацию');
}

// Свойства блока в меню по правой кнопке: название, цвет (и свой), иконка, «Очистить блок»
function blockMenuItems(e, item) {
  return [
    { label: 'Переименовать блок…', fn: () => renamePres(item) },
    { label: 'Добавить файлы в блок…', title: 'Фото, видео, музыка, PowerPoint, PDF, песни, презентации — с компьютера прямо в блок, в библиотеку не попадают. Ещё их можно перетащить на блок из Проводника', fn: () => blockPickFiles(item) },
    { label: 'Цвет блока', colors: BLOCK_COLORS, value: item.color, fn: (c) => setMark(item, c) },
    { label: 'Свой цвет…', fn: () => blockColorPick(e, item) },
    { label: 'Иконка', icons: true, value: (blkIconOwn(item.blk.icon) || BLOCK_ICONS[item.blk.icon]) ? item.blk.icon : 'block', fn: (k) => { item.blk.icon = k === 'block' ? '' : k; saveLib(); renderService(); }, add: () => blockIconAdd(item), remove: (k) => blockIconRemove(k) },
    ...(item.slides.length ? [{ label: 'Очистить блок', title: 'Убрать содержимое — останется пустой блок (Ctrl+Z — вернуть)', fn: () => blockClear(item) }] : []),
    '-',
  ];
}
function blockColorPick(e, item) {
  if (typeof ColorPicker === 'undefined') return;
  const at = contentRowEl(blockEntryKey(item)) || document.querySelector(`#svcFeed .svc-item[data-key="${CSS.escape(blockEntryKey(item) || '')}"] .svc-ihead`);
  ColorPicker.open({ hex: item.color || '#00b0ff', at, onInput: (h) => { item.color = h; blockMarkAll(item); }, onClose: () => { saveLib(); renderService(); } });
}
const blockEntryKey = (item) => { const x = viewEntries().find((y) => y.item === item); return x ? x.key : ''; };
// Цвет меняют ползунком — перекрасить строки этого блока без перерисовки всего списка
function blockMarkAll(item) {
  const keys = new Set(viewEntries().concat(workEntries()).filter((y) => y.item === item).map((y) => y.key));
  document.querySelectorAll('#contentList .svc-sub[data-key], #svcFeed .svc-item[data-key]').forEach((el) => {
    if (!keys.has(el.dataset.key)) return;
    markEl(el, item);
    el.querySelectorAll('.blk-ico').forEach((i) => { i.style.color = item.color; });
  });
}
function blockClear(item) {
  item.slides = [];
  for (const k of ['song', 'bref', 'auto', 'trans', 'tpl', 'theme']) delete item[k];
  item.kind = 'block';
  saveLib();
  renderService();
}

/* ----- Заполнить блок ----- */

// parts — что бросили: [{ slides, from? }]; from — целая презентация (песня, стихи), её свойства переходят в пустой блок
function blockFill(item, parts) {
  parts = parts.filter((p) => p && p.slides && p.slides.length);
  if (!parts.length) return false;
  const wasEmpty = !item.slides.length;
  const one = parts.length === 1 && parts[0].from;
  if (wasEmpty && one) {
    // Песня, стихи, презентация целиком: тема, аранжировка, место Писания, автосмена — как у неё
    const skip = new Set(['id', 'name', 'color', 'blk', 'note', 'slides', 'type', 'layer']);
    for (const [k, val] of Object.entries(one)) if (!skip.has(k)) item[k] = JSON.parse(JSON.stringify(val));
  }
  // Название по умолчанию — берём у содержимого; своё название блока остаётся
  if (wasEmpty && item.name === BLOCK_NAME) {
    const names = parts.map((p) => (p.from ? p.from.name : p.name)).filter(Boolean);
    if (names.length) item.name = names.slice(0, 3).join(' + ') + (names.length > 3 ? ' …' : '');
  }
  for (const p of parts) item.slides.push(...Slides.copy(p.slides));
  touched(item);
  renderService();
  const n = parts.reduce((a, p) => a + p.slides.length, 0);
  flashStatus(`${n} сл. → блок «${item.name}» · Ctrl+Z — вернуть`);
  return true;
}

// Бросили над серединой блока (что — dropKind в playlist.js): пункты списка, стихи, источник
function blockDrop(e, what, x, view) {
  e.preventDefault();
  e.stopPropagation();
  const item = x.item;
  if (what === 'files') {
    // Файлы из Проводника — прямо в блок, в библиотеку не попадают
    const paths = [...e.dataTransfer.files].map((f) => window.api.pathForFile(f)).filter(Boolean);
    if (paths.length) blockFillOutside(item, paths);
    return true;
  }
  if (what === 'item') {
    const srcs = draggedItemIds(e).map((id) => lib.items[id]).filter((it) => it && it !== item);
    itemDrag = null;
    return blockFill(item, srcs.map((it) => ({ from: it, slides: it.slides })));
  }
  if (what === 'own') {
    // Пункт этого же плейлиста — переезжает в блок (его строка уходит из плейлиста)
    const keys = draggedEntryKeys(e).filter((k) => k !== x.key);
    itemDrag = null;
    const v = findView(view);
    const ents = keys.map((k) => entryByKey(k, view)).filter(Boolean);
    if (!v || !ents.length) return false;
    if (!blockFill(item, ents.map((y) => ({ from: y.item, slides: y.item.slides })))) { flashStatus('Там нет слайдов — блок остался пустым'); return false; }
    const gone = new Set(ents.map((y) => y.key));
    v.entries = v.entries.filter((y) => !gone.has(y.eid));
    ents.forEach((y) => dropIfUnused(y.item.id));
    saveLib();
    renderService();
    return true;
  }
  if (what === 'list') {
    if (e.dataTransfer.types.includes(SOURCE_DT)) {
      let s;
      try { s = JSON.parse(e.dataTransfer.getData(SOURCE_DT)); } catch { return false; }
      return !!s && !!s.type && blockFill(item, [{ name: s.label || 'Источник', slides: [srcSlide(s)] }]);
    }
    let d;
    try { d = JSON.parse(e.dataTransfer.getData(BIBLE_DT)); } catch { return false; }
    if (!bible) return false;
    const groups = Array.isArray(d.groups) ? d.groups : [d.keys];
    const parts = [];
    for (const keys of groups) {
      if (!Array.isArray(keys) || !keys.length) continue;
      const b = bibleSlidesFor(sortKeys(keys));
      if (b.slides.length) parts.push({ from: { kind: 'bible', name: b.name, slides: b.slides, bref: brefOf(b.keys) }, slides: b.slides });
    }
    return blockFill(item, parts);
  }
  return false;
}

// Файлы из медиапула, брошенные в блок (poolDrop в tools.js): фото, видео, музыка, PowerPoint — слайдами в блок
async function blockFillFiles(item, paths) {
  const res = await deckChoice(await window.api.describeFiles(paths, { slideWidth: slideWidth(), groupDecks: true, askPptx: true }));
  res.items.forEach((i) => { if (i.type === 'image' || i.type === 'video') i.fit = fitPool(i.path); });
  const its = res.items.map(fromFileItem);
  const ok = blockFill(item, its.map((it) => ({ name: it.name, slides: it.slides, from: its.length === 1 ? it : null })));
  showNotice(res.errors && res.errors.length ? 'Не удалось добавить: ' + res.errors.join('; ') : '', !!(res.errors && res.errors.length));
  return ok;
}

// Файлы снаружи (Проводник, рабочий стол): всё, что умеет «Добавить…» — фото, видео, музыка, PowerPoint, PDF,
// песни (текст, ChordPro, OpenLP…), презентации multiplayerSHOW. Ложатся только в блок — в библиотеку не добавляются.
// Темы из файлов блоку не нужны — о них сказать
async function blockFillOutside(item, paths) {
  return blockFillRes(item, await window.api.addRead(paths, { slideWidth: slideWidth(), groupDecks: true, askPptx: true }));
}
// «Добавить файлы в блок…» — то же окно, что «Добавить…», но всё ложится в блок
async function blockPickFiles(item) {
  return blockFillRes(item, await window.api.addPick({ slideWidth: slideWidth(), groupDecks: true, askPptx: true }));
}
// res — main.js add:read / add:pick: { media: { items, errors }, files: [{ name, ext, bytes | error }] }
async function blockFillRes(item, res) {
  if (!res) return false;
  await deckChoice(res.media);
  const bad = [...((res.media && res.media.errors) || [])];
  const songFiles = [];
  const pres = [];
  let themes = 0;
  for (const f of res.files || []) {
    if (f.ext === 'json' && f.bytes) {
      let d = null;
      try { d = JSON.parse(decodeText(f.bytes)); } catch { /* не JSON — песня */ }
      if (d && d.kind === 'presentation') { pres.push(...presFromData(d).items); continue; }
      if (d && d.kind === 'theme') { themes++; continue; }
    }
    songFiles.push(f);
  }
  const media = ((res.media && res.media.items) || []).map(fromFileItem);
  const sr = songFiles.length ? await songItemsFrom(songFiles) : { items: [], bad: [] };
  bad.push(...sr.bad);
  const its = [...media, ...sr.items, ...pres];
  const ok = blockFill(item, its.map((it) => ({ name: it.name, slides: it.slides, from: its.length === 1 ? it : null })));
  if (bad.length || themes) showNotice([bad.length && 'Не получилось: ' + bad.join('; '), themes && 'Темы в блок не кладутся — откройте их через «＋ → Добавить…»'].filter(Boolean).join('. '), true);
  else if (!ok) flashStatus('Там нет слайдов — блок остался пустым');
  return ok;
}
