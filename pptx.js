/* ===== PPTX → редактируемые слайды (без PowerPoint) =====
   PPTX — это ZIP с XML. Здесь он разбирается в объекты своего вида слайда (slide.look, формат — themes.js):
   текст, фигуры, линии, картинки, видео, фоны и анимации появления. Оформление собирается по цепочке
   «слайд → макет → образец → тема файла», как это делает сам PowerPoint.

   parse(buf, { save(name, data) → { url, path }, ratio }) →
     { slides: [{ name, hidden, bg, objs, trans, hard: [почему слайд лучше показать картинкой], lost: [что не перенеслось] }] }

   Таблица — группа блоков текста (tb: строка и столбец), SmartArt — фигуры (готовый рисунок из файла), диаграмма — столбики,
   линии и подписи (chart). Слова другого цвета и размера — метки <c=…> и <s=…> (scene.js: richInto).
   Не переносится (hard): формулы, встроенные объекты, EMF/WMF/TIFF, редкие диаграммы, фигуры, которых нет в shapes.js.
   Абзацы разного размера, цвета или выравнивания и абзацы со своей анимацией — отдельные блоки друг под другом.
   Координаты — % экрана, размеры текста и толщины — % высоты. Слайд 4:3 встаёт по центру широкого экрана. */
'use strict';
const path = require('path');
const unzip = require('./unzip.js');
const Shapes = require('./shapes.js');

