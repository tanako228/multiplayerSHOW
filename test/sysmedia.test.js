'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { appOf, shape, keepGone, PS } = require('../sysmedia');

test('программа по имени в Windows', () => {
  assert.equal(appOf('Chrome._crx_cinhimbnkkghhklpknlkffjgod').app, 'Chrome');
  assert.deepEqual(appOf('SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify'), { app: 'Spotify', procs: ['spotify'] });
  assert.equal(appOf('Spotify.exe#2').app, 'Spotify');
  assert.deepEqual(appOf('MSEdge').procs, ['msedge']);
  assert.deepEqual(appOf('C:\\Tools\\AIMP.exe'), { app: 'AIMP', procs: ['aimp'] });
  assert.equal(appOf('Foo.Player_8wekyb3d8bbwe!App').app, 'Player');
});

test('снимок: своя музыка не попадает, громкость — своей программы', () => {
  const x = { s: [
    { id: 'org.multiplayershow.app', t: 'своё', play: true },
    { id: 'Chrome', t: 'Песня', by: 'Хор', play: true, d: 200000, at: 5000, rate: 1, can: { next: true } },
    { id: 'Spotify.exe', t: 'Другая', play: false, d: 0, at: 0 },
  ], a: [{ n: 'chrome', v: 40, m: 1, a: 1 }] };
  const r = shape(x, 'org.multiplayershow.app', 1000);
  assert.deepEqual(r.map((s) => s.app), ['Chrome', 'Spotify']);
  assert.deepEqual([r[0].vol, r[0].mute, r[0].d, r[0].t, r[0].at], [0.4, true, 200, 5, 1000]);
  assert.equal(r[1].vol, null);
});

test('песню переключают: программа на миг пропала — плеер остаётся без названия, через 15 с уходит', () => {
  const was = [{ id: 'Chrome', app: 'Chrome', title: 'Песня', artist: 'Хор', album: '', play: true, t: 50, d: 200, at: 0, proc: 'chrome', vol: 0.5 }];
  const g = keepGone([], was, 1000);
  assert.deepEqual([g[0].title, g[0].d, g[0].vol, g[0].gone, g[0].play], ['', 0, 0.5, 1000, true]);
  assert.equal(keepGone([], g, 15000).length, 1);
  assert.equal(keepGone([], g, 17000).length, 0);
  const back = [{ id: 'Chrome', title: 'Новая' }];
  assert.deepEqual(keepGone(back, g, 2000), back);
});

test('помощник помещается в командную строку Windows (32 767 знаков)', () => {
  assert.ok(Buffer.from(PS, 'utf16le').toString('base64').length < 30000);
});
