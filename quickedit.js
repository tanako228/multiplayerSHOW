/* ===== «Быстрая правка» слайда: правая кнопка по слайду → «Быстрая правка» =====
   Слайд вырастает из миниатюры в большое окно; текст правится прямо на слайде (richtext.js):
   Ctrl+B / Ctrl+I / Ctrl+U — жирный, курсив, подчёркнутый; Enter — новая строка.
   Что правится: текст песни или презентации (slide.text; у песни уходит и в её текст — songAbsorb), надписи своего слайда
   (slide.elements), надписи своего вида слайда (slide.look, «Изменить в редакторе») и стихи Библии (только в этом слайде, файл Библии не меняется).
   Значок «Быстрая анимация» в углу слайда — анимация этого слайда (tools.js: openInkFor), зрители её не видят до запуска.
   «Готово», Ctrl+Enter или щелчок мимо окна — сохранить; Esc или «Отмена» — без изменений.
   Слайд был на экране — после правки показывается заново. Анимация и рисунки остаются у слайда (ключ — его id, tools.js: slideKey). */

let qe = null; // { item, sid, key, onScreen, edits: Map(поле → текст), wrap, pop, stage, from }

// У слайда есть точки быстрой анимации (tools.js: ptsStore)
function qeHasAnim(item, slide) {
  try { const k = slideKey(contentOf(item, slide)); return !!(ptsStore[k] && ptsStore[k].length); } catch { return false; }
}
function qeRef() {
  if (!qe) return null;
  const item = lib.items[qe.item];
  const slide = item && item.slides.find((s) => s.id === qe.sid);
  return slide ? { item, slide } : null;
}

function openQuickEdit(key, sid) {
  if (qe) qeClose(false, true);
  const entry = workEntry(key);
  const slide = entry && entry.item.slides.find((s) => s.id === sid);
  if (!slide || !['text', 'bible', 'custom'].includes(slide.k)) return;
  const item = entry.item;
  const tile = document.querySelector(`#svcFeed .sl[data-key="${key}"][data-sid="${sid}"] .pic`);
  qe = { item: item.id, sid, key, onScreen: slideOnScreen(key, sid), edits: new Map(), from: tile ? tile.getBoundingClientRect() : null };

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const wrap = el('div', 'qe-wrap');
  const pop = el('div', 'ui-pop qe-pop');
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Быстрая правка');
  const head = el('div', 'dlg-head');
  const h2 = el('h2', null, 'Быстрая правка ');
  const i = item.slides.indexOf(slide);
  h2.append(el('span', 'qe-sub', `${item.name} · ${slide.label || 'слайд ' + (i + 1)}`));
  const fmt = el('span', 'tool-group qe-fmt');
  for (const [cmd, t, tip] of [['bold', 'Ж', 'Жирный (Ctrl+B)'], ['italic', 'К', 'Курсив (Ctrl+I)'], ['underline', 'Ч', 'Подчёркнутый (Ctrl+U)']]) {
    const b = el('button', 'qe-f qe-' + cmd, t);
    b.title = tip;
    b.dataset.cmd = cmd;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('mousedown', (e) => e.preventDefault()); // выделение в тексте не теряется
    b.addEventListener('click', () => { RichText.cmd(cmd); qeSyncFmt(); const f = document.activeElement; if (f && f.classList.contains('rt-edit')) f.dispatchEvent(new Event('input')); });
    fmt.append(b);
  }
  const anim = el('button', 'qe-animbtn', 'Быстрая анимация');
  anim.dataset.icon = 'draw';
  anim.title = 'Анимация этого слайда: крупный план, рисунок, маркер — по точкам. Зрители не видят, пока её не запустят';
  anim.addEventListener('click', qeAnim);
  const x = el('button', 'dlg-x', '×');
  x.title = 'Закрыть без изменений (Esc)';
  x.addEventListener('click', () => qeClose(false));
  head.append(h2, fmt, anim, x);

  const body = el('div', 'qe-body');
  const area = el('div', 'qe-area');
  const { W, H } = outputSize();
  area.style.aspectRatio = `${W} / ${H}`;
  // Слайд целиком по высоте окна программы: ширина окна — от доступной высоты
  pop.style.width = `min(760px, calc(100vw - 48px), calc((100vh - 300px) * ${(W / H).toFixed(4)} + 34px))`;
  const stage = el('div', 'qe-stage');
  stage.style.width = W + 'px';
  stage.style.height = H + 'px';
  const corner = el('button', 'qe-corner icon-only' + (qeHasAnim(item, slide) || slide.animOn ? ' on' : ''));
  corner.title = 'Быстрая анимация этого слайда';
  corner.setAttribute('aria-label', corner.title);
  corner.append(Icons.el('draw'));
  corner.addEventListener('click', qeAnim);
  area.append(stage, corner);
  body.append(area);

  const foot = el('div', 'dlg-foot');
  const hint = el('span', 'hint qe-hint');
  const cancel = el('button', null, 'Отмена');
  cancel.addEventListener('click', () => qeClose(false));
  const done = el('button', 'primary', 'Готово');
  done.dataset.icon = 'done';
  done.title = 'Сохранить (Ctrl+Enter или щелчок мимо окна)';
  done.addEventListener('click', () => qeClose(true));
  foot.append(hint, el('span', 'spacer'), cancel, done);
  pop.append(head, body, foot);
  wrap.append(pop);
  wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) qeClose(true); });
  document.body.append(wrap);
  Icons.apply(pop);
  Object.assign(qe, { wrap, pop, stage, area, hint });

  qeLayout();
  qeRender();
  qe.ro = new ResizeObserver(() => qeLayout());
  qe.ro.observe(area);
  qeGrow();
}

