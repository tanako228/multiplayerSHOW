/* ===== «Музыка с компьютера»: плеер других программ под предпросмотром (#xplayer) =====
   YouTube в браузере, YouTube Music, Spotify… — всё, что Windows сама показывает как «сейчас играет».
   Звук идёт из той программы, мы только управляем: пауза, перемотка, дальше/назад, громкость.
   Главный процесс — sysmedia.js: событие 'sysmedia' { list } | { art, url } | { refused }, команда sysMediaCmd({ c, id, v }).
   Плеер виден, только пока такая музыка есть и включена settings.sysPlayer («Настройки → Общие → Правая колонка»).
   Удалённое управление: окно B видит и ведёт музыку компьютера A — команды и события идут обычной «трубой» workplace.js. */
const SysPlayer = (() => {
  const api = window.api;
  let list = [];            // что сейчас открыто в других программах
  const arts = new Map();   // id → обложка
  let pick = '';            // какая программа в плеере
  let can = false;          // на этом компьютере (или на A) такое возможно
  let drag = false;         // тянут шкалу времени
  const hold = {};          // только что поставленные громкость и место: пока Windows не ответила, показываем их

  const cur = () => list.find((s) => s.id === pick) || null;
  const held = (k, s) => (hold[k] && hold[k].id === s.id && Date.now() < hold[k].till ? hold[k] : null);
  const at = (s) => {
    if (s.gone) return 0;
    const h = held('seek', s);
    const t = h ? h.v + (on(s) ? (Date.now() - h.w) / 1000 : 0) : s.t + (s.play ? ((Date.now() - s.w) / 1000) * s.rate : 0);
    return Math.max(0, s.d ? Math.min(t, s.d) : t);
  };
  const on = (s) => { const h = held('play', s); return h ? h.v : s.play; };
  const send = (c, v) => { const s = cur(); if (s) api.sysMediaCmd({ c, id: s.id, v }).catch(() => {}); };

  // Кого показывать: выбранную программу; она молчит, а другая играет — ту, что играет
  function choose() {
    const c = cur();
    if (c && (c.play || c.gone)) return; // пропала на миг (переключает песню) — ждём её
    const p = list.find((s) => s.play);
    if (p) pick = p.id; else if (!c) pick = list.length ? list[0].id : '';
  }

  function take(x) {
    if (!x) return;
    if (x.refused) { flashStatus('Эта программа не выполнила команду'); return; }
    if (x.art) { if (x.url) arts.set(x.art, x.url); else arts.delete(x.art); paint(); return; }
    if (!Array.isArray(x.list)) return;
    const was = list;
    list = x.list.map((s) => ({ ...s, w: Date.now() }));
    turn(was);
    choose();
    paint();
  }

  /* «Играет только один плеер» (settings.oneMusic): заиграло одно — другое на паузу. Музыку программы ведёт только
     компьютер, где она звучит (muRemote — это пульт). Видео на экране музыка с компьютера не останавливает: идёт показ */
  let ownAt = 0; // когда заиграла своя музыка
  const one = () => settings.oneMusic && settings.sysPlayer !== false && !muRemote();
  function hush() {
    ownAt = Date.now();
    for (const s of list) if (s.play || s.gone) api.sysMediaCmd({ c: 'pause', id: s.id }).catch(() => {});
    if (cur()) { put('play', false, 1500); paint(); }
  }
  function turn(was) {
    if (!one()) return;
    const rose = list.some((s) => { const o = was.find((y) => y.id === s.id); return s.play && !s.gone && !(o && o.play); });
    if (!rose || audio.paused) return;
    // Свою включили только что, а браузер как раз менял песню и заиграл снова — это не человек нажал: молчать ему
    if (Date.now() - ownAt < 4000) hush(); else pauseMusic();
  }
  audio.addEventListener('play', () => { if (one()) hush(); });
  // Видео на экране: только со звуком — фоны без звуковой дорожки музыке не мешают (дорожка видна через миг после пуска)
  function videoOn(v) {
    setTimeout(() => {
      if (one() && !v.paused && !settings.videoMute && videoVol > 0 && v.webkitAudioDecodedByteCount > 0) hush();
    }, 400);
  }
  // Галочку поставили, когда звучит и то и другое, — остаётся музыка программы
  $('oneMusic').addEventListener('change', () => { if ($('oneMusic').checked && !muMedia().paused) hush(); });

  const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  function time() {
    const s = cur();
    if (!s || drag) return;
    text($('xTime'), fmt(at(s)));
    $('xSeek').value = s.d ? String(Math.round((at(s) / s.d) * 1000)) : '0';
    pmSeek($('xSeek'));
  }
  function paint() {
    const s = settings.sysPlayer === false ? null : cur();
    const box = $('xplayer');
    $('oneMusicBox').hidden = !can || settings.sysPlayer === false;
    box.hidden = !s;
    if (!s) return;
    box.classList.toggle('idle', !on(s));
    text($('xKind'), s.app);
    text($('xName'), s.title);
    text($('xBy'), s.artist);
    $('xBy').hidden = !s.artist;
    $('xName').title = [s.title, s.artist, s.album].filter(Boolean).join('\n');
    const art = arts.get(s.id) || '';
    $('xArt').hidden = !art;
    if (art && $('xArt').src !== art) $('xArt').src = art;
    text($('xPlay'), on(s) ? '❚❚' : '▶');
    $('xPlay').title = on(s) ? 'Пауза' : 'Играть';
    $('xPlay').disabled = !(s.gone || s.can.pause || s.can.play);
    $('xPrev').disabled = !(s.gone || s.can.prev);
    $('xMenu').hidden = list.length < 2;
    $('xNext').disabled = !(s.gone || s.can.next);
    $('xSeek').disabled = !(s.can.seek && s.d);
    if (!drag) text($('xTimeEnd'), s.d ? fmt(s.d) : '–:––'); // прямой эфир — конца нет
    // Громкость — самой программы, как в микшере Windows; программа ещё не звучала — управлять нечем
    const hv = held('vol', s), hm = held('mute', s);
    const mute = hm ? hm.v : s.mute;
    const noVol = s.vol == null;
    $('xVolume').disabled = $('xMute').disabled = noVol;
    $('xVolume').value = String(Math.round((hv ? hv.v : noVol ? 1 : s.vol) * 100));
    $('xVolume').title = noVol ? 'Громкость этой программы сейчас недоступна' : 'Громкость программы целиком: в браузере — всех его вкладок';
    box.classList.toggle('muted', mute);
    $('xMute').classList.toggle('on', mute);
    $('xMute').setAttribute('aria-pressed', String(mute));
    $('xMute').title = mute ? 'Включить звук программы' : 'Выключить звук программы (Mute)';
    time();
  }

  const put = (k, v, ms) => { const s = cur(); if (s) hold[k] = { id: s.id, v, w: Date.now(), till: Date.now() + ms }; };
  $('xPlay').addEventListener('click', () => { const s = cur(); if (s) { const p = !on(s); ownAt = 0; put('play', p, s.gone ? 15000 : 1500); send(p ? 'play' : 'pause'); paint(); } });
  // Переключаем: пока программа грузит песню, старые название и время не держим, а «играет» не мигает
  const step = (c) => { const s = cur(); if (!s) return; if (on(s)) put('play', true, 4000); send(c); };
  $('xPrev').addEventListener('click', () => step('prev'));
  $('xNext').addEventListener('click', () => step('next'));
  // Тянут — видно время; место меняется, когда отпустили (браузеру хватает одной команды вместо сотни)
  $('xSeek').addEventListener('input', () => { const s = cur(); if (s) { drag = true; text($('xTime'), fmt((s.d * $('xSeek').value) / 1000)); } });
  $('xSeek').addEventListener('change', () => {
    drag = false;
    const s = cur();
    if (!s || !s.d) return;
    const v = (s.d * $('xSeek').value) / 1000;
    put('seek', v, 1500);
    send('seek', v);
    time();
  });
  // Громкость — сразу, но не чаще 15 раз в секунду; последнее значение уходит всегда
  let volT = 0;
  function volume() {
    const v = $('xVolume').value / 100;
    put('vol', v, 1500);
    put('mute', false, 1500);
    if (!volT) volT = setTimeout(() => { volT = 0; send('vol', $('xVolume').value / 100); }, 66);
    paint();
  }
  $('xVolume').addEventListener('input', volume);
  $('xVolume').addEventListener('wheel', (e) => {
    e.preventDefault();
    if ($('xVolume').disabled) return;
    $('xVolume').value = String(Math.max(0, Math.min(100, Number($('xVolume').value) + (e.deltaY < 0 ? 5 : -5))));
    volume();
  }, { passive: false });
  $('xMute').addEventListener('click', () => {
    const on = !$('xMute').classList.contains('on');
    put('mute', on, 1500);
    send('mute', on);
    paint();
  });
  // ☰ — откуда музыка (видна, только когда программ несколько)
  $('xMenu').addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    showMenu({ clientX: r.left, clientY: r.bottom + 4 }, [{ head: 'Откуда музыка' },
      ...list.map((s) => ({ label: (s.id === pick ? '✓ ' : '') + s.app + (s.title ? ' · ' + s.title : ''), fn: () => { pick = s.id; paint(); } }))]);
  });

  function set(on) {
    settings.sysPlayer = !!on;
    saveSettings();
    document.querySelectorAll('.as-form').forEach((f) => { if (typeof asForm === 'function') asForm(f); }); // галочка в настройках
    listen();
    paint();
  }
  function listen() {
    if (!api.sysMediaWatch) return;
    api.sysMediaWatch(settings.sysPlayer !== false).then((ok) => { can = !!ok; if (!can) list = []; paint(); }, () => { /* старая программа на A */ });
  }

  if (api.onSysMedia) api.onSysMedia(take);
  setInterval(() => { const s = cur(); if (s && !$('xplayer').hidden) { if (on(s) === $('xplayer').classList.contains('idle')) paint(); else if (on(s)) time(); } }, 500);
  // Через несколько секунд после запуска: сначала — сама программа
  setTimeout(listen, 4000);
  return { set, can: () => can, on: () => settings.sysPlayer !== false, playing: () => { const s = cur(); return !!s && on(s) && settings.sysPlayer !== false; }, take, videoOn };
})();
