// Actions, feedbacks, variables and presets of the multiplayerSHOW module.
// Pure functions of (module, state): no Companion import, so they are tested in plain Node.
// mod = { send(a, x) → Promise, st: last state from the program, lang: 'en'|'ru'|'et', label: connection label, log(level, text) }
'use strict'

const rgb = (r, g, b) => ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff) // same as combineRgb
const C = {
	black: rgb(0, 0, 0),
	white: rgb(255, 255, 255),
	red: rgb(200, 30, 30),
	green: rgb(0, 140, 70),
	blue: rgb(30, 90, 200),
	amber: rgb(220, 140, 0),
	grey: rgb(60, 60, 70),
	dim: rgb(25, 25, 35),
}

// Button texts of the presets — in the language picked in the connection settings
const L = {
	next: ['NEXT ▶', 'ДАЛЬШЕ ▶', 'EDASI ▶'],
	prev: ['◀ PREV', '◀ НАЗАД', '◀ TAGASI'],
	itemNext: ['NEXT\\nITEM ⏭', 'СЛЕД.\\nПУНКТ ⏭', 'JÄRGMINE\\nPUNKT ⏭'],
	itemPrev: ['⏮ PREV\\nITEM', '⏮ ПРЕД.\\nПУНКТ', '⏮ EELMINE\\nPUNKT'],
	clear: ['CLEAR\\nALL', 'ОЧИСТИТЬ\\nВСЁ', 'TÜHJENDA\\nKÕIK'],
	clearPres: ['CLEAR\\nTEXT', 'УБРАТЬ\\nТЕКСТ', 'PEIDA\\nTEKST'],
	clearMedia: ['CLEAR\\nMEDIA', 'УБРАТЬ\\nМЕДИА', 'PEIDA\\nMEEDIA'],
	freeze: ['FREEZE', 'СТОП-\\nКАДР', 'KÜLMUTA'],
	hall: ['HALL', 'ЗАЛ', 'SAAL'],
	stage: ['STAGE', 'СЦЕНА', 'LAVA'],
	undo: ['UNDO', 'ОТМЕНА', 'VÕTA\\nTAGASI'],
	bNext: ['VERSE ▶', 'СТИХ ▶', 'SALM ▶'],
	bPrev: ['◀ VERSE', '◀ СТИХ', '◀ SALM'],
	play: ['MUSIC\\n⏯', 'МУЗЫКА\\n⏯', 'MUUSIKA\\n⏯'],
	stop: ['MUSIC\\n⏹', 'МУЗЫКА\\n⏹', 'MUUSIKA\\n⏹'],
	mNext: ['MUSIC\\n⏭', 'МУЗЫКА\\n⏭', 'MUUSIKA\\n⏭'],
	mPrev: ['MUSIC\\n⏮', 'МУЗЫКА\\n⏮', 'MUUSIKA\\n⏮'],
	volUp: ['VOL +', 'ГРОМЧЕ', 'VALJEM'],
	volDown: ['VOL −', 'ТИШЕ', 'VAIKSEM'],
	mute: ['MUTE', 'БЕЗ\\nЗВУКА', 'HÄÄLETU'],
	vPlay: ['VIDEO\\n⏯', 'ВИДЕО\\n⏯', 'VIDEO\\n⏯'],
	vStop: ['VIDEO\\n⏹', 'ВИДЕО\\n⏹', 'VIDEO\\n⏹'],
	vMute: ['VIDEO\\nMUTE', 'ВИДЕО\\nБЕЗ ЗВУКА', 'VIDEO\\nHÄÄLETU'],
	msgOff: ['STAGE\\nMSG ✕', 'СООБЩ.\\nУБРАТЬ', 'TEADE\\n✕'],
	plateOff: ['LOWER\\nTHIRD ✕', 'ПЛАШКА\\nУБРАТЬ', 'RIBA\\n✕'],
	cat: {
		slides: ['Slides', 'Слайды', 'Slaidid'],
		screen: ['Screen', 'Экран', 'Ekraan'],
		bible: ['Bible', 'Библия', 'Piibel'],
		music: ['Music', 'Музыка', 'Muusika'],
		video: ['Video', 'Видео', 'Video'],
		macros: ['Macros', 'Макросы', 'Makrod'],
		timers: ['Timers', 'Таймеры', 'Taimerid'],
		plates: ['Lower thirds', 'Плашки', 'Ribad'],
		stage: ['Stage', 'Сцена', 'Lava'],
	},
}
const LI = { en: 0, ru: 1, et: 2 }
const t = (mod, k) => {
	const v = k.startsWith('cat.') ? L.cat[k.slice(4)] : L[k]
	return v[LI[mod.lang] ?? 0]
}