// Сцена на всю ширину окна (как в «Быстрой анимации»: настоящий размер экрана, уменьшенный transform)
function qeLayout() {
  if (!qe) return;
  const { W, H } = outputSize();
  const s = qe.area.clientWidth / W || 0.1;
  qe.stage.style.transform = `scale(${s})`;
}

/* Два быстрых щелчка правой кнопкой по слайду в ленте — сразу «Быстрая правка». Первый щелчок открывает меню под мышью,
   поэтому второй приходится уже на меню — ловим его раньше всех, по времени и месту */
let qeRmb = null; // { key, sid, t, x, y }
window.addEventListener('contextmenu', (e) => {
  const near = qeRmb && e.timeStamp - qeRmb.t < 500 && Math.abs(e.clientX - qeRmb.x) < 8 && Math.abs(e.clientY - qeRmb.y) < 8;
  if (near) {
    const { key, sid } = qeRmb;
    qeRmb = null;
    e.preventDefault();
    e.stopPropagation();
    closeMenu();
    openQuickEdit(key, sid);
    return;
  }
  const el = e.target.closest && e.target.closest('#svcFeed .sl[data-sid]');
  const x = el && workEntry(el.dataset.key);
  const s = x && x.item.slides.find((y) => y.id === el.dataset.sid);
  qeRmb = s && ['text', 'bible', 'custom'].includes(s.k) ? { key: el.dataset.key, sid: s.id, t: e.timeStamp, x: e.clientX, y: e.clientY } : null;
}, true);

