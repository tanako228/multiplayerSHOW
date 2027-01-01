'use strict';
/* ---------- Mac: разрешение «Запись экрана» ----------
   macOS считает записью экрана даже список экранов и окон (desktopCapturer.getSources) и каждый раз показывает свой запрос,
   если разрешения нет. Поэтому без разрешения список сам не запрашиваем НИКОГДА: ни при запуске, ни по таймеру —
   только по кнопке «Разрешить…» в «Источниках» (ask). Не убирать.
   Разрешение привязано к подписи программы: после обновления со старой подписью галочка в настройках стоит, но не действует.
   Поэтому ask сначала стирает старую запись о нашей программе (tccutil, без пароля), потом просит заново.
   Новое разрешение начинает действовать после перезапуска программы — состояние 'restart'. */
const { execFile } = require('child_process');

function create({ platform = process.platform, status, list, reset, open }) {
  const mac = platform === 'darwin';
  let asked = false;
  const ok = () => {
    if (!mac) return true;
    try { return status() === 'granted'; } catch { return false; }
  };
  // 'ok' — можно; 'need' — нужно разрешение; 'restart' — уже спросили, дальше перезапуск
  const state = () => (ok() ? 'ok' : asked ? 'restart' : 'need');
  async function ask() {
    if (state() !== 'need') return state(); // второй раз не стираем: человек мог только что разрешить
    asked = true;
    try { await reset(); } catch { /* записи не было */ }
    try { await list(); } catch { /* macOS показала запрос и отказала до перезапуска */ }
    try { await open(); } catch { /* настройки откроют сами */ }
    return state();
  }
  return { ok, state, ask };
}

const resetFor = (id) => () => new Promise((done) => execFile('/usr/bin/tccutil', ['reset', 'ScreenCapture', id], { timeout: 10000 }, () => done()));

module.exports = { create, resetFor };
