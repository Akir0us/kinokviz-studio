using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;

namespace KinokvizLauncher
{
    internal static class ScreenManager
    {
        public static Screen[] SafeGetScreens()
        {
            try
            {
                Screen[] all = Screen.AllScreens;
                if (all != null && all.Length > 0) return all;
            }
            catch { }
            return new Screen[0];
        }

        public static string FindBrowserExe()
        {
            string pf = Environment.GetEnvironmentVariable("ProgramFiles") ?? "C:\\Program Files";
            string pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? "C:\\Program Files (x86)";
            string local = Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? "";
            string[] paths = new string[]
            {
                Path.Combine(pf86, "Microsoft\\Edge\\Application\\msedge.exe"),
                Path.Combine(pf, "Microsoft\\Edge\\Application\\msedge.exe"),
                Path.Combine(pf, "Google\\Chrome\\Application\\chrome.exe"),
                Path.Combine(pf86, "Google\\Chrome\\Application\\chrome.exe"),
                Path.Combine(local, "Google\\Chrome\\Application\\chrome.exe"),
                Path.Combine(local, "Microsoft\\Edge\\Application\\msedge.exe")
            };
            for (int i = 0; i < paths.Length; i++)
                if (!string.IsNullOrEmpty(paths[i]) && File.Exists(paths[i])) return paths[i];
            return null;
        }

        public static List<Dictionary<string, object>> DetectDisplays()
        {
            Screen[] screens = SafeGetScreens();
            List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
            if (screens.Length == 0)
            {
                list.Add(MakeDisplayDict(0, true, "DISPLAY1", new Rectangle(0, 0, 1920, 1080), new Rectangle(0, 0, 1920, 1040)));
                return list;
            }
            List<Screen> ordered = new List<Screen>(screens);
            ordered.Sort(delegate(Screen a, Screen b)
            {
                if (a.Primary != b.Primary) return a.Primary ? -1 : 1;
                bool aLand = a.Bounds.Width >= a.Bounds.Height;
                bool bLand = b.Bounds.Width >= b.Bounds.Height;
                if (aLand != bLand) return aLand ? -1 : 1;
                long aArea = (long)a.Bounds.Width * (long)a.Bounds.Height;
                long bArea = (long)b.Bounds.Width * (long)b.Bounds.Height;
                if (aArea != bArea) return bArea.CompareTo(aArea);
                return 0;
            });
            for (int i = 0; i < ordered.Count; i++)
            {
                Screen s = ordered[i];
                list.Add(MakeDisplayDict(i, s.Primary, s.DeviceName, s.Bounds, s.WorkingArea));
            }
            return list;
        }

        private static Dictionary<string, object> MakeDisplayDict(int idx, bool primary, string name, Rectangle b, Rectangle w)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["index"] = idx; d["primary"] = primary; d["deviceName"] = name ?? ("DISPLAY" + (idx + 1));
            d["bounds"] = RectDict(b); d["workingArea"] = RectDict(w);
            return d;
        }

        private static Dictionary<string, object> RectDict(Rectangle r)
        {
            return new Dictionary<string, object> { { "x", r.X }, { "y", r.Y }, { "width", r.Width }, { "height", r.Height } };
        }

        public static Dictionary<string, object> PickProjectorDisplay(List<Dictionary<string, object>> displays, string preferred)
        {
            if (displays == null || displays.Count == 0) return null;
            string pref = (preferred ?? "").Trim();
            if (!string.IsNullOrEmpty(pref) && !string.Equals(pref, "auto", StringComparison.OrdinalIgnoreCase))
            {
                for (int i = 0; i < displays.Count; i++)
                {
                    string dev = Convert.ToString(displays[i]["deviceName"] ?? "");
                    if (string.Equals(dev, pref, StringComparison.OrdinalIgnoreCase)) return displays[i];
                }
                int slot;
                if (int.TryParse(pref, out slot) && slot >= 0 && slot < displays.Count) return displays[slot];
            }
            return displays.Count > 1 ? displays[1] : null;
        }

        public static Dictionary<string, object> LaunchBrowserWindows(string baseUrl, string mode, string layout, string runtimeDir, bool dryRun)
        {
            return LaunchBrowserWindows(baseUrl, mode, layout, runtimeDir, dryRun, "");
        }

        public static Dictionary<string, object> LaunchBrowserWindows(string baseUrl, string mode, string layout, string runtimeDir, bool dryRun, string projectorDisplay)
        {
            string m = string.IsNullOrEmpty(mode) ? "dual" : mode;
            string lay = string.IsNullOrEmpty(layout) ? "split" : layout;
            List<Dictionary<string, object>> displays = DetectDisplays();
            string browserPath = FindBrowserExe();
            Dictionary<string, object> pRect = (Dictionary<string, object>)displays[0]["workingArea"];
            Dictionary<string, object> chosenSec = PickProjectorDisplay(displays, projectorDisplay);
            Dictionary<string, object> sRect = chosenSec != null ? (Dictionary<string, object>)chosenSec["bounds"] : null;
            string baseProf = Path.Combine(runtimeDir, "browser_profiles");
            List<Dictionary<string, object>> plan = BuildPlan(baseUrl, m, lay, baseProf, pRect, sRect);

            if (!dryRun)
            {
                try { Directory.CreateDirectory(baseProf); } catch { }
                ThreadPool.QueueUserWorkItem(delegate
                {
                    for (int i = 0; i < plan.Count; i++)
                    {
                        if (i > 0) Thread.Sleep(250);
                        SpawnPlannedWindow(browserPath, plan[i]);
                    }
                });
            }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["ok"] = true; res["mode"] = m; res["layout"] = lay; res["browserPath"] = browserPath;
            res["displaysCount"] = displays.Count;
            res["projectorDisplay"] = chosenSec != null ? chosenSec["deviceName"] : null;
            res["windows"] = plan; res["launched"] = plan;
            return res;
        }

