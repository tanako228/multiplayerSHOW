/* ---------- Удалённый режим: общее состояние двух окон оператора (07.12.2026) ----------
   Компьютером A управляют сразу два окна: окно A и окно B (ноутбук или планшет «MP Планшет»). Библиотеку сводит
   libmerge.js, показ — wp:live (renderer.js: liveFollow). Но часть того, что идёт на выходы, жила только в памяти
   окна или в его настройках — и окно A при следующей своей отправке возвращало старое:
     • настройки вывода (переход, разрешение, слои, Библия на экране, заставка, монитор зала…) — settings;
     • сценические экраны: таймеры (пуск/пауза), сообщение и сигнал на сцену, «только на сцену», запись/эфир,
       временный макет сцены (scAuto) — stage.js, screens.js.
   Здесь окна сообщают это друг другу: wpSyncPut → workplace.js → wp:sync другого окна. Сведения сценам (screens:stage)
   при этом шлёт только окно A (stage.js: stSend) — у планшета свои часы, а у A всё уже есть.
   Время в сообщении — по часам отправителя; получатель сдвигает его на разницу часов (now). */
(function () {
  'use strict';
  if (!window.api || !window.api.wpSyncPut || !window.api.onWpSync) return;

  // Настройки, общие для двух окон: всё, что меняет картинку и звук на выходах компьютера A.
  // Своё у каждого окна: оформление программы, размеры панелей, открытые разделы, клавиши, папки медиапула, устройства звука
  const SET_KEYS = ['fit', 'transType', 'transMs', 'res', 'resW', 'resH', 'outFit', 'outDisplay', 'outDisplayKey', 'outAutoOn',
    'videoSound', 'videoLoop', 'videoMute', 'videoVol', 'textFont', 'textScale', 'textColor', 'textBg', 'showTr', 'trShort', 'refShort',
    'bSlots', 'vSplit', 'vMinFont', 'vMaxChars', 'vMaxParts', 'layers', 'auLayer', 'fadeOut', 'fadeIn', 'autoNext',
    'ssOn', 'ssMin', 'ssKind', 'guardCursor', 'poolFit', 'poolTrIn', 'poolTrOut', 'poolTrSync'];
  const isClient = () => !!(window.wpIsClient && window.wpIsClient());
  const hasPeer = () => !!(window.wpHasPeer && window.wpHasPeer());
  const linked = () => isClient() || hasPeer();
  const js = (v) => JSON.stringify(v === undefined ? null : v);
  const put = (m) => { try { window.api.wpSyncPut(m); return true; } catch { return false; } };

  /* ----- Настройки ----- */
  const setBase = {}; // ключ → что другое окно уже знает (JSON)
  const setSnap = () => { for (const k of SET_KEYS) setBase[k] = js(settings[k]); };
  setSnap();
  let setT = 0;
  let applying = false;
  function setFlush(all) {
    clearTimeout(setT);
    setT = 0;
    if (!linked()) return; // нет связи — останется в разнице и уйдёт, когда она вернётся
    const d = {};
    let n = 0;
    for (const k of SET_KEYS) { const v = js(settings[k]); if (all || v !== setBase[k]) { d[k] = settings[k] === undefined ? null : settings[k]; n++; } }
    if (!n || !put({ k: 'set', d })) return;
    for (const k of Object.keys(d)) setBase[k] = js(settings[k]);
  }
  // renderer.js: saveSettings — после каждой правки настроек
  window.wpSyncSettings = () => { if (applying) return; clearTimeout(setT); setT = setTimeout(setFlush, 120); };
  function setRecv(d) {
    if (!d || typeof d !== 'object') return;
    const keys = Object.keys(d).filter((k) => SET_KEYS.includes(k) && js(d[k]) !== js(settings[k]));
    for (const k of Object.keys(d)) if (SET_KEYS.includes(k)) setBase[k] = js(d[k]);
    if (!keys.length) return;
    applying = true;
    try {
      for (const k of keys) { if (d[k] === null && !(k in DEFAULTS)) delete settings[k]; else settings[k] = d[k] === null && k in DEFAULTS ? DEFAULTS[k] : d[k]; }
      saveSettings();
      if (typeof settingsRemote === 'function') settingsRemote(keys); // renderer.js: поля и что от них зависит
    } finally { applying = false; }
  }

  /* ----- Сценические экраны ----- */
  let stBase = '';
  // Что из stage.js/screens.js общее; время (at, rec, live) — по часам этого окна
  function stState() {
    return {
      run: typeof stRun !== 'undefined' ? stRun : {},
      msg: typeof stMsg !== 'undefined' ? stMsg : null,
      cue: typeof stCue !== 'undefined' ? stCue : null,
      only: typeof stOnly !== 'undefined' ? stOnly : null,
      cap: typeof stCap !== 'undefined' ? stCap : null,
      auto: typeof scAuto !== 'undefined' ? scAuto : {},
    };
  }
  let stRecving = false;
  function stFlush(all) {
    if (stRecving || !linked()) return;
    const s = stState();
    const j = js(s);
    if (!all && j === stBase) return;
    if (put({ k: 'st', d: s, now: Date.now() })) stBase = j;
  }
  // stage.js: stSend — что-то на сценах поменялось (таймер, сообщение…); то же ещё раз — не уходит
  window.wpSyncStage = () => { if (!stRecving) queueMicrotask(() => stFlush(false)); };
  function stRecv(d, now) {
    if (!d || typeof d !== 'object') return;
    const dt = Number.isFinite(now) ? Date.now() - now : 0; // разница часов (планшет и компьютер)
    const sh = (t) => (Number(t) > 0 ? Number(t) + dt : 0);
    stRecving = true;
    try {
      if (d.run && typeof d.run === 'object') {
        const r = {};
        for (const [id, x] of Object.entries(d.run)) if (x && typeof x === 'object') r[id] = { run: !!x.run, base: Number(x.base) || 0, at: sh(x.at) };
        stRun = r;
      }
      if (d.msg && typeof d.msg === 'object') stMsg = { text: String(d.msg.text || ''), at: sh(d.msg.at), to: String(d.msg.to || '') };
      if (d.cue && typeof d.cue === 'object') stCue = { text: String(d.cue.text || ''), c: String(d.cue.c || ''), at: sh(d.cue.at), to: String(d.cue.to || '') };
      stOnly = d.only && typeof d.only === 'object' && d.only.content ? d.only : null;
      if (d.cap && typeof d.cap === 'object') stCap = { rec: sh(d.cap.rec), live: sh(d.cap.live) };
      let autoChanged = false;
      if (d.auto && typeof d.auto === 'object' && js(d.auto) !== js(scAuto)) {
        for (const k of Object.keys(scAuto)) delete scAuto[k];
        for (const [k, v] of Object.entries(d.auto)) if (typeof v === 'string' && scLay(v)) { scAuto[k] = v; if (!scLive[v]) scLive[v] = scClone(scLay(v)); }
        autoChanged = true;
      }
      stBase = js(stState());
      if (autoChanged) { scSend(); if (scTabOn) { scRenderLists(); scRenderBar(); } }
      stSend();
      stPanelRefresh();
    } finally { stRecving = false; }
  }

  window.api.onWpSync((m) => {
    if (!m || typeof m !== 'object') return;
    if (m.k === 'set') setRecv(m.d);
    else if (m.k === 'st') stRecv(m.d, Number(m.now));
  });

  // Связь появилась (B подключился к A или вернулся после обрыва): A — всё своё окну B; B — то, что не успело уйти
  let wasLinked = linked();
  function linkCheck() {
    const now = linked();
    if (now && !wasLinked) {
      setTimeout(() => {
        if (!linked()) return;
        if (hasPeer()) { setFlush(true); stFlush(true); } else { setFlush(false); stFlush(false); }
      }, 400);
    }
    wasLinked = now;
  }
  if (window.api.onWpState) window.api.onWpState(() => setTimeout(linkCheck, 0));
  setInterval(linkCheck, 2000);
})();
