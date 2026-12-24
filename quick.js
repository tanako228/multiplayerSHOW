/* ===== Быстрый поиск медиафайлов (Ctrl+S — окно, Ctrl+F — сразу поиск) =====
   Всё сразу: песни и презентации всех библиотек и плейлистов + файлы закреплённых папок
   медиапула и папки «Музыки» со всеми подпапками. Карты: точки и маршруты всех карт (Enter — открыть на «Картах»). Стрелки — выбор и предпросмотр,
   Ctrl+Enter — в выбранный плейлист (только плейлисты). Щелчок мимо окна — закрыть, крестик в строке — стереть запрос.
   Щелчок по строке — предпросмотр справа (у всего: песни, презентации, блоки, фото, видео, музыка, точки карт);
   двойной щелчок или Enter — открыть там, где лежит (библиотека или плейлист, карта, папка медиапула).
   Мышь простояла на строке полсекунды — всплывашка «где лежит» (все библиотеки и плейлисты).
   В строке — библиотека пункта; правая кнопка — «Открыть в библиотеке» (gotoItem) и «Показать в проводнике». */

const Q_ROW = 30; // высота строки списка (список рисуется только видимой частью — песен тысячи)
const Q_KINDS = [['all', 'Все'], ['song', 'Песни'], ['pres', 'Презентации'], ['image', 'Фото'], ['video', 'Видео'], ['audio', 'Музыка'], ['map', 'Карты'], ['block', 'Блоки'], ['cmd', 'Функции']];

let qAll = [];        // все пункты: { item } из библиотеки или { file } с диска
let qFiles = null;    // файлы с диска (читаются при открытии окна)
let qRes = [];        // найденное, по порядку
let qSel = 0;         // выбранная строка
let qKind = 'all';
let qPlId = '';       // в какой плейлист добавлять
let qText = new WeakMap(); // песня → её текст для поиска (считается раз за открытие окна)

// Один сравниватель на все сортировки: localeCompare с параметрами каждый раз собирает его заново — на тысячах песен это сотни мс
const Q_COLL = new Intl.Collator('ru', { numeric: true });
const quickOpen = () => !$('quick').hidden;
const qNorm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');

// Вид пункта для фильтра: песня, презентация, фото, видео, музыка
function qKindOf(r) {
  if (r.cmd) return 'cmd';
  if (r.mp) return 'map';
  if (r.item && typeof isBlock === 'function' && isBlock(r.item)) return 'block'; // пустые и заполненные блоки (plblock.js)
  if (r.file) return r.file.type === 'presentation' ? 'pres' : r.file.type;
  const k = r.item.kind;
  if (k === 'song') return 'song';
  if (k === 'audio') return 'audio';
  if (k === 'media') return r.item.slides.some((s) => s.k === 'video') ? 'video' : 'image';
  return 'pres';
}

// Подпись в строке: библиотека (или плейлист, если ни в одной библиотеке нет) и жанр
function qWhereShort(item) {
  const pl = itemPlaces(item);
  const libs = pl.filter((p) => p.kind === 'lib');
  const shown = libs.length ? libs : pl.slice(0, 1);
  const place = shown.length ? shown[0].name + (shown.length > 1 ? ` +${shown.length - 1}` : '') : '';
  return [place, item.song && item.song.genre].filter(Boolean).join(' · ') || Slides.PRES_NAMES[item.kind] || '';
}

// Закрыть поиск и показать пункт в его библиотеке
function qGoto(kind, id, item) {
  closeQuick();
  gotoItem(kind, id, item.id);
}

// Двойной щелчок, Enter: открыть там, где лежит. Пункт — в открытом сейчас списке, иначе в библиотеке, иначе в плейлисте;
// точка карты — на «Картах»; файл с диска — его папка в медиапуле
function qOpen(r = qRes[qSel]) {
  if (!r || r.head) return;
  if (r.cmd) { Cmds.run(r); return; }
  if (r.mp) { qMapGoto(r); return; }
  if (r.file) { qPoolGoto(r.file); return; }
  const places = itemPlaces(r.item);
  const v = lib.view || {};
  const p = places.find((x) => x.kind === v.kind && x.id === v.id) || places.find((x) => x.kind === 'lib') || places[0];
  if (!p) { qMsg('Нет ни в одной библиотеке и ни в одном плейлисте'); return; }
  qGoto(p.kind, p.id, r.item);
}

