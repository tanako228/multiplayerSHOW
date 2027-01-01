/* ===== Презентация → файл PPTX (без PowerPoint) =====
   build({ ratio, slides: [{ bg, objs, trans, hidden }] }, media) → Buffer. Слайды готовит окно (pptxsave.js): весь текст подставлен, размер шрифта — какой вышел на экране.
   media(объект или фон) → { data, ext, w, h } | null — байты картинки или видео (main.js).
   Таблица (ячейки с tb) и диаграмма (kind 'chart') — настоящие, правятся в PowerPoint; у диаграммы внутри лежит книга Excel с числами.
   Анимации: anim.in / out / more → дорожка слайда, «по „Дальше“» → по щелчку. Обратный разбор — pptx.js. */
'use strict';
const zlib = require('zlib');

/* ---------- ZIP ---------- */
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = zlib.crc32 || ((b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; });
function zip(files) {
  const parts = [], dir = [];
  let at = 0;
  for (const [name, body] of files) {
    const data = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
    const raw = /\.(png|jpe?g|gif|mp4|m4v|mov|xlsx)$/i.test(name); // уже сжаты
    const z = raw ? data : zlib.deflateRawSync(data);
    const n = Buffer.from(name, 'utf8');
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(raw ? 0 : 8, 8); h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(crc32(data), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42);
    parts.push(h, n, z); dir.push(c, n);
    at += 30 + n.length + z.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, e]);
}

