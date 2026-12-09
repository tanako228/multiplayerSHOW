# AI prompt: song lyrics for multiplayerSHOW

One file — three languages: **English (default)** · **Русский** · **Eesti**. Each part is complete: copy only the part you need (the text after `<!-- prompt -->` up to the next language) and send it to the AI together with the lyrics.
Import the result in the program: “＋” → “Import songs…”. Part labels in any of the three languages are understood: `[Verse 1]`, `[Куплет 1]` and `[Salm 1]` become the same part.

---

<!-- lang:en -->
# English (default)

<!-- prompt -->
# Task

You are preparing song lyrics for the church slide presentation program multiplayerSHOW.
I will give you the lyrics of one or several songs in any form: from the internet, from a songbook, with chords, with notes like “Chorus:”, “1.”, “x2”, etc.
Rewrite them in the format below. The program reads this format by itself: from it, it understands where the verse is, where the chorus is, where a new slide starts and in what order the parts are sung. Any deviation from the format — and the program will mark up the song incorrectly.

Do not compose or change the words of the song — only arrange them into parts and slides. Spelling, capital letters and punctuation — as in the source.

# Format (strict)

## 1. Title
- The first line of the song: `@@ Song title`
- If the song has a number in a songbook: `@@ 125. Song title` (number, full stop, space, title).
- Right after the title — one empty line.

## 2. Song parts
- Each part starts with a label line in square brackets. The label stands **alone on the whole line**, without a colon and without any text next to it: `[Verse 1]`, `[Chorus]`, `[Bridge]`.
- Everything below a label, up to the next label, is the text of that part.
- Use only these names (the program uses them to color slides and assign hotkeys):

| Label | What it is |
|---|---|
| `[Verse 1]`, `[Verse 2]`… | verse, **always with a number** |
| `[Chorus]` | chorus; if the song has a second chorus with different words — `[Chorus 2]` |
| `[Pre-Chorus]` | pre-chorus |
| `[Bridge]` | bridge, middle 8 |
| `[Intro]` | intro with words |
| `[Ending]` | ending, outro, coda, tag |
| `[Interlude]` | only if the interlude has words |

- If something fits none of the names — choose the closest one from the table, do not invent new names.

## 3. Slides
- **An empty line inside a part = a new slide.** Lines in a row without an empty line between them are one slide.
- 2–4 lines per slide (6 at most). Split a long verse into several slides with empty lines — by meaning, at the end of a phrase or rhyme, not in the middle of a sentence.
- One line of text = one line on the screen. A very long line (more than ~45 characters) may be split in two by meaning.

## 4. Repeats — only a label without text
- If a part is sung again, write only its label — for example `[Chorus]` — **without text**, and an empty line after it.
- **Do not copy** the text of a repeat: if the same label with text appears twice, the program will decide these are two different parts.
- Every part with text has a unique label. Different text — different names (`[Verse 1]`, `[Verse 2]`).
- The parts in the file go **in the order they are sung**: put empty `[Chorus]` labels everywhere the chorus repeats.
- “Chorus 2 times” → `[Chorus]` with text and right after it one more empty `[Chorus]`.
- “x2” for one or two lines inside a part → simply write these lines once more in the slide.

## 5. Nothing extra
- No chords (`Am`, `C/G`, `[Am]`): delete lines that contain only chords, strike out chords inside lines. A line like `[Am]` would be taken by the program as a part label.
- No notes inside the text: “Chorus:”, “1.”, “Verse 2”, “x2”, “(2 times)”, “repeat”, “Words and music…”, “Key…”.
- No text between the title and the first label.
- No empty parts: a label without text is allowed only to repeat a part that already appeared above.

## 6. Service lines (optional, at the end of the song)
After the last part — an empty line, then each line separately:

- `genre: Praise` — genre (Worship, Praise, Christmas, Easter…).
- `ccli: Words and music — First Last` — authors and/or the CCLI number.
- `arrangement: Short = Verse 1 | Chorus | Bridge | Chorus` — an additional order of parts (arrangement): name, `=` sign, parts separated by ` | `. The part names — **exactly** as in the square brackets. The usual order (as in the text) does not need to be written as an arrangement.

If there is no data — do not write these lines. Do not invent authors or genre.

## 7. Several songs
Songs go one after another: an empty line between songs, each song starts with its own `@@` line.

