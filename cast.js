/* ===== Приём экрана с телефона и компьютера (главный процесс) =====
   AirPlay (iPhone, iPad, Mac): бесплатный приёмник UxPlay (uxplay.exe) под именем «MP SHOW»; ему нужна служба Bonjour.
   Windows: программа сама скачивает готовую сборку (airplay-setup.js, кнопка «Установить» в «Источниках») — uxplay-windows.exe
   в папке данных\uxplay. Она без консоли: настройки — файлом, о подключении узнаём по её окну с картинкой.
   На Mac UxPlay ставится через Homebrew (brew install uxplay), Bonjour уже есть в системе.
   Miracast (Android, Windows — Win+K): свой приёмник miracast.js, в списке телефона — имя компьютера. Не запустился —
   запасной способ: приложение Windows «Беспроводной дисплей» (Параметры → Система → Проецирование на этот компьютер).
   Картинку оба показывают в своём окне — его и берём как источник (окно экрана, desktopCapturer).
   Окну оператора: 'cast:event' { kind, on, name } — подключились/отключились. */
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { app, net, desktopCapturer, Notification, BrowserWindow } = require('electron');
const setupAir = require('./airplay-setup');
const { cleanPw } = setupAir;
const sound = require('./castsound'); // громкость трансляций
const miracast = require('./miracast');

const CAST_NAME = 'MP SHOW';
const PACK_NAME = 'MP-SHOW'; // скачанная сборка делит свои настройки по пробелам — имя без пробела
// Заголовки окна «Беспроводной дисплей» (Windows 11) и «Подключить» (Windows 10)
const MIRACAST_RE = /^(Беспроводной дисплей|Wireless Display|Подключить|Connect)$/i;
// Окно картинки UxPlay (GStreamer)
const AIRPLAY_RE = /^MP SHOW$|uxplay|AirPlay Video Stream|Direct3D11 renderer|Direct3D renderer|OpenGL renderer/i;

let control = () => null;
let icon = '';
let ux = null;            // процесс UxPlay
let uxPath;               // путь к uxplay.exe; null — не найден
let uxErr = '';           // почему не запустился
let air = { on: false, name: '' };   // подключён ли кто-то по AirPlay
let mira = { on: false, appId: null };
// Свой приёмник Miracast. Проверка без телефона: MPS_MIRACAST_TEST=видео — вместо трансляции этот файл
const own = miracast.create(ownChange, process.env.MPS_MIRACAST_TEST ? { args: [process.env.MPS_MIRACAST_TEST] } : {});
let miraLaunched = 0;     // когда открыли «Беспроводной дисплей» сами
let service = null;       // Windows: есть ли служба Bonjour; null — ещё не проверяли
let installing = null;    // идёт установка AirPlay: AbortController
const packDir = () => path.join(app.getPath('userData'), 'uxplay');
const isPack = () => !!uxPath && path.basename(uxPath).toLowerCase() === setupAir.PACK.exe;
const airName = () => (isPack() ? PACK_NAME : CAST_NAME);
const wins = { airplay: null, miracast: null }; // id окна-источника

function findUxplay() {
  if (uxPath !== undefined) return uxPath;
  if (process.platform === 'darwin') { // Mac: brew install uxplay; Bonjour в macOS уже есть
    const list = ['/opt/homebrew/bin/uxplay', '/usr/local/bin/uxplay', '/opt/local/bin/uxplay',
      ...(process.env.PATH || '').split(':').filter(Boolean).map((d) => path.join(d, 'uxplay'))];
    uxPath = list.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || null;
    return uxPath;
  }
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const here = path.dirname(process.execPath);
  const list = [
    path.join(__dirname, 'uxplay', 'uxplay.exe'), path.join(here, 'uxplay', 'uxplay.exe'),
    path.join(process.env.APPDATA || '', 'MP Show', 'uxplay', 'uxplay.exe'), path.join(process.env.APPDATA || '', 'church-presenter', 'uxplay', 'uxplay.exe'),
    path.join(pf, 'UxPlay', 'uxplay.exe'), 'C:\\msys64\\ucrt64\\bin\\uxplay.exe', 'C:\\msys64\\mingw64\\bin\\uxplay.exe',
    ...(process.env.PATH || '').split(';').filter(Boolean).map((d) => path.join(d, 'uxplay.exe')),
    path.join(packDir(), setupAir.PACK.exe), // скачала сама программа
  ];
  uxPath = list.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || null;
  return uxPath;
}

