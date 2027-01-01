/* ===== Медиапул → «Источники»: камеры, карты захвата, экраны и окна, звук, NDI =====
   Кнопка «Источники» слева под «Файлами» открывает отдельный раздел вместо файлов: слева все источники по видам,
   справа живое превью, уровень звука, «На экран», «В плейлист». Назад — кнопка «Файлы».
   Источник: { type, id, label, kind (подпись), audio?, thumb?, noAdd? (почему нельзя показать) }.
   Новый вид источника — строка в SOURCE_KINDS (как найти) и в Scene.LIVE (как открыть поток);
   в плейлист он попадает слайдом { k: 'live', src } — кнопкой или перетаскиванием строки. */

// Карты видеозахвата видны Windows как камеры — различаем по названию
const CAPTURE_RE = /capture|cam ?link|elgato|avermedia|magewell|blackmagic|decklink|hdmi|ezcap|uvc|usb video|game ?capture|захват/i;

const SOURCE_KINDS = [
  { type: 'camera', title: 'Камеры и карты захвата', icon: 'camera', find: findCameras },
  { type: 'screen', title: 'Экраны и окна компьютера', icon: 'screen', find: findScreens },
  { type: 'mic', title: 'Звук: микрофоны и входы', icon: 'mic', find: findMics },
  { type: 'system', title: 'Звук компьютера', icon: 'audio', find: async () => [{ type: 'system', id: '', label: 'Звук компьютера', kind: 'Всё, что сейчас играет в Windows', audio: true, noAdd: 'Звук компьютера — только для проверки уровня: на выводе он дал бы эхо' }] },
  { type: 'ndi', title: 'NDI в локальной сети', icon: 'web', find: findNdi },
  { type: 'cast', title: 'Экран телефона (AirPlay, Miracast)', icon: 'cast', find: () => findCast(true) },
];

// Повтор экрана с телефона/компьютера (cast.js): строка есть всегда — её можно заранее положить в плейлист,
// картинка появится, когда кто-то подключится
async function findCast(again) {
  const api = window.api;
  if (!api.castState) return [];
  const st = await api.castState(!!again); // again — искать UxPlay и «Беспроводной дисплей» заново
  const a = st.airplay;
  const m = st.miracast;
  return [
    {
      type: 'cast', id: 'airplay', label: 'AirPlay — iPhone, iPad, Mac',
      need: api.castInstall ? st.need || '' : '', // чего не хватает — ставит сама программа (airOpen)
      kind: st.installing ? 'Идёт установка…' : st.need ? 'Нужно дополнение для AirPlay' : !a.found ? 'Не установлен UxPlay' : a.error ? 'Ошибка: ' + a.error : a.ready ? `Показывает: ${a.name || 'устройство Apple'}` : a.pw ? `Ждём: «Повтор экрана» → ${st.airName || st.name}, пароль ${a.pw}` : `Ждём: «Повтор экрана» → ${st.airName || st.name}`,
      noAdd: st.need ? 'Чтобы принимать экран по AirPlay, установите дополнение: кнопка «Установить…» в «Источниках»' : a.found ? '' : st.mac ? 'Для AirPlay установите UxPlay: в Терминале brew install uxplay, затем «↻ Найти»'
        : 'Для AirPlay положите UxPlay (uxplay.exe) в папку программы → uxplay\\ и установите Bonjour от Apple, затем «↻ Найти»',
    },
    ...st.mac ? [] : [{
      type: 'cast', id: 'miracast', label: 'Miracast — Android, Windows (Win+K)',
      kind: !m.found ? 'Не включён «Беспроводной дисплей» Windows' : m.ready ? (m.name ? `Показывает: ${m.name}` : 'Показывает экран') : m.pin ? `Код для подключения: ${m.pin}`
        : m.own && !m.wait ? 'Щёлкните, чтобы начать приём' : 'Ждём: «Трансляция»/Smart View → имя этого компьютера',
      live: m.ready || m.wait, // приём включён — есть что выключить
      noAdd: m.found ? '' : 'Включите в Windows: Параметры → Система → Дополнительные компоненты → «Беспроводной дисплей», затем Параметры → Система → «Проецирование на этот компьютер» → «Доступно везде», и «↻ Найти»',
    }],
  ];
}

