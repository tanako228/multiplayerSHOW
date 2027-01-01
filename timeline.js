/* ---------- Шкала времени ----------
   Общая полоска «что и когда появляется» — в редакторе тем (TeTl) и в «Быстрой анимации» (InkTl).
   Время идёт слева направо и разбито на части: часть 0 — вместе со слайдом, дальше — по нажатию «Дальше» (пунктир).
   Полоска: тянуть — когда начинается, за правый край — сколько длится. Данные прежние: у темы anim.in / anim.out
   (delay, ms, trigger, order), у быстрой анимации — шаги cp.animPts (ms, delay, go, lane — см. inksteps.js).
   Строки с lane — дорожки: полоску можно перетащить и вверх-вниз, на другую дорожку того же рода (row.lane). */
const Timeline = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const SNAP = 50;
  const sec = (ms) => (ms / 1000).toFixed(ms % 100 ? 2 : 1).replace('.', ',') + ' с';
  const GAP = 14; // место под пунктир между частями
  /* m = { sections: [{ label, end, title }], rows: [{ id, name, icon, sel, lane, free, bars: [{ id, sec, at, dur, cls, color, num, title, noResize }] }],
       onPick(row, bar, e), onChange(bar, { sec, at, dur, row }, row), onMenu(e, row, bar), onEmpty(e, row, { sec, at }), empty } */
  function render(host, m) {
    if (host._drag) { host._late = m; return; } // полоску тянут: перерисовать, когда отпустят — иначе она пропала бы под мышью
    const keepX = host.querySelector('.tl-scroll') ? host.querySelector('.tl-scroll').scrollLeft : 0;
    const keepY = host.querySelector('.tl-body') ? host.querySelector('.tl-body').scrollTop : 0;
    host.replaceChildren();
    if (!m.rows.length) { host.append(el('div', 'tl-none', m.empty || '')); return; }
    const secs = m.sections.map((s) => ({ ...s, len: Math.max(1000, s.end + 500) }));
    const total = secs.reduce((n, s) => n + s.len, 0);
    const nameW = 150;
    const room = Math.max(200, host.clientWidth - nameW - 16 - GAP * secs.length);
    const k = Math.max(0.05, Math.min(0.4, room / total)); // px на мс
    let x = 0;
    for (const s of secs) { s.len = Math.max(s.len, 108 / k); s.x = x; x += s.len * k + GAP; } // короткая часть — не уже своей подписи
    const W = Math.max(x, room);
    const body = el('div', 'tl-body');
    const names = el('div', 'tl-names');
    const scroll = el('div', 'tl-scroll');
    const lane = el('div', 'tl-lane');
    lane.style.width = W + 'px';
    names.append(el('div', 'tl-corner'));
    const ruler = el('div', 'tl-ruler');
    const step = [100, 200, 500, 1000, 2000, 5000].find((v) => v * k >= 34) || 5000;
    for (const s of secs) {
      const h = el('span', 'tl-sec', s.label);
      h.style.left = s.x + 4 + 'px';
      if (s.title) h.title = s.title;
      ruler.append(h);
      for (let t = 0; t <= s.len; t += step) {
        const i = el('i');
        i.style.left = s.x + t * k + 'px';
        if (t) i.dataset.t = (t / 1000).toString().replace('.', ',');
        ruler.append(i);
      }
    }
    lane.append(ruler);
    const locate = (px) => { // место на шкале → часть и время в ней
      let i = secs.length - 1;
      while (i > 0 && px < secs[i].x - GAP / 2) i--;
      return { sec: i, at: Math.max(0, Math.round((px - secs[i].x) / k / SNAP) * SNAP) };
    };
    const trs = []; // { row, tr } — куда можно перетащить полоску
    m.rows.forEach((row) => {
      const nm = el('div', 'tl-name' + (row.sel ? ' sel' : '') + (row.free ? ' free' : ''));
      if (row.icon) nm.append(Icons.el(row.icon));
      nm.append(el('span', null, row.name));
      if (row.user) nm.lastChild.dataset.noi18n = '1';
      nm.title = row.name;
      nm.addEventListener('click', (e) => m.onPick && m.onPick(row, null, e));
      if (m.onMenu) nm.addEventListener('contextmenu', (e) => { e.preventDefault(); m.onMenu(e, row, null); });
      names.append(nm);
      const tr = el('div', 'tl-row' + (row.sel ? ' sel' : ''));
      const spot = (e) => locate(e.clientX - tr.getBoundingClientRect().left);
      if (m.onEmpty) tr.addEventListener('click', (e) => { if (e.target === tr) m.onEmpty(e, row, spot(e)); });
      if (m.onMenu) tr.addEventListener('contextmenu', (e) => { e.preventDefault(); m.onMenu(e, row, null); });
      trs.push({ row, tr });
      for (const b of row.bars) tr.append(bar(m, row, b, secs, k, locate, trs));
      lane.append(tr);
    });
    secs.slice(1).forEach((s) => {
      const d = el('div', 'tl-mark' + (s.out ? ' out' : ''));
      d.style.left = s.x - GAP / 2 + 'px';
      lane.append(d);
    });
    const head = el('div', 'tl-head-line');
    lane.append(head);
    scroll.append(lane);
    body.append(names, scroll);
    host.append(body);
    scroll.scrollLeft = keepX;
    body.scrollTop = keepY;
    // Бегунок: часть i играет столько-то (from — уже прошло)
    host._run = (i, ms, from = 0) => {
      const s = secs[i];
      if (!s) return;
      head.getAnimations().forEach((a) => a.cancel());
      head.animate([{ transform: `translateX(${s.x + from * k}px)`, opacity: 1 }, { transform: `translateX(${s.x + ms * k}px)`, opacity: 1 }], { duration: Math.max(1, ms - from), fill: 'forwards' });
    };
    host._stop = () => head.getAnimations().forEach((a) => a.cancel());
  }
  function bar(m, row, b, secs, k, locate, trs) {
    const n = el('div', 'tl-bar ' + (b.cls || ''));
    const place = (s, at, dur) => { n.style.left = secs[s].x + at * k + 'px'; n.style.width = Math.max(10, dur * k) + 'px'; };
    place(b.sec, b.at, b.dur);
    const host = () => n.closest('.tl-body')?.parentElement;
    if (b.color) n.style.setProperty('--bc', b.color);
    n.title = b.title || '';
    if (b.num) n.append(el('i', 'tl-num', b.num));
    const lb = el('span', null, b.label || '');
    n.append(lb);
    if (!b.noResize) n.append(el('b', 'tl-edge'));
    n.addEventListener('contextmenu', (e) => { if (!m.onMenu) return; e.preventDefault(); e.stopPropagation(); m.onMenu(e, row, b); });
    n.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const edge = e.target.classList.contains('tl-edge');
      const [x0, y0] = [e.clientX, e.clientY];
      const off = secs[b.sec].x + b.at * k; // левый край полоски
      let now = { sec: b.sec, at: b.at, dur: b.dur, row };
      let moved = false;
      const box = host();
      if (box) { box._drag = true; box._late = null; }
      const tip = el('div', 'tl-tip');
      const tipSec = el('span');
      const tipT = el('span');
      tip.append(tipSec, tipT);
      // На какую дорожку полоска попадёт: ближайшая того же рода
      const lanes = row.lane ? trs.filter((t) => t.row.lane) : [];
      const own = lanes.find((t) => t.row === row);
      const toLane = (y) => {
        if (!own) return;
        const to = lanes.reduce((p, t) => { const mid = (x) => { const r = x.tr.getBoundingClientRect(); return Math.abs(y - (r.top + r.bottom) / 2); }; return mid(t) < mid(p) ? t : p; }, own);
        now = { ...now, row: to.row };
        n.style.transform = `translateY(${to.tr.offsetTop - own.tr.offsetTop}px)`;
        for (const t of lanes) t.tr.classList.toggle('to', t === to && t !== own);
      };
      const move = (v) => {
        const dx = v.clientX - x0;
        if (!moved && Math.abs(dx) < 3 && !(own && !edge && Math.abs(v.clientY - y0) > 6)) return;
        if (!moved) { moved = true; n.classList.add('drag'); n.append(tip); }
        if (edge) now = { ...now, dur: Math.max(SNAP, Math.round((b.dur + dx / k) / SNAP) * SNAP) };
        else {
          const p = locate(off + dx);
          if (b.fixed || (b.stay && p.sec !== b.sec)) now = { ...now, at: b.fixed ? b.at : Math.max(0, Math.round((b.at + dx / k) / SNAP) * SNAP) };
          else if (!(secs[p.sec].out && !b.out)) now = { ...now, ...p };
          toLane(v.clientY);
        }
        place(now.sec, now.at, now.dur);
        tipSec.textContent = now.sec !== b.sec ? secs[now.sec].label : '';
        tipT.textContent = edge ? sec(now.dur) : sec(now.at);
      };
      const up = () => {
        n.removeEventListener('pointermove', move);
        n.removeEventListener('pointerup', up);
        n.removeEventListener('pointercancel', up);
        tip.remove();
        n.classList.remove('drag');
        n.style.transform = '';
        for (const t of lanes) t.tr.classList.remove('to');
        const late = box && box._late;
        if (box) { box._drag = false; box._late = null; if (late) render(box, late); }
        if (moved && (now.sec !== b.sec || now.at !== b.at || now.dur !== b.dur || now.row !== row)) m.onChange(b, now, row);
        else if (!moved && m.onPick) m.onPick(row, b, e);
      };
      n.setPointerCapture(e.pointerId);
      n.addEventListener('pointermove', move);
      n.addEventListener('pointerup', up);
      n.addEventListener('pointercancel', up);
    });
    return n;
  }
  return { render, el, sec };
})();

