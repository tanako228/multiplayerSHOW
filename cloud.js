/* ---------- Облако: раздел «Настройки → Данные и облако» (вместе с локальной копией — tools.js) (главный процесс — cloudsrv.js, ядро — sync/) ----------
   settings.cloud (у каждого профиля своё) = { provider: 'gdrive' | 'folder', dir, parts, auto, on }
     on — синхронизация уже была хоть раз (дальше можно автоматически).
   Вручную — две кнопки: «Отправить в облако» (mode 'send') и «Скачать из облака» ('get'); ни одна ничего здесь не удаляет,
   а всё, что «Скачать» заменило, откладывается — «Вернуть как было» (cloud:kept / cloud:restore).
   Автоматически (галочка, работает после первой отправки или скачивания): при запуске — полная синхронизация (пришло новое → окно обновляется, как при восстановлении),
   во время работы раз в 5 минут и при закрытии / смене профиля — «только отправить» (окно не трогается).
   Пришедшие библиотеки и файлы пишет главный процесс; настройки и записи localStorage — это окно, потом перезагрузка.
   Части — те же, что у репозитория (REPO_NAMES, tools.js); по умолчанию без экранов, мониторов, раскладки, папок медиапула и
   «Настроек программы»: у каждого компьютера свои мониторы, звук и папки. */

const CLOUD_DEF_PARTS = ['library', 'files', 'themes', 'macros', 'bibles', 'bibleSet', 'bookmarks', 'keys', 'presets', 'ink', 'lists'];
if (!settings.cloud || typeof settings.cloud !== 'object') settings.cloud = { provider: 'gdrive', dir: '', parts: CLOUD_DEF_PARTS.slice(), auto: true, on: false };
if (!Array.isArray(settings.cloud.parts)) settings.cloud.parts = CLOUD_DEF_PARTS.slice();
const cloud = () => settings.cloud;

let clSt = null;       // ответ cloud:state
let clBusy = false;
let clWarned = false;  // об ошибке автоматической синхронизации говорим один раз
let clShrunk = false; // о внезапно опустевшей библиотеке уже сказали
let clProg = null;     // ход: { step, i, n }

const clReady = () => !!clSt && (cloud().provider === 'folder' ? clSt.folder.exists : clSt.google.signedIn);
const clVisible = () => $('setDialog').open && !document.querySelector('.set-sec[data-sec="data"]').hidden;

function clSummary(s) {
  if (!s) return '';
  const p = [];
  if (s.pushed) p.push(`отправлено ${s.pushed}`);
  if (s.pulled) p.push(`получено ${s.pulled}`);
  if (s.deleted) p.push(`удалено ${s.deleted}`);
  if (s.conflicts) p.push(`одновременных правок ${s.conflicts}`);
  if (s.pending) p.push(`ждут следующего раза ${s.pending}`);
  if (s.skipped) p.push(`слишком больших файлов ${s.skipped}`);
  if (s.errors && s.errors.length) p.push(`ошибок ${s.errors.length}`);
  if (s.aborted) return p.length ? 'остановлено · ' + p.join(' · ') : 'остановлено';
  return p.length ? p.join(' · ') : 'всё уже одинаково';
}

async function renderCloud() {
  try { clSt = await window.api.cloudState(cloud()); } catch { clSt = null; }
  clPaint();
  dataPartsPaint();
  clUndoPaint();
}

// «Вернуть как было»: папки с отложенными версиями (самая новая — первой)
const clStampDate = (st) => new Date(Date.parse(String(st).replace(/^(\d+-\d+-\d+)-(\d+)-(\d+)-(\d+)$/, '$1T$2:$3:$4Z')) || 0);
async function clUndoPaint() {
  let list = [];
  try { list = await window.api.cloudKept(); } catch { list = []; }
  const sel = $('clUndoPick');
  const was = sel.value;
  sel.replaceChildren(...list.slice(0, 30).map((x) => Object.assign(document.createElement('option'), {
    value: x.stamp,
    textContent: `${clStampDate(x.stamp).toLocaleString(I18n.loc)} — ${x.items ? `песен и презентаций: ${x.items}, всего: ${x.n}` : `всего: ${x.n}`}`,
  })));
  if (list.some((x) => x.stamp === was)) sel.value = was;
  $('clUndoBox').hidden = !list.length;
}

