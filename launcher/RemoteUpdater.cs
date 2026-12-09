using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace KinokvizLauncher
{
    internal sealed class DoctorContext
    {
        public string RootDir;
        public string RuntimeDir;
        public int Port;
        public Dictionary<string, object> Settings;
        public Func<Dictionary<string, object>> GetState;
        public Action<Dictionary<string, object>> SetState;
        public Action<Dictionary<string, object>> SaveSettings;
        public Action<Dictionary<string, object>, Dictionary<string, object>> Broadcast;
        public Func<string, Dictionary<string, object>> ReopenScreens;
    }

    internal static partial class DoctorUpdater
    {
        public static List<string> ResolveCandidateBases(string rootDir, Dictionary<string, object> settings, Dictionary<string, object> over)
        {
            Dictionary<string, object> meta = JsonUtil.ReadJsonDict(Path.Combine(rootDir, "version.json"));
            string defRepo = JsonUtil.GetStr(meta, "defaultRepo", JsonUtil.DefaultRepo).Trim();
            if (string.IsNullOrEmpty(defRepo)) defRepo = JsonUtil.DefaultRepo;

            string repo = JsonUtil.GetStr(over, "repo", "").Trim();
            if (string.IsNullOrEmpty(repo)) repo = JsonUtil.GetStr(settings, "repo", "").Trim();
            if (string.IsNullOrEmpty(repo)) repo = defRepo;

            string branch = JsonUtil.GetStr(over, "branch", "").Trim();
            if (string.IsNullOrEmpty(branch)) branch = JsonUtil.GetStr(settings, "branch", JsonUtil.GetStr(meta, "branch", "main")).Trim();
            if (string.IsNullOrEmpty(branch)) branch = "main";

            string subdir = (over != null && over.ContainsKey("subdir") && over["subdir"] != null)
                ? Convert.ToString(over["subdir"])
                : ((settings != null && settings.ContainsKey("subdir") && settings["subdir"] != null)
                    ? Convert.ToString(settings["subdir"])
                    : JsonUtil.GetStr(meta, "subdir", ""));
            subdir = (subdir ?? "").Trim().Trim('/');

            if (repo.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || repo.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                string b = Regex.Replace(repo, @"/version\.json(\?.*)?$", "", RegexOptions.IgnoreCase).TrimEnd('/');
                return new List<string> { b + "/" };
            }
            string clean = Regex.Replace(repo, @"^https?://github\.com/", "", RegexOptions.IgnoreCase);
            clean = Regex.Replace(clean, @"\.git$", "", RegexOptions.IgnoreCase).Trim('/');
            if (!Regex.IsMatch(clean, @"^[\w.-]+/[\w.-]+$"))
                throw new InvalidOperationException("Некорректный формат репозитория: " + repo);
            string rootUrl = "https://raw.githubusercontent.com/" + clean + "/" + Uri.EscapeDataString(branch);
            if (!string.IsNullOrEmpty(subdir))
                return new List<string> { rootUrl + "/" + subdir + "/", rootUrl + "/" };
            return new List<string> { rootUrl + "/", rootUrl + "/kinokviz/" };
        }

        public static byte[] FetchBytes(string url)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.UserAgent = "KINOKVIZ-Studio-Updater/2.2";
            req.Timeout = 9000;
            req.ReadWriteTimeout = 9000;
            req.AllowAutoRedirect = true;
            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            {
                if ((int)resp.StatusCode != 200)
                    throw new InvalidOperationException("HTTP " + (int)resp.StatusCode + " при запросе " + url);
                using (Stream st = resp.GetResponseStream())
                using (MemoryStream ms = new MemoryStream())
                {
                    st.CopyTo(ms);
                    return ms.ToArray();
                }
            }
        }

        public static int SemverCompare(string a, string b)
        {
            string[] pa = (a ?? "0.0.0").TrimStart('v', 'V').Split('.');
            string[] pb = (b ?? "0.0.0").TrimStart('v', 'V').Split('.');
            for (int i = 0; i < 3; i++)
            {
                int na = 0, nb = 0;
                if (i < pa.Length) int.TryParse(pa[i], out na);
                if (i < pb.Length) int.TryParse(pb[i], out nb);
                if (na > nb) return 1;
                if (na < nb) return -1;
            }
            return 0;
        }

        public static List<string> ApplyPrescription(Dictionary<string, object> rx, Dictionary<string, object> st, DoctorContext ctx)
        {
            List<string> ops = new List<string>();
            string theme = JsonUtil.GetStr(rx, "theme", "");
            if (ValidThemes.Contains(theme)) { st["theme"] = theme; st["themeCustomized"] = true; ops.Add("theme=" + theme); }
            string sig = JsonUtil.GetStr(rx, "signalMode", "");
            if (sig == "hand" || sig == "buzzers") { st["signalMode"] = sig; st["signalModeCustomized"] = true; ops.Add("signalMode=" + sig); }
            string sl = JsonUtil.GetStr(rx, "slide", "");
            if (ValidSlides.Contains(sl)) { st["slide"] = sl; ops.Add("slide=" + sl); }
            if (rx.ContainsKey("curtainActive") && rx["curtainActive"] is bool)
            {
                st["curtainActive"] = (bool)rx["curtainActive"];
                ops.Add("curtain=" + st["curtainActive"]);
            }
            IList teams = st.ContainsKey("teams") ? st["teams"] as IList : null;
            ApplyScoreMap(rx, "setScores", teams, false, ops);
            ApplyScoreMap(rx, "adjustScores", teams, true, ops);
            if (rx.ContainsKey("unlockCell") && st.ContainsKey("playedCells") && st["playedCells"] is IDictionary)
            {
                IDictionary pc = (IDictionary)st["playedCells"];
                IList cells = rx["unlockCell"] is IList ? (IList)rx["unlockCell"] : new object[] { rx["unlockCell"] };
                foreach (object c in cells) { string k = Convert.ToString(c); pc.Remove(k); ops.Add("unlockCell=" + k); }
            }
            if (rx.ContainsKey("repo") && ctx.Settings != null && ctx.SaveSettings != null)
            {
                Dictionary<string, object> patch = new Dictionary<string, object>();
                patch["repo"] = Convert.ToString(rx["repo"] ?? "").Trim();
                if (rx.ContainsKey("branch")) patch["branch"] = Convert.ToString(rx["branch"] ?? "main").Trim();
                ctx.SaveSettings(patch);
                ops.Add("repo=" + ctx.Settings["repo"]);
            }
            return ops;
        }

        private static void ApplyScoreMap(Dictionary<string, object> rx, string key, IList teams, bool isDelta, List<string> ops)
        {
            if (teams == null || !rx.ContainsKey(key) || !(rx[key] is IDictionary)) return;
            IDictionary map = (IDictionary)rx[key];
            foreach (DictionaryEntry de in map)
            {
                int idx, val;
                if (int.TryParse(Convert.ToString(de.Key), out idx) && idx >= 0 && idx < teams.Count && int.TryParse(Convert.ToString(de.Value), out val))
                {
                    IDictionary t = teams[idx] as IDictionary;
                    if (t == null) continue;
                    int cur = t.Contains("score") ? Convert.ToInt32(t["score"]) : 0;
                    t["score"] = isDelta ? (cur + val) : val;
                    ops.Add(isDelta ? ("team[" + idx + "]+=" + val) : ("team[" + idx + "].score=" + val));
                }
            }
        }
    }
}
