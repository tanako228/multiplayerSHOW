/* Папка данных программы: %APPDATA%\MP Show (раньше %APPDATA%\church-presenter).
   При первом запуске новой версии старая папка переименовывается в новую, полные пути к файлам
   внутри JSON (библиотека, настройки профилей, облако…) переписываются на новое имя, а на месте старой
   папки остаётся ссылка (junction) на новую — пути, которые где-то ещё записаны по-старому
   (localStorage окна, данные на другом компьютере), продолжают работать.
   Не вышло переименовать (папка занята другой копией программы, нет прав) — работаем в старой,
   попробуем при следующем запуске. Данные никогда не удаляются. */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const NEW_NAME = 'MP Show';
const OLD_NAME = 'church-presenter';

// Папки Chromium внутри userData — там нет наших JSON, и они бывают огромными
const SKIP = new Set(['cache', 'code cache', 'gpucache', 'dawngraphitecache', 'dawnwebgpucache', 'indexeddb',
  'local storage', 'session storage', 'blob_storage', 'shared_proto_db', 'network', 'partitions', 'webstorage',
  'sharedstorage', 'shared dictionary', 'videodecodestats', 'service worker', 'crashpad', 'logs',
  'media', 'images', 'thumbs', 'sheets', 'maps', 'slides', 'fonts', 'bibles', 'voice', 'uxplay']);
const MAX = 200 * 1024 * 1024; // JSON больше 200 МБ не трогаем

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Пары «как было → как стало» для всех видов записи пути в JSON-тексте
function pairs(oldDir, newDir) {
  const j = (s) => JSON.stringify(s).slice(1, -1); // C:\\Users\\…  (так путь выглядит внутри JSON)
  const url = (s) => pathToFileURL(s).href;
  const o = oldDir + path.sep, n = newDir + path.sep;
  return [
    [url(oldDir) + '/', url(newDir) + '/'], // сначала адрес file:///… — в нём тот же путь с «/»
    [j(j(j(o))), j(j(j(n)))], // настройки окна: JSON-строка внутри JSON-строки внутри файла
    [j(j(o)), j(j(n))],
    [j(o), j(n)],
    [oldDir.replace(/\\/g, '/') + '/', newDir.replace(/\\/g, '/') + '/'],
  ].map(([a, b]) => [new RegExp(esc(a), 'gi'), b]);
}

// Переписать пути во всех *.json / *.jsonl папки (кроме папок Chromium и медиа). Возвращает число файлов
function rewriteTree(dir, oldDir, newDir) {
  const rx = pairs(oldDir, newDir);
  let n = 0;
  const walk = (d, depth) => {
    let list;
    try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < 6 && !SKIP.has(e.name.toLowerCase())) walk(f, depth + 1); continue; }
      if (!e.isFile() || !/\.jsonl?$/i.test(e.name)) continue;
      try {
        if (fs.statSync(f).size > MAX) continue;
        const s = fs.readFileSync(f, 'utf8');
        let t = s;
        for (const [r, b] of rx) t = t.replace(r, b);
        if (t === s) continue;
        fs.writeFileSync(f + '.tmp', t);
        fs.renameSync(f + '.tmp', f);
        n++;
      } catch { /* файл занят или битый — оставим как был, его пути работают через ссылку */ }
    }
  };
  walk(dir, 0);
  return n;
}

const isLink = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

/* appData — %APPDATA%. Возвращает { dir, migrated, files, err }:
   dir — папка данных, migrated — только что перенесли из старой (окну надо взять настройки из файла) */
function resolve(appData, o = {}) {
  const oldDir = path.join(appData, o.oldName || OLD_NAME);
  const newDir = path.join(appData, o.newName || NEW_NAME);
  if (isDir(newDir)) {
    // Новая уже есть. Старая — настоящая папка (не ссылка)? Значит, новую создали раньше пустой —
    // не трогаем ничего, работаем в новой; старая остаётся как была
    if (!fs.existsSync(oldDir)) { try { fs.symlinkSync(newDir, oldDir, 'junction'); } catch { /* не страшно */ } }
    return { dir: newDir, migrated: false };
  }
  if (!isDir(oldDir) || isLink(oldDir)) return { dir: newDir, migrated: false }; // первый запуск — сразу новая
  try {
    fs.renameSync(oldDir, newDir);
  } catch (e) {
    return { dir: oldDir, migrated: false, err: e.code || String(e) }; // занята — в следующий раз
  }
  const files = rewriteTree(newDir, oldDir, newDir);
  try { fs.symlinkSync(newDir, oldDir, 'junction'); } catch { /* без ссылки: старые пути в JSON уже переписаны */ }
  return { dir: newDir, migrated: true, files };
}

module.exports = { resolve, rewriteTree, NEW_NAME, OLD_NAME };
