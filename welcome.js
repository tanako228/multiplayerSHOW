/* ---------- Знакомство с программой: приветствие, пошаговое обучение и «Гид» (F1) ----------
   Welcome — окно приветствия при первом запуске (FIRST_RUN из renderer.js; показано — localStorage 'cp.welcome'):
     язык, оформление, «Начать обучение» или «Пропустить». Снова — «Настройки → Знакомство».
   Tour — пошаговое обучение: подсветка части окна (.tour-hole) и карточка .ui-pop с текстом, ← → Enter, Esc — выйти.
     Шаги — TOUR_STEPS; шаг, чей элемент сейчас не виден, пропускается.
   Guide — «Гид»: F1 включает и выключает (действие 'guide' в ACTIONS, renderer.js; в открытом окне — здесь же).
     Мышь на любом элементе → рамка вокруг него и карточка: что это, как пользоваться (с анимацией жеста), где это.
     Тексты — GUIDE_HELP (свои для главного), иначе из title/aria-label элемента и его вида (кнопка, поле, ползунок…).
     Пока Гид включён, щелчки работают как обычно (можно открывать окна и смотреть дальше), Esc — выключить Гид.
   Вид — только переменные темы и .ui-pop (стили — блок «Знакомство с программой» в index.html).
   Тексты — по-русски, переводы — lang.js. */

/* ===== Общие помощники ===== */
const WcUtil = (() => {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tr = (s) => (typeof I18n !== 'undefined' ? I18n.t(s) : s);
  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    if (r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  // Над открытыми <dialog> — только верхний слой: popover, переоткрытый последним
  const toTop = (el) => {
    if (!el.showPopover) return;
    try { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); } catch { /* не страшно */ }
  };
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  return { esc, tr, visible, toTop, reduced };
})();

/* ===== Пошаговое обучение ===== */
const TOUR_STEPS = [
  { sel: '.tabs-side:not(.end)', t: 'Разделы программы', d: 'Здесь переключаются разделы: «Экран» — песни, презентации и файлы, «Библия», «Музыка», «Карты» и «Редактор» тем, сцен и макросов.' },
  { sel: '#sideBox', t: 'Плейлисты и библиотеки', d: 'Библиотеки хранят всё, что у вас есть: песни, презентации, файлы. Плейлист — порядок служения на сегодня. Перетаскивайте пункты из библиотеки в плейлист.' },
  { sel: '#contentBox', t: 'Содержание', d: 'Пункты открытого плейлиста или библиотеки. Щёлкните пункт — его слайды появятся в ленте.' },
  { sel: '#svcPane', t: 'Лента слайдов', d: 'Щелчок по слайду — и он на экране в зале. Стрелки ← → и пробел листают дальше, правая кнопка мыши — меню слайда.' },
  { sel: '#previewWrap', t: 'Предпросмотр', d: 'Здесь видно то, что сейчас видят люди в зале. Потяните полоску под ним — он станет больше или меньше.' },
  { sel: '#outToggle', t: 'Вывод в зал', d: 'Включает картинку на мониторе или проекторе зала (F9). Пока вывод выключен, можно спокойно готовиться — люди ничего не увидят.' },
  { sel: '#layersBox', t: 'Слои', d: 'Что сейчас на экранах: фон, презентация, медиа, плашки. У каждого слоя свой крестик, клавиша Esc очищает всё сразу.' },
  { sel: '#addMenu', t: 'Добавить', d: 'Новая песня, импорт песен, фото и видео, камеры и другие источники, новая библиотека — всё через этот плюс.' },
  { sel: '#quickBtn', t: 'Поиск', d: 'Ctrl+F: место Писания, слова из Библии, песня по названию, номеру или словам, файл, функция. Напишите «Ин 3:16» и нажмите Enter — откроется «Библия».' },
  { sel: '#tabBible', t: 'Библия', d: 'Введите место — например, «Ин 3:16» — и нажмите Enter или ищите по словам. На экран можно вывести сразу несколько переводов.' },
  { sel: '#poolToggle', t: 'Медиапул', d: 'Фото и видео из ваших папок всегда под рукой: щёлкните файл — и он на экране, или перетащите его в плейлист (F8).' },
  { sel: '#teamOpen', t: 'Группа', d: 'Приложение для телефонов музыкантов и певцов: тексты, аккорды и ноты листаются вместе со слайдами.' },
  { sel: '#openSettings', t: 'Настройки', d: 'Мониторы и вывод, звук, горячие клавиши, оформление и язык. Здесь же можно снова пройти это обучение.' },
  { sel: null, t: 'Гид — клавиша F1', d: 'Не помните, что делает кнопка? Нажмите F1 и наведите мышь на любой элемент — Гид расскажет, что это, зачем и как этим пользоваться. Ещё раз F1 — Гид выключится.', last: true },
];