const fmt = (sec) => {
	sec = Math.max(0, Math.floor(Number(sec) || 0))
	const h = Math.floor(sec / 3600)
	const m = Math.floor((sec % 3600) / 60)
	const s = String(sec % 60).padStart(2, '0')
	return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
const list = (x) => (Array.isArray(x) ? x : [])
const lists = (st) => ({
	macros: list(st.macros),
	timers: list(st.timers),
	plates: list(st.plates && st.plates.list),
	layers: list(st.layers),
})
// When these change, actions/feedbacks/presets are defined again (dropdowns show the program's names)
const listsSig = (st) => {
	const l = lists(st || {})
	return JSON.stringify([l.macros.map((m) => [m.id, m.name]), l.timers.map((x) => [x.id, x.name]), l.plates.map((p) => [p.id, p.name]), l.layers.map((x) => [x.id, x.name])])
}
const choices = (arr) => arr.map((x) => ({ id: x.id, label: x.name || x.id }))

const ON_CHOICES = [
	{ id: 'toggle', label: 'Toggle' },
	{ id: '1', label: 'On' },
	{ id: '0', label: 'Off' },
]
const onOpt = { type: 'dropdown', id: 'on', label: 'Mode', default: 'toggle', choices: ON_CHOICES }

// Run a command; on error — a line in the Companion log
async function run(mod, a, x) {
	const r = await mod.send(a, x || {})
	if (r && r.err && mod.log) mod.log('warn', `${a}: ${r.err}`)
	return r
}
function actions(mod) {
	const simple = (name, a, x) => ({ name, options: [], callback: () => run(mod, a, x) })
	const l = lists(mod.st || {})
	const pick = (id, label, arr) => ({ type: 'dropdown', id, label, default: arr[0] ? arr[0].id : '', choices: choices(arr), allowCustom: true })
	const vol = (which) => ({
		name: `${which === 'video' ? 'Video' : 'Music'}: volume`,
		options: [
			{ type: 'dropdown', id: 'mode', label: 'Mode', default: 'step', choices: [{ id: 'step', label: 'Change by' }, { id: 'set', label: 'Set to' }] },
			{ type: 'number', id: 'value', label: 'Value (step ±, or 0…100)', default: 10, min: -100, max: 100 },
		],
		callback: (ev) => run(mod, `${which}.vol`, ev.options.mode === 'set' ? { v: ev.options.value } : { d: ev.options.value }),
	})
	return {
		next: simple('Slides: next slide', 'next'),
		prev: simple('Slides: previous slide', 'prev'),
		item_next: simple('Slides: next playlist item', 'item.next'),
		item_prev: simple('Slides: previous playlist item', 'item.prev'),
		goto: {
			name: 'Slides: go to slide number (in the presentation on screen)',
			options: [{ type: 'textinput', id: 'n', label: 'Slide number', default: '1', useVariables: true }],
			callback: async (ev, ctx) => run(mod, 'goto', { n: await ctx.parseVariablesInString(String(ev.options.n || '')) }),
		},
		show: {
			name: 'Slides: show presentation or song',
			options: [
				{ type: 'textinput', id: 'name', label: 'Name (or id)', default: '', useVariables: true },
				{ type: 'number', id: 'slide', label: 'Slide number', default: 1, min: 1, max: 9999 },
			],
			callback: async (ev, ctx) => run(mod, 'show', { name: await ctx.parseVariablesInString(String(ev.options.name || '')), slide: ev.options.slide }),
		},
		clear: {
			name: 'Screen: clear',
			options: [
				{
					type: 'dropdown',
					id: 'what',
					label: 'What',
					default: 'all',
					allowCustom: true,
					choices: [
						{ id: 'all', label: 'Everything' },
						{ id: 'pres', label: 'Presentations / text' },
						{ id: 'media', label: 'Photo and video' },
						{ id: 'source', label: 'Sources (camera, screen)' },
						{ id: 'overlay', label: 'Overlays' },
						{ id: 'lower', label: 'Lower thirds' },
						...l.layers.map((x) => ({ id: x.id, label: 'Layer: ' + (x.name || x.id) })),
					],
				},
			],
			callback: (ev) => run(mod, 'clear', { what: ev.options.what }),
		},
		freeze: { name: 'Screen: freeze (hall)', options: [onOpt], callback: (ev) => run(mod, 'freeze', { on: ev.options.on }) },
		hall: { name: 'Screen: output "Hall"', options: [onOpt], callback: (ev) => run(mod, 'hall', { on: ev.options.on }) },
		stage: { name: 'Screen: output "Stage"', options: [onOpt], callback: (ev) => run(mod, 'stage', { on: ev.options.on }) },
		undo: simple('Program: undo (Ctrl+Z)', 'undo'),
		macro: {
			name: 'Macro: run',
			options: [pick('macro', 'Macro (name or id)', l.macros)],
			callback: (ev) => run(mod, 'macro', { id: ev.options.macro }),
		},
		timer: {
			name: 'Timer: control',
			options: [
				pick('timer', 'Timer (name or id)', l.timers),
				{
					type: 'dropdown',
					id: 'op',
					label: 'Do',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Start / pause' },
						{ id: 'start', label: 'Start' },
						{ id: 'stop', label: 'Pause' },
						{ id: 'reset', label: 'Reset' },
						{ id: 'restart', label: 'Reset and start' },
					],
				},
			],
			callback: (ev) => run(mod, 'timer', { id: ev.options.timer, op: ev.options.op }),
		},
		msg: {
			name: 'Stage: message',
			options: [{ type: 'textinput', id: 'text', label: 'Text (empty — remove)', default: '', useVariables: true }],
			callback: async (ev, ctx) => run(mod, 'msg', { text: await ctx.parseVariablesInString(String(ev.options.text || '')) }),
		},
		msg_clear: simple('Stage: remove message', 'msg', { text: '' }),
		plate: {
			name: 'Lower third: show',
			options: [pick('plate', 'Lower third (name or id)', l.plates)],
			callback: (ev) => run(mod, 'plate', { id: ev.options.plate }),
		},
		plate_hide: simple('Lower third: hide', 'plate', {}),
		bible_next: simple('Bible: next verse', 'bible.next'),
		bible_prev: simple('Bible: previous verse', 'bible.prev'),
		bible_ref: {
			name: 'Bible: show passage',
			options: [{ type: 'textinput', id: 'text', label: 'Passage, e.g. John 3:16', default: '', useVariables: true }],
			callback: async (ev, ctx) => run(mod, 'bible.ref', { text: await ctx.parseVariablesInString(String(ev.options.text || '')) }),
		},
		music_play: simple('Music: play / pause', 'music.play'),
		music_stop: simple('Music: stop', 'music.stop'),
		music_next: simple('Music: next song', 'music.next'),
		music_prev: simple('Music: previous song', 'music.prev'),
		music_vol: vol('music'),
		music_mute: { name: 'Music: mute', options: [onOpt], callback: (ev) => run(mod, 'music.mute', { on: ev.options.on }) },
		video_play: simple('Video: play / pause', 'video.play'),
		video_stop: simple('Video: stop', 'video.stop'),
		video_vol: vol('video'),
		video_mute: { name: 'Video: mute', options: [onOpt], callback: (ev) => run(mod, 'video.mute', { on: ev.options.on }) },
		custom: {
			name: 'Advanced: any command',
			description: 'Command name from the program (Settings → External devices → Commands) and parameters like name=Intro&slide=2',
			options: [
				{ type: 'textinput', id: 'a', label: 'Command', default: 'next' },
				{ type: 'textinput', id: 'p', label: 'Parameters', default: '', useVariables: true },
			],
			callback: async (ev, ctx) => {
				const x = {}
				for (const [k, v] of new URLSearchParams(await ctx.parseVariablesInString(String(ev.options.p || '')))) x[k] = v
				return run(mod, String(ev.options.a || '').trim(), x)
			},
		},
	}
}

