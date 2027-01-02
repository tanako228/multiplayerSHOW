/* HTML-файл → одна страница без соседних файлов: стили, скрипты, картинки и шрифты рядом с ней вкладываются внутрь (data:).
   На слайде страница стоит без доступа к диску (sandbox), сама она соседей не прочтёт; заодно исходные файлы можно убрать.
   Берём только из папки страницы и вложенных и только известные виды — чужая страница не вытащит посторонний файл. Интернет-адреса не трогаем. */
'use strict';
const fs = require('fs');
const path = require('path');
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', json: 'application/json' };
const MAX = 40e6; // всего вложенного

function pack(file) {
  const real = (p) => { try { return fs.realpathSync(p); } catch { return ''; } }; // ярлык наружу — тоже наружу
  const root = real(path.dirname(file));
  let left = MAX;
  const miss = new Set();
  const read = (ref, dir) => {
    const r = ref.trim().replace(/&amp;/g, '&');
    if (!r || /^([a-z][a-z\d+.-]*:|\/\/|#|\/)/i.test(r)) return null;
    let name = '';
    try { name = decodeURIComponent(r.split(/[?#]/)[0]); } catch { return null; }
    const ext = path.extname(name).slice(1).toLowerCase();
    const f = real(path.resolve(dir, name));
    if (!MIME[ext]) return null;
    if (!f || !f.toLowerCase().startsWith(root.toLowerCase() + path.sep)) { miss.add(name); return null; }
    try {
      const size = fs.statSync(f).size;
      if (size > left) { miss.add(name); return null; }
      left -= size;
      return { f, ext, data: fs.readFileSync(f) };
    } catch { miss.add(name); return null; }
  };
  const uri = (x) => `data:${MIME[x.ext]};base64,${x.data.toString('base64')}`;
  const css = (t, dir, deep = 0) => t
    .replace(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)["']?\s*\)?([^;]*);/gi, (all, ref, media) => { const x = deep < 5 && /\.css([?#]|$)/i.test(ref) && read(ref, dir); return x ? (media.trim() ? `@media ${media}{${css(x.data.toString('utf8'), path.dirname(x.f), deep + 1)}}` : css(x.data.toString('utf8'), path.dirname(x.f), deep + 1)) : all; })
    .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (all, _q, ref) => { const x = read(ref, dir); return x ? `url("${uri(x)}")` : all; });
  const attr = (tag, n) => { const m = new RegExp(`\\s${n}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? m[2] ?? m[3] ?? m[4] : ''; };

  let s = fs.readFileSync(file).toString('utf8').replace(/^\ufeff/, '');
  s = s.replace(/<link\b[^>]*>/gi, (tag) => { if (!/stylesheet/i.test(attr(tag, 'rel'))) return tag; const x = read(attr(tag, 'href'), root); const m = attr(tag, 'media'); return x ? `<style${m ? ` media="${m.replace(/"/g, '')}"` : ''}>${css(x.data.toString('utf8'), path.dirname(x.f)).replace(/<\/style/gi, '<\\/style')}</style>` : tag; });
  s = s.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, a, t, b) => a + css(t, root) + b);
  s = s.replace(/<(?:script|img|source|video|audio|image|use|input|embed)\b[^>]*>/gi, (tag) => tag.replace(/(\s(?:src|poster|xlink:href|href)\s*=\s*)("([^"]*)"|'([^']*)')/gi, (all, k, _v, a, b) => { const x = read(a ?? b, root); return x ? `${k}"${uri(x)}"` : all; }).replace(/\ssrcset\s*=\s*("[^"]*"|'[^']*')/gi, (all) => (/src\s*=\s*"data:/i.test(tag) || !/https?:/.test(all) ? '' : all)));
  s = s.replace(/(\sstyle\s*=\s*")([^"]*)(")/gi, (_, a, t, b) => a + css(t, root).replace(/"/g, "'") + b);
  if (!/<meta[^>]+charset/i.test(s)) s = /<head[^>]*>/i.test(s) ? s.replace(/<head[^>]*>/i, '$&<meta charset="utf-8">') : '<meta charset="utf-8">' + s;
  return { html: s, miss: [...miss] };
}
module.exports = { pack };
