// Задания для ИИ: в каждом prompts/PROMPT-*.md три части — <!-- lang:en --> (по умолчанию), <!-- lang:ru -->, <!-- lang:et -->;
// текст задания в части — после строки <!-- prompt --> до следующей части.
// Запуск: node prompts/sync.js — после правки PROMPT-MAPS.md или PROMPT-LANGUAGE-PACK.md переносит тексты в программу:
//   mapsai.js   — строка «const SKILL = …; // @skill»
//   voicepack.js — строка «const VP_PROMPT = …; // @prompt»
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const LANGS = ['en', 'ru', 'et'];

function sections(name) {
  const t = fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
  const out = {};
  const parts = t.split(/^<!-- lang:([a-z]{2}) -->$/m);
  for (let i = 1; i < parts.length; i += 2) {
    const body = parts[i + 1];
    const at = body.indexOf('<!-- prompt -->');
    if (at < 0) throw new Error(`В «prompts/${name}» в части ${parts[i]} нет строки <!-- prompt -->`);
    out[parts[i]] = body.slice(at + '<!-- prompt -->'.length).replace(/\n-{3,}\s*$/, '').trim();
  }
  for (const l of LANGS) if (!out[l]) throw new Error(`В «prompts/${name}» нет части <!-- lang:${l} -->`);
  return out;
}

const TARGETS = [
  { md: 'PROMPT-MAPS.md', file: 'mapsai.js', re: /const SKILL = .*; \/\/ @skill.*\r?\n/, line: (j) => `const SKILL = ${j}; // @skill — копия из «prompts/PROMPT-MAPS.md» (node prompts/sync.js)\n` },
  { md: 'PROMPT-LANGUAGE-PACK.md', file: 'voicepack.js', re: /const VP_PROMPT = .*; \/\/ @prompt.*\r?\n/, line: (j) => `const VP_PROMPT = ${j}; // @prompt — копия из «prompts/PROMPT-LANGUAGE-PACK.md» (node prompts/sync.js)\n` },
];

module.exports = { sections, LANGS, TARGETS };

if (require.main === module) {
  for (const t of TARGETS) {
    const file = path.join(root, t.file);
    const src = fs.readFileSync(file, 'utf8');
    if (!t.re.test(src)) throw new Error(`В ${t.file} нет строки, которую обновляет sync.js`);
    fs.writeFileSync(file, src.replace(t.re, () => t.line(JSON.stringify(sections(t.md)))));
    console.log(`${t.file}: задание обновлено из prompts/${t.md}`);
  }
}