// Файл с диска — открыть его папку в медиапуле и выделить его
async function qPoolGoto(f) {
  closeQuick();
  setTab('service');
  if (!settings.poolOpen) togglePool();
  const dir = f.dir || parentDir(f.path);
  if (dir !== settings.poolCur) { poolSel = new Set(); poolAnchor = null; }
  settings.poolCur = dir;
  saveSettings();
  $('poolFilter').value = '';
  await renderPool();
  poolSelSet([f.path]);
  const t = poolTiles().find((x) => x.dataset.path === f.path);
  if (t) { t.scrollIntoView({ block: 'nearest' }); t.classList.add('found'); setTimeout(() => t.classList.remove('found'), 2000); }
}

// Правая кнопка по строке
function qMenu(e, i) {
  qPick(i);
  const r = qRes[i];
  if (!r || r.head) return;
  if (r.cmd) { showMenu(e, [{ label: 'Выполнить', key: 'Enter', fn: () => Cmds.run(r) }, ...(r.cmd.act ? [{ label: 'Назначить клавишу…', fn: () => { closeQuick(); openKeysAt(r.cmd.act); } }] : [])]); return; }
  const pl = lib.playlists.find((p) => p.id === qPlId);
  const add = pl ? [{ label: `Добавить в плейлист «${pl.name}»`, key: 'Ctrl+Enter', fn: quickAdd }] : [];
  if (r.file) { showMenu(e, [{ label: 'Открыть в медиапуле', key: 'Enter', fn: () => qPoolGoto(r.file) }, ...(add.length ? ['-', ...add] : []), ...revealItems(r.file.path)]); return; }
  if (r.mp) { showMenu(e, [{ label: `Открыть на карте «${r.mp.m.name}»`, key: 'Enter', fn: () => qMapGoto(r) }, ...(add.length ? ['-', ...add] : [])]); return; }
  const places = itemPlaces(r.item).map((p) => ({ label: `${p.kind === 'lib' ? 'Открыть в библиотеке' : 'Открыть в плейлисте'} «${p.name}»`, fn: () => qGoto(p.kind, p.id, r.item) }));
  showMenu(e, [
    ...(places.length ? places : [{ label: 'Нет ни в одной библиотеке', disabled: true, fn() {} }]),
    ...(add.length ? ['-', ...add] : []),
    ...(r.kind === 'song' ? [{ label: 'Изменить песню…', fn: () => { closeQuick(); openSongDialog(r.item); } }] : []),
    ...revealItems(itemPath(r.item)),
  ]);
}

function qCollect() {
  const items = Object.values(lib.items).filter((it) => it && Array.isArray(it.slides)).map((item) => ({ item, name: item.name || '' }));
  const files = (qFiles || []).map((file) => ({ file, name: file.name }));
  qAll = items.concat(files, qMapRows());
  qText = new WeakMap();
  for (const r of qAll) {
    r.kind = qKindOf(r);
    r.key = r.mp ? qNorm(r.name + ' ' + r.mp.m.name) : qNorm(r.name + ' ' + (r.item && r.item.song ? (r.item.song.number || '') + ' ' + (r.item.song.genre || '') : ''));
  }
  qAll.sort((a, b) => Q_COLL.compare(a.name, b.name));
}

// Карты (maps.js): каждая точка (город, место) и каждый маршрут — своя строка
function qMapRows() {
  if (typeof mpNorm !== 'function' || !lib || !Array.isArray(lib.maps)) return [];
  mpNorm();
  const out = [];
  for (const m of lib.maps) {
    for (const p of m.points) out.push({ mp: { m, pt: p }, name: p.name || '' });
    for (const r of m.routes) out.push({ mp: { m, rt: r }, name: r.name || '' });
  }
  return out;
}
const qMpText = (r) => (r.mp.pt ? qNorm(mpPtText(r.mp.pt)) : qNorm(r.mp.rt.stops.map((id) => (mpPt(r.mp.m, id) || {}).name || '').join(' ')));
const qMpTarget = (r) => (r.mp.pt ? { map: r.mp.m.id, pt: r.mp.pt.id, layout: r.mp.m.look.layout || 'side' } : { map: r.mp.m.id, route: r.mp.rt.id, layout: 'map' });