/* ---------- XML ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unent = (s) => (s.includes('&') ? s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e] || m;
  const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  try { return String.fromCodePoint(n); } catch { return ''; }
}) : s);
// Узел: { n — имя без приставки, a — атрибуты (как есть), c — дети, t — текст }
function xml(src) {
  const root = { n: '', a: {}, c: [], t: '' };
  const st = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<[?!][^>]*>|<\/[^>]+>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|[^<]+/g;
  let m;
  while ((m = re.exec(src))) {
    const s = m[0];
    const top = st[st.length - 1];
    if (m[2]) {
      const a = {};
      for (const x of m[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[x[1]] = unent(x[2] != null ? x[2] : x[3]);
      const e = { n: m[2].slice(m[2].indexOf(':') + 1), a, c: [], t: '' };
      top.c.push(e);
      if (!m[4]) st.push(e);
    } else if (s[0] !== '<') top.t += unent(s);
    else if (m[1] != null) top.t += m[1];
    else if (s[1] === '/' && st.length > 1) st.pop();
  }
  return root;
}
const kid = (e, n) => (e ? e.c.find((x) => x.n === n) || null : null);
const at = (e, ...p) => p.reduce((x, n) => kid(x, n), e);
const all = (e, n, out = []) => { if (e) for (const x of e.c) { if (x.n === n) out.push(x); all(x, n, out); } return out; };
const N = (v, d = 0) => { const x = Number(v); return v != null && v !== '' && Number.isFinite(x) ? x : d; };
const pct = (v, d) => (v == null ? d : /%$/.test(v) ? parseFloat(v) / 100 : N(v, d * 100000) / 100000);
const on = (v) => v === '1' || v === 'true';
const r2 = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- Цвета ---------- */
const PRESET = { black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', gray: '808080', grey: '808080', orange: 'ffa500', purple: '800080', cyan: '00ffff', magenta: 'ff00ff', darkBlue: '00008b', darkRed: '8b0000', darkGreen: '006400', lightGray: 'd3d3d3', ltGray: 'd3d3d3', dkGray: 'a9a9a9', darkGray: 'a9a9a9', navy: '000080', gold: 'ffd700', brown: 'a52a2a', pink: 'ffc0cb', lime: '00ff00', teal: '008080', silver: 'c0c0c0', maroon: '800000' };
const hex2 = (v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
const toRgb = (h) => [0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) || 0) / 255);
function toHsl([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  if (!d) return [0, 0, l];
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, d / (1 - Math.abs(2 * l - 1)), l];
}
function fromHsl([h, s, l]) {
  const f = (n) => { const k = (n + h * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const CLR = new Set(['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'hslClr', 'scrgbClr']);

// cx: { clr — цвета темы файла, map — какие из них «текст 1», «фон 1» } ; ph — цвет, который подставляет стиль (phClr)
function color(e, cx, ph) {
  const c = e && (CLR.has(e.n) ? e : e.c.find((x) => CLR.has(x.n)));
  if (!c) return null;
  let rgb, op = 1;
  if (c.n === 'schemeClr') {
    if (c.a.val === 'phClr') { if (!ph) return null; rgb = toRgb(ph.color.slice(1)); op = ph.op; } else rgb = toRgb(cx.clr[cx.map[c.a.val] || c.a.val] || '000000');
  } else if (c.n === 'srgbClr') rgb = toRgb(c.a.val || '000000');
  else if (c.n === 'sysClr') rgb = toRgb(c.a.lastClr || (c.a.val === 'window' ? 'ffffff' : '000000'));
  else if (c.n === 'prstClr') rgb = toRgb(PRESET[c.a.val] || '808080');
  else if (c.n === 'hslClr') rgb = fromHsl([N(c.a.hue) / 21600000, pct(c.a.sat, 0), pct(c.a.lum, 0)]);
  else rgb = [pct(c.a.r, 0), pct(c.a.g, 0), pct(c.a.b, 0)].map(gam);
  for (const m of c.c) {
    const v = pct(m.a.val, 1);
    if (m.n === 'alpha') op = v;
    else if (m.n === 'alphaMod') op *= v;
    else if (m.n === 'shade') rgb = rgb.map((x) => gam(lin(x) * v));
    else if (m.n === 'tint') rgb = rgb.map((x) => gam(lin(x) * v + 1 - v));
    else if (/^(lum|sat)(Mod|Off)$/.test(m.n)) {
      const h = toHsl(rgb);
      const i = m.n[0] === 'l' ? 2 : 1;
      h[i] = clamp(m.n.endsWith('Mod') ? h[i] * v : h[i] + v, 0, 1);
      rgb = fromHsl(h);
    }
  }
  return { color: '#' + rgb.map(hex2).join(''), op: r2(clamp(op, 0, 1)) };
}

/* ---------- Фигуры ---------- */
const RECTS = new Set(['rect', 'flowChartProcess', 'flowChartAlternateProcess', 'roundRect', 'flowChartTerminator', 'bevel', 'actionButtonBlank']);
const LINES = new Set(['line', 'straightConnector1']);
const isLink = (g) => /^(bent|curved)Connector/.test(g);

// Фигура, нарисованная от руки (custGeom) → { rings, lines }; кривые и дуги — ломаной
function custom(geom, b, hollow) {
  const out = { rings: [], lines: [] };
  for (const p of at(geom, 'pathLst') ? at(geom, 'pathLst').c.filter((x) => x.n === 'path') : []) {
    const W = N(p.a.w) || b.w || 1, H = N(p.a.h) || b.h || 1; // не указаны — размеры самой фигуры
    let cur = [];
    const flush = (closed) => { if (cur.length > 1) (p.a.fill === 'none' || (!closed && (hollow || cur.length < 3)) ? out.lines : out.rings).push(cur.map(([x, y]) => [r2(x / W), r2(y / H)])); cur = []; };
    for (const c of p.c) {
      const q = c.c.filter((x) => x.n === 'pt').map((e) => [Number(e.a.x), Number(e.a.y)]);
      if (q.some((x) => !Number.isFinite(x[0]) || !Number.isFinite(x[1]))) return null; // размеры формулами
      const z = cur[cur.length - 1] || [0, 0];
      if (c.n === 'moveTo') { flush(false); cur = [q[0]]; } else if (c.n === 'lnTo') cur.push(q[0]);
      else if (c.n === 'cubicBezTo' && q.length === 3) for (let i = 1; i <= 12; i++) { const t = i / 12, u = 1 - t; cur.push([0, 1].map((k) => u * u * u * z[k] + 3 * u * u * t * q[0][k] + 3 * u * t * t * q[1][k] + t * t * t * q[2][k])); }
      else if (c.n === 'quadBezTo' && q.length === 2) for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t; cur.push([0, 1].map((k) => u * u * z[k] + 2 * u * t * q[0][k] + t * t * q[1][k])); }
      else if (c.n === 'arcTo') {
        const [rx, ry, a0, sw] = ['wR', 'hR', 'stAng', 'swAng'].map((k) => Number(c.a[k]));
        if (![rx, ry, a0, sw].every(Number.isFinite)) return null;
        const s0 = (a0 / 60000) * (Math.PI / 180), ds = (sw / 60000) * (Math.PI / 180);
        const cx = z[0] - Math.cos(s0) * rx, cy = z[1] - Math.sin(s0) * ry, n = Math.max(4, Math.ceil(Math.abs(ds) * 8));
        for (let i = 1; i <= n; i++) cur.push([cx + Math.cos(s0 + (ds * i) / n) * rx, cy + Math.sin(s0 + (ds * i) / n) * ry]);
      } else if (c.n === 'close') flush(true);
    }
    flush(false);
  }
  return out.rings.length || out.lines.length ? out : null;
}

/* ---------- Анимации ----------
   Появление (entr) → anim.in объекта. Шаг «по щелчку» → «по „Дальше“» с тем же порядком; «вместе» и «после» — задержкой.
   Исчезновение (exit) → anim.out, выделение и траектория → anim.more — тем же счётом шагов.
   Ответ: Map(spid → [{ st, end — абзацы (нет — весь объект), kind: in|out|more, a }]) и lost */
const DIRS = { 1: 'down', 2: 'left', 4: 'up', 8: 'right', 3: 'left', 6: 'left', 9: 'right', 12: 'right' };
const KINDS = { 1: 'fade', 2: 'fly', 10: 'fade', 9: 'fade', 12: 'wipe', 22: 'wipe', 23: 'scale', 53: 'scale', 55: 'scale', 50: 'scale', 37: 'move', 42: 'move', 47: 'move', 7: 'fly', 19: 'turn', 31: 'turn', 45: 'turn', 49: 'turn' };
// Траектория «M 0 0 L 0.25 0.1 C … E» → точки (доли слайда)
function motion(d) {
  const t = String(d || '').match(/[a-z]|-?[\d.]+(?:e-?\d+)?/gi) || [];
  const out = [];
  let cur = [0, 0], cmd = '', i = 0;
  const num = () => { const v = Number(t[i++]); return Number.isFinite(v) ? v : 0; };
  const pair = (rel) => { const x = num(), y = num(); return rel ? [cur[0] + x, cur[1] + y] : [x, y]; };
  while (i < t.length && out.length < 200) {
    if (/^[a-z]$/i.test(t[i])) cmd = t[i++];
    const C = cmd.toUpperCase(), rel = cmd !== C;
    if (C === 'E' || !C) break;
    if (C === 'Z') { out.push([0, 0]); cmd = ''; continue; }
    if (C === 'C') { const a = pair(rel), b = pair(rel), c = pair(rel); for (let k = 1; k <= 10; k++) { const q = k / 10, u = 1 - q; out.push([0, 1].map((j) => r2(u * u * u * cur[j] + 3 * u * u * q * a[j] + 3 * u * q * q * b[j] + q * q * q * c[j]))); } cur = c; } else { cur = pair(rel); if (C !== 'M') out.push(cur.map(r2)); }
  }
  return out;
}
const KIND = { entr: 'in', exit: 'out', emph: 'more', path: 'more' };
function timing(sld) {
  const byId = new Map();
  const lost = new Set();
  const main = all(at(sld, 'timing'), 'cTn').find((c) => c.a.nodeType === 'mainSeq');
  const delayOf = (ctn) => { const c = at(ctn, 'stCondLst', 'cond'); return c && c.a.delay !== 'indefinite' ? N(c.a.delay) : 0; };
  const steps = at(main, 'childTnLst');
  let order = 0;
  for (const step of steps ? steps.c : []) {
    const ctn = kid(step, 'cTn');
    const fx = all(ctn, 'cTn').filter((c) => c.a.presetClass);
    if (!fx.length) continue;
    const click = fx[0].a.nodeType === 'clickEffect';
    if (click) order++;
    for (const mid of (at(ctn, 'childTnLst') || { c: [] }).c) {
      const t0 = delayOf(kid(mid, 'cTn'));
      for (const e of all(mid, 'cTn').filter((c) => c.a.presetClass)) {
        const tgt = all(e, 'spTgt')[0];
        if (!tgt) continue;
        const kind = KIND[e.a.presetClass];
        if (!kind) continue; // запуск видео: у нас видео идёт само
        const id = Number(e.a.presetID);
        const type = KINDS[id] || 'fade';
        const ms = id === 1 && kind !== 'more' ? 1 : all(e, 'cTn').reduce((m, c) => Math.max(m, N(c.a.dur)), 0) || 500;
        if (kind === 'more') {
          const sc = all(e, 'animScale')[0], rot = all(e, 'animRot')[0], mo = all(e, 'animMotion')[0], by = sc && (at(sc, 'by') || at(sc, 'to'));
          const m = { ms: Math.round(clamp(ms, 1, 20000)), delay: Math.round(t0 + delayOf(e)), trigger: order ? 'cmd' : 'slide', order: order || 1, type: 'pulse' };
          if (mo) Object.assign(m, { type: 'path', pts: motion(mo.a.path) });
          else if (rot && id !== 32) Object.assign(m, { type: 'turn', deg: N(rot.a.by, 21600000) / 60000 });
          else if (id === 32) m.type = 'shake';
          else if (by && id !== 26) Object.assign(m, { type: 'grow', k: r2(pct(by.a.x, 1.5)) });
          else if (id === 9) Object.assign(m, { type: 'fade', k: 0.5 });
          else if (id === 35) m.type = 'blink';
          else if (id !== 26) lost.add('смена цвета в анимации');
          if (!byId.has(tgt.a.spid)) byId.set(tgt.a.spid, []);
          const pr = at(tgt, 'txEl', 'pRg');
          byId.get(tgt.a.spid).push({ ...(pr ? { st: N(pr.a.st), end: N(pr.a.end) } : {}), kind, a: m });
          continue;
        }
        const it = kid(e, 'iterate');
        const a = { type, ms: Math.round(clamp(ms, 1, 20000)), delay: Math.round(t0 + delayOf(e)), dir: ['move'].includes(type) ? (id === 47 ? 'down' : 'up') : DIRS[e.a.presetSubtype] || 'up', trigger: order ? 'cmd' : 'slide', order: order || 1, by: 'all' };
        if (it && it.a.type === 'lt') a.by = 'chars';
        else if (it && it.a.type === 'wd') a.by = 'words';
        if (kind === 'out') { a.trigger = order ? 'cmd' : 'auto'; a.dir = { up: 'down', down: 'up', left: 'right', right: 'left' }[a.dir]; }
        const rg = at(tgt, 'txEl', 'pRg');
        if (!byId.has(tgt.a.spid)) byId.set(tgt.a.spid, []);
        byId.get(tgt.a.spid).push(rg ? { st: N(rg.a.st), end: N(rg.a.end), kind, a } : { kind, a });
      }
    }
  }
  return { byId, lost };
}
// Всё, что происходит с одним объектом → anim
function animOf(list) {
  if (!list.length) return undefined;
  const one = (k) => { const x = list.find((y) => y.kind === k); return x && { ...x.a }; };
  const more = list.filter((x) => x.kind === 'more').map((x) => ({ ...x.a }));
  return { ...(one('in') ? { in: one('in') } : {}), ...(one('out') ? { out: one('out') } : {}), ...(more.length ? { more } : {}) };
}

// Переход слайда PowerPoint → свой (scene.js TRD)
function transition(sld) {
  const t = all(sld, 'transition')[0];
  const k = t && t.c.find((x) => !['sndAc', 'extLst'].includes(x.n));
  if (!k) return null;
  const d = k.a.dir || 'l';
  const ms = N(t.a['p14:dur'], { slow: 1000, med: 700, fast: 400 }[t.a.spd] || 600);
  const type = { fade: on(k.a.thruBlk) ? 'black' : 'fade', push: { l: 'push', r: 'pushR', u: 'pushUp', d: 'pushDown' }[d], cover: { l: 'cover', r: 'coverL', u: 'coverUp', d: 'coverDown' }[d] || 'cover',
    wipe: { l: 'wipeL', r: 'wipe', u: 'wipeUp', d: 'wipeDown' }[d], circle: 'circle', diamond: 'diamond', zoom: 'zoom', split: k.a.orient === 'vert' ? 'split' : 'splitV', flip: 'flip' }[k.n] || 'fade';
  return { type, ms: clamp(Math.round(ms), 100, 5000) };
}

/* ---------- Текст ---------- */
// Свойства абзаца и букв из pPr / lvlNpPr: заполняем только то, что задано
function readPara(e, cx, out) {
  if (!e) return out;
  if (e.a.algn) out.algn = e.a.algn;
  if (e.a.marL != null) out.marL = N(e.a.marL);
  for (const k of e.c) {
    if (k.n === 'lnSpc') out.ln = at(k, 'spcPct') ? { pct: pct(at(k, 'spcPct').a.val, 1) } : { pts: N((at(k, 'spcPts') || { a: {} }).a.val) / 100 };
    else if (k.n === 'spcBef' || k.n === 'spcAft') out[k.n] = at(k, 'spcPct') ? { pct: pct(at(k, 'spcPct').a.val, 0) } : { pts: N((at(k, 'spcPts') || { a: {} }).a.val) / 100 };
    else if (k.n === 'buNone') out.bu = '';
    else if (k.n === 'buChar') out.bu = k.a.char || '•';
    else if (k.n === 'buBlip') out.bu = '•';
    else if (k.n === 'buAutoNum') out.bu = { num: k.a.type || 'arabicPeriod', from: N(k.a.startAt, 1) };
    else if (k.n === 'defRPr') readRun(k, cx, out);
  }
  return out;
}
function readRun(e, cx, out) {
  if (!e) return out;
  if (e.a.sz) out.sz = N(e.a.sz) / 100;
  if (e.a.b != null) out.b = on(e.a.b);
  if (e.a.i != null) out.i = on(e.a.i);
  if (e.a.u != null) out.u = e.a.u !== 'none';
  if (e.a.strike != null) out.s = e.a.strike !== 'noStrike';
  if (e.a.cap != null) out.cap = e.a.cap;
  if (e.a.spc != null) out.spc = N(e.a.spc) / 100;
  if (e.a.baseline != null) out.base = N(e.a.baseline);
  for (const k of e.c) {
    if (k.n === 'solidFill') out.fill = { type: 'color', ...(color(k, cx) || { color: '#000000', op: 1 }) };
    else if (k.n === 'gradFill') out.fill = gradient(k, cx) || out.fill;
    else if (k.n === 'latin' && k.a.typeface) out.font = cx.fonts[k.a.typeface] || (k.a.typeface[0] === '+' ? out.font : k.a.typeface);
    else if (k.n === 'effectLst') out.sh = shadowOf(k, cx);
    else if (k.n === 'ln') { const c = at(k, 'solidFill') && color(at(k, 'solidFill'), cx); out.ol = c ? { w: N(k.a.w, 9525), ...c } : null; }
  }
  return out;
}
function gradient(e, cx, ph) {
  const gs = (at(e, 'gsLst') ? at(e, 'gsLst').c : []).map((g) => ({ p: N(g.a.pos), ...(color(g, cx, ph) || { color: '#000000', op: 1 }) })).sort((a, b) => a.p - b.p);
  if (!gs.length) return null;
  const a = gs[0], b = gs[gs.length - 1];
  const l = at(e, 'lin');
  return { type: 'gradient', color: a.color, a: a.color, b: b.color, opA: a.op, opB: b.op, op: 1, radial: !!at(e, 'path'), angle: Math.round((N(l && l.a.ang) / 60000 + 90) % 360) };
}
// Тень: размеры в EMU, в % высоты переводит тот, кто рисует (sh)
function shadowOf(e, cx, ph) {
  const s = at(e, 'outerShdw');
  return s ? { on: true, ...(color(s, cx, ph) || { color: '#000000', op: 0.5 }), blur: N(s.a.blurRad), dist: N(s.a.dist), angle: Math.round(N(s.a.dir) / 60000) } : null;
}
const plain = (s) => s.replace(/<(?:\/?[biu]|\/[cs]|c=#[\da-f]{6}|s=[\d.]+)>/g, '');

const ROMAN = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
function number(n, t) {
  let s = String(n);
  if (/^roman/.test(t)) { s = ''; for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; } } else if (/^alpha/.test(t)) s = String.fromCharCode(97 + ((n - 1) % 26));
  if (/Uc/.test(t)) s = s.toUpperCase();
  return /ParenBoth$/.test(t) ? `(${s})` : /ParenR$/.test(t) ? s + ')' : /Plain$/.test(t) ? s : s + '.';
}

// Сколько строк займёт абзац в ширину w (в тех же единицах, что и size) — на глаз: нужно, чтобы расставить части блока
function lineCount(text, size, w, bold) {
  let n = 0;
  const cw = (ch) => size * (bold ? 1.06 : 1) * (/[ .,:;!|'ilIjtf1()\-]/.test(ch) ? 0.3 : /[мшщюжфыMWmwЖШЩЮФЫМ@—]/.test(ch) ? 0.78 : /[A-ZА-ЯЁ]/.test(ch) ? 0.64 : 0.52);
  const wide = (s) => { let x = 0; for (const ch of s) x += cw(ch); return x; };
  for (const row of text.split('\n')) {
    let x = 0;
    n++;
    for (const word of row.split(/(?<=\s)/)) {
      const l = wide(word);
      if (x && x + wide(word.trimEnd()) > w) { n++; x = 0; }
      x += l;
    }
  }
  return n;
}

/* ---------- Презентация ---------- */
function parse(buf, opt) {
  const zip = new Map(unzip(buf, (n) => /\.(xml|rels)$/i.test(n) || /^ppt\/media\//i.test(n)).map((f) => [f.name, f.data]));
  const docs = new Map();
  const doc = (name) => {
    if (!docs.has(name)) docs.set(name, zip.has(name) ? xml(zip.get(name).toString('utf8').replace(/^\uFEFF/, '')) : null);
    return docs.get(name);
  };
  const rels = (name) => {
    const out = {};
    const d = doc(path.posix.join(path.posix.dirname(name), '_rels', path.posix.basename(name) + '.rels'));
    for (const r of d ? all(d, 'Relationship') : []) {
      const ext = r.a.TargetMode === 'External';
      out[r.a.Id] = { type: String(r.a.Type).split('/').pop(), ext, to: ext ? r.a.Target : r.a.Target[0] === '/' ? r.a.Target.slice(1) : path.posix.join(path.posix.dirname(name), r.a.Target) };
    }
    return out;
  };
  const relOf = (rs, type) => { const r = Object.values(rs).find((x) => x.type === type); return r ? r.to : ''; };
  const PRES = 'ppt/presentation.xml';
  const pres = doc(PRES) && kid(doc(PRES), 'presentation');
  if (!pres) throw new Error('это не презентация PowerPoint или файл защищён паролем');
  const sz = kid(pres, 'sldSz') || { a: {} };
  const SW = N(sz.a.cx, 12192000), SH = N(sz.a.cy, 6858000);
  // Слайд вписан в экран: K — сколько EMU в высоте экрана, сдвиги — поля по бокам или сверху
  const ratio = N(opt.ratio, 16 / 9) || 16 / 9;
  const wide = SW / SH > ratio;
  const H = wide ? SW / ratio : SH;
  const W = H * ratio;
  const OX = (W - SW) / 2, OY = (H - SH) / 2;
  const near = Math.abs(SW / SH - ratio) < 0.01;
  const X = (v) => r2(((v + (near ? 0 : OX)) / (near ? SW : W)) * 100);
  const Y = (v) => r2(((v + (near ? 0 : OY)) / (near ? SH : H)) * 100);
  const WX = (v) => r2((v / (near ? SW : W)) * 100);
  const HY = (v) => r2((v / (near ? SH : H)) * 100);
  const PT = (v) => r2(((v * 12700) / H) * 100); // пункты → % высоты
  const saved = new Map();
  const media = (to) => {
    if (!zip.has(to)) return null;
    if (!saved.has(to)) saved.set(to, opt.save(path.posix.basename(to), zip.get(to)));
    return saved.get(to);
  };

  const presRels = rels(PRES);
  const defText = kid(pres, 'defaultTextStyle');
  const themes = new Map();
  function themeOf(name) {
    if (themes.has(name)) return themes.get(name);
    const t = doc(name) && at(doc(name), 'theme', 'themeElements');
    const clr = {};
    for (const c of (at(t, 'clrScheme') || { c: [] }).c) { const v = color(c, { clr: {}, map: {} }); if (v) clr[c.n] = v.color.slice(1); }
    const f = (k) => { const l = at(t, 'fontScheme', k, 'latin'); return (l && l.a.typeface) || 'Calibri'; };
    const out = { clr, fonts: { '+mj-lt': f('majorFont'), '+mn-lt': f('minorFont') }, fmt: at(t, 'fmtScheme') };
    themes.set(name, out);
    return out;
  }

  const slides = [];
  const ids = (kid(pres, 'sldIdLst') || { c: [] }).c.filter((s) => s.n === 'sldId');
  for (const [i, s] of ids.entries()) {
    const rel = presRels[s.a['r:id']];
    if (!rel || !doc(rel.to)) continue;
    slides.push(one(rel.to, i + 1));
  }
  return { slides };

  function one(name, no) {
    const sld = kid(doc(name), 'sld');
    const sr = rels(name);
    const layN = relOf(sr, 'slideLayout');
    const lay = layN && doc(layN) ? kid(doc(layN), 'sldLayout') : null;
    const lr = layN ? rels(layN) : {};
    const masN = relOf(lr, 'slideMaster');
    const mas = masN && doc(masN) ? kid(doc(masN), 'sldMaster') : null;
    const mr = masN ? rels(masN) : {};
    const th = themeOf(relOf(mr, 'theme'));
    const baseMap = { ...((at(mas, 'clrMap') || { a: {} }).a) };
    const over = (e) => (at(e, 'clrMapOvr', 'overrideClrMapping') || { a: {} }).a;
    const cxOf = (map, rs) => ({ clr: th.clr, fonts: th.fonts, map, rs });
    const cxM = cxOf(baseMap, mr), cxL = cxOf({ ...baseMap, ...over(lay) }, lr), cxS = cxOf({ ...baseMap, ...over(lay), ...over(sld) }, sr);
    const hard = new Set(), lost = new Set();
    const tm = timing(sld);
    tm.lost.forEach((x) => lost.add(x));
    const objs = [];
    let gid = 0;
    let title = '';

    /* --- Заливки --- */
    function fillOf(e, cx, ph) {
      for (const f of e ? e.c : []) {
        if (f.n === 'noFill') return { type: 'none' };
        if (f.n === 'solidFill') { const c = color(f, cx, ph); return c ? { type: 'color', ...c } : { type: 'none' }; }
        if (f.n === 'gradFill') return gradient(f, cx, ph);
        if (f.n === 'pattFill') { const c = color(at(f, 'fgClr'), cx, ph); return c ? { type: 'color', ...c } : null; }
        if (f.n === 'blipFill') { const p = picture(f, cx); return p ? { type: 'media', url: p.url, path: p.path, name: p.name } : null; }
      }
      return null;
    }
    function picture(bf, cx) {
      const b = at(bf, 'blip');
      const r = b && cx.rs[b.a['r:embed'] || ''];
      if (!r) { if (b && b.a['r:link']) hard.add('картинка по ссылке'); return null; }
      const ext = path.posix.extname(r.to).toLowerCase();
      if (!['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.svg', '.jfif'].includes(ext)) { hard.add('рисунок ' + ext.slice(1).toUpperCase()); return null; }
      const m = media(r.to);
      const al = at(b, 'alphaModFix');
      return m ? { ...m, name: path.posix.basename(r.to), op: al ? pct(al.a.amt, 1) : 1 } : null;
    }
    const byRef = (ref, list, cx) => {
      const idx = N(ref && ref.a.idx);
      if (!idx) return null;
      const bg = idx > 1000;
      const l = at(th.fmt, bg ? 'bgFillStyleLst' : list);
      const e = l && l.c[(bg ? idx - 1000 : idx) - 1];
      return e ? { e, ph: color(ref, cx) } : null;
    };
    const sh = (s, k = 1) => (s ? { on: true, color: s.color, op: r2(s.op * k), blur: HY(s.blur), dist: HY(s.dist), angle: s.angle } : { on: false });
    function strokeOf(sp, cx) {
      const ln = at(sp, 'spPr', 'ln');
      const ref = byRef(at(sp, 'style', 'lnRef'), 'lnStyleLst', cx);
      const own = ln && fillOf(ln, cx);
      if (own && own.type === 'none') return null;
      const f = own || (ref && fillOf(ref.e, cx, ref.ph));
      if (!f || f.type === 'none' || f.type === 'media') return null;
      const w = ln && ln.a.w != null ? N(ln.a.w) : ref ? N(ref.e.a.w, 9525) : 9525;
      return { w: Math.max(0.08, HY(w)), color: f.type === 'gradient' ? f.a : f.color, op: f.op };
    }

    /* --- Фон --- */
    function background() {
      for (const [e, cx] of [[sld, cxS], [lay, cxL], [mas, cxM]]) {
        const b = at(e, 'cSld', 'bg');
        if (!b) continue;
        const ref = byRef(at(b, 'bgRef'), 'fillStyleLst', cx);
        // Картинка фона, заданная темой файла, лежит в связях темы
        const f = at(b, 'bgPr') ? fillOf(at(b, 'bgPr'), cx) : ref && fillOf({ c: [ref.e] }, { ...cx, rs: rels(relOf(mr, 'theme')) }, ref.ph);
        if (!f || f.type === 'none') continue;
        if (f.type === 'media') return { type: 'image', url: f.url, path: f.path, name: f.name, fit: 'cover' };
        if (f.type === 'gradient') return { type: 'gradient', color: f.a, a: f.a, b: f.b, angle: f.angle, radial: f.radial };
        return { type: 'color', color: f.color };
      }
      return { type: 'color', color: '#ffffff' };
    }

    /* --- Место на слайде --- */
    // g — преобразование группы: { sx, sy, x, y, rot, cx, cy, fh, fv }
    function boxOf(xf, gs) {
      const o = at(xf, 'off'), e = at(xf, 'ext');
      if (!o || !e) return null;
      let b = { x: N(o.a.x), y: N(o.a.y), w: N(e.a.cx), h: N(e.a.cy), rot: N(xf.a.rot) / 60000, fh: on(xf.a.flipH), fv: on(xf.a.flipV) };
      for (const g of gs) {
        b = { ...b, x: g.x + (b.x - g.cx) * g.sx, y: g.y + (b.y - g.cy) * g.sy, w: b.w * g.sx, h: b.h * g.sy };
        const gx = g.x + g.w / 2, gy = g.y + g.h / 2;
        let mx = b.x + b.w / 2, my = b.y + b.h / 2;
        if (g.fh) { mx = 2 * gx - mx; b.fh = !b.fh; b.rot = -b.rot; }
        if (g.fv) { my = 2 * gy - my; b.fv = !b.fv; b.rot = -b.rot; }
        if (g.rot) {
          const a = (g.rot * Math.PI) / 180, dx = mx - gx, dy = my - gy;
          mx = gx + dx * Math.cos(a) - dy * Math.sin(a); my = gy + dx * Math.sin(a) + dy * Math.cos(a);
          b.rot += g.rot;
        }
        b.x = mx - b.w / 2; b.y = my - b.h / 2;
      }
      return b;
    }
    const place = (b) => ({ x: X(b.x), y: Y(b.y), w: WX(b.w), h: HY(b.h), rot: r2(((b.rot % 360) + 360) % 360) });

    /* --- Образцы полей (заголовок, текст…) --- */
    const phOf = (sp) => at(sp, 'nvSpPr', 'nvPr', 'ph') || at(sp, 'nvPicPr', 'nvPr', 'ph') || at(sp, 'nvGraphicFramePr', 'nvPr', 'ph');
    const same = (t) => ({ ctrTitle: 'title', subTitle: 'body', obj: 'body', '': 'body' })[t || ''] || t;
    const phIn = (root, ph, byType) => {
      const l = at(root, 'cSld', 'spTree') ? at(root, 'cSld', 'spTree').c.filter((x) => phOf(x)) : [];
      return (!byType && ph.a.idx != null && l.find((x) => phOf(x).a.idx === ph.a.idx)) || (ph.a.type && l.find((x) => phOf(x).a.type === ph.a.type)) || l.find((x) => same(phOf(x).a.type) === same(ph.a.type)) || null;
    };

    function walk(tree, cx, gs, own, animG) {
      for (let e of tree ? tree.c : []) {
        if (e.n === 'AlternateContent') {
          const ch = at(e, 'Choice'), fb = at(e, 'Fallback');
          if (all(ch, 'oMath').length) hard.add('формула');
          const use = ch && all(ch, 'graphicFrame').length ? ch : fb && fb.c.length ? fb : ch;
          walk(use, cx, gs, own, animG);
          continue;
        }
        const nv = e.c.find((x) => /^nv\w+Pr$/.test(x.n));
        const cnv = kid(nv, 'cNvPr');
        if (cnv && on(cnv.a.hidden)) continue;
        const id = own && cnv ? cnv.a.id : '';
        const ph = phOf(e);
        if (!own && ph) continue; // поля макета и образца на слайде не видны, видно их содержимое
        const anims = (id && tm.byId.get(id)) || animG || [];
        if (e.n === 'grpSp') {
          const xf = at(e, 'grpSpPr', 'xfrm');
          const b = at(xf, 'off'), x = at(xf, 'ext'), co = at(xf, 'chOff'), ce = at(xf, 'chExt');
          const g = b && x ? { x: N(b.a.x), y: N(b.a.y), w: N(x.a.cx), h: N(x.a.cy), cx: N(co && co.a.x), cy: N(co && co.a.y), sx: ce && N(ce.a.cx) ? N(x.a.cx) / N(ce.a.cx) : 1, sy: ce && N(ce.a.cy) ? N(x.a.cy) / N(ce.a.cy) : 1, rot: N(xf.a.rot) / 60000, fh: on(xf.a.flipH), fv: on(xf.a.flipV) } : null;
          const from = objs.length;
          const gf = fillOf(at(e, 'grpSpPr'), cx);
          walk(e, { ...cx, grp: gf || cx.grp }, g ? [g, ...gs] : gs, own, anims.length ? anims : animG);
          if (!gs.length && objs.length - from > 1) { const key = 'g' + ++gid; for (let k = from; k < objs.length; k++) objs[k].group = key; }
        } else if (e.n === 'sp' || e.n === 'cxnSp') shape(e, cx, gs, ph, anims, cnv);
        else if (e.n === 'pic') pic(e, cx, gs, ph, anims, cnv);
        else if (e.n === 'graphicFrame') {
          frame(e, cx, gs, anims);
        } else if (e.n === 'contentPart') hard.add('рукописный ввод');
      }
    }
    const whole = (anims) => animOf(anims.filter((x) => x.st == null));
    const push = (o, anim) => { if (anim) { o.anim = JSON.parse(JSON.stringify(anim)); if (o.anim.in && o.kind !== 'text') o.anim.in.by = 'all'; } objs.push(o); return o; };

    function pic(e, cx, gs, ph, anims, cnv) {
      let b = boxOf(at(e, 'spPr', 'xfrm'), gs);
      if (!b && ph) { const q = phIn(lay, ph); b = boxOf(at(q, 'spPr', 'xfrm'), []); }
      if (!b) return;
      const nv = at(e, 'nvPicPr', 'nvPr');
      const vr = at(nv, 'videoFile') && cx.rs[at(nv, 'videoFile').a['r:link']];
      const emb = all(nv, 'media')[0];
      const er = emb && cx.rs[emb.a['r:embed']];
      if (at(nv, 'audioFile') || at(nv, 'wavAudioFile')) { lost.add('звук'); return; }
      const geom = at(e, 'spPr', 'prstGeom');
      const g = geom ? geom.a.prst : 'rect';
      const st = at(e, 'spPr', 'ln') ? strokeOf(e, cx) : null;
      const base = { ...place(b), name: (cnv && cnv.a.descr && cnv.a.descr.length < 40 && cnv.a.descr) || (vr ? 'Видео' : 'Картинка'), flipX: b.fh, flipY: b.fv, fit: 'fill',
        radius: g === 'ellipse' ? HY(Math.min(b.w, b.h) / 2) : g === 'roundRect' ? HY(Math.min(b.w, b.h) * adj(geom)('adj', 0.16667)) : 0,
        ...(st ? { stroke: st } : {}), shadow: sh(shadowOf(at(e, 'spPr', 'effectLst'), cx)) };
      if (vr) {
        const r = er && !er.ext ? er : !vr.ext ? vr : null;
        const ok = r && /\.(mp4|m4v|webm|mov)$/i.test(r.to) && media(r.to);
        if (ok) { push({ kind: 'video', ...base, url: ok.url, path: ok.path, mute: false, loop: false }, whole(anims)); return; }
        hard.add('видео');
      }
      const p = picture(at(e, 'blipFill'), cx);
      if (!p) return;
      const sr0 = at(e, 'blipFill', 'srcRect');
      const cr = (k) => r2(Math.max(0, pct(sr0 && sr0.a[k], 0)) * 100);
      push({ kind: 'image', ...base, url: p.url, path: p.path, opacity: p.op, crop: { l: cr('l'), t: cr('t'), r: cr('r'), b: cr('b') } }, whole(anims));
    }
    const raw = (geom) => (k, d) => { const g = (at(geom, 'avLst') ? at(geom, 'avLst').c : []).find((x) => x.a.name === k); const m = g && /^val (-?\d+)/.exec(g.a.fmla || ''); return m ? Number(m[1]) : d; };
    const adj = (geom) => (k, d) => { const g = (at(geom, 'avLst') ? at(geom, 'avLst').c : []).find((x) => x.a.name === k); const m = g && /^val (-?\d+)/.exec(g.a.fmla || ''); return m ? Number(m[1]) / 100000 : d; };

    function shape(e, cx, gs, ph, anims, cnv) {
      const lp = ph && phIn(lay, ph);
      const mp = ph && phIn(mas, lp ? phOf(lp) : ph, true);
      const pr = at(e, 'spPr');
      const b = boxOf(at(pr, 'xfrm'), gs) || (lp && boxOf(at(lp, 'spPr', 'xfrm'), [])) || (mp && boxOf(at(mp, 'spPr', 'xfrm'), []));
      const tb = at(e, 'txBody');
      const hasText = all(tb, 't').some((t) => t.t.trim()) || all(tb, 'fld').length > 0;
      if (ph && !hasText) return; // пустое поле на показе не видно
      if (!b) return;
      const geom = at(pr, 'prstGeom') || at(lp, 'spPr', 'prstGeom');
      const cust = at(pr, 'custGeom');
      const g = cust ? '' : (geom && geom.a.prst) || 'rect';
      const fr = byRef(at(e, 'style', 'fillRef'), 'fillStyleLst', cx);
      let fill = at(pr, 'grpFill') ? cx.grp : fillOf(pr, cx);
      if (!fill && lp) fill = fillOf(at(lp, 'spPr'), cxL) || (mp && fillOf(at(mp, 'spPr'), cxM));
      if (!fill && fr) fill = fillOf({ c: [fr.e] }, { ...cx, rs: rels(relOf(mr, 'theme')) }, fr.ph);
      if (!fill) fill = { type: 'none' };
      const stroke = strokeOf(e, cx) || (lp && at(lp, 'spPr', 'ln') ? strokeOf(lp, cxL) : null);
      const shadow = sh(shadowOf(at(pr, 'effectLst'), cx));
      const nm = (d) => (cnv && cnv.a.name && !/^(Rectangle|TextBox|Oval|Shape|Google|Прямоугольник|Овал|Заголовок|Title|Content|Subtitle|Text|Объект|Подзаголовок|Надпись|Линия|Line|Straight)/i.test(cnv.a.name) ? cnv.a.name.slice(0, 40) : d);
      const anim = whole(anims);

      if (e.n === 'cxnSp' || LINES.has(g)) {
        if (!stroke) return;
        if (!LINES.has(g)) {
          const f = isLink(g) && Shapes.make(g, b.w, b.h, raw(geom));
          if (!f) { if (b.w > 1 && b.h > 1) hard.add('соединитель'); else { const z = { ...b, w: Math.max(b.w, 1), h: Math.max(b.h, 1) }; push({ kind: 'line', name: nm('Линия'), ...place({ ...z, y: z.y + z.h / 2 - 0.02 * H, h: 0.04 * H }), stroke, shadow }, anim); } return; }
          const ln0 = at(pr, 'ln');
          const tip = (k, p, q) => { // наконечник: треугольник по направлению последнего звена
            const x = at(ln0, k);
            if (!x || !x.a.type || x.a.type === 'none') return;
            const dx = (p[0] - q[0]) * b.w, dy = (p[1] - q[1]) * b.h, l = Math.hypot(dx, dy) || 1, s = (Math.max(stroke.w, 0.3) * 3 * H) / 100;
            const P0 = [p[0] * b.w, p[1] * b.h], B = [P0[0] - (dx / l) * s, P0[1] - (dy / l) * s], n = [(-dy / l) * s * 0.45, (dx / l) * s * 0.45];
            f.rings.push([P0, [B[0] + n[0], B[1] + n[1]], [B[0] - n[0], B[1] - n[1]]].map(([u, z]) => [r2(u / b.w), r2(z / b.h)]));
          };
          const l = f.lines[0];
          tip('tailEnd', l[l.length - 1], l[l.length - 2]);
          tip('headEnd', l[0], l[1]);
          push({ kind: 'poly', name: nm('Линия'), ...place(b), flipX: b.fh, flipY: b.fv, shape: g, pts: f.rings[0] || [], rings: f.rings, lines: f.lines, fill: { type: 'color', color: stroke.color, op: stroke.op }, stroke, shadow }, anim);
          return;
        }
        // Линия у нас — горизонтальный блок с поворотом: длина, середина и угол
        let dx = b.fh ? -b.w : b.w, dy = b.fv ? -b.h : b.h;
        const ln = at(pr, 'ln');
        const arr = (k) => { const x = at(ln, k); return !!x && x.a.type && x.a.type !== 'none'; };
        if (arr('headEnd') && !arr('tailEnd')) { dx = -dx; dy = -dy; }
        const len = Math.hypot(dx, dy);
        const q = { x: b.x + b.w / 2 - len / 2, y: b.y + b.h / 2 - 0.02 * H, w: len, h: 0.04 * H, rot: b.rot + (Math.atan2(dy, dx) * 180) / Math.PI };
        push({ kind: arr('headEnd') || arr('tailEnd') ? 'arrow' : 'line', name: nm('Линия'), ...place(q), stroke, shadow }, anim);
        return;
      }

      const seen = fill.type !== 'none' || !!stroke;
      const isRect = RECTS.has(g);
      const kind = isRect ? 'rect' : g === 'ellipse' || g === 'flowChartConnector' ? 'ellipse' : 'poly';
      const v = adj(geom);
      const look = { fill, ...(stroke ? { stroke } : {}), shadow };
      if (g === 'roundRect' || g === 'flowChartAlternateProcess') look.radius = HY(Math.min(b.w, b.h) * clamp(v('adj', 0.16667), 0, 0.5));
      if (g === 'flowChartTerminator') look.radius = HY(Math.min(b.w, b.h) / 2);
      const runs = hasText ? text(e, lp, mp, cx, ph, anims) : null;
      // Прямоугольник с одним блоком текста — один объект; остальное — фигура и текст поверх неё, вместе в группе
      const joined = seen && kind === 'rect' && runs && runs.parts.length === 1 && !runs.turn && !b.fh && !b.fv && !at(e, 'txXfrm');
      let key = '';
      if (seen && !joined) {
        const s = { kind, name: nm({ rect: 'Прямоугольник', ellipse: 'Эллипс', poly: 'Фигура' }[kind]), ...place(b), flipX: b.fh, flipY: b.fv, ...look };
        if (kind === 'poly') {
          const f = cust ? custom(cust, b, fill.type === 'none') : Shapes.make(g, b.w, b.h, raw(geom));
          if (!f) hard.add('сложная фигура');
          const r = f || { rings: [[[0, 0], [1, 0], [1, 1], [0, 1]]], lines: [] };
          Object.assign(s, { pts: r.rings[0] || [], rings: r.rings, lines: r.lines, shape: cust || !f ? 'custom' : g });
        }
        if (runs && !gs.length) { key = 'g' + ++gid; s.group = key; }
        push(s, anim);
      }
      if (!runs) return;
      if (ph && same(ph.a.type) === 'title' && !title) title = runs.parts.map((p) => plain(p.text)).join(' ').replace(/\s+/g, ' ').trim();
      const ins = runs.ins;
      let box = b;
      const tx = at(e, 'txXfrm') && boxOf(at(e, 'txXfrm'), gs);
      if (tx) box = tx;
      if (runs.turn) box = { ...b, x: b.x + b.w / 2 - b.h / 2, y: b.y + b.h / 2 - b.w / 2, w: b.h, h: b.w, rot: b.rot + runs.turn };
      if (joined) {
        const p = runs.parts[0];
        const pad = Math.min(ins.l, ins.r, ins.t, ins.b);
        push({ ...p.o, ...place(box), ...look, pad: HY(pad), valign: runs.valign, text: p.text, name: nm(snip(p.text)) }, p.anim || anim);
        return;
      }
      const inner = { x: box.x + ins.l, y: box.y + ins.t, w: Math.max(box.w - ins.l - ins.r, 0.02 * W), h: Math.max(box.h - ins.t - ins.b, 0) };
      // Овал и ромб: текст — во вписанном прямоугольнике
      if (!tx && (kind === 'ellipse' || g === 'diamond')) { const k = kind === 'ellipse' ? 0.146 : 0.25; inner.x += box.w * k; inner.w = Math.max(inner.w - box.w * 2 * k, 0.02 * W); inner.y += box.h * k; inner.h = Math.max(inner.h - box.h * 2 * k, 0); }
      if (runs.nowrap) { // «Не переносить текст в фигуре»: блок раздвигается от своего края
        const need = Math.max(...runs.parts.map((p) => p.widest)) * 1.15;
        if (need > inner.w) { const d = need - inner.w; const al = runs.parts[0].o.align; inner.x -= al === 'left' ? 0 : al === 'right' ? d : d / 2; inner.w = need; }
      }
      for (const p of runs.parts) p.hh = p.height(inner.w);
      const sum = runs.parts.reduce((s, p) => s + p.gap + p.hh, -runs.parts[0].gap);
      const full = Math.max(inner.h, sum);
      const top = runs.valign === 'top' ? inner.y : runs.valign === 'bottom' ? inner.y + inner.h - full : inner.y + inner.h / 2 - full / 2;
      if (runs.parts.length > 1 && !key && !gs.length) key = 'g' + ++gid;
      let y = runs.valign === 'top' ? top : runs.valign === 'bottom' ? top + full - sum : top + (full - sum) / 2;
      runs.parts.forEach((p, k) => {
        // Запас по высоте: шрифт на этом компьютере бывает чуть выше — текст не должен ужиматься из-за пары точек
        const one1 = runs.parts.length === 1;
        const slack = p.line * 0.3;
        let q;
        if (one1) q = { x: inner.x, w: inner.w, y: runs.valign === 'top' ? top : runs.valign === 'bottom' ? top - slack : top - slack / 2, h: full + slack };
        else { if (k) y += p.gap; q = { x: inner.x, w: inner.w, y, h: p.hh + slack }; y += p.hh; }
        // Поворот — вокруг середины всей фигуры, а не её части
        if (box.rot) {
          const a = (box.rot * Math.PI) / 180, cx0 = box.x + box.w / 2, cy0 = box.y + box.h / 2;
          const dx = q.x + q.w / 2 - cx0, dy = q.y + q.h / 2 - cy0;
          q.x = cx0 + dx * Math.cos(a) - dy * Math.sin(a) - q.w / 2; q.y = cy0 + dx * Math.sin(a) + dy * Math.cos(a) - q.h / 2;
        }
        push({ ...p.o, ...place({ ...q, rot: box.rot }), pad: 0, valign: one1 ? runs.valign : 'top', text: p.text, name: nm(snip(p.text)), ...(key ? { group: key } : {}) }, p.anim || anim);
      });
    }
    /* --- Таблицы, диаграммы, SmartArt --- */
    const el = (n, a = {}, c = []) => ({ n, a, c, t: '' });
    const clrEl = (f) => el('solidFill', {}, [el('srgbClr', { val: f.color.slice(1) }, f.op < 1 ? [el('alpha', { val: String(Math.round(f.op * 100000)) })] : [])]);
    function frame(e, cx, gs, anims) {
      const gd = at(e, 'graphic', 'graphicData');
      const u = String((gd || { a: {} }).a.uri);
      const b = boxOf(at(e, 'xfrm'), gs);
      if (!b) return;
      const from = objs.length;
      let ok = false;
      let why = 'встроенный объект';
      if (/table$/.test(u)) { why = 'таблица'; ok = table(at(gd, 'tbl'), b, cx); } else if (/\/chart$/.test(u)) {
        why = 'диаграмма';
        const r = cx.rs[(at(gd, 'chart') || { a: {} }).a['r:id']];
        ok = !!r && !!doc(r.to) && chart(kid(doc(r.to), 'chartSpace'), b, cx);
      } else if (/diagram$/.test(u)) { why = 'SmartArt'; ok = smart(gd, e, b, cx, gs); }
      if (!ok) { objs.length = from; hard.add(why); return; }
      const anim = whole(anims), key = 'g' + ++gid;
      for (let k = from; k < objs.length; k++) { if (!gs.length) objs[k].group = key; if (anim) objs[k].anim = JSON.parse(JSON.stringify(anim)); }
    }
    // PowerPoint хранит рядом со SmartArt его готовый рисунок — обычные фигуры
    function smart(gd, e, b, cx, gs) {
      const ids = at(gd, 'relIds');
      const dm = ids && cx.rs[ids.a['r:dm']];
      const ext = dm && all(doc(dm.to), 'dataModelExt')[0];
      const dr = (ext && cx.rs[ext.a.relId]) || null;
      const d = dr && doc(dr.to) && kid(doc(dr.to), 'drawing');
      if (!d) return false;
      const xf = at(e, 'xfrm'), o = at(xf, 'off').a, x = at(xf, 'ext').a, n = objs.length;
      walk(at(d, 'spTree'), { ...cx, rs: rels(dr.to) }, [{ x: N(o.x), y: N(o.y), w: N(x.cx), h: N(x.cy), cx: 0, cy: 0, sx: 1, sy: 1, rot: 0 }, ...gs], false);
      return objs.length > n;
    }
    function table(tbl, b, cx) {
      if (!tbl) return false;
      const pr = at(tbl, 'tblPr') || el('tblPr');
      const id = (at(pr, 'tableStyleId') || { t: '' }).t.trim();
      const ts = doc('ppt/tableStyles.xml');
      const sty = ts && all(ts, 'tblStyle').find((s) => s.a.styleId === id);
      const cols = (at(tbl, 'tblGrid') || { c: [] }).c.filter((c) => c.n === 'gridCol').map((c) => N(c.a.w));
      const rows = tbl.c.filter((r) => r.n === 'tr');
      if (!cols.length || !rows.length) return false;
      const hs = rows.map((r) => N(r.a.h));
      const kx = b.w / cols.reduce((x, y) => x + y, 0), sumH = hs.reduce((x, y) => x + y, 0);
      const ky = sumH ? Math.max(1, b.h / sumH) : 1;
      const xs = cols.reduce((l, w) => [...l, l[l.length - 1] + w * kx], [b.x]), ys = hs.reduce((l, h) => [...l, l[l.length - 1] + h * ky], [b.y]);
      const fOn = (k) => on(pr.a[k]);
      const edges = new Map();
      rows.forEach((tr, r) => tr.c.filter((c) => c.n === 'tc').forEach((tc, c) => {
        if (on(tc.a.hMerge) || on(tc.a.vMerge)) return;
        const cs = N(tc.a.gridSpan, 1), rs = N(tc.a.rowSpan, 1), lastR = r + rs >= rows.length, lastC = c + cs >= cols.length;
        const head = fOn('firstRow') ? 1 : 0, lead = fOn('firstCol') ? 1 : 0;
        // Какие части стиля таблицы действуют на ячейку — от общей к частной
        const parts = ['wholeTbl', fOn('bandRow') && (r >= head) && `band${((r - head) % 2) + 1}H`, fOn('bandCol') && (c >= lead) && `band${((c - lead) % 2) + 1}V`, fOn('firstCol') && c === 0 && 'firstCol', fOn('lastCol') && lastC && 'lastCol', fOn('firstRow') && r === 0 && 'firstRow', fOn('lastRow') && lastR && 'lastRow']
          .filter(Boolean).map((k) => at(sty, k)).filter(Boolean);
        const tp = at(tc, 'tcPr');
        let fill = null, ink = null, bold = false;
        const bd = {};
        for (const p of parts) {
          const f = at(p, 'tcStyle', 'fill') ? fillOf(at(p, 'tcStyle', 'fill'), cx) : at(p, 'tcStyle', 'fillRef') ? color(at(p, 'tcStyle', 'fillRef'), cx) && { type: 'color', ...color(at(p, 'tcStyle', 'fillRef'), cx) } : null;
          if (f) fill = f;
          const t = at(p, 'tcTxStyle');
          if (t) { const k = t.c.find((x) => CLR.has(x.n)); const q = k && color(k, cx); if (q) ink = q; if (t.a.b === 'on') bold = true; }
          for (const k of (at(p, 'tcStyle', 'tcBdr') || { c: [] }).c) bd[k.n] = at(k, 'ln') ? line(at(k, 'ln'), cx) : at(k, 'lnRef') && color(at(k, 'lnRef'), cx) ? { w: HY(9525), ...color(at(k, 'lnRef'), cx) } : null;
        }
        const own = tp && fillOf(tp, cx);
        if (own) fill = own;
        const side = (k, s, inner, outer) => { const x = at(tp, k); return x ? line(x, cx) : (outer ? bd[s] : bd[inner]) || null; };
        const E = { l: side('lnL', 'left', 'insideV', c === 0), r: side('lnR', 'right', 'insideV', lastC), t: side('lnT', 'top', 'insideH', r === 0), b: side('lnB', 'bottom', 'insideH', lastR) };
        const same4 = E.l && ['r', 't', 'b'].every((k) => JSON.stringify(E[k]) === JSON.stringify(E.l));
        const X0 = xs[c], X1 = xs[Math.min(c + cs, cols.length)], Y0 = ys[r], Y1 = ys[Math.min(r + rs, rows.length)];
        if (!same4) for (const [k, p] of [['l', [X0, Y0, X0, Y1]], ['r', [X1, Y0, X1, Y1]], ['t', [X0, Y0, X1, Y0]], ['b', [X0, Y1, X1, Y1]]]) if (E[k]) edges.set(p.map(Math.round).join(), { p, s: E[k] });
        const tx = at(tc, 'txBody') || el('txBody', {}, [el('p')]);
        const ba = { lIns: String(N(tp && tp.a.marL, 91440)), rIns: String(N(tp && tp.a.marR, 91440)), tIns: String(N(tp && tp.a.marT, 45720)), bIns: String(N(tp && tp.a.marB, 45720)), anchor: (tp && tp.a.anchor) || 't', vert: (tp && tp.a.vert) || 'horz' };
        const lvl = el('lvl1pPr', {}, [el('defRPr', bold ? { b: '1' } : {}, ink ? [clrEl(ink)] : [])]);
        const body = el('txBody', {}, [el('bodyPr', ba), el('lstStyle', {}, [lvl]), ...tx.c.filter((x) => x.n === 'p')]);
        const sp = el('sp', {}, [el('spPr', {}, [el('xfrm', {}, [el('off', { x: X0, y: Y0 }), el('ext', { cx: X1 - X0, cy: Y1 - Y0 })]), el('prstGeom', { prst: 'rect' })]), body]);
        const n = objs.length;
        shape(sp, cx, [], null, [], null);
        const tb = { r, c }, name = `Ячейка ${r + 1}:${c + 1}`;
        const st = same4 ? { w: r2(E.l.w / 2), color: E.l.color, op: E.l.op } : null;
        const fl = fill || { type: 'none' };
        if (objs.length === n + 1 && !objs[n].rot) Object.assign(objs[n], place({ x: X0, y: Y0, w: X1 - X0, h: Y1 - Y0, rot: 0 }), { fill: fl, name, tb, pad: HY(Math.min(Number(ba.lIns), Number(ba.tIns) * 2)), valign: { ctr: 'middle', b: 'bottom' }[ba.anchor] || 'top' }, st ? { stroke: st } : {});
        else {
          // Пустая ячейка — тоже блок текста: сюда можно писать. Несколько видов текста — подложка и текст поверх
          const many = objs.length > n;
          const box = { kind: many ? 'rect' : 'text', ...(many ? {} : { bind: 'static', text: '', size: PT(18), max: PT(18), align: 'left', valign: 'middle', font: th.fonts['+mn-lt'], tshadow: { on: false }, weight: bold ? 700 : 400, tfill: { type: 'color', color: ink ? ink.color : '#000000', op: 1 }, tb }), name, ...place({ x: X0, y: Y0, w: X1 - X0, h: Y1 - Y0, rot: 0 }), fill: fl, ...(st ? { stroke: st } : {}), shadow: { on: false } };
          objs.splice(n, 0, box);
        }
      }));
      for (const { p, s } of edges.values()) {
        const v = p[0] === p[2], len = v ? p[3] - p[1] : p[2] - p[0], mx = (p[0] + p[2]) / 2, my = (p[1] + p[3]) / 2;
        push({ kind: 'line', name: 'Линия таблицы', ...place({ x: mx - len / 2, y: my - 0.02 * H, w: len, h: 0.04 * H, rot: v ? 90 : 0 }), stroke: s });
      }
      return true;
    }
    function line(ln, cx) {
      const f = fillOf(ln, cx);
      return f && f.type === 'color' ? { w: Math.max(0.05, HY(N(ln.a.w, 12700))), color: f.color, op: f.op } : null;
    }

    // Диаграмма → фигуры и подписи: столбцы, полосы, линии, области, круговая, кольцевая. Данные — те, что сохранены в файле
    function chart(cs, b, cx) {
      const ch = at(cs, 'chart'), pa = at(ch, 'plotArea');
      if (!pa) return false;
      const plots = pa.c.filter((x) => /Chart$/.test(x.n));
      const KNOWN = /^(bar|bar3D|line|line3D|pie|pie3D|doughnut|area|area3D)Chart$/;
      if (!plots.length || plots.some((p) => !KNOWN.test(p.n))) return false;
      const val = (e, k) => { const x = at(e, k); return x && x.a.val; };
      const read = (e) => { const c = e && all(e, 'strCache').concat(all(e, 'numCache'), all(e, 'strLit'), all(e, 'numLit'))[0]; const l = []; if (c) { const n = N(val(c, 'ptCount')); for (let i = 0; i < n; i++) l.push(''); for (const p of c.c) if (p.n === 'pt') l[N(p.a.idx)] = (at(p, 'v') || { t: '' }).t; const f = (at(c, 'formatCode') || { t: '' }).t.replace(/\[[^\]]*\]|"[^"]*"/g, ''); if (/[dy]/i.test(f) && !/general/i.test(f)) return l.map((v) => (v === '' ? v : new Date(Math.round((N(v) - 25569) * 864e5)).toISOString().slice(0, 10).split('-').reverse().join('.'))); } return l; };
      const accent = (i) => { const c = toRgb(th.clr['accent' + ((i % 6) + 1)] || '4472c4'); const k = [1, 0.6, 1.35][Math.floor(i / 6) % 3]; return '#' + c.map((x) => hex2(k > 1 ? 1 - (1 - x) / k : x * k)).join(''); };
      const series = [];
      for (const p of plots) for (const s of p.c.filter((x) => x.n === 'ser')) {
        const f = at(s, 'spPr') && (fillOf(at(s, 'spPr'), cx) || null), idx = N(val(s, 'idx'), series.length);
        const lf = at(s, 'spPr', 'ln') && fillOf(at(s, 'spPr', 'ln'), cx);
        const solid = (x) => (x && x.type === 'color' ? x : x && x.type === 'gradient' ? { type: 'color', color: x.a, op: 1 } : null);
        series.push({ p, kind: p.n.replace(/(3D)?Chart$/, ''), name: read(at(s, 'tx'))[0] || '', cats: read(at(s, 'cat')), vals: read(at(s, 'val')).map((v) => (v === '' ? null : N(v, null))),
          fill: f && f.type !== 'none' ? f : { type: 'color', color: accent(idx), op: 1 }, ink: solid(lf) || solid(f) || { type: 'color', color: accent(idx), op: 1 }, lw: at(s, 'spPr', 'ln') ? N(at(s, 'spPr', 'ln').a.w, 28575) : 28575,
          pts: Object.fromEntries(s.c.filter((x) => x.n === 'dPt').map((d) => [val(d, 'idx'), fillOf(at(d, 'spPr') || el('x'), cx)]).filter((x) => x[1] && x[1].type !== 'none')), labels: [at(s, 'dLbls'), at(p, 'dLbls')].some((d) => d && (val(d, 'showVal') === '1' || val(d, 'showPercent') === '1')) });
      }
      if (!series.length || !series.some((s) => s.vals.some((v) => v != null))) return false;
      const tx1 = '#' + (th.clr[cx.map.tx1 || 'dk1'] || '000000');
      const style = (e, d) => { const s = { sz: d, fill: { type: 'color', color: tx1, op: 0.75 }, font: th.fonts['+mn-lt'], b: false }; for (const x of [at(cs, 'txPr'), e]) { const r = x && all(x, 'defRPr')[0]; if (r) readRun(r, cx, s); } return s; };
      const EM = 12700;
      const label = (text, x, y, w, h, st, align = 'center', valign = 'middle') => { if (String(text).trim()) push({ kind: 'text', bind: 'static', text: String(text), name: snip(String(text)), ...place({ x, y, w, h, rot: 0 }), pad: 0, font: st.font, size: PT(st.sz), max: PT(st.sz), min: 1, fit: 'shrink', lh: 1.15, weight: st.b ? 700 : 400, align, valign, tfill: st.fill, tshadow: { on: false }, fill: { type: 'none' } }); };
      const fmt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
      const pad = 0.02 * Math.min(b.w, b.h) + 60000;
      const A = { x: b.x + pad, y: b.y + pad, w: b.w - pad * 2, h: b.h - pad * 2 };
      const bgf = at(cs, 'spPr') && fillOf(at(cs, 'spPr'), cx);
      if (bgf && bgf.type !== 'none') push({ kind: 'rect', name: 'Фон диаграммы', ...place({ ...b, rot: 0 }), fill: bgf });
      // Заголовок
      const tt = at(ch, 'title');
      if ((tt || series.length === 1 || series.every((s) => s.kind === 'pie')) && val(ch, 'autoTitleDeleted') !== '1') { // один ряд без заголовка — PowerPoint пишет его имя сам
        const text = all((tt && at(tt, 'tx')) || el('x'), 't').map((x) => x.t).join('') || (series.length === 1 || /pie|dough/.test(series[0].kind) ? series[0].name : '');
        const st = style(tt, 18);
        if (text) { const h = st.sz * EM * 1.5; label(text, A.x, A.y, A.w, h, st); A.y += h + pad / 2; A.h -= h + pad / 2; }
      }
      const round = series.every((s) => s.kind === 'pie' || s.kind === 'doughnut');
      const cats = series.reduce((l, s) => (s.cats.length > l.length ? s.cats : l), []);
      const count = Math.max(cats.length, ...series.map((s) => s.vals.length));
      // Легенда
      const lg = at(ch, 'legend');
      if (lg) {
        const items = round ? cats.map((c, i) => [c, (series[0].pts[i]) || { type: 'color', color: accent(i), op: 1 }]) : series.map((s) => [s.name, s.kind === 'line' ? s.ink : s.fill]);
        const st = style(lg, 12), h = st.sz * EM * 1.5, q = st.sz * EM * 0.6, ws = items.map(([t]) => String(t).length * st.sz * EM * 0.58 + q * 3.2);
        const pos = val(lg, 'legendPos') || 'r';
        const mark = (x, y, f) => push({ kind: 'rect', name: 'Легенда', ...place({ x, y: y + (h - q) / 2, w: q, h: q, rot: 0 }), fill: f });
        if (pos === 'b' || pos === 't') {
          let x = A.x + Math.max(0, (A.w - ws.reduce((x1, y1) => x1 + y1, 0)) / 2);
          const y = pos === 'b' ? A.y + A.h - h : A.y;
          items.forEach(([t, f], i) => { mark(x, y, f); label(t, x + q * 1.5, y, ws[i] - q * 1.6, h, st, 'left'); x += ws[i]; });
          A.h -= h + pad / 2; if (pos === 't') A.y += h + pad / 2;
        } else {
          const w = Math.min(Math.max(...ws), A.w * 0.4), x = pos === 'l' ? A.x : A.x + A.w - w, y0 = A.y + (A.h - h * items.length) / 2;
          items.forEach(([t, f], i) => { mark(x, y0 + i * h, f); label(t, x + q * 1.5, y0 + i * h, w - q * 1.5, h, st, 'left'); });
          A.w -= w + pad; if (pos === 'l') A.x += w + pad;
        }
      }
      if (round) {
        const s = series[0], sum = s.vals.reduce((x, v) => x + Math.abs(v || 0), 0) || 1, d = Math.min(A.w, A.h), x = A.x + (A.w - d) / 2, y = A.y + (A.h - d) / 2;
        const hole = s.kind === 'doughnut' ? N(val(s.p, 'holeSize'), 50) / 100 : 0, st = style(at(s.p, 'dLbls'), 12);
        let a = N(val(s.p, 'firstSliceAng')) - 90;
        s.vals.forEach((v, i) => {
          const da = (Math.abs(v || 0) / sum) * 360;
          if (!da) return;
          const full = da > 359.9, D = (q) => Math.round(q * 60000);
          const g = full ? Shapes.make(hole ? 'donut' : 'dodecagon', d, d, hole ? () => ((1 - hole) / 2) * 100000 : undefined) : Shapes.make(hole ? 'blockArc' : 'pie', d, d, (k, df) => (k === 'adj1' ? D(a) : k === 'adj2' ? D(a + da) : k === 'adj3' ? ((1 - hole) / 2) * 100000 : df));
          const o = { name: String(cats[i] || 'Сектор'), ...place({ x, y, w: d, h: d, rot: 0 }), fill: s.pts[i] || { type: 'color', color: accent(i), op: 1 }, stroke: { w: 0.15, color: '#ffffff', op: 1 } };
          push(full && !hole ? { kind: 'ellipse', ...o } : { kind: 'poly', ...o, shape: 'custom', pts: g.rings[0], rings: g.rings, lines: [] });
          if (s.labels) { const m = ((a + da / 2) * Math.PI) / 180, r = (d / 2) * (hole ? (1 + hole) / 2 : 0.65), w = d * 0.3, h = st.sz * EM * 1.4; label(val(at(s.p, 'dLbls') || el('x'), 'showPercent') === '1' || all(s.p, 'showPercent').some((z) => z.a.val === '1') ? Math.round((Math.abs(v) / sum) * 100) + '%' : fmt(v), x + d / 2 + Math.cos(m) * r - w / 2, y + d / 2 + Math.sin(m) * r - h / 2, w, h, st); }
          a += da;
        });
        return true;
      }
      // Оси: «круглые» деления
      const flat = series.some((s) => s.kind === 'bar' && val(s.p, 'barDir') === 'bar');
      const group = (s) => val(s.p, 'grouping') || 'standard';
      const pile = (s) => /tacked$/.test(group(s));
      const share = series.some((s) => group(s) === 'percentStacked');
      const tot = (i) => series.filter(pile).reduce((x, s) => x + Math.abs(s.vals[i] || 0), 0) || 1;
      const num = (s, i) => (group(s) === 'percentStacked' ? ((s.vals[i] || 0) / tot(i)) * 100 : s.vals[i]);
      let hi = 0, lo = 0;
      for (let i = 0; i < count; i++) { let up = 0, dn = 0; for (const s of series) { const v = num(s, i) || 0; if (pile(s)) { if (v > 0) up += v; else dn += v; } else { hi = Math.max(hi, v); lo = Math.min(lo, v); } } hi = Math.max(hi, up); lo = Math.min(lo, dn); }
      const va = at(pa, 'valAx'), ca = at(pa, 'catAx') || at(pa, 'dateAx');
      const smx = val(at(va, 'scaling'), 'max'), smn = val(at(va, 'scaling'), 'min');
      const raw1 = (hi - lo || 1) / 7, m10 = 10 ** Math.floor(Math.log10(raw1)), step = N(val(va, 'majorUnit')) || [1, 2, 5, 10].map((k) => k * m10).find((k) => k >= raw1 * 0.999);
      const top = smx != null ? N(smx) : share ? 100 : Math.ceil((hi * 1.05) / step) * step || step, low = smn != null ? N(smn) : lo < 0 ? Math.floor((lo * 1.05) / step) * step : 0;
      const sv = style(at(va, 'txPr'), 12), sc = style(at(ca, 'txPr'), 12);
      const showV = va && val(va, 'delete') !== '1', showC = ca && val(ca, 'delete') !== '1';
      const ticks = [];
      for (let v = low; v <= top + step / 1e6 && ticks.length < 40; v += step) ticks.push(v);
      const tick = (v) => fmt(v) + (share ? '%' : '');
      const vw = Math.max(...ticks.map((v) => tick(v).length)) * sv.sz * EM * 0.6 + pad / 2, ch1 = sc.sz * EM * 1.5, cw = Math.min(A.w * 0.3, Math.max(1, ...cats.map((c) => String(c).length)) * sc.sz * EM * 0.58 + pad / 2);
      if (showV) { if (flat) A.h -= sv.sz * EM * 1.5; else { A.x += vw; A.w -= vw; } }
      if (showC) { if (flat) { A.x += cw; A.w -= cw; } else A.h -= ch1; }
      const V = (v) => (flat ? A.x + ((v - low) / (top - low)) * A.w : A.y + A.h - ((v - low) / (top - low)) * A.h);
      const gl = at(va, 'majorGridlines') && ((at(va, 'majorGridlines', 'spPr', 'ln') && line(at(va, 'majorGridlines', 'spPr', 'ln'), cx)) || { w: 0.12, color: '#d9d9d9', op: 1 });
      const bar = (x, y, w, h, o) => push({ kind: 'rect', ...place({ x, y, w, h, rot: 0 }), ...o });
      for (const v of ticks) {
        const q = V(v), t = gl ? (gl.w / 100) * H : 0;
        if (gl) { if (flat) bar(q - t / 2, A.y, t, A.h, { name: 'Сетка', fill: { type: 'color', color: gl.color, op: gl.op } }); else bar(A.x, q - t / 2, A.w, t, { name: 'Сетка', fill: { type: 'color', color: gl.color, op: gl.op } }); }
        if (showV) { const h = sv.sz * EM * 1.4; if (flat) label(tick(v), q - vw, A.y + A.h, vw * 2, h, sv); else label(tick(v), A.x - vw, q - h / 2, vw - pad / 2, h, sv, 'right'); }
      }
      const slot = (flat ? A.h : A.w) / count;
      const revC = flat && val(at(ca, 'scaling'), 'orientation') !== 'maxMin'; // у полос первая категория — внизу
      const pos = (i) => (revC ? count - 1 - i : i);
      if (showC) cats.forEach((c, i) => { if (flat) label(c, A.x - cw, A.y + pos(i) * slot, cw - pad / 2, slot, sc, 'right'); else label(c, A.x + i * slot, A.y + A.h, slot, ch1, sc, 'center', 'middle'); });
      const sl = style(null, 12);
      const bars = series.filter((s) => s.kind === 'bar'), base = new Map();
      const packs = bars.length && pile(bars[0]) ? 1 : bars.length;
      const gap = bars.length ? N(val(bars[0].p, 'gapWidth'), 150) / 100 : 0, over = packs > 1 ? N(val(bars[0].p, 'overlap')) / 100 : 0;
      const bw = bars.length ? slot / (packs - (packs - 1) * over + gap) : 0;
      for (const s of series.filter((x) => x.kind === 'area')) {
        const P1 = s.vals.map((v, i) => [(A.x + (count > 1 ? (i / (count - 1)) * A.w : 0)), V((num(s, i) || 0) + (pile(s) ? base.get('a' + i) || 0 : 0))]);
        const P0 = s.vals.map((v, i) => [P1[i][0], V(pile(s) ? base.get('a' + i) || 0 : Math.max(0, low))]).reverse();
        if (pile(s)) s.vals.forEach((v, i) => base.set('a' + i, (base.get('a' + i) || 0) + (num(s, i) || 0)));
        const ring = [...P1, ...P0].map(([x, y]) => [r2((x - A.x) / A.w), r2((y - A.y) / A.h)]);
        push({ kind: 'poly', name: s.name || 'Область', ...place({ ...A, rot: 0 }), shape: 'custom', pts: ring, rings: [ring], lines: [], fill: s.fill });
      }
      bars.forEach((s, k) => s.vals.forEach((v0, i) => {
        const v = num(s, i);
        if (v == null) return;
        const key = (v < 0 ? 'n' : 'p') + i, from = pile(s) ? base.get(key) || 0 : 0;
        if (pile(s)) base.set(key, from + v);
        const p0 = V(clamp(from, low, top)), p1 = V(clamp(from + v, low, top)), t = pos(i) * slot + (slot * 1 - bw * (packs - (packs - 1) * over)) / 2 + (packs > 1 ? (revC ? packs - 1 - k : k) * bw * (1 - over) : 0);
        const o = { name: `${s.name} ${cats[i] || ''}`.trim().slice(0, 40) || 'Столбец', fill: s.pts[i] || s.fill };
        if (flat) bar(Math.min(p0, p1), A.y + t, Math.abs(p1 - p0), bw, o); else bar(A.x + t, Math.min(p0, p1), bw, Math.abs(p1 - p0), o);
        if (s.labels) { const h = sl.sz * EM * 1.4; if (flat) label(fmt(v0), pile(s) ? Math.min(p0, p1) : p1 + pad / 3, A.y + t + bw / 2 - h / 2, pile(s) ? Math.abs(p1 - p0) : vw * 1.5, h, sl, pile(s) ? 'center' : 'left'); else label(fmt(v0), A.x + t - bw / 2, pile(s) ? (p0 + p1) / 2 - h / 2 : p1 - h, bw * 2, h, sl); }
      }));
      for (const s of series.filter((x) => x.kind === 'line')) {
        const segs = [[]];
        s.vals.forEach((v0, i) => { let v = num(s, i); if (v0 == null) { segs.push([]); return; } if (pile(s)) { v += base.get('l' + i) || 0; base.set('l' + i, v); } segs[segs.length - 1].push([A.x + (i + 0.5) * slot, V(v)]); });
        const lines = segs.filter((l) => l.length > 1).map((l) => l.map(([x, y]) => [r2((x - A.x) / A.w), r2((y - A.y) / A.h)]));
        if (lines.length) push({ kind: 'poly', name: s.name || 'Линия', ...place({ ...A, rot: 0 }), shape: 'custom', pts: [], rings: [], lines, fill: { type: 'none' }, stroke: { w: HY(s.lw), color: s.ink.color, op: s.ink.op } });
        const q = s.lw * 2.6;
        if (val(at(s.p, 'ser') && s.p.c.find((x) => x.n === 'ser' && read(at(x, 'tx'))[0] === s.name), 'marker') !== 'none' && !all(s.p, 'symbol').some((x) => x.a.val === 'none')) for (const [x, y] of segs.flat()) push({ kind: 'ellipse', name: 'Точка', ...place({ x: x - q / 2, y: y - q / 2, w: q, h: q, rot: 0 }), fill: s.ink });
        if (s.labels) segs.flat().forEach(([x, y], i) => { const h = sl.sz * EM * 1.4; label(fmt(s.vals.filter((z) => z != null)[i]), x - slot / 2, y - h - q / 2, slot, h, sl); });
      }
      return true;
    }
    const snip = (t) => plain(t).replace(/\s+/g, ' ').trim().slice(0, 24) || 'Текст';

    /* --- Текст фигуры → части: { text, o — оформление, anim, gap, line, height(w), widest } --- */
    function text(e, lp, mp, cx, ph, anims) {
      const tb = at(e, 'txBody');
      const bodies = [at(mp, 'txBody', 'bodyPr'), at(lp, 'txBody', 'bodyPr'), at(tb, 'bodyPr')].filter(Boolean);
      const ba = Object.assign({}, ...bodies.map((x) => x.a));
      const auto = at(tb, 'bodyPr', 'normAutofit');
      const scale = auto ? pct(auto.a.fontScale, 1) : 1;
      const squeeze = auto ? pct(auto.a.lnSpcReduction, 0) : 0;
      const kindOf = ph ? (same(ph.a.type) === 'title' ? 'titleStyle' : same(ph.a.type) === 'body' ? 'bodyStyle' : 'otherStyle') : '';
      const chain = [[defText, cxM], [kindOf && at(mas, 'txStyles', kindOf), cxM], [at(mp, 'txBody', 'lstStyle'), cxM], [at(lp, 'txBody', 'lstStyle'), cxL]];
      const nums = {};
      const paras = [];
      const list = tb.c.filter((x) => x.n === 'p');
      list.forEach((p, pi) => {
        const pp = at(p, 'pPr');
        const lvl = N(pp && pp.a.lvl);
        const st = { sz: 18, fill: { type: 'color', color: '#' + (th.clr[cx.map.tx1 || 'dk1'] || '000000'), op: 1 }, font: th.fonts['+mn-lt'], algn: 'l', marL: 0, bu: '' };
        const add = (l, c) => { if (l) { readPara(at(l, 'defPPr'), c, st); readPara(at(l, `lvl${lvl + 1}pPr`), c, st); } };
        chain.forEach(([l, c]) => add(l, c));
        const fref = at(e, 'style', 'fontRef');
        if (fref) { const c = color(fref, cx); if (c) st.fill = { type: 'color', ...c }; if (fref.a.idx === 'major') st.font = th.fonts['+mj-lt']; }
        add(at(tb, 'lstStyle'), cx);
        readPara(pp, cx, st);
        const runs = [];
        for (const r of p.c) {
          if (r.n === 'br') { runs.push({ t: '\n', s: readRun(at(r, 'rPr'), cx, { ...st }) }); continue; }
          if (r.n !== 'r' && r.n !== 'fld') { if (r.n === 'AlternateContent' || r.n === 'm') hard.add('формула'); continue; }
          const s = readRun(at(r, 'rPr'), cx, { ...st });
          if (at(r, 'rPr', 'hlinkClick') && !at(r, 'rPr', 'solidFill') && th.clr.hlink) { s.fill = { type: 'color', color: '#' + th.clr.hlink, op: 1 }; s.u = true; }
          let t = (at(r, 't') || { t: '' }).t.replace(/\u000b/g, '\n').replace(/\t/g, '\u00a0\u00a0\u00a0\u00a0');
          if (r.n === 'fld' && r.a.type === 'slidenum') t = String(no);
          if (s.cap === 'all') t = t.toUpperCase();
          if (t) runs.push({ t, s });
        }
        const len = runs.reduce((n, r) => n + r.t.trim().length, 0);
        // Главный вид абзаца — у большинства букв; остальные отличаются только жирным, курсивом и подчёркиванием
        const main = {};
        for (const k of ['sz', 'fill', 'font', 'b', 'i', 'u', 's', 'sh', 'ol', 'spc']) {
          const w = new Map();
          for (const r of runs) { const id = JSON.stringify(r.s[k] === undefined ? null : r.s[k]); w.set(id, (w.get(id) || 0) + r.t.trim().length + 0.001); }
          const top = [...w].sort((a, b) => b[1] - a[1])[0];
          const end = readRun(at(p, 'endParaRPr'), cx, { ...st });
          main[k] = top ? JSON.parse(top[0]) : end[k];
          if (w.size > 1 && k === 'font') lost.add('разные шрифты в одном абзаце');
          // Жирный не у всех букв: основа обычная, остальное — тегом
          if (['b', 'i', 'u'].includes(k) && w.size > 1) main[k] = false;
        }
        let t = '';
        for (const r of runs) {
          const tags = ['b', 'i', 'u'].filter((k) => r.s[k] && !main[k] && r.t.trim());
          let x = tags.map((k) => `<${k}>`).join('') + r.t + tags.slice().reverse().map((k) => `</${k}>`).join('');
          // Слова другого цвета и размера
          const col = (f) => f && (f.type === 'gradient' ? f.a : f.color);
          if (r.t.trim() && col(r.s.fill) !== col(main.fill)) x = `<c=${col(r.s.fill)}>${x}</c>`;
          const k = main.sz ? Math.round((r.s.sz / main.sz) * 100) / 100 : 1;
          if (r.t.trim() && k !== 1 && k > 0) x = `<s=${k}>${x}</s>`;
          t += x;
        }
        let bu = '';
        for (const k of Object.keys(nums)) if (Number(k) > lvl) delete nums[k];
        if (len && st.bu) {
          if (st.bu.num) { nums[lvl] = nums[lvl] == null ? st.bu.from : nums[lvl] + 1; bu = number(nums[lvl], st.bu.num); } else bu = /[\u2013\u2014\-–—]/.test(st.bu) ? '–' : '•';
        } else if (len) delete nums[lvl];
        if (bu) t = '\u00a0'.repeat(lvl * 4) + bu + '\u00a0' + t;
        const own = animOf(anims.filter((x) => x.st != null && pi >= x.st && pi <= x.end));
        paras.push({ t, len, main, st, own });
      });
      while (paras.length > 1 && !paras[paras.length - 1].len) paras.pop();

      // Соседние абзацы одного вида и с одной анимацией — одна часть; пустые — к предыдущей
      const keyOf = (p) => JSON.stringify([p.main.sz, p.main.fill, p.main.font, p.main.b, p.st.algn, p.own || null]);
      const groups = [];
      for (const p of paras) {
        const g = groups[groups.length - 1];
        if (g && (!p.len || keyOf(p) === g.key)) g.list.push(p);
        else if (g && !g.list.some((x) => x.len)) { g.list.push(p); g.key = keyOf(p); g.head = p; } else groups.push({ key: keyOf(p), head: p, list: [p] });
      }
      // Слишком пёстро — одним блоком (если анимации не по абзацам)
      if (groups.length > 12 && !paras.some((p) => p.own)) { lost.add('разный вид абзацев'); groups[0].list = paras; groups.length = 1; }

      const EM = (v) => v * 12700; // пункты → EMU
      const parts = groups.map((g) => {
        const m = g.head.main, st = g.head.st;
        const size = Math.max(1, (m.sz || 18) * scale);
        const ln = st.ln ? (st.ln.pts ? st.ln.pts / size : Math.max(0.5, st.ln.pct - squeeze) * 1.2) : 1.2;
        const space = (x) => (x ? (x.pts != null ? x.pts * scale : x.pct * size * 1.2) : 0);
        const between = space(st.spcBef) + space(st.spcAft);
        const txt = g.list.map((p) => p.t).join('\n').replace(/\n+$/, '');
        const count = (w) => lineCount(plain(txt), EM(size), w, m.b);
        // Отступы между абзацами у нас не хранятся — раздаём их строкам
        const rows = Math.max(1, count((st && box0(e, lp, mp).w) || W));
        const lh = ln + (g.list.length > 1 ? (between * (g.list.length - 1)) / size / rows : 0);
        return {
          text: txt, line: EM(size) * lh, gap: EM(space(st.spcBef)), widest: Math.max(...plain(txt).split('\n').map((x) => x.length)) * EM(size) * 0.58,
          height: (w) => count(w) * EM(size) * lh,
          anim: g.head.own || null,
          o: {
            kind: 'text', bind: 'static', font: m.font || 'Calibri', size: PT(size), max: PT(size), min: Math.min(1, PT(size)), fit: 'shrink', weight: m.b ? 700 : 400, italic: !!m.i, underline: !!m.u, strike: !!m.s,
            align: { ctr: 'center', r: 'right', just: 'justify', dist: 'justify' }[st.algn] || 'left', lh: r2(lh), ls: m.spc ? r2(m.spc / size) : 0,
            tfill: m.fill || { type: 'color', color: '#000000', op: 1 }, tshadow: sh(m.sh), fill: { type: 'none' },
            ...(m.ol ? { tstroke: { w: HY(m.ol.w) / 2, color: m.ol.color, op: m.ol.op } } : {}),
          },
        };
      });
      const ins = (k, d) => N(ba[k], d);
      return {
        parts, valign: { ctr: 'middle', b: 'bottom' }[ba.anchor] || 'top', nowrap: ba.wrap === 'none',
        turn: ba.vert === 'vert270' ? -90 : ba.vert && ba.vert !== 'horz' && ba.vert !== 'wordArtVert' ? 90 : 0,
        ins: { l: ins('lIns', 91440), r: ins('rIns', 91440), t: ins('tIns', 45720), b: ins('bIns', 45720) },
      };
    }
    const box0 = (e, lp, mp) => { const b = boxOf(at(e, 'spPr', 'xfrm'), []) || boxOf(at(lp, 'spPr', 'xfrm'), []) || boxOf(at(mp, 'spPr', 'xfrm'), []); return { w: b ? Math.max(1, b.w - 182880) : 0 }; };

    const bg = background();
    const showM = !(lay && lay.a.showMasterSp === '0') && sld.a.showMasterSp !== '0';
    if (showM) walk(at(mas, 'cSld', 'spTree'), cxM, [], false);
    if (sld.a.showMasterSp !== '0') walk(at(lay, 'cSld', 'spTree'), cxL, [], false);
    walk(at(sld, 'cSld', 'spTree'), cxS, [], true);
    const anyText = objs.find((o) => o.kind === 'text');
    return { name: (title || (anyText ? plain(anyText.text).replace(/\s+/g, ' ').trim() : '')).slice(0, 60), hidden: sld.a.show === '0', bg, objs, trans: transition(sld), hard: [...hard], lost: [...lost] };
  }
}

module.exports = { parse, xml, color };
