/* Память о работе (settings.startMode, раздел «Общие → При запуске»).
   'last' (по умолчанию) — программа открывается там, где закрыли: раздел, плейлист/библиотека слева, что в ленте,
   глава Библии, окна (закладки, медиапул, «Библия по голосу», сценический экран).
   'clean' — пустое рабочее поле: ничего не выбрано, окна закрыты; Ctrl+Shift+T возвращает последнюю работу.
   Снимок — в localStorage 'cp.session' (часть «layout» репозитория), пишется раз в 1,5 с, если что-то изменилось.
   После сбоя (last-shown.json остался, main.js) — всегда последняя работа, и слайд, бывший на экране последним,
   подсвечен обратным цветом (playlist.js: plLast). На экран сам не выводится.
   В режиме 'clean' пустое начало снимок не затирает: он перезапишется, только когда начнёте работать. */

let sessPrev = null;   // снимок, с которым программа запустилась (его возвращает Ctrl+Shift+T)
let sessLast = '';     // что уже записано
let sessHold = false;  // чистый старт: пока ничего не открыли — не писать
let sessBusy = false;  // идёт восстановление

try { sessPrev = JSON.parse(localStorage.getItem('cp.session') || 'null'); } catch { sessPrev = null; }
sessLast = sessPrev ? JSON.stringify(sessPrev) : '';

const SESS_ED = ['themes', 'scenes', 'macros', 'audio']; // редакторы — открываются своими функциями (ED_KINDS)

function sessSnap() {
  if (!lib) return null;
  const vc = typeof vcShown === 'function' && vcShown();
  return {
    tab,
    view: lib.view ? { kind: lib.view.kind, id: lib.view.id } : null,
    work: work ? { kind: work.kind, id: work.id } : null,
    open: openKey || null,
    feedTop: Math.round($('svcFeed').scrollTop) || 0,
    bible: bible ? { id: bible.id, open: !!bOpen, bi: bBi, ci: bCi, ch: chSel.slice(0, 50), nav: navOpen, top: Math.round(versesEl.scrollTop) || 0 } : null,
    win: { bm: !!settings.bmOpen, pool: !!settings.poolOpen, vc: !!vc, stage: typeof stPop !== 'undefined' && !!stPop },
  };
}

// Ничего не открыто — как сразу после чистого старта
const sessEmpty = (s) => !s || (!s.view && !s.work && (s.tab === 'service' || !s.tab) && !(s.bible && s.bible.open) && !Object.values(s.win || {}).some(Boolean));

function sessSave() {
  if (sessBusy) return;
  const s = sessSnap();
  if (!s) return;
  if (sessHold) { if (sessEmpty(s)) return; sessHold = false; } // начали работать — теперь это последняя работа
  const str = JSON.stringify(s);
  if (str === sessLast) return;
  sessLast = str;
  try { localStorage.setItem('cp.session', str); } catch { /* не страшно */ }
}

// Окна: закладки, медиапул, «Библия по голосу», сценический экран
function sessWindows(w) {
  w = w || {};
  if (!!settings.bmOpen !== !!w.bm && (bible || !w.bm)) setDockOpen(!!w.bm);
  if (!!settings.poolOpen !== !!w.pool && typeof togglePool === 'function') togglePool();
  if (typeof vcShown === 'function' && !vcDocked()) { const on = vcShown(); if (w.vc && !on) vcOpen(); else if (!w.vc && on) vcClose(); }
  if (typeof stPop !== 'undefined') { if (w.stage && !stPop) stPanelOpen(); else if (!w.stage && stPop) stPanelClose(); }
}

// Чистый старт: ничего не выбрано, лента пустая, окна закрыты
function sessClean() {
  sessHold = true;
  lib.view = null;
  work = null;
  openKey = null;
  selItems = [];
  sel = [];
  sessWindows({});
  setTab('service');
  renderService();
}

