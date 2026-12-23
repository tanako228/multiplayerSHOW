// Действия плагина: что клавиша шлёт программе (cmd) и как выглядит (render) по состоянию программы.
// Без SDK — проверяется в Node (test/streamdeck.test.js). Состояние — то же, что /ctl/state (ctlapi.js: ctlState).
import { COLORS } from './keys.js'

export const PLUGIN = 'com.multiplayershow.streamdeck'

// Подписи на клавишах — язык выбирается в окне настроек (по умолчанию — язык системы)
const T = {
	next: ['Next', 'Дальше', 'Edasi'],
	prev: ['Back', 'Назад', 'Tagasi'],
	itemNext: ['Next item', 'След. пункт', 'Järgmine'],
	itemPrev: ['Prev item', 'Пред. пункт', 'Eelmine'],
	slide: ['Slide', 'Слайд', 'Slaid'],
	clearAll: ['Clear all', 'Очистить всё', 'Tühjenda'],
	clearPres: ['Clear text', 'Убрать текст', 'Peida tekst'],
	clearMedia: ['Clear media', 'Убрать медиа', 'Peida meedia'],
	clearOverlay: ['Clear overlay', 'Убрать наложение', 'Peida ülekate'],
	clearLower: ['Clear lower third', 'Убрать плашку', 'Peida riba'],
	clearSource: ['Clear source', 'Убрать источник', 'Peida allikas'],
	clear: ['Clear', 'Убрать', 'Peida'],
	freeze: ['Freeze', 'Стоп-кадр', 'Stoppkaader'],
	hall: ['Hall', 'Зал', 'Saal'],
	stage: ['Stage', 'Сцена', 'Lava'],
	empty: ['Screen empty', 'Экран пуст', 'Ekraan tühi'],
	verseNext: ['Verse ▶', 'Стих ▶', 'Salm ▶'],
	versePrev: ['◀ Verse', '◀ Стих', '◀ Salm'],
	music: ['Music', 'Музыка', 'Muusika'],
	video: ['Video', 'Видео', 'Video'],
	louder: ['Louder', 'Громче', 'Valjem'],
	quieter: ['Quieter', 'Тише', 'Vaiksem'],
	mute: ['Mute', 'Без звука', 'Hääletu'],
	stop: ['Stop', 'Стоп', 'Stopp'],
	msg: ['Stage message', 'Сообщение', 'Teade'],
	msgOff: ['Remove message', 'Убрать сообщение', 'Eemalda teade'],
	plateOff: ['Hide lower third', 'Убрать плашку', 'Peida riba'],
	pick: ['Set up ▸', 'Настройте ▸', 'Seadista ▸'],
	offline: ['No link', 'Нет связи', 'Ühendus puudub'],
	undo: ['Undo', 'Отмена', 'Võta tagasi'],
	timeUp: ['Time is up', 'Время вышло', 'Aeg läbi'],
}
const LI = { en: 0, ru: 1, et: 2 }
export const t = (lang, k) => (T[k] ? T[k][LI[lang] ?? 0] : k)
export function sysLang(code) {
	const c = String(code || '').toLowerCase()
	return c.startsWith('ru') ? 'ru' : c.startsWith('et') ? 'et' : 'en'
}

const find = (arr, v) => {
	const list = Array.isArray(arr) ? arr : []
	if (v == null || v === '') return null
	return list.find((x) => x.id === v) || list.find((x) => String(x.name || '').toLowerCase() === String(v).toLowerCase()) || null
}
const lists = (st) => ({
	macros: (st && st.macros) || [],
	timers: (st && st.timers) || [],
	plates: (st && st.plates && st.plates.list) || [],
	layers: (st && st.layers) || [],
})
export { lists, find }

const vol = (op) => (op === 'up' ? { d: 10 } : { d: -10 })

/**
 * Каждое действие: id (хвост UUID), name/tooltip (по-английски — программа Stream Deck не знает русского и эстонского),
 * icon — значок в списке действий, cmd(s, st) → [команда, параметры] | null, render(s, st, lang) → клавиша для keySvg.
 */
