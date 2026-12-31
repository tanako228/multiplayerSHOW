// Звук трансляций: что уходит помощнику, значения из настроек, код громкости из sysmedia.js на месте
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const snd = require('../castsound');

test('громкость — только подключённым и только если выбрана', () => {
  const w = { airplay: { vol: 0.4, mute: true }, miracast: { vol: 1, mute: false } };
  assert.deepEqual(snd.lines(w, { airplay: true, miracast: false }), ['uxplay-windows 40 1', 'uxplay 40 1']);
  assert.deepEqual(snd.lines(w, { airplay: false, miracast: true }), ['mps-miracast 100 0', 'receiver 100 0']);
  assert.deepEqual(snd.lines({ airplay: null, miracast: null }, { airplay: true, miracast: true }), []);
});
test('странные значения из настроек', () => {
  assert.deepEqual(snd.clean({}), { vol: 1, mute: false });
  assert.deepEqual(snd.clean({ vol: 7, mute: 1 }), { vol: 1, mute: true });
  assert.deepEqual(snd.clean({ vol: 'x' }), { vol: 1, mute: false });
  assert.deepEqual(snd.clean({ vol: 0 }), { vol: 0, mute: false });
});
test('помощник: разбор без ошибок', { skip: process.platform !== 'win32' }, () => {
  assert.match(snd.SCRIPT, /class MpsMix/);
  const o = execFileSync('powershell.exe', ['-NoProfile', '-Command', '$e=$null;[void][System.Management.Automation.Language.Parser]::ParseInput([Console]::In.ReadToEnd(),[ref]$null,[ref]$e);$e.Count'], { input: snd.SCRIPT });
  assert.equal(String(o).trim(), '0');
});
