/* ---------- Внешние устройства: Stream Deck (через Bitfocus Companion), пульты, свои программы ----------
   Сервер — ctlsrv.js в главном процессе (пути /ctl/… на порту пульта 8090…), здесь — что делает каждая команда,
   что устройства видят (состояние) и раздел «Настройки → Внешние устройства».
   Команды — те же функции, что щелчок мышью и пульт на планшете (opctl.js: opDo): Ctrl+Z работает, на экране
   оператора видно, что сделало устройство. Состояние (ctlState) считается, только пока подключено хоть одно
   устройство по WebSocket (ctl:want), раз в 250 мс, и уходит, только если поменялось.
   Настройка — settings.ctl = { on, lan, key }; ключ создаётся сам, «Новый ключ» — старый перестаёт работать.
   Модуль для Companion — папка companion/ (её показывает кнопка «Папка модуля», плитка Companion). */

const CTL_CMDS = [
  { a: 'next', d: 'Следующий слайд' },
  { a: 'prev', d: 'Предыдущий слайд' },
  { a: 'item.next', d: 'Следующий пункт плейлиста' },
  { a: 'item.prev', d: 'Предыдущий пункт плейлиста' },
  { a: 'goto', p: 'n=3', d: 'Слайд с этим номером в презентации, которая на экране' },
  { a: 'show', p: 'name=…&slide=1', d: 'Показать презентацию или песню (название или id), слайд с номером' },
  { a: 'clear', p: 'what=all', d: 'Очистить: all — всё, pres — презентации, media — фото и видео, overlay — наложения, lower — плашки' },
  { a: 'freeze', p: 'on=toggle', d: 'Стоп-кадр в зале: 1 — включить, 0 — снять, toggle — переключить' },
  { a: 'hall', p: 'on=toggle', d: 'Вывод «Зал»: 1, 0 или toggle' },
  { a: 'stage', p: 'on=toggle', d: 'Вывод «Сцена»: 1, 0 или toggle' },
  { a: 'macro', p: 'name=…', d: 'Запустить макрос (название или id)' },
  { a: 'timer', p: 'name=…&op=toggle', d: 'Таймер: toggle, start, stop, reset (обнулить), restart (обнулить и пустить)' },
  { a: 'msg', p: 'text=…', d: 'Сообщение на сцену; пустой текст — убрать' },
  { a: 'plate', p: 'name=…', d: 'Показать плашку (название или id); без названия — убрать' },
  { a: 'bible.next', d: 'Следующий стих' },
  { a: 'bible.prev', d: 'Предыдущий стих' },
  { a: 'bible.ref', p: 'text=…', d: 'Показать место Писания' },
  { a: 'music.play', d: 'Музыка: играть / пауза' },
  { a: 'music.stop', d: 'Музыка: стоп' },
  { a: 'music.next', d: 'Музыка: следующая песня' },
  { a: 'music.prev', d: 'Музыка: предыдущая песня' },
  { a: 'music.vol', p: 'd=-10', d: 'Громкость музыки: v=0…100 или d=±шаг' },
  { a: 'music.mute', p: 'on=toggle', d: 'Музыка: без звука — 1, 0 или toggle' },
  { a: 'video.play', d: 'Видео на экране: играть / пауза' },
  { a: 'video.stop', d: 'Видео: стоп и в начало' },
  { a: 'video.vol', p: 'd=10', d: 'Громкость видео: v=0…100 или d=±шаг' },
  { a: 'video.mute', p: 'on=toggle', d: 'Видео: без звука — 1, 0 или toggle' },
  { a: 'event', p: 'name=…&value=', d: 'Сигнал макросам: запускает макросы с триггером «Сигнал с пульта или устройства»' },
  { a: 'macro.stop', d: 'Остановить все макросы' },
  { a: 'undo', d: 'Отменить последнюю правку (Ctrl+Z)' },
  { a: 'state', d: 'Что сейчас на экране, таймеры, макросы, музыка — JSON' },
  { a: 'cat', d: 'Каталог всех функций программы (act.… и key.…) — JSON; каждая работает как команда' },
  { a: 'help', d: 'Список команд — JSON' },
];
const CTL_DEF = { on: false, lan: false, key: '', tp: false };

