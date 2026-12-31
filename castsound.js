'use strict';
/* ---------- Звук трансляций AirPlay и Miracast (Windows, главный процесс) ----------
   Звук приёмники выводят сами, мимо программы, поэтому громкость — «Микшер громкости» Windows для их процессов.
   Выбранное хранит окно (settings.castSound) и присылает сюда; здесь оно держится всё время подключения: новая
   трансляция — новый звуковой поток, и ему громкость ставится заново. Core Audio — тот же код, что в sysmedia.js.
   Помощник (PowerShell) работает, только пока кто-то подключён. Строка ему: «процесс громкость 0|1». */
const { spawn } = require('child_process');
const { PS } = require('./sysmedia');

const PROCS = { airplay: ['uxplay-windows', 'uxplay'], miracast: ['mps-miracast', 'receiver'] };
const SCRIPT = [
  "$ErrorActionPreference='Stop'",
  (PS.match(/Add-Type -TypeDefinition @'[\s\S]*?\n'@/) || [''])[0],
  `$want=@{}
$in=New-Object IO.StreamReader ([Console]::OpenStandardInput())
$rd=$in.ReadLineAsync()
while($true){
  try{foreach($x in [MpsMix]::List()){$w=$want[$x.n];if(!$w){continue}
    if([Math]::Abs($x.v-$w.v) -gt 1){[MpsMix]::Vol($x.n,$w.v);$x.m=0}
    if(($x.m -eq 1) -ne $w.m){[MpsMix]::Mute($x.n,$w.m)}
  }}catch{}
  $t=400
  while($rd.Wait($t)){if($rd.Result -eq $null){exit};$n,$v,$m=$rd.Result.Trim().Split(' ');if($m -ne $null){$want[$n]=@{v=[int]$v;m=($m -eq '1')}};$rd=$in.ReadLineAsync();$t=20}
}`,
].join('\n');

const want = { airplay: null, miracast: null }; // { vol: 0…1, mute } — null: окно ещё не прислало, не трогаем
const live = { airplay: false, miracast: false };
let proc = null;

/** Строки помощнику для подключённых трансляций */
function lines(w = want, on = live) {
  const out = [];
  for (const k of Object.keys(PROCS)) if (on[k] && w[k]) for (const n of PROCS[k]) out.push(`${n} ${Math.round(w[k].vol * 100)} ${w[k].mute ? 1 : 0}`);
  return out;
}
function clean(x) {
  const o = x && typeof x === 'object' ? x : {};
  const v = o.vol == null ? 1 : Number(o.vol);
  return { vol: Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1, mute: !!o.mute };
}
function sync() {
  if (process.platform !== 'win32') return;
  const l = lines();
  if (!l.length) { stop(); return; }
  if (!proc) {
    const p = proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')],
      { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
    p.stdin.on('error', () => { /* закрылся */ });
    const gone = () => { if (proc === p) proc = null; }; // поднимется при следующем подключении или смене громкости
    p.on('exit', gone);
    p.on('error', gone);
  }
  try { proc.stdin.write(l.join('\n') + '\n'); } catch { /* закрылся */ }
}
function set(all) {
  for (const k of Object.keys(PROCS)) if (all && all[k]) want[k] = clean(all[k]);
  sync();
}
function connected(kind, on) {
  if (live[kind] === !!on) return;
  live[kind] = !!on;
  sync();
}
function stop() {
  const p = proc;
  proc = null;
  if (p) try { p.stdin.end(); p.kill(); } catch { /* уже нет */ }
}
module.exports = { set, connected, stop, lines, clean, SCRIPT };
