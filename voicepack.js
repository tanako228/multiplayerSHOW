/* ===== Библия по голосу: другие языки и свои пакеты разбора (окно «Языки…» в панели голоса) =====
   1) Модель распознавания (что программа СЛЫШИТ) — любая модель Vosk (alphacephei.com/vosk/models): по ссылке на .zip
      или из файла. Свои языки помнит voicesrv.js (userData\voice\models.json), список — vcModels.
   2) Пакет разбора (как в этом языке НАЗЫВАЮТ места Писания) — файл .json: названия книг, числа словами,
      «глава», «стих», «по». Его можно сделать через ИИ: кнопка «Инструкция для ИИ» копирует задание (VP_PROMPT —
      английский по умолчанию, русский и эстонский — по выбору рядом с кнопкой; тексты — prompts/PROMPT-LANGUAGE-PACK.md).
      Пакеты лежат в settings.voicePacks = [{ id, on, name, lang, …данные пакета }]; включённые подмешиваются
      в разбор voice.js (vcFind) через vpHas / vpNum / vpOrd / vpIsOrd / vpBook. */

const VP_FORMAT = 'mpshow-voice-pack';
// from — начало диапазона («с первого по шестой»), first — «первые N стихов».
// heard — как распознавание СЛЫШИТ слова с ошибками: { chapter: […], verse: […] } и у книги books[].heard — название
// книги, искажённое в обычное слово («руки» вместо «Луки»): засчитывается только если сразу за ним число.
const VP_LISTS = ['chapter', 'verse', 'range', 'filler', 'prefix', 'bookWords', 'numberJoin', 'same', 'next', 'from', 'first'];
// Слово как его отдаёт распознавание: строчные, ё → е, без знаков; «*» в конце — «начинается с»
const vpNorm = (w) => String(w == null ? '' : w).toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}*]+/gu, '');
const vpTokens = (s) => String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е').split(/[^\p{L}\p{N}*]+/u).filter(Boolean);

let vpData = null; // собранные включённые пакеты (vpBuild), null — собрать заново
const vpPacks = () => { if (!Array.isArray(settings.voicePacks)) settings.voicePacks = []; return settings.voicePacks; };

// Набор слов: точные + «начинается с» (слово*)
function vpSet() { return { set: new Set(), pre: [] }; }
function vpAdd(m, w) {
  const n = vpNorm(w);
  if (!n || n === '*') return;
  if (n.endsWith('*')) { const p = n.slice(0, -1); if (p.length >= 3) m.pre.push(p); } else m.set.add(n);
}
const vpIn = (m, t) => !!m && !!t && (m.set.has(t) || m.pre.some((p) => t.startsWith(p)));

function vpBuild() {
  const d = { nums: new Map(), ords: new Map(), books: [] };
  for (const k of VP_LISTS) d[k] = vpSet();
  for (const p of vpPacks()) {
    if (!p || p.on === false) continue;
    for (const k of VP_LISTS) for (const w of p[k] || []) vpAdd(d[k], w);
    const hd = p.heard && typeof p.heard === 'object' ? p.heard : {};
    for (const w of hd.chapter || []) vpAdd(d.chapter, w);
    for (const w of hd.verse || []) vpAdd(d.verse, w);
    for (const [w, v] of Object.entries(p.numbers || {})) { const n = vpNorm(w); if (n && Number(v) > 0) d.nums.set(n, Number(v)); }
    for (const [w, v] of Object.entries(p.ordinals || {})) { const n = vpNorm(w); if (n && Number(v) > 0) { d.ords.set(n, Number(v)); d.nums.set(n, Number(v)); } }
    for (const b of p.books || []) {
      const canon = Number(b && b.canon);
      if (!(canon >= 1 && canon <= 66)) continue;
      for (const nm of b.names || []) {
        const tk = vpTokens(nm);
        if (tk.length) d.books.push({ tk, canon, ord: Number(b.ordinal) || 0 });
      }
      for (const nm of b.heard || []) { // ошибки распознавания: только перед числом
        const tk = vpTokens(nm);
        if (tk.length) d.books.push({ tk, canon, ord: Number(b.ordinal) || 0, need: true });
      }
    }
  }
  d.books.sort((a, b) => b.tk.length - a.tk.length); // длинные названия — первыми
  d.any = d.books.length > 0 || d.nums.size > 0 || VP_LISTS.some((k) => d[k].set.size || d[k].pre.length);
  return d;
}
const vpD = () => vpData || (vpData = vpBuild());
const vpReset = () => { vpData = null; };

/* ----- Точки подключения к разбору voice.js ----- */
function vpHas(key, t) { const d = vpD(); return d.any && vpIn(d[key], t); }
const vpOrd = (t) => { const d = vpD(); const v = d.ords.get(t) || d.nums.get(t) || 0; return v >= 1 && v <= 5 ? v : 0; };
const vpIsOrd = (t) => vpD().ords.has(t);
const vpTokMatch = (pat, t) => (pat.endsWith('*') ? t.startsWith(pat.slice(0, -1)) && pat.length > 3 : pat === t);

// Число с позиции i: «сто двадцать пять», «kakskümmend kaheksa» → { v, n } (как vcNum)
function vpNum(tk, i) {
  const d = vpD();
  if (!d.nums.size) return null;
  let v = 0, n = 0, last = 0;
  for (let k = i; k < tk.length && n < 8;) {
    const x = d.nums.get(tk[k]);
    if (x == null) {
      // «двадцать и пять» — связка между частями числа
      if (v && vpIn(d.numberJoin, tk[k]) && d.nums.has(tk[k + 1] || '')) { k++; continue; }
      break;
    }
    // Можно прибавить: к круглым сотням — меньше сотни, к круглым десяткам (20–90) — единицы
    const ok = !v || (last >= 100 && last % 100 === 0 && x < 100) || (last >= 20 && last < 100 && last % 10 === 0 && x < 10);
    if (!ok) break;
    v += x;
    last = x;
    k++;
    n = k - i;
  }
  return v ? { v, n } : null;
}

// Книга с позиции i: [_, канон или { порядковый: канон }], len — сколько слов в названии
function vpBook(tk, i) {
  const d = vpD();
  if (!d.books.length) return null;
  let len = 0;
  const hit = [];
  for (const b of d.books) {
    if (len && b.tk.length < len) break; // уже нашли более длинное
    if (!b.tk.every((p, k) => tk[i + k] != null && vpTokMatch(p, tk[i + k]))) continue;
    // «руки двадцать три» — Луки, «умыл руки» — нет: искажённое название засчитываем только перед числом
    if (b.need && !(typeof vcNum === 'function' && vcNum(tk, i + b.tk.length))) continue;
    len = b.tk.length;
    hit.push(b);
  }
  if (!hit.length) return null;
  let canon;
  if (hit.some((b) => b.ord)) {
    canon = {};
    for (const b of hit) if (b.ord && !canon[b.ord]) canon[b.ord] = b.canon;
    const plain = hit.find((b) => !b.ord);
    if (plain) canon[0] = plain.canon;
  } else canon = hit[0].canon;
  return Object.assign([null, canon], { len });
}

