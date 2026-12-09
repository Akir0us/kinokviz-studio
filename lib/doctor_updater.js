const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const http = require("node:http");
const https = require("node:https");

const UPDATABLE_FILES = [
  "version.json",
  "index.html",
  "projector.html",
  "doctor.html",
  "ПРОГРАММА_И_КНОПКИ.html",
  "css/style.css",
  "css/studio.css",
  "js/questions.js",
  "js/questions_adult.js",
  "js/audio.js",
  "js/vfx.js",
  "js/sync.js",
  "js/engine.js",
  "js/media.js",
  "js/app.js",
  "js/projector.js",
  "lib/screens.js",
  "lib/doctor_updater.js",
  "server.js"
];

const DEFAULT_REMOTE_FILES = UPDATABLE_FILES.slice();

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);
}

function copyManagedFiles(srcRoot, dstRoot, fileList) {
  const copied = [];
  for (const rel of fileList) {
    if (!UPDATABLE_FILES.includes(rel)) continue;
    const src = path.join(srcRoot, rel);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(dstRoot, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    copied.push(rel);
  }
  return copied;
}

function ensureBaseline(rootDir, runtimeDir, force) {
  const baseDir = path.join(runtimeDir, "baseline");
  const marker = path.join(baseDir, "version.json");
  if (!force && fs.existsSync(marker)) return baseDir;
  fs.mkdirSync(baseDir, { recursive: true });
  copyManagedFiles(rootDir, baseDir, UPDATABLE_FILES);
  return baseDir;
}

const DEFAULT_GITHUB_REPO = "Akir0us/kinokviz-studio";

function readLocalVersionMeta(rootDir) {
  const dir = rootDir || path.resolve(__dirname, "..");
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, "version.json"), "utf8"));
    if (raw && typeof raw === "object") return raw;
  } catch (_) {}
  return {};
}

function readLocalVersion(rootDir) {
  const raw = readLocalVersionMeta(rootDir);
  return raw && raw.version ? String(raw.version) : "2.2.0";
}

