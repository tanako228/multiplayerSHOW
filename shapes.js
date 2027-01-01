/* ---------- Фигуры с кривыми, вырезами и внутренними линиями ----------
   Общий файл редактора (themes.js, themeeditor.js) и импорта PPTX (pptx.js, main).
   make(имя, w, h, adj?) → { rings: [контур], lines: [линия] } или null. Точки — доли рамки 0…1.
     rings — замкнутые контуры: контур внутри контура — вырез (evenodd); lines — только обводка, без заливки.
     adj(имя, по умолчанию) — «жёлтые маркеры» PowerPoint, как в файле (доля × 100000 или угол × 60000).
   Имена — как в PowerPoint (prstGeom). LIST — что показывать в меню «Фигура» редактора. */
(function (root, make) { if (typeof module !== 'undefined' && module.exports) module.exports = make(); else root.Shapes = make(); })(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const D = Math.PI / 180;
  // Дуга эллипса: углы в градусах по часовой от «вправо»
  const arc = (cx, cy, rx, ry, a0, a1, n) => { const k = n || Math.max(4, Math.ceil(Math.abs(a1 - a0) / 7)); return Array.from({ length: k + 1 }, (_, i) => { const a = (a0 + ((a1 - a0) * i) / k) * D; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; }); };
  const oval = (cx, cy, rx, ry) => arc(cx, cy, rx, ry, 0, 360, 72).slice(0, -1);
  const bez = (p, a, b, c, n = 14) => Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, u = 1 - t; return [0, 1].map((k) => u * u * u * p[k] + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t * t * t * c[k]); });
  // Видимый угол → угол параметра эллипса
  const ell = (deg, w, h) => { const a = deg * D; const t = Math.atan2(w * Math.sin(a), h * Math.cos(a)) / D; return t + Math.round((deg - t) / 360) * 360; };
  const star = (n, k) => (v, w, h) => { const q = v('adj', k * 50000) / 50000; return Array.from({ length: n * 2 }, (_, i) => { const a = ((i * 180) / n - 90) * D; const r = i % 2 ? q : 1; return [w / 2 + (Math.cos(a) * r * w) / 2, h / 2 + (Math.sin(a) * r * h) / 2]; }); };
  const grid = (W, H, pts) => (v, w, h) => pts.map(([x, y]) => [(x / W) * w, (y / H) * h]);
  const P = (v, n, d) => v(n, d * 100000) / 100000;
  // Углы: r — [лв, пв, пн, лн], round — скруглить, иначе срезать
  function corners(w, h, r, round) {
    const [a, b, c, d] = r;
    const q = (cx, cy, rr, from, cut) => (rr <= 0 ? [cut[0]] : round ? arc(cx, cy, rr, rr, from, from + 90, 10) : cut);
    return [...q(a, a, a, 180, [[0, a], [a, 0]]), ...q(w - b, b, b, 270, [[w - b, 0], [w, b]]), ...q(w - c, h - c, c, 0, [[w, h - c], [w - c, h]]), ...q(d, h - d, d, 90, [[d, h], [0, h - d]])];
  }
  const cr = (names, round) => (v, w, h) => { const ss = Math.min(w, h); return corners(w, h, names.map(([n, d]) => (n ? clamp(P(v, n, d), 0, 0.5) * ss : 0)), round); };
  const A16 = 0.16667;

  const CLOUD = [[6753, 9190, -11429249, 7426832], [5333, 7267, -8646143, 5396714], [4365, 5945, -8748475, 5983381], [4857, 6595, -7859164, 7034504], [5333, 7273, -4722533, 6541615], [6775, 9220, -2776035, 7816140],
    [5785, 7867, 37501, 6842000], [6752, 9215, 1347096, 6910353], [7720, 10543, 3974558, 4542661], [4360, 5918, -16496525, 8804134], [4345, 5945, -14809710, 9151131]];
  function cloud(w, h) {
    let p = [3900, 14370];
    const out = [p];
    for (const [rx, ry, s, sw] of CLOUD) {
      const a = ell(s / 60000, rx, ry), b = ell((s + sw) / 60000, rx, ry);
      const c = [p[0] - Math.cos(a * D) * rx, p[1] - Math.sin(a * D) * ry];
      out.push(...arc(c[0], c[1], rx, ry, a, b, 10).slice(1));
      p = out[out.length - 1];
    }
    return out.map(([x, y]) => [(x / 43200) * w, (y / 43200) * h]);
  }
  // Сноска: хвост из той стороны, куда смотрит острие
  function callout(v, w, h, rad) {
    const tx = w / 2 + P(v, 'adj1', -0.20833) * w, ty = h / 2 + P(v, 'adj2', 0.625) * h;
    const dx = (tx - w / 2) / w, dy = (ty - h / 2) / h;
    const r = rad ? clamp(P(v, 'adj3', A16), 0, 0.5) * Math.min(w, h) : 0;
    const base = corners(w, h, [r, r, r, r], true);
    const lo = (s) => (s ? 7 : 2) / 12, hi = (s) => (s ? 10 : 5) / 12;
    let t, side;
    if (Math.abs(dy) >= Math.abs(dx)) { const s = dx > 0; t = dy > 0 ? [[hi(s) * w, h], [tx, ty], [lo(s) * w, h]] : [[lo(s) * w, 0], [tx, ty], [hi(s) * w, 0]]; side = dy > 0 ? 2 : 0; } else { const s = dy > 0; t = dx > 0 ? [[w, lo(s) * h], [tx, ty], [w, hi(s) * h]] : [[0, hi(s) * h], [tx, ty], [0, lo(s) * h]]; side = dx > 0 ? 1 : 3; }
    const n = base.length / 4; // на каждый угол поровну точек: лв, пв, пн, лн
    const at = Math.round(n * (side + 1));
    return [...base.slice(0, at), ...t, ...base.slice(at)];
  }
  const polar = (v, w, h, d1, d2) => { const a0 = v('adj1', d1) / 60000; let a1 = v('adj2', d2) / 60000; while (a1 <= a0) a1 += 360; return [ell(a0, w, h), ell(a1, w, h)]; };
  const arrowR = (v, w, h) => { const ss = Math.min(w, h), t = (h * (1 - P(v, 'adj1', 0.5))) / 2, a = w - clamp(P(v, 'adj2', 0.5) * ss, 0, w); return [[0, t], [a, t], [a, 0], [w, h / 2], [a, h], [a, h - t], [0, h - t]]; };
  const arrowD = (v, w, h) => arrowR(v, h, w).map(([x, y]) => [y, x]);
  const arrow2 = (v, w, h) => { const ss = Math.min(w, h), t = (h * (1 - P(v, 'adj1', 0.5))) / 2, a = clamp(P(v, 'adj2', 0.5) * ss, 0, w / 2); return [[0, h / 2], [a, 0], [a, t], [w - a, t], [w - a, 0], [w, h / 2], [w - a, h], [w - a, h - t], [a, h - t], [a, h]]; };
  const brace = (v, w, h) => { const ss = Math.min(w, h), r = clamp(P(v, 'adj1', 0.08333) * ss, 0, h / 4), m = P(v, 'adj2', 0.5) * h, x = w / 2; return [...arc(w, r, x, r, 270, 180), ...arc(0, m - r, x, r, 0, 90), ...arc(0, m + r, x, r, 270, 360), ...arc(w, h - r, x, r, 180, 90)]; };
  const bracket = (v, w, h) => { const r = clamp(P(v, 'adj', 0.08333) * Math.min(w, h), 0, h / 2); return [...arc(w, r, w, r, 270, 180), ...arc(w, h - r, w, r, 180, 90)]; };
  const mx = (l, w) => l.map(([x, y]) => [w - x, y]);
  const waveOf = (a, h, w, up) => bez([0, a], [w / 3, a - (a * 10) / 3], [(w * 2) / 3, a + (a * 10) / 3], [w, a]).map(([x, y]) => [x, y + up]);

  // Ответ — контур, или { r: [контуры], l: [линии] }
  const PRST = {
    triangle: (v, w, h) => [[P(v, 'adj', 0.5) * w, 0], [w, h], [0, h]], rtTriangle: (v, w, h) => [[0, 0], [w, h], [0, h]],
    flowChartExtract: grid(2, 2, [[1, 0], [2, 2], [0, 2]]), flowChartMerge: grid(2, 2, [[0, 0], [2, 0], [1, 2]]),
    diamond: grid(2, 2, [[1, 0], [2, 1], [1, 2], [0, 1]]), flowChartDecision: grid(2, 2, [[1, 0], [2, 1], [1, 2], [0, 1]]), flowChartSort: (v, w, h) => ({ r: [[[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]], l: [[[0, h / 2], [w, h / 2]]] }),
    parallelogram: (v, w, h) => { const a = clamp(P(v, 'adj', 0.25) * Math.min(w, h), 0, w); return [[a, 0], [w, 0], [w - a, h], [0, h]]; }, flowChartInputOutput: grid(5, 5, [[1, 0], [5, 0], [4, 5], [0, 5]]),
    trapezoid: (v, w, h) => { const a = clamp(P(v, 'adj', 0.25) * Math.min(w, h), 0, w / 2); return [[a, 0], [w - a, 0], [w, h], [0, h]]; }, flowChartManualOperation: grid(5, 5, [[0, 0], [5, 0], [4, 5], [1, 5]]), flowChartManualInput: grid(5, 5, [[0, 1], [5, 0], [5, 5], [0, 5]]),
    pentagon: grid(1000, 1000, [[500, 0], [1000, 382], [809, 1000], [191, 1000], [0, 382]]), flowChartOffpageConnector: grid(10, 10, [[0, 0], [10, 0], [10, 8], [5, 10], [0, 8]]),
    hexagon: (v, w, h) => { const a = clamp(P(v, 'adj', 0.25) * Math.min(w, h), 0, w / 2); return [[a, 0], [w - a, 0], [w, h / 2], [w - a, h], [a, h], [0, h / 2]]; }, flowChartPreparation: grid(10, 10, [[2, 0], [8, 0], [10, 5], [8, 10], [2, 10], [0, 5]]),
    heptagon: grid(1000, 1000, [[500, 0], [901, 198], [1000, 643], [723, 1000], [277, 1000], [0, 643], [99, 198]]), octagon: cr([['adj', 0.29289], ['adj', 0.29289], ['adj', 0.29289], ['adj', 0.29289]], false),
    decagon: (v, w, h) => arc(w / 2, h / 2, w / 2, h / 2, 0, 324, 9), dodecagon: (v, w, h) => arc(w / 2, h / 2, w / 2, h / 2, 15, 345, 11),
    plus: (v, w, h) => { const a = clamp(P(v, 'adj', 0.25), 0, 0.5) * Math.min(w, h); return [[a, 0], [w - a, 0], [w - a, a], [w, a], [w, h - a], [w - a, h - a], [w - a, h], [a, h], [a, h - a], [0, h - a], [0, a], [a, a]]; },
    star4: star(4, 0.25), star5: star(5, 0.38196), star6: star(6, 0.57735), star7: star(7, 0.692), star8: star(8, 0.75), star10: star(10, 0.85066), star12: star(12, 0.75), star16: star(16, 0.75), star24: star(24, 0.75), star32: star(32, 0.75),
    chevron: (v, w, h) => { const a = clamp(P(v, 'adj', 0.5) * Math.min(w, h), 0, w); return [[0, 0], [w - a, 0], [w, h / 2], [w - a, h], [0, h], [a, h / 2]]; },
    homePlate: (v, w, h) => { const a = clamp(P(v, 'adj', 0.5) * Math.min(w, h), 0, w); return [[0, 0], [w - a, 0], [w, h / 2], [w - a, h], [0, h]]; },
    rightArrow: arrowR, leftArrow: (v, w, h) => mx(arrowR(v, w, h), w), downArrow: arrowD, upArrow: (v, w, h) => arrowD(v, w, h).map(([x, y]) => [x, h - y]),
    leftRightArrow: arrow2, upDownArrow: (v, w, h) => arrow2((n, d) => v(n === 'adj1' ? 'adj1' : 'adj2', d), h, w).map(([x, y]) => [y, x]),
    notchedRightArrow: (v, w, h) => { const l = arrowR(v, w, h), t = l[0][1]; return [...l, [((h / 2 - t) * (w - l[1][0])) / (h / 2), h / 2]]; },
    bentUpArrow: (v, w, h) => { const ss = Math.min(w, h), t = P(v, 'adj1', 0.25) * ss, a = P(v, 'adj2', 0.25) * ss, y = P(v, 'adj3', 0.25) * ss, c = w - a; return [[0, h - t], [c - t / 2, h - t], [c - t / 2, y], [w - a * 2, y], [c, 0], [w, y], [c + t / 2, y], [c + t / 2, h], [0, h]]; },
    bentArrow: (v, w, h) => { const ss = Math.min(w, h), t = P(v, 'adj1', 0.25) * ss, a = P(v, 'adj2', 0.25) * ss, l = P(v, 'adj3', 0.25) * ss, r = clamp(P(v, 'adj4', 0.4375) * ss, 0, w - l), q = Math.max(0, r - t), y = a - t / 2; return [[0, h], ...arc(r, y + r, r, r, 180, 270, 12), [w - l, y], [w - l, 0], [w, a], [w - l, a * 2], [w - l, y + t], ...arc(t + q, y + t + q, q, q, 270, 180, 10), [t, h]]; },
    heart: (v, w, h) => { const a = [w / 2, h / 4], b = [w / 2, h], x = (k) => w / 2 + (w * k) / 48; return [a, ...bez(a, [x(10), -h / 3], [x(49), h / 4], b, 24), ...bez(b, [x(-49), h / 4], [x(-10), -h / 3], a, 24)]; },
    cloud: (v, w, h) => cloud(w, h),
    cloudCallout: (v, w, h) => { const tx = w / 2 + P(v, 'adj1', -0.20833) * w, ty = h / 2 + P(v, 'adj2', 0.625) * h, ss = Math.min(w, h); const dx = tx - w / 2, dy = ty - h / 2, k0 = 1 / Math.max(1e-6, Math.hypot(dx / (w * 0.46), dy / (h * 0.46))); return { r: [cloud(w, h), ...[[0.28, 0.083], [0.64, 0.056], [1, 0.028]].filter(() => k0 < 1).map(([k, r]) => oval(w / 2 + dx * (k0 + (1 - k0) * k), h / 2 + dy * (k0 + (1 - k0) * k), r * ss, r * ss))], l: [] }; },
    wedgeRectCallout: (v, w, h) => callout(v, w, h, false), wedgeRoundRectCallout: (v, w, h) => callout(v, w, h, true),
    wedgeEllipseCallout: (v, w, h) => { const tx = P(v, 'adj1', -0.20833) * w, ty = P(v, 'adj2', 0.625) * h, a = Math.atan2(ty * w, tx * h) / D; return [[w / 2 + tx, h / 2 + ty], ...arc(w / 2, h / 2, w / 2, h / 2, a + 11, a + 349, 60)]; },
    donut: (v, w, h) => { const d = clamp(P(v, 'adj', 0.25), 0, 0.5) * Math.min(w, h); return { r: [oval(w / 2, h / 2, w / 2, h / 2), oval(w / 2, h / 2, w / 2 - d, h / 2 - d)], l: [] }; },
    noSmoking: (v, w, h) => { const d = clamp(P(v, 'adj', 0.1875), 0, 0.5) * Math.min(w, h), rx = w / 2 - d, ry = h / 2 - d, n = Math.hypot(w, h); const side = (p) => ((p[0] - w / 2) * h - (p[1] - h / 2) * w) / n; const o = arc(w / 2, h / 2, rx, ry, 0, 719, 720); const cut = (s) => { const i = o.findIndex((p, k) => k > 0 && side(p) * s > d / 2 && side(o[k - 1]) * s <= d / 2); const l = []; for (let k = i; k >= 0 && side(o[k]) * s > d / 2; k++) l.push(o[k]); return l; }; return { r: [oval(w / 2, h / 2, w / 2, h / 2), cut(1), cut(-1)].filter((x) => x.length > 2), l: [] }; },
    arc: (v, w, h) => { const [a, b] = polar(v, w, h, 16200000, 0); return { r: [], l: [arc(w / 2, h / 2, w / 2, h / 2, a, b)] }; },
    pie: (v, w, h) => { const [a, b] = polar(v, w, h, 0, 16200000); return [[w / 2, h / 2], ...arc(w / 2, h / 2, w / 2, h / 2, a, b)]; },
    chord: (v, w, h) => { const [a, b] = polar(v, w, h, 2700000, 16200000); return arc(w / 2, h / 2, w / 2, h / 2, a, b); },
    blockArc: (v, w, h) => { const [a, b] = polar(v, w, h, 10800000, 0), d = clamp(P(v, 'adj3', 0.25), 0, 0.5) * Math.min(w, h); return [...arc(w / 2, h / 2, w / 2, h / 2, a, b), ...arc(w / 2, h / 2, w / 2 - d, h / 2 - d, b, a)]; },
    moon: (v, w, h) => { const a = clamp(P(v, 'adj', 0.5), 0, 0.875); return [...arc(w, h / 2, w, h / 2, 270, 90, 30), ...arc(w, h / 2, w * (1 - a), h / 2, 90, 270, 30)]; },
    sun: (v, w, h) => { const a = clamp(P(v, 'adj', 0.25), 0.125, 0.46875), r = 0.5 - a; return { r: [oval(w / 2, h / 2, r * w, r * h), ...Array.from({ length: 8 }, (_, i) => [[0.5, 0], [r * 1.18, -9], [r * 1.18, 9]].map(([q, d]) => { const t = (i * 45 + d * 1.5) * D; return [w / 2 + Math.cos(t) * q * w, h / 2 + Math.sin(t) * q * h]; }))], l: [] }; },
    smileyFace: (v, w, h) => { const k = P(v, 'adj', 0.04653), m = [w * 0.23, h * (0.77 - k)]; return { r: [oval(w / 2, h / 2, w / 2, h / 2), oval(w * 0.345, h * 0.365, w * 0.052, h * 0.052), oval(w * 0.655, h * 0.365, w * 0.052, h * 0.052)], l: [[m, ...bez(m, [w * 0.35, h * (0.77 + k * 2)], [w * 0.65, h * (0.77 + k * 2)], [w * 0.77, m[1]])]] }; },
    teardrop: (v, w, h) => { const a = P(v, 'adj', 1), x = w / 2 + (w / 2) * a, y = h / 2 - (h / 2) * a; const q = (p0, c, p1) => Array.from({ length: 12 }, (_, i) => { const t = (i + 1) / 12, u = 1 - t; return [0, 1].map((k) => u * u * p0[k] + 2 * u * t * c[k] + t * t * p1[k]); }); return [...arc(w / 2, h / 2, w / 2, h / 2, 0, 270, 40), ...q([w / 2, 0], [(w / 2 + x) / 2, 0], [x, y]), ...q([x, y], [w, (h / 2 + y) / 2], [w, h / 2])]; },
    lightningBolt: grid(21600, 21600, [[8472, 0], [12860, 6080], [11050, 6797], [16577, 12007], [14767, 12877], [21600, 21600], [10012, 14915], [12222, 13987], [5022, 9705], [7602, 8382], [0, 3890]]),
    frame: (v, w, h) => { const d = clamp(P(v, 'adj1', 0.125), 0, 0.5) * Math.min(w, h); return { r: [[[0, 0], [w, 0], [w, h], [0, h]], [[d, d], [w - d, d], [w - d, h - d], [d, h - d]]], l: [] }; },
    halfFrame: (v, w, h) => { const ss = Math.min(w, h), y = P(v, 'adj1', 0.33333) * ss, x = P(v, 'adj2', 0.33333) * ss; return [[0, 0], [w, 0], [w - (y * w) / h, y], [x, y], [x, h - (x * h) / w], [0, h]]; },
    corner: (v, w, h) => { const ss = Math.min(w, h), y = P(v, 'adj1', 0.5) * ss, x = P(v, 'adj2', 0.5) * ss; return [[0, 0], [x, 0], [x, h - y], [w, h - y], [w, h], [0, h]]; },
    diagStripe: (v, w, h) => { const a = P(v, 'adj', 0.5); return [[0, h * a], [w * a, 0], [w, 0], [0, h]]; },
    foldedCorner: (v, w, h) => { const a = P(v, 'adj', A16) * Math.min(w, h), k = a * 0.2; return { r: [[[0, 0], [w, 0], [w, h - a], [w - a, h], [0, h]]], l: [[[w - a, h], [w - a + k, h - a + k], [w, h - a]]] }; },
    can: (v, w, h) => { const y = (clamp(P(v, 'adj', 0.25), 0, 0.5) * Math.min(w, h)) / 2; return { r: [[...arc(w / 2, y, w / 2, y, 180, 360), ...arc(w / 2, h - y, w / 2, y, 0, 180)]], l: [arc(w / 2, y, w / 2, y, 0, 180)] }; },
    flowChartMagneticDisk: (v, w, h) => PRST.can(() => 33333, w, h),
    cube: (v, w, h) => { const a = P(v, 'adj', 0.25) * Math.min(w, h); return { r: [[[0, a], [a, 0], [w, 0], [w, h - a], [w - a, h], [0, h]]], l: [[[0, a], [w - a, a], [w, 0]], [[w - a, a], [w - a, h]]] }; },
    wave: (v, w, h) => { const a = P(v, 'adj1', 0.125) * h; return [[0, a], ...waveOf(a, h, w, 0), ...[[0, a], ...waveOf(a, h, w, 0)].reverse().map(([x, y]) => [x, y + h - a * 2])]; },
    flowChartDocument: (v, w, h) => [[0, 0], [w, 0], [w, h * 0.802], ...bez([w, h * 0.802], [w / 2, h * 0.802], [w / 2, h * 1.1], [0, h * 0.934])],
    flowChartDelay: (v, w, h) => [[0, 0], ...arc(w / 2, h / 2, w / 2, h / 2, 270, 450, 30), [0, h]],
    flowChartPredefinedProcess: (v, w, h) => ({ r: [[[0, 0], [w, 0], [w, h], [0, h]]], l: [[[w / 8, 0], [w / 8, h]], [[(w * 7) / 8, 0], [(w * 7) / 8, h]]] }),
    flowChartSummingJunction: (v, w, h) => ({ r: [oval(w / 2, h / 2, w / 2, h / 2)], l: [[[w * 0.146, h * 0.146], [w * 0.854, h * 0.854]], [[w * 0.854, h * 0.146], [w * 0.146, h * 0.854]]] }),
    flowChartOr: (v, w, h) => ({ r: [oval(w / 2, h / 2, w / 2, h / 2)], l: [[[w / 2, 0], [w / 2, h]], [[0, h / 2], [w, h / 2]]] }),
    snip1Rect: cr([[], ['adj', A16], [], []], false), snip2SameRect: cr([['adj1', A16], ['adj1', A16], ['adj2', 0], ['adj2', 0]], false), snip2DiagRect: cr([['adj1', 0], ['adj2', A16], ['adj1', 0], ['adj2', A16]], false), flowChartPunchedCard: grid(5, 5, [[0, 1], [1, 0], [5, 0], [5, 5], [0, 5]]),
    round1Rect: cr([[], ['adj', A16], [], []], true), round2SameRect: cr([['adj1', A16], ['adj1', A16], ['adj2', 0], ['adj2', 0]], true), round2DiagRect: cr([['adj1', A16], ['adj2', 0], ['adj1', A16], ['adj2', 0]], true),
    plaque: (v, w, h) => { const r = P(v, 'adj', A16) * Math.min(w, h); return [...arc(0, 0, r, r, 90, 0, 10), ...arc(w, 0, r, r, 180, 90, 10), ...arc(w, h, r, r, 270, 180, 10), ...arc(0, h, r, r, 0, -90, 10)]; },
    leftBrace: (v, w, h) => ({ r: [], l: [brace(v, w, h)] }), rightBrace: (v, w, h) => ({ r: [], l: [mx(brace(v, w, h), w)] }),
    leftBracket: (v, w, h) => ({ r: [], l: [bracket(v, w, h)] }), rightBracket: (v, w, h) => ({ r: [], l: [mx(bracket(v, w, h), w)] }),
    bracketPair: (v, w, h) => { const r = P(v, 'adj', A16) * Math.min(w, h), l = [...arc(r, r, r, r, 270, 180), ...arc(r, h - r, r, r, 180, 90)]; return { r: [], l: [l, mx(l, w)] }; },
    bracePair: (v, w, h) => { const r = P(v, 'adj', 0.08333) * Math.min(w, h), l = brace((n) => (n === 'adj1' ? 50000 : 50000), r * 2, h); return { r: [], l: [l, mx(l, w)] }; },
    mathPlus: (v, w, h) => { const t = (P(v, 'adj1', 0.2352) * Math.min(w, h)) / 2, x = w * 0.1325, y = h * 0.1325, a = w / 2, b = h / 2; return [[a - t, y], [a + t, y], [a + t, b - t], [w - x, b - t], [w - x, b + t], [a + t, b + t], [a + t, h - y], [a - t, h - y], [a - t, b + t], [x, b + t], [x, b - t], [a - t, b - t]]; },
    mathMinus: (v, w, h) => { const t = (P(v, 'adj1', 0.2352) * h) / 2, x = w * 0.1325; return [[x, h / 2 - t], [w - x, h / 2 - t], [w - x, h / 2 + t], [x, h / 2 + t]]; },
    mathEqual: (v, w, h) => { const t = P(v, 'adj1', 0.2352) * h, g = (P(v, 'adj2', 0.1176) * h) / 2, x = w * 0.1325, b = h / 2; return { r: [[[x, b - g - t], [w - x, b - g - t], [w - x, b - g], [x, b - g]], [[x, b + g], [w - x, b + g], [w - x, b + g + t], [x, b + g + t]]], l: [] }; },
    mathMultiply: (v, w, h) => {
      const t = (P(v, 'adj1', 0.2352) * Math.min(w, h)) / 2, a = Math.atan2(h, w), L = Math.hypot(w, h) * 0.2595;
      const q = [a, Math.PI - a, Math.PI + a, 2 * Math.PI - a, 2 * Math.PI + a];
      const at = (x, y, r) => [w / 2 + x * Math.cos(r) - y * Math.sin(r), h / 2 + x * Math.sin(r) + y * Math.cos(r)];
      return [0, 1, 2, 3].flatMap((k) => [at(L, -t, q[k]), at(L, t, q[k]), at(t / Math.sin((q[k + 1] - q[k]) / 2), 0, (q[k] + q[k + 1]) / 2)]);
    },
    quadArrow: (v, w, h) => {
      const ss = Math.min(w, h), t = (P(v, 'adj1', 0.225) * ss) / 2, a = P(v, 'adj2', 0.225) * ss, l = P(v, 'adj3', 0.225) * ss, x = w / 2, y = h / 2;
      return [[0, y], [l, y - a], [l, y - t], [x - t, y - t], [x - t, l], [x - a, l], [x, 0], [x + a, l], [x + t, l], [x + t, y - t], [w - l, y - t], [w - l, y - a], [w, y], [w - l, y + a], [w - l, y + t], [x + t, y + t], [x + t, h - l], [x + a, h - l], [x, h], [x - a, h - l], [x - t, h - l], [x - t, y + t], [l, y + t], [l, y + a]];
    },
    // Соединители
    bentConnector2: (v, w, h) => ({ r: [], l: [[[0, 0], [w, 0], [w, h]]] }),
    bentConnector3: (v, w, h) => { const x = P(v, 'adj1', 0.5) * w; return { r: [], l: [[[0, 0], [x, 0], [x, h], [w, h]]] }; },
    bentConnector4: (v, w, h) => { const x = P(v, 'adj1', 0.5) * w, y = P(v, 'adj2', 0.5) * h; return { r: [], l: [[[0, 0], [x, 0], [x, y], [w, y], [w, h]]] }; },
    bentConnector5: (v, w, h) => { const x = P(v, 'adj1', 0.5) * w, y = P(v, 'adj2', 0.5) * h, z = P(v, 'adj3', 0.5) * w; return { r: [], l: [[[0, 0], [x, 0], [x, y], [z, y], [z, h], [w, h]]] }; },
    curvedConnector2: (v, w, h) => ({ r: [], l: [[[0, 0], ...bez([0, 0], [w / 2, 0], [w, h / 2], [w, h], 24)]] }),
    curvedConnector3: (v, w, h) => { const x = P(v, 'adj1', 0.5) * w; return { r: [], l: [[[0, 0], ...bez([0, 0], [x / 2, 0], [x, h / 4], [x, h / 2], 16), ...bez([x, h / 2], [x, h * 0.75], [(w + x) / 2, h], [w, h], 16)]] }; },
  };

  const LIST = {
    heart: 'Сердце', cloud: 'Облако', wedgeRoundRectCallout: 'Сноска', wedgeEllipseCallout: 'Сноска овальная', cloudCallout: 'Мысль (облачко)', rightArrow: 'Широкая стрелка', leftRightArrow: 'Двойная стрелка', bentArrow: 'Стрелка с поворотом',
    plus: 'Крест', donut: 'Кольцо', pie: 'Сектор', blockArc: 'Дуга', moon: 'Полумесяц', sun: 'Солнце', lightningBolt: 'Молния', teardrop: 'Капля', frame: 'Рамка', wave: 'Волна', foldedCorner: 'Лист с загибом', cube: 'Куб', can: 'Цилиндр',
    leftBrace: 'Фигурная скобка {', rightBrace: 'Фигурная скобка }', star8: 'Звезда, 8 лучей', star16: 'Звезда, 16 лучей',
  };

  function make(name, w, h, adj) {
    const f = Object.prototype.hasOwnProperty.call(PRST, name) && PRST[name];
    if (!f || !(w > 0) || !(h > 0)) return null;
    const x = f(adj || ((n, d) => d), w, h);
    const nr = (l) => l.map(([a, b]) => [Math.round((a / w) * 10000) / 10000, Math.round((b / h) * 10000) / 10000]);
    return Array.isArray(x) ? { rings: [nr(x)], lines: [] } : { rings: x.r.map(nr), lines: x.l.map(nr) };
  }
  return { make, LIST, has: (n) => Object.prototype.hasOwnProperty.call(PRST, n) };
});
