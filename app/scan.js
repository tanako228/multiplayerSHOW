/* «Добавить ноты» (приложение группы): меню из трёх пунктов и свой сканер документов.
   Меню (#scMenu): «Сделать фото» — системная камера (input capture), «Из файлов» — фото или PDF (несколько),
   «Сканировать документ» — сканер ниже. Готовые файлы отдаются тому, кто открыл меню (Scan.pick(cb)): в окне нот —
   Sheets addFiles, в окне правки песни — SongEd addSheets; дальше всё как с обычным фото (сжатие, программа, группа).
   Сканер (#scDlg) — без библиотек: родные сканеры (ML Kit, VisionKit) из веб-приложения не вызвать.
   - Камера — getUserMedia (задняя, непрерывная фокусировка). Вспышка — фонарик камеры (torch), если телефон даёт.
     Снимок — ImageCapture.takePhoto (полное разрешение, Android Chrome; поворот сверяется с видео), иначе кадр видео.
     Камеры нет (простой http, не дали доступ) — снимок системной камерой или из галереи, дальше те же шаги.
   - Поиск листа (findQuad): кадр уменьшен и размыт; кандидаты — самая большая светлая область (порог Оцу: лист светлее
     стола) и крупные замкнутые контуры по перепадам яркости (лист на светлом столе); у каждого — выпуклая оболочка →
     четырёхугольник наибольшей площади; побеждает тот, чьи стороны лучше лежат на перепадах (support).
     На снимке стороны уточняются (refine): вдоль каждой ищется самый резкий переход «стол → лист», по точкам —
     прямая, углы — пересечения прямых; рамка чуть наружу — край листа не срезается (лишняя полоска стола потом
     стирается: cleanEdges). Вживую — рамка поверх видео; стоит ~1 с — автоснимок (mps.scanAuto).
   - Углы и середины сторон перетаскиваются пальцем, под пальцем лупа; «Весь кадр» / «Найти лист».
   - Выпрямление — гомография по 4 углам (warp); пропорции листа — по перспективе (aspect), близкие к A4/Letter —
     ровно они; кадр больше нужного сначала уменьшается браузером (тонкие линии нотного стана не рвутся).
   - Обработка (enhance): свет листа — по клеткам (самое светлое, сглажено), пиксель делится на свет — тени и засветы
     уходят. «Убрать блики» — ещё и уровень чернил по клеткам (самое тёмное): где блик съел контраст, он растягивается
     обратно. «＋ Кадр от бликов» — второй снимок под другим углом: кадры выпрямляются в одну страницу,
     совмещаются по участкам листа (гомография, align), в каждом месте берётся кадр, где ноты контрастнее (mergeFlats).
     HDR: сразу за снимком — кадр с выдержкой −2 (darkFrame), сливается так же: засвеченные места берутся из него.
     Яркость перед этим сглажена 3×3 (smooth3) — шум и фактура бумаги не дают серых точек. «Убрать пыль» (Ч/Б, серый):
     крошки и одинокие пятнышки на чистом поле, бледные разводы без чёрного стираются (despeckle); точки у нот остаются.
     Режимы «Ч/Б», «Серый», «Цвет», «Оригинал»; «Светлее/Темнее»; поворот на 90°. Выбор помнится (mps.scan*).
   - Страниц сколько угодно: «Ещё страница» / «Готово»; лента страниц снизу: открыть, поправить углы, переснять,
     удалить. Страницы хранятся как JPEG (кадры и результат) — память телефона не забивается. */
