/* ---------- Приложение для планшета (tab/): та же программа на iPad и Android по локальной сети ----------
   Планшет открывает http://<адрес ПК>:8090/tab/ (или https://<домен группы>/tab/) и ставит его на экран «Домой»
   отдельным приложением «MP Планшет». Внутри — НАСТОЯЩЕЕ окно оператора: index.html и все его скрипты отсюда же,
   /tab/ui/… (файлы из папки программы). Окну нужен window.api из preload.js — его даёт tab/shim.js: тот же preload.js
   (отдаётся обёрнутым — /tab/ui/__preload.js) получает поддельный «electron», чьи вызовы идут по WebSocket /wp на
   этот компьютер — в ядро удалённого управления (workplace.js), как у управляющего ноутбука B, только кадрами JSON.
   Файлы компьютера (картинки, видео, шрифты) — /wpf/<ключ сеанса>/… (wpfiles.js), загрузка с планшета — PUT /wpu/….
   Модуль без Electron: route() и originOk() проверяются в Node (test/tabsrv.test.js). */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const net = require('net');

const http = require('http');

const ROOT = __dirname;
const TAB = path.join(ROOT, 'tab');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.gif': 'image/gif' };
// Из папки программы — только файлы окна: не служебные папки, не главный процесс (он и так открыт, но окну не нужен)
const DENY_DIR = new Set(['node_modules', 'dist', 'test', '.git', '.claude', 'npm', 'sync', 'tab', 'app', 'prompts', 'видео', 'presets', 'companion', 'companion-src', 'streamdeck', 'streamdock', 'streamdeck-src', 'deck', 'touchportal', 'touchportal-src']);
const PAGES = new Set(['index.html', 'editor.html']); // окна, которые планшет открывает (окно оператора и «Картинка»)
// Окнам планшета — свой CSP: файлы компьютера идут с этого же адреса (/wpf/…), а не file://
const CSP = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'";

let opt = {}; // { hostOk(req), ver }
function setup(o) { opt = o || {}; }

// Свой адрес (IP, localhost, домен группы) — чужой сайт, подменивший DNS (rebinding), не подключится из браузера
const hostOf = (h) => String(h || '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
function hostOk(req) {
  if (opt.hostOk) return !!opt.hostOk(req);
  const h = hostOf(req.headers.host);
  return net.isIP(h) > 0 || h === 'localhost';
}
// Страница планшета подключается к /wp и грузит /wpf/…: Origin — этот же адрес (схема любая: http пульта или https группы)
function originOk(req) {
  let oh = '';
  try { oh = new URL(String(req.headers.origin || '')).host.toLowerCase(); } catch { return false; }
  return !!oh && oh === String(req.headers.host || '').toLowerCase() && hostOk(req);
}

// Отпечаток файлов — версия кэша приложения на планшете (tab/sw.js)
let verCache = { at: 0, v: '' };
function ver() {
  if (Date.now() - verCache.at < 10000 && verCache.v) return verCache.v;
  const h = crypto.createHash('sha1');
  h.update(String(opt.ver || ''));
  const walk = (d, rel) => {
    let list = [];
    try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.isDirectory()) { if (d === ROOT && DENY_DIR.has(e.name) && e.name !== 'tab') continue; if (d === ROOT || d === TAB) walk(path.join(d, e.name), rel + e.name + '/'); continue; }
      if (!TYPES[path.extname(e.name).toLowerCase()]) continue;
      try { const s = fs.statSync(path.join(d, e.name)); h.update(rel + e.name + ':' + s.size + ':' + Math.floor(s.mtimeMs)); } catch { /* нет */ }
    }
  };
  walk(ROOT, '');
  verCache = { at: Date.now(), v: h.digest('hex').slice(0, 12) };
  return verCache.v;
}

