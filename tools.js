/* ---------- Выбор темы, связь с редактором, рисование поверх слайда, медиапул ----------
   Подключается последним: пользуется функциями renderer.js и playlist.js. */

/* ===== Выбор темы (кнопка 🎨) ===== */

let themeTarget = null; // { kind: 'item'|'items'|'slides'|'media'|'bible', item?, items?, slides?: [{ item, slide }], media?, name }

function openThemePicker(target) {
  if (typeof AirMode !== 'undefined' && AirMode.deny()) return;
  if (!lib) return;
  themeTarget = target;
  // song | bible | media | custom; у нескольких пунктов разного вида — mixed
  const kinds = target.kind === 'items' ? [...new Set(target.items.map(kindOfItem))] : target.kind === 'slides' ? [...new Set(target.slides.map((x) => Slides.themeKind(x.slide)))] : null;
  const kind = target.kind === 'item' ? kindOfItem(target.item) : kinds ? (kinds.length === 1 ? kinds[0] : 'mixed') : target.kind;
  $('themeDlgTitle').textContent = `Тема: ${target.name || ''}`;
  // Какие варианты «применить ко всем» имеют смысл для этого пункта
  const show = { song: ['song', 'text'], bible: ['bible', 'text'], media: ['media'], custom: ['custom'] }[kind] || ['song', 'bible', 'text', 'media', 'custom'];
  document.querySelectorAll('.theme-scope label[data-for]').forEach((l) => { l.hidden = !show.includes(l.dataset.for); });
  const single = target.kind === 'bible';
  $('themeScopeOne').parentElement.hidden = single;
  document.querySelector(`input[name=themeScope][value=${single ? 'bible' : 'one'}]`).checked = true;
  $('themeScopeOne').textContent = target.kind === 'media' ? 'только к этой картинке'
    : kinds ? `только к выделенным (${(target.items || target.slides).length})` : 'только сюда';
  // У выделенных одна тема — подсветим её, разные — ни одну
  const ids = target.kind === 'slides' ? [...new Set(target.slides.map((x) => themeIdFor(Slides.themeKind(x.slide), x.item, x.slide)))]
    : kinds ? [...new Set(target.items.map((it) => themeIdFor(kindOfItem(it), it)))] : null;
  const curId = target.kind === 'bible' ? lib.themeFor.bible || ''
    : target.kind === 'media' ? themeIdFor('media', target.media)
      : ids ? (ids.length === 1 ? ids[0] : null) : themeIdFor(kind, target.item);
  // Шаблон, выбранный вручную (у всех выделенных один — покажем его на карточке)
  const tpls = target.kind === 'slides' ? target.slides.map((x) => x.slide.tpl || '')
    : target.kind === 'bible' ? [(lib.tplFor && lib.tplFor.bible) || '']
      : target.kind === 'media' ? null : (target.items || [target.item]).map((it) => it.tpl || '');
  themeCurTpl = tpls && new Set(tpls).size === 1 ? tpls[0] : '';
  renderThemeCards(curId, kind, !!tpls);
  $('themeDialog').showModal();
}
let themeCurTpl = '';

function themeSample(kind, style) {
  if (kind === 'media') return { type: 'text', text: 'Картинка\nс темой', style };
  if (kind === 'bible') return { type: 'text', verses: [{ n: 16, t: 'Ибо так возлюбил Бог мир…' }], ref: 'Ин 3:16', style };
  return { type: 'text', text: 'Велик наш Бог\nДостоин хвалы', style };
}

function renderThemeCards(curId, kind, withTpl) {
  const box = $('themeCards');
  box.replaceChildren();
  const card = (id, name, style) => {
    const b = Object.assign(document.createElement('button'), { className: 'theme-card' + (id === curId ? ' cur' : '') });
    const mini = Object.assign(document.createElement('div'), { className: 'mini' });
    const list = id && withTpl ? style.tpls || [] : [];
    const tpl = id === curId ? list.find((x) => x.id === themeCurTpl) : null;
    mini.append(Scene.build({ ...themeSample(kind, { ...style, bgVideo: false }), tpl: tpl ? tpl.id : undefined }));
    b.append(mini, Object.assign(document.createElement('span'), { className: 'tname', textContent: name }));
    b.addEventListener('click', () => applyTheme(id));
    // Несколько шаблонов — выбрать вручную: тема применяется сразу с этим шаблоном
    if (list.length > 1) {
      const tb = Object.assign(document.createElement('span'), { className: 'ttpl', role: 'button', textContent: (tpl ? tpl.name : `Шаблон: сам (${list.length})`) + ' ▾', title: 'Выбрать шаблон темы вручную — тема применится сразу с ним' });
      tb.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = tb.getBoundingClientRect();
        const cur = tpl ? tpl.id : '';
        const peek = tplPeek(kind, style, mini.getBoundingClientRect().width);
        showMenu({ clientX: r.left, clientY: r.bottom + 2 }, [
          { label: (cur ? '' : '✓ ') + 'Сам — по виду слайда', fn: () => applyTheme(id, ''), hover: (el) => peek.show(el, '') },
          '-',
          ...list.map((x) => ({ label: (cur === x.id ? '✓ ' : '') + x.name + (Themes.USES[x.use] && x.use !== 'any' && Themes.USES[x.use] !== x.name ? ` · ${Themes.USES[x.use]}` : ''), fn: () => applyTheme(id, x.id), hover: (el) => peek.show(el, x.id) })),
        ]);
        if (ctxMenu) ctxMenu._onClose = peek.close;
      });
      b.append(tb);
    }
    // Карандаш на карточке — открыть эту тему во вкладке «Темы»
    if (id) {
      const ed = Object.assign(document.createElement('span'), { className: 'tedit', title: 'Изменить эту тему во вкладке «Темы»' });
      ed.dataset.icon = 'editor';
      ed.addEventListener('click', (e) => { e.stopPropagation(); $('themeDialog').close(); openThemeTab(id); });
      b.append(ed);
    }
    box.append(b);
  };
  card('', 'Без темы (из настроек)', textStyle());
  for (const t of Themes.all(appliedThemes())) card(t.id, t.name, { ...THEME_DEFAULTS, ...Themes.style(t), still: true });
  Icons.apply(box);
  themeCurId = curId || '';
  requestAnimationFrame(() => box.querySelectorAll('.mini').forEach((m) => Scene.refit(m)));
}

/* Окошко предпросмотра шаблона рядом с меню «Шаблон ▾»: размер как у миниатюры карточки, сбоку от меню
   на уровне пункта под мышью (или под стрелками). Закрывается вместе с меню. */
function tplPeek(kind, style, w) {
  let box = null, stage = null, curTpl = null;
  const W = Math.max(160, Math.round(w || 190));
  const close = () => { if (box) box.remove(); box = stage = null; curTpl = null; };
  const show = (el, tplId) => {
    if (!ctxMenu) return;
    if (!box) {
      box = Object.assign(document.createElement('div'), { className: 'tpl-peek ui-pop' });
      stage = Object.assign(document.createElement('div'), { className: 'mini' });
      stage.style.width = W + 'px';
      box.append(stage);
      ctxMenu.parentElement.append(box);
      if (box.showPopover && ctxMenu.popover) { box.popover = 'manual'; box.showPopover(); }
    }
    if (curTpl !== tplId) {
      curTpl = tplId;
      // Образец под назначение шаблона: «Библия» и «Ссылка» — стих с местом, «Заголовок» — название песни
      const use = ((style.tpls || []).find((x) => x.id === tplId) || {}).use;
      const k = use === 'bible' || use === 'ref' ? 'bible' : use === 'song' ? 'song' : kind;
      const c = { ...themeSample(k, { ...style, bgVideo: false }), tpl: tplId || undefined, translation: 'Синодальный', meta: { title: 'Велик наш Бог', ccli: 'CCLI 1234567' } };      stage.replaceChildren(Scene.build(c));
      Scene.refit(stage);
    }
    // Справа от меню, не помещается — слева; по высоте — у пункта, но целиком в окне
    const m = ctxMenu.getBoundingClientRect(), r = el.getBoundingClientRect();
    box.style.left = '0px'; box.style.top = '0px';
    const b = box.getBoundingClientRect();
    const x = m.right + 8 + b.width <= window.innerWidth - 6 ? m.right + 8 : Math.max(6, m.left - 8 - b.width);
    const y = Math.max(6, Math.min(r.top + r.height / 2 - b.height / 2, window.innerHeight - b.height - 6));
    box.style.left = x - b.left + 'px';
    box.style.top = y - b.top + 'px';
  };
  return { show, close };
}

// tpl: шаблон темы, выбранный вручную ('' — сам по виду слайда; не передан — шаблон не трогаем)
function applyTheme(id, tpl) {
  const scope = document.querySelector('input[name=themeScope]:checked').value;
  const t = themeTarget;
  const setTpl = (o) => { if (tpl === undefined) return; if (tpl && id) o.tpl = tpl; else delete o.tpl; };
  const clearItems = (pred) => Object.values(lib.items).forEach((it) => { if (pred(it)) { delete it.theme; delete it.tpl; } });
  if (scope === 'one') {
    for (const it of t.kind === 'item' ? [t.item] : t.kind === 'items' ? t.items : []) {
      if (id) it.theme = id; else delete it.theme;
      setTpl(it);
      delete it.fmt; // выбрали тему — быстрое оформление всей песни ей не мешает
      // Шаблон для всей презентации — выбранные раньше у отдельных слайдов больше не мешают
      if (tpl !== undefined) it.slides.forEach((s) => { delete s.tpl; });
    }
    // Тема слайда важнее темы презентации; текст слайдов не меняется
    // Свой вид слайда (редактор тем) уступает выбранной теме; у своего слайда в виде его блоки — остаётся
    if (t.kind === 'slides') { t.slides.forEach((x) => { if (id) x.slide.theme = id; else delete x.slide.theme; setTpl(x.slide); if (x.slide.k !== 'custom') delete x.slide.look; delete x.slide.fmt; }); SlideFmt.release(t.slides.map((x) => x.slide.id)); flashStatus(`Тема применена к слайдам: ${t.slides.length} · Ctrl+Z — вернуть`); }
    if (t.kind === 'items') flashStatus(`Тема применена к пунктам: ${t.items.length}`);
    else if (t.kind === 'media') { if (id) t.media.theme = id; else delete t.media.theme; }
  } else {
    const kinds = scope === 'text' ? ['song', 'bible'] : [scope];
    if (!lib.tplFor) lib.tplFor = {};
    for (const k of kinds) {
      lib.themeFor[k] = id;
      if (tpl !== undefined) { if (tpl && id) lib.tplFor[k] = tpl; else delete lib.tplFor[k]; }
      clearItems((it) => kindOfItem(it) === k);
    }
    if (scope === 'media') media.forEach((m) => { delete m.theme; });
  }
  saveLists();
  saveLib();
  $('themeDialog').close();
  renderService();
  refreshLive();
  if (bible && bOpen && settings.bibleView === 'slides') renderVerses(); // стихи-слайды с новой темой
}

// «Изменить тему…» — вкладка «Темы» с темой, которая сейчас у выбранного (отдельного окна для тем больше нет)
let themeCurId = '';
$('themeEdit').addEventListener('click', () => { $('themeDialog').close(); openThemeTab(themeCurId); });
// Тема для выделенных пунктов «Содержания» (одна на все); false — ничего не выделено
function openThemeForSelected() {
  const chosen = selectedItems();
  if (!chosen.length) return false;
  if (chosen.length === 1) openThemePicker({ kind: 'item', item: chosen[0].item, name: chosen[0].item.name });
  else openThemePicker({ kind: 'items', items: chosen.map((x) => x.item), name: `выделено ${chosen.length}` });
  return true;
}

$('svcFmt').addEventListener('click', () => SlideFmt.toggle()); // быстрое оформление (slidefmt.js)

// Кнопка «Тема» в «Библии»: выделенные пункты слева, иначе весь текст Библии
// Кнопка «Тема» в строке вкладок: выделенные пункты, иначе то, что на экране (в «Библии» — весь её текст)
$('svcTheme').addEventListener('click', () => {
  if (openThemeForSelected()) return;
  if (tab === 'bible') return openThemePicker({ kind: 'bible', name: 'Библия' });
  if (plShown) {
    const e = entryByKey(plShown.key, keyView(plShown.view));
    if (e) return openThemePicker({ kind: 'item', item: e.item, name: e.item.name });
  }
  if (bShown) return openThemePicker({ kind: 'bible', name: 'Библия' });
  if (live >= 0 && media[live]) return openThemePicker({ kind: 'media', media: media[live], name: media[live].name });
  flashStatus('Выделите пункты в «Содержании» (Ctrl/Shift+щелчок, Ctrl+A) или выведите что-нибудь на экран');
});

/* ===== Окно «Картинка» (editor.html): правка фото. Слайды правятся в редакторе тем (свой вид слайда),
   старого редактора слайдов больше нет (решение владельца). ===== */

const clone = (x) => JSON.parse(JSON.stringify(x));

function openImageEditor(item, target) {
  window.api.openEditor({
    image: { url: item.url, path: item.path, name: item.name.replace(/\.[^.]+$/, '') },
    target: target.media ? { mediaUrl: item.url } : target, ui: uiPalette(),
  });
}

window.api.onEditorSaved((msg) => {
  if (!lib || !msg) return;
  if (msg.kind === 'image' && msg.file) {
    // Отредактированная картинка сохраняется отдельным файлом, исходник не трогаем
    const tg = msg.target || {};
    const it = tg.itemId && lib.items[tg.itemId];
    const slide = it && it.slides.find((s) => s.id === tg.slideId);
    if (slide) Object.assign(slide, { url: msg.file.url, path: msg.file.path });
    if (tg.mediaUrl) {
      media.forEach((m) => { if (m.url === tg.mediaUrl) Object.assign(m, { url: msg.file.url, path: msg.file.path }); });
      renderMedia();
    }
    if (!tg.itemId && !tg.mediaUrl && findView()) addItems([fromFileItem({ ...msg.file, name: msg.file.name })], false, 'rescue');
  }
  saveLib();
  renderService();
  // То, что на экране, перерисуем с новыми данными
  if (plShown) {
    const e = entryByKey(plShown.key, keyView(plShown.view));
    const still = e && e.item.slides.find((s) => s.id === plShown.sid);
    if (still && still.k !== 'audio') showSlide(plShown.key, plShown.sid, plShown.view);
  } else refreshLive();
});


// Новый свой слайд: блок текста посередине; оформление — тема «Свои слайды», правится в редакторе тем
const newCustomSlide = () => ({ id: newId(), k: 'custom', elements: [{ id: newId(), kind: 'text', x: 10, y: 35, w: 80, h: 30, text: 'Новый слайд', size: 10, weight: 700, align: 'center', valign: 'middle' }] });

// «＋ → Свой слайд»: новый слайд в уже существующую презентацию — после выделенного слайда, иначе в конец
// выделенной или открытой в ленте презентации
function svcAddSlide() {
  if (!lib) return;
  if (tab !== 'service') setTab('service');
  const last = selectedSlides().pop();
  const key = last ? last.key : selItems.length ? selItems[selItems.length - 1] : openKey;
  const e = key && workEntry(key);
  if (!e) { showNotice('Выделите презентацию или слайд в ней — новый слайд добавится туда. Новая презентация — «＋ → Новая презентация»', true); return; }
  const item = e.item;
  const s = newCustomSlide();
  const at = last ? item.slides.indexOf(last.slide) + 1 : item.slides.length;
  item.slides.splice(at, 0, s);
  touched(item);
  sel = [{ key: e.key, sid: s.id }];
  selAnchor = sel[0];
  renderService();
  flashStatus(`Слайд добавлен в «${item.name}» · правая кнопка → «Изменить в редакторе» · Ctrl+Z — вернуть`);
}

// «＋ → Новая презентация»: только в библиотеке; сразу спросить название
async function svcNewPres() {
  if (!findView() || plNoCreate()) return;
  const it = { id: newId(), type: 'pres', kind: 'custom', name: 'Новая презентация', slides: [newCustomSlide()] };
  addItems([it], true);
  const name = await askName('Название презентации', it.name);
  if (name && name !== it.name && lib.items[it.id]) {
    lib.items[it.id].name = name;
    saveLib();
    renderService();
  }
}

/* ===== Быстрая анимация: крупный план (камера с ключевыми точками), рисование и маркер поверх слайда ===== */

let inkStore = {};
try { inkStore = JSON.parse(localStorage.getItem('cp.ink') || '{}'); } catch { inkStore = {}; }
const saveInkStore = () => { try { localStorage.setItem('cp.ink', JSON.stringify(inkStore)); } catch { /* не страшно */ } };

let inkKey = null;    // какой слайд сейчас на экране
let inkShapes = [];   // что уже показано зрителям поверх слайда
let inkPending = [];  // подготовлено в окне рисования, зрители ещё не видят — до «Готово» или пробела
let inkTool = 'pen';
let inkColor = '#ff3b30';
let mkColor = '#ffe600'; // у маркера свой цвет
// Прозрачность (окно «Цвета», ползунок «Непрозрачность»): у ручки и фигур — своя, у маркера — своя
const inkOpOf = (mk) => { const v = Number(mk ? settings.mkOp : settings.inkOp); return v >= 0.05 && v <= 1 ? v : mk ? 0.7 : 1; };
let inkWidth = 0.008;
let inkDraft = null;  // фигура, которую рисуют прямо сейчас
const INK_COLORS = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#aa7452', '#ffffff', '#000000'];
const MK_COLORS = ['#ffe600', '#7cff4f', '#ff5fd2', '#4fd9ff', '#ff9f2e', '#b18cff'];
// Ширина полосы маркера (доля высоты экрана) для кнопок «тонко / средне / толсто» — примерно строка текста
const MK_WIDTH = { 0.004: 0.04, 0.008: 0.065, 0.014: 0.1 };

/* ----- Крупный план: вид { x, y, z } — центр в долях слайда и увеличение; null — весь слайд.
   inkView — камера в окне «Быстрая анимация», airView — что видят зрители.
   Два режима (settings.zoomLive): «Сразу в эфир» — камера сразу плавно едет у зрителей;
   «Подготовить» — движения камеры встают в очередь inkPending шагами { t: 'view', v } вперемешку с рисунками,
   «Готово» / пробел проигрывает всё по порядку: наплыв → прорисовка → перелёт…
   Ключевые точки (готовые крупные планы) — у каждого слайда свои, в cp.zoomPts по slideKey. Рисунок — в координатах слайда. */
let inkView = null;
let airView = null;
let zoomCur = -1;      // к какой точке перелетели последней
let zoomDrag = null;   // рамка лупы { t: 'zoom', a, b } или перетаскивание { t: 'pan', a, v }
let zoomPushT = 0;
let zoomUndo = null;   // удалённые точки { key, pts } — Ctrl+Z в окне возвращает
let playTok = 0;       // номер проигрывания: сменили слайд или вышли — старое проигрывание останавливается
const ZOOM_MAX = 8;
let zoomStore = {};
try { zoomStore = JSON.parse(localStorage.getItem('cp.zoomPts') || '{}'); } catch { zoomStore = {}; }
const saveZoomStore = () => { try { localStorage.setItem('cp.zoomPts', JSON.stringify(zoomStore)); } catch { /* не страшно */ } };
if (!Number(settings.zoomMs)) settings.zoomMs = 1000;
// Режимов два: «Сразу в эфир» и «Подготовить» (точки, settings.animStep). Прежняя очередь до «Готово» больше не нужна
settings.zoomLive = true;
settings.inkKeep = false;
const zoomMsVal = () => Number(settings.zoomMs) || 1000;
// Окно закрыто (горячие клавиши, макросы) — всегда сразу в эфир
const zoomLive = () => settings.zoomLive !== false || !$('inkDialog').open;

/* ----- Режим «По точкам» (settings.animStep): каждое действие в окне — увеличение, перемещение, рисунок, маркер —
   само становится точкой. Точка 0 — весь слайд без рисунка. Щелчок по точке k (или NEXT) — зрители видят переход k−1 → k:
   если у них сейчас не k−1, сначала мгновенно встаёт k−1. Хранится по слайдам в cp.animPts —
   список шагов: { t: 'view', v, ms? } (камера) или фигура рисунка; состояние точки k — первые k шагов.
   Шаги с go: 'with' стоят под главной точкой и играют вместе с ней, 'after' — сразу следом (inksteps.js). Одно «Дальше»
   играет всю часть: рисунки уходят на экран одним разом, у каждого своё начало (opts.at), камера едет по таймерам. */
let ptsStore = {};
try { ptsStore = JSON.parse(localStorage.getItem('cp.animPts') || '{}'); } catch { ptsStore = {}; }
const savePtsStore = () => { try { localStorage.setItem('cp.animPts', JSON.stringify(ptsStore)); } catch { /* не страшно */ } };
/* Анимация одного слайда без показа (inkOff): «Быстрая анимация» из меню слайда или из «Быстрой правки».
   Окно рисует этот слайд, а не экран; каждое действие — точка (как «По точкам»); зрители ничего не видят,
   щелчок по точке — переход только в окне. inkKey на это время — ключ этого слайда, liveKey — что на экране.
   Когда запускать (slide.animOn): '' — NEXT («По точкам»), 'show' — сама при показе слайда, 'reclick' — повторным щелчком по слайду */
let inkOff = null; // { key, content, liveKey, item, sid, name }
let inkAutoTok = 0; // номер запуска анимации слайда (inkPlayAll)
const ptsOn = () => !!settings.animStep || !!inkOff;
let ptsSel = 0;        // какая точка открыта в окне — новое действие встаёт сразу после неё
let ptsAir = 0;        // какая точка сейчас у зрителей (-1 — не точка: стёрли, рисовали без точек)
let ptsPlaying = null; // идёт показ шагов: расписание InkSteps.plan + { t0, ms }
let ptsPop = null;     // { run, t0 } — только что доиграло (пузырёк)
let ptsGoal = null;    // { tok, v } — где окажется камера у зрителей, когда шаги доиграют
let ptsSlot = null;    // «Переделать»: { list, was, k } — следующее действие встанет на место убранного
let airTok = 0;        // номер показа зрителям (playTok — проигрывание в окне: просмотр здесь эфиру не мешает)
let ptsDrag = null;    // точку тянут мышью
let ptsHist = [];      // Ctrl+Z: прошлые списки { key, list, sel }
const ptsList = () => (inkKey && ptsStore[inkKey]) || [];
const ptsState = (k) => InkSteps.state(ptsList(), k);
// Открыта точка k — в окне то, что получится, когда доиграет вся её часть («Дальше»)
const ptsShown = (k) => ptsState(InkSteps.secEnd(ptsList(), k));
const ptsNum = (k) => InkSteps.num(ptsList(), k);
// Сохранить новый список; у зрителей точка «та же», только если шаги до неё не поменялись
function ptsSave(list, hist = true) {
  if (!inkKey) return;
  const old = ptsList();
  list = InkSteps.clean(list);
  playTok++;
  ptsPlaying = null;
  ptsSlot = null;
  if (hist) { ptsHist.push({ key: inkKey, list: old.slice(), sel: ptsSel }); if (ptsHist.length > 60) ptsHist.shift(); }
  if (list.length) ptsStore[inkKey] = list; else delete ptsStore[inkKey];
  savePtsStore();
  if (inkOff) return; // у зрителей другой слайд — их точка не меняется
  // Порядок поменяли, а у зрителей уже что-то показано: место в списке остаётся, ptsPlay сам поправит экран
  const at = ptsFindAir(ptsAir);
  ptsAir = at >= 0 || ptsAir < 0 ? at : InkSteps.secEnd(list, Math.min(ptsAir, list.length));
  syncNextBtn();
}
const inkLooks = (s) => JSON.stringify(s.map(InkSteps.look));
// Какая точка сейчас у зрителей — по тому, что реально на экране (камера и рисунок); сначала проверяем прежнюю
function ptsFindAir(prev) {
  const v = JSON.stringify(clampView(ptsGoal && ptsGoal.tok === airTok ? ptsGoal.v : airView));
  const s = inkLooks(inkShapes);
  const same = (k) => { const st = ptsState(k); return JSON.stringify(clampView(st.v)) === v && inkLooks(st.s) === s; };
  const n = ptsList().length;
  if (prev >= 0 && prev <= n && same(prev)) return prev;
  for (let k = n; k >= 0; k--) if (same(k)) return k;
  return -1;
}
// Открыть точку k в окне (зрители не видят): камера и рисунок как в ней
function ptsShowLocal(k, ms) {
  playTok++;
  ptsPlaying = null;
  ptsSel = Math.max(0, Math.min(ptsList().length, k));
  inkView = clampView(ptsShown(ptsSel).v);
  viewLocal(ms);
  drawInkSvg();
}
// Новое действие — новая точка (своим шагом) после открытой и всей её группы
function ptsRecord(step) {
  if (!inkKey) return;
  const slot = ptsSlot && ptsSlot.list === ptsList() && ptsSlot.sel === ptsSel ? ptsSlot : null;
  let r;
  if (slot) { // «Переделать» — на то же место и в то же время
    const old = slot.was[slot.k - 1];
    r = { list: slot.was.slice(), k: slot.k };
    r.list[slot.k - 1] = { ...step, go: old.go, delay: old.delay, lane: step.t === 'view' ? 0 : old.lane };
  } else r = InkSteps.insert(ptsList(), ptsSel, step);
  ptsSave(r.list);
  ptsSel = r.k;
  inkView = clampView(ptsShown(ptsSel).v);
  // Первая точка нового слайда — ему запуск, выбранный в прошлый раз
  if (inkOff && inkOff.trig) {
    const item = lib.items[inkOff.item];
    const sl = item && item.slides.find((x) => x.id === inkOff.sid);
    if (sl && !sl.animOn) { sl.animOn = inkOff.trig; touched(item); }
    inkOff.trig = null;
  }
  renderZoomBar();
}
function ptsRecordView(v) {
  // Камера не сдвинулась — точка не нужна
  if (JSON.stringify(clampView(ptsShown(ptsSel).v)) === JSON.stringify(v)) { renderZoomBar(); return; }
  ptsRecord({ t: 'view', v: v ? { ...v } : null });
}
// Без точки k: какая откроется — соседняя из той же части, а если точка была одна — прошлая
function ptsWithout(k) {
  const list = ptsList();
  const e = InkSteps.secEnd(list, k);
  const alone = InkSteps.secStart(list, k) === e;
  return { list: InkSteps.remove(list, k), sel: alone ? k - 1 : Math.min(k, e - 1) };
}
function ptsDelete(k) {
  if (!ptsList()[k - 1]) return;
  const n = ptsNum(k);
  const r = ptsWithout(k);
  const sel = ptsSel === k ? r.sel : ptsSel > k ? ptsSel - 1 : ptsSel;
  ptsSave(r.list);
  if ($('inkDialog').open) ptsShowLocal(sel, 300);
  else ptsSel = Math.min(sel, r.list.length);
  flashStatus(`Точка ${n} удалена. Ctrl+Z — вернуть`);
}
// Группы, порядок и время поменяли (точками, шкалой или меню): r — ответ InkSteps { list, k }
const ptsWaits = (list) => InkSteps.sections(list).reduce((n, s) => n + InkSteps.plan(list, s.first, InkTl.durOf).items.filter((x) => x.wait).length, 0);
function ptsApply(r) {
  const was = ptsList();
  if (r.list === was) { renderZoomBar(); return; }
  const more = ptsWaits(r.list) > ptsWaits(was);
  ptsSave(r.list);
  ptsShowLocal(r.k, 300);
  if (more) flashStatus('Камера одна: крупные планы сыграют по очереди, рисунки — одновременно', true);
}
function ptsClear() {
  const n = ptsList().length;
  if (!n) return;
  ptsSave([]);
  if ($('inkDialog').open) ptsShowLocal(0, 300); else ptsSel = 0;
  flashStatus(`Удалено точек: ${n}. Ctrl+Z — вернуть`);
}
// «Переделать»: точка убирается, открывается предыдущая — следующее действие встанет на её место
function ptsRedo(k) {
  const was = ptsList();
  if (!was[k - 1]) return;
  const n = ptsNum(k);
  const r = ptsWithout(k);
  ptsSave(r.list);
  ptsShowLocal(r.sel, 300);
  ptsSlot = { list: ptsList(), was, k, sel: ptsSel };
  flashStatus(`Сделайте действие заново — оно станет точкой ${n}`);
}
function ptsUndo() {
  let h;
  while ((h = ptsHist.pop()) && h.key !== inkKey) { /* чужой слайд — пропустить */ }
  if (!h) { flashStatus('Отменять нечего'); return; }
  ptsSave(h.list, false);
  if ($('inkDialog').open) ptsShowLocal(h.sel, 300); else ptsSel = h.sel;
}
// Переход камеры у точки — своя длительность (правая кнопка по точке)
function ptsSetMs(k, ms) {
  const list = ptsList().slice();
  if (!list[k - 1]) return;
  list[k - 1] = { ...list[k - 1], ms };
  ptsSave(list);
  renderZoomBar();
}
/* Сыграть часть с шага first до её конца — у зрителей, в окне и в миниатюре одинаково. ok() — ещё нужно ли;
   ink(фигуры, с какой новые, когда каждая начинается), cam(вид, мс). Рисунки — одним разом: новый список стёр бы начатые */
