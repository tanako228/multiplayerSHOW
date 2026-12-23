// Сборка плагина Stream Deck: node build.mjs → ../streamdeck/com.multiplayershow.streamdeck.streamDeckPlugin
// (двойной щелчок по файлу — программа Stream Deck ставит плагин; кнопка «Установить плагин» в программе открывает его).
//   node build.mjs --dev   — только папка dist/…sdPlugin, без упаковки (для `streamdeck link`)
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import * as esbuild from 'esbuild'
import { ACTIONS, PLUGIN, uuidOf, renderKey } from './src/core.js'
import { ICONS, keySvg } from './src/keys.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '..')
const ver = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8')).version
const dir = path.join(here, 'dist', `${PLUGIN}.sdPlugin`)
const out = path.join(root, 'streamdeck')

fs.rmSync(path.join(here, 'dist'), { recursive: true, force: true })
for (const d of ['bin', 'ui', 'imgs/plugin', 'imgs/actions']) fs.mkdirSync(path.join(dir, d), { recursive: true })

// Папка bin — модули ES: без этого Node 20 в программах устройств прочитает plugin.js как CommonJS
const PKG = JSON.stringify({ type: 'module' })
fs.writeFileSync(path.join(dir, 'bin', 'package.json'), PKG)

// Код: один файл, ws и SDK внутри
await esbuild.build({
	entryPoints: [path.join(here, 'src', 'plugin.js')],
	bundle: true,
	platform: 'node',
	format: 'esm',
	target: 'node20',
	outfile: path.join(dir, 'bin', 'plugin.js'),
	external: ['bufferutil', 'utf-8-validate'],
	banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
	logLevel: 'warning',
})

// Значки: в списке действий — белые линии без фона (SVG), на клавише — по умолчанию то, что нарисует плагин без связи
const line = (body, size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" color="#ffffff">${body}</svg>`
fs.writeFileSync(path.join(dir, 'imgs/plugin/category.svg'), line(ICONS.show, 28))
const fromData = (url) => decodeURIComponent(url.replace(/^data:image\/svg\+xml,/, ''))
for (const a of ACTIONS) {
	fs.writeFileSync(path.join(dir, `imgs/actions/${a.id}.svg`), line(ICONS[a.icon], 20))
	fs.writeFileSync(path.join(dir, `imgs/actions/${a.id}-key.svg`), fromData(keySvg(renderKey(a.id, {}, null, 'en', true))))
}
fs.copyFileSync(path.join(root, 'brand', 'icon-256.png'), path.join(dir, 'imgs/plugin/marketplace.png'))
fs.copyFileSync(path.join(root, 'brand', 'icon-512.png'), path.join(dir, 'imgs/plugin/marketplace@2x.png'))
for (const f of ['pi.html', 'pi.js', 'pi.css']) fs.copyFileSync(path.join(here, 'ui', f), path.join(dir, 'ui', f))

const manifest = {
	$schema: 'https://schemas.elgato.com/streamdeck/plugins/manifest.json',
	UUID: PLUGIN,
	Name: 'multiplayerSHOW',
	Version: `${ver}.0`,
	Author: 'multiplayerSHOW',
	Description: 'Control multiplayerSHOW (church presentation software): slides, clear, freeze, macros, timers, Bible, music, stage messages. Keys show what is on screen.',
	Category: 'multiplayerSHOW',
	CategoryIcon: 'imgs/plugin/category',
	Icon: 'imgs/plugin/marketplace',
	CodePath: 'bin/plugin.js',
	PropertyInspectorPath: 'ui/pi.html',
	SDKVersion: 2,
	Software: { MinimumVersion: '7.1' },
	OS: [
		{ Platform: 'windows', MinimumVersion: '10' },
		{ Platform: 'mac', MinimumVersion: '12' },
	],
	Nodejs: { Version: '20', Debug: 'disabled' },
	Actions: ACTIONS.map((a) => ({
		Name: a.name,
		UUID: uuidOf(a.id),
		Icon: `imgs/actions/${a.id}`,
		Tooltip: a.tooltip,
		Controllers: ['Keypad'],
		// надпись рисует плагин в картинке; свой заголовок Stream Deck поверх не нужен
		States: [{ Image: `imgs/actions/${a.id}-key`, ShowTitle: false }],
		UserTitleEnabled: false,
	})),
}
fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, '\t'))
console.log('Папка плагина:', dir)

/* Stream Dock (Fifine Control Deck, Mirabox): тот же плагин для похожей программы. Отличия: SDK Elgato заменён своим
   маленьким клиентом того же протокола (src/streamdock.js — SDK проверяет версию программы Elgato), картинки — PNG
   (растр делает Electron из node_modules программы: src/raster.cjs), у manifest — CodePathWin/CodePathMac. */
const dock = path.join(root, 'streamdock', `${PLUGIN}.sdPlugin`)
fs.rmSync(path.join(root, 'streamdock'), { recursive: true, force: true })
fs.cpSync(dir, dock, { recursive: true })
await esbuild.build({
	entryPoints: [path.join(here, 'src', 'plugin.js')],
	bundle: true, platform: 'node', format: 'esm', target: 'node20',
	outfile: path.join(dock, 'bin', 'plugin.js'),
	external: ['bufferutil', 'utf-8-validate'],
	alias: { '@elgato/streamdeck': path.join(here, 'src', 'streamdock.js') },
	define: { __RASTER__: 'true' },
	banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
	logLevel: 'warning',
})
const electron = createRequire(path.join(root, 'package.json'))('electron') // путь к electron.exe
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
execFileSync(electron, [path.join(here, 'src', 'raster.cjs'), dock], { stdio: 'inherit', env })
const mf = structuredClone(manifest)
delete mf.$schema
mf.CodePathWin = mf.CodePathMac = mf.CodePath
mf.Software = { MinimumVersion: '3.10' }
mf.Nodejs = { Version: '20' }
mf.CategoryIcon += '.png'
mf.Icon += '.png'
for (const a of mf.Actions) { a.Icon += '.png'; a.States[0].Image += '.png'; a.PropertyInspectorPath = mf.PropertyInspectorPath; a.SupportedInMultiActions = true }
fs.writeFileSync(path.join(dock, 'manifest.json'), JSON.stringify(mf, null, '\t'))
console.log('Stream Dock:', dock)
if (process.argv.includes('--dev')) process.exit(0)

// Проверка и упаковка — CLI Elgato (через node: npx/ps1 в PowerShell бывают запрещены)
const cli = path.join(here, 'node_modules', '@elgato', 'cli', 'bin', 'streamdeck.mjs')
const run = (...args) => execFileSync(process.execPath, [cli, ...args], { stdio: 'inherit', cwd: here })
run('validate', dir, '--no-update-check')
fs.mkdirSync(out, { recursive: true })
for (const f of fs.readdirSync(out)) if (f.endsWith('.streamDeckPlugin')) fs.rmSync(path.join(out, f))
run('pack', dir, '--output', out, '--force', '--no-update-check', '--no-file-list')
console.log('Готово:', fs.readdirSync(out).filter((f) => f.endsWith('.streamDeckPlugin')).map((f) => path.join(out, f)).join(', '))
