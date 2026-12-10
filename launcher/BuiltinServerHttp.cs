using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Sockets;
using System.Text;
using System.Threading;

namespace KinokvizLauncher
{
    internal sealed partial class BuiltinServer
    {
        private Dictionary<string, int> GetBuzzerTeams()
        {
            Dictionary<string, int> map = new Dictionary<string, int>();
            lock (_lock)
            {
                for (int i = 0; i < _sseClients.Count; i++)
                {
                    SseClient sc = _sseClients[i];
                    if (sc.Role == "buzzer" && !string.IsNullOrEmpty(sc.Team))
                        map[sc.Team] = (map.ContainsKey(sc.Team) ? map[sc.Team] : 0) + 1;
                }
            }
            return map;
        }

        private void GetClientCounts(out int projectorCount, out int operatorCount, out int totalClients)
        {
            projectorCount = 0; operatorCount = 0;
            lock (_lock)
            {
                totalClients = _sseClients.Count;
                for (int i = 0; i < _sseClients.Count; i++)
                {
                    if (_sseClients[i].Role == "projector") projectorCount++;
                    else if (_sseClients[i].Role == "operator") operatorCount++;
                }
            }
        }

        private int Broadcast(string sender, object stateObj, object eventObj)
        {
            int seqVal, projCount = 0;
            List<SseClient> snap;
            lock (_lock)
            {
                _seq++;
                seqVal = _seq;
                for (int i = 0; i < _sseClients.Count; i++)
                    if (_sseClients[i].Role == "projector") projCount++;
                snap = new List<SseClient>(_sseClients);
            }
            Dictionary<string, object> msg = new Dictionary<string, object>();
            msg["seq"] = seqVal;
            msg["sender"] = string.IsNullOrEmpty(sender) ? "server" : sender;
            if (stateObj != null) msg["state"] = stateObj;
            if (eventObj != null) msg["event"] = eventObj;
            msg["projectorCount"] = projCount;
            msg["buzzerTeams"] = GetBuzzerTeams();
            byte[] frame = Encoding.UTF8.GetBytes("data: " + JsonUtil.Serialize(msg) + "\n\n");
            for (int i = 0; i < snap.Count; i++)
            {
                try { lock (snap[i]) { snap[i].Stream.Write(frame, 0, frame.Length); snap[i].Stream.Flush(); } }
                catch { }
            }
            return seqVal;
        }

        private void HandleSse(TcpClient client, NetworkStream stream, HttpReq req)
        {
            string role = req.Query.ContainsKey("role") ? req.Query["role"] : "client";
            string sender = req.Query.ContainsKey("sender") ? req.Query["sender"] : "";
            string team = req.Query.ContainsKey("team") ? req.Query["team"] : "";
            client.ReceiveTimeout = 0;
            client.SendTimeout = 5000;
            client.NoDelay = true;

            string hdr = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream; charset=utf-8\r\nCache-Control: no-cache, no-transform\r\nConnection: keep-alive\r\n\r\n";
            byte[] hdrBytes = Encoding.ASCII.GetBytes(hdr);
            stream.Write(hdrBytes, 0, hdrBytes.Length);

            SseClient sc = new SseClient { Client = client, Stream = stream, Role = role, Sender = sender, Team = team };
            int seqSnap, projCount, opCount, totCount;
            Dictionary<string, object> stSnap;
            lock (_lock) { _sseClients.Add(sc); seqSnap = _seq; stSnap = _gameState; }
            GetClientCounts(out projCount, out opCount, out totCount);

            Dictionary<string, object> initPkt = new Dictionary<string, object>
            {
                { "seq", seqSnap }, { "sender", "server" }, { "state", stSnap }, { "projectorCount", projCount }, { "buzzerTeams", GetBuzzerTeams() }
            };
            byte[] initBytes = Encoding.UTF8.GetBytes("data: " + JsonUtil.Serialize(initPkt) + "\n\n");
            lock (sc) { stream.Write(initBytes, 0, initBytes.Length); stream.Flush(); }
            if (role == "projector" || role == "buzzer") Broadcast("server", null, null);

            byte[] pingBytes = Encoding.ASCII.GetBytes(": ping\n\n");
            int ticks = 0;
            try
            {
                while (_running && client.Connected)
                {
                    Thread.Sleep(50);
                    if (client.Client.Poll(0, SelectMode.SelectRead) && client.Client.Available == 0) break;
                    ticks++;
                    if (ticks >= 360)
                    {
                        ticks = 0;
                        lock (sc) { stream.Write(pingBytes, 0, pingBytes.Length); stream.Flush(); }
                    }
                }
            }
            catch { }
            finally
            {
                lock (_lock) { _sseClients.Remove(sc); }
                try { client.Close(); } catch { }
                if (_running && (role == "projector" || role == "buzzer")) Broadcast("server", null, null);
            }
        }

