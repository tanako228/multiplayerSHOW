// Дополнение AirPlay: скачивание с проверкой суммы, распаковка, отмена, команда для службы (без интернета и без установки)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const air = require('../airplay-setup');

const win = { skip: process.platform !== 'win32' };
const root = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mps-air-тест '));

async function stand(fn, slow) {
  const dir = root();
  const src = path.join(dir, 'src');
  fs.mkdirSync(path.join(src, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(src, 'app.exe'), 'приёмник');
  fs.writeFileSync(path.join(src, 'lib', 'a.dll'), crypto.randomBytes(300000));
  execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', '../p.zip', 'app.exe', 'lib'], { cwd: src });
  const zip = fs.readFileSync(path.join(dir, 'p.zip'));
  const srv = http.createServer((q, r) => {
    if (q.url !== '/p.zip') { r.writeHead(404); r.end(); return; }
    r.write(zip.subarray(0, 100000));
    if (!slow) r.end(zip.subarray(100000));
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const pack = { url: `http://127.0.0.1:${srv.address().port}/p.zip`, sha256: crypto.createHash('sha256').update(zip).digest('hex'), size: zip.length, exe: 'app.exe', service: 's.exe' };
  try { await fn({ dir: path.join(dir, 'uxplay'), pack }); } finally {
    srv.closeAllConnections(); srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const live = () => new AbortController().signal;

test('скачивает, распаковывает, временное убирает', win, () => stand(async ({ dir, pack }) => {
  const steps = [];
  await air.unpack(fetch, dir, (s) => steps.push(s), live(), pack);
  assert.equal(fs.readFileSync(path.join(dir, 'app.exe'), 'utf8'), 'приёмник');
  assert.equal(fs.statSync(path.join(dir, 'lib', 'a.dll')).size, 300000);
  assert.ok(!fs.existsSync(dir + '.new'));
  assert.equal(steps.at(-1).step, 'unpack');
  assert.equal(steps.at(-2).pct, 99);
}));

test('чужой файл не принимает, прежняя установка цела', win, () => stand(async ({ dir, pack }) => {
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'old.txt'), '1');
  await assert.rejects(air.unpack(fetch, dir, () => {}, live(), { ...pack, sha256: '0'.repeat(64) }), /с ошибкой/);
  await assert.rejects(air.unpack(fetch, dir, () => {}, live(), { ...pack, url: pack.url + 'x' }), /404/);
  assert.ok(fs.existsSync(path.join(dir, 'old.txt')));
  assert.ok(!fs.existsSync(dir + '.new'));
}));

test('отмена посреди скачивания', win, () => stand(async ({ dir, pack }) => {
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 200);
  await assert.rejects(air.unpack(fetch, dir, () => {}, ac.signal, pack));
  assert.ok(!fs.existsSync(dir) && !fs.existsSync(dir + '.new'));
}, true));

test('команда службы: PowerShell разбирает без ошибок, кавычка в пути не ломает', win, () => {
  const s = air.serviceScript("C:\\Users\\O'Neil Иван\\uxplay");
  assert.ok(!s.includes('"'));
  const out = execFileSync('powershell.exe', ['-NoProfile', '-Command',
    '$e=$null; [void][System.Management.Automation.Language.Parser]::ParseInput($env:MPS_T, [ref]$null, [ref]$e); $e.Count'], { env: { ...process.env, MPS_T: s } });
  assert.equal(String(out).trim(), '0', s);
});
test('пароль AirPlay: только латиница и цифры, короче четырёх — без пароля', () => {
  const { cleanPw } = require('../airplay-setup');
  assert.equal(cleanPw(' 12 34 '), '1234');
  assert.equal(cleanPw('Зал77'), '');
  assert.equal(cleanPw('a-b"c d1'), 'abcd1');
  assert.equal(cleanPw('x'.repeat(40)).length, 20);
  assert.equal(cleanPw(null), '');
});