// «Что сохранять»: строка на часть данных, галочки «Облако» и «Копия» (settings.cloud.parts / settings.repo.parts)
function dataPartsPaint() {
  const box = $('dataParts');
  if (!box) return;
  const cell = (cls, text) => Object.assign(document.createElement('div'), { className: cls, textContent: text || '' });
  const kids = [cell('dp-h', 'Данные'), cell('dp-h dp-c', 'Облако'), cell('dp-h dp-c', 'Копия')];
  for (const [id, name, note] of REPO_NAMES) {
    const row = [cell('dp-n')];
    // пояснение — на самой надписи (на широкой ячейке подсказка не показывается)
    row[0].append(Object.assign(document.createElement('span'), { textContent: name, title: note || '' }));
    for (const [get, set] of [[() => cloud().parts, (v) => { cloud().parts = v; }], [() => repo().parts, (v) => { repo().parts = v; }]]) {
      const cb = Object.assign(document.createElement('input'), { type: 'checkbox', checked: get().includes(id) });
      cb.addEventListener('change', () => {
        const now = get().filter((x) => x !== id);
        if (cb.checked) now.push(id);
        set(REPO_ALL.filter((x) => now.includes(x)));
        saveSettings();
      });
      const c = cell('dp-c');
      c.append(cb);
      row.push(c);
    }
    // подсветка строки целиком
    for (const el of row) {
      el.addEventListener('pointerenter', () => row.forEach((x) => x.classList.add('dp-hov')));
      el.addEventListener('pointerleave', () => row.forEach((x) => x.classList.remove('dp-hov')));
    }
    kids.push(...row);
  }
  box.replaceChildren(...kids);
}

function clPaint() {
  const c = cloud();
  const s = clSt;
  if (!s) return;
  $('clPlace').value = c.provider;
  $('clGoogle').hidden = c.provider !== 'gdrive';
  $('clFolder').hidden = c.provider !== 'folder';
  const g = s.google;
  // Под каким аккаунтом вход — у каждого профиля свой
  const acc = g.signedIn ? g.account : null;
  $('clAcct').hidden = !g.signedIn;
  $('clAcctMail').textContent = acc ? acc.email : 'Аккаунт Google';
  $('clAcctAv').textContent = ((acc && (acc.name || acc.email)) || 'G').trim().charAt(0).toUpperCase();
  $('clAcctWho').textContent = acc && acc.name ? `${acc.name} · профиль «${s.profile}»` : `Профиль «${s.profile}»`;
  $('clGoogleState').textContent = !g.configured
    ? 'В этой сборке программы нет пропуска Google — можно синхронизироваться через папку.'
    : g.signedIn ? 'Синхронизация этого профиля идёт только с этим аккаунтом. У других профилей — свой вход и свои данные.'
      : `Откроется браузер — войдите в аккаунт Google для профиля «${s.profile}». У каждого профиля — свой аккаунт и свои данные.`;
  $('clSignIn').hidden = !g.configured || g.signedIn;
  $('clSignOut').hidden = !g.signedIn;
  $('clDir').textContent = s.folder.dir ? s.folder.dir + (s.folder.exists ? '' : ' — папка не найдена') : 'Папка не выбрана';
  $('clDevOwn').textContent = g.own ? 'Сейчас используется свой пропуск (вписан здесь).' : g.configured ? 'Сейчас используется пропуск, вшитый в программу.' : '';
  $('clDevClear').hidden = !g.own;

  const st = $('clState');
  const ready = clReady();
  st.classList.toggle('off', !ready);
  if (clBusy) st.textContent = 'Синхронизация…' + (clProg && clProg.n ? ` ${Math.min(clProg.i + 1, clProg.n)} из ${clProg.n}` : '');
  else if (!ready) st.textContent = c.provider === 'folder' ? 'Выберите папку.' : g.configured ? 'Войдите в Google, чтобы начать.' : 'Google Диск в этой сборке недоступен — выберите «Папка».';
  else if (s.last) st.textContent = `Последняя синхронизация: ${new Date(s.last.date).toLocaleString(I18n.loc)}${s.last.pushOnly ? ' (только отправка)' : ''} — ${clSummary(s.last)}.`;
  else st.textContent = 'Ещё не синхронизировалось. Нажмите «Отправить в облако» или «Скачать из облака».';
  $('clName').textContent = `Этот компьютер в облаке называется: ${s.device}`;
  $('clSend').disabled = !ready || clBusy;
  $('clGet').disabled = !ready || clBusy;
  $('clStop').hidden = !clBusy;
  $('clAuto').checked = !!c.auto;
  $('clAuto').disabled = !ready;
  dataBothPaint();
}