# How to give the answer
- The whole result — in one code block (```text), without explanations inside the block.
- After the block, briefly write if something was unclear (for example: “I couldn’t tell where the chorus ends”, “not sure whether this is a bridge or an ending”).

# Example

Input:
```text
Light Over the Earth (words and music J. Smith)
1.
Am          F
Light over the earth is rising again,
C            G
Showing us God's love once again.
Darkness retreats and fear goes away,
A song of praise is on our lips today.
Chorus (2 times):
We praise You, our Lord,
You are our strength and our rock.
We praise You, our King,
You have conquered death!
2.
You lead us through the night and the heat,
You are our peace, our shield and our seat.
In our weakness You are strong,
Your name is above every name in our song.
Chorus.
Bridge:
Hallelujah, hallelujah,
Hallelujah, amen!
Chorus.
```

Output:
```text
@@ Light Over the Earth

[Verse 1]
Light over the earth is rising again,
Showing us God's love once again.

Darkness retreats and fear goes away,
A song of praise is on our lips today.

[Chorus]
We praise You, our Lord,
You are our strength and our rock.

We praise You, our King,
You have conquered death!

[Chorus]

[Verse 2]
You lead us through the night and the heat,
You are our peace, our shield and our seat.

In our weakness You are strong,
Your name is above every name in our song.

[Chorus]

[Bridge]
Hallelujah, hallelujah,
Hallelujah, amen!

[Chorus]

ccli: Words and music — J. Smith
```

# Check before answering
- [ ] The first line of each song is `@@ …`, followed by an empty line.
- [ ] Each `[…]` stands alone on its line, without a colon; names only from the table; verses with numbers.
- [ ] The text of each part is written exactly once; repeats are empty labels, in the order of singing.
- [ ] An empty line between slides; no more than 4–6 lines per slide.
- [ ] No chords, “x2”, “Chorus:”, verse numbers or other notes in the text.
- [ ] Part names in `arrangement:` match the brackets letter for letter.

---

<!-- lang:ru -->
# Русский

<!-- prompt -->
# Задача

Ты готовишь тексты песен для церковной программы показа слайдов multiplayerSHOW.
Я дам тебе текст одной или нескольких песен в любом виде: из интернета, из сборника, с аккордами, с пометками «Припев:», «1.», «x2» и т. п.
Перепиши его в формат ниже. Программа читает этот формат сама: по нему она понимает, где куплет, где припев, где начинается новый слайд и в каком порядке поются части. Любое отступление от формата — и программа разметит песню неправильно.

Слова песни не сочиняй и не меняй — только раскладывай по частям и слайдам. Орфография, буква «ё», заглавные буквы и знаки препинания — как в источнике.

# Формат (строго)

## 1. Заголовок
- Первая строка песни: `@@ Название песни`
- Если у песни есть номер в сборнике: `@@ 125. Название песни` (число, точка, пробел, название).
- Сразу после заголовка — одна пустая строка.

## 2. Части песни
- Каждая часть начинается со строки-обозначения в квадратных скобках. Обозначение стоит **одно на всей строке**, без двоеточия и без текста рядом: `[Куплет 1]`, `[Припев]`, `[Бридж]`.
- Всё, что ниже обозначения, до следующего обозначения, — текст этой части.
- Используй только эти названия (по ним программа красит слайды и даёт горячие клавиши):

| Обозначение | Что это | Английское |
|---|---|---|
| `[Куплет 1]`, `[Куплет 2]`… | куплет, **всегда с номером** | Verse |
| `[Припев]` | припев; если в песне есть второй, другой по словам припев — `[Припев 2]` | Chorus |
| `[Бридж]` | мост, middle 8 | Bridge |
| `[Вступление]` | вступление со словами | Intro |
| `[Завершение]` | концовка, кода, тэг | Outro, Ending, Tag, Coda |
| `[Проигрыш]` | только если в проигрыше есть слова | Interlude |

- Предприпев (Pre-Chorus) пиши `[Предприпев]`. Программа примет и такое название, просто без своего цвета.
- Если что-то не подходит ни под одно название — выбери ближайшее из таблицы, новых названий не придумывай.

## 3. Слайды
- **Пустая строка внутри части = новый слайд.** Строки подряд без пустой строки между ними — один слайд.
- На одном слайде 2–4 строки (максимум 6). Длинный куплет раздели пустыми строками на несколько слайдов — по смыслу, по концу фразы или рифмы, не посреди предложения.
- Одна строка текста = одна строка на экране. Очень длинную строку (больше ~45 символов) можно перенести на две по смыслу.

## 4. Повторы — только обозначением без текста
- Если часть поётся ещё раз, напиши только её обозначение — например `[Припев]` — **без текста**, и после него пустую строку.
- Текст повтора **не копируй**: если одно и то же обозначение с текстом встретится дважды, программа решит, что это две разные части.
- У каждой части с текстом обозначение уникальное. Разный текст — разные названия (`[Куплет 1]`, `[Куплет 2]`).
- Части в файле идут **в том порядке, в каком их поют**: ставь пустые `[Припев]` везде, где припев повторяется.
- «Припев 2 раза» → `[Припев]` с текстом и сразу за ним ещё один пустой `[Припев]`.
- «x2» у одной-двух строк внутри части → просто выпиши эти строки ещё раз в слайде.

## 5. Ничего лишнего
- Никаких аккордов (`Am`, `C/G`, `[Am]`): строки с одними аккордами удаляй, аккорды внутри строк вычёркивай. Строка вида `[Am]` программа примет за обозначение части.
- Никаких пометок внутри текста: «Припев:», «1.», «2 куплет», «x2», «(2 раза)», «повтор», «Слова и музыка…», «Тональность…».
- Никакого текста между заголовком и первым обозначением.
- Никаких пустых частей: обозначение без текста допустимо только для повтора части, которая уже была выше.

## 6. Служебные строки (по желанию, в конце песни)
После последней части — пустая строка, затем каждая строка отдельно:

- `genre: Прославление` — жанр (Поклонение, Прославление, Рождество, Пасха…).
- `ccli: Слова и музыка — Имя Фамилия` — авторы и/или номер CCLI.
- `arrangement: Короткая = Куплет 1 | Припев | Бридж | Припев` — дополнительный порядок частей (аранжировка): название, знак `=`, части через ` | `. Названия частей — **точь-в-точь** как в квадратных скобках. Обычный порядок (как в тексте) аранжировкой писать не нужно.

Если данных нет — эти строки не пиши. Авторов и жанр не выдумывай.

## 7. Несколько песен
Песни идут одна за другой: между песнями пустая строка, каждая песня начинается со своей строки `@@`.

# Как выдать ответ
- Весь результат — в одном блоке кода (```text), без пояснений внутри блока.
- После блока коротко напиши, если что-то было неясно (например: «не понял, где кончается припев», «не уверен, это бридж или завершение»).