const send = (ch, data) => { const w = control(); if (w && !w.isDestroyed()) w.webContents.send(ch, data); };
// Событие о подключении — всем окнам: на выводе слой «ждём подключения» оживает сам
const sendAll = (data) => { sound.connected('airplay', air.on); sound.connected('miracast', mira.on); for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('cast:event', data); };

// Уведомление Windows; щелчок — окно программы наверх, раздел «Источники»
function notify(title, body) {
  sendAll({ notice: body });
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon, silent: false });
  n.on('click', () => {
    const w = control();
    if (!w || w.isDestroyed()) return;
    if (w.isMinimized()) w.restore();
    w.focus();
    send('cast:open', null);
  });
  n.show();
}

/* ----- AirPlay: UxPlay ----- */

/* Пароль AirPlay — постоянный, меняет только человек; хранится на этом компьютере (cast.json), в облако не уходит.
   Действует с запуска приёмника, поэтому смена — перезапуск; идущую трансляцию не обрываем, ждём её конца */
const pwFile = () => path.join(app.getPath('userData'), 'cast.json');
let airPw = null;
let pwLater = false;
function getPw() {
  if (airPw === null) { try { airPw = cleanPw(JSON.parse(fs.readFileSync(pwFile(), 'utf8')).airplayPw); } catch { airPw = ''; } }
  return airPw;
}
function setPw(v) {
  const pw = cleanPw(v);
  if (pw === getPw()) return { ok: true, pw };
  try { fs.writeFileSync(pwFile(), JSON.stringify({ airplayPw: pw })); } catch (err) { return { error: String(err.message || err) }; }
  airPw = pw;
  pwLater = air.on;
  if (!pwLater) restartAirplay();
  sendAll({ kind: 'airplay', state: true });
  return { ok: true, pw, later: pwLater };
}
function restartAirplay() {
  pwLater = false;
  const p = ux;
  if (!p) { startAirplay(); return; }
  p.once('exit', () => { if (!stopped) setTimeout(startAirplay, 300); });
  try { p.kill(); } catch { /* уже закрыт */ }
}

// Настройки скачанной сборки: имя, без Bluetooth-маяка (остался бы работать после нас), картинка через Direct3D 11
async function packSettings() {
  const dir = path.join(app.getPath('appData'), 'leapbtw', 'uxplay-windows');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'arguments.txt'), ['-n', PACK_NAME, '-nh', ...pwArgs()].join(' '));
  const reg = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
  for (const [k, v] of [['ble_enabled', 'false'], ['force_fs_enabled', 'false'], ['renderer_mode', 'd3d11']]) {
    await new Promise((ok) => execFile(reg, ['add', 'HKCU\\Software\\leapbtw\\uxplay-windows', '/v', k, '/t', 'REG_SZ', '/d', v, '/f'], { windowsHide: true, timeout: 10000 }, ok));
  }
}

const pwArgs = () => (getPw() ? ['-pw', getPw()] : []);

let starting = false;
async function startAirplay() {
  if (ux || starting || installing || !findUxplay()) return;
  starting = true;
  try {
    if (process.platform === 'win32') service = await setupAir.hasService();
    // Без службы скачанная сборка спрашивает о ней своими окнами на английском — не запускаем
    if (isPack()) { if (!service) return; await packSettings(); }
    if (!stopped) runAirplay();
  } catch (err) { uxErr = String(err.message || err); } finally { starting = false; }
}

