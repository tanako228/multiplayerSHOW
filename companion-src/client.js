// Connection to multiplayerSHOW: WebSocket /ctl/ws?key=… on the program's remote-control port (8090 by default).
// The program pushes its state on every change ({t:'state', s}); commands go as {id, a, x} and get {t:'res', id, res}.
// Reconnects by itself (1 s → 10 s). No Companion dependency: tested in plain Node (church-presenter/test/companion.test.js).
'use strict'
const WebSocket = require('ws')

class MpClient {
	constructor(opt) {
		this.opt = opt || {} // { host, port, key, onState(s), onStatus(status, text), log(level, text) }
		this.ws = null
		this.seq = 0
		this.wait = new Map()
		this.retry = null
		this.backoff = 1000
		this.closed = false
		this.connected = false
	}

	url() {
		const host = String(this.opt.host || '127.0.0.1').trim()
		const h = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
		return `ws://${h}:${Number(this.opt.port) || 8090}/ctl/ws?key=${encodeURIComponent(String(this.opt.key || ''))}`
	}

	// code — HTTP-код отказа (401 ключ, 403 сеть, 429, 503 выключено) или 0
	status(st, text, code) {
		if (this.opt.onStatus) this.opt.onStatus(st, text || '', code || 0)
	}

	start() {
		this.closed = false
		if (!String(this.opt.key || '').trim()) return this.status('bad_config', 'No key: copy it from multiplayerSHOW → Settings → External devices')
		this.status('connecting')
		let ws
		try {
			ws = new WebSocket(this.url(), { handshakeTimeout: 5000 })
		} catch (e) {
			this.status('error', String((e && e.message) || e))
			return this.later()
		}
		this.ws = ws
		ws.on('open', () => {
			this.connected = true
			this.backoff = 1000
			this.status('ok')
		})
		ws.on('message', (data) => {
			let m
			try {
				m = JSON.parse(String(data))
			} catch {
				return
			}
			if (!m || typeof m !== 'object') return
			if (m.t === 'state' && this.opt.onState) this.opt.onState(m.s || {})
			else if (m.t === 'res') {
				const w = this.wait.get(m.id)
				if (w) {
					this.wait.delete(m.id)
					clearTimeout(w.t)
					w.ok(m.res || {})
				}
			}
		})
		// 401 — wrong key, 403 — network access is off, 503 — external devices are off in the program
		ws.on('unexpected-response', (_req, res) => {
			const why = {
				401: 'Wrong key: copy it from multiplayerSHOW → Settings → External devices',
				403: 'Access from the network is off: tick "From other devices on the network" in multiplayerSHOW',
				429: 'Too many wrong keys — wait a minute',
				503: 'External devices are off: multiplayerSHOW → Settings → External devices',
			}[res.statusCode]
			this.status(res.statusCode === 401 ? 'bad_config' : 'error', why || 'HTTP ' + res.statusCode, res.statusCode)
			this.lastHttp = res.statusCode
			try {
				ws.terminate()
			} catch {
				/* gone */
			}
		})
		ws.on('error', (e) => {
			if (this.opt.log) this.opt.log('debug', 'ws: ' + ((e && e.message) || e))
		})
		ws.on('close', (code) => {
			const was = this.connected
			this.connected = false
			if (this.ws === ws) this.ws = null
			for (const [id, w] of this.wait) {
				clearTimeout(w.t)
				w.ok({ err: 'Connection lost' })
				this.wait.delete(id)
			}
			if (this.closed) return
			if (was || !this.lastHttp) this.status('connecting', code === 4001 ? 'Settings changed in the program — reconnecting' : 'Program not reachable — retrying')
			this.lastHttp = 0
			this.later()
		})
	}

	later() {
		if (this.closed || this.retry) return
		const ms = this.backoff
		this.backoff = Math.min(10000, this.backoff * 2)
		this.retry = setTimeout(() => {
			this.retry = null
			if (!this.closed) this.start()
		}, ms)
	}

	// Command → program; resolves with its answer ({ok…} or {err})
	send(a, x) {
		return new Promise((ok) => {
			const ws = this.ws
			if (!ws || ws.readyState !== WebSocket.OPEN) return ok({ err: 'Not connected to multiplayerSHOW' })
			const id = ++this.seq
			const t = setTimeout(() => {
				this.wait.delete(id)
				ok({ err: 'No answer from multiplayerSHOW' })
			}, 8000)
			this.wait.set(id, { ok, t })
			try {
				ws.send(JSON.stringify({ id, a, x: x || {} }))
			} catch (e) {
				clearTimeout(t)
				this.wait.delete(id)
				ok({ err: String((e && e.message) || e) })
			}
		})
	}

	stop() {
		this.closed = true
		if (this.retry) clearTimeout(this.retry)
		this.retry = null
		if (this.ws)
			try {
				this.ws.terminate()
			} catch {
				/* gone */
			}
		this.ws = null
	}
}

module.exports = { MpClient }
