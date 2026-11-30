'use strict';
/* Несколько компьютеров с программой в одной сети (29.11): телефон группы выбирает, к какому подключаться.
   Телефон открыт по адресу одного компьютера («дверь»: домен или http://IP). Дверь находит в сети остальные
   компьютеры с включённым доступом для группы (UDP, широковещательно, порт DISC) и пересылает им запросы телефона:
     /pc/<sid>/api/v1/…  → http://<IP>:<порт пульта>/api/v1/…   (обычный запрос, ответ потоком)
     /pc/<sid>/ws        → WebSocket того компьютера (байты как есть)
   Адрес приложения на телефоне не меняется — песни, пометки, установленное приложение и кэш пульта остаются;
   ключ входа у телефона свой на каждый компьютер (app/db.js: auths[sid]). Список — GET /api/v1/pcs (teamsrv.js).
   Адрес телефона (для журнала и ограничений входа) дверь передаёт в x-mps-ip; ему верят, только если запрос пришёл
   с адреса компьютера, который сам отозвался в сети (trust). */
const dgram = require('dgram');
const http = require('http');
const net = require('net');
const os = require('os');

const DISC = 8097;       // UDP: «кто тут с группой?» — «я, вот мой номер, имя и порт»
const ASK_MS = 20e3;     // спрашивать сеть раз в 20 с, пока доступ для группы включён
const KEEP_MS = 70e3;    // не отзывался дольше — нет в сети
const SID_RE = /^[0-9a-f]{12}$/;

let o = { on: () => false, sid: () => '', name: () => os.hostname(), port: () => 0 };
let sock = null;
let bound = false;
let tick = 0;
let lastAsk = 0;
const peers = new Map(); // sid → { sid, name, ip, port, at }

function setup(opt) {
  o = { ...o, ...opt };
  if (!tick) { tick = setInterval(step, ASK_MS); if (tick.unref) tick.unref(); }
  setTimeout(step, 3000).unref?.();
}
function step() {
  if (o.on() && o.port()) { open(); ask(); } else close();
}
function shutdown() {
  clearInterval(tick);
  tick = 0;
  close();
}