function ptsSection(list, first, ok, ink, cam) {
  const p = InkSteps.plan(list, first, InkTl.durOf);
  const marks = p.items.filter((x) => !x.cam);
  if (marks.length) ink(InkSteps.state(list, p.last).s, InkSteps.state(list, first - 1).s.length, marks.map((x) => x.at));
  for (const x of p.items) {
    if (!x.cam) continue;
    const run = () => { if (ok()) cam(clampView(list[x.k - 1].v), x.dur); };
    if (x.at) setTimeout(run, x.at); else run();
  }
  p.ms = p.end + (marks.length ? 120 : 0); // рисунок начинается через 0,12 с (scene.js: animateInk)
  return p;
}
// Показ пошёл: точки и шкала меняются, когда каждый шаг начинается и заканчивается
function ptsRunning(run, done) {
  run.t0 = performance.now();
  ptsPlaying = run;
  ptsPop = null;
  const tick = () => { if (ptsPlaying === run) renderZoomBar(); };
  for (const t of new Set(run.items.flatMap((x) => [x.at, x.at + x.dur]))) if (t > 0 && t < run.ms) setTimeout(tick, t + 10);
  setTimeout(() => {
    if (done) done();
    if (ptsPlaying !== run) return;
    ptsPlaying = null;
    ptsPop = { run, t0: performance.now() };
    renderZoomBar();
  }, run.ms);
  tick();
}
// Новый рисунок в окне тянется рукой, как у зрителей
const ptsDraw = (s, from, at) => Scene.animateInk(inkNodeList.slice(from, s.length), outputSize().H, at);

// Зрителям — точка k со всей её группой и тем, что идёт сразу следом (камера плавно, рисунок — прорисовкой); в окне — то же
function ptsPlay(k) {
  if (inkOff) return ptsPlayLocal(k);
  const list = ptsList();
  if (!inkKey || k < 0 || k > list.length) return false;
  const tok = ++airTok;
  const here = ++playTok;
  clearTimeout(zoomPushT);
  const open = () => $('inkDialog').open && !inkOff && here === playTok;
  if (!k) {
    sendAir(null, zoomMsVal());
    inkShapes = [];
    rememberInk();
    pushInk();
    ptsAir = 0;
    ptsPlaying = null;
    if (open()) ptsShowLocal(0, zoomMsVal()); else renderZoomBar();
    syncNextBtn();
    return true;
  }
  const first = k === ptsAir + 1 ? k : InkSteps.blockStart(list, k);
  const from = ptsState(first - 1);
  const go = () => {
    if (tok !== airTok) return;
    ptsAir = InkSteps.secEnd(list, first);
    ptsGoal = { tok, v: InkSteps.state(list, ptsAir).v };
    if (open()) {
      ptsSel = first;
      inkView = clampView(from.v);
      viewLocal(0);
      drawInkSvg();
      void $('inkStage').offsetWidth; // камера окна встала на место — отсюда и поедет
    }
    const run = ptsSection(list, first, () => tok === airTok, (s, n, at) => {
      inkShapes = s;
      rememberInk();
      pushInk(n, at);
      if (open()) ptsDraw(s, n, at);
    }, (v, ms) => {
      sendAir(v, ms);
      if (open()) { inkView = v; viewLocal(ms); }
    });
    ptsRunning(run, () => { if (ptsGoal && ptsGoal.tok === tok) ptsGoal = null; });
    syncNextBtn();
  };
  // У зрителей не то, что должно быть перед этим шагом, — сначала мгновенно поставить, потом уже переход
  const v = JSON.stringify(clampView(from.v));
  if (inkLooks(from.s) !== inkLooks(inkShapes) || (ptsAir !== first - 1 && v !== JSON.stringify(clampView(airView)))) {
    sendAir(from.v, 0);
    inkShapes = from.s;
    rememberInk();
    pushInk();
    setTimeout(go, 70);
  } else {
    if (v !== JSON.stringify(clampView(airView))) sendAir(from.v, 400); // прошлый шаг не доиграл — камера доезжает
    go();
  }
  return true;
}
// Только в окне, зрители не видят: точка k со своей группой
function ptsPlayLocal(k) {
  const list = ptsList();
  if (k < 0 || k > list.length) return false;
  if (!k) { ptsShowLocal(0, zoomMsVal()); return true; }
  const first = InkSteps.blockStart(list, k);
  const from = ptsState(first - 1);
  ptsSel = k;
  ptsPlaying = null;
  inkView = clampView(from.v);
  viewLocal(0);
  inkPaint(from.s);
  const tok = ++playTok;
  setTimeout(() => {
    const ok = () => tok === playTok && $('inkDialog').open;
    if (!ok()) return;
    drawInkSvg();
    ptsRunning(ptsSection(list, first, ok, ptsDraw, (v, ms) => { inkView = v; viewLocal(ms); }));
  }, 70);
  return true;
}
// NEXT, пробел, →: следующая точка после той, что у зрителей
function ptsNext() {
  const n = ptsList().length;
  if (inkOff) { const at = InkSteps.secEnd(ptsList(), ptsSel); if (at >= n) { flashStatus(n ? 'Это была последняя точка' : 'Точек пока нет'); return false; } return ptsPlayLocal(at + 1); }
  if (!n) { flashStatus('Точек нет: откройте «Быструю анимацию» и делайте действия — каждое станет точкой'); return false; }
  const base = Math.max(0, ptsAir);
  if (base >= n && ptsAir >= 0) { flashStatus('Это была последняя точка'); return false; }
  return ptsPlay(ptsAir < 0 ? 1 : base + 1);
}
// ←: на шаг назад — вся группа и цепочка, которую запускали одним нажатием (плавно, без прорисовки)
function ptsBack() {
  if (inkOff) { ptsShowLocal(Math.max(0, InkSteps.secStart(ptsList(), ptsSel) - 1), zoomMsVal()); return; }
  if (ptsAir <= 0) { if (ptsAir < 0) ptsPlay(0); return; }
  const k = InkSteps.secStart(ptsList(), ptsAir) - 1;
  const st = ptsState(k);
  playTok++;
  airTok++;
  sendAir(st.v, zoomMsVal());
  inkShapes = st.s;
  rememberInk();
  pushInk();
  ptsAir = k;
  ptsPlaying = null;
  if ($('inkDialog').open) ptsShowLocal(k, zoomMsVal()); else renderZoomBar();
  syncNextBtn();
}
// Подпись точки: что в ней происходит
function ptsLabel(k) {
  if (!k) return 'Начало: весь слайд, без рисунка';
  const s = ptsList()[k - 1];
  if (!s) return '';
  if (s.t === 'view') return s.v && s.v.z > 1.01 ? `Крупный план ×${s.v.z.toFixed(1)}` : 'Весь слайд';
  return { pen: 'Рисунок от руки', mk: 'Маркер', mt: 'Маркер по тексту', line: 'Линия', arrow: 'Стрелка', ellipse: 'Овал', rect: 'Прямоугольник' }[s.t] || 'Рисунок';
}
// Когда точка начинается — пункты меню (у точек вверху и у полосок на шкале, timeline.js)
function ptsWhenItems(k) {
  const list = ptsList();
  const g = InkSteps.go(list, k);
  const set = (w) => () => ptsApply(InkSteps.setGo(ptsList(), k, w));
  const move = (d) => ({ fn: () => ptsApply(InkSteps.shift(ptsList(), k, d)), disabled: InkSteps.shift(list, k, d).list === list });
  return [
    '-', { head: 'Когда начнётся' },
    { label: 'По «Дальше»', key: g ? '' : '✓', fn: set('') },
    { label: 'Вместе с прошлым шагом', key: g === 'with' ? '✓' : '', disabled: k < 2, fn: set('with') },
    { label: 'Сразу после прошлого шага', key: g === 'after' ? '✓' : '', disabled: k < 2, fn: set('after') },
    '-',
    { label: 'Раньше на один шаг', ...move(-1) },
    { label: 'Позже на один шаг', ...move(1) },
  ];
}
/* Лента точек: 0 —•— 1 —•— 2 … Пройденные связи залиты, идущий переход течёт пузырьком.
   Точки, которые играют вместе, стоят столбиком под главной (.pt-col); «сразу после» — короткая связь */
function renderPts() {
  if (ptsDrag) return; // точку тянут — перерисовать, когда отпустят
  const list = ptsList();
  const now = performance.now();
  const run = ptsPlaying || (ptsPop && now - ptsPop.t0 < 600 ? ptsPop.run : null);
  const waits = new Set(InkSteps.sections(list).flatMap((s) => InkSteps.plan(list, s.first, InkTl.durOf).items).filter((x) => x.wait).map((x) => x.k));
  // Что с шагом сейчас: { play, pop, ms, ago } — играет, только что закончился
  const phase = (k) => {
    const x = run && run.items.find((y) => y.k === k);
    if (!x) return {};
    const t = now - run.t0 - x.at;
    return { play: !!ptsPlaying && t >= 0 && t < x.dur, soon: !!ptsPlaying && t < 0, pop: t >= x.dur && t < x.dur + 600, ms: x.dur, ago: t };
  };
  const airBlock = !inkOff && ptsAir > 0 ? InkSteps.blockStart(list, ptsAir) : ptsAir;
  const dot = (k) => {
    const step = list[k - 1];
    const n = ptsNum(k);
    const b = Object.assign(document.createElement('button'), { className: 'zp pt', textContent: n });
    b.dataset.k = k;
    b.title = !k ? `Точка ${n}: ${ptsLabel(k)}`
      : waits.has(k) ? `Точка ${n}: ${ptsLabel(k)} — ждёт: камера одна, поэтому этот крупный план начнётся, когда закончится прошлый`
        : `Точка ${n}: ${ptsLabel(k)} — щелчок: посмотреть здесь, зрители не видят. Перетащите под другую точку — сыграют вместе, в сторону — отдельным шагом. Правая кнопка — меню`;
    b.dataset.kind = !step ? 'start' : step.t === 'view' ? 'view' : 'ink';
    if (step && step.t !== 'view') b.style.setProperty('--pc', step.c || '#ff3b30');
    b.classList.toggle('wait', waits.has(k));
    b.setAttribute('aria-pressed', String(k === ptsSel && $('inkDialog').open));
    b.classList.toggle('air', !inkOff && (k ? InkSteps.blockStart(list, k) : 0) === airBlock);
    const ph = phase(k);
    if (ph.play) { b.classList.add('play'); b.style.setProperty('--d', ph.ms + 'ms'); }
    if (ph.pop) b.classList.add('pop');
    b.addEventListener('click', () => { if (!ptsDragged) ptsPlayLocal(k); }); // только в окне: зрителям — пробел или «Дальше»
    if (k > 0) {
      const x = Object.assign(document.createElement('span'), { className: 'zp-x', textContent: '×', title: 'Удалить точку' });
      x.addEventListener('click', (e) => { e.stopPropagation(); ptsDelete(k); });
      b.append(x);
      b.addEventListener('pointerdown', (e) => { if (e.target !== x) ptsDragStart(e, b, k); });
    }
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const items = [
        { head: `Точка ${n}: ${ptsLabel(k)}` },
        { label: k ? `Показать зрителям: переход с точки ${ptsNum(InkSteps.blockStart(list, k) - 1)}` : 'Показать зрителям начало', fn: () => ptsPlay(k) },
        { label: 'Открыть в окне (зрители не видят) — новое действие встанет после неё', fn: () => ptsShowLocal(k, 300) },
      ];
      if (k) {
        items.push({ label: 'Переделать: следующее действие встанет вместо неё', fn: () => ptsRedo(k) }, ...ptsWhenItems(k));
        if (step.t === 'view') {
          items.push('-', { head: 'Переход камеры' });
          const cur = Number(step.ms) || 0;
          for (const [v, t] of [[0, 'Как у всех («Наплыв»)'], [500, '0,5 с'], [1000, '1 с'], [1600, '1,6 с'], [2500, '2,5 с'], [4000, '4 с']]) {
            items.push({ label: t, key: cur === v ? '✓' : '', fn: () => ptsSetMs(k, v || undefined) });
          }
        }
        items.push('-', { label: 'Удалить точку', key: 'Delete', fn: () => ptsDelete(k) });
      }
      if (list.length) items.push({ label: 'Удалить все точки слайда', fn: ptsClear });
      showMenu(e, items);
    });
    return b;
  };
  const col = (first, last) => {
    const c = Object.assign(document.createElement('span'), { className: 'pt-col' });
    Object.assign(c, { _first: first, _last: last });
    c.append(dot(first));
    if (last > first) {
      const sub = Object.assign(document.createElement('span'), { className: 'pt-sub' });
      // Не выше двух строк (до восьми точек) — чтобы не съедать место у слайда
      sub.style.setProperty('--n', Math.min(4, Math.ceil((last - first) / 2)));
      for (let k = first + 1; k <= last; k++) sub.append(dot(k));
      c.append(sub);
    }
    return c;
  };
  const out = [col(0, 0)];
  for (const { first, last } of InkSteps.blocks(list)) {
    const ln = Object.assign(document.createElement('span'), { className: 'zp-link' });
    if (InkSteps.go(list, first) === 'after') { ln.classList.add('auto'); ln.title = 'Начнётся само, сразу после прошлого шага'; }
    const ph = phase(first);
    if (ph.play) {
      ln.classList.add('run');
      ln.style.setProperty('--d', ph.ms + 'ms');
      ln.style.setProperty('--dl', -ph.ago + 'ms'); // перерисовали посреди перехода — не начинать заново
    } else if (ptsAir >= first && !ph.soon) ln.classList.add('done');
    out.push(ln, col(first, last));
  }
  $('zoomPts').replaceChildren(...out);
  $('zoomPts').classList.add('pts');
}

/* Точку тянут мышью или пальцем: под другую точку (или на неё) — сыграют вместе, между столбиками — отдельным шагом,
   внутри своего столбика — порядок. Главную точку тянут вместе со всем её столбиком */
let ptsDragged = false; // только что тянули — щелчок после этого не в счёт
function ptsDragStart(e, b, k) {
  if (e.button !== 0) return;
  ptsDragged = false;
  const list = ptsList();
  const box = $('zoomPts');
  const cols = [...box.querySelectorAll('.pt-col')].map((el) => ({ el, first: el._first, last: el._last, r: el.getBoundingClientRect() }));
  const mine = cols.find((c) => k >= c.first && k <= c.last);
  const whole = k === mine.first;
  const el = whole ? mine.el : b;
  const [x0, y0] = [e.clientX, e.clientY];
  const mids = [...mine.el.querySelectorAll('.pt')].filter((d) => d !== b).map((d) => { const r = d.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const mark = Object.assign(document.createElement('i'), { className: 'pt-gap' });
  let to = null; // { join, pos } или { gap }
  // Куда попадёт точка, если отпустить здесь
  const find = (x, y) => {
    const hit = cols.find((c) => x >= c.r.left - 5 && x <= c.r.right + 5 && y >= c.r.top - 10 && y <= c.r.bottom + 46);
    if (hit && hit === mine) return whole ? null : { join: k, pos: mids.filter((m) => m.y < y - 9 || (Math.abs(m.y - y) <= 9 && m.x < x)).length, col: hit };
    if (hit && hit.first) return { join: hit.first, col: hit };
    const row = cols.filter((c) => y >= c.r.top - 30 && y <= c.r.bottom + 30);
    const left = row.filter((c) => c.r.left + c.r.width / 2 < x).pop();
    if (!left || (whole && (left === mine || left.last === mine.first - 1))) return null;
    return { gap: left.last, col: left };
  };
  const move = (v) => {
    const [dx, dy] = [v.clientX - x0, v.clientY - y0];
    if (!ptsDrag) {
      if (Math.hypot(dx, dy) < 5) return;
      ptsDrag = { k };
      ptsDragged = true;
      el.classList.add('drag');
      box.classList.add('dragging');
    }
    el.style.transform = `translate(${dx}px, ${dy}px)`;
    to = find(v.clientX, v.clientY);
    for (const c of cols) c.el.classList.toggle('drop', !!to && to.join != null && to.col === c);
    if (to && to.gap != null) {
      const p = box.getBoundingClientRect();
      const next = cols[cols.indexOf(to.col) + 1];
      const right = next && next.r.top === to.col.r.top ? (to.col.r.right + next.r.left) / 2 : to.col.r.right + 8;
      mark.style.left = right - p.left + 'px';
      mark.style.top = to.col.r.top - p.top - 4 + 'px';
      if (!mark.isConnected) box.append(mark);
    } else mark.remove();
  };
  const up = (v) => {
    for (const t of ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) b.removeEventListener(t, t === 'pointermove' ? move : up);
    if (!ptsDrag || ptsDrag.k !== k) return;
    ptsDrag = null;
    box.classList.remove('dragging');
    setTimeout(() => { ptsDragged = false; }, 0);
    if (v.type !== 'pointerup' || !to || ptsList() !== list) { renderZoomBar(); return; }
    ptsApply(to.join != null ? InkSteps.join(list, k, to.join, { whole, pos: to.pos }) : InkSteps.own(list, k, to.gap, { whole }));
  };
  b.setPointerCapture(e.pointerId);
  b.addEventListener('pointermove', move);
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, up);
}

function clampView(v) {
  if (!v) return null;
  const z = Math.max(1, Math.min(ZOOM_MAX, Number(v.z) || 1));
  if (z < 1.01) return null;
  const h = 0.5 / z; // край крупного плана не выходит за слайд
  return { x: Math.max(h, Math.min(1 - h, Number(v.x))), y: Math.max(h, Math.min(1 - h, Number(v.y))), z };
}
const camZ = () => (inkView ? inkView.z : 1);
// Точка окна (доли видимого) → точка слайда
const toSlide = (fx, fy) => (inkView ? [inkView.x + (fx - 0.5) / inkView.z, inkView.y + (fy - 0.5) / inkView.z] : [fx, fy]);

// Только в окне (без зрителей): пока тянут «Двигать» или крутят колесо
function viewLocal(ms) {
  if ($('inkDialog').open) { Scene.setView($('inkStage'), inkView, ms); camSvg(ms); }
  renderZoomBar();
}
// Зрителям: предпросмотр, экраны — плавно за ms
function sendAir(v, ms) {
  airView = v ? { ...v } : null;
  Scene.setView(prevStage, airView, ms);
  if (typeof liveFollowing !== 'undefined' && liveFollowing) { syncInkButtons(); return; } // см. pushInk
  window.api.setView(airView, ms);
  Compose.progView({ view: airView, ms });
  syncInkButtons();
}
// Камера едет туда: в эфире — сразу и у зрителей, в подготовке — шагом в очередь (до «Готово»)
function setViewTo(v, ms) {
  if (ms == null) ms = zoomMsVal();
  clearTimeout(zoomPushT);
  inkView = clampView(v);
  // «По точкам»: движение камеры в окне — новая точка, зрители увидят его по щелчку на точке
  if (ptsOn() && $('inkDialog').open) { ptsRecordView(inkView); viewLocal(ms); return; }
  if (zoomLive()) sendAir(inkView, ms);
  else { inkPending.push({ t: 'view', v: inkView ? { ...inkView } : null }); drawInkSvg(); }
  viewLocal(ms);
}
// Выйти совсем: зрителям весь слайд, очередь и проигрывание — прочь
function viewReset(ms) {
  playTok++;
  airTok++;
  zoomCur = -1;
  inkView = null;
  sendAir(null, ms);
  ptsAir = ptsFindAir(0); // весь слайд без рисунка — это точка 0
  ptsPlaying = null;
  if (ptsOn() && $('inkDialog').open) inkView = clampView(ptsShown(ptsSel).v); // в окне — открытая точка
  viewLocal(ms);
}

// Рисунок в окне двигается вместе со слайдом
function camSvg(ms) {
  const { W, H } = outputSize();
  const g = $('inkCam');
  const v = inkView;
  g.style.transition = ms > 0 ? `transform ${ms}ms cubic-bezier(.45,0,.25,1)` : 'none';
  g.style.transform = v ? `translate(${(0.5 - v.x * v.z) * W}px, ${(0.5 - v.y * v.z) * H}px) scale(${v.z})` : '';
}

const zoomPts = () => (inkKey && zoomStore[inkKey]) || [];
function renderZoomBar() {
  $('zoomLevel').textContent = Math.round(camZ() * 100) + '%';
  $('zoomFit').disabled = !inkView;
  const po = ptsOn();
  $('zoomAdd').hidden = po;
  $('inkDialog').classList.toggle('prep', po);
  $('zoomLiveOn').setAttribute('aria-pressed', String(!po));
  $('zoomLiveOff').setAttribute('aria-pressed', String(po));
  if (po) {
    $('zoomNext').disabled = !ptsList().length;
    $('zoomClearPts').hidden = !ptsList().length;
    renderPts();
    if (typeof InkTl !== 'undefined') InkTl.render();
    return;
  }
  $('zoomPts').classList.remove('pts');
  if (typeof InkTl !== 'undefined') InkTl.render();
  const pts = zoomPts();
  $('zoomNext').disabled = !pts.length;
  $('zoomClearPts').hidden = !pts.length;
  $('zoomPts').replaceChildren(...pts.map((p, i) => {
    const b = Object.assign(document.createElement('button'), { className: 'zp', textContent: String(i + 1), title: `Точка ${i + 1}: ${p.z > 1.01 ? '×' + p.z.toFixed(1) : 'весь слайд'} — щелчок: плавно перелететь (клавиша ${i + 1}). Крестик или Delete — удалить, правая кнопка — заменить` });
    b.setAttribute('aria-pressed', String(i === zoomCur));
    b.addEventListener('click', () => zoomGo(i));
    // Крестик — удалить сразу, без вопросов (Ctrl+Z в окне — вернуть)
    const x = Object.assign(document.createElement('span'), { className: 'zp-x', textContent: '×', title: 'Удалить точку' });
    x.addEventListener('click', (e) => { e.stopPropagation(); zoomDelete(i); });
    b.append(x);
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showMenu(e, [
        { label: 'Заменить текущим крупным планом', fn: () => { pts[i] = inkView ? { ...inkView } : { x: 0.5, y: 0.5, z: 1 }; zoomStore[inkKey] = pts; saveZoomStore(); zoomCur = i; renderZoomBar(); } },
        { label: 'Удалить точку', key: 'Delete', fn: () => zoomDelete(i) },
        { label: 'Удалить все точки слайда', fn: zoomClearAll },
      ]);
    });
    return b;
  }));
}
function zoomSavePts(pts) {
  if (pts.length) zoomStore[inkKey] = pts; else delete zoomStore[inkKey];
  saveZoomStore();
  renderZoomBar();
}
function zoomDelete(i) {
  const pts = zoomPts().slice();
  if (!pts[i]) return;
  zoomUndo = { key: inkKey, pts: pts.slice() };
  pts.splice(i, 1);
  zoomCur = zoomCur === i ? -1 : zoomCur > i ? zoomCur - 1 : zoomCur;
  zoomSavePts(pts);
  flashStatus(`Точка ${i + 1} удалена. Ctrl+Z — вернуть`);
}
function zoomClearAll() {
  const pts = zoomPts();
  if (!pts.length) return;
  zoomUndo = { key: inkKey, pts: pts.slice() };
  zoomCur = -1;
  zoomSavePts([]);
  flashStatus(`Удалено точек: ${pts.length}. Ctrl+Z — вернуть`);
}
function zoomRestore() {
  if (!zoomUndo || zoomUndo.key !== inkKey) return false;
  const { pts } = zoomUndo;
  zoomUndo = null;
  zoomSavePts(pts);
  flashStatus('Точки возвращены');
  return true;
}
function zoomGo(i) {
  const pts = zoomPts();
  if (!pts[i]) return;
  zoomCur = i;
  setViewTo(pts[i]);
}
function zoomStep(d) {
  if (ptsOn()) { if (d > 0) ptsNext(); else ptsBack(); return; }
  const n = zoomPts().length;
  if (!n) { flashStatus('Точек нет: сделайте крупный план лупой и нажмите «Точка»'); return; }
  zoomGo(zoomCur < 0 ? (d > 0 ? 0 : n - 1) : (zoomCur + d + n) % n);
}
function zoomAdd() {
  if (!inkKey) return;
  const pts = zoomPts().slice();
  pts.push(inkView ? { ...inkView } : { x: 0.5, y: 0.5, z: 1 });
  zoomUndo = null;
  zoomCur = pts.length - 1;
  zoomSavePts(pts);
  flashStatus(`Точка ${pts.length} запомнена на этом слайде`);
}