// Телефон подключился/отключился: островок программы (castNotice), список обновляется
if (window.api.onCastEvent) {
  window.api.onCastEvent((m) => {
    if (m.install) { airStep(m.install); return; }
    if (m.notice) { castNotice(m.notice); return; }
    if (m.on === false && castIsles[m.kind]) { castIsles[m.kind].close(); delete castIsles[m.kind]; } // отключился — «Новый источник» уже неправда
    if (!$('srcPane').hidden && !$('pool').hidden && (m.ready || m.on === false || m.state)) {
      findCast().then((list) => {
        srcFound.cast = list;
        const s = srcSel && srcSel.type === 'cast' && list.find((x) => x.id === srcSel.id);
        if (s && s.kind !== srcSel.kind) { srcSel = s; if (/^Показывает|^Код/.test(s.kind)) $('srcInfo').textContent = `${s.kind}: ${s.label}`; }
        renderSrcList();
      }, () => {});
    }
  });
}
/* ----- Окно «Подключить AirPlay»: дополнение скачивает и ставит программа (airplay-setup.js) ----- */
const AIR_STEPS = { download: 'Скачиваю…', unpack: 'Распаковываю…', service: 'Ответьте «Да» на вопрос Windows' };
let airBusy = false;

function airOpen(need) {
  if (!airBusy) {
    $('airText').textContent = need === 'service'
      ? 'Осталось установить службу Bonjour — по ней iPhone, iPad и Mac находят этот компьютер.'
      : 'Чтобы показывать экран iPhone, iPad или Mac, нужно бесплатное дополнение UxPlay. Программа скачает его (около 113 МБ) и установит сама.';
    $('airHint').textContent = 'Windows один раз попросит разрешение: на службу Bonjour и доступ из локальной сети. Подпись издателя у дополнения отсутствует, поэтому программа сверяет контрольную сумму файла.';
    $('airGo').textContent = need === 'service' ? 'Продолжить' : 'Скачать и установить';
    $('airErr').hidden = true;
  }
  if (!$('airDlg').open) $('airDlg').showModal();
}

function airStep(o) {
  $('airStep').textContent = o.step === 'download' && o.pct != null ? `Скачиваю: ${o.pct} %` : AIR_STEPS[o.step] || '';
  $('airBar').firstElementChild.style.transform = `scaleX(${o.step === 'download' ? (o.pct || 0) / 100 : 1})`;
  $('airStop').hidden = o.step !== 'download'; // дальше прерывать нечего: секунды
}

async function airInstall() {
  if (airBusy) return;
  airBusy = true;
  $('airErr').hidden = true;
  $('airRun').hidden = false;
  $('airGo').hidden = true;
  airStep({ step: 'download' });
  let r;
  try { r = await window.api.castInstall(); } catch (err) { r = { error: String(err.message || err) }; }
  airBusy = false;
  $('airRun').hidden = true;
  $('airStop').hidden = true;
  $('airGo').hidden = false;
  const list = await findCast().catch(() => null);
  if (list) { srcFound.cast = list; renderSrcList(); }
  const row = list && list.find((s) => s.id === 'airplay');
  if (srcSel && srcSel.id === 'airplay' && row) srcPick(row);
  if (r.ok) {
    $('airDlg').close();
    Notify.show({ kind: 'ok', title: 'AirPlay готов', text: `На iPhone: Пункт управления → «Повтор экрана» → ${r.name}`, id: 'airplay' });
  } else if (r.error) {
    if (row && row.need) airOpenText(row.need);
    $('airErr').textContent = r.error;
    $('airErr').hidden = false;
    if (!$('airDlg').open) Notify.show({ kind: 'error', title: 'AirPlay не установлен', text: r.error, id: 'airplay' });
  }
}
// Скачано, а служба не встала: дальше — только она
const airOpenText = (need) => { if (need === 'service') $('airGo').textContent = 'Продолжить'; };

$('airGo').addEventListener('click', airInstall);
$('airStop').addEventListener('click', () => window.api.castInstallStop());
$('airDlg').querySelector('.dlg-x').addEventListener('click', () => $('airDlg').close()); // установка идёт дальше, в конце — уведомление

