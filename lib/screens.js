const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawn } = require("node:child_process");

let cachedDisplays = null;
let cachedAt = 0;

function isLandscapeDisplay(d) {
  const b = (d && d.bounds) || {};
  return (Number(b.width) || 0) >= (Number(b.height) || 0);
}

function displayArea(d) {
  const b = (d && d.bounds) || {};
  return (Number(b.width) || 0) * (Number(b.height) || 0);
}

function sortDisplaysSmart(list) {
  return list.slice().sort((a, b) => {
    const pDiff = Number(Boolean(b.primary)) - Number(Boolean(a.primary));
    if (pDiff !== 0) return pDiff;
    const landDiff = Number(isLandscapeDisplay(b)) - Number(isLandscapeDisplay(a));
    if (landDiff !== 0) return landDiff;
    const areaDiff = displayArea(b) - displayArea(a);
    if (areaDiff !== 0) return areaDiff;
    return (Number(a.index) || 0) - (Number(b.index) || 0);
  });
}

function pickProjectorDisplay(displays, preferred) {
  if (!Array.isArray(displays) || displays.length === 0) return null;
  const pref = preferred !== undefined && preferred !== null ? String(preferred).trim() : "";
  if (pref && pref !== "auto") {
    const byName = displays.find((d) => String(d.deviceName || "").toLowerCase() === pref.toLowerCase());
    if (byName) return byName;
    if (/^\d+$/.test(pref)) {
      const num = Number(pref);
      const bySlot = displays[num] || displays.find((d) => Number(d.index) === num);
      if (bySlot && (!bySlot.primary || displays.length === 1)) return bySlot;
      if (bySlot) return bySlot;
    }
  }
  return displays.length > 1 ? displays[1] : null;
}
function fallbackDisplays() {
  return [{
    index: 0,
    primary: true,
    deviceName: "DISPLAY1",
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workingArea: { x: 0, y: 0, width: 1920, height: 1040 }
  }];
}

function detectDisplays(forceRefresh) {
  if (!forceRefresh && cachedDisplays && (Date.now() - cachedAt) < 3000) {
    return cachedDisplays;
  }
  if (process.platform !== "win32") {
    cachedDisplays = fallbackDisplays();
    cachedAt = Date.now();
    return cachedDisplays;
  }
  try {
    const psCmd = [
      "Add-Type -AssemblyName System.Windows.Forms;",
      "$i = 0;",
      "$arr = @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object {",
      "  @{ index = $i++; primary = $_.Primary; deviceName = $_.DeviceName;",
      "     bounds = @{ x = $_.Bounds.X; y = $_.Bounds.Y; width = $_.Bounds.Width; height = $_.Bounds.Height };",
      "     workingArea = @{ x = $_.WorkingArea.X; y = $_.WorkingArea.Y; width = $_.WorkingArea.Width; height = $_.WorkingArea.Height } }",
      "});",
      "ConvertTo-Json -InputObject $arr -Compress -Depth 4"
    ].join(" ");
    const raw = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", psCmd], {
      encoding: "utf8",
      timeout: 3500,
      windowsHide: true
    }).trim();
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    if (list.length > 0 && list[0] && list[0].bounds) {
      const sorted = sortDisplaysSmart(list);
      cachedDisplays = sorted;
      cachedAt = Date.now();
      return sorted;
    }
  } catch (_) {}
  cachedDisplays = fallbackDisplays();
  cachedAt = Date.now();
  return cachedDisplays;
}