// Закрыть поиск и открыть точку (маршрут) на вкладке «Карты»
function qMapGoto(r) {
  closeQuick();
  setTab('maps');
  mpOpenMap(r.mp.m.id);
  mpSelect(r.mp.pt ? { kind: 'pt', id: r.mp.pt.id } : { kind: 'rt', id: r.mp.rt.id }, { center: true });
}

function qSongText(item) {
  if (!item.song && item.kind !== 'song') return '';
  if (!qText.has(item)) qText.set(item, qNorm(Slides.plain(item.song ? item.song.text : item.slides.map((s) => s.text || '').join('\n'))));
  return qText.get(item);
}

// Поиск: сначала точный номер песни, потом название с начала, потом в названии, потом в словах песни
function qSearch() {
  const q = qNorm($('qInput').value.trim());
  const words = q.split(/\s+/).filter(Boolean);
  const pool = qKind === 'all' ? qAll : qAll.filter((r) => r.kind === qKind);
  if (!words.length) qRes = pool;
  else {
    const tiers = [[], [], [], []];
    for (const r of pool) {
      if (r.item && r.item.song && r.item.song.number === q) tiers[0].push(r);
      else if (r.key.startsWith(q)) tiers[1].push(r);
      else if (words.every((w) => r.key.includes(w))) tiers[2].push(r);
      else if (r.item && words.every((w) => qSongText(r.item).includes(w))) tiers[3].push(r);
      else if (r.mp && words.every((w) => qMpText(r).includes(w))) tiers[3].push(r);
    }
    qRes = tiers.flat();
  }
  // Функции и настройки (cmdsearch.js) — отдельной частью под песнями и файлами
  if (qKind === 'cmd') qRes = words.length ? Cmds.find(q, words) : Cmds.list();
  else if (qKind === 'all' && words.length) {
    const cmds = Cmds.find(q, words).slice(0, 30);
    if (cmds.length) qRes = [...qRes, { head: true, name: 'Функции и настройки' }, ...cmds];
  }
  qSel = qRes[0] && qRes[0].head ? 1 : 0;
  $('qList').scrollTop = 0;
  qRenderKinds();
  qRenderList();
  qPreview();
}

function qRenderKinds() {
  $('qKinds').replaceChildren(...Q_KINDS.map(([k, name]) => {
    const n = k === 'cmd' ? Cmds.list().length : k === 'all' ? qAll.length : qAll.filter((r) => r.kind === k).length;
    const b = Object.assign(document.createElement('button'), { className: 'q-kind' + (k === qKind ? ' on' : ''), textContent: `${I18n.t(name)} ${n}` });
    b.addEventListener('click', () => { qKind = k; qSearch(); $('qInput').focus(); });
    return b;
  }));
  const found = qRes.filter((r) => !r.head).length;
  $('qCount').textContent = qFiles ? `Найдено: ${found}` : `Найдено: ${found} · читаю папки…`;
}

function qIcon(r) {
  if (r.cmd) return Icons.el(r.cmd.icon);
  if (r.mp) return r.mp.pt ? mpDot(MapView.colorOf(r.mp.pt), MapView.iconOf(r.mp.pt), 'q-mpdot') : Object.assign(mpEl('span', 'q-mpsw'), { style: '--c:' + r.mp.rt.color });
  if (r.item) return itemIcon(r.item);
  return ico({ image: 'image', video: 'video', audio: 'audio', presentation: 'deck' }[r.file.type] || 'custom');
}

// Рисуем только видимые строки
function qRenderList() {
  const list = $('qList');
  const box = $('qRows');
  box.style.height = qRes.length * Q_ROW + 'px';
  const from = Math.max(0, Math.floor(list.scrollTop / Q_ROW) - 5);
  const to = Math.min(qRes.length, from + Math.ceil(list.clientHeight / Q_ROW) + 10);
  const rows = [];
  for (let i = from; i < to; i++) {
    const r = qRes[i];
    const row = Object.assign(document.createElement('div'), { className: 'q-row' + (i === qSel ? ' sel' : '') });
    row.style.top = i * Q_ROW + 'px';
    if (r.head) { row.className = 'q-row q-headrow'; row.textContent = r.name; rows.push(row); continue; }
    const where = r.cmd ? r.cmd.key || r.cmd.where : r.mp ? 'Карта «' + r.mp.m.name + '»' : r.item ? qWhereShort(r.item) : baseName(r.file.dir || '');
    row.append(qIcon(r), Object.assign(document.createElement('span'), { className: 'n', textContent: r.name }),
      Object.assign(document.createElement('span'), { className: 'w', textContent: where }));
    row.addEventListener('mousedown', (e) => { e.preventDefault(); qTipHide(); if (e.button === 0 && i !== qSel) qPick(i); });
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); qMenu(e, i); });
    if (r.cmd) { row.classList.toggle('q-keyed', !!r.cmd.key); row.addEventListener('click', () => qOpen(r)); rows.push(row); continue; }
    row.addEventListener('dblclick', () => qOpen(r));
    row.addEventListener('mouseenter', () => qTipArm(row, r));
    row.addEventListener('mouseleave', qTipHide);
    rows.push(row);
  }
  if (!qRes.length) rows.push(Object.assign(document.createElement('div'), { className: 'q-none', textContent: qAll.length ? 'Ничего не найдено' : 'Пока нет ни песен, ни файлов' }));
  box.replaceChildren(...rows);
}

