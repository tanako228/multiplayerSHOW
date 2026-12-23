/* ---------- Поиск функций и настроек (вторая часть быстрого поиска, quick.js) ----------
   Собирается сам: все действия из «Горячих клавиш» (renderer.js: ACTIONS), все поля окна «Настройки» (по разметке),
   макросы и короткий список MORE — то, у чего нет ни клавиши, ни галочки. Новое действие в ACTIONS находится сразу.
   Ищет по-русски, по-английски и по-эстонски независимо от языка интерфейса. Выполняется только по Enter или щелчку. */
const Cmds = (() => {
  let rows = null;
  const click = (id) => () => $(id).click();
  // [название, значок, что сделать, другие слова, по которым ищут]
  const on = (id) => () => ctlDo(id, { on: 'toggle' });
  const MORE = [
    ['Стоп-кадр в зале: включить или выключить', 'output', on('freeze'), 'заморозить замереть пауза картинка freeze frame still pause külmuta seiskaader'],
    ['Показ на сцену: включить или выключить', 'stage', on('stage'), 'монитор сцены вывод stage output lava väljund'],
    ['Новый таймер', 'timer', () => stNewTimer({ dur: 300 }), 'обратный отсчёт часы countdown clock timer taimer kell'],
    ['Переход между слайдами', 'show', () => { listsScreen(); vbTransMenu(); }, 'эффект наплыв смена transition fade crossfade üleminek'],
    ['Музыка: без звука', 'audio', () => ctlDo('music.mute', { on: 'toggle' }), 'тихо выключить звук mute silence vaigista'],
    ['Видео: без звука', 'audio', () => ctlDo('video.mute', { on: 'toggle' }), 'тихо выключить звук mute silence vaigista'],
    ['Видео: играть / пауза', 'video', () => ctlDo('video.play', {}), 'ролик play pause esita paus'],
    ['Остановить все макросы', 'macro', () => ctlDo('macro.stop', {}), 'автоматизация стоп stop macros peata'],
    ['Доступ с телефона: QR-код', 'phone', () => { const x = selectedItems()[0] || workEntries()[0]; if (x) rmOpen(x.item); else flashStatus('Сначала выберите песню или презентацию'); }, 'пульт смартфон планшет телефон phone remote tablet qr telefon pult'],
    ['Настроить экраны: где зал, где эфир', 'output', () => ScreensWizard.open(), 'монитор проектор экран мастер display projector ekraan'],
    ['Новая библиотека или плейлист, импорт, источник', 'add', click('addMenu'), 'добавить камера импорт песни pro6 powerpoint add import lisa'],
    ['Источники: камеры, экраны, NDI', 'sources', () => { if (!settings.poolOpen) togglePool(); setSrcMode(true); }, 'трансляция захват телефон airplay miracast camera capture live kaamera'],
    ['Группа: телефоны музыкантов и певцов', 'team', click('teamOpen'), 'телефон приложение ноты аккорды band phone bänd'],
    ['Обучение: пройти заново', 'note', () => Tour.start(), 'помощь урок help tutorial abi õpetus'],
    ['Шкала времени: когда появляются объекты темы', 'keyframe', () => openThemeTab(), 'анимация timeline animation ajatelg'],
    ['Готовые стили текста', 'text', () => openThemeTab(), 'обводка тень плашка контур outline shadow stiil'],
  ];
  const listsScreen = () => { if (tab !== 'service' && tab !== 'bible') setTab('service'); };
  // Подпись без значка «i»
  const nameOf = (el) => { const i = el.querySelector('.info-i'); const s = I18n.src(el).replace(/\s+/g, ' ').trim(); const x = i ? I18n.src(i).trim() : ''; return (x && s.endsWith(x) ? s.slice(0, -x.length) : s).trim(); };
  const flash = (el) => {
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.classList.add('cmd-found');
    setTimeout(() => el.classList.remove('cmd-found'), 2200);
  };
  function settingsRows() {
    const out = [];
    document.querySelectorAll('#setDialog .set-sec').forEach((sec) => {
      const nav = document.querySelector(`.set-nav button[data-sec="${sec.dataset.sec}"]`);
      if (!nav || nav.hidden) return;
      const where = I18n.src(nav).trim();
      out.push({ id: 'set.' + sec.dataset.sec, name: where, where: 'Настройки', icon: nav.dataset.icon || 'settings', run: () => openSettings(sec.dataset.sec) });
      const seen = new Set();
      sec.querySelectorAll('.set-group > h2, .field > span:first-child, .field > label.check, .set-group label.check').forEach((el) => {
        const name = nameOf(el);
        if (name.length < 4 || name.length > 90 || /[.:]$/.test(name) || name === where || seen.has(name)) return;
        seen.add(name);
        out.push({ id: 'set.' + sec.dataset.sec + '.' + out.length, name, where: 'Настройки → ' + where, icon: nav.dataset.icon || 'settings', run: () => { openSettings(sec.dataset.sec); flash(el.closest('.field') || el.closest('.set-group')); } });
      });
    });
    return out;
  }
  function build() {
    const km = keymap();
    const list = [];
    for (const [g, l] of ACTIONS) for (const [id, name, , fn] of l) {
      const c = (km[id] || [])[0];
      list.push({ id: 'key.' + id, act: id, name, where: g, icon: 'keys', key: c ? prettyCombo(c).replace(/ \+ /g, '+') : '', run: fn });
    }
    for (const [name, icon, fn, also] of MORE) list.push({ id: 'more.' + name, name, where: 'Функция', icon, run: fn, also });
    for (const x of (lib && lib.timers) || []) if (x.name) list.push({ id: 'timer.' + x.id, name: x.name, own: true, where: 'Таймер: пуск или пауза', icon: 'timer', run: () => ctlDo('timer', { id: x.id, op: 'toggle' }) });
    for (const m of (lib && lib.macros) || []) if (m.name) list.push({ id: 'macro.' + m.id, name: m.name, own: true, where: 'Запустить макрос', icon: 'macro', run: () => ctlDo('macro', { id: m.id }) });
    list.push(...settingsRows());
    return list.map((c) => {
      const all = c.own ? [c.name] : I18n.all(c.name);
      return { cmd: c, kind: 'cmd', name: c.name, keys: all.map(qNorm), text: qNorm([...all, ...I18n.all(c.where), c.also || ''].join(' ')) };
    });
  }
  const list = (fresh) => { if (!rows || fresh) rows = build(); return rows; };
  // По началу названия, по названию, потом по остальным словам
  function find(q, words) {
    const t = [[], [], []];
    for (const r of list()) {
      if (r.keys.some((k) => k.startsWith(q))) t[0].push(r);
      else if (r.keys.some((k) => words.every((w) => k.includes(w)))) t[1].push(r);
      else if (words.every((w) => r.text.includes(w))) t[2].push(r);
    }
    return t.flat();
  }
  function run(r) {
    closeQuick();
    if (r.cmd.act && !AirMode.allow(r.cmd.act)) return;
    const bad = (e) => { flashStatus('Сейчас это сделать нельзя'); console.error(e); };
    try { Promise.resolve(r.cmd.run()).then((x) => { if (x && x.err) flashStatus(x.err, true); }, bad); } catch (e) { bad(e); }
  }
  function preview(box, r) {
    const c = r.cmd;
    box.append(qEl('div', 'q-meta', c.where));
    if (c.act) box.append(qEl('div', 'q-sub', 'Горячая клавиша'), qEl('div', c.key ? 'q-hot' : 'q-meta', c.key || 'Не назначена'));
    const bar = qEl('div', 'q-cmdbtns');
    const go = qEl('button', 'primary', c.id.startsWith('set.') ? 'Открыть настройку' : 'Выполнить');
    go.addEventListener('click', () => run(r));
    bar.append(go);
    if (c.act) {
      const k = qEl('button', '', c.key ? 'Изменить клавишу…' : 'Назначить клавишу…');
      k.addEventListener('click', () => { closeQuick(); openSettings('keys'); });
      bar.append(k);
    }
    box.append(bar);
  }
  return { list, find, run, preview };
})();
