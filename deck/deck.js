/* Пульт кнопок: связь (/ctl/ws), сетка кнопок с обратной связью, правка. Раскладку хранит программа (deckapi.js) */
'use strict';
const $ = (id) => document.getElementById(id);
const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids.filter((k) => k != null && k !== '')); return e; };
const store = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* частный режим */ } } };
const clone = (x) => JSON.parse(JSON.stringify(x));
const SVG = {
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l4.5-1L20 7.5 16.5 4 5 15.5z"/><path d="M14 6.5l3.5 3.5"/></svg>',
  full: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
};

/* ----- Ключ: из адреса (#k=…) или введённый -----
   iPhone и iPad: у значка на «Домой» своя память, поэтому ключ остаётся в адресе, а манифест (он сбросил бы адрес) не подключается */
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
let key = '';
{
  const m = /[#&]k=([^&]+)/.exec(location.hash);
  if (m) { try { key = decodeURIComponent(m[1]); } catch { key = ''; } store.set('mpdeck.key', key); }
  else key = store.get('mpdeck.key');
  if (!IOS) {
    if (m) history.replaceState(null, '', location.pathname);
    document.head.append(el('link', { rel: 'manifest', href: 'manifest.webmanifest' }));
  }
}
dLang = store.get('mpdeck.lang') || (/^ru/i.test(navigator.language) ? 'ru' : /^et/i.test(navigator.language) ? 'et' : 'en');

/* ----- Связь ----- */
let ws = null;
let online = false;
let seq = 0;
let deck = null;
let S = {};
let retry = 0;
const pend = new Map();

function call(a, x, ms = 13000) {
  return new Promise((ok) => {
    if (!ws || ws.readyState !== 1) { ok({ err: t('Нет связи с программой — подключаемся…') }); return; }
    const id = ++seq;
    const tm = setTimeout(() => { pend.delete(id); ok({ err: t('Программа не отвечает. Проверьте, что она запущена и планшет в той же сети Wi-Fi.') }); }, ms);
    pend.set(id, (r) => { clearTimeout(tm); ok(r || {}); });
    ws.send(JSON.stringify({ id, a, x: x || {} }));
  });
}
let conTimer = 0;
function connect() {
  clearTimeout(conTimer);
  if (!key) { showLogin(''); return; }
  if (ws) { ws.onclose = ws.onmessage = ws.onopen = null; ws.close(); }
  const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ctl/ws?key=${encodeURIComponent(key)}`);
  ws = s;
  let opened = false;
  const slow = setTimeout(() => { if (!opened) s.close(); }, 6000);
  s.onopen = async () => { opened = true; clearTimeout(slow); retry = 0; setOnline(true); await loadDeck(); };
  s.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === 'res') { const f = pend.get(m.id); pend.delete(m.id); if (f) f(m.res); return; }
    if (m.t === 'state') { const was = S; S = m.s || {}; if (deck && S.deck && S.deck !== deck.rev && !editing) loadDeck(); paintState(was); }
  };
  s.onclose = async () => {
    clearTimeout(slow);
    for (const f of pend.values()) f({ err: t('Нет связи с программой — подключаемся…') });
    pend.clear();
    setOnline(false);
    if (!opened) {
      // Браузер не говорит, почему отказано, — спрашиваем обычным запросом
      try {
        const r = await fetch('/ctl/help', { headers: { 'X-MP-Key': key }, cache: 'no-store' });
        if (r.status === 401) { const j = await r.json(); key = ''; showLogin(j.message); return; }
        if (!r.ok) { const j = await r.json(); if (!deck) showLogin(j.message); }
      } catch { if (!deck) showLogin(t('Программа не отвечает. Проверьте, что она запущена и планшет в той же сети Wi-Fi.')); }
    }
    if (ws === s) conTimer = setTimeout(connect, Math.min(8000, 500 * 2 ** retry++));
  };
}
function setOnline(v) {
  online = v;
  $('dot').className = v ? 'ok' : 'bad';
  $('dot').title = v ? '' : t('Нет связи с программой — подключаемся…');
  $('dot').setAttribute('aria-label', $('dot').title);
}
// Планшет проснулся — соединение могло умереть молча
document.addEventListener('visibilitychange', () => { if (document.hidden) return; wake(); if (!online) { retry = 0; connect(); } else call('deck.get', {}, 3000).then((r) => { if (r.err) connect(); }); });
window.addEventListener('online', () => { if (!online) connect(); });
let lock = null;
async function wake() { try { if (navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); } catch { lock = null; } }

async function loadDeck() {
  const r = await call('deck.get');
  if (r.err || !r.deck) { toast(r.err); return; }
  deck = r.deck;
  dLang = deck.lang || 'ru';
  store.set('mpdeck.lang', dLang);
  document.documentElement.lang = dLang;
  for (const [k, v] of Object.entries(deck.theme || {})) document.documentElement.style.setProperty(k, v);
  if (deck.theme && deck.theme['--ink']) document.querySelector('meta[name=theme-color]').content = deck.theme['--ink'];
  $('login').hidden = true;
  $('app').hidden = false;
  if (!deck.pages.some((p) => p.id === cur)) cur = deck.pages[0].id;
  texts();
  render();
}
function showLogin(err) {
  if (deck && key) return;
  $('app').hidden = true;
  $('login').hidden = false;
  texts();
  $('lgErr').textContent = err || '';
}
$('login').addEventListener('submit', (e) => { e.preventDefault(); key = $('lgKey').value.trim(); if (!key) return; store.set('mpdeck.key', key); if (IOS) location.hash = 'k=' + encodeURIComponent(key); $('lgErr').textContent = ''; retry = 0; connect(); });
function texts() {
  document.title = t('Пульт кнопок');
  $('lgH').textContent = t('Откройте пульт по QR-коду');
  $('lgP').textContent = t('В программе: Настройки → Внешние устройства → «Пульт кнопок». Или введите ключ оттуда.');
  $('lgL').textContent = t('Ключ');
  $('lgGo').textContent = t('Подключиться');
  for (const [id, s, ic] of [['bEdit', 'Править кнопки', 'edit'], ['bFull', 'Во весь экран', 'full']]) { $(id).innerHTML = SVG[ic]; $(id).title = t(s); $(id).setAttribute('aria-label', t(s)); }
}
let toastT = 0;
function toast(s, ok) {
  if (!s) return;
  const x = $('toast');
  x.textContent = s;
  x.className = ok ? 'ok' : '';
  x.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { x.hidden = true; }, ok ? 1600 : 4000);
}

/* ----- Обратная связь: что кнопка показывает по состоянию программы ----- */
const byId = (l, id) => (l || []).find((x) => x.id === id || x.name === id);
const G = '#3fbf72';
const R = '#e5554a';
function feedback(s) {
  if (!s) return {};
  const x = s.x || {};
  const L = S.live;
  const m = s.a.startsWith('video.') ? S.video : S.music;
  switch (s.a) {
    case 'next': return { sub: L && L.next ? L.next.part || L.next.text : '', badge: L ? `${L.slide}/${L.count}` : '' };
    case 'freeze': return { on: S.frozen, tone: R };
    case 'hall': return { on: S.hall, tone: G };
    case 'stage': return { on: S.stage, tone: G };
    case 'clear': { const ls = S.layers || []; return { on: x.what && x.what !== 'all' && ls.some((l) => l.on && (l.id === x.what || l.kind === x.what)), tone: '#8d99a8' }; }
    case 'goto': return { on: L && L.slide === Number(x.n), tone: G };
    case 'act.showItem': return { on: L && L.id === x.item, tone: G };
    case 'act.openSong': return { on: L && L.id === x.song, tone: G };
    case 'bible.next': case 'bible.prev': return { sub: S.bible };
    case 'music.play': case 'video.play': return { on: m && m.play, tone: G, sub: m ? m.name : '' };
    case 'music.mute': case 'video.mute': return { on: m && m.mute, tone: R };
    case 'music.vol': case 'video.vol': return { badge: m ? `${Math.round(m.vol)}%` : '' };
    case 'macro': return { on: (S.running || []).includes(x.id), tone: '#a07bff' };
    case 'timer': case 'act.timer': { const k = byId(S.timers, x.id || x.timer); return k ? { big: k.text, on: k.run || k.over, tone: k.over ? R : G } : {}; }
    case 'plate': return { on: !!x.id && S.plates && S.plates.live === x.id, tone: G };
    case 'msg': return { on: !!x.text && S.msg === x.text, tone: '#e0a040' };
    default: return {};
  }
}

/* ----- Сетка ----- */
let cur = store.get('mpdeck.page');
let editing = false;
let cells = []; // { el, k, paint }
const page = () => deck.pages.find((p) => p.id === cur) || deck.pages[0];
const iconEl = (k) => (k.icon ? IconLib.el(k.icon) : k.autoIcon ? IconLib.el(k.autoIcon) : k.autoTile ? Icons.el(k.autoTile) : null);

function autoKeys(p) {
  if (p.auto === 'macros') return (S.macros || []).map((m) => ({ kind: 'btn', auto: m.name, autoIcon: m.icon || 'bolt', steps: [{ a: 'macro', x: { id: m.id } }], direct: true }));
  if (p.auto === 'timers') return (S.timers || []).map((m) => ({ kind: 'btn', auto: m.name, steps: [{ a: 'timer', x: { id: m.id, op: 'toggle' } }], hold: [{ a: 'timer', x: { id: m.id, op: 'reset' } }], direct: true }));
  if (p.auto === 'plates') return ((S.plates || {}).list || []).map((m) => ({ kind: 'btn', auto: m.name, autoIcon: 'lowerThird', steps: [{ a: 'plate', x: { id: m.id } }], direct: true, off: { a: 'plate', x: {} } }));
  return [];
}
let autoSig = '';
const sigOf = (p) => (p.auto ? JSON.stringify(autoKeys(p).map((k) => [k.auto, k.autoIcon, k.steps])) : '');

function render() {
  $('tabs').replaceChildren(...deck.pages.map((p) => {
    const b = el('button', { type: 'button' }, p.icon ? IconLib.el(p.icon) : null, el('span', { textContent: p.name }));
    b.setAttribute('aria-current', String(p.id === cur));
    b.onclick = () => go(p.id);
    return b;
  }));
  const act = $('tabs').querySelector('[aria-current="true"]');
  if (act) act.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  document.body.classList.toggle('edit', editing);
  $('bEdit').setAttribute('aria-pressed', String(editing));
  renderEditBar();
  const p = page();
  const box = $('grid');
  box.replaceChildren();
  cells = [];
  autoSig = sigOf(p);
  const tall = innerHeight > innerWidth && p.cols > p.rows; // планшет повернули — столбцы и ряды меняются местами, порядок кнопок тот же
  const cols = tall ? p.rows : p.cols;
  const list = p.auto ? autoKeys(p) : null;
  const rows = list ? Math.max(tall ? p.cols : p.rows, Math.ceil(list.length / cols)) : tall ? p.cols : p.rows;
  box.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  box.classList.toggle('scroll', !!list && rows > (tall ? p.cols : p.rows));
  box.style.gridTemplateRows = box.classList.contains('scroll') ? '' : `repeat(${rows}, minmax(0, 1fr))`;
  if (list && !list.length) { box.append(el('p', { className: 'none', textContent: t('Здесь пока пусто') })); return; }
  if (list) list.forEach((k) => box.append(keyEl(k, '')));
  else for (let i = 0; i < p.cols * p.rows; i++) { const pos = `${Math.floor(i / p.cols)}-${i % p.cols}`; box.append(keyEl(p.keys[pos], pos)); }
  paintState();
}
function go(id) { if (!deck.pages.some((p) => p.id === id)) return; cur = id; store.set('mpdeck.page', id); render(); }

function keyEl(k, pos) {
  const e = el('button', { type: 'button', className: 'key' });
  e.dataset.pos = pos;
  if (!k) { e.classList.add('empty'); if (editing) e.textContent = '＋'; else { e.tabIndex = -1; e.disabled = true; } bindEdit(e, k, pos); return e; }
  if (k.color && IconLib.COLORS[k.color]) { e.classList.add('col'); e.style.setProperty('--a', IconLib.COLORS[k.color][0]); e.style.setProperty('--b', IconLib.COLORS[k.color][1]); }
  if (k.hold && k.hold.length) e.classList.add('hold');
  const lb = el('span', { className: 'lb' });
  const sb = el('span', { className: 'sb' });
  const bd = el('span', { className: 'bd' });
  let paint;
  if (k.kind === 'live') {
    e.classList.add('live');
    const img = el('img', { alt: t('Картинка зала') });
    lb.textContent = k.label || '';
    e.append(img, lb);
    paint = () => { e.classList.toggle('on', !!S.frozen); e.style.setProperty('--tone', R); };
    e._img = img;
  } else if (k.kind === 'slider') {
    e.classList.add('slider');
    const big = el('span', { className: 'big' });
    lb.textContent = k.label || t(k.to === 'video' ? 'Видео' : 'Музыка');
    e.append(el('span', { className: 'fill' }), big, lb);
    paint = () => { const m = S[k.to]; const v = m ? Math.round(m.vol) : 0; if (!e._drag) { e.style.setProperty('--v', v); big.textContent = m ? v : '—'; } e.classList.toggle('mute', !!(m && m.mute)); };
    e._big = big;
  } else if (k.kind === 'now') {
    e.append(sb, lb, bd);
    paint = () => { const L = S.live; lb.textContent = L ? L.item : S.bible || S.label || t('Экран пуст'); sb.textContent = L ? L.part || L.text || '' : k.label || t('Сейчас на экране'); bd.textContent = L ? `${L.slide}/${L.count}` : ''; };
  } else {
    const target = k.kind === 'page' ? deck.pages.find((p) => p.id === k.page) : null;
    const ic = k.kind === 'page' ? (k.icon ? IconLib.el(k.icon) : IconLib.el((target && target.icon) || 'slidesI')) : iconEl(k);
    const big = el('span', { className: 'big' });
    const icb = ic ? el('span', { className: 'ic' }, ic) : null;
    lb.textContent = k.label || (k.kind === 'page' ? (target ? target.name : t('Открыть страницу')) : k.auto || '');
    e.append(...[icb, big, lb, sb, bd].filter(Boolean));
    paint = () => {
      const f = k.kind === 'page' ? {} : feedback((k.steps || [])[0]);
      e.classList.toggle('on', !!f.on);
      e.style.setProperty('--tone', f.tone || G);
      if (k.kind !== 'page' && f.on !== undefined) e.setAttribute('aria-pressed', String(!!f.on));
      big.textContent = f.big || '';
      big.hidden = !f.big;
      if (icb) icb.hidden = !!f.big;
      sb.textContent = f.sub || '';
      sb.hidden = !f.sub;
      bd.textContent = f.badge || '';
    };
  }
  cells.push({ el: e, k, paint });
  if (editing) bindEdit(e, k, pos); else if (k.kind === 'slider') bindSlider(e, k); else bindPress(e, k, pos);
  return e;
}
function paintState() {
  if (!deck) return;
  if (!editing && page().auto && sigOf(page()) !== autoSig) { render(); return; }
  for (const c of cells) c.paint();
}

async function press(e, k, pos, hold) {
  if (navigator.vibrate) navigator.vibrate(hold ? 25 : 10);
  if (k.kind === 'page') { go(k.page); return; }
  const list = (hold ? k.hold : k.steps) || [];
  if (!list.length) return;
  e.classList.add('wait');
  // Кнопки, которые пульт сделал сам, в раскладке не лежат — команда напрямую
  const s = k.off && S.plates && S.plates.live === list[0].x.id ? k.off : list[0];
  const r = k.direct ? await call(s.a, s.x) : await call('deck.press', { page: cur, key: pos, hold: !!hold });
  e.classList.remove('wait');
  if (r.err) { e.classList.add('err'); setTimeout(() => e.classList.remove('err'), 600); toast(r.err); }
}
// Без удержания — срабатывает в момент касания (так быстрее); громкость при удержании повторяется
function bindPress(e, k, pos) {
  const hasHold = !!(k.hold && k.hold.length);
  const s0 = (k.steps || [])[0];
  const rep = !hasHold && s0 && (k.steps || []).length === 1 && /\.vol$/.test(s0.a);
  const scroll = !!page().auto;
  let tm = 0;
  let held = false;
  let at = null;
  const stop = () => { clearTimeout(tm); clearInterval(tm); tm = 0; e.classList.remove('down'); };
  e.addEventListener('pointerdown', (ev) => {
    if (ev.button) return;
    held = false;
    at = { x: ev.clientX, y: ev.clientY };
    e.classList.add('down');
    if (hasHold) tm = setTimeout(() => { held = true; stop(); press(e, k, pos, true); }, 500);
    else if (!scroll) { press(e, k, pos, false); if (rep) tm = setTimeout(() => { tm = setInterval(() => press(e, k, pos, false), 220); }, 450); }
  });
  e.addEventListener('pointerup', () => { const was = at; at = null; stop(); if (was && !held && (hasHold || scroll)) press(e, k, pos, false); });
  e.addEventListener('pointermove', (ev) => { if (scroll && at && Math.hypot(ev.clientX - at.x, ev.clientY - at.y) > 12) { at = null; stop(); } });
  e.addEventListener('pointercancel', () => { at = null; stop(); });
  e.addEventListener('pointerleave', () => { at = null; stop(); });
  e.addEventListener('contextmenu', (ev) => ev.preventDefault());
  e.addEventListener('keydown', (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && !ev.repeat) { ev.preventDefault(); press(e, k, pos, ev.shiftKey && hasHold); } });
}
function bindSlider(e, k) {
  let last = 0;
  let want = null;
  const send = () => { if (want == null) return; const v = want; want = null; last = Date.now(); call(`${k.to}.vol`, { v }).then((r) => { if (r.err) toast(r.err); }); };
  const set = (ev) => {
    const r = e.getBoundingClientRect();
    const v = Math.max(0, Math.min(100, Math.round((1 - (ev.clientY - r.top - r.height * .06) / (r.height * .88)) * 100)));
    e.style.setProperty('--v', v);
    e._big.textContent = v;
    want = v;
    if (Date.now() - last > 90) send();
  };
  e.addEventListener('pointerdown', (ev) => { e.setPointerCapture(ev.pointerId); e._drag = true; set(ev); });
  e.addEventListener('pointermove', (ev) => { if (e._drag) set(ev); });
  const end = () => { if (!e._drag) return; send(); setTimeout(() => { e._drag = false; }, 400); };
  e.addEventListener('pointerup', end);
  e.addEventListener('pointercancel', end);
  e.addEventListener('keydown', (ev) => { const d = ev.key === 'ArrowUp' ? 5 : ev.key === 'ArrowDown' ? -5 : 0; if (d) { ev.preventDefault(); call(`${k.to}.vol`, { d }); } });
}

// Картинка зала — раз в секунду, только пока видна
let liveBusy = false;
setInterval(async () => {
  const list = cells.filter((c) => c.k.kind === 'live');
  if (!list.length || liveBusy || !online || document.hidden) return;
  liveBusy = true;
  try {
    const w = Math.min(640, Math.round(list[0].el.clientWidth * (devicePixelRatio || 1))) || 320;
    const r = await fetch(`/ctl/live.jpg?w=${w}`, { headers: { 'X-MP-Key': key }, cache: 'no-store', signal: AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined });
    if (r.status === 200) { const url = URL.createObjectURL(await r.blob()); for (const c of list) { const old = c.el._img.src; c.el._img.src = url; if (old.startsWith('blob:') && old !== url) setTimeout(() => URL.revokeObjectURL(old), 500); } }
  } catch { /* в следующую секунду */ } finally { liveBusy = false; }
}, 1000);

$('bFull').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); };
if (!document.documentElement.requestFullscreen) $('bFull').hidden = true;
$('bEdit').onclick = () => { editing = !editing; if (editing) render(); else loadDeck(); };
let rz = 0;
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (deck && $('sheet').hidden) render(); }, 120); });

/* ----- Правка ----- */
function renderEditBar() {
  const b = $('editBar');
  b.hidden = !editing;
  if (!editing) return;
  const btn = (s, fn, cls) => el('button', { type: 'button', textContent: t(s), onclick: fn, className: cls || '' });
  b.replaceChildren(el('span', { textContent: t(page().auto ? 'Эти кнопки пульт делает сам — по спискам программы.' : 'Коснитесь кнопки, чтобы настроить. Перетащите — чтобы переставить.') }),
    btn('Страница…', () => pageSheet(page())), btn('＋ Страница', addPage), btn('Готово', () => $('bEdit').click(), 'primary'));
}
async function savePage(p) {
  const r = await call('deck.page', { page: p });
  if (r.err) { toast(r.err); return false; }
  const g = await call('deck.get');
  if (g.deck) deck = g.deck;
  if (r.id) cur = r.id;
  store.set('mpdeck.page', cur);
  render();
  return true;
}
const addPage = () => savePage({ name: t('Новая страница'), cols: 5, rows: 3, keys: {} });

function bindEdit(e, k, pos) {
  if (!editing || !pos) return;
  let st = null;
  e.style.touchAction = 'none';
  const over = (ev) => { const x = document.elementFromPoint(ev.clientX, ev.clientY); const c = x && x.closest('.key'); return c && c.dataset.pos ? c : null; };
  e.addEventListener('pointerdown', (ev) => { if (ev.button) return; st = { x: ev.clientX, y: ev.clientY, g: null, to: null }; e.setPointerCapture(ev.pointerId); });
  e.addEventListener('pointermove', (ev) => {
    if (!st || !k) return;
    if (!st.g) {
      if (Math.hypot(ev.clientX - st.x, ev.clientY - st.y) < 9) return;
      st.g = e.cloneNode(true);
      st.g.classList.add('ghost');
      st.g.style.width = e.offsetWidth + 'px';
      st.g.style.height = e.offsetHeight + 'px';
      document.body.append(st.g);
    }
    st.g.style.left = ev.clientX + 'px';
    st.g.style.top = ev.clientY + 'px';
    const to = over(ev);
    if (st.to && st.to !== to) st.to.classList.remove('drop');
    if (to && to !== e) to.classList.add('drop');
    st.to = to;
  });
  const end = (ok) => {
    const s = st;
    st = null;
    if (!s) return;
    if (s.g) s.g.remove();
    if (s.to) s.to.classList.remove('drop');
    if (!ok) return;
    if (!s.g) { keySheet(pos, k); return; }
    if (!s.to || s.to === e) return;
    const p = clone(page());
    const q = s.to.dataset.pos;
    const other = p.keys[q];
    p.keys[q] = p.keys[pos];
    if (other) p.keys[pos] = other; else delete p.keys[pos];
    savePage(p);
  };
  e.addEventListener('pointerup', () => end(true));
  e.addEventListener('pointercancel', () => end(false));
  e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); keySheet(pos, k); } });
}

const closeSheet = () => { $('sheet').hidden = true; $('sheet').replaceChildren(); };
$('sheet').addEventListener('pointerdown', (e) => { if (e.target === $('sheet')) closeSheet(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('sheet').hidden) closeSheet(); });
function sheet(title, body, foot, back) {
  const x = el('button', { type: 'button', textContent: back ? '‹' : '✕', title: t(back ? 'Назад' : 'Закрыть'), onclick: back || closeSheet });
  x.setAttribute('aria-label', x.title);
  const s = el('div', { className: 'sh' }, el('div', { className: 'sh-h' }, back ? x : null, el('h2', { textContent: title }), back ? null : x), el('div', { className: 'sh-b' }, ...body), foot ? el('div', { className: 'sh-f' }, ...foot) : null);
  s.setAttribute('role', 'dialog');
  s.setAttribute('aria-label', title);
  $('sheet').replaceChildren(s);
  $('sheet').hidden = false;
  return s;
}
const fld = (name, input) => el('label', { className: 'fl' }, el('span', { textContent: name }), input);
function selEl(opts, v, on) {
  const s = el('select', {}, ...opts.map(([a, n]) => el('option', { value: a, textContent: n })));
  s.value = v == null ? '' : v;
  if (s.selectedIndex < 0) s.selectedIndex = 0;
  s.onchange = () => on(s.value);
  return s;
}
const sw = (opts, v, on) => { const b = el('div', { className: 'seg' }); b.append(...opts.map(([id, n]) => { const x = el('button', { type: 'button', textContent: n, onclick: () => on(id) }); x.setAttribute('aria-pressed', String(id === v)); return x; })); return b; };

function pageSheet(p0) {
  const p = clone(p0);
  const name = el('input', { value: p.name, maxLength: 60, oninput: () => { p.name = name.value; } });
  const num = (k, max) => el('input', { type: 'number', min: 1, max, value: p[k], oninput: (e) => { p[k] = Number(e.target.value) || 1; } });
  const icons = el('div', { className: 'ics' });
  const move = async (d) => { const ids = deck.pages.map((x) => x.id); const i = ids.indexOf(p.id); const j = i + d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; const r = await call('deck.order', { ids }); if (r.err) toast(r.err); else await loadDeck(); };
  const del = el('button', { type: 'button', className: 'danger', textContent: t('Удалить страницу') });
  del.onclick = async () => { if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = t('Точно удалить?'); return; } const r = await call('deck.pageDel', { id: p.id }); if (r.err) { toast(r.err); return; } closeSheet(); await loadDeck(); };
  sheet(p.name, [fld(t('Название'), name),
    fld(t('Что на странице'), selEl([['', t('Свои кнопки')], ['macros', t('Все макросы — сами')], ['timers', t('Все таймеры — сами')], ['plates', t('Все плашки — сами')]], p.auto || '', (v) => { p.auto = v; })),
    el('div', { className: 'row' }, fld(t('Столбцов'), num('cols', 12)), fld(t('Рядов'), num('rows', 10))),
    el('div', { className: 'row' }, el('button', { type: 'button', textContent: '‹ ' + t('Левее'), onclick: () => move(-1) }), el('button', { type: 'button', textContent: t('Правее') + ' ›', onclick: () => move(1) })),
    el('h3', { textContent: t('Значок') }), icons], [del, el('span', { className: 'sp' }), el('button', { type: 'button', className: 'primary', textContent: t('Сохранить'), onclick: async () => { if (await savePage(p)) closeSheet(); } })]);
  iconPick(icons, () => p.icon, (v) => { p.icon = v; });
}

const nm = (n) => (deck && deck.names && deck.names[n]) || n; // название значка на языке программы
function iconPick(box, get, set) {
  const q = el('input', { type: 'search', placeholder: t('Найти значок') });
  q.setAttribute('aria-label', t('Найти значок'));
  const list = el('div', { className: 'ics', style: 'margin-top:8px' });
  const paint = () => {
    const s = q.value.trim().toLowerCase();
    const mk = (id, n) => { const b = el('button', { type: 'button', title: nm(n), className: (get() || '') === id ? 'on' : '' }, id ? IconLib.el(id) : t('Сам')); b.setAttribute('aria-label', nm(n)); b.onclick = () => { set(id); paint(); }; return b; };
    list.replaceChildren(...(s ? [] : [mk('', t('Сам'))]), ...IconLib.GROUPS.flatMap(([, , l]) => l.filter(([id, n]) => !s || nm(n).toLowerCase().includes(s) || id.toLowerCase().includes(s)).map(([id, n]) => mk(id, n))));
  };
  q.oninput = paint;
  box.className = '';
  box.replaceChildren(q, list);
  paint();
}

let cat = null; // каталог функций программы — один раз за сеанс правки
let clip = null;
async function keySheet(pos, k0) {
  const k = k0 ? clone(k0) : { kind: 'btn', steps: [] };
  k.steps = k.steps || [];
  k.hold = k.hold || [];
  let part = 'steps';
  const clean = () => { const o = clone(k); delete o.auto; delete o.autoIcon; delete o.autoTile; return o; };
  const save = async () => {
    if (k.kind === 'btn' && !k.steps.length && !k.hold.length) { toast(t('Выберите команду')); return; }
    if (k.kind === 'page' && !k.page) k.page = deck.pages[0].id;
    const p = clone(page());
    p.keys[pos] = clean();
    if (await savePage(p)) closeSheet();
  };
  const draw = (keep) => {
    const top = keep && $('sheet').querySelector('.sh-b') ? $('sheet').querySelector('.sh-b').scrollTop : 0;
    const body = [sw([['btn', t('Кнопка')], ['page', t('Открыть страницу')], ['slider', t('Громкость')], ['live', t('Картинка зала')], ['now', t('Сейчас на экране')]], k.kind, (v) => { k.kind = v; draw(); })];
    if (k.kind === 'page') body.push(fld(t('Какая страница'), selEl(deck.pages.map((p) => [p.id, p.name]), k.page, (v) => { k.page = v; })));
    if (k.kind === 'slider') body.push(fld(t('Чья громкость'), selEl([['music', t('Музыка')], ['video', t('Видео')]], k.to, (v) => { k.to = v; })));
    if (!['page', 'slider'].includes(k.kind)) {
      const box = el('div');
      body.push(sw([['steps', t('Нажатие')], ['hold', t('Удержание') + (k.hold.length ? ' •' : '')]], part, (v) => { part = v; draw(); }), el('p', { className: 'hint', textContent: t('Команды выполняются по очереди. Удержание — другая команда той же кнопки, если держать полсекунды.') }), box);
      stepsUi(box, k[part], () => draw(true), pickCmd);
    }
    const label = el('input', { value: k.label || '', maxLength: 80, placeholder: k.auto || '', oninput: () => { k.label = label.value; } });
    body.push(fld(t('Надпись'), label));
    if (['btn', 'page'].includes(k.kind)) {
      const cols = el('div', { className: 'cols' });
      const paintC = () => cols.replaceChildren(...[['', [null, null, t('Без цвета')]], ...Object.entries(IconLib.COLORS)].map(([id, c]) => { const b = el('button', { type: 'button', title: nm(c[2]), className: (k.color || '') === id ? 'on' : '', onclick: () => { k.color = id; paintC(); } }); b.setAttribute('aria-label', nm(c[2])); if (id) b.style.background = `linear-gradient(${c[0]}, ${c[1]})`; else b.textContent = '–'; return b; }));
      paintC();
      const ics = el('div');
      iconPick(ics, () => k.icon, (v) => { k.icon = v; });
      body.push(el('h3', { textContent: t('Цвет') }), cols, el('h3', { textContent: t('Значок') }), ics);
    }
    const foot = [k0 ? el('button', { type: 'button', className: 'danger', textContent: t('Очистить место'), onclick: async () => { const p = clone(page()); delete p.keys[pos]; if (await savePage(p)) closeSheet(); } }) : null,
      k0 ? el('button', { type: 'button', textContent: t('Копировать'), onclick: () => { clip = clean(); toast(t('Кнопка скопирована'), true); } }) : null,
      clip && !k0 ? el('button', { type: 'button', textContent: t('Вставить'), onclick: async () => { const p = clone(page()); p.keys[pos] = clone(clip); if (await savePage(p)) closeSheet(); } }) : null,
      el('span', { className: 'sp' }),
      k.kind === 'btn' ? el('button', { type: 'button', textContent: t('Попробовать'), onclick: async () => { const r = await call('deck.try', { steps: k[part] }); if (r.err) toast(r.err); } }) : null,
      el('button', { type: 'button', className: 'primary', textContent: t('Сохранить'), onclick: save })].filter(Boolean);
    const s = sheet(t(k.kind === 'btn' ? 'Кнопка' : k.kind === 'page' ? 'Открыть страницу' : k.kind === 'slider' ? 'Громкость' : k.kind === 'live' ? 'Картинка зала' : 'Сейчас на экране'), body, foot);
    s.querySelector('.sh-b').scrollTop = top;
  };
  // Каталог: поиск по всем функциям программы; выбрали — команда добавляется к шагам
  async function pickCmd() {
    if (!cat) { const r = await call('cat'); if (r.err) { toast(r.err); return; } cat = r.groups; }
    const q = el('input', { type: 'search', placeholder: t('Найти функцию') });
    q.setAttribute('aria-label', t('Найти функцию'));
    const list = el('div', { className: 'cat' });
    const paint = () => {
      const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      const out = [];
      for (const g of cat) {
        const hit = g.list.filter((c) => { const s = `${c.name} ${c.help || ''} ${g.name}`.toLowerCase(); return words.every((w) => s.includes(w)); });
        if (!hit.length) continue;
        out.push(el('h3', { textContent: g.name }), ...hit.map((c) => el('button', { type: 'button', onclick: async () => { const f = await call('form', { id: c.id, x: {} }); if (f.err) { toast(f.err); return; } k[part].push({ a: c.id, x: Object.fromEntries(f.form.params.map((p) => [p.id, p.v])) }); if (part === 'steps' && k.steps.length === 1) k.auto = f.form.label; draw(); } }, Icons.el(c.icon || 'slides'), el('span', {}, c.name, c.help ? el('small', { textContent: c.help }) : null))));
      }
      list.replaceChildren(...(out.length ? out : [el('p', { className: 'hint', textContent: t('Ничего не нашлось') })]));
    };
    q.oninput = paint;
    paint();
    sheet(t('Команда'), [q, list], null, () => draw());
  }
  draw();
}

function stepsUi(box, steps, redraw, pick) {
  steps.forEach((s, i) => {
    const title = el('span', { textContent: '…' });
    const params = el('div');
    const ic = el('span');
    const card = el('div', { className: 'step' }, el('div', { className: 'st-h' }, ic, title,
      i ? el('button', { type: 'button', textContent: '↑', title: t('Выше'), ariaLabel: t('Выше'), onclick: () => { steps.splice(i - 1, 0, steps.splice(i, 1)[0]); redraw(); } }) : null,
      el('button', { type: 'button', textContent: '✕', title: t('Убрать'), ariaLabel: t('Убрать'), onclick: () => { steps.splice(i, 1); redraw(); } })), params);
    if (i < steps.length - 1) card.append(fld(t('Подождать перед следующей, с'), el('input', { type: 'number', min: 0, max: 600, step: 0.5, value: s.wait || 0, oninput: (e) => { s.wait = Number(e.target.value) || 0; } })));
    box.append(card);
    s.x = s.x || {};
    const load = async () => {
      const r = await call('form', { id: s.a, x: s.x });
      if (r.err) { title.textContent = r.err; return; }
      title.textContent = r.form.name;
      ic.replaceChildren(Icons.el(r.form.icon || 'slides'));
      params.replaceChildren(...r.form.params.map((p) => paramUi(p, s, load)));
    };
    load();
  });
  if (steps.length < 12) box.append(el('button', { type: 'button', textContent: t('＋ Команда'), onclick: pick, style: 'width:100%;margin-bottom:14px' }));
}
function paramUi(p, s, reload) {
  if (p.t === 'select') return fld(p.name, selEl(p.opts, p.v, (v) => { s.x[p.id] = v; reload(); }));
  if (p.t === 'check') { const c = el('input', { type: 'checkbox', checked: !!p.v, onchange: () => { s.x[p.id] = c.checked; reload(); } }); return el('label', { className: 'fl ck' }, c, el('span', { textContent: p.name })); }
  if (p.t === 'num') return fld(p.name, el('input', { type: 'number', min: p.min ?? '', max: p.max ?? '', step: p.step || 1, value: p.v, oninput: (e) => { if (e.target.value !== '') s.x[p.id] = Number(e.target.value); } }));
  if (p.t === 'item' || p.t === 'file') {
    const b = el('button', { type: 'button', textContent: p.text || t('Выбрать…'), style: 'text-align:left' });
    const box = el('div', { className: 'cat' });
    b.onclick = () => {
      const q = el('input', { type: 'search', placeholder: t('Поиск по названию') });
      const list = el('div', { style: 'max-height:260px;overflow:auto;margin-top:6px' });
      let n = 0;
      const find = async () => {
        const my = ++n;
        const r = await call('find', { what: p.t, q: q.value, song: p.song, kinds: p.kinds });
        if (my !== n) return;
        const l = r.list || [];
        list.replaceChildren(...(l.length ? l.map((f) => el('button', { type: 'button', onclick: () => { s.x[p.id] = f.id; reload(); } }, el('span', {}, f.name, el('small', { textContent: f.sub || '' })))) : [el('p', { className: 'hint', textContent: r.err || t('Ничего не нашлось') })]));
      };
      let tm = 0;
      q.oninput = () => { clearTimeout(tm); tm = setTimeout(find, 180); };
      box.replaceChildren(q, list);
      q.focus();
      find();
    };
    return el('div', { className: 'fl' }, el('span', { textContent: p.name }), b, box);
  }
  const area = p.t === 'area';
  return fld(p.name, el(area ? 'textarea' : 'input', { value: p.v, ...(area ? { rows: 3 } : { type: 'text' }), oninput: (e) => { s.x[p.id] = e.target.value; } }));
}

texts();
wake();
if (key) connect(); else showLogin('');
