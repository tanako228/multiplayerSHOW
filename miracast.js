'use strict';
/* ---------- Свой приёмник Miracast (Windows, главный процесс) ----------
   miracast\mps-miracast.exe (исходник и сборка — miracast-src\) принимает экран сам и рисует его в своём окне за краем
   мониторов; номер окна отдаём cast.js. Приложение Windows «Беспроводной дисплей» не нужно — оно запасное, если наш не запустился.
   Строки обмена — в начале receiver.cs. Приёмник закроется сам, если программа упала (конец его stdin). */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const EXE = path.join(__dirname, 'miracast', 'mps-miracast.exe').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
const SILENT = 20000; // «alive» приходит раз в 5 с; столько молчит — завис, запускаем заново

function parse(line) {
  const m = /^(\w+)(?: (.*))?$/.exec(line.trim());
  if (!m) return null;
  const v = m[2] || '';
  if (m[1] === 'ready') { const [h, w, hh] = v.split(' ').map(Number); return h ? { t: 'ready', hwnd: h, w, h: hh } : null; }
  return { t: m[1], v };
}

/** onChange(что) — после каждой перемены; spawnFn и now — для проверок */
function create(onChange, { spawnFn = spawn, exe = EXE, args = [], silent = SILENT, exists = fs.existsSync } = {}) {
  const st = { wait: false, on: false, name: '', hwnd: 0, pin: '', pc: '', error: '' };
  let proc = null, want = false, ready = null, timer = 0, again = 0, fails = 0, heard = 0;
  const has = () => process.platform === 'win32' && exists(exe);

  function reset() { Object.assign(st, { wait: false, on: false, name: '', hwnd: 0, pin: '' }); }
  function done(ok) { const r = ready; ready = null; if (r) { clearTimeout(r.t); r.ok(ok); } }

  function line(l) {
    const m = parse(l);
    if (!m) return;
    if (m.t === 'wait') { st.wait = true; st.pc = m.v; st.error = ''; done(true); onChange('wait'); }
    else if (m.t === 'pin') { st.pin = m.v; onChange('pin'); }
    else if (m.t === 'on') { st.on = true; st.name = m.v; fails = 0; onChange('on'); }
    else if (m.t === 'ready') { const same = st.hwnd === m.hwnd; st.hwnd = m.hwnd; st.pin = ''; onChange(same ? 'size' : 'ready'); }
    else if (m.t === 'off') { st.on = false; st.name = ''; st.pin = ''; onChange('off'); } // окно ещё держит последний кадр
    else if (m.t === 'hidden') { st.hwnd = 0; onChange('hidden'); }
    else if (m.t === 'fail') { st.error = m.v; want = false; done(false); }
  }
  function run() {
    let p;
    try { p = spawnFn(exe, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); } catch (err) { st.error = String(err.message || err); want = false; done(false); return; }
    proc = p;
    heard = Date.now();
    let tail = '';
    p.stdin.on('error', () => { /* закрылся */ });
    p.stdout.setEncoding('utf8'); // кириллица в имени может прийти разрезанной между кусками
    p.stdout.on('data', (s) => {
      if (proc !== p) return;
      heard = Date.now();
      const ls = (tail + s).split(/\r?\n/);
      tail = ls.pop();
      ls.forEach(line);
    });
    let over = false;
    const gone = (err) => {
      if (over) return;
      over = true;
      if (proc !== p) return;
      proc = null;
      clearInterval(timer);
      if (err && err.message) st.error = err.message;
      reset();
      // Закрылся сам — запускаем снова, но не больше трёх раз подряд
      if (want && ++fails <= 3) again = setTimeout(() => { if (want && !proc) run(); }, 1000 * fails);
      else { want = false; done(false); }
      onChange('gone');
    };
    p.on('error', gone);
    p.on('exit', () => gone());
    clearInterval(timer);
    timer = setInterval(() => { if (Date.now() - heard > silent) { try { p.kill(); } catch { /* уже нет */ } } }, Math.min(5000, silent));
    if (timer.unref) timer.unref();
  }

  /** Начать приём → true: компьютер виден телефонам; false — не вышло (st.error) */
  function start() {
    if (!has()) return Promise.resolve(false);
    if (proc && st.wait) return Promise.resolve(true);
    if (ready) return ready.p;
    want = true;
    fails = 0;
    clearTimeout(again);
    const r = ready = {};
    r.p = new Promise((ok) => { r.ok = ok; });
    r.t = setTimeout(() => { if (ready === r) { stop(); st.error = 'не ответил'; } }, 15000);
    if (!proc) run();
    return r.p;
  }
  function stop() {
    want = false;
    clearTimeout(again);
    clearInterval(timer);
    const p = proc;
    proc = null;
    const was = st.wait || st.on || st.hwnd;
    reset();
    done(false);
    if (p) { // сначала прощаемся с телефоном: приёмник сам отключит его и выйдет
      try { p.stdin.end(); } catch { /* закрылся */ }
      const t = setTimeout(() => { try { p.kill(); } catch { /* уже нет */ } }, 1500);
      if (t.unref) t.unref();
    }
    if (was) onChange('gone');
  }
  return { st, has, start, stop, active: () => !!proc };
}
module.exports = { create, parse, EXE };
