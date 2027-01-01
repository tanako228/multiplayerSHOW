// Установщик для Mac (собирает GitHub на машине с macOS, .github/workflows/release.yml):
//   multiplayerSHOW-<версия>-arm64.dmg — Mac на M1–M4, …-x64.dmg — Mac на Intel: окно «перетащите в Программы»;
//   …-arm64.zip / …-x64.zip + latest-mac.yml — для обновления изнутри программы (macupdate.js).
// Подпись своя (ad-hoc, без Apple Developer): первый запуск разрешают в «Конфиденциальность и безопасность».
// Остальное — как в package.json (build). Запуск: npx electron-builder --mac --config mac/builder.config.js
const path = require('path');
const b = JSON.parse(JSON.stringify(require('../package.json').build));
delete b.electronDist; // это Electron для Windows; для Mac electron-builder сам берёт под arm64 и x64
delete b.win;
delete b.nsis;
b.files = [...b.files, '!mac/**'];
b.mac = {
  target: [{ target: 'dmg', arch: ['arm64', 'x64'] }, { target: 'zip', arch: ['arm64', 'x64'] }],
  icon: 'brand/icon-512.png',
  category: 'public.app-category.productivity',
  identity: '-', // своя подпись: без неё Mac на M1–M4 пишет «программа повреждена»
  hardenedRuntime: false,
  gatekeeperAssess: false,
  artifactName: '${productName}-${version}-${arch}.${ext}',
  extendInfo: {
    NSMicrophoneUsageDescription: 'Микрофон нужен для поиска мест Писания голосом.',
    NSCameraUsageDescription: 'Камера нужна, чтобы показывать её на экране.',
    NSAudioCaptureUsageDescription: 'Звук нужен для записи и показа с источников.',
    NSLocalNetworkUsageDescription: 'Сеть нужна, чтобы телефоны и планшеты группы подключались к программе.',
    NSAppleEventsUsageDescription: 'Нужно, чтобы Keynote превращал презентации в слайды, а громкость Mac менялась с планшета.',
  },
};
b.afterSign = require('path').join(__dirname, 'after-sign.js'); // постоянная подпись, если есть сертификат
b.dmg = {
  title: 'multiplayerSHOW ${version}',
  artifactName: '${productName}-${version}-${arch}.${ext}',
  window: { width: 560, height: 440 },
  contents: [
    { x: 150, y: 190 }, // сама программа
    { x: 410, y: 190, type: 'link', path: '/Applications' },
    { x: 280, y: 340, type: 'file', path: path.join(__dirname, 'extra', 'Если не открывается.txt') },
  ],
};
module.exports = b;
