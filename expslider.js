/* «Шкала с рисками» — по образцу Exposure slider (SmoothUI, MIT; designbookmark.com/motion#exposure-slider).
   Линейка из рисок по 13 px: её тянут влево (больше) или вправо (меньше), центральная риска — текущее значение
   (цвет акцента, полная высота), соседние ниже и бледнее. Над линейкой — кольцо с дугой и значением.
   Движение — пружина того же образца: жёсткость 300, затухание 30, масса 0,5 (без перелёта); отпустили — встаёт на риску.
   Сверх образца: колёсико, стрелки ← →, Home/End, щелчок по риске.
   ExpSlider.create({ min, max, step, value, fmt(v) → текст, onInput(v), label }) → { el, set(v), get() } */
window.ExpSlider = (() => {
  const W = 13; // ширина одной риски с промежутками, px
  const K = 300, C = 30, M = 0.5;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lerp = (d, xs, ys) => {
    if (d <= xs[0]) return ys[0];
    for (let i = 1; i < xs.length; i++) if (d <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (d - xs[i - 1]) / (xs[i] - xs[i - 1]);
    return ys[ys.length - 1];
  };

  function create(o) {
    const min = o.min, max = o.max, step = o.step || 1;
    const N = Math.floor((max - min) / step) + 1;
    const idxOf = (v) => Math.max(0, Math.min(N - 1, Math.round((v - min) / step)));
    const valOf = (i) => +(min + i * step).toFixed(6);
    const fmt = o.fmt || ((v) => String(v));

    const el = Object.assign(document.createElement('div'), { className: 'es' });
    const ring = Object.assign(document.createElement('div'), { className: 'es-ring' });
    ring.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="es-bg" cx="50" cy="50" r="46"/><circle class="es-arc" cx="50" cy="50" r="46" pathLength="1"/></svg>';
    const out = Object.assign(document.createElement('output'), { className: 'es-val' });
    ring.append(out);
    const tick = Object.assign(document.createElement('div'), { className: 'es-tick', tabIndex: 0 });
    tick.setAttribute('role', 'slider');
    tick.setAttribute('aria-valuemin', String(min));
    tick.setAttribute('aria-valuemax', String(max));
    if (o.label) tick.setAttribute('aria-label', o.label);
    const drag = Object.assign(document.createElement('div'), { className: 'es-drag' });
    const ul = Object.assign(document.createElement('ul'), { className: 'es-ul' });
    const bars = [];
    for (let i = 0; i < N; i++) {
      const li = document.createElement('li');
      const b = Object.assign(document.createElement('i'), { className: 'es-bar' });
      li.append(b);
      ul.append(li);
      bars.push(b);
    }
    drag.append(ul);
    tick.append(drag);
    el.append(ring, tick);
    const arc = ring.querySelector('.es-arc');

    // x — сдвиг линейки (0 — первая риска в центре, −(N−1)·13 — последняя); s — пружина показа, raw — куда тянут
    let idx = idxOf(o.value != null ? o.value : min);
    let raw = -idx * W;
    const s = { x: raw, v: 0 };
    let raf = 0, last = 0, lastOn = -1;

    function paint() {
      ul.style.transform = `translateX(${s.x.toFixed(2)}px)`;
      const c = -s.x / W;
      const on = Math.round(c);
      for (let i = Math.max(0, Math.floor(c) - 4); i <= Math.min(N - 1, Math.ceil(c) + 4); i++) {
        const d = Math.abs(i - c);
        const b = bars[i];
        b.style.opacity = lerp(d, [0, 1, 3], [1, 0.6, 0.3]).toFixed(3);
        b.style.clipPath = `inset(${lerp(d, [0, 1, 2], [0, 30, 50]).toFixed(1)}% 0 0 0)`;
        b.classList.toggle('on', d < 0.5);
      }
      // риски, уехавшие из окрестности, — в покой (бледные, короткие)
      if (lastOn >= 0 && Math.abs(lastOn - on) > 0) {
        for (let i = Math.max(0, lastOn - 6); i <= Math.min(N - 1, lastOn + 6); i++) {
          if (Math.abs(i - c) <= 4.5) continue;
          bars[i].style.opacity = '0.3'; bars[i].style.clipPath = 'inset(50% 0 0 0)'; bars[i].classList.remove('on');
        }
      }
      lastOn = on;
    }
    function paintValue() {
      const v = valOf(idx);
      out.textContent = fmt(v);
      const p = N > 1 ? idx / (N - 1) : 0;
      arc.style.strokeDasharray = p > 0 ? `${p} ${1 - p}` : '0 1';
      tick.setAttribute('aria-valuenow', String(v));
      tick.setAttribute('aria-valuetext', out.textContent);
    }
    function frame(now) {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      for (let k = 0; k < 4; k++) {
        const h = dt / 4;
        const a = (-K * (s.x - raw) - C * s.v) / M;
        s.v += a * h;
        s.x += s.v * h;
      }
      if (Math.abs(s.x - raw) < 0.05 && Math.abs(s.v) < 0.5) { s.x = raw; s.v = 0; }
      paint();
      raf = s.x !== raw || s.v ? requestAnimationFrame(frame) : 0;
    }
    function go() {
      if (reduce) { s.x = raw; s.v = 0; paint(); return; }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    }
    // Новое значение по сдвигу линейки
    function pick(i, quiet) {
      i = Math.max(0, Math.min(N - 1, i));
      if (i === idx) return;
      idx = i;
      if (!quiet && o.onInput) o.onInput(valOf(idx));
      paintValue();
    }
    function moveTo(i) { pick(i); raw = -idx * W; go(); }

    // Тянуть линейку: влево — больше, вправо — меньше.
    // dStart/dMove/dEnd открыты наружу (sl.drag): линейку можно тянуть и с чужой кнопки (vbpick.js — «Время», «Scale»)
    let start = null;
    const dStart = (px) => { start = { px, x: raw, moved: false }; el.classList.add('grab'); };
    const dMove = (px) => {
      if (!start) return false;
      const dx = px - start.px;
      if (Math.abs(dx) > 3) start.moved = true;
      raw = Math.max(-(N - 1) * W, Math.min(0, start.x + dx));
      pick(Math.round(-raw / W));
      go();
      return start.moved;
    };
    const dEnd = () => {
      if (!start) return false;
      const moved = start.moved;
      start = null;
      el.classList.remove('grab');
      raw = -idx * W; // встать на риску
      go();
      if (o.onEnd) o.onEnd(moved);
      return moved;
    };
    drag.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      tick.focus({ preventScroll: true });
      dStart(e.clientX);
      drag.setPointerCapture(e.pointerId);
    });
    drag.addEventListener('pointermove', (e) => dMove(e.clientX));
    const end = (e) => {
      if (!start) return;
      if (!start.moved) {
        // щелчок по риске — к ней
        const r = tick.getBoundingClientRect();
        const off = Math.round((e.clientX - (r.left + r.width / 2)) / W);
        start = null;
        el.classList.remove('grab');
        moveTo(idx + off);
        if (o.onEnd) o.onEnd(false);
        return;
      }
      dEnd();
    };
    drag.addEventListener('pointerup', end);
    drag.addEventListener('pointercancel', end);
    // Колёсико (вверх/вправо — больше) и клавиши
    tick.addEventListener('wheel', (e) => {
      e.preventDefault();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : -e.deltaY;
      if (d) moveTo(idx + (d > 0 ? 1 : -1));
    }, { passive: false });
    tick.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key];
      if (d) { e.preventDefault(); e.stopPropagation(); moveTo(idx + d); return; }
      if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); moveTo(0); }
      if (e.key === 'End') { e.preventDefault(); e.stopPropagation(); moveTo(N - 1); }
    });

    for (const b of bars) { b.style.opacity = '0.3'; b.style.clipPath = 'inset(50% 0 0 0)'; }
    paint();
    paintValue();
    return {
      el,
      get: () => valOf(idx),
      set(v) { idx = idxOf(v); raw = -idx * W; go(); paintValue(); },
      // как set, но без пружины (шкала только что появилась)
      jump(v) { idx = idxOf(v); raw = s.x = -idx * W; s.v = 0; paint(); paintValue(); },
      drag: { start: dStart, move: dMove, end: dEnd, busy: () => !!start },
      tick,
      refresh: paintValue, // подпись зависит от внешнего (например, «N в ряд») — пересчитать
    };
  }
  return { create };
})();
