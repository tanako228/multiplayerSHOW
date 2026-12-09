# Task prompt for a coding AI: sheet music scanner in the team app (Android and iOS)

One file — three languages: **English (default)** · **Русский** · **Eesti**. Each part is complete: use only the part you need (the text after `<!-- prompt -->` up to the next language).

---

<!-- lang:en -->
# English (default)

<!-- prompt -->
# Task: sheet music scanner in the team app (Android and iOS)

The project is `C:\clude-propres\church-presenter`: an Electron program for presenting in church and an app for musicians
(a PWA in the `app/` folder) served by the team server (`teamsrv.js`, `teamapi.js`). The interface and comments are in Russian.

## What there is now

A song on the phone/tablet has sheet music. If a song has no sheets, the text “У песни нет нот. Добавьте фото
или PDF — их увидит вся группа, и без сети тоже” is shown, and there is a button “Добавить PDF или фото”. It opens the ordinary
file picker: `<input type="file" id="shFile" accept="image/*,application/pdf,.pdf" multiple hidden>` in
`app/index.html` (the same one — `#sgShFile` in the song edit window), handling is in `app/sheets.js`.

I sent a screenshot from an Android phone (Xiaomi/Android, dark app theme): the song “2. АЛЛИЛУЙЯ,
АЛЛИЛУЙЯ” is open with the text “У песни нет нот…”, and the standard Android system sheet slid up from the bottom with two buttons —
**“Camera”** and **“Files”**. That is all the system offers now: take a photo or pick a file.
**There is no document scanner in this sheet — that is what I want to add.**

## What is needed

On “Добавить ноты” show our own menu (in the app’s style) with three items:
1. **Take a photo** — the phone camera (`accept="image/*" capture="environment"`).
2. **From files** — a photo or PDF, as now (several at once).
3. **Scan a document** — a new built-in sheet music scanner.

The scanner must work on both Android and iOS (iPhone, iPad, Safari and the app “on the Home Screen”).

The system’s native scanner (ML Kit on Android, VisionKit on iOS) cannot be called from a web app — so we build
the scanner ourselves, in JavaScript, without heavy libraries (do not take the 8 MB OpenCV.js):
- **In-app camera** via `getUserMedia` (rear camera; works only on a secure https address).
  On a plain http address or if the camera was not granted — a fallback: a shot with the system camera
  (`<input type="file" accept="image/*" capture="environment">`), then the same processing steps.
- **Finding the sheet**: the sheet is lighter than the background — downscale the frame, convert to grayscale, find a large light area,
  the corners — by the extreme points. A frame over the video in real time, a shutter button (and an auto-shot when the frame stays
  steady for ~1 s — optional).
- **Corner editing**: the 4 corners are dragged with a finger, with a magnifier under the finger.
- **Perspective correction**: a homography from the 4 corners, our own canvas implementation; page size — from the proportions
  of the sheet (A4 by default).
- **Processing**: “B/W for sheet music” (adaptive threshold / contrast boost — the notes are sharp, the background white), “Color”,
  “Original”; rotate by 90°.
- **Several pages in a row**: “Another page” / “Done”, a page can be deleted or retaken; on “Done”
  the pages immediately appear in the song’s sheets the same way photos do now (as sheets are added in `sheets.js`),
  and go to the program for the whole team.

## Rules

- Design — the project rules (CLAUDE.md, DEVELOPER-NOTES.md): theme variables, `.ui-pop`, `.dlg-head/.dlg-foot`,
  check in 4 themes; touch control, large buttons.
- New labels — EN/ET translations in `app/lang-app.js`.
- Description — in `GUIDE-TEAM-APP.md`.
- The working folder sometimes has other people’s uncommitted changes — do not touch them, do not `git stash`. Do not commit unless I ask.
- Write edit scripts via Write (Bash heredoc in this environment eats backslashes).

## How to check

Bring up a team server test stand on a copy of `library.json` (teamsrv.init on your own data folder + an http port), open
`http://127.0.0.1:<port>/app/`, sign in with “Войти” (name and password — the profile is created by itself). In the browser pane, substitute the camera
with a picture/video of a music sheet on a dark table. Done when: “Добавить ноты” opens a menu with three
items; the scanner finds the sheet, the corners can be adjusted, the straightened B/W page appears in the song’s sheets; the fallback via
photo works on http. Say honestly that it has not been checked on live Android and iPad devices.

---

<!-- lang:ru -->
# Русский

<!-- prompt -->
# Задание: сканер нот в приложении группы (Android и iOS)

Проект — `C:\clude-propres\church-presenter`: Electron-программа для показа в церкви и приложение для музыкантов
(PWA в папке `app/`), которое раздаёт сервер группы (`teamsrv.js`, `teamapi.js`). Интерфейс и комментарии — по-русски.