// Нарисовать слайд и сделать его надписи правкой
function qeRender() {
  const r = qeRef();
  if (!r) return;
  const { item, slide } = r;
  const c = contentOf(item, slide);
  Scene.clear(qe.stage);
  Scene.show(qe.stage, { ...c, sound: false, edit: true }, { type: 'none', ms: 0 });
  const fields = [];
  const layer = qe.stage.querySelector('.layer:last-of-type') || qe.stage;
  // Текст слайда в окне темы («Текст слайда») или в простой теме
  if (slide.k === 'text') {
    const boxes = [...layer.querySelectorAll('.ob[data-bind="content"] .tx')];
    if (!boxes.length) { const b = layer.querySelector('.body'); if (b) boxes.push(b); }
    boxes.forEach((b) => fields.push({ el: b.querySelector('.lg1') || b, id: 'text', get: () => slide.text || '' }));
    // Второй язык: рядом с первым или в своём окне шаблона
    if (slide.text2) layer.querySelectorAll('.lg2, .ob[data-bind="content2"] .tx').forEach((b) => fields.push({ el: b, id: 'text2', get: () => slide.text2 || '' }));
  }
  // Надписи своего вида слайда (неизменные тексты шаблона)
  if (slide.look && Array.isArray(slide.look.objs)) {
    for (const o of slide.look.objs) {
      if (!o || o.kind !== 'text' || (o.bind && o.bind !== 'static')) continue;
      const b = layer.querySelector(`.ob[data-oid="${CSS.escape(o.id || '')}"] .tx`);
      const ob = b && b.closest('.ob');
      if (ob && (ob.dataset.bv || ob.dataset.bval)) continue; // окно занято Библией: здесь стих или ссылка, а не свой текст
      if (b) fields.push({ el: b, id: 'o:' + o.id, get: () => o.text || '' });
    }
  }
  // Библия: каждый стих каждого перевода — своё поле (span.vt, scene.js: versesInto)
  if (slide.k === 'bible') {
    for (const b of layer.querySelectorAll('.vt[data-ti][data-vi]')) {
      const v = qeVerse(slide, Number(b.dataset.ti), Number(b.dataset.vi));
      if (v) fields.push({ el: b, id: `v:${b.dataset.ti}:${b.dataset.vi}`, get: () => v.t || '' });
    }
  }
  // Место Писания: в своём окне или под стихом
  if (slide.k === 'bible') for (const x of qeRefSpans(layer, slide)) fields.push({ el: x.el, id: 'r:' + x.ti, get: () => x.text });
  // Свой слайд: блоки текста
  if (slide.k === 'custom' && !slide.look) {
    const els = [...layer.querySelectorAll(':scope > .el')];
    (slide.elements || []).forEach((e, idx) => {
      const b = els[idx];
      if (e.kind === 'text' && b) fields.push({ el: b.querySelector(':scope > .rt') || b, id: 'e:' + idx, get: () => e.text || '' });
    });
  }
  for (const f of fields) {
    const id = f.id;
    RichText.attach(f.el, {
      onInput: (t) => { qe.edits.set(id, t); qeMirror(id, t, f.el); Scene.refit(qe.stage); },
      onEnter: () => qeClose(true),
      onEsc: () => qeClose(false),
    });
    f.el.addEventListener('focus', () => f.el.classList.add('rt-on'));
    f.el.addEventListener('blur', () => f.el.classList.remove('rt-on'));
  }
  qe.fields = fields;
  qe.hint.textContent = fields.length && slide.k === 'bible'
    ? 'Щёлкните по стиху или по ссылке и правьте. Выделите слова — Ctrl+B жирный, Ctrl+I курсив, Ctrl+U подчёркнутый. Меняется только этот слайд, файл Библии — нет. Ctrl+Enter — готово, Esc — отмена'
    : fields.length
    ? 'Щёлкните по тексту на слайде и пишите. Выделите слова — Ctrl+B жирный, Ctrl+I курсив, Ctrl+U подчёркнутый. Ctrl+Enter — готово, Esc — отмена'
    : 'На этом слайде нет текста, который можно править здесь. Анимация слайда — значок в углу';
  if (fields[0]) requestAnimationFrame(() => qe && RichText.focusEnd(fields[0].el));
}

// Стих слайда Библии: ti — перевод (как в Scene: trs, иначе основной и par), vi — стих
function qeVerse(slide, ti, vi) {
  const list = Array.isArray(slide.trs) && slide.trs.length ? slide.trs : [{ verses: slide.verses }].concat(slide.par && Array.isArray(slide.par.verses) ? [slide.par] : []);
  const tr = list[ti];
  return tr && Array.isArray(tr.verses) ? tr.verses[vi] || null : null;
}

// Новый текст стиха. Основной перевод хранится и в slide.verses (сцена, копирование текстом) — там тоже
function qeVerseSet(slide, ti, vi, t) {
  const v = qeVerse(slide, ti, vi);
  if (!v || (v.t || '') === t) return false;
  const was = v.t || '';
  v.t = t;
  const m = ti === 0 && Array.isArray(slide.trs) && slide.trs.length && slide.verses && slide.verses[vi];
  if (m && m !== v && (m.n === v.n || m.t === was)) m.t = t;
  return true;
}