/* ---------- Мелочи ---------- */
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const esc = (s) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const num = (v, d = 0) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) ? n : d; };
const int = (v) => String(Math.round(v));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hex = (c) => { let h = String(c || '').replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); return /^[\da-f]{6}/i.test(h) ? h.slice(0, 6).toUpperCase() : 'FFFFFF'; };
const clr = (c, op = 1) => `<a:srgbClr val="${hex(c)}">${num(op, 1) < 1 ? `<a:alpha val="${int(clamp(num(op, 1), 0, 1) * 100000)}"/>` : ''}</a:srgbClr>`;
const solid = (c, op) => `<a:solidFill>${clr(c, op)}</a:solidFill>`;
const rels = (l) => HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${l.map(([id, type, to, ext]) => `<Relationship Id="${id}" Type="${/^http/.test(type) ? type : REL + type}" Target="${esc(to)}"${ext ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

function build(deck, media) {
  const ratio = num(deck.ratio, 16 / 9);
  const H = 6858000, W = Math.round(H * ratio);
  const X = (v) => (num(v) / 100) * W, Y = (v) => (num(v) / 100) * H;
  const files = new Map();
  const types = [];
  const stored = new Map();
  let nChart = 0;
  const lost = new Set();

  // Файл один раз, сколько бы слайдов его ни показывали
  function store(o) {
    const key = o.path || o.url || '';
    if (!stored.has(key)) {
      const m = media(o);
      if (m && MIME[m.ext]) { const name = `media${stored.size + 1}.${m.ext}`; files.set('ppt/media/' + name, m.data); stored.set(key, { ...m, name, data: null }); } else stored.set(key, null);
    }
    return stored.get(key);
  }

  const slides = deck.slides.map((s, i) => slide(s, i + 1));
  const n = slides.length;
  const master = `<p:cSld><p:bg><p:bgPr>${solid('#000000')}<a:effectLst/></p:bgPr></p:bg><p:spTree>${ROOT}</p:spTree></p:cSld>`;
  files.set('ppt/slideMasters/slideMaster1.xml', HEAD + `<p:sldMaster ${NS}>${master}<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`);
  files.set('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]));
  files.set('ppt/slideLayouts/slideLayout1.xml', HEAD + `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${ROOT}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  files.set('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]));
  files.set('ppt/theme/theme1.xml', THEME);
  files.set('ppt/presentation.xml', HEAD + `<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  files.set('ppt/_rels/presentation.xml.rels', rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ...slides.map((_, i) => [`rId${i + 2}`, 'slide', `slides/slide${i + 1}.xml`]), [`rId${n + 2}`, 'theme', 'theme/theme1.xml'], [`rId${n + 3}`, 'tableStyles', 'tableStyles.xml']]));
  files.set('ppt/tableStyles.xml', HEAD + '<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>');
  files.set('_rels/.rels', rels([['rId1', 'officeDocument', 'ppt/presentation.xml']]));
  const P = 'application/vnd.openxmlformats-officedocument.presentationml.';
  const over = [['/ppt/presentation.xml', P + 'presentation.main+xml'], ['/ppt/slideMasters/slideMaster1.xml', P + 'slideMaster+xml'], ['/ppt/slideLayouts/slideLayout1.xml', P + 'slideLayout+xml'], ['/ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml'],
    ['/ppt/tableStyles.xml', P + 'tableStyles+xml'], ...slides.map((_, i) => [`/ppt/slides/slide${i + 1}.xml`, P + 'slide+xml']), ...types];
  const ext = new Set([...files.keys()].map((f) => f.split('.').pop()).filter((e) => MIME[e]));
  const ct = HEAD + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...ext].map((e) => `<Default Extension="${e}" ContentType="${MIME[e]}"/>`).join('')}${over.map(([p, t]) => `<Override PartName="${p}" ContentType="${t}"/>`).join('')}</Types>`;
  return { data: zip([['[Content_Types].xml', ct], ...files]), lost: [...lost] };

  function slide(s, no) {
    const rl = [['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']];
    const link = (type, to) => { const id = 'rId' + (rl.length + 1); rl.push([id, type, to]); return id; };
    let sid = 1;
    const ids = new Map(); // объект → номера фигур на слайде (для анимаций)
    const objs = (s.objs || []).filter((o) => o && !o.hidden);

    const fill = (f) => {
      if (!f || !f.type || f.type === 'none') return '<a:noFill/>';
      if (f.type === 'gradient') return grad(f);
      if (f.type === 'media') { const m = f.url && store(f); return m && !/mp4|m4v|mov/.test(m.ext) ? `<a:blipFill><a:blip r:embed="${link('image', '../media/' + m.name)}"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>` : '<a:noFill/>'; }
      return solid(f.color, f.op);
    };
    const grad = (f) => `<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0">${clr(f.a || f.color, f.opA != null ? f.opA : f.op)}</a:gs><a:gs pos="100000">${clr(f.b || f.color, f.opB != null ? f.opB : f.op)}</a:gs></a:gsLst>${f.radial ? '<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>' : `<a:lin ang="${int((((num(f.angle, 90) - 90) % 360) + 360) % 360 * 60000)}" scaled="0"/>`}</a:gradFill>`;
    const line = (k, extra = '') => (k && num(k.w) > 0 ? `<a:ln w="${int(clamp(Y(k.w), 1, 2e7))}">${solid(k.color, k.op)}<a:prstDash val="solid"/><a:round/>${extra}</a:ln>` : '<a:ln><a:noFill/></a:ln>');
    const shadow = (q) => (q && q.on ? `<a:effectLst><a:outerShdw blurRad="${int(Y(q.blur))}" dist="${int(Y(q.dist))}" dir="${int((((num(q.angle, 90) % 360) + 360) % 360) * 60000)}" algn="ctr" rotWithShape="0">${clr(q.color, q.op)}</a:outerShdw></a:effectLst>` : '');
    const xfrm = (o, tag = 'a:xfrm') => `<${tag}${num(o.rot) ? ` rot="${int(((num(o.rot) % 360) + 360) % 360 * 60000)}"` : ''}${o.flipX ? ' flipH="1"' : ''}${o.flipY ? ' flipV="1"' : ''}><a:off x="${int(X(o.x))}" y="${int(Y(o.y))}"/><a:ext cx="${int(Math.max(0, X(o.w)))}" cy="${int(Math.max(0, Y(o.h)))}"/></${tag}>`;
    const rectGeom = (o) => { const r = Math.min(X(o.w), Y(o.h)); const k = r ? clamp(Y(o.radius) / r, 0, 0.5) : 0; return k > 0.002 ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${int(k * 100000)}"/></a:avLst></a:prstGeom>` : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'; };
    const nv = (o) => { const id = ++sid; if (!ids.has(o)) ids.set(o, []); ids.get(o).push(id); return `<p:cNvPr id="${id}" name="${esc(o.name || 'Объект')}"/>`; };

    /* --- Текст --- */
    function runs(text, base) {
      let st = [];
      const out = [[]];
      for (const part of String(text == null ? '' : text).split(/(<(?:\/?[biu]|\/[cs]|c=#[\da-f]{6}|s=\d+(?:\.\d+)?)>)/i)) {
        const m = /^<(\/?)([biucs])(?:=([^>]+))?>$/i.exec(part);
        if (m) { const t = m[2].toLowerCase(); if (m[1]) { const k = st.map((x) => x[0]).lastIndexOf(t); if (k >= 0) st = st.filter((_, j) => j !== k); } else st = [...st, [t, m[3]]]; continue; }
        part.split('\n').forEach((t, k) => { if (k) out.push([]); if (t) out[out.length - 1].push([t, st]); });
      }
      return out.map((p) => p.map(([t, l]) => {
        const has = (k) => l.some((x) => x[0] === k), c = l.filter((x) => x[0] === 'c').pop(), k = l.filter((x) => x[0] === 's').reduce((v, x) => v * num(x[1], 1), 1);
        return `<a:r>${rpr(base, { b: has('b'), i: has('i'), u: has('u'), c: c && c[1], k })}<a:t>${esc(t)}</a:t></a:r>`;
      }).join(''));
    }
    const pts = (v) => clamp(Math.round(((num(v, 5) / 100) * H) / 127), 100, 400000); // % высоты → сотые пункта
    const rpr = (o, x = {}, tag = 'a:rPr') => {
      const f = o.tfill || {};
      const up = { upper: 'all' }[o.case || (o.upper ? 'upper' : '')];
      const ol = o.tstroke && num(o.tstroke.w) > 0 ? line(o.tstroke) : '';
      const paint = x.c ? solid(x.c, f.op) : f.type === 'gradient' ? grad(f) : f.type === 'cut' ? solid('#ffffff') : solid(f.color || '#ffffff', f.op);
      const font = esc(o.fontName || o.font || 'Calibri');
      return `<${tag} lang="ru-RU" sz="${clamp(Math.round(pts(o.size) * num(x.k, 1)), 100, 400000)}"${x.b || num(o.weight, 500) >= 600 ? ' b="1"' : ' b="0"'}${x.i || o.italic ? ' i="1"' : ''}${x.u || o.underline ? ' u="sng"' : ''}${o.strike ? ' strike="sngStrike"' : ''}${up ? ` cap="${up}"` : ''}${num(o.ls) ? ` spc="${clamp(int(pts(o.size) * num(o.ls)), -40000, 40000)}"` : ''} dirty="0">${ol}${paint}${shadow(o.tshadow)}<a:latin typeface="${font}"/><a:cs typeface="${font}"/></${tag}>`;
    };
    const ppr = (o) => `<a:pPr marL="0" indent="0" algn="${{ left: 'l', right: 'r', justify: 'just' }[o.align] || 'ctr'}"><a:lnSpc><a:spcPct val="${int(clamp(num(o.lh, 1.25) / 1.2, 0.3, 5) * 100000)}"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef><a:buNone/></a:pPr>`;
    const paras = (o) => runs(o.text, o).map((r) => `<a:p>${ppr(o)}${r}${r ? '' : rpr(o, {}, 'a:endParaRPr')}</a:p>`).join('');
    const ANCH = { top: 't', bottom: 'b' };
    const body = (o, tag = 'p:txBody') => { const p = int(Y(o.pad)); return `<${tag}><a:bodyPr wrap="square" lIns="${p}" tIns="${p}" rIns="${p}" bIns="${p}" rtlCol="0" anchor="${ANCH[o.valign] || 'ctr'}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paras(o)}</${tag}>`; };

    /* --- Объекты --- */
    const sp = (o, geom, props, txt = '') => `<p:sp><p:nvSpPr>${nv(o)}<p:cNvSpPr${txt ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(o)}${geom}${props}</p:spPr>${txt || '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="ru-RU"/></a:p></p:txBody>'}</p:sp>`;
    function poly(o) {
      const K = 100000;
      const P0 = (l, z) => l.map(([x, y], i) => `<a:${i ? 'lnTo' : 'moveTo'}><a:pt x="${int(x * K)}" y="${int(y * K)}"/></a:${i ? 'lnTo' : 'moveTo'}>`).join('') + (z ? '<a:close/>' : '');
      const rings = Array.isArray(o.rings) ? o.rings : [o.pts || []];
      const r = rings.filter((x) => x.length > 2), l = (o.lines || []).filter((x) => x.length > 1);
      return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst>${r.length ? `<a:path w="${K}" h="${K}">${r.map((x) => P0(x, true)).join('')}</a:path>` : ''}${l.length ? `<a:path w="${K}" h="${K}" fill="none">${l.map((x) => P0(x)).join('')}</a:path>` : ''}</a:pathLst></a:custGeom>`;
    }
    function pic(o) {
      const m = store(o);
      if (!m) { lost.add(o.kind === 'video' ? 'видео' : 'картинка'); return ''; }
      const video = /mp4|m4v|mov/.test(m.ext);
      const c = o.crop || {};
      const cr = { l: num(c.l), t: num(c.t), r: num(c.r), b: num(c.b) };
      let box = o;
      // «Заполнить» — срезать лишнее, «вписать» — рамка по размеру картинки
      const iw = num(m.w) * (1 - (cr.l + cr.r) / 100), ih = num(m.h) * (1 - (cr.t + cr.b) / 100), bw = X(o.w), bh = Y(o.h);
      if (iw > 0 && ih > 0 && bw > 0 && bh > 0) {
        const k = iw / ih / (bw / bh);
        if (o.fit === 'contain') box = k > 1 ? { ...o, y: o.y + (o.h * (1 - 1 / k)) / 2, h: o.h / k } : { ...o, x: o.x + (o.w * (1 - k)) / 2, w: o.w * k };
        else if (o.fit !== 'fill') { const cut = (1 - (k > 1 ? 1 / k : k)) / 2; if (k > 1) { const q = (100 - cr.l - cr.r) * cut; cr.l += q; cr.r += q; } else { const q = (100 - cr.t - cr.b) * cut; cr.t += q; cr.b += q; } }
      }
      const src = Object.values(cr).some((v) => v > 0.005) ? `<a:srcRect ${Object.entries(cr).map(([k, v]) => `${k}="${int(v * 1000)}"`).join(' ')}/>` : '';
      let poster = '../media/' + m.name, nvp = '<p:nvPr/>', click = '';
      if (video) {
        files.set('ppt/media/poster.png', POSTER);
        poster = '../media/poster.png';
        const v = link('video', '../media/' + m.name), e = link('http://schemas.microsoft.com/office/2007/relationships/media', '../media/' + m.name);
        nvp = `<p:nvPr><a:videoFile r:link="${v}"/><p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}"><p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" r:embed="${e}"/></p:ext></p:extLst></p:nvPr>`;
        click = '<a:hlinkClick r:id="" action="ppaction://media"/>';
      }
      const op = num(o.opacity, 1);
      const nvx = nv(o);
      return `<p:pic><p:nvPicPr>${click ? nvx.replace('/>', `>${click}</p:cNvPr>`) : nvx}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>${nvp}</p:nvPicPr><p:blipFill><a:blip r:embed="${link('image', poster)}">${op < 1 ? `<a:alphaModFix amt="${int(op * 100000)}"/>` : ''}</a:blip>${src}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(box)}${rectGeom(box)}${line(o.stroke)}${shadow(o.shadow)}</p:spPr></p:pic>`;
    }
    const frame = (o, uri, inner) => `<p:graphicFrame><p:nvGraphicFramePr>${nv(o)}<p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${xfrm({ ...o, rot: 0 }, 'p:xfrm')}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/${uri}">${inner}</a:graphicData></a:graphic></p:graphicFrame>`;
    function table(cells) {
      const R = Math.max(...cells.map((o) => o.tb.r)) + 1, C = Math.max(...cells.map((o) => o.tb.c)) + 1;
      const get = (r, c) => cells.find((o) => o.tb.r === r && o.tb.c === c);
      const box = { name: 'Таблица', x: get(0, 0).x, y: get(0, 0).y, w: 0, h: 0 };
      for (let c = 0; c < C; c++) box.w += num(get(0, c).w);
      for (let r = 0; r < R; r++) box.h += num(get(r, 0).h);
      const edge = (o) => (o.stroke && num(o.stroke.w) > 0 ? ['L', 'R', 'T', 'B'].map((k) => `<a:ln${k} w="${int(Y(o.stroke.w) * 2)}">${solid(o.stroke.color, o.stroke.op)}</a:ln${k}>`).join('') : '');
      const xml = frame(box, 'table', `<a:tbl><a:tblPr/><a:tblGrid>${Array.from({ length: C }, (_, c) => `<a:gridCol w="${int(X(get(0, c).w))}"/>`).join('')}</a:tblGrid>${Array.from({ length: R }, (_, r) => `<a:tr h="${int(Y(get(r, 0).h))}">${Array.from({ length: C }, (_, c) => { const o = get(r, c), p = int(Y(o.pad)); return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${paras(o)}</a:txBody><a:tcPr marL="${p}" marR="${p}" marT="${int(Y(o.pad) / 2)}" marB="${int(Y(o.pad) / 2)}" anchor="${ANCH[o.valign] || 'ctr'}">${edge(o)}${fill(o.fill)}</a:tcPr></a:tc>`; }).join('')}</a:tr>`).join('')}</a:tbl>`);
      for (const o of cells) ids.set(o, ids.get(box));
      return xml;
    }
    function obj(o) {
      const op = num(o.opacity, 1);
      const dim = (f) => (op < 1 && f && f.type && f.type !== 'none' ? { ...f, op: num(f.op, 1) * op, ...(f.opA != null ? { opA: f.opA * op } : {}), ...(f.opB != null ? { opB: f.opB * op } : {}) } : f);
      const st = o.stroke && op < 1 ? { ...o.stroke, op: num(o.stroke.op, 1) * op } : o.stroke;
      const look = fill(dim(o.fill)) + line(st) + shadow(o.shadow);
      if (o.kind === 'text') return sp(o, rectGeom(o), look, body({ ...o, tfill: dim(o.tfill) }));
      if (o.kind === 'image' || o.kind === 'video') return pic(o);
      if (o.kind === 'ellipse') return sp(o, '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>', look);
      if (o.kind === 'poly') return sp(o, poly(o), look);
      if (o.kind === 'line' || o.kind === 'arrow') return `<p:cxnSp><p:nvCxnSpPr>${nv(o)}<p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm({ ...o, y: num(o.y) + num(o.h) / 2, h: 0 })}<a:prstGeom prst="line"><a:avLst/></a:prstGeom>${line({ w: 0.5, color: '#ffffff', ...st }, o.kind === 'arrow' ? '<a:tailEnd type="triangle"/>' : '')}${shadow(o.shadow)}</p:spPr></p:cxnSp>`;
      if (o.kind === 'chart') return frame(o, 'chart', `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${link('chart', `../charts/chart${chart(o)}.xml`)}"/>`);
      return sp(o, rectGeom(o), look);
    }

    // Таблицы и группы — целиком, если идут подряд и не двигаются порознь
    let tree = '';
    const animated = (o) => o.anim && ((o.anim.in && o.anim.in.type && o.anim.in.type !== 'none') || (o.anim.out && ['cmd', 'auto'].includes(o.anim.out.trigger) && o.anim.out.type !== 'none') || (o.anim.more || []).length);
    for (let i = 0; i < objs.length;) {
      const o = objs[i];
      let j = i + 1;
      if (o.group) while (j < objs.length && objs[j].group === o.group) j++;
      const g = objs.slice(i, j);
      const R = Math.max(...g.map((x) => (x.tb ? x.tb.r : 0))) + 1, C = Math.max(...g.map((x) => (x.tb ? x.tb.c : 0))) + 1;
      const same = new Set(g.map((x) => JSON.stringify(x.anim || null))).size === 1;
      if (o.tb && same && g.every((x) => x.tb && x.kind === 'text') && g.length === R * C && new Set(g.map((x) => x.tb.r + ':' + x.tb.c)).size === g.length) tree += table(g);
      else if (g.length > 1 && !g.some(animated)) {
        const x0 = Math.min(...g.map((x) => X(x.x))), y0 = Math.min(...g.map((x) => Y(x.y))), x1 = Math.max(...g.map((x) => X(x.x) + X(x.w))), y1 = Math.max(...g.map((x) => Y(x.y) + Y(x.h)));
        const b = `<a:off x="${int(x0)}" y="${int(y0)}"/><a:ext cx="${int(x1 - x0)}" cy="${int(y1 - y0)}"/><a:chOff x="${int(x0)}" y="${int(y0)}"/><a:chExt cx="${int(x1 - x0)}" cy="${int(y1 - y0)}"/>`;
        tree += `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${++sid}" name="Группа"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>${b}</a:xfrm></p:grpSpPr>${g.map(obj).join('')}</p:grpSp>`;
      } else tree += g.map(obj).join('');
      i = j;
    }
    const bg = s.bg || {};
    let bgx = solid('#000000');
    if (bg.type === 'color') bgx = solid(bg.color); else if (bg.type === 'gradient') bgx = grad(bg);
    else if (bg.type === 'image') { const m = store(bg); if (m) bgx = `<a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="${link('image', '../media/' + m.name)}"/>${coverCut(m)}<a:stretch><a:fillRect/></a:stretch></a:blipFill>`; }
    function coverCut(m) { if (!m.w || !m.h) return ''; const k = m.w / m.h / ratio; const q = int(((1 - (k > 1 ? 1 / k : k)) / 2) * 100000); return q === '0' ? '' : k > 1 ? `<a:srcRect l="${q}" r="${q}"/>` : `<a:srcRect t="${q}" b="${q}"/>`; }
    files.set(`ppt/slides/slide${no}.xml`, HEAD + `<p:sld ${NS}${s.hidden ? ' show="0"' : ''}><p:cSld><p:bg><p:bgPr>${bgx}<a:effectLst/></p:bgPr></p:bg><p:spTree>${ROOT}${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${transition(s.trans)}${timing(objs, ids)}</p:sld>`);
    files.set(`ppt/slides/_rels/slide${no}.xml.rels`, rels(rl));
    return no;
  }

  /* --- Диаграмма с книгой Excel --- */
  function chart(o) {
    const no = ++nChart, m = { type: 'col', stack: '', cats: [], series: [], ...o.chart };
    const rnd = m.type === 'pie' || m.type === 'donut', sc = m.type === 'scatter', bub = sc && m.series.some((s) => s.sz);
    const rows = Math.max(m.cats.length, ...m.series.map((s) => s.vals.length), 1);
    const L = (i) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
    const sheet = [['', ...m.series.flatMap((s) => (sc ? ['X', s.name] : [s.name]))]];
    for (let r = 0; r < rows; r++) sheet.push([m.cats[r] || (sc ? '' : String(r + 1)), ...m.series.flatMap((s) => (sc ? [(s.xs && s.xs.length ? s.xs[r] : r + 1), s.vals[r]] : [s.vals[r]]))]);
    files.set(`ppt/embeddings/Microsoft_Excel_Sheet${no}.xlsx`, xlsx(sheet, L));
    files.set(`ppt/charts/_rels/chart${no}.xml.rels`, rels([['rId1', 'package', `../embeddings/Microsoft_Excel_Sheet${no}.xlsx`]]));
    types.push([`/ppt/charts/chart${no}.xml`, 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml']);
    const colors = ['#2f7f9e', '#e97132', '#3f9142', '#0f9ed5', '#a02b93', '#d9a404', '#c0504d', '#7f6fb5'];
    const str = (ref, l) => `<c:strRef><c:f>${ref}</c:f><c:strCache><c:ptCount val="${l.length}"/>${l.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`;
    const nums = (ref, l) => `<c:numRef><c:f>${ref}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${rows}"/>${l.map((v, i) => (v == null || v === '' ? '' : `<c:pt idx="${i}"><c:v>${num(v)}</c:v></c:pt>`)).join('')}</c:numCache></c:numRef>`;
    const tp = (size, b, tag = 'c:txPr', ink = m.ink || '#ffffff') => `<${tag}><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${clamp(Math.round(((num(size, 2.6) / 100) * H) / 127), 100, 400000)}" b="${b ? 1 : 0}">${solid(ink)}${m.font ? `<a:latin typeface="${esc(o.fontName || m.font)}"/>` : ''}</a:defRPr></a:pPr><a:endParaRPr lang="ru-RU"/></a:p></${tag}>`;
    const ser = (s, i, k) => {
      const c = s.color || colors[i % 8], stroke = k === 'line' || k === 'radar';
      const col = L(sc ? i * 2 + 2 : i + 1), ln = `<a:ln w="${int(Y(s.lw || m.lw || 0.5))}" cap="rnd">${solid(c)}<a:round/></a:ln>`;
      const dot = `<c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr>${solid(c)}<a:ln><a:noFill/></a:ln></c:spPr></c:marker>`;
      const pts = rnd ? s.vals.map((_, j) => [j, (s.colors || {})[j] || colors[j % 8]]) : Object.entries(s.colors || {});
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${str(`Sheet1!$${col}$1`, [s.name || ''])}</c:tx><c:spPr>${stroke ? ln : k === 'scatter' && !bub ? '<a:ln><a:noFill/></a:ln>' : solid(c)}</c:spPr>${stroke ? (m.dots ? dot : '<c:marker><c:symbol val="none"/></c:marker>') : k === 'scatter' ? (bub ? '<c:invertIfNegative val="0"/>' : dot) : k === 'bar' ? '<c:invertIfNegative val="0"/>' : ''}${stroke || k === 'scatter' || k === 'area' ? '' : pts.map(([j, q]) => `<c:dPt><c:idx val="${j}"/>${k === 'bar' ? '<c:invertIfNegative val="0"/>' : ''}<c:bubble3D val="0"/><c:spPr>${solid(q)}</c:spPr></c:dPt>`).join('')}${
        sc ? `<c:xVal>${nums(`Sheet1!$${L(i * 2 + 1)}$2:$${L(i * 2 + 1)}$${rows + 1}`, s.xs && s.xs.length ? s.xs : s.vals.map((_, j) => j + 1))}</c:xVal><c:yVal>${nums(`Sheet1!$${col}$2:$${col}$${rows + 1}`, s.vals)}</c:yVal>${bub ? `<c:bubbleSize><c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="${rows}"/>${s.vals.map((v, j) => `<c:pt idx="${j}"><c:v>${num((s.sz || [])[j], 1)}</c:v></c:pt>`).join('')}</c:numLit></c:bubbleSize><c:bubble3D val="0"/>` : '<c:smooth val="0"/>'}`
          : `<c:cat>${str(`Sheet1!$A$2:$A$${rows + 1}`, sheet.slice(1).map((r) => r[0]))}</c:cat><c:val>${nums(`Sheet1!$${col}$2:$${col}$${rows + 1}`, s.vals)}</c:val>${k === 'line' ? '<c:smooth val="0"/>' : ''}`}</c:ser>`;
    };
    const lb = `<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${m.labels ? tp(m.size, false, 'c:txPr', rnd || m.stack || m.type === 'area' ? m.lblInk || '#ffffff' : m.ink) : ''}<c:showLegendKey val="0"/><c:showVal val="${m.labels === 'val' || (m.labels && !rnd) ? 1 : 0}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="${m.labels === 'pct' && rnd ? 1 : 0}"/><c:showBubbleSize val="0"/></c:dLbls>`;
    const AX = '<c:axId val="111"/><c:axId val="222"/>';
    const grp = m.stack === '100' ? 'percentStacked' : m.stack === 'stack' ? 'stacked' : '';
    const pick = (f) => m.series.map((s, i) => [s, i]).filter(([s]) => f(s));
    const plot = (k, list) => {
      const S = list.map(([s, i]) => ser(s, i, k)).join('');
      if (k === 'bar') return `<c:barChart><c:barDir val="${m.type === 'bar' ? 'bar' : 'col'}"/><c:grouping val="${grp || 'clustered'}"/><c:varyColors val="0"/>${S}${lb}<c:gapWidth val="${int(clamp(num(m.gap, 1) * 100, 0, 500))}"/><c:overlap val="${grp ? 100 : int(clamp(num(m.over) * 100, -100, 100))}"/>${AX}</c:barChart>`;
      if (k === 'line') return `<c:lineChart><c:grouping val="${grp || 'standard'}"/><c:varyColors val="0"/>${S}${lb}<c:marker val="1"/>${AX}</c:lineChart>`;
      if (k === 'area') return `<c:areaChart><c:grouping val="${grp || 'standard'}"/><c:varyColors val="0"/>${S}${lb}${AX}</c:areaChart>`;
      if (k === 'radar') return `<c:radarChart><c:radarStyle val="${m.wash ? 'filled' : 'marker'}"/><c:varyColors val="0"/>${S}${lb}${AX}</c:radarChart>`;
      if (k === 'scatter' && bub) return `<c:bubbleChart><c:varyColors val="0"/>${S}${lb}<c:bubbleScale val="100"/><c:showNegBubbles val="0"/>${AX}</c:bubbleChart>`;
      if (k === 'scatter') return `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${S}${lb}${AX}</c:scatterChart>`;
      return m.type === 'donut' ? `<c:doughnutChart><c:varyColors val="1"/>${S}${lb}<c:firstSliceAng val="${int(num(m.angle))}"/><c:holeSize val="${int(clamp(num(m.hole, 0.6) * 100, 10, 90))}"/></c:doughnutChart>` : `<c:pieChart><c:varyColors val="1"/>${S}${lb}<c:firstSliceAng val="${int(num(m.angle))}"/></c:pieChart>`;
    };
    const main = { col: 'bar', bar: 'bar', line: 'line', area: 'area', radar: 'radar', scatter: 'scatter' }[m.type] || 'pie';
    const extra = ['col', 'bar', 'area'].includes(m.type) ? pick((s) => s.as === 'line') : [];
    const plots = plot(main, rnd ? pick((s) => s === m.series[0]) : pick((s) => !extra.length || s.as !== 'line')) + (extra.length ? plot('line', extra) : '');
    const flat = m.type === 'bar';
    const axis = (tag, id, cross, pos, show, grid, lim) => `<c:${tag}><c:axId val="${id}"/><c:scaling><c:orientation val="${tag === 'catAx' && flat && m.rev === false ? 'maxMin' : 'minMax'}"/>${lim && m.max != null && m.max !== '' ? `<c:max val="${num(m.max)}"/>` : ''}${lim && m.min != null && m.min !== '' ? `<c:min val="${num(m.min)}"/>` : ''}</c:scaling><c:delete val="${show === false ? 1 : 0}"/><c:axPos val="${pos}"/>${grid ? `<c:majorGridlines><c:spPr><a:ln w="9525">${solid(m.gridInk || '#8a9aa3', 0.6)}</a:ln></c:spPr></c:majorGridlines>` : ''}<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${tp(m.size)}<c:crossAx val="${cross}"/><c:crosses val="autoZero"/>${tag === 'valAx' ? `<c:crossBetween val="${m.type === 'area' || sc ? 'midCat' : 'between'}"/>` : '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/>'}</c:${tag}>`;
    const axes = rnd ? '' : axis(sc ? 'valAx' : 'catAx', 111, 222, flat ? 'l' : 'b', m.cAxis, false) + axis('valAx', 222, 111, flat ? 'b' : 'l', m.vAxis, m.grid, true);
    const title = m.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr/></a:pPr><a:r><a:rPr lang="ru-RU" sz="${clamp(Math.round(((num(m.titleSize, 4) / 100) * H) / 127), 100, 400000)}" b="1">${solid(m.ink || '#ffffff')}</a:rPr><a:t>${esc(m.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` : '';
    const f = o.fill && o.fill.type === 'color' ? solid(o.fill.color, o.fill.op) : '<a:noFill/>';
    files.set(`ppt/charts/chart${no}.xml`, HEAD + `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL.slice(0, -1)}"><c:roundedCorners val="0"/><c:chart>${title}<c:autoTitleDeleted val="${m.title ? 0 : 1}"/><c:plotArea><c:layout/>${plots}${axes}</c:plotArea>${m.legend ? `<c:legend><c:legendPos val="${m.legend}"/><c:overlay val="0"/>${tp(m.size)}</c:legend>` : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr>${f}<a:ln><a:noFill/></a:ln></c:spPr><c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`);
    return no;
  }
}

function xlsx(rows, L) {
  const M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const cell = (v, r, c) => (v == null || v === '' ? '' : typeof v === 'number' ? `<c r="${L(c)}${r + 1}"><v>${v}</v></c>` : `<c r="${L(c)}${r + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`);
  return zip([
    ['[Content_Types].xml', HEAD + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${T}worksheet+xml"/></Types>`],
    ['_rels/.rels', rels([['rId1', 'officeDocument', 'xl/workbook.xml']])],
    ['xl/workbook.xml', HEAD + `<workbook xmlns="${M}" xmlns:r="${REL.slice(0, -1)}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', rels([['rId1', 'worksheet', 'worksheets/sheet1.xml']])],
    ['xl/worksheets/sheet1.xml', HEAD + `<worksheet xmlns="${M}"><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join('')}</row>`).join('')}</sheetData></worksheet>`],
  ]);
}

/* ---------- Переход и анимации ---------- */
function transition(t) {
  if (!t || !t.type || t.type === 'none') return '';
  const D = { '': 'l', L: 'l', R: 'r', Up: 'u', Down: 'd' };
  const m = /^(push|cover|wipe)(L|R|Up|Down)?$/.exec(t.type);
  const dir = m && (m[1] === 'push' ? D[m[2] || ''] : m[1] === 'cover' ? { '': 'l', L: 'r', Up: 'u', Down: 'd' }[m[2] || ''] : { '': 'r', L: 'l', Up: 'u', Down: 'd' }[m[2] || '']);
  const x = m ? `<p:${m[1]} dir="${dir}"/>` : { black: '<p:fade thruBlk="1"/>', circle: '<p:circle/>', diamond: '<p:diamond/>', zoom: '<p:zoom/>', split: '<p:split orient="vert" dir="out"/>', splitV: '<p:split orient="horz" dir="out"/>' }[t.type] || '<p:fade/>';
  const ms = num(t.ms, 600);
  return `<p:transition spd="${ms > 850 ? 'slow' : ms > 550 ? 'med' : 'fast'}">${x}</p:transition>`;
}
function timing(objs, ids) {
  // Все действия слайда по шагам: 0 — вместе со слайдом, дальше — щелчки
  const acts = [];
  for (const o of objs) {
    const a = o.anim || {}, sid = (ids.get(o) || [])[0];
    if (!sid) continue;
    const add = (kind, x) => { if (x && x.type && x.type !== 'none') acts.push({ kind, x, o, sid, step: x.trigger === 'cmd' ? num(x.order, 1) : 0 }); };
    add('in', a.in);
    for (const m of a.more || []) add('more', m);
    if (a.out && ['cmd', 'auto'].includes(a.out.trigger)) add('out', a.out);
  }
  const seen = new Set(); // у таблицы одна фигура на все ячейки — и действие одно
  const list = acts.filter((a) => { const k = a.sid + a.kind + JSON.stringify(a.x); if (seen.has(k)) return false; seen.add(k); return true; });
  if (!list.length) return '';
  let id = 2;
  const nid = () => ++id;
  const steps = [...new Set(list.map((a) => a.step))].sort((a, b) => a - b);
  const body = steps.map((s) => {
    const l = list.filter((a) => a.step === s);
    const auto = s === 0;
    return `<p:par><p:cTn id="${nid()}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>${auto ? '<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>' : ''}</p:stCondLst><p:childTnLst><p:par><p:cTn id="${nid()}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${l.map((a, i) => effect(a, i ? 'withEffect' : auto ? 'afterEffect' : 'clickEffect')).join('')}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
  }).join('');
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${body}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;

  function effect({ kind, x, o, sid }, node) {
    const ms = Math.max(1, Math.round(num(x.ms, 500)));
    const tgt = `<p:tgtEl><p:spTgt spid="${sid}"/></p:tgtEl>`;
    const out = kind === 'out';
    const beh = (attrs, d = ms, at = '', fill = '') => `<p:cBhvr${attrs ? ' additive="base"' : ''}><p:cTn id="${nid()}" dur="${d}"${fill}>${at}</p:cTn>${tgt}${attrs ? `<p:attrNameLst>${attrs.map((n) => `<p:attrName>${n}</p:attrName>`).join('')}</p:attrNameLst>` : ''}</p:cBhvr>`;
    const plainBeh = (attrs, d, fill = ' fill="hold"') => `<p:cBhvr><p:cTn id="${nid()}" dur="${d}"${fill}/>${tgt}<p:attrNameLst>${attrs.map((n) => `<p:attrName>${n}</p:attrName>`).join('')}</p:attrNameLst></p:cBhvr>`;
    const show = (v, delay) => `<p:set><p:cBhvr><p:cTn id="${nid()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst></p:cTn>${tgt}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${v}"/></p:to></p:set>`;
    const go = (attr, a, b) => { const [q, z] = out ? [b, a] : [a, b]; return `<p:anim calcmode="lin" valueType="num">${beh([attr], ms, '', ' fill="hold"')}<p:tavLst><p:tav tm="0"><p:val><p:strVal val="${q}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${z}"/></p:val></p:tav></p:tavLst></p:anim>`; };
    const filter = (f) => `<p:animEffect transition="${out ? 'out' : 'in'}" filter="${f}"><p:cBhvr><p:cTn id="${nid()}" dur="${ms}"/>${tgt}</p:cBhvr></p:animEffect>`;
    const wrap = (pid, cls, sub, inner, it = '') => `<p:par><p:cTn id="${nid()}" presetID="${pid}" presetClass="${cls}" presetSubtype="${sub}" fill="hold" nodeType="${node}"><p:stCondLst><p:cond delay="${Math.max(0, Math.round(num(x.delay)))}"/></p:stCondLst>${it}<p:childTnLst>${inner}</p:childTnLst></p:cTn></p:par>`;
    if (kind === 'more') {
      const spin = (deg, d = ms) => `<p:animRot by="${int(deg * 60000)}">${plainBeh(['r'], d)}</p:animRot>`;
      const grow = (k, d = ms, rev = '') => `<p:animScale><p:cBhvr><p:cTn id="${nid()}" dur="${d}"${rev} fill="hold"/>${tgt}</p:cBhvr><p:by x="${int(k * 100000)}" y="${int(k * 100000)}"/></p:animScale>`;
      switch (x.type) {
        case 'turn': return wrap(8, 'emph', 0, spin(num(x.deg, 360)));
        case 'grow': return wrap(6, 'emph', 0, grow(num(x.k, 1.5)));
        case 'shake': return wrap(32, 'emph', 0, spin(4, Math.max(1, Math.round(ms / 5))));
        case 'fade': return wrap(9, 'emph', 0, `<p:set>${plainBeh(['style.opacity'], 'indefinite', '')}<p:to><p:strVal val="${num(x.k, 0.3)}"/></p:to></p:set><p:animEffect filter="image" prLst="opacity: ${num(x.k, 0.3)}"><p:cBhvr rctx="IE"><p:cTn id="${nid()}" dur="indefinite"/>${tgt}</p:cBhvr></p:animEffect>`);
        case 'color': { const txt = x.on !== 'fill' && o.kind === 'text'; return wrap(txt ? 3 : 1, 'emph', 2, `<p:animClr clrSpc="rgb" dir="cw">${plainBeh([txt ? 'style.color' : 'fillcolor'], ms)}<p:to>${clr(x.c || '#ffd54a')}</p:to></p:animClr>`); }
        case 'path': { const l = Array.isArray(x.pts) && x.pts.length ? x.pts : [[num(x.dx, 20) / 100, num(x.dy) / 100]]; return wrap(0, 'path', 0, `<p:animMotion origin="layout" path="M 0 0 ${l.map(([a, b]) => `L ${a} ${b}`).join(' ')} E" pathEditMode="relative">${plainBeh(['ppt_x', 'ppt_y'], ms)}</p:animMotion>`); }
        default: return wrap(26, 'emph', 0, grow(x.type === 'blink' ? 1.05 : 1.12, Math.max(1, Math.round(ms / 2)), ' autoRev="1"'));
      }
    }
    const cls = out ? 'exit' : 'entr';
    const from = { up: 4, down: 1, left: 2, right: 8 }, d = x.dir || 'up', back = { up: 'down', down: 'up', left: 'right', right: 'left' };
    const side = from[out ? back[d] : d] || 4; // откуда приходит, куда уходит
    const it = !out && o.kind === 'text' && (x.by === 'chars' || x.by === 'words') ? `<p:iterate type="${x.by === 'chars' ? 'lt' : 'wd'}"><p:tmPct val="10000"/></p:iterate>` : '';
    const vis = out ? '' : show('visible', 0), gone = out ? show('hidden', Math.max(0, ms - 1)) : '';
    const X0 = { 2: '1+#ppt_w/2', 8: '0-#ppt_w/2' }[side], Y0 = { 4: '1+#ppt_h/2', 1: '0-#ppt_h/2' }[side];
    switch (x.type) {
      case 'fly': return wrap(2, cls, side, vis + go('ppt_x', X0 || '#ppt_x', '#ppt_x') + go('ppt_y', Y0 || '#ppt_y', '#ppt_y') + gone, it);
      case 'move': return wrap(d === 'down' ? 47 : 42, cls, 0, vis + filter('fade') + go('ppt_x', { left: '#ppt_x+.06', right: '#ppt_x-.06' }[d] || '#ppt_x', '#ppt_x') + go('ppt_y', { up: '#ppt_y+.06', down: '#ppt_y-.06' }[d] || '#ppt_y', '#ppt_y') + gone, it);
      case 'wipe': return wrap(22, cls, side, vis + filter(`wipe(${{ 4: 'down', 1: 'up', 2: 'right', 8: 'left' }[side]})`) + gone, it);
      case 'scale': return wrap(53, cls, 0, vis + go('ppt_w', '0', '#ppt_w') + go('ppt_h', '0', '#ppt_h') + filter('fade') + gone, it);
      case 'turn': return wrap(31, cls, 0, vis + go('ppt_w', '0', '#ppt_w') + go('ppt_h', '0', '#ppt_h') + go('style.rotation', '180', '0') + filter('fade') + gone, it);
      default: return ms <= 1 ? wrap(1, cls, 0, out ? show('hidden', 0) : vis, it) : wrap(10, cls, 0, vis + filter('fade') + gone, it);
    }
  }
}

const ROOT = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
// Чёрная заставка видео, пока его не запустили
const POSTER = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC', 'base64');
const THEME = (() => {
  const c = (n, v) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`;
  const f = '<a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/>';
  const ph = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  return HEAD + `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="multiplayerSHOW"><a:themeElements><a:clrScheme name="multiplayerSHOW">${c('dk1', '000000')}${c('lt1', 'FFFFFF')}${c('dk2', '0B2A3A')}${c('lt2', 'E7EAED')}${c('accent1', '2F7F9E')}${c('accent2', 'E97132')}${c('accent3', '3F9142')}${c('accent4', '0F9ED5')}${c('accent5', 'A02B93')}${c('accent6', 'D9A404')}${c('hlink', '4DA3FF')}${c('folHlink', 'A78BFA')}</a:clrScheme><a:fontScheme name="multiplayerSHOW"><a:majorFont>${f}</a:majorFont><a:minorFont>${f}</a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst>${ph.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${`<a:ln w="9525">${ph}</a:ln>`.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${ph.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
})();

module.exports = { build, zip };
