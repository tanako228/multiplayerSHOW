/* ===== Задания для ИИ на трёх языках =====
   Тексты — в prompts/*.md (части <!-- lang:en/ru/et -->), в программу их переносит node prompts/sync.js
   (MapsAI.SKILL в mapsai.js, VP_PROMPT в voicepack.js). По умолчанию — английский; выбранный язык
   общий для всех кнопок «Промпт для ИИ» и хранится на этом компьютере (localStorage). */
const AiPrompt = (() => {
  const LANGS = [['en', 'English'], ['ru', 'Русский'], ['et', 'Eesti']];
  const KEY = 'mpAiLang';
  const ok = (v) => LANGS.some(([k]) => k === v);
  function lang() {
    try { const v = localStorage.getItem(KEY); return ok(v) ? v : 'en'; } catch { return 'en'; }
  }
  function setLang(v) {
    if (!ok(v)) return;
    try { localStorage.setItem(KEY, v); } catch { /* нет хранилища — останется на этот раз */ }
    document.querySelectorAll('select.ai-lang').forEach((s) => { s.value = v; });
  }
  const pick = (set, l = lang()) => (set && (set[l] || set.en)) || '';
  // Один документ со всеми тремя частями — для «Сохранить в файл»
  function doc(set, title) {
    return `# ${title}\n\nOne file — three languages: **English (default)** · **Русский** · **Eesti**. Each part is complete: use only the part you need.\n\n---\n\n` +
      LANGS.map(([k, n]) => `<!-- lang:${k} -->\n# ${n}${k === 'en' ? ' (default)' : ''}\n\n${set[k] || ''}`).join('\n\n---\n\n') + '\n';
  }
  // Выбор языка задания: маленький список EN / RU / ET
  function select() {
    const s = document.createElement('select');
    s.className = 'ai-lang';
    s.title = 'Язык задания для ИИ (по умолчанию — английский)';
    for (const [k] of LANGS) s.append(new Option(k.toUpperCase(), k));
    s.value = lang();
    s.addEventListener('change', () => setLang(s.value));
    return s;
  }
  return { LANGS, lang, setLang, pick, doc, select };
})();
