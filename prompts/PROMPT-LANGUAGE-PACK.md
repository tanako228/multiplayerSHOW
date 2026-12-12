# AI prompt: language pack for “Bible by voice” in multiplayerSHOW

One file — three languages: **English (default)** · **Русский** · **Eesti**. Each part is complete: use only the part you need (the text after `<!-- prompt -->` up to the next language).
In the program: voice panel → “Languages…” → “AI instruction — copy” copies the English part unless you pick another language next to the button; “Save the instruction to a file…” saves this whole file with all three parts.

---

<!-- lang:en -->
# English (default)

<!-- prompt -->
# Task

Make a **language pack** for the “Bible by voice” feature of the church program multiplayerSHOW.

The program listens to the preacher through Vosk speech recognition. Vosk outputs **only lowercase words, without punctuation and almost always without digits** — numbers come as words (“three”, “twenty one”). In these words the program looks for a Scripture reference: book name + chapter number + verse number (sometimes “to” a verse — a range). The pack is a dictionary that lets it understand such references in the needed language.

**Language of the pack: [WRITE THE LANGUAGE, e.g. “Estonian”]**

# What to output

Only one JSON object in a ```json code block — no explanations before or after (brief notes are allowed after the block). The format is strictly this:

```json
{
  "format": "mpshow-voice-pack",
  "version": 1,
  "name": "Eesti keel",
  "lang": "et",
  "model": { "name": "Eesti", "url": "https://…/model.zip", "mb": 0 },
  "chapter": ["peatükk", "peatüki", "peatükis"],
  "verse": ["salm", "salmi", "salmis"],
  "range": ["kuni"],
  "filler": ["ja", "number"],
  "prefix": ["raamatust", "evangeeliumist"],
  "bookWords": ["raamat", "kiri", "kirjast"],
  "numberJoin": [],
  "same": ["samas", "selles", "sama"],
  "next": ["järgmine", "järgmises"],
  "from": ["alates"],
  "first": ["esimesed", "esimest"],
  "heard": { "chapter": [], "verse": [] },
  "numbers": { "üks": 1, "kaks": 2, "kakskümmend": 20, "sada": 100 },
  "ordinals": { "esimene": 1, "teine": 2, "kolmas": 3 },
  "books": [
    { "canon": 1, "names": ["moosese", "genesis"], "ordinal": 1 },
    { "canon": 42, "names": ["luuka", "luukase"], "heard": ["luua"] },
    { "canon": 43, "names": ["johannese", "johannes"] },
    { "canon": 62, "names": ["johannese", "johannes"], "ordinal": 1 }
  ]
}
```

# Fields

| Field | What it is |
|---|---|
| `name` | the name of the pack (in this language) |
| `lang` | ISO 639-1 language code: et, uk, lv, lt, fi, pl… |
| `model` | the Vosk model for this language, if there is one at https://alphacephei.com/vosk/models — a direct link to the .zip (preferably “small”), approximate size in MB. **Do not invent the link**: if you are not sure such a model exists, do not write the `model` field at all and say so after the JSON |
| `chapter` | the word “chapter” in **all** forms (cases, number) |
| `verse` | the word “verse” in all forms |
| `range` | range words “to”, “through”, “until” (verses 3 to 12) |
| `filler` | short function words that can stand between the book name and the numbers: “and”, “in”, “number” |
| `prefix` | words that stand right **before the book name** when the numbers are said before the book: “(from the) book (of)”, “gospel (of)”, “letter (to)”, “prophet” — in all forms |
| `bookWords` | words between the ordinal number of a book and its name: “(first) **letter to the** Corinthians”, “(second) **book of** Kings” |
| `numberJoin` | the connector inside a compound number if it is a separate word (“ein **und** zwanzig”); otherwise empty |
| `same` | the words “this same / the same / this”, which stand before “chapter” and mean “the current chapter” (“in the same chapter verse 17” — the program takes the book and chapter of the last reference) |
| `next` | “next” before the word “verse” (“next verse” → the verse after the last one) |
| `from` | the word that starts a range: “**from** the first verse to the sixth” |
| `first` | “the **first** twelve verses” (= verses 1–12), in all forms |
| `heard` | how speech recognition **mishears** the words “chapter” and “verse”: `{ "chapter": [...], "verse": [...] }` — see rule 8 |
| `numbers` | cardinal numbers in words → value |
| `ordinals` | ordinal numbers in words (first, third, sixteenth…) → value, in all forms |
| `books` | the books of the Bible: number `canon` 1–66 and all variants of the name; `heard` — how recognition distorts the name (rule 8) |

# Rules

1. **All words in lowercase**, without full stops, hyphens and apostrophes (as speech recognition outputs them). Letters with diacritics — as the language writes them (in Russian “ё” → “е”).
2. **Word forms.** The preacher speaks in different cases and forms: “in the Gospel of John”, “John three sixteen”, “from the book of Isaiah”. List all the forms that are really heard. You may put `*` at the end — “the word starts with”: `"korintla*"` (at least 3 letters before the asterisk; do not make the stem so short that it catches ordinary words).
3. **Numbers.** Values from 1 to 176 are needed (the longest chapter — Psalm 119 (118 in the Synodal Bible) — has 176 verses).
   - If numbers in the language are **separate words** (“one hundred twenty five” = hundred + twenty + five), it is enough to list 1–19, the tens 20–90 and the hundreds 100, 200 (in all forms) — the program will add them up by itself: a smaller number is added to a round hundred, units to a round ten.
   - If a compound number is written as **one word** (German “einundzwanzig”; Estonian “kakskümmend” is separate, but “kaksteist” is one word), list **every** single-word number from 1 to 176 with its value.
   - Ordinals (“first chapter”, “sixteenth verse”, “kuueteistkümnes salm”) — into `ordinals`, also up to 176 and in all cases that are heard in a reference.
4. **Books.** All 66 books, the `canon` number strictly as in the list below (Protestant canon, 66 books). In `names` — all forms and common variants of the name in this language (full, short, colloquial), each as it is pronounced. A name may consist of several words: `"laulude laul"`.
5. **Numbered books** (1–2 Samuel, 1–2 Corinthians, etc.): a separate entry for each, with the field `"ordinal": 1` or `2` (3 — for 3 John) and **identical** `names` without the number. The program will find the ordinal word before the name by itself (“first letter to the corinthians”, “2 Korintlastele”). For a book with the same name without a number (the Gospel of John, canon 43) — an entry **without** `ordinal`. The ordinal words “first/second/third” must be in `ordinals`.
6. Do not skip anything and do not shorten the lists with “etc.” — the program sees only what is written.
7. After the JSON, briefly list what a person who knows the language should check.
8. **Speech recognition errors (`heard`).** A small Vosk model often hears a book name or the words “chapter”/“verse” as another, ordinary word of the language, or splits a name into two words (examples from Russian: “Луки” (Luke) → “руки” (hands), “рука”; “Неемия” (Nehemiah) → “не имя”; “Иоанна” (John) → “ивана”; “глава” (chapter) → “голова” (head)). For every book think which ordinary words of your language sound like its name (in all forms used in references) and put them in that book’s `heard`. Such a word counts as the book **only if a number follows right after it** (“руки двадцать три” → Luke 23, “умыл руки” (washed his hands) → nothing), so ordinary words are safe there; do not put them into `names`. Into `heard.chapter` / `heard.verse` — the words recognition outputs instead of “chapter”/“verse”. An extra variant only adds an extra card, a missing one loses a reference. After the JSON, list the variants you are least sure about.

# Book numbers (canon)

1 Genesis · 2 Exodus · 3 Leviticus · 4 Numbers · 5 Deuteronomy · 6 Joshua · 7 Judges · 8 Ruth · 9 1 Samuel · 10 2 Samuel · 11 1 Kings · 12 2 Kings · 13 1 Chronicles · 14 2 Chronicles · 15 Ezra · 16 Nehemiah · 17 Esther · 18 Job · 19 Psalms · 20 Proverbs · 21 Ecclesiastes · 22 Song of Songs · 23 Isaiah · 24 Jeremiah · 25 Lamentations · 26 Ezekiel · 27 Daniel · 28 Hosea · 29 Joel · 30 Amos · 31 Obadiah · 32 Jonah · 33 Micah · 34 Nahum · 35 Habakkuk · 36 Zephaniah · 37 Haggai · 38 Zechariah · 39 Malachi · 40 Matthew · 41 Mark · 42 Luke · 43 John · 44 Acts · 45 Romans · 46 1 Corinthians · 47 2 Corinthians · 48 Galatians · 49 Ephesians · 50 Philippians · 51 Colossians · 52 1 Thessalonians · 53 2 Thessalonians · 54 1 Timothy · 55 2 Timothy · 56 Titus · 57 Philemon · 58 Hebrews · 59 James · 60 1 Peter · 61 2 Peter · 62 1 John · 63 2 John · 64 3 John · 65 Jude · 66 Revelation

If in the tradition of the language 1–2 Samuel and 1–2 Kings are called “1–4 Kingdoms” (“1–4 Царств”), give the entries like this: “1 Kingdoms” → canon 9 (ordinal 1), “2 Kingdoms” → 10 (ordinal 2), “3 Kingdoms” → 11 (ordinal 3), “4 Kingdoms” → 12 (ordinal 4).

# How the program will understand (check on these examples)

All the variants below must give the same reference — Joshua 1:8 (canon 6, chapter 1, verse 8):
- “[book] one eight” — the book, then chapter and verse;
- “one eight [book]” — the numbers before the book;
- “[book] chapter one verse eight”;
- “first chapter eighth verse of the book of [book]” — the labels after the numbers, the word “book” — from `prefix`;
- “chapter one verse eight from the book of [book]”.

Without a book, the reference is taken from the last one named (say “Proverbs 8:5” was heard before): “in the same chapter the seventeenth verse” → 20 8:17; “verse twenty” → 20 8:20; “next verse” → 20 8:6; “ninth chapter first verse” → 20 9:1.

And also: “[John] three sixteen” → 43 3:16; “first letter to the corinthians thirteen four to seven” → 46 13:4–7; “psalm one hundred nineteen” → 19, chapter 119.
The program also understands the following (no fields beyond those above are needed, but the words must be in the pack):
- a range in the same phrase: “[Mark] fifteen twenty one … from the first to the twenty first” → 41 15:21 and 41 15:1–21; “the first twelve verses” → verses 1–12;
- numbers right after a chapter named a moment ago: “[Exodus] chapter nineteen” … “ten thirteen” → 2 19:10–13;
- a verse before the book, the chapter from memory: “the sixteenth verse in the Gospel of [John]” → the last named chapter of John;
- a reference split by a pause: “let us look at the third chapter” | “of the book of [Joshua]” → 6 3;
- two contexts: the main passage of the sermon and the last passage mentioned in passing. “Verse two” without a book gives cards for both; a passage that was just “opened” (a chapter named without a verse) comes first for 2.5 minutes, a quotation with a full reference does not interrupt the main passage.

Translate these examples into your language and make sure that every word from them is in the pack.

---

<!-- lang:ru -->
# Русский

<!-- prompt -->
# Задача

Сделай **пакет языка** для функции «Библия по голосу» церковной программы multiplayerSHOW.

Программа слушает проповедника через распознавание речи Vosk. Vosk выдаёт **только слова в нижнем регистре, без знаков препинания и почти всегда без цифр** — числа приходят словами («kolm», «kakskümmend üks»). Программа ищет в этих словах ссылку на место Писания: название книги + номер главы + номер стиха (иногда «по» стих — диапазон). Пакет — это словарь, по которому она понимает такие ссылки на нужном языке.

**Язык пакета: [НАПИШИ ЯЗЫК, например «эстонский»]**

# Что выдать

Только один JSON-объект в блоке кода ```json — без пояснений до и после (пояснения можно после блока, кратко). Формат строго такой:

