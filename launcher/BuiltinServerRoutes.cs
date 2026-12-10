using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Threading;

namespace KinokvizLauncher
{
    internal sealed partial class BuiltinServer
    {
        private void HandleClient(TcpClient client)
        {
            bool keepOpen = false;
            try
            {
                client.ReceiveTimeout = 10000;
                client.SendTimeout = 10000;
                NetworkStream stream = client.GetStream();
                HttpReq req = ReadHttpRequest(stream);
                if (req == null) return;

                if (req.Path == "/api/events" && req.Method == "GET")
                {
                    keepOpen = true;
                    HandleSse(client, stream, req);
                    return;
                }
                RouteHttp(stream, req);
            }
            catch (Exception ex)
            {
                try
                {
                    int code = ex.Message == "PAYLOAD_TOO_LARGE" ? 413 : 500;
                    SendJson(client.GetStream(), code, new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } });
                }
                catch { }
            }
            finally
            {
                if (!keepOpen) { try { client.Close(); } catch { } }
            }
        }

        private void RouteHttp(NetworkStream stream, HttpReq req)
        {
            int projCount, opCount, totCount;
            GetClientCounts(out projCount, out opCount, out totCount);

            if (req.Path == "/api/health" && req.Method == "GET")
            {
                SendJson(stream, 200, new Dictionary<string, object>
                {
                    { "ok", true }, { "app", "KINOKVIZ Studio" }, { "engine", "csharp-builtin" },
                    { "version", DoctorUpdater.ReadLocalVersion(_installDir) }, { "pid", Process.GetCurrentProcess().Id },
                    { "projectorCount", projCount }
                });
                return;
            }
            if (req.Path == "/api/shutdown" && req.Method == "POST")
            {
                SendJson(stream, 200, new Dictionary<string, object> { { "ok", true } });
                ThreadPool.QueueUserWorkItem(delegate { Thread.Sleep(80); Stop(); });
                return;
            }
            if (req.Path == "/api/state")
            {
                if (req.Method == "GET")
                {
                    Dictionary<string, object> snap; int sq;
                    lock (_lock) { snap = _gameState; sq = _seq; }
                    SendJson(stream, 200, new Dictionary<string, object> { { "ok", true }, { "seq", sq }, { "state", snap }, { "projectorCount", projCount }, { "operatorCount", opCount }, { "totalClients", totCount } });
                    return;
                }
                if (req.Method == "POST")
                {
                    Dictionary<string, object> body = RequireJsonBody(req);
                    Dictionary<string, object> nextSt = body.ContainsKey("state") ? body["state"] as Dictionary<string, object> : null;
                    if (nextSt != null && !string.IsNullOrEmpty(JsonUtil.GetStr(nextSt, "packId", ""))) SetState(nextSt);
                    Dictionary<string, object> curSt; lock (_lock) { curSt = _gameState; }
                    object evt = body.ContainsKey("event") ? body["event"] : null;
                    int nSeq = Broadcast(JsonUtil.GetStr(body, "sender", "server"), curSt, evt);
                    SendJson(stream, 200, new Dictionary<string, object> { { "ok", true }, { "seq", nSeq }, { "projectorCount", projCount }, { "operatorCount", opCount }, { "totalClients", totCount } });
                    return;
                }
            }
            if (req.Path == "/api/event" && req.Method == "POST")
            {
                Dictionary<string, object> body = RequireJsonBody(req);
                int nSeq = Broadcast(JsonUtil.GetStr(body, "sender", "server"), null, body.ContainsKey("event") ? body["event"] : null);
                SendJson(stream, 200, new Dictionary<string, object> { { "ok", true }, { "seq", nSeq } });
                return;
            }
            if (req.Path == "/api/network" && req.Method == "GET")
            {
                List<object> ips = new List<object>();
                List<object> urls = new List<object>();
                try
                {
                    foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces())
                    {
                        if (ni.OperationalStatus != OperationalStatus.Up) continue;
                        if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                        foreach (UnicastIPAddressInformation ua in ni.GetIPProperties().UnicastAddresses)
                        {
                            if (ua.Address.AddressFamily == AddressFamily.InterNetwork)
                            {
                                string sIp = ua.Address.ToString();
                                if (!sIp.StartsWith("127.") && !sIp.StartsWith("169.254."))
                                {
                                    ips.Add(sIp);
                                    urls.Add("http://" + sIp + ":" + _port + "/buzzer.html");
                                }
                            }
                        }
                    }
                }
                catch { }
                SendJson(stream, 200, new Dictionary<string, object> { { "ok", true }, { "port", _port }, { "ips", ips }, { "buzzerUrls", urls } });
                return;
            }
            if (req.Path == "/api/buzz" && req.Method == "POST")
            {
                Dictionary<string, object> body = RequireJsonBody(req);
                int teamIdx = JsonUtil.GetInt(body, "teamIdx", -1);
                bool accepted = false;
                object winnerObj = null;
                Dictionary<string, object> curSt = null;
                lock (_lock)
                {
                    curSt = _gameState;
                    Dictionary<string, object> aq = curSt != null && curSt.ContainsKey("activeQuestion") ? curSt["activeQuestion"] as Dictionary<string, object> : null;
                    IList teams = curSt != null && curSt.ContainsKey("teams") ? curSt["teams"] as IList : null;
                    if (aq != null && !JsonUtil.GetBool(aq, "revealed", false))
                    {
                        winnerObj = aq.ContainsKey("answeringTeamIdx") ? aq["answeringTeamIdx"] : null;
                        bool hasWinner = winnerObj != null;
                        bool attempted = false;
                        IList attArr = aq.ContainsKey("attemptedTeams") ? aq["attemptedTeams"] as IList : null;
                        if (attArr != null)
                            foreach (object o in attArr) if (Convert.ToInt32(o) == teamIdx) attempted = true;
                        if (!hasWinner && !attempted && teams != null && teamIdx >= 0 && teamIdx < teams.Count)
                        {
                            aq["answeringTeamIdx"] = teamIdx;
                            accepted = true;
                            winnerObj = teamIdx;
                        }
                    }
                }
                int nSeq = _seq;
                if (accepted)
                {
                    SetState(curSt);
                    Dictionary<string, object> ev = new Dictionary<string, object> { { "type", "buzz" }, { "teamIdx", teamIdx } };
                    nSeq = Broadcast(JsonUtil.GetStr(body, "sender", "phone"), curSt, ev);
                }
                SendJson(stream, 200, new Dictionary<string, object> { { "ok", true }, { "accepted", accepted }, { "teamIdx", teamIdx }, { "winnerTeamIdx", winnerObj }, { "seq", nSeq } });
                return;
            }
            if (req.Path == "/api/settings")
            {
                if (req.Method == "GET")
                {
                    SendJson(stream, 200, new Dictionary<string, object> { { "ok", true }, { "version", DoctorUpdater.ReadLocalVersion(_installDir) }, { "settings", Settings } });
                    return;
                }
                if (req.Method == "POST")
                {
                    Dictionary<string, object> body = RequireJsonBody(req);
                    SaveSettings(body);
                    SendJson(stream, 200, new Dictionary<string, object> { { "ok", true }, { "settings", Settings } });
                    return;
                }
            }
            if (req.Path == "/api/screens" && req.Method == "GET")
            {
                SendJson(stream, 200, new Dictionary<string, object>
                {
                    { "ok", true }, { "url", BaseUrl }, { "displays", ScreenManager.DetectDisplays() },
                    { "projectorDisplay", JsonUtil.GetStr(Settings, "projectorDisplay", "") },
                    { "projectorCount", projCount }, { "operatorCount", opCount }, { "totalClients", totCount }
                });
                return;
            }
            if (req.Path == "/api/screens/launch" && req.Method == "POST")
            {
                Dictionary<string, object> body = RequireJsonBody(req);
                if (body.ContainsKey("projectorDisplay") && body["projectorDisplay"] != null)
                    SaveSettings(new Dictionary<string, object> { { "projectorDisplay", Convert.ToString(body["projectorDisplay"]).Trim() } });
                string lay = JsonUtil.GetStr(body, "layout", JsonUtil.GetStr(Settings, "singleMonitorLayout", "split"));
                string projDisp = body.ContainsKey("projectorDisplay") && body["projectorDisplay"] != null
                    ? Convert.ToString(body["projectorDisplay"]).Trim()
                    : JsonUtil.GetStr(Settings, "projectorDisplay", "");
                bool dry = _noLaunch || JsonUtil.GetBool(body, "dryRun", false);
                SendJson(stream, 200, ScreenManager.LaunchBrowserWindows(BaseUrl, JsonUtil.GetStr(body, "mode", "dual"), lay, _runtimeDir, dry, projDisp));
                return;
            }
            if (RouteDoctorAndStatic(stream, req, projCount, opCount)) return;
        }
    }
}
