/* ---------- Шаблоны плейлистов: порядок служения, который повторяется ----------
   lib.plTpls = [{ id, name, rows: [{ item, layer? } | { blk: { name, icon, color } }] }].
   Обычные пункты в шаблоне — ссылки на презентации библиотек, пустые блоки — описания: у каждого нового плейлиста блоки свои.
   «С пустыми местами для песен» — вместо песен пустые блоки «Песня 1», «Песня 2»…, в них перетаскивают песни этой недели. */
const PlTpl = (() => {
  const all = () => (Array.isArray(lib.plTpls) ? lib.plTpls : []);
  const inLib = (id) => lib.libraries.some((l) => l.items.includes(id));

  async function save(pl, keepSongs) {
    if (typeof AirMode !== 'undefined' && AirMode.deny()) return;
    const name = await askName('Название шаблона', pl.name);
    if (!name) return;
    const same = all().find((t) => t.name === name);
    if (same && !await askYes(`Шаблон «${name}» уже есть. Заменить?`)) return;
    let n = 0;
    const rows = [];
    for (const e of pl.entries) {
      const it = lib.items[e.item];
      if (!it) continue;
      if (isSong(it) && !keepSongs) rows.push({ blk: { name: `${I18n.t('Песня')} ${++n}`, icon: '', color: it.color || '' } });
      // Блок и то, чего в библиотеках нет (бросили прямо в плейлист), — местом: содержимое на каждое служение своё
      else if (isBlock(it) || !inLib(it.id)) rows.push({ blk: { name: it.name, icon: (it.blk && it.blk.icon) || '', color: it.color || '' } });
      else rows.push({ item: it.id, ...('layer' in e ? { layer: e.layer } : {}) });
    }
    if (!rows.length) { flashStatus('Плейлист пустой — сохранять нечего'); return; }
    if (same) same.rows = rows; else lib.plTpls = [...all(), { id: newId(), name, rows }];
    saveLib();
    flashStatus(`Шаблон «${name}» сохранён: кнопка «＋» у плейлистов`, true);
  }

  async function create(t) {
    if (typeof AirMode !== 'undefined' && AirMode.deny()) return;
    const d = new Date();
    const name = await askName('Название плейлиста', freeName('pl', `${t.name} ${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`));
    if (!name) return;
    let lost = 0;
    const entries = [];
    for (const r of t.rows) {
      if (r.blk) {
        const it = { id: newId(), type: 'pres', kind: 'block', name: r.blk.name, slides: [], blk: { icon: r.blk.icon || '' }, ...(r.blk.color ? { color: r.blk.color } : {}) };
        lib.items[it.id] = it;
        entries.push({ eid: newId(), item: it.id });
      } else if (lib.items[r.item]) entries.push({ eid: newId(), item: r.item, ...('layer' in r ? { layer: r.layer } : {}) });
      else lost++;
    }
    const pl = { id: newId(), name, entries };
    lib.playlists.push(pl);
    saveLib();
    setView('pl', pl.id);
    if (lost) flashStatus(`Создан «${name}». Пунктов нет в библиотеках, пропущено: ${lost}`, true); else flashStatus(`Создан плейлист «${name}» по шаблону`);
  }
  async function remove(t) {
    if (!await askYes(`Удалить шаблон «${t.name}»? Плейлисты, созданные по нему, останутся.`)) return;
    lib.plTpls = all().filter((x) => x !== t);
    saveLib();
    flashStatus('Шаблон удалён · Ctrl+Z — вернуть');
  }

  // «＋» у плейлистов: шаблонов нет — сразу новый пустой, как раньше
  function newMenu(e) {
    if (!all().length) { createView('pl'); return; }
    const r = e.currentTarget.getBoundingClientRect();
    showMenu({ clientX: r.left, clientY: r.bottom + 4, anchor: r }, [
      { label: 'Пустой плейлист', fn: () => createView('pl') },
      '-', { head: 'По шаблону' },
      ...all().map((t) => ({ label: t.name, fn: () => create(t), side: { icon: 'trash', title: 'Удалить шаблон', fn: () => remove(t) } })),
    ]);
  }
  const menuItems = (pl) => [
    { label: 'Сохранить шаблоном: места для песен…', title: 'Песни станут пустыми местами, остальное останется. Новый плейлист по шаблону — кнопка «＋» у плейлистов', fn: () => save(pl, false) },
    { label: 'Сохранить шаблоном: вместе с песнями…', fn: () => save(pl, true) },
  ];
  return { newMenu, menuItems, save, create };
})();
