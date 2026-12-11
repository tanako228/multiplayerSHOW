/* Плагин Touch Portal: что умеет (действия, ползунки, состояния, события) — общее для моста (tpbridge.js) и сборки
   описания плагина (touchportal-src/build.mjs → entry.tp). Touch Portal показывает всё по-английски — свой язык
   у него не выбирается, поэтому подписи здесь английские. id не менять: пропадут кнопки у пользователей. */
'use strict';

const ID = 'multiplayershow';
const CAT = 'mps.main';
const P = 'mps.';

const CLEAR = { Everything: 'all', 'Text (presentations)': 'pres', 'Photo and video': 'media', Overlays: 'overlay', 'Lower thirds': 'lower', 'Sources (camera, screen)': 'source' };
const SLIDE = { 'Next slide': 'next', 'Previous slide': 'prev', 'Next playlist item': 'item.next', 'Previous playlist item': 'item.prev' };
const TOGGLE = { Freeze: 'freeze', 'Output “Hall”': 'hall', 'Output “Stage”': 'stage' };
const MODE = { Toggle: 'toggle', 'Turn on': '1', 'Turn off': '0' };
const TIMER_OP = { 'Start / pause': 'toggle', Start: 'start', Stop: 'stop', Reset: 'reset', 'Reset and start': 'restart' };
const VERSE = { 'Next verse': 'bible.next', 'Previous verse': 'bible.prev' };
const PLAYER = { Music: 'music', 'Video on screen': 'video' };
const MEDIA_OP = { 'Play / pause': 'play', Stop: 'stop', 'Next song': 'next', 'Previous song': 'prev', 'Louder (+10)': 'up', 'Quieter (−10)': 'down', 'Mute on / off': 'mute' };
const PLATE_NONE = '— hide lower third —';
const NONE = '(nothing yet)';

const keys = (o) => Object.keys(o);
const choice = (id, label, values, def) => ({ id: P + id, type: 'choice', label, default: def != null ? def : values[0] || '', valueChoices: values });
const text = (id, label, def) => ({ id: P + id, type: 'text', label, default: def || '' });
const num = (id, label, def, min, max) => ({ id: P + id, type: 'number', label, default: def, allowDecimals: false, minValue: min, maxValue: max });

