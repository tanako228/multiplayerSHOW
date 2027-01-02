const { app, BrowserWindow, ipcMain, dialog, screen, nativeImage, clipboard, shell, desktopCapturer, powerMonitor, safeStorage, protocol, net, session, Menu } = require('electron');
// Удалённый режим (workplace.js): подмена ipcMain — до первого обработчика, иначе его вызовы не уйдут на компьютер A
const wp = require('./workplace');
const libmerge = require('./libmerge'); // удалённый режим: правки двух окон оператора в одну библиотеку
wp.hook(ipcMain);
const dgram = require('dgram');
const ndi = require('./ndi');
const cast = require('./cast');
const team = require('./teamsrv');
const sysmedia = require('./sysmedia'); // музыка других программ: YouTube, Spotify…
const sysvol = require('./sysvol'); // громкость Windows (кнопки громкости планшета)
const tab = require('./tabsrv'); // приложение для планшета: окно программы по сети (tab/, /tab/…)
const deck = require('./decksrv'); // пульт кнопок для планшета: страница /deck/
const ctl = require('./ctlsrv'); // внешние устройства: API /ctl/… для Stream Deck (Companion), пультов, своих программ
const tpb = require('./tpbridge'); // Touch Portal: программа подключается к нему сама как плагин
const unzip = require('./unzip'); // архивы: Библии, модели голоса, PPTX
const voice = require('./voicesrv'); // Библия по голосу: модели Vosk и окно распознавания
voice.early(); // свой протокол mpsvoice: — до app.ready
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const zlib = require('zlib');
const { execFile } = require('child_process');
const http = require('http');
const os = require('os');
const { PC_FIELDS, PC_SET, stripPc, pickPc, keepPc } = require('./sync/pcpart.js');
const { joinHist } = require('./sync/songdays.js');
const { pathToFileURL, fileURLToPath } = require('url');

const EXT = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'],
  video: ['mp4', 'webm', 'mov', 'm4v', 'ogv'],
  audio: ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus'],
  html: ['html', 'htm'], // страница — объект слайда (scene.js: buildHtml)
  presentation: ['pptx', 'ppt', 'ppsx', 'pps', 'odp', 'pdf'], // pdf — страницы становятся слайдами (pdfSlides)
};
const ALL_EXT = Object.values(EXT).flat();

// Язык окон выбора файлов: окно оператора сообщает язык (I18n → api.setLang), заголовки и фильтры
// переводим тем же словарём lang.js, что и интерфейс (i18n.js грузим без окна, нужна только функция t)
let uiT = (s) => s;
let uiLangNow = 'ru'; // язык интерфейса — им же говорит страница пульта для телефона (phone.html)
ipcMain.on('ui:lang', (_e, lang) => {
  uiLangNow = ['ru', 'en', 'et'].includes(lang) ? lang : 'ru';
  try {
    const vm = require('vm');
    const ctx = { localStorage: { getItem: () => lang, setItem() {} }, document: { readyState: 'loading', addEventListener() {} }, MutationObserver: function () { this.observe = () => {}; }, queueMicrotask() {}, CustomEvent: function () {} };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'i18n.js'), 'utf8') + ';this.I18n = I18n;', ctx);
    if (lang !== 'ru') vm.runInContext(fs.readFileSync(path.join(__dirname, 'lang.js'), 'utf8'), ctx);
    uiT = (s) => (typeof s === 'string' ? ctx.I18n.t(s) : s);
  } catch { uiT = (s) => s; }
});
const trDlg = (o) => {
  if (!o || typeof o !== 'object') return o;
  const r = { ...o };
  for (const k of ['title', 'buttonLabel', 'message', 'detail']) if (o[k]) r[k] = uiT(o[k]);
  if (Array.isArray(o.filters)) r.filters = o.filters.map((f) => ({ ...f, name: uiT(f.name) }));
  if (Array.isArray(o.buttons)) r.buttons = o.buttons.map(uiT);
  return r;
};
// Последняя папка в окнах «Открыть»/«Сохранить». С Electron 43 Windows её больше не запоминает сама
// (окно открывалось бы в «Загрузках») — помним сами, в файле lastdir.json рядом с настройками.
const lastDirFile = () => path.join(app.getPath('userData'), 'lastdir.json');
let lastDir = null;
const getLastDir = () => {
  if (lastDir === null) { try { lastDir = String(JSON.parse(fs.readFileSync(lastDirFile(), 'utf8')).dir || ''); } catch { lastDir = ''; } }
  return lastDir && fs.existsSync(lastDir) ? lastDir : '';
};
const setLastDir = (p, isDir) => {
  if (!p || typeof p !== 'string') return;
  const d = isDir ? p : path.dirname(p);
  if (!d || d === lastDir) return;
  lastDir = d;
  fs.promises.writeFile(lastDirFile(), JSON.stringify({ dir: d })).catch(() => {});
};
const withLastDir = (o) => {
  const dir = getLastDir();
  if (!dir || !o || typeof o !== 'object') return o;
  if (!o.defaultPath) return { ...o, defaultPath: dir };
  if (!path.isAbsolute(o.defaultPath)) return { ...o, defaultPath: path.join(dir, o.defaultPath) }; // «имя.png» → в последнюю папку
  return o;
};
const rememberDir = (k, o, res) => {
  if (!res || res.canceled) return;
  const pick = k === 'showSaveDialog' ? res.filePath : res.filePaths && res.filePaths[0];
  const isDir = k === 'showOpenDialog' && o && Array.isArray(o.properties) && o.properties.includes('openDirectory');
  // Папку выбирают ради неё самой — запоминаем её родителя, чтобы в следующий раз было видно соседние
  if (pick) setLastDir(isDir ? path.dirname(pick) : pick, isDir);
};
for (const k of ['showOpenDialog', 'showSaveDialog', 'showMessageBox']) {
  try {
    const f = dialog[k].bind(dialog);
    dialog[k] = (w, o) => {
      // Этим компьютером управляют с другого (workplace.js): окно выбора здесь никто не увидит — его показывает
      // управляющий компьютер своим окном обзора папок ЭТОГО компьютера (wpbrowse.js), ответ — как у Electron
      // (только если окно открыто по просьбе компьютера B — своё окно оператора A спрашивает здесь)
      if (wp.fromPeer()) return wp.remoteDialog(k, o === undefined ? w : o);
      if (k === 'showMessageBox') return o === undefined ? f(trDlg(w)) : f(w, trDlg(o));
      const opts = withLastDir(trDlg(o === undefined ? w : o));
      const p = o === undefined ? f(opts) : f(w, opts);
      return Promise.resolve(p).then((res) => { try { rememberDir(k, opts, res); } catch { /* не страшно */ } return res; });
    };
  } catch { /* не вышло — окна останутся по-русски */ }
}

// Программа называется multiplayerSHOW. Данные — в %APPDATA%\MP Show (раньше %APPDATA%\church-presenter):
// datadir.js при первом запуске переносит старую папку, переписывает в ней пути и оставляет ссылку со старого имени
const APP_NAME = 'multiplayerSHOW';
const APP_ICON = path.join(__dirname, 'brand', 'icon.ico'); // значок окна и панели задач
const SHORT_NAME = 'MP Show'; // короткое имя — заголовок окна и подпись в панели задач Windows
// Имя программы для Windows (AppUserModelID) — строго как build.appId в package.json: под ним установщик
// создаёт ярлыки в «Пуске» и на рабочем столе. Было другое ('multiplayerSHOW.app') — Windows считала окно
// чужим для ярлыков: закреплённая кнопка жила отдельно и ломалась после обновления (см. fixShortcuts).
// При запуске через npm start — своё имя, чтобы не смешиваться с установленной программой.
const APP_ID = app.isPackaged ? 'org.multiplayershow.app' : 'org.multiplayershow.dev';
app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);
// MPS_USER_DATA — другая папка данных (проверки: второй «компьютер» на этом же ПК, не трогая настоящие данные)
const dataDir = process.env.MPS_USER_DATA ? { dir: path.resolve(process.env.MPS_USER_DATA) } : require('./datadir').resolve(process.env.MPS_APPDATA || app.getPath('appData')); // MPS_APPDATA — проверка переноса на копии
app.setPath('userData', dataDir.dir);
// Производительность (perf.js): ключи Chromium — до окон (какая видеокарта рисует); режим — из perf.json
const perf = require('./perf');
perf.early(app, app.getPath('userData'));

// Профили (profiles.js): у каждого свои библиотеки, плейлисты и настройки окна, часть данных может быть общей.
// Переключение — окно оператора перезагружается с другим профилем, программа и окна показа работают дальше
const profiles = require('./profiles.js').store(app.getPath('userData'));
let profSwitching = false; // от команды переключения до загрузки окна с новым профилем: старое окно ничего не пишет

// Окно, закрытое другим окном целиком (заставка, окно показа), Chromium считает спрятанным и перестаёт рисовать;
// когда его открывают, программа секунду рисуется заново — был чёрный экран после заставки. Не отключать обратно
// WebRtcHideLocalIpsWithMdns: трансляция экрана на планшет (opcast.js) — в локальной сети свой IP, а не имя .local
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,WebRtcHideLocalIpsWithMdns');

// Только одна копия программы: две копии делят одно хранилище настроек (localStorage),
// и Chromium может его стереть — пропадали папки медиапула и другие настройки.
// Второй запуск просто показывает уже открытое окно.
if (!app.requestSingleInstanceLock()) app.exit(0);
let closingHidden = false; // «Закрыть» нажато, окна скрыты, идёт последнее сохранение (app:closing)
let relaunchAfter = false; // в это время программу запустили снова — открыть её после выхода
let updWillInstall = () => false; // после выхода ставится обновление (задаётся в блоке обновлений)
let updCancel = () => {};         // не ставить скачанное обновление при выходе (перед «Удалить все данные»)
app.on('second-instance', () => {
  if (!control || control.isDestroyed()) return;
  if (closingHidden) { relaunchAfter = true; return; }
  if (control.isMinimized()) control.restore();
  control.show();
  control.focus();
});

// Запасная копия настроек окна оператора (все записи localStorage «cp.*») — файл settings-backup.json.
// Если хранилище настроек пропало, preload.js при запуске возвращает всё из этого файла.
const lsBackupFile = () => profiles.lsFile(); // своя у каждого профиля
/* Последний показанный слайд { view, key, sid } — last-shown.json. Обычное закрытие и перезагрузка окна файл убирают
   (окно шлёт null), поэтому при запуске он есть только после сбоя (session.js). Пишем сразу и синхронно: файл крошечный */
const lastShownFile = () => path.join(app.getPath('userData'), 'last-shown.json');
ipcMain.on('app:lastShown', (_e, x) => {
  try { if (x) fs.writeFileSync(lastShownFile(), JSON.stringify(x)); else fs.rmSync(lastShownFile(), { force: true }); } catch { /* не страшно */ }
});
ipcMain.on('app:lastShownGet', (e) => {
  try { e.returnValue = JSON.parse(fs.readFileSync(lastShownFile(), 'utf8')); } catch { e.returnValue = null; }
});

ipcMain.on('ls:backup', (e, data) => {
  if (profSwitching) { e.returnValue = true; return; } // уходящее окно — это настройки старого профиля
  // Окно работает с данными другого компьютера (workplace.js) — копия настроек в его файл, не в свой
  if (wp.isClient()) { if (data && typeof data === 'object' && data['cp.settings']) wp.sendLs(data); e.returnValue = true; return; }
  try {
    if (!data || typeof data !== 'object' || !data['cp.settings']) return; // пустое не пишем — не затереть копию
    const f = lsBackupFile();
    fs.writeFileSync(f + '.tmp', JSON.stringify(data));
    fs.renameSync(f + '.tmp', f);
  } catch { /* не страшно — запишем в следующий раз */ }
  e.returnValue = true; // для sendSync при закрытии окна
});
ipcMain.on('ls:restore', (e) => {
  if (wp.isClient()) { e.returnValue = wp.clientLs(); return; } // снимок настроек окна компьютера A
  try { e.returnValue = JSON.parse(fs.readFileSync(lsBackupFile(), 'utf8')); } catch { e.returnValue = null; }
});
// Окно оператора загружается (preload.js): какой профиль открыт. С этого момента окно снова пишет
// Удалённый режим: у окна, управляющего компьютером A, — «профиль» wp:<имя A> (preload.js отдаёт свои настройки в
// свой файл и берёт снимок A, как при смене профиля). fresh — окно A вернулось после чужого управления: его
// localStorage устарел, настройки брать из файла (туда писал управлявший компьютер)
// Папку данных только что перенесли (datadir.js): в localStorage окна старые пути — взять настройки из файла
let wpFresh = !!dataDir.migrated;
ipcMain.on('profile:boot', (e) => {
  profSwitching = false;
  const fresh = wpFresh;
  wpFresh = false;
  e.returnValue = wp.isClient() ? { id: 'wp:' + wp.clientName(), remote: wp.clientName() } : { id: profiles.active(), fresh };
});
// Настройки окна, оставшиеся от другого профиля (переключили — а окно не успело записать) — в его файл
ipcMain.on('ls:backupFor', (e, { id, data } = {}) => {
  try {
    if (data && typeof data === 'object' && data['cp.settings'] && profiles.state().list.some((p) => p.id === id)) {
      const f = profiles.lsFile(id);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f + '.tmp', JSON.stringify(data));
      fs.renameSync(f + '.tmp', f);
    }
  } catch { /* не страшно */ }
  e.returnValue = true;
});

let control = null;      // окно оператора
let controlSend0 = () => {}; // событие окну оператора в обход пересылки (createControl)
let current = {};        // что сейчас на экране: слой → содержимое сцены (Media Layers)
let currentLayers = null; // слои: [{ id, hidden, opacity, volume }] снизу вверх
let currentInk = null;   // рисунок поверх слайда
let currentView = null;  // крупный план { x, y, z } (Быстрая анимация)
let editor = null;       // окно редактора
let outputSettings = { resW: 0, resH: 0 };
let screensCfg = null;   // экраны и применённые сцены (из окна оператора, screens.js)
let screenStage = null;  // текущий и следующий слайд — для элементов сцен
const screenWins = new Map(); // ключ выхода → { win, screen, kind, ndi? } — окна экранов и сцен

const webPreferences = {
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  autoplayPolicy: 'no-user-gesture-required',
};

// Невидимое окно (offscreen): с Electron 42 масштаб по умолчанию 1, раньше был масштаб главного монитора.
// Размеры этих окон рассчитаны на старое поведение (NDI: окно W/масштаб, кадр ≈ W), поэтому масштаб задаём сами.
const offscreenPrefs = () => ({ ...webPreferences, offscreen: { deviceScaleFactor: screen.getPrimaryDisplay().scaleFactor || 1 } });

/* ---------- Клавиатура не должна «отваливаться» ----------
   Windows + Electron: после системного окна (выбор цвета, файла, вопрос), после заставки или закрытого окна
   бывало — в поле мигает курсор, а буквы не вводятся, помогал только перезапуск. Страница считает, что фокус
   у неё, а клавиши Windows отдаёт мимо. Лечим: окну и его странице заново отдаём фокус.
   strong — клавиши точно теряются (icons.js заметил или Windows говорит, что клавиатура ни у кого): окно на миг
   отпускает фокус и берёт обратно — так Windows заново направляет клавиатуру в окно (обычного способа тут мало). */
const focusFixAt = new WeakMap(); // окно → когда последний раз делали strong (не чаще раза в 2 с)
let w32 = null; // GetFocus/GetForegroundWindow через koffi (как в ndi.js); false — недоступно
function w32Api() {
  if (w32 !== null) return w32;
  w32 = false;
  if (process.platform !== 'win32') return w32;
  try {
    const koffi = require('koffi');
    const u = koffi.load('user32.dll');
    w32 = { koffi, focus: u.func('void * __stdcall GetFocus()'), fore: u.func('void * __stdcall GetForegroundWindow()') };
  } catch (e) {
    console.warn('Проверка клавиатуры недоступна:', e.message);
  }
  return w32;
}
// Окно программы впереди, а клавиатура Windows ни у какого окна — буквы уходят в никуда
function keyboardLost(win) {
  const api = w32Api();
  if (!api) return false;
  try {
    const me = win.getNativeWindowHandle().readBigUInt64LE(0);
    const fore = api.fore();
    if (!fore || api.koffi.address(fore) !== me) return false;
    return !api.focus();
  } catch { return false; }
}
function fixFocus(win, strong) {
  if (!win || win.isDestroyed() || !win.isVisible() || win.isMinimized()) return;
  if (!strong && keyboardLost(win)) strong = true;
  let blurred = false;
  if (strong && Date.now() - (focusFixAt.get(win) || 0) >= 2000) {
    focusFixAt.set(win, Date.now());
    win.blur();
    blurred = true;
  }
  if (blurred || !win.isFocused()) win.focus();
  win.webContents.focus();
}
// Окно с полями ввода (оператор, «Картинка»): получило фокус — страница тоже
function keepKeyboard(win) {
  win.on('focus', () => { if (!win.isDestroyed()) win.webContents.focus(); });
}
// Закрыли окно, у которого был фокус («Картинка», окно экрана), — фокус окну программы.
// Иначе Windows отдаёт его следующему окну (часто окну показа поверх всех), и клавиши уходят туда
function focusBackOnClose(win) {
  let had = false;
  win.on('close', () => { had = win.isFocused(); });
  win.on('closed', () => { if (had) fixFocus(control); });
}
ipcMain.on('win:refocus', (e, strong) => fixFocus(BrowserWindow.fromWebContents(e.sender), !!strong));

/* ---------- Мониторы ---------- */

// Номер монитора — по расположению (слева направо, сверху вниз), а не по порядку Windows:
// после перезагрузки Windows может поменять одинаковые мониторы местами в списке, а расположение у них то же
function listDisplays() {
  const primaryId = screen.getPrimaryDisplay().id;
  const ctl = ctlDisplay(); // монитор с окном программы — на него выводить нельзя (решение владельца)
  const all = screen.getAllDisplays();
  const order = [...all].sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
  return all.map((d) => {
    const n = order.indexOf(d) + 1;
    const pw = Math.round(d.size.width * d.scaleFactor); // настоящее разрешение монитора (пиксели) — больше на него не выводим
    const ph = Math.round(d.size.height * d.scaleFactor);
    // Место и размер, как на схеме Windows (Параметры → Дисплей): она в настоящих пикселях, а bounds — с учётом масштаба каждого монитора
    const at = process.platform === 'win32' ? screen.dipToScreenRect(null, d.bounds) : d.bounds;
    return {
      id: d.id,
      n,
      name: d.label || '', // имя монитора из Windows («HP E232»)
      primary: d.id === primaryId,
      here: !!ctl && ctl.id === d.id,
      bx: d.bounds.x, // где стоит монитор (как в Windows: Параметры → Дисплей) — по этому и узнаём монитор
      by: d.bounds.y,
      bw: d.bounds.width,
      bh: d.bounds.height,
      map: { x: at.x, y: at.y, w: at.width, h: at.height },
      internal: !!d.internal, // встроенный экран ноутбука — имени у него Windows не даёт
      pw,
      ph,
      hz: Math.round(d.displayFrequency || 0), // частота обновления (менять её умеет только Windows)
      label: `Монитор ${n}: ${d.label ? d.label + ', ' : ''}${pw}×${ph}` + (ctl && ctl.id === d.id ? ' — здесь программа' : d.id === primaryId ? ' (основной)' : ''),
    };
  }).sort((a, b) => a.n - b.n);
}

