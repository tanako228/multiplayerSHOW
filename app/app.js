/* Экраны приложения группы. Данные и синхронизация песен — db.js (Store).
   Вход: имя и роль → «Попросить доступ» → ждём оператора (долгий запрос /join/wait) → ключ устройства.
   Песни: сразу то, что лежит на телефоне (без сети тоже). Связь — WebSocket /ws (протокол v1, teamapi.js):
   hello с ключом → welcome; ping раз в 15 с; оборвалось — снова через 1 → 2 → 4 … 30 с (между попытками —
   /me по http: узнать, что случилось, и докачать песни, даже если WebSocket не проходит).
   Программа присылает: live (что на экране), lib (песни поменялись — докачать изменения), sets (сетлисты), me, bye.
   «Следовать» — телефон сам открывает то, что на экране, и держит текущий слайд перед глазами;
   «Листать самому» — смотреть своё, внизу полоса «На экране: …». Право «Может листать» (оператор, окно «Группа») —
   кнопки ◀ ▶ «Убрать» и «Показать на экране» у слайда. Ключ отозван / приостановлен / доступ выключен —
   полоса сверху, песни на телефоне остаются. Назад (кнопка телефона) — из песни в список (history).
   Текст слайда — строки (.ln) из слов (.w): к словам привязаны пометки (pen.js, этап 3).
   Аккорды (этап 4): song.chords раскладывает по строкам chords.js (общий с программой); аккорд — пустой значок .cd
   внутри слова (номера слов не меняются — пометки на месте). Транспонирование и капо — на песню (localStorage mps.tr);
   тональность строки сетлиста сама сдвигает аккорды. Аккорды по умолчанию: Музыкант, Лидер — да, остальные — нет.
   «Моя версия» (этап 5, mine.js): переключатель «Оригинал / Моя версия» над песней, редактор, «Оригинал изменился».
   Этап 6: вход по паролю (режим входа — /join/info), сообщения группе (msg; писать — Лидер, Звук), метроном: свой или
   общий (metro от программы: удары от t0 по часам программы; поправка часов — по ping/pong с наименьшей задержкой).
   Этап 7: свои данные (пометки, заметки, «Моя версия», настройки mps.*) — в файл JSON и обратно (меню «…»),
   установка (Android — кнопка по beforeinstallprompt, iPhone — подсказка «Поделиться → На экран „Домой“»),
   первый запуск: после первой загрузки песен — окно «Готово!» (роль, что где, установка). */
'use strict';
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const ROLES = [['musician', 'Музыкант'], ['pianist', 'Пианист'], ['vocal', 'Вокалист'], ['leader', 'Лидер'], ['sound', 'Звук'], ['tech', 'Техник']];
const PING_MS = 15000;
const fmt = (t) => (t ? new Date(t).toLocaleString(I18n.loc, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const ls = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* приватный режим */ } } };
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const BAD = ['auth', 'off', 'closed', 'pc']; // pc — выбранного компьютера нет в сети (teampeers.js)

let screen = '';
let conn = 'start';   // ok | net | auth | off | closed | start
let prog = null;      // { got, total } — идёт загрузка
let updated = false;  // пришли новые файлы приложения (sw.js) — предложить перезапуск

function show(name) {
  screen = name;
  for (const s of document.querySelectorAll('.scr')) s.hidden = s.id !== 'scr' + name;
  document.body.classList.toggle('on-song', name === 'Song');
  paintBar();
}

let toastT = 0;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, 3200);
}

// Вопрос «Да / Отмена» — своё окно (системное confirm на телефоне выглядит чужим)
function ask(text, ok = 'Да') {
  return new Promise((resolve) => {
    const d = $('ask');
    $('askText').textContent = text;
    $('askOk').textContent = ok;
    const done = (v) => { d.close(); $('askOk').onclick = $('askNo').onclick = null; resolve(v); };
    $('askOk').onclick = () => done(true);
    $('askNo').onclick = () => done(false);
    d.onclose = () => resolve(false);
    d.showModal();
  });
}

// Что за устройство — видит оператор в окне «Группа»
function devName() {
  const ua = navigator.userAgent;
  const os = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone'
    : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : 'Устройство';
  const model = (/Android [\d.]+; ([^;)]+)\)/.exec(ua) || [])[1];
  const br = /SamsungBrowser/.test(ua) ? 'Samsung' : /YaBrowser/.test(ua) ? 'Яндекс' : /EdgA?\//.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox'
    : /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return [os, model && model.trim() !== 'K' ? model.trim() : '', br].filter(Boolean).join(' · ') + (standalone() ? ' (приложение)' : '');
}

/* ----- Вход (без оператора) -----
   «Войти» — профиль: имя и пароль. Профиль есть на этом компьютере — верный пароль входит сразу; нет — заводится с этим
   паролем (на новом компьютере тоже), и телефон отдаёт ему все свои пометки и заметки (mySync). Другие устройства этого
   профиля получают их, войдя тем же именем и паролем. «Войти без профиля» — сразу, пометки только на этом телефоне. */

let joinRole = ls.get('mps.role', 'musician');
function paintJoinMode() { /* режимов входа больше нет — оставлено для старых вызовов */ }
function showJoin(msg) {
  show('Join');
  $('joinMsg').hidden = !msg;
  $('joinMsg').textContent = msg || '';
  if (!$('joinName').value) $('joinName').value = ls.get('mps.name', '');
  $('joinRoles').replaceChildren(...ROLES.map(([id, name]) => {
    const b = el('button', '', name);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(id === joinRole));
    b.onclick = () => { joinRole = id; for (const x of $('joinRoles').children) x.setAttribute('aria-pressed', String(x === b)); };
    return b;
  }));
}
async function doJoin(guest) {
  const name = $('joinName').value.trim();
  const pw = $('joinPw').value;
  if (!guest && !name) { $('joinName').focus(); showJoin('Впишите имя профиля'); return; }
  if (!guest && !pw) { $('joinPw').focus(); showJoin('Впишите пароль — или «Войти без профиля»'); return; }
  if (name) ls.set('mps.name', name);
  ls.set('mps.role', joinRole);
  $('joinGo').disabled = $('joinGuest').disabled = true;
  try {
    const r = await Store.api('/join', { method: 'POST', body: { name, role: joinRole, dev: devName(), did: Store.did(), ...(guest ? { guest: true } : { pw }) } });
    $('joinPw').value = '';
    await Store.saveAuth(r.token, r.me);
    await Store.delMeta('join');
    toast(guest ? 'Вы вошли без профиля — загружаю песни' : r.created ? `Профиль «${r.me.person.name}» заведён — загружаю песни, ваши пометки уходят в профиль` : 'Вы вошли — загружаю песни и ваши пометки');
    conn = 'start';
    startLib();
  } catch (e) {
    showJoin(e.code === 'net' ? 'Нет связи с программой. Телефон должен быть в той же сети Wi-Fi, что и компьютер.' : e.message);
  } finally {
    $('joinGo').disabled = $('joinGuest').disabled = false;
  }
}

async function showWait() {
  show('Wait');
  $('waitText').textContent = 'Попросите оператора открыть в программе окно «Группа» и нажать «Пустить».';
  const j = await Store.getMeta('join');
  if (!j) { showJoin(); return; }
  while (screen === 'Wait') {
    try {
      const r = await Store.api('/join/wait', { method: 'POST', body: j, timeout: 35000 });
      if (screen !== 'Wait') return;
      if (r.token) {
        await Store.saveAuth(r.token, r.me);
        await Store.delMeta('join');
        conn = 'start';
        toast('Доступ открыт — загружаю песни');
        startLib();
        return;
      }
      if (r.rejected || r.gone) {
        await Store.delMeta('join');
        showJoin(r.rejected ? 'Оператор отклонил запрос.' : 'Запрос устарел — попросите доступ снова.');
        return;
      }
      $('waitText').textContent = 'Попросите оператора открыть в программе окно «Группа» и нажать «Пустить».';
    } catch (e) {
      if (screen !== 'Wait') return;
      $('waitText').textContent = e.code === 'net' ? 'Нет связи с программой — пробую снова… Телефон в той же сети Wi-Fi?' : e.message;
      await new Promise((ok) => setTimeout(ok, 4000));
    }
  }
}

/* ----- Связь: состояние ----- */

function paintConn() {
  const c = $('conn');
  const busy = !!prog;
  const bad = BAD.includes(conn);
  c.className = 'conn' + (busy ? ' busy' : conn === 'ok' ? ' ok' : bad ? ' bad' : '');
  $('connText').textContent = busy ? (prog.total > 50 ? `Загружаю ${prog.got} из ${prog.total}` : 'Обновляю…')
    : conn === 'ok' ? 'На связи' : conn === 'net' ? 'Нет связи' : conn === 'pc' ? 'Нет компьютера' : bad ? 'Нет доступа' : 'Подключаюсь…';
  const p = $('prog');
  p.hidden = !busy || prog.total <= 50;
  if (busy && prog.total) $('progBar').style.width = Math.round((100 * prog.got) / prog.total) + '%';
  // Полоса сверху — что случилось с доступом
  const msg = conn === 'auth' ? 'Оператор отозвал доступ этого телефона. Песни на телефоне остались.'
    : conn === 'off' ? 'Оператор приостановил доступ этого телефона. Песни на телефоне остались, новые не придут.'
      : conn === 'closed' ? 'Доступ для группы выключен в программе. Песни на телефоне остались.'
        : conn === 'pc' ? `Компьютер «${pcName()}» сейчас не в сети. Песни на телефоне остались.` : '';
  const upd = !msg && updated;
  $('banner').hidden = !msg && !upd;
  $('bannerText').textContent = upd ? 'Приложение обновилось.' : msg;
  $('bannerBtn').hidden = !upd && conn !== 'auth' && conn !== 'pc';
  $('bannerBtn').textContent = upd ? 'Перезапустить' : conn === 'pc' ? 'Выбрать компьютер' : 'Войти снова';
  if ($('sheet').open) paintSheet();
  paintBar();
  if (typeof Op !== 'undefined' && Op.opened) Op.paintConn();
}

// Ключ не подошёл. Это может быть ДРУГОЙ компьютер по тому же адресу (дома и в церкви один домен) — тогда ключ не отозван:
// берём ключ этого компьютера, если телефон уже входил к нему, иначе — экран входа (имя и пароль или запрос).
// Тот же компьютер — доступ правда отозван
let authBusy = null;
function authLost() {
  if (authBusy) return authBusy;
  authBusy = (async () => {
    const { sid } = await Store.serverId();
    if (sid && !Store.knows(sid)) {
      const had = await Store.switchTo(sid);
      conn = 'start';
      if (had) { toast('Другой компьютер — вхожу своим ключом для него'); if (ws) { try { ws.close(); } catch { /* уже */ } } ws = null; wsTry = 0; connect(); runSync(); }
      else showJoin('Это другой компьютер. Впишите имя и пароль профиля и нажмите «Войти» — профиль откроется (или заведётся), все ваши пометки придут. Песни и пометки на телефоне остались.');
      paintConn();
      return true;
    }
    conn = 'auth';
    await Store.dropAuth();
    paintConn();
    return false;
  })().finally(() => { authBusy = null; });
  return authBusy;
}

/* ----- Какой компьютер (29.11): в сети может быть несколько компьютеров с программой -----
   Список даёт компьютер, по адресу которого открыт телефон (GET /api/v1/pcs → teampeers.js), запросы к выбранному идут
   через него (Store.base). У каждого компьютера свой ключ входа (Store.switchTo), песни докачаются с выбранного */
