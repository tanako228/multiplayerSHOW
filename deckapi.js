/* ---------- Пульт кнопок: раскладка и нажатия (приложение для планшета — папка deck/, адрес /deck/) ----------
   Раскладка одна на компьютер — settings.deck = { rev, pages: [страница] }, поэтому у всех планшетов одинаковые кнопки:
     страница: { id, name, icon, cols, rows, auto, keys: { 'ряд-столбец': кнопка } }
       auto — 'macros' | 'timers' | 'plates': кнопки делает сам пульт из состояния программы, keys не нужны
     кнопка: { kind: 'btn' | 'page' | 'slider' | 'live' | 'now', label, icon, color, page, to, steps: [шаг], hold: [шаг] }
     шаг: { a — команда каталога (cmdcat.js), x — параметры, wait — секунд до следующего шага }
   Планшет шлёт только «нажата кнопка» (deck.press) — шаги выполняет программа: связь пропала посреди цепочки — она дойдёт до конца.
   Править можно с планшета и на этом компьютере (Настройки → Внешние устройства → «Открыть пульт здесь»). */
const Deck = (() => {
  const AUTO = ['macros', 'timers', 'plates'];
  const KINDS = ['btn', 'page', 'slider', 'live', 'now'];
  const MAX_PAGES = 40;
  const MAX_STEPS = 12;
  const clampN = (v, a, b, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
  const str = (v, n) => String(v == null ? '' : v).slice(0, n);
  const iconOk = (v) => (/^[\w-]{1,30}(:[a-z]{1,12})?$/.test(String(v || '')) ? String(v) : '');

  // Знаки библиотеки (iconlib.js) для кнопок, у которых владелец свой не выбрал
  const ICO = { next: 'arrowRight:blue', prev: 'arrowLeft:blue', 'item.next': 'ff:sky', 'item.prev': 'rew:sky', goto: 'numbers', clear: 'clear:red', freeze: 'snow:sky', hall: 'projector:green', stage: 'monitors:teal',
    'bible.next': 'arrowDown:gold', 'bible.prev': 'arrowUp:gold', 'bible.ref': 'bibleOpen', 'key.trNext': 'translate', 'key.trPrev': 'translate', 'key.voiceToggle': 'megaphone', 'key.voiceShow': 'verse',
    'music.play': 'play:green', 'music.stop': 'stop:red', 'music.next': 'next:blue', 'music.prev': 'prev:blue', 'music.vol': 'volUp', 'music.mute': 'mute', 'video.play': 'film', 'video.stop': 'stop:red', 'video.vol': 'volUp', 'video.mute': 'mute',
    timer: 'stopwatch', msg: 'chat', plate: 'lowerThird', macro: 'bolt', event: 'broadcast', 'macro.stop': 'stop:red', 'act.showItem': 'slidesI', 'act.openSong': 'note', 'act.media': 'gallery', 'act.live': 'camcorder', 'act.http': 'link',
    'act.volume': 'sliders', 'act.layerSet': 'layersI', 'act.output': 'projector', 'act.screenShow': 'monitors', 'act.stageLayout': 'pip', 'act.theme': 'wand', 'act.bibleTr': 'translate', 'act.timer': 'stopwatch' };
  const icoOf = (s) => {
    if (s.a === 'macro') { const m = (lib.macros || []).find((y) => y.id === s.x.id); if (m && iconOk(m.icon)) return m.icon; }
    return s.a.endsWith('.vol') && Number(s.x.d) < 0 ? 'volDown' : ICO[s.a] || '';
  };

  const b = (a, x, more) => ({ kind: 'btn', steps: [{ a, x: x || {} }], ...(more || {}) });
  const grid = (cols, list) => Object.fromEntries(list.map((k, i) => [`${Math.floor(i / cols)}-${i % cols}`, k]).filter(([, k]) => k));
  // Готовая раскладка — чтобы пульт работал сразу; дальше её меняют как угодно
  function defaults() {
    return [
      { id: 'main', name: ctlT('Показ'), icon: 'monitor', cols: 5, rows: 3, keys: grid(5, [
        b('prev'), b('next'), { kind: 'live' }, { kind: 'now' }, b('clear', { what: 'all' }, { color: 'red' }),
        b('item.prev'), b('item.next'), b('freeze', { on: 'toggle' }), b('hall', { on: 'toggle' }), b('stage', { on: 'toggle' }),
        b('clear', { what: 'pres' }), b('clear', { what: 'media' }), b('clear', { what: 'lower' }), b('msg', { text: '' }, { label: ctlT('Убрать сообщение') })]) },
      { id: 'bible', name: ctlT('Библия'), icon: 'bibleOpen', cols: 4, rows: 2, keys: grid(4, [
        b('bible.prev'), b('bible.next'), { kind: 'now' }, b('clear', { what: 'pres' }),
        b('key.trPrev'), b('key.trNext'), b('key.voiceToggle'), b('key.voiceShow')]) },
      { id: 'music', name: ctlT('Музыка'), icon: 'note', cols: 4, rows: 2, keys: grid(4, [
        b('music.prev'), b('music.play'), b('music.next'), { kind: 'slider', to: 'music' },
        b('music.stop'), b('music.mute', { on: 'toggle' }), b('video.play'), { kind: 'slider', to: 'video' }]) },
      { id: 'macros', name: ctlT('Макросы'), icon: '', cols: 5, rows: 3, auto: 'macros', keys: {} },
      { id: 'timers', name: ctlT('Таймеры'), icon: '', cols: 4, rows: 2, auto: 'timers', keys: {} },
    ];
  }

  const normStep = (s) => {
    if (!s || typeof s !== 'object') return null;
    const a = str(s.a, 48);
    if (!/^[a-z][a-zA-Z0-9.]*$/.test(a)) return null;
    const x = {};
    for (const [k, v] of Object.entries(s.x && typeof s.x === 'object' ? s.x : {}).slice(0, 20)) if (['string', 'number', 'boolean'].includes(typeof v)) x[str(k, 30)] = typeof v === 'string' ? v.slice(0, 2000) : v;
    const wait = Math.max(0, Math.min(600, Number(s.wait) || 0));
    return wait ? { a, x, wait } : { a, x };
  };
  const steps = (l) => (Array.isArray(l) ? l : []).slice(0, MAX_STEPS).map(normStep).filter(Boolean);
  function normKey(k) {
    if (!k || typeof k !== 'object') return null;
    const o = { kind: KINDS.includes(k.kind) ? k.kind : 'btn' };
    if (k.label) o.label = str(k.label, 80);
    if (iconOk(k.icon)) o.icon = k.icon;
    if (/^[a-z]{1,12}$/.test(String(k.color || ''))) o.color = k.color;
    if (o.kind === 'page') o.page = str(k.page, 40);
    if (o.kind === 'slider') o.to = k.to === 'video' ? 'video' : 'music';
    if (o.kind === 'btn' || o.kind === 'live' || o.kind === 'now') { o.steps = steps(k.steps); if (steps(k.hold).length) o.hold = steps(k.hold); }
    return o;
  }
  function normPage(p) {
    if (!p || typeof p !== 'object') return null;
    const o = { id: /^[\w-]{1,40}$/.test(String(p.id || '')) ? String(p.id) : newId(), name: str(p.name, 60).trim() || ctlT('Страница'), icon: iconOk(p.icon), cols: clampN(p.cols, 1, 12, 5), rows: clampN(p.rows, 1, 10, 3), keys: {} };
    if (AUTO.includes(p.auto)) o.auto = p.auto;
    for (const [pos, k] of Object.entries(p.keys && typeof p.keys === 'object' ? p.keys : {}).slice(0, 200)) { if (!/^\d{1,2}-\d{1,2}$/.test(pos)) continue; const n = normKey(k); if (n) o.keys[pos] = n; }
    return o;
  }

  function data() {
    const d = settings.deck;
    if (!d || !Array.isArray(d.pages) || !d.pages.length) {
      const pages = defaults();
      settings.deck = { rev: ((d && d.rev) || 0) + 1, pages: pages.map(normPage) };
      saveSettings();
    }
    return settings.deck;
  }
  const rev = () => (settings.deck && settings.deck.rev) || 0;
  function changed() { settings.deck.rev = rev() + 1; saveSettings(); return { ok: true, rev: rev() }; }

  // Планшету — с подписями и значками, которых владелец не задал (на языке программы)
  function pay() {
    const pages = data().pages.map((p) => ({ ...p, keys: Object.fromEntries(Object.entries(p.keys).map(([pos, k]) => {
      const s = (k.steps || [])[0];
      const d = s && CmdCat.def(s.a);
      return [pos, s ? { ...k, auto: d ? CmdCat.label(s.a, s.x) : ctlT('Команды больше нет'), autoIcon: icoOf(s), autoTile: (d && d.icon) || '' } : k];
    })) }));
    // Названия значков и цветов — на языке программы (iconlib.js знает только русские)
    const names = I18n.lang === 'ru' ? null : Object.fromEntries([...IconLib.GROUPS.flatMap(([, , l]) => l.map(([, n]) => n)), ...Object.values(IconLib.COLORS).map((c) => c[2])].map((n) => [n, ctlT(n)]).filter(([a, z]) => a !== z));
    return { rev: rev(), pages, theme: theme(), lang: I18n.lang, names };
  }
  // Цвета темы программы: пульт выглядит так же
  function theme() {
    const cs = getComputedStyle(document.documentElement);
    const out = {};
    for (const n of ['--ink', '--panel', '--field', '--field-solid', '--line', '--text', '--muted', '--live', '--live-ink', '--warn']) { const v = cs.getPropertyValue(n).trim(); if (v && v.length < 120 && !/url|;|[{}]/i.test(v)) out[n] = v; }
    return out;
  }

  // Шаги по очереди; ошибку первого — планшету сразу, дальнейших — оператору
  async function runSteps(list) {
    if (!list.length) return { err: ctlT('У кнопки нет команды') };
    const one = async (s) => { try { return (await ctlDo(s.a, { ...s.x })) || { ok: true }; } catch (e) { return { err: (e && e.message) || ctlT('Ошибка в программе') }; } };
    const first = await one(list[0]);
    if (first.err || list.length < 2) return first.err ? { err: ctlT(first.err) } : { ok: true };
    (async () => {
      for (let i = 1; i < list.length; i++) {
        const w = list[i - 1].wait || 0;
        if (w) await new Promise((r) => setTimeout(r, w * 1000));
        const r = await one(list[i]);
        if (r.err) { flashStatus(`${ctlT('Пульт кнопок')}: ${ctlT(r.err)}`, true); return; }
      }
    })();
    return { ok: true };
  }

  async function cmd(a, x) {
    const d = data();
    switch (a) {
      case 'deck.get': return { deck: pay() };
      case 'deck.press': {
        const p = d.pages.find((y) => y.id === x.page);
        const k = p && p.keys[String(x.key || '')];
        if (!k) return { err: ctlT('Этой кнопки уже нет') };
        return runSteps((x.hold ? k.hold : k.steps) || []);
      }
      case 'deck.try': return runSteps(steps(x.steps)); // «Попробовать» в правке — ещё не сохранённые шаги
      case 'deck.page': {
        const n = normPage(x.page);
        if (!n) return { err: ctlT('Не страница') };
        const i = d.pages.findIndex((y) => y.id === n.id);
        if (i < 0 && d.pages.length >= MAX_PAGES) return { err: ctlT('Слишком много страниц') };
        if (i >= 0) d.pages[i] = n; else d.pages.push(n);
        return { ...changed(), id: n.id };
      }
      case 'deck.pageDel': {
        if (d.pages.length < 2) return { err: ctlT('Последнюю страницу удалить нельзя') };
        d.pages = d.pages.filter((y) => y.id !== x.id);
        return changed();
      }
      case 'deck.order': {
        const ids = Array.isArray(x.ids) ? x.ids.map(String) : [];
        const at = (p) => { const i = ids.indexOf(p.id); return i < 0 ? 999 : i; };
        d.pages.sort((p, q) => at(p) - at(q));
        return changed();
      }
      case 'deck.reset': d.pages = []; data(); return changed();
      default: return { err: ctlT('Неизвестная команда'), unknown: true };
    }
  }
  return { rev, cmd, data, defaults, _t: { normPage, normKey } };
})();
