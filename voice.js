/* ===== Библия по голосу (окно оператора) =====
   Программа слушает проповедника (микрофон → скрытое окно voice.html → Vosk, без интернета; voicesrv.js)
   и, когда он называет место («Иоанна три шестнадцать», «Римлянам 8:28», «шестнадцатый стих третьей главы
   от Иоанна», «John three sixteen»), предлагает оператору этот стих одной кнопкой «Показать».
   Сам на экран ничего не выводит. Панель — плавающая #vcPanel (тянуть за шапку, место — settings.vcPos) или блок #vcBox
   под предпросмотром (settings.vcDock, кнопка в шапке панели). Рисуется в vcHost() — одно и то же в обоих местах.
   Настройки — settings.voice = { lang: 'ru'|'en'|'de', mic: { id, label } }. Разбор речи — vcFind (числа словами → цифры). */

let vcState = 'off'; // off | loading | on | error
let vcHeard = '';    // последнее услышанное (частично)
const VC_KEEP = 40;  // сколько мест держать в списке (видно одно целиком и половину следующего, остальные — прокруткой)
let vcSugs = [];     // [{ bi, ci, v1, v2, ref, text, at }] — найденные места, новые сверху
let vcModels = null; // из voicesrv: { models: [{ id, name, mb, have }] }
let vcGetting = null; // { lang, got, total, unpack }
let vcLevel = 0;      // громкость микрофона 0–1 (полоска)
let vcErr = '';       // почему не включилось — видно в самой панели, а не только во всплывающем сообщении
let vcWarn = '';      // предупреждение при работе (взят другой микрофон, нет звука)
const vcOn = () => vcState === 'on' || vcState === 'loading';
const vcCfg = () => { if (!settings.voice || typeof settings.voice !== 'object') settings.voice = { lang: 'ru', mic: null }; return settings.voice; };


// Место → стих текущего перевода; null — такого нет
function vcResolve(r) {
  if (!bible || !bible.books) return null;
  let bi = r.bi != null ? r.bi : bible.books.findIndex((b) => b.canon === r.canon);
  if (bi < 0) bi = Bible.findBook(bible, Bible.canonName(r.canon));
  if (bi < 0) return null;
  const book = bible.books[bi];
  let { ch, v1, v2 } = r;
  // Книга из одной главы: одно число — это стих («Иуды 3»)
  if (book.chapters.length === 1 && !v1 && ch > 1) { v1 = ch; v2 = ch; ch = 1; }
  const chap = book.chapters[ch - 1];
  if (!chap || !chap.length) return null;
  if (v1 && !chap[v1 - 1]) return null;
  if (!v1) { v1 = 1; v2 = 0; }
  const last = v2 ? Math.min(v2, chap.length) : v1;
  const ref = `${book.name} ${ch}` + (r.v1 || book.chapters.length === 1 ? `:${v1}${last > v1 ? '–' + last : ''}` : '');
  return { bi, ci: ch - 1, v1, v2: last, whole: !r.v1 && book.chapters.length > 1, ref, text: chap[v1 - 1] || '' };
}

/* ---------- Связь с распознаванием ---------- */

window.api.onVoiceText((m) => {
  if (!m) return;
  if (m.level != null) { vcLevel = m.level; const l = document.querySelector('.vc-ui .vc-lvl > i'); if (l) { l.style.width = Math.min(100, m.level * 160) + '%'; l.parentNode.classList.toggle('clip', !!m.clip); l.parentNode.title = 'Уровень после автоусиления' + (m.gain ? ` (×${m.gain})` : '') + (m.clip ? ' — вход перегружен!' : ''); } return; }
  if (m.warn) { vcWarn = m.warn; flashStatus('Голос: ' + m.warn); vcPaint(); return; }
  if (m.state) {
    vcState = m.state === 'off' ? 'off' : m.state;
    if (m.state === 'error') vcErr = m.error || 'ошибка';
    if (m.state === 'error') showNotice('Библия по голосу: ' + (m.error || 'ошибка') + (/Permission|NotAllowed|NotFound|device/i.test(m.error || '') ? ' — проверьте микрофон (Параметры Windows → Конфиденциальность → Микрофон)' : ''), true);
    vcPaint();
    return;
  }
  if (!m.text) return;
  vcHeard = m.text;
  vsFeed(m.text, m.final); // поиск места по словам (ниже)
  // Места ищем и в частичном тексте (быстрее), повтор того же места за 40 с — просто поднимается наверх
  // vcHear (voiceparse.js): склейка с прошлой фразой и два контекста. Запасные догадки («или») кладём первыми —
  // они уходят под вероятное место
  const found = vcHear(m.text, m.final);
  for (const r of [...found.filter((y) => y.alt), ...found.filter((y) => !y.alt)]) {
    const x = vcResolve(r);
    if (!x) continue;
    const old = vcSugs.findIndex((s) => s.ref === x.ref);
    if (old >= 0) { const [s] = vcSugs.splice(old, 1); if (Date.now() - s.at < 40000 && !m.final) { vcSugs.unshift(s); continue; } }
    else if (m.final && !r.alt) flashStatus((r.ctx ? 'Голос (та же глава): ' : 'Голос: ') + x.ref);
    // Сначала прозвучала только глава («Иоанна три…»), потом стих — главу из списка убираем
    if (!x.whole) vcSugs = vcSugs.filter((y) => !(y.whole && y.bi === x.bi && y.ci === x.ci && Date.now() - y.at < 20000));
    if (r.ctx) x.ctx = true; // карточка «та же глава»
    if (r.alt) x.alt = true; // карточка «или»: второй контекст
    vcSugs.unshift({ ...x, at: Date.now() });
    // Память о месте — по окончательному тексту (частичный приходит много раз); догадка «или» её не двигает
    if (m.final && !r.alt) vcCtxSet(x.bi, x.ci, x.whole ? 0 : x.v2, r.ctx ? 'ctx' : x.whole ? 'whole' : 'voice');
  }
  vcSugs = vcSugs.slice(0, VC_KEEP);
  vcPaint(true);
});
window.api.onVoiceProgress((p) => { vcGetting = p; vcPaint(); });

