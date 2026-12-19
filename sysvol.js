'use strict';
/* ---------- Громкость системы (Windows; на Mac — AppleScript в macsys.js): общий регулятор звука компьютера ----------
   Для кнопок громкости планшета («MP Планшет») и пульта: меняет громкость устройства вывода по умолчанию,
   как ползунок в трее Windows. Без своих модулей: один фоновый PowerShell с Core Audio (IAudioEndpointVolume),
   запускается при первом обращении и держится, пока программа работает. Команды — по строке:
   g — узнать, d <±число> — шаг в процентах (громче — и звук включается), s <0..100> — поставить, m — без звука / со звуком.
   Ответ — строка «громкость mute», например «45 0». */
const { spawn } = require('child_process');

const PS = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float fLevel, Guid ctx);
  int j();
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int k(); int l(); int m(); int n();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid ctx);
  int GetMute(out bool pbMute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid id, int clsCtx, IntPtr p, out IAudioEndpointVolume aev); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f(); int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ep); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCom { }
public static class MpsVol {
  static IAudioEndpointVolume V() {
    var en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
    IMMDevice dev; Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(0, 1, out dev));
    IAudioEndpointVolume v; var id = typeof(IAudioEndpointVolume).GUID;
    Marshal.ThrowExceptionForHR(dev.Activate(ref id, 23, IntPtr.Zero, out v));
    return v;
  }
  public static string Run(string cmd) {
    var v = V();
    float lv; Marshal.ThrowExceptionForHR(v.GetMasterVolumeLevelScalar(out lv));
    bool mu; Marshal.ThrowExceptionForHR(v.GetMute(out mu));
    int cur = (int)Math.Round(lv * 100);
    if (cmd.StartsWith("d ") || cmd.StartsWith("s ")) {
      int n = int.Parse(cmd.Substring(2).Trim());
      int nv = cmd[0] == 'd' ? cur + n : n;
      if (cmd[0] == 'd' && n != 0) nv = (int)(Math.Round((cur + n) / (double)Math.Abs(n)) * Math.Abs(n));
      nv = Math.Max(0, Math.Min(100, nv));
      Marshal.ThrowExceptionForHR(v.SetMasterVolumeLevelScalar(nv / 100f, Guid.Empty));
      if (mu && (n > 0 || cmd[0] == 's')) { Marshal.ThrowExceptionForHR(v.SetMute(false, Guid.Empty)); mu = false; }
      cur = nv;
    } else if (cmd == "m") {
      mu = !mu; Marshal.ThrowExceptionForHR(v.SetMute(mu, Guid.Empty));
    }
    return cur + " " + (mu ? 1 : 0);
  }
}
'@
[Console]::Out.WriteLine('ready')
while ($true) {
  $l = [Console]::In.ReadLine()
  if ($l -eq $null) { break }
  try { [Console]::Out.WriteLine([MpsVol]::Run($l.Trim())) } catch { [Console]::Out.WriteLine('err ' + ($_.Exception.Message -replace '\s+', ' ')) }
}
`;

let proc = null, buf = '', waiters = [], chain = Promise.resolve();

function start() {
  if (proc) return proc;
  const enc = Buffer.from(PS, 'utf16le').toString('base64');
  proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (d) => {
    buf += d;
    let k;
    while ((k = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, k).trim();
      buf = buf.slice(k + 1);
      const w = waiters.shift();
      if (w) w(line);
    }
  });
  proc.stderr.on('data', () => { /* предупреждения PowerShell — не ответ */ });
  const gone = () => { proc = null; buf = ''; for (const w of waiters.splice(0)) w('err Звук компьютера недоступен'); };
  proc.on('exit', gone);
  proc.on('error', gone);
  waiters.push(() => { /* «ready» — сборка закончилась */ });
  return proc;
}

function line(cmd) {
  return new Promise((ok) => {
    const p = start();
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; const i = waiters.indexOf(fin); if (i >= 0) waiters.splice(i, 1); ok('err Нет ответа от звука Windows'); } }, 15000);
    function fin(s) { if (done) return; done = true; clearTimeout(t); ok(s); }
    waiters.push(fin);
    try { p.stdin.write(cmd + '\n'); } catch { fin('err Звук компьютера недоступен'); }
  });
}

/** Команда звуку Windows по очереди; ответ — { v: 0..100, mute } или исключение с понятным текстом */
function run(cmd) {
  if (process.platform === 'darwin') return runMac(cmd);
  if (process.platform !== 'win32') return Promise.reject(new Error('Громкость системы — только на Windows и Mac'));
  const r = chain.then(() => line(cmd));
  chain = r.catch(() => {});
  return r.then((s) => {
    const m = /^(\d+) ([01])$/.exec(s);
    if (!m) throw new Error(String(s).replace(/^err\s*/, '') || 'Звук компьютера недоступен');
    return { v: Number(m[1]), mute: m[2] === '1' };
  });
}

// Mac: те же команды через AppleScript (macsys.js), по очереди
function runMac(cmd) {
  const { volume } = require('./macsys');
  const r = chain.then(async () => {
    const [c, a] = cmd.split(' ');
    if (c === 'g' || c === 'm') return volume(c);
    if (c === 's') return volume('s', Number(a));
    const n = Number(a); // d: шаг, громкость кратна шагу; громче — и звук включается
    const cur = await volume('g');
    const nv = Math.max(0, Math.min(100, n ? Math.round((cur.v + n) / Math.abs(n)) * Math.abs(n) : cur.v));
    return volume(n > 0 ? 's' : 'v', nv);
  });
  chain = r.catch(() => {});
  return r;
}

const num = (x, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(x) || 0)));
module.exports = {
  get: () => run('g'),
  step: (d) => run('d ' + num(d, -100, 100)),
  set: (v) => run('s ' + num(v, 0, 100)),
  mute: () => run('m'),
  stop() { if (proc) try { proc.stdin.end(); proc.kill(); } catch { /* уже нет */ } proc = null; },
};
