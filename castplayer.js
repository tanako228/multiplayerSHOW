/* ===== Проигрыватели трансляций под предпросмотром: звук AirPlay и Miracast =====
   Появляются сами, пока телефон или компьютер подключён. Управлять можно только звуком: выключить и громкость.
   Выбор помнит settings.castSound = { airplay: { vol, mute }, miracast: … } — следующая трансляция начнётся с ним.
   Громкость ставит castsound.js (микшер Windows). */
const CastPlayer = (() => {
  const api = window.api;
  const KINDS = { airplay: 'AirPlay', miracast: 'Miracast' };
  const on = { airplay: false, miracast: false };
  const cards = {};
  const get = (k) => { const s = (settings.castSound || {})[k] || {}; return { vol: s.vol == null ? 1 : s.vol, mute: !!s.mute }; };

  let saveT = 0;
  function put(k, patch) {
    settings.castSound = { ...settings.castSound, [k]: { ...get(k), ...patch } };
    push();
    paint();
    clearTimeout(saveT);
    saveT = setTimeout(saveSettings, 250); // ползунок шлёт десятки значений — на диск последнее
  }
  const push = () => { if (api.castSound) api.castSound({ airplay: get('airplay'), miracast: get('miracast') }).catch(() => {}); };
  const mute = (k, v) => put(k, { mute: v });

  function card(k) {
    const box = $('vplayer').cloneNode(true); // тот же вид, что у остальных проигрывателей
    const el = (id) => box.querySelector('#' + id);
    const o = { box, name: el('vName'), kind: el('vKind'), mute: el('vMute'), vol: el('vVolume'), pct: document.createElement('span') };
    for (const id of ['vPlay', 'vMarks', 'vStop']) el(id).remove();
    box.querySelector('.pm-time').remove();
    box.querySelector('.pm-seek').remove();
    for (const x of [box, ...box.querySelectorAll('[id]')]) x.removeAttribute('id');
    box.className = 'pmc cast-pl';
    box.dataset.cast = k;
    o.kind.textContent = KINDS[k];
    o.pct.className = 'pm-time';
    o.kind.after(o.pct);
    o.vol.removeAttribute('style');
    o.vol.dataset.nodef = '';
    o.vol.setAttribute('aria-label', 'Громкость трансляции');
    o.vol.title = 'Громкость трансляции';
    o.vol.addEventListener('input', () => put(k, { vol: o.vol.value / 100, mute: false }));
    o.vol.addEventListener('wheel', (e) => {
      e.preventDefault();
      put(k, { vol: Math.max(0, Math.min(100, Math.round(get(k).vol * 100) + (e.deltaY < 0 ? 5 : -5))) / 100, mute: false });
    }, { passive: false });
    o.mute.addEventListener('click', () => mute(k, !get(k).mute));
    $('xplayer').after(box);
    return o;
  }
  function paint() {
    for (const k of Object.keys(KINDS)) {
      if (!on[k]) { if (cards[k]) cards[k].box.hidden = true; continue; }
      const o = cards[k] || (cards[k] = card(k));
      const s = get(k);
      o.box.hidden = false;
      o.box.classList.toggle('muted', s.mute);
      o.name.textContent = 'Звук трансляции';
      o.pct.textContent = s.mute ? 'без звука' : Math.round(s.vol * 100) + ' %';
      if (Number(o.vol.value) !== Math.round(s.vol * 100)) o.vol.value = String(Math.round(s.vol * 100));
      o.mute.classList.toggle('on', s.mute);
      o.mute.setAttribute('aria-pressed', String(s.mute));
      o.mute.setAttribute('aria-label', 'Выключить звук трансляции');
      o.mute.title = s.mute ? 'Включить звук трансляции' : 'Выключить звук трансляции (запомнится)';
    }
  }
  async function look() {
    if (!api.castState || !api.castSound) return;
    const st = await api.castState(false).catch(() => null);
    if (!st || st.mac) return;
    on.airplay = !!st.airplay.on;
    on.miracast = !!st.miracast.on;
    paint();
  }
  if (api.onCastEvent) api.onCastEvent((m) => { if (m && m.kind) look(); });
  if (api.castSound) { push(); setTimeout(look, 1500); }

  // Пункт меню источника: выбрать заранее, до подключения
  const menuItem = (k) => (api.castSound && KINDS[k] ? [{ label: get(k).mute ? 'Включить звук' : 'Выключить звук', icon: 'audio', title: 'Запомнится и для следующих трансляций', fn: () => mute(k, !get(k).mute) }] : []);
  return { menuItem, remote: () => { push(); paint(); }, busy: () => on.airplay || on.miracast };
})();
