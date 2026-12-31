/* ===== Дополнение «AirPlay» для Windows: скачать и установить само (главный процесс) =====
   Готовая сборка UxPlay (GPL-3.0) — github.com/leapbtw/uxplay-windows, архив ~113 МБ:
   приёмник uxplay-windows.exe и служба обнаружения mDNSResponder.exe («Bonjour Service») — Bonjour от Apple не нужен.
   Версия и контрольные суммы записаны здесь: другой файл по той же ссылке программа не примет. Новая версия — поменять PACK целиком.
   1) архив → папка данных\uxplay, без прав администратора;
   2) служба, если её ещё нет: копия в Program Files (служба работает от имени системы — из папки, доступной любой
      программе пользователя, её запускать нельзя) + разрешение в брандмауэре для локальной сети. Один запрос Windows. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const PACK = {
  url: 'https://github.com/leapbtw/uxplay-windows/releases/download/2.0.0.1736/uxplay-windows.zip',
  sha256: '9d3a51c15fc9db857351195e7eb7bbb21700d9ae25d936a54bcf8536b62cca18',
  size: 113529789,
  exe: 'uxplay-windows.exe',
  service: 'mDNSResponder.exe',
  serviceSha256: 'd36b40a02ef0f9f5e2df506a9223024feacb245e743d2b23e50703e49a89af54',
};
const SERVICE = 'Bonjour Service';
const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const sys = (...p) => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', ...p);
const POWERSHELL = () => sys('WindowsPowerShell', 'v1.0', 'powershell.exe');

// Скачать с проверкой суммы. fetch — electron net.fetch (системный прокси). Сеть молчит минуту — ошибка, а не вечное ожидание
async function download(fetch, pack, file, onPct, signal) {
  const ac = new AbortController();
  const stop = () => ac.abort();
  if (signal.aborted) stop(); else signal.addEventListener('abort', stop);
  let timer;
  const alive = () => { clearTimeout(timer); timer = setTimeout(stop, 60000); };
  const out = fs.createWriteStream(file);
  const failed = new Promise((_, no) => out.on('error', no));
  failed.catch(() => {});
  try {
    alive();
    const res = await fetch(pack.url, { cache: 'no-store', signal: ac.signal });
    if (!res.ok) throw new Error(`Сервер ответил ${res.status}`);
    const hash = crypto.createHash('sha256');
    const reader = res.body.getReader();
    let got = 0, last = -1;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      alive();
      const b = Buffer.from(value);
      hash.update(b);
      got += b.length;
      if (got > pack.size) throw new Error('Файл скачался с ошибкой — попробуйте ещё раз');
      if (!out.write(b)) await Promise.race([new Promise((r) => out.once('drain', r)), failed]);
      const pct = Math.min(99, Math.floor((got / pack.size) * 100));
      if (pct !== last) { last = pct; onPct(pct); }
    }
    await Promise.race([new Promise((r) => out.end(r)), failed]);
    if (hash.digest('hex') !== pack.sha256) throw new Error('Файл скачался с ошибкой — попробуйте ещё раз');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    if (!out.closed) await new Promise((r) => { out.once('close', r); out.destroy(); }); // иначе Windows не даст удалить файл
  }
}

// Архив → dir. Сначала рядом, потом переименование: оборванная установка не оставляет половину файлов
async function unpack(fetch, dir, step, signal, pack = PACK) {
  const tmp = dir + '.new';
  const rm = (d) => fs.promises.rm(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  await rm(tmp);
  try {
    fs.mkdirSync(path.join(tmp, 'x'), { recursive: true });
    await download(fetch, pack, path.join(tmp, 'pack.zip'), (pct) => step({ step: 'download', pct }), signal);
    if (signal.aborted) throw new Error('abort');
    step({ step: 'unpack' });
    // tar есть в Windows 10 (1803) и новее; пути относительные — кириллица в имени пользователя не мешает
    await new Promise((ok, no) => execFile(sys('tar.exe'), ['-xf', '../pack.zip'], { cwd: path.join(tmp, 'x'), windowsHide: true, timeout: 300000, signal },
      (e) => (e ? no(new Error('Не удалось распаковать архив — проверьте место на диске')) : ok())));
    if (!isFile(path.join(tmp, 'x', pack.exe))) throw new Error('В архиве нет нужной программы');
    await rm(dir);
    fs.renameSync(path.join(tmp, 'x'), dir);
  } finally {
    await rm(tmp).catch(() => {});
  }
}

// Есть ли служба Bonjour — своя или от Apple. 1060 — такой службы нет
const hasService = () => new Promise((done) => {
  execFile(sys('sc.exe'), ['query', SERVICE], { windowsHide: true, timeout: 10000 }, (e) => done(!(e && e.code === 1060)));
});

// Команда, которую выполняет PowerShell с правами администратора. Двойных кавычек внутри быть не должно
function serviceScript(dir, pack = PACK) {
  const q = (s) => "'" + String(s).replace(/['‘’‚‛]/g, '$&$&') + "'"; // PowerShell считает кавычкой и типографские
  return [
    "$ErrorActionPreference='Stop'",
    'try {',
    "$d=Join-Path $env:ProgramFiles 'MP Show AirPlay'",
    'New-Item -ItemType Directory -Force -Path $d | Out-Null',
    `$e=Join-Path $d ${q(pack.service)}`,
    `if (-not (Get-Service ${q(SERVICE)} -ErrorAction SilentlyContinue)) {`,
    `Copy-Item -LiteralPath ${q(path.join(dir, pack.service))} -Destination $e -Force`,
    // сумма — уже у копии в защищённой папке: подменить файл между проверкой и запуском нельзя
    `if ((Get-FileHash -LiteralPath $e -Algorithm SHA256).Hash -ne ${q(pack.serviceSha256)}) { Remove-Item -LiteralPath $e -Force; exit 3 }`,
    '& $e -install | Out-Null',
    `Set-ItemProperty -Path ${q('HKLM:\\SYSTEM\\CurrentControlSet\\Services\\' + SERVICE)} -Name ImagePath -Value ([char]34+$e+[char]34)`,
    '}',
    `Start-Service ${q(SERVICE)}`,
    "Remove-NetFirewallRule -DisplayName 'MP Show AirPlay' -ErrorAction SilentlyContinue",
    `foreach ($p in @($e,${q(path.join(dir, pack.exe))})) { New-NetFirewallRule -DisplayName 'MP Show AirPlay' -Direction Inbound -Action Allow -Program $p -RemoteAddress LocalSubnet | Out-Null }`,
    'exit 0',
    '} catch { exit 4 }',
  ].join('; ').replace(/\{; /g, '{ ').replace(/; \}/g, ' }');
}

function installService(dir) {
  const args = `-NoProfile -NonInteractive -Command "${serviceScript(dir)}"`;
  const run = "try { $p=Start-Process -FilePath $env:MPS_PS -ArgumentList $env:MPS_ARGS -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop; exit $p.ExitCode } catch { exit 5 }";
  return new Promise((ok, no) => {
    execFile(POWERSHELL(), ['-NoProfile', '-NonInteractive', '-Command', run],
      { windowsHide: true, timeout: 300000, env: { ...process.env, MPS_PS: POWERSHELL(), MPS_ARGS: args } }, async (e) => {
        if (e && e.code === 5) return no(new Error('Windows не получила разрешение. Нажмите «Продолжить» и ответьте «Да»'));
        if (e || !(await hasService())) return no(new Error('Не удалось установить службу Bonjour'));
        ok();
      });
  });
}

// Пароль AirPlay: латинские буквы и цифры (сборка делит настройки по пробелам), от 4 до 20
const cleanPw = (v) => { const s = String(v == null ? '' : v).replace(/[^A-Za-z0-9]/g, '').slice(0, 20); return s.length < 4 ? '' : s; };

module.exports = { cleanPw, PACK, SERVICE, isFile, unpack, hasService, serviceScript, installService };
