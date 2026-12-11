// Companion module for multiplayerSHOW (church presentation software).
// Talks to the program over its own API: WebSocket /ctl/ws on the remote-control port (8090 by default) with a key
// from multiplayerSHOW → Settings → External devices. Actions, feedbacks, variables and presets — defs.js.
'use strict'
const { InstanceBase, InstanceStatus, Regex, runEntrypoint } = require('@companion-module/base')
const { MpClient } = require('./client')
const defs = require('./defs')

const STATUS = {
	ok: InstanceStatus.Ok,
	connecting: InstanceStatus.Connecting,
	bad_config: InstanceStatus.BadConfig,
	error: InstanceStatus.ConnectionFailure,
}

class MpShowInstance extends InstanceBase {
	async init(config) {
		this.st = {}
		this.sig = null
		this.varSig = ''
		this.config = config
		this.defineAll()
		this.connect()
	}

	async destroy() {
		if (this.client) this.client.stop()
		this.client = null
	}

	async configUpdated(config) {
		this.config = config
		this.sig = null
		this.defineAll()
		this.connect()
	}

	getConfigFields() {
		return [
			{
				type: 'static-text',
				id: 'info',
				width: 12,
				label: 'Where to get these',
				value: 'In multiplayerSHOW open Settings → External devices, tick "Allow control from external devices" and copy the address and key from there. If Companion runs on another computer, also tick "From other devices on the network".',
			},
			{ type: 'textinput', id: 'host', label: 'Computer with multiplayerSHOW (IP)', width: 6, default: '127.0.0.1', regex: Regex.HOSTNAME },
			{ type: 'number', id: 'port', label: 'Port', width: 3, default: 8090, min: 1, max: 65535 },
			{ type: 'textinput', id: 'key', label: 'Key', width: 9, default: '' },
			{
				type: 'dropdown',
				id: 'lang',
				label: 'Language of ready-made buttons (presets)',
				width: 6,
				default: 'en',
				choices: [
					{ id: 'en', label: 'English' },
					{ id: 'ru', label: 'Русский' },
					{ id: 'et', label: 'Eesti' },
				],
			},
		]
	}

	get lang() {
		return (this.config && this.config.lang) || 'en'
	}

	connect() {
		if (this.client) this.client.stop()
		const c = this.config || {}
		this.client = new MpClient({
			host: c.host,
			port: c.port,
			key: c.key,
			onStatus: (s, text) => this.updateStatus(STATUS[s] || InstanceStatus.UnknownError, text || null),
			onState: (s) => this.onState(s),
			log: (level, text) => this.log(level, text),
		})
		this.client.start()
	}

	send(a, x) {
		return this.client ? this.client.send(a, x) : Promise.resolve({ err: 'Not connected' })
	}

	// Dropdowns, variables and presets follow the program's macros, timers, lower thirds and layers
	defineAll() {
		this.setActionDefinitions(defs.actions(this))
		this.setFeedbackDefinitions(defs.feedbacks(this))
		this.setVariableDefinitions(defs.variableDefs(this))
		this.setPresetDefinitions(defs.presets(this))
		this.sig = defs.listsSig(this.st)
		this.varSig = (this.st.timers || []).length
	}

	onState(s) {
		this.st = s || {}
		if (defs.listsSig(this.st) !== this.sig || (this.st.timers || []).length !== this.varSig) this.defineAll()
		this.setVariableValues(defs.variableValues(this.st))
		this.checkFeedbacks()
	}
}

runEntrypoint(MpShowInstance, [])
