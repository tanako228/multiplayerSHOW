/* ---------- Диаграммы: данные → рисунок ----------
   Общий файл сцены (scene.js: buildChart), редактора (themeeditor.js) и импорта PPTX (pptx.js).
   Модель (объект kind 'chart', поле chart):
     { type: col|bar|line|area|pie|donut|scatter|radar, stack: ''|stack|100, cats: [подпись], series: [{ name, vals: [число|null], xs?: [x — точечная], sz?: [размер пузырька], color, colors?: { i: цвет }, as?: 'line' }],
       title, legend: ''|b|t|l|r, labels: '' | val | pct, grid, vAxis, cAxis — показывать, min, max — null = сами, gap — зазор (доля столбца), over — наложение рядов 0…1,
       hole — дырка кольца 0…1, angle — начало круга, ink — цвет подписей, lblInk — цвет чисел внутри столбцов и долей, gridInk, size, titleSize — % высоты экрана, font, lw — толщина линии, wash — заливка радара, dots — точки на линиях }
   draw(модель, w, h) → [{ t: rect|path|oval|text, … }]; w и h — в «процентах высоты экрана» */
(function (root, make) { if (typeof module !== 'undefined' && module.exports) module.exports = make(); else root.Chart = make(); })(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const COLORS = ['#2f7f9e', '#e97132', '#3f9142', '#0f9ed5', '#a02b93', '#d9a404', '#c0504d', '#7f6fb5'];
  const TYPES = [['col', 'Столбцы'], ['bar', 'Полосы'], ['line', 'Линии'], ['area', 'Области'], ['pie', 'Круговая'], ['donut', 'Кольцо'], ['scatter', 'Точки'], ['radar', 'Радар']];
  const DEF = { type: 'col', stack: '', cats: [], series: [], title: '', legend: 'b', labels: '', grid: true, vAxis: true, cAxis: true, min: null, max: null, gap: 1, over: 0, hole: 0.6, angle: 0, ink: '#ffffff', gridInk: '#8a9aa3', size: 2.6, titleSize: 4, font: '', lw: 0.5, dots: true };
  const SAMPLE = { ...DEF, title: 'Диаграмма', cats: ['Янв', 'Фев', 'Мар', 'Апр'], series: [{ name: 'Ряд 1', vals: [12, 18, 15, 24], color: COLORS[0] }, { name: 'Ряд 2', vals: [8, 11, 17, 14], color: COLORS[1] }] };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const colorOf = (i) => COLORS[i % COLORS.length];
  const fmt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
  const isNum = (v) => v != null && v !== '' && Number.isFinite(Number(v));
  const round = (m) => m.type === 'pie' || m.type === 'donut';

  // «Круглые» деления шкалы
  function scale(lo, hi, m) {
    const raw = (hi - lo || 1) / 7, p = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((k) => k * p).find((k) => k >= raw * 0.999);
    const top = isNum(m.max) ? Number(m.max) : hi > 0 ? Math.ceil((hi * 1.05) / step) * step : 0;
    const low = isNum(m.min) ? Number(m.min) : lo < 0 ? Math.floor((lo * 1.05) / step) * step : 0;
    const st = { low, top: top > low ? top : low + step, step, ticks: [] };
    for (let i = 0; i < 60; i++) { const v = low + step * i; if (v > st.top + step * 1e-6) break; st.ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v); }
    return st;
  }

  function draw(model, w, h) {
    const m = { ...DEF, ...model };
    const out = [];
    const num = (v) => (isNum(v) ? Number(v) : null);
    const series = (m.series || []).map((s, i) => ({ ...s, vals: (s.vals || []).map(num), color: s.color || colorOf(i) }));
    const fs = m.size, lh = fs * 1.5, tw = (t, s = fs) => String(t).length * s * 0.56;
    const rect = (x, y, rw, rh, f, k) => out.push({ t: 'rect', x, y, w: Math.max(0, rw), h: Math.max(0, rh), f, k });
    const path = (pts, o) => out.push({ t: 'path', pts, ...o });
    const text = (t, x, y, a = 'middle', o = {}) => { if (String(t == null ? '' : t).trim()) out.push({ t: 'text', text: String(t), x, y, a, s: fs, f: m.ink, ...o }); };
    const pad = Math.min(w, h) * 0.03;
    const A = { x: pad, y: pad, w: w - pad * 2, h: h - pad * 2 };
    if (m.title) { text(m.title, w / 2, A.y + m.titleSize * 0.75, 'middle', { s: m.titleSize, b: true }); A.y += m.titleSize * 1.6; A.h -= m.titleSize * 1.6; }
    if (!series.length) return out;
    const cats = m.cats || [];
    const count = Math.max(cats.length, ...series.map((s) => s.vals.length), 1);

    if (m.legend) {
      const items = round(m) ? Array.from({ length: series[0].vals.length }, (_, i) => [cats[i] || '', (series[0].colors || {})[i] || colorOf(i)]) : series.map((s) => [s.name, s.color]);
      const q = fs * 0.7, ws = items.map(([t]) => tw(t) + q * 3.4);
      const mark = (x, y, [t, f]) => { rect(x, y - q / 2, q, q, f); text(t, x + q * 1.6, y, 'start'); };
      if (m.legend === 'b' || m.legend === 't') {
        const rows = [[]]; let x = 0; // длинная легенда — в несколько строк
        items.forEach((it, i) => { if (x && x + ws[i] > A.w) { rows.push([]); x = 0; } rows[rows.length - 1].push(i); x += ws[i]; });
        const y0 = m.legend === 'b' ? A.y + A.h - lh * rows.length : A.y;
        rows.forEach((r, k) => { let at = A.x + Math.max(0, (A.w - r.reduce((n, i) => n + ws[i], 0)) / 2); for (const i of r) { mark(at, y0 + lh * (k + 0.5), items[i]); at += ws[i]; } });
        A.h -= lh * rows.length + pad / 2; if (m.legend === 't') A.y += lh * rows.length + pad / 2;
      } else {
        const lw = Math.min(Math.max(...ws), A.w * 0.4), x = m.legend === 'l' ? A.x : A.x + A.w - lw, y0 = A.y + (A.h - lh * items.length) / 2;
        items.forEach((it, i) => mark(x, y0 + lh * (i + 0.5), it));
        A.w -= lw + pad; if (m.legend === 'l') A.x += lw + pad;
      }
    }

    if (round(m)) {
      const s = series[0], sum = s.vals.reduce((n, v) => n + Math.abs(v || 0), 0) || 1, R = Math.min(A.w, A.h) / 2, cx = A.x + A.w / 2, cy = A.y + A.h / 2, r0 = m.type === 'donut' ? R * clamp(m.hole, 0.1, 0.9) : 0;
      let a = (m.angle - 90) * (Math.PI / 180);
      const ring = (r, a0, a1) => { const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * 24)); return Array.from({ length: n + 1 }, (_, i) => { const q = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(q) * r, cy + Math.sin(q) * r]; }); };
      s.vals.forEach((v, i) => {
        const da = (Math.abs(v || 0) / sum) * Math.PI * 2;
        if (!da) return;
        path([...(r0 ? [] : da > 6.28 ? [] : [[cx, cy]]), ...ring(R, a, a + da), ...(r0 ? ring(r0, a + da, a) : [])], { z: true, f: (s.colors || {})[i] || colorOf(i), s: da > 6.28 ? '' : '#ffffff', w: 0.15, k: i });
        if (m.labels) { const q = a + da / 2, r = r0 ? (R + r0) / 2 : R * 0.65; text(m.labels === 'pct' ? Math.round((Math.abs(v) / sum) * 100) + '%' : fmt(v), cx + Math.cos(q) * r, cy + Math.sin(q) * r, 'middle', { f: m.lblInk || '#ffffff' }); }
        a += da;
      });
      return out;
    }

    const pile = m.stack === 'stack' || m.stack === '100', share = m.stack === '100';
    const tot = (i) => series.reduce((n, s) => n + Math.abs(s.vals[i] || 0), 0) || 1;
    const val = (s, i) => (s.vals[i] == null ? null : share ? (s.vals[i] / tot(i)) * 100 : s.vals[i]);
    let hi = 0, lo = 0;
    if (pile && m.type !== 'scatter' && m.type !== 'radar') for (let i = 0; i < count; i++) { let u = 0, d = 0; for (const s of series) { const v = val(s, i) || 0; if (v > 0) u += v; else d += v; } hi = Math.max(hi, u); lo = Math.min(lo, d); } else for (const s of series) for (const v of s.vals) { hi = Math.max(hi, v || 0); lo = Math.min(lo, v || 0); }
    const S = scale(lo, hi, share ? { min: lo < 0 ? -100 : 0, max: 100 } : m);
    const tick = (v) => fmt(v) + (share ? '%' : '');

    if (m.type === 'radar') {
      const R = Math.min(A.w, A.h) / 2 - lh, cx = A.x + A.w / 2, cy = A.y + A.h / 2;
      const P = (i, v) => { const q = (i / count) * Math.PI * 2 - Math.PI / 2, r = (R * (v - S.low)) / (S.top - S.low); return [cx + Math.cos(q) * r, cy + Math.sin(q) * r]; };
      if (m.grid) for (const t of S.ticks) if (t > S.low) path(Array.from({ length: count }, (_, i) => P(i, t)), { z: true, s: m.gridInk, w: 0.12, op: 0.5 });
      for (let i = 0; i < count; i++) { const e = P(i, S.top); path([[cx, cy], e], { s: m.gridInk, w: 0.12, op: 0.5 }); text(cats[i], cx + (e[0] - cx) * 1.06, cy + (e[1] - cy) * 1.06 + (e[1] > cy + 1 ? fs * 0.5 : e[1] < cy - 1 ? -fs * 0.5 : 0), e[0] > cx + 1 ? 'start' : e[0] < cx - 1 ? 'end' : 'middle'); }
      if (m.vAxis) for (const t of S.ticks) text(tick(t), cx - 0.6, P(0, t)[1], 'end');
      series.forEach((s, k) => { const l = s.vals.map((v, i) => P(i, v || 0)); path(l, { z: true, s: s.color, w: m.lw, f: m.wash ? s.color : '', fo: 0.35, k }); if (m.dots) for (const p of l) out.push({ t: 'oval', x: p[0], y: p[1], r: m.lw * 1.3, f: s.color, k }); });
      return out;
    }

    const flat = m.type === 'bar';
    const dots = m.type === 'scatter';
    let X = null;
    if (dots) { const xs = series.flatMap((s) => (s.xs && s.xs.length ? s.xs : s.vals.map((_, i) => i + 1)).map(Number).filter(Number.isFinite)); X = scale(Math.min(0, ...xs), Math.max(0, ...xs), {}); }
    const vw = Math.max(...S.ticks.map((v) => tw(tick(v)))) + pad / 2, cw = Math.min(A.w * 0.35, Math.max(0, ...cats.map((c) => tw(c))) + pad / 2);
    if (m.vAxis) { if (flat) A.h -= lh; else { A.x += vw; A.w -= vw; } }
    if (m.cAxis) { if (flat) { A.x += cw; A.w -= cw; } else A.h -= lh; }
    const V = (v) => (flat ? A.x + ((v - S.low) / (S.top - S.low)) * A.w : A.y + A.h - ((v - S.low) / (S.top - S.low)) * A.h);
    for (const t of S.ticks) {
      const q = V(t);
      if (m.grid) path(flat ? [[q, A.y], [q, A.y + A.h]] : [[A.x, q], [A.x + A.w, q]], { s: m.gridInk, w: 0.12, op: 0.6 });
      if (m.vAxis) { if (flat) text(tick(t), q, A.y + A.h + lh / 2); else text(tick(t), A.x - pad / 2, q, 'end'); }
    }
    const slot = (flat ? A.h : A.w) / count;
    const pos = (i) => (flat && m.rev !== false ? count - 1 - i : i); // у полос первая категория — внизу, как в PowerPoint
    if (dots) {
      const PX = (v) => A.x + ((v - X.low) / (X.top - X.low)) * A.w;
      const top = Math.max(0, ...series.flatMap((s) => (s.sz || []).map(Number).filter(Number.isFinite)));
      const big = (v) => (top && Number(v) > 0 ? (Math.min(A.w, A.h) / 8) * Math.sqrt(Number(v) / top) : 0); // пузырьки: площадь — по числу
      if (m.cAxis) for (const t of X.ticks) text(fmt(t), PX(t), A.y + A.h + lh / 2);
      series.forEach((s, k) => s.vals.forEach((v, i) => { if (v == null) return; const x = s.xs && s.xs.length ? Number(s.xs[i]) : i + 1; if (!Number.isFinite(x)) return; out.push({ t: 'oval', x: PX(x), y: V(v), r: s.sz ? big(s.sz[i]) : Math.max(0.6, m.lw * 1.6), f: s.color, k }); if (m.labels) text(fmt(v), PX(x), V(v) - fs); }));
      return out;
    }
    if (m.cAxis) {
      // Подписи не влезают рядом — через одну, две…
      const every = flat ? 1 : Math.max(1, Math.ceil(Math.max(0, ...cats.map((c) => tw(c))) / Math.max(0.1, slot)));
      cats.forEach((c, i) => { if (flat) text(c, A.x - pad / 2, A.y + (pos(i) + 0.5) * slot, 'end'); else if (i % every === 0) text(c, m.type === 'area' && count > 1 ? A.x + (i / (count - 1)) * A.w : A.x + (i + 0.5) * slot, A.y + A.h + lh / 2); });
    }
    const base = {};
    if (m.type === 'area') {
      const late = []; // числа — поверх всех областей
      series.forEach((s, k) => {
        const px = (i) => A.x + (count > 1 ? (i / (count - 1)) * A.w : 0);
        const from = s.vals.map((_, i) => (pile ? base[i] || 0 : clamp(0, S.low, S.top)));
        const up = s.vals.map((_, i) => [px(i), V((val(s, i) || 0) + (pile ? from[i] : 0))]);
        if (pile) s.vals.forEach((_, i) => { base[i] = from[i] + (val(s, i) || 0); });
        path([...up, ...from.map((v, i) => [px(i), V(v)]).reverse()], { z: true, f: s.color, k });
        if (m.labels) late.push(() => s.vals.forEach((v, i) => { if (v != null) text(fmt(v), clamp(px(i), A.x + fs, A.x + A.w - fs), (up[i][1] + V(from[i])) / 2, 'middle', { f: m.lblInk || '#ffffff' }); }));
      });
      late.forEach((f) => f());
      return out;
    }
    const bars = series.map((s, k) => ({ s, k })).filter(({ s }) => m.type !== 'line' && s.as !== 'line');
    const packs = pile ? 1 : bars.length, over = packs > 1 ? m.over : 0;
    const bw = bars.length ? slot / (packs - (packs - 1) * over + Math.max(0, m.gap)) : 0;
    bars.forEach(({ s, k }, n) => s.vals.forEach((v0, i) => {
      const v = val(s, i);
      if (v == null) return;
      const key = (v < 0 ? 'n' : 'p') + i, from = pile ? base[key] || 0 : 0;
      if (pile) base[key] = from + v;
      const p0 = V(clamp(from, S.low, S.top)), p1 = V(clamp(from + v, S.low, S.top));
      const t = pos(i) * slot + (slot - bw * (packs - (packs - 1) * over)) / 2 + (packs > 1 ? (flat && m.rev !== false ? packs - 1 - n : n) * bw * (1 - over) : 0);
      const f = (s.colors || {})[i] || s.color;
      if (flat) rect(Math.min(p0, p1), A.y + t, Math.abs(p1 - p0), bw, f, k); else rect(A.x + t, Math.min(p0, p1), bw, Math.abs(p1 - p0), f, k);
      if (!m.labels) return;
      const lb = m.labels === 'pct' && share ? Math.round(Math.abs(v)) + '%' : fmt(v0), mid = (p0 + p1) / 2;
      if (pile) text(lb, flat ? mid : A.x + t + bw / 2, flat ? A.y + t + bw / 2 : mid, 'middle', { f: m.lblInk || '#ffffff' }); else if (flat) text(lb, p1 + (v < 0 ? -fs * 0.4 : fs * 0.4), A.y + t + bw / 2, v < 0 ? 'end' : 'start'); else text(lb, A.x + t + bw / 2, p1 + (v < 0 ? fs * 0.7 : -fs * 0.7));
    }));
    series.forEach((s, k) => {
      if (m.type !== 'line' && s.as !== 'line') return;
      let seg = [];
      const flush = () => { if (seg.length > 1) path(seg, { s: s.color, w: s.lw || m.lw, k }); if (m.dots) for (const p of seg) out.push({ t: 'oval', x: p[0], y: p[1], r: (s.lw || m.lw) * 1.3, f: s.color, k }); seg = []; };
      s.vals.forEach((v0, i) => {
        let v = val(s, i);
        if (v == null) { flush(); return; }
        if (pile) { v += base['l' + i] || 0; base['l' + i] = v; }
        const p = [A.x + (i + 0.5) * slot, V(v)];
        seg.push(p);
        if (m.labels) text(fmt(v0), p[0], p[1] - fs * 0.9);
      });
      flush();
    });
    return out;
  }
  return { draw, TYPES, DEF, SAMPLE, COLORS, colorOf };
});
