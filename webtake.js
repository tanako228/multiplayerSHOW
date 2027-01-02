/* Картинка или гифка из браузера и мессенджера → файл на диске (main.js: 'web:take').
   Кандидаты пробуем по очереди, берём первый годный: { path } — файл, { bytes, name } — содержимое без файла, { url } — адрес.
   Вид файла узнаём по содержимому, а не по имени: вместо картинки сайт легко отдаёт страницу. По адресу страницы (Giphy, Tenor…) — её главная картинка */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const MAX = 80e6;

function sniff(b) {
  const s = b.toString('latin1', 0, 64);
  if (s.startsWith('GIF8')) return 'gif';
  if (s.startsWith('\x89PNG')) return 'png';
  if (s.startsWith('\xff\xd8\xff')) return 'jpg';
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'webp';
  if (s.startsWith('BM') && b.length > 26) return 'bmp';
  if (/^(ftyp)/.test(s.slice(4))) return /^ftyp(avif|avis|heic|mif1)/.test(s.slice(4)) ? '' : 'mp4';
  if (s.startsWith('\x1aE\xdf\xa3')) return 'webm';
  const t = b.toString('utf8', 0, 2000).replace(/^\ufeff/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*|<!doctype svg[^>]*>\s*)*<svg[\s>]/i.test(t)) return 'svg';
  return '';
}
// Адреса домашней сети и этого компьютера — не картинки из интернета
function webUrl(u) {
  try {
    const x = new URL(u);
    const h = x.hostname.toLowerCase();
    return /^https?:$/.test(x.protocol) && !x.username && !/^(localhost|0\.|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)|\.(local|localhost|lan|home|internal)$/.test(h) && h.includes('.') ? x.href : '';
  } catch { return ''; }
}
// Главная картинка страницы: гифка или видео важнее неподвижной
function pageMedia(html, base) {
  const out = [];
  for (const [tag] of html.slice(0, 2e6).matchAll(/<meta\b[^>]*>/gi)) {
    const k = /(?:property|name)\s*=\s*["']([^"']+)/i.exec(tag), v = /content\s*=\s*["']([^"']+)/i.exec(tag);
    if (!k || !v || !/^(og:(image|video)(:(url|secure_url))?|twitter:image)$/i.test(k[1])) continue;
    try { out.push([k[1].toLowerCase(), new URL(v[1].replace(/&amp;/g, '&'), base).href]); } catch { /* не адрес */ }
  }
  const rank = ([k, u]) => (/\.gif([?#]|$)/i.test(u) ? 0 : /video/.test(k) && /\.(mp4|webm)([?#]|$)/i.test(u) ? 1 : /image/.test(k) ? 2 : 3);
  return [...new Set(out.filter((x) => rank(x) < 3).sort((a, b) => rank(a) - rank(b)).map((x) => x[1]))].slice(0, 3);
}
const baseName = (s) => String(s || '').split(/[\\/]/).pop().replace(/\.[a-z\d]{2,5}$/i, '').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').trim().slice(0, 60);

// o: { dir — куда класть, fetch } → { path, name } | { error }
async function take(list, o) {
  const save = (b, name) => {
    const ext = sniff(b);
    if (!ext) return null;
    fs.mkdirSync(o.dir, { recursive: true });
    const file = path.join(o.dir, (baseName(name) || 'картинка') + '-' + crypto.createHash('sha1').update(b).digest('hex').slice(0, 8) + '.' + ext);
    if (!fs.existsSync(file)) fs.writeFileSync(file, b);
    return { path: file };
  };
  const load = async (u, deep) => {
    const href = webUrl(u);
    if (!href) return null;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 25000);
    try {
      const r = await o.fetch(href, { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36', Accept: 'image/gif,image/webp,image/*,video/*,text/html;q=0.5' } });
      if (!r.ok || (r.url && !webUrl(r.url)) || Number(r.headers.get('content-length')) > MAX) return null;
      const parts = [];
      let n = 0;
      for await (const c of r.body) { n += c.length; if (n > MAX) { ctl.abort(); return null; } parts.push(Buffer.from(c)); }
      const b = Buffer.concat(parts);
      let name = '';
      try { name = decodeURIComponent(new URL(href).pathname); } catch { /* без имени */ }
      const got = save(b, name);
      if (got || deep) return got;
      if (/html/i.test(r.headers.get('content-type') || '')) for (const x of pageMedia(b.toString('utf8'), r.url || href)) { const g = await load(x, true); if (g) return g; }
      return null;
    } catch { return null; } finally { clearTimeout(t); }
  };
  let tgs = false;
  for (const x of Array.isArray(list) ? list.slice(0, 12) : []) {
    if (x.path) {
      const p = String(x.path);
      if (/\.tgs$/i.test(p)) { tgs = true; continue; }
      // Временный файл мессенджера или браузера скоро исчезнет — берём копию
      const inTmp = [os.tmpdir(), ...(o.tmp || [])].some((d) => path.resolve(p).toLowerCase().startsWith(path.resolve(d).toLowerCase() + path.sep)) || /[\\/]tdata[\\/]/i.test(p);
      if (!inTmp) return { path: p };
      try { const g = fs.statSync(p).size <= MAX && save(fs.readFileSync(p), p); return g || { path: p }; } catch { return { path: p }; } // ещё догружается (удалённое управление)
    }
    if (x.bytes) { const b = Buffer.from(x.bytes); if (/\.tgs$/i.test(x.name || '')) tgs = true; const g = b.length && b.length <= MAX && save(b, x.name); if (g) return g; }
    if (x.url) {
      const m = /^data:[^,]*;base64,(.*)$/s.exec(x.url);
      const g = m ? save(Buffer.from(m[1], 'base64'), x.name) : await load(x.url, false);
      if (g) return g;
    }
  }
  return { error: tgs ? 'tgs' : 'none' };
}
module.exports = { take, sniff, webUrl, pageMedia };