function findChromiumBrowser() {
  const env = process.env;
  const candidates = [
    path.join(env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft\\Edge\\Application\\msedge.exe"),
    path.join(env.ProgramFiles || "C:\\Program Files", "Microsoft\\Edge\\Application\\msedge.exe"),
    path.join(env.ProgramFiles || "C:\\Program Files", "Google\\Chrome\\Application\\chrome.exe"),
    path.join(env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Google\\Chrome\\Application\\chrome.exe"),
    path.join(env.LOCALAPPDATA || "", "Google\\Chrome\\Application\\chrome.exe"),
    path.join(env.LOCALAPPDATA || "", "Microsoft\\Edge\\Application\\msedge.exe")
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function clearProfileWindowPlacement(profileDir) {
  try {
    const prefFile = path.join(profileDir, "Default", "Preferences");
    if (!fs.existsSync(prefFile)) return;
    const raw = JSON.parse(fs.readFileSync(prefFile, "utf8"));
    if (raw && raw.browser && (raw.browser.app_window_placement || raw.browser.window_placement)) {
      delete raw.browser.app_window_placement;
      delete raw.browser.window_placement;
      fs.writeFileSync(prefFile, JSON.stringify(raw), "utf8");
    }
  } catch (_) {}
}

function spawnAppWindow(browserPath, profileDir, url, rect, extraFlags) {
  fs.mkdirSync(profileDir, { recursive: true });
  clearProfileWindowPlacement(profileDir);
  const args = [
    `--user-data-dir=${profileDir}`,
    `--app=${url}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--autoplay-policy=no-user-gesture-required"
  ];
  if (rect) {
    args.push(`--window-position=${rect.x},${rect.y}`);
    args.push(`--window-size=${rect.width},${rect.height}`);
  }
  if (Array.isArray(extraFlags)) args.push(...extraFlags);
  const child = spawn(browserPath, args, { detached: true, stdio: "ignore", windowsHide: false });
  child.unref();
}

function launchBrowserWindows(opts) {
  const { baseUrl, mode = "dual", layout = "split", runtimeDir, dryRun = false, projectorDisplay = "" } = opts || {};
  const displays = Array.isArray(opts && opts.displaysOverride) && opts.displaysOverride.length
    ? sortDisplaysSmart(opts.displaysOverride)
    : detectDisplays(true);
  const browserPath = findChromiumBrowser();
  const primary = displays[0].workingArea || displays[0].bounds;
  const chosenSecondary = pickProjectorDisplay(displays, projectorDisplay);
  const secondary = chosenSecondary ? chosenSecondary.bounds : null;
  const baseProfileDir = path.join(runtimeDir || path.join(process.cwd(), ".runtime"), "browser_profiles");

  const plan = [];
  if (mode === "doctor") {
    plan.push({ role: "doctor", profileDir: path.join(baseProfileDir, "role_doctor"), url: `${baseUrl}/doctor.html`, rect: primary, flags: ["--start-maximized"] });
  } else if (mode === "projector") {
    const pDir = path.join(baseProfileDir, "role_projector");
    if (secondary) {
      plan.push({ role: "projector", profileDir: pDir, url: `${baseUrl}/projector.html`, rect: secondary, flags: ["--start-fullscreen"] });
    } else {
      const halfW = Math.floor(primary.width / 2);
      plan.push({
        role: "projector",
        profileDir: pDir,
        url: `${baseUrl}/projector.html`,
        rect: { x: primary.x + halfW, y: primary.y, width: primary.width - halfW, height: primary.height },
        flags: []
      });
    }
  } else {
    // mode === "dual"
    const opDir = path.join(baseProfileDir, "role_operator");
    const prDir = path.join(baseProfileDir, "role_projector");
    if (secondary) {
      plan.push({ role: "operator", profileDir: opDir, url: `${baseUrl}/`, rect: primary, flags: ["--start-maximized"] });
      plan.push({ role: "projector", profileDir: prDir, url: `${baseUrl}/projector.html`, rect: secondary, flags: ["--start-fullscreen"] });
    } else if (layout === "operator_only") {
      plan.push({ role: "operator", profileDir: opDir, url: `${baseUrl}/`, rect: primary, flags: ["--start-maximized"] });
    } else {
      const halfW = Math.floor(primary.width / 2);
      plan.push({
        role: "operator",
        profileDir: opDir,
        url: `${baseUrl}/`,
        rect: { x: primary.x, y: primary.y, width: halfW, height: primary.height },
        flags: []
      });
      plan.push({
        role: "projector",
        profileDir: prDir,
        url: `${baseUrl}/projector.html`,
        rect: { x: primary.x + halfW, y: primary.y, width: primary.width - halfW, height: primary.height },
        flags: []
      });
    }
  }

  if (!dryRun) {
    fs.mkdirSync(baseProfileDir, { recursive: true });
    if (browserPath) {
      plan.forEach((item, idx) => {
        setTimeout(() => spawnAppWindow(browserPath, item.profileDir, item.url, item.rect, item.flags), idx * 250);
      });
    } else if (process.platform === "win32") {
      plan.forEach((item) => {
        const ch = spawn("cmd.exe", ["/c", "start", "", item.url], { detached: true, stdio: "ignore", windowsHide: true });
        ch.unref();
      });
    }
  }

  return {
    ok: true,
    mode,
    layout,
    browserPath,
    displaysCount: displays.length,
    projectorDisplay: chosenSecondary ? chosenSecondary.deviceName : null,
    windows: plan
  };
}

module.exports = { detectDisplays, sortDisplaysSmart, pickProjectorDisplay, findChromiumBrowser, launchBrowserWindows };
