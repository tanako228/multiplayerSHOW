/* ---------- «Быстрое оформление» текста: слайд, выделенные слайды или вся песня ----------
   Маленькое окно поверх ленты (не модальное): шрифт, насыщенность, цвет, регистр, размер, выравнивание, контур, тень.
   Меняется только вид букв — тема и её шаблоны не трогаются.
     slide.fmt, item.fmt = { t: { поле: значение }, r: {…}, l: {…} } — поправки поверх шаблона темы:
       t — текст слайда, стих или карточка точки на карте, r — ссылка Писания в своём окне, l — второй язык в своём окне,
       n — подписи точек на карте, 'o:<id объекта>' — остальные надписи шаблона (название, CCLI, номер, таймер, свой текст);
       поля — пути объекта шаблона (themes.js): size, font, weight, 'tstroke.w', 'tshadow.on', 'tfill.color'…
     Поправка слайда важнее поправки песни. Накладывает их Slides.content → SlideFmt.dress.
     У слайда со своим видом (slide.look) и у своего слайда поправок нет: правится прямо его вид.
   Объекты fmt и look при правке заменяются новыми, а не меняются внутри: на прежние ссылается то, что на экране.
   ЗАЛ (решение владельца, 31.12.2026): правка сама на экран НЕ выводится. Показанный слайд остаётся прежним, в ленте он
   помечен (plStale); новый вид — по щелчку по нему же или на следующем слайде. hold() держит прежний вид и тогда, когда
   слои пересобираются из-за другого (сменили настройку, применили тему: refreshLive). */