const ctlT = (s) => (typeof I18n !== 'undefined' && I18n.t ? I18n.t(s) : s);
const ctlErr = (s) => ({ err: ctlT(s) });
const ctlNorm = (s) => String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
// on=1/0/toggle → новое значение (cur — что сейчас)
function ctlOnOf(v, cur) {
  const s = ctlNorm(v);
  if (['1', 'true', 'on', 'yes', 'да'].includes(s)) return true;
  if (['0', 'false', 'off', 'no', 'нет'].includes(s)) return false;
  return !cur;
}
// По id, иначе по названию: точно, потом «начинается с»
function ctlFind(list, x) {
  const raw = x.id != null && x.id !== '' ? x.id : x.name;
  if (raw == null || raw === '') return null;
  const byId = list.find((e) => e && e.id === String(raw));
  if (byId) return byId;
  const n = ctlNorm(raw);
  return list.find((e) => e && ctlNorm(e.name) === n) || list.find((e) => e && ctlNorm(e.name).startsWith(n)) || null;
}
// Пустой параметр — не 0 (иначе music.vol?d=-10 ставил громкость 0: v пустое)
const ctlNum = (v) => { const s = String(v == null ? '' : v).replace(',', '.').trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
function ctlVol(cur, x) {
  const v = ctlNum(x.v);
  const d = ctlNum(x.d);
  if (v != null) return Math.max(0, Math.min(100, v));
  if (d != null) return Math.max(0, Math.min(100, Math.round(cur + d)));
  return null;
}
function ctlLiveEntry() {
  if (!plShown) return null;
  const e = entryByKey(plShown.key, keyView(plShown.view));
  return e ? { e, i: e.item.slides.findIndex((s) => s.id === plShown.sid) } : null;
}
const ctlShort = (t, n) => { const s = String(t || '').replace(/\s*\n\s*/g, ' / ').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/* ----- Состояние для устройств: подписи кнопок Stream Deck, подсветка, своя страница ----- */

function ctlState() {
  const st = { frozen: !!outFrozen, label: liveLabel || '', live: null, bible: '' };
  const L = ctlLiveEntry();
  if (L && L.i >= 0) {
    const sl = L.e.item.slides;
    const cur = sl[L.i];
    const nx = sl[L.i + 1];
    const one = (s) => ({ part: s.k === 'bible' ? s.ref || s.label || '' : s.label || s.name || '', text: ctlShort(opSlideText(s), 140) });
    st.live = { item: L.e.item.name, id: L.e.item.id, kind: L.e.item.kind || '', slide: L.i + 1, count: sl.length, ...one(cur), next: nx ? one(nx) : null };
  }
  if (bShown && bible && bShown.bid === bible.id && bible.books[bShown.bi]) {
    const b = bShown;
    st.bible = `${bible.books[b.bi].name} ${b.ci + 1}:${b.v1}${b.v2 > b.v1 ? '-' + b.v2 : ''}`;
  }
  const grp = (g) => outGroupMembers(g).some((x) => x.on);
  st.hall = grp('hall');
  st.stage = grp('stage');
  st.layers = layerDefs().map((l) => ({ id: l.id, name: layerName(l), kind: l.kind, on: !!layerOn[l.id], label: layerOn[l.id] ? layerOn[l.id].label || '' : '' }));
  st.macros = opMacros().map((m) => { const ic = String((lib.macros.find((y) => y.id === m.id) || {}).icon || ''); return ic && ic.length < 40 ? { ...m, icon: ic } : m; });
  st.timers = (lib.timers || []).map((t) => {
    const ms = stTimerMs(t);
    return { id: t.id, name: t.name || '', mode: t.mode || 'down', run: t.mode === 'to' || !!(stRun[t.id] || {}).run, text: stFmt(ms, t.mode === 'up'), over: t.mode !== 'up' && ms < 0 };
  });
  st.plates = { list: ltList().map((p) => ({ id: p.id, name: p.name || p.title || '' })), live: ltLiveId() };
  st.msg = stMsg.text || '';
  st.running = [...new Set([...mcRuns].map((r) => r.macro.id))]; // идущие макросы — подсветка кнопок
  st.deck = Deck.rev(); // раскладка пульта кнопок поменялась — планшет перечитает (deckapi.js)
  const p = opPlayer();
  if (p) {
    st.music = { name: p.a.name, play: p.a.play, vol: p.a.vol, mute: p.a.mute, t: p.a.t, d: p.a.d };
    st.video = p.v ? { name: p.v.name, play: p.v.play, vol: p.v.vol, mute: p.v.mute, t: p.v.t, d: p.v.d } : null;
  }
  return st;
}

/* ----- Команды ----- */

async function ctlDo(a, x) {
  if (typeof lib === 'undefined' || !lib) return ctlErr('Программа ещё загружается');
  switch (a) {
    case 'help': return { app: 'multiplayerSHOW', commands: CTL_CMDS.map((c) => ({ a: c.a, p: c.p || '', d: ctlT(c.d) })) };
    case 'state': return { state: ctlState() };
    case 'next': case 'prev': return opDo('step', { d: a === 'next' ? 1 : -1 });
    case 'item.next': case 'item.prev': return opDo('item.step', { d: a === 'item.next' ? 1 : -1 });
    case 'goto': {
      const L = ctlLiveEntry();
      if (!L) return ctlErr('Сейчас на экране нет презентации');
      const n = Math.round(ctlNum(x.n != null ? x.n : x.slide) || 0);
      const s = L.e.item.slides[n - 1];
      if (!s) return ctlErr(`В презентации нет слайда ${n}`);
      return opDo('show', { vk: plShown.view, key: plShown.key, sid: s.id });
    }
    case 'show': {
      const item = ctlFind(Object.values(lib.items).filter((it) => it && Array.isArray(it.slides)), x);
      if (!item) return ctlErr('Такой презентации нет');
      const at = rmPlace(item.id);
      if (!at) return ctlErr(`«${item.name}» нет ни в одном списке`);
      const n = Math.max(1, Math.round(ctlNum(x.slide != null ? x.slide : x.n) || 1));
      const s = item.slides[n - 1];
      if (!s) return ctlErr(`В презентации нет слайда ${n}`);
      return opDo('show', { vk: at.vk, key: at.key, sid: s.id });
    }
    case 'clear': {
      const w = ctlNorm(x.what || 'all');
      if (w === 'all') { clearScreen(); return { ok: true }; }
      if (['pres', 'media', 'source', 'overlay', 'lower'].includes(w)) { clearKind(w); return { ok: true }; }
      const l = layerDefs().find((y) => y.id === String(x.what) || ctlNorm(layerName(y)) === w);
      if (l) { clearLayer(l.id); return { ok: true }; }
      return ctlErr('Нечего убирать');
    }
    case 'freeze': await frzSet(ctlOnOf(x.on, !!outFrozen), 'dev'); return { ok: true, on: !!outFrozen };
    case 'hall': case 'stage': {
      const want = ctlOnOf(x.on, outGroupMembers(a).some((m) => m.on));
      const r = await opDo('out', { g: a, on: want });
      return r && r.err ? r : { ok: true, on: want };
    }
    case 'macro': {
      const m = ctlFind((lib.macros || []).filter((y) => y && y.enabled !== false), x);
      if (!m) return ctlErr('Такого макроса нет');
      mcRunManual(m, false);
      return { ok: true };
    }
    case 'timer': {
      const t = ctlFind(lib.timers || [], x);
      if (!t) return ctlErr('Такого таймера нет');
      const op = ctlNorm(x.op || 'toggle');
      if (op === 'reset') stReset(t.id, false);
      else if (op === 'restart') stReset(t.id, true);
      else if (['toggle', 'start', 'stop'].includes(op)) {
        if (t.mode === 'to') return ctlErr('Таймер «до времени» идёт всегда');
        stToggle(t.id, op === 'toggle' ? undefined : op === 'start');
      } else return ctlErr('Неизвестная команда таймера');
      return { ok: true, run: !!(stRun[t.id] || {}).run };
    }
    case 'msg': stSetMsg(String(x.text == null ? '' : x.text).slice(0, 300)); return { ok: true };
    case 'plate': {
      if ((x.id == null || x.id === '') && (x.name == null || x.name === '')) { ltHide(); return { ok: true }; }
      const p = ctlFind(ltList().map((y) => ({ id: y.id, name: y.name || y.title || '', y })), x);
      if (!p) return ctlErr('Такой плашки нет');
      ltShow(p.y);
      return { ok: true };
    }
    case 'bible.next': case 'bible.prev': return opDo('bible.step', { d: a === 'bible.next' ? 1 : -1 });
    case 'bible.ref': return opDo('bible.ref', { text: x.text != null ? x.text : x.ref });
    case 'music.play': return opDo('player.play', {});
    case 'music.stop': return opDo('player.stop', {});
    case 'music.next': case 'music.prev': return opDo('player.step', { d: a === 'music.next' ? 1 : -1 });
    case 'video.play': return opDo('player.play', { which: 'v' });
    case 'video.stop': return opDo('player.stop', { which: 'v' });
    case 'music.vol': case 'video.vol': {
      const vid = a === 'video.vol';
      const v = ctlVol(vid ? videoVol * 100 : (settings.musicVol ?? 1) * 100, x);
      if (v == null) return ctlErr('Укажите громкость: v=0…100 или d=±шаг');
      const r = await opDo('player.vol', { which: vid ? 'v' : '', v });
      return r && r.err ? r : { ok: true, vol: Math.round(v) };
    }
    case 'music.mute': case 'video.mute': {
      const vid = a === 'video.mute';
      const cur = vid ? !!settings.videoMute : !!settings.musicMute;
      const want = ctlOnOf(x.on, cur);
      if (want !== cur) await opDo('player.mute', { which: vid ? 'v' : '' });
      return { ok: true, on: want };
    }
    case 'undo': return opDo('undo', {});
    case 'macro.stop': mcStopAll(); return { ok: true };
    case 'event': return { ok: true, fired: !!mcEmit('device', { name: String(x.name || '').slice(0, 100), value: String(x.value == null ? '' : x.value).slice(0, 2000) }) };
    // Каталог всех функций (cmdcat.js): список, поля команды, поиск презентаций и файлов
    case 'cat': return { groups: CmdCat.list() };
    case 'form': { const f = CmdCat.form(String(x.id || ''), x.x && typeof x.x === 'object' ? x.x : {}); return f ? { form: f } : ctlErr('Неизвестная команда'); }
    case 'find': return ctlFindAny(x);
    case 'png': return ctlPng(x);
    default:
      if (a.startsWith('deck.')) return Deck.cmd(a, x);
      return CmdCat.run(a, x); // act.… и key.…
  }
}

// Поиск для полей «Презентация» и «Файл»: { what: 'item' | 'file', q, song, kinds }
async function ctlFindAny(x) {
  const words = ctlNorm(x.q).split(' ').filter(Boolean);
  const ok = (s) => { const n = ctlNorm(s); return words.every((w) => n.includes(w)); };
  if (x.what === 'file') {
    const kinds = Array.isArray(x.kinds) && x.kinds.length ? x.kinds : null;
    const all = await opPoolIndex();
    return { list: all.filter((f) => (!kinds || kinds.includes(f.type)) && ok(f.name)).slice(0, 80).map((f) => ({ id: f.path, name: f.name, sub: baseName(f.dir) })) };
  }
  return { list: mcItems(x.song ? (it) => !!it.song || it.kind === 'song' : (it) => Array.isArray(it.slides)).filter((it) => ok(it.name)).slice(0, 80).map((it) => ({ id: it.id, name: it.name, sub: ctlT(Slides.PRES_NAMES[it.kind] || 'Презентация') })) };
}
// SVG → PNG: клавиши Stream Dock (Fifine, Mirabox) понимают только растр, а плагин рисует их в SVG
async function ctlPng(x) {
  const svg = String(x.svg || '');
  if (!svg.startsWith('<svg') || svg.length > 200000) return ctlErr('Не картинка SVG');
  const n = Math.max(48, Math.min(288, Number(x.w) || 144));
  const img = new Image();
  img.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
  await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width: n, height: n });
  c.getContext('2d').drawImage(img, 0, 0, n, n);
  return { png: c.toDataURL('image/png') };
}