// Строка вверху раздела: облако и локальная копия вместе
function dataBothPaint() {
  const el = $('dataBoth');
  if (!el) return;
  const c = cloud();
  const s = clSt;
  const cl = !s ? '…' : !clReady() ? 'не подключено'
    : (c.provider === 'folder' ? 'папка' : 'Google Диск') + (s.last ? ', ' + new Date(s.last.date).toLocaleString(I18n.loc) : ', ещё не было') + (c.on && c.auto ? ', автоматически' : '');
  const r = repo();
  const rp = !r.dir ? 'не подключена' : r.hold ? 'ждёт решения' : (repoLast && repoLast.date ? new Date(repoLast.date).toLocaleString(I18n.loc) : 'ещё не сохранялась') + (r.auto ? ', автоматически' : '');
  el.textContent = `Облако: ${cl} · Резервная копия: ${rp}`;
  el.classList.toggle('off', !clReady() && !r.dir);
}

/* Синхронизировать. manual — по кнопке (всё сообщать); mode: 'send' | 'get' — кнопки; иначе в обе стороны (автоматически);
   pushOnly — только отправить */
async function cloudRun({ manual = false, pushOnly = false, mode, saved = false, force = false } = {}) {
  const c = cloud();
  if (clBusy) return null;
  let again = false;
  clBusy = true;
  clProg = null;
  if (clVisible()) clPaint();
  try {
    // Свежая библиотека — на диск: главный процесс берёт данные оттуда
    // (saved — только что сохранили сами: закрытие и смена профиля, repoFinal; второй раз не пишем)
    if (typeof lib !== 'undefined' && lib) {
      const pend = typeof saveTimer !== 'undefined' && saveTimer;
      if (pend) flushLib();
      if (pend || !saved) await window.api.libSave(lib).catch(() => {});
    }
    const res = await window.api.cloudSync({ cfg: c, ls: lsSnapshot(), parts: c.parts, pushOnly, mode, force });
    if (res && res.needChoice) { // автоматически с этим облаком ещё ни разу: сами ничего не берём и не отдаём
      showNotice('Облако: в нём уже есть данные. Откройте «Настройки → Данные и облако» и нажмите «Отправить в облако» или «Скачать из облака».', true);
      return res;
    }
    if (res && res.shrink) { // библиотека внезапно опустела — облако не тронуто (sync/shrink.js)
      const t = shrinkText(res.shrink);
      if (manual) again = await askYes('В программе намного меньше данных, чем было при прошлой синхронизации. ' + t + '\n\nОтправить? Пропавшее удалится и из облака. Чтобы вернуть его, нажмите «Отмена», затем «Скачать из облака».', 'Отправить', true);
      else if (!clShrunk) showNotice('Облако не изменено: в программе внезапно стало намного меньше данных. ' + t + ' Вернуть — «Скачать из облака», удалили сами — «Отправить в облако».', true);
      clShrunk = true;
      return res;
    }
    clShrunk = false;
    if (!res || !res.ok) {
      if (res && (res.skipped || res.busy)) return res;
      if (manual || !clWarned) {
        clWarned = true;
        showNotice('Облако: ' + (res && res.error ? res.error : 'не удалось синхронизировать'), true);
      }
      return res;
    }
    clWarned = false;
    if (res.idle) return res; // отправлять было нечего
    if (res.aborted) { if (manual) flashStatus('Облако: ' + clSummary(res.sum || { aborted: true })); return res; }
    if (!pushOnly && !c.on) { c.on = true; saveSettings(); }
    if (!pushOnly && res.out && res.out.changed) { clApply(res); return res; }
    if (manual) flashStatus('Облако: ' + clSummary(res.sum));
    return res;
  } catch (err) {
    if (manual) showNotice('Облако: ' + String(err && err.message || err), true);
    return null;
  } finally {
    clBusy = false;
    if (again) cloudRun({ manual, mode, force: true });
    else if (clVisible()) renderCloud();
  }
}

