// Сборка плагина Touch Portal: node touchportal-src/build.mjs → touchportal/multiplayershow.tpp
// .tpp — zip с папкой multiplayershow/ (entry.tp + icon.png). Кода в плагине нет: программа подключается
// к Touch Portal сама (tpbridge.js), описание действий — tpdefs.js (общее с мостом).
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '..')
const D = createRequire(import.meta.url)('../tpdefs.js')
const ver = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version
const [a, b = 0, c = 0] = ver.split('.').map((n) => parseInt(n, 10) || 0)

const files = [
	[`${D.ID}/entry.tp`, Buffer.from(JSON.stringify(D.entry(a * 10000 + b * 100 + c), null, 2))],
	[`${D.ID}/icon.png`, fs.readFileSync(path.join(root, 'brand', 'icon-256.png'))],
]

// zip без библиотек: deflate + CRC32
const CRC = new Int32Array(256).map((_, n) => { let x = n; for (let k = 0; k < 8; k++) x = x & 1 ? 0xedb88320 ^ (x >>> 1) : x >>> 1; return x })
const crc32 = (buf) => { let x = -1; for (const byte of buf) x = CRC[(x ^ byte) & 0xff] ^ (x >>> 8); return (x ^ -1) >>> 0 }
const local = []
const central = []
let off = 0
for (const [name, data] of files) {
	const nm = Buffer.from(name, 'utf8')
	const z = zlib.deflateRawSync(data, { level: 9 })
	const crc = crc32(data)
	const h = Buffer.alloc(30)
	h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8)
	h.writeUInt32LE(0, 10); h.writeUInt32LE(crc, 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22)
	h.writeUInt16LE(nm.length, 26); h.writeUInt16LE(0, 28)
	local.push(h, nm, z)
	const cd = Buffer.alloc(46)
	cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(0x0800, 8); cd.writeUInt16LE(8, 10)
	cd.writeUInt32LE(0, 12); cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(z.length, 20); cd.writeUInt32LE(data.length, 24)
	cd.writeUInt16LE(nm.length, 28); cd.writeUInt32LE(off, 42)
	central.push(cd, nm)
	off += h.length + nm.length + z.length
}
const cdBuf = Buffer.concat(central)
const end = Buffer.alloc(22)
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10)
end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(off, 16)

const out = path.join(root, 'touchportal')
fs.mkdirSync(out, { recursive: true })
for (const f of fs.readdirSync(out)) if (f.endsWith('.tpp')) fs.rmSync(path.join(out, f))
const file = path.join(out, `${D.ID}.tpp`)
fs.writeFileSync(file, Buffer.concat([...local, cdBuf, end]))
console.log('Готово:', file)
