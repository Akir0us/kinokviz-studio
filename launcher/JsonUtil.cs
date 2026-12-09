using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

namespace KinokvizLauncher
{
    internal static class JsonUtil
    {
        public const string DefaultRepo = "Akir0us/kinokviz-studio";

        public static JavaScriptSerializer NewSerializer()
        {
            JavaScriptSerializer ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 16 * 1024 * 1024;
            ser.RecursionLimit = 64;
            return ser;
        }

        public static string Serialize(object obj)
        {
            return NewSerializer().Serialize(obj);
        }

        public static Dictionary<string, object> ParseDict(string json)
        {
            if (string.IsNullOrEmpty(json)) return new Dictionary<string, object>();
            try
            {
                Dictionary<string, object> d = NewSerializer().Deserialize<Dictionary<string, object>>(json);
                return d ?? new Dictionary<string, object>();
            }
            catch { return null; }
        }

        public static Dictionary<string, object> ReadJsonDict(string path)
        {
            try
            {
                if (File.Exists(path))
                {
                    string raw = File.ReadAllText(path, Encoding.UTF8);
                    return ParseDict(raw);
                }
            }
            catch { }
            return null;
        }

        public static void WriteJson(string path, object data)
        {
            string dir = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            File.WriteAllText(path, Serialize(data), new UTF8Encoding(false));
        }

        public static string GetStr(Dictionary<string, object> d, string key, string fallback)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null) return Convert.ToString(v);
            return fallback;
        }

        public static bool HasKey(Dictionary<string, object> d, string key)
        {
            return d != null && d.ContainsKey(key) && d[key] != null;
        }

        public static bool GetBool(Dictionary<string, object> d, string key, bool fallback)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null)
            {
                if (v is bool) return (bool)v;
                bool b;
                if (bool.TryParse(Convert.ToString(v), out b)) return b;
            }
            return fallback;
        }

        public static int GetInt(Dictionary<string, object> d, string key, int fallback)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null)
            {
                try { return Convert.ToInt32(v); } catch { }
            }
            return fallback;
        }

        public static Dictionary<string, object> CreateInitialGameState()
        {
            List<object> teams = new List<object>();
            teams.Add(MakeTeam(0, "Камера", "🎥", "#f59e0b", 0, "Digit1"));
            teams.Add(MakeTeam(1, "Мотор", "🎬", "#38bdf8", 0, "Digit2"));
            teams.Add(MakeTeam(2, "Каскадёры", "⚡", "#f43f5e", 0, "Digit3"));

            Dictionary<string, object> st = new Dictionary<string, object>();
            st["packId"] = "6+";
            st["theme"] = "calm";
            st["themeCustomized"] = false;
            st["slide"] = "splash";
            st["answerOrderMode"] = "queue";
            st["signalMode"] = "hand";
            st["signalModeCustomized"] = false;
            st["penaltyMode"] = "none";
            st["soundEnabled"] = true;
            st["soundVolume"] = 0.85;
            st["ambienceEnabled"] = false;
            st["vfxEnabled"] = true;
            st["audioTarget"] = "operator";
            st["curtainActive"] = false;
            st["hostPeekAnswer"] = true;
            st["customTimerSec"] = 0;
            st["teams"] = teams;
            st["currentTurnTeamIdx"] = 0;
            st["playedCells"] = new Dictionary<string, object>();
            st["activeQuestion"] = null;
            st["timerSnapshot"] = new Dictionary<string, object> { { "left", 25 }, { "total", 25 }, { "paused", false } };
            st["warmupStepIdx"] = 0;
            st["warmupShownAuto"] = false;
            st["warmupSuggested"] = false;
            st["finaleState"] = new Dictionary<string, object> { { "revealed", false }, { "awardedTeams", new Dictionary<string, object>() } };
            return st;
        }

        private static Dictionary<string, object> MakeTeam(int id, string name, string icon, string color, int score, string hotkey)
        {
            Dictionary<string, object> t = new Dictionary<string, object>();
            t["id"] = id; t["name"] = name; t["icon"] = icon; t["color"] = color;
            t["score"] = score; t["hotkey"] = hotkey; t["gamepadId"] = null;
            return t;
        }
    }
}
