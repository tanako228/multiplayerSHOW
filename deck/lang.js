/* Надписи пульта кнопок: русская строка → [English, Eesti]. Названия команд и страниц приходят от программы уже переведёнными. */
const DL = {
  'Пульт кнопок': ['Button deck', 'Nupupult'],
  'Откройте пульт по QR-коду': ['Open the deck with the QR code', 'Avage pult QR-koodiga'],
  'В программе: Настройки → Внешние устройства → «Пульт кнопок». Или введите ключ оттуда.': ['In the program: Settings → External devices → “Button deck”. Or enter the key from there.', 'Programmis: Seaded → Välisseadmed → „Nupupult“. Või sisestage sealt võti.'],
  'Ключ': ['Key', 'Võti'], 'Подключиться': ['Connect', 'Ühenda'],
  'Нет связи с программой — подключаемся…': ['No connection to the program — connecting…', 'Programmiga pole ühendust — ühendame…'],
  'Программа не отвечает. Проверьте, что она запущена и планшет в той же сети Wi-Fi.': ['The program does not respond. Check that it is running and the tablet is on the same Wi-Fi.', 'Programm ei vasta. Kontrollige, et see töötab ja tahvel on samas Wi-Fi-s.'],
  'Править кнопки': ['Edit buttons', 'Muuda nuppe'], 'Готово': ['Done', 'Valmis'], 'Во весь экран': ['Full screen', 'Täisekraan'],
  'Коснитесь кнопки, чтобы настроить. Перетащите — чтобы переставить.': ['Tap a button to set it up. Drag to move it.', 'Puudutage nuppu seadistamiseks. Lohistage teisaldamiseks.'],
  'Эти кнопки пульт делает сам — по спискам программы.': ['The deck makes these buttons itself, from the program’s lists.', 'Need nupud teeb pult ise programmi loenditest.'],
  'Страница…': ['Page…', 'Leht…'], '＋ Страница': ['＋ Page', '＋ Leht'], 'Новая страница': ['New page', 'Uus leht'],
  'Здесь пока пусто': ['Nothing here yet', 'Siin pole veel midagi'],
  'Кнопка': ['Button', 'Nupp'], 'Открыть страницу': ['Open page', 'Ava leht'], 'Громкость': ['Volume', 'Helitugevus'], 'Картинка зала': ['Hall picture', 'Saali pilt'], 'Сейчас на экране': ['On screen now', 'Praegu ekraanil'],
  'Нажатие': ['Tap', 'Vajutus'], 'Удержание': ['Hold', 'Hoidmine'],
  'Команды выполняются по очереди. Удержание — другая команда той же кнопки, если держать полсекунды.': ['Commands run in order. Hold is another command on the same button when held for half a second.', 'Käsud täidetakse järjest. Hoidmine on sama nupu teine käsk, kui hoida pool sekundit.'],
  '＋ Команда': ['＋ Command', '＋ Käsk'], 'Команда': ['Command', 'Käsk'], 'Убрать': ['Remove', 'Eemalda'], 'Выше': ['Move up', 'Üles'],
  'Подождать перед следующей, с': ['Wait before the next one, s', 'Oota enne järgmist, s'],
  'Найти функцию': ['Find a function', 'Leia funktsioon'], 'Ничего не нашлось': ['Nothing found', 'Midagi ei leitud'], 'Назад': ['Back', 'Tagasi'],
  'Надпись': ['Label', 'Silt'], 'Значок': ['Icon', 'Ikoon'], 'Цвет': ['Colour', 'Värv'], 'Сам': ['Auto', 'Auto'], 'Без цвета': ['No colour', 'Värvita'], 'Найти значок': ['Find an icon', 'Leia ikoon'],
  'Какая страница': ['Which page', 'Milline leht'], 'Чья громкость': ['Whose volume', 'Mille helitugevus'], 'Музыка': ['Music', 'Muusika'], 'Видео': ['Video', 'Video'],
  'Попробовать': ['Try it', 'Proovi'], 'Сохранить': ['Save', 'Salvesta'], 'Очистить место': ['Clear the slot', 'Tühjenda koht'], 'Копировать': ['Copy', 'Kopeeri'], 'Вставить': ['Paste', 'Kleebi'], 'Кнопка скопирована': ['Button copied', 'Nupp kopeeritud'],
  'Закрыть': ['Close', 'Sulge'], 'Название': ['Name', 'Nimi'], 'Столбцов': ['Columns', 'Veerge'], 'Рядов': ['Rows', 'Ridu'],
  'Что на странице': ['What is on the page', 'Mis lehel on'], 'Свои кнопки': ['My own buttons', 'Oma nupud'], 'Все макросы — сами': ['All macros, automatically', 'Kõik makrod automaatselt'], 'Все таймеры — сами': ['All timers, automatically', 'Kõik taimerid automaatselt'], 'Все плашки — сами': ['All lower thirds, automatically', 'Kõik alaribad automaatselt'],
  'Левее': ['Move left', 'Vasakule'], 'Правее': ['Move right', 'Paremale'], 'Удалить страницу': ['Delete page', 'Kustuta leht'], 'Точно удалить?': ['Really delete?', 'Kas kustutada?'],
  'Выбрать…': ['Choose…', 'Vali…'], 'Поиск по названию': ['Search by name', 'Otsi nime järgi'], 'Экран пуст': ['Screen is empty', 'Ekraan on tühi'], 'Выберите команду': ['Choose a command', 'Valige käsk'], 'Зал': ['Hall', 'Saal'],
};
let dLang = 'ru';
const t = (s) => { const x = DL[s]; return dLang === 'ru' || !x ? s : x[dLang === 'et' ? 1 : 0]; };
