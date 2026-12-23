/* Окно настроек клавиши multiplayerSHOW в программе Stream Deck.
   Своё, без sdpi-components: связь с программой Stream Deck — её WebSocket (connectElgatoStreamDeckSocket).
   Списки (макросы, таймеры, плашки, слои) присылает плагин — он знает их от программы. */
'use strict'

const PLUGIN = 'com.multiplayershow.streamdeck'
const L = { en: 0, ru: 1, et: 2 }
const S = {
	what: ['Action', 'Действие', 'Toiming'],
	op: ['Action', 'Действие', 'Toiming'],
	n: ['Slide no.', 'Номер слайда', 'Slaidi nr'],
	next: ['Next slide', 'Следующий слайд', 'Järgmine slaid'],
	prev: ['Previous slide', 'Предыдущий слайд', 'Eelmine slaid'],
	itemNext: ['Next playlist item', 'Следующий пункт', 'Järgmine punkt'],
	itemPrev: ['Previous playlist item', 'Предыдущий пункт', 'Eelmine punkt'],
	goto: ['Go to slide…', 'Слайд с номером…', 'Mine slaidile…'],
	press: ['On press', 'По нажатию', 'Vajutades'],
	nothing: ['Nothing', 'Ничего', 'Mitte midagi'],
	freeze: ['Freeze', 'Стоп-кадр', 'Stoppkaader'],
	hall: ['Output “Hall”', 'Вывод «Зал»', 'Väljund „Saal“'],
	stage: ['Output “Stage”', 'Вывод «Сцена»', 'Väljund „Lava“'],
	mode: ['Mode', 'Режим', 'Režiim'],
	toggle: ['Toggle', 'Переключить', 'Lülita'],
	on: ['Turn on', 'Включить', 'Lülita sisse'],
	off: ['Turn off', 'Выключить', 'Lülita välja'],
	clearAll: ['Everything', 'Всё', 'Kõik'],
	clearPres: ['Text (presentations)', 'Текст (презентации)', 'Tekst (esitlused)'],
	clearMedia: ['Photo and video', 'Фото и видео', 'Foto ja video'],
	clearOverlay: ['Overlays', 'Наложения', 'Ülekatted'],
	clearLower: ['Lower thirds', 'Плашки', 'Ribad'],
	clearSource: ['Sources (camera, screen)', 'Источники (камера, экран)', 'Allikad (kaamera, ekraan)'],
	layer: ['Layer', 'Слой', 'Kiht'],
	macro: ['Macro', 'Макрос', 'Makro'],
	timer: ['Timer', 'Таймер', 'Taimer'],
	start: ['Start', 'Пуск', 'Käivita'],
	stop: ['Stop', 'Стоп', 'Peata'],
	reset: ['Reset', 'Обнулить', 'Nulli'],
	restart: ['Reset and start', 'Обнулить и пустить', 'Nulli ja käivita'],
	startPause: ['Start / pause', 'Пуск / пауза', 'Käivita / paus'],
	pick: ['— choose —', '— выберите —', '— vali —'],
	verseNext: ['Next verse', 'Следующий стих', 'Järgmine salm'],
	versePrev: ['Previous verse', 'Предыдущий стих', 'Eelmine salm'],
	ref: ['Show passage…', 'Показать место…', 'Näita kohta…'],
	refText: ['Passage', 'Место Писания', 'Kirjakoht'],
	refHint: ['For example: John 3:16', 'Например: Ин 3:16', 'Näiteks: Jh 3:16'],
	which: ['Player', 'Проигрыватель', 'Mängija'],
	music: ['Music', 'Музыка', 'Muusika'],
	video: ['Video on screen', 'Видео на экране', 'Video ekraanil'],
	play: ['Play / pause', 'Играть / пауза', 'Esita / paus'],
	songNext: ['Next song', 'Следующая песня', 'Järgmine lugu'],
	songPrev: ['Previous song', 'Предыдущая песня', 'Eelmine lugu'],
	up: ['Louder (+10)', 'Громче (+10)', 'Valjem (+10)'],
	down: ['Quieter (−10)', 'Тише (−10)', 'Vaiksem (−10)'],
	mute: ['Mute on / off', 'Без звука вкл. / выкл.', 'Hääletu sisse / välja'],
	text: ['Text', 'Текст', 'Tekst'],
	msgHint: ['Empty — the key removes the message from the stage', 'Пусто — клавиша убирает сообщение со сцены', 'Tühi — klahv eemaldab teate lavalt'],
	plate: ['Lower third', 'Плашка', 'Riba'],
	plateNone: ['— hide lower third —', '— убрать плашку —', '— peida riba —'],
	name: ['Name', 'Название', 'Nimi'],
	nameHint: ['Song or presentation; the beginning of the name is enough', 'Песня или презентация; хватит начала названия', 'Laul või esitlus; piisab nime algusest'],
	slide: ['From slide', 'Со слайда', 'Slaidilt'],
	fn: ['Function', 'Функция', 'Funktsioon'],
	fnOffline: ['The list of functions comes from the program — start multiplayerSHOW', 'Список функций даёт программа — запустите multiplayerSHOW', 'Funktsioonide loendi annab programm — käivitage multiplayerSHOW'],
	fnItem: ['Name of the song or presentation', 'Название песни или презентации', 'Laulu või esitluse nimi'],
	fnFile: ['File name from the media pool', 'Имя файла из медиапула', 'Faili nimi meediakogust'],
	cmd: ['Command', 'Команда', 'Käsk'],
	params: ['Parameters', 'Параметры', 'Parameetrid'],
	label: ['Key label', 'Надпись', 'Silt'],
	cmdHint: ['Commands are listed in multiplayerSHOW: Settings → External devices. Parameters: name=value&…', 'Команды — в multiplayerSHOW: Настройки → Внешние устройства. Параметры: имя=значение&…', 'Käsud on multiplayerSHOW-s: Seaded → Välisseadmed. Parameetrid: nimi=väärtus&…'],
	previewHint: ['The key shows what the hall sees, once a second', 'Клавиша показывает то, что видит зал, раз в секунду', 'Klahv näitab, mida saal näeb, kord sekundis'],
	nowHint: ['The key shows what is on screen. Press — next slide', 'Клавиша показывает, что сейчас на экране. Нажатие — следующий слайд', 'Klahv näitab, mis on ekraanil. Vajutus — järgmine slaid'],
	empty: ['(the program has none yet)', '(в программе пока нет)', '(programmis veel pole)'],
	missing: ['(not found in the program)', '(нет в программе)', '(programmis puudub)'],
	conn: ['Connection to multiplayerSHOW', 'Связь с multiplayerSHOW', 'Ühendus multiplayerSHOW-ga'],
	host: ['Computer', 'Компьютер', 'Arvuti'],
	port: ['Port', 'Порт', 'Port'],
	key: ['Key', 'Ключ', 'Võti'],
	lang: ['Key language', 'Язык клавиш', 'Klahvide keel'],
	auto: ['As in Stream Deck', 'Как в Stream Deck', 'Nagu Stream Deckis'],
	retry: ['Connect again', 'Подключиться снова', 'Ühenda uuesti'],
	connHint: ['Empty key — the plugin finds multiplayerSHOW on this computer by itself. For another computer: its address, port and key from Settings → External devices.', 'Пустой ключ — плагин сам найдёт multiplayerSHOW на этом компьютере. Для другого компьютера: его адрес, порт и ключ из «Настройки → Внешние устройства».', 'Tühi võti — plugin leiab multiplayerSHOW selles arvutis ise. Teise arvuti jaoks: selle aadress, port ja võti menüüst Seaded → Välisseadmed.'],
	ok: ['Connected to multiplayerSHOW', 'Есть связь с multiplayerSHOW', 'Ühendatud multiplayerSHOW-ga'],
	wait: ['Connecting…', 'Подключение…', 'Ühendamine…'],
	noApp: ['multiplayerSHOW not found. Start it and turn on Settings → External devices', 'multiplayerSHOW не найдена. Запустите её и включите «Настройки → Внешние устройства»', 'multiplayerSHOW-d ei leitud. Käivitage see ja lülitage sisse Seaded → Välisseadmed'],
	badKey: ['Wrong key — copy it from Settings → External devices', 'Неверный ключ — скопируйте его в «Настройки → Внешние устройства»', 'Vale võti — kopeerige see menüüst Seaded → Välisseadmed'],
	offApp: ['Control from devices is turned off in multiplayerSHOW', 'Управление с устройств выключено в multiplayerSHOW', 'Seadmetest juhtimine on multiplayerSHOW-s välja lülitatud'],
	lanOff: ['multiplayerSHOW does not accept other computers: Settings → External devices → “From other devices on the network”', 'multiplayerSHOW не принимает другие компьютеры: «Настройки → Внешние устройства → С других устройств в сети»', 'multiplayerSHOW ei võta vastu teisi arvuteid: Seaded → Välisseadmed → „Teistest seadmetest võrgus“'],
}

