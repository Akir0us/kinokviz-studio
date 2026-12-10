const http = require("node:http");
const net = require("node:net");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const DATA = require("./js/questions_adult.js");
const ENG = require("./js/engine.js");
const screens = require("./lib/screens.js");
const doc = require("./lib/doctor_updater.js");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg"
};

function readJsonSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_) {}
  return fallback;
}

function writeJsonSafe(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj), "utf8");
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": body.length
  });
  res.end(body);
}

function readBodyJson(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(Object.assign(new Error("Слишком большой запрос"), { statusCode: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (_) {
        reject(Object.assign(new Error("Некорректный JSON"), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function createKinokvizServer(options) {
  const opts = options || {};
  const rootDir = opts.rootDir ? path.resolve(opts.rootDir) : __dirname;
  const runtimeDir = opts.runtimeDir ? path.resolve(opts.runtimeDir) : path.join(rootDir, ".runtime");
  fs.mkdirSync(runtimeDir, { recursive: true });
  doc.ensureBaseline(rootDir, runtimeDir, false);

  const stateFile = path.join(runtimeDir, "state.json");
  const settingsFile = path.join(runtimeDir, "settings.json");
  const verMeta = readJsonSafe(path.join(rootDir, "version.json"), {});
  const defaultRepo = String(verMeta.defaultRepo || "Akir0us/kinokviz-studio").trim();
  const defaultSubdir = verMeta.subdir !== undefined ? String(verMeta.subdir) : "";
  const savedSettings = readJsonSafe(settingsFile, {}) || {};
  const hadEmptyRepo = !savedSettings.repo || !String(savedSettings.repo).trim();

  let gameState = readJsonSafe(stateFile, null) || ENG.createInitialState(DATA, { packId: "6+", teamCount: 3 });
  let settings = Object.assign({
    repo: defaultRepo,
    branch: verMeta.branch || "main",
    subdir: defaultSubdir,
    singleMonitorLayout: "split",
    projectorDisplay: "",
    preferredBuzzerIp: ""
  }, savedSettings);
  if (hadEmptyRepo) {
    settings.repo = defaultRepo;
    settings.subdir = defaultSubdir;
    if (fs.existsSync(settingsFile)) writeJsonSafe(settingsFile, settings);
  }

  let seq = 1;
  const clients = new Set();

  function getCounts() {
    let projectorCount = 0;
    let operatorCount = 0;
    const buzzerTeams = {};
    for (const c of clients) {
      if (c.role === "projector") projectorCount++;
      if (c.role === "operator") operatorCount++;
      if (c.role === "buzzer" && c.team !== "") {
        buzzerTeams[c.team] = (buzzerTeams[c.team] || 0) + 1;
      }
    }
    return { projectorCount, operatorCount, buzzerTeams, totalClients: clients.size };
  }

  function setState(nextState) {
    gameState = nextState;
    writeJsonSafe(stateFile, gameState);
  }

  function saveSettings(nextSettings) {
    settings = Object.assign(settings, nextSettings || {});
    if (!settings.repo || !String(settings.repo).trim()) {
      settings.repo = defaultRepo;
    }
    writeJsonSafe(settingsFile, settings);
    return settings;
  }

  function broadcast(payload) {
    seq++;
    const counts = getCounts();
      const msg = JSON.stringify({
      seq,
      sender: payload && payload.sender ? payload.sender : "server",
      state: payload && payload.state !== undefined ? payload.state : undefined,
      event: payload && payload.event !== undefined ? payload.event : undefined,
      projectorCount: counts.projectorCount,
      buzzerTeams: counts.buzzerTeams
    });
    for (const c of clients) {
      try { c.res.write(`data: ${msg}\n\n`); } catch (_) {}
    }
    return seq;
  }

  function isVirtualAdapter(name, ip) {
    const low = String(name || "").toLowerCase();
    if (/virtualbox|vbox|vmware|wintun|wireguard|hyper-v|vethernet|docker|wsl|loopback|vmvapp|sing-box|nekoray|clash|xray|v2ray|tun2socks|tailscale|zerotier|hamachi|openvpn|\btun\b|\btap\b/.test(low)) return true;
    const s = String(ip || "");
    if (s.startsWith("192.168.56.") || s.startsWith("172.19.")) return true;
    return false;
  }

  function getNetworkAdapters(port) {
    const list = [];
    const ifaces = os.networkInterfaces();
    const pref = String(settings.preferredBuzzerIp || "").trim();
    for (const name of Object.keys(ifaces)) {
      for (const info of ifaces[name] || []) {
        if (!info || info.family !== "IPv4" || info.internal) continue;
        const ip = info.address;
        if (!ip || ip.startsWith("127.") || ip.startsWith("169.254.")) continue;
        const virt = isVirtualAdapter(name, ip);
        let score = virt ? -100 : 10;
        if (ip === pref) score += 500;
        if (/wi-fi|wifi|wlan|беспровод|rndis|modem|модем|hotspot|usb/i.test(name)) score += 60;
        if (ip === "192.168.137.1") score += 40;
        if (ip.startsWith("192.168.")) score += 20;
        list.push({
          name,
          ip,
          isVirtual: virt,
          preferred: ip === pref,
          url: `http://${ip}:${port}/buzzer.html`,
          _score: score
        });
      }
    }
    list.sort((a, b) => b._score - a._score);
    const hasReal = list.some((x) => !x.isVirtual);
    const filtered = hasReal ? list.filter((x) => !x.isVirtual) : list;
    return filtered.map(({ _score, ...rest }) => rest);
  }

  function getLanIps() {
    return getNetworkAdapters(opts.port || 8765).map((a) => a.ip);
  }

  function currentBaseUrl(server) {
    const addr = server.address();
    const p = addr && typeof addr === "object" ? addr.port : (opts.port || 8765);
    return `http://127.0.0.1:${p}`;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url || "/", "http://127.0.0.1");
      const pathname = decodeURIComponent(u.pathname);

      if (pathname === "/api/health" && req.method === "GET") {
        const counts = getCounts();
        return sendJson(res, 200, {
          ok: true,
          app: "KINOKVIZ Studio",
          version: doc.readLocalVersion(rootDir),
          rootDir,
          lanApi: true,
          features: ["network", "buzz", "lan"],
          pid: process.pid,
          projectorCount: counts.projectorCount
        });
      }

      if (pathname === "/api/shutdown" && req.method === "POST") {
        const ra = String(req.socket && req.socket.remoteAddress || "");
        if (ra !== "127.0.0.1" && ra !== "::1" && ra !== "::ffff:127.0.0.1") {
          return sendJson(res, 403, { ok: false, error: "Forbidden" });
        }
        sendJson(res, 200, { ok: true, shuttingDown: true });
        setTimeout(() => {
          for (const c of clients) { try { c.res.end(); } catch (_) {} }
          clients.clear();
          try { server.close(); } catch (_) {}
          process.exit(0);
        }, 60);
        return;
      }

      if (pathname === "/api/events" && req.method === "GET") {
        const role = u.searchParams.get("role") || "client";
        const sender = u.searchParams.get("sender") || "";
        const team = u.searchParams.get("team") || "";
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive"
        });
        const client = { res, role, sender, team };
        clients.add(client);
        const counts = getCounts();
        res.write(`data: ${JSON.stringify({ seq, sender: "server", state: gameState, projectorCount: counts.projectorCount, buzzerTeams: counts.buzzerTeams })}\n\n`);
        if (role === "projector" || role === "buzzer") broadcast({});
        const hb = setInterval(() => { try { res.write(": ping\n\n"); } catch (_) {} }, 18000);
        req.on("close", () => {
          clearInterval(hb);
          clients.delete(client);
          if (role === "projector" || role === "buzzer") broadcast({});
        });
        return;
      }

      if (pathname === "/api/state") {
        if (req.method === "GET") {
          return sendJson(res, 200, Object.assign({ ok: true, seq, state: gameState }, getCounts()));
        }
        if (req.method === "POST") {
          const body = await readBodyJson(req);
          if (body && body.state && body.state.packId) setState(body.state);
          const nextSeq = broadcast({ sender: body.sender, state: gameState, event: body.event || null });
          return sendJson(res, 200, Object.assign({ ok: true, seq: nextSeq }, getCounts()));
        }
      }

      if (pathname === "/api/event" && req.method === "POST") {
        const body = await readBodyJson(req);
        const nextSeq = broadcast({ sender: body.sender, event: body.event || null });
        return sendJson(res, 200, { ok: true, seq: nextSeq });
      }

      if (pathname === "/api/network" && req.method === "GET") {
        const addr = server.address();
        const port = addr && typeof addr === "object" ? addr.port : (opts.port || 8765);
        const adapters = getNetworkAdapters(port);
        return sendJson(res, 200, {
          ok: true,
          port,
          preferredIp: settings.preferredBuzzerIp || "",
          ips: adapters.map((a) => a.ip),
          adapters,
          buzzerUrls: adapters.map((a) => a.url)
        });
      }

      if (pathname === "/api/buzz" && req.method === "POST") {
        const body = await readBodyJson(req);
        const teamIdx = Number(body && body.teamIdx);
        const aq = gameState && gameState.activeQuestion;
        const canBuzz = Boolean(
          aq &&
          !aq.revealed &&
          aq.answeringTeamIdx === null &&
          Number.isInteger(teamIdx) &&
          teamIdx >= 0 &&
          Array.isArray(gameState.teams) &&
          teamIdx < gameState.teams.length &&
          !(Array.isArray(aq.attemptedTeams) && aq.attemptedTeams.includes(teamIdx))
        );
        if (canBuzz) {
          aq.answeringTeamIdx = teamIdx;
          setState(gameState);
          const nextSeq = broadcast({
            sender: (body && body.sender) || "phone",
            state: gameState,
            event: { type: "buzz", teamIdx }
          });
          return sendJson(res, 200, { ok: true, accepted: true, teamIdx, seq: nextSeq });
        }
        return sendJson(res, 200, {
          ok: true,
          accepted: false,
          winnerTeamIdx: aq ? aq.answeringTeamIdx : null
        });
      }

      if (pathname === "/api/settings") {
        if (req.method === "GET") {
          return sendJson(res, 200, { ok: true, version: doc.readLocalVersion(rootDir), settings });
        }
        if (req.method === "POST") {
          const body = await readBodyJson(req);
          const patch = {};
          for (const k of ["repo", "branch", "subdir", "singleMonitorLayout", "projectorDisplay", "preferredBuzzerIp"]) {
            if (body[k] !== undefined) patch[k] = String(body[k]).trim();
          }
          return sendJson(res, 200, { ok: true, settings: saveSettings(patch) });
        }
      }

      if (pathname === "/api/screens" && req.method === "GET") {
        const displays = screens.detectDisplays(false);
        return sendJson(res, 200, Object.assign({ ok: true, url: currentBaseUrl(server), displays, projectorDisplay: settings.projectorDisplay || "" }, getCounts()));
      }

      if (pathname === "/api/screens/launch" && req.method === "POST") {
        const body = await readBodyJson(req);
        if (body.projectorDisplay !== undefined) {
          saveSettings({ projectorDisplay: String(body.projectorDisplay).trim() });
        }
        const launch = screens.launchBrowserWindows({
          baseUrl: currentBaseUrl(server),
          mode: body.mode || "dual",
          layout: body.layout || settings.singleMonitorLayout || "split",
          projectorDisplay: body.projectorDisplay !== undefined ? body.projectorDisplay : settings.projectorDisplay,
          runtimeDir,
          dryRun: Boolean(opts.noLaunch || body.dryRun)
        });
        return sendJson(res, 200, launch);
      }

      const docCtx = {
        rootDir,
        runtimeDir,
        ENG,
        DATA,
        getState: () => gameState,
        setState,
        getCounts,
        settings,
        saveSettings,
        broadcast,
        port: server.address() ? server.address().port : 8765,
        onReopenScreens: (mode) => screens.launchBrowserWindows({
          baseUrl: currentBaseUrl(server),
          mode: mode || "dual",
          layout: settings.singleMonitorLayout || "split",
          projectorDisplay: settings.projectorDisplay || "",
          runtimeDir,
          dryRun: Boolean(opts.noLaunch)
        })
      };

      if (pathname === "/api/doctor/diagnose" && req.method === "GET") {
        return sendJson(res, 200, doc.diagnose(docCtx));
      }
      if (pathname === "/api/doctor/heal" && req.method === "POST") {
        const body = await readBodyJson(req);
        return sendJson(res, 200, await doc.heal(docCtx, body));
      }
      if (pathname === "/api/update/check" && req.method === "POST") {
        const body = await readBodyJson(req);
        return sendJson(res, 200, await doc.checkUpdate(docCtx, body));
      }
      if (pathname === "/api/update/apply" && req.method === "POST") {
        const body = await readBodyJson(req);
        return sendJson(res, 200, await doc.applyUpdate(docCtx, body));
      }
      if (pathname === "/api/update/rollback" && req.method === "POST") {
        return sendJson(res, 200, doc.rollbackUpdate(docCtx));
      }

      // Static files
      const relReq = (pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "")).replace(/\\/g, "/");
      if (/^(\.runtime|\.git)(\/|$)/i.test(relReq)) {
        return sendJson(res, 403, { ok: false, error: "Forbidden" });
      }
      const fullPath = path.resolve(rootDir, relReq);
      const insideRoot = fullPath === rootDir || fullPath.startsWith(rootDir + path.sep);
      if (!insideRoot || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        return sendJson(res, 404, { ok: false, error: "Not found" });
      }
      const ext = path.extname(fullPath).toLowerCase();
      const mime = MIME_TYPES[ext] || "application/octet-stream";
      const cache = /\.(jpg|jpeg|png|ico)$/i.test(ext) ? "public, max-age=300" : "no-store";
      res.writeHead(200, { "Content-Type": mime, "Cache-Control": cache });
      fs.createReadStream(fullPath).pipe(res);
    } catch (err) {
      sendJson(res, err.statusCode || 500, { ok: false, error: err.message || "Server error" });
    }
  });

  return {
    server,
    getState: () => gameState,
    getSettings: () => settings,
    close: () => new Promise((resolve) => {
      for (const c of clients) { try { c.res.end(); } catch (_) {} }
      clients.clear();
      if (typeof server.closeAllConnections === "function") server.closeAllConnections();
      server.close(() => resolve());
    })
  };
}

function probeExistingServer(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/health`, { timeout: 900 }, (res) => {
      let raw = "";
      res.on("data", (c) => { raw += c; });
      res.on("end", () => {
        try {
          const j = JSON.parse(raw);
          const sameDir = j && j.rootDir && path.resolve(j.rootDir) === path.resolve(__dirname);
          resolve(Boolean(j && j.ok && j.app === "KINOKVIZ Studio" && j.lanApi && sameDir));
        } catch (_) { resolve(false); }
      });
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => { req.destroy(); resolve(false); });
  });
}

function postLocalLaunch(port, mode) {
  return new Promise((resolve) => {
    const data = Buffer.from(JSON.stringify({ mode }), "utf8");
    const req = http.request({
      hostname: "127.0.0.1",
      port,
      path: "/api/screens/launch",
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": data.length },
      timeout: 2000
    }, (res) => { res.resume(); res.on("end", () => resolve(true)); });
    req.on("error", () => resolve(false));
    req.write(data);
    req.end();
  });
}

function isLoopbackBusy(port) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host: "127.0.0.1", port });
    let settled = false;
    const done = (busy) => {
      if (settled) return;
      settled = true;
      try { sock.destroy(); } catch (_) {}
      resolve(busy);
    };
    sock.setTimeout(90);
    sock.once("connect", () => done(true));
    sock.once("timeout", () => done(false));
    sock.once("error", () => done(false));
  });
}

function probeSelfPid(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/health`, { timeout: 600 }, (res) => {
      let raw = "";
      res.on("data", (c) => { raw += c; });
      res.on("end", () => {
        try {
          const j = JSON.parse(raw);
          resolve(Boolean(j && j.ok && j.pid === process.pid));
        } catch (_) { resolve(false); }
      });
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => { req.destroy(); resolve(false); });
  });
}