// «Показать номера»: на 3 секунды большой номер на каждом мониторе (окно без фокуса, поверх всего)
let identWins = [];
ipcMain.handle('displays:identify', () => {
  for (const w of identWins) if (!w.isDestroyed()) w.close();
  const list = listDisplays();
  identWins = screen.getAllDisplays().map((d) => {
    const it = list.find((x) => x.id === d.id) || {};
    const w = new BrowserWindow({
      x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
      frame: false, transparent: true, resizable: false, movable: false, focusable: false,
      skipTaskbar: true, alwaysOnTop: true, show: false, hasShadow: false,
      webPreferences: { contextIsolation: true, sandbox: true },
    });
    w.setAlwaysOnTop(true, 'screen-saver');
    w.setIgnoreMouseEvents(true);
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}
      div{position:absolute;left:40px;bottom:40px;padding:20px 44px;border-radius:24px;background:rgba(0,0,0,.82);color:#fff;
      font:600 28px Segoe UI,sans-serif;border:4px solid #4da3ff}b{display:block;font-size:180px;line-height:1}</style>
      <div><b>${it.n || ''}</b>${esc(it.name || 'Монитор')} · ${it.pw}×${it.ph}${it.primary ? ' · основной' : ''}</div>`;
    w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    w.once('ready-to-show', () => { if (!w.isDestroyed()) w.showInactive(); });
    setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 3000);
    return w;
  });
  return true;
});

/* ---------- Файлы ---------- */

function kindOf(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  return Object.keys(EXT).find((k) => EXT[k].includes(ext));
}

function toItem(file, type, name) {
  return { path: file, name: name || path.basename(file), url: pathToFileURL(file).href, type };
}

/* ---------- NDI: поиск источников в сети по mDNS (без NDI SDK — только имена) ---------- */

// Запрос PTR для службы (бит QU — отвечать прямо нам)
function mdnsQuery(service) {
  const parts = service.split('.').map((l) => Buffer.concat([Buffer.from([Buffer.byteLength(l)]), Buffer.from(l)]));
  const head = Buffer.from([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
  return Buffer.concat([head, ...parts, Buffer.from([0, 0, 12, 0x80, 1])]);
}

// Имя из пакета DNS (со ссылками-сокращениями) → [имя, где продолжать]
function dnsName(buf, off) {
  const labels = [];
  let next = -1;
  for (let guard = 0; guard < 128; guard++) {
    const len = buf[off];
    if (len === undefined) throw new Error('обрыв');
    if ((len & 0xc0) === 0xc0) { if (next < 0) next = off + 2; off = ((len & 0x3f) << 8) | buf[off + 1]; continue; }
    if (!len) { if (next < 0) next = off + 1; break; }
    labels.push(buf.toString('utf8', off + 1, off + 1 + len));
    off += len + 1;
  }
  return [labels.join('.'), next];
}

// Имена источников из ответа: «КОМПЬЮТЕР (Камера 1)»
function mdnsPtrs(buf, service) {
  const out = [];
  try {
    const qd = buf.readUInt16BE(4);
    const rrs = buf.readUInt16BE(6) + buf.readUInt16BE(8) + buf.readUInt16BE(10);
    let off = 12;
    for (let i = 0; i < qd; i++) off = dnsName(buf, off)[1] + 4;
    for (let i = 0; i < rrs; i++) {
      const [name, o] = dnsName(buf, off);
      const type = buf.readUInt16BE(o);
      const len = buf.readUInt16BE(o + 8);
      if (type === 12 && name.toLowerCase() === service) {
        const [target] = dnsName(buf, o + 10);
        out.push(target.slice(0, -(service.length + 1)));
      }
      off = o + 10 + len;
    }
  } catch { /* битый пакет — что успели, то и есть */ }
  return out;
}

function ndiFind(ms) {
  const service = '_ndi._tcp.local';
  return new Promise((resolve) => {
    const found = new Map();
    let sock;
    try { sock = dgram.createSocket({ type: 'udp4', reuseAddr: true }); } catch { resolve([]); return; }
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      try { sock.close(); } catch { /* уже закрыт */ }
      resolve([...found.values()]);
    };
    sock.on('error', done);
    sock.on('message', (msg, rinfo) => {
      for (const name of mdnsPtrs(msg, service)) if (name) found.set(name, { name, host: rinfo.address });
    });
    sock.bind(0, () => {
      sock.send(mdnsQuery(service), 5353, '224.0.0.251', () => {});
      setTimeout(done, ms);
    });
  });
}

/* ---------- Обложки музыки: встроенная картинка ---------- */

async function readAt(fd, pos, len) {
  const b = Buffer.alloc(len);
  const { bytesRead } = await fd.read(b, 0, len, pos);
  return b.subarray(0, bytesRead);
}
const syncsafe = (b, p) => ((b[p] & 0x7f) << 21) | ((b[p + 1] & 0x7f) << 14) | ((b[p + 2] & 0x7f) << 7) | (b[p + 3] & 0x7f);

// Картинка из mp3 (ID3v2.2–2.4), flac или m4a/mp4; null — её нет
async function readCover(file) {
  const fd = await fs.promises.open(file, 'r');
  try {
    const head = await readAt(fd, 0, 12);
    if (head.length < 12) return null;
    if (head.toString('latin1', 0, 3) === 'ID3') {
      const tag = await readAt(fd, 10, Math.min(syncsafe(head, 6), 40e6));
      return id3Picture(tag, head[3], head[5]);
    }
    if (head.toString('latin1', 0, 4) === 'fLaC') return await flacPicture(fd);
    if (head.toString('latin1', 4, 8) === 'ftyp') return await mp4Cover(fd);
    return null;
  } finally {
    await fd.close();
  }
}

function id3Picture(tag, ver, flags) {
  let p = 0;
  if (flags & 0x40) p = ver === 4 ? syncsafe(tag, 0) : tag.readUInt32BE(0) + 4; // расширенный заголовок
  const hl = ver === 2 ? 6 : 10;
  while (p + hl <= tag.length) {
    const id = tag.toString('latin1', p, p + (ver === 2 ? 3 : 4));
    if (!/^[A-Z0-9]{3,4}$/.test(id)) break; // дальше — пустое место
    const size = ver === 2 ? tag.readUIntBE(p + 3, 3) : ver === 4 ? syncsafe(tag, p + 4) : tag.readUInt32BE(p + 4);
    if (id === 'APIC' || id === 'PIC') {
      const body = tag.subarray(p + hl, p + hl + size);
      const enc = body[0];
      let q = 1;
      if (id === 'PIC') q += 3; else { while (q < body.length && body[q] !== 0) q += 1; q += 1; } // формат / тип файла
      q += 1; // вид картинки
      // подпись до нуля (в UTF-16 — до двух нулей)
      if (enc === 1 || enc === 2) { while (q + 1 < body.length && (body[q] || body[q + 1])) q += 2; q += 2; } else { while (q < body.length && body[q] !== 0) q += 1; q += 1; }
      if (q < body.length) return body.subarray(q);
    }
    p += hl + size;
  }
  return null;
}

async function flacPicture(fd) {
  let pos = 4;
  for (let n = 0; n < 128; n++) {
    const h = await readAt(fd, pos, 4);
    if (h.length < 4) return null;
    const len = h.readUIntBE(1, 3);
    if ((h[0] & 0x7f) === 6) {
      const b = await readAt(fd, pos + 4, len);
      let q = 4;
      q += 4 + b.readUInt32BE(q); // тип файла
      q += 4 + b.readUInt32BE(q) + 16; // подпись, размеры
      const sz = b.readUInt32BE(q);
      return b.subarray(q + 4, q + 4 + sz);
    }
    if (h[0] & 0x80) return null; // последний блок
    pos += 4 + len;
  }
  return null;
}

// m4a: moov → udta → meta → ilst → covr → data
async function mp4Cover(fd) {
  const size = (await fd.stat()).size;
  let pos = 0;
  while (pos + 8 <= size) {
    const h = await readAt(fd, pos, 16);
    let len = h.readUInt32BE(0);
    let hl = 8;
    if (len === 1) { len = Number(h.readBigUInt64BE(8)); hl = 16; } else if (len === 0) len = size - pos;
    if (len < hl) return null;
    if (h.toString('latin1', 4, 8) === 'moov') {
      if (len > 64e6) return null;
      const m = await readAt(fd, pos + hl, len - hl);
      const child = (s, e, name) => {
        for (let p = s; p + 8 <= e;) {
          const l = m.readUInt32BE(p);
          if (l < 8 || p + l > e) return null;
          if (m.toString('latin1', p + 4, p + 8) === name) return [p + 8, p + l];
          p += l;
        }
        return null;
      };
      const udta = child(0, m.length, 'udta');
      const meta = udta && child(udta[0], udta[1], 'meta');
      const ilst = meta && (child(meta[0] + 4, meta[1], 'ilst') || child(meta[0], meta[1], 'ilst'));
      const covr = ilst && child(ilst[0], ilst[1], 'covr');
      const data = covr && child(covr[0], covr[1], 'data');
      return data ? m.subarray(data[0] + 8, data[1]) : null;
    }
    pos += len;
  }
  return null;
}

function notify(text) {
  if (control && !control.isDestroyed()) control.webContents.send('media:status', text);
}

// Презентация -> картинки слайдов через Microsoft PowerPoint (Windows) или Keynote (Mac); PDF — сама система (pdfSlides)
function convertPresentation(file, width) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32' && process.platform !== 'darwin') {
      return reject(new Error('импорт презентаций работает только в Windows и на Mac'));
    }
    const stat = fs.statSync(file);
    const key = crypto.createHash('md5').update(file + stat.mtimeMs + stat.size + ':' + width).digest('hex');
    const outDir = path.join(app.getPath('userData'), 'slides', key);
    const num = (f) => parseInt((f.match(/\d+/) || ['0'])[0], 10);
    const list = () => (fs.existsSync(outDir)
      ? fs.readdirSync(outDir).filter((f) => /\.png$/i.test(f)).sort((a, b) => num(a) - num(b)).map((f) => path.join(outDir, f))
      : []);

    const cached = list();
    if (cached.length) return resolve(cached);
    if (/\.pdf$/i.test(file)) return pdfSlides(file, outDir, width).then(() => resolve(list()), reject);
    fs.mkdirSync(outDir, { recursive: true });
    if (process.platform === 'darwin') {
      return require('./macsys').slidesToPng(file, outDir).then(() => resolve(list()), (e) => {
        fs.rmSync(outDir, { recursive: true, force: true });
        reject(e);
      });
    }

    const script = [
      "$ErrorActionPreference = 'Stop'",
      "try { $ppt = New-Object -ComObject PowerPoint.Application } catch { [Console]::Error.WriteLine('NO_POWERPOINT'); exit 2 }",
      'try {',
      '  $pres = $ppt.Presentations.Open($env:CP_FILE, -1, 0, 0)',
      '  $w = [int]$env:CP_W',
      '  $h = [int]($w * $pres.PageSetup.SlideHeight / $pres.PageSetup.SlideWidth)',
      "  $pres.Export($env:CP_OUT, 'PNG', $w, $h)",
      '  $pres.Close()',
      '} finally {',
      '  if ($ppt.Presentations.Count -eq 0) { $ppt.Quit() }',
      '}',
    ].join('\n');
    const encoded = Buffer.from(script, 'utf16le').toString('base64');

    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { env: { ...process.env, CP_FILE: file, CP_OUT: outDir, CP_W: String(width) }, windowsHide: true, timeout: 300000 },
      (err, _stdout, stderr) => {
        const slides = err ? [] : list();
        if (slides.length) return resolve(slides);
        fs.rmSync(outDir, { recursive: true, force: true });
        if (/NO_POWERPOINT/.test(stderr || '')) {
          reject(new Error('для импорта презентаций нужен установленный Microsoft PowerPoint'));
        } else {
          reject(new Error('не удалось открыть презентацию'));
        }
      }
    );
  });
}

/* ---------- PDF → p1.png, p2.png… в папке out ----------
   Рисует сама система (Windows.Data.Pdf; на Mac — PDFKit), без сторонних программ. w — ширина страницы,
   long — w это длинная сторона (вертикальная страница не выходит огромной), max — больше страниц не берём.
   Ответ: { err, text, pages — сколько страниц в файле } */
const PDF_SLIDES = 300; // больше страниц одной презентацией не берём
const pdfErr = (r) => new Error(/BAD_PDF/.test(r.text) ? 'PDF не открылся (повреждён или защищён паролем)' : 'не получилось прочитать PDF' + (r.err && r.err.killed ? ' (слишком долго)' : ''));
function pdfRender(file, out, { w, max, long, timeout }) {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return Promise.reject(new Error('PDF читается только в Windows и на Mac'));
  const pack = (err, so, se) => {
    const text = String(so || '') + String(se || '');
    return { err, text, pages: Number((text.match(/PAGES (\d+)/) || [])[1]) || 0 };
  };
  if (process.platform === 'darwin') return require('./macsys').pdfToPng(file, out, w, max, long, timeout).then((r) => pack(r.err, r.text));
  const script = [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
    "$ext = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }",
    "$asOp = ($ext | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]",
    "$asAct = ($ext | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]",
    'function Wait-Op($op, [Type]$t) { $k = $asOp.MakeGenericMethod($t).Invoke($null, @($op)); $k.Wait(-1) | Out-Null; $k.Result }',
    'function Wait-Act($op) { $k = $asAct.Invoke($null, @($op)); $k.Wait(-1) | Out-Null }',
    '[void][Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]',
    '[void][Windows.Storage.StorageFolder, Windows.Storage, ContentType = WindowsRuntime]',
    '[void][Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]',
    '[void][Windows.Data.Pdf.PdfPageRenderOptions, Windows.Data.Pdf, ContentType = WindowsRuntime]',
    '[void][Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]',
    'try { $src = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:CP_FILE)) ([Windows.Storage.StorageFile])',
    "  $doc = Wait-Op ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($src)) ([Windows.Data.Pdf.PdfDocument]) } catch { [Console]::Error.WriteLine('BAD_PDF'); exit 3 }",
    '$dst = Wait-Op ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync($env:CP_OUT)) ([Windows.Storage.StorageFolder])',
    "[Console]::Out.WriteLine('PAGES ' + $doc.PageCount)",
    '$n = [Math]::Min([int]$doc.PageCount, [int]$env:CP_MAX)',
    '$w = [int]$env:CP_W; $k = 1.0', // k — поправка: Windows умножает размер на масштаб экрана (125 %, 150 %…)
    'for ($i = 0; $i -lt $n; $i++) {',
    '  $page = $doc.GetPage([uint32]$i)',
    '  $ro = New-Object Windows.Data.Pdf.PdfPageRenderOptions',
    '  $tall = $env:CP_LONG -and $page.Size.Height -gt $page.Size.Width; $px = [uint32][Math]::Round($w * $k)',
    '  if ($tall) { $ro.DestinationHeight = $px } else { $ro.DestinationWidth = $px }',
    "  $f = Wait-Op ($dst.CreateFileAsync(('p' + ($i + 1) + '.png'), [Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])",
    '  $s = Wait-Op ($f.OpenAsync([Windows.Storage.FileAccessMode]::ReadWrite)) ([Windows.Storage.Streams.IRandomAccessStream])',
    '  Wait-Act ($page.RenderToStreamAsync($s, $ro))',
    '  $s.Dispose(); $page.Dispose()',
    // Первая страница вышла не того размера (ширина и высота — в начале PNG) — узнали масштаб, рисуем её заново
    '  if ($i -eq 0 -and $k -eq 1.0) {',
    '    $h = New-Object byte[] 24; $r = [IO.File]::OpenRead($f.Path); [void]$r.Read($h, 0, 24); $r.Dispose()',
    '    $o = if ($tall) { 20 } else { 16 }; $got = $h[$o] * 16777216 + $h[$o + 1] * 65536 + $h[$o + 2] * 256 + $h[$o + 3]',
    '    if ($got -gt 0 -and [Math]::Abs($got - $w) -gt $w * 0.01) { $k = $w / $got; $i = -1 }',
    '  }',
    '}',
  ].join('\n');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { env: { ...process.env, CP_FILE: file, CP_OUT: out, CP_W: String(w), CP_MAX: String(max), CP_LONG: long ? '1' : '' }, windowsHide: true, timeout },
    (err, so, se) => resolve(pack(err, so, se))));
}
// PDF-презентация: страницы → слайды в папку кэша outDir. Рисуем рядом и переименовываем в конце:
// оборвалось на середине — половина страниц в кэше не останется
async function pdfSlides(file, outDir, width) {
  const tmp = outDir + '.tmp';
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  try {
    const r = await pdfRender(file, tmp, { w: width, max: PDF_SLIDES, long: true, timeout: 900000 });
    if (r.err || !r.pages || fs.readdirSync(tmp).length < Math.min(r.pages, PDF_SLIDES)) throw pdfErr(r);
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.renameSync(tmp, outDir);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

/* ---------- Ноты песни (song.sheets = [{ file, name, w, h }]): фото и PDF → JPEG-листы в userData\sheets ----------
   Имя файла — по содержимому (одинаковый лист не плодится). PDF рисует pdfRender (выше).
   Листы уходят на телефоны группы (teamapi.js: /api/v1/sheets/…), в репозиторий — как обычные файлы программы. */
const SHEET_MAX = 2400; // длинная сторона листа, px
const SHEET_PAGES = 40; // больше страниц из одного PDF не берём
const sheetDir = () => path.join(app.getPath('userData'), 'sheets');
async function pdfPages(file) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'mps-pdf-'));
  try {
    const r = await pdfRender(file, out, { w: SHEET_MAX, max: SHEET_PAGES, timeout: 180000 });
    const num = (f) => parseInt((f.match(/\d+/) || ['0'])[0], 10);
    const list = fs.readdirSync(out).filter((f) => /\.png$/i.test(f)).sort((a, b) => num(a) - num(b)).map((f) => fs.readFileSync(path.join(out, f)));
    if (!list.length) throw pdfErr(r);
    return list;
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
}
// Картинка → лист нот (JPEG). Пустая картинка (формат не понят) — ошибка
function sheetSave(img, name) {
  if (!img || img.isEmpty()) throw new Error('картинка не открылась (подходят JPEG и PNG)');
  let { width: w, height: h } = img.getSize();
  if (Math.max(w, h) > SHEET_MAX) {
    const k = SHEET_MAX / Math.max(w, h);
    img = img.resize({ width: Math.round(w * k), height: Math.round(h * k), quality: 'best' });
    ({ width: w, height: h } = img.getSize());
  }
  const buf = img.toJPEG(86);
  fs.mkdirSync(sheetDir(), { recursive: true });
  const file = path.join(sheetDir(), crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16) + '.jpg');
  if (!fs.existsSync(file)) fs.writeFileSync(file, buf);
  return { file, name: String(name || 'Ноты').slice(0, 120), w, h };
}
// Файл или байты (с телефона) → листы: [{ file, name, w, h }]
async function sheetsFrom({ file, buf, name, pdf }) {
  const base = String(name || (file ? path.basename(file, path.extname(file)) : 'Ноты')).replace(/\.(pdf|jpe?g|png|heic|webp)$/i, '');
  const isPdf = pdf || (file && /\.pdf$/i.test(file)) || (buf && buf.slice(0, 5).toString() === '%PDF-');
  if (!isPdf) return [sheetSave(buf ? nativeImage.createFromBuffer(buf) : nativeImage.createFromPath(file), base)];
  let src = file;
  let tmp = '';
  if (!src) { tmp = path.join(os.tmpdir(), `mps-${Date.now().toString(36)}.pdf`); fs.writeFileSync(tmp, buf); src = tmp; }
  try {
    const pages = await pdfPages(src);
    return pages.map((b, i) => sheetSave(nativeImage.createFromBuffer(b), pages.length > 1 ? `${base} — стр. ${i + 1}` : base));
  } finally { if (tmp) fs.rmSync(tmp, { force: true }); }
}

/* ---------- Карты (maps.js): PNG/JPEG → userData\maps ----------
   Оригинал хранится как есть (полное разрешение, имя — по содержимому), рядом — облегчённые копии JPEG:
   t (миниатюра для списка), p (≤ 2048 — редактор и превью), b (≤ 4096 — вывод, если оригинал больше).
   Точки и маршруты лежат в library.json (lib.maps) в долях 0–1 от картинки — от файла не зависят. */
const MAP_SIZES = [['t', 360, 80], ['p', 2048, 86], ['b', 4096, 90]];
const mapDir = () => path.join(app.getPath('userData'), 'maps');
async function mapImport({ file, small }) {
  const buf = await fs.promises.readFile(file);
  const png = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const jpg = buf[0] === 0xff && buf[1] === 0xd8;
  if (!png && !jpg) throw new Error('подходят только PNG и JPEG');
  const img = nativeImage.createFromBuffer(buf);
  if (img.isEmpty()) throw new Error('картинка не открылась');
  const { width: w, height: h } = img.getSize();
  const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
  await fs.promises.mkdir(mapDir(), { recursive: true });
  const orig = path.join(mapDir(), hash + (png ? '.png' : '.jpg'));
  if (!fs.existsSync(orig)) await fs.promises.writeFile(orig, buf);
  const ref = (f) => ({ path: f, url: pathToFileURL(f).href });
  const out = { name: path.basename(file, path.extname(file)).slice(0, 120), w, h, img: ref(orig) };
  for (const [k, max, q] of MAP_SIZES) {
    if (small && k === 'b') continue; // картинка к точке — хватит превью
    if (Math.max(w, h) <= max && k !== 't') { out[k] = out.img; continue; }
    const f = path.join(mapDir(), `${hash}-${k}.jpg`);
    if (!fs.existsSync(f)) {
      const s = Math.min(1, max / Math.max(w, h));
      const r = s < 1 ? img.resize({ width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)), quality: k === 't' ? 'good' : 'best' }) : img;
      await fs.promises.writeFile(f, r.toJPEG(q));
    }
    out[k] = ref(f);
    await new Promise((r) => setImmediate(r)); // большая картинка — по шагу: главный процесс не стоит одним куском
  }
  return out;
}
async function mapsFrom(paths, small) {
  const maps = [];
  const errors = [];
  for (const f of (paths || []).filter((x) => /\.(png|jpe?g)$/i.test(String(x)))) {
    try { maps.push(await mapImport({ file: f, small })); } catch (err) { errors.push(`${path.basename(f)}: ${err.message}`); }
  }
  return { maps, errors };
}

/* PPTX → редактируемые слайды (pptx.js), PowerPoint не нужен. Картинки и видео из файла — в userData\slides\<отпечаток>.
   Слайд, который целиком не переносится (таблица, диаграмма…), — картинкой через PowerPoint или Keynote, если они есть;
   нет — переносится то, что получилось. Ответ: { slides — как у deck, note — что сказать человеку } */
// [[откуда, куда]] → PNG по длинной стороне до 2400 px. Ответ — какие не получились
async function rasterize(list) {
  const todo = list.filter(([, to]) => !fs.existsSync(to));
  if (todo.length) {
    const script = [
      'Add-Type -AssemblyName System.Drawing',
      "foreach ($l in $env:CP_LIST.Split('|')) { try { $f, $t = $l.Split('>')",
      '  $i = [Drawing.Image]::FromFile($f); $k = [Math]::Min(8, 2400 / [Math]::Max($i.Width, $i.Height))',
      '  $w = [Math]::Max(1, [int]($i.Width * $k)); $h = [Math]::Max(1, [int]($i.Height * $k)); $b = New-Object Drawing.Bitmap $w, $h',
      '  $g = [Drawing.Graphics]::FromImage($b); $g.InterpolationMode = 7; $g.SmoothingMode = 4; $g.Clear([Drawing.Color]::Transparent); $g.DrawImage($i, 0, 0, $w, $h)',
      '  $b.Save($t, [Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $b.Dispose(); $i.Dispose() } catch { } }',
    ].join('\n');
    // Имена файлов — наши (sha1 и буквы), знаков | и > в них нет; порциями — длина переменной среды ограничена
    for (let i = 0; i < todo.length; i += 40) {
      await new Promise((resolve) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
        { env: { ...process.env, CP_LIST: todo.slice(i, i + 40).map((x) => x.join('>')).join('|') }, windowsHide: true, timeout: 120000 }, () => resolve()));
    }
  }
  return new Set(list.map((x) => x[1]).filter((to) => !fs.existsSync(to)));
}
// Картинка или видео для PPTX: байты, вид и размер. Чего PowerPoint не откроет (webp, svg…) — в PNG
function pptxMedia(o) {
  try {
    let file = '', buf = null, ext = '';
    if (/^data:/.test(o.url || '')) { const m = /^data:image\/(\w+)[^,]*;base64,(.*)$/s.exec(o.url); if (!m) return null; buf = Buffer.from(m[2], 'base64'); ext = m[1]; }
    else { file = /^file:/.test(o.url || '') ? fileURLToPath(o.url.split(/[?#]/)[0]) : o.path || ''; buf = fs.readFileSync(file); ext = path.extname(file).slice(1).toLowerCase(); }
    if (['mp4', 'm4v', 'mov'].includes(ext)) return { data: buf, ext };
    const img = nativeImage.createFromBuffer(buf), { width: w, height: h } = img.getSize();
    if (['png', 'jpg', 'jpeg', 'gif', 'bmp'].includes(ext)) return { data: buf, ext, w, h };
    return img.isEmpty() ? null : { data: img.toPNG(), ext: 'png', w, h };
  } catch { return null; }
}
async function importPptx(file, width, ratio) {
  const buf = await fs.promises.readFile(file);
  const dir = path.join(app.getPath('userData'), 'slides', 'e' + crypto.createHash('sha1').update(buf).digest('hex').slice(0, 20));
  const save = (name, data) => {
    const to = path.join(dir, name.replace(/[^\w.-]+/g, '_'));
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(to) || fs.statSync(to).size !== data.length) fs.writeFileSync(to, data);
    return { path: to, url: pathToFileURL(to).href };
  };
  // EMF, WMF и TIFF браузер не показывает: в Windows их переводит в PNG сама система
  const raster = [];
  const keep = (name, data) => {
    if (!/\.(emf|wmf|tiff?)$/i.test(name)) return save(name, data);
    const from = save(name, data);
    const to = from.path + '.png';
    raster.push([from.path, to]);
    return { path: to, url: pathToFileURL(to).href };
  };
  const { slides } = require('./pptx').parse(buf, { save: keep, ratio, raster: process.platform === 'win32' });
  const miss = await rasterize(raster);
  if (miss.size) slides.forEach((s) => { if (s.objs.some((o) => miss.has(o.path)) || (s.bg && miss.has(s.bg.path))) s.hard.push('рисунок EMF/WMF'); });
  if (!slides.length) throw new Error('в презентации нет слайдов');
  const hard = slides.map((s, i) => (s.hard.length ? i : -1)).filter((i) => i >= 0);
  let pics = null;
  if (hard.length) {
    try { pics = await convertPresentation(file, width); } catch { /* PowerPoint не установлен */ }
    if (pics && pics.length !== slides.length) pics = null; // номера не сойдутся — картинка попала бы не туда
  }
  const base = path.basename(file, path.extname(file));
  const why = [...new Set(hard.flatMap((i) => slides[i].hard))].join(', ');
  const nums = hard.map((i) => i + 1).join(', ');
  const lost = [...new Set(slides.flatMap((s) => s.lost))].join(', ');
  const note = [
    hard.length && (pics ? `Картинкой остались слайды: ${nums} (${why})` : `Перенеслись не полностью слайды: ${nums} (${why}). С установленным PowerPoint они добавились бы картинкой`),
    lost && `Не перенеслось: ${lost}`,
  ].filter(Boolean).join('. ');
  return { note, slides: slides.map((s, i) => ({
    ...(s.hard.length && pics ? toItem(pics[i], 'image', `${base} — ${i + 1}`) : { type: 'look', look: { bg: s.bg, objs: s.objs } }),
    name: s.name, label: s.hidden ? 'Скрыт в PowerPoint' : '', trans: s.trans,
  })) };
}

/* HTML на слайде. На экранах — сама страница (iframe без доступа к программе), а в миниатюрах, на планшете и в PPTX —
   её снимок: невидимое окно открывает страницу, ждёт секунду и сохраняет кадр с прозрачным фоном в userData\html. */
const htmlDir = () => { const d = path.join(app.getPath('userData'), 'html'); fs.mkdirSync(d, { recursive: true }); return d; };
async function htmlShot(file, w = 1920, h = 1080) {
  let win = null;
  try {
    const st = fs.statSync(file);
    const to = path.join(htmlDir(), crypto.createHash('sha1').update([file, st.size, st.mtimeMs, w, h].join('|')).digest('hex').slice(0, 20) + '.png');
    if (!fs.existsSync(to)) {
      // Без preload и в своём временном хранилище: страница чужая
      win = new BrowserWindow({ width: w, height: h, show: false, frame: false, useContentSize: true, transparent: true, backgroundColor: '#00000000',
        webPreferences: { offscreen: { deviceScaleFactor: 1 }, contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'html-shot' } });
      win.webContents.setAudioMuted(true);
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.webContents.on('will-navigate', (e) => e.preventDefault());
      let img = null;
      win.webContents.on('paint', (_e, _r, i) => { if (i && !i.isEmpty()) img = i; });
      await Promise.race([win.loadFile(file).catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
      await new Promise((r) => setTimeout(r, 1000));
      // Кадра может не быть (страница неподвижна, компьютер занят) — просим ещё, потом снимаем сами
      for (let i = 0; i < 10 && !img; i++) { win.webContents.invalidate(); await new Promise((r) => setTimeout(r, 200)); }
      if (!img) img = await win.webContents.capturePage();
      if (!img || img.isEmpty()) return null;
      fs.writeFileSync(to, img.toPNG());
    }
    return { path: to, url: pathToFileURL(to).href };
  } catch { return null; } finally { if (win && !win.isDestroyed()) win.destroy(); }
}
// Файл страницы → своя копия, где всё вложено внутрь (htmlpack.js), и её снимок
async function htmlItem(p, w, h) {
  const name = path.basename(p, path.extname(p));
  let file = p;
  if (path.resolve(path.dirname(p)) !== path.resolve(htmlDir())) {
    const { html } = require('./htmlpack').pack(p);
    file = path.join(htmlDir(), crypto.createHash('sha1').update(html).digest('hex').slice(0, 16) + '.html');
    if (!fs.existsSync(file)) fs.writeFileSync(file, html);
  }
  return { ...toItem(file, 'html', name), shot: await htmlShot(file, w, h) };
}

async function describeFiles(paths, opts) {
  const slideWidth = Math.min(7680, Math.max(800, Number(opts && opts.slideWidth) || 2560));
  const items = [];
  const errors = [];
  for (const p of paths) {
    const kind = kindOf(p);
    if (!kind) continue;
    if (kind === 'presentation') {
      const isX = !!(opts && opts.groupDecks) && /\.(pptx|ppsx)$/i.test(p);
      // Картинками или редактируемыми слайдами — спросит окно (playlist.js: deckChoice) и вызовет снова с opts.pptx
      if (isX && opts.askPptx) { items.push({ type: 'deck', ask: true, name: path.basename(p, path.extname(p)), path: p, slides: [] }); continue; }
      try {
        if (isX && opts.pptx === 'edit') {
          notify(`Импорт презентации «${path.basename(p)}»…`);
          items.push({ type: 'deck', name: path.basename(p, path.extname(p)), path: p, ...(await importPptx(p, slideWidth, opts.ratio)) });
          continue;
        }
        notify(`Импорт презентации «${path.basename(p)}»… это может занять до минуты`);
        const slides = await convertPresentation(p, slideWidth);
        const base = path.basename(p, path.extname(p));
        if (/\.pdf$/i.test(p) && slides.length >= PDF_SLIDES) errors.push(`${path.basename(p)}: в PDF слишком много страниц — взяты первые 300`);
        // Для плейлистов презентация — один элемент со слайдами, для вкладки «Экран» — отдельные картинки
        if (opts && opts.groupDecks) items.push({ type: 'deck', name: base, path: p, slides: slides.map((s) => toItem(s, 'image')) });
        else slides.forEach((s, i) => items.push(toItem(s, 'image', `${base} — слайд ${i + 1}`)));
      } catch (e) {
        errors.push(`${path.basename(p)}: ${e.message}`);
      }
    } else if (kind === 'html') {
      if (opts && opts.groupDecks) { try { items.push(await htmlItem(p)); } catch (e) { errors.push(`${path.basename(p)}: ${e.message}`); } }
      else errors.push(`${path.basename(p)}: HTML добавляется в библиотеку или на слайд`);
    } else {
      items.push(toItem(p, kind));
    }
  }
  notify('');
  return { items, errors };
}

/* ---------- Окна вывода ---------- */

function sendDisplays() {
  if (control && !control.isDestroyed()) control.webContents.send('displays:changed', listDisplays());
}

// Мониторы, на которые можно выводить: все, кроме того, где окно программы (решение владельца, не возвращать)
// и единственный монитор: вывод закрыл бы программу целиком
const outAllowed = (id) => { const c = ctlDisplay(); return (!c || c.id !== Number(id)) && screen.getAllDisplays().length > 1; };

// Новое окно вывода: всё, что сейчас на экране — без переходов
// Что сейчас на экране — новому окну вывода (и зрителю удалённого режима, workplace.js): [[канал, данные]]
function replayList() {
  const out = [];
  if (screensCfg) out.push(['screen:config', screensCfg]);
  if (screenStage) out.push(['screen:stage', screenStage]);
  if (currentLayers) out.push(['output:layers', { defs: currentLayers }]);
  // catchUp: видео — с того места, где оно идёт в других окнах (scene.js), а не с начала
  for (const [layer, content] of Object.entries(current)) out.push(['output:show', { content, layer, transition: { type: 'none', ms: 0, catchUp: true } }]);
  if (currentInk) out.push(['output:ink', currentInk]);
  if (currentView) out.push(['output:view', { view: currentView, ms: 0 }]);
  // Громкость и устройство звука видео — новому окну вывода тоже
  for (const m of Object.values(videoAudio)) out.push(['output:video', m]);
  return out;
}
function replayTo(win) {
  const wc = win.webContents;
  for (const [ch, d] of replayList()) wc.send(ch, d);
  if (frozen) wc.send('output:freeze', { on: true, fresh: false }); // стоп-кадр: новое окно берёт уже снятый кадр
}
const videoAudio = {}; // последние команды 'volume' и 'sink' проигрывателя

/* ---------- Стоп-кадр (freeze), как на проекторе ----------
   Экраны группы «Зал» замирают на том, что сейчас видно: окно вывода снимает само себя (capturePage) и кладёт снимок
   поверх, под снимком всё идёт как обычно — оператор или телефон листают дальше. Отмена — снимок плавно уходит,
   видно то, что на самом деле сейчас. Включают и отменяют: телефон с доступом к презентации по QR (phone.html,
   право «Листать»), пульт на планшете (app/op.js → opctl.js) и сама программа (кнопка над «Предпросмотром»). */
let frozen = null; // { at, by } — когда и кто включил
const frozenImgs = new Map(); // экран → { url, w }: снимок для окон, открытых уже во время стоп-кадра (зеркала телефонов)
function freezeSet(on, by) {
  on = !!on;
  if (on === !!frozen) return frozen;
  frozen = on ? { at: Date.now(), by: String(by || '') } : null;
  frozenImgs.clear();
  toOutputs('output:freeze', { on, fresh: true });
  if (control && !control.isDestroyed()) control.webContents.send('output:frozen', { frozen, by: String(by || '') });
  rmFlush(); // телефонам — сразу
  return frozen;
}
// Окно вывода просит свой кадр: fresh — снять себя (стоп-кадр только что включили); иначе (окно открыли во время
// стоп-кадра) — кадр, снятый тогда с этого экрана (самый крупный). Его нет — экран тогда не показывался, окно не замирает:
// снимок «сейчас» был бы уже не тем кадром
async function freezeSnap(e, sid, fresh, alpha) {
  if (!frozen) return null;
  const key = String(sid || 'main');
  // 'main' — экран зала под общим именем (зеркала телефонов): своего снимка нет — берётся снимок его окна
  const old = frozenImgs.get(key) || (key === 'main' && screensCfg ? frozenImgs.get(screensCfg.progId) : undefined);
  if (!fresh) return old ? old.url : null;
  const at = frozen.at;
  let img = null;
  try { img = await e.sender.capturePage(); } catch { img = null; }
  if (!frozen || frozen.at !== at) return null; // пока снимали — отменили
  if (!img || img.isEmpty()) return old ? old.url : null;
  const w = img.getSize().width;
  // Прозрачный выход (NDI с альфа-каналом) — PNG, иначе JPEG почти без потерь
  const url = alpha ? img.toDataURL() : 'data:image/jpeg;base64,' + img.toJPEG(93).toString('base64');
  if (!old || w > old.w) frozenImgs.set(key, { url, w });
  return url;
}

/* ---------- Экраны (Screens): у каждого экрана свои выходы — монитор, окно, NDI ----------
   Заранее созданного «Основного» экрана нет (31.12.2026) — все
   экраны и сцены открывают окна из screenWins. Все окна получают одно и то же (слои, рисунок), а что показать — решает экран. */

const floatWins = new Map(); // id экрана или 'scene:id' → плавающее окно (правая кнопка по «Предпросмотру» → «Открыть в отдельном окне»)
const outWins = () => [...[...screenWins.values()].map((x) => x.win), ...floatWins.values(), rmMirror, ...[...opMirrors.values()].map((m) => m.win)].filter((w) => w && !w.isDestroyed());

// Плавающее окно: экран или сцена в обычном окне поверх остальных, без звука; повторный вызов — показать уже открытое
function openFloatWin({ id, name }) {
  const sid = String(id || 'main');
  const old = floatWins.get(sid);
  if (old && !old.isDestroyed()) { if (old.isMinimized()) old.restore(); old.show(); old.focus(); return; }
  const s = (screensCfg && Array.isArray(screensCfg.screens) ? screensCfg.screens.find((z) => z.id === sid) : null) || {};
  const W = Number(s.w) || 1920;
  const H = Number(s.h) || 1080;
  const k = Math.min(640 / W, 480 / H, 1);
  const win = new BrowserWindow({
    width: Math.round(W * k), height: Math.round(H * k), useContentSize: true, alwaysOnTop: true, icon: APP_ICON,
    title: `${name || s.name || uiT('Экран')} — ${SHORT_NAME}`, autoHideMenuBar: true, backgroundColor: '#000000', webPreferences,
  });
  win.setMenuBarVisibility(false);
  win.webContents.setAudioMuted(true);
  win.loadFile('output.html', { query: { screen: sid, win: '1' } });
  win.webContents.on('did-finish-load', () => replayTo(win));
  win.on('closed', () => { if (floatWins.get(sid) === win) floatWins.delete(sid); });
  focusBackOnClose(win);
  floatWins.set(sid, win);
}
const toOutputs = (channel, msg) => { outWins().forEach((w) => w.webContents.send(channel, msg)); wp.watchEvent(channel, msg); }; // и зрителям удалённого режима

// Какие выходы должны быть открыты сейчас: [{ key, s, o }]
function wantedOutputs() {
  const list = [];
  if (!screensCfg || !Array.isArray(screensCfg.screens)) return list;
  const disp = screen.getAllDisplays();
  for (const s of screensCfg.screens) {
    if (!s || !s.enabled) continue;
    (Array.isArray(s.outputs) ? s.outputs : []).forEach((o, i) => {
      if (!o || o.off) return;
      if (o.kind === 'display' && !disp.some((d) => d.id === Number(o.display))) return; // монитор не подключён — подождём
      if (o.kind === 'display' && !outAllowed(o.display)) return; // здесь окно программы — не выводим, пока его не перенесут
      if (o.kind === 'ndi' && !ndi.available()) return;
      const extra = o.kind === 'ndi' ? `|${o.name || s.name}|${s.w}x${s.h}|${s.hz || 30}|${s.alpha ? 'a' : ''}` : o.kind === 'display' ? '|' + o.display : s.alpha ? '|a' : '';
      list.push({ key: `${s.id}|${i}|${o.kind}${extra}`, s, o });
    });
  }
  return list;
}

function sendScreensState() {
  if (!control || control.isDestroyed()) return;
  control.webContents.send('screens:state', [...screenWins.entries()].map(([key, x]) => ({ key, screen: x.screen, kind: x.kind })));
}

function syncScreens() {
  const want = wantedOutputs();
  const keys = new Set(want.map((w) => w.key));
  for (const [key, x] of screenWins) if (!keys.has(key)) { screenWins.delete(key); closeScreenWin(x); }
  for (const w of want) if (!screenWins.has(w.key)) openScreenWin(w);
  for (const x of screenWins.values()) {
    if (x.kind === 'window' && !x.win.isDestroyed()) {
      const s = screensCfg.screens.find((z) => z.id === x.screen);
      if (s) x.win.setTitle(`${s.name || uiT('Экран')} — ${SHORT_NAME}`);
    }
  }
  sendScreensState();
  guardSync();
}

function closeScreenWin(x) {
  if (x.ndi) x.ndi.close();
  if (x.timer) clearInterval(x.timer);
  if (!x.win.isDestroyed()) x.win.destroy();
}

function openScreenWin({ key, s, o }) {
  const query = { screen: s.id };
  let win;
  const x = { win: null, screen: s.id, kind: o.kind, display: o.kind === 'display' ? Number(o.display) : null };
  if (o.kind === 'display') {
    const d = screen.getAllDisplays().find((z) => z.id === Number(o.display));
    const b = d.bounds;
    win = new BrowserWindow({ x: b.x, y: b.y, width: b.width, height: b.height, frame: false, show: false, skipTaskbar: true, minimizable: false, enableLargerThanScreen: true, hasShadow: false, backgroundColor: '#000000', webPreferences });
    guardWin(win, d.id); // Win+D не сворачивает показ
    win.once('ready-to-show', () => { if (win.isDestroyed()) return; win.showInactive(); fullOn(win); guardSync(); }); // клавиатура остаётся у окна программы
  } else if (o.kind === 'ndi') {
    // NDI-выход: невидимое окно рисует экран в своём разрешении, кадры уходят в сеть (ndi.js)
    const W = Math.max(16, Math.min(7680, Number(s.w) || 1920));
    const H = Math.max(16, Math.min(4320, Number(s.h) || 1080));
    const fps = Math.max(1, Math.min(60, Number(s.hz) || 30));
    // Альфа-канал (s.alpha): прозрачное окно — в кадре BGRA пустые места прозрачные (OBS, vMix видят только текст)
    const alpha = !!s.alpha;
    if (alpha) query.alpha = '1';
    // Масштаб Windows (125–175 %): невидимое окно рисует кадр в «размер окна × масштаб», а размер окна Windows урезает до экрана —
    // при 175 % окно 1920×1080 давало кадр 2881×1717 с другими пропорциями. Поэтому окно — W/масштаб × H/масштаб (кадр ≈ W × H),
    // размер ставится после создания (так Windows не урезает его до экрана), лишние 1–2 пикселя кадра обрезаются в put
    const sf = screen.getPrimaryDisplay().scaleFactor || 1;
    const cw = Math.ceil(W / sf);
    const ch = Math.ceil(H / sf);
    win = new BrowserWindow({ width: cw, height: ch, show: false, frame: false, useContentSize: true, transparent: alpha, backgroundColor: alpha ? '#00000000' : '#000000', webPreferences: offscreenPrefs() });
    win.setContentSize(cw, ch);
    win.webContents.setAudioMuted(true);
    win.webContents.setFrameRate(fps);
    x.ndi = ndi.sender(o.name || `MP Show — ${s.name || 'Экран'}`);
    let last = null;
    let lastAt = 0;
    const put = (img) => {
      let sz = img.getSize();
      if (!sz.width || !sz.height) return;
      // Кадр в NDI — ровно разрешение экрана/сцены: больше — обрезать поровну с краёв, меньше — растянуть
      if (sz.width !== W || sz.height !== H) {
        img = sz.width >= W && sz.height >= H
          ? img.crop({ x: Math.floor((sz.width - W) / 2), y: Math.floor((sz.height - H) / 2), width: W, height: H })
          : img.resize({ width: W, height: H, quality: 'good' });
        sz = img.getSize();
      }
      last = { buf: img.toBitmap(), w: sz.width, h: sz.height };
      lastAt = Date.now();
      if (x.ndi) x.ndi.frame(last.buf, last.w, last.h, fps);
    };
    win.webContents.on('paint', (_e, _dirty, img) => put(img));
    // Картинка не меняется — окно не рисует; приёмникам NDI нужен поток, повторяем последний кадр
    x.timer = setInterval(() => { if (last && x.ndi && Date.now() - lastAt > 400) { lastAt = Date.now(); x.ndi.frame(last.buf, last.w, last.h, fps); } }, 200);
  } else if (s.alpha) {
    // Прозрачный фон: окно без рамки и без фона — сквозь него видно рабочий стол и другие окна, остаются текст и элементы.
    // Прозрачное окно в Windows нельзя растянуть мышью — переносится за любое место (html.alpha.win в output.html)
    const W = Number(s.w) || 1920;
    const H = Number(s.h) || 1080;
    const k = Math.min(960 / W, 720 / H, 1);
    win = new BrowserWindow({
      width: Math.round(W * k), height: Math.round(H * k), useContentSize: true, title: `${s.name || uiT('Экран')} — ${SHORT_NAME}`, icon: APP_ICON,
      frame: false, transparent: true, resizable: false, hasShadow: false, backgroundColor: '#00000000', webPreferences,
    });
    query.win = '1';
    query.alpha = '1';
  } else {
    // Обычное окно: можно растянуть, перенести на любой монитор, захватить в OBS
    const W = Number(s.w) || 1920;
    const H = Number(s.h) || 1080;
    const k = Math.min(960 / W, 720 / H, 1);
    win = new BrowserWindow({
      width: Math.round(W * k), height: Math.round(H * k), useContentSize: true, title: `${s.name || uiT('Экран')} — ${SHORT_NAME}`, icon: APP_ICON,
      autoHideMenuBar: true, backgroundColor: '#000000', webPreferences,
    });
    query.win = '1';
  }
  x.win = win;
  focusBackOnClose(win);
  win.setMenuBarVisibility(false);
  win.loadFile('output.html', { query });
  win.webContents.on('did-finish-load', () => replayTo(win));
  win.on('closed', () => {
    // Окно закрыли руками — выход остаётся выключенным до следующей правки экрана
    if (screenWins.get(key) === x) { screenWins.delete(key); if (x.ndi) x.ndi.close(); if (x.timer) clearInterval(x.timer); sendScreensState(); }
    if (x.kind === 'display') guardSync();
  });
  screenWins.set(key, x);
}

/* ---------- Заставка (screen saver) от выгорания OLED ----------
   Никто не трогает мышь и клавиатуру N минут — на мониторе окна оператора поверх всего открывается чёрное окно
   с тусклыми часами, которые переползают по экрану (saver.html). Экраны показа (зал, сцена, NDI) не трогаются:
   если на мониторе оператора открыт вывод — заставки нет. Любое движение мыши или клавиша — заставка закрывается. */
let saverCfg = { on: false, min: 5, kind: 'clock' };
let saverWin = null;
let saverTimer = null;
let saverSince = 0; // когда открыли (первые 1,5 с не закрываем — для «Проверить»)

function saverSet(cfg) {
  const k = String((cfg && cfg.kind) || '');
  saverCfg = { on: !!(cfg && cfg.on), min: Math.max(1, Math.min(240, Number(cfg && cfg.min) || 5)), kind: k === 'black' ? k : 'clock' };
  if (saverTimer) clearInterval(saverTimer);
  saverTimer = setInterval(saverTick, 1000);
  if (!saverCfg.on) saverHide();
  else saverHide(); // поменяли вид — откроется заново уже новым
}

// Монитор окна оператора — если на нём нет окна вывода
function saverDisplay() {
  if (!control || control.isDestroyed() || control.isMinimized()) return null;
  const d = screen.getDisplayMatching(control.getBounds());
  if (!d) return null;
  for (const x of screenWins.values()) if (x.kind === 'display' && x.display === d.id && !x.win.isDestroyed()) return null;
  return d;
}

function saverShow(test) {
  if (saverWin && !saverWin.isDestroyed()) return;
  const d = saverDisplay();
  if (!d) return test ? 'busy' : undefined;
  const b = d.bounds;
  saverWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, frame: false, show: false, skipTaskbar: true, focusable: true,
    enableLargerThanScreen: true, hasShadow: false, backgroundColor: '#000000', webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  saverWin.setAlwaysOnTop(true, 'screen-saver');
  saverWin.setMenuBarVisibility(false);
  saverWin.loadFile('saver.html', { query: { kind: saverCfg.kind } });
  const win = saverWin;
  saverWin.once('ready-to-show', () => {
    if (win.isDestroyed()) return;
    win.show();
    fullOn(win);
  });
  saverWin.on('closed', () => { if (saverWin === win) saverWin = null; });
  saverSince = Date.now();
  saverFastStart(test);
  return 'ok';
}

// Пока заставка открыта — проверка каждые 50 мс: GetLastInputInfo меняется от любого движения мыши или клавиши
// (powerMonitor.getSystemIdleTime считает целыми секундами — выход был с задержкой до 2 с)
let saverFast = null;
let saverInput0 = 0; // время последнего ввода, когда заставку открыли
// Mac: момент последнего ввода (мс), округлённый до 0,2 с, — CoreGraphics считает время без ввода с дробями
const lastInputTick = () => {
  const api = guardApi();
  if (api && api.idleSec) { try { return Math.round((Date.now() - api.idleSec() * 1000) / 200); } catch { return null; } }
  if (!api || !api.lastInput) return null;
  try { const p = { cbSize: 8, dwTime: 0 }; return api.lastInput(p) ? p.dwTime : null; } catch { return null; }
};
function saverFastStart(test) {
  if (saverFast) clearInterval(saverFast);
  saverInput0 = lastInputTick();
  if (saverInput0 === null) { saverFast = null; return; } // нет koffi — остаётся проверка раз в секунду
  saverFast = setInterval(() => {
    if (!saverWin || saverWin.isDestroyed()) { clearInterval(saverFast); saverFast = null; return; }
    if (test && Date.now() - saverSince < 600) { saverInput0 = lastInputTick(); return; } // «Проверить»: щелчок по кнопке не в счёт
    const t = lastInputTick();
    if (t !== null && (IS_MAC ? Math.abs(t - saverInput0) > 1 : t !== saverInput0)) saverHide();
  }, 50);
}

function saverHide() {
  if (saverFast) { clearInterval(saverFast); saverFast = null; }
  if (saverWin && !saverWin.isDestroyed()) {
    const had = saverWin.isFocused(); // фокус был у заставки, а не у другой программы
    if (had) fixFocus(control);
    saverWin.destroy();
    if (had) fixFocus(control);
  }
  saverWin = null;
}

function saverTick() {
  const idle = powerMonitor.getSystemIdleTime(); // секунды без мыши и клавиатуры во всей Windows
  if (saverWin && !saverWin.isDestroyed()) {
    // Пошевелили мышью или нажали клавишу — закрыть; вывод открыли на этом мониторе — тоже
    if ((idle < 1 && Date.now() - saverSince > 1500) || !saverDisplay()) saverHide(); // фокус окну программы вернёт saverHide
    return;
  }
  if (saverCfg.on && idle >= saverCfg.min * 60) saverShow(false);
}

/* ---------- Защита экранов показа: Win+D и курсор ----------
   Экран показа — монитор, на котором открыто окно вывода («Зал», «Сцена»), кроме монитора с окном программы
   (там вывода не бывает никогда — п. 3).
   1) Win+D / «Свернуть всё» сворачивает программу, но не показ: окна вывода без кнопки «свернуть» и поверх всех окон;
      если Windows всё же свернула — тут же возвращаем, не забирая фокус у окна программы. Всегда, без настройки.
   2) Курсор не уходит на экраны показа (Настройки → Общие, guardCursor): ClipCursor — рамка вокруг остальных
      мониторов. Windows сама иногда снимает рамку (Alt+Tab, UAC) — ставим заново раз в 250 мс. Курсор оказался на экране
      показа (включили «Зал», когда он был там) — переносим в центр монитора программы. Мониторы стоят так, что рамка
      задела бы экран показа, — рамки нет, курсор проверяется 60 раз в секунду и возвращается назад.
   3) Вывод не закрывает программу (решение владельца 23.12.2026, не возвращать). Монитор отключили — Windows
      перекидывает его окна на оставшийся, где программа. Поэтому guardTick смотрит, где окна НА САМОМ ДЕЛЕ: монитора нет,
      монитор один или на нём окно программы — вывод закрывается; окно унесло с его монитора — возвращаем, не вышло — закрываем. */
let guardCfg = { cursor: true };
let guardTimer = null; // проверка раз в 250 мс, пока открыт хоть один вывод на монитор
let guardFast = null; // частая проверка курсора, когда рамкой не обойтись
let guardClipped = false;
let guardOkPos = null; // последнее место курсора не на экране показа
let user32 = null; // ClipCursor/GetCursorPos/SetCursorPos через koffi (как в ndi.js); false — недоступно

function guardApi() {
  if (user32 !== null) return user32;
  user32 = false;
  if (process.platform === 'darwin') return (user32 = require('./macsys').api()); // без рамки ClipCursor — только возврат курсора
  if (process.platform !== 'win32') return user32;
  try {
    const koffi = require('koffi');
    const lib = koffi.load('user32.dll');
    koffi.struct('MPS_RECT', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
    koffi.struct('MPS_POINT', { x: 'int32', y: 'int32' });
    koffi.struct('MPS_LII', { cbSize: 'uint32', dwTime: 'uint32' });
    user32 = {
      clip: lib.func('bool __stdcall ClipCursor(const MPS_RECT *r)'),
      getClip: lib.func('bool __stdcall GetClipCursor(_Out_ MPS_RECT *r)'),
      getPos: lib.func('bool __stdcall GetCursorPos(_Out_ MPS_POINT *p)'),
      setPos: lib.func('bool __stdcall SetCursorPos(int x, int y)'),
      lastInput: lib.func('bool __stdcall GetLastInputInfo(_Inout_ MPS_LII *p)'), // когда последний раз трогали мышь/клавиатуру (мс)
    };
  } catch (e) {
    console.warn('Защита курсора недоступна:', e.message);
  }
  return user32;
}

// Окна вывода на мониторах: [{ win, display }]
function guardWins() {
  const list = [];
  for (const x of screenWins.values()) if (x.kind === 'display' && x.win && !x.win.isDestroyed()) list.push({ win: x.win, display: x.display });
  return list;
}

/* Полный экран окна вывода. На Mac обычный полный экран уводит окно на отдельный рабочий стол с анимацией,
   а «простой» прячет строку меню только на главном мониторе — на втором она остаётся поверх показа.
   Поэтому на Mac окно просто занимает весь монитор (enableLargerThanScreen — macOS не сдвигает его под строку меню)
   и стоит на уровне заставки, выше строки меню и Dock */
const IS_MAC = process.platform === 'darwin';
const MAC_LEVEL = 'screen-saver';
const sameRect = (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
function fullOn(win) {
  if (!IS_MAC) return win.setFullScreen(true);
  const d = screen.getDisplayMatching(win.getBounds());
  if (!sameRect(win.getBounds(), d.bounds)) win.setBounds(d.bounds);
  win.setAlwaysOnTop(true, MAC_LEVEL);
}
const isFull = (win) => (IS_MAC ? sameRect(win.getBounds(), screen.getDisplayMatching(win.getBounds()).bounds) : win.isFullScreen());

// Окно программы сейчас тащат мышью: проезжая над экраном показа, оно вывод не закрывает — только когда отпустят ('moved')
let ctlDragAt = 0;
const ctlDragging = () => Date.now() - ctlDragAt < 3000;

const ctlDisplay = () => (control && !control.isDestroyed() ? screen.getDisplayMatching(control.getBounds()) : null);

// Окно вывода на мониторе: без кнопки «свернуть»; свернулось (Win+D) — сразу назад, без фокуса
function guardWin(win, displayId) {
  win.setMinimizable(false);
  win.on('minimize', () => setTimeout(() => guardRestore(win, displayId), 0));
}
function guardRestore(win, displayId) {
  if (win.isDestroyed() || !win.isMinimized()) return;
  const ctl = ctlDisplay();
  if (ctl && ctl.id === displayId) return; // на монитор программы не возвращаем
  win.showInactive();
  if (!isFull(win)) fullOn(win);
}

// Открыли/закрыли вывод, поменяли настройку — включить или выключить проверку
function guardSync() {
  const any = guardWins().length > 0;
  if (any && !guardTimer) guardTimer = setInterval(guardTick, 250);
  if (!any && guardTimer) { clearInterval(guardTimer); guardTimer = null; }
  guardTick();
}

function guardTick() {
  const ctl = ctlDisplay();
  const shows = new Set();
  const all = screen.getAllDisplays();
  const lost = []; // окна, которым здесь не место, — закрыть
  for (const { win, display } of guardWins()) {
    const mine = !!ctl && ctl.id === display;
    const home = all.find((d) => d.id === display);
    if (!home || all.length < 2 || (mine && !ctlDragging())) { lost.push(win); continue; }
    // Окно не на своём мониторе (Windows перенесла при отключении или смене расположения): вернуть, за 1 с не вышло — закрыть
    if (!mine && win.isVisible() && !win.isMinimized() && screen.getDisplayMatching(win.getBounds()).id !== display) {
      win.strayN = (win.strayN || 0) + 1;
      if (win.strayN > 4) { lost.push(win); continue; }
      if (win.isAlwaysOnTop()) win.setAlwaysOnTop(false); // пока не вернулось — не поверх программы
      if (!IS_MAC && win.isFullScreen()) win.setFullScreen(false);
      win.setBounds(home.bounds);
      fullOn(win);
      continue;
    }
    win.strayN = 0;
    if (win.isAlwaysOnTop() === mine) { if (mine) win.setAlwaysOnTop(false); else win.setAlwaysOnTop(true, IS_MAC ? MAC_LEVEL : 'floating'); }
    if (mine) continue;
    shows.add(display);
    guardRestore(win, display);
    if (IS_MAC && !win.isMinimized() && !isFull(win)) fullOn(win); // macOS сдвинула окно (сменили разрешение, мониторы)
  }
  guardCursor(shows, ctl);
  if (lost.length) guardDrop(lost);
}

// Закрыть окна вывода, оказавшиеся на мониторе программы. Выходы экранов откроются снова сами, когда их монитор вернётся
function guardDrop(wins) {
  let ch = false;
  for (const [key, x] of screenWins) if (wins.includes(x.win)) { screenWins.delete(key); closeScreenWin(x); ch = true; }
  if (ch) sendScreensState();
  guardSync();
}

// Снять рамку и частую проверку
function guardFree() {
  if (guardFast) { clearInterval(guardFast); guardFast = null; }
  if (guardClipped && user32 && user32.clip) user32.clip(null);
  guardClipped = false;
  guardOkPos = null;
}

function guardCursor(shows, ctl) {
  const api = guardCfg.cursor && shows.size && ctl ? guardApi() : null;
  if (!api) return guardFree();
  const disp = screen.getAllDisplays();
  // в пикселях экрана — их понимают ClipCursor и SetCursorPos; на Mac курсор считается в тех же точках, что и мониторы
  const phys = (d) => (IS_MAC ? d.bounds : screen.dipToScreenRect(null, d.bounds));
  const bad = disp.filter((d) => shows.has(d.id)).map(phys);
  const ok = disp.filter((d) => !shows.has(d.id)).map(phys);
  if (!bad.length || !ok.length) return guardFree();
  const inBad = (p) => bad.some((r) => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height);
  const c = phys(ctl);
  const home = { x: Math.round(c.x + c.width / 2), y: Math.round(c.y + c.height / 2) };
  const p = {};
  if (api.getPos(p) && inBad(p)) api.setPos(home.x, home.y); // курсор был на экране показа — в центр монитора программы
  // Рамка — прямоугольник вокруг остальных мониторов
  const box = {
    left: Math.min(...ok.map((r) => r.x)), top: Math.min(...ok.map((r) => r.y)),
    right: Math.max(...ok.map((r) => r.x + r.width)), bottom: Math.max(...ok.map((r) => r.y + r.height)),
  };
  // На Mac рамки для курсора нет — всегда возвращаем курсор назад
  const cross = !api.clip || bad.some((r) => r.x < box.right && r.x + r.width > box.left && r.y < box.bottom && r.y + r.height > box.top);
  if (!cross) {
    if (guardFast) { clearInterval(guardFast); guardFast = null; }
    const now = {};
    api.getClip(now);
    if (now.left !== box.left || now.top !== box.top || now.right !== box.right || now.bottom !== box.bottom) api.clip(box);
    guardClipped = true;
    return;
  }
  // Рамкой не обойтись (экран показа между мониторами) — возвращаем курсор назад, как только он туда попал
  if (guardClipped && api.clip) { api.clip(null); guardClipped = false; }
  if (guardFast) clearInterval(guardFast);
  guardFast = setInterval(() => {
    const q = {};
    if (!api.getPos(q)) return;
    if (!inBad(q)) { guardOkPos = q; return; }
    const back = guardOkPos && !inBad(guardOkPos) ? guardOkPos : home;
    api.setPos(back.x, back.y);
  }, 16);
}

/* ---------- Окно «Картинка» (editor.html): правка фото; слайды — в редакторе тем главного окна ---------- */

// payload: { image, target, ui } — окно правит копию картинки,
// а по «Сохранить» отдаёт результат окну оператора, которое хранит библиотеку
function openEditor(payload) {
  if (editor && !editor.isDestroyed()) {
    editor.webContents.send('editor:load', payload);
    if (editor.isMinimized()) editor.restore();
    editor.focus();
    return;
  }
  editor = new BrowserWindow({
    width: 1400, height: 880, minWidth: 1000, minHeight: 640,
    backgroundColor: '#051822',
    autoHideMenuBar: true,
    title: uiT('Картинка') + ' — ' + SHORT_NAME,
    icon: APP_ICON,
    webPreferences,
  });
  keepKeyboard(editor);
  focusBackOnClose(editor);
  editor.loadFile('editor.html');
  editor.webContents.once('did-finish-load', () => editor.webContents.send('editor:load', payload));
  editor.on('closed', () => { editor = null; });
}

// Безопасное имя файла для сохранённой картинки
const safeName = (s) => String(s || 'картинка').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80);

let skipCloseAsk = false; // закрыть без вопроса (установка обновления)
function createControl() {
  control = new BrowserWindow({
    width: 1360, height: 860, minWidth: 1000, minHeight: 600,
    backgroundColor: '#0F1420', // цвет заставки — окно открывается без вспышки
    show: false, // покажем, когда загрузится (заставка createSplash → revealControl)
    icon: APP_ICON,
    autoHideMenuBar: true,
    title: SHORT_NAME,
    webPreferences,
  });
  // Панель задач Windows: короткое имя и наш значок (и у закреплённой кнопки).
  // Значок закреплённой кнопки Windows читает сама, когда программа закрыта, а внутрь app.asar
  // она заглянуть не может (был «пустой файл») — в установленной программе берём значок из самого exe.
  if (process.platform === 'win32') {
    const args = app.isPackaged ? '' : ` "${app.getAppPath()}"`;
    control.setAppDetails({
      appId: APP_ID, appIconPath: app.isPackaged ? process.execPath : APP_ICON, appIconIndex: 0,
      relaunchCommand: `"${process.execPath}"${args}`, relaunchDisplayName: SHORT_NAME,
    });
  }
  keepKeyboard(control);
  // Масштаб интерфейса (Ctrl+ / Ctrl−, renderer.js: uiZoomSet) — только у этого окна: обычный режим Chromium один
  // на все окна программы, и вместе с ним увеличивался бы вывод в зал
  control.webContents.setZoomMode('isolated');
  // Удалённый режим (workplace.js): всё, что главный процесс шлёт окну оператора, — и управляющему компьютеру B;
  // на B само окно в это время получает события компьютера A, а свои — только CLIENT_OWN (обновление, вопрос о закрытии…)
  {
    const wc = control.webContents;
    const send0 = wc.send.bind(wc);
    controlSend0 = (ch, d) => { if (!wc.isDestroyed()) send0(ch, d); };
    wc.send = (ch, ...a) => {
      wp.hostEvent(ch, a[0]);
      if (wp.isClient() && !wp.clientOwn(ch)) return;
      send0(ch, ...a);
    };
  }
  control.loadFile('index.html');
  // Упала страница окна программы (не сама программа): открываем её заново — экраны зала при этом не гаснут.
  // Падает раз за разом (больше 3 за минуту) — не крутимся
  let crashes = [];
  control.webContents.on('render-process-gone', (_e, d) => {
    if (!d || d.reason === 'clean-exit' || closingHidden) return;
    crashes = crashes.filter((t) => Date.now() - t < 60000).concat(Date.now());
    if (crashes.length > 3) return;
    setTimeout(() => { if (control && !control.isDestroyed()) control.webContents.reload(); }, 300);
  });
  // Окно программы перенесли на другой монитор: там выводить нельзя — выходы экранов оттуда уходят (и возвращаются,
  // когда окно уберут), вывод зала закрывается; список мониторов в окне программы обновляется
  const ctlPlaced = () => {
    if (!control || control.isDestroyed()) return;
    const c = ctlDisplay();
    ctlAt = c ? c.id : null;
    syncScreens();
    sendDisplays();
  };
  let ctlAt = null;
  let ctlMoveT = null;
  control.on('will-move', () => { ctlDragAt = Date.now(); });
  control.on('moved', () => { ctlDragAt = 0; ctlPlaced(); });
  // Перенесла сама Windows (монитор отключили, Win+Shift+стрелка) — 'moved' не приходит, только 'move'
  control.on('move', () => {
    clearTimeout(ctlMoveT);
    ctlMoveT = setTimeout(() => {
      if (!control || control.isDestroyed() || ctlDragging()) return;
      const c = ctlDisplay();
      if (c && c.id !== ctlAt) ctlPlaced();
    }, 200);
  });
  // Перед выходом спрашиваем, чтобы случайно не закрыть программу посреди служения
  let confirmed = false;
  let hung = false; // окно программы не отвечает — закрываем без вопроса
  control.on('unresponsive', () => { hung = true; });
  control.on('responsive', () => { hung = false; });
  control.on('close', (e) => {
    if (confirmed || skipCloseAsk) return;
    // Окно программы зависло или не загрузилось — спросить некому, закрываем
    const wc = control.webContents;
    if (wc.isCrashed() || wc.isLoading() || hung) return;
    e.preventDefault();
    // Свой вопрос в окне программы (renderer.js: onAskClose) — без системного звука Windows
    if (control.isMinimized()) control.restore();
    control.focus();
    wc.send('app:ask-close');
  });
  // Ответ «Закрыть программу» из своего окна вопроса
  ipcMain.removeHandler('app:close-ok');
  ipcMain.handle('app:close-ok', () => {
    if (!control || control.isDestroyed()) return;
    confirmed = true;
    control.close();
  });
  // «Закрыть» нажато: окна убираем сразу, а запись в репозиторий и облако (renderer.js) идёт уже без окон.
  // Скрытое окно не притормаживаем — иначе его таймеры раз в секунду и сохранение тянется дольше
  ipcMain.removeHandler('app:closing');
  ipcMain.handle('app:closing', () => {
    if (!control || control.isDestroyed()) return;
    closingHidden = true;
    try { control.webContents.setBackgroundThrottling(false); } catch { /* не страшно */ }
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.hide();
  });
  control.on('closed', () => {
    control = null;
    if (guardTimer) { clearInterval(guardTimer); guardTimer = null; }
    guardFree(); // курсор снова ходит везде
    if (editor && !editor.isDestroyed()) editor.destroy();
    for (const x of screenWins.values()) closeScreenWin(x);
    screenWins.clear();
    for (const w of floatWins.values()) if (!w.isDestroyed()) w.destroy();
    floatWins.clear();
    // Пока программа дописывала данные без окон, её запустили снова — откроется после выхода (не во время установки обновления)
    if (relaunchAfter && !updWillInstall()) app.relaunch();
    app.quit();
  });
}

/* Починка ярлыков Windows (панель задач, «Пуск», рабочий стол) — при каждом запуске установленной программы.
   Старые версии называли окно в Windows иначе, чем ярлыки установщика, и давали закреплённой кнопке значок
   из app.asar: после закрытия кнопка становилась «пустым файлом», а после обновления могла не запускаться.
   Чиним только свои ярлыки (ведут на multiplayerSHOW.exe): путь к exe, значок из exe, имя APP_ID.
   Ярлык другой установленной копии (её exe на месте) не трогаем. */
function fixShortcuts() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  const exe = process.execPath;
  const exeName = path.basename(exe).toLowerCase();
  const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  const roam = app.getPath('appData');
  const pinned = path.join(roam, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned');
  const dirs = [path.join(pinned, 'TaskBar'), path.join(pinned, 'StartMenu'),
    path.join(roam, 'Microsoft', 'Windows', 'Start Menu', 'Programs'), app.getPath('desktop')];
  let fixed = 0;
  for (const dir of dirs) {
    let names;
    try { names = fs.readdirSync(dir).filter((n) => /\.lnk$/i.test(n)); } catch { continue; }
    for (const n of names) {
      const file = path.join(dir, n);
      let l;
      try { l = shell.readShortcutLink(file); } catch { continue; }
      const t = l.target || '';
      if (!t || path.basename(t).toLowerCase() !== exeName) continue; // чужой ярлык
      if (!same(t, exe) && fs.existsSync(t)) continue; // другая копия программы
      // значок внутри app.asar Windows не видит (проверка до existsSync: Electron «видит» файлы в asar)
      const iconBad = !!l.icon && (/\.asar([\\/]|$)/i.test(l.icon) || !fs.existsSync(l.icon));
      if (same(t, exe) && l.appUserModelId === APP_ID && !iconBad) continue; // всё в порядке
      try {
        shell.writeShortcutLink(file, 'update', { target: exe, cwd: path.dirname(exe), icon: exe, iconIndex: 0, appUserModelId: APP_ID });
        fixed++;
      } catch { /* нет прав на ярлык — пропускаем */ }
    }
  }
  // Windows перечитает значки (иначе до перезагрузки может показывать старый «пустой»)
  if (fixed) execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'ie4uinit.exe'), ['-show'], () => {});
}

/* ---------- Заставка при запуске (brand/splash-win.html) ----------
   Прозрачное окно без рамки над рабочим столом: иконки инструментов перекидываются, в конце — значок MP Show.
   Главное — скорость: окно программы скрыто только пока грузится (splash.js → app:ready). Как только готово —
   заставка пропускает оставшиеся иконки и быстро показывает значок с надписью (~0,7 с), потом окно открывается.
   Если что-то зависло — через 15 с всё равно. */
let splashWin = null;
function createSplash() {
  const W = 640, H = 360;
  const b = control && !control.isDestroyed() ? control.getBounds() : screen.getPrimaryDisplay().workArea;
  splashWin = new BrowserWindow({
    x: Math.round(b.x + (b.width - W) / 2), y: Math.round(b.y + (b.height - H) / 2), width: W, height: H,
    frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, movable: false, focusable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, show: false, icon: APP_ICON,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  splashWin.setIgnoreMouseEvents(true);
  splashWin.on('closed', () => { splashWin = null; });
  splashWin.loadFile(path.join(__dirname, 'brand', 'splash-win.html'));
  splashWin.once('ready-to-show', () => { if (splashWin && !(control && control.isVisible())) splashWin.showInactive(); });
  const t0 = Date.now();
  new Promise((ok) => { ipcMain.once('app:ready', ok); setTimeout(ok, 15000); }).then(() => {
    if (process.env.MPS_SPLASH_LOG) console.log(`[splash] окно программы готово через ${Date.now() - t0} мс`);
    revealControl();
  });
}
async function revealControl() {
  const s = splashWin;
  // Программа готова: заставка быстро досматривается до значка MP Show (window.finish) — его видно хотя бы мгновение;
  // ждём не больше 1,6 с, что бы ни случилось с окном заставки
  if (s && !s.isDestroyed()) {
    const wc = s.webContents;
    await Promise.race([
      (async () => {
        if (wc.isLoading()) await new Promise((ok) => wc.once('did-finish-load', ok));
        await wc.executeJavaScript('window.finish ? window.finish() : 0');
      })().catch(() => {}),
      new Promise((ok) => setTimeout(ok, 1600)),
    ]);
  }
  if (control && !control.isDestroyed() && !control.isVisible()) {
    // Скрытое окно не рисуется: Windows сначала показал бы старый кадр. Показываем прозрачным, ждём, пока
    // страница нарисуется заново (два кадра, не дольше 300 мс), и только тогда делаем видимым
    control.setOpacity(0);
    control.show(); control.focus();
    await Promise.race([
      control.webContents.executeJavaScript('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))').catch(() => {}),
      new Promise((ok) => setTimeout(ok, 300)),
    ]);
    if (!control.isDestroyed()) control.setOpacity(1);
  }
  if (!s || s.isDestroyed()) return;
  s.webContents.executeJavaScript('window.bye && window.bye()').catch(() => {});
  setTimeout(() => { if (!s.isDestroyed()) s.close(); }, 340);
}

app.whenReady().then(() => {
  // Mac: программу запустили прямо из образа .dmg или из «Загрузок» — предложить переместить в «Программы»
  // (оттуда она обновляется сама; с образа — нет). Язык окна ещё неизвестен — по языку системы
  if (process.platform === 'darwin' && app.isPackaged && !app.isInApplicationsFolder()) {
    const loc = String(app.getLocale() || '').slice(0, 2);
    const T = { ru: ['Переместить multiplayerSHOW в папку «Программы»?', 'Оттуда программа запускается как обычно и обновляется сама.', 'Переместить', 'Не сейчас'],
      et: ['Teisaldada multiplayerSHOW kausta „Rakendused“?', 'Sealt käivitub programm tavapäraselt ja uueneb ise.', 'Teisalda', 'Mitte praegu'],
      en: ['Move multiplayerSHOW to the Applications folder?', 'From there it starts as usual and updates itself.', 'Move', 'Not now'] }[loc === 'ru' || loc === 'et' ? loc : 'en'];
    const r = dialog.showMessageBoxSync({ type: 'question', message: T[0], detail: T[1], buttons: [T[2], T[3]], defaultId: 0, cancelId: 1 });
    if (r === 0) {
      try { if (app.moveToApplicationsFolder()) return; } catch (err) { console.warn('Не удалось переместить в «Программы»:', err.message); }
    }
  }
  // Mac: своё меню вместо стандартного Electron — без «Перезагрузить» (⌘R), инструментов разработчика и «Закрыть окно» (⌘W),
  // чтобы случайное нажатие не оборвало показ. «Правка» нужна: без неё ⌘C/⌘V/⌘Z не работают в полях ввода
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'services' }, { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] },
      { role: 'editMenu' },
      { role: 'windowMenu', submenu: [{ role: 'minimize', registerAccelerator: false }, /* ⌘M в программе — «Играть / пауза» */ { role: 'zoom' }, { type: 'separator' }, { role: 'front' }] },
    ]));
  }
  createControl();
  createSplash();
  setTimeout(() => { try { fixShortcuts(); } catch { /* не мешать работе */ } }, 5000);

  const displaysCheck = () => {
    // Если выбранный монитор отключили (или остался только монитор программы) — закрываем вывод.
    // Сначала закрыть, потом сообщить список: иначе окно программы перенесло бы открытый вывод на другой монитор
    syncScreens(); // выходы экранов: монитор отключили — окно закрывается, подключили снова — открывается
    sendDisplays();
  };
  let displaysT = [];
  const onDisplaysChanged = () => {
    displaysCheck();
    // Windows ещё секунду-две переставляет окна и мониторы — проверить, когда всё встанет
    displaysT.forEach(clearTimeout);
    displaysT = [700, 2500].map((ms) => setTimeout(displaysCheck, ms));
  };
  screen.on('display-added', onDisplaysChanged);
  screen.on('display-removed', onDisplaysChanged);
  screen.on('display-metrics-changed', onDisplaysChanged); // расположение, разрешение, главный монитор

  ipcMain.handle('displays:get', () => listDisplays());

  ipcMain.handle('media:pick', async (_e, opts) => {
    const res = await dialog.showOpenDialog(control, {
      title: 'Добавить файлы',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Все поддерживаемые файлы', extensions: ALL_EXT },
        { name: 'Фото и SVG', extensions: EXT.image },
        { name: 'Видео', extensions: EXT.video },
        { name: 'HTML', extensions: EXT.html },
        { name: 'Презентации (PowerPoint, PDF)', extensions: EXT.presentation },
        { name: 'Музыка', extensions: EXT.audio },
      ],
    });
    return res.canceled ? { items: [], errors: [] } : describeFiles(res.filePaths, opts);
  });

  ipcMain.handle('media:describe', (_e, paths, opts) => describeFiles(paths, opts));


  // Заставка от выгорания OLED (Настройки → Показ): только на мониторе окна оператора
  ipcMain.handle('saver:set', (_e, cfg) => saverSet(cfg));
  ipcMain.handle('saver:test', () => saverShow(true));
  // «Настроить…» у заставки Windows — её собственное окно настроек (текст, папка с фото и т. п.)
  // Защита экранов показа (Настройки → Общие): не пускать курсор на мониторы вывода
  ipcMain.handle('guard:set', (_e, cfg) => { guardCfg = { cursor: !(cfg && cfg.cursor === false) }; guardSync(); });
  app.on('will-quit', guardFree);

  ipcMain.handle('output:settings', (_e, st) => {
    outputSettings = { resW: Number(st.resW) || 0, resH: Number(st.resH) || 0 };
    wp.watchEvent('output:settings', outputSettings);
  });

  ipcMain.handle('output:show', (_e, payload) => {
    current[payload.layer || ''] = payload.content;
    toOutputs('output:show', payload);
  });

  ipcMain.handle('output:clear', (_e, payload) => {
    if (payload && payload.layer) delete current[payload.layer]; else current = {};
    toOutputs('output:clear', payload || {});
  });

  // Слои: порядок, видимость, прозрачность, громкость ({ defs }) или команда слою ({ layer, cmd: 'play'|'pause' })
  ipcMain.handle('output:layers', (_e, msg) => {
    if (msg && Array.isArray(msg.defs)) currentLayers = msg.defs;
    toOutputs('output:layers', msg || {});
  });

  // Проигрыватель в окне оператора: пауза, перемотка, громкость видео на выводе
  ipcMain.handle('output:video', (_e, msg) => {
    msg = msg || {};
    if (msg.cmd === 'volume' || msg.cmd === 'sink') videoAudio[msg.cmd] = msg;
    return toOutputs('output:video', msg);
  });

  /* Видео в новом окне или в только что включённом экране (сцена, «Сцена» по макросу) догоняет то же видео,
     что уже идёт в других окнах (scene.js: catchUp/videoAt) — экраны идут вместе, а не с начала. Сначала окна вывода, потом окно оператора */
  ipcMain.handle('video:clock', async (e, src, mode) => {
    // 'follow' — постоянная подстройка (scene.js: followTick): образец только зал, список адресов → { map }
    // Образец — окно зала, а если его нет (один монитор) — «Предпросмотр» окна оператора (оттуда звук и проигрыватель)
    if (mode === 'follow') {
      const hall = [...screenWins.values()].find((x) => x.kind !== 'ndi' && !x.win.isDestroyed() && ((screensCfg && screensCfg.screens) || []).some((s) => s.id === x.screen && s.mode === 'program' && s.sound && s.channel !== '2'));
      const m = hall ? hall.win : control && !control.isDestroyed() ? control : null;
      if (!m) return { none: true };
      if (e.sender === m.webContents) return { self: true };
      const code = `(typeof Scene !== 'undefined' && Scene.videoTimes) ? Scene.videoTimes(${JSON.stringify((Array.isArray(src) ? src : []).map(String))}) : null`;
      const map = await Promise.race([m.webContents.executeJavaScript(code, false).catch(() => null), new Promise((ok) => setTimeout(() => ok(null), 400))]);
      return map ? { map } : { none: true };
    }
    const code = `(typeof Scene !== 'undefined' && Scene.videoAt) ? Scene.videoAt(${JSON.stringify(String(src || ''))}) : null`;
    const wins = [...outWins(), control].filter((w) => w && !w.isDestroyed() && w.webContents !== e.sender);
    const ask = (w) => Promise.race([w.webContents.executeJavaScript(code, false).catch(() => null), new Promise((ok) => setTimeout(() => ok(null), 400))]);
    const res = await Promise.all(wins.map(ask));
    return res.find((r) => r && Number.isFinite(r.t)) || null;
  });

  // opts.animFrom — с какой фигуры начинается новое (его выводят с анимацией прорисовки); opts.at — когда начинается каждая новая фигура, мс
  ipcMain.handle('output:ink', (_e, shapes, opts) => {
    currentInk = Array.isArray(shapes) && shapes.length ? shapes : null;
    const anim = opts && Number.isInteger(opts.animFrom) && currentInk;
    toOutputs('output:ink', anim ? { shapes: currentInk, animFrom: opts.animFrom, ...(Array.isArray(opts.at) ? { at: opts.at } : {}) } : currentInk);
  });

  // Крупный план (Быстрая анимация): view = { x, y, z } или null — весь слайд; ms — длительность наплыва
  ipcMain.handle('output:view', (_e, view, ms) => {
    currentView = view && view.z > 1 ? { x: +view.x, y: +view.y, z: +view.z } : null;
    toOutputs('output:view', { view: currentView, ms: Math.max(0, Number(ms) || 0) });
  });

  // Стоп-кадр: on — включить/отменить (null — только узнать), by — кто ('' — сама программа, 'op' — пульт на планшете)
  // by: '' — окно этого компьютера; с управляющего ноутбука или планшета — 'wp' (окну A — сказать, кто включил)
  ipcMain.handle('output:freeze', (_e, on, by) => (on == null ? frozen : freezeSet(on, by || (wp.fromPeer() ? 'wp' : ''))));
  ipcMain.handle('ui:zoom', (e, f) => {
    if (!control || control.isDestroyed() || e.sender !== control.webContents) return 0;
    const z = Math.min(2, Math.max(0.5, Number(f) || 1));
    e.sender.setZoomFactor(z);
    return z;
  });
  ipcMain.handle('output:freezeSnap', (e, sid, fresh, alpha) => freezeSnap(e, sid, fresh, alpha));
  // «Предпросмотр» в окне оператора тоже замирает: снимок его места в окне (r — прямоугольник в CSS-пикселях)
  ipcMain.handle('output:freezePrev', async (e, r) => {
    if (!r || !(r.width > 0) || !(r.height > 0)) return null;
    try {
      const z = e.sender.getZoomFactor() || 1; // масштаб интерфейса: CSS-пиксели → точки окна
      const img = await e.sender.capturePage({ x: Math.round(r.x * z), y: Math.round(r.y * z), width: Math.round(r.width * z), height: Math.round(r.height * z) });
      return img.isEmpty() ? null : 'data:image/jpeg;base64,' + img.toJPEG(92).toString('base64');
    } catch { return null; }
  });

  /* ---------- Экраны и сцены ---------- */

  // Настройки всех экранов и применённые сцены: окна открываются/закрываются, каждому — новые настройки
  ipcMain.handle('screens:config', (_e, cfg) => {
    // Окно, которое только управляет (удалённый режим), второго показа не ведёт — его картинка остаётся прежней (show2.js)
    const prog2 = screensCfg && screensCfg.prog2;
    screensCfg = cfg && typeof cfg === 'object' ? cfg : null;
    if (screensCfg && !screensCfg.prog2 && prog2) screensCfg.prog2 = prog2;
    syncScreens();
    if (screensCfg) toOutputs('screen:config', screensCfg);
  });
  ipcMain.handle('screens:stage', (_e, info) => {
    screenStage = info || null;
    toOutputs('screen:stage', screenStage);
  });
  ipcMain.handle('screens:float', (_e, m) => openFloatWin(m || {}));
  ipcMain.handle('screens:state', () => [...screenWins.entries()].map(([key, x]) => ({ key, screen: x.screen, kind: x.kind })));
  ipcMain.handle('screens:focus', (_e, key) => {
    const x = screenWins.get(key);
    if (x && !x.win.isDestroyed() && x.kind === 'window') { if (x.win.isMinimized()) x.win.restore(); x.win.focus(); }
  });

  /* ---------- Редактор ---------- */

  ipcMain.handle('editor:open', (_e, payload) => openEditor(payload));

  // Редактор сохранил песню, слайды, темы или картинку — передаём окну оператора
  ipcMain.handle('editor:save', (_e, msg) => {
    if (control && !control.isDestroyed()) control.webContents.send('editor:saved', msg);
  });

  // Окно оператора поменяло темы — редактор должен знать
  ipcMain.handle('editor:themes', (_e, themes) => {
    if (editor && !editor.isDestroyed()) editor.webContents.send('editor:themes', themes);
  });

  ipcMain.handle('file:pick', async (e, opts) => {
    const kinds = (opts && opts.kinds) || ['image'];
    const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: (opts && opts.title) || 'Выбрать файл',
      properties: ['openFile'].concat(opts && opts.multi ? ['multiSelections'] : []),
      filters: [{ name: 'Подходящие файлы', extensions: kinds.flatMap((k) => EXT[k] || []) }],
    });
    return res.canceled ? [] : Promise.all(res.filePaths.map((p) => (kindOf(p) === 'html' ? htmlItem(p, 1152, 648).catch(() => null) : toItem(p, kindOf(p))))).then((l) => l.filter(Boolean));
  });

  // HTML: снимок страницы под размер объекта; код страницы из буфера или окна — в файл программы
  const htmlSize = (v, d) => Math.round(Math.min(3840, Math.max(16, Number(v) || d)));
  ipcMain.handle('html:shot', (_e, { path: p, w, h }) => (kindOf(String(p)) === 'html' ? htmlShot(String(p), htmlSize(w, 1920), htmlSize(h, 1080)) : null));
  ipcMain.handle('html:file', (_e, p) => (kindOf(String(p)) === 'html' ? htmlItem(String(p), 1152, 648).catch(() => null) : null)); // файл, брошенный на слайд
  ipcMain.handle('html:save', async (_e, { code, name, w, h }) => {
    let s = String(code || '').trim();
    if (!s || s.length > 20e6) return null;
    // Кусок кода без страницы — по центру, на прозрачном фоне
    if (!/<html[\s>]|<!doctype/i.test(s)) s = '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}body{display:grid;place-items:center;font-family:"Segoe UI",sans-serif;color:#fff}</style></head><body>' + s + '</body></html>';
    else if (!/<meta[^>]+charset/i.test(s)) s = s.replace(/<head[^>]*>/i, '$&<meta charset="utf-8">');
    const file = path.join(htmlDir(), crypto.createHash('sha1').update(s).digest('hex').slice(0, 16) + '.html');
    fs.writeFileSync(file, s);
    return { ...(await htmlItem(file, htmlSize(w, 1920), htmlSize(h, 1080))), name: name || 'HTML' };
  });

  // Картинка для редактора в виде data: URL (картинку с file:// холст не дал бы сохранить)
  ipcMain.handle('image:load', (_e, file) => {
    const ext = path.extname(String(file)).slice(1).toLowerCase();
    if (!EXT.image.includes(ext)) return null;
    const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : 'image/' + ext;
    try { return `data:${mime};base64,` + fs.readFileSync(file).toString('base64'); } catch { return null; }
  });

  // Картинка из редактора: в папку программы или (saveAs) куда скажет пользователь
  ipcMain.handle('image:save', async (e, { dataUrl, name, saveAs }) => {
    const buf = Buffer.from(String(dataUrl).replace(/^data:image\/png;base64,/, ''), 'base64');
    let file;
    if (saveAs) {
      const res = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
        title: 'Сохранить картинку', defaultPath: safeName(name) + '.png', filters: [{ name: 'PNG', extensions: ['png'] }],
      });
      if (res.canceled || !res.filePath) return null;
      file = res.filePath;
    } else {
      const dir = path.join(app.getPath('userData'), 'images');
      fs.mkdirSync(dir, { recursive: true });
      file = path.join(dir, `${safeName(name)}-${Date.now().toString(36)}.png`);
    }
    fs.writeFileSync(file, buf);
    return toItem(file, 'image');
  });

  /* ---------- Аудиоредактор (audioeditor.js): прочитать файл, сохранить готовый WAV ---------- */
  ipcMain.handle('audio:read', (_e, file) => {
    try { return fs.readFileSync(file); } catch { return null; }
  });
  // Исходник не трогаем: обычное сохранение — копией в media/; saveAs — куда скажет пользователь (dir — папка по умолчанию)
  ipcMain.handle('audio:save', async (e, { bytes, name, saveAs, dir }) => {
    let file;
    if (saveAs) {
      const res = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
        title: 'Сохранить аудио', defaultPath: path.join(dir || app.getPath('music'), safeName(name) + '.wav'),
        filters: [{ name: 'WAV', extensions: ['wav'] }],
      });
      if (res.canceled || !res.filePath) return null;
      file = res.filePath;
    } else {
      const d = path.join(app.getPath('userData'), 'media');
      fs.mkdirSync(d, { recursive: true });
      file = path.join(d, `${safeName(name)}-${Date.now().toString(36)}.wav`);
    }
    try { fs.writeFileSync(file, Buffer.from(bytes)); } catch (err) { return { error: String(err.message || err) }; }
    return toItem(file, 'audio', saveAs ? path.basename(file).replace(/\.wav$/i, '') : String(name || 'Аудио'));
  });

  /* ---------- Данные: репозиторий (ниже) и старые резервные копии ----------
     Старая копия — папка «multiplayerSHOW — копия <дата>» с manifest.json, local.json, library.json,
     bibles/ и media/. Делать их больше нельзя (вместо них репозиторий), но восстановить — можно. */

  ipcMain.handle('data:open', () => shell.openPath(app.getPath('userData')));
  ipcMain.handle('data:path', () => app.getPath('userData'));
  /* «Удалить все данные программы» (wipe.js): уборщик — тот же исполняемый файл в режиме Node — ждёт выхода
     программы и стирает папку данных, ссылку со старым именем, кэш обновлений (и на Mac — кэши/настройки в Library).
     Программа закрывается без сохранения: всё равно всё стирается. MPS_WIPE_DRY=1 — только вернуть список (проверка) */
  ipcMain.handle('data:wipe', () => {
    const wipe = require('./wipe.js');
    // проверка на копии (MPS_APPDATA / MPS_USER_DATA): настоящие %APPDATA% и %LOCALAPPDATA% не трогаем
    const test = process.env.MPS_APPDATA || process.env.MPS_USER_DATA;
    const appData = test ? (process.env.MPS_APPDATA || path.dirname(app.getPath('userData'))) : app.getPath('appData');
    const o = { userData: app.getPath('userData'), appData, localAppData: test ? appData : process.env.LOCALAPPDATA,
      home: test ? appData : os.homedir(), platform: process.platform, appId: 'org.multiplayershow.app', productName: 'multiplayerSHOW', pkgName: 'mp-show' };
    const paths = wipe.targets(o).filter((p) => wipe.safe(p, o));
    if (process.env.MPS_WIPE_DRY) return { ok: true, dry: true, paths };
    try {
      const ch = require('child_process').spawn(process.execPath, ['-e', wipe.helperCode()], {
        detached: true, stdio: 'ignore', windowsHide: true,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', MPS_WIPE: JSON.stringify({ pid: process.pid, paths, log: process.env.MPS_WIPE_LOG }) },
      });
      ch.unref();
    } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
    updCancel();
    relaunchAfter = false;
    setTimeout(() => {
      for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.destroy();
      app.quit();
    }, 150);
    return { ok: true, paths };
  });
  ipcMain.handle('app:version', () => app.getVersion());
  // Громкость Windows (кнопки громкости планшета «MP Планшет»): sysvol.js — фоновый PowerShell с Core Audio
  ipcMain.handle('sys:volume', (_e, op, n) => (op === 'step' ? sysvol.step(n) : op === 'set' ? sysvol.set(n) : op === 'mute' ? sysvol.mute() : sysvol.get()));
  app.on('will-quit', sysvol.stop);
  // Музыка других программ (sysplayer.js). Следить или нет, решает окно этого компьютера; второй компьютер и планшет
  // (wp.fromPeer) только спрашивают, что играет, — выключить слежение здесь они не могут
  const sysMediaSend = (x) => { if (control && !control.isDestroyed()) control.webContents.send('sysmedia', x); };
  ipcMain.handle('sysmedia:watch', (_e, on) => (wp.fromPeer() ? sysmedia.again() : sysmedia.watch(!!on, APP_ID, sysMediaSend)));
  ipcMain.handle('sysmedia:cmd', (_e, x) => sysmedia.cmd(x));
  app.on('will-quit', sysmedia.stop);
  // Производительность: железо, какая видеокарта рисует, память и процессор по частям программы; режим
  ipcMain.handle('perf:info', () => perf.info(app, BrowserWindow));
  perf.watch(app); // графики нагрузки за последние 10 минут
  ipcMain.handle('perf:mode', (_e, m) => perf.setMode(m));
  ipcMain.handle('perf:restart', () => { app.relaunch(); app.quit(); });
  ipcMain.handle('perf:gpuHigh', () => perf.setGpuPref()); // «Исправить» в уведомлении о видеокарте

  /* ---------- Обновление программы: новые версии с GitHub (Releases), только в установленной программе.
     Само ничего не качается: окно говорит, можно ли (`update:config` ← settings.updAuto).
     auto — проверка при запуске и раз в 6 часов (таймер в окне), найденная версия качается в фоне и ставится
       при закрытии программы (это и есть согласие — галочка «Обновлять автоматически»).
     без auto — только кнопка «Проверить»; скачать — по кнопке «Скачать и установить», поставить — «Перезапустить и обновить».
     Состояние upd: { state: dev|checking|none|available|loading|ready|error, version, percent, error,
       phase: check|download|install — где ошибка, manual — проверку запросил человек, info — что нового }. ---------- */
  let upd = { state: app.isPackaged ? '' : 'dev' };
  let au = null;
  // Mac: качаем и ставим сами (macupdate.js) — штатная установка macOS требует подписи Apple
  const MACUPD = process.platform === 'darwin';
  const macUpd = MACUPD ? require('./macupdate') : null;
  let macInfo = null;      // что нашёл electron-updater (latest-mac.yml)
  let macNew = null;       // путь к скачанной и проверенной новой .app
  let macOnQuit = false;   // поставить при выходе
  updWillInstall = () => (MACUPD ? !!(macNew && macOnQuit) : !!(au && au.autoInstallOnAppQuit));
  updCancel = () => { if (au) au.autoInstallOnAppQuit = false; macOnQuit = false; };
  if (MACUPD) app.on('will-quit', () => { if (macNew && macOnQuit) { macUpd.install(macNew, false); macNew = null; } });
  let updAuto = false;     // из настроек окна
  let updWanted = false;   // человек сам нажал «Скачать и установить»
  const updErr = (err) => String((err && err.message) || err || 'ошибка').split('\n')[0].slice(0, 300);
  const updSend = (s) => {
    upd = { ...upd, ...s };
    if (control && !control.isDestroyed()) control.webContents.send('update:state', upd);
  };
  // Что нового: GitHub отдаёт HTML описания выпуска — в окно идёт только текст (без тегов и ссылок)
  const notesText = (n) => {
    if (Array.isArray(n)) return n.map((x) => (x.version ? `Версия ${x.version}\n` : '') + notesText(x.note)).join('\n\n');
    return String(n || '')
      .replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\s*li[^>]*>/gi, '• ').replace(/<\/\s*(p|li|h\d|div|ul|ol)\s*>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
      .replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000);
  };
  const updInfo = (i) => ({ version: i.version, name: i.releaseName || '', date: i.releaseDate || '', notes: notesText(i.releaseNotes) });
  const updDownload = () => {
    if (!au) return;
    updSend({ state: 'loading', percent: 0, error: '' });
    if (MACUPD) {
      if (!macInfo) { au.checkForUpdates().catch((err) => updSend({ state: 'error', phase: 'check', error: updErr(err) })); return; }
      macUpd.download(net, macInfo, (percent) => updSend({ state: 'loading', percent }))
        .then((p) => { macNew = p; macOnQuit = updAuto || updWanted; updSend({ state: 'ready', version: macInfo.version, info: upd.info || updInfo(macInfo) }); })
        .catch((err) => updSend({ state: 'error', phase: 'download', error: updErr(err) }));
      return;
    }
    au.downloadUpdate().catch((err) => updSend({ state: 'error', phase: 'download', error: updErr(err) }));
  };
  if (app.isPackaged) {
    try {
      au = require('electron-updater').autoUpdater;
      au.autoDownload = false;          // качаем только с разрешения (updAuto или кнопка)
      au.autoInstallOnAppQuit = false;
      au.on('checking-for-update', () => updSend({ state: 'checking', error: '' }));
      au.on('update-not-available', () => updSend({ state: 'none' }));
      au.on('update-available', (i) => {
        if (MACUPD) macInfo = i;
        updSend({ state: 'available', version: i.version, info: updInfo(i), percent: 0 });
        // Mac: скачать сами можем, только если есть права на папку программы (иначе — страница выпуска по кнопке)
        if ((updAuto || updWanted) && (!MACUPD || macUpd.canInstall())) updDownload();
      });
      au.on('download-progress', (p) => updSend({ state: 'loading', percent: Math.round(p.percent || 0) }));
      au.on('update-downloaded', (i) => {
        au.autoInstallOnAppQuit = updAuto || updWanted;
        updSend({ state: 'ready', version: i.version, info: upd.info || updInfo(i) });
      });
      au.on('error', (err) => updSend({ state: 'error', phase: upd.state === 'loading' ? 'download' : (upd.phase === 'install' ? 'install' : 'check'), error: updErr(err) }));
    } catch (err) { au = null; upd = { state: 'error', phase: 'check', error: updErr(err) }; }
  }
  ipcMain.handle('update:get', () => upd);
  ipcMain.handle('update:config', (_e, c) => {
    updAuto = !!(c && c.auto);
    if (au) {
      if (upd.state === 'ready') { au.autoInstallOnAppQuit = updAuto || updWanted; macOnQuit = updAuto || updWanted; }
      if (updAuto && upd.state === 'available' && (!MACUPD || macUpd.canInstall())) updDownload();
    }
    return true;
  });
  ipcMain.handle('update:check', (_e, o) => {
    const manual = !!(o && o.manual);
    if (!au) { updSend({ manual }); return false; }
    if (upd.state === 'checking' || upd.state === 'loading' || upd.state === 'ready') { updSend({ manual }); return true; }
    updSend({ manual, phase: 'check' });
    au.checkForUpdates().catch((err) => updSend({ state: 'error', phase: 'check', error: updErr(err) }));
    return true;
  });
  // «Скачать и установить» — с согласия человека
  ipcMain.handle('update:download', () => {
    if (!au) return false;
    if (MACUPD && !macUpd.canInstall()) { // нет прав на папку программы (запущена с образа .dmg) — установщик со страницы выпуска
      const ver = String(upd.version || '').replace(/[^0-9A-Za-z.-]/g, '');
      shell.openExternal('https://github.com/tanako228/multiplayerSHOW/releases' + (ver ? '/tag/v' + ver : '/latest'));
      return true;
    }
    updWanted = true;
    if (upd.state === 'available' || (upd.state === 'error' && upd.phase === 'download')) { updDownload(); return true; }
    if (upd.state === 'loading' || upd.state === 'ready') { updSend({}); return true; }
    au.checkForUpdates().catch((err) => updSend({ state: 'error', phase: 'check', error: updErr(err) }));
    return true;
  });
  ipcMain.handle('update:install', () => {
    if (!au || upd.state !== 'ready') return false;
    skipCloseAsk = true; // без вопроса «Вы точно хотите закрыть?»
    updSend({ phase: 'install' });
    setImmediate(() => {
      if (MACUPD) { // Mac: заменить программу после выхода и запустить новую
        if (macUpd.install(macNew, true)) { macNew = null; app.quit(); }
        else { skipCloseAsk = false; updSend({ state: 'error', phase: 'install', error: 'не удалось подготовить установку' }); }
        return;
      }
      try { au.quitAndInstall(true, true); } // тихо поставить и снова запустить
      catch (err) { skipCloseAsk = false; updSend({ state: 'error', phase: 'install', error: updErr(err) }); }
    });
    return true;
  });
  // Страница выпуска на GitHub (адрес свой, из окна приходит только номер версии)
  ipcMain.handle('update:page', (_e, v) => {
    const ver = String(v || '').replace(/[^0-9A-Za-z.\-]/g, '');
    shell.openExternal('https://github.com/tanako228/multiplayerSHOW/releases' + (ver ? '/tag/v' + ver : ''));
    return true;
  });

  // Все строки-ссылки на файлы (путь C:\… или file:///…) внутри объекта
  function fileRefs(obj, out = new Map()) {
    if (typeof obj === 'string') {
      let p = null;
      if (obj.startsWith('file:///')) { try { p = fileURLToPath(obj.split('#')[0]); } catch { /* не путь */ } }
      else if (/^[A-Za-z]:[\\/]/.test(obj)) p = obj;
      if (p && !out.has(obj)) { try { if (fs.statSync(p).isFile()) out.set(obj, p); } catch { /* файла нет */ } }
    } else if (Array.isArray(obj)) obj.forEach((x) => fileRefs(x, out));
    else if (obj && typeof obj === 'object') Object.values(obj).forEach((x) => fileRefs(x, out));
    return out;
  }

  function rewrite(obj, map) {
    if (typeof obj === 'string') return map.has(obj) ? map.get(obj) : obj;
    if (Array.isArray(obj)) return obj.map((x) => rewrite(x, map));
    if (obj && typeof obj === 'object') return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, rewrite(v, map)]));
    return obj;
  }

  const readJson = (f, def) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return def; } };

  /* ---------- Репозиторий: папка, куда программа сама складывает все данные ----------
     <папка>/repo.json — опись (что хранится, дата, список файлов); data/<часть>.json — данные части:
     { lib: ключи library.json, set: ключи cp.settings, ls: другие записи localStorage (строками) };
     bibles/ — переводы; files/appdata/… — файлы из папки программы (слайды, картинки, шрифты, медиа),
     files/other/… — файлы из других мест. Точная копия: лишние файлы удаляются (pruneDir); при первой отправке из чужой папки — только добавление.
     Окно оператора присылает все записи localStorage «cp.*»; library.json читаем с диска. */

  // Части репозитория. lib — ключи library.json, set — ключи настроек, ls — записи localStorage.
  // Ключи, которых нет ни в одной части, идут: lib — в «library», set и ls — в «settings»
  const REPO_PARTS = [
    { id: 'library', lib: ['items', 'libraries', 'playlists', 'view', 'lastPl', 'version', 'partTypes', 'songHist', 'plTpls'] },
    { id: 'files' },
    { id: 'themes', lib: ['themes', 'themesLive', 'themeFor', 'tplFor', 'extThemes', 'stickers'] },
    { id: 'macros', lib: ['macros', 'fileMacros', 'fileCuts', 'fits'] },
    { id: 'screens', lib: ['screens', 'scenes', 'scenePresets', 'scenesLive', 'timers', 'scBlocks', 'stMics', 'stEnd'], ls: ['cp.sceneEditor'] },
    { id: 'monitors', lib: ['pcOut'], set: PC_SET }, // выходы экранов и монитор зала — свои у каждого компьютера (sync/pcpart.js)
    { id: 'bibles' },
    { id: 'bibleSet', lib: ['verseSplits'], set: ['bibleId', 'bSlots', 'vSplit', 'vMinFont', 'vMaxChars', 'vMaxParts', 'trShort', 'showTr', 'refShort', 'textFont', 'textScale', 'textColor', 'textBg'] },
    { id: 'bookmarks', ls: ['cp.bookmarks'] },
    { id: 'settings' },
    { id: 'layout', set: ['sizes', 'asideOrder', 'asideMode', 'asideOne', 'asideHide', 'asidePin', 'mcRowsG', 'mcRowsL', 'mcQuickView', 'vcDock', 'vcListH', 'prevH', 'prevScreen', 'bmOpen', 'bmDock', 'bmSizeV', 'bmSizeH', 'lyFold', 'tmFold', 'sideFold', 'contentFold', 'airSide', 'airCont', 'poolOpen', 'poolH', 'poolSrc', 'scaleBible', 'scaleScreen'], ls: ['cp.themeEditor', 'cp.zoomPts', 'cp.animPts', 'cp.session'] },
    { id: 'look', set: ['uiTheme', 'uiColors', 'uiGlow', 'uiGlass', 'uiRadius', 'uiAlpha', 'uiBlur', 'uiFont', 'uiCaps', 'uiCorner', 'uiBase'], ls: ['cp.look'] },
    { id: 'keys', set: ['keys'] },
    { id: 'presets', ls: ['cp.presets'] },
    { id: 'ink', ls: ['cp.ink'] },
    { id: 'lists', ls: ['cp.media', 'cp.tracks', 'cp.musicLists'] },
    { id: 'pool', set: ['poolFolders', 'poolCur', 'musicRoot', 'musicSrc'] },
  ];
  const REPO_NO_SET = ['repo', 'backupParts']; // настройка самого репозитория — в него не пишется
  const repoFile = (dir) => path.join(dir, 'repo.json');
  // Что есть в копии. До 0.1.46 мониторы лежали внутри экранов и настроек — отдельной строкой показываем и их
  const repoParts = (m) => { const p = m.parts || []; return p.includes('monitors') || !(p.includes('screens') || p.includes('settings')) ? p : [...p, 'monitors']; };
  const ud = () => app.getPath('userData');

  // Чья это часть: ключ library.json ('lib'), настройки ('set') или записи localStorage ('ls')
  const repoOwner = (kind, k) => (REPO_PARTS.find((p) => (p[kind] || []).includes(k)) || { id: kind === 'lib' ? 'library' : 'settings' }).id;
  // Записи localStorage — разобранным JSON (чтобы найти и переписать пути к файлам), не JSON — строкой
  const lsParse = (v) => { try { const x = JSON.parse(v); return x && typeof x === 'object' ? x : v; } catch { return v; } };
  const lsText = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
  const setsOf = (ls) => { try { return JSON.parse((ls || {})['cp.settings'] || '{}') || {}; } catch { return {}; } };

  // Разложить данные по частям
  function repoSplit(libAll, ls) {
    const out = Object.fromEntries(REPO_PARTS.map((p) => [p.id, { lib: {}, set: {}, ls: {} }]));
    for (const [k, v] of Object.entries(libAll || {})) {
      if (!PC_FIELDS[k] || !Array.isArray(v)) { out[repoOwner('lib', k)].lib[k] = v; continue; }
      out.screens.lib[k] = v.map((x) => stripPc(k, x));
      const po = out.monitors.lib.pcOut = out.monitors.lib.pcOut || {};
      for (const x of v) if (x && x.id != null) po[k + '/' + x.id] = pickPc(k, x);
    }
    for (const [k, v] of Object.entries(setsOf(ls))) if (!REPO_NO_SET.includes(k)) out[repoOwner('set', k)].set[k] = v;
    for (const [k, v] of Object.entries(ls)) if (k !== 'cp.settings') out[repoOwner('ls', k)].ls[k] = lsParse(v);
    return out;
  }

  // Где лежит файл внутри репозитория: из папки программы — с тем же путём, иначе — files/other/<метка>-<имя>
  function repoRel(p) {
    const base = ud().toLowerCase() + path.sep;
    if (p.toLowerCase().startsWith(base)) return 'files/appdata/' + p.slice(base.length).split(path.sep).join('/');
    const tag = crypto.createHash('md5').update(p.toLowerCase()).digest('hex').slice(0, 8);
    return `files/other/${tag}-${path.basename(p)}`;
  }

  // Скопировать, если файла нет или он изменился (размер, время)
  async function copyIfNewer(src, dst) {
    let s;
    try { s = fs.statSync(src); } catch { return false; }
    try { const d = fs.statSync(dst); if (d.size === s.size && d.mtimeMs >= s.mtimeMs - 2000) return false; } catch { /* нет — копируем */ }
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    await fs.promises.copyFile(src, dst);
    return true;
  }
  // Папка целиком (без вложенных), только новое и изменённое
  async function mirrorDir(src, dst) {
    let n = 0;
    let list = [];
    try { list = fs.readdirSync(src, { withFileTypes: true }); } catch { return 0; }
    for (const f of list) {
      if (f.isDirectory()) n += await mirrorDir(path.join(src, f.name), path.join(dst, f.name));
      else if (f.isFile() && !f.name.endsWith('.tmp') && await copyIfNewer(path.join(src, f.name), path.join(dst, f.name))) n += 1;
    }
    return n;
  }
  const writeIfChanged = (file, text) => {
    try { if (fs.readFileSync(file, 'utf8') === text) return false; } catch { /* нового файла нет */ }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', text);
    fs.renameSync(file + '.tmp', file);
    return true;
  };

  const Shrink = require('./sync/shrink');
  let repoBusy = null; // идёт запись — следующая подождёт
  // Части, которые уже есть в папке, дополняются: что есть в папке, но нет в программе, остаётся
  const mergeObj = (a, b) => { const out = { ...(a || {}) }; for (const [k, v] of Object.entries(b || {})) out[k] = mergeVal(out[k], v); return out; };
  const mergePart = (old, cur) => (old ? { lib: mergeObj(old.lib, cur.lib), set: mergeObj(old.set, cur.set), ls: mergeObj(old.ls, cur.ls) } : cur);

  // Заменить: убрать из папки всё, что пишет программа (чужие файлы рядом не трогаем), и записать заново
  function repoClear(dir) {
    if (!fs.existsSync(repoFile(dir))) return;
    for (const x of ['data', 'files', 'bibles', 'repo.json', 'ПРОЧТИ.txt']) fs.rmSync(path.join(dir, x), { recursive: true, force: true });
  }

  // Убрать из папки root/sub всё, чего нет в keep (относительные пути через «/»); пустые папки тоже
  function pruneDir(root, sub, keep) {
    let n = 0;
    const walk = (abs, rel) => {
      let list = [];
      try { list = fs.readdirSync(abs, { withFileTypes: true }); } catch { return; }
      for (const f of list) {
        const a = path.join(abs, f.name);
        const r = rel ? rel + '/' + f.name : f.name;
        if (f.isDirectory()) { walk(a, r); try { if (!fs.readdirSync(a).length) fs.rmdirSync(a); } catch { /* занято */ } }
        else if (!keep.has(r.toLowerCase())) { try { fs.rmSync(a, { force: true }); n += 1; } catch { /* занято */ } }
      }
    };
    walk(path.join(root, sub), sub);
    return n;
  }

  // mode: '' — точная копия программы (автосохранение: удалённое в программе убирается и из папки),
  // 'add' — дополнить папку (ничего не удаляется; «Отправить» из папки, где уже были чужие данные), 'replace' — очистить и записать заново
  // Библиотека внезапно опустела (sync/shrink.js) — точную копию не пишем, пока человек не подтвердит (force)
  async function repoWrite(dir, parts, ls, mode, force) {
    if (!dir || !fs.existsSync(dir)) return { ok: false, missing: true };
    if (mode === 'replace') repoClear(dir);
    const add = mode === 'add';
    const has = (p) => parts.includes(p);
    const split = repoSplit(libView(), ls || {});
    if (!mode && !force && has('library')) {
      const old = readJson(path.join(dir, 'data', 'library.json'), null);
      const was = Shrink.count(old && old.lib && old.lib.items);
      const now = Shrink.count(split.library.lib.items);
      if (Shrink.shrunk(was, now)) return { ok: false, shrink: { was, now } };
    }
    let changed = mode === 'replace' ? 1 : 0;
    for (const id of parts) {
      if (!split[id]) continue;
      const file = path.join(dir, 'data', id + '.json');
      const data = add ? mergePart(readJson(file, null), split[id]) : split[id];
      changed += writeIfChanged(file, JSON.stringify(data, null, 1)) ? 1 : 0;
    }

    if (has('bibles')) {
      // Файлы переводов — копией, список index.json — как в программе (при 'add' — слить с тем, что в папке)
      const bd = path.join(dir, 'bibles');
      const keep = new Set(['bibles/index.json']);
      const mine = readIndex(); // только переводы этого профиля
      for (const f of mine.map((b) => b.id + '.json')) {
        keep.add('bibles/' + f.toLowerCase());
        if (await copyIfNewer(path.join(bibleDir(), f), path.join(bd, f))) changed += 1;
      }
      const index = add ? mergeVal(readJson(path.join(bd, 'index.json'), []), mine) : mine;
      if (writeIfChanged(path.join(bd, 'index.json'), JSON.stringify(index))) changed += 1;
      if (!add && fs.existsSync(bibleDir())) changed += pruneDir(dir, 'bibles', keep); // папки переводов нет — ничего не трогаем
    }

    // Файлы, на которые ссылаются сохраняемые части, и шрифты программы
    const old = readJson(repoFile(dir), {}) || {};
    const files = new Map((Array.isArray(old.files) ? old.files : []).map((f) => [f.str, f]));
    if (has('files')) {
      if (!add) files.clear();
      for (const [str, p] of fileRefs(parts.map((id) => split[id]))) {
        const rel = repoRel(p);
        if (await copyIfNewer(p, path.join(dir, ...rel.split('/')))) changed += 1;
        files.set(str, { str, url: str.startsWith('file:'), rel });
      }
      changed += await mirrorDir(path.join(ud(), 'fonts'), path.join(dir, 'files', 'appdata', 'fonts'));
      if (!add) {
        // Точная копия: файлы, на которые больше ничего не ссылается, и удалённые шрифты — убрать
        const keep = new Set([...files.values()].map((f) => String(f.rel).toLowerCase()));
        let fonts = [];
        try { fonts = fs.readdirSync(path.join(ud(), 'fonts'), { recursive: true }); } catch { fonts = []; }
        for (const f of fonts) keep.add(('files/appdata/fonts/' + String(f).split(path.sep).join('/')).toLowerCase());
        changed += pruneDir(dir, 'files', keep);
      }
    }

    const man = { app: 'church-presenter', kind: 'repo', version: 1, name: APP_NAME, pc: os.hostname(), date: old.date || Date.now(), parts, files: [...files.values()] };
    const same = JSON.stringify({ ...man, date: 0 }) === JSON.stringify({ ...old, date: 0 });
    if (changed || !same) {
      man.date = Date.now();
      writeIfChanged(repoFile(dir), JSON.stringify(man, null, 1));
      writeIfChanged(path.join(dir, 'ПРОЧТИ.txt'), `Репозиторий ${APP_NAME}: все данные программы.\r\nНичего здесь не меняйте вручную. Чтобы перенести данные на другой компьютер, скопируйте эту папку целиком,\r\nзатем в программе: Настройки → Репозиторий → «Из папки репозитория…» и «Выбрать папку…».\r\n`);
    }
    return { ok: true, changed, date: man.date, files: files.size };
  }

  ipcMain.handle('repo:sync', async (_e, { dir, parts, ls, mode, force }) => {
    if (profSwitching) return { ok: false, skipped: true }; // настройки уходящего профиля с данными нового не смешиваем
    while (repoBusy) await repoBusy.catch(() => {});
    repoBusy = repoWrite(dir, parts || [], ls, mode, force);
    try { return await repoBusy; } catch (err) { return { ok: false, error: String(err && err.message || err) }; } finally { repoBusy = null; }
  });
  // Закрытие программы: запись в репозиторий не обрывать — дождаться, потом выйти
  app.on('before-quit', (e) => {
    if (!repoBusy) return;
    e.preventDefault();
    repoBusy.catch(() => {}).finally(() => setTimeout(() => app.quit(), 50));
  });

  // Выбрать папку: пустая или уже репозиторий — она сама; иначе — внутри новая «multiplayerSHOW — репозиторий»
  ipcMain.handle('repo:pick', async (e) => {
    const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Папка репозитория ' + APP_NAME, properties: ['openDirectory', 'createDirectory'] });
    if (res.canceled || !res.filePaths[0]) return null;
    let dir = res.filePaths[0];
    const m = readJson(repoFile(dir), null);
    if (m && m.kind === 'repo') return { dir, existing: { date: m.date, parts: repoParts(m), samePc: m.pc === os.hostname() } };
    let empty = true;
    try { empty = !fs.readdirSync(dir).length; } catch { /* нет доступа — пусть пишет туда */ }
    if (!empty) {
      dir = path.join(dir, `${APP_NAME} — репозиторий`);
      const m2 = readJson(repoFile(dir), null);
      if (m2 && m2.kind === 'repo') return { dir, existing: { date: m2.date, parts: repoParts(m2), samePc: m2.pc === os.hostname() } };
      fs.mkdirSync(dir, { recursive: true });
    }
    return { dir };
  });

  // Снимок локальной копии: вся папка — в соседнюю «<имя> — снимок <дата>» (восстанавливается как обычный репозиторий)
  ipcMain.handle('repo:snapshot', async (_e, dir) => {
    if (!dir || !fs.existsSync(repoFile(dir))) return { ok: false, error: 'нет локальной копии' };
    while (repoBusy) await repoBusy.catch(() => {});
    const stamp = new Date().toLocaleString('ru-RU').replace(/[/:]/g, '-').replace(/,/g, '');
    const dst = path.join(path.dirname(dir), `${path.basename(dir)} — снимок ${stamp}`);
    try {
      await fs.promises.cp(dir, dst, { recursive: true, errorOnExist: true, force: false });
      return { ok: true, dir: dst, marker: repoFile(dst) };
    } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
  });
  ipcMain.handle('repo:reveal', (_e, dir) => (dir && fs.existsSync(dir) ? shell.openPath(dir) : 'нет папки'));
  // «Показать в проводнике»: открыть папку файла и выделить его
  ipcMain.handle('file:reveal', (_e, p) => {
    if (!p || !fs.existsSync(p)) return false;
    shell.showItemInFolder(path.normalize(p));
    return true;
  });
  ipcMain.handle('repo:exists', (_e, dir) => !!dir && fs.existsSync(repoFile(dir)));

  // Папка для восстановления: репозиторий или старая резервная копия
  ipcMain.handle('repo:open', async (e) => {
    const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Папка репозитория или резервной копии ' + APP_NAME, properties: ['openDirectory'] });
    if (res.canceled || !res.filePaths[0]) return null;
    for (const dir of [res.filePaths[0], path.join(res.filePaths[0], `${APP_NAME} — репозиторий`)]) {
      const m = readJson(repoFile(dir), null);
      if (m && /^(church-presenter|mp-show)$/.test(m.app) && m.kind === 'repo') return { ok: true, kind: 'repo', dir, date: m.date, parts: repoParts(m), samePc: m.pc === os.hostname() };
    }
    const dir = res.filePaths[0];
    const b = readJson(path.join(dir, 'manifest.json'), null);
    if (b && /^(church-presenter|mp-show)$/.test(b.app) && b.kind === 'backup') return { ok: true, kind: 'backup', dir, date: b.date, parts: b.parts || [] };
    return { ok: false };
  });

  // Слить значения: списки с id — по id (то же id заменяется), объекты — по ключам, иначе — из репозитория
  function mergeVal(cur, add) {
    const byId = (a) => Array.isArray(a) && a.every((x) => x && typeof x === 'object' && x.id != null);
    if (byId(cur) && byId(add)) {
      const out = cur.slice();
      for (const x of add) { const i = out.findIndex((y) => y.id === x.id); if (i >= 0) out[i] = x; else out.push(x); }
      return out;
    }
    if (cur && add && typeof cur === 'object' && typeof add === 'object' && !Array.isArray(cur) && !Array.isArray(add)) return { ...cur, ...add };
    return add;
  }

  // mode: 'add' — добавить к данным программы (ничего не пропадает), 'replace' — заменить выбранные части тем, что в папке.
  // Перед заменой прежние данные откладываются в «прежние данные <дата>» в папке программы — их можно вернуть вручную.
  // curLs — записи localStorage окна (для слияния и чтобы отложить их копию)
  ipcMain.handle('repo:restore', async (_e, { dir, parts, mode, ls: curLs }) => {
    const m = readJson(repoFile(dir), null);
    if (!m || m.kind !== 'repo') return { ok: false };
    const has = (p) => parts.includes(p) && repoParts(m).includes(p);
    const replace = mode === 'replace';
    curLs = curLs || {};
    let aside = '';
    if (replace) {
      const stamp = new Date().toLocaleString('ru-RU').replace(/[/:]/g, '-').replace(/,/g, '');
      aside = path.join(ud(), 'прежние данные ' + stamp);
      fs.mkdirSync(aside, { recursive: true });
      if (fs.existsSync(libFile())) fs.copyFileSync(libFile(), path.join(aside, 'library.json'));
      fs.writeFileSync(path.join(aside, 'localStorage.json'), JSON.stringify(curLs, null, 1));
    }

    // Файлы — в папку программы (что уже есть — не трогаем), ссылки переписываем на новые места
    const map = new Map();
    if (has('files')) {
      for (const f of Array.isArray(m.files) ? m.files : []) {
        const src = path.join(dir, ...String(f.rel).split('/'));
        if (!fs.existsSync(src)) continue;
        const rel = String(f.rel);
        const dst = rel.startsWith('files/appdata/') ? path.join(ud(), ...rel.slice(14).split('/')) : path.join(ud(), 'media', path.basename(rel));
        if (!dst.startsWith(ud())) continue;
        // Замена — файл из папки поверх своего (свой — в отложенные); добавление — свой не трогаем
        if (replace && fs.existsSync(dst) && fs.statSync(dst).size !== fs.statSync(src).size) {
          const keep = path.join(aside, 'files', path.relative(ud(), dst));
          fs.mkdirSync(path.dirname(keep), { recursive: true });
          fs.renameSync(dst, keep);
        }
        if (!fs.existsSync(dst)) { fs.mkdirSync(path.dirname(dst), { recursive: true }); await fs.promises.copyFile(src, dst); }
        map.set(f.str, f.url ? pathToFileURL(dst).href : dst);
      }
      const fonts = path.join(dir, 'files', 'appdata', 'fonts');
      let list = [];
      try { list = fs.readdirSync(fonts); } catch { list = []; }
      for (const f of list) {
        const dst = path.join(ud(), 'fonts', f);
        if (!fs.existsSync(dst)) { fs.mkdirSync(path.dirname(dst), { recursive: true }); await fs.promises.copyFile(path.join(fonts, f), dst); }
      }
    }

    // Данные частей. Добавление — слить со своим (списки по id, объекты по ключам);
    // замена — у выбранных частей остаётся только то, что в папке (лишние ключи убираются)
    const cur = libView();
    const curSet = setsOf(curLs);
    const set = {};
    const ls = {};
    const dropSet = [];
    const dropLs = [];
    for (const id of parts) {
      if (!has(id) || id === 'monitors') continue; // мониторы — ниже, после экранов
      const d = rewrite(readJson(path.join(dir, 'data', id + '.json'), null), map);
      if (!d) continue;
      const dl = d.lib || {};
      // Монитор зала в копиях до 0.1.46 лежит среди «Настроек программы» — оттуда не берём
      const ds = Object.fromEntries(Object.entries(d.set || {}).filter(([k]) => repoOwner('set', k) !== 'monitors'));
      const dls = d.ls || {};
      if (replace) {
        for (const k of Object.keys(cur)) if (repoOwner('lib', k) === id && !(k in dl) && k !== 'songHist') delete cur[k]; // история песен не теряется и при замене
        for (const k of Object.keys(curSet)) if (repoOwner('set', k) === id && !(k in ds) && !REPO_NO_SET.includes(k)) dropSet.push(k);
        for (const k of Object.keys(curLs)) if (k !== 'cp.settings' && k !== 'cp.repoLast' && repoOwner('ls', k) === id && !(k in dls)) dropLs.push(k);
      }
      for (const [k, v] of Object.entries(dl)) {
        if (k === 'songHist') { cur[k] = joinHist(cur[k], v); continue; } // когда пели песни: дни из копии добавляются к своим
        // Выходы экранов и сцен остаются здешние: из копии — только их вид
        const was = PC_FIELDS[k] && Array.isArray(v) ? new Map((Array.isArray(cur[k]) ? cur[k] : []).map((x) => [x.id, x])) : null;
        const nv = was ? v.map((x) => keepPc(k, x, was.get(x.id))) : v;
        cur[k] = replace ? nv : mergeVal(cur[k], nv);
      }
      // Темы из репозитория — сразу применённые, если в репозитории нет их черновика
      if (id === 'themes' && cur.themesLive) for (const t of dl.themes || []) if (!(dl.themesLive || {})[t.id]) delete cur.themesLive[t.id];
      for (const [k, v] of Object.entries(ds)) set[k] = replace ? v : mergeVal(curSet[k], v);
      for (const [k, v] of Object.entries(dls)) ls[k] = lsText(replace || !(k in curLs) ? v : mergeVal(lsParse(curLs[k]), v));
    }
    // «Мониторы этого компьютера»: свой файл, а в копиях до 0.1.46 — внутри экранов и настроек
    if (has('monitors')) {
      const part = (id) => readJson(path.join(dir, 'data', id + '.json'), null) || {};
      let po = (part('monitors').lib || {}).pcOut;
      let ds = part('monitors').set;
      if (!(m.parts || []).includes('monitors')) {
        const old = part('screens').lib || {};
        po = {};
        for (const k of Object.keys(PC_FIELDS)) for (const x of Array.isArray(old[k]) ? old[k] : []) po[k + '/' + x.id] = pickPc(k, x);
        ds = part('settings').set;
      }
      for (const k of Object.keys(PC_FIELDS)) for (const x of Array.isArray(cur[k]) ? cur[k] : []) Object.assign(x, pickPc(k, (po || {})[k + '/' + x.id]));
      for (const k of PC_SET) if (ds && k in ds) set[k] = ds[k];
    }
    profiles.save(cur); // общее — в общее хранилище, своё — в файл профиля

    // Переводы Библии добавляются (с тем же id — заменяются); при замене свои — в отложенные
    if (has('bibles') && fs.existsSync(path.join(dir, 'bibles'))) {
      if (replace) { // свои переводы — в отложенные; нужные другим профилям остаются на месте
        const others = otherIds();
        const old = readIndex();
        fs.mkdirSync(path.join(aside, 'bibles'), { recursive: true });
        fs.writeFileSync(path.join(aside, 'bibles', 'index.json'), JSON.stringify(old));
        for (const b of old) {
          const f = path.join(bibleDir(), b.id + '.json');
          if (others.has(b.id)) await fs.promises.copyFile(f, path.join(aside, 'bibles', b.id + '.json')).catch(() => {});
          else fs.renameSync(f, path.join(aside, 'bibles', b.id + '.json'));
        }
      }
      fs.mkdirSync(bibleDir(), { recursive: true });
      const index = replace ? [] : readIndex();
      for (const b of readJson(path.join(dir, 'bibles', 'index.json'), [])) {
        const sid = safeId(b.id);
        const src = sid && path.join(dir, 'bibles', sid + '.json');
        if (!src || !fs.existsSync(src)) continue;
        await fs.promises.copyFile(src, path.join(bibleDir(), sid + '.json'));
        const i = index.findIndex((x) => x.id === sid);
        if (i >= 0) index[i] = b; else index.push(b);
      }
      writeIndex(index);
    }
    // Настройки и записи localStorage записывает само окно
    return { ok: true, set, ls, dropSet, dropLs, aside };
  });

  ipcMain.handle('backup:restore', async (_e, { dir, parts }) => {
    const m = readJson(path.join(dir, 'manifest.json'), null);
    if (!m) return { ok: false };
    const has = (p) => parts.includes(p) && (m.parts || []).includes(p);

    // Файлы — в папку программы, ссылки на них переписываем
    const map = new Map();
    if (has('files') && Array.isArray(m.files)) {
      const mediaDir = path.join(app.getPath('userData'), 'media');
      fs.mkdirSync(mediaDir, { recursive: true });
      for (const f of m.files) {
        const src = path.join(dir, 'media', f.rel);
        const dst = path.join(mediaDir, f.rel);
        if (!fs.existsSync(dst) && fs.existsSync(src)) await fs.promises.copyFile(src, dst);
        map.set(f.str, f.url ? pathToFileURL(dst).href : dst);
      }
    }

    // Презентации и плейлисты заменяются, темы добавляются к своим
    const backLib = rewrite(readJson(path.join(dir, 'library.json'), null), map);
    if (backLib && (has('library') || has('themes'))) {
      const cur = libView();
      if (has('library')) Object.assign(cur, { version: backLib.version, items: backLib.items, libraries: backLib.libraries, playlists: backLib.playlists, view: backLib.view, lastPl: backLib.lastPl });
      if (has('themes') && Array.isArray(backLib.themes)) {
        const themes = Array.isArray(cur.themes) ? cur.themes : [];
        for (const t of backLib.themes) { const i = themes.findIndex((x) => x.id === t.id); if (i >= 0) themes[i] = t; else themes.push(t); }
        cur.themes = themes;
        cur.themeFor = { ...(cur.themeFor || {}), ...(backLib.themeFor || {}) };
        if (backLib.tplFor) cur.tplFor = { ...(cur.tplFor || {}), ...backLib.tplFor };
      }
      profiles.save(cur);
    }

    // Переводы Библии добавляются (с тем же id — заменяются)
    if (has('bibles') && fs.existsSync(path.join(dir, 'bibles'))) {
      fs.mkdirSync(bibleDir(), { recursive: true });
      const index = readIndex();
      const backIndex = readJson(path.join(dir, 'bibles', 'index.json'), []);
      for (const b of backIndex) {
        const sid = safeId(b.id);
        const src = sid && path.join(dir, 'bibles', sid + '.json');
        if (!src || !fs.existsSync(src)) continue;
        await fs.promises.copyFile(src, path.join(bibleDir(), sid + '.json'));
        const i = index.findIndex((x) => x.id === sid);
        if (i >= 0) index[i] = b; else index.push(b);
      }
      writeIndex(index);
    }

    // Настройки окна оператора отдаём обратно — их записывает само окно
    return { ok: true, local: rewrite(readJson(path.join(dir, 'local.json'), {}), map) };
  });

  /* ---------- Буфер обмена для слайдов ----------
     Слайды лежат здесь, а в обычный буфер Windows кладётся их текст. Если с тех пор там
     появилось что-то другое (скопировали текст песни из браузера), вставится уже оно. */

  let slideClip = null; // { slides, text }

  // Electron 44+: clipboard.readText/writeText возвращают Promise (await работает и со старым синхронным видом)
  ipcMain.handle('clip:set', async (_e, { slides, text }) => {
    const t = String(text || '').trim() || '[слайды ' + APP_NAME + ']';
    slideClip = { slides, text: t };
    await clipboard.writeText(t);
  });

  /* Картинка из буфера → файл (webtake.js). «Копировать картинку» в браузере кладёт неподвижный снимок и рядом — код с адресом:
     сначала берём оригинал по адресу (гифка остаётся гифкой), не вышло — снимок. Ещё: файл, скопированный в Проводнике, и просто адрес картинки */
  const webOpt = () => ({ dir: path.join(app.getPath('userData'), 'images'), tmp: [app.getPath('temp')], fetch: (u, x) => net.fetch(u, { ...x, credentials: 'omit' }) });
  async function webTake(list) {
    const r = await require('./webtake').take(list, webOpt());
    return r.path ? toItem(r.path, kindOf(r.path), path.basename(r.path).replace(/-[\da-f]{8}(\.\w+)$/, '$1')) : r;
  }
  async function clipPicture(text) {
    const one = /^https?:\/\/\S+$/i.test(text);
    if (text && !one) return null;
    const list = [];
    let pic = null;
    try {
      const get = async (it, t) => { const b = await it.getType(t); return typeof b === 'string' ? Buffer.from(b) : Buffer.isBuffer(b) ? b : Buffer.from(await b.arrayBuffer()); };
      for (const it of await clipboard.read()) {
        for (const t of ['image/gif', 'image/png', 'image/jpeg', 'image/webp']) if (!pic && it.types.includes(t)) pic = { bytes: await get(it, t), name: 'Из буфера' };
        if (it.types.includes('text/html')) for (const m of (await get(it, 'text/html')).toString('utf8').matchAll(/<(?:img|video|source)\b[^>]*?\ssrc\s*=\s*["']([^"']+)/gi)) list.push({ url: m[1].replace(/&amp;/g, '&') });
      }
    } catch { /* вид буфера незнаком */ }
    if (process.platform === 'win32' && !text && !pic && !list.length) {
      try {
        const f = 'electron application/osclipboard;format="FileNameW"';
        if (await clipboard.has(f)) for (const it of await clipboard.read()) if (it.types.includes(f)) { const p = Buffer.from(await (await it.getType(f)).arrayBuffer()).toString('utf16le').split('\0')[0]; if (/\.(png|jpe?g|gif|webp|bmp|svg|mp4|webm)$/i.test(p)) list.push({ path: p }); }
      } catch { /* нет файла */ }
    }
    if (one) list.push({ url: text });
    if (pic) list.push(pic);
    if (!list.length) return null;
    const r = await webTake(list.slice(0, 4).concat(pic ? [pic] : []));
    return r.path ? r : null;
  }
  ipcMain.handle('web:take', (_e, list) => webTake(list));

  ipcMain.handle('clip:get', async (_e, o) => {
    const text = String((await clipboard.readText()) || '');
    if (o && o.image && !(slideClip && text === slideClip.text)) { const file = await clipPicture(text.trim()); if (file) return { slides: null, text: '', file }; }
    if (slideClip && text === slideClip.text) return { slides: slideClip.slides, text };
    return { slides: null, text };
  });

  /* ---------- Пресеты настроек: файл .json для переноса на другой компьютер ---------- */

  // title, label — для других файлов JSON (темы); без них — пресет
  ipcMain.handle('json:save', async (e, { name, data, title, label }) => {
    const res = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      title: title || 'Сохранить пресет в файл', defaultPath: safeName(name) + '.json', filters: [{ name: label || 'Пресет ' + APP_NAME, extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return null;
    fs.writeFileSync(res.filePath, JSON.stringify(data, null, 2));
    return res.filePath;
  });

  // Презентация в PPTX (pptxsave.js собирает слайды, pptxout.js пишет файл)
  ipcMain.handle('pptx:save', async (e, { name, deck }) => {
    const res = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Сохранить в PowerPoint', defaultPath: safeName(name) + '.pptx', filters: [{ name: 'PowerPoint', extensions: ['pptx'] }] });
    if (res.canceled || !res.filePath) return null;
    try {
      const out = require('./pptxout').build(deck, pptxMedia);
      fs.writeFileSync(res.filePath, out.data);
      return { ok: true, file: res.filePath, lost: out.lost };
    } catch (err) { return { ok: false, error: err && err.code === 'EBUSY' ? 'файл открыт в PowerPoint — закройте его' : String((err && err.message) || err) }; }
  });

  ipcMain.handle('json:open', async (e, opts) => {
    const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: (opts && opts.title) || 'Загрузить пресет из файла', properties: ['openFile'], filters: [{ name: (opts && opts.label) || 'Пресет ' + APP_NAME, extensions: ['json'] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    try { return { ok: true, data: JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8')) }; } catch { return { ok: false }; }
  });

  /* ---------- Шрифты: установленные в Windows и свои файлы (копией в userData\fonts) ---------- */

  let sysFonts = null; // список семейств — один раз за запуск
  ipcMain.handle('fonts:system', () => {
    if (sysFonts) return sysFonts;
    if (process.platform === 'darwin') return new Promise((resolve) => {
      execFile('/usr/sbin/system_profiler', ['SPFontsDataType', '-json'], { timeout: 90000, maxBuffer: 256 * 1024 * 1024 }, (err, out) => {
        const set = new Set();
        try { for (const f of JSON.parse(out).SPFontsDataType || []) for (const t of f.typefaces || []) if (t.family) set.add(String(t.family).trim()); } catch { /* нет списка */ }
        const list = [...set].filter(Boolean).sort((a, b) => a.localeCompare(b));
        if (list.length) sysFonts = list;
        resolve(list);
      });
    });
    return new Promise((resolve) => {
      const ps = 'Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }';
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; ' + ps],
        { windowsHide: true, timeout: 20000, maxBuffer: 8 * 1024 * 1024 }, (err, out) => {
          const list = err ? [] : [...new Set(String(out).split(/\r?\n/).map((s) => s.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
          if (list.length) sysFonts = list;
          resolve(list);
        });
    });
  });

  const fontDir = () => path.join(app.getPath('userData'), 'fonts');
  const fontIndexFile = () => path.join(fontDir(), 'index.json');
  const readFonts = () => { try { const l = JSON.parse(fs.readFileSync(fontIndexFile(), 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const fontsOut = () => readFonts().filter((f) => fs.existsSync(path.join(fontDir(), f.file))).map((f) => ({ ...f, url: pathToFileURL(path.join(fontDir(), f.file)).href }));
  const sendFonts = () => { const l = fontsOut(); for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('fonts:changed', l); };

  // Имя семейства, жирность и курсив из самого файла (TTF/OTF/TTC и WOFF); не вышло — null
  function fontInfo(buf) {
    try {
      let base = 0;
      const sig = buf.toString('latin1', 0, 4);
      if (sig === 'ttcf') base = buf.readUInt32BE(12);
      const tables = {};
      if (sig === 'wOFF') {
        const n = buf.readUInt16BE(12);
        for (let i = 0; i < n; i++) {
          const r = 44 + i * 20;
          const off = buf.readUInt32BE(r + 4);
          const comp = buf.readUInt32BE(r + 8);
          const orig = buf.readUInt32BE(r + 12);
          const raw = buf.subarray(off, off + comp);
          tables[buf.toString('latin1', r, r + 4)] = comp < orig ? zlib.inflateSync(raw) : raw;
        }
      } else {
        const n = buf.readUInt16BE(base + 4);
        for (let i = 0; i < n; i++) {
          const r = base + 12 + i * 16;
          const off = buf.readUInt32BE(r + 8);
          tables[buf.toString('latin1', r, r + 4)] = buf.subarray(off, off + buf.readUInt32BE(r + 12));
        }
      }
      const nm = tables.name;
      if (!nm) return null;
      const count = nm.readUInt16BE(2);
      const strs = nm.readUInt16BE(4);
      const names = {};
      for (let i = 0; i < count; i++) {
        const r = 6 + i * 12;
        const plat = nm.readUInt16BE(r);
        const lang = nm.readUInt16BE(r + 4);
        const id = nm.readUInt16BE(r + 6);
        if (id !== 1 && id !== 16) continue;
        const s = nm.subarray(strs + nm.readUInt16BE(r + 10), strs + nm.readUInt16BE(r + 10) + nm.readUInt16BE(r + 8));
        let text = '';
        if (plat === 3 || plat === 0) { for (let j = 0; j + 1 < s.length; j += 2) text += String.fromCharCode(s.readUInt16BE(j)); } else if (plat === 1) text = s.toString('latin1');
        const rank = (plat === 3 ? 4 : plat === 0 ? 2 : 1) + (lang === 0x409 || lang === 0 ? 4 : 0);
        if (text && (!names[id] || names[id].rank < rank)) names[id] = { text, rank };
      }
      const family = (names[16] || names[1] || {}).text;
      if (!family) return null;
      const os2 = tables['OS/2'];
      const weight = os2 && os2.length > 6 ? os2.readUInt16BE(4) : 400;
      const italic = os2 && os2.length > 64 ? !!(os2.readUInt16BE(62) & 1) : false;
      return { family: family.trim(), weight: weight >= 100 && weight <= 1000 ? weight : 400, italic };
    } catch { return null; }
  }

  ipcMain.handle('fonts:user', () => fontsOut());
  // Свой шрифт: файл копируется в папку программы, исходник не трогаем
  ipcMain.handle('fonts:add', async (e) => {
    const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Добавить шрифт', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Шрифты', extensions: ['ttf', 'otf', 'ttc', 'woff', 'woff2'] }],
    });
    if (res.canceled) return { added: [], skipped: [] };
    fs.mkdirSync(fontDir(), { recursive: true });
    const list = readFonts();
    const added = [];
    const skipped = [];
    for (const src of res.filePaths) {
      let buf;
      try { buf = fs.readFileSync(src); } catch { skipped.push(path.basename(src)); continue; }
      const info = fontInfo(buf) || { family: path.basename(src, path.extname(src)).replace(/[-_]+/g, ' '), weight: 400, italic: false };
      if (list.some((f) => f.family === info.family && f.weight === info.weight && !!f.italic === info.italic)) { skipped.push(info.family); continue; }
      const file = `${safeName(path.basename(src, path.extname(src)))}-${Date.now().toString(36)}${path.extname(src).toLowerCase()}`;
      fs.writeFileSync(path.join(fontDir(), file), buf);
      const f = { family: info.family, weight: info.weight, italic: info.italic, file, name: path.basename(src) };
      list.push(f);
      added.push(f);
    }
    fs.writeFileSync(fontIndexFile(), JSON.stringify(list, null, 2));
    sendFonts();
    return { added, skipped };
  });
  // Убрать из списка (копия файла остаётся в папке программы)
  ipcMain.handle('fonts:remove', (_e, file) => {
    const list = readFonts().filter((f) => f.file !== file);
    fs.mkdirSync(fontDir(), { recursive: true });
    fs.writeFileSync(fontIndexFile(), JSON.stringify(list, null, 2));
    sendFonts();
    return fontsOut();
  });

  // Ноты песни (окно песни): выбрать фото/PDF → листы [{ file, name, w, h }] и ошибки по файлам
  ipcMain.handle('sheets:pick', async (e) => {
    const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Ноты: фото или PDF', properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Ноты (PDF, JPEG, PNG)', extensions: ['pdf', 'jpg', 'jpeg', 'png'] }],
    });
    if (res.canceled) return null;
    const sheets = [];
    const errors = [];
    for (const f of res.filePaths) {
      if (/\.pdf$/i.test(f)) notify(`Ноты: читаю «${path.basename(f)}»…`);
      try { sheets.push(...(await sheetsFrom({ file: f }))); } catch (err) { errors.push(`${path.basename(f)}: ${err.message}`); }
    }
    notify('');
    return { sheets, errors };
  });

  // Карты (maps.js): выбрать PNG/JPEG → { maps: [{ name, w, h, img, t, p, b }], errors }; small — картинки к точке (без b)
  ipcMain.handle('maps:pick', async (e, opts) => {
    const small = !!(opts && opts.small);
    const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: small ? 'Картинки к точке' : 'Карта: PNG или JPEG', properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Картинки (PNG, JPEG)', extensions: ['png', 'jpg', 'jpeg'] }],
    });
    if (res.canceled) return null;
    return mapsFrom(res.filePaths, small);
  });
  // Файлы, брошенные на вкладку «Карты»
  ipcMain.handle('maps:import', (_e, opts) => mapsFrom(opts && Array.isArray(opts.paths) ? opts.paths : [], !!(opts && opts.small)));

  /* ---------- Песни: импорт и экспорт открытыми форматами (TXT, ChordPro, JSON) ---------- */

  const SONG_EXT = ['txt', 'text', 'md', 'cho', 'chopro', 'chordpro', 'crd', 'pro', 'json'];
  // Из других программ: OpenLP (songs.sqlite, OpenLyrics .xml), EasyWorship 6/7 (Songs.db + SongWords.db),
  // .pro (.pro 5/6 — XML, 7 — двоичный), SongSelect (.usr, .txt). Разбор текста — songimport.js в окне
  const OTHER_EXT = ['sqlite', 'db', 'xml', 'usr', 'pro', 'pro6', 'pro5'];

  // Базы SQLite других программ → строки таблиц (без разбора текста)
  function songsFromDb(file, buf) {
    const db = sqliteReader(buf);
    if (db.has('songs')) {
      // OpenLP: songs(id, title, alternate_title, lyrics — XML, verse_order, ccli_number, copyright, song_number), authors
      const authors = new Map((db.table('authors') || []).map((a) => [a.id, String(a.display_name || [a.first_name, a.last_name].filter(Boolean).join(' ') || '')]));
      const links = db.table('authors_songs') || [];
      return { from: 'openlp', songs: db.table('songs').map((s) => ({
        title: s.title, alt: s.alternate_title, lyrics: s.lyrics, order: s.verse_order, ccli: s.ccli_number, copyright: s.copyright, number: s.song_number,
        authors: links.filter((l) => l.song_id === s.id).map((l) => authors.get(l.author_id)).filter(Boolean),
      })) };
    }
    if (db.has('song')) {
      // EasyWorship 6/7: Songs.db — song(rowid, title, author, copyright, reference_number), слова — SongWords.db: word(song_id, words — RTF)
      let words = new Map();
      const wf = ['SongWords.db', 'songwords.db'].map((n) => path.join(path.dirname(file), n)).find((p) => fs.existsSync(p));
      if (wf) { try { words = new Map((sqliteReader(fs.readFileSync(wf)).table('word') || []).map((w) => [Number(w.song_id), w.words])); } catch { /* без слов */ } }
      const rows = db.table('song').map((s) => ({ id: Number(s.rowid != null ? s.rowid : s.id != null ? s.id : s._rowid), title: s.title, author: s.author, copyright: s.copyright, ccli: s.reference_number, words: s.words }));
      return { from: 'ew', noWords: !wf, songs: rows.map((s) => ({ ...s, words: s.words || words.get(s.id) || '' })) };
    }
    if (db.has('word')) throw new Error('это файл слов EasyWorship — выберите рядом с ним Songs.db');
    throw new Error('в базе нет песен (поддерживаются OpenLP и EasyWorship 6/7)');
  }

  // Байты отдаём окну: кодировку (UTF-8, UTF-16, Windows-1251) разбирает окно через TextDecoder
  ipcMain.handle('songs:open', async (e, opts) => {
    const other = !!(opts && opts.other);
    const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: other ? 'Импорт песен из других программ' : 'Импорт песен', properties: ['openFile', 'multiSelections'],
      filters: other
        ? [{ name: 'OpenLP, EasyWorship, .pro, SongSelect', extensions: [...OTHER_EXT, 'txt'] }, { name: 'Все файлы', extensions: ['*'] }]
        : [{ name: 'Песни (текст, ChordPro, JSON)', extensions: SONG_EXT }, { name: 'Все файлы', extensions: ['*'] }],
    });
    if (res.canceled) return [];
    return res.filePaths.map(readSongFileAt);
  });
  function readSongFileAt(p) {
    const name = path.basename(p, path.extname(p));
    const ext = path.extname(p).slice(1).toLowerCase();
    try {
      const bytes = fs.readFileSync(p);
      if (bytes.toString('latin1', 0, 15) === 'SQLite format 3') {
        try { return { name, ext, db: songsFromDb(p, bytes) }; } catch (err) { return { name, ext, error: err.message }; }
      }
      return { name, ext, bytes };
    } catch { return { name, ext, error: true }; }
  }

  /* «Добавить…» (меню «＋», перетаскивание из Проводника): одно окно для всего. Фото, видео, музыка, PowerPoint, PDF —
     как файлы (describeFiles); остальное (песни любых форматов, файлы презентаций и тем multiplayerSHOW — JSON)
     читается байтами, а что это — решает окно (playlist.js: addAnything) */
  async function addRead(paths, opts) {
    const media = paths.filter((p) => kindOf(p));
    const other = paths.filter((p) => !kindOf(p));
    return { media: media.length ? await describeFiles(media, opts) : { items: [], errors: [] }, files: other.map(readSongFileAt) };
  }
  ipcMain.handle('add:pick', async (e, opts) => {
    const songs = [...new Set([...SONG_EXT, ...OTHER_EXT])];
    const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Добавить', properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Всё, что можно добавить', extensions: [...new Set([...ALL_EXT, ...songs])] },
        { name: 'Фото и SVG', extensions: EXT.image },
        { name: 'Видео', extensions: EXT.video },
        { name: 'Музыка', extensions: EXT.audio },
        { name: 'Презентации (PowerPoint, PDF)', extensions: EXT.presentation },
        { name: 'Песни (текст, ChordPro, JSON)', extensions: SONG_EXT },
        { name: 'OpenLP, EasyWorship, .pro, SongSelect', extensions: [...OTHER_EXT, 'txt'] },
        { name: 'Презентация или тема multiplayerSHOW', extensions: ['json'] },
        { name: 'Все файлы', extensions: ['*'] },
      ],
    });
    return res.canceled ? null : addRead(res.filePaths, opts);
  });
  ipcMain.handle('add:read', (_e, paths, opts) => addRead(Array.isArray(paths) ? paths.map(String) : [], opts));

  // Что за файлы бросили в окно (dropin.js) — по расширению и началу содержимого
  function dropKind(p) {
    const k = kindOf(p);
    if (k) return k;
    const ext = path.extname(p).slice(1).toLowerCase();
    if (/^(usfm|sfm|osis|zefania|mybible|bblx|zip)$/.test(ext)) return 'bible';
    if (!/^(xml|json|txt|csv|tsv|sqlite3?|db)$/.test(ext)) return 'other';
    try {
      const size = fs.statSync(p).size;
      const fd = fs.openSync(p, 'r');
      const buf = Buffer.alloc(Math.min(size, 65536));
      try { fs.readSync(fd, buf, 0, buf.length, 0); } finally { fs.closeSync(fd); }
      if (buf.toString('latin1', 0, 15) === 'SQLite format 3') return /CREATE TABLE\s+["'`[]?(verses|bible)\b/i.test(buf.toString('latin1')) ? 'bible' : 'other';
      const t = decodeText(buf);
      if (ext === 'xml') return /<(\w+:)?(xmlbible|osis|zefania|usfx|bible)\b/i.test(t) ? 'bible' : 'other';
      if (ext === 'json') {
        if (/"kind"\s*:\s*"theme"/.test(t.slice(0, 400))) return 'theme';
        if (/"(kind|type)"\s*:\s*"(presentation|songs?)"/.test(t.slice(0, 400))) return 'other';
        if (/"kind"\s*:\s*"settings-preset"/.test(t.slice(0, 400))) return 'preset';
        return size > 20000 && /"(verses|chapters)"\s*:/i.test(t) ? 'bible' : 'other';
      }
      return size > 1500000 ? 'bible' : 'other'; // текстом такого размера бывает только Библия
    } catch { return 'other'; }
  }
  ipcMain.handle('add:kinds', (_e, paths) => (Array.isArray(paths) ? paths : []).map((p) => dropKind(String(p))));
  // Все папки медиапула с вложенными — для выбора в «Куда добавить?» (dropin.js): [{ path, name, lvl }]
  ipcMain.handle('pool:dirs', async (_e, roots) => {
    const out = [];
    const walk = async (dir, lvl) => {
      if (out.length >= 400) return;
      out.push({ path: dir, name: path.basename(dir) || dir, lvl });
      if (lvl >= 4) return;
      let l = [];
      try { l = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { /* нет доступа — без вложенных */ }
      const sub = l.filter((d) => d.isDirectory() && !/^[.$]/.test(d.name)).map((d) => d.name).sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
      for (const n of sub) await walk(path.join(dir, n), lvl + 1);
    };
    for (const r of (Array.isArray(roots) ? roots : []).map(String)) if (fs.existsSync(r)) await walk(r, 0);
    return out;
  });
  // Копии в папку медиапула; занятое имя — «… (2)», чужие файлы не перезаписываем
  ipcMain.handle('pool:copy', async (_e, paths, dir) => {
    const files = {};
    const errors = [];
    for (const src of (Array.isArray(paths) ? paths : []).map(String)) {
      const ext = path.extname(src);
      const base = path.basename(src, ext);
      try {
        if (path.resolve(path.dirname(src)).toLowerCase() === path.resolve(String(dir)).toLowerCase()) continue; // уже там
        for (let n = 1; ; n++) {
          const to = path.join(String(dir), n > 1 ? `${base} (${n})${ext}` : base + ext);
          try { await fs.promises.copyFile(src, to, fs.constants.COPYFILE_EXCL); files[src] = { path: to, url: pathToFileURL(to).href }; break; } catch (err) { if (err.code !== 'EEXIST' || n > 200) throw err; }
        }
      } catch (err) { errors.push(`${base + ext}: ${err.message}`); }
    }
    return { files, errors };
  });

  // Проверка перед служением (service.js): есть ли файлы на диске
  ipcMain.handle('files:check', (_e, paths) => (Array.isArray(paths) ? paths.map((p) => { try { return !!p && fs.existsSync(String(p)); } catch { return false; } }) : []));

  // Библия по голосу (voicesrv.js)
  voice.setup({ ipcMain, getControl: () => control, webPreferences, unzip, dialog });

  // Одна песня: формат по расширению, которое выбрал пользователь (.txt или .json)
  ipcMain.handle('songs:save', async (e, { name, text, json }) => {
    const res = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Экспорт песни', defaultPath: safeName(name) + '.txt',
      filters: [{ name: 'Текст с разметкой', extensions: ['txt'] }, { name: 'JSON ' + APP_NAME, extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return null;
    const asJson = path.extname(res.filePath).toLowerCase() === '.json';
    fs.writeFileSync(res.filePath, asJson ? JSON.stringify(json, null, 2) : '﻿' + text.replace(/\n/g, '\r\n'));
    return res.filePath;
  });

  // Несколько песен — каждая своим .txt в выбранную папку; чужие файлы не перезаписываем
  ipcMain.handle('songs:saveMany', async (e, songs) => {
    const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Папка для экспорта песен', properties: ['openDirectory', 'createDirectory'] });
    if (res.canceled || !res.filePaths[0]) return null;
    const dir = res.filePaths[0];
    let n = 0;
    for (const s of songs || []) {
      let file = path.join(dir, safeName(s.name) + '.txt');
      for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `${safeName(s.name)} (${i}).txt`);
      try { fs.writeFileSync(file, '﻿' + String(s.text).replace(/\n/g, '\r\n')); n++; } catch { /* пропускаем */ }
    }
    return { dir, n };
  });

  /* ---------- Медиапул ---------- */

  ipcMain.handle('pool:pickFolder', async (_e, title) => {
    const res = await dialog.showOpenDialog(control, { title: title || 'Закрепить папку в медиапуле', properties: ['openDirectory'] });
    return res.canceled ? null : res.filePaths[0];
  });

  /* ---------- Источники сигнала (Медиапул → Источники) ---------- */

  // Экраны и окна компьютера; окна самой программы не показываем
  // Mac: без разрешения «Запись экрана» список не запрашиваем — иначе macOS спрашивает при каждом запуске (macscreen.js)
  const macScreen = require('./macscreen');
  const scrAccess = macScreen.create({
    status: () => require('electron').systemPreferences.getMediaAccessStatus('screen'),
    list: () => desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }),
    reset: app.isPackaged ? macScreen.resetFor(APP_ID) : async () => {},
    open: () => shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'),
  });
  ipcMain.handle('sources:access', (_e, ask) => (ask ? scrAccess.ask() : scrAccess.state()));
  ipcMain.handle('sources:screens', async () => {
    if (!scrAccess.ok()) return [];
    try {
      const own = new Set(BrowserWindow.getAllWindows().map((w) => w.getMediaSourceId()));
      const list = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } });
      // окно приёмника AirPlay спрятано за краем мониторов — оно уже есть строкой «AirPlay»
      return list.filter((s) => !own.has(s.id) && !cast.isReceiver(s.id)).map((s) => ({
        id: s.id, name: s.name, kind: s.id.startsWith('screen:') ? 'screen' : 'window', thumb: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL(),
      }));
    } catch { return []; }
  });

  /* Есть ли сейчас экран или окно src (scene.js — перед захватом). Захват по несуществующему id роняет весь Electron
     (Chromium 130: FATAL NOTREACHED) — например, в плейлисте сохранён «Экран 2», а монитор отключили или окно закрыли.
     Ответ — id, который можно открыть: прежний; если его нет — тот же экран по номеру из подписи («Экран 2» — второй,
     «Весь экран» — первый) или окно с тем же названием; '' — нет такого. Список — без миниатюр, общий на 1 с
     (предпросмотр, окна вывода и миниатюры спрашивают почти разом) */
  let srcList = null;
  const srcNow = () => {
    if (srcList && Date.now() - srcList.t < 1000) return srcList.p;
    const p = desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } }).catch(() => []);
    srcList = { t: Date.now(), p };
    return p;
  };
  ipcMain.handle('sources:alive', async (_e, id, label) => {
    id = String(id || '');
    if (!/^(screen|window):/.test(id) || !scrAccess.ok()) return '';
    const list = await srcNow();
    if (list.some((s) => s.id === id)) return id;
    const name = String(label || '');
    if (id.startsWith('window:')) {
      const own = new Set(BrowserWindow.getAllWindows().map((w) => w.getMediaSourceId()));
      const w = name && list.find((s) => s.id.startsWith('window:') && !own.has(s.id) && s.name === name);
      return w ? w.id : '';
    }
    const screens = list.filter((s) => s.id.startsWith('screen:'));
    const m = /(\d+)\s*$/.exec(name);
    const s = m ? screens[Number(m[1]) - 1] : screens[0];
    return s ? s.id : '';
  });

  // NDI в локальной сети: источники объявляют себя через mDNS (_ndi._tcp.local) — спрашиваем и ждём ответов
  ipcMain.handle('sources:ndi', () => ndiFind(1500));
  // Есть NDI Runtime (NDI Tools) — поиск и показ через него (ndi.js); окну вывода — полное качество
  ndi.setup(ipcMain, (wc) => outWins().some((w) => w.webContents === wc)); // окнам вывода и экранов — полное качество
  // Приём экрана с телефона: AirPlay (UxPlay, имя «MP SHOW») и Miracast (cast.js)
  cast.setup(ipcMain, () => control, scrAccess.ok);
  app.on('will-quit', cast.stop);
  // Сервер группы (teamsrv.js): адрес-домен, HTTPS, сертификат. Запросы https — в тот же обработчик, что у пульта.
  // Токен DNS-провайдера — зашифрован Windows (safeStorage), без шифрования — только если его нет в системе
  team.setup(ipcMain, {
    dir: app.getPath('userData'), appDir: path.join(__dirname, 'app'), ips: rmIps, handler: rmHandle,
    wpUpgrade: (req, sock, head) => ctl.upgrade(req, sock, head) || tab.upgrade(req, sock, head) || wp.upgrade(req, sock, head), // планшет (tab/) по https; другой компьютер — через дверь
    name: () => devName(), // имя в списке компьютеров на телефоне (teampeers.js), как в удалённом управлении
    libFile: () => profiles.libFile(), ver: app.getVersion(), // файл открытого профиля (общие песни приходят через libSaved)
    want: () => rmWant(), http: () => ({ running: !!rmSrv && !!rmPort, port: rmPort, err: rmErr }),
    seal: (s) => (safeStorage.isEncryptionAvailable() ? 'dp:' + safeStorage.encryptString(s).toString('base64') : 'raw:' + Buffer.from(s).toString('base64')),
    unseal: (s) => (s.startsWith('dp:') ? safeStorage.decryptString(Buffer.from(s.slice(3), 'base64')) : s.startsWith('raw:') ? Buffer.from(s.slice(4), 'base64').toString() : ''),
    notify: (i) => { if (control && !control.isDestroyed()) control.webContents.send('team:info', i); },
    // Телефон с правом «листать» нажал «Дальше» / слайд — окну оператора (team.js: onTeamCmd)
    cmd: (c) => { if (control && !control.isDestroyed()) control.webContents.send('team:cmd', c); },
    // Ответ со сцены («Понял», «Повтор»…) — окну оператора (stage.js: onTeamReply)
    reply: (r) => { if (control && !control.isDestroyed()) control.webContents.send('team:reply', r); },
    // Телефон с правом «править аккорды» прислал аккорды песни — окну оператора; ответ придёт через team:chordsDone
    chords: (c) => new Promise((ok, no) => {
      if (!control || control.isDestroyed()) return no(new Error('Окно программы закрыто'));
      const rid = ++chordReq;
      const t = setTimeout(() => { chordWait.delete(rid); no(new Error('Программа не ответила')); }, 8000);
      chordWait.set(rid, { ok, no, t });
      control.webContents.send('team:chords', { ...c, rid });
    }),
    // Ноты с телефона: { id, buf, name, who } — добавить (фото/PDF → листы здесь), { id, del: имя файла, who } — убрать.
    // Пишет окно оператора (team.js: onTeamSheets), ответ — тем же team:chordsDone
    sheets: async (c) => {
      const add = c.buf ? await sheetsFrom({ buf: c.buf, name: c.name }) : [];
      return new Promise((ok, no) => {
        if (!control || control.isDestroyed()) return no(new Error('Окно программы закрыто'));
        const rid = ++chordReq;
        const t = setTimeout(() => { chordWait.delete(rid); no(new Error('Программа не ответила')); }, 8000);
        chordWait.set(rid, { ok: () => ok({ n: add.length }), no, t });
        control.webContents.send('team:sheets', { id: c.id, add, del: c.del || '', who: c.who, rid });
      });
    },
    // Песня с планшета (teamapi.js: putSong): новая или текст и аранжировки. Пишет окно оператора (team.js: onTeamSong),
    // ответ — team:chordsDone с id песни
    // sheets: null — листы не трогать; иначе весь список: { file, name } — уже есть, { buf, name } — новый (фото/PDF → листы здесь)
    song: async (c) => {
      let sheets = null;
      if (c.sheets) {
        sheets = [];
        for (const x of c.sheets) {
          if (x.file) { const { width: w, height: h } = nativeImage.createFromPath(x.file).getSize(); sheets.push({ file: x.file, name: x.name, w, h }); }
          else sheets.push(...await sheetsFrom({ buf: x.buf, name: x.name }));
        }
      }
      return new Promise((ok, no) => {
        if (!control || control.isDestroyed()) return no(new Error('Окно программы закрыто'));
        const rid = ++chordReq;
        const t = setTimeout(() => { chordWait.delete(rid); no(new Error('Программа не ответила')); }, 8000);
        chordWait.set(rid, { ok, no, t });
        control.webContents.send('team:song', { ...c, sheets, rid });
      });
    },
    // Песни другого компьютера с телефона, пачкой (teamapi.js: putImport → team.js: onTeamSongs); ответ — { ids } добавленных
    // Предложенные песни (offerTake) приходят с нотами: sheets [{ name, buf }] → листы здесь
    songs: async (c) => {
      const songs = [];
      for (const s of c.songs) {
        const sheets = [];
        for (const x of s.sheets || []) try { sheets.push(...await sheetsFrom({ buf: x.buf, name: x.name })); } catch { /* лист не открылся — песня без него */ }
        songs.push({ ...s, sheets });
      }
      return new Promise((ok, no) => {
        if (!control || control.isDestroyed()) return no(new Error('Окно программы закрыто'));
        const rid = ++chordReq;
        const t = setTimeout(() => { chordWait.delete(rid); no(new Error('Программа не ответила')); }, 30000);
        chordWait.set(rid, { ok, no, t });
        control.webContents.send('team:songs', { ...c, songs, rid });
      });
    },
    // Правка без связи, подписанная тем, кто может править (teamapi.js: putEdit); принёс любой телефон (via).
    // sheets: null — листы не трогать; иначе весь список: { file, name } — уже есть, { buf, name } — новый (фото → лист здесь)
    edit: async (c) => {
      let sheets = null;
      if (c.sheets) {
        sheets = [];
        for (const x of c.sheets) {
          if (x.file) { const { width: w, height: h } = nativeImage.createFromPath(x.file).getSize(); sheets.push({ file: x.file, name: x.name, w, h }); }
          else sheets.push(...await sheetsFrom({ buf: x.buf, name: x.name }));
        }
      }
      return new Promise((ok, no) => {
        if (!control || control.isDestroyed()) return no(new Error('Окно программы закрыто'));
        const rid = ++chordReq;
        const t = setTimeout(() => { chordWait.delete(rid); no(new Error('Программа не ответила')); }, 8000);
        chordWait.set(rid, { ok, no, t });
        control.webContents.send('team:edit', { id: c.id, chords: c.chords, key: c.key, sheets, who: c.who, via: c.via, rid });
      });
    },
    // Пульт оператора на планшете (право «Полное управление», app/op.js ↔ opctl.js): команда — окну оператора, ответ — team:opDone
    op: (c) => opCall(c),
    opWant: (n) => { if (control && !control.isDestroyed()) control.webContents.send('team:opWant', n > 0); if (!n) opLiveIdle(); },
    opRtc: (r) => { if (control && !control.isDestroyed()) control.webContents.send('team:rtc', r); },
    opThumb: (v) => opThumb(v),
    opPoolThumb: (id) => opPoolThumb(id),
    opLive: (q) => opLive(q),
  });
  app.on('will-quit', team.shutdown);
  wpSetup();
  // Окно оператора раз в секунду: эти экраны идут на планшеты видео — держать их зеркала и слать кадры
  ipcMain.handle('team:castKeep', (_e, sids) => {
    for (const sid of (Array.isArray(sids) ? sids : []).slice(0, 4)) {
      const m = opMirror(String(sid));
      if (!m) continue;
      const fresh = !m.cast;
      m.cast = Date.now();
      if (fresh && m.img) opCastSend(m); // новый зритель — текущий кадр сразу
    }
  });
  ipcMain.handle('team:opDone', (_e, r) => {
    const w = r && opWait.get(r.rid);
    if (!w) return;
    opWait.delete(r.rid);
    clearTimeout(w.t);
    w.ok(opOut(r.res));
  });
  ipcMain.handle('team:chordsDone', (_e, r) => {
    const w = r && chordWait.get(r.rid);
    if (!w) return;
    chordWait.delete(r.rid);
    clearTimeout(w.t);
    if (r.err) w.no(new Error(String(r.err))); else w.ok(Array.isArray(r.ids) ? { ids: r.ids.map(String) } : r.id ? { id: String(r.id) } : {});
  });

  ipcMain.handle('pool:list', async (_e, dir) => {
    try {
      const entries = await fs.promises.readdir(dir, { withFileTypes: true });
      const dirs = [];
      const files = [];
      for (const d of entries) {
        if (d.name.startsWith('.') || d.name.startsWith('$')) continue;
        const p = path.join(dir, d.name);
        if (d.isDirectory()) dirs.push({ name: d.name, path: p });
        else {
          const kind = kindOf(p);
          if (kind) files.push(toItem(p, kind));
        }
      }
      // Для сортировки медиапула: размер и когда файл появился в папке (создание; нет его — изменение)
      await Promise.all([...dirs, ...files].map(async (x) => {
        try {
          const st = await fs.promises.stat(x.path);
          x.added = Math.round(st.birthtimeMs || st.mtimeMs || 0);
          if (!st.isDirectory()) x.size = st.size;
        } catch {}
      }));
      const byName = (a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true });
      return { ok: true, dirs: dirs.sort(byName), files: files.sort(byName) };
    } catch (err) {
      return { ok: false, error: err.code === 'ENOENT' ? 'папка не найдена' : 'нет доступа к папке', dirs: [], files: [] };
    }
  });

  // Следим за открытой папкой медиапула: добавили/удалили файл — окну приходит 'pool:changed'
  let poolWatcher = null;
  let poolWatchTimer = null;
  ipcMain.handle('pool:watch', (e, dir) => {
    if (poolWatcher) { try { poolWatcher.close(); } catch {} poolWatcher = null; }
    clearTimeout(poolWatchTimer);
    if (!dir) return false;
    const wc = e.sender;
    try {
      poolWatcher = fs.watch(dir, () => {
        // Копирование большого файла даёт много событий — ждём, пока утихнет
        clearTimeout(poolWatchTimer);
        poolWatchTimer = setTimeout(() => { if (!wc.isDestroyed()) wc.send('pool:changed', dir); }, 500);
      });
      poolWatcher.on('error', () => { try { poolWatcher.close(); } catch {} poolWatcher = null; });
      return true;
    } catch { return false; }
  });

  // Быстрый поиск (Ctrl+S): все медиафайлы закреплённых папок со всеми подпапками, без повторов
  ipcMain.handle('pool:scan', async (_e, roots) => {
    const files = [];
    const seen = new Set();
    const LIMIT = 30000;
    const walk = async (dir, depth) => {
      if (files.length >= LIMIT || depth > 12 || seen.has(dir.toLowerCase())) return;
      seen.add(dir.toLowerCase());
      let entries;
      try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const d of entries) {
        if (files.length >= LIMIT) return;
        if (d.name.startsWith('.') || d.name.startsWith('$')) continue;
        const p = path.join(dir, d.name);
        if (d.isDirectory()) await walk(p, depth + 1);
        else {
          const kind = kindOf(p);
          if (kind && !seen.has(p.toLowerCase())) { seen.add(p.toLowerCase()); files.push({ ...toItem(p, kind), dir }); }
        }
      }
    };
    for (const r of Array.isArray(roots) ? roots : []) if (r) await walk(String(r), 0);
    return files;
  });

  // Лёгкие миниатюры фото и видео (как в Проводнике), кэш — в папке thumbs/; оригинал не трогаем
  const thumbDir = () => path.join(app.getPath('userData'), 'thumbs');
  ipcMain.handle('pool:thumb', async (_e, file) => {
    try {
      const st = await fs.promises.stat(file);
      const key = crypto.createHash('md5').update(file + st.mtimeMs + st.size).digest('hex');
      const out = path.join(thumbDir(), key + '.jpg');
      if (fs.existsSync(out)) return pathToFileURL(out).href;
      let img = null;
      try { img = await nativeImage.createThumbnailFromPath(file, { width: 320, height: 320 }); } catch { /* нет миниатюры у Windows */ }
      if ((!img || img.isEmpty()) && kindOf(file) === 'image') {
        img = nativeImage.createFromPath(file);
        if (!img.isEmpty() && img.getSize().height > 240) img = img.resize({ height: 240, quality: 'good' });
      }
      if (!img || img.isEmpty()) return null;
      await fs.promises.mkdir(thumbDir(), { recursive: true });
      await fs.promises.writeFile(out, img.toJPEG(82));
      return pathToFileURL(out).href;
    } catch {
      return null;
    }
  });

  // Обложка песни: встроенная картинка (mp3 — ID3, flac, m4a) или cover.jpg/folder.jpg рядом; кэш — в thumbs/
  ipcMain.handle('music:cover', async (_e, file) => {
    try {
      const st = await fs.promises.stat(file);
      const key = crypto.createHash('md5').update('cover:' + file + st.mtimeMs + st.size).digest('hex');
      const out = path.join(thumbDir(), key + '.jpg');
      if (fs.existsSync(out)) return pathToFileURL(out).href;
      let buf = await readCover(file).catch(() => null);
      if (!buf) {
        const dir = path.dirname(file);
        const near = (await fs.promises.readdir(dir)).find((n) => /^(cover|folder|front|album)\.(jpe?g|png)$/i.test(n));
        if (near) buf = await fs.promises.readFile(path.join(dir, near));
      }
      if (!buf) return null;
      let img = nativeImage.createFromBuffer(buf);
      if (img.isEmpty()) return null;
      if (img.getSize().width > 800) img = img.resize({ width: 800, quality: 'good' });
      await fs.promises.mkdir(thumbDir(), { recursive: true });
      await fs.promises.writeFile(out, img.toJPEG(88));
      return pathToFileURL(out).href;
    } catch {
      return null;
    }
  });

  // Настоящее перетаскивание файла (как из Проводника): его можно бросить в любое окно программы
  const dragIcon = nativeImage.createFromBitmap(Buffer.alloc(32 * 32 * 4, 0xc0), { width: 32, height: 32 });
  // Можно тянуть сразу несколько файлов (выделенные в медиапуле): массив путей
  ipcMain.on('drag:start', (e, file) => {
    const files = (Array.isArray(file) ? file : [file]).filter((f) => typeof f === 'string' && fs.existsSync(f));
    if (!files.length) return;
    e.sender.startDrag(files.length > 1 ? { file: files[0], files, icon: dragIcon } : { file: files[0], icon: dragIcon });
  });

  /* ---------- Библиотеки и плейлисты ---------- */

  // Файл открытого профиля (profiles.js). В нём только своё: общие библиотеки — заглушками
  const libFile = () => profiles.libFile();
  // Всё, что видит открытый профиль: своё и общее вместе (как в окне оператора)
  const libView = () => { try { return profiles.load(undefined, { peek: true }) || {}; } catch { return {}; } };

  /* Удалённый режим: компьютер B управляет этим вместе с окном оператора A — оба сохраняют библиотеку,
     libmerge.js сводит их правки (кто раньше, тот и победил) и рассылает другому окну ('lib:remote') */
  libSharedSet = (on) => {
    libCache = { gen: null, items: new Map() };
    if (!on) { libShared = null; return; }
    if (libShared) return;
    try {
      libShared = libmerge.create({
        load: () => profiles.load(),
        write: (text, head) => {
          if (profSwitching) return { ok: false, skipped: true };
          if (!(head.libraries || []).some((l) => l && l.shared) && profiles.plain()) { const r = profiles.saveText(text); team.libSaved(text); return r; }
          const data = JSON.parse(text);
          const r = profiles.save(data);
          team.libSaved(data);
          return r;
        },
        send: (who, m) => { if (who.startsWith('B')) wp.toPeer('lib:remote', m, who.slice(1)); else controlSend0('lib:remote', m); },
      });
      // Окно A перед подключением сохранило всё на диск (wp:flush) — оно знает то же, что файл. Без этого правки B
      // не доходили до окна A, пока оно само что-нибудь не сохранит (libmerge рассылает только известным окнам)
      libShared.reset('A');
    } catch (e) { console.warn('Удалённый режим: библиотека не прочитана:', e.message); libShared = null; }
  };
  // Кто сохраняет: окно A или одно из управляющих (у каждого — свой сеанс: ноутбук и планшет сразу)
  const libWho = (e) => (e && e.remote ? 'B' + (e.peer || '') : 'A');
  libPeerGone = (sid) => { if (libShared) libShared.drop('B' + sid); };

  ipcMain.handle('lib:load', (e) => {
    if (libShared) libShared.reset(libWho(e));
    try {
      const data = profiles.load();
      if (data) team.libSaved(data); // телефонам группы — с общими песнями
      return data;
    } catch (e) { console.warn('Профиль не прочитан:', e.message); return null; }
  });

  // Файл библиотеки был повреждён: что отложено и восстановлено (profiles.js: readSafe)
  ipcMain.handle('lib:trouble', () => profiles.troubles());

  ipcMain.handle('lib:save', (_e, data) => {
    // Окно переключается на другой профиль — запоздалое сохранение старого не должно попасть в новый
    if (profSwitching) return { ok: false, skipped: true };
    if (libShared) return libShared.save(libWho(_e), data);
    // Пишется через временный файл и переименование (profiles.js), чтобы при сбое не потерять плейлисты
    const res = profiles.save(data);
    team.libSaved(data); // песни для телефонов группы (teamapi.js) — разберёт, когда телефон спросит
    return res;
  });

  // Сохранение по кускам (playlist.js: libSend): окно присылает только изменённые презентации (строками JSON),
  // остальные берутся из кэша — что присылали раньше. Без общих библиотек файл пишется готовым текстом, без разбора
  let libCache = { gen: null, items: new Map() };
  ipcMain.handle('lib:patch', (_e, p) => {
    if (profSwitching) return { ok: false, skipped: true };
    if (libShared) return libShared.patch(libWho(_e), p);
    if (!p || !Array.isArray(p.ids) || typeof p.head !== 'string') return { ok: false };
    if (p.full) libCache = { gen: p.gen, items: new Map() };
    else if (p.gen !== libCache.gen) return { resend: true };
    for (const [id, s] of Object.entries(p.items || {})) libCache.items.set(id, s);
    const parts = [];
    for (const id of p.ids) {
      const s = libCache.items.get(id);
      if (s === undefined) { libCache.gen = null; return { resend: true }; }
      parts.push(JSON.stringify(id) + ':' + s);
    }
    if (libCache.items.size > p.ids.length) { const keep = new Set(p.ids); for (const id of [...libCache.items.keys()]) if (!keep.has(id)) libCache.items.delete(id); }
    const text = '{"items":{' + parts.join(',') + '}' + (p.head.length > 2 ? ',' + p.head.slice(1) : '}');
    if (!p.shared && profiles.plain()) {
      const res = profiles.saveText(text);
      team.libSaved(text); // разберёт, когда телефон спросит
      return res;
    }
    // Есть общие библиотеки — разбор, что куда (profiles.save), как раньше
    const data = JSON.parse(text);
    const res = profiles.save(data);
    team.libSaved(data);
    return res;
  });

  /* ---------- Профили (profiles.js, окно «Настройки → Профили» — profpanel.js) ---------- */

  ipcMain.handle('profile:state', () => profiles.catalog());
  // a: { act, … }. a.reload — после команды окно перезагрузится (данные открытого профиля поменялись или открыт другой):
  // до загрузки нового окна старое ничего не пишет (lib:save, ls:backup, repo:sync)
  ipcMain.handle('profile:do', (_e, a = {}) => {
    try {
      let res = {};
      switch (a.act) {
        case 'create': res = { id: profiles.create(a.name, { libs: a.libs || [], cats: a.cats || [] }) }; break;
        case 'rename': res = { ok: profiles.rename(a.id, a.name) }; break;
        case 'remove': res = { ok: profiles.remove(a.id) }; break;
        case 'connect': res = { ok: profiles.connect(a.lib, a.id) }; break;
        case 'disconnect': res = { ok: profiles.disconnect(a.lib, a.id, !!a.keep) }; break;
        case 'cat': res = { ok: profiles.setCat(a.cat, Array.isArray(a.ids) ? a.ids : []) }; break;
        case 'switch': res = { ok: profiles.setActive(a.id) }; break;
        default: return { ok: false, error: 'unknown' };
      }
      if (res.ok === false) return { ok: false, state: profiles.catalog() };
      if (a.reload) profSwitching = true;
      return { ok: true, ...res, state: profiles.catalog() };
    } catch (e) {
      console.warn('Профили:', e.message);
      return { ok: false, error: e.message, state: profiles.catalog() };
    }
  });

  /* ---------- Облако (cloudsrv.js, окно — cloud.js): синхронизация открытого профиля через Google Диск или папку ---------- */
  require('./cloudsrv.js').setup(ipcMain, {
    devName: () => devName(),
    t: (s) => uiT(s),
    app, ud: () => app.getPath('userData'),
    profile: () => { const id = profiles.active(); const p = (profiles.state().list || []).find((x) => x.id === id); return { id, name: p && p.name }; },
    libView, saveLib: (o) => { profiles.save(o); team.libSaved(o); },
    readIndex: () => readIndex(), writeIndex: (l) => writeIndex(l), bibleDir: () => bibleDir(), owner: (kind, k) => repoOwner(kind, k),
    seal: (s) => (safeStorage.isEncryptionAvailable() ? 'dp:' + safeStorage.encryptString(s).toString('base64') : 'raw:' + Buffer.from(s).toString('base64')),
    unseal: (s) => (s.startsWith('dp:') ? safeStorage.decryptString(Buffer.from(s.slice(3), 'base64')) : s.startsWith('raw:') ? Buffer.from(s.slice(4), 'base64').toString() : ''),
    openUrl: (u) => shell.openExternal(u), openPath: (p) => shell.openPath(p),
    pickDir: async (sender) => {
      const res = await dialog.showOpenDialog(BrowserWindow.fromWebContents(sender), { title: 'Папка для синхронизации', properties: ['openDirectory', 'createDirectory'] });
      return res.canceled ? null : res.filePaths[0] || null;
    },
    blocked: () => profSwitching,
    send: (ch, data) => { if (control && !control.isDestroyed()) control.webContents.send(ch, data); },
  });

  /* ---------- Библия ---------- */

  const bibleDir = () => path.join(app.getPath('userData'), 'bibles');
  /* Файлы переводов лежат один раз (bibles\<id>.json), а список — у каждого профиля свой:
     «Основной» — bibles\index.json (как раньше), другой — profiles\<id>\bibles.json.
     Так перевод, пришедший из облака одного профиля, не появляется в другом. Профиль, у которого списка
     ещё нет, начинает со списка «Основного» (как было, пока список был общим). */
  const mainIndexFile = () => path.join(bibleDir(), 'index.json');
  const indexFile = (pid = profiles.active()) => (pid === 'main' ? mainIndexFile() : path.join(path.dirname(profiles.libFile(pid)), 'bibles.json'));
  const safeId = (id) => (/^[\w-]+$/.test(String(id)) ? String(id) : null);
  const readList = (f) => { try { const l = JSON.parse(fs.readFileSync(f, 'utf8')); return Array.isArray(l) ? l : null; } catch { return null; } };
  // id переводов из списков других профилей: их файлы «Основной» не подбирает себе и не удаляет
  function otherIds(pid = profiles.active()) {
    const ids = new Set();
    for (const p of profiles.state().list || []) {
      if (p.id === pid) continue;
      for (const b of readList(indexFile(p.id)) || []) if (b && b.id) ids.add(String(b.id));
    }
    return ids;
  }
  // Список переводов. Если index.json «Основного» потерян или повреждён, переводы не пропадают:
  // каждый лежит своим файлом, и такие файлы (кроме переводов других профилей) снова попадают в список.
  function readIndex() {
    const pid = profiles.active();
    let list = readList(indexFile(pid));
    if (!list && pid !== 'main') { list = (readList(mainIndexFile()) || []).filter((b) => b && safeId(b.id)); writeIndex(list); }
    if (!list) list = [];
    list = list.filter((b) => b && safeId(b.id) && fs.existsSync(path.join(bibleDir(), b.id + '.json')));
    if (pid !== 'main') return list;
    let found = false;
    let files = [];
    try { files = fs.readdirSync(bibleDir()); } catch { files = []; }
    const others = files.length ? otherIds(pid) : new Set();
    for (const f of files) {
      const id = f.endsWith('.json') && f !== 'index.json' ? safeId(f.slice(0, -5)) : null;
      if (!id || others.has(id) || list.some((b) => b.id === id)) continue;
      let name = id;
      try { name = JSON.parse(fs.readFileSync(path.join(bibleDir(), f), 'utf8')).name || id; } catch { continue; }
      list.push({ id, name: String(name), lang: '' });
      found = true;
    }
    if (found) writeIndex(list);
    return list;
  }
  function writeIndex(list) {
    const f = indexFile();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f + '.tmp', JSON.stringify(list));
    fs.renameSync(f + '.tmp', f);
  }
  // Одинаковые названия различаем: «Синодальный», «Синодальный (2)»
  function uniqueName(list, name) {
    name = String(name || 'Перевод').trim().slice(0, 200) || 'Перевод';
    const taken = new Set(list.map((b) => String(b.name).toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; ; i++) if (!taken.has(`${name} (${i})`.toLowerCase())) return `${name} (${i})`;
  }

  function decodeText(buf) {
    if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.toString('utf8', 3);
    if (buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le', 2);
    if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.subarray(2));
    const s = new TextDecoder('utf-8').decode(buf);
    if ((s.match(/\uFFFD/g) || []).length > 10) return new TextDecoder('windows-1251').decode(buf);
    return s;
  }

  ipcMain.handle('bible:list', () => readIndex());

  ipcMain.handle('bible:pick', async () => {
    const res = await dialog.showOpenDialog(control, {
      title: 'Добавить перевод Библии',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Файлы Библии', extensions: ['xml', 'osis', 'zefania', 'json', 'txt', 'csv', 'tsv', 'usfm', 'sfm', 'zip', 'sqlite3', 'sqlite', 'db', 'mybible', 'bblx'] },
        { name: 'Все файлы', extensions: ['*'] },
      ],
    });
    return res.canceled ? [] : res.filePaths;
  });

  // Текстовые файлы отдаются как текст (разбирает bible.js), базы MyBible/e-Sword — готовыми строками стихов
  ipcMain.handle('bible:read', (_e, file) => {
    const name = path.basename(file, path.extname(file));
    const buf = fs.readFileSync(file);
    if (buf.toString('latin1', 0, 15) === 'SQLite format 3') return { name, ...bibleFromSqlite(buf, name) };
    if (buf.readUInt32LE(0) === 0x04034b50) {
      // ZIP (например, USFM с ebible.org): склеиваем все текстовые файлы Библии
      const parts = unzip(buf).filter((f) => /\.(usfm|sfm|ptx|xml|osis|json|txt|csv|tsv)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
      if (!parts.length) throw new Error('в архиве нет файлов Библии');
      const db = parts.find((f) => f.data.toString('latin1', 0, 15) === 'SQLite format 3');
      if (db) return { name, ...bibleFromSqlite(db.data, name) };
      const usfm = parts.filter((f) => /\.(usfm|sfm|ptx)$/i.test(f.name));
      if (usfm.length) return { name, text: usfm.map((f) => decodeText(f.data)).join('\n'), format: 'USFM' };
      return { name, text: decodeText(parts[0].data) };
    }
    return { name, text: decodeText(buf) };
  });

  // Минимальное чтение SQLite (только таблицы): хватает для модулей MyBible и e-Sword
  function sqliteReader(buf) {
    let pageSize = buf.readUInt16BE(16);
    if (pageSize === 1) pageSize = 65536;
    const usable = pageSize - buf[20];
    const enc = buf.readUInt32BE(56);
    const textDec = new TextDecoder(enc === 2 ? 'utf-16le' : enc === 3 ? 'utf-16be' : 'utf-8');
    const varint = (p) => varintIn(buf, p);
    // Содержимое ячейки с учётом страниц продолжения
    const payload = (p, len) => {
      const maxLocal = usable - 35;
      if (len <= maxLocal) return buf.subarray(p, p + len);
      const min = Math.floor(((usable - 12) * 32) / 255) - 23;
      let local = min + ((len - min) % (usable - 4));
      if (local > maxLocal) local = min;
      const parts = [buf.subarray(p, p + local)];
      let left = len - local;
      let next = buf.readUInt32BE(p + local);
      while (next && left > 0) {
        const o = (next - 1) * pageSize;
        const take = Math.min(left, usable - 4);
        parts.push(buf.subarray(o + 4, o + 4 + take));
        left -= take;
        next = buf.readUInt32BE(o);
      }
      return Buffer.concat(parts);
    };
    const record = (rec) => {
      let [hsize, p] = varintIn(rec, 0);
      const types = [];
      while (p < hsize) { const r = varintIn(rec, p); types.push(r[0]); p = r[1]; }
      let d = hsize;
      return types.map((t) => {
        if (t === 0) return null;
        if (t === 8) return 0;
        if (t === 9) return 1;
        if (t >= 1 && t <= 6) {
          const n = [0, 1, 2, 3, 4, 6, 8][t];
          const v = n === 8 ? Number(rec.readBigInt64BE(d)) : rec.readIntBE(d, n);
          d += n;
          return v;
        }
        if (t === 7) { const v = rec.readDoubleBE(d); d += 8; return v; }
        const n = t >= 12 ? Math.floor((t - 12) / 2) : 0;
        const s = rec.subarray(d, d + n);
        d += n;
        return t % 2 ? textDec.decode(s) : Buffer.from(s);
      });
    };
    function varintIn(b, p) {
      let v = 0;
      for (let i = 0; i < 8; i++) {
        const x = b[p + i];
        v = v * 128 + (x & 0x7f);
        if (x < 0x80) return [v, p + i + 1];
      }
      return [v * 256 + b[p + 8], p + 9];
    }
    // Все строки таблицы по номеру корневой страницы: [rowid, значения]
    const rows = (root) => {
      const out = [];
      const walk = (pg, depth) => {
        if (depth > 40) return;
        const o = (pg - 1) * pageSize;
        const h = pg === 1 ? 100 : 0;
        const type = buf[o + h];
        const cells = buf.readUInt16BE(o + h + 3);
        const ptrs = o + h + (type === 5 ? 12 : 8);
        for (let i = 0; i < cells; i++) {
          const c = o + buf.readUInt16BE(ptrs + i * 2);
          if (type === 5) walk(buf.readUInt32BE(c), depth + 1);
          else if (type === 13) {
            const [len, p1] = varint(c);
            const [rowid, p2] = varint(p1);
            try { out.push([rowid, record(payload(p2, len))]); } catch { /* повреждённая строка */ }
          }
        }
        if (type === 5) walk(buf.readUInt32BE(o + h + 8), depth + 1);
      };
      walk(root, 0);
      return out;
    };
    // Таблицы из sqlite_master и имена их столбцов из CREATE TABLE
    const tables = new Map();
    for (const [, r] of rows(1)) {
      if (r[0] !== 'table' || !r[3]) continue;
      const sql = String(r[4] || '');
      const body = sql.slice(sql.indexOf('(') + 1, sql.lastIndexOf(')'));
      const cols = [];
      let depth = 0, cur = '';
      for (const ch of body + ',') {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        if (ch === ',' && !depth) { cols.push(cur.trim()); cur = ''; } else cur += ch;
      }
      const defs = cols.filter((c) => c && !/^(primary|unique|constraint|foreign|check)\s/i.test(c))
        .map((c) => ({ name: c.split(/\s+/)[0].replace(/^["'`[]|["'`\]]$/g, '').toLowerCase(), rowid: /integer\s+(not\s+null\s+)?primary\s+key/i.test(c), int: /^\S+\s+integer/i.test(c) }));
      // «PRIMARY KEY (id)» отдельной строкой (OpenLP): такой столбец INTEGER — тоже номер строки, в записи он пустой
      const pk = cols.map((c) => c.match(/^primary\s+key\s*\(\s*["'`[]?(\w+)["'`\]]?\s*\)$/i)).find(Boolean);
      const pkd = pk && defs.find((d) => d.name === pk[1].toLowerCase());
      if (pkd && pkd.int) pkd.rowid = true;
      tables.set(String(r[1]).toLowerCase(), { root: r[3], defs });
    }
    const table = (name) => {
      const t = tables.get(name);
      if (!t) return null;
      return rows(t.root).map(([rowid, vals]) => {
        const o = { _rowid: rowid };
        t.defs.forEach((d, i) => { o[d.name] = d.rowid && vals[i] == null ? rowid : vals[i]; });
        return o;
      });
    };
    return { table, has: (n) => tables.has(n) };
  }

  // Номера книг MyBible (10 — Бытие … 730 — Откровение) в канонические 1–66
  const MYBIBLE = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 190, 220, 230, 240, 250, 260, 290, 300, 310,
    330, 340, 350, 360, 370, 380, 390, 400, 410, 420, 430, 440, 450, 460, 470, 480, 490, 500, 510, 520, 530, 540, 550, 560, 570,
    580, 590, 600, 610, 620, 630, 640, 650, 660, 670, 680, 690, 700, 710, 720, 730];

  function bibleFromSqlite(buf, fileName) {
    const db = sqliteReader(buf);
    const str = (v) => (Buffer.isBuffer(v) ? (() => { try { return zlib.inflateSync(v).toString('utf8'); } catch { return v.toString('utf8'); } })() : String(v == null ? '' : v));
    const rows = [];
    let name = fileName;
    if (db.has('verses')) {
      // MyBible: verses(book_number, chapter, verse, text), books(book_number, long_name), info(name, value)
      const info = db.table('info') || [];
      const desc = info.find((r) => r.name === 'description');
      if (desc && desc.value) name = String(desc.value);
      const books = new Map((db.table('books') || db.table('books_all') || []).map((b) => [Number(b.book_number), String(b.long_name || b.short_name || '')]));
      const clean = (t) => t.replace(/<S>.*?<\/S>|<m>.*?<\/m>|<f>.*?<\/f>|<n>.*?<\/n>|<h>.*?<\/h>/gis, '').replace(/<br\s*\/?>|<pb\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '');
      for (const r of db.table('verses')) {
        const bn = Number(r.book_number);
        const canon = MYBIBLE.indexOf(bn) + 1;
        rows.push({ canon, book: books.get(bn) || '', c: Number(r.chapter), v: Number(r.verse), t: clean(str(r.text)) });
      }
      return { rows, name, format: 'MyBible' };
    }
    if (db.has('bible')) {
      // e-Sword: Bible(Book, Chapter, Verse, Scripture) в RTF, Details(Title, Description)
      const det = (db.table('details') || [])[0] || {};
      name = String(det.title || det.description || det.abbreviation || fileName);
      const rtf = (t) => t
        .replace(/\{\\cf\d+\\super[^}]*\}|\\super\s+\S+/g, '')
        .replace(/\\u(-?\d+)\??/g, (m, n) => String.fromCharCode(n < 0 ? +n + 65536 : +n))
        .replace(/\\'([0-9a-f]{2})/gi, (m, h) => new TextDecoder('windows-1251').decode(Buffer.from([parseInt(h, 16)])))
        .replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '');
      for (const r of db.table('bible')) rows.push({ canon: Number(r.book) <= 66 ? Number(r.book) : 0, book: '', c: Number(r.chapter), v: Number(r.verse), t: rtf(str(r.scripture)) });
      return { rows, name, format: 'e-Sword' };
    }
    throw new Error('в базе нет таблицы стихов (поддерживаются MyBible и e-Sword)');
  }

  // Каждый добавленный перевод — новый файл с новым id: уже установленные никогда не заменяются
  ipcMain.handle('bible:save', (_e, bible) => {
    const list = readIndex();
    let id = crypto.randomUUID();
    while (fs.existsSync(path.join(bibleDir(), id + '.json'))) id = crypto.randomUUID();
    bible.id = id;
    bible.name = uniqueName(list, bible.name);
    const books = Array.isArray(bible.books) ? bible.books : [];
    const verses = books.reduce((n, b) => n + (b.chapters || []).reduce((m, c) => m + c.filter(Boolean).length, 0), 0);
    fs.mkdirSync(bibleDir(), { recursive: true });
    const file = path.join(bibleDir(), id + '.json');
    fs.writeFileSync(file + '.tmp', JSON.stringify(bible));
    fs.renameSync(file + '.tmp', file);
    list.push({
      id, name: bible.name, lang: String(bible.lang || ''),
      file: String(bible.file || ''), format: String(bible.format || ''), added: Date.now(), books: books.length, verses,
    });
    writeIndex(list);
    return { id, name: bible.name, list };
  });

  // Порядок, названия и языки переводов из окна настройки переводов
  ipcMain.handle('bible:setIndex', (_e, wanted) => {
    const known = new Map(readIndex().map((b) => [b.id, b]));
    const list = (Array.isArray(wanted) ? wanted : [])
      .filter((b) => b && known.has(b.id))
      .map((b) => ({ ...known.get(b.id), name: String(b.name || known.get(b.id).name).slice(0, 200), lang: String(b.lang || '').slice(0, 20), abbr: String(b.abbr || '').slice(0, 20) }));
    for (const b of known.values()) if (!list.some((x) => x.id === b.id)) list.push(b);
    writeIndex(list);
    return list;
  });

  ipcMain.handle('bible:load', (_e, id) => {
    const sid = safeId(id);
    if (!sid) return null;
    try {
      const bible = JSON.parse(fs.readFileSync(path.join(bibleDir(), sid + '.json'), 'utf8'));
      const entry = readIndex().find((b) => b.id === sid);
      if (entry) bible.name = entry.name; // название могли поменять в настройках
      return bible;
    } catch { return null; }
  });

  ipcMain.handle('bible:delete', (_e, id) => {
    const sid = safeId(id);
    if (sid && !otherIds().has(sid)) fs.rmSync(path.join(bibleDir(), sid + '.json'), { force: true }); // нужен другому профилю — файл остаётся
    const list = readIndex().filter((b) => b.id !== sid);
    writeIndex(list);
    return list;
  });
});

/* ---------- Удалённый режим (workplace.js): этим компьютером (A) управляет другой (B), или наоборот ----------
   A: «Разрешить управление» (Настройки → Удалённое управление) — код из 6 цифр; B подключился → окно оператора A
   сохраняет всё (wp:flush → profFlush) и работает дальше вместе с B: библиотеку сводит libmerge.js (libShared),
   что на экране — оба окна сообщают друг другу (wp:live). «×» на плашке вверху — забрать управление (отключить B).
   B: «Подключиться» → окно B перезагружается и работает с данными A (profile:boot → wp:<имя>, ls:restore — снимок A). */
const wpFile = () => path.join(app.getPath('userData'), 'workplace.json');
function wpSaved() { try { const j = JSON.parse(fs.readFileSync(wpFile(), 'utf8')); return j && typeof j === 'object' ? j : {}; } catch { return {}; } }
// Имя этого компьютера для других (удалённое управление, облако): своё из настроек или имя Windows
const devName = () => String(wpSaved().name || '').trim() || os.hostname();
let wpFlushWait = null;
let libShared = null;          // libmerge.js, пока компьютер B управляет этим вместе с окном A
let libSharedSet = () => {};   // (lib:load …) — задаётся рядом с обработчиками библиотеки
let libPeerGone = () => {};     // одно из управляющих устройств ушло насовсем — его доля в сведении не нужна
/* ---------- R5: «Смотреть без управления» — экран компьютера A в обычном окне на B ----------
   output.html, как у окна вывода, но в своей сессии: её file:// берётся у A (workplace.js: watchFile), окно
   оператора B этого не касается. Звук выключен. Закрыли окно — перестали смотреть */
const wpWatch = { win: null, ready: false, queue: [] };
function wpWatchOpen({ name, replay }) {
  if (wpWatch.win && !wpWatch.win.isDestroyed()) wpWatch.win.destroy();
  const ses = session.fromPartition('wpwatch');
  if (!ses.__wp) { ses.__wp = true; ses.protocol.handle('file', (req) => wp.watchFile(req)); }
  const win = new BrowserWindow({ width: 960, height: 540 + 32, minWidth: 320, minHeight: 200, backgroundColor: '#000000', title: uiT('Экран компьютера «' + name + '»'), autoHideMenuBar: true, webPreferences: { ...webPreferences, partition: 'wpwatch' } });
  wpWatch.win = win; wpWatch.ready = false; wpWatch.queue = (replay || []).slice();
  win.setMenuBarVisibility(false);
  win.webContents.setAudioMuted(true);
  win.on('page-title-updated', (e) => e.preventDefault());
  win.webContents.on('did-finish-load', () => {
    if (wpWatch.win !== win) return;
    wpWatch.ready = true;
    for (const [ch, d] of wpWatch.queue.splice(0)) win.webContents.send(ch, d);
  });
  win.on('closed', () => { if (wpWatch.win === win) { wpWatch.win = null; wp.watchStop(); } });
  win.loadFile('output.html', { query: { screen: 'main' } });
}
function wpWatchSend(ch, d) {
  const w = wpWatch.win;
  if (!w || w.isDestroyed()) return;
  if (!wpWatch.ready) { wpWatch.queue.push([ch, d]); return; }
  w.webContents.send(ch, d);
}

function wpSetup() {
  const isOp = () => !!control && !control.isDestroyed() && /\/index\.html$/i.test(new URL(control.webContents.getURL() || 'file:///x').pathname);
  deck.setup({ hostOk: (req) => team.hostOk(req), on: () => ctl.on(), ver: app.getVersion() });
  tab.setup({ hostOk: (req) => team.hostOk(req), ver: app.getVersion(), name: devName, on: () => wp.hostOn(),
    // планшет выбирает компьютер в сети: этот — «дверь» к остальным (tabsrv.js: /tab/pcs, /tab/pc/<id>/…)
    pcs: (fresh) => wp.pcs(fresh), pcAddr: (id) => wp.pcAddr(id), pcSelf: () => wp.pcSelf(), selfId: () => wp.pcSelf().id });
  wp.setup({
    name: devName,
    originOk: (req) => tab.originOk(req), // планшет (tab/) с этого же адреса — можно из браузера
    profile: () => profiles.active(),
    ips: rmIps,
    port: () => rmPort,
    want: () => rmWant(),
    saved: wpSaved,
    save: (patch) => { try { fs.writeFileSync(wpFile(), JSON.stringify({ ...wpSaved(), ...patch })); } catch { /* не страшно */ } },
    log: (s) => console.log(s),
    switching: () => profSwitching,
    notify: (st) => controlSend0('wp:state', st),
    toControl: (ch, d) => controlSend0(ch, d),
    // Вызовы с B выполняются так, будто их сделало окно оператора A (pool:watch шлёт ему события — дойдут до B)
    event: (peer) => (control && !control.isDestroyed() ? { sender: control.webContents, senderFrame: control.webContents.mainFrame, remote: true, peer } : { sender: null, remote: true, peer }),
    // Перехват: окно A — всё несохранённое на диск (renderer: wpui.js → profFlush), не дольше 20 с
    flush: () => new Promise((ok) => {
      if (!isOp()) { ok(null); return; }
      const t = setTimeout(() => { wpFlushWait = null; ok(null); }, 20000);
      wpFlushWait = (r) => { clearTimeout(t); wpFlushWait = null; ok(r || null); };
      controlSend0('wp:flush', {});
    }),
    // B подключился / ушёл насовсем: правки библиотеки двух окон — через libmerge.js
    peer: (on) => libSharedSet(on),
    peerGone: (sid) => libPeerGone(sid),
    // B сменил показ — окну A (оно продолжает с того же места и видит, что на экране)
    live: (s) => controlSend0('wp:live', s),
    // B нажал в проигрывателе — исполняет окно A (музыка звучит в зале)
    mu: (x) => controlSend0('wp:mu', x),
    // B поменял общие настройки или сцены — окну A (wpsync.js)
    sync: (x) => controlSend0('wp:sync', x),
    lsRead: () => { try { return JSON.parse(fs.readFileSync(lsBackupFile(), 'utf8')); } catch { return null; } },
    lsWrite: (data) => {
      try {
        const f = lsBackupFile();
        fs.writeFileSync(f + '.tmp', JSON.stringify(data));
        fs.renameSync(f + '.tmp', f);
      } catch { /* в следующий раз */ }
    },
    // Окно B — с данными A или снова со своими: как при смене профиля, уходящее окно ничего не пишет
    // Файлы A для окна B (wpfiles.js): папка данных — вся; остальное — если путь или его папка упомянуты в данных
    fileRoots: () => [app.getPath('userData')],
    dataFiles: () => [profiles.libFile(), lsBackupFile(), path.join(app.getPath('userData'), 'shared', 'shared.json')],
    // B: адреса file:// окна — с компьютера A, кроме файлов самой программы
    appDirs: [__dirname, process.resourcesPath].filter(Boolean),
    localFetch: (req) => net.fetch(req, { bypassCustomProtocolHandlers: true }),
    fileProto: (on) => {
      try { if (protocol.isProtocolHandled('file')) protocol.unhandle('file'); } catch { /* не был */ }
      if (on) protocol.handle('file', (req) => wp.fileRequest(req));
    },
    upDir: () => path.join(app.getPath('userData'), 'remote-files'), // файлы, перетащенные в окно управляющего компьютера
    // R5: что на экранах на самом деле — сверить снимок окна оператора; всё, что нужно новому окну вывода, — зрителю
    outCurrent: () => current,
    outReplay: () => [['output:settings', outputSettings], ...replayList()],
    watchOpen: (x) => wpWatchOpen(x),
    watchSend: (ch, d) => wpWatchSend(ch, d),
    watchClose: () => { const w = wpWatch.win; wpWatch.win = null; if (w && !w.isDestroyed()) w.destroy(); },
    focus: () => { if (control && !control.isDestroyed()) { if (control.isMinimized()) control.restore(); control.focus(); } },
    reload: () => { if (!control || control.isDestroyed()) return; profSwitching = true; control.loadFile('index.html').catch(() => {}); },
  });
  ipcMain.handle('wp:state', () => wp.state());
  ipcMain.handle('wp:host', (_e, on) => wp.hostSet(on));
  ipcMain.handle('wp:setName', (_e, n) => wp.setName(n)); // своё имя компьютера (пусто — имя Windows)
  ipcMain.handle('wp:connect', (_e, x) => wp.connect(x || {}));
  ipcMain.handle('wp:disconnect', () => wp.disconnect());
  ipcMain.handle('wp:take', () => wp.hostTakeBack()); // плашка A: «Забрать управление»
  ipcMain.handle('wp:find', () => wp.discover(1500)); // B: компьютеры A в сети
  ipcMain.handle('wp:show', () => wp.takeShow()); // R5: окно оператора загрузилось — что на экране (один раз)
  ipcMain.on('wp:showPut', (_e, x) => wp.showPut(x)); // R5: B — свежий снимок показа на A
  ipcMain.on('wp:muPut', (_e, x) => wp.muPut(x));
  ipcMain.on('wp:syncPut', (_e, x) => wp.syncPut(x)); // общие настройки и сцены двух окон (wpsync.js) // музыка: B — команда проигрывателю A, A — что играет (music.js)
  ipcMain.handle('wp:watchStop', () => wp.watchStop()); // R5: перестать смотреть экран A
  ipcMain.handle('wp:forget', (_e, id) => wp.hostForget(String(id || ''))); // A: забыть запомненный компьютер
  ipcMain.handle('wp:flushed', (_e, r) => { if (wpFlushWait) wpFlushWait(r); return true; });
  ipcMain.handle('wp:bye', () => wp.takeBye()); // окно B после отключения: почему (один раз)
  ipcMain.handle('wp:dialogDone', (_e, x) => wp.dialogDone(x)); // окно обзора B ответило
  ipcMain.on('wp:upmap', (e, p) => { e.returnValue = wp.uploadMap(String(p || '')); }); // перетащенный файл → путь на A
  // Окно обзора B: папки ЭТОГО компьютера (вызов приходит с B как обычный). Только пока открыт выбор файлов
  ipcMain.handle('wpfs:list', (_e, dir) => {
    if (!wp.dialogPending()) throw new Error('Окно выбора уже закрыто');
    const wf = require('./wpfiles');
    const places = [['Рабочий стол', 'desktop'], ['Документы', 'documents'], ['Изображения', 'pictures'], ['Видео', 'videos'], ['Музыка', 'music'], ['Загрузки', 'downloads']]
      .map(([name, k]) => { try { return { name, path: app.getPath(k) }; } catch { return null; } }).filter(Boolean);
    places.unshift({ name: 'Домашняя папка', path: os.homedir() });
    return { ...wf.listDir(dir || os.homedir()), places, drives: wf.drives(), sep: path.sep };
  });
  app.on('will-quit', wp.shutdown);
}

/* ---------- Пульт с телефона (remote.js): свой маленький веб-сервер в локальной сети ----------
   Оператор даёт доступ к одной презентации — у доступа свой ключ (token) и QR-код со ссылкой
   http://<адрес ПК>:<порт>/r/<ключ>. Телефон видит только эту презентацию: слайды, что на экране, что дальше,
   листает (если разрешено) и правит текст (если разрешено). Команды идут в окно оператора (remote:cmd) —
   показ тот же, что щелчком мыши. Картинки слайдов рисует скрытое окно thumb.html, «Сейчас на экране» —
   скрытое окно-зеркало вывода (output.html), оба без экрана (offscreen) и только пока ими пользуются. */
const RM_PORT = 8090;
let rmSrv = null;
let rmPort = 0;
let rmErr = '';
let rmState = { grants: [], size: { W: 1920, H: 1080 } }; // от окна оператора
let rmRev = 1;
const rmWait = new Set(); // долгие запросы телефонов: ждут перемен
const rmThumbs = new Map(); // v → JPEG
let rmMirror = null;
let rmMirrorFrame = null;
let rmMirrorUsed = 0;
let rmSeen = null; // последний запрос не с этого компьютера: { ip, at } — видно в окне доступа, доходит ли телефон

const rmGrant = (t) => rmState.grants.find((g) => g.token === String(t || '')) || null;
function rmIps() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    // 169.254… — адаптер без сети (Windows выдал адрес сам): телефон по нему не подключится
    for (const a of list || []) if (a && a.family === 'IPv4' && !a.internal && !/^169\.254\./.test(a.address)) out.push(a.address);
  }
  // Домашние сети (192.168…, 10…) — первыми
  return out.sort((a, b) => (/^(192\.168|10\.)/.test(b) ? 1 : 0) - (/^(192\.168|10\.)/.test(a) ? 1 : 0));
}
const rmInfo = () => ({ running: !!rmSrv && !!rmPort, port: rmPort, ips: rmIps(), error: rmErr, seen: rmSeen });
const rmHash = (x) => crypto.createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 12);

function rmStart() {
  if (rmSrv) return;
  rmErr = '';
  rmSrv = http.createServer(rmHandle);
  let port = RM_PORT;
  rmSrv.on('error', (err) => {
    // Порт занят — пробуем следующий
    if (err && err.code === 'EADDRINUSE' && port < RM_PORT + 20) { port++; setTimeout(() => rmSrv && rmSrv.listen(port, '0.0.0.0'), 50); return; }
    rmErr = String((err && err.message) || err);
    rmPort = 0;
    rmNotify();
  });
  rmSrv.on('listening', () => { rmPort = port; rmNotify(); });
  // WebSocket группы /ws и управляющего компьютера /wp (workplace.js)
  rmSrv.on('upgrade', (req, sock, head) => { if (!ctl.upgrade(req, sock, head) && !tab.upgrade(req, sock, head) && !wp.upgrade(req, sock, head) && !team.upgrade(req, sock, head)) sock.destroy(); });
  rmSrv.listen(port, '0.0.0.0');
}
function rmStop() {
  if (!rmSrv) return;
  for (const w of rmWait) { clearTimeout(w.timer); try { w.res.end('{}'); } catch {} }
  rmWait.clear();
  ctl.stop();
  rmSrv.close();
  rmSrv = null;
  rmPort = 0;
  rmMirrorClose();
  rmNotify();
}
const rmNotify = () => { if (control && !control.isDestroyed()) control.webContents.send('remote:info', rmInfo()); team.changed(); wp.changed(); ctlChanged(); if (ctlCfgLast) ctlLocalWrite(ctlCfgLast); };
// Сервер нужен, пока есть хоть один доступ к презентации или включён доступ для группы (простой адрес /app/ по Wi-Fi)
let chordReq = 0;
const chordWait = new Map(); // ответы окна оператора на аккорды с телефона
const rmWant = () => { if (rmState.grants.length || team.on() || wp.hostOn() || ctl.on()) rmStart(); else rmStop(); };

// Что видит телефон: только своя презентация
function rmView(g) {
  return {
    rev: rmRev, name: g.name, show: !!g.show, edit: !!g.edit, live: g.live || null, other: !!g.other, frozen: !!frozen,
    draw: !!g.draw, view: g.view || null, ink: Number(g.ink) || 0, zoomMs: Number(g.zoomMs) || 1000, // режим «Рисовать»
    aspect: rmState.size.W / rmState.size.H || 16 / 9,
    slides: g.slides.map((s) => ({ id: s.id, k: s.k, label: s.label || '', text: s.text || '', v: s.v })),
  };
}

function rmSend(res, code, type, body, extra) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', ...(extra || {}) });
  res.end(body);
}
const rmJson = (res, x) => rmSend(res, 200, 'application/json; charset=utf-8', JSON.stringify(x));

function rmHandle(req, res) {
  if (deck.route(req, res, new URL(req.url, 'http://x'))) return; // пульт кнопок: /deck/ (decksrv.js) — страница без данных, вход по ключу /ctl
  if (ctl.route(req, res, new URL(req.url, 'http://x'))) return; // внешние устройства: /ctl/… (ctlsrv.js) — со своим ключом
  // Кто стучится: телефон (не этот компьютер) — запомнить и сказать окну оператора (не чаще раза в 3 с)
  const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (ip && ip !== '127.0.0.1' && ip !== '::1' && !rmIps().includes(ip)) {
    const old = rmSeen;
    rmSeen = { ip, at: Date.now() };
    if (!old || old.ip !== ip || rmSeen.at - old.at > 3000) rmNotify();
  }
  const u = new URL(req.url, 'http://x');
  if (team.route(req, res, u)) return; // приложение группы: /app/… (teamsrv.js)
  if (tab.route(req, res, u)) return; // приложение для планшета: /tab/… (tabsrv.js)
  if (wp.serveFile(req, res, u)) return; // файл этого компьютера для управляющего (workplace.js, wpfiles.js)
  const t = u.searchParams.get('t');
  const m = /^\/r\/([0-9a-z]+)\/?$/.exec(u.pathname);
  if (m) {
    if (!rmGrant(m[1])) return rmSend(res, 404, 'text/html; charset=utf-8', '<meta name="viewport" content="width=device-width"><p style="font:18px sans-serif">' + uiT('Доступ закрыт или ссылка устарела. Попросите оператора показать новый QR-код.') + '</p>');
    // язык страницы — язык программы (словарь — внутри phone.html)
    return fs.readFile(path.join(__dirname, 'phone.html'), 'utf8', (err, txt) => (err ? rmSend(res, 500, 'text/plain', 'нет phone.html') : rmSend(res, 200, 'text/html; charset=utf-8', txt.replace('<html lang="ru">', `<html lang="${uiLangNow}">`))));
  }
  if (u.pathname === '/icon.png') return fs.readFile(path.join(__dirname, 'brand', 'icon-256.png'), (err, buf) => (err ? rmSend(res, 404, 'text/plain', '') : rmSend(res, 200, 'image/png', buf)));
  const g = rmGrant(t);
  if (u.pathname.startsWith('/api/') && !g) return rmSend(res, 403, 'application/json', '{"gone":true}');
  if (u.pathname === '/api/state') {
    // Долгий опрос: ответ сразу, если что-то поменялось, иначе ждём до 20 с
    if (Number(u.searchParams.get('rev')) !== rmRev) return rmJson(res, rmView(g));
    const w = { res, t, timer: setTimeout(() => { rmWait.delete(w); const gg = rmGrant(t); if (gg) rmJson(res, rmView(gg)); else rmSend(res, 403, 'application/json', '{"gone":true}'); }, 20000) };
    rmWait.add(w);
    res.on('close', () => { clearTimeout(w.timer); rmWait.delete(w); }); // телефон ушёл — не ждать
    return;
  }
  if (u.pathname === '/api/thumb') {
    const s = g.slides.find((x) => x.id === u.searchParams.get('s'));
    if (!s || !s.content) return rmSend(res, 404, 'text/plain', '');
    return rmThumb(s).then((buf) => (buf ? rmSend(res, 200, 'image/jpeg', buf, { 'Cache-Control': 'max-age=3600' }) : rmSend(res, 404, 'text/plain', '')));
  }
  if (u.pathname === '/api/live') {
    rmMirrorUsed = Date.now();
    const big = u.searchParams.get('big') === '1'; // режим «Рисовать» на телефоне: картинка крупнее и чаще
    rmMirrorOpen(big);
    let img = rmMirrorFrame;
    const mw = big ? 960 : 480;
    if (img && !img.isEmpty() && img.getSize().width > mw) img = img.resize({ width: mw }); // зеркало открыто крупным для пульта оператора
    return img && !img.isEmpty() ? rmSend(res, 200, 'image/jpeg', img.toJPEG(70)) : rmSend(res, 204, 'image/jpeg', '');
  }
  if (u.pathname === '/api/cmd' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 200000) req.destroy(); });
    req.on('end', () => {
      let msg = {};
      try { msg = JSON.parse(body) || {}; } catch {}
      const cmd = String(msg.cmd || '');
      // Стоп-кадр в зале: включить и отменить — с правом «Листать»
      if (cmd === 'freeze') {
        if (!g.show) return rmJson(res, { ok: false, error: uiT('Нет доступа') });
        freezeSet(!!msg.on, 'phone:' + g.name);
        return rmJson(res, { ok: true, frozen: !!frozen });
      }
      const okShow = g.show && ['show', 'next', 'prev', 'clear'].includes(cmd);
      const okEdit = g.edit && cmd === 'edit' && typeof msg.text === 'string';
      const okDraw = g.draw && ['ink', 'view'].includes(cmd); // «Рисовать»: ручка, маркер, крупный план (remote.js: rmDraw)
      if (!okShow && !okEdit && !okDraw) return rmJson(res, { ok: false, error: uiT('Нет доступа') });
      if (okDraw && !g.live) return rmJson(res, { ok: false, error: uiT('Сначала покажите на экране слайд своей презентации') });
      if (control && !control.isDestroyed()) {
        control.webContents.send('remote:cmd', okDraw
          ? { token: g.token, cmd, op: String(msg.op || ''), shape: msg.shape && typeof msg.shape === 'object' ? msg.shape : null, v: msg.v && typeof msg.v === 'object' ? msg.v : null }
          : { token: g.token, cmd, sid: String(msg.sid || ''), text: okEdit ? msg.text.slice(0, 20000) : undefined });
      }
      rmJson(res, { ok: true });
    });
    return;
  }
  rmSend(res, 404, 'text/plain; charset=utf-8', 'нет такой страницы');
}