function runAirplay() {
  uxErr = '';
  if (isPack()) {
    ux = spawn(uxPath, [], { cwd: path.dirname(uxPath), windowsHide: true, stdio: 'ignore' });
    ux.on('error', (err) => { uxErr = String(err.message || err); ux = null; });
    ux.on('exit', (code) => {
      ux = null;
      if (air.on) airplayOff();
      if (code) uxErr = `UxPlay остановился (код ${code})`;
      sendAll({ kind: 'airplay', state: true });
    });
    return;
  }
  // -n имя, -nh без «@компьютер», -vs окно Direct3D 11; звук — в то же окно Windows (по умолчанию)
  try {
    // Mac: окно GStreamer по умолчанию (OpenGL), звук — в выход по умолчанию
    const args = process.platform === 'darwin' ? ['-n', CAST_NAME, '-nh'] : ['-n', CAST_NAME, '-nh', '-vs', 'd3d11videosink'];
    args.push(...pwArgs());
    ux = spawn(uxPath, args, { cwd: path.dirname(uxPath), windowsHide: true });
  } catch (err) { uxErr = String(err.message || err); ux = null; return; }
  let tail = '';
  const onText = (buf) => {
    tail = (tail + buf.toString()).slice(-4000);
    const lines = tail.split(/\r?\n/);
    tail = lines.pop();
    for (const l of lines) airplayLine(l);
  };
  ux.stdout.on('data', onText);
  ux.stderr.on('data', onText);
  ux.on('error', (err) => { uxErr = String(err.message || err); });
  ux.on('exit', (code) => {
    ux = null;
    if (air.on) airplayOff();
    if (code && !uxErr) {
      uxErr = /bonjour|dns_sd|mdns/i.test(tail) ? 'нет службы Bonjour' : `UxPlay остановился (код ${code})`;
      // Mac сам бывает приёмником AirPlay и занимает его порты
      if (process.platform === 'darwin' && /address already in use|bind|port/i.test(tail)) uxErr = 'выключите «Приёмник AirPlay» Mac: Системные настройки → Основные → AirDrop и Handoff';
    }
    sendAll({ kind: 'airplay', state: true });
  });
}

function airplayLine(l) {
  if (/bonjour|dnssd|dns_sd/i.test(l) && /fail|error|not|unable/i.test(l)) uxErr = 'нет службы Bonjour — установите Bonjour от Apple';
  // «connection request from iPhone (…)» — имя устройства
  const m = l.match(/connection request from\s+(.+?)\s*(\(|with deviceID|$)/i);
  if (m) air.name = m[1].trim();
  const open = l.match(/open connections:\s*(\d+)/i);
  if (open) {
    const n = +open[1];
    if (n > 0 && !air.on) { air.on = true; sendAll({ kind: 'airplay', on: true, name: air.name }); }
    if (n === 0 && air.on) airplayOff();
  }
}

function airplayOff() {
  const name = air.name;
  air = { on: false, name: '' };
  wins.airplay = null;
  sendAll({ kind: 'airplay', on: false, name });
  if (pwLater && ux) restartAirplay(); // пароль сменили во время трансляции
}

/* ----- Miracast: приложение Windows «Беспроводной дисплей» ----- */

// Есть ли приложение (ставится как «Дополнительный компонент» Windows) — ищем в меню «Пуск»
function findMiracast() {
  if (process.platform !== 'win32') { mira.appId = null; return Promise.resolve(null); } // Miracast — только в Windows
  return new Promise((done) => {
    const ps = 'Get-StartApps | Where-Object { $_.Name -match \'Беспроводной дисплей|Wireless Display|^Подключить$|^Connect$\' } | Select-Object -First 1 -ExpandProperty AppID';
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; ' + ps],
      { windowsHide: true, timeout: 15000 }, (err, out) => {
        mira.appId = err ? null : String(out || '').trim() || null;
        done(mira.appId);
      });
  });
}

/* ----- Окна с картинкой: ищем каждые 2 с ----- */