const Tour = (() => {
  const { esc, tr, visible, toTop } = WcUtil;
  let root = null, hole = null, card = null, steps = [], i = 0, on = false, raf = 0;

  function build() {
    if (root) return;
    root = document.createElement('div');
    root.id = 'tourRoot';
    root.setAttribute('popover', 'manual');
    root.dataset.noTip = '';
    root.innerHTML = '<div class="tour-hole"></div><div class="tour-card ui-pop" role="dialog" aria-live="polite"></div>';
    document.body.append(root);
    hole = root.querySelector('.tour-hole');
    card = root.querySelector('.tour-card');
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-go]');
      if (!b) return;
      const go = b.dataset.go;
      if (go === 'next') next(); else if (go === 'prev') show(i - 1); else if (go === 'skip') stop(); else if (go === 'guide') { stop(); Guide.set(true); } else if (go.startsWith('#')) show(+go.slice(1));
    });
  }

  function start() {
    build();
    if (Guide.on) Guide.set(false);
    try { if (typeof tab !== 'undefined' && tab !== 'service' && typeof setTab === 'function') setTab('service'); } catch { /* раздел не сменился — не страшно */ }
    document.querySelectorAll('dialog[open]').forEach((d) => { try { d.close(); } catch { /* уже закрыто */ } });
    steps = TOUR_STEPS;
    on = true;
    root.classList.add('on');
    toTop(root);
    document.documentElement.classList.add('tour-on');
    addEventListener('keydown', key, true);
    addEventListener('resize', place);
    show(0, true);
  }

  function stop() {
    if (!on) return;
    on = false;
    removeEventListener('keydown', key, true);
    removeEventListener('resize', place);
    cancelAnimationFrame(raf);
    root.classList.add('out');
    document.documentElement.classList.remove('tour-on');
    setTimeout(() => { root.classList.remove('on', 'out'); try { root.hidePopover(); } catch { /* уже скрыт */ } }, 260);
    try { localStorage.setItem('cp.tourDone', '1'); } catch { /* не страшно */ }
  }

  function next() { if (i >= steps.length - 1) stop(); else show(i + 1); }

  function target(s) { return s && s.sel ? document.querySelector(s.sel) : null; }

  function show(n, first) {
    if (n < 0) return;
    // Элемента шага сейчас не видно (панель свёрнута, окно узкое) — шаг пропускаем в ту же сторону
    const dir = n >= i ? 1 : -1;
    while (n >= 0 && n < steps.length && steps[n].sel && !visible(target(steps[n]))) n += dir;
    if (n < 0 || n >= steps.length) { if (dir > 0) stop(); return; }
    i = n;
    const s = steps[i];
    const dots = steps.map((_, k) => `<button class="tour-dot${k === i ? ' on' : ''}${k < i ? ' done' : ''}" data-go="#${k}" aria-label="${k + 1}"></button>`).join('');
    card.innerHTML = `
      <div class="dlg-head"><span class="tour-num">${i + 1} / ${steps.length}</span><h2>${esc(s.t)}</h2><button class="dlg-x" data-go="skip" title="Пропустить обучение (Esc)">×</button></div>
      <div class="tour-body"><p>${esc(s.d)}</p>${s.last ? '<div class="tour-f1"><kbd>F1</kbd><span class="gd-anim gd-a-click" aria-hidden="true">' + Guide.gesture('click') + '</span></div>' : ''}</div>
      <div class="dlg-foot"><div class="tour-dots">${dots}</div><span class="tour-sp"></span>
        ${i > 0 ? '<button data-go="prev">Назад</button>' : '<button data-go="skip">Пропустить</button>'}
        ${s.last ? '<button data-go="guide" data-icon="help">Попробовать Гид</button><button class="primary" data-go="next">Готово</button>' : '<button class="primary" data-go="next">Далее →</button>'}
      </div>`;
    if (typeof Icons !== 'undefined') Icons.apply(card);
    card.classList.remove('swap');
    void card.offsetWidth;
    card.classList.add('swap');
    root.classList.toggle('free', !s.sel);
    card.classList.toggle('last', !!s.last);
    place(first);
    const b = card.querySelector('.primary');
    if (b) b.focus({ preventScroll: true });
  }

  // Подсветка и карточка рядом с элементом: снизу, сверху, справа или слева — где больше места
  function place(first) {
    if (!on) return;
    const s = steps[i];
    const el = target(s);
    const W = innerWidth, H = innerHeight, pad = 6, gap = 16;
    const cw = card.offsetWidth || 380, ch = card.offsetHeight || 200;
    if (!el) {
      Object.assign(hole.style, { left: W / 2 + 'px', top: H / 2 + 'px', width: '0px', height: '0px' });
      card.style.left = Math.round((W - cw) / 2) + 'px';
      card.style.top = Math.round((H - ch) / 2) + 'px';
      card.dataset.side = '';
      return;
    }
    const r = el.getBoundingClientRect();
    const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad);
    const w = Math.min(W - 8, r.right + pad) - x, h = Math.min(H - 8, r.bottom + pad) - y;
    if (first) hole.style.transition = 'none';
    Object.assign(hole.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    if (first) { void hole.offsetWidth; hole.style.transition = ''; }
    const room = { b: H - (y + h), t: y, r: W - (x + w), l: x };
    let side = 'b';
    if (room.b >= ch + gap) side = 'b';
    else if (room.t >= ch + gap) side = 't';
    else if (room.r >= cw + gap) side = 'r';
    else if (room.l >= cw + gap) side = 'l';
    else side = room.b >= room.t ? 'b' : 't';
    let cx, cy;
    if (side === 'b' || side === 't') {
      cx = x + w / 2 - cw / 2;
      cy = side === 'b' ? y + h + gap : y - gap - ch;
    } else {
      cy = y + h / 2 - ch / 2;
      cx = side === 'r' ? x + w + gap : x - gap - cw;
    }
    cx = Math.max(10, Math.min(W - cw - 10, cx));
    cy = Math.max(10, Math.min(H - ch - 10, cy));
    card.style.left = Math.round(cx) + 'px';
    card.style.top = Math.round(cy) + 'px';
    card.dataset.side = side;
    // Хвостик карточки смотрит на середину элемента
    if (side === 'b' || side === 't') card.style.setProperty('--ax', Math.max(18, Math.min(cw - 18, x + w / 2 - cx)) + 'px');
    else card.style.setProperty('--ay', Math.max(18, Math.min(ch - 18, y + h / 2 - cy)) + 'px');
    // Панели могут ещё доехать (анимации) — поправим место через кадр
    cancelAnimationFrame(raf);
    if (first) raf = requestAnimationFrame(() => place());
  }

  function key(e) {
    if (!on) return;
    const k = e.key;
    if (['Escape', 'ArrowRight', 'ArrowLeft', 'Enter', ' ', 'PageDown', 'PageUp', 'F1'].includes(k) || e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      if (k === 'Escape') stop();
      else if (k === 'ArrowLeft' || k === 'PageUp') show(i - 1);
      else if (k === 'Enter' && e.target.closest && e.target.closest('[data-go]') && e.target.closest('[data-go]').dataset.go !== 'next') e.target.closest('[data-go]').click();
      else if (k !== 'F1') next();
    }
  }

  return { start, stop, get on() { return on; } };
})();

