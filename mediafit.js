/* ---------- Размер картинки на экране: вписать, заполнить, растянуть, как есть (31.12.2026) ----------
   Что важнее: свой у слайда (slide.fit) → свой у файла или источника (lib.fits) → общий из «Настройки → Картинки и видео»:
   settings.fit (слайды), poolFit (медиапул), srcFit (источники; пусто — как settings.fit).
   lib.fits: { путь файла | 'src:вид:id' : 'contain' | 'cover' | 'fill' | 'none' }.
   То, что уже на экране, меняется на месте, без перезапуска видео и источника (scene.js: refitSame). */
const FITS = [['contain', 'Вписать целиком'], ['cover', 'Заполнить экран (края обрежутся)'], ['fill', 'Растянуть на весь экран'], ['none', 'Реальный размер']];
const fitName = (f) => (FITS.find(([v]) => v === f) || FITS[0])[1];
const fitSrcKey = (src) => 'src:' + src.type + ':' + (src.id || '');
const fitOwn = (key) => (key && lib && lib.fits && lib.fits[key]) || '';

const fitPool = (path) => fitOwn(path) || settings.poolFit || settings.fit;
const fitSrc = (src) => fitOwn(fitSrcKey(src || {})) || settings.srcFit || settings.fit;
// Для слайда без своего размера
const fitSlide = (slide) => (slide.k === 'live' ? fitSrc(slide.src) : fitOwn(slide.path) || settings.fit);

function fitOwnSet(keys, fit) {
  if (!lib.fits) lib.fits = {};
  for (const k of keys) if (fit) lib.fits[k] = fit; else delete lib.fits[k];
  saveLib();
  fitLive();
}

// Экран: слоям с фото, видео и источниками — новый размер
function fitLive() {
  for (const [id, x] of Object.entries(layerOn)) {
    if (!['image', 'video', 'live'].includes(x.content.type)) continue;
    const c = x.build();
    if ((c.fit || 'contain') === (x.content.fit || 'contain')) continue;
    present(x.build, x.label, true, id);
    if (x.trOut && layerOn[id]) layerOn[id].trOut = x.trOut;
  }
}

/* Меню выбора. cur — свой размер ('' — как в настройках), dflt — какой он в настройках, set(fit) — записать */
function fitMenu(e, cur, dflt, set) {
  showMenu(e, [
    { head: 'Размер на экране' },
    { label: 'Как в настройках', title: fitName(dflt), check: !cur, fn: () => set('') },
    '-',
    ...FITS.map(([v, t]) => ({ label: t, check: cur === v, fn: () => set(v) })),
  ]);
}
const FIT_ITEM = 'Размер на экране…';
const fitItem = (own, fn) => ({ label: FIT_ITEM + (own ? ' ✓' : ''), icon: 'image', title: 'Вписать целиком, заполнить, растянуть или показать как есть', fn });

// Файлы медиапула
const fitFileItem = (e, files) => {
  const fs = files.filter((f) => f.type === 'image' || f.type === 'video');
  if (!fs.length) return [];
  const own = fitOwn(fs[0].path);
  return [fitItem(own, () => fitMenu(e, own, settings.poolFit || settings.fit, (v) => fitOwnSet(fs.map((f) => f.path), v)))];
};
// Источник
const fitSrcItem = (e, src, after) => {
  const own = fitOwn(fitSrcKey(src));
  return fitItem(own, () => fitMenu(e, own, settings.srcFit || settings.fit, (v) => { fitOwnSet([fitSrcKey(src)], v); if (after) after(); }));
};
// Слайды плейлиста
const fitSlidesItem = (e, slides) => {
  const list = slides.filter((s) => ['image', 'video', 'live'].includes(s.k));
  if (!list.length) return [];
  const own = list[0].fit || '';
  return [fitItem(own, () => fitMenu(e, own, fitSlide(list[0]), (v) => {
    for (const s of list) if (v) s.fit = v; else delete s.fit;
    saveLib();
    renderService();
    fitLive();
  }))];
};