// Рамка лупы — в координатах окна (не двигается вместе с камерой)
function drawZoomSel() {
  const g = $('inkSel');
  if (!zoomDrag || zoomDrag.t !== 'zoom') { g.replaceChildren(); return; }
  const { W, H } = outputSize();
  const [a, b] = [zoomDrag.a, zoomDrag.b];
  const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  r.setAttribute('class', 'zoom-sel');
  r.setAttribute('x', Math.min(a[0], b[0]) * W); r.setAttribute('y', Math.min(a[1], b[1]) * H);
  r.setAttribute('width', Math.abs(b[0] - a[0]) * W); r.setAttribute('height', Math.abs(b[1] - a[1]) * H);
  r.setAttribute('stroke-width', H / 300);
  g.replaceChildren(r);
}
// Отпустили лупу: рамка — увеличить её во весь экран; щелчок — ×2 к этой точке.
// Лупа «минус» (или Alt) — уменьшить в 2 раза от этого места (рамка не нужна)
function zoomFinish() {
  const { a, b, alt, out } = zoomDrag;
  const w = Math.abs(b[0] - a[0]);
  const h = Math.abs(b[1] - a[1]);
  zoomCur = -1;
  if (out || alt || (w < 0.015 && h < 0.015)) {
    if ((out || alt) && !inkView) { flashStatus('Уже весь слайд — меньше некуда'); return; }
    const c = toSlide((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    setViewTo({ x: c[0], y: c[1], z: camZ() * (out || alt ? 0.5 : 2) });
    return;
  }
  const p0 = toSlide(Math.min(a[0], b[0]), Math.min(a[1], b[1]));
  const p1 = toSlide(Math.max(a[0], b[0]), Math.max(a[1], b[1]));
  setViewTo({ x: (p0[0] + p1[0]) / 2, y: (p0[1] + p1[1]) / 2, z: Math.min(1 / (p1[0] - p0[0]), 1 / (p1[1] - p0[1])) });
}
// Клавиши + / − : ступенькой от центра того, что видно
function zoomBy(k) {
  if (k < 1 && !inkView) return;
  const c = inkView || { x: 0.5, y: 0.5 };
  zoomCur = -1;
  setViewTo({ x: c.x, y: c.y, z: camZ() * k });
}

// Ключ слайда: по нему рисунок и анимация находятся снова, когда к слайду возвращаются.
// Слайд презентации — по его id (content.sid): у повторов припева анимация у каждого своя, правка текста её не теряет.
// Без id (стих из «Библии», файл из медиапула) — по содержимому
const slideKey = (c) => (c.sid ? 's:' + c.sid : slideHash(c));
function slideHash(c) {
  const raw = c.type + '|' + (c.url || '') + '|' + (c.text || '') + '|' + (c.ref || '') + '|' +
    (c.verses ? c.verses.map((v) => v.n).join(',') : '') + '|' + (c.elements ? JSON.stringify(c.elements) : '');
  let h = 5381;
  for (let i = 0; i < raw.length; i++) h = ((h * 33) ^ raw.charCodeAt(i)) >>> 0;
  return h.toString(36) + raw.length.toString(36);
}

// Раньше ключ был только по содержимому, и анимация одного припева была у всех одинаковых. Один раз раздаём её слайдам:
// каждый получает свою копию. Старые записи остаются — их находят слайды без id. '~sid' — отметка «уже раздано»
function animToSids() {
  const stores = [[ptsStore, savePtsStore], [inkStore, saveInkStore], [zoomStore, saveZoomStore]].filter(([st]) => !st['~sid']);
  if (!stores.length) return;
  if (stores.some(([st]) => Object.keys(st).length)) {
    for (const it of Object.values(lib.items)) for (const s of it.slides || []) {
      if (['audio', 'live'].includes(s.k)) continue;
      const h = slideHash(Slides.content(s, {}));
      for (const [st] of stores) if (st[h] && !st['s:' + s.id]) st['s:' + s.id] = clone(st[h]);
    }
  }
  for (const [st, save] of stores) { st['~sid'] = 1; save(); }
}
// Слайд скопировали (Slides.copy) — у копии та же анимация, дальше своя
function animCopied(from, to) {
  for (const [st, save] of [[ptsStore, savePtsStore], [inkStore, saveInkStore], [zoomStore, saveZoomStore]]) {
    if (st['s:' + from]) { st['s:' + to] = clone(st['s:' + from]); save(); }
  }
}

// На экран и в предпросмотр — только показанное; animFrom — с какой фигуры прорисовать анимацией
// Возвращает, сколько мс идёт прорисовка (по предпросмотру)
// at — когда начинается каждая новая фигура, мс (группа шагов); нет — рисуются по очереди
function pushInk(animFrom, at) {
  const opts = Number.isInteger(animFrom) ? { animFrom, ...(at ? { at } : {}) } : undefined;
  const ms = Scene.setInk(prevStage, inkShapes, opts) || 0;
  // Слайд сменило другое окно (удалённый режим, renderer.js: liveFollow) — экраны его рисунок уже получили; своё не шлём,
  // иначе рисунок, начатый на планшете сразу после смены слайда, стирался бы
  if (typeof liveFollowing !== 'undefined' && liveFollowing) return ms;
  window.api.setInk(inkShapes, opts);
  Compose.progInk(opts && inkShapes && inkShapes.length ? { shapes: inkShapes, ...opts } : inkShapes);
  syncInkButtons();
  if ($('inkDialog').open) drawInkSvg();
  return ms;
}

// Включено (окно открыто, рисунок или крупный план на экране) — карандаш подсвечен, рядом крестик «выйти»
function syncInkButtons() {
  const on = inkShapes.length > 0 || $('inkDialog').open || !!airView;
  $('inkOpen').classList.toggle('on', on);
  $('inkClear').hidden = !on;
}

/* ----- «По точкам» (settings.animStep): NEXT над предпросмотром (и пробел в окне) — следующая точка у зрителей.
   Сколько осталось — цифрой на кнопке; точки слайда запоминаются (cp.animPts), NEXT работает и при закрытом окне */
function syncNextBtn() {
  if (inkOff) return; // кнопка NEXT — про слайд на экране, а окно сейчас про другой
  const n = Steps.left();
  $('animNext').hidden = !n && !(ptsList().length && ptsAir > 0);
  $('animNext').classList.toggle('ready', n > 0);
  $('animNextN').textContent = n ? String(n) : '';
}
function animNext() {
  if (Steps.play()) return true;
  if (!ptsList().length) { flashStatus('У этого слайда нет шагов анимации'); return false; }
  return ptsNext();
}
function setAnimStep(on) {
  // Включили, а подготовленное ещё ждёт «Готово» — показать его, чтобы не пропало
  if (on && inkPending.length) inkConfirm();
  settings.animStep = on;
  saveSettings();
  ptsAir = ptsFindAir(ptsAir);
  ptsPlaying = null;
  if ($('inkDialog').open) {
    if (on) ptsShowLocal(ptsList().length, 300);
    else { inkView = airView ? { ...airView } : null; viewLocal(300); drawInkSvg(); }
  }
  syncNextBtn();
  renderZoomBar();
  flashStatus(on ? 'Подготовка: каждое действие станет шагом этого слайда, зрители ничего не видят' : 'Сразу в эфир: зрители видят всё, что вы делаете');
}
$('animNext').addEventListener('click', animNext);
$('animNext').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  showMenu(e, [
    { label: 'Начать сначала', disabled: !ptsList().length, fn: () => ptsPlay(0) },
    { label: 'На шаг назад', disabled: ptsAir <= 0, fn: ptsBack },
  ]);
});
syncNextBtn();

// «Готово» / пробел: подготовленное проигрывается зрителям по порядку —
// движение камеры (ждём наплыв), подряд идущие рисунки (ждём прорисовку), снова камера…
function inkConfirm() {
  if (!inkPending.length) return false;
  const steps = inkPending;
  inkPending = [];
  const tok = ++playTok;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  (async () => {
    for (let i = 0; i < steps.length;) {
      if (tok !== playTok) return; // сменили слайд или вышли — дальше не играем
      if (steps[i].t === 'view') {
        const ms = zoomMsVal();
        sendAir(steps[i++].v, ms);
        if (i < steps.length) await sleep(ms + 120);
        continue;
      }
      const batch = [];
      while (i < steps.length && steps[i].t !== 'view') batch.push(steps[i++]);
      const from = inkShapes.length;
      inkShapes = inkShapes.concat(batch);
      rememberInk();
      const ms = pushInk(from);
      if (i < steps.length) await sleep(ms + 120);
    }
  })();
  if ($('inkDialog').open) drawInkSvg();
  return true;
}

function rememberInk(force) {
  if (!inkKey) return;
  // Рисунок «Сразу в эфир» живёт до смены слайда. Запомненные раньше рисунки (cp.ink) остаются, пока их не сотрут
  if (!force || !inkStore[inkKey]) return;
  if (inkShapes.length) inkStore[inkKey] = inkShapes; else delete inkStore[inkKey];
  saveInkStore();
}

function inkSlideChanged(content) {
  const key = content ? slideKey(content) : null;
  if (inkOff) {
    // Окно правит анимацию другого слайда — на экране своё: рисунок нового слайда, весь слайд; окно не трогаем
    if (key === inkOff.liveKey) return;
    inkOff.liveKey = key;
    inkAutoTok++;
    inkShapes = key && inkStore[key] ? clone(inkStore[key]) : [];
    inkPending = [];
    pushInk();
    airTok++;
    sendAir(null, 0);
    ptsPlaying = null;
    return;
  }
  if (key === inkKey) return; // тот же слайд (например, поменяли настройку) — рисунок остаётся
  inkAutoTok++; // новый слайд — анимация прошлого не доигрывается
  inkKey = key;
  inkShapes = key && inkStore[key] ? clone(inkStore[key]) : [];
  inkPending = [];
  inkDraft = null;
  pushInk();
  // Новый слайд — сразу целиком (крупный план прошлого слайда к нему не относится)
  zoomDrag = null;
  zoomUndo = null;
  ptsSel = ptsList().length; // «По точкам»: окно открывает последнюю точку — новое действие встанет в конец
  viewReset(0);
  syncNextBtn();
  if ($('inkDialog').open) {
    if (key) inkLayout(); else $('inkDialog').close();
  }
}

function inkWipeLive() {
  inkShapes = [];
  // Убрали и подготовленные движения камеры — камера окна к тому, что видят зрители
  if (inkPending.some((s) => s.t === 'view')) { inkView = airView ? { ...airView } : null; viewLocal(300); }
  inkPending = [];
  airTok++; // начатый показ шагов дальше не идёт
  ptsAir = ptsFindAir(0);
  ptsPlaying = null;
  syncNextBtn();
  rememberInk(true);
  pushInk();
}

// «Быстрая анимация» одного слайда из плейлиста или библиотеки — без вывода на экран
function openInkFor(item, slide) {
  if (!item || !slide) return;
  if ($('inkDialog').open) $('inkDialog').close();
  let content;
  try { content = contentOf(item, slide); } catch { return; }
  inkOff = { key: slideKey(content), content, liveKey: inkKey, item: item.id, sid: slide.id, name: item.name + (slide.label ? ' — ' + slide.label : '') };
  inkKey = inkOff.key;
  inkDraft = null;
  zoomDrag = null;
  ptsPlaying = null;
  ptsSel = ptsList().length;
  inkView = clampView(ptsShown(ptsSel).v);
  $('inkFor').textContent = '«' + inkOff.name + '»';
  // «Запуск» запоминается: у слайда без анимации — то, что выбирали в прошлый раз (settings.inkTrigLast);
  // слайду он запишется с первой точкой (пустой слайд значок анимации не получает)
  const fresh = !slide.animOn && !ptsList().length;
  const last = ['show', 'reclick'].includes(settings.inkTrigLast) ? settings.inkTrigLast : '';
  inkOff.trig = fresh ? last : null;
  $('inkTrig').disabled = false;
  $('inkTrig').value = fresh ? last : slide.animOn || '';
  $('inkDialog').classList.add('off');
  $('zoomMs').value = String(settings.zoomMs);
  if (!$('zoomMs').value) $('zoomMs').value = '1000';
  $('inkDialog').showModal();
  syncInkButtons();
  inkLayout();
}
// Слайд, про который сейчас окно: выбранный в списке или тот, что на экране (стих Библии и медиа — null)
function inkSlideRef() {
  if (inkOff) { const item = lib.items[inkOff.item]; const slide = item && item.slides.find((x) => x.id === inkOff.sid); return slide ? { item, slide } : null; }
  if (bShown || !plShown) return null;
  const x = entryByKey(plShown.key, keyView(plShown.view));
  const slide = x && x.item.slides.find((s) => s.id === plShown.sid);
  return slide && slide.k !== 'audio' ? { item: x.item, slide } : null;
}
// Когда запускать анимацию этого слайда (поле «Запуск» в окне)
$('inkTrig').addEventListener('change', () => {
  const ref = inkSlideRef();
  if (!ref) return;
  const { item, slide: sl } = ref;
  const v = $('inkTrig').value;
  settings.inkTrigLast = v; // следующие слайды откроются с этим же запуском
  saveSettings();
  if (inkOff) inkOff.trig = null;
  if (v) sl.animOn = v; else delete sl.animOn;
  touched(item);
  syncNextBtn();
  if (typeof renderService === 'function') renderService();
  flashStatus({ show: 'Анимация начнётся сама, как только слайд покажут', reclick: 'Анимация — по второму щелчку по слайду, когда он уже на экране', '': 'Анимация — по «Дальше»: пробел, → или пульт' }[v]);
});

/* Запуск анимации слайда (slide.animOn): все части по порядку у зрителей. Сменили слайд — не доигрывается (inkAutoTok) */
async function inkPlayAll(delay = 0) {
  const tok = ++inkAutoTok;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  if (delay) await sleep(delay);
  const n = ptsList().length;
  if (!n || inkOff) return false;
  for (let k = Math.max(1, ptsAir + 1); k <= ptsList().length; k = InkSteps.secEnd(ptsList(), k) + 1) {
    if (tok !== inkAutoTok || inkOff) return false;
    const { end } = InkSteps.plan(ptsList(), k, InkTl.durOf);
    ptsPlay(k);
    await sleep(end + 340); // 0,07 с — поставить прошлое, 0,12 с — начало рисунка, 0,15 с — передышка
  }
  return true;
}
// playlist.js: слайд только что показали
function inkSlideShown(slide) {
  if (slide && slide.animOn === 'show') inkPlayAll(450); // после перехода слайда
  syncNextBtn();
}
// playlist.js: щёлкнули по слайду, который уже на экране; true — анимация пошла
function inkSlideReclick(slide) {
  if (!slide || slide.animOn !== 'reclick' || inkOff) return false;
  const n = ptsList().length;
  if (!n || ptsAir >= n) return false;
  inkPlayAll(0);
  return true;
}

function openInk() {
  if (inkOff && $('inkDialog').open) $('inkDialog').close();
  if (!liveBuild) { showNotice('Сначала выведите слайд на экран, потом увеличивайте и рисуйте поверх него', true); return; }
  const ref = inkSlideRef();
  $('inkTrig').value = (ref && ref.slide.animOn) || '';
  $('inkTrig').disabled = !ref;
  $('zoomMs').value = String(settings.zoomMs);
  if (!$('zoomMs').value) $('zoomMs').value = '1000';
  // «По точкам»: открыть последнюю точку слайда
  if (ptsOn()) { ptsSel = ptsList().length; inkView = clampView(ptsShown(ptsSel).v); }
  $('inkDialog').showModal();
  syncInkButtons();
  inkLayout();
}

// Большая копия экрана в окне рисования
function inkLayout() {
  const { W, H } = outputSize();
  const stage = $('inkStage');
  stage.style.width = W + 'px';
  stage.style.height = H + 'px';
  const area = $('inkArea');
  const s = Math.min(area.clientWidth / W, area.clientHeight / H) || 0.1;
  const left = (area.clientWidth - W * s) / 2;
  const top = (area.clientHeight - H * s) / 2;
  stage.style.transform = `scale(${s})`;
  stage.style.left = left + 'px';
  stage.style.top = top + 'px';
  const svg = $('inkSvg');
  Object.assign(svg.style, { left: left + 'px', top: top + 'px', width: W * s + 'px', height: H * s + 'px' });
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  if (inkOff) { Scene.clear(stage); Scene.show(stage, { ...inkOff.content, sound: false }, { type: 'none', ms: 0 }); } // один слайд, не экран
  else paintLayers(stage); // все слои: источник, медиа и слайд — как на экране
  Scene.setView(stage, inkView, 0);
  camSvg(0);
  renderZoomBar();
  drawInkSvg();
}
new ResizeObserver(() => { if ($('inkDialog').open) inkLayout(); }).observe($('inkArea'));

// В окне рисования видно всё: показанное и подготовленное (оно с пунктирной рамкой-подсказкой)
// Узлы рисунка в окне по порядку фигур (маркер по тексту лежит под буквами в #inkStage, остальное — в #inkCam)
let inkNodeList = [];
function inkPaint(shapes, prepFrom = Infinity) {
  const { W, H } = outputSize();
  const isU = (s) => s && s.t === 'mt';
  const under = Scene.inkUnder ? Scene.inkUnder($('inkStage'), shapes.filter(isU), shapes.filter((s, i) => isU(s) && i < prepFrom).length, W, H) : [];
  let u = 0;
  inkNodeList = shapes.map((s, i) => {
    if (Scene.inkUnder && isU(s)) return under[u++] || null;
    const n = Scene.shapeNode(s, W, H);
    if (n && i >= prepFrom) n.classList.add('ink-prep');
    return n;
  });
  // Текста на слайде нет (маркер не лёг под буквы) — рисуем поверх, как раньше
  const lost = inkNodeList.filter((n, i) => n && isU(shapes[i]) && !n.isConnected);
  $('inkCam').replaceChildren(...inkNodeList.filter((n, i) => n && (!isU(shapes[i]) || lost.includes(n))));
}
function drawInkSvg() {
  if (ptsOn()) {
    // «По точкам»: в окне — открытая точка (её рисунок), а не то, что у зрителей
    inkPaint(ptsShown(ptsSel).s.concat(inkDraft ? [inkDraft] : []));
    const np = InkSteps.blocks(ptsList()).length;
    const cur = ptsNum(ptsSel);
    if (inkOff) {
      $('inkState').textContent = np ? `Точка ${cur} из ${np}. Зрители ничего не видят: щелчок по точке — посмотреть переход здесь` : 'Увеличивайте, двигайте, рисуйте, выделяйте маркером — каждое действие станет точкой анимации этого слайда';
      $('inkState').classList.toggle('on', !!ptsPlaying);
      return;
    }
    $('inkState').textContent = np
      ? `Шаг ${cur} из ${np}. Зрители не видят. Пробел или «Дальше» — показать зрителям следующий шаг`
      : 'Подготовка: увеличивайте, двигайте, рисуйте — каждое действие станет шагом. Зрители ничего не видят';
    $('inkState').classList.toggle('on', !!ptsPlaying);
    return;
  }
  // Шаги камеры в очереди не рисуются (shapeNode их пропускает)
  inkPaint(inkShapes.concat(inkPending, inkDraft ? [inkDraft] : []), inkShapes.length);
  const nv = inkPending.filter((s) => s.t === 'view').length;
  const n = inkPending.length - nv;
  const parts = [n ? `рисунков: ${n}` : '', nv ? `движений камеры: ${nv}` : ''].filter(Boolean).join(', ');
  $('inkState').textContent = parts ? `Подготовлено — ${parts}. Зрители пока не видят. «Готово» или пробел — проиграть по порядку.`
    : 'Зрители видят всё сразу. При смене слайда пропадёт';
  $('inkState').classList.toggle('on', !!parts);
}

// Где мышь в окне (доли видимого)
function inkFrac(e) {
  const r = $('inkSvg').getBoundingClientRect();
  return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))];
}
// Где мышь на слайде (с учётом крупного плана)
function inkPoint(e) {
  const [x, y] = toSlide(...inkFrac(e));
  return [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))];
}

$('inkSvg').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (e.button !== 0) return;
  $('inkSvg').setPointerCapture(e.pointerId);
  if (inkTool === 'zoom' || inkTool === 'zoomout') { const f = inkFrac(e); zoomDrag = { t: 'zoom', a: f, b: f, alt: e.altKey, out: inkTool === 'zoomout' }; drawZoomSel(); return; }
  if (inkTool === 'pan') {
    if (!inkView) { flashStatus('Сначала увеличьте: «Лупа» — обведите рамкой, что показать крупно'); return; }
    clearTimeout(zoomPushT);
    zoomDrag = { t: 'pan', a: inkFrac(e), v: { ...inkView } };
    $('inkSvg').classList.add('drag');
    return;
  }
  const p = inkPoint(e);
  const mk = inkTool === 'mk';
  // При увеличении линия на экране той же толщины, что без него
  const w = (mk ? MK_WIDTH[inkWidth] : inkWidth) / camZ();
  inkDraft = { t: inkTool, c: mk ? mkColor : inkColor, o: inkOpOf(mk), w, p: inkTool === 'pen' || mk ? [p] : [p, p] };
  drawInkSvg();
});
$('inkSvg').addEventListener('pointermove', (e) => {
  if (zoomDrag) {
    const f = inkFrac(e);
    if (zoomDrag.t === 'zoom') { zoomDrag.b = f; drawZoomSel(); return; }
    const v = zoomDrag.v;
    inkView = clampView({ x: v.x - (f[0] - zoomDrag.a[0]) / v.z, y: v.y - (f[1] - zoomDrag.a[1]) / v.z, z: v.z });
    zoomDrag.moved = true;
    zoomCur = -1;
    viewLocal(0);
    return;
  }
  if (!inkDraft) return;
  const p = inkPoint(e);
  if (inkDraft.t === 'pen' || inkDraft.t === 'mk') {
    const last = inkDraft.p[inkDraft.p.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.002 / camZ()) return;
    inkDraft.p.push(p);
  } else inkDraft.p[1] = p;
  drawInkSvg();
});

// Маркер ведут вдоль строки: если рука почти не уходила вверх-вниз — полоса выравнивается в ровную
function straightenMarker(s) {
  const W = outputSize().W / outputSize().H; // ширина экрана в долях высоты
  const ys = s.p.map((p) => p[1]);
  const xs = s.p.map((p) => p[0]);
  const dx = (Math.max(...xs) - Math.min(...xs)) * W;
  if (s.p.length < 2 || Math.max(...ys) - Math.min(...ys) > s.w * 0.8 || dx < s.w) return;
  const y = ys.reduce((a, b) => a + b, 0) / ys.length;
  const [a, b] = [s.p[0][0], s.p[s.p.length - 1][0]];
  s.p = [[a, y], [b, y]];
}

// Маркер по тексту: слова слайда, через которые прошла полоса, — по строкам, точно по их границам.
// Возвращает фигуру 'mt' или null, если текста под полосой нет (картинка, текст на фото).
// stage/box/view — где искать слова: по умолчанию окно рисования; пульт с телефона — «Предпросмотр» (remote.js)
function markerOnText(s, stage = $('inkStage'), box = $('inkSvg').getBoundingClientRect(), view = inkView) {
  if (!box.width || !box.height) return null;
  const toSlide = (fx, fy) => (view ? [view.x + (fx - 0.5) / view.z, view.y + (fy - 0.5) / view.z] : [fx, fy]);
  const camZ = () => (view ? view.z : 1);
  // Точки почаще — чтобы при быстром движении короткие слова («и», «в») не проскакивали
  const pts = [];
  s.p.forEach((p, i) => {
    const q = s.p[i - 1];
    const n = q ? Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / (0.003 / camZ())) : 1;
    for (let k = 1; k <= n; k++) pts.push(q ? [q[0] + (p[0] - q[0]) * k / n, q[1] + (p[1] - q[1]) * k / n] : p);
  });
  const hit = [];
  const walk = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node; (node = walk.nextNode());) {
    for (const m of node.data.matchAll(/\S+/g)) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      for (const rc of range.getClientRects()) {
        if (rc.width < 1 || rc.height < 1) continue;
        // Рамка слова на экране окна → на слайде (при крупном плане слова увеличены)
        const [x0, y0] = toSlide((rc.left - box.left) / box.width, (rc.top - box.top) / box.height);
        const [x1, y1] = toSlide((rc.right - box.left) / box.width, (rc.bottom - box.top) / box.height);
        const r = [x0, y0, x1, y1];
        const pad = (r[3] - r[1]) * 0.2; // чуть выше или ниже строки — тоже попали
        if (pts.some(([x, y]) => x >= r[0] && x <= r[2] && y >= r[1] - pad && y <= r[3] + pad)) hit.push(r);
      }
    }
  }
  if (!hit.length) return null;
  // Слова одной строки — в одну полосу (с пробелами между ними)
  const lines = [];
  for (const w of hit.sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
    const cy = (w[1] + w[3]) / 2;
    const L = lines.find((l) => cy > l[1] && cy < l[3]);
    if (L) { L[0] = Math.min(L[0], w[0]); L[1] = Math.min(L[1], w[1]); L[2] = Math.max(L[2], w[2]); L[3] = Math.max(L[3], w[3]); } else lines.push([...w]);
  }
  const k = box.height / box.width; // поля по бокам — в долях ширины
  return { t: 'mt', c: s.c, ...(s.o != null ? { o: s.o } : {}), l: lines.map(([x0, y0, x1, y1]) => { const h = y1 - y0; return [x0 - h * 0.12 * k, x1 + h * 0.12 * k, (y0 + y1) / 2, h]; }) };
}

const inkEnd = () => {
  if (zoomDrag) {
    const d = zoomDrag;
    if (d.t === 'zoom') zoomFinish();
    zoomDrag = null;
    drawZoomSel();
    $('inkSvg').classList.remove('drag');
    if (d.t === 'pan' && d.moved) setViewTo(inkView); // зрители плавно переезжают (или шаг в подготовку)
    return;
  }
  if (!inkDraft) return;
  if (inkDraft.t === 'mk') inkDraft = markerOnText(inkDraft) || (straightenMarker(inkDraft), inkDraft);
  if (ptsOn()) { const d = inkDraft; inkDraft = null; ptsRecord(d); drawInkSvg(); return; } // рисунок — новая точка
  // «Сразу в эфир»: отпустили — у зрителей рисунок прочертился
  const from = inkShapes.length;
  inkShapes = inkShapes.concat(inkDraft);
  inkDraft = null;
  pushInk(from);
  drawInkSvg();
};
$('inkSvg').addEventListener('pointerup', inkEnd);
$('inkSvg').addEventListener('pointercancel', inkEnd);