/* ===== Галерея эффектов: плитки, под мышью эффект играет на холсте, щелчок — применить ===== */
const FX_TILES = [
  ['none', 'Без эффекта', { type: 'none' }], ['fade', 'Проявление', { type: 'fade', by: 'all' }],
  ['up', 'Снизу', { type: 'move', by: 'all', dir: 'up' }], ['down', 'Сверху', { type: 'move', by: 'all', dir: 'down' }],
  ['left', 'Справа', { type: 'move', by: 'all', dir: 'left' }], ['right', 'Слева', { type: 'move', by: 'all', dir: 'right' }],
  ['flyUp', 'Вылет снизу', { type: 'fly', by: 'all', dir: 'up' }], ['flyRight', 'Вылет слева', { type: 'fly', by: 'all', dir: 'right' }],
  ['wipe', 'Шторка', { type: 'wipe', by: 'all', dir: 'right' }], ['turn', 'Вращение', { type: 'turn', by: 'all', dir: 'right' }],
  ['scale', 'Увеличение', { type: 'scale', by: 'all' }], ['blur', 'Из размытия', { type: 'blur', by: 'all' }],
  ['lines', 'По строкам', { type: 'move', by: 'lines', dir: 'up' }, 'text'], ['words', 'По словам', { type: 'fade', by: 'words' }, 'text'],
  ['linesWipe', 'Строки шторкой', { type: 'wipe', by: 'lines', dir: 'right' }, 'text'], ['wordsUp', 'Слова снизу', { type: 'move', by: 'words', dir: 'up' }, 'text'], ['chars', 'По буквам', { type: 'fade', by: 'chars' }, 'text'],
];
let fxPop = null;
function fxClose() { if (fxPop) { const p = fxPop; fxPop = null; p.remove(); if (p._leave) p._leave(); } }
// at — где открыть (событие или прямоугольник); cb: { kind, cur, preview(anim), leave(), apply(anim) }
function fxGallery(at, cb) {
  fxClose();
  const pop = Timeline.el('div', 'ui-pop fx-pop');
  const grid = Timeline.el('div', 'fx-grid');
  for (const [id, name, a, only] of FX_TILES) {
    if (only && cb.kind !== only) continue;
    const b = Timeline.el('button', 'fx-tile fx-' + id);
    const pic = Timeline.el('span', 'fx-pic');
    for (let i = 0; i < 3; i++) pic.append(document.createElement('i'));
    b.append(pic, Timeline.el('span', 'fx-nm', name));
    const cur = cb.cur || {};
    b.setAttribute('aria-pressed', String((cur.type || 'none') === a.type && (a.type === 'none' || ((cur.by || 'all') === (a.by || 'all') && (!['move', 'fly', 'wipe'].includes(a.type) || (cur.dir || 'up') === a.dir)))));
    b.addEventListener('mouseenter', () => cb.preview && cb.preview(a));
    b.addEventListener('click', () => { pop._leave = null; fxClose(); cb.apply(a); });
    grid.append(b);
  }
  pop.append(grid);
  pop._leave = cb.leave;
  document.body.append(pop);
  const r = at.anchor || { left: at.clientX, right: at.clientX, top: at.clientY, bottom: at.clientY };
  const w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  pop.style.top = (r.top - h - 8 > 8 ? r.top - h - 8 : Math.min(innerHeight - h - 8, r.bottom + 8)) + 'px';
  fxPop = pop;
}
document.addEventListener('pointerdown', (e) => { if (fxPop && !fxPop.contains(e.target)) fxClose(); }, true);
window.addEventListener('keydown', (e) => { if (fxPop && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fxClose(); } }, true);

