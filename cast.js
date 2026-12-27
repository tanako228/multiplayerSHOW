/* ===== Приём экрана с телефона и компьютера (главный процесс) =====
   AirPlay (iPhone, iPad, Mac): бесплатный приёмник UxPlay (uxplay.exe) под именем «MP SHOW»; ему нужна служба Bonjour от Apple.
   На Mac UxPlay ставится через Homebrew (brew install uxplay), Bonjour уже есть в системе.
   Miracast (Android, Windows — Win+K): встроенное приложение Windows «Беспроводной дисплей» (Параметры → Система →
   Проецирование на этот компьютер), в списке телефона — имя компьютера.
   Картинку оба показывают в своём окне — его и берём как источник (окно экрана, desktopCapturer).
   Окну оператора: 'cast:event' { kind, on, name } — подключились/отключились. */
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { desktopCapturer, Notification, BrowserWindow } = require('electron');

const CAST_NAME = 'MP SHOW';
// Заголовки окна «Беспроводной дисплей» (Windows 11) и «Подключить» (Windows 10)
const MIRACAST_RE = /^(Беспроводной дисплей|Wireless Display|Подключить|Connect)$/i;
// Окно картинки UxPlay (GStreamer)
const AIRPLAY_RE = /^MP SHOW$|uxplay|Direct3D11 renderer|Direct3D renderer|OpenGL renderer/i;

let control = () => null;
let icon = '';
let ux = null;            // процесс UxPlay
let uxPath;               // путь к uxplay.exe; null — не найден
let uxErr = '';           // почему не запустился
let air = { on: false, name: '' };   // подключён ли кто-то по AirPlay
let mira = { on: false, appId: null };
let miraLaunched = 0;     // когда открыли «Беспроводной дисплей» сами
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
  ];
  uxPath = list.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || null;
  return uxPath;
}

const send = (ch, data) => { const w = control(); if (w && !w.isDestroyed()) w.webContents.send(ch, data); };
// Событие о подключении — всем окнам: на выводе слой «ждём подключения» оживает сам
const sendAll = (data) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('cast:event', data); };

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

function startAirplay() {
  if (ux || !findUxplay()) return;
  uxErr = '';
  // -n имя, -nh без «@компьютер», -vs окно Direct3D 11; звук — в то же окно Windows (по умолчанию)
  try {
    // Mac: окно GStreamer по умолчанию (OpenGL), звук — в выход по умолчанию
    const args = process.platform === 'darwin' ? ['-n', CAST_NAME, '-nh'] : ['-n', CAST_NAME, '-nh', '-vs', 'd3d11videosink'];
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
    u32 = { shown, find };
  } catch { /* нет koffi — старым способом, но реже */ }
  return u32;
}
const hwndOf = (id) => Number((/^window:(\d+)/.exec(String(id || '')) || [])[1]) || 0;
let lastList = 0;
let lastMira = 0;
// Нужен ли сейчас полный список окон
function listNeeded() {
  const u = user32();
  if (!u) return Date.now() - lastList >= (air.on || mira.on ? 2000 : 15000);
  if (air.on && !(wins.airplay && u.shown(hwndOf(wins.airplay)))) return true;
  let h = 0;
  for (const x of MIRACAST_TITLES) if ((h = u.find(x))) break;
  if (h === lastMira) return !!h && !mira.on && Date.now() - lastList >= 10000; // окно есть, но взять его пока нельзя
  lastMira = h;
  return true;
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
    const a = air.on ? list.find((s) => AIRPLAY_RE.test(s.name)) : null;
    const m = list.find((s) => MIRACAST_RE.test(s.name.trim()));
    if (a && wins.airplay !== a.id) {
      wins.airplay = a.id;
      notify('Новый источник: AirPlay', `${air.name || 'Устройство Apple'} показывает экран в «${CAST_NAME}» — Медиапул → Источники`);
      sendAll({ kind: 'airplay', on: true, name: air.name, ready: true });
    }
    // Windows сама открывает «Беспроводной дисплей», когда телефон подключается
    if (m && wins.miracast !== m.id) {
      wins.miracast = m.id;
      mira.on = true;
      // открыли сами кнопкой — это ещё не телефон, без уведомления
      if (Date.now() - miraLaunched > 15000) notify('Новый источник: Miracast', 'Телефон или компьютер показывает экран по Miracast — Медиапул → Источники');
      sendAll({ kind: 'miracast', on: true, ready: true });
    }
    if (!m && mira.on) {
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
    airplay: { found: !!findUxplay(), running: !!ux, error: uxErr, on: air.on, name: air.name, ready: !!wins.airplay },
    miracast: { found: !!mira.appId, on: mira.on, ready: !!wins.miracast },
  };
}

function setup(ipcMain, getControl, appIcon) {
  control = getControl;
  icon = appIcon;
  startAirplay();
  findMiracast();
  setInterval(watch, 2000);
  ipcMain.handle('cast:state', async (_e, again) => {
    if (again) { uxPath = undefined; startAirplay(); await findMiracast(); }
    return state();
  });
  // id окна с картинкой: kind — 'airplay' | 'miracast'; нет — null (ещё не подключились)
  ipcMain.handle('cast:window', (_e, kind) => wins[kind] || null);
  // Открыть «Беспроводной дисплей», чтобы компьютер стал виден телефонам
  ipcMain.handle('cast:miracast', async () => {
    if (!mira.appId) await findMiracast();
    if (!mira.appId) return false;
    miraLaunched = Date.now();
    spawn('explorer.exe', ['shell:AppsFolder\\' + mira.appId], { windowsHide: true, detached: true }).unref();
    return true;
  });
}

function stop() {
  if (ux) { try { ux.kill(); } catch { /* уже закрыт */ } ux = null; }
}

module.exports = { setup, stop };
