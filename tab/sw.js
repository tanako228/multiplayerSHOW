/* Приложение для планшета: файлы окна программы — в кэше планшета (быстрый запуск, меньше трафика по Wi-Fi).
   VER подставляет сервер (tabsrv.js: ver) — отпечаток файлов программы: обновилась программа — новый кэш.
   Данные (связь /wp, файлы компьютера /wpf/, /wpu/) сюда не попадают. Без связи с компьютером планшету делать нечего —
   поэтому сначала сеть, кэш — если сеть не ответила (и для повторных загрузок тех же версий файлов, ?v=…) */
const VER = '__VER__';
const CACHE = 'mptab-' + VER;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('mptab-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || !u.pathname.startsWith('/tab/') || u.pathname === '/tab/ping' || u.pathname === '/tab/pcs' || u.pathname.startsWith('/tab/pc/')) return;
  // Файлы с версией (?v=) не меняются — сразу из кэша; остальное — сеть, кэш на случай, если её нет
  const versioned = u.searchParams.get('v') === VER || /\.(png|svg|woff2?|ttf|otf|jpg|webp)$/i.test(u.pathname);
  e.respondWith(caches.open(CACHE).then(async (c) => {
    if (versioned) { const hit = await c.match(e.request); if (hit) return hit; }
    try {
      const r = await fetch(e.request);
      if (r.ok) c.put(e.request, r.clone()).catch(() => {});
      return r;
    } catch (err) {
      const hit = await c.match(e.request, { ignoreSearch: !versioned });
      if (hit) return hit;
      throw err;
    }
  }));
});