function send(res, code, type, body, extra) {
  res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...(extra || {}) });
  res.end(body);
}
// Страница окна: свой CSP и первым скриптом — мост к компьютеру (shim.js) и preload.js программы
function page(name, txt) {
  let s = txt.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i, `<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
  // Пути — от окна (/tab/ui/…): через «дверь» (/tab/pc/<id>/tab/ui/…) они ведут к тому же компьютеру, что и окно
  const inj = `<script src="../shim.js?v=${ver()}" data-page="${name}"></script><script src="__preload.js?v=${ver()}"></script><link rel="stylesheet" href="../ui.css?v=${ver()}">`;
  const i = s.search(/<script\b/i);
  s = i >= 0 ? s.slice(0, i) + inj + s.slice(i) : s.replace(/<\/head>/i, inj + '</head>');
  return s;
}
// preload.js программы — функцией от поддельного require (shim.js: TabShim.require). Так window.api планшета —
// тот же самый, что у окна на компьютере: новый вызов в preload.js сразу есть и здесь
function preloadWrapped() {
  const src = fs.readFileSync(path.join(ROOT, 'preload.js'), 'utf8');
  return '(function (require) {\n' + src + '\n})(window.TabShim.require);\n';
}

function file(req, res, abs, transform) {
  fs.stat(abs, (err, st) => {
    if (err || !st.isFile()) { send(res, 404, 'text/plain; charset=utf-8', 'нет такого файла'); return; }
    const etag = '"' + st.size.toString(36) + '-' + Math.floor(st.mtimeMs).toString(36) + '-' + (transform ? ver() : '') + '"';
    const head = { 'Cache-Control': 'no-cache', ETag: etag };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, head); res.end(); return; }
    fs.readFile(abs, (e2, buf) => {
      if (e2) { send(res, 500, 'text/plain', ''); return; }
      const type = TYPES[path.extname(abs).toLowerCase()] || 'application/octet-stream';
      let body = buf;
      if (transform) body = Buffer.from(transform(buf.toString('utf8')));
      send(res, 200, type, req.method === 'HEAD' ? '' : body, head);
    });
  });
}

/* ----- Несколько компьютеров в сети (07.12.2026): планшет выбирает, каким управлять ----------
   Приложение открыто по адресу одного компьютера («дверь»): там же его установка, кэш и запомненные ключи. Другие
   компьютеры, где разрешено управление, дверь находит по UDP (workplace.js: discover) и пересылает им всё планшетное:
     /tab/pc/<id>/tab/…  /tab/pc/<id>/wpf/…  /tab/pc/<id>/wpu/…  → http://<адрес>/tab/… /wpf/… /wpu/…
     /tab/pc/<id>/wp (WebSocket)                                 → ws://<адрес>/wp
   Окно программы и мост (shim.js) берутся с выбранного компьютера — своя версия программы у каждого.
   Тот компьютер сверяет Origin со своим адресом — дверь подставляет его адрес. Чужая страница дверью не воспользуется:
   запросы с Origin пропускаются, только если это страница самой двери (originOk) */
const PC_RE = /^\/tab\/pc\/([0-9a-f]{4,32})(\/(?:tab\/|wpf\/|wpu\/|wp$).*)$/;
const PC_SKIP = new Set(['host', 'connection', 'origin', 'referer', 'cookie', 'upgrade']);
function pcHeaders(req, addr) {
  const h = {};
  for (const [k, v] of Object.entries(req.headers)) if (!PC_SKIP.has(k)) h[k] = v;
  h.host = addr;
  if (req.headers.origin) h.origin = 'http://' + addr;
  return h;
}
const pcGone = (res) => { if (res.headersSent) { res.destroy(); return; } send(res, 502, 'application/json; charset=utf-8', JSON.stringify({ error: 'pc', text: 'Этот компьютер сейчас не в сети' }), { 'Cache-Control': 'no-store' }); };
const splitAddr = (a) => { const i = String(a).lastIndexOf(':'); return { host: a.slice(0, i), port: Number(a.slice(i + 1)) }; };
async function pcProxy(req, res, id, rest) {
  req.pause();
  const addr = opt.pcAddr ? await opt.pcAddr(id) : '';
  if (!addr) { req.resume(); pcGone(res); return; }
  const { host, port } = splitAddr(addr);
  const up = http.request({ host, port, method: req.method, path: rest, headers: pcHeaders(req, addr), timeout: 0 }, (r) => {
    const h = { ...r.headers };
    delete h.connection;
    if (h.location && String(h.location).startsWith('/')) h.location = '/tab/pc/' + id + h.location;
    res.writeHead(r.statusCode || 502, h);
    r.pipe(res);
  });
  up.on('socket', (k) => { if (!k.connecting) return; k.setTimeout(5000, () => up.destroy(new Error('timeout'))); k.once('connect', () => k.setTimeout(0)); });
  up.on('response', (r) => r.on('error', () => res.destroy()));
  up.on('error', () => pcGone(res));
  res.on('close', () => { if (!res.writableFinished) up.destroy(); });
  req.pipe(up);
  req.resume();
}
// WebSocket /tab/pc/<id>/wp → /wp выбранного компьютера: тот же запрос upgrade, дальше байты в обе стороны
function upgrade(req, sock, head) {
  let p = '';
  try { p = new URL(req.url, 'http://x').pathname; } catch { return false; }
  const m = PC_RE.exec(p);
  if (!m || m[2] !== '/wp') return false;
  sock.on('error', () => { /* оборвалось */ });
  if (!originOk(req) || (opt.selfId && m[1] === opt.selfId())) { sock.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return true; }
  Promise.resolve(opt.pcAddr ? opt.pcAddr(m[1]) : '').then((addr) => {
    if (!addr || sock.destroyed) { try { sock.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n'); } catch { /* уже */ } return; }
    const { host, port } = splitAddr(addr);
    const up = net.connect(port, host);
    const kill = () => { up.destroy(); sock.destroy(); };
    up.setTimeout(10000, kill);
    up.on('error', kill);
    sock.on('error', kill);
    up.on('connect', () => {
      up.setTimeout(0);
      up.setNoDelay(true);
      sock.setNoDelay(true);
      const h = pcHeaders(req, addr);
      h.connection = 'Upgrade';
      h.upgrade = req.headers.upgrade || 'websocket';
      let s = 'GET /wp HTTP/1.1\r\n';
      for (const [k, v] of Object.entries(h)) for (const x of Array.isArray(v) ? v : [v]) s += `${k}: ${String(x).replace(/[\r\n]/g, '')}\r\n`;
      up.write(s + '\r\n');
      if (head && head.length) up.write(head);
      up.pipe(sock);
      sock.pipe(up);
    });
    up.on('close', () => sock.destroy());
    sock.on('close', () => up.destroy());
  }, () => sock.destroy());
  return true;
}

// http-сервер пульта и https группы (main.js: rmHandle): наш ли путь
function route(req, res, u) {
  const p = u.pathname;
  if (p !== '/tab' && !p.startsWith('/tab/')) return false;
  // Другой компьютер в сети — через эту «дверь»
  const pc = PC_RE.exec(p);
  if (pc) {
    if (!hostOk(req)) { send(res, 403, 'text/plain; charset=utf-8', 'адрес не этого компьютера'); return true; }
    if (!['GET', 'HEAD', 'PUT'].includes(req.method) || (req.method === 'PUT' && !pc[2].startsWith('/wpu/')) || (req.headers.origin && !originOk(req))) { send(res, 403, 'text/plain', ''); return true; }
    if (opt.selfId && pc[1] === opt.selfId()) { send(res, 404, 'text/plain; charset=utf-8', 'это этот же компьютер'); return true; }
    pcProxy(req, res, pc[1], pc[2] + u.search);
    return true;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, 'text/plain', ''); return true; }
  if (!hostOk(req)) { send(res, 403, 'text/plain; charset=utf-8', 'адрес не этого компьютера'); return true; }
  if (p === '/tab') { res.writeHead(301, { Location: '/tab/' }); res.end(); return true; }
  // Компьютеры в этой сети, которыми можно управлять (вход на планшете): этот — первым
  if (p === '/tab/pcs') {
    const self = opt.pcSelf ? opt.pcSelf() : { id: '', name: opt.name ? opt.name() : '', on: true };
    Promise.resolve(opt.pcs ? opt.pcs(u.searchParams.get('fresh') === '1') : []).then((l) => {
      const list = (l || []).filter((x) => x && x.id !== self.id).map((x) => ({ id: x.id, name: x.name, busy: !!x.busy }));
      send(res, 200, 'application/json; charset=utf-8', JSON.stringify({ self, list }), { 'Cache-Control': 'no-store' });
    }, () => send(res, 500, 'application/json', '{}'));
    return true;
  }
  if (p === '/tab/ping') {
    send(res, 200, 'application/json; charset=utf-8', JSON.stringify({ app: 'church-presenter', tab: 1, ver: ver(), name: opt.name ? opt.name() : '', on: opt.on ? !!opt.on() : true, https: !!req.socket.encrypted }), { 'Cache-Control': 'no-store' });
    return true;
  }
  let rel = '';
  try { rel = decodeURIComponent(p.slice(5)); } catch { send(res, 400, 'text/plain', ''); return true; }
  if (rel.includes('\0') || rel.includes('\\')) { send(res, 400, 'text/plain', ''); return true; }
  // Окно программы: /tab/ui/…
  if (rel.startsWith('ui/')) {
    const r = rel.slice(3) || 'index.html';
    if (r === '__preload.js') {
      let txt = '';
      try { txt = preloadWrapped(); } catch { send(res, 500, 'text/plain', ''); return true; }
      send(res, 200, TYPES['.js'], req.method === 'HEAD' ? '' : txt, { 'Cache-Control': 'no-cache' });
      return true;
    }
    const abs = path.normalize(path.join(ROOT, r));
    const parts = path.relative(ROOT, abs).split(path.sep);
    const ext = path.extname(abs).toLowerCase();
    if (!abs.startsWith(ROOT + path.sep) || parts.some((x) => x.startsWith('.')) || DENY_DIR.has(parts[0]) || !TYPES[ext] || (ext === '.html' && !(parts.length === 1 && PAGES.has(parts[0])))) {
      send(res, 404, 'text/plain; charset=utf-8', 'нет такого файла');
      return true;
    }
    file(req, res, abs, ext === '.html' ? (t) => page(parts[0], t) : null);
    return true;
  }
  // Само приложение планшета: вход, мост, значок, кэш
  const r = rel || 'index.html';
  const abs = path.normalize(path.join(TAB, r));
  if (!abs.startsWith(TAB + path.sep) || !TYPES[path.extname(abs).toLowerCase()]) { send(res, 404, 'text/plain; charset=utf-8', 'нет такого файла'); return true; }
  file(req, res, abs, r === 'sw.js' ? (t) => t.replace('__VER__', ver()) : r === 'index.html' ? (t) => t.replace(/__VER__/g, ver()) : null);
  return true;
}

module.exports = { setup, route, upgrade, originOk, hostOk, ver, _t: { page, CSP, PC_RE } };
