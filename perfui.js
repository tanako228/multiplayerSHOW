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

  function paint(x) {
    last = x;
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
    const hot = x.parts.filter((p) => p.cpu > 50 && p.type !== 'GPU');
    if (hot.length) warn.push('Сильно занят процессор: ' + hot.map((p) => tr(partName(p)) + ' — ' + p.cpu + ' %').join('; ') + '.');
    // Каждое предупреждение — свой абзац: так переводчик (i18n.js) находит каждое в словаре целиком
    const wk = warn.join('\n');
    if ($('pfWarn').dataset.k !== wk) {
      $('pfWarn').dataset.k = wk;
      $('pfWarn').replaceChildren(...warn.map((w) => Object.assign(document.createElement('span'), { textContent: w, style: 'display:block;margin:0 0 8px' })));
    }
    const total = x.parts.reduce((s, p) => s + p.mb, 0);
    $('pfRows').innerHTML = '<div class="pf-row pf-head"><span>Часть программы</span><span>Память</span><span>Процессор</span></div>'
      + x.parts.filter((p) => p.mb >= 5 || p.cpu >= 1).map((p) => `<div class="pf-row${p.cpu > 50 ? ' pf-hot' : ''}"><span class="pf-n" title="${esc(partName(p))}">${esc(partName(p))}</span><span data-noi18n>${esc(mbs(p.mb))}</span><span data-noi18n>${p.cpu.toFixed(0)} %</span></div>`).join('');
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