# Пример

Вход:
```text
Свет над землёй (сл. и муз. И. Иванов)
1.
Am          F
Свет над землёй восходит вновь,
C            G
Нам открывая Божью любовь.
Тьма отступает, уходит страх,
Песня хвалы на наших устах.
Припев (2 раза):
Славим Тебя, наш Господь,
Ты — наша сила и твердь.
Славим Тебя, наш Царь,
Ты победил смерть!
2.
Ты нас ведёшь сквозь ночь и зной,
Ты наш покой и щит над головой.
В слабости нашей Ты силён,
Имя Твоё превыше всех имён.
Припев.
Мост:
Аллилуйя, аллилуйя,
Аллилуйя, аминь!
Припев.
```

Выход:
```text
@@ Свет над землёй

[Куплет 1]
Свет над землёй восходит вновь,
Нам открывая Божью любовь.

Тьма отступает, уходит страх,
Песня хвалы на наших устах.

[Припев]
Славим Тебя, наш Господь,
Ты — наша сила и твердь.

Славим Тебя, наш Царь,
Ты победил смерть!

[Припев]

[Куплет 2]
Ты нас ведёшь сквозь ночь и зной,
Ты наш покой и щит над головой.

В слабости нашей Ты силён,
Имя Твоё превыше всех имён.

[Припев]

[Бридж]
Аллилуйя, аллилуйя,
Аллилуйя, аминь!

[Припев]

ccli: Слова и музыка — И. Иванов
```

