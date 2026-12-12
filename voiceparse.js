/* ===== Библия по голосу: разбор сказанного (из voice.js) =====
   vcFind(текст) → места Писания; vcHear(фраза, окончательная) — то же с склейкой фраз и двумя контекстами.
   Без окна и DOM: проверяется тестом test/voiceparse.test.js на расшифровке настоящей проповеди. */

/* ---------- Разбор сказанного ---------- */

// Слово подходит по встроенному правилу или есть в списке включённых пакетов языков (voicepack.js)
const vcRe = (re, key) => ({ test: (t) => re.test(t) || (typeof vpHas === 'function' && vpHas(key, t)) });
const VC_FILL = vcRe(/^(глава|главы|главе|главу|главой|глав|голова|голову|головы|голове|головой|стих|стиха|стихи|стихе|стихов|стихам|стихах|chapter|chapters|verse|verses|и|and|с|со|from|в|во|in|of|номер|number|kapitel|vers|verse|versen|und|von|im|aus|nach|der|die|das|den|dem|des)$/, 'filler');
const VC_RANGE = vcRe(/^(по|до|through|to|till|thru|until|bis)$/, 'range');
// Начало диапазона: «С первого по шестой», «FROM verse one to six», «VON Vers 1 bis 6» (пакеты: from)
const VC_FROM = vcRe(/^(с|со|from|von|ab)$/, 'from');
// «ПЕРВЫЕ двенадцать стихов» (Vosk: «первой»), «the FIRST twelve verses», «die ERSTEN zwölf Verse» (пакеты: first)
const VC_FIRST = vcRe(/^(перв(ые|ых|ой|ым)|first|ersten|erste)$/, 'first');
// «голова» — так маленькая модель Vosk часто слышит «глава» («руки двадцать третья голова»)
const VC_CH = vcRe(/^(глава|главы|главе|главу|главой|голова|голову|головы|голове|головой|chapter|kapitel)$/, 'chapter');
const VC_VS = vcRe(/^(стих|стиха|стихи|стихе|стихов|стихам|стихах|verse|verses|vers|versen)$/, 'verse');
// Слова между числами и книгой: «…восьмой стих КНИГИ ИИСУСА Навина», «1:8 из книги…», «Kapitel 3 im Evangelium nach Johannes»
const VC_PRE = vcRe(/^(книги|книга|книге|книгу|из|в|во|от|евангелия|евангелие|евангелии|послания|послание|послании|к|ко|апостола|святого|пророка|иисуса|исуса|иисус|исус|of|the|book|from|in|gospel|letter|epistle|to|according|aus|im|dem|der|des|buch|buche|evangelium|nach|brief|an|die)$/, 'prefix');

// «В ЭТОЙ ЖЕ главе», «в той же книге» — подпись не номер, а ссылка на текущее место
const VC_SAME = vcRe(/^(этой|этом|эта|эту|этого|той|том|та|ту|того|же|самой|самом|this|same|that|selben|derselben|demselben|diesem|dieser|gleichen)$/, 'same');
// «Следующий стих» — стих после последнего
const VC_NEXT = vcRe(/^(следующий|следующем|следующего|следующую|следующая|дальше|next|following|nächste|nächsten|nächster|folgende|folgenden)$/, 'next');

