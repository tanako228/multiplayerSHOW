# AI prompt: list of Scripture references for multiplayerSHOW

One file — three languages: **English (default)** · **Русский** · **Eesti**. Each part is complete: copy only the part you need (the text after `<!-- prompt -->` up to the next language) and send it to the AI together with your text.
Paste the result in the program into the “Reference” field and press Enter — a window with all recognized references opens.
English book names work with any Bible translation in the program. The Russian part uses Russian Synodal abbreviations and numbering — choose it if your church reads the Synodal Bible.

---

<!-- lang:en -->
# English (default)

<!-- prompt -->
# Task

You are preparing a list of Scripture references for the church slide presentation program multiplayerSHOW.
I will give you text in any form: a sermon outline, notes, a list of readings, a chat message.
Find **all** Bible references in it and give them as a list in the strict format below. The program turns each line into a bookmark; it will not understand a line that is not in the format (or, worse, it will understand it wrongly).

# Format: one line = one reference

| What | How to write | Example |
|---|---|---|
| one verse | `Book Chapter:Verse` | `John 3:16` |
| several verses in a row | `Book Chapter:Verse-Verse` | `1 Cor 13:4-7` |
| a whole chapter | `Book Chapter` | `Ps 23` |

## Rules
1. **Book** — only an abbreviation from the table below, exactly as written there (capital letter, no full stop). The book number — as a digit followed by a space: `1 Cor`, `2 Tim`, `1 Kgs`.
2. Between chapter and verse — a **colon**. In a range — a **hyphen** without spaces: `Matt 5:3-12`.
3. **Write the book in every line**, even if it is the same as in the line above.
4. **A range only within one chapter.** `John 3:16 – 4:2` → two lines: `John 3:16-36` and `John 4:1-2`. If you don’t know the number of the last verse of the chapter, put a number that is surely large (`John 3:16-99`) — the program will cut it at the end of the chapter itself.
5. **Do not write verses separated by commas.** Consecutive ones — as a range: `John 3:16, 17` → `John 3:16-17`. Non-consecutive — on separate lines: `John 3:16, 18` → `John 3:16` and `John 3:18`; `Rom 8:28-30, 38-39` → `Rom 8:28-30` and `Rom 8:38-39`.
6. **One-chapter books** (Obadiah, Philemon, 2 John, 3 John, Jude) — always with chapter 1: `Jude 1:24-25`, `Phlm 1:6`.
7. **Only the reference in a line.** Not allowed:
   - numbering the list (`1. John 3:16` would be read by the program as “1 John”!) or bullets;
   - brackets, quotation marks, a full stop or a comma at the end of the line;
   - the words “chapter”, “verse”, “ch.”, “v.”, “vv.”, “see”, “cf.”, “ff.”;
   - explanations or topics next to it (`John 3:16 — about love`).
8. **Order** — as in the source text. Identical references need not be repeated.
9. A reference given in words (“the third chapter of John’s Gospel, verse sixteen”) — convert to the format: `John 3:16`.
10. If the chapter or verse is not named and cannot be determined exactly (“as the Psalms say”) — **do not invent**, put it after the list in the section “Could not determine”.

## Numbering — as in English Bibles
- Use the chapter and verse numbering of English Bibles (NIV, ESV, KJV): Psalm 23, 1 Samuel, 1 Kings.
- If the source uses Russian Synodal numbering (Russian book names, “Пс 22”, “3 Цар”), convert it: the Synodal psalm number is often 1 less (`Пс 22` → `Ps 23`, `Пс 50` → `Ps 51`, `Пс 90` → `Ps 91`; psalms 1–8 and 148–150 are the same); `1 Цар` → `1 Sam`, `2 Цар` → `2 Sam`, `3 Цар` → `1 Kgs`, `4 Цар` → `2 Kgs`. Verse numbers in Psalms may differ too — if unsure, keep them as in the source and note it after the list.
- List the references you converted after the list (was → became).

# Book abbreviations (write only like this)

**Old Testament:**
`Gen` Genesis · `Exod` Exodus · `Lev` Leviticus · `Num` Numbers · `Deut` Deuteronomy · `Josh` Joshua · `Judg` Judges · `Ruth` Ruth · `1 Sam` · `2 Sam` (Samuel) · `1 Kgs` · `2 Kgs` (Kings) · `1 Chr` · `2 Chr` (Chronicles) · `Ezra` Ezra · `Neh` Nehemiah · `Esth` Esther · `Job` Job · `Ps` Psalms · `Prov` Proverbs · `Eccl` Ecclesiastes · `Song` Song of Songs · `Isa` Isaiah · `Jer` Jeremiah · `Lam` Lamentations · `Ezek` Ezekiel · `Dan` Daniel · `Hos` Hosea · `Joel` Joel · `Amos` Amos · `Obad` Obadiah · `Jonah` Jonah · `Mic` Micah · `Nah` Nahum · `Hab` Habakkuk · `Zeph` Zephaniah · `Hag` Haggai · `Zech` Zechariah · `Mal` Malachi

