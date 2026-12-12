// Тесты «Библии по голосу» (voiceparse.js): разбор мест Писания, склейка фраз, два контекста.
// Главный тест — расшифровка настоящей проповеди (Нав 3, час записи) той же моделью Vosk small-ru, что в программе:
// fixtures/sermon-*.txt, строка = окончательная фраза распознавания: [начало] или [начало-конец] текст.
// Новые записи: расшифровать тем же Vosk, положить в fixtures и добавить тест с ожидаемыми местами.
// Запуск: node --test test/   (или npm test)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const V = require('../voiceparse.js');

const NAMES = { 1: 'Быт', 2: 'Исх', 6: 'Нав', 16: 'Неем', 17: 'Есф', 19: 'Пс', 20: 'Притч', 40: 'Мф', 41: 'Мк', 42: 'Лк', 43: 'Ин', 45: 'Рим', 58: 'Евр' };
// Место как строка: «Нав 3:1–6», «Лк 18» (bi = canon − 1, как в синодальном переводе)
const ref = (r) => {
  const canon = r.canon != null ? r.canon : r.bi + 1;
  return `${NAMES[canon] || '#' + canon} ${r.ch}` + (r.v1 ? `:${r.v1}${r.v2 > r.v1 ? '–' + r.v2 : ''}` : '');
};

// Как обработчик в voice.js: фраза → находки → память о месте (только окончательная фраза и не «или»)
function session() {
  let now = 0;
  V.setClock(() => now);
  V.vcCtxReset();
  return {
    at(t) { now = t; },
    hear(text, final = true) {
      const found = V.vcHear(text, final);
      if (final) for (const r of found) {
        if (r.alt) continue;
        const bi = r.bi != null ? r.bi : r.canon - 1;
        V.vcCtxSet(bi, r.ch - 1, r.v1 ? r.v2 : 0, r.ctx ? 'ctx' : r.v1 ? 'voice' : 'whole', r.canon != null ? r.canon : bi + 1);
      }
      return found.map((r) => (r.alt ? 'или ' : '') + ref(r));
    },
  };
}

/* ----- Отдельные способы называть место ----- */

test('книга, глава порядковым, «стихи с первого по шестой»', () => {
  const s = session();
  assert.deepEqual(s.hear('и так книга иисуса навина третья глава стихи с первого по шестой'), ['Нав 3:1–6']);
});

test('книга + два простых числа: «Иисуса Навина три шесть», «псалом семнадцать тридцать»', () => {
  const s = session();
  assert.deepEqual(s.hear('шестой стих иисуса навина три шесть'), ['Нав 3:6']);
  assert.deepEqual(s.hear('давид скажет псалом семнадцать тридцать с тобой'), ['Пс 17:30']);
});

test('книга родительным без «Евангелие от»: «в Луки восемнадцатой главе, Марка десятой главе»', () => {
  const s = session();
  assert.deepEqual(s.hear('звучал в луки восемнадцатой главе марка десятой главе господи кто же может спастись'), ['Лк 18', 'Мк 10']);
});

test('третье число — конец диапазона: «Исход 19 глава 10 13», «Иоанна 3 16 17»', () => {
  const s = session();
  assert.deepEqual(s.hear('книга исход девятнадцатая глава десять тринадцать'), ['Исх 19:10–13']);
  assert.deepEqual(s.hear('иоанна три шестнадцать семнадцать'), ['Ин 3:16–17']);
});

test('как Vosk слышит названия: «исуса наверное», «не имя», «и сфере», «евреем», «стихам»', () => {
  const s = session();
  assert.deepEqual(s.hear('мы разбирали вторую главу вторая глава книги исуса наверное'), ['Нав 2']);
  assert.deepEqual(s.hear('помните не имя первая глава'), ['Неем 1']);
  assert.deepEqual(s.hear('вспомните и сфере четвертая глава'), ['Есф 4']);
  assert.deepEqual(s.hear('послание евреем одиннадцатая глава'), ['Евр 11']);
  assert.deepEqual(s.hear('исход девятнадцатая глава десятого стихам и сказал господь'), ['Исх 19:10']);
});

test('склейка: место разорвано паузой между фразами', () => {
  const s = session();
  s.at(0);
  assert.deepEqual(s.hear('давайте посмотрим сегодня третью главу'), []);
  s.at(3000);
  assert.deepEqual(s.hear('книги иисуса навина мы посмотрим сколько успеем'), ['Нав 3']);
  // уже найденное в прошлой фразе второй раз не выдаётся
  s.at(5000);
  assert.deepEqual(s.hear('это тоже очень яркая глава'), []);
});

