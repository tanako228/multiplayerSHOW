/* ---------- Диаграмма в редакторе: вид и таблица чисел ----------
   insp(куда, объект) — раздел «Диаграмма» справа (themeeditor.js); open(объект) — окно #chartDlg, туда же — двойной щелчок по диаграмме.
   Модель и рисование — chart.js. Строки таблицы — подписи (cats), столбцы — ряды (series); у точечной — ещё столбец X у каждого ряда. */
const ChartEdit = (() => {
  const dlg = $('chartDlg');
  let id = '';
  const model = () => { const o = teObj(id); return o && o.kind === 'chart' ? o.chart : null; };
  const edit = (fn, re) => { teEdit(() => { const m = model(); if (m) fn(m); }, { list: false }); if (re) table(); };
  const isRound = (m) => m.type === 'pie' || m.type === 'donut';
  const rows = (m) => Math.max(m.cats.length, ...m.series.map((s) => s.vals.length), 1);
  const parse = (t) => { const s = String(t).replace(/[\s\u00a0%]/g, '').replace(',', '.'); return s === '' || !Number.isFinite(Number(s)) ? null : Number(s); };
  const show = (v) => (v == null ? '' : String(v).replace('.', ','));
  const COLS = (m) => m.series.flatMap((s, k) => (m.type === 'scatter' ? [{ k, key: 'xs' }, { k }, ...(s.sz ? [{ k, key: 'sz' }] : [])] : [{ k }]));

  function setCell(m, r, c, text) { // c = -1 — подпись
    if (c < 0) { while (m.cats.length <= r) m.cats.push(''); m.cats[r] = text.trim(); return; }
    const col = COLS(m)[c];
    if (!col) return;
    const s = m.series[col.k];
    const l = col.key ? (s[col.key] = s[col.key] && s[col.key].length ? s[col.key] : s.vals.map((_, i) => i + 1)) : s.vals;
    while (l.length <= r) l.push(null);
    l[r] = parse(text);
  }

  function table() {
    const m = model();
    if (!m) { if (dlg.open) dlg.close(); return; }
    const t = $('ceTable');
    const cols = COLS(m);
    const head = document.createElement('tr');
    head.append(teEl('th', null, 'Подпись'));
    cols.forEach(({ k, key }) => {
      const s = m.series[k];
      const th = teEl('th');
      const box = teEl('div', 'ce-h');
      if (key) box.append(teEl('span', 'hint', key === 'sz' ? 'Размер' : 'X'));
      else {
        if (!isRound(m)) box.append(ColorPicker.field(s.color || Chart.colorOf(k), null, (v) => edit((q) => { q.series[k].color = v; })));
        const i = Object.assign(document.createElement('input'), { type: 'text', value: s.name || '', placeholder: 'Название ряда' });
        i.addEventListener('input', () => edit((q) => { q.series[k].name = i.value; }));
        box.append(i);
        if (m.series.length > 1) { const b = teEl('button', 'ce-x', '×'); b.type = 'button'; b.title = 'Удалить ряд'; b.addEventListener('click', () => edit((q) => { q.series.splice(k, 1); }, true)); box.append(b); }
      }
      th.append(box);
      head.append(th);
    });
    head.append(teEl('th'));
    const body = Array.from({ length: rows(m) }, (_, r) => {
      const tr = document.createElement('tr');
      for (let c = -1; c < cols.length; c++) {
        const col = cols[c];
        const s = col && m.series[col.k];
        const v = c < 0 ? m.cats[r] || '' : show(col.key ? (s[col.key] && s[col.key].length ? s[col.key][r] : r + 1) : s.vals[r]);
        const i = Object.assign(document.createElement('input'), { type: 'text', value: v });
        if (c >= 0) i.inputMode = 'decimal';
        i.dataset.r = r; i.dataset.c = c;
        i.addEventListener('input', () => edit((q) => setCell(q, r, c, i.value)));
        const td = teEl('td');
        if (c < 0 && isRound(m)) {
          const own = (m.series[0].colors || {})[r] || Chart.colorOf(r);
          const box = teEl('div', 'ce-h');
          box.append(ColorPicker.field(own, null, (x) => edit((q) => { q.series[0].colors = { ...(q.series[0].colors || {}), [r]: x }; })), i);
          td.append(box);
        } else td.append(i);
        tr.append(td);
      }
      const td = teEl('td');
      const b = teEl('button', 'ce-x', '×');
      b.type = 'button'; b.title = 'Удалить строку'; b.disabled = rows(m) < 2;
      b.addEventListener('click', () => edit((q) => {
        q.cats.splice(r, 1);
        q.series.forEach((s) => { s.vals.splice(r, 1); if (s.xs) s.xs.splice(r, 1); if (s.sz) s.sz.splice(r, 1); if (s.colors) s.colors = Object.fromEntries(Object.entries(s.colors).filter(([k]) => Number(k) !== r).map(([k, v]) => [Number(k) > r ? k - 1 : k, v])); });
      }, true));
      td.style.minWidth = '0';
      td.append(b);
      tr.append(td);
      return tr;
    });
    t.replaceChildren(head, ...body);
  }
  const cell = (r, c) => dlg.querySelector(`input[data-r="${r}"][data-c="${c}"]`);
  const at = (e) => (e.target.dataset && e.target.dataset.r != null ? [Number(e.target.dataset.r), Number(e.target.dataset.c)] : null);
  // Таблица из Excel: строки — переводом строки, столбцы — табуляцией. Не хватает строк и рядов — добавятся
  $('ceTable').addEventListener('paste', (e) => {
    const p = at(e);
    const text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    if (!p || !/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    const data = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
    edit((m) => {
      // Первая строка — заголовки рядов (в ней нет чисел), вставляют в верхнюю строку: имена, а не данные
      const names = p[0] === 0 && data.length > 1 && data[0].slice(p[1] < 0 ? 1 : 0).every((x) => parse(x) == null) && data[1].some((x) => parse(x) != null);
      const list = names ? data.slice(1) : data;
      const need = p[1] + Math.max(...data.map((l) => l.length));
      while (COLS(m).length < need && m.series.length < 12) addSeries(m);
      // Вставили таблицу целиком, с названиями, — прежних строк ниже не остаётся
      if (names) { m.cats.length = Math.min(m.cats.length, list.length); m.series.forEach((s) => { for (const k of ['vals', 'xs', 'sz']) if (s[k]) s[k].length = Math.min(s[k].length, list.length); }); }
      if (names) data[0].forEach((x, k) => { const c = COLS(m)[p[1] + k]; if (c && x.trim()) m.series[c.k].name = x.trim(); });
      list.forEach((l, r) => l.forEach((x, k) => setCell(m, p[0] + r, p[1] + k, x)));
    }, true);
  });
  $('ceTable').addEventListener('keydown', (e) => {
    const p = at(e);
    const d = { Enter: [1, 0], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
    if (!p || !d) return;
    e.preventDefault();
    const n = cell(p[0] + d[0], p[1]);
    if (n) { n.focus(); n.select(); } else if (e.key === 'Enter') { addRow(); const x = cell(p[0] + 1, p[1]); if (x) x.focus(); }
  });
  const addSeries = (m) => { const k = m.series.length; m.series.push({ name: `Ряд ${k + 1}`, vals: Array.from({ length: rows(m) }, () => null), color: Chart.colorOf(k) }); };
  const addRow = () => edit((m) => { const n = rows(m); while (m.cats.length < n) m.cats.push(''); m.cats.push(''); m.series.forEach((s) => { while (s.vals.length < n) s.vals.push(null); s.vals.push(null); }); }, true);
  $('ceRow').addEventListener('click', addRow);
  $('ceCol').addEventListener('click', () => edit(addSeries, true));
  $('ceOk').addEventListener('click', () => dlg.close());
  dlg.addEventListener('close', () => teRenderInsp());

  function open(o) { id = o.id; table(); dlg.showModal(); const c = cell(0, 0); if (c) { c.focus(); c.select(); } }

  function insp(fs, o) {
    const U = teUi;
    const m = o.chart;
    const b = U.sec(fs, 'Диаграмма', true);
    U.btns(b, [['Изменить числа…', () => open(o), 'Таблица: подписи, ряды и числа', 'chart']]);
    U.row(b, 'Вид', U.sel(o, 'chart.type', 'col', Chart.TYPES, true));
    if (['col', 'bar', 'line', 'area'].includes(m.type)) U.row(b, 'Ряды', U.sel(o, 'chart.stack', '', [['', 'рядом'], ['stack', 'друг на друге'], ['100', 'доли, 100 %']]));
    U.row(b, 'Заголовок', U.text(o, 'chart.title', ''));
    U.row(b, 'Легенда', U.sel(o, 'chart.legend', 'b', [['', 'нет'], ['b', 'внизу'], ['t', 'вверху'], ['r', 'справа'], ['l', 'слева']]));
    U.row(b, 'Числа', U.sel(o, 'chart.labels', '', [['', 'не показывать'], ['val', 'значения'], ...(isRound(m) || m.stack === '100' ? [['pct', 'проценты']] : [])]));
    if (!isRound(m)) U.row(b, '', U.chk(o, 'chart.grid', 'сетка'), U.chk(o, 'chart.vAxis', 'шкала'));
    if (!isRound(m)) U.row(b, '', U.chk(o, 'chart.cAxis', 'подписи снизу'));
    U.row(b, 'Цвет подписей', U.color(o, 'chart.ink', '#ffffff'));
    U.row(b, 'Размер подписей', U.range(o, 'chart.size', 2.6, { min: 1, max: 8, step: 0.1 }));
    U.row(b, 'Размер заголовка', U.range(o, 'chart.titleSize', 4, { min: 1, max: 12, step: 0.1 }));
    if (['col', 'bar'].includes(m.type)) U.row(b, 'Зазор', U.range(o, 'chart.gap', 1, { min: 0, max: 4, step: 0.1 }));
    if (m.type === 'donut') U.row(b, 'Отверстие', U.range(o, 'chart.hole', 0.6, { min: 10, max: 90, step: 1, k: 100, unit: '%' }));
    if (['line', 'radar', 'scatter'].includes(m.type)) U.row(b, 'Толщина линии', U.range(o, 'chart.lw', 0.5, { min: 0.1, max: 2, step: 0.05 }));
    if (m.type === 'radar') U.row(b, '', U.chk(o, 'chart.wash', 'заливка'));
    if (m.type === 'line' || m.type === 'radar') U.row(b, '', U.chk(o, 'chart.dots', 'точки на линиях'));
    tePaintRows(U.sec(fs, 'Фон', false, o.fill.type !== 'none'), o, 'fill', true);
  }
  return { open, insp };
})();