// Картинки слайдов: одно скрытое окно, по очереди
let rmThumbWin = null;
let rmThumbQ = Promise.resolve();
let rmThumbFrame = null;
function rmThumbSize() {
  const { W, H } = rmState.size;
  return { width: 480, height: Math.max(120, Math.min(960, Math.round((480 * H) / W) || 270)) };
}
function rmThumbOpen() {
  if (rmThumbWin && !rmThumbWin.isDestroyed()) return Promise.resolve(rmThumbWin);
  const sz = rmThumbSize();
  rmThumbWin = new BrowserWindow({ ...sz, show: false, frame: false, useContentSize: true, webPreferences: offscreenPrefs() });
  rmThumbWin.webContents.setAudioMuted(true);
  rmThumbWin.webContents.setFrameRate(10);
  rmThumbWin.webContents.on('paint', (_e, _d, img) => { rmThumbFrame = img; });
  rmThumbWin.on('closed', () => { rmThumbWin = null; });
  return new Promise((ok) => { rmThumbWin.webContents.once('did-finish-load', () => ok(rmThumbWin)); rmThumbWin.loadFile('thumb.html'); });
}
// Скрытое окно миниатюр — целый процесс (~100 МБ): минута без работы — закрываем, понадобится — откроется снова
let rmThumbIdleT = null;
function rmThumbIdle() {
  clearTimeout(rmThumbIdleT);
  rmThumbIdleT = setTimeout(() => rmThumbQ.then(() => {
    if (rmThumbWin && !rmThumbWin.isDestroyed()) rmThumbWin.destroy();
    rmThumbWin = null;
    rmThumbFrame = null;
  }), 60000);
}
function rmThumb(s) {
  if (rmThumbs.has(s.v)) return Promise.resolve(rmThumbs.get(s.v));
  const job = rmThumbQ.then(async () => {
    if (rmThumbs.has(s.v)) return rmThumbs.get(s.v);
    const w = await rmThumbOpen();
    const sz = rmThumbSize();
    const [cw, ch] = w.getContentSize();
    if (cw !== sz.width || ch !== sz.height) w.setContentSize(sz.width, sz.height);
    const ready = new Promise((ok) => { const f = () => ok(); ipcMain.once('thumb:ready', f); setTimeout(() => { ipcMain.removeListener('thumb:ready', f); ok(); }, 2500); });
    w.webContents.send('thumb:draw', s.content);
    await ready;
    rmThumbFrame = null;
    w.webContents.invalidate();
    for (let i = 0; i < 80 && !rmThumbFrame; i++) { await new Promise((ok) => setTimeout(ok, 25)); if (i === 20) w.webContents.invalidate(); } // первая картинка нового окна — дольше
    const buf = rmThumbFrame && !rmThumbFrame.isEmpty() ? rmThumbFrame.toJPEG(72) : null;
    if (buf) {
      rmThumbs.set(s.v, buf);
      if (rmThumbs.size > 1200) rmThumbs.delete(rmThumbs.keys().next().value); // ~30 КБ картинка; пульт оператора — сотни слайдов
    }
    return buf;
  });
  rmThumbQ = job.catch(() => {});
  rmThumbIdle();
  return job.catch(() => null);
}

