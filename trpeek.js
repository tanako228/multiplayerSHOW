/* Предпросмотр перехода при выборе: окошко рядом с меню эффектов по кругу проигрывает тот, что под мышью (или под стрелками),
   теми же кадрами и с той же длительностью, что и на экране (Scene.animSwap / Scene.clear). На выходы ничего не идёт.
   • TrPeek.open() — после showMenu: { show(el, tr, opt), close }; закрывается вместе с меню;
     tr — функция → { type, ms, exit }: спрашивается на каждом круге, поэтому шкалу «Время» можно тянуть на ходу;
     opt.out — показать исчезание (слайд уходит в чёрное), иначе — смену слайда 1 на 2 и обратно;
   • TrPeek.select(sel, ms, common) — обычный <select> эффектов открывает такое же меню с предпросмотром. */
const TrPeek = (() => {
  const W = 240, HOLD = 650;
  // Образцы слайдов — содержимое кадра, а не интерфейс: цвета свои, от темы не зависят
  const LOOKS = ['linear-gradient(135deg, #17406d, #3f8fc4)', 'linear-gradient(135deg, #8a3b1c, #e0a03e)'];

  function open() {
    const menu = ctxMenu;
    if (!menu) return { show() {}, close() {} };
    let box = null, name = null, time = null, stage = null, timer = 0, key = null, get = null, out = false, n = 0;

    const layer = (i) => {
      const el = Object.assign(document.createElement('div'), { className: 'layer trp-l' });
      el.style.background = LOOKS[i];
      el.append(Object.assign(document.createElement('b'), { textContent: i + 1 }));
      return el;
    };
    const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(() => { if (box && box.isConnected) fn(); }, ms); };
    const cur = () => { const t = get(); return { ...t, ms: t.type === 'none' ? 0 : Math.max(0, Number(t.ms) || 0) }; };
    function caption() {
      const t = cur();
      name.textContent = trName(t.type);
      time.textContent = t.ms ? secTxt(t.ms) : '';
    }
    // Чистая сцена на каждый показ: недоигранный прошлый эффект не мешает новому
    function reset() {
      const s = Object.assign(document.createElement('div'), { className: 'mini' });
      s.style.width = W + 'px';
      s.append(layer(n = 0));
      stage.replaceWith(s);
      stage = s;
    }
    function swap() {
      const t = cur();
      const old = [...stage.children], el = layer(n = 1 - n);
      stage.append(el);
      if (t.ms) Scene.animSwap(el, old, t, t.ms); else old.forEach((x) => x.remove());
      later(() => { old.forEach((x) => x.remove()); later(swap, HOLD); }, t.ms + 40);
    }
    function leave() {
      const t = cur();
      Scene.clear(stage, t);
      later(() => { reset(); later(leave, HOLD); }, t.ms + HOLD);
    }
    function close() { clearTimeout(timer); if (box) box.remove(); box = null; key = null; }

    function show(el, tr, opt = {}) {
      if (ctxMenu !== menu) return;
      if (!box) {
        box = Object.assign(document.createElement('div'), { className: 'tpl-peek tr-peek ui-pop' });
        box.setAttribute('aria-hidden', 'true');
        stage = Object.assign(document.createElement('div'), { className: 'mini' });
        const cap = Object.assign(document.createElement('div'), { className: 'trp-cap' });
        name = document.createElement('span');
        time = document.createElement('span');
        cap.append(name, time);
        box.append(stage, cap);
        menu.parentElement.append(box);
        if (box.showPopover && menu.popover) { box.popover = 'manual'; box.showPopover(); } // меню окна — в верхнем слое
      }
      get = tr;
      out = !!opt.out;
      caption();
      const k = (out ? 'out:' : 'in:') + cur().type + ':' + (opt.key || '');
      if (k !== key) { key = k; reset(); later(out ? leave : swap, 220); }
      place(el);
    }
    // Справа от меню, не помещается — слева; по высоте — у пункта, но целиком в окне. offset* — без сжатия меню при раскрытии (motion.js)
    function place(el) {
      const l = parseFloat(menu.style.left) || 0, r = l + menu.offsetWidth;
      const e = el.getBoundingClientRect();
      box.style.left = box.style.top = '0px';
      const b = box.getBoundingClientRect();
      const x = r + 8 + b.width <= window.innerWidth - 6 ? r + 8 : Math.max(6, l - 8 - b.width);
      const y = Math.max(6, Math.min(e.top + e.height / 2 - b.height / 2, window.innerHeight - b.height - 6));
      box.style.left = x - b.left + 'px';
      box.style.top = y - b.top + 'px';
    }
    const prev = menu._onClose;
    menu._onClose = () => { if (prev) prev(); close(); };
    return { show, close };
  }

  // Пункты меню эффектов: list — [[id, название]], tr(id) → { type, ms }; peek() — окошко, открытое после showMenu
  const items = (list, val, tr, peek, fn) => list.map(([v, t]) => ({ label: t, check: v === val, fn: () => fn(v), hover: (el) => peek().show(el, () => tr(v), { key: v }) }));
  // Меню открылось — сразу играет выбранный эффект
  function first(peek, val, tr) {
    const el = ctxMenu && ctxMenu.querySelector('.ctx-chk.on');
    if (!el) return;
    if (ctxMenu.scrollHeight > ctxMenu.clientHeight) ctxMenu.scrollTop = el.offsetTop - ctxMenu.clientHeight / 2;
    peek.show(el, () => tr(val), { key: val });
  }

  // sel — <select> с эффектами; ms() — длительность; common() → { type, ms } — что значит пункт '' («Общий», «Как в программе»)
  function select(sel, ms, common) {
    const tr = (v) => (v ? { type: v, ms: ms() } : common ? common() : { type: 'fade', ms: ms() });
    const tag = 'trp:' + (sel.id || newId());
    const openMenu = () => {
      if (sel.disabled || (menuClosed.tag === tag && Date.now() - menuClosed.t < 350)) return; // повторный щелчок — закрыть
      let peek = null;
      const list = [...sel.options].map((o) => [o.value, o.textContent]);
      showMenu({ anchor: sel.getBoundingClientRect() }, items(list, sel.value, tr, () => peek, (v) => {
        if (!sel.isConnected) return;
        sel.focus({ preventScroll: true });
        if (v === sel.value) return;
        sel.value = v;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }));
      if (!ctxMenu) return;
      ctxMenu.dataset.tag = tag;
      ctxMenu.classList.add('vb-menu', 'vb-compact');
      peek = open();
      first(peek, sel.value, tr);
    };
    sel.addEventListener('mousedown', (e) => { if (e.button) return; e.preventDefault(); sel.focus({ preventScroll: true }); openMenu(); });
    sel.addEventListener('keydown', (e) => {
      if (ctxMenu || !(e.key === 'Enter' || e.key === ' ' || e.key === 'F4' || (e.altKey && /^Arrow(Up|Down)$/.test(e.key)))) return;
      e.preventDefault(); e.stopPropagation();
      openMenu();
    });
    return sel;
  }
  return { open, items, first, select };
})();