/* ----- Пароль AirPlay: постоянный, пока его не сменят здесь (cast.js: setPw) ----- */
async function pwOpen() {
  const st = await window.api.castState(false).catch(() => null);
  $('airPw').value = (st && st.airplay.pw) || '';
  $('airPwOff').hidden = !$('airPw').value;
  pwCheck();
  $('airPwDlg').showModal();
  $('airPw').select();
}
// Короче четырёх знаков — не пароль
const pwCheck = () => { $('airPwOk').disabled = $('airPw').value.length < 4; };
async function pwSave(v) {
  const r = await window.api.castPw(v).catch((err) => ({ error: String(err.message || err) }));
  if (r.error) { Notify.show({ kind: 'error', title: 'Пароль AirPlay не сохранён', text: r.error, id: 'airplay' }); return; }
  $('airPwDlg').close();
  Notify.show({ kind: 'ok', title: r.pw ? `Пароль AirPlay: ${r.pw}` : 'AirPlay без пароля', text: r.later ? 'Начнёт действовать, когда закончится нынешняя трансляция' : '', id: 'airplay' });
}
if (window.api.castPw) {
  $('airPw').addEventListener('input', () => {
    const v = $('airPw').value.replace(/[^A-Za-z0-9]/g, '');
    if (v !== $('airPw').value) $('airPw').value = v;
    pwCheck();
  });
  $('airPw').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !$('airPwOk').disabled) { e.preventDefault(); pwSave($('airPw').value); } });
  $('airPwOk').addEventListener('click', () => pwSave($('airPw').value));
  $('airPwOff').addEventListener('click', () => pwSave(''));
  $('airPwDlg').querySelector('.dlg-x').addEventListener('click', () => $('airPwDlg').close());
  $('airPwSet').addEventListener('click', pwOpen);
}

// Островок о подключении: у каждого вида — свой, новый заменяет старый (код для подключения → «Новый источник»)
const castIsles = {};
function castNotice({ kind, title, text }) {
  const pin = !text; // код держим на виду, пока не подключатся
  castIsles[kind] = Notify.show({ kind: pin ? 'info' : 'ok', title, text, id: 'cast-' + kind, sticky: pin,
    actions: pin ? [] : [{ label: 'Открыть «Источники»', primary: true, run: castOpen }] });
}
function castOpen() {
  if ($('pool').hidden) togglePool();
  if ($('srcPane').hidden) setSrcMode(true);
}

let srcFound = {};   // вид → список источников (нет ключа — ещё ищем)
let srcSel = null;   // выбранный источник
let srcAsked = false;
const srcKey = (s) => s.type + ':' + s.id;

// Названия устройств Windows отдаёт только после первого разрешения — один раз коротко открываем и сразу закрываем
async function mediaDevices(kind) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
  let list = await navigator.mediaDevices.enumerateDevices();
  if (!srcAsked && list.some((d) => !d.label)) {
    srcAsked = true;
    for (const c of [{ video: true, audio: true }, { audio: true }, { video: true }]) {
      try { (await navigator.mediaDevices.getUserMedia(c)).getTracks().forEach((t) => t.stop()); break; } catch { /* такого устройства нет */ }
    }
    list = await navigator.mediaDevices.enumerateDevices();
  }
  // «По умолчанию» и «Связь» — те же устройства ещё раз
  return list.filter((d) => d.kind === kind && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
}

async function findCameras() {
  return (await mediaDevices('videoinput')).map((d, i) => ({
    type: 'camera', id: d.deviceId, label: d.label || `Камера ${i + 1}`, kind: CAPTURE_RE.test(d.label) ? 'Карта видеозахвата (USB)' : 'Веб-камера',
  }));
}

async function findMics() {
  return (await mediaDevices('audioinput')).map((d, i) => ({
    type: 'mic', id: d.deviceId, label: d.label || `Вход звука ${i + 1}`, audio: true,
    kind: /stereo mix|стерео ?микшер|line|линейн/i.test(d.label) ? 'Линейный вход' : CAPTURE_RE.test(d.label) ? 'Звук карты захвата' : 'Микрофон',
  }));
}