const SlideFmt = (() => {
  const KINDS = ['text', 'bible', 'custom', 'map']; // у фото, видео, источников и музыки своего текста нет
  const can = (s) => KINDS.includes(s.k);
  const cp = (x) => JSON.parse(JSON.stringify(x));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const full = (f) => !!f && Object.values(f).some((x) => x && Object.keys(x).length);

  /* ----- Поправки поверх шаблона ----- */
  function get(o, path) { let x = o; for (const k of path.split('.')) { if (x == null) return undefined; x = x[k]; } return x; }
  function put(o, path, v) {
    const ks = path.split('.');
    let x = o;
    for (const k of ks.slice(0, -1)) { if (!x[k] || typeof x[k] !== 'object') x[k] = {}; x = x[k]; }
    x[ks[ks.length - 1]] = v;
    // Размер — потолок: длинный текст по-прежнему уменьшается, чтобы поместиться
    if (path === 'size') { o.max = v; if (o.min > v) o.min = v; if (o.fit === 'grow') o.fit = 'both'; }
    if (path === 'case') o.upper = v === 'upper';
    if (path === 'tfill.color' && o.tfill.type !== 'cut') o.tfill.type = 'color';
  }
  // Надпись видна на этом слайде (пустые поля темы сцена не рисует)
  function seen(o, c, tm) {
    const m = c.meta || {};
    if (o.bind === 'timer' || tm[o.id]) return true;
    switch (o.bind) {
      case 'title': return !!m.title;
      case 'ccli': return !!m.ccli;
      case 'label': return !!m.label;
      case 'number': return !!m.number;
      case 'content2': return !!c.text2;
      case 'content': case 'ref': case 'translation': return false;
      default: return !!String(o.text || '').trim();
    }
  }
  // Какие надписи шаблона что показывают: объект → роль ('t' | 'r' | 'l' | 'o:<id>'); невидимых здесь нет
  function roles(c, t) {
    const out = new Map();
    const tm = (c.meta && c.meta.tm) || {};
    const all = (t.objs || []).filter((o) => o && !o.hidden && o.kind === 'text');
    const rest = () => { for (const o of all) if (!out.has(o) && seen(o, c, tm)) out.set(o, 'o:' + o.id); return out; };
    const objs = all.filter((o) => o.bind !== 'timer' && !tm[o.id]);
    if (c.type === 'text' && Array.isArray(c.verses)) {
      const B = Scene.bibleRoles(c, t);
      for (const o of objs) if (B.get(o)) out.set(o, B.get(o));
      return rest();
    }
    const own = (o) => !o.bind || o.bind === 'static';
    for (const o of objs) {
      if (c.type === 'custom') { if (own(o)) out.set(o, 't'); }
      else if (o.bind === 'content') out.set(o, 't');
      else if (o.bind === 'content2' && c.text2) out.set(o, 'l');
    }
    if (![...out.values()].includes('t')) for (const o of objs) if (own(o) && String(o.text || '').trim()) out.set(o, 't');
    return rest();
  }
  // Старая тема без шаблонов → такой же на вид шаблон; id постоянные — содержимое слайда от показа к показу одинаковое
  function plain(st) {
    const t = Themes.fromStyle(st);
    t.id = 'fmt';
    t.objs.forEach((o, i) => { o.id = 'fmt' + i; });
    if (t.bg.type === 'none' && st.bg !== 'transparent') Object.assign(t.bg, { type: 'color', color: st.bg || '#000000' });
    return t;
  }
  const tplOf = (c) => Scene.pickTpl(c) || plain(c.style || {});
  // Все надписи слайда: [[объект, роль]]
  function textsOf(item, slide) {
    let c = contentOf(item, slide);
    if (c.type === 'map') { // у карты объектов шаблона нет — их заменяет описание её текста (mapview.js)
      return Object.entries(MapView.texts(c)).map(([r, o]) => { for (const [k, v] of Object.entries((c.fmt || {})[r] || {})) put(o, k, v); return [o, r]; });
    }
    let t;
    if (c.type === 'custom' && !slide.look) { t = teMakeLook(item, slide); c = { ...c, elements: [] }; } else if (c.type === 'text' || c.type === 'custom') t = tplOf(c);
    return t ? [...roles(c, t)] : [];
  }
  // Содержимое слайда с поправками песни (a) и слайда (b)
  function dress(c, a, b) {
    if (c && c.type === 'map') { const f = join(a, b, ['t', 'n']); return f ? { ...c, fmt: f } : c; }
    if (!c || c.type !== 'text' || !(full(a) || full(b))) return c;
    const t0 = tplOf(c);
    const R = roles(c, t0);
    const t = { ...t0, objs: (t0.objs || []).map((o) => {
      const f = R.has(o) ? { ...((a || {})[R.get(o)]), ...((b || {})[R.get(o)]) } : {};
      if (!Object.keys(f).length) return o;
      const n = cp(o);
      for (const [k, v] of Object.entries(f)) put(n, k, v);
      return n;
    }) };
    return { ...c, tpl: t.id, style: { ...c.style, tpls: [t], tpl: t.id } };
  }
  function merge(f, role, kv) {
    const out = f ? cp(f) : {};
    out[role] = { ...out[role], ...kv };
    return out;
  }
  function strip(f, role, keys) {
    if (!f || !f[role]) return f;
    const out = cp(f);
    for (const k of keys) delete out[role][k];
    if (!Object.keys(out[role]).length) delete out[role];
    return full(out) ? out : undefined;
  }
  const setF = (o, k, v) => { if (v === undefined || v === null) delete o[k]; else o[k] = v; };
  // Поправки песни (a) и слайда (b) вместе; b важнее
  function join(a, b, keys = Object.keys({ ...a, ...b })) {
    const out = {};
    for (const r of keys) { const x = { ...((a || {})[r]), ...((b || {})[r]) }; if (Object.keys(x).length) out[r] = x; }
    return full(out) ? cp(out) : null;
  }
  // Для «Копировать оформление» (looks.js)
  const both = (item, slide) => join(item.fmt, slide.fmt);

  /* ----- Правка: list — [{ item, slide }], how — { поле: значение } или функция(объект) → такие же поля ----- */
  const ownLook = (s) => !!s.look || s.k === 'custom';
  function lookPut(item, slide, role, how) {
    const look = cp(slide.look || teMakeLook(item, slide)); // у своего слайда блоки становятся объектами вида, как в редакторе тем
    const c = Slides.content({ ...slide, look, elements: [] }, styleFor(Slides.themeKind(slide), item, slide));
    let n = 0;
    for (const [o, r] of roles(c, look)) if (r === role) { for (const [k, v] of Object.entries(typeof how === 'function' ? how(o) : how)) put(o, k, v); n++; }
    if (!n) return;
    slide.look = look;
    if (slide.k === 'custom') slide.elements = [];
  }
  // Первая надпись этой роли, как она выглядит сейчас
  function shownObj(item, slide, role) {
    const x = textsOf(item, slide).find(([, r]) => r === role);
    return x ? x[0] : null;
  }
  function edit(list, role, how, whole) {
    hold(list);
    const soft = list.filter((x) => !ownLook(x.slide)).map((x) => {
      if (typeof how !== 'function') return { ...x, kv: how };
      const o = shownObj(x.item, x.slide, role);
      return { ...x, kv: o ? how(o) : null };
    }).filter((x) => x.kv);
    for (const x of list) if (ownLook(x.slide)) lookPut(x.item, x.slide, role, how);
    for (const item of new Set(list.map((x) => x.item))) {
      const mine = soft.filter((x) => x.item === item);
      // Вся песня и всем одно и то же — поправка у песни: новые слайды тоже будут такими
      if (whole && (mine.length ? mine.every((x) => same(x.kv, mine[0].kv)) : typeof how !== 'function')) {
        const kv = mine.length ? mine[0].kv : how;
        item.fmt = merge(item.fmt, role, kv);
        for (const x of mine) setF(x.slide, 'fmt', strip(x.slide.fmt, role, Object.keys(kv)));
      } else for (const x of mine) x.slide.fmt = merge(x.slide.fmt, role, x.kv);
    }
  }
  function reset(list, whole) {
    hold(list);
    for (const x of list) { delete x.slide.fmt; if (whole) delete x.item.fmt; }
  }

  /* ----- Зал: показанное остаётся прежним, пока слайд не покажут снова ----- */
  const HELD = ['fmt', 'look', 'elements'];
  function hold(list) {
    for (const e of Object.values(layerOn)) {
      const x = e.content && e.content.sid && list.find((y) => y.slide.id === e.content.sid);
      if (!x || !e.build || e.build._orig) continue;
      const { item, slide } = x;
      const orig = e.build;
      const was = [item.fmt, ...HELD.map((k) => slide[k])];
      const put4 = (v) => { setF(item, 'fmt', v[0]); HELD.forEach((k, i) => setF(slide, k, v[i + 1])); };
      e.build = () => {
        const now = [item.fmt, ...HELD.map((k) => slide[k])];
        put4(was);
        try { return orig(); } finally { put4(now); }
      };
      e.build._orig = orig;
    }
  }
  // Слайду выбрали другую тему — это показывается сразу, прежний вид больше не держим
  function release(ids) {
    for (const e of Object.values(layerOn)) if (e.build && e.build._orig && e.content && ids.includes(e.content.sid)) e.build = e.build._orig;
  }
  // На экране прежний вид показанного слайда — пометить его в ленте
  function markStale() {
    if (!plShown) return;
    const e = entryByKey(plShown.key, keyView(plShown.view));
    const s = e && e.item.slides.find((x) => x.id === plShown.sid);
    if (!s || s.k === 'audio') return;
    plStale = slideOnScreen(plShown.key, plShown.sid, plShown.view) ? null : plShown;
  }

  /* ----- Окно ----- */
  let ui = null;       // { pop, … } — окно открыто
  let whole = false;   // «Вся песня»
  let pin = null;      // открыли у пунктов «Содержания»: [item] — пока не выделят слайды
  let pinSel = '';
  let role = 't';
  let asked = null;    // только что заданный размер — пока миниатюры не перерисовались, мерить нечего
  let feedT = 0;
  let measT = 0;
  const selSig = () => sel.map((x) => x.key + '/' + x.sid).join();
  const picked = () => selectedSlides().filter((x) => KINDS.includes(x.slide.k));
  function targets() {
    if (pin && selSig() !== pinSel) pin = null;
    const items = pin || (whole ? [...new Set(picked().map((x) => x.item))] : null);
    if (!items) return picked();
    return items.map((i) => lib.items[i.id]).filter(Boolean).flatMap((item) => item.slides.filter((s) => KINDS.includes(s.k)).map((slide) => ({ item, slide })));
  }
  const isWhole = () => whole || !!pin;

  // Какого размера текст на самом деле (уменьшен, чтобы поместиться): самый крупный на видимых миниатюрах
  function measured(list) {
    let best = 0;
    for (const x of list) {
      const pic = document.querySelector(`#svcFeed .sl[data-sid="${x.slide.id}"] .pic`);
      if (x.slide.k === 'map') { // карточка точки ужимается множителем --k (mapview.js)
        const b = role === 't' && pic && pic.querySelector('.mv-card.on > .mv-txt, .mv-panel.on');
        const k = b ? parseFloat(b.style.getPropertyValue('--k')) : 0;
        if (k) best = Math.max(best, k * MapView.headSize(contentOf(x.item, x.slide)));
        continue;
      }
      const box = pic && pic.querySelector('.layer.themed');
      if (!box) continue;
      const c = contentOf(x.item, x.slide);
      for (const [o, r] of roles(c, tplOf(c))) {
        if (r !== role) continue;
        const tx = box.querySelector(`.ob[data-oid="${CSS.escape(o.id || '')}"] .tx`);
        const v = tx && /cqh$/.test(tx.style.fontSize) ? parseFloat(tx.style.fontSize) : 0;
        if (v > best) best = v;
      }
    }
    return best;
  }

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const round = (v, step) => { const k = step < 0.1 ? 100 : 10; return Math.round(v * k) / k; };

  function change(how) {
    const list = targets();
    if (!list.length) return;
    edit(list, role, how, isWhole());
    after();
  }
  function after() {
    markStale();
    saveLib();
    clearTimeout(feedT);
    feedT = setTimeout(() => { renderFeed(); }, 60); // тянут цвет или держат «+» — лента не чаще
    clearTimeout(measT);
    measT = setTimeout(() => { asked = null; paint(); }, 450);
    paint();
  }

  // Число: − поле +; стрелки ↑ ↓ и колёсико в поле; «+» можно держать
  function num(key, o) {
    const box = el('span', 'fm-num');
    const inp = Object.assign(el('input'), { type: 'text', inputMode: 'decimal', title: o.title });
    inp.setAttribute('aria-label', o.title);
    const k = o.k || 1;
    const clamp = (v) => Math.max(o.min, Math.min(o.max, round(v, o.step)));
    const by = (d) => {
      if (box._off) return;
      // Одно значение на всех — от того, что видно в поле; у слайдов разные — каждому на шаг от своего
      if (box._cur != null) { const v = clamp(box._cur + d * o.step); if (o.onAsk) o.onAsk(v); change({ [key]: v / k }); }
      else change((x) => ({ [key]: clamp((Number(get(x, key)) || 0) * k + d * o.step) / k }));
    };
    const btn = (t, d, tip) => {
      const b = el('button', null, t);
      b.title = tip;
      b.tabIndex = -1;
      let t1 = 0;
      const stop = () => { clearTimeout(t1); clearInterval(t1); removeEventListener('pointerup', stop); removeEventListener('blur', stop); };
      b.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        e.preventDefault();
        inp.blur();
        by(d);
        addEventListener('pointerup', stop);
        addEventListener('blur', stop);
        t1 = setTimeout(() => { t1 = setInterval(() => by(d), 90); }, 400);
      });
      return b;
    };
    inp.addEventListener('focus', () => inp.select());
    inp.addEventListener('change', () => {
      const v = parseFloat(inp.value.replace(',', '.'));
      if (Number.isFinite(v)) { const c = clamp(v); if (o.onAsk) o.onAsk(c); change({ [key]: c / k }); } else paint();
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); by(e.key === 'ArrowUp' ? 1 : -1); inp.select(); }
      if (e.key === 'Enter') inp.blur();
    });
    inp.addEventListener('wheel', (e) => { if (document.activeElement !== inp) return; e.preventDefault(); by(e.deltaY < 0 ? 1 : -1); }, { passive: false });
    box.append(btn('−', -1, 'Меньше'), inp, btn('+', 1, 'Больше'));
    box.paint = (v, off) => {
      box._cur = v == null ? null : v * k;
      box._off = off;
      const s = v == null ? '' : String(round(v * k, o.step));
      if (inp.value !== s) inp.value = s;
      inp.placeholder = '—';
      box.classList.toggle('off', !!off);
      box.querySelectorAll('input, button').forEach((x) => { x.disabled = !!off; });
    };
    return box;
  }
  function seg(opts, pick) {
    const box = el('span', 'te-seg fm-seg');
    for (const [v, t, tip] of opts) {
      const b = el('button');
      if (String(t).startsWith('glyph:')) b.innerHTML = teGlyph(t.slice(6)); else b.textContent = t;
      if (tip) { b.title = tip; b.setAttribute('aria-label', tip); }
      b.addEventListener('click', () => pick(v));
      box.append(b);
    }
    box.paint = (v) => [...box.children].filter((x) => x.tagName === 'BUTTON').forEach((b, i) => b.setAttribute('aria-pressed', String(opts[i][0] === v)));
    if (window.Glide) Glide.seg(box);
    return box;
  }
  function color(path, tip) {
    const base = path.replace(/\.color$/, '');
    const f = ColorPicker.field('#ffffff', 1, (hex, op) => change({ [path]: hex, ...(op != null ? { [base + '.op']: Math.round(op * 100) / 100 } : {}) }));
    f.setAttribute('aria-label', tip);
    f.classList.add('fm-color');
    f.paint = (hex, op, off) => { f.set(hex || '#ffffff', op == null ? 1 : op); f.classList.toggle('mixed', hex == null); f.disabled = !!off; };
    return f;
  }
  const cell = (label, ...x) => { const c = el('label', 'fm-cell'); c.append(...x, el('small', null, label)); return c; };
  const row = (...x) => { const r = el('div', 'fm-row'); r.append(...x); return r; };

  const ORDER = 'trlno';
  const ROLE = { t: 'Текст', r: 'Ссылка', l: 'Второй язык', n: 'Подписи' };
  // Имя остальных надписей: у своего текста — как объект назван в теме
  const otherName = (o) => ({ title: 'Название', ccli: 'CCLI и авторы', label: 'Подпись слайда', number: 'Номер песни', timer: 'Таймер' })[o.bind] || o.name || 'Надпись';
  const WEIGHTS = [[100, 'Сверхтонкий'], [200, 'Очень тонкий'], [300, 'Тонкий'], [400, 'Обычный'], [500, 'Средний'], [600, 'Полужирный'], [700, 'Жирный'], [800, 'Очень жирный'], [900, 'Чёрный']];
  function build() {
    const pop = el('div', 'ui-pop fm-pop');
    pop.id = 'fmtPop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Быстрое оформление');
    const head = el('div', 'dlg-head');
    const h2 = el('h2', null, 'Быстрое оформление');
    const x = el('button', 'dlg-x', '×');
    x.title = 'Закрыть (Esc)';
    x.addEventListener('click', close);
    head.append(h2, x);
    const body = el('div', 'fm-body');

    const scope = seg([[false, 'Слайд'], [true, 'Вся песня']], (v) => {
      if (v) whole = true;
      else { whole = false; pin = null; }
      paint();
    });
    const roleBox = el('div', 'fm-role');

    const font = el('button', 'te-fontbtn');
    font.title = 'Шрифт: свои, основные и все шрифты Windows';
    font.addEventListener('click', () => teFontPicker(font, font._cur || '', (f) => change({ font: f })));
    const weight = el('select');
    weight.title = 'Насыщенность';
    weight.append(Object.assign(el('option', null, '—'), { value: '', hidden: true }));
    for (const [v, t] of WEIGHTS) weight.append(Object.assign(el('option', null, t), { value: v }));
    weight.addEventListener('change', () => { if (weight.value) change({ weight: Number(weight.value) }); weight.blur(); });
    const fill = color('tfill.color', 'Цвет текста');
    const caps = seg([['', 'Аа', 'Как написано'], ['upper', 'АА', 'ВСЕ ЗАГЛАВНЫЕ']], (v) => change({ case: v }));
    const size = num('size', { title: 'Размер, % высоты экрана', step: 0.5, min: 0.5, max: 60, onAsk: (v) => { asked = v; } });
    const align = seg([['left', 'glyph:left', 'Слева'], ['center', 'glyph:center', 'По центру'], ['right', 'glyph:right', 'Справа'], ['justify', 'glyph:justify', 'По ширине']], (v) => change({ align: v }));
    const valign = seg([['top', 'glyph:top', 'Сверху'], ['middle', 'glyph:middle', 'По центру'], ['bottom', 'glyph:bottom', 'Снизу']], (v) => change({ valign: v }));

    const onoff = (fn) => seg([[true, 'Вкл.'], [false, 'Выкл.']], fn);
    const stOn = onoff((v) => change((o) => ({ 'tstroke.w': v ? get(o, 'tstroke.w') || 0.28 : 0 })));
    const stW = num('tstroke.w', { title: 'Толщина контура, % высоты экрана', step: 0.05, min: 0, max: 3 });
    const stC = color('tstroke.color', 'Цвет контура');
    const shOn = onoff((v) => change({ 'tshadow.on': v }));
    const shB = num('tshadow.blur', { title: 'Размытие тени, % высоты экрана', step: 0.1, min: 0, max: 10 });
    const shO = num('tshadow.op', { title: 'Непрозрачность тени, %', k: 100, step: 5, min: 0, max: 100 });
    const shC = color('tshadow.color', 'Цвет тени');
    const shA = num('tshadow.angle', { title: 'Угол тени, градусы: 90 — вниз', step: 15, min: 0, max: 360 });
    const shD = num('tshadow.dist', { title: 'Смещение тени, % высоты экрана', step: 0.05, min: 0, max: 10 });

    const hint = el('p', 'fm-hint');
    hint.setAttribute('role', 'status');
    const form = el('div', 'fm-form');
    form.append(
      font,
      row(weight, fill),
      row(cell('Капитализация', caps), cell('Размер, %', size)),
      align, valign,
      row(el('b', null, 'Контур букв'), stOn),
      row(cell('Толщина', stW), cell('Цвет', stC)),
      row(el('b', null, 'Тень'), shOn),
      row(cell('Размытие', shB), cell('Плотность', shO), cell('Цвет', shC)),
      row(cell('Угол', shA), cell('Смещение', shD)),
    );
    body.append(scope, roleBox, form, hint);
    const foot = el('div', 'dlg-foot');
    const rs = el('button', null, 'Как в теме');
    rs.dataset.icon = 'undo';
    rs.addEventListener('click', () => { asked = null; reset(targets(), isWhole()); after(); });
    foot.append(rs);
    pop.append(head, body, foot);

    head.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('button')) return;
      e.preventDefault();
      const r = pop.getBoundingClientRect();
      const dx = e.clientX - r.left, dy = e.clientY - r.top;
      const mv = (m) => place(m.clientX - dx, m.clientY - dy);
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); ui.at = [pop.offsetLeft, pop.offsetTop]; try { localStorage.setItem('cp.fmtPos', JSON.stringify(ui.at)); } catch { /* нет */ } };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    // Esc — только из самого окна: в остальной программе Esc работает как обычно. Пробел и Enter на кнопке окна слайды не листают
    pop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if ((e.key === ' ' || e.key === 'Enter') && !e.ctrlKey && !e.altKey) e.stopPropagation();
    });
    document.body.append(pop);
    Icons.apply(pop);
    ui = { pop, h2, scope, roleBox, form, font, weight, fill, caps, size, align, valign, stOn, stW, stC, shOn, shB, shO, shC, shA, shD, hint, rs, roles: '' };
  }
  // Где окно поставили, там и держим: программа стала меньше — окно сдвигается внутрь, стала прежней — возвращается
  function place(x, y) {
    const { pop } = ui;
    ui.at = [x, y];
    pop.style.left = Math.max(6, Math.min(x, innerWidth - pop.offsetWidth - 6)) + 'px';
    pop.style.top = Math.max(6, Math.min(y, innerHeight - pop.offsetHeight - 6)) + 'px';
  }

  // Значения полей — из выделенных слайдов; у слайдов разное — поле пустое
  function paint() {
    if (!ui) return;
    if (tab !== 'service') { close(); return; }
    const list = targets();
    const objs = [];
    const have = new Set();
    for (const x of list) {
      for (const [o, r] of textsOf(x.item, x.slide)) { have.add(r); objs.push([o, r]); }
    }
    const rs = [...have].sort((a, b) => ORDER.indexOf(a.slice(0, 1)) - ORDER.indexOf(b.slice(0, 1)));
    if (list.length && !have.has(role)) role = rs[0] || 't';
    const mine = objs.filter((x) => x[1] === role).map((x) => x[0]);
    const val = (path, d) => {
      if (!mine.length) return null;
      const v = mine.map((o) => { const y = get(o, path); return y == null ? d : y; });
      return v.every((y) => y === v[0]) ? v[0] : null;
    };
    const off = !mine.length;

    // Что меняем
    const items = [...new Set(list.map((x) => x.item))];
    const n = pin ? 0 : picked().length;
    const song = items.length ? items.every((i) => i.song) : true;
    const [bSel, bAll] = [...ui.scope.children].filter((b) => b.tagName === 'BUTTON');
    bSel.textContent = n > 1 ? `Слайды: ${n}` : 'Слайд';
    bAll.textContent = items.length > 1 ? `Целиком: ${items.length}` : song ? 'Вся песня' : 'Все слайды';
    bSel.title = 'Только выделенные слайды. Несколько — Ctrl или Shift+щелчок в ленте';
    bAll.title = 'Все слайды, и те, что добавите потом';
    ui.scope.paint(isWhole());
    const nameOf = (r) => (r[0] === 'o' ? otherName(objs.find((x) => x[1] === r)[0]) : r === 't' && objs.every((x) => x[0].map) ? 'Карточка' : ROLE[r]);
    const sig = rs.length > 1 ? rs.map((r) => r + nameOf(r)).join() : '';
    if (ui.roles !== sig) {
      ui.roles = sig;
      ui.roleBox.replaceChildren();
      if (sig) {
        const pick = (v) => { role = v; asked = null; paint(); };
        if (rs.length < 4 && !rs.some((r) => r[0] === 'o')) ui.roleSeg = seg(rs.map((r) => [r, nameOf(r)]), pick);
        else { // надписей много или у них свои имена — списком
          const s = el('select');
          s.title = 'Какой текст менять';
          s.setAttribute('aria-label', s.title);
          for (const r of rs) s.append(Object.assign(el('option', null, nameOf(r)), { value: r }));
          s.addEventListener('change', () => { pick(s.value); s.blur(); });
          s.paint = (v) => { s.value = v; };
          ui.roleSeg = s;
        }
        ui.roleBox.append(ui.roleSeg);
      }
    }
    if (sig) ui.roleSeg.paint(role);

    ui.form.inert = off;
    ui.form.classList.toggle('off', off);
    const f = val('font', 'segoe');
    ui.font._cur = f;
    ui.font.textContent = f == null ? 'Гарнитура' : teFontName(f);
    ui.font.style.fontFamily = f == null ? '' : Scene.family(f);
    const w = val('weight', 500);
    ui.weight.value = w == null ? '' : String(w);
    const cut = mine.some((o) => o.tfill && o.tfill.type === 'gradient');
    ui.fill.paint(cut ? null : val('tfill.color', '#ffffff'), val('tfill.op', 1));
    ui.caps.paint(val('case', ''));
    ui.align.paint(val('align', 'center'));
    // У карты текст стоит в своей карточке и у точек — сверху и снизу его не ставят
    ui.valign.hidden = !off && mine.every((o) => o.map);
    ui.align.hidden = !off && role === 'n';
    ui.valign.paint(val('valign', 'middle'));

    // Размер: сколько на самом деле помещается
    const set = val('size', 7);
    const real = asked != null || off ? 0 : measured(list);
    const cap = set != null && real > 0 && real < set * 0.97;
    ui.size.paint(asked != null ? asked : cap ? round(real, 0.5) : set);

    const sw = val('tstroke.w', 0);
    const st = mine.some((o) => get(o, 'tstroke.w') > 0);
    ui.stOn.paint(mine.every((o) => get(o, 'tstroke.w') > 0) ? true : st ? null : false);
    ui.stW.paint(sw, !st);
    ui.stC.paint(val('tstroke.color', '#000000'), val('tstroke.op', 1), !st);
    const sh = val('tshadow.on', false);
    const shOff = sh === false;
    ui.shOn.paint(sh);
    ui.shB.paint(val('tshadow.blur', 0), shOff);
    ui.shO.paint(val('tshadow.op', 1), shOff);
    ui.shC.paint(val('tshadow.color', '#000000'), val('tshadow.op', 1), shOff);
    ui.shA.paint(val('tshadow.angle', 90), shOff);
    ui.shD.paint(val('tshadow.dist', 0), shOff);

    const has = list.some((x) => full(x.slide.fmt) || (isWhole() && full(x.item.fmt)));
    ui.rs.disabled = !has;
    ui.rs.title = has ? 'Убрать быстрые правки: шрифт, размер и цвета — снова из темы' : 'Быстрых правок здесь нет';
    const stale = !!plShown && plStale === plShown && list.some((x) => x.slide.id === plShown.sid);
    const says = off ? [list.length ? 'На этих слайдах нет текста, который можно оформить' : 'Выделите слайд с текстом'] : [
      cap && 'Крупнее текст не поместится на слайд',
      stale && 'В зале пока прежний вид. Новый появится, когда щёлкнете этот слайд ещё раз или перейдёте на другой'].filter(Boolean);
    if (ui.says !== says.join()) { ui.says = says.join(); ui.hint.replaceChildren(...says.map((t) => el('span', null, t))); }
    ui.hint.hidden = !says.length;
    if (ui.at) place(...ui.at);
  }

  // at — { x, y } у мыши; items — пункты «Содержания» (вся песня)
  function open(at, items) {
    if (tab !== 'service') setTab('service');
    pin = items && items.length ? items : null;
    pinSel = selSig();
    if (!pin) whole = false;
    asked = null;
    if (!ui) build();
    paint();
    if (!ui) return;
    let pos = null;
    try { pos = JSON.parse(localStorage.getItem('cp.fmtPos') || 'null'); } catch { /* нет */ }
    if (Array.isArray(pos)) place(+pos[0] || 0, +pos[1] || 0);
    else { const r = $('svcFeed').getBoundingClientRect(); place(at ? at.x + 12 : r.right - ui.pop.offsetWidth - 16, at ? at.y + 12 : r.top + 16); }
    clearTimeout(measT);
    measT = setTimeout(paint, 300);
  }
  function close() {
    if (!ui) return;
    if (document.activeElement && ui.pop.contains(document.activeElement)) document.activeElement.blur(); // набранное число — в слайд
    if (!ui) return;
    clearTimeout(measT);
    ui.pop.remove();
    ui = null;
    pin = null;
    asked = null;
  }
  const toggle = () => { if (ui) close(); else open(); };
  // Выделили другой слайд, показали, отменили (playlist.js: updatePlaylistLive)
  let syncT = 0;
  function sync() {
    if (!ui || syncT) return;
    syncT = requestAnimationFrame(() => { syncT = 0; paint(); });
  }
  addEventListener('resize', () => { if (ui && ui.at) place(...ui.at); });

  return { can, dress, roles, edit, reset, both, full, hold, release, markStale, open, close, toggle, sync };
})();
