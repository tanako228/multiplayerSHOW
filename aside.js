/* ===== Рабочая область под «Предпросмотром» (правая колонка) =====
   Разделы .as-blk (слои, проигрыватель, макросы, таймеры, плашки, «Библия по голосу») лежат в #asBlks, над ними — ряд значков #asBar.
   Настройки — «Настройки → Общие → Правая колонка» (asForm), туда же ведёт меню раздела по правой кнопке (asOpenCfg):
     asideMode  'all' — открыто сколько угодно разделов; 'one' — всегда один, значки переключают
     asideOne   какой раздел открыт в режиме 'one' ('' — никакой)
     asideHide  убранные в значок разделы в режиме 'all'
     asidePin   true — «Предпросмотр» стоит на месте, прокручиваются только разделы; false — вся колонка целиком
     asideOrder порядок разделов и значков
     mcRowsG / mcRowsL — сколько рядов макросов видно (сетка / список), 0 — все; остальное — прокруткой внутри
   Показан ли раздел, решает только asShown(key); открыть / убрать — asShow / asHide. */
const BLK_NAMES = { layers: 'Слои', music: 'Проигрыватель', macros: 'Макросы', timers: 'Таймеры', lower: 'Плашки и бегущая строка', voice: 'Библия по голосу', show2: 'Второй показ' };
const asideEl = document.querySelector('aside');
const asideBlocks = () => [...document.querySelectorAll('#asBlks > .as-blk')];
const asBtns = () => [...document.querySelectorAll('#asBar > [data-as]')];

// Первый запуск новой колонки: плашки и «Библия по голосу» переехали сюда из верхней строки — значками,
// открытой остаётся только «Библия по голосу», если она уже стояла блоком под предпросмотром
if (!Array.isArray(settings.asideHide)) {
  settings.asideHide = settings.vcDock && settings.vcDockOpen !== false ? ['lower'] : ['lower', 'voice'];
  settings.vcDock = true;
  saveSettings();
}

// Раздел «Второй показ» появился позже — у всех сначала значком
if (!settings.asideShow2) { settings.asideShow2 = true; settings.asideHide.push('show2'); saveSettings(); }

const asOne = () => settings.asideMode === 'one';
const asShown = (key) => (asOne() ? settings.asideOne === key : !settings.asideHide.includes(key));

/* ---------- Порядок один на значки и разделы: тянуть значок вбок, раздел за ⠿ вверх-вниз или правой кнопкой по ⠿, шапке, значку ---------- */
function blkOrder() {
  const all = asideBlocks().map((b) => b.dataset.blk);
  const saved = Array.isArray(settings.asideOrder) ? settings.asideOrder.filter((k) => all.includes(k)) : [];
  return [...saved, ...all.filter((k) => !saved.includes(k))];
}
function blkApply() {
  const order = blkOrder();
  const pin = settings.asidePin !== false;
  asideEl.classList.toggle('as-pin', pin);
  asideEl.classList.toggle('as-one', asOne());
  asideBlocks().forEach((b) => {
    b.style.order = String(order.indexOf(b.dataset.blk) + 1);
    b.hidden = !asShown(b.dataset.blk);
  });
  asBtns().forEach((b) => { b.style.order = String(order.indexOf(b.dataset.as) + 1); });
  $('asBlks').hidden = !asideBlocks().some((b) => !b.hidden);
  asBarPaint();
  asMcFit();
  layoutPreview();
}
function blkMove(key, to) {
  const order = blkOrder().filter((k) => k !== key);
  order.splice(Math.max(0, Math.min(order.length, to)), 0, key);
  settings.asideOrder = order;
  saveSettings();
  blkApply();
}