## Что сейчас

В песне на телефоне/планшете есть ноты. Если у песни нот нет, показывается текст «У песни нет нот. Добавьте фото
или PDF — их увидит вся группа, и без сети тоже», и есть кнопка «Добавить PDF или фото». Она открывает обычный
выбор файла: `<input type="file" id="shFile" accept="image/*,application/pdf,.pdf" multiple hidden>` в
`app/index.html` (такой же — `#sgShFile` в окне правки песни), обработка — в `app/sheets.js`.

Я прислал скриншот с Android-телефона (Xiaomi/Android, тёмная тема приложения): открыта песня «2. АЛЛИЛУЙЯ,
АЛЛИЛУЙЯ» с надписью «У песни нет нот…», а снизу выехала стандартная системная панель Android с двумя кнопками —
**«Камера»** и **«Файлы»**. Это и есть всё, что сейчас предлагает система: снять фото или выбрать файл.
**Сканера документов в этой панели нет — его я и хочу добавить.**

## Что нужно

При «Добавить ноты» показать своё меню (в стиле приложения) из трёх пунктов:
1. **Сделать фото** — камера телефона (`accept="image/*" capture="environment"`).
2. **Из файлов** — фото или PDF, как сейчас (несколько сразу).
3. **Сканировать документ** — новый встроенный сканер нот.

Сканер должен работать и на Android, и на iOS (iPhone, iPad, Safari и приложение «на экране Домой»).

Родной сканер системы (ML Kit на Android, VisionKit на iOS) из веб-приложения вызвать нельзя — поэтому сканер
делаем сами, на JavaScript, без тяжёлых библиотек (OpenCV.js на 8 МБ не брать):
- **Камера в приложении** через `getUserMedia` (задняя камера; работает только на защищённом адресе https).
  На простом адресе http или если камеры не дали — запасной путь: снимок системной камерой
  (`<input type="file" accept="image/*" capture="environment">`), дальше — те же шаги обработки.
- **Поиск листа**: лист светлее фона — уменьшить кадр, перевести в серое, найти большую светлую область,
  углы — по крайним точкам. Рамка поверх видео в реальном времени, кнопка снимка (и автоснимок, когда рамка стоит
  ровно ~1 с — по желанию).
- **Правка углов**: 4 угла перетаскиваются пальцем, с лупой под пальцем.
- **Выпрямление перспективы**: гомография по 4 углам, своя реализация на canvas; размер страницы — по пропорциям
  листа (A4 по умолчанию).
- **Обработка**: «Ч/Б для нот» (адаптивный порог / усиление контраста — ноты чёткие, фон белый), «Цвет»,
  «Оригинал»; поворот на 90°.
- **Несколько страниц подряд**: «Ещё страница» / «Готово», можно удалить или переснять страницу; по «Готово»
  страницы сразу появляются в нотах песни тем же путём, что сейчас фото (как листы добавляются в `sheets.js`),
  и уходят в программу всей группе.

## Правила

- Дизайн — правила проекта (CLAUDE.md, DEVELOPER-NOTES.md): переменные темы, `.ui-pop`, `.dlg-head/.dlg-foot`,
  проверка в 4 темах; сенсорное управление, крупные кнопки.
- Новые надписи — переводы EN/ET в `app/lang-app.js`.
- Описание — в `GUIDE-TEAM-APP.md`.
- В рабочей папке бывают чужие незакоммиченные правки — их не трогать, `git stash` не делать. Не коммитить без моей просьбы.
- Скрипты правок писать через Write (Bash-heredoc в этой среде съедает обратные слеши).

## Как проверить

Поднять стенд сервера группы на копии `library.json` (teamsrv.init на своей папке данных + http-порт), открыть
`http://127.0.0.1:<порт>/app/`, войти «Войти» (имя и пароль — профиль заведётся сам). В браузерной панели камеру
подставить картинкой/видео с листом нот на тёмном столе. Готово, когда: из «Добавить ноты» открывается меню из трёх
пунктов; сканер находит лист, углы правятся, выпрямленная Ч/Б страница появляется в нотах песни; запасной путь через
фото работает на http. Честно сказать, что на живых Android и iPad не проверено.

---

<!-- lang:et -->
# Eesti

<!-- prompt -->
# Ülesanne: noodiskanner bändi rakenduses (Android ja iOS)

Projekt on `C:\clude-propres\church-presenter`: Electroni programm kirikus näitamiseks ja muusikute rakendus
(PWA kaustas `app/`), mida jagab bändi server (`teamsrv.js`, `teamapi.js`). Liides ja kommentaarid on vene keeles.

## Mis praegu on