let pcs = null; // { self: { sid, name }, list: [{ sid, name }], at }
async function pcsLoad(fresh) {
  try {
    const r = await fetch('/api/v1/pcs' + (fresh ? '?fresh=1' : ''), { cache: 'no-store' });
    if (!r.ok) return pcs;
    const j = await r.json();
    pcs = { self: j.self || { sid: '', name: '' }, list: Array.isArray(j.list) ? j.list : [], at: Date.now() };
    // Выбранный компьютер теперь сам открыт по адресу — запросы прямо к нему
    if (Store.pc && Store.pc.sid === pcs.self.sid) Store.setPc(null);
  } catch { /* старая программа или нет связи — список прежний */ }
  paintPcs();
  return pcs;
}
const pcMulti = () => !!Store.pc || !!(pcs && pcs.list.length);
const pcName = () => (Store.pc ? Store.pc.name : (pcs && pcs.self.name) || location.hostname);
function paintPcs() {
  const multi = pcMulti();
  if ($('iPc')) $('iPc').textContent = pcName();
  $('joinPcBox').hidden = !multi;
  $('joinPc').textContent = `Компьютер: «${pcName()}» — сменить`;
  if (typeof Op !== 'undefined' && Op.opened) Op.paintConn();
}
function pcPaintList() {
  const box = $('pcList');
  if (!pcs) { box.replaceChildren(el('p', 'hint', 'Ищу компьютеры в сети…')); return; }
  const cur = Store.pc ? Store.pc.sid : pcs.self.sid;
  const row = (p, door) => {
    const b = el('button', 'item pc-it' + (p.sid === cur ? ' on' : ''));
    b.type = 'button';
    const t = el('span', 't', p.name || '—');
    t.setAttribute('data-noi18n', '');
    b.append(t, el('span', 's', door ? 'по адресу этого приложения' : 'в той же сети'));
    b.onclick = () => pcUse(door ? null : p);
    return b;
  };
  box.replaceChildren(row(pcs.self, true), ...pcs.list.map((p) => row(p, false)));
  // Выбранного сейчас нет в сети — всё равно показать, чтобы было видно, что выбрано
  if (Store.pc && !pcs.list.some((p) => p.sid === Store.pc.sid)) {
    const b = row(Store.pc, false);
    b.lastChild.textContent = 'выбран, но сейчас не в сети';
    box.append(b);
  }
  $('pcHint').textContent = pcs.list.length ? '' : 'Других компьютеров с включённым доступом для группы в этой сети не найдено. Компьютер должен быть в той же сети, программа — запущена.';
}
async function pcOpen() {
  pcPaintList();
  const d = $('pcDlg');
  if (!d.open) d.showModal();
  await pcsLoad(true);
  pcPaintList();
}
async function pcUse(p) {
  $('pcDlg').close();
  const sid = p ? p.sid : pcs && pcs.self.sid;
  const was = Store.pc ? Store.pc.sid : pcs && pcs.self.sid;
  if (!sid || sid === was) return;
  Store.setPc(p);
  // Прежняя связь — к прежнему компьютеру: закрыть; пульт — с чистого листа
  clearTimeout(wsT);
  clearInterval(wsPing);
  if (ws) { const s = ws; ws = null; try { s.close(); } catch { /* уже */ } }
  if (typeof Op !== 'undefined') { Op.onLost(); Op.pcReset(); }
  wsTry = 0;
  conn = 'start';
  const had = await Store.switchTo(sid);
  paintPcs();
  if (had) {
    toast(`Подключаюсь к компьютеру «${pcName()}»`);
    if (screen === 'Join') startLib(); else connect(); // со входа (ключ к нему уже был) — сразу к песням
    runSync();
  }
  else {
    if (typeof Op !== 'undefined' && Op.opened) Op.close();
    showJoin(`Компьютер «${pcName()}»: впишите имя и пароль профиля и нажмите «Войти» — профиль откроется (или заведётся), все ваши пометки придут. Песни и пометки на телефоне остались.`);
  }
  paintConn();
}

// Свои данные (пометки, заметки, мои версии, транспонирование) — с компьютером и через него с другими устройствами человека
let myT = 0;
function mySyncSoon(ms) {
  clearTimeout(myT);
  myT = setTimeout(() => { if (Store.token && conn === 'ok') Store.mySync().then((r) => { if (r && r.got) return Store.relink(); }).catch(() => { /* в следующий раз */ }); }, ms == null ? 2000 : ms);
}
function onMyGot(set) {
  if (set.has('ls')) { try { trAll = JSON.parse(ls.get('mps.tr', '{}')) || {}; } catch { trAll = {}; } }
  const re = () => { if (screen === 'Song' && cur && !Pen.isOpen) rerender(); if (set.has('marks')) Pen.reload(); };
  if (set.has('mine') || set.has('ls')) Mine.init().then(re).catch(() => {}); else re();
  if ($('sheet').open) paintMine();
}

let syncAgain = false;
async function runSync(full) {
  if (Store.busy) { syncAgain = true; return; } // во время загрузки пришло «песни поменялись» — ещё раз после
  const first = !Store.meta.at;
  prog = { got: 0, total: 0 };
  paintConn();
  try {
    const r = await (full ? Store.resync : Store.sync)((got, total) => { prog = { got, total }; paintConn(); });
    if (r.got || r.reset) {
      fillLibs();
      renderList();
      renderSets();
      // Оператор поправил открытую песню — показать новый текст, не теряя места
      if (screen === 'Song' && cur && cur.song && Store.songs.has(cur.id) && Store.songs.get(cur.id) !== cur.base) {
        const y = window.scrollY;
        openSong(cur.id, false, { pl: cur.pl, eid: cur.eid, key: cur.key });
        window.scrollTo(0, y);
        markLive(false);
      }
      // На экране песня, которой не было на телефоне, — пришла
      if (follow && live.kind === 'song' && screen === 'Song' && cur && cur.note) followLive();
      Sheets.synced(); // открытое окно нот — по новой версии песни (лист добавили/убрали)
    }
    Sheets.prefetch(); // листы нот — на телефон, чтобы были без сети
    Sheets.flush();    // аккорды, исправленные без связи, — в программу
    Store.relink().catch(() => { /* в следующий раз */ }); // пометки к тем же песням другого компьютера — сюда
    Swap.synced(!!r.swapped); // песни, которых здесь нет: подсказать; ноты добавленных песен — дослать
    if (first || full) {
      toast(`Песни загружены: ${Store.songs.size}`);
      if (first) welcome();
      // Попросить браузер не удалять песни, когда мало места (на установленном приложении обычно — да)
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    }
  } catch (e) {
    if (e.code === 'auth') await authLost();
    else if (BAD.includes(e.code)) conn = e.code;
    else if (e.code === 'net') conn = 'net';
    else toast('Песни не обновились: ' + e.message);
  } finally {
    prog = null;
    paintConn();
    if (syncAgain) { syncAgain = false; runSync(); }
  }
}
// Номер изменений у программы другой — докачать
function syncIf(x) {
  const m = Store.meta;
  if (x && (x.lib !== m.lib || x.seq !== m.since || x.lh !== m.lh)) runSync();
}

/* ----- Связь: WebSocket ----- */

let ws = null;
let wsTry = 0;   // неудачных попыток подряд: следующая через 1 → 2 → 4 … 30 с
let wsT = 0;
let wsPing = 0;
let wsLast = 0;  // когда пришло последнее сообщение

function connect() {
  clearTimeout(wsT);
  if (!Store.token || ws || conn === 'auth') return;
  let s;
  try { s = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + Store.base + '/ws'); } catch { lost(); return; }
  ws = s;
  let bye = '';
  s.onopen = () => { wsLast = Date.now(); s.send(JSON.stringify({ t: 'hello', v: 1, token: Store.token })); };
  s.onmessage = (e) => {
    wsLast = Date.now();
    let m = null;
    try { m = JSON.parse(e.data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'bye') bye = m.code;
    onMsg(m);
  };
  s.onerror = () => { /* close придёт следом */ };
  s.onclose = () => {
    if (ws !== s) return;
    ws = null;
    clearInterval(wsPing);
    if (typeof Op !== 'undefined') Op.onLost();
    if (bye === 'auth') return; // ключ отозван — не стучаться
    lost(bye);
  };
}
// Связь оборвалась (или не открылась): спросить по http, что случилось, и попробовать снова позже
async function lost(code) {
  clearTimeout(wsT);
  const wait = Math.min(30, 2 ** wsTry) * 1000;
  wsTry++;
  if (!code) {
    try {
      const me = await Store.api('/me', { timeout: 8000 });
      conn = 'ok'; // http проходит, WebSocket — нет (прокси?): песни всё равно докачаем
      Store.saveMe(me).catch(() => {});
      syncIf(me);
      Sheets.flush();
      mySyncSoon(0);
    } catch (e) {
      if (e.code === 'auth') { await authLost(); return; }
      conn = BAD.includes(e.code) ? e.code : 'net';
    }
    paintConn();
  }
  wsT = setTimeout(connect, wait);
}
function wsSend(m) {
  if (!ws || ws.readyState !== 1) { toast('Нет связи с программой'); return false; }
  ws.send(JSON.stringify(m));
  return true;
}
// Раз в 15 с «ты тут?»; ответа нет 8 с — связь мёртвая (ушли из Wi-Fi), открыть заново
function pingNow() {
  if (!ws || ws.readyState !== 1) return;
  const s = ws;
  const t0 = Date.now();
  s.send(JSON.stringify({ t: 'ping', id: t0 }));
  setTimeout(() => { if (ws === s && wsLast < t0) s.close(); }, 8000);
}
// Вернулись в приложение, появилась сеть — сразу, без ожидания
function wake() {
  if (!Store.token) return;
  if (ws && ws.readyState === 1) pingNow();
  else if (!ws) { wsTry = 0; connect(); }
}

function onMsg(m) {
  if (typeof Op !== 'undefined' && Op.onMsg(m)) return; // пульт оператора (op.js): ops, opr
  switch (m.t) {
    case 'welcome':
      if (typeof Op !== 'undefined') setTimeout(() => Op.onWelcome(), 0);
      wsTry = 0;
      conn = 'ok';
      clearInterval(wsPing);
      wsPing = setInterval(pingNow, PING_MS);
      Store.saveMe(m.me).catch(() => {});
      setSets(m.sets);
      applyLive(m.live);
      syncIf(m.me);
      Sheets.flush(); // правки без связи — в программу сразу при подключении (синхронизации может и не быть: в программе ничего не менялось)
      mySyncSoon(0);  // свои пометки и заметки — с компьютером (и с другими устройствами этого человека)
      if (m.time && tRtt === Infinity) { tOff = m.time - Date.now(); ls.set('mps.toff', String(Math.round(tOff))); }
      syncBurst();
      for (const x of m.msgs || []) gotMsg(x, false);
      if (m.metro && m.metro.on) gotMetro(m.metro); else if (mt && mt.shared) mtStop();
      paintConn();
      break;
    case 'pong': if (m.id && m.time) clockSample(Number(m.id), m.time); break;
    case 'msg': gotMsg(m.msg, true); break;
    case 'metro': if (m.metro && m.metro.on) syncBurst(); gotMetro(m.metro); break;
    case 'live': applyLive(m.live); break;
    case 'lib': syncIf({ lib: m.lib, seq: m.seq, lh: m.lh }); break;
    case 'sets': setSets(m.sets); break;
    case 'my': mySyncSoon(300); break; // другое устройство этого человека что-то пометило
    case 'me': {
      const wasCtl = !!(Store.me && Store.me.perms && Store.me.perms.control);
      const wasOp = !!(Store.me && Store.me.perms && Store.me.perms.op);
      Store.saveMe(m.me).catch(() => {});
      toast(m.me.perms.op && !wasOp ? 'Оператор дал полное управление — вкладка «Пульт»' : m.me.perms.control && !wasCtl ? 'Оператор разрешил листать слайды' : 'Права изменились');
      paintBar(); $('addSong').hidden = !canChords(); if (screen === 'Song') paintPick();
      if (typeof Op !== 'undefined') Op.perms();
      break;
    }
    case 'offer': Swap.answered(m.n); break; // песни, которые предложили, добавлены
    case 'err': toast(m.text || 'Ошибка'); break;
    case 'bye':
      if (m.code === 'auth') { authLost().catch(() => {}); break; }
      conn = BAD.includes(m.code) ? m.code : 'net';
      paintConn();
      break;
    default: break; // pong и новое из будущих версий
  }
}