/* ---------- Открыть, убрать в значок ---------- */
function asShow(key) {
  const was = asShown(key);
  if (asOne()) settings.asideOne = key;
  else settings.asideHide = settings.asideHide.filter((k) => k !== key);
  // Открыли значком — раздел виден целиком, а не одной свёрнутой шапкой
  if (!was && key === 'layers' && settings.lyFold) { settings.lyFold = false; lyFoldUi(); }
  if (!was && key === 'timers' && settings.tmFold) { settings.tmFold = false; tmRender(); }
  if (!was) saveSettings();
  blkApply();
  if (key === 'lower') ltbPaint();
  const b = asideBlocks().find((x) => x.dataset.blk === key);
  if (!was && window.UiMotion) UiMotion.cascade([b], { dy: 8 });
  b.scrollIntoView({ block: 'nearest' });
}
function asHide(key) {
  if (!asShown(key)) return;
  if (asOne()) settings.asideOne = '';
  else settings.asideHide = [...settings.asideHide, key];
  saveSettings();
  blkApply();
}
// Значок: «Библия по голосу» может быть и плавающим окном (voice.js) — тогда открывает и прячет его
function asToggle(key) {
  if (key === 'voice') { if (vcShown()) vcClose(); else vcOpen(); asBarPaint(); return; }
  if (asShown(key)) asHide(key); else asShow(key);
}
function asSetMode(mode) {
  if ((mode === 'one') === asOne()) return;
  if (mode === 'one') {
    // Остаётся верхний из открытых
    const first = blkOrder().find((k) => asShown(k)) || 'layers';
    settings.asideMode = 'one';
    settings.asideOne = '';
    asShow(first);
  } else {
    const cur = settings.asideOne;
    settings.asideMode = 'all';
    if (cur) settings.asideHide = settings.asideHide.filter((k) => k !== cur);
  }
  saveSettings();
  blkApply();
  if (asShown('voice') && vcDocked()) vcOpen();
  ltbPaint();
}

/* ---------- Ряд значков ---------- */
// Точка у значка — в разделе что-то идёт, даже если он убран
const asBusy = {
  layers: () => Object.values(layerOn).some(Boolean),
  music: () => { const a = typeof auState === 'function' && auState(); return (!!a && !a.paused) || (typeof SysPlayer !== 'undefined' && SysPlayer.playing()) || (typeof CastPlayer !== 'undefined' && CastPlayer.busy()); },
  macros: () => typeof mcRuns !== 'undefined' && mcRuns.size > 0,
  timers: () => typeof stRun !== 'undefined' && (lib.timers || []).some((t) => (stRun[t.id] || {}).run),
  lower: () => layerDefs().some((l) => l.kind === 'lower' && layerOn[l.id]),
  voice: () => typeof vcState !== 'undefined' && vcState === 'on',
  show2: () => typeof Show2 !== 'undefined' && Show2.on(),
};
function asBarPaint() {
  asBtns().forEach((b) => {
    const k = b.dataset.as;
    const on = k === 'voice' && typeof vcShown === 'function' ? vcShown() : asShown(k);
    if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on));
  });
}
function asTick() {
  if (typeof lib === 'undefined' || !lib || !asideEl.offsetParent) return;
  asBtns().forEach((b) => { const busy = asBusy[b.dataset.as](); if (b.classList.contains('busy') !== busy) b.classList.toggle('busy', busy); });
  if (asShown('lower') && ltbSig() !== ltbLast) ltbPaint();
}
setInterval(asTick, 500);

function blkMenu(e, key) {
  const order = blkOrder();
  const i = order.indexOf(key);
  const last = order.length - 1;
  const shown = key === 'voice' ? vcShown() : asShown(key);
  const rk = settings.mcQuickView === 'list' ? 'mcRowsL' : 'mcRowsG';
  showMenu(e, [
    { head: BLK_NAMES[key] || key },
    { label: shown ? 'Убрать в значок' : 'Открыть', fn: () => asToggle(key) },
    { label: 'Выше', disabled: i <= 0, fn: () => blkMove(key, i - 1) },
    { label: 'Ниже', disabled: i >= last, fn: () => blkMove(key, i + 1) },
    { label: 'В самый верх', disabled: i <= 0, fn: () => blkMove(key, 0) },
    { label: 'В самый низ', disabled: i >= last, fn: () => blkMove(key, last) },
    { label: 'Порядок как было', disabled: !settings.asideOrder, fn: () => { settings.asideOrder = null; saveSettings(); blkApply(); } },
    ...(key === 'macros' && !asOne() ? ['-', { head: 'Сколько рядов видно' },
      ...asRowOpts(rk).map(([v, t]) => ({ label: (settings[rk] === v ? '✓ ' : '') + t, fn: () => { settings[rk] = v; saveSettings(); asMcFit(); } }))] : []),
    '-',
    { label: 'Настроить рабочую область…', fn: () => asOpenCfg() },
  ]);
}

