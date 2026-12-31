/* ---------- История песен: когда и сколько раз пели ----------
   Вход — Ctrl+H (второе нажатие закрывает), «Настройки → Общие» и поиск функций (в меню песен её нет: решение владельца).
   Две вкладки: «Статистика» — что поём чаще (число, полоска, последний раз), «История» — по дням, какие песни пели.
   lib.songHist = { id песни: { n: название, d: ['2026-12-28', …] } } — дни по возрастанию. Название хранится на случай, если песню удалят.
   День засчитывается, когда вывод в зал включён и песня простояла на экране 20 секунд: подготовка и случайный щелчок не считаются. */
const SongHist = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const WAIT = 20000;
  const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const nice = (s) => s.split('-').reverse().join('.');
  let wait = null; // { id, t }

  // Зал видит: «Основной» или другой экран-программа с выходом; сцена — нет (на ней и репетируют)
  const inHall = () => !!outputOpen || lib.screens.some((s) => s.id !== 'main' && s.channel !== '2' && s.enabled && (s.outputs || []).length);
  function add(item, d = day()) {
    const all = lib.songHist || (lib.songHist = {});
    const h = all[item.id] || (all[item.id] = { n: item.name, d: [] });
    h.n = item.name;
    if (h.d.includes(d)) return;
    h.d.push(d);
    h.d.sort();
    saveLib();
  }
  function shown(item) {
    if (wait && wait.id === item.id) return; // следующий слайд той же песни
    if (wait) { clearTimeout(wait.t); wait = null; }
    if (settings.songHist === false || !isSong(item)) return;
    wait = { id: item.id, t: setTimeout(() => {
      wait = null;
      const x = plShown && plShown.sid && lib.items[item.id] && lib.items[item.id].slides.some((s) => s.id === plShown.sid);
      if (x && inHall()) add(lib.items[item.id]);
    }, WAIT) };
  }

  const since = (n) => { if (!n) return ''; const d = new Date(); d.setDate(d.getDate() - n); return day(d); };
  function list(per) {
    const from = since(per);
    const all = lib.songHist || {};
    const ids = new Set([...lib.libraries.flatMap((l) => l.items).filter((id) => isSong(lib.items[id])), ...Object.keys(all)]);
    return [...ids].map((id) => {
      const it = lib.items[id];
      const d = (all[id] && all[id].d) || [];
      return { id, item: it || null, name: it ? it.name : all[id].n || '', days: d.filter((x) => x >= from), last: d[d.length - 1] || '' };
    });
  }

  const dlg = $('histDlg');
  let focus = '';
  function rows() {
    const q = $('histQ').value.trim().toLowerCase();
    const by = $('histSort').value;
    const name = (a, b) => a.name.localeCompare(b.name);
    const cmp = {
      last: (a, b) => b.last.localeCompare(a.last) || name(a, b),
      old: (a, b) => a.last.localeCompare(b.last) || name(a, b), // ни разу — первыми
      n: (a, b) => b.days.length - a.days.length || name(a, b), name,
    }[by];
    return list(Number($('histPer').value)).filter((x) => !q || x.name.toLowerCase().includes(q)).sort(cmp);
  }
  let mode = 'stat'; // 'stat' | 'days'
  // ＋ — песню в открытый плейлист
  function addBtn(x, pl) {
    const b = el('button', null, '＋');
    b.title = pl ? `Добавить в плейлист «${pl.name}»` : 'Сначала создайте плейлист';
    b.disabled = !pl;
    b.addEventListener('click', () => {
      if (typeof AirMode !== 'undefined' && AirMode.deny()) return;
      pl.entries.push({ eid: newId(), item: x.id });
      saveLib();
      renderService();
      flashStatus(`Добавлено в «${pl.name}»: ${x.name}`);
    });
    return b;
  }
  // «История»: [{ day, songs }], новые сверху
  function byDays() {
    const m = new Map();
    for (const x of rows()) for (const d of x.days) { if (!m.has(d)) m.set(d, []); m.get(d).push(x); }
    return [...m].sort((a, b) => b[0].localeCompare(a[0])).map(([d, songs]) => ({ day: d, songs: songs.sort((a, b) => a.name.localeCompare(b.name)) }));
  }
  const dayName = (d) => new Date(d + 'T12:00').toLocaleDateString(I18n.loc || 'ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  function drawDays() {
    const pl = curPl();
    const days = byDays();
    const out = [];
    for (const { day: d, songs } of days.slice(0, 200)) {
      const h = el('div', 'sh-day');
      const n = el('span', null, dayName(d));
      n.dataset.noi18n = '1';
      h.append(n, el('small', null, `Песен: ${songs.length}`));
      out.push(h);
      for (const x of songs) {
        const r = el('div', 'sh-row sh-d');
        const t = el('span', null, x.name);
        t.dataset.noi18n = '1';
        t.title = x.name;
        r.append(t);
        if (x.item) r.append(addBtn(x, pl));
        out.push(r);
      }
    }
    if (!out.length) out.push(el('p', 'hint', 'За это время песен не пели'));
    if (days.length > 200) out.push(el('p', 'hint', 'Показаны последние 200 дней — сократите время или найдите песню'));
    $('histRows').replaceChildren(...out);
  }
  function draw() {
    $('histStat').setAttribute('aria-pressed', String(mode === 'stat'));
    $('histDays').setAttribute('aria-pressed', String(mode === 'days'));
    $('histSort').hidden = mode === 'days';
    const sung = rows().filter((x) => x.days.length);
    $('histSum').textContent = sung.length ? `Дней с песнями: ${new Set(sung.flatMap((x) => x.days)).size} · разных песен: ${sung.length}` : '';
    if (mode === 'days') drawDays(); else drawStat();
  }
  function drawStat() {
    const pl = curPl();
    const all = rows();
    const max = Math.max(1, ...all.map((x) => x.days.length));
    const out = all.slice(0, 400).map((x) => {
      const r = el('div', 'sh-row' + (x.id === focus ? ' on' : ''));
      const n = el('span', null, x.name);
      n.dataset.noi18n = '1';
      n.title = x.name;
      if (x.id === focus && x.days.length) n.append(el('small', null, x.days.slice().reverse().map(nice).join(', ')));
      if (x.days.length) { const line = el('i', 'sh-line'); line.style.width = Math.max(2, (x.days.length / max) * 100) + '%'; n.append(line); }
      const c = el('span', null, `${x.days.length} ×`);
      c.title = x.days.slice().reverse().map(nice).join('\n');
      const act = el('span');
      if (x.item) act.append(addBtn(x, pl));
      r.append(n, c, el('span', null, x.last ? nice(x.last) : 'не пели'), act);
      r.addEventListener('click', (e) => { if (e.target.closest('button')) return; focus = focus === x.id ? '' : x.id; draw(); });
      return r;
    });
    if (!out.length) out.push(el('p', 'hint', 'Песен не найдено'));
    if (all.length > 400) out.push(el('p', 'hint', 'Показаны первые 400 — уточните поиск'));
    $('histRows').replaceChildren(...out);
  }
  function open() {
    if (dlg.open) return;
    focus = '';
    $('histQ').value = '';
    dlg.showModal();
    draw();
  }
  // Таблица для Excel: точка с запятой и метка UTF-8 — русские буквы открываются без настроек
  function csv() {
    const cell = (v) => { const s = String(v == null ? '' : v); return '"' + (/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"'; };
    const T = (s) => (window.I18n ? I18n.t(s) : s);
    if (mode === 'days') {
      const list = byDays().flatMap(({ day: d, songs }) => songs.map((x) => [nice(d), x.name, (x.item && x.item.song && x.item.song.ccli) || '']));
      if (!list.length) { flashStatus('За это время песен не пели'); return null; }
      return '\ufeff' + [[T('Дата'), T('Песня'), 'CCLI'], ...list].map((r) => r.map(cell).join(';')).join('\r\n');
    }
    const data = rows().filter((x) => x.days.length).map((x) => [x.name, (x.item && x.item.song && x.item.song.ccli) || '', x.days.length, x.days.map(nice).join(', ')]);
    if (!data.length) { flashStatus('За это время песен не пели'); return null; }
    return '\ufeff' + [[T('Песня'), 'CCLI', T('Сколько раз'), T('Даты')], ...data].map((r) => r.map(cell).join(';')).join('\r\n');
  }
  $('histCsv').addEventListener('click', () => {
    const text = csv();
    if (!text) return;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `songs-${day()}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });
  // «Настройки → Общие → История песен»
  $('histOn').checked = settings.songHist !== false;
  $('histOn').addEventListener('change', (e) => { settings.songHist = e.target.checked; saveSettings(); });
  $('histOpen').addEventListener('click', () => open());
  for (const [id, m] of [['histStat', 'stat'], ['histDays', 'days']]) $(id).addEventListener('click', () => { mode = m; $('histRows').scrollTop = 0; draw(); });
  // То же сочетание, что открыло окно, закрывает его (общий обработчик клавиш при открытых окнах молчит)
  dlg.addEventListener('keydown', (e) => {
    const c = comboOf(e);
    if (c && keymap().songHist.includes(c)) { e.preventDefault(); e.stopPropagation(); dlg.close(); }
  });
  $('histQ').addEventListener('input', draw);
  for (const id of ['histPer', 'histSort']) $(id).addEventListener('change', draw);

  return { shown, add, list, open, csv };
})();