test('склейка не срабатывает после долгой паузы', () => {
  const s = session();
  s.at(0);
  s.hear('давайте посмотрим сегодня третью главу');
  s.at(20000);
  assert.deepEqual(s.hear('книги иисуса навина'), []);
});

test('одни числа сразу после названной главы — стихи', () => {
  const s = session();
  s.at(0);
  assert.deepEqual(s.hear('книга исход девятнадцатая глава'), ['Исх 19']);
  s.at(30000); // пауза больше склейки, но глава названа меньше минуты назад
  assert.deepEqual(s.hear('с десятого по тринадцатый'), ['Исх 19:10–13']);
});

/* ----- Два контекста ----- */

test('стих без книги: основное место первым, упомянутое мимоходом — «или»', () => {
  const s = session();
  s.at(0);
  s.hear('книга иисуса навина третья глава стихи с первого по шестой');
  s.at(60000);
  s.hear('пятнадцатый стих');
  s.at(120000);
  s.hear('в луки восемнадцатой главе марка десятой главе');
  s.at(120000 + 4 * 60000); // через 4 минуты
  assert.deepEqual(s.hear('надзиратели обходят народ второй стих'), ['Нав 3:2', 'или Мк 10:2', 'или Лк 18:2']);
});

test('стих сразу после другой главы: свежее упоминание первым, основное — «или»', () => {
  const s = session();
  s.at(0);
  s.hear('книга иисуса навина третья глава стихи с первого по шестой');
  s.at(60000);
  s.hear('книга исход девятнадцатая глава');
  s.at(80000);
  assert.deepEqual(s.hear('десятый стих'), ['Исх 19:10', 'или Нав 3:10']);
});

test('«в первых стихах третьей главы» о той же главе — без лишней карточки', () => {
  const s = session();
  s.at(0);
  s.hear('книга иисуса навина третья глава стихи с первого по шестой');
  s.at(60000);
  assert.deepEqual(s.hear('в этих первых стихах третьей главы бог приготовил'), []);
});

test('«следующий стих» — по обоим местам', () => {
  const s = session();
  s.at(0);
  s.hear('иоанна три шестнадцать');
  s.at(10000);
  assert.deepEqual(s.hear('следующий стих'), ['Ин 3:17']);
});

/* ----- Целая проповедь ----- */

// Прогон расшифровки: частичный текст — сразу после начала фразы, окончательный — в её конце
// (нет времени конца — за секунду до следующей фразы). → { 'мм:сс': ['Нав 3:2', 'или Мк 10:2', …] }
function runSermon(file) {
  const ms = (m, sec) => (Number(m) * 60 + Number(sec)) * 1000;
  const lines = fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8').split(/\r?\n/)
    .map((l) => l.match(/^\[(\d+):(\d+)(?:-(\d+):(\d+))?\]\s*(.*)$/)).filter(Boolean)
    .map((m) => ({ t: ms(m[1], m[2]), end: m[3] ? ms(m[3], m[4]) : 0, text: m[5], stamp: `${m[1]}:${m[2]}` }));
  const s = session();
  const got = {};
  lines.forEach((l, i) => {
    s.at(l.t + 500);
    const part = s.hear(l.text, false);
    const next = lines[i + 1];
    s.at(l.end ? l.end + 500 : next && next.t - l.t < 60000 ? next.t - 1000 : l.t + 5000);
    const r = [...new Set([...part, ...s.hear(l.text)])];
    if (r.length) got[l.stamp] = r;
  });
  if (process.env.VC_DUMP) console.log(file, got);
  return got;
}
const expectAll = (got, want) => {
  for (const [at, refs] of Object.entries(want)) {
    for (const r of refs) assert.ok((got[at] || []).includes(r), `${at}: ждали ${r}, нашлось ${JSON.stringify(got[at] || [])}`);
  }
};