// Отменить: сначала подготовленное, потом уже показанное.
// Отменили шаг камеры — камера в окне возвращается к прошлому подготовленному виду (или к тому, что у зрителей)
function inkUndo() {
  if (ptsOn()) { ptsUndo(); return; } // «По точкам» — отменить последнее изменение точек
  if (inkPending.length) {
    const s = inkPending.pop();
    if (s.t === 'view') {
      const prev = inkPending.filter((x) => x.t === 'view').pop();
      inkView = prev ? clampView(prev.v) : airView ? { ...airView } : null;
      zoomCur = -1;
      viewLocal(400);
    }
    drawInkSvg();
    return;
  }
  inkShapes.pop();
  rememberInk(true);
  pushInk();
}
$('inkUndo').addEventListener('click', inkUndo);
$('inkWipe').addEventListener('click', inkWipeLive);
// Крестик: выйти из быстрой анимации — окно закрыть, рисунок убрать, плавно вернуть весь слайд
$('inkClear').addEventListener('click', () => {
  if ($('inkDialog').open) $('inkDialog').close();
  inkWipeLive();
  viewReset(zoomMsVal());
});

// Колесо мыши — плавное увеличение к курсору (точка под мышью остаётся на месте); зрителям — когда колесо остановится
$('inkArea').addEventListener('wheel', (e) => {
  e.preventDefault();
  const f = inkFrac(e);
  const c = toSlide(...f);
  const z = Math.max(1, Math.min(ZOOM_MAX, camZ() * Math.exp(-e.deltaY * 0.0015)));
  inkView = clampView({ x: c[0] - (f[0] - 0.5) / z, y: c[1] - (f[1] - 0.5) / z, z });
  zoomCur = -1;
  viewLocal(0);
  clearTimeout(zoomPushT);
  zoomPushT = setTimeout(() => setViewTo(inkView), 250);
}, { passive: false });
$('zoomFit').addEventListener('click', () => { zoomCur = -1; setViewTo(null); });
$('zoomAdd').addEventListener('click', zoomAdd);
$('zoomClearPts').addEventListener('click', () => (ptsOn() ? ptsClear() : zoomClearAll()));
$('zoomLiveOn').addEventListener('click', () => { if (settings.animStep) setAnimStep(false); });
$('zoomLiveOff').addEventListener('click', () => { if (!settings.animStep) setAnimStep(true); });
$('zoomNext').addEventListener('click', () => zoomStep(1));
$('zoomMs').addEventListener('change', () => { settings.zoomMs = Number($('zoomMs').value) || 1000; saveSettings(); });
$('inkOpen').addEventListener('click', openInk);
$('inkDone').addEventListener('click', () => { inkConfirm(); $('inkDialog').close(); });
$('inkDialog').addEventListener('keydown', (e) => {
  // Ctrl+Z: сначала вернуть только что удалённые точки, иначе — отменить рисунок / шаг
  if (e.ctrlKey && e.code === 'KeyZ') { e.preventDefault(); if (ptsOn() || !zoomRestore()) inkUndo(); }
  // Крупный план: 1–9 — к точке, 0 — весь слайд, P — запомнить точку, Delete — удалить текущую точку,
  // + / − — ближе / дальше, стрелки / PageUp-PageDown — по точкам
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) && e.target.type !== 'radio';
  if (!e.ctrlKey && !e.altKey && !e.metaKey && !typing) {
    const dg = /^(Digit|Numpad)([0-9])$/.exec(e.code);
    let ok = true;
    // «По точкам»: цифра — показать эту точку зрителям, Delete — удалить открытую, P не нужна (точки ставятся сами)
    if (ptsOn() && (dg || e.code === 'KeyP' || e.code === 'Delete')) {
      if (dg) { const b = Number(dg[2]) ? InkSteps.blocks(ptsList())[Number(dg[2]) - 1] : { first: 0 }; if (b) ptsPlayLocal(b.first); }
      else if (e.code === 'KeyP') flashStatus('По точкам: точки ставятся сами — каждое действие становится точкой');
      else if (ptsSel > 0) ptsDelete(ptsSel);
    } else if (dg && dg[2] === '0') { zoomCur = -1; setViewTo(null); } else if (dg) zoomGo(Number(dg[2]) - 1);
    else if (e.code === 'KeyP') zoomAdd();
    else if (e.code === 'Delete') { if (zoomCur >= 0) zoomDelete(zoomCur); else flashStatus('Сначала выберите точку (щелчок по номеру)'); }
    else if (e.code === 'Equal' || e.code === 'NumpadAdd') zoomBy(1.5);
    else if (e.code === 'Minus' || e.code === 'NumpadSubtract') zoomBy(1 / 1.5);
    else if (e.code === 'ArrowRight' || e.code === 'PageDown') zoomStep(1);
    else if (e.code === 'ArrowLeft' || e.code === 'PageUp') zoomStep(-1);
    else ok = false;
    if (ok) { e.preventDefault(); e.stopPropagation(); return; }
  }
  // Пробел — показать подготовленное, окно остаётся открытым
  if (e.code === 'Space' && !e.ctrlKey && !e.altKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
    e.preventDefault();
    // Подготовленного нет, а шаги ждут NEXT — пробел и есть NEXT
    if (ptsOn()) ptsNext();
    else flashStatus('Зрители и так всё видят. Чтобы показывать по шагам, выберите «Подготовить»');
  }
});
// Щелчок мимо окна (по затемнению) — закрыть, как Esc. Только если и нажали, и отпустили снаружи:
// рисунок, начатый в окне и уведённый за край, окно не закрывает
let inkOutDown = false;
const inkOutside = (e) => {
  if (e.target !== $('inkDialog')) return false;
  const r = $('inkDialog').getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
};
$('inkDialog').addEventListener('pointerdown', (e) => { inkOutDown = e.button === 0 && inkOutside(e); });
$('inkDialog').addEventListener('click', (e) => {
  const out = inkOutDown && inkOutside(e);
  inkOutDown = false;
  if (out) $('inkDialog').close();
});
$('inkDialog').addEventListener('close', () => {
  if (ptsDrag) { ptsDrag = null; renderZoomBar(); } // закрыли, пока точку тянули, — она остаётся на месте
  if (Scene.inkUnder) Scene.inkUnder($('inkStage'), []);
  Scene.clear($('inkStage'));
  const ptsWas = !!inkOff || ptsOn(); // точки могли поменяться — значки анимации в ленте заново
  if (inkOff) { // анимация слайда без показа — окно снова про то, что на экране
    inkKey = inkOff.liveKey;
    inkOff = null;
    playTok++;
    ptsPlaying = null;
    ptsSel = ptsList().length;
    ptsAir = ptsFindAir(ptsAir);
    $('inkDialog').classList.remove('off');
    syncNextBtn();
    renderZoomBar();
  }
  if (ptsWas) renderService(); // значок анимации у слайдов в ленте (quickedit.js: animBadge)
  // Закрыли без «Готово» — неподтверждённое так и не показали
  if (inkPending.length) flashStatus(`Не показано и убрано: ${inkPending.length} (не нажали «Готово»)`);
  inkPending = [];
  inkDraft = null;
  clearTimeout(zoomPushT);
  // Камера окна снова совпадает с тем, что видят зрители (подготовленное движение не показали)
  inkView = airView ? { ...airView } : null;
  syncInkButtons();
});

// У маркера своя палитра (яркие полупрозрачные), у остальных инструментов — своя
function setInkTool(tool) {
  inkTool = tool;
  document.querySelectorAll('#inkTools button, #zoomTools button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
  $('inkSvg').classList.toggle('tool-zoom', tool === 'zoom');
  $('inkSvg').classList.toggle('tool-zoomout', tool === 'zoomout');
  $('inkSvg').classList.toggle('tool-pan', tool === 'pan');
  renderInkColors();
}
function setInkWidth(w) {
  inkWidth = w;
  document.querySelectorAll('#inkWidths button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.w) === w)));
}
// quiet — только отметить выбранный (пока крутят палитру, кнопки не пересоздаём — окно «Цвета» держится за свою)
function setInkColor(c, quiet) {
  if (inkTool === 'mk') mkColor = c; else inkColor = c;
  if (!quiet) { renderInkColors(); return; }
  let hit = false;
  $('inkColors').querySelectorAll('.swatch[data-c]').forEach((b) => { const on = b.dataset.c === c; hit = hit || on; b.setAttribute('aria-pressed', String(on)); });
  const more = $('inkColors').querySelector('.swatch.more');
  if (more) { more.setAttribute('aria-pressed', String(!hit)); const m = `color-mix(in srgb, ${c} calc(var(--ink-op, 1) * 100%), transparent)`; more.firstChild.style.background = hit ? '' : `linear-gradient(${m}, ${m}), var(--panel)`; }
}
// Свои цвета из палитры — последние 4 рядом с готовыми (у ручки и маркера общие)
if (!Array.isArray(settings.inkRecent)) settings.inkRecent = [];
// Готовые цвета, убранные из ряда (× или правый щелчок) — «Вернуть стандартные цвета» возвращает
if (!Array.isArray(settings.inkHidden)) settings.inkHidden = [];
function inkColorDrop(c) {
  const own = settings.inkRecent.includes(c);
  if (own) settings.inkRecent = settings.inkRecent.filter((x) => x !== c);
  else if (!settings.inkHidden.includes(c)) settings.inkHidden = settings.inkHidden.concat(c);
  // Убрали выбранный — выбирается первый оставшийся
  const cur = inkTool === 'mk' ? mkColor : inkColor;
  saveSettings();
  if (cur === c) {
    const base = (inkTool === 'mk' ? MK_COLORS : INK_COLORS).filter((x) => !settings.inkHidden.includes(x));
    const next = base.concat(settings.inkRecent)[0];
    if (next) { setInkColor(next); return; }
  }
  renderInkColors();
}
function inkColorsReset() {
  settings.inkHidden = [];
  saveSettings();
  renderInkColors();
}
function inkColorMenu(e, c) {
  e.preventDefault();
  const base = inkTool === 'mk' ? MK_COLORS : INK_COLORS;
  const hidden = settings.inkHidden.filter((x) => base.includes(x)).length;
  showMenu(e, [
    ...(c ? [{ label: 'Удалить цвет', key: 'Delete', fn: () => inkColorDrop(c) }] : []),
    ...(settings.inkRecent.length ? [{ label: 'Удалить все свои цвета', fn: () => { settings.inkRecent = []; saveSettings(); renderInkColors(); } }] : []),
    ...(hidden ? [{ label: `Вернуть стандартные цвета (${hidden})`, fn: inkColorsReset }] : []),
  ]);
}
function inkRecentAdd(c) {
  if (c && settings.inkHidden.includes(c)) { settings.inkHidden = settings.inkHidden.filter((x) => x !== c); saveSettings(); } // убранный готовый выбрали снова — вернулся
  if (!c || INK_COLORS.includes(c) || MK_COLORS.includes(c)) return;
  settings.inkRecent = [c, ...settings.inkRecent.filter((x) => x !== c)].slice(0, 4);
  saveSettings();
}
// Ряд цветов с анимацией (colorfly.js): новый свой цвет прилетает из окна «Цвета», соседи отъезжают
const inkRow = typeof ColorFly !== 'undefined' ? ColorFly.row($('inkColors')) : null;
function renderInkColors(hold = null) {
  const mk = inkTool === 'mk';
  const cur = mk ? mkColor : inkColor;
  const base = mk ? MK_COLORS : INK_COLORS;
  $('inkColors').classList.toggle('mk', mk);
  const shownBase = base.filter((c) => !settings.inkHidden.includes(c));
  const list = shownBase.concat(settings.inkRecent.filter((c) => !base.includes(c)));
  const btns = list.map((c, i) => {
    const b = Object.assign(document.createElement('button'), { className: 'swatch' + (i >= shownBase.length ? ' own' : ''), title: mk ? 'Цвет маркера. Правый щелчок — удалить' : 'Цвет. Правый щелчок — удалить' });
    b.dataset.c = c;
    b.dataset.cfk = c;
    b.style.backgroundColor = `color-mix(in srgb, ${c} calc(var(--ink-op, 1) * 100%), transparent)`;
    b.setAttribute('aria-pressed', String(c === cur));
    b.addEventListener('click', () => { const was = c === (inkTool === 'mk' ? mkColor : inkColor); setInkColor(c); if (inkRow && !was) inkRow.pick(inkRow.el(c)); });
    b.addEventListener('contextmenu', (e) => inkColorMenu(e, c));
    // × под мышью — убрать цвет из ряда
    const x = Object.assign(document.createElement('span'), { className: 'sw-x', textContent: '×', title: 'Удалить цвет' });
    x.addEventListener('click', (e) => { e.stopPropagation(); inkColorDrop(c); });
    b.append(x);
    return b;
  });
  // Палитра — то же окно «Цвета», что во всей программе (спектр, яркость, HEX, пипетка…)
  const more = Object.assign(document.createElement('button'), { className: 'swatch more', title: 'Другой цвет: палитра' });
  more.dataset.cfk = '+';
  more.append(document.createElement('i'));
  const own = !list.includes(cur);
  more.setAttribute('aria-pressed', String(own));
  const op = inkOpOf(mk);
  if (own) { const m = `color-mix(in srgb, ${cur} calc(var(--ink-op, 1) * 100%), transparent)`; more.firstChild.style.background = `linear-gradient(${m}, ${m}), var(--panel)`; }
  more.title = `Другой цвет и прозрачность: палитра (непрозрачность {0}%)`.replace('{0}', Math.round(op * 100));
  more.addEventListener('contextmenu', (e) => inkColorMenu(e, null));
  // Прозрачность видна на кружках выбранного инструмента
  $('inkColors').style.setProperty('--ink-op', String(op));
  more.addEventListener('click', () => {
    const pick = () => (inkTool === 'mk' ? mkColor : inkColor);
    const mkNow = inkTool === 'mk';
    ColorPicker.open({
      hex: pick(),
      op: inkOpOf(mkNow),
      at: more,
      onInput: (h, o) => {
        if (o != null) { settings[mkNow ? 'mkOp' : 'inkOp'] = Math.max(0.05, Math.min(1, o)); saveSettings(); $('inkColors').style.setProperty('--ink-op', String(inkOpOf(mkNow))); }
        setInkColor(h, true);
      },
      // закрыли — цвет прилетает на своё место в ряду (новый свой — в конец, остальные отъезжают)
      onClose: () => {
        const c = pick();
        const had = $('inkColors').querySelector(`.swatch[data-cfk="${CSS.escape(c)}"]`);
        inkRecentAdd(c);
        renderInkColors(had ? null : c);
      },
      flyTo: () => (inkRow && (inkRow.el(pick()) || inkRow.el('+'))),
      onLand: () => { if (inkRow) inkRow.land(pick()); },
    });
  });
  if (inkRow) inkRow.before();
  $('inkColors').replaceChildren(...btns, more);
  if (inkRow) inkRow.after({ hold });
}
document.querySelectorAll('#inkTools button, #zoomTools button').forEach((b) => b.addEventListener('click', () => setInkTool(b.dataset.tool)));
document.querySelectorAll('#inkWidths button').forEach((b) => b.addEventListener('click', () => setInkWidth(Number(b.dataset.w))));
setInkTool('pen');
setInkColor(inkColor);
setInkWidth(inkWidth);

/* ===== Медиапул: закреплённые папки компьютера ===== */

if (!Array.isArray(settings.poolFolders)) settings.poolFolders = [];
const baseName = (p) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
const parentDir = (p) => {
  const up = p.replace(/[\\/]+$/, '').replace(/[\\/][^\\/]*$/, '');
  return /^[A-Za-z]:$/.test(up) ? up + '\\' : up;
};
let poolData = { dirs: [], files: [] };
const poolSeen = new Map(); // папка → её список (открывается мгновенно)
let poolWatched = null; // за какой папкой следит main.js (pool:watch)
let poolDrag = null; // { paths, until } — какие файлы сейчас тянут из медиапула
// Тянут файл из медиапула (бросок разбирает poolDrop)
const isPoolDrag = (e) => !!poolDrag && Date.now() < poolDrag.until && e.dataTransfer.types.includes('Files');
// Выделенные файлы медиапула (Ctrl/Shift+щелчок, Ctrl+A, рамка мышью) — тянутся в список все сразу
let poolSel = new Set();
let poolAnchor = null; // от какого файла считать Shift+щелчок
const poolTiles = () => [...$('poolGrid').querySelectorAll('.pf[data-path]')];
function poolSelShow() {
  for (const t of poolTiles()) t.classList.toggle('sel', poolSel.has(t.dataset.path));
}
function poolSelSet(paths) {
  poolSel = new Set(paths);
  poolSelShow();
}
// Выделенные — в порядке, как лежат в папке
const poolSelPaths = () => poolTiles().map((t) => t.dataset.path).filter((p) => poolSel.has(p));
const poolSelFiles = () => { const ps = new Set(poolSelPaths()); return poolData.files.filter((f) => ps.has(f.path)); };

// Если среди добавленных файлов есть тот, что перетащили из медиапула, — запомнить ему способ вписывания
function markPoolFit(items) {
  if (!poolDrag || Date.now() > poolDrag.until || !items) return;
  for (const i of items) if (poolDrag.paths.includes(i.path) && (i.type === 'image' || i.type === 'video')) i.fit = fitPool(i.path);
  poolDrag = null;
}

function applyPool() {
  $('pool').hidden = !settings.poolOpen;
  $('pool').style.height = (settings.poolH || 240) + 'px';
  $('poolToggle').classList.toggle('on-soft', !!settings.poolOpen);
}

function togglePool() {
  settings.poolOpen = !settings.poolOpen;
  saveSettings();
  applyPool();
  if (settings.poolOpen) renderPool();
}

function renderPoolFolders() {
  const box = $('poolFolders');
  box.replaceChildren();
  for (const f of settings.poolFolders) {
    const row = Object.assign(document.createElement('div'), { className: 'svc-row' + (settings.poolCur && settings.poolCur.startsWith(f) ? ' cur' : ''), title: f, tabIndex: 0 });
    row.append(document.createTextNode('📁 ' + baseName(f)));
    const del = Object.assign(document.createElement('button'), { className: 'remove', textContent: '×', title: 'Открепить папку (файлы не удаляются)' });
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      settings.poolFolders = settings.poolFolders.filter((x) => x !== f);
      if (settings.poolCur && settings.poolCur.startsWith(f)) settings.poolCur = settings.poolFolders[0] || '';
      saveSettings();
      renderPool();
    });
    row.append(del);
    row.addEventListener('click', () => poolOpenDir(f));
    box.append(row);
  }
  if (!settings.poolFolders.length) {
    box.append(Object.assign(document.createElement('p'), { className: 'svc-tip', textContent: 'Нажмите «＋», чтобы закрепить папку с фото, видео или музыкой.' }));
  }
}

function poolOpenDir(dir) {
  if (dir !== settings.poolCur) { poolSel = new Set(); poolAnchor = null; }
  settings.poolCur = dir;
  saveSettings();
  $('poolFilter').value = '';
  renderPool();
}

async function renderPool() {
  renderPoolFolders();
  const cur = settings.poolCur || settings.poolFolders[0] || '';
  $('poolPath').textContent = cur;
  $('poolPath').title = cur;
  // Выше закреплённой папки не поднимаемся
  $('poolUp').disabled = !cur || settings.poolFolders.some((f) => f.replace(/[\\/]+$/, '') === cur.replace(/[\\/]+$/, ''));
  if (poolWatched !== cur && window.api.poolWatch) { poolWatched = cur; window.api.poolWatch(cur); }
  if (!cur) { poolData = { dirs: [], files: [] }; drawPoolGrid(''); return; }
  // Уже открывали эту папку — сразу показываем, что было, потом сверяем с диском
  const old = poolSeen.get(cur);
  if (old) { poolData = old; drawPoolGrid(''); }
  const res = await window.api.poolList(cur);
  if ((settings.poolCur || settings.poolFolders[0] || '') !== cur) return; // пока читали, открыли другую папку
  poolSeen.delete(cur);
  poolSeen.set(cur, res);
  if (poolSeen.size > 40) poolSeen.delete(poolSeen.keys().next().value); // давние папки — из памяти
  if (old && res.ok && JSON.stringify(res) === JSON.stringify(old)) return;
  poolData = res;
  drawPoolGrid(res.ok ? '' : `Не удалось открыть: ${res.error}`);
}

/* Порядок файлов медиапула: settings.poolSort — 'new' (по умолчанию), 'name', 'size'; settings.poolSortRev — наоборот */
const POOL_SORTS = [
  { k: 'new', label: 'Недавно добавленные', short: 'Новые', rev: 'Старые' },
  { k: 'name', label: 'По имени', short: 'А–Я', rev: 'Я–А' },
  { k: 'size', label: 'По размеру', short: 'Большие', rev: 'Маленькие' },
];
const poolSortKey = () => (POOL_SORTS.some((s) => s.k === settings.poolSort) ? settings.poolSort : 'new');
function poolSorted(list, isDir) {
  const k = poolSortKey();
  const byName = (a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true });
  // У папок нет размера — по размеру они идут по имени
  const cmp = k === 'new' ? (a, b) => (b.added || 0) - (a.added || 0) || byName(a, b)
    : k === 'size' && !isDir ? (a, b) => (b.size || 0) - (a.size || 0) || byName(a, b)
    : byName;
  const out = [...list].sort(cmp);
  return settings.poolSortRev ? out.reverse() : out;
}
function poolSortPaint() {
  const s = POOL_SORTS.find((x) => x.k === poolSortKey());
  $('poolSortVal').textContent = settings.poolSortRev ? s.rev : s.short;
}
function poolSortSet(k, rev) {
  settings.poolSort = k;
  settings.poolSortRev = rev;
  saveSettings();
  poolSortPaint();
  drawPoolGrid('');
}
function poolSortMenu() {
  const k = poolSortKey();
  vbOpen($('poolSortBtn'), [
    { head: 'Сортировка' },
    ...POOL_SORTS.map((s) => ({ label: s.label, check: s.k === k, fn: () => poolSortSet(s.k, false) })),
    '-',
    { label: 'Обратный порядок', check: !!settings.poolSortRev, fn: () => poolSortSet(k, !settings.poolSortRev) },
  ]);
}
$('poolSortBtn').addEventListener('click', poolSortMenu);
poolSortPaint();

function drawPoolGrid(msg) {
  const grid = $('poolGrid');
  grid.replaceChildren();
  if (msg) { grid.append(Object.assign(document.createElement('div'), { className: 'pool-msg', textContent: msg })); return; }
  const q = $('poolFilter').value.trim().toLowerCase();
  const match = (n) => !q || n.toLowerCase().includes(q);
  for (const d of poolSorted(poolData.dirs.filter((x) => match(x.name)), true)) {
    const t = Object.assign(document.createElement('div'), { className: 'pf dir', title: d.name, tabIndex: 0 });
    t.append(Object.assign(document.createElement('div'), { className: 'pv icon', textContent: '📁' }), Object.assign(document.createElement('div'), { className: 'pn', textContent: d.name }));
    t.addEventListener('click', () => poolOpenDir(d.path));
    grid.append(t);
  }
  for (const f of poolSorted(poolData.files.filter((x) => match(x.name)))) {
    const vis = f.type === 'image' || f.type === 'video';
    const t = Object.assign(document.createElement('div'), { className: 'pf' + (poolSel.has(f.path) ? ' sel' : ''), title: `${f.name}\n${vis ? 'Щелчок — на экран (слой «Медиа», под текстом)' : f.type === 'audio' ? 'Щелчок — включить (слой «Аудио»)' : 'Enter — в открытый список'}, правая кнопка — меню и «Предпросмотр», перетащите — в плейлист или библиотеку\nCtrl/Shift+щелчок, Ctrl+A или рамка мышью — выделить несколько и перетащить все сразу`, draggable: true, tabIndex: 0 });
    // Превью в настоящих пропорциях: высота одна, ширина — как у самого файла
    const pv = Object.assign(document.createElement('div'), { className: 'pv' + (f.type === 'video' ? ' vid' : '') });
    // Лёгкая миниатюра; на экран и в плейлист идёт сам файл в полном качестве
    if (f.type === 'image' || f.type === 'video') pv.append(thumbImg(f));
    else { pv.classList.add('icon'); pv.textContent = f.type === 'audio' ? '♪' : '▤'; }
    const add = Object.assign(document.createElement('button'), { className: 'padd', textContent: '＋', title: 'Добавить в открытую вкладку' });
    add.addEventListener('click', (e) => { e.stopPropagation(); poolAdd(f); });
    t.append(pv, Object.assign(document.createElement('div'), { className: 'pn', textContent: f.name }), add);
    t.dataset.path = f.path; // сюда можно бросить макрос (macros.js)
    if (typeof mcFileBadge === 'function') mcFileBadge(t, f.path);
    // Настоящее перетаскивание файла — его примут плейлист, вкладка «Экран» и редактор
    t.addEventListener('dragstart', (e) => {
      e.preventDefault();
      // Порог сдвига уже проверила Windows (4 px) — свой порог больше не нужен: с ним плавное перетаскивание считалось щелчком
      // Тянут выделенный файл — едут все выделенные; невыделенный — только он
      const paths = poolSel.has(f.path) && poolSel.size > 1 ? poolSelPaths() : [f.path];
      poolDrag = { paths, until: Date.now() + 120000 };
      window.api.startDrag(paths.length > 1 ? paths : f.path);
    });
    // Щелчок — фото и видео сразу на экран (слой «Медиа»), аудио — в слой «Аудио» (играет); прочее — только выбор.
    // Ctrl+щелчок — добавить/убрать из выделения, Shift+щелчок — выделить подряд (на экран не идёт)
    t.addEventListener('click', (e) => poolClick(f, t, e));
    t.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      // Правая кнопка по одному из выделенных — действие сразу для всех
      const many = poolSel.has(f.path) && poolSel.size > 1 ? poolSelFiles() : null;
      if (many) {
        showMenu(e, [
          { label: `Добавить в открытый список (${many.length})`, fn: () => poolAddMany(many) },
          ...fitFileItem(e, many),
          { label: 'Снять выделение', key: 'Esc', fn: () => poolSelSet([]) },
        ]);
        return;
      }
      mediaMenu(e, f, [
        ...(vis ? [{ label: 'Предпросмотр', fn: () => poolPopup(f, e) }] : []),
        { label: f.type === 'audio' ? 'Включить музыку' : 'Показать на экране', key: 'Enter', fn: () => poolShow(f) },
        { label: 'Добавить в открытый список', fn: () => poolAdd(f) },
        ...fitFileItem(e, [f]),
        ...(f.type === 'video' ? [{ label: 'Начало, конец и метки…' + (fileCut(f.path) ? ' ✓' : ''), icon: 'video', fn: () => VideoCut.open({ name: f.name, url: f.url, cut: fileCut(f.path), save: (c) => fileCutSet(f.path, c) }) }] : []),
        ...(f.type === 'audio' ? [{ label: 'Открыть в аудиоредакторе', fn: () => openAudioEditor(f, { kind: 'file' }) }] : []), '-']);
    });
    t.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.stopPropagation(); poolShow(f); } });
    grid.append(t);
  }
  if (!grid.children.length) grid.append(Object.assign(document.createElement('div'), { className: 'pool-msg', textContent: q ? 'Ничего не найдено' : 'В этой папке нет фото, видео, музыки и презентаций' }));
}