/* ===== Редактор тем ===== */
const TeTl = (() => {
  const host = $('teTl');
  const box = $('teTimeline');
  let raf = 0;
  let playTokN = 0;
  let peeking = false;
  const open = () => settings.teTlOpen !== false;
  const inOf = (o) => (o.anim && o.anim.in) || {};
  const outOf = (o) => (o.anim && o.anim.out) || {};
  const a0 = (o) => o.anim || {};
  // Сколько занимает появление по строкам, словам и буквам — вместе с «волной» (scene.js: playIn)
  const span = (a) => { const ms = Number(a.ms) || 0; return a.by && a.by !== 'all' ? Math.round(ms * 2.5 / 50) * 50 : ms; };
  const orders = (tpl) => teOrders(tpl);
  const live = (z) => ['cmd', 'auto'].includes(z.trigger); // исчезает, пока слайд на экране

  function model() {
    const tpl = teTpl();
    const ords = orders(tpl);
    const hasOut = tpl.objs.some((o) => outOf(o).type && outOf(o).type !== 'none' && !live(outOf(o)));
    const sections = [{ label: 'Вместе со слайдом', end: 0 }, ...ords.map((n, i) => ({ label: `«Дальше» ${i + 1}`, end: 0, title: 'Появится по кнопке «Дальше»: пробел, → или пульт' }))];
    if (hasOut) sections.push({ label: 'Слайд уходит', end: 0, out: true });
    const rows = tpl.objs.slice().reverse().map((o) => {
      const a = inOf(o), z = outOf(o);
      const bars = [];
      if (a.type && a.type !== 'none') {
        const s = a.trigger === 'cmd' ? 1 + ords.indexOf(Number(a.order) || 1) : 0;
        const t = FX_TILES.find(([, , x]) => x.type === a.type && (x.by || 'all') === (a.by || 'all') && (!['move', 'fly'].includes(a.type) || x.dir === (a.dir || 'up')));
        const dur = Number(a.ms) || 0;
        sections[s].end = Math.max(sections[s].end, (Number(a.delay) || 0) + span(a));
        bars.push({ id: 'in', sec: s, at: Number(a.delay) || 0, dur, label: t ? t[1] : 'Появление', title: 'Появление: тяните — когда, за правый край — сколько длится, правая кнопка — эффект' });
      }
      (a0(o).more || []).forEach((m, i) => {
        const s = m.trigger === 'cmd' ? 1 + ords.indexOf(Number(m.order) || 1) : 0;
        sections[s].end = Math.max(sections[s].end, (Number(m.delay) || 0) + (Number(m.ms) || 0));
        bars.push({ id: 'm' + i, sec: s, at: Number(m.delay) || 0, dur: Number(m.ms) || 0, label: (TE_MORE.find((x) => x[0] === m.type) || TE_MORE[0])[1], title: 'Действие: тяните — когда, за правый край — сколько длится, правой кнопкой — убрать' });
      });
      if (z.type && z.type !== 'none') {
        const s = z.trigger === 'cmd' ? 1 + ords.indexOf(Number(z.order) || 1) : z.trigger === 'auto' ? 0 : sections.length - 1;
        sections[s].end = Math.max(sections[s].end, (Number(z.delay) || 0) + (Number(z.ms) || 0));
        bars.push({ id: 'out', out: !live(z), stay: !live(z), sec: s, at: Number(z.delay) || 0, dur: Number(z.ms) || 0, cls: 'out', label: 'Исчезает', title: live(z) ? 'Исчезновение, пока слайд на экране' : 'Исчезновение, когда слайд уходит' });
      }
      return { id: o.id, o, name: o.name, user: true, icon: TE_KIND_ICON[o.kind] || 'rect', sel: teSel.includes(o.id), bars };
    });
    return { sections, rows, ords };
  }
  const edit = (fn) => { teEdit(fn, { insp: true }); soon(); };
  const setIn = (o, patch) => { if (!o.anim) o.anim = { in: {}, out: {} }; o.anim.in = { ms: 600, delay: 0, ...o.anim.in, ...patch }; };
  function pick(row, e) {
    if (e && (e.ctrlKey || e.shiftKey)) teSel = teSel.includes(row.id) ? teSel.filter((x) => x !== row.id) : [...teSel, row.id];
    else teSel = [row.id];
    teSelChanged();
  }
  // Эффект под мышью: играет только этот объект, данные темы не меняются
  function peek(o, a) {
    const tpl = teTpl();
    const was = tpl.objs.map((x) => x.anim);
    tpl.objs.forEach((x) => { x.anim = { in: { type: 'none' }, out: { type: 'none' } }; });
    o.anim = { in: { ms: 600, dir: 'up', by: 'all', ...a, delay: 0, trigger: 'slide' }, out: { type: 'none' } };
    peeking = true;
    try { teRenderCanvas(true); } finally { tpl.objs.forEach((x, i) => { x.anim = was[i]; }); peeking = false; }
  }
  function gallery(at, o, extra) {
    if (teRO()) { teEdit(() => {}); return; }
    fxGallery(at, { kind: o.kind, cur: inOf(o), preview: (a) => peek(o, a), leave: () => teRenderCanvas(),
      apply: (a) => edit(() => setIn(o, a.type === 'none' ? { type: 'none' } : { ...a, ...(extra || {}) })) });
  }
  function menu(e, row, b) {
    const o = row.o;
    if (!teSel.includes(o.id)) pick(row);
    const { ords } = model();
    const a = inOf(o);
    const has = a.type && a.type !== 'none';
    const at = { clientX: e.clientX, clientY: e.clientY };
    if (b && /^m\d/.test(b.id)) { showMenu(e, [{ label: 'Убрать действие', icon: 'trash', fn: () => edit(() => { o.anim.more.splice(Number(b.id.slice(1)), 1); }) }]); return; }
    if (b && b.id === 'out') { showMenu(e, [
      { label: 'По «Дальше»', key: outOf(o).trigger === 'cmd' ? '✓' : '', fn: () => edit(() => { o.anim.out.trigger = 'cmd'; o.anim.out.order = teNextOrder(); }) },
      { label: 'Когда слайд уходит', key: !live(outOf(o)) ? '✓' : '', fn: () => edit(() => { o.anim.out.trigger = ''; }) }, { label: 'Убрать исчезновение', icon: 'trash', fn: () => edit(() => { o.anim.out.type = 'none'; }) }]); return; }
    const when = (trigger, order) => () => edit(() => setIn(o, { type: has ? a.type : 'fade', trigger, order: order || 1 }));
    showMenu(e, [
      { label: has ? 'Эффект появления…' : 'Добавить появление…', icon: 'keyframe', fn: () => gallery(at, o) },
      '-', { head: 'Когда появится' },
      { label: 'Вместе со слайдом', key: has && a.trigger !== 'cmd' ? '✓' : '', fn: when('slide') },
      ...ords.map((n, i) => ({ label: `По «Дальше» — шаг ${i + 1}`, key: has && a.trigger === 'cmd' && (Number(a.order) || 1) === n ? '✓' : '', fn: when('cmd', n) })),
      { label: 'По «Дальше» — новый шаг в конце', fn: when('cmd', (ords[ords.length - 1] || 0) + 1) },
      '-', { head: 'Действие по «Дальше»' },
      ...TE_MORE.map(([t, n]) => ({ label: n[0].toUpperCase() + n.slice(1), fn: () => edit(() => { if (!o.anim) o.anim = { in: {}, out: {} }; o.anim.more = [...(o.anim.more || []), { type: t, ms: 800, delay: 0, trigger: 'cmd', order: teNextOrder() }]; }) })),
      '-',
      { label: 'Добавить исчезновение', disabled: outOf(o).type && outOf(o).type !== 'none', fn: () => edit(() => { if (!o.anim) o.anim = { in: {}, out: {} }; o.anim.out = { ms: 400, delay: 0, dir: 'down', ...o.anim.out, type: 'fade' }; }) },
      ...(has ? [{ label: 'Убрать появление', icon: 'trash', fn: () => edit(() => { o.anim.in.type = 'none'; }) }] : []),
    ]);
  }
  function render() {
    raf = 0;
    if (peeking || tab !== 'themes') return;
    box.classList.toggle('shut', !open());
    $('teTlToggle').setAttribute('aria-expanded', String(open()));
    if (!open()) { host.replaceChildren(); return; }
    if (!teTpl()) { host.replaceChildren(); return; }
    const m = model();
    Timeline.render(host, {
      ...m, empty: 'Добавьте текст или фигуру — здесь появится строка со временем',
      onPick: (row, b, e) => pick(row, e),
      onMenu: menu,
      onEmpty: (e, row, p) => {
        if (inOf(row.o).type && inOf(row.o).type !== 'none') { pick(row, e); return; }
        const last = m.sections[p.sec].out;
        pick(row);
        gallery(e, row.o, last ? {} : { delay: p.at, trigger: p.sec ? 'cmd' : 'slide', order: p.sec ? m.ords[p.sec - 1] : 1 });
      },
      onChange: (b, now, row) => edit(() => {
        const o = row.o;
        if (/^m\d/.test(b.id)) { Object.assign(o.anim.more[Number(b.id.slice(1))], { delay: now.at, ms: now.dur, trigger: now.sec ? 'cmd' : 'slide', order: now.sec ? m.ords[now.sec - 1] : 1 }); return; }
        if (b.id === 'out') { Object.assign(o.anim.out, { delay: now.at, ms: now.dur }, live(o.anim.out) ? { trigger: now.sec ? 'cmd' : 'auto', order: now.sec ? m.ords[now.sec - 1] : 1 } : {}); return; }
        setIn(o, { delay: now.at, ms: now.dur, trigger: now.sec ? 'cmd' : 'slide', order: now.sec ? m.ords[now.sec - 1] : Number(o.anim.in.order) || 1 });
      }),
    });
  }
  const soon = () => { if (!raf) raf = requestAnimationFrame(render); };
  // Проиграть всё: слайд и каждый шаг «Дальше» друг за другом, бегунок идёт по шкале
  async function play() {
    if (!teTpl()) return;
    const tok = ++playTokN;
    const { sections } = model();
    const run = (i) => { const ms = Math.max(300, sections[i].end); if (open() && host._run) host._run(i, ms); return new Promise((r) => setTimeout(r, ms + 350)); };
    teRenderCanvas(true);
    if (raf) { cancelAnimationFrame(raf); render(); }
    await run(0);
    for (let i = 1; i < sections.length && !sections[i].out; i++) {
      if (tok !== playTokN || tab !== 'themes') return;
      Scene.buildNext($('teStage'));
      await run(i);
    }
    if (tok === playTokN && host._stop) host._stop();
  }
  $('teTlToggle').addEventListener('click', () => { settings.teTlOpen = !open(); saveSettings(); render(); teLayout(); teRenderOverlay(); });
  $('teTlPlay').addEventListener('click', play);
  new ResizeObserver(soon).observe(box);
  return { soon, play, render, gallery };
})();