let ws = null
let reg = { uuid: '', action: '', id: '' }
let settings = {}
let glob = {}
let info = { online: false, status: { s: 'connecting' }, lists: { macros: [], timers: [], plates: [], layers: [] } }
let wasOnline = false
let lang = 'en'
const tr = (k) => (S[k] ? S[k][L[lang] ?? 0] : k)
const $ = (id) => document.getElementById(id)

function send(event, payload) {
	if (!ws || ws.readyState !== 1) return
	const m = { event, context: reg.uuid }
	if (event === 'setSettings' || event === 'sendToPlugin') m.action = reg.action
	if (payload !== undefined) m.payload = payload
	ws.send(JSON.stringify(m))
}

/* ----- Поля по действиям ----- */

const opt = (v, k) => ({ v, t: tr(k) })
const listOpts = (list, cur, emptyKey, curName) => {
	const o = [{ v: '', t: tr(emptyKey || 'pick') }]
	if (!(list || []).length && !emptyKey) o[0].t += ' ' + tr('empty')
	for (const x of list || []) o.push({ v: x.id, t: x.name || x.id })
	if (cur && !(list || []).some((x) => x.id === cur)) o.push({ v: cur, t: `${curName || cur} ${tr('missing')}` })
	return o
}

const FIELDS = {
	slide: () => [
		{ k: 'op', l: 'what', type: 'select', opts: [opt('next', 'next'), opt('prev', 'prev'), opt('item.next', 'itemNext'), opt('item.prev', 'itemPrev'), opt('goto', 'goto')] },
		{ k: 'n', l: 'n', type: 'number', show: (s) => s.op === 'goto', def: 1 },
	],
	now: () => [{ hint: 'nowHint' }],
	preview: () => [{ k: 'press', l: 'press', type: 'select', opts: [opt('', 'nothing'), opt('next', 'next'), opt('freeze', 'freeze')] }, { hint: 'previewHint' }],
	clear: () => [
		{
			k: 'what', l: 'what', type: 'select',
			opts: [opt('all', 'clearAll'), opt('pres', 'clearPres'), opt('media', 'clearMedia'), opt('overlay', 'clearOverlay'), opt('lower', 'clearLower'), opt('source', 'clearSource'),
				...(info.lists.layers || []).map((y) => ({ v: y.id, t: `${tr('layer')}: ${y.name}` }))],
		},
	],
	toggle: () => [
		{ k: 'what', l: 'what', type: 'select', opts: [opt('freeze', 'freeze'), opt('hall', 'hall'), opt('stage', 'stage')] },
		{ k: 'mode', l: 'mode', type: 'select', opts: [opt('toggle', 'toggle'), opt('1', 'on'), opt('0', 'off')] },
	],
	macro: () => [{ k: 'macro', l: 'macro', type: 'select', name: 'macroName', opts: listOpts(info.lists.macros, settings.macro, '', settings.macroName) }],
	timer: () => [
		{ k: 'timer', l: 'timer', type: 'select', name: 'timerName', opts: listOpts(info.lists.timers, settings.timer, '', settings.timerName) },
		{ k: 'op', l: 'press', type: 'select', opts: [opt('toggle', 'startPause'), opt('start', 'start'), opt('stop', 'stop'), opt('reset', 'reset'), opt('restart', 'restart')] },
	],
	bible: () => [
		{ k: 'op', l: 'what', type: 'select', opts: [opt('next', 'verseNext'), opt('prev', 'versePrev'), opt('ref', 'ref')] },
		{ k: 'text', l: 'refText', type: 'text', show: (s) => s.op === 'ref', ph: 'refHint' },
	],
	media: () => [
		{ k: 'which', l: 'which', type: 'select', opts: [opt('music', 'music'), opt('video', 'video')] },
		{
			k: 'op', l: 'what', type: 'select',
			opts: (s) => [opt('play', 'play'), opt('stop', 'stop'), ...(s.which === 'video' ? [] : [opt('next', 'songNext'), opt('prev', 'songPrev')]), opt('up', 'up'), opt('down', 'down'), opt('mute', 'mute')],
		},
	],
	message: () => [{ k: 'text', l: 'text', type: 'text' }, { hint: 'msgHint' }],
	plate: () => [{ k: 'plate', l: 'plate', type: 'select', name: 'plateName', opts: listOpts(info.lists.plates, settings.plate, 'plateNone', settings.plateName) }],
	show: () => [{ k: 'name', l: 'name', type: 'text' }, { k: 'slide', l: 'slide', type: 'number', def: 1 }, { hint: 'nameHint' }],
	function: () => (info.online ? [{ custom: paintFunction }] : [{ hint: 'fnOffline' }]),
	command: () => [{ k: 'a', l: 'cmd', type: 'text', ph: 'undo' }, { k: 'p', l: 'params', type: 'text', ph: 'name=…' }, { k: 'label', l: 'label', type: 'text' }, { hint: 'cmdHint' }],
}

