/* ---------- Пульт кнопок для планшета и телефона: страница /deck/ ----------
   Свой Stream Deck в браузере: http://<адрес ПК>:8090/deck/#k=<ключ> (QR — Настройки → Внешние устройства).
   Здесь только файлы страницы (deck/, значки программы) — без данных. Раскладка, состояние и нажатия идут по
   WebSocket /ctl/ws с тем же ключом и теми же правилами доступа из сети, что у остальных устройств (ctlsrv.js).
   Модуль без Electron — проверяется в Node (test/deck.test.js). */
'use strict';
const fs = require('fs');
const path = require('path');
const net = require('net');

const DIR = path.join(__dirname, 'deck');
const LIB = { 'lib/icons.js': 'icons.js', 'lib/iconlib.js': 'iconlib.js', 'lib/icon-256.png': 'brand/icon-256.png', 'lib/icon-512.png': 'brand/icon-512.png' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws: wss:; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

let opt = {}; // { hostOk(req), on(), ver }
const setup = (o) => { opt = o || {}; };
function hostOk(req) {
  if (opt.hostOk) return !!opt.hostOk(req);
  const h = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return net.isIP(h) > 0 || h === 'localhost';
}
function send(res, code, type, body, extra) {
  res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...(extra || {}) });
  res.end(body);
}

function route(req, res, u) {
  const p = u.pathname;
  if (p !== '/deck' && !p.startsWith('/deck/')) return false;
  const txt = (code, s) => { send(res, code, 'text/plain; charset=utf-8', s); return true; };
  if (req.method !== 'GET' && req.method !== 'HEAD') return txt(405, '');
  if (!hostOk(req)) return txt(403, 'адрес не этого компьютера');
  if (p === '/deck') { res.writeHead(301, { Location: '/deck/' }); res.end(); return true; }
  const rel = p.slice(6) || 'index.html';
  const own = /^[\w-]+\.(html|js|css|webmanifest)$/.test(rel) ? path.join(DIR, rel) : '';
  const abs = Object.prototype.hasOwnProperty.call(LIB, rel) ? path.join(__dirname, LIB[rel]) : own;
  if (!abs) return txt(404, 'нет такого файла');
  fs.stat(abs, (err, st) => {
    if (err || !st.isFile()) return txt(404, 'нет такого файла');
    const head = { 'Cache-Control': 'no-cache', ETag: `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`, 'Content-Security-Policy': CSP };
    if (req.headers['if-none-match'] === head.ETag) { res.writeHead(304, head); res.end(); return; }
    fs.readFile(abs, (e2, buf) => (e2 ? txt(500, '') : send(res, 200, TYPES[path.extname(abs)] || 'application/octet-stream', req.method === 'HEAD' ? '' : buf, head)));
  });
  return true;
}
module.exports = { setup, route };