function qPick(i) {
  if (!qRes.length) return;
  const was = qSel;
  qSel = Math.max(0, Math.min(qRes.length - 1, i));
  if (qRes[qSel].head) qSel = qSel < was && qSel > 0 ? qSel - 1 : Math.min(qRes.length - 1, qSel + 1); // заголовок части не выбирается
  const list = $('qList');
  const top = qSel * Q_ROW;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (top + Q_ROW > list.scrollTop + list.clientHeight) list.scrollTop = top + Q_ROW - list.clientHeight;
  qRenderList();
  qPreview();
}

const qEl = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text || '' });

// Состав аранжировки: цветные части по порядку
function qChips(order) {
  const box = qEl('div', 'q-chips');
  for (const l of order) {
    const c = qEl('span', 'q-chip', l);
    const col = partColor(l);
    if (col) c.style.setProperty('--part', col);
    box.append(c);
  }
  return box;
}

function qSongPreview(box, item) {
  const s = item.song || { text: Songs.fromSlides(item.slides), arrangements: [], arr: '' };
  box.append(qEl('div', 'q-meta', [s.number ? '№ ' + s.number : '', s.genre ? 'Жанр: ' + s.genre : 'Жанр не указан'].filter(Boolean).join(' · ')));
  const arrs = s.arrangements || [];
  box.append(qEl('div', 'q-sub', arrs.length ? 'Аранжировки' : 'Порядок частей (по тексту)'));
  if (!arrs.length) box.append(qChips(Songs.parse(s.text).seq));
  for (const a of arrs) {
    const r = qEl('div', 'q-arr' + (a.id === s.arr ? ' cur' : ''));
    r.append(qEl('span', 'q-arrname', a.name + (a.id === s.arr ? ' — выбрана' : '')), qChips(a.order));
    box.append(r);
  }
  box.append(qEl('div', 'q-sub', 'Текст'));
  const text = qEl('div', 'q-text');
  for (const line of s.text.split('\n')) {
    const m = line.trim().match(Songs.MARK_RE);
    const d = qEl('div', m ? 'q-lbl' : '', line || ' ');
    if (m) { const col = partColor(m[1]); if (col) d.style.color = col; }
    text.append(d);
  }
  box.append(text);
}

function qPreview() {
  const box = $('qPrev');
  box.replaceChildren();
  const r = qRes[qSel];
  if (!r) return;
  box.append(qEl('h3', 'q-title', r.name));
  if (r.cmd) { Cmds.preview(box, r); return; }
  if (r.mp) { qMapPreview(box, r); return; }
  if (r.item) {
    // Где лежит — ссылки: щелчок открывает библиотеку (плейлист) и показывает в ней этот пункт
    const places = itemPlaces(r.item);
    const where = qEl('div', 'q-where', places.length ? '' : 'Нет ни в одной библиотеке');
    places.forEach((p) => {
      const a = qEl('button', 'q-place', (p.kind === 'lib' ? 'Библиотека «' : 'Плейлист «') + p.name + '»');
      a.title = 'Открыть и показать, где лежит';
      a.addEventListener('click', () => qGoto(p.kind, p.id, r.item));
      where.append(a);
    });
    box.append(where);
    if (r.kind === 'song') qSongPreview(box, r.item);
    else qItemPreview(box, r);
    return;
  }
  const f = r.file;
  if (f.type === 'image') box.append(Object.assign(document.createElement('img'), { className: 'q-media', src: f.url, alt: '' }));
  else if (f.type === 'video') box.append(Object.assign(document.createElement('video'), { className: 'q-media', src: f.url + '#t=0.1', muted: true, controls: true, preload: 'metadata' }));
  else if (f.type === 'audio') { box.append(qEl('div', 'q-big', '♪')); box.append(Object.assign(document.createElement('audio'), { src: f.url, controls: true, preload: 'none' })); }
  else box.append(qEl('div', 'q-big', '▤'), qEl('div', 'q-meta', 'Презентация PowerPoint — слайды появятся после добавления'));
  const w = qEl('div', 'q-where');
  const a = qEl('button', 'q-place', f.path);
  a.title = 'Показать в проводнике';
  a.addEventListener('click', () => revealFile(f.path));
  w.append(a);
  box.append(w);
}