function save() {
	send('setSettings', settings)
}

/* «Program function»: список всех функций и поля выбранной — от программы (cmdcat.js) */
let cat = null
let form = null
const ask = (type, id, x) => send('sendToPlugin', { type, id, x })
function rowOf(box, name, el) {
	const row = document.createElement('div')
	row.className = 'row'
	const lab = document.createElement('label')
	lab.textContent = name
	lab.title = name
	row.append(lab, el)
	box.appendChild(row)
}
function paintFunction(box) {
	if (!cat) { ask('cat'); return }
	const sel = document.createElement('select')
	sel.dataset.k = 'fn'
	sel.append(new Option(tr('pick'), ''))
	for (const g of cat) {
		const o = document.createElement('optgroup')
		o.label = g.name
		o.append(...g.list.map((c) => new Option(c.name, c.id)))
		sel.append(o)
	}
	sel.value = settings.fn || ''
	sel.onchange = () => { settings.fn = sel.value; settings.x = {}; settings.auto = ''; form = null; save(); paintFields() }
	rowOf(box, tr('fn'), sel)
	if (!settings.fn) return
	if (!form || form.id !== settings.fn) { ask('form', settings.fn, settings.x || {}); return }
	for (const p of form.params) {
		let el
		if (p.t === 'select') {
			el = document.createElement('select')
			el.append(...p.opts.map(([v, n]) => new Option(n, v)))
			el.value = p.v
		} else {
			el = document.createElement('input')
			el.type = p.t === 'num' ? 'number' : p.t === 'check' ? 'checkbox' : 'text'
			if (p.t === 'check') el.checked = !!p.v
			else el.value = p.text || p.v
			if (p.t === 'item' || p.t === 'file') el.placeholder = tr(p.t === 'item' ? 'fnItem' : 'fnFile')
		}
		el.dataset.k = 'x_' + p.id
		el.onchange = () => {
			settings.x = { ...(settings.x || {}), [p.id]: p.t === 'check' ? el.checked : el.value }
			save()
			ask('form', settings.fn, settings.x) // от одного поля зависят другие; заодно подпись клавиши
		}
		rowOf(box, p.name, el)
	}
	const label = document.createElement('input')
	label.value = settings.label || ''
	label.placeholder = settings.auto || ''
	label.dataset.k = 'label'
	label.oninput = () => { settings.label = label.value; save() }
	rowOf(box, tr('label'), label)
}

