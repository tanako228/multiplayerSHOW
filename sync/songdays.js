/* История песен (lib.songHist, songhist.js): { id песни: { n: название, d: ['2026-12-28', …] } }.
   При обмене с облаком и восстановлении из копии дни объединяются: отметки не теряются, если песню пели
   с двух компьютеров или копия старая. Удаления истории нет — пришедшее «удалено» её не стирает. */
'use strict';
const isDict = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const days = (h) => (isDict(h) && Array.isArray(h.d) ? h.d.filter((x) => typeof x === 'string') : []);

// Одна песня: свои дни + пришедшие; название — пришедшее, если есть
function joinSong(mine, other) {
  if (!isDict(other)) return mine;
  if (!isDict(mine)) return other;
  return { ...mine, ...other, n: other.n || mine.n || '', d: [...new Set([...days(mine), ...days(other)])].sort() };
}
// Вся история
function joinHist(mine, other) {
  const out = { ...(isDict(mine) ? mine : {}) };
  for (const [id, h] of Object.entries(isDict(other) ? other : {})) out[id] = joinSong(out[id], h);
  return out;
}
module.exports = { joinSong, joinHist };