// Числа словами: «двадцать пять», «сто девятнадцатый», «twenty five»
const VC_UNITS = [
  [/^(один|одна|одно|одного|одной|одному|одном)$|^перв(ый|ая|ое|ого|ой|ому|ом|ую|ые)$|^(one|first|1st)$|^(eins|erste|ersten|erster|erstes)$/, 1],
  [/^(два|две|двух|двум)$|^втор(ой|ая|ое|ого|ому|ом|ую)$|^(two|second|2nd)$|^(zwei|zweite|zweiten|zweiter|zweites)$/, 2],
  [/^(три|трех|трем)$|^трет(ий|ья|ье|ьего|ьей|ьему|ьем|ью)$|^(three|third|3rd)$|^(drei|dritte|dritten|dritter|drittes)$/, 3],
  [/^(четыре|четырех)$|^четверт(ый|ая|ое|ого|ой|ом|ую)$|^(four|fourth)$|^(vier|vierte|vierten|vierter)$/, 4],
  [/^(пять|пяти)$|^пят(ый|ая|ое|ого|ой|ом|ую)$|^(five|fifth)$/, 5],
  [/^(шесть|шести)$|^шест(ой|ая|ое|ого|ом|ую)$|^(six|sixth)$/, 6],
  [/^(семь|семи)$|^седьм(ой|ая|ое|ого|ом|ую)$|^(seven|seventh)$/, 7],
  [/^(восемь|восьми)$|^восьм(ой|ая|ое|ого|ом|ую)$|^(eight|eighth)$/, 8],
  [/^(девять|девяти)$|^девят(ый|ая|ое|ого|ой|ом|ую)$|^(nine|ninth)$/, 9],
];
const VC_TEENS = [
  [/^десят/, 10], [/^одиннадцат/, 11], [/^двенадцат/, 12], [/^тринадцат/, 13], [/^четырнадцат/, 14], [/^пятнадцат/, 15],
  [/^шестнадцат/, 16], [/^семнадцат/, 17], [/^восемнадцат/, 18], [/^девятнадцат/, 19],
  [/^(ten|tenth)$/, 10], [/^eleven/, 11], [/^twelv|^twelf/, 12], [/^thirteen/, 13], [/^fourteen/, 14], [/^fifteen/, 15], [/^sixteen/, 16], [/^seventeen/, 17], [/^eighteen/, 18], [/^nineteen/, 19],
];
const VC_TENS = [
  [/^двадцат/, 20], [/^тридцат/, 30], [/^сорок/, 40], [/^(пятьдесят|пятидесят)/, 50], [/^(шестьдесят|шестидесят)/, 60],
  [/^(семьдесят|семидесят)/, 70], [/^(восемьдесят|восьмидесят)/, 80], [/^девяност/, 90],
  [/^(twenty|twentieth)$/, 20], [/^(thirty|thirtieth)$/, 30], [/^(forty|fortieth)$/, 40], [/^(fifty|fiftieth)$/, 50], [/^(sixty|sixtieth)$/, 60],
  [/^(seventy|seventieth)$/, 70], [/^(eighty|eightieth)$/, 80], [/^(ninety|ninetieth)$/, 90],
];
const VC_HUND = [[/^(сто|ста|сотый|сотая|сотого|сотом|сотой|hundred|hundredth)$/, 100], [/^(двести|двухсот)/, 200]];
const vcHit = (list, t) => { for (const [re, v] of list) if (re.test(t)) return v; return 0; };
// Немецкие числа одним словом: «einundzwanzig», «hundertneunzehnten», «sechzehnte», «dritten»
const DE_U = { ein: 1, eins: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9 };
const DE_T = { zehn: 10, elf: 11, zwölf: 12, dreizehn: 13, vierzehn: 14, fünfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19,
  zwanzig: 20, dreißig: 30, dreissig: 30, vierzig: 40, fünfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90 };
const DE_ORD = { erst: 1, zweit: 2, dritt: 3, viert: 4, fünft: 5, sechst: 6, siebt: 7, siebent: 7, acht: 8, neunt: 9 };
function deBase(x) {
  if (x in DE_T) return DE_T[x];
  if (x in DE_U) return DE_U[x];
  const y = x.replace(/(e|en|er|es)$/, ''); // окончание порядкового: «dritte», «sechzehnten», «zwanzigsten»
  if (y in DE_ORD) return DE_ORD[y];
  const z = y.replace(/s?t$/, '');
  if (z in DE_T) return DE_T[z];
  if (z in DE_U) return DE_U[z];
  return 0;
}
function deNum(w) {
  let t = String(w || '');
  if (!/^(ein|zwei|drei|vier|fünf|sech|sieb|acht|neun|zehn|elf|zwölf|zwanzig|dreißig|dreissig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig|hundert|erst|zweit|dritt)/.test(t)) return 0;
  let v = 0;
  let m = t.match(/^(ein|zwei)?hundert(und)?(.*)$/);
  if (m) { v = m[1] === 'zwei' ? 200 : 100; t = m[3]; if (!t || /^(ste|sten|ster)$/.test(t)) return v; }
  m = t.match(/^(ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun)und(.+)$/);
  if (m) { const te = deBase(m[2]); return te >= 20 ? v + DE_U[m[1]] + te : 0; }
  const b = deBase(t);
  return b ? v + b : 0;
}
// Число с позиции i: { v, n — сколько слов } или null
function vcNum(tk, i) {
  const t = tk[i];
  if (t == null) return null;
  if (/^\d+$/.test(t)) return { v: Number(t), n: 1 };
  const pk = typeof vpNum === 'function' && vpNum(tk, i);
  if (pk) return pk;
  const de = deNum(t);
  if (de) {
    // «ein und zwanzig» (раздельно)
    if (de < 10 && tk[i + 1] === 'und' && DE_T[tk[i + 2]] >= 20) return { v: de + DE_T[tk[i + 2]], n: 3 };
    return { v: de, n: 1 };
  }
  let v = 0;
  let n = 0;
  if (/^(one|a)$/.test(t) && tk[i + 1] && /^hundred/.test(tk[i + 1])) { n = 1; }
  const h = vcHit(VC_HUND, tk[i + n] || '');
  if (h) { v += h; n++; if (tk[i + n] === 'and') n++; }
  const te = vcHit(VC_TENS, tk[i + n] || '');
  if (te) { v += te; n++; }
  const tn = !te && vcHit(VC_TEENS, tk[i + n] || '');
  if (tn) { v += tn; n++; } else {
    const u = vcHit(VC_UNITS, tk[i + n] || '');
    if (u) { v += u; n++; }
  }
  return v ? { v, n } : null;
}
const vcOrd = (t) => (/^[1-4]$/.test(t || '') ? Number(t) : vcHit(VC_UNITS.slice(0, 4), t || '') || (typeof vpOrd === 'function' ? vpOrd(t) : 0));

