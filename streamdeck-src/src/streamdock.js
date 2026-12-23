// Замена @elgato/streamdeck для программ Stream Dock (Fifine Control Deck, Mirabox): тот же протокол по WebSocket,
// только то, чем пользуется plugin.js. Подставляется при сборке (build.mjs: alias).
import WebSocket from 'ws'

const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? '' : process.argv[i + 1] || '' }
let info = {}
try { info = JSON.parse(arg('-info') || '{}') } catch { /* без сведений — язык по умолчанию */ }

let ws = null
const reg = new Map() // UUID действия → обработчик
const known = new Map() // клавиша → действие
let pi = null // клавиша, чьё окно настроек открыто
const globs = new Set()
const globWait = []
const send = (m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)) }

const actionOf = (m) => {
	let a = known.get(m.context)
	if (!a) {
		a = {
			id: m.context,
			manifestId: m.action,
			setImage: async (image) => { if (image) send({ event: 'setImage', context: m.context, payload: { image, target: 0 } }) },
			showAlert: async () => send({ event: 'showAlert', context: m.context }),
		}
		known.set(m.context, a)
	}
	return a
}
const ON = { willAppear: 'onWillAppear', willDisappear: 'onWillDisappear', didReceiveSettings: 'onDidReceiveSettings', keyDown: 'onKeyDown',
	propertyInspectorDidAppear: 'onPropertyInspectorDidAppear', propertyInspectorDidDisappear: 'onPropertyInspectorDidDisappear', sendToPlugin: 'onSendToPlugin' }

function onMessage(data) {
	let m
	try { m = JSON.parse(String(data)) } catch { return }
	if (m.event === 'didReceiveGlobalSettings') {
		const settings = (m.payload && m.payload.settings) || {}
		for (const f of globWait.splice(0)) f(settings)
		for (const f of globs) f({ settings })
		return
	}
	const h = reg.get(m.action)
	const name = ON[m.event]
	if (!h || !name || !m.context) return
	const action = actionOf(m)
	if (m.event === 'propertyInspectorDidAppear' || m.event === 'sendToPlugin') pi = m
	if (m.event === 'propertyInspectorDidDisappear') pi = null
	if (h[name]) Promise.resolve(h[name]({ action, payload: m.payload || {} })).catch(() => {})
	if (m.event === 'willDisappear') known.delete(m.context)
}

export class SingletonAction {}
const quiet = { debug() {}, info() {}, warn() {}, error() {}, createScope: () => quiet }
export default {
	info,
	logger: quiet,
	actions: { registerAction: (a) => reg.set(a.manifestId, a) },
	ui: { sendToPropertyInspector: async (payload) => { if (pi) send({ event: 'sendToPropertyInspector', action: pi.action, context: pi.context, payload }) } },
	settings: {
		onDidReceiveGlobalSettings: (f) => globs.add(f),
		getGlobalSettings: () => new Promise((ok) => { globWait.push(ok); setTimeout(() => ok({}), 3000); send({ event: 'getGlobalSettings', context: arg('-pluginUUID') }) }),
	},
	connect: () => new Promise((ok, no) => {
		ws = new WebSocket(`ws://127.0.0.1:${arg('-port')}`)
		ws.on('open', () => { send({ event: arg('-registerEvent'), uuid: arg('-pluginUUID') }); ok() })
		ws.on('message', onMessage)
		ws.on('error', no)
		ws.on('close', () => process.exit(0)) // программа закрылась — плагину тоже пора
	}),
}
