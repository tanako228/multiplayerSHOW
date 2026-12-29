/* ---------- Второй показ: свой плейлист для фойе, трансляции и других экранов ----------
   Экран или сцена с «Показ: Второй» (screen.channel / scene.channel = '2') показывает не то, что в слоях, а этот показ:
   плейлист или одна презентация идут по кругу сами и не зависят от того, что оператор выводит в зал.
   lib.show2 = { src: 'pl:<id>' | 'lib:<id>' | 'item:<id>', auto, sec, cmd } — настройки; место в показе — только в памяти.
   Картинка уходит окнам вместе с настройками экранов (screens.js: scConfig → prog2, compose.js: prog2).
   Листает компьютер, где экраны. Управляющий им (удалённый режим) шлёт команду через lib.show2.cmd = { n, c }.
   Видео играет до конца (или до своего «Конца», videocut.js), остальное — auto.sec слайда или общее время. */
const Show2 = (() => {
  const st = { on: false, i: -1, sid: '', paused: false, seq: 0, content: null, tr: null };
  let timer = 0;
  let cmdSeen = null;
  const client = () => !!(window.wpIsClient && window.wpIsClient());
  const cfg = () => lib.show2 || (lib.show2 = { src: '', auto: true, sec: 10 });
  const sec = () => Math.max(1, Number(cfg().sec) || 10);

  // Слайды по порядку: музыка на экран не идёт
  function slides() {
    const [kind, id] = String(cfg().src || '').split(/:(.*)/s);
    let items = [];
    if (kind === 'item') items = [lib.items[id]];
    else if (kind === 'pl') items = ((lib.playlists.find((x) => x.id === id) || {}).entries || []).map((e) => lib.items[e.item]);
    else if (kind === 'lib') items = ((lib.libraries.find((x) => x.id === id) || {}).items || []).map((x) => lib.items[x]);
    return items.filter(Boolean).flatMap((item) => item.slides.filter((s) => s.k !== 'audio').map((slide) => ({ item, slide })));
  }
  const send = () => { st.seq = Date.now() * 100 + (st.seq % 100 + 1) % 100; scSend(); };

  // Сколько секунд слайд на экране; у видео — его длина (файл спрашиваем один раз)
  const lens = new Map();
  function videoLen(slide) {
    if (lens.has(slide.url)) return Promise.resolve(lens.get(slide.url));
    return new Promise((ok) => {
      const v = document.createElement('video');
      const end = (d) => { clearTimeout(t); v.removeAttribute('src'); v.load(); if (d) lens.set(slide.url, d); ok(d); };
      const t = setTimeout(() => end(0), 8000);
      v.preload = 'metadata';
      v.muted = true;
      v.addEventListener('loadedmetadata', () => end(Number.isFinite(v.duration) ? v.duration : 0), { once: true });
      v.addEventListener('error', () => end(0), { once: true });
      v.src = slide.url;
    });
  }
  async function arm(x, seq) {
    clearTimeout(timer);
    if (!st.on || st.paused || !cfg().auto || slides().length < 2) return;
    let s = Number(x.slide.autoSec) > 0 ? Number(x.slide.autoSec) : sec();
    if (x.slide.k === 'video') {
      const d = await videoLen(x.slide);
      if (seq !== st.seq || !st.on || st.paused) return; // пока спрашивали, слайд сменили
      const c = x.slide.cut || fileCut(x.slide.path) || {};
      if (d) s = Math.max(1, (c.out > 0 ? Math.min(c.out, d) : d) - (c.in || 0));
    }
    clearTimeout(timer);
    timer = setTimeout(() => { if (st.on && !st.paused) go(1); }, s * 1000);
  }

  function show(i) {
    const list = slides();
    if (!list.length) { stop(); flashStatus('Во втором показе нет слайдов: выберите плейлист', true); return; }
    st.i = ((i % list.length) + list.length) % list.length;
    const x = list[st.i];
    const c = contentOf(x.item, x.slide);
    if (c.type === 'video') c.loop = list.length < 2 || !cfg().auto || st.paused;
    st.on = true;
    st.sid = x.slide.id;
    st.content = c;
    st.tr = transition();
    send();
    arm(x, st.seq);
    paint();
  }
  // Плейлист могли поправить на ходу: место ищем по самому слайду
  function at() {
    const j = slides().findIndex((x) => x.slide.id === st.sid);
    return j >= 0 ? j : st.i;
  }
  const go = (d) => show(st.on ? at() + d : 0);
  function stop() {
    clearTimeout(timer);
    if (!st.on) return;
    Object.assign(st, { on: false, paused: false, i: -1, sid: '', content: null, tr: transition() });
    send();
    paint();
  }
  function pause() {
    st.paused = !st.paused;
    const x = slides()[at()];
    if (st.paused) clearTimeout(timer); else if (x) arm(x, st.seq);
    paint();
  }
  const run = (c) => ({ start: () => { st.paused = false; show(0); }, stop, next: () => go(1), prev: () => go(-1), play: () => (st.on ? pause() : show(0)) })[c]();
  function cmd(c) {
    if (!client()) { run(c); return; }
    const x = cfg();
    x.cmd = { n: ((x.cmd && x.cmd.n) || 0) + 1, c };
    saveLib();
    flashStatus('Команда отправлена компьютеру с экранами');
  }
  function start(src) {
    if (src) { cfg().src = src; saveLib(); }
    cmd('start');
    if (!targets().some((t) => t.o.channel === '2')) flashStatus('Второй показ идёт, но ни один экран его не показывает: «Второй показ» → «Экраны…»', true);
    paint();
  }

  /* ----- Раздел под «Предпросмотром» ----- */
  const targets = () => [...lib.screens.filter((s) => s.id !== 'main').map((o) => ({ o, scene: false })), ...lib.scenes.map((o) => ({ o, scene: true }))];
  function screensMenu(e) {
    const r = e.currentTarget.getBoundingClientRect();
    const list = targets();
    showMenu({ clientX: r.left, clientY: r.bottom + 4, anchor: r }, [
      { head: 'Где идёт второй показ' },
      ...list.map(({ o, scene }) => ({
        label: o.name || (scene ? 'Сцена' : 'Экран'), check: o.channel === '2', fn: () => {
          const v = o.channel === '2' ? '' : '2';
          if (scene) { o.channel = v; scSceneOutSet(o, true); } else scScreenSet(o, { channel: v }, true);
          saveLib();
          paint();
        },
      })),
      ...(list.length ? ['-'] : []),
      { label: list.length ? 'Открыть «Редактор сцен»' : 'Сначала добавьте экран: «Редактор сцен»', fn: () => openScreensTab() },
    ]);
  }
  let view = null;
  function paint() {
    if (typeof lib === 'undefined' || !lib || !lib.screens || !asShown('show2')) {
      if (view) { Compose.progUnmount(view); view = null; } // раздел закрыт — видео в нём не играет
      return;
    }
    if (!view) view = Compose.mount2($('s2View'));
    const c = cfg();
    const sel = $('s2Src');
    const opts = [['', '— выберите плейлист —'], ...lib.playlists.map((p) => ['pl:' + p.id, p.name]), ...lib.libraries.map((p) => ['lib:' + p.id, `Библиотека: ${p.name}`])];
    const one = String(c.src).startsWith('item:') && lib.items[c.src.slice(5)];
    if (one) opts.push([c.src, one.name]);
    const key = JSON.stringify(opts);
    if (sel.dataset.key !== key) { sel.dataset.key = key; sel.replaceChildren(...opts.map(([v, t]) => Object.assign(document.createElement('option'), { value: v, textContent: t }))); }
    sel.value = opts.some(([v]) => v === c.src) ? c.src : '';
    $('s2Auto').checked = !!c.auto;
    if (document.activeElement !== $('s2Sec')) $('s2Sec').value = String(sec());
    const list = slides();
    const x = st.on ? list[at()] : null;
    $('s2Pos').textContent = client() ? '' : x ? `${at() + 1} / ${list.length} · ${x.item.name}` : list.length ? `Слайдов: ${list.length}` : '';
    $('s2Pos').title = $('s2Pos').textContent;
    $('s2Play').textContent = st.on && !st.paused ? '❚❚' : '▶';
    $('s2Play').title = !st.on ? 'Показывать' : st.paused ? 'Листать дальше' : 'Не листать';
    $('s2Hint').textContent = client() ? 'Второй показ ведёт компьютер с экранами'
      : targets().some((t) => t.o.channel === '2') ? '' : 'Ни один экран пока не показывает второй показ — отметьте его в «Экраны…»';
  }
  $('s2Screens').addEventListener('click', screensMenu);
  $('s2Src').addEventListener('change', (e) => { cfg().src = e.target.value; saveLib(); if (st.on || client()) cmd(e.target.value ? 'start' : 'stop'); paint(); });
  for (const [id, c] of [['s2Prev', 'prev'], ['s2Next', 'next'], ['s2Play', 'play'], ['s2Stop', 'stop']]) $(id).addEventListener('click', () => cmd(c));
  const rearm = () => { saveLib(); const x = st.on && slides()[at()]; if (x) arm(x, st.seq); paint(); };
  $('s2Auto').addEventListener('change', (e) => { cfg().auto = e.target.checked; rearm(); });
  $('s2Sec').addEventListener('change', (e) => { cfg().sec = Math.max(1, Math.min(3600, Number(e.target.value) || 10)); rearm(); });
  // Плейлисты, экраны и команды меняются и не отсюда (правка, отмена, другое окно)
  setInterval(() => {
    if (typeof lib === 'undefined' || !lib || !lib.screens) return;
    const n = (lib.show2 && lib.show2.cmd && lib.show2.cmd.n) || 0;
    if (cmdSeen === null) cmdSeen = n; // команда из прошлого запуска
    if (n !== cmdSeen) { cmdSeen = n; if (!client()) run(lib.show2.cmd.c); }
    paint();
  }, 700);

  const CMDS = [['start', 'Включить сначала'], ['stop', 'Убрать'], ['next', 'Следующий слайд'], ['prev', 'Предыдущий слайд']];
  const srcOpts = () => [['', 'Как выбрано в разделе'], ...lib.playlists.map((p) => ['pl:' + p.id, p.name])];
  Macros.register('act.show2', {
    cat: 'action', name: 'Второй показ', icon: 'output', help: 'Включить, убрать или листать второй показ — свой плейлист на экранах фойе или трансляции.',
    params: [{ id: 'cmd', name: 'Что', t: 'select', opts: CMDS, def: 'start' }, { id: 'src', name: 'Плейлист', t: 'select', opts: srcOpts, def: '', show: (p) => (p.cmd || 'start') === 'start' }],
    ins: EXEC_IN, outs: EXEC_OUT,
    run(c, p) { const k = p.cmd || 'start'; if (k === 'start') start(p.src); else cmd(k); return 'out'; },
    sum: (p) => mcOptName(CMDS, p.cmd || 'start'),
  });

  // out — для scConfig: окно, которое только управляет, картинку не шлёт
  return { out: () => (client() ? null : { seq: st.seq, content: st.content, tr: st.tr }), on: () => st.on, start, stop, cmd, paint, state: () => ({ ...st }) };
})();
