# Сборка multiplayerSHOW для Mac прямо на Windows — без GitHub и без Mac.
# electron-builder на Windows Mac не собирает, поэтому:
#   1) app.asar берём из обычной сборки (npx electron-builder --win --dir → mac/winbuild/win-unpacked/resources);
#   2) официальный Electron для Mac (mac/cache/electron-v<версия>-darwin-<arch>.zip) переписываем
#      запись за записью, НЕ распаковывая: так сохраняются символьные ссылки и права файлов внутри .app;
#   3) меняем имя, Info.plist, значок, кладём app.asar → mac/out/multiplayerSHOW-<версия>-mac-<arch>.zip.
# Подписи Apple нет: на Mac приложение один раз подписывается «на месте» (ad-hoc) скриптом «Установить.command».
# Запуск: python mac/build-mac.py
import json, os, plistlib, stat, struct, sys, tarfile, time, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAC = os.path.join(ROOT, 'mac')
pkg = json.load(open(os.path.join(ROOT, 'package.json'), encoding='utf-8'))
VER = pkg['version']
NAME = pkg['build']['productName']  # multiplayerSHOW
KOFFI = json.load(open(os.path.join(ROOT, 'node_modules', 'koffi', 'package.json')))['version']
ELECTRON = json.load(open(os.path.join(ROOT, 'node_modules', 'electron', 'package.json')))['version']
RES = os.path.join(MAC, 'winbuild', 'win-unpacked', 'resources')
OUT = os.path.join(MAC, 'out')
os.makedirs(OUT, exist_ok=True)

if not os.path.isfile(os.path.join(RES, 'app.asar')):
    sys.exit('Нет ' + RES + '\\app.asar — сначала соберите: npx electron-builder --win --dir (см. mac/ПРОЧТИ.md)')


def icns():
    """Значок Mac: в .icns можно класть PNG как есть (ic08 = 256, ic09 = 512)."""
    parts = b''
    for typ, f in ((b'ic08', 'icon-256.png'), (b'ic09', 'icon-512.png')):
        data = open(os.path.join(ROOT, 'brand', f), 'rb').read()
        parts += typ + struct.pack('>I', len(data) + 8) + data
    return b'icns' + struct.pack('>I', len(parts) + 8) + parts


def info_plist(raw):
    p = plistlib.loads(raw)
    p.update({
        'CFBundleDisplayName': NAME, 'CFBundleName': NAME,
        'CFBundleIdentifier': pkg['build']['appId'],
        'CFBundleShortVersionString': VER, 'CFBundleVersion': VER,
        'CFBundleIconFile': 'icon.icns',
        'LSApplicationCategoryType': 'public.app-category.productivity',
        'NSHumanReadableCopyright': 'multiplayerSHOW',
        'NSMicrophoneUsageDescription': 'Микрофон нужен для поиска мест Писания голосом.',
        'NSCameraUsageDescription': 'Камера нужна, чтобы показывать её на экране.',
        'NSAudioCaptureUsageDescription': 'Звук нужен для записи и показа с источников.',
        'NSLocalNetworkUsageDescription': 'Сеть нужна, чтобы телефоны и планшеты группы подключались к программе.',
        'NSAppleEventsUsageDescription': 'Нужно, чтобы Keynote превращал презентации в слайды, а громкость Mac менялась с планшета.',
    })
    p.pop('ElectronAsarIntegrity', None)  # хэш был для default_app.asar; проверка (fuse) в Electron выключена
    return plistlib.dumps(p)


def zinfo(name, mode, date=None):
    zi = zipfile.ZipInfo(name, date or time.localtime()[:6])
    zi.create_system = 3  # Unix — чтобы Mac взял права из external_attr
    zi.external_attr = (mode & 0xFFFF) << 16
    if stat.S_ISDIR(mode):
        zi.external_attr |= 0x10
    zi.compress_type = zipfile.ZIP_DEFLATED
    return zi