'use strict';
const Scan = (() => {
  const OUT_MAX = 2400;   // длинная сторона готовой страницы (больше программа всё равно не хранит)
  const SRC_MAX = 3600;   // снимок уменьшаем до этого
  const DET_LIVE = 180;   // ширина кадра для поиска вживую
  const DET_SHOT = 480;   // ширина для поиска на снимке
  const REF_W = 1400;     // ширина для уточнения сторон
  const A4 = Math.SQRT2, LETTER = 11 / 8.5;
  let onFiles = null;     // кому отдать файлы
  let S = null;           // открытый сканер

  const ls = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* нет хранилища */ } },
  };
  const tr = (s) => (typeof I18n !== 'undefined' && I18n.t ? I18n.t(s) : s); // I18n — const, на window его нет
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#aa7452';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ----- Меню «Добавить ноты» ----- */

  // cb(files) — файлы выбраны (фото, PDF или сканы); pdf: false — только картинки
  function pick(cb, o = {}) {
    onFiles = cb;
    $('scFiles').accept = o.pdf === false ? 'image/*' : 'image/*,application/pdf,.pdf';
    $('scMenu').showModal();
  }
  const give = (files) => { const cb = onFiles; if (cb && files.length) cb(files); };
  function wireMenu() {
    $('scMenuX').onclick = () => $('scMenu').close();
    // input — внутри открытого окна (за модальным окном элементы «неживые»), окно закрываем уже после щелчка
    $('scOptCam').onclick = () => { $('scCam').click(); $('scMenu').close(); };
    $('scOptFiles').onclick = () => { $('scFiles').click(); $('scMenu').close(); };
    $('scOptScan').onclick = () => { $('scMenu').close(); open(); };
    for (const id of ['scCam', 'scFiles']) {
      $(id).onchange = () => { const l = [...$(id).files]; $(id).value = ''; give(l); };
    }
  }

  /* ----- Поиск листа на кадре ----- */

  // Серое изображение шириной dw из картинки/видео
  function grayOf(src, sw, sh, dw) {
    dw = Math.max(8, Math.round(dw));
    const dh = Math.max(1, Math.round(dw * sh / sw));
    const c = document.createElement('canvas');
    c.width = dw; c.height = dh;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, dw, dh);
    const d = g.getImageData(0, 0, dw, dh).data;
    const out = new Uint8Array(dw * dh);
    for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    return { g: out, w: dw, h: dh };
  }
  // Размытие окном (2r+1)² — по строкам и столбцам
  function blur(a, w, h, r) {
    const t = new Uint8Array(a.length), o = new Uint8Array(a.length), n = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      let s = 0;
      const row = y * w;
      for (let x = -r; x <= r; x++) s += a[row + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        t[row + x] = s / n;
        s += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        o[y * w + x] = s / n;
        s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x];
      }
    }
    return o;
  }
  function otsu(a) {
    const hist = new Float64Array(256);
    for (let i = 0; i < a.length; i++) hist[a[i]]++;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0, t = 128;
    for (let i = 0; i < 256; i++) {
      wB += hist[i];
      if (!wB) continue;
      const wF = a.length - wB;
      if (!wF) break;
      sB += i * hist[i];
      const mB = sB / wB, mF = (sum - sB) / wF;
      const v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; t = i; }
    }
    return t;
  }
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  function hull(pts) {
    pts.sort((a, b) => a.x - b.x || a.y - b.y);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    lo.pop(); up.pop();
    return lo.concat(up);
  }
  const triA = (a, b, c) => Math.abs(cross(a, b, c)) / 2;
  const quadA = (q) => triA(q[0], q[1], q[2]) + triA(q[0], q[2], q[3]);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mid = (q) => ({ x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4, y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4 });
  // Углы по часовой, первый — верхний левый
  function order(q) {
    const c = mid(q);
    const s = q.slice().sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
    let k = 0;
    for (let i = 1; i < 4; i++) if (s[i].x + s[i].y < s[k].x + s[k].y) k = i;
    return [0, 1, 2, 3].map((i) => s[(k + i) % 4]);
  }
  // Четырёхугольник наибольшей площади из вершин оболочки: начать с крайних точек, уточнять по одной
  function quadOf(H) {
    const n = H.length;
    if (n < 4) return null;
    const arg = (f) => { let k = 0; for (let i = 1; i < n; i++) if (f(H[i]) > f(H[k])) k = i; return k; };
    const id = [...new Set([arg((p) => -p.x - p.y), arg((p) => p.x - p.y), arg((p) => p.x + p.y), arg((p) => p.y - p.x)])];
    while (id.length < 4) { // крайние совпали — добрать равномерно по оболочке
      const k = (id[id.length - 1] + Math.max(1, Math.floor(n / 4))) % n;
      if (id.includes(k)) break;
      id.push(k);
    }
    if (id.length < 4) return null;
    id.sort((a, b) => a - b);
    for (let it = 0; it < 4; it++) {
      let moved = false;
      for (let k = 0; k < 4; k++) {
        const a = id[(k + 3) % 4], b = id[(k + 1) % 4];
        let best = id[k], bestA = triA(H[a], H[id[k]], H[b]);
        for (let i = (a + 1) % n; i !== b; i = (i + 1) % n) {
          const v = triA(H[a], H[i], H[b]);
          if (v > bestA + 1e-9) { bestA = v; best = i; }
        }
        if (best !== id[k]) { id[k] = best; moved = true; }
      }
      if (!moved) break;
    }
    return order(id.map((i) => H[i]));
  }
  // Годится ли как лист: выпуклый, не слишком острые углы, не крошечный
  function sane(q, w, h) {
    if (!q || quadA(q) < w * h * 0.08) return false;
    for (let k = 0; k < 4; k++) {
      if (cross(q[k], q[(k + 1) % 4], q[(k + 2) % 4]) <= 0) return false;
      const a = q[(k + 3) % 4], p = q[k], c = q[(k + 1) % 4];
      const v1x = a.x - p.x, v1y = a.y - p.y, v2x = c.x - p.x, v2y = c.y - p.y;
      const cos = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1);
      if (Math.abs(cos) > 0.8) return false;
    }
    return true;
  }
  // Метки связных областей маски m (4 соседа): [{ L, n, cx, cy, x0, y0, x1, y1 }]
  function regions(m, w, h, lab) {
    const st = new Int32Array(w * h), out = [];
    let L = 0;
    for (let s0 = 0; s0 < m.length; s0++) {
      if (!m[s0] || lab[s0]) continue;
      L++;
      let sp = 0, n = 0, sx = 0, sy = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
      st[sp++] = s0; lab[s0] = L;
      while (sp) {
        const i = st[--sp];
        n++;
        const x = i % w, y = (i - x) / w;
        sx += x; sy += y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && m[i - 1] && !lab[i - 1]) { lab[i - 1] = L; st[sp++] = i - 1; }
        if (x < w - 1 && m[i + 1] && !lab[i + 1]) { lab[i + 1] = L; st[sp++] = i + 1; }
        if (y > 0 && m[i - w] && !lab[i - w]) { lab[i - w] = L; st[sp++] = i - w; }
        if (y < h - 1 && m[i + w] && !lab[i + w]) { lab[i + w] = L; st[sp++] = i + w; }
      }
      out.push({ L, n, cx: sx / n, cy: sy / n, x0, y0, x1, y1 });
    }
    return out;
  }
  // Крайние точки области L по строкам → четырёхугольник
  function quadOfRegion(lab, w, h, r) {
    const pts = [];
    for (let y = r.y0; y <= r.y1; y++) {
      let a = -1, b = -1;
      for (let x = r.x0; x <= r.x1; x++) if (lab[y * w + x] === r.L) { if (a < 0) a = x; b = x; }
      if (a >= 0) pts.push({ x: a, y: y + 0.5 }, { x: b + 1, y: y + 0.5 });
    }
    return quadOf(hull(pts));
  }
  // Насколько стороны четырёхугольника лежат на перепадах яркости (0…1)
  function support(q, mag, t, w, h) {
    let hit = 0, all = 0;
    for (let k = 0; k < 4; k++) {
      const a = q[k], b = q[(k + 1) % 4];
      for (let i = 1; i < 24; i++) {
        const f = 0.04 + 0.92 * i / 24, x = Math.round(a.x + (b.x - a.x) * f), y = Math.round(a.y + (b.y - a.y) * f);
        all++;
        let ok = false;
        for (let dy = -2; dy <= 2 && !ok; dy++) for (let dx = -2; dx <= 2 && !ok; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h && mag[yy * w + xx] > t) ok = true;
        }
        // сторона по краю кадра (лист больше кадра) — тоже годится
        if (!ok && (x <= 2 || y <= 2 || x >= w - 3 || y >= h - 3)) ok = true;
        if (ok) hit++;
      }
    }
    return hit / all;
  }
  // Лист на сером изображении → 4 угла (в его пикселях) или null
  function findQuad(G) {
    const { w, h } = G;
    const b = blur(blur(G.g, w, h, 1), w, h, 1);
    // перепады яркости (Собель)
    const mag = new Uint16Array(w * h);
    const hist = new Uint32Array(1024);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = b[i - w + 1] + 2 * b[i + 1] + b[i + w + 1] - b[i - w - 1] - 2 * b[i - 1] - b[i + w - 1];
      const gy = b[i + w - 1] + 2 * b[i + w] + b[i + w + 1] - b[i - w - 1] - 2 * b[i - w] - b[i - w + 1];
      const v = Math.min(1023, Math.abs(gx) + Math.abs(gy));
      mag[i] = v; hist[v]++;
    }
    let acc = 0, et = 1023;
    for (let v = 1023; v > 0; v--) { acc += hist[v]; if (acc > w * h * 0.1) { et = v; break; } }
    // край листа на светлом столе слабее нот — порог для контуров ниже «самых сильных 10 %»
    et = Math.max(26, Math.round(et * 0.4));
    const cands = [];
    // 1) светлая область (лист светлее стола); одна клетка «съедается» — тонкие перемычки к бликам рвутся
    const t = otsu(b);
    const m = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      m[i] = b[i] > t && b[i - 1] > t && b[i + 1] > t && b[i - w] > t && b[i + w] > t ? 1 : 0;
    }
    for (let x = 0; x < w; x++) { m[x] = b[x] > t ? 1 : 0; m[(h - 1) * w + x] = b[(h - 1) * w + x] > t ? 1 : 0; }
    for (let y = 0; y < h; y++) { m[y * w] = b[y * w] > t ? 1 : 0; m[y * w + w - 1] = b[y * w + w - 1] > t ? 1 : 0; }
    const lab = new Int32Array(w * h);
    for (const r of regions(m, w, h, lab).filter((r) => r.n > w * h * 0.08).sort((a, c) => c.n - a.n).slice(0, 3)) {
      const q = quadOfRegion(lab, w, h, r);
      if (q && r.n / quadA(q) > 0.75) cands.push(q);
    }
    // 2) контуры: перепады, утолщённые на клетку; крупные связные — кандидаты (лист на светлом столе)
    const e = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      e[i] = mag[i] > et || mag[i - 1] > et || mag[i + 1] > et || mag[i - w] > et || mag[i + w] > et ? 1 : 0;
    }
    lab.fill(0);
    for (const r of regions(e, w, h, lab).filter((r) => r.x1 - r.x0 > w * 0.3 && r.y1 - r.y0 > h * 0.3).sort((a, c) => c.n - a.n).slice(0, 4)) {
      const q = quadOfRegion(lab, w, h, r);
      if (q) cands.push(q);
    }
    // лучший: площадь × (стороны на перепадах)²
    let best = null, bestS = 0;
    const dbg = findQuad.dbg ? (findQuad.dbg.list = []) : null; // проверка на стенде: Scan._test.findQuad.dbg = {}
    if (findQuad.dbg) findQuad.dbg.et = et;
    for (const q of cands) {
      const ok = sane(q, w, h);
      const sp = ok ? support(q, mag, et, w, h) : 0;
      if (dbg) dbg.push({ q: q.map((p) => [Math.round(p.x), Math.round(p.y)]), ok, sp: +sp.toFixed(2) });
      if (!ok || sp < 0.55) continue;
      const s = quadA(q) / (w * h) * sp * sp;
      if (s > bestS) { bestS = s; best = q; }
    }
    if (!best) return null;
    // область «съедена» на клетку — отодвинуть углы на пиксель от середины
    const c = mid(best);
    return best.map((p) => { const d = Math.hypot(p.x - c.x, p.y - c.y) || 1; return { x: clamp(p.x + (p.x - c.x) / d, 0, w), y: clamp(p.y + (p.y - c.y) / d, 0, h) }; });
  }
  // Точнее по снимку: каждая сторона — по самому резкому переходу «стол → лист» вдоль неё (прямая по точкам)
  function refine(src, q) {
    const k = Math.min(1, REF_W / Math.max(src.width, src.height));
    const G = grayOf(src, src.width, src.height, src.width * k);
    const { w, h } = G;
    const b = blur(G.g, w, h, 1);
    const at = (x, y) => {
      if (x < 0 || y < 0 || x > w - 1.001 || y > h - 1.001) return -1;
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0;
      return (b[i] * (1 - fx) + b[i + 1] * fx) * (1 - fy) + (b[i + w] * (1 - fx) + b[i + w + 1] * fx) * fy;
    };
    const Q = q.map((p) => ({ x: p.x * k, y: p.y * k }));
    const c = mid(Q), diag = Math.hypot(w, h), R = Math.max(6, diag * 0.025);
    const lines = [];
    for (let s = 0; s < 4; s++) {
      const A = Q[s], B = Q[(s + 1) % 4], len = dist(A, B) || 1;
      const dx = (B.x - A.x) / len, dy = (B.y - A.y) / len;
      let nx = -dy, ny = dx;
      if ((c.x - A.x) * nx + (c.y - A.y) * ny < 0) { nx = -nx; ny = -ny; } // нормаль — внутрь листа
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const f = 0.08 + 0.84 * i / 40, px = A.x + (B.x - A.x) * f, py = A.y + (B.y - A.y) * f;
        const L = [];
        for (let d = -R; d <= R; d++) L.push(at(px + nx * d, py + ny * d));
        // перепад внутрь листа: D[j] = L[j+1] − L[j−1]; самый сильный (> 10) — край
        const D = L.map((v, j) => (j > 0 && j < L.length - 1 && L[j - 1] >= 0 && L[j + 1] >= 0 ? L[j + 1] - L[j - 1] : -1e9));
        let bi = -1, bv = 10;
        for (let j = 1; j < D.length - 1; j++) if (D[j] > bv) { bv = D[j]; bi = j; }
        if (bi < 0) continue;
        const dm = D[bi - 1] > -1e8 ? D[bi - 1] : bv, dp = D[bi + 1] > -1e8 ? D[bi + 1] : bv;
        const den = dm - 2 * bv + dp;
        const off = den < 0 ? clamp((dm - dp) / (2 * den), -0.5, 0.5) : 0; // под-пиксель (вершина параболы)
        const d = bi - R + off;
        pts.push({ x: px + nx * d, y: py + ny * d });
      }
      lines.push(pts.length >= 12 ? fitLine(pts) : null);
    }
    const out = Q.map((p, s) => {
      const l1 = lines[(s + 3) % 4], l2 = lines[s];
      const x = l1 && l2 ? meet(l1, l2) : null;
      return x && dist(x, p) < diag * 0.04 ? x : p;
    });
    // чуть наружу (0,3 % диагонали) — край листа не срезается
    const cc = mid(out);
    return out.map((p) => {
      const d = Math.hypot(p.x - cc.x, p.y - cc.y) || 1, pad = diag * 0.003;
      return { x: clamp((p.x + (p.x - cc.x) / d * pad) / k, 0, src.width), y: clamp((p.y + (p.y - cc.y) / d * pad) / k, 0, src.height) };
    });
  }
  // Прямая по точкам (главная ось), выбросы отбрасываются
  function fitLine(pts) {
    let P = pts;
    let line = null;
    for (let it = 0; it < 3; it++) {
      const n = P.length;
      let mx = 0, my = 0;
      for (const p of P) { mx += p.x; my += p.y; }
      mx /= n; my /= n;
      let sxx = 0, sxy = 0, syy = 0;
      for (const p of P) { const x = p.x - mx, y = p.y - my; sxx += x * x; sxy += x * y; syy += y * y; }
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      line = { x: mx, y: my, dx: Math.cos(th), dy: Math.sin(th) };
      const res = P.map((p) => Math.abs((p.x - mx) * -line.dy + (p.y - my) * line.dx));
      const med = res.slice().sort((a, b) => a - b)[res.length >> 1];
      const keep = P.filter((p, i) => res[i] <= Math.max(1.2, med * 2.5));
      if (keep.length === P.length || keep.length < 10) break;
      P = keep;
    }
    return line;
  }
  function meet(a, b) {
    const den = a.dx * b.dy - a.dy * b.dx;
    if (Math.abs(den) < 1e-6) return null;
    const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / den;
    return { x: a.x + a.dx * t, y: a.y + a.dy * t };
  }

  /* ----- Выпрямление и обработка ----- */

  // Гомография: точки прямоугольника W×H → углы q (решение 8×8 методом Гаусса)
  function homography(W, H, q) {
    const src = [[0, 0], [W, 0], [W, H], [0, H]];
    const A = [], B = [];
    for (let i = 0; i < 4; i++) {
      const [u, v] = src[i], { x, y } = q[i];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); B.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); B.push(y);
    }
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
      const d = A[c][c] || 1e-12;
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = A[r][c] / d;
        if (!f) continue;
        for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        B[r] -= f * B[c];
      }
    }
    return B.map((b, i) => b / A[i][i]);
  }
  // Настоящее отношение ширины листа к высоте по перспективе четырёхугольника (Zhang, He: «Whiteboard scanning»):
  // из углов находится фокус камеры, из него — стороны листа. Центр кадра — оптический центр. null — не вышло
  function aspect(q, sw, sh) {
    const P = (p) => [p.x - sw / 2, p.y - sh / 2, 1];
    const m1 = P(q[0]), m2 = P(q[1]), m3 = P(q[3]), m4 = P(q[2]); // ВЛ, ВП, НЛ, НП
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const k2 = dot(cr(m1, m4), m3) / dot(cr(m2, m4), m3);
    const k3 = dot(cr(m1, m4), m2) / dot(cr(m3, m4), m2);
    const n2 = m2.map((x, i) => k2 * x - m1[i]), n3 = m3.map((x, i) => k3 * x - m1[i]);
    let r;
    if (Math.abs(n2[2]) < 1e-3 || Math.abs(n3[2]) < 1e-3) r = Math.hypot(n2[0], n2[1]) / Math.hypot(n3[0], n3[1]); // почти без перспективы
    else {
      const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
      if (!(f2 > 0)) return null;
      r = Math.sqrt((n2[0] ** 2 + n2[1] ** 2 + f2 * n2[2] ** 2) / (n3[0] ** 2 + n3[1] ** 2 + f2 * n3[2] ** 2));
    }
    return Number.isFinite(r) && r > 0.2 && r < 5 ? r : null;
  }
  // Размер страницы: пропорции — по перспективе (не вышло — по сторонам); близко к A4 или Letter — ровно они
  function pageSize(q, sw, sh) {
    const w = Math.max(dist(q[0], q[1]), dist(q[3], q[2]));
    const h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
    const a = sw ? aspect(q, sw, sh) : null;
    const wh = a || w / h;
    const tall = wh <= 1;
    let r = tall ? 1 / wh : wh;
    if (Math.abs(r - A4) / A4 < 0.12) r = A4;
    else if (Math.abs(r - LETTER) / LETTER < 0.05) r = LETTER;
    const long = Math.max(1200, Math.min(OUT_MAX, Math.round(Math.max(w, h) * 1.15)));
    const short = Math.round(long / r);
    return tall ? { W: short, H: long } : { W: long, H: short };
  }
  // Кадр (canvas) + углы → выпрямленная страница W×H (canvas)
  function warp(src, q, size) {
    const { W, H } = size || pageSize(q, src.width, src.height);
    // лист в кадре намного больше страницы — сначала уменьшить браузером (тонкие линии не рвутся)
    const edge = Math.max(dist(q[0], q[1]), dist(q[3], q[2]), dist(q[0], q[3]), dist(q[1], q[2]));
    const k = Math.min(1, 1.3 * Math.max(W, H) / edge);
    if (k < 0.85) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
      const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high';
      g.drawImage(src, 0, 0, c.width, c.height);
      src = c;
      q = q.map((p) => ({ x: p.x * k, y: p.y * k }));
    }
    const sw = src.width, sh = src.height;
    const sd = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    const og = out.getContext('2d', { willReadFrequently: true });
    const img = og.createImageData(W, H);
    const d = img.data;
    // x = (a·u + b·v + c) / z, y = (e·u + f·v + kk) / z, z = p·u + r·v + 1
    const [a, b, c, e, f, kk, p, r] = homography(W, H, q);
    let o = 0;
    for (let v = 0; v < H; v++) {
      const vv = v + 0.5;
      for (let u = 0; u < W; u++, o += 4) {
        const uu = u + 0.5;
        const z = p * uu + r * vv + 1;
        let x = (a * uu + b * vv + c) / z - 0.5, y = (e * uu + f * vv + kk) / z - 0.5;
        if (x < 0) x = 0; else if (x > sw - 1.001) x = sw - 1.001;
        if (y < 0) y = 0; else if (y > sh - 1.001) y = sh - 1.001;
        const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
        const i0 = (y0 * sw + x0) * 4, i1 = i0 + sw * 4;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        d[o] = sd[i0] * w00 + sd[i0 + 4] * w10 + sd[i1] * w01 + sd[i1 + 4] * w11;
        d[o + 1] = sd[i0 + 1] * w00 + sd[i0 + 5] * w10 + sd[i1 + 1] * w01 + sd[i1 + 5] * w11;
        d[o + 2] = sd[i0 + 2] * w00 + sd[i0 + 6] * w10 + sd[i1 + 2] * w01 + sd[i1 + 6] * w11;
        d[o + 3] = 255;
      }
    }
    og.putImageData(img, 0, 0);
    return out;
  }
  const lumOf = (d) => {
    const lum = new Uint8Array(d.length >> 2);
    for (let i = 0, j = 0; j < lum.length; i += 4, j++) lum[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    return lum;
  };
  // Карта по клеткам: самое светлое (свет листа, max) или самое тёмное (чернила, min) в клетке,
  // расширено на соседей (rad клеток) и сглажено. Значение в точке — get(x, y)
  function cellMap(lum, w, h, max, rad) {
    const bs = Math.max(8, Math.round(Math.max(w, h) / 40));
    const gw = Math.ceil(w / bs), gh = Math.ceil(h / bs);
    const g = new Float32Array(gw * gh).fill(max ? 0 : 255);
    for (let y = 0; y < h; y++) {
      const row = ((y / bs) | 0) * gw;
      for (let x = 0; x < w; x++) {
        const j = row + ((x / bs) | 0), v = lum[y * w + x];
        if (max ? v > g[j] : v < g[j]) g[j] = v;
      }
    }
    const g2 = new Float32Array(g.length);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      let m = max ? 0 : 255;
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        const yy = y + dy, xx = x + dx;
        if (yy < 0 || yy >= gh || xx < 0 || xx >= gw) continue;
        const v = g[yy * gw + xx];
        if (max ? v > m : v < m) m = v;
      }
      g2[y * gw + x] = m;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        let s = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy, xx = x + dx;
          if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) { s += g2[yy * gw + xx]; n++; }
        }
        g[y * gw + x] = s / n;
      }
      g2.set(g);
    }
    // построчно: значения строки клеток → значения строки пикселей (билинейно)
    return {
      row(y, out) {
        let fy = y / bs - 0.5; if (fy < 0) fy = 0;
        const y0 = Math.min(gh - 1, fy | 0), y1 = Math.min(gh - 1, y0 + 1), ty = Math.min(1, fy - y0);
        for (let x = 0; x < w; x++) {
          let fx = x / bs - 0.5; if (fx < 0) fx = 0;
          const x0 = Math.min(gw - 1, fx | 0), x1 = Math.min(gw - 1, x0 + 1), tx = Math.min(1, fx - x0);
          out[x] = (g2[y0 * gw + x0] * (1 - tx) + g2[y0 * gw + x1] * tx) * (1 - ty) + (g2[y1 * gw + x0] * (1 - tx) + g2[y1 * gw + x1] * tx) * ty;
        }
      },
    };
  }
  // Обработка страницы. mode: 'bw' — Ч/Б для нот, 'gray' — серый, 'color' — цвет с ровным светом, 'orig' — как есть;
  // dark: −1…1 (светлее/темнее); glare — растянуть контраст там, где его съел блик или засвет
  // Яркость, сглаженная 3×3 (1-2-1): шум матрицы и фактура бумаги не превращаются в серые точки,
  // а свет листа (самое светлое в клетке) не завышается одной случайной яркой точкой
  function smooth3(L, w, h) {
    const t = new Uint16Array(w * h), o = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const r = y * w;
      for (let x = 0; x < w; x++) { const a = L[r + (x ? x - 1 : 0)], b = L[r + x], c = L[r + (x < w - 1 ? x + 1 : x)]; t[r + x] = a + 2 * b + c; }
    }
    for (let y = 0; y < h; y++) {
      const u = (y ? y - 1 : 0) * w, r = y * w, dn = (y < h - 1 ? y + 1 : y) * w;
      for (let x = 0; x < w; x++) o[r + x] = (t[u + x] + 2 * t[r + x] + t[dn + x] + 8) >> 4;
    }
    return o;
  }
  // Пыль. Пятно стирается (вместе с серой каймой), если оно:
  //  - совсем крошечное (меньше tiny точек) — шум, где бы ни было;
  //  - небольшое (меньше small) и одинокое: в радиусе R от него почти нет тёмного (пара пылинок — не в счёт). Точка стаккато стоит у ноты,
  //    точка у ноты с точкой — рядом с головкой, а пылинка на чистом поле — одна; так они и различаются;
  //  - в Ч/Б (pale) бледное пятно крупнее small, где нет ни одной по-настоящему чёрной точки (фактура, разводы).
  // На нотных линиях пылинка сливается с линией — её не видно и не трогаем
  function despeckle(d, w, h, thr, o) {
    const { tiny, small, R, pale } = o;
    const n = w * h, lab = new Int32Array(n), st = new Int32Array(n);
    const big = Math.max(small, pale ? tiny * 30 : 0), buf = new Int32Array(big + 1);
    let id = 0, gone = 0;
    for (let s0 = 0; s0 < n; s0++) {
      if (lab[s0] || d[s0 * 4] >= thr) continue;
      id++;
      let sp = 0, cnt = 0, mn = 255, x0 = w, x1 = 0, y0 = h, y1 = 0;
      st[sp++] = s0; lab[s0] = id;
      while (sp) {
        const j = st[--sp];
        if (cnt <= big) buf[cnt] = j;
        cnt++;
        if (d[j * 4] < mn) mn = d[j * 4];
        const x = j % w, y = (j - x) / w;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            const k = yy * w + xx;
            if (!lab[k] && d[k * 4] < thr) { lab[k] = id; st[sp++] = k; }
          }
        }
      }
      let kill = cnt < tiny || (pale && cnt >= small && cnt <= big && mn > 100); // мелкое бледное (запятая, тонкий штрих) — только если одинокое
      if (!kill && cnt < small) {
        // одинокое? в рамке +R ничего тёмного, кроме самого пятна
        // тёмного рядом мало (пара соседних пылинок) — одинокое; нота, линия, буквы — много
        const ya = Math.max(0, y0 - R), yb = Math.min(h - 1, y1 + R), xa = Math.max(0, x0 - R), xb = Math.min(w - 1, x1 + R);
        const need = small * 0.6;
        let near = 0;
        for (let y = ya; y <= yb && near < need; y++) for (let x = xa; x <= xb; x++) {
          const k = y * w + x;
          if (lab[k] !== id && d[k * 4] < thr && ++near >= need) break;
        }
        kill = near < need;
      }
      if (!kill) continue;
      gone++;
      for (let t = 0; t < cnt; t++) {
        const j = buf[t], x = j % w, y = (j - x) / w;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { // и кайму вокруг
          const yy = y + dy, xx = x + dx;
          if (yy < 0 || yy >= h || xx < 0 || xx >= w) continue;
          const i = (yy * w + xx) * 4;
          if (d[i] >= thr || (dx === 0 && dy === 0)) d[i] = d[i + 1] = d[i + 2] = 255;
        }
      }
    }
    return gone;
  }
  function enhance(flat, mode, dark = 0, glare = false, dust = true) {
    const w = flat.width, h = flat.height;
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const og = out.getContext('2d');
    if (mode === 'orig') { og.drawImage(flat, 0, 0); return out; }
    const img = flat.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h);
    const d = img.data;
    const raw = lumOf(d);
    const lum = mode === 'color' ? raw : smooth3(raw, w, h);
    const sm = mode === 'color' ? smooth3(raw, w, h) : lum;
    const bgM = cellMap(sm, w, h, true, 1);
    const inkM = glare ? cellMap(sm, w, h, false, 2) : null;
    const bg = new Float32Array(w), ink = new Float32Array(w);
    const LO = 0.5 + 0.14 * dark, HI = 0.84 + 0.08 * dark; // доля света листа: темнее LO — чёрное, светлее HI — белое
    const G0 = 0.12 + 0.18 * dark;                            // серый: где начинается чёрное
    for (let y = 0; y < h; y++) {
      bgM.row(y, bg);
      if (inkM) inkM.row(y, ink);
      for (let x = 0; x < w; x++) {
        const j = y * w + x, i = j * 4, B = Math.max(40, bg[x]);
        let r = lum[j] / B; // 0 — чернила, 1 — бумага
        if (inkM) {
          // блик: свет листа высокий, а чернила рядом бледные — растянуть «чернила…свет» до «0…1»
          const c = B - ink[x];
          if (c > 14) {
            const r1 = (lum[j] - ink[x]) / c;
            const wgt = clamp((c - 14) / 22, 0, 1) * clamp((ink[x] / B - 0.25) / 0.35, 0, 1);
            r = r * (1 - wgt) + r1 * wgt;
          }
        }
        if (mode === 'bw') {
          let v = r <= LO ? 0 : r >= HI ? 255 : (r - LO) / (HI - LO) * 255;
          v = v * v / 255; // штрихи чернее, края мягкие
          d[i] = d[i + 1] = d[i + 2] = v;
        } else if (mode === 'gray') {
          let v = clamp((r - G0) / (0.93 - G0), 0, 1);
          v = Math.pow(v, 1.6) * 255;
          d[i] = d[i + 1] = d[i + 2] = v;
        } else {
          const k = r * 255 / Math.max(1, lum[j]); // свет выровнен (как у Ч/Б и серого)
          let R = d[i] * k, Gc = d[i + 1] * k, Bc = d[i + 2] * k;
          const m = (R + Gc + Bc) / 3;
          R = m + (R - m) * 1.25; Gc = m + (Gc - m) * 1.25; Bc = m + (Bc - m) * 1.25; // краски чуть ярче
          const s = 1.06 + 0.1 * dark, o = 12 + 14 * dark;
          d[i] = (R - o) * s; d[i + 1] = (Gc - o) * s; d[i + 2] = (Bc - o) * s;
        }
      }
    }
    // пыль: пороги — от размера страницы. На 2400 точек по длинной стороне: крошка < 8 точек; одинокое пятно < 150
    // (~14 точек в поперечнике); «рядом» — 22 точки (~1 промежуток нотного стана)
    if (dust && mode !== 'color') {
      const u = Math.max(w, h) / 2400;
      enhance.dust = despeckle(d, w, h, mode === 'bw' ? 170 : 150,
        { tiny: Math.max(3, Math.round(8 * u * u)), small: Math.max(12, Math.round(150 * u * u)), R: Math.max(6, Math.round(22 * u)), pale: mode === 'bw' });
    }
    cleanEdges(d, w, h, mode !== 'color');
    og.putImageData(img, 0, 0);
    return out;
  }
  // Полоска стола по краю (рамку ставят чуть наружу): с края внутрь, пока строка почти вся тёмная — сделать белой.
  // Первая же светлая строка (поле листа) останавливает — ноты у края не трогаются
  function cleanEdges(d, w, h, white) {
    const lim = Math.max(3, Math.round(Math.min(w, h) * 0.03));
    // строка «не бумага»: больше 30 % точек заметно темнее белого (у стола по краю — пунктир полосок);
    // на белом фоне (Ч/Б, серый) — и ровная сероватая линия без чёрного (тень самого края листа).
    // Ноты — чёрные точки, такие строки не трогаем; в цвете бумага кремовая — только первое правило
    const edgy = (n, sum, black, len) => n > len * 0.3 || (white && sum / len < 3 * 248 && black < len * 0.02);
    const darkRow = (y) => { let n = 0, sum = 0, black = 0; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = d[i] + d[i + 1] + d[i + 2]; sum += v; if (v < 600) n++; if (v < 384) black++; } return edgy(n, sum, black, w); };
    const darkCol = (x) => { let n = 0, sum = 0, black = 0; for (let y = 0; y < h; y++) { const i = (y * w + x) * 4, v = d[i] + d[i + 1] + d[i + 2]; sum += v; if (v < 600) n++; if (v < 384) black++; } return edgy(n, sum, black, h); };
    const wRow = (y) => { for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; } };
    const wCol = (x) => { for (let y = 0; y < h; y++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; } };
    for (let y = 0; y < lim && darkRow(y); y++) wRow(y);
    for (let y = h - 1; y >= h - lim && darkRow(y); y--) wRow(y);
    for (let x = 0; x < lim && darkCol(x); x++) wCol(x);
    for (let x = w - 1; x >= w - lim && darkCol(x); x--) wCol(x);
  }
  // ---- Несколько кадров одной страницы (HDR, кадры от бликов) → один ----
  // 1) Совмещение: углы у кадров находятся с ошибкой в несколько пикселей, а лист снят с другой точки — одного
  //    сдвига мало. Каждый кадр сверяется с первым по участкам (сетка 7×9) на уменьшенной копии: сравниваются
  //    перепады яркости (не зависят от выдержки и блика), у каждого участка свой сдвиг; по ним — гомография
  //    (лист плоский), выбросы (участки под бликом, пустые места) отбрасываются. Кадр перерисовывается по ней.
  // 2) Слияние: в каждом месте берётся кадр, где ноты контрастнее (под бликом и в засвете контраст падает);
  //    вес плавный (по клеткам), свет кадров выравнивается — швов нет.
  const ALN = 520; // ширина копии для совмещения
  function smallLum(L, w, h, s) {
    const sw = Math.floor(w / s), sh = Math.floor(h / s), o = new Float32Array(sw * sh), n = s * s;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      let a = 0;
      for (let yy = 0; yy < s; yy++) { const r = (y * s + yy) * w + x * s; for (let xx = 0; xx < s; xx++) a += L[r + xx]; }
      o[y * sw + x] = a / n;
    }
    return { a: o, w: sw, h: sh };
  }
  // перепады яркости в долях от местного света: |∂x| + |∂y| / свет — одинаково при любой выдержке
  function gradMap(m) {
    const { a, w, h } = m, g = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, l = Math.max(12, (a[i - 1] + a[i + 1] + a[i - w] + a[i + w]) / 4);
      g[i] = (Math.abs(a[i + 1] - a[i - 1]) + Math.abs(a[i + w] - a[i - w])) / l;
    }
    return { a: g, w, h };
  }
  // корреляция участка (cx, cy, r) первой карты с участком второй, сдвинутым на (dx, dy); шаг st
  function ncc(A, B, cx, cy, r, dx, dy, st) {
    const w = A.w;
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
    for (let y = cy - r; y <= cy + r; y += st) for (let x = cx - r; x <= cx + r; x += st) {
      const a = A.a[y * w + x], b = B.a[(y + dy) * w + x + dx];
      sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b; n++;
    }
    const va = saa - sa * sa / n, vb = sbb - sb * sb / n;
    return va > 1e-6 && vb > 1e-6 ? (sab - sa * sb / n) / Math.sqrt(va * vb) : -1;
  }
  function solve(A, b) { // Гаусс с выбором ведущего; A — n×n (массивы), b — n
    const n = b.length;
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      if (Math.abs(A[c][c]) < 1e-12) return null;
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        if (!f) continue;
        for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
        b[r] -= f * b[c];
      }
    }
    return b.map((v, i) => v / A[i][i]);
  }
  // гомография по парам точек (наименьшие квадраты): (x, y) → (u, v)
  function fitH(P) {
    const M = Array.from({ length: 8 }, () => new Array(8).fill(0)), r = new Array(8).fill(0);
    for (const { x, y, u, v } of P) {
      for (const [row, t] of [[[x, y, 1, 0, 0, 0, -x * u, -y * u], u], [[0, 0, 0, x, y, 1, -x * v, -y * v], v]]) {
        for (let i = 0; i < 8; i++) { r[i] += row[i] * t; for (let j = 0; j < 8; j++) M[i][j] += row[i] * row[j]; }
      }
    }
    return solve(M, r);
  }
  const applyH = (H, x, y) => { const z = H[6] * x + H[7] * y + 1; return { u: (H[0] * x + H[1] * y + H[2]) / z, v: (H[3] * x + H[4] * y + H[5]) / z }; };
  // Где на кадре B точка первого кадра: гомография в долях размера страницы; не нашлось — null (кадр не брать)
  function align(L0, Lk, w, h) {
    const s = Math.max(1, Math.round(w / ALN));
    const A = gradMap(smallLum(L0, w, h, s)), B = gradMap(smallLum(Lk, w, h, s));
    const sw = A.w, sh = A.h;
    // общий сдвиг — грубо, по ещё вдвое меньшей копии всей страницы
    const R = Math.round(sw * 0.07);
    let gx = 0, gy = 0, gv = -2;
    {
      const r = Math.floor(Math.min(sw, sh) / 2) - R - 2, cx = sw >> 1, cy = sh >> 1;
      const ry = Math.floor(sh / 2) - R - 2;
      for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) {
        let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
        for (let y = cy - ry; y <= cy + ry; y += 4) for (let x = cx - r; x <= cx + r; x += 4) {
          const a = A.a[y * sw + x], b = B.a[(y + dy) * sw + x + dx];
          sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b; n++;
        }
        const va = saa - sa * sa / n, vb = sbb - sb * sb / n, c = va > 1e-6 && vb > 1e-6 ? (sab - sa * sb / n) / Math.sqrt(va * vb) : -1;
        if (c > gv) { gv = c; gx = dx; gy = dy; }
      }
    }
    // участки: свой сдвиг около общего (±3 % ширины), с долей пикселя
    const P = [], NX = 7, NY = 9, r = Math.round(sw * 0.055), rr = Math.round(sw * 0.03);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const cx = Math.round(r + rr + 2 + (sw - 2 * (r + rr + 2)) * (i + 0.5) / NX);
      const cy = Math.round(r + rr + 2 + (sh - 2 * (r + rr + 2)) * (j + 0.5) / NY);
      // пустой участок (без нот) не совместить — пропустить
      let t = 0;
      for (let y = cy - r; y <= cy + r; y += 2) for (let x = cx - r; x <= cx + r; x += 2) t += A.a[y * sw + x];
      if (t / ((r + 1) * (r + 1)) < 0.02) continue;
      let bx = 0, by = 0, bv = -2;
      const sc = new Map();
      for (let dy = gy - rr; dy <= gy + rr; dy++) for (let dx = gx - rr; dx <= gx + rr; dx++) {
        const y0 = cy + dy, x0 = cx + dx;
        if (y0 - r < 1 || x0 - r < 1 || y0 + r >= sh - 1 || x0 + r >= sw - 1) continue;
        const c = ncc(A, B, cx, cy, r, dx, dy, 2);
        sc.set(dx + ',' + dy, c);
        if (c > bv) { bv = c; bx = dx; by = dy; }
      }
      if (bv < 0.45) continue; // не узнали участок (блик, засвет)
      // доля пикселя: парабола по соседям
      const g = (dx, dy) => sc.get(dx + ',' + dy);
      const sub = (m, c0, p) => (m == null || p == null ? 0 : clamp((m - p) / (2 * (m - 2 * c0 + p) || 1), -0.5, 0.5));
      const fx = bx + sub(g(bx - 1, by), bv, g(bx + 1, by)), fy = by + sub(g(bx, by - 1), bv, g(bx, by + 1));
      P.push({ x: cx / sw, y: cy / sh, u: (cx + fx) / sw, v: (cy + fy) / sh, c: bv });
    }
    if (P.length < 6) {
      // мало участков — только общий сдвиг (если он уверенный)
      if (gv < 0.3) return null;
      return [1, 0, gx / sw, 0, 1, gy / sh, 0, 0];
    }
    // выбросы: подгонка → отбросить далёкие → ещё раз
    let H = null, pts = P;
    for (let it = 0; it < 4; it++) {
      H = fitH(pts);
      if (!H) return null;
      const err = pts.map((p) => { const q = applyH(H, p.x, p.y); return Math.hypot((q.u - p.u) * sw, (q.v - p.v) * sh); });
      const med = [...err].sort((a, b) => a - b)[err.length >> 1];
      const lim = Math.max(1.2, med * 2.5);
      const keep = pts.filter((_, i) => err[i] <= lim);
      if (keep.length === pts.length || keep.length < 6) break;
      pts = keep;
    }
    return H;
  }
  // Кадр k → на место первого (по гомографии в долях); вне кадра — прозрачно (вес 0)
  function warpBy(sd, w, h, H) {
    const out = new ImageData(w, h), d = out.data;
    let o = 0;
    for (let y = 0; y < h; y++) {
      const yn = (y + 0.5) / h;
      for (let x = 0; x < w; x++, o += 4) {
        const xn = (x + 0.5) / w, z = H[6] * xn + H[7] * yn + 1;
        const sx = (H[0] * xn + H[1] * yn + H[2]) / z * w - 0.5, sy = (H[3] * xn + H[4] * yn + H[5]) / z * h - 0.5;
        if (sx < 0 || sy < 0 || sx > w - 1.001 || sy > h - 1.001) continue;
        const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0;
        const i0 = (y0 * w + x0) * 4, i1 = i0 + w * 4;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        d[o] = sd[i0] * w00 + sd[i0 + 4] * w10 + sd[i1] * w01 + sd[i1 + 4] * w11;
        d[o + 1] = sd[i0 + 1] * w00 + sd[i0 + 5] * w10 + sd[i1 + 1] * w01 + sd[i1 + 5] * w11;
        d[o + 2] = sd[i0 + 2] * w00 + sd[i0 + 6] * w10 + sd[i1 + 2] * w01 + sd[i1 + 6] * w11;
        d[o + 3] = 255;
      }
    }
    return out;
  }
  function mergeFlats(list) {
    const base = list[0], w = base.width, h = base.height;
    const get = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h);
    const imgs = [get(base)];
    const lums = [lumOf(imgs[0].data)];
    mergeFlats.last = [];
    for (let k = 1; k < list.length; k++) {
      const im = get(list[k]), L = lumOf(im.data);
      const H = align(lums[0], L, w, h);
      mergeFlats.last.push(H);
      if (!H) continue; // кадр не совместился — лучше без него, чем со смещением
      const wim = warpBy(im.data, w, h, H);
      imgs.push(wim); lums.push(lumOf(wim.data));
    }
    if (imgs.length < 2) return base;
    const n = imgs.length;
    const bgs = lums.map((L) => cellMap(L, w, h, true, 1));   // свет листа
    const inks = lums.map((L) => cellMap(L, w, h, false, 1)); // чернила
    const rb = lums.map(() => new Float32Array(w)), ri = lums.map(() => new Float32Array(w));
    const ws = new Float32Array(n);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const res = new ImageData(w, h), D = res.data;
    for (let y = 0; y < h; y++) {
      for (let k = 0; k < n; k++) { bgs[k].row(y, rb[k]); inks[k].row(y, ri[k]); }
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        let sw = 0;
        for (let k = 0; k < n; k++) {
          if (!imgs[k].data[o + 3]) { ws[k] = 0; continue; }
          const bg = Math.max(30, rb[k][x]);
          // контраст нот в этом месте кадра; пересвет (свет листа у 255) — минус
          let c = (bg - ri[k][x]) / bg - 0.25 * Math.max(0, (bg - 238) / 17);
          const wk = Math.exp(14 * c) * (k === 0 ? 3 : 1); // при равенстве — первый (полное разрешение)
          ws[k] = wk; sw += wk;
        }
        let R = 0, G = 0, B = 0;
        const W0 = Math.max(30, rb[0][x]) > 250 ? 245 : Math.max(30, rb[0][x]); // свет — как у первого кадра
        for (let k = 0; k < n; k++) {
          if (!ws[k]) continue;
          const f = ws[k] / sw * W0 / Math.max(30, rb[k][x]), sd = imgs[k].data;
          R += sd[o] * f; G += sd[o + 1] * f; B += sd[o + 2] * f;
        }
        D[o] = R; D[o + 1] = G; D[o + 2] = B; D[o + 3] = 255;
      }
    }
    out.getContext('2d').putImageData(res, 0, 0);
    return out;
  }
  function rotated(c, rot) {
    if (!rot) return c;
    const o = document.createElement('canvas');
    const side = rot % 2;
    o.width = side ? c.height : c.width; o.height = side ? c.width : c.height;
    const g = o.getContext('2d');
    g.translate(o.width / 2, o.height / 2);
    g.rotate(rot * Math.PI / 2);
    g.drawImage(c, -c.width / 2, -c.height / 2);
    return o;
  }
  const toBlob = (c, q = 0.9) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Страница не сохранилась — мало памяти'))), 'image/jpeg', q));
  function thumb(c) {
    const k = 200 / Math.max(c.width, c.height);
    const t = document.createElement('canvas');
    t.width = Math.max(1, Math.round(c.width * k)); t.height = Math.max(1, Math.round(c.height * k));
    t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
    return toBlob(t, 0.8);
  }
  // Картинка (Blob/File) → canvas не больше max (поворот по EXIF браузер делает сам)
  function canvasOf(blob, max = SRC_MAX) {
    return new Promise((ok, no) => {
      const u = URL.createObjectURL(blob);
      const i = new Image();
      i.onload = () => {
        URL.revokeObjectURL(u);
        const k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
        const g = c.getContext('2d', { willReadFrequently: true });
        g.imageSmoothingQuality = 'high';
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(i, 0, 0, c.width, c.height);
        ok(c);
      };
      i.onerror = () => { URL.revokeObjectURL(u); no(new Error('Фото не открылось — подходят JPEG и PNG')); };
      i.src = u;
    });
  }
  const fullFrame = (c) => [{ x: 0, y: 0 }, { x: c.width, y: 0 }, { x: c.width, y: c.height }, { x: 0, y: c.height }];
  // Углы на снимке: нашли лист — уточнить стороны; нет — рамка с отступом
  function guess(c) {
    const G = grayOf(c, c.width, c.height, Math.min(DET_SHOT, c.width));
    const q = findQuad(G);
    const k = c.width / G.w;
    if (q) {
      const q0 = q.map((p) => ({ x: p.x * k, y: p.y * k }));
      let q1 = q0;
      try { q1 = refine(c, q0); } catch { /* останется грубая рамка */ }
      return { q: order(q1), found: true };
    }
    const mx = c.width * 0.08, my = c.height * 0.08;
    return { q: [{ x: mx, y: my }, { x: c.width - mx, y: my }, { x: c.width - mx, y: c.height - my }, { x: mx, y: c.height - my }], found: false };
  }

  /* ----- Окно сканера ----- */

  // S = { mode: 'cam'|'crop'|'edit', stream, torch, pages: [{ src, q, extra: [{ src, q }], mode, rot, dark, glare, out, th, thUrl, outUrl }],
  //       src (canvas снимка для углов), q, at (страница в правке; null — новая), retake, glareFor (кадр от бликов к странице),
  //       flat/flatOf/flatN (выпрямленная страница в работе) }
  function open() {
    S = { mode: '', stream: null, torch: false, torchWant: false, hdr: ls.get('mps.scanHdr', '1') === '1', srcHdr: null, pages: [], src: null, q: null, qAll: false, at: null, retake: null, glareFor: null,
      flat: null, flatOf: null, flatN: 0, live: null, hist: [], miss: 0, timer: 0, busy: false, auto: ls.get('mps.scanAuto', '1') === '1' };
    $('scDlg').showModal();
    cam();
  }
  async function close(force) {
    if (!S) return;
    if (!force && S.pages.length && !(await ask(`Выйти из сканера? Отсканированные страницы (${S.pages.length}) не сохранятся.`, 'Выйти'))) return;
    stopCam();
    for (const p of S.pages) { URL.revokeObjectURL(p.thUrl); if (p.outUrl) URL.revokeObjectURL(p.outUrl); }
    S = null;
    $('scRes').removeAttribute('src');
    if ($('scDlg').open) $('scDlg').close();
  }
  function setMode(m) {
    S.mode = m;
    $('scDlg').dataset.m = m;
    if (m !== 'cam' && S.torch) torchOff(track()); // углы и правка — без фонарика; вернёмся к камере — включится снова
    $('scHdr').hidden = m !== 'cam' || !S.stream || !hdrCan();
    $('scFootCam').hidden = m !== 'cam';
    $('scFootCrop').hidden = m !== 'crop';
    $('scFootEd').hidden = m !== 'edit';
    $('scAuto').hidden = m !== 'cam' || !S.stream;
    $('scTorch').hidden = m !== 'cam' || !S.stream || !torchCan();
    $('scVid').hidden = m !== 'cam' || !S.stream;
    $('scRes').hidden = m !== 'edit';
    $('scCv').hidden = m === 'edit';
    $('scNoCam').hidden = !(m === 'cam' && !S.stream);
    $('scTip').hidden = m !== 'cam' || !S.stream;
    // без камеры снимок и галерея — крупными кнопками посередине; внизу остаётся только «Готово»
    $('scGalB').hidden = $('scShot').hidden = !S.stream;
    if (m === 'cam' && !S.stream && !S.pages.length) $('scFootCam').hidden = true;
    paintStrip();
    paintHead();
  }
  function paintHead() {
    const n = S.pages.length;
    $('scTitle').textContent = S.mode === 'edit' ? `Страница ${S.at + 1} из ${n}` : S.mode === 'crop' ? 'Углы листа'
      : S.glareFor != null ? `Кадр от бликов · страница ${S.glareFor + 1}`
        : S.retake != null ? `Переснять страницу ${S.retake + 1}` : n ? `Страница ${n + 1}` : 'Сканер нот';
    $('scDone').hidden = !n || S.glareFor != null || S.retake != null;
    $('scDone').textContent = `Готово · ${n}`;
    $('scEdDone').textContent = n > 1 ? `Готово · ${n}` : 'Готово';
    $('scAuto').setAttribute('aria-pressed', String(S.auto));
    $('scTorch').setAttribute('aria-pressed', String(S.torch));
    $('scHdr').setAttribute('aria-pressed', String(S.hdr));
  }
  function busy(on, text) {
    if (S) S.busy = on;
    $('scBusy').hidden = !on;
    if (on) $('scBusyT').textContent = text || 'Обработка…';
  }

  // Камера: getUserMedia; нет — запасной путь (снимок системной камерой / из галереи)
  const track = () => (S && S.stream ? S.stream.getVideoTracks()[0] : null);
  const caps = () => { const t = track(); try { return (t && t.getCapabilities && t.getCapabilities()) || {}; } catch { return {}; } };
  const torchCan = () => !!caps().torch;
  // S.torch — фонарик горит сейчас, S.torchWant — человек его включил (горит только при съёмке)
  async function setTorch(on, quiet) {
    const t = track();
    if (!t) return;
    if (!quiet) S.torchWant = on;
    try { await t.applyConstraints({ advanced: [{ torch: on }] }); if (S) S.torch = on; } catch { if (S) S.torch = false; if (on && !quiet) toast('Вспышку включить не получилось'); }
    if (S) paintHead();
  }
  // Погасить фонарик: явно, до остановки камеры — иначе на части Android он остаётся гореть
  function torchOff(t) {
    if (!t) return Promise.resolve();
    if (S) S.torch = false;
    return Promise.race([t.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {}), wait(500)]);
  }
  const hdrCan = () => { const e = caps().exposureCompensation; return !!(e && typeof e.min === 'number' && e.min < -0.5); };
  async function cam() {
    S.q = null; S.live = null; S.hist = []; S.miss = 0;
    if (S.stream && S.stream.getVideoTracks().some((t) => t.readyState === 'live')) {
      setMode('cam');
      $('scVid').play().catch(() => {});
      if (S.torchWant && !S.torch) setTorch(true, true);
      loop();
      return;
    }
    S.stream = null;
    const md = navigator.mediaDevices;
    if (!window.isSecureContext || !md || !md.getUserMedia) {
      $('scNoCamT').textContent = 'Камера внутри приложения работает только по защищённому адресу (https). Снимите лист системной камерой — дальше сканер найдёт лист и выпрямит его так же.';
      setMode('cam');
      return;
    }
    setMode('cam');
    busy(true, 'Включаю камеру…');
    try {
      const st = await md.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
      if (!S) { st.getTracks().forEach((t) => t.stop()); return; }
      S.stream = st;
      S.torch = false;
      // непрерывная фокусировка — где камера умеет
      const c = caps();
      if (Array.isArray(c.focusMode) && c.focusMode.includes('continuous')) track().applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      const v = $('scVid');
      v.srcObject = st;
      await v.play().catch(() => {});
      busy(false);
      if (!S) return;
      setMode('cam');
      if (S.torchWant && torchCan()) setTorch(true, true);
      loop();
    } catch (e) {
      busy(false);
      if (!S) return;
      const no = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      $('scNoCamT').textContent = no ? 'Доступ к камере не дан. Разрешите камеру для этого сайта в настройках браузера — или снимите лист системной камерой, дальше всё то же.'
        : 'Камера не включилась. Снимите лист системной камерой — дальше сканер найдёт лист и выпрямит его так же.';
      setMode('cam');
    }
  }
  function stopCam() {
    if (!S) return;
    clearTimeout(S.timer);
    const st = S.stream, lit = S.torch;
    S.stream = null;
    S.torch = false;
    $('scVid').srcObject = null;
    if (!st) return;
    const stop = () => st.getTracks().forEach((t) => t.stop());
    // фонарик сначала гасим (и на всякий случай — даже если считали его выключенным), потом камеру
    if (lit || torchCan2(st)) torchOff(st.getVideoTracks()[0]).then(stop); else stop();
  }
  const torchCan2 = (st) => { try { const t = st.getVideoTracks()[0]; return !!(t && t.getCapabilities && t.getCapabilities().torch); } catch { return false; } };
  // Где на экране видео (object-fit: contain)
  function vidRect() {
    const v = $('scVid'), box = $('scStage').getBoundingClientRect();
    const vw = v.videoWidth || 1, vh = v.videoHeight || 1;
    const k = Math.min(box.width / vw, box.height / vh);
    return { x: (box.width - vw * k) / 2, y: (box.height - vh * k) / 2, k, vw, vh };
  }
  function fitCanvas() {
    const c = $('scCv'), box = $('scStage').getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const W = Math.round(box.width * dpr), H = Math.round(box.height * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { g, w: box.width, h: box.height };
  }
  // Поиск листа вживую ~8 раз в секунду; рамка стоит ~1 с — автоснимок
  function loop() {
    clearTimeout(S.timer);
    const tick = () => {
      if (!S || S.mode !== 'cam' || !S.stream) return;
      const v = $('scVid');
      if (v.readyState >= 2 && v.videoWidth && !S.busy) {
        const G = grayOf(v, v.videoWidth, v.videoHeight, DET_LIVE);
        const q = findQuad(G);
        const now = performance.now();
        if (q) {
          const k = v.videoWidth / G.w;
          const n = q.map((p) => ({ x: p.x * k / v.videoWidth, y: p.y * k / v.videoHeight }));
          S.live = S.live ? S.live.map((p, i) => ({ x: p.x + (n[i].x - p.x) * 0.55, y: p.y + (n[i].y - p.y) * 0.55 })) : n;
          S.miss = 0;
          S.hist.push({ t: now, q: n });
          while (S.hist.length && now - S.hist[0].t > 1100) S.hist.shift();
        } else if (++S.miss > 3) { S.live = null; S.hist = []; }
        // стоит ли рамка: все углы за последнюю секунду сдвинулись меньше 1,8 % кадра
        let hold = 0;
        if (S.live && S.hist.length > 4) {
          const span = now - S.hist[0].t, last = S.hist[S.hist.length - 1].q;
          let mv = 0;
          for (const hh of S.hist) for (let i = 0; i < 4; i++) mv = Math.max(mv, Math.hypot(hh.q[i].x - last[i].x, hh.q[i].y - last[i].y));
          if (mv < 0.018) hold = Math.min(1, span / 1000);
          else S.hist = S.hist.slice(-1);
        }
        $('scShot').style.setProperty('--p', String(S.auto ? hold : 0));
        $('scTip').textContent = S.glareFor != null && !S.live ? 'Наклоните телефон, чтобы блик сместился, и снимите тот же лист'
          : !S.live ? 'Наведите камеру на лист — лучше на тёмном столе' : S.auto ? 'Лист найден — держите ровно, снимок сам' : 'Лист найден — нажмите кнопку снимка';
        drawLive();
        if (S.auto && hold >= 1 && !S.cool) { snap(); return; }
      }
      S.timer = setTimeout(tick, 110);
    };
    S.cool = true; // после возврата к камере — сначала полсекунды без автоснимка
    setTimeout(() => { if (S) S.cool = false; }, 600);
    tick();
  }
  function drawLive() {
    const { g, w, h } = fitCanvas();
    g.clearRect(0, 0, w, h);
    if (!S.live) return;
    const r = vidRect();
    const pts = S.live.map((p) => ({ x: r.x + p.x * r.vw * r.k, y: r.y + p.y * r.vh * r.k }));
    const live = css('--live');
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,.12)';
    g.fill();
    g.lineWidth = 3; g.strokeStyle = live; g.lineJoin = 'round';
    g.stroke();
    for (const p of pts) { g.beginPath(); g.arc(p.x, p.y, 6, 0, Math.PI * 2); g.fillStyle = live; g.fill(); }
  }
  // Снимок: полное разрешение (ImageCapture), иначе кадр видео
  async function snap() {
    if (!S || S.busy) return;
    const v = $('scVid');
    if (!S.stream || !v.videoWidth) return;
    clearTimeout(S.timer);
    const frame = document.createElement('canvas');
    frame.width = v.videoWidth; frame.height = v.videoHeight;
    frame.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0);
    const st = $('scStage');
    st.classList.remove('flash'); void st.offsetWidth; st.classList.add('flash');
    setTimeout(() => st.classList.remove('flash'), 400);
    try { if (navigator.vibrate) navigator.vibrate(30); } catch { /* нет */ }
    let c = frame, dark = null;
    // HDR: сразу за обычным кадром — тёмный (выдержка −2): в нём не пересвечено то, что засветилось в обычном
    if (S.hdr && hdrCan()) {
      busy(true, 'Снимаю HDR…');
      try { dark = await darkFrame(frame); } catch { dark = null; }
      if (!S) return;
    }
    if (typeof ImageCapture === 'function' && ls.get('mps.scanPhoto', '1') === '1') {
      busy(true, 'Снимаю…');
      try { c = (await photo(frame)) || frame; } catch { c = frame; }
      if (!S) return;
    }
    busy(false);
    shot(c, dark);
  }
  const meanLum = (src) => {
    const N = 32, o = document.createElement('canvas');
    o.width = o.height = N;
    const g = o.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, 0, 0, N, N);
    const L = lumOf(g.getImageData(0, 0, N, N).data);
    let s = 0;
    for (const v of L) s += v;
    return s / L.length;
  };
  // Кадр с выдержкой −2 (вчетверо темнее); камера не послушалась — null. Выдержку вернуть как было
  async function darkFrame(frame) {
    const t = track(), e = caps().exposureCompensation, v = $('scVid');
    let cur = 0;
    try { const s = t.getSettings(); if (typeof s.exposureCompensation === 'number') cur = s.exposureCompensation; } catch { /* нет */ }
    const want = Math.max(e.min, cur - 2);
    const m0 = meanLum(frame);
    try { await t.applyConstraints({ advanced: [{ exposureCompensation: want }] }); } catch { return null; }
    let got = null;
    for (let i = 0; i < 16 && S; i++) {
      await wait(90);
      if (meanLum(v) < m0 * 0.72) { // камера стала темнее — дать ещё чуть устояться
        await wait(140);
        got = document.createElement('canvas');
        got.width = v.videoWidth; got.height = v.videoHeight;
        got.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0);
        break;
      }
    }
    try { await t.applyConstraints({ advanced: [{ exposureCompensation: cur }] }); } catch { /* нет */ }
    // перед полным снимком дождаться прежней яркости
    for (let i = 0; i < 12 && S; i++) { if (meanLum(v) > m0 * 0.85) break; await wait(90); }
    return got;
  }
  // Фото с камеры в полном разрешении; повёрнуто не так, как видео, — повернуть (сверка с кадром видео)
  async function photo(frame) {
    const t = track();
    if (!t) return null;
    const ic = new ImageCapture(t);
    const blob = await Promise.race([ic.takePhoto(), wait(4500).then(() => null)]);
    if (!blob || !S) return null;
    const c = await canvasOf(blob);
    if (S.torch) setTorch(true); // некоторые телефоны гасят фонарик после снимка
    if (c.width * c.height <= frame.width * frame.height * 1.1) return null; // не крупнее видео — смысла нет
    const N = 48;
    const sm = (src, rot) => {
      const o = document.createElement('canvas');
      o.width = o.height = N;
      const g = o.getContext('2d', { willReadFrequently: true });
      g.translate(N / 2, N / 2); g.rotate(rot * Math.PI / 2);
      g.drawImage(src, -N / 2, -N / 2, N, N);
      return lumOf(g.getImageData(0, 0, N, N).data);
    };
    const f = sm(frame, 0);
    let best = 0, bv = Infinity;
    for (let r = 0; r < 4; r++) {
      if ((r % 2 === 1) !== ((c.width > c.height) !== (frame.width > frame.height))) continue; // стороны должны совпасть
      const p = sm(c, r);
      let v = 0;
      for (let i = 0; i < f.length; i++) v += Math.abs(f[i] - p[i]);
      if (v < bv) { bv = v; best = r; }
    }
    if (bv / (N * N) > 60) return null; // не похоже на то, что в видео
    return rotated(c, best);
  }
  // Снимок (canvas) → правка углов
  function shot(c, dark) {
    S.src = c;
    S.srcHdr = dark || null;
    const r = guess(c);
    S.q = r.q;
    S.qAll = false;
    S.at = S.glareFor != null ? S.glareFor : S.retake;
    crop(r.found ? '' : 'Лист не нашёлся — поставьте углы сами');
  }
  async function fromFile(f) {
    if (!S || !f) return;
    busy(true, 'Открываю фото…');
    try { const c = await canvasOf(f); busy(false); shot(c); } catch (e) { busy(false); toast(e.message); }
  }

  /* ----- Углы и стороны: перетаскивание пальцем, лупа ----- */

  let drag = null; // { k: угол, side: сторона, id, dx, dy, q0 }
  function view() {
    const box = $('scStage').getBoundingClientRect(), pad = 28;
    const k = Math.min((box.width - pad * 2) / S.src.width, (box.height - pad * 2) / S.src.height);
    return { k, x: (box.width - S.src.width * k) / 2, y: (box.height - S.src.height * k) / 2 };
  }
  const fromEdit = () => S.glareFor != null || (S.at != null && S.pages[S.at] && S.retake == null);
  function crop(note) {
    setMode('crop');
    $('scBack').textContent = fromEdit() ? 'Отмена' : 'Переснять';
    $('scAll').textContent = S.qAll ? 'Найти лист' : 'Весь кадр';
    if (note) toast(note);
    drawCrop();
  }
  const sideMid = (s) => { const a = S.q[s], b = S.q[(s + 1) % 4]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  function drawCrop() {
    if (!S || S.mode !== 'crop') return;
    const { g, w, h } = fitCanvas();
    const V = view();
    g.clearRect(0, 0, w, h);
    g.drawImage(S.src, V.x, V.y, S.src.width * V.k, S.src.height * V.k);
    const P = (p) => ({ x: V.x + p.x * V.k, y: V.y + p.y * V.k });
    const pts = S.q.map(P);
    // вне листа — темнее
    g.beginPath();
    g.rect(V.x, V.y, S.src.width * V.k, S.src.height * V.k);
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
    g.fillStyle = 'rgba(0,0,0,.5)';
    g.fill('evenodd');
    const live = css('--live');
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
    g.lineWidth = 2.5; g.strokeStyle = live; g.lineJoin = 'round';
    g.stroke();
    // середины сторон — палочки вдоль стороны
    for (let s = 0; s < 4; s++) {
      const m = P(sideMid(s)), a = pts[s], b = pts[(s + 1) % 4], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ux = (b.x - a.x) / l * 13, uy = (b.y - a.y) / l * 13;
      g.beginPath(); g.moveTo(m.x - ux, m.y - uy); g.lineTo(m.x + ux, m.y + uy);
      g.lineCap = 'round'; g.lineWidth = drag && drag.side === s ? 9 : 7; g.strokeStyle = live; g.stroke();
      g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.85)'; g.stroke();
    }
    pts.forEach((p, i) => {
      g.beginPath(); g.arc(p.x, p.y, drag && drag.k === i ? 18 : 14, 0, Math.PI * 2);
      g.fillStyle = 'rgba(255,255,255,.25)'; g.fill();
      g.lineWidth = 3; g.strokeStyle = live; g.stroke();
    });
  }
  function loupe(p) {
    const L = $('scLoupe');
    if (!p) { L.hidden = true; return; }
    const box = $('scStage').getBoundingClientRect(), V = view();
    const size = 128, dpr = window.devicePixelRatio || 1, z = Math.max(2.5, 2.5 * V.k) / V.k; // в 2,5 раза крупнее экрана
    L.hidden = false;
    if (L.width !== size * dpr) { L.width = L.height = size * dpr; }
    const sx = V.x + p.x * V.k, sy = V.y + p.y * V.k;
    let ly = sy - size - 46;
    if (ly < 4) ly = sy + 46;
    const lx = Math.min(box.width - size - 4, Math.max(4, sx - size / 2));
    L.style.transform = `translate(${lx}px, ${ly}px)`;
    const g = L.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
    const s = V.k * z; // пикселей лупы на пиксель снимка
    g.save();
    g.translate(size / 2 - p.x * s, size / 2 - p.y * s);
    g.scale(s, s);
    g.imageSmoothingEnabled = true;
    g.drawImage(S.src, 0, 0);
    g.beginPath();
    S.q.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
    g.closePath();
    g.lineWidth = 2 / s; g.strokeStyle = css('--live'); g.stroke();
    g.restore();
    g.strokeStyle = '#fff'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(size / 2 - 10, size / 2); g.lineTo(size / 2 + 10, size / 2); g.moveTo(size / 2, size / 2 - 10); g.lineTo(size / 2, size / 2 + 10); g.stroke();
  }
  function wireCrop() {
    const c = $('scCv');
    const at = (e) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    c.addEventListener('pointerdown', (e) => {
      if (!S || S.mode !== 'crop' || drag) return;
      const V = view(), p = at(e), P = (q) => ({ x: V.x + q.x * V.k, y: V.y + q.y * V.k });
      let k = -1, side = -1, best = 56; // палец — не мышь: ловим угол в радиусе 56 px
      S.q.forEach((q, i) => { const s = P(q), d = Math.hypot(s.x - p.x, s.y - p.y); if (d < best) { best = d; k = i; } });
      if (k < 0) {
        best = 44;
        for (let s = 0; s < 4; s++) { const m = P(sideMid(s)), d = Math.hypot(m.x - p.x, m.y - p.y); if (d < best) { best = d; side = s; } }
      }
      if (k < 0 && side < 0) return;
      e.preventDefault();
      try { c.setPointerCapture(e.pointerId); } catch { /* указатель уже ушёл */ }
      const anchor = k >= 0 ? P(S.q[k]) : P(sideMid(side));
      drag = { k, side, id: e.pointerId, dx: anchor.x - p.x, dy: anchor.y - p.y, q0: S.q.map((q) => ({ ...q })), m0: k < 0 ? sideMid(side) : null };
      S.qAll = false;
      drawCrop();
      loupe(k >= 0 ? S.q[k] : sideMid(side));
    });
    c.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id || !S) return;
      const V = view(), p = at(e);
      const x = clamp((p.x + drag.dx - V.x) / V.k, 0, S.src.width), y = clamp((p.y + drag.dy - V.y) / V.k, 0, S.src.height);
      if (drag.k >= 0) S.q[drag.k] = { x, y };
      else {
        // сторона двигается целиком поперёк себя
        const s = drag.side, a = drag.q0[s], b = drag.q0[(s + 1) % 4], l = dist(a, b) || 1;
        const nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l, t = (x - drag.m0.x) * nx + (y - drag.m0.y) * ny;
        const mv = (q) => ({ x: clamp(q.x + nx * t, 0, S.src.width), y: clamp(q.y + ny * t, 0, S.src.height) });
        S.q[s] = mv(a); S.q[(s + 1) % 4] = mv(b);
      }
      drawCrop();
      loupe(drag.k >= 0 ? S.q[drag.k] : sideMid(drag.side));
    });
    const end = (e) => { if (!drag || e.pointerId !== drag.id) return; drag = null; loupe(null); if (S && S.mode === 'crop') drawCrop(); };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }
  // Углы перепутаны (перетащили крест-накрест) — вернуть порядок; вогнутый — нельзя выпрямить
  function cropOk() {
    const q = order(S.q);
    for (let k = 0; k < 4; k++) if (cross(q[k], q[(k + 1) % 4], q[(k + 2) % 4]) <= 0) return null;
    if (quadA(q) < S.src.width * S.src.height * 0.01) return null;
    return q;
  }

  /* ----- Страница: выпрямить, обработать, показать ----- */

  const frame = () => wait(40); // дать экрану показать «Обработка…» (rAF в фоне не приходит)
  async function accept() {
    if (!S || S.busy) return;
    const q = cropOk();
    if (!q) { toast('Углы стоят неровно — поставьте их по углам листа'); return; }
    busy(true, 'Выпрямляю лист…');
    await frame();
    try {
      const src = await toBlob(S.src, 0.92);
      // тёмный кадр HDR — тем же углам (он с видео: масштаб другой, поворот тот же)
      const hdr = S.srcHdr ? { src: await toBlob(S.srcHdr, 0.92), k: S.srcHdr.width / S.src.width } : null;
      const old = S.at != null ? S.pages[S.at] : null;
      const recrop = !!old && S.glareFor == null && S.retake == null; // «Углы» — тот же снимок, кадры при нём
      if (S.glareFor != null && old) {
        // кадр от бликов — к странице
        old.extra.push({ src, q, hdr });
        S.glareFor = null;
        S.flat = null; S.flatOf = null;
        await render(old);
        busy(false);
        const miss = (mergeFlats.last || []).some((h) => !h);
        toast(miss ? 'Новый кадр не совместился с первым — снимите тот же лист ещё раз, целиком в кадре'
          : `Кадров страницы: ${old.extra.length + 1} — блики убраны, где кадры не совпали по бликам`);
        if (miss) { old.extra.pop(); S.flat = null; S.flatOf = null; await render(old); }
        edit(S.at);
        return;
      }
      const p = { src, q, hdr: recrop ? old.hdr : hdr, extra: recrop ? old.extra : [], mode: old ? old.mode : ls.get('mps.scanMode', 'bw'), rot: old ? old.rot : 0,
        dark: old ? old.dark : Number(ls.get('mps.scanDark', '0')) || 0, glare: old ? old.glare : ls.get('mps.scanGlare', '1') === '1',
        dust: old ? old.dust : ls.get('mps.scanDust', '1') === '1',
        out: null, th: null, thUrl: '', outUrl: '' };
      if (old) { URL.revokeObjectURL(old.thUrl); if (old.outUrl) URL.revokeObjectURL(old.outUrl); S.pages[S.at] = p; } else { S.pages.push(p); S.at = S.pages.length - 1; }
      S.retake = null;
      if (p.hdr || p.extra.length) { S.flat = null; S.flatOf = null; } else { S.flat = warp(S.src, q); S.flatOf = p; S.flatN = 0; }
      await render(p);
      busy(false);
      edit(S.at);
    } catch (e) { busy(false); toast(e.message || 'Не получилось выпрямить лист'); }
  }
  async function flatOf(p) {
    if (S.flatOf === p && S.flat && S.flatN === p.extra.length) return S.flat;
    const c = await canvasOf(p.src, 1e5);
    let flat = warp(c, p.q);
    if (p.extra.length || p.hdr) {
      const size = { W: flat.width, H: flat.height };
      const list = [flat];
      const add = async (h, q) => { if (h) list.push(warp(await canvasOf(h.src, 1e5), q.map((x) => ({ x: x.x * h.k, y: x.y * h.k })), size)); };
      await add(p.hdr, p.q);
      for (const x of p.extra) { list.push(warp(await canvasOf(x.src, 1e5), x.q, size)); await add(x.hdr, x.q); }
      flat = mergeFlats(list);
    }
    S.flat = flat; S.flatOf = p; S.flatN = p.extra.length;
    return flat;
  }
  async function render(p) {
    const flat = await flatOf(p);
    const out = rotated(enhance(flat, p.mode, p.dark, p.glare, p.dust !== false), p.rot);
    p.out = await toBlob(out, 0.9);
    p.th = await thumb(out);
    if (p.thUrl) URL.revokeObjectURL(p.thUrl);
    if (p.outUrl) URL.revokeObjectURL(p.outUrl);
    p.thUrl = URL.createObjectURL(p.th);
    p.outUrl = URL.createObjectURL(p.out);
  }
  function edit(i) {
    if (!S || !S.pages[i]) return;
    S.at = i;
    S.glareFor = null;
    setMode('edit');
    const p = S.pages[i];
    $('scRes').src = p.outUrl;
    for (const b of $('scSeg').children) b.setAttribute('aria-pressed', String(b.dataset.m === p.mode));
    $('scTune').hidden = p.mode === 'orig';
    $('scDark').value = String(Math.round(p.dark * 100));
    $('scGlare').setAttribute('aria-pressed', String(!!p.glare));
    $('scGlare').hidden = p.mode === 'orig';
    $('scDust').setAttribute('aria-pressed', String(p.dust !== false));
    $('scDust').hidden = p.mode === 'orig' || p.mode === 'color';
    $('scGlare2').textContent = p.extra.length ? `＋ Кадр от бликов · ${p.extra.length + 1}` : '＋ Кадр от бликов';
    $('scGlare2').disabled = p.extra.length >= 3 || !(S.stream || !navigator.mediaDevices);
  }
  // Пересчитать открытую страницу (режим, тон, блики, поворот)
  let reT = 0;
  async function rerender(text, delay = 0) {
    const p = S && S.pages[S.at];
    if (!p) return;
    clearTimeout(reT);
    reT = setTimeout(async () => {
      if (!S || S.busy) { if (S) rerender(text, 120); return; }
      busy(true, text || 'Обработка…');
      await frame();
      try { await render(p); } catch (e) { toast(e.message); }
      busy(false);
      if (S && S.pages[S.at] === p) edit(S.at);
    }, delay);
  }
  function reMode(m) {
    const p = S && S.pages[S.at];
    if (!p || p.mode === m) return;
    p.mode = m;
    ls.set('mps.scanMode', m);
    for (const b of $('scSeg').children) b.setAttribute('aria-pressed', String(b.dataset.m === m));
    rerender();
  }
  function rotate() { const p = S && S.pages[S.at]; if (!p || S.busy) return; p.rot = (p.rot + 1) % 4; rerender('Поворачиваю…'); }
  async function recrop() {
    const p = S && S.pages[S.at];
    if (!p || S.busy) return;
    busy(true, 'Открываю снимок…');
    try { S.src = await canvasOf(p.src, 1e5); } catch (e) { busy(false); toast(e.message); return; }
    S.srcHdr = null; S.retake = null; // HDR-кадр и кадры от бликов остаются при странице
    busy(false);
    S.q = p.q.map((x) => ({ ...x }));
    S.qAll = false;
    crop();
  }
  async function delPage() {
    const i = S && S.at;
    if (i == null || !S.pages[i] || S.busy) return;
    if (!(await ask(`Удалить страницу ${i + 1}?`, 'Удалить'))) return;
    const [p] = S.pages.splice(i, 1);
    URL.revokeObjectURL(p.thUrl); if (p.outUrl) URL.revokeObjectURL(p.outUrl);
    if (S.flatOf === p) { S.flat = null; S.flatOf = null; }
    if (!S.pages.length) { S.at = null; cam(); return; }
    edit(Math.min(i, S.pages.length - 1));
  }
  function retake() { if (!S || S.busy) return; S.retake = S.at; S.glareFor = null; cam(); }
  function more() { if (!S || S.busy) return; S.retake = null; S.glareFor = null; S.at = null; cam(); }
  function glareShot() {
    const p = S && S.pages[S.at];
    if (!p || S.busy || p.extra.length >= 3) return;
    S.glareFor = S.at; S.retake = null;
    if (!S.stream) { setMode('cam'); return; } // без камеры — «Снять фото» / «Из галереи»
    toast('Наклоните телефон, чтобы блик сместился, и снимите тот же лист ещё раз');
    cam();
  }
  // Лента страниц снизу: открыть страницу
  function paintStrip() {
    const box = $('scStrip');
    box.replaceChildren();
    box.hidden = S.mode === 'crop' || !S.pages.length || (S.mode === 'edit' && S.pages.length < 2);
    S.pages.forEach((p, i) => {
      const b = el('button', 'sc-th' + (S.mode === 'edit' && S.at === i ? ' on' : '') + (S.retake === i || S.glareFor === i ? ' re' : ''));
      b.type = 'button';
      b.setAttribute('aria-label', `Страница ${i + 1}`);
      const im = el('img');
      im.src = p.thUrl; im.alt = '';
      b.append(im, el('b', '', String(i + 1)));
      b.onclick = () => { if (S.busy) return; if (S.mode === 'cam') { clearTimeout(S.timer); S.retake = null; } edit(i); };
      box.append(b);
    });
    if (S.mode === 'edit') { const on = box.querySelector('.on'); if (on) on.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }
  }
  async function done() {
    if (!S || S.busy || !S.pages.length) return;
    const t = tr('Скан');
    const files = S.pages.map((p, i) => new File([p.out], `${t} ${i + 1}.jpg`, { type: 'image/jpeg' }));
    await close(true);
    give(files);
  }

  function wire() {
    wireMenu();
    wireCrop();
    const d = $('scDlg');
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      if (!S) return;
      if ((S.mode === 'crop' || S.mode === 'cam') && fromEdit() && S.pages[S.at]) edit(S.at);
      else close();
    });
    $('scX').onclick = () => close();
    $('scShot').onclick = snap;
    $('scAuto').onclick = () => { S.auto = !S.auto; ls.set('mps.scanAuto', S.auto ? '1' : '0'); S.hist = []; paintHead(); };
    $('scTorch').onclick = () => setTorch(!S.torch);
    $('scGalB').onclick = () => $('scGal').click();
    $('scNcShot').onclick = () => $('scPhoto').click();
    $('scNcGal').onclick = () => $('scGal').click();
    for (const id of ['scPhoto', 'scGal']) $(id).onchange = () => { const f = $(id).files[0]; $(id).value = ''; if (f) { if (S && S.mode === 'cam') clearTimeout(S.timer); fromFile(f); } };
    $('scDone').onclick = done;
    $('scEdDone').onclick = done;
    $('scBack').onclick = () => { if (!S) return; if (fromEdit() && S.pages[S.at]) edit(S.at); else cam(); };
    $('scAll').onclick = () => {
      if (!S || !S.src) return;
      if (S.qAll) { const r = guess(S.src); S.q = r.q; S.qAll = false; if (!r.found) toast('Лист не нашёлся — поставьте углы сами'); } else { S.q = fullFrame(S.src); S.qAll = true; }
      $('scAll').textContent = S.qAll ? 'Найти лист' : 'Весь кадр';
      drawCrop();
    };
    $('scNext').onclick = accept;
    for (const b of $('scSeg').children) b.onclick = () => reMode(b.dataset.m);
    $('scDark').oninput = () => {
      const p = S && S.pages[S.at];
      if (!p) return;
      p.dark = Number($('scDark').value) / 100;
      ls.set('mps.scanDark', String(p.dark));
      rerender('', 280);
    };
    $('scGlare').onclick = () => {
      const p = S && S.pages[S.at];
      if (!p || S.busy) return;
      p.glare = !p.glare;
      ls.set('mps.scanGlare', p.glare ? '1' : '0');
      $('scGlare').setAttribute('aria-pressed', String(p.glare));
      rerender();
    };
    $('scGlare2').onclick = glareShot;
    $('scDust').onclick = () => {
      const p = S && S.pages[S.at];
      if (!p || S.busy) return;
      p.dust = p.dust === false;
      ls.set('mps.scanDust', p.dust ? '1' : '0');
      $('scDust').setAttribute('aria-pressed', String(p.dust));
      rerender();
    };
    $('scRot').onclick = rotate;
    $('scCorners').onclick = recrop;
    $('scRetake').onclick = retake;
    $('scDel').onclick = delPage;
    $('scMore').onclick = more;
    window.addEventListener('resize', () => { if (S && S.mode === 'crop') drawCrop(); });
    // Вернулись в приложение — камера могла остановиться (iOS её гасит)
    // Ушли из приложения — камеру и фонарик выключить; вернулись к камере — включить снова
    document.addEventListener('visibilitychange', () => {
      if (!S) return;
      if (document.visibilityState === 'hidden') { if (S.stream && !S.busy) stopCam(); return; }
      if (S.mode === 'cam' && !S.busy && !(S.stream && S.stream.getVideoTracks().some((t) => t.readyState === 'live'))) cam();
    });
    window.addEventListener('pagehide', () => { if (S) stopCam(); });
    // окно закрыли любым путём — камера не должна остаться включённой
    d.addEventListener('close', () => { if (S && S.stream) stopCam(); });
    $('scHdr').onclick = () => { S.hdr = !S.hdr; ls.set('mps.scanHdr', S.hdr ? '1' : '0'); paintHead(); };
  }

  return { pick, wire, open, _test: { findQuad, refine, grayOf, warp, enhance, mergeFlats, align, lumOf, despeckle, smooth3, homography, pageSize, fromFile, guess, state: () => S } };
})();
