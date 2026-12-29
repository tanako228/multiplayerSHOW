/* ---------- Макросы фразой: «Когда… если… сделать…» ----------
   Фраза — второй вид того же макроса, а не отдельные данные: McPhrase.read(m) узнаёт в схеме из нод
   «одно событие → условия → действия по очереди», McPhrase.write(m, x) собирает из фразы такую же схему.
   Поэтому старые макросы работают как прежде, а в макросе по-прежнему хранятся только id и значения, не текст.
   Схема сложнее (циклы, ветки, данные по линиям) — read вернёт null, она правится только нодами.

   Языки. У каждого языка — свой набор ЦЕЛЫХ фраз (McPhrase.lang('ru', { ui, t })): слова не склеиваются, поэтому порядок слов,
   падежи и род — дело самой фразы. Место для подстановки — {параметр}; {параметр|слова} — слова вместо значения
   («Когда начинается {song|любая песня}»), щелчок по ним тоже открывает выбор. Имена — в кавычках и не склоняются: перед ними
   стоит обычное слово («песня «…»»). Число меняет слово — вместо строки { n: параметр, one, few, many, other } (правила языка — Intl.PluralRules).
   Новый язык — ещё один McPhrase.lang(код, набор); нет языка или фразы — английский. test/mcphrase.test.js проверяет, что наборы полные. */
