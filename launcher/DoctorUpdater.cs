using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;

namespace KinokvizLauncher
{
    internal static partial class DoctorUpdater
    {
        public static readonly string[] UpdatableFiles = new string[]
        {
            "version.json", "index.html", "projector.html", "doctor.html", "ПРОГРАММА_И_КНОПКИ.html",
            "css/style.css", "css/studio.css",
            "js/questions.js", "js/questions_adult.js", "js/audio.js", "js/vfx.js",
            "js/sync.js", "js/engine.js", "js/media.js", "js/app.js", "js/projector.js",
            "lib/screens.js", "lib/doctor_updater.js", "server.js"
        };

        private static readonly HashSet<string> AllowedSet = new HashSet<string>(UpdatableFiles, StringComparer.Ordinal);
        private static readonly HashSet<string> ValidSlides = new HashSet<string>(new string[] { "splash", "rules", "luck", "board", "warmup", "finale", "podium" });
        private static readonly HashSet<string> ValidThemes = new HashSet<string>(new string[] { "calm", "studio", "neon", "noir" });

        public static string Sha256Short(string filePath)
        {
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(File.ReadAllBytes(filePath));
                StringBuilder sb = new StringBuilder(16);
                for (int i = 0; i < 8; i++) sb.Append(hash[i].ToString("x2"));
                return sb.ToString();
            }
        }

        public static List<string> CopyManagedFiles(string srcRoot, string dstRoot, IEnumerable<string> fileList)
        {
            List<string> copied = new List<string>();
            foreach (string rel in fileList)
            {
                if (!AllowedSet.Contains(rel)) continue;
                string winRel = rel.Replace('/', Path.DirectorySeparatorChar);
                string src = Path.Combine(srcRoot, winRel);
                if (!File.Exists(src)) continue;
                string dst = Path.Combine(dstRoot, winRel);
                string dir = Path.GetDirectoryName(dst);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                File.Copy(src, dst, true);
                copied.Add(rel);
            }
            return copied;
        }

        public static string EnsureBaseline(string rootDir, string runtimeDir, bool force)
        {
            string baseDir = Path.Combine(runtimeDir, "baseline");
            string marker = Path.Combine(baseDir, "version.json");
            if (!force && File.Exists(marker)) return baseDir;
            Directory.CreateDirectory(baseDir);
            CopyManagedFiles(rootDir, baseDir, UpdatableFiles);
            return baseDir;
        }

        public static string ReadLocalVersion(string rootDir)
        {
            Dictionary<string, object> meta = JsonUtil.ReadJsonDict(Path.Combine(rootDir, "version.json"));
            string v = JsonUtil.GetStr(meta, "version", "2.2.0");
            return string.IsNullOrEmpty(v) ? "2.2.0" : v;
        }

        public static List<string> ListBackups(string runtimeDir)
        {
            string bDir = Path.Combine(runtimeDir, "backups");
            List<string> list = new List<string>();
            if (!Directory.Exists(bDir)) return list;
            string[] dirs = Directory.GetDirectories(bDir, "backup-*");
            for (int i = 0; i < dirs.Length; i++) list.Add(Path.GetFileName(dirs[i]));
            list.Sort(StringComparer.Ordinal);
            list.Reverse();
            return list;
        }

        public static Dictionary<string, object> SoftSanitizeState(Dictionary<string, object> cur)
        {
            if (cur == null || string.IsNullOrEmpty(JsonUtil.GetStr(cur, "packId", "")) || !(cur.ContainsKey("teams") && cur["teams"] is IList))
                return JsonUtil.CreateInitialGameState();

            Dictionary<string, object> st = JsonUtil.ParseDict(JsonUtil.Serialize(cur)) ?? JsonUtil.CreateInitialGameState();
            st["activeQuestion"] = null;
            if (st.ContainsKey("active")) st["active"] = null;
            if (st.ContainsKey("modal")) st["modal"] = null;
            st["curtainActive"] = false;
            string slide = JsonUtil.GetStr(st, "slide", "board");
            if (!ValidSlides.Contains(slide)) st["slide"] = "board";
            return st;
        }

        public static Dictionary<string, object> DecodeHealCode(string rawCode)
        {
            string s = (rawCode ?? "").Trim();
            if (!s.StartsWith("KVZ-HEAL:", StringComparison.Ordinal))
                throw new InvalidOperationException("Код лечения должен начинаться с KVZ-HEAL:");
            string payload = s.Substring("KVZ-HEAL:".Length).Trim().Replace('-', '+').Replace('_', '/');
            if (string.IsNullOrEmpty(payload)) throw new InvalidOperationException("Пустой код лечения");
            int mod = payload.Length % 4;
            if (mod == 2) payload += "==";
            else if (mod == 3) payload += "=";
            string json = Encoding.UTF8.GetString(Convert.FromBase64String(payload));
            Dictionary<string, object> obj = JsonUtil.ParseDict(json);
            if (obj == null) throw new InvalidOperationException("Некорректная структура рецепта");
            return obj;
        }

        public static Dictionary<string, object> Diagnose(string rootDir, string runtimeDir, Dictionary<string, object> curState, int port, int projectorCount, int operatorCount)
        {
            string baseDir = EnsureBaseline(rootDir, runtimeDir, false);
            List<string> issues = new List<string>(), missing = new List<string>(), modified = new List<string>();
            Dictionary<string, object> checksums = new Dictionary<string, object>();
            for (int i = 0; i < UpdatableFiles.Length; i++)
            {
                string rel = UpdatableFiles[i];
                string fp = Path.Combine(rootDir, rel.Replace('/', Path.DirectorySeparatorChar));
                if (!File.Exists(fp)) { missing.Add(rel); issues.Add("Отсутствует файл: " + rel); continue; }
                FileInfo fi = new FileInfo(fp);
                if (fi.Length == 0) issues.Add("Пустой файл: " + rel);
                string hash = Sha256Short(fp);
                checksums[rel] = new Dictionary<string, object> { { "size", fi.Length }, { "sha256", hash } };
                string bp = Path.Combine(baseDir, rel.Replace('/', Path.DirectorySeparatorChar));
                if (File.Exists(bp) && Sha256Short(bp) != hash) modified.Add(rel);
            }
            List<string> backups = ListBackups(runtimeDir);
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = true; res["healthy"] = issues.Count == 0; res["version"] = ReadLocalVersion(rootDir);
            res["port"] = port; res["timestamp"] = DateTime.UtcNow.ToString("o");
            res["projectorCount"] = projectorCount; res["operatorCount"] = operatorCount;
            res["connections"] = new Dictionary<string, object> { { "projectorCount", projectorCount }, { "operatorCount", operatorCount } };
            res["filesChecked"] = checksums.Count; res["missingFiles"] = missing;
            res["modifiedFiles"] = modified; res["modifiedFromBaseline"] = modified;
            res["issues"] = issues; res["packCount"] = 4; res["questionCount"] = 124; res["totalQuestions"] = 124;
            res["backups"] = backups; res["backupsCount"] = backups.Count; res["checksums"] = checksums;
            return res;
        }
    }
}
