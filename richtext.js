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
      s = s.replace(/<([biu])><\/\1>/g, '').replace(/<\/([biu])><\1>/g, '');
    } while (s !== prev);
    return s.replace(/\n$/, '');
  }

  // Поле правки: el — элемент с текстом на сцене; onInput(text) — после каждой правки
  function attach(el, { onInput, onEnter, onEsc } = {}) {
    el.contentEditable = 'true';
    el.spellcheck = false;
    el.classList.add('rt-edit');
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

  return { toggleIn, fromDom, attach, focusEnd, state, cmd };
})();
