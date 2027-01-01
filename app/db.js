/* Данные приложения на телефоне: IndexedDB «mps» — песни (songs), служебное (meta: auth, join, sync, libs),
   свои данные человека: пометки и заметки (marks, pen.js), «Моя версия» песни (mine), аккорды и ноты из чужого файла (got, sheets.js).
   songs — песни компьютера, к которому подключены; песни других компьютеров — shelf (ниже), обмен ими — swap.js.
   Листы нот программы — sheets ({ id: имя файла, type, buf }): качаются после синхронизации, нужны без сети. Свои данные (пометки,
   заметки, мои версии, транспонирование) хранятся и на компьютере — у человека, а не у телефона: его планшет, телефон, новый
   iPad после входа по имени и паролю получают одно и то же (mySync). «Отключить этот телефон» их не стирает; экспорт/импорт (меню «…») остался.
   Связь с программой — Store.api (/api/v1/…, ключ устройства в заголовке Authorization).
   Синхронизация: /api/v1/songs/changes?since=N порциями; номер N пишется вместе с порцией (одна транзакция) —
   оборвалась связь, продолжим с того же места. Сервер сказал reset (другая «база») — начинаем с нуля.
   Поиск — MiniSearch: ё = е, опечатки (слова длиннее 3 букв), начало слова; номер песни — отдельно.
   Пока индекс строится (1–2 с на телефоне, по кусочкам), ищем просто по названию. */
