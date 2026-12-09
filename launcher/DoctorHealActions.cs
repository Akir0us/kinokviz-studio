using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace KinokvizLauncher
{
    internal static partial class DoctorUpdater
    {
        public static Dictionary<string, object> Heal(string action, Dictionary<string, object> body, DoctorContext ctx)
        {
            string act = string.IsNullOrEmpty(action) ? "soft_heal" : action;
            Dictionary<string, object> reloadEvt = new Dictionary<string, object> { { "type", "doctor_reload" }, { "target", "all" } };

            if (act == "soft_heal")
            {
                Dictionary<string, object> clean = SoftSanitizeState(ctx.GetState());
                ctx.SetState(clean);
                ctx.Broadcast(clean, reloadEvt);
                return new Dictionary<string, object>
                {
                    { "ok", true }, { "action", act },
                    { "message", "Мягкое лечение выполнено: зависшие окна сброшены, все очки команд сохранены!" },
                    { "teams", ExtractTeamScores(clean) }
                };
            }
            if (act == "hard_reset")
            {
                Dictionary<string, object> fresh = JsonUtil.CreateInitialGameState();
                ctx.SetState(fresh);
                ctx.Broadcast(fresh, reloadEvt);
                return new Dictionary<string, object> { { "ok", true }, { "action", act }, { "message", "Выполнен полный сброс состояния к начальному экрану" } };
            }
            if (act == "reopen_screens")
            {
                Dictionary<string, object> launch = ctx.ReopenScreens != null ? ctx.ReopenScreens("dual") : new Dictionary<string, object> { { "ok", false } };
                ctx.Broadcast(ctx.GetState(), null);
                return new Dictionary<string, object> { { "ok", true }, { "action", act }, { "message", "Двухэкранный режим перезапущен" }, { "launch", launch } };
            }
            if (act == "repair_files" || act == "restore_files")
            {
                string baseDir = EnsureBaseline(ctx.RootDir, ctx.RuntimeDir, false);
                List<string> restored = new List<string>();
                for (int i = 0; i < UpdatableFiles.Length; i++)
                {
                    string rel = UpdatableFiles[i];
                    string winRel = rel.Replace('/', Path.DirectorySeparatorChar);
                    string bp = Path.Combine(baseDir, winRel), fp = Path.Combine(ctx.RootDir, winRel);
                    if (!File.Exists(bp)) continue;
                    if (!File.Exists(fp) || Sha256Short(fp) != Sha256Short(bp))
                    {
                        string dir = Path.GetDirectoryName(fp);
                        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                        File.Copy(bp, fp, true);
                        restored.Add(rel);
                    }
                }
                Dictionary<string, object> clean = SoftSanitizeState(ctx.GetState());
                ctx.SetState(clean);
                ctx.Broadcast(clean, reloadEvt);
                return new Dictionary<string, object>
                {
                    { "ok", true }, { "action", act }, { "restoredFiles", restored },
                    { "message", restored.Count > 0 ? ("Восстановлено файлов: " + restored.Count) : "Все файлы целы, повреждений не найдено" }
                };
            }
            if (act == "apply_code" || act == "heal_code")
            {
                Dictionary<string, object> rx = DecodeHealCode(JsonUtil.GetStr(body, "code", ""));
                Dictionary<string, object> st = SoftSanitizeState(ctx.GetState());
                List<string> ops = ApplyPrescription(rx, st, ctx);
                ctx.SetState(st);
                bool reload = JsonUtil.GetBool(rx, "reload", true);
                ctx.Broadcast(st, reload ? reloadEvt : null);
                return new Dictionary<string, object> { { "ok", true }, { "action", act }, { "operations", ops }, { "message", "Код дистанционного лечения успешно применён" } };
            }
            if (act == "check_remote_prescription" || act == "remote_heal")
            {
                List<string> bases = ResolveCandidateBases(ctx.RootDir, ctx.Settings, body);
                string[] rxFiles = new string[] { "doctor_prescription.json", "doctor_patch.json" };
                Exception lastErr = null;
                foreach (string b in bases)
                {
                    foreach (string rf in rxFiles)
                    {
                        try
                        {
                            string raw = Encoding.UTF8.GetString(FetchBytes(b + rf));
                            Dictionary<string, object> rx = JsonUtil.ParseDict(raw);
                            if (rx != null && rx.ContainsKey("active") && rx["active"] is bool && !((bool)rx["active"]))
                                return new Dictionary<string, object> { { "ok", true }, { "action", act }, { "applied", false }, { "message", "Удалённый рецепт найден, но неактивен" } };
                            Dictionary<string, object> st = SoftSanitizeState(ctx.GetState());
                            List<string> ops = ApplyPrescription(rx ?? new Dictionary<string, object>(), st, ctx);
                            ctx.SetState(st);
                            ctx.Broadcast(st, reloadEvt);
                            return new Dictionary<string, object> { { "ok", true }, { "action", act }, { "applied", true }, { "operations", ops }, { "message", "Удалённый рецепт с GitHub успешно применён" } };
                        }
                        catch (Exception ex) { lastErr = ex; }
                    }
                }
                return new Dictionary<string, object> { { "ok", false }, { "action", act }, { "error", "Рецепт лечения не найден (" + (lastErr != null ? lastErr.Message : "нет ответа") + ")" } };
            }
            throw new InvalidOperationException("Неизвестное действие Доктора: " + act);
        }

        private static List<Dictionary<string, object>> ExtractTeamScores(Dictionary<string, object> st)
        {
            List<Dictionary<string, object>> res = new List<Dictionary<string, object>>();
            IList teams = st != null && st.ContainsKey("teams") ? st["teams"] as IList : null;
            if (teams == null) return res;
            foreach (object item in teams)
            {
                IDictionary t = item as IDictionary;
                if (t != null) res.Add(new Dictionary<string, object> { { "name", t["name"] }, { "score", t["score"] } });
            }
            return res;
        }
    }
}