/* ----- Загрузка пакета ----- */
function vpClean(o) {
  const warn = [];
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('это не пакет: нужен объект JSON');
  if (o.format && o.format !== VP_FORMAT) warn.push(`поле format — «${o.format}», ждали «${VP_FORMAT}»`);
  const strs = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 60)).slice(0, 2000) : []);
  const map = (m) => {
    const r = {};
    if (m && typeof m === 'object') for (const [k, v] of Object.entries(m)) { const n = Math.round(Number(v)); if (k.trim() && n >= 1 && n <= 999) r[k.trim().slice(0, 60)] = n; }
    return r;
  };
  const p = { id: newId(), on: true, format: VP_FORMAT, version: 1, name: String(o.name || o.lang || 'Пакет').slice(0, 60), lang: String(o.lang || '').toLowerCase().slice(0, 12) };
  for (const k of VP_LISTS) p[k] = strs(o[k]);
  const hd = o.heard && typeof o.heard === 'object' && !Array.isArray(o.heard) ? o.heard : {};
  p.heard = { chapter: strs(hd.chapter), verse: strs(hd.verse) };
  p.numbers = map(o.numbers);
  p.ordinals = map(o.ordinals);
  p.books = [];
  const seen = new Set();
  for (const b of Array.isArray(o.books) ? o.books : []) {
    const canon = Math.round(Number(b && b.canon));
    if (!(canon >= 1 && canon <= 66)) { warn.push(`книга с номером «${b && b.canon}» пропущена (нужно 1–66)`); continue; }
    const names = strs(b.names);
    if (!names.length) continue;
    seen.add(canon);
    const ord = Math.round(Number(b.ordinal)) || 0;
    const heard = strs(b.heard);
    p.books.push(Object.assign(ord ? { canon, names, ordinal: ord } : { canon, names }, heard.length ? { heard } : {}));
  }
  if (!p.books.length) warn.push('нет ни одной книги (books)');
  else if (seen.size < 66) warn.push(`названы не все книги: ${seen.size} из 66`);
  if (!Object.keys(p.numbers).length) warn.push('нет чисел (numbers)');
  if (!p.chapter.length) warn.push('нет слова «глава» (chapter)');
  if (!p.verse.length) warn.push('нет слова «стих» (verse)');
  const m = o.model;
  if (m && typeof m === 'object' && m.url) p.model = { url: String(m.url).slice(0, 400), name: String(m.name || p.name).slice(0, 40), mb: Math.round(Number(m.mb)) || 0 };
  return { p, warn };
}

async function vpImport() {
  const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  inp.addEventListener('change', async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    let r;
    try { r = vpClean(JSON.parse((await f.text()).replace(/^﻿/, ''))); } catch (err) { showNotice('Пакет не загрузился: ' + (err.message || err) + '. Нужен файл .json по инструкции для ИИ.', true); return; }
    const { p, warn } = r;
    // Пакет того же языка с тем же названием — заменяем
    const L = vpPacks();
    const old = L.findIndex((x) => x.name === p.name && x.lang === p.lang);
    if (old >= 0) L.splice(old, 1, p); else L.push(p);
    saveSettings();
    vpReset();
    // Ссылка на модель распознавания — добавить язык (скачать — кнопкой, после подтверждения)
    if (p.model && p.lang && window.api.voiceAdd) {
      const a = await window.api.voiceAdd({ lang: p.lang, name: p.model.name, url: p.model.url, mb: p.model.mb });
      if (a && a.ok) vcModels = a.state; else if (a && a.error) warn.push('модель: ' + a.error);
    }
    flashStatus(`Пакет «${p.name}» загружен: книг ${new Set(p.books.map((b) => b.canon)).size}, чисел ${Object.keys(p.numbers).length + Object.keys(p.ordinals).length}`);
    if (warn.length) showNotice(`Пакет «${p.name}»: ` + warn.join('; '), false);
    vpPaint();
  });
  inp.click();
}

/* ----- Окно «Языки распознавания» ----- */
let vpBusy = '';
async function vpOpen() {
  const d = svDialog('vpDialog', 'Библия по голосу — языки');
  try { vcModels = await window.api.voiceState(); } catch { /* покажем, что есть */ }
  vpPaint();
  if (!d.open) d.showModal();
}
setInterval(() => { const d = document.getElementById('vpDialog'); if (d && d.open && (vpBusy || vcGetting)) vpPaint(); }, 500);

async function vpModelGet(m) {
  if (!(await askYes(`Скачать модель распознавания «${m.name}»${m.mb ? ` (${m.mb} МБ)` : ''}?\n\n${m.url}`, 'Скачать'))) return;
  vpBusy = m.id;
  vpPaint();
  const r = await window.api.voiceGet(m.id);
  vpBusy = '';
  vcGetting = null;
  if (!r.ok) showNotice('Модель не скачалась: ' + (r.error || 'ошибка') + '. Проверьте ссылку и интернет или возьмите .zip модели Vosk («Из файла…»).', true);
  else { vcModels = r.state; flashStatus(`Модель «${m.name}» готова — выберите язык в панели голоса`); }
  vpPaint();
  if (typeof vcPaint === 'function') vcPaint();
}
async function vpModelFile(id) {
  const r = await window.api.voiceFile(id);
  if (!r.ok) { if (r.error) showNotice('Модель: ' + r.error, true); return; }
  vcModels = r.state;
  vpPaint();
  if (typeof vcPaint === 'function') vcPaint();
}

