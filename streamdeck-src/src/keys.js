// Картинки клавиш Stream Deck: SVG 144×144 — фон, значок, текст (сам переносится и уменьшается, чтобы влезть).
// Чистые функции без SDK: проверяются в Node (test/streamdeck.test.js).

export const COLORS = {
	idle: '#1d2230',
	dim: '#14161d',
	red: '#c62828',
	green: '#16804a',
	blue: '#1f5fc8',
	amber: '#d98a00',
	purple: '#5b3a9e',
	grey: '#3a4150',
	off: '#2a2d36',
}

// Значки — белые линии на 24×24 (как в программе), рисуются в верхней части клавиши
const I = (d, w = 2) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
export const ICONS = {
	next: I('M9 6l6 6-6 6'),
	prev: I('M15 6l-6 6 6 6'),
	itemNext: I('M6 6l6 6-6 6M13 6l6 6-6 6'),
	itemPrev: I('M18 6l-6 6 6 6M11 6l-6 6 6 6'),
	goto: I('M5 12h11M12 7l5 5-5 5') + I('M20 5v14', 2),
	clear: I('M6 6l12 12M18 6L6 18'),
	freeze: I('M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9', 1.8),
	hall: `<rect x="3.5" y="5" width="17" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/>` + I('M9 20h6M12 16v4'),
	stage: I('M4 18h16M6 18V9l6-4 6 4v9', 1.8) + I('M10 18v-4h4v4', 1.6),
	macro: `<rect x="3.5" y="4" width="7" height="6" rx="1.5" fill="currentColor"/><rect x="13.5" y="4" width="7" height="6" rx="1.5" fill="currentColor" opacity=".7"/><rect x="8.5" y="14" width="7" height="6" rx="1.5" fill="currentColor"/>`,
	timer: `<circle cx="12" cy="13" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/>` + I('M12 9v4l2.5 2.5M10 3h4'),
	bible: I('M5 4.5h11a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z', 1.8) + I('M12 8v7M9.5 10.5h5', 1.8),
	play: `<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>`,
	pause: `<rect x="6.5" y="5.5" width="4" height="13" rx="1" fill="currentColor"/><rect x="13.5" y="5.5" width="4" height="13" rx="1" fill="currentColor"/>`,
	stop: `<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor"/>`,
	volUp: `<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/>` + I('M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11', 1.8),
	volDown: `<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/>` + I('M15.5 9a4 4 0 0 1 0 6', 1.8),
	mute: `<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/>` + I('M15.5 9.5l5 5M20.5 9.5l-5 5', 1.8),
	message: I('M4 5.5h16v10H10l-4.5 4v-4H4z', 1.8),
	plate: `<rect x="3" y="13.5" width="18" height="5.5" rx="1.2" fill="currentColor"/>` + I('M5 9h9', 2),
	show: `<rect x="3.5" y="5" width="17" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/>` + `<path d="M10 8.5v5l4.5-2.5z" fill="currentColor"/>`,
	command: I('M5 8l4 4-4 4M11 17h8', 2),
	now: `<rect x="3.5" y="5" width="17" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/>` + I('M7 9.5h10M7 12.5h6', 1.6),
	undo: I('M9 7L5 11l4 4', 2) + I('M5 11h9a5 5 0 0 1 0 10h-2', 2),
	off: I('M12 4v7', 2.2) + I('M7.5 7.5a6.5 6.5 0 1 0 9 0', 2),
	plug: I('M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5', 1.8),
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// Средняя ширина жирной буквы в долях размера шрифта (кириллица шире латиницы)
const CH = 0.62

// Перенос по словам в строки шириной maxW при размере шрифта size (ширина буквы ≈ 0,56 размера)
export function wrap(text, size, maxW, maxLines) {
	const per = Math.max(1, Math.floor(maxW / (size * CH)))
	const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
	const lines = []
	let cur = ''
	for (let w of words) {
		while (w.length > per) {
			if (cur) { lines.push(cur); cur = '' }
			lines.push(w.slice(0, per))
			w = w.slice(per)
		}
		if (!cur) cur = w
		else if ((cur + ' ' + w).length <= per) cur += ' ' + w
		else { lines.push(cur); cur = w }
	}
	if (cur) lines.push(cur)
	if (lines.length > maxLines) {
		const cut = lines.slice(0, maxLines)
		cut[maxLines - 1] = cut[maxLines - 1].replace(/.$/, '…')
		return cut
	}
	return lines
}

// Самый крупный размер, при котором текст влезает в отведённую высоту
export function fit(text, maxW, maxH, sizes = [30, 26, 22, 19, 16, 14]) {
	const longest = Math.max(0, ...String(text || '').split(/\s+/).map((w) => w.length))
	for (const size of sizes) {
		// слово не влезает в строку целиком — меньше шрифт, а не разрыв посреди слова
		if (longest > Math.floor(maxW / (size * CH)) && size !== sizes[sizes.length - 1]) continue
		const lines = wrap(text, size, maxW, Math.max(1, Math.floor(maxH / (size * 1.15))))
		const all = lines.join(' ').replace(/…$/, '')
		if (all.length >= String(text || '').replace(/\s+/g, ' ').trim().length || size === sizes[sizes.length - 1]) return { size, lines }
	}
	return { size: sizes[sizes.length - 1], lines: [] }
}

/**
 * Клавиша: { bg, fg, icon, text, small, badge, bar }
 *  icon  — имя из ICONS (сверху), text — главная надпись, small — мелкая строка сверху (без значка — вместо него),
 *  badge — короткая метка в правом верхнем углу (3/12), bar — полоска 0…1 внизу (громкость).
 */
export function keySvg(k) {
	const bg = k.bg || COLORS.idle
	const fg = k.fg || '#ffffff'
	let body = ''
	let top = 14
	if (k.icon && ICONS[k.icon]) {
		const big = !k.text && !k.small
		const s = big ? 64 : 40
		const x = (144 - s) / 2
		const y = big ? 40 : 12
		body += `<g transform="translate(${x} ${y}) scale(${s / 24})" color="${fg}">${ICONS[k.icon]}</g>`
		top = y + s + 8
	}
	if (k.small) {
		// рядом с меткой в углу — слева, чтобы не наехать на неё
		const side = k.badge && !(k.icon && ICONS[k.icon])
		const sl = wrap(k.small, 17, side ? 86 : 130, 1)
		body += `<text x="${side ? 8 : 72}" y="${top + 14}" font-size="17" fill="${fg}" opacity=".75" text-anchor="${side ? 'start' : 'middle'}">${esc(sl[0] || '')}</text>`
		top += 22
	}
	if (k.badge) body += `<text x="136" y="22" font-size="17" font-weight="700" fill="${fg}" opacity=".85" text-anchor="end">${esc(k.badge)}</text>`
	if (k.text) {
		const bottom = k.bar != null ? 124 : 136
		const { size, lines } = fit(k.text, 132, bottom - top)
		const lh = size * 1.15
		const h = lines.length * lh
		let y = top + (bottom - top - h) / 2 + size * 0.85
		for (const l of lines) {
			body += `<text x="72" y="${y.toFixed(1)}" font-size="${size}" font-weight="700" fill="${fg}" text-anchor="middle">${esc(l)}</text>`
			y += lh
		}
	}
	if (k.bar != null) {
		const v = Math.max(0, Math.min(1, Number(k.bar) || 0))
		body += `<rect x="12" y="128" width="120" height="7" rx="3.5" fill="${fg}" opacity=".25"/><rect x="12" y="128" width="${(120 * v).toFixed(1)}" height="7" rx="3.5" fill="${fg}"/>`
	}
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144" font-family="Segoe UI, Helvetica, Arial, sans-serif"><rect width="144" height="144" fill="${bg}"/>${body}</svg>`
	return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

// Превью зала: кадр 16:9 (JPEG) посередине чёрной квадратной клавиши; frozen — красная рамка стоп-кадра
export function liveSvg(jpegB64, w, h, frozen) {
	const ih = Math.round((144 * (h || 81)) / (w || 144))
	const y = Math.round((144 - ih) / 2)
	const frame = frozen ? `<rect x="3" y="3" width="138" height="138" rx="6" fill="none" stroke="${COLORS.red}" stroke-width="6"/>` : ''
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="#000"/><image x="0" y="${y}" width="144" height="${ih}" preserveAspectRatio="xMidYMid meet" href="data:image/jpeg;base64,${jpegB64}" xlink:href="data:image/jpeg;base64,${jpegB64}"/>${frame}</svg>`
	return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

// Размер JPEG по заголовку SOF (без библиотек)
export function jpegSize(buf) {
	let i = 2
	while (i + 9 < buf.length) {
		if (buf[i] !== 0xff) return null
		const m = buf[i + 1]
		const len = buf.readUInt16BE(i + 2)
		if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) }
		i += 2 + len
	}
	return null
}