**New Testament:**
`Matt` Matthew · `Mark` Mark · `Luke` Luke · `John` John · `Acts` Acts · `Rom` Romans · `1 Cor` · `2 Cor` (Corinthians) · `Gal` Galatians · `Eph` Ephesians · `Phil` Philippians · `Col` Colossians · `1 Thess` · `2 Thess` (Thessalonians) · `1 Tim` · `2 Tim` (Timothy) · `Titus` Titus · `Phlm` Philemon · `Heb` Hebrews · `Jas` James · `1 Pet` · `2 Pet` (Peter) · `1 John` · `2 John` · `3 John` (letters of John) · `Jude` Jude · `Rev` Revelation

Attention:
- `John` is the Gospel of John, `1 John` is the First Letter of John. Do not mix them up.
- `Phil` is Philippians, `Phlm` is Philemon. `Jas` is James, `Jude` is Jude.

# How to give the answer
1. One code block (```text) — **only the list**, one reference per line, without headings or empty lines.
2. After the block, if there were any:
   - “Could not determine: …” — what exactly and why;
   - “Converted numbering: Пс 22 → Ps 23, …”.

# Example

Input:
> Today we read 1 Cor. ch. 13, vv. 4–7, then Jn 3:16,17 and 3:18. Let’s remember Пс 22 and Romans 8:28–30, 38–39, and also 12:1–2. At the end — Jude 24-25 and the whole 1st chapter of James. See also Mt 5:3 – 12; Revelation 21:1–4.

Output:
```text
1 Cor 13:4-7
John 3:16-18
Ps 23
Rom 8:28-30
Rom 8:38-39
Rom 12:1-2
Jude 1:24-25
Jas 1
Matt 5:3-12
Rev 21:1-4
```
Converted numbering: Пс 22 → Ps 23.

# Check before answering
- [ ] Each line has exactly one reference and nothing else.
- [ ] The book is from the table, with the number followed by a space.
- [ ] A colon between chapter and verse, a hyphen in a range.
- [ ] No ranges across chapters and no verses separated by commas.
- [ ] One-chapter books — with `1:`.
- [ ] No numbering, full stops at the end, brackets or explanations.

---

<!-- lang:ru -->
# Русский

<!-- prompt -->
# Задача

Ты готовишь список мест Писания для церковной программы показа слайдов multiplayerSHOW.
Я дам тебе текст в любом виде: план проповеди, конспект, список чтений, сообщение из чата.
Найди в нём **все** ссылки на Библию и выдай их списком в строгом формате ниже. Программа превращает каждую строку в закладку; строку не по формату она не поймёт (или, хуже, поймёт неправильно).

# Формат: одна строка = одно место

| Что | Как писать | Пример |
|---|---|---|
| один стих | `Книга Глава:Стих` | `Ин 3:16` |
| несколько стихов подряд | `Книга Глава:Стих-Стих` | `1 Кор 13:4-7` |
| вся глава | `Книга Глава` | `Пс 22` |

## Правила
1. **Книга** — только сокращение из таблицы ниже, ровно так, как там написано (с заглавной буквы, без точки). Номер книги — цифрой и через пробел: `1 Кор`, `2 Тим`, `3 Цар`.
2. Между главой и стихом — **двоеточие**. В диапазоне — **дефис** без пробелов: `Мф 5:3-12`.
3. **Книгу пиши в каждой строке**, даже если она та же, что строкой выше.
4. **Диапазон — только внутри одной главы.** `Ин 3:16 – 4:2` → две строки: `Ин 3:16-36` и `Ин 4:1-2`. Если не знаешь номер последнего стиха главы, поставь заведомо большое число (`Ин 3:16-99`) — программа сама обрежет по концу главы.
5. **Стихи через запятую не пиши.** Подряд идущие — диапазоном: `Ин 3:16, 17` → `Ин 3:16-17`. Не подряд — отдельными строками: `Ин 3:16, 18` → `Ин 3:16` и `Ин 3:18`; `Рим 8:28-30, 38-39` → `Рим 8:28-30` и `Рим 8:38-39`.
6. **Книги из одной главы** (Авдий, Филимону, 2 Иоанна, 3 Иоанна, Иуды) — всегда с главой 1: `Иуд 1:24-25`, `Флм 1:6`.
7. **В строке — только ссылка.** Нельзя:
   - нумеровать список (`1. Ин 3:16` программа прочтёт как «1 Иоанна»!) и ставить маркеры;
   - скобки, кавычки, точку или запятую в конце строки;
   - слова «глава», «стих», «гл.», «ст.», «см.», «ср.», «и далее»;
   - пояснения и темы рядом (`Ин 3:16 — о любви`).
8. **Порядок** — как в исходном тексте. Одинаковые места можно не повторять.
9. Место сказано словами («в третьей главе Евангелия от Иоанна, шестнадцатый стих») — переведи в формат: `Ин 3:16`.
10. Если глава или стих не названы и точно определить их нельзя («как сказано в Псалмах») — **не выдумывай**, вынеси после списка в раздел «Не смог определить».

## Нумерация — по Синодальному переводу
- **Псалмы:** в Синодальном номер псалма часто на 1 меньше, чем в английских и многих современных Библиях: Psalm 23 → `Пс 22`, Psalm 51 → `Пс 50`, Psalm 91 → `Пс 90`. Псалмы 1–8 и 148–150 совпадают. Номера стихов в Псалмах тоже могут отличаться — если не уверен, оставь как в источнике и отметь после списка.
- **Книги Царств:** 1 Samuel → `1 Цар`, 2 Samuel → `2 Цар`, 1 Kings → `3 Цар`, 2 Kings → `4 Цар`. Chronicles → `1 Пар`, `2 Пар`.
- Ссылки, которые ты пересчитал, перечисли после списка (было → стало).

# Сокращения книг (писать только так)

**Ветхий Завет:**
`Быт` Бытие · `Исх` Исход · `Лев` Левит · `Чис` Числа · `Втор` Второзаконие · `Нав` Иисус Навин · `Суд` Судей · `Руф` Руфь · `1 Цар` · `2 Цар` · `3 Цар` · `4 Цар` · `1 Пар` · `2 Пар` (Паралипоменон) · `Езд` Ездра · `Неем` Неемия · `Есф` Есфирь · `Иов` Иов · `Пс` Псалтирь · `Притч` Притчи · `Еккл` Екклесиаст · `Песн` Песня Песней · `Ис` Исаия · `Иер` Иеремия · `Плач` Плач Иеремии · `Иез` Иезекииль · `Дан` Даниил · `Ос` Осия · `Иоил` Иоиль · `Ам` Амос · `Авд` Авдий · `Ион` Иона · `Мих` Михей · `Наум` Наум · `Авв` Аввакум · `Соф` Софония · `Агг` Аггей · `Зах` Захария · `Мал` Малахия

**Новый Завет:**
`Мф` от Матфея · `Мк` от Марка · `Лк` от Луки · `Ин` от Иоанна · `Деян` Деяния · `Иак` Иакова · `1 Пет` · `2 Пет` (Петра) · `1 Ин` · `2 Ин` · `3 Ин` (послания Иоанна) · `Иуд` Иуды · `Рим` Римлянам · `1 Кор` · `2 Кор` (Коринфянам) · `Гал` Галатам · `Еф` Ефесянам · `Флп` Филиппийцам · `Кол` Колоссянам · `1 Фес` · `2 Фес` (Фессалоникийцам) · `1 Тим` · `2 Тим` (Тимофею) · `Тит` Титу · `Флм` Филимону · `Евр` Евреям · `Откр` Откровение

Внимание:
- Матфей — `Мф`, **не** «Мт». Марк — `Мк`, **не** «Мр». Эти два программа не понимает.
- `Ин` — Евангелие от Иоанна, `1 Ин` — Первое послание Иоанна. Не путай.
- `Ис` — Исаия, `Нав` — Иисус Навин.

# Как выдать ответ
1. Один блок кода (```text) — **только список**, по одному месту на строке, без заголовков и пустых строк.
2. После блока, если были:
   - «Не смог определить: …» — что именно и почему;
   - «Пересчитал нумерацию: Psalm 23 → Пс 22, …».