// Книги: [проверка слова, канон или { порядковый номер: канон }, (по умолчанию для номерных)]
const VC_BOOKS = [
  // Как маленькая модель Vosk слышит названия: «исуса НАВЕРНОЕ», «НЕ ИМЯ» (Неемия), «И СФЕРЕ» (Есфирь)
  [/^наверн/, 6, (tk, i) => /^и?исус(а)?$/.test(tk[i - 1] || '')], [/^имя$/, 16, (tk, i) => tk[i - 1] === 'не'],
  [/^сфер(ь|и|е)$/, 17, (tk, i) => tk[i - 1] === 'и'],
  // Похожие на обычные слова — только если сразу за ними число: «РУКИ двадцать третья голова», «РУКА девять двадцать три»
  // (Луки), «ИВАНА девятнадцать шесть» (Иоанна), «ПРИ девятая глава», «книге ПРИЧ» (Притчи)
  [/^рук(и|а|е|у)$/, 42, (tk, i) => !!vcNum(tk, i + 1)], [/^иван(а|у|е)$/, 43, (tk, i) => !!vcNum(tk, i + 1)],
  [/^при$/, 20, (tk, i) => { const n = vcNum(tk, i + 1); return !!n && VC_CH.test(tk[i + 1 + n.n] || ''); }], [/^прич$/, 20],
  [/^быти/, 1], [/^исход/, 2], [/^левит/, 3], [/^(числа|числах|чисел)$/, 4], [/^второзакон/, 5], [/^навин/, 6], [/^суд(ей|ьях|ьи|ьям)$/, 7], [/^руф(ь|и|ью)$/, 8],
  [/^царств/, { 1: 9, 2: 10, 3: 11, 4: 12 }], [/^царей$/, { 1: 11, 2: 12 }], [/^самуил/, { 1: 9, 2: 10 }], [/^(паралипоменон|летопис)/, { 1: 13, 2: 14 }],
  [/^ездр/, 15], [/^неем/, 16], [/^есфир/, 17], [/^иов(а|е|у)?$/, 18], [/^псал/, 19], [/^притч/, 20], [/^(екклесиаст|экклесиаст)/, 21],
  [/^песн/, 22, (tk, i) => /^песн/.test(tk[i + 1] || '')], [/^(исаи|исай)/, 23], [/^иереми/, 24, (tk, i) => tk[i - 1] !== 'плач'], [/^плач$/, 25],
  [/^иезекиил/, 26], [/^даниил/, 27], [/^оси[яиюе]$/, 28], [/^иоил/, 29], [/^амос/, 30], [/^авди/, 31], [/^ион(а|ы|е|у)$/, 32], [/^михе/, 33], [/^наум/, 34],
  [/^аввакум/, 35], [/^софони/, 36], [/^агге/, 37], [/^захари/, 38], [/^малахи/, 39],
  [/^(матфе|матве)/, 40], [/^марк(а|е|у)?$/, 41], [/^лук(и|а|е)$/, 42], [/^иоанн/, { 0: 43, 1: 62, 2: 63, 3: 64 }], [/^деян/, 44], [/^римлян/, 45],
  [/^коринфян/, { 1: 46, 2: 47 }], [/^галат/, 48], [/^(ефесян|эфесян)/, 49], [/^(филиппийц|филипийц)/, 50], [/^(колоссян|колосян)/, 51],
  [/^(фессалоникийц|солунян)/, { 1: 52, 2: 53 }], [/^тимофе/, { 1: 54, 2: 55 }], [/^тит(у|а)$/, 56], [/^филимон/, 57], [/^евре(ям|и|ев|ях|ем|ями)$/, 58],
  [/^иаков/, 59], [/^петр(а|у)$/, { 1: 60, 2: 61 }], [/^иуд(ы|а)$/, 65], [/^(откровени|апокалипс)/, 66],
  // English
  [/^genesis$/, 1], [/^exodus$/, 2], [/^leviticus$/, 3], [/^numbers$/, 4], [/^deuteronomy$/, 5], [/^joshua$/, 6], [/^judges$/, 7], [/^ruth$/, 8],
  [/^samuel$/, { 1: 9, 2: 10 }], [/^kings$/, { 1: 11, 2: 12 }], [/^chronicles$/, { 1: 13, 2: 14 }], [/^ezra$/, 15], [/^nehemiah$/, 16], [/^esther$/, 17], [/^job$/, 18],
  [/^psalms?$/, 19], [/^proverbs$/, 20], [/^ecclesiastes$/, 21], [/^song$/, 22, (tk, i) => tk[i + 1] === 'of'], [/^isaiah$/, 23], [/^jeremiah$/, 24], [/^lamentations$/, 25],
  [/^ezekiel$/, 26], [/^daniel$/, 27], [/^hosea$/, 28], [/^joel$/, 29], [/^amos$/, 30], [/^obadiah$/, 31], [/^jonah$/, 32], [/^micah$/, 33], [/^nahum$/, 34],
  [/^habakkuk$/, 35], [/^zephaniah$/, 36], [/^haggai$/, 37], [/^zechariah$/, 38], [/^malachi$/, 39], [/^matthew$/, 40], [/^mark$/, 41], [/^luke$/, 42],
  [/^john$/, { 0: 43, 1: 62, 2: 63, 3: 64 }], [/^acts$/, 44], [/^romans$/, 45], [/^corinthians$/, { 1: 46, 2: 47 }], [/^galatians$/, 48], [/^ephesians$/, 49],
  [/^philippians$/, 50], [/^colossians$/, 51], [/^thessalonians$/, { 1: 52, 2: 53 }], [/^timothy$/, { 1: 54, 2: 55 }], [/^titus$/, 56], [/^philemon$/, 57],
  [/^hebrews$/, 58], [/^james$/, 59], [/^peter$/, { 1: 60, 2: 61 }], [/^jude$/, 65], [/^revelations?$/, 66],
  // Deutsch (Luther, Einheitsübersetzung)
  [/^mose$/, { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 }], [/^josua$/, 6], [/^richtern?$/, 7], [/^ruth?$/, 8], [/^könige?n?$/, { 1: 11, 2: 12 }],
  [/^chronik$/, { 1: 13, 2: 14 }], [/^esra$/, 15], [/^nehemia$/, 16], [/^esth?er$/, 17], [/^(hiob|ijob)$/, 18], [/^psalm(en|s)?$/, 19],
  [/^sprüchen?$/, 20], [/^(prediger|kohelet)$/, 21], [/^hohe(s)?lied$/, 22], [/^jesaja$/, 23], [/^jeremia$/, 24], [/^klageliedern?$/, 25],
  [/^(hesekiel|ezechiel)$/, 26], [/^obadja$/, 31], [/^jona$/, 32], [/^micha$/, 33], [/^habakuk$/, 35], [/^(zefanja|zephanja)$/, 36],
  [/^sacharja$/, 38], [/^maleachi$/, 39], [/^matthäus$/, 40], [/^markus$/, 41], [/^lukas$/, 42], [/^johannes$/, { 0: 43, 1: 62, 2: 63, 3: 64 }],
  [/^apostelgeschichte$/, 44], [/^römern?$/, 45], [/^korinthern?$/, { 1: 46, 2: 47 }], [/^galatern?$/, 48], [/^epheser?n?$/, 49],
  [/^philippern?$/, 50], [/^kolossern?$/, 51], [/^thessalonichern?$/, { 1: 52, 2: 53 }], [/^timotheus$/, { 1: 54, 2: 55 }],
  [/^hebräern?$/, 58], [/^jakobus$/, 59], [/^petrus$/, { 1: 60, 2: 61 }], [/^judas$/, 65], [/^offenbarung$/, 66],
];
// Порядковый номер перед книгой: «первое послание к коринфянам», «2 Царств», «second Kings»
function vcOrdBefore(tk, i) {
  for (let j = i - 1, k = 0; j >= 0 && k < 7; j--, k++) {
    const o = vcOrd(tk[j]) || (deNum(tk[j]) <= 5 ? deNum(tk[j]) : 0);
    if (o) return o;
    if (!/^(послание|послании|послания|книга|книги|книге|книгу|к|ко|апостола|святого|соборное|соборном|the|book|of|letter|epistle|to|buch|brief|des|der|die|das|dem|den|paulus|an|von)$/.test(tk[j]) && !(typeof vpHas === 'function' && (vpHas('bookWords', tk[j]) || vpHas('prefix', tk[j])))) break;
  }
  return 0;
}