window.api.onCtlCall(async (c) => {
  if (!c) return;
  let res;
  try { res = await ctlDo(String(c.a || ''), c.x && typeof c.x === 'object' ? c.x : {}); } catch (e) { res = { err: (e && e.message) || ctlT('Ошибка в программе') }; }
  window.api.ctlDone({ rid: c.rid, res: res || { ok: true } }).catch(() => {});
  if (ctlWantOn && !['help', 'state', 'cat', 'form', 'find', 'png', 'deck.get'].includes(c.a)) { ctlTick(); setTimeout(ctlTick, 80); } // кнопка Stream Deck загорается сразу
});

let ctlWantOn = false;
let ctlSent = '';
function ctlTick() {
  if (!ctlWantOn || typeof lib === 'undefined' || !lib) return;
  let s;
  try { s = ctlState(); } catch { return; }
  const j = JSON.stringify(s);
  if (j === ctlSent) return;
  ctlSent = j;
  window.api.ctlState(s).catch(() => {});
}
setInterval(ctlTick, 250);
window.api.onCtlWant((on) => { ctlWantOn = !!on; ctlSent = ''; if (ctlWantOn) ctlTick(); });

/* ----- Раздел «Настройки → Внешние устройства» ----- */

let ctlNet = { on: false, running: false, port: 0, ips: [], clients: 0, seen: null, error: '', mod: '' };
let ctlBlocked = '';
let ctlDevs = {}; // что установлено на этом компьютере: { sd: { app, plugin }, dock, tp, comp } (main.js: ctl:devs)
const ctlNewKey = () => [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
function ctlCfg() {
  if (!settings.ctl || typeof settings.ctl !== 'object') settings.ctl = { ...CTL_DEF };
  if (!settings.ctl.key) { settings.ctl.key = ctlNewKey(); saveSettings(); }
  return settings.ctl;
}
function ctlApply() {
  const c = ctlCfg();
  window.api.ctlConfig({ on: !!c.on, lan: !!c.lan, key: c.key, tp: !!c.tp })
    .then((n) => { ctlBlocked = ''; if (n) ctlNet = n; ctlPaint(); })
    .catch((e) => { ctlBlocked = String((e && e.message) || e || ''); ctlPaint(); }); // при управлении другим компьютером — недоступно
}
const ctlHost = () => (ctlCfg().lan && ctlNet.ips.length ? (ctlNet.ips.includes(rmIp) ? rmIp : ctlNet.ips[0]) : '127.0.0.1');
const ctlBase = () => (ctlNet.running && ctlNet.port ? `http://${ctlHost()}:${ctlNet.port}` : '');
const ctlUrl = (c) => `${ctlBase()}/ctl/${c.a}?key=${encodeURIComponent(ctlCfg().key)}${c.p ? '&' + c.p.split('&').map((kv) => { const i = kv.indexOf('='); return i < 0 ? kv : kv.slice(0, i) + '=' + encodeURIComponent(kv.slice(i + 1).replace('…', '')); }).join('&') : ''}`;
const ctlCopy = (text, done) => navigator.clipboard.writeText(text).then(() => flashStatus(done), () => {});

function ctlPaint() {
  const sec = document.querySelector('.set-sec[data-sec="dev"]');
  if (!sec || sec.hidden) return;
  const c = ctlCfg();
  $('ctlOn').checked = !!c.on;
  $('ctlLan').checked = !!c.lan;
  $('ctlOn').disabled = $('ctlLan').disabled = !!ctlBlocked;
  $('ctlBox').hidden = !c.on || !!ctlBlocked;
  $('ctlErr').textContent = ctlBlocked ? ctlT('Внешние устройства настраиваются на самом компьютере, которым вы управляете.') : '';
  $('ctlAddr').textContent = ctlBase() || '—';
  $('ctlKey').textContent = c.key;
  // Каждая фраза — свой узел: i18n.js переводит их по образцам с {0}
  const seen = ctlNet.seen;
  const parts = !ctlNet.running
    ? [ctlNet.error ? `Сервер не запустился: ${ctlNet.error}` : 'Сервер запускается…']
    : ['Работает.', ctlNet.clients ? `Подключено устройств: ${ctlNet.clients}.` : '',
      seen ? `Последняя команда: ${seen.ip} в ${new Date(seen.at).toLocaleTimeString()}.` : 'Устройства ещё не подключались.'];
  $('ctlStat').hidden = !c.on || !!ctlBlocked;
  $('ctlStat').replaceChildren(...parts.filter(Boolean).flatMap((t, i) => (i ? [' ', Object.assign(document.createElement('span'), { textContent: t })] : [Object.assign(document.createElement('span'), { textContent: t })])));
  $('ctlFw').hidden = !c.lan || rmFw.rule;
  devPaint(c);
  // Touch Portal (tpbridge.js): программа сама подключается к нему как плагин
  $('ctlTp').checked = !!c.tp;
  $('ctlTp').disabled = $('ctlTpInstall').disabled = !!ctlBlocked;
  const tp = (ctlNet.tp && c.tp && ctlNet.tp.status) || 'off';
  $('ctlTpStat').textContent = {
    wait: 'Touch Portal не найден на этом компьютере. Запустите его — программа подключится сама.',
    pairing: 'Подключение к Touch Portal…',
    noplugin: 'Touch Portal не принял подключение: установите плагин кнопкой ниже и разрешите его в Touch Portal.',
    ok: 'Подключено к Touch Portal.',
  }[tp] || '';
  $('ctlTpStat').hidden = tp === 'off';
  // Пульт кнопок: QR с адресом и ключом — только когда включён доступ из сети (иначе планшет не достучится)
  const ready = !!c.on && !!c.lan && !!ctlBase() && !ctlBlocked;
  $('dkOff').hidden = $('dkOn').hidden = ready || !!ctlBlocked;
  $('dkBox').hidden = !ready;
  $('dkHere').disabled = !!ctlBlocked; $('dkCopy').hidden = !ready;
  const url = ready ? dkUrl() : '';
  if (url !== dkQrFor) { dkQrFor = url; $('dkQr').innerHTML = url ? QR.svg(url, 6) : ''; }
  cuPaint();
  // Команды: адрес для Companion «Generic: HTTP Requests», своих кнопок и скриптов
  const box = $('ctlCmds');
  if (!box.childElementCount) {
    for (const cmd of CTL_CMDS) {
      const row = Object.assign(document.createElement('div'), { className: 'ctl-cmd' });
      const code = Object.assign(document.createElement('code'), { textContent: cmd.a + (cmd.p ? '?' + cmd.p : '') });
      code.dataset.noi18n = '';
      const d = Object.assign(document.createElement('span'), { className: 'ctl-d', textContent: cmd.d });
      const cp = Object.assign(document.createElement('button'), { title: 'Копировать адрес команды с ключом' });
      cp.dataset.icon = 'copy';
      cp.setAttribute('aria-label', 'Копировать адрес команды с ключом');
      cp.onclick = () => { if (ctlBase()) ctlCopy(ctlUrl(cmd), 'Адрес команды скопирован'); };
      row.append(code, d, cp);
      box.append(row);
    }
    if (typeof Icons !== 'undefined' && Icons.apply) Icons.apply(box);
  }
}

// Плитки «Что подключить?»: выбранная — её шаги ниже; готовое отмечено галочкой
const DEV_KINDS = ['deck', 'sd', 'dock', 'tp', 'comp', 'http'];
let devCur = '';
try { devCur = localStorage.getItem('cp.devTile') || ''; } catch { /* без памяти */ }
if (!DEV_KINDS.includes(devCur)) devCur = 'deck';
function devPick(k) {
  devCur = k;
  try { localStorage.setItem('cp.devTile', k); } catch { /* без памяти */ }
  $('devTiles').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dev === k)));
  document.querySelectorAll('.dev-pane').forEach((p) => { p.hidden = p.dataset.dev !== k; });
}
$('devTiles').addEventListener('click', (e) => { const b = e.target.closest('button[data-dev]'); if (b) devPick(b.dataset.dev); });
function devPaint(c) {
  const tpOn = !!(c.tp && ctlNet.tp && ctlNet.tp.status === 'ok');
  for (const k of ['sd', 'dock', 'tp', 'comp']) {
    const d = ctlDevs[k] || {};
    $('dvApp-' + k).classList.toggle('ok', !!d.app);
    const get = $('dvApp-' + k).querySelector('button');
    if (get) get.hidden = !!d.app;
    const pl = $('dvPl-' + k);
    if (pl) { pl.classList.toggle('ok', !!d.plugin); const b = pl.querySelector('button'); b.textContent = d.plugin ? 'Переустановить' : 'Установить'; b.classList.toggle('primary', !d.plugin); b.disabled = !!ctlBlocked; }
    $('dvSt-' + k).textContent = k === 'tp' && tpOn ? 'Подключено' : d.plugin ? 'Плагин установлен' : '';
  }
  $('dvSt-deck').textContent = c.on && c.lan && ctlBase() && !ctlBlocked ? 'Включено' : '';
}
// После «Установить» плагин появляется не сразу (подтверждают в чужом окне) — смотрим ещё минуту
let devT = 0;
function devLook(times) {
  clearTimeout(devT);
  if (!window.api.ctlDevs) return;
  window.api.ctlDevs().then((d) => { if (d && !d.err) { ctlDevs = d; ctlPaint(); } }).catch(() => {});
  if (times > 1) devT = setTimeout(() => { if ($('setDialog').open) devLook(times - 1); }, 3000);
}
document.querySelectorAll('#setDialog [data-site]').forEach((b) => b.addEventListener('click', () => { window.api.ctlSite(b.dataset.site).catch(() => {}); }));
$('dvAddr').addEventListener('click', () => $('ctlAddrCopy').click());
$('dvKey').addEventListener('click', () => $('ctlKeyCopy').click());

