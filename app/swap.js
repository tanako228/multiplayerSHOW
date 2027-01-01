/* «Обмен песнями» (01.01.2027). Телефон хранит песни каждого компьютера, к которому подключался (db.js: shelf). Здесь —
   каких из них нет на нынешнем компьютере (songkey.js: та же песня — по тексту), и отправка выбранных туда
   (POST /api/v1/songs/import, право «Может править аккорды и ноты»). Обратно — так же: подключились к другому компьютеру —
   на нём видно, чего нет там. Номера песен прежние, поэтому пометки подходят сразу. Ноты уходят следом по листу
   (/songs/sheets); не успели — очередь meta swq: { sid: [{ id, f, name, t }] }, дошлём после следующей синхронизации.
   Прав не нужно, если песни только предложить: «Спросить на компьютере» — POST /songs/offer…, оператор решает сам
   (окно «Предложенные песни», teamoffer.js). Так отдаёт песни и гость из другой церкви.
   У другой церкви другой адрес приложения, а данные браузер хранит отдельно для каждого адреса — поэтому песни можно
   сохранить в файл у себя и открыть этот файл там (save / load): они лягут в shelf, дальше всё так же. */
'use strict';
const Swap = (() => {
  const LIM = 100;      // песен в одной отправке
  const MAX = 3e6;      // и не больше ~3 МБ
  let src = [];         // отложенные песни других компьютеров
  let rows = [];        // [{ s, ln, other }]
  const sel = new Set();
  let busy = false;

  const here = () => (Store.me && Store.me.server && Store.me.server.pc) || pcName();
  const label = (h) => h.name || 'Другой компьютер';
  const ASK = '?ask'; // «Спросить на компьютере»
  const canOffer = () => !!(Store.me && Store.me.offer);
  const direct = () => canChords() && $('swLib').value !== ASK;
  const from = () => src.find((h) => h.id === $('swFrom').value) || src[0] || null;

  function second(s) { // второй язык из слайдов (запись сделана старой программой, без text2)
    if (s.text2) return s.text2;
    const by = new Map();
    for (const z of s.slides || []) if (z.text2 && (z.occ || 1) <= 1) { if (!by.has(z.part)) by.set(z.part, []); by.get(z.part).push(z.text2); }
    return [...by].map(([p, t]) => (p ? `[${p}]\n` : '') + t.join('\n\n')).join('\n\n');
  }
  function pack(r) {
    const s = r.s;
    const o = { id: s.id, name: s.name, text: s.text, ln: r.lns[0] || '', lns: r.lns, slides: (s.slides || []).map(({ id, part, occ, pi }) => ({ id, part, occ, pi })) };
    for (const k of ['number', 'ccli', 'key', 'tempo', 'time', 'chords', 'arrs', 'arr']) if (s[k]) o[k] = s[k];
    const t2 = second(s);
    if (t2) o.text2 = t2;
    return o;
  }

  async function open() {
    sel.clear();
    $('swQ').value = '';
    $('swDlg').showModal();
    await load();
  }
  async function load() {
    try { src = await Store.shelves(); } catch { src = []; }
    src = src.filter((h) => h.songs.length).sort((a, b) => b.at - a.at);
    const was = $('swFrom').value;
    $('swFrom').replaceChildren(...src.map((h) => { const o = el('option', '', `${label(h)} — ${h.songs.length}`); o.value = h.id; return o; }));
    if (src.some((h) => h.id === was)) $('swFrom').value = was;
    const same = el('option', '', 'С тем же названием');
    same.value = '';
    const lib = $('swLib').value;
    const askO = el('option', '', 'Спросить на компьютере');
    askO.value = ASK;
    $('swLib').replaceChildren(...(canOffer() ? [askO] : []), same, ...Store.libs.map((l) => { const o = el('option', '', l.name); o.value = l.id; o.setAttribute('data-noi18n', ''); return o; }));
    if (Store.libs.some((l) => l.id === lib)) $('swLib').value = lib;
    fill();
  }
  function fill() {
    const h = from();
    rows = [];
    let back = 0;
    if (h) {
      const ln = new Map();
      for (const l of h.libs || []) for (const id of l.songs || []) { if (!ln.has(id)) ln.set(id, []); ln.get(id).push(l.name); }
      const c = SongKey.compare(h.songs, Store.songs.values());
      const b = SongKey.compare(Store.songs.values(), h.songs);
      back = b.fresh.length;
      const coll = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
      const mk = (other) => (s) => ({ s, other, lns: ln.get(s.id) || [] });
      rows = [...c.fresh.map(mk(false)), ...c.other.map(mk(true))].filter((r) => r.s.text).sort((x, y) => x.other - y.other || coll.compare(x.s.name, y.s.name));
    }
    const ids = new Set(rows.map((r) => r.s.id));
    for (const id of [...sel]) if (!ids.has(id)) sel.delete(id);
    $('swBack').textContent = back ? `На компьютере «${here()}» есть песни, которых нет на «${label(h)}»: ${back}. Они уже на телефоне: подключитесь к тому компьютеру и добавьте их там или сохраните песни в файл.` : '';
    paint();
  }
  const shown = () => { const q = Store.norm($('swQ').value.trim()); return q ? rows.filter((r) => Store.norm(r.s.name).includes(q) || String(r.s.number || '').startsWith(q)) : rows; };
  function paint() {
    const h = from();
    const can = canChords() || canOffer();
    $('swHint').textContent = !h ? 'Телефон запоминает песни каждого компьютера, к которому подключался. Подключитесь к другому компьютеру (дома, в церкви) — здесь появятся песни, которых на нём нет. Из другой церкви — сохраните там песни в файл и откройте его здесь.'
      : !can ? 'Этот компьютер сейчас не принимает песни с телефонов — включает оператор: «Группа» → «Профили».'
        : rows.length ? `Этих песен нет на компьютере «${here()}». Выберите, какие добавить.` : `Все песни с компьютера «${label(h)}» здесь уже есть.`;
    for (const id of ['swFromBox', 'swGo']) $(id).hidden = !h;
    for (const id of ['swQ', 'swAllBox']) $(id).hidden = !rows.length;
    $('swLibBox').hidden = !rows.length || !canChords();
    $('swNote').hidden = !rows.length || direct() || !can;
    const list = shown();
    $('swList').replaceChildren(...list.map((r) => {
      const l = el('label', 'sw-it');
      const c = el('input');
      c.type = 'checkbox';
      c.checked = sel.has(r.s.id);
      c.dataset.id = r.s.id;
      const t = el('span', 't', (r.s.number ? r.s.number + '. ' : '') + r.s.name);
      t.setAttribute('data-noi18n', '');
      const w = el('span', 'w');
      w.append(t);
      if (r.other) w.append(el('span', 's', 'песня с таким названием есть, но текст другой'));
      else if (r.lns.length) { const s = el('span', 's', r.lns.join(', ')); s.setAttribute('data-noi18n', ''); w.append(s); }
      l.append(c, w);
      return l;
    }));
    foot(list);
  }
  // «Выбрать все» — без песен, у которых здесь есть тёзка с другим текстом: такие — только по одной
  const forAll = (list) => { const l = list.filter((r) => !r.other); return l.length ? l : list; };
  function foot(all = shown()) {
    const list = forAll(all);
    const n = list.filter((r) => sel.has(r.s.id)).length;
    $('swAll').checked = !!list.length && n === list.length;
    $('swAll').indeterminate = n > 0 && n < list.length;
    if (busy) return;
    $('swGo').textContent = conn !== 'ok' ? 'Нет связи с программой' : sel.size ? (direct() ? `Добавить на «${here()}»: ${sel.size}` : `Отправить на «${here()}»: ${sel.size}`) : 'Выберите песни';
    $('swGo').disabled = !sel.size || !(canChords() || canOffer()) || conn !== 'ok';
  }

  async function send() {
    const sid = Store.meta.sid;
    const list = rows.filter((r) => sel.has(r.s.id));
    if (busy || !list.length || !sid) return;
    if (!direct()) { offer(list); return; }
    busy = true;
    $('swGo').disabled = true;
    const lib = $('swLib').value;
    let added = 0;
    let err = '';
    const q = [];
    try {
      await parts(list, async (part, n) => {
        $('swGo').textContent = `Отправляю: ${n} из ${list.length}`;
        const r = await Store.api('/songs/import', { method: 'POST', body: { lib, songs: part }, timeout: 60000 });
        added += r.added.length;
        const ok = new Set(r.added);
        for (const x of list) if (ok.has(x.s.id)) for (const z of x.s.sheets || []) q.push({ id: x.s.id, f: z.f, name: z.name || '', t: Date.now() });
        for (const x of part) sel.delete(x.id);
      });
    } catch (e) { err = e.message || String(e); }
    if (q.length) {
      const all = (await Store.getMeta('swq')) || {};
      all[sid] = [...(all[sid] || []), ...q];
      await Store.setMeta('swq', all);
    }
    busy = false;
    toast(err ? `Добавлено песен: ${added}, остальные не отправились: ${err}` : added ? `Добавлено песен: ${added}` : 'Эти песни здесь уже есть');
    foot();
    await runSync(); // новые песни — к себе; следом synced() дошлёт ноты и обновит список
  }

  // Порциями: до LIM песен и ~3 МБ; fn(порция, сколько уже)
  async function parts(list, fn) {
    for (let i = 0; i < list.length;) {
      const part = [];
      let size = 0;
      while (i < list.length && part.length < LIM) { const x = pack(list[i]); size += JSON.stringify(x).length; if (part.length && size > MAX) break; part.push(x); i++; }
      await fn(part, i);
    }
  }
  // Предложить: песни и ноты — сразу, оператор решит потом (можно уходить). Оборвалось — тот же номер: отправится остальное
  let oid = { key: '', id: '' };
  async function offer(list) {
    const h = from();
    busy = true;
    $('swGo').disabled = true;
    const key = h.id + '|' + list.map((r) => r.s.id).join();
    if (oid.key !== key) oid = { key, id: 'of' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10) };
    const id = oid.id;
    try {
      await parts(list, async (songs, n) => {
        $('swGo').textContent = `Отправляю: ${n} из ${list.length}`;
        await Store.api('/songs/offer', { method: 'POST', body: { oid: id, pc: label(h), sid: h.id, songs }, timeout: 60000 });
      });
      const sh = list.flatMap((r) => (r.s.sheets || []).map((x) => ({ id: r.s.id, f: x.f, name: x.name || '' })));
      for (const [i, x] of sh.entries()) {
        const r = await Store.getRec('sheets', x.f).catch(() => null);
        if (!r) continue;
        $('swGo').textContent = `Отправляю ноты: ${i + 1} из ${sh.length}`;
        try { await Store.api('/songs/offer/sheet', { method: 'POST', body: { oid: id, ...x, data: await Sheets.b64(new Blob([r.buf])) }, timeout: 120000 }); } catch (e) { if (e.code !== 'body') throw e; }
      }
      await Store.api('/songs/offer/done', { method: 'POST', body: { oid: id } });
      oid = { key: '', id: '' };
      sel.clear();
      busy = false;
      paint();
      await tell(`Песни отправлены на компьютер «${here()}»: ${list.length}. Там их посмотрят и выберут, куда добавить. Приложение можно закрыть.`);
    } catch (e) {
      busy = false;
      toast('Песни не отправились: ' + (e.message || e));
      foot();
    }
  }
  const tell = (text) => { toast(text); $('swHint').textContent = text; };
  // Оператор добавил песни, которые мы предложили
  const answered = (n) => toast(n ? `Ваши песни добавлены в программу: ${n}` : 'Ваши песни в программе уже были');

  /* ----- Песни в файл и из файла ----- */

  const SH_MAX = 120e6; // нот в файле — не больше (телефону не хватит памяти)
  let own = [];
  async function saveOpen() {
    try { own = await Store.shelves(); } catch { own = []; }
    if (Store.songs.size) own = [{ id: Store.meta.sid || 'pc', name: here(), libs: Store.libs, songs: [...Store.songs.values()] }, ...own.filter((h) => h.id !== Store.meta.sid)];
    $('sfFrom').replaceChildren(...own.map((h) => { const o = el('option', '', `${label(h)} — ${h.songs.length}`); o.value = h.id; return o; }));
    saveLibs();
    if (!own.length) { toast('На телефоне пока нет песен'); return; }
    $('sfDlg').showModal();
  }
  function saveLibs() {
    const h = own.find((x) => x.id === $('sfFrom').value);
    const all = el('option', '', 'Все песни');
    all.value = '';
    $('sfLib').replaceChildren(all, ...(h ? h.libs || [] : []).filter((l) => (l.songs || []).length).map((l) => { const o = el('option', '', `${l.name} — ${l.songs.length}`); o.value = l.id; o.setAttribute('data-noi18n', ''); return o; }));
  }
  async function save() {
    const h = own.find((x) => x.id === $('sfFrom').value);
    if (!h) return;
    $('sfGo').disabled = true;
    try {
      const l = (h.libs || []).find((x) => x.id === $('sfLib').value);
      const ids = l ? new Set(l.songs) : null;
      const songs = h.songs.filter((s) => !ids || ids.has(s.id));
      const libs = (l ? [l] : h.libs || []).map((x) => ({ id: x.id, name: x.name, songs: x.songs }));
      const bits = [JSON.stringify({ app: 'church-presenter', kind: 'team-songs', v: 1, sid: h.id, name: h.name, at: Date.now(), libs, songs }).slice(0, -1), ',"sheets":['];
      let size = 0;
      let miss = 0;
      let first = true;
      if ($('sfSheets').checked) for (const f of new Set(songs.flatMap((s) => (s.sheets || []).map((x) => x.f)))) {
        const r = await Store.getRec('sheets', f).catch(() => null);
        if (!r || size + r.buf.byteLength > SH_MAX) { miss++; continue; }
        size += r.buf.byteLength;
        bits.push((first ? '' : ',') + JSON.stringify({ f, type: r.type, data: await Sheets.b64(new Blob([r.buf])) }));
        first = false;
      }
      bits.push(']}');
      const name = `песни-${label(h).replace(/[\\/:*?"<>|]+/g, '-').slice(0, 40)}.txt`;
      $('sfDlg').close();
      await shareFile(new Blob(bits, { type: 'text/plain' }), name); // .txt — Android не даёт делиться .json
      if (miss) toast(`Без листов нот: ${miss} — не поместились или ещё не скачаны`);
    } catch (e) { toast('Файл не получился: ' + (e.message || e)); } finally { $('sfGo').disabled = false; }
  }
  // Файл — чужие данные: берём только известные поля нужного вида
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const okId = (v) => typeof v === 'string' && /^[A-Za-z0-9][\w-]{3,59}$/.test(v);
  function cleanFile(d) {
    if (!d || d.kind !== 'team-songs' || !okId(d.sid) || !Array.isArray(d.songs)) return null;
    const songs = d.songs.filter((s) => s && okId(s.id) && typeof s.name === 'string' && typeof s.text === 'string').map((s) => {
      const o = { id: s.id, name: str(s.name, 200), text: str(s.text, 60000),
        slides: (Array.isArray(s.slides) ? s.slides : []).filter((z) => z && okId(z.id) && typeof z.text === 'string').map((z) => ({ id: z.id, part: str(z.part, 80), label: str(z.label, 80), occ: Number(z.occ) || 1, pi: Number(z.pi) || 0, text: z.text, ...(typeof z.text2 === 'string' ? { text2: z.text2 } : {}) })) };
      for (const [k, n] of [['number', 20], ['ccli', 30], ['key', 8], ['time', 8], ['chords', 30000], ['text2', 60000], ['arr', 40]]) if (str(s[k], n)) o[k] = str(s[k], n);
      if (Number(s.tempo) > 0) o.tempo = Number(s.tempo);
      if (Array.isArray(s.arrs)) o.arrs = s.arrs.filter((a) => a && typeof a.id === 'string' && Array.isArray(a.order)).map((a) => ({ id: a.id, name: str(a.name, 80), order: a.order.filter((x) => typeof x === 'string') }));
      const sh = (Array.isArray(s.sheets) ? s.sheets : []).filter((x) => x && /^[\w-]{1,40}\.(jpg|png)$/.test(x.f)).map((x) => ({ f: x.f, name: str(x.name, 120), w: Number(x.w) || 0, h: Number(x.h) || 0 }));
      if (sh.length) o.sheets = sh;
      return o;
    });
    const ids = new Set(songs.map((s) => s.id));
    const libs = (Array.isArray(d.libs) ? d.libs : []).filter((l) => l && typeof l.id === 'string' && typeof l.name === 'string' && Array.isArray(l.songs)).map((l) => ({ id: l.id, name: str(l.name, 80), songs: l.songs.filter((x) => ids.has(x)) }));
    return { id: d.sid, name: str(d.name, 60), libs, songs };
  }
  async function read(file) {
    let d = null;
    try { d = JSON.parse(await file.text()); } catch { d = null; }
    const h = cleanFile(d);
    if (!h || !h.songs.length) { toast('Это не файл с песнями — его сохраняет кнопка «Сохранить песни в файл»'); return; }
    if (h.id === Store.meta.sid) { toast('Эти песни — с этого же компьютера'); return; }
    const want = new Set(h.songs.flatMap((s) => (s.sheets || []).map((x) => x.f)));
    const sheets = [];
    for (const x of Array.isArray(d.sheets) ? d.sheets : []) if (x && want.has(x.f) && typeof x.data === 'string') try { sheets.push({ id: x.f, type: /png$/.test(x.f) ? 'image/png' : 'image/jpeg', buf: Sheets.fromB64(x.data) }); } catch { /* лист испорчен — без него */ }
    try { await Store.shelfAdd(h, sheets); } catch (e) { toast('Песни из файла не сохранились: ' + (e.message || e)); return; }
    sel.clear();
    await load();
    $('swFrom').value = h.id;
    fill();
    toast(`Песни из файла: ${h.songs.length}`);
  }

  // Ноты добавленных песен — по листу
  let shT = false;
  async function sendSheets() {
    const sid = Store.meta.sid;
    if (shT || !sid || !canChords()) return;
    shT = true;
    try {
      const drop = async (x) => {
        const all = (await Store.getMeta('swq')) || {};
        const l = (all[sid] || []).filter((y) => y.id !== x.id || y.f !== x.f);
        if (l.length) all[sid] = l; else delete all[sid];
        await Store.setMeta('swq', all);
      };
      let n = 0;
      for (const x of ((await Store.getMeta('swq')) || {})[sid] || []) {
        if (Store.meta.sid !== sid) break;
        if (!Store.songs.has(x.id)) { if (Date.now() - x.t > 7 * 864e5) await drop(x); continue; } // песня ещё не вернулась из программы (или её там убрали)
        const r = await Store.getRec('sheets', x.f).catch(() => null);
        if (r) {
          try { await Store.api('/songs/sheets', { method: 'POST', body: { id: x.id, add: { name: x.name, data: await Sheets.b64(new Blob([r.buf])) } }, timeout: 120000 }); n++; } catch (e) {
            if (!['body', 'nf'].includes(e.code)) break; // нет связи — в другой раз
          }
        }
        await drop(x);
      }
      if (n) toast(`Ноты добавленных песен отправлены: ${n}`);
    } finally { shT = false; }
  }

  // После синхронизации (app.js: runSync). swapped — только что перешли на другой компьютер
  async function synced(swapped) {
    sendSheets().catch(() => { /* в следующий раз */ });
    if ($('swDlg').open && !busy) load();
    if (!swapped || !(canChords() || canOffer())) return;
    try {
      const have = [...Store.songs.values()];
      const n = Math.max(0, ...(await Store.shelves()).map((h) => SongKey.compare(h.songs, have).fresh.length));
      if (n) toast(`На телефоне есть песни, которых нет на этом компьютере: ${n}. Отправить их — «Сведения» → «Обмен песнями»`);
    } catch { /* хранилище недоступно */ }
  }

  function wire() {
    $('swX').onclick = () => $('swDlg').close();
    $('swFrom').onchange = () => { sel.clear(); fill(); };
    let t = 0;
    $('swQ').addEventListener('input', () => { clearTimeout(t); t = setTimeout(paint, 120); });
    $('swAll').onchange = () => { const y = $('swAll').checked; for (const r of y ? forAll(shown()) : shown()) if (y) sel.add(r.s.id); else sel.delete(r.s.id); paint(); };
    $('swList').addEventListener('change', (e) => { const id = e.target.dataset.id; if (!id) return; if (e.target.checked) sel.add(id); else sel.delete(id); foot(); });
    $('swGo').onclick = send;
    $('swLib').onchange = paint;
    $('swSave').onclick = saveOpen;
    $('swLoad').onclick = () => $('swFile').click();
    $('swFile').onchange = () => { const f = $('swFile').files[0]; $('swFile').value = ''; if (f) read(f); };
    $('sfX').onclick = () => $('sfDlg').close();
    $('sfFrom').onchange = saveLibs;
    $('sfGo').onclick = save;
  }
  return { open, wire, synced, answered };
})();