// Текст → места Писания: [{ canon, ch, v1, v2 }]
// «с первого по двадцать первый», «со второго стиха по шестой», «первые 12 стихов» в пределах lim слов от j → { a, b }
function vcRangeAt(tk, j, lim) {
  for (let k = j; k < tk.length && k < j + lim; k++) {
    // «первые двенадцать стихов» (Vosk: «первой двенадцать стихов») — с 1-го по 12-й
    if (VC_FIRST.test(tk[k])) { const n = vcNum(tk, k + 1); if (n && n.v > 1 && VC_VS.test(tk[k + 1 + n.n] || '')) return { a: 1, b: n.v }; }
    if (!VC_FROM.test(tk[k])) continue;
    const a = vcNum(tk, k + 1);
    if (!a) continue;
    let p = k + 1 + a.n;
    if (VC_VS.test(tk[p] || '')) p++;
    if (!VC_RANGE.test(tk[p] || '')) continue;
    const b = vcNum(tk, p + 1);
    if (b && b.v > a.v && b.v - a.v <= 60) return { a: a.v, b: b.v };
  }
  return null;
}
// opt.noCtx — без догадок по контексту (разбор склейки с прошлой фразой)
function vcFind(text, opt) {
  const tk = String(text).toLowerCase().replace(/ё/g, 'е').replace(/(\d)\s*[:.]\s*(\d)/g, '$1 $2').replace(/(\d)\s*[-–—]\s*(\d)/g, '$1 по $2')
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const out = [];
  for (let i = 0; i < tk.length; i++) {
    const b = (typeof vpBook === 'function' && vpBook(tk, i)) || VC_BOOKS.find(([re, , ok]) => re.test(tk[i]) && (!ok || ok(tk, i)));
    if (!b) continue;
    const bLen = b.len || 1; // название из нескольких слов (пакет): числа — после последнего
    let canon = b[1];
    if (typeof canon === 'object') { const o = vcOrdBefore(tk, i); canon = canon[o] || canon[0] || canon[1]; }
    // Числа после книги: глава, стих, «по» стих
    let ch = 0, v1 = 0, v2 = 0;
    let range = false;
    let j = i + bLen + (!b.len && b[1] === 22 ? (tk[i] === 'song' ? 2 : 1) : 0); // «Песнь песней», «Song of Songs»
    let lastLabel = '';
    for (let guard = 0; j < tk.length && guard < 10; guard++) {
      const t = tk[j];
      if (VC_RANGE.test(t)) { range = true; j++; continue; }
      if (VC_CH.test(t)) { lastLabel = 'ch'; j++; continue; }
      if (VC_VS.test(t)) { lastLabel = 'v'; j++; continue; }
      if (VC_FILL.test(t) || (typeof vpHas === 'function' && vpHas('bookWords', t))) { j++; continue; } // «Johannese KIRI üks üheksa»
      const n = vcNum(tk, j);
      if (!n) break;
      j += n.n;
      // Подпись после числа: «три главы», «шестнадцатый стих»
      const after = tk[j] || '';
      // (только у порядковых: «третья глава», а «стих один» — подпись к следующему числу)
      const isOrd = (w) => /(ый|ой|ий|ая|ое|ья|ье|ого|его|ей|ом|ем|ую|th|st|nd|rd|te|ten|ter|tes)$/.test(w || '') || (typeof vpIsOrd === 'function' && vpIsOrd(w));
      const nx = (VC_CH.test(after) || VC_VS.test(after)) && vcNum(tk, j + 1);
      const ord = isOrd(tk[j - 1]) && !(nx && !isOrd(tk[j + nx.n])); // «…второй стих один» — подпись к «один»
      const lb = lastLabel || (ord && VC_CH.test(after) ? 'ch' : ord && VC_VS.test(after) ? 'v' : '');
      lastLabel = '';
      if (range && v1) { v2 = n.v; range = false; continue; }
      if (lb === 'ch' && !ch) ch = n.v;
      else if (lb === 'v' && !v1) v1 = n.v;
      else if (!ch) ch = n.v;
      else if (!v1) v1 = n.v;
      else if (!v2 && n.v > v1 && n.v - v1 <= 40) v2 = n.v; // «десять тринадцать», «16 17» — до какого стиха
      else break;
    }
    // Числа до книги: «шестнадцатый стих третьей главы евангелия от Иоанна»
    // «1 глава 8 стих книги Иисуса Навина», «глава один стих восемь из книги…», «1:8 Иисуса Навина»
    if (!ch) {
      let e = i; // начало книги: «книги», «из», «Иисуса», порядковый номер книги («первое послание…»)
      const pre = (t) => VC_PRE.test(t) || (typeof vpHas === 'function' && vpHas('bookWords', t));
      while (e > 0 && pre(tk[e - 1])) e--;
      if (typeof b[1] === 'object' && e > 0 && vcOrd(tk[e - 1])) { e--; while (e > 0 && pre(tk[e - 1])) e--; }
      const s0 = Math.max(0, e - 10);
      // Число, которое кончается ровно на позиции end (самое длинное: «двадцать пять»)
      const numEnd = (end) => { for (let x = Math.max(s0, end - 4); x < end; x++) { const n = vcNum(tk, x); if (n && x + n.n === end) return { ...n, s: x }; } return null; };
      let cc = 0, vv = 0;
      // Число перед подписью («восьмой стих», «1 глава») или после неё («стих восемь»): как начата фраза
      const isLb = (k) => VC_CH.test(tk[k]) || VC_VS.test(tk[k]);
      let fl = s0;
      while (fl < e && !isLb(fl)) fl++;
      const before = fl < e && !!numEnd(fl);
      for (let k = e - 1; k >= s0; k--) {
        const isCh = VC_CH.test(tk[k]), isVs = VC_VS.test(tk[k]);
        if (!isCh && !isVs) continue;
        const a = vcNum(tk, k + 1);
        const n = before ? numEnd(k) : a && k + 1 + a.n <= e ? a : null;
        if (!n) continue;
        if (isCh) cc = cc || n.v; else vv = vv || n.v;
      }
      if (cc) { ch = cc; v1 = v1 || vv; }
      else if (vv) {
        // «шестнадцатый стих … евангелии от Иоанна» — главу берём из памяти о последней главе этой книги
        const c = vcCtxBook(canon);
        if (c) { ch = c.ci + 1; v1 = vv; }
      } else if (e > 0) {
        // Без подписей — два числа подряд прямо перед книгой: «один восемь Иисуса Навина», «1.8 Иисуса Навина»
        const n2 = numEnd(e);
        const n1 = n2 && numEnd(n2.s);
        if (n1 && n2) { ch = n1.v; v1 = n2.v; }
      }
    }
    if (ch) {
      out.push({ canon, ch, v1, v2: v2 && v2 >= v1 ? v2 : v1, at: i });
      // «Марка 15 глава 21 стих, если посмотрите с первого по двадцать первый» — ещё карточка: та же глава, диапазон
      const rg = vcRangeAt(tk, j, 10);
      if (rg && !(rg.a === v1 && rg.b === (v2 || v1))) out.push({ canon, ch, v1: rg.a, v2: rg.b, at: i });
    }
    if (bLen > 1) i += bLen - 1;
  }
  if (!out.length && !(opt && opt.noCtx)) out.push(...vcFindCtx(tk));
  return out;
}