Telefonis/tahvlis on laulul noodid. Kui laulul nooti pole, näidatakse teksti „У песни нет нот. Добавьте фото
или PDF — их увидит вся группа, и без сети тоже“ ja on nupp „Добавить PDF или фото“. See avab tavalise
failivaliku: `<input type="file" id="shFile" accept="image/*,application/pdf,.pdf" multiple hidden>` failis
`app/index.html` (samasugune — `#sgShFile` laulu muutmise aknas), töötlus — failis `app/sheets.js`.

Saatsin ekraanipildi Android-telefonist (Xiaomi/Android, rakenduse tume teema): avatud on laul „2. АЛЛИЛУЙЯ,
АЛЛИЛУЙЯ“ tekstiga „У песни нет нот…“ ja alt on üles libisenud Androidi tavaline süsteemipaneel kahe nupuga —
**„Kaamera“** ja **„Failid“**. See ongi kõik, mida süsteem praegu pakub: teha foto või valida fail.
**Dokumendiskannerit selles paneelis pole — just seda tahan lisada.**

## Mida on vaja

„Добавить ноты“ peale näidata oma menüüd (rakenduse stiilis) kolme punktiga:
1. **Tee foto** — telefoni kaamera (`accept="image/*" capture="environment"`).
2. **Failidest** — foto või PDF, nagu praegu (mitu korraga).
3. **Skanneeri dokument** — uus sisseehitatud noodiskanner.

Skanner peab töötama nii Androidis kui ka iOS-is (iPhone, iPad, Safari ja rakendus „avaekraanil“).

Süsteemi omast skannerit (ML Kit Androidis, VisionKit iOS-is) veebirakendusest välja kutsuda ei saa — seepärast teeme
skanneri ise, JavaScriptis, ilma raskete teekideta (8 MB OpenCV.js-i mitte võtta):
- **Kaamera rakenduses** `getUserMedia` kaudu (tagakaamera; töötab ainult turvalisel https-aadressil).
  Lihtsal http-aadressil või kui kaamerat ei antud — varutee: pilt süsteemikaameraga
  (`<input type="file" accept="image/*" capture="environment">`), edasi — samad töötlusetapid.
- **Lehe leidmine**: leht on taustast heledam — vähenda kaadrit, tee halliks, leia suur hele ala,
  nurgad — äärmiste punktide järgi. Raam video peal reaalajas, pildistusnupp (ja automaatpilt, kui raam püsib
  paigal ~1 s — soovi korral).
- **Nurkade parandamine**: 4 nurka lohistatakse sõrmega, sõrme all on luup.
- **Perspektiivi sirgestamine**: homograafia 4 nurga järgi, oma teostus canvasel; lehekülje suurus — lehe proportsioonide
  järgi (vaikimisi A4).
- **Töötlus**: „Mustvalge noodile“ (adaptiivne lävi / kontrasti tugevdamine — noodid teravad, taust valge), „Värv“,
  „Originaal“; pööramine 90°.
- **Mitu lehekülge järjest**: „Veel lehekülg“ / „Valmis“, lehekülje saab kustutada või uuesti pildistada; „Valmis“ peale
  ilmuvad leheküljed kohe laulu nootidesse samamoodi nagu praegu fotod (nagu lehed lisatakse failis `sheets.js`),
  ja lähevad programmi kogu bändile.

## Reeglid

- Disain — projekti reeglid (CLAUDE.md, DEVELOPER-NOTES.md): teema muutujad, `.ui-pop`, `.dlg-head/.dlg-foot`,
  kontroll 4 teemas; puutejuhtimine, suured nupud.
- Uued pealdised — EN/ET tõlked failis `app/lang-app.js`.
- Kirjeldus — failis `GUIDE-TEAM-APP.md`.
- Töökaustas on mõnikord teiste kommitimata muudatusi — neid mitte puutuda, `git stash`-i mitte teha. Mitte kommitida ilma minu palveta.
- Muudatuste skriptid kirjuta Write’iga (Bashi heredoc sööb selles keskkonnas kaldkriipsud ära).

## Kuidas kontrollida

Tõsta üles bändi serveri katsestend `library.json`-i koopial (teamsrv.init oma andmekaustas + http-port), ava
`http://127.0.0.1:<port>/app/`, logi sisse „Войти“ (nimi ja parool — profiil luuakse ise). Brauseripaneelis asenda kaamera
pildi/videoga noodilehest tumedal laual. Valmis, kui: „Добавить ноты“ avab kolme punktiga menüü;
skanner leiab lehe, nurki saab parandada, sirgestatud mustvalge lehekülg ilmub laulu nootidesse; varutee foto kaudu
töötab http-l. Ütle ausalt, et päris Androidi ja iPadi seadmetes pole kontrollitud.