/* ----- Сообщения группе ----- */

const QUICK = ['Повтор припева', 'Ещё раз', 'Тише', 'Громче', 'Медленнее', 'Быстрее', 'Последний раз', 'Заканчиваем'];
let msgs = [];
let mcT = 0;
const canMsg = () => !!(Store.me && Store.me.perms && Store.me.perms.msg);
const hm = (t) => new Date(t).toLocaleTimeString(I18n.loc, { hour: '2-digit', minute: '2-digit' });
function gotMsg(m, fresh) {
  if (!m || !m.id || msgs.some((x) => x.id === m.id)) return;
  msgs.push(m);
  if (msgs.length > 50) msgs.shift();
  if ($('msgDlg').open) paintMsgs();
  if (!fresh) return;
  $('mcFrom').textContent = (m.role === 'op' ? 'Оператор' : m.from) + ' · ' + hm(m.at);
  $('mcText').textContent = m.text;
  $('msgCard').hidden = false;
  try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch { /* нет вибрации */ }
  clearTimeout(mcT);
  mcT = setTimeout(() => { $('msgCard').hidden = true; }, 12000);
}
function paintMsgs() {
  $('msgList').replaceChildren(...msgs.slice().reverse().map((m) => {
    const d = el('div', 'msg-it');
    d.append(el('small', '', (m.role === 'op' ? 'Оператор' : m.from) + ' · ' + hm(m.at)), document.createTextNode(m.text));
    return d;
  }));
  $('msgSend').hidden = !canMsg();
  $('msgHint').textContent = canMsg() ? 'Увидят все телефоны группы и оператор.' : 'Писать группе могут Лидер и Звук. Сообщения от них и от оператора появятся здесь и сверху экрана.';
}
function openMsgs() {
  $('msgCard').hidden = true;
  paintMsgs();
  $('msgDlg').showModal();
}
function sendMsg(text) {
  const t = String(text || '').trim();
  if (!t) return;
  if (wsSend({ t: 'msg', text: t })) { $('msgText').value = ''; toast('Отправлено группе'); }
}

/* ----- Метроном: свой или общий (удары от t0 по часам программы) ----- */

let tOff = Number(ls.get('mps.toff', '0')) || 0; // время программы = Date.now() + tOff (помним — правки без связи метятся этим временем)
let tRtt = Infinity; // задержка лучшего замера
const srvNow = () => Date.now() + tOff;
function clockSample(sent, srv) {
  const now = Date.now();
  const rtt = now - sent;
  tRtt = Math.min(tRtt + 4, 5000); // старый лучший замер понемногу «стареет»
  if (rtt <= tRtt) { tRtt = rtt; tOff = srv - (sent + rtt / 2); ls.set('mps.toff', String(Math.round(tOff))); }
}
let mt = null;       // { on, bpm, beats, t0, shared, by }
let mtNext = 0;
let mtLast = -1;
let mtRaf = 0;
let mtTimer = 0;
let actx = null;
let mtBpm = Number(ls.get('mps.mtBpm', '72')) || 72;
let mtSig = Number(ls.get('mps.mtSig', '4')) || 4;
const mtSound = () => ls.get('mps.mtSnd', '0') === '1';
const per = () => 60000 / mt.bpm;
function audio() {
  actx = TouchKit.audioCtx(); // общий с пеналом (touch.js): на iPad — и в беззвучном режиме, и после блокировки экрана
  return actx;
}
function click(when, one) {
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.frequency.value = one ? 1650 : 1100;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(one ? 0.9 : 0.55, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
  o.connect(g).connect(actx.destination);
  o.start(when);
  o.stop(when + 0.06);
}
function mtStart(x) {
  mt = x;
  // Общий метроном пришёл от группы — своего нажатия не было: звук готовим сейчас, проснётся на первом касании (touch.js)
  if (mtSound()) audio();
  mtNext = Math.max(0, Math.ceil((srvNow() - mt.t0) / per()));
  mtLast = -1;
  cancelAnimationFrame(mtRaf);
  clearInterval(mtTimer);
  // Звук: расписание на 150 мс вперёд (WebAudio точнее таймеров)
  mtTimer = setInterval(() => {
    if (!mt) return;
    const now = srvNow();
    while (mt.t0 + mtNext * per() < now + 150) {
      const at = mt.t0 + mtNext * per();
      // контекст спит (iPad ждёт касания) — удары не копим, иначе проснётся и выдаст их пачкой
      if (mtSound() && actx && actx.state === 'running' && at >= now - 20) click(actx.currentTime + Math.max(0, at - now) / 1000, mtNext % mt.beats === 0);
      mtNext++;
    }
  }, 25);
  const frame = () => {
    if (!mt) return;
    const k = Math.floor((srvNow() - mt.t0) / per());
    if (k !== mtLast) { mtLast = k; paintBeat(k >= 0 ? k % mt.beats : -1); }
    mtRaf = requestAnimationFrame(frame);
  };
  frame();
  paintMetro();
}
function mtStop() {
  mt = null;
  cancelAnimationFrame(mtRaf);
  clearInterval(mtTimer);
  paintMetro();
}
function paintBeat(b) {
  for (const box of [$('mbDots'), $('mtBeats')]) [...box.children].forEach((d, i) => d.classList.toggle('on', i === b));
}
function paintMetro() {
  const on = !!mt;
  const beats = on ? mt.beats : mtSig;
  for (const box of [$('mbDots'), $('mtBeats')]) {
    if (box.children.length !== beats) box.replaceChildren(...Array.from({ length: beats }, (_, i) => el('i', i ? '' : 'one')));
  }
  $('metroBar').hidden = !on;
  $('metroBar').classList.toggle('shared', on && !!mt.shared);
  $('mbText').textContent = on ? '♩ ' + mt.bpm : '';
  if (document.activeElement !== $('mtBpm')) $('mtBpm').value = String(on ? mt.bpm : mtBpm);
  $('mtSig').textContent = String(beats);
  $('mtSound').checked = mtSound();
  $('mtGo').textContent = on ? 'Стоп' : 'Старт';
  const can = !!(Store.me && Store.me.perms && Store.me.perms.metro);
  $('mtGroup').hidden = !can;
  $('mtGroup').textContent = on && mt.shared ? 'Остановить у всей группы' : 'Для всей группы';
  $('mtSt').textContent = on && mt.shared ? `Общий метроном группы — включил(а) ${mt.by || 'оператор'}. Доли у всех в такт (по часам программы).`
    : on ? 'Метроном только на этом телефоне.' : can ? '«Старт» — только у вас, «Для всей группы» — у всех телефонов разом.' : 'Метроном на этом телефоне. Общий для группы включают Лидер, Звук или оператор.';
}
function openMetro() {
  if (!mt && cur && cur.song && cur.src) { // темп и размер песни
    if (cur.src.tempo) mtBpm = cur.src.tempo;
    const n = parseInt(cur.src.time, 10);
    if (n >= 1 && n <= 12) mtSig = n;
  }
  paintMetro();
  $('metroDlg').showModal();
}
// Поменяли темп или размер во время игры — заново с ближайшей доли
function mtChange(bpm, sig) {
  mtBpm = Math.max(30, Math.min(300, bpm));
  mtSig = Math.max(1, Math.min(12, sig));
  ls.set('mps.mtBpm', String(mtBpm));
  ls.set('mps.mtSig', String(mtSig));
  if (mt && mt.shared) { wsSend({ t: 'metro', on: true, bpm: mtBpm, beats: mtSig }); return; }
  if (mt) mtStart({ on: true, bpm: mtBpm, beats: mtSig, t0: srvNow() + 150 });
  else paintMetro();
}
function gotMetro(m) {
  if (m && m.on) mtStart({ ...m, shared: true });
  else if (mt && mt.shared) { mtStop(); toast('Общий метроном остановлен'); }
}
function syncBurst() { [0, 350, 700, 1050].forEach((d) => setTimeout(pingNow, d)); } // точнее поправка часов

/* ----- Свои данные: в файл и из файла ----- */

const MY_STORES = ['marks', 'mine'];
const myKeys = () => { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('mps.')) out.push(k); } } catch { /* нет доступа */ } return out; };
async function exportMine() {
  const data = { app: 'church-presenter', kind: 'team-mine', v: 1, at: Date.now(), who: Store.me ? Store.me.person.name : '', ls: {} };
  for (const st of MY_STORES) data[st] = await Store.allRec(st).catch(() => []);
  for (const k of myKeys()) data.ls[k] = ls.get(k, '');
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  await shareFile(blob, `мои-пометки-${new Date().toISOString().slice(0, 10)}.json`);
}
// Телефон умеет «Поделиться» файлом — удобнее (почта, мессенджер, «Файлы»); иначе — скачать.
// Android даёт делиться не всеми видами файлов (.json — нет, .txt — да)
async function shareFile(blob, name, text) {
  const file = typeof File === 'function' ? new File([blob], name, { type: blob.type }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name, ...(text ? { text } : {}) }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  toast('Файл сохранён в «Загрузки»');
}
async function importMine(file) {
  let d;
  let t = '';
  try { t = await file.text(); } catch { toast('Не получилось прочитать файл'); return; }
  try { d = JSON.parse(t); } catch { d = null; }
  if (!d || d.kind !== 'team-mine' || !Array.isArray(d.marks)) { if (!Sheets.openText(t, true)) toast('Это не файл с пометками приложения группы'); return; }
  const n = (d.marks || []).length + (d.mine || []).length;
  if (!(await ask(`Загрузить из файла ${n} записей (пометки, заметки, мои версии) и настройки? Записи тех же песен на этом телефоне заменятся.`, 'Загрузить'))) return;
  for (const st of MY_STORES) for (const r of d[st] || []) if (r && r.id) await Store.putRec(st, r).catch(() => {});
  for (const [k, v] of Object.entries(d.ls || {})) if (k.startsWith('mps.') && typeof v === 'string') ls.set(k, v);
  toast('Загружено — перезапускаю');
  setTimeout(() => location.reload(), 900);
}
async function paintMine() {
  try {
    const [m, v] = await Promise.all(MY_STORES.map((st) => Store.allRec(st)));
    $('iMine').textContent = `пометки: ${m.filter((x) => x.strokes && x.strokes.length).length}, заметки: ${m.filter((x) => x.note).length}, версии: ${v.length}`;
  } catch { $('iMine').textContent = '—'; }
}

/* ----- Установка на экран «Домой» ----- */

let installEv = null; // Android/Chrome: событие, по которому показывается окно установки
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
function installHint() {
  if (standalone()) return '';
  if (!window.isSecureContext) return 'Установить на экран «Домой» можно, когда приложение открыто по защищённому адресу (с замком) — его настраивает оператор.';
  if (installEv) return '';
  if (isIos()) return 'Установить: в Safari нажмите «Поделиться» (квадрат со стрелкой) → «На экран „Домой“».';
  return 'Установить: меню браузера (⋮) → «Установить приложение» или «Добавить на главный экран».';
}
function paintInstall() {
  const can = !!installEv && !standalone();
  $('iInstall').hidden = $('welInst').hidden = !can;
  const h = installHint();
  $('iInstallHint').hidden = !h;
  $('iInstallHint').textContent = h;
  $('welInstall').textContent = h;
}
async function doInstall() {
  if (!installEv) return;
  const ev = installEv;
  installEv = null;
  ev.prompt();
  try { const r = await ev.userChoice; if (r && r.outcome === 'accepted') toast('Приложение установлено'); } catch { /* закрыли */ }
  paintInstall();
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEv = e; paintInstall(); });
window.addEventListener('appinstalled', () => { installEv = null; paintInstall(); });