```json
{
  "format": "mpshow-voice-pack",
  "version": 1,
  "name": "Eesti keel",
  "lang": "et",
  "model": { "name": "Eesti", "url": "https://…/model.zip", "mb": 0 },
  "chapter": ["peatükk", "peatüki", "peatükis"],
  "verse": ["salm", "salmi", "salmis"],
  "range": ["kuni"],
  "filler": ["ja", "number"],
  "prefix": ["raamatust", "evangeeliumist"],
  "bookWords": ["raamat", "kiri", "kirjast"],
  "numberJoin": [],
  "same": ["samas", "selles", "sama"],
  "next": ["järgmine", "järgmises"],
  "from": ["alates"],
  "first": ["esimesed", "esimest"],
  "heard": { "chapter": [], "verse": [] },
  "numbers": { "üks": 1, "kaks": 2, "kakskümmend": 20, "sada": 100 },
  "ordinals": { "esimene": 1, "teine": 2, "kolmas": 3 },
  "books": [
    { "canon": 1, "names": ["moosese", "genesis"], "ordinal": 1 },
    { "canon": 42, "names": ["luuka", "luukase"], "heard": ["luua"] },
    { "canon": 43, "names": ["johannese", "johannes"] },
    { "canon": 62, "names": ["johannese", "johannes"], "ordinal": 1 }
  ]
}
```

