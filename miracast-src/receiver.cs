/* ===== Свой приёмник Miracast (31.12.2026) =====
   Windows.Media.Miracast.MiracastReceiver: без приложения «Беспроводной дисплей», его рамки и кнопки на панели задач.
   Кадры: MediaPlayer (frame server) → текстура D3D11 → окно за краем мониторов; окно берёт программа (cast.js), как у AirPlay.
   Без окна через HTTP/JPEG пробовали: лишняя работа процессору, а <img> с MJPEG браузер через время молча бросает.
   mps-miracast.exe          — ждать подключения
   mps-miracast.exe <видео>  — то же на файле, без Miracast, без звука, по кругу (проверка)
   Наружу (stdout, UTF-8, по строке): wait <имя компьютера> · pin <код> · on <имя> · ready <hwnd> <ш> <в> · off · hidden ·
     fail <причина> · stat <кадров/с> <самая длинная пауза, мс> · alive (раз в 5 с) · log <текст>
   Внутрь (stdin): drop — отключить того, кто подключён; конец ввода — программа закрылась, выходим.
   Сборка: miracast-src\build.cmd → miracast\mps-miracast.exe (csc.exe есть в каждой Windows; C# 5) */
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Windows.Graphics.DirectX.Direct3D11;
using Windows.Media.Core;
using Windows.Media.Miracast;
using Windows.Media.Playback;

static class D3D {
  [DllImport("d3d11.dll")] static extern int D3D11CreateDevice(IntPtr a, int type, IntPtr sw, uint flags, IntPtr lv, uint n, uint sdk, out IntPtr dev, IntPtr got, out IntPtr ctx);
  [DllImport("d3d11.dll")] static extern int CreateDirect3D11SurfaceFromDXGISurface(IntPtr s, out IntPtr o);
  [StructLayout(LayoutKind.Sequential)] struct Desc { public uint W, H, Mips, Arr, Fmt, Samp, Qual, Usage, Bind, Cpu, Misc; }
  [StructLayout(LayoutKind.Sequential)] struct Chain { public uint W, H, Fmt; public int Stereo; public uint Samp, Qual, Usage, Count, Scaling, Swap, Alpha, Flags; }
  delegate int CreateTex(IntPtr t, ref Desc d, IntPtr init, out IntPtr tex);
  delegate void CopyRes(IntPtr t, IntPtr dst, IntPtr src);
  delegate int GetOut(IntPtr t, out IntPtr o);
  delegate int GetParent(IntPtr t, ref Guid iid, out IntPtr o);
  delegate int ForHwnd(IntPtr t, IntPtr dev, IntPtr hwnd, ref Chain d, IntPtr fs, IntPtr lim, out IntPtr chain);
  delegate int PresentF(IntPtr t, uint sync, uint flags);
  delegate int GetBuf(IntPtr t, uint i, ref Guid iid, out IntPtr o);
  delegate int Resize(IntPtr t, uint n, uint w, uint h, uint fmt, uint flags);
  static T F<T>(IntPtr o, int i) { return (T)(object)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(o), i * IntPtr.Size), typeof(T)); }
  static void Ok(int hr, string what) { if (hr < 0) throw new Exception(what + " 0x" + hr.ToString("X8")); }
  static IntPtr dev, ctx, tex, chain, back;
  static CopyRes copy; static PresentF present;
  public static IDirect3DSurface Surface; public static int W, H;
  static IntPtr Qi(IntPtr o, string id, string what) { IntPtr r; var g = new Guid(id); Ok(Marshal.QueryInterface(o, ref g, out r), what); return r; }

  static void Init(IntPtr hwnd, int w, int h) {
    Ok(D3D11CreateDevice(IntPtr.Zero, 1, IntPtr.Zero, 0x20 | 0x800, IntPtr.Zero, 0, 7, out dev, IntPtr.Zero, out ctx), "D3D11CreateDevice");
    copy = F<CopyRes>(ctx, 47);
    IntPtr dx = Qi(dev, "54ec77fa-1377-44e6-8c32-88fd5f44c84c", "IDXGIDevice"), ad, fa;
    Ok(F<GetOut>(dx, 7)(dx, out ad), "GetAdapter");
    var g = new Guid("50c83a1c-e072-4c48-87b0-3630fa36a6d0");
    Ok(F<GetParent>(ad, 6)(ad, ref g, out fa), "IDXGIFactory2");
    var c = new Chain { W = (uint)w, H = (uint)h, Fmt = 87, Samp = 1, Usage = 0x20, Count = 2, Scaling = 0, Swap = 4, Alpha = 3 }; // FLIP_DISCARD, без прозрачности
    Ok(F<ForHwnd>(fa, 15)(fa, dev, hwnd, ref c, IntPtr.Zero, IntPtr.Zero, out chain), "CreateSwapChainForHwnd");
    present = F<PresentF>(chain, 8);
    Marshal.Release(fa); Marshal.Release(ad); Marshal.Release(dx);
  }
  public static void Size(IntPtr hwnd, int w, int h) {
    if (w == W && h == H && Surface != null) return;
    if (back != IntPtr.Zero) { Marshal.Release(back); back = IntPtr.Zero; }
    if (tex != IntPtr.Zero) { Marshal.Release(tex); tex = IntPtr.Zero; Surface = null; }
    if (dev == IntPtr.Zero) Init(hwnd, w, h); else Ok(F<Resize>(chain, 13)(chain, 0, (uint)w, (uint)h, 0, 0), "ResizeBuffers");
    var d = new Desc { W = (uint)w, H = (uint)h, Mips = 1, Arr = 1, Fmt = 87, Samp = 1, Bind = 0x28 };
    Ok(F<CreateTex>(dev, 5)(dev, ref d, IntPtr.Zero, out tex), "CreateTexture2D");
    var g = new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c");
    Ok(F<GetBuf>(chain, 9)(chain, 0, ref g, out back), "GetBuffer");
    IntPtr ds = Qi(tex, "cafcb56c-6ac3-4889-bf47-9e23bbd260ec", "IDXGISurface"), o;
    Ok(CreateDirect3D11SurfaceFromDXGISurface(ds, out o), "surface"); Marshal.Release(ds);
    Surface = (IDirect3DSurface)Marshal.GetObjectForIUnknown(o); Marshal.Release(o);
    W = w; H = h;
  }
  public static void Show() { copy(ctx, back, tex); Ok(present(chain, 0, 0), "Present"); }
}

