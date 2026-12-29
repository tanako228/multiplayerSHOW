/* ---------- Начало, конец и метки видео ----------
   cut = { in, out, marks: [{ t, name }] } — секунды, out 0 — до конца. Хранится у слайда (slide.cut), а для файла медиапула —
   lib.fileCuts[путь]; у слайда без своего cut действует файловый. Сам файл не меняется: края держит сцена (scene.js: setCut).
   Метка — кнопка под проигрывателем (перейти к ней) и событие макроса «Метка на видео» (macros.js: trig.mark). */
function fileCut(path) { return (path && lib && lib.fileCuts && lib.fileCuts[path]) || null; }
function fileCutSet(path, c) {
  if (!lib.fileCuts) lib.fileCuts = {};
  if (c) lib.fileCuts[path] = c; else delete lib.fileCuts[path];
  saveLib();
}

const VideoCut = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const tm = (s) => { const x = Math.round(Math.max(0, s || 0) * 10); return `${Math.floor(x / 600)}:${String(Math.floor(x / 10) % 60).padStart(2, '0')}.${x % 10}`; };
  // '1:20.5', '80' → секунды; не время — null
  const parse = (s) => { const p = String(s).trim().replace(',', '.').split(':').map(Number); return p.length > 3 || !p.length || p.some((x) => !Number.isFinite(x) || x < 0) ? null : p.reduce((a, x) => a * 60 + x, 0); };

  /* ----- Проигрыватель: метки кнопками и событие для макросов ----- */
  function watch(v) {
    let was = null;
    const tick = () => {
      const now = v.currentTime;
      const from = was;
      was = now;
      if (v !== pv || v.paused || v.seeking || from === null || now <= from || now - from > 1.5) return; // перемотка метки не запускает
      if (window.wpIsClient && window.wpIsClient()) return; // при удалённом управлении макросы — у компьютера с экранами
      for (const m of (v._cut && v._cut.marks) || []) if (m.t > from && m.t <= now) mcEmit('mark', { name: m.name || '', t: Math.round(m.t * 10) / 10, video: (videoLayer() || {}).label || '' });
    };
    v.addEventListener('timeupdate', tick);
    // После перемотки счёт — с нового места; метка ровно в нём сработает
    v.addEventListener('seeked', () => { was = v.currentTime - 0.01; });
    v.addEventListener('play', () => { if (was === null) was = v.currentTime - 0.01; });
  }
  let barKey = '';
  function bar(mode) {
    const marks = pv && pv.isConnected && pv._cut ? pv._cut.marks || [] : [];
    const box = $(mode === 'video' ? 'plMarks' : 'vMarks');
    const a = marks.length ? Scene.cutOf(pv).a : 0;
    const key = mode + '|' + a + '|' + JSON.stringify(marks);
    if (key === barKey) return;
    barKey = key;
    for (const id of ['plMarks', 'vMarks']) { $(id).hidden = true; $(id).replaceChildren(); }
    if (!marks.length) return;
    box.hidden = false;
    for (const m of marks) {
      const b = el('button', null, m.name || tm(m.t - a));
      b.title = `${m.name || 'Метка'} — ${tm(m.t - a)}`;
      b.addEventListener('click', () => { videoCtl('seek', m.t); videoCtl('play'); });
      box.append(b);
    }
  }

  /* ----- Окно ----- */
  const dlg = $('cutDlg');
  const v = $('cutVideo');
  const track = $('cutTrack');
  let cur = null; // { in, out, marks, save }
  const dur = () => (v.duration > 0 && Number.isFinite(v.duration) ? v.duration : 0);
  const endOf = () => cur.out || dur();
  const seek = (t) => { v.currentTime = Math.max(0, Math.min(dur(), t)); };

  function open({ name, url, cut, save }) {
    const c = cut || {};
    cur = { in: c.in || 0, out: c.out || 0, marks: (c.marks || []).map((m) => ({ ...m })), save };
    $('cutName').textContent = name || '';
    v.src = url;
    v.volume = 0.5;
    v.addEventListener('loadedmetadata', () => { if (cur) { if (cur.in) seek(cur.in); draw(); } }, { once: true });
    dlg.showModal();
    draw();
  }
  function stop() { v.pause(); v.removeAttribute('src'); v.load(); cur = null; }
  function pos() {
    if (!cur) return;
    const p = track.querySelector('.vc-pos');
    if (p && dur()) p.style.left = (v.currentTime / dur()) * 100 + '%';
    $('cutTime').textContent = tm(v.currentTime);
    $('cutPlay').textContent = v.paused ? '▶' : '❚❚';
  }
  function bars() {
    const d = dur() || 1;
    const pc = (t) => (t / d) * 100 + '%';
    const reg = el('div', 'vc-reg');
    reg.style.left = pc(cur.in);
    reg.style.width = ((endOf() - cur.in) / d) * 100 + '%';
    const h = (cls, t, title, set) => {
      const x = el('div', cls);
      x.style.left = pc(t);
      x.title = title;
      x.addEventListener('pointerdown', (e) => { e.stopPropagation(); drag(e, set); });
      return x;
    };
    track.replaceChildren(reg,
      ...cur.marks.map((m) => h('vc-m', m.t, `${m.name || 'Метка'} — ${tm(m.t)}`, (t) => { m.t = t; })),
      h('vc-h', cur.in, 'Начало', setIn), h('vc-h', endOf(), 'Конец', setOut), el('div', 'vc-pos'));
    $('cutSum').textContent = dur() ? `С ${tm(cur.in)} до ${tm(endOf())} — длится ${tm(endOf() - cur.in)} из ${tm(dur())}` : 'Видео загружается…';
    pos();
  }
  const setIn = (t) => { cur.in = Math.max(0, Math.min(t, endOf() - 0.2)); if (cur.in < 0.05) cur.in = 0; };
  const setOut = (t) => { cur.out = Math.max(cur.in + 0.2, t); if (cur.out > dur() - 0.05) cur.out = 0; };
  // Тянут ручку или саму шкалу: кадр видео идёт за мышью. Слушаем окно — ручки при перерисовке заменяются новыми
  function drag(e, set) {
    if (!dur() || e.button) return;
    e.preventDefault();
    v.pause();
    const at = (x) => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(1, (x.clientX - r.left) / r.width)) * dur(); };
    const move = (x) => { if (!cur) return up(); const t = at(x); if (set) { set(t); bars(); } seek(t); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); if (cur && set) draw(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    if (!set) seek(at(e));
  }
  function draw() {
    if (!cur) return;
    cur.marks.sort((a, b) => a.t - b.t);
    bars();
    $('cutList').replaceChildren(...cur.marks.map((m) => {
      const row = el('div');
      const go = el('button', null, '▶');
      go.title = 'Перейти к метке';
      go.addEventListener('click', () => seek(m.t));
      const n = Object.assign(el('input'), { type: 'text', value: m.name || '', placeholder: 'Название метки', spellcheck: false });
      n.addEventListener('input', () => { m.name = n.value; bars(); });
      const t = Object.assign(el('input'), { type: 'text', value: tm(m.t), title: 'Время метки, например 1:20.5' });
      t.style.flex = '0 0 90px';
      t.addEventListener('change', () => { const x = parse(t.value); if (x !== null) m.t = Math.min(x, dur()); draw(); });
      const del = el('button', null, '×');
      del.title = 'Удалить метку';
      del.addEventListener('click', () => { cur.marks.splice(cur.marks.indexOf(m), 1); draw(); });
      row.append(go, n, t, del);
      return row;
    }));
  }
  const act = {
    play: () => { if (v.paused) { if (v.currentTime >= endOf() - 0.05) seek(cur.in); v.play().catch(() => {}); } else v.pause(); },
    back: () => { v.pause(); seek(v.currentTime - 0.04); },
    fwd: () => { v.pause(); seek(v.currentTime + 0.04); },
    in: () => { const t = v.currentTime; if (cur.out && t >= cur.out - 0.2) cur.out = 0; setIn(t); draw(); },
    out: () => { const t = v.currentTime; if (t <= cur.in + 0.2) cur.in = 0; setOut(t); draw(); },
    mark: () => {
      const m = { t: Math.round(v.currentTime * 100) / 100, name: '' };
      cur.marks.push(m);
      draw();
      const i = $('cutList').children[cur.marks.indexOf(m)];
      if (i) { i.scrollIntoView({ block: 'nearest' }); i.querySelector('input').focus(); }
    },
    all: () => { cur.in = 0; cur.out = 0; draw(); },
  };
  for (const [id, k] of [['cutPlay', 'play'], ['cutBack', 'back'], ['cutFwd', 'fwd'], ['cutIn', 'in'], ['cutOut', 'out'], ['cutMark', 'mark'], ['cutAll', 'all']]) $(id).addEventListener('click', () => { if (cur) act[k](); });
  track.addEventListener('pointerdown', (e) => drag(e, null));
  ['timeupdate', 'seeked', 'play', 'pause'].forEach((e) => v.addEventListener(e, pos));
  // Проба в окне заканчивается там же, где закончится на экране
  v.addEventListener('timeupdate', () => { if (cur && cur.out && !v.paused && v.currentTime >= cur.out) { v.pause(); seek(cur.out); } });
  v.addEventListener('error', () => { if (cur && v.getAttribute('src')) $('cutSum').textContent = 'Видео не открылось: файл удалён или формат не поддерживается'; });
  const KEYS = { Space: 'play', ArrowLeft: 'back', ArrowRight: 'fwd', KeyI: 'in', KeyO: 'out', KeyM: 'mark' };
  dlg.addEventListener('keydown', (e) => {
    e.stopPropagation(); // клавиши показа (пробел, стрелки) — не из этого окна
    if (!cur || e.target.tagName === 'INPUT' || e.ctrlKey || e.altKey || !KEYS[e.code]) return;
    e.preventDefault();
    act[KEYS[e.code]]();
  });
  $('cutNo').addEventListener('click', () => dlg.close());
  $('cutOk').addEventListener('click', () => {
    const r = (x) => Math.round(x * 100) / 100;
    const c = { in: r(cur.in), out: r(cur.out), marks: cur.marks.map((m) => ({ t: r(m.t), name: (m.name || '').trim() })) };
    const save = cur.save;
    dlg.close();
    save(c.in || c.out || c.marks.length ? c : null);
    flashStatus('Сохранено. Если видео уже на экране — подействует при следующем показе');
  });
  dlg.addEventListener('close', stop);
  return { open, watch, bar, tm, parse };
})();
