/* ===== Правка текста прямо на слайде: «Быстрая правка» (quickedit.js) и холст редактора тем (themeeditor.js) =====
   Текст слайда остаётся обычной строкой; выделение — три тега: <b>жирный</b>, <i>курсив</i>, <u>подчёркнутый</u>
   (рисует Scene.richInto, в простой текст — Slides.plain). Ctrl+B / Ctrl+I / Ctrl+U — выделить, Enter — новая строка,
   вставка — только текст (без чужих шрифтов и цветов). Клавиши не уходят программе (пробел не листает слайды). */

const RichText = (() => {
  const TAGS = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u' };
  const BLOCK = /^(DIV|P|LI)$/;

  // Что получилось в поле → строка с тегами
  function fromDom(root) {
    let out = '';
    const walk = (n) => {
      if (n.nodeType === 3) { out += n.data.replace(/ /g, ' '); return; }
      if (n.nodeType !== 1) return;
      const t = n.tagName;
      if (t === 'BR') { out += '\n'; return; }
      if (t === 'SUP') return; // номер стиха и т. п. — не текст
      // Блок (Enter в некоторых случаях даёт <div>) — с новой строки
      if (BLOCK.test(t) && out && !out.endsWith('\n')) out += '\n';
      if (n.dataset && n.dataset.c) { out += `<c=${n.dataset.c}>`; n.childNodes.forEach(walk); out += '</c>'; return; }
      if (n.dataset && n.dataset.s) { out += `<s=${n.dataset.s}>`; n.childNodes.forEach(walk); out += '</s>'; return; }
      let tag = TAGS[t] || '';
      // execCommand иногда ставит стиль вместо тега
      const st = n.style || {};
      const wraps = [];
      if (tag) wraps.push(tag);
      if (!tag && (st.fontWeight === 'bold' || Number(st.fontWeight) >= 600)) wraps.push('b');
      if (!tag && st.fontStyle === 'italic') wraps.push('i');
      if (!tag && /underline/.test(st.textDecoration || st.textDecorationLine || '')) wraps.push('u');
      for (const w of wraps) out += `<${w}>`;
      n.childNodes.forEach(walk);
      for (const w of wraps.slice().reverse()) out += `</${w}>`;
    };
    root.childNodes.forEach(walk);
    return tidy(out);
  }

  // Пустые теги прочь, «</b><b>» склеить, лишний перевод строки в конце (contenteditable держит <br> под курсор) — прочь
  function tidy(s) {
    let prev;
    do {
      prev = s;
      s = s.replace(/<([biu])><\/\1>/g, '').replace(/<\/([biu])><\1>/g, '').replace(/<([cs])=[^<>]+><\/\1>/g, '');
    } while (s !== prev);
    return s.replace(/\n$/, '');
  }

  // Поле правки: el — элемент с текстом на сцене; onInput(text) — после каждой правки
  function attach(el, { onInput, onEnter, onEsc } = {}) {
    el.contentEditable = 'true';
    el.spellcheck = false;
    el.classList.add('rt-edit');
    el._rtFire = () => onInput && onInput(fromDom(el));
    const fire = () => onInput && onInput(fromDom(el));
    const key = (e) => {
      e.stopPropagation(); // горячие клавиши программы молчат, пока печатают
      const k = e.code;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (k === 'KeyB' || k === 'KeyI' || k === 'KeyU')) {
        e.preventDefault();
        document.execCommand('styleWithCSS', false, false);
        document.execCommand({ KeyB: 'bold', KeyI: 'italic', KeyU: 'underline' }[k]);
        fire();
        return;
      }
      if (e.key === 'Escape' && onEsc) { e.preventDefault(); onEsc(); return; }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && onEnter) { e.preventDefault(); onEnter(); return; }
      if (e.key === 'Enter') { e.preventDefault(); document.execCommand('insertLineBreak'); fire(); }
    };
    const paste = (e) => {
      e.preventDefault();
      const t = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
      document.execCommand('insertText', false, t.replace(/\r/g, ''));
    };
    el.addEventListener('keydown', key);
    el.addEventListener('keyup', (e) => e.stopPropagation());
    el.addEventListener('keypress', (e) => e.stopPropagation());
    el.addEventListener('paste', paste);
    el.addEventListener('input', fire);
    return {
      el,
      text: () => fromDom(el),
      detach() {
        el.removeEventListener('keydown', key);
        el.removeEventListener('paste', paste);
        el.removeEventListener('input', fire);
        el.contentEditable = 'false';
        el.classList.remove('rt-edit');
      },
    };
  }

  // Курсор — в конец поля
  function focusEnd(el) {
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }

  // Выделение в поле: какие из Ж/К/Ч включены (для подсветки кнопок)
  function state() {
    try { return { b: document.queryCommandState('bold'), i: document.queryCommandState('italic'), u: document.queryCommandState('underline') }; } catch { return { b: false, i: false, u: false }; }
  }
  function cmd(name) {
    document.execCommand('styleWithCSS', false, false);
    document.execCommand(name);
  }

  /* Ж/К/Ч в обычном поле текста (окно песни): text, выделение a…b → что заменить: { from, to, ins, a, b } или null.
     Без выделения — слово под курсором. Всё выделенное уже такое — снять. Теги закрываются в каждой строке, поэтому слайды
     (пустая строка между ними) друг на друга не влияют; строки skip(line) — обозначения частей — не трогаем */
  function toggleIn(text, a, b, tag, skip = () => false) {
    if (a === b) {
      const word = /[\p{L}\p{N}'’-]/u;
      while (a > 0 && word.test(text[a - 1])) a--;
      while (b < text.length && word.test(text[b])) b++;
      if (a === b) return null;
    }
    // Целые слайды: от пустой строки до пустой строки — выделение могло быть открыто строкой выше
    const before = text.slice(0, a).match(/^[\s\S]*\n[ \t]*\n/);
    const from = before ? before[0].length : 0;
    const end = text.slice(b).search(/\n[ \t]*\n/);
    const to = end < 0 ? text.length : b + end;
    const chars = []; // { c, on: Set-строка, pick, fix }
    let on = '';
    let i = from;
    let lineFix = false;
    const lineAt = (p) => text.slice(p, text.indexOf('\n', p) < 0 ? text.length : text.indexOf('\n', p));
    let start = true;
    while (i < to) {
      if (start) { const l = lineAt(i); lineFix = skip(l); if (!l.trim()) on = ''; start = false; }
      const m = !lineFix && /^<(\/?)([biu])>/i.exec(text.slice(i, i + 4));
      if (m) {
        const t = m[2].toLowerCase();
        on = m[1] ? on.replace(t, '') : on.includes(t) ? on : on + t;
        i += m[0].length;
        continue;
      }
      // Цвет и размер слов — одним куском, как есть
      const cs = !lineFix && /^<(?:\/[cs]|c=#[\da-f]{6}|s=\d+(?:\.\d+)?)>/i.exec(text.slice(i, i + 14));
      if (cs) { chars.push({ c: cs[0], on: '', pick: i >= a && i < b, fix: true }); i += cs[0].length; continue; }
      const c = text[i];
      if (c === '\n') start = true;
      chars.push({ c, on: lineFix || c === '\n' ? '' : on, pick: i >= a && i < b, fix: lineFix || c === '\n' });
      i++;
    }
    const sel = chars.filter((x) => x.pick && !x.fix && x.c.trim());
    if (!sel.length) return null;
    const off = sel.every((x) => x.on.includes(tag));
    for (const x of chars) if (x.pick && !x.fix) x.on = off ? x.on.replace(tag, '') : x.on.includes(tag) ? x.on : x.on + tag;
    let ins = '';
    let open = [];
    let na = -1;
    let nb = 0;
    const setTo = (want) => {
      const keep = open.findIndex((t) => !want.includes(t));
      if (keep >= 0) { for (const t of open.slice(keep).reverse()) ins += `</${t}>`; open = open.slice(0, keep); }
      for (const t of 'biu') if (want.includes(t) && !open.includes(t)) { ins += `<${t}>`; open.push(t); }
    };
    for (const x of chars) {
      setTo(x.on);
      if (x.pick && na < 0) na = from + ins.length;
      ins += x.c;
      if (x.pick) nb = from + ins.length;
    }
    setTo('');
    return { from, to, ins, a: na, b: nb };
  }

  /* ----- Цвет и размер выделенных слов -----
     paint('c', '#ff0000' | null), paint('s', множитель | null): null — как у всего текста. Метки — <span data-c> и <span data-s> */
  const editor = () => { const s = getSelection(); const n = s.rangeCount && s.anchorNode; const e = n && (n.nodeType === 1 ? n : n.parentElement); const el = e && e.closest('.rt-edit'); return el && !s.isCollapsed && el.contains(s.focusNode) ? { el, r: s.getRangeAt(0) } : null; };
  const drop = (n) => { n.replaceWith(...n.childNodes); };
  function wrap(el, r, kind, val) {
    const w = document.createElement('span');
    w.append(r.extractContents());
    r.insertNode(w);
    w.querySelectorAll(`span[data-${kind}]`).forEach(drop);
    // Внутри такого же выделения — выйти из него: оно делится на «до» и «после», остальные теги сохраняются
    for (let up; (up = w.parentElement.closest(`span[data-${kind}]`)) && el.contains(up);) {
      const cut = (start) => { const q = document.createRange(); start(q); q.setEndAfter(up); return q.extractContents(); };
      const tail = cut((q) => q.setStartAfter(w));
      const mid = cut((q) => q.setStartBefore(w));
      const copy = mid.querySelector(`span[data-${kind}]`);
      if (copy) drop(copy);
      up.after(mid, tail);
      if (!up.textContent) up.remove();
    }
    set(w, kind, val);
    return w;
  }
  function set(w, kind, val) {
    if (val == null) { delete w.dataset[kind]; return; }
    w.dataset[kind] = val;
    if (kind === 'c') { w.style.color = val; w.style.webkitTextFillColor = val; } else w.style.fontSize = val + 'em';
  }
  function choose(w) { const s = getSelection(); const r = document.createRange(); r.selectNodeContents(w); s.removeAllRanges(); s.addRange(r); }
  function paint(kind, val) {
    const x = editor();
    if (!x) return null;
    const w = wrap(x.el, x.r, kind, val);
    choose(w);
    x.el._rtFire();
    bar();
    return w;
  }
  const sizeNow = () => { const x = editor(); const n = x && x.r.startContainer; let e = n && (n.nodeType === 1 ? n.childNodes[x.r.startOffset] || n : n); e = e && (e.nodeType === 1 ? e.querySelector('span[data-s]') || e.closest('span[data-s]') : e.parentElement.closest('span[data-s]')); return e ? Number(e.dataset.s) || 1 : 1; };

  // Панелька над выделенными словами: Ж К Ч, цвета, размер
  const COLORS = ['#ffffff', '#000000', '#ffd54a', '#ff9f43', '#ff5a5f', '#ff6fb5', '#a78bfa', '#4da3ff', '#3ecfcf', '#5dd879'];
  let pop = null;
  let busy = false; // открыто окно «Цвета»: правка текста не закончена
  function build() {
    const mk = (cls, text, title, fn) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = cls; b.textContent = text; b.title = title; b.setAttribute('aria-label', title);
      b.addEventListener('click', () => fn(b));
      return b;
    };
    pop = document.createElement('div');
    pop.className = 'ui-pop rt-bar';
    pop.addEventListener('mousedown', (e) => e.preventDefault()); // выделение в тексте не теряется
    const style = (name) => () => { cmd(name); const x = editor(); if (x) x.el._rtFire(); };
    const size = (k) => () => paint('s', Math.round(Math.max(0.3, Math.min(4, sizeNow() * k)) * 100) / 100);
    pop.append(mk('qe-bold', 'Ж', 'Жирный (Ctrl+B)', style('bold')), mk('qe-italic', 'К', 'Курсив (Ctrl+I)', style('italic')), mk('qe-underline', 'Ч', 'Подчёркнутый (Ctrl+U)', style('underline')),
      mk('', 'A−', 'Слова мельче', size(1 / 1.15)), mk('', 'A+', 'Слова крупнее', size(1.15)));
    for (const c of COLORS) { const b = mk('rt-sw', '', 'Цвет слов', () => paint('c', c)); b.style.setProperty('--c', c); pop.append(b); }
    pop.append(mk('', '…', 'Другой цвет', (b) => {
      const w = paint('c', COLORS[2]);
      if (!w || typeof ColorPicker === 'undefined') return;
      const el = w.closest('.rt-edit');
      busy = true;
      ColorPicker.open({ hex: COLORS[2], at: b, onInput: (h) => { set(w, 'c', h); el._rtFire(); }, onClose: () => { busy = false; if (el.isConnected) { el.focus(); choose(w); } } });
    }), mk('', '×', 'Цвет и размер — как у всего текста', () => { paint('c', null); paint('s', null); }));
    document.body.append(pop);
  }
  function bar() {
    const x = editor();
    if (!x) { if (pop && !busy) pop.hidden = true; return; }
    if (!pop) build();
    const host = x.el.closest('dialog[open]') || document.body;
    if (pop.parentNode !== host) host.append(pop);
    pop.hidden = false;
    const r = x.r.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    pop.style.top = (r.top - h - 10 > 8 ? r.top - h - 10 : Math.min(innerHeight - h - 8, r.bottom + 10)) + 'px';
  }
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('selectionchange', () => { if (!busy) bar(); });

  return { toggleIn, fromDom, attach, focusEnd, state, cmd, paint, busy: () => busy };
})();