const me = (q) => Buffer.from(JSON.stringify({ t: 'mpsg', v: 1, q: q ? 1 : 0, sid: o.sid(), name: String(o.name() || '').slice(0, 60), port: o.port() }));
function open() {
  if (sock) return;
  let s;
  try { s = dgram.createSocket({ type: 'udp4', reuseAddr: true }); } catch { return; }
  sock = s;
  bound = false;
  s.on('error', () => { try { s.close(); } catch { /* уже */ } if (sock === s) { sock = null; bound = false; } });
  s.on('message', (buf, r) => {
    if (buf.length > 512) return;
    let m = null;
    try { m = JSON.parse(String(buf)); } catch { return; }
    if (!m || m.t !== 'mpsg' || m.v !== 1 || !SID_RE.test(String(m.sid)) || m.sid === o.sid()) return;
    const port = Number(m.port);
    if (!(port > 0 && port < 65536)) return;
    const prev = peers.get(m.sid);
    // адрес в сети лучше, чем «сам себе» (два экземпляра программы на одном компьютере)
    if (!(prev && !prev.ip.startsWith('127.') && r.address.startsWith('127.') && Date.now() - prev.at < KEEP_MS)) {
      peers.set(m.sid, { sid: m.sid, name: String(m.name || r.address).slice(0, 60), ip: r.address, port, at: Date.now() });
    } else prev.at = Date.now();
    if (m.q && o.on() && o.port()) { try { s.send(me(false), r.port, r.address); } catch { /* закрыт */ } }
  });
  const go = () => { bound = true; try { s.setBroadcast(true); } catch { /* хотя бы себе */ } ask(); };
  try { s.bind(DISC, go); } catch { close(); }
}
function close() {
  if (!sock) return;
  try { sock.close(); } catch { /* уже */ }
  sock = null;
  bound = false;
}
// Куда кричать: всем в каждой своей сети IPv4 и себе
function bcastAddrs() {
  const out = new Set(['255.255.255.255', '127.0.0.1']);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list || []) {
      if ((n.family !== 'IPv4' && n.family !== 4) || n.internal) continue;
      const a = n.address.split('.').map(Number);
      const k = String(n.netmask || '255.255.255.0').split('.').map(Number);
      if (a.length === 4 && k.length === 4) out.add(a.map((x, i) => (x | (~k[i] & 255)) & 255).join('.'));
    }
  }
  return [...out];
}
function ask() {
  if (!sock || !bound || !o.port()) return;
  lastAsk = Date.now();
  const msg = me(true);
  for (const ip of bcastAddrs()) try { sock.send(msg, DISC, ip, () => {}); } catch { /* эта сеть недоступна */ }
}
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const alive = () => { const now = Date.now(); for (const [k, p] of peers) if (now - p.at > KEEP_MS) peers.delete(k); return [...peers.values()]; };
// Свежий список (спросить сеть, если давно не спрашивали)
async function fresh(force) {
  if (!o.on()) return [];
  open();
  if (force || Date.now() - lastAsk > 4000) { ask(); await sleep(700); }
  return alive();
}
async function list(force) {
  const l = await fresh(force);
  return {
    self: { sid: o.sid(), name: String(o.name() || '') },
    list: l.map((p) => ({ sid: p.sid, name: p.name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
async function find(sid) {
  let p = alive().find((x) => x.sid === sid);
  if (!p) p = (await fresh(true)).find((x) => x.sid === sid);
  return p || null;
}

const ipOf = (req) => String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
// Запрос пришёл от компьютера-двери (он в списке) — адрес телефона из x-mps-ip; иначе заголовок не значит ничего
function trust(req) {
  const fw = String(req.headers['x-mps-ip'] || '');
  if (!fw) return;
  const from = ipOf(req);
  if (net.isIP(fw) && alive().some((p) => p.ip === from)) req.mpsIp = fw;
}
const SKIP = new Set(['host', 'connection', 'x-mps-ip', 'x-mps-via', 'origin', 'referer', 'cookie']);
function headersFor(req, p) {
  const h = {};
  for (const [k, v] of Object.entries(req.headers)) if (!SKIP.has(k)) h[k] = v;
  h.host = `${p.ip}:${p.port}`;
  h['x-mps-ip'] = req.mpsIp || ipOf(req);
  h['x-mps-via'] = o.sid();
  return h;
}
const gone = (res, sid) => {
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error: 'pc', sid, text: 'Этот компьютер сейчас не в сети' }));
};

// Обычный запрос телефона → выбранному компьютеру
async function proxy(req, res, sid, rest) {
  req.pause();
  const p = await find(sid);
  if (!p) { req.resume(); gone(res, sid); return; }
  const up = http.request({ host: p.ip, port: p.port, method: req.method, path: rest, headers: headersFor(req, p), timeout: 0 }, (r) => {
    const h = { ...r.headers };
    delete h.connection;
    res.writeHead(r.statusCode || 502, h);
    r.pipe(res);
  });
  // не соединилось за 5 с — компьютера нет; соединилось — ждать ответа сколько надо (долгие опросы, трансляция)
  up.on('socket', (k) => { if (!k.connecting) return; k.setTimeout(5000, () => up.destroy(new Error('timeout'))); k.once('connect', () => k.setTimeout(0)); });
  up.on('response', (r) => r.on('error', () => res.destroy()));
  up.on('error', () => { p.at = 0; gone(res, sid); });
  res.on('close', () => { if (!res.writableFinished) up.destroy(); });
  req.pipe(up);
  req.resume();
}

// WebSocket телефона → выбранному компьютеру: тот же запрос upgrade, дальше байты в обе стороны
async function upgrade(req, sock2, head, sid, rest) {
  const p = await find(sid);
  if (!p) { sock2.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n'); return; }
  const up = net.connect(p.port, p.ip);
  const kill = () => { up.destroy(); sock2.destroy(); };
  up.setTimeout(10000, kill);
  up.on('error', () => { p.at = 0; kill(); });
  sock2.on('error', kill);
  up.on('connect', () => {
    up.setTimeout(0);
    up.setNoDelay(true);
    sock2.setNoDelay(true);
    const h = headersFor(req, p);
    h.origin = `http://${p.ip}:${p.port}`; // тот компьютер сверяет Origin со своим адресом
    h.connection = 'Upgrade';
    let s = `GET ${rest} HTTP/1.1\r\n`;
    for (const [k, v] of Object.entries(h)) for (const x of Array.isArray(v) ? v : [v]) s += `${k}: ${String(x).replace(/[\r\n]/g, '')}\r\n`;
    up.write(s + '\r\n');
    if (head && head.length) up.write(head);
    up.pipe(sock2);
    sock2.pipe(up);
  });
  up.on('close', () => sock2.destroy());
  sock2.on('close', () => up.destroy());
}

module.exports = { setup, shutdown, list, proxy, upgrade, trust, SID_RE, DISC, _peers: peers, _ask: ask };
