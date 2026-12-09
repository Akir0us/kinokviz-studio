using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace KinokvizLauncher
{
    internal static partial class DoctorUpdater
    {
        private static void FetchRemoteManifest(string rootDir, Dictionary<string, object> settings, Dictionary<string, object> over, out string chosenBase, out Dictionary<string, object> manifest)
        {
            List<string> bases = ResolveCandidateBases(rootDir, settings, over);
            Exception lastErr = null;
            foreach (string b in bases)
            {
                try
                {
                    byte[] raw = FetchBytes(b + "version.json");
                    Dictionary<string, object> m = JsonUtil.ParseDict(Encoding.UTF8.GetString(raw));
                    if (m != null && !string.IsNullOrEmpty(JsonUtil.GetStr(m, "version", "")))
                    {
                        chosenBase = b;
                        manifest = m;
                        return;
                    }
                }
                catch (Exception ex) { lastErr = ex; }
            }
            throw new InvalidOperationException("Не удалось получить version.json: " + (lastErr != null ? lastErr.Message : "нет связи"));
        }

        public static Dictionary<string, object> CheckUpdate(Dictionary<string, object> body, DoctorContext ctx)
        {
            string curVer = ReadLocalVersion(ctx.RootDir);
            string baseUrl;
            Dictionary<string, object> manifest;
            FetchRemoteManifest(ctx.RootDir, ctx.Settings, body, out baseUrl, out manifest);
            string remVer = JsonUtil.GetStr(manifest, "version", curVer);
            return new Dictionary<string, object>
            {
                { "ok", true },
                { "currentVersion", curVer },
                { "remoteVersion", remVer },
                { "updateAvailable", SemverCompare(remVer, curVer) > 0 },
                { "baseUrl", baseUrl },
                { "manifest", manifest }
            };
        }

        public static Dictionary<string, object> ApplyUpdate(Dictionary<string, object> body, DoctorContext ctx)
        {
            string prevVer = ReadLocalVersion(ctx.RootDir);
            string baseUrl;
            Dictionary<string, object> manifest;
            FetchRemoteManifest(ctx.RootDir, ctx.Settings, body, out baseUrl, out manifest);
            string newVer = JsonUtil.GetStr(manifest, "version", prevVer);

            List<string> targets = new List<string>();
            if (manifest.ContainsKey("files") && manifest["files"] is IList)
            {
                foreach (object f in (IList)manifest["files"])
                {
                    string s = Convert.ToString(f);
                    if (AllowedSet.Contains(s)) targets.Add(s);
                }
            }
            if (targets.Count == 0) targets.AddRange(UpdatableFiles);
            if (!targets.Contains("version.json")) targets.Insert(0, "version.json");

            Dictionary<string, byte[]> staged = new Dictionary<string, byte[]>();
            foreach (string rel in targets)
            {
                string encodedRel = EncodeRelUri(rel);
                byte[] buf = FetchBytes(baseUrl + encodedRel);
                if (buf == null || buf.Length == 0) throw new InvalidOperationException("Пустой файл при загрузке: " + rel);
                if (rel == "version.json" && JsonUtil.ParseDict(Encoding.UTF8.GetString(buf)) == null)
                    throw new InvalidOperationException("Повреждён version.json при загрузке");
                staged[rel] = buf;
            }

            string backupId = "backup-" + DateTime.UtcNow.ToString("yyyy-MM-ddTHH-mm-ss-fffZ");
            string backupDir = Path.Combine(ctx.RuntimeDir, Path.Combine("backups", backupId));
            Directory.CreateDirectory(backupDir);
            CopyManagedFiles(ctx.RootDir, backupDir, UpdatableFiles);

            List<string> updated = new List<string>();
            foreach (KeyValuePair<string, byte[]> kv in staged)
            {
                string dst = Path.Combine(ctx.RootDir, kv.Key.Replace('/', Path.DirectorySeparatorChar));
                string dir = Path.GetDirectoryName(dst);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                File.WriteAllBytes(dst, kv.Value);
                updated.Add(kv.Key);
            }
            EnsureBaseline(ctx.RootDir, ctx.RuntimeDir, true);
            ctx.Broadcast(null, new Dictionary<string, object> { { "type", "doctor_reload" }, { "target", "all" } });
            return new Dictionary<string, object>
            {
                { "ok", true }, { "previousVersion", prevVer }, { "version", newVer },
                { "backupId", backupId }, { "updatedFiles", updated },
                { "message", "Обновление до v" + newVer + " установлено (бэкап: " + backupId + ")" }
            };
        }

        public static Dictionary<string, object> RollbackUpdate(DoctorContext ctx)
        {
            List<string> backups = ListBackups(ctx.RuntimeDir);
            if (backups.Count == 0)
                return new Dictionary<string, object> { { "ok", false }, { "error", "Бэкапы для отката ещё не создавались" } };
            string latest = backups[0];
            string srcDir = Path.Combine(ctx.RuntimeDir, Path.Combine("backups", latest));
            List<string> restored = CopyManagedFiles(srcDir, ctx.RootDir, UpdatableFiles);
            EnsureBaseline(ctx.RootDir, ctx.RuntimeDir, true);
            ctx.Broadcast(null, new Dictionary<string, object> { { "type", "doctor_reload" }, { "target", "all" } });
            return new Dictionary<string, object>
            {
                { "ok", true }, { "restoredFrom", latest }, { "version", ReadLocalVersion(ctx.RootDir) },
                { "restoredFiles", restored }, { "message", "Выполнен откат из " + latest }
            };
        }

        private static string EncodeRelUri(string rel)
        {
            string[] parts = rel.Split('/');
            for (int i = 0; i < parts.Length; i++) parts[i] = Uri.EscapeDataString(parts[i]);
            return string.Join("/", parts);
        }
    }
}
