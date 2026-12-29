/* ---------- Каталог команд: всё, что умеет программа, одним списком ----------
   Для пульта кнопок (deck/), плагинов и API /ctl. Собирается сам из трёх источников — отдельно описывать ничего не нужно:
     • CMD ниже — команды /ctl с выбором значений (next, clear, freeze, timer…), выполняет ctlDo (ctlapi.js);
     • act.… — ВСЕ ноды-действия редактора макросов (macros.js, stage.js): новая нода сразу становится командой;
     • key.… — ВСЕ действия из «Настройки → Горячие клавиши» (renderer.js: ACTIONS).
   Обратная связь: команды CMD с node: true становятся нодами-действиями макросов (act.c.…) — чего там не было.
   CmdCat.list() — группы и названия; form(id, x) — поля команды сейчас (списки, видимость); run(id, x) — выполнить;
   label(id, x) — короткая подпись для кнопки. Значения из сети приходят строками — args() приводит их к виду ноды:
   презентацию, тему, слой, макрос можно назвать и по названию. */
const CmdCat = (() => {
  const T = (s) => ctlT(s);
  const ONOFF = [['toggle', 'Переключить'], ['1', 'Включить'], ['0', 'Выключить']];
  const on = { id: 'on', name: 'Что сделать', t: 'select', opts: ONOFF, def: 'toggle' };
  const byName = (list, none) => [['', none || '— выберите —'], ...list.map((x) => [x.id, x.name || ''])];
  const CLEAR = [['all', 'Всё'], ['pres', 'Презентации (текст)'], ['media', 'Фото и видео'], ['overlay', 'Наложения'], ['lower', 'Плашки'], ['source', 'Источники (камера, экран)']];
  const vol = [{ id: 'd', name: 'Шаг, ± %', t: 'num', def: 10, min: -100, max: 100 }];

  const CMD = [
    { id: 'next', g: 'slides', name: 'Следующий слайд', icon: 'slides' },
    { id: 'prev', g: 'slides', name: 'Предыдущий слайд', icon: 'slides' },
    { id: 'item.next', g: 'slides', name: 'Следующий пункт плейлиста', icon: 'playlist' },
    { id: 'item.prev', g: 'slides', name: 'Предыдущий пункт плейлиста', icon: 'playlist' },
    { id: 'goto', g: 'slides', name: 'Слайд с номером', icon: 'slides', params: [{ id: 'n', name: 'Номер', t: 'num', def: 1, min: 1 }] },
    { id: 'clear', g: 'screen', name: 'Очистить экран', icon: 'erase', node: true, params: [{ id: 'what', name: 'Что убрать', t: 'select', opts: () => [...CLEAR, ...layerDefs().map((l) => [l.id, layerName(l)]).filter(([id]) => !CLEAR.some((c) => c[0] === id))], def: 'all' }] },
    { id: 'freeze', g: 'screen', name: 'Стоп-кадр в зале', icon: 'output', node: true, params: [on] },
    { id: 'hall', g: 'screen', name: 'Вывод «Зал»', icon: 'output', node: true, params: [on] },
    { id: 'stage', g: 'screen', name: 'Вывод «Сцена»', icon: 'stage', node: true, params: [on] },
    { id: 'bible.next', g: 'bible', name: 'Следующий стих', icon: 'bible', node: true },
    { id: 'bible.prev', g: 'bible', name: 'Предыдущий стих', icon: 'bible', node: true },
    { id: 'bible.ref', g: 'bible', name: 'Показать место Писания', icon: 'bible', params: [{ id: 'text', name: 'Место', t: 'text', def: 'Ин 3:16' }] },
    { id: 'music.play', g: 'media', name: 'Музыка: играть / пауза', icon: 'music' },
    { id: 'music.stop', g: 'media', name: 'Музыка: стоп', icon: 'music' },
    { id: 'music.next', g: 'media', name: 'Музыка: следующая песня', icon: 'music' },
    { id: 'music.prev', g: 'media', name: 'Музыка: предыдущая песня', icon: 'music' },
    { id: 'music.vol', g: 'media', name: 'Музыка: громче или тише', icon: 'audio', node: true, params: vol },
    { id: 'music.mute', g: 'media', name: 'Музыка: без звука', icon: 'audio', node: true, params: [on] },
    { id: 'video.play', g: 'media', name: 'Видео: играть / пауза', icon: 'video', node: true },
    { id: 'video.stop', g: 'media', name: 'Видео: стоп и в начало', icon: 'video' },
    { id: 'video.vol', g: 'media', name: 'Видео: громче или тише', icon: 'audio', node: true, params: vol },
    { id: 'video.mute', g: 'media', name: 'Видео: без звука', icon: 'audio', node: true, params: [on] },
    { id: 'timer', g: 'stage', name: 'Таймер', icon: 'timer', params: [
      { id: 'id', name: 'Таймер', t: 'select', opts: () => byName(lib.timers || []), def: '' },
      { id: 'op', name: 'Что сделать', t: 'select', opts: [['toggle', 'Пуск / пауза'], ['start', 'Пустить'], ['stop', 'Пауза'], ['reset', 'Сбросить'], ['restart', 'Сначала и пустить']], def: 'toggle' }] },
    { id: 'msg', g: 'stage', name: 'Сообщение на сцену', icon: 'message', params: [{ id: 'text', name: 'Текст (пусто — убрать)', t: 'text', def: '' }] },
    { id: 'plate', g: 'stage', name: 'Плашка', icon: 'text', node: true, params: [{ id: 'id', name: 'Плашка', t: 'select', opts: () => byName(ltList().map((p) => ({ id: p.id, name: p.name || p.title || '' })), '— убрать плашку —'), def: '' }] },
    { id: 'macro', g: 'macro', name: 'Запустить макрос', icon: 'macro', params: [{ id: 'id', name: 'Макрос', t: 'select', opts: () => byName(lib.macros || []), def: '' }] },
    { id: 'macro.stop', g: 'macro', name: 'Остановить все макросы', icon: 'macro' },
    { id: 'event', g: 'macro', name: 'Сигнал макросам', icon: 'deck', params: [{ id: 'name', name: 'Имя сигнала', t: 'text', def: 'Кнопка 1' }, { id: 'value', name: 'Значение', t: 'text', def: '' }] },
  ];
  const CMDS = new Map(CMD.map((c) => [c.id, { params: [], ...c }]));

  const GROUPS = [['slides', 'Слайды и презентации', 'slides'], ['screen', 'Экран и слои', 'output'], ['bible', 'Библия', 'bible'], ['media', 'Музыка и видео', 'music'], ['stage', 'Сцена, таймеры, плашки', 'stage'],
    ['themes', 'Темы и плейлисты', 'theme'], ['macro', 'Макросы и автоматизация', 'macro']];
  const ACT_G = { 'act.showItem': 'slides', 'act.openSong': 'slides', 'act.goSlide': 'slides', 'act.media': 'screen', 'act.live': 'screen', 'act.layerSet': 'screen', 'act.screenShow': 'screen', 'act.show2': 'screen', 'act.output': 'screen',
    'act.volume': 'media', 'act.stop': 'media', 'act.music': 'media', 'act.bibleTr': 'bible', 'act.stageLayout': 'stage', 'act.timer': 'stage', 'act.theme': 'themes', 'act.plAdd': 'themes' };
  // Уже есть в CMD (или вызывают другие команды по имени)
  const ACT_SKIP = new Set(['act.command', 'act.macro', 'act.bible', 'act.stageMsg', 'act.clearLayer']);
  const isAct = (id) => id.startsWith('act.') && !id.startsWith('act.c.') && MC_NODES[id] && MC_NODES[id].cat === 'action';
  const keyOf = (id) => (id.startsWith('key.') ? ACTION_LIST.find(([k]) => k === id.slice(4)) : null);

  // Описание команды по id: { id, name, icon, params } или null
  function def(id) {
    const s = String(id || '');
    if (CMDS.has(s)) return CMDS.get(s);
    if (isAct(s)) return { id: s, ...MC_NODES[s] };
    const k = keyOf(s);
    return k ? { id: s, name: k[1], icon: 'keys', params: [] } : null;
  }

  function list() {
    const out = GROUPS.map(([id, name, icon]) => ({ id, name: T(name), icon, list: [] }));
    const put = (g, d) => out.find((x) => x.id === g).list.push({ id: d.id, name: T(d.name), icon: d.icon || '', help: d.help ? T(d.help) : '' });
    for (const c of CMDS.values()) put(c.g, c);
    for (const id of Object.keys(MC_NODES)) if (isAct(id) && !ACT_SKIP.has(id)) put(ACT_G[id] || 'macro', { id, ...MC_NODES[id] });
    for (const [g, l] of ACTIONS) out.push({ id: 'key:' + g, name: `${T('Действия программы')}: ${T(g)}`, icon: 'keys', list: l.map(([id, name]) => ({ id: 'key.' + id, name: T(name), icon: 'keys', help: '' })) });
    return out;
  }

  const optsOf = (pr) => (typeof pr.opts === 'function' ? pr.opts() : pr.opts) || [];
  const low = (s) => ctlNorm(s);
  // Строки из сети → значения параметров; чего нет — по умолчанию
  async function args(d, x) {
    const p = {};
    for (const pr of d.params || []) {
      const v = x[pr.id];
      if (v === undefined || v === null || (v === '' && pr.t !== 'text' && pr.t !== 'area' && pr.t !== 'select')) { p[pr.id] = pr.def; continue; }
      if (pr.t === 'num') {
        let n = ctlNum(v);
        if (n == null) n = Number(pr.def) || 0;
        if (pr.min != null) n = Math.max(pr.min, n);
        if (pr.max != null) n = Math.min(pr.max, n);
        p[pr.id] = n;
      } else if (pr.t === 'check') p[pr.id] = mcBool(v);
      else if (pr.t === 'item') {
        const it = lib.items[String(v)] || ctlFind(mcItems(pr.pred), { name: v });
        if (!it) throw new Error('Такой презентации нет');
        p[pr.id] = it.id;
      } else if (pr.t === 'select') {
        const o = optsOf(pr);
        const s = String(v);
        const hit = o.find((y) => y[0] === s) || o.find((y) => low(y[1]) === low(s)) || o.find((y) => low(T(y[1])) === low(s));
        if (!hit) throw new Error(`Нет такого значения: ${s}`);
        p[pr.id] = hit[0];
      } else if (pr.t === 'file') {
        // Только файлы медиапула: по сети нельзя назвать произвольный файл компьютера
        const all = await opPoolIndex();
        const s = String(v && typeof v === 'object' ? v.path || '' : v);
        const f = all.find((y) => y.path === s) || all.find((y) => low(y.name) === low(s) && (!pr.kinds || pr.kinds.includes(y.type)));
        if (!f) throw new Error('Такого файла нет в медиапуле');
        if (pr.kinds && !pr.kinds.includes(f.type)) throw new Error('Этот файл сюда не подходит');
        p[pr.id] = { type: f.type, name: f.name, path: f.path, url: f.url };
      } else p[pr.id] = String(v).slice(0, 2000);
    }
    return p;
  }
  // Для полей и подписей: ошибочное значение не мешает — берётся как есть
  function soft(d, x) {
    const p = {};
    for (const pr of d.params || []) { const v = (x || {})[pr.id]; p[pr.id] = v === undefined || v === null ? pr.def : pr.t === 'num' ? mcNum(v) : pr.t === 'check' ? mcBool(v) : v; }
    return p;
  }

  function form(id, x) {
    const d = def(id);
    if (!d) return null;
    const p = soft(d, x);
    const params = (d.params || []).filter((pr) => { try { return !pr.show || pr.show(p); } catch { return true; } }).map((pr) => {
      const o = { id: pr.id, name: T(pr.name || ''), t: pr.t, v: p[pr.id] == null ? '' : p[pr.id] };
      if (pr.t === 'select') o.opts = optsOf(pr).map(([v, n]) => [v, T(n)]);
      if (pr.t === 'num') Object.assign(o, { min: pr.min, max: pr.max, step: pr.step });
      if (pr.t === 'item') { o.song = !!pr.pred; o.text = o.v && lib.items[o.v] ? lib.items[o.v].name : ''; }
      if (pr.t === 'file') { o.kinds = pr.kinds || []; o.text = fileName(o.v && typeof o.v === 'object' ? o.v.path : o.v); if (o.v && typeof o.v === 'object') o.v = o.v.path || ''; }
      return o;
    });
    return { id, name: T(d.name), icon: d.icon || '', help: d.help ? T(d.help) : '', params, label: label(id, x) };
  }

  const SOLO_LABEL = new Set(['macro', 'timer', 'plate', 'msg', 'bible.ref', 'event', 'act.live']); // хватит самого значения
  // Подпись кнопки: главное — что выбрано («Начало служения»), иначе название команды
  function label(id, x) {
    const d = def(id);
    if (!d) return '';
    const p = soft(d, x);
    const pick = (d.params || []).find((pr) => ['select', 'item', 'file', 'text'].includes(pr.t) && p[pr.id] && (!pr.show || pr.show(p)) && pr.id !== 'on' && pr.id !== 'op');
    if (!pick) return T(d.name);
    const v = p[pick.id];
    if (pick.t === 'item') return lib.items[v] ? lib.items[v].name : T(d.name);
    if (pick.t === 'file') return fileName(typeof v === 'object' ? v.path : v).replace(/\.[^.]+$/, '');
    if (pick.t === 'text') return SOLO_LABEL.has(id) ? String(v) : `${T(d.name)}: ${v}`;
    const n = mcOptName(pick.opts, v);
    if (!n) return T(d.name);
    if (id === 'clear') return v === 'all' ? T('Очистить всё') : `${T('Убрать')}: ${T(n)}`;
    return SOLO_LABEL.has(id) ? T(n) : `${T(d.name)}: ${T(n)}`;
  }

  // Нода-действие без макроса: пауза есть, ждать событий и линий данных — нечего
  const ctx = () => ({ run: null, node: { id: '' }, macro: { id: '', name: '', nodes: [], links: [] }, ev: {}, test: false, stopped: () => false, linked: () => false,
    set: () => {}, follow: async () => {}, log: () => {}, wait: (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms))), waitEvent: async () => null });
  async function run(id, x) {
    const k = keyOf(id);
    if (k) { if (typeof AirMode !== 'undefined' && !AirMode.allow(k[0])) return { err: T('Сейчас режим «Эфир»: правка выключена') }; k[3](); return { ok: true }; }
    const d = isAct(id) ? MC_NODES[id] : null;
    if (!d) return { err: T('Неизвестная команда'), unknown: true };
    let late = false;
    const job = (async () => {
      const p = await args(d, x || {});
      await d.run(ctx(), p, (q) => p[q], 'in');
      return { ok: true };
    })().catch((e) => { const err = T((e && e.message) || 'Ошибка в программе'); if (late) flashStatus(err, true); return { err }; });
    // Плавная громкость, ожидания — дольше ответа: устройству отвечаем сразу, работа идёт дальше
    return Promise.race([job, new Promise((r) => setTimeout(() => { late = true; r({ ok: true, going: true }); }, 1500))]);
  }

  /* ----- Макросы: чего не было среди действий, сигнал устройства, веб-запрос ----- */
  for (const c of CMDS.values()) {
    if (!c.node) continue;
    Macros.register('act.c.' + c.id, {
      cat: 'action', name: c.name, icon: c.icon, params: c.params, ins: EXEC_IN, outs: EXEC_OUT,
      help: 'Та же команда, что у пульта кнопок и внешних устройств.',
      async run(cx, p) { const r = await ctlDo(c.id, p); if (r && r.err) throw new Error(r.err); return 'out'; },
      sum: (p) => { const pr = c.params[0]; return !pr ? '' : pr.t === 'select' ? T(mcOptName(pr.opts, p[pr.id] == null ? pr.def : p[pr.id])) : String(p[pr.id] == null ? pr.def : p[pr.id]); },
    });
  }
  Macros.register('trig.device', {
    cat: 'trigger', name: 'Сигнал с пульта или устройства', icon: 'deck',
    help: 'Срабатывает от команды «Сигнал макросам» (event): кнопка пульта, Stream Deck, веб-запрос другой программы. Значение можно взять с выхода.',
    params: [{ id: 'name', name: 'Имя сигнала (пусто — любой)', t: 'text', def: 'Кнопка 1' }],
    on: ['device'], match: (p, ev) => !p.name || low(p.name) === low(ev.name),
    outs: [...EXEC_OUT, { id: 'name', name: 'Имя', t: 'str' }, { id: 'value', name: 'Значение', t: 'str' }],
    out: (ev) => ({ name: ev.name || '', value: ev.value || '' }), sum: (p) => (p.name ? `«${p.name}»` : 'любой'),
  });
  Macros.register('act.http', {
    cat: 'action', name: 'Веб-запрос', icon: 'web', help: 'Отправить запрос другой программе или прибору в сети: свет, камеры, умный дом, OBS через мост. Ответ и код — с выходов.',
    params: [{ id: 'url', name: 'Адрес (http://…)', t: 'text', def: '' }, { id: 'method', name: 'Способ', t: 'select', opts: [['GET', 'GET'], ['POST', 'POST'], ['PUT', 'PUT']], def: 'GET' }, { id: 'body', name: 'Тело (текст или JSON)', t: 'area', def: '', show: (p) => p.method === 'POST' || p.method === 'PUT' }],
    ins: [...EXEC_IN, { id: 'url', name: 'Адрес', t: 'str' }, { id: 'body', name: 'Тело', t: 'str' }],
    outs: [...EXEC_OUT, { id: 'status', name: 'Код', t: 'num' }, { id: 'text', name: 'Ответ', t: 'str' }],
    async run(c, p, inp) {
      const r = await window.api.ctlHttp({ url: mcStr(inp('url')).trim(), method: p.method || 'GET', body: mcStr(inp('body')) });
      if (!r || r.err) throw new Error((r && r.err) || 'Нет ответа');
      c.set('status', r.status);
      c.set('text', r.text);
      return 'out';
    },
    sum: (p) => (p.url ? `${p.method || 'GET'} ${p.url}` : 'адрес не задан'),
  });

  return { list, form, run, label, def, has: (id) => !!def(id) };
})();