// Первый запуск: выбор языка (по умолчанию английский); потом — в «Сведениях»
function askLang() {
  if (ls.get('mps.langSet', '')) return;
  const d = $('langDlg');
  d.addEventListener('cancel', (e) => e.preventDefault());
  d.onclick = (e) => {
    const b = e.target.closest('button[data-l]');
    if (!b) return;
    I18n.set(b.dataset.l);
    ls.set('mps.langSet', '1');
    d.close();
    rerender();
  };
  d.showModal();
}

// Первый запуск: песни загрузились первый раз — что где
function welcome() {
  if (ls.get('mps.welcomed', '') || !Store.me) return;
  ls.set('mps.welcomed', '1');
  $('welTop').textContent = `${Store.me.person.name} (${Store.me.person.roleName}) — на телефоне ${Store.songs.size} песен.`;
  paintInstall();
  $('welDlg').showModal();
}

/* ----- Что на экране: «Следовать» / «Листать самому» ----- */

let live = { kind: 'none' };
let liveSlides = null; // { item, slides } — текст Библии и своих слайдов (приходит, когда пункт сменился)
let follow = ls.get('mps.follow', '1') === '1';
let sets = [];

function applyLive(l) {
  live = l && typeof l === 'object' ? l : { kind: 'none' };
  if (Array.isArray(live.slides)) liveSlides = { item: live.item, slides: live.slides };
  else if (!live.same || !liveSlides || liveSlides.item !== live.item) liveSlides = null;
  if (follow && (screen === 'Lib' || screen === 'Song')) followLive();
  else markLive(false);
  paintBar();
  if (libTab === 'sets' && screen === 'Lib') markSets();
}
const canCtl = () => !!(Store.me && Store.me.perms && Store.me.perms.control) && conn === 'ok';

// То, что на экране, — видом для экрана песни
function liveView() {
  const l = live;
  if (l.kind === 'song' && Store.songs.has(l.item)) {
    return songView(Store.songs.get(l.item), { pl: l.pl, eid: l.eid, key: keyOf(l.eid) });
  }
  if ((l.kind === 'bible' || l.kind === 'text') && liveSlides && liveSlides.slides.length) {
    return { id: l.item, name: l.name, kind: l.kind, src: liveSlides, pl: l.pl, eid: l.eid,
      slides: liveSlides.slides.map((z) => ({ id: z.id, label: z.label, text: z.text, pi: 0 })) };
  }
  const note = l.kind === 'none' ? 'Экран пуст — ждём, что покажет оператор.'
    : l.kind === 'song' ? `На экране песня «${l.name}» — её ещё нет на телефоне, загружаю…`
      : `На экране: ${l.name || 'видео или картинка'}` + (l.n > 1 && l.idx >= 0 ? ` — слайд ${l.idx + 1} из ${l.n}` : '');
  return { id: l.item || '', name: l.kind === 'none' ? 'Экран пуст' : l.name || 'На экране', slides: [], note, src: note };
}
function followLive() {
  const v = liveView();
  if (Pen.isOpen && screen === 'Song') { markLive(false); return; } // открыт пенал — песню под рукой не менять
  if (screen === 'Song' && cur && cur.id === v.id && (cur.base || cur.src) === (v.base || v.src)) { markLive(true); return; } // тот же пункт — только слайд
  // Экран очистили — песня остаётся перед глазами (доигрывают), снимается только отметка; в списке — остаёмся в списке
  if (live.kind === 'none' && (screen === 'Lib' || (cur && !cur.note))) { markLive(false); return; }
  openView(v, screen === 'Lib');
  markLive(true);
}
function setFollow(on, quiet) {
  follow = on;
  ls.set('mps.follow', on ? '1' : '0');
  if (on) followLive();
  if (!quiet) toast(on ? 'Следую за экраном' : 'Листаете сами — «Следовать» внизу вернёт');
  paintBar();
}
// Подпись текущего слайда для полосы внизу
function liveLabel() {
  const l = live;
  if (l.kind === 'none') return 'экран пуст';
  let z = null;
  if (l.kind === 'song') { const s = Store.songs.get(l.item); z = s && s.slides.find((x) => x.id === l.sid); if (z) return [l.name, z.label || z.part].filter(Boolean).join(' — '); }
  if (liveSlides) { z = liveSlides.slides.find((x) => x.id === l.sid); if (z && z.label) return /^\d+$/.test(z.label) ? `${l.name}:${z.label}` : `${l.name} — ${z.label}`; }
  return l.name + (l.n > 1 && l.idx >= 0 ? ` — ${l.idx + 1} из ${l.n}` : '');
}
function paintBar() {
  const bar = $('liveBar');
  const on = !!Store.token && conn === 'ok' && (screen === 'Lib' || screen === 'Song');
  bar.hidden = !on;
  document.body.classList.toggle('has-bar', on);
  if (!on) return;
  $('liveText').textContent = (follow ? 'Следую: ' : 'На экране: ') + liveLabel();
  $('liveText').disabled = follow && screen === 'Song';
  $('liveMode').textContent = follow ? 'Листать самому' : 'Следовать';
  $('liveMode').classList.toggle('primary', !follow);
  const ctl = canCtl();
  $('ctlRow').hidden = !ctl;
  document.body.classList.toggle('has-ctl', ctl);
}
function markLive(scroll) {
  const on = screen === 'Song' && cur && cur.id && cur.id === live.item;
  let hit = null;
  for (const sec of $('songBody').querySelectorAll('.sl')) {
    const y = !!on && sec.dataset.id === live.sid;
    sec.classList.toggle('cur', y);
    if (y) hit = sec;
  }
  if (hit && scroll) hit.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

/* ----- Сетлисты: плейлисты «для группы» ----- */

function setSets(list) {
  sets = Array.isArray(list) ? list : [];
  Store.setMeta('sets', sets).catch(() => {});
  renderSets();
}
const keyOf = (eid) => { for (const st of sets) for (const e of st.entries) if (e.eid === eid) return e.key || ''; return ''; };
const dayName = (d) => { try { return new Date(d + 'T12:00').toLocaleDateString(I18n.loc, { weekday: 'short', day: 'numeric', month: 'long' }); } catch { return d; } };
const KIND = { song: '', bible: 'Библия', media: 'Видео', deck: 'Презентация', audio: 'Музыка', custom: 'Слайды', mixed: 'Слайды' };
function renderSets() {
  const box = $('setList');
  $('setCount').textContent = sets.length ? String(sets.length) : '';
  if (!sets.length) {
    box.replaceChildren(el('p', 'empty', 'Сетлистов пока нет. Оператор отмечает плейлист галочкой «Для группы» (окно «Группа» → «Сетлисты»).'));
    return;
  }
  box.replaceChildren(...sets.map((st) => {
    const sec = el('section', 'set');
    const h = el('h2', '', st.name);
    if (st.date) h.prepend(el('span', 'date', dayName(st.date)));
    sec.append(h);
    if (!st.entries.length) sec.append(el('p', 'hint', 'Пока пусто'));
    st.entries.forEach((e, i) => {
      const b = el('button', 'item set-row');
      b.type = 'button';
      b.dataset.eid = e.eid;
      b.dataset.set = st.id;
      const has = e.kind === 'song' && Store.songs.has(e.item);
      const tt = el('span', 't', e.name);
      tt.dataset.noi18n = ''; // названия песен не переводим
      b.append(el('span', 'n', String(i + 1)), tt);
      if (KIND[e.kind]) b.append(el('span', 'kind', KIND[e.kind]));
      if (e.key) b.append(el('span', 'key', e.key));
      if (e.kind === 'song' && !has) b.classList.add('dim');
      sec.append(b);
    });
    return sec;
  }));
  markSets();
}
function markSets() {
  for (const b of $('setList').querySelectorAll('.set-row')) b.classList.toggle('cur', !!live.eid && b.dataset.eid === live.eid);
}
function openSetRow(b) {
  const st = sets.find((x) => x.id === b.dataset.set);
  const e = st && st.entries.find((x) => x.eid === b.dataset.eid);
  if (!e) return;
  if (live.eid === e.eid || (live.item === e.item && live.kind !== 'song')) { if (follow) followLive(); else openView(liveView(), true); markLive(true); return; }
  if (e.kind === 'song' && openSong(e.item, true, { pl: st.id, eid: e.eid, key: e.key })) { if (follow) setFollow(false); return; }
  toast(e.kind === 'song' ? 'Этой песни ещё нет на телефоне — обновите песни (меню «…»)' : 'Это не песня — текст будет виден, когда оператор её покажет');
}

/* ----- Список песен ----- */

let rows = [];
let shown = 0;
const PAGE = 120;
const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) more(); }, { rootMargin: '600px' }) : null;
const sentinel = el('div');
let libTab = ls.get('mps.tab', 'songs') === 'sets' ? 'sets' : 'songs';

function setTab(t) {
  libTab = t;
  ls.set('mps.tab', t);
  $('tabSongs').setAttribute('aria-selected', String(t === 'songs'));
  $('tabSets').setAttribute('aria-selected', String(t === 'sets'));
  $('songsPane').hidden = t !== 'songs';
  $('setList').hidden = t !== 'sets';
  window.scrollTo(0, 0);
  if (t === 'sets') renderSets();
}

function fillLibs() {
  const sel = $('libSel');
  const want = ls.get('mps.lib', '');
  sel.replaceChildren(el('option', '', 'Все песни'), ...Store.libs.filter((l) => l.songs.length).map((l) => {
    const o = el('option', '', l.name);
    o.value = l.id;
    return o;
  }));
  sel.firstChild.value = '';
  sel.value = Store.libs.some((l) => l.id === want && l.songs.length) ? want : '';
}

function firstLine(s) {
  const z = s.slides.find((x) => x.text.trim());
  return z ? z.text.trim().split('\n')[0] : '';
}
// «Не синхронизированные»: песни из ссылки/файла, которых ещё нет в программе (только на этом телефоне)
function renderExt() {
  const box = $('extBox');
  const q = $('q').value.trim().toLowerCase();
  const rs = Sheets.extList().filter((r) => !q || r.name.toLowerCase().includes(q));
  box.hidden = !rs.length;
  box.replaceChildren();
  if (!rs.length) return;
  box.append(el('div', 'ext-h', 'Не синхронизированные'));
  for (const r of rs) {
    const row = el('div', 'ext-row');
    const b = el('button', 'item');
    b.type = 'button';
    const t1 = el('span', 't', r.name);
    const lib = r.sg && !r.base && (Store.libs.find((l) => l.id === r.song.lib) || {}).name;
    const t2 = el('span', 's', [r.sg ? (r.base ? 'изменённая песня' : 'новая песня') + (lib ? ` → «${lib}»` : '') : r.ed ? (r.mine ? 'ваша правка' : `правка от ${r.who || '?'}`) : r.who && `от ${r.who}`,
      r.sg && r.chords && 'аккорды', (r.sheets || []).length && `нот: ${r.sheets.length}`].filter(Boolean).join(' · '));
    t1.dataset.noi18n = '';
    t2.dataset.noi18n = '';
    b.append(t1, t2);
    b.onclick = () => Sheets.openExt(r.id);
    const x = el('button', 'ext-x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', 'Убрать');
    x.dataset.noi18n = '';
    x.onclick = async () => { if (await ask(r.ed || r.sg ? `Убрать правку «${r.name}»? В программу она тогда не уйдёт с этого телефона.` : `Убрать «${r.name}» из «Не синхронизированные»? Она лежит только на этом телефоне.`, 'Убрать')) { await Sheets.delExt(r.id); renderExt(); } };
    row.append(b);
    // песня с планшета — дописать, поменять аккорды и ноты, пока не ушла в программу
    if ((r.sg || r.ext) && canChords()) { const e = el('button', 'ext-x ext-ed', r.sg ? 'Изменить' : 'В программу'); e.type = 'button'; e.onclick = () => SongEd.openDraft(r.id); row.append(e); }
    row.append(x);
    box.append(row);
  }
}
window.renderExt = renderExt;
function renderList() {
  renderExt();
  $('addSong').hidden = !canChords(); // новая песня с планшета (songed.js)
  rows = Store.search($('q').value, $('libSel').value);
  shown = 0;
  $('list').replaceChildren();
  more();
  $('libCount').textContent = Store.songs.size ? String(rows.length) : '';
  const e = $('empty');
  e.hidden = rows.length > 0;
  if (!rows.length) {
    e.textContent = Store.songs.size ? 'Ничего не нашлось. Попробуйте часть слова или номер.'
      : conn === 'net' ? 'Песен на телефоне ещё нет. Нужна связь с программой: телефон в той же сети Wi-Fi, что и компьютер.'
        : 'Загружаю песни…';
  }
}
function more() {
  const list = $('list');
  const end = Math.min(rows.length, shown + PAGE);
  const frag = document.createDocumentFragment();
  for (; shown < end; shown++) {
    const s = rows[shown];
    const b = el('button', 'item');
    b.type = 'button';
    b.setAttribute('role', 'listitem');
    b.dataset.id = s.id;
    const t1 = el('span', 't', s.name);
    const t2 = el('span', 's', firstLine(s));
    t1.dataset.noi18n = '';
    t2.dataset.noi18n = '';
    b.append(t1, t2);
    frag.append(b);
  }
  list.append(frag);
  if (shown < rows.length) {
    list.append(sentinel);
    if (io) { io.disconnect(); io.observe(sentinel); }
  } else if (io) io.disconnect();
}