# Поля

| Поле | Что это |
|---|---|
| `name` | название пакета (на этом языке) |
| `lang` | код языка ISO 639-1: et, uk, lv, lt, fi, pl… |
| `model` | модель Vosk для этого языка, если она есть на https://alphacephei.com/vosk/models — прямая ссылка на .zip (лучше «small»), примерный размер в МБ. **Ссылку не выдумывай**: если не уверен, что такая модель есть, поле `model` не пиши вообще и напиши об этом после JSON |
| `chapter` | слово «глава» во **всех** формах (падежи, число) |
| `verse` | слово «стих» во всех формах |
| `range` | слова диапазона «по», «до» (стихи 3 по 12) |
| `filler` | короткие служебные слова, которые могут стоять между названием книги и числами: «и», «в», «номер» |
| `prefix` | слова, которые стоят прямо **перед названием книги**, когда числа сказаны раньше книги: «(из) книги», «евангелия», «от», «послания», «пророка» — во всех формах |
| `bookWords` | слова между порядковым номером книги и её названием: «(первое) **послание к** коринфянам», «(вторая) **книга** царств» |
| `numberJoin` | связка внутри составного числа, если она бывает отдельным словом («ein **und** zwanzig»); иначе пусто |
| `same` | слова «этой же / той же / этом», которые стоят перед «главой» и значат «текущая глава» («в этой же главе 17 стих» — программа берёт книгу и главу последнего места) |
| `next` | «следующий» перед словом «стих» («следующий стих» → стих после последнего) |
| `from` | слово начала диапазона: «**с** первого стиха по шестой» |
| `first` | «**первые** двенадцать стихов» (= стихи 1–12), во всех формах |
| `heard` | как распознавание **ошибается** в словах «глава» и «стих»: `{ "chapter": [...], "verse": [...] }` — см. правило 8 |
| `numbers` | количественные числа словами → значение |
| `ordinals` | порядковые числа словами (первый, третьей, шестнадцатый…) → значение, во всех формах |
| `books` | книги Библии: номер `canon` 1–66 и все варианты названия; `heard` — как распознавание искажает название (правило 8) |