$('ctlOn').addEventListener('change', (e) => { ctlCfg().on = e.target.checked; saveSettings(); ctlApply(); });
$('ctlLan').addEventListener('change', (e) => {
  ctlCfg().lan = e.target.checked;
  saveSettings();
  ctlApply();
  if (e.target.checked) window.api.remoteFw().then((f) => { if (f) rmFw = f; ctlPaint(); }).catch(() => {});
});
$('ctlAddrCopy').addEventListener('click', () => { if (ctlBase()) ctlCopy(ctlBase(), 'Адрес скопирован'); else flashStatus('Сначала включите «Разрешить управление»', true); });
$('ctlKeyCopy').addEventListener('click', () => ctlCopy(ctlCfg().key, 'Ключ скопирован'));
$('ctlKeyNew').addEventListener('click', async () => {
  if (!(await askYes('Создать новый ключ? Устройства со старым ключом перестанут управлять программой — в Companion нужно будет вставить новый.', 'Новый ключ', true))) return;
  ctlCfg().key = ctlNewKey();
  saveSettings();
  ctlApply();
  flashStatus('Новый ключ — старый больше не работает');
});
$('ctlModDir').addEventListener('click', () => { window.api.ctlModDir().catch(() => {}); });
// Плагин Stream Deck: файл .streamDeckPlugin открывает программа Stream Deck и спрашивает, установить ли.
// Без управления с устройств плагину не к чему подключаться — включаем сразу
$('ctlSdInstall').addEventListener('click', async () => {
  if (ctlBlocked) return;
  if (!ctlCfg().on) { ctlCfg().on = true; saveSettings(); ctlApply(); }
  const r = await window.api.ctlPlugin('sd', true).catch(() => ({ err: 'no' }));
  if (r && r.err) flashStatus(r.err === 'none' ? 'Файл плагина не найден — переустановите программу' : 'Не открылось. Установлена ли программа Stream Deck? Файл плагина — в «Папке плагина»', true);
  else { flashStatus('Подтвердите установку в окне Stream Deck'); devLook(20); }
});
$('ctlTp').addEventListener('change', (e) => { ctlCfg().tp = e.target.checked; saveSettings(); ctlApply(); });
// Плагин Touch Portal: файл .tpp открывает Touch Portal и спрашивает, импортировать ли
$('ctlTpInstall').addEventListener('click', async () => {
  if (ctlBlocked) return;
  if (!ctlCfg().tp) { ctlCfg().tp = true; saveSettings(); ctlApply(); }
  const r = await window.api.ctlPlugin('tp', true).catch(() => ({ err: 'no' }));
  if (r && r.err) flashStatus(r.err === 'none' ? 'Файл плагина не найден — переустановите программу' : 'Не открылось. Установлен ли Touch Portal? Файл плагина — в «Папке плагина»', true);
  else { flashStatus('Подтвердите импорт в окне Touch Portal'); devLook(20); }
});
let dkQrFor = '';
const dkUrl = () => `${ctlBase()}/deck/#k=${encodeURIComponent(ctlCfg().key)}`;
$('dkOn').addEventListener('click', () => {
  Object.assign(ctlCfg(), { on: true, lan: true });
  saveSettings();
  ctlApply();
  window.api.remoteFw().then((f) => { if (f) rmFw = f; ctlPaint(); }).catch(() => {});
});
$('dkCopy').addEventListener('click', () => { if (ctlBase()) ctlCopy(dkUrl(), 'Ссылка скопирована'); });
$('dkHere').addEventListener('click', async () => {
  if (!ctlCfg().on) { ctlCfg().on = true; saveSettings(); }
  let r = null;
  for (let i = 0; i < 12; i++) { // сервер только что включили — ждём порт
    if (!i) { try { const n = await window.api.ctlConfig({ on: true, lan: !!ctlCfg().lan, key: ctlCfg().key, tp: !!ctlCfg().tp }); if (n) ctlNet = n; } catch { break; } }
    r = await window.api.ctlDeckOpen().catch(() => null);
    if (r && r.ok) { ctlPaint(); return; }
    await new Promise((f) => setTimeout(f, 250));
  }
  flashStatus('Пульт не открылся: сервер программы не запустился', true);
});