// Список всех окон (desktopCapturer.getSources) останавливает главный процесс на 0,1–0,5 с — раньше он запрашивался
// каждые 2 с всегда, и вся программа с экранами дёргалась. Поэтому сначала быстрый вопрос Windows (user32, микросекунды):
// есть ли видимое окно с таким заголовком. Список — только когда окно появилось или пропало. Не возвращать
const MIRACAST_TITLES = ['Беспроводной дисплей', 'Wireless Display', 'Подключить', 'Connect'];
const OFF = -30000; // за краем любого монитора
let u32;
function user32() {
  if (u32 !== undefined) return u32;
  u32 = null;
  if (process.platform !== 'win32') return u32;
  try {
    const koffi = require('koffi');
    const u = koffi.load('user32.dll');
    const d = koffi.load('dwmapi.dll');
    const attr = d.func('int __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32_t attr, _Out_ uint32_t *v, uint32_t size)');
    const attr4 = d.func('int __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32_t attr, _Out_ int32_t *v, uint32_t size)');
    const visible = u.func('int __stdcall IsWindowVisible(intptr_t hwnd)');
    const iconic = u.func('int __stdcall IsIconic(intptr_t hwnd)');
    const next = u.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 cls, str16 title)');
    // Видно на экране: приложения Windows прячут окно «под плащ» (cloaked), оставляя его видимым для IsWindowVisible
    const shown = (h) => {
      if (!visible(h) || iconic(h)) return false;
      const v = [0];
      return attr(h, 14, v, 4) !== 0 || v[0] === 0;
    };
    const find = (title) => {
      for (let h = 0, i = 0; i < 50; i++) {
        h = next(0, h, null, title);
        if (!Number(h)) return 0;
        if (shown(h)) return Number(h);
      }
      return 0;
    };
    const alive = u.func('int __stdcall IsWindow(intptr_t hwnd)');
    const showW = u.func('int __stdcall ShowWindow(intptr_t hwnd, int cmd)');
    const pos = u.func('int __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int w, int h, uint32_t flags)');
    const getL = u.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int i)');
    const setL = u.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int i, intptr_t v)');
    const rect = u.func('int __stdcall GetWindowRect(intptr_t hwnd, _Out_ int32_t *r)');
    // Окно приёмника убрать с глаз: без рамки, без кнопки на панели задач, за краем всех мониторов, 1920×1080.
    // Прятать (hide) или сворачивать нельзя — захват перестаёт получать кадры, а за краем экрана получает (проверено).
    // Вызывается каждые 2 с, но меняет окно, только если оно не на месте. → hwnd или 0
    const tuck = (title) => {
      const h = Number(next(0, 0, null, title));
      if (!h) return 0;
      if (iconic(h)) showW(h, 4); // SW_SHOWNOACTIVATE
      const st = Number(getL(h, -16)), ex = Number(getL(h, -20));
      const st2 = Number(BigInt(st) & ~0xC40000n);                       // без WS_CAPTION и WS_THICKFRAME
      const ex2 = Number((BigInt(ex) | 0x80n) & ~0x40000n);              // WS_EX_TOOLWINDOW вместо WS_EX_APPWINDOW
      const q = [0, 0, 0, 0];
      rect(h, q);
      if (st2 === st && ex2 === ex && visible(h) && q[0] === OFF && q[1] === OFF && q[2] - q[0] === 1920 && q[3] - q[1] === 1080) return h;
      if (st2 !== st) setL(h, -16, st2);
      if (ex2 !== ex) setL(h, -20, ex2);
      pos(h, 1, OFF, OFF, 1920, 1080, 0x4070); // позади всех, без фокуса, рамка заново, показать, не ждать чужой поток
      return h;
    };
    const post = u.func('int __stdcall PostMessageW(intptr_t hwnd, uint32_t msg, intptr_t w, intptr_t l)');
    /* «Беспроводной дисплей» — приложение Windows: рамку у него не снять, поэтому за край ставим целиком, а заголовок и рамку
       срезаем из картинки (crop). Само видео — дочернее окно InputSink без заголовка, ему и даём 1920×1080 */
    const app = (titles) => {
      for (const t of titles) {
        for (let h = 0, i = 0; i < 20; i++) {
          h = Number(next(0, h, 'ApplicationFrameWindow', t));
          if (!h) break;
          const v = [0];
          // Кнопку приложения на панели задач Windows 11 не убрать; щелчок по ней сворачивает окно — tuckApp вернёт, приём не бросаем
          if (visible(h) && (iconic(h) || !(attr(h, 14, v, 4) === 0 && v[0]))) return h; // закрытое приложение Windows держит «под плащом»
        }
      }
      return 0;
    };
    const inner = (h) => { const c = Number(next(h, 0, 'ApplicationFrameInputSinkWindow', null)); const q = [0, 0, 0, 0]; return c && rect(c, q) && q[2] > q[0] && q[3] > q[1] ? q : null; };
    const homes = new Map(); // hwnd → { q: где стояло, ex, n: сколько раз двигали }
    const tuckApp = (h) => {
      if (iconic(h)) { showW(h, 4); return; } // место проверим в следующий раз: у свёрнутого оно ненастоящее
      const q = [0, 0, 0, 0];
      rect(h, q);
      const ex = Number(getL(h, -20)), ex2 = Number((BigInt(ex) | 0x80n) & ~0x40000n);
      let o = homes.get(h);
      if (!o) { homes.clear(); homes.set(h, o = { q: q[0] === OFF ? [100, 100, 1300, 1000] : q, ex: ex & ~0x80, n: 0 }); }
      const c = inner(h) || q;
      const W = 1920 + (q[2] - q[0]) - (c[2] - c[0]), H = 1080 + (q[3] - q[1]) - (c[3] - c[1]);
      const placed = q[0] === OFF && q[1] === OFF;
      const sized = Math.abs(W - (q[2] - q[0])) <= 1 && Math.abs(H - (q[3] - q[1])) <= 1;
      if (placed && ex2 === ex && (sized || o.n > 12)) return; // размер не даётся (полный экран) — не дёргать без конца
      o.n++;
      if (ex2 !== ex) setL(h, -20, ex2);
      pos(h, 1, OFF, OFF, W, H, 0x4010);
    };
    // Какую часть захвата занимает само видео: доли с каждой стороны
    const crop = (h) => {
      const f = [0, 0, 0, 0], c = inner(h);
      if (!c || attr4(h, 9, f, 16) !== 0) return null; // DWMWA_EXTENDED_FRAME_BOUNDS — столько и снимает захват
      const w = f[2] - f[0], hh = f[3] - f[1];
      if (w < 10 || hh < 10) return null;
      const p = (v, n) => Math.min(0.4, Math.max(0, v / n));
      return { l: p(c[0] - f[0], w), t: p(c[1] - f[1], hh), r: p(f[2] - c[2], w), b: p(f[3] - c[3], hh) };
    };
    // Закрыть приёмник: сначала вернуть на место — Windows запоминает, где приложение стояло
    const closeApp = (h) => {
      const o = homes.get(h);
      if (o) { setL(h, -20, o.ex); pos(h, 0, o.q[0], o.q[1], o.q[2] - o.q[0], o.q[3] - o.q[1], 0x4014); homes.delete(h); }
      post(h, 0x10, 0, 0); // WM_CLOSE
    };
    u32 = { shown, find, tuck, alive, app, tuckApp, crop, closeApp };
  } catch { /* нет koffi — старым способом, но реже */ }
  return u32;
}
const hwndOf = (id) => Number((/^window:(\d+)/.exec(String(id || '')) || [])[1]) || 0;
let lastList = 0;
// Нужен ли сейчас полный список окон
const PACK_TITLES = ['Direct3D11 renderer', 'AirPlay Video Stream']; // через 5 с окно переименовывает сама сборка
// Скачанная сборка: подключение — это появление её окна с картинкой. Окно берём сразу по номеру, а не по названию из
// общего списка: там первым попадалось окно самой программы («MP Show»), и она показывала саму себя (31.12.2026)
function packWatch(u) {
  let h = 0;
  for (const x of PACK_TITLES) if ((h = u.tuck(x))) break;
  if (!h) { if (air.on) airplayOff(); return; }
  if (hwndOf(wins.airplay) === h) return;
  wins.airplay = `window:${h}:0`;
  air.on = true;
  notify('Новый источник: AirPlay', `Устройство Apple показывает экран в «${airName()}» — Медиапул → Источники`);
  sendAll({ kind: 'airplay', on: true, name: '', ready: true });
}
function listNeeded() {
  const u = user32();
  if (u && ux && isPack()) packWatch(u);
  if (!u) return Date.now() - lastList >= (air.on || mira.on ? 2000 : 15000);
  miraWatch(u);
  // Miracast и скачанный AirPlay список окон не требуют; нужен только своему uxplay.exe — найти окно по названию
  return !isPack() && air.on && !(wins.airplay && u.shown(hwndOf(wins.airplay)));
}