# Правила

1. **Все слова — в нижнем регистре**, без точек, дефисов и апострофов (как их выдаст распознавание). Буква «ё» → «е».
2. **Формы слов.** Проповедник говорит в разных падежах: «в Евангелии от Иоанна», «Иоанна три шестнадцать», «из книги Исаии». Перечисли все формы, которые реально звучат. Можно ставить `*` в конце — «слово начинается с»: `"korintla*"` (не короче 3 букв до звёздочки; не делай звёздочку слишком короткой, чтобы не ловить обычные слова).
3. **Числа.** Нужны значения от 1 до 176 (самая длинная глава — Псалом 118/119 — 176 стихов).
   - Если в языке числа — **отдельные слова** («сто двадцать пять» = сто + двадцать + пять), достаточно перечислить 1–19, десятки 20–90 и сотни 100, 200 (во всех формах) — программа сама сложит: к круглой сотне прибавит меньшее число, к круглому десятку — единицы.
   - Если составное число пишется **одним словом** (нем. «einundzwanzig», эст. «kakskümmend» отдельно, но «kaksteist» слитно), перечисли **каждое** слитное слово от 1 до 176 со значением.
   - Порядковые («первая глава», «шестнадцатый стих», «kuueteistkümnes salm») — в `ordinals`, тоже до 176 и во всех падежах, которые звучат при ссылке.
4. **Книги.** Все 66 книг, номер `canon` строго по списку ниже (протестантский канон, 66 книг). В `names` — все формы и распространённые варианты названия на этом языке (полное, короткое, разговорное), каждое — как его произносят. Название может быть из нескольких слов: `"laulude laul"`.
5. **Нумерованные книги** (1–2 Царств/Самуила, 1–2 Коринфянам и т. п.): отдельная запись на каждую с полем `"ordinal": 1` или `2` (3 — для 3 Иоанна) и **одинаковыми** `names` без номера. Программа сама найдёт порядковое слово перед названием («первое послание к коринфянам», «2 Korintlastele»). Для книги с тем же названием без номера (Евангелие от Иоанна, canon 43) — запись **без** `ordinal`. Порядковые слова «первый/второй/третий» должны быть в `ordinals`.
6. Ничего не пропускай и не сокращай списки словами «и т. д.» — программа видит только то, что написано.
7. После JSON коротко перечисли, что проверить человеку, знающему язык.
8. **Ошибки распознавания (`heard`).** Маленькая модель Vosk часто слышит название книги или слова «глава»/«стих» как другое, обычное слово языка или разбивает название на два слова (примеры из русского: «Луки» → «руки», «рука»; «Неемия» → «не имя»; «Иоанна» → «ивана»; «глава» → «голова»). Для каждой книги подумай, какие обычные слова твоего языка звучат похоже на её название (во всех формах, которые бывают в ссылках), и запиши их в `heard` этой книги. Такое слово считается книгой, **только если сразу за ним стоит число** («руки двадцать три» → Луки 23, «умыл руки» — ничего), поэтому обычные слова там не опасны; в `names` их не клади. В `heard.chapter` / `heard.verse` — слова, которые распознавание выдаёт вместо «глава»/«стих». Лишний вариант даёт лишь лишнюю карточку, пропущенный — теряет место. После JSON перечисли варианты, в которых ты меньше всего уверен.

