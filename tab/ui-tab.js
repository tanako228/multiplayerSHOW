/* ---------- Планшет: кнопки в верхней строке окна программы (подключает tab.js: addControls) ----------
   Всплывающие окна в общем дизайне (.ui-pop, .dlg-head/.dlg-body/.dlg-foot, переменные темы):
   «Громкость компьютера» (кнопка с динамиком и процентом) — общая громкость Windows на компьютере: ползунок,
   «−» / «+» (держать — всё быстрее), без звука;
   «Планшет» — масштаб окна (крупнее / мельче / «Авто» по ширине экрана), весь экран (Android), отключиться. */
(function () {
  'use strict';
  const H = window.parent.TabHost;
  if (!H || document.getElementById('tabScaleBtn')) return;
  const tr = (s) => (typeof I18n !== 'undefined' && I18n.t ? I18n.t(s) : s);
  const $ = (id) => document.getElementById(id);
  const side = document.querySelector('.tabs-side.end') || document.body;

  const volBtn = document.createElement('button');
  volBtn.id = 'tabVolBtn';
  volBtn.className = 'tab-btn';
  volBtn.dataset.icon = 'audio';
  volBtn.title = 'Громкость компьютера';
  volBtn.setAttribute('aria-haspopup', 'dialog');
  volBtn.textContent = '—';
  const btn = document.createElement('button');
  btn.id = 'tabScaleBtn';
  btn.className = 'tab-btn icon-only';
  btn.dataset.icon = 'tablet';
  btn.title = 'Планшет: масштаб окна, весь экран, отключиться';
  btn.setAttribute('aria-haspopup', 'dialog');
  const bar = document.getElementById('wpBar');
  if (bar && bar.parentNode === side) bar.after(volBtn, btn); else side.prepend(volBtn, btn);

  const volPop = document.createElement('div');
  volPop.className = 'ui-pop tab-pop tab-volpop';
  volPop.id = 'tabVolPop';
  volPop.hidden = true;
  volPop.innerHTML = `
    <div class="dlg-head"><h2>Громкость компьютера</h2><button class="dlg-x" id="tabVolX" title="Закрыть (Esc)">×</button></div>
    <div class="dlg-body">
      <div class="tab-volbig"><b id="tabVolPct" data-noi18n>—</b></div>
      <div class="tab-scale tab-vol">
        <button id="tabVolDn" class="tab-volstep" title="Тише (держать — быстрее)">−</button>
        <input type="range" id="tabVolRange" min="0" max="100" step="1" data-nodef aria-label="Громкость компьютера">
        <button id="tabVolUp" class="tab-volstep" title="Громче (держать — быстрее)">＋</button>
      </div>
      <p class="hint" id="tabVolHint">Общая громкость Windows на компьютере — как ползунок звука в его трее. Держите «−» или «+» — громкость меняется всё быстрее.</p>
      <p class="tab-volerr" id="tabVolErr" hidden></p>
    </div>
    <div class="dlg-foot">
      <button id="tabVolMute" data-icon="audio">Выключить звук</button>
    </div>`;

  const pop = document.createElement('div');
  pop.className = 'ui-pop tab-pop';
  pop.id = 'tabPop';
  pop.hidden = true;
  pop.innerHTML = `
    <div class="dlg-head"><h2>Планшет</h2><button class="dlg-x" id="tabPopX" title="Закрыть (Esc)">×</button></div>
    <div class="dlg-body">
      <div class="field"><span>Масштаб</span>
        <div class="tab-scale">
          <button id="tabMinus" title="Мельче: на экране помещается больше">−</button>
          <input type="range" id="tabRange" min="40" max="160" step="5" data-nodef>
          <button id="tabPlus" title="Крупнее: кнопки и текст больше">＋</button>
          <b id="tabPct" data-noi18n>100%</b>
        </div>
      </div>
      <p class="hint" id="tabHint">«Авто» подгоняет окно программы по ширине экрана планшета. Пальцем: долгое нажатие — как правая кнопка мыши.</p>
    </div>
    <div class="dlg-foot">
      <button id="tabAuto">Авто</button>
      <button id="tabFull" data-icon="screen">Весь экран</button>
      <button id="tabBye" data-icon="stop">Отключиться</button>
    </div>`;
  document.body.append(volPop, pop);
  if (typeof Icons !== 'undefined') { Icons.apply(btn.parentNode); Icons.apply(pop); Icons.apply(volPop); }
  if (typeof I18n !== 'undefined' && I18n.apply) try { I18n.apply(pop); I18n.apply(volPop); I18n.apply(btn.parentNode); } catch { /* перевод — когда сменится язык */ }
  const label = (el, text) => { if (typeof Icons !== 'undefined' && Icons.label) Icons.label(el, text); else el.textContent = text; };

  /* ----- Общее: окно у своей кнопки, одно открыто, закрыть — × / Esc / касание мимо ----- */
  const pops = [[volBtn, volPop], [btn, pop]];
  function place(b, p) {
    const r = b.getBoundingClientRect();
    const w = p.offsetWidth || 340;
    p.style.top = Math.round(r.bottom + 6) + 'px';
    p.style.left = Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))) + 'px';
  }
  function open(p, on) {
    for (const [b, x] of pops) {
      const want = x === p && on;
      if (x.hidden === !want) continue;
      x.hidden = !want;
      b.classList.toggle('on', want);
      if (x === volPop) volOpen(want);
      if (x === pop && want) sync();
      if (want) place(b, x);
    }
  }
  volBtn.addEventListener('click', (e) => { e.stopPropagation(); open(volPop, volPop.hidden); });
  btn.addEventListener('click', (e) => { e.stopPropagation(); open(pop, pop.hidden); });
  $('tabVolX').addEventListener('click', () => open(volPop, false));
  $('tabPopX').addEventListener('click', () => open(pop, false));
  document.addEventListener('pointerdown', (e) => {
    for (const [b, x] of pops) if (!x.hidden && !x.contains(e.target) && !b.contains(e.target)) open(x, false);
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const [, x] of pops) if (!x.hidden) open(x, false); });

  /* ----- Громкость компьютера ----- */
  let dragging = false, poll = 0;
  function volShow(x, err) {
    const pct = !x ? '—' : x.mute ? tr('без звука') : x.v + '%';
    label(volBtn, x ? (x.mute ? '0%' : x.v + '%') : '—');
    volBtn.classList.toggle('muted', !!(x && x.mute));
    $('tabVolPct').textContent = pct;
    $('tabVolPct').classList.toggle('muted', !!(x && x.mute));
    if (x && !dragging) $('tabVolRange').value = String(x.v);
    if (x) $('tabVolRange').style.setProperty('--v', x.v + '%');
    label($('tabVolMute'), tr(x && x.mute ? 'Включить звук' : 'Выключить звук'));
    $('tabVolMute').classList.toggle('on', !!(x && x.mute));
    $('tabVolErr').hidden = !err;
    $('tabVolErr').textContent = err || '';
    // На компьютере без Windows регулировать нечего — кнопку не показывать
    volBtn.hidden = !!err && /Windows/.test(err) && !x;
  }
  const unsub = H.onSysVol(volShow);
  window.addEventListener('pagehide', () => { unsub(); H.volPanel(false); H.volRelease(); });
  const refresh = () => H.sysVol('get').catch(() => { /* текст ошибки — в окне */ });
  function volOpen(on) {
    H.volPanel(on);
    clearInterval(poll);
    if (!on) { H.volRelease(); return; }
    volShow(H.sysLast(), H.sysErr());
    refresh();
    poll = setInterval(() => { if (!dragging) refresh(); }, 4000); // громкость могли поменять на самом компьютере
  }
  // «−» / «+»: нажали — шаг 5, держат — всё быстрее (tab.js: holdPress), отпустили — стоп
  for (const [id, d] of [['tabVolDn', -1], ['tabVolUp', 1]]) {
    const b = $(id);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* нет */ } H.volHold(d); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => H.volRelease());
    b.addEventListener('click', (e) => { if (e.detail === 0) H.sysStep(d * 5); }); // с клавиатуры (Enter / пробел)
    b.addEventListener('contextmenu', (e) => e.preventDefault()); // долгое нажатие на iPad — не меню
  }
  const range = $('tabVolRange');
  range.addEventListener('pointerdown', () => { dragging = true; });
  range.addEventListener('input', () => {
    const v = Number(range.value);
    $('tabVolPct').textContent = v + '%';
    range.style.setProperty('--v', v + '%');
    H.sysSet(v); // пока ждём ответа — остаётся последнее положение
  });
  range.addEventListener('change', () => { dragging = false; H.sysSet(Number(range.value)); });
  $('tabVolMute').addEventListener('click', () => H.sysVol('mute').catch(() => { /* текст ошибки — в окне */ }));
  refresh(); // процент на кнопке — сразу

  /* ----- Планшет: масштаб, весь экран, отключиться ----- */
  const pdoc = window.parent.document;
  const canFull = !!(pdoc.documentElement.requestFullscreen || pdoc.documentElement.webkitRequestFullscreen);
  $('tabFull').hidden = !canFull;
  function sync() {
    const s = H.getScale();
    $('tabRange').value = String(Math.round(s * 100));
    $('tabPct').textContent = Math.round(s * 100) + '%';
    const full = !!(pdoc.fullscreenElement || pdoc.webkitFullscreenElement);
    label($('tabFull'), tr(full ? 'Обычный экран' : 'Весь экран'));
  }
  const replace = () => setTimeout(() => { for (const [b, x] of pops) if (!x.hidden) place(b, x); }, 260);
  const step = (d) => { H.setScale(Math.round((H.getScale() + d) * 20) / 20, true); sync(); replace(); };
  $('tabMinus').addEventListener('click', () => step(-0.05));
  $('tabPlus').addEventListener('click', () => step(0.05));
  // Пока тянут ползунок — окно плавно увеличивается картинкой; перестраивается при отпускании (иначе ползунок уезжал бы из-под пальца)
  $('tabRange').addEventListener('input', () => { $('tabPct').textContent = $('tabRange').value + '%'; H.previewScale(Number($('tabRange').value) / 100); });
  $('tabRange').addEventListener('change', () => { H.setScale(Number($('tabRange').value) / 100, true); sync(); replace(); });
  $('tabAuto').addEventListener('click', () => { H.autoScale(true); sync(); replace(); });
  $('tabFull').addEventListener('click', () => {
    const el = pdoc.documentElement;
    const full = !!(pdoc.fullscreenElement || pdoc.webkitFullscreenElement);
    try {
      if (full) (pdoc.exitFullscreen || pdoc.webkitExitFullscreen).call(pdoc);
      else (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
    } catch { /* не дали */ }
    setTimeout(sync, 400);
  });
  $('tabBye').addEventListener('click', async () => {
    open(pop, false);
    try { if (typeof liveSnap === 'function') window.api.wpShowPut(liveSnap()); } catch { /* что успели */ }
    try { if (typeof profFlush === 'function') await profFlush(); } catch { /* связь могла пропасть */ }
    H.disconnect();
  });
  window.TabUi = { sync: () => { if (!pop.hidden) sync(); for (const [b, x] of pops) if (!x.hidden) place(b, x); } };
})();
