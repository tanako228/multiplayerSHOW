/* Кнопки с выпадающим меню на пружинах (showMenu в playlist.js, раскрытие — motion.js) и шкалой с рисками (expslider.js):
   • нижняя строка (#viewBar): Переход — меню эффектов; Scale и Время — шкала над строкой без меню (esBind);
   • медиапул: кнопка «Переход» после пути папки — появление и исчезание фото и видео из пула в одном меню (settings.poolTrIn / poolTrOut / poolTrSync).
   Прежние поля (#scaleRange, #transType, #transMs) остались скрытыми: через них идут настройки (renderer.js BINDINGS, setScale). */

const trName = (v) => { const t = Scene.TRANS.find(([k]) => k === v); return t ? t[1] : 'Плавно'; };
const secTxt = (ms) => (ms / 1000).toFixed(1) + ' с';

// Открыть меню у кнопки; повторный щелчок по той же кнопке — закрыть (меню уже закрылось на pointerdown)
function vbOpen(btn, items, cls) {
  const tag = 'vb:' + btn.id;
  if (menuClosed.tag === tag && Date.now() - menuClosed.t < 350) return;
  showMenu({ anchor: btn.getBoundingClientRect() }, items);
  const menu = ctxMenu;
  if (!menu) return;
  menu.dataset.tag = tag;
  menu.classList.add('vb-menu');
  if (cls) menu.classList.add(cls);
  btn.setAttribute('aria-expanded', 'true');
  // меню закрыли (щелчок мимо, Esc, выбор пункта) — стрелка кнопки обратно
  const watch = () => { if (menu.isConnected) requestAnimationFrame(watch); else btn.setAttribute('aria-expanded', 'false'); };
  requestAnimationFrame(watch);
  // фокус — на шкалу: сразу работают стрелки и колёсико
  const t = menu.querySelector('.es-tick');
  if (t) t.focus({ preventScroll: true });
}

/* ----- Нижняя строка ----- */

/* Шкала над строкой без меню («Время», «Scale»): навели и подождали 0,5 с — появилась, можно перейти на неё и тянуть;
   зажали кнопку и повели влево/вправо — появилась сразу и едет за мышью; отпустили — риски падают обратно в строку.
   esBind(btn, make) — make() → { min, max, step, value, fmt, onInput, label, def } или null (сейчас не к чему) */