/* ----- Аккорды: показать, транспонировать, капо ----- */

const chordsShown = () => { const v = ls.get('mps.chords', ''); return v ? v === '1' : !(Store.me && ['vocal', 'sound', 'tech'].includes(Store.me.person.role)); };
let trAll = {};
try { trAll = JSON.parse(ls.get('mps.tr', '{}')) || {}; } catch { trAll = {}; }
// { t: полутонов, capo } — своё у песни, иначе от тональности строки сетлиста
function trOf(v) {
  const own = trAll[v.id];
  if (own) return { t: Number(own.t) || 0, capo: Number(own.capo) || 0, own: true };
  const s = v.src || {};
  return { t: v.key && s.key ? Chords.interval(s.key, v.key) : 0, capo: 0, own: false };
}
function setTr(id, t, capo) {
  if (!t && !capo) delete trAll[id]; else trAll[id] = { t, capo };
  ls.set('mps.tr', JSON.stringify(trAll));
  Store.lsTouch('mps.tr');
}
// Право «Может править аккорды» — и без связи: тогда аккорды ждут на телефоне и уходят в программу при связи (Sheets.flush)
const canChords = () => !!(Store.me && Store.me.perms && Store.me.perms.chords);
const online = () => conn === 'ok';
const keyNow = (v) => { const s = v.src || {}; const tr = v.tr || { t: 0 }; return s.key ? Chords.keyShift(s.key, tr.t) || s.key : v.key || ''; };
// Строка аккордов «[Am]Сла[G]ва» → места в строке слайда (по счёту букв: пробелы и знаки могут отличаться)
// Второй язык песни (two): аккорды написаны над первым — встают на тот же по счёту слог (songlang.js)
function chordMarks(line, raw, n, flat, two) {
  const sp = Chords.split(raw);
  if (!sp.marks.length) return [];
  if (two) return sp.marks.map((m) => ({ at: SongLang.chordAt(sp.text, m.at, line), c: Chords.shift(m.c, n, flat) }));
  const isL = (ch) => /[\p{L}\p{N}]/u.test(ch);
  const letters = (s, upto) => { let k = 0; for (let i = 0; i < upto && i < s.length; i++) if (isL(s[i])) k++; return k; };
  const atLetter = (s, k) => { let c = 0; for (let i = 0; i < s.length; i++) { if (isL(s[i])) { if (c === k) return i; c++; } } return s.length; };
  return sp.marks.map((m) => ({ at: atLetter(line, letters(sp.text, m.at)), c: Chords.shift(m.c, n, flat) }));
}
/* ----- Правка аккордов с телефона (право «Может править аккорды») ----- */

// Текст песни без повторов — по частям, с обозначениями [Куплет 1]
function plainOf(v) {
  const out = [];
  for (const z of v.slides || []) {
    if ((z.occ || 1) > 1) continue;
    if (z.pi === 0 && (z.label || z.part)) out.push((out.length ? '\n' : '') + '[' + (z.label || z.part) + ']');
    else if (out.length) out.push('');
    out.push(String(z.text || '').trim());
  }
  return out.join('\n');
}
function openChordsEd() {
  const v = cur;
  if (!v || !v.song || !v.id) return;
  const s = v.src || {};
  $('chTitle').textContent = v.name;
  $('chTa').value = Chords.toRows(s.chords || plainOf(v)); // аккорды — строкой над текстом
  $('chPaste').value = '';
  // быстрые аккорды в тональности песни: I ii iii IV V vi
  const n = s.key ? Chords.interval('C', s.key) : 7;
  const flat = Chords.flatFor(s.key || 'G', 0, '');
  const keys = ['C', 'Dm', 'Em', 'F', 'G', 'Am'].map((c) => Chords.shift(c, n, flat));
  $('chKeys').replaceChildren(...keys.map((c) => Object.assign(el('button', '', c), { type: 'button' })).map((b) => { b.dataset.c = b.textContent; return b; }));
  $('chDlg').showModal();
  chTab(s.chords ? 2 : 1);
  $('chHint').textContent = s.chords ? 'Аккорды стоят строкой над текстом: сдвигайте пробелами, чтобы аккорд был над нужным слогом. Текст песни в программе не меняется.'
    : 'Так выглядит текст песни. Добавьте над строкой строку аккордов (например «Am    G») — каждый аккорд над своим слогом. Кнопки выше вставляют аккорд в место курсора.';
}
// Шаг 1 — вставить текст с аккордами, шаг 2 — результат
function chTab(n) {
  $('chP1').hidden = n !== 1;
  $('chP2').hidden = n !== 2;
  $('chT1').setAttribute('aria-pressed', String(n === 1));
  $('chT2').setAttribute('aria-pressed', String(n === 2));
}
// Аккорд в место курсора (кнопка «[ ]» — пустые скобки, курсор внутри)
function putChord(c) {
  const ta = $('chTa');
  const a = ta.selectionStart;
  const b = ta.selectionEnd;
  ta.setRangeText(c, a, b, 'end');
  ta.focus();
}
// Что вставили (с сайта, из файла) — на ОРИГИНАЛЬНЫЙ текст песни: слова и обозначения частей не меняются, добавляются аккорды
function fitChordsEd() {
  const v = cur;
  const src = $('chPaste').value;
  if (!src.trim()) { toast('Сначала вставьте текст с аккордами'); return; }
  if (!Chords.hasChords(src)) { toast('Не вижу аккордов: они должны быть в [скобках] или строкой над словами'); return; }
  const r = Chords.align(src, plainOf(v));
  if (!r.exact && !r.fuzzy) { toast('Строки не похожи на текст этой песни — проверьте, что вставили ту же песню'); return; }
  $('chTa').value = Chords.toRows(r.text);
  chTab(2);
  $('chHint').textContent = `Аккорды легли на ${r.exact + r.fuzzy} из ${r.total} строк основного текста${r.fuzzy ? ` (${r.fuzzy} — по похожести, проверьте)` : ''}${r.none ? `; без аккордов: ${r.none}` : ''}. Поправьте при необходимости и нажмите «Сохранить в программу».`;
}
function loadChordsFile() {
  const f = $('chFileIn').files[0];
  $('chFileIn').value = '';
  if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    let t = String(rd.result || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    // ChordPro: {title: …}, {soc} … — служебные строки убираем, части оставляем
    t = t.split('\n').map((l) => {
      const d = l.trim().match(/^\{\s*([\w-]+)\s*(?::\s*(.*?))?\s*\}$/);
      if (!d) return l.trim().startsWith('#') ? null : l;
      const k = d[1].toLowerCase();
      if (/^(soc|start_of_chorus)$/.test(k)) return '[' + (d[2] || 'Припев') + ']';
      if (/^(sov|start_of_verse)$/.test(k)) return '[' + (d[2] || 'Куплет') + ']';
      if (/^(sob|start_of_bridge)$/.test(k)) return '[' + (d[2] || 'Бридж') + ']';
      if ((k === 'c' || k === 'comment') && d[2]) return '[' + d[2] + ']';
      return null;
    }).filter((l) => l !== null).join('\n');
    $('chPaste').value = t;
    fitChordsEd();
  };
  rd.onerror = () => toast('Не получилось прочитать файл');
  rd.readAsText(f);
}
let chBusy = false;
async function saveChordsEd() {
  const v = cur;
  if (!v || !v.id || chBusy) return;
  const text = Chords.toInline($('chTa').value).replace(/\s+$/, '');
  if (text.trim() && !Chords.hasChords(text)) { toast('В тексте нет аккордов — впишите их строкой над словами'); return; }
  if (!canChords()) { toast('Право править аккорды снято — аккорды не сохранены'); return; }
  chBusy = true;
  $('chSave').disabled = true;
  // Без связи — сохранить на телефоне, отправится само
  const keep = async () => {
    // с ключом из программы — подписанная правка (её донесёт до программы любой телефон группы); без ключа — только свой телефон
    try { await (Sheets.canSign() ? Sheets.saveMyEdit(v.id, text) : Sheets.saveMyChords(v.id, text)); } catch (e) { toast(e.message || 'Не хватило места на телефоне'); return; }
    $('chDlg').close();
    toast('Нет связи — аккорды сохранены на телефоне и уйдут в программу, когда он подключится');
    if (cur && cur.id === v.id) { const y = window.scrollY; openSong(v.id, false, { pl: cur.pl, eid: cur.eid, key: cur.key }); window.scrollTo(0, y); markLive(false); }
  };
  try {
    if (!online()) { await keep(); return; }
    // у песни есть неотправленная правка (листы нот без связи) — дополнить её и отправить целиком
    const g = Sheets.got(v.id);
    if (g && g.ed && Sheets.canSign()) {
      try { await Sheets.saveMyEdit(v.id, text); } catch (e) { toast(e.message || 'Не получилось'); return; }
      $('chDlg').close();
      await Sheets.flush();
      return;
    }
    try {
      await Store.api('/songs/chords', { method: 'POST', body: { id: v.id, chords: text } });
    } catch (e) {
      if (e.code === 'net') { await keep(); return; }
      throw e;
    }
    await Sheets.dropPend(v.id);
    $('chDlg').close();
    toast(text.trim() ? 'Аккорды сохранены в программе' : 'Аккорды убраны');
    await runSync();
    const s = Store.songs.get(v.id);
    if (cur && cur.id === v.id && s) { const y = window.scrollY; openSong(v.id, false, { pl: cur.pl, eid: cur.eid, key: cur.key }); window.scrollTo(0, y); markLive(false); }
  } catch (e) {
    toast(e.message || 'Не получилось отправить аккорды');
  } finally {
    chBusy = false;
    $('chSave').disabled = false;
  }
}
function paintKey() {
  const v = cur;
  const s = (v && v.src) || {};
  const can = !!(v && v.song); // у всех: там «Перенести или поделиться»
  $('songKey').hidden = !can;
  if (!can) return;
  const tr = v.tr || { t: 0, capo: 0 };
  $('songKey').textContent = (keyNow(v) || 'Аккорды') + (tr.capo ? ` · капо ${tr.capo}` : '');
  $('songKey').classList.toggle('moved', !!tr.t);
}
function paintKeyDlg() {
  const v = cur;
  if (!v || !v.song) return;
  const s = v.src || {};
  const tr = v.tr || { t: 0, capo: 0 };
  $('kChords').checked = chordsShown();
  $('kFs').textContent = fs;
  $('kCfs').textContent = cfs;
  $('kChords').disabled = !s.chords;
  const sign = (n) => (n > 0 ? '+' + n : String(n));
  $('kKey').textContent = s.key ? keyNow(v) + (tr.t ? ` (${sign(tr.t)})` : '') : tr.t ? sign(tr.t) : 'как написано';
  $('kCapo').textContent = tr.capo ? String(tr.capo) : 'нет';
  const shape = s.key ? Chords.keyShift(s.key, tr.t - tr.capo) : '';
  $('kHint').textContent = !s.chords ? (canChords() ? 'У этой песни нет аккордов — впишите их кнопкой «Править аккорды».' : 'У этой песни нет аккордов. Оператор может вписать их в окне песни («Аккорды для сценического экрана»).')
    : tr.capo ? `Капо на ${tr.capo}-м ладу: аккорды показаны аппликатурой${shape ? ' ' + shape : ''}, звучит ${keyNow(v) || 'как написано'}.`
      : s.key ? `Тональность в программе — ${s.key}.` + (v.key && Chords.interval(s.key, v.key) ? ` В сетлисте — ${v.key}.` : '') : '';
  $('kEdit').hidden = !canChords() || !v.id;
  $('kSong').hidden = !canChords() || !v.id;
  $('kShare').hidden = !Sheets.canShare(v);
  $('kReset').disabled = !tr.t && !tr.capo;
}
function retune(t, capo) {
  if (!cur || !cur.song) return;
  setTr(cur.id, t, Math.max(0, Math.min(11, capo)));
  rerender();
  paintKeyDlg();
}
// Показать открытую песню заново, не теряя места
function rerender() {
  if (!cur) return;
  const y = window.scrollY;
  openView(cur, false);
  window.scrollTo(0, y);
  markLive(false);
}