async function startCli() {
  const args = process.argv.slice(2);
  const portIdx = args.indexOf("--port");
  const basePort = portIdx !== -1 && Number(args[portIdx + 1]) ? Number(args[portIdx + 1]) : 8790;
  const noBrowser = args.includes("--no-browser");
  const mode = args.includes("--doctor") ? "doctor" : (args.includes("--projector") ? "projector" : "dual");

  for (let probeP = basePort; probeP <= basePort + 5; probeP++) {
    if (await probeExistingServer(probeP)) {
      if (!noBrowser) await postLocalLaunch(probeP, mode);
      console.log(`KINOKVIZ server already active at http://127.0.0.1:${probeP}`);
      return;
    }
  }

  const inst = createKinokvizServer({ rootDir: __dirname });
  for (let p = basePort; p <= basePort + 15; p++) {
    if (await isLoopbackBusy(p)) continue;
    const bound = await new Promise((resolve) => {
      const onErr = () => resolve(false);
      inst.server.once("error", onErr);
      inst.server.listen(p, "0.0.0.0", () => {
        inst.server.removeListener("error", onErr);
        resolve(true);
      });
    });
    if (!bound) continue;
    if (!(await probeSelfPid(p))) {
      try { inst.server.close(); } catch (_) {}
      continue;
    }
    const url = `http://127.0.0.1:${p}`;
    console.log(`KINOKVIZ Studio server listening on ${url}`);
    if (!noBrowser) {
      screens.launchBrowserWindows({
        baseUrl: url,
        mode,
        layout: inst.getSettings().singleMonitorLayout || "split",
        projectorDisplay: inst.getSettings().projectorDisplay || "",
        runtimeDir: path.join(__dirname, ".runtime")
      });
    }
    return;
  }
  process.exitCode = 1;
}

if (require.main === module) {
  startCli();
}

module.exports = { createKinokvizServer, probeExistingServer };