function semverCompare(a, b) {
  const pa = String(a || "0.0.0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0.0.0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

function fetchBuffer(targetUrl, redirectsLeft = 4) {
  return new Promise((resolve, reject) => {
    const mod = /^https:/i.test(targetUrl) ? https : http;
    const req = mod.get(targetUrl, { headers: { "User-Agent": "KINOKVIZ-Studio-Updater/2.1" }, timeout: 9000 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirectsLeft > 0) {
        const next = new URL(res.headers.location, targetUrl).toString();
        res.resume();
        return resolve(fetchBuffer(next, redirectsLeft - 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} при запросе ${targetUrl}`));
      }
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve(Buffer.concat(chunks)));
    });
    req.on("timeout", () => { req.destroy(new Error(`Таймаут запроса ${targetUrl}`)); });
    req.on("error", reject);
  });
}

function resolveCandidateBases(settings, override, rootDir) {
  const verMeta = readLocalVersionMeta(rootDir);
  const fallbackRepo = String(verMeta.defaultRepo || DEFAULT_GITHUB_REPO).trim();
  const repo = String((override && override.repo) || (settings && settings.repo) || fallbackRepo || "").trim();
  const branch = String((override && override.branch) || (settings && settings.branch) || verMeta.branch || "main").trim() || "main";
  const rawSubdir = (override && override.subdir !== undefined)
    ? override.subdir
    : ((settings && settings.subdir !== undefined) ? settings.subdir : (verMeta.subdir !== undefined ? verMeta.subdir : ""));
  const subdir = String(rawSubdir).trim().replace(/^\/+|\/+$/g, "");
  if (!repo) throw new Error("Не указан адрес GitHub-репозитория (например: owner/repo) или URL манифеста");
  if (/^https?:\/\//i.test(repo)) {
    const base = repo.replace(/\/version\.json(\?.*)?$/i, "").replace(/\/+$/, "");
    return [`${base}/`];
  }
  const cleanRepo = repo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "");
  if (!/^[\w.-]+\/[\w.-]+$/.test(cleanRepo)) {
    throw new Error(`Некорректный формат репозитория: ${repo}`);
  }
  const rootUrl = `https://raw.githubusercontent.com/${cleanRepo}/${encodeURIComponent(branch)}`;
  return subdir ? [`${rootUrl}/${subdir}/`, `${rootUrl}/`] : [`${rootUrl}/`, `${rootUrl}/kinokviz/`];
}

function encodeHealCode(recipeObj) {
  return "KVZ-HEAL:" + Buffer.from(JSON.stringify(recipeObj), "utf8").toString("base64url");
}

function decodeHealCode(rawCode) {
  const s = String(rawCode || "").trim();
  if (!s.startsWith("KVZ-HEAL:")) throw new Error("Код лечения должен начинаться с KVZ-HEAL:");
  const payload = s.slice("KVZ-HEAL:".length).trim();
  if (!payload) throw new Error("Пустой код лечения");
  const norm = payload.replace(/-/g, "+").replace(/_/g, "/");
  const jsonText = Buffer.from(norm, "base64").toString("utf8");
  const obj = JSON.parse(jsonText);
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new Error("Некорректная структура рецепта");
  return obj;
}

function softSanitizeState(state, ENG, DATA) {
  const base = (!state || !state.packId || !DATA.packs[state.packId] || !Array.isArray(state.teams))
    ? ENG.createInitialState(DATA, { packId: "6+", teamCount: 3 })
    : JSON.parse(JSON.stringify(state));
  if (base.activeQuestion && !base.activeQuestion.revealed) {
    ENG.cancelQuestion(base);
  } else {
    base.activeQuestion = null;
  }
  base.curtainActive = false;
  ENG.setTeamCount(base, base.teams.length);
  if (!["splash", "rules", "luck", "board", "warmup", "finale", "podium"].includes(base.slide)) {
    base.slide = "board";
  }
  return base;
}

function applyPrescription(recipe, ctx) {
  const { ENG, DATA, getState, setState, settings, saveSettings } = ctx;
  const st = softSanitizeState(getState(), ENG, DATA);
  const ops = [];
  if (recipe.theme) { ENG.setTheme(st, recipe.theme); ops.push(`theme=${st.theme}`); }
  if (recipe.signalMode) { ENG.setSignalMode(st, recipe.signalMode); ops.push(`signalMode=${st.signalMode}`); }
  if (recipe.slide && ["splash", "rules", "luck", "board", "warmup", "finale", "podium"].includes(recipe.slide)) {
    st.slide = recipe.slide;
    ops.push(`slide=${st.slide}`);
  }
  if (typeof recipe.curtainActive === "boolean") { st.curtainActive = recipe.curtainActive; ops.push(`curtain=${st.curtainActive}`); }
  if (recipe.setScores && typeof recipe.setScores === "object") {
    Object.keys(recipe.setScores).forEach((k) => {
      const idx = Number(k);
      const val = Number(recipe.setScores[k]);
      if (st.teams[idx] && Number.isFinite(val)) { st.teams[idx].score = Math.round(val); ops.push(`team[${idx}].score=${st.teams[idx].score}`); }
    });
  }
  if (recipe.adjustScores && typeof recipe.adjustScores === "object") {
    Object.keys(recipe.adjustScores).forEach((k) => {
      const idx = Number(k);
      const d = Number(recipe.adjustScores[k]);
      if (st.teams[idx] && Number.isFinite(d)) { ENG.adjustScore(st, idx, Math.round(d)); ops.push(`team[${idx}]+=${Math.round(d)}`); }
    });
  }
  if (recipe.unlockCell) {
    const cells = Array.isArray(recipe.unlockCell) ? recipe.unlockCell : [recipe.unlockCell];
    cells.forEach((c) => { delete st.playedCells[String(c)]; ops.push(`unlockCell=${c}`); });
  }
  if (recipe.repo !== undefined && settings && saveSettings) {
    settings.repo = String(recipe.repo || "").trim();
    if (recipe.branch) settings.branch = String(recipe.branch).trim();
    saveSettings(settings);
    ops.push(`repo=${settings.repo}`);
  }
  setState(st);
  return { state: st, operations: ops };
}

function listBackups(runtimeDir) {
  const bDir = path.join(runtimeDir, "backups");
  if (!fs.existsSync(bDir)) return [];
  return fs.readdirSync(bDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith("backup-"))
    .map((e) => e.name)
    .sort()
    .reverse();
}

function diagnose(ctx) {
  const { rootDir, runtimeDir, DATA, getState, getCounts, port } = ctx;
  const baseDir = ensureBaseline(rootDir, runtimeDir, false);
  const issues = [];
  const modifiedFromBaseline = [];
  const checksums = {};
  for (const rel of UPDATABLE_FILES) {
    const fp = path.join(rootDir, rel);
    if (!fs.existsSync(fp)) {
      issues.push(`Отсутствует файл: ${rel}`);
      continue;
    }
    const st = fs.statSync(fp);
    if (st.size === 0) issues.push(`Пустой файл: ${rel}`);
    const hash = sha256File(fp);
    checksums[rel] = { size: st.size, sha256: hash };
    const bp = path.join(baseDir, rel);
    if (fs.existsSync(bp) && sha256File(bp) !== hash) modifiedFromBaseline.push(rel);
  }
  let totalQuestions = 0;
  try {
    for (const pid of ["6+", "12+", "21+", "35+"]) {
      const p = DATA.packs[pid];
      if (!p) { issues.push(`Отсутствует пакет ${pid}`); continue; }
      totalQuestions += p.categories.reduce((acc, c) => acc + c.questions.length, 0) + (p.finale ? 1 : 0);
    }
  } catch (e) { issues.push(`Ошибка базы вопросов: ${e.message}`); }

  const cur = getState();
  const counts = getCounts ? getCounts() : { projectorCount: 0, operatorCount: 0 };
  return {
    ok: true,
    healthy: issues.length === 0,
    version: readLocalVersion(rootDir),
    port,
    timestamp: new Date().toISOString(),
    filesChecked: Object.keys(checksums).length,
    totalQuestions,
    issues,
    modifiedFromBaseline,
    connections: counts,
    backupsCount: listBackups(runtimeDir).length,
    gameSummary: cur ? {
      packId: cur.packId,
      slide: cur.slide,
      theme: cur.theme,
      playedCount: Object.keys(cur.playedCells || {}).length,
      teams: (cur.teams || []).map((t) => ({ name: t.name, score: t.score }))
    } : null,
    checksums
  };
}

async function heal(ctx, body) {
  const { action = "soft_heal", code } = body || {};
  const { rootDir, runtimeDir, ENG, DATA, getState, setState, settings, saveSettings, broadcast, onReopenScreens } = ctx;

  if (action === "soft_heal") {
    const clean = softSanitizeState(getState(), ENG, DATA);
    setState(clean);
    broadcast({ state: clean, event: { type: "doctor_reload", target: "all" } });
    return {
      ok: true,
      action,
      message: "Мягкое лечение выполнено: зависшие окна сброшены, все очки команд сохранены!",
      teams: clean.teams.map((t) => ({ name: t.name, score: t.score }))
    };
  }

  if (action === "reopen_screens") {
    const launchRes = onReopenScreens ? onReopenScreens("dual") : { ok: false };
    broadcast({ state: getState(), event: null });
    return { ok: true, action, message: "Двухэкранный режим перезапущен", launch: launchRes };
  }

  if (action === "repair_files") {
    const baseDir = ensureBaseline(rootDir, runtimeDir, false);
    const restored = [];
    for (const rel of UPDATABLE_FILES) {
      const bp = path.join(baseDir, rel);
      const fp = path.join(rootDir, rel);
      if (!fs.existsSync(bp)) continue;
      if (!fs.existsSync(fp) || sha256File(fp) !== sha256File(bp)) {
        fs.mkdirSync(path.dirname(fp), { recursive: true });
        fs.copyFileSync(bp, fp);
        restored.push(rel);
      }
    }
    const clean = softSanitizeState(getState(), ENG, DATA);
    setState(clean);
    broadcast({ state: clean, event: { type: "doctor_reload", target: "all" } });
    return { ok: true, action, restoredFiles: restored, message: restored.length ? `Восстановлено файлов: ${restored.length}` : "Все файлы целы, повреждений не найдено" };
  }

  if (action === "apply_code") {
    const recipe = decodeHealCode(code);
    const res = applyPrescription(recipe, { ENG, DATA, getState, setState, settings, saveSettings });
    broadcast({ state: res.state, event: recipe.reload === false ? null : { type: "doctor_reload", target: "all" } });
    return { ok: true, action, operations: res.operations, message: "Код дистанционного лечения успешно применён" };
  }

  if (action === "check_remote_prescription") {
    const bases = resolveCandidateBases(settings, body, rootDir);
    let lastErr = null;
    for (const base of bases) {
      for (const rxFile of ["doctor_prescription.json", "doctor_patch.json"]) {
        try {
          const buf = await fetchBuffer(`${base}${rxFile}`);
          const recipe = JSON.parse(buf.toString("utf8"));
          if (recipe && recipe.active === false) {
            return { ok: true, action, applied: false, message: "Удалённый рецепт найден, но помечен как неактивный (active: false)" };
          }
          const res = applyPrescription(recipe, { ENG, DATA, getState, setState, settings, saveSettings });
          broadcast({ state: res.state, event: { type: "doctor_reload", target: "all" } });
          return { ok: true, action, applied: true, operations: res.operations, message: "Удалённый рецепт с GitHub успешно применён" };
        } catch (e) { lastErr = e; }
      }
    }
    return { ok: false, action, error: `Рецепт doctor_prescription.json не найден (${lastErr ? lastErr.message : "нет ответа"})` };
  }

  throw new Error(`Неизвестное действие Доктора: ${action}`);
}

async function fetchRemoteManifest(settings, override, rootDir) {
  const bases = resolveCandidateBases(settings, override, rootDir);
  let lastErr = null;
  for (const base of bases) {
    try {
      const buf = await fetchBuffer(`${base}version.json`);
      const manifest = JSON.parse(buf.toString("utf8"));
      if (manifest && manifest.version) return { base, manifest };
    } catch (e) { lastErr = e; }
  }
  throw new Error(`Не удалось получить version.json: ${lastErr ? lastErr.message : "нет связи"}`);
}

async function checkUpdate(ctx, override) {
  const { rootDir, settings } = ctx;
  const currentVersion = readLocalVersion(rootDir);
  const { base, manifest } = await fetchRemoteManifest(settings, override, rootDir);
  const remoteVersion = String(manifest.version);
  return {
    ok: true,
    currentVersion,
    remoteVersion,
    updateAvailable: semverCompare(remoteVersion, currentVersion) > 0,
    baseUrl: base,
    manifest
  };
}

async function applyUpdate(ctx, override) {
  const { rootDir, runtimeDir, settings, broadcast } = ctx;
  const previousVersion = readLocalVersion(rootDir);
  const { base, manifest } = await fetchRemoteManifest(settings, override, rootDir);
  const filtered = Array.isArray(manifest.files)
    ? manifest.files.filter((f) => UPDATABLE_FILES.includes(f))
    : [];
  const targetList = filtered.length > 0 ? filtered : DEFAULT_REMOTE_FILES.slice();
  if (!targetList.includes("version.json")) targetList.unshift("version.json");

  const staged = new Map();
  for (const rel of targetList) {
    const buf = await fetchBuffer(`${base}${encodeURI(rel)}`);
    if (!buf || buf.length === 0) throw new Error(`Пустой файл при загрузке: ${rel}`);
    if (rel === "version.json") JSON.parse(buf.toString("utf8"));
    staged.set(rel, buf);
  }

  const backupId = `backup-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const backupDir = path.join(runtimeDir, "backups", backupId);
  fs.mkdirSync(backupDir, { recursive: true });
  copyManagedFiles(rootDir, backupDir, UPDATABLE_FILES);

  const updatedFiles = [];
  for (const [rel, buf] of staged.entries()) {
    const dst = path.join(rootDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, buf);
    updatedFiles.push(rel);
  }
  ensureBaseline(rootDir, runtimeDir, true);
  if (broadcast) broadcast({ event: { type: "doctor_reload", target: "all" } });
  return {
    ok: true,
    previousVersion,
    version: String(manifest.version),
    backupId,
    updatedFiles,
    message: `Обновление до v${manifest.version} установлено (бэкап: ${backupId})`
  };
}

function rollbackUpdate(ctx) {
  const { rootDir, runtimeDir, broadcast } = ctx;
  const backups = listBackups(runtimeDir);
  if (backups.length === 0) {
    return { ok: false, error: "Бэкапы для отката ещё не создавались" };
  }
  const latestId = backups[0];
  const srcDir = path.join(runtimeDir, "backups", latestId);
  const restoredFiles = copyManagedFiles(srcDir, rootDir, UPDATABLE_FILES);
  ensureBaseline(rootDir, runtimeDir, true);
  if (broadcast) broadcast({ event: { type: "doctor_reload", target: "all" } });
  return {
    ok: true,
    restoredFrom: latestId,
    version: readLocalVersion(rootDir),
    restoredFiles,
    message: `Выполнен откат из ${latestId}`
  };
}

module.exports = {
  UPDATABLE_FILES,
  ensureBaseline,
  readLocalVersion,
  semverCompare,
  resolveCandidateBases,
  encodeHealCode,
  decodeHealCode,
  diagnose,
  heal,
  checkUpdate,
  applyUpdate,
  rollbackUpdate
};
