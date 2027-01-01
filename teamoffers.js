'use strict';
/* Песни, которые телефон предлагает этому компьютеру (01.01.2027): гость из другой церкви или свой музыкант нажал
   «Отправить на компьютер» (app/swap.js). Всё приходит сразу и ждёт здесь решения оператора — телефон может уже уйти.
   Папка team-offers\<номер>\: offer.json { id, at, pid, who, dev, pc, sid, ready, songs, sheets: [{ id, f, name, file }] } и листы нот.
   Решает оператор в окне «Предложенные песни» (teamoffer.js → teamapi.js: act offer / offerTake / offerDrop). */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_SONGS = 6000;
const MAX_ONE = 300e6;   // байт в одном предложении
const MAX_ALL = 1.5e9;   // и во всех вместе
const MAX_COUNT = 30;
const KEEP = 30 * 864e5; // ждёт решения
const KEEP_PART = 864e5; // не дошло до конца
let dir = '';
let all = new Map(); // id → предложение (с songs), bytes — сколько занято

const file = (id) => path.join(dir, id, 'offer.json');
function save(o) {
  fs.mkdirSync(path.join(dir, o.id), { recursive: true });
  fs.writeFileSync(file(o.id) + '.tmp', JSON.stringify(o));
  fs.renameSync(file(o.id) + '.tmp', file(o.id));
}
function drop(id) {
  if (!all.delete(id)) return;
  try { fs.rmSync(path.join(dir, id), { recursive: true, force: true }); } catch { /* занято — уберётся при запуске */ }
}
function init(d) {
  dir = path.join(d, 'team-offers');
  all = new Map();
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return; }
  for (const n of names) {
    if (!/^[0-9a-f]{16}$/.test(n)) continue;
    let o = null;
    try { o = JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { o = null; }
    if (o && o.id === n && Array.isArray(o.songs) && Array.isArray(o.sheets)) all.set(n, o);
    else try { fs.rmSync(path.join(dir, n), { recursive: true, force: true }); } catch { /* в другой раз */ }
  }
  clean();
}
function clean() {
  const now = Date.now();
  for (const o of [...all.values()]) if (now - o.at > (o.ready ? KEEP : KEEP_PART)) drop(o.id);
}
const room = (n, o) => {
  if ((o.bytes || 0) + n > MAX_ONE) throw new Error('Слишком много песен и нот за раз — отправьте частями');
  if ([...all.values()].reduce((s, x) => s + (x.bytes || 0), 0) + n > MAX_ALL) throw new Error('На компьютере ждёт решения слишком много песен — пусть оператор сначала их разберёт');
};
// Номер — из номера, что дал телефон, и человека: чужое предложение не дополнить
const idOf = (pid, oid) => crypto.createHash('sha256').update(pid + '\n' + oid).digest('hex').slice(0, 16);

function add(p, oid, info, songs) {
  clean();
  const id = idOf(p.id, oid);
  let o = all.get(id);
  if (o && o.ready) return o; // повтор: ответ потерялся
  if (!o) {
    if (all.size >= MAX_COUNT) throw new Error('На компьютере ждёт решения слишком много песен — пусть оператор сначала их разберёт');
    o = { id, at: Date.now(), pid: p.id, who: p.name, dev: info.dev, pc: info.pc, sid: info.sid, ready: false, bytes: 0, songs: [], sheets: [] };
  }
  const n = Buffer.byteLength(JSON.stringify(songs));
  room(n, o);
  const was = new Set(o.songs.map((s) => s.id));
  o.songs.push(...songs.filter((s) => !was.has(s.id)));
  if (o.songs.length > MAX_SONGS) throw new Error('Слишком много песен и нот за раз — отправьте частями');
  o.bytes += n;
  all.set(id, o);
  save(o);
  return o;
}
function sheet(pid, oid, { id, f, name, buf }) {
  const o = all.get(idOf(pid, oid));
  if (!o || o.ready) return false;
  if (!o.songs.some((s) => s.id === id)) return false;
  if (o.sheets.some((x) => x.id === id && x.f === f)) return true;
  room(buf.length, o);
  const fn = 's' + o.sheets.length + '.bin';
  fs.writeFileSync(path.join(dir, o.id, fn), buf);
  o.sheets.push({ id, f, name, file: fn });
  o.bytes += buf.length;
  save(o);
  return true;
}
function done(pid, oid) {
  const o = all.get(idOf(pid, oid));
  if (!o || !o.songs.length) return null;
  const first = !o.ready;
  if (first) { o.ready = true; o.at = Date.now(); save(o); }
  return { o, first };
}
const list = () => [...all.values()].filter((o) => o.ready).sort((a, b) => a.at - b.at)
  .map((o) => ({ id: o.id, at: o.at, who: o.who, dev: o.dev, pc: o.pc, n: o.songs.length }));
const get = (id) => { const o = all.get(String(id || '')); return o && o.ready ? o : null; };
const sheetBuf = (o, x) => { try { return fs.readFileSync(path.join(dir, o.id, path.basename(x.file))); } catch { return null; } };
// Песни добавлены — остаются только не выбранные; не осталось ничего — предложения больше нет
function took(o, ids) {
  const s = new Set(ids);
  o.songs = o.songs.filter((x) => !s.has(x.id));
  if (!o.songs.length) { drop(o.id); return 0; }
  for (const x of o.sheets.filter((y) => s.has(y.id))) try { fs.rmSync(path.join(dir, o.id, path.basename(x.file)), { force: true }); } catch { /* уберётся с папкой */ }
  o.sheets = o.sheets.filter((x) => !s.has(x.id));
  save(o);
  return o.songs.length;
}
module.exports = { init, add, sheet, done, list, get, sheetBuf, took, drop };
