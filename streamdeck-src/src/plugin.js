// Плагин multiplayerSHOW для программы Elgato Stream Deck (SDK 3, Stream Deck 7.1+).
// Связь с программой — тот же клиент, что у модуля Companion (companion-src/client.js): WebSocket /ctl/ws с ключом.
// Адрес и ключ — общие настройки плагина (окно настроек любого действия); пусто — плагин берёт их сам из
// ctl-local.json в папке данных программы на этом же компьютере (main.js: ctlLocalWrite).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import streamDeck, { SingletonAction } from '@elgato/streamdeck'
import { MpClient } from '../../companion-src/client.js'
import { ACTIONS, uuidOf, renderKey, lists, sysLang } from './core.js'
import { keySvg, liveSvg, jpegSize } from './keys.js'

const log = streamDeck.logger.createScope('mp')
let glob = { host: '', port: 8090, key: '', lang: '' } // общие настройки
let st = null // последнее состояние программы
let online = false
let status = { s: 'connecting', text: '', code: 0 }
let client = null
let conn = '' // с какими адресом/ключом подключены
let auto = null // { port, key } из ctl-local.json
const shown = new Map() // id клавиши → { def, action, settings, img }
let pi = null // открытое окно настроек: { def, action }

const lang = () => glob.lang || sysLang(streamDeck.info && streamDeck.info.application && streamDeck.info.application.language)

/* ----- Где программа: свои настройки или файл программы на этом компьютере ----- */

function localFiles() {
	const roots = process.platform === 'darwin' ? [path.join(os.homedir(), 'Library', 'Application Support')] : [process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')]
	return roots.flatMap((r) => ['MP Show', 'church-presenter'].map((n) => path.join(r, n, 'ctl-local.json')))
}
function readAuto() {
	for (const f of localFiles()) {
		try {
			const j = JSON.parse(fs.readFileSync(f, 'utf8'))
			if (j && j.key && j.port) return { port: Number(j.port), key: String(j.key) }
		} catch {
			/* нет файла */
		}
	}
	return null
}
function target() {
	if (String(glob.key || '').trim()) return { host: String(glob.host || '').trim() || '127.0.0.1', port: Number(glob.port) || 8090, key: String(glob.key).trim(), auto: false }
	auto = readAuto()
	return auto ? { host: '127.0.0.1', port: auto.port, key: auto.key, auto: true } : { host: '127.0.0.1', port: 8090, key: '', auto: true }
}

function connect(force) {
	const tg = target()
	const sig = JSON.stringify(tg)
	if (!force && client && sig === conn) return
	conn = sig
	if (client) client.stop()
	online = false
	client = new MpClient({
		...tg,
		onStatus: (s, text, code) => {
			status = { s, text, code: code || 0 }
			const was = online
			online = s === 'ok'
			if (!online) st = null
			if (was !== online) paintAll()
			piInfo()
		},
		onState: (s) => {
			const before = JSON.stringify(lists(st))
			st = s
			paintAll()
			if (JSON.stringify(lists(st)) !== before) piInfo()
		},
		log: (level, text) => log.debug(text),
	})
	client.start()
}
// Программу перезапустили на другом порту или выключили/включили управление — файл поменялся: переподключиться
setInterval(() => {
	if (online || String(glob.key || '').trim()) return
	const a = readAuto()
	if (JSON.stringify(a) !== JSON.stringify(auto)) connect(true)
}, 5000)

/* ----- Клавиши ----- */

function paint(rec) {
	if (rec.def.live && online) return // превью зала рисует livePoll
	const img = keySvg(renderKey(rec.def.id, rec.settings, st, lang(), online))
	if (img === rec.img) return
	rec.img = img
	rec.action.setImage(img).catch(() => {})
}
function paintAll() {
	for (const rec of shown.values()) paint(rec)
}

// Превью зала: кадр раз в секунду, пока такая клавиша видна
let liveBusy = false
setInterval(async () => {
	const recs = [...shown.values()].filter((r) => r.def.live)
	if (!recs.length || !online || liveBusy) return
	liveBusy = true
	try {
		const tg = target()
		const h = tg.host.includes(':') && !tg.host.startsWith('[') ? `[${tg.host}]` : tg.host
		const r = await fetch(`http://${h}:${tg.port}/ctl/live.jpg?w=288&key=${encodeURIComponent(tg.key)}`, { signal: AbortSignal.timeout(3000) })
		if (r.status === 200) {
			const buf = Buffer.from(await r.arrayBuffer())
			const sz = jpegSize(buf) || {}
			const img = liveSvg(buf.toString('base64'), sz.w, sz.h, !!(st && st.frozen))
			for (const rec of recs) if (rec.img !== img) { rec.img = img; rec.action.setImage(img).catch(() => {}) }
		}
	} catch {
		/* следующая секунда */
	} finally {
		liveBusy = false
	}
}, 1000)

/* ----- Окно настроек: списки программы и состояние связи ----- */

function piInfo() {
	if (!pi) return
	const tg = target()
	streamDeck.ui
		.sendToPropertyInspector({ type: 'info', online, status, lists: lists(st), auto: tg.auto, autoFound: !!auto, port: tg.port, lang: lang() })
		.catch(() => {})
}

function makeAction(def) {
	return class extends SingletonAction {
		manifestId = uuidOf(def.id)
		onWillAppear(ev) {
			const rec = { def, action: ev.action, settings: ev.payload.settings || {}, img: '' }
			shown.set(ev.action.id, rec)
			paint(rec)
		}
		onWillDisappear(ev) {
			shown.delete(ev.action.id)
		}
		onDidReceiveSettings(ev) {
			const rec = shown.get(ev.action.id)
			if (rec) {
				rec.settings = ev.payload.settings || {}
				rec.img = ''
				paint(rec)
			}
		}
		async onKeyDown(ev) {
			const s = ev.payload.settings || {}
			const c = def.cmd(s, st)
			if (!c) return
			if (!online) return ev.action.showAlert()
			const r = await client.send(c[0], c[1])
			if (r && r.err) {
				log.warn(`${c[0]}: ${r.err}`)
				ev.action.showAlert()
			}
		}
		onPropertyInspectorDidAppear(ev) {
			pi = { def, action: ev.action }
			piInfo()
		}
		onPropertyInspectorDidDisappear() {
			pi = null
		}
		onSendToPlugin(ev) {
			const m = ev.payload || {}
			if (m.type === 'hello') { pi = { def, action: ev.action }; piInfo() }
			if (m.type === 'reconnect') connect(true)
		}
	}
}

for (const def of ACTIONS) streamDeck.actions.registerAction(new (makeAction(def))())

streamDeck.settings.onDidReceiveGlobalSettings((ev) => {
	const was = lang()
	glob = { ...glob, ...(ev.settings || {}) }
	connect()
	if (lang() !== was) { for (const r of shown.values()) r.img = ''; paintAll() }
})

await streamDeck.connect()
try {
	glob = { ...glob, ...((await streamDeck.settings.getGlobalSettings()) || {}) }
} catch {
	/* первый запуск */
}
connect()