let esFloat = null; // { btn, sl, box, hideT }
function esHide(now) {
  const f = esFloat;
  if (!f) return;
  esFloat = null;
  clearTimeout(f.hideT);
  f.btn.classList.remove('es-on');
  f.box.classList.remove('in');
  setTimeout(() => f.box.remove(), now ? 0 : 360);
}
function esShow(btn, make) {
  if (esFloat && esFloat.btn === btn) return esFloat;
  esHide(true);
  const o = make();
  if (!o) return null;
  const f = { btn, hideT: 0 };
  f.sl = ExpSlider.create({ ...o, onEnd: (moved) => { if (moved) esHide(); } });
  f.box = Object.assign(document.createElement('div'), { className: 'es-float' });
  f.box.append(f.sl.el);
  document.body.append(f.box);
  f.sl.jump(o.value);
  // «отлипают» от центра к краям: задержка по расстоянию до текущей риски
  const lis = f.sl.el.querySelectorAll('.es-ul li');
  const cur = Math.round((o.value - o.min) / (o.step || 1));
  lis.forEach((li, i) => li.style.setProperty('--d', Math.min(12, Math.abs(i - cur))));
  // риски — на верхний край строки, середина — над кнопкой
  const r = btn.getBoundingClientRect();
  const bar = $('viewBar').getBoundingClientRect();
  const w = f.sl.el.offsetWidth;
  f.box.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left + r.width / 2 - w / 2)) + 'px';
  f.box.style.bottom = (innerHeight - bar.top) + 'px';
  // ушли и со шкалы, и с кнопки — убрать (пока тянут — нет)
  const stay = () => clearTimeout(f.hideT);
  const away = () => { clearTimeout(f.hideT); f.hideT = setTimeout(() => { if (esFloat === f && !f.sl.drag.busy()) esHide(); }, 380); };
  f.sl.tick.addEventListener('pointerenter', stay);
  f.sl.tick.addEventListener('pointerleave', away);
  f.away = away;
  f.sl.tick.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Enter') { e.stopPropagation(); esHide(); btn.focus(); } });
  btn.classList.add('es-on');
  void f.box.offsetWidth; // кадр со сложенными рисками — затем «отлипают»
  f.box.classList.add('in');
  esFloat = f;
  return f;
}
function esBind(btn, make) {
  let hoverT = 0, press = null;
  btn.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch' || esFloat?.btn === btn) { if (esFloat?.btn === btn) clearTimeout(esFloat.hideT); return; }
    clearTimeout(hoverT);
    hoverT = setTimeout(() => esShow(btn, make), 500);
  });
  btn.addEventListener('pointerleave', () => {
    clearTimeout(hoverT);
    if (esFloat?.btn === btn && !press) esFloat.away();
  });
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    clearTimeout(hoverT);
    const f = esShow(btn, make);
    if (!f) return;
    clearTimeout(f.hideT);
    press = f;
    btn.setPointerCapture(e.pointerId);
    f.sl.drag.start(e.clientX);
  });
  btn.addEventListener('pointermove', (e) => { if (press) press.sl.drag.move(e.clientX); });
  const up = () => {
    const f = press;
    press = null;
    if (!f) return;
    // повели и отпустили — шкала падает (onEnd); просто щелчок — остаётся, фокус на ней (стрелки, колёсико)
    if (!f.sl.drag.end() && esFloat === f) f.sl.tick.focus({ preventScroll: true });
  };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
  // с клавиатуры (Enter, пробел) — показать и дать стрелки
  btn.addEventListener('click', (e) => {
    if (e.detail) return;
    const f = esShow(btn, make);
    if (f) f.sl.tick.focus({ preventScroll: true });
  });
  btn.addEventListener('dblclick', () => {
    const o = make();
    if (!o || o.def == null) return;
    o.onInput(o.def);
    if (esFloat?.btn === btn) esFloat.sl.set(o.def);
  });
  // колёсико над кнопкой — по одной риске (вверх — больше)
  btn.addEventListener('wheel', (e) => {
    const o = make();
    if (!o) return;
    e.preventDefault();
    const v = Math.max(o.min, Math.min(o.max, o.value + (e.deltaY < 0 ? o.step : -o.step)));
    o.onInput(v);
    if (esFloat?.btn === btn) esFloat.sl.set(v);
  }, { passive: false });
}
// Щелчок мимо, Esc, окно потеряло фокус — шкалу убрать
document.addEventListener('pointerdown', (e) => {
  if (esFloat && !esFloat.box.contains(e.target) && !esFloat.btn.contains(e.target)) esHide();
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && esFloat) esHide(); });
window.addEventListener('blur', () => { if (esFloat && !esFloat.sl.drag.busy()) esHide(); });
window.addEventListener('resize', () => esHide(true));

function scaleOpts() {
  const part = scalePart();
  if (!part) return null;
  const [key] = SCALE[part];
  const off = part === 'bible' && settings.bibleView !== 'slides';
  return {
    min: 110, max: 640, step: 10, value: settings[key], def: DEFAULTS[key], label: 'Размер слайдов',
    fmt: (v) => (off ? v + ' px' : `${scaleCols(part)} в ряд`),
    onInput: (v) => setScale(v),
  };
}
const transMsOpts = () => ({
  min: 100, max: 3000, step: 100, value: settings.transMs, def: DEFAULTS.transMs, label: 'Длительность перехода',
  fmt: secTxt, onInput: (v) => vbSet('transMs', v),
});

// Поменять скрытое поле — дальше как раньше (сохранение, onSettingChanged)
function vbSet(id, v) {
  const el = $(id);
  el.value = v;
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  vbPaint();
}
function vbTransMenu() {
  const cur = settings.transType;
  const tr = (v) => ({ type: v, ms: settings.transMs });
  let peek = null; // эффект под мышью играет в окошке рядом (trpeek.js)
  vbOpen($('transBtn'), TrPeek.items(Scene.TRANS, cur, tr, () => peek, (v) => vbSet('transType', v)), 'vb-compact');
  if (!ctxMenu || ctxMenu.dataset.tag !== 'vb:transBtn') return;
  peek = TrPeek.open();
  TrPeek.first(peek, cur, tr);
}