async function vcStart() {
  const c = vcCfg();
  vcErr = '';
  vcWarn = '';
  if (typeof vsPrep === 'function') vsPrep();
  vcState = 'loading'; // сразу — нажатие видно, пока main готовит модель
  vcPaint();
  let r;
  try {
    vcModels = await window.api.voiceState();
    const m = vcModels.models.find((x) => x.id === c.lang);
    if (!m || !m.have) { vcState = 'off'; vcPaint(); return; }
    r = await window.api.voiceStart({ lang: c.lang, mic: c.mic && c.mic.id, label: c.mic && c.mic.label });
  } catch (err) { r = { ok: false, error: err.message }; }
  if (!r.ok) { vcState = 'error'; vcErr = r.error || 'не включилось'; showNotice('Библия по голосу: ' + vcErr, true); }
  vcPaint();
}
async function vcStop(why) { await window.api.voiceStop(why || ''); vcState = 'off'; vcPaint(); }
// Повторное нажатие сразу после «Вкл» (двойной щелчок, «ещё раз, раз не видно») выключало распознавание,
// пока модель грузилась, — 2 с после нажатия кнопка и клавиша ничего не делают
let vcTapAt = 0;
const vcTap = () => { if (Date.now() - vcTapAt < 2000) return false; vcTapAt = Date.now(); return true; };
function vcToggle(why) { if (!vcTap()) return; if (vcOn()) vcStop(why || 'клавиша'); else { vcOpen(); vcStart(); } }

// Показать место: глава во вкладке «Библия» и стихи на экран
function vcShow(s) {
  if (!s || !bible) return;
  vcCtxSet(s.bi, s.ci, s.whole ? 0 : s.v2, 'shown');
  openChapter(s.bi, s.ci);
  if (s.whole) { flashStatus(`Открыта глава: ${s.ref}`); return; }
  // Место выросло, пока читают (16 → 16–19): на экран — только стих, который читают сейчас
  const v1 = s.cur || s.v1, v2 = s.cur || s.v2;
  showVerses(s.bi, s.ci, v1, v2);
  scrollToVerse(v1);
}
function vcShowTop() { if (vcSugs[0]) vcShow(vcSugs[0]); else flashStatus('Голос: места ещё не названы'); }
// Только открыть главу, на экран не выводить
// Выросшее место: выделен весь прочитанный отрезок, стих, который читают сейчас, — сильнее (refSel.cur)
function vcPeek(s) { openChapter(s.bi, s.ci); if (!s.whole) { refSel = { v1: s.v1, v2: s.v2, cur: s.cur || 0 }; updateBibleHighlight(); scrollToVerse(s.cur || s.v1); } setTab('bible'); }

/* ---------- Панель ---------- */

