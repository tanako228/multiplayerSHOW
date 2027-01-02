/* ---------- Рабочее поле «Редактора сцен» (первым открывается оно, решение владельца 02.01.2027) ----------
   Холст, как у нодов макросов: колесо — масштаб, пустое место и мониторы — двигать поле, NDI и окна — переставлять
   (бросили одно на другое — поменялись местами). Карточки:
     мониторы — всё, что Windows видит как экран (displays). Стоят ТОЧНО как в Windows (d.map: место, размер, высота) и не
       двигаются (решение владельца 02.01.2027); подписи внутри карточки, чтобы соседние мониторы стояли вплотную;
     виртуальные выходы — NDI и окна (пунктирная рамка): их добавляют и называют сами.
   Слева «Мои экраны» (lib.screens и lib.scenes одним списком) — их перетаскивают на карточки; пресеты сцен — на сцены.
   Назначение — это по-прежнему outputs экрана или сцены; у NDI и окна есть fid — по нему выход находит свою карточку.
   settings.scField (своё у каждого компьютера, sync/pcpart.js): { pos: { ключ: {x, y} }, view: {x, y, z}, virt: [{ fid, kind, name }] }.
   virt помнит и свободные карточки — те, на которые сейчас ничего не назначено. Звука здесь нет (решение владельца):
   устройства — в «Настройках», звук видео — в свойствах экрана. */
