// Картинка из браузера и Telegram (webtake.js): вид по содержимому, адреса, страница вместо картинки, временные файлы
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { take, sniff, webUrl, pageMedia } = require('../webtake.js');

const GIF = Buffer.from('R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=', 'base64');
const PNG = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(20)]);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mps-web-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const site = { 'https://a.ee/x': ['image/gif', GIF], 'https://a.ee/page': ['text/html; charset=utf-8', Buffer.from('<meta property="og:image" content="/still.png"><meta content="https://a.ee/x?b=1&amp;f=.gif" property="og:image:url">')], 'https://a.ee/x?b=1&f=.gif': ['image/gif', GIF], 'https://a.ee/still.png': ['image/png', PNG] };
const fetch = async (u) => { const x = site[u]; return x ? new Response(x[1], { headers: { 'content-type': x[0] } }) : new Response('нет', { status: 404 }); };
const o = { dir: path.join(dir, 'out'), fetch };

test('вид файла — по содержимому', () => {
  assert.deepEqual([sniff(GIF), sniff(PNG), sniff(Buffer.from('<html>')), sniff(Buffer.from('<?xml version="1.0"?><svg xmlns="x"/>'))], ['gif', 'png', '', 'svg']);
});
test('адреса: только интернет', () => {
  assert.ok(webUrl('https://media.tenor.com/a.gif'));
  for (const u of ['http://localhost/a.gif', 'http://127.0.0.1/a', 'http://192.168.1.1/a', 'http://172.20.0.1/', 'file:///C:/a.png', 'http://router/a', 'http://[::1]/', 'http://u:p@a.ee/']) assert.equal(webUrl(u), '', u);
});
test('гифка по адресу, страница с гифкой, запасной вариант', async () => {
  const a = await take([{ url: 'https://a.ee/x' }], o);
  assert.match(a.path, /\.gif$/);
  assert.deepEqual(fs.readFileSync(a.path), GIF);
  assert.match((await take([{ url: 'https://a.ee/page' }], o)).path, /\.png$|\.gif$/);
  assert.match((await take([{ url: 'https://a.ee/404' }, { bytes: PNG, name: 'снимок.png' }], o)).path, /снимок-[\da-f]{8}\.png$/);
  assert.deepEqual(await take([{ url: 'https://a.ee/404' }], o), { error: 'none' });
  assert.deepEqual(pageMedia('<meta property="og:image" content="/a.png"><meta property="og:image" content="/b.gif">', 'https://a.ee/p'), ['https://a.ee/b.gif', 'https://a.ee/a.png']);
});
test('временный файл копируется, обычный — на месте, TGS — с объяснением', async () => {
  const f = path.join(dir, 'стикер.gif');
  fs.writeFileSync(f, GIF);
  const t = await take([{ path: f }], o);
  assert.ok(t.path !== f && fs.existsSync(t.path));
  assert.equal((await take([{ path: __filename }], { ...o })).path, __filename);
  assert.deepEqual(await take([{ path: path.join(dir, 'a.tgs') }], o), { error: 'tgs' });
});
