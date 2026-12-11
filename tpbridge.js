/* ---------- Мост к Touch Portal (touch-portal.com): программа сама и есть плагин ----------
   Touch Portal на этом компьютере слушает 127.0.0.1:12136; плагин подключается и шлёт строки JSON
   ({type:'pair', id}). Описание плагина (entry.tp, без plugin_start_cmd) пользователь один раз ставит кнопкой
   «Установить плагин» — дальше Touch Portal ждёт, что мы подключимся сами, пока включена галочка.
   Команды идут тем же путём, что устройства /ctl (ctlsrv.call → окно оператора, ctlapi.js: ctlDo), состояние —
   ctlsrv.subscribe. Без Electron — проверяется в Node с поддельным Touch Portal (test/touchportal.test.js). */
'use strict';
const net = require('net');
const D = require('./tpdefs');

const PORT = 12136;
const RETRY_MS = 5000;

let o = {};                // { call(a, x), subscribe(fn) → off, changed(), log() }
let enabled = false;
let sock = null;
let buf = '';
let paired = false;
let status = 'off';        // off | wait (Touch Portal не найден) | pairing | ok | noplugin
let tpVer = '';
let retry = null;
let off = null;            // отписка от состояния
let st = null;             // последнее состояние программы
const sent = new Map();    // id состояния/списка → последнее отправленное (не слать одно и то же)
const timerStates = new Set();
let port = PORT;
let host = '127.0.0.1';

const setStatus = (s) => { if (s !== status) { status = s; if (o.changed) o.changed(); } };
const info = () => ({ on: enabled, status, tp: tpVer });

function setup(x) { o = x || {}; }

function config(c) {
  const want = !!(c && c.on);
  if (c && c.port) port = c.port; // для проверок
  if (c && c.host) host = c.host;
  if (want === enabled) return info();
  enabled = want;
  if (enabled) connect();
  else stop();
  return info();
}

function send(m) {
  if (!sock || sock.destroyed) return;
  try { sock.write(JSON.stringify(m) + '\n'); } catch { /* закрылся */ }
}
function stateUpdate(id, value) {
  const v = String(value == null ? '' : value);
  if (sent.get(id) === v) return;
  sent.set(id, v);
  send({ type: 'stateUpdate', id, value: v });
}
function choiceUpdate(id, list) {
  const j = JSON.stringify(list);
  if (sent.get('c:' + id) === j) return;
  sent.set('c:' + id, j);
  send({ type: 'choiceUpdate', id, value: list });
}

// Состояние программы → состояния, списки, ползунки громкости, таймеры
function push() {
  if (!paired) return;
  for (const x of D.STATES) {
    let v = '';
    try { v = x.get(st); } catch { v = ''; }
    stateUpdate(D.P + 'st.' + x.id, v);
  }
  const l = D.lists(st);
  for (const id of Object.keys(l)) choiceUpdate(id, l[id]);
  // таймер — своё состояние на каждый (появляются в Touch Portal сами: «multiplayerSHOW timers»)
  for (const t of (st && st.timers) || []) {
    const id = D.P + 'timer.' + String(t.id).replace(/[^a-zA-Z0-9_-]/g, '');
    if (!timerStates.has(id)) {
      timerStates.add(id);
      send({ type: 'createState', id, desc: `multiplayerSHOW timer: ${t.name}`, defaultValue: '', parentGroup: 'multiplayerSHOW timers' });
    }
    stateUpdate(id, t.text || '');
  }
  for (const w of ['music', 'video']) {
    const m = st && st[w];
    if (!m) continue;
    const id = `pc_${D.ID}_${D.P}vol|${D.P}vol.which=${w === 'music' ? 'Music' : 'Video on screen'}`;
    if (sent.get(id) === String(m.vol)) continue;
    sent.set(id, String(m.vol));
    send({ type: 'connectorUpdate', connectorId: id, value: Math.max(0, Math.min(100, Math.round(m.vol))) });
  }
}

const dataOf = (arr) => Object.fromEntries((arr || []).map((x) => [x.id, x.value]));

async function run(c) {
  if (!c) return;
  try {
    const r = await o.call(c[0], c[1]);
    if (r && r.err && o.log) o.log(`Touch Portal: ${c[0]} — ${r.err}`);
  } catch (e) { if (o.log) o.log(`Touch Portal: ${c[0]} — ${e.message}`); }
}

let volTimer = null;
let volNext = null;
function onMsg(m) {
  if (!m || typeof m !== 'object') return;
  if (m.type === 'info') {
    paired = true;
    tpVer = String(m.tpVersionString || m.tpVersionCode || '');
    setStatus('ok');
    sent.clear();
    timerStates.clear();
    if (!off && o.subscribe) off = o.subscribe((s) => { st = s; push(); });
    push();
    return;
  }
  if (m.type === 'closePlugin') { drop(); return; }
  if (m.pluginId && m.pluginId !== D.ID) return;
  if (m.type === 'action' || m.type === 'down') {
    const a = D.ACTIONS.find((x) => D.P + x.id === m.actionId);
    if (a) run(a.run(dataOf(m.data)));
  } else if (m.type === 'connectorChange') {
    const c = D.CONNECTORS.find((x) => D.P + x.id === m.connectorId);
    if (!c) return;
    // ползунок шлёт десятки значений в секунду — громкость меняем не чаще 10 раз в секунду, последнее не теряем
    volNext = c.run(dataOf(m.data), m.value);
    if (!volTimer) {
      run(volNext);
      volNext = null;
      volTimer = setTimeout(function tick() { volTimer = null; if (volNext) { run(volNext); volNext = null; volTimer = setTimeout(tick, 100); } }, 100);
    }
  }
}

function connect() {
  clearTimeout(retry);
  retry = null;
  if (!enabled || sock) return;
  paired = false;
  setStatus(status === 'ok' || status === 'off' ? 'wait' : status);
  const s = net.connect({ host, port });
  sock = s;
  buf = '';
  let got = false;
  s.setEncoding('utf8');
  s.on('connect', () => {
    setStatus('pairing');
    send({ type: 'pair', id: D.ID });
  });
  s.on('data', (d) => {
    got = true;
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try { onMsg(JSON.parse(line)); } catch { /* не JSON */ }
    }
    if (buf.length > 1e6) buf = '';
  });
  s.on('error', () => { /* close придёт следом */ });
  s.on('close', () => {
    if (sock !== s) return;
    sock = null;
    const wasPairing = status === 'pairing' && !got;
    paired = false;
    if (off) { off(); off = null; }
    // соединились, но Touch Portal молча закрыл: плагин не установлен (нет entry.tp с нашим id) или выключен
    setStatus(!enabled ? 'off' : wasPairing ? 'noplugin' : 'wait');
    if (enabled) retry = setTimeout(connect, RETRY_MS);
  });
}

function drop() {
  if (sock) { const s = sock; sock = null; try { s.destroy(); } catch { /* */ } }
  paired = false;
  if (off) { off(); off = null; }
  setStatus(enabled ? 'wait' : 'off');
  if (enabled) { clearTimeout(retry); retry = setTimeout(connect, RETRY_MS); }
}

function stop() {
  enabled = false;
  clearTimeout(retry);
  retry = null;
  if (sock) { const s = sock; sock = null; try { s.destroy(); } catch { /* */ } }
  paired = false;
  if (off) { off(); off = null; }
  setStatus('off');
}

module.exports = { setup, config, info, stop, _t: { onMsg, push } };