const McPhrase = (() => {
  const LANGS = {};
  const lang = (code, pack) => { LANGS[code] = pack; };
  const has = (v) => v !== undefined && v !== null && v !== '';
  const num = (v) => Number(String(v == null ? '' : v).replace(',', '.')) || 0;

  /* ----- Какая фраза у ноды с такими значениями ----- */
  const oneAny = (k) => (p) => (has(p[k]) ? 'one' : 'any');
  const by = (k, def) => (p) => p[k] || def;
  const onOff = (p) => ({ 1: 'on', 0: 'off' }[String(p.on)] || 'toggle');
  const timed = (k, def, list) => (p) => { const v = p[k] || def; return list.includes(v) && num(p.sec) > 0 ? v + 'T' : v; };
  const VAR = {
    'trig.slide': (p) => (has(p.item) ? (num(p.num) > 0 ? 'itemNum' : has(p.label) ? 'itemLabel' : 'item') : has(p.label) ? 'label' : num(p.num) > 0 ? 'num' : p.kind || 'any'),
    'trig.song': oneAny('song'),
    'trig.part': (p) => (has(p.song) ? 'song' : '') + (has(p.part) ? 'Part' : '') || 'any',
    'trig.lastPart': oneAny('song'),
    'trig.presEnd': (p) => (p.mode || 'last') + (has(p.item) ? 'One' : 'Any'),
    'trig.video': by('ev', 'ended'), 'trig.time': oneAny('day'), 'trig.timer': by('ev', 'end'), 'trig.mark': oneAny('name'),
    'trig.layer': (p) => (p.ev || 'on') + (has(p.layer) ? 'One' : 'Any'),
    'trig.plAdd': oneAny('pl'), 'trig.bible': oneAny('ref'), 'trig.media': oneAny('name'), 'trig.output': by('ev', 'on'), 'trig.device': oneAny('name'),
    'act.showItem': by('mode', 'first'),
    'act.openSong': (p) => (p.show === false ? 'open' : has(p.part) ? 'part' : 'show'),
    'act.goSlide': by('mode', 'next'),
    'act.theme': (p) => (p.to || 'shown') + (has(p.theme) ? 'One' : 'None'),
    'act.media': by('after', 'stay'),
    'act.clearLayer': oneAny('layer'),
    'act.layerSet': timed('what', 'opacity', ['opacity', 'volume']),
    'act.volume': timed('to', 'music', ['music', 'video', 'layer']),
    'act.stop': by('what', 'all'), 'act.music': by('what', 'play'),
    'act.plAdd': (p) => (p.what || 'item') + (has(p.pl) ? 'One' : 'Cur'),
    'act.output': by('mode', 'on'), 'act.macro': (p) => (p.wait ? 'wait' : 'go'),
    'act.stageLayout': (p) => (p.mode || 'set') + (has(p.screen) ? 'One' : 'All'),
    'act.screenShow': by('what', 'on'), 'act.show2': by('cmd', 'start'), 'act.stageMsg': by('mode', 'show'),
    'act.timer': (p) => (p.cmd || 'restart') + (num(p.min) > 0 ? 'Min' : ''),
    'act.c.clear': (p) => (!p.what || p.what === 'all' ? 'all' : 'one'),
    'act.c.freeze': onOff, 'act.c.hall': onOff, 'act.c.stage': onOff, 'act.c.music.mute': onOff, 'act.c.video.mute': onOff,
    'act.c.plate': (p) => (has(p.id) ? 'one' : 'none'),
    'log.wait': by('ev', 'slide'),
    'if.layer': oneAny('layer'), 'if.layerNo': oneAny('layer'),
  };
  const keyOf = (type, p) => (VAR[type] ? type + '.' + VAR[type](p || {}) : type);

  /* ----- Условия: датчик (и «НЕ», и «Сравнить») одной фразой -----
     [тип условия, датчик, выход, «нет»?, как сравнить] — число и текст сравнения лежат в ноде «Сравнить», параметр b */
  const CONDS = [
    ['if.lastSlide', 'sen.lastSlide', 'yes'], ['if.lastSlideNo', 'sen.lastSlide', 'yes', true],
    ['if.left', 'sen.left', 'left', false, 'le', '2'],
    ['if.song', 'sen.song', 'is'], ['if.songNo', 'sen.song', 'is', true],
    ['if.part', 'sen.part', 'part', false, 'starts', ''], ['if.occ', 'sen.part', 'occ', false, 'eq', '2'],
    ['if.lastPart', 'sen.lastPart', 'yes'], ['if.lastPartNo', 'sen.lastPart', 'yes', true],
    ['if.label', 'sen.slide', 'label', false, 'has', ''], ['if.text', 'sen.slide', 'text', false, 'has', ''],
    ['if.layer', 'sen.layer', 'busy'], ['if.layerNo', 'sen.layer', 'busy', true],
    ['if.video', 'sen.video', 'playing'], ['if.videoNo', 'sen.video', 'playing', true],
    ['if.music', 'sen.music', 'playing'], ['if.musicNo', 'sen.music', 'playing', true],
    ['if.bible', 'sen.bible', 'on'], ['if.bibleNo', 'sen.bible', 'on', true],
    ['if.output', 'sen.output', 'on'], ['if.outputNo', 'sen.output', 'on', true],
    ['if.timer', 'sen.timer', 'run'], ['if.timerNo', 'sen.timer', 'run', true],
    ['if.over', 'sen.timer', 'over'], ['if.overNo', 'sen.timer', 'over', true],
    ['if.timerLeft', 'sen.timer', 'sec', false, 'le', '60'],
  ].map(([type, sen, port, no, op, def]) => ({ type, sen, port, no: !!no, op: op || '', def }));
  const condDef = (type) => CONDS.find((c) => c.type === type);

  /* ----- Схема → фраза -----
     { trig: нода|null, conds: [{ type, sen, cmp, not }], acts: [ноды], els: [ноды] } или null — схема сложнее фразы */
  const STEP = new Set(['log.delay', 'log.wait']);
  const isStep = (t) => t.startsWith('act.') || STEP.has(t);
  function read(m) {
    const nodes = new Map((m.nodes || []).map((n) => [n.id, n]));
    const links = m.links || [];
    if (!nodes.size) return { trig: null, conds: [], acts: [], els: [] };
    const used = new Set();
    let usedLinks = 0;
    const out = (id, port) => links.filter((l) => l.from[0] === id && l.from[1] === port);
    const into = (id, port) => links.filter((l) => l.to[0] === id && l.to[1] === port);
    const trigs = [...nodes.values()].filter((n) => n.type.startsWith('trig.'));
    if (trigs.length !== 1) return null;
    const trig = trigs[0];
    used.add(trig.id);
    // Один выход → одна нода; больше одной линии — это уже параллельная ветка
    const next = (id, port) => {
      const l = out(id, port);
      if (l.length > 1) return undefined;
      if (!l.length) return null;
      if (l[0].to[1] !== 'in' || !nodes.has(l[0].to[0]) || used.has(l[0].to[0])) return undefined;
      usedLinks++;
      return nodes.get(l[0].to[0]);
    };
    const chain = (id, port) => {
      const list = [];
      let n = next(id, port);
      while (n) {
        if (!isStep(n.type)) return null;
        used.add(n.id);
        list.push(n);
        n = next(n.id, 'out');
      }
      return n === undefined ? null : list;
    };
    const first = out(trig.id, 'out');
    const x = { trig, conds: [], acts: [], els: [] };
    const n1 = first.length === 1 ? nodes.get(first[0].to[0]) : null;
    if (n1 && n1.type === 'log.if') {
      if (next(trig.id, 'out') !== n1) return null;
      used.add(n1.id);
      x.ifId = n1.id;
      const cond = into(n1.id, 'cond');
      if (cond.length !== 1) return null;
      usedLinks++;
      let list = [cond[0].from];
      const and = nodes.get(cond[0].from[0]);
      if (and && and.type === 'log.and') {
        used.add(and.id);
        x.andId = and.id;
        const ins = links.filter((l) => l.to[0] === and.id);
        ins.sort((a, b) => (a.to[1] < b.to[1] ? -1 : 1));
        usedLinks += ins.length;
        list = ins.map((l) => l.from);
      }
      for (const from of list) {
        const c = readCond(from);
        if (!c) return null;
        x.conds.push(c);
      }
      x.acts = chain(n1.id, 'yes');
      x.els = chain(n1.id, 'no');
    } else x.acts = chain(trig.id, 'out');
    if (!x.acts || !x.els) return null;
    // Осталось что-то вне фразы — показывать её было бы неправдой
    return used.size === nodes.size && usedLinks === links.length ? x : null;

    function readCond([id, port]) {
      let n = nodes.get(id);
      const c = { not: null, cmp: null };
      const step = () => { const l = into(n.id, 'a'); if (l.length !== 1) return false; usedLinks++; n = nodes.get(l[0].from[0]); port = l[0].from[1]; return !!n; };
      if (n && n.type === 'log.not') { if (used.has(n.id)) return null; used.add(n.id); c.not = n; if (!step()) return null; }
      if (n && n.type === 'log.compare') { if (c.not || used.has(n.id) || into(n.id, 'b').length) return null; used.add(n.id); c.cmp = n; if (!step()) return null; }
      if (!n || used.has(n.id)) return null;
      const op = c.cmp ? (c.cmp.p && c.cmp.p.op) || 'eq' : '';
      const d = CONDS.find((y) => y.sen === n.type && y.port === port && y.no === !!c.not && y.op === op);
      if (!d || links.some((l) => l.to[0] === n.id)) return null;
      used.add(n.id);
      c.sen = n;
      c.type = d.type;
      return c;
    }
  }

  /* ----- Фраза → схема: ноды прежние (их id и значения), расставлены рядами слева направо ----- */
  function write(m, x, newId) {
    const nodes = [], links = [];
    const put = (n, px, py) => { n.x = px; n.y = py; nodes.push(n); return n; };
    const link = (a, ap, b, bp) => links.push({ id: newId(), from: [a.id, ap], to: [b.id, bp] });
    const row = (from, port, list, px, py) => { let a = from, ap = port; for (const n of list) { put(n, px, py); if (a) link(a, ap, n, 'in'); a = n; ap = 'out'; px += 280; } };
    if (x.trig) put(x.trig, 40, 60);
    if (x.conds.length && x.trig) {
      const iff = put({ id: x.ifId || newId(), type: 'log.if', p: {} }, 600, 60);
      x.ifId = iff.id;
      link(x.trig, 'out', iff, 'in');
      const and = x.conds.length > 1 ? put({ id: x.andId || newId(), type: 'log.and', p: {} }, 600, 260) : null;
      if (and) x.andId = and.id;
      x.conds.forEach((c, i) => {
        const y = 260 + i * 170;
        put(c.sen, 40, y);
        const d = condDef(c.type);
        let a = c.sen, ap = d.port;
        if (d.op) { put(c.cmp, 320, y); link(a, ap, c.cmp, 'a'); a = c.cmp; ap = 'v'; }
        if (d.no) { put(c.not, 320, y); link(a, ap, c.not, 'a'); a = c.not; ap = 'v'; }
        if (and) link(a, ap, and, 'abcd'[i]); else link(a, ap, iff, 'cond');
      });
      if (and) link(and, 'v', iff, 'cond');
      row(iff, 'yes', x.acts, 880, 40);
      row(iff, 'no', x.els, 880, 260);
    } else row(x.trig, 'out', x.acts, 320, 60);
    m.nodes = nodes;
    m.links = links;
    return m;
  }
  const MAX_CONDS = 4; // входов у ноды «И»
  // Новое условие: ноды для него (sen — прежний датчик, если вид тот же)
  function cond(type, newId, old) {
    const d = condDef(type);
    const keep = old && old.sen && old.sen.type === d.sen;
    const c = { type, sen: keep ? old.sen : { id: newId(), type: d.sen, p: {} }, cmp: null, not: null };
    if (d.op) { const b = old && old.cmp && condDef(old.type).op === d.op ? old.cmp.p.b : d.def; c.cmp = { id: newId(), type: 'log.compare', p: { op: d.op, b } }; }
    if (d.no) c.not = { id: newId(), type: 'log.not', p: {} };
    return c;
  }
  // Значения условия одним набором: параметры датчика и b из «Сравнить»
  const condP = (c) => ({ ...(c.sen.p || {}), ...(c.cmp ? { b: (c.cmp.p || {}).b } : {}) });

  /* ----- Текст ----- */
  const pack = (l) => LANGS[l] || LANGS.en;
  const ui = (k, l) => { const v = (pack(l).ui || {})[k]; return v === undefined ? LANGS.en.ui[k] : v; };
  const hasKey = (key) => key in LANGS.en.t;
  function tpl(key, p, l) {
    let use = LANGS[l] && key in LANGS[l].t ? l : 'en';
    let v = (LANGS[use] || { t: {} }).t[key];
    if (v && typeof v === 'object') v = v[new Intl.PluralRules(use).select(num((p || {})[v.n]))] || v.other;
    return v === undefined ? null : v;
  }
  // «Когда начинается песня {song}» → [{ text }, { slot, lit }]
  const parse = (s) => String(s).split(/(\{[^}]+\})/).filter(Boolean).map((x) => {
    const m = /^\{([^|}]+)(?:\|([^}]*))?\}$/.exec(x);
    return m ? { slot: m[1], lit: m[2] === undefined ? null : m[2] } : { text: x };
  });
  const fill = (s, o) => s.replace(/\{(\w+)\}/g, (a, k) => (k in o ? o[k] : a));
  /* Части фразы для показа: val(параметр) → { text, raw } (raw — без кавычек) или null — не выбрано */
  function parts(type, p, l, val) {
    const t = tpl(keyOf(type, p), p, l);
    if (t === null) return null;
    const [q1, q2] = ui('quotes', l);
    return parse(t).map((x) => {
      if (!x.slot) return x;
      if (x.lit !== null) return { slot: x.slot, text: x.lit, lit: true };
      const v = val(x.slot);
      return v ? { slot: x.slot, text: v.raw ? v.text : q1 + v.text + q2 } : { slot: x.slot, text: ui('pick', l), empty: true };
    });
  }
  const plain = (list) => list.map((x) => x.text).join('');
  // Вся фраза одной строкой: line(кусок) → текст события, условия, действия
  function sentence(x, l, line) {
    const seq = (list) => list.map(line).reduce((a, b) => fill(ui('then', l), { a, b }));
    const when = x.trig ? line(x.trig) : ui('when0', l);
    const what = x.acts.length ? seq(x.acts) : ui('nothing', l);
    let s = x.conds.length ? fill(ui('fullIf', l), { when, if: x.conds.map(line).reduce((a, b) => fill(ui('and', l), { a, b })), do: what }) : fill(ui('full', l), { when, do: what });
    if (x.els.length) s = fill(ui('fullElse', l), { s, do: seq(x.els) });
    return s;
  }

  /* ----- Что предложить в списках: [тип, готовые значения, параметр — спросить сразу] по группам (названия групп — обычные строки программы) ----- */
  const PICK = {
    trig: [
      ['По времени', [['trig.time'], ['trig.timer', { ev: 'end' }], ['trig.timer', { ev: 'left' }]]],
      ['Песни и слайды', [['trig.song'], ['trig.part', { part: '' }], ['trig.lastPart'], ['trig.slide'], ['trig.slide', { kind: 'bible' }], ['trig.slide', {}, 'item'], ['trig.slide', {}, 'label'], ['trig.presEnd', { mode: 'last' }], ['trig.presEnd', { mode: 'leave' }], ['trig.bible']]],
      ['Видео, фото и слои', [['trig.video', { ev: 'start' }], ['trig.video', { ev: 'play' }], ['trig.video', { ev: 'pause' }], ['trig.video', { ev: 'ended' }], ['trig.mark'], ['trig.media'], ['trig.layer', { ev: 'on' }], ['trig.layer', { ev: 'change' }], ['trig.layer', { ev: 'off' }]]],
      ['Запуск вручную', [['trig.manual'], ['trig.key'], ['trig.bound'], ['trig.device', { name: '' }]]],
      ['Программа', [['trig.output', { ev: 'on' }], ['trig.output', { ev: 'off' }], ['trig.plAdd']]],
    ],
    acts: [
      ['Слайды и презентации', [['act.showItem', { mode: 'first' }], ['act.openSong'], ['act.goSlide', { mode: 'next' }], ['act.goSlide', { mode: 'prev' }], ['act.goSlide', { mode: 'first' }], ['act.goSlide', { mode: 'last' }], ['act.goSlide', { mode: 'label' }], ['act.goSlide', { mode: 'n' }], ['act.goSlide', { mode: 'nextItem' }], ['act.goSlide', { mode: 'prevItem' }]]],
      ['Экран и слои', [['act.c.clear', { what: 'all' }], ['act.clearLayer', { layer: 'media' }], ['act.media', { after: 'stay' }], ['act.media', { after: 'loop' }], ['act.media', { after: 'clear' }], ['act.live'], ['act.layerSet', { what: 'show' }], ['act.layerSet', { what: 'hide' }], ['act.layerSet', { what: 'opacity', v: 50, sec: 0 }], ['act.output', { mode: 'on' }], ['act.output', { mode: 'off' }], ...['start', 'stop', 'next', 'prev'].map((cmd) => ['act.show2', { cmd }]), ['act.c.freeze', { on: '1' }], ['act.c.freeze', { on: '0' }]]],
      ['Библия', [['act.bible'], ['act.c.bible.next'], ['act.c.bible.prev'], ['act.bibleTr']]],
      ['Музыка и видео', [['act.music', { what: 'play' }], ['act.music', { what: 'pause' }], ['act.music', { what: 'next' }], ['act.music', { what: 'prev' }], ['act.music', { what: 'file' }], ['act.stop', { what: 'music' }], ['act.stop', { what: 'video' }], ['act.stop', { what: 'all' }], ['act.volume', { to: 'music', v: 30, sec: 0 }], ['act.volume', { to: 'music', v: 30, sec: 3 }], ['act.volume', { to: 'video', v: 30, sec: 0 }], ['act.c.music.mute', { on: '1' }], ['act.c.music.mute', { on: '0' }], ['act.c.video.play']]],
      ['Сцена, таймеры, плашки', [['act.c.plate'], ['act.timer', { cmd: 'restart' }], ['act.timer', { cmd: 'pause' }], ['act.timer', { cmd: 'reset' }], ['act.stageMsg', { mode: 'show' }], ['act.stageMsg', { mode: 'clear' }], ['act.stageLayout', { mode: 'set' }], ['act.screenShow', { what: 'on' }], ['act.screenShow', { what: 'off' }]]],
      ['Темы и плейлисты', [['act.theme', { to: 'shown' }], ['act.theme', { to: 'slide' }], ['act.plAdd', { what: 'item' }], ['act.plAdd', { what: 'file' }]]],
      ['Ожидание и макросы', [['log.delay', { sec: 3 }], ['log.wait', { ev: 'slide' }], ['log.wait', { ev: 'part' }], ['log.wait', { ev: 'song' }], ['log.wait', { ev: 'videoEnd' }], ['act.macro'], ['act.message', { text: '' }], ['act.command'], ['act.http']]],
    ],
    conds: [
      ['Песни и слайды', ['if.lastSlide', 'if.lastSlideNo', 'if.left', 'if.song', 'if.songNo', 'if.part', 'if.occ', 'if.lastPart', 'if.lastPartNo', 'if.label', 'if.text', 'if.bible', 'if.bibleNo'].map((x) => [x])],
      ['Экран и слои', ['if.output', 'if.outputNo', 'if.layer', 'if.layerNo', 'if.video', 'if.videoNo', 'if.music', 'if.musicNo'].map((x) => [x])],
      ['Таймеры', ['if.timer', 'if.timerNo', 'if.timerLeft', 'if.over', 'if.overNo'].map((x) => [x])],
    ],
  };

  return { LANGS, lang, VAR, CONDS, PICK, MAX_CONDS, keyOf, hasKey, read, write, cond, condP, parse, parts, plain, sentence, ui, fill, isStep };
})();