function vpPaint() {
  const d = document.getElementById('vpDialog');
  if (!d) return;
  const body = d.querySelector('.dlg-body');
  const box = svEl('div', 'vp-box');
  // 1. Модели
  box.append(svEl('div', 'sv-sub', '1. Что программа слышит — модели распознавания (Vosk)'),
    svEl('p', 'hint', 'Модель переводит речь в слова. Скачивается один раз, дальше работает без интернета, голос никуда не отправляется. Список моделей всех языков — alphacephei.com/vosk/models (берите «small»).'));
  const ms = (vcModels && vcModels.models) || [];
  for (const m of ms) {
    const row = svEl('div', 'vp-row');
    const nm = svEl('span', 'nm', m.name + ' ');
    nm.append(svEl('small', '', `${m.id}${m.own ? ' · свой' : ''}${m.mb ? ' · ' + m.mb + ' МБ' : ''}`));
    row.append(nm);
    if (vpBusy === m.id) {
      const pct = vcGetting && vcGetting.total ? Math.round((vcGetting.got / vcGetting.total) * 100) : 0;
      row.append(svEl('span', 'hint', vcGetting && vcGetting.unpack ? 'Распаковываю…' : `Скачиваю ${pct}%`));
    } else if (m.have) {
      row.append(svEl('span', 'vp-ok', '✓ скачана'));
    } else {
      const g = svBtn('Скачать', () => vpModelGet(m), 'primary');
      g.disabled = !!vpBusy || !m.url;
      if (!m.url) g.title = 'Нет ссылки — возьмите модель из файла';
      row.append(g, svBtn('Из файла…', () => vpModelFile(m.id)));
    }
    if (m.own || m.have) {
      const x = svBtn(m.own ? 'Убрать' : 'Удалить модель', async () => {
        if (!(await askYes(m.own ? `Убрать язык «${m.name}» и его модель?` : `Удалить скачанную модель «${m.name}»? Потом её можно скачать снова.`, m.own ? 'Убрать' : 'Удалить', true))) return;
        const r = await window.api.voiceRemove(m.id);
        if (r && r.ok) vcModels = r.state;
        if (vcCfg().lang === m.id && m.own) { vcCfg().lang = 'ru'; saveSettings(); }
        vpPaint();
        if (typeof vcPaint === 'function') vcPaint();
      });
      x.disabled = !!vpBusy;
      row.append(x);
    }
    box.append(row);
  }
  // Свой язык
  const add = svEl('div', 'vp-add');
  const code = svInput('text', '', () => {}, { placeholder: 'et', maxLength: 12, style: 'width:70px' });
  const name = svInput('text', '', () => {}, { placeholder: 'Eesti', style: 'width:130px' });
  const url = svInput('text', '', () => {}, { placeholder: 'https://alphacephei.com/vosk/models/vosk-model-small-….zip', style: 'flex:1;min-width:220px' });
  const doAdd = async (fromFile) => {
    const r = await window.api.voiceAdd({ lang: code.value, name: name.value || code.value, url: url.value });
    if (!r.ok) { showNotice('Язык: ' + r.error, true); return; }
    vcModels = r.state;
    const lang = code.value.trim().toLowerCase();
    const m = vcModels.models.find((x) => x.id === lang);
    vpPaint();
    if (fromFile) vpModelFile(lang); else if (m && m.url && !m.have) vpModelGet(m);
  };
  add.append(svEl('b', '', 'Другой язык: '), code, name, url, svBtn('Добавить и скачать', () => doAdd(false), 'primary'), svBtn('Из файла (.zip)…', () => doAdd(true)));
  box.append(add, svEl('p', 'hint', 'Код — две-три латинские буквы (et — эстонский, uk — украинский, lv — латышский). Ссылка — на .zip модели Vosk. Если для языка нет модели Vosk, распознавание на нём не заработает, даже с пакетом.'));

  // 2. Пакеты разбора
  box.append(svEl('div', 'sv-sub', '2. Как называют места Писания — пакеты разбора'),
    svEl('p', 'hint', 'Пакет учит программу словам языка: названия книг во всех формах, числа словами, «глава», «стих», «по». Русский, английский и немецкий встроены. Для другого языка сделайте пакет через ИИ (ChatGPT, Claude…): скопируйте инструкцию, отправьте ИИ, сохраните его ответ в файл .json и загрузите сюда.'));
  const L = vpPacks();
  for (const [i, p] of L.entries()) {
    const row = svEl('div', 'vp-row');
    const nm = svEl('span', 'nm', p.name + ' ');
    nm.append(svEl('small', '', `${p.lang || '—'} · книг ${new Set((p.books || []).map((b) => b.canon)).size} · чисел ${Object.keys(p.numbers || {}).length + Object.keys(p.ordinals || {}).length}`));
    row.append(svCheckbox('', p.on !== false, (v) => { p.on = v; saveSettings(); vpReset(); }), nm,
      svBtn('Сохранить…', () => vpSave(p)),
      svBtn('Удалить', async () => { if (!(await askYes(`Удалить пакет «${p.name}»?`, 'Удалить', true))) return; L.splice(i, 1); saveSettings(); vpReset(); vpPaint(); }));
    box.append(row);
  }
  if (!L.length) box.append(svEl('p', 'hint', 'Своих пакетов нет.'));
  const ln = svEl('div', 'sv-line');
  ln.append(svBtn('Загрузить пакет (.json)…', vpImport, 'primary', 'add'), AiPrompt.select(), svBtn('Инструкция для ИИ — скопировать', vpCopyPrompt), svBtn('Сохранить инструкцию в файл…', vpSavePrompt));
  box.append(ln);
  // Проверка пакета: написать фразу, как её скажет проповедник
  const test = svInput('text', '', () => {}, { placeholder: 'Проверить фразу: «kolmas peatükk kuueteistkümnes salm johannese evangeeliumist»', style: 'flex:1' });
  const res = svEl('span', 'hint', '');
  const run = () => {
    const found = vcFind(test.value).map((r) => { const x = vcResolve(r); return x ? x.ref : `книга №${r.canon} ${r.ch}${r.v1 ? ':' + r.v1 : ''} (нет в открытом переводе)`; });
    res.textContent = found.length ? '→ ' + found.join(', ') : '→ место не найдено';
  };
  test.addEventListener('input', run);
  const tl = svEl('div', 'sv-line');
  tl.append(test);
  box.append(tl, res);
  body.replaceChildren(box);
  d.querySelector('.dlg-foot').replaceChildren(svEl('span', 'spacer'), svBtn('Готово', () => d.close(), 'primary'));
}

function vpDownload(name, text, type) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' })), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function vpSave(p) {
  const o = { ...p };
  delete o.id; delete o.on;
  vpDownload(`voice-pack-${p.lang || 'xx'}.json`, JSON.stringify(o, null, 2), 'application/json');
}
async function vpCopyPrompt() {
  try { await navigator.clipboard.writeText(AiPrompt.pick(VP_PROMPT)); flashStatus('Инструкция скопирована — вставьте её в чат с ИИ и допишите язык'); }
  catch { vpSavePrompt(); }
}
// В файл — все три языка в одном документе (английский первым)
const vpSavePrompt = () => vpDownload('AI-prompt-language-pack.md', AiPrompt.doc(VP_PROMPT, 'AI prompt: language pack for “Bible by voice” in multiplayerSHOW'), 'text/markdown');

(() => {
  const css = document.createElement('style');
  css.textContent = `
    #vpDialog { width: min(900px, 95vw); }
    .vp-box { display: flex; flex-direction: column; gap: 6px; }
    .vp-row { display: flex; align-items: center; gap: 8px; padding: 4px 6px; border-radius: calc(6px * var(--rk, 1)); }
    .vp-row:hover { background: var(--field); }
    .vp-row .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .vp-row small { color: var(--muted); }
    .vp-row .check { margin: 0; }
    .vp-ok { color: #2fa36b; font-size: 13px; }
    .vp-add { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
  `;
  document.head.append(css);
})();

