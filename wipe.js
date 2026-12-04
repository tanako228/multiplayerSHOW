/* «Удалить все данные программы» (Настройки → Данные → Папка программы).
   Пока программа открыта, свои файлы она стереть не может: Chromium держит кэш, базы и логи в папке данных.
   Поэтому main.js запускает отдельный маленький процесс (тот же исполняемый файл в режиме Node), закрывает
   программу, а процесс ждёт её выхода и стирает всё по списку из targets(). Занятые файлы пробует снова
   до минуты: дочерние процессы программы (AirPlay, голос…) закрываются не мгновенно.
   Резервную копию в выбранной человеком папке и данные в облаке не трогает.
   То же самое на Windows делает удаление программы (build/installer.nsh), если ответить «Да». */
'use strict';
const path = require('path');

const OLD_NAME = 'church-presenter';
const UPD_CACHE = 'mp-show-updater'; // electron-updater: <имя пакета>-updater

/* o: { userData, appData, localAppData?, home, platform, appId, productName, pkgName }
   → список путей; ссылки (старое имя папки) идут после папок, на которые ведут */
function targets(o) {
  const list = [o.userData];
  const add = (p) => { if (p && !list.some((x) => x.toLowerCase() === p.toLowerCase())) list.push(p); };
  add(path.join(o.appData, OLD_NAME));
  if (o.productName) add(path.join(o.appData, o.productName));
  if (o.pkgName) add(path.join(o.appData, o.pkgName));
  if (o.platform === 'win32') {
    if (o.localAppData) add(path.join(o.localAppData, UPD_CACHE));
  } else if (o.platform === 'darwin') {
    const lib = path.join(o.home, 'Library');
    add(path.join(lib, 'Caches', UPD_CACHE));
    if (o.appId) {
      add(path.join(lib, 'Caches', o.appId));
      add(path.join(lib, 'HTTPStorages', o.appId));
      add(path.join(lib, 'Saved Application State', o.appId + '.savedState'));
      add(path.join(lib, 'Preferences', o.appId + '.plist'));
    }
    if (o.productName) add(path.join(lib, 'Logs', o.productName));
  } else {
    add(path.join(o.home, '.cache', UPD_CACHE));
  }
  return list;
}

/* Защита от ошибки в путях: не стираем корень диска, домашнюю папку и общие папки системы —
   путь должен быть хотя бы на уровень глубже appData / home */
function safe(p, o) {
  const r = path.resolve(p);
  const deny = [o.home, o.appData, o.localAppData, path.parse(r).root].filter(Boolean).map((x) => path.resolve(x).toLowerCase());
  if (deny.includes(r.toLowerCase())) return false;
  return [o.home, o.appData].filter(Boolean).some((b) => r.toLowerCase().startsWith(path.resolve(b).toLowerCase() + path.sep));
}

/* Стереть один путь. Ссылку (junction / symlink) — только саму ссылку, не заходя внутрь */
function removeOne(fs, p) {
  let st;
  try { st = fs.lstatSync(p); } catch { return true; } // уже нет
  try {
    if (st.isSymbolicLink()) { try { fs.unlinkSync(p); } catch { fs.rmdirSync(p); } }
    else fs.rmSync(p, { recursive: true, force: true }); // без повторов: занятое — на следующем проходе
  } catch { /* занято — попробуем ещё раз */ }
  try { fs.lstatSync(p); return false; } catch { return true; }
}

/* Код процесса-уборщика: ждёт, пока процесс программы (pid) завершится, потом стирает paths.
   Свой, без require модулей программы — запускается через ELECTRON_RUN_AS_NODE с `-e` */
function helperCode() {
  return `(${helperMain.toString()})(${removeOne.toString()});`;
}
function helperMain(removeOne) {
  const fs = require('fs');
  const start = Date.now();
  const { pid, paths, log } = JSON.parse(process.env.MPS_WIPE || '{}');
  const say = (m) => { if (log) try { fs.appendFileSync(log, `${Date.now() - start} ${m}\n`); } catch { /* журнал — только для проверки */ } };
  const alive = () => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  const tick = () => {
    if (pid && alive() && Date.now() - start < 30000) return setTimeout(tick, 300);
    say('программа закрыта: ' + !alive());
    let left = paths.slice();
    const pass = () => {
      left = left.filter((p) => !removeOne(fs, p));
      say('осталось: ' + left.join(' ; '));
      if (left.length && Date.now() - start < 90000) setTimeout(pass, 1000);
    };
    setTimeout(pass, 800); // дать дочерним процессам Chromium закрыться
  };
  tick();
}

module.exports = { targets, safe, removeOne, helperCode, UPD_CACHE };
