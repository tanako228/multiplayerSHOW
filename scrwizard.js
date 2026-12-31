/* ---------- Мастер экранов: «Настроить экраны» ----------
   Картинка мониторов, как они стоят; каждому — роль. «Зал» — то, что видят люди (первый экран группы «Зал»; его ещё нет —
   создаётся здесь; второй монитор зала — ещё один выход того же экрана). Другие свои экраны — плитками по именам. «Эфир» — сцена из готовых макетов: музыкантам, ведущему, на трансляцию.
   Меняется только то, что поменяли здесь, и только по «Готово». Вывод сам не включается. */
const ScreensWizard = (() => {
  let dlg = null;
  let was = {};   // что настроено сейчас: id монитора → { role, sid?, name? }
  let now = {};   // что выбрано в окне
  let cur = null; // выбранный монитор
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const AIR = [
    ['st-curnext', 'Музыкантам', 'Текущий и следующий слайд'], ['st-chords', 'С аккордами', 'Слайд и аккорды песни'],
    ['st-host', 'Ведущему', 'Заметки и таймер'], ['st-timer', 'С таймером', 'Слайды и таймер'],
    ['broadcast', 'Трансляция', 'Камера и текст песни'], ['st-multi', 'Все экраны сразу', 'Оператору'],
  ];
  const hasD = (o, id) => o.kind === 'display' && Number(o.display) === id;
  function read() {
    const m = {};
    for (const d of displays) {
      if (d.here) { m[d.id] = { role: 'here' }; continue; }
      const sc = (lib.scenes || []).find((x) => (x.outputs || []).some((o) => hasD(o, d.id)));
      const z = lib.screens.find((x) => (x.outputs || []).some((o) => hasD(o, d.id)));
      if (z && z === hallScreen()) m[d.id] = { role: 'hall' };
      else if (sc) m[d.id] = { role: 'air', sid: sc.id, name: sc.name };
      else if (z) m[d.id] = { role: 'own', sid: z.id, name: z.name };
      else m[d.id] = { role: 'none' };
    }
    return m;
  }
  const same = (a, b) => a.role === b.role && (a.sid || '') === (b.sid || '') && (a.tpl || '') === (b.tpl || '');
  const roleText = (r) => ({ hall: 'Зал', none: 'Не используется', here: 'Здесь программа', own: r.name, air: 'Эфир: ' + (r.name || '') })[r.role];

  function build() {
    dlg = document.createElement('dialog');
    dlg.id = 'scrWiz';
    dlg.className = 'wide';
    dlg.innerHTML = `<div class="dlg-head"><h2>Настроить экраны</h2><button type="button" class="dlg-x" title="Закрыть">×</button></div>
      <div class="dlg-body">
        <p class="hint">Щёлкните по монитору и выберите, что он показывает. Мониторы стоят так, как в Windows.</p>
        <div class="disp-map sw-map"></div>
        <div class="sw-roles"></div>
      </div>
      <div class="dlg-foot"><button type="button" class="sw-ident" data-icon="screen">Показать номера</button>
        <button type="button" class="sw-ed" data-icon="screens">Редактор сцен</button><span class="spacer"></span>
        <button type="button" class="sw-no">Отмена</button><button type="button" class="primary sw-ok">Готово</button></div>`;
    document.body.append(dlg);
    dlg.querySelector('.dlg-x').addEventListener('click', () => dlg.close());
    dlg.querySelector('.sw-no').addEventListener('click', () => dlg.close());
    dlg.querySelector('.sw-ident').addEventListener('click', () => window.api.identifyDisplays());
    dlg.querySelector('.sw-ed').addEventListener('click', () => { dlg.close(); openScreensTab(); });
    dlg.querySelector('.sw-ok').addEventListener('click', apply);
    Icons.apply(dlg);
  }
  function drawMap() {
    const map = dlg.querySelector('.sw-map');
    map.replaceChildren();
    if (!displays.length) { map.textContent = 'Мониторов нет'; return; }
    const x0 = Math.min(...displays.map((d) => d.bx || 0)), y0 = Math.min(...displays.map((d) => d.by || 0));
    const x1 = Math.max(...displays.map((d) => (d.bx || 0) + d.bw)), y1 = Math.max(...displays.map((d) => (d.by || 0) + d.bh));
    const k = Math.min(680 / Math.max(1, x1 - x0), 230 / Math.max(1, y1 - y0));
    map.style.width = Math.round((x1 - x0) * k) + 'px';
    map.style.height = Math.round((y1 - y0) * k) + 'px';
    for (const d of displays) {
      const r = now[d.id];
      const b = el('button', `disp-box sw-${r.role}` + (d.id === cur ? ' on' : ''));
      b.type = 'button';
      Object.assign(b.style, { left: ((d.bx || 0) - x0) * k + 'px', top: ((d.by || 0) - y0) * k + 'px', width: d.bw * k + 'px', height: d.bh * k + 'px' });
      b.append(el('b', null, d.n || ''), el('span', null, roleText(r)), el('small', null, d.name || ''));
      b.lastChild.dataset.noi18n = '1';
      b.title = d.label;
      b.disabled = !!d.here;
      b.addEventListener('click', () => { cur = d.id; draw(); });
      map.append(b);
    }
  }
  function tile(name, sub, icon, on, fn, user) {
    const b = el('button', 'sw-tile');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(on));
    const t = el('span', 'sw-t');
    t.append(el('b', null, name), el('small', null, sub));
    if (user) t.firstChild.dataset.noi18n = '1';
    b.append(Icons.el(icon), t);
    b.addEventListener('click', fn);
    return b;
  }
  function drawRoles() {
    const box = dlg.querySelector('.sw-roles');
    box.replaceChildren();
    const d = displays.find((x) => x.id === cur);
    if (!d) {
      box.append(el('p', 'hint', displays.some((x) => !x.here) ? 'Выберите монитор на картинке.' : 'Подключён один монитор, и на нём программа. Подключите проектор или второй монитор: он появится здесь сам.'));
      return;
    }
    const r = now[cur];
    const set = (v) => () => { now[cur] = v; draw(); };
    box.append(el('h3', null, `Монитор ${d.n || ''}: что показывать`));
    const g = el('div', 'sw-grid');
    g.append(tile('Зал', 'Слайды, видео и Библия для людей', 'show', r.role === 'hall', set({ role: 'hall' })),
      tile('Не использовать', 'Монитор остаётся свободным', 'close', r.role === 'none', set({ role: 'none' })));
    for (const s of lib.screens) if (s !== hallScreen()) g.append(tile(s.name, 'Ваш экран', 'screens', r.role === 'own' && r.sid === s.id, set({ role: 'own', sid: s.id, name: s.name }), true));
    box.append(g, el('h3', null, 'Эфир: свои сцены'));
    const a = el('div', 'sw-grid');
    for (const sc of lib.scenes || []) a.append(tile(sc.name, 'Уже есть', 'stage', r.role === 'air' && r.sid === sc.id, set({ role: 'air', sid: sc.id, name: sc.name }), true));
    for (const [tpl, name, sub] of AIR) a.append(tile(name, sub, 'stage', r.role === 'air' && r.tpl === tpl, set({ role: 'air', tpl, name })));
    box.append(a);
  }
  const draw = () => { drawMap(); drawRoles(); };

  function apply() {
    const changed = displays.filter((d) => !d.here && !same(was[d.id] || { role: 'none' }, now[d.id]));
    if (!changed.length) { dlg.close(); return; } // выбрали то, что уже назначено, — «Готово» просто закрывает окно
    const out = (d) => ({ kind: 'display', display: d.id, dkey: dispKey(d) });
    const ids = new Set(changed.map((d) => d.id));
    const without = (x) => { if (Array.isArray(x.outputs)) x.outputs = x.outputs.filter((o) => !(o.kind === 'display' && ids.has(Number(o.display)))); };
    // Снять прежние назначения только у мониторов, которые поменяли
    lib.screens.forEach(without);
    (lib.scenes || []).forEach(without);
    for (const d of changed) {
      const r = now[d.id];
      if (r.role === 'hall') {
        let h = hallScreen();
        if (!h) { // экрана зала ещё нет — создать, в разрешении этого монитора
          const max = displayMax(d);
          h = scNewScreen({ name: I18n.t('Зал'), w: max.W, h: max.H, sound: !lib.screens.some((s) => s.sound) });
          lib.screens.unshift(h);
        }
        h.outputs = [...(h.outputs || []), out(d)];
      } else if (r.role === 'own') {
        const s = lib.screens.find((x) => x.id === r.sid);
        if (s) s.outputs = [...(s.outputs || []), out(d)];
      } else if (r.role === 'air') {
        let sc = r.sid && lib.scenes.find((x) => x.id === r.sid);
        if (!sc) {
          const t = scTemplate(r.tpl);
          const l = scAddLayout(scLayoutFrom(t, { bg: undefined }), false);
          sc = scNewScene(l, { bg: t.bg || '#000000', follow: !!t.follow, name: I18n.t(r.name) });
          lib.scenes.push(sc);
        }
        sc.outputs = [...(sc.outputs || []), out(d)];
      }
    }
    saveLib();
    scSend();
    if (scTabOn) scRenderAll(true);
    outGroupsSync();
    dlg.close();
    const air = displays.some((d) => now[d.id] && now[d.id].role === 'air');
    Notify.show({ kind: 'ok', title: 'Экраны настроены', text: air ? 'Включить показ — галочки «Зал» и «Сцена» (это «Эфир») над «Предпросмотром».' : 'Включить показ — галочка «Зал» над «Предпросмотром».' });
  }
  function open(id) {
    if (typeof lib === 'undefined' || !lib || !Array.isArray(lib.screens)) return;
    if (!dlg) build();
    was = read();
    now = JSON.parse(JSON.stringify(was));
    const free = displays.filter((d) => !d.here);
    cur = id || (free.length === 1 ? free[0].id : null);
    draw();
    if (!dlg.open) dlg.showModal();
  }
  // Подключили новый монитор — только предложить (сам он ничего не показывает)
  let known = displays.length ? new Set(displays.map((d) => d.id)) : null;
  function seen(list) {
    const ids = list.map((d) => d.id);
    const fresh = known ? list.filter((d) => !known.has(d.id) && !d.here && !dispTaken(d.id, '', -2).length) : [];
    if (fresh.length) Notify.show({ kind: 'info', title: fresh.length > 1 ? 'Подключены новые мониторы' : 'Подключён новый монитор', text: fresh.map((d) => d.label).join('\n'), actions: [{ label: 'Настроить', run: () => open(fresh[0].id) }] });
    known = new Set([...(known || []), ...ids]);
    if (dlg && dlg.open) { was = read(); for (const d of displays) if (!now[d.id]) now[d.id] = was[d.id]; draw(); }
  }
  for (const id of ['scWizBtn', 'setWizBtn']) $(id).addEventListener('click', () => { if ($('setDialog').open) $('setDialog').close(); open(); });
  return { open, seen };
})();
