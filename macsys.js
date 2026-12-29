'use strict';
/* ---------- Системные функции Mac через koffi (как user32.dll в Windows) ----------
   CoreGraphics: где курсор, перенести курсор, сколько секунд никто не трогал мышь и клавиатуру.
   Нужны защите экранов показа (курсор не уходит на «Зал»/«Сцену») и заставке (выход от любого движения).
   Не Mac или koffi не загрузился — api() = false, программа работает без этого. */
let cg = null;

function api() {
  if (cg !== null) return cg;
  cg = false;
  if (process.platform !== 'darwin') return cg;
  try {
    const koffi = require('koffi');
    const lib = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics');
    const cf = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation');
    koffi.struct('MPS_CGPoint', { x: 'double', y: 'double' });
    const fn = {
      create: lib.func('void* CGEventCreate(void* source)'),
      location: lib.func('MPS_CGPoint CGEventGetLocation(void* ev)'),
      release: cf.func('void CFRelease(void* ref)'),
      warp: lib.func('int CGWarpMouseCursorPosition(MPS_CGPoint p)'),
      // После переноса курсора macOS на ~0,25 с «замораживает» мышь — так снимаем заморозку
      associate: lib.func('int CGAssociateMouseAndMouseCursorPosition(bool connected)'),
      // 1 = kCGEventSourceStateHIDSystemState, 0xFFFFFFFF = kCGAnyInputEventType
      idle: lib.func('double CGEventSourceSecondsSinceLastEventType(int state, uint32_t type)'),
    };
    cg = {
      // Координаты — в точках, начало в левом верхнем углу главного монитора, как screen.getAllDisplays()
      getPos(p) {
        const ev = fn.create(null);
        if (!ev) return false;
        try { const q = fn.location(ev); p.x = Math.round(q.x); p.y = Math.round(q.y); return true; } finally { fn.release(ev); }
      },
      setPos(x, y) { const ok = fn.warp({ x, y }) === 0; fn.associate(true); return ok; },
      idleSec: () => fn.idle(1, 0xFFFFFFFF),
    };
  } catch (e) {
    console.warn('Системные функции Mac недоступны:', e.message);
  }
  return cg;
}

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

/* PDF → p1.png, p2.png… в папке out (ширина w; long — w это длинная сторона; не больше max страниц). Рисует PDFKit самого macOS (JXA) */
const PDF_JXA = `
ObjC.import('PDFKit'); ObjC.import('AppKit');
function run(argv) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));
  if (!doc || doc.isNil() || doc.isLocked) return 'BAD_PDF';
  const n = Math.min(doc.pageCount, Number(argv[3]));
  const long = argv[4] === '1';
  for (let i = 0; i < n; i++) {
    const page = doc.pageAtIndex(i);
    const b = page.boundsForBox(1); // kPDFDisplayBoxCropBox
    let w = b.size.width, h = b.size.height;
    if (page.rotation % 180) { const t = w; w = h; h = t; }
    const W = long && h > w ? Math.round(Number(argv[2]) * w / h) : Number(argv[2]);
    const img = page.thumbnailOfSizeForBox($.NSMakeSize(W, Math.round(W * h / w)), 1);
    const rep = $.NSBitmapImageRep.imageRepWithData(img.TIFFRepresentation);
    const png = rep.representationUsingTypeProperties(4, $()); // NSBitmapImageFileTypePNG
    png.writeToFileAtomically(argv[1] + '/p' + (i + 1) + '.png', true);
  }
  return 'PAGES ' + doc.pageCount;
}`;
function pdfToPng(file, out, w, max, long, timeout) {
  return new Promise((ok) => execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', PDF_JXA, file, out, String(w), String(max), long ? '1' : ''],
    { timeout: timeout || 180000, maxBuffer: 1 << 20 }, (err, so, se) => ok({ err, text: String(so || '') + String(se || '') })));
}

/* Презентация (PowerPoint, Keynote) → PNG слайдов через Keynote: p1.png, p2.png… в папке out.
   Первый раз macOS спросит, можно ли программе управлять Keynote */
const KEYNOTE = '/Applications/Keynote.app';
const KEY_AS = `
on run argv
  set f to POSIX file (item 1 of argv)
  set o to POSIX file (item 2 of argv)
  tell application "Keynote"
    set d to open f
    export d to o as slide images with properties {image format:PNG, skipped slides:false}
    close d saving no
  end tell
end run`;
function slidesToPng(file, out) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(KEYNOTE)) return reject(new Error('для импорта презентаций на Mac нужна программа Keynote (бесплатно в App Store)'));
    const tmp = fs.mkdtempSync(path.join(out, '.kn-'));
    execFile('/usr/bin/osascript', ['-e', KEY_AS, file, tmp], { timeout: 300000 }, (err, _so, se) => {
      // Keynote называет файлы «Имя.001.png» (иногда в своей подпапке) — собираем и называем p1, p2…
      const found = [];
      const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.png$/i.test(e.name)) found.push(f); } };
      try { walk(tmp); } catch { /* пусто */ }
      const lastNum = (f) => { const m = path.basename(f).match(/(\d+)\.png$/i); return m ? +m[1] : 0; };
      found.sort((a, b) => lastNum(a) - lastNum(b));
      found.forEach((f, i) => fs.renameSync(f, path.join(out, 'p' + (i + 1) + '.png')));
      fs.rmSync(tmp, { recursive: true, force: true });
      if (found.length) return resolve(found.length);
      const t = String(se || (err && err.message) || '');
      reject(new Error(/-1743|not allowed|не разрешено/i.test(t)
        ? 'нет разрешения управлять Keynote — Системные настройки → Конфиденциальность и безопасность → Автоматизация'
        : 'Keynote не смог открыть презентацию'));
    });
  });
}

/* Громкость системы: { v: 0..100, mute } — через AppleScript «volume settings».
   cmd: g — узнать, s — поставить и включить звук, v — поставить, не трогая «без звука», m — без звука / со звуком */
const VOL_AS = `
on run argv
  set c to item 1 of argv
  set s to get volume settings
  set v to output volume of s
  set m to output muted of s
  if v is missing value then error "NO_VOLUME"
  if c is "s" or c is "v" then
    set v to (item 2 of argv) as integer
    set volume output volume v
    if c is "s" and m then
      set volume without output muted
      set m to false
    end if
  else if c is "m" then
    set m to not m
    set volume output muted m
  end if
  return (v as text) & " " & (m as text)
end run`;
function volume(cmd, n) {
  return new Promise((ok, no) => execFile('/usr/bin/osascript', ['-e', VOL_AS, cmd, String(n || 0)], { timeout: 10000 }, (err, so, se) => {
    const m = /^(\d+) (true|false)/.exec(String(so || '').trim());
    if (m) return ok({ v: Number(m[1]), mute: m[2] === 'true' });
    no(new Error(/NO_VOLUME/.test(String(se || '')) ? 'у этого устройства вывода звука нет регулятора громкости' : 'Звук компьютера недоступен'));
  }));
}

module.exports = { api, pdfToPng, slidesToPng, volume };