/* ----- Feedbacks: buttons light up ----- */

function feedbacks(mod) {
	const l = lists(mod.st || {})
	const st = () => mod.st || {}
	const find = (arr, v) => arr.find((x) => x.id === v) || arr.find((x) => String(x.name || '').toLowerCase() === String(v || '').toLowerCase())
	const pick = (id, label, arr) => ({ type: 'dropdown', id, label, default: arr[0] ? arr[0].id : '', choices: choices(arr), allowCustom: true })
	const bool = (name, style, fn, options) => ({ type: 'boolean', name, defaultStyle: style, options: options || [], callback: (fb) => !!fn(fb.options || {}) })
	const red = { bgcolor: C.red, color: C.white }
	const green = { bgcolor: C.green, color: C.white }
	const blue = { bgcolor: C.blue, color: C.white }
	const amber = { bgcolor: C.amber, color: C.black }
	return {
		frozen: bool('Screen: freeze is on', red, () => st().frozen),
		hall_on: bool('Screen: output "Hall" is on', green, () => st().hall),
		stage_on: bool('Screen: output "Stage" is on', green, () => st().stage),
		live_any: bool('Screen: a presentation is on screen', green, () => st().live),
		live_item: bool(
			'Screen: this presentation is on screen',
			green,
			(o) => {
				const lv = st().live
				const n = String(o.name || '').trim().toLowerCase()
				return lv && n && (lv.id === o.name || String(lv.item || '').toLowerCase() === n)
			},
			[{ type: 'textinput', id: 'name', label: 'Name (or id)', default: '' }],
		),
		layer_on: bool('Screen: layer is showing something', green, (o) => (find(list(st().layers), o.layer) || {}).on, [pick('layer', 'Layer', l.layers)]),
		msg_on: bool('Stage: a message is shown', amber, () => st().msg),
		plate_live: bool('Lower third: this one is on screen', green, (o) => {
			const p = find(list(st().plates && st().plates.list), o.plate)
			return p && st().plates.live === p.id
		}, [pick('plate', 'Lower third', l.plates)]),
		timer_running: bool('Timer: running', green, (o) => (find(list(st().timers), o.timer) || {}).run, [pick('timer', 'Timer', l.timers)]),
		timer_over: bool('Timer: time is over', red, (o) => (find(list(st().timers), o.timer) || {}).over, [pick('timer', 'Timer', l.timers)]),
		music_playing: bool('Music: playing', blue, () => st().music && st().music.play),
		music_muted: bool('Music: muted', red, () => st().music && st().music.mute),
		video_playing: bool('Video: playing', blue, () => st().video && st().video.play),
		video_muted: bool('Video: muted', red, () => st().video && st().video.mute),
	}
}