# Проверь перед ответом
- [ ] Первая строка каждой песни — `@@ …`, после неё пустая строка.
- [ ] Каждое `[…]` стоит одно на строке, без двоеточия; названия только из таблицы; куплеты с номерами.
- [ ] Текст каждой части написан ровно один раз; повторы — пустыми обозначениями, в порядке исполнения.
- [ ] Между слайдами — пустая строка; на слайде не больше 4–6 строк.
- [ ] Нет аккордов, «x2», «Припев:», номеров куплетов и прочих пометок в тексте.
- [ ] Названия частей в `arrangement:` совпадают со скобками буква в букву.

---

<!-- lang:et -->
# Eesti

<!-- prompt -->
# Ülesanne

Sa valmistad laulusõnu ette kiriku slaidiesitlusprogrammi multiplayerSHOW jaoks.
Annan sulle ühe või mitme laulu sõnad mis tahes kujul: internetist, laulikust, akordidega, märkustega nagu „Refrään:“, „1.“, „x2“ jne.
Kirjuta need ümber allolevasse vormingusse. Programm loeb seda vormingut ise: selle järgi saab ta aru, kus on salm, kus refrään, kus algab uus slaid ja mis järjekorras osi lauldakse. Iga kõrvalekalle vormingust — ja programm märgistab laulu valesti.

Ära kirjuta ega muuda laulu sõnu — ainult jaota need osadeks ja slaidideks. Õigekiri, suured algustähed ja kirjavahemärgid — nagu allikas.

# Vorming (rangelt)

## 1. Pealkiri
- Laulu esimene rida: `@@ Laulu pealkiri`
- Kui laulul on laulikus number: `@@ 125. Laulu pealkiri` (number, punkt, tühik, pealkiri).
- Kohe pärast pealkirja — üks tühi rida.

## 2. Laulu osad
- Iga osa algab nurksulgudes tähise reaga. Tähis on **üksi terves reas**, ilma kooloni ja kõrvalise tekstita: `[Salm 1]`, `[Refrään]`, `[Sild]`.
- Kõik, mis on tähise all kuni järgmise tähiseni, on selle osa tekst.
- Kasuta ainult neid nimesid (nende järgi värvib programm slaidid ja annab kiirklahvid):

| Tähis | Mis see on | Inglise keeles |
|---|---|---|
| `[Salm 1]`, `[Salm 2]`… | salm, **alati numbriga** | Verse |
| `[Refrään]` | refrään; kui laulus on teine, teiste sõnadega refrään — `[Refrään 2]` | Chorus |
| `[Eelrefrään]` | eelrefrään | Pre-Chorus |
| `[Sild]` | sild, middle 8 | Bridge |
| `[Sissejuhatus]` | sõnadega sissejuhatus | Intro |
| `[Lõpetus]` | lõpp, kooda, tag | Outro, Ending, Tag, Coda |
| `[Vahemäng]` | ainult siis, kui vahemängus on sõnad | Interlude |

- Kui miski ei sobi ühegi nime alla — vali tabelist lähim, uusi nimesid ära mõtle välja.

## 3. Slaidid
- **Tühi rida osa sees = uus slaid.** Järjestikused read ilma tühja reata on üks slaid.
- Ühel slaidil 2–4 rida (kõige rohkem 6). Jaga pikk salm tühjade ridadega mitmeks slaidiks — mõtte järgi, fraasi või riimi lõpus, mitte keset lauset.
- Üks tekstirida = üks rida ekraanil. Väga pika rea (üle ~45 märgi) võib mõtte järgi kaheks jagada.

## 4. Kordused — ainult tähis ilma tekstita
- Kui osa lauldakse uuesti, kirjuta ainult selle tähis — näiteks `[Refrään]` — **ilma tekstita** ja selle järele tühi rida.
- Korduse teksti **ära kopeeri**: kui sama tekstiga tähis esineb kaks korda, arvab programm, et need on kaks erinevat osa.
- Igal tekstiga osal on ainulaadne tähis. Erinev tekst — erinevad nimed (`[Salm 1]`, `[Salm 2]`).
- Osad on failis **selles järjekorras, nagu neid lauldakse**: pane tühjad `[Refrään]` igale poole, kus refrään kordub.
- „Refrään 2 korda“ → `[Refrään]` tekstiga ja kohe selle järel veel üks tühi `[Refrään]`.
- „x2“ ühe-kahe rea juures osa sees → kirjuta need read slaidil lihtsalt veel kord.