asBtns().forEach((b) => {
  b.addEventListener('click', () => asToggle(b.dataset.as));
  b.addEventListener('contextmenu', (e) => { e.preventDefault(); blkMenu(e, b.dataset.as); });
});

let blkDrag = '';
const blkMarks = () => [...asideBlocks(), ...asBtns()].forEach((b) => b.classList.remove('blk-before', 'blk-after', 'blk-drag'));

/* Значки переставляются мышью прямо в ряду; раздел встаёт на то же место под предпросмотром (порядок общий — asideOrder) */
asBtns().forEach((b) => {
  const key = b.dataset.as;
  b.draggable = true;
  b.addEventListener('dragstart', (e) => {
    blkDrag = key;
    e.dataTransfer.setData('application/x-cp-blk', key);
    e.dataTransfer.effectAllowed = 'move';
    requestAnimationFrame(() => b.classList.add('blk-drag'));
  });
  b.addEventListener('dragend', () => { blkDrag = ''; blkMarks(); });
  b.addEventListener('keydown', (e) => {
    if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    e.stopPropagation();
    blkMove(key, blkOrder().indexOf(key) + (e.key === 'ArrowLeft' ? -1 : 1));
    b.focus();
  });
});
// Куда встанет: ближайший к мыши значок, до его середины — перед ним, после — за ним (работает и в просвете, и правее последнего)
function asBarSpot(x) {
  const list = asBtns().sort((a, b) => a.style.order - b.style.order).map((b) => ({ b, r: b.getBoundingClientRect() }));
  const near = list.reduce((m, o) => (Math.abs(x - (o.r.left + o.r.width / 2)) < Math.abs(x - (m.r.left + m.r.width / 2)) ? o : m));
  return { b: near.b, after: x > near.r.left + near.r.width / 2 };
}
$('asBar').addEventListener('dragover', (e) => {
  if (!blkDrag || !e.dataTransfer.types.includes('application/x-cp-blk')) return;
  e.preventDefault();
  e.stopPropagation();
  const { b, after } = asBarSpot(e.clientX);
  asBtns().forEach((x) => { x.classList.toggle('blk-before', x === b && !after && b.dataset.as !== blkDrag); x.classList.toggle('blk-after', x === b && after && b.dataset.as !== blkDrag); });
});
$('asBar').addEventListener('dragleave', (e) => { if (!$('asBar').contains(e.relatedTarget)) asBtns().forEach((x) => x.classList.remove('blk-before', 'blk-after')); });
$('asBar').addEventListener('drop', (e) => {
  if (!blkDrag || !e.dataTransfer.types.includes('application/x-cp-blk')) return;
  e.preventDefault();
  e.stopPropagation();
  const { b, after } = asBarSpot(e.clientX);
  const from = blkDrag;
  blkDrag = '';
  blkMarks();
  if (b.dataset.as === from) return;
  const order = blkOrder().filter((k) => k !== from);
  blkMove(from, order.indexOf(b.dataset.as) + (after ? 1 : 0));
});
asideBlocks().forEach((b) => {
  const key = b.dataset.blk;
  const g = Object.assign(document.createElement('button'), { className: 'blk-grip', textContent: '⠿', draggable: true, title: `Потяните, чтобы переставить блок «${BLK_NAMES[key] || key}» выше или ниже. Правая кнопка — меню` });
  g.setAttribute('aria-label', `Переставить блок «${BLK_NAMES[key] || key}»`);
  g.addEventListener('dragstart', (e) => {
    blkDrag = key;
    e.dataTransfer.setData('application/x-cp-blk', key);
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setDragImage(b, 10, 10); } catch { /* не страшно */ }
    requestAnimationFrame(() => b.classList.add('blk-drag'));
  });
  g.addEventListener('dragend', () => { blkDrag = ''; blkMarks(); });
  g.addEventListener('contextmenu', (e) => { e.preventDefault(); blkMenu(e, key); });
  g.addEventListener('keydown', (e) => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    e.stopPropagation();
    blkMove(key, blkOrder().indexOf(key) + (e.key === 'ArrowUp' ? -1 : 1));
    g.focus();
  });
  b.prepend(g);
  // × — убрать раздел в значок; у «Библии по голосу» он свой (voice.js), у проигрывателя шапки нет — в первой строке
  const head = b.querySelector(':scope > .ly-head');
  const line = head || (key === 'music' ? $('player').querySelector('.pm-top') : null);
  if (line) {
    const x = Object.assign(document.createElement('button'), { className: 'blk-x', textContent: '×', title: 'Убрать в значок. Открыть снова — щелчок по значку под предпросмотром' });
    x.setAttribute('aria-label', 'Убрать в значок');
    x.addEventListener('click', () => asHide(key));
    if (head) line.append(x); else line.lastElementChild.before(x); // у проигрывателя последняя — «играть»
  }
  if (head) head.addEventListener('contextmenu', (e) => { if (e.defaultPrevented) return; e.preventDefault(); blkMenu(e, key); });
  b.addEventListener('dragover', (e) => {
    if (!blkDrag || !e.dataTransfer.types.includes('application/x-cp-blk')) return;
    e.preventDefault();
    e.stopPropagation();
    blkMarks();
    if (blkDrag === key) return;
    const r = b.getBoundingClientRect();
    b.classList.add(e.clientY > r.top + r.height / 2 ? 'blk-after' : 'blk-before');
  });
  b.addEventListener('drop', (e) => {
    if (!blkDrag || !e.dataTransfer.types.includes('application/x-cp-blk')) return;
    e.preventDefault();
    e.stopPropagation();
    const after = b.classList.contains('blk-after');
    const from = blkDrag;
    blkDrag = '';
    blkMarks();
    if (from === key) return;
    const order = blkOrder().filter((k) => k !== from);
    blkMove(from, order.indexOf(key) + (after ? 1 : 0));
  });
});