# Пример

Вход:
> Сегодня читаем 1 Кор. 13 гл., ст. 4–7, потом Ин 3:16,17 и 3:18. Вспомним Psalm 23 и Римлянам 8:28–30, 38–39, а также 12:1–2. В конце — Иуда 24-25 и вся 1-я глава Иакова. Ещё см. Мф 5:3 – 12; Откровение 21:1–4.

Выход:
```text
1 Кор 13:4-7
Ин 3:16-18
Пс 22
Рим 8:28-30
Рим 8:38-39
Рим 12:1-2
Иуд 1:24-25
Иак 1
Мф 5:3-12
Откр 21:1-4
```
Пересчитал нумерацию: Psalm 23 → Пс 22.

# Проверь перед ответом
- [ ] В каждой строке ровно одно место и больше ничего.
- [ ] Книга — из таблицы, с номером через пробел; нет «Мт» и «Мр».
- [ ] Двоеточие между главой и стихом, дефис в диапазоне.
- [ ] Нет диапазонов через главу и стихов через запятую.
- [ ] Книги из одной главы — с `1:`.
- [ ] Нет нумерации, точек в конце, скобок, пояснений.

---

<!-- lang:et -->
# Eesti

<!-- prompt -->
# Ülesanne

Sa koostad kirjakohtade loendit kiriku slaidiesitlusprogrammi multiplayerSHOW jaoks.
Annan sulle teksti mis tahes kujul: jutluse kava, konspekt, lugemiste loend, sõnum vestlusest.
Leia sellest **kõik** viited Piiblile ja anna need loendina allpool toodud rangelt kindlas vormingus. Programm teeb igast reast järjehoidja; vormingule mittevastavat rida ta ei mõista (või, mis veel hullem, mõistab valesti).