        private static List<Dictionary<string, object>> BuildPlan(string baseUrl, string mode, string layout, string baseProf, Dictionary<string, object> p, Dictionary<string, object> s)
        {
            List<Dictionary<string, object>> plan = new List<Dictionary<string, object>>();
            int px = Convert.ToInt32(p["x"]), py = Convert.ToInt32(p["y"]), pw = Convert.ToInt32(p["width"]), ph = Convert.ToInt32(p["height"]);
            int halfW = pw / 2;
            Dictionary<string, object> leftHalf = RectDict(new Rectangle(px, py, halfW, ph));
            Dictionary<string, object> rightHalf = RectDict(new Rectangle(px + halfW, py, pw - halfW, ph));

            if (mode == "doctor")
                plan.Add(PlanItem("doctor", Path.Combine(baseProf, "role_doctor"), baseUrl + "/doctor.html", p, new string[] { "--start-maximized" }));
            else if (mode == "operator")
                plan.Add(PlanItem("operator", Path.Combine(baseProf, "role_operator"), baseUrl + "/", p, new string[] { "--start-maximized" }));
            else if (mode == "projector")
                plan.Add(PlanItem("projector", Path.Combine(baseProf, "role_projector"), baseUrl + "/projector.html", s ?? rightHalf, s != null ? new string[] { "--start-fullscreen" } : new string[0]));
            else
            {
                string opProf = Path.Combine(baseProf, "role_operator");
                string prProf = layout == "tabs" ? opProf : Path.Combine(baseProf, "role_projector");
                if (s != null)
                {
                    plan.Add(PlanItem("operator", opProf, baseUrl + "/", p, new string[] { "--start-maximized" }));
                    plan.Add(PlanItem("projector", prProf, baseUrl + "/projector.html", s, new string[] { "--start-fullscreen" }));
                }
                else if (layout == "operator_only")
                    plan.Add(PlanItem("operator", opProf, baseUrl + "/", p, new string[] { "--start-maximized" }));
                else if (layout == "tabs")
                {
                    plan.Add(PlanItem("operator", opProf, baseUrl + "/", p, new string[] { "--start-maximized" }));
                    plan.Add(PlanItem("projector", prProf, baseUrl + "/projector.html", p, new string[] { "--start-maximized" }));
                }
                else
                {
                    plan.Add(PlanItem("operator", opProf, baseUrl + "/", leftHalf, new string[0]));
                    plan.Add(PlanItem("projector", prProf, baseUrl + "/projector.html", rightHalf, new string[0]));
                }
            }
            return plan;
        }

        private static Dictionary<string, object> PlanItem(string role, string prof, string url, Dictionary<string, object> rect, string[] flags)
        {
            return new Dictionary<string, object> { { "role", role }, { "profileDir", prof }, { "url", url }, { "rect", rect }, { "flags", flags } };
        }

        private static void ClearProfileWindowPlacement(string prof)
        {
            try
            {
                string prefPath = Path.Combine(prof, "Default\\Preferences");
                if (!File.Exists(prefPath)) return;
                Dictionary<string, object> data = JsonUtil.ReadJsonDict(prefPath);
                if (data == null || !data.ContainsKey("browser") || !(data["browser"] is Dictionary<string, object>)) return;
                Dictionary<string, object> br = (Dictionary<string, object>)data["browser"];
                bool changed = br.Remove("app_window_placement");
                if (br.Remove("window_placement")) changed = true;
                if (changed) JsonUtil.WriteJson(prefPath, data);
            }
            catch { }
        }

        private static void SpawnPlannedWindow(string browserPath, Dictionary<string, object> item)
        {
            string url = Convert.ToString(item["url"]);
            string prof = Convert.ToString(item["profileDir"]);
            Dictionary<string, object> r = (Dictionary<string, object>)item["rect"];
            string[] flags = (string[])item["flags"];
            if (string.IsNullOrEmpty(browserPath))
            {
                try { Process.Start(new ProcessStartInfo("cmd.exe", "/c start \"\" \"" + url + "\"") { CreateNoWindow = true, UseShellExecute = false }); } catch { }
                return;
            }
            try { Directory.CreateDirectory(prof); } catch { }
            ClearProfileWindowPlacement(prof);
            string extra = (flags != null && flags.Length > 0) ? (" " + string.Join(" ", flags)) : "";
            string args = string.Format("--user-data-dir=\"{0}\" --app=\"{1}\" --no-first-run --no-default-browser-check --autoplay-policy=no-user-gesture-required --window-position={2},{3} --window-size={4},{5}{6}",
                prof, url, r["x"], r["y"], r["width"], r["height"], extra);
            try { Process.Start(new ProcessStartInfo(browserPath, args) { UseShellExecute = false }); } catch { }
        }
    }
}