# Номера книг (canon)

1 Genesis · 2 Exodus · 3 Leviticus · 4 Numbers · 5 Deuteronomy · 6 Joshua · 7 Judges · 8 Ruth · 9 1 Samuel · 10 2 Samuel · 11 1 Kings · 12 2 Kings · 13 1 Chronicles · 14 2 Chronicles · 15 Ezra · 16 Nehemiah · 17 Esther · 18 Job · 19 Psalms · 20 Proverbs · 21 Ecclesiastes · 22 Song of Songs · 23 Isaiah · 24 Jeremiah · 25 Lamentations · 26 Ezekiel · 27 Daniel · 28 Hosea · 29 Joel · 30 Amos · 31 Obadiah · 32 Jonah · 33 Micah · 34 Nahum · 35 Habakkuk · 36 Zephaniah · 37 Haggai · 38 Zechariah · 39 Malachi · 40 Matthew · 41 Mark · 42 Luke · 43 John · 44 Acts · 45 Romans · 46 1 Corinthians · 47 2 Corinthians · 48 Galatians · 49 Ephesians · 50 Philippians · 51 Colossians · 52 1 Thessalonians · 53 2 Thessalonians · 54 1 Timothy · 55 2 Timothy · 56 Titus · 57 Philemon · 58 Hebrews · 59 James · 60 1 Peter · 61 2 Peter · 62 1 John · 63 2 John · 64 3 John · 65 Jude · 66 Revelation

Если в традиции языка 1–2 Samuel и 1–2 Kings называются «1–4 Царств», дай записи так: «1 Царств» → canon 9 (ordinal 1), «2 Царств» → 10 (ordinal 2), «3 Царств» → 11 (ordinal 3), «4 Царств» → 12 (ordinal 4).

# Как программа будет понимать (проверь на этих примерах)

Все варианты ниже должны давать одно место — Иисус Навин 1:8 (canon 6, глава 1, стих 8):
- «[книга] один восемь» — книга, потом глава и стих;
- «один восемь [книга]» — числа до книги;
- «[книга] глава первая стих восьмой»;
- «первая глава восьмой стих книги [книга]» — подписи после чисел, слово «книги» — из `prefix`;
- «глава один стих восемь из книги [книга]».

Без книги — место берётся из последнего названного (пусть до этого прозвучало «Притчи 8:5»): «в этой же главе семнадцатый стих» → 20 8:17; «стих двадцать» → 20 8:20; «следующий стих» → 20 8:6; «девятая глава первый стих» → 20 9:1.

И ещё: «[Иоанн] три шестнадцать» → 43 3:16; «первое послание к коринфянам тринадцать четыре по семь» → 46 13:4–7; «псалом сто восемнадцать» → 19, глава 118.
Программа понимает и такое (новых полей, кроме описанных выше, не нужно, но слова должны быть в пакете):
- диапазон в той же фразе: «[Марка] пятнадцать двадцать один … с первого по двадцать первый» → 41 15:21 и 41 15:1–21; «первые двенадцать стихов» → стихи 1–12;
- числа сразу после названной главы: «[Исход] девятнадцатая глава» … «десять тринадцать» → 2 19:10–13;
- стих перед книгой, глава — из памяти: «шестнадцатый стих в евангелии от [Иоанна]» → последняя названная глава Иоанна;
- место, разорванное паузой: «посмотрим третью главу» | «книги [Иисуса Навина]» → 6 3;
- два контекста: основное место проповеди и последнее упомянутое мимоходом. «Второй стих» без книги даёт карточки по обоим; только что «открытое» место (глава без стиха) идёт первым 2,5 минуты, цитата с полным местом основное не перебивает.

Переведи эти примеры на свой язык и убедись, что каждое слово из них есть в пакете.

---

<!-- lang:et -->
# Eesti