function poolClick(f, tile, e) {
  if (tile) tile.focus();
  if (e && (e.ctrlKey || e.metaKey)) {
    if (poolSel.has(f.path)) poolSel.delete(f.path); else poolSel.add(f.path);
    poolAnchor = f.path;
    poolSelShow();
    return;
  }
  if (e && e.shiftKey) {
    const all = poolTiles().map((t) => t.dataset.path);
    const a = all.indexOf(poolAnchor);
    const b = all.indexOf(f.path);
    poolSelSet(a < 0 ? [f.path] : all.slice(Math.min(a, b), Math.max(a, b) + 1));
    return;
  }
  poolAnchor = f.path;
  poolSelSet([f.path]);
  if (f.type === 'image' || f.type === 'video' || f.type === 'audio') poolShow(f); // видео — в «Медиа», аудио — в слой «Аудио»
}

// Несколько файлов сразу — в открытый список (как «＋» у одного)
function poolAddMany(files) {
  if (!files.length) return;
  if (tab === 'music') { const au = files.filter((f) => f.type === 'audio'); if (au.length) musicAdd(au); return; }
  const paths = files.map((f) => f.path);
  if (tab === 'service') return svcAddPaths(paths, true);
  inLists(() => svcAddPaths(paths, true))();
}

// Рамка мышью по пустому месту медиапула — выделить файлы, которые она задела (с Ctrl — добавить к выделенным)
let poolBand = null;
$('poolGrid').tabIndex = -1; // чтобы Ctrl+A работал и после рамки
$('poolGrid').addEventListener('mousedown', (e) => {
  if (e.button !== 0 || e.target.closest('.pf')) return;
  if (e.target === $('poolGrid') && e.offsetX >= $('poolGrid').clientWidth) return; // полоса прокрутки
  e.preventDefault();
  $('poolGrid').focus({ preventScroll: true });
  const el = Object.assign(document.createElement('div'), { className: 'rubber-band' });
  document.body.append(el);
  poolBand = { x0: e.clientX, y0: e.clientY, el, base: e.ctrlKey || e.metaKey ? [...poolSel] : [], moved: false };
});
window.addEventListener('mousemove', (e) => {
  if (!poolBand) return;
  const x = Math.min(poolBand.x0, e.clientX), y = Math.min(poolBand.y0, e.clientY);
  const w = Math.abs(e.clientX - poolBand.x0), h = Math.abs(e.clientY - poolBand.y0);
  Object.assign(poolBand.el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  if (w < 4 && h < 4) return;
  poolBand.moved = true;
  const hit = poolTiles().filter((t) => { const r = t.getBoundingClientRect(); return r.left < x + w && r.right > x && r.top < y + h && r.bottom > y; }).map((t) => t.dataset.path);
  poolSelSet([...poolBand.base, ...hit]);
});
window.addEventListener('mouseup', () => {
  if (!poolBand) return;
  poolBand.el.remove();
  if (!poolBand.moved && !poolBand.base.length) poolSelSet([]); // щелчок по пустому месту — снять выделение
  poolBand = null;
});
// Ctrl+A — выделить все файлы папки (с учётом поиска), Esc — снять выделение
$('pool').addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyA') {
    e.preventDefault();
    e.stopPropagation();
    poolSelSet(poolTiles().map((t) => t.dataset.path));
  } else if (e.key === 'Escape' && poolSel.size) {
    e.stopPropagation();
    poolSelSet([]);
  }
});

// Маленькое окошко просмотра (меню → «Предпросмотр»), как у источников; экран не трогает
function poolPopup(f, e) {
  popOpen('file:' + f.path, f.name, { ...poolContent(f), sound: false }, e, [
    { text: 'На экран', title: 'Показать на внешнем экране (слой «Медиа»)', fn: () => poolShow(f) },
    { text: 'В плейлист', title: 'Добавить в открытый плейлист или библиотеку', fn: () => poolAdd(f) },
  ]);
}

const poolContent = (f) => ({ type: f.type, url: f.url, fit: fitPool(f.path), sound: settings.videoSound, loop: settings.videoLoop, ...(f.type === 'video' && fileCut(f.path) ? { cut: fileCut(f.path) } : {}), style: styleOf('media', f) });

// Фото и видео — в слой «Медиа», под презентацией: текст на экране и лента остаются
function poolShow(f) {
  if (f.type === 'audio') return playAudioItem(f, poolData.files.filter((x) => x.type === 'audio')); // очередь — песни этой папки пула
  if (f.type !== 'image' && f.type !== 'video') return poolAdd(f);
  const id = autoLayer(poolContent(f));
  const old = layerOn[id];
  if (old && old.content.url === f.url) return; // уже на экране — видео не начинается сначала
  // Подсветку «на экране» снимаем, только если её ставил прежний пункт этого слоя
  const m = (old && old.marks) || {};
  if (m.plShown && plShown === m.plShown) plShown = null;
  if (m.bShown && bShown === m.bShown) bShown = null;
  if (m.live >= 0 && live === m.live) live = -1;
  present(() => poolContent(f), f.name, false, id, poolTr('In'));
  if (layerOn[id]) layerOn[id].trOut = poolTr('Out'); // очистят слой — уходит своим переходом (renderer.js: clearLayer)
  queueMicrotask(() => { if (layerOn[id]) layerOn[id].marks = {}; });
  if (typeof mcMediaShown === 'function') mcMediaShown(f); // триггеры и привязанные макросы (macros.js)
}

/* ----- Переходы медиапула: появление и исчезание фото, видео и источников — из пула, плейлистов, библиотек (settings.poolTrIn / poolTrOut: { type, ms });
   кроме пула их берут showSlide (playlist.js), srcShow (sources.js), showItem через mediaTr/mediaTrOut (renderer.js).
   type '' — общий переход (строка «Переход» под лентой) ----- */
function poolTr(which) {
  const t = settings['poolTr' + which];
  if (!t || !t.type) return null; // общий: present/clearLayer возьмут transition()
  if (t.type === 'none') return { type: 'none', ms: 0 };
  const type = Scene.TRANS.some(([v]) => v === t.type) ? t.type : 'fade';
  return { type, ms: Number(t.ms) > 0 ? Number(t.ms) : settings.transMs, ...(which === 'Out' ? { exit: true } : {}) };
}
// Поменять переход медиапула (полоска «Переход» в шапке пула, vbpick.js): t — { type, ms } или null (общий)
function poolTrSet(which, t) {
  // ms помнится и при «Общем» (type '') — пригодится, когда выберут свой эффект
  settings['poolTr' + which] = t ? { type: t.type || '', ms: Math.max(100, Number(t.ms) || settings.transMs) } : null;
  saveSettings();
  // Уже выведенное из пула уйдёт новым переходом
  if (which === 'Out') for (const x of Object.values(layerOn)) if ('trOut' in x) x.trOut = poolTr('Out');
}

// Бросили файл из медиапула: добавить, только если отпустили над списком (строка слева, «Содержание», лента).
// true — бросок разобран (в том числе «мимо» — тогда ничего не добавляется)
function poolDrop(e, paths) {
  if (!isPoolDrag(e) || !paths.some((p) => poolDrag.paths.includes(p))) return false;
  poolDrag = null;
  const row = e.target.closest && e.target.closest('.svc-row[data-view]');
  const into = row || (e.target.closest && e.target.closest('#contentBox, #svcFeed'));
  if (!into) return true;
  // Над пунктом «Содержания» или ленты — перед/после него или внутрь блока (playlist.js, plblock.js)
  const at = row ? null : poolDropAt(e);
  if (at && at.into) { blockFillFiles(at.into.item, paths); return true; }
  if (row) {
    const v = keyView(row.dataset.view);
    if (row.dataset.view !== viewKey()) setView(v.kind, v.id);
  } else if (into.id === 'svcFeed') browseWork(); // в ленту — в её список
  svcAddPaths(paths, true, at ? at.before : undefined);
  return true;
}

async function poolAdd(f) {
  if (tab === 'service') return svcAddPaths([f.path], true);
  if (tab === 'music' || f.type === 'audio') { musicAdd([f]); return; }
  inLists(() => svcAddPaths([f.path], true))();
}

// В открытой папке появился или пропал файл — медиапул обновляется сам
if (window.api.onPoolChanged) window.api.onPoolChanged((dir) => {
  poolSeen.delete(dir);
  if (dir !== (settings.poolCur || settings.poolFolders[0] || '') || $('pool').hidden) return;
  const foc = document.activeElement && document.activeElement.closest && document.activeElement.closest('#poolGrid .pf');
  const keep = foc && foc.dataset.path;
  const top = $('poolGrid').scrollTop;
  renderPool().then(() => {
    $('poolGrid').scrollTop = top; // прокрутку не сбрасываем
    if (keep) { const t = [...$('poolGrid').children].find((x) => x.dataset.path === keep); if (t) t.focus({ preventScroll: true }); }
  });
});

$('poolToggle').addEventListener('click', togglePool);
$('poolClose').addEventListener('click', togglePool);
$('poolAdd').addEventListener('click', async () => {
  const dir = await window.api.poolPickFolder();
  if (!dir) return;
  if (!settings.poolFolders.includes(dir)) settings.poolFolders.push(dir);
  poolOpenDir(dir);
});
$('poolUp').addEventListener('click', () => { if (settings.poolCur) poolOpenDir(parentDir(settings.poolCur)); });
$('poolFilter').addEventListener('input', () => drawPoolGrid(''));

$('poolGrip').addEventListener('pointerdown', (e) => {
  const grip = e.currentTarget;
  const start = e.clientY;
  const startH = $('pool').offsetHeight;
  grip.setPointerCapture(e.pointerId);
  grip.classList.add('drag');
  const move = (ev) => {
    settings.poolH = Math.round(Math.max(130, Math.min(window.innerHeight - 260, startH + start - ev.clientY)));
    applyPool();
  };
  const up = () => {
    grip.removeEventListener('pointermove', move);
    grip.removeEventListener('pointerup', up);
    grip.classList.remove('drag');
    saveSettings();
  };
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', up);
});

applyPool();
if (settings.poolOpen) renderPool();

/* ===== Список мест Писания: несколько мест в поле «Место» + Enter → окно #refPick =====
   Окно не модальное (обычный div, не <dialog>): из него тянут места в плейлисты и библиотеки
   тем же форматом, что и закладки (application/x-cp-bible: { groups }, playlist.js: dropBible). */

// Делим текст на места: строки, «;», и запятая, если после неё начинается новая книга («Ин 3:16, Рим 8:28»)
function splitRefList(text) {
  return String(text)
    .replace(/[–—]/g, '-')
    .split(/\r?\n|;|,(?=\s*(?:[1-3]\s*)?[A-Za-zА-Яа-яЁё])/)
    .map((s) => s.replace(/^\s*[-•*·]\s*/, '').trim())
    .filter(Boolean);
}

// В книгах из одной главы (Флм, Иуд, 2–3 Ин) «Флм 3» — это стих 3, а не глава 3
function oneChapterFix(r) {
  if (!r || r.v1 || r.ch <= 1 || !bible) return r;
  const bi = Bible.findBook(bible, r.token);
  if (bi < 0 || bible.books[bi].chapters.filter((c) => c.length).length !== 1) return r;
  return { ...r, ch: 1, v1: r.ch, v2: r.ch };
}

const sameRef = (a, b) => a.canon === b.canon && a.bi === b.bi && a.ci === b.ci && a.v1 === b.v1 && a.v2 === b.v2;

// Места в открытом переводе — в виде закладок ({ canon, bi, ci, book, v1, v2 }), чтобы работали bmRef/bmKeys; и что не поняли
function parseRefList(text) {
  const items = [];
  const bad = [];
  let lastBook = '';
  for (const part of splitRefList(text)) {
    // «12:1-2» без книги — та же книга, что в предыдущем месте
    const src = /^\d+(\s*[:.]\s*\d+)?(\s*-\s*\d+)?$/.test(part) && lastBook ? `${lastBook} ${part}` : part;
    // «Рим 8:28,31», «Ин 3:16-4:2» — по месту на каждый кусок (в одной главе — подряд)
    const ext = Bible.parseRefExt(src);
    if (ext) {
      const x = refExtKeys(ext);
      if (x.error) { bad.push(part); continue; }
      lastBook = ext.token;
      for (const p of x.parts) {
        const it = { id: newId(), canon: bible.books[x.bi].canon || 0, bi: x.bi, ci: p.ci, book: bible.books[x.bi].name, v1: p.v1, v2: p.v2 };
        if (!items.some((b) => sameRef(b, it))) items.push(it);
      }
      continue;
    }
    const r = oneChapterFix(Bible.parseRef(src));
    const bi = r ? Bible.findBook(bible, r.token) : -1;
    const chapter = bi >= 0 ? bible.books[bi].chapters[r.ch - 1] : null;
    if (!chapter || !chapter.length || (r.v1 && !chapter[r.v1 - 1])) { bad.push(part); continue; }
    lastBook = r.token;
    const it = {
      id: newId(), canon: bible.books[bi].canon || 0, bi, ci: r.ch - 1, book: bible.books[bi].name,
      v1: r.v1 || null, v2: r.v1 ? Math.min(r.v2, chapter.length) : null,
    };
    if (!items.some((b) => sameRef(b, it))) items.push(it);
  }
  return { items, bad };
}

let rpItems = [];
let rpBad = [];
let rpPick = new Set(); // id выделенных
let rpAnchor = 0; // откуда считать Shift-диапазон
let rpCur = 0; // где «курсор» для стрелок
const rpPicked = () => rpItems.filter((it) => rpPick.has(it.id));

// Разобрать список и показать окно; true — всё понято (поле можно очистить)
function openRefPick(text) {
  if (!bible) { showNotice('Сначала добавьте перевод Библии', true); return false; }
  const { items, bad } = parseRefList(text);
  if (!items.length && !bad.length) return false;
  rpItems = items;
  rpBad = bad;
  rpPick = new Set(items.map((it) => it.id)); // сразу выделены все — можно тянуть весь список
  rpAnchor = 0;
  rpCur = 0;
  const box = $('refPick');
  const was = !box.hidden;
  box.hidden = false;
  rpRender();
  if (!was) rpPlace();
  $('rpList').focus();
  return !bad.length;
}

// Где открыть окно: где его оставили, иначе — под полем ввода; всегда в пределах окна программы
function rpPlace(x, y) {
  const box = $('refPick');
  if (x == null) {
    const p = settings.rpPos;
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) ({ x, y } = p);
    else { const r = $('refInput').getBoundingClientRect(); x = r.left; y = r.bottom + 6; }
  }
  x = Math.max(4, Math.min(x, innerWidth - box.offsetWidth - 4));
  y = Math.max(4, Math.min(y, innerHeight - box.offsetHeight - 4));
  box.style.left = x + 'px';
  box.style.top = y + 'px';
}

function rpRender() {
  const list = $('rpList');
  list.replaceChildren();
  $('rpTitle').textContent = `Места Писания: ${rpItems.length}`;
  rpItems.forEach((it, i) => {
    const row = Object.assign(document.createElement('div'), {
      className: 'rp-item' + (rpPick.has(it.id) ? ' picked' : ''), draggable: true,
      title: 'Двойной щелчок — открыть в Библии',
    });
    row.dataset.i = i;
    row.append(
      Object.assign(document.createElement('span'), { className: 'rp-ref', textContent: bmRef(it) }),
      Object.assign(document.createElement('span'), { className: 'rp-n', textContent: `${bmKeys(it).length} ст.` }),
    );
    list.append(row);
  });
  if (rpBad.length) {
    list.append(Object.assign(document.createElement('div'), {
      className: 'rp-bad', textContent: `Не удалось понять (${rpBad.length}): ${rpBad.join(' · ')}`,
    }));
  }
  $('rpCopy').disabled = $('rpBm').disabled = $('rpDel').disabled = !rpPick.size;
}

function rpSelectRange(i) {
  const a = Math.max(0, Math.min(rpAnchor, rpItems.length - 1));
  rpPick = new Set(rpItems.slice(Math.min(a, i), Math.max(a, i) + 1).map((it) => it.id));
}

// Нажатие: Ctrl — добавить/убрать, Shift — диапазон, просто — одно место.
// Нажали на уже выделенное — выделение не сбиваем (может, его сейчас потянут); одно останется, если просто отпустили
let rpDownKeep = false;
$('rpList').addEventListener('mousedown', (e) => {
  const row = e.target.closest('.rp-item');
  if (!row || e.button !== 0) return;
  const i = +row.dataset.i;
  const id = rpItems[i].id;
  rpDownKeep = false;
  rpCur = i;
  if (e.ctrlKey || e.metaKey) { if (rpPick.has(id)) rpPick.delete(id); else rpPick.add(id); rpAnchor = i; }
  else if (e.shiftKey) rpSelectRange(i);
  else if (rpPick.has(id)) { rpDownKeep = true; rpAnchor = i; return; }
  else { rpPick = new Set([id]); rpAnchor = i; }
  rpRender();
});
$('rpList').addEventListener('click', (e) => {
  const row = e.target.closest('.rp-item');
  if (!row || !rpDownKeep) return;
  rpDownKeep = false;
  rpPick = new Set([rpItems[+row.dataset.i].id]);
  rpRender();
});
$('rpList').addEventListener('dblclick', (e) => {
  const row = e.target.closest('.rp-item');
  if (row) rpOpen(rpItems[+row.dataset.i]);
});

// Открыть место в «Библии» — как при наборе в поле «Место», без вывода на экран
function rpOpen(it) {
  if (!it) return;
  if (tab !== 'bible') setTab('bible');
  $('refInput').value = bmRef(it);
  previewRef();
}

// Тянем выделенные (или одно — то, за которое взяли): каждое место станет своей презентацией в плейлисте/библиотеке
$('rpList').addEventListener('dragstart', (e) => {
  const row = e.target.closest('.rp-item');
  if (!row || !bible) { e.preventDefault(); return; }
  rpDownKeep = false;
  const it = rpItems[+row.dataset.i];
  if (!rpPick.has(it.id)) { rpPick = new Set([it.id]); rpRender(); }
  const picked = rpPicked();
  const groups = picked.map(bmKeys).filter((k) => k.length);
  if (!groups.length) { e.preventDefault(); return; }
  e.dataTransfer.setData('application/x-cp-bible', JSON.stringify({ groups }));
  e.dataTransfer.setData('text/plain', picked.map(bmRef).join('\n'));
  e.dataTransfer.effectAllowed = 'copy';
  const tag = Object.assign(document.createElement('div'), {
    className: 'drag-tag', textContent: picked.length > 1 ? `Мест Писания: ${picked.length}` : bmRef(picked[0]),
  });
  document.body.append(tag);
  e.dataTransfer.setDragImage(tag, 12, 12);
  setTimeout(() => tag.remove());
});

// Копировать — текстом, по месту на строку (его можно снова вставить в поле «Список мест»)
async function rpCopy() {
  const picked = rpPicked();
  if (!picked.length) return;
  const text = picked.map(bmRef).join('\n');
  try {
    if (window.api && window.api.clipSet) await window.api.clipSet({ slides: null, text });
    else await navigator.clipboard.writeText(text);
    flashStatus(`Скопировано мест: ${picked.length}`);
  } catch { showNotice('Не удалось скопировать', true); }
}

function rpToBookmarks() {
  const picked = rpPicked();
  if (!picked.length) return;
  let n = 0;
  for (const it of picked) {
    if (bookmarks.some((b) => sameRef(b, it))) continue;
    bookmarks.push({ ...it, id: newId() });
    n++;
  }
  saveBookmarks();
  renderBookmarks();
  setDockOpen(true);
  flashStatus(n ? `Добавлено в закладки: ${n}` : 'Эти места уже в закладках');
}

function rpRemove() {
  if (!rpPick.size) return;
  rpItems = rpItems.filter((it) => !rpPick.has(it.id));
  rpPick = new Set();
  rpAnchor = rpCur = 0;
  rpRender();
}

function closeRefPick() {
  $('refPick').hidden = true;
  if (tab === 'bible') $('refInput').focus();
}

// Клавиши в окне — свои; общие горячие клавиши программы сюда не доходят
$('refPick').addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  const inList = $('rpList').contains(e.target);
  let done = true;
  if (e.key === 'Escape') closeRefPick();
  else if (!inList) done = false;
  else if (mod && e.code === 'KeyA') { rpPick = new Set(rpItems.map((it) => it.id)); rpRender(); }
  else if (mod && e.code === 'KeyC') rpCopy();
  else if (e.key === 'Delete' || e.key === 'Backspace') rpRemove();
  else if (e.key === 'Enter') rpOpen(rpPicked()[0]);
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rpItems.length) {
    const i = Math.max(0, Math.min(rpItems.length - 1, rpCur + (e.key === 'ArrowDown' ? 1 : -1)));
    rpCur = i;
    if (e.shiftKey) rpSelectRange(i);
    else { rpPick = new Set([rpItems[i].id]); rpAnchor = i; }
    rpRender();
    const row = $('rpList').children[i];
    if (row) row.scrollIntoView({ block: 'nearest' });
  } else done = false;
  if (done) { e.preventDefault(); e.stopPropagation(); }
});

$('rpClose').addEventListener('click', closeRefPick);
$('rpCopy').addEventListener('click', rpCopy);
$('rpBm').addEventListener('click', rpToBookmarks);
$('rpDel').addEventListener('click', rpRemove);

// Окно двигают за шапку; место запоминается
$('rpHead').addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('button')) return;
  const head = e.currentTarget;
  const box = $('refPick');
  const dx = e.clientX - box.offsetLeft;
  const dy = e.clientY - box.offsetTop;
  head.setPointerCapture(e.pointerId);
  const move = (ev) => rpPlace(ev.clientX - dx, ev.clientY - dy);
  const up = () => {
    head.removeEventListener('pointermove', move);
    head.removeEventListener('pointerup', up);
    settings.rpPos = { x: box.offsetLeft, y: box.offsetTop };
    saveSettings();
  };
  head.addEventListener('pointermove', move);
  head.addEventListener('pointerup', up);
});
addEventListener('resize', () => { if (!$('refPick').hidden) rpPlace(); });

/* Поле «Место» (#refInput): одно место — показать (goRef), несколько — окно со списком, слова — поиск по Библии (doSearch).
   Список из нескольких строк при вставке не склеивается — переводы строк заменяем на «; » */
const rlIn = $('refInput');
const isRefList = (text) => splitRefList(text).length > 1;
// Это список мест, а не слова через запятую («вера, надежда, любовь»): хотя бы одно место с цифрами или два без них
function refListOk(text) {
  if (!bible || !isRefList(text)) return false;
  const n = parseRefList(text).items.length;
  return n > 1 || (n === 1 && /\d/.test(text));
}
// Это место: книга есть в переводе. «Инн 3:16» — тоже место, только с опечаткой (goRef скажет, что книги нет)
function refIsPlace(text) {
  const r = Bible.parseRefExt(text) || Bible.parseRef(text);
  return !!r && !!bible && (Bible.findBook(bible, r.token) >= 0 || /\d\s*:\s*\d/.test(text));
}
function refEnter() {
  const t = rlIn.value.trim();
  if (refListOk(t)) {
    if (openRefPick(t)) rlIn.value = ''; // всё понято — поле свободно для следующего места
    return;
  }
  if (!t || refIsPlace(t)) goRef();
  // Слова — найти стихи. «Исход», «Числа», «Плач» — и книга, и слово: открыть книгу и рядом показать найденное
  if (t && (!refIsPlace(t) || (!/\d/.test(t) && t.length >= 4))) doSearch();
}
// Вставка списка в несколько строк в однострочное поле («Место» и строка Ctrl+F): строки — через «; ».
// onlyRefs — только если это правда места (в Ctrl+F могут вставить куплет песни)
function pasteRefList(e, onlyRefs) {
  const t = e.clipboardData.getData('text/plain');
  if (!/[\r\n]/.test(t.trim()) || (onlyRefs && !refListOk(t))) return;
  e.preventDefault();
  const v = t.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).join('; ');
  const el = e.currentTarget;
  el.setRangeText(v, el.selectionStart, el.selectionEnd, 'end');
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
rlIn.addEventListener('paste', (e) => pasteRefList(e, false));
// Текстовый файл со списком можно бросить прямо в поле
rlIn.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); });
rlIn.addEventListener('drop', async (e) => {
  e.preventDefault();
  e.stopPropagation();
  const f = e.dataTransfer.files[0];
  const t = f ? await f.text() : e.dataTransfer.getData('text/plain');
  if (!t) return;
  rlIn.value = t.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).join('; ');
  refEnter();
});

$('bmClearAll').addEventListener('click', async () => {
  if (!bookmarks.length || !(await askYes(`Удалить все закладки (${bookmarks.length})?`, 'Удалить все', true))) return;
  bookmarks = [];
  saveBookmarks();
  renderBookmarks();
});

/* ===== Цвета программы (Настройки → Оформление) ===== */

const UI_COLORS = [
  ['--ink', 'Фон окна', '#051822'],
  ['--panel', 'Панели', '#0d212b'],
  ['--field', 'Поля и кнопки', '#12272f'],
  ['--line', 'Рамки', '#2d383e'],
  ['--text', 'Текст', '#d4c9c7'],
  ['--muted', 'Подписи', '#969a9e'],
  ['--live', 'Акцент: кнопки и выделение', '#aa7452'],
  ['--brown', 'Второй акцент', '#7c5841'],
  ['--warn', 'Ошибки', '#e07a6a'],
];