        private static HttpReq ReadHttpRequest(NetworkStream stream)
        {
            MemoryStream ms = new MemoryStream();
            int matched = 0;
            while (ms.Length < 32768)
            {
                int b = stream.ReadByte();
                if (b < 0) return null;
                ms.WriteByte((byte)b);
                if ((matched == 0 || matched == 2) && b == '\r') matched++;
                else if ((matched == 1 || matched == 3) && b == '\n') { matched++; if (matched == 4) break; }
                else matched = (b == '\r') ? 1 : 0;
            }
            if (matched != 4) return null;
            string[] lines = Encoding.UTF8.GetString(ms.ToArray()).Split(new string[] { "\r\n" }, StringSplitOptions.None);
            if (lines.Length == 0 || string.IsNullOrEmpty(lines[0])) return null;
            string[] first = lines[0].Split(' ');
            if (first.Length < 2) return null;

            Dictionary<string, string> headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 1; i < lines.Length; i++)
            {
                int colon = lines[i].IndexOf(':');
                if (colon > 0) headers[lines[i].Substring(0, colon).Trim()] = lines[i].Substring(colon + 1).Trim();
            }
            int contentLen = 0;
            if (headers.ContainsKey("Content-Length")) int.TryParse(headers["Content-Length"], out contentLen);
            if (contentLen > 4 * 1024 * 1024) throw new InvalidOperationException("PAYLOAD_TOO_LARGE");
            string body = "";
            if (contentLen > 0)
            {
                byte[] buf = new byte[contentLen];
                int read = 0;
                while (read < contentLen)
                {
                    int n = stream.Read(buf, read, contentLen - read);
                    if (n <= 0) break;
                    read += n;
                }
                body = Encoding.UTF8.GetString(buf, 0, read);
            }
            string rawTarget = first[1];
            int qIdx = rawTarget.IndexOf('?');
            string rawPath = qIdx >= 0 ? rawTarget.Substring(0, qIdx) : rawTarget;
            string rawQuery = qIdx >= 0 ? rawTarget.Substring(qIdx + 1) : "";
            return new HttpReq { Method = first[0].ToUpperInvariant(), Path = Uri.UnescapeDataString(rawPath), Query = ParseQuery(rawQuery), Headers = headers, Body = body };
        }

        private static Dictionary<string, string> ParseQuery(string q)
        {
            Dictionary<string, string> d = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (string.IsNullOrEmpty(q)) return d;
            string[] parts = q.Split(new char[] { '&' }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < parts.Length; i++)
            {
                int eq = parts[i].IndexOf('=');
                string k = eq >= 0 ? parts[i].Substring(0, eq) : parts[i];
                string v = eq >= 0 ? parts[i].Substring(eq + 1) : "";
                d[Uri.UnescapeDataString(k.Replace('+', ' '))] = Uri.UnescapeDataString(v.Replace('+', ' '));
            }
            return d;
        }
    }
}
