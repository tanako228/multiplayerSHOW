/* ---------- Режимы «Подготовка» и «Эфир» ----------
   Переключатель в верхней строке появляется, только если включён в «Настройки → Общие» (settings.airModeOn).
   «Эфир» прячет всё, чем можно случайно испортить служение: редакторы, добавление, импорт, правку; Delete и перетаскивание
   не действуют. Показ, Библия, музыка, поиск, «Быстрая правка» и настройки остаются. Режим меняют только вручную.
   Функции, которые меняют библиотеку, сами спрашивают AirMode.deny(); списки слева сначала свёрнуты в точки (fold) — слайдам
   и «Предпросмотру» достаётся вся ширина. Развернули — запомнится отдельно от «Подготовки». */
const AirMode = (() => {
  const root = document.documentElement;
  const on = () => !!settings.airModeOn && !!settings.airMode;
  const EDITORS = ['themes', 'macros', 'scenes', 'audio'];
  // Действия горячих клавиш и поиска, которых в «Эфире» нет
  const BLOCK = new Set(['editor', 'tabThemes', 'tabMacros', 'tabScreens', 'tabAudio', 'addFiles', 'addMenu', 'newSong', 'newPres', 'pasteLook', 'bibleToPl']);
  const say = () => flashStatus('Сейчас режим «Эфир»: правка выключена. Вернуть её — «Подготовка» вверху окна');
  // Пункты меню слайда и списков, которые меняют библиотеку
  const EDIT = /^(Вырезать|Вставить|Дублировать|Объединить|В новую презентацию|Тема|Шаблон темы|Переход и|Привязать макрос|Изменить|Открыть в редакторе|Открыть в аудиоредакторе|Удалить|Убрать|Переименовать|Копия|Копировать (плейлист|библиотеку|оформление)|Цвет|Свой цвет|Иконка|Добавить|Выше|Ниже|＋|Слой:|Макет сцены|Экспорт|Сохранить|Текст песни|Новая|Новый|Очистить)/;
  function menu(e, items) {
    if (!on() || !(e && e.target && e.target.closest && e.target.closest('#sideBox, #contentBox, #svcFeed'))) return items;
    const keep = items.filter((x) => x === '-' || !(EDIT.test((x.label || '').trim())));
    return keep.filter((x, i) => x !== '-' || (i && keep[i - 1] !== '-' && keep.slice(i + 1).some((y) => y !== '-')));
  }
  function apply() {
    const air = on();
    root.classList.toggle('mode-air', air);
    $('modeSeg').hidden = !settings.airModeOn;
    $('modePrep').setAttribute('aria-pressed', String(!air));
    $('modeAir').setAttribute('aria-pressed', String(air));
    $('airModeOn').checked = !!settings.airModeOn;
  }
  function set(v) {
    if (!settings.airModeOn) return;
    settings.airMode = !!v;
    saveSettings();
    if (v && EDITORS.includes(tab)) setTab('service');
    apply();
    if (lib) { renderSide(); layoutPreview(); }
    flashStatus(v ? 'Эфир: правка выключена, показ работает как обычно' : 'Подготовка: доступны все редакторы');
  }
  // Можно ли выполнить действие (renderer.js: клавиши, cmdsearch.js)
  const allow = (id) => { if (!on() || !BLOCK.has(id)) return true; say(); return false; };
  $('modePrep').addEventListener('click', () => set(false));
  $('modeAir').addEventListener('click', () => set(true));
  $('airModeOn').addEventListener('change', () => {
    settings.airModeOn = $('airModeOn').checked;
    if (!settings.airModeOn) settings.airMode = false;
    saveSettings();
    apply();
    if (lib) renderSide();
  });
  // Функция меняет библиотеку, а сейчас «Эфир» — сказать и не делать
  const deny = () => { if (!on()) return false; say(); return true; };
  // Свёрнутые панели слева в «Эфире»: пока не трогали — списки точкой, «Содержание» точкой, если лента и так показывает всё
  const FOLD = { sideFold: 'airSide', contentFold: 'airCont' };
  const fold = (key) => { const v = settings[FOLD[key]]; return typeof v === 'boolean' ? v : key === 'sideFold' || feedAll(); };
  const setFold = (key, v) => { settings[FOLD[key]] = !!v; };
  const inList = (t) => t && t.closest && t.closest('#sideBox, #contentBox, #svcFeed');
  // Перетаскивание слайдов, пунктов и файлов в списки
  document.addEventListener('dragstart', (e) => { if (on() && inList(e.target)) { e.preventDefault(); e.stopPropagation(); say(); } }, true);
  for (const n of ['dragover', 'drop']) document.addEventListener(n, (e) => { if (on() && (inList(e.target) || (e.dataTransfer && [...e.dataTransfer.types].includes('Files') && !e.target.closest('dialog')))) { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'; if (n === 'drop') say(); } }, true);
  // Delete, вырезать, вставить, дублировать
  window.addEventListener('keydown', (e) => {
    if (!on() || document.querySelector('dialog[open]') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable) return;
    if (!['service', 'bible'].includes(tab)) return;
    const del = ['Delete', 'Backspace'].includes(e.key);
    const edit = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && ['KeyX', 'KeyV', 'KeyD'].includes(e.code) && !(tab === 'bible' && e.code === 'KeyD');
    if (del || edit) { e.preventDefault(); e.stopPropagation(); say(); }
  }, true);
  apply();
  return { on, set, allow, deny, menu, apply, fold, setFold };
})();
