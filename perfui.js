/* Производительность (Настройки → «Производительность»; главный процесс — perf.js).
   • При запуске: лёгкий вид (html.perf-lite), если компьютер слабый (Авто) или выбран режим «Экономно».
   • Раздел: режим, что за компьютер и какая видеокарта рисует, память и процессор по частям программы —
     обновляется раз в 2 с, только пока раздел открыт. «Копировать» — всё текстом, чтобы прислать разработчику. */
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  // Единицы и значения в <dd data-noi18n> переводим сами (там названия устройств — их переводчик не трогает)
  const tr = (s) => (typeof I18n !== 'undefined' ? I18n.t(s) : s);
  const gb = (b) => tr((b / 1024 ** 3).toFixed(b >= 10 * 1024 ** 3 ? 0 : 1) + ' ГБ');
  const mbs = (mb) => tr(mb >= 1024 ? (mb / 1024).toFixed(1) + ' ГБ' : mb + ' МБ');
  let last = null, timer = 0;

  function setLite(on) {
    const html = document.documentElement;
    if (html.classList.contains('perf-lite') === !!on) return;
    html.classList.toggle('perf-lite', !!on);
    if (typeof applyUiColors === 'function') applyUiColors(); // tools.js: размытие и плотность панелей
  }

  // Часть программы — понятным словом
  function partName(p) {
    if (p.type === 'Browser') return 'Программа (главный процесс)';
    if (p.type === 'GPU') return 'Видеокарта (всё, что рисуется)';
    if (p.type === 'Tab' || p.type === 'Renderer') {
      const n = (p.name || '').replace(/\s+—\s+MP Show$/, '');
      return n ? 'Окно: ' + n : 'Окно';
    }
    const sub = /network/i.test(p.sub) ? 'сеть' : /audio/i.test(p.sub) ? 'звук' : /video_capture/i.test(p.sub) ? 'камеры и захват' : /storage/i.test(p.sub) ? 'хранилище' : p.sub || '';
    return 'Служебный' + (sub ? ': ' + sub : '');
  }

  const REASON = { ram: 'мало оперативной памяти', nogpu: 'видеокарта не работает — рисует процессор' };

  /* Графики нагрузки: последние 10 минут (perf.js: hist). Ось времени — всегда 10 минут, справа — сейчас.
     Цветная линия — программа, серая — весь компьютер; мышь на графике — числа в этот момент. */
  const SPAN = 600000, H = 110, PAD = { l: 52, r: 8, t: 8, b: 18 };
  const svgEl = (tag, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(a || {})) e.setAttribute(k, v); return e; };
  const niceTop = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 4, 5, 10].map((k) => k * p).find((k) => k >= v); };
  function chart(box, o) {
    const rows = o.rows, now = Date.now();
    const w = Math.max(240, box.clientWidth || 600);
    const X = (t) => PAD.l + (w - PAD.l - PAD.r) * Math.max(0, 1 - (now - t) / SPAN);
    const Y = (v) => PAD.t + (H - PAD.t - PAD.b) * (1 - Math.min(1, v / o.top));
    if (!box.firstChild) {
      const head = Object.assign(document.createElement('div'), { className: 'pf-ch-h' });
      head.append(Object.assign(document.createElement('b'), { textContent: o.title }));
      for (const s of o.series) {
        const l = document.createElement('span');
        if (o.series.length > 1) l.append(Object.assign(document.createElement('i'), { style: 'background:' + s.color }), Object.assign(document.createElement('span'), { textContent: s.name }), ' ');
        const b = Object.assign(document.createElement('b'), { className: 'pf-now' });
        b.dataset.noi18n = '';
        l.append(b);
        head.append(l);
      }
      const svg = svgEl('svg', { role: 'img', 'data-noi18n': '' });
      const tip = Object.assign(document.createElement('div'), { className: 'pf-tip', hidden: true });
      tip.dataset.noi18n = '';
      box.append(head, svg, tip);
      svg.addEventListener('pointermove', (e) => { box._mx = e.clientX; hover(box); });
      svg.addEventListener('pointerleave', () => { box._mx = null; hover(box); });
    }
    const svg = box.querySelector('svg');
    svg.setAttribute('viewBox', `0 0 ${w} ${H}`);
    svg.setAttribute('aria-label', tr(o.title));
    const g = [];
    for (const v of [0, o.top / 2, o.top]) {
      g.push(svgEl('line', { x1: PAD.l, x2: w - PAD.r, y1: Y(v), y2: Y(v), stroke: 'var(--line)', 'stroke-width': 1 }));
      const t = svgEl('text', { x: PAD.l - 6, y: Y(v) + 3.5, 'text-anchor': 'end' }); t.textContent = o.tick(v); g.push(t);
    }
    for (const m of [10, 5, 0]) {
      const t = svgEl('text', { x: X(now - m * 60000), y: H - 3, 'text-anchor': m === 10 ? 'start' : m ? 'middle' : 'end' });
      t.textContent = m ? tr(m + ' мин назад') : tr('сейчас'); g.push(t);
    }
    // Разрыв больше 30 с (компьютер спал) — линия прерывается
    const segs = [];
    rows.forEach((r, i) => { if (!i || r.t - rows[i - 1].t > 30000) segs.push([]); segs[segs.length - 1].push(r); });
    for (const s of o.series) {
      for (const seg of segs) {
        const d = seg.map((r, i) => `${i ? 'L' : 'M'}${X(r.t).toFixed(1)} ${Y(r[s.k]).toFixed(1)}`).join('');
        if (s.area) g.push(svgEl('path', { d: `${d}L${X(seg[seg.length - 1].t).toFixed(1)} ${Y(0)}L${X(seg[0].t).toFixed(1)} ${Y(0)}Z`, fill: s.color, opacity: .12 }));
        g.push(svgEl('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      }
    }
    g.push(svgEl('g', { class: 'pf-hov' }), svgEl('rect', { x: PAD.l, y: 0, width: w - PAD.l - PAD.r, height: H, fill: 'transparent' }));
    svg.replaceChildren(...g);
    const end = rows[rows.length - 1];
    box.querySelectorAll('.pf-now').forEach((b, i) => { b.textContent = end ? o.fmt(end[o.series[i].k]) : ''; });
    box._c = { o, X, Y, rows, w };
    hover(box);
  }
  function hover(box) {
    const { o, X, Y, rows, w } = box._c;
    const g = box.querySelector('.pf-hov'), tip = box.querySelector('.pf-tip'), svg = box.querySelector('svg');
    g.replaceChildren();
    tip.hidden = box._mx == null || !rows.length;
    if (tip.hidden) return;
    const k = svg.getBoundingClientRect(), x = (box._mx - k.left) * (w / k.width);
    const r = rows.reduce((a, b) => (Math.abs(X(b.t) - x) < Math.abs(X(a.t) - x) ? b : a));
    g.append(svgEl('line', { x1: X(r.t), x2: X(r.t), y1: PAD.t, y2: H - PAD.b, stroke: 'var(--muted)', 'stroke-width': 1 }));
    for (const s of o.series) g.append(svgEl('circle', { cx: X(r.t), cy: Y(r[s.k]), r: 4, fill: s.color, stroke: 'var(--panel)', 'stroke-width': 2 }));
    tip.replaceChildren(...[new Date(r.t).toLocaleTimeString(I18n.loc), ...o.series.map((s) => tr(s.name) + ' — ' + o.fmt(r[s.k]))].map((t) => Object.assign(document.createElement('div'), { textContent: t })));
    const px = X(r.t) * (k.width / w);
    tip.style.top = box.firstChild.offsetHeight + 4 + 'px'; // под заголовком (у svg нет offsetTop)
    tip.style.left = Math.max(0, px + 12 + tip.offsetWidth > box.clientWidth ? px - 12 - tip.offsetWidth : px + 12) + 'px';
  }
  function charts(rows) {
    const PC = (v) => v.toFixed(0) + ' %';
    // Шкала — по данным, но не мельче 20 %: иначе на спокойном компьютере дрожь выглядела бы нагрузкой
    const top = niceTop(Math.max(20, ...rows.map((r) => Math.max(r.cpu, r.all))));
    chart($('pfCpu'), { title: 'Процессор', rows, top: Math.min(100, top), tick: PC, fmt: PC, series: [{ k: 'all', name: 'Весь компьютер', color: 'var(--muted)' }, { k: 'cpu', name: 'Программа', color: 'var(--live)', area: true }] });
    chart($('pfMem'), { title: 'Память программы', rows, top: niceTop(Math.max(500, ...rows.map((r) => r.mb))), tick: mbs, fmt: mbs, series: [{ k: 'mb', name: 'Программа', color: 'var(--live)', area: true }] });
  }

  // Electron даёт долю всего процессора: одно занятое ядро из 8 — это 12 %. Часть, что держит больше половины ядра, — подозрительна
  const isHot = (x, p) => p.cpu * x.cpu.cores > 50;

  function paint(x) {
    last = x;
    charts(x.load || []);
    $('pfMode').value = x.mode;
    // видеокарта выбирается при запуске; .field — display:flex, атрибут hidden его не прячет
    $('pfRestartRow').style.display = (x.mode === 'eco') === (x.startedMode === 'eco') ? 'none' : '';
    $('pfNow').textContent = x.lite
      ? 'Сейчас: лёгкий вид' + (x.mode === 'auto' && x.reasons.length ? ' (' + x.reasons.map((r) => REASON[r] || r).join(', ') + ')' : '') + '.'
      : 'Сейчас: полный вид.';
    const g = x.gpu || {};
    const a = g.active;
    const rows = [
      ['Оперативная память', gb(x.ram) + ' · свободно ' + gb(x.ramFree)],
      ['Процессор', (x.cpu.name || '—') + ' · ядер: ' + x.cpu.cores],
      ['Рисует', a ? a.name + (a.vram ? ' · ' + gb(a.vram) + ' видеопамяти' : '') : '—'],
      ['Ускорение', g.accel ? 'включено' + (g.video && /enabled/.test(g.video) ? ', видео — на видеокарте' : '') : 'выключено — всё рисует процессор'],
    ];
    const other = (g.list || []).filter((d) => d !== a && !(a && d.name === a.name));
    if (other.length) rows.push(['Ещё видеокарты', other.map((d) => d.name + (d.vram ? ' · ' + gb(d.vram) : '')).join('; ')]);
    $('pfSum').innerHTML = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd data-noi18n>${esc(tr(v))}</dd>`).join('');
    const used = Math.max(0, Math.min(1, 1 - x.ramFree / x.ram));
    $('pfRamBar').style.width = (used * 100).toFixed(0) + '%';
    const warn = [];
    if (g.wrongGpu) warn.push('Есть отдельная видеокарта, но рисует встроенная. Чаще всего монитор или проектор подключён к разъёму материнской платы — подключите его к разъёму видеокарты (снизу корпуса, рядом с ней). Если не помогло — Параметры Windows → Дисплей → Графика → MP Show → «Высокая производительность».');
    if (!g.accel) warn.push('Ускорение видеокарты не работает — всё рисует процессор, отсюда лаги. Обновите драйвер видеокарты с сайта NVIDIA / AMD / Intel.');
    if (used > 0.9) warn.push('Оперативная память почти занята (' + Math.round(used * 100) + ' %). Закройте лишние программы — браузер, OBS, мессенджеры.');
    const hot = x.parts.filter((p) => isHot(x, p) && p.type !== 'GPU');
    if (hot.length) warn.push('Сильно занят процессор: ' + hot.map((p) => tr(partName(p)) + ' — ' + p.cpu + ' %').join('; ') + '.');
    // Каждое предупреждение — свой абзац: так переводчик (i18n.js) находит каждое в словаре целиком
    const wk = warn.join('\n');
    if ($('pfWarn').dataset.k !== wk) {
      $('pfWarn').dataset.k = wk;
      $('pfWarn').replaceChildren(...warn.map((w) => Object.assign(document.createElement('span'), { textContent: w, style: 'display:block;margin:0 0 8px' })));
    }
    const total = x.parts.reduce((s, p) => s + p.mb, 0);
    $('pfRows').innerHTML = '<div class="pf-row pf-head"><span>Часть программы</span><span>Память</span><span>Процессор</span></div>'
      + x.parts.filter((p) => p.mb >= 5 || p.cpu >= 1).map((p) => `<div class="pf-row${isHot(x, p) ? ' pf-hot' : ''}"><span class="pf-n" title="${esc(partName(p))}">${esc(partName(p))}</span><span data-noi18n>${esc(mbs(p.mb))}</span><span data-noi18n>${p.cpu.toFixed(0)} %</span></div>`).join('');
    $('pfTotal').textContent = 'Всего программа: ' + mbs(total) + ' из ' + gb(x.ram);
  }

  async function tick() {
    try { paint(await window.api.perfInfo()); } catch { /* закрывается */ }
  }
  // Настройки: раздел открыт — замер раз в 2 с; закрыт — тишина
  window.perfShow = (on) => {
    clearInterval(timer); timer = 0;
    if (!on || !window.api.perfInfo) return;
    tick();
    timer = setInterval(() => { if ($('setDialog').open) tick(); else { clearInterval(timer); timer = 0; } }, 2000);
  };

  $('pfMode').addEventListener('change', async () => {
    await window.api.perfMode($('pfMode').value);
    const x = await window.api.perfInfo();
    setLite(x.lite);
    paint(x);
  });
  $('pfRestart').addEventListener('click', () => window.api.perfRestart());
  $('pfCopy').addEventListener('click', async () => {
    if (!last) return;
    const x = last;
    const lines = [
      'MP Show — производительность',
      'Режим: ' + x.mode + (x.lite ? ' (лёгкий вид)' : ' (полный вид)'),
      ...[...$('pfSum').querySelectorAll('dt')].map((dt) => dt.textContent + ': ' + dt.nextElementSibling.textContent),
      $('pfWarn').children.length ? 'Предупреждения: ' + [...$('pfWarn').children].map((p) => p.textContent).join(' ') : '',
      '',
      ...x.parts.map((p) => partName(p) + ' — ' + mbs(p.mb) + ', процессор ' + p.cpu.toFixed(0) + ' %'),
      $('pfTotal').textContent,
    ].filter((l) => l !== null);
    try { await navigator.clipboard.writeText(lines.join('\n')); Notify.show({ kind: 'ok', text: 'Скопировано — вставьте в сообщение разработчику' }); }
    catch { Notify.show({ kind: 'error', text: 'Не удалось скопировать' }); }
  });

  /* Уведомление при запуске: программа рисует не на той видеокарте.
     • Есть отдельная (NVIDIA / AMD RX), а рисует встроенная — «Исправить» ставит в Windows «Высокая производительность»
       для программы (perf.js setGpuPref) и предлагает перезапуск; уже стоит, а всё равно встроенная — значит, монитор
       подключён к разъёму материнской платы: это руками.
     • Ускорение не работает — рисует процессор.
     «Экономно» — встроенная выбрана нарочно, молчим. «Не напоминать» — до смены набора видеокарт (cp.gpuWarnOff). */
  const GPU_OFF = 'cp.gpuWarnOff';
  function gpuNotify(x) {
    const g = (x && x.gpu) || {};
    if (typeof Notify === 'undefined' || x.mode === 'eco') return;
    const key = (g.wrongGpu ? 'wrong:' : g.accel ? '' : 'noaccel:') + (g.list || []).map((d) => d.name).join('|');
    if (!g.wrongGpu && g.accel) return;
    try { if (localStorage.getItem(GPU_OFF) === key) return; } catch { /* без памяти — напомним */ }
    const off = { label: tr('Не напоминать'), run: () => { try { localStorage.setItem(GPU_OFF, key); } catch { /* ничего */ } } };
    const more = { label: tr('Подробнее'), run: () => { if (typeof openSettings === 'function') openSettings('perf'); } };
    const a = g.active, best = (g.list || []).find((d) => d.discrete);
    if (g.wrongGpu) {
      const fixable = g.pref !== 2 && !!window.api.perfGpuHigh;
      Notify.show({
        id: 'gpu-warn', kind: 'warn', sticky: true,
        title: tr('Программа рисует на слабой видеокарте'),
        text: tr('Сейчас рисует встроенная «{0}», а в компьютере есть «{1}».').replace('{0}', a ? a.name : '—').replace('{1}', best ? best.name : '—') + ' '
          + tr(fixable ? 'Нажмите «Исправить» — Windows будет давать программе мощную видеокарту (после перезапуска).'
            : 'Скорее всего, монитор или проектор подключён к разъёму материнской платы — подключите его к разъёму видеокарты.'),
        actions: [
          ...(fixable ? [{ label: tr('Исправить'), primary: true, run: async () => {
            const ok = await window.api.perfGpuHigh();
            if (!ok) { Notify.show({ kind: 'error', text: tr('Не удалось изменить настройку Windows — откройте Параметры → Дисплей → Графика') }); return; }
            Notify.show({ id: 'gpu-warn', kind: 'ok', sticky: true, title: tr('Готово'), text: tr('Мощная видеокарта включится после перезапуска программы.'),
              actions: [{ label: tr('Перезапустить'), primary: true, run: () => window.api.perfRestart() }, { label: tr('Позже'), run: () => {} }] });
            return false; // островок заменён новым
          } }] : [more]),
          off,
        ],
      });
    } else {
      Notify.show({
        id: 'gpu-warn', kind: 'warn', sticky: true,
        title: tr('Видеокарта не работает'),
        text: tr('Ускорение видеокарты выключено — всё рисует процессор, возможны рывки. Обновите драйвер видеокарты с сайта NVIDIA / AMD / Intel.'),
        actions: [more, off],
      });
    }
  }

  window.perfGpuNotify = gpuNotify; // проверка уведомления без второй видеокарты: perfGpuNotify({ mode, gpu: {...} })

  // При запуске: слабый компьютер или «Экономно» — сразу лёгкий вид; не та видеокарта — уведомление (после заставки)
  if (window.api && window.api.perfInfo) window.api.perfInfo().then((x) => { setLite(x.lite); setTimeout(() => gpuNotify(x), 4000); }).catch(() => {});
})();