// Презентация, блок, фото, видео, музыка из библиотеки: видео и музыку можно проиграть прямо здесь, слайды — миниатюрами
function qItemPreview(box, r) {
  const it = r.item;
  const n = it.slides.length;
  if (r.kind === 'block') {
    box.append(qEl('div', 'q-meta', n ? `Блок · слайдов: ${n}` : 'Пустой блок — место под будущее содержимое'));
    if (!n) { const ic = blockIconEl(it); ic.classList.add('q-blkico'); box.append(ic); return; }
  } else box.append(qEl('div', 'q-meta', `${Slides.PRES_NAMES[it.kind] || 'Презентация'} · слайдов: ${n}`));
  const one = n === 1 ? it.slides[0] : null;
  if (one && one.k === 'video' && one.url) { box.append(Object.assign(document.createElement('video'), { className: 'q-media', src: one.url + '#t=0.1', muted: true, controls: true, preload: 'metadata' })); return; }
  if (one && one.k === 'image' && one.url) { box.append(Object.assign(document.createElement('img'), { className: 'q-media', src: one.url, alt: '' })); return; }
  const audio = it.slides.filter((s) => s.k === 'audio' && s.url);
  for (const a of audio.slice(0, 6)) {
    if (audio.length > 1) box.append(qEl('div', 'q-sub', a.name || 'Музыка'));
    box.append(Object.assign(document.createElement('audio'), { src: a.url, controls: true, preload: 'none' }));
  }
  const rest = it.slides.filter((s) => s.k !== 'audio');
  if (!rest.length) return;
  const grid = qEl('div', 'svc-slides q-slides');
  rest.slice(0, 12).forEach((sl) => grid.append(slideThumb(it, sl)));
  box.append(grid);
  if (rest.length > 12) box.append(qEl('div', 'q-meta', `и ещё ${rest.length - 12}`));
}

function qMapPreview(box, r) {
  const { m, pt: p, rt } = r.mp;
  const where = qEl('div', 'q-where');
  const a = qEl('button', 'q-place', 'Карта «' + m.name + '»');
  a.title = 'Открыть на вкладке «Карты» (Enter)';
  a.addEventListener('click', () => qMapGoto(r));
  where.append(a);
  box.append(where);
  // Как будет на экране: слайд карты с этой точкой (маршрутом) — той же сценой, что миниатюры в ленте
  try {
    const sl = mpSlideOf(qMpTarget(r));
    const pic = slideThumb({ id: '', name: sl.name, kind: 'map', slides: [sl] }, sl);
    pic.classList.add('q-mapview');
    box.append(pic);
  } catch { /* карта не рисуется (удалили) — только описание */ }
  if (rt) {
    const stops = rt.stops.map((id) => mpPt(m, id)).filter(Boolean);
    box.append(qEl('div', 'q-meta', `Маршрут · остановок: ${stops.length}`));
    if (stops.length) box.append(qEl('div', 'q-sub', 'Остановки'), qEl('div', 'q-text', stops.map((s, i) => `${i + 1}. ${s.name}`).join('\n')));
    return;
  }
  const type = (MapView.TYPES || {})[p.type];
  box.append(qEl('div', 'q-meta', [type && (type.name || type), p.dates].filter(Boolean).join(' · ') || 'Точка на карте'));
  if (p.short) box.append(qEl('div', 'q-text', p.short));
  if (p.desc) box.append(qEl('div', 'q-text', p.desc));
  if (p.refs.length) box.append(qEl('div', 'q-sub', 'Места Писания'), qEl('div', 'q-text', p.refs.join('; ')));
  if (p.events.length) box.append(qEl('div', 'q-sub', 'События'), qEl('div', 'q-text', p.events.map((e) => e.t + (e.ref ? ' — ' + e.ref : '')).join('\n')));
}

