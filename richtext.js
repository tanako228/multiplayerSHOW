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

  return { fromDom, attach, focusEnd, state, cmd };
})();