/* ===== Русский ===== */
McPhrase.lang('ru', {
  ui: {
    quotes: ['«', '»'], pick: 'выберите', when0: 'Когда…', nothing: 'ничего не делать', sec: 'с',
    full: '{when}: {do}', fullIf: '{when}, если {if}: {do}', fullElse: '{s}; иначе — {do}', and: '{a} и {b}', then: '{a}, затем {b}',
    ifLine: 'если {c}', ifMore: 'и если {c}', doLine: 'сделать:', elseLine: 'иначе:', other: 'выполнить: {name}',
  },
  t: {
    'trig.manual': 'Когда макрос запускают кнопкой или его клавишей',
    'trig.key': 'Когда нажимают клавишу {key}',
    'trig.bound': 'Когда показывают слайд, песню или файл с этим макросом',
    'trig.slide.any': 'Когда показывают {kind|любой слайд}',
    'trig.slide.text': 'Когда показывают {kind|слайд с текстом песни}',
    'trig.slide.bible': 'Когда показывают {kind|слайд с Библией}',
    'trig.slide.image': 'Когда показывают {kind|картинку}',
    'trig.slide.video': 'Когда показывают {kind|видео}',
    'trig.slide.custom': 'Когда показывают {kind|свой слайд}',
    'trig.slide.live': 'Когда показывают {kind|камеру или другой источник}',
    'trig.slide.audio': 'Когда включают {kind|музыку из плейлиста}',
    'trig.slide.num': 'Когда показывают слайд номер {num} в {item|любой презентации}',
    'trig.slide.label': 'Когда показывают слайд с подписью {label}',
    'trig.slide.item': 'Когда показывают {num|любой слайд} презентации {item}',
    'trig.slide.itemNum': 'Когда показывают слайд номер {num} презентации {item}',
    'trig.slide.itemLabel': 'Когда показывают слайд с подписью {label} в презентации {item}',
    'trig.song.any': 'Когда начинается {song|любая песня}',
    'trig.song.one': 'Когда начинается песня {song}',
    'trig.part.any': 'Когда в {song|любой песне} начинается {part|новая часть}',
    'trig.part.Part': 'Когда в {song|любой песне} начинается часть {part}',
    'trig.part.song': 'Когда в песне {song} начинается {part|новая часть}',
    'trig.part.songPart': 'Когда в песне {song} начинается часть {part}',
    'trig.lastPart.any': 'Когда в {song|любой песне} начинается последняя часть',
    'trig.lastPart.one': 'Когда в песне {song} начинается последняя часть',
    'trig.presEnd.lastAny': 'Когда показан {mode|последний слайд} {item|любой презентации}',
    'trig.presEnd.lastOne': 'Когда показан {mode|последний слайд} презентации {item}',
    'trig.presEnd.leaveAny': 'Когда {mode|после последнего слайда} {item|любой презентации} переходят к другому пункту',
    'trig.presEnd.leaveOne': 'Когда {mode|после последнего слайда} презентации {item} переходят к другому пункту',
    'trig.video.start': 'Когда {ev|на экране появляется новое видео}',
    'trig.video.play': 'Когда {ev|видео начинает играть}',
    'trig.video.pause': 'Когда {ev|видео ставят на паузу}',
    'trig.video.ended': 'Когда {ev|видео заканчивается}',
    'trig.layer.onAny': 'Когда {layer|любой слой} {ev|был пуст и в нём что-то появилось}',
    'trig.layer.onOne': 'Когда слой {layer} {ev|был пуст и в нём что-то появилось}',
    'trig.layer.changeAny': 'Когда в {layer|любом слое} {ev|показывают что-то новое}',
    'trig.layer.changeOne': 'Когда в слое {layer} {ev|показывают что-то новое}',
    'trig.layer.offAny': 'Когда {ev|очищают} {layer|любой слой}',
    'trig.layer.offOne': 'Когда {ev|очищают} слой {layer}',
    'trig.plAdd.any': 'Когда в {pl|любой плейлист} добавляют пункт',
    'trig.plAdd.one': 'Когда в плейлист {pl} добавляют пункт',
    'trig.bible.any': 'Когда показывают {ref|любой стих Библии}',
    'trig.bible.one': 'Когда показывают место Писания {ref}',
    'trig.media.any': 'Когда показывают {name|любое фото или видео}',
    'trig.media.one': 'Когда показывают файл, в имени которого есть {name}',
    'trig.time.any': 'Когда на часах {at}, {day|каждый день}',
    'trig.time.one': 'Когда на часах {at}, {day}',
    'trig.timer.end': 'Когда на таймере {timer} {ev|время вышло}',
    'trig.timer.left': 'Когда на таймере {timer} {ev|осталось} {sec} с',
    'trig.mark.any': 'Когда видео доходит до {name|любой метки}',
    'trig.mark.one': 'Когда видео доходит до метки {name}',
    'trig.output.on': 'Когда вывод в зал {ev|включают}',
    'trig.output.off': 'Когда вывод в зал {ev|выключают}',
    'trig.device.any': 'Когда приходит {name|любой сигнал} с пульта или устройства',
    'trig.device.one': 'Когда с пульта или устройства приходит сигнал {name}',

    'if.lastSlide': 'на экране последний слайд', 'if.lastSlideNo': 'на экране не последний слайд',
    'if.left': { n: 'b', one: 'до конца остался {b} слайд или меньше', few: 'до конца осталось {b} слайда или меньше', many: 'до конца осталось {b} слайдов или меньше', other: 'до конца осталось {b} слайда или меньше' },
    'if.song': 'на экране песня', 'if.songNo': 'на экране не песня',
    'if.part': 'сейчас звучит часть {b}', 'if.occ': 'это повтор части номер {b}',
    'if.lastPart': 'идёт последняя часть песни', 'if.lastPartNo': 'идёт не последняя часть песни',
    'if.label': 'в подписи слайда есть {b}', 'if.text': 'в тексте слайда есть {b}',
    'if.layer.any': 'на {layer|верхнем слое} что-то показано', 'if.layer.one': 'в слое {layer} что-то показано',
    'if.layerNo.any': '{layer|верхний слой} пуст', 'if.layerNo.one': 'слой {layer} пуст',
    'if.video': 'видео сейчас играет', 'if.videoNo': 'видео сейчас не играет',
    'if.music': 'играет музыка', 'if.musicNo': 'музыка не играет',
    'if.bible': 'на экране Библия', 'if.bibleNo': 'на экране не Библия',
    'if.output': 'вывод в зал включён', 'if.outputNo': 'вывод в зал выключен',
    'if.timer': 'таймер {timer} идёт', 'if.timerNo': 'таймер {timer} стоит',
    'if.over': 'время таймера {timer} вышло', 'if.overNo': 'время таймера {timer} ещё не вышло',
    'if.timerLeft': 'на таймере {timer} осталось {b} с или меньше',

    'act.showItem.first': 'показать презентацию {item}',
    'act.showItem.n': 'показать слайд номер {n} презентации {item}',
    'act.showItem.label': 'показать слайд {label} презентации {item}',
    'act.openSong.show': 'открыть и показать песню {song}',
    'act.openSong.part': 'открыть песню {song} и показать часть {part}',
    'act.openSong.open': 'открыть песню {song}, не показывая на экране',
    'act.goSlide.next': 'перейти к {mode|следующему слайду}',
    'act.goSlide.prev': 'вернуться к {mode|предыдущему слайду}',
    'act.goSlide.first': 'перейти к {mode|первому слайду}',
    'act.goSlide.last': 'перейти к {mode|последнему слайду}',
    'act.goSlide.n': 'перейти к слайду номер {n}',
    'act.goSlide.label': 'перейти к части {label}',
    'act.goSlide.nextItem': 'перейти к {mode|следующему пункту плейлиста}',
    'act.goSlide.prevItem': 'вернуться к {mode|предыдущему пункту плейлиста}',
    'act.theme.shownOne': 'поставить тему {theme} {to|презентации на экране}',
    'act.theme.shownNone': 'вернуть {theme|обычную тему} {to|презентации на экране}',
    'act.theme.slideOne': 'поставить тему {theme} {to|слайду на экране}',
    'act.theme.slideNone': 'вернуть {theme|обычную тему} {to|слайду на экране}',
    'act.theme.kindOne': 'сделать тему {theme} {to|темой по умолчанию} для: {kind}',
    'act.theme.kindNone': 'убрать {theme|тему} {to|по умолчанию} для: {kind}',
    'act.media.stay': 'показать файл {file}',
    'act.media.loop': 'показать файл {file} и {after|повторять по кругу}',
    'act.media.clear': 'показать файл {file} и {after|убрать, когда закончится}',
    'act.live': 'показать источник {src}',
    'act.clearLayer.any': 'очистить {layer|все слои}',
    'act.clearLayer.one': 'очистить слой {layer}',
    'act.layerSet.show': 'показать слой {layer}',
    'act.layerSet.hide': 'скрыть слой {layer}',
    'act.layerSet.toggle': 'скрыть слой {layer}, а если он скрыт — показать',
    'act.layerSet.opacity': 'сделать слой {layer} видимым на {v}%',
    'act.layerSet.opacityT': 'плавно, за {sec} с, сделать слой {layer} видимым на {v}%',
    'act.layerSet.volume': 'поставить громкость слоя {layer} на {v}%',
    'act.layerSet.volumeT': 'плавно, за {sec} с, довести громкость слоя {layer} до {v}%',
    'act.layerSet.pause': 'поставить слой {layer} на паузу',
    'act.layerSet.play': 'снять слой {layer} с паузы',
    'act.volume.music': 'поставить громкость музыки на {v}%',
    'act.volume.musicT': 'плавно, за {sec} с, довести громкость музыки до {v}%',
    'act.volume.video': 'поставить громкость видео на {v}%',
    'act.volume.videoT': 'плавно, за {sec} с, довести громкость видео до {v}%',
    'act.volume.layer': 'поставить громкость слоя {layer} на {v}%',
    'act.volume.layerT': 'плавно, за {sec} с, довести громкость слоя {layer} до {v}%',
    'act.stop.all': 'остановить {what|музыку и видео}', 'act.stop.music': 'остановить {what|музыку}', 'act.stop.video': 'остановить {what|видео}',
    'act.music.play': '{what|включить музыку}', 'act.music.pause': '{what|поставить музыку на паузу}',
    'act.music.next': '{what|включить следующую песню}', 'act.music.prev': '{what|включить предыдущую песню}', 'act.music.file': 'включить музыку из файла {file}',
    'act.plAdd.itemCur': 'добавить презентацию {item} в {pl|открытый плейлист}',
    'act.plAdd.itemOne': 'добавить презентацию {item} в плейлист {pl}',
    'act.plAdd.fileCur': 'добавить файл {file} в {pl|открытый плейлист}',
    'act.plAdd.fileOne': 'добавить файл {file} в плейлист {pl}',
    'act.output.on': '{mode|включить} вывод в зал', 'act.output.off': '{mode|выключить} вывод в зал', 'act.output.toggle': '{mode|переключить} вывод в зал',
    'act.command': 'выполнить команду {act}',
    'act.bible': 'показать место Писания {ref}', 'act.bibleTr': 'открыть перевод Библии {tr}',
    'act.macro.go': 'запустить макрос {macro}', 'act.macro.wait': 'запустить макрос {macro} и дождаться его конца',
    'act.message': 'написать оператору {text}',
    'act.stageLayout.setAll': 'поставить на {screen|все сцены} макет {layout}',
    'act.stageLayout.setOne': 'поставить на сцену {screen} макет {layout}',
    'act.stageLayout.toggleAll': 'менять на {screen|всех сценах} макет {layout} и прежний',
    'act.stageLayout.toggleOne': 'менять на сцене {screen} макет {layout} и прежний',
    'act.screenShow.on': '{what|включить} экран {screen}', 'act.screenShow.off': '{what|выключить} экран {screen}', 'act.screenShow.toggle': '{what|переключить} экран {screen}',
    'act.stageMsg.show': 'показать на сцене сообщение {text}', 'act.stageMsg.clear': '{mode|убрать} сообщение со сцены',
    'act.show2.start': '{cmd|включить} второй показ',
    'act.show2.stop': '{cmd|убрать} второй показ',
    'act.show2.next': 'во втором показе — {cmd|следующий слайд}',
    'act.show2.prev': 'во втором показе — {cmd|предыдущий слайд}',
    'act.timer.start': '{cmd|пустить} таймер {timer}', 'act.timer.pause': '{cmd|поставить на паузу} таймер {timer}', 'act.timer.toggle': '{cmd|пустить или остановить} таймер {timer}',
    'act.timer.reset': '{cmd|сбросить} таймер {timer}', 'act.timer.restart': '{cmd|запустить сначала} таймер {timer}',
    'act.timer.startMin': 'поставить на таймере {timer} {min} мин и {cmd|пустить}', 'act.timer.pauseMin': 'поставить на таймере {timer} {min} мин и {cmd|паузу}',
    'act.timer.toggleMin': 'поставить на таймере {timer} {min} мин и {cmd|пустить или остановить}', 'act.timer.resetMin': 'поставить на таймере {timer} {min} мин и {cmd|сбросить его}',
    'act.timer.restartMin': 'поставить на таймере {timer} {min} мин и {cmd|запустить сначала}',
    'act.c.clear.all': 'очистить {what|весь экран}', 'act.c.clear.one': 'убрать с экрана слой {what}',
    'act.c.freeze.on': '{on|включить} стоп-кадр в зале', 'act.c.freeze.off': '{on|выключить} стоп-кадр в зале', 'act.c.freeze.toggle': '{on|переключить} стоп-кадр в зале',
    'act.c.hall.on': '{on|включить} группу экранов «Зал»', 'act.c.hall.off': '{on|выключить} группу экранов «Зал»', 'act.c.hall.toggle': '{on|переключить} группу экранов «Зал»',
    'act.c.stage.on': '{on|включить} группу экранов «Сцена»', 'act.c.stage.off': '{on|выключить} группу экранов «Сцена»', 'act.c.stage.toggle': '{on|переключить} группу экранов «Сцена»',
    'act.c.bible.next': 'показать следующий стих', 'act.c.bible.prev': 'показать предыдущий стих',
    'act.c.music.vol': 'изменить громкость музыки на {d}%', 'act.c.video.vol': 'изменить громкость видео на {d}%',
    'act.c.music.mute.on': '{on|выключить} звук музыки', 'act.c.music.mute.off': '{on|вернуть} звук музыки', 'act.c.music.mute.toggle': '{on|выключить или вернуть} звук музыки',
    'act.c.video.play': 'пустить видео, а если оно играет — поставить на паузу',
    'act.c.video.mute.on': '{on|выключить} звук видео', 'act.c.video.mute.off': '{on|вернуть} звук видео', 'act.c.video.mute.toggle': '{on|выключить или вернуть} звук видео',
    'act.c.plate.one': 'показать плашку {id}', 'act.c.plate.none': '{id|убрать плашку}',
    'act.http': 'отправить веб-запрос на адрес {url}',
    'log.delay': 'подождать {sec} с',
    'log.wait.slide': 'дождаться {ev|следующего слайда}', 'log.wait.part': 'дождаться {ev|следующей части песни}', 'log.wait.song': 'дождаться {ev|следующей песни}',
    'log.wait.videoEnd': 'дождаться {ev|конца видео}', 'log.wait.layerOff': 'дождаться {ev|очистки слоя}', 'log.wait.bible': 'дождаться {ev|стиха Библии}',
    'log.wait.key': 'дождаться {ev|нажатия любого сочетания клавиш}', 'log.wait.output': 'дождаться {ev|включения или выключения вывода в зал}',
  },
});