# Vorming: üks rida = üks kirjakoht

| Mis | Kuidas kirjutada | Näide |
|---|---|---|
| üks salm | `Raamat Peatükk:Salm` | `John 3:16` |
| mitu järjestikust salmi | `Raamat Peatükk:Salm-Salm` | `1 Cor 13:4-7` |
| terve peatükk | `Raamat Peatükk` | `Ps 23` |

## Reeglid
1. **Raamat** — ainult allolevast tabelist pärit ingliskeelne lühend, täpselt nii, nagu seal kirjas (suure algustähega, ilma punktita). Programm mõistab neid lühendeid igas piiblitõlkes, ka Eesti Piiblis. Raamatu number — numbrina ja tühikuga: `1 Cor`, `2 Tim`, `1 Kgs`.
2. Peatüki ja salmi vahel — **koolon**. Vahemikus — **sidekriips** ilma tühikuteta: `Matt 5:3-12`.
3. **Kirjuta raamat igale reale**, isegi kui see on sama mis eelmisel real.
4. **Vahemik ainult ühe peatüki sees.** `John 3:16 – 4:2` → kaks rida: `John 3:16-36` ja `John 4:1-2`. Kui sa ei tea peatüki viimase salmi numbrit, pane kindlasti suur arv (`John 3:16-99`) — programm lõikab ise peatüki lõpus.
5. **Ära kirjuta salme komadega.** Järjestikused — vahemikuna: `John 3:16, 17` → `John 3:16-17`. Mittejärjestikused — eraldi ridadel: `John 3:16, 18` → `John 3:16` ja `John 3:18`; `Rom 8:28-30, 38-39` → `Rom 8:28-30` ja `Rom 8:38-39`.
6. **Üheosalised raamatud** (Obadja, Kiri Filemonile, Johannese 2. kiri, Johannese 3. kiri, Juuda kiri) — alati peatükiga 1: `Jude 1:24-25`, `Phlm 1:6`.
7. **Reas on ainult viide.** Keelatud on:
   - loendi nummerdamine (`1. John 3:16` loeb programm kui „1 John“!) ja täpploendi märgid;
   - sulud, jutumärgid, punkt või koma rea lõpus;
   - sõnad „peatükk“, „salm“, „ptk“, „s“, „vt“, „vrd“, „jj“;
   - selgitused ja teemad kõrval (`John 3:16 — armastusest`).
8. **Järjekord** — nagu lähtetekstis. Samu kohti ei pea kordama.
9. Kui kirjakoht on öeldud sõnadega („Johannese evangeeliumi kolmanda peatüki kuueteistkümnes salm“) — teisenda vormingusse: `John 3:16`.
10. Kui peatükki või salmi pole nimetatud ja seda ei saa täpselt kindlaks teha („nagu ütleb Psalmide raamat“) — **ära mõtle välja**, too see pärast loendit osas „Ei õnnestunud kindlaks teha“.