/* Всплывашка «где лежит»: мышь простояла на строке полсекунды — все библиотеки и плейлисты пункта
   (у точки карты — карта, у файла — папка). Пропадает, как только мышь ушла, щёлкнули или прокрутили список */
let qTipT = 0;
function qTipArm(row, r) {
  clearTimeout(qTipT);
  qTipT = setTimeout(() => { if (row.isConnected && quickOpen()) qTipShow(row, r); }, 500);
}
function qTipHide() {
  clearTimeout(qTipT);
  const t = $('qTip');
  if (t) t.remove();
}
function qTipShow(row, r) {
  qTipHide();
  const tip = qEl('div', 'ui-pop q-tip');
  tip.id = 'qTip';
  tip.append(qEl('div', 'q-tip-h', 'Где лежит'));
  const line = (icon, text) => { const d = qEl('div', 'q-tip-row'); d.append(Icons.el(icon), qEl('span', '', text)); tip.append(d); };
  if (r.mp) line('map', 'Карта «' + r.mp.m.name + '»');
  else if (r.file) line('pool', r.file.dir || parentDir(r.file.path));
  else {
    const places = itemPlaces(r.item);
    places.forEach((p) => line(p.kind === 'lib' ? 'library' : 'playlist', (p.kind === 'lib' ? 'Библиотека «' : 'Плейлист «') + p.name + '»'));
    if (!places.length) tip.append(qEl('div', 'q-tip-row q-tip-none', 'Нет ни в одной библиотеке и ни в одном плейлисте'));
  }
  tip.append(qEl('div', 'q-tip-foot', 'Двойной щелчок — открыть там'));
  $('quick').append(tip);
  const q = $('quick').getBoundingClientRect();
  const rr = row.getBoundingClientRect();
  const tr = tip.getBoundingClientRect();
  const x = Math.min(rr.left - q.left + 40, q.width - tr.width - 8);
  const below = rr.bottom - q.top + 4;
  tip.style.left = Math.max(8, x) + 'px';
  tip.style.top = (below + tr.height <= q.height - 6 ? below : rr.top - q.top - tr.height - 4) + 'px';
}

function qRenderPl() {
  const s = $('qPl');
  if (!lib.playlists.some((p) => p.id === qPlId)) { const p = curPl(); qPlId = p ? p.id : ''; }
  s.replaceChildren(...lib.playlists.map((p) => Object.assign(document.createElement('option'), { value: p.id, textContent: p.name })));
  s.value = qPlId;
  s.disabled = !lib.playlists.length;
  $('qAdd').disabled = !lib.playlists.length;
}

// Выбранный пункт — в конец выбранного плейлиста, без вопросов
async function quickAdd() {
  const r = qRes[qSel];
  const pl = lib.playlists.find((p) => p.id === qPlId);
  if (!r || r.cmd || r.head) return;
  if (AirMode.deny()) return;
  if (!pl) { qMsg('Сначала создайте плейлист'); return; }
  let added = [];
  if (r.mp) { const sl = mpSlideOf(qMpTarget(r)); added = [{ id: newId(), type: 'pres', kind: 'map', name: sl.name, slides: [sl] }]; lib.items[added[0].id] = added[0]; }
  else if (r.item) added = [r.item];
  else {
    const res = await window.api.describeFiles([r.file.path], { slideWidth: slideWidth(), groupDecks: true });
    res.items.forEach((i) => { if (i.type === 'image' || i.type === 'video') i.fit = poolFitValue(); });
    if (res.errors.length) showNotice('Не удалось добавить: ' + res.errors.join('; '), true);
    added = res.items.map(fromFileItem);
    for (const it of added) { if (!it.kind) it.kind = Slides.presKind(it); lib.items[it.id] = it; }
  }
  if (!added.length) return;
  for (const it of added) pl.entries.push({ eid: newId(), item: it.id });
  lib.lastPl = pl.id;
  saveLib();
  renderService();
  qMsg(`Добавлено в «${pl.name}»: ${r.name}`);
  flashStatus(`«${r.name}» → плейлист «${pl.name}»`);
}