/* Конструктор адреса: любая функция каталога (cmdcat.js) → готовый адрес для Macro Deck, Deckboard, Companion, скриптов */
let cu = { id: 'next', x: {} };
let cuFilled = false;
function cuUrl() {
  const f = CmdCat.form(cu.id, cu.x);
  const q = (f ? f.params : []).filter((p) => p.v !== '' && p.v != null).map((p) => `${p.id}=${encodeURIComponent(p.t === 'check' ? (p.v ? 1 : 0) : p.v)}`);
  return `${ctlBase() || 'http://127.0.0.1:8090'}/ctl/${cu.id}?${[`key=${encodeURIComponent(ctlCfg().key)}`, ...q].join('&')}`;
}
function cuPaint() {
  if (typeof lib === 'undefined' || !lib) return;
  if (!cuFilled) {
    cuFilled = true;
    $('cuFn').replaceChildren(...CmdCat.list().map((g) => { const o = document.createElement('optgroup'); o.label = g.name; o.append(...g.list.map((c) => new Option(c.name, c.id))); return o; }));
    $('cuFn').value = cu.id;
    cuFields();
  }
  $('cuUrl').textContent = cuUrl();
}
function cuFields() {
  const f = CmdCat.form(cu.id, cu.x);
  $('cuParams').replaceChildren(...(f ? f.params : []).map((p) => {
    const row = Object.assign(document.createElement('label'), { className: 'field' });
    row.append(Object.assign(document.createElement('span'), { textContent: p.name }));
    let i;
    if (p.t === 'select') { i = document.createElement('select'); i.append(...p.opts.map(([v, n]) => new Option(n, v))); i.value = p.v; }
    else if (p.t === 'check') i = Object.assign(document.createElement('input'), { type: 'checkbox', checked: !!p.v });
    else i = Object.assign(document.createElement('input'), { type: p.t === 'num' ? 'number' : 'text', value: p.text || p.v, placeholder: p.t === 'item' ? ctlT('Название презентации') : p.t === 'file' ? ctlT('Имя файла из медиапула') : '' });
    i.addEventListener(p.t === 'select' || p.t === 'check' ? 'change' : 'input', () => { cu.x[p.id] = p.t === 'check' ? i.checked : i.value; if (p.t === 'select' || p.t === 'check') cuFields(); $('cuUrl').textContent = cuUrl(); });
    row.append(i);
    return row;
  }));
  $('cuHelp').textContent = f ? f.help : '';
}
$('cuFn').addEventListener('change', (e) => { cu = { id: e.target.value, x: {} }; cuFields(); $('cuUrl').textContent = cuUrl(); });
$('cuCopy').addEventListener('click', () => ctlCopy(cuUrl(), 'Адрес команды скопирован'));
$('cuTry').addEventListener('click', async () => { const r = await ctlDo(cu.id, { ...cu.x }); if (r && r.err) flashStatus(r.err, true); });
// Stream Dock (Fifine Control Deck, Mirabox): плагин копируется в папку их программы
$('ctlDockInstall').addEventListener('click', async () => {
  if (ctlBlocked) return;
  if (!ctlCfg().on) { ctlCfg().on = true; saveSettings(); ctlApply(); }
  const r = await window.api.ctlPlugin('dock', true).catch(() => ({ err: 'no' }));
  if (r && r.ok) { flashStatus('Плагин установлен — перезапустите программу Control Deck или Stream Dock'); devLook(1); }
  else flashStatus({ none: 'Файл плагина не найден — переустановите программу', noapp: 'Программа Fifine Control Deck или Stream Dock на этом компьютере не найдена', busy: 'Плагин занят: закройте Control Deck или Stream Dock и нажмите ещё раз' }[r && r.err] || 'Плагин не установился', true);
});
$('ctlDockDir').addEventListener('click', () => { window.api.ctlPlugin('dock', false).catch(() => {}); });
$('ctlTpDir').addEventListener('click', () => { window.api.ctlPlugin('tp', false).catch(() => {}); });
$('ctlSdDir').addEventListener('click', () => { window.api.ctlPlugin('sd', false).catch(() => {}); });
$('ctlFwFix').addEventListener('click', async () => {
  $('ctlFwFix').disabled = true;
  try { const f = await window.api.remoteFwFix(); if (f) rmFw = f; } catch { /* отказались в окне Windows */ }
  $('ctlFwFix').disabled = false;
  ctlPaint();
});
window.api.onCtlInfo((n) => { if (n) ctlNet = n; ctlPaint(); });

// Раздел открыли — свежие сведения и брандмауэр
function ctlShow() {
  cuFilled = false;
  devPick(devCur);
  devLook(1);
  window.api.ctlInfo().then((n) => { if (n) ctlNet = n; ctlPaint(); }).catch(() => {});
  if (ctlCfg().lan) window.api.remoteFw().then((f) => { if (f) rmFw = f; ctlPaint(); }).catch(() => {});
  ctlPaint();
}

// Включено с прошлого раза — сервер поднимается сам; выключено — главный процесс тоже должен это знать
setTimeout(ctlApply, 1200);
