#!/bin/bash
# Установка multiplayerSHOW на Mac: копирует программу в «Программы», снимает метку «скачано из интернета»
# и подписывает её на этом Mac (без подписи Apple иначе macOS пишет «программа повреждена»).
cd "$(dirname "$0")" || exit 1
APP="multiplayerSHOW.app"
DEST="/Applications/$APP"
if [ ! -d "$APP" ]; then echo "Рядом нет $APP — распакуйте архив целиком."; read -r -p "Enter — закрыть"; exit 1; fi
echo "Устанавливаю multiplayerSHOW в «Программы»… (может спросить пароль от Mac)"
SUDO=""; [ -w /Applications ] || SUDO="sudo"
osascript -e 'tell application "multiplayerSHOW" to quit' >/dev/null 2>&1
$SUDO rm -rf "$DEST" && $SUDO cp -R "$APP" /Applications/ || { echo "Не удалось скопировать."; read -r -p "Enter — закрыть"; exit 1; }
$SUDO xattr -cr "$DEST"
# Библиотеки внутри Resources (koffi) --deep не подписывает — сначала их
find "$DEST/Contents/Resources" \( -name "*.node" -o -name "*.dylib" \) -exec $SUDO codesign --force --sign - {} \; >/dev/null 2>&1
$SUDO codesign --force --deep --sign - "$DEST" >/dev/null 2>&1 || echo "Подпись не удалась — программа может не открыться."
echo "Готово. Запускаю…"
open "$DEST"
