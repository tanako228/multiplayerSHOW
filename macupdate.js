'use strict';
/* ---------- Обновление на Mac без подписи Apple ----------
   Штатный установщик обновлений macOS (Squirrel.Mac в electron-updater) ставит новую версию, только если она подписана
   тем же сертификатом Apple Developer, что и старая. У нас подпись своя (ad-hoc, без Apple), поэтому делаем сами:
   1) electron-updater, как и на Windows, читает latest-mac.yml выпуска и говорит, что есть новая версия;
   2) download(): качаем zip своей архитектуры (arm64 — M1–M4, x64 — Intel) из выпуска на GitHub, сверяем sha512
      из latest-mac.yml, распаковываем ditto (сохраняет подпись и ссылки внутри .app), проверяем подпись codesign;
   3) install(): после выхода программы маленький скрипт меняет /Applications/multiplayerSHOW.app на новую и запускает её.
   Файл, скачанный самой программой, macOS не помечает «из интернета» — второй раз разрешать запуск не нужно.
   Нет прав на папку с программой (запущена прямо с образа .dmg, чужая папка) — canInstall() = false: тогда страница выпуска. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');

const REPO = 'https://github.com/tanako228/multiplayerSHOW/releases/download';

// …/multiplayerSHOW.app/Contents/MacOS/multiplayerSHOW → …/multiplayerSHOW.app
function bundlePath() {
  const p = path.resolve(process.execPath, '..', '..', '..');
  return /\.app$/i.test(p) ? p : null;
}

function canInstall() {
  const app = bundlePath();
  if (!app || app.startsWith('/Volumes/') || app.includes('/AppTranslocation/')) return false;
  try { fs.accessSync(path.dirname(app), fs.constants.W_OK); fs.accessSync(app, fs.constants.W_OK); return true; } catch { return false; }
}

// Файл своей архитектуры из latest-mac.yml: только zip (dmg — для людей, zip — для обновления)
function pick(info) {
  const files = (info && info.files) || [];
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  return files.find((f) => /\.zip$/i.test(f.url) && new RegExp('[-_.]' + arch + '[-_.]', 'i').test(f.url))
    || (arch === 'x64' ? files.find((f) => /\.zip$/i.test(f.url) && !/arm64/i.test(f.url)) : null) || null;
}

const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { timeout: 300000, maxBuffer: 1 << 24 }, (e, so, se) => (e ? no(new Error(String(se || e.message).trim().split('\n')[0])) : ok(so))));

/* Скачать и подготовить новую версию. net — electron.net (идёт за переадресацией GitHub). onPct(0..100).
   Возвращает путь к распакованной новой .app */
async function download(net, info, onPct) {
  const f = pick(info);
  if (!f) throw new Error('в выпуске нет версии для этого Mac');
  const name = path.basename(String(f.url));
  const url = /^https?:/i.test(f.url) ? f.url : `${REPO}/v${encodeURIComponent(info.version)}/${encodeURIComponent(name)}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mps-update-'));
  const zip = path.join(dir, name);
  const res = await net.fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`GitHub ответил ${res.status}`);
  const total = Number(res.headers.get('content-length')) || f.size || 0;
  const hash = crypto.createHash('sha512');
  const out = fs.createWriteStream(zip);
  let got = 0, last = -1;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const b = Buffer.from(value);
    hash.update(b);
    if (!out.write(b)) await new Promise((r) => out.once('drain', r));
    got += b.length;
    const pct = total ? Math.min(99, Math.floor((got / total) * 100)) : 0;
    if (pct !== last) { last = pct; onPct(pct); }
  }
  await new Promise((ok, no) => out.end((e) => (e ? no(e) : ok())));
  if (f.sha512 && hash.digest('base64') !== f.sha512) throw new Error('файл скачался с ошибкой (не совпала контрольная сумма)');
  const x = path.join(dir, 'x');
  fs.mkdirSync(x);
  await run('/usr/bin/ditto', ['-x', '-k', zip, x]);
  fs.rmSync(zip, { force: true });
  const appName = fs.readdirSync(x).find((n) => /\.app$/i.test(n));
  if (!appName) throw new Error('в архиве нет программы');
  const app = path.join(x, appName);
  await run('/usr/bin/codesign', ['--verify', '--deep', app]).catch(() => { throw new Error('у новой версии повреждена подпись'); });
  onPct(100);
  return app;
}

/* Заменить программу новой после выхода. relaunch — запустить новую сразу */
function install(newApp, relaunch) {
  const app = bundlePath();
  if (!app || !newApp || !fs.existsSync(newApp)) return false;
  const sh = path.join(path.dirname(path.dirname(newApp)), 'install.sh');
  fs.writeFileSync(sh, [
    '#!/bin/bash',
    'PID="$1"; APP="$2"; NEW="$3"; RUN="$4"',
    // ждём, пока программа закроется (она может дописывать данные); не закрылась за 10 минут — не трогаем
    'for i in $(seq 1 2000); do kill -0 "$PID" 2>/dev/null || break; sleep 0.3; done',
    'kill -0 "$PID" 2>/dev/null && exit 1',
    'rm -rf "$APP.old"',
    'if mv "$APP" "$APP.old"; then',
    '  if mv "$NEW" "$APP"; then rm -rf "$APP.old"; else mv "$APP.old" "$APP"; fi',
    'fi',
    'xattr -dr com.apple.quarantine "$APP" 2>/dev/null',
    '[ "$RUN" = 1 ] && open "$APP"',
    'rm -rf "$(dirname "$0")"',
  ].join('\n') + '\n', { mode: 0o755 });
  spawn('/bin/bash', [sh, String(process.pid), app, newApp, relaunch ? '1' : '0'], { detached: true, stdio: 'ignore' }).unref();
  return true;
}

module.exports = { bundlePath, canInstall, pick, download, install };