(() => {
  const css = svEl('style');
  css.textContent = `
    #vcPanel { position: fixed; z-index: 60; width: 340px; background: var(--panel); color: var(--text); border: 1px solid var(--line); border-radius: calc(10px * var(--rk, 1)); box-shadow: 0 10px 34px rgba(0,0,0,.45); font-size: 13px; }
    .vc-ui .vc-head { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--line); cursor: move; user-select: none; }
    .vc-ui .vc-head b { flex: 1; }
    .vc-ui .vc-dot { width: 9px; height: 9px; border-radius: 50%; corner-shape: round; background: var(--muted); flex: none; }
    .vc-ui .vc-tg.on { background: var(--live); border-color: var(--live); color: #fff; }
    .vc-ui .vc-tg.loading { border-color: var(--warn); }
    .vc-ui .vc-dot.on { background: var(--live); box-shadow: 0 0 8px var(--live); }
    .vc-ui .vc-dot.loading { background: var(--warn); }
    .vc-ui .vc-body { padding: 8px 10px; display: flex; flex-direction: column; gap: 8px; max-height: 56vh; overflow-y: auto; }
    .vc-ui .vc-heard { color: var(--muted); font-style: italic; min-height: 18px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    .vc-ui .vc-lvl { height: 4px; background: var(--field); border-radius: 2px; overflow: hidden; }
    .vc-ui .vc-lvl > i { display: block; height: 100%; width: 0; background: var(--live); transition: width .2s; }
    .vc-ui .vc-lvl.clip > i { background: #d6453d; }
    .vc-ui .vc-sugs { display: flex; flex-direction: column; gap: 8px; }
    .vc-ui .vc-sugs:empty { display: none; }
    .vc-ui .vc-sug { border: 1px solid var(--line); border-radius: calc(8px * var(--rk, 1)); padding: 7px 8px; display: flex; flex-direction: column; gap: 5px; }
    .vc-ui .vc-sug.new { border-color: var(--live); }
    .vc-ui .vc-sug .rf { font-weight: 700; font-size: 14px; }
    .vc-ui .vc-sug .tx { color: var(--muted); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    .vc-ui .vc-sug .bt { display: flex; gap: 6px; }
    .vc-ui .vc-sug .bt .primary { flex: 1; }
    .vc-ui .vc-err { color: var(--warn); font-weight: 600; margin: 0; }
    .vc-ui .vc-warn { color: var(--warn); font-size: 12px; }
    .vc-ui .vc-bar { height: 6px; background: var(--field); border-radius: 3px; overflow: hidden; }
    .vc-ui .vc-bar > i { display: block; height: 100%; background: var(--live); }
    .vc-ui select { max-width: 100%; }
    .vc-ui .vc-sug .top { display: flex; align-items: center; gap: 6px; }
    .vc-ui .vc-by { font-size: 11px; padding: 1px 7px; border-radius: 9px; background: var(--field); color: var(--muted); white-space: nowrap; }
    .vc-ui .vc-lh { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 12px; }
    .vc-ui .vc-lh span { flex: 1; }
    .vc-ui .vc-lh:empty { display: none; }
    .vc-ui .vc-sugs { overflow-y: auto; overscroll-behavior: contain; padding-right: 2px; }
    /* Своя высота списка (vcGrip): полоски — как под «Предпросмотром» */
    .vc-ui .vc-sugs.sized, .vc-ui .vc-sugs.sized:empty { display: flex; flex: none; }
    .vc-ui .vc-sugs.sized > .vc-sug { flex: none; }
    .vc-ui .vc-body.sized { max-height: none; }
    .vc-ui .vc-grip { height: 10px; cursor: ns-resize; position: relative; touch-action: none; }
    .vc-ui .vc-grip::after { content: ''; position: absolute; left: calc(50% - 20px); top: 3px; width: 40px; height: 3px; border-radius: 2px; background: var(--line); }
    .vc-ui .vc-grip:hover::after, .vc-ui .vc-grip.drag::after { background: var(--live); left: 8px; width: calc(100% - 16px); }
    #vcPanel .vc-grip.top { position: absolute; left: 12px; right: 12px; top: -5px; z-index: 1; }
    #vcPanel .vc-grip.top::after { opacity: 0; }
    #vcPanel .vc-grip.top:hover::after, #vcPanel .vc-grip.top.drag::after { opacity: 1; }
    .vc-ui .vc-dk { padding: 3px 6px; display: inline-flex; align-items: center; }
    #vcDockIn .vc-head { cursor: default; padding: 4px 6px 6px; }
    #vcDockIn .vc-head b { font-size: 11px; font-weight: 400; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); } /* как «Макросы», «Таймеры» */
    #vcDockIn .vc-body { max-height: none; overflow: visible; padding: 6px 4px 4px; }
  `;
  document.head.append(css);
})();

// Где панель: блок под предпросмотром (#vcBox → #vcDockIn) или плавающее окно #vcPanel
const vcDocked = () => !!settings.vcDock && !!document.getElementById('vcDockIn');
const vcHost = () => document.getElementById(vcDocked() ? 'vcDockIn' : 'vcPanel');
function vcShown() {
  if (vcDocked()) return asShown('voice');
  const p = document.getElementById('vcPanel');
  return !!p && !p.hidden;
}
function vcOpen() {
  if (vcDocked()) {
    asShow('voice');
    const fp = document.getElementById('vcPanel');
    if (fp) fp.hidden = true;
    window.api.voiceState().then((st) => { vcModels = st; vcState = st.on ? (vcState === 'off' ? 'on' : vcState) : vcState === 'loading' ? 'loading' : 'off'; vcPaint(); });
    vcPaint();
    return;
  }
  let p = document.getElementById('vcPanel');
  if (!p) {
    p = svEl('div');
    p.id = 'vcPanel';
    p.className = 'ui-pop vc-ui'; // стекло и размытие — как у других всплывающих панелей (index.html)
    document.body.append(p);
    const pos = settings.vcPos || {};
    p.style.right = pos.r != null ? pos.r + 'px' : '24px';
    p.style.bottom = pos.b != null ? pos.b + 'px' : '60px';
  }
  p.hidden = false;
  asBarPaint();
  window.api.voiceState().then((s) => { vcModels = s; vcState = s.on ? (vcState === 'off' ? 'on' : vcState) : vcState === 'loading' ? 'loading' : 'off'; vcPaint(); }); // «Включаю…» не сбрасывать
  vcPaint();
}
// Значок — в ряду под предпросмотром (aside.js: asToggle): открыть панель или спрятать (распознавание не выключается)
function vcClose() {
  if (vcDocked()) { asHide('voice'); return; } // блок спрятан — и после перезапуска
  const p = document.getElementById('vcPanel');
  if (p) p.hidden = true;
  asBarPaint();
}
// Перенесённая под предпросмотр панель видна сразу после запуска (как другие блоки), если её не прятали
if (vcDocked() && asShown('voice')) setTimeout(vcOpen, 0);
// Перенести: плавающее окно ↔ блок под предпросмотром (рядом со «Слоями», «Проигрывателем», «Макросами», «Таймерами»)
function vcDockSet(on) {
  if (!on) asHide('voice'); // место под предпросмотром освобождается
  settings.vcDock = !!on;
  saveSettings();
  const old = document.getElementById(on ? 'vcPanel' : 'vcDockIn');
  if (old) old.replaceChildren();
  vcOpen();
}

