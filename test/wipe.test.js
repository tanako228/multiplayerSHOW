// «Удалить все данные программы» (wipe.js): список путей, защита, настоящий запуск уборщика на временных папках
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const wipe = require('../wipe.js');

const base = { appId: 'org.multiplayershow.app', productName: 'multiplayerSHOW', pkgName: 'mp-show' };

test('Windows: папка данных, старое имя, папки Electron, кэш обновлений', () => {
  const o = { ...base, platform: 'win32', home: 'C:\\Users\\u', appData: 'C:\\Users\\u\\AppData\\Roaming',
    localAppData: 'C:\\Users\\u\\AppData\\Local', userData: 'C:\\Users\\u\\AppData\\Roaming\\MP Show' };
  const t = wipe.targets(o);
  assert.deepStrictEqual(t.map((p) => path.win32.basename(p)), ['MP Show', 'church-presenter', 'multiplayerSHOW', 'mp-show', 'mp-show-updater']);
  assert.strictEqual(t[0], o.userData); // сначала папка, потом ссылка на неё
  assert.ok(t.every((p) => wipe.safe(p, o)));
});

test('Mac: кэши, настройки и логи в Library', () => {
  const o = { ...base, platform: 'darwin', home: '/Users/u', appData: '/Users/u/Library/Application Support',
    userData: '/Users/u/Library/Application Support/MP Show' };
  const t = wipe.targets(o);
  for (const p of ['Library/Caches/mp-show-updater', 'Library/Preferences/org.multiplayershow.app.plist',
    'Library/Saved Application State/org.multiplayershow.app.savedState', 'Library/Logs/multiplayerSHOW'])
    assert.ok(t.includes(path.join('/Users/u', p)), p);
});

test('защита: корень, домашняя папка и сама appData не стираются', () => {
  const o = { home: os.homedir(), appData: path.join(os.homedir(), 'AppData', 'Roaming'), localAppData: path.join(os.homedir(), 'AppData', 'Local') };
  assert.strictEqual(wipe.safe(o.home, o), false);
  assert.strictEqual(wipe.safe(o.appData, o), false);
  assert.strictEqual(wipe.safe(o.localAppData, o), false);
  assert.strictEqual(wipe.safe(path.parse(o.home).root, o), false);
  assert.strictEqual(wipe.safe(path.join(o.appData, 'MP Show'), o), true);
});

test('уборщик ждёт выхода программы, стирает папку и ссылку, не трогая чужое', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mps-wipe-'));
  const ud = path.join(root, 'MP Show');
  fs.mkdirSync(path.join(ud, 'Cache', 'x'), { recursive: true });
  fs.writeFileSync(path.join(ud, 'library.json'), '{}');
  fs.writeFileSync(path.join(ud, 'Cache', 'x', 'data_0'), 'c');
  const outside = path.join(root, 'outside');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'keep.txt'), 'k');
  const link = path.join(root, 'church-presenter');
  fs.symlinkSync(outside, link, 'junction'); // ссылка на чужую папку: стереть только ссылку
  const upd = path.join(root, 'mp-show-updater');
  fs.mkdirSync(upd);

  // «программа» — процесс, который живёт ~1 с
  const prog = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 1000)'], { stdio: 'ignore' });
  const t0 = Date.now();
  const helper = spawn(process.execPath, ['-e', wipe.helperCode()], {
    stdio: 'ignore', env: { ...process.env, MPS_WIPE: JSON.stringify({ pid: prog.pid, paths: [ud, link, upd] }) },
  });
  // пока программа жива — ничего не стёрто
  await new Promise((r) => setTimeout(r, 400));
  assert.ok(fs.existsSync(path.join(ud, 'library.json')));
  await new Promise((r) => helper.on('exit', r));
  assert.ok(Date.now() - t0 >= 1000);
  assert.ok(!fs.existsSync(ud));
  assert.ok(!fs.existsSync(upd));
  let linkGone = false; try { fs.lstatSync(link); } catch { linkGone = true; }
  assert.ok(linkGone, 'ссылка удалена');
  assert.strictEqual(fs.readFileSync(path.join(outside, 'keep.txt'), 'utf8'), 'k'); // то, на что вела ссылка, цело
  fs.rmSync(root, { recursive: true, force: true });
});
