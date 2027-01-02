/* ---------- Иконки, стикеры, эмодзи и свои файлы для слайда ----------
   Кнопка «Иконки и стикеры» в редакторе (themeeditor.js, data-add="sticker") → Stickers.open(кнопка).
   Всё, кроме своих файлов, вставляется картинкой kind 'image' с адресом data:image/svg+xml — ничего не скачивается и файлов на диске нет,
   поэтому едет вместе с презентацией на другой компьютер, в облако и на планшет.
   Иконка помнит себя в o.ico = { g: знак из iconlib.js, k: 'flat' | 'tile', c: цвет } — цвет меняют справа (insp).
   Стикеры нарисованы здесь (LIST): SVG 100×100, движение — CSS внутри картинки. Новый стикер — строка в LIST:
   [id, 'Название', 'слова для поиска', разметка, стили]; классы: p — дышит, sw — качается, r — крутится, up — подпрыгивает, tw — мерцает; d2, d3 — позже */
const Stickers = (() => {
  const url = (s) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
  const CSS = '@keyframes p{50%{transform:scale(1.1)}}@keyframes sw{0%,100%{transform:rotate(-9deg)}50%{transform:rotate(9deg)}}@keyframes r{to{transform:rotate(360deg)}}@keyframes up{50%{transform:translateY(-7px)}}@keyframes tw{50%{opacity:.25}}'
    + '.p,.sw,.r,.up,.tw{transform-box:fill-box;transform-origin:center}.p{animation:p 1.4s ease-in-out infinite}.sw{animation:sw 1.8s ease-in-out infinite}.r{animation:r 9s linear infinite}.up{animation:up 1.5s ease-in-out infinite}.tw{animation:tw 1.6s ease-in-out infinite}.d2{animation-delay:-.5s}.d3{animation-delay:-1s}';
  const svg = (inner, css = '', box = '0 0 100 100') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="1000" height="1000"><style>${CSS}${css}</style>${inner}</svg>`;
  const star = (cx, cy, R, r, n = 5) => 'M' + Array.from({ length: n * 2 }, (_, i) => { const a = (i * Math.PI) / n - Math.PI / 2, q = i % 2 ? r : R; return `${(cx + Math.cos(a) * q).toFixed(1)} ${(cy + Math.sin(a) * q).toFixed(1)}`; }).join('L') + 'Z';
  const spark = (x, y, s, f, c = '') => `<path class="tw ${c}" d="M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z" fill="${f}"/>`;
  const HEART = 'M50 86C20 64 10 48 10 33 10 20 20 12 31 12c8 0 15 4 19 12 4-8 11-12 19-12 11 0 21 8 21 21 0 15-10 31-40 53Z';
  const note = (x, y, c, cls = '') => `<g class="up ${cls}"><ellipse cx="${x}" cy="${y}" rx="8" ry="6" fill="${c}" transform="rotate(-20 ${x} ${y})"/><path d="M${x + 7} ${y - 2}V${y - 34}l14-4" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round"/></g>`;
  const bub = (fill, inner) => `<path d="M14 16h72a8 8 0 0 1 8 8v36a8 8 0 0 1-8 8H46L28 86V68H14a8 8 0 0 1-8-8V24a8 8 0 0 1 8-8Z" fill="${fill}"/>${inner}`;

  const LIST = [
    ['heart', 'Сердце', 'любовь', `<g class="p"><path d="${HEART}" fill="#ff4d6d"/><path d="M22 34c0-8 5-12 11-12" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".7"/></g>`],
    ['hearts', 'Сердечки', 'любовь', [[30, 62, 0.4, '#ff4d6d', ''], [66, 48, 0.3, '#ff8fab', 'd2'], [42, 22, 0.24, '#ffb3c6', 'd3']].map(([x, y, k, c, d]) => `<g class="up ${d}"><path transform="translate(${x - 50 * k} ${y - 48 * k}) scale(${k})" d="${HEART}" fill="${c}"/></g>`).join('')],
    ['cross', 'Крест в лучах', 'церковь христос', `<g class="r">${Array.from({ length: 12 }, (_, i) => `<path transform="rotate(${i * 30} 50 50)" d="M47 4h6l-2 18h-2Z" fill="#ffd166"/>`).join('')}<circle cx="50" cy="50" r="46" fill="none"/></g><path d="M45 24h10v16h15v10H55v28H45V50H30V40h15Z" fill="#fff" stroke="#c98a16" stroke-width="2"/>`],
    ['dove', 'Голубь', 'дух мир птица', `<g class="up"><path d="M12 54c16 2 24-4 30-12l26 4 10-6 12 4-10 6c-2 18-16 30-36 28L24 86l6-16C20 66 14 60 12 54Z" fill="#fff" stroke="#9fb6c8" stroke-width="2"/><path class="w" d="M42 44C34 30 36 16 46 8c2 16 12 24 22 38Z" fill="#e6f0f7" stroke="#9fb6c8" stroke-width="2"/><circle cx="79" cy="43" r="1.8" fill="#333"/></g>`, '@keyframes w{50%{transform:scaleY(.55)}}.w{transform-box:fill-box;transform-origin:50% 100%;animation:w .9s ease-in-out infinite}'],
    ['candle', 'Свеча', 'огонь молитва', `<circle class="p" cx="50" cy="28" r="22" fill="#ffd166" opacity=".28"/><path class="fl" d="M50 8c9 11 12 17 12 23a12 12 0 0 1-24 0c0-6 3-12 12-23Z" fill="#ff9f1c"/><path class="fl" d="M50 20c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12Z" fill="#fff3b0"/><path d="M50 42v8" stroke="#444" stroke-width="2"/><rect x="38" y="48" width="24" height="42" rx="3" fill="#fff6e0"/><path d="M38 54c6 6 8-2 12 2s8 0 12-2v-3a3 3 0 0 0-3-3H41a3 3 0 0 0-3 3Z" fill="#f2dfb4"/>`, '@keyframes fl{0%,100%{transform:scale(1)}30%{transform:scale(.93,1.07) skewX(3deg)}65%{transform:scale(1.05,.95) skewX(-3deg)}}.fl{transform-box:fill-box;transform-origin:50% 100%;animation:fl .7s ease-in-out infinite}'],
    ['fire', 'Огонь', 'дух пламя', `<path class="fl" d="M52 6c4 18 30 26 30 54a32 32 0 0 1-64 0c0-14 8-20 12-32 6 4 8 8 9 14C46 34 52 22 52 6Z" fill="#ff6b1a"/><path class="fl d2" d="M52 42c2 10 14 14 14 28a16 16 0 0 1-32 0c0-8 5-12 7-18 3 2 5 5 5 8 4-5 6-10 6-18Z" fill="#ffd166"/>`, '@keyframes fl{0%,100%{transform:scale(1)}35%{transform:scale(.95,1.05) skewX(3deg)}70%{transform:scale(1.04,.96) skewX(-3deg)}}.fl{transform-box:fill-box;transform-origin:50% 100%;animation:fl .8s ease-in-out infinite}'],
    ['bible', 'Библия', 'книга слово писание', `<g class="up"><path d="M50 26C38 18 22 18 8 22v56c14-4 30-4 42 4 12-8 28-8 42-4V22c-14-4-30-4-42 4Z" fill="#8a4b2a"/><path d="M50 28C39 21 25 21 12 24v49c13-3 27-3 38 4 11-7 25-7 38-4V24c-13-3-27-3-38 4Z" fill="#fff8e7"/><path d="M50 28v49" stroke="#d8c8a0" stroke-width="2"/><path d="M19 34c8-1 16 0 24 3M19 44c8-1 16 0 24 3M19 54c8-1 16 0 24 3" stroke="#b9a67a" stroke-width="2.4" fill="none"/><path d="M67 34h6v9h8v6h-8v15h-6V49h-8v-6h8Z" fill="#c0392b"/></g>${spark(50, 12, 8, '#ffd166')}`],
    ['star', 'Звезда', 'блеск награда', `<g class="sw"><path d="${star(50, 53, 44, 19)}" fill="#ffc93c" stroke="#f0a500" stroke-width="3" stroke-linejoin="round"/></g>`],
    ['sparkles', 'Блёстки', 'звёзды сияние', spark(40, 54, 32, '#ffd166') + spark(76, 26, 18, '#fff1a8', 'd2') + spark(74, 78, 14, '#ffe08a', 'd3')],
    ['sun', 'Солнце', 'утро свет погода', `<g class="r">${Array.from({ length: 10 }, (_, i) => `<path transform="rotate(${i * 36} 50 50)" d="M44 20h12L50 3Z" fill="#ffb703"/>`).join('')}<circle cx="50" cy="50" r="47" fill="none"/></g><circle cx="50" cy="50" r="25" fill="#ffd166"/><circle cx="42" cy="47" r="3" fill="#6b4a00"/><circle cx="58" cy="47" r="3" fill="#6b4a00"/><path d="M40 56c5 7 15 7 20 0" stroke="#6b4a00" stroke-width="3" fill="none" stroke-linecap="round"/>`],
    ['rainbow', 'Радуга', 'завет обещание', ['#ef476f', '#ff9f1c', '#ffd166', '#06d6a0', '#118ab2'].map((c, i) => `<path d="M${10 + i * 7} 70a${40 - i * 7} ${40 - i * 7} 0 0 1 ${80 - i * 14} 0" stroke="${c}" stroke-width="7.4" fill="none"/>`).join('') + [[20, ''], [80, 'd2']].map(([x, d]) => `<g class="up ${d}"><path d="M${x - 16} 80a8 8 0 0 1 4-15 11 11 0 0 1 20-2 9 9 0 0 1 8 17Z" fill="#fff"/></g>`).join('')],
    ['music', 'Ноты', 'музыка песня', note(24, 76, '#7b61ff') + note(62, 62, '#ff4d6d', 'd2')],
    ['mic', 'Микрофон', 'песня слово', `<g class="sw"><circle cx="50" cy="28" r="20" fill="#9aa7b8"/><path d="M33 20h34M31 28h38M33 36h34M42 10v36M58 10v36" stroke="#6b7788" stroke-width="2"/><path d="M34 44h32l-8 46H42Z" fill="#333c4a"/><rect x="46" y="56" width="8" height="12" rx="3" fill="#ff4d6d"/></g>`],
    ['bell', 'Колокольчик', 'внимание напоминание', `<g class="bl"><path d="M50 12c18 0 24 14 24 30v16l10 14H16l10-14V42c0-16 6-30 24-30Z" fill="#ffc93c"/><circle cx="50" cy="80" r="9" fill="#e09f00"/><circle cx="50" cy="11" r="6" fill="#e09f00"/></g>`, '@keyframes bl{0%,50%,100%{transform:rotate(0)}8%,24%,40%{transform:rotate(13deg)}16%,32%{transform:rotate(-13deg)}}.bl{transform-box:fill-box;transform-origin:50% 5%;animation:bl 2s ease-in-out infinite}'],
    ['confetti', 'Конфетти', 'праздник', Array.from({ length: 22 }, (_, i) => `<rect class="c" style="animation-delay:-${(i * 0.37) % 2.4}s" x="${(i * 37) % 94}" y="-8" width="${4 + (i % 3) * 2}" height="${7 + (i % 2) * 3}" rx="1" fill="${['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#7b61ff'][i % 5]}"/>`).join(''), '@keyframes c{to{transform:translateY(116px) rotate(540deg)}}.c{transform-box:fill-box;transform-origin:center;animation:c 2.4s linear infinite}'],
    ['balloon', 'Шарики', 'праздник день рождения дети', [[32, 36, '#ef476f', ''], [68, 32, '#118ab2', 'd2'], [50, 26, '#ffd166', 'd3']].map(([x, y, c, d]) => `<g class="up ${d}"><path d="M${x} ${y + 24}Q${x + 4} 74 50 96" stroke="#aaa" stroke-width="1.5" fill="none"/><ellipse cx="${x}" cy="${y}" rx="17" ry="21" fill="${c}"/><path d="M${x - 4} ${y + 25}h8l-4-5Z" fill="${c}"/><ellipse cx="${x - 6}" cy="${y - 8}" rx="4" ry="6" fill="#fff" opacity=".5"/></g>`).join('')],
    ['gift', 'Подарок', 'праздник рождество', `<g class="p"><rect x="16" y="42" width="68" height="46" rx="4" fill="#ef476f"/><rect x="10" y="30" width="80" height="17" rx="4" fill="#ff6b8a"/><rect x="43" y="30" width="14" height="58" fill="#ffd166"/><path d="M50 30C30 30 26 10 38 10c8 0 12 10 12 20 0-10 4-20 12-20 12 0 8 20-12 20Z" fill="none" stroke="#ffd166" stroke-width="6"/></g>`],
    ['snow', 'Снежинки', 'зима рождество', [[32, 34, 24, ''], [70, 62, 20, 'd2']].map(([x, y, s]) => `<g class="r">${[0, 60, 120].map((a) => `<path transform="rotate(${a} ${x} ${y})" d="M${x} ${y - s}V${y + s}M${x - 6} ${y - s + 3}l6 7 6-7M${x - 6} ${y + s - 3}l6-7 6 7" stroke="#bfe6ff" stroke-width="3.4" fill="none" stroke-linecap="round"/>`).join('')}</g>`).join('')],
    ['tree', 'Ёлка', 'рождество новый год зима', `<rect x="44" y="78" width="12" height="14" fill="#8a5222"/><path d="M50 12 26 42h12L20 62h14L14 82h72L66 62h14L62 42h12Z" fill="#1f9d55"/><path class="tw" d="${star(50, 12, 11, 5)}" fill="#ffd166"/>${[[40, 46, '#ef476f', ''], [60, 54, '#ffd166', 'd2'], [36, 70, '#4cc9f0', 'd3'], [66, 74, '#ef476f', 'd2'], [50, 66, '#fff', '']].map(([x, y, c, d]) => `<circle class="tw ${d}" cx="${x}" cy="${y}" r="4" fill="${c}"/>`).join('')}`],
    ['flower', 'Цветок', 'весна пасха мама', `<path d="M50 56v38M50 80c-12 0-18-6-20-14 12 0 18 4 20 14Z" stroke="#2a9d5b" stroke-width="5" fill="#2a9d5b" stroke-linecap="round"/><g class="sw">${Array.from({ length: 6 }, (_, i) => `<ellipse transform="rotate(${i * 60} 50 36)" cx="50" cy="18" rx="10" ry="15" fill="#ff8fc0"/>`).join('')}<circle cx="50" cy="36" r="10" fill="#ffd166"/></g>`],
    ['tree2', 'Росток', 'рост вера семя', `<path d="M18 84h64" stroke="#8a5222" stroke-width="8" stroke-linecap="round"/><g class="p"><path d="M50 82V44" stroke="#2a9d5b" stroke-width="6" stroke-linecap="round"/><path d="M50 52C50 32 34 22 14 24c0 20 16 30 36 28Z" fill="#52c97f"/><path d="M50 42c0-18 14-28 36-26 0 20-16 28-36 26Z" fill="#2fae66"/></g>`],
    ['arrow', 'Стрелка вниз', 'внимание сюда', `<g class="up"><path d="M36 10h28v38h20L50 90 16 48h20Z" fill="#ff6b1a" stroke="#fff" stroke-width="4" stroke-linejoin="round"/></g>`],
    ['arrowR', 'Стрелка вправо', 'внимание сюда дальше', `<g class="rt"><path d="M10 36v28h38v20l42-34-42-34v20Z" fill="#118ab2" stroke="#fff" stroke-width="4" stroke-linejoin="round"/></g>`, '@keyframes rt{50%{transform:translateX(6px)}}.rt{animation:rt 1.3s ease-in-out infinite}'],
    ['check', 'Галочка', 'готово да', `<circle cx="50" cy="50" r="42" fill="#1fb866"/><path class="dr" pathLength="100" d="M28 52l15 15 30-33" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`, '@keyframes dr{0%{stroke-dashoffset:100}35%,100%{stroke-dashoffset:0}}.dr{stroke-dasharray:100;animation:dr 2.6s ease-out infinite}'],
    ['warn', 'Внимание', 'важно восклицательный', `<g class="p"><path d="M50 8 94 86H6Z" fill="#ffc93c" stroke="#ffc93c" stroke-width="8" stroke-linejoin="round"/><path d="M50 34v26" stroke="#3a2c00" stroke-width="9" stroke-linecap="round"/><circle cx="50" cy="75" r="5.5" fill="#3a2c00"/></g>`],
    ['quest', 'Вопрос', 'викторина', `<circle cx="50" cy="50" r="42" fill="#7b61ff"/><g class="sw"><path d="M36 38c0-19 29-18 29 0 0 12-15 12-15 23" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round"/><circle cx="50" cy="76" r="5.5" fill="#fff"/></g>`],
    ['idea', 'Идея', 'лампочка мысль', `<g class="tw">${[0, 45, 90, -45, -90].map((a) => `<path transform="rotate(${a} 50 42)" d="M50 2v9" stroke="#ffd166" stroke-width="5" stroke-linecap="round"/>`).join('')}</g><path d="M50 18a25 25 0 0 1 14 46c-2 2-3 4-3 8H39c0-4-1-6-3-8a25 25 0 0 1 14-46Z" fill="#ffe08a"/><path d="M40 78h20M42 86h16" stroke="#8b97a8" stroke-width="5" stroke-linecap="round"/>`],
    ['talk', 'Пишет…', 'сообщение облачко разговор', bub('#118ab2', [30, 50, 70].map((x, i) => `<circle class="up ${['', 'd2', 'd3'][i]}" cx="${x}" cy="44" r="6" fill="#fff"/>`).join(''))],
    ['amen', 'Аминь', 'молитва слово', bub('#ef476f', '<g class="p"><text x="50" y="50" font-size="19" font-weight="800" text-anchor="middle" fill="#fff" font-family="Arial, sans-serif">Аминь!</text></g>')],
    ['live', 'В эфире', 'прямой эфир трансляция live', `<rect x="4" y="32" width="92" height="36" rx="9" fill="#e5383b"/><circle class="tw" cx="21" cy="50" r="7" fill="#fff"/><text x="60" y="58" font-size="22" font-weight="800" text-anchor="middle" fill="#fff" font-family="Arial, sans-serif">LIVE</text>`],
    ['clock', 'Часы', 'время таймер', `<circle cx="50" cy="50" r="42" fill="#fff" stroke="#334155" stroke-width="6"/>${Array.from({ length: 12 }, (_, i) => `<path transform="rotate(${i * 30} 50 50)" d="M50 14v5" stroke="#94a3b8" stroke-width="3"/>`).join('')}<path class="h" d="M50 50V30" stroke="#334155" stroke-width="6" stroke-linecap="round"/><path class="h m" d="M50 50V20" stroke="#ef476f" stroke-width="3.5" stroke-linecap="round"/><circle cx="50" cy="50" r="4.5" fill="#334155"/>`, '.h{transform-origin:50px 50px;animation:r 36s linear infinite}.m{animation-duration:3s}'],
    ['coffee', 'Чай и кофе', 'чаепитие общение перерыв', `${[38, 50, 62].map((x, i) => `<path class="tw ${['', 'd2', 'd3'][i]}" d="M${x} 32c-5-6 5-10 0-18" stroke="#cbd5e1" stroke-width="4" fill="none" stroke-linecap="round"/>`).join('')}<path d="M72 48h8a10 10 0 0 1 0 20h-8" stroke="#e76f51" stroke-width="6" fill="none"/><path d="M22 40h54v24a18 18 0 0 1-18 18H40a18 18 0 0 1-18-18Z" fill="#e76f51"/><path d="M14 90h70" stroke="#f4a261" stroke-width="6" stroke-linecap="round"/>`],
    ['phone', 'Выключите звук', 'телефон тихо', `<g class="sw"><rect x="28" y="8" width="44" height="80" rx="8" fill="#334155"/><rect x="33" y="17" width="34" height="58" fill="#9bd0ff"/><circle cx="50" cy="81" r="3" fill="#94a3b8"/></g><circle cx="70" cy="70" r="20" fill="#e5383b"/><path d="M60 60l20 20M80 60 60 80" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`],
    ['load', 'Загрузка', 'ждём ожидание', Array.from({ length: 8 }, (_, i) => `<circle class="ld" style="animation-delay:-${(1 - i / 8).toFixed(2)}s" cx="${(50 + 34 * Math.cos((i * Math.PI) / 4)).toFixed(1)}" cy="${(50 + 34 * Math.sin((i * Math.PI) / 4)).toFixed(1)}" r="8" fill="#fff"/>`).join(''), '@keyframes ld{0%{opacity:1}100%{opacity:.15}}.ld{animation:ld 1s linear infinite}'],
  ];
  const EMOJI = '😀 улыбка,😂 смех,😊 радость,😍 восторг,😇 ангел,🤗 обнимаю,🤔 думаю,😮 удивление,😢 слёзы,😴 сон,🥳 праздник,😎 круто,🙏 молитва,🙌 хвала,👏 аплодисменты,👍 хорошо,👎 плохо,👋 привет,🤝 рукопожатие,✌️ мир,💪 сила,👂 слушай,👀 смотри,👶 малыш,👨‍👩‍👧‍👦 семья,👑 корона царь,❤️ сердце,💙 синее сердце,💔 разбитое сердце,🔥 огонь,✨ блеск,⭐ звезда,🌟 сияние,⚡ молния,💡 идея,🎉 праздник,🎁 подарок,🎂 торт день рождения,🎈 шарик,🎵 нота,🎶 музыка,🎤 микрофон,🎸 гитара,🎹 клавиши,🥁 барабан,🎺 труба,📖 книга библия,✝️ крест,⛪ церковь,🕊️ голубь,🕯️ свеча,🔔 колокол,🐑 овца,🦁 лев,🐟 рыба,🍞 хлеб,🍇 виноград,🍷 чаша,🌾 колос,🌱 росток,🌳 дерево,🌸 цветок,🌹 роза,☀️ солнце,🌙 луна,🌈 радуга,☁️ облако,🌧️ дождь,❄️ снежинка,🌊 волна,⛰️ гора,🌍 земля,🏠 дом,🚪 дверь,🔑 ключ,⚓ якорь,🛡️ щит,⚔️ меч,⏰ будильник,⏳ песочные часы,📅 календарь,📍 место,📱 телефон,📷 фото,🎬 кино,📢 объявление,💬 сообщение,❓ вопрос,❗ важно,✅ готово,❌ нет,➡️ вправо,⬇️ вниз,☕ кофе,🍕 пицца,🏆 кубок,⚽ мяч,🚗 машина,✈️ самолёт,🎄 ёлка'
    .split(',').map((x) => { const i = x.indexOf(' '); return [x.slice(0, i), x.slice(i + 1)]; });
  const emojiUrl = (e) => url(svg(`<text x="50" y="54" font-size="78" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif">${e}</text>`));

  /* ----- Иконки: знак из iconlib.js одним цветом или на плитке ----- */
  const BY = new Map(IconLib.GROUPS.flatMap(([, color, l]) => l.map(([id, name, glyph]) => [id, { id, name, glyph, color }])));
  function iconSvg(o) {
    const x = BY.get(o.g);
    if (!x) return '';
    if (o.k === 'tile') return IconLib.svg(o.g + ':' + (o.c || x.color)).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" ');
    // Одним цветом: белое в знаке — краска, тёмные линии поверх — просветы (маска по яркости)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="3 3 18 18" width="1000" height="1000"><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">${x.glyph.replace(/\{d\}/g, '#000')}</mask><rect width="24" height="24" fill="${o.c || '#ffffff'}" mask="url(#m)"/></svg>`;
  }

  /* ----- Вставка на слайд ----- */
  const size = (w, h, max = 36) => { const k = Math.min(max / (h / 10.8), (max * 1.4) / (w / 19.2)); return { w: r1((w / 19.2) * k), h: r1((h / 10.8) * k) }; }; // пропорции картинки, не выше max % экрана
  function natural(src) { return new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth || 300, i.naturalHeight || 300]); i.onerror = () => ok([300, 300]); i.src = src; }); }
  function videoSize(src) { return new Promise((ok) => { const v = document.createElement('video'); const end = () => { ok([v.videoWidth || 1600, v.videoHeight || 900]); v.removeAttribute('src'); v.load(); }; v.onloadedmetadata = end; v.onerror = () => ok([1600, 900]); v.muted = true; v.preload = 'metadata'; v.src = src; }); }
  // f: { url, path, name, type?, shot?, ico? } → объект шаблона; картинка — целиком, своих пропорций
  async function make(f, max) {
    if (f.type === 'html') return Themes.obj('html', { name: f.name || 'HTML', url: f.url, path: f.path || '', shot: f.shot || null, w: 60, h: 60 });
    if (f.type === 'video') { const [w, h] = await videoSize(f.url); return Themes.obj('video', { name: f.name, url: f.url, path: f.path || '', fit: 'contain', ...size(w, h, max) }); } // «гифки» из Telegram — короткие видео
    const [w, h] = await natural(f.url);
    return Themes.obj('image', { name: f.name || 'Картинка', url: f.url, path: f.path || '', fit: 'contain', ...size(w, h, max), ...(f.ico ? { ico: f.ico } : {}) });
  }
  async function add(list, max) {
    if (teRO()) { flashStatus('Стандартную тему менять нельзя — сделайте свою копию'); return; }
    const objs = [];
    for (const f of list) objs.push(await make(f, max));
    if (!objs.length || !teTpl()) return;
    objs.forEach((o, i) => { o.x = r1(50 - o.w / 2 + i * 3); o.y = r1(50 - o.h / 2 + i * 3); });
    teInsert(objs, false);
  }

  /* ----- Мои файлы: что добавляли — под рукой (lib.stickers, до 200) ----- */
  const mine = () => (Array.isArray(lib.stickers) ? lib.stickers : []);
  function remember(list) {
    const keep = list.map(({ url: u, path, name, type, shot }) => ({ url: u, path, name, type, ...(shot ? { shot } : {}) }));
    const has = new Set(keep.map((f) => f.path || f.url));
    lib.stickers = [...keep, ...mine().filter((f) => !has.has(f.path || f.url))].slice(0, 200);
    saveLib();
  }
  async function pickFiles() {
    const list = await window.api.pickFile({ kinds: ['image', 'html'], multi: true, title: 'Картинки, GIF, SVG и HTML на слайд' });
    if (!list.length) return;
    remember(list);
    close();
    await add(list);
  }

  // Код HTML или SVG текстом (из буфера или окна «Вставить код») → то, что понимает add()
  const isCode = (t) => /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)?<(svg|!doctype|html|div|section|canvas|style|script|iframe|body|main|article|table)[\s>]/i.test(t) && /<\/\w+>\s*$/.test(t);
  async function fromCode(code, name) {
    const t = String(code || '').trim();
    const s = t.replace(/^<\?xml[^>]*>\s*|^<!doctype svg[^>]*>\s*/gi, '');
    // SVG — картинкой: она легче, и цвет, размер, рамка — как у картинок. Со скриптом внутри — страницей, иначе не оживёт
    if (/^<svg[\s>]/i.test(s) && !/<script/i.test(s)) {
      const full = /^<svg[^>]*xmlns=/i.test(s) ? s : s.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
      return { url: url(full), path: '', name: name || 'SVG', type: 'image' };
    }
    return window.api.htmlSave({ code: t, name: name || 'HTML', w: 1152, h: 648 });
  }
  function codeDlg() {
    close();
    const d = $('codeDlg');
    $('codeText').value = '';
    d.returnValue = '';
    d.showModal();
    $('codeText').focus();
  }
  $('codeOk').addEventListener('click', async () => {
    const t = $('codeText').value;
    if (!t.trim()) { $('codeText').focus(); return; }
    $('codeDlg').close();
    const f = await fromCode(t);
    if (!f) { showNotice('Не получилось сохранить код', true); return; }
    remember([f]);
    await add([f]);
  });
  // Ctrl+V в редакторе: код или картинка из буфера; true — вставили (themeeditor.js: tePaste)
  async function paste(clip) {
    if (clip.file) { remember([clip.file]); await add([clip.file], 60); return true; }
    if (!isCode(clip.text || '')) return false;
    const f = await fromCode(clip.text);
    if (!f) return false;
    remember([f]);
    await add([f]);
    return true;
  }

  /* ----- Окно у кнопки ----- */
  let drag = null; // что тянут из окна: { f, max }
  let pop = null, tabNow = 'st', flat = '#ffffff', tile = '', kind = 'flat';
  function close() { if (!pop) return; document.removeEventListener('pointerdown', pop.away, true); document.removeEventListener('keydown', pop.key, true); pop.el.remove(); pop = null; }
  function open(anchor) {
    if (pop) { close(); return; }
    if (teRO()) { flashStatus('Стандартную тему менять нельзя — сделайте свою копию'); return; }
    const box = teEl('div', 'ui-pop sk-pop');
    const head = teEl('div', 'sk-head');
    const seg = teEl('span', 'te-seg');
    const q = Object.assign(document.createElement('input'), { type: 'search', placeholder: 'Поиск' });
    const opts = teEl('div', 'sk-opts');
    const body = teEl('div', 'sk-body');
    const foot = teEl('div', 'sk-foot');
    const fb = teEl('button', null, 'Добавить файлы…');
    fb.title = 'PNG, JPG, GIF, SVG, WEBP, HTML — можно несколько сразу; или бросьте их прямо на слайд';
    fb.addEventListener('click', pickFiles);
    const cb = teEl('button', null, 'Вставить код…');
    cb.title = 'Код HTML или SVG текстом';
    cb.addEventListener('click', codeDlg);
    foot.append(fb, cb);
    for (const [k, t] of [['st', 'Стикеры'], ['ic', 'Иконки'], ['em', 'Эмодзи'], ['my', 'Мои файлы']]) {
      const b = teEl('button', null, t);
      b.dataset.k = k;
      b.addEventListener('click', () => { tabNow = k; draw(); q.focus(); });
      seg.append(b);
    }
    head.append(seg, q);
    box.append(head, opts, body, foot);
    const grid = (title, list) => { // list: [{ title, src, f — что вставить, max — высота, %, del }]
      if (!list.length) return;
      if (title) body.append(teEl('div', 'il-cat', title));
      const g = teEl('div', 'sk-grid');
      for (const x of list) {
        const b = teEl('button');
        b.title = x.title;
        const im = x.f.type === 'video' ? Object.assign(document.createElement('video'), { src: x.src, muted: true, loop: true, autoplay: true, playsInline: true })
          : Object.assign(document.createElement('img'), { src: x.src || 'data:,', alt: '', draggable: false });
        im.addEventListener('error', () => im.replaceWith(Icons.el(x.icon || 'image'))); // файла больше нет или у страницы нет снимка
        b.append(im);
        b.addEventListener('click', () => { close(); add([x.f], x.max); });
        b.draggable = true;
        b.addEventListener('dragstart', (e) => {
          drag = { f: x.f, max: x.max };
          e.dataTransfer.setData('application/x-cp-sticker', '1');
          e.dataTransfer.effectAllowed = 'copy';
          const pic = b.firstElementChild;
          if (pic) e.dataTransfer.setDragImage(pic, pic.clientWidth / 2, pic.clientHeight / 2);
          setTimeout(() => box.classList.add('away')); // окно не загораживает слайд
        });
        b.addEventListener('dragend', () => { drag = null; box.classList.remove('away'); });
        if (x.del) b.addEventListener('contextmenu', (e) => { e.preventDefault(); showMenu(e, [{ label: 'Убрать из списка', fn: x.del }]); });
        g.append(b);
      }
      body.append(g);
    };
    function draw() {
      const s = q.value.trim().toLowerCase();
      const hit = (...t) => !s || t.some((x) => String(x).toLowerCase().includes(s) || I18n.t(String(x)).toLowerCase().includes(s));
      seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === tabNow)));
      body.replaceChildren();
      body.classList.toggle('sm', tabNow === 'ic' || tabNow === 'em');
      opts.replaceChildren();
      opts.hidden = tabNow !== 'ic';
      if (tabNow === 'st') grid('', LIST.filter((x) => hit(x[1], x[2])).map(([, name, , m, css]) => { const src = url(svg(m, css)); return { title: name, src, f: { url: src, name } }; }));
      if (tabNow === 'em') grid('', EMOJI.filter((x) => hit(x[0], x[1])).map(([e, name]) => { const src = emojiUrl(e); return { title: name, src, f: { url: src, name: 'Эмодзи ' + e }, max: 25 }; }));
      if (tabNow === 'ic') {
        const sg = teEl('span', 'te-seg');
        for (const [k, t] of [['flat', 'Знак'], ['tile', 'На плитке']]) { const b = teEl('button', null, t); b.setAttribute('aria-pressed', String(kind === k)); b.addEventListener('click', () => { kind = k; draw(); }); sg.append(b); }
        opts.append(sg);
        if (kind === 'flat') {
          for (const c of ['#ffffff', '#000000', '#ffd166', '#ef476f', '#06d6a0', '#4cc9f0', '#7b61ff']) { const b = teEl('button', 'sk-dot' + (flat === c ? ' on' : '')); b.style.background = c; b.title = c; b.addEventListener('click', () => { flat = c; draw(); }); opts.append(b); }
          opts.append(ColorPicker.field(flat, null, (v) => { flat = v; }, { onClose: () => { if (pop) draw(); } }));
        } else for (const [c, [a, b2, name]] of [['', ['#888', '#444', 'Свой у каждого']], ...Object.entries(IconLib.COLORS)]) { const b = teEl('button', 'sk-dot' + (tile === c ? ' on' : '')); b.style.background = c ? `linear-gradient(${a}, ${b2})` : 'conic-gradient(#ef476f, #ffd166, #06d6a0, #118ab2, #ef476f)'; b.title = name; b.addEventListener('click', () => { tile = c; draw(); }); opts.append(b); }
        const dark = kind === 'flat' && lum(flat) < 60; // чёрные знаки — на светлой подложке, иначе их не видно в окне
        body.classList.toggle('lt', dark);
        for (const [title, , l] of IconLib.GROUPS) grid(title, l.filter((x) => hit(x[1], title)).map(([g, name]) => { const ico = { g, k: kind, c: kind === 'flat' ? flat : tile }; const src = url(iconSvg(ico)); return { title: name, src, f: { url: src, name, ico }, max: 25 }; }));
      } else body.classList.remove('lt');
      if (tabNow === 'my') grid('', mine().filter((f) => hit(f.name)).map((f) => ({ title: f.name, src: f.type === 'html' ? (f.shot && f.shot.url) || '' : f.url, icon: f.type === 'html' ? 'web' : f.type === 'video' ? 'video' : 'image', f, del: () => { lib.stickers = mine().filter((x) => x !== f); saveLib(); if (pop) draw(); } })));
      if (!body.childElementCount) body.append(teEl('div', 'il-none', s ? 'Ничего не нашлось' : 'Перетащите сюда картинку или гифку из браузера, Telegram или с компьютера.'));
    }
    q.addEventListener('input', draw);
    // Из браузера, Telegram или Проводника — прямо в окно: появится в «Моих файлах»
    box.addEventListener('dragover', (e) => { if (!WebDrop.has(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; box.classList.add('drop'); });
    box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) box.classList.remove('drop'); });
    box.addEventListener('drop', async (e) => {
      if (!WebDrop.has(e)) return;
      e.preventDefault();
      e.stopPropagation();
      box.classList.remove('drop');
      const list = [];
      for (const f of await WebDrop.files(e)) { const x = f.type === 'html' ? await window.api.htmlFile(f.path) : ['image', 'video'].includes(f.type) ? f : null; if (x) list.push(x); }
      if (!list.length) return;
      remember(list);
      tabNow = 'my';
      q.value = '';
      if (pop) draw();
    });
    document.body.append(box);
    draw();
    const r = anchor.getBoundingClientRect();
    box.style.left = Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, r.left)) + 'px';
    box.style.top = r.bottom + 6 + 'px';
    box.style.maxHeight = Math.max(240, innerHeight - r.bottom - 18) + 'px';
    const away = (e) => { if (!box.contains(e.target) && !anchor.contains(e.target) && !(e.target.closest && e.target.closest('.ctx-menu, dialog, .cpk'))) close(); };
    const key = (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { e.stopPropagation(); close(); } };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    pop = { el: box, away, key };
    q.focus();
  }
  const lum = (c) => { const m = /^#(..)(..)(..)$/.exec(c) || [0, 'ff', 'ff', 'ff']; return parseInt(m[1], 16) * 0.3 + parseInt(m[2], 16) * 0.59 + parseInt(m[3], 16) * 0.11; };

  /* ----- Справа в редакторе ----- */
  function insp(fs, o) {
    const U = teUi;
    if (o.kind === 'html') {
      const b = U.sec(fs, 'HTML', true);
      U.row(b, 'Файл', teEl('span', 'te-hint', o.name || 'файл'), U.file(['html'], 'Заменить файл', (f) => Object.assign(o, { url: f.url, path: f.path, name: f.name, shot: f.shot })));
      const z = U.range(o, 'zoom', 1, { min: 25, max: 400, step: 5, k: 100, unit: '%' });
      z.addEventListener('change', () => shot(o.id));
      U.row(b, 'Масштаб', z);
      U.btns(b, [['Обновить снимок', () => shot(o.id), 'Снимок показывается в миниатюрах, на планшете и в PowerPoint']]);
      U.hint(b, 'На экранах идёт сама страница: анимации и скрипты работают. Нажимать на неё нельзя. Если странице нужен интернет, он нужен и этому компьютеру.');
      return;
    }
    const b = U.sec(fs, 'Иконка', true);
    const set = (kv) => teEdit(() => { Object.assign(o.ico, kv); o.url = url(iconSvg(o.ico)); }, { insp: 'k' in kv });
    const seg = teEl('span', 'te-seg');
    for (const [k, t] of [['flat', 'Знак'], ['tile', 'На плитке']]) { const x = teEl('button', null, t); x.setAttribute('aria-pressed', String(o.ico.k === k)); x.addEventListener('click', () => set({ k, c: k === 'flat' ? '#ffffff' : '' })); seg.append(x); }
    U.row(b, 'Вид', seg);
    if (o.ico.k === 'flat') U.row(b, 'Цвет', ColorPicker.field(o.ico.c || '#ffffff', null, (v) => set({ c: v })));
    else {
      const s = document.createElement('select');
      for (const [v, n] of [['', 'Свой у знака'], ...Object.entries(IconLib.COLORS).map(([k, c]) => [k, c[2]])]) s.append(Object.assign(document.createElement('option'), { value: v, textContent: n }));
      s.value = o.ico.c || '';
      s.addEventListener('change', () => set({ c: s.value }));
      U.row(b, 'Цвет', s);
    }
  }
  // Размер или масштаб изменились — снять страницу заново
  async function shot(id) {
    const o = teObj(id);
    if (!o || o.kind !== 'html' || !o.path) return;
    const s = await window.api.htmlShot({ path: o.path, ...Scene.htmlPx(o) });
    const now = teObj(id);
    if (s && now && (!now.shot || now.shot.url !== s.url)) teEdit(() => { now.shot = s; }, { list: false });
  }
  return { dragged: () => drag, open, close, insp, paste, add, make, remember, shot, fromCode, LIST, EMOJI, iconSvg };
})();