// «Сейчас на экране»: зеркало экрана зала; закрывается само, когда телефоны не смотрят
// big — для пульта оператора (960 px, 8 кадров/с: планшет сам берёт ширину под свой экран и сеть); пульт презентации — 480 px, 4 кадра/с
let rmMirrorW = 0;
function rmMirrorOpen(big) {
  const want = big ? 960 : 480; // пульт презентации — 480; у пульта оператора свои зеркала (opMirror)
  if (rmMirror && !rmMirror.isDestroyed()) {
    if (rmMirrorW >= want) return;
    rmMirrorClose(); // нужен крупнее — открыть заново
  }
  const { W, H } = rmState.size;
  rmMirrorW = want;
  rmMirror = new BrowserWindow({ width: want, height: Math.round((want * H) / W) || Math.round(want * 9 / 16), show: false, frame: false, useContentSize: true, webPreferences: offscreenPrefs() });
  rmMirror.webContents.setAudioMuted(true);
  rmMirror.webContents.setFrameRate(big ? 8 : 4);
  rmMirror.webContents.on('paint', (_e, _d, img) => { rmMirrorFrame = img; });
  rmMirror.webContents.on('did-finish-load', () => {
    rmMirror.webContents.send('output:settings', { resW: W, resH: H });
    replayTo(rmMirror);
  });
  rmMirror.on('closed', () => { rmMirror = null; rmMirrorFrame = null; });
  rmMirror.loadFile('output.html', { query: { screen: 'main' } });
}
function rmMirrorClose() { if (rmMirror && !rmMirror.isDestroyed()) rmMirror.destroy(); rmMirror = null; rmMirrorFrame = null; rmMirrorW = 0; }
setInterval(() => { if (rmMirror && Date.now() - rmMirrorUsed > 15000) rmMirrorClose(); }, 5000);

