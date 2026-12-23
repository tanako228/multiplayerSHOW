/* ---------- Внешние устройства: API для Stream Deck (через Bitfocus Companion), пультов и своих программ ----------
   Тот же http-сервер, что у пульта с телефона (main.js: rmStart, порт 8090…), пути /ctl/…:
     GET|POST /ctl/<команда>?key=…&параметры   — команда (next, prev, clear, freeze, macro…; список — ctlapi.js: CTL_CMDS)
     GET      /ctl/state?key=…                  — что сейчас на экране, таймеры, макросы, проигрыватель
     GET      /ctl/live.jpg?key=…&w=144         — картинка «что сейчас в зале» (клавиша-превью Stream Deck)
     WS       /ctl/ws?key=…                     — состояние приходит само при каждой перемене ({t:'state', s}),
                                                  команды — {id, a, x} → ответ {t:'res', id, res}
   Ключ — параметр key, заголовок X-MP-Key или Authorization: Bearer <ключ>. Без ключа — 401; 20 неверных ключей
   с одного адреса за минуту — дальше 429 до конца минуты. Без галочки «С других устройств в сети» — только с этого
   компьютера (127.0.0.1 и свои адреса). Команды выполняет окно оператора (ctlapi.js) теми же функциями, что щелчок
   мышью и пульт на планшете (opctl.js: opDo): Ctrl+Z работает, на экране оператора видно, что сделало устройство.
   Модуль без Electron: всё нужное отдаёт main.js через setup() — проверяется в Node (test/ctlsrv.test.js). */
'use strict';
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const API = 1;
const NAME_RE = /^[a-z][a-zA-Z0-9.]{0,47}$/; // act.clearLayer, key.trNext — команды каталога (cmdcat.js)
const BAD_MAX = 20;       // неверных ключей с одного адреса за минуту
const BAD_MS = 60000;
const PING_MS = 15000;    // WebSocket: проверка, что устройство живо
const BODY_MAX = 256 * 1024; // страница пульта кнопок (deck.page) целиком

let o = {};               // из main.js: { call(a, x) → Promise<res>, want(on), ips() → [адреса этого ПК], t(text), changed() }
let cfg = { on: false, key: '', lan: false };
const clients = new Set();
let wss = null;
let pinger = null;
let lastState = '';       // последнее состояние (JSON) — новому устройству сразу
let seen = null;          // последнее устройство: { ip, at, ua }
const bad = new Map();    // ip → { n, at }
const subs = new Set();   // свои подписчики в main (мосты к Touch Portal и др.: devbridge) — получают состояние, как устройства

const tr = (s) => (o.t ? o.t(s) : s);
const setup = (x) => { o = x || {}; };
const on = () => cfg.on && cfg.key.length >= 8;

function config(c) {
  const was = JSON.stringify(cfg);
  cfg = { on: !!(c && c.on), key: String((c && c.key) || '').slice(0, 200), lan: !!(c && c.lan) };
  if (JSON.stringify(cfg) !== was) {
    // Выключили, сменили ключ, запретили сеть — подключённые устройства отключаются (переподключатся с новым ключом)
    for (const ws of [...clients]) if (!on() || ws._key !== cfg.key || (!cfg.lan && !isLocal(ws._ip))) ws.close(4001, 'config');
  }
  wantUpd();
  return info();
}
const info = () => ({ on: on(), lan: cfg.lan, clients: clients.size, seen });

