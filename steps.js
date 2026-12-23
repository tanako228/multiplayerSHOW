/* ---------- «Дальше» по шагам ----------
   Пробел, →, пульт и телефон сначала показывают шаги слайда, потом следующий слайд:
     1) объекты темы «по команде» (scene.js: data-wait), 2) точки быстрой анимации (tools.js: ptsList), если их запуск — «Дальше».
   ← возвращает шаги быстрой анимации назад. Выключатель — «Шаги» под лентой (settings.nextSteps): выключено — листаются
   сразу слайды. Shift+→ и Shift+← — следующий и предыдущий слайд мимо шагов при любом положении выключателя.
   Макросы («Следующий слайд») и авто-смена листают слайды, как раньше. */
const Steps = (() => {
  const on = () => settings.nextSteps !== false;
  // Слайд, который на экране: { slide } или null (музыка и слои поверх шагов не имеют)
  function live() {
    if (typeof plLastOv !== 'undefined' && plLastOv && ovShown[plLastOv]) return null;
    if (bShown) return { slide: null };
    if (!plShown) return null;
    const x = entryByKey(plShown.key, keyView(plShown.view));
    const slide = x && x.item.slides.find((s) => s.id === plShown.sid);
    return slide && slide.k !== 'audio' ? { item: x.item, slide } : null;
  }
  const builds = () => Scene.buildsLeft(prevStage);
  // Точки идут по «Дальше», если у слайда не выбран другой запуск. ptsAir < 0 — на экране рисовали вживую: точки не мешают
  function points(l) {
    if (inkOff || (l.slide && l.slide.animOn) || ptsAir < 0) return 0;
    return InkSteps.clicks(ptsList(), ptsAir);
  }
  const left = () => { const l = live(); return l ? builds() + points(l) : 0; };
  // Следующий шаг; false — шагов больше нет
  function play() {
    const l = live();
    if (!l) return false;
    if (builds()) { buildStep(); return true; }
    if (points(l)) return ptsPlay(ptsAir + 1);
    return false;
  }
  // Листание: true — вместо слайда сыграл шаг
  function take(d) {
    if (!on() || outFrozen) return false;
    if (d > 0) return play();
    const l = live();
    if (!l || inkOff || (l.slide && l.slide.animOn) || ptsAir <= 0 || !ptsList().length) return false;
    ptsBack();
    return true;
  }
  function paint() {
    const b = $('stepsBtn');
    b.setAttribute('aria-pressed', String(on()));
    $('stepsVal').textContent = on() ? 'вкл.' : 'выкл.';
    $('nextSteps').checked = on();
  }
  function set(v) {
    settings.nextSteps = !!v;
    saveSettings();
    paint();
    flashStatus(v ? '«Дальше» сначала показывает шаги анимации, потом следующий слайд' : '«Дальше» сразу листает слайды, шаги анимации пропускаются');
  }
  $('stepsBtn').addEventListener('click', () => set(!on()));
  $('nextSteps').addEventListener('change', () => set($('nextSteps').checked));
  paint();
  return { on, set, take, play, left, paint };
})();