test('проповедь (Нав 3, расшифровка Vosk): все места найдены, Марк не подменяет Навина', () => {
  const got = runSermon('sermon-nav3-vosk.txt');
  expectAll(got, {
    '24:28': ['Нав 2'],                 // «вторая глава книги исуса наверное»
    '29:43': ['Нав 3:1–6'],
    '33:55': ['Нав 3:1'],
    '34:04': ['Нав 3:2'],
    '34:32': ['Нав 3:15'],
    '37:34': ['Неем 1'],                // «помните не имя» | «первая глава»
    '38:27': ['Пс 17:30'],
    '39:12': ['Нав 7'],
    '41:29': ['Лк 18', 'Мк 10'],
    '49:09': ['Исх 19'],
    '49:12': ['Исх 19:10–13'],          // «десять тринадцати»
    '49:17': ['Исх 19:10'],
    '51:31': ['Нав 3:6'],
  });
  // «третью главу» | «книги Иисуса Навина» — по контексту в первой фразе или склейкой во второй, один раз
  assert.equal([...(got['29:03'] || []), ...(got['29:06'] || [])].filter((r) => r === 'Нав 3').length, 1);
  // Стих без книги после «Марка десятой главы» (через 4 минуты) — первым Навин
  assert.equal(got['45:13'] && got['45:13'][0], 'Нав 3:2');
  assert.equal(got['48:35'] && got['48:35'][0], 'Нав 3:5');
  // Неемия не превращается в «Нав 1» первым вариантом
  assert.notEqual(got['37:34'][0], 'Нав 1');
});

test('проповедь (Лк 23, расшифровка Vosk): «руки»/«голова», «ивана», стих перед «от Иоанна», диапазоны', () => {
  const got = runSermon('sermon-lk23-vosk.txt');
  expectAll(got, {
    '00:29': ['Мф 27:22'],              // «в матвея двадцать семь двадцать два»
    '00:49': ['Лк 23'],
    '01:22': ['Лк 23'],                 // «откроем руки двадцать третья голова»
    '01:26': ['Лк 23:1–26'],            // «с первого стиха по двадцать шестой»
    '05:37': ['Лк 23:7'],               // «седьмого стиха»
    '13:41': ['Притч 29:1'],
    '17:10': ['Ин 19:6'],               // «ивана девятнадцать шесть»
    '19:49': ['Лк 23:16'],
    '25:48': ['Лк 23:2', 'или Лк 23:4'], // «с второго стиха … четвёртый стих»
    '28:00': ['Ин 19:16'],              // «шестнадцать стихи … евангелии от Иоанна» — глава из памяти
    '33:04': ['Лк 11:23'],
    '36:27': ['Мк 15:21', 'Мк 15:1–21'], // «… с первого по двадцать первого»
    '37:06': ['Рим 16:13'],
    '40:24': ['Лк 9:23'],               // «рука девять двадцать три»
    '42:27': ['Лк 14'],
    '42:31': ['Лк 14:25'],
  });
  // Цитата с полным местом (Лк 11:23) не перебивает основной текст; открытая глава (Лк 14) — перебивает
  assert.equal(got['33:46'][0], 'Лк 23:26');
  assert.equal(got['44:06'][0], 'Лк 14:34');
  // «умыть руки», «Иван Креститель» — не места
  assert.equal(got['24:26'], undefined);
});

test('обороты из той же записи: «первые двенадцать стихов», «при девятая глава»', () => {
  const s = session();
  assert.deepEqual(s.hear('главу из евангелия от марка двенадцатую голову мы прочитать первой двенадцать стихов'), ['Мк 12', 'Мк 12:1–12']);
  s.at(60000);
  assert.deepEqual(s.hear('при девятая глава с первого по шестой стих'), ['Притч 9:1–6']);
  assert.deepEqual(s.hear('вот руки это трюк иван креститель при первом случае'), []);
});

/* ----- Другие языки: пакет языка (voicepack.js) с новыми полями from / first / heard ----- */

