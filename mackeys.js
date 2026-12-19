/* Клавиши на Mac. Программа написана под Windows: сочетания — с Ctrl (Ctrl+Z, Ctrl+C, Ctrl+щелчок…),
   в настройках они хранятся как «Ctrl+KeyZ». На Mac то же самое делают клавишей ⌘ (Command), поэтому:
   • e.ctrlKey у событий клавиатуры и мыши на Mac — «нажат Ctrl или ⌘»: весь код и все сохранённые сочетания
     работают с ⌘ без переделки (а щипок тачпада, который Chromium шлёт как Ctrl+колёсико, по-прежнему масштабирует);
   • клавиша ⌫ (на Mac она называется delete) вне полей ввода — как Delete: удалить выделенное;
   • MacKeys.label(текст) — подписи «Ctrl+Z», «Ctrl + Shift + Z», «Alt+…» по-маковски: ⌘Z, ⇧⌘Z, ⌥…
     (вызывает i18n.js для всего, что на экране, и renderer.js для списка горячих клавиш).
   Подключается первым скриптом в окнах с клавиатурой (index.html, editor.html). Не Mac — ничего не меняет. */
const MacKeys = (() => {
  const on = /Mac/i.test(navigator.platform || '') || /Macintosh/.test(navigator.userAgent || '');

  if (on) {
    const wrap = (proto) => {
      const d = Object.getOwnPropertyDescriptor(proto, 'ctrlKey');
      if (!d || !d.get) return;
      Object.defineProperty(proto, 'ctrlKey', { configurable: true, enumerable: d.enumerable, get() { return d.get.call(this) || this.metaKey; } });
    };
    wrap(KeyboardEvent.prototype);
    wrap(MouseEvent.prototype); // и колёсико, и указатель — наследники MouseEvent

    const editable = (t) => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
    const dc = Object.getOwnPropertyDescriptor(KeyboardEvent.prototype, 'code');
    if (dc && dc.get) {
      Object.defineProperty(KeyboardEvent.prototype, 'code', {
        configurable: true, enumerable: dc.enumerable,
        get() { const c = dc.get.call(this); return c === 'Backspace' && !editable(this.target) ? 'Delete' : c; },
      });
    }
    const dk = Object.getOwnPropertyDescriptor(KeyboardEvent.prototype, 'key');
    if (dk && dk.get) {
      Object.defineProperty(KeyboardEvent.prototype, 'key', {
        configurable: true, enumerable: dk.enumerable,
        get() { const k = dk.get.call(this); return k === 'Backspace' && !editable(this.target) ? 'Delete' : k; },
      });
    }
    try { document.documentElement.classList.add('mac'); } catch { /* ещё нет документа */ }
  }

  // Имена клавиш — как на клавиатуре Mac
  const NAMES = { Delete: '⌫', Backspace: '⌫', Enter: '↩', Escape: 'esc', Esc: 'esc', Tab: '⇥', Space: 'Пробел', Пробел: 'Пробел' };
  const MOD = /(?:\b(?:Ctrl|Control|Alt|Shift|Cmd)\s*\+\s*)+/g;
  const KEY = /^(F\d{1,2}|Page Up|Page Down|Num \S+|[A-Za-zА-Яа-яЁё]+|\d+|[←→↑↓,.\/\[\]`=\-;'\\]|[^\s])/;

  // «Ctrl + Shift + Z» → «⇧⌘Z»; «Ctrl+щелчок» → «⌘ + щелчок»; «Alt» отдельно → «Option»
  function label(s) {
    if (!on || s == null) return s;
    s = String(s);
    if (!/\b(Ctrl|Control|Alt)\b/.test(s)) return s;
    let out = '';
    let i = 0;
    MOD.lastIndex = 0;
    let m;
    while ((m = MOD.exec(s))) {
      const mods = m[0];
      const rest = s.slice(m.index + mods.length);
      const k = KEY.exec(rest);
      if (!k) continue;
      let key = k[1];
      const word = key.length > 1 && /^[A-Za-zА-Яа-яЁё]+$/.test(key) && !NAMES[key] && !/^F\d+$/.test(key);
      key = NAMES[key] || key;
      const sym = (/\bAlt\b/.test(mods) ? '⌥' : '') + (/\bShift\b/.test(mods) ? '⇧' : '') + (/\b(Ctrl|Control|Cmd)\b/.test(mods) ? '⌘' : '');
      out += s.slice(i, m.index) + sym + (word ? ' + ' : '') + key;
      i = m.index + mods.length + k[1].length;
      MOD.lastIndex = i;
    }
    out += s.slice(i);
    return out.replace(/\bCtrl\b/g, '⌘').replace(/\bAlt\b/g, 'Option');
  }

  return { on, label };
})();
