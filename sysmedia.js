'use strict';
/* ---------- Музыка других программ (Windows): браузер с YouTube, Spotify и т. п. ----------
   Windows сама собирает «что сейчас играет» у всех программ (то же видно в плашке громкости):
   название, исполнитель, обложка, время, команды — GlobalSystemMediaTransportControlsSessionManager;
   громкость программы — «Микшер громкости» (Core Audio, ISimpleAudioVolume).
   Без своих модулей: один фоновый PowerShell, как в sysvol.js. Работает, только пока его слушают (watch).
   Ответы — JSON по строке: { s: [играющие], a: [громкости программ] } — только когда что-то поменялось;
   { art: id, d: base64 } — обложка; { ok: 0|1 } — приняла ли программа команду.
   Команды — по строке: c <play|pause|next|prev> <id> · p <мс> <id> · v <0..100> <программа> · m <0|1> <программа>.
   Осторожно: PowerShell не различает регистр — $AT и $at одна и та же переменная.
   Очередь «что дальше» Windows не отдаёт — есть только команда «следующая». */
const { spawn } = require('child_process');

const PS = String.raw`
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;using System.Collections.Generic;using System.Diagnostics;using System.Runtime.InteropServices;
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"),InterfaceType(1)] interface ISVol{int Set(float v,ref Guid c);int Get(out float v);int SetM(bool m,ref Guid c);int GetM(out bool m);}
[Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"),InterfaceType(1)] interface ICtl2{int GetState(out int s);int b();int c();int d();int e();int f();int g();int h();int i();int j();int k();int Pid(out uint p);}
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"),InterfaceType(1)] interface ISEnum{int Count(out int n);int Item(int i,[MarshalAs(UnmanagedType.IUnknown)]out object o);}
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"),InterfaceType(1)] interface IMgr2{int a();int b();int Enum(out ISEnum e);}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"),InterfaceType(1)] interface IDev{int Activate(ref Guid id,int c,IntPtr p,[MarshalAs(UnmanagedType.IUnknown)]out object o);}
[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"),InterfaceType(1)] interface IDevs{int Count(out int n);int Item(int i,out IDev d);}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"),InterfaceType(1)] interface IDevEnum{int All(int flow,int mask,out IDevs d);}
[ComImport,Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DevEnumCom{}
public class MpsApp{public string n;public int v;public int m;public int a;}
public static class MpsMix{
  static Dictionary<uint,string> names=new Dictionary<uint,string>();
  static string Name(uint p){string s;if(names.TryGetValue(p,out s))return s;try{using(var x=Process.GetProcessById((int)p))s=x.ProcessName.ToLowerInvariant();}catch{s="";}if(names.Count>300)names.Clear();names[p]=s;return s;}
  static void Each(Action<string,int,ISVol> fn){
    var en=(IDevEnum)(object)new DevEnumCom();IDevs ds;int n;if(en.All(0,1,out ds)!=0)return;ds.Count(out n);
    for(int i=0;i<n;i++){try{IDev d;ds.Item(i,out d);var g=typeof(IMgr2).GUID;object o;if(d.Activate(ref g,23,IntPtr.Zero,out o)!=0)continue;
      ISEnum e;((IMgr2)o).Enum(out e);int k;e.Count(out k);
      for(int j=0;j<k;j++){object s;e.Item(j,out s);uint p;int st;((ICtl2)s).Pid(out p);((ICtl2)s).GetState(out st);if(p==0||st==2)continue;fn(Name(p),st,(ISVol)s);}
    }catch{}}}
  public static MpsApp[] List(){var r=new Dictionary<string,MpsApp>();
    Each((n,st,v)=>{if(n=="")return;float f;bool m;v.Get(out f);v.GetM(out m);MpsApp x;if(r.TryGetValue(n,out x)&&(x.a==1||st!=1))return;r[n]=new MpsApp{n=n,v=(int)Math.Round(f*100),m=m?1:0,a=st==1?1:0};});
    var l=new List<MpsApp>(r.Values);l.Sort((a,b)=>string.CompareOrdinal(a.n,b.n));return l.ToArray();}
  public static void Vol(string app,int p){Each((n,st,v)=>{var g=Guid.Empty;if(n==app){v.Set(Math.Max(0,Math.Min(100,p))/100f,ref g);v.SetM(false,ref g);}});}
  public static void Mute(string app,bool on){Each((n,st,v)=>{var g=Guid.Empty;if(n==app)v.SetM(on,ref g);});}
}
'@
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$utf=New-Object Text.UTF8Encoding $false
$out=New-Object IO.StreamWriter ([Console]::OpenStandardOutput()),$utf;$out.AutoFlush=$true
$in=New-Object IO.StreamReader ([Console]::OpenStandardInput()),$utf
function Say($o){$out.WriteLine((ConvertTo-Json $o -Compress -Depth 4))}
$MT=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$PT=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
$ST=[Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
$AsTask=([WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation${'`'}1'})[0]
$AS=[IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead',[type[]]@([Windows.Storage.Streams.IInputStream,Windows.Storage.Streams,ContentType=WindowsRuntime]))
function Aw($op,$t){$k=$AsTask.MakeGenericMethod($t).Invoke($null,@($op));if(!$k.Wait(3000)){throw 'timeout'};$k.Result}
$mgr=Aw ($MT::RequestAsync()) $MT
$last='';$pos=@{};$art=@{};$map=@{}
function Art($id,$p,$key){
  $a=$art[$id];if(!$a -or $a.k -ne $key){$a=@{k=$key;n=0;d=$(if($a){$a.d}else{''})};$art[$id]=$a}
  $a.n++;if($a.n -notin 1,3,6,12){return}
  $d=''
  try{if($p.Thumbnail){$s=Aw ($p.Thumbnail.OpenReadAsync()) $ST;$r=$AS.Invoke($null,@($s));$b=New-Object IO.MemoryStream;$r.CopyTo($b);$r.Dispose();if($b.Length -lt 900000){$d=[Convert]::ToBase64String($b.ToArray())}}}catch{if($a.n -lt 12){return}}
  if($d -eq '' -and $a.n -lt 6){return}
  if($d -ne $a.d){$a.d=$d;Say @{art=$id;d=$d}}
}
function Poll{
  $l=@();$script:map=@{};$jump=$false;$now=[DateTimeOffset]::Now
  foreach($s in $mgr.GetSessions()){try{
    $id=$s.SourceAppUserModelId;$q=2;while($map[$id]){$id=$s.SourceAppUserModelId+'#'+$q;$q++}
    $map[$id]=$s;$i=$s.GetPlaybackInfo();$c=$i.Controls;$t=$s.GetTimelineProperties();$p=Aw ($s.TryGetMediaPropertiesAsync()) $PT
    $stt=[int]$i.PlaybackStatus;$play=$stt -eq 4 -or ($stt -in 1,2 -and $pos[$id].play);$d=($t.EndTime-$t.StartTime).TotalMilliseconds;$at=($t.Position-$t.StartTime).TotalMilliseconds
    $rate=1;if($i.PlaybackRate){$rate=$i.PlaybackRate}
    if($play -and $t.LastUpdatedTime.Year -gt 2000){$at+=($now-$t.LastUpdatedTime).TotalMilliseconds*$rate};if($d -gt 0){$at=[Math]::Min($at,$d)};$at=[Math]::Max(0,$at)
    $o=$pos[$id];$exp=0;if($o){$exp=$o.at;if($o.play){$exp+=($now-$o.w).TotalMilliseconds*$rate;if($d -gt 0){$exp=[Math]::Min($exp,$d)}}}
    if(!$o -or [Math]::Abs($exp-$at) -gt 1200){$jump=$true}
    $pos[$id]=@{at=$at;w=$now;play=$play}
    $l+=[ordered]@{id=$id;t=[string]$p.Title;by=[string]$p.Artist;al=[string]$p.AlbumTitle;play=$play;d=[long]$d;rate=$rate;can=[ordered]@{play=[bool]($c.IsPlayEnabled -or $c.IsPlayPauseToggleEnabled);pause=[bool]($c.IsPauseEnabled -or $c.IsPlayPauseToggleEnabled);next=[bool]$c.IsNextEnabled;prev=[bool]$c.IsPreviousEnabled;seek=[bool]$c.IsPlaybackPositionEnabled}}
    Art $id $p ($p.Title+'|'+$p.Artist)
  }catch{}}
  $v=@();if($l.Count){$v=@([MpsMix]::List())}
  $k=ConvertTo-Json @($l,$v) -Compress -Depth 4
  if($k -ne $last -or $jump){$script:last=$k;foreach($x in $l){$x.at=[long]$pos[$x.id].at};Say @{s=@($l);a=@($v)}}
  $l.Count
}
function Cmd($x){
  $c,$a,$id=$x.Trim().Split(' ',3)
  if($c -eq 'v'){[MpsMix]::Vol($id,[int]$a);return}
  if($c -eq 'm'){[MpsMix]::Mute($id,$a -eq '1');return}
  $s=$map[$id];if(!$s){Say @{ok=0};return}
  $op=switch("$c$(if($c -eq 'c'){$a})"){'cplay'{$s.TryPlayAsync()}'cpause'{$s.TryPauseAsync()}'cnext'{$s.TrySkipNextAsync()}'cprev'{$s.TrySkipPreviousAsync()}'p'{$s.TryChangePlaybackPositionAsync([long]$a*10000)}}
  Say @{ok=[int](Aw $op ([bool]))}
}
$hot=[DateTime]::MinValue
$rd=$in.ReadLineAsync()
while($true){
  $n=0;try{$n=Poll}catch{};if($n){$hot=[DateTime]::Now}
  $wait=if($n){800}elseif(([DateTime]::Now-$hot).TotalSeconds -lt 20){300}else{2500}
  while($rd.Wait($wait)){if($rd.Result -eq $null){exit};try{Cmd $rd.Result}catch{};$rd=$in.ReadLineAsync();$wait=150}
}
`;

// Программа по её имени в Windows (AppUserModelId): надпись и имена процессов для громкости
const KNOWN = [
  [/spotify/i, 'Spotify', ['spotify']],
  [/^(msedge|microsoft\.microsoftedge|microsoftedge)/i, 'Edge', ['msedge']],
  [/^chrome/i, 'Chrome', ['chrome']],
  [/^(firefox|308046B0AF4A39CB)/i, 'Firefox', ['firefox']],
  [/^opera/i, 'Opera', ['opera', 'opera_gx']],
  [/^brave/i, 'Brave', ['brave']],
  [/^vivaldi/i, 'Vivaldi', ['vivaldi']],
  [/yandex.*(music|музыка)|(music|музыка).*yandex|яндекс.*музыка/i, 'Яндекс Музыка', ['яндекс музыка', 'yandexmusic', 'y.music']],
  [/^yandex/i, 'Яндекс Браузер', ['browser']],
  [/zunemusic/i, 'Media Player', ['microsoft.media.player']],
  [/applemusic/i, 'Apple Music', ['applemusic']],
  [/itunes/i, 'iTunes', ['itunes']],
  [/vlc/i, 'VLC', ['vlc']],
];
function appOf(id) {
  const s = String(id || '').replace(/#\d+$/, '');
  const k = KNOWN.find(([re]) => re.test(s));
  if (k) return { app: k[1], procs: k[2] };
  // «C:\…\Player.exe», «Издатель.Программа_хеш!App» → «Player», «Программа»
  const pack = /^([^!]+)_[a-z0-9]{13}!/i.exec(s);
  const stem = pack ? pack[1].split('.').pop() : s.split(/[\\/]/).pop().replace(/\.exe$/i, '');
  return { app: stem || 'Программа', procs: [stem.toLowerCase()] };
}
/* Переключили песню — браузер на несколько секунд пропадает из списка Windows. Плеер при этом остаётся: без названия
   и времени, но кнопки и громкость работают. Не вернулась за GONE_MS — программу закрыли, плеер убираем */
const GONE_MS = 15000;
function keepGone(list, was, now = Date.now()) {
  const out = list.slice();
  for (const s of was) {
    if (out.some((y) => y.id === s.id) || (s.gone && now - s.gone > GONE_MS)) continue;
    out.push({ ...s, gone: s.gone || now, title: '', artist: '', album: '', t: 0, d: 0, at: now });
  }
  return out;
}
/** Строка помощника → то, что показывает окно; own — имя нашей программы: свою музыку сюда не берём */
function shape(x, own, now = Date.now()) {
  const list = Array.isArray(x.s) ? x.s : [];
  const mix = Array.isArray(x.a) ? x.a : [];
  return list.filter((s) => s && s.id && String(s.id).replace(/#\d+$/, '') !== own).map((s) => {
    const a = appOf(s.id);
    const m = mix.find((v) => a.procs.includes(v.n));
    return {
      id: s.id, app: a.app, title: s.t || '', artist: s.by || '', album: s.al || '',
      play: !!s.play, d: Number(s.d) > 0 ? s.d / 1000 : 0, t: (Number(s.at) || 0) / 1000, rate: Number(s.rate) || 1, at: now,
      can: s.can || {}, vol: m ? m.v / 100 : null, mute: !!(m && m.m), proc: m ? m.n : '',
    };
  });
}

let proc = null, want = false, buf = '', send = null, own = '', state = [], fails = 0, retry = null, goneT = null;
const pend = new Map(); // id → команда, нажатая, пока программы не было в списке: выполнится, когда вернётся
const arts = new Map(); // id → data:URL обложки

// Место в песне — на момент отправки: часы второго компьютера могут идти иначе
function emit() {
  const now = Date.now();
  if (send) send({ list: state.map(({ at, ...s }) => ({ ...s, t: s.t + (s.play ? ((now - at) / 1000) * s.rate : 0) })) });
}
/** Всё, что известно, — ещё раз: окно перезагрузили, подключился второй компьютер */
function again() {
  if (process.platform !== 'win32') return false;
  emit();
  for (const [art, url] of arts) if (send) send({ art, url });
  return want;
}
function take(line) {
  let x;
  try { x = JSON.parse(line); } catch { return; }
  if (x.art) {
    const mime = /^iVBOR/.test(x.d) ? 'png' : /^UklGR/.test(x.d) ? 'webp' : /^Qk/.test(x.d) ? 'bmp' : 'jpeg';
    const url = x.d ? `data:image/${mime};base64,${x.d}` : '';
    if (url) arts.set(x.art, url); else arts.delete(x.art);
    if (send && x.art !== own) send({ art: x.art, url });
    return;
  }
  if ('ok' in x) { if (!x.ok && send) send({ refused: true }); return; }
  if (!x.s) return;
  fails = 0;
  state = keepGone(shape(x, own), state);
  for (const [id, p] of pend) {
    const s = state.find((y) => y.id === id);
    if (s && s.gone) continue;
    pend.delete(id);
    if (s && Date.now() - p.at < GONE_MS) put(`c ${p.c} ${id}`);
  }
  settle();
}
// Показать; кто-то пропал — через секунду проверить, не пора ли его убрать
function settle() {
  clearTimeout(goneT);
  for (const id of arts.keys()) if (!state.some((s) => s.id === id)) arts.delete(id);
  emit();
  const old = state.filter((s) => s.gone).map((s) => s.gone);
  if (old.length) goneT = setTimeout(() => { state = keepGone(state.filter((s) => !s.gone), state); settle(); }, Math.max(100, Math.min(...old) + GONE_MS + 50 - Date.now()));
}
function start() {
  if (proc || !want) return;
  const p = proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  buf = '';
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', (d) => {
    if (p !== proc) return;
    buf += d;
    let k;
    while ((k = buf.indexOf('\n')) >= 0) { take(buf.slice(0, k)); buf = buf.slice(k + 1); }
  });
  p.stdin.on('error', () => { /* помощник закрылся — ниже 'exit' */ });
  const gone = () => {
    if (p !== proc) return;
    proc = null;
    if (state.length) { state = []; emit(); }
    // Упал — поднять ещё раз, но не бесконечно (старая Windows, запрет PowerShell)
    if (want && ++fails < 4) retry = setTimeout(start, 5000 * fails);
  };
  p.on('exit', gone);
  p.on('error', gone);
}
function stop() {
  want = false;
  clearTimeout(retry);
  const p = proc;
  proc = null;
  state = [];
  arts.clear();
  pend.clear();
  clearTimeout(goneT);
  if (p) try { p.stdin.end(); p.kill(); } catch { /* уже нет */ }
}

const put = (s) => { if (proc) try { proc.stdin.write(s + '\n'); } catch { /* закрылся */ } };
const num = (v, a, b) => Math.max(a, Math.min(b, Math.round(Number(v) || 0)));
/** Команда из окна; id и программа — только из того, что сейчас играет */
function cmd(x) {
  const s = x && state.find((y) => y.id === x.id);
  if (!s) return;
  if (['play', 'pause', 'next', 'prev'].includes(x.c)) {
    if (s.gone) pend.set(s.id, { c: x.c, at: Date.now() }); else put(`c ${x.c} ${s.id}`);
  }
  if (x.c === 'seek') put(`p ${num(x.v * 1000, 0, s.d * 1000)} ${s.id}`);
  if (x.c === 'vol' && s.proc) put(`v ${num(x.v * 100, 0, 100)} ${s.proc}`);
  if (x.c === 'mute' && s.proc) put(`m ${x.v ? 1 : 0} ${s.proc}`);
}
/** Слушать или нет; fn получает { list } | { art, url } | { refused } */
function watch(on, appId, fn) {
  if (process.platform !== 'win32') return false;
  if (!on) { stop(); return true; }
  own = appId; send = fn; want = true; fails = 0;
  start();
  return again();
}
module.exports = { watch, again, cmd, stop, appOf, shape, keepGone, PS };