## Numeratsioon — nagu Eesti Piiblis
- Kasuta Eesti Piibli (1997) peatükkide ja salmide numeratsiooni; see langeb Psalmides kokku ingliskeelsete piiblitega (Psalm 23).
- Kui allikas kasutab vene Sinodaaltõlke numeratsiooni (venekeelsed raamatunimed, „Пс 22“, „3 Цар“), teisenda see: Sinodaaltõlke psalmi number on sageli 1 võrra väiksem (`Пс 22` → `Ps 23`, `Пс 50` → `Ps 51`, `Пс 90` → `Ps 91`; psalmid 1–8 ja 148–150 kattuvad); `1 Цар` → `1 Sam`, `2 Цар` → `2 Sam`, `3 Цар` → `1 Kgs`, `4 Цар` → `2 Kgs`. Ka psalmide salmide numbrid võivad erineda — kui pole kindel, jäta need nagu allikas ja märgi pärast loendit.
- Teisendatud viited loetle pärast loendit (oli → sai).

# Raamatute lühendid (kirjuta ainult nii)

**Vana Testament:**
`Gen` 1. Moosese · `Exod` 2. Moosese · `Lev` 3. Moosese · `Num` 4. Moosese · `Deut` 5. Moosese · `Josh` Joosua · `Judg` Kohtumõistjate · `Ruth` Rutt · `1 Sam` · `2 Sam` (Saamueli) · `1 Kgs` · `2 Kgs` (Kuningate) · `1 Chr` · `2 Chr` (Ajaraamat) · `Ezra` Esra · `Neh` Nehemja · `Esth` Ester · `Job` Iiob · `Ps` Psalmid · `Prov` Õpetussõnad · `Eccl` Koguja · `Song` Ülemlaul · `Isa` Jesaja · `Jer` Jeremija · `Lam` Nutulaulud · `Ezek` Hesekiel · `Dan` Taaniel · `Hos` Hoosea · `Joel` Joel · `Amos` Aamos · `Obad` Obadja · `Jonah` Joona · `Mic` Miika · `Nah` Nahum · `Hab` Habakuk · `Zeph` Sefanja · `Hag` Haggai · `Zech` Sakarja · `Mal` Malakia

**Uus Testament:**
`Matt` Matteuse · `Mark` Markuse · `Luke` Luuka · `John` Johannese · `Acts` Apostlite teod · `Rom` Roomlastele · `1 Cor` · `2 Cor` (Korintlastele) · `Gal` Galaatlastele · `Eph` Efeslastele · `Phil` Filiplastele · `Col` Koloslastele · `1 Thess` · `2 Thess` (Tessalooniklastele) · `1 Tim` · `2 Tim` (Timoteosele) · `Titus` Tiitusele · `Phlm` Filemonile · `Heb` Heebrealastele · `Jas` Jaakobuse · `1 Pet` · `2 Pet` (Peetruse) · `1 John` · `2 John` · `3 John` (Johannese kirjad) · `Jude` Juuda · `Rev` Ilmutus

Tähelepanu:
- `John` on Johannese evangeelium, `1 John` on Johannese 1. kiri. Ära aja segi.
- `Phil` on Kiri filiplastele, `Phlm` on Kiri Filemonile. `Jas` on Jaakobuse kiri, `Jude` on Juuda kiri.

# Kuidas vastata
1. Üks koodiplokk (```text) — **ainult loend**, üks kirjakoht real, ilma pealkirjade ja tühjade ridadeta.
2. Pärast plokki, kui neid oli:
   - „Ei õnnestunud kindlaks teha: …“ — mida täpselt ja miks;
   - „Teisendasin numeratsiooni: Пс 22 → Ps 23, …“.

# Näide

Sisend:
> Täna loeme 1Kr 13. ptk, s 4–7, siis Jh 3:16,17 ja 3:18. Meenutame Пс 22 ja Roomlastele 8:28–30, 38–39 ning ka 12:1–2. Lõpus — Juuda 24-25 ja terve Jaakobuse kirja 1. peatükk. Vt ka Mt 5:3 – 12; Ilmutus 21:1–4.

Väljund:
```text
1 Cor 13:4-7
John 3:16-18
Ps 23
Rom 8:28-30
Rom 8:38-39
Rom 12:1-2
Jude 1:24-25
Jas 1
Matt 5:3-12
Rev 21:1-4
```
Teisendasin numeratsiooni: Пс 22 → Ps 23.

# Kontrolli enne vastamist
- [ ] Igas reas on täpselt üks kirjakoht ja mitte midagi muud.
- [ ] Raamat on tabelist, number tühikuga.
- [ ] Peatüki ja salmi vahel koolon, vahemikus sidekriips.
- [ ] Pole üle peatüki ulatuvaid vahemikke ega komadega salme.
- [ ] Üheosalised raamatud — koos `1:`.
- [ ] Pole nummerdamist, punkte lõpus, sulge ega selgitusi.