// Свой приёмник: подключились, пошла картинка, отключились. Окно с последним кадром он держит ещё 30 с — вдруг это обрыв связи
function ownChange(what) {
  const s = own.st;
  if (what === 'size') return; // тот же захват, другой размер
  if (what === 'wait') { sendAll({ kind: 'miracast', state: true }); return; }
  if (what === 'pin') { sendAll({ kind: 'miracast', state: true, notice: `Код для подключения по Miracast: ${s.pin}` }); return; }
  const was = mira.on;
  wins.miracast = s.hwnd ? `window:${s.hwnd}:0` : null;
  mira.on = s.on && !!s.hwnd;
  if (mira.on && !was) notify('Новый источник: Miracast', 'Телефон или компьютер показывает экран по Miracast — Медиапул → Источники');
  sendAll({ kind: 'miracast', on: mira.on, name: s.name, ready: mira.on, state: true });
}

// «Беспроводной дисплей»: Windows сама открывает его, когда телефон подключается, — прячем и берём картинку
function miraWatch(u) {
  if (own.active()) return; // принимаем сами
  const h = u.app(MIRACAST_TITLES);
  if (h) u.tuckApp(h);
  if (h === hwndOf(wins.miracast)) return;
  wins.miracast = h ? `window:${h}:0` : null;
  mira.on = !!h;
  // открыли сами кнопкой — это ещё не телефон, без уведомления
  if (h && Date.now() - miraLaunched > 15000) notify('Новый источник: Miracast', 'Телефон или компьютер показывает экран по Miracast — Медиапул → Источники');
  sendAll({ kind: 'miracast', on: !!h, ready: !!h });
}