const ipOf = (req) => String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
function isLocal(ip) {
  if (!ip || ip === '::1' || /^127\./.test(ip)) return true;
  try { return (o.ips ? o.ips() : []).includes(ip); } catch { return false; }
}
function keyOf(req, u, x) {
  const h = req.headers || {};
  const m = /^Bearer\s+(\S+)/i.exec(String(h.authorization || ''));
  return String((m && m[1]) || h['x-mp-key'] || u.searchParams.get('key') || (x && x.key) || '');
}
function keyOk(k) {
  const a = Buffer.from(String(k));
  const b = Buffer.from(cfg.key);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// Пускать ли: null — да, иначе { code, error, message }
function gate(req, u, x) {
  if (!on()) return { code: 503, error: 'off', message: tr('Управление устройствами выключено: Настройки → Внешние устройства') };
  const ip = ipOf(req);
  if (!cfg.lan && !isLocal(ip)) return { code: 403, error: 'lan', message: tr('Доступ из сети выключен: Настройки → Внешние устройства → «С других устройств в сети»') };
  const b = bad.get(ip);
  if (b && Date.now() - b.at > BAD_MS) bad.delete(ip);
  if (b && b.n >= BAD_MAX && Date.now() - b.at <= BAD_MS) return { code: 429, error: 'slow', message: tr('Слишком много попыток с неверным ключом — подождите минуту') };
  if (!keyOk(keyOf(req, u, x))) {
    const x = bad.get(ip) || { n: 0, at: Date.now() };
    x.n++;
    bad.set(ip, x);
    if (bad.size > 1000) bad.delete(bad.keys().next().value);
    return { code: 401, error: 'key', message: tr('Неверный ключ: возьмите его в Настройки → Внешние устройства') };
  }
  bad.delete(ip);
  const now = Date.now();
  const fresh = !seen || seen.ip !== ip || now - seen.at > 3000;
  seen = { ip, at: now, ua: String((req.headers && req.headers['user-agent']) || '').slice(0, 80) };
  if (fresh && o.changed) o.changed();
  return null;
}

// Ответ — JSON; свои веб-страницы с кнопками тоже могут звать API (CORS), ключ всё равно нужен
function send(res, code, x) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(x));
}
// Ответ окна оператора → HTTP: { err } — 400 (unknown — 404), иначе 200
function reply(res, r) {
  if (r && r.err) return send(res, r.unknown ? 404 : 400, { ok: false, error: r.unknown ? 'unknown' : 'failed', message: String(r.err) });
  send(res, 200, { ok: true, ...(r && typeof r === 'object' ? r : {}) });
}
async function run(a, x) {
  if (!o.call) return { err: tr('Программа ещё загружается') };
  try { return await o.call(a, x); } catch (e) { return { err: (e && e.message) || tr('Программа не ответила') }; }
}
// Параметры: строка запроса и тело POST (JSON или форма); ключ из них потом убирается
function params(u, body, type) {
  const x = {};
  for (const [k, v] of u.searchParams) x[k] = v;
  const b = String(body || '').trim();
  if (b) {
    if (/json/i.test(type) || /^[{[]/.test(b)) {
      try { const j = JSON.parse(b); if (j && typeof j === 'object' && !Array.isArray(j)) Object.assign(x, j); } catch { /* не JSON */ }
    } else {
      for (const [k, v] of new URLSearchParams(b)) x[k] = v;
    }
  }
  return x;
}

function route(req, res, u) {
  if (u.pathname !== '/ctl' && !u.pathname.startsWith('/ctl/')) return false;
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, X-MP-Key, Content-Type', 'Access-Control-Max-Age': '600' });
    res.end();
    return true;
  }
  if (req.method !== 'GET' && req.method !== 'POST') { send(res, 405, { ok: false, error: 'method', message: 'GET / POST' }); return true; }
  const a = u.pathname.replace(/^\/ctl\/?/, '').replace(/\/+$/, '') || 'help';
  let body = '';
  let big = false;
  req.setEncoding('utf8');
  req.on('data', (c) => { if (big) return; body += c; if (body.length > BODY_MAX) { big = true; send(res, 413, { ok: false, error: 'big', message: 'body > 256 KB' }); req.destroy(); } });
  req.on('end', async () => {
    if (big) return;
    const x = params(u, body, req.headers['content-type']);
    const g = gate(req, u, x);
    if (g) return send(res, g.code, { ok: false, error: g.error, message: g.message });
    delete x.key;
    if (a === 'live.jpg') return live(res, x);
    if (!NAME_RE.test(a) || a === 'ws') return send(res, 404, { ok: false, error: 'unknown', message: tr('Неизвестная команда') });
    const r = await run(a, x);
    if (a === 'help' && r && !r.err) r.api = API;
    reply(res, r);
  });
  return true;
}

// Картинка зала: то же скрытое зеркало вывода, что у пульта с телефона (main.js: rmMirror); 204 — кадра ещё нет
async function live(res, x) {
  let jpg = null;
  try { jpg = o.live ? await o.live(Math.max(48, Math.min(960, Number(x.w) || 144))) : null; } catch { jpg = null; }
  if (!jpg || !jpg.length) { res.writeHead(204, { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  res.end(jpg);
}

/* ----- WebSocket: состояние само, команды без нового соединения на каждое нажатие ----- */

function upgrade(req, sock, head) {
  let u;
  try { u = new URL(req.url, 'http://x'); } catch { return false; }
  if (u.pathname !== '/ctl/ws') return false;
  const g = gate(req, u);
  if (g) {
    sock.end(`HTTP/1.1 ${g.code} ${g.error}\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n` + JSON.stringify({ ok: false, error: g.error, message: g.message }));
    return true;
  }
  if (!wss) wss = new WebSocketServer({ noServer: true, maxPayload: BODY_MAX });
  wss.handleUpgrade(req, sock, head, (ws) => {
    ws._ip = ipOf(req);
    ws._key = cfg.key;
    ws._alive = true;
    clients.add(ws);
    ws.on('pong', () => { ws._alive = true; });
    ws.on('close', () => { clients.delete(ws); wantUpd(); if (o.changed) o.changed(); });
    ws.on('error', () => {});
    ws.on('message', async (data) => {
      let m;
      try { m = JSON.parse(String(data)); } catch { return; }
      if (!m || typeof m !== 'object') return;
      const a = String(m.a || '');
      const id = m.id == null ? null : m.id;
      const out = (res) => { try { ws.send(JSON.stringify({ t: 'res', id, res })); } catch { /* ушёл */ } };
      if (!NAME_RE.test(a)) return out({ err: tr('Неизвестная команда'), unknown: true });
      out(await run(a, m.x && typeof m.x === 'object' && !Array.isArray(m.x) ? m.x : {}));
    });
    try { ws.send(JSON.stringify({ t: 'hello', api: API, name: o.name ? o.name() : '' })); } catch { /* ушёл */ }
    if (lastState) try { ws.send(lastState); } catch { /* ушёл */ }
    if (!pinger) {
      pinger = setInterval(() => {
        for (const c of [...clients]) {
          if (!c._alive) { c.terminate(); clients.delete(c); continue; }
          c._alive = false;
          try { c.ping(); } catch { /* ушёл */ }
        }
        if (!clients.size) { clearInterval(pinger); pinger = null; wantUpd(); }
      }, PING_MS);
      if (pinger.unref) pinger.unref();
    }
    wantUpd();
    if (o.changed) o.changed();
  });
  return true;
}

// Окну оператора: считать ли состояние (только пока подключено хоть одно устройство по WebSocket)
let wanted = false;
function wantUpd() {
  const w = (on() && clients.size > 0) || subs.size > 0;
  if (w === wanted) return;
  wanted = w;
  if (!w) lastState = '';
  if (o.want) o.want(w);
}
// Новое состояние от окна оператора — всем устройствам
function state(s) {
  const j = JSON.stringify({ t: 'state', s });
  if (j === lastState) return;
  lastState = j;
  for (const ws of clients) try { ws.send(j); } catch { /* ушёл */ }
  for (const f of subs) try { f(s); } catch { /* ошибка подписчика не мешает остальным */ }
}
// Мост в main (Touch Portal…): состояние — как устройству по WebSocket, команды — call() в обход ключа
function subscribe(f) {
  subs.add(f);
  wantUpd();
  if (lastState) try { f(JSON.parse(lastState).s); } catch { /* */ }
  return () => { subs.delete(f); wantUpd(); };
}
const call = (a, x) => (o.call ? o.call(a, x || {}) : Promise.resolve({ err: 'no app' }));
function stop() {
  for (const ws of [...clients]) ws.terminate();
  clients.clear();
  if (pinger) { clearInterval(pinger); pinger = null; }
  wantUpd();
}

module.exports = { setup, config, info, on, route, upgrade, state, stop, subscribe, call, _t: { isLocal, params } };