/* Действия: run(data) → [команда /ctl, параметры] | null; data — { 'mps.xxx': значение } */
const ACTIONS = [
  { id: 'slide', name: 'Slides: next / previous', format: '{$mps.slide.op$}', data: [choice('slide.op', 'Action', keys(SLIDE))],
    run: (d) => [SLIDE[d['mps.slide.op']] || 'next', {}] },
  { id: 'goto', name: 'Go to slide number', format: 'Go to slide {$mps.goto.n$}', data: [num('goto.n', 'Slide', 1, 1, 999)],
    run: (d) => ['goto', { n: String(parseInt(d['mps.goto.n'], 10) || 1) }] },
  { id: 'show', name: 'Show presentation or song', format: 'Show {$mps.show.name$} from slide {$mps.show.slide$}', data: [text('show.name', 'Name'), num('show.slide', 'Slide', 1, 1, 999)],
    run: (d) => (d['mps.show.name'] ? ['show', { name: d['mps.show.name'], slide: String(parseInt(d['mps.show.slide'], 10) || 1) }] : null) },
  { id: 'clear', name: 'Clear screen', format: 'Clear {$mps.clear.what$}', data: [choice('clear.what', 'What', keys(CLEAR))],
    run: (d) => { const w = d['mps.clear.what'] || 'Everything'; return ['clear', { what: CLEAR[w] || w.replace(/^Layer: /, '') }]; } },
  { id: 'toggle', name: 'Freeze / outputs', format: '{$mps.toggle.mode$} {$mps.toggle.what$}', data: [choice('toggle.what', 'What', keys(TOGGLE)), choice('toggle.mode', 'Mode', keys(MODE))],
    run: (d) => [TOGGLE[d['mps.toggle.what']] || 'freeze', { on: MODE[d['mps.toggle.mode']] || 'toggle' }] },
  { id: 'macro', name: 'Run macro', format: 'Run macro {$mps.macro.name$}', data: [choice('macro.name', 'Macro', [], '')], dyn: 'macros',
    run: (d) => (d['mps.macro.name'] && d['mps.macro.name'] !== NONE ? ['macro', { name: d['mps.macro.name'] }] : null) },
  { id: 'timer', name: 'Timer', format: '{$mps.timer.op$} timer {$mps.timer.name$}', data: [choice('timer.name', 'Timer', [], ''), choice('timer.op', 'Action', keys(TIMER_OP))], dyn: 'timers',
    run: (d) => (d['mps.timer.name'] && d['mps.timer.name'] !== NONE ? ['timer', { name: d['mps.timer.name'], op: TIMER_OP[d['mps.timer.op']] || 'toggle' }] : null) },
  { id: 'verse', name: 'Bible: next / previous verse', format: '{$mps.verse.op$}', data: [choice('verse.op', 'Action', keys(VERSE))],
    run: (d) => [VERSE[d['mps.verse.op']] || 'bible.next', {}] },
  { id: 'ref', name: 'Bible: show passage', format: 'Show passage {$mps.ref.text$}', data: [text('ref.text', 'Passage', 'John 3:16')],
    run: (d) => (d['mps.ref.text'] ? ['bible.ref', { text: d['mps.ref.text'] }] : null) },
  { id: 'media', name: 'Music / video', format: '{$mps.media.op$} — {$mps.media.which$}', data: [choice('media.which', 'Player', keys(PLAYER)), choice('media.op', 'Action', keys(MEDIA_OP))],
    run: (d) => {
      const w = PLAYER[d['mps.media.which']] || 'music';
      const op = MEDIA_OP[d['mps.media.op']] || 'play';
      if (op === 'up' || op === 'down') return [`${w}.vol`, { d: op === 'up' ? 10 : -10 }];
      if (op === 'mute') return [`${w}.mute`, { on: 'toggle' }];
      if ((op === 'next' || op === 'prev') && w === 'video') return null;
      return [`${w}.${op}`, {}];
    } },
  { id: 'msg', name: 'Stage message', format: 'Stage message {$mps.msg.text$} (empty — remove)', data: [text('msg.text', 'Text')],
    run: (d) => ['msg', { text: String(d['mps.msg.text'] || '') }] },
  { id: 'plate', name: 'Lower third', format: 'Lower third {$mps.plate.name$}', data: [choice('plate.name', 'Lower third', [PLATE_NONE], PLATE_NONE)], dyn: 'plates',
    run: (d) => { const n = d['mps.plate.name']; return ['plate', n && n !== PLATE_NONE && n !== NONE ? { name: n } : {}]; } },
  { id: 'cmd', name: 'Any command', format: 'Command {$mps.cmd.a$} with {$mps.cmd.p$}', data: [text('cmd.a', 'Command', 'undo'), text('cmd.p', 'Parameters (name=value&…)')],
    run: (d) => {
      const a = String(d['mps.cmd.a'] || '').trim();
      if (!a) return null;
      const x = {};
      for (const [k, v] of new URLSearchParams(String(d['mps.cmd.p'] || ''))) x[k] = v;
      return [a, x];
    } },
];

// Ползунок (connector): громкость музыки / видео 0…100
const CONNECTORS = [
  { id: 'vol', name: 'Volume', format: 'Volume of {$mps.vol.which$}', data: [choice('vol.which', 'Player', keys(PLAYER))],
    run: (d, v) => [`${PLAYER[d['mps.vol.which']] || 'music'}.vol`, { v: String(Math.round(Math.max(0, Math.min(100, Number(v) || 0)))) }] },
];