async function findScreens() {
  // Mac без разрешения «Запись экрана»: сами не просим, показываем строку с кнопкой
  const acc = window.api.screenAccess ? await window.api.screenAccess().catch(() => 'ok') : 'ok';
  if (acc !== 'ok') return [scrAskRow(acc)];
  const list = window.api.sourcesScreens ? (await window.api.sourcesScreens()) || [] : [];
  const screens = list.filter((s) => s.kind === 'screen');
  return list.map((s) => ({
    type: 'screen', id: s.id, label: s.kind === 'screen' ? (screens.length > 1 ? `Экран ${screens.indexOf(s) + 1}` : 'Весь экран') : s.name,
    kind: s.kind === 'screen' ? 'Экран компьютера' : 'Окно программы', thumb: s.thumb,
  }));
}

const scrAskRow = (acc) => ({
  type: 'screen', id: '', need: 'screen', restart: acc === 'restart', label: 'Запись экрана на Mac',
  kind: acc === 'restart' ? 'Включите программу в настройках Mac, потом перезапустите её' : 'Нужна, только чтобы показывать экран или окно этого Mac',
  noAdd: acc === 'restart' ? 'В настройках Mac «Запись экрана» включите multiplayerSHOW, затем нажмите «Перезапустить»' : 'Чтобы показывать экран или окно этого Mac, нажмите «Разрешить…». Для песен, Библии, видео и камеры это не нужно',
});
async function scrAsk(s) {
  if (s.restart) { window.api.perfRestart(); return; }
  await window.api.screenAccess(true).catch(() => {});
  srcFound.screen = await findScreens();
  renderSrcList();
}

// Есть NDI Tools (NDI Runtime) — ищем и показываем через них; нет — только имена из сети (mDNS)
async function findNdi() {
  const api = window.api;
  const real = api.ndiFind && Scene.LIVE.ndi ? await api.ndiFind() : null;
  if (Array.isArray(real)) {
    return real.map((s) => ({ type: 'ndi', id: s.name, label: s.name, kind: 'NDI' + (s.url ? ' · ' + s.url.split(':')[0] : ''), audio: true }));
  }
  const list = api.sourcesNdi ? (await api.sourcesNdi()) || [] : [];
  return list.map((s) => ({
    type: 'ndi', id: s.name, label: s.name, kind: 'NDI · ' + s.host,
    noAdd: 'Для показа NDI установите бесплатные NDI Tools (ndi.video) и перезапустите программу',
  }));
}

// Найти всё заново; каждый вид появляется в списке, как только найден
function srcRefresh() {
  srcFound = {};
  renderSrcList();
  for (const k of SOURCE_KINDS) {
    k.find().then((list) => list, () => []).then((list) => {
      srcFound[k.type] = list;
      if (srcSel && srcSel.type === k.type && !list.some((s) => s.id === srcSel.id)) srcPick(null);
      renderSrcList();
    });
  }
}

function renderSrcList() {
  const box = $('srcList');
  box.replaceChildren();
  for (const k of SOURCE_KINDS) {
    const list = srcFound[k.type];
    const head = Object.assign(document.createElement('div'), { className: 'src-group' });
    head.append(Icons.el(k.icon), document.createTextNode(k.title), Object.assign(document.createElement('span'), { className: 'n', textContent: list ? `· ${list.length}` : '· ищем…' }));
    box.append(head);
    if (list && !list.length) box.append(Object.assign(document.createElement('div'), { className: 'src-empty', textContent: k.type === 'ndi' ? 'Не найдено — включите выход NDI в программе-источнике и нажмите «↻ Найти»' : 'Не найдено' }));
    for (const s of list || []) box.append(srcRow(s, k.icon));
  }
}