/* ----- «Моя версия»: переключатель и плашка «Оригинал изменился» ----- */

// Песня на двух языках: какой язык на этом телефоне (songlang.js)
let songLang = null;
try { songLang = JSON.parse(ls.get('mps.sl', 'null')); } catch { songLang = null; }
function langBar(v, now) {
  const bar = el('div', 'mvbar lg');
  const seg = el('div', 'seg');
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', 'Язык песни');
  for (const [n, t] of [[1, 'Язык 1'], [2, 'Язык 2'], ['b', 'Оба']]) {
    const b = el('button', '', t);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(n === now));
    b.onclick = () => {
      if (n === now) return;
      if (Pen.isOpen) Pen.close();
      songLang = n;
      ls.set('mps.sl', JSON.stringify(songLang));
      rerender();
    };
    seg.append(b);
  }
  bar.append(seg);
  return bar;
}
function mineBar(v, mine) {
  const bar = el('div', 'mvbar');
  const seg = el('div', 'seg');
  const bo = el('button', '', 'Оригинал');
  const bm = el('button', '', 'Моя версия');
  bo.setAttribute('aria-pressed', String(!mine));
  bm.setAttribute('aria-pressed', String(mine));
  bo.onclick = () => { if (mine) { Mine.setOn(v.id, false); rerender(); } };
  bm.onclick = () => { if (mine) return; if (Mine.has(v.id)) { Mine.setOn(v.id, true); rerender(); } else openMine(v); };
  seg.append(bo, bm);
  bar.append(seg);
  if (mine) { const be = el('button', 'mv-ed', 'Изменить'); be.onclick = () => openMine(v); bar.append(be); }
  return bar;
}
function openMine(v) {
  if (Pen.isOpen) Pen.close();
  Mine.edit(v);
}
function mineChanged(v, list) {
  const box = el('div', 'mvchg');
  box.append(el('b', '', 'Оригинал изменился'), el('span', 'hint', ' — ' + list.map((c) => c.label || 'текст').join(', ')));
  const det = el('div', 'mvdiff');
  det.hidden = true;
  for (const c of list) {
    det.append(el('h4', '', c.label || 'Текст'));
    for (const [op, t] of Mine.diff(c.was, c.now)) det.append(el('div', 'df ' + { '-': 'del', '+': 'add', '=': 'same' }[op], (op === '=' ? '  ' : op + ' ') + (t || ' ')));
  }
  const btns = el('div', 'btns');
  const bShow = el('button', '', 'Что изменилось');
  bShow.onclick = () => { det.hidden = !det.hidden; bShow.textContent = det.hidden ? 'Что изменилось' : 'Скрыть'; };
  const bKeep = el('button', '', 'Оставить мою');
  bKeep.onclick = () => { Mine.keep(v.id, list, false); toast('Ваша версия оставлена'); rerender(); };
  const bNew = el('button', '', 'Взять из оригинала');
  bNew.onclick = async () => {
    if (!(await ask('Изменённые части станут как в новом оригинале — ваши правки в них пропадут.', 'Взять'))) return;
    Mine.keep(v.id, list, true);
    rerender();
  };
  btns.append(bShow, bKeep, bNew);
  box.append(det, btns);
  return box;
}

/* ----- Песня (и то, что на экране: Библия, свои слайды) ----- */

let listY = 0;
let cur = null;       // что открыто: { id, name, slides, song?, kind?, note?, src, pl?, eid?, key? }
let fs = Math.min(44, Math.max(14, Number(ls.get('mps.fs', 22)) || 22));
function setFs(v) {
  fs = Math.min(44, Math.max(14, v));
  document.documentElement.style.setProperty('--fs', fs + 'px');
  ls.set('mps.fs', String(fs));
  spaceChords();
}
// Размер аккордов — отдельно от текста (меню «Аккорды и тональность»)
let cfs = Math.min(40, Math.max(10, Number(ls.get('mps.cfs', 18)) || 18));
function setCfs(v) {
  cfs = Math.min(40, Math.max(10, v));
  document.documentElement.style.setProperty('--cfs', cfs + 'px');
  ls.set('mps.cfs', String(cfs));
  if ($('kCfs')) $('kCfs').textContent = cfs;
  spaceChords();
}
// Слипшиеся аккорды: если подпись упирается в следующую — раздвигаем слова (отступ у значка .cd), пока хватает места
let spaceT = 0;
function spaceChords() {
  cancelAnimationFrame(spaceT);
  spaceT = requestAnimationFrame(() => {
    const body = $('songBody');
    if (!body || screen !== 'Song') return;
    const lines = [...body.querySelectorAll('.ln.ch')];
    for (const ln of lines) for (const c of ln.querySelectorAll('.cd')) c.style.marginLeft = '';
    const gap = cfs * 0.35;
    for (const ln of lines) {
      const cds = [...ln.querySelectorAll('.cd')];
      if (cds.length < 2) continue;
      const pos = cds.map((c) => { const r = c.getBoundingClientRect(); return { l: r.left, t: Math.round(r.top), w: c.firstChild.offsetWidth }; });
      let shift = 0;
      let prev = null;
      for (let i = 0; i < cds.length; i++) {
        const q = pos[i];
        if (!prev || Math.abs(q.t - prev.t) > cfs * 0.6) { shift = 0; prev = { r: -1e9, t: q.t }; }
        const left = q.l + shift;
        const need = prev.r + gap - left;
        if (need > 0.5) { cds[i].style.marginLeft = need.toFixed(1) + 'px'; shift += need; }
        prev = { r: q.l + shift + q.w, t: q.t };
      }
    }
    if (window.Pen && Pen.relayout) Pen.relayout(); // пометки держатся за слова — слова сдвинулись
  });
}
let spaceW = 0;
window.addEventListener('resize', () => { if (window.innerWidth !== spaceW) { spaceW = window.innerWidth; spaceChords(); } });
// base — песня как пришла из программы; src — она же с аккордами из чужого файла (got, sheets.js), если человек их наложил у себя
function songView(s, ctx) {
  const g = Sheets.got(s.id);
  const src = g && (g.chords || g.pend) ? { ...s, chords: g.chords, key: g.key || s.key } : s;
  return { id: s.id, name: s.name, slides: s.slides, song: true, src, base: s, got: g, ...(ctx || {}) };
}
function openSong(id, push, ctx) {
  const s = Store.songs.get(id);
  if (!s) return false;
  openView(songView(s, ctx), push);
  return true;
}
function openView(v, push) {
  if (screen === 'Lib') listY = window.scrollY;
  const fresh = !(screen === 'Song' && cur && cur.id && cur.id === v.id); // перешли на другую песню (а не обновили эту)
  cur = v;
  $('songTitle').textContent = v.name;
  const body = $('songBody');
  body.replaceChildren();
  if (v.note) body.append(el('p', 'note', v.note));
  if (v.extId) Sheets.extBar(v, body); // «Не синхронизированные»: поделиться, изменить
  // Песня: тональность, темп, размер; аккорды — с транспонированием и капо
  const src = v.song ? v.src || {} : {};
  const sheet = v.song && src.chords && chordsShown() ? Chords.sheet(src.chords) : null;
  v.tr = v.song ? trOf(v) : { t: 0, capo: 0 };
  const n = v.tr.t - v.tr.capo;
  const flat = Chords.flatFor(src.key, n, src.chords);
  const info = [keyNow(v) && `Тональность ${keyNow(v)}` + (v.tr.t && src.key ? ` (в программе ${src.key})` : ''),
    v.tr.capo && `капо ${v.tr.capo}`, src.tempo && `♩ = ${src.tempo}`, src.time].filter(Boolean);
  if (v.song && info.length) body.append(el('p', 'meta', info.join(' · ')));
  if (v.song) Sheets.bar(v, body); // ноты и «аккорды из файла»
  paintKey();
  // «Моя версия»: свой текст с оформлением, свои пометки
  let slides = v.slides;
  let rich = false;
  v.markKey = '';
  // Второй язык: у текста на нём свои пометки и своя «Моя версия» (ключ с «~2»); оба языка сразу — свои пометки («~b»)
  const two = v.song && v.id ? SongLang.pick(v.slides, songLang) : 1;
  if (v.song && SongLang.has2(v.slides)) body.append(langBar(v, two));
  let mv0 = v; // что правит «Моя версия»
  if (two === 2) {
    slides = v.slides.map((z) => ({ ...z, text: z.text2 || z.text, orig: z.text2 ? z.text : '' }));
    mv0 = { ...v, id: v.id + '~2', slides };
    v.markKey = mv0.id;
  } else if (two === 'b') v.markKey = v.id + '~b';
  if (v.song && v.id && two !== 'b') {
    const mv = Mine.has(mv0.id) ? Mine.view(mv0) : null;
    const mine = !!mv && Mine.on(mv0.id);
    body.append(mineBar(mv0, mine));
    if (mv && mv.changed.length) body.append(mineChanged(mv0, mv.changed));
    if (mine) { slides = mv.slides; rich = true; v.markKey = 'my:' + mv0.id; }
  }
  // Порядок частей (аранжировка), если части подписаны
  const order = v.song ? v.slides.filter((z) => z.pi === 0 && (z.label || z.part)).map((z) => z.label || z.part) : [];
  if (order.length > 1) body.append(el('p', 'order', order.join(' → ')));
  const verses = v.kind === 'bible';
  for (const z of slides) {
    if (rich && !String(z.text).trim()) continue; // часть убрана в моей версии
    const head = v.song ? z.pi === 0 && (z.label || z.part) : !!z.label && !(verses && /^\d+$/.test(z.label));
    const sec = el('section', 'sl' + (head ? ' part' : ''));
    sec.dataset.id = z.id;
    if (head) sec.append(el('h3', '', v.song ? z.label || z.part : z.label));
    const tx = textBlock(z.text || (z.label && !head ? '' : '—'), sheet ? Chords.forText(sheet, z.orig || (rich ? Mine.plain(z.text) : z.text)) : null, n, flat, rich, !!z.orig);
    if (verses && /^\d+$/.test(z.label || '') && tx.firstChild) tx.firstChild.prepend(el('b', 'vn', z.label + ' '));
    sec.append(tx);
    if (two === 'b' && z.text2) { const t2 = textBlock(z.text2, null, 0, false, false); t2.classList.add('tx2'); sec.append(t2); }
    body.append(sec);
  }
  if (!v.slides.length && !v.note) body.append(el('p', 'hint', 'Нет текста'));
  show('Song');
  spaceChords();
  window.scrollTo(0, 0);
  if (push) history.pushState({ song: v.id || 'live' }, '');
  else if (!history.state || !history.state.song) history.pushState({ song: v.id || 'live' }, '');
  Pen.show(v);
  if (push && fresh) Sheets.auto(v); // роль «Пианист» — сразу ноты на весь экран
}
// Текст слайда: строка — .ln, слово — .w (по словам держатся пометки); аккорды — значки .cd внутри слов;
// rich — разметка «Моей версии» (Mine.parse): выделить / замазать / подчеркнуть — обёртки внутри слов, подписи — между словами
const cdEl = (c) => { const i = el('i', 'cd'); i.append(el('b', '', c)); return i; };
function textBlock(text, chordLines, n, flat, rich, two) {
  const tx = el('div', 'tx');
  tx.dataset.noi18n = '';
  let k = 0; // аккорды приложены к непустым строкам слайда
  for (const raw of String(text).split('\n')) {
    const p = rich ? Mine.parse(raw) : { text: raw, fx: [], caps: [] };
    const line = p.text;
    const ln = el('div', 'ln');
    const marks = chordLines && chordLines.length && line.trim() ? chordMarks(line, chordLines[k++] || '', n, flat, two) : [];
    let i = 0;
    let m = 0;
    let c = 0;
    // кусок строки [a, b) — в обёртках оформления
    const piece = (box, a, b) => {
      if (b <= a) return;
      const cls = p.fx.filter((f) => f.a < b && f.b > a).map((f) => 'f-' + f.k);
      box.append(cls.length ? el('span', cls.join(' '), line.slice(a, b)) : line.slice(a, b));
    };
    const cuts = (a, b, extra) => [...new Set([a, b, ...p.fx.flatMap((f) => [f.a, f.b]), ...extra])].filter((x) => x >= a && x <= b).sort((x, y) => x - y);
    for (const part of line.split(/(\s+)/)) {
      if (!part) continue;
      const end = i + part.length;
      while (c < p.caps.length && p.caps[c].at <= i) ln.append(el('span', 'cap', p.caps[c++].t));
      if (/^\s+$/.test(part)) {
        while (m < marks.length && marks[m].at < end) ln.append(cdEl(marks[m++].c));
        const pts = cuts(i, end, []);
        for (let j = 0; j + 1 < pts.length; j++) piece(ln, pts[j], pts[j + 1]);
      } else {
        const w = el('span', 'w');
        const pts = cuts(i, end, marks.slice(m).filter((x) => x.at < end).map((x) => x.at));
        for (let j = 0; j + 1 < pts.length; j++) {
          while (m < marks.length && marks[m].at <= pts[j]) w.append(cdEl(marks[m++].c));
          piece(w, pts[j], pts[j + 1]);
        }
        ln.append(w);
        while (c < p.caps.length && p.caps[c].at < end) ln.append(el('span', 'cap', p.caps[c++].t));
      }
      i = end;
    }
    while (m < marks.length) ln.append(cdEl(marks[m++].c));
    while (c < p.caps.length) ln.append(el('span', 'cap', p.caps[c++].t));
    if (marks.length) ln.classList.add('ch');
    tx.append(ln);
  }
  return tx;
}
function closeSong() {
  Pen.close();
  if (follow) setFollow(false);
  show('Lib');
  window.scrollTo(0, listY);
}