/* ----- Контекст: проповедник назвал место, потом говорит только стих или главу -----
   Два контекста. ОСНОВНОЙ — текст проповеди: место, которое чаще всего звучало, читалось или выводилось на экран
   (Нав 3). ВТОРОСТЕПЕННЫЙ — последнее упомянутое мимоходом другое место («в Марка десятой главе», «Исход 19 глава»).
   «Второй стих» без книги — карточки по ОБОИМ: сверху то, что вероятнее (второстепенное — если его «открыли»,
   назвав главу без стиха, и упоминали меньше 2,5 мин назад; иначе основное), ниже — остальные с пометкой «или».
   Лучше лишняя карточка, чем пропуск. */
const VC_CTX_MS = 40 * 60000;  // сколько живёт место в памяти
const VC_SIDE_MS = 5 * 60000;  // второстепенное предлагаем вторым ещё 5 минут
const VC_FRESH_MS = 150000;    // «открытое» место (глава без стиха: туда перешли) — первое ещё 2,5 мин после последнего упоминания
const VC_NUMS_MS = 60000;      // «Исход 19 глава» … «десять тринадцать» — одни числа после главы
// Вес: показ на экране и чтение вслух весят больше, чем упоминание главы мимоходом
const VC_W = { shown: 3, words: 2, voice: 1, ctx: 1, whole: 0.5 };
let vcClock = () => Date.now();
// open — место «открыли» (назвали главу без стиха, «Исход 19 глава»): дальше читают оттуда. Цитата с полным местом
// («Луки 11:23») — закрытая: основной текст после неё не перебивает. canon — номер книги (66 книг), для «стих … от Иоанна»
let vcCtxs = [];   // [{ bi, ci, canon, v, at, n, shownAt, seq, open }]
let vcSeq = 0;     // порядок упоминаний: «Луки 18, Марка 10» в одной фразе — Марк позже
let vcCtxB = null; // bShown, который уже учтён
function vcCtxSet(bi, ci, v, how, canon) {
  if (bi == null || bi < 0 || ci == null) return;
  if (canon == null && typeof bible !== 'undefined' && bible && bible.books && bible.books[bi]) canon = bible.books[bi].canon;
  const now = vcClock();
  const w = VC_W[how] || (v ? VC_W.voice : VC_W.whole);
  let e = vcCtxs.find((x) => x.bi === bi && x.ci === ci);
  if (!e) { e = { bi, ci, canon, v: 0, at: now, n: 0, shownAt: 0, open: false }; vcCtxs.push(e); }
  if (how === 'whole' || how === 'shown') e.open = true;
  if (how === 'shown') { if (now - e.shownAt < 3000) return; e.shownAt = now; }
  if (v) e.v = v;
  e.at = now;
  e.seq = ++vcSeq;
  e.n += w;
  vcCtxs = vcCtxs.filter((x) => now - x.at < VC_CTX_MS).sort((a, b) => b.seq - a.seq).slice(0, 12);
}
function vcCtxReset() { vcCtxs = []; vcCtxB = null; vcTail = null; vcPhraseAt = 0; }
// { main, side, sides, recent } — основное, второстепенное (sides — до двух последних), последнее названное
function vcCtxPick() {
  const b = typeof bShown !== 'undefined' ? bShown : null;
  if (b && b !== vcCtxB && typeof bible !== 'undefined' && bible && b.bid === bible.id) { vcCtxB = b; vcCtxSet(b.bi, b.ci, b.v2 || b.v1 || 0, 'shown'); }
  const now = vcClock();
  const live = vcCtxs.filter((x) => now - x.at < VC_CTX_MS);
  if (!live.length) return { main: null, side: null, sides: [], recent: null };
  const main = live.reduce((a, x) => (x.n > a.n || (x.n === a.n && x.seq > a.seq) ? x : a));
  const recent = live.reduce((a, x) => (x.seq > a.seq ? x : a));
  const sides = live.filter((x) => x !== main && now - x.at < VC_SIDE_MS).sort((a, c) => c.seq - a.seq).slice(0, 2);
  return { main, side: sides[0] || null, sides, recent };
}
// Последняя глава этой книги в памяти (по номеру книги)
function vcCtxBook(canon) {
  if (typeof canon !== 'number') return null;
  const now = vcClock();
  return vcCtxs.filter((x) => x.canon === canon && now - x.at < VC_CTX_MS).sort((a, b) => b.seq - a.seq)[0] || null;
}
// Совместимость: одно место (основное)
function vcContext() { return vcCtxPick().main; }