let qMsgTimer = 0;
function qMsg(t) {
  $('qMsg').textContent = t;
  clearTimeout(qMsgTimer);
  qMsgTimer = setTimeout(() => { $('qMsg').textContent = ''; }, 3000);
}

async function openQuick(focusSearch) {
  const was = quickOpen();
  $('quick').hidden = false;
  if (!was) {
    qCollect();
    Cmds.list(true);
    qRenderPl();
    qSearch();
    // Файлы с диска — каждый раз заново (папки могли поменяться), список песен виден сразу
    const roots = [...(settings.poolFolders || []), settings.musicRoot].filter(Boolean);
    window.api.poolScan(roots).then((files) => {
      qFiles = files || [];
      if (!quickOpen()) return;
      const cur = qRes[qSel];
      qCollect();
      qSearch();
      const i = cur ? qRes.indexOf(qRes.find((r) => (r.item && r.item === cur.item) || (r.file && cur.file && r.file.path === cur.file.path))) : -1;
      if (i > 0) qPick(i);
    });
  }
  qSyncClear();
  $('qInput').focus();
  if (focusSearch) $('qInput').select();
}

function closeQuick() {
  if (!quickOpen()) return;
  qTipHide();
  $('quick').hidden = true;
  $('qPrev').replaceChildren(); // остановить видео и звук предпросмотра
  if (document.activeElement && $('quick').contains(document.activeElement)) document.activeElement.blur();
}

const toggleQuick = () => (quickOpen() ? closeQuick() : openQuick(false));

// Лупа в строке вкладок — то же, что Ctrl+F (повторный щелчок закрывает)
$('quickBtn').addEventListener('click', () => (quickOpen() ? closeQuick() : openQuick(true)));
$('qInput').addEventListener('input', () => { qSyncClear(); qSearch(); });
// Крестик в строке поиска — стереть запрос целиком
const qSyncClear = () => { $('qClear').hidden = !$('qInput').value; };
$('qClear').addEventListener('click', () => { $('qInput').value = ''; qSyncClear(); qSearch(); $('qInput').focus(); });
$('qList').addEventListener('scroll', () => { qTipHide(); qRenderList(); });
$('qPl').addEventListener('change', () => { qPlId = $('qPl').value; $('qInput').focus(); });
$('qAdd').addEventListener('click', () => { quickAdd(); $('qInput').focus(); });

// Клавиши, пока окно открыто: стрелки, Ctrl+Enter, Esc, Tab — вид; остальное без Ctrl — в строку поиска
window.addEventListener('keydown', (e) => {
  if (!quickOpen() || document.querySelector('dialog[open]')) return;
  const page = Math.max(1, Math.floor($('qList').clientHeight / Q_ROW) - 1);
  const own = {
    ArrowDown: () => qPick(qSel + 1),
    ArrowUp: () => qPick(qSel - 1),
    PageDown: () => qPick(qSel + page),
    PageUp: () => qPick(qSel - page),
    Escape: () => closeQuick(),
    Enter: () => qOpen(),
    Tab: () => { const i = Q_KINDS.findIndex(([k]) => k === qKind); qKind = Q_KINDS[(i + (e.shiftKey ? Q_KINDS.length - 1 : 1)) % Q_KINDS.length][0]; qSearch(); },
  };
  let fn = !e.ctrlKey && !e.altKey ? own[e.code] || own[e.key] : null;
  if (e.ctrlKey && !e.altKey && !e.shiftKey && (e.code === 'Enter' || e.code === 'NumpadEnter')) fn = quickAdd;
  if (fn) { e.preventDefault(); e.stopPropagation(); fn(); return; }
  if (e.ctrlKey || e.altKey || /^F\d+$/.test(e.code)) return; // Ctrl+S, Ctrl+F и прочие сочетания — как обычно
  e.stopPropagation(); // пробел, стрелки влево/вправо и т. п. не листают слайды за окном
  if (e.target !== $('qInput') && e.target !== $('qPl')) $('qInput').focus();
}, true);

// Щелчок мимо окна — закрыть
document.addEventListener('pointerdown', (e) => {
  // Лупа сама закрывает по щелчку (иначе закрыли бы здесь, а её щелчок открыл бы снова)
  if (quickOpen() && !$('quick').contains(e.target) && !e.target.closest('dialog, .ctx-menu, #quickBtn')) closeQuick();
}, true);