/* ---------- Закреплённый «Предпросмотр» ----------
   Самая большая высота картинки, чтобы под ней осталось место разделам (layoutPreview в renderer.js берёт отсюда предел).
   Колонку растянули вширь — картинка упрётся в предел и встанет по центру поля, а не вытеснит разделы */
const AS_ROOM = 170;
function asPrevCap() {
  if (settings.asidePin === false || !asideEl.clientHeight) return Infinity;
  const chrome = prevWrap.closest('aside > div').offsetHeight - prevWrap.offsetHeight + $('asBar').offsetHeight;
  const room = $('asBlks').hidden ? 0 : AS_ROOM;
  return Math.max(120, asideEl.clientHeight - 28 - 24 - chrome - room);
}
new ResizeObserver(() => { if (settings.asidePin !== false) layoutPreview(); }).observe(asideEl);

/* ---------- Макросы: блок ростом с содержимое, но не выше заданного числа рядов ---------- */
function asMcFit() {
  const body = $('mcqBody');
  if (!body) return;
  const n = asOne() ? 0 : Number(settings[settings.mcQuickView === 'list' ? 'mcRowsL' : 'mcRowsG']) || 0;
  const tops = n && body.offsetParent ? [...new Set([...body.querySelectorAll('.mcq')].map((x) => x.offsetTop))] : [];
  // Рядов больше — виден краешек следующего: понятно, что можно прокрутить
  const h = tops.length > n && n ? tops[n] - tops[0] + 14 + 'px' : '';
  if (body.style.maxHeight !== h) body.style.maxHeight = h;
}
let asMcW = 0;
new ResizeObserver(() => { const w = $('mcqBody').clientWidth; if (w !== asMcW) { asMcW = w; asMcFit(); } }).observe($('mcqBody'));