<!-- prompt -->
# Ülesanne

Tee **keelepakett** kirikuprogrammi multiplayerSHOW funktsiooni „Piibel hääle järgi“ jaoks.

Programm kuulab jutlustajat Vosk-kõnetuvastuse kaudu. Vosk annab **ainult väiketähtedega sõnad, ilma kirjavahemärkideta ja peaaegu alati ilma numbriteta** — arvud tulevad sõnadena („kolm“, „kakskümmend üks“). Nendest sõnadest otsib programm viidet kirjakohale: raamatu nimi + peatüki number + salmi number (mõnikord „kuni“ salm — vahemik). Pakett on sõnastik, mille abil ta mõistab selliseid viiteid vajalikus keeles.

**Paketi keel: [KIRJUTA KEEL, nt „läti“]**

# Mida väljastada

Ainult üks JSON-objekt koodiplokis ```json — ilma selgitusteta enne ja pärast (lühikesed selgitused on lubatud pärast plokki). Vorming on rangelt selline:

```json
{
  "format": "mpshow-voice-pack",
  "version": 1,
  "name": "Eesti keel",
  "lang": "et",
  "model": { "name": "Eesti", "url": "https://…/model.zip", "mb": 0 },
  "chapter": ["peatükk", "peatüki", "peatükis"],
  "verse": ["salm", "salmi", "salmis"],
  "range": ["kuni"],
  "filler": ["ja", "number"],
  "prefix": ["raamatust", "evangeeliumist"],
  "bookWords": ["raamat", "kiri", "kirjast"],
  "numberJoin": [],
  "same": ["samas", "selles", "sama"],
  "next": ["järgmine", "järgmises"],
  "from": ["alates"],
  "first": ["esimesed", "esimest"],
  "heard": { "chapter": [], "verse": [] },
  "numbers": { "üks": 1, "kaks": 2, "kakskümmend": 20, "sada": 100 },
  "ordinals": { "esimene": 1, "teine": 2, "kolmas": 3 },
  "books": [
    { "canon": 1, "names": ["moosese", "genesis"], "ordinal": 1 },
    { "canon": 42, "names": ["luuka", "luukase"], "heard": ["luua"] },
    { "canon": 43, "names": ["johannese", "johannes"] },
    { "canon": 62, "names": ["johannese", "johannes"], "ordinal": 1 }
  ]
}
```

# Väljad

| Väli | Mis see on |
|---|---|
| `name` | paketi nimi (selles keeles) |
| `lang` | keele kood ISO 639-1: et, uk, lv, lt, fi, pl… |
| `model` | selle keele Vosk-mudel, kui see on olemas aadressil https://alphacephei.com/vosk/models — otselink .zip-failile (eelistatult „small“), ligikaudne suurus MB-des. **Ära mõtle linki välja**: kui pole kindel, et selline mudel on olemas, jäta väli `model` üldse kirjutamata ja ütle seda pärast JSON-it |
| `chapter` | sõna „peatükk“ **kõigis** vormides (käänded, arv) |
| `verse` | sõna „salm“ kõigis vormides |
| `range` | vahemiku sõnad „kuni“, „-ni“ (salmid 3 kuni 12) |
| `filler` | lühikesed abisõnad, mis võivad olla raamatu nime ja arvude vahel: „ja“, „number“ |
| `prefix` | sõnad, mis on otse **raamatu nime ees**, kui arvud öeldakse enne raamatut: „raamatust“, „evangeeliumist“, „kirjast“, „prohveti“ — kõigis vormides |
| `bookWords` | sõnad raamatu järjenumbri ja nime vahel: „(esimene) **kiri** korintlastele“, „(teine) **raamat**“ |
| `numberJoin` | ühend liitarvu sees, kui see on eraldi sõna („ein **und** zwanzig“); muidu tühi |
| `same` | sõnad „samas / selles / sama“, mis on sõna „peatükk“ ees ja tähendavad „praegune peatükk“ („samas peatükis 17. salm“ — programm võtab viimase kirjakoha raamatu ja peatüki) |
| `next` | „järgmine“ sõna „salm“ ees („järgmine salm“ → viimasele järgnev salm) |
| `from` | vahemiku alguse sõna: „**alates** esimesest salmist kuni kuuendani“ |
| `first` | „**esimesed** kaksteist salmi“ (= salmid 1–12), kõigis vormides |
| `heard` | kuidas kõnetuvastus **kuuleb valesti** sõnu „peatükk“ ja „salm“: `{ "chapter": [...], "verse": [...] }` — vt reegel 8 |
| `numbers` | põhiarvsõnad → väärtus |
| `ordinals` | järgarvsõnad (esimene, kolmas, kuueteistkümnes…) → väärtus, kõigis vormides |
| `books` | Piibli raamatud: number `canon` 1–66 ja kõik nimevariandid; `heard` — kuidas tuvastus nime moonutab (reegel 8) |

# Reeglid

1. **Kõik sõnad väiketähtedega**, ilma punktide, sidekriipsude ja ülakomadeta (nagu kõnetuvastus need annab). Täpitähed — nagu keeles kirjutatakse (vene keeles „ё“ → „е“).
2. **Sõnavormid.** Jutlustaja räägib eri käänetes: „Johannese evangeeliumis“, „Johannese kolm kuusteist“, „Jesaja raamatust“. Loetle kõik vormid, mis tegelikult kõlavad. Lõppu võib panna `*` — „sõna algab nii“: `"korintla*"` (tärni ees vähemalt 3 tähte; ära tee tüve nii lühikeseks, et see püüaks tavalisi sõnu).
3. **Arvud.** Vaja on väärtusi 1 kuni 176 (kõige pikem peatükk — Psalm 119 (Sinodaaltõlkes 118) — on 176 salmi).
   - Kui keeles on arvud **eraldi sõnad** („sada kakskümmend viis“ = sada + kakskümmend + viis), piisab, kui loetled 1–19, kümned 20–90 ja sajad 100, 200 (kõigis vormides) — programm liidab ise: ümmargusele sajale liidab väiksema arvu, ümmargusele kümnele ühelised.
   - Kui liitarv kirjutatakse **ühe sõnana** (saksa „einundzwanzig“; eesti „kakskümmend“ on eraldi, kuid „kaksteist“ kokku), loetle **iga** kokkukirjutatud sõna 1 kuni 176 koos väärtusega.
   - Järgarvud („esimene peatükk“, „kuueteistkümnes salm“) — välja `ordinals`, samuti kuni 176 ja kõigis käänetes, mis viitamisel kõlavad.
4. **Raamatud.** Kõik 66 raamatut, number `canon` rangelt allpool oleva loendi järgi (protestantlik kaanon, 66 raamatut). Väljal `names` — kõik vormid ja levinud nimevariandid selles keeles (täielik, lühike, kõnekeelne), igaüks nii, nagu seda hääldatakse. Nimi võib koosneda mitmest sõnast: `"laulude laul"`.
5. **Nummerdatud raamatud** (1.–2. Saamueli, 1.–2. Korintlastele jne): igaühe jaoks eraldi kirje väljaga `"ordinal": 1` või `2` (3 — Johannese 3. kirja jaoks) ja **ühesuguste** `names` ilma numbrita. Programm leiab ise järgarvsõna nime eest („esimene kiri korintlastele“, „2 Korintlastele“). Sama nimega numbrita raamatu jaoks (Johannese evangeelium, canon 43) — kirje **ilma** `ordinal`-ita. Järgarvsõnad „esimene/teine/kolmas“ peavad olema väljal `ordinals`.
6. Ära jäta midagi vahele ega lühenda loendeid sõnadega „jne“ — programm näeb ainult seda, mis on kirjutatud.
7. Pärast JSON-it loetle lühidalt, mida peaks kontrollima keelt oskav inimene.
8. **Kõnetuvastuse vead (`heard`).** Väike Vosk-mudel kuuleb raamatu nime või sõnu „peatükk“/„salm“ sageli mõne teise, tavalise sõnana või jagab nime kaheks sõnaks (näited vene keelest: „Луки“ (Luuka) → „руки“ (käed), „рука“; „Неемия“ (Nehemja) → „не имя“; „Иоанна“ (Johannese) → „ивана“; „глава“ (peatükk) → „голова“ (pea)). Mõtle iga raamatu puhul, millised sinu keele tavalised sõnad kõlavad selle nime moodi (kõigis vormides, mis viidetes esinevad), ja kirjuta need selle raamatu väljale `heard`. Selline sõna loetakse raamatuks **ainult siis, kui kohe selle järel on arv** („руки двадцать три“ → Luuka 23, „умыл руки“ (pesi käsi) — mitte midagi), nii et tavalised sõnad on seal ohutud; väljale `names` neid ära pane. Väljadele `heard.chapter` / `heard.verse` — sõnad, mida tuvastus annab „peatüki“/„salmi“ asemel. Liigne variant annab vaid ühe liigse kaardi, puuduv kaotab kirjakoha. Pärast JSON-it loetle variandid, milles oled kõige vähem kindel.

# Raamatute numbrid (canon)

1 Genesis · 2 Exodus · 3 Leviticus · 4 Numbers · 5 Deuteronomy · 6 Joshua · 7 Judges · 8 Ruth · 9 1 Samuel · 10 2 Samuel · 11 1 Kings · 12 2 Kings · 13 1 Chronicles · 14 2 Chronicles · 15 Ezra · 16 Nehemiah · 17 Esther · 18 Job · 19 Psalms · 20 Proverbs · 21 Ecclesiastes · 22 Song of Songs · 23 Isaiah · 24 Jeremiah · 25 Lamentations · 26 Ezekiel · 27 Daniel · 28 Hosea · 29 Joel · 30 Amos · 31 Obadiah · 32 Jonah · 33 Micah · 34 Nahum · 35 Habakkuk · 36 Zephaniah · 37 Haggai · 38 Zechariah · 39 Malachi · 40 Matthew · 41 Mark · 42 Luke · 43 John · 44 Acts · 45 Romans · 46 1 Corinthians · 47 2 Corinthians · 48 Galatians · 49 Ephesians · 50 Philippians · 51 Colossians · 52 1 Thessalonians · 53 2 Thessalonians · 54 1 Timothy · 55 2 Timothy · 56 Titus · 57 Philemon · 58 Hebrews · 59 James · 60 1 Peter · 61 2 Peter · 62 1 John · 63 2 John · 64 3 John · 65 Jude · 66 Revelation

Kui keele traditsioonis nimetatakse 1.–2. Saamueli ja 1.–2. Kuningate raamatut „1.–4. Kuningriikide raamatuks“ („1–4 Царств“), anna kirjed nii: „1 Kuningriikide“ → canon 9 (ordinal 1), „2 Kuningriikide“ → 10 (ordinal 2), „3 Kuningriikide“ → 11 (ordinal 3), „4 Kuningriikide“ → 12 (ordinal 4).

# Kuidas programm aru saab (kontrolli nende näidete peal)

Kõik allolevad variandid peavad andma sama kirjakoha — Joosua 1:8 (canon 6, peatükk 1, salm 8):
- „[raamat] üks kaheksa“ — raamat, siis peatükk ja salm;
- „üks kaheksa [raamat]“ — arvud enne raamatut;
- „[raamat] peatükk esimene salm kaheksas“;
- „esimene peatükk kaheksas salm [raamat] raamatust“ — sildid pärast arve, sõna „raamatust“ — väljalt `prefix`;
- „peatükk üks salm kaheksa [raamat] raamatust“.

Ilma raamatuta võetakse kirjakoht viimati nimetatust (olgu enne kõlanud „Õpetussõnad 8:5“): „samas peatükis seitsmeteistkümnes salm“ → 20 8:17; „salm kakskümmend“ → 20 8:20; „järgmine salm“ → 20 8:6; „üheksas peatükk esimene salm“ → 20 9:1.

Ja veel: „[Johannes] kolm kuusteist“ → 43 3:16; „esimene kiri korintlastele kolmteist neli kuni seitse“ → 46 13:4–7; „psalm sada üheksateist“ → 19, peatükk 119.
Programm saab aru ka järgmisest (uusi välju peale ülaltoodute pole vaja, kuid sõnad peavad paketis olemas olema):
- vahemik samas lauses: „[Markuse] viisteist kakskümmend üks … alates esimesest kuni kahekümne esimeseni“ → 41 15:21 ja 41 15:1–21; „esimesed kaksteist salmi“ → salmid 1–12;
- arvud kohe pärast äsja nimetatud peatükki: „[Teine Moosese] üheksateistkümnes peatükk“ … „kümme kolmteist“ → 2 19:10–13;
- salm enne raamatut, peatükk mälust: „kuueteistkümnes salm [Johannese] evangeeliumis“ → viimati nimetatud Johannese peatükk;
- pausiga katkenud kirjakoht: „vaatame kolmandat peatükki“ | „[Joosua] raamatust“ → 6 3;
- kaks konteksti: jutluse põhikoht ja viimati möödaminnes mainitud koht. „Teine salm“ ilma raamatuta annab kaardid mõlema kohta; äsja „avatud“ koht (peatükk ilma salmita) on 2,5 minutit esimene, täieliku viitega tsitaat põhikohta ei katkesta.

Tõlgi need näited oma keelde ja veendu, et iga sõna neist on paketis olemas.