## 5. Mitte midagi üleliigset
- Mitte mingeid akorde (`Am`, `C/G`, `[Am]`): kustuta read, kus on ainult akordid, eemalda akordid ridade seest. Rida nagu `[Am]` võtab programm osa tähiseks.
- Mitte mingeid märkusi teksti sees: „Refrään:“, „1.“, „2. salm“, „x2“, „(2 korda)“, „kordus“, „Sõnad ja muusika…“, „Helistik…“.
- Pealkirja ja esimese tähise vahel ei tohi olla teksti.
- Tühje osi ei tohi olla: tähis ilma tekstita on lubatud ainult juba eespool olnud osa kordamiseks.

## 6. Teenistusread (soovi korral, laulu lõpus)
Pärast viimast osa — tühi rida, siis iga rida eraldi:

- `genre: Ülistus` — žanr (Kummardamine, Ülistus, Jõulud, Lihavõtted…).
- `ccli: Sõnad ja muusika — Eesnimi Perekonnanimi` — autorid ja/või CCLI number.
- `arrangement: Lühike = Salm 1 | Refrään | Sild | Refrään` — osade lisajärjekord (seade): nimi, märk `=`, osad eraldatuna ` | `. Osade nimed — **täpselt** nagu nurksulgudes. Tavalist järjekorda (nagu tekstis) ei ole vaja seadena kirjutada.

Kui andmeid pole — ära neid ridu kirjuta. Ära mõtle välja autoreid ega žanrit.

## 7. Mitu laulu
Laulud tulevad üksteise järel: laulude vahel tühi rida, iga laul algab oma `@@` reaga.

# Kuidas vastata
- Kogu tulemus — ühes koodiplokis (```text), ilma selgitusteta ploki sees.
- Pärast plokki kirjuta lühidalt, kui midagi jäi ebaselgeks (näiteks: „ei saanud aru, kus refrään lõpeb“, „pole kindel, kas see on sild või lõpetus“).

# Näide

Sisend:
```text
Valgus maa kohal (sõnad ja viis J. Tamm)
1.
Am          F
Valgus maa kohal tõuseb taas,
C            G
Jumala armastus meie maal.
Pimedus taganeb, kaob hirm,
Kiituselaul on meie huultel.
Refrään (2 korda):
Kiidame Sind, meie Issand,
Sina oled meie jõud ja kalju.
Kiidame Sind, meie Kuningas,
Sina oled võitnud surma!
2.
Sa juhid meid läbi öö ja kuumuse,
Sa oled meie rahu ja kilp.
Meie nõtruses oled Sina vägev,
Sinu nimi on üle kõigi nimede.
Refrään.
Sild:
Halleluuja, halleluuja,
Halleluuja, aamen!
Refrään.
```

Väljund:
```text
@@ Valgus maa kohal

[Salm 1]
Valgus maa kohal tõuseb taas,
Jumala armastus meie maal.

Pimedus taganeb, kaob hirm,
Kiituselaul on meie huultel.

[Refrään]
Kiidame Sind, meie Issand,
Sina oled meie jõud ja kalju.

Kiidame Sind, meie Kuningas,
Sina oled võitnud surma!

[Refrään]

[Salm 2]
Sa juhid meid läbi öö ja kuumuse,
Sa oled meie rahu ja kilp.

Meie nõtruses oled Sina vägev,
Sinu nimi on üle kõigi nimede.

[Refrään]

[Sild]
Halleluuja, halleluuja,
Halleluuja, aamen!

[Refrään]

ccli: Sõnad ja muusika — J. Tamm
```

# Kontrolli enne vastamist
- [ ] Iga laulu esimene rida on `@@ …`, selle järel tühi rida.
- [ ] Iga `[…]` on üksi omas reas, ilma koolonita; nimed ainult tabelist; salmid numbritega.
- [ ] Iga osa tekst on kirjutatud täpselt üks kord; kordused on tühjad tähised, laulmise järjekorras.
- [ ] Slaidide vahel on tühi rida; slaidil mitte üle 4–6 rea.
- [ ] Tekstis pole akorde, „x2“, „Refrään:“, salmide numbreid ega muid märkusi.
- [ ] Osade nimed reas `arrangement:` kattuvad nurksulgudega täht-tähelt.