/* ===== Окно приветствия ===== */
const Welcome = (() => {
  const { esc } = WcUtil;
  const KEY = 'cp.welcome';
  // Оформления на выбор в приветствии — одно из них можно взять сразу, остальные — «Настройки → Оформление»
  const PICK = ['navy', 'graphite', 'light', 'forest', 'violet', 'ember', 'sunset', 'coral'];
  let dlg = null;

  const FEATS = [
    ['slides', 'Песни и презентации', 'Щелчок по слайду — и он в зале'],
    ['bible', 'Библия', 'Место по ссылке, по словам или по голосу'],
    ['screens', 'Несколько экранов', 'Зал, сцена и трансляция — у каждого свой вид'],
    ['team', 'Группа', 'Тексты и аккорды на телефонах музыкантов'],
  ];

  function themes() {
    if (typeof UI_THEMES === 'undefined') return '';
    const cur = typeof uiTheme === 'function' ? uiTheme().id : '';
    return UI_THEMES.filter((t) => PICK.includes(t.id)).map((t) => {
      const c = t.c || [];
      return `<button class="wc-sw${t.id === cur ? ' on' : ''}" data-theme="${esc(t.id)}" aria-pressed="${t.id === cur}" title="${esc(t.name)}" data-noi18n
        style="--s0:${esc(c[0])};--s1:${esc(c[1])};--s2:${esc(c[2])};--s4:${esc(c[4])};--s6:${esc(c[6])}"><i class="wc-sw-a"></i><i class="wc-sw-b"></i><i class="wc-sw-c"></i></button>`;
    }).join('');
  }
  function langs() {
    const cur = typeof I18n !== 'undefined' ? I18n.lang : 'ru';
    const list = typeof I18n !== 'undefined' ? I18n.LANGS : [['ru', 'Русский']];
    return list.map(([id, name]) => `<button data-lang="${id}" aria-pressed="${id === cur}" data-noi18n>${esc(name)}</button>`).join('');
  }

  function build() {
    dlg = document.createElement('dialog');
    dlg.id = 'wcDlg';
    dlg.className = 'wc-dlg';
    dlg.dataset.noAnim = '';
    dlg.innerHTML = `
      <div class="dlg-head"><h2>Добро пожаловать</h2><button class="dlg-x" data-wc="skip" title="Пропустить (Esc)">×</button></div>
      <div class="dlg-body wc-body">
        <div class="wc-hero">
          <div class="wc-logo" aria-hidden="true"><span class="wc-ring"></span><span class="wc-ring r2"></span><span class="wc-glow"></span><img src="brand/icon.svg" alt=""></div>
          <div class="wc-hi">Вас приветствует</div>
          <div class="wc-name" data-noi18n>multiplayer<b>SHOW</b></div>
          <p class="wc-lead">Программа для показа песен, Библии, видео и презентаций — в зале, на сцене и в трансляции.</p>
        </div>
        <div class="wc-feats">${FEATS.map(([ic, t, d], k) => `<div class="wc-feat" style="--k:${k}"><span data-icon="${ic}"></span><b>${esc(t)}</b><small>${esc(d)}</small></div>`).join('')}</div>
        <div class="wc-opts">
          <div class="wc-opt"><span class="wc-lbl">Язык</span><div class="wc-seg" id="wcLangs">${langs()}</div></div>
          <div class="wc-opt"><span class="wc-lbl">Оформление</span><div class="wc-themes" id="wcThemes">${themes()}</div></div>
        </div>
      </div>
      <div class="dlg-foot"><span class="hint wc-foot-hint">Обучение займёт около двух минут. Вернуться к нему можно в «Настройках», а клавиша F1 включает Гид.</span>
        <button data-wc="skip">Пропустить</button><button class="primary" data-wc="tour">Начать обучение →</button></div>`;
    document.body.append(dlg);
    if (typeof Icons !== 'undefined') Icons.apply(dlg);
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.wc === 'skip') close();
      else if (b.dataset.wc === 'tour') { close(); setTimeout(() => Tour.start(), 280); }
      else if (b.dataset.lang && typeof I18n !== 'undefined') {
        I18n.set(b.dataset.lang);
        const sel = document.getElementById('uiLang');
        if (sel) sel.value = b.dataset.lang;
        dlg.querySelectorAll('[data-lang]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      } else if (b.dataset.theme && typeof setUiTheme === 'function') {
        setUiTheme(b.dataset.theme);
        dlg.querySelectorAll('[data-theme]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      }
    });
    dlg.addEventListener('close', () => { try { localStorage.setItem(KEY, '1'); } catch { /* не страшно */ } });
  }

  function open() {
    if (!dlg) build();
    else {
      dlg.querySelector('#wcThemes').innerHTML = themes();
      dlg.querySelector('#wcLangs').innerHTML = langs();
    }
    if (dlg.open) return;
    document.querySelectorAll('dialog[open]').forEach((d) => { try { d.close(); } catch { /* уже */ } });
    dlg.classList.remove('play');
    dlg.showModal();
    void dlg.offsetWidth;
    dlg.classList.add('play');
    const b = dlg.querySelector('.primary');
    if (b) b.focus({ preventScroll: true });
  }
  function close() { if (dlg && dlg.open) dlg.close(); }

  // Первый запуск: когда окно программы готово (как в splash.js) — приветствие
  function auto() {
    let seen = false;
    try { seen = !!localStorage.getItem(KEY); } catch { /* нет хранилища */ }
    if (seen) return;
    const first = typeof FIRST_RUN !== 'undefined' && FIRST_RUN;
    if (!first) { try { localStorage.setItem(KEY, '1'); } catch { /* не страшно */ } return; } // давно работают — не мешаем
    if (window.parent !== window) return; // окно в рамке планшета
    const safe = (p) => Promise.resolve(p).catch(() => {});
    Promise.race([
      Promise.all([safe(typeof serviceReady !== 'undefined' && serviceReady), safe(typeof bibleReady !== 'undefined' && bibleReady)]),
      new Promise((r) => setTimeout(r, 12000)),
    ]).then(() => setTimeout(open, 900));
  }

  return { open, close, auto };
})();