/* ===== English — запасной для языков, которых ещё нет ===== */
McPhrase.lang('en', {
  ui: {
    quotes: ['“', '”'], pick: 'choose', when0: 'When…', nothing: 'do nothing', sec: 's',
    full: '{when}, {do}', fullIf: '{when}, if {if}, {do}', fullElse: '{s}; otherwise, {do}', and: '{a} and {b}', then: '{a}, then {b}',
    ifLine: 'if {c}', ifMore: 'and if {c}', doLine: 'do this:', elseLine: 'otherwise:', other: 'run: {name}',
  },
  t: {
    'trig.manual': 'When the macro is started with its button or key',
    'trig.key': 'When the {key} key is pressed',
    'trig.bound': 'When a slide, song or file with this macro is shown',
    'trig.slide.any': 'When {kind|any slide} is shown',
    'trig.slide.text': 'When {kind|a slide with song lyrics} is shown',
    'trig.slide.bible': 'When {kind|a Bible slide} is shown',
    'trig.slide.image': 'When {kind|a picture} is shown',
    'trig.slide.video': 'When {kind|a video} is shown',
    'trig.slide.custom': 'When {kind|a custom slide} is shown',
    'trig.slide.live': 'When {kind|a camera or another source} is shown',
    'trig.slide.audio': 'When {kind|music from the playlist} is started',
    'trig.slide.num': 'When slide number {num} of {item|any presentation} is shown',
    'trig.slide.label': 'When a slide labelled {label} is shown',
    'trig.slide.item': 'When {num|any slide} of the presentation {item} is shown',
    'trig.slide.itemNum': 'When slide number {num} of the presentation {item} is shown',
    'trig.slide.itemLabel': 'When a slide labelled {label} in the presentation {item} is shown',
    'trig.song.any': 'When {song|any song} starts',
    'trig.song.one': 'When the song {song} starts',
    'trig.part.any': 'When {part|a new part} of {song|any song} starts',
    'trig.part.Part': 'When the part {part} of {song|any song} starts',
    'trig.part.song': 'When {part|a new part} of the song {song} starts',
    'trig.part.songPart': 'When the part {part} of the song {song} starts',
    'trig.lastPart.any': 'When the last part of {song|any song} starts',
    'trig.lastPart.one': 'When the last part of the song {song} starts',
    'trig.presEnd.lastAny': 'When {mode|the last slide} of {item|any presentation} is shown',
    'trig.presEnd.lastOne': 'When {mode|the last slide} of the presentation {item} is shown',
    'trig.presEnd.leaveAny': 'When {mode|after the last slide} of {item|any presentation} you move on to another item',
    'trig.presEnd.leaveOne': 'When {mode|after the last slide} of the presentation {item} you move on to another item',
    'trig.video.start': 'When {ev|a new video appears on screen}',
    'trig.video.play': 'When {ev|the video starts playing}',
    'trig.video.pause': 'When {ev|the video is paused}',
    'trig.video.ended': 'When {ev|the video ends}',
    'trig.layer.onAny': 'When something appears in {layer|any layer} {ev|that was empty}',
    'trig.layer.onOne': 'When something appears in the layer {layer} {ev|that was empty}',
    'trig.layer.changeAny': 'When {ev|something new is shown} in {layer|any layer}',
    'trig.layer.changeOne': 'When {ev|something new is shown} in the layer {layer}',
    'trig.layer.offAny': 'When {layer|any layer} {ev|is cleared}',
    'trig.layer.offOne': 'When the layer {layer} {ev|is cleared}',
    'trig.plAdd.any': 'When an item is added to {pl|any playlist}',
    'trig.plAdd.one': 'When an item is added to the playlist {pl}',
    'trig.bible.any': 'When {ref|any Bible verse} is shown',
    'trig.bible.one': 'When the Bible passage {ref} is shown',
    'trig.media.any': 'When {name|any photo or video} is shown',
    'trig.media.one': 'When a file with {name} in its name is shown',
    'trig.time.any': 'When the clock shows {at}, {day|every day}',
    'trig.time.one': 'When the clock shows {at}, {day}',
    'trig.timer.end': 'When the timer {timer} {ev|runs out}',
    'trig.timer.left': 'When the timer {timer} {ev|has} {sec} s left',
    'trig.mark.any': 'When the video reaches {name|any marker}',
    'trig.mark.one': 'When the video reaches the marker {name}',
    'trig.output.on': 'When the hall output is {ev|turned on}',
    'trig.output.off': 'When the hall output is {ev|turned off}',
    'trig.device.any': 'When {name|any signal} arrives from a deck or device',
    'trig.device.one': 'When the signal {name} arrives from a deck or device',

    'if.lastSlide': 'the last slide is on screen', 'if.lastSlideNo': 'the slide on screen is not the last one',
    'if.left': { n: 'b', one: '{b} slide or fewer is left', other: '{b} slides or fewer are left' },
    'if.song': 'a song is on screen', 'if.songNo': 'no song is on screen',
    'if.part': 'the current part is {b}', 'if.occ': 'this is repeat number {b} of the part',
    'if.lastPart': 'the last part of the song is on', 'if.lastPartNo': 'the current part of the song is not the last one',
    'if.label': 'the slide label contains {b}', 'if.text': 'the slide text contains {b}',
    'if.layer.any': 'something is shown in {layer|the top layer}', 'if.layer.one': 'something is shown in the layer {layer}',
    'if.layerNo.any': '{layer|the top layer} is empty', 'if.layerNo.one': 'the layer {layer} is empty',
    'if.video': 'a video is playing', 'if.videoNo': 'no video is playing',
    'if.music': 'music is playing', 'if.musicNo': 'no music is playing',
    'if.bible': 'the Bible is on screen', 'if.bibleNo': 'the Bible is not on screen',
    'if.output': 'the hall output is on', 'if.outputNo': 'the hall output is off',
    'if.timer': 'the timer {timer} is running', 'if.timerNo': 'the timer {timer} is not running',
    'if.over': 'the timer {timer} has run out', 'if.overNo': 'the timer {timer} has not run out yet',
    'if.timerLeft': 'the timer {timer} has {b} s or less left',

    'act.showItem.first': 'show the presentation {item}',
    'act.showItem.n': 'show slide number {n} of the presentation {item}',
    'act.showItem.label': 'show the slide {label} of the presentation {item}',
    'act.openSong.show': 'open and show the song {song}',
    'act.openSong.part': 'open the song {song} and show the part {part}',
    'act.openSong.open': 'open the song {song} without showing it on screen',
    'act.goSlide.next': 'go to {mode|the next slide}',
    'act.goSlide.prev': 'go back to {mode|the previous slide}',
    'act.goSlide.first': 'go to {mode|the first slide}',
    'act.goSlide.last': 'go to {mode|the last slide}',
    'act.goSlide.n': 'go to slide number {n}',
    'act.goSlide.label': 'go to the part {label}',
    'act.goSlide.nextItem': 'go to {mode|the next playlist item}',
    'act.goSlide.prevItem': 'go back to {mode|the previous playlist item}',
    'act.theme.shownOne': 'apply the theme {theme} to {to|the presentation on screen}',
    'act.theme.shownNone': 'restore {theme|the usual theme} of {to|the presentation on screen}',
    'act.theme.slideOne': 'apply the theme {theme} to {to|the slide on screen}',
    'act.theme.slideNone': 'restore {theme|the usual theme} of {to|the slide on screen}',
    'act.theme.kindOne': 'make the theme {theme} {to|the default} for: {kind}',
    'act.theme.kindNone': 'remove {to|the default} {theme|theme} for: {kind}',
    'act.media.stay': 'show the file {file}',
    'act.media.loop': 'show the file {file} and {after|repeat it}',
    'act.media.clear': 'show the file {file} and {after|remove it when it ends}',
    'act.live': 'show the source {src}',
    'act.clearLayer.any': 'clear {layer|all layers}',
    'act.clearLayer.one': 'clear the layer {layer}',
    'act.layerSet.show': 'show the layer {layer}',
    'act.layerSet.hide': 'hide the layer {layer}',
    'act.layerSet.toggle': 'hide the layer {layer}, or show it if it is hidden',
    'act.layerSet.opacity': 'make the layer {layer} {v}% visible',
    'act.layerSet.opacityT': 'smoothly make the layer {layer} {v}% visible over {sec} s',
    'act.layerSet.volume': 'set the volume of the layer {layer} to {v}%',
    'act.layerSet.volumeT': 'smoothly bring the volume of the layer {layer} to {v}% over {sec} s',
    'act.layerSet.pause': 'pause the layer {layer}',
    'act.layerSet.play': 'resume the layer {layer}',
    'act.volume.music': 'set the music volume to {v}%',
    'act.volume.musicT': 'smoothly bring the music volume to {v}% over {sec} s',
    'act.volume.video': 'set the video volume to {v}%',
    'act.volume.videoT': 'smoothly bring the video volume to {v}% over {sec} s',
    'act.volume.layer': 'set the volume of the layer {layer} to {v}%',
    'act.volume.layerT': 'smoothly bring the volume of the layer {layer} to {v}% over {sec} s',
    'act.stop.all': 'stop {what|the music and video}', 'act.stop.music': 'stop {what|the music}', 'act.stop.video': 'stop {what|the video}',
    'act.music.play': '{what|play the music}', 'act.music.pause': '{what|pause the music}',
    'act.music.next': '{what|play the next track}', 'act.music.prev': '{what|play the previous track}', 'act.music.file': 'play music from the file {file}',
    'act.plAdd.itemCur': 'add the presentation {item} to {pl|the open playlist}',
    'act.plAdd.itemOne': 'add the presentation {item} to the playlist {pl}',
    'act.plAdd.fileCur': 'add the file {file} to {pl|the open playlist}',
    'act.plAdd.fileOne': 'add the file {file} to the playlist {pl}',
    'act.output.on': '{mode|turn on} the hall output', 'act.output.off': '{mode|turn off} the hall output', 'act.output.toggle': '{mode|switch} the hall output',
    'act.command': 'run the command {act}',
    'act.bible': 'show the Bible passage {ref}', 'act.bibleTr': 'open the Bible translation {tr}',
    'act.macro.go': 'run the macro {macro}', 'act.macro.wait': 'run the macro {macro} and wait until it ends',
    'act.message': 'tell the operator {text}',
    'act.stageLayout.setAll': 'put the layout {layout} on {screen|all stage screens}',
    'act.stageLayout.setOne': 'put the layout {layout} on the stage screen {screen}',
    'act.stageLayout.toggleAll': 'switch {screen|all stage screens} between the layout {layout} and the previous one',
    'act.stageLayout.toggleOne': 'switch the stage screen {screen} between the layout {layout} and the previous one',
    'act.screenShow.on': '{what|turn on} the screen {screen}', 'act.screenShow.off': '{what|turn off} the screen {screen}', 'act.screenShow.toggle': '{what|switch} the screen {screen}',
    'act.stageMsg.show': 'show the message {text} on stage', 'act.stageMsg.clear': '{mode|remove} the message from the stage',
    'act.show2.start': '{cmd|start} the second show',
    'act.show2.stop': '{cmd|stop} the second show',
    'act.show2.next': 'go to the {cmd|next slide} in the second show',
    'act.show2.prev': 'go to the {cmd|previous slide} in the second show',
    'act.timer.start': '{cmd|start} the timer {timer}', 'act.timer.pause': '{cmd|pause} the timer {timer}', 'act.timer.toggle': '{cmd|start or pause} the timer {timer}',
    'act.timer.reset': '{cmd|reset} the timer {timer}', 'act.timer.restart': '{cmd|restart} the timer {timer}',
    'act.timer.startMin': 'set the timer {timer} to {min} min and {cmd|start it}', 'act.timer.pauseMin': 'set the timer {timer} to {min} min and {cmd|pause it}',
    'act.timer.toggleMin': 'set the timer {timer} to {min} min and {cmd|start or pause it}', 'act.timer.resetMin': 'set the timer {timer} to {min} min and {cmd|reset it}',
    'act.timer.restartMin': 'set the timer {timer} to {min} min and {cmd|restart it}',
    'act.c.clear.all': 'clear {what|the whole screen}', 'act.c.clear.one': 'remove the layer {what} from the screen',
    'act.c.freeze.on': '{on|turn on} the freeze frame in the hall', 'act.c.freeze.off': '{on|turn off} the freeze frame in the hall', 'act.c.freeze.toggle': '{on|switch} the freeze frame in the hall',
    'act.c.hall.on': '{on|turn on} the “Hall” screen group', 'act.c.hall.off': '{on|turn off} the “Hall” screen group', 'act.c.hall.toggle': '{on|switch} the “Hall” screen group',
    'act.c.stage.on': '{on|turn on} the “Stage” screen group', 'act.c.stage.off': '{on|turn off} the “Stage” screen group', 'act.c.stage.toggle': '{on|switch} the “Stage” screen group',
    'act.c.bible.next': 'show the next verse', 'act.c.bible.prev': 'show the previous verse',
    'act.c.music.vol': 'change the music volume by {d}%', 'act.c.video.vol': 'change the video volume by {d}%',
    'act.c.music.mute.on': '{on|mute} the music', 'act.c.music.mute.off': '{on|unmute} the music', 'act.c.music.mute.toggle': '{on|mute or unmute} the music',
    'act.c.video.play': 'play the video, or pause it if it is playing',
    'act.c.video.mute.on': '{on|mute} the video', 'act.c.video.mute.off': '{on|unmute} the video', 'act.c.video.mute.toggle': '{on|mute or unmute} the video',
    'act.c.plate.one': 'show the lower third {id}', 'act.c.plate.none': '{id|hide the lower third}',
    'act.http': 'send a web request to {url}',
    'log.delay': 'wait {sec} s',
    'log.wait.slide': 'wait for {ev|the next slide}', 'log.wait.part': 'wait for {ev|the next part of the song}', 'log.wait.song': 'wait for {ev|the next song}',
    'log.wait.videoEnd': 'wait for {ev|the end of the video}', 'log.wait.layerOff': 'wait for {ev|a layer to be cleared}', 'log.wait.bible': 'wait for {ev|a Bible verse}',
    'log.wait.key': 'wait for {ev|any keyboard shortcut}', 'log.wait.output': 'wait for {ev|the hall output to be turned on or off}',
  },
});