// Названия готовых тем — только по-английски (решение владельца 04.12.2026: темы выходят «в массы»); id не менять — по ним хранится выбор.
// Готовые темы программы (settings.uiTheme). Цвета по порядку UI_COLORS: фон, панели, поля, рамки, текст, подписи, акцент, второй акцент, ошибки.
// Свои цвета (settings.uiColors) кладутся поверх выбранной темы. Новая тема — строка здесь.
const UI_THEMES = [
  { id: 'navy', name: 'Navy', c: ['#051822', '#0d212b', '#12272f', '#2d383e', '#d4c9c7', '#969a9e', '#aa7452', '#7c5841', '#e07a6a'] },
  { id: 'graphite', name: 'Graphite', c: ['#1b1c1f', '#232529', '#2c2f34', '#3c4047', '#e3e4e6', '#9a9ea6', '#4f8cff', '#3a64b8', '#ff6b6b'] },
  { id: 'midnight', name: 'Midnight', c: ['#000000', '#0b0b0d', '#151518', '#2a2a30', '#f0f0f0', '#8c8c95', '#f5c400', '#b38f00', '#ff5c5c'] },
  { id: 'forest', name: 'Forest', c: ['#0e1a14', '#14241b', '#1b2e23', '#2c4234', '#dce8df', '#93a89a', '#4cbf7a', '#2f8a55', '#ef7d6d'] },
  { id: 'wine', name: 'Wine', c: ['#1a0f13', '#24151b', '#2e1b22', '#46293a', '#ecdfe2', '#a8949a', '#d4566f', '#9b3a4f', '#ff8a65'] },
  { id: 'violet', name: 'Lilac', c: ['#140f22', '#1c1630', '#241d3b', '#3a3058', '#e6e0f5', '#a197bb', '#9b7bff', '#6a4fd0', '#ff7a8a'] },
  // Light смягчена 17.12.2026 (владельцу было слишком ярко): нет чисто белого, мягкий контраст текста, приглушённый синий
  { id: 'light', name: 'Light', c: ['#dcdfe3', '#e9ebee', '#eef0f3', '#c6cbd2', '#2b323b', '#69727e', '#4271b5', '#8a6a45', '#b5463c'], light: true },
  // Спокойные темы: мягкий контраст, без ярких цветов — меньше устают глаза на долгих служениях
  { id: 'mono', name: 'Mono', c: ['#1e1e1e', '#252525', '#2d2d2d', '#3a3a3a', '#c8c8c8', '#8a8a8a', '#a8a8a8', '#6e6e6e', '#c98a8a'] },
  { id: 'monoDeep', name: 'Mono Night', c: ['#121212', '#181818', '#1f1f1f', '#2b2b2b', '#b4b4b4', '#767676', '#9a9a9a', '#5c5c5c', '#b47c7c'] },
  { id: 'monoLight', name: 'Mono Light', c: ['#e4e4e2', '#ededeb', '#f4f4f2', '#c6c6c3', '#2e2e2e', '#6a6a68', '#4a4a4a', '#7a7a78', '#a8443c'], light: true },
  { id: 'sepia', name: 'Sepia', c: ['#1d1a16', '#25211c', '#2d2822', '#3f382f', '#d8ccb8', '#9a8e7c', '#c49a5e', '#8c6c40', '#d2826c'] },
  { id: 'paper', name: 'Paper', c: ['#ebe4d6', '#f4eee2', '#faf6ee', '#d3c8b4', '#3b3328', '#75695a', '#8a5f2e', '#a07a50', '#b0463a'], light: true },
  { id: 'slate', name: 'Slate', c: ['#161b20', '#1c232a', '#232b33', '#334049', '#cdd5dc', '#8796a2', '#6fa3c4', '#4a7590', '#d98478'] },
  { id: 'ocean', name: 'Ocean', c: ['#071a1f', '#0c242b', '#112e36', '#21444e', '#d2e6ea', '#8aa9b0', '#3cb4c8', '#257a8a', '#ef8070'] },
  { id: 'contrast', name: 'Contrast', c: ['#000000', '#000000', '#111111', '#5a5a5a', '#ffffff', '#c8c8c8', '#ffd400', '#00b3ff', '#ff4a4a'] },
  // «Свечение» (deco: 'aura', index.html): чёрный фон, тёплое свечение снизу, матовое стекло, кнопки-«таблетки» с градиентом.
  // fx — эффекты, которые ставятся вместе с темой (потом их можно поменять ползунками)
  { id: 'ember', name: 'Ember', deco: 'aura', fx: { uiGlass: 'glass', uiAlpha: 24, uiGlow: 45, uiRadius: 12 },
    c: ['#0a0a0b', '#141416', '#1c1c1f', '#2c2c31', '#f2f0ee', '#8e8c93', '#ff6a1f', '#ffb347', '#ff4d5e'] },
  { id: 'neon', name: 'Neon', deco: 'aura', fx: { uiGlass: 'glass', uiAlpha: 24, uiGlow: 40, uiRadius: 12 },
    c: ['#0b0b0b', '#151515', '#1d1d1d', '#2c2c2c', '#ffffff', '#a7a7a7', '#1ed760', '#3cc8c8', '#ff5c5c'] },
  // «Янтарь» (deco: 'amber', index.html): серая, акцент жёлтый. Ползунок — линия со шкалой и тёмной ручкой в жёлтом ореоле,
  // перемотка — «таблетка», громкость и крутилки — шкала из рисок, переключатели — белая таблетка
  { id: 'amber', name: 'Amber', deco: 'amber', fx: { uiGlass: '', uiAlpha: 16, uiGlow: 30, uiRadius: 10 },
    c: ['#1f2023', '#28292d', '#313237', '#43454b', '#ededed', '#9c9ea5', '#ffc21a', '#f08c1e', '#ff5a5f'] },
  // «Закат» (deco: 'sunset', index.html): сиренево-серое матовое стекло, персиковое свечение снизу (по фото «Apply Filters»).
  // Ползунки — тёмный утопленный жёлоб и светящаяся белая «таблетка» с розово-оранжевым ореолом
  { id: 'sunset', name: 'Sunset', deco: 'sunset', fx: { uiGlass: 'glass', uiAlpha: 22, uiGlow: 55, uiRadius: 14 },
    c: ['#585a7a', '#66688a', '#4b4d6b', '#7d7fa0', '#fbf3ee', '#cfc9dc', '#ffe0cc', '#ff8c6e', '#ff6b7f'] },
  // «Лазурь» (deco: 'azure', index.html): тёмная версия макета «UI kit» — тёмно-синие карточки с мягкой тенью, яркий синий акцент,
  // белый текст на синем, выбранное в списках — синяя подложка с полоской слева, галочки — синие квадраты
  { id: 'azure', name: 'Azure', deco: 'azure', fx: { uiGlass: '', uiAlpha: 16, uiGlow: 0, uiRadius: 12 },
    c: ['#0a0f1a', '#111827', '#182134', '#253049', '#eaf0fb', '#8b98b3', '#2d7bff', '#6aa8ff', '#ff5d6c'] },
  // «Спектр» (deco: 'spectral', index.html): чёрный фон с зернистыми пятнами спектра, матовое стекло со светлой кромкой,
  // тонкие заглавные подписи, ползунок — белая линия с точкой, главное — тёплое свечение
  // «Коралл» (deco: 'coral', index.html): по макету «Themes» — графитовое стекло, неоновая подсветка цветом акцента,
  // светящиеся «таблетки», ползунки и ролики; на фоне — дымка с параллаксом (uiHaze)
  { id: 'coral', name: 'Coral', deco: 'coral', fx: { uiGlass: 'glass', uiAlpha: 24, uiBlur: 12, uiGlow: 0, uiRadius: 12 },
    c: ['#1e232b', '#272c35', '#30363f', '#414854', '#f3f4f6', '#9ba2ae', '#ff6b5b', '#ffa08f', '#ff4d5e'] },
  // «Flare» (deco: 'flare', index.html): по макету владельца 17.12.2026 — графит, оранжево-малиновый градиент (--live → --brown),
  // панели без контура, под ними светящиеся пятна с параллаксом (HAZE.flare), шрифт Manrope
  { id: 'flare', name: 'Flare', deco: 'flare', fx: { uiGlass: 'glass', uiAlpha: 42, uiBlur: 10, uiGlow: 0, uiRadius: 14, uiFont: 'modern' },
    c: ['#141519', '#1f2025', '#2a2b31', '#34363d', '#eef0f4', '#8b909a', '#ff6a2b', '#e5367f', '#ff4d5e'] },
  // «Lime» (deco: 'lime', index.html): по картинке владельца — нейтральный графит, светлые одноцветные значки, лаймовый отсвет слева у выбранного
  { id: 'lime', name: 'Lime', deco: 'lime', fx: { uiGlass: '', uiAlpha: 16, uiGlow: 0, uiRadius: 10, uiFont: 'modern' },
    c: ['#181818', '#1e1e1e', '#292929', '#2e2e2e', '#f0f0f0', '#9a9a9a', '#a6f516', '#6fa81a', '#ff6f61'] },
  { id: 'spectral', name: 'Spectral', deco: 'spectral', fx: { uiGlass: 'glass', uiAlpha: 45, uiBlur: 26, uiGlow: 0, uiRadius: 14 },
    c: ['#09090b', '#1b1b20', '#26262c', '#3a3a42', '#f4f1ec', '#9d9aa3', '#ff6a2b', '#a35bff', '#ff4d5e'] },
];

// Правка тем владельцем (localStorage cp.uiThemes): over — изменённые готовые темы {id: {c, fx, light}},
// mine — свои темы {id: 'u…', name, deco, c, fx, light, mine: true}, hide — удалённые из списка (id темы или 'p:'+id пресета).
// Готовые темы не стираются: «Вернуть удалённые» показывает их снова, «Вернуть исходную» снимает правку.
let uiUser = { hide: [], over: {}, mine: [] };
try { uiUser = { ...uiUser, ...JSON.parse(localStorage.getItem('cp.uiThemes') || '{}') }; } catch { /* нет — стандартные */ }
const saveUiUser = () => { try { localStorage.setItem('cp.uiThemes', JSON.stringify(uiUser)); } catch { showNotice('Не удалось сохранить темы', true); } };
const uiThemesAll = () => [...UI_THEMES.map((t) => (uiUser.over[t.id] ? { ...t, ...uiUser.over[t.id], edited: true } : t)), ...uiUser.mine];
const uiTheme = () => { const all = uiThemesAll(); return all.find((t) => t.id === settings.uiTheme) || all[0]; };
// Итоговые цвета: тема + свои поправки; scheme — светлая или тёмная (для полей ввода и полос прокрутки)
function uiPalette() {
  const t = uiTheme();
  const c = settings.uiColors || {};
  const out = {};
  UI_COLORS.forEach(([v], i) => { out[v] = c[v] || t.c[i]; });
  out.scheme = t.light && !c['--ink'] ? 'light' : uiBright(out['--ink']) ? 'light' : 'dark';
  return out;
}
const uiBright = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b > 150; };

function applyUiColors() {
  const p = uiPalette();
  const root = document.documentElement.style;
  for (const [v] of UI_COLORS) root.setProperty(v, p[v]);
  root.setProperty('--live-ink', p['--ink']);
  // Непрозрачный цвет поля — для выпадающих списков: у стекла --field полупрозрачный, и Windows рисовала список светлым
  root.setProperty('--field-solid', p['--field']);
  root.setProperty('--panel-solid', p['--panel']); // лёгкий вид (perf-lite): окна и меню — плотные, без стекла
  root.colorScheme = p.scheme;
  applyUiFx(p);
  // Запасная копия оформления: если настройки когда-нибудь испортятся, тема не пропадёт
  const fx = Object.fromEntries(UI_FX.map((k) => [k, settings[k]]));
  try { localStorage.setItem('cp.look', JSON.stringify({ uiTheme: uiTheme().id, uiColors: settings.uiColors || {}, ...fx })); } catch { /* не страшно */ }
}

// Эффекты оформления: свечение акцента (uiGlow 0–100), панели (uiGlass: '' | 'glass' | 'liquid', старое true = 'glass'),
// прозрачность панелей (uiAlpha 0–60 %), размытие под стеклом (uiBlur 0–40 px, --blur), скругление углов (uiRadius, px у кнопок), шрифт (uiFont, UI_FONTS), заглавные (uiCaps)
const UI_FX = ['uiGlow', 'uiGlass', 'uiRadius', 'uiAlpha', 'uiBlur', 'uiFont', 'uiCaps'];
// Эффекты темы (fx) действуют, только пока она включена. Свои эффекты человека на это время — в settings.uiBase:
// раньше стекло, размытие, углы и шрифт Flare или Coral оставались и на обычных темах — вид ломался, окно тормозило
const UI_FX_DEF = { uiGlow: 0, uiGlass: '', uiRadius: 6, uiAlpha: 16, uiBlur: 18, uiFont: '', uiCaps: false };
function uiOwnFx() {
  const own = Object.fromEntries(UI_FX.map((k) => [k, settings[k] ?? UI_FX_DEF[k]]));
  const from = settings.uiPreset ? UI_FX : Object.keys(uiTheme().fx || {}); // эти сейчас — от темы или пресета
  for (const k of from) if (k in own) own[k] = (settings.uiBase || {})[k] ?? UI_FX_DEF[k];
  return own;
}
// Шрифты — только системные Windows (внешние подключать нельзя): Bahnschrift — техничный DIN, Cascadia Mono — моноширинный
const UI_FONTS = [
  ['', 'Обычный (Segoe UI)'],
  ['tech', 'Технический (Bahnschrift)'],
  ['narrow', 'Технический узкий'],
  ['modern', 'Современный (Manrope)'], // файл в программе: fonts/ui/Manrope.ttf (OFL), @font-face в index.html
  ['geo', 'Геометрический (Century Gothic)'], // есть, где стоит Office; нет — Segoe UI Variable Display
  ['mono', 'Моноширинный (Cascadia Mono)'],
];
// Форма углов (uiCorner): 'smooth' (по умолчанию) — суперэллипс, CSS corner-shape (Chromium 139+, Electron 38+); 'round' — дуга круга.
// Суперэллипс при том же радиусе «острее» (кривая ближе к углу), поэтому радиусы умножаются на SQ_K — на глаз скругление то же,
// но плавнее. Где corner-shape нет (Safari на планшете) — обычные углы и обычные радиусы.
const SQ_OK = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('corner-shape', 'superellipse(2)');
const SQ_K = 1.6;
const uiSmooth = () => SQ_OK && settings.uiCorner !== 'round';
const uiBlurPx = () => Math.max(0, Math.min(40, Number.isFinite(+settings.uiBlur) ? +settings.uiBlur : 18));
const uiGlassMode = () => (settings.uiGlass === 'liquid' ? 'liquid' : settings.uiGlass ? 'glass' : '');
function applyUiFx(p) {
  const html = document.documentElement;
  const root = html.style;
  const r = Number.isFinite(+settings.uiRadius) ? +settings.uiRadius : 6;
  const sq = uiSmooth();
  html.classList.toggle('ui-sq', sq); // index.html: :where(html.ui-sq) — corner-shape у крупных поверхностей; icons.js — плитки значков
  root.setProperty('--rk', String(r / 6)); // все углы в index.html — calc(Npx * var(--rk))
  root.setProperty('--rk0', String(r / 6)); // обычный радиус — для содержимого крупных поверхностей
  root.setProperty('--rk-sq', String((r / 6) * SQ_K)); // и увеличенный — для них самих
  const k = Math.max(0, Math.min(100, +settings.uiGlow || 0)) / 100;
  html.classList.toggle('ui-glow', k > 0);
  root.setProperty('--glow', k > 0 ? `0 0 ${Math.round(4 + 16 * k)}px color-mix(in srgb, var(--live) ${Math.round(35 + 50 * k)}%, transparent)` : '0 0 0 transparent');
  root.setProperty('--glow-px', Math.round(3 + 8 * k) + 'px');
  // Стекло / Liquid glass: панели и поля полупрозрачные поверх мягкого градиента окна; прозрачность — uiAlpha
  const mode = uiGlassMode();
  html.classList.toggle('ui-glass', !!mode);
  html.classList.toggle('ui-liquid', mode === 'liquid');
  // Лёгкий вид (perfui.js, слабый ПК или «Экономно»): без размытия под стеклом, панели почти непрозрачные —
  // размытие пересчитывается видеокартой при каждом изменении того, что под ним (видео, листание, таймеры)
  const lite = html.classList.contains('perf-lite');
  if (mode) {
    const a = Math.max(0, Math.min(lite ? 6 : 60, Number.isFinite(+settings.uiAlpha) ? +settings.uiAlpha : 16));
    root.setProperty('--panel', `color-mix(in srgb, ${p['--panel']} ${100 - a}%, transparent)`);
    root.setProperty('--field', `color-mix(in srgb, ${p['--field']} ${Math.max(20, 100 - a * 1.4)}%, transparent)`);
  }
  root.setProperty('--blur', (lite ? 0 : uiBlurPx()) + 'px');
  html.dataset.uiFont = UI_FONTS.some(([id]) => id === settings.uiFont) ? settings.uiFont : '';
  html.dataset.uiDeco = uiTheme().deco || ''; // особое оформление темы (свечение, «таблетки»)
  // Таблицы стилей тем (index.html, <style data-deco-css>): действует только таблица выбранной
  for (const el of document.querySelectorAll('style[data-deco-css]')) { const m = el.dataset.decoCss === html.dataset.uiDeco ? 'all' : 'not all'; if (el.media !== m) el.media = m; }
  html.classList.toggle('ui-caps', !!settings.uiCaps);
  const ctl = ['aura', 'amber', 'sunset', 'azure', 'spectral', 'coral', 'flare'].includes(html.dataset.uiDeco); // темы со своими ползунками, переключателями и крутилками
  html.classList.toggle('ui-ctl', ctl);
  auraRun(ctl || html.dataset.uiDeco === 'lime'); // Lime: заливка ползунков нужна, крутилки — нет (без ui-ctl они скрыты)
  uiHaze(HAZE[html.dataset.uiDeco] ? html.dataset.uiDeco : ''); // фон с пятнами — у тем, для которых он описан в HAZE
}

/* Дымка с параллаксом на фоне (тема «Coral»; CSS — index.html, #uiHaze): два холста-слоя на разной глубине.
   Клубы рисуются ОДИН раз (hazePaint: при включении и смене цвета подсветки) на маленьких холстах и растягиваются на экран;
   мышь двигает холсты через transform (ближний сильнее), не чаще кадра и только при сдвиге больше 1 %. Своей анимации нет.
   Почему не CSS-градиенты: Chromium перерисовывал их при каждом сдвиге (видеокарта 30–40 % при движении мыши, замер 04.12.2026).
   Слой лежит под всем (z-index −1, фон body в этой теме прозрачный), мышь не ловит. Лёгкий вид — без движения (CSS). */
let hazeEl = null;
let hazeRaf = 0;
let hazeXY = [0, 0];
// клубы по темам (ключ — deco): [дальний слой, ближний]; клуб — [ширина %, высота %, x %, y %, цвет ('live'/'brown' — акценты темы или «r,g,b»), прозрачность];
// как radial-gradient(W% H% at X% Y%, цвет, transparent 70%)
const HAZE = {
  coral: [
    [[50, 38, 12, 95, 'live', .36], [40, 30, 92, 12, '140,170,220', .10], [60, 40, 55, 70, '200,210,230', .09], [42, 18, 30, 40, '220,228,240', .11]],
    [[34, 14, 70, 62, '220,228,240', .10], [30, 12, 48, 85, 'live', .20], [36, 15, 85, 30, '220,228,240', .08], [9, 9, 20, 25, 'live', .16], [7, 7, 78, 78, '120,160,255', .10]],
  ],
  // Flare: тёплое снизу слева, фиолетовое справа сверху, малиновые и оранжевые пятна за панелями — край панели виден по свечению фона
  flare: [
    [[55, 45, 6, 102, 'live', .40], [46, 52, 96, -2, '138,61,255', .34], [42, 36, 58, 58, 'brown', .18], [80, 30, 45, -8, '255,255,255', .03]],
    [[22, 30, 34, 22, 'brown', .32], [18, 26, 24, 30, 'live', .28], [16, 28, 82, 48, '138,61,255', .30], [12, 16, 62, 90, 'live', .20], [7, 10, 14, 62, '30,200,180', .10]],
  ],
};
let hazeKind = '';
const HAZE_W = 480, HAZE_H = 300; // холст ~1/4–1/5 экрана: видеопамяти мало, при растяжении клубы те же
function hazeRgb(css) { // цвет из CSS-переменной → «r,g,b»
  const c = document.createElement('canvas').getContext('2d');
  c.fillStyle = '#000'; c.fillStyle = css || '#000';
  const v = c.fillStyle; // #rrggbb или rgba(...)
  if (v[0] === '#') return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)).join(',');
  return (v.match(/\d+(\.\d+)?/g) || [0, 0, 0]).slice(0, 3).join(',');
}
function hazePaint() {
  if (!hazeEl) return;
  const cs = getComputedStyle(document.documentElement), acc = { live: hazeRgb(cs.getPropertyValue('--live').trim()), brown: hazeRgb(cs.getPropertyValue('--brown').trim()) };
  [...hazeEl.children].forEach((cv, k) => {
    const g = cv.getContext('2d');
    g.clearRect(0, 0, HAZE_W, HAZE_H);
    for (const [w, hh, x, y, col, al] of [...HAZE[hazeKind][k]].reverse()) { // как в CSS: первый клуб — сверху
      const rgb = acc[col] || col, rx = (w / 100) * HAZE_W, ry = (hh / 100) * HAZE_H, cx = (x / 100) * HAZE_W, cy = (y / 100) * HAZE_H;
      g.save(); g.translate(cx, cy); g.scale(rx, ry);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, `rgba(${rgb},${al})`); gr.addColorStop(0.7, `rgba(${rgb},0)`);
      g.fillStyle = gr; g.fillRect(-cx / rx, -cy / ry, HAZE_W / rx, HAZE_H / ry);
      g.restore();
    }
  });
}
function hazeMove(e) {
  const x = Math.round((e.clientX / innerWidth - 0.5) * 100) / 100, y = Math.round((e.clientY / innerHeight - 0.5) * 100) / 100;
  if (x === hazeXY[0] && y === hazeXY[1]) return; // сдвиг меньше 1 % — слои не трогаем
  hazeXY = [x, y];
  if (hazeRaf || !hazeEl) return;
  hazeRaf = requestAnimationFrame(() => {
    hazeRaf = 0;
    if (!hazeEl || document.documentElement.classList.contains('perf-lite')) return;
    for (const el of hazeEl.children) { const d = +el.dataset.d; el.style.transform = `translate3d(${(-hazeXY[0] * d).toFixed(1)}px, ${(-hazeXY[1] * d).toFixed(1)}px, 0)`; }
  });
}
function uiHaze(kind) { // kind — ключ HAZE ('coral', 'flare') или '' — убрать
  hazeKind = kind;
  if (!kind) {
    if (hazeEl) { hazeEl.remove(); hazeEl = null; removeEventListener('pointermove', hazeMove); }
    return;
  }
  if (!hazeEl) {
    hazeEl = Object.assign(document.createElement('div'), { id: 'uiHaze', innerHTML: `<canvas class="hz" data-d="14" width="${HAZE_W}" height="${HAZE_H}"></canvas><canvas class="hz" data-d="34" width="${HAZE_W}" height="${HAZE_H}"></canvas>` });
    hazeEl.setAttribute('aria-hidden', 'true');
    hazeEl.dataset.noTip = '';
    document.body.prepend(hazeEl);
    addEventListener('pointermove', hazeMove, { passive: true });
  }
  hazePaint(); // и при каждом applyUiFx — мог смениться цвет подсветки (дёшево: два холста 480×300)
}

/* «Цвет подсветки» — светящиеся кружки над «Своими цветами»: меняют акцент (--live) и второй акцент (--brown, светлее)
   поверх любой темы; первый кружок — «как в теме» (свои акценты снимаются). */
const UI_ACCENTS = [
  ['#3b82f6', 'Синий'], ['#22c55e', 'Зелёный'], ['#facc15', 'Жёлтый'], ['#f97316', 'Оранжевый'], ['#ef4444', 'Красный'],
  ['#d946ef', 'Пурпурный'], ['#8b5cf6', 'Фиолетовый'], ['#22d3ee', 'Бирюзовый'], ['#ff6b5b', 'Коралл'],
];
const hexMix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
function renderUiAccents() {
  const box = $('uiAccents');
  if (!box) return;
  const own = (settings.uiColors || {})['--live'];
  const cur = String(uiPalette()['--live'] || '').toLowerCase();
  const pick = (c) => {
    const u = { ...(settings.uiColors || {}) };
    if (c) { u['--live'] = c; u['--brown'] = hexMix(c, '#ffffff', 0.35); } else { delete u['--live']; delete u['--brown']; }
    settings.uiColors = u;
    applyUiColors();
    saveSettings();
    renderUiColors();
  };
  const btn = (c, name, cls, on) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'ua' + (cls ? ' ' + cls : ''), title: name });
    b.setAttribute('aria-pressed', String(on));
    b.dataset.noPress = '';
    if (c) b.style.setProperty('--c', c);
    b.append(document.createElement('i'), Object.assign(document.createElement('small'), { textContent: name }));
    b.addEventListener('click', () => pick(c));
    return b;
  };
  box.replaceChildren(
    btn('', 'Как в теме', 'theme', !own),
    ...UI_ACCENTS.map(([c, name]) => btn(c, name, '', !!own && cur === c)),
  );
}

/* ===== Элементы управления тем «Жар»/«Неон» (deco 'aura'; CSS — index.html, «Элементы управления aura») =====
   Ползунки: заливка до значения (--pct). Крутилки — круглая ручка-шкала вместо ползунка у Fade In/Out и плагинов
   аудиоредактора: сам ползунок прячется (класс knobbed), крутилка двигает его и шлёт обычные input/change —
   вся старая логика работает как была. Тянуть вверх/вправо — больше, колесо — по шагу, двойной щелчок — по умолчанию. */
const KNOB_SEL = '.ae-prm input[type=range], .fade-box input[type=range]';
let auraTimer = 0;
const rangePct = (r) => { const min = +r.min || 0, max = r.max === '' ? 100 : +r.max; return max > min ? ((+r.value - min) / (max - min)) * 100 : 0; };
function auraSyncRanges() {
  for (const r of document.querySelectorAll('input[type=range]')) {
    const p = rangePct(r).toFixed(1) + '%';
    if (r.style.getPropertyValue('--pct') !== p) r.style.setProperty('--pct', p);
    if (r.matches(KNOB_SEL) && !r.classList.contains('knobbed')) makeKnob(r);
    if (r._knob) knobShow(r, p);
  }
}
// Крутилка показывает значение: --pct — дуга шкалы, --ang — поворот ручки (−135°…+135°)
function knobShow(r, p) {
  const k = r._knob;
  k.style.setProperty('--pct', p);
  k.style.setProperty('--ang', (parseFloat(p) * 2.7 - 135).toFixed(1) + 'deg');
  k.classList.toggle('off', r.disabled);
}
function auraRun(on) {
  clearInterval(auraTimer);
  auraTimer = 0;
  if (!on) return;
  auraSyncRanges();
  auraTimer = setInterval(auraSyncRanges, 200); // перемотка песни и прочие значения меняются из кода — догоняем
}
document.addEventListener('input', (e) => {
  const r = e.target;
  if (r && r.type === 'range' && auraTimer) { const p = rangePct(r).toFixed(1) + '%'; r.style.setProperty('--pct', p); if (r._knob) knobShow(r, p); }
}, true);