/* ----- Variables: $(label:live_item) and so on ----- */

function variableDefs(mod) {
	const v = [
		['live_item', 'Presentation on screen'],
		['live_slide', 'Slide number on screen'],
		['live_count', 'Slides in the presentation'],
		['live_pos', 'Slide position, e.g. 3/12'],
		['live_part', 'Song part on screen (Verse 1, Chorus…)'],
		['live_text', 'Text on screen (short)'],
		['next_part', 'Next song part'],
		['next_text', 'Next slide text (short)'],
		['live_label', 'What is on screen (as the program shows it)'],
		['bible', 'Bible passage on screen'],
		['frozen', 'Freeze is on (true/false)'],
		['hall', 'Output "Hall" is on (true/false)'],
		['stage', 'Output "Stage" is on (true/false)'],
		['msg', 'Stage message'],
		['music_name', 'Music: song'],
		['music_time', 'Music: time, e.g. 1:23 / 4:05'],
		['music_vol', 'Music: volume 0…100'],
		['video_name', 'Video on screen'],
		['video_time', 'Video: time'],
		['video_vol', 'Video: volume 0…100'],
		['plate', 'Lower third on screen'],
	].map(([variableId, name]) => ({ variableId, name }))
	list((mod.st || {}).timers).forEach((x, i) => {
		v.push({ variableId: `timer${i + 1}_name`, name: `Timer ${i + 1}: name (${x.name || x.id})` })
		v.push({ variableId: `timer${i + 1}_time`, name: `Timer ${i + 1}: time (${x.name || x.id})` })
	})
	return v
}
function variableValues(st) {
	st = st || {}
	const lv = st.live || null
	const nx = lv && lv.next
	const pl = list(st.plates && st.plates.list).find((p) => st.plates && p.id === st.plates.live)
	const out = {
		live_item: lv ? lv.item || '' : '',
		live_slide: lv ? lv.slide : '',
		live_count: lv ? lv.count : '',
		live_pos: lv ? `${lv.slide}/${lv.count}` : '',
		live_part: lv ? lv.part || '' : '',
		live_text: lv ? lv.text || '' : '',
		next_part: nx ? nx.part || '' : '',
		next_text: nx ? nx.text || '' : '',
		live_label: st.label || '',
		bible: st.bible || '',
		frozen: !!st.frozen,
		hall: !!st.hall,
		stage: !!st.stage,
		msg: st.msg || '',
		music_name: st.music ? st.music.name || '' : '',
		music_time: st.music && st.music.name ? `${fmt(st.music.t)} / ${fmt(st.music.d)}` : '',
		music_vol: st.music ? st.music.vol : '',
		video_name: st.video ? st.video.name || '' : '',
		video_time: st.video ? `${fmt(st.video.t)} / ${fmt(st.video.d)}` : '',
		video_vol: st.video ? st.video.vol : '',
		plate: pl ? pl.name || '' : '',
	}
	list(st.timers).forEach((x, i) => {
		out[`timer${i + 1}_name`] = x.name || ''
		out[`timer${i + 1}_time`] = x.text || ''
	})
	return out
}

