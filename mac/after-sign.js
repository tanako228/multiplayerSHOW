'use strict';
/* Постоянная подпись Mac (зовёт electron-builder после своей подписи ad-hoc, до dmg и zip).
   macOS привязывает разрешения («Запись экрана», камера, микрофон) к подписи. У ad-hoc она в каждой версии новая —
   разрешение слетало после каждого обновления. Свой сертификат один на все версии — разрешение остаётся.
   MAC_SIGN_HASH ставит mac.yml, когда в секретах GitHub есть сертификат (mac/make-cert.sh); нет — остаётся ad-hoc.
   Условие — номер программы И сертификат: только по номеру нельзя, его может назвать чужая программа. */
const path = require('path');
const { execFileSync } = require('child_process');

function args(app, id, hash) {
  return ['--force', '--sign', hash, '--timestamp=none', '--preserve-metadata=entitlements',
    '--identifier', id, `-r=designated => identifier "${id}" and certificate leaf = H"${hash}"`, app];
}

exports.default = async (ctx) => {
  const hash = String(process.env.MAC_SIGN_HASH || '').trim().toLowerCase();
  if (ctx.electronPlatformName !== 'darwin' || !hash) return;
  if (!/^[0-9a-f]{40}$/.test(hash)) throw new Error('MAC_SIGN_HASH: не отпечаток сертификата');
  const app = path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`);
  execFileSync('/usr/bin/codesign', args(app, ctx.packager.appInfo.id, hash), { stdio: 'inherit' });
};
exports.args = args;
