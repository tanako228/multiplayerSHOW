/* ---------- Макросы фразой: окно вкладки «Макросы» (mcphrase.js — сами фразы) ----------
   Переключатель «Фразой / Схема» (#mcModeSeg, settings.mcMode). Фраза: событие, условия, действия; подчёркнутое — щелчок, выбор.
   Правится та же схема (m.nodes, m.links), поэтому запуск, журнал, привязки, Ctrl+Z и экспорт — общие. */
const PhraseUi = (() => {
  const box = $('mcPhrase');
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const on = () => settings.mcMode !== 'nodes';
  const L = () => I18n.lang || 'ru';
  const P = McPhrase;
  let pop = null;

  /* ----- Значения для мест в фразе ----- */
  const RAW = new Set(['trig.bible.ref', 'act.bible.ref', 'act.http.url']);
  const bParam = (c) => { const op = ((c.cmp || {}).p || {}).op; return { id: 'b', name: 'Значение', t: op === 'le' || op === 'eq' ? 'num' : 'text', min: 0 }; };
  // Что стоит в строке: нода-событие, нода-действие или условие — одинаково: { type, p, param(id), set(id, v) }
  function unit(x) {
    if (x.sen) {
      const d = mcDefOf(x.sen);
      return { type: x.type, node: x.sen, p: { ...mcParams(x.sen), ...(x.cmp ? { b: mcParam(x.cmp, 'b') } : {}) },
        params: [...(d ? d.params : []), ...(x.cmp ? [bParam(x)] : [])],
        set: (id, v) => { const n = id === 'b' && x.cmp ? x.cmp : x.sen; n.p = { ...(n.p || {}), [id]: v }; } };
    }
    const d = mcDefOf(x);
    return { type: x.type, node: x, p: mcParams(x), params: d ? d.params : [], set: (id, v) => { x.p = { ...(x.p || {}), [id]: v }; } };
  }
  function valText(u, id) {
    const pr = u.params.find((y) => y.id === id);
    const v = u.p[id];
    if (!pr || v == null || v === '') return null;
    if (pr.t === 'item') return lib.items[v] ? { text: lib.items[v].name } : null;
    if (pr.t === 'num') return { text: String(v).replace('.', L() === 'en' ? '.' : ','), raw: true };
    if (pr.t === 'key') return { text: prettyCombo(v), raw: true };
    if (pr.t === 'time') return { text: mcHm(v) || String(v), raw: true };
    if (u.type === 'trig.time' && id === 'day') { const n = I18n.t(mcOptName(pr.opts, v) || ''); return n ? { text: n.charAt(0).toLowerCase() + n.slice(1), raw: true } : null; } // «…, по воскресеньям»
    if (pr.t === 'file') return { text: v.name || fileName(v.path) };
    if (pr.t === 'select') {
      if (u.type === 'act.command') { const a = ACTION_LIST.find(([k]) => k === v); return a ? { text: I18n.t(a[1]) } : null; }
      const n = mcOptName(pr.opts, v);
      if (!n) return null;
      if (Array.isArray(pr.opts) || id === 'layer' || id === 'what') return { text: I18n.t(n) };
      return { text: u.type === 'act.screenShow' ? n.replace(/^[^:]+: /, '') : n };
    }
    return String(v).trim() ? { text: String(v).trim(), raw: RAW.has(u.type + '.' + id) } : null;
  }
  // Ноды без своей фразы (плагин): «выполнить: Название (сводка)»
  function partsOf(u, p) {
    const uu = p ? { ...u, p: { ...u.p, ...p } } : u;
    const r = P.parts(u.type, uu.p, L(), (id) => valText(uu, id));
    if (r) return r;
    const d = MC_NODES[u.type];
    const sum = d && d.sum ? I18n.t(d.sum(uu.p) || '') : '';
    return [{ text: P.fill(P.ui('other', L()), { name: (d ? I18n.t(d.name) : u.type) + (sum ? ` (${sum})` : '') }) }];
  }
  const lineText = (x) => partsOf(unit(x)).map((y) => (y.empty ? '…' : y.text)).join('');
  // Заданное, чего в самой фразе не видно (слой, тема, громкость…)
  function extras(u) {
    const slots = new Set(partsOf(u).map((x) => x.slot).filter(Boolean));
    const key = P.keyOf(u.type, u.p);
    return u.params.filter((pr) => {
      if (slots.has(pr.id) || (pr.show && !pr.show(u.p))) return false;
      const v = u.p[pr.id];
      if (v === pr.def || v == null || String(v) === String(pr.def == null ? '' : pr.def)) return false;
      return P.keyOf(u.type, { ...u.p, [pr.id]: pr.def }) === key;
    }).map((pr) => { const t = pr.t === 'check' ? I18n.t(u.p[pr.id] ? 'да' : 'нет') : (valText(u, pr.id) || { text: '' }).text; return `${I18n.t(pr.name)}: ${t}`; });
  }
  // Весь макрос одной строкой — подсказка в списках; null — макрос собран схемой
  function sentence(m) { try { const x = P.read(m); return x && x.trig ? P.sentence(x, L(), lineText) : null; } catch { return null; } }

  /* ----- Всплывающее окно выбора ----- */
  function close() { if (pop) { pop.remove(); pop = null; } }
  function open(at, cls) {
    close();
    pop = el('div', 'ui-pop mcp-pop ' + (cls || ''));
    document.body.append(pop);
    pop.at = at.getBoundingClientRect();
    return pop;
  }
  function place() {
    if (!pop) return;
    // Строка, которую правят, и панель свойств справа остаются видны: окно — под строкой или над ней
    // (где места хватает, иначе где больше) и в границах средней колонки, если она не уже окна
    const r = pop.at, c = $('mcCenterBox').getBoundingClientRect(), top = pop.scrollTop;
    pop.style.maxHeight = '';
    const w = pop.getBoundingClientRect();
    const under = innerHeight - r.bottom - 14, over = r.top - 14;
    const down = under >= Math.min(w.height, 320) || under >= over;
    pop.style.maxHeight = Math.min(w.height, Math.max(120, down ? under : over)) + 'px';
    const fit = c.width >= w.width + 16;
    const lo = fit ? c.left + 8 : 8, hi = (fit ? c.right : innerWidth) - w.width - 8;
    pop.style.left = Math.max(lo, Math.min(r.left, hi)) + 'px';
    pop.style.top = down ? r.bottom + 6 + 'px' : 'auto';
    pop.style.bottom = down ? 'auto' : innerHeight - r.top + 6 + 'px';
    pop.scrollTop = top;
  }
  window.addEventListener('pointerdown', (e) => { if (pop && !pop.contains(e.target)) close(); }, true);
  window.addEventListener('keydown', (e) => { if (pop && e.key === 'Escape' && !mcKeyWait) { e.preventDefault(); e.stopPropagation(); close(); } }, true);

  // Список с поиском: rows — [{ head }] или [{ parts, on, run }]; фразы — уже на языке интерфейса
  function pickList(at, rows) {
    const b = open(at, 'list');
    const q = el('input', 'mcp-q');
    q.type = 'text'; // не search: темы оформляют только text и number
    q.placeholder = 'Найти…';
    const list = el('div', 'mcp-list');
    let cur = 0, vis = [];
    const paint = () => [...list.querySelectorAll('button')].forEach((x, i) => { x.classList.toggle('cur', i === cur); if (i === cur) x.scrollIntoView({ block: 'nearest' }); });
    const draw = () => {
      const words = mcLow(q.value).split(/\s+/).filter(Boolean);
      const out = [];
      vis = [];
      let head = null;
      for (const r of rows) {
        if (r.head) { head = r.head; continue; }
        const text = P.plain(r.parts);
        if (!words.every((w) => mcLow(text).includes(w))) continue;
        if (head) { out.push(el('div', 'ctx-head', head)); head = null; }
        const btn = el('button', 'mcp-opt' + (r.on ? ' on' : ''));
        btn.dataset.noi18n = '1';
        for (const x of r.parts) btn.append(x.slot && x.empty ? el('i', null, '…') : document.createTextNode(x.text));
        btn.addEventListener('click', () => { close(); r.run(); });
        out.push(btn);
        vis.push(r);
      }
      if (!vis.length) out.push(el('div', 'mcp-none', 'Ничего не найдено'));
      list.replaceChildren(...out);
      paint();
    };
    q.addEventListener('input', () => { cur = 0; draw(); });
    q.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); cur = Math.max(0, Math.min(vis.length - 1, cur + (e.key === 'ArrowDown' ? 1 : -1))); paint(); }
      if (e.key === 'Enter' && vis[cur]) { e.preventDefault(); const r = vis[cur]; close(); r.run(); }
    });
    if (rows.filter((r) => !r.head).length > 9) b.append(q);
    b.append(list);
    cur = Math.max(0, rows.filter((r) => !r.head).findIndex((r) => r.on));
    draw();
    place();
    if (q.isConnected) q.focus();
  }
  // Поля параметров — те же, что в свойствах ноды
  function fields(at, u, params, save) {
    const b = open(at, 'form');
    const draw = () => {
      b.replaceChildren(...params.filter((pr) => !pr.show || pr.show(u.p)).map((pr) => mcField(pr.name, mcParamInput(u.node, pr, u.p, (v, typing) => {
        u.set(pr.id, v);
        u.p[pr.id] = v;
        save(true);
        if (typing) return;
        if (params.length === 1) close(); else draw();
      }))));
      place();
    };
    draw();
    const f = b.querySelector('input:not([type=checkbox]), textarea, select');
    if (f) { f.focus(); if (f.select) f.select(); }
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.target.closest('.mc-ipick')) { e.preventDefault(); close(); } });
  }
  // Щелчок по месту в фразе
  function slotEdit(at, u, id, save) {
    const pr = u.params.find((x) => x.id === id);
    if (!pr) return;
    if (pr.t !== 'select') { fields(at, u, [pr], save); return; }
    const opts = typeof pr.opts === 'function' ? pr.opts() : pr.opts;
    // Вариант выбирает саму фразу («…заканчивается», «…начинает играть») — в списке целые фразы, иначе — названия
    const whole = Array.isArray(pr.opts);
    pickList(at, opts.filter(([v, name]) => v !== '' || !/^— .* —$/.test(name)).map(([v, name]) => ({
      parts: whole && opts.length < 12 && P.hasKey(P.keyOf(u.type, { ...u.p, [id]: v })) ? partsOf(u, { [id]: v }) : [{ text: v === '' || whole || id === 'layer' || id === 'act' ? I18n.t(name) : name }],
      on: String(u.p[id] == null ? '' : u.p[id]) === String(v), run: () => { u.set(id, v); save(); },
    })));
  }

  /* ----- Рисуем ----- */
  function save(m, x, struct) {
    if (struct) P.write(m, x, newId);
    saveLib();
    mcRenderAll();
  }
  function line(m, x, item, o) {
    const u = unit(item);
    const d = MC_NODES[u.node.type];
    const row = el('div', 'mcp-row');
    row.append(Icons.el((d && d.icon) || 'macro'));
    const t = el('div', 'mcp-text');
    t.dataset.noi18n = '1';
    let list = partsOf(u);
    // «если {c}» — фраза условия внутри строки
    if (o.wrap) list = P.parse(o.wrap).flatMap((y) => (y.slot ? list : [y]));
    for (const y of list) {
      if (!y.slot) { t.append(y.text); continue; }
      const b = el('button', 'mcp-slot' + (y.empty ? ' need' : ''), y.text);
      b.addEventListener('click', () => slotEdit(b, unit(item), y.slot, () => save(m, x)));
      t.append(b);
    }
    const ex = extras(u);
    if (ex.length) t.append(el('small', 'mcp-extra', ex.join(' · ')));
    const run = mcLastRun.get(m.id);
    const err = run && run.errs.get(u.node.id);
    if (err) { const e = el('small', 'mcp-err', I18n.t(err)); t.append(e); }
    row.append(t);
    const bar = el('span', 'mcp-bar');
    const btn = (text, title, fn, dis) => { const b = el('button', null, text); b.title = title; b.disabled = !!dis; b.addEventListener('click', () => fn(b)); bar.append(b); return b; };
    btn('▾', 'Заменить другим', (b) => o.change(b));
    if (u.params.length) btn('', 'Все настройки этой строки', (b) => fields(b, unit(item), u.params, () => save(m, x))).append(Icons.el('settings'));
    if (o.up !== undefined) {
      btn('↑', 'Раньше', () => o.move(-1), !o.up);
      btn('↓', 'Позже', () => o.move(1), !o.down);
    }
    if (o.del) btn('×', 'Убрать', o.del);
    row.append(bar);
    return row;
  }
  // Выбор события или действия: целые фразы по группам
  function choose(at, kind, cur, done) {
    const rows = [];
    for (const [head, list] of P.PICK[kind]) {
      rows.push({ head });
      for (const [type, p, ask] of list) {
        if (kind !== 'conds' && !MC_NODES[type]) continue;
        const proto = kind === 'conds' ? unit(P.cond(type, newId)) : unit({ id: '', type, p: { ...(p || {}) } });
        const shown = ask ? P.parts(type, { ...proto.p, [ask]: '?' }, L(), () => null) : partsOf(proto);
        rows.push({ parts: shown, on: !!cur && cur === type, run: () => done(type, p || {}, ask) });
      }
    }
    // Чего нет в списках (новые ноды программы и плагины) — тоже можно
    if (kind === 'acts') {
      const known = new Set(P.PICK.acts.flatMap(([, l]) => l.map((y) => y[0])));
      const rest = Object.keys(MC_NODES).filter((k) => MC_NODES[k].cat === 'action' && !known.has(k));
      if (rest.length) rows.push({ head: 'Ещё' }, ...rest.map((type) => ({ parts: partsOf(unit({ id: '', type, p: {} })), on: cur === type, run: () => done(type, {}) })));
    }
    pickList(at, rows);
  }
  // Сразу открыть первое незаполненное место новой строки
  function askSlot(item, m, x, ask) {
    const id = unit(item).node.id;
    requestAnimationFrame(() => {
      if (ask) { const r = box.querySelector(`[data-nid="${id}"]`); if (r) fields(r.querySelector('.mcp-text'), unit(item), unit(item).params.filter((y) => y.id === ask), () => save(m, x)); return; }
      const b = box.querySelector(`[data-nid="${id}"] .mcp-slot.need`);
      if (b) b.click();
    });
  }
  function render() {
    const m = mcOpen();
    const ph = on();
    $('mcCenterBox').classList.toggle('mc-ph', ph);
    $('macrosView').classList.toggle('mc-phrase', ph);
    $('mcModePh').setAttribute('aria-pressed', String(ph));
    $('mcModeNd').setAttribute('aria-pressed', String(!ph));
    box.hidden = !ph;
    if (!ph) return;
    const top = box.scrollTop;
    if (!m) { box.replaceChildren(el('div', 'mcp-none', 'Создайте макрос: «＋» слева или готовый пример.')); return; }
    const x = P.read(m);
    if (!x) {
      const b = el('button', 'primary', 'Открыть схему');
      b.addEventListener('click', () => mode('nodes'));
      box.replaceChildren(el('h3', null, 'Этот макрос собран схемой'), el('p', 'hint', 'В нём есть то, чего одной фразой не сказать: повторы, несколько событий или данные по линиям. Он работает как прежде, а менять его можно в схеме.'), b);
      return;
    }
    const lang = L();
    const out = [];
    const tag = (row, item) => { row.dataset.nid = unit(item).node.id; return row; };
    const swapNode = (old, type, p) => ({ id: old ? old.id : newId(), type, p: { ...p } });
    // Событие
    const setTrig = (type, p, ask) => { x.trig = swapNode(x.trig, type, p); save(m, x, true); askSlot(x.trig, m, x, ask); };
    if (x.trig) out.push(tag(line(m, x, x.trig, { change: (b) => choose(b, 'trig', x.trig.type, setTrig) }), x.trig));
    else {
      const b = el('button', 'mcp-add', '＋ Когда запускать');
      b.addEventListener('click', () => choose(b, 'trig', '', setTrig));
      out.push(b);
    }
    // Условия
    if (x.trig) {
      x.conds.forEach((c, i) => {
        out.push(tag(line(m, x, c, { wrap: P.ui(i ? 'ifMore' : 'ifLine', lang), change: (b) => choose(b, 'conds', c.type, (type) => { x.conds[i] = P.cond(type, newId, c); save(m, x, true); askSlot(x.conds[i], m, x); }),
          del: () => { x.conds.splice(i, 1); if (!x.conds.length) x.els = []; save(m, x, true); } }), c));
        out[out.length - 1].classList.add('mcp-if');
      });
      if (x.conds.length < P.MAX_CONDS) {
        const b = el('button', 'mcp-add mcp-if', '＋ Условие «если…»');
        b.addEventListener('click', () => choose(b, 'conds', '', (type) => { const c = P.cond(type, newId); x.conds.push(c); save(m, x, true); askSlot(c, m, x); }));
        out.push(b);
      }
      // Действия по очереди; «иначе» — только когда есть условие
      const block = (key, list) => {
        const h = el('div', 'mcp-lead', P.ui(key, lang));
        h.dataset.noi18n = '1';
        out.push(h);
        list.forEach((n, i) => {
          const row = tag(line(m, x, n, { up: i > 0, down: i < list.length - 1, move: (d) => { list.splice(i, 1); list.splice(i + d, 0, n); save(m, x, true); },
            change: (b) => choose(b, 'acts', n.type, (type, p) => { list[i] = swapNode(n, type, p); save(m, x, true); askSlot(list[i], m, x); }), del: () => { list.splice(i, 1); save(m, x, true); } }), n);
          row.classList.add('mcp-do');
          row.prepend(el('span', 'mcp-n', String(i + 1)));
          out.push(row);
        });
        const b = el('button', 'mcp-add mcp-do', '＋ Действие');
        b.addEventListener('click', () => choose(b, 'acts', '', (type, p) => { const n = swapNode(null, type, p); list.push(n); save(m, x, true); askSlot(n, m, x); }));
        out.push(b);
      };
      block('doLine', x.acts);
      if (x.conds.length) block('elseLine', x.els);
    }
    box.replaceChildren(...out);
    box.scrollTop = top;
  }
  function mode(v) {
    settings.mcMode = v;
    saveSettings();
    close();
    mcClearSel();
    mcRenderAll();
    if (v === 'nodes') requestAnimationFrame(mcRenderWires);
  }
  $('mcModePh').addEventListener('click', () => mode('phrase'));
  $('mcModeNd').addEventListener('click', () => mode('nodes'));
  document.addEventListener('i18n:change', () => { if (tab === 'macros') mcRenderAll(); });
  Glide.seg($('mcModeSeg'));
  return { on, render, sentence, mode, close };
})();