export const ACTIONS = [
	{
		id: 'slide', name: 'Slide', icon: 'next', tooltip: 'Next / previous slide or playlist item, or go to slide number',
		cmd: (s) => {
			const op = s.op || 'next'
			if (op === 'goto') return ['goto', { n: String(s.n || 1) }]
			return [op, {}]
		},
		render: (s, st, lang) => {
			const op = s.op || 'next'
			const lv = st && st.live
			const icon = { next: 'next', prev: 'prev', 'item.next': 'itemNext', 'item.prev': 'itemPrev', goto: 'goto' }[op] || 'next'
			const label = { next: 'next', prev: 'prev', 'item.next': 'itemNext', 'item.prev': 'itemPrev' }[op]
			if (op === 'goto') return { icon, text: `${t(lang, 'slide')} ${s.n || 1}`, bg: lv && lv.slide === Number(s.n) ? COLORS.green : COLORS.idle }
			// «Дальше» подсказывает, что будет: следующая часть песни
			const small = op === 'next' && lv && lv.next ? lv.next.part : ''
			return { icon, text: t(lang, label), small, badge: lv && (op === 'next' || op === 'prev') ? `${lv.slide}/${lv.count}` : '' }
		},
	},
	{
		id: 'now', name: 'On screen', icon: 'now', tooltip: 'Shows what is on screen (presentation, slide, Bible passage). Press — next slide',
		cmd: () => ['next', {}],
		render: (s, st, lang) => {
			const lv = st && st.live
			if (lv) return { small: lv.part || lv.item, text: lv.item, badge: `${lv.slide}/${lv.count}`, bg: COLORS.green }
			if (st && st.bible) return { icon: 'bible', text: st.bible, bg: COLORS.green }
			if (st && st.label) return { icon: 'now', text: st.label, bg: COLORS.green }
			return { icon: 'now', text: t(lang, 'empty'), bg: COLORS.dim }
		},
	},
	{
		id: 'preview', name: 'Hall preview', icon: 'hall', tooltip: 'Live picture of what the hall sees. Press — as set up (nothing, next slide or freeze)',
		live: true, // картинку рисует plugin.js из /ctl/live.jpg
		cmd: (s) => (s.press === 'next' ? ['next', {}] : s.press === 'freeze' ? ['freeze', { on: 'toggle' }] : null),
		render: (s, st, lang) => ({ icon: 'hall', text: t(lang, 'hall'), bg: COLORS.dim }),
	},
	{
		id: 'clear', name: 'Clear screen', icon: 'clear', tooltip: 'Clear everything, text, media, overlays, lower thirds or one layer',
		cmd: (s) => ['clear', { what: s.what || 'all' }],
		render: (s, st, lang) => {
			const w = s.what || 'all'
			const k = { all: 'clearAll', pres: 'clearPres', media: 'clearMedia', overlay: 'clearOverlay', lower: 'clearLower', source: 'clearSource' }[w]
			const layer = !k && find(lists(st).layers, w)
			const on = w === 'all' ? lists(st).layers.some((l) => l.on) : lists(st).layers.some((l) => (l.kind === w || l.id === w) && l.on)
			return { icon: 'clear', text: k ? t(lang, k) : `${t(lang, 'clear')}: ${layer ? layer.name : w}`, bg: on ? COLORS.grey : COLORS.dim }
		},
	},
	{
		id: 'toggle', name: 'Freeze / outputs', icon: 'freeze', tooltip: 'Freeze, output “Hall” or output “Stage”: toggle, on or off; lights up when on',
		cmd: (s) => [s.what || 'freeze', { on: s.mode || 'toggle' }],
		render: (s, st, lang) => {
			const w = s.what || 'freeze'
			const on = !!(st && (w === 'freeze' ? st.frozen : st[w]))
			return { icon: w, text: t(lang, w), bg: on ? (w === 'freeze' ? COLORS.red : COLORS.green) : COLORS.idle }
		},
	},
	{
		id: 'macro', name: 'Macro', icon: 'macro', tooltip: 'Runs a macro of the program',
		cmd: (s) => (s.macro ? ['macro', { id: s.macro }] : null),
		render: (s, st, lang) => {
			const m = find(lists(st).macros, s.macro)
			return { icon: 'macro', text: m ? m.name : s.macro ? s.macroName || s.macro : t(lang, 'pick'), bg: COLORS.purple }
		},
	},
	{
		id: 'timer', name: 'Timer', icon: 'timer', tooltip: 'Shows a timer; press — start / pause, reset or restart',
		cmd: (s) => (s.timer ? ['timer', { id: s.timer, op: s.op || 'toggle' }] : null),
		render: (s, st, lang) => {
			const x = find(lists(st).timers, s.timer)
			if (!x) return { icon: 'timer', text: s.timer ? s.timerName || '—' : t(lang, 'pick') }
			return { small: x.name, text: x.over ? x.text : x.text, bg: x.over ? COLORS.red : x.run ? COLORS.green : COLORS.idle }
		},
	},
	{
		id: 'bible', name: 'Bible', icon: 'bible', tooltip: 'Next / previous verse or show a passage; shows the passage on screen',
		cmd: (s) => (s.op === 'ref' ? (s.text ? ['bible.ref', { text: s.text }] : null) : [s.op === 'prev' ? 'bible.prev' : 'bible.next', {}]),
		render: (s, st, lang) => {
			if (s.op === 'ref') return { icon: 'bible', text: s.text || t(lang, 'pick'), bg: st && st.bible && s.text && st.bible.toLowerCase().startsWith(String(s.text).toLowerCase().split(':')[0]) ? COLORS.green : COLORS.idle }
			return { icon: 'bible', text: t(lang, s.op === 'prev' ? 'versePrev' : 'verseNext'), small: (st && st.bible) || '' }
		},
	},
	{
		id: 'media', name: 'Music / video', icon: 'play', tooltip: 'Music or video on screen: play / pause, stop, next, previous, volume, mute',
		cmd: (s) => {
			const w = s.which === 'video' ? 'video' : 'music'
			const op = s.op || 'play'
			if (op === 'up' || op === 'down') return [`${w}.vol`, vol(op)]
			if (op === 'mute') return [`${w}.mute`, { on: 'toggle' }]
			if ((op === 'next' || op === 'prev') && w === 'video') return null
			return [`${w}.${op}`, {}]
		},
		render: (s, st, lang) => {
			const w = s.which === 'video' ? 'video' : 'music'
			const m = (st && st[w]) || null
			const op = s.op || 'play'
			const name = t(lang, w)
			if (op === 'play') return { icon: m && m.play ? 'pause' : 'play', small: name, text: m && m.name ? m.name : '', bg: m && m.play ? COLORS.blue : COLORS.idle }
			if (op === 'up' || op === 'down') return { icon: op === 'up' ? 'volUp' : 'volDown', small: name, text: m ? `${m.vol}` : t(lang, op === 'up' ? 'louder' : 'quieter'), bar: m ? m.vol / 100 : null }
			if (op === 'mute') return { icon: 'mute', small: name, text: t(lang, 'mute'), bg: m && m.mute ? COLORS.red : COLORS.idle }
			if (op === 'stop') return { icon: 'stop', small: name, text: t(lang, 'stop') }
			return { icon: op === 'next' ? 'itemNext' : 'itemPrev', small: name, text: m && m.name ? m.name : '' }
		},
	},
	{
		id: 'message', name: 'Stage message', icon: 'message', tooltip: 'Shows a message on the stage screen; empty text — removes it. Lights up while a message is shown',
		cmd: (s) => ['msg', { text: String(s.text || '') }],
		render: (s, st, lang) => {
			const shown = st && st.msg
			if (!s.text) return { icon: 'message', text: t(lang, 'msgOff'), bg: shown ? COLORS.amber : COLORS.idle }
			return { icon: 'message', text: s.text, bg: shown && shown === s.text ? COLORS.amber : COLORS.idle }
		},
	},
	{
		id: 'plate', name: 'Lower third', icon: 'plate', tooltip: 'Shows a lower third (name, title); without a choice — hides it',
		cmd: (s) => ['plate', s.plate ? { id: s.plate } : {}],
		render: (s, st, lang) => {
			const live = st && st.plates ? st.plates.live : ''
			if (!s.plate) return { icon: 'plate', text: t(lang, 'plateOff'), bg: live ? COLORS.grey : COLORS.idle }
			const p = find(lists(st).plates, s.plate)
			return { icon: 'plate', text: p ? p.name : s.plateName || s.plate, bg: p && live === p.id ? COLORS.green : COLORS.idle }
		},
	},
	{
		id: 'show', name: 'Show presentation', icon: 'show', tooltip: 'Shows a song or presentation by its name, from the chosen slide',
		cmd: (s) => (s.name ? ['show', { name: s.name, slide: String(s.slide || 1) }] : null),
		render: (s, st, lang) => {
			const lv = st && st.live
			const on = lv && s.name && String(lv.item).toLowerCase().startsWith(String(s.name).toLowerCase())
			return { icon: 'show', text: s.name || t(lang, 'pick'), bg: on ? COLORS.green : COLORS.idle }
		},
	},
	{
		// Любая функция программы из каталога (cmdcat.js): список и поля окно настроек получает от программы
		id: 'function', name: 'Program function', icon: 'command', tooltip: 'Any function of the program: pick it from the full list and set its options',
		cmd: (s) => (s.fn ? [String(s.fn), { ...(s.x || {}) }] : null),
		render: (s, st, lang) => {
			const x = s.x || {}
			const on = st && ((s.fn === 'freeze' && st.frozen) || (s.fn === 'hall' && st.hall) || (s.fn === 'stage' && st.stage) || (s.fn === 'macro' && (st.running || []).includes(x.id)))
			return { icon: 'command', text: s.label || s.auto || t(lang, 'pick'), bg: on ? COLORS.green : COLORS.idle }
		},
	},
	{
		id: 'command', name: 'Any command', icon: 'command', tooltip: 'Any command of the program by name (Settings → External devices → Commands)',
		cmd: (s) => {
			if (!s.a) return null
			const x = {}
			for (const [k, v] of new URLSearchParams(String(s.p || ''))) x[k] = v
			return [String(s.a).trim(), x]
		},
		render: (s, st, lang) => ({ icon: s.a === 'undo' ? 'undo' : 'command', text: s.label || s.a || t(lang, 'pick') }),
	},
]
export const byId = Object.fromEntries(ACTIONS.map((a) => [a.id, a]))
export const uuidOf = (id) => `${PLUGIN}.${id}`
export const idOf = (uuid) => String(uuid || '').slice(PLUGIN.length + 1)

// Клавиша без связи с программой: то же действие, но тусклое и с подписью «Нет связи»
export function renderKey(id, s, st, lang, online) {
	const a = byId[id]
	if (!a) return { text: '?' }
	let k
	try { k = a.render(s || {}, online ? st : null, lang) } catch { k = { icon: a.icon, text: a.name } }
	if (!online) return { ...k, small: t(lang, 'offline'), badge: '', bg: COLORS.off, fg: '#9aa1ad' }
	return k
}