const vcIsOrdW = (w) => /(ый|ой|ий|ая|ое|ья|ье|ого|его|ей|ом|ем|ую|th|st|nd|rd|te|ten|ter|tes)$/.test(w || '') || (typeof vpIsOrd === 'function' && vpIsOrd(w));
// «в этой же главе 17 стих», «стих семнадцатый», «стихи 17 по 20», «пятая глава третий стих», «следующий стих»
// → [{ bi, ch, v1, v2, ctx, alt }] — по каждому контексту, вероятное первым
function vcFindCtx(tk) {
  const { main, side, sides, recent } = vcCtxPick();
  if (!main) return [];
  const now = vcClock();
  // Порядок карточек: свежее упоминание (меньше 90 с) → основное → остальные недавние
  const ctxs = side && side.open && now - side.at < VC_FRESH_MS ? [side, main, ...sides.slice(1)] : [main, ...sides];
  const isLb = (k) => (VC_CH.test(tk[k]) || VC_VS.test(tk[k])) && !(k > 0 && VC_SAME.test(tk[k - 1])); // «этой же главе» — не номер главы
  let next = false;
  for (let k = 0; k + 1 < tk.length; k++) if (VC_NEXT.test(tk[k]) && VC_VS.test(tk[k + 1])) next = true;
  // Число кончается ровно на позиции end
  const numEnd = (end, from) => { for (let x = Math.max(from || 0, end - 4); x < end; x++) { const n = vcNum(tk, x); if (n && x + n.n === end) return n; } return null; };
  let cc = 0, vv = 0, v2 = 0, used = 0; // used — до этого слова числа уже разобраны
  const more = []; // «со второго стиха … четвёртый стих» — ещё стихи той же фразы
  for (let k = 0; k < tk.length; k++) {
    if (!isLb(k)) continue;
    // Число перед подписью («пятнадцатый стих», «вторая глава», «17 стих») или после неё («стих семнадцать»)
    const nb = numEnd(k, used);
    const ai = VC_FROM.test(tk[k + 1] || '') ? k + 2 : k + 1; // «стихи с первого по шестой»
    let na = vcNum(tk, ai);
    // «в первых стихах ТРЕТЬЕЙ ГЛАВЫ» — порядковое перед другой подписью принадлежит ей, а не этому стиху
    if (na && isLb(ai + na.n) && vcIsOrdW(tk[ai + na.n - 1])) na = null;
    const pickB = nb && (vcIsOrdW(tk[k - 1]) || /^\d+$/.test(tk[k - 1]) || !na);
    const n = pickB ? nb : na;
    if (!n) continue;
    const after = pickB ? k + 1 : ai + n.n;
    used = after;
    if (VC_CH.test(tk[k])) { cc = cc || n.v; continue; }
    if (vv) { if (n.v !== vv && more.length < 3 && !more.includes(n.v)) more.push(n.v); continue; }
    vv = n.v;
    // «стихи 17 по 20», «с пятого по седьмой стих»
    if (VC_RANGE.test(tk[after] || '')) { const m = vcNum(tk, after + 1); if (m && m.v > vv) v2 = m.v; }
    else if (pickB) { // «с пятого по седьмой стих»: диапазон перед подписью
      const s = k - nb.n;
      if (s >= 2 && VC_RANGE.test(tk[s - 1] || '')) { const m0 = numEnd(s - 1); if (m0 && m0.v < vv) { v2 = vv; vv = m0.v; } }
    }
  }
  // Одни числа сразу после главы: «Исход 19 глава» … «десять тринадцать» / «с десятого по тринадцатый»
  let nums = null;
  if (!cc && !vv && !next && recent && !recent.v && now - recent.at < VC_NUMS_MS) {
    const vals = [];
    for (let k = 0; k < tk.length;) {
      if (VC_FILL.test(tk[k]) || VC_RANGE.test(tk[k])) { k++; continue; }
      const n = vcNum(tk, k);
      if (!n) { vals.length = 0; break; }
      vals.push(n.v); k += n.n;
    }
    if (vals.length === 1 || (vals.length === 2 && vals[1] > vals[0])) nums = { c: recent, v1: vals[0], v2: vals[1] || vals[0] };
  }
  const out = [];
  const seen = new Set();
  const add = (r) => {
    const k = r.bi + ':' + r.ch + ':' + r.v1 + ':' + r.v2;
    if (seen.has(k)) return;
    seen.add(k);
    const c0 = vcCtxs.find((x) => x.bi === r.bi);
    if (c0 && c0.canon != null) r = { ...r, canon: c0.canon }; // номер книги — чтобы сравнить с явными местами из склейки
    out.push({ ...r, ctx: true, alt: out.length > 0 });
  };
  if (nums) add({ bi: nums.c.bi, ch: nums.c.ci + 1, v1: nums.v1, v2: nums.v2 });
  if (next) { for (const c of ctxs) if (c.v) add({ bi: c.bi, ch: c.ci + 1, v1: c.v + 1, v2: c.v + 1 }); return out; }
  if (!cc && !vv) return out;
  // «в первых стихах третьей главы», «и третья глава это переход» — о главе, которая и так идёт, карточки не нужны
  if (!vv && cc === main.ci + 1) return out;
  for (const c of ctxs) {
    if (!vv && cc === c.ci + 1) continue;
    add({ bi: c.bi, ch: cc || c.ci + 1, v1: vv, v2: v2 || vv });
    if (c === ctxs[0]) for (const m of more) add({ bi: c.bi, ch: cc || c.ci + 1, v1: m, v2: m });
  }
  return out;
}