/* ===== Быстрая анимация ===== */
const InkTl = (() => {
  const host = $('inkTl');
  const durs = new Map();
  let lastW = 0;
  // Сколько рисуется фигура (как scene.js: animateInk); своё время — s.ms
  function inkMs(s) {
    if (Number(s.ms)) return Number(s.ms);
    const { W, H } = outputSize();
    const key = JSON.stringify(s) + W;
    if (!durs.has(key)) { if (durs.size > 300) durs.clear(); durs.set(key, Scene.inkTime(Scene.shapeNode(s, W, H), H)); }
    return durs.get(key);
  }
  const durOf = (s) => (s.t === 'view' ? Number(s.ms) || zoomMsVal() : inkMs(s));
  /* Камера одна — у неё одна дорожка; рисунки, которые играют вместе, — каждый на своей. Внизу всегда есть пустая:
     на неё можно перетащить полоску */
  function model() {
    const list = ptsList();
    const ref = inkSlideRef();
    const auto = !!(ref && ref.slide.animOn);
    const secs = InkSteps.sections(list);
    const cam = { id: 'cam', name: 'Крупный план', icon: 'zoom', bars: [] };
    const plans = secs.map((s) => InkSteps.plan(list, s.first, durOf));
    const at = plans.map((p) => InkSteps.lanes(list, p.items));
    // Пустые дорожки посередине не показываются
    const used = [...new Set(at.flatMap((x) => Object.values(x)))].sort((a, b) => a - b);
    const rows = used.map((l, i) => ({ id: 'ink' + l, lane: l, name: used.length > 1 ? `Рисунок ${i + 1}` : 'Рисунок', icon: 'pen', bars: [] }));
    if (used.length && list.filter((s) => !InkSteps.isCam(s)).length > 1) rows.push({ id: 'free', lane: used[used.length - 1] + 1, name: 'Новая дорожка', free: true, bars: [] });
    plans.forEach((p, i) => {
      for (const x of p.items) {
        const s = list[x.k - 1];
        const n = ptsNum(x.k);
        const lb = ptsLabel(x.k);
        (x.cam ? cam : rows[used.indexOf(at[i][x.k])]).bars.push({ id: x.k, sec: i, at: x.at, dur: x.dur, num: n, label: lb, color: x.cam ? '' : s.c || '',
          cls: (x.cam ? 'cam' : 'ink') + (x.wait ? ' wait' : '') + (ptsSel === x.k ? ' sel' : ''),
          title: x.wait ? `${lb}: ждёт — камера одна, поэтому начнётся, когда закончится прошлый крупный план. Рисунки могут идти одновременно с ним`
            : `${lb}: щелчок — посмотреть здесь. Тянуть вбок — когда начнётся, вверх и вниз — дорожка, за правый край — сколько длится` });
      }
    });
    const sections = secs.map((s, i) => ({ label: auto ? (i ? 'потом' : 'Начало') : `«Дальше» ${i + 1}`, end: plans[i].end + 500 }));
    return { sections: sections.length ? sections : [{ label: '', end: 0 }], rows: list.length ? [...(cam.bars.length ? [cam] : []), ...rows] : [] };
  }
  function patch(k, p) {
    const list = ptsList().slice();
    if (!list[k - 1]) return;
    list[k - 1] = { ...list[k - 1], ...p };
    ptsApply({ list, k });
  }
  // Полоску отпустили: сколько длится, когда начинается, на какой дорожке
  function change(b, now, row) {
    let r = { list: ptsList().slice(), k: b.id };
    if (!r.list[b.id - 1]) return;
    if (now.sec !== b.sec || now.at !== b.at) r = InkSteps.moveTo(r.list, r.k, now.sec, now.at, durOf);
    const s = { ...r.list[r.k - 1] };
    if (now.dur !== b.dur) s.ms = now.dur;
    if (row.lane && (now.row !== row || row.lane > 1)) s.lane = now.row.lane; // двигали вбок — со своей дорожки не прыгает
    r.list = r.list.slice();
    r.list[r.k - 1] = s;
    ptsApply(r);
  }
  function menu(e, row, b) {
    if (!b) return;
    const k = b.id;
    const s = ptsList()[k - 1];
    showMenu(e, [
      { label: 'Посмотреть здесь', icon: 'show', fn: () => ptsPlayLocal(k) },
      ...(inkOff ? [] : [{ label: 'Показать зрителям', icon: 'output', fn: () => ptsPlay(k) }]),
      ...ptsWhenItems(k),
      { label: 'Обычная длительность', disabled: !s.ms && !s.delay, fn: () => patch(k, { ms: 0, delay: 0 }) },
      { label: 'Удалить шаг', icon: 'trash', key: 'Delete', fn: () => ptsDelete(k) },
    ]);
  }
  function render() {
    const on = $('inkDialog').open && ptsOn();
    const show = on && ptsList().length > 0;
    if (host.hidden === show) { host.hidden = !show; requestAnimationFrame(inkLayout); }
    if (!show) { host.replaceChildren(); return; }
    Timeline.render(host, { ...model(), onMenu: menu, onChange: change,
      onPick: (row, b) => { if (b) ptsPlayLocal(b.id); } });
    // Показывают шаги — бегунок идёт по своей части
    if (ptsPlaying && host._run) {
      const from = performance.now() - ptsPlaying.t0;
      if (from < ptsPlaying.end) host._run(InkSteps.sections(ptsList()).findIndex((s) => s.last === ptsPlaying.last), ptsPlaying.end, from);
    }
  }
  new ResizeObserver(() => { const w = host.clientWidth; if (w && w !== lastW) { lastW = w; render(); } }).observe(host);
  return { render, durOf };
})();
