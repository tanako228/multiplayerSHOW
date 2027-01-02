/* ---------- Презентация → PPTX: подготовка слайдов ----------
   PptxSave.run(презентация) — собрать, спросить файл, сказать, что вышло. Сам файл пишет pptxout.js (main.js: 'pptx:save').
   Слайд строится той же сценой в невидимой рамке 1920 px: в PPTX идёт то, что видно на экране, — подставленный текст (песня, стих, ссылка),
   размер букв после подгонки, подложка под текстом отдельной фигурой. Песня и стих становятся обычным текстом — в PowerPoint его правят как угодно. */
const PptxSave = (() => {
  const W = 1920;
  const hex2 = (v) => Math.round(v).toString(16).padStart(2, '0');
  const css = (v) => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(v || ''); return m ? { color: '#' + [m[1], m[2], m[3]].map((x) => hex2(Number(x))).join(''), op: m[4] == null ? 1 : Number(m[4]) } : null; };
  const fontName = (f) => Scene.FONT_NAMES[f] || f || 'Segoe UI';
  const clean = (o) => JSON.parse(JSON.stringify(o));

  // Текст, как он стоит на экране, → строка с метками <b> <i> <u> <c=…> <s=…>; root — от него считаются размер и цвет
  function rich(root) {
    const base = getComputedStyle(root), px = parseFloat(base.fontSize) || 1;
    let out = '';
    const nl = () => { if (out && !out.endsWith('\n')) out += '\n'; };
    const walk = (n) => {
      if (n.nodeType === 3) {
        if (!n.nodeValue) return;
        const s = getComputedStyle(n.parentElement);
        const keep = /pre/.test(s.whiteSpace);
        let t = keep ? n.nodeValue : n.nodeValue.replace(/\s+/g, ' ');
        if (s.textTransform === 'lowercase') t = t.toLowerCase(); else if (s.textTransform === 'capitalize') t = t.replace(/(^|[\s«("—-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
        if (!t) return;
        const k = Math.round((parseFloat(s.fontSize) / px) * 100) / 100, c = css(s.color), b0 = css(base.color);
        if (k < 0.7 && /^\d+$/.test(t.trim())) { out += t.trim().replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]); return; } // номер стиха
        const tags = [];
        if (Number(s.fontWeight) >= 600 && Number(base.fontWeight) < 600) tags.push(['<b>', '</b>']);
        if (s.fontStyle === 'italic' && base.fontStyle !== 'italic') tags.push(['<i>', '</i>']);
        if (n.parentElement.closest('u') && root.contains(n.parentElement.closest('u'))) tags.push(['<u>', '</u>']);
        if (c && b0 && c.op > 0 && c.color !== b0.color) tags.push([`<c=${c.color}>`, '</c>']);
        if (Math.abs(k - 1) > 0.02 && k > 0) tags.push([`<s=${k}>`, '</s>']);
        out += tags.map((x) => x[0]).join('') + t + tags.reverse().map((x) => x[1]).join('');
        return;
      }
      if (n.nodeType !== 1) return;
      if (n.tagName === 'BR') { out += '\n'; return; }
      const d = getComputedStyle(n).display;
      if (d === 'none') return;
      const block = n !== root && /^(block|flex|grid|list-item)$/.test(d);
      if (block) nl();
      n.childNodes.forEach(walk);
      if (block) nl();
    };
    walk(root);
    return out.replace(/\n$/, '');
  }

  function textObjs(o, el, H, box) {
    const tx = el._tx;
    const rect = (e) => { // место внутри экрана, без поворота самого блока
      const t = el.style.transform; el.style.transform = 'none';
      const a = box.getBoundingClientRect(), b = e.getBoundingClientRect();
      el.style.transform = t;
      return { x: ((b.left - a.left) / a.width) * 100, y: ((b.top - a.top) / a.height) * 100, w: (b.width / a.width) * 100, h: (b.height / a.height) * 100 };
    };
    const size = (e) => (parseFloat(getComputedStyle(e).fontSize) / H) * 100;
    const out = [];
    const p = o.plate || {};
    const base = { ...clean(o), ...(o.fit === 'box' ? rect(el) : {}), fontName: fontName(o.font), case: o.case === 'upper' || (!o.case && o.upper) ? 'upper' : '', upper: false };
    if (p.on) { // подложка — своей фигурой под текстом, с той же анимацией
      const look = { kind: 'rect', rot: o.rot, opacity: o.opacity, anim: clean(o.anim || {}), fill: { type: 'color', color: p.color, op: p.op }, radius: p.radius, stroke: p.stroke, shadow: p.shadow, name: 'Подложка' };
      const list = p.mode === 'lines' ? [...el.querySelectorAll(':scope > .plw')].map(rect) : [rect(el._plate || el._pl)];
      if (!list.length) for (const s of tx.querySelectorAll('.ln2')) for (const r of s.getClientRects()) { const a = box.getBoundingClientRect(); if (r.width > 1) list.push({ x: ((r.left - a.left) / a.width) * 100, y: ((r.top - a.top) / a.height) * 100, w: (r.width / a.width) * 100, h: (r.height / a.height) * 100 }); }
      for (const r of list) out.push({ ...look, ...r });
    }
    const cols = [...tx.querySelectorAll('.pc')].filter((e) => e.textContent.trim());
    if (cols.length > 1) for (const c of cols) out.push({ ...base, ...rect(c), pad: 0, text: rich(c), size: size(c), fill: { type: 'none' }, stroke: null }); // два перевода рядом — двумя блоками
    else out.push({ ...base, text: rich(tx), size: size(tx) });
    return out;
  }

  // Слайд без шаблона (старый вид и блоки текста поверх): берём прямо с экрана
  function plainText(e, H, box, extra = {}) {
    const a = box.getBoundingClientRect(), b = e.getBoundingClientRect(), s = getComputedStyle(e), c = css(s.color) || { color: '#ffffff', op: 1 };
    return { kind: 'text', name: 'Текст', x: ((b.left - a.left) / a.width) * 100, y: ((b.top - a.top) / a.height) * 100, w: (b.width / a.width) * 100, h: (b.height / a.height) * 100, text: rich(e), size: (parseFloat(s.fontSize) / H) * 100,
      fontName: s.fontFamily.split(',')[0].replace(/["']/g, '').trim(), weight: Number(s.fontWeight) || 400, italic: s.fontStyle === 'italic', align: { left: 'left', start: 'left', right: 'right', end: 'right', justify: 'justify' }[s.textAlign] || 'center', valign: 'middle',
      lh: parseFloat(s.lineHeight) / parseFloat(s.fontSize) || 1.25, pad: 0, tfill: { type: 'color', ...c }, fill: { type: 'none' }, ...extra };
  }
  const full = (o) => ({ x: 0, y: 0, w: 100, h: 100, ...o });

  async function slideOf(item, slide, host, ratio) {
    const c = contentOf(item, slide);
    const s = { bg: { type: 'color', color: '#000000' }, objs: [], trans: ownTransition(item, slide) || transition(), lost: [] };
    const fit = { contain: 'contain', cover: 'cover', fill: 'fill' }[c.fit] || 'contain';
    if (c.type === 'image' || c.type === 'video') { s.objs.push(full({ kind: c.type, name: slide.name || '', url: c.url, path: slide.path, fit, opacity: 1 })); return s; }
    if (c.type !== 'text' && c.type !== 'custom') { s.lost.push({ map: 'карта', live: 'камера или захват' }[c.type] || 'слайд'); return s; }
    const H = Math.round(W / ratio);
    host.style.height = H + 'px';
    const layer = Scene.build({ ...c, edit: true, style: { ...c.style, still: true } });
    host.replaceChildren(layer);
    Scene.refit(host);
    await new Promise((r) => setTimeout(r, 30)); // подгонка текста — после первой раскладки
    const t = Scene.pickTpl(c);
    const bgOf = (bg) => {
      if (!bg || !bg.type || bg.type === 'none') return;
      if (bg.type === 'video') s.objs.push(full({ kind: 'video', name: 'Фон', url: bg.url, path: bg.path, fit: 'cover', opacity: 1 }));
      else if (bg.type === 'image') s.bg = { type: 'image', url: bg.url, path: bg.path }; else s.bg = clean(bg);
      if (Number(bg.dim) > 0) s.objs.push(full({ kind: 'rect', name: 'Затемнение', fill: { type: 'color', color: '#000000', op: Math.min(0.95, bg.dim) } }));
    };
    if (t) {
      bgOf(t.bg);
      const els = new Map([...layer.querySelectorAll(':scope > .ob')].map((e) => [e.dataset.oid, e]));
      for (const o of (t.objs || []).filter((x) => x && !x.hidden)) {
        const el = els.get(String(o.id || ''));
        if (!el) continue; // пустое поле — на экране его тоже нет
        if (o.kind === 'html') { if (o.shot) s.objs.push({ ...clean(o), kind: 'image', url: o.shot.url, path: o.shot.path, fit: 'fill' }); else s.lost.push('HTML'); } // в PowerPoint — снимком
        else if (o.kind === 'text') s.objs.push(...textObjs(o, el, H, host));
        else s.objs.push({ ...clean(o), ...(o.chart ? { fontName: fontName(o.chart.font) } : {}) });
      }
    } else {
      const st = c.style || {};
      bgOf(st.bgUrl ? { type: st.bgVideo ? 'video' : 'image', url: st.bgUrl, dim: st.dim } : { type: 'color', color: st.bg || '#000000' });
      for (const e of layer.querySelectorAll('.body, .ref')) if (!e.hidden && e.textContent.trim()) s.objs.push(plainText(e, H, host));
    }
    for (const [i, e] of (c.elements || []).entries()) { // блоки старого своего слайда
      const el = layer.querySelectorAll(':scope > .el')[i];
      if (!el) continue;
      const at = { x: e.x, y: e.y, w: e.w, h: e.h, rot: e.rot, opacity: e.opacity, radius: e.radius };
      if (e.kind === 'text') s.objs.push(plainText(el, H, host, { ...at, valign: e.valign || 'middle', ...(e.bgColor ? { fill: { type: 'color', color: e.bgColor, op: 1 } } : {}) }));
      else if (e.kind === 'image') s.objs.push({ kind: 'image', name: 'Картинка', url: e.url, path: e.path, fit: e.fit === 'cover' ? 'cover' : 'contain', ...at });
    }
    return s;
  }

  // WEBP, SVG и другое, чего PowerPoint не знает, — в PNG прямо здесь
  const pngs = new Map();
  async function png(url) {
    if (!pngs.has(url)) pngs.set(url, (async () => {
      const im = new Image();
      im.src = url;
      await im.decode();
      const w = im.naturalWidth || W, h = im.naturalHeight || Math.round((W * 9) / 16), k = Math.min(1, 3840 / Math.max(w, h));
      const c = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(h * k) });
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    })().catch(() => ''));
    return pngs.get(url);
  }
  async function toPng(x) {
    if (!x || !x.url || x.kind === 'video' || /^data:image\/(png|jpeg|gif)/.test(x.url) || /\.(png|jpe?g|gif|bmp)([?#]|$)/i.test(x.url)) return;
    const d = await png(x.url);
    if (d) { x.url = d; x.path = ''; }
  }

  let busy = false;
  async function run(item) {
    if (busy) return;
    const list = item.slides.filter((s) => s.k !== 'audio');
    if (!list.length) { showNotice('В презентации нет слайдов для экрана', true); return; }
    busy = true;
    const host = Object.assign(document.createElement('div'), { className: 'stage', ariaHidden: 'true' });
    host.style.cssText = `position:fixed;left:-99999px;top:0;width:${W}px;container-type:size;overflow:hidden;pointer-events:none;visibility:hidden`;
    document.body.append(host);
    try {
      flashStatus('Готовлю PPTX…');
      if (document.fonts) await document.fonts.ready;
      const th = themeById(themeIdFor(Slides.themeKind(list[0]), item, list[0]));
      const [a, b] = (th ? Themes.aspectOf(th) : '16:9').split(':').map(Number);
      const ratio = a && b ? a / b : 16 / 9;
      const slides = [];
      for (const s of list) slides.push(await slideOf(item, s, host, ratio));
      for (const s of slides) for (const x of [s.bg, ...s.objs, ...s.objs.map((o) => o.fill)]) if (x && (x.kind === 'image' || x.type === 'image' || x.type === 'media')) await toPng(x);
      const res = await window.api.savePptx({ name: item.name, deck: { ratio, slides } });
      if (!res) return;
      if (!res.ok) { showNotice('Не получилось сохранить PPTX: ' + (res.error || ''), true); return; }
      flashStatus('Сохранено: ' + res.file.split(/[\\/]/).pop());
      const lost = [...new Set([...slides.flatMap((s) => s.lost), ...(res.lost || [])])];
      if (lost.length) Notify.show({ kind: 'warn', title: 'PPTX сохранён, но не всё', text: 'Не перенеслось: ' + lost.join(', ') });
    } finally { busy = false; pngs.clear(); host.remove(); }
  }
  return { run, slideOf };
})();