function srcRow(s, icon) {
  const canUse = !s.noAdd && s.type !== 'system';
  const row = Object.assign(document.createElement('div'), {
    className: 'src-row' + (s.noAdd ? ' off' : '') + (s.need ? ' need' : '') + (s.need === 'screen' ? ' wide' : ''), tabIndex: 0, draggable: canUse,
    title: s.noAdd || `${s.label}\nДвойной щелчок — на экран, перетащите — в плейлист`,
  });
  row.classList.toggle('cur', !!srcSel && srcKey(srcSel) === srcKey(s));
  row.append(s.thumb ? Object.assign(document.createElement('img'), { src: s.thumb, alt: '' }) : Icons.el(icon));
  const t = Object.assign(document.createElement('div'), { className: 't' });
  t.append(Object.assign(document.createElement('b'), { textContent: s.label }), Object.assign(document.createElement('small'), { textContent: s.kind }));
  row.append(t);
  if (s.need) {
    const b = Object.assign(document.createElement('button'), { className: 'primary', textContent: s.need !== 'screen' ? 'Установить…' : s.restart ? 'Перезапустить' : 'Разрешить…', title: s.need !== 'screen' ? 'Скачать и установить дополнение для AirPlay' : s.noAdd });
    b.addEventListener('click', (e) => { e.stopPropagation(); if (s.need === 'screen') scrAsk(s); else airOpen(s.need); });
    b.addEventListener('dblclick', (e) => e.stopPropagation());
    b.addEventListener('keydown', (e) => e.stopPropagation());
    row.append(b);
  }
  row.addEventListener('click', () => srcPick(s));
  row.addEventListener('dblclick', () => srcShow(s));
  row.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!canUse) return;
    const again = () => { if (srcSel && srcKey(srcSel) === srcKey(s)) Scene.show($('srcView'), { type: 'live', src: s, fit: fitSrc(s), sound: false }); };
    showMenu(e, [
      { label: 'Предпросмотр', fn: () => srcPopup(s, e) },
      { label: 'Показать на экране', fn: () => srcShow(s) },
      { label: 'Добавить в открытый список', fn: () => srcAdd(s) },
      ...(s.type === 'mic' ? [] : ['-', fitSrcItem(e, s, again)]),
      ...(s.type === 'cast' ? CastPlayer.menuItem(s.id) : []),
      ...(s.type === 'cast' && s.id === 'airplay' && window.api.castPw ? ['-', { label: 'Пароль AirPlay…', title: 'Без пароля подключиться может любой, кто в той же сети', fn: pwOpen }] : []),
      ...(s.type === 'cast' && s.id === 'miracast' && s.live && window.api.castMiracastClose ? ['-', { label: 'Отключить Miracast', title: 'Закончить приём: телефон отключится, а компьютер пропадёт из его списка. Чтобы снова принимать экран, щёлкните эту строку', fn: () => { if (srcSel && srcKey(srcSel) === srcKey(s)) srcPick(null); window.api.castMiracastClose(); } }] : []),
    ]);
  });
  row.addEventListener('keydown', (e) => { if (e.key === 'Enter') srcShow(s); });
  // Перетащить в плейлист, библиотеку или ленту — встанет туда, куда бросили (playlist.js: dropList)
  row.addEventListener('dragstart', (e) => {
    if (!canUse) { e.preventDefault(); return; }
    e.dataTransfer.setData(SOURCE_DT, JSON.stringify({ type: s.type, id: s.id, label: s.label }));
    e.dataTransfer.setData('text/plain', s.label);
    e.dataTransfer.effectAllowed = 'copy';
    const tag = Object.assign(document.createElement('div'), { className: 'drag-tag', textContent: '● ' + s.label });
    document.body.append(tag);
    e.dataTransfer.setDragImage(tag, 12, 12);
    requestAnimationFrame(() => tag.remove());
    document.body.classList.add('bible-dragging'); // та же подсветка мест, куда можно бросить
  });
  return row;
}

/* ----- Превью выбранного: живая картинка и уровень звука ----- */

let meter = null; // { node, raf }

function srcStopPreview() {
  Scene.clear($('srcView'));
  if (meter) {
    cancelAnimationFrame(meter.raf);
    try { meter.node.disconnect(); } catch { /* уже отключён */ }
    meter = null;
  }
  Scene.liveRelease($('srcMeter'));
  $('srcMeter').hidden = true;
}