/* ----- Задание для ИИ: сделать пакет языка ----- */
const VP_PROMPT = {"en":"# Task\n\nMake a **language pack** for the “Bible by voice” feature of the church program multiplayerSHOW.\n\nThe program listens to the preacher through Vosk speech recognition. Vosk outputs **only lowercase words, without punctuation and almost always without digits** — numbers come as words (“three”, “twenty one”). In these words the program looks for a Scripture reference: book name + chapter number + verse number (sometimes “to” a verse — a range). The pack is a dictionary that lets it understand such references in the needed language.\n\n**Language of the pack: [WRITE THE LANGUAGE, e.g. “Estonian”]**\n\n# What to output\n\nOnly one JSON object in a ```json code block — no explanations before or after (brief notes are allowed after the block). The format is strictly this:\n\n```json\n{\n  \"format\": \"mpshow-voice-pack\",\n  \"version\": 1,\n  \"name\": \"Eesti keel\",\n  \"lang\": \"et\",\n  \"model\": { \"name\": \"Eesti\", \"url\": \"https://…/model.zip\", \"mb\": 0 },\n  \"chapter\": [\"peatükk\", \"peatüki\", \"peatükis\"],\n  \"verse\": [\"salm\", \"salmi\", \"salmis\"],\n  \"range\": [\"kuni\"],\n  \"filler\": [\"ja\", \"number\"],\n  \"prefix\": [\"raamatust\", \"evangeeliumist\"],\n  \"bookWords\": [\"raamat\", \"kiri\", \"kirjast\"],\n  \"numberJoin\": [],\n  \"same\": [\"samas\", \"selles\", \"sama\"],\n  \"next\": [\"järgmine\", \"järgmises\"],\n  \"from\": [\"alates\"],\n  \"first\": [\"esimesed\", \"esimest\"],\n  \"heard\": { \"chapter\": [], \"verse\": [] },\n  \"numbers\": { \"üks\": 1, \"kaks\": 2, \"kakskümmend\": 20, \"sada\": 100 },\n  \"ordinals\": { \"esimene\": 1, \"teine\": 2, \"kolmas\": 3 },\n  \"books\": [\n    { \"canon\": 1, \"names\": [\"moosese\", \"genesis\"], \"ordinal\": 1 },\n    { \"canon\": 42, \"names\": [\"luuka\", \"luukase\"], \"heard\": [\"luua\"] },\n    { \"canon\": 43, \"names\": [\"johannese\", \"johannes\"] },\n    { \"canon\": 62, \"names\": [\"johannese\", \"johannes\"], \"ordinal\": 1 }\n  ]\n}\n```\n\n# Fields\n\n| Field | What it is |\n|---|---|\n| `name` | the name of the pack (in this language) |\n| `lang` | ISO 639-1 language code: et, uk, lv, lt, fi, pl… |\n| `model` | the Vosk model for this language, if there is one at https://alphacephei.com/vosk/models — a direct link to the .zip (preferably “small”), approximate size in MB. **Do not invent the link**: if you are not sure such a model exists, do not write the `model` field at all and say so after the JSON |\n| `chapter` | the word “chapter” in **all** forms (cases, number) |\n| `verse` | the word “verse” in all forms |\n| `range` | range words “to”, “through”, “until” (verses 3 to 12) |\n| `filler` | short function words that can stand between the book name and the numbers: “and”, “in”, “number” |\n| `prefix` | words that stand right **before the book name** when the numbers are said before the book: “(from the) book (of)”, “gospel (of)”, “letter (to)”, “prophet” — in all forms |\n| `bookWords` | words between the ordinal number of a book and its name: “(first) **letter to the** Corinthians”, “(second) **book of** Kings” |\n| `numberJoin` | the connector inside a compound number if it is a separate word (“ein **und** zwanzig”); otherwise empty |\n| `same` | the words “this same / the same / this”, which stand before “chapter” and mean “the current chapter” (“in the same chapter verse 17” — the program takes the book and chapter of the last reference) |\n| `next` | “next” before the word “verse” (“next verse” → the verse after the last one) |\n| `from` | the word that starts a range: “**from** the first verse to the sixth” |\n| `first` | “the **first** twelve verses” (= verses 1–12), in all forms |\n| `heard` | how speech recognition **mishears** the words “chapter” and “verse”: `{ \"chapter\": [...], \"verse\": [...] }` — see rule 8 |\n| `numbers` | cardinal numbers in words → value |\n| `ordinals` | ordinal numbers in words (first, third, sixteenth…) → value, in all forms |\n| `books` | the books of the Bible: number `canon` 1–66 and all variants of the name; `heard` — how recognition distorts the name (rule 8) |\n\n# Rules\n\n1. **All words in lowercase**, without full stops, hyphens and apostrophes (as speech recognition outputs them). Letters with diacritics — as the language writes them (in Russian “ё” → “е”).\n2. **Word forms.** The preacher speaks in different cases and forms: “in the Gospel of John”, “John three sixteen”, “from the book of Isaiah”. List all the forms that are really heard. You may put `*` at the end — “the word starts with”: `\"korintla*\"` (at least 3 letters before the asterisk; do not make the stem so short that it catches ordinary words).\n3. **Numbers.** Values from 1 to 176 are needed (the longest chapter — Psalm 119 (118 in the Synodal Bible) — has 176 verses).\n   - If numbers in the language are **separate words** (“one hundred twenty five” = hundred + twenty + five), it is enough to list 1–19, the tens 20–90 and the hundreds 100, 200 (in all forms) — the program will add them up by itself: a smaller number is added to a round hundred, units to a round ten.\n   - If a compound number is written as **one word** (German “einundzwanzig”; Estonian “kakskümmend” is separate, but “kaksteist” is one word), list **every** single-word number from 1 to 176 with its value.\n   - Ordinals (“first chapter”, “sixteenth verse”, “kuueteistkümnes salm”) — into `ordinals`, also up to 176 and in all cases that are heard in a reference.\n4. **Books.** All 66 books, the `canon` number strictly as in the list below (Protestant canon, 66 books). In `names` — all forms and common variants of the name in this language (full, short, colloquial), each as it is pronounced. A name may consist of several words: `\"laulude laul\"`.\n5. **Numbered books** (1–2 Samuel, 1–2 Corinthians, etc.): a separate entry for each, with the field `\"ordinal\": 1` or `2` (3 — for 3 John) and **identical** `names` without the number. The program will find the ordinal word before the name by itself (“first letter to the corinthians”, “2 Korintlastele”). For a book with the same name without a number (the Gospel of John, canon 43) — an entry **without** `ordinal`. The ordinal words “first/second/third” must be in `ordinals`.\n6. Do not skip anything and do not shorten the lists with “etc.” — the program sees only what is written.\n7. After the JSON, briefly list what a person who knows the language should check.\n8. **Speech recognition errors (`heard`).** A small Vosk model often hears a book name or the words “chapter”/“verse” as another, ordinary word of the language, or splits a name into two words (examples from Russian: “Луки” (Luke) → “руки” (hands), “рука”; “Неемия” (Nehemiah) → “не имя”; “Иоанна” (John) → “ивана”; “глава” (chapter) → “голова” (head)). For every book think which ordinary words of your language sound like its name (in all forms used in references) and put them in that book’s `heard`. Such a word counts as the book **only if a number follows right after it** (“руки двадцать три” → Luke 23, “умыл руки” (washed his hands) → nothing), so ordinary words are safe there; do not put them into `names`. Into `heard.chapter` / `heard.verse` — the words recognition outputs instead of “chapter”/“verse”. An extra variant only adds an extra card, a missing one loses a reference. After the JSON, list the variants you are least sure about.\n\n# Book numbers (canon)\n\n1 Genesis · 2 Exodus · 3 Leviticus · 4 Numbers · 5 Deuteronomy · 6 Joshua · 7 Judges · 8 Ruth · 9 1 Samuel · 10 2 Samuel · 11 1 Kings · 12 2 Kings · 13 1 Chronicles · 14 2 Chronicles · 15 Ezra · 16 Nehemiah · 17 Esther · 18 Job · 19 Psalms · 20 Proverbs · 21 Ecclesiastes · 22 Song of Songs · 23 Isaiah · 24 Jeremiah · 25 Lamentations · 26 Ezekiel · 27 Daniel · 28 Hosea · 29 Joel · 30 Amos · 31 Obadiah · 32 Jonah · 33 Micah · 34 Nahum · 35 Habakkuk · 36 Zephaniah · 37 Haggai · 38 Zechariah · 39 Malachi · 40 Matthew · 41 Mark · 42 Luke · 43 John · 44 Acts · 45 Romans · 46 1 Corinthians · 47 2 Corinthians · 48 Galatians · 49 Ephesians · 50 Philippians · 51 Colossians · 52 1 Thessalonians · 53 2 Thessalonians · 54 1 Timothy · 55 2 Timothy · 56 Titus · 57 Philemon · 58 Hebrews · 59 James · 60 1 Peter · 61 2 Peter · 62 1 John · 63 2 John · 64 3 John · 65 Jude · 66 Revelation\n\nIf in the tradition of the language 1–2 Samuel and 1–2 Kings are called “1–4 Kingdoms” (“1–4 Царств”), give the entries like this: “1 Kingdoms” → canon 9 (ordinal 1), “2 Kingdoms” → 10 (ordinal 2), “3 Kingdoms” → 11 (ordinal 3), “4 Kingdoms” → 12 (ordinal 4).\n\n# How the program will understand (check on these examples)\n\nAll the variants below must give the same reference — Joshua 1:8 (canon 6, chapter 1, verse 8):\n- “[book] one eight” — the book, then chapter and verse;\n- “one eight [book]” — the numbers before the book;\n- “[book] chapter one verse eight”;\n- “first chapter eighth verse of the book of [book]” — the labels after the numbers, the word “book” — from `prefix`;\n- “chapter one verse eight from the book of [book]”.\n\nWithout a book, the reference is taken from the last one named (say “Proverbs 8:5” was heard before): “in the same chapter the seventeenth verse” → 20 8:17; “verse twenty” → 20 8:20; “next verse” → 20 8:6; “ninth chapter first verse” → 20 9:1.\n\nAnd also: “[John] three sixteen” → 43 3:16; “first letter to the corinthians thirteen four to seven” → 46 13:4–7; “psalm one hundred nineteen” → 19, chapter 119.\nThe program also understands the following (no fields beyond those above are needed, but the words must be in the pack):\n- a range in the same phrase: “[Mark] fifteen twenty one … from the first to the twenty first” → 41 15:21 and 41 15:1–21; “the first twelve verses” → verses 1–12;\n- numbers right after a chapter named a moment ago: “[Exodus] chapter nineteen” … “ten thirteen” → 2 19:10–13;\n- a verse before the book, the chapter from memory: “the sixteenth verse in the Gospel of [John]” → the last named chapter of John;\n- a reference split by a pause: “let us look at the third chapter” | “of the book of [Joshua]” → 6 3;\n- two contexts: the main passage of the sermon and the last passage mentioned in passing. “Verse two” without a book gives cards for both; a passage that was just “opened” (a chapter named without a verse) comes first for 2.5 minutes, a quotation with a full reference does not interrupt the main passage.\n\nTranslate these examples into your language and make sure that every word from them is in the pack.","ru":"# Задача\n\nСделай **пакет языка** для функции «Библия по голосу» церковной программы multiplayerSHOW.\n\nПрограмма слушает проповедника через распознавание речи Vosk. Vosk выдаёт **только слова в нижнем регистре, без знаков препинания и почти всегда без цифр** — числа приходят словами («kolm», «kakskümmend üks»). Программа ищет в этих словах ссылку на место Писания: название книги + номер главы + номер стиха (иногда «по» стих — диапазон). Пакет — это словарь, по которому она понимает такие ссылки на нужном языке.\n\n**Язык пакета: [НАПИШИ ЯЗЫК, например «эстонский»]**\n\n# Что выдать\n\nТолько один JSON-объект в блоке кода ```json — без пояснений до и после (пояснения можно после блока, кратко). Формат строго такой:\n\n```json\n{\n  \"format\": \"mpshow-voice-pack\",\n  \"version\": 1,\n  \"name\": \"Eesti keel\",\n  \"lang\": \"et\",\n  \"model\": { \"name\": \"Eesti\", \"url\": \"https://…/model.zip\", \"mb\": 0 },\n  \"chapter\": [\"peatükk\", \"peatüki\", \"peatükis\"],\n  \"verse\": [\"salm\", \"salmi\", \"salmis\"],\n  \"range\": [\"kuni\"],\n  \"filler\": [\"ja\", \"number\"],\n  \"prefix\": [\"raamatust\", \"evangeeliumist\"],\n  \"bookWords\": [\"raamat\", \"kiri\", \"kirjast\"],\n  \"numberJoin\": [],\n  \"same\": [\"samas\", \"selles\", \"sama\"],\n  \"next\": [\"järgmine\", \"järgmises\"],\n  \"from\": [\"alates\"],\n  \"first\": [\"esimesed\", \"esimest\"],\n  \"heard\": { \"chapter\": [], \"verse\": [] },\n  \"numbers\": { \"üks\": 1, \"kaks\": 2, \"kakskümmend\": 20, \"sada\": 100 },\n  \"ordinals\": { \"esimene\": 1, \"teine\": 2, \"kolmas\": 3 },\n  \"books\": [\n    { \"canon\": 1, \"names\": [\"moosese\", \"genesis\"], \"ordinal\": 1 },\n    { \"canon\": 42, \"names\": [\"luuka\", \"luukase\"], \"heard\": [\"luua\"] },\n    { \"canon\": 43, \"names\": [\"johannese\", \"johannes\"] },\n    { \"canon\": 62, \"names\": [\"johannese\", \"johannes\"], \"ordinal\": 1 }\n  ]\n}\n```\n\n# Поля\n\n| Поле | Что это |\n|---|---|\n| `name` | название пакета (на этом языке) |\n| `lang` | код языка ISO 639-1: et, uk, lv, lt, fi, pl… |\n| `model` | модель Vosk для этого языка, если она есть на https://alphacephei.com/vosk/models — прямая ссылка на .zip (лучше «small»), примерный размер в МБ. **Ссылку не выдумывай**: если не уверен, что такая модель есть, поле `model` не пиши вообще и напиши об этом после JSON |\n| `chapter` | слово «глава» во **всех** формах (падежи, число) |\n| `verse` | слово «стих» во всех формах |\n| `range` | слова диапазона «по», «до» (стихи 3 по 12) |\n| `filler` | короткие служебные слова, которые могут стоять между названием книги и числами: «и», «в», «номер» |\n| `prefix` | слова, которые стоят прямо **перед названием книги**, когда числа сказаны раньше книги: «(из) книги», «евангелия», «от», «послания», «пророка» — во всех формах |\n| `bookWords` | слова между порядковым номером книги и её названием: «(первое) **послание к** коринфянам», «(вторая) **книга** царств» |\n| `numberJoin` | связка внутри составного числа, если она бывает отдельным словом («ein **und** zwanzig»); иначе пусто |\n| `same` | слова «этой же / той же / этом», которые стоят перед «главой» и значат «текущая глава» («в этой же главе 17 стих» — программа берёт книгу и главу последнего места) |\n| `next` | «следующий» перед словом «стих» («следующий стих» → стих после последнего) |\n| `from` | слово начала диапазона: «**с** первого стиха по шестой» |\n| `first` | «**первые** двенадцать стихов» (= стихи 1–12), во всех формах |\n| `heard` | как распознавание **ошибается** в словах «глава» и «стих»: `{ \"chapter\": [...], \"verse\": [...] }` — см. правило 8 |\n| `numbers` | количественные числа словами → значение |\n| `ordinals` | порядковые числа словами (первый, третьей, шестнадцатый…) → значение, во всех формах |\n| `books` | книги Библии: номер `canon` 1–66 и все варианты названия; `heard` — как распознавание искажает название (правило 8) |\n\n# Правила\n\n1. **Все слова — в нижнем регистре**, без точек, дефисов и апострофов (как их выдаст распознавание). Буква «ё» → «е».\n2. **Формы слов.** Проповедник говорит в разных падежах: «в Евангелии от Иоанна», «Иоанна три шестнадцать», «из книги Исаии». Перечисли все формы, которые реально звучат. Можно ставить `*` в конце — «слово начинается с»: `\"korintla*\"` (не короче 3 букв до звёздочки; не делай звёздочку слишком короткой, чтобы не ловить обычные слова).\n3. **Числа.** Нужны значения от 1 до 176 (самая длинная глава — Псалом 118/119 — 176 стихов).\n   - Если в языке числа — **отдельные слова** («сто двадцать пять» = сто + двадцать + пять), достаточно перечислить 1–19, десятки 20–90 и сотни 100, 200 (во всех формах) — программа сама сложит: к круглой сотне прибавит меньшее число, к круглому десятку — единицы.\n   - Если составное число пишется **одним словом** (нем. «einundzwanzig», эст. «kakskümmend» отдельно, но «kaksteist» слитно), перечисли **каждое** слитное слово от 1 до 176 со значением.\n   - Порядковые («первая глава», «шестнадцатый стих», «kuueteistkümnes salm») — в `ordinals`, тоже до 176 и во всех падежах, которые звучат при ссылке.\n4. **Книги.** Все 66 книг, номер `canon` строго по списку ниже (протестантский канон, 66 книг). В `names` — все формы и распространённые варианты названия на этом языке (полное, короткое, разговорное), каждое — как его произносят. Название может быть из нескольких слов: `\"laulude laul\"`.\n5. **Нумерованные книги** (1–2 Царств/Самуила, 1–2 Коринфянам и т. п.): отдельная запись на каждую с полем `\"ordinal\": 1` или `2` (3 — для 3 Иоанна) и **одинаковыми** `names` без номера. Программа сама найдёт порядковое слово перед названием («первое послание к коринфянам», «2 Korintlastele»). Для книги с тем же названием без номера (Евангелие от Иоанна, canon 43) — запись **без** `ordinal`. Порядковые слова «первый/второй/третий» должны быть в `ordinals`.\n6. Ничего не пропускай и не сокращай списки словами «и т. д.» — программа видит только то, что написано.\n7. После JSON коротко перечисли, что проверить человеку, знающему язык.\n8. **Ошибки распознавания (`heard`).** Маленькая модель Vosk часто слышит название книги или слова «глава»/«стих» как другое, обычное слово языка или разбивает название на два слова (примеры из русского: «Луки» → «руки», «рука»; «Неемия» → «не имя»; «Иоанна» → «ивана»; «глава» → «голова»). Для каждой книги подумай, какие обычные слова твоего языка звучат похоже на её название (во всех формах, которые бывают в ссылках), и запиши их в `heard` этой книги. Такое слово считается книгой, **только если сразу за ним стоит число** («руки двадцать три» → Луки 23, «умыл руки» — ничего), поэтому обычные слова там не опасны; в `names` их не клади. В `heard.chapter` / `heard.verse` — слова, которые распознавание выдаёт вместо «глава»/«стих». Лишний вариант даёт лишь лишнюю карточку, пропущенный — теряет место. После JSON перечисли варианты, в которых ты меньше всего уверен.\n\n# Номера книг (canon)\n\n1 Genesis · 2 Exodus · 3 Leviticus · 4 Numbers · 5 Deuteronomy · 6 Joshua · 7 Judges · 8 Ruth · 9 1 Samuel · 10 2 Samuel · 11 1 Kings · 12 2 Kings · 13 1 Chronicles · 14 2 Chronicles · 15 Ezra · 16 Nehemiah · 17 Esther · 18 Job · 19 Psalms · 20 Proverbs · 21 Ecclesiastes · 22 Song of Songs · 23 Isaiah · 24 Jeremiah · 25 Lamentations · 26 Ezekiel · 27 Daniel · 28 Hosea · 29 Joel · 30 Amos · 31 Obadiah · 32 Jonah · 33 Micah · 34 Nahum · 35 Habakkuk · 36 Zephaniah · 37 Haggai · 38 Zechariah · 39 Malachi · 40 Matthew · 41 Mark · 42 Luke · 43 John · 44 Acts · 45 Romans · 46 1 Corinthians · 47 2 Corinthians · 48 Galatians · 49 Ephesians · 50 Philippians · 51 Colossians · 52 1 Thessalonians · 53 2 Thessalonians · 54 1 Timothy · 55 2 Timothy · 56 Titus · 57 Philemon · 58 Hebrews · 59 James · 60 1 Peter · 61 2 Peter · 62 1 John · 63 2 John · 64 3 John · 65 Jude · 66 Revelation\n\nЕсли в традиции языка 1–2 Samuel и 1–2 Kings называются «1–4 Царств», дай записи так: «1 Царств» → canon 9 (ordinal 1), «2 Царств» → 10 (ordinal 2), «3 Царств» → 11 (ordinal 3), «4 Царств» → 12 (ordinal 4).\n\n# Как программа будет понимать (проверь на этих примерах)\n\nВсе варианты ниже должны давать одно место — Иисус Навин 1:8 (canon 6, глава 1, стих 8):\n- «[книга] один восемь» — книга, потом глава и стих;\n- «один восемь [книга]» — числа до книги;\n- «[книга] глава первая стих восьмой»;\n- «первая глава восьмой стих книги [книга]» — подписи после чисел, слово «книги» — из `prefix`;\n- «глава один стих восемь из книги [книга]».\n\nБез книги — место берётся из последнего названного (пусть до этого прозвучало «Притчи 8:5»): «в этой же главе семнадцатый стих» → 20 8:17; «стих двадцать» → 20 8:20; «следующий стих» → 20 8:6; «девятая глава первый стих» → 20 9:1.\n\nИ ещё: «[Иоанн] три шестнадцать» → 43 3:16; «первое послание к коринфянам тринадцать четыре по семь» → 46 13:4–7; «псалом сто восемнадцать» → 19, глава 118.\nПрограмма понимает и такое (новых полей, кроме описанных выше, не нужно, но слова должны быть в пакете):\n- диапазон в той же фразе: «[Марка] пятнадцать двадцать один … с первого по двадцать первый» → 41 15:21 и 41 15:1–21; «первые двенадцать стихов» → стихи 1–12;\n- числа сразу после названной главы: «[Исход] девятнадцатая глава» … «десять тринадцать» → 2 19:10–13;\n- стих перед книгой, глава — из памяти: «шестнадцатый стих в евангелии от [Иоанна]» → последняя названная глава Иоанна;\n- место, разорванное паузой: «посмотрим третью главу» | «книги [Иисуса Навина]» → 6 3;\n- два контекста: основное место проповеди и последнее упомянутое мимоходом. «Второй стих» без книги даёт карточки по обоим; только что «открытое» место (глава без стиха) идёт первым 2,5 минуты, цитата с полным местом основное не перебивает.\n\nПереведи эти примеры на свой язык и убедись, что каждое слово из них есть в пакете.","et":"# Ülesanne\n\nTee **keelepakett** kirikuprogrammi multiplayerSHOW funktsiooni „Piibel hääle järgi“ jaoks.\n\nProgramm kuulab jutlustajat Vosk-kõnetuvastuse kaudu. Vosk annab **ainult väiketähtedega sõnad, ilma kirjavahemärkideta ja peaaegu alati ilma numbriteta** — arvud tulevad sõnadena („kolm“, „kakskümmend üks“). Nendest sõnadest otsib programm viidet kirjakohale: raamatu nimi + peatüki number + salmi number (mõnikord „kuni“ salm — vahemik). Pakett on sõnastik, mille abil ta mõistab selliseid viiteid vajalikus keeles.\n\n**Paketi keel: [KIRJUTA KEEL, nt „läti“]**\n\n# Mida väljastada\n\nAinult üks JSON-objekt koodiplokis ```json — ilma selgitusteta enne ja pärast (lühikesed selgitused on lubatud pärast plokki). Vorming on rangelt selline:\n\n```json\n{\n  \"format\": \"mpshow-voice-pack\",\n  \"version\": 1,\n  \"name\": \"Eesti keel\",\n  \"lang\": \"et\",\n  \"model\": { \"name\": \"Eesti\", \"url\": \"https://…/model.zip\", \"mb\": 0 },\n  \"chapter\": [\"peatükk\", \"peatüki\", \"peatükis\"],\n  \"verse\": [\"salm\", \"salmi\", \"salmis\"],\n  \"range\": [\"kuni\"],\n  \"filler\": [\"ja\", \"number\"],\n  \"prefix\": [\"raamatust\", \"evangeeliumist\"],\n  \"bookWords\": [\"raamat\", \"kiri\", \"kirjast\"],\n  \"numberJoin\": [],\n  \"same\": [\"samas\", \"selles\", \"sama\"],\n  \"next\": [\"järgmine\", \"järgmises\"],\n  \"from\": [\"alates\"],\n  \"first\": [\"esimesed\", \"esimest\"],\n  \"heard\": { \"chapter\": [], \"verse\": [] },\n  \"numbers\": { \"üks\": 1, \"kaks\": 2, \"kakskümmend\": 20, \"sada\": 100 },\n  \"ordinals\": { \"esimene\": 1, \"teine\": 2, \"kolmas\": 3 },\n  \"books\": [\n    { \"canon\": 1, \"names\": [\"moosese\", \"genesis\"], \"ordinal\": 1 },\n    { \"canon\": 42, \"names\": [\"luuka\", \"luukase\"], \"heard\": [\"luua\"] },\n    { \"canon\": 43, \"names\": [\"johannese\", \"johannes\"] },\n    { \"canon\": 62, \"names\": [\"johannese\", \"johannes\"], \"ordinal\": 1 }\n  ]\n}\n```\n\n# Väljad\n\n| Väli | Mis see on |\n|---|---|\n| `name` | paketi nimi (selles keeles) |\n| `lang` | keele kood ISO 639-1: et, uk, lv, lt, fi, pl… |\n| `model` | selle keele Vosk-mudel, kui see on olemas aadressil https://alphacephei.com/vosk/models — otselink .zip-failile (eelistatult „small“), ligikaudne suurus MB-des. **Ära mõtle linki välja**: kui pole kindel, et selline mudel on olemas, jäta väli `model` üldse kirjutamata ja ütle seda pärast JSON-it |\n| `chapter` | sõna „peatükk“ **kõigis** vormides (käänded, arv) |\n| `verse` | sõna „salm“ kõigis vormides |\n| `range` | vahemiku sõnad „kuni“, „-ni“ (salmid 3 kuni 12) |\n| `filler` | lühikesed abisõnad, mis võivad olla raamatu nime ja arvude vahel: „ja“, „number“ |\n| `prefix` | sõnad, mis on otse **raamatu nime ees**, kui arvud öeldakse enne raamatut: „raamatust“, „evangeeliumist“, „kirjast“, „prohveti“ — kõigis vormides |\n| `bookWords` | sõnad raamatu järjenumbri ja nime vahel: „(esimene) **kiri** korintlastele“, „(teine) **raamat**“ |\n| `numberJoin` | ühend liitarvu sees, kui see on eraldi sõna („ein **und** zwanzig“); muidu tühi |\n| `same` | sõnad „samas / selles / sama“, mis on sõna „peatükk“ ees ja tähendavad „praegune peatükk“ („samas peatükis 17. salm“ — programm võtab viimase kirjakoha raamatu ja peatüki) |\n| `next` | „järgmine“ sõna „salm“ ees („järgmine salm“ → viimasele järgnev salm) |\n| `from` | vahemiku alguse sõna: „**alates** esimesest salmist kuni kuuendani“ |\n| `first` | „**esimesed** kaksteist salmi“ (= salmid 1–12), kõigis vormides |\n| `heard` | kuidas kõnetuvastus **kuuleb valesti** sõnu „peatükk“ ja „salm“: `{ \"chapter\": [...], \"verse\": [...] }` — vt reegel 8 |\n| `numbers` | põhiarvsõnad → väärtus |\n| `ordinals` | järgarvsõnad (esimene, kolmas, kuueteistkümnes…) → väärtus, kõigis vormides |\n| `books` | Piibli raamatud: number `canon` 1–66 ja kõik nimevariandid; `heard` — kuidas tuvastus nime moonutab (reegel 8) |\n\n# Reeglid\n\n1. **Kõik sõnad väiketähtedega**, ilma punktide, sidekriipsude ja ülakomadeta (nagu kõnetuvastus need annab). Täpitähed — nagu keeles kirjutatakse (vene keeles „ё“ → „е“).\n2. **Sõnavormid.** Jutlustaja räägib eri käänetes: „Johannese evangeeliumis“, „Johannese kolm kuusteist“, „Jesaja raamatust“. Loetle kõik vormid, mis tegelikult kõlavad. Lõppu võib panna `*` — „sõna algab nii“: `\"korintla*\"` (tärni ees vähemalt 3 tähte; ära tee tüve nii lühikeseks, et see püüaks tavalisi sõnu).\n3. **Arvud.** Vaja on väärtusi 1 kuni 176 (kõige pikem peatükk — Psalm 119 (Sinodaaltõlkes 118) — on 176 salmi).\n   - Kui keeles on arvud **eraldi sõnad** („sada kakskümmend viis“ = sada + kakskümmend + viis), piisab, kui loetled 1–19, kümned 20–90 ja sajad 100, 200 (kõigis vormides) — programm liidab ise: ümmargusele sajale liidab väiksema arvu, ümmargusele kümnele ühelised.\n   - Kui liitarv kirjutatakse **ühe sõnana** (saksa „einundzwanzig“; eesti „kakskümmend“ on eraldi, kuid „kaksteist“ kokku), loetle **iga** kokkukirjutatud sõna 1 kuni 176 koos väärtusega.\n   - Järgarvud („esimene peatükk“, „kuueteistkümnes salm“) — välja `ordinals`, samuti kuni 176 ja kõigis käänetes, mis viitamisel kõlavad.\n4. **Raamatud.** Kõik 66 raamatut, number `canon` rangelt allpool oleva loendi järgi (protestantlik kaanon, 66 raamatut). Väljal `names` — kõik vormid ja levinud nimevariandid selles keeles (täielik, lühike, kõnekeelne), igaüks nii, nagu seda hääldatakse. Nimi võib koosneda mitmest sõnast: `\"laulude laul\"`.\n5. **Nummerdatud raamatud** (1.–2. Saamueli, 1.–2. Korintlastele jne): igaühe jaoks eraldi kirje väljaga `\"ordinal\": 1` või `2` (3 — Johannese 3. kirja jaoks) ja **ühesuguste** `names` ilma numbrita. Programm leiab ise järgarvsõna nime eest („esimene kiri korintlastele“, „2 Korintlastele“). Sama nimega numbrita raamatu jaoks (Johannese evangeelium, canon 43) — kirje **ilma** `ordinal`-ita. Järgarvsõnad „esimene/teine/kolmas“ peavad olema väljal `ordinals`.\n6. Ära jäta midagi vahele ega lühenda loendeid sõnadega „jne“ — programm näeb ainult seda, mis on kirjutatud.\n7. Pärast JSON-it loetle lühidalt, mida peaks kontrollima keelt oskav inimene.\n8. **Kõnetuvastuse vead (`heard`).** Väike Vosk-mudel kuuleb raamatu nime või sõnu „peatükk“/„salm“ sageli mõne teise, tavalise sõnana või jagab nime kaheks sõnaks (näited vene keelest: „Луки“ (Luuka) → „руки“ (käed), „рука“; „Неемия“ (Nehemja) → „не имя“; „Иоанна“ (Johannese) → „ивана“; „глава“ (peatükk) → „голова“ (pea)). Mõtle iga raamatu puhul, millised sinu keele tavalised sõnad kõlavad selle nime moodi (kõigis vormides, mis viidetes esinevad), ja kirjuta need selle raamatu väljale `heard`. Selline sõna loetakse raamatuks **ainult siis, kui kohe selle järel on arv** („руки двадцать три“ → Luuka 23, „умыл руки“ (pesi käsi) — mitte midagi), nii et tavalised sõnad on seal ohutud; väljale `names` neid ära pane. Väljadele `heard.chapter` / `heard.verse` — sõnad, mida tuvastus annab „peatüki“/„salmi“ asemel. Liigne variant annab vaid ühe liigse kaardi, puuduv kaotab kirjakoha. Pärast JSON-it loetle variandid, milles oled kõige vähem kindel.\n\n# Raamatute numbrid (canon)\n\n1 Genesis · 2 Exodus · 3 Leviticus · 4 Numbers · 5 Deuteronomy · 6 Joshua · 7 Judges · 8 Ruth · 9 1 Samuel · 10 2 Samuel · 11 1 Kings · 12 2 Kings · 13 1 Chronicles · 14 2 Chronicles · 15 Ezra · 16 Nehemiah · 17 Esther · 18 Job · 19 Psalms · 20 Proverbs · 21 Ecclesiastes · 22 Song of Songs · 23 Isaiah · 24 Jeremiah · 25 Lamentations · 26 Ezekiel · 27 Daniel · 28 Hosea · 29 Joel · 30 Amos · 31 Obadiah · 32 Jonah · 33 Micah · 34 Nahum · 35 Habakkuk · 36 Zephaniah · 37 Haggai · 38 Zechariah · 39 Malachi · 40 Matthew · 41 Mark · 42 Luke · 43 John · 44 Acts · 45 Romans · 46 1 Corinthians · 47 2 Corinthians · 48 Galatians · 49 Ephesians · 50 Philippians · 51 Colossians · 52 1 Thessalonians · 53 2 Thessalonians · 54 1 Timothy · 55 2 Timothy · 56 Titus · 57 Philemon · 58 Hebrews · 59 James · 60 1 Peter · 61 2 Peter · 62 1 John · 63 2 John · 64 3 John · 65 Jude · 66 Revelation\n\nKui keele traditsioonis nimetatakse 1.–2. Saamueli ja 1.–2. Kuningate raamatut „1.–4. Kuningriikide raamatuks“ („1–4 Царств“), anna kirjed nii: „1 Kuningriikide“ → canon 9 (ordinal 1), „2 Kuningriikide“ → 10 (ordinal 2), „3 Kuningriikide“ → 11 (ordinal 3), „4 Kuningriikide“ → 12 (ordinal 4).\n\n# Kuidas programm aru saab (kontrolli nende näidete peal)\n\nKõik allolevad variandid peavad andma sama kirjakoha — Joosua 1:8 (canon 6, peatükk 1, salm 8):\n- „[raamat] üks kaheksa“ — raamat, siis peatükk ja salm;\n- „üks kaheksa [raamat]“ — arvud enne raamatut;\n- „[raamat] peatükk esimene salm kaheksas“;\n- „esimene peatükk kaheksas salm [raamat] raamatust“ — sildid pärast arve, sõna „raamatust“ — väljalt `prefix`;\n- „peatükk üks salm kaheksa [raamat] raamatust“.\n\nIlma raamatuta võetakse kirjakoht viimati nimetatust (olgu enne kõlanud „Õpetussõnad 8:5“): „samas peatükis seitsmeteistkümnes salm“ → 20 8:17; „salm kakskümmend“ → 20 8:20; „järgmine salm“ → 20 8:6; „üheksas peatükk esimene salm“ → 20 9:1.\n\nJa veel: „[Johannes] kolm kuusteist“ → 43 3:16; „esimene kiri korintlastele kolmteist neli kuni seitse“ → 46 13:4–7; „psalm sada üheksateist“ → 19, peatükk 119.\nProgramm saab aru ka järgmisest (uusi välju peale ülaltoodute pole vaja, kuid sõnad peavad paketis olemas olema):\n- vahemik samas lauses: „[Markuse] viisteist kakskümmend üks … alates esimesest kuni kahekümne esimeseni“ → 41 15:21 ja 41 15:1–21; „esimesed kaksteist salmi“ → salmid 1–12;\n- arvud kohe pärast äsja nimetatud peatükki: „[Teine Moosese] üheksateistkümnes peatükk“ … „kümme kolmteist“ → 2 19:10–13;\n- salm enne raamatut, peatükk mälust: „kuueteistkümnes salm [Johannese] evangeeliumis“ → viimati nimetatud Johannese peatükk;\n- pausiga katkenud kirjakoht: „vaatame kolmandat peatükki“ | „[Joosua] raamatust“ → 6 3;\n- kaks konteksti: jutluse põhikoht ja viimati möödaminnes mainitud koht. „Teine salm“ ilma raamatuta annab kaardid mõlema kohta; äsja „avatud“ koht (peatükk ilma salmita) on 2,5 minutit esimene, täieliku viitega tsitaat põhikohta ei katkesta.\n\nTõlgi need näited oma keelde ja veendu, et iga sõna neist on paketis olemas."}; // @prompt — копия из «prompts/PROMPT-LANGUAGE-PACK.md» (node prompts/sync.js)

