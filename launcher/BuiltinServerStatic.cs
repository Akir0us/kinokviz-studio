using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Sockets;
using System.Text;

namespace KinokvizLauncher
{
    internal sealed partial class BuiltinServer
    {
        private static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { ".html", "text/html; charset=utf-8" },
            { ".css", "text/css; charset=utf-8" },
            { ".js", "application/javascript; charset=utf-8" },
            { ".json", "application/json; charset=utf-8" },
            { ".ico", "image/x-icon" },
            { ".jpg", "image/jpeg" },
            { ".jpeg", "image/jpeg" },
            { ".png", "image/png" },
            { ".svg", "image/svg+xml" },
            { ".gif", "image/gif" },
            { ".webp", "image/webp" },
            { ".mp3", "audio/mpeg" },
            { ".wav", "audio/wav" },
            { ".ogg", "audio/ogg" }
        };

        private DoctorContext BuildDoctorContext()
        {
            DoctorContext ctx = new DoctorContext();
            ctx.RootDir = _installDir;
            ctx.RuntimeDir = _runtimeDir;
            ctx.Port = _port;
            ctx.Settings = Settings;
            ctx.GetState = delegate() { lock (_lock) { return _gameState; } };
            ctx.SetState = SetState;
            ctx.SaveSettings = SaveSettings;
            ctx.Broadcast = delegate(Dictionary<string, object> st, Dictionary<string, object> ev) { Broadcast("server", st, ev); };
            ctx.ReopenScreens = delegate(string m)
            {
                string lay = JsonUtil.GetStr(Settings, "singleMonitorLayout", "split");
                string projDisp = JsonUtil.GetStr(Settings, "projectorDisplay", "");
                return ScreenManager.LaunchBrowserWindows(BaseUrl, string.IsNullOrEmpty(m) ? "dual" : m, lay, _runtimeDir, _noLaunch, projDisp);
            };
            return ctx;
        }

        private bool RouteDoctorAndStatic(NetworkStream stream, HttpReq req, int projCount, int opCount)
        {
            if (req.Path == "/api/doctor/diagnose" && req.Method == "GET")
            {
                Dictionary<string, object> st; lock (_lock) { st = _gameState; }
                SendJson(stream, 200, DoctorUpdater.Diagnose(_installDir, _runtimeDir, st, _port, projCount, opCount));
                return true;
            }
            if (req.Path == "/api/doctor/heal" && req.Method == "POST")
            {
                Dictionary<string, object> body = RequireJsonBody(req);
                SendJson(stream, 200, DoctorUpdater.Heal(JsonUtil.GetStr(body, "action", "soft_heal"), body, BuildDoctorContext()));
                return true;
            }
            if (req.Path == "/api/update/check" && req.Method == "POST")
            {
                SendJson(stream, 200, DoctorUpdater.CheckUpdate(RequireJsonBody(req), BuildDoctorContext()));
                return true;
            }
            if (req.Path == "/api/update/apply" && req.Method == "POST")
            {
                SendJson(stream, 200, DoctorUpdater.ApplyUpdate(RequireJsonBody(req), BuildDoctorContext()));
                return true;
            }
            if (req.Path == "/api/update/rollback" && req.Method == "POST")
            {
                SendJson(stream, 200, DoctorUpdater.RollbackUpdate(BuildDoctorContext()));
                return true;
            }

            string relReq = (req.Path == "/" ? "index.html" : req.Path.TrimStart('/')).Replace('\\', '/');
            int slash = relReq.IndexOf('/');
            string firstSeg = slash >= 0 ? relReq.Substring(0, slash) : relReq;
            if (string.Equals(firstSeg, ".runtime", StringComparison.OrdinalIgnoreCase) || string.Equals(firstSeg, ".git", StringComparison.OrdinalIgnoreCase))
            {
                SendJson(stream, 403, new Dictionary<string, object> { { "ok", false }, { "error", "Forbidden" } });
                return true;
            }
            string fullPath = Path.GetFullPath(Path.Combine(_installDir, relReq.Replace('/', Path.DirectorySeparatorChar)));
            bool insideRoot = fullPath.StartsWith(_installDirFull + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
            if (!insideRoot || !File.Exists(fullPath))
            {
                SendJson(stream, 404, new Dictionary<string, object> { { "ok", false }, { "error", "Not found" } });
                return true;
            }
            string ext = Path.GetExtension(fullPath);
            string mime = MimeTypes.ContainsKey(ext) ? MimeTypes[ext] : "application/octet-stream";
            bool isImg = ext.Equals(".jpg", StringComparison.OrdinalIgnoreCase) || ext.Equals(".jpeg", StringComparison.OrdinalIgnoreCase)
                || ext.Equals(".png", StringComparison.OrdinalIgnoreCase) || ext.Equals(".ico", StringComparison.OrdinalIgnoreCase);
            SendBytes(stream, 200, mime, isImg ? "public, max-age=300" : "no-store", File.ReadAllBytes(fullPath));
            return true;
        }

        private void SetState(Dictionary<string, object> nextState)
        {
            lock (_lock) { _gameState = nextState; JsonUtil.WriteJson(_stateFile, _gameState); }
        }

        private void SaveSettings(Dictionary<string, object> patch)
        {
            string[] keys = new string[] { "repo", "branch", "subdir", "singleMonitorLayout", "projectorDisplay" };
            lock (_lock)
            {
                for (int i = 0; i < keys.Length; i++)
                    if (patch != null && patch.ContainsKey(keys[i]) && patch[keys[i]] != null)
                        _settings[keys[i]] = Convert.ToString(patch[keys[i]]).Trim();
                if (string.IsNullOrEmpty(JsonUtil.GetStr(_settings, "repo", "").Trim()))
                    _settings["repo"] = _defaultRepo;
                JsonUtil.WriteJson(_settingsFile, _settings);
            }
        }

        private static Dictionary<string, object> RequireJsonBody(HttpReq req)
        {
            if (string.IsNullOrEmpty(req.Body)) return new Dictionary<string, object>();
            Dictionary<string, object> d = JsonUtil.ParseDict(req.Body);
            if (d == null) throw new InvalidOperationException("Некорректный JSON");
            return d;
        }

        private static void SendJson(NetworkStream stream, int status, object obj)
        {
            SendBytes(stream, status, "application/json; charset=utf-8", "no-store", Encoding.UTF8.GetBytes(JsonUtil.Serialize(obj)));
        }

        private static void SendBytes(NetworkStream stream, int status, string contentType, string cache, byte[] body)
        {
            string reason = status == 200 ? "OK" : (status == 403 ? "Forbidden" : (status == 404 ? "Not Found" : (status == 413 ? "Payload Too Large" : "Error")));
            string hdr = string.Format("HTTP/1.1 {0} {1}\r\nContent-Type: {2}\r\nCache-Control: {3}\r\nContent-Length: {4}\r\nConnection: close\r\n\r\n",
                status, reason, contentType, cache, body.Length);
            byte[] hb = Encoding.ASCII.GetBytes(hdr);
            stream.Write(hb, 0, hb.Length);
            if (body.Length > 0) stream.Write(body, 0, body.Length);
            stream.Flush();
        }
    }
}