/* ---------- Пульт оператора на планшете (приложение группы, право «Полное управление»: app/op.js) ----------
   Команды идут по WebSocket группы (teamapi.js: op) → сюда → окну оператора (opctl.js, team:op) → ответ team:opDone.
   В ответе у слайдов есть их содержимое — здесь оно меняется на отпечаток v: картинку слайда телефон берёт отдельно
   (/api/v1/op/thumb/<v>), рисует её то же скрытое окно, что у пульта презентации (rmThumb), и хранит у себя навсегда
   (отпечаток меняется вместе с содержимым). Файлы медиапула — по id (путь на телефон не уходит).
   «Что на экране» — то же зеркало вывода (rmMirror), кадр только когда картинка поменялась (opPaint);
   телефон просит кадр новее своего, ширину и качество JPEG выбирает сам под скорость сети. */
let opReq = 0;
const opWait = new Map();
const opContent = new Map(); // v → содержимое слайда
const opFiles = new Map();   // id → файл медиапула { type, url, name, path }
const opFileId = (p) => crypto.createHash('sha1').update(String(p).toLowerCase()).digest('hex').slice(0, 16);
const opTrim = (m, n) => { while (m.size > n) m.delete(m.keys().next().value); };

function opCall(c) {
  return new Promise((ok, no) => {
    if (!control || control.isDestroyed()) return no(new Error('Окно программы закрыто'));
    let x = c.x || {};
    if (c.a === 'pool.show') {
      const f = opFiles.get(String(x.id || ''));
      if (!f) return ok({ err: 'Файла уже нет — откройте папку заново' });
      x = { file: f };
    }
    const rid = ++opReq;
    const t = setTimeout(() => { opWait.delete(rid); no(new Error('Программа не ответила')); }, 12000);
    opWait.set(rid, { ok, t });
    control.webContents.send('team:op', { rid, a: c.a, x, who: c.who });
  });
}
function opOut(res) {
  if (!res || typeof res !== 'object') return res || null;
  if (res.size && res.size.W > 0 && res.size.H > 0) rmState.size = { W: Number(res.size.W), H: Number(res.size.H) };
  const fix = (it) => {
    if (!it || !Array.isArray(it.slides)) return;
    for (const s of it.slides) {
      if (s.content) {
        s.v = rmHash([s.content, rmState.size]);
        opContent.delete(s.v);
        opContent.set(s.v, s.content);
      }
      delete s.content;
    }
  };
  fix(res);
  if (res.items && typeof res.items === 'object') for (const it of Object.values(res.items)) fix(it);
  opTrim(opContent, 6000);
  if (Array.isArray(res.files)) {
    res.files = res.files.map((f) => {
      const id = opFileId(f.path);
      opFiles.set(id, { type: f.type, url: f.url, name: f.name, path: f.path });
      return { id, name: f.name, type: f.type };
    });
    opTrim(opFiles, 20000);
  }
  return res;
}
function opThumb(v) {
  const content = opContent.get(v);
  if (!content) return Promise.resolve(null);
  return rmThumb({ v, content });
}
// Миниатюра файла медиапула: тот же кэш на диске (thumbs/), что у медиапула в программе
async function opPoolThumb(id) {
  const f = opFiles.get(id);
  if (!f || (f.type !== 'image' && f.type !== 'video')) return null;
  try {
    const st = await fs.promises.stat(f.path);
    const dir = path.join(app.getPath('userData'), 'thumbs');
    const out = path.join(dir, crypto.createHash('md5').update(f.path + st.mtimeMs + st.size).digest('hex') + '.jpg');
    try { return await fs.promises.readFile(out); } catch { /* ещё нет */ }
    let img = null;
    try { img = await nativeImage.createThumbnailFromPath(f.path, { width: 320, height: 320 }); } catch { /* нет миниатюры у Windows */ }
    if ((!img || img.isEmpty()) && f.type === 'image') {
      img = nativeImage.createFromPath(f.path);
      if (!img.isEmpty() && img.getSize().height > 240) img = img.resize({ height: 240, quality: 'good' });
    }
    if (!img || img.isEmpty()) return null;
    const buf = img.toJPEG(82);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(out, buf);
    return buf;
  } catch { return null; }
}