const qeTrs = (slide) => (Array.isArray(slide.trs) && slide.trs.length ? slide.trs : [slide].concat(slide.par ? [slide.par] : []));
// Ссылки на нарисованном слайде (data-refs — чьи: номера переводов, scene.js) — каждой своё поле для правки.
// Правится само место, название перевода рядом остаётся как есть
function qeRefSpans(root, slide) {
  const list = qeTrs(slide);
  const out = [];
  for (const n of [...root.querySelectorAll('[data-refs]')]) {
    const tis = n.dataset.refs.split(',').filter((x) => x !== '').map(Number).filter((ti) => list[ti]);
    if (!tis.length) continue;
    const was = n.textContent;
    n.textContent = '';
    tis.forEach((ti, i) => {
      if (i) n.append('   |   ');
      const e = document.createElement('span');
      e.className = 'rf';
      e.textContent = list[ti].ref || '';
      n.append(e);
      const tail = list[ti].translation ? ` · ${list[ti].translation}` : '';
      if (tail && was.includes(tail)) n.append(tail);
      out.push({ el: e, ti, text: list[ti].ref || '' });
    });
  }
  return out;
}

// Подпись места («Левит 10:1-2») — только на этом слайде
function qeRefSet(slide, ti, t) {
  const tr = qeTrs(slide)[ti];
  t = Slides.plain(t).replace(/\s+/g, ' ').trim();
  if (!tr || (tr.ref || '') === t) return false;
  const was = slide.ref || '';
  tr.ref = t;
  if (ti) return true;
  slide.ref = t;
  // Подпись слайда («1») — из места; свою подпись не трогаем
  const p = SlideMerge.parseRef(t);
  if (p && slide.label === was.slice(was.lastIndexOf(':') + 1).trim()) slide.label = t.slice(t.lastIndexOf(':') + 1).trim();
  return true;
}

// Тот же текст в нескольких окнах (два окна «Текст слайда») — второе повторяет первое
function qeMirror(id, t, from) {
  for (const f of qe.fields) if (f.id === id && f.el !== from) Scene.richInto(f.el, t);
}

function qeSyncFmt() {
  if (!qe) return;
  const st = RichText.state();
  qe.pop.querySelectorAll('.qe-f').forEach((b) => b.setAttribute('aria-pressed', String(!!st[{ bold: 'b', italic: 'i', underline: 'u' }[b.dataset.cmd]])));
}
document.addEventListener('selectionchange', () => { if (qe) qeSyncFmt(); });

// Слайд вырастает из своей миниатюры (обратно — сжимается в неё)
function qeGrow(back) {
  const from = qe && qe.from;
  const pop = qe && qe.pop;
  if (!pop || !pop.animate) return Promise.resolve();
  if (!back) qe.wrap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  else qe.wrap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
  let frames;
  const a = qe.area.getBoundingClientRect();
  if (from && from.width > 4 && a.width > 4) {
    const p = pop.getBoundingClientRect();
    const k = from.width / a.width;
    // Точка, вокруг которой масштабируем, — центр слайда в окне; он едет в центр миниатюры
    const ox = a.left + a.width / 2 - p.left;
    const oy = a.top + a.height / 2 - p.top;
    pop.style.transformOrigin = `${ox}px ${oy}px`;
    const dx = from.left + from.width / 2 - (a.left + a.width / 2);
    const dy = from.top + from.height / 2 - (a.top + a.height / 2);
    frames = [{ transform: `translate(${dx}px, ${dy}px) scale(${k})`, opacity: 0.2 }, { transform: 'none', opacity: 1 }];
  } else frames = [{ transform: 'scale(.92)', opacity: 0 }, { transform: 'none', opacity: 1 }];
  if (back) frames.reverse();
  const an = pop.animate(frames, { duration: back ? 220 : 320, easing: back ? 'cubic-bezier(.4,0,.8,.4)' : 'cubic-bezier(.2,.9,.25,1)', fill: back ? 'forwards' : 'none' });
  return an.finished.catch(() => {});
}