// Перетаскивание панели за шапку; место — от правого нижнего угла окна
function vcDrag(e, p) {
  if (e.button !== 0 || e.target.closest('button,select')) return;
  const r = p.getBoundingClientRect();
  const dx = e.clientX - r.left;
  const dy = e.clientY - r.top;
  const move = (ev) => {
    const x = Math.max(0, Math.min(window.innerWidth - r.width, ev.clientX - dx));
    const y = Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - dy));
    p.style.right = Math.round(window.innerWidth - x - r.width) + 'px';
    p.style.bottom = Math.round(window.innerHeight - y - p.offsetHeight) + 'px';
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    settings.vcPos = { r: parseInt(p.style.right, 10) || 0, b: parseInt(p.style.bottom, 10) || 0 };
    saveSettings();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

/* Высота списка мест — тянуть полоску под панелью (у плавающего окна и верхний край): settings.vcListH, 0 — сама (vcFit).
   Одна и та же для окна и для блока под предпросмотром. Двойной щелчок — снова сама */
const VC_MIN_H = 60;
function vcGrip(top) {
  const g = svEl('div', 'vc-grip' + (top ? ' top' : ''));
  g.title = 'Потяните вверх или вниз — сколько найденных мест видно. Двойной щелчок — обычный размер';
  g.addEventListener('pointerdown', (e) => vcGripDrag(e, g, top));
  g.addEventListener('dblclick', () => {
    settings.vcListH = 0;
    saveSettings();
    const l = vcHost().querySelector('.vc-sugs');
    if (l) vcFit(l);
  });
  return g;
}
function vcGripDrag(e, g, top) {
  if (e.button !== 0) return;
  const p = vcHost();
  const list0 = p.querySelector('.vc-sugs');
  if (!list0) return;
  e.preventDefault();
  const docked = vcDocked();
  const y0 = e.clientY;
  const h0 = list0.offsetHeight;
  const r0 = p.getBoundingClientRect();
  // Плавающее окно не выходит за край программы
  const cap = docked ? window.innerHeight * 2 : h0 + (top ? r0.top - 8 : window.innerHeight - r0.bottom - 8);
  vcDragging = true; // пока тянут, панель целиком не пересобирается — иначе полоска пропала бы из-под мыши
  g.classList.add('drag');
  const move = (ev) => {
    const d = top ? y0 - ev.clientY : ev.clientY - y0;
    if (!settings.vcListH && Math.abs(d) < 3) return; // просто щелчок — размер не трогаем
    settings.vcListH = Math.round(Math.max(VC_MIN_H, Math.min(cap, h0 + d)));
    const l = p.querySelector('.vc-sugs');
    if (l) vcFit(l);
    if (docked) g.scrollIntoView({ block: 'nearest' });
    else if (!top) p.style.bottom = Math.round(window.innerHeight - r0.top - p.offsetHeight) + 'px'; // верх стоит на месте
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    g.classList.remove('drag');
    vcDragging = false;
    if (!docked && p.style.bottom) settings.vcPos = { r: parseInt(p.style.right, 10) || 0, b: parseInt(p.style.bottom, 10) || 0 };
    saveSettings();
    if (vcLate) vcPaint();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}
let vcDragging = false;
let vcLate = false; // просили пересобрать, пока тянули

async function vcMicMenu(e) {
  let ins = [];
  try { ins = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'); } catch { /* нет доступа */ }
  const c = vcCfg();
  showMenu(e, [
    { label: (!c.mic ? '✓ ' : '') + 'Как в Windows', fn: () => { c.mic = null; saveSettings(); if (vcOn()) vcStart(); vcPaint(); } },
    ...ins.filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications').map((d) => ({ label: (c.mic && c.mic.id === d.deviceId ? '✓ ' : '') + (d.label || 'Микрофон'), fn: () => { c.mic = { id: d.deviceId, label: d.label }; saveSettings(); if (vcOn()) vcStart(); vcPaint(); } })),
  ]);
}

async function vcGet(lang) {
  const r = await window.api.voiceGet(lang);
  vcGetting = null;
  if (!r.ok) { showNotice('Модель не скачалась: ' + (r.error || 'ошибка') + '. Проверьте интернет или возьмите .zip модели Vosk с другого компьютера («Из файла…»)', true); vcPaint(); return; }
  vcModels = r.state;
  flashStatus('Модель языка готова');
  vcStart();
}
async function vcFromFile(lang) {
  const r = await window.api.voiceFile(lang);
  if (!r.ok) { if (r.error) showNotice('Модель: ' + r.error, true); return; }
  vcModels = r.state;
  vcStart();
}

function vcPaint(fromText) {
  const vb = document.getElementById('voiceOpen');
  if (vb) vb.classList.toggle('listen', vcState === 'on');
  const p = vcHost();
  if (!p || !vcShown()) return;
  const c = vcCfg();
  const docked = vcDocked();
  // Частый случай — пришёл текст (до 10 раз в секунду): только текст и карточки. Раньше панель собиралась
  // заново целиком — закрывался открытый список, терялись нажатия, полоска звука падала в ноль
  if (fromText) {
    const h = p.querySelector('.vc-heard');
    const list = p.querySelector('.vc-sugs');
    if (list && (h || vcState !== 'on')) {
      if (h && h.textContent !== vcHeardText()) h.textContent = vcHeardText();
      vcCards(list);
      return;
    }
  }
  if (vcDragging) { vcLate = true; return; }
  vcLate = false;
  const head = svEl('div', 'vc-head');
  if (!docked) head.addEventListener('pointerdown', (e) => vcDrag(e, p));
  head.append(svEl('span', 'vc-dot ' + (vcState === 'on' ? 'on' : vcState === 'loading' ? 'loading' : '')), svEl('b', '', 'Библия по голосу'));
  // Переключатель: надпись — состояние (владелец: «Вкл» — работает, «Выкл» — нет), нажатие — сменить
  const tg = svBtn(vcState === 'loading' ? 'Включаю…' : vcState === 'on' ? 'Вкл' : 'Выкл', () => { if (vcTap()) (vcOn() ? vcStop('кнопка в панели') : vcStart()); }, 'vc-tg' + (vcState === 'on' ? ' on' : vcState === 'loading' ? ' loading' : ''), 'mic');
  tg.title = vcState === 'loading' ? 'Распознавание включается — подождите несколько секунд' : vcState === 'on' ? 'Включено — нажмите, чтобы выключить' : 'Выключено — нажмите, чтобы включить';
  const x = svBtn('×', vcClose);
  x.title = 'Спрятать панель (распознавание продолжится)';
  // Перенести панель: вниз — в блок под предпросмотром, вверх — снова плавающим окном
  const dk = svBtn('', () => vcDockSet(!docked), 'vc-dk');
  dk.prepend(Icons.el(docked ? 'up' : 'down'));
  dk.title = docked ? 'Сделать плавающим окном' : 'Перенести в нижнюю панель под предпросмотром (рядом с «Макросами», «Таймерами», «Слоями»)';
  head.append(tg, dk, x);
  const body = svEl('div', 'vc-body');
  const ms = (vcModels && vcModels.models) || [];
  const m = ms.find((y) => y.id === c.lang);
  const line = svEl('div', 'sv-line');
  line.append(svSelect(ms.map((y) => [y.id, y.name + (y.have ? '' : ` — скачать ${y.mb} МБ`)]), c.lang, (v) => { c.lang = v; saveSettings(); if (vcOn()) vcStart(); vcPaint(); }),
    svBtn('Микрофон ▾', vcMicMenu), svBtn('Языки…', () => vpOpen()));
  body.append(line);
  if (vcGetting) {
    const pct = vcGetting.total ? Math.round((vcGetting.got / vcGetting.total) * 100) : 0;
    const bar = svEl('div', 'vc-bar');
    const i = svEl('i');
    i.style.width = pct + '%';
    bar.append(i);
    body.append(svEl('div', '', vcGetting.unpack ? 'Распаковываю модель…' : `Скачиваю модель языка: ${pct}%`), bar);
  } else if (m && !m.have) {
    body.append(svEl('p', 'hint', `Один раз нужно скачать модель языка (${m.mb} МБ, с alphacephei.com — сайт распознавания Vosk). Потом всё работает без интернета, голос никуда не отправляется.`));
    const ln = svEl('div', 'sv-line');
    ln.append(svBtn('Скачать', () => vcGet(c.lang), 'primary'), svBtn('Из файла…', () => vcFromFile(c.lang)));
    body.append(ln);
  } else if (vcState === 'loading') {
    body.append(svEl('p', 'hint', 'Включаю распознавание… Первый раз модель распаковывается около минуты, потом — несколько секунд.'));
  } else if (vcState === 'on') {
    const lvl = svEl('div', 'vc-lvl');
    const li = svEl('i');
    li.style.width = Math.min(100, vcLevel * 160) + '%';
    lvl.append(li);
    body.append(lvl, svEl('div', 'vc-heard', vcHeardText()));
    if (vcWarn) body.append(svEl('div', 'vc-warn', vcWarn));
  } else if (vcState === 'error') {
    body.append(svEl('p', 'vc-err', 'Не включилось: ' + vcErr), svEl('p', 'hint', 'Попробуйте «Микрофон ▾» → «Как в Windows» и включите снова кнопкой вверху. Подробности — в файле voice\\log.txt в папке данных программы.'));
  } else body.append(svEl('p', 'hint', 'Сейчас выключено. Нажмите «Выкл» вверху — станет «Вкл», и программа начнёт слушать проповедника; когда он называет место Писания или читает стих, место появится здесь. На экран — только по кнопке «Показать».'));
  if (!bible) body.append(svEl('p', 'hint', 'Перевод Библии не загружен — места искать негде.'));
  // Найденные места: шапка «Найдено: N · Очистить всё» и список с прокруткой
  const lh = svEl('div', 'vc-lh');
  const list = svEl('div', 'vc-sugs');
  body.append(lh, list);
  vcCards(list);
  const old = p.querySelector('.vc-body');
  const st = old ? old.scrollTop : 0;
  const lst = old ? old.querySelector('.vc-sugs') : null;
  const lsTop = lst ? lst.scrollTop : 0;
  const parts = [head, body];
  if (vcState === 'on' || vcSugs.length) { parts.push(vcGrip(false)); if (!docked) parts.push(vcGrip(true)); } // пусто и выключено — тянуть нечего
  p.replaceChildren(...parts);
  if (fromText) body.scrollTop = st;
  list.scrollTop = lsTop;
  vcFit(list);
  const h = p.querySelector('.vc-heard');
  if (h) h.dataset.noi18n = '';
}
const vcHeardText = () => (vcHeard ? '«' + vcHeard + '»' : '');
// Карточки мест; перерисовываются, только когда список или подсветка «нового» поменялись
function vcCards(list) {
  const key = vcSugs.map((s, i) => s.ref + '@' + s.at + (i === 0 && Date.now() - s.at < 8000 ? '!' : '')).join('|');
  if (list.dataset.k === key) return;
  const firstOld = list.dataset.first || '';
  list.dataset.k = key;
  list.dataset.first = vcSugs[0] ? vcSugs[0].ref + '@' + vcSugs[0].at : '';
  const lh = list.previousElementSibling;
  if (lh && lh.classList.contains('vc-lh')) {
    lh.replaceChildren();
    if (vcSugs.length) {
      const clr = svBtn('Очистить всё', () => { vcSugs = []; vcPaint(); flashStatus('Список мест очищен'); });
      clr.title = 'Убрать из списка все найденные и предложенные места';
      lh.append(svEl('span', '', `Найдено: ${vcSugs.length}`), clr);
    }
  }
  list.replaceChildren();
  vcSugs.forEach((s, i) => {
    const card = svEl('div', 'vc-sug' + (i === 0 && Date.now() - s.at < 8000 ? ' new' : ''));
    const bt = svEl('div', 'bt');
    const show = svBtn(s.whole ? 'Открыть главу' : 'Показать', () => vcShow(s), 'primary', s.whole ? 'bible' : 'show');
    show.title = s.whole ? 'Открыть главу во вкладке «Библия»' : s.cur ? `Вывести на экран стих ${s.cur} — его читают сейчас` : 'Вывести стихи на экран';
    const peek = svBtn('Найти', () => vcPeek(s));
    peek.title = s.cur ? `Открыть во вкладке «Библия»: выделить прочитанные стихи ${s.v1}–${s.v2}, стих ${s.cur} — сильнее; на экран не выводить` : 'Открыть во вкладке «Библия», на экран не выводить';
    const del = svBtn('×', () => { vcSugs = vcSugs.filter((y) => y !== s); vcPaint(); });
    del.title = 'Убрать из списка';
    bt.append(show, ...(s.whole ? [] : [peek]), del);
    const top = svEl('div', 'top');
    const rf = svEl('div', 'rf', s.ref);
    const tx = svEl('div', 'tx', s.text);
    rf.dataset.noi18n = tx.dataset.noi18n = '';
    top.append(rf);
    if (s.words) { const by = svEl('span', 'vc-by', 'по словам'); by.title = 'Найдено по тексту, который читают'; top.append(by); }
    if (s.cur) { const by = svEl('span', 'vc-by', `читают ${s.cur}`); by.title = '«Показать» выведет только этот стих'; top.append(by); }
    if (s.alt) { const by = svEl('span', 'vc-by', 'или'); by.title = 'Запасной вариант: стих назван без книги — то же число в другом недавнем месте'; top.append(by); }
    card.append(top, tx, bt);
    list.append(card);
  });
  if (list.dataset.first !== firstOld) list.dataset.top = '1';
  if (list.isConnected) vcFit(list); // при сборке панели — vcFit после вставки (vcPaint)
}
// Высота списка: своя (полоска, settings.vcListH); не задана — первое место целиком, следующее — наполовину (видно, что дальше есть ещё); новое место — прокрутка вверх
function vcFit(list) {
  const own = (vcState === 'on' || vcSugs.length) && settings.vcListH ? Math.max(VC_MIN_H, settings.vcListH) : 0;
  list.classList.toggle('sized', !!own);
  list.parentNode.classList.toggle('sized', !!own);
  // Плавающее окно с большой высотой (или маленькое окно программы) — не выше программы
  list.style.height = own ? (vcDocked() ? own + 'px' : `min(${own}px, calc(100vh - 240px))`) : '';
  const [a, b] = list.children;
  list.style.maxHeight = own ? '' : a && b ? Math.round(a.offsetHeight + 8 + b.offsetHeight / 2) + 'px' : '';
  if (list.dataset.top) { list.scrollTop = 0; delete list.dataset.top; }
}
// Подсветка «нового» гаснет сама
setInterval(() => { if (vcSugs[0] && Date.now() - vcSugs[0].at < 9000) vcPaint(true); }, 3000);

/* ---------- Поиск места по словам («Шазам») ----------
   Всегда вместе с поиском названных мест (своей кнопки нет — владелец, 01.01.2027):
   программа всё время сравнивает последние 40 услышанных слов с текстом открытого перевода (основы слов,
   редкие слова весят больше, пары слов подряд как в стихе — ещё больше). Один стих явно впереди — карточка
   в общем списке с пометкой «по словам»; слова сбрасываются, поиск идёт дальше. Читают дальше той же главы —
   карточка растёт (Ин 3:16–17). Для оператора, который прослушал, какое место назвали. На экран — только «Показать». */

let vsDone = '';      // окончательный текст после последней находки
let vsPart = '';      // текущий (частичный) кусок
let vsSkipN = 0;      // столько первых слов текущей фразы уже ушло в находку — не считать
let vsIdx = null;     // указатель по переводу (vsIndex)
let vsLast = '';      // слова, по которым уже искали
const VS_WIN = 40;    // ищем по последним 40 словам

// Слова: строчные, ё → е, без разметки и знаков
const vsWords = (t) => String(t || '').toLowerCase().replace(/<[^>]*>/g, ' ').replace(/ё/g, 'е').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// Основа слова — без окончания, чтобы «мира/миру/мир», «возлюбил/возлюбит» совпадали
function vsStem(w) {
  const n = w.length;
  if (n <= 3) return w;
  if (n <= 5) return w.slice(0, n - 1);
  if (n === 6) return w.slice(0, 5);
  return w.slice(0, 6);
}

// Указатель: основа → номера стихов; строится один раз на перевод (доли секунды)
function vsIndex(b) {
  const at = [];          // номер → [bi, ci, vi]
  const post = new Map(); // основа → [номера стихов]
  b.books.forEach((book, bi) => book.chapters.forEach((ch, ci) => ch.forEach((txt, vi) => {
    const k = at.length;
    at.push([bi, ci, vi]);
    for (const w of vsWords(txt)) {
      const s = vsStem(w);
      let l = post.get(s);
      if (!l) post.set(s, (l = []));
      if (l[l.length - 1] !== k) l.push(k);
    }
  })));
  return { b, at, post, acc: new Float32Array(at.length) };
}

// Поиск по словам: лучшие стихи с баллами
function vsScore(idx, words) {
  const N = idx.at.length;
  const st = words.map(vsStem).filter((s) => s.length >= 2);
  const idf = new Map();
  for (const s of st) {
    if (idf.has(s)) continue;
    const l = idx.post.get(s);
    // слова, которые есть почти в каждом десятом стихе («и», «в», «не»…), не помогают
    idf.set(s, l && l.length < N * 0.08 ? Math.log(N / l.length) : 0);
  }
  const acc = idx.acc;
  const touched = [];
  for (const [s, w] of idf) {
    if (!w) continue;
    for (const k of idx.post.get(s)) { if (!acc[k]) touched.push(k); acc[k] += w; }
  }
  touched.sort((a, b) => acc[b] - acc[a]);
  const top = touched.slice(0, 40).map((k) => ({ k, base: acc[k] }));
  for (const k of touched) acc[k] = 0;
  // Пары слов подряд, как в стихе, — сильный признак того самого места
  for (const c of top) {
    const [bi, ci, vi] = idx.at[c.k];
    const vs = vsWords(idx.b.books[bi].chapters[ci][vi]).map(vsStem);
    const pairs = new Set();
    for (let i = 1; i < vs.length; i++) pairs.add(vs[i - 1] + ' ' + vs[i]);
    const vset = new Set(vs);
    let bonus = 0;
    const seen = new Set();
    for (let i = 1; i < st.length; i++) {
      const p = st[i - 1] + ' ' + st[i];
      if (seen.has(p) || !pairs.has(p)) continue;
      seen.add(p);
      bonus += ((idf.get(st[i - 1]) || 0.5) + (idf.get(st[i]) || 0.5)) / 2;
    }
    c.pairs = seen.size;
    c.hits = [...idf.keys()].filter((s) => idf.get(s) && vset.has(s)).length;
    c.score = c.base + bonus;
  }
  top.sort((a, b) => b.score - a.score);
  return top.slice(0, 5).map((c) => {
    const [bi, ci, vi] = idx.at[c.k];
    const book = idx.b.books[bi];
    return { bi, ci, v1: vi + 1, v2: vi + 1, whole: false, ref: `${book.name} ${ci + 1}:${vi + 1}`, text: book.chapters[ci][vi], score: c.score, hits: c.hits, pairs: c.pairs };
  });
}
// Уверенно: достаточно совпавших слов и первый стих заметно впереди второго
function vsSure(res, nWords) {
  const [a, b] = res;
  if (!a || nWords < 5 || a.hits < 4 || a.pairs < 2) return false; // два слова подряд, как в стихе, — хотя бы дважды
  const r = a.score / Math.max(1, b ? b.score : 0);
  return (a.score >= 14 && r >= 1.6) || (a.hits >= 7 && r >= 1.3);
}


// Указатель заранее, чтобы первая фраза не ждала ~0,6 с
function vsPrep() { setTimeout(() => { if (bible && bible.books && (!vsIdx || vsIdx.b !== bible)) vsIdx = vsIndex(bible); }, 300); }
function vsReset(skip) { vsDone = ''; vsPart = ''; vsSkipN = skip; vsLast = ''; }

// Новый текст от распознавания: частичный кусок растёт до окончательного, потом начинается новая фраза
function vsFeed(text, final) {
  const t = vsWords(text).slice(vsSkipN).join(' ');
  if (final) { vsDone = vsWords(vsDone + ' ' + t).slice(-VS_WIN * 2).join(' '); vsPart = ''; vsSkipN = 0; } else vsPart = t;
  vsRun();
}
function vsRun() {
  if (!bible || !bible.books) return;
  if (!vsIdx || vsIdx.b !== bible) vsIdx = vsIndex(bible); // ~0,6 с, один раз на перевод
  const words = vsWords(vsDone + ' ' + vsPart).slice(-VS_WIN);
  const key = words.join(' ');
  if (key === vsLast) return;
  vsLast = key;
  const res = vsScore(vsIdx, words);
  if (!vsSure(res, words.length)) {
    // Читают дальше: следующий стих после недавней находки берём при меньшем перевесе —
    // соседний стих похож словами, и одного «явно впереди» тут может не быть
    const now = Date.now();
    const p = vcSugs.find((s) => !s.whole && !s.alt && now - s.at < 120000);
    const nx = p && res.find((r) => r.bi === p.bi && r.ci === p.ci && r.v1 === p.v2 + 1);
    const t = res[0];
    const ok = nx && nx.pairs >= 2 && nx.hits >= 3 && (t === nx || (t.bi === p.bi && t.ci === p.ci && t.v1 >= p.v1 && t.v1 <= p.v2));
    if (!ok) return;
    vsAdd(nx);
  } else vsAdd(res[0]);
  // Слова этой находки больше не считаем — дальше ищется следующий стих
  vsReset(vsSkipN + vsWords(vsPart).length);
}

// Находка → карточка в общем списке
function vsAdd(r) {
  const now = Date.now();
  const recent = (s) => !s.whole && s.bi === r.bi && s.ci === r.ci && now - s.at < 120000;
  // Читают дальше: следующий стих той же главы — та же карточка становится «16–17»
  // Так же растёт и место, названное голосом («Иоанна 3:16», потом читают 17-й) — у карточки появляется cur
  const prev = vcSugs.find((s) => !s.alt && recent(s) && r.v1 >= s.v1 && r.v1 <= s.v2 + 1);
  if (prev) {
    if (r.v1 === prev.v2 + 1) {
      prev.v2 = r.v1;
      prev.cur = r.v1;
      prev.text = bible.books[r.bi].chapters[r.ci][r.v1 - 1] || prev.text;
      prev.ref = `${bible.books[r.bi].name} ${r.ci + 1}:${prev.v1}–${prev.v2}`;
      vcCtxSet(r.bi, r.ci, prev.v2, 'words');
      flashStatus('По словам: ' + prev.ref);
    }
    prev.at = now;
    vcSugs = [prev, ...vcSugs.filter((s) => s !== prev)];
    vcPaint(true);
    return;
  }
  // Это место только что назвали голосом — второй карточки не нужно
  if (vcSugs.some((s) => recent(s) && r.v1 >= s.v1 && r.v1 <= s.v2)) return;
  vcSugs.unshift({ ...r, words: true, at: now });
  vcCtxSet(r.bi, r.ci, r.v2 || r.v1, 'words');
  vcSugs = vcSugs.slice(0, VC_KEEP);
  flashStatus('По словам: ' + r.ref);
  vcPaint(true);
}