function makeKnob(r) {
  r.classList.add('knobbed');
  const k = Object.assign(document.createElement('span'), { className: 'ui-knob', tabIndex: 0, title: 'Тяните вверх/вниз или крутите колесом; двойной щелчок — по умолчанию' });
  k.setAttribute('role', 'slider');
  if (r.getAttribute('aria-label')) k.setAttribute('aria-label', r.getAttribute('aria-label'));
  k.innerHTML = '<i class="kn-ticks"></i><i class="kn-arc"></i><i class="kn-cap"><b></b></i>';
  r._knob = k;
  r.after(k);
  const lim = () => ({ min: +r.min || 0, max: r.max === '' ? 100 : +r.max, step: r.step === 'any' ? 0 : +r.step || 1 });
  const set = (v, fin) => {
    const { min, max, step } = lim();
    v = Math.max(min, Math.min(max, v));
    if (step) v = Math.round((v - min) / step) * step + min;
    v = +v.toFixed(4);
    if (String(v) !== r.value) { r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); }
    if (fin) r.dispatchEvent(new Event('change', { bubbles: true }));
  };
  k.addEventListener('pointerdown', (e) => {
    if (r.disabled || e.button !== 0) return;
    e.preventDefault();
    k.focus();
    k.setPointerCapture(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY, v0 = +r.value, { min, max } = lim();
    const move = (ev) => set(v0 + ((y0 - ev.clientY + ev.clientX - x0) / 160) * (max - min));
    const up = () => { k.removeEventListener('pointermove', move); k.removeEventListener('pointerup', up); k.removeEventListener('pointercancel', up); set(+r.value, true); };
    k.addEventListener('pointermove', move);
    k.addEventListener('pointerup', up);
    k.addEventListener('pointercancel', up);
  });
  k.addEventListener('wheel', (e) => {
    if (r.disabled) return;
    e.preventDefault();
    const { min, max, step } = lim();
    set(+r.value + (e.deltaY < 0 ? 1 : -1) * (step || (max - min) / 100), true);
  }, { passive: false });
  k.addEventListener('keydown', (e) => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation(); // стрелки не листают слайды
    const { min, max, step } = lim();
    set(+r.value + d * (step || (max - min) / 100), true);
  });
  k.addEventListener('dblclick', () => r.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))); // общий сброс из icons.js
}

// Карточка темы: маленький образец окна (c — 9 цветов по порядку UI_COLORS) и название
function uiThemeCard(name, c, deco, pressed, onClick, title, sub) {
  const b = Object.assign(document.createElement('button'), { className: 'ui-theme', title });
  b.setAttribute('aria-pressed', String(pressed));
  const pv = Object.assign(document.createElement('span'), { className: 'ui-th-pv' });
  pv.style.cssText = `--a:${c[0]};--b:${c[1]};--c:${c[3]};--d:${c[4]};--e:${c[6]};--f:${c[7]}`;
  if (deco) pv.dataset.deco = deco;
  pv.innerHTML = '<i></i><i></i><i></i>';
  const lab = Object.assign(document.createElement('span'), { textContent: name });
  if (sub) lab.append(Object.assign(document.createElement('small'), { className: 'ui-th-sub', textContent: sub }));
  b.append(pv, lab);
  b.addEventListener('click', onClick);
  return b;
}

// Пресеты настроек с оформлением (есть uiTheme) — тоже темы программы: карточкой в «Теме программы»
const lookPresets = () => presets.filter((p) => p && p.settings && p.settings.uiTheme);
// «Отпечаток» оформления — чтобы подсветить карточку пресета, который сейчас включён
function lookKey(s) {
  const c = s.uiColors || {};
  return JSON.stringify([s.uiTheme || '', Object.keys(c).sort().map((k) => [k, c[k]]), UI_FX.map((k) => s[k] ?? null)]);
}
// Включить только оформление пресета (тема, свои цвета, эффекты) — без перезагрузки окна
function applyLookPreset(p) {
  const s = p.settings;
  settings.uiBase = uiOwnFx();
  settings.uiPreset = p.id; // «Сохранить в тему» тогда пишет в этот пресет
  settings.uiTheme = s.uiTheme;
  settings.uiColors = clone(s.uiColors || {});
  for (const k of UI_FX) if (s[k] !== undefined) settings[k] = clone(s[k]);
  saveSettings();
  applyUiColors();
  renderUiColors();
  flashStatus(`Тема программы: «${p.name}» (пресет)`);
}

function renderUiColors() {
  // Карточки с маленьким образцом окна: готовые темы (#uiThemes) и свои — темы и пресеты с оформлением (#uiThemesMine)
  const cur = uiLookCur();
  const hide = new Set(uiUser.hide);
  const all = uiThemesAll();
  const tip = ' · правый щелчок — изменить, удалить';
  const card = (t) => {
    const b = uiThemeCard(t.name, t.c, t.deco, !cur.preset && t.id === cur.theme.id, () => setUiTheme(t.id),
      `Тема программы «${t.name}»${tip}`, t.edited ? 'изменена' : '');
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); uiThemeMenu(e, t, null); });
    return b;
  };
  const shown = all.filter((t) => !hide.has(t.id));
  $('uiThemes').replaceChildren(...shown.filter((t) => !t.mine).map(card));
  const add = Object.assign(document.createElement('button'), { type: 'button', className: 'ui-theme ui-th-new', textContent: '＋ Новая тема', title: 'Сохранить текущий вид отдельной своей темой' });
  add.addEventListener('click', uiThemeAdd);
  $('uiThemesMine').replaceChildren(...shown.filter((t) => t.mine).map(card),
    ...lookPresets().filter((p) => !hide.has('p:' + p.id)).map((p) => {
      const t = all.find((x) => x.id === p.settings.uiTheme) || all[0];
      const c = UI_COLORS.map(([v], i) => (p.settings.uiColors || {})[v] || t.c[i]);
      const b = uiThemeCard(p.name, c, t.deco, cur.preset === p, () => applyLookPreset(p),
        `Пресет «${p.name}»: включить только его оформление (остальные настройки не меняются)${tip}`, 'пресет');
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); uiThemeMenu(e, t, p); });
      return b;
    }), add);
  const n = uiUser.hide.length;
  $('uiThemeSave').textContent = `Сохранить в «${cur.preset ? cur.preset.name : cur.theme.name}»`;
  $('uiThemeDel').textContent = `Удалить «${cur.preset ? cur.preset.name : cur.theme.name}»`;
  $('uiThemeRestore').hidden = !n;
  $('uiThemeRestore').textContent = `Вернуть удалённые (${n})`;
  renderUiAccents();
  const box = $('uiColors');
  box.replaceChildren();
  const pal = uiPalette();
  for (const [v, label] of UI_COLORS) {
    const row = Object.assign(document.createElement('div'), { className: 'ui-color' });
    const code = Object.assign(document.createElement('code'), { textContent: pal[v] + ((settings.uiColors || {})[v] ? ' · свой' : '') });
    const input = ColorPicker.field(pal[v], null, (h) => {
      settings.uiColors = { ...settings.uiColors, [v]: h };
      code.textContent = h + ' · свой';
      applyUiColors();
    }, { onClose: saveSettings });
    row.append(Object.assign(document.createElement('span'), { textContent: label }), Object.assign(document.createElement('span'), { className: 'btns-row', style: 'margin:0;align-items:center' }));
    row.lastChild.append(code, input);
    box.append(row);
  }
  // Эффекты
  $('uiGlow').value = +settings.uiGlow || 0;
  $('uiRadius').value = Number.isFinite(+settings.uiRadius) ? +settings.uiRadius : 6;
  $('uiGlass').value = uiGlassMode();
  $('uiAlpha').value = Number.isFinite(+settings.uiAlpha) ? +settings.uiAlpha : 16;
  $('uiBlur').value = uiBlurPx();
  $('uiFont').value = settings.uiFont || '';
  $('uiCaps').checked = !!settings.uiCaps;
  $('uiCorner').value = settings.uiCorner === 'round' ? 'round' : 'smooth';
  $('uiCorner').disabled = !SQ_OK;
  $('uiCorner').title = SQ_OK ? '' : 'Здесь плавные углы не поддерживаются — только обычные';
  uiFxLabels();
}
function uiFxLabels() {
  $('uiGlowVal').textContent = +$('uiGlow').value ? $('uiGlow').value + '%' : 'выкл.';
  $('uiRadiusVal').textContent = $('uiRadius').value + ' px';
  $('uiAlphaVal').textContent = $('uiAlpha').value + '%';
  $('uiBlurVal').textContent = +$('uiBlur').value ? $('uiBlur').value + ' px' : 'выкл.';
  $('uiAlpha').disabled = $('uiBlur').disabled = !$('uiGlass').value; // прозрачность и размытие — только у стеклянных панелей
}
$('uiFont').replaceChildren(...UI_FONTS.map(([v, t]) => new Option(t, v)));
for (const id of ['uiGlow', 'uiRadius', 'uiAlpha', 'uiBlur']) {
  $(id).addEventListener('input', () => { settings[id] = +$(id).value; uiFxLabels(); applyUiColors(); });
  $(id).addEventListener('change', saveSettings);
}
$('uiGlass').addEventListener('change', () => { settings.uiGlass = $('uiGlass').value; uiFxLabels(); applyUiColors(); saveSettings(); });
$('uiFont').addEventListener('change', () => { settings.uiFont = $('uiFont').value; applyUiColors(); saveSettings(); });
$('uiCaps').addEventListener('change', () => { settings.uiCaps = $('uiCaps').checked; applyUiColors(); saveSettings(); });
$('uiCorner').addEventListener('change', () => { settings.uiCorner = $('uiCorner').value; applyUiColors(); saveSettings(); });

// Выбрать готовую тему: свои поправки цветов прежней темы убираются
function setUiTheme(id) {
  const had = Object.keys(settings.uiColors || {}).length > 0;
  const own = uiOwnFx();
  delete settings.uiPreset;
  settings.uiTheme = id;
  settings.uiColors = {};
  const fx = uiTheme().fx;
  Object.assign(settings, own, fx || {}); // тема со своими эффектами — стекло, свечение, углы; без них — свои
  if (fx) settings.uiBase = own; else delete settings.uiBase;
  saveSettings();
  applyUiColors();
  renderUiColors();
  flashStatus(`Тема программы: «${uiTheme().name}»` + (fx ? ' · с эффектами темы' : '') + (had ? ' · свои цвета сброшены' : ''));
}

$('uiReset').addEventListener('click', () => {
  settings.uiColors = {};
  saveSettings();
  applyUiColors();
  renderUiColors();
});

/* ===== Правка тем программы: сохранить изменения, новая тема, удалить, вернуть ===== */

// Что сейчас включено: тема и, если включали карточку пресета, сам пресет (туда и сохраняем)
function uiLookCur() {
  const ps = lookPresets();
  const preset = ps.find((p) => p.id === settings.uiPreset && p.settings.uiTheme === settings.uiTheme)
    || ps.find((p) => lookKey(p.settings) === lookKey(settings)) || null;
  return { theme: uiTheme(), preset };
}
// Текущий вид целиком: итоговые цвета (тема + свои) и эффекты
function uiLookNow() {
  const pal = uiPalette();
  const c = UI_COLORS.map(([v]) => pal[v]);
  return { c, fx: Object.fromEntries(UI_FX.filter((k) => settings[k] != null).map((k) => [k, clone(settings[k])])), light: uiBright(c[0]) };
}
// Сделать тему (или пресет) текущей без своих поправок — они уже вписаны в неё
function uiUseLook(t, p) {
  settings.uiTheme = t.id;
  settings.uiColors = p ? clone(p.settings.uiColors || {}) : {};
  if (p) settings.uiPreset = p.id; else delete settings.uiPreset;
  saveSettings();
  applyUiColors();
  renderUiColors();
}
function uiThemeSaveTo(t, p) {
  const look = uiLookNow();
  settings.uiBase = uiOwnFx();
  if (p) {
    Object.assign(p.settings, { uiTheme: settings.uiTheme, uiColors: clone(settings.uiColors || {}) }, look.fx);
    savePresets();
    uiUseLook(uiTheme(), p);
    flashStatus(`Оформление сохранено в пресет «${p.name}»`);
    return;
  }
  const rec = { c: look.c, fx: look.fx, light: look.light };
  if (t.mine) Object.assign(uiUser.mine.find((x) => x.id === t.id), rec);
  else uiUser.over[t.id] = rec;
  saveUiUser();
  uiUseLook(t, null);
  flashStatus(`Тема «${t.name}» сохранена` + (t.mine ? '' : ' · правый щелчок по ней — «Вернуть исходную»'));
}
function uiThemeDelete(t, p) {
  const key = p ? 'p:' + p.id : t.id;
  const shown = uiThemesAll().filter((x) => !uiUser.hide.includes(x.id) && x.id !== key);
  if (!shown.length) { flashStatus('Последнюю тему удалить нельзя'); return; }
  const cur = uiLookCur();
  const was = p ? cur.preset === p : !cur.preset && cur.theme.id === t.id;
  uiUser.hide.push(key);
  saveUiUser();
  if (was) setUiTheme(shown[0].id); else renderUiColors();
  flashStatus(`Тема «${p ? p.name : t.name}» убрана из списка · «Вернуть удалённые» — показать снова`);
}
function uiThemeMenu(e, t, p) {
  const items = [
    { label: 'Включить', fn: () => (p ? applyLookPreset(p) : setUiTheme(t.id)) },
    { label: 'Сохранить сюда текущий вид', fn: () => uiThemeSaveTo(t, p) },
  ];
  if (!p && t.mine) items.push({ label: 'Переименовать…', fn: async () => {
    const name = await askName('Название темы', t.name);
    if (!name) return;
    uiUser.mine.find((x) => x.id === t.id).name = name;
    saveUiUser();
    renderUiColors();
  } });
  if (!p && t.edited) items.push({ label: 'Вернуть исходную', fn: () => {
    delete uiUser.over[t.id];
    saveUiUser();
    if (uiTheme().id === t.id) uiUseLook(uiTheme(), null); else renderUiColors();
    flashStatus(`Тема «${t.name}» — снова как была`);
  } });
  items.push('-', { label: 'Удалить из списка', fn: () => uiThemeDelete(t, p) });
  showMenu(e, items);
}
$('uiThemeSave').addEventListener('click', () => { const cur = uiLookCur(); uiThemeSaveTo(cur.theme, cur.preset); });
async function uiThemeAdd() {
  const cur = uiLookCur();
  const name = await askName('Название новой темы', (cur.preset ? cur.preset.name : cur.theme.name) + ' — моя');
  if (!name) return;
  const t = { id: 'u' + Date.now().toString(36), name, deco: cur.theme.deco || '', mine: true, ...uiLookNow() };
  uiUser.mine.push(t);
  settings.uiBase = uiOwnFx();
  saveUiUser();
  uiUseLook(t, null);
  flashStatus(`Новая тема «${name}» сохранена`);
}
$('uiThemeNew').addEventListener('click', uiThemeAdd);
$('uiThemeDel').addEventListener('click', () => { const cur = uiLookCur(); uiThemeDelete(cur.theme, cur.preset); });
$('uiThemeRestore').addEventListener('click', () => {
  const n = uiUser.hide.length;
  uiUser.hide = [];
  saveUiUser();
  renderUiColors();
  flashStatus(`Возвращено тем: ${n}`);
});

// Настройки пропали или испортились, а запасная копия оформления есть — вернуть тему из неё
if (!settings.uiTheme) {
  try {
    const look = JSON.parse(localStorage.getItem('cp.look') || 'null');
    if (look && look.uiTheme) {
      settings.uiTheme = look.uiTheme;
      if (!Object.keys(settings.uiColors || {}).length && look.uiColors) settings.uiColors = look.uiColors;
      for (const k of UI_FX) if (look[k] != null) settings[k] = look[k];
      saveSettings();
    }
  } catch { /* нет копии — стандартная тема */ }
}

/* ===== Пресеты настроек: сохранить, включить, перенести файлом ===== */

// Эти настройки привязаны к компьютеру — в пресет не попадают
const PRESET_SKIP = ['audioSink', 'poolCur', 'bibleId', 'repo', 'backupParts', 'cloud', 'outDisplay', 'outDisplayKey', 'outAutoOn', 'res', 'resW', 'resH', 'outFit'];

let presets = [];
try { presets = JSON.parse(localStorage.getItem('cp.presets') || '[]'); } catch { presets = []; }
const savePresets = () => { try { localStorage.setItem('cp.presets', JSON.stringify(presets)); } catch { showNotice('Не удалось сохранить пресеты', true); } };

function settingsSnapshot() {
  const s = clone(settings);
  for (const k of PRESET_SKIP) delete s[k];
  return s;
}

function renderPresets() {
  const box = $('presetRows');
  box.replaceChildren();
  if (!presets.length) box.append(Object.assign(document.createElement('p'), { className: 'hint', textContent: 'Пресетов пока нет.' }));
  for (const p of presets) {
    const row = Object.assign(document.createElement('div'), { className: 'preset-row' });
    const name = Object.assign(document.createElement('div'), { className: 'pname', textContent: p.name });
    name.append(Object.assign(document.createElement('small'), {
      textContent: new Date(p.date).toLocaleString(I18n.loc) + (p.themes ? ` · с темами слайдов (${p.themes.length})` : ''),
    }));
    const b = (text, fn, cls) => { const x = Object.assign(document.createElement('button'), { textContent: text, className: cls || '' }); x.addEventListener('click', fn); return x; };
    row.append(name,
      b('Включить', () => applyPreset(p), 'primary'),
      b('В файл…', () => exportPreset(p)),
      b('Удалить', async () => {
        if (!(await askYes(`Удалить пресет «${p.name}»?`, 'Удалить', true))) return;
        presets = presets.filter((x) => x !== p);
        savePresets();
        renderPresets();
      }));
    box.append(row);
  }
  renderUiColors(); // пресеты с оформлением — ещё и карточками в «Теме программы»
}

$('presetSave').addEventListener('click', async () => {
  const name = await askName('Название пресета', 'Мои настройки ' + new Date().toLocaleDateString(I18n.loc));
  if (!name) return;
  const p = { id: newId(), name, date: Date.now(), settings: settingsSnapshot() };
  if ($('presetWithThemes').checked && lib) { p.themes = clone(lib.themes); p.themeFor = clone(lib.themeFor); }
  presets.push(p);
  savePresets();
  renderPresets();
});

async function applyPreset(p) {
  if (!(await askYes(`Включить пресет «${p.name}»? Текущие настройки заменятся, окно программы обновится.`, 'Включить'))) return;
  const keep = {};
  for (const k of PRESET_SKIP) keep[k] = settings[k];
  // Меняется только то, что есть в пресете: пресет «только цвета» не трогает мониторы, клавиши и прочее.
  // Оформление — только из пресетов с темой программы (uiTheme); старые пресеты тему не сбрасывают
  const ps = clone(p.settings);
  if (!ps.uiTheme) for (const k of ['uiTheme', 'uiColors', ...UI_FX]) delete ps[k];
  Object.assign(settings, ps, keep);
  saveSettings();
  if (p.themes && lib) {
    // Темы из пресета добавляются к своим; с тем же id — заменяются
    for (const t of p.themes) {
      const i = lib.themes.findIndex((x) => x.id === t.id);
      if (i >= 0) lib.themes[i] = clone(t); else lib.themes.push(clone(t));
      if (lib.themesLive) delete lib.themesLive[t.id]; // тема из пресета — сразу применённая
    }
    if (p.themeFor) lib.themeFor = { ...lib.themeFor, ...p.themeFor };
    await window.api.libSave(lib);
  }
  location.reload(); // проще всего заново собрать окно с новыми настройками
}

async function exportPreset(p) {
  const file = await window.api.saveJson({ name: p.name, data: { app: 'church-presenter', kind: 'settings-preset', version: 1, preset: p } });
  if (file) savedFlash($('presetImport'), 'Сохранено в файл');
}

$('presetImport').addEventListener('click', async () => {
  const res = await window.api.openJson();
  if (!res) return;
  if (presetAdd(res.ok && res.data)) savedFlash($('presetImport'), 'Загружено');
});
// Файл пресета (настройки и вид программы) → в список пресетов; его же бросают в окно (dropin.js)
function presetAdd(data) {
  const list = data ? (data.preset ? [data.preset] : Array.isArray(data.presets) ? data.presets : []) : [];
  const good = list.filter((p) => p && typeof p.settings === 'object' && p.settings);
  if (!good.length) { showNotice('В этом файле нет пресета multiplayerSHOW', true); return 0; }
  for (const p of good) presets.push({ ...clone(p), id: newId(), name: String(p.name || 'Пресет'), date: p.date || Date.now() });
  savePresets();
  renderPresets();
  return good.length;
}

// Короткая надпись на кнопке вместо всплывающего сообщения
function savedFlash(btn, text) {
  const old = btn.textContent;
  btn.textContent = '✓ ' + text;
  setTimeout(() => { btn.textContent = old; }, 1800);
}

// «Coral» сначала шла с размытием 22 px и прозрачностью 28 % — тяжело; у кого так и осталось, ставим облегчённые 12 px / 24 %
if (settings.uiTheme === 'coral' && +settings.uiBlur === 22 && +settings.uiAlpha === 28) { settings.uiBlur = 12; settings.uiAlpha = 24; } // без saveSettings: repo ещё не готов, сохранится при следующей записи
applyUiColors();

/* ===== Репозиторий: папка, куда программа сама складывает все данные (main.js, «Репозиторий») ===== */

// Части репозитория — те же id, что REPO_PARTS в main.js
const REPO_NAMES = [
  ['library', 'Библиотеки, плейлисты, презентации', 'песни, слайды, места из Библии, типы частей песни'],
  ['files', 'Медиафайлы и шрифты', 'фото, видео, музыка, слайды PowerPoint — может быть много'],
  ['themes', 'Темы слайдов', 'темы и шаблоны для песен, Библии, картинок'],
  ['macros', 'Макросы', ''],
  ['screens', 'Экраны, сцены, таймеры', 'вид экранов и сцен, макеты, пресеты сцен'],
  ['monitors', 'Мониторы этого компьютера', 'какой экран и сцена на какой монитор, окно или NDI идёт, монитор зала и его разрешение; у каждого компьютера свои'],
  ['bibles', 'Переводы Библии', ''],
  ['bibleSet', 'Настройки Библии', 'переводы на экране, деление стихов'],
  ['bookmarks', 'Закладки Библии', ''],
  ['settings', 'Настройки программы', 'показ, звук, музыка'],
  ['layout', 'Расположение панелей', 'ширины, порядок блоков, свёрнутое'],
  ['look', 'Оформление программы', 'тема и цвета'],
  ['keys', 'Горячие клавиши', ''],
  ['presets', 'Пресеты настроек', ''],
  ['ink', 'Рисунки на слайдах', ''],
  ['lists', 'Списки «Медиа» и «Музыка»', ''],
  ['pool', 'Папки медиапула и музыки', ''],
];
// Старые резервные копии (до репозитория) — только восстановить
const OLD_PARTS = [
  ['library', 'Библиотеки, плейлисты и презентации', ''], ['themes', 'Темы слайдов', ''], ['bibles', 'Переводы Библии', ''],
  ['files', 'Сами файлы', ''], ['settings', 'Настройки', ''], ['keys', 'Горячие клавиши', ''], ['look', 'Оформление', ''],
  ['presets', 'Пресеты настроек', ''], ['bookmarks', 'Закладки Библии', ''], ['ink', 'Рисунки на слайдах', ''],
  ['lists', 'Списки «Экран» и «Музыка»', ''], ['pool', 'Папки медиапула', ''],
];
const REPO_ALL = REPO_NAMES.map(([id]) => id);

// settings.repo = { dir, parts, auto, hold } — hold: в выбранной папке уже есть данные, пишем только после решения владельца
if (!settings.repo || typeof settings.repo !== 'object') settings.repo = { dir: '', parts: REPO_ALL.slice(), auto: true, hold: false };
if (!Array.isArray(settings.repo.parts)) settings.repo.parts = REPO_ALL.slice();
// «Мониторы» раньше лежали внутри «Экранов» — в резервную копию они идут и дальше (в облако — только по галочке)
if (!settings.repo.mon) {
  settings.repo.mon = 1;
  if (settings.repo.parts.includes('screens')) settings.repo.parts = REPO_ALL.filter((x) => x === 'monitors' || settings.repo.parts.includes(x));
}
const repo = () => settings.repo;
let repoLast = null; // { date, files } — последнее сохранение (не в настройках, чтобы не зацикливать запись)
try { repoLast = JSON.parse(localStorage.getItem('cp.repoLast') || 'null'); } catch { repoLast = null; }

function partBoxes(box, table, ids, checked, onChange) {
  box.replaceChildren();
  for (const [id, name, note] of table.filter(([x]) => ids.includes(x))) {
    const l = Object.assign(document.createElement('label'), { className: 'check', title: note });
    const cb = Object.assign(document.createElement('input'), { type: 'checkbox', value: id, checked: checked.includes(id) });
    if (onChange) cb.addEventListener('change', onChange);
    l.append(cb, document.createTextNode(' ' + name));
    if (note) l.append(Object.assign(document.createElement('small'), { textContent: ` (${note})` }));
    box.append(l);
  }
}
const checkedParts = (box) => [...box.querySelectorAll('input:checked')].map((c) => c.value);

// Всё из localStorage, что принадлежит программе (кроме служебной отметки о сохранении)
function lsSnapshot() {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('cp.') && k !== 'cp.repoLast') out[k] = localStorage.getItem(k);
  }
  return out;
}

let repoTimer = 0;
let repoLibDirty = true; // библиотека менялась с последней записи (в начале — да: догнать)
let repoLastLs = '';
let repoBusy = false;
let repoWarned = false;
let repoShrink = null; // { was, now } — библиотека внезапно опустела, копия не перезаписана (sync/shrink.js)
const shrinkText = (x) => `Было песен и презентаций: ${x.was}, осталось: ${x.now}.`;
// Что-то поменялось — записать через несколько секунд (lib — из flushLib, остальное — из saveSettings и раз в полминуты)
function repoTouch(kind) {
  if (kind === 'lib') repoLibDirty = true;
  const r = repo();
  if (!r.dir || !r.auto || r.hold) return;
  clearTimeout(repoTimer);
  repoTimer = setTimeout(() => repoSyncNow(false), 1500); // почти сразу: правки за 1,5 с — одна запись
}

