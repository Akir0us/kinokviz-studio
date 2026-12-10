using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

namespace KinokvizLauncher
{
    internal sealed class HttpReq
    {
        public string Method;
        public string Path;
        public Dictionary<string, string> Query;
        public Dictionary<string, string> Headers;
        public string Body;
    }

    internal sealed class SseClient
    {
        public TcpClient Client;
        public NetworkStream Stream;
        public string Role;
        public string Sender;
        public string Team;
    }

    internal sealed partial class BuiltinServer
    {
        private readonly string _installDir;
        private readonly string _installDirFull;
        private readonly string _runtimeDir;
        private readonly string _stateFile;
        private readonly string _settingsFile;
        private readonly bool _noLaunch;
        private readonly object _lock = new object();
        private readonly List<SseClient> _sseClients = new List<SseClient>();
        private readonly ManualResetEvent _shutdownEvt = new ManualResetEvent(false);

        private TcpListener _listener;
        private volatile bool _running;
        private int _port;
        private int _seq = 1;
        private Dictionary<string, object> _gameState;
        private Dictionary<string, object> _settings;
        private string _defaultRepo;

        public int Port { get { return _port; } }
        public string BaseUrl { get { return "http://127.0.0.1:" + _port; } }
        public Dictionary<string, object> Settings { get { lock (_lock) { return new Dictionary<string, object>(_settings); } } }

        public BuiltinServer(string installDir, string runtimeDir, bool noLaunch)
        {
            try { ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072 | (SecurityProtocolType)768; } catch { }
            _installDir = installDir;
            _installDirFull = Path.GetFullPath(installDir).TrimEnd(Path.DirectorySeparatorChar);
            _runtimeDir = string.IsNullOrEmpty(runtimeDir) ? Path.Combine(installDir, ".runtime") : runtimeDir;
            _noLaunch = noLaunch;
            Directory.CreateDirectory(_runtimeDir);
            DoctorUpdater.EnsureBaseline(_installDir, _runtimeDir, false);

            _stateFile = Path.Combine(_runtimeDir, "state.json");
            _settingsFile = Path.Combine(_runtimeDir, "settings.json");

            Dictionary<string, object> verMeta = JsonUtil.ReadJsonDict(Path.Combine(_installDir, "version.json"));
            _defaultRepo = JsonUtil.GetStr(verMeta, "defaultRepo", JsonUtil.DefaultRepo).Trim();
            if (string.IsNullOrEmpty(_defaultRepo)) _defaultRepo = JsonUtil.DefaultRepo;
            string defBranch = JsonUtil.GetStr(verMeta, "branch", "main").Trim();
            string defSubdir = (verMeta != null && verMeta.ContainsKey("subdir") && verMeta["subdir"] != null) ? Convert.ToString(verMeta["subdir"]) : "";

            _gameState = JsonUtil.ReadJsonDict(_stateFile) ?? JsonUtil.CreateInitialGameState();
            Dictionary<string, object> saved = JsonUtil.ReadJsonDict(_settingsFile) ?? new Dictionary<string, object>();
            string savedRepo = JsonUtil.GetStr(saved, "repo", "").Trim();
            _settings = new Dictionary<string, object>();
            _settings["repo"] = string.IsNullOrEmpty(savedRepo) ? _defaultRepo : savedRepo;
            _settings["branch"] = string.IsNullOrEmpty(JsonUtil.GetStr(saved, "branch", "")) ? defBranch : JsonUtil.GetStr(saved, "branch", defBranch);
            _settings["subdir"] = string.IsNullOrEmpty(savedRepo) ? defSubdir : (saved.ContainsKey("subdir") && saved["subdir"] != null ? Convert.ToString(saved["subdir"]) : defSubdir);
            _settings["singleMonitorLayout"] = JsonUtil.GetStr(saved, "singleMonitorLayout", "split");
            _settings["projectorDisplay"] = JsonUtil.GetStr(saved, "projectorDisplay", "");
            _settings["preferredBuzzerIp"] = JsonUtil.GetStr(saved, "preferredBuzzerIp", "");
            if (string.IsNullOrEmpty(savedRepo) && File.Exists(_settingsFile))
                JsonUtil.WriteJson(_settingsFile, _settings);
        }

        private static bool IsLoopbackPortBusy(int port)
        {
            try
            {
                using (TcpClient c = new TcpClient())
                {
                    IAsyncResult ar = c.BeginConnect(IPAddress.Loopback, port, null, null);
                    if (!ar.AsyncWaitHandle.WaitOne(70)) return false;
                    c.EndConnect(ar);
                    return true;
                }
            }
            catch { return false; }
        }

        public bool TryStart(int basePort, out int boundPort)
        {
            for (int p = basePort; p <= basePort + 15; p++)
            {
                if (IsLoopbackPortBusy(p)) continue;
                try
                {
                    TcpListener l = new TcpListener(IPAddress.Any, p);
                    l.ExclusiveAddressUse = true;
                    l.Start();
                    _listener = l;
                    _port = p;
                    _running = true;
                    Thread acceptThread = new Thread(AcceptLoop);
                    acceptThread.IsBackground = true;
                    acceptThread.Start();
                    boundPort = p;
                    return true;
                }
                catch { }
            }
            boundPort = -1;
            return false;
        }

        public void WaitForShutdown() { _shutdownEvt.WaitOne(); }

        public void Stop()
        {
            _running = false;
            try { if (_listener != null) _listener.Stop(); } catch { }
            lock (_lock)
            {
                for (int i = 0; i < _sseClients.Count; i++)
                    try { _sseClients[i].Client.Close(); } catch { }
                _sseClients.Clear();
            }
            _shutdownEvt.Set();
        }

        private void AcceptLoop()
        {
            while (_running)
            {
                try
                {
                    TcpClient client = _listener.AcceptTcpClient();
                    Thread t = new Thread(delegate() { HandleClient(client); });
                    t.IsBackground = true;
                    t.Start();
                }
                catch { if (!_running) break; }
            }
        }
    }
}