function srcPick(s) {
  srcSel = s;
  srcStopPreview();
  renderSrcList();
  $('srcShow').disabled = $('srcAdd').disabled = !s || !!s.noAdd || s.type === 'system';
  $('srcInfo').textContent = !s ? 'Выберите источник слева' : s.noAdd || `${s.kind}: ${s.label}`;
  if (!s) return;
  // Miracast: приём включается щелчком по строке (cast.js); свой приёмник не запустился — открывается «Беспроводной дисплей»
  if (s.type === 'cast' && s.id === 'miracast' && !s.noAdd && !/Показывает/.test(s.kind) && window.api.castMiracast) {
    $('srcInfo').textContent = 'Включаю приём…';
    window.api.castMiracast().then((r) => {
      if (srcSel !== s) return;
      $('srcInfo').textContent = r === 'own' ? 'Приём включён. На телефоне: «Трансляция»/Smart View, на компьютере: Win+K → имя этого компьютера'
        : r ? 'Открыт «Беспроводной дисплей» — на телефоне: «Трансляция»/Smart View → имя этого компьютера' : 'Не удалось включить приём Miracast — проверьте, что на компьютере включён Wi-Fi';
    }, () => {});
  }
  if (s.type !== 'system') Scene.show($('srcView'), { type: 'live', src: s, fit: fitSrc(s), sound: false });
  if (s.audio) startMeter(s);
}

let srcCtx = null;
const audioCtx = () => (srcCtx = srcCtx || new AudioContext());

function startMeter(s) {
  const el = $('srcMeter');
  el.hidden = false;
  el.firstElementChild.style.width = '100%';
  Scene.liveStream(s, el).then((st) => {
    if (srcSel !== s || !st.getAudioTracks().length) return;
    const ctx = audioCtx();
    ctx.resume().catch(() => {});
    const node = ctx.createMediaStreamSource(st);
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    node.connect(an);
    const buf = new Float32Array(an.fftSize);
    meter = { node, raf: 0 };
    let shown = 0;
    const tick = () => {
      an.getFloatTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v));
      // Децибелы: −60 дБ — пусто, 0 дБ — до конца; спадает плавно
      const lvl = peak > 0 ? Math.max(0, Math.min(1, (20 * Math.log10(peak) + 60) / 60)) : 0;
      shown = Math.max(lvl, shown - 0.02);
      el.firstElementChild.style.width = ((1 - shown) * 100).toFixed(1) + '%';
      meter.raf = requestAnimationFrame(tick);
    };
    tick();
  }, () => { if (srcSel === s) $('srcInfo').textContent = `«${s.label}» не открывается — проверьте подключение`; });
}

/* ----- Использовать источник: на экран или в плейлист обычным слайдом ----- */

const srcSlide = (s) => ({ id: newId(), k: 'live', src: { type: s.type, id: s.id, label: s.label }, name: s.label });

function srcShow(s) {
  if (s && s.need && s.need !== 'screen') { airOpen(s.need); return; }
  if (!s || s.noAdd || s.type === 'system') { if (s && s.noAdd) flashStatus(s.noAdd); return; }
  const slide = srcSlide(s);
  live = -1;
  bShown = null;
  plShown = null;
  const id = present(() => Slides.content(slide, styleOf('media'), { fit: fitSrc(s) }), s.label, false, undefined, mediaTr(null, slide)); // переход медиапула
  mediaTrOut(id, null, slide);
}

// Источник — отдельной презентацией в плейлист/библиотеку x (перед пунктом beforeKey или в конец)
function srcPut(s, kind, x, beforeKey) {
  if (!s || !s.type || !x) return false;
  const it = { id: newId(), type: 'pres', kind: 'media', name: s.label || 'Источник', slides: [srcSlide(s)] };
  lib.items[it.id] = it;
  putItem(kind, x, it.id, beforeKey);
  saveLib();
  renderService();
  flashStatus(`Источник «${it.name}» → «${x.name}»`);
  return true;
}

function srcAdd(s) {
  if (!s || s.noAdd) { if (s) flashStatus(s.noAdd); return; }
  const v = lib ? findView() : null;
  if (!v) { showNotice('Сначала создайте плейлист: «＋» у «Плейлистов» слева', true); return; }
  srcPut(s, lib.view.kind, v, null);
}