const onOff = (b) => (b ? 'On' : 'Off');
/* Состояния: значение из состояния программы (ctlapi.js: ctlState) */
const STATES = [
  { id: 'connected', desc: 'Connected to multiplayerSHOW', type: 'choice', values: ['Yes', 'No'], def: 'No', get: (s) => (s ? 'Yes' : 'No') },
  { id: 'frozen', desc: 'Freeze', type: 'choice', values: ['On', 'Off'], def: 'Off', get: (s) => onOff(s && s.frozen) },
  { id: 'hall', desc: 'Output “Hall”', type: 'choice', values: ['On', 'Off'], def: 'Off', get: (s) => onOff(s && s.hall) },
  { id: 'stage', desc: 'Output “Stage”', type: 'choice', values: ['On', 'Off'], def: 'Off', get: (s) => onOff(s && s.stage) },
  { id: 'onscreen', desc: 'On screen (title)', get: (s) => (s && s.live ? s.live.item : (s && (s.bible || s.label)) || '') },
  { id: 'slide', desc: 'Slide number', get: (s) => (s && s.live ? String(s.live.slide) : '') },
  { id: 'count', desc: 'Slides in presentation', get: (s) => (s && s.live ? String(s.live.count) : '') },
  { id: 'slidepos', desc: 'Slide position (2/5)', get: (s) => (s && s.live ? `${s.live.slide}/${s.live.count}` : '') },
  { id: 'part', desc: 'Song part (Verse 1, Chorus…)', get: (s) => (s && s.live ? s.live.part || '' : '') },
  { id: 'nextpart', desc: 'Next song part', get: (s) => (s && s.live && s.live.next ? s.live.next.part || '' : '') },
  { id: 'text', desc: 'Slide text', get: (s) => (s && s.live ? s.live.text || '' : '') },
  { id: 'bible', desc: 'Bible passage on screen', get: (s) => (s && s.bible) || '' },
  { id: 'msg', desc: 'Stage message', get: (s) => (s && s.msg) || '' },
  { id: 'plate', desc: 'Lower third on screen', get: (s) => { const p = s && s.plates; const x = p && p.live && (p.list || []).find((y) => y.id === p.live); return x ? x.name : ''; } },
  { id: 'music.name', desc: 'Music: song', get: (s) => (s && s.music && s.music.name) || '' },
  { id: 'music.play', desc: 'Music playing', type: 'choice', values: ['On', 'Off'], def: 'Off', get: (s) => onOff(s && s.music && s.music.play) },
  { id: 'music.vol', desc: 'Music volume', get: (s) => (s && s.music ? String(s.music.vol) : '') },
  { id: 'video.play', desc: 'Video playing', type: 'choice', values: ['On', 'Off'], def: 'Off', get: (s) => onOff(s && s.video && s.video.play) },
  { id: 'video.vol', desc: 'Video volume', get: (s) => (s && s.video ? String(s.video.vol) : '') },
];
// События — «когда состояние стало…»: для кнопок, которые сами меняют цвет
const EVENTS = ['connected', 'frozen', 'hall', 'stage', 'music.play', 'video.play'].map((id) => {
  const st = STATES.find((x) => x.id === id);
  return { id: P + 'ev.' + id, name: `${st.desc} changes`, format: `When ${st.desc.toLowerCase()} becomes $val`, type: 'communicate', valueType: 'choice', valueChoices: st.values, valueStateId: P + 'st.' + id };
});

// Списки из программы для выпадающих меню (choiceUpdate)
function lists(s) {
  const names = (a) => [...new Set((a || []).map((x) => String(x.name || '')).filter(Boolean))];
  const m = names(s && s.macros);
  const t = names(s && s.timers);
  return {
    'mps.macro.name': m.length ? m : [NONE],
    'mps.timer.name': t.length ? t : [NONE],
    'mps.plate.name': [PLATE_NONE, ...names(s && s.plates && s.plates.list)],
    'mps.clear.what': [...keys(CLEAR), ...names(s && s.layers).map((n) => 'Layer: ' + n)],
  };
}

// entry.tp — описание плагина (Touch Portal API, SDK 6). Без plugin_start_cmd: программа подключается сама
function entry(version) {
  return {
    sdk: 6,
    version: version || 100,
    name: 'multiplayerSHOW',
    id: ID,
    configuration: { colorDark: '#1d2230', colorLight: '#3a4a6b' },
    categories: [{
      id: CAT,
      name: 'multiplayerSHOW',
      imagepath: `%TP_PLUGIN_FOLDER%${ID}/icon.png`,
      actions: ACTIONS.map((a) => ({ id: P + a.id, prefix: 'multiplayerSHOW', name: a.name, type: 'communicate', tryInline: true, format: a.format, data: a.data, hasHoldFunctionality: false })),
      connectors: CONNECTORS.map((c) => ({ id: P + c.id, name: c.name, format: c.format, data: c.data })),
      states: STATES.map((s) => ({ id: P + 'st.' + s.id, type: s.type || 'text', desc: `multiplayerSHOW: ${s.desc}`, default: s.def || '', ...(s.values ? { valueChoices: s.values } : {}) })),
      events: EVENTS,
    }],
  };
}

module.exports = { ID, CAT, P, ACTIONS, CONNECTORS, STATES, EVENTS, NONE, PLATE_NONE, lists, entry };