async function sessApply(s) {
  if (!s || !lib) return false;
  sessBusy = true;
  try {
    if (s.view && findView(s.view)) { lib.view = { ...s.view }; if (s.view.kind === 'pl') lib.lastPl = s.view.id; }
    work = s.work && findView(s.work) ? { ...s.work } : lib.view ? { ...lib.view } : null;
    openKey = s.open && work && workEntry(s.open) ? s.open : null;
    selItems = [];
    sel = [];
    const t = s.tab || 'service';
    const ed = ED_KINDS.find(([k]) => k === t);
    if (ed && SESS_ED.includes(t)) ed[4](); else setTab(t);
    renderService();
    const b = s.bible;
    if (b && bibleIndex.length) {
      if (b.id && (!bible || bible.id !== b.id) && bibleIndex.some((x) => x.id === b.id)) await selectBible(b.id);
      if (bible && b.open) {
        const ok = ([bi, ci]) => bible.books[bi] && bible.books[bi].chapters[ci];
        const list = (Array.isArray(b.ch) ? b.ch : []).filter(ok);
        if (list.length > 1) openChapters(list);
        else if (ok([b.bi, b.ci])) openChapter(b.bi, b.ci);
        else if (list.length) openChapter(...list[0]);
        if (bible.books[b.nav]) { navOpen = b.nav; renderNav(); }
        requestAnimationFrame(() => { versesEl.scrollTop = b.top || 0; });
      }
    }
    sessWindows(s.win);
    requestAnimationFrame(() => { $('svcFeed').scrollTop = s.feedTop || 0; });
    sessHold = false;
    return true;
  } finally {
    sessBusy = false;
  }
}

// Ctrl+Shift+T — вернуть последнюю работу (снимок, с которым программа запустилась)
async function sessRestore() {
  if (!lib) return;
  if (sessEmpty(sessPrev)) { flashStatus('Последней работы нет — восстанавливать нечего'); return; }
  await sessApply(sessPrev);
  flashStatus('Последняя работа восстановлена');
}

// Последний показанный слайд — в файл: по нему после сбоя найдём место. Очистили экран — помним прежний
let sessShownRef = null;
function sessShown() {
  if (!plShown || plShown === sessShownRef || !window.api.lastShown) return;
  sessShownRef = plShown;
  window.api.lastShown({ view: plShown.view, key: plShown.key, sid: plShown.sid });
}
// После сбоя: открыть ту же презентацию и подсветить слайд; false — его больше нет
async function sessCrash(x) {
  const v = x && x.view && x.key ? keyView(x.view) : null;
  const e = v && findView(v) ? entryByKey(x.key, v) : null;
  if (!e || !e.item.slides.some((s) => s.id === x.sid)) return false;
  const at = { kind: v.kind, id: v.id };
  await sessApply({ ...(sessPrev || {}), view: at, work: at, open: x.key });
  plLast = { view: x.view, key: x.key, sid: x.sid };
  updatePlaylistLive();
  plScrollTo(x.key, x.sid);
  flashStatus('Работа восстановлена после сбоя. Подсвечен слайд, который был на экране последним');
  return true;
}

// Запуск: ждём библиотеку и Библию, потом — как выбрано в настройках
Promise.all([serviceReady, bibleReady].map((p) => Promise.resolve(p).catch(() => {}))).then(async () => {
  if (!lib) return;
  const crash = window.api.lastShownGet ? window.api.lastShownGet() : null;
  if (crash && await sessCrash(crash).catch(() => false)) { /* восстановлено */ }
  else if (settings.startMode === 'clean') sessClean();
  else if (!sessEmpty(sessPrev)) await sessApply(sessPrev).catch(() => {});
  setInterval(sessSave, 1500);
  window.addEventListener('beforeunload', () => { sessSave(); if (window.api.lastShown) window.api.lastShown(null); }); // закрыли сами — сбоя не было
});
