// Сборка модуля Companion: node companion-src/build.mjs (один раз перед этим — npm install в companion-src)
// companion-module-build зовёт «npx webpack» через PowerShell, а там npx.ps1 может быть запрещён политикой
// выполнения — поэтому впереди PATH кладём свой npx.cmd. Готовое — в ../companion/: папка multiplayershow
// (её указывают в Companion как Developer modules path → родительскую папку companion) и .tgz для «Import module».
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, '..', 'companion')
const shim = fs.mkdtempSync(path.join(os.tmpdir(), 'mpnpx-'))
const npxCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js')
fs.writeFileSync(path.join(shim, 'npx.cmd'), `@"${process.execPath}" "${npxCli}" %*\r\n`)
try {
	for (const f of fs.readdirSync(here)) if (f.endsWith('.tgz')) fs.rmSync(path.join(here, f))
	fs.rmSync(path.join(here, 'pkg'), { recursive: true, force: true })
	execFileSync(process.execPath, [path.join(here, 'node_modules', '@companion-module', 'tools', 'scripts', 'build-connection.js')], {
		cwd: here,
		stdio: 'inherit',
		env: { ...process.env, PATH: shim + path.delimiter + process.env.PATH },
	})
	if (!fs.existsSync(path.join(here, 'pkg', 'main.js'))) throw new Error('сборка не дала pkg/main.js')
	fs.rmSync(out, { recursive: true, force: true })
	fs.mkdirSync(out, { recursive: true })
	fs.cpSync(path.join(here, 'pkg'), path.join(out, 'multiplayershow'), { recursive: true })
	for (const f of fs.readdirSync(here)) if (f.endsWith('.tgz')) fs.copyFileSync(path.join(here, f), path.join(out, f))
	console.log('Готово:', out)
} finally {
	fs.rmSync(shim, { recursive: true, force: true })
}