// Сохранить правки в слайд (и в песню), перенести анимацию слайда на новый текст
function qeApply() {
  const r = qeRef();
  if (!r || !qe.edits.size) return false;
  const { item, slide } = r;
  let changed = false;
  for (const [id, t] of qe.edits) {
    if (id === 'text') { if ((slide.text || '') !== t) { slide.text = t; changed = true; } continue; }
    if (id === 'text2') { if ((slide.text2 || '') !== t) { slide.text2 = t; changed = true; } continue; }
    if (id.startsWith('r:')) { if (qeRefSet(slide, Number(id.slice(2)), t)) changed = true; continue; }
    if (id.startsWith('v:')) {
      const [, ti, vi] = id.split(':').map(Number);
      if (qeVerseSet(slide, ti, vi, t)) changed = true;
      continue;
    }
    if (id.startsWith('o:')) {
      const o = slide.look && slide.look.objs.find((x) => x && x.id === id.slice(2));
      if (o && (o.text || '') !== t) { o.text = t; changed = true; }
      continue;
    }
    const e = (slide.elements || [])[Number(id.slice(2))];
    if (e && (e.text || '') !== t) { e.text = t; changed = true; }
  }
  if (!changed) return false;
  touched(item); // у песни — и в её текст (слайды песни при этом собираются заново, id те же)
  renderService();
  return true;
}
function qeRefFresh(itemId, sid) {
  const item = lib.items[itemId];
  const slide = item && item.slides.find((s) => s.id === sid);
  return slide ? { item, slide } : null;
}
async function qeClose(save, now) {
  if (!qe) return;
  const q = qe;
  const ok = save ? qeApply() : false;
  const r = qeRef();
  if (q.ro) q.ro.disconnect();
  qe = null;
  if (!now) { qe = q; await qeGrow(true); qe = null; }
  Scene.clear(q.stage);
  q.wrap.remove();
  if (ok) {
    flashStatus('Слайд исправлен' + (r && r.item.song ? ' — и в тексте песни' : '') + (q.onScreen ? ' и показан заново' : ''));
    if (q.onScreen && entryByKey(q.key, keyView(workKey()))) showSlide(q.key, q.sid);
  }
}

// Значок анимации: правки сохранить, окно закрыть, открыть «Быструю анимацию» этого слайда
async function qeAnim() {
  if (!qe) return;
  const { item: id, sid } = qe;
  await qeClose(true, true);
  const r = qeRefFresh(id, sid);
  if (r) openInkFor(r.item, r.slide);
}

// Пока окно открыто — клавиши программе не уходят (пробел не листает, стрелки не двигают выделение)
window.addEventListener('keydown', (e) => {
  if (!qe) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); qeClose(false); return; }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); qeClose(true); return; }
  if (!qe.pop.contains(e.target)) { e.stopPropagation(); if (!e.ctrlKey && !e.altKey && e.key.length === 1) e.preventDefault(); }
}, true);

/* ===== Слайд с анимацией в ленте: значок в левом верхнем углу; мышь на слайде — анимация проигрывается в миниатюре
   (по кругу, пока мышь на нём). Зрители ничего не видят: своя маленькая сцена поверх миниатюры. */
