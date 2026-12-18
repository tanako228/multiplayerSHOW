/* ---------- Приложение для планшета «MP Планшет»: вход, связь с компьютером, окно программы, масштаб ----------
   Связь — ядро удалённого управления компьютера (workplace.js): WebSocket /wp на тот же адрес, откуда открыто
   приложение, приветствие с fmt:'json' (браузеру нужен JSON, а не v8.serialize). Вход — код из 6 цифр с компьютера
   (Настройки → Удалённое управление), дальше — ключ этого планшета (входит сам). Окно программы — рамка (iframe)
   /tab/ui/index.html; его скрипты говорят с компьютером через TabShim (shim.js) → этот TabHost.
   Обрыв Wi-Fi или сон планшета — переподключение тем же сеансом (компьютер держит его 3 минуты), окно не теряет
   работу. Масштаб окна (крупнее / мельче) — рамка шире или уже экрана и сжата/растянута до него (transform). */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const store = {
    get(k) { try { const v = localStorage.getItem('tab.' + k); return v == null ? null : JSON.parse(v); } catch { return null; } },
    set(k, v) { try { if (v == null) localStorage.removeItem('tab.' + k); else localStorage.setItem('tab.' + k, JSON.stringify(v)); } catch { /* приватный режим */ } },
  };
  const GRACE = 30 * 60000; // столько планшет сам переподключается (компьютер держит сеанс планшета 20 минут — workplace.js:
  // TAB_GRACE_MS; позже вход заново тем же ключом, без кода). Свернули, Wi-Fi пропал — человеку ничего нажимать не надо
  const DESIGN_W = 1100; // ширина окна программы, под которую подгоняется «Авто» (окно на ПК — не уже 1000)

  /* ----- Язык входа: как у программы на этом планшете (cp.settings), иначе — язык планшета ----- */
  const DICT = {
    en: {
      'Подключение к компьютеру': 'Connect to the computer', 'Код с компьютера': 'Code from the computer', 'Имя планшета': 'Tablet name',
      'Подключиться': 'Connect', 'Ввести код': 'Enter code', 'Подключаю…': 'Connecting…', 'Нет связи с компьютером': 'No connection to the computer',
      'Код — 6 цифр': 'The code is 6 digits', 'Связь прервалась — переподключаюсь…': 'Connection lost — reconnecting…', 'Связь восстановлена': 'Connection restored',
      'Компьютер': 'Computer', 'Код виден на компьютере: Настройки → Удалённое управление → «Разрешить управление этим компьютером».': 'The code is shown on the computer: Settings → Remote control → “Allow control of this computer”.',
      'Этот планшет уже знаком компьютеру — код не нужен.': 'The computer already knows this tablet — no code needed.',
      'Установить приложение: Safari → «Поделиться» → «На экран „Домой“»; Chrome → ⋮ → «Установить приложение».': 'Install the app: Safari → Share → “Add to Home Screen”; Chrome → ⋮ → “Install app”.',
      'Отключено': 'Disconnected', 'Связь с компьютером прервалась': 'Connection to the computer was lost', 'Неверный код': 'Wrong code',
      'Громкость на компьютере': 'Volume on the computer', 'Громкость компьютера': 'Computer volume', 'без звука': 'muted', 'Нет связи с компьютером A': 'No connection to computer A',
      'Отказано': 'Refused', 'Картинка': 'Picture', 'Планшет': 'Tablet', 'MP Планшет': 'MP Tablet',
      'Каким компьютером управлять': 'Which computer to control', 'Обновить': 'Refresh', 'этот': 'this one', 'управляют': 'in use',
      'управление выключено': 'control is off', 'нет в сети': 'not on the network', 'Ищу компьютеры…': 'Looking for computers…',
      'Выберите компьютер': 'Choose a computer',
      'На этом компьютере не разрешено управление: Настройки → Удалённое управление → «Разрешить управление этим компьютером».': 'Control is not allowed on this computer: Settings → Remote control → “Allow control of this computer”.',
    },
    et: {
      'Подключение к компьютеру': 'Ühendus arvutiga', 'Код с компьютера': 'Arvuti kood', 'Имя планшета': 'Tahvelarvuti nimi',
      'Подключиться': 'Ühenda', 'Ввести код': 'Sisesta kood', 'Подключаю…': 'Ühendan…', 'Нет связи с компьютером': 'Arvutiga pole ühendust',
      'Код — 6 цифр': 'Kood on 6 numbrit', 'Связь прервалась — переподключаюсь…': 'Ühendus katkes — ühendan uuesti…', 'Связь восстановлена': 'Ühendus taastatud',
      'Компьютер': 'Arvuti', 'Код виден на компьютере: Настройки → Удалённое управление → «Разрешить управление этим компьютером».': 'Kood on arvutis: Seaded → Kaugjuhtimine → „Luba selle arvuti juhtimine“.',
      'Этот планшет уже знаком компьютеру — код не нужен.': 'Arvuti tunneb seda tahvlit — koodi pole vaja.',
      'Установить приложение: Safari → «Поделиться» → «На экран „Домой“»; Chrome → ⋮ → «Установить приложение».': 'Paigalda rakendus: Safari → Jaga → „Lisa avakuvale“; Chrome → ⋮ → „Installi rakendus“.',
      'Отключено': 'Ühendus lõpetatud', 'Связь с компьютером прервалась': 'Ühendus arvutiga katkes', 'Неверный код': 'Vale kood',
      'Громкость на компьютере': 'Helitugevus arvutis', 'Громкость компьютера': 'Arvuti helitugevus', 'без звука': 'helita', 'Нет связи с компьютером A': 'Arvutiga A pole ühendust',
      'Отказано': 'Keeldutud', 'Картинка': 'Pilt', 'Планшет': 'Tahvel', 'MP Планшет': 'MP Tahvel',
      'Каким компьютером управлять': 'Millist arvutit juhtida', 'Обновить': 'Värskenda', 'этот': 'see', 'управляют': 'kasutusel',
      'управление выключено': 'juhtimine väljas', 'нет в сети': 'pole võrgus', 'Ищу компьютеры…': 'Otsin arvuteid…',
      'Выберите компьютер': 'Valige arvuti',
      'На этом компьютере не разрешено управление: Настройки → Удалённое управление → «Разрешить управление этим компьютером».': 'Selle arvuti juhtimine pole lubatud: Seaded → Kaugjuhtimine → „Luba selle arvuti juhtimine“.',
    },
  };
  const lang = (() => {
    try { const l = localStorage.getItem('cp.lang'); if (/^(ru|en|et)$/.test(l || '')) return l; } catch { /* нет */ }
    const n = String(navigator.language || 'ru').slice(0, 2).toLowerCase();
    return n === 'en' || n === 'et' ? n : 'ru';
  })();
  const t = (s) => (DICT[lang] && DICT[lang][s]) || s;
  document.documentElement.lang = lang;
  document.title = t(document.title);
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.textContent.trim());
  for (const el of document.querySelectorAll('[data-tp]')) el.placeholder = t(el.placeholder);

  /* ----- Сеанс ----- */
  const defName = () => (/iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : t('Планшет'));
  const S = {
    ws: null, on: false, name: '', id: '', sid: '', fkey: '', upDir: '', ls: null, show: null, profile: '', fresh: false,
    lost: 0, bye: null, seq: 0, calls: new Map(), q: [], last: 0, retry: 0, ver: '', hostName: '', relogin: false, connecting: false,
  };
  /* Какой компьютер: приложение открыто по адресу одного («дверь»), другие в сети — через него (tabsrv.js: /tab/pc/<id>/…).
     pc — id выбранного другого компьютера ('' — сама дверь). Ключ и сеанс у каждого компьютера свои */
  const PC_KEY = 'pc:' + location.host;
  const pcSel = () => { const v = store.get(PC_KEY); return v && typeof v.id === 'string' && /^[0-9a-f]{4,32}$/.test(v.id) ? v : null; };
  const base = () => { const p = pcSel(); return p ? '/tab/pc/' + p.id : ''; };
  const ak = () => location.host + (pcSel() ? '|' + pcSel().id : ''); // auth:, sess: — у каждого компьютера свои
  const auth = () => store.get('auth:' + ak()) || null; // { key, id, name } — ключ этого планшета на компьютере
  const memo = new Map(); // /wpf/ base64 → исходный file:///… (обратно — то же самое)

  const frames = { main: null, editor: null }; // { win, ready, q: [] }

  /* ----- Окно программы ----- */
  const frameEl = $('ui');
  const edWrap = $('edWrap');
  let edEl = null;
  let fitKey = '', fitRaf = 0; // fit(): прошлый размер рамки и отложенный пересчёт
  function openUi() {
    $('login').hidden = true;
    document.body.classList.add('live');
    frames.main = null;
    S.early = [];
    frameEl.src = base() + '/tab/ui/index.html?v=' + encodeURIComponent(S.ver || '');
    frameEl.hidden = false;
    fit();
  }
  function closeUi() {
    editorClose();
    frames.main = null;
    frameEl.src = 'about:blank';
    frameEl.hidden = true;
    document.body.classList.remove('live');
    $('login').hidden = false;
    holdStop();
  }
  const toMain = (txt) => {
    const f = frames.main;
    if (f && f.ready) { try { f.win.TabShim.recv(txt); } catch { /* окно перезагружается */ } return; }
    S.early = S.early || [];
    S.early.push(txt);
    if (S.early.length > 400) S.early.shift();
  };

  /* ----- Связь ----- */
  const wsUrl = () => (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + base() + '/wp';
  function sendRaw(txt) { try { if (S.ws && S.ws.readyState === 1) { S.ws.send(txt); return true; } } catch { /* закрылось */ } return false; }
  function hello(extra) { return JSON.stringify({ t: 'hello', v: 1, fmt: 'json', name: store.get('name') || defName(), ...extra }); }
  function stateNotify() {
    const f = frames.main;
    if (f && f.ready) try { f.win.TabShim.emit('wp:state', JSON.stringify(wpState())); } catch { /* перезагружается */ }
    $('lostBar').hidden = !S.lost;
  }
  function notice(text, ok, kind) {
    const f = frames.main;
    if (f && f.ready) try { f.win.TabShim.emit('wp:notice', JSON.stringify({ text, ok: !!ok, kind })); } catch { /* перезагружается */ }
  }

  function open(hi, h) {
    let ws;
    try { ws = new WebSocket(wsUrl()); } catch (e) { h.fail(String(e.message || e)); return null; }
    ws.onopen = () => { try { ws.send(hi); } catch { /* закрылось */ } };
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') return;
      S.last = Date.now();
      h.msg(ws, e.data);
    };
    ws.onclose = () => h.close(ws);
    ws.onerror = () => { /* close придёт */ };
    return ws;
  }
  // Кадр рабочего соединения: ответы — окну, которое спрашивало; события и выбор файлов — окну программы
  function work(txt) {
    const m0 = /^\{"t":"(\w+)"/.exec(txt);
    const tt = m0 ? m0[1] : '';
    if (tt === 'res') {
      const mi = /^\{"t":"res","i":(\d+)/.exec(txt);
      const i = mi ? Number(mi[1]) : 0;
      const pg = S.calls.get(i);
      S.calls.delete(i);
      const f = frames[pg];
      if (f) try { f.win.TabShim.recv(txt); } catch { /* окно закрыто */ }
      return;
    }
    if (tt === 'ev' || tt === 'dlg') { toMain(txt); return; }
    if (tt === 'pong') return;
    if (tt === 'bye') { let m = {}; try { m = JSON.parse(txt); } catch { /* мусор */ } S.bye = { code: String(m.code || ''), text: String(m.text || '') || t('Отключено'), at: Date.now() }; }
  }

  // Вход: кодом или ключом. done(ok, ошибка, нужен ли код)
  function login(code, done) {
    if (S.connecting) return;
    const a = auth();
    if (!code && !(a && a.key)) { done(false, t('Код — 6 цифр'), true); return; }
    S.connecting = true;
    let over = false;
    const finish = (ok, err, need) => { if (over) return; over = true; S.connecting = false; clearTimeout(tm); done(ok, err, need); };
    const ws = open(hello(code ? { code } : { key: a.key }), {
      msg(w, txt) {
        if (S.on && S.ws === w) { work(txt); return; }
        let m = null;
        try { m = JSON.parse(txt); } catch { return; }
        if (m.t === 'bye') {
          if (m.code === 'key') store.set('auth:' + ak(), null);
          finish(false, t(String(m.text || m.code || 'Отказано')), m.code === 'key' || m.code === 'code');
          try { w.close(); } catch { /* уже */ }
          return;
        }
        if (m.t === 'welcome' && !m.resume && !m.watch) { welcome(w, m); finish(true); }
      },
      close(w) { if (S.on && S.ws === w) closed(w); else finish(false, t('Нет связи с компьютером')); },
      fail(err) { finish(false, err); },
    });
    const tm = setTimeout(() => { try { ws && ws.close(); } catch { /* уже */ } finish(false, t('Нет связи с компьютером')); }, 45000);
  }
  function welcome(ws, m) {
    for (const [i, pg] of S.calls) { const f = frames[pg]; if (f) try { f.win.TabShim.fail(i, 'Связь с компьютером A прервалась'); } catch { /* закрыто */ } }
    S.calls.clear();
    S.q = [];
    S.ws = ws; S.on = true; S.lost = 0; S.bye = null; S.relogin = false;
    S.hostName = String(m.name || (pcSel() || {}).name || location.hostname); S.id = String(m.id || ''); S.sid = String(m.sid || '');
    S.fkey = /^[0-9a-f]{32}$/.test(m.fkey) ? m.fkey : ''; S.upDir = String(m.upDir || ''); S.profile = String(m.profile || '');
    S.ls = m.ls && typeof m.ls === 'object' ? m.ls : null; S.show = m.show && typeof m.show === 'object' ? m.show : null; S.fresh = true;
    memo.clear();
    const a = auth() || {};
    if (typeof m.key === 'string' && /^[0-9a-f]{64}$/.test(m.key)) a.key = m.key;
    if (a.key) store.set('auth:' + ak(), { ...a, id: S.id, name: S.hostName });
    sessSave();
    openUi();
  }
  // Рабочее соединение закрылось: компьютер попрощался — конец; оборвалось — тем же сеансом обратно
  function closed(ws) {
    if (!S.on || S.ws !== ws) return;
    const a = auth();
    if (S.bye || !a || !a.key || !S.sid) { end(S.bye || { text: t('Связь с компьютером прервалась') }); return; }
    S.ws = null;
    S.lost = Date.now();
    for (const [i, pg] of S.calls) { const f = frames[pg]; if (f) try { f.win.TabShim.fail(i, 'Связь с компьютером A прервалась'); } catch { /* закрыто */ } }
    S.calls.clear();
    notice(t('Связь прервалась — переподключаюсь…'), true);
    stateNotify();
    retry(300);
  }
  function retry(ms) { clearTimeout(S.retry); S.retry = setTimeout(resume, ms); }
  function resume() {
    if (!S.on || !S.lost) return;
    if (Date.now() - S.lost > GRACE) { end({ text: t('Связь с компьютером прервалась') }); return; }
    const a = auth();
    if (!a || !a.key) { end({ text: t('Связь с компьютером прервалась') }); return; }
    let over = false;
    const again = () => { if (over) return; over = true; retry(2000); };
    const ws = open(hello(S.relogin ? { key: a.key } : { key: a.key, resume: S.sid }), {
      msg(w, txt) {
        if (S.ws === w) { work(txt); return; }
        let m = null;
        try { m = JSON.parse(txt); } catch { return; }
        if (m.t === 'welcome' && m.resume) { over = true; resumed(w); return; }
        if (m.t === 'welcome' && S.relogin) { over = true; welcome(w, m); return; }
        if (m.t === 'bye') {
          over = true;
          try { w.close(); } catch { /* уже */ }
          if (m.code === 'gone' && !S.relogin) { S.relogin = true; retry(100); return; } // компьютер перезапускали — войти ключом заново
          if (m.code === 'busy' || m.code === 'wait') { retry(2000); return; } // компьютер ещё сохраняет прошлое подключение — подождать
          if (m.code === 'key') store.set('auth:' + ak(), null);
          end({ code: String(m.code || ''), text: String(m.text || t('Отключено')) });
        }
      },
      close(w) { if (S.ws === w) closed(w); else again(); },
      fail: again,
    });
    // Новый вход (relogin) ждёт, пока окно компьютера сохранит несохранённое (до 20 с), — как обычный вход
    setTimeout(() => { if (!over && S.ws !== ws) { try { ws && ws.close(); } catch { /* уже */ } } }, S.relogin ? 45000 : 10000);
  }
  // Сеанс в памяти браузера: страницу выгрузили в фоне (Android, iPad) — после запуска тем же сеансом, без входа.
  // at — когда связь точно была: обновляется, пока на связи, и при сворачивании
  function sessSave() { if (S.on && S.sid) store.set('sess:' + ak(), { sid: S.sid, fkey: S.fkey, upDir: S.upDir, name: S.hostName, id: S.id, profile: S.profile, at: Date.now() }); }
  function resumed(ws) {
    S.ws = ws;
    S.lost = 0;
    S.last = Date.now();
    for (const txt of S.q.splice(0)) sendRaw(txt);
    sessSave();
    notice(t('Связь восстановлена'), true, 'ok');
    stateNotify();
  }
  function end(bye) {
    clearTimeout(S.retry);
    const ws = S.ws;
    S.on = false; S.ws = null; S.lost = 0; S.fkey = ''; S.sid = '';
    for (const [i, pg] of S.calls) { const f = frames[pg]; if (f) try { f.win.TabShim.fail(i, 'Связь с компьютером A прервалась'); } catch { /* закрыто */ } }
    S.calls.clear();
    S.q = [];
    store.set('sess:' + ak(), null);
    try { if (ws && ws.readyState <= 1) ws.close(1000, 'bye'); } catch { /* уже */ }
    closeUi();
    stateNotify();
    showErr(bye && bye.text ? bye.text : '');
    setLogin();
    pcLoad(true); // свежий список: «управляют» у только что отпущенного компьютера уже неправда
  }
  function disconnect() {
    if (!S.on) return;
    S.bye = { code: 'bye', text: '', at: Date.now() };
    sendRaw(JSON.stringify({ t: 'bye' }));
    end(null);
  }

  // Браузер не видит ping WebSocket: свой раз в 5 с; 15 с тишины — соединение мёртвое (Wi-Fi пропал, планшет спал)
  let sessAt = 0;
  setInterval(() => {
    if (!S.on || S.lost || !S.ws) return;
    if (Date.now() - S.last > 15000) { try { S.ws.close(); } catch { /* уже */ } closed(S.ws); return; }
    sendRaw('{"t":"ping"}');
    if (Date.now() - sessAt > 30000) { sessAt = Date.now(); sessSave(); }
  }, 5000);
  // Вернулись в приложение (развернули, разблокировали, Wi-Fi снова есть): соединение могло умереть, пока спали.
  // Закрыто — сразу переподключиться тем же сеансом; открыто — проверить пингом (4 с тишины — переподключиться)
  function wake() {
    if (document.hidden || !S.on) return;
    if (S.lost) { retry(50); return; }
    if (!S.ws || S.ws.readyState !== 1) { const w = S.ws; try { w && w.close(); } catch { /* уже */ } closed(w); return; }
    S.last = Math.min(S.last, Date.now() - 11000);
    sendRaw('{"t":"ping"}');
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) sessSave(); else wake(); });
  for (const ev of ['pageshow', 'focus', 'online']) window.addEventListener(ev, wake);
  document.addEventListener('resume', wake); // Chrome: страница была заморожена
  window.addEventListener('pagehide', sessSave);
  document.addEventListener('freeze', sessSave);

  /* ----- Что видит окно программы (Настройки → Удалённое управление, плашка вверху) ----- */
  function wpState() {
    const nm = store.get('name') || defName();
    return {
      host: { on: false, code: '', port: 0, ips: [], taking: false, peer: null, trusted: [], watchers: [] },
      client: { on: S.on, connecting: false, addr: location.host, name: S.hostName, bye: null, lostUntil: S.lost ? S.lost + GRACE : 0, watching: null, known: [], tablet: true },
      me: nm, meOwn: true, sysName: nm,
    };
  }
  const WP = {
    'wp:state': () => wpState(),
    'wp:host': () => wpState(),
    'wp:setName': (n) => { const v = String(n || '').trim().slice(0, 40); store.set('name', v || null); return wpState(); },
    'wp:connect': () => ({ ok: false, error: 'Планшет уже подключён к компьютеру' }),
    'wp:disconnect': () => { setTimeout(disconnect, 0); return wpState(); },
    'wp:take': () => wpState(),
    'wp:find': () => [],
    'wp:show': () => { const s = S.show; S.show = null; return s; },
    'wp:watchStop': () => wpState(),
    'wp:forget': () => wpState(),
    'wp:flushed': () => true,
    'wp:bye': () => null,
    'wp:dialogDone': (x) => { if (x && x.id) sendRaw(JSON.stringify({ t: 'dlgres', id: x.id, res: x.res || {} })); return true; },
  };

  /* ----- TabHost: то, чем пользуется shim.js в окне ----- */
  window.TabHost = {
    fkey: () => S.fkey,
    ver: () => S.ver,
    wpfMemo: (b, u) => { if (u === undefined) return memo.get(b) || ''; if (memo.size > 20000) memo.clear(); memo.set(b, u); return u; },
    id: () => ++S.seq,
    attach(page, win) { frames[page] = { win, ready: false }; if (page === 'editor') fit(); },
    ready(page) {
      const f = frames[page];
      if (!f) return;
      f.ready = true;
      if (page === 'main') {
        for (const txt of (S.early || []).splice(0)) try { f.win.TabShim.recv(txt); } catch { /* перезагружается */ }
        addControls(f.win);
      }
      if (page === 'editor' && edPayload != null) { try { f.win.TabShim.emit('editor:load', edPayload); } catch { /* закрыто */ } }
    },
    call(i, txt, page) {
      S.calls.set(i, page);
      if (S.lost) { S.q.push(txt); return; }
      if (!sendRaw(txt)) { S.calls.delete(i); const f = frames[page]; if (f) f.win.TabShim.fail(i, 'Нет связи с компьютером A'); }
    },
    out(txt) { if (S.lost) { S.q.push(txt); return; } sendRaw(txt); },
    wp(ch, argsTxt) {
      let a = [];
      try { a = JSON.parse(argsTxt) || []; } catch { a = []; }
      const fn = WP[ch];
      return JSON.stringify(fn ? fn(...a) : null);
    },
    sync(ch, argsTxt) {
      if (ch === 'profile:boot') { const r = { id: 'wp:' + S.hostName, remote: S.hostName, fresh: S.fresh }; return JSON.stringify(r); }
      if (ch === 'ls:restore') { S.fresh = false; return JSON.stringify(S.ls); }
      return 'true';
    },
    toFrame(page, ch, txt) { const f = frames[page]; if (f && f.ready) try { f.win.TabShim.emit(ch, txt); } catch { /* закрыто */ } },
    editorOpen, editorClose,
    upload,
    setScale, previewScale, getScale: () => scale(), autoScale: (anim) => setScale(null, anim), disconnect,
    reload,
    volKey, volKeyUp,
    // Регулятор громкости компьютера (ui-tab.js)
    sysVol, sysStep: (d) => sysStep(d), sysSet: (v) => sysSet(v), sysLast: () => sv.last, sysErr: () => sv.err,
    volHold: (d) => holdPress(d, true), volRelease: () => holdStop(), volPanel: (on) => { sv.panel = !!on; },
    onSysVol: (f) => { sv.subs.add(f); return () => sv.subs.delete(f); },
  };

  /* ----- Окно «Картинка» (editor.html) — поверх окна программы ----- */
  let edPayload = null;
  function editorOpen(txt) {
    edPayload = txt;
    if (edEl && frames.editor && frames.editor.ready) { frames.editor.win.TabShim.emit('editor:load', txt); return; }
    if (!edEl) {
      edEl = document.createElement('iframe');
      edEl.className = 'ui-frame';
      edEl.setAttribute('scrolling', 'no'); // iPad: рамка не растягивается под содержимое
      edEl.title = t('Картинка');
      edEl.src = base() + '/tab/ui/editor.html?v=' + encodeURIComponent(S.ver || '');
      edWrap.appendChild(edEl);
      fitKey = ''; // новая рамка — размер ей задать заново
    }
    edWrap.hidden = false;
    fit();
  }
  function editorClose() {
    if (edEl) edEl.remove();
    edEl = null;
    frames.editor = null;
    edPayload = null;
    edWrap.hidden = true;
  }

  /* ----- Файл с планшета → в папку приёма на компьютере (PUT /wpu/…, wpfiles.js); ответ — путь там ----- */
  function upload(file, onp) {
    return new Promise((ok, no) => {
      if (!S.on || !S.fkey) { no(new Error('Нет связи с компьютером A')); return; }
      const tag = Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, '0')).join('');
      const name = String(file.name || 'file');
      const b = btoa(String.fromCharCode(...new TextEncoder().encode(name))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const x = new XMLHttpRequest();
      x.open('PUT', base() + '/wpu/' + S.fkey + '/' + tag + '/' + b);
      x.upload.onprogress = (e) => { if (onp && e.lengthComputable) onp(e.loaded / e.total); };
      x.onload = () => {
        if (x.status !== 200) { no(new Error('Компьютер не принял файл (' + x.status + ')')); return; }
        let p = '';
        try { p = decodeURIComponent(x.getResponseHeader('X-Path') || ''); } catch { p = ''; }
        if (p) ok(p); else no(new Error('Компьютер не сказал, куда положил файл'));
      };
      x.onerror = () => no(new Error('Файл не передался'));
      x.send(file);
    });
  }

  /* ----- Масштаб: окно программы крупнее или мельче (рамка шире экрана и сжата до него) ----- */
  const clampS = (v) => Math.min(1.6, Math.max(0.4, v));
  function autoS() { const w = viewW() || DESIGN_W; return clampS(Math.round(Math.min(1.25, w / DESIGN_W) * 20) / 20); }
  function scale() { const v = Number(store.get('scale')); return v > 0 ? clampS(v) : autoS(); }
  /* Плавно: пока тянут ползунок — окно только увеличивается/уменьшается картинкой (transform, без перестройки);
     при отпускании или кнопкой ± — короткая анимация к новому масштабу, и уже потом окно перестраивается под него */
  let animTm = 0;
  function previewScale(v) {
    const s = clampS(Number(v));
    clearTimeout(animTm);
    for (const el of [frameEl, edEl]) if (el) { el.style.transition = 'none'; el.style.transform = 'scale(' + s + ')'; }
  }
  function setScale(v, anim) {
    store.set('scale', v == null ? null : Math.round(clampS(Number(v)) * 100) / 100);
    const s = scale();
    clearTimeout(animTm);
    if (!anim) { fitKey = ''; fit(); return s; }
    for (const el of [frameEl, edEl]) if (el) { el.style.transition = 'transform .22s cubic-bezier(.2, .8, .3, 1)'; el.style.transform = 'scale(' + s + ')'; }
    animTm = setTimeout(() => {
      for (const el of [frameEl, edEl]) if (el) el.style.transition = '';
      fitKey = '';
      fit();
    }, 240);
    return s;
  }
  // Размер экрана — по макету страницы (clientWidth), а не innerWidth: на Android Chrome innerWidth меняется, когда
  // браузер чуть отдаляет страницу (рамка вылезла на долю пикселя). Тогда fit → новая ширина → снова fit — окно
  // программы прыгало между двумя размерами несколько раз в секунду (видео владельца 29.11)
  const viewW = () => document.documentElement.clientWidth || window.innerWidth;
  const viewH = () => document.documentElement.clientHeight || window.innerHeight;
  function fitSoon() { if (!fitRaf) fitRaf = requestAnimationFrame(() => { fitRaf = 0; fit(false); }); }
  const fitHist = [];
  // force — подгонка не от события resize (вход, масштаб, поворот, окно «Картинка»): её страховка от качелей не держит
  function fit(force = true) {
    const s = scale();
    const vw = viewW();
    const vh = viewH();
    // По экрану до сотых, но ВНИЗ: с Math.round 1280 / 1,1 = 1163,64 → ×1,1 = 1280,004 — рамка вылезала на долю
    // пикселя, Chrome отдалял страницу, ширина менялась, fit снова — окно прыгало на 110% (видео владельца 04.12).
    // Полоска от округления вниз — меньше 0,02 px, её не видно; рамка ещё и в обёртке с overflow: hidden (tab.css)
    const w = Math.floor(vw / s * 100) / 100, h = Math.floor(vh / s * 100) / 100;
    const key = w + 'x' + h + '@' + s + (edEl ? 'e' : '');
    if (key !== fitKey) {
      // Страховка от качелей: размер вернулся к позапрошлому меньше чем за 1,5 с без поворота и смены масштаба — не трогать
      const now = Date.now();
      if (!force && fitHist.length >= 2 && fitHist[fitHist.length - 2].key === key && now - fitHist[fitHist.length - 2].at < 1500) return;
      fitHist.push({ key, at: now });
      if (fitHist.length > 4) fitHist.shift();
      fitKey = key;
      for (const el of [frameEl, edEl]) {
        if (!el) continue;
        el.style.width = w + 'px';
        el.style.height = h + 'px';
        el.style.transform = s === 1 ? '' : 'scale(' + s + ')';
      }
    }
    const f = frames.main;
    if (f && f.ready && f.win.TabUi) try { f.win.TabUi.sync(); } catch { /* перезагружается */ }
  }
  window.addEventListener('resize', fitSoon);

  /* ----- Приближение пальцами запрещено: только масштаб программы (кнопка «Планшет»). Safari на iPad не слушает
     user-scalable=no — держим жесты сами (то же в окне программы — shim.js) ----- */
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false, capture: true });
  // Перезагрузка (жест вниз от верхней строки — ui-tab.js): тем же сеансом, без нового входа и загрузки данных
  function reload() {
    sessSave();
    location.reload();
  }

  /* ----- Громкость компьютера (Windows) с планшета -----
     main.js: sys:volume → sysvol.js. Регулятор — кнопка с динамиком в верхней строке окна программы (ui-tab.js):
     ползунок, «−» / «+» (держать — быстрее), без звука. Кнопки громкости самого планшета — туда же, если браузер
     их отдаёт странице (Chrome на Android — смотря по версии; Safari на iPad — нет). */
  const VOL = { AudioVolumeUp: 1, VolumeUp: 1, AudioVolumeDown: -1, VolumeDown: -1 };
  const VOL_CODE = { 175: 1, 24: 1, 174: -1, 25: -1 };
  const VOL_STEP = 5;
  function volDir(e) { return VOL[e.key] || VOL_CODE[e.keyCode] || 0; }
  function mainWin() { const f = frames.main; return f && f.ready ? f.win : null; }
  function volIsle(text, kind) {
    if (sv.panel) return; // окно громкости открыто — и так видно
    const w = mainWin();
    try { if (w && w.Notify) w.Notify.show({ id: 'tab-vol', kind: kind || 'info', icon: kind === 'error' ? 'warn' : 'info', text }); } catch { /* без островка */ }
  }
  // Пока ждём ответа компьютера, новые шаги складываются, а из положений ползунка остаётся последнее — очередь не копится
  const sv = { busy: false, add: 0, want: null, last: null, err: '', panel: false, subs: new Set() };
  function svEmit() { for (const f of sv.subs) try { f(sv.last, sv.err); } catch { /* окно закрыто */ } }
  function sysVol(op, n) {
    const w = mainWin();
    const ipc = w && w.TabShim && w.TabShim.require('electron').ipcRenderer;
    if (!ipc) return Promise.reject(new Error(t('Нет связи с компьютером A')));
    return ipc.invoke('sys:volume', op, n).then((r) => { sv.last = r; sv.err = ''; svEmit(); return r; },
      (e) => { sv.err = String((e && e.message) || e).replace(/^Error:\s*/, ''); svEmit(); throw e; });
  }
  function sysPump() {
    if (sv.busy) return;
    let p = null;
    if (sv.want != null) { const v = sv.want; sv.want = null; p = sysVol('set', v); }
    else if (sv.add) { const d = sv.add; sv.add = 0; p = sysVol('step', d); }
    if (!p) return;
    sv.busy = true;
    p.then((r) => volIsle(t('Громкость компьютера') + ': ' + (r.mute ? t('без звука') : r.v + '%')),
      () => volIsle(t('Громкость компьютера') + ': ' + sv.err, 'error'))
      .finally(() => { sv.busy = false; sysPump(); });
  }
  function sysStep(d) { sv.want = null; sv.add += d; sysPump(); }
  function sysSet(v) { sv.add = 0; sv.want = Math.max(0, Math.min(100, Math.round(Number(v) || 0))); sysPump(); }
  /* Нажали — сразу шаг 5; держат — повторяется всё чаще (0,4 с, потом 260 мс → 70 мс между шагами по 5).
     Кнопки на экране держат до «отпустили» (sticky); кнопки планшета — пока приходят повторы нажатия:
     до первого повтора ждём 0,9 с, потом 0,25 с без повтора — стоп (потерянное «отпустили» не уведёт громкость до 100) */
  const hold = { dir: 0, n: 0, tm: 0, alive: 0 };
  function holdStop() { hold.dir = 0; clearTimeout(hold.tm); clearTimeout(hold.alive); }
  function holdAlive(ms) { clearTimeout(hold.alive); hold.alive = setTimeout(holdStop, ms || 900); }
  function holdTick() {
    if (!hold.dir) return;
    sysStep(hold.dir * VOL_STEP);
    hold.n++;
    hold.tm = setTimeout(holdTick, Math.max(70, 260 - hold.n * 30));
  }
  function holdPress(d, sticky) {
    if (!mainWin()) return false;
    if (hold.dir === d) { if (!sticky) holdAlive(250); return true; } // повтор той же кнопки — держат (повторы идут каждые ~50 мс)
    holdStop();
    hold.dir = d; hold.n = 0;
    sysStep(d * VOL_STEP);
    hold.tm = setTimeout(holdTick, 400);
    if (!sticky) holdAlive();
    return true;
  }
  function volKey(e) {
    const d = volDir(e);
    if (!d || !mainWin()) return false;
    e.preventDefault();
    return holdPress(d);
  }
  function volKeyUp(e) { const d = volDir(e); if (d && d === hold.dir) { e.preventDefault(); holdStop(); } }
  document.addEventListener('keydown', volKey, true);
  document.addEventListener('keyup', volKeyUp, true);
  window.addEventListener('blur', holdStop);
  // Поворот: размер экрана браузер отдаёт не сразу — подогнать дважды
  window.addEventListener('orientationchange', () => { fitHist.length = 0; for (const ms of [150, 450, 900]) setTimeout(() => { fitKey = ''; fit(); }, ms); });

  /* ----- Кнопка «Планшет» в верхней строке окна программы: масштаб, весь экран, отключиться ----- */
  function addControls(w) {
    const d = w.document;
    if (!d || d.getElementById('tabScaleBtn')) return;
    const s = d.createElement('script');
    s.src = base() + '/tab/ui-tab.js?v=' + encodeURIComponent(S.ver || '');
    d.head.appendChild(s);
  }

  /* ----- Экран входа ----- */
  function showErr(text) { $('err').textContent = text || ''; }
  function setLogin() {
    const a = auth();
    $('known').hidden = !(a && a.key);
    $('codeBox').hidden = !!(a && a.key) && !S.wantCode;
    $('nameIn').value = store.get('name') || defName();
  }
  function go(withCode) {
    const code = withCode ? $('codeIn').value.replace(/\D/g, '') : '';
    if (withCode && code.length !== 6) { showErr(t('Код — 6 цифр')); $('codeIn').focus(); return; }
    const nm = $('nameIn').value.trim().slice(0, 40);
    store.set('name', nm && nm !== defName() ? nm : null);
    showErr('');
    $('goBtn').disabled = true;
    $('goKey').disabled = true;
    $('state').textContent = t('Подключаю…');
    login(code, (ok, err, need) => {
      $('goBtn').disabled = false;
      $('goKey').disabled = false;
      $('state').textContent = '';
      if (ok) { $('codeIn').value = ''; S.wantCode = false; return; }
      showErr(err || t('Нет связи с компьютером'));
      if (need) { S.wantCode = true; setLogin(); $('codeIn').focus(); }
    });
  }
  $('goBtn').addEventListener('click', () => go(true));
  $('goKey').addEventListener('click', () => go(false));
  $('wantCode').addEventListener('click', () => { S.wantCode = true; setLogin(); $('codeIn').focus(); });
  $('codeIn').addEventListener('input', () => { const v = $('codeIn').value.replace(/\D/g, '').slice(0, 6); $('codeIn').value = v.length > 3 ? v.slice(0, 3) + ' ' + v.slice(3) : v; });
  $('codeIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(true); });

  /* ----- Несколько компьютеров в сети: каким управлять (07.12.2026) -----
     Список — у «двери» (GET /tab/pcs: этот компьютер и другие, где разрешено управление). Один компьютер — как раньше,
     строкой «Компьютер: …»; несколько — кнопками, выбранный подсвечен и запоминается. */
  const PCS = { self: null, list: [], busy: false };
  function pcRender() {
    const all = PCS.self ? [{ ...PCS.self, here: true }, ...PCS.list] : PCS.list;
    const sel = pcSel();
    const many = all.length > 1 || (!!sel && !all.some((x) => x.id === sel.id));
    $('pcBox').hidden = !many;
    $('pcOne').hidden = many;
    if (!many) return;
    const cur = sel ? sel.id : PCS.self ? PCS.self.id : '';
    const rows = all.slice();
    if (sel && !rows.some((x) => x.id === sel.id)) rows.push({ id: sel.id, name: sel.name || sel.id, gone: true });
    $('pcList').replaceChildren(...rows.map((x) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pc-item' + (x.id === cur ? ' on' : '') + (x.gone || x.on === false ? ' off' : '');
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', String(x.id === cur));
      const dot = document.createElement('span'); dot.className = 'pc-dot';
      const n = document.createElement('span'); n.className = 'pc-n'; n.textContent = x.name || x.id;
      const s = document.createElement('span'); s.className = 'pc-s';
      s.textContent = [x.here ? t('этот') : '', x.gone ? t('нет в сети') : x.on === false ? t('управление выключено') : x.busy ? t('управляют') : ''].filter(Boolean).join(' · ');
      b.append(dot, n, s);
      b.addEventListener('click', () => pcPick(x));
      return b;
    }));
  }
  async function pcLoad(fresh) {
    if (PCS.busy) return;
    PCS.busy = true;
    $('pcFind').disabled = true;
    if (fresh) $('state').textContent = t('Ищу компьютеры…');
    try {
      const r = await fetch('/tab/pcs' + (fresh ? '?fresh=1' : ''), { cache: 'no-store' });
      const j = await r.json();
      PCS.self = j.self && j.self.id ? j.self : null;
      PCS.list = Array.isArray(j.list) ? j.list : [];
    } catch { /* старая версия программы на двери — только она сама */ }
    PCS.busy = false;
    $('pcFind').disabled = false;
    if (fresh && $('state').textContent === t('Ищу компьютеры…')) $('state').textContent = '';
    pcRender();
  }
  // Выбрали компьютер: свой ключ и сеанс у него, своя версия файлов
  async function pcPick(x) {
    if (S.on || S.connecting) return;
    store.set(PC_KEY, x.here ? null : { id: x.id, name: x.name || '' });
    S.wantCode = false;
    showErr('');
    pcRender();
    setLogin();
    await pcPing();
  }
  // Выбранный компьютер: имя, версия файлов, разрешено ли управление
  async function pcPing() {
    try {
      const r = await fetch(base() + '/tab/ping', { cache: 'no-store' });
      const j = await r.json();
      S.ver = String(j.ver || '');
      $('pcName').textContent = j.name || location.hostname;
      if (!j.on) showErr(t('На этом компьютере не разрешено управление: Настройки → Удалённое управление → «Разрешить управление этим компьютером».'));
      return true;
    } catch { showErr(t('Нет связи с компьютером')); return false; }
  }
  $('pcFind').addEventListener('click', () => pcLoad(true));

  // Что за компьютер и версия файлов (кэш окна); знакомый планшет — сразу внутрь
  async function boot() {
    setLogin();
    await pcLoad(false);
    const reach = await pcPing();
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/tab/sw.js', { scope: '/tab/' }).catch(() => {});
    const a = auth();
    if (!a || !a.key) return;
    // Окно приложения перезапустилось (iPad выгружает его в фоне): сначала — тем же сеансом, без новой загрузки данных
    const ss = store.get('sess:' + ak());
    if (ss && ss.sid && Date.now() - ss.at < 12 * 3600000) { // сеанс компьютер мог забыть — тогда resume войдёт ключом заново
      S.on = true; S.lost = Date.now(); S.sid = ss.sid; S.fkey = ss.fkey; S.upDir = ss.upDir; S.hostName = ss.name; S.id = ss.id; S.profile = ss.profile; S.fresh = false;
      $('state').textContent = t('Подключаю…');
      openUi();
      resume();
      return;
    }
    // Компьютеров несколько — сам не входит: человек выбирает (выбранный в прошлый раз уже подсвечен)
    if (!$('pcBox').hidden || !reach) return;
    go(false);
  }
  boot();
})();