/* ----- Presets: ready buttons to drag onto the Stream Deck ----- */

function presets(mod) {
	const l = lists(mod.st || {})
	const v = (id) => `$(${mod.label}:${id})`
	const out = {}
	const btn = (id, cat, name, text, down, fbs, extra) => {
		out[id] = {
			type: 'button',
			category: t(mod, 'cat.' + cat),
			name,
			style: { text, size: 'auto', color: C.white, bgcolor: C.dim, ...(extra || {}) },
			steps: [{ down: down.map(([actionId, options]) => ({ actionId, options: options || {} })), up: [] }],
			feedbacks: (fbs || []).map(([feedbackId, style, options]) => ({ feedbackId, options: options || {}, style })),
		}
	}
	const red = { bgcolor: C.red, color: C.white }
	const green = { bgcolor: C.green, color: C.white }
	const blue = { bgcolor: C.blue, color: C.white }
	btn('next', 'slides', 'Next slide', t(mod, 'next'), [['next']], [], { size: '18' })
	btn('prev', 'slides', 'Previous slide', t(mod, 'prev'), [['prev']], [], { size: '18' })
	btn('item_next', 'slides', 'Next playlist item', t(mod, 'itemNext'), [['item_next']])
	btn('item_prev', 'slides', 'Previous playlist item', t(mod, 'itemPrev'), [['item_prev']])
	btn('now', 'slides', 'On screen: presentation and slide', `${v('live_pos')}\\n${v('live_item')}`, [['next']], [['live_any', green]], { size: '14' })
	btn('upnext', 'slides', 'Next slide text', `▶ ${v('next_part')}\\n${v('next_text')}`, [['next']], [], { size: '7' })
	btn('clear', 'screen', 'Clear everything', t(mod, 'clear'), [['clear', { what: 'all' }]], [], { bgcolor: C.grey })
	btn('clear_pres', 'screen', 'Clear text', t(mod, 'clearPres'), [['clear', { what: 'pres' }]])
	btn('clear_media', 'screen', 'Clear media', t(mod, 'clearMedia'), [['clear', { what: 'media' }]])
	btn('freeze', 'screen', 'Freeze (toggle)', t(mod, 'freeze'), [['freeze', { on: 'toggle' }]], [['frozen', red]])
	btn('hall', 'screen', 'Output Hall (toggle)', t(mod, 'hall'), [['hall', { on: 'toggle' }]], [['hall_on', green]])
	btn('stage', 'screen', 'Output Stage (toggle)', t(mod, 'stage'), [['stage', { on: 'toggle' }]], [['stage_on', green]])
	btn('undo', 'screen', 'Undo', t(mod, 'undo'), [['undo']])
	btn('bible_next', 'bible', 'Next verse', t(mod, 'bNext'), [['bible_next']])
	btn('bible_prev', 'bible', 'Previous verse', t(mod, 'bPrev'), [['bible_prev']])
	btn('bible_now', 'bible', 'Passage on screen', v('bible'), [['bible_next']], [], { size: '14' })
	btn('music_play', 'music', 'Play / pause', `${t(mod, 'play')}\\n${v('music_time')}`, [['music_play']], [['music_playing', blue]], { size: '14' })
	btn('music_stop', 'music', 'Stop', t(mod, 'stop'), [['music_stop']])
	btn('music_next', 'music', 'Next song', t(mod, 'mNext'), [['music_next']])
	btn('music_prev', 'music', 'Previous song', t(mod, 'mPrev'), [['music_prev']])
	btn('music_up', 'music', 'Volume up', `${t(mod, 'volUp')}\\n${v('music_vol')}`, [['music_vol', { mode: 'step', value: 10 }]])
	btn('music_down', 'music', 'Volume down', `${t(mod, 'volDown')}\\n${v('music_vol')}`, [['music_vol', { mode: 'step', value: -10 }]])
	btn('music_mute', 'music', 'Mute (toggle)', t(mod, 'mute'), [['music_mute', { on: 'toggle' }]], [['music_muted', red]])
	btn('video_play', 'video', 'Play / pause', `${t(mod, 'vPlay')}\\n${v('video_time')}`, [['video_play']], [['video_playing', blue]], { size: '14' })
	btn('video_stop', 'video', 'Stop', t(mod, 'vStop'), [['video_stop']])
	btn('video_up', 'video', 'Volume up', `${t(mod, 'volUp')}\\n${v('video_vol')}`, [['video_vol', { mode: 'step', value: 10 }]])
	btn('video_down', 'video', 'Volume down', `${t(mod, 'volDown')}\\n${v('video_vol')}`, [['video_vol', { mode: 'step', value: -10 }]])
	btn('video_mute', 'video', 'Mute (toggle)', t(mod, 'vMute'), [['video_mute', { on: 'toggle' }]], [['video_muted', red]])
	btn('msg_clear', 'stage', 'Remove stage message', t(mod, 'msgOff'), [['msg_clear']], [['msg_on', { bgcolor: C.amber, color: C.black }]])
	l.macros.forEach((m, i) => btn('macro_' + i, 'macros', m.name || m.id, m.name || m.id, [['macro', { macro: m.id }]], [], { bgcolor: rgb(90, 50, 10) }))
	l.timers.forEach((x, i) =>
		btn('timer_' + i, 'timers', x.name || x.id, `${x.name || ''}\\n${v(`timer${i + 1}_time`)}`, [['timer', { timer: x.id, op: 'toggle' }]], [
			['timer_running', green, { timer: x.id }],
			['timer_over', red, { timer: x.id }],
		], { size: '14' }),
	)
	l.plates.forEach((p, i) => btn('plate_' + i, 'plates', p.name || p.id, p.name || p.id, [['plate', { plate: p.id }]], [['plate_live', green, { plate: p.id }]]))
	btn('plate_hide', 'plates', 'Hide lower third', t(mod, 'plateOff'), [['plate_hide']])
	return out
}

module.exports = { actions, feedbacks, variableDefs, variableValues, presets, listsSig, rgb, fmt }