/* ===== Гид (F1): наведите мышь — расскажет, что это ===== */
// [селектор, название, что это и зачем, как пользоваться, жест (click|dbl|drag|right|wheel|type|key), значок]
const GUIDE_HELP = [
  ['#quickBtn', 'Поиск', 'Быстрый поиск по Библии, песням, презентациям, файлам, функциям и настройкам программы.', 'Щёлкните или нажмите Ctrl+F и начните печатать. Место («Ин 3:16») и Enter — откроется «Библия», на экран ничего не выйдет. Список мест и Enter — все в плейлист.', 'click', 'search'],
  ['#tabScreen', 'Раздел «Экран»', 'Главный раздел для служения: плейлисты, библиотеки, песни и презентации, лента слайдов.', 'Щёлкните, чтобы открыть раздел (Ctrl+1).', 'click', 'screen'],
  ['#tabBible', 'Раздел «Библия»', 'Все установленные переводы Библии: книги, главы, поиск по словам, закладки.', 'Щёлкните, чтобы открыть. Введите место, например «Ин 3:16», и нажмите Enter — стих сразу на экране.', 'click', 'bible'],
  ['#tabMusic', 'Раздел «Музыка»', 'Фоновая музыка: папки с песнями и свои плейлисты музыки.', 'Щёлкните, чтобы открыть. Двойной щелчок по песне — играть.', 'click', 'music'],
  ['#tabMaps', 'Раздел «Карты»', 'Свои карты с точками, маршрутами и карточками — для проповеди или отчёта о миссии.', 'Щёлкните, чтобы открыть (Ctrl+8).', 'click', 'map'],
  ['#tabThemes', 'Редактор', 'Здесь настраивается внешний вид: темы слайдов, сцены для разных экранов и макросы — цепочки действий одной кнопкой.', 'Щёлкните и выберите редактор в меню.', 'click', 'editor'],
  ['#viewTitle', 'Что открыто', 'Название открытого плейлиста или библиотеки.', 'Просто подсказка — смотрите, где вы сейчас.', '', 'playlist'],
  ['#addMenu', 'Добавить', 'Новая песня, импорт песен и презентаций, фото и видео, камеры и источники, новая библиотека или плейлист.', 'Щёлкните и выберите, что добавить.', 'click', 'add'],
  ['#svcTheme', 'Тема', 'Внешний вид слайдов: шрифт, фон, расположение текста.', 'Выделите пункты в «Содержании» (или ничего — тогда для того, что на экране), щёлкните и выберите тему.', 'click', 'theme'],
  ['#svcFmt', 'Быстрое оформление', 'Размер, шрифт, цвет, контур и тень текста — у слайда, выделенных слайдов или всей песни, не уходя из ленты.', 'Выделите слайды, щёлкните или нажмите Ctrl+Shift+L. Зал обновится, когда слайд покажут снова.', 'click', 'text'],
  ['#poolToggle', 'Медиапул', 'Фото и видео из ваших папок всегда под рукой, без поиска по диску.', 'Щёлкните или нажмите F8. Щелчок по файлу — на экран, перетаскивание — в плейлист.', 'click', 'pool'],
  ['#voiceOpen', 'Библия по голосу', 'Программа слушает проповедника и сама предлагает место Писания, которое он назвал или читает.', 'Щёлкните, выберите микрофон и включите. Предложенное место — щелчком на экран.', 'click', 'bvoice'],
  ['#ltTopBtn, #ltOpenBtn', 'Плашки и бегущая строка', 'Имя проповедника внизу экрана, объявления, бегущая строка.', 'Щёлкните, впишите текст и нажмите «Показать».', 'click', 'lowerthird'],
  ['#teamOpen', 'Группа', 'Приложение для телефонов музыкантов и певцов: тексты, аккорды и ноты листаются вместе со слайдами.', 'Щёлкните — появится QR-код, музыканты наводят на него камеру телефона.', 'click', 'team'],
  ['#openSettings', 'Настройки', 'Мониторы и вывод, звук, горячие клавиши, оформление, язык, облако, обновления.', 'Щёлкните и выберите раздел слева.', 'click', 'settings'],
  ['#sideBox', 'Плейлисты и библиотеки', 'Библиотеки — всё, что у вас есть. Плейлисты — порядок служения на конкретный день.', 'Щелчок — открыть. Перетащите пункт из библиотеки в плейлист. Правая кнопка — переименовать, удалить, экспорт.', 'click', 'library'],
  ['#libNew', 'Новая библиотека', 'Отдельная полка для песен или презентаций — например, «Детское служение».', 'Щёлкните и введите название.', 'click', 'add'],
  ['#plNew', 'Новый плейлист', 'Порядок служения: песни, места Писания, видео — по очереди.', 'Щёлкните и введите название, например дату служения.', 'click', 'add'],
  ['#contentBox', 'Содержание', 'Пункты открытого плейлиста или библиотеки.', 'Щелчок — слайды пункта в ленте. Ctrl/Shift+щелчок — выделить несколько. Перетаскивание — поменять порядок.', 'click', 'list'],
  ['#sideFold, #contentFold', 'Свернуть панель', 'Прячет панель в цветную точку — слайдам достанется больше места.', 'Щёлкните. Вернуть — щелчок по точке.', 'click', 'up'],
  ['#svcFeed .sl, #svcFeed [data-sid]', 'Слайд', 'Один слайд презентации или песни.', 'Щелчок — сразу на экран. Двойной щелчок — правка. Правая кнопка — меню. Перетаскивание — порядок или в другую презентацию.', 'click', 'slides'],
  ['#svcPane', 'Лента слайдов', 'Слайды выбранного пункта. Выделенный рамкой — тот, что сейчас на экране.', 'Щёлкните слайд — он на экране. Стрелки ← → и пробел листают.', 'click', 'slides'],
  ['#outToggle', 'Зал', 'Включает и выключает вывод на монитор или проектор зала.', 'Щёлкните (или F9). Горит — люди видят картинку.', 'click', 'output'],
  ['#stageToggle', 'Сцена', 'Отдельный вывод для сцены: текст для певцов, таймер, следующий слайд.', 'Щёлкните, чтобы включить. Что показывать — в «Редакторе сцен».', 'click', 'stage'],
  ['#frzToggle', 'Стоп-кадр', 'Замораживает экраны зала: вы листаете дальше, а люди видят прежнюю картинку.', 'Щёлкните — заморозить, ещё раз — отпустить, тогда покажется текущий слайд.', 'click', 'freeze'],
  ['#modeSeg', 'Подготовка и эфир', 'В «Подготовке» доступно всё. В «Эфире» кнопки правки спрятаны: случайно удалить или передвинуть ничего нельзя.', 'Щёлкните «Эфир» перед началом служения, «Подготовка» — чтобы снова править.', 'click', 'screen'],
  ['#stepsBtn', 'Шаги', 'Что делает «Дальше»: сначала показывает шаги анимации слайда или сразу листает слайды.', 'Щёлкните, чтобы переключить. Shift+→ — один раз пройти мимо шагов.', 'click', 'keyframe'],
  ['#teTimeline', 'Шкала времени', 'Когда и как долго появляются объекты темы. Пунктир — нажатие «Дальше».', 'Потяните полоску — когда появится, за правый край — сколько длится. Щелчок по пустому месту — выбрать эффект.', 'drag', 'keyframe'],
  ['#mcModeSeg', 'Вид макроса', 'Один и тот же макрос двумя способами: обычной фразой или схемой из нод.', 'Щёлкните «Фразой» или «Схемой». Сложные макросы открываются только схемой.', 'click', 'macro'],
  ['#scWizBtn, #setWizBtn', 'Настроить экраны', 'Картинка ваших мониторов: на каждом выбираете, что он показывает.', 'Щёлкните, выберите монитор на картинке и что он показывает, затем «Готово».', 'click', 'screens'],
  ['#inkOpen', 'Быстрая анимация', 'Рисование, маркер и крупный план прямо поверх слайда на экране.', 'Щёлкните (Ctrl+E), выберите ручку или лупу и ведите мышью по предпросмотру.', 'drag', 'draw'],
  ['#zoomPts', 'Точки анимации', 'Каждая точка — одно действие. Точки столбиком под главной играют вместе с ней, по одному «Дальше».', 'Перетащите точку под другую — сыграют вместе, в сторону — отдельным шагом. Щелчок — посмотреть здесь.', 'drag', 'keyframe'],
  ['#inkTl', 'Дорожки анимации', 'Что и когда рисуется. Полоски друг под другом идут одновременно; камера одна, поэтому крупные планы — по очереди.', 'Тяните полоску вбок — время, вверх и вниз — дорожка, за правый край — сколько длится. Пунктир — нажатие «Дальше».', 'drag', 'keyframe'],
  ['#previewWrap', 'Предпросмотр', 'Показывает то, что сейчас видят люди в зале.', 'Только смотреть. Колесо мыши над ним — прокрутка, ползунок снизу — размер.', '', 'show'],
  ['#prevGrip', 'Размер предпросмотра', 'Полоска меняет высоту окна предпросмотра.', 'Потяните вверх или вниз. Двойной щелчок — ровно под картинку, без полос.', 'drag', 'fit'],
  ['#prevPick', 'Какой экран смотреть', 'Предпросмотр может показывать зал, сцену или трансляцию.', 'Щёлкните и выберите экран.', 'click', 'screens'],
  ['#asBar', 'Разделы под предпросмотром', 'Открывает и убирает разделы под предпросмотром. Зелёная точка — в разделе сейчас что-то идёт.', 'Щёлкните значок — раздел откроется, ещё раз — уберётся. Потяните значок вбок — он и его раздел встанут на другое место. Правая кнопка — меню.', 'click', 'layers'],
  ['#layersBox', 'Слои', 'Всё, что сейчас на экранах, по слоям: фон, презентация, медиа, источники, плашки.', 'Крестик у слоя — убрать только его. «Очистить всё» или Esc — убрать всё.', 'click', 'layers'],
  ['#lyClearAll', 'Очистить всё', 'Убирает с экранов всё сразу — остаётся пустой экран.', 'Щёлкните дважды (или один раз Esc).', 'dbl', 'erase'],
  ['#lyAdd', 'Добавить слой', 'Ещё один слой того же вида — например, две презентации друг поверх друга.', 'Щёлкните и выберите вид слоя.', 'click', 'add'],
  ['#player, #musicBox', 'Проигрыватель', 'Музыка, которая сейчас играет: перемотка, громкость, следующая песня.', 'Кнопки — играть и пауза, ползунок — перемотка, колесо мыши над громкостью — ±5 %.', 'click', 'music'],
  ['#seek', 'Перемотка', 'Шкала времени песни или видео.', 'Потяните ручку или щёлкните в нужное место. Над шкалой видно время.', 'drag', 'music'],
  ['#volume', 'Громкость', 'Громкость музыки и видео.', 'Потяните ручку или покрутите колесо мыши над ним.', 'wheel', 'audio'],
  ['#refInput', 'Место Писания и поиск по словам', 'Сюда вводится место — «Ин 3:16», «Пс 22», «1 Кор 13:4-7» — или слова из стиха.', 'Место и Enter — стих на экране. Несколько мест через «;» — откроется список. Слова, например «любовь вера», — найденные стихи справа.', 'type', 'bible'],
  ['#trChips, #trSelect', 'Переводы', 'Какой перевод Библии открыт.', 'Щёлкните другой перевод — глава и стихи останутся. Ctrl+] — следующий.', 'click', 'bible'],
  ['#bookNav', 'Книги', 'Список книг Библии.', 'Щёлкните книгу, затем главу.', 'click', 'bible'],
  ['#verses', 'Стихи', 'Стихи открытой главы.', 'Щелчок — стих на экран, Shift+щелчок — несколько стихов. Перетаскивание — в плейлист.', 'click', 'bible'],
  ['#bmToggle', 'Закладки', 'Места Писания, которые вы отметили заранее.', 'Щёлкните (Ctrl+B), чтобы показать или скрыть.', 'click', 'bookmark'],
  ['#teThemes', 'Темы', 'Список тем слайдов: стандартные и свои.', 'Щелчок — открыть тему, правая кнопка — копия, удаление, экспорт.', 'click', 'theme'],
  ['.splitter, [data-split]', 'Граница панелей', 'Разделяет две панели.', 'Потяните, чтобы одна стала шире, а другая уже.', 'drag', 'fit'],
  ['.tabs', 'Верхняя строка', 'Разделы программы слева и главные кнопки справа.', 'Наведите на кнопку — Гид расскажет о ней.', '', 'screen'],
  ['aside', 'Правая колонка', 'Вывод в зал, предпросмотр, слои и проигрыватель.', 'Наведите на нужную часть — Гид расскажет о ней.', '', 'show'],
];

