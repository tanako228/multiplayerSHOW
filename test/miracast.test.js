// Свой приёмник Miracast: строки обмена, перезапуск после падения, отказ, готовый exe собран из нынешнего исходника
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mc = require('../miracast');

const skip = process.platform !== 'win32';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function rig(opt = {}) {
  const procs = [], seen = [];
  const r = mc.create((w) => seen.push(w), { exists: () => true, spawnFn: () => {
    const p = new EventEmitter();
    p.stdin = new PassThrough(); p.stdout = new PassThrough();
    p.kill = () => { p.killed = true; setImmediate(() => p.emit('exit', 1)); };
    procs.push(p);
    return p;
  }, ...opt });
  return { r, procs, seen };
}

test('строки приёмника', () => {
  assert.deepEqual(mc.parse('ready 123 1920 1080'), { t: 'ready', hwnd: 123, w: 1920, h: 1080 });
  assert.deepEqual(mc.parse('on Xiaomi Pad 6'), { t: 'on', v: 'Xiaomi Pad 6' });
  assert.equal(mc.parse('ready'), null);
  assert.equal(mc.parse(''), null);
});
test('подключился, обрыв, снова подключился: окно то же, имя кириллицей по кускам', { skip }, async () => {
  const { r, procs, seen } = rig();
  const ok = r.start();
  const out = procs[0].stdout;
  out.write('wait Зал\n');
  assert.equal(await ok, true);
  const b = Buffer.from('on Телефон\nready 77 1920 1080\n');
  out.write(b.subarray(0, 4)); out.write(b.subarray(4));
  await wait(10);
  assert.equal(r.st.name, 'Телефон');
  assert.equal(r.st.hwnd, 77);
  out.write('off\n'); await wait(10);
  assert.equal(r.st.on, false);
  assert.equal(r.st.hwnd, 77); // последний кадр ещё держится
  out.write('on Телефон\nready 77 1280 720\n'); await wait(10);
  assert.equal(r.st.on, true);
  out.write('off\nhidden\n'); await wait(10);
  assert.equal(r.st.hwnd, 0);
  assert.deepEqual(seen, ['wait', 'on', 'ready', 'off', 'on', 'size', 'off', 'hidden']);
  r.stop();
  assert.equal(r.active(), false);
});
test('упал — запускается снова; выключили — нет', { skip }, async () => {
  const { r, procs } = rig();
  const ok = r.start();
  procs[0].stdout.write('wait A\n'); await ok;
  procs[0].emit('exit', 1);
  await wait(1100);
  assert.equal(procs.length, 2);
  r.stop();
  procs[1].emit('exit', 0);
  await wait(1100);
  assert.equal(procs.length, 2);
});
test('замолчал — перезапуск', { skip }, async () => {
  const { r, procs } = rig({ silent: 100 });
  const ok = r.start();
  procs[0].stdout.write('wait A\n'); await ok;
  await wait(1500);
  assert.equal(procs[0].killed, true);
  assert.ok(procs.length >= 2);
  r.stop();
});
test('отказ Windows — false и причина, без перезапусков', { skip }, async () => {
  const { r, procs } = rig();
  const ok = r.start();
  procs[0].stdout.write('fail MiracastNotSupported\n');
  assert.equal(await ok, false);
  procs[0].emit('exit', 3);
  await wait(1100);
  assert.equal(procs.length, 1);
  assert.equal(r.st.error, 'MiracastNotSupported');
});
test('mps-miracast.exe собран из нынешнего receiver.cs', () => {
  const root = path.join(__dirname, '..');
  const src = fs.readFileSync(path.join(root, 'miracast-src', 'receiver.cs'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(crypto.createHash('sha256').update(src).digest('hex'), fs.readFileSync(path.join(root, 'miracast', 'source.sha256'), 'utf8').trim(), 'запустите miracast-src\\build.cmd');
  assert.ok(fs.statSync(path.join(root, 'miracast', 'mps-miracast.exe')).size > 5000);
});