/* ---------- Плашки и бегущая строка: показать и убрать, не открывая окно (само окно — ltOpen в service.js) ---------- */
let ltbLast = '';
const ltbLive = () => { const l = layerDefs().find((x) => x.kind === 'lower'); const x = l && layerOn[l.id]; return x && x.content.type === 'lower' ? x.content.ltId || '' : ''; };
const ltbSig = () => JSON.stringify([ltbLive(), (lib.lowerThirds || []).map((p) => [p.id, p.name, p.kind, p.title, p.sub]), layerDefs().filter((l) => l.kind === 'lower').map((l) => { const o = layerOn[l.id] && ovShown[l.id]; return o ? o.view + '|' + o.key : ''; })]);
function ltbPaint() {
  if (typeof lib === 'undefined' || !lib || !asShown('lower')) return;
  ltbLast = ltbSig();
  const box = $('ltbRows');
  const live = ltbLive();
  const row = (name, sub, on, toggle, open, can = true) => {
    const r = svEl('div', 'ltb-row' + (on ? ' on' : ''));
    const t = svEl('span', 'ltb-t');
    const nm = svEl('b', '', name);
    nm.dataset.noi18n = '';
    t.append(nm);
    if (sub) { const s = svEl('small', '', sub); s.dataset.noi18n = ''; t.append(s); }
    const b = svBtn(on ? 'Убрать' : 'Показать', toggle, on ? 'on' : '');
    b.disabled = !can;
    const o = svBtn('Открыть', open.fn);
    o.title = open.tip;
    r.append(t, b, o);
    return r;
  };
  const L = lib.lowerThirds || [];
  const rows = L.map((p, i) => {
    const r = row(p.name, [p.title, p.sub].filter(Boolean).join(' · '), p.id === live, () => { if (p.id === ltbLive()) ltHide(); else ltShow(p); ltbPaint(); },
      { fn: () => { ltSel = p.id; ltOpen(); }, tip: 'Открыть в окне «Плашки и бегущая строка»: текст, вид, цвета' });
    r.title = 'Двойной щелчок — изменить, правая кнопка — меню';
    r.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) { ltSel = p.id; ltOpen(); } });
    r.addEventListener('contextmenu', (e) => { e.preventDefault(); ltMenu(e, p, i); });
    return r;
  });
  // Презентации, отправленные в слой «Плашки»
  const pres = ltPres().map((x) => {
    const on = ltPresLive(x);
    const first = x.item.slides.find((s) => s.k !== 'audio');
    return row(x.item.name, x.where, on, () => { if (ltPresLive(x)) ltPresHide(x); else ltPresShow(x, first.id); ltbPaint(); },
      { fn: () => ltPresGoto(x), tip: 'Открыть в библиотеке: показать, где лежит, и слайды в ленте. На экран ничего не выводится' }, on || !!first);
  });
  if (!rows.length && !pres.length) rows.push(svEl('div', 'tm-empty', 'Плашек ещё нет — нажмите «＋ Плашка»: имя проповедника, объявление, бегущая строка.'));
  box.replaceChildren(...rows, ...pres);
}
$('ltbAdd').addEventListener('click', (e) => showMenu(e, LT_TPL.map((t) => ({ label: t.name, fn: () => { ltAdd(t); ltOpen(); } }))));
$('ltbEdit').addEventListener('click', () => ltOpen());
$('ltBox').addEventListener('pointerenter', () => ltbPaint()); // презентацию могли только что отправить в слой «Плашки»