/* ----- Фраза за фразой: склейка с предыдущей -----
   Распознавание режет речь по паузам: «посмотрим третью главу» | «книги Иисуса Навина». Новую фразу разбираем
   и вместе с хвостом прошлой (последние 8 слов, если пауза меньше 6 с) — место, которое целиком было в прошлой
   фразе, второй раз не выдаём. */
const VC_JOIN_MS = 6000;
const VC_TAIL = 8;
let vcTail = null; // { text, at, keys }
let vcPhraseAt = 0; // когда началась текущая фраза (первый частичный текст после окончательного)
const vcKey = (r) => (r.canon != null ? 'c' + r.canon : 'b' + r.bi) + ':' + r.ch + ':' + r.v1 + ':' + r.v2;
const vcWords = (t) => String(t || '').toLowerCase().replace(/ё/g, 'е').split(/\s+/).filter(Boolean);
function vcHear(text, final) {
  const now = vcClock();
  if (!vcPhraseAt) vcPhraseAt = now;
  const own = vcFind(text);
  let out = own;
  // Пауза — от конца прошлой фразы до начала этой (окончательный текст длинной фразы приходит позже)
  if (vcTail && vcPhraseAt - vcTail.at < VC_JOIN_MS) {
    const ownKeys = new Set(own.map(vcKey));
    const extra = vcFind(vcTail.text + ' ' + text, { noCtx: true }).filter((r) => !vcTail.keys.has(vcKey(r)) && !ownKeys.has(vcKey(r)));
    // Склейка дала полное место — оно первое, догадки по контексту — вторыми
    const exKeys = new Set(extra.map(vcKey));
    if (extra.length) out = [...extra, ...own.filter((r) => !exKeys.has(vcKey(r))).map((r) => (r.ctx ? { ...r, alt: true } : r))];
  }
  if (final) {
    const keys = new Set(out.map(vcKey));
    vcTail = { text: vcWords(text).slice(-VC_TAIL).join(' '), at: now, keys };
    vcPhraseAt = 0;
  }
  return out;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { vcFind, vcHear, vcFindCtx, vcCtxSet, vcCtxBook, vcCtxPick, vcCtxReset, vcKey, setClock: (f) => { vcClock = f; } };
}