// Где находится элемент — для строки «Где»
const GUIDE_WHERE = [
  ['#setDialog', 'Окно «Настройки»'],
  ['.tabs-side.end', 'Верхняя строка, справа'],
  ['.tabs', 'Верхняя строка, слева'],
  ['#sideBox', 'Слева: «Плейлисты и библиотеки»'],
  ['#contentBox', 'Слева: «Содержание»'],
  ['#svcPane', 'В центре: лента слайдов'],
  ['#layersBox', 'Справа: панель «Слои»'],
  ['#musicBox, #player, #vplayer, #xplayer', 'Справа внизу: проигрыватель'],
  ['#previewWrap, #prevGrip', 'Справа: предпросмотр'],
  ['aside', 'Справа: вывод и предпросмотр'],
  ['#bibleView', 'Раздел «Библия»'],
  ['#musicView', 'Раздел «Музыка»'],
  ['#themesView', 'Редактор тем'],
  ['#viewBar', 'Внизу: строка под лентой'],
];

const Guide = (() => {
  const { esc, tr, visible, toTop, reduced } = WcUtil;
  let on = false, bar = null, frame = null, card = null, cur = null, timer = 0, hideT = 0, mo = null;
  const titles = new WeakMap(); // motion.js снимает title на время наведения — запоминаем его раньше

  // Анимации жестов: мышь со щелчком, двойным щелчком, правой кнопкой, перетаскиванием, колесом; клавиши; ввод текста
  function gesture(g) {
    const mouse = (btn) => `<g class="gd-mouse"><rect x="17" y="10" width="14" height="21" rx="7" class="gd-m-body"/><path d="M24 10v7.5" class="gd-m-line"/>${btn ? `<path class="gd-m-btn ${btn}" d="${btn === 'r' ? 'M24 10.6a6.4 6.4 0 0 1 6.4 6.4v.5H24z' : btn === 'w' ? 'M24 12.2v3.6' : 'M24 10.6a6.4 6.4 0 0 0-6.4 6.4v.5H24z'}"/>` : ''}</g>`;
    const ring = '<circle class="gd-ring" cx="12" cy="12" r="5"/><circle class="gd-ring d2" cx="12" cy="12" r="5"/>';
    switch (g) {
      case 'dbl': return `<svg viewBox="0 0 40 40">${ring}${mouse('l')}</svg>`;
      case 'right': return `<svg viewBox="0 0 40 40">${ring}${mouse('r')}</svg>`;
      case 'wheel': return `<svg viewBox="0 0 40 40"><path class="gd-arr up" d="M8 14l4-4 4 4"/><path class="gd-arr dn" d="M8 26l4 4 4-4"/>${mouse('w')}</svg>`;
      case 'drag': return `<svg viewBox="0 0 40 40"><rect class="gd-drag-box" x="4" y="13" width="12" height="12" rx="2.5"/><path class="gd-trail" d="M8 32h24"/>${mouse('l')}</svg>`;
      case 'type': return '<svg viewBox="0 0 40 40"><rect class="gd-field" x="3" y="12" width="34" height="16" rx="3.5"/><text class="gd-txt" x="7" y="24">Ин 3:16</text><path class="gd-caret" d="M7 15.5v9"/></svg>';
      case 'key': return '<svg viewBox="0 0 40 40"><rect class="gd-key" x="7" y="9" width="26" height="22" rx="4"/><text class="gd-key-t" x="20" y="24.5" text-anchor="middle">F1</text></svg>';
      case 'look': return '<svg viewBox="0 0 40 40"><path class="gd-eye" d="M4 20c4.5-7 9.6-10 16-10s11.5 3 16 10c-4.5 7-9.6 10-16 10S8.5 27 4 20z"/><circle class="gd-pupil" cx="20" cy="20" r="4.6"/></svg>';
      default: return `<svg viewBox="0 0 40 40">${ring}${mouse('l')}</svg>`;
    }
  }

  function build() {
    if (bar) return;
    bar = document.createElement('div');
    bar.id = 'gdBar';
    bar.className = 'ui-pop';
    bar.setAttribute('popover', 'manual');
    bar.dataset.noTip = '';
    bar.innerHTML = '<span class="gd-bar-ico" data-icon="help"></span><span class="gd-bar-t"><b>Гид включён</b><span>Наведите мышь на любой элемент — расскажу, что это и как этим пользоваться</span></span><kbd>F1</kbd><button class="dlg-x" title="Выключить Гид (F1 или Esc)" aria-label="Выключить Гид">×</button>';
    bar.querySelector('button').addEventListener('click', () => set(false));
    frame = document.createElement('div');
    frame.id = 'gdFrame';
    frame.setAttribute('popover', 'manual');
    card = document.createElement('div');
    card.id = 'gdCard';
    card.className = 'ui-pop';
    card.setAttribute('popover', 'manual');
    card.dataset.noTip = '';
    document.body.append(frame, card, bar);
    if (typeof Icons !== 'undefined') Icons.apply(bar);
  }

  function set(v) {
    v = !!v;
    if (v === on) return;
    if (v && Tour.on) Tour.stop();
    build();
    on = v;
    document.documentElement.classList.toggle('guide-on', on);
    if (on) {
      document.body.dataset.noTip = '';
      bar.classList.remove('out');
      toTop(bar);
      addEventListener('pointerover', over, true);
      addEventListener('pointermove', move, true);
      addEventListener('keydown', key, true);
      addEventListener('scroll', hide, true);
      addEventListener('resize', hide);
      addEventListener('blur', hide);
      mo = mo || new MutationObserver(watchDlg);
      mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    } else {
      delete document.body.dataset.noTip;
      if (mo) mo.disconnect();
      removeEventListener('pointerover', over, true);
      removeEventListener('pointermove', move, true);
      removeEventListener('keydown', key, true);
      removeEventListener('scroll', hide, true);
      removeEventListener('resize', hide);
      removeEventListener('blur', hide);
      hide();
      bar.classList.add('out');
      setTimeout(() => { if (!on) try { bar.hidePopover(); } catch { /* уже */ } }, 240);
    }
  }
  const toggle = () => set(!on);

  // Открылось окно — наши части должны остаться над ним (верхний слой: кто открыт позже, тот выше)
  let dlgOpen = 0;
  function watchDlg() {
    if (!on) return;
    const n = document.querySelectorAll('dialog[open]').length;
    if (n !== dlgOpen) { dlgOpen = n; toTop(bar); if (cur) { toTop(frame); toTop(card); } }
  }

  const OWN = '#gdBar, #gdCard, #gdFrame, #tourRoot, .mo-tip';
  const ACT = 'button, select, input, textarea, a[href], label.check, [role=tab], [role=button], [role=menuitem], [contenteditable=""], [contenteditable=true], .splitter, [data-split]';

  function over(e) {
    const t = e.target;
    if (!t || !t.closest) return;
    // title — пока motion.js его не снял
    for (let el = t, k = 0; el && el !== document.body && k < 8; el = el.parentElement, k++) {
      const ti = el.getAttribute && el.getAttribute('title');
      if (ti) titles.set(el, ti);
    }
  }
  function move(e) {
    const t = e.target;
    if (!t || !t.closest || t.closest(OWN)) return;
    const el = pick(t);
    if (el === cur) { clearTimeout(timer); return; }
    clearTimeout(timer);
    timer = setTimeout(() => { if (el) show(el); else hide(); }, cur ? 140 : 260);
  }

  // Что объяснять: ближайший элемент с текстом Гида или то, на что можно нажать
  function pick(t) {
    for (let el = t, k = 0; el && el !== document.body && el !== document.documentElement && k < 14; el = el.parentElement, k++) {
      if (help(el)) return el;
      if (el.matches(ACT) || ((titles.get(el) || el.getAttribute('title')) && el.getBoundingClientRect().width < 400)) {
        // кнопка внутри панели с текстом Гида — объясняем кнопку
        return el;
      }
    }
    return null;
  }
  const help = (el) => GUIDE_HELP.find(([sel]) => { try { return el.matches(sel); } catch { return false; } });

  function kindOf(el) {
    const tg = el.tagName;
    if (el.matches('[role=tab], .tab')) return ['Вкладка', 'click'];
    if (el.matches('.splitter, [data-split]')) return ['Граница панелей', 'drag'];
    if (tg === 'SELECT') return ['Список выбора', 'click'];
    if (tg === 'TEXTAREA' || el.isContentEditable) return ['Поле для текста', 'type'];
    if (tg === 'INPUT') {
      const ty = el.type;
      if (ty === 'range') return ['Ползунок', 'drag'];
      if (ty === 'checkbox') return ['Галочка', 'click'];
      if (ty === 'radio') return ['Переключатель', 'click'];
      if (ty === 'color') return ['Цвет', 'click'];
      if (ty === 'number') return ['Число', 'type'];
      return ['Поле ввода', 'type'];
    }
    if (el.matches('label.check')) return ['Галочка', 'click'];
    if (tg === 'BUTTON' || el.matches('[role=button], [role=menuitem]')) return ['Кнопка', 'click'];
    if (tg === 'A') return ['Ссылка', 'click'];
    return ['Часть окна', 'look'];
  }
  const HOW = {
    'Вкладка': 'Щёлкните, чтобы открыть.',
    'Граница панелей': 'Потяните, чтобы одна панель стала шире, а другая уже.',
    'Список выбора': 'Щёлкните и выберите вариант из списка.',
    'Поле для текста': 'Щёлкните и печатайте.',
    'Поле ввода': 'Щёлкните, впишите значение и нажмите Enter.',
    'Число': 'Впишите число или крутите колесо мыши над полем.',
    'Ползунок': 'Потяните ручку. Двойной щелчок — значение по умолчанию.',
    'Галочка': 'Щёлкните, чтобы включить или выключить.',
    'Переключатель': 'Щёлкните нужный вариант.',
    'Цвет': 'Щёлкните и выберите цвет.',
    'Кнопка': 'Щёлкните левой кнопкой мыши.',
    'Ссылка': 'Щёлкните, чтобы открыть.',
    'Часть окна': 'Наведите мышь на кнопки и поля внутри — Гид расскажет о каждом.',
  };
  const ICON_OF = { 'Вкладка': 'list', 'Граница панелей': 'fit', 'Список выбора': 'list', 'Поле для текста': 'text', 'Поле ввода': 'text', 'Число': 'counter', 'Ползунок': 'value', 'Галочка': 'check', 'Переключатель': 'check', 'Цвет': 'theme', 'Кнопка': 'done', 'Ссылка': 'web', 'Часть окна': 'help' };

  // Название и пояснение из того, что у элемента уже есть: title «Что: зачем», aria-label, надпись
  function own(el) {
    const ti = (titles.get(el) || el.getAttribute('title') || '').trim();
    const aria = (el.getAttribute('aria-label') || '').trim();
    let text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length > 40) text = '';
    if (el.tagName === 'SELECT') text = '';
    let ph = (el.getAttribute('placeholder') || '').trim();
    const lbl = (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || (el.tagName === 'INPUT' && el.closest('label'));
    // Подпись строки настроек: «<span>Что</span> <кнопка>»
    const row = el.closest('.field');
    const rowLbl = row && row.querySelector(':scope > span:not(.hint)');
    const rowTxt = rowLbl && !rowLbl.contains(el) ? rowLbl.textContent.replace(/\s+/g, ' ').trim() : '';
    let name = aria || text.replace(/[▾＋]/g, '').trim() || (lbl && lbl.textContent.replace(/\s+/g, ' ').trim()) || (!text && rowTxt) || '';
    let desc = '';
    if (ti) {
      const m = ti.match(/^([^:—.]{2,48})(?::|\s—)\s*([\s\S]+)$/);
      if (m && (!name || name.length < 3)) { name = m[1].trim(); desc = m[2].trim(); } else if (m && norm(m[1]) === norm(name)) desc = m[2].trim();
      else if (!name) name = ti.length <= 48 ? ti : ti.slice(0, 46).replace(/\s+\S*$/, '') + '…';
      if (!desc && ti !== name) desc = ti;
    }
    if (!name && ph) { name = ph.length <= 48 ? ph : ''; if (!desc) desc = ph; }
    if (!desc && rowTxt && norm(rowTxt) !== norm(name)) desc = rowTxt;
    if (desc) desc = desc.charAt(0).toUpperCase() + desc.slice(1);
    return { name, desc };
  }
  const norm = (s) => String(s || '').toLowerCase().replace(/[«»"'.…:]/g, '').replace(/\s+/g, ' ').trim();

  function keysOf(...texts) {
    const out = new Set();
    for (const s of texts) for (const m of String(s || '').matchAll(/\b(?:(?:Ctrl|Alt|Shift)\+)*(?:F\d{1,2}|Esc|Enter|Delete|Ctrl\+[^\s,;)]+)/g)) out.add(m[0]);
    return [...out].slice(0, 3);
  }

  function where(el) {
    const dlg = el.closest('dialog, .ui-pop');
    if (dlg && dlg.id !== 'gdCard') {
      const h = dlg.querySelector('.dlg-head h2, h2');
      const own = GUIDE_WHERE.find(([s]) => dlg.matches(s));
      if (own) return tr(own[1]);
      if (h && h.textContent.trim()) return tr('Окно «{0}»').replace('{0}', h.textContent.trim());
      return tr('Во всплывающем окне');
    }
    for (const [s, w] of GUIDE_WHERE) if (el.closest(s) && !el.matches(s)) return tr(w);
    for (const [s, w] of GUIDE_WHERE) if (el.matches(s)) return tr(w);
    return '';
  }

  function show(el) {
    if (!on || !el || !el.isConnected) { hide(); return; }
    clearTimeout(hideT);
    const h = help(el);
    const [kind, g0] = kindOf(el);
    const o = own(el);
    const name = h ? h[1] : (o.name || kind);
    const what = h ? h[2] : (o.desc || (kind === 'Часть окна' ? 'Часть окна программы.' : ''));
    const how = h && h[3] ? h[3] : HOW[kind] || '';
    const g = h ? (h[4] || 'look') : g0;
    const ic = (h && h[5]) || el.dataset.icon || ICON_OF[kind] || 'help';
    const keys = keysOf(how, what, h ? '' : o.desc);
    const wh = where(el);
    const kindTxt = h ? '' : kind;
    const first = !cur;
    cur = el;
    card.innerHTML = `
      <div class="gd-top"><span class="gd-ico" data-icon="${esc(ic)}"></span><div class="gd-names"><b>${esc(name)}</b>${kindTxt ? `<small>${esc(kindTxt)}</small>` : ''}</div></div>
      ${what ? `<p class="gd-what gd-ln" style="--i:0">${esc(what)}</p>` : ''}
      ${how ? `<div class="gd-how gd-ln" style="--i:1"><span class="gd-anim gd-a-${g}" aria-hidden="true">${gesture(g)}</span><div><span class="gd-lbl">Как пользоваться</span><p>${esc(how)}</p></div></div>` : ''}
      ${keys.length ? `<div class="gd-keys gd-ln" style="--i:2"><span class="gd-lbl">Клавиши</span>${keys.map((k) => `<kbd>${esc(k)}</kbd>`).join('')}</div>` : ''}
      ${wh ? `<div class="gd-where gd-ln" style="--i:3"><span class="gd-lbl">Где</span><span>${esc(wh)}</span></div>` : ''}`;
    if (typeof Icons !== 'undefined') Icons.apply(card);
    if (!frame.matches(':popover-open')) toTop(frame);
    if (!card.matches(':popover-open')) toTop(card);
    placeAt(el, first);
  }

  function placeAt(el, first) {
    const r = el.getBoundingClientRect();
    const W = innerWidth, H = innerHeight, pad = 4, gap = 14;
    const x = Math.max(2, r.left - pad), y = Math.max(2, r.top - pad);
    const w = Math.min(W - 4, r.right + pad) - x, h = Math.min(H - 4, r.bottom + pad) - y;
    frame.classList.toggle('big', w * h > 90000);
    if (first) { frame.style.transition = 'none'; card.style.transition = 'none'; }
    Object.assign(frame.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    frame.classList.remove('in');
    void frame.offsetWidth;
    frame.classList.add('in', 'vis');
    card.classList.remove('swap');
    void card.offsetWidth;
    card.classList.add('swap', 'vis');
    const cw = card.offsetWidth, ch = card.offsetHeight;
    // Карточка — рядом, не закрывая элемент: снизу, сверху, справа, слева
    let cx, cy, side;
    if (H - (y + h) >= ch + gap) { side = 'b'; cy = y + h + gap; cx = x + Math.min(w, 260) / 2 - 40; }
    else if (y >= ch + gap) { side = 't'; cy = y - gap - ch; cx = x + Math.min(w, 260) / 2 - 40; }
    else if (W - (x + w) >= cw + gap) { side = 'r'; cx = x + w + gap; cy = y + h / 2 - ch / 2; }
    else if (x >= cw + gap) { side = 'l'; cx = x - gap - cw; cy = y + h / 2 - ch / 2; }
    else { side = 'in'; cx = x + w / 2 - cw / 2; cy = y + h / 2 - ch / 2; } // огромная панель — карточка внутри
    cx = Math.max(8, Math.min(W - cw - 8, cx));
    cy = Math.max(8, Math.min(H - ch - 8, cy));
    card.style.left = Math.round(cx) + 'px';
    card.style.top = Math.round(cy) + 'px';
    card.dataset.side = side;
    if (side === 'b' || side === 't') card.style.setProperty('--ax', Math.max(16, Math.min(cw - 16, x + Math.min(w, 260) / 2 - cx)) + 'px');
    else card.style.setProperty('--ay', Math.max(16, Math.min(ch - 16, y + h / 2 - cy)) + 'px');
    if (first) { void card.offsetWidth; frame.style.transition = ''; card.style.transition = ''; }
  }

  function hide() {
    clearTimeout(timer);
    if (!cur && !(frame && frame.classList.contains('vis'))) return;
    cur = null;
    if (!frame) return;
    frame.classList.remove('vis', 'in');
    card.classList.remove('vis');
    clearTimeout(hideT);
    hideT = setTimeout(() => { if (!cur) { try { frame.hidePopover(); card.hidePopover(); } catch { /* уже */ } } }, reduced() ? 0 : 220);
  }

  function key(e) {
    if (!on) return;
    if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
      // Esc в Гиде — только выйти из Гида (а не «Очистить все слои»); в окне — Esc закроет окно как обычно
      if (document.querySelector('dialog[open]')) { hide(); return; }
      e.preventDefault(); e.stopPropagation(); set(false);
    }
  }

  // F1 при открытом окне (renderer.js в окнах клавиши не слушает)
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || !document.querySelector('dialog[open]') || Tour.on) return;
    let combos = ['F1'];
    try { if (typeof keymap === 'function') combos = keymap().guide || combos; } catch { /* по умолчанию F1 */ }
    const c = typeof comboOf === 'function' ? comboOf(e) : e.code;
    if (!combos.includes(c)) return;
    e.preventDefault();
    toggle();
  });

  return { set, toggle, gesture, get on() { return on; } };
})();

/* ===== Настройки → «Знакомство» ===== */
(() => {
  const $id = (id) => document.getElementById(id);
  const close = () => { const d = $id('setDialog'); if (d && d.open) d.close(); };
  $id('wcShowBtn') && $id('wcShowBtn').addEventListener('click', () => { close(); Welcome.open(); });
  $id('tourStartBtn') && $id('tourStartBtn').addEventListener('click', () => { close(); setTimeout(() => Tour.start(), 200); });
  $id('guideStartBtn') && $id('guideStartBtn').addEventListener('click', () => { close(); Guide.set(true); });
  Welcome.auto();
})();