// Перед закрытием: несохранённая библиотека — на диск, дождаться идущей записи и записать последнее
async function repoFinal() {
  if (typeof saveTimer !== 'undefined' && saveTimer) flushLib();
  else if (typeof lib !== 'undefined' && lib) await window.api.libSave(lib).catch(() => {});
  const r = repo();
  if (!r.dir || !r.auto || r.hold) return;
  while (repoBusy) await new Promise((ok) => setTimeout(ok, 100));
  repoClosing = true; // beforeunload уже не нужен
  await repoSyncNow(false);
}
let repoClosing = false;

// mode: '' — точная копия программы (удалённое убирается и из папки), 'add' — дополнить (ничего не удаляется), 'replace' — очистить и записать заново (по кнопке)
async function repoSyncNow(manual, mode, force) {
  clearTimeout(repoTimer);
  const r = repo();
  if (!r.dir || repoBusy) { if (repoBusy) repoTimer = setTimeout(() => repoSyncNow(manual, mode, force), 3000); return null; }
  const ls = lsSnapshot();
  const lsStr = JSON.stringify(ls);
  if (!manual && !repoLibDirty && lsStr === repoLastLs) return null; // ничего нового
  if (typeof saveTimer !== 'undefined' && saveTimer) flushLib(); // свежая библиотека — на диск
  repoBusy = true;
  repoLibDirty = false;
  repoLastLs = lsStr;
  if (manual) $('repoState').textContent = 'Сохраняю в резервную копию…';
  let res = null;
  try { res = await window.api.repoSync({ dir: r.dir, parts: r.parts, ls, mode, force }); } catch (err) { res = { ok: false, error: String(err) }; }
  repoBusy = false;
  const first = !repoShrink;
  repoShrink = (res && res.shrink) || null;
  if (repoShrink) { // копия цела; следующая попытка — когда что-то поменяется
    if ($('setDialog').open) renderRepoState();
    if (!manual) {
      if (first) showNotice('Резервная копия не перезаписана: в программе внезапно стало намного меньше данных. ' + shrinkText(repoShrink) + ' Проверьте в «Настройки → Данные и облако».', true);
      return res;
    }
    if (!(await askYes('В программе намного меньше данных, чем в резервной копии. ' + shrinkText(repoShrink) + '\n\nПерезаписать копию? Пропавшее удалится и из неё.', 'Перезаписать', true))) return res;
    return repoSyncNow(true, mode, true);
  }
  if (res && res.ok) {
    repoWarned = false;
    repoLast = { date: res.date, files: res.files };
    try { localStorage.setItem('cp.repoLast', JSON.stringify(repoLast)); } catch { /* не страшно */ }
  } else {
    repoLibDirty = true;
    repoLastLs = '';
    if (!repoWarned || manual) {
      repoWarned = true;
      showNotice(res && res.missing
        ? `Папка резервной копии не найдена: ${r.dir}. Подключите флешку или диск, или выберите папку заново (Настройки → Данные и облако).`
        : 'Не удалось сохранить резервную копию' + (res && res.error ? ': ' + res.error : ''), true);
    }
  }
  if ($('setDialog').open) renderRepoState();
  return res;
}

function renderRepoState() {
  const r = repo();
  const st = $('repoState');
  st.classList.toggle('off', !r.dir || r.hold);
  if (!r.dir) st.textContent = 'Не подключена. Нажмите «Выбрать папку…» — например, на флешке или втором диске.';
  else if (r.hold) st.textContent = `Папка: ${r.dir}. В ней уже есть данные — возьмите нужное через «Восстановить» или нажмите «Сохранить сейчас»: ваше добавится, ничего не удалится.`;
  else if (repoShrink) st.textContent = 'Копия не перезаписана: в программе внезапно стало намного меньше данных. ' + shrinkText(repoShrink) + ' Вернуть пропавшее — «Восстановить». Удалили сами — «Сохранить сейчас».';
  else {
    const when = repoLast && repoLast.date ? new Date(repoLast.date).toLocaleString(I18n.loc) : 'ещё не сохранялось';
    st.textContent = `Папка: ${r.dir} · последнее сохранение: ${when}` + (repoLast && repoLast.files ? ` · файлов: ${repoLast.files}` : '') + (r.auto ? '' : ' · автосохранение выключено');
  }
  for (const id of ['repoNow', 'repoOpen', 'repoOff', 'repoReplace']) $(id).disabled = !r.dir;
  $('repoAuto').checked = !!r.auto;
  $('repoAuto').disabled = !r.dir;
  $('repoSnap').disabled = !r.dir;
  if (typeof dataBothPaint === 'function') dataBothPaint(); // cloud.js
}

async function renderRepo() {
  renderRepoState();
  if (typeof dataPartsPaint === 'function') dataPartsPaint(); // cloud.js: «Что сохранять» — облако и копия в одной таблице
  $('dataPath').textContent = await window.api.dataPath();
}

$('repoAuto').addEventListener('change', () => {
  repo().auto = $('repoAuto').checked;
  saveSettings();
  renderRepoState();
  if (repo().auto) repoTouch('lib');
});

$('repoPick').addEventListener('click', async () => {
  const res = await window.api.repoPick();
  if (!res) return;
  const r = repo();
  r.dir = res.dir;
  r.hold = !!res.existing;
  saveSettings();
  renderRepoState();
  if (res.existing) { openRestore({ ok: true, kind: 'repo', dir: res.dir, date: res.existing.date, parts: res.existing.parts, samePc: res.existing.samePc }); return; }
  const done = await repoSyncNow(true);
  if (done && done.ok) flashStatus('Резервная копия подключена — данные сохранены в папку');
});

$('repoNow').addEventListener('click', async () => {
  // Папка с чужими данными (hold): первый раз — дополнить, ничего из неё не убирая; дальше — точная копия программы
  const first = repo().hold;
  repo().hold = false;
  saveSettings();
  const res = await repoSyncNow(true, first ? 'add' : '');
  if (res && res.ok) savedFlash($('repoNow'), res.changed ? 'Отправлено' : 'Уже всё в папке');
});
// Заменить содержимое папки: всё, что в ней было от программы, удаляется, пишется только текущее
$('repoReplace').addEventListener('click', async () => {
  const r = repo();
  if (!r.dir) return;
  if (!(await askYes(`Вы точно хотите заменить содержимое резервной копии?\n\n${r.dir}\n\nВсё, что сейчас лежит в этой папке (песни, темы, файлы — в том числе с других компьютеров), будет удалено, и туда запишется только то, что есть в программе сейчас. Вернуть удалённое из папки будет нельзя.`, 'Заменить', true))) return;
  r.hold = false;
  saveSettings();
  const res = await repoSyncNow(true, 'replace');
  if (res && res.ok) flashStatus('Резервная копия записана заново — в ней только текущие данные программы');
});
$('repoOpen').addEventListener('click', () => window.api.repoReveal(repo().dir));
// Снимок: локальную копию — сначала свежей, потом целиком в соседнюю папку с датой (её не трогают ни автосохранение, ни облако)
$('repoSnap').addEventListener('click', async () => {
  const r = repo();
  if (!r.dir) return;
  $('repoSnap').disabled = true;
  $('repoState').textContent = 'Делаю снимок…';
  if (!r.hold) await repoSyncNow(true);
  const res = await window.api.repoSnapshot(r.dir).catch((err) => ({ ok: false, error: String(err) }));
  $('repoSnap').disabled = false;
  renderRepoState();
  if (res && res.ok) { flashStatus('Снимок сохранён: ' + res.dir); window.api.revealFile(res.marker); }
  else showNotice('Не удалось сделать снимок' + (res && res.error ? ': ' + res.error : ''), true);
});
$('repoOff').addEventListener('click', () => {
  repo().dir = '';
  repo().hold = false;
  saveSettings();
  renderRepoState();
  flashStatus('Резервная копия отключена — папка осталась на месте');
});

// Раз в полминуты — не поменялось ли что-то, что пишется мимо saveSettings (закладки, рисунки, списки)
setInterval(() => repoTouch(), 10000);
setTimeout(() => repoTouch('lib'), 8000); // после запуска — догнать то, что было до него
// Окно закрывается не через свой вопрос (перезагрузка окна и т. п.): отправить что есть, main.js дождётся записи
window.addEventListener('beforeunload', () => {
  if (typeof saveTimer !== 'undefined' && saveTimer) flushLib();
  const r = repo();
  if (!repoClosing && r.dir && r.auto && !r.hold) window.api.repoSync({ dir: r.dir, parts: r.parts, ls: lsSnapshot() }).catch(() => {});
});

/* ----- Восстановить из репозитория или старой резервной копии ----- */

let restoreSrc = null; // { kind, dir }
function openRestore(res) {
  restoreSrc = { kind: res.kind, dir: res.dir };
  const table = res.kind === 'repo' ? REPO_NAMES : OLD_PARTS;
  $('restoreInfo').textContent = (res.kind === 'repo' ? 'Резервная копия' : 'Старая резервная копия') + ` от ${new Date(res.date).toLocaleString(I18n.loc)} (${res.dir}). Что в ней есть:`;
  // Мониторы — сразу отмечены, только если копию писал этот же компьютер
  partBoxes($('restoreParts'), table, res.parts, res.kind === 'repo' && !res.samePc ? res.parts.filter((x) => x !== 'monitors') : res.parts);
  $('restoreReplace').hidden = res.kind !== 'repo'; // старые копии — только как раньше
  $('restoreGo').textContent = res.kind === 'repo' ? 'Добавить в программу' : 'Восстановить выбранное';
  $('restoreBox').hidden = false;
}

$('restorePick').addEventListener('click', async () => {
  const res = await window.api.repoOpen();
  if (!res) return;
  if (!res.ok) { showNotice('В этой папке нет резервной копии multiplayerSHOW', true); return; }
  openRestore(res);
});

// mode: 'add' — добавить к своему (ничего не удаляется), 'replace' — у отмеченного оставить только то, что в папке
async function restoreRun(mode) {
  const parts = checkedParts($('restoreParts'));
  if (!restoreSrc || !parts.length) { if (restoreSrc) flashStatus('Отметьте, что восстановить'); return; }
  const table = restoreSrc.kind === 'repo' ? REPO_NAMES : OLD_PARTS;
  const list = parts.map((p) => '• ' + (table.find(([id]) => id === p) || [p, p])[1]).join('\n');
  const ask = restoreSrc.kind === 'backup'
    ? `Восстановить из копии:\n${list}\n\n${parts.includes('library') ? 'Текущие библиотеки и плейлисты будут заменены.\n' : ''}Окно программы обновится.`
    : mode === 'replace'
      ? `Вы точно хотите ЗАМЕНИТЬ данные программы?\n\n${list}\n\nУ этих пунктов в программе останется только то, что есть в папке, — всё остальное уберётся. Прежние данные программа отложит в папку «прежние данные <дата>» рядом со своими данными. Окно программы обновится.`
      : `Добавить в программу из папки:\n${list}\n\nВаше не удаляется: новое добавится, то же самое обновится. Окно программы обновится.`;
  if (!(await askYes(ask, restoreSrc.kind === 'backup' ? 'Восстановить' : mode === 'replace' ? 'Заменить' : 'Добавить', mode === 'replace'))) return;
  if (!restoreSrc) return; // пока спрашивали, источник сбросили
  clearTimeout(saveTimer); // чтобы старая библиотека из памяти не перезаписала восстановленную
  saveTimer = 0;
  clearTimeout(repoTimer);
  repoClosing = true; // и при перезагрузке окна старое не ушло в репозиторий (beforeunload)
  if (restoreSrc.kind === 'backup') { await restoreOldBackup(restoreSrc.dir, parts); return; }
  const res = await window.api.repoRestore({ dir: restoreSrc.dir, parts, mode, ls: lsSnapshot() });
  if (!res || !res.ok) { repoClosing = false; showNotice('Не удалось восстановить из этой папки', true); return; }
  const keep = settings.repo;
  Object.assign(settings, res.set || {});
  for (const k of res.dropSet || []) delete settings[k];
  settings.repo = keep;
  // Репозиторий не подключён или это он и есть — дальше программа пишет в эту папку
  if (!keep.dir || keep.dir === restoreSrc.dir) { keep.dir = restoreSrc.dir; keep.hold = false; }
  saveSettings();
  try {
    for (const [k, v] of Object.entries(res.ls || {})) if (k.startsWith('cp.') && k !== 'cp.settings') localStorage.setItem(k, v);
    for (const k of res.dropLs || []) if (k.startsWith('cp.') && k !== 'cp.settings') localStorage.removeItem(k);
  } catch { showNotice('Часть настроек не удалось записать', true); }
  location.reload();
}
$('restoreGo').addEventListener('click', () => restoreRun('add'));
$('restoreReplace').addEventListener('click', () => restoreRun('replace'));

// Старая резервная копия (manifest.json, local.json)
async function restoreOldBackup(dir, parts) {
  const res = await window.api.backupRestore({ dir, parts });
  if (!res || !res.ok) { showNotice('Не удалось восстановить из этой копии', true); return; }
  const l = res.local || {};
  const has = (p) => parts.includes(p);
  if (has('settings') && l.settings) {
    const s = { ...l.settings };
    for (const k of ['uiTheme', 'uiColors', ...UI_FX, 'repo']) delete s[k]; // оформление — только пунктом «Оформление»
    Object.assign(settings, s);
  }
  if (has('keys') && l.keys) settings.keys = l.keys;
  if (has('look') && l.uiColors) settings.uiColors = l.uiColors;
  if (has('look') && l.uiTheme) settings.uiTheme = l.uiTheme;
  if (has('look')) for (const k of UI_FX) if (l[k] != null) settings[k] = l[k];
  if (has('pool') && l.poolFolders) settings.poolFolders = [...new Set([...(settings.poolFolders || []), ...l.poolFolders])];
  saveSettings();
  try {
    if (has('presets') && l.presets) {
      for (const p of l.presets) { const i = presets.findIndex((x) => x.id === p.id); if (i >= 0) presets[i] = p; else presets.push(p); }
      savePresets();
    }
    if (has('bookmarks') && l.bookmarks) {
      const keyOf = (b) => [b.canon, b.bi, b.ci, b.v1, b.v2].join('|');
      const seen = new Set(bookmarks.map(keyOf));
      localStorage.setItem('cp.bookmarks', JSON.stringify(bookmarks.concat(l.bookmarks.filter((b) => !seen.has(keyOf(b))))));
    }
    if (has('ink') && l.ink) localStorage.setItem('cp.ink', JSON.stringify({ ...inkStore, ...l.ink }));
    if (has('lists')) {
      if (l.media) localStorage.setItem('cp.media', JSON.stringify(l.media));
      if (l.tracks) localStorage.setItem('cp.tracks', JSON.stringify(l.tracks));
      if (l.musicLists) localStorage.setItem('cp.musicLists', JSON.stringify(l.musicLists));
    }
  } catch { showNotice('Часть настроек не удалось записать', true); }
  location.reload();
}

$('dataOpen').addEventListener('click', () => window.api.dataOpen());
// «Удалить все данные программы» (main.js data:wipe, wipe.js): два вопроса, потом программа закрывается и всё стирается
$('dataWipe').addEventListener('click', async () => {
  if (!(await askYes('Удалить все данные программы с этого компьютера?\n\nБудут стёрты песни, презентации, плейлисты, темы, профили, переводы Библии, медиафайлы в папке программы, настройки, кэш и логи. Программа закроется.\n\nРезервная копия в выбранной вами папке и данные в облаке останутся — из них можно будет всё вернуть.', 'Продолжить', true))) return;
  if (!(await askYes('Точно удалить? Вернуть данные без резервной копии или облака будет нельзя.', 'Удалить всё', true))) return;
  const r = await window.api.dataWipe();
  if (!r || !r.ok) showNotice('Не удалось удалить данные' + (r && r.error ? ': ' + r.error : ''), true);
});

/* ===== Обновление программы: новые версии с GitHub (main.js, «Обновление программы») =====
   settings.updAuto (галочка «Обновлять автоматически», по умолчанию включена):
     да  — проверка через 30 с после запуска и раз в 6 часов, новая версия качается в фоне и ставится при закрытии программы;
     нет — сама программа ничего не проверяет и не качает; «Проверить обновления» и «Скачать и установить» — вручную.
   Всё, что происходит, сообщается островками (Notify, id 'upd' — один островок обновления, меняется на месте). */

if (settings.updAuto === undefined) settings.updAuto = true;
const UPD_EVERY = 6 * 3600 * 1000;
let updAutoAt = 0; // когда последний раз проверяли сами

// Состояние из main.js: { state: dev|checking|none|available|loading|ready|error, version, percent, error, phase, manual, info }
function updText(u) {
  switch (u && u.state) {
    case 'dev': return 'Обновление работает только в установленной программе (не при запуске через npm start).';
    case 'checking': return 'Проверяю…';
    case 'none': return 'У вас последняя версия.';
    case 'available': return `Есть новая версия ${u.version}.`;
    case 'loading': return `Скачиваю версию ${u.version || ''}… ${u.percent ? u.percent + ' %' : ''}`;
    case 'ready': return `Версия ${u.version} скачана. Она установится, когда вы закроете программу, или нажмите «Перезапустить и обновить».`;
    case 'error': return updErrTitle(u) + (u.error ? ': ' + u.error.slice(0, 160) : '');
    default: return 'Новые версии берутся с GitHub.';
  }
}
function updErrTitle(u) {
  if (u.phase === 'download') return 'Не удалось скачать обновление';
  if (u.phase === 'install') return 'Не удалось установить обновление';
  return 'Не удалось проверить обновления';
}
const updCanGet = (u) => !!u && (u.state === 'available' || (u.state === 'error' && u.phase === 'download'));

// Островки об обновлении — только когда состояние сменилось (и об одной версии — один раз)
const updTold = new Set();
let updUserDl = false; // «Скачать и установить» нажали в этом окне — показывать ход скачивания
function updNotify(u, was) {
  const st = u && u.state;
  if (!st || (st === was && !u.manual)) return; // то же состояние — молчим, если человек сам не спросил ещё раз
  const v = u.version;
  const notes = { label: 'Что нового', run: () => { updShowNotes(); } };
  const get = { label: 'Скачать и установить', primary: true, run: () => updGet() };
  const install = { label: 'Перезапустить и обновить', primary: true, run: () => updInstall() };
  if (st === 'checking') {
    if (u.manual) Notify.show({ id: 'upd', kind: 'progress', text: 'Проверяю обновления…' });
  } else if (st === 'none') {
    if (u.manual) Notify.show({ id: 'upd', kind: 'ok', title: 'У вас последняя версия', text: $('updVer').textContent !== '—' ? `multiplayerSHOW ${$('updVer').textContent}` : '' });
  } else if (st === 'available') {
    if (updTold.has('a' + v) && !u.manual) return;
    updTold.add('a' + v);
    if (settings.updAuto) {
      Notify.show({ id: 'upd', kind: 'info', icon: 'update', title: `Доступна версия ${v}`, text: 'Скачивается в фоне и не мешает работе — о готовности сообщу.', actions: [notes] });
    } else {
      Notify.show({ id: 'upd', kind: 'info', icon: 'update', title: `Доступна версия ${v}`, text: 'Скачать и установить новую версию? Ваши данные не пропадут.', actions: [get, notes] });
    }
  } else if (st === 'loading') {
    if (updUserDl) Notify.show({ id: 'upd', kind: 'progress', title: `Скачиваю версию ${v || ''}`, text: (u.percent || 0) + ' %', percent: u.percent || 0 });
  } else if (st === 'ready') {
    updUserDl = false;
    if (updTold.has('r' + v) && !u.manual) return;
    updTold.add('r' + v);
    Notify.show({ id: 'upd', kind: 'ok', icon: 'update', title: `Версия ${v} готова к установке`, text: 'Перезапустите программу сейчас — или обновление поставится само, когда вы её закроете.', actions: [install, notes] });
  } else if (st === 'error') {
    // Сама проверка в фоне без интернета — не мешаем (видно в Настройках); остальное — говорим
    if (u.phase === 'check' && !u.manual) return;
    updUserDl = false;
    const retry = u.phase === 'download' ? { label: 'Повторить', primary: true, run: () => updGet() }
      : u.phase === 'install' ? { label: 'Повторить', primary: true, run: () => updInstall() }
        : { label: 'Повторить', primary: true, run: () => updCheckNow(true) };
    Notify.show({ id: 'upd', kind: 'error', title: updErrTitle(u), text: (u.error ? u.error.slice(0, 200) + '\n' : '') + 'Проверьте интернет и попробуйте ещё раз.', actions: [retry] });
  } else if (st === 'dev' && u.manual) {
    Notify.show({ id: 'upd', kind: 'info', text: updText(u) });
  }
}
// Прогресс скачивания — тот же островок, без нового «появления»
function updProgress(u) {
  if (updUserDl && u.state === 'loading' && Notify.has('upd')) Notify.show({ id: 'upd', kind: 'progress', title: `Скачиваю версию ${u.version || ''}`, text: (u.percent || 0) + ' %', percent: u.percent || 0 });
}

let updLast = null;
function showUpd(u, quiet) {
  const was = updLast && updLast.state;
  updLast = u;
  $('updState').textContent = updText(u);
  $('updCheck').disabled = !!u && (u.state === 'checking' || u.state === 'loading');
  const st = u && u.state;
  $('updGet').hidden = !updCanGet(u);
  $('updInstall').hidden = st !== 'ready';
  $('updNotes').hidden = !(u && u.info && u.info.version);
  $('updActs').hidden = $('updGet').hidden && $('updInstall').hidden && $('updNotes').hidden;
  if ($('updNotesDlg').open) updFillNotes();
  if (quiet) return;
  if (st === was && st === 'loading') updProgress(u);
  else updNotify(u, was);
}

function updCheckNow(manual) {
  if (!window.api.updCheck) return;
  if (!manual) updAutoAt = Date.now();
  window.api.updCheck({ manual: !!manual });
}
function updGet() {
  updUserDl = true;
  if (window.api.updDownload) window.api.updDownload();
}
async function updInstall() {
  const ok = await window.api.updInstall().catch(() => false);
  if (!ok) Notify.show({ kind: 'error', title: 'Не удалось установить обновление', text: 'Обновление ещё не скачано — нажмите «Проверить обновления».' });
}

// Окно «Что нового» — текст выпуска с GitHub
function updFillNotes() {
  const u = updLast || {};
  const i = u.info || {};
  $('unTitle').textContent = i.version ? `Что нового в версии ${i.version}` : 'Что нового';
  let d = '';
  try { if (i.date) d = new Date(i.date).toLocaleDateString(I18n.loc || 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { /* без даты */ }
  $('unMeta').textContent = [i.name && i.name !== i.version && i.name !== 'v' + i.version ? i.name : '', d ? 'Выпущена ' + d : '', 'Сейчас у вас ' + $('updVer').textContent].filter(Boolean).join(' · ');
  $('unText').textContent = i.notes || 'Описание этой версии не пришло — оно есть на странице выпуска на GitHub.';
  $('unGet').hidden = !updCanGet(u);
  $('unInstall').hidden = u.state !== 'ready';
}
async function updShowNotes() {
  if ($('updVer').textContent === '—') $('updVer').textContent = await window.api.appVersion().catch(() => '—');
  updFillNotes();
  if (!$('updNotesDlg').open) $('updNotesDlg').showModal();
}

async function renderUpdate() {
  $('updVer').textContent = await window.api.appVersion().catch(() => '—');
  $('updAuto').checked = !!settings.updAuto;
  // Открыли раздел — только показать состояние, без островков
  showUpd(window.api.updGet ? await window.api.updGet().catch(() => null) : null, true);
}
$('updAuto').addEventListener('change', () => {
  settings.updAuto = $('updAuto').checked;
  saveSettings();
  if (window.api.updConfig) window.api.updConfig({ auto: settings.updAuto });
  Notify.show({ kind: 'ok', text: settings.updAuto ? 'Автоматическое обновление включено' : 'Автоматическое обновление выключено — проверяйте вручную' });
  if (settings.updAuto && Date.now() - updAutoAt > UPD_EVERY) updCheckNow(false);
});
$('updCheck').addEventListener('click', () => updCheckNow(true));
$('updGet').addEventListener('click', () => updGet());
$('updInstall').addEventListener('click', () => updInstall());
$('updNotes').addEventListener('click', () => updShowNotes());
$('unGet').addEventListener('click', () => { $('updNotesDlg').close(); updGet(); });
$('unInstall').addEventListener('click', () => { $('updNotesDlg').close(); updInstall(); });
$('unPage').addEventListener('click', () => { if (window.api.updPage) window.api.updPage((updLast && updLast.info && updLast.info.version) || ''); });
if (window.api.onUpdate) window.api.onUpdate(showUpd);
if (window.api.updConfig) window.api.updConfig({ auto: !!settings.updAuto });
if (window.api.appVersion) window.api.appVersion().then((v) => { $('updVer').textContent = v; }).catch(() => {});
// При запуске — проверить через полминуты (не мешать загрузке), потом раз в 6 часов; только если включено «Обновлять автоматически»
setTimeout(() => { if (settings.updAuto) updCheckNow(false); }, 30000);
setInterval(() => { if (settings.updAuto && Date.now() - updAutoAt >= UPD_EVERY) updCheckNow(false); }, 10 * 60 * 1000);

/* ----- Строка вкладок не шире окна (index.html .tabs.tight / .tighter) ----- */
// Узкое окно, крупный масштаб или широкая тема: сначала у кнопок справа остаются только значки, потом и у вкладок.
// Название кнопки уходит в подсказку (у кого её не было). Без этого строка вылезала за окно и сдвигала весь интерфейс
(function tabsFit() {
  const bar = document.querySelector('.tabs');
  if (!bar) return;
  for (const b of bar.querySelectorAll('.tab, .tab-btn')) if (!b.title && b.textContent.trim()) b.title = b.textContent.trim();
  const over = () => bar.scrollWidth > bar.clientWidth + 1;
  let busy = false;
  const fit = () => {
    if (busy) return;
    busy = true;
    bar.classList.remove('tight', 'tighter');
    if (over()) { bar.classList.add('tight'); if (over()) bar.classList.add('tighter'); }
    busy = false;
  };
  let raf = 0;
  const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); };
  new ResizeObserver(later).observe(bar);
  window.addEventListener('resize', later);
  // Появились/спрятались кнопки (удалённое управление, переводы названий) — проверить снова
  new MutationObserver(later).observe(bar, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  fit();
})();
// Рабочее поле (main) прокручивается только вниз: если что-то в нём шире (редакторы, узкое окно), Chromium мог сдвинуть его
// вбок при фокусе или прокрутке к элементу — и левый край интерфейса пропадал. Сдвиг вбок сразу отменяем
document.querySelectorAll('main, #screensView, #themesView').forEach((m) => m.addEventListener('scroll', () => { if (m.scrollLeft) m.scrollLeft = 0; }, { passive: true }));