const ScField = (() => {
  const K = 1 / 8;          // пиксель монитора → единица поля (1920 → 240)
  const HEAD = 24;          // высота подписи карточки
  const ZMIN = 0.25;
  const ZMAX = 3;
  const nodes = new Map();  // ключ → { el, body, sid, h } — картинка не пересоздаётся без нужды
  let view = null;
  let sel = '';             // ключ выбранной карточки
  let drag = null;          // что тащат из списков: { kind: 'screen' | 'scene' | 'layout', id }
  let on = false;

  const css = document.createElement('style');
  css.textContent = `
    #scField[hidden], .sc-tabs[hidden] { display: none; }
    #scField { cursor: grab; }
    #scField.pan { cursor: grabbing; }
    #scFieldW { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
    .sf-node { position: absolute; cursor: move; user-select: none; }
    .sf-head { height: ${HEAD}px; display: flex; align-items: center; gap: 5px; font-size: 11px; white-space: nowrap; }
    .sf-tag { flex: none; padding: 1px 5px; border-radius: calc(4px * var(--rk, 1)); background: var(--field-solid, var(--panel)); border: 1px solid var(--line); color: var(--text); }
    .sf-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--muted); }
    .sf-body { position: relative; overflow: hidden; background: #000; border: 2px solid var(--line); border-radius: calc(6px * var(--rk, 1)); box-sizing: border-box; }
    .sf-node.virt .sf-body { border-style: dashed; }
    .sf-node.disp { cursor: pointer; }
    .sf-node.disp .sf-body { border-radius: calc(3px * var(--rk, 1)); }
    .sf-node.disp .sf-head { position: absolute; left: 6px; right: 6px; top: 4px; z-index: 1; }
    .sf-node.disp .sf-name { flex: 0 1 auto; margin-right: auto; }
    .sf-node.disp .sf-name, .sf-node.disp .sf-cap { padding: 1px 6px; border-radius: calc(4px * var(--rk, 1)); background: var(--field-solid, var(--panel)); color: var(--text); }
    .sf-node.disp .sf-cap { position: absolute; left: 50%; bottom: 6px; transform: translateX(-50%); max-width: calc(100% - 12px); box-sizing: border-box; margin: 0; z-index: 1; }
    .sf-node.disp .sf-cap:empty { display: none; }
    .sf-node:hover .sf-body { border-color: var(--muted); }
    .sf-node.sel .sf-body, .sf-node.over .sf-body { border-color: var(--live); }
    .sf-node.over .sf-body { outline: 2px solid var(--live); outline-offset: 2px; }
    .sf-node.here { opacity: .6; }
    .sf-node.moving { z-index: 5; opacity: .85; }
    .sf-view { position: absolute; left: 0; top: 0; transform-origin: 0 0; pointer-events: none; }
    .sf-empty { position: absolute; inset: 0; display: grid; place-items: center; text-align: center; padding: 6px; font-size: 11px; line-height: 1.35; color: var(--muted); background: var(--field-solid, var(--panel)); pointer-events: none; }
    .sf-cap { margin-top: 3px; font-size: 12px; font-weight: 600; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sc-tabs { display: flex; gap: 4px; margin: 8px 8px 4px; }
    .sc-tabs button { flex: 1; }
    .sc-row.over { outline: 1px solid var(--live); }
    #scScreens .sc-row.off .nm { opacity: .75; }
    #scScreens .sc-row.sel .nm { opacity: 1; }
    .sf-more { padding: 12px 12px 4px; }
    .sf-tiles { display: flex; flex-wrap: wrap; gap: 5px; padding: 2px 0 4px; }
    .sf-tiles button { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  `;
  document.head.append(css);

  /* ----- Данные ----- */

  const cfg = () => {
    const c = settings.scField && typeof settings.scField === 'object' ? settings.scField : (settings.scField = {});
    if (!c.pos) c.pos = {};
    if (!Array.isArray(c.virt)) c.virt = [];
    return c;
  };
  const isVirt = (o) => o && (o.kind === 'ndi' || o.kind === 'window');
  // Все экраны и сцены подряд: { kind, x, sid, name }
  const owners = () => [...lib.screens.map((x) => ({ kind: 'screen', x, sid: x.id, name: x.name || 'Экран' })),
    ...lib.scenes.map((x) => ({ kind: 'scene', x, sid: scSceneSid(x), name: x.name || 'Сцена' }))];
  const ownerOf = (kind, id) => owners().find((o) => o.kind === kind && o.x.id === id) || null;
  const isOn = (o) => !!(o.kind === 'scene' ? o.x.on : o.x.enabled);
  const setOn = (o, v) => { o.x[o.kind === 'scene' ? 'on' : 'enabled'] = v; };
  const outOn = (a) => isOn(a.o) && !a.out.off; // включён ли именно этот выход

  // NDI и окнам без своей карточки — карточка (выход добавили в свойствах или он из прежней версии)
  function adopt() {
    const c = cfg();
    const seen = new Set();
    let ch = false;
    for (const o of owners()) (o.x.outputs || []).forEach((y, i) => {
      if (!isVirt(y)) return;
      // имя карточки — от места, а не случайное: оба окна удалённого режима назовут её одинаково
      if (!y.fid || seen.has(y.fid)) { let f = `v:${o.sid}:${i}`; while (seen.has(f)) f += '+'; y.fid = f; }
      seen.add(y.fid);
      const v = c.virt.find((z) => z.fid === y.fid);
      if (!v) { c.virt.push({ fid: y.fid, kind: y.kind, name: y.name || '' }); ch = true; }
      else if (v.kind !== y.kind) { v.kind = y.kind; ch = true; }
      else if (y.kind === 'ndi' && (y.name || '') !== (v.name || '')) { v.name = y.name || ''; ch = true; }
    });
    if (ch) saveSettings();
  }

  const mapOf = (d) => { const m = d.map || { x: d.bx || 0, y: d.by || 0, w: d.bw, h: d.bh }; return { x: m.x * K, y: m.y * K, w: m.w * K, h: m.h * K }; };
  // Карточки: { key, type: 'display' | 'virt', d?, v?, at: [{ o, out, i }], w, h }
  function list() {
    adopt();
    const own = owners();
    const find = (fn) => own.flatMap((o) => (o.x.outputs || []).map((out, i) => ({ o, out, i })).filter((a) => fn(a.out)));
    const res = displays.map((d) => ({
      key: 'd:' + dispKey(d), type: 'display', d, at: find((y) => y.kind === 'display' && Number(y.display) === d.id), ...mapOf(d),
    }));
    for (const v of cfg().virt) {
      const at = find((y) => isVirt(y) && y.fid === v.fid);
      const s = at[0] ? Compose.screenSize(at[0].o.sid) : { w: 1920, h: 1080 };
      const k = Math.min(200 / s.w, 150 / s.h);
      res.push({ key: 'v:' + v.fid, type: 'virt', v, at, w: s.w * k, h: s.h * k });
    }
    return place(res);
  }
  // Мониторы — на своих местах; NDI и окна — где поставили, иначе рядом под мониторами
  function place(res) {
    const pos = cfg().pos;
    let low = 0;
    let left = 0;
    const ds = res.filter((n) => n.type === 'display');
    if (ds.length) { left = Math.min(...ds.map((n) => n.x)); low = Math.max(...ds.map((n) => n.y + n.h)) + 60; }
    let x = left;
    for (const n of res) {
      if (n.type === 'display') continue;
      const p = pos[n.key];
      n.x = p ? p.x : x;
      n.y = p ? p.y : low;
      x += 230;
    }
    return res;
  }

  /* ----- Назначение ----- */

  const nameOf = (n) => (n.type === 'display' ? n.d.name || I18n.t(n.d.internal ? 'Экран ноутбука' : 'Монитор') : n.v.name || (n.v.kind === 'ndi' ? 'NDI' : 'Окно'));
  const label = (n) => (n.type === 'display' ? `${n.d.n || ''} · ` : '') + nameOf(n); // одинаковые проекторы различает номер
  const changed = () => { saveLib(); scSend(); if (scTabOn) scRenderAll(false); if (typeof stPanelRefresh === 'function') stPanelRefresh(); };
  // Снять с карточки всё, что на ней стоит
  function free(n) {
    for (const a of n.at) {
      a.o.x.outputs = a.o.x.outputs.filter((y) => y !== a.out);
      if (!a.o.x.outputs.length) setOn(a.o, false); // выходов не осталось — вывод выключен, новый выход сам не откроется
    }
  }
  function assign(n, o) {
    if (n.type === 'display' && n.d.here) { flashStatus('На этом мониторе сама программа — выводить сюда нельзя'); return; }
    if (n.at.length === 1 && n.at[0].o.x === o.x) return;
    const old = n.at[0] && n.at[0].out;
    free(n);
    const out = n.type === 'display' ? { kind: 'display', display: n.d.id, dkey: dispKey(n.d) }
      : { ...(old || {}), kind: n.v.kind, fid: n.v.fid, ...(n.v.kind === 'ndi' ? { name: n.v.name || '' } : {}) };
    delete out.off;
    delete out.tmp;
    o.x.outputs = [...(o.x.outputs || []), out];
    sel = n.key;
    scSel = { kind: o.kind, id: o.x.id };
    changed();
    flashStatus(`«${o.name}» → ${label(n)}` + (isOn(o) ? '' : ' · вывод пока выключен') + ' · Ctrl+Z — вернуть');
  }
  function clear(n) {
    if (!n.at.length) return;
    free(n);
    sel = n.key;
    changed();
    flashStatus(`${label(n)}: ничего не назначено · Ctrl+Z — вернуть`);
  }
  // Пресет на сцену; на пустую карточку — новая сцена с ним; экран показывает программу, макета у него нет
  function preset(l, o, n) {
    if (o && o.kind === 'scene') { scUseLayout(l, o.x); scRenderAll(false); return; }
    if (o) { flashStatus(`«${o.name}» показывает слайды, пресет ему не нужен. Пресет ставится на сцену или на свободный экран`); return; }
    if (!n || (n.type === 'display' && n.d.here)) return;
    const sc = scNewScene(l);
    lib.scenes.push(sc);
    assign(n, ownerOf('scene', sc.id));
  }
  function drop(n) {
    const g = drag;
    drag = null;
    if (!g) return;
    if (g.kind === 'layout') { const l = scLay(g.id); if (l) preset(l, n.at[0] && n.at[0].o, n); return; }
    const o = ownerOf(g.kind, g.id);
    if (o) assign(n, o);
  }

  function addVirt(kind) {
    const c = cfg();
    const names = new Set(c.virt.map((v) => v.name));
    const base = kind === 'ndi' ? 'NDI' : I18n.t('Окно');
    let i = 1;
    while (names.has(`${base} ${i}`)) i++;
    const v = { fid: newId(), kind, name: `${base} ${i}` };
    c.virt.push(v);
    sel = 'v:' + v.fid;
    saveSettings();
    scRenderAll(false);
  }
  async function rename(n) {
    const t = await askName(n.v.kind === 'ndi' ? 'Имя в сети' : 'Название окна', n.v.name || '');
    if (!t) return;
    n.v.name = t;
    for (const a of n.at) if (a.out.kind === 'ndi') a.out.name = t;
    saveSettings();
    changed();
  }
  function removeVirt(n) {
    const c = cfg();
    const had = n.at.length;
    free(n);
    c.virt = c.virt.filter((v) => v.fid !== n.v.fid);
    delete c.pos[n.key];
    if (sel === n.key) sel = '';
    saveSettings();
    if (had) changed(); else scRenderAll(false);
  }
  /* ----- Отрисовка ----- */

  const box = () => $('scField');
  const world = () => $('scFieldW');
  function applyView(save) {
    const v = view;
    world().style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
    box().style.backgroundPosition = `${v.x}px ${v.y}px`;
    box().style.backgroundSize = `${24 * v.z}px ${24 * v.z}px`;
    $('scZoomFit').textContent = Math.round(v.z * 100) + '%';
    $('scZoomOut').disabled = v.z <= ZMIN;
    $('scZoomIn').disabled = v.z >= ZMAX;
    if (save) { cfg().view = { ...v }; clearTimeout(applyView.t); applyView.t = setTimeout(saveSettings, 400); }
  }
  function fit(save = true) {
    const ns = list();
    const r = box().getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (!ns.length) { view = { x: 40, y: 40, z: 1 }; applyView(save); return; }
    const x1 = Math.min(...ns.map((n) => n.x)), y1 = Math.min(...ns.map((n) => n.y)) - HEAD;
    const x2 = Math.max(...ns.map((n) => n.x + n.w)), y2 = Math.max(...ns.map((n) => n.y + n.h)) + 22;
    const z = Math.max(ZMIN, Math.min(1.6, (r.width - 60) / (x2 - x1), (r.height - 60) / (y2 - y1)));
    view = { z, x: (r.width - (x2 - x1) * z) / 2 - x1 * z, y: (r.height - (y2 - y1) * z) / 2 - y1 * z };
    applyView(save);
  }
  function zoom(k, at) {
    const r = box().getBoundingClientRect();
    const cx = at ? at.clientX - r.left : r.width / 2;
    const cy = at ? at.clientY - r.top : r.height / 2;
    const z = Math.max(ZMIN, Math.min(ZMAX, view.z * k));
    view = { z, x: cx - (cx - view.x) * (z / view.z), y: cy - (cy - view.y) * (z / view.z) };
    applyView(true);
  }

  function dropView(m) { if (m.h) { Compose.unmountScreen(m.h); m.h = null; m.sid = ''; } }
  function render() {
    if (!on) return;
    const ns = list();
    const keys = new Set(ns.map((n) => n.key));
    for (const [k, m] of nodes) if (!keys.has(k)) { dropView(m); m.el.remove(); nodes.delete(k); }
    for (const n of ns) {
      let m = nodes.get(n.key);
      if (!m) {
        m = { el: scEl('div', 'sf-node'), head: scEl('div', 'sf-head'), body: scEl('div', 'sf-body'), cap: scEl('div', 'sf-cap'), h: null, sid: '' };
        m.el.dataset.key = n.key;
        m.el.append(m.head, m.body, m.cap);
        world().append(m.el);
        nodes.set(n.key, m);
      }
      const a = n.at[0];
      const here = n.type === 'display' && n.d.here;
      m.el.className = 'sf-node' + (n.type === 'virt' ? ' virt' : ' disp') + (here ? ' here' : '') + (sel === n.key ? ' sel' : '');
      Object.assign(m.el.style, { left: n.x + 'px', top: n.y - (n.type === 'virt' ? HEAD : 0) + 'px', width: n.w + 'px' });
      m.body.style.height = n.h + 'px';
      // Подпись: вид, имя, точка «выводится»
      const tag = scEl('span', 'sf-tag', n.type === 'display' ? String(n.d.n || '') : n.v.kind === 'ndi' ? 'NDI' : 'Окно');
      const name = scEl('span', 'sf-name', nameOf(n));
      name.dataset.noi18n = '1';
      m.head.replaceChildren(tag, name);
      m.el.title = n.type === 'display' ? n.d.label : '';
      if (!here) {
        const live = a && scOutsOf(a.o.sid).some((x) => x.key.startsWith(`${a.o.sid}|${a.i}|`));
        const dot = scEl('span', 'dot' + (live ? ' on' : ''));
        dot.title = live ? 'Выводится' : 'Вывод выключен';
        m.head.append(dot);
      }
      Icons.apply(m.head);
      // Живая картинка того, что назначено
      const sid = a ? a.o.sid : '';
      if (m.sid !== sid || (sid && !m.h)) {
        dropView(m);
        m.body.replaceChildren();
        if (sid) {
          const v = scEl('div', 'sf-view');
          m.body.append(v);
          m.h = Compose.mountScreen(v, sid, { preview: true });
          m.sid = sid;
        }
      }
      if (sid) {
        const { w, h } = Compose.screenSize(sid);
        const bw = n.w - 4, bh = n.h - 4;
        const k = Math.min(bw / w, bh / h);
        Object.assign(m.body.firstChild.style, { width: w + 'px', height: h + 'px', transform: `translate(${(bw - w * k) / 2}px, ${(bh - h * k) / 2}px) scale(${k})` });
      } else m.body.replaceChildren(scEl('div', 'sf-empty', here ? 'Здесь программа' : 'Перетащите сюда свой экран'));
      m.cap.textContent = n.at.map((x) => x.o.name).join(' + ');
      m.cap.dataset.noi18n = '1';
    }
    $('scFoot').textContent = 'Колесо — масштаб. Мониторы стоят как в Windows, NDI и окна переставляйте как удобно';
  }

  /* ----- Мышь и касания ----- */

  let ptr = null;
  let moved = false;
  function down(e) {
    if (e.target.closest('button')) return;
    const el = e.target.closest('.sf-node');
    if (e.button > 2) return;
    const at = el && list().find((x) => x.key === el.dataset.key);
    // Монитор не двигается: потянули за него — едет всё поле, щелчок — выбрать
    const pan = e.button !== 0 || !at || at.type === 'display';
    if (e.button === 1) e.preventDefault();
    moved = false;
    ptr = !pan ? { n: at, id: e.pointerId, sx: e.clientX, sy: e.clientY, x: at.x, y: at.y } : { on: at, id: e.pointerId, sx: e.clientX, sy: e.clientY, x: view.x, y: view.y };
  }
  function move(e) {
    if (!ptr || e.pointerId !== ptr.id) return;
    const dx = e.clientX - ptr.sx, dy = e.clientY - ptr.sy;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    // захват — только когда потянули: иначе двойной щелчок приходил бы полю, а не карточке
    if (!moved) try { box().setPointerCapture(e.pointerId); } catch { /* указатель уже отпущен */ }
    moved = true;
    if (!ptr.n) { box().classList.add('pan'); view.x = ptr.x + dx; view.y = ptr.y + dy; applyView(); return; }
    const m = nodes.get(ptr.n.key);
    if (!m) return;
    m.el.classList.add('moving');
    ptr.nx = ptr.x + dx / view.z;
    ptr.ny = ptr.y + dy / view.z;
    m.el.style.left = ptr.nx + 'px';
    m.el.style.top = ptr.ny - HEAD + 'px';
    const t = under(ptr.n, ptr.nx, ptr.ny);
    for (const [k, x] of nodes) x.el.classList.toggle('over', !!t && t.key === k);
  }
  // NDI или окно, на середину которого легла середина этого — с ним меняемся местами
  function under(n, x, y) {
    const cx = x + n.w / 2, cy = y + n.h / 2;
    return list().find((o) => o.type === 'virt' && o.key !== n.key && Math.abs(o.x + o.w / 2 - cx) < o.w * 0.35 && Math.abs(o.y + o.h / 2 - cy) < o.h * 0.35) || null;
  }
  function up(e) {
    if (!ptr || e.pointerId !== ptr.id) return;
    const p = ptr;
    ptr = null;
    box().classList.remove('pan');
    if (!p.n) { if (moved) applyView(true); else if (e.button === 0 && e.type === 'pointerup') pick(p.on || null); return; }
    if (!moved || e.type === 'pointercancel') { if (e.type === 'pointerup') pick(p.n); else render(); return; }
    const pos = cfg().pos;
    const t = under(p.n, p.nx, p.ny);
    if (t) { pos[p.n.key] = { x: t.x, y: t.y }; pos[t.key] = { x: p.x, y: p.y }; } else pos[p.n.key] = { x: Math.round(p.nx), y: Math.round(p.ny) };
    saveSettings();
    render();
  }
  function pick(n) {
    sel = n ? n.key : '';
    if (n && n.at[0]) scSel = { kind: n.at[0].o.kind, id: n.at[0].o.x.id };
    scRenderAll(false);
  }
  let padT = 0;
  function wheel(e) {
    e.preventDefault();
    // Тачпад: два пальца — двигать, щипок — масштаб; колесо мыши — масштаб (как на холсте макросов)
    const now = performance.now();
    const wd = e.wheelDeltaY || 0;
    if (!e.ctrlKey && (e.deltaX !== 0 || (e.deltaMode === 0 && (wd === 0 || wd % 120 !== 0)) || now - padT < 250)) {
      padT = now;
      view.x -= e.deltaX;
      view.y -= e.deltaY;
      applyView(true);
      return;
    }
    zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e);
  }
  function menu(e) {
    e.preventDefault();
    if (moved) { moved = false; return; } // правой кнопкой двигали поле
    const el = e.target.closest('.sf-node');
    const n = el && list().find((x) => x.key === el.dataset.key);
    if (!n) {
      showMenu(e, [{ label: 'Добавить NDI-выход', fn: () => addVirt('ndi') }, { label: 'Добавить окно', fn: () => addVirt('window') }, '-',
        { label: 'Показать всё', fn: () => fit() }, { label: 'NDI и окна — на место', fn: home }]);
      return;
    }
    if (n.type === 'display' && n.d.here) { if (n.at.length) showMenu(e, [{ label: 'Освободить', fn: () => clear(n) }]); return; }
    sel = n.key;
    render();
    const a = n.at[0];
    showMenu(e, [
      ...owners().map((o) => ({ label: (n.at.some((x) => x.o.x === o.x) ? '● ' : '   ') + o.name, fn: () => assign(n, o) })),
      ...(a ? ['-', { label: outOn(a) ? 'Выключить вывод' : 'Включить вывод', fn: () => powerAt(a) },
        ...(a.o.kind === 'scene' && scLay(a.o.x.layout) ? [{ label: 'Править макет', fn: () => scPick({ kind: 'layout', id: a.o.x.layout }) }] : []),
        { label: 'Освободить', fn: () => clear(n) }] : []),
      ...(n.type === 'virt' ? ['-', { label: 'Переименовать…', fn: () => rename(n) }, { label: 'Удалить с поля', fn: () => removeVirt(n) }] : []),
    ]);
  }
  // Весь экран: все его выходы сразу
  function power(o) { const v = !isOn(o); if (v) scOutWake(o.x); setOn(o, v); changed(); }
  // Одна карточка: остальные мониторы этого экрана не трогаем (off + tmp, screens.js: scOutWake)
  function powerAt(a) {
    const v = !outOn(a);
    const other = a.o.x.outputs.filter((y) => y !== a.out && !y.off);
    if (v) {
      if (!isOn(a.o)) for (const y of other) { y.off = true; y.tmp = true; }
      delete a.out.off;
      delete a.out.tmp;
      setOn(a.o, true);
    } else if (other.length) { a.out.off = true; a.out.tmp = true; } else setOn(a.o, false);
    changed();
  }
  function home() { cfg().pos = {}; saveSettings(); render(); fit(); }

  // Перетаскивание из списков слева на карточки и на строки
  function source(row, kind, id) {
    row.draggable = true;
    row.addEventListener('dragstart', (e) => { drag = { kind, id }; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('application/x-mps-screen', id); });
    row.addEventListener('dragend', () => { drag = null; mark(null); });
  }
  // Строка сцены принимает пресет
  function target(row, kind, id) {
    const ok = () => drag && drag.kind === 'layout';
    row.addEventListener('dragover', (e) => { if (ok()) { e.preventDefault(); e.stopPropagation(); row.classList.add('over'); } });
    row.addEventListener('dragleave', () => row.classList.remove('over'));
    row.addEventListener('drop', (e) => { if (!ok()) return; e.preventDefault(); e.stopPropagation(); const l = scLay(drag.id); drag = null; if (l) preset(l, ownerOf(kind, id)); });
  }
  const mark = (key) => { for (const [k, m] of nodes) m.el.classList.toggle('over', k === key); };
  const nodeAt = (e) => { const el = e.target.closest('.sf-node'); return el ? list().find((x) => x.key === el.dataset.key) || null : null; };

  /* ----- Свойства справа и строка над полем ----- */

  // Верх свойств: куда назначен, вывод, макет. Ниже — прежние разделы, свёрнутые (что открыли — помнится)
  function insp() {
    const n = sel && list().find((x) => x.key === sel);
    const o = ownerOf(scSel.kind, scSel.id);
    const tiles = (items) => { const d = scEl('div', 'sf-tiles'); d.append(...items); return d; };
    const tile = (text, pressed, fn, user) => { const b = scBtn(text, '', fn); b.setAttribute('aria-pressed', String(!!pressed)); if (user) b.dataset.noi18n = '1'; return b; };
    const out = [];
    if (n) {
      const here = n.type === 'display' && n.d.here;
      const t = scTitle(n.type === 'display' ? 'screen' : n.v.kind === 'ndi' ? 'ndi' : 'output', label(n), n.type === 'display' ? `${n.d.pw}×${n.d.ph}` : '');
      const kids = here ? [scNote('Здесь окно программы — на этот монитор выводить нельзя. Чтобы видеть картинку здесь, добавьте «Окно» над полем и назначьте экран ему.'),
        ...(n.at.length ? [scNote(`Раньше сюда был назначен: ${n.at.map((a) => a.o.name).join(', ')}. Вывода здесь нет.`), tiles([scBtn('Освободить', '', () => clear(n))])] : [])]
        : [tiles([...owners().map((x) => tile(x.name, n.at.some((a) => a.o.x === x.x), () => assign(n, x), true)), tile('Ничего', !n.at.length, () => clear(n))])];
      if (!here && !owners().length) kids.unshift(scNote('Своих экранов пока нет: «＋» в списке слева.'));
      if (n.type === 'virt') kids.push(tiles([scBtn('Переименовать…', '', () => rename(n)), scBtn('Удалить с поля', 'trash', () => removeVirt(n))]));
      if (n.type === 'virt' && n.v.kind === 'ndi' && !Scene.LIVE.ndi) kids.push(scNote('Для NDI-выхода установите бесплатные NDI Tools (ndi.video) и перезапустите программу.', true));
      if (n.at.length > 1) kids.push(scNote('Сюда назначено несколько экранов — окна лягут друг на друга. Выберите один.', true));
      if (!here && n.at[0]) kids.push(scRow('Вывод', scOutBtn(outOn(n.at[0]), () => powerAt(n.at[0]))));
      out.push(t, scSec('Что показывать', kids));
      if (here) return out;
    }
    if (!o || (n && !n.at.some((a) => a.o.x === o.x))) return out.length ? out : null;
    const ns = list();
    out.push(scTitle(o.kind === 'scene' ? 'scene' : 'screens', o.name, o.kind === 'scene' ? 'сцена: свой макет' : 'экран: слайды, видео, Библия'));
    const outs = ns.filter((x) => !(x.type === 'display' && x.d.here));
    // У карточки — свой выключатель (выше); здесь — весь экран сразу, если он стоит в нескольких местах
    const cnt = (o.x.outputs || []).length;
    const main = n && cnt < 2 ? [] : [scRow(cnt > 1 ? 'На всех сразу' : 'Вывод', cnt ? scOutBtn(isOn(o), () => power(o)) : scEl('span', 'te-sub', 'сначала назначьте, куда показывать'))];
    if (o.kind === 'scene') {
      const l = scLay(o.x.layout);
      main.push(scRow('Пресет', scSelect([['', '— не выбран —'], ...scPresets().map((p) => [p.id, p.name || 'Макет'])], l ? l.id : '', (v) => { delete scAuto[o.x.id]; o.x.layout = v; scSceneOutSet(o.x, true); }),
        l ? scBtn('Править', 'pen', () => scPick({ kind: 'layout', id: l.id }), 'Открыть макет этой сцены') : null));
    }
    if (!n) main.push(scNote('Куда показывать:'), tiles(outs.map((x) => { const p = x.at.some((a) => a.o.x === o.x); return tile(label(x), p, () => (p ? clear(x) : assign(x, o)), true); })));
    if (main.length) out.push(scSec('Главное', main));
    return out;
  }

  function bar(b) {
    const g = scEl('span', 'te-grp');
    g.append(scBtn('NDI', 'add', () => addVirt('ndi'), 'Добавить NDI-выход: картинка уходит по сети в OBS, vMix, на другой компьютер'),
      scBtn('Окно', 'add', () => addVirt('window'), 'Добавить окно: его можно перенести на любой монитор или захватить в OBS'));
    b.append(g, scEl('span', 'spacer'),
      scBtn('Показать номера', 'screen', () => window.api.identifyDisplays(), 'Большой номер на каждом мониторе — видно, где какой'));
  }

  // Показывать ли полные настройки: выбран экран или сцена (а не пустая карточка)
  const full = () => { const n = sel && list().find((x) => x.key === sel); return !n || (!(n.type === 'display' && n.d.here) && n.at.some((a) => a.o.kind === scSel.kind && a.o.x.id === scSel.id)); };

  /* ----- Открыть и закрыть ----- */

  function open() {
    if (!on) { on = true; box().hidden = false; $('scCanvas').hidden = true; }
    render();
    if (!view) {
      const v = cfg().view;
      if (v && Number.isFinite(v.x) && Number.isFinite(v.y) && v.z > 0) { view = { ...v }; applyView(); } else fit(false);
    } else applyView();
  }
  function close() {
    if (!on) return;
    on = false;
    for (const m of nodes.values()) { dropView(m); m.el.remove(); }
    nodes.clear();
    box().hidden = true;
    $('scCanvas').hidden = false;
  }
  function init() {
    const b = box();
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointermove', move);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('wheel', wheel, { passive: false });
    b.addEventListener('contextmenu', menu);
    b.addEventListener('dblclick', (e) => { const n = nodeAt(e); const a = n && n.at[0]; if (a && a.o.kind === 'scene' && scLay(a.o.x.layout)) scPick({ kind: 'layout', id: a.o.x.layout }); });
    b.addEventListener('dragover', (e) => { if (!drag) return; e.preventDefault(); e.stopPropagation(); const n = nodeAt(e); mark(n ? n.key : null); });
    b.addEventListener('dragleave', (e) => { if (e.target === b) mark(null); });
    b.addEventListener('drop', (e) => { if (!drag) return; e.preventDefault(); e.stopPropagation(); mark(null); const n = nodeAt(e); if (n) drop(n); else drag = null; });
  }
  init();

  // Куда назначен экран — подпись в списке
  const where = (kind, id) => list().filter((n) => n.at.some((a) => a.o.kind === kind && a.o.x.id === id)).map(label);
  return { full, open, close, render, fit, zoom, bar, insp, source, target, where, unpick: () => { sel = ''; }, get on() { return on; }, get K() { return K; } };
})();