// Слайд под пальцем (право «Может листать»): кнопка «Показать на экране»
let picked = '';
function paintPick() {
  for (const sec of $('songBody').querySelectorAll('.sl')) {
    const y = canCtl() && sec.dataset.id === picked;
    sec.classList.toggle('pick', y);
    const b = sec.querySelector('.show-btn');
    if (y && !b) {
      const btn = el('button', 'show-btn primary', 'Показать на экране');
      btn.type = 'button';
      sec.append(btn);
    } else if (!y && b) b.remove();
  }
}
function onSlideTap(e) {
  const cov = e.target.closest('.f-cov');
  if (cov) { cov.classList.toggle('peek'); return; } // замазанное — подсмотреть
  if (e.target.closest('.show-btn')) {
    const sec = e.target.closest('.sl');
    if (cur && sec && wsSend({ t: 'cmd', cmd: 'show', item: cur.id, sid: sec.dataset.id, pl: cur.pl || '', eid: cur.eid || '' })) { picked = ''; paintPick(); }
    return;
  }
  if (!canCtl() || !cur || !cur.id) return;
  const sec = e.target.closest('.sl');
  if (!sec || window.getSelection().toString()) return;
  picked = picked === sec.dataset.id ? '' : sec.dataset.id;
  paintPick();
}

/* ----- Сведения ----- */

function paintSheet() {
  const me = Store.me;
  $('iWho').textContent = me ? `${me.person.name} · ${me.person.roleName}` + (me.perms && me.perms.control ? ' · может листать' : '') : '—';
  $('iDev').textContent = me ? me.device.name : devName();
  $('iConn').textContent = conn === 'ok' ? (ws && ws.readyState === 1 ? 'на связи с программой' : 'на связи (без живого показа)') : conn === 'net' ? 'нет связи (работаю с песнями на телефоне)'
    : conn === 'auth' ? 'доступ отозван' : conn === 'off' ? 'доступ приостановлен' : conn === 'closed' ? 'доступ выключен в программе' : 'подключаюсь…';
  $('iAddr').textContent = location.host + (location.protocol === 'https:' ? ' (защищённый)' : ' (простой)');
  paintPcs();
  $('iSongs').textContent = me && me.limited ? `${Store.songs.size} · только сетлисты` : String(Store.songs.size);
  $('iAt').textContent = fmt(Store.meta.at);
  for (const id of ['iSync', 'iResync']) $(id).disabled = !!prog || conn !== 'ok';
  const st = $('iStore');
  if (location.protocol !== 'https:') st.textContent = 'Простой адрес: установить приложение и открывать его без сети нельзя. Для этого оператору нужно настроить в программе «Адрес и сертификат».';
  else if (navigator.storage && navigator.storage.persisted) {
    navigator.storage.persisted().then((p) => {
      st.textContent = p ? 'Песни хранятся на телефоне надёжно — браузер не удалит их сам.'
        : 'Браузер может удалить песни, если на телефоне мало места. Надёжнее — установить приложение на экран «Домой».';
    }).catch(() => { st.textContent = ''; });
  }
  $('iVer').textContent = me && me.server ? `multiplayerSHOW ${me.server.ver}` : '';
  paintTheme();
  $('iPenSnd').checked = Pen.sound;
}

/* ----- Фон: Flare (по умолчанию с 01.01.2027 — тема программы, шрифт Manrope), чёрный, серый, белый (сплошной). Старое «Песни на светлом листе» — белый ----- */

const THEMES = { flare: '#141519', dark: '#051822', gray: '#e4e4e9', white: '#ffffff' };
function theme() {
  const t = ls.get('mps.theme', '');
  return THEMES[t] ? t : ls.get('mps.paper', '0') === '1' ? 'white' : 'flare';
}
// Раньше чёрный записывался сам при каждом запуске, даже если его не выбирали, — один раз меняем его на Flare
if (ls.get('mps.themeV', '') !== '2') { if (ls.get('mps.theme', '') === 'dark') ls.set('mps.theme', 'flare'); ls.set('mps.themeV', '2'); }
function setTheme(t) {
  if (!THEMES[t]) t = 'flare';
  ls.set('mps.theme', t);
  document.documentElement.dataset.th = t;
  document.body.classList.toggle('paper', t === 'gray' || t === 'white');
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = THEMES[t];
  paintTheme();
  if (typeof Pen !== 'undefined') Pen.relayout();
}
function paintTheme() {
  const t = theme();
  for (const b of $('iTheme').children) b.setAttribute('aria-pressed', String(b.dataset.th === t));
}

/* ----- Запуск ----- */

async function startLib() {
  show('Lib');
  history.replaceState({}, '');
  fillLibs();
  renderList();
  setTab(libTab);
  Store.onIndex = () => { if ($('q').value.trim()) renderList(); };
  Store.indexAll();
  paintConn();
  wsTry = 0;
  connect();
}

