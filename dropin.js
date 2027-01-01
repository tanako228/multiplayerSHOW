/* ---------- Файлы, брошенные в программу: «Куда добавить?» ----------
   Файл из Проводника можно бросить в любое место (решение владельца, 28.12.2026):
     — на плейлист или библиотеку слева (строка подсвечивается) — сразу туда, без вопросов;
     — в любое другое место — окно #dropIn: библиотека (основная уже выбрана), плейлисты и папка медиапула.
   Выбрали папку медиапула — галочки библиотеки и плейлистов снимаются: файл только в медиапул. Потом можно отметить и их —
   файл ляжет во все отмеченные места (или только в медиапул и плейлист). В медиапул идут фото, видео и музыка.
   «Готово» и щелчок мимо окна — добавить, Esc и «Отмена» — нет. Новое всегда ложится в библиотеку, в плейлист — запись о нём.
   Темы идут в свои темы, переводы — в «Библию», пресеты настроек — в список пресетов: для них спрашивать нечего. Основная библиотека — settings.dropLib.
   Что за файлы, решает main.js (add:kinds), разбирает addAnything (playlist.js). */
const DropIn = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const dlg = $('dropIn');
  let cur = null; // { names, media, other, res — обещание разбора, libId ('' — без библиотеки, только с папкой пула), pls: Set, pool }
  let dirs = []; // папки медиапула с вложенными: [{ path, name, lvl }]
  const dirName = (p) => String(p).split(/[\\/]/).filter(Boolean).pop() || p;
  // extra — ещё место для сообщения (папка медиапула)

  // Библиотека по умолчанию: выбранная в окне, иначе первая; нет ни одной — новая
  function mainLib() {
    let l = lib.libraries.find((x) => x.id === settings.dropLib) || lib.libraries[0];
    if (!l) { l = { id: newId(), name: freeName('lib', 'Библиотека'), items: [] }; lib.libraries.push(l); }
    return l;
  }
  const rowAt = (e) => { const r = e.target.closest && e.target.closest('#plList .svc-row[data-view], #libList .svc-row[data-view]'); return r || null; };

  // items → библиотека l и плейлисты pls
  function put(items, l, pls, extra) {
    for (const it of items) {
      if (!it.kind) it.kind = Slides.presKind(it);
      lib.items[it.id] = it;
      if (l) putItem('lib', l, it.id);
      for (const p of pls) putItem('pl', p, it.id);
    }
    if (!findView()) lib.view = pls[0] ? { kind: 'pl', id: pls[0].id } : l ? { kind: 'lib', id: l.id } : lib.view;
    saveLib();
    renderService();
    const to = [...(extra ? [extra] : []), l, ...pls].filter(Boolean).map((x) => `«${x.name}»`).join(', ');
    flashStatus((items.length === 1 ? `«${items[0].name}» → ` : `Добавлено: ${items.length} → `) + to, true);
  }
  const read = (paths) => window.api.addRead(paths, { slideWidth: slideWidth(), groupDecks: true, askPptx: true });

  async function drop(paths, view) {
    if (!lib || !paths.length) return;
    if (typeof AirMode !== 'undefined' && AirMode.deny()) return;
    const kinds = window.api.addKinds ? await window.api.addKinds(paths) : paths.map(() => 'other');
    const bibles = paths.filter((_p, i) => kinds[i] === 'bible' || (tab === 'bible' && kinds[i] === 'other'));
    const rest = paths.filter((p) => !bibles.includes(p));
    if (bibles.length) await addBibles(bibles);
    if (!rest.length) return;
    const themes = rest.filter((p) => kinds[paths.indexOf(p)] === 'theme');
    if (themes.length) await addAnything(await read(themes), true);
    const presets = rest.filter((p) => kinds[paths.indexOf(p)] === 'preset');
    if (presets.length) {
      let n = 0;
      for (const f of (await read(presets)).files) { try { n += presetAdd(JSON.parse(decodeText(f.bytes))); } catch { showNotice(`Не удалось прочитать «${f.name}»`, true); } }
      if (n) flashStatus('Вид программы из файла — в «Настройки → Пресеты»: включите его там', true);
    }
    const files = rest.filter((p) => !themes.includes(p) && !presets.includes(p));
    if (!files.length) return;
    const v = view ? keyView(view) : null;
    const x = v && findView(v);
    if (x) { // бросили прямо на строку списка
      const l = v.kind === 'lib' ? x : mainLib();
      await addAnything(await read(files), true, (items) => put(items, l, v.kind === 'pl' ? [x] : []));
      return;
    }
    if (dlg.open) finish(); // прошлые файлы — туда, что выбрано
    const media = files.filter((p) => ['image', 'video', 'audio'].includes(kinds[paths.indexOf(p)]));
    cur = { names: files.map((p) => p.split(/[\\/]/).pop()), media, other: files.length - media.length, libId: mainLib().id, pls: new Set(), pool: '' };
    cur.res = read(files); // разбираем, пока человек выбирает: PowerPoint и PDF — дело не мгновенное
    cur.res.catch(() => {});
    render();
    dlg.showModal();
    $('dropInOk').focus();
    if (media.length) loadDirs();
  }

  async function finish() {
    const c = cur;
    cur = null;
    if (dlg.open) dlg.close();
    if (!c) return;
    const only = !!c.pool && !c.libId; // без библиотеки: только медиапул или медиапул и плейлисты
    const l = only ? null : lib.libraries.find((x) => x.id === c.libId) || mainLib();
    const extra = c.pool ? { name: dirName(c.pool) } : null;
    const pls = lib.playlists.filter((p) => c.pls.has(p.id));
    try {
      const res = await c.res;
      const moved = c.pool && c.media.length ? await window.api.poolCopy(c.media, c.pool) : null;
      if (moved) for (const i of res.media.items) if (moved.files[i.path]) Object.assign(i, moved.files[i.path]); // играет копия из медиапула
      if (only && !pls.length) res.media.items = res.media.items.filter((i) => i.type === 'deck'); // презентации — в библиотеку
      if (only && !pls.length) {
        const n = c.media.length - moved.errors.length;
        if (n > 0) flashStatus((n === 1 ? `«${dirName(c.media[0])}» → ` : `Добавлено: ${n} → `) + `«${extra.name}»`, true);
      }
      if (only && !pls.length && !c.other) { /* только медиапул — в списки класть нечего */ }
      else if (!only) await addAnything(res, true, (items) => put(items, l, pls, extra));
      else {
        // Песни, PowerPoint, PDF в медиапул не кладутся — им нужна библиотека, иначе потом не найти
        const own = new Set(res.media.items.map((i) => i.path));
        const isMedia = (it) => it.slides.length > 0 && it.slides.every((s) => s.path && own.has(s.path));
        await addAnything(res, true, (items) => {
          const m = items.filter(isMedia);
          const o = items.filter((it) => !isMedia(it));
          if (m.length) put(m, null, pls, extra);
          if (o.length) put(o, mainLib(), pls);
        });
      }
      if (moved && moved.errors.length) showNotice('Не удалось скопировать в медиапул: ' + moved.errors.join('; '), true);
    } catch (e) { showNotice('Не удалось добавить: ' + e.message, true); }
  }
  function cancel() { cur = null; if (dlg.open) dlg.close(); }

  function render() {
    const n = cur.names;
    $('dropInFiles').textContent = n.slice(0, 3).join(', ') + (n.length > 3 ? '…' : '');
    $('dropInFiles').title = n.join('\n');
    $('dropInN').textContent = n.length > 1 ? `Файлов: ${n.length}` : '';
    const row = (name, on, cls, fn, tip) => {
      const b = el('button', 'di-row' + (on ? ' on' : ''));
      b.type = 'button';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.append(el('span', 'di-dot ' + cls), el('span', 'di-name', name));
      if (tip) b.append(el('span', 'hint', tip));
      b.addEventListener('click', fn);
      return b;
    };
    const main = settings.dropLib && lib.libraries.some((x) => x.id === settings.dropLib) ? settings.dropLib : (lib.libraries[0] || {}).id;
    // С папкой медиапула библиотека не обязательна: щелчок по отмеченной снимает её
    const pickLib = (id) => { cur.libId = cur.pool && cur.libId === id ? '' : id; render(); };
    $('dropInLibs').replaceChildren(...lib.libraries.map((l) => row(l.name, l.id === cur.libId, 'one', () => pickLib(l.id), l.id === main ? 'основная' : '')));
    $('dropInPls').replaceChildren(...lib.playlists.map((p) => row(p.name, cur.pls.has(p.id), 'many', () => { if (!cur.pls.delete(p.id)) cur.pls.add(p.id); render(); })));
    if (!lib.playlists.length) $('dropInPls').append(el('p', 'hint', 'Плейлистов пока нет'));
    $('dropInMainRow').hidden = !cur.libId || cur.libId === main;
    $('dropInMain').checked = false;
    $('dropInPoolRow').hidden = !cur.media.length;
    const top = $('dropInDirs').scrollTop;
    $('dropInDirs').replaceChildren(...dirs.map((d) => {
      const b = row(d.name, d.path === cur.pool, 'one', () => pickDir(d.path));
      b.title = d.path;
      if (d.lvl) b.style.paddingLeft = 10 + d.lvl * 20 + 'px';
      return b;
    }));
    if (!dirs.length) $('dropInDirs').append(el('p', 'hint', 'Папок в медиапуле пока нет — добавьте кнопкой «＋»'));
    $('dropInDirs').scrollTop = top;
    $('dropInPoolHint').textContent = cur.pool && !cur.libId && cur.other ? `В медиапул лягут только фото, видео и музыка, остальное — в библиотеку «${(lib.libraries.find((x) => x.id === main) || { name: '' }).name}»` : '';
  }

  // Папка медиапула: отметили — файл только туда, библиотеку и плейлисты можно отметить потом; сняли — снова основная библиотека
  function pickDir(p) {
    if (cur.pool === p) { cur.pool = ''; if (!cur.libId) cur.libId = mainLib().id; } else {
      if (!cur.pool) { cur.libId = ''; cur.pls.clear(); }
      cur.pool = p;
    }
    render();
  }
  async function loadDirs() {
    const roots = settings.poolFolders || [];
    const l = await window.api.poolDirs(roots).catch(() => null);
    dirs = l || roots.map((p) => ({ path: p, name: dirName(p), lvl: 0 }));
    if (cur) render();
  }
  $('dropInNewDir').addEventListener('click', async () => {
    const dir = await window.api.poolPickFolder();
    if (!dir || !cur) return;
    if (!settings.poolFolders.includes(dir)) { settings.poolFolders.push(dir); saveSettings(); if (!$('pool').hidden) renderPool(); }
    await loadDirs();
    if (cur && cur.pool !== dir) pickDir(dir);
  });
  $('dropInOk').addEventListener('click', finish);
  $('dropInNo').addEventListener('click', cancel);
  $('dropInMain').addEventListener('change', () => { settings.dropLib = cur.libId; saveSettings(); render(); });
  for (const [id, kind, base] of [['dropInNewLib', 'lib', 'Библиотека'], ['dropInNewPl', 'pl', 'Плейлист']]) {
    $(id).addEventListener('click', async () => {
      const name = await askName(kind === 'lib' ? 'Название библиотеки' : 'Название плейлиста', freeName(kind, base));
      if (!name || !cur) return;
      const x = { id: newId(), name, ...(kind === 'lib' ? { items: [] } : { entries: [] }) };
      (kind === 'lib' ? lib.libraries : lib.playlists).push(x);
      if (kind === 'lib') cur.libId = x.id; else cur.pls.add(x.id);
      saveLib();
      renderSide();
      render();
    });
  }
  // Щелчок мимо окна — «Готово»; Esc — не добавлять
  let downOut = false;
  const outside = (e) => { const r = dlg.getBoundingClientRect(); return e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
  dlg.addEventListener('pointerdown', (e) => { downOut = outside(e); });
  dlg.addEventListener('click', (e) => { if (downOut && outside(e)) finish(); });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); cancel(); });
  dlg.addEventListener('close', () => { cur = null; }); // закрыли «×»

  // Файл над строкой плейлиста или библиотеки — строка подсвечена
  let hot = null;
  const mark = (r) => { if (hot === r) return; if (hot) hot.classList.remove('drop'); hot = r; if (r) r.classList.add('drop'); };
  window.addEventListener('dragover', (e) => { mark(e.dataTransfer && e.dataTransfer.types.includes('Files') && !isPoolDrag(e) ? rowAt(e) : null); });
  window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) mark(null); });
  window.addEventListener('drop', () => mark(null), true);

  return { drop, rowAt, mainLib };
})();
