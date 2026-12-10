using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace KinokvizLauncher
{
    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            try { ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072 | (SecurityProtocolType)768; } catch { }

            bool dryRun = HasFlag(args, "--dry-run");
            bool noBrowser = HasFlag(args, "--no-browser");
            bool forceBuiltin = HasFlag(args, "--force-builtin");
            bool serveBuiltin = HasFlag(args, "--serve-builtin");
            string mode = HasFlag(args, "--doctor") ? "doctor" : (HasFlag(args, "--projector") ? "projector" : "dual");
            int basePort = ReadPortArg(args, 8765);

            string installDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');
            EnsureRealMediaPack(installDir);
            string serverJs = Path.Combine(installDir, "server.js");
            bool serverExists = File.Exists(serverJs);
            string nodePath = FindNodeExe(installDir);
            string browserPath = ScreenManager.FindBrowserExe();
            Screen[] screens = ScreenManager.SafeGetScreens();
            Dictionary<string, object> verMeta = JsonUtil.ReadJsonDict(Path.Combine(installDir, "version.json"));
            string defRepo = JsonUtil.GetStr(verMeta, "defaultRepo", JsonUtil.DefaultRepo).Trim();
            if (string.IsNullOrEmpty(defRepo)) defRepo = JsonUtil.DefaultRepo;

            if (dryRun)
            {
                Dictionary<string, object> info = new Dictionary<string, object>();
                info["ok"] = true; info["mode"] = mode; info["basePort"] = basePort;
                info["installDir"] = installDir; info["serverJsExists"] = serverExists;
                info["nodeFound"] = nodePath != null; info["nodePath"] = nodePath ?? "";
                info["builtinServer"] = true; info["defaultRepo"] = defRepo;
                info["browserPath"] = browserPath ?? ""; info["screensCount"] = screens.Length;
                Console.Out.WriteLine(JsonUtil.Serialize(info));
                Console.Out.Flush();
                return 0;
            }

            if (serveBuiltin)
            {
                string rtDir = Path.Combine(installDir, ".runtime");
                BuiltinServer srv = new BuiltinServer(installDir, rtDir, noBrowser);
                int boundPort;
                if (!srv.TryStart(basePort, out boundPort)) return 1;
                if (!noBrowser)
                {
                    string layout = JsonUtil.GetStr(srv.Settings, "singleMonitorLayout", "split");
                    string projDisp = JsonUtil.GetStr(srv.Settings, "projectorDisplay", "");
                    ScreenManager.LaunchBrowserWindows(srv.BaseUrl, mode, layout, rtDir, false, projDisp);
                }
                srv.WaitForShutdown();
                return 0;
            }

            int activePort = FindActiveServerPort(basePort, basePort + 5, installDir);
            if (activePort > 0)
            {
                if (!noBrowser) PostLaunchScreens(activePort, mode);
                return 0;
            }

            if (!forceBuiltin && nodePath != null && serverExists)
            {
                List<string> nodeArgs = new List<string> { "\"" + serverJs + "\"", "--port", basePort.ToString() };
                if (mode == "doctor") nodeArgs.Add("--doctor");
                else if (mode == "projector") nodeArgs.Add("--projector");
                if (noBrowser) nodeArgs.Add("--no-browser");
                if (SpawnHiddenAndWait(nodePath, string.Join(" ", nodeArgs.ToArray()), installDir, basePort, 18))
                    return 0;
            }

            string selfExe = Assembly.GetExecutingAssembly().Location;
            List<string> selfArgs = new List<string> { "--serve-builtin", "--port", basePort.ToString() };
            if (mode == "doctor") selfArgs.Add("--doctor");
            else if (mode == "projector") selfArgs.Add("--projector");
            if (noBrowser) selfArgs.Add("--no-browser");
            SpawnHiddenAndWait(selfExe, string.Join(" ", selfArgs.ToArray()), installDir, basePort, 20);
            return 0;
        }

        private static bool SpawnHiddenAndWait(string exePath, string arguments, string workDir, int basePort, int attempts)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(exePath, arguments);
                psi.WorkingDirectory = workDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                Process.Start(psi);
                for (int i = 0; i < attempts; i++)
                {
                    Thread.Sleep(250);
                    if (FindActiveServerPort(basePort, basePort + 15, workDir) > 0) return true;
                }
            }
            catch { }
            return false;
        }

        private static bool HasFlag(string[] args, string flag)
        {
            if (args == null) return false;
            for (int i = 0; i < args.Length; i++)
                if (string.Equals(args[i], flag, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        private static int ReadPortArg(string[] args, int fallback)
        {
            if (args == null) return fallback;
            for (int i = 0; i < args.Length - 1; i++)
            {
                int val;
                if (string.Equals(args[i], "--port", StringComparison.OrdinalIgnoreCase) && int.TryParse(args[i + 1], out val) && val > 0)
                    return val;
            }
            return fallback;
        }

        private static bool IsTcpPortOpen(int port, int timeoutMs)
        {
            try
            {
                using (TcpClient tcp = new TcpClient())
                {
                    IAsyncResult ar = tcp.BeginConnect(IPAddress.Loopback, port, null, null);
                    if (!ar.AsyncWaitHandle.WaitOne(timeoutMs)) return false;
                    tcp.EndConnect(ar);
                    return true;
                }
            }
            catch { return false; }
        }

        private static int FindActiveServerPort(int fromPort, int toPort, string expectedDir)
        {
            string normExpected = (expectedDir ?? "").TrimEnd('\\', '/');
            for (int p = fromPort; p <= toPort; p++)
            {
                if (!IsTcpPortOpen(p, 55)) continue;
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + p + "/api/health");
                    req.Method = "GET"; req.Timeout = 450; req.ReadWriteTimeout = 450;
                    string body = "";
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        body = sr.ReadToEnd() ?? "";
                    }
                    if (body.IndexOf("KINOKVIZ Studio", StringComparison.OrdinalIgnoreCase) < 0) continue;
                    Dictionary<string, object> h = JsonUtil.ParseDict(body);
                    bool hasLan = h != null && h.ContainsKey("lanApi") && Convert.ToBoolean(h["lanApi"]);
                    string srvRoot = h != null ? JsonUtil.GetStr(h, "rootDir", "").TrimEnd('\\', '/') : "";
                    bool sameDir = string.IsNullOrEmpty(normExpected) || (!string.IsNullOrEmpty(srvRoot) && string.Equals(srvRoot, normExpected, StringComparison.OrdinalIgnoreCase));
                    if (hasLan && sameDir) return p;
                    try
                    {
                        HttpWebRequest sReq = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + p + "/api/shutdown");
                        sReq.Method = "POST"; sReq.ContentLength = 0; sReq.Timeout = 600;
                        using (WebResponse sResp = sReq.GetResponse()) { }
                        Thread.Sleep(200);
                    }
                    catch { }
                }
                catch { }
            }
            return -1;
        }

        private static void PostLaunchScreens(int port, string mode)
        {
            try
            {
                byte[] payload = Encoding.UTF8.GetBytes(JsonUtil.Serialize(new Dictionary<string, object> { { "mode", mode } }));
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/screens/launch");
                req.Method = "POST"; req.ContentType = "application/json; charset=utf-8"; req.ContentLength = payload.Length; req.Timeout = 1800;
                using (Stream st = req.GetRequestStream()) { st.Write(payload, 0, payload.Length); }
                using (WebResponse resp = req.GetResponse()) { }
            }
            catch { }
        }

        private static string FindNodeExe(string installDir)
        {
            List<string> c = new List<string> { Path.Combine(installDir, "node\\node.exe") };
            string[] dirs = (Environment.GetEnvironmentVariable("PATH") ?? "").Split(new char[] { ';' }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < dirs.Length; i++) { try { c.Add(Path.Combine(dirs[i].Trim().Trim('"'), "node.exe")); } catch { } }
            c.Add(Path.Combine(Environment.GetEnvironmentVariable("ProgramFiles") ?? "C:\\Program Files", "nodejs\\node.exe"));
            c.Add(Path.Combine(Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? "C:\\Program Files (x86)", "nodejs\\node.exe"));
            c.Add(Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? "", "Programs\\nodejs\\node.exe"));
            c.Add(Path.Combine(Environment.GetEnvironmentVariable("NVM_SYMLINK") ?? "", "node.exe"));
            for (int i = 0; i < c.Count; i++) if (!string.IsNullOrEmpty(c[i]) && File.Exists(c[i])) return c[i];
            return null;
        }

        private static void EnsureRealMediaPack(string installDir)
        {
            try
            {
                string mapFile = Path.Combine(installDir, "assets\\media_real\\real_map.json");
                if (File.Exists(mapFile)) return;
                string[] zipCandidates = new string[]
                {
                    Path.Combine(installDir, "KINOKVIZ_RealMedia_Pack.zip"),
                    Path.Combine(installDir, "dist_pack\\KINOKVIZ_RealMedia_Pack.zip")
                };
                for (int i = 0; i < zipCandidates.Length; i++)
                {
                    if (File.Exists(zipCandidates[i]))
                    {
                        ZipFile.ExtractToDirectory(zipCandidates[i], installDir);
                        return;
                    }
                }
            }
            catch { }
        }
    }
}
