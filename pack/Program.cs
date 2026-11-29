using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace NoelPortable
{
    /// <summary>
    /// 圣诞树 · 极光夜 —— 便携版单文件程序。
    /// 前端产物（dist 全部文件）以嵌入资源的形式编译进 exe，
    /// 运行时在 127.0.0.1 起一个极简 HTTP 服务器并自动打开浏览器。
    /// 之所以必须走 http 而不是 file://：浏览器禁止 file:// 加载 wasm 与 tflite 模型，
    /// 手势识别会直接失效；localhost 同时属于安全上下文，摄像头也能正常授权。
    /// </summary>
    static class Program
    {
        const string MutexName = "NoelTreePortable.Run.v1";
        const string PortFileName = "noel-tree-portable.port";

        static readonly Assembly Self = Assembly.GetExecutingAssembly();
        static readonly Dictionary<string, byte[]> AssetCache = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        static readonly object CacheLock = new object();
        static int listenPort;

        [STAThread]
        static void Main()
        {
            bool isFirst;
            using (Mutex mutex = new Mutex(true, MutexName, out isFirst))
            {
                if (!isFirst)
                {
                    if (!AttachRunning())
                    {
                        MessageBox.Show(
                            "程序已经在运行了，但没能找到它开的端口。\n\n请查看屏幕右下角的托盘图标（圣诞树形状），右键 → 打开页面。",
                            "圣诞树 · 极光夜", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    }
                    return;
                }

                try
                {
                    Run();
                }
                catch (Exception ex)
                {
                    MessageBox.Show("启动失败：\n\n" + ex.Message, "圣诞树 · 极光夜",
                        MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                finally
                {
                    try { mutex.ReleaseMutex(); } catch { }
                }
            }
        }

        static void Run()
        {
            listenPort = PickPort();

            TcpListener listener = new TcpListener(IPAddress.Loopback, listenPort);
            listener.Start(128);

            Thread accept = new Thread(delegate() { AcceptLoop(listener); });
            accept.IsBackground = true;
            accept.Start();

            WritePortFile(listenPort);
            string url = "http://localhost:" + listenPort + "/";

            if (!WaitUntilReady(4000))
                throw new Exception("内置服务没有按时启动（端口 " + listenPort + " 可能被占用）。");

            OpenUrl(url);

            NotifyIcon tray = new NotifyIcon();
            tray.Icon = BuildTrayIcon();
            tray.Text = "圣诞树 · 极光夜";
            tray.Visible = true;

            ContextMenu menu = new ContextMenu();
            menu.MenuItems.Add("打开页面", delegate { OpenUrl(url); });
            menu.MenuItems.Add("-");
            menu.MenuItems.Add("退出", delegate { tray.Visible = false; Application.Exit(); });
            tray.ContextMenu = menu;

            tray.BalloonTipTitle = "圣诞树已启动";
            tray.BalloonTipText = "浏览器已经自动打开了。用完想关掉，右键这个图标选「退出」。";
            tray.ShowBalloonTip(4000);

            Application.ApplicationExit += delegate
            {
                try { tray.Visible = false; } catch { }
                try { DeletePortFile(); } catch { }
            };

            Application.Run(new ApplicationContext());
        }

        /* ---------------- 端口 ---------------- */

        static int PickPort()
        {
            int[] preferred = new int[] { 47113, 47114, 47115, 47116 };
            for (int i = 0; i < preferred.Length; i++)
            {
                if (CanBind(preferred[i])) return preferred[i];
            }
            TcpListener probe = new TcpListener(IPAddress.Loopback, 0);
            probe.Start();
            int port = ((IPEndPoint)probe.LocalEndpoint).Port;
            probe.Stop();
            return port;
        }

        static bool CanBind(int port)
        {
            try
            {
                TcpListener l = new TcpListener(IPAddress.Loopback, port);
                l.Start();
                l.Stop();
                return true;
            }
            catch { return false; }
        }

        static void WritePortFile(int port)
        {
            try { File.WriteAllText(Path.Combine(Path.GetTempPath(), PortFileName), port.ToString()); }
            catch { }
        }

        static void DeletePortFile()
        {
            try { File.Delete(Path.Combine(Path.GetTempPath(), PortFileName)); }
            catch { }
        }

        static bool WaitUntilReady(int timeoutMs)
        {
            Stopwatch sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < timeoutMs)
            {
                try
                {
                    using (TcpClient c = new TcpClient())
                    {
                        c.Connect(IPAddress.Loopback, listenPort);
                        return true;
                    }
                }
                catch { Thread.Sleep(60); }
            }
            return false;
        }

        /// <summary>第二个实例被双击时：读端口文件，把已开的页面再叫出来。</summary>
        static bool AttachRunning()
        {
            try
            {
                string file = Path.Combine(Path.GetTempPath(), PortFileName);
                if (!File.Exists(file)) return false;

                int port;
                if (!int.TryParse(File.ReadAllText(file).Trim(), out port)) return false;

                using (TcpClient c = new TcpClient())
                {
                    c.Connect(IPAddress.Loopback, port);
                }
                OpenUrl("http://localhost:" + port + "/");
                return true;
            }
            catch { return false; }
        }

        static void OpenUrl(string url)
        {
            try { Process.Start(url); }
            catch { try { Process.Start("explorer.exe", url); } catch { } }
        }

        /* ---------------- 请求处理 ---------------- */

        static void AcceptLoop(TcpListener listener)
        {
            while (true)
            {
                TcpClient client;
                try { client = listener.AcceptTcpClient(); }
                catch { return; }
                ThreadPool.QueueUserWorkItem(HandleClient, client);
            }
        }

        static void HandleClient(object state)
        {
            TcpClient client = (TcpClient)state;
            try
            {
                using (client)
                {
                    client.NoDelay = true;
                    client.ReceiveTimeout = 15000;
                    client.SendTimeout = 60000;

                    NetworkStream ns = client.GetStream();
                    string head = ReadHead(ns);
                    if (head == null) return;

                    string[] lines = head.Split(new string[] { "\r\n" }, StringSplitOptions.None);
                    if (lines.Length == 0) return;

                    string[] request = lines[0].Split(' ');
                    if (request.Length < 2) return;

                    string method = request[0].ToUpperInvariant();
                    string rawPath = request[1];

                    int qmark = rawPath.IndexOf('?');
                    if (qmark >= 0) rawPath = rawPath.Substring(0, qmark);

                    string path;
                    try { path = Uri.UnescapeDataString(rawPath); }
                    catch { path = rawPath; }

                    if (path.Length == 0 || path == "/") path = "/index.html";

                    string rangeHeader = null;
                    for (int i = 1; i < lines.Length; i++)
                    {
                        int colon = lines[i].IndexOf(':');
                        if (colon <= 0) continue;
                        if (string.Equals(lines[i].Substring(0, colon).Trim(), "Range", StringComparison.OrdinalIgnoreCase))
                        {
                            rangeHeader = lines[i].Substring(colon + 1).Trim();
                            break;
                        }
                    }

                    byte[] body = LoadAsset(path);
                    // 没有扩展名的路径按前端路由处理，回退到首页
                    if (body == null && path.IndexOf('.') < 0) body = LoadAsset("/index.html");

                    if (body == null)
                    {
                        byte[] nf = Encoding.UTF8.GetBytes("404 Not Found: " + path);
                        WriteSimple(ns, 404, "Not Found", "text/plain; charset=utf-8", nf, method == "HEAD");
                        return;
                    }

                    long start = 0;
                    long end = body.Length - 1L;
                    bool partial = false;

                    if (!string.IsNullOrEmpty(rangeHeader) &&
                        rangeHeader.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase))
                    {
                        string spec = rangeHeader.Substring(6).Trim();
                        string[] parts = spec.Split('-');
                        if (parts.Length == 2)
                        {
                            if (parts[0].Length == 0)
                            {
                                long suffix;
                                if (long.TryParse(parts[1], out suffix) && suffix > 0)
                                {
                                    start = Math.Max(0, body.Length - suffix);
                                    end = body.Length - 1L;
                                    partial = true;
                                }
                            }
                            else
                            {
                                long s;
                                if (long.TryParse(parts[0], out s))
                                {
                                    start = s;
                                    if (parts[1].Length > 0)
                                    {
                                        long e;
                                        if (long.TryParse(parts[1], out e)) end = e;
                                    }
                                    if (end >= body.Length) end = body.Length - 1L;
                                    if (start <= end) partial = true;
                                }
                            }
                        }
                    }

                    if (start < 0) start = 0;
                    if (end < 0) { end = body.Length - 1L; partial = false; }

                    long length = end - start + 1L;

                    StringBuilder sb = new StringBuilder(256);
                    sb.Append(partial ? "HTTP/1.1 206 Partial Content\r\n" : "HTTP/1.1 200 OK\r\n");
                    sb.Append("Content-Type: ").Append(MimeOf(path)).Append("\r\n");
                    sb.Append("Content-Length: ").Append(length).Append("\r\n");
                    sb.Append("Accept-Ranges: bytes\r\n");
                    if (partial)
                    {
                        sb.Append("Content-Range: bytes ")
                          .Append(start).Append('-').Append(end).Append('/').Append(body.Length).Append("\r\n");
                    }
                    sb.Append("Cache-Control: ").Append(CacheControlOf(path)).Append("\r\n");
                    sb.Append("X-Content-Type-Options: nosniff\r\n");
                    sb.Append("Connection: close\r\n\r\n");

                    byte[] headBytes = Encoding.ASCII.GetBytes(sb.ToString());
                    ns.Write(headBytes, 0, headBytes.Length);
                    if (method != "HEAD" && length > 0) ns.Write(body, (int)start, (int)length);
                    ns.Flush();
                }
            }
            catch
            {
                // 浏览器关标签页会掐断连接，属于正常现象
            }
        }

        static void WriteSimple(NetworkStream ns, int code, string reason, string mime, byte[] body, bool headOnly)
        {
            StringBuilder sb = new StringBuilder(160);
            sb.Append("HTTP/1.1 ").Append(code).Append(' ').Append(reason).Append("\r\n");
            sb.Append("Content-Type: ").Append(mime).Append("\r\n");
            sb.Append("Content-Length: ").Append(body.Length).Append("\r\n");
            sb.Append("Cache-Control: no-store\r\n");
            sb.Append("Connection: close\r\n\r\n");
            byte[] headBytes = Encoding.ASCII.GetBytes(sb.ToString());
            ns.Write(headBytes, 0, headBytes.Length);
            if (!headOnly && body.Length > 0) ns.Write(body, 0, body.Length);
            ns.Flush();
        }

        static string ReadHead(NetworkStream ns)
        {
            MemoryStream ms = new MemoryStream(2048);
            int matched = 0;
            while (ms.Length < 65536)
            {
                int b = ns.ReadByte();
                if (b < 0) break;
                ms.WriteByte((byte)b);

                if ((matched == 0 || matched == 2) && b == 13) matched++;
                else if ((matched == 1 || matched == 3) && b == 10) matched++;
                else matched = (b == 13) ? 1 : 0;

                if (matched == 4) break;
            }
            if (ms.Length == 0) return null;
            return Encoding.UTF8.GetString(ms.ToArray());
        }

        /* ---------------- 内嵌资源 ---------------- */

        /// <summary>嵌入资源名规则：res. + 相对路径（斜杠换成点）。</summary>
        static byte[] LoadAsset(string path)
        {
            lock (CacheLock)
            {
                byte[] cached;
                if (AssetCache.TryGetValue(path, out cached)) return cached;
            }

            string clean = path.TrimStart('/');
            if (clean.Length == 0) return null;

            string key = "res." + clean.Replace('/', '.');
            Stream stream = Self.GetManifestResourceStream(key);
            if (stream == null) return null;

            byte[] data;
            using (stream)
            {
                using (MemoryStream buffer = new MemoryStream((int)stream.Length))
                {
                    byte[] chunk = new byte[81920];
                    int n;
                    while ((n = stream.Read(chunk, 0, chunk.Length)) > 0) buffer.Write(chunk, 0, n);
                    data = buffer.ToArray();
                }
            }

            lock (CacheLock)
            {
                if (!AssetCache.ContainsKey(path)) AssetCache[path] = data;
            }
            return data;
        }

        static string MimeOf(string path)
        {
            string ext = Path.GetExtension(path).ToLowerInvariant();
            switch (ext)
            {
                case ".html": return "text/html; charset=utf-8";
                case ".js": return "text/javascript; charset=utf-8";
                case ".mjs": return "text/javascript; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".wasm": return "application/wasm";
                case ".mp4": return "video/mp4";
                case ".webm": return "video/webm";
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".webp": return "image/webp";
                case ".gif": return "image/gif";
                case ".svg": return "image/svg+xml";
                case ".ico": return "image/x-icon";
                case ".txt": return "text/plain; charset=utf-8";
                default: return "application/octet-stream";
            }
        }

        static string CacheControlOf(string path)
        {
            if (path.EndsWith(".html", StringComparison.OrdinalIgnoreCase)) return "no-cache";
            return "public, max-age=604800";
        }

        /* ---------------- 托盘图标 ---------------- */

        static Icon BuildTrayIcon()
        {
            using (Bitmap bmp = new Bitmap(32, 32))
            {
                using (Graphics g = Graphics.FromImage(bmp))
                {
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.Clear(Color.Transparent);

                    using (SolidBrush tree = new SolidBrush(Color.FromArgb(32, 148, 96)))
                    {
                        g.FillPolygon(tree, new Point[]
                        {
                            new Point(16, 6), new Point(29, 29), new Point(3, 29)
                        });
                    }
                    using (SolidBrush trunk = new SolidBrush(Color.FromArgb(88, 60, 36)))
                    {
                        g.FillRectangle(trunk, 13, 28, 6, 4);
                    }
                    using (SolidBrush gold = new SolidBrush(Color.FromArgb(255, 214, 130)))
                    {
                        g.FillEllipse(gold, 12, 1, 8, 8);
                    }
                }
                IntPtr handle = bmp.GetHicon();
                return (Icon)Icon.FromHandle(handle).Clone();
            }
        }
    }
}