// Пришло новое: настройки и записи localStorage — сюда, затем окно собирается заново (как после восстановления)
function clApply(res, msg) {
  const o = res.out;
  clearTimeout(saveTimer); // старая библиотека из памяти не должна перезаписать пришедшую
  saveTimer = 0;
  if (typeof repoClosing !== 'undefined') repoClosing = true;
  const keep = { cloud: settings.cloud, repo: settings.repo };
  Object.assign(settings, o.set || {});
  for (const k of o.dropSet || []) delete settings[k];
  Object.assign(settings, keep);
  saveSettings();
  try {
    for (const [k, v] of Object.entries(o.ls || {})) if (k.startsWith('cp.') && k !== 'cp.settings') localStorage.setItem(k, v);
    for (const k of o.dropLs || []) if (k.startsWith('cp.') && k !== 'cp.settings') localStorage.removeItem(k);
  } catch { /* не страшно */ }
  try { sessionStorage.setItem('cp-cloud-msg', msg || 'Облако: ' + clSummary(res.sum) + ' — окно обновлено'); } catch { /* не страшно */ }
  location.reload();
}

/* Закрытие программы и смена профиля. Идущую синхронизацию не ждём, а останавливаем (сделанное сохранено записью хода,
   остальное — в следующий раз). Потом отправить последнее: ничего не менялось — облако даже не спрашивается (мгновенно);
   иначе не дольше limitMs, затем тоже остановить. */
async function cloudFinal(limitMs = 6000) {
  const c = cloud();
  if (clBusy) {
    await window.api.cloudAbort().catch(() => {});
    for (let i = 0; clBusy && i < 15; i++) await new Promise((r) => setTimeout(r, 100));
  }
  if (!c.on || !c.auto || clBusy) return;
  let tm = 0;
  const lim = new Promise((r) => { tm = setTimeout(() => { window.api.cloudAbort().catch(() => {}).finally(r); }, limitMs); });
  await Promise.race([cloudRun({ pushOnly: true, saved: true }), lim]);
  clearTimeout(tm);
}

window.api.onCloudProgress((p) => { clProg = p; if (clVisible() && clBusy) clPaint(); });

