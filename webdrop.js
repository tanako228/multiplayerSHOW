/* ---------- Перетащили из браузера, Telegram, Проводника ----------
   WebDrop.has(событие) — тянут ли картинку или файл снаружи; WebDrop.files(событие) → обещание [{ path, url, name, type }] (сам скажет, если не вышло).
   Вызывать сразу в обработчике drop: потом данные перетаскивания пропадают. Сохраняет и узнаёт вид main.js ('web:take', webtake.js) */
const WebDrop = (() => {
  let own = false; // тянут что-то внутри самой программы
  window.addEventListener('dragstart', () => { own = true; }, true);
  for (const n of ['dragend', 'pointerdown']) window.addEventListener(n, () => { own = false; }, true);
  const has = (e) => { const t = e.dataTransfer ? [...e.dataTransfer.types] : []; return !own && (t.includes('Files') || t.includes('text/uri-list') || t.includes('text/html')); };
  const html = (s) => new DOMParser().parseFromString(s, 'text/html');

  // Адреса из перетаскивания: оригинал из поиска картинок, сама картинка, ссылка, на которой она лежит
  function urls(d) {
    const big = [], src = [], page = [];
    const link = (u) => {
      try {
        const x = new URL(u);
        const q = x.searchParams.get('imgurl') || x.searchParams.get('mediaurl'); // выдача поиска картинок
        if (q) big.push(q); else if (/\.(gif|png|jpe?g|webp|svg|mp4|webm)$/i.test(x.pathname)) src.unshift(u); else page.push(u);
      } catch { /* не адрес */ }
    };
    const h = d.getData('text/html');
    if (h) {
      const doc = html(h);
      for (const i of doc.querySelectorAll('img, video, source')) { const u = i.getAttribute('src'); if (u) src.push(u); }
      for (const a of doc.querySelectorAll('a[href]')) link(a.getAttribute('href'));
    }
    for (const u of (d.getData('text/uri-list') || '').split(/\r?\n/)) if (/^https?:/i.test(u)) link(u);
    return { big, src: src.filter((u) => /^(https?:|data:image)/i.test(u)), page };
  }

  function files(e) {
    if (own) return Promise.resolve([]);
    const d = e.dataTransfer;
    const list = [...d.files].map((f) => ({ f, path: window.api.pathForFile(f) }));
    const disk = list.filter((x) => x.path);
    const u = urls(d);
    if (!disk.length && !list.length && !u.big.length && !u.src.length && !u.page.length) return Promise.resolve([]);
    return (async () => {
      const out = [];
      let err = '';
      const go = async (c) => { const r = await window.api.webTake(c); if (r && r.path) out.push(r); else err = (r && r.error) || 'none'; };
      if (disk.length) { const one = disk.length === 1; for (const x of disk) { if (/\.(png|jpe?g|jfif|avif|gif|webp|bmp|svg|mp4|webm|tgs)$/i.test(x.path) || (one && u.src.length)) await go([...(one ? u.big : []).map((url) => ({ url })), { path: x.path }]); // из поиска картинок файл — только миниатюра, сначала оригинал
        else out.push({ path: x.path, url: window.api.fileUrl(x.path), name: x.path.split(/[\\/]/).pop(), type: /\.html?$/i.test(x.path) ? 'html' : /\.(mov|m4v|ogv)$/i.test(x.path) ? 'video' : 'other' }); } } else {
        flashStatus('Загружаю картинку…');
        // Содержимое без файла браузер отдаёт оригиналом; миниатюра поиска (data:) — на самый крайний случай
        const bytes = [];
        for (const x of list) if (x.f.size && x.f.size < 80e6) bytes.push({ bytes: new Uint8Array(await x.f.arrayBuffer()), name: x.f.name });
        const at = (l) => l.map((url) => ({ url }));
        const web = u.src.filter((x) => !x.startsWith('data:'));
        await go([...at(u.big), ...bytes, ...at(web), ...at(u.page), ...at(u.src.filter((x) => x.startsWith('data:')))]);
      }
      if (err && !out.length) showNotice(err === 'tgs' ? 'Этот стикер Telegram в своём формате TGS — программа его не понимает. Обычные стикеры, картинки и GIF перетаскивать можно.'
        : 'Сайт не отдал картинку. Откройте её в браузере целиком и перетащите снова или сохраните на компьютер.', true);
      else if (out.length && !disk.length) flashStatus('Готово: ' + out[0].name);
      return out;
    })();
  }
  return { has, files };
})();