function animPtsOf(item, slide) {
  if (!ptsStore || !Object.keys(ptsStore).length || ['audio', 'live'].includes(slide.k)) return null;
  try { const l = ptsStore[slideKey(contentOf(item, slide))]; return l && l.length ? l : null; } catch { return null; }
}
function animBadge(el, pic, item, slide) {
  const list = animPtsOf(item, slide);
  if (!list) return;
  const b = Object.assign(document.createElement('span'), { className: 'anim-badge', title: `Быстрая анимация: точек ${list.length}` + ({ show: ' · сама при показе', reclick: ' · повторным щелчком' }[slide.animOn] || ' · по «Дальше»') + '\nНаведите мышь — посмотреть' });
  b.append(Icons.el('draw'));
  // Правая кнопка по значку — меню: убрать анимацию со слайда или открыть её
  b.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    clearTimeout(t);
    animPeekStop(pic);
    showMenu(e, [
      { label: 'Изменить анимацию…', icon: 'draw', fn: () => openInkFor(item, slide) },
      '-',
      { label: 'Удалить анимацию со слайда', icon: 'trash', fn: () => animRemove(item, slide) },
    ]);
  });
  pic.append(b);
  el.classList.add('anim-host');
  let t = 0;
  el.addEventListener('mouseenter', () => { clearTimeout(t); t = setTimeout(() => animPeek(pic, item, slide), 250); });
  el.addEventListener('mouseleave', () => { clearTimeout(t); animPeekStop(pic); });
}
// Убрать быструю анимацию со слайда: точки (cp.animPts) и «когда запускать» (slide.animOn); островок — «Вернуть»
function animRemove(item, slide) {
  let key;
  try { key = slideKey(contentOf(item, slide)); } catch { return; }
  const was = ptsStore[key];
  const on = slide.animOn;
  if (!was && !on) return;
  delete ptsStore[key];
  savePtsStore();
  if (on) { delete slide.animOn; touched(item); }
  renderService();
  if (typeof syncNextBtn === 'function') syncNextBtn();
  const n = Notify.show({
    kind: 'ok', text: 'Анимация удалена со слайда',
    actions: [{ label: 'Вернуть', run: () => {
      if (was) { ptsStore[key] = was; savePtsStore(); }
      if (on) { slide.animOn = on; touched(item); }
      renderService();
      if (typeof syncNextBtn === 'function') syncNextBtn();
    } }],
  });
  return n;
}
function animPeekStop(pic) {
  const host = pic.parentElement;
  if (host) host.classList.remove('anim-zoom');
  const p = pic.querySelector(':scope > .anim-peek');
  if (!p) return;
  p._stop = true;
  Scene.clear(p.firstChild);
  p.remove();
}
async function animPeek(pic, item, slide) {
  const list = animPtsOf(item, slide);
  if (!list || !pic.isConnected) return;
  animPeekStop(pic);
  const { W, H } = outputSize();
  const peek = Object.assign(document.createElement('div'), { className: 'anim-peek' });
  const stage = Object.assign(document.createElement('div'), { className: 'ap-stage' });
  stage.style.width = W + 'px';
  stage.style.height = H + 'px';
  stage.style.transform = `scale(${(pic.clientWidth || 160) / W})`;
  peek.append(stage);
  pic.append(peek);
  // Слайд крупнее на 10%, пока идёт просмотр анимации
  const host = pic.parentElement;
  if (host) {
    // У края ленты растёт внутрь — иначе край обрежется
    let box = host.parentElement;
    while (box && box !== document.body && !/(auto|scroll|hidden)/.test(getComputedStyle(box).overflow)) box = box.parentElement;
    const r = host.getBoundingClientRect();
    const b = (box || document.body).getBoundingClientRect();
    const gx = r.width * 0.06, gy = r.height * 0.06;
    const ox = r.left - b.left < gx ? 'left' : b.right - r.right < gx ? 'right' : 'center';
    const oy = r.top - b.top < gy ? 'top' : b.bottom - r.bottom < gy ? 'bottom' : 'center';
    host.style.transformOrigin = ox + ' ' + oy;
    host.classList.add('anim-zoom');
  }
  let c;
  try { c = contentOf(item, slide); } catch { peek.remove(); return; }
  Scene.show(stage, { ...c, sound: false }, { type: 'none', ms: 0 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  while (!peek._stop) {
    Scene.setView(stage, null, 0);
    Scene.setInk(stage, []);
    await sleep(400);
    // Части одна за другой; внутри части всё одновременно, как у зрителей
    for (const p of InkSteps.sections(list)) {
      if (peek._stop) return;
      const ms = ptsSection(list, p.first, () => !peek._stop, (s, from, at) => Scene.setInk(stage, s, { animFrom: from, at }), (v, t) => Scene.setView(stage, v, t)).ms;
      await sleep(ms + 150);
    }
    await sleep(1400);
  }
}
