/* ---------- Защита копий от внезапно опустевшей библиотеки ----------
   Автосохранение (main.js: repoWrite) и облако (core.js) повторяют удаления программы. Если библиотека пропала целиком или
   больше чем наполовину, это скорее сбой, чем правка: сами копию не трогаем, решает человек (tools.js, cloud.js). */
'use strict';
const count = (items) => (items && typeof items === 'object' ? Object.keys(items).length : 0);
// was — сколько песен и презентаций в копии, now — сколько из них осталось в программе
const shrunk = (was, now) => (was >= 5 && now === 0) || (was >= 20 && now < was / 2);
module.exports = { count, shrunk };