// voiceparse.js + voicepack.js в одной песочнице, как в окне программы; settings.voicePacks — заданные пакеты
function packSandbox(packs) {
  const vm = require('vm');
  const el = () => ({ style: {}, append() {}, setAttribute() {} }); // стили окна «Языки» вставляются при загрузке — здесь некуда
  const document = { head: el(), body: el(), createElement: el, getElementById: () => null };
  const ctx = vm.createContext({ settings: { voicePacks: packs }, setInterval: () => 0, console, document, newId: () => 'test' });
  for (const f of ['voiceparse.js', 'voicepack.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
  vm.runInContext('globalThis.__now = 0; vcClock = () => globalThis.__now;', ctx);
  return {
    clean: (o) => ctx.vpClean(o),
    at(t) { ctx.__now = t; },
    hear(text, final = true) {
      const found = ctx.vcHear(text, final);
      if (final) for (const r of found) {
        if (r.alt) continue;
        const bi = r.bi != null ? r.bi : r.canon - 1;
        ctx.vcCtxSet(bi, r.ch - 1, r.v1 ? r.v2 : 0, r.ctx ? 'ctx' : r.v1 ? 'voice' : 'whole', r.canon != null ? r.canon : bi + 1);
      }
      return [...found].map((r) => (r.alt ? 'или ' : '') + ref(r)); // массив этой песочницы, не vm
    },
  };
}
// Небольшой эстонский пакет — как его выдаст ИИ по заданию prompts/PROMPT-LANGUAGE-PACK.md
const ET = {
  format: 'mpshow-voice-pack', version: 1, name: 'Eesti (test)', lang: 'et',
  chapter: ['peatükk', 'peatüki', 'peatükis', 'peatükki'], verse: ['salm', 'salmi', 'salmist', 'salmis'],
  range: ['kuni'], filler: ['ja'], prefix: ['evangeeliumis', 'evangeeliumist', 'raamatust'], bookWords: ['raamat'],
  numberJoin: [], same: ['samas'], next: ['järgmine'], from: ['alates'], first: ['esimesed'],
  heard: { chapter: ['pea'], verse: ['salv'] },
  numbers: { üks: 1, kaks: 2, kolm: 3, neli: 4, viis: 5, kuus: 6, seitse: 7, kaheksa: 8, üheksa: 9, kümme: 10,
    kaksteist: 12, kuusteist: 16, üheksateist: 19, kakskümmend: 20, kolmkümmend: 30 },
  ordinals: { esimene: 1, esimesest: 1, teine: 2, kolmas: 3, kuues: 6, kuuendani: 6, kümnes: 10, kuueteistkümnes: 16, üheksateistkümnes: 19 },
  books: [
    { canon: 41, names: ['markuse'] },
    { canon: 42, names: ['luuka'], heard: ['luua'] },
    { canon: 43, names: ['johannese'], heard: ['johanna se'] },
  ],
};

test('пакет языка: поля from / first / heard сохраняются при загрузке', () => {
  const s = packSandbox([]);
  const { p } = s.clean(ET);
  assert.deepEqual([...p.from], ['alates']);
  assert.deepEqual([...p.first], ['esimesed']);
  assert.deepEqual(JSON.parse(JSON.stringify(p.heard)), { chapter: ['pea'], verse: ['salv'] });
  assert.deepEqual([...p.books.find((b) => b.canon === 42).heard], ['luua']);
  assert.equal(p.books.find((b) => b.canon === 41).heard, undefined);
});

test('пакет языка: искажённое название книги — только перед числом, искажённая «глава»', () => {
  const s = packSandbox([ET]);
  assert.deepEqual(s.hear('luuka kakskümmend kolm'), ['Лк 23']);
  assert.deepEqual(s.hear('luua kakskümmend kolm pea'), ['Лк 23']);
  assert.deepEqual(s.hear('ma tahan luua midagi uut'), []);
  assert.deepEqual(s.hear('johanna se üheksateist kuus'), ['Ин 19:6']);
});

test('пакет языка: «alates … kuni» и «esimesed N salmi» в той же фразе', () => {
  const s = packSandbox([ET]);
  assert.deepEqual(s.hear('luuka kakskümmend kolm alates esimesest salmist kuni kuuendani'), ['Лк 23', 'Лк 23:1–6']);
  assert.deepEqual(s.hear('markuse kaksteist peatükk esimesed kaksteist salmi'), ['Мк 12', 'Мк 12:1–12']);
});

test('пакет языка: склейка, два контекста, стих перед книгой — как в русском', () => {
  const s = packSandbox([ET]);
  s.at(0);
  assert.deepEqual(s.hear('vaatame kahekümne kolmandat peatükki'), []);
  s.at(2000);
  assert.deepEqual(s.hear('luuka kakskümmend kolm alates esimesest salmist kuni kuuendani'), ['Лк 23', 'Лк 23:1–6']);
  s.at(60000);
  s.hear('johannese üheksateist kuus');
  s.at(120000);
  assert.deepEqual(s.hear('markuse kümnes peatükk'), ['Мк 10']);
  s.at(120000 + 4 * 60000); // через 4 минуты: открытая глава Марка уже не первая
  assert.deepEqual(s.hear('teine salm'), ['Лк 23:2', 'или Мк 10:2']);
  s.at(420000);
  assert.deepEqual(s.hear('kuueteistkümnes salm johannese evangeeliumis'), ['Ин 19:16']);
});
