/* Окно «Предложенные песни» (01.01.2027) — группа. Телефон (гость из другой церкви или свой) отправил сюда песни: app/swap.js →
   teamapi.js putOffer → teamoffers.js. Здесь оператор смотрит, что прислали, выбирает песни и куда их положить:
   в свою библиотеку или в библиотеки, в которых они лежали там (создаются здесь). Пишет team.js: onTeamSongs — один шаг Ctrl+Z.
   Там же выбор сетлистов, которые видит человек (#tmAccDlg). Общее — из team.js: grEl, grBtn, grDo, grCall, grInfo. */
const TeamOffer = (() => {
  let cur = null;        // открытое предложение (offerInfo)
  let seen = null;       // какие предложения уже показали островком
  const sel = new Set();
  let open1 = '';        // у какой песни раскрыт текст
  let busy = false;
  const isles = new Map(); // островки «Предлагают песни»

  const list = () => (grInfo && grInfo.grp && grInfo.grp.offers) || [];
  const from = (o) => (o.pc ? `«${o.pc}»` : `«${o.who}»`);

  // Новое предложение — островок с кнопкой (team.js зовёт после каждого состояния группы)
  function watch() {
    const l = list();
    const was = seen || new Set();
    for (const o of l) if (!was.has(o.id)) isles.set(o.id, Notify.show({ kind: 'info', id: 'offer-' + o.id, sticky: true, title: 'Предлагают песни',
      text: `${o.who} отправил(а) песни с компьютера ${from(o)}: ${o.n}`, actions: [{ label: 'Посмотреть', primary: true, run: () => show(o.id) }, { label: 'Позже', run() {} }] }));
    seen = new Set(l.map((o) => o.id));
    if (cur && !seen.has(cur.id) && !busy && $('offDlg').open) $('offDlg').close();
  }
  // Строки «ждут решения» — вверху раздела «Профили»
  function rows() {
    const l = list();
    if (!l.length) return [];
    return [grEl('h3', '', `Предложенные песни (${l.length})`), ...l.map((o) => {
      const row = grEl('div', 'tm-req');
      const who = grEl('span', 'who');
      who.append(grEl('b', '', o.who), grEl('span', 'tm-sub', `Песен: ${o.n}, с компьютера ${from(o)}`), grEl('span', 'tm-sub', grFmt(o.at)));
      const acts = grEl('span', 'acts');
      acts.append(grBtn('Посмотреть', () => show(o.id), true), grBtn('Удалить', () => drop(o)));
      row.append(who, acts);
      return row;
    })];
  }

  async function show(id, rest) { // rest — часть уже добавили: остальное само не отмечать
    const r = await grCall(window.api.teamDo({ act: 'offer', id }));
    if (!r || !r.ok) return;
    cur = r.info.res;
    sel.clear();
    if (isles.has(id)) { isles.get(id).close(); isles.delete(id); }
    for (const s of cur.songs) if (!rest && !s.same && !s.twin) sel.add(s.id);
    open1 = '';
    $('offQ').value = '';
    const pc = grEl('span', '', from(cur));
    pc.setAttribute('data-noi18n', ''); // имя компьютера «Дом» — не «House»
    $('offTitle').replaceChildren(grEl('span', '', 'Песни с компьютера'), ' ', pc);
    $('offWho').textContent = `${cur.who} предлагает добавить песни. Отметьте нужные и выберите, куда их положить.`;
    const l = $('offLib');
    l.replaceChildren(...lib.libraries.map((x) => { const o = Object.assign(grEl('option', '', x.name), { value: x.id }); o.setAttribute('data-noi18n', ''); return o; }), Object.assign(grEl('option', '', 'Новая библиотека…'), { value: '' }));
    if (lib.view && lib.view.kind === 'lib' && lib.libraries.some((x) => x.id === lib.view.id)) l.value = lib.view.id;
    $('offNew').value = cur.pc || cur.who;
    $('offTheirs').checked = true;
    modePaint();
    paint();
    if (!$('offDlg').open) $('offDlg').showModal();
  }
  function modePaint() {
    const mine = $('offMine').checked;
    $('offLib').disabled = !mine;
    $('offNew').hidden = !mine || !!$('offLib').value;
    const names = [...new Set(cur.songs.filter((s) => sel.has(s.id)).flatMap((s) => (s.lns.length ? s.lns : [cur.pc || cur.who])))];
    // Как назовутся (team.js: onTeamSongs): у своей библиотеки такое же имя — чужая получит приписку
    const nice = (n) => { const was = lib.libraries.find((l) => l.src && l.src.pc === (cur.sid || cur.pc || cur.who) && l.src.name === n); return was ? was.name : lib.libraries.some((l) => l.name === n) ? `${n} (${cur.pc || cur.who})` : n; };
    $('offLibs').textContent = names.length ? names.map((n) => `«${nice(n)}»`).join(', ') : '—';
  }
  const shown = () => { const q = $('offQ').value.trim().toLowerCase().replace(/ё/g, 'е'); return q ? cur.songs.filter((s) => (s.name + '\n' + s.text).toLowerCase().replace(/ё/g, 'е').includes(q) || s.number === q) : cur.songs; };
  function paint() {
    $('offList').replaceChildren(...shown().map((s) => {
      const box = grEl('div', 'off-it' + (sel.has(s.id) ? ' on' : ''));
      const row = grEl('label', 'off-row');
      const c = Object.assign(grEl('input'), { type: 'checkbox', checked: sel.has(s.id) });
      c.addEventListener('change', () => { if (c.checked) sel.add(s.id); else sel.delete(s.id); box.classList.toggle('on', c.checked); foot(); });
      const w = grEl('span', 'who');
      const t = grEl('b', '', (s.number ? s.number + '. ' : '') + s.name);
      t.setAttribute('data-noi18n', '');
      const sub = grEl('span', 'tm-sub');
      const tags = [];
      if (s.chords) tags.push('аккорды');
      if (s.sheets) tags.push('ноты');
      if (s.text2) tags.push('два языка');
      if (s.lns.length) { const n = grEl('span', '', s.lns.join(', ')); n.setAttribute('data-noi18n', ''); sub.append(n); }
      for (const x of tags) sub.append(grEl('span', 'off-tag', x));
      w.append(t, sub);
      row.append(c, w);
      if (s.same) row.append(grEl('span', 'off-st', 'уже есть'));
      else if (s.twin) row.append(grEl('span', 'off-st', 'название есть, текст другой'));
      const more = grBtn('Текст', () => { open1 = open1 === s.id ? '' : s.id; const y = $('offList').scrollTop; paint(); $('offList').scrollTop = y; });
      more.setAttribute('aria-expanded', String(open1 === s.id));
      const line = grEl('div', 'off-line');
      line.append(row, more);
      box.append(line);
      if (open1 === s.id) { const p = grEl('pre', 'off-text', s.text); p.setAttribute('data-noi18n', ''); box.append(p); }
      return box;
    }));
    foot();
  }
  function foot() {
    const l = shown();
    const n = l.filter((s) => sel.has(s.id)).length;
    $('offAll').checked = !!l.length && n === l.length;
    $('offAll').indeterminate = n > 0 && n < l.length;
    $('offGo').textContent = sel.size ? `Добавить песни: ${sel.size}` : 'Выберите песни';
    $('offGo').disabled = busy || !sel.size;
    modePaint();
  }
  async function take() {
    if (busy || !cur || !sel.size) return;
    const mine = $('offMine').checked;
    const name = $('offNew').value.trim();
    if (mine && !$('offLib').value && !name) { $('offNew').focus(); return; }
    busy = true;
    $('offGo').disabled = true;
    $('offGo').textContent = 'Добавляю…';
    const id = cur.id;
    const r = await grCall(window.api.teamDo({ act: 'offerTake', id, ids: [...sel], mode: mine ? 'mine' : 'theirs', lib: mine ? $('offLib').value : '', newLib: mine && !$('offLib').value ? name : '' }));
    busy = false;
    if (!r || !r.ok) { foot(); return; }
    const x = r.info.res;
    flashStatus(x.have ? `Добавлено песен: ${x.n}, уже были: ${x.have}. Ctrl+Z — вернуть` : `Добавлено песен: ${x.n}. Ctrl+Z — вернуть`, true);
    if (x.left) await show(id, true); else $('offDlg').close();
  }
  async function drop(o) {
    if (!(await askYes(`Убрать предложенные песни (${from(o)})? В библиотеку они не попадут.`, 'Убрать', true))) return;
    await grDo({ act: 'offerDrop', id: o.id }, 'Предложенные песни убраны');
    if ($('offDlg').open) $('offDlg').close();
  }

  /* ----- Какие песни видит человек ----- */

  let who = null;
  const access = (p) => {
    const box = grEl('label', 'tm-acc');
    box.append(document.createTextNode('Песни '));
    const s = grEl('select');
    s.setAttribute('aria-label', 'Какие песни видит: ' + p.name);
    const some = p.acc && Array.isArray(p.acc.sets);
    const n = some ? (lib && lib.playlists || []).filter((x) => x.team && p.acc.sets.includes(x.id)).length : 0;
    for (const [v, t] of [['all', 'вся база'], ['sets', 'все сетлисты'], ['some', some ? `выбранные сетлисты: ${n}` : 'выбранные сетлисты…']]) s.append(Object.assign(grEl('option', '', t), { value: v }));
    s.value = some ? 'some' : p.acc ? 'sets' : 'all';
    s.disabled = !!p.op;
    box.title = p.op ? 'С полным управлением человек видит всю программу. Снимите «Полное управление», чтобы ограничить песни' : 'Вся база — телефон скачивает все песни. Сетлисты — только песни из плейлистов с галочкой «Для группы»';
    s.addEventListener('change', () => {
      const v = s.value;
      s.blur();
      if (v === 'some') { pick(p); return; }
      grDo({ act: 'person', id: p.id, acc: v === 'sets' ? { sets: null } : null }, v === 'sets' ? `«${p.name}» видит только сетлисты` : `«${p.name}» видит все песни`);
    });
    box.append(s);
    const out = [box];
    if (some && !p.op) out.push(grBtn('Выбрать сетлисты', () => pick(p)));
    return out;
  };
  function pick(p) {
    who = p;
    const on = new Set(p.acc && p.acc.sets || []);
    const l = lib.playlists.filter((x) => x.team).sort((a, b) => (b.team.date || '').localeCompare(a.team.date || ''));
    $('tmAccTitle').textContent = `Сетлисты для «${p.name}»`;
    $('tmAccList').replaceChildren(...(l.length ? l.map((x) => {
      const r = grEl('label', 'off-row');
      const c = Object.assign(grEl('input'), { type: 'checkbox', checked: on.has(x.id), value: x.id });
      const w = grEl('span', 'who');
      const b = grEl('b', '', x.name);
      b.setAttribute('data-noi18n', '');
      w.append(b, grEl('span', 'tm-sub', `Песен: ${new Set(x.entries.filter((e) => (lib.items[e.item] || {}).kind === 'song').map((e) => e.item)).size}` + (x.team.date ? ` · ${x.team.date}` : '')));
      r.append(c, w);
      return r;
    }) : [grEl('p', 'hint', 'Сетлистов пока нет: отметьте плейлист «Для группы» в разделе «Сетлисты».')]));
    if (!$('tmAccDlg').open) $('tmAccDlg').showModal();
  }

  $('offQ').addEventListener('input', () => cur && paint());
  $('offAll').addEventListener('change', () => { const y = $('offAll').checked; for (const s of shown()) if (y) sel.add(s.id); else sel.delete(s.id); paint(); });
  for (const id of ['offMine', 'offTheirs', 'offLib']) $(id).addEventListener('change', modePaint);
  $('offGo').addEventListener('click', take);
  $('offDrop').addEventListener('click', () => cur && drop(cur));
  $('offDlg').addEventListener('close', () => { cur = null; });
  $('tmAccDlg').addEventListener('close', () => { who = null; grPaint(); });
  $('tmAccGo').addEventListener('click', () => {
    if (!who) return;
    const ids = [...$('tmAccList').querySelectorAll('input:checked')].map((c) => c.value);
    const p = who;
    $('tmAccDlg').close();
    grDo({ act: 'person', id: p.id, acc: { sets: ids } }, `«${p.name}»: доступно сетлистов — ${ids.length}`);
  });
  $('tmAccNew').addEventListener('change', (e) => { e.target.blur(); grDo({ act: 'accNew', acc: e.target.value }, 'Сохранено — действует для тех, кто войдёт впервые'); });
  $('tmOfferOn').addEventListener('change', (e) => grDo({ act: 'offerOn', on: e.target.checked }, e.target.checked ? 'Песни с телефонов принимаются' : 'Песни с телефонов больше не принимаются'));
  function opts() { const a = grInfo.grp.auth; if (document.activeElement !== $('tmAccNew')) $('tmAccNew').value = a.acc || 'all'; $('tmOfferOn').checked = a.offer !== false; }

  return { watch, rows, show, access, opts };
})();
