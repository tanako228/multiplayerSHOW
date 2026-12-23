// Сборка плагина Stream Dock: все SVG папки → PNG (клавиши 144×144, значки 48×48). Запускает build.mjs: electron raster.cjs <папка>
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')
const os = require('os')
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'mps-raster-')))
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.svg') ? [path.join(d, e.name)] : []))
app.whenReady().then(async () => {
	const w = new BrowserWindow({ show: false })
	await w.loadURL('data:text/html,<canvas id=c></canvas>')
	for (const f of walk(process.argv[process.argv.length - 1])) {
		const n = f.endsWith('-key.svg') ? 144 : 48
		const url = await w.webContents.executeJavaScript(`(async () => { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(${JSON.stringify(fs.readFileSync(f, 'utf8'))}); await i.decode(); const c = document.createElement('canvas'); c.width = c.height = ${n}; c.getContext('2d').drawImage(i, 0, 0, ${n}, ${n}); return c.toDataURL('image/png') })()`)
		fs.writeFileSync(f.replace(/\.svg$/, '.png'), Buffer.from(url.split(',')[1], 'base64'))
		fs.rmSync(f)
	}
	app.quit()
}).catch((e) => { console.error(e); app.exit(1) })