def build(arch):
    src = os.path.join(MAC, 'cache', f'electron-v{ELECTRON}-darwin-{arch}.zip')
    if not os.path.isfile(src):
        sys.exit('Нет ' + src + ' — скачайте с https://github.com/electron/electron/releases/tag/v' + ELECTRON)
    dst = os.path.join(OUT, f'{NAME}-{VER}-mac-{arch}.zip')
    app = NAME + '.app/'
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as zout:
        for i in zin.infolist():
            n = i.filename
            if not n.startswith('Electron.app/'):
                continue  # LICENSE, version — рядом с .app не нужны
            rel = n[len('Electron.app/'):]
            if rel in ('Contents/Resources/default_app.asar', 'Contents/Resources/electron.icns'):
                continue
            data = zin.read(i)
            if rel == 'Contents/Info.plist':
                data = info_plist(data)
            zi = zipfile.ZipInfo(app + rel, i.date_time)
            zi.create_system, zi.external_attr = 3, i.external_attr  # права и символьные ссылки как были
            zi.compress_type = zipfile.ZIP_STORED if stat.S_ISLNK(i.external_attr >> 16) else zipfile.ZIP_DEFLATED
            zout.writestr(zi, data)
        zout.writestr(zinfo(app + 'Contents/Resources/icon.icns', 0o100644), icns())
        # app.asar и распакованные рядом файлы (koffi, модули Companion/Stream Deck/Touch Portal)
        for base, dirs, files in os.walk(RES):
            for f in files:
                full = os.path.join(base, f)
                rel = os.path.relpath(full, RES).replace('\\', '/')
                if not (rel == 'app.asar' or rel.startswith('app.asar.unpacked/')):
                    continue  # elevate.exe и прочее только для Windows
                mode = 0o100755 if f.endswith(('.sh', '.command')) else 0o100644
                zout.writestr(zinfo(app + 'Contents/Resources/' + rel, mode), open(full, 'rb').read())
        # koffi для Mac (NDI, курсор, заставка): Resources/koffi/darwin_<arch>/koffi.node — там koffi ищет сам
        tgz = os.path.join(MAC, 'cache', f'koromix-koffi-darwin-{arch}-{KOFFI}.tgz')
        if not os.path.isfile(tgz):
            sys.exit('Нет ' + tgz + ' — в mac/cache: npm pack @koromix/koffi-darwin-' + arch + '@' + KOFFI)
        with tarfile.open(tgz) as t:
            node = t.extractfile(f'package/darwin_{arch}/koffi.node').read()
        zout.writestr(zinfo(app + f'Contents/Resources/koffi/darwin_{arch}/koffi.node', 0o100755), node)
        for f, mode in (('Установить.command', 0o100755), ('ПРОЧТИ.txt', 0o100644)):
            zout.writestr(zinfo(f, mode), open(os.path.join(MAC, 'extra', f), 'rb').read().replace(b'\r\n', b'\n'))
    print(dst, round(os.path.getsize(dst) / 1048576), 'МБ')
    return dst


def latest_yml(files):
    """latest-mac.yml для выпуска: программа на Mac узнаёт о новой версии (скачать — со страницы выпуска, main.js)"""
    import base64, hashlib
    rows = []
    for f in files:
        h = hashlib.sha512(open(f, 'rb').read()).digest()
        rows.append((os.path.basename(f), base64.b64encode(h).decode(), os.path.getsize(f)))
    out = ['version: ' + VER, 'files:']
    for n, h, z in rows:
        out += ['  - url: ' + n, '    sha512: ' + h, '    size: ' + str(z)]
    out += ['path: ' + rows[0][0], 'sha512: ' + rows[0][1], "releaseDate: '" + time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime()) + "'"]
    open(os.path.join(OUT, 'latest-mac.yml'), 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')


latest_yml([build(a) for a in (sys.argv[1:] or ['arm64', 'x64'])])
