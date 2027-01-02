/* ---------- Мониторы этого компьютера (часть 'monitors' — облако и резервная копия) ----------
   Куда выводят экраны и сцены (выходы: монитор, окно, NDI) и включены ли они — своё у каждого компьютера.
   В library.json это лежит внутри самих экранов и сцен, поэтому для облака и копии записи делятся:
     вид экрана или сцены (размер, макет, тема…) — часть 'screens'; PC_FIELDS — часть 'monitors'.
   Монитор зала, его разрешение и рабочее поле Редактора сцен (scfield.js) — настройки PC_SET.
   Вид пришёл без части 'monitors' — выходы остаются здешние (keepPc); нового экрана здесь не было — он без выходов и выключен. */
'use strict';
const PC_FIELDS = { screens: ['outputs', 'enabled'], scenes: ['outputs', 'on'] };
const PC_SET = ['outDisplay', 'outDisplayKey', 'outAutoOn', 'res', 'resW', 'resH', 'outFit', 'scField'];

const isRec = (k, x) => !!PC_FIELDS[k] && !!x && typeof x === 'object' && !Array.isArray(x);
// Вид — без того, что привязано к компьютеру
function stripPc(k, x) {
  if (!isRec(k, x)) return x;
  const o = { ...x };
  for (const f of PC_FIELDS[k]) delete o[f];
  return o;
}
// Только то, что привязано к компьютеру
function pickPc(k, x) {
  const o = {};
  if (isRec(k, x)) for (const f of PC_FIELDS[k]) if (x[f] !== undefined) o[f] = x[f];
  return o;
}
// Пришедший вид + здешние выходы (cur — эта же запись здесь, может не быть)
const keepPc = (k, x, cur) => (isRec(k, x) ? { ...stripPc(k, x), outputs: [], [PC_FIELDS[k][1]]: false, ...pickPc(k, cur) } : x);

module.exports = { PC_FIELDS, PC_SET, stripPc, pickPc, keepPc };