/* «Что на экране» для пульта: у каждого экрана ('main' — экран зала, другой экран, сцена 'scene:id') своё скрытое зеркало вывода.
   Планшет выбирает экран сам. Картинка идёт двумя путями:
   — видео (WebRTC, opcast.js в окне оператора): кадр сменился — JPEG окну оператора, там холст → видеопоток VP8/H.264
     с ограничением битрейта (мало трафика, плавно);
   — запасной: долгий запрос /op/live → JPEG нужной ширины и качества (если видео не соединилось). */
const opMirrors = new Map(); // sid → { sid, win, used, cast, seq, img, sig, q: Set, enc: Map }
function opScreenOk(sid) {
  if (sid === 'main') return true;
  return !!(screensCfg && Array.isArray(screensCfg.screens) && screensCfg.screens.some((s) => s && s.id === sid));
}
function opScreenSize(sid) {
  const s = screensCfg && Array.isArray(screensCfg.screens) ? screensCfg.screens.find((z) => z && z.id === sid) : null;
  const W = Number(s && s.w) || (sid === 'main' && rmState.size.W) || 1920;
  const H = Number(s && s.h) || (sid === 'main' && rmState.size.H) || 1080;
  return { W, H };
}
function opMirror(sid) {
  if (!opScreenOk(sid)) sid = 'main';
  let m = opMirrors.get(sid);
  if (!m) { m = { sid, win: null, used: Date.now(), cast: 0, seq: 0, img: null, sig: '', q: new Set(), enc: new Map() }; opMirrors.set(sid, m); }
  m.used = Date.now();
  if (m.win && !m.win.isDestroyed()) return m;
  // Больше трёх зеркал не держим: самое давнее — закрыть
  const open = [...opMirrors.values()].filter((x) => x.win && !x.win.isDestroyed());
  if (open.length >= 3) opMirrorClose(open.sort((a, b) => a.used - b.used)[0]);
  const { W, H } = opScreenSize(sid);
  const w = 960;
  m.win = new BrowserWindow({ width: w, height: Math.round((w * H) / W) || 540, show: false, frame: false, useContentSize: true, webPreferences: offscreenPrefs() });
  m.win.webContents.setAudioMuted(true);
  m.win.webContents.setFrameRate(10);
  m.win.webContents.on('paint', (_e, _d, img) => opPaint(m, img));
  m.win.webContents.on('did-finish-load', () => {
    if (!m.win || m.win.isDestroyed()) return;
    if (sid === 'main') m.win.webContents.send('output:settings', { resW: W, resH: H });
    replayTo(m.win);
  });
  m.win.on('closed', () => { m.win = null; });
  m.win.loadFile('output.html', { query: { screen: sid } });
  return m;
}
function opMirrorClose(m) {
  for (const wt of m.q) { clearTimeout(wt.timer); wt.ok(null); }
  m.q.clear();
  if (m.win && !m.win.isDestroyed()) m.win.destroy();
  m.win = null;
  m.img = null;
  m.sig = '';
  m.enc.clear();
  opMirrors.delete(m.sid);
}
// Никто не смотрит 15 с — закрыть (видео окно оператора подтверждает раз в секунду)
setInterval(() => {
  const now = Date.now();
  for (const m of [...opMirrors.values()]) if (!m.q.size && now - m.used > 15000 && now - m.cast > 5000) opMirrorClose(m);
}, 5000);
function opEncode(m, w, q) {
  const k = `${m.seq}:${w}:${q}`;
  let buf = m.enc.get(k);
  if (!buf) {
    let img = m.img;
    if (w < img.getSize().width) img = img.resize({ width: w, quality: w >= 640 ? 'better' : 'good' });
    buf = img.toJPEG(q);
    m.enc.set(k, buf); // несколько планшетов с одной шириной — кодируем один раз
    opTrim(m.enc, 12);
  }
  return { seq: m.seq, buf };
}
function opLive({ sid, after, w, q }) {
  const m = opMirror(String(sid || 'main'));
  const t0 = Date.now();
  return new Promise((done) => {
    // wait — сколько кадр ждали здесь: телефон вычтет его и узнает, сколько шла сама картинка по сети
    const ok = (f) => done(f ? { ...f, wait: Date.now() - t0 } : null);
    if (m.img && m.seq > after) { ok(opEncode(m, w, q)); return; }
    const wt = { after, w, q, ok, timer: 0 };
    wt.timer = setTimeout(() => { m.q.delete(wt); m.used = Date.now(); ok(null); }, 8000);
    m.q.add(wt);
  });
}
// Кадр окну оператора для видео (холст → поток)
function opCastSend(m) {
  if (!control || control.isDestroyed() || !m.img) return;
  try { control.webContents.send('team:castFrame', { sid: m.sid, seq: m.seq, jpg: m.img.toJPEG(82) }); } catch { /* окно закрывается */ }
}
// Новый кадр зеркала: тот же (по маленькой копии) — не считается; другой — ждущим планшетам и в видео
function opPaint(m, img) {
  if (!img || img.isEmpty()) return;
  const sig = crypto.createHash('sha1').update(img.resize({ width: 64 }).toBitmap()).digest('base64');
  if (sig === m.sig) return;
  m.seq++;
  m.img = img;
  m.sig = sig;
  m.enc.clear();
  for (const wt of m.q) { clearTimeout(wt.timer); try { wt.ok(opEncode(m, wt.w, wt.q)); } catch { wt.ok(null); } }
  m.q.clear();
  if (Date.now() - m.cast < 3000) opCastSend(m);
}
function opLiveIdle() {
  for (const m of [...opMirrors.values()]) if (Date.now() - m.cast > 3000) opMirrorClose(m);
}