// Другое место — первая синхронизация с ним вручную (с вопросом, что взять)
$('clPlace').addEventListener('change', () => { cloud().provider = $('clPlace').value; cloud().on = false; saveSettings(); renderCloud(); });
$('clSignIn').addEventListener('click', async () => {
  $('clSignIn').disabled = true;
  $('clGoogleState').textContent = 'Войдите в аккаунт Google в браузере и разрешите доступ, потом вернитесь сюда.';
  const r = await window.api.cloudSignIn(cloud());
  $('clSignIn').disabled = false;
  clSt = r.state;
  clPaint();
  if (!r.ok) showNotice('Google: ' + (r.error || 'вход не удался'), true);
  else flashStatus('Вход в Google выполнен');
});
$('clSignOut').addEventListener('click', async () => {
  if (!(await askYes('Выйти из аккаунта Google? Данные в облаке и на этом компьютере останутся, синхронизация остановится.', 'Выйти'))) return;
  clSt = await window.api.cloudSignOut(cloud());
  cloud().on = false;
  saveSettings();
  clPaint();
});
$('clPickDir').addEventListener('click', async () => {
  const dir = await window.api.cloudPickDir();
  if (!dir) return;
  cloud().dir = dir;
  cloud().on = false;
  saveSettings();
  renderCloud();
});
$('clSend').addEventListener('click', () => cloudRun({ manual: true, mode: 'send' }));
$('clGet').addEventListener('click', () => cloudRun({ manual: true, mode: 'get' }));
$('clStop').addEventListener('click', () => { $('clStop').disabled = true; window.api.cloudAbort().catch(() => {}).finally(() => { $('clStop').disabled = false; }); });
$('clUndo').addEventListener('click', async () => {
  const stamp = $('clUndoPick').value;
  if (!stamp || clBusy) return;
  const when = clStampDate(stamp).toLocaleString(I18n.loc);
  if (!(await askYes(`Вернуть данные этого профиля, какими они были до ${when}? Нынешние версии тех же вещей отложатся — этот возврат тоже можно будет отменить.`, 'Вернуть'))) return;
  clBusy = true;
  try {
    if (typeof saveTimer !== 'undefined' && saveTimer) flushLib();
    if (typeof lib !== 'undefined' && lib) await window.api.libSave(lib).catch(() => {});
    const r = await window.api.cloudRestore({ stamp, ls: lsSnapshot() });
    if (!r || !r.ok) { showNotice('Не удалось вернуть: ' + (r && (r.error || (r.busy && 'идёт синхронизация')) || 'ошибка'), true); return; }
    clApply(r, `Возвращено: ${r.n} — окно обновлено`);
  } finally { clBusy = false; }
});
$('clAuto').addEventListener('change', () => { cloud().auto = $('clAuto').checked; saveSettings(); });
$('clConflicts').addEventListener('click', () => window.api.cloudConflicts());
$('partsAll').addEventListener('click', () => { cloud().parts = REPO_ALL.filter((x) => x !== 'monitors' || cloud().parts.includes(x)); repo().parts = REPO_ALL.slice(); saveSettings(); dataPartsPaint(); });
$('partsDefault').addEventListener('click', () => { cloud().parts = CLOUD_DEF_PARTS.slice(); repo().parts = REPO_ALL.slice(); saveSettings(); dataPartsPaint(); });
$('clDevSave').addEventListener('click', async () => {
  const r = await window.api.cloudClient({ cfg: cloud(), clientId: $('clDevId').value, clientSecret: $('clDevSecret').value });
  if (!r.ok) { showNotice(r.error, true); return; }
  $('clDevId').value = ''; $('clDevSecret').value = '';
  clSt = r.state; clPaint();
  flashStatus('Пропуск Google сохранён');
});
$('clDevClear').addEventListener('click', async () => {
  const r = await window.api.cloudClient({ cfg: cloud(), clientId: '' });
  clSt = r.state; clPaint();
});

// После перезагрузки из-за пришедших данных — сказать, что было
try {
  const m = sessionStorage.getItem('cp-cloud-msg');
  if (m) { sessionStorage.removeItem('cp-cloud-msg'); setTimeout(() => flashStatus(m), 1500); }
} catch { /* не страшно */ }

// Автоматически: при запуске программы (один раз за запуск окна — не после своей же перезагрузки) и раз в 5 минут
(function cloudAuto() {
  const c = cloud();
  let boot = false;
  const key = 'cp-cloud-boot-' + (localStorage.getItem('cp.profile') || 'main'); // открыли другой профиль — у него своё облако
  try { boot = !sessionStorage.getItem(key); sessionStorage.setItem(key, '1'); } catch { boot = false; }
  if (boot && c.on && c.auto) setTimeout(() => cloudRun({}), 4000);
  setInterval(() => { const x = cloud(); if (x.on && x.auto && !clBusy) cloudRun({ pushOnly: true }); }, 5 * 60 * 1000);
})();
