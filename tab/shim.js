/* ---------- Планшет: мост окна программы к компьютеру (первый скрипт окна, tabsrv.js: page) ----------
   Окно (index.html или editor.html) живёт в рамке приложения планшета (tab/index.html, tab.js — TabHost). Здесь —
   поддельный модуль «electron» для preload.js программы (/tab/ui/__preload.js): ipcRenderer.invoke/send/on идут
   в TabHost, а он — по WebSocket /wp в ядро удалённого управления компьютера (workplace.js).
   Данные разбираются ЗДЕСЬ, в этом окне (JSON-текст от TabHost): массивы, даты, обещания — «свои» для его скриптов.
   Адреса file:///… в данных компьютера → /wpf/<ключ>/<путь> (файлы с того же компьютера, wpfiles.js), обратно — при
   отправке: библиотека на компьютере остаётся с обычными путями. */
(function () {
  'use strict';
  const H = (() => { try { return window.parent !== window && window.parent.TabHost; } catch { return null; } })();
  if (!H) { location.replace('/tab/'); throw new Error('Окно планшета открыто не из приложения'); }
  const me = document.currentScript;
  const page = (me && me.dataset.page === 'editor.html') ? 'editor' : 'main';

  /* ----- Байты, даты, адреса файлов ----- */
  const b64ToBytes = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  function bytesTo64(u) { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
  const utf8b64url = (s) => bytesTo64(new TextEncoder().encode(s)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64urlUtf8 = (s) => new TextDecoder().decode(b64ToBytes(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)));
  const fileUrlOf = (p) => encodeURI('file:///' + String(p).replace(/\\/g, '/')).replace(/#/g, '%23').replace(/\?/g, '%3F');
  const FILE_RE = /file:\/\/\/[^"'\s\\<>]+/g;
  // Окно другого компьютера в сети открыто через «дверь» (/tab/pc/<id>/tab/ui/…) — его файлы тоже через неё
  const BASE = location.pathname.replace(/\/tab\/ui\/[^/]*$/, '');
  const WPF_RE = /(?:https?:\/\/[^/"'\s\\]+)?(?:\/tab\/pc\/[0-9a-f]{4,32})?\/wpf\/[0-9a-f]{32}\/([A-Za-z0-9_-]+)/g;
  // file:///C:/a%20b.jpg → /wpf/<ключ>/<«C:/a b.jpg» в base64url>; что было — помним (обратно — то же самое)
  function toWpf(u) {
    const k = H.fkey();
    if (!k) return u;
    let p = u.slice(8);
    try { p = decodeURIComponent(p); } catch { /* как есть */ }
    if (/^[A-Za-z]:/.test(p) === false && !p.startsWith('/')) p = '/' + p; // file:///home/… (не Windows)
    const b = utf8b64url(p);
    H.wpfMemo(b, u);
    return BASE + '/wpf/' + k + '/' + b;
  }
  function fromWpf(_all, b) {
    const was = H.wpfMemo(b);
    if (was) return was;
    try { return fileUrlOf(b64urlUtf8(b)); } catch { return _all; }
  }
  const inStr = (s) => (s.indexOf('file:///') >= 0 ? s.replace(FILE_RE, toWpf) : s);
  const outStr = (s) => (s.indexOf('/wpf/') >= 0 ? s.replace(WPF_RE, fromWpf) : s);
  const one = (v, k) => { for (const n in v) if (n !== k) return false; return true; };
  const rev = (_k, v) => {
    if (typeof v === 'string') return inStr(v);
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (typeof v.$b === 'string' && one(v, '$b')) return b64ToBytes(v.$b);
      if (typeof v.$d === 'number' && one(v, '$d')) return new Date(v.$d);
    }
    return v;
  };
  const rep = function (k, v) {
    const x = this[k];
    if (typeof v === 'string') return outStr(v);
    if (x && typeof x === 'object') {
      if (ArrayBuffer.isView(x)) return { $b: bytesTo64(new Uint8Array(x.buffer, x.byteOffset, x.byteLength)) };
      if (x instanceof ArrayBuffer) return { $b: bytesTo64(new Uint8Array(x)) };
      if (x instanceof Date) return { $d: x.getTime() };
    }
    return v;
  };
  const dec = (txt) => (txt == null || txt === '' ? undefined : JSON.parse(txt, rev));
  const enc = (m) => JSON.stringify(m === undefined ? null : m, rep);

  /* ----- Ответы и события ----- */
  const wait = new Map();   // номер вызова → { ok, fail }
  const subs = new Map();   // канал → Set(функций)
  function emit(ch, d) {
    const set = subs.get(ch);
    if (!set) return;
    for (const fn of [...set]) { try { fn({ sender: null }, d); } catch (e) { setTimeout(() => { throw e; }); } }
  }
  // Кадр с компьютера: { t: 'res' | 'ev' | 'dlg', … } — разбираем здесь
  function recv(txt) {
    let m;
    try { m = dec(txt); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'res') {
      const w = wait.get(m.i);
      if (!w) return;
      wait.delete(m.i);
      if (m.err != null) w.fail(new Error(String(m.err))); else w.ok(m.v);
      return;
    }
    if (m.t === 'ev') { emit(String(m.ch), m.d); return; }
    if (m.t === 'dlg') emit('wp:dialog', { id: m.id, kind: String(m.kind || ''), opts: m.opts || {} });
  }
  function fail(i, text) { const w = wait.get(i); if (w) { wait.delete(i); w.fail(new Error(text)); } }

  /* ----- Каналы, которые планшет выполняет сам (на компьютере B их выполняет его собственная программа) ----- */
  let clip = null; // { slides, text } — свой буфер слайдов
  const LOCAL = {
    'app:close-ok': () => true,
    'app:closing': () => true,
    'app:version': () => H.ver(),
    'clip:set': (x) => {
      const t = String((x && x.text) || '').trim() || '[слайды]';
      clip = { slides: x && x.slides, text: t };
      try { if (navigator.clipboard) navigator.clipboard.writeText(t).catch(() => {}); } catch { /* нет доступа */ }
    },
    'clip:get': async () => {
      let text = clip ? clip.text : '';
      try { if (navigator.clipboard && navigator.clipboard.readText) text = await navigator.clipboard.readText(); } catch { /* нет доступа — свой */ }
      if (clip && text === clip.text) return { slides: clip.slides, text };
      return { slides: null, text };
    },
    'output:freezePrev': () => null,
    'editor:open': (payload) => { H.editorOpen(enc(payload)); },
    'editor:save': (msg) => { H.toFrame('main', 'editor:saved', enc(msg)); },
    'editor:themes': (themes) => { H.toFrame('editor', 'editor:themes', enc(themes)); },
    'update:get': () => null,
    'update:check': () => null,
    'update:config': () => null,
    'update:download': () => null,
    'update:install': () => null,
    'update:page': () => null,
  };
  const NOT_HERE = 'На планшете недоступно';
  function local(ch, a) {
    if (Object.prototype.hasOwnProperty.call(LOCAL, ch)) return { v: LOCAL[ch](...a) };
    if (ch.startsWith('update:') || ch.startsWith('perf:')) return { err: NOT_HERE };
    if (ch.startsWith('wp:')) return { v: dec(H.wp(ch, enc(a))) };
    return null;
  }
  let seq = 0;
  const ipcRenderer = {
    invoke(ch, ...a) {
      ch = String(ch);
      let l;
      try { l = local(ch, a); } catch (e) { return Promise.reject(e); }
      if (l) return l.err ? Promise.reject(new Error(l.err)) : Promise.resolve(l.v);
      const i = H.id();
      let txt;
      try { txt = enc({ t: 'call', i, ch, a }); } catch (e) { return Promise.reject(new Error('Не передаётся: ' + e.message)); }
      return new Promise((ok, no) => { wait.set(i, { ok, fail: no }); H.call(i, txt, page); });
    },
    send(ch, ...a) {
      ch = String(ch);
      if (ch === 'wp:showPut') { H.out(enc({ t: 'show', data: a[0] })); return; }
      if (ch === 'wp:muPut') { H.out(enc({ t: 'mu', d: a[0] })); return; }
      if (ch === 'wp:syncPut') { H.out(enc({ t: 'sync', d: a[0] })); return; }
      if (ch === 'ndi:close' || ch === 'ndi:ack') { H.out(enc({ t: 'on', ch, a })); return; }
      // остальное — своё окно у компьютера (копия настроек, язык окон выбора файлов, фокус, перетаскивание) — не нужно
    },
    sendSync(ch, ...a) {
      ch = String(ch);
      if (ch === 'wp:upmap') return a[0];
      return dec(H.sync(ch, enc(a)));
    },
    on(ch, fn) { if (!subs.has(ch)) subs.set(ch, new Set()); subs.get(ch).add(fn); return ipcRenderer; },
    removeListener(ch, fn) { const s = subs.get(ch); if (s) s.delete(fn); return ipcRenderer; },
    removeAllListeners(ch) { subs.delete(ch); return ipcRenderer; },
  };
  const electron = {
    contextBridge: { exposeInMainWorld: (k, v) => { window[k] = v; if (k === 'api') patchApi(v); } },
    ipcRenderer,
    webUtils: { getPathForFile: () => '' },
  };
  // Свои функции окна, не вызовы: адрес файла — с этого же компьютера по сети
  function patchApi(api) {
    api.uiZoomHere = false; // масштаб окна — свой, планшетный (tab.js)
    api.fileUrl = (p) => toWpf(fileUrlOf(p));
    api.tablet = true;
  }

  window.TabShim = {
    page,
    require: (n) => (n === 'electron' ? electron : {}),
    recv, fail, emit: (ch, txt) => emit(ch, dec(txt)),
    // Файл с планшета → на компьютер (папка приёма удалённого управления): путь там
    upload: (file, onp) => H.upload(file, onp),
    _codec: { enc, dec }, // проверки: кадр туда и обратно
    filePathOf: (u) => { const m = /\/wpf\/[0-9a-f]{32}\/([A-Za-z0-9_-]+)/.exec(String(u || '')); if (!m) return ''; try { return b64urlUtf8(m[1]); } catch { return ''; } },
  };
  if (page === 'editor') window.close = () => H.editorClose();
  H.attach(page, window);
  document.documentElement.classList.add('tab-ui', /iP(ad|hone)|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 ? 'tab-ios' : 'tab-other');
  const ready = () => H.ready(page);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(ready, 0)); else setTimeout(ready, 0);

  /* ----- Кнопки громкости планшета — громкость на компьютере (tab.js: volKey), и когда фокус в окне программы ----- */
  document.addEventListener('keydown', (e) => { try { if (H.volKey) H.volKey(e); } catch { /* окно закрывается */ } }, true);
  document.addEventListener('keyup', (e) => { try { if (H.volKeyUp) H.volKeyUp(e); } catch { /* окно закрывается */ } }, true);

  /* ----- Клавиатура не закрывается: пока печатают в поле, касание мимо (кнопка, пустое место) не уводит фокус и выделение.
     Нажатие кнопки срабатывает как обычно; клавиатуру убирают кнопкой «скрыть» самой клавиатуры или касанием другого поля. ----- */
  const TYPING = 'input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=color]):not([type=file]), textarea, [contenteditable="true"], [contenteditable=""]';
  const FOCUSABLE = 'input, textarea, select, [contenteditable="true"], [contenteditable=""], [draggable="true"], .layer';
  document.addEventListener('mousedown', (e) => {
    if (Date.now() - touchAt > 1000) return; // мышь — как на компьютере
    const a = document.activeElement;
    if (!a || !a.matches || !a.matches(TYPING)) return;
    const el = e.target;
    if (!el || !el.closest || el.closest(FOCUSABLE) || a.contains(el)) return;
    e.preventDefault(); // фокус и выделение остаются в поле, click всё равно придёт
  }, true);

  /* ----- Двумя пальцами страница не приближается: только масштаб программы (кнопка «Планшет»). Safari на iPad
     не слушает user-scalable=no и touch-action — держим жесты здесь. Свои жесты программы (pointer-события, напр.
     карта) это не трогает ----- */
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false, capture: true });

  /* ----- Касания: двойное касание — двойной щелчок (если браузер сам его не дал) ----- */
  let touchAt = 0;
  document.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') touchAt = Date.now(); }, true);
  let tap = null;
  let nativeDbl = 0;
  document.addEventListener('dblclick', (e) => { if (e.isTrusted) nativeDbl = Date.now(); }, true);
  document.addEventListener('click', (e) => {
    if (Date.now() - touchAt > 800 || !e.isTrusted) return;
    const now = Date.now();
    if (tap && now - tap.at < 380 && Math.abs(e.clientX - tap.x) < 24 && Math.abs(e.clientY - tap.y) < 24 && tap.el === e.target) {
      tap = null;
      const { clientX, clientY, screenX, screenY, target } = e;
      setTimeout(() => {
        if (Date.now() - nativeDbl < 300) return;
        target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window, detail: 2, clientX, clientY, screenX, screenY }));
      }, 0);
      return;
    }
    tap = { at: now, x: e.clientX, y: e.clientY, el: e.target };
  }, true);

  /* ----- Касания: долгое нажатие — правая кнопка (iPad её не даёт), без всплывающей лупы и меню Safari ----- */
  const IOS = /iP(ad|hone|od)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  if (IOS) {
    let tm = 0;
    let st = null;
    let fired = false;
    const clear = () => { clearTimeout(tm); tm = 0; };
    document.addEventListener('touchstart', (e) => {
      fired = false;
      if (e.touches.length !== 1) { clear(); return; }
      const t = e.touches[0];
      st = { x: t.clientX, y: t.clientY, sx: t.screenX, sy: t.screenY, el: e.target };
      clear();
      const el = e.target;
      if (el && el.closest && el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return;
      tm = setTimeout(() => {
        tm = 0;
        fired = true;
        const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, view: window, clientX: st.x, clientY: st.y, screenX: st.sx, screenY: st.sy, button: 2, buttons: 2 });
        st.el.dispatchEvent(ev);
      }, 520);
    }, { passive: true, capture: true });
    document.addEventListener('touchmove', (e) => {
      if (!tm || !st) return;
      const t = e.touches[0];
      if (Math.abs(t.clientX - st.x) > 9 || Math.abs(t.clientY - st.y) > 9) clear();
    }, { passive: true, capture: true });
    document.addEventListener('touchend', (e) => { clear(); if (fired) { fired = false; e.preventDefault(); } }, { passive: false, capture: true });
    document.addEventListener('touchcancel', clear, { passive: true, capture: true });
  }
})();