function paintFields() {
	const box = $('fields')
	const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : ''
	box.textContent = ''
	const defs = (FIELDS[reg.id] || (() => []))()
	for (const f of defs) {
		if (f.custom) { f.custom(box); continue }
		if (f.hint) {
			const p = document.createElement('p')
			p.className = 'hint'
			p.textContent = tr(f.hint)
			box.appendChild(p)
			continue
		}
		if (f.show && !f.show(settings)) continue
		const row = document.createElement('div')
		row.className = 'row'
		const lab = document.createElement('label')
		lab.textContent = tr(f.l)
		lab.htmlFor = 'f_' + f.k
		row.appendChild(lab)
		let el
		if (f.type === 'select') {
			el = document.createElement('select')
			const opts = typeof f.opts === 'function' ? f.opts(settings) : f.opts
			for (const o of opts) {
				const e = document.createElement('option')
				e.value = o.v
				e.textContent = o.t
				el.appendChild(e)
			}
			const cur = settings[f.k] != null ? String(settings[f.k]) : opts[0] ? opts[0].v : ''
			el.value = opts.some((o) => o.v === cur) ? cur : opts[0] ? opts[0].v : ''
			el.onchange = () => {
				settings[f.k] = el.value
				// имя рядом с id: клавиша подпишется, даже пока нет связи с программой
				if (f.name) settings[f.name] = el.value ? el.options[el.selectedIndex].textContent : ''
				save()
				paintFields()
			}
		} else {
			el = document.createElement('input')
			el.type = f.type === 'number' ? 'number' : 'text'
			if (f.type === 'number') el.min = '1'
			el.spellcheck = false
			if (f.ph) el.placeholder = S[f.ph] ? tr(f.ph) : f.ph
			el.value = settings[f.k] != null ? settings[f.k] : f.def != null ? f.def : ''
			el.oninput = () => {
				settings[f.k] = f.type === 'number' ? Math.max(1, parseInt(el.value, 10) || 1) : el.value
				save()
			}
		}
		el.id = 'f_' + f.k
		el.dataset.k = f.k
		row.appendChild(el)
		box.appendChild(row)
		if (focus === f.k) el.focus()
	}
}