let busy = false;
async function watch() {
  if (busy) return;
  // Mac: список окон — уже «запись экрана», macOS спрашивает разрешение. Спрашиваем список, только когда телефон
  // подключился по AirPlay (Miracast на Mac нет) — иначе запрос выскакивал при каждом запуске. Не убирать
  if (process.platform === 'darwin' && !air.on) return;
  if (!listNeeded()) return;
  lastList = Date.now();
  busy = true;
  try {
    const list = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } });
    // Свои окна («MP Show», «Вывод») — никогда не приёмник
    const own = new Set(BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed()).map((w) => hwndOf(w.getMediaSourceId())));
    const a = air.on && !(ux && isPack()) ? list.find((s) => AIRPLAY_RE.test(s.name) && !own.has(hwndOf(s.id))) : null;
    const m = own.active() ? null : list.find((s) => MIRACAST_RE.test(s.name.trim()));
    if (a && wins.airplay !== a.id) {
      wins.airplay = a.id;
      notify('Новый источник: AirPlay', `${air.name || 'Устройство Apple'} показывает экран в «${airName()}» — Медиапул → Источники`);
      sendAll({ kind: 'airplay', on: true, name: air.name, ready: true });
    }
    // Windows сама открывает «Беспроводной дисплей», когда телефон подключается
    if (!user32() && m && wins.miracast !== m.id) { // с user32 — miraWatch
      wins.miracast = m.id;
      mira.on = true;
      // открыли сами кнопкой — это ещё не телефон, без уведомления
      if (Date.now() - miraLaunched > 15000) notify('Новый источник: Miracast', 'Телефон или компьютер показывает экран по Miracast — Медиапул → Источники');
      sendAll({ kind: 'miracast', on: true, ready: true });
    }
    if (!user32() && !own.active() && !m && mira.on) {
      mira.on = false;
      wins.miracast = null;
      sendAll({ kind: 'miracast', on: false });
    }
  } catch { /* список окон не получили — в следующий раз */ }
  busy = false;
}

function state() {
  return {
    name: CAST_NAME,
    mac: process.platform === 'darwin',
    airName: airName(),
    // Что доустановить для AirPlay (Windows): 'all' — скачать приёмник, 'service' — только служба, '' — всё есть
    need: process.platform !== 'win32' || (findUxplay() && service !== false) ? ''
      : setupAir.isFile(path.join(packDir(), setupAir.PACK.service)) ? 'service' : 'all',
    installing: !!installing,
    airplay: { found: !!findUxplay(), running: !!ux, error: uxErr, on: air.on, name: air.name, ready: !!wins.airplay, pw: getPw() },
    // own — принимаем сами; wait — приём включён, компьютер виден телефонам
    miracast: { found: own.has() || !!mira.appId, own: own.has() && !own.st.error, wait: own.st.wait, pin: own.st.pin, on: mira.on, name: own.st.name, ready: own.active() ? mira.on : !!wins.miracast },
  };
}