'use strict';
const Store = (() => {
  const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');
  const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
  let db = null;
  let token = '';
  let me = null;
  let meta = { lib: '', since: 0, lh: '', at: 0 };
  let libs = [];
  let types = []; // типы частей песни из программы: [{ name, color, num }] — кнопки разметки (songed.js)
  const songs = new Map();
  let sorted = null; // все песни по названию (кэш)
  let ms = null;
  let msReady = false;
  let onIndex = null;

  /* ----- IndexedDB ----- */

  function open() {
    return new Promise((ok, no) => {
      const r = indexedDB.open('mps', 4);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('songs')) d.createObjectStore('songs', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
        if (!d.objectStoreNames.contains('marks')) d.createObjectStore('marks', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('mine')) d.createObjectStore('mine', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('sheets')) d.createObjectStore('sheets', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('got')) d.createObjectStore('got', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('shelf')) d.createObjectStore('shelf', { keyPath: 'id' });
      };
      r.onsuccess = () => { db = r.result; ok(); };
      r.onerror = () => no(r.error || new Error('IndexedDB'));
      r.onblocked = () => no(new Error('Хранилище занято другой вкладкой — закройте её'));
    });
  }
  // Транзакция: fn ставит запросы; ответ — результат запроса, который вернула fn (после успешного конца)
  function tx(stores, mode, fn) {
    return new Promise((ok, no) => {
      const t = db.transaction(stores, mode);
      let r = null;
      t.oncomplete = () => ok(r && typeof r === 'object' && 'result' in r ? r.result : undefined);
      t.onerror = () => no(t.error);
      t.onabort = () => no(t.error || new Error('Хранилище не записало данные (мало места?)'));
      r = fn(t);
    });
  }
  const getMeta = (k) => tx(['meta'], 'readonly', (t) => t.objectStore('meta').get(k));
  const setMeta = (k, v) => tx(['meta'], 'readwrite', (t) => { t.objectStore('meta').put(v, k); });
  const delMeta = (k) => tx(['meta'], 'readwrite', (t) => { t.objectStore('meta').delete(k); });
  // Свои данные: marks — { id: песня, strokes, note, at }, mine — { id: песня, slides, base, at }
  const getRec = (st, id) => tx([st], 'readonly', (t) => t.objectStore(st).get(id));
  const rawPut = (st, r) => tx([st], 'readwrite', (t) => { t.objectStore(st).put(r); });
  const rawDel = (st, id) => tx([st], 'readwrite', (t) => { t.objectStore(st).delete(id); });
  // Свои данные (MY) — ещё и на компьютер, общие для всех устройств человека (mySync); удалённое помним (mydel), чтобы удалилось и там
  const putRec = async (st, r) => {
    // Связь с такой же песней другого компьютера (relink) — не терять при новой правке
    if (MY.includes(st) && !r.lk) { const was = await getRec(st, r.id).catch(() => null); if (was && was.lk) r.lk = was.lk; }
    await rawPut(st, r);
    if (MY.includes(st)) { await untomb(st + '\n' + r.id); myChanged(); }
  };
  const delRec = async (st, id) => {
    await rawDel(st, id);
    if (MY.includes(st)) { await tombSet(st + '\n' + id, Date.now()); myChanged(); }
  };
  const allRec = (st) => tx([st], 'readonly', (t) => t.objectStore(st).getAll());
  const allKeys = (st) => tx([st], 'readonly', (t) => t.objectStore(st).getAllKeys());

  // Всё, что есть на телефоне — сразу в память (3000 песен — пара мегабайт)
  async function load() {
    const auth = (await getMeta('auth')) || {};
    token = auth.token || '';
    me = auth.me || null;
    meta = { lib: '', since: 0, lh: '', at: 0, ...((await getMeta('sync')) || {}) };
    libs = (await getMeta('libs')) || [];
    types = (await getMeta('types')) || [];
    const all = (await tx(['songs'], 'readonly', (t) => t.objectStore('songs').getAll())) || [];
    songs.clear();
    for (const s of all) songs.set(s.id, s);
    sorted = null;
    return { token, me };
  }

  /* ----- Ключи: свой на каждый компьютер -----
     Один адрес (домен) может вести то к домашнему компьютеру, то к церковному — у каждого своя группа и свои ключи.
     Номер компьютера (me.server.id, /join/info → sid): ключ лежит в auth (нынешний) и в auths[sid] (все). Пришли к другому
     компьютеру — берём его ключ (switchTo); нет ключа — вход по имени и паролю или запрос, а прежний ключ не пропадает. */
  const sidOf = (m) => (m && m.server && m.server.id) || '';
  async function keep() {
    const sid = sidOf(me);
    if (!sid) return;
    const all = (await getMeta('auths')) || {};
    if (token) all[sid] = { token, me }; else delete all[sid];
    await setMeta('auths', all);
  }
  async function saveAuth(t, m) {
    token = t;
    me = m;
    await setMeta('auth', { token, me });
    await keep();
  }
  async function saveMe(m) {
    me = m;
    await setMeta('auth', { token, me });
    await keep();
  }
  // Это другой компьютер (sid): его ключ, если был; иначе без ключа. true — ключ есть
  async function switchTo(sid) {
    if (!sid || sid === sidOf(me)) return !!token;
    await keep();
    const all = (await getMeta('auths')) || {};
    const a = all[sid];
    token = (a && a.token) || '';
    me = (a && a.me) || null;
    if (token) await setMeta('auth', { token, me }); else await delMeta('auth');
    await delMeta('join'); // запрос был к прежнему компьютеру
    return !!token;
  }
  // Какой компьютер отвечает по этому адресу (без ключа); '' — старая программа или нет связи
  async function serverId() {
    try { const r = await api('/join/info', { timeout: 6000 }); return { sid: String((r && r.sid) || ''), info: r }; } catch (e) { return { sid: '', info: null, err: e }; }
  }
  const knows = (sid) => !!sid && sid === sidOf(me);

  /* ----- Свои данные на компьютере (GET /my?since=N, POST /my/put) -----
     marks — пометки и заметки, mine — «Моя версия», ls — транспонирование и «показывать мою версию» (localStorage).
     Побеждает более позднее изменение (at). Что компьютер уже знает — my:<sid>.known { 'st\nid': at }: новое и
     изменённое после этого уходит туда; к новому компьютеру (или впервые) уходит всё. */
  const MY = ['marks', 'mine'];
  const LS_MY = ['mps.tr', 'mps.mv'];
  let onMy = null;     // пришло с другого устройства: (Set хранилищ) => перерисовать
  let onMyLocal = null; // поменялось здесь — отправить (app.js: чуть позже, пачкой)
  const myChanged = () => { if (onMyLocal) onMyLocal(); };
  const lsAt = () => { try { return JSON.parse(localStorage.getItem('mps.lsAt') || '{}') || {}; } catch { return {}; } };
  function lsTouch(k) {
    const m = lsAt();
    m[k] = Date.now();
    try { localStorage.setItem('mps.lsAt', JSON.stringify(m)); } catch { /* приватный режим */ }
    myChanged();
  }
  async function tombSet(k, at) { const t = (await getMeta('mydel')) || {}; t[k] = at; await setMeta('mydel', t); }
  async function untomb(k) { const t = (await getMeta('mydel')) || {}; if (k in t) { delete t[k]; await setMeta('mydel', t); } }
  let mySyncing = null;
  let myAgain = false;
  function mySync() {
    if (mySyncing) { myAgain = true; return mySyncing; }
    mySyncing = (async () => {
      const sid = sidOf(me);
      // Без профиля — пометки только на телефоне
      if (!sid || !token || !me || !me.person || me.person.guest) return { got: 0, sent: 0 };
      const mk = 'my:' + sid + ':' + me.person.id; // что знает этот компьютер — у каждого профиля своё
      const st = (await getMeta(mk)) || { since: 0, known: {} };
      const tomb = (await getMeta('mydel')) || {};
      const la = lsAt();
      const changed = new Set();
      // С компьютера: новее, чем здесь, — к себе
      const j = await api('/my?since=' + st.since, { timeout: 90000 });
      let got = 0;
      for (const r of j.recs || []) {
        const k = r.st + '\n' + r.id;
        let here = 0;
        if (r.st === 'ls') here = la[r.id] || 0;
        else if (MY.includes(r.st)) { const x = await getRec(r.st, r.id).catch(() => null); here = x ? Number(x.at) || 1 : tomb[k] || 0; }
        else continue;
        if (r.at > here) {
          if (r.st === 'ls') {
            if (LS_MY.includes(r.id) && r.rec && typeof r.rec.v === 'string') { try { localStorage.setItem(r.id, r.rec.v); } catch { /* нет места */ } la[r.id] = r.at; }
          } else if (r.rec) { await rawPut(r.st, { ...r.rec, id: r.id, at: r.at }); delete tomb[k]; }
          else { await rawDel(r.st, r.id); tomb[k] = r.at; }
          changed.add(r.st);
          got++;
        }
        st.known[k] = Math.max(st.known[k] || 0, r.at);
      }
      st.since = Number(j.seq) || 0;
      try { localStorage.setItem('mps.lsAt', JSON.stringify(la)); } catch { /* приватный режим */ }
      await setMeta('mydel', tomb);
      await setMeta(mk, st);
      // Отсюда: чего компьютер ещё не знает
      const out = [];
      for (const s of MY) for (const rec of await allRec(s)) { const at = Number(rec.at) || 1; if (at > (st.known[s + '\n' + rec.id] || 0)) out.push({ st: s, id: rec.id, at, rec }); }
      for (const [k, at] of Object.entries(tomb)) { if (at > (st.known[k] || 0)) { const i = k.indexOf('\n'); out.push({ st: k.slice(0, i), id: k.slice(i + 1), at, rec: null }); } }
      for (const k of LS_MY) { const at = la[k] || 0; const v = localStorage.getItem(k); if (at && v != null && at > (st.known['ls\n' + k] || 0)) out.push({ st: 'ls', id: k, at, rec: { v } }); }
      // Пачками до ~3 МБ: пометки пером на сотне песен не уходят одним огромным запросом
      let sent = 0;
      for (let i = 0; i < out.length;) {
        const pack = [];
        let size = 0;
        while (i < out.length && (pack.length === 0 || size < 3e6)) { const x = out[i++]; size += JSON.stringify(x).length; pack.push(x); }
        const r = await api('/my/put', { method: 'POST', body: { recs: pack }, timeout: 120000 });
        for (const x of pack) st.known[x.st + '\n' + x.id] = Math.max(st.known[x.st + '\n' + x.id] || 0, x.at);
        if (r && r.from === st.since) st.since = r.seq; // между нашими отправками никто ничего не менял — своё назад не качаем
        sent += pack.length;
        await setMeta(mk, st);
      }
      if (changed.size && onMy) onMy(changed);
      return { got, sent };
    })().finally(() => {
      mySyncing = null;
      if (myAgain) { myAgain = false; mySync().catch(() => {}); }
    });
    return mySyncing;
  }
  /* ----- Песни других компьютеров (shelf) -----
     Дома одни песни, в церкви другие. Пришли к другому компьютеру — прежние песни не стираем, а откладываем в shelf
     ({ id: sid, name, at, meta, libs, types, songs }), а отложенные раньше песни этого компьютера достаём и докачиваем
     только разницу. Чьи песни сейчас в songs — meta.sid (в старой записи — по номеру базы: me.lib). Отложенные песни
     можно добавить в другой компьютер (swap.js). */
  const mainShelf = async () => { // true — песни сменились на песни этого компьютера
    const sid = sidOf(me);
    if (!sid || meta.sid === sid) return false;
    let owner = meta.sid || '';
    const all = (await getMeta('auths')) || {};
    if (!owner && meta.lib) {
      const f = Object.entries(all).find(([, a]) => a && a.me && a.me.lib === meta.lib);
      owner = me.lib === meta.lib ? sid : f ? f[0] : 'lib:' + meta.lib;
    }
    if (!owner || owner === sid) { meta = { ...meta, sid }; return false; }
    const srv = all[owner] && all[owner].me && all[owner].me.server;
    const old = songs.size ? { id: owner, name: meta.pc || (srv && srv.pc) || '', at: meta.at || Date.now(), meta: { ...meta, sid: owner }, libs, types, songs: [...songs.values()] } : null;
    const here = await tx(['shelf'], 'readonly', (t) => t.objectStore('shelf').get(sid));
    const next = here ? { ...here.meta, sid } : { lib: '', since: 0, lh: '', at: 0, sid };
    await tx(['songs', 'meta', 'shelf'], 'readwrite', (t) => {
      const s = t.objectStore('songs');
      const m = t.objectStore('meta');
      const h = t.objectStore('shelf');
      if (old) h.put(old);
      h.delete(sid);
      s.clear();
      for (const x of here ? here.songs : []) s.put(x);
      m.put(next, 'sync');
      m.put(here ? here.libs : [], 'libs');
      m.put(here ? here.types : [], 'types');
    });
    songs.clear();
    for (const x of here ? here.songs : []) songs.set(x.id, x);
    libs = here ? here.libs : [];
    types = here ? here.types : [];
    meta = next;
    sorted = null;
    return true;
  };
  // Песни из файла (swap.js) — к отложенным песням того компьютера: новые добавить, те же заменить
  async function shelfAdd(h, sheets) {
    const was = (await shelves()).find((x) => x.id === h.id);
    const m = new Map((was ? was.songs : []).map((s) => [s.id, s]));
    for (const s of h.songs) m.set(s.id, s);
    const libs2 = new Map((was && was.libs || []).map((l) => [l.id, l]));
    for (const l of h.libs) { const w = libs2.get(l.id); libs2.set(l.id, w ? { ...l, songs: [...new Set([...w.songs, ...l.songs])] } : l); }
    // meta — от прежней записи; из файла — с нуля: подключатся к тому компьютеру — скачает всё сам
    const rec = { id: h.id, name: h.name || (was && was.name) || '', at: Date.now(), meta: { lib: '', since: 0, lh: '', at: 0, sid: h.id }, libs: [...libs2.values()], types: was ? was.types : [], songs: [...m.values()] };
    await tx(['shelf', 'sheets'], 'readwrite', (t) => { t.objectStore('shelf').put(rec); for (const x of sheets) t.objectStore('sheets').put(x); });
  }
  const shelves = () => tx(['shelf'], 'readonly', (t) => t.objectStore('shelf').getAll()).then((l) => l || []);

  /* Пометки, заметки, «Моя версия», транспонирование — на ту же песню этого компьютера, если номер у неё другой
     (songkey.js: та же — по тексту). Записи с прежним номером остаются: вернётесь к тому компьютеру — перейдут обратно,
     новее побеждает. Связь записей — lk в самой записи и meta mylk (чтобы помнить её и после удаления). */
  let relinking = null;
  function relink() {
    if (!relinking) relinking = relinkNow().finally(() => { relinking = null; });
    return relinking;
  }
  async function relinkNow() {
    const mine = () => !!me && !!meta.sid && meta.sid === sidOf(me) && !syncing;
    if (!mine() || !songs.size) return false;
    const base1 = (k) => (k.startsWith('my:') ? k.slice(3) : k); // пометки «Моей версии» — ключ 'my:' + id
    const recs = { marks: new Map(), mine: new Map() };
    for (const st of MY) for (const r of await allRec(st)) recs[st].set(r.id, r);
    const tomb = (await getMeta('mydel')) || {};
    const dict = {};
    for (const k of LS_MY) { try { dict[k] = JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { dict[k] = {}; } }
    const want = new Set();
    const add = (id) => { if (!songs.has(id)) want.add(id); };
    for (const st of MY) for (const k of recs[st].keys()) add(base1(k));
    for (const k of Object.keys(tomb)) add(base1(k.slice(k.indexOf('\n') + 1)));
    for (const k of LS_MY) for (const id of Object.keys(dict[k])) add(id);
    if (!want.size) return false;
    const from = [];
    for (const h of await shelves()) for (const s of h.songs) if (want.has(s.id)) { from.push(s); want.delete(s.id); }
    if (!from.length) return false;
    const byKey = new Map();
    for (const s of songs.values()) { const k = SongKey.key(s); if (k && !byKey.has(k)) byKey.set(k, s); }
    const lks = (await getMeta('mylk')) || {};
    const lsWas = (await getMeta('lspair')) || {};
    const changed = new Set();
    const rec = (st, id) => { const r = recs[st].get(id); const t = tomb[st + '\n' + id]; return r ? { rec: r, at: Number(r.at) || 1 } : t ? { rec: null, at: t } : null; };
    for (const s of from) {
      if (!mine()) return false;
      const to = byKey.get(SongKey.key(s));
      if (!to) continue;
      const map = SongKey.slideMap(s.slides || [], to.slides || []);
      for (const [st, pre] of [['marks', ''], ['marks', 'my:'], ['mine', '']]) {
        const ka = pre + s.id;
        const kb = pre + to.id;
        const a = rec(st, ka);
        if (!a) continue;
        const b = rec(st, kb);
        const la = (a.rec && a.rec.lk) || lks[st + '\n' + ka] || ka;
        const lb = (b && b.rec && b.rec.lk) || lks[st + '\n' + kb] || kb;
        const x = SongKey.carry(st, a, b, { lk: la === lb, map, id: kb, link: la, now: Date.now() });
        if (x || la === lb) { lks[st + '\n' + ka] = la; lks[st + '\n' + kb] = la; }
        if (!x) continue;
        if (x.rec) { await rawPut(st, x.rec); await untomb(st + '\n' + kb); recs[st].set(kb, x.rec); delete tomb[st + '\n' + kb]; }
        else { await rawDel(st, kb); await tombSet(st + '\n' + kb, x.del); recs[st].delete(kb); tomb[st + '\n' + kb] = x.del; }
        changed.add(st);
      }
      // Транспонирование и «показывать мою версию»: поменяли на одном компьютере — так и на другом
      for (const k of LS_MY) {
        const d = dict[k];
        const p = [k, s.id, to.id].join('\n');
        const q = [k, to.id, s.id].join('\n');
        const a = JSON.stringify(d[s.id] ?? null);
        const b = JSON.stringify(d[to.id] ?? null);
        const was = lsWas[p] ?? lsWas[q];
        if (a !== b) {
          if (was === undefined ? b === 'null' : b === was) { if (a === 'null') delete d[to.id]; else d[to.id] = d[s.id]; } else if (was !== undefined) { if (b === 'null') delete d[s.id]; else d[s.id] = d[to.id]; } else continue;
          try { localStorage.setItem(k, JSON.stringify(d)); } catch { /* приватный режим */ }
          lsTouch(k);
          changed.add('ls');
        }
        if (a !== 'null' || b !== 'null' || was !== undefined) { lsWas[p] = JSON.stringify(d[to.id] ?? null); delete lsWas[q]; }
      }
    }
    await setMeta('mylk', lks);
    await setMeta('lspair', lsWas);
    if (!changed.size) return false;
    if (onMy) onMy(changed);
    myChanged();
    return true;
  }

  // «Отключить этот телефон»: ключ и все песни — стереть
  async function forget() {
    // Ключи к другим компьютерам остаются: «Отключить» — только от этого
    const others = (await getMeta('auths').catch(() => null)) || {};
    delete others[sidOf(me)];
    const sid = sidOf(me);
    // Песни других компьютеров (и их ноты) тоже остаются — ключи к ним живы
    const rest = (await shelves().catch(() => [])).filter((h) => h.id !== sid);
    const keep = new Set(rest.flatMap((h) => h.songs.flatMap((s) => (s.sheets || []).map((x) => x.f))));
    const lost = (await allKeys('sheets')).filter((f) => !keep.has(f));
    const links = [await getMeta('mydel'), await getMeta('mylk'), await getMeta('lspair')];
    token = '';
    me = null;
    await tx(['songs', 'meta', 'sheets', 'shelf'], 'readwrite', (t) => {
      t.objectStore('songs').clear();
      t.objectStore('meta').clear();
      ['mydel', 'mylk', 'lspair'].forEach((k, i) => { if (links[i]) t.objectStore('meta').put(links[i], k); });
      for (const f of lost) t.objectStore('sheets').delete(f);
      if (sid) t.objectStore('shelf').delete(sid);
    });
    if (Object.keys(others).length) await setMeta('auths', others);
    songs.clear();
    libs = [];
    meta = { lib: '', since: 0, lh: '', at: 0 };
    sorted = null;
    ms = null;
    msReady = false;
  }
  // Ключ отозван — песни остаются, ключа нет
  async function dropAuth() {
    token = '';
    await delMeta('auth');
    await keep();
  }
  // Постоянный номер этого браузера: войдёт снова — у оператора та же строка, а не новое устройство
  function did() {
    let v = '';
    try { v = localStorage.getItem('mps.did') || ''; } catch { v = ''; }
    if (!/^[\w-]{8,40}$/.test(v)) {
      const a = new Uint8Array(12);
      crypto.getRandomValues(a);
      v = [...a].map((x) => x.toString(16).padStart(2, '0')).join('');
      try { localStorage.setItem('mps.did', v); } catch { /* приватный режим — номер на этот раз */ }
    }
    return v;
  }

  /* ----- Связь с программой ----- */

  /* Какой компьютер (29.11). Телефон открыт по адресу одного компьютера, а работать может с другим из той же сети:
     запросы идут через первый (teampeers.js) — /pc/<sid>/api/v1/…, /pc/<sid>/ws. Адрес приложения не меняется, так что песни,
     пометки и установленное приложение остаются. pc = null — тот, что по адресу; выбор — localStorage mps.pc { sid, name } */
  let pc = null;
  try { pc = JSON.parse(localStorage.getItem('mps.pc') || 'null'); } catch { pc = null; }
  if (!pc || !/^[0-9a-f]{12}$/.test(String(pc.sid))) pc = null;
  const base = () => (pc ? '/pc/' + pc.sid : '');
  function setPc(p) {
    pc = p && /^[0-9a-f]{12}$/.test(String(p.sid)) ? { sid: p.sid, name: String(p.name || '').slice(0, 60) } : null;
    try { if (pc) localStorage.setItem('mps.pc', JSON.stringify(pc)); else localStorage.removeItem('mps.pc'); } catch { /* приватный режим — до перезапуска */ }
  }

  // Ошибка: e.code — 'net' (нет связи), 'auth' (ключ отозван), 'off' (приостановлен), 'closed' (доступ выключен), 'pc' (выбранного компьютера нет в сети), …
  async function api(p, { method = 'GET', body, timeout = 15000 } = {}) {
    const ac = new AbortController();
    const tm = setTimeout(() => ac.abort(), timeout);
    let r;
    try {
      r = await fetch(base() + '/api/v1' + p, {
        method, cache: 'no-store', signal: ac.signal, body: body ? JSON.stringify(body) : undefined,
        headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      });
    } catch (e) {
      clearTimeout(tm);
      const err = new Error('Нет связи с программой');
      err.code = 'net';
      throw err;
    }
    let j = null;
    try { j = await r.json(); } catch { j = null; }
    clearTimeout(tm);
    if (!r.ok) {
      const err = new Error((j && j.text) || 'Программа ответила ошибкой ' + r.status);
      err.code = (j && j.error) || String(r.status);
      throw err;
    }
    return j;
  }

  /* ----- Синхронизация песен ----- */

  let syncing = null;
  function sync(onProgress) {
    if (syncing) return syncing;
    syncing = (async () => {
      const sid = sidOf(me);
      const swapped = await mainShelf(); // другой компьютер — его песни вместо прежних
      let reset = false;
      let got = 0;
      let total = 0;
      const changed = [];
      const gone = [];
      for (let guard = 0; guard < 1000; guard++) {
        const q = `?since=${meta.since}&lib=${encodeURIComponent(meta.lib)}&lh=${encodeURIComponent(meta.lh)}&limit=400`;
        const j = await api('/songs/changes' + q, { timeout: 90000 });
        if (sidOf(me) !== sid) return { got, total, reset: swapped }; // пока ждали, выбрали другой компьютер — его загрузка следом (app.js: syncAgain)
        if (j.reset) {
          if (reset) throw new Error('Программа дважды попросила начать заново');
          reset = true;
          await tx(['songs', 'meta'], 'readwrite', (t) => { t.objectStore('songs').clear(); t.objectStore('meta').delete('sync'); });
          songs.clear();
          sorted = null;
          meta = { lib: j.lib, since: 0, lh: '', at: 0, sid };
          continue;
        }
        if (!total) total = j.total;
        const next = { ...meta, lib: j.lib, since: j.next };
        if (j.libs) next.lh = j.lh;
        await tx(['songs', 'meta'], 'readwrite', (t) => {
          const s = t.objectStore('songs');
          for (const x of j.songs) s.put(x);
          for (const id of j.gone) s.delete(id);
          const m = t.objectStore('meta');
          if (j.libs) m.put(j.libs, 'libs');
          if (j.types) m.put(j.types, 'types');
          m.put(next, 'sync');
        });
        meta = next;
        for (const x of j.songs) { songs.set(x.id, x); changed.push(x); }
        for (const id of j.gone) { songs.delete(id); gone.push(id); }
        if (j.libs) libs = j.libs;
        if (j.types) types = j.types;
        if (j.songs.length || j.gone.length) sorted = null;
        got += j.songs.length + j.gone.length;
        if (onProgress) onProgress(got, total);
        if (!j.more) break;
      }
      meta = { ...meta, at: Date.now(), pc: (me && me.server && me.server.pc) || meta.pc || '' }; // имя компьютера — для списка «Обмен песнями»
      await setMeta('sync', meta);
      indexUpdate(changed, gone, reset || swapped);
      return { got, total, reset: reset || swapped, swapped };
    })().finally(() => { syncing = null; });
    return syncing;
  }
  // «Загрузить всё заново»
  async function resync(onProgress) {
    if (syncing) await syncing.catch(() => {});
    await mainShelf(); // песни другого компьютера — отложить, а не перемешать
    meta = { lib: '', since: 0, lh: '', at: 0, sid: meta.sid || '' };
    await setMeta('sync', meta);
    return sync(onProgress);
  }

  /* ----- Поиск ----- */

  const MS_OPT = {
    fields: ['name', 'number', 'text'],
    processTerm: (t) => norm(t),
    searchOptions: { boost: { name: 4, number: 6 }, prefix: true, fuzzy: (term) => (term.length > 3 ? 0.2 : false), combineWith: 'AND' },
  };
  // Текст песни для поиска — без повторов припева
  const doc = (s) => ({ id: s.id, name: s.name, number: s.number || '', text: s.slides.filter((z) => z.occ <= 1).map((z) => (z.text2 ? z.text + '\n' + z.text2 : z.text)).join('\n') });
  function indexAll() {
    if (typeof MiniSearch !== 'function') return;
    const m = new MiniSearch(MS_OPT);
    ms = m;
    msReady = false;
    m.addAllAsync([...songs.values()].map(doc), { chunkSize: 150 }).then(() => {
      if (ms !== m) return;
      msReady = true;
      if (onIndex) onIndex();
    });
  }
  function indexUpdate(changed, gone, reset) {
    if (!ms || !msReady || reset || changed.length + gone.length > 300) { indexAll(); return; }
    for (const id of gone) if (ms.has(id)) ms.discard(id);
    for (const s of changed) { if (ms.has(s.id)) ms.replace(doc(s)); else ms.add(doc(s)); }
  }

  const numOf = (s) => String(s.number || (/^\s*(\d+)[.)\s]/.exec(s.name) || [])[1] || '');
  function allSorted() {
    if (!sorted) sorted = [...songs.values()].sort((a, b) => collator.compare(a.name, b.name));
    return sorted;
  }
  function libSongs(libId) {
    const l = libs.find((x) => x.id === libId);
    return l ? l.songs.map((id) => songs.get(id)).filter(Boolean) : allSorted();
  }
  function search(q, libId) {
    const t = String(q || '').trim();
    const base = libId ? libSongs(libId) : null;
    if (!t) return base || allSorted();
    const inLib = base ? new Set(base.map((s) => s.id)) : null;
    let list;
    if (/^\d+$/.test(t)) {
      // Номер: сначала точно такой, потом начинающиеся с него
      list = (base || allSorted()).filter((s) => numOf(s).startsWith(t))
        .sort((a, b) => (numOf(a) === t ? 0 : 1) - (numOf(b) === t ? 0 : 1) || numOf(a).length - numOf(b).length || collator.compare(a.name, b.name));
      return list;
    }
    if (ms && msReady) {
      let r = ms.search(t);
      if (!r.length) r = ms.search(t, { combineWith: 'OR' });
      list = r.map((x) => songs.get(x.id)).filter(Boolean);
    } else {
      const n = norm(t);
      list = allSorted().filter((s) => norm(s.name).includes(n));
    }
    return inLib ? list.filter((s) => inLib.has(s.id)) : list;
  }

  return {
    open, load, getMeta, setMeta, delMeta, getRec, putRec, delRec, allRec, allKeys, saveAuth, saveMe, forget, dropAuth, api, sync, resync, indexAll, search,
    switchTo, serverId, knows, did, mySync, lsTouch, setPc, shelves, shelfAdd, relink,
    get pc() { return pc; },
    get base() { return base(); },
    songs, norm,
    set onMy(f) { onMy = f; },
    set onMyLocal(f) { onMyLocal = f; },
    get token() { return token; },
    get me() { return me; },
    get meta() { return meta; },
    get libs() { return libs; },
    get types() { return types; },
    get indexReady() { return msReady; },
    get busy() { return !!syncing; },
    set onIndex(f) { onIndex = f; },
  };
})();