/* ----- Связь с программой и общие настройки ----- */

function paintLink() {
	const st = info.status || {}
	const box = $('link')
	box.className = 'link ' + (info.online ? 'ok' : st.s === 'connecting' ? '' : 'bad')
	let k = 'wait'
	if (info.online) k = 'ok'
	else if (st.code === 401) k = 'badKey'
	else if (st.code === 503) k = 'offApp'
	else if (st.code === 403) k = 'lanOff'
	else if (st.s !== 'connecting' || (info.auto && !info.autoFound)) k = 'noApp'
	$('linkText').textContent = tr(k)
	if (!info.online && !$('conn').dataset.touched) $('conn').open = k !== 'wait' && !(info.auto && info.autoFound)
}
function paintConn() {
	$('connTitle').textContent = tr('conn')
	$('lHost').textContent = tr('host')
	$('lPort').textContent = tr('port')
	$('lKey').textContent = tr('key')
	$('lLang').textContent = tr('lang')
	$('lang').options[0].textContent = tr('auto')
	$('connHint').textContent = tr('connHint')
	$('retry').textContent = tr('retry')
	$('host').value = glob.host || ''
	$('port').value = glob.port || ''
	$('key').value = glob.key || ''
	$('lang').value = glob.lang || ''
}
function saveGlob() {
	glob = { ...glob, host: $('host').value.trim(), port: Number($('port').value) || '', key: $('key').value.trim(), lang: $('lang').value }
	send('setGlobalSettings', glob)
}
function paintAll() {
	paintConn()
	paintLink()
	paintFields()
}

for (const id of ['host', 'port', 'key']) $(id).addEventListener('change', saveGlob)
$('lang').addEventListener('change', () => {
	saveGlob()
	lang = glob.lang || info.lang || lang
	paintAll()
})
$('retry').addEventListener('click', () => {
	saveGlob()
	send('sendToPlugin', { type: 'reconnect' })
})
$('conn').addEventListener('toggle', () => { $('conn').dataset.touched = '1' })

// Вызывает программа Stream Deck, когда окно настроек загружено
window.connectElgatoStreamDeckSocket = (port, uuid, event, infoJson, actionJson) => {
	const ai = JSON.parse(actionJson || '{}')
	const app = JSON.parse(infoJson || '{}')
	reg = { uuid, action: ai.action || '', id: String(ai.action || '').slice(PLUGIN.length + 1) }
	settings = (ai.payload && ai.payload.settings) || {}
	const sl = String((app.application && app.application.language) || 'en').toLowerCase()
	lang = sl.startsWith('ru') ? 'ru' : sl.startsWith('et') ? 'et' : 'en'
	paintAll()
	ws = new WebSocket('ws://127.0.0.1:' + port)
	ws.onopen = () => {
		ws.send(JSON.stringify({ event, uuid }))
		send('getGlobalSettings')
		send('sendToPlugin', { type: 'hello' })
	}
	ws.onmessage = (e) => {
		let m
		try { m = JSON.parse(e.data) } catch { return }
		if (m.event === 'didReceiveGlobalSettings') {
			glob = (m.payload && m.payload.settings) || {}
			if (glob.lang) lang = glob.lang
			paintAll()
		} else if (m.event === 'didReceiveSettings') {
			settings = (m.payload && m.payload.settings) || {}
			paintFields()
		} else if (m.event === 'sendToPropertyInspector' && m.payload && m.payload.type === 'cat') {
			if (m.payload.res && m.payload.res.groups) { cat = m.payload.res.groups; paintFields() }
		} else if (m.event === 'sendToPropertyInspector' && m.payload && m.payload.type === 'form') {
			const f = m.payload.res && m.payload.res.form
			if (!f || f.id !== settings.fn) return
			form = f
			if (settings.auto !== f.label) { settings.auto = f.label; save() }
			paintFields()
		} else if (m.event === 'sendToPropertyInspector' && m.payload && m.payload.type === 'info') {
			const before = JSON.stringify(info.lists)
			info = { ...info, ...m.payload }
			if (!glob.lang && info.lang) lang = info.lang
			paintLink()
			const on = info.online
			if (JSON.stringify(info.lists) !== before || on !== wasOnline) paintFields()
			wasOnline = on
		}
	}
}