/* ----- Плавающее окошко «Предпросмотр» (правая кнопка по источнику в плейлисте) -----
   Одно на всю программу: повторный вызов только меняет источник. Экран и основной «Предпросмотр» не трогает. */

function srcPopup(src, e) {
  if (!src) return;
  popOpen('src:' + srcKey(src), src.label || 'Источник', { type: 'live', src, fit: fitSrc(src), sound: false }, e);
}

// То же окошко для любого содержимого (файл из медиапула); key — что показано, acts — кнопки [{ text, title, fn }]
function popOpen(key, name, content, e, acts) {
  const pop = $('srcPop');
  const stage = $('srcPopStage');
  const same = !pop.hidden && pop._key === key;
  pop._key = key;
  $('srcPopName').textContent = name;
  $('srcPopName').title = name;
  $('srcPopActs').replaceChildren(...(acts || []).map((a) => {
    const b = Object.assign(document.createElement('button'), { textContent: a.text, title: a.title || '' });
    b.addEventListener('click', a.fn);
    return b;
  }));
  if (pop.hidden) {
    // Возле мыши, но целиком в окне
    pop.hidden = false;
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const x = e && e.clientX != null ? e.clientX + 12 : (innerWidth - w) / 2;
    const y = e && e.clientY != null ? e.clientY + 12 : (innerHeight - h) / 2;
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px';
    pop.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px';
  }
  if (!same) { Scene.clear(stage); Scene.show(stage, content); }
}

function srcPopClose() {
  const pop = $('srcPop');
  if (pop.hidden) return;
  pop.hidden = true;
  pop._key = null;
  Scene.clear($('srcPopStage')); // поток закрывается, если его больше никто не показывает
}

$('srcPopX').addEventListener('click', srcPopClose);
// Щелчок мимо окошка — закрыть (но работать с плейлистом это окошко не мешает)
document.addEventListener('pointerdown', (e) => { if (!$('srcPop').hidden && !$('srcPop').contains(e.target)) srcPopClose(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') srcPopClose(); });
// Перетаскивание окошка за заголовок
$('srcPop').querySelector('.pop-head').addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return;
  const pop = $('srcPop');
  const sx = e.clientX - pop.offsetLeft;
  const sy = e.clientY - pop.offsetTop;
  const head = e.currentTarget;
  head.setPointerCapture(e.pointerId);
  const move = (ev) => {
    pop.style.left = Math.max(0, Math.min(innerWidth - 60, ev.clientX - sx)) + 'px';
    pop.style.top = Math.max(0, Math.min(innerHeight - 30, ev.clientY - sy)) + 'px';
  };
  const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); };
  head.addEventListener('pointermove', move);
  head.addEventListener('pointerup', up);
});

/* ----- Открыть и закрыть раздел ----- */

function setSrcMode(on) {
  settings.poolSrc = on;
  saveSettings();
  $('pool').classList.toggle('src-mode', on);
  $('srcPane').hidden = !on;
  // Ищем, только когда раздел виден: поиск ненадолго включает камеру, чтобы узнать названия устройств
  if (on && !$('pool').hidden) srcRefresh();
  if (!on) srcPick(null);
}

$('poolSrc').addEventListener('click', () => setSrcMode(true));
$('srcBack').addEventListener('click', () => setSrcMode(false));
$('srcClose').addEventListener('click', togglePool);
$('srcRefresh').addEventListener('click', srcRefresh);
$('srcShow').addEventListener('click', () => srcShow(srcSel));
$('srcAdd').addEventListener('click', () => srcAdd(srcSel));
// Подключили или отключили камеру, карту захвата, микрофон — список обновляется сам
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
  navigator.mediaDevices.addEventListener('devicechange', () => { if (!$('srcPane').hidden && !$('pool').hidden) srcRefresh(); });
}
// Медиапул закрыли (кнопкой или F8) — превью гасим, камера выключается
new MutationObserver(() => {
  if ($('pool').hidden) srcStopPreview();
  else if (!$('srcPane').hidden) { if (!Object.keys(srcFound).length) srcRefresh(); if (srcSel) srcPick(srcSel); }
}).observe($('pool'), { attributes: true, attributeFilter: ['hidden'] });

if (settings.poolSrc) setSrcMode(true);
