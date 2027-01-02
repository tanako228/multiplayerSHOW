// Общая «сцена»: рисует содержимое экрана (картинка, видео, текст, свой слайд) с переходами
// и слой рисунка поверх. Используется в окне вывода, в предпросмотре и в редакторе.
//
// Оформление текста (style, оно же «тема»):
//   font, scale, color, bg, showTranslation, refShort (место сокращённо) — как раньше;
//   bgUrl, bgVideo — фон-картинка или фон-видео; blur — размытие фона (пиксели при 1080p);
//   dim — затемнение фона 0…0.9; weight — 400/600/800; italic; align — left/center/right;
//   valign — top/middle/bottom; shadow; upper — заглавные буквы; lineHeight; pad — поля в %.
const Scene = (() => {
  const FONTS = {
    segoe: '"Segoe UI", system-ui, sans-serif',
    georgia: 'Georgia, "Times New Roman", serif',
    arial: 'Arial, Helvetica, sans-serif',
    times: '"Times New Roman", Times, serif',
    verdana: 'Verdana, Geneva, sans-serif',
    tahoma: 'Tahoma, Verdana, sans-serif',
    trebuchet: '"Trebuchet MS", sans-serif',
    calibri: 'Calibri, Carlito, sans-serif',
    cambria: 'Cambria, Georgia, serif',
    bahnschrift: 'Bahnschrift, "Segoe UI", sans-serif',
    impact: 'Impact, "Arial Black", sans-serif',
    courier: '"Courier New", monospace',
  };
  const FONT_NAMES = {
    segoe: 'Segoe UI', georgia: 'Georgia', arial: 'Arial', times: 'Times New Roman', verdana: 'Verdana', tahoma: 'Tahoma',
    trebuchet: 'Trebuchet MS', calibri: 'Calibri', cambria: 'Cambria', bahnschrift: 'Bahnschrift', impact: 'Impact', courier: 'Courier New',
  };
  const family = (f) => FONTS[f] || (f ? `"${String(f).replace(/"/g, '')}", sans-serif` : FONTS.segoe);

  // Переходы: in — как входит новый слайд, out — как уходит старый (нет — старый просто лежит под новым), ease — плавность,
  // x — наплыв: старый гаснет, пока новый проявляется (animSwap). Список для окон выбора — TRANS (id, название); новый переход — строка здесь.
  // Сменился только текст (тот же шаблон темы или тот же фон, textSwap): анимируется текст, фон стоит. tin/tout — свои кадры для текста
  // (иначе in/out; нет out — старый текст гаснет в первой половине, OUT_Q). whole — переход всегда всего слайда (через чёрное, наезд, толчок, переворот)
  const TL = (x, y) => `translate(${x}, ${y})`;
  const P3 = 'perspective(2400px) ';
  const EIO = 'cubic-bezier(.45,0,.55,1)'; // мягкий разгон и мягкая остановка, без рывков на краях
  const OUT_Q = [{ opacity: 1, easing: 'ease-in' }, { opacity: 0, offset: 0.45 }, { opacity: 0 }];
  const TRD = {
    // Плавно: слои — встречный наплыв (сумма яркостей постоянна). Текст — старый мягко гаснет, новый мягко проявляется,
    // почти не накладываясь: двоение строк посередине и выглядело как «размытие»
    fade: { name: 'Плавно (наплыв)', in: [{ opacity: 0 }, { opacity: 1 }], x: true, ease: EIO,
      tin: [{ opacity: 0 }, { opacity: 0, offset: 0.3, easing: EIO }, { opacity: 1 }], tout: [{ opacity: 1, easing: EIO }, { opacity: 0, offset: 0.7 }, { opacity: 0 }] },
    black: { name: 'Через чёрное', in: [{ opacity: 0 }, { opacity: 0, offset: 0.5, easing: EIO }, { opacity: 1 }], out: [{ opacity: 1, easing: EIO }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], ease: 'linear', whole: true },
    blur: { name: 'Размытие', in: [{ opacity: 0, filter: 'blur(3cqh)' }, { opacity: 1, filter: 'blur(0)' }], out: [{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(3cqh)' }], ease: EIO },
    slide: { name: 'Сдвиг', in: [{ opacity: 0, transform: 'translateX(12%)' }, { opacity: 1, transform: 'translateX(0)' }], out: [{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(-12%)' }], ease: 'cubic-bezier(.25,.75,.3,1)' },
    slideL: { name: 'Сдвиг слева', in: [{ opacity: 0, transform: 'translateX(-12%)' }, { opacity: 1, transform: 'translateX(0)' }], out: [{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(12%)' }], ease: 'cubic-bezier(.25,.75,.3,1)' },
    slideUp: { name: 'Сдвиг снизу', in: [{ opacity: 0, transform: 'translateY(12%)' }, { opacity: 1, transform: 'translateY(0)' }], out: [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-12%)' }], ease: 'cubic-bezier(.25,.75,.3,1)' },
    slideDown: { name: 'Сдвиг сверху', in: [{ opacity: 0, transform: 'translateY(-12%)' }, { opacity: 1, transform: 'translateY(0)' }], out: [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(12%)' }], ease: 'cubic-bezier(.25,.75,.3,1)' },
    cover: { name: 'Наезд справа', in: [{ transform: TL('100%', 0) }, { transform: TL(0, 0) }], ease: 'ease-in-out', whole: true },
    coverL: { name: 'Наезд слева', in: [{ transform: TL('-100%', 0) }, { transform: TL(0, 0) }], ease: 'ease-in-out', whole: true },
    coverUp: { name: 'Наезд снизу', in: [{ transform: TL(0, '100%') }, { transform: TL(0, 0) }], ease: 'ease-in-out', whole: true },
    coverDown: { name: 'Наезд сверху', in: [{ transform: TL(0, '-100%') }, { transform: TL(0, 0) }], ease: 'ease-in-out', whole: true },
    push: { name: 'Толкнуть влево', in: [{ transform: TL('100%', 0) }, { transform: TL(0, 0) }], out: [{ transform: TL(0, 0) }, { transform: TL('-100%', 0) }], ease: 'ease-in-out', whole: true },
    pushR: { name: 'Толкнуть вправо', in: [{ transform: TL('-100%', 0) }, { transform: TL(0, 0) }], out: [{ transform: TL(0, 0) }, { transform: TL('100%', 0) }], ease: 'ease-in-out', whole: true },
    pushUp: { name: 'Толкнуть вверх', in: [{ transform: TL(0, '100%') }, { transform: TL(0, 0) }], out: [{ transform: TL(0, 0) }, { transform: TL(0, '-100%') }], ease: 'ease-in-out', whole: true },
    pushDown: { name: 'Толкнуть вниз', in: [{ transform: TL(0, '-100%') }, { transform: TL(0, 0) }], out: [{ transform: TL(0, 0) }, { transform: TL(0, '100%') }], ease: 'ease-in-out', whole: true },
    zoom: { name: 'Увеличение', in: [{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'scale(1)' }], out: [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.18)' }], ease: EIO },
    zoomIn: { name: 'Из глубины', in: [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }] },
    zoomOut: { name: 'Навстречу', in: [{ opacity: 0, transform: 'scale(1.5)' }, { opacity: 1, transform: 'scale(1)' }], out: [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.85)' }] },
    // Шторки: старое закрывается той же кромкой, что открывает новое — без щели между ними
    wipe: { name: 'Шторка вправо', in: [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], out: [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 0 100%)' }], ease: 'ease-in-out' },
    wipeL: { name: 'Шторка влево', in: [{ clipPath: 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0)' }], out: [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 100% 0 0)' }], ease: 'ease-in-out' },
    wipeUp: { name: 'Шторка вверх', in: [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], out: [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], ease: 'ease-in-out' },
    wipeDown: { name: 'Шторка вниз', in: [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], out: [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(100% 0 0 0)' }], ease: 'ease-in-out' },
    split: { name: 'Раскрытие от центра', in: [{ clipPath: 'inset(0 50% 0 50%)' }, { clipPath: 'inset(0 0 0 0)' }], ease: 'ease-in-out' },
    splitV: { name: 'Раскрытие по горизонтали', in: [{ clipPath: 'inset(50% 0 50% 0)' }, { clipPath: 'inset(0 0 0 0)' }], ease: 'ease-in-out' },
    circle: { name: 'Круг', in: [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }], ease: 'ease-in' },
    diamond: { name: 'Ромб', in: [{ clipPath: 'polygon(50% 50%, 50% 50%, 50% 50%, 50% 50%)' }, { clipPath: 'polygon(50% -50%, 150% 50%, 50% 150%, -50% 50%)' }], ease: 'ease-in' },
    flip: { name: 'Переворот', in: [{ opacity: 0, transform: P3 + 'rotateY(90deg)' }, { opacity: 0, transform: P3 + 'rotateY(90deg)', offset: 0.5 }, { opacity: 1, transform: P3 + 'rotateY(0deg)' }],
      out: [{ opacity: 1, transform: P3 + 'rotateY(0deg)' }, { opacity: 0, transform: P3 + 'rotateY(-90deg)', offset: 0.5 }, { opacity: 0, transform: P3 + 'rotateY(-90deg)' }], ease: 'linear', whole: true },
    flipV: { name: 'Переворот вверх', in: [{ opacity: 0, transform: P3 + 'rotateX(-90deg)' }, { opacity: 0, transform: P3 + 'rotateX(-90deg)', offset: 0.5 }, { opacity: 1, transform: P3 + 'rotateX(0deg)' }],
      out: [{ opacity: 1, transform: P3 + 'rotateX(0deg)' }, { opacity: 0, transform: P3 + 'rotateX(90deg)', offset: 0.5 }, { opacity: 0, transform: P3 + 'rotateX(90deg)' }], ease: 'linear', whole: true },
    spin: { name: 'Вращение', in: [{ opacity: 0, transform: 'rotate(-90deg) scale(.3)' }, { opacity: 1, transform: 'rotate(0deg) scale(1)' }] },
    drop: { name: 'Падение', in: [{ opacity: 0, transform: 'translateY(-12%)' }, { opacity: 1, transform: 'translateY(1.5%)', offset: 0.7 }, { opacity: 1, transform: 'translateY(0)' }] },
  };
  const TRANS = [...Object.entries(TRD).map(([k, v]) => [k, v.name]), ['none', 'Без перехода']];
  // Анимация входа (и ухода старых слоёв, если у перехода есть out)
  function animIn(el, tr, ms) {
    const d = TRD[tr && tr.type] || TRD.fade;
    return el.animate(d.in, { duration: ms, easing: d.ease || 'ease-out' });
  }
  function animOut(els, tr, ms) {
    const d = TRD[tr && tr.type];
    if (!d || !d.out) return;
    els.forEach((n) => n.animate(d.out, { duration: ms, easing: d.ease || 'ease-out', fill: 'forwards' }));
  }
  // Сменился только текст (textSwap в show): новый текст входит, старый уходит — каждый своими кадрами перехода.
  // themed — блоки текста шаблона (у блока со своей анимацией появления/исчезновения — она, а не переход); иначе — .content простой темы
  const textEls = (n, leaving, themed) => (themed
    ? [...n.querySelectorAll(':scope > .ob.dyn')].filter((el) => !(leaving ? el._out : el._in)).map((el) => el._tx || el)
    : [...n.querySelectorAll(':scope > .content')]);
  const ownEase = (f) => f.some((k) => k.easing); // у кадров своя плавность — общий ход ровный
  function animText(el, olds, d, ms, themed) {
    const fin = d.tin || d.in;
    const fout = d.tout || d.out || OUT_Q;
    textEls(el, false, themed).forEach((t) => t.animate(fin, { duration: ms, easing: ownEase(fin) ? 'linear' : d.ease || 'ease-out' }));
    olds.forEach((n) => textEls(n, true, themed).forEach((t) => t.animate(fout, { duration: ms, easing: ownEase(fout) ? 'linear' : d.ease || 'ease-out', fill: 'forwards' })));
  }
  // Видео фона того же шаблона при переходе всего слайда: новое начинает с того же места, что старое (без скачка на начало)
  function syncVideo(nv, ov) {
    const t0 = performance.now();
    const at = ov.currentTime || 0;
    const seek = () => {
      try {
        let t = at + (performance.now() - t0) / 1000;
        if (nv.loop && nv.duration > 0) t %= nv.duration;
        nv.currentTime = t;
      } catch { /* не успело загрузиться — пусть идёт с начала */ }
    };
    if (nv.readyState >= 1) seek(); else nv.addEventListener('loadedmetadata', seek, { once: true });
  }
  const opNow = (n) => { const o = Number(getComputedStyle(n).opacity); return Number.isFinite(o) ? o : 1; };
  const clearBg = (cs) => cs.backgroundImage === 'none' && /^(rgba\(0, 0, 0, 0\)|rgb\(0, 0, 0\)|transparent)$/.test(cs.backgroundColor);
  // Смена: el — новое (уже в box), olds — уходящие соседи. Наплыв (x): старое гаснет от своей яркости, новое проявляется — одновременно.
  // Старое и новое складываются (plus-lighter) в отдельной группе (isolation): как в кино — на сплошном фоне яркость не проседает,
  // на прозрачном (текст поверх видео) старый текст не висит под новым. Слой со своими анимациями ухода уходит сам, как раньше.
  function animSwap(el, olds, tr, ms) {
    const d = TRD[tr && tr.type] || TRD.fade;
    if (!d.x) { animOut(olds, tr, ms); return animIn(el, tr, ms); }
    const ease = d.ease || 'ease-out';
    const fade = olds.filter((n) => !outTime(n));
    const box = el.parentNode;
    // Складывать можно, только если в группе нет ничего, кроме них (рисунок сверху не мешает) и под ними пусто или чёрное
    const add = !!box && clearBg(getComputedStyle(box)) && [...box.children].every((n) => n === el || n.matches('svg.ink')
      || (fade.includes(n) && !n.classList.contains('leaving') && !n.classList.contains('gone')));
    fade.forEach((n) => n.animate([{ opacity: opNow(n) }, { opacity: 0 }], { duration: ms, easing: ease, fill: 'forwards' }));
    const a = el.animate(d.in, { duration: ms, easing: ease });
    if (!add) return a;
    [el, ...fade].forEach((n) => { n.style.mixBlendMode = 'plus-lighter'; });
    box._swaps = (box._swaps || 0) + 1;
    box.style.isolation = 'isolate';
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      // Последний наплыв в группе закончился — обычное наложение (пока идёт новый — он сам всё уберёт)
      if (--box._swaps > 0) return;
      box._swaps = 0;
      box.style.isolation = '';
      [...box.children].forEach((n) => { n.style.mixBlendMode = ''; });
    };
    a.addEventListener('finish', end);
    a.addEventListener('cancel', end);
    return a;
  }

  const style = document.createElement('style');
  style.textContent = `
    .layer { position: absolute; inset: 0; background: #000; overflow: hidden; container-type: size; }
    .layer > img.media, .layer > video.media { width: 100%; height: 100%; display: block; }
    .layer .bgm { position: absolute; inset: -3%; width: 106%; height: 106%; object-fit: cover; }
    .layer .dim { position: absolute; inset: 0; }
    .layer .content { position: absolute; inset: 0; display: flex; flex-direction: column; box-sizing: border-box; }
    .layer.text .body { line-height: 1.25; font-weight: 500; max-width: 100%; overflow-wrap: break-word; }
    .layer.text sup { font-size: .55em; opacity: .7; margin-right: .15em; }
    .layer.text .ref { margin-top: .9em; opacity: .8; font-weight: 600; }
    .layer .par { display: flex; justify-content: space-between; gap: 1.2em; width: 100%; align-items: flex-start; }
    .layer .lg2 { font-size: .8em; opacity: .85; margin-top: .5em; }
    .layer .lg2.li { margin-top: 0; }
    .layer .lg2.li + .lg1.li { margin-top: .35em; }
    .layer .pc > .lg2 { font-size: 1em; margin-top: 0; }
    .layer .par > .pc { flex: 1 1 0; min-width: 0; overflow-wrap: break-word; }
    .layer .el { position: absolute; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; }
    .layer .el.t { white-space: pre-wrap; overflow-wrap: break-word; line-height: 1.2; }
    .layer .el img { width: 100%; height: 100%; display: block; }
    .layer .live-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 6%; text-align: center; color: #9fb3c8; font: 500 3.2cqh "Segoe UI", sans-serif; }
    svg.ink { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 5; overflow: visible; }
    .slot { position: absolute; inset: 0; overflow: hidden; }
    .slot > .layer { background: transparent; }
    .layer.themed { background: transparent; }
    .layer .tbg { position: absolute; inset: 0; overflow: hidden; }
    .layer .tbg > img, .layer .tbg > video { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
    .layer .tbg > .soft { inset: -3%; width: 106%; height: 106%; }
    .layer .ob { position: absolute; box-sizing: border-box; display: flex; flex-direction: column; }
    .layer .ob.t2 { overflow: hidden; }
    .layer .ob.t2.vis { overflow: visible; }
    .layer .ob .pl { position: relative; max-width: 100%; box-sizing: border-box; }
    .layer .ob .tx { white-space: pre-line; overflow-wrap: break-word; }
    .layer .ob .tx sup { font-size: .55em; opacity: .7; margin-right: .15em; }
    .layer .ob .tx .ref { margin-top: .9em; opacity: .8; font-weight: 600; font-size: max(.5em, 2.5cqh); }
    .layer .ob .ln2 { -webkit-box-decoration-break: clone; box-decoration-break: clone; }
    .layer .ob .pf { position: absolute; left: 50%; top: 50%; box-sizing: border-box; }
    .layer .ob > .plw { position: absolute; left: 0; right: 0; box-sizing: border-box; pointer-events: none; }
    .layer .ob .w { display: inline-block; white-space: nowrap; }
    .layer .ob .w > .u { display: inline-block; }
    .layer .ob > .shp, .layer .ob > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .layer .ob > .ln { position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-50%); }
    .layer .ob > .ah { position: absolute; right: 0; top: 50%; transform: translateY(-50%); clip-path: polygon(0 0, 100% 50%, 0 100%); }
    .layer .ob > .m { width: 100%; height: 100%; display: block; }
    .layer.leaving > :not(.ob.dyn), .layer.leaving .pf, .layer.leaving .plw { visibility: hidden; }
    .layer.ghost { background: transparent !important; }
    .layer.ghost > :not(.content) { visibility: hidden; }
    .layer.leaving .ob.dyn, .layer.leaving .ob.dyn .pl, .layer.leaving .ob.dyn .ln2 { background: none !important; backdrop-filter: none !important; box-shadow: none !important; border-color: transparent !important; }
  `;
  document.head.append(style);

  function make(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  /* Выделение в тексте слайда («Быстрая правка», правка на холсте редактора): <b>жирный</b>, <i>курсив</i>, <u>подчёркнутый</u>.
     Других тегов нет — всё остальное выводится как есть (текст песни с «<» не ломается) */
  // <b> <i> <u>, <c=#rrggbb> — цвет слов, <s=1.5> — размер относительно текста блока (richtext.js)
  const RICH_RE = /(<(?:\/?[biu]|\/[cs]|c=#[\da-f]{6}|s=\d+(?:\.\d+)?)>)/i;
  function richInto(el, text) {
    text = text == null ? '' : String(text);
    if (!RICH_RE.test(text)) { el.textContent = text; return el; }
    el.textContent = '';
    const stack = [el];
    for (const part of text.split(RICH_RE)) {
      if (!part) continue;
      const m = /^<(\/?)([biucs])(?:=([^>]+))?>$/i.exec(part);
      if (!m) { stack[stack.length - 1].append(document.createTextNode(part)); continue; }
      const tag = m[2].toLowerCase();
      if (!m[1] && m[3]) {
        const n = document.createElement('span');
        n.dataset[tag === 'c' ? 'c' : 's'] = m[3];
        n._tag = tag;
        if (tag === 'c') { n.style.color = m[3]; n.style.webkitTextFillColor = m[3]; } else n.style.fontSize = m[3] + 'em';
        stack[stack.length - 1].append(n); stack.push(n); continue;
      }
      if (!m[1]) { const n = document.createElement(tag); stack[stack.length - 1].append(n); stack.push(n); continue; }
      // закрыли — снять до этого тега (лишний закрывающий — пропустить)
      const at = stack.map((n) => n._tag || (n.tagName && n.tagName.toLowerCase())).lastIndexOf(tag);
      if (at > 0) stack.length = at;
    }
    return el;
  }
  const richPlain = (t) => String(t == null ? '' : t).replace(/<(?:\/?[biu]|\/[cs]|c=#[\da-f]{6}|s=\d+(?:\.\d+)?)>/gi, '');

  const JUSTIFY = { top: 'flex-start', middle: 'center', bottom: 'flex-end' };
  const ALIGN = { left: 'flex-start', center: 'center', right: 'flex-end' };

  // Фон: цвет, картинка или видео с размытием, сверху затемнение
  function addBackground(layer, st) {
    layer.style.background = st.bg || '#000000';
    layer._bg = JSON.stringify([st.bg || '#000000', st.bgUrl || '', !!st.bgVideo, st.blur || 0, st.dim || 0]); // тот же фон — при смене меняется только текст
    if (st.bgUrl) {
      const still = st.bgVideo && st.still; // миниатюра — кадр видео, а не само видео
      const m = still ? stillFrame(st.bgUrl) : make(st.bgVideo ? 'video' : 'img');
      m.classList.add('bgm');
      if (!still && !(liteBuild && st.bgVideo)) m.src = st.bgUrl; // скрытая сцена: видеофон (без звука) не грузим
      if (st.bgVideo && !still) { m.autoplay = true; m.loop = true; m.muted = true; }
      if (st.blur > 0) m.style.filter = `blur(${(st.blur / 10.8).toFixed(3)}cqh)`;
      layer.append(m);
    }
    if (st.dim > 0) {
      const d = make('div', 'dim');
      d.style.background = `rgba(0,0,0,${Math.min(0.95, st.dim)})`;
      layer.append(d);
    }
  }

  function textLook(el, st) {
    el.style.fontFamily = family(st.font);
    el.style.color = st.color || '#ffffff';
    el.style.fontWeight = String(st.weight || 500);
    el.style.fontStyle = st.italic ? 'italic' : 'normal';
    el.style.textTransform = st.upper ? 'uppercase' : 'none';
    el.style.textShadow = st.shadow ? '0 0.06em 0.25em rgba(0,0,0,.85)' : 'none';
  }

  /* ----- Начало, конец и метки видео (videocut.js): cut = { in, out, marks: [{ t, name }] }, секунды; out 0 — до конца файла -----
     Файл не меняется: каждая копия видео сама начинает с in и на out останавливается (событие 'ended', как у обычного конца)
     или идёт по кругу. За краями видео не бывает — перемотка возвращается в них */
  const cutOf = (v) => {
    const c = v._cut || {};
    const d = v.duration > 0 && Number.isFinite(v.duration) ? v.duration : 0;
    const b = c.out > 0 && (!d || c.out < d) ? c.out : d;
    const a = c.in > 0 && (!b || c.in < b - 0.1) ? c.in : 0;
    return { a, b, d: Math.max(0, b - a), t: Math.max(0, v.currentTime - a), cut: a > 0 || (d > 0 && b < d) };
  };
  function setCut(v, cut) {
    if (!cut || !(cut.in > 0 || cut.out > 0 || (cut.marks || []).length)) return;
    v._cut = cut;
    if (!(cut.in > 0 || cut.out > 0)) return;
    const check = () => {
      if (v.readyState < 1 || v.seeking) return;
      const { a, b, cut: on } = cutOf(v);
      if (!on) return;
      if (v.currentTime < a - 0.05) { v.currentTime = a; return; }
      const end = v.loop && b >= v.duration ? b - 0.12 : b; // по кругу — раньше, чем браузер сам уйдёт в ноль
      if (v.currentTime < end - 0.02) { v._cutEnd = false; return; }
      if (v.loop) { v.currentTime = a; return; }
      if (b >= v.duration || v._cutEnd) return; // настоящий конец файла — событие придёт само
      v._cutEnd = true;
      v.pause();
      if (v.currentTime > b + 0.05) v.currentTime = b;
      v.dispatchEvent(new Event('ended'));
    };
    ['loadedmetadata', 'timeupdate', 'seeked'].forEach((e) => v.addEventListener(e, check));
    v.addEventListener('play', () => { if (v._cutEnd) { v._cutEnd = false; v.currentTime = cutOf(v).a; } }); // доиграло и снова «Пуск» — с начала
    if (v.requestVideoFrameCallback) { const f = () => { check(); v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); } // точнее, чем timeupdate
    check();
  }

  function buildMedia(c) {
    const st = c.style || {};
    const layer = make('div', 'layer');
    const m = document.createElement(c.type === 'video' ? 'video' : 'img');
    m.className = 'media';
    m.src = c.url;
    // contain — вписать, cover — заполнить с обрезкой, fill — растянуть, none — реальный размер
    layer._refit = (f) => { m.style.objectFit = fitCss(f); };
    layer._refit(c.fit);
    if (st.blur > 0) m.style.filter = `blur(${(st.blur / 10.8).toFixed(3)}cqh)`;
    if (c.type === 'video') {
      m.autoplay = true;
      m.loop = !!c.loop;
      m.muted = !c.sound;
      setCut(m, c.cut);
    }
    layer.append(m);
    if (st.dim > 0) {
      const d = make('div', 'dim');
      d.style.background = `rgba(0,0,0,${Math.min(0.95, st.dim)})`;
      layer.append(d);
    }
    return layer;
  }

  /* ----- Живые источники: камера, карта захвата, экран, звук -----
     content: { type: 'live', src: { type, id, label }, fit, sound }.
     Новый тип источника — строка в LIVE: как открыть его поток (getUserMedia; 'open' — свой поток, как NDI). Потоки общие для всего окна:
     один и тот же источник в предпросмотре и на миниатюре открывается один раз. */
  const LIVE = {
    camera: (s) => ({ audio: false, video: { deviceId: { exact: s.id }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } }),
    mic: (s) => ({ video: false, audio: { deviceId: { exact: s.id }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }),
    screen: (s) => ({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: s.id, maxWidth: 3840, maxHeight: 2160, maxFrameRate: 30 } } }),
    // Звук компьютера (Windows): берётся вместе с картинкой экрана, картинка сразу отбрасывается
    system: () => ({ audio: { mandatory: { chromeMediaSource: 'desktop' } }, video: { mandatory: { chromeMediaSource: 'desktop', maxWidth: 320, maxHeight: 180 } } }),
  };
  // NDI: кадры и звук приходят из главного процесса (ndi.js) и складываются в обычный MediaStream
  const ndiSinks = new Map(); // ключ приёмника → { v, a, st, at }
  const api = window.api;
  const NDI_OK = !!(api && api.ndiOpen && typeof MediaStreamTrackGenerator === 'function');
  if (NDI_OK) {
    LIVE.ndi = 'open';
    api.onNdiVideo((m) => {
      const s = ndiSinks.get(m.key);
      if (!s) return api.ndiAck(m.key);
      let f;
      try {
        f = new VideoFrame(m.data, { format: m.alpha ? 'RGBA' : 'RGBX', codedWidth: m.w, codedHeight: m.h, timestamp: Math.round(performance.now() * 1000), layout: [{ offset: 0, stride: m.stride }] });
      } catch { return api.ndiAck(m.key); }
      // следующий кадр — когда этот принят (медленное окно получает только свежие)
      s.v.write(f).catch(() => f.close()).finally(() => api.ndiAck(m.key));
    });
    api.onNdiAudio((m) => {
      const s = ndiSinks.get(m.key);
      if (!s) return;
      try {
        s.a.write(new AudioData({ format: 'f32-planar', sampleRate: m.rate, numberOfFrames: m.n, numberOfChannels: m.ch, timestamp: Math.round(s.at), data: m.data })).catch(() => {});
        s.at += (m.n / m.rate) * 1e6;
      } catch { /* странный кадр звука — пропускаем */ }
    });
    api.onNdiState((m) => {
      const s = ndiSinks.get(m.key);
      if (s) { s.st._ndiLive = m.live; s.st.dispatchEvent(new Event('ndistate')); }
    });
  }
  function ndiStream(src) {
    return api.ndiOpen(src.id).then((key) => {
      if (!key) throw new Error('NDI не открылся');
      const vg = new MediaStreamTrackGenerator({ kind: 'video' });
      const ag = new MediaStreamTrackGenerator({ kind: 'audio' });
      const st = new MediaStream([vg, ag]);
      st._ndiLive = true;
      st._close = () => { ndiSinks.delete(key); api.ndiClose(key); };
      ndiSinks.set(key, { v: vg.writable.getWriter(), a: ag.writable.getWriter(), st, at: performance.now() * 1000 });
      return st;
    });
  }

  // Экран телефона (AirPlay, Miracast): src.id — 'airplay' | 'miracast'; окно с картинкой у каждого подключения своё —
  // спрашиваем у main.js (cast.js), какое сейчас, и берём его как окно экрана
  if (api && api.castWindow) {
    LIVE.cast = 'cast';
    if (api.onCastEvent) api.onCastEvent((m) => {
      if (m && m.ready) setTimeout(() => document.querySelectorAll('.layer.live.lost').forEach((l) => l._retry && l._retry()), 300);
    });
  }
  function castStream(src) {
    return api.castWindow(src.id).then((id) => {
      if (!id) throw new Error('телефон не подключён');
      return Promise.all([navigator.mediaDevices.getUserMedia(LIVE.screen({ id })), castCrop(src)]);
    }).then(([st, crop]) => { st._crop = crop; return st; });
  }
  // Рамка окна приёмника (Miracast) внутри захваченной картинки
  const castCrop = (src) => (src.id === 'miracast' && api && api.castCrop ? api.castCrop(src.id).catch(() => null) : Promise.resolve(null));

  /* Экран или окно компьютера: сначала спросить main.js, есть ли он сейчас. Захват по несуществующему id роняет весь Electron
     (Chromium 130, FATAL) — монитор отключили, окно закрыли, плейлист с другого компьютера. Нет — отказ (надпись в buildLive);
     id сменился (монитор переподключили) — main.js отдаёт новый по номеру экрана или названию окна */
  function screenStream(src) {
    return api.srcAlive(src.id, src.label).then(async (id) => {
      if (!id && api.screenAccess && (await api.screenAccess().catch(() => 'ok')) !== 'ok') throw Object.assign(new Error('нет разрешения'), { denied: true });
      if (!id) throw Object.assign(new Error('экран не найден'), { gone: true });
      return navigator.mediaDevices.getUserMedia(LIVE.screen({ id }));
    });
  }

  const streams = new Map(); // ключ → { p: Promise<MediaStream>, users: Set<элемент> }
  const liveKey = (src) => src.type + ':' + (src.id || '');

  function liveStream(src, user) {
    const key = liveKey(src);
    let e = streams.get(key);
    if (!e) {
      const make = LIVE[src.type];
      const p = make === 'open' ? ndiStream(src) : make === 'cast' ? castStream(src) : src.type === 'screen' && api && api.srcAlive ? screenStream(src)
        : make && navigator.mediaDevices
        ? navigator.mediaDevices.getUserMedia(make(src)).then((st) => {
          if (src.type === 'system') st.getVideoTracks().forEach((t) => { t.stop(); st.removeTrack(t); });
          return st;
        })
        : Promise.reject(new Error('нет такого источника'));
      e = { p, users: new Set(), born: Date.now() };
      p.catch(() => { if (streams.get(key) === e) streams.delete(key); });
      streams.set(key, e);
    }
    e.users.add(user);
    return e.p;
  }

  // Источник больше никто не показывает — через пару секунд закрыть (камера гаснет)
  function liveRelease(user) {
    for (const [key, e] of streams) {
      if (!e.users.delete(user) || e.users.size) continue;
      setTimeout(() => {
        if (e.users.size || streams.get(key) !== e) return;
        streams.delete(key);
        e.p.then((st) => { st.getTracks().forEach((t) => t.stop()); if (st._close) st._close(); }, () => {});
      }, 2000);
    }
  }
  // Подстраховка: слои, которые убрали со страницы без dispose (например, вместе со списком)
  setInterval(() => {
    for (const e of streams.values()) for (const u of [...e.users]) if (!u.isConnected && Date.now() - (u._born || 0) > 5000) liveRelease(u);
  }, 5000);

  const fitCss = (f) => (['cover', 'fill', 'none'].includes(f) ? f : 'contain');

  /* Чёрные поля, впечатанные в саму картинку трансляции (экран MacBook 16:10, телефон стоя): «Заполнить» и «Растянуть»
     иначе растянули бы и их. Поле — чёрные полосы одинаковой ширины с двух сторон, а сразу за ними настоящий край
     картинки (светится больше половины его длины) — чёрный слайд с текстом посередине полем не считается.
     → { x, y } — доли ширины и высоты с каждой стороны; null — по этому кадру не понять */
  function barsOf(d, w, h) {
    const lit = (x, y) => { const i = (y * w + x) * 4; return d[i] > 14 || d[i + 1] > 14 || d[i + 2] > 14; };
    const side = (n, m, at) => { // n — вдоль чего ищем полосу, m — её длина
      const cnt = (i) => { let k = 0; for (let j = 0; j < m; j++) if (at(i, j)) k++; return k; };
      let a = 0, b = 0;
      while (a < n / 2 && !cnt(a)) a++;
      while (b < n / 2 && !cnt(n - 1 - b)) b++;
      return { a, b, edge: a + b < n ? Math.min(cnt(Math.min(a + 1, n - 1)), cnt(Math.max(n - 2 - b, 0))) / m : 0 };
    };
    const X = side(w, h, (i, j) => lit(i, j));
    const Y = side(h, w, (i, j) => lit(j, i));
    if (X.a >= w / 2 || Y.a >= h / 2) return null; // всё чёрное
    if (X.a < 2 && X.b < 2 && Y.a < 2 && Y.b < 2) return { x: 0, y: 0 };
    const ok = (s) => Math.abs(s.a - s.b) <= 2 && s.edge >= 0.5;
    if (X.a >= 2 && Y.a < 2 && ok(X)) return { x: (Math.max(X.a, X.b) + 1) / w, y: 0 };
    if (Y.a >= 2 && X.a < 2 && ok(Y)) return { x: 0, y: (Math.max(Y.a, Y.b) + 1) / h };
    return X.a < 2 || X.b < 2 || Y.a < 2 || Y.b < 2 ? { x: 0, y: 0 } : null;
  }
  // Раз в секунду смотрим кадр; найденное хранит поток — общее для всех слоёв этого окна
  function trimBars(layer, v, bars, src) {
    clearInterval(layer._trim);
    layer._trim = 0;
    const tok = layer._trimTok = {}; // размер сменили — прежние обработчики молчат
    const css = () => {
      if (layer._trimTok !== tok) return;
      const st = v.srcObject || {};
      const c = st._crop || { l: 0, t: 0, r: 0, b: 0 };
      const b = (bars && st._bars) || { x: 0, y: 0 };
      const w = 1 - c.l - c.r, h = 1 - c.t - c.b; // поля ищем внутри картинки, уже без рамки
      const box = [c.t + b.y * h, c.r + b.x * w, c.b + b.y * h, c.l + b.x * w];
      const s = box.some((x) => x > 0.0002) ? `inset(${box.map((x) => (x * 100).toFixed(2) + '%').join(' ')})` : '';
      if (layer._box !== s) { layer._box = s; v.style.objectViewBox = s; }
    };
    v.addEventListener('loadedmetadata', css);
    css();
    if (!bars && src.id !== 'miracast') return;
    const W = 480, H = 270;
    const g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
    const look = () => {
      if (layer._trimTok !== tok) return;
      if (!layer.isConnected) { if (Date.now() - layer._born > 5000) { clearInterval(layer._trim); layer._trim = 0; } return; }
      const st = v.srcObject;
      if (!st || !v.videoWidth) return;
      // Окно приёмника переставили или Windows сменила масштаб — рамка другая
      if (src.id === 'miracast' && Date.now() - (st._cropT || 0) > 2000) { st._cropT = Date.now(); castCrop(src).then((c) => { if (c) st._crop = c; }); }
      if (bars && (!st._barsT || Date.now() - st._barsT > 900)) { // несколько слоёв с одним потоком — один замер
        st._barsT = Date.now();
        const c = st._crop || { l: 0, t: 0, r: 0, b: 0 };
        const vw = v.videoWidth, vh = v.videoHeight;
        g.drawImage(v, vw * c.l, vh * c.t, vw * (1 - c.l - c.r), vh * (1 - c.t - c.b), 0, 0, W, H);
        const b = barsOf(g.getImageData(0, 0, W, H).data, W, H);
        if (b) {
          const was = st._bars;
          // Поля уменьшились или это первый замер — сразу; появились новые (телефон повернули) — после трёх одинаковых подряд
          const same = st._barsNew && Math.abs(st._barsNew.x - b.x) < 0.006 && Math.abs(st._barsNew.y - b.y) < 0.006;
          st._barsN = same ? st._barsN + 1 : 1;
          st._barsNew = b;
          const moved = !was || Math.abs(was.x - b.x) > 0.006 || Math.abs(was.y - b.y) > 0.006;
          if (moved && (!was || (b.x <= was.x && b.y <= was.y) || st._barsN >= 3)) st._bars = b;
        }
      }
      css();
    };
    layer._trim = setInterval(look, 500);
    v.addEventListener('loadeddata', look, { once: true });
  }

  function buildLive(c) {
    const layer = make('div', 'layer live');
    const src = c.src || {};
    const msg = (text) => layer.append(make('div', 'live-msg', text));
    if (!LIVE[src.type]) { msg(src.type === 'ndi' ? `NDI «${src.label || ''}»: установите бесплатные NDI Tools (ndi.video)` : 'Источник недоступен'); return layer; }
    const v = make('video', 'media');
    v.autoplay = true;
    v.playsInline = true;
    v.muted = !c.sound;
    layer._refit = (f) => { v.style.objectFit = fitCss(f); if (src.type === 'cast') trimBars(layer, v, f === 'cover' || f === 'fill', src); };
    layer._refit(c.fit);
    layer.append(v);
    layer._born = Date.now();
    layer.dataset.src = src.type; // экран/окно без сигнала — повтор по таймеру (ниже, после buildLive)
    layer._src = src;
    // Устройство отключили или его нет — надпись; подключат снова — картинка вернётся сама (devicechange)
    const name = src.label || 'Источник';
    const lost = (p, text) => {
      if (layer.classList.contains('lost')) return;
      layer.classList.add('lost');
      const e = streams.get(liveKey(src));
      if (e && e.p === p) streams.delete(liveKey(src)); // мёртвый поток больше никому не выдаём
      v.srcObject = null;
      msg(text);
    };
    layer._retry = () => {
      layer.classList.remove('lost');
      layer.querySelectorAll('.live-msg').forEach((m) => m.remove());
      const p = liveStream(src, layer);
      p.then((st) => {
        if (!st.getTracks().some((t) => t.readyState === 'live')) return lost(p, `«${name}» отключён — ждём подключения`);
        v.srcObject = st;
        v.play().catch(() => {});
        st.getTracks().forEach((t) => t.addEventListener('ended', () => lost(p, `«${name}» отключён — ждём подключения`), { once: true }));
        // NDI: сигнал пропал — надпись поверх (поток не закрываем: появится — картинка вернётся сама)
        const ndiState = () => {
          layer.querySelectorAll('.live-msg').forEach((m) => m.remove());
          if (!st._ndiLive) msg(`NDI «${name}» — нет сигнала, ждём`);
        };
        if (st._close) { st.addEventListener('ndistate', ndiState); ndiState(); }
      }, (err) => lost(p, err && err.denied ? 'Mac не разрешил запись экрана: Медиапул → «Источники» → «Разрешить…»'
        : src.type === 'cast' ? `«${name}» — ждём: на телефоне «Повтор экрана» → MP SHOW`
        : src.type === 'screen' ? (String(src.id).startsWith('window:') ? `Окно «${name}» закрыто — откройте его или выберите заново в «Источниках»` : `«${name}» не найден — подключите монитор или выберите экран заново в «Источниках»`)
        : `«${name}» не найден — подключите устройство`));
    };
    layer._retry();
    return layer;
  }
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', () => setTimeout(() => {
      document.querySelectorAll('.layer.live.lost').forEach((l) => l._retry && l._retry());
    }, 800));
  }
  // Мониторы и окна devicechange не объявляют: пропавший экран или окно — проверять раз в 4 с, вернулся — картинка сама
  setInterval(() => {
    if (!api || !api.srcAlive) return;
    // сначала тихо спросить — надпись не мигает, пока экрана нет
    document.querySelectorAll('.layer.live.lost[data-src="screen"]').forEach((l) => {
      if (l._src) api.srcAlive(l._src.id, l._src.label).then((id) => { if (id && l.isConnected && l._retry) l._retry(); }, () => {});
    });
  }, 4000);

  function buildText(c) {
    const st = c.style || {};
    const layer = make('div', 'layer text');
    addBackground(layer, st);
    const content = make('div', 'content');
    const pad = st.pad != null ? st.pad : 5;
    content.style.padding = `${pad}% ${(pad * 1.4).toFixed(2)}%`;
    content.style.justifyContent = JUSTIFY[st.valign] || 'center';
    content.style.alignItems = ALIGN[st.align] || 'center';
    content.style.textAlign = st.align || 'center';
    layer.dataset.scale = String(st.scale || 1);
    const body = make('div', 'body');
    textLook(body, st);
    if (st.lineHeight) body.style.lineHeight = String(st.lineHeight);
    const ref = make('div', 'ref');
    textLook(ref, st);
    ref.style.fontWeight = '600';
    if (c.text != null) {
      // Текст песни: строки как есть, без ссылки внизу
      if (c.text2) { body.style.alignSelf = 'stretch'; songTwo(body, c, (d) => d, (t) => t); } else richInto(body, c.text);
      body.style.whiteSpace = 'pre-line';
      ref.hidden = true;
    } else {
      // Простая тема без своих окон: все переводы с текстом — колонками рядом, ссылки — под ними
      const T = bibleTrs(c, st);
      const txt = T.filter((x) => x.text !== '' && x.verses.length);
      const refs = T.filter((x) => x.ref !== '' && x.line);
      body.dataset.bv = '1';
      if (txt.length > 1) {
        body.style.alignSelf = 'stretch';
        cols(body, txt.map((x) => (d) => versesInto(d, x.verses, x.ti)));
      } else if (txt.length) versesInto(body, txt[0].verses, txt[0].ti);
      if (txt.length > 1 && refs.length && refs.every((r) => txt.includes(r))) {
        ref.style.alignSelf = 'stretch';
        cols(ref, txt.map((x) => (d) => { if (refs.includes(x)) { d.textContent = x.line; d.dataset.refs = x.ti; } }));
      } else { ref.textContent = refs.map((r) => r.line).join('   |   '); ref.dataset.refs = refs.map((r) => r.ti).join(); }
      ref.hidden = !refs.length;
    }
    content.append(body, ref);
    layer.append(content);
    return layer;
  }

  /* Библия: несколько переводов — c.trs = [{ verses, ref, translation }], основной первым (у старых слайдов — c.par).
     Куда идёт каждый — style.bible.slots[i] = { text, ref } (окно «Библия» в программе):
     'auto' — обычное место (окно «текст слайда» / «ссылка» шаблона или под стихом), '' — не показывать,
     иначе — имя текстового окна шаблона темы (textLabels): там оформление, настроенное в «Темах». */
  function bibleTrs(c, st) {
    const list = Array.isArray(c.trs) && c.trs.length ? c.trs
      : [{ verses: c.verses, ref: c.ref, translation: c.translation }].concat(c.par && Array.isArray(c.par.verses) ? [c.par] : []);
    const slots = st.bible && Array.isArray(st.bible.slots) ? st.bible.slots : null;
    const tr = (x) => (st.showTranslation && x.translation ? ` · ${x.translation}` : '');
    // Место сокращённо («1 Пет 3:5» вместо «1 Петра 3:5») — галочка в окне «Библия»; bible.js подключён во всех окнах показа
    const place = (r) => (st.refShort && r && typeof Bible !== 'undefined' && Bible.shortRef ? Bible.shortRef(r) : r || '');
    return list.map((x, i) => {
      // ti — какой это перевод в слайде (по нему «Быстрая правка» находит стих в данных)
      // Строки нет в настройках: основной — как обычно, остальные не показываем
      const s = (slots && slots[i]) || (i && slots ? { text: '', ref: '' } : { text: 'auto', ref: 'auto' });
      return {
        ti: i, verses: x.verses || [], place: place(x.ref), tr: x.translation || '', line: x.ref ? place(x.ref) + tr(x) : '',
        text: s.text == null ? 'auto' : s.text, ref: s.ref == null ? 'auto' : s.ref,
      };
    }).filter((x) => x.verses.length || x.place);
  }
  // Имена текстовых окон шаблона (повтор имени — «Текст (2)»): по ним переводы привязываются к окнам
  function textLabels(objs) {
    const m = new Map();
    const seen = {};
    for (const o of objs || []) {
      if (!o || o.kind !== 'text' || o.hidden) continue;
      const base = String(o.name || '').trim() || 'Текст';
      seen[base] = (seen[base] || 0) + 1;
      m.set(o, seen[base] > 1 ? `${base} (${seen[base]})` : base);
    }
    return m;
  }
  // Шаблон темы и переводы: что пойдёт в какое окно. Окна, которого нет в этом шаблоне, — как «Авто»
  function bibleBoxes(c, st, objs) {
    const labels = textLabels(objs);
    const names = new Set(labels.values());
    const T = bibleTrs(c, st).map((x) => ({
      ...x,
      textAt: x.text === '' ? '' : names.has(x.text) ? x.text : 'auto',
      refAt: x.ref === '' ? '' : names.has(x.ref) ? x.ref : 'auto',
    }));
    const taken = (o) => T.some((x) => x.textAt === labels.get(o) || x.refAt === labels.get(o));
    const first = (bind) => objs.find((o) => o.kind === 'text' && !o.hidden && o.bind === bind && !taken(o));
    return { T, labels, autoText: first('content'), autoRef: first('ref'), autoTr: first('translation') };
  }
  // Что стоит в текстовых окнах шаблона на слайде Библии: объект → 't' (стих) | 'r' (ссылка) — для «Быстрого оформления» (slidefmt.js)
  function bibleRoles(c, t) {
    const objs = (t.objs || []).filter((o) => o && !o.hidden);
    const B = bibleBoxes(c, c.style || {}, objs);
    const out = new Map();
    for (const o of objs) {
      const b = o.kind === 'text' ? bibleInBox(o, B) : null;
      if (b) out.set(o, b.value != null ? 'r' : 't');
    }
    return out;
  }
  // Что Библия кладёт в окно шаблона: { verses: [перевод…], under: [ссылки под стихом] } | { value } | null — окно пустое; undefined — не окно Библии
  function bibleInBox(o, B) {
    const lb = B.labels.get(o);
    const T = B.T;
    const mineT = T.filter((x) => x.textAt === lb && x.verses.length);
    if (mineT.length) return { verses: mineT, under: [] };
    const mineR = T.filter((x) => x.refAt === lb && x.line);
    if (mineR.length) return { value: mineR.map((x) => x.line).join('  |  '), refs: mineR.map((x) => x.ti) };
    if (o === B.autoText) {
      const vs = T.filter((x) => x.textAt === 'auto' && x.verses.length);
      // Своего окна для ссылки нет — ссылка под стихом, как в обычной теме
      return vs.length ? { verses: vs, under: B.autoRef ? [] : T.filter((x) => x.refAt === 'auto' && x.line) } : null;
    }
    if (o === B.autoRef) {
      const rs = T.filter((x) => x.refAt === 'auto' && x.place);
      return rs.length ? { value: rs.map((x) => (B.autoTr ? x.place : x.line)).join('  |  '), refs: rs.filter((x) => x.place).map((x) => x.ti) } : null;
    }
    if (o === B.autoTr) {
      const rs = T.filter((x) => x.refAt === 'auto' && x.tr);
      return rs.length ? { value: rs.map((x) => x.tr).join('  |  ') } : null;
    }
    if (['content', 'ref', 'translation'].includes(o.bind)) return null; // окно Библии, которому ничего не назначено
    return undefined;
  }
  // Стихи в элемент: номера — надстрочно, если стихов несколько. Текст стиха — в span.vt (data-ti — перевод, data-vi — стих):
  // по нему «Быстрая правка» правит стих прямо на слайде; выделение <b> <i> <u> — как у песен
  function versesInto(el, vs, ti) {
    vs = vs || [];
    const many = vs.length > 1;
    vs.forEach((v, i) => {
      if (many) el.append(make('sup', null, v.n));
      const t = richInto(make('span', 'vt'), v.t);
      t.dataset.ti = String(ti || 0);
      t.dataset.vi = String(i);
      el.append(t);
      if (i < vs.length - 1) el.append(document.createTextNode(' '));
    });
  }
  // Колонки поровну: fills — по функции на колонку (заполняет её)
  function cols(parent, fills) {
    const row = make('div', 'par');
    fills.forEach((f) => { const d = make('div', 'pc'); f(d); row.append(d); });
    parent.append(row);
    return row;
  }

  /* Песня на двух языках в одном окне: view2 — '' друг под другом, cols — рядом, lines — строка под строкой.
     .lg1 / .lg2 — по ним «Быстрая правка» находит, какой язык правят (там строки не перемешиваются: c.edit) */
  function songTwo(parent, c, holder, bal) {
    const put = (box, cls, t) => { const d = make('div', cls); richInto(holder(d), bal(t)); box.append(d); return d; };
    if (c.view2 === 'cols') { cols(parent, [(d) => put(d, 'lg1', c.text), (d) => put(d, 'lg2', c.text2)]); return; }
    if (c.view2 === 'lines' && !c.edit) {
      const a = String(c.text).split('\n');
      const b = String(c.text2).split('\n');
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (a[i]) put(parent, 'lg1 li', a[i]);
        if (b[i]) put(parent, 'lg2 li', b[i]);
      }
      return;
    }
    put(parent, 'lg1', c.text);
    put(parent, 'lg2', c.text2);
  }

  // Свой слайд: блоки текста и картинки, координаты в процентах от экрана
  function buildCustom(c) {
    const st = c.style || {};
    const layer = make('div', 'layer custom');
    addBackground(layer, st);
    for (const e of c.elements || []) layer.append(buildElement(e, st));
    return layer;
  }

  function buildElement(e, st) {
    const el = make('div', 'el' + (e.kind === 'text' ? ' t' : ''));
    el.style.left = e.x + '%';
    el.style.top = e.y + '%';
    el.style.width = e.w + '%';
    el.style.height = e.h + '%';
    if (e.rot) el.style.transform = `rotate(${e.rot}deg)`;
    if (e.kind === 'text') {
      textLook(el, { ...st, ...e, font: e.font || st.font, color: e.color || st.color });
      el.dataset.fs = String(e.size || 6);
      el.style.fontSize = (e.size || 6) + 'cqh';
      el.style.justifyContent = JUSTIFY[e.valign] || 'center';
      el.style.textAlign = e.align || 'center';
      if (e.bgColor) el.style.background = e.bgColor;
      // С выделением — текст в одном span: иначе каждый <b> стал бы отдельной строкой колонки (.el — flex)
      if (RICH_RE.test(e.text || '')) el.append(richInto(make('span', 'rt'), e.text));
      else el.textContent = e.text || '';
    } else if (e.kind === 'image') {
      const img = make('img');
      img.src = e.url;
      img.style.objectFit = e.fit === 'cover' ? 'cover' : 'contain';
      el.append(img);
    }
    if (e.radius) el.style.borderRadius = e.radius + 'cqh';
    if (e.opacity != null && e.opacity < 1) el.style.opacity = String(e.opacity);
    return el;
  }

  // Подбирает самый крупный размер шрифта, при котором текст помещается на экран
  function fitText(layer) {
    if (layer._lite) return;
    const content = layer.querySelector('.content');
    const body = layer.querySelector('.body');
    const ref = layer.querySelector('.ref');
    const H = layer.clientHeight;
    if (!H || !content) return;
    const cs = getComputedStyle(content);
    const avail = content.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const scale = parseFloat(layer.dataset.scale) || 1;
    // Тот же текст в той же рамке уже подгоняли (предпросмотр и программа, возврат к слайду) — размер из кэша, одна проверка
    const key = 'T|' + H + '|' + layer.clientWidth + '|' + avail + '|' + scale + '|' + content.outerHTML;
    const hit = fitGet(key);
    const apply = (px) => {
      body.style.fontSize = px + 'px';
      ref.style.fontSize = Math.max(px * 0.5, H * 0.025) + 'px';
    };
    const fits = (px) => {
      apply(px);
      const refH = ref.hidden ? 0 : ref.offsetHeight + parseFloat(getComputedStyle(ref).marginTop);
      return body.offsetHeight + refH <= avail;
    };
    if (hit != null && fits(hit)) return;
    // Нижняя граница маленькая: длинный текст должен помещаться целиком, пусть и мелко
    let lo = H * 0.004;
    let hi = H * 0.12;
    if (fits(hi)) lo = hi;
    else {
      // Первая проба — по оценке (высота текста растёт как квадрат размера), дальше половинным делением до 0,4 %
      const g = hi * Math.sqrt(avail / Math.max(1, body.offsetHeight + (ref.hidden ? 0 : ref.offsetHeight)));
      const step = (x) => { if (fits(x)) lo = x; else hi = x; };
      if (g > lo && g < hi) { step(g); const g2 = lo === g ? g * 1.04 : g * 0.96; if (g2 > lo && g2 < hi) step(g2); }
      for (let i = 0; i < 14 && hi - lo > hi * 0.004; i++) step((lo + hi) / 2);
    }
    // «Размер текста» больше 100% — только пока текст помещается
    let px = lo * scale;
    if (scale > 1 && !fits(px)) {
      let a = lo, b = px;
      for (let i = 0; i < 10; i++) { const mid = (a + b) / 2; if (fits(mid)) a = mid; else b = mid; }
      px = a;
    }
    apply(px);
    fitPut(key, px);
  }

  // Блоки текста своего слайда: если текст не влезает в рамку, уменьшаем шрифт (в данных размер не меняется)
  function fitCustom(layer) {
    layer.querySelectorAll('.el.t').forEach((el) => {
      let size = parseFloat(el.dataset.fs) || 6;
      el.style.fontSize = size + 'cqh';
      for (let i = 0; i < 40 && size > 0.4 && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1); i++) {
        size *= 0.92;
        el.style.fontSize = size + 'cqh';
      }
    });
  }

  /* ===== Шаблоны тем (Theme Editor): свой фон и объекты — текст с подложкой, фигуры, картинки, видео =====
     Модель — в themes.js. Здесь только отрисовка: style.tpls → шаблон слайда (pickTpl) → слой .layer.themed.
     Прозрачный фон шаблона — по-настоящему прозрачный: под ним видны нижние слои вывода. */

  const num = (v, d) => (v !== '' && v != null && Number.isFinite(Number(v)) ? Number(v) : d);
  function rgba(hex, op) {
    let h = String(hex || '#000000').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16) || 0;
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, num(op, 1)))})`;
  }
  const cq = (v) => num(v, 0) + 'cqh';
  const offs = (s) => { const a = (num(s.angle, 90) * Math.PI) / 180; const d = num(s.dist, 0); return `${(Math.cos(a) * d).toFixed(3)}cqh ${(Math.sin(a) * d).toFixed(3)}cqh`; };
  const boxShadow = (s) => (s && s.on ? `${offs(s)} ${cq(s.blur)} ${cq(s.spread)} ${rgba(s.color, s.op)}` : ''); // spread — «Размер» (у подложки)
  const dropShadow = (s) => (s && s.on ? `drop-shadow(${offs(s)} ${cq(s.blur)} ${rgba(s.color, s.op)})` : '');
  const cssUrl = (u) => `url("${String(u).replace(/"/g, '%22')}")`;

  // Заливка: цвет, градиент (opA/opB — прозрачность концов) или картинка
  function paint(f) {
    if (!f || !f.type || f.type === 'none') return '';
    if (f.type === 'gradient') {
      const a = rgba(f.a, f.opA != null ? f.opA : f.op);
      const b = rgba(f.b, f.opB != null ? f.opB : f.op);
      return f.radial ? `radial-gradient(circle, ${a}, ${b})` : `linear-gradient(${num(f.angle, 90)}deg, ${a}, ${b})`;
    }
    if (f.type === 'media') return f.url ? `center / cover no-repeat ${cssUrl(f.url)}` : '';
    return rgba(f.color, f.op);
  }
  // Эффекты того, что под объектом (Background Effects): размытие, инверсия, насыщенность, яркость
  function backdrop(fx) {
    if (!fx) return '';
    const p = [];
    if (num(fx.blur, 0) > 0) p.push(`blur(${cq(fx.blur)})`);
    if (fx.invert) p.push('invert(1)');
    if (num(fx.sat, 1) !== 1) p.push(`saturate(${num(fx.sat, 1)})`);
    if (num(fx.bright, 1) !== 1) p.push(`brightness(${num(fx.bright, 1)})`);
    return p.join(' ');
  }
  function mediaFilter(f) {
    if (!f) return '';
    const p = [];
    if (num(f.blur, 0) > 0) p.push(`blur(${cq(f.blur)})`);
    if (num(f.bright, 1) !== 1) p.push(`brightness(${num(f.bright, 1)})`);
    if (num(f.contrast, 1) !== 1) p.push(`contrast(${num(f.contrast, 1)})`);
    if (num(f.sat, 1) !== 1) p.push(`saturate(${num(f.sat, 1)})`);
    if (num(f.hue, 0)) p.push(`hue-rotate(${num(f.hue, 0)}deg)`);
    if (num(f.gray, 0) > 0) p.push(`grayscale(${num(f.gray, 0)})`);
    return p.join(' ');
  }

  // Какой шаблон темы у этого слайда: выбранный вручную (c.tpl), иначе по виду (песня, Библия, свой слайд)
  function pickTpl(c) {
    const list = c && c.style && c.style.tpls;
    if (!Array.isArray(list) || !list.length) return null;
    // Слайд → презентация/общий для вида (style.tpl, окно темы) → по виду; шаблона нет в этой теме — по виду
    const own = (c.tpl && list.find((t) => t.id === c.tpl)) || (c.style.tpl && list.find((t) => t.id === c.style.tpl));
    if (own) return own;
    const want = c.type === 'custom' ? 'any' : c.verses ? 'bible' : 'song';
    return list.find((t) => t.use === want) || list.find((t) => t.use === 'any') || list[0];
  }

  // Данные программы для текстового поля; пусто — поле не выводится (никаких «{title}» на экране)
  function bindValue(o, c) {
    const m = c.meta || {};
    switch (o.bind) {
      case 'ref': return c.ref || '';
      case 'translation': return c.translation || '';
      case 'content2': return c.text2 || '';
      case 'title': return m.title || '';
      case 'ccli': return m.ccli || '';
      case 'label': return m.label || '';
      case 'number': return m.number ? String(m.number) : '';
      default: return o.text || '';
    }
  }

  /* ----- Кадр видео для миниатюр: один на файл, общий для всех слайдов, списков и окон -----
     Раньше каждая миниатюра заводила своё <video> (66 слайдов с видеофоном — 66 декодеров одного файла, лента
     открывалась секундами). Теперь кадр снимается один раз — по очереди, не больше двух видео разом, —
     лежит в памяти картинкой (JPEG ≤ 640 px) и раздаётся всем <img>. Не вышло (чужой источник, ошибка) —
     миниатюра, как раньше, показывает само видео. */
  const vFrames = new Map(); // url → { url, src, fail, wait: Set<img> }; порядок — давность использования
  const FRAMES_MAX = 300;
  const frameQ = [];
  let frameBusy = 0;
  // Запасной путь: видео, которое не играет и показывает начало
  function stillVideo(url) {
    const v = make('video');
    v.src = url + (url.includes('#') ? '' : '#t=0.1');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'metadata';
    return v;
  }
  function frameSet(img, f) {
    if (f.src) { img.src = f.src; return; }
    const v = stillVideo(f.url);
    v.className = img.className;
    v.style.cssText = img.style.cssText;
    img.replaceWith(v);
  }
  function frameNext() {
    while (frameBusy < 2 && frameQ.length) grabFrame(frameQ.shift());
  }
  function grabFrame(f) {
    frameBusy++;
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    let fin = false;
    const end = (src) => {
      if (fin) return;
      fin = true;
      clearTimeout(timer);
      v.removeAttribute('src');
      v.load(); // декодер освобождается сразу, а не когда соберётся мусор
      frameBusy--;
      f.src = src || '';
      f.fail = !src;
      for (const img of f.wait) frameSet(img, f);
      f.wait.clear();
      frameNext();
    };
    const timer = setTimeout(() => end(''), 20000);
    v.addEventListener('loadedmetadata', () => { v.currentTime = Math.min(0.1, (v.duration || 0.2) / 2); }, { once: true });
    v.addEventListener('seeked', () => {
      try {
        const w0 = v.videoWidth || 640;
        const h0 = v.videoHeight || 360;
        const k = Math.min(1, 640 / w0);
        const c = document.createElement('canvas');
        c.width = Math.max(2, Math.round(w0 * k));
        c.height = Math.max(2, Math.round(h0 * k));
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        // data:, а не blob: — CSP окон (img-src 'self' file: data:) blob-картинки не пускает
        end(c.toDataURL('image/jpeg', 0.82));
      } catch { end(''); }
    }, { once: true });
    v.addEventListener('error', () => end(''), { once: true });
    v.src = f.url;
  }
  // <img> с кадром видео url (кадр ещё снимается — появится сам)
  function stillFrame(url) {
    let f = vFrames.get(url);
    if (f && f.fail) return stillVideo(url);
    if (f) { vFrames.delete(url); vFrames.set(url, f); } // свежий — в конец очереди на вытеснение
    else {
      if (vFrames.size >= FRAMES_MAX) {
        for (const [k, o] of vFrames) {
          if (o.wait.size || (!o.src && !o.fail)) continue; // ещё снимается
          vFrames.delete(k);
          break;
        }
      }
      f = { url, src: '', fail: false, wait: new Set() };
      vFrames.set(url, f);
      frameQ.push(f);
      frameNext();
    }
    const img = make('img');
    img.alt = '';
    img.draggable = false;
    img.decoding = 'async';
    // Кадр не открылся (правила окна, повреждён) — вместо «битой» картинки само видео, как раньше
    img.addEventListener('error', () => { if (img.getAttribute('src')) { f.fail = true; frameSet(img, { url, src: '' }); } }, { once: true });
    if (f.src) img.src = f.src; else f.wait.add(img);
    return img;
  }

  // still — миниатюра: видео не играет, вместо него — общий кадр (stillFrame)
  function mediaEl(type, url, still, loop, mute) {
    if (type === 'video' && still) return stillFrame(url);
    if (type === 'video' && liteBuild && mute !== false) return make('video'); // скрытая сцена: беззвучное видео шаблона не нужно
    const m = make(type === 'video' ? 'video' : 'img');
    m.src = url;
    if (type === 'video') {
      m.muted = mute !== false;
      m.loop = loop !== false;
      m.playsInline = true;
      if (still) m.preload = 'metadata'; else m.autoplay = true;
    }
    return m;
  }

  function tplBackground(layer, bg, still) {
    if (!bg || !bg.type || bg.type === 'none') return;
    const d = make('div', 'tbg');
    if (bg.type === 'image' || bg.type === 'video') {
      if (!bg.url) return;
      const m = mediaEl(bg.type, bg.url, still, true, true);
      m.style.objectFit = ['contain', 'fill', 'none'].includes(bg.fit) ? bg.fit : 'cover';
      const f = mediaFilter({ blur: bg.blur, sat: bg.sat, bright: bg.bright });
      if (f) m.style.filter = f;
      if (num(bg.blur, 0) > 0) m.classList.add('soft'); // края размытия не просвечивают
      d.append(m);
    } else d.style.background = paint(bg.type === 'gradient' ? { ...bg, op: 1, opA: undefined, opB: undefined } : { type: 'color', color: bg.color, op: 1 });
    if (num(bg.op, 1) < 1) d.style.opacity = String(Math.max(0, bg.op));
    if (num(bg.dim, 0) > 0) {
      const x = make('div', 'dim');
      x.style.background = `rgba(0,0,0,${Math.min(0.95, bg.dim)})`;
      d.append(x);
    }
    layer.append(d);
  }

  function objBox(o, cls) {
    const el = make('div', 'ob ' + cls);
    el.dataset.oid = o.id || '';
    Object.assign(el.style, { left: num(o.x, 0) + '%', top: num(o.y, 0) + '%', width: num(o.w, 10) + '%', height: num(o.h, 10) + '%' });
    // Поворот и отражение (flipX / flipY)
    const tf = [num(o.rot, 0) ? `rotate(${num(o.rot, 0)}deg)` : '', o.flipX || o.flipY ? `scale(${o.flipX ? -1 : 1}, ${o.flipY ? -1 : 1})` : ''].filter(Boolean).join(' ');
    if (tf) el.style.transform = tf;
    if (num(o.opacity, 1) < 1) el.style.opacity = String(Math.max(0, num(o.opacity, 1)));
    if (o.blend && o.blend !== 'normal') el.style.mixBlendMode = o.blend; // наложение на то, что под объектом
    return el;
  }
  // Заливка, обводка, тень, скругление, эффекты фона (растушёвка и свечение — в objFx)
  function decorate(el, o, round) {
    const bg = paint(o.fill);
    if (bg) el.style.background = bg;
    const s = o.stroke;
    if (s && num(s.w, 0) > 0) el.style.border = `${cq(s.w)} solid ${rgba(s.color, s.op)}`;
    const sh = boxShadow(o.shadow);
    if (sh) el.style.boxShadow = sh;
    if (round) el.style.borderRadius = round;
    else if (num(o.radius, 0) > 0) el.style.borderRadius = cq(o.radius);
    const bd = backdrop(o.fx);
    if (bd) el.style.backdropFilter = bd;
  }

  // Растушёвка и внешнее свечение — у любого объекта.
  // Растушёвка: у картинки и видео — края плавно уходят в прозрачность (маска), у остальных — мягкие края (размытие).
  // Свечение (как Outer Glow в Photoshop) — тень без смещения вокруг всего, что нарисовано; «сила» — сколько раз наложить.
  const fade = (f, dir) => `linear-gradient(${dir}, transparent, #000 ${f}, #000 calc(100% - ${f}), transparent)`;
  function objFx(el, o) {
    const fl = el.style.filter ? [el.style.filter] : [];
    const fe = num(o.feather, 0);
    if (fe > 0) {
      const m = el.querySelector(':scope > .m');
      if (m) {
        const f = cq(fe);
        m.style.maskImage = o.featherRound ? `radial-gradient(closest-side, #000 calc(100% - ${f} * 2), transparent)` : `${fade(f, 'to right')}, ${fade(f, 'to bottom')}`;
        m.style.maskComposite = 'intersect';
      } else fl.push(`blur(${cq(fe)})`);
    }
    const g = o.glow;
    if (g && g.on && num(g.size, 0) > 0) {
      const one = `drop-shadow(0 0 ${cq(g.size)} ${rgba(g.color, g.op)})`;
      for (let i = 0; i < Math.max(1, Math.min(4, Math.round(num(g.power, 1)))); i++) fl.push(one);
    }
    el.style.filter = fl.join(' ');
  }

  // Подложка под текстом: цвет, прозрачность, размытие того, что за ней, поля, скругление, обводка, тень
  function plateLook(e, p, cut) {
    e.style.background = rgba(p.color, p.op);
    if (num(p.radius, 0) > 0) e.style.borderRadius = cq(p.radius);
    const s = p.stroke;
    if (s && num(s.w, 0) > 0) e.style.border = `${cq(s.w)} solid ${rgba(s.color, s.op)}`;
    const sh = boxShadow(p.shadow);
    if (sh) e.style.boxShadow = sh;
    if (num(p.blur, 0) > 0 && !cut) e.style.backdropFilter = `blur(${cq(p.blur)})`;
  }

  const FLEX = { left: 'flex-start', center: 'center', right: 'flex-end', justify: 'stretch' };

  /* ----- Таймеры в текстовых полях тем -----
     Поле с «Что выводить → Таймер» (bind 'timer', o.timer, вид o.tmFmt) или поле, выбранное в самом таймере
     (t.out → c.meta.tm[id объекта] = id таймера, playlist.js contentOf). Ход таймеров приходит из stage.js:
     stSend → Compose.progInfo → setTimers; цифры обновляются здесь каждые 250 мс во всех окнах. */
  let TM = {}; // id → { mode: 'down'|'up', dur (с), run, base, at }
  const p2 = (v) => String(v).padStart(2, '0');
  function tmText(id, fmt) {
    const t = TM[id];
    if (!t) return fmt === 'hms' ? '00:00:00' : '00:00';
    const now = Date.now();
    const el = num(t.base, 0) + (t.run ? now - num(t.at, now) : 0);
    const ms = t.mode === 'up' ? el : num(t.dur, 0) * 1000 - el;
    if (ms < 0 && fmt !== 'over') return fmt === 'hms' ? '00:00:00' : '00:00'; // вышло — стоит на нуле
    const neg = ms < 0;
    let s = Math.abs(ms) / 1000;
    s = t.mode === 'up' || neg ? Math.floor(s) : Math.ceil(s - 0.001);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const out = fmt === 'hms' ? `${p2(h)}:${p2(m)}:${p2(s % 60)}` : fmt === 'ms' ? `${p2(Math.floor(s / 60))}:${p2(s % 60)}` : h ? `${h}:${p2(m)}:${p2(s % 60)}` : `${p2(m)}:${p2(s % 60)}`;
    return (neg ? '−' : '') + out;
  }
  function tmPaint() {
    document.querySelectorAll('.ob[data-tm]').forEach((el) => {
      if (!el._tmText) return;
      const v = tmText(el.dataset.tm, el.dataset.tmf);
      if (el._tmText.textContent !== v) el._tmText.textContent = v;
    });
  }
  function setTimers(m) { TM = m && typeof m === 'object' ? m : {}; tmPaint(); }
  setInterval(tmPaint, 250);

  // B — слайд Библии (bibleBoxes): какие переводы в какие окна
  // «Ровные строки, без своих переносов» (balance 'all'): одиночные переносы внутри куплета — пробелом, текст
  // перестраивается заново и делится на строки поровну; пустая строка (новый абзац) остаётся
  function balText(o, t) {
    if (o.balance !== 'all' || t == null) return t;
    // одиночный перенос (не рядом с пустой строкой) → пробел
    return String(t).replace(/\n+/g, (m, i, s) => (m.length === 1 && i > 0 && i + 1 < s.length ? ' ' : m)).replace(/[ \t]{2,}/g, ' ');
  }
  function buildTextObj(o, c, B, st) {
    let value = null;
    // Таймер: своя привязка поля или поле, выбранное в таймере для этой презентации
    const tmOver = c.meta && c.meta.tm ? c.meta.tm[o.id] : null;
    const isTm = o.bind === 'timer' || !!tmOver;
    const tmId = tmOver || o.timer || '';
    let bib = B && !isTm ? bibleInBox(o, B) : undefined;
    if (bib === null) return null;
    // Окно, куда Библия кладёт стих или ссылку (в т. ч. «статичное», выбранное в окне «Библия»), меняется от слайда к слайду —
    // переход анимирует его, как текст песни (иначе смена стиха — склейка: animText берёт только .dyn)
    const dyn = (o.bind && o.bind !== 'static') || bib !== undefined;
    const bibVal = !!(bib && bib.value != null); // здесь ссылка или название перевода
    const bibRefs = bibVal && bib.refs ? bib.refs.join() : '';
    if (isTm) value = tmText(tmId, o.tmFmt);
    else if (bib && bib.value != null) { value = bib.value; bib = undefined; }
    else if (!bib && o.bind === 'content') { if (c.type === 'custom') return null; }
    else if (!bib) { value = bindValue(o, c); if (!String(value).trim() && !o.tb) return null; } // пустая ячейка таблицы видна
    const el = objBox(o, 't2' + (dyn ? ' dyn' : ''));
    if (o.bind) el.dataset.bind = o.bind;
    if (bibVal) el.dataset.bval = '1';
    decorate(el, o);
    el.style.padding = cq(o.pad);
    el.style.justifyContent = JUSTIFY[o.valign] || 'center';
    el.style.alignItems = FLEX[o.align] || 'center';
    const p = o.plate || {};
    const plate = !!p.on;
    const lines = plate && p.mode === 'lines';
    const f = o.tfill || {};
    const cut = f.type === 'cut' && plate;
    // «Во весь блок»: подложка (или полосы по строкам) — от края до края текстового блока; у бегущей строки — нет
    const full = plate && !!p.full && (lines || !p.mode || p.mode === 'block') && !(o.scroll && o.scroll.on);
    const strips = full && lines && !cut; // полосы во всю ширину (иначе full — одна подложка во всю ширину)
    const pl = make('div', 'pl');
    const tx = make('div', 'tx');
    // По строкам: подложка у каждой строки — текст в строчном span
    const holder = (parent) => { if (!lines) return parent; const s = make('span', 'ln2'); parent.append(s); return s; };
    const main = holder(tx);
    let two = false; // несколько переводов в одном окне — колонками во всю ширину
    if (bib) {
      el.dataset.bv = '1'; // здесь стихи (по нему меряют размер текста для деления длинных стихов)
      const vs = bib.verses;
      const under = bib.under || [];
      if (vs.length > 1) {
        two = true;
        if (main !== tx) main.remove();
        cols(tx, vs.map((x) => (d) => versesInto(d, x.verses, x.ti)));
        if (under.length && under.every((r) => vs.includes(r))) cols(tx, vs.map((x) => (d) => { if (under.includes(x)) { d.textContent = x.line; d.dataset.refs = x.ti; } })).classList.add('ref');
        else if (under.length) { const r = make('div', 'ref', under.map((x) => x.line).join('   |   ')); r.dataset.refs = under.map((x) => x.ti).join(); tx.append(r); }
      } else {
        versesInto(main, vs[0].verses, vs[0].ti);
        if (under.length) {
          const r = make('div', 'ref');
          const h = holder(r);
          h.textContent = under.map((x) => x.line).join('   |   ');
          h.dataset.refs = under.map((x) => x.ti).join();
          tx.append(r);
        }
      }
    } else if (o.bind === 'content' && !isTm && c.text2 && !c.own2) {
      if (main !== tx) main.remove();
      if (c.view2 === 'cols') two = true;
      songTwo(tx, c, holder, (t) => balText(o, t));
    } else if (o.bind === 'content' && !isTm) richInto(main, balText(o, c.text != null ? c.text : ''));
    else if (isTm) main.textContent = value;
    else if (o.bind === 'static' || o.bind === 'content2') richInto(main, balText(o, value));
    else main.textContent = balText(o, value);
    if (bibRefs) main.dataset.refs = bibRefs;
    if (isTm) { el.dataset.tm = tmId; el.dataset.tmf = o.tmFmt || ''; el._tmText = main; }

    tx.style.fontFamily = family(o.font);
    tx.style.fontWeight = String(o.weight || 500);
    tx.style.fontStyle = o.italic ? 'italic' : 'normal';
    // Регистр: case (upper | lower | title), у старых тем — upper: true
    tx.style.textTransform = { upper: 'uppercase', lower: 'lowercase', title: 'capitalize' }[o.case || (o.upper ? 'upper' : '')] || 'none';
    const deco = [o.underline && 'underline', o.strike && 'line-through'].filter(Boolean).join(' ');
    if (deco) tx.style.textDecoration = deco;
    tx.style.lineHeight = String(num(o.lh, 1.25));
    if (num(o.ls, 0)) tx.style.letterSpacing = num(o.ls, 0) + 'em';
    tx.style.textAlign = o.align || 'center';
    // Балансировка (редактор тем → «Балансировка»): строки примерно одной длины — без «хвоста» из одного-двух слов
    if (o.balance) tx.style.textWrap = 'balance';
    if (cut) {
      // Вырезанный текст: буквы — дырки в подложке (маска рисуется после подгонки, cutMask), сквозь них видно то, что под слайдом
      tx.style.color = 'transparent';
      el.dataset.cut = '1';
      splitText(tx, false);
    } else if ((f.type === 'gradient' || (f.type === 'media' && f.url)) && !lines) {
      tx.style.background = paint(f.type === 'gradient' ? f : { type: 'media', url: f.url });
      tx.style.webkitBackgroundClip = 'text';
      tx.style.backgroundClip = 'text';
      tx.style.color = 'transparent';
    } else tx.style.color = rgba(f.type === 'gradient' ? f.a : f.color || '#ffffff', f.op);
    const ts = o.tstroke;
    if (ts && num(ts.w, 0) > 0) { tx.style.webkitTextStroke = `${num(ts.w, 0) * 2}cqh ${rgba(ts.color, ts.op)}`; tx.style.paintOrder = 'stroke fill'; }
    if (!cut) { const ds = dropShadow(o.tshadow); if (ds) tx.style.filter = ds; }

    if (plate) {
      const off = num(p.dx, 0) || num(p.dy, 0) ? `translate(${cq(p.dx)}, ${cq(p.dy)})` : '';
      if (strips) {
        // Полосы во всю ширину блока: строки меряются после подгонки текста (lineStrips)
        el._lw = { p, off };
      } else if (lines && !cut) {
        tx.querySelectorAll('.ln2').forEach((s) => { plateLook(s, p, cut); s.style.padding = `0 ${cq(p.pad)}`; s.style.backdropFilter = ''; });
        if (off) pl.style.transform = off;
      } else if (p.mode === 'fixed') {
        // Подложка своего размера (в % экрана) по центру блока — не зависит от длины текста
        const fx = make('div', 'pf');
        plateLook(fx, p, cut);
        fx.style.width = num(p.w, 80) + 'cqw';
        fx.style.height = num(p.h, 20) + 'cqh';
        fx.style.transform = `translate(-50%, -50%) ${off}`;
        el.prepend(fx);
        el._plate = fx;
        el.classList.add('vis');
      } else if (p.mode === 'wide') {
        // Во всю ширину экрана, по высоте — как текст
        const x = num(o.x, 0);
        const w = num(o.w, 0);
        const pd = num(o.pad, 0);
        plateLook(pl, p, cut);
        Object.assign(pl.style, {
          width: '100cqw', maxWidth: 'none', alignSelf: 'flex-start', marginLeft: `calc(${-x}cqw - ${pd}cqh)`,
          padding: `${cq(p.pad)} calc(${100 - x - w}cqw + ${pd}cqh) ${cq(p.pad)} calc(${x}cqw + ${pd}cqh)`,
        });
        if (off) pl.style.transform = off;
        el.classList.add('vis');
        el._plate = pl;
      } else {
        el._plate = pl;
        plateLook(pl, p, cut);
        if (full) {
          // Во всю ширину блока: поля блока уходят внутрь подложки — текст стоит там же, где без неё
          const bp = cq(o.pad);
          Object.assign(pl.style, { alignSelf: 'stretch', maxWidth: 'none', margin: `0 calc(-1 * ${bp})`, padding: `${cq(p.pad)} ${bp}` });
        } else pl.style.padding = cq(p.pad);
        if (off) pl.style.transform = off;
      }
      // Тень подложки не обрезается краями блока (текст «как задано» — по-прежнему обрезается)
      if (p.shadow && p.shadow.on && o.fit !== 'none') el.classList.add('vis');
    }

    const sc = o.scroll || {};
    if (sc.on) {
      el.dataset.scroll = sc.dir === 'up' ? 'up' : 'left';
      el.dataset.speed = String(num(sc.speed, 10));
      el.classList.remove('vis');
      if (el.dataset.scroll === 'left') { tx.style.whiteSpace = 'nowrap'; pl.style.maxWidth = 'none'; el.style.alignItems = 'flex-start'; }
      else el.style.justifyContent = 'flex-start';
      const fd = Math.max(0, Math.min(45, num(sc.fade, 6)));
      if (fd) el.style.maskImage = `linear-gradient(${el.dataset.scroll === 'up' ? 180 : 90}deg, transparent, #000 ${fd}%, #000 ${100 - fd}%, transparent)`;
    }
    el.dataset.fit = sc.on ? 'none' : o.fit || 'shrink';
    el.dataset.size = String(num(o.size, 7));
    el.dataset.min = String(num(o.min, 1));
    el.dataset.max = String(num(o.max, num(o.size, 7)));
    if (o.fit === 'box' && !sc.on) el.style.height = 'auto';
    el._tx = tx;
    el._pl = pl;
    if (two) { tx.style.width = '100%'; if (!full || strips) pl.style.width = '100%'; pl.style.alignSelf = 'stretch'; }
    pl.append(tx);
    el.append(pl);
    return el;
  }

  function buildShape(o) {
    const el = objBox(o, 'sh');
    if (o.kind === 'ellipse') decorate(el, o, '50%');
    else if (o.kind === 'poly') {
      const pts = Array.isArray(o.pts) && o.pts.length > 2 ? o.pts : [[0, 0], [1, 0], [1, 1], [0, 1]];
      const body = make('div', 'shp');
      decorate(body, { ...o, stroke: null, shadow: null, radius: 0 });
      // rings — несколько контуров (вырезы, части), lines — линии без заливки (shapes.js). Контуры соединяются швом нулевой ширины
      const rings = Array.isArray(o.rings) ? o.rings : [pts];
      const flat = rings.flatMap((r, i) => (i ? [...r, r[0], rings[0][0]] : rings.length > 1 ? [...r, r[0]] : r));
      if (flat.length) {
        // Хвост сноски выходит за рамку фигуры — закрашиваемая область растёт вместе с ним
        const xs = flat.map((p) => p[0]), ys = flat.map((p) => p[1]);
        const x0 = Math.min(0, ...xs), y0 = Math.min(0, ...ys), W = Math.max(1, ...xs) - x0, H = Math.max(1, ...ys) - y0;
        if (x0 < 0 || y0 < 0 || W > 1 || H > 1) Object.assign(body.style, { inset: 'auto', left: x0 * 100 + '%', top: y0 * 100 + '%', width: W * 100 + '%', height: H * 100 + '%' });
        body.style.clipPath = `polygon(evenodd, ${flat.map(([x, y]) => `${(((x - x0) / W) * 100).toFixed(2)}% ${(((y - y0) / H) * 100).toFixed(2)}%`).join(',')})`;
        el.append(body);
      }
      const s = o.stroke;
      if (s && num(s.w, 0) > 0) {
        const svg = document.createElementNS(SVGNS, 'svg');
        svg.setAttribute('viewBox', '0 0 100 100');
        svg.setAttribute('preserveAspectRatio', 'none');
        const pg = document.createElementNS(SVGNS, 'path');
        const d = (r, z) => 'M' + r.map(([x, y]) => `${(x * 100).toFixed(2)} ${(y * 100).toFixed(2)}`).join('L') + z;
        pg.setAttribute('d', rings.map((r) => d(r, 'Z')).concat((o.lines || []).map((l) => d(l, ''))).join(''));
        pg.setAttribute('fill', 'none');
        pg.setAttribute('vector-effect', 'non-scaling-stroke');
        pg.setAttribute('stroke-linejoin', 'round');
        pg.style.stroke = rgba(s.color, s.op);
        pg.style.strokeWidth = cq(s.w);
        svg.append(pg);
        el.append(svg);
      }
      const ds = dropShadow(o.shadow);
      if (ds) el.style.filter = ds;
    } else if (o.kind === 'line' || o.kind === 'arrow') {
      const s = o.stroke || {};
      const w = Math.max(0.05, num(s.w, 0.5));
      const color = rgba(s.color || '#ffffff', s.op);
      const ln = make('div', 'ln');
      ln.style.height = cq(w);
      ln.style.background = color;
      ln.style.borderRadius = cq(w / 2);
      el.append(ln);
      if (o.kind === 'arrow') {
        const head = make('div', 'ah');
        head.style.width = cq(w * 4);
        head.style.height = cq(w * 3.4);
        head.style.background = color;
        ln.style.right = cq(w * 3.5);
        el.append(head);
      }
      const ds = dropShadow(o.shadow);
      if (ds) el.style.filter = ds;
    } else decorate(el, o);
    return el;
  }

  /* HTML-страница на слайде. sandbox — без доступа к программе, файлам и соседям; щелчков не ловит.
     Страница верстается в пикселях экрана 1920 (делённых на «Масштаб») и целиком ужимается под окно: в зале и в предпросмотре она одинаковая.
     Снимок вместо страницы — в миниатюрах, в скрытой сцене и на планшете (там файла на диске нет) */
  const htmlPx = (o) => { const k = Math.max(0.1, num(o.zoom, 1)); return { w: Math.max(16, Math.round((num(o.w, 50) * 19.2) / k)), h: Math.max(16, Math.round((num(o.h, 50) * 10.8) / k)) }; };
  const htmlRO = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((l) => { for (const { target: t } of l) if (t._page && t.clientWidth) t._page.style.transform = `scale(${t.clientWidth / t._pw}, ${t.clientHeight / t._ph})`; });
  function buildHtml(o, still) {
    const el = objBox(o, 'md');
    decorate(el, o);
    el.style.overflow = 'hidden';
    if (still || liteBuild || !htmlRO || location.protocol !== 'file:' || !/^file:/.test(o.url || '')) {
      if (o.shot && o.shot.url) { const m = make('img', 'm'); m.src = o.shot.url; m.style.objectFit = 'fill'; el.append(m); }
      return el;
    }
    const { w, h } = htmlPx(o);
    const f = make('iframe');
    f.setAttribute('sandbox', 'allow-scripts');
    f.setAttribute('scrolling', 'no');
    f.tabIndex = -1;
    f.src = o.url;
    f.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;border:0;background:transparent;transform-origin:0 0;pointer-events:none;color-scheme:normal`;
    Object.assign(el, { _page: f, _pw: w, _ph: h });
    el.append(f);
    htmlRO.observe(el);
    return el;
  }
  // Диаграмма (chart.js): рисунок в «процентах высоты экрана», как все размеры объектов
  function buildChart(o) {
    const el = objBox(o, 'sh');
    decorate(el, o);
    if (typeof Chart === 'undefined') return el;
    const K = 10; // мелкие шрифты в SVG браузер округляет — рисуем в десять раз крупнее
    const H = Math.max(1, num(o.h, 50)), W = Math.max(1, (num(o.w, 50) * 16) / 9);
    const mk = (n, a) => { const e = document.createElementNS(SVGNS, n); for (const [k, v] of Object.entries(a)) if (v != null && v !== '') e.setAttribute(k, v); return e; };
    const svg = mk('svg', { viewBox: `0 0 ${W * K} ${H * K}`, class: 'chart' });
    const m = { ...Chart.DEF, ...(o.chart || {}) };
    svg.style.fontFamily = family(m.font);
    for (const p of Chart.draw(m, W, H)) {
      const q = (v) => (v * K).toFixed(1);
      if (p.t === 'rect') svg.append(mk('rect', { x: q(p.x), y: q(p.y), width: q(p.w), height: q(p.h), fill: p.f }));
      else if (p.t === 'oval') svg.append(mk('circle', { cx: q(p.x), cy: q(p.y), r: q(p.r), fill: p.f }));
      else if (p.t === 'path') svg.append(mk('path', { d: 'M' + p.pts.map(([x, y]) => `${q(x)} ${q(y)}`).join('L') + (p.z ? 'Z' : ''), fill: p.f || 'none', 'fill-opacity': p.fo, stroke: p.s, 'stroke-width': p.s ? q(p.w) : '', 'stroke-opacity': p.op, 'stroke-linejoin': 'round' }));
      else { const t = mk('text', { x: q(p.x), y: q(p.y), 'text-anchor': p.a, 'dominant-baseline': 'central', 'font-size': q(p.s), 'font-weight': p.b ? 600 : 400, fill: p.f }); t.textContent = p.text; svg.append(t); }
    }
    el.append(svg);
    return el;
  }
  function buildMediaObj(o, still) {
    if (!o.url) return null;
    const el = objBox(o, 'md');
    decorate(el, o);
    el.style.overflow = 'hidden';
    const m = mediaEl(o.kind, o.url, still, o.loop, o.mute);
    m.classList.add('m');
    m.style.objectFit = ['contain', 'fill', 'none'].includes(o.fit) ? o.fit : 'cover';
    const c = o.crop || {};
    if (num(c.l, 0) || num(c.t, 0) || num(c.r, 0) || num(c.b, 0)) m.style.setProperty('object-view-box', `inset(${num(c.t, 0)}% ${num(c.r, 0)}% ${num(c.b, 0)}% ${num(c.l, 0)}%)`);
    const f = mediaFilter(o.filt);
    if (f) m.style.filter = f;
    el.append(m);
    return el;
  }

  // По словам и по буквам — каждый кусок в своём span (по строкам — по словам, строки находятся при показе)
  function splitText(root, chars) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    for (const n of nodes) {
      const frag = document.createDocumentFragment();
      for (const part of n.nodeValue.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) { frag.append(part); continue; }
        const w = make('span', 'w');
        if (chars) for (const ch of part) w.append(make('span', 'u', ch));
        else { w.classList.add('u'); w.textContent = part; }
        frag.append(w);
      }
      n.replaceWith(frag);
    }
  }

  function buildThemed(c, t) {
    const st = c.style || {};
    const layer = make('div', 'layer themed' + (c.type === 'custom' ? ' custom' : ''));
    layer._tpl = t.id;
    tplBackground(layer, t.bg, st.still);
    const objs = (t.objs || []).filter((o) => o && !o.hidden);
    // В шаблоне есть своё окно «Второй язык песни» — в окне текста остаётся только первый
    if (c.text2 && objs.some((o) => o.kind === 'text' && o.bind === 'content2')) c = { ...c, own2: true };
    const B = c.type === 'text' && Array.isArray(c.verses) ? bibleBoxes(c, st, objs) : null; // слайд Библии
    for (const o of objs) {
      const el = o.kind === 'text' ? buildTextObj(o, c, B, st) : o.kind === 'image' || o.kind === 'video' ? buildMediaObj(o, st.still) : o.kind === 'chart' ? buildChart(o) : o.kind === 'html' ? buildHtml(o, st.still) : buildShape(o);
      if (!el) continue;
      objFx(el, o);
      const a = o.anim || {};
      if (a.in && a.in.type && a.in.type !== 'none') {
        el._in = a.in;
        if (el._tx && a.in.by && a.in.by !== 'all' && !el.dataset.cut) splitText(el._tx, a.in.by === 'chars');
      }
      // Исчезновение: когда слайд уходит (_out) или шагом «Дальше» / само, пока слайд на экране (_gone)
      if (a.out && a.out.type && a.out.type !== 'none') { if (['cmd', 'auto'].includes(a.out.trigger)) el._gone = a.out; else el._out = a.out; }
      if (Array.isArray(a.more) && a.more.length) el._more = a.more;
      layer.append(el);
    }
    if (c.type === 'custom') for (const e of c.elements || []) layer.append(buildElement(e, st));
    return layer;
  }

  // Подгонка текста в блоках шаблона: уменьшать, увеличивать, в пределах min…max, блок по тексту, бегущая строка
  function fitObj(el) {
    const tx = el._tx;
    const pl = el._pl;
    if (!tx) return;
    const ds = el.dataset;
    const base = Math.max(0.2, num(ds.size, 7));
    const min = Math.max(0.2, Math.min(base, num(ds.min, 1)));
    const max = Math.max(base, num(ds.max, base));
    const set = (s) => { tx.style.fontSize = s + 'cqh'; };
    if (el._scroll) { el._scroll.cancel(); el._scroll = null; }
    set(base);
    if (ds.scroll) { startScroll(el); return; }
    fitSize(el, base, min, max, set);
    if (ds.cut) cutMask(el);
    if (el._lw) lineStrips(el);
  }

  // Полосы подложки во всю ширину блока — по одной под каждой строкой текста (строки меряются на экране)
  function lineStrips(el) {
    const { p, off } = el._lw;
    el.querySelectorAll(':scope > .plw').forEach((s) => s.remove());
    const W = el.offsetWidth;
    if (!W) return;
    const rot = el.style.transform;
    if (rot) el.style.transform = 'none'; // мерить без поворота и отражения
    const er = el.getBoundingClientRect();
    const sc = er.width / W || 1;
    const rows = []; // { c, h, lh } — середина строки, высота букв и межстрочный шаг, px блока
    const walk = document.createTreeWalker(el._tx, NodeFilter.SHOW_TEXT);
    const rg = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      rg.selectNodeContents(n);
      const lh = parseFloat(getComputedStyle(n.parentElement).lineHeight);
      for (const r of rg.getClientRects()) {
        if (r.width < 1 || r.height < 1) continue;
        const h = r.height / sc;
        const c = (r.top - er.top) / sc - el.clientTop + h / 2;
        // Та же строка (номер стиха, кусок другим шрифтом, соседняя колонка) — одна полоса по самому крупному куску
        const row = rows.find((x) => Math.abs(x.c - c) < Math.max(x.h, h) * 0.4);
        const it = { c, h, lh: lh > 0 ? lh : h };
        if (!row) rows.push(it);
        else if (h > row.h) Object.assign(row, it);
      }
    }
    if (rot) el.style.transform = rot;
    // Полоса — на всю высоту строки (межстрочный шаг), между соседними — зазор
    const g = Math.max(0, num(p.gap, 0.8));
    const frag = document.createDocumentFragment();
    for (const r of rows) {
      const s = make('div', 'plw');
      plateLook(s, p, false);
      Object.assign(s.style, { top: `calc(${r.c - r.lh / 2}px + ${g / 2}cqh)`, height: `calc(${r.lh}px - ${g}cqh)` });
      if (off) s.style.transform = off;
      frag.append(s);
    }
    el.prepend(frag); // под текстом
  }
  function fitSize(el, base, min, max, set) {
    const tx = el._tx;
    const pl = el._pl;
    const mode = el.dataset.fit;
    if (mode === 'none' || mode === 'box') return;
    const cs = getComputedStyle(el);
    const avail = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (!(avail > 0)) return;
    const fits = () => pl.offsetHeight <= avail + 0.5 && tx.scrollWidth <= tx.clientWidth + 1;
    // Тот же текст в том же блоке уже подгоняли — размер из кэша и одна проверка вместо поиска
    const key = mode + '|' + base + '|' + min + '|' + max + '|' + avail + '|' + el.clientWidth + '|' + el.style.cssText + '|' + pl.style.cssText + '|' + tx.style.cssText + '|' + tx.innerHTML;
    const hit = fitGet(key);
    if (hit != null) { set(hit); if (fits()) return; set(base); }
    let res = base;
    // lo помещается, hi — нет (стоит сейчас). Первая проба — по оценке (высота текста растёт как квадрат размера,
    // ширина длинного слова — как размер), дальше половинным делением до 0,4 % — вместо 12 проб каждый раз
    const search = (lo, hi) => {
      const r = Math.min(Math.sqrt(avail / Math.max(1, pl.offsetHeight)), tx.clientWidth / Math.max(1, tx.scrollWidth));
      const step = (x) => { set(x); if (fits()) lo = x; else hi = x; };
      const g = hi * r;
      if (g > lo && g < hi) { step(g); const g2 = lo === g ? g * 1.04 : g * 0.96; if (g2 > lo && g2 < hi) step(g2); }
      for (let i = 0; i < 12 && hi - lo > Math.max(0.005, hi * 0.004); i++) step((lo + hi) / 2);
      set(lo);
      res = lo;
    };
    if (mode === 'shrink') { if (!fits()) search(min, base); }
    else if (mode === 'grow') { if (fits()) { set(max); res = max; if (!fits()) search(base, max); } }
    else { set(max); res = max; if (!fits()) search(min, max); }
    fitPut(key, res);
  }

  // Кэш подгонки текста: ключ — текст, оформление и размер рамки; значение — найденный размер шрифта.
  // Шрифт догрузился или сменился список шрифтов — кэш сбрасывается
  const FIT = new Map();
  const fitGet = (k) => FIT.get(k);
  function fitPut(k, v) {
    FIT.delete(k);
    FIT.set(k, v);
    if (FIT.size > 600) FIT.delete(FIT.keys().next().value);
  }

  // Маска подложки «вырезанного текста»: подложка целиком, слова — прозрачные (тем же шрифтом, по местам слов на экране)
  function cutMask(el) {
    const plate = el._plate;
    const W = plate && plate.offsetWidth;
    const H = plate && plate.offsetHeight;
    if (!W || !H) return;
    const rot = el.style.transform;
    if (rot) el.style.transform = 'none'; // мерить без поворота
    const pr = plate.getBoundingClientRect();
    const sc = pr.width / W || 1;
    const k = Math.min(3, Math.max(0.25, sc * (window.devicePixelRatio || 1)));
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(W * k);
    cv.height = Math.ceil(H * k);
    const ctx = cv.getContext('2d');
    ctx.scale(k, k);
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'destination-out';
    const cs = getComputedStyle(el._tx);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if ('letterSpacing' in ctx && cs.letterSpacing !== 'normal') ctx.letterSpacing = cs.letterSpacing;
    for (const w of el._tx.querySelectorAll('.w')) {
      const r = w.getBoundingClientRect();
      const t0 = w.textContent;
      const text = cs.textTransform === 'uppercase' ? t0.toUpperCase() : cs.textTransform === 'lowercase' ? t0.toLowerCase()
        : cs.textTransform === 'capitalize' ? t0.replace(/(^|\s)(\S)/g, (_, a, b) => a + b.toUpperCase()) : t0;
      const m = ctx.measureText(text);
      const top = (r.top - pr.top) / sc;
      const h = r.height / sc;
      ctx.fillText(text, (r.left - pr.left) / sc, top + (h - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent);
    }
    if (rot) el.style.transform = rot;
    const url = `url(${cv.toDataURL()})`;
    plate.style.webkitMaskImage = url;
    plate.style.maskImage = url;
    plate.style.webkitMaskSize = '100% 100%';
    plate.style.maskSize = '100% 100%';
  }

  // Бегущая строка: скорость — % высоты экрана в секунду
  function startScroll(el) {
    const up = el.dataset.scroll === 'up';
    const H = (el.closest('.layer') || el).clientHeight || 1080;
    const px = (Math.max(0.5, num(el.dataset.speed, 10)) * H) / 100;
    const from = up ? el.clientHeight : el.clientWidth;
    const to = up ? -el._pl.offsetHeight : -el._pl.offsetWidth;
    if (!(from - to > 0)) return;
    const at = (v) => (up ? `0 ${v}px` : `${v}px 0`);
    el._scroll = el._pl.animate([{ translate: at(from) }, { translate: at(to) }], { duration: ((from - to) / px) * 1000, iterations: Infinity });
  }

  function fitThemed(layer) {
    layer.querySelectorAll(':scope > .ob.t2').forEach(fitObj);
    if (layer.classList.contains('custom')) fitCustom(layer);
  }

  /* ----- Анимации объектов (Build In / Build Out) ----- */
  const IN_FROM = { up: '0 6cqh', down: '0 -6cqh', left: '6cqw 0', right: '-6cqw 0' };
  const OUT_TO = { up: '0 -6cqh', down: '0 6cqh', left: '-6cqw 0', right: '6cqw 0' };
  const FLY_IN = { up: '0 110cqh', down: '0 -110cqh', left: '110cqw 0', right: '-110cqw 0' };
  const FLY_OUT = { up: '0 -110cqh', down: '0 110cqh', left: '-110cqw 0', right: '110cqw 0' };
  const WIPE_IN = { up: 'inset(110% -10% -10% -10%)', down: 'inset(-10% -10% 110% -10%)', left: 'inset(-10% -10% -10% 110%)', right: 'inset(-10% 110% -10% -10%)' };
  const WIPE_OUT = { up: WIPE_IN.down, down: WIPE_IN.up, left: WIPE_IN.right, right: WIPE_IN.left };
  function frames(a, out) {
    let f;
    if (a.type === 'move') f = [{ opacity: 0, translate: (out ? OUT_TO : IN_FROM)[a.dir] || '0 6cqh' }, { opacity: 1, translate: '0 0' }];
    else if (a.type === 'scale') f = [{ opacity: 0, scale: '0.6' }, { opacity: 1, scale: '1' }];
    else if (a.type === 'fly') f = [{ translate: (out ? FLY_OUT : FLY_IN)[a.dir] || '0 110cqh' }, { translate: '0 0' }]; // из-за края экрана
    else if (a.type === 'wipe') f = [{ clipPath: (out ? WIPE_OUT : WIPE_IN)[a.dir] || WIPE_IN.up }, { clipPath: 'inset(-10% -10% -10% -10%)' }]; // шторка: открывается в сторону dir
    else if (a.type === 'turn') f = [{ opacity: 0, rotate: a.dir === 'left' ? '180deg' : '-180deg', scale: '0.4' }, { opacity: 1, rotate: '0deg', scale: '1' }];
    else if (a.type === 'blur') f = [{ opacity: 0, filter: 'blur(1.2cqh)' }, { opacity: 1, filter: 'blur(0)' }];
    else f = [{ opacity: 0 }, { opacity: 1 }];
    return out ? f.reverse() : f;
  }
  function playIn(el, a) {
    el.style.visibility = '';
    const ms = Math.max(0, num(a.ms, 600));
    const delay = Math.max(0, num(a.delay, 0));
    const opt = (d) => ({ duration: ms, delay: d, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
    const units = el._tx && a.by && a.by !== 'all' ? [...el._tx.querySelectorAll('.u')] : null;
    if (!units || !units.length) { el.animate(frames(a), opt(delay)); return; }
    let groups = units.map((u) => [u]);
    if (a.by === 'lines') {
      const rows = new Map();
      for (const u of units) { const k = Math.round(u.offsetTop); if (!rows.has(k)) rows.set(k, []); rows.get(k).push(u); }
      groups = [...rows.values()];
    }
    const step = Math.min({ chars: 35, words: 90, lines: 240 }[a.by] || 90, (ms * 1.5) / groups.length);
    groups.forEach((g, i) => g.forEach((u) => u.animate(frames(a), opt(delay + i * step))));
  }
  const outTime = (layer, onlyDyn) => [...layer.querySelectorAll(':scope > .ob')].reduce((t, el) => (el._out && (!onlyDyn || el.classList.contains('dyn'))
    ? Math.max(t, Math.max(0, num(el._out.ms, 400)) + Math.max(0, num(el._out.delay, 0))) : t), 0);
  function playOut(layer, onlyDyn) {
    layer.querySelectorAll(':scope > .ob').forEach((el) => {
      if (el._out && (!onlyDyn || el.classList.contains('dyn'))) el.animate(frames(el._out, true), { duration: Math.max(0, num(el._out.ms, 400)), delay: Math.max(0, num(el._out.delay, 0)), easing: 'ease-in', fill: 'forwards' });
    });
  }
  // Исчезнуть, пока слайд на экране
  function playGone(el, a) {
    el.animate(frames(a, true), { duration: Math.max(1, num(a.ms, 400)), delay: Math.max(0, num(a.delay, 0)), easing: 'ease-in', fill: 'forwards' }).finished.then(() => { el.style.visibility = 'hidden'; }, () => {});
  }
  /* Выделение и движение (anim.more): { type, ms, delay, trigger: slide|cmd, order, … }
     pulse — «вздохнуть», blink — мигнуть, shake — покачать; grow (k), turn (deg), fade (k), path (pts — путь в долях экрана) — остаются как стали */
  function playMore(el, a) {
    const k = num(a.k, a.type === 'fade' ? 0.3 : 1.5);
    const f = a.type === 'grow' ? { scale: ['1', String(k)] } : a.type === 'turn' ? { rotate: ['0deg', num(a.deg, 360) + 'deg'] } : a.type === 'fade' ? { opacity: ['1', String(k)] }
      : a.type === 'path' ? { translate: [[0, 0], ...(Array.isArray(a.pts) && a.pts.length ? a.pts : [[num(a.dx, 20) / 100, num(a.dy, 0) / 100]])].map(([x, y]) => `${(x * 100).toFixed(2)}cqw ${(y * 100).toFixed(2)}cqh`) }
      : a.type === 'color' ? null : a.type === 'blink' ? { opacity: [1, 0.1, 1, 0.1, 1] } : a.type === 'shake' ? { rotate: ['0deg', '-4deg', '4deg', '-4deg', '4deg', '0deg'] } : { scale: ['1', '1.12', '1'] };
    // Сменить цвет: букв или заливки (у объекта без текста — заливки)
    if (!f) {
      const fill = a.on === 'fill' || !el._tx, n = fill ? el.querySelector(':scope > .shp') || el : el._tx;
      n.animate(fill ? { background: [getComputedStyle(n).backgroundColor, a.c || '#ffd54a'] } : { color: [getComputedStyle(n).color, a.c || '#ffd54a'] }, { duration: Math.max(1, num(a.ms, 800)), delay: Math.max(0, num(a.delay, 0)), fill: 'forwards' });
      return;
    }
    el.animate(f, { duration: Math.max(1, num(a.ms, 800)), delay: Math.max(0, num(a.delay, 0)), easing: a.type === 'turn' ? 'linear' : 'ease-in-out', fill: ['grow', 'turn', 'fade', 'path'].includes(a.type) ? 'forwards' : 'none' });
  }
  // Новый слой появился: анимации появления; «по команде» — ждут buildNext. same — тот же шаблон: фон и фигуры уже на экране
  function startBuilds(layer, same) {
    layer.querySelectorAll(':scope > .ob').forEach((el) => {
      const acts = []; // что ждёт «Дальше»: { n — шаг, run }
      const add = (a, run) => { if (a.trigger === 'cmd') acts.push({ n: num(a.order, 1), run }); else run(); };
      if (el._in && !(same && !el.classList.contains('dyn'))) {
        if (el._in.trigger === 'cmd') el.style.visibility = 'hidden';
        add(el._in, () => playIn(el, el._in));
      }
      if (el._gone) add(el._gone, () => playGone(el, el._gone));
      for (const m of el._more || []) add(m, () => playMore(el, m));
      if (acts.length) { el._acts = acts; el.dataset.wait = '1'; }
    });
  }
  // Сколько шагов «по команде» ещё ждут (объекты с одним номером — один шаг)
  const waiting = (stage) => [...stage.querySelectorAll('.layer:not(.leaving):not(.gone) > .ob[data-wait]')];
  const buildsLeft = (stage) => new Set(waiting(stage).flatMap((e) => (e._acts || []).map((a) => a.n))).size;
  // Следующий шаг «по команде»: показать объекты с наименьшим номером порядка. false — ждущих нет
  function buildNext(stage) {
    const waits = waiting(stage);
    if (!waits.length) return false;
    const min = Math.min(...waits.flatMap((e) => e._acts.map((a) => a.n)));
    for (const e of waits) {
      const now = e._acts.filter((a) => a.n === min);
      e._acts = e._acts.filter((a) => a.n !== min);
      if (!e._acts.length) delete e.dataset.wait;
      now.forEach((a) => a.run());
    }
    return true;
  }

  const fitLayer = (layer) => {
    if (layer._lite) return; // скрытая сцена (запасной предпросмотр оператора) — текст не подгоняется
    if (layer.classList.contains('themed')) fitThemed(layer);
    else if (layer.classList.contains('text')) fitText(layer);
    else if (layer.classList.contains('custom')) fitCustom(layer);
  };

  // Любой текстовый слайд (экран, предпросмотр, миниатюры) сам подгоняет текст, когда меняется его размер
  const sizer = new ResizeObserver((entries) => {
    for (const e of entries) {
      const layer = e.target;
      if (!layer.isConnected) { sizer.unobserve(layer); continue; }
      // Следим и за шириной: макет сцены («Своё разрешение» у блока) меняет ширину слайда при той же высоте —
      // переносы строк другие, текст надо подогнать сразу, а не на следующем слайде
      const h = Math.round(e.contentRect.height);
      const w = Math.round(e.contentRect.width);
      if (!h || (h === layer._fitH && w === layer._fitW)) continue;
      layer._fitH = h;
      layer._fitW = w;
      fitLayer(layer);
    }
  });

  /* ----- Нижние плашки и бегущая строка (service.js, слой «Плашки») -----
     content: { type: 'lower', lt: { kind: 'lt'|'ticker', look: band|glass|line|box, pos: left|center|right,
       title, sub, accent, color, font, speed (% высоты экрана в секунду, бегущая строка) } } */
  const esc2 = (s) => String(s == null ? '' : s);
  function buildLower(c) {
    const p = c.lt || {};
    const layer = make('div', 'layer lower');
    layer.style.cssText += ';background:transparent;pointer-events:none;overflow:hidden;';
    const acc = p.accent || '#e5484d';
    const fg = p.color || '#ffffff';
    const fam = family(p.font || 'segoe');
    if (p.kind === 'ticker') {
      // Бегущая строка: полоса внизу, текст едет справа налево по кругу
      const bar = make('div');
      bar.style.cssText = `position:absolute;left:0;right:0;bottom:4cqh;height:8cqh;display:flex;align-items:center;overflow:hidden;background:${p.look === 'glass' ? 'rgba(10,14,22,.55)' : 'rgba(8,10,16,.88)'};${p.look === 'glass' ? 'backdrop-filter:blur(1.2cqh);' : ''}border-top:.4cqh solid ${acc};font-family:${fam};color:${fg};`;
      const tag = p.title ? make('div', '', esc2(p.title)) : null;
      if (tag) { tag.style.cssText = `position:relative;z-index:2;flex:none;height:100%;display:flex;align-items:center;padding:0 2.4cqh;background:${acc};font-weight:700;font-size:3.4cqh;text-transform:uppercase;letter-spacing:.06em;white-space:nowrap;`; bar.append(tag); }
      const lane = make('div');
      lane.style.cssText = 'position:relative;flex:1;height:100%;overflow:hidden;';
      const run = make('div', '', esc2(p.sub || p.title || ''));
      run.style.cssText = 'position:absolute;top:0;bottom:0;left:0;display:flex;align-items:center;white-space:nowrap;font-size:3.8cqh;font-weight:500;padding-left:100%;';
      lane.append(run);
      bar.append(lane);
      layer.append(bar);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const H = layer.clientHeight || 1080;
        const px = (Math.max(1, num(p.speed, 12)) * H) / 100;
        const w = run.scrollWidth;
        if (w > 0 && run.animate) run.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-w}px)` }], { duration: (w / px) * 1000, iterations: Infinity });
      }));
      if (!p.still) bar.animate([{ transform: 'translateY(140%)' }, { transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.2,.7,.2,1)' });
      return layer;
    }
    // Плашка: заголовок (имя) и подпись (служение), слева / по центру / справа
    const pos = p.pos || 'left';
    const box = make('div');
    const side = pos === 'center' ? 'left:50%;transform:translateX(-50%);' : pos === 'right' ? 'right:6cqw;' : 'left:6cqw;';
    box.style.cssText = `position:absolute;bottom:9cqh;${side}max-width:70cqw;font-family:${fam};color:${fg};text-align:${pos};`;
    const t = make('div', '', esc2(p.title));
    const s = p.sub ? make('div', '', esc2(p.sub)) : null;
    t.style.cssText = 'font-size:5.2cqh;font-weight:700;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
    if (s) s.style.cssText = 'font-size:3.2cqh;font-weight:500;line-height:1.2;opacity:.92;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
    const look = p.look || 'band';
    if (look === 'band') {
      // Полоса цветом акцента под заголовком, подпись — тёмной полосой ниже
      t.style.cssText += `background:${acc};padding:1.1cqh 2.6cqh;display:inline-block;`;
      if (s) s.style.cssText += 'background:rgba(8,10,16,.85);padding:.8cqh 2.6cqh;margin-top:0;';
      box.style.display = 'flex';
      box.style.flexDirection = 'column';
      box.style.alignItems = pos === 'center' ? 'center' : pos === 'right' ? 'flex-end' : 'flex-start';
    } else if (look === 'glass') {
      box.style.cssText += `background:rgba(12,16,24,.5);backdrop-filter:blur(1.4cqh);border-radius:1.6cqh;padding:1.6cqh 3cqh;border-${pos === 'right' ? 'right' : 'left'}:.7cqh solid ${acc};box-shadow:0 1cqh 4cqh rgba(0,0,0,.35);`;
    } else if (look === 'line') {
      // Только текст с тенью и тонкой линией акцента
      box.style.textShadow = '0 .3cqh 1.2cqh rgba(0,0,0,.9)';
      const ln = make('div');
      ln.style.cssText = `height:.5cqh;width:14cqh;background:${acc};margin:${pos === 'center' ? '1cqh auto' : pos === 'right' ? '1cqh 0 1cqh auto' : '1cqh 0'};border-radius:1cqh;`;
      box.append(t, ln);
      if (s) box.append(s);
      layer.append(box);
      if (!p.still) box.animate([{ opacity: 0, translate: '0 3cqh' }, { opacity: 1, translate: '0 0' }], { duration: 500, easing: 'cubic-bezier(.2,.7,.2,1)' });
      return layer;
    } else {
      // box — белая карточка с цветной полосой
      box.style.cssText += `background:#ffffff;color:#14161c;padding:1.5cqh 3cqh;border-radius:.6cqh;border-top:.8cqh solid ${acc};box-shadow:0 1cqh 4cqh rgba(0,0,0,.4);`;
    }
    box.append(t);
    if (s) box.append(s);
    layer.append(box);
    if (!p.still) box.animate([{ opacity: 0, translate: pos === 'right' ? '4cqw 0' : pos === 'center' ? '0 3cqh' : '-4cqw 0' }, { opacity: 1, translate: '0 0' }], { duration: 550, easing: 'cubic-bezier(.2,.7,.2,1)' });
    return layer;
  }

  function build(content) {
    if (content.type === 'lower') return buildLower(content);
    if (content.type === 'live') return buildLive(content);
    if (content.type === 'map') return typeof MapView !== 'undefined' ? MapView.build(content, liteBuild) : make('div', 'layer'); // карта (mapview.js)
    if (content.type !== 'text' && content.type !== 'custom') return buildMedia(content);
    const t = pickTpl(content);
    const layer = t ? buildThemed(content, t) : content.type === 'text' ? buildText(content) : buildCustom(content);
    sizer.observe(layer);
    return layer;
  }

  function dispose(layer) {
    sizer.unobserve(layer);
    if (layer._mvStop) layer._mvStop();
    if (layer.classList.contains('live')) {
      layer.querySelectorAll('video').forEach((v) => { v.srcObject = null; });
      liveRelease(layer);
    } else layer.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); });
    layer.remove();
  }

  const layers = (box) => [...box.children].filter((n) => n.classList.contains('layer'));

  /* ----- Слои вывода (Media Layers): у сцены стопка «слотов» снизу вверх — источники, медиа, презентации…
     Каждый слот живёт сам по себе: показ, очистка, видимость, прозрачность, громкость не трогают соседей.
     defs: [{ id, hidden, opacity, volume }] в порядке снизу вверх; набор и порядок задаёт программа (не жёстко три). */
  function slotOf(stage, id) {
    let s = stage.querySelector(`:scope > .slot[data-layer="${id}"]`);
    if (!s) {
      s = make('div', 'slot');
      s.dataset.layer = id;
      stage.insertBefore(s, stage.querySelector(':scope > svg.ink'));
      if (stage._view) viewOn(stage, s, 0);
      if (stage._layerDefs) setLayers(stage, stage._layerDefs);
    }
    return s;
  }

  function setLayers(stage, defs) {
    stage._layerDefs = defs;
    const ink = stage.querySelector(':scope > svg.ink');
    for (const d of defs) {
      let s = stage.querySelector(`:scope > .slot[data-layer="${d.id}"]`);
      if (!s) { s = make('div', 'slot'); s.dataset.layer = d.id; if (stage._view) viewOn(stage, s, 0); }
      stage.insertBefore(s, ink); // по порядку defs: каждый следующий — выше
      s.style.visibility = d.hidden ? 'hidden' : '';
      s.style.opacity = d.opacity != null && d.opacity < 1 ? String(Math.max(0, d.opacity)) : '';
    }
    applyVolume(stage);
  }

  // Громкость: видео слоя = громкость слоя × громкость проигрывателя (stage._baseVol); у живых источников — только слоя
  function applyVolume(stage) {
    const base = stage._baseVol != null ? stage._baseVol : 1;
    stage.querySelectorAll(':scope > .slot').forEach((s) => {
      const d = (stage._layerDefs || []).find((x) => x.id === s.dataset.layer);
      const lv = d && d.volume != null ? Math.max(0, Math.min(1, d.volume)) : 1;
      s.querySelectorAll('video').forEach((v) => {
        if (!v._leaving) v.volume = Math.max(0, Math.min(1, v.closest('.layer.live') ? lv : lv * base));
        // Устройство звука для видео (stage._sink: '' — как в Windows); задаёт окно вывода (compose.js → progVideo 'sink')
        if (stage._sink != null && v._sink !== stage._sink && typeof v.setSinkId === 'function') {
          v._sink = stage._sink;
          v.setSinkId(stage._sink).catch(() => {});
        }
      });
    });
  }

  // Уходящий слой: звук его видео плавно гаснет за ms (новое видео или очистка) — два звука не накладываются
  function fadeOutSound(layer, ms) {
    layer.querySelectorAll('video').forEach((v) => {
      if (v._leaving || v.muted) return;
      v._leaving = true;
      const from = v.volume;
      const t0 = performance.now();
      const dur = Math.max(0, Math.min(ms || 0, 1500));
      // Таймер, а не requestAnimationFrame: тот замирает, когда окно скрыто
      const step = () => {
        const k = dur ? Math.min(1, (performance.now() - t0) / dur) : 1;
        v.volume = from * (1 - k);
        if (k >= 1 || !v.isConnected) { clearInterval(t); v.muted = true; }
      };
      const t = setInterval(step, 30);
      step();
    });
  }

  // Пуск и пауза всего, что играет в слое (видео, фон-видео, живой источник — замирает кадр)
  function layerPlay(stage, id, play) {
    const s = stage.querySelector(`:scope > .slot[data-layer="${id}"]`);
    if (!s) return;
    s.querySelectorAll('video').forEach((v) => { if (play) v.play().catch(() => {}); else v.pause(); });
  }

  /* ----- Предзагрузка: медиа соседних слайдов готовы заранее -----
     Программа после показа слайда присылает адреса медиа нескольких следующих и предыдущего слайдов (playlist.js plPreload →
     окна вывода через layers { cmd: 'preload' }). Видео ждёт скрытым <video preload=auto> (буфер и первый кадр есть),
     картинка — декодированной в памяти. Показали слайд — сцена берёт уже готовое видео вместо нового (adoptPre).
     Держим немного (по памяти устройства), лишнее и давнее сразу освобождаем. Уже играющее на сцене не дублируем. */
  const pre = new Map(); // абсолютный url → { el, kind, t }
  const mem = (typeof navigator !== 'undefined' && navigator.deviceMemory) || 4; // ГБ (браузер сообщает не больше 8)
  const PRE_MAX = { video: mem >= 8 ? 3 : mem >= 4 ? 2 : 1, image: mem >= 4 ? 8 : 4 };
  const absUrl = (u) => { try { return new URL(u, location.href).href; } catch { return u; } };
  function preDrop(url) {
    const p = pre.get(url);
    if (!p) return;
    pre.delete(url);
    if (p.kind === 'video') { p.el.removeAttribute('src'); p.el.load(); }
  }
  function preload(list) {
    const want = new Set();
    const playing = new Set([...document.querySelectorAll('.layer video')].map((v) => v.src).filter(Boolean));
    const items = Array.isArray(list) ? list : [];
    const now = performance.now();
    items.forEach((x, i) => {
      if (!x || !x.url || (x.kind !== 'video' && x.kind !== 'image')) return;
      const url = absUrl(x.url);
      if (want.has(url) || (x.kind === 'video' && playing.has(url))) return; // фон, который уже идёт, останется тем же
      want.add(url);
      const t = now + items.length - i; // раньше в списке (следующий слайд) — важнее: вытесняется последним
      const p = pre.get(url);
      if (p) { p.t = t; return; }
      let el;
      if (x.kind === 'video') {
        el = make('video');
        el.muted = true;
        el.playsInline = true;
        el.preload = 'auto';
        el.src = url;
      } else {
        el = new Image();
        el.decoding = 'async';
        el.src = url;
        if (el.decode) el.decode().catch(() => {});
      }
      pre.set(url, { el, kind: x.kind, t });
    });
    // Сверх меры — освободить: сначала то, что сейчас не нужно, потом самое давнее
    for (const kind of ['video', 'image']) {
      const mine = [...pre.entries()].filter(([, p]) => p.kind === kind)
        .sort((a, b) => Number(want.has(a[0])) - Number(want.has(b[0])) || a[1].t - b[1].t);
      while (mine.length > PRE_MAX[kind]) preDrop(mine.shift()[0]);
    }
  }
  function adoptPre(layer) {
    layer.querySelectorAll('video').forEach((nv) => {
      if (!nv.autoplay || nv.srcObject || !nv.src) return;
      const p = pre.get(nv.src);
      if (!p || p.kind !== 'video') return;
      pre.delete(nv.src);
      const v = p.el;
      v.className = nv.className;
      v.style.cssText = nv.style.cssText;
      v.loop = nv.loop;
      v.muted = nv.muted;
      v.autoplay = true;
      setCut(v, nv._cut);
      nv.replaceWith(v);
      nv.removeAttribute('src');
      nv.load();
      v.play().catch(() => {});
    });
  }

  /* ----- Видео вместе на всех экранах -----
     Экран включили или переключили посреди видео (сцена, «Сцена» по макросу, новое окно вывода): его видео не начинается
     с начала, а встаёт туда же, где это видео идёт сейчас — в этом окне или в другом (main.js: video:clock).
     Только при таком «подключении» (tr.catchUp), а не при показе слайда — новый показ видео идёт с начала, как и раньше */
  /* Образец времени видео — окно зала, а без него «Предпросмотр» окна оператора (setMaster(prevStage)): оттуда звук
     и проигрыватель. masterEl — где в этом окне лежат образцы (null — всё окно). Остальные копии видео — «ведомые» */
  let masterEl = null;
  const setMaster = (el) => { masterEl = el || null; };
  const inMaster = (v) => !masterEl || masterEl.contains(v);
  const followable = (v) => v.src && !v.srcObject && v.autoplay && !v.closest('.gone, [data-ch2]'); // второй показ (show2.js) идёт сам по себе
  const videosOf = (src) => { const want = absUrl(src); return [...document.querySelectorAll('video')].filter((v) => v.src === want && followable(v)); };
  // Сколько длится перемотка этого файла (тяжёлое видео перематывается до секунды-двух) — встаём с упреждением
  const seekLag = new Map(); // src → секунды
  const lagOf = (v) => seekLag.get(v.src) || 0.25;
  function seekAhead(v, t, playing) {
    const d = v.duration > 0 ? v.duration : 0;
    let to = t + (playing ? lagOf(v) : 0);
    if (d) to = v.loop ? to % d : Math.min(to, d);
    const t0 = performance.now();
    v.addEventListener('seeked', () => {
      const ms = performance.now() - t0;
      const old = seekLag.get(v.src);
      const now = Math.max(0.03, Math.min(3, ms / 1000));
      seekLag.set(v.src, old ? old * 0.5 + now * 0.5 : now);
    }, { once: true });
    try { v.currentTime = to; } catch { /* ещё не готово */ }
  }
  function videoAt(src, onlyMaster) {
    const want = absUrl(src);
    for (const v of document.querySelectorAll('video')) {
      if (v._catch || v.srcObject || v.src !== want || v.readyState < 1 || !(v.currentTime > 0)) continue;
      if (v.closest('.gone') || (onlyMaster && !inMaster(v))) continue;
      return { t: v.currentTime, paused: v.paused, at: Date.now() };
    }
    return null;
  }
  const expected = (r, now) => r.t + (r.paused ? 0 : (now - r.at) / 1000);
  function seekTo(v, r) {
    const go = () => { try { seekAhead(v, expected(r, Date.now()), !r.paused); if (r.paused) v.pause(); } catch { /* идёт с начала */ } };
    if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
  }
  // Экран подключился посреди показа (tr.catchUp): сразу встать на место образца, дальше доведёт followTick
  function catchUp(root) {
    const vids = root.tagName === 'VIDEO' ? [root] : [...root.querySelectorAll('video')];
    vids.forEach((v) => {
      if (v.srcObject || !v.src || !v.autoplay) return;
      v._catch = true; // пока догоняет — другим не образец
      const local = videoAt(v.src, true) || videoAt(v.src);
      const done = () => { v._catch = false; followNow(); };
      if (local) { seekTo(v, local); done(); return; }
      if (typeof window === 'undefined' || !window.api || !window.api.videoClock) { done(); return; }
      window.api.videoClock(v.src).then((r) => { if (r && v.isConnected) seekTo(v, r); }).catch(() => {}).finally(done);
    });
  }
  const vTimes = (srcs) => {
    const out = {};
    (Array.isArray(srcs) ? srcs : []).forEach((src) => { const r = videoAt(src, true); if (r) out[src] = r; });
    return out;
  };

  /* Постоянная подстройка ведомых к образцу (main.js: video:clock, mode 'follow'): пауза и пуск как у образца,
     малая разница — скоростью (до ±50 %, полсекунды догоняется за секунду), больше 0,4 с — перемоткой с упреждением */
  let fT = 0;
  let fBusy = false;
  const fNext = (ms) => { clearTimeout(fT); fT = setTimeout(followTick, ms); };
  const followNow = () => { if (typeof window !== 'undefined' && window.api && window.api.videoClock) fNext(0); };
  function relax(v) { if (v.playbackRate !== 1) v.playbackRate = 1; }
  async function followTick() {
    if (fBusy) return fNext(100);
    const vids = [...document.querySelectorAll('video')].filter(followable);
    if (!vids.length) return fNext(1000);
    fBusy = true;
    let r = null;
    try { r = await window.api.videoClock([...new Set(vids.map((v) => v.src))], 'follow'); } catch { r = null; } finally { fBusy = false; }
    let map = r && r.map;
    let followers = vids;
    if (r && r.self) { // образец — в этом окне: ведомые — всё, что вне него
      followers = masterEl ? vids.filter((v) => !inMaster(v)) : [];
      map = followers.length ? vTimes([...new Set(followers.map((v) => v.src))]) : null;
    }
    if (!map) { vids.forEach(relax); return fNext(1500); }
    let fast = false;
    const now = Date.now();
    for (const v of followers) {
      const ref = map[v.src];
      if (!ref || !v.isConnected || v.readyState < 1) { relax(v); continue; }
      if (v.seeking) { fast = true; continue; }
      const d = v.duration > 0 ? v.duration : 0;
      let exp = expected(ref, now);
      const k = cutOf(v);
      if (d) exp = !v.loop ? Math.min(exp, k.b) : exp > k.b && k.d ? k.a + ((exp - k.a) % k.d) : exp;
      if (ref.paused) {
        relax(v);
        if (!v.paused) v.pause();
        if (Math.abs(exp - v.currentTime) > 0.05) seekAhead(v, exp, false);
        continue;
      }
      if (v._cutEnd && exp > k.b - 0.6) { relax(v); continue; } // доиграло до своего конца, образец — вот-вот
      if (v.paused && !v.ended) { v.play().catch(() => {}); fast = true; }
      let diff = exp - v.currentTime;
      if (v.loop && k.d) diff = ((diff % k.d) + k.d * 1.5) % k.d - k.d / 2; // по кругу: ближайший путь через конец
      if (Math.abs(diff) > 0.4) { relax(v); seekAhead(v, exp, true); fast = true; }
      else if (Math.abs(diff) > 0.025) { v.playbackRate = 1 + Math.max(-0.5, Math.min(0.5, diff * 1.6)); fast = true; }
      else relax(v);
    }
    fNext(fast ? 120 : 600);
  }
  if (typeof window !== 'undefined' && window.api && window.api.videoClock) fNext(1000);

  // layerId — в какой слой; без него — как раньше, одна картинка на всю сцену (редактор, окошки источников)
  // Облегчённая сцена (stage._lite): её не видно (запасной «Предпросмотр» оператора под экраном «Основной») —
  // текст не подгоняется, беззвучные видео шаблонов и видеофоны не грузятся. Видеофайл слайда и звук — как обычно
  let liteBuild = false;
  // То же фото, видео или источник, изменился только размер — меняем на месте: видео не начинается сначала (mediafit.js)
  const fitSig = (c) => { const { fit, ...x } = c; return JSON.stringify(x); };
  function refitSame(box, content) {
    if (!['image', 'video', 'live'].includes(content.type)) return false;
    const cur = layers(box).filter((n) => !n.classList.contains('gone') && !n.classList.contains('leaving') && !n.classList.contains('ghost')).pop();
    if (!cur || !cur._refit || cur._fitOf !== fitSig(content)) return false;
    if (cur._fit === fitCss(content.fit)) return false; // ничего не изменилось — обычный показ (видео сначала)
    cur._refit(content.fit);
    cur._fit = fitCss(content.fit);
    return true;
  }

  function show(stage, content, tr, layerId) {
    tr = tr || { type: 'none', ms: 0 };
    const box = layerId ? slotOf(stage, layerId) : stage;
    // Та же карта ещё на экране: другая компоновка, точка или маршрут — плавно, без новой картинки (mapview.js)
    if (content.type === 'map' && typeof MapView !== 'undefined') {
      const cur = layers(box).filter((n) => !n.classList.contains('gone') && !n.classList.contains('leaving')).pop();
      if (cur && MapView.update(cur, content)) return;
    }
    if (tr.type === 'none' && refitSame(box, content)) return;
    liteBuild = !!stage._lite;
    let layer;
    try { layer = build(content); } finally { liteBuild = false; }
    if (layer._refit) { layer._fitOf = fitSig(content); layer._fit = fitCss(content.fit); }
    if (stage._lite) layer._lite = true;
    // В слое чёрный фон темы — прозрачный: под текстом видны медиа и источники (пустой экран и так чёрный)
    if (layerId && layer.style.backgroundColor === 'rgb(0, 0, 0)') layer.style.background = 'transparent';
    const old = layers(box);
    const ink = box.querySelector(':scope > svg.ink');
    box.insertBefore(layer, ink); // рисунок всегда сверху
    if (stage._under || (stage._ink && stage._ink.some(isUnder))) reUnder(stage); // маркер под текст нового слоя
    if (!layerId && stage._view) viewOn(stage, layer, 0);
    const ms = tr.type === 'none' ? 0 : Math.max(0, Number(tr.ms) || 0);
    const d = TRD[tr.type] || TRD.fade;
    // Что сейчас на экране: последний слой, который не уходит (уходящие при быстрых щелчках лежат выше нового)
    const prev = old.filter((n) => !n.classList.contains('gone') && !n.classList.contains('leaving') && !n.classList.contains('ghost')).pop();
    // Тот же шаблон темы, что был (следующий куплет): фон, фигуры и видео шаблона остаются, меняется только текст.
    // Простая тема с тем же фоном (plain) — так же: меняется только текст
    const same = !!(prev && layer._tpl && prev._tpl === layer._tpl);
    const plain = !!(prev && !same && layer._bg && prev._bg === layer._bg && layer.classList.contains('text') && prev.classList.contains('text'));
    // Переход всего слайда (через чёрное, наезд, толчок, переворот): старый слой нужен целиком — видео фона не переносим, а догоняем
    const textSwap = (same || plain) && !(ms && d.whole);
    if (same || plain) {
      layer.querySelectorAll('video').forEach((nv) => {
        const ob = nv.closest('.ob');
        const sel = ob ? `:scope > .ob[data-oid="${ob.dataset.oid}"] > video` : plain ? ':scope > video.bgm' : ':scope > .tbg > video';
        const ov = prev.querySelector(sel);
        if (!ov || ov.src !== nv.src) return;
        if (textSwap) {
          ov.className = nv.className;
          ov.style.cssText = nv.style.cssText;
          nv.replaceWith(ov);
          // Лишнее видео того же файла — сразу в ноль: не грузится и не держит декодер (раньше копилось на каждом слайде)
          nv.removeAttribute('src');
          nv.load();
        } else syncVideo(nv, ov);
      });
    }
    adoptPre(layer); // видео, загруженное заранее (preload), — вместо нового: стартует без ожидания
    if (tr.catchUp) catchUp(layer); // экран подключился посреди показа — видео туда же, где идёт на других экранах
    fitLayer(layer);
    // Подогнали сейчас — ResizeObserver при первом срабатывании не подгоняет второй раз
    if (!layer._lite && layer.clientHeight) { layer._fitH = layer.clientHeight; layer._fitW = layer.clientWidth; }
    if (layerId) applyVolume(stage);
    if (!content.edit) startBuilds(layer, same);
    // Старые слои убирает переход, который подхватил их последним (быстрые щелчки: слой не пропадает посреди наплыва)
    const tok = {};
    old.forEach((n) => { n._by = tok; });
    let fin = false;
    const done = () => { if (fin) return; fin = true; old.forEach((n) => { if (n._by === tok) dispose(n); }); };
    old.forEach((n) => fadeOutSound(n, ms)); // видео того же шаблона уже перенесено в новый слой и не гаснет
    // content.edit — редактор тем: без анимаций исчезновения при каждой правке
    const fresh = old.filter((n) => !n.classList.contains('leaving') && !n.classList.contains('ghost') && !n.classList.contains('gone'));
    if (!content.edit) fresh.forEach((n) => playOut(n, same));
    const outMs = content.edit ? 0 : old.reduce((t, n) => Math.max(t, outTime(n, same)), 0);
    if (textSwap) {
      // Старые слои — только текст (без фона) и поверх нового: уходящий текст виден, пока гаснет, а не пропадает под новым фоном
      fresh.forEach((n) => n.classList.add(same ? 'leaving' : 'ghost'));
      const top = old.find((n) => !n.classList.contains('gone'));
      if (top) box.insertBefore(layer, top);
      if (ms) animText(layer, fresh, d, ms, same);
      if (!ms && !outMs) return done();
      setTimeout(done, Math.max(ms, outMs));
      return;
    }
    if (!ms && !outMs) return done();
    if (!ms) { setTimeout(done, outMs); return; }
    const anim = animSwap(layer, old.filter((n) => !n.classList.contains('gone')), tr, ms);
    if (outMs > ms) { setTimeout(done, outMs); return; }
    anim.onfinish = done;
    anim.oncancel = done;
    setTimeout(done, ms + 250); // окно не рисуется (свёрнуто) — анимация стоит, а старые слои всё равно уходят
  }

  // layerId — очистить только этот слой; без него — всё
  const exitFrames = (d) => d.out || [...d.in].reverse().map((f) => (f.offset != null ? { ...f, offset: 1 - f.offset } : f));
  function clear(stage, tr, layerId) {
    const ms = !tr || tr.type === 'none' ? 0 : Math.max(0, Number(tr.ms) || 0);
    const boxes = layerId ? [stage.querySelector(`:scope > .slot[data-layer="${layerId}"]`)].filter(Boolean)
      : [stage, ...stage.querySelectorAll(':scope > .slot')];
    boxes.flatMap(layers).forEach((n) => {
      if (ms && n.classList.contains('gone')) return; // уже уходит своим переходом (слой очищен отдельно)
      // Объекты шаблона с анимацией исчезновения — сначала она, потом слой уходит
      const out = n.classList.contains('leaving') || n.classList.contains('gone') ? 0 : outTime(n);
      n.classList.add('gone');
      fadeOutSound(n, out || ms);
      if (out) { playOut(n); setTimeout(() => dispose(n), out); return; }
      if (!ms) return dispose(n);
      // tr.exit — свой переход исчезания (медиапул: «Переходы медиапула»): кадры ухода эффекта, а нет их — вход наоборот
      const d = tr.exit && TRD[tr.type];
      const a = d ? n.animate(exitFrames(d), { duration: ms, easing: d.ease || 'ease-in', fill: 'forwards' })
        : n.animate([{ opacity: opNow(n) }, { opacity: 0 }], { duration: ms, fill: 'forwards' }); // от текущей яркости: посреди наплыва не вспыхивает
      a.onfinish = () => dispose(n);
    });
  }

  function refit(stage) {
    stage.querySelectorAll('.layer.text, .layer.custom, .layer.themed').forEach(fitLayer);
    if (stage._ink) setInk(stage, stage._ink);
    else if (stage._under) reUnder(stage);
  }

  /* ----- Свои шрифты (файлы в userData\fonts, main.js): @font-face в каждом окне ----- */
  const fontCss = document.createElement('style');
  document.head.append(fontCss);
  let userFonts = [];
  function useFonts(list) {
    userFonts = Array.isArray(list) ? list : [];
    FIT.clear();
    fontCss.textContent = userFonts.map((f) => `@font-face { font-family: "${String(f.family).replace(/["\\]/g, '')}"; src: url("${f.url}"); font-weight: ${Number(f.weight) || 400}; font-style: ${f.italic ? 'italic' : 'normal'}; font-display: block; }`).join('\n');
  }
  // Шрифт догрузился — текст подогнать заново
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => FIT.clear() || document.querySelectorAll('.layer.text, .layer.custom, .layer.themed').forEach(fitLayer));
  if (typeof window !== 'undefined' && window.api && window.api.fontsUser) {
    window.api.fontsUser().then(useFonts).catch(() => {});
    if (window.api.onFonts) window.api.onFonts(useFonts);
  }
  const fontsList = () => userFonts;

  /* ----- Рисунок поверх слайда -----
     Фигура: { t: 'pen'|'mk'|'hl'|'line'|'arrow'|'rect'|'ellipse', c: цвет, w: толщина (доля высоты), p: [[x, y], …] (доли 0…1) }
     'mk' — маркер: широкая полупрозрачная полоса поверх текста (w — сразу ширина полосы); 'hl' — старый маркер;
     'mt' — маркер по тексту: { t: 'mt', c, l: [[x0, x1, y, h], …] } — полоса на каждую строку (доли экрана) */

  const SVGNS = 'http://www.w3.org/2000/svg';

  function shapeNode(s, W, H) {
    if (s.t === 'mt') {
      if (!Array.isArray(s.l) || !s.l.length) return null;
      const g = document.createElementNS(SVGNS, 'g');
      for (const [x0, x1, y, h] of s.l) {
        const p = document.createElementNS(SVGNS, 'path');
        p.setAttribute('d', `M${(x0 * W).toFixed(1)} ${(y * H).toFixed(1)}L${(x1 * W).toFixed(1)} ${(y * H).toFixed(1)}`);
        p.setAttribute('stroke-width', Math.max(1, h * H).toFixed(1));
        g.append(p);
      }
      g.setAttribute('fill', 'none');
      g.setAttribute('stroke', s.c || '#ffe600');
      g.setAttribute('stroke-opacity', String(s.o != null ? s.o : 0.42));
      g.setAttribute('stroke-linecap', 'butt');
      g.dataset.t = 'mt';
      if (s.ms) g.dataset.ms = s.ms;
      return g;
    }
    const pts = (s.p || []).map(([x, y]) => [x * W, y * H]);
    if (!pts.length) return null;
    const sw = Math.max(1, (s.w || 0.006) * H);
    let n;
    const [a, b] = [pts[0], pts[pts.length - 1]];
    if (s.t === 'pen' || s.t === 'hl' || s.t === 'mk') {
      n = document.createElementNS(SVGNS, 'path');
      n.setAttribute('d', pts.length === 1 ? `M${a[0]} ${a[1]}l0.01 0` : 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L'));
    } else if (s.t === 'line' || s.t === 'arrow') {
      n = document.createElementNS(SVGNS, 'g');
      const line = document.createElementNS(SVGNS, 'path');
      let d = `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
      if (s.t === 'arrow') {
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const len = sw * 4;
        const p1 = [b[0] - len * Math.cos(ang - 0.45), b[1] - len * Math.sin(ang - 0.45)];
        const p2 = [b[0] - len * Math.cos(ang + 0.45), b[1] - len * Math.sin(ang + 0.45)];
        d += `M${p1[0]} ${p1[1]}L${b[0]} ${b[1]}L${p2[0]} ${p2[1]}`;
      }
      line.setAttribute('d', d);
      n.append(line);
    } else if (s.t === 'rect') {
      n = document.createElementNS(SVGNS, 'rect');
      n.setAttribute('x', Math.min(a[0], b[0])); n.setAttribute('y', Math.min(a[1], b[1]));
      n.setAttribute('width', Math.abs(b[0] - a[0])); n.setAttribute('height', Math.abs(b[1] - a[1]));
      n.setAttribute('rx', sw);
    } else if (s.t === 'ellipse') {
      n = document.createElementNS(SVGNS, 'ellipse');
      n.setAttribute('cx', (a[0] + b[0]) / 2); n.setAttribute('cy', (a[1] + b[1]) / 2);
      n.setAttribute('rx', Math.abs(b[0] - a[0]) / 2); n.setAttribute('ry', Math.abs(b[1] - a[1]) / 2);
    } else return null;
    n.setAttribute('fill', 'none');
    n.setAttribute('stroke', s.c || '#ff3b30');
    n.setAttribute('stroke-width', s.t === 'hl' ? sw * 3 : sw);
    n.setAttribute('stroke-linecap', s.t === 'hl' || s.t === 'mk' ? 'butt' : 'round');
    n.setAttribute('stroke-linejoin', 'round');
    // s.o — прозрачность из окна «Цвета» (у старых фигур её нет)
    if (s.o != null && s.o < 1) n.setAttribute('stroke-opacity', String(s.o));
    else if (s.t === 'hl') n.setAttribute('stroke-opacity', '0.4');
    else if (s.t === 'mk' && s.o == null) n.setAttribute('stroke-opacity', '0.42');
    n.dataset.t = s.t;
    if (s.ms) n.dataset.ms = s.ms;
    return n;
  }

  // Прорисовка по очереди, как рукой: линия «тянется» от начала к концу (stroke-dashoffset).
  // Скорость — около высоты экрана за 0,8 с; маркер ведётся ровнее и чуть медленнее
  const drawMs = (len, H, marker) => Math.round(Math.min(2200, 220 + (len / H) * (marker ? 950 : 800)));
  // Сколько будет рисоваться фигура (для шкалы времени)
  function inkTime(n, H) {
    if (!n) return 400;
    const marker = ['mk', 'hl', 'mt'].includes(n.dataset.t);
    let t = 0;
    for (const p of n.tagName === 'g' ? [...n.children] : [n]) { let len = 0; try { len = p.getTotalLength(); } catch { len = 0; } if (len > 1) t += drawMs(len, H, marker) + 90; }
    return t || 400;
  }
  // at — когда начинается каждая фигура (мс), если они рисуются одновременно (группы шагов: inksteps.js); нет — по очереди
  function animateInk(nodes, H, at) {
    let delay = 120;
    let end = 0;
    nodes.forEach((n, i) => {
      if (!n) return;
      if (at) {
        delay = 120 + (Number(at[i]) || 0);
        // До своего начала фигуры не видно совсем (и точки от круглого конца линии тоже)
        if (delay > 120) n.animate([{ opacity: 0 }, { opacity: 0 }], { duration: delay });
      }
      const marker = n.dataset.t === 'mk' || n.dataset.t === 'hl' || n.dataset.t === 'mt';
      const own = Number(n.dataset.ms) || 0; // своё время фигуры (шкала быстрой анимации)
      const kids = n.tagName === 'g' ? n.children.length || 1 : 1;
      for (const p of n.tagName === 'g' ? [...n.children] : [n]) {
        let len = 0;
        try { len = p.getTotalLength(); } catch { len = 0; }
        if (!(len > 1)) continue;
        const ms = own ? Math.max(50, own / kids - 90) : drawMs(len, H, marker);
        p.style.strokeDasharray = `${len} ${len}`;
        p.style.strokeDashoffset = String(len);
        const a = p.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }],
          { duration: ms, delay, easing: marker ? 'cubic-bezier(.45,.05,.4,1)' : 'cubic-bezier(.3,.1,.3,1)', fill: 'both' });
        a.finished.then(() => { p.style.strokeDasharray = ''; p.style.strokeDashoffset = ''; a.cancel(); }, () => {});
        delay += ms + 90;
      }
      end = Math.max(end, delay);
    });
    return end || delay; // когда закончится вся прорисовка (мс)
  }

  /* Маркер по тексту ('mt') лежит ПОД буквами: свой svg.ink-u внутри верхнего слоя с текстом — над фоном слоя,
     прямо перед блоком с текстом. Слой сменился (следующий слайд) — show() кладёт его заново в новый слой */
  const isUnder = (s) => !!s && s.t === 'mt';
  function underSpot(stage) {
    const ls = [...stage.querySelectorAll('.layer')].filter((l) => !l.matches('.gone, .leaving, .ghost')
      && !(l.parentNode && l.parentNode.classList.contains('slot') && l.parentNode.style.visibility === 'hidden')
      && [...l.children].some((c) => !c.matches('svg.ink-u') && c.textContent.trim()));
    const L = ls.pop();
    if (!L) return null;
    return { L, at: [...L.children].find((c) => !c.matches('svg.ink-u') && c.textContent.trim()) };
  }
  // nodes — готовые фигуры (уже из shapeNode). Возвращает false, если текста на экране нет (тогда — поверх, как раньше)
  function placeUnder(stage, nodes, W, H) {
    const spot = nodes.length ? underSpot(stage) : null;
    stage.querySelectorAll('svg.ink-u').forEach((u) => { if (!spot || u.parentNode !== spot.L) { const l = u.closest('.layer'); if (!l || !l.matches('.gone, .leaving')) u.remove(); } });
    if (!spot) return false;
    let u = spot.L.querySelector(':scope > svg.ink-u');
    if (!u) {
      u = document.createElementNS(SVGNS, 'svg');
      u.setAttribute('class', 'ink-u');
      u.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible';
    }
    if (u.nextSibling !== spot.at) spot.L.insertBefore(u, spot.at);
    u.setAttribute('viewBox', `0 0 ${W} ${H}`);
    u.replaceChildren(...nodes);
    return true;
  }
  // Окно быстрой анимации: свой рисунок поверх (#inkSvg), а маркер по тексту — под буквами слайда в окне.
  // shapes — только 'mt'; с номера prepFrom — подготовленные (мигают). Возвращает узлы по порядку
  function inkUnder(stage, shapes, prepFrom = Infinity, W = stage.clientWidth || 1920, H = stage.clientHeight || 1080) {
    stage._under = shapes && shapes.length ? { shapes, prepFrom } : null;
    const nodes = (shapes || []).map((s, i) => { const n = shapeNode(s, W, H); if (n && i >= prepFrom) n.classList.add('ink-prep'); return n; });
    placeUnder(stage, nodes.filter(Boolean), W, H);
    return nodes;
  }
  // Слой с текстом сменился — маркер под текст нового слоя (без анимации)
  function reUnder(stage) {
    if (stage._under) { inkUnder(stage, stage._under.shapes, stage._under.prepFrom); return; }
    if (stage._ink && stage._ink.some(isUnder)) setInk(stage, stage._ink);
  }

  // opts.animFrom — фигуры с этого номера появляются анимацией (после «Готово» в окне рисования);
  // opts.at — массив: когда начинается каждая из них, мс (нет — рисуются по очереди).
  // Возвращает длительность прорисовки в мс (0 — без анимации)
  function setInk(stage, shapes, opts) {
    stage._ink = shapes && shapes.length ? shapes : null;
    let svg = stage.querySelector('svg.ink');
    if (!stage._ink) { if (svg) svg.remove(); placeUnder(stage, [], 0, 0); return 0; }
    const W = stage.clientWidth || 1920;
    const H = stage.clientHeight || 1080;
    if (!svg) {
      svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('class', 'ink');
      stage.append(svg);
      if (stage._view) viewOn(stage, svg, 0);
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const nodes = stage._ink.map((s) => shapeNode(s, W, H));
    const under = nodes.filter((n, i) => n && isUnder(stage._ink[i]));
    const ok = placeUnder(stage, under, W, H);
    svg.replaceChildren(...nodes.filter((n) => n && !(ok && under.includes(n))));
    if (opts && Number.isInteger(opts.animFrom)) return animateInk(nodes.slice(opts.animFrom), H, opts.at);
    return 0;
  }

  /* ----- Крупный план (камера): { x, y, z } — центр в долях экрана и увеличение (1 — весь слайд).
     Двигаются все слои и рисунок вместе, плавно за ms. Рисунок хранится в координатах слайда — увеличивается со слайдом. */
  function viewCss(v) {
    if (!v || !(v.z > 1.001)) return '';
    return `translate(${((0.5 - v.x * v.z) * 100).toFixed(3)}%, ${((0.5 - v.y * v.z) * 100).toFixed(3)}%) scale(${v.z.toFixed(4)})`;
  }
  function viewOn(stage, el, ms) {
    el.style.transformOrigin = '0 0';
    el.style.transition = ms > 0 ? `transform ${ms}ms cubic-bezier(.45,0,.25,1)` : 'none';
    el.style.transform = viewCss(stage._view);
  }
  function setView(stage, v, ms) {
    stage._view = v && v.z > 1.001 ? { x: +v.x || 0.5, y: +v.y || 0.5, z: +v.z } : null;
    for (const el of stage.querySelectorAll(':scope > .slot, :scope > .layer, :scope > svg.ink')) viewOn(stage, el, Math.max(0, Number(ms) || 0));
  }

  return { buildsLeft, playIn, inkTime, richInto, richPlain, TRANS, animIn, animOut, animSwap, videoAt, videoTimes: vTimes, videosOf, cutOf, setCut, setMaster, followNow, catchUp, setTimers, setView, viewCss, show, clear, refit, build, fitText, stillFrame, preload, track: (layer) => sizer.observe(layer), setInk, inkUnder, shapeNode, animateInk, liveStream, liveRelease, barsOf, setLayers, applyVolume, layerPlay, pickTpl, bibleRoles, textLabels, buildNext, htmlPx, useFonts, fontsList, family, LIVE, FONTS, FONT_NAMES };
})();