/** Окно с картинкой: без рамки, без кнопки на панели задач, без фокуса, за краем всех мониторов. Прятать нельзя — захват встанет */
class Win : Form {
  public Win() { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None; Text = "MP Show Miracast"; SetStyle(ControlStyles.Opaque | ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint, true); }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle = (p.ExStyle | 0x08000080) & ~0x40000; return p; } } // NOACTIVATE | TOOLWINDOW
  protected override void OnPaint(PaintEventArgs e) { }
  protected override void OnPaintBackground(PaintEventArgs e) { }
}

static class Program {
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint fl);
  const int OFF = -30000;
  const int HOLD = 30000; // связь оборвалась: столько держим последний кадр — вдруг подключатся снова
  static readonly object gate = new object();
  static readonly Stopwatch clock = Stopwatch.StartNew();
  static Win win; static IntPtr hwnd;
  static MediaPlayer player; static MiracastReceiverConnection conn; static MediaSource source;
  static bool first; static int count; static double lastFrame, lastStat, maxGap;
  static System.Windows.Forms.Timer hold;

  static readonly object outLock = new object();
  static void Say(string s) { lock (outLock) { try { Console.WriteLine(s.Replace('\r', ' ').Replace('\n', ' ')); Console.Out.Flush(); } catch { } } }
  static void Ui(Action a) { try { win.BeginInvoke(a); } catch { } }

  static void Play(MediaSource src, bool test) {
    StopPlayer();
    var p = new MediaPlayer { IsVideoFrameServerEnabled = true, RealTimePlayback = true, IsLoopingEnabled = test, IsMuted = test };
    try { p.CommandManager.IsEnabled = false; } catch { } // не показывать себя в проигрывателе Windows — его читает sysmedia.js
    p.VideoFrameAvailable += (o, e) => {
      try {
        lock (gate) {
          if (player != p) return;
          int w = (int)o.PlaybackSession.NaturalVideoWidth, h = (int)o.PlaybackSession.NaturalVideoHeight;
          if (w < 2 || h < 2) return;
          bool sized = w != D3D.W || h != D3D.H;
          if (sized) SetWindowPos(hwnd, new IntPtr(1), OFF, OFF, w, h, 0x4010);
          D3D.Size(hwnd, w, h);
          o.CopyFrameToVideoSurface(D3D.Surface);
          D3D.Show();
          double t = clock.Elapsed.TotalMilliseconds;
          if (first || sized) { first = false; Ui(() => { hold.Stop(); if (!win.Visible) win.Show(); SetWindowPos(hwnd, new IntPtr(1), OFF, OFF, w, h, 0x4050); Say("ready " + hwnd.ToInt64() + " " + w + " " + h); }); }
          if (lastFrame > 0) maxGap = Math.Max(maxGap, t - lastFrame);
          lastFrame = t; count++;
          if (lastStat == 0) { lastStat = t; count = 0; }
          else if (t - lastStat > 5000) { Say("stat " + Math.Round(count * 1000 / (t - lastStat)) + " " + Math.Round(maxGap)); lastStat = t; count = 0; maxGap = 0; }
        }
      } catch (Exception x) { Say("log кадр: " + x.Message); }
    };
    p.MediaFailed += (o, e) => Say("log видео: " + e.Error + " " + e.ErrorMessage);
    lock (gate) { first = true; lastFrame = lastStat = maxGap = 0; count = 0; player = p; }
    p.Source = src;
    p.Play();
  }
  static void StopPlayer() {
    MediaPlayer p; lock (gate) { p = player; player = null; }
    if (p != null) try { p.Source = null; p.Dispose(); } catch { }
  }
  static void Hide() { hold.Stop(); if (win.Visible) win.Hide(); Say("hidden"); }

  static void Drop() {
    var c = conn;
    if (c != null) try { c.Disconnect(MiracastReceiverDisconnectReason.Finished); } catch (Exception x) { Say("log отключение: " + x.Message); }
    Ui(Hide);
  }
  static void Read() {
    try { string l; while ((l = Console.In.ReadLine()) != null) if (l.Trim() == "drop") Drop(); } catch { }
    var c = conn; if (c != null) try { c.Disconnect(MiracastReceiverDisconnectReason.Finished); Thread.Sleep(200); } catch { }
    Environment.Exit(0);
  }

  static readonly List<object> live = new List<object>(); // пока идёт приём, сборщик мусора не должен забрать эти объекты
  static void Listen() {
    try {
      var r = new MiracastReceiver();
      var s = r.CreateSession(null);
      live.Add(r); live.Add(s);
      s.AllowConnectionTakeover = false; // чужой телефон не перехватит идущую трансляцию
      s.ConnectionCreated += (o, e) => { conn = e.Connection; if (!string.IsNullOrEmpty(e.Pin)) Say("pin " + e.Pin); Say("on " + e.Connection.Transmitter.Name); };
      s.MediaSourceCreated += (o, e) => { source = e.MediaSource; try { Play(e.MediaSource, false); } catch (Exception x) { Say("log плеер: " + x.Message); } };
      s.Disconnected += (o, e) => { StopPlayer(); conn = null; source = null; Say("off"); Ui(() => { hold.Stop(); if (win.Visible) hold.Start(); }); };
      var st = s.Start();
      if (st.Status != MiracastReceiverSessionStartStatus.Success) { Say("fail " + st.Status + (st.ExtendedError == null ? "" : " " + st.ExtendedError.Message)); Environment.Exit(3); }
      Say("wait " + r.GetCurrentSettings().FriendlyName);
    } catch (Exception x) { Say("fail " + x.GetType().Name + " " + x.Message); Environment.Exit(3); }
  }

  [STAThread] static void Main(string[] args) {
    SetProcessDpiAwarenessContext(new IntPtr(-4)); // PerMonitorV2: иначе Windows растягивает окно под масштаб монитора
    var u8 = new UTF8Encoding(false);
    Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), u8)); Console.SetIn(new StreamReader(Console.OpenStandardInput(), u8));
    win = new Win(); win.SetBounds(OFF, OFF, 1920, 1080); hwnd = win.Handle;
    hold = new System.Windows.Forms.Timer { Interval = HOLD }; hold.Tick += (o, e) => Hide();
    var beat = new System.Windows.Forms.Timer { Interval = 5000 }; beat.Tick += (o, e) => Say("alive"); beat.Start();
    new Thread(Read) { IsBackground = true }.Start();
    if (args.Length > 0) { Say("wait test"); Say("on Test"); source = MediaSource.CreateFromUri(new Uri(Path.GetFullPath(args[0]))); Play(source, true); }
    else { var t = new Thread(Listen) { IsBackground = true }; t.SetApartmentState(ApartmentState.MTA); t.Start(); }
    Application.Run();
  }
}