/* ----- Медиапул: появление и исчезание в одном меню ----- */
// settings.poolTrIn / poolTrOut — { type, ms } (type '' — общий переход строки «Переход» под лентой);
// settings.poolTrSync — { type, ms }: галочки «Одинаковый эффект» / «Одинаковое время» — меняя одно, меняют оба

const PTR_IC = {
  In: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h8M7 4.5L10.5 8 7 11.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><rect x="11.5" y="2" width="3" height="12" rx="1" fill="currentColor"/></svg>',
  Out: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2" width="3" height="12" rx="1" fill="currentColor"/><path d="M6 8h8M11 4.5L14.5 8 11 11.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
const PTR_OTHER = { In: 'Out', Out: 'In' };
function ptrGet(w) {
  const t = settings['poolTr' + w] || {};
  const type = t.type && (t.type === 'none' || Scene.TRANS.some(([v]) => v === t.type)) ? t.type : '';
  return { type, ms: Number(t.ms) > 0 ? Number(t.ms) : settings.transMs };
}
const ptrSync = () => settings.poolTrSync || { type: false, ms: false };
// Поменять одну сторону; с галочками — и вторую
function ptrPut(w, patch) {
  const sy = ptrSync();
  poolTrSet(w, { ...ptrGet(w), ...patch });
  const o = PTR_OTHER[w], op = {};
  if (sy.type && 'type' in patch) op.type = patch.type;
  if (sy.ms && 'ms' in patch) op.ms = patch.ms;
  if (Object.keys(op).length) poolTrSet(o, { ...ptrGet(o), ...op });
  poolTrPaint();
}
const ptrLabel = (t) => (!t.type ? 'Общий' : t.type === 'none' ? 'Без перехода' : `${trName(t.type)} · ${secTxt(t.ms)}`);

function poolTrMenu() {
  const box = Object.assign(document.createElement('div'), { className: 'ptr' });
  const sync = Object.assign(document.createElement('div'), { className: 'ptr-sync' });
  const cols = Object.assign(document.createElement('div'), { className: 'ptr-cols' });
  box.append(sync, cols);
  const ui = {};
  let peek = null; // окошко с эффектом под мышью (trpeek.js)
  // Общий переход у исчезания — просто гаснет (Scene.clear без exit), поэтому exit только у своего
  const peekAt = (w, v, el) => peek && peek.show(el, () => (v ? { type: v, ms: ptrGet(w).ms, exit: w === 'Out' } : w === 'Out' && settings.transType !== 'none' ? { type: 'fade', ms: settings.transMs } : transition()), { out: w === 'Out', key: v });
  const peekSel = (w) => { const b = ui[w].btns.find((x) => x.classList.contains('on')); if (b) peekAt(w, b.dataset.v, b); };
  // Галочки синхронизации: включили — вторая сторона (исчезание) берёт значение первой (появления)
  for (const [k, text, tip] of [
    ['type', 'Одинаковый эффект', 'Появление и исчезание — одним эффектом: меняете один, меняется и другой'],
    ['ms', 'Одинаковое время', 'Появление и исчезание — одной длительностью: двигаете одну шкалу, едет и другая'],
  ]) {
    const lab = document.createElement('label');
    lab.title = tip;
    const cb = Object.assign(document.createElement('input'), { type: 'checkbox', checked: !!ptrSync()[k] });
    cb.addEventListener('change', () => {
      settings.poolTrSync = { ...ptrSync(), [k]: cb.checked };
      if (cb.checked) poolTrSet('Out', { ...ptrGet('Out'), [k]: ptrGet('In')[k] });
      else saveSettings();
      poolTrPaint();
      paint();
    });
    lab.append(cb, document.createTextNode(text));
    sync.append(lab);
  }
  for (const w of ['In', 'Out']) {
    const col = Object.assign(document.createElement('div'), { className: 'ptr-col' });
    const h = Object.assign(document.createElement('div'), { className: 'ptr-h' });
    h.innerHTML = PTR_IC[w];
    h.append(document.createTextNode(w === 'In' ? 'Появление' : 'Исчезание'));
    const sl = ExpSlider.create({
      min: 100, max: 5000, step: 100, value: ptrGet(w).ms, label: w === 'In' ? 'Длительность появления' : 'Длительность исчезания',
      fmt: secTxt, onInput: (v) => { ptrPut(w, { ms: v }); paint(w); peekSel(w); },
    });
    const tm = Object.assign(document.createElement('div'), { className: 'ptr-tm' });
    tm.append(sl.el);
    const note = Object.assign(document.createElement('div'), { className: 'ptr-note' });
    const list = Object.assign(document.createElement('div'), { className: 'ptr-list' });
    const btns = [['', 'Общий (как под лентой)'], ...Scene.TRANS].map(([v, n]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.v = v;
      b.innerHTML = '<span class="ctx-tick"></span><span class="ctx-lbl"></span>';
      b.lastChild.textContent = n;
      b.addEventListener('click', () => { ptrPut(w, { type: v }); paint(); });
      b.addEventListener('pointerenter', () => peekAt(w, v, b));
      b.addEventListener('focus', () => peekAt(w, v, b));
      list.append(b);
      return b;
    });
    col.append(h, tm, note, list);
    cols.append(col);
    ui[w] = { sl, tm, note, btns, list };
  }
  // Отметки, шкалы и подсказки по текущим настройкам; from — сторона, которую сейчас тянут (её шкалу не трогать)
  function paint(from) {
    for (const w of ['In', 'Out']) {
      const t = ptrGet(w), u = ui[w];
      for (const b of u.btns) { const on = b.dataset.v === t.type; b.classList.toggle('on', on); b.firstChild.textContent = on ? '✓' : ''; }
      const own = t.type && t.type !== 'none';
      u.tm.classList.toggle('off', !own);
      u.note.textContent = !t.type ? `Общий: ${trName(settings.transType)}, ${secTxt(settings.transMs)}` : t.type === 'none' ? 'Без перехода — сразу' : '';
      if (w !== from) u.sl.set(t.ms);
    }
  }
  paint();
  vbOpen($('poolTrBtn'), [{ el: box }], 'ptr-menu');
  // выбранные эффекты — в видимой части списков
  for (const w of ['In', 'Out']) { const b = ui[w].list.querySelector('.on'); if (b) ui[w].list.scrollTop = b.offsetTop - ui[w].list.offsetTop - 60; }
  if (!ctxMenu || !ctxMenu.contains(box)) return;
  peek = TrPeek.open();
  peekSel('In');
}

// Подпись кнопки
function poolTrPaint() {
  const el = $('poolTrVal');
  if (!el) return;
  const a = ptrGet('In'), b = ptrGet('Out');
  const same = a.type === b.type && (!a.type || a.type === 'none' || a.ms === b.ms);
  el.textContent = same ? ptrLabel(a) : `${ptrLabel(a)} / ${ptrLabel(b)}`;
  $('poolTrBtn').title = `Фото, видео и источники отовсюду — появление: ${ptrLabel(a)}; исчезание: ${ptrLabel(b)}. Щелчок — настроить`;
}
function vbPaint() {
  $('transName').textContent = trName(settings.transType);
  $('transMsVal').textContent = secTxt(settings.transMs);
  $('transMsMod').classList.toggle('off', settings.transType === 'none');
  poolTrPaint();
}

esBind($('scaleBtn'), scaleOpts);
esBind($('transMsBtn'), transMsOpts);
$('transBtn').addEventListener('click', vbTransMenu);
$('poolTrBtn').addEventListener('click', poolTrMenu);
// Настройки поменялись в другом месте (Настройки, пульт, профиль) — подписи следом
$('transType').addEventListener('change', vbPaint);
$('transMs').addEventListener('input', vbPaint);
vbPaint();