/* ===== Eesti ===== */
McPhrase.lang('et', {
  ui: {
    quotes: ['„', '“'], pick: 'vali', when0: 'Kui…', nothing: 'ära tee midagi', sec: 's',
    full: '{when}, siis {do}', fullIf: '{when} ja {if}, siis {do}', fullElse: '{s}; muidu {do}', and: '{a} ja {b}', then: '{a}, seejärel {b}',
    ifLine: 'ja {c}', ifMore: 'ja {c}', doLine: 'siis:', elseLine: 'muidu:', other: 'käivita: {name}',
  },
  t: {
    'trig.manual': 'Kui makro käivitatakse nupu või selle klahviga',
    'trig.key': 'Kui vajutatakse klahvi {key}',
    'trig.bound': 'Kui näidatakse slaidi, laulu või faili, millel on see makro',
    'trig.slide.any': 'Kui näidatakse {kind|mis tahes slaidi}',
    'trig.slide.text': 'Kui näidatakse {kind|laulusõnadega slaidi}',
    'trig.slide.bible': 'Kui näidatakse {kind|piiblislaidi}',
    'trig.slide.image': 'Kui näidatakse {kind|pilti}',
    'trig.slide.video': 'Kui näidatakse {kind|videot}',
    'trig.slide.custom': 'Kui näidatakse {kind|oma slaidi}',
    'trig.slide.live': 'Kui näidatakse {kind|kaamerat või muud allikat}',
    'trig.slide.audio': 'Kui käivitatakse {kind|esitusloendi muusika}',
    'trig.slide.num': 'Kui näidatakse {item|mis tahes esitluse} slaidi number {num}',
    'trig.slide.label': 'Kui näidatakse slaidi, mille silt on {label}',
    'trig.slide.item': 'Kui esitlusest {item} näidatakse {num|mis tahes slaidi}',
    'trig.slide.itemNum': 'Kui esitlusest {item} näidatakse slaidi number {num}',
    'trig.slide.itemLabel': 'Kui esitlusest {item} näidatakse slaidi, mille silt on {label}',
    'trig.song.any': 'Kui algab {song|mis tahes laul}',
    'trig.song.one': 'Kui algab laul {song}',
    'trig.part.any': 'Kui {song|mis tahes laulus} algab {part|uus osa}',
    'trig.part.Part': 'Kui {song|mis tahes laulus} algab osa {part}',
    'trig.part.song': 'Kui laulus {song} algab {part|uus osa}',
    'trig.part.songPart': 'Kui laulus {song} algab osa {part}',
    'trig.lastPart.any': 'Kui {song|mis tahes laulus} algab viimane osa',
    'trig.lastPart.one': 'Kui laulus {song} algab viimane osa',
    'trig.presEnd.lastAny': 'Kui näidatakse {item|mis tahes esitluse} {mode|viimast slaidi}',
    'trig.presEnd.lastOne': 'Kui esitlusest {item} näidatakse {mode|viimast slaidi}',
    'trig.presEnd.leaveAny': 'Kui {item|mis tahes esitluse} {mode|viimase slaidi järel} minnakse edasi teise punkti juurde',
    'trig.presEnd.leaveOne': 'Kui esitluse {item} {mode|viimase slaidi järel} minnakse edasi teise punkti juurde',
    'trig.video.start': 'Kui {ev|ekraanile ilmub uus video}',
    'trig.video.play': 'Kui {ev|video hakkab mängima}',
    'trig.video.pause': 'Kui {ev|video pannakse pausile}',
    'trig.video.ended': 'Kui {ev|video lõpeb}',
    'trig.layer.onAny': 'Kui {layer|mis tahes} {ev|varem tühjas kihis} ilmub midagi',
    'trig.layer.onOne': 'Kui {ev|varem tühjas} kihis {layer} ilmub midagi',
    'trig.layer.changeAny': 'Kui {layer|mis tahes kihis} {ev|näidatakse midagi uut}',
    'trig.layer.changeOne': 'Kui kihis {layer} {ev|näidatakse midagi uut}',
    'trig.layer.offAny': 'Kui {layer|mis tahes kiht} {ev|tühjendatakse}',
    'trig.layer.offOne': 'Kui kiht {layer} {ev|tühjendatakse}',
    'trig.plAdd.any': 'Kui {pl|mis tahes esitusloendisse} lisatakse punkt',
    'trig.plAdd.one': 'Kui esitusloendisse {pl} lisatakse punkt',
    'trig.bible.any': 'Kui näidatakse {ref|mis tahes piiblisalmi}',
    'trig.bible.one': 'Kui näidatakse piiblikohta {ref}',
    'trig.media.any': 'Kui näidatakse {name|mis tahes fotot või videot}',
    'trig.media.one': 'Kui näidatakse faili, mille nimes on {name}',
    'trig.time.any': 'Kui kell on {at}, {day|iga päev}',
    'trig.time.one': 'Kui kell on {at}, {day}',
    'trig.timer.end': 'Kui taimeri {timer} {ev|aeg saab läbi}',
    'trig.timer.left': 'Kui taimeril {timer} {ev|on jäänud} {sec} s',
    'trig.mark.any': 'Kui video jõuab {name|mis tahes märgiseni}',
    'trig.mark.one': 'Kui video jõuab märgiseni {name}',
    'trig.output.on': 'Kui saali väljund {ev|lülitatakse sisse}',
    'trig.output.off': 'Kui saali väljund {ev|lülitatakse välja}',
    'trig.device.any': 'Kui puldist või seadmest tuleb {name|mis tahes signaal}',
    'trig.device.one': 'Kui puldist või seadmest tuleb signaal {name}',

    'if.lastSlide': 'ekraanil on viimane slaid', 'if.lastSlideNo': 'ekraanil ei ole viimane slaid',
    'if.left': { n: 'b', one: 'lõpuni on jäänud {b} slaid või vähem', other: 'lõpuni on jäänud {b} slaidi või vähem' },
    'if.song': 'ekraanil on laul', 'if.songNo': 'ekraanil ei ole laulu',
    'if.part': 'praegu kõlab osa {b}', 'if.occ': 'see on osa kordus number {b}',
    'if.lastPart': 'käib laulu viimane osa', 'if.lastPartNo': 'praegune osa ei ole laulu viimane',
    'if.label': 'slaidi sildis on {b}', 'if.text': 'slaidi tekstis on {b}',
    'if.layer.any': '{layer|ülemises kihis} näidatakse midagi', 'if.layer.one': 'kihis {layer} näidatakse midagi',
    'if.layerNo.any': '{layer|ülemine kiht} on tühi', 'if.layerNo.one': 'kiht {layer} on tühi',
    'if.video': 'video mängib', 'if.videoNo': 'video ei mängi',
    'if.music': 'muusika mängib', 'if.musicNo': 'muusika ei mängi',
    'if.bible': 'ekraanil on Piibel', 'if.bibleNo': 'ekraanil ei ole Piiblit',
    'if.output': 'saali väljund on sees', 'if.outputNo': 'saali väljund on väljas',
    'if.timer': 'taimer {timer} käib', 'if.timerNo': 'taimer {timer} seisab',
    'if.over': 'taimeri {timer} aeg on läbi', 'if.overNo': 'taimeri {timer} aeg ei ole veel läbi',
    'if.timerLeft': 'taimeril {timer} on jäänud {b} s või vähem',

    'act.showItem.first': 'näita esitlust {item}',
    'act.showItem.n': 'näita esitlusest {item} slaidi number {n}',
    'act.showItem.label': 'näita esitlusest {item} slaidi {label}',
    'act.openSong.show': 'ava ja näita laulu {song}',
    'act.openSong.part': 'ava laul {song} ja näita osa {part}',
    'act.openSong.open': 'ava laul {song} ilma ekraanil näitamata',
    'act.goSlide.next': 'mine {mode|järgmisele slaidile}',
    'act.goSlide.prev': 'mine tagasi {mode|eelmisele slaidile}',
    'act.goSlide.first': 'mine {mode|esimesele slaidile}',
    'act.goSlide.last': 'mine {mode|viimasele slaidile}',
    'act.goSlide.n': 'mine slaidile number {n}',
    'act.goSlide.label': 'mine osa {label} juurde',
    'act.goSlide.nextItem': 'mine {mode|esitusloendi järgmise punkti juurde}',
    'act.goSlide.prevItem': 'mine tagasi {mode|esitusloendi eelmise punkti juurde}',
    'act.theme.shownOne': 'määra {to|ekraanil olevale esitlusele} teema {theme}',
    'act.theme.shownNone': 'taasta {to|ekraanil oleva esitluse} {theme|tavaline teema}',
    'act.theme.slideOne': 'määra {to|ekraanil olevale slaidile} teema {theme}',
    'act.theme.slideNone': 'taasta {to|ekraanil oleva slaidi} {theme|tavaline teema}',
    'act.theme.kindOne': 'määra teema {theme} {to|vaiketeemaks}: {kind}',
    'act.theme.kindNone': 'eemalda {to|vaikimisi} {theme|teema}: {kind}',
    'act.media.stay': 'näita faili {file}',
    'act.media.loop': 'näita faili {file} ja {after|korda seda}',
    'act.media.clear': 'näita faili {file} ja {after|eemalda see, kui lõpeb}',
    'act.live': 'näita allikat {src}',
    'act.clearLayer.any': 'tühjenda {layer|kõik kihid}',
    'act.clearLayer.one': 'tühjenda kiht {layer}',
    'act.layerSet.show': 'näita kihti {layer}',
    'act.layerSet.hide': 'peida kiht {layer}',
    'act.layerSet.toggle': 'peida kiht {layer} või näita seda, kui see on peidus',
    'act.layerSet.opacity': 'tee kiht {layer} nähtavaks {v}% ulatuses',
    'act.layerSet.opacityT': 'tee kiht {layer} sujuvalt {sec} s jooksul nähtavaks {v}% ulatuses',
    'act.layerSet.volume': 'määra kihi {layer} helitugevuseks {v}%',
    'act.layerSet.volumeT': 'vii kihi {layer} helitugevus sujuvalt {sec} s jooksul tasemele {v}%',
    'act.layerSet.pause': 'pane kiht {layer} pausile',
    'act.layerSet.play': 'jätka kihi {layer} esitust',
    'act.volume.music': 'määra muusika helitugevuseks {v}%',
    'act.volume.musicT': 'vii muusika helitugevus sujuvalt {sec} s jooksul tasemele {v}%',
    'act.volume.video': 'määra video helitugevuseks {v}%',
    'act.volume.videoT': 'vii video helitugevus sujuvalt {sec} s jooksul tasemele {v}%',
    'act.volume.layer': 'määra kihi {layer} helitugevuseks {v}%',
    'act.volume.layerT': 'vii kihi {layer} helitugevus sujuvalt {sec} s jooksul tasemele {v}%',
    'act.stop.all': 'peata {what|muusika ja video}', 'act.stop.music': 'peata {what|muusika}', 'act.stop.video': 'peata {what|video}',
    'act.music.play': '{what|pane muusika mängima}', 'act.music.pause': '{what|pane muusika pausile}',
    'act.music.next': '{what|mängi järgmist lugu}', 'act.music.prev': '{what|mängi eelmist lugu}', 'act.music.file': 'mängi muusikat failist {file}',
    'act.plAdd.itemCur': 'lisa esitlus {item} {pl|avatud esitusloendisse}',
    'act.plAdd.itemOne': 'lisa esitlus {item} esitusloendisse {pl}',
    'act.plAdd.fileCur': 'lisa fail {file} {pl|avatud esitusloendisse}',
    'act.plAdd.fileOne': 'lisa fail {file} esitusloendisse {pl}',
    'act.output.on': 'lülita saali väljund {mode|sisse}', 'act.output.off': 'lülita saali väljund {mode|välja}', 'act.output.toggle': 'lülita saali väljund {mode|sisse või välja}',
    'act.command': 'täida käsk {act}',
    'act.bible': 'näita piiblikohta {ref}', 'act.bibleTr': 'ava piiblitõlge {tr}',
    'act.macro.go': 'käivita makro {macro}', 'act.macro.wait': 'käivita makro {macro} ja oota selle lõppu',
    'act.message': 'teata operaatorile {text}',
    'act.stageLayout.setAll': 'pane {screen|kõigile lavaekraanidele} paigutus {layout}',
    'act.stageLayout.setOne': 'pane lavaekraanile {screen} paigutus {layout}',
    'act.stageLayout.toggleAll': 'vaheta {screen|kõigil lavaekraanidel} paigutust {layout} ja eelmist',
    'act.stageLayout.toggleOne': 'vaheta lavaekraanil {screen} paigutust {layout} ja eelmist',
    'act.screenShow.on': 'lülita ekraan {screen} {what|sisse}', 'act.screenShow.off': 'lülita ekraan {screen} {what|välja}', 'act.screenShow.toggle': 'lülita ekraan {screen} {what|sisse või välja}',
    'act.stageMsg.show': 'näita laval teadet {text}', 'act.stageMsg.clear': '{mode|eemalda} teade lavalt',
    'act.show2.start': '{cmd|käivita} teine näitamine',
    'act.show2.stop': '{cmd|peata} teine näitamine',
    'act.show2.next': 'teises näitamises — {cmd|järgmine slaid}',
    'act.show2.prev': 'teises näitamises — {cmd|eelmine slaid}',
    'act.timer.start': '{cmd|käivita} taimer {timer}', 'act.timer.pause': '{cmd|peata} taimer {timer}', 'act.timer.toggle': '{cmd|käivita või peata} taimer {timer}',
    'act.timer.reset': '{cmd|lähtesta} taimer {timer}', 'act.timer.restart': '{cmd|käivita algusest} taimer {timer}',
    'act.timer.startMin': 'sea taimerile {timer} {min} min ja {cmd|käivita}', 'act.timer.pauseMin': 'sea taimerile {timer} {min} min ja {cmd|peata}',
    'act.timer.toggleMin': 'sea taimerile {timer} {min} min ja {cmd|käivita või peata}', 'act.timer.resetMin': 'sea taimerile {timer} {min} min ja {cmd|lähtesta}',
    'act.timer.restartMin': 'sea taimerile {timer} {min} min ja {cmd|käivita algusest}',
    'act.c.clear.all': 'tühjenda {what|kogu ekraan}', 'act.c.clear.one': 'eemalda ekraanilt kiht {what}',
    'act.c.freeze.on': 'lülita saali seiskaader {on|sisse}', 'act.c.freeze.off': 'lülita saali seiskaader {on|välja}', 'act.c.freeze.toggle': 'lülita saali seiskaader {on|sisse või välja}',
    'act.c.hall.on': 'lülita ekraanirühm „Saal“ {on|sisse}', 'act.c.hall.off': 'lülita ekraanirühm „Saal“ {on|välja}', 'act.c.hall.toggle': 'lülita ekraanirühm „Saal“ {on|sisse või välja}',
    'act.c.stage.on': 'lülita ekraanirühm „Lava“ {on|sisse}', 'act.c.stage.off': 'lülita ekraanirühm „Lava“ {on|välja}', 'act.c.stage.toggle': 'lülita ekraanirühm „Lava“ {on|sisse või välja}',
    'act.c.bible.next': 'näita järgmist salmi', 'act.c.bible.prev': 'näita eelmist salmi',
    'act.c.music.vol': 'muuda muusika helitugevust {d}% võrra', 'act.c.video.vol': 'muuda video helitugevust {d}% võrra',
    'act.c.music.mute.on': 'lülita muusika heli {on|välja}', 'act.c.music.mute.off': 'lülita muusika heli {on|sisse}', 'act.c.music.mute.toggle': 'lülita muusika heli {on|välja või sisse}',
    'act.c.video.play': 'pane video mängima või pausile, kui see juba mängib',
    'act.c.video.mute.on': 'lülita video heli {on|välja}', 'act.c.video.mute.off': 'lülita video heli {on|sisse}', 'act.c.video.mute.toggle': 'lülita video heli {on|välja või sisse}',
    'act.c.plate.one': 'näita alariba {id}', 'act.c.plate.none': '{id|peida alariba}',
    'act.http': 'saada veebipäring aadressile {url}',
    'log.delay': 'oota {sec} s',
    'log.wait.slide': 'oota {ev|järgmist slaidi}', 'log.wait.part': 'oota {ev|laulu järgmist osa}', 'log.wait.song': 'oota {ev|järgmist laulu}',
    'log.wait.videoEnd': 'oota {ev|video lõppu}', 'log.wait.layerOff': 'oota {ev|kihi tühjendamist}', 'log.wait.bible': 'oota {ev|piiblisalmi}',
    'log.wait.key': 'oota {ev|mis tahes klahvikombinatsiooni}', 'log.wait.output': 'oota {ev|saali väljundi sisse- või väljalülitamist}',
  },
});

if (typeof module !== 'undefined') module.exports = McPhrase;