/* ----- Установка AirPlay кнопкой: ход — событием { install: { step: 'download'|'unpack'|'service', pct } } ----- */
async function installAirplay() {
  if (process.platform !== 'win32') return { error: 'Только для Windows' };
  if (installing) return { error: 'Установка уже идёт' };
  const ac = installing = new AbortController();
  const step = (o) => send('cast:event', { install: o });
  try {
    const dir = packDir();
    const ready = [setupAir.PACK.exe, setupAir.PACK.service].every((n) => setupAir.isFile(path.join(dir, n)));
    if (!ready) await setupAir.unpack((u, o) => net.fetch(u, o), dir, step, ac.signal);
    if (ac.signal.aborted) return { canceled: true };
    if (!(await setupAir.hasService())) {
      step({ step: 'service' });
      await setupAir.installService(dir);
    }
  } catch (err) {
    if (ac.signal.aborted) return { canceled: true };
    const m = String(err.message || err);
    return { error: /[а-я]/i.test(m) ? m : 'Не удалось скачать — проверьте интернет и попробуйте ещё раз' };
  } finally { installing = null; }
  uxPath = undefined;
  await startAirplay();
  sendAll({ kind: 'airplay', state: true });
  return uxErr ? { error: uxErr } : { ok: true, name: airName() };
}

function setup(ipcMain, getControl, appIcon) {
  control = getControl;
  icon = appIcon;
  startAirplay();
  findMiracast();
  setInterval(watch, 500); // вопрос Windows — микросекунды, зато окно приёмника не успевает помелькать
  ipcMain.handle('cast:state', async (_e, again) => {
    if (again) { uxPath = undefined; await Promise.all([startAirplay(), findMiracast()]); }
    return state();
  });
  ipcMain.handle('cast:install', installAirplay);
  ipcMain.handle('cast:installStop', () => { if (installing) installing.abort(); });
  // id окна с картинкой: kind — 'airplay' | 'miracast'; нет — null (ещё не подключились)
  ipcMain.handle('cast:window', (_e, kind) => {
    const id = wins[kind];
    const u = user32();
    return id && !(u && !u.alive(hwndOf(id))) ? id : null; // захват закрытого окна роняет Electron
  });
  // Заголовок и рамка «Беспроводного дисплея» — срезать из картинки (scene.js)
  ipcMain.handle('cast:crop', (_e, kind) => {
    const u = kind === 'miracast' && user32();
    const h = u && hwndOf(wins.miracast);
    return h ? u.crop(h) : null;
  });
  ipcMain.handle('cast:miracastClose', closeMiracast);
  ipcMain.handle('cast:pw', (_e, v) => setPw(v));
  ipcMain.handle('cast:sound', (_e, x) => sound.set(x));
  // Начать приём Miracast, чтобы компьютер стал виден телефонам: 'own' — сами; true — открыт «Беспроводной дисплей»
  ipcMain.handle('cast:miracast', async () => {
    if (await own.start()) return 'own';
    if (!mira.appId) await findMiracast();
    if (!mira.appId) return false;
    miraLaunched = Date.now();
    spawn('explorer.exe', ['shell:AppsFolder\\' + mira.appId], { windowsHide: true, detached: true }).unref();
    return true;
  });
}

// Закончить приём Miracast: пункт меню в «Источниках» и выход из программы. Окно спрятано — закрыть его человеку нечем
function closeMiracast() {
  if (own.active()) { own.stop(); return; }
  const u = user32();
  const h = hwndOf(wins.miracast);
  if (u && h && u.alive(h)) u.closeApp(h);
}

let stopped = false;
function stop() {
  stopped = true;
  closeMiracast();
  sound.stop();
  if (installing) installing.abort();
  if (ux) { try { ux.kill(); } catch { /* уже закрыт */ } ux = null; }
}

// Спрятанное окно приёмника AirPlay — в «Экраны и окна компьютера» не показывать
function isReceiver(id) {
  const u = user32();
  const h = hwndOf(id);
  return !!h && (h === hwndOf(wins.airplay) || h === hwndOf(wins.miracast) || !!(u && isPack() && PACK_TITLES.some((x) => u.find(x) === h)));
}

module.exports = { setup, stop, user32, isReceiver };