function wire() {
  $('joinGo').onclick = () => doJoin(false);
  $('joinGuest').onclick = () => doJoin(true);
  $('joinName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('joinPw').focus(); });
  $('waitCancel').onclick = async () => { await Store.delMeta('join'); showJoin(); };
  let qT = 0;
  $('q').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { window.scrollTo(0, 0); renderList(); }, 120); });
  $('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  $('libSel').onchange = () => { ls.set('mps.lib', $('libSel').value); window.scrollTo(0, 0); renderList(); };
  $('tabSongs').onclick = () => setTab('songs');
  $('tabSets').onclick = () => setTab('sets');
  $('list').addEventListener('click', (e) => {
    const b = e.target.closest('.item');
    if (!b) return;
    if (follow && b.dataset.id !== live.item) setFollow(false); // открыли своё — значит, листаете сами
    openSong(b.dataset.id, true);
    markLive(follow);
  });
  $('setList').addEventListener('click', (e) => { const b = e.target.closest('.set-row'); if (b) openSetRow(b); });
  $('songBody').addEventListener('click', onSlideTap);
  $('back').onclick = () => { if (history.state && history.state.song) history.back(); else closeSong(); };
  window.addEventListener('popstate', () => { if (screen === 'Song') closeSong(); });
  // Аккорды и тональность: значок тональности в шапке песни
  $('songKey').onclick = () => { paintKeyDlg(); $('keyDlg').showModal(); };
  $('keyX').onclick = () => $('keyDlg').close();
  $('keyDlg').addEventListener('click', (e) => { if (e.target === $('keyDlg')) $('keyDlg').close(); });
  $('kChords').onchange = () => { ls.set('mps.chords', $('kChords').checked ? '1' : '0'); rerender(); paintKeyDlg(); };
  $('kUp').onclick = () => cur && cur.tr && retune(cur.tr.t >= 11 ? -12 + cur.tr.t + 1 : cur.tr.t + 1, cur.tr.capo);
  $('kDown').onclick = () => cur && cur.tr && retune(cur.tr.t <= -11 ? 12 + cur.tr.t - 1 : cur.tr.t - 1, cur.tr.capo);
  $('cUp').onclick = () => cur && cur.tr && retune(cur.tr.t, cur.tr.capo + 1);
  $('cDown').onclick = () => cur && cur.tr && retune(cur.tr.t, cur.tr.capo - 1);
  $('kEdit').onclick = () => { $('keyDlg').close(); openChordsEd(); };
  $('kSong').onclick = () => { $('keyDlg').close(); if (cur) SongEd.open(cur.id); };
  $('addSong').onclick = () => SongEd.open('');
  SongEd.init();
  $('kShare').onclick = () => { $('keyDlg').close(); Sheets.share(cur); };
  $('chX').onclick = () => $('chDlg').close();
  $('chSave').onclick = saveChordsEd;
  $('chFit').onclick = fitChordsEd;
  $('chT1').onclick = () => chTab(1);
  $('chT2').onclick = () => chTab(2);
  $('chClip').onclick = async () => { try { $('chPaste').value = await navigator.clipboard.readText(); } catch { toast('Телефон не дал прочитать буфер — нажмите в поле и выберите «Вставить»'); $('chPaste').focus(); } };
  $('chFile').onclick = () => $('chFileIn').click();
  $('chFileIn').onchange = loadChordsFile;
  $('chClear').onclick = async () => { if (await ask('Убрать все аккорды этой песни? Текст песни останется. Оператор сможет вернуть их кнопкой «Отменить» в программе (Ctrl+Z).', 'Убрать')) { $('chTa').value = ''; saveChordsEd(); } };
  $('chKeys').addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); }); // фокус остаётся в поле — клавиатура не прыгает
  $('chKeys').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) putChord(b.dataset.c); });
  $('kReset').onclick = () => { if (cur) { delete trAll[cur.id]; ls.set('mps.tr', JSON.stringify(trAll)); Store.lsTouch('mps.tr'); rerender(); paintKeyDlg(); } };
  // Вход по паролю: Enter — войти
  $('joinPw').addEventListener('keydown', (e) => { if (e.key === 'Enter') doJoin(false); });
  // Сообщения группе
  $('msgCard').onclick = openMsgs;
  $('iMsgs').onclick = () => { $('sheet').close(); openMsgs(); };
  $('msgX').onclick = () => $('msgDlg').close();
  $('msgDlg').addEventListener('click', (e) => { if (e.target === $('msgDlg')) $('msgDlg').close(); });
  $('msgQuick').replaceChildren(...QUICK.map((t) => { const b = el('button', '', t); b.onclick = () => sendMsg(t); return b; }));
  $('msgGo').onclick = () => sendMsg($('msgText').value);
  $('msgText').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendMsg($('msgText').value); });
  // Метроном
  $('metroBtn').onclick = openMetro;
  $('replyBtn').onclick = openReply;
  $('metroBar').onclick = openMetro;
  $('iMetro').onclick = () => { $('sheet').close(); openMetro(); };
  $('mtX').onclick = () => $('metroDlg').close();
  $('metroDlg').addEventListener('click', (e) => { if (e.target === $('metroDlg')) $('metroDlg').close(); });
  $('mtDown').onclick = () => mtChange((mt ? mt.bpm : mtBpm) - 1, mt ? mt.beats : mtSig);
  $('mtUp').onclick = () => mtChange((mt ? mt.bpm : mtBpm) + 1, mt ? mt.beats : mtSig);
  // Темп числом: ввели и нажали «Готово» (или ушли с поля); пусто или не число — как было
  const bpmIn = () => {
    const v = Math.round(Number($('mtBpm').value));
    if (v > 0 && v !== (mt ? mt.bpm : mtBpm)) mtChange(v, mt ? mt.beats : mtSig);
    else paintMetro();
  };
  $('mtBpm').onchange = bpmIn;
  $('mtBpm').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('mtBpm').blur(); } };
  $('mtBpm').onfocus = () => $('mtBpm').select();
  $('mtBDown').onclick = () => mtChange(mt ? mt.bpm : mtBpm, (mt ? mt.beats : mtSig) - 1);
  $('mtBUp').onclick = () => mtChange(mt ? mt.bpm : mtBpm, (mt ? mt.beats : mtSig) + 1);
  $('mtSound').onchange = () => { ls.set('mps.mtSnd', $('mtSound').checked ? '1' : '0'); if ($('mtSound').checked) audio(); };
  $('mtGo').onclick = () => {
    if (mt) { mtStop(); return; }
    if (mtSound()) audio(); // звук можно включить только по нажатию
    mtStart({ on: true, bpm: mtBpm, beats: mtSig, t0: srvNow() + 150 });
  };
  $('mtGroup').onclick = () => {
    if (mtSound()) audio();
    if (mt && mt.shared) wsSend({ t: 'metro', on: false });
    else wsSend({ t: 'metro', on: true, bpm: mt ? mt.bpm : mtBpm, beats: mt ? mt.beats : mtSig });
  };
  // Свои данные и установка
  $('iExport').onclick = () => exportMine().catch(() => toast('Не получилось сохранить файл'));
  $('iImport').onclick = () => $('iImportFile').click();
  $('iSongOpen').onclick = () => $('iSongFile').click();
  // Ссылка на песню, скопированная в Safari (iPad не открывает ссылки в приложении с экрана «Домой») или из чата
  const lp = $('lpDlg');
  const lpRead = async () => { try { $('lpIn').value = await navigator.clipboard.readText(); return true; } catch { return false; } };
  const lpAdd = async () => { if (await Sheets.pasteLink($('lpIn').value)) { lp.close(); if ($('sheet').open) $('sheet').close(); renderExt(); } };
  $('iLinkPaste').onclick = () => { $('lpIn').value = ''; lp.showModal(); };
  $('lpClip').onclick = async () => {
    if (!(await lpRead())) { toast('Телефон не дал прочитать буфер — нажмите в поле и выберите «Вставить»'); $('lpIn').focus(); return; }
    if (/#mps=/.test($('lpIn').value)) lpAdd();
  };
  $('lpOk').onclick = lpAdd;
  $('lpIn').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); lpAdd(); } };
  lp.addEventListener('click', (e) => { if (e.target === lp) lp.close(); });
  $('linkDlg').addEventListener('click', (e) => { if (e.target === $('linkDlg')) $('linkDlg').close(); });
  $('iSongFile').onchange = () => { const f = $('iSongFile').files[0]; $('iSongFile').value = ''; if (f) { $('sheet').close(); Sheets.openFile(f); } };
  Sheets.wire();
  Scan.wire();
  $('iImportFile').onchange = () => { const f = $('iImportFile').files[0]; $('iImportFile').value = ''; if (f) { $('sheet').close(); importMine(f); } };
  $('iInstall').onclick = doInstall;
  $('welInst').onclick = doInstall;
  $('welGo').onclick = () => $('welDlg').close();
  $('kFsDown').onclick = () => { setFs(fs - 2); $('kFs').textContent = fs; };
  $('kFsUp').onclick = () => { setFs(fs + 2); $('kFs').textContent = fs; };
  $('kCfsDown').onclick = () => setCfs(cfs - 1);
  $('kCfsUp').onclick = () => setCfs(cfs + 1);
  $('fsMinus').onclick = () => { setFs(fs - 2); $('kFs').textContent = fs; };
  $('fsPlus').onclick = () => { setFs(fs + 2); $('kFs').textContent = fs; };
  // Полоса «На экране»: текст — посмотреть, что там; кнопка — следовать / листать самому
  $('liveText').onclick = () => { openView(liveView(), screen === 'Lib'); markLive(true); };
  $('liveMode').onclick = () => setFollow(!follow);
  $('ctlPrev').onclick = () => wsSend({ t: 'cmd', cmd: 'prev' });
  $('ctlNext').onclick = () => wsSend({ t: 'cmd', cmd: 'next' });
  $('ctlClear').onclick = () => wsSend({ t: 'cmd', cmd: 'clear' });
  $('conn').onclick = () => $('menuBtn').click();
  $('menuBtn').onclick = () => { paintSheet(); paintInstall(); paintMine(); $('sheet').showModal(); pcsLoad(false); };
  $('sheetX').onclick = () => $('sheet').close();
  $('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) $('sheet').close(); });
  $('iSync').onclick = () => { $('sheet').close(); runSync(); };
  $('iResync').onclick = async () => { if (await ask('Загрузить все песни заново? Займёт минуту.', 'Загрузить')) { $('sheet').close(); runSync(true); } };
  $('iForget').onclick = async () => {
    if (!(await ask('Отключить этот телефон?\nКлюч доступа и песни будут стёрты с телефона (пометки и заметки останутся). Подключиться снова можно по QR-коду.', 'Отключить'))) return;
    $('sheet').close();
    if (ws) { const s = ws; ws = null; s.close(); }
    clearTimeout(wsT);
    await Store.forget();
    sets = [];
    showJoin();
  };
  $('bannerBtn').onclick = () => { if (conn === 'auth') showJoin(); else if (conn === 'pc') pcOpen(); else if (updated) location.reload(); };
  // Какой компьютер: выбор в «Сведениях», на экране входа и в «Пульте» (op.js → pcOpen)
  $('iPcPick').onclick = () => { $('sheet').close(); pcOpen(); };
  $('joinPc').onclick = () => pcOpen();
  $('iSwap').onclick = () => { $('sheet').close(); Swap.open(); };
  Swap.wire();
  $('pcX').onclick = () => $('pcDlg').close();
  $('pcFind').onclick = () => { pcs = null; pcOpen(); };
  $('pcDlg').addEventListener('click', (e) => { if (e.target === $('pcDlg')) $('pcDlg').close(); });
  pcsLoad(false);
  for (const b of $('iTheme').children) b.onclick = () => setTheme(b.dataset.th);
  $('iPenSnd').onchange = () => { Pen.sound = $('iPenSnd').checked; };
  setTheme(theme());
  Pen.init();
  // Кнопки стилуса и педали: листать — только когда листаете сами (или в пенале)
  Stylus.init({ canScroll: () => (screen === 'Song' && follow && !Pen.isOpen ? 'Сейчас «Следовать» — кнопкой листают в режиме «Листать самому»' : '') });
  $('iStylus').onclick = () => { $('sheet').close(); Stylus.show(); };
  $('ppStylus').onclick = () => { $('penPop').hidden = true; Stylus.show(); };
  Mine.wire(rerender);
  Store.onMy = onMyGot;
  Store.onMyLocal = () => mySyncSoon();
  Pen.onChange = () => { paintBar(); markLive(false); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  window.addEventListener('online', wake);
  setFs(fs);
  setCfs(cfs);
}

function registerSW() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  // Программа обновилась — пришли новые файлы приложения
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) return;
    updated = true;
    if (screen === 'Op') toast('Приложение обновилось — перезапустится, когда выйдете из пульта');
    else if (screen === 'Lib' || screen === 'Song') paintConn(); else location.reload();
  });
}

(async () => {
  wire();
  try {
    await Store.open();
    await Store.load();
    await Mine.init();
    await Sheets.init();
    sets = (await Store.getMeta('sets')) || [];
  } catch (e) {
    showJoin('Браузер не даёт хранить данные (' + (e.message || e) + '). Откройте не в режиме «Инкогнито».');
    return;
  }
  registerSW();
  askLang();
  if (Store.token) startLib();
  else if (Store.songs.size && Store.meta.lib) { startLib(); conn = 'auth'; paintConn(); authLost().catch(() => {}); } // другой компьютер — свой ключ или вход
  else if (await Store.getMeta('join')) showWait();
  else showJoin();
  if (Store.songs.size) Sheets.fromShare();
  Sheets.fromLink();
  renderExt();
})();


/* ----- Ответ оператору (панель «Сцена» в программе, stage.js stReplies) ----- */
const REPLIES = ['Понял', 'Повтор', 'Нужна пауза', 'Медленнее', 'Быстрее', 'Тише в мониторе', 'Громче в мониторе', 'Готовы'];
function openReply() {
  const d = $('replyDlg');
  const send = async (t) => {
    t = String(t || '').trim();
    if (!t) return;
    try {
      await Store.api('/stage/reply', { method: 'POST', body: { t } });
      d.close();
      toast('Отправлено: ' + t);
    } catch (e) { toast((e && e.message) || 'Не отправилось — нет связи с программой'); }
  };
  $('replyGrid').replaceChildren(...REPLIES.map((t) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => send(t); return b; }));
  $('replySend').onclick = () => send($('replyOwn').value);
  $('replyOwn').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); send($('replyOwn').value); } };
  $('replyX').onclick = () => d.close();
  $('replyOwn').value = '';
  d.showModal();
}