// Окно оператора: доступы и их презентации (сервер включён, пока есть хоть один доступ)
ipcMain.handle('remote:state', (_e, st) => {
  const grants = (st && Array.isArray(st.grants) ? st.grants : []).filter((g) => g && /^[0-9a-z]+$/.test(String(g.token || '')));
  for (const g of grants) {
    g.slides = Array.isArray(g.slides) ? g.slides : [];
    for (const s of g.slides) s.v = s.content ? rmHash([s.content, st.size]) : '';
  }
  rmState = { grants, size: st && st.size && st.size.W > 0 && st.size.H > 0 ? st.size : { W: 1920, H: 1080 } };
  rmFlush();
  rmWant();
  return rmInfo();
});
// Ждущим телефонам — новое состояние; доступ убрали — «закрыто»
function rmFlush() {
  rmRev++;
  for (const w of [...rmWait]) {
    clearTimeout(w.timer);
    rmWait.delete(w);
    const g = rmGrant(w.t);
    try { if (g) rmJson(w.res, rmView(g)); else rmSend(w.res, 403, 'application/json', '{"gone":true}'); } catch {}
  }
}
ipcMain.handle('remote:info', () => rmInfo());

/* ---------- Внешние устройства (ctlsrv.js ↔ ctlapi.js): команда — окну оператора (ctl:call), ответ — ctl:done ---------- */
let ctlReq = 0;
const ctlWait = new Map();
function ctlCall(a, x) {
  return new Promise((ok) => {
    if (!control || control.isDestroyed()) return ok({ err: uiT('Окно программы закрыто') });
    const rid = ++ctlReq;
    const t = setTimeout(() => { ctlWait.delete(rid); ok({ err: uiT('Программа не ответила') }); }, 12000);
    ctlWait.set(rid, { ok, t });
    control.webContents.send('ctl:call', { rid, a, x });
  });
}
const ctlInfo = () => ({ ...ctl.info(), tp: tpb.info(), running: !!rmSrv && !!rmPort, port: rmPort, ips: rmIps(), error: rmErr,
  mod: path.join(__dirname, 'companion').replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked') });
const ctlChanged = () => { if (control && !control.isDestroyed()) control.webContents.send('ctl:info', ctlInfo()); };
ctl.setup({
  call: ctlCall, t: (s) => uiT(s), ips: rmIps, changed: ctlChanged, name: () => os.hostname(),
  want: (on) => { if (control && !control.isDestroyed()) control.webContents.send('ctl:want', on); },
  // Клавиша-превью: кадр зеркала вывода (открывается само и закрывается через 15 с без запросов)
  live: (w) => {
    rmMirrorUsed = Date.now();
    rmMirrorOpen(w > 480);
    let img = rmMirrorFrame;
    if (!img || img.isEmpty()) return null;
    if (img.getSize().width > w) img = img.resize({ width: w, quality: 'good' });
    return img.toJPEG(80);
  },
});
// Плагин Stream Deck на этом же компьютере находит программу сам: порт и ключ — в папке данных (ctl-local.json).
// Тот же пользователь и так может прочитать настройки программы; выключили управление — файла нет
const CTL_LOCAL = path.join(app.getPath('userData'), 'ctl-local.json');
function ctlLocalWrite(c) {
  try {
    if (c && c.on && c.key && rmPort) fs.writeFileSync(CTL_LOCAL, JSON.stringify({ app: 'multiplayerSHOW', port: rmPort, key: String(c.key), at: Date.now() }));
    else if (fs.existsSync(CTL_LOCAL)) fs.unlinkSync(CTL_LOCAL);
  } catch { /* не страшно: ключ можно вставить руками */ }
}
let ctlCfgLast = null;
tpb.setup({ call: ctl.call, subscribe: ctl.subscribe, changed: () => ctlChanged(), log: (m) => console.log(m) });
ipcMain.handle('ctl:config', (_e, c) => {
  ctlCfgLast = c || {};
  ctl.config(ctlCfgLast);
  tpb.config({ on: !!ctlCfgLast.tp });
  rmWant();
  setTimeout(() => { ctlChanged(); ctlLocalWrite(ctlCfgLast); }, 300); // порт известен, когда сервер уже слушает
  return ctlInfo();
});
ipcMain.handle('ctl:info', () => ctlInfo());
// Нода макроса «Веб-запрос» (cmdcat.js: act.http): только http(s), 8 секунд, первые 16 КБ ответа текстом
ipcMain.handle('ctl:http', async (_e, r) => {
  let u;
  try { u = new URL(String((r && r.url) || '')); } catch { return { err: uiT('Неверный адрес: нужен http://… или https://…') }; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { err: uiT('Неверный адрес: нужен http://… или https://…') };
  const method = ['GET', 'POST', 'PUT'].includes(r.method) ? r.method : 'GET';
  const body = method === 'GET' ? undefined : String(r.body || '').slice(0, 65536);
  try {
    const res = await fetch(u, { method, body, headers: body ? { 'Content-Type': /^\s*[[{]/.test(body) ? 'application/json' : 'text/plain; charset=utf-8' } : {}, signal: AbortSignal.timeout(8000) });
    let text = '';
    const dec = new TextDecoder();
    if (res.body) for await (const c of res.body) { text += dec.decode(c, { stream: true }); if (text.length > 16384) break; } // выход из цикла закрывает поток
    return { status: res.status, text: text.slice(0, 16384) };
  } catch (e) { return { err: e && e.name === 'TimeoutError' ? uiT('Нет ответа за 8 секунд') : uiT('Не удалось связаться с этим адресом') }; }
});
// Пульт кнопок в окне на этом же компьютере: та же страница, что на планшете; ключ — после #, на сервер не уходит
let deckWin = null;
ipcMain.handle('ctl:deckOpen', () => {
  if (!ctl.on() || !rmPort) return { err: 'off' };
  if (deckWin && !deckWin.isDestroyed()) { deckWin.show(); deckWin.focus(); return { ok: true }; }
  deckWin = new BrowserWindow({ width: 1120, height: 720, minWidth: 360, minHeight: 320, backgroundColor: '#101318', title: uiT('Пульт кнопок'), autoHideMenuBar: true, icon: path.join(__dirname, 'brand', 'icon-256.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  deckWin.on('page-title-updated', (e) => e.preventDefault());
  deckWin.on('closed', () => { deckWin = null; });
  deckWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  deckWin.webContents.on('will-navigate', (e, to) => { if (!String(to).startsWith(`http://127.0.0.1:${rmPort}/deck/`)) e.preventDefault(); });
  deckWin.loadURL(`http://127.0.0.1:${rmPort}/deck/#k=${encodeURIComponent((ctlCfgLast && ctlCfgLast.key) || '')}`);
  return { ok: true };
});
ipcMain.handle('ctl:state', (_e, s) => { ctl.state(s); });
ipcMain.handle('ctl:done', (_e, r) => {
  const w = r && ctlWait.get(r.rid);
  if (!w) return;
  ctlWait.delete(r.rid);
  clearTimeout(w.t);
  w.ok(r.res && typeof r.res === 'object' ? r.res : { ok: true });
});
// Папка модуля Companion — в Проводнике (из установленной программы — распакованная копия, app.asar.unpacked)
ipcMain.handle('ctl:modDir', () => shell.openPath(ctlInfo().mod));
// Плагин Stream Deck (streamdeck/, собирается streamdeck-src/build.mjs): open — отдать файл программе Stream Deck, иначе — показать папку
// Плагины устройств: kind 'sd' — Stream Deck (streamdeck/*.streamDeckPlugin), 'tp' — Touch Portal (touchportal/*.tpp)
const CTL_PLUG = { sd: ['streamdeck', '.streamDeckPlugin'], tp: ['touchportal', '.tpp'], dock: ['streamdock', '.sdPlugin'] };
// Stream Dock (Fifine Control Deck, Mirabox): своего установщика файлов нет — папка плагина копируется в папку программы
const DOCK_DIR = () => path.join(app.getPath('appData'), 'HotSpot', 'StreamDock');
function dockInstall(src) {
  if (!fs.existsSync(DOCK_DIR())) return { err: 'noapp' };
  const to = path.join(DOCK_DIR(), 'plugins', path.basename(src));
  try {
    fs.rmSync(to, { recursive: true, force: true });
    fs.cpSync(src, to, { recursive: true });
    return { ok: true };
  } catch (e) { return { err: ['EBUSY', 'EPERM', 'EACCES'].includes(e && e.code) ? 'busy' : String((e && e.message) || e) }; }
}
ipcMain.handle('ctl:plugin', async (_e, kind, open) => {
  const [sub, ext] = CTL_PLUG[kind] || CTL_PLUG.sd;
  const dir = path.join(__dirname, sub).replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
  let file = '';
  try { file = fs.readdirSync(dir).find((f) => f.endsWith(ext)) || ''; } catch { /* нет папки */ }
  if (!file) return { err: 'none' };
  const full = path.join(dir, file);
  if (!open) { shell.showItemInFolder(full); return { ok: true }; }
  if (kind === 'dock') return dockInstall(full);
  const err = await shell.openPath(full); // нет программы Stream Deck / Touch Portal — Windows не знает, чем открыть
  return err ? { err } : { ok: true };
});
// Что из программ устройств и наших плагинов уже стоит на этом компьютере — галочки в «Внешних устройствах» (ctlapi.js: devPaint)
ipcMain.handle('ctl:devs', () => {
  const has = (...p) => { try { return fs.existsSync(path.join(...p)); } catch { return false; } };
  const roam = app.getPath('appData'), home = app.getPath('home'), mac = process.platform === 'darwin';
  const pf = process.env.ProgramFiles || 'C:\\Program Files', local = process.env.LOCALAPPDATA || roam;
  const SD = 'com.multiplayershow.streamdeck.sdPlugin';
  return mac ? {
    sd: { app: has('/Applications/Elgato Stream Deck.app') || has('/Applications/Stream Deck.app'), plugin: has(roam, 'com.elgato.StreamDeck', 'Plugins', SD) },
    dock: { app: has(DOCK_DIR()), plugin: has(DOCK_DIR(), 'plugins', SD) },
    tp: { app: has('/Applications/TouchPortal.app'), plugin: has(home, 'Documents', 'TouchPortal', 'plugins', 'multiplayershow') },
    comp: { app: has('/Applications/Companion.app') },
  } : {
    sd: { app: has(pf, 'Elgato', 'StreamDeck', 'StreamDeck.exe'), plugin: has(roam, 'Elgato', 'StreamDeck', 'Plugins', SD) },
    dock: { app: has(DOCK_DIR()), plugin: has(DOCK_DIR(), 'plugins', SD) },
    tp: { app: has(roam, 'TouchPortal'), plugin: has(roam, 'TouchPortal', 'plugins', 'multiplayershow') },
    comp: { app: has(pf, 'Companion', 'Companion.exe') || has(local, 'Programs', 'companion', 'Companion.exe') || has(roam, 'companion') },
  };
});
// Кнопка «Скачать»: только эти адреса
const CTL_SITES = { sd: 'https://www.elgato.com/downloads', tp: 'https://www.touch-portal.com', comp: 'https://bitfocus.io/companion' };
ipcMain.handle('ctl:site', (_e, k) => { if (Object.hasOwn(CTL_SITES, k)) shell.openExternal(CTL_SITES[k]); });
// Брандмауэр Windows: без правила телефон не достучится (особенно в «общественной» сети Wi-Fi).
// Правило по портам пульта (8090–8110) и порту HTTPS группы (teamsrv.js, обычно 443), для любых сетей;
// ставит его сам владелец кнопкой — Windows спрашивает разрешение (UAC). team — в правиле есть порт группы
const RM_FW = 'multiplayerSHOW — пульт с телефона';
const rmPs = (cmd) => new Promise((ok) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; ' + cmd],
  { windowsHide: true, timeout: 60000 }, (err, out) => ok(err ? '' : String(out || ''))));
async function rmFw() {
  if (process.platform !== 'win32') return { rule: true, pub: false, team: true };
  const out = await rmPs(`$r = @(Get-NetFirewallRule -DisplayName '${RM_FW}' -ErrorAction SilentlyContinue | Where-Object { $_.Enabled -eq 'True' -and $_.Action -eq 'Allow' }); $ports = @($r | Get-NetFirewallPortFilter | ForEach-Object { $_.LocalPort }) -join ','; $p = @(Get-NetConnectionProfile -ErrorAction SilentlyContinue | Where-Object { $_.NetworkCategory -eq 'Public' }).Count; "$($r.Count)|$p|$ports"`);
  const [r, p, ports] = out.trim().split('|');
  const tp = team.port();
  const has = String(ports || '').split(',').some((x) => { const m = /^(\d+)(?:-(\d+))?$/.exec(x.trim()); return m && tp >= +m[1] && tp <= +(m[2] || m[1]); });
  return { rule: Number(r) > 0, pub: Number(p) > 0, team: Number(r) > 0 && has };
}
ipcMain.handle('remote:fw', () => rmFw());
ipcMain.handle('remote:fwFix', async () => {
  const inner = `Remove-NetFirewallRule -DisplayName '${RM_FW}' -ErrorAction SilentlyContinue; New-NetFirewallRule -DisplayName '${RM_FW}' -Direction Inbound -Protocol TCP -LocalPort '${RM_PORT}-${RM_PORT + 20}','${team.port()}' -Action Allow -Profile Any | Out-Null; New-NetFirewallRule -DisplayName '${RM_FW}' -Direction Inbound -Protocol UDP -LocalPort '8097','8099' -Action Allow -Profile Any | Out-Null`; // UDP — поиск компьютеров в сети (teampeers.js, workplace.js)
  const enc = Buffer.from(inner, 'utf16le').toString('base64');
  await rmPs(`try { Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '-NoProfile','-EncodedCommand','${enc}' } catch {}`);
  return rmFw();
});

app.on('window-all-closed', () => app.quit());