/* ---------- Настройка рабочей области («Настройки → Общие → Правая колонка») ---------- */
function asRowOpts(k) { return [...(k === 'mcRowsL' ? [3, 4, 6, 8, 12] : [1, 2, 3, 4, 5]).map((n) => [n, String(n)]), [0, 'Все']]; }
function asForm(box) {
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text || '' });
  const field = (label, tip, ctl, tag = 'div') => {
    const f = el(tag, 'field');
    const s = el('span', '', label + ' ');
    const i = el('span', 'info-i', '?');
    i.title = tip;
    s.append(i);
    f.append(s, ctl);
    return f;
  };
  const again = () => document.querySelectorAll('.as-form').forEach((f) => asForm(f));
  const seg = el('div', 'te-seg');
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', 'Разделы под предпросмотром');
  for (const [v, t] of [['all', 'Несколько'], ['one', 'По одному']]) {
    const b = el('button', '', t);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(asOne() === (v === 'one')));
    b.addEventListener('click', () => { asSetMode(v); again(); });
    seg.append(b);
  }
  const pin = Object.assign(el('input'), { type: 'checkbox', checked: settings.asidePin !== false });
  pin.addEventListener('change', () => { settings.asidePin = pin.checked; saveSettings(); asideEl.scrollTop = 0; blkApply(); again(); });
  const rows = (k) => {
    const s = el('select');
    for (const [v, t] of asRowOpts(k)) s.append(Object.assign(el('option', '', t), { value: v }));
    s.value = String(settings[k]);
    s.addEventListener('change', () => { settings[k] = Number(s.value); saveSettings(); asMcFit(); again(); });
    return s;
  };
  // Музыка других программ — только Windows (sysplayer.js); выключатель вида .sw, как в остальных строках
  const sys = Object.assign(el('input', 'sw'), { type: 'checkbox', checked: settings.sysPlayer !== false });
  sys.addEventListener('change', () => SysPlayer.set(sys.checked));
  const back = el('button', '', 'Вернуть');
  back.type = 'button';
  back.addEventListener('click', () => {
    Object.assign(settings, { asideMode: 'all', asideOne: 'layers', asideHide: ['lower', 'voice'], asideOrder: null, asidePin: true, mcRowsG: DEFAULTS.mcRowsG, mcRowsL: DEFAULTS.mcRowsL });
    saveSettings();
    blkApply();
    again();
  });
  const list = [
    field('Разделы под предпросмотром', '«Несколько» — открыто сколько угодно разделов, лишние убираются в значок крестиком.\n\n«По одному» — под предпросмотром всегда один раздел, значки переключают: слои, проигрыватель, макросы, таймеры, плашки, Библия по голосу.', seg),
    field('Предпросмотр всегда на месте', 'Включено — картинка стоит, прокручиваются только разделы под ней. Выключено — вся колонка прокручивается целиком.', pin, 'label'),
    ...(asOne() ? [] : [
      field('Рядов макросов: сеткой', 'Блок «Макросы» сам растёт с их числом, но не выше этого. Остальные макросы — прокруткой внутри блока.', rows('mcRowsG'), 'label'),
      field('Рядов макросов: списком', 'Блок «Макросы» сам растёт с их числом, но не выше этого. Остальные макросы — прокруткой внутри блока.', rows('mcRowsL'), 'label'),
    ]),
    ...(window.api.sysMediaWatch && /Windows/.test(navigator.userAgent) ? [field('Музыка с компьютера', 'YouTube в браузере, YouTube Music, Spotify и другие программы: пока там играет музыка, под «Предпросмотром» есть её плеер — пауза, перемотка, дальше, громкость. Играет несколько программ — выбор в ☰.\n\nЗвук идёт из самой программы. Очередь «что дальше» программы не сообщают, есть только «Следующая»', sys, 'label')] : []),
    field('Рабочая область как было', 'Все разделы открыты, плашки и «Библия по голосу» — значками, порядок обычный.', back),
  ];
  const head = box.querySelector(':scope > h2');
  box.classList.add('as-form');
  box.replaceChildren(...(head ? [head] : []), ...list);
  if (window.Glide) Glide.seg(seg);
}
// Пункт меню раздела «Настроить рабочую область…» — сразу к этим настройкам: «Настройки → Общие → Правая колонка»
function asOpenCfg() {
  openSettings('output');
  const box = $('asSet');
  box.scrollIntoView({ block: 'center' });
  box.classList.add('cmd-found');
  setTimeout(() => box.classList.remove('cmd-found'), 2200);
}

blkApply();
if ($('asSet')) asForm($('asSet'));
