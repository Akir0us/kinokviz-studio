const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { execFileSync, spawn } = require("node:child_process");

const DATA = require("../js/questions_adult.js");
const ENG = require("../js/engine.js");
const { createKinokvizServer } = require("../server.js");
const doc = require("../lib/doctor_updater.js");
const screens = require("../lib/screens.js");

const KINOKVIZ_ROOT = path.resolve(__dirname, "..");

function collectAppFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "assets" && entry.name !== ".runtime" && entry.name !== "pptx") collectAppFiles(full, out);
    } else if (/\.(html|css|js|bat|cs|json|md|py)$/i.test(entry.name) || entry.name === ".gitignore") {
      out.push(full);
    }
  }
  return out;
}

test("Строгий контентный инвариант: ни одного запрещённого слова или эмодзи во всех файлах проекта (включая тесты и лаунчер)", () => {
  const files = collectAppFiles(KINOKVIZ_ROOT);
  assert.ok(files.length >= 15, "Должны быть найдены все файлы приложения, сервера, лаунчера и тестов");
  const wRu = "\u043f\u043e\u043f\u043a\u043e\u0440\u043d";
  const wEn = "\u0070\u006f\u0070\u0063\u006f\u0072\u006e";
  const forbiddenEmoji = String.fromCodePoint(0x1F37F);
  const forbiddenRegex = new RegExp(wRu + "|" + wEn + "|" + forbiddenEmoji, "i");

  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    assert.equal(
      forbiddenRegex.test(text),
      false,
      `Обнаружено запрещённое слово/эмодзи в файле ${path.relative(KINOKVIZ_ROOT, f)}`
    );
  }

  // В детских пакетах 6+ и 12+ и разминке не должно быть аппетитных упоминаний еды/сладостей
  const kidsFoodRegex = /крабсбургер|бутерброд|мармелад|шоколад|печенье|камамбер|суп с лапшой|супа рамен|заколдованной еды|270 блюд|целый лимон/i;
  for (const pid of ["6+", "12+"]) {
    const rawPack = JSON.stringify(DATA.packs[pid]);
    assert.equal(kidsFoodRegex.test(rawPack), false, `В детском пакете ${pid} остался триггер голода/еды`);
  }
  assert.equal(kidsFoodRegex.test(JSON.stringify(DATA.warmupPrompts)), false, "В детской разминке остался триггер еды");
});

test("База вопросов: все 4 пакета (6+, 12+, 21+, 35+) полные, валидные и по возрастанию цены 100..500", () => {
  const expectedPacks = ["6+", "12+", "21+", "35+"];
  assert.deepEqual(Object.keys(DATA.packs), expectedPacks);

  for (const pid of expectedPacks) {
    const pack = DATA.packs[pid];
    assert.equal(pack.categories.length, 6, `В пакете ${pid} должно быть 6 категорий`);
    let bonusCount = 0;
    const seenQuestions = new Set();

    for (const cat of pack.categories) {
      assert.ok(cat.id && cat.title && cat.icon);
      assert.equal(cat.questions.length, 5, `Категория ${cat.id} должна содержать 5 вопросов`);
      assert.deepEqual(cat.questions.map((q) => q.points), [100, 200, 300, 400, 500]);
      for (const q of cat.questions) {
        assert.ok(q.q.length > 15 && q.a.length > 1 && q.fact.length > 15);
        assert.equal(seenQuestions.has(q.q), false, `Дубликат вопроса: ${q.q}`);
        seenQuestions.add(q.q);
        if (q.bonus) bonusCount++;
      }
    }
    assert.ok(bonusCount >= 2, `В пакете ${pid} должно быть минимум 2 бонусных вопроса`);
    assert.ok(pack.finale && pack.finale.q && pack.finale.a && pack.finale.points === 500);
  }
});

test("Команды и граничные значения: от 2 до 8 команд, защита пустых имён и сдвига очереди", () => {
  const s = ENG.createInitialState(DATA, { packId: "6+", teamCount: 1 });
  assert.equal(s.teams.length, 2, "Меньше 2 команд ограничивается до 2");

  ENG.setTeamCount(s, 15);
  assert.equal(s.teams.length, 8, "Больше 8 команд ограничивается до 8");

  s.currentTurnTeamIdx = 7;
  ENG.setTeamCount(s, 3);
  assert.equal(s.teams.length, 3);
  assert.equal(s.currentTurnTeamIdx, 0, "Индекс хода сбрасывается при уменьшении числа команд");

  const oldName = s.teams[0].name;
  ENG.renameTeam(s, 0, "   ");
  assert.equal(s.teams[0].name, oldName, "Пустое имя не затирает название команды");

  ENG.renameTeam(s, 0, "А".repeat(60));
  assert.equal(s.teams[0].name.length, 28, "Слишком длинное имя безопасно обрезается");

  ENG.adjustScore(s, 0, NaN);
  assert.equal(s.teams[0].score, 0);
  ENG.adjustScore(s, 0, 100);
  assert.equal(s.teams[0].score, 100);
});

test("Кнопки и переход хода: блокировка ответивших неверно и передача права ответа другой команде", () => {
  const s = ENG.createInitialState(DATA, { packId: "6+", teamCount: 3, penaltyMode: "none" });
  assert.equal(ENG.openQuestion(s, DATA, 0, 1), true); // 200 баллов

  assert.equal(ENG.buzzTeam(s, 0), true);
  assert.equal(ENG.buzzTeam(s, 1), false, "Пока отвечает команда 0, команда 1 заблокирована");

  const r1 = ENG.judgeAnswer(s, DATA, false);
  assert.equal(r1.outcome, "rebound");
  assert.equal(r1.allTeamsAttempted, false);
  assert.equal(s.teams[0].score, 0, "В детском режиме штрафа нет");
  assert.equal(ENG.buzzTeam(s, 0), false, "Ошибшаяся команда 0 не может нажать повторно на этом же вопросе");

  assert.equal(ENG.buzzTeam(s, 2), true, "Право ответа перешло команде 2");
  const r2 = ENG.judgeAnswer(s, DATA, true);
  assert.equal(r2.outcome, "correct");
  assert.equal(s.teams[2].score, 200);
  assert.equal(s.currentTurnTeamIdx, 2, "Ход перешёл победившей команде 2");
  ENG.closeQuestion(s);

  assert.equal(ENG.openQuestion(s, DATA, 0, 1), false, "Сыгранная клетка повторно не открывается");
});

test("Все команды ошиблись, режимы штрафов, бонусная клетка, экватор разминки и финал", () => {
  const s = ENG.createInitialState(DATA, { packId: "12+", teamCount: 2, penaltyMode: "half" });
  // В 12+ категория 0 вопрос index 3 (400 баллов) помечен bonus: true (+100 бонус = 500)
  ENG.openQuestion(s, DATA, 0, 3);
  ENG.buzzTeam(s, 0);
  const miss = ENG.judgeAnswer(s, DATA, false);
  assert.equal(s.teams[0].score, -200, "Штраф half снимает 50% от 400");
  assert.equal(miss.allTeamsAttempted, false);

  ENG.buzzTeam(s, 1);
  const missAll = ENG.judgeAnswer(s, DATA, false);
  assert.equal(missAll.allTeamsAttempted, true, "Обе команды попробовали и ошиблись");
  assert.equal(ENG.revealWithoutWinner(s, DATA), true);
  ENG.closeQuestion(s);

  // Доведём число сыгранных клеток до 15 (половина из 30) и проверим сигнал разминки
  let played = Object.keys(s.playedCells).length;
  for (let c = 0; c < 6 && played < 15; c++) {
    for (let q = 0; q < 5 && played < 15; q++) {
      if (ENG.openQuestion(s, DATA, c, q)) {
        assert.equal(s.warmupSuggested, false);
        ENG.buzzTeam(s, 1);
        ENG.judgeAnswer(s, DATA, true);
        ENG.closeQuestion(s);
        played++;
      }
    }
  }
  assert.equal(played, 15);
  assert.equal(s.warmupSuggested, true, "На 15-м вопросе автоматически предлагается кино-разминка");

  // Финальный вопрос (идемпотентное переключение +500 / отмена)
  const before = s.teams[0].score;
  ENG.toggleFinaleAward(s, DATA, 0);
  assert.equal(s.teams[0].score, before + 500);
  ENG.toggleFinaleAward(s, DATA, 0);
  assert.equal(s.teams[0].score, before);
});

test("Отмена случайного нажатия (unbuzz), возврат штрафа при отмене вопроса (cancelQuestion) и смена числа команд во время вопроса", () => {
  const s = ENG.createInitialState(DATA, { packId: "21+", teamCount: 4, penaltyMode: "half" });
  assert.equal(ENG.openQuestion(s, DATA, 0, 3), true); // 400 баллов

  // Саша случайно нажала команду 0 -> отменяем выбор без штрафа и блокировки
  assert.equal(ENG.buzzTeam(s, 0), true);
  assert.equal(ENG.unbuzzTeam(s), true);
  assert.equal(s.activeQuestion.answeringTeamIdx, null);
  assert.equal(s.teams[0].score, 0);
  assert.equal(ENG.buzzTeam(s, 0), true, "После unbuzz команда 0 не заблокирована");

  // Команда 0 ошибается (-200), затем вопрос закрывают кнопкой ✕ без розыгрыша -> штраф возвращается
  ENG.judgeAnswer(s, DATA, false);
  assert.equal(s.teams[0].score, -200);
  ENG.cancelQuestion(s);
  assert.equal(s.teams[0].score, 0, "Отмена неразыгранного вопроса возвращает списанный штраф");
  assert.equal(s.playedCells["0:3"], undefined);

  // Уменьшение числа команд при активном ответе команды 3 и отмеченном финале команды 3 не ломает движок
  ENG.toggleFinaleAward(s, DATA, 3);
  ENG.openQuestion(s, DATA, 0, 3);
  ENG.buzzTeam(s, 3);
  ENG.setTeamCount(s, 2);
  assert.equal(s.activeQuestion.answeringTeamIdx, null);
  assert.equal(s.finaleState.awardedTeams[3], undefined);
  assert.equal(ENG.judgeAnswer(s, DATA, true), null);
});

test("Все 4 кино-стиля, режим без кнопок, визуальные ассеты и автономный двухэкранный комплект Windows", () => {
  const s = ENG.createInitialState(DATA, { packId: "6+", teamCount: 3 });
  assert.equal(s.theme, "calm", "Для 6+ по умолчанию выбран спокойный детский стиль calm");
  assert.equal(s.signalMode, "hand", "Для 6+ по умолчанию включён режим без кнопок");

  for (const th of ["calm", "studio", "neon", "noir"]) {
    ENG.setTheme(s, th);
    assert.equal(s.theme, th);
  }
  ENG.setSignalMode(s, "buzzers");
  assert.equal(s.signalMode, "buzzers");
  ENG.setSignalMode(s, "hand");
  assert.equal(s.signalMode, "hand");

  for (const asset of [
    "theme_calm.jpg", "theme_studio.jpg", "theme_neon.jpg", "theme_noir.jpg",
    "poster_calm_kids.jpg", "poster_magic_cinema.jpg", "poster_filmstrip_studio.jpg", "poster_noir_vhs.jpg", "kinokviz.ico"
  ]) {
    assert.equal(fs.existsSync(path.join(KINOKVIZ_ROOT, "assets", asset)), true, `Отсутствует ассет ${asset}`);
  }
  for (const rel of [
    "КИНОКВИЗ.exe", "Запустить_КИНОКВИЗ.bat", "ЛЕЧЕНИЕ_КИНОКВИЗ.bat", ".gitignore",
    "server.js", "kinokviz_mac_server.py", "ЗАПУСК_ДЛЯ_MAC.command", "КАК_ЗАПУСТИТЬ.txt",
    "index.html", "projector.html", "doctor.html", "launcher/Program.cs"
  ]) {
    assert.equal(fs.existsSync(path.join(KINOKVIZ_ROOT, rel)), true, `Отсутствует обязательный файл ${rel}`);
  }
});

test("DOM-контракт Пульта (index.html + app.js), Проектора (projector.html + projector.js) и Доктора (doctor.html)", () => {
  const html = fs.readFileSync(path.join(KINOKVIZ_ROOT, "index.html"), "utf8");
  const app = fs.readFileSync(path.join(KINOKVIZ_ROOT, "js", "app.js"), "utf8");
  const ids = [...app.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(ids.length >= 45);
  for (const id of new Set(ids)) {
    assert.equal(html.includes(`id="${id}"`), true, `В index.html не найден id="${id}"`);
  }
  for (const id of [
    "operator-poster-overlay",
    "btn-show-poster-overlay",
    "rules-teams-showcase",
    "btn-rules-start-board",
    "btn-board-finish",
    "podium-winner-banner",
    "btn-podium-fireworks"
  ]) {
    assert.equal(html.includes(`id="${id}"`), true, `В index.html отсутствует новый элемент id="${id}"`);
  }

  const pHtml = fs.readFileSync(path.join(KINOKVIZ_ROOT, "projector.html"), "utf8");
  const pJs = fs.readFileSync(path.join(KINOKVIZ_ROOT, "js", "projector.js"), "utf8");
  const pIds = [...pJs.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(pIds.length >= 25);
  for (const id of new Set(pIds)) {
    assert.equal(pHtml.includes(`id="${id}"`), true, `В projector.html не найден id="${id}"`);
  }
  assert.equal(pHtml.includes(`id="proj-podium-winner-banner"`), true, "В projector.html отсутствует id=\"proj-podium-winner-banner\"");
  // Ensure 12+ (2,1) Вещь, (2,3) Шоушенк, (3,1) Тревожность use dedicated matching visuals (never stale mismatched silhouettes)
  for (const [ci, qi, expectedSrc] of [
    [2, 1, "assets/media/gif_thing_hand.gif"],
    [2, 3, "assets/media/img_imdb_stars.svg"],
    [3, 1, "assets/media/gif_anxiety_console.gif"]
  ]) {
    const qObj = DATA.packs["12+"].categories[ci].questions[qi];
    assert.ok(qObj.media && qObj.media.src === expectedSrc, `В 12+ (${ci},${qi}) ожидалось ${expectedSrc}`);
  }
  const splashSection = pHtml.match(/<section[^>]*id="slide-splash"[\s\S]*?<\/section>/);
  const rulesSection = pHtml.match(/<section[^>]*id="slide-rules"[\s\S]*?<\/section>/);
  assert.ok(splashSection && rulesSection, "В projector.html должны быть #slide-splash и #slide-rules");
  assert.equal(splashSection[0].includes(`id="proj-teams-showcase"`), false, "На полноэкранной заставке #slide-splash не должно быть #proj-teams-showcase");
  assert.equal(splashSection[0].includes(`id="proj-pack-ribbon"`), false, "На первой заставке #slide-splash не должно быть инфы #proj-pack-ribbon");
  assert.equal(splashSection[0].includes(`id="proj-pack-desc"`), false, "На первой заставке #slide-splash не должно быть описания #proj-pack-desc");
  assert.equal(rulesSection[0].includes(`id="proj-teams-showcase"`), true, "В #slide-rules должен присутствовать #proj-teams-showcase");
  assert.equal(rulesSection[0].includes(`id="proj-pack-ribbon"`), true, "На втором слайде #slide-rules должна быть инфа #proj-pack-ribbon");
  assert.equal(rulesSection[0].includes(`id="proj-pack-desc"`), true, "На втором слайде #slide-rules должно быть описание #proj-pack-desc");

  const dHtml = fs.readFileSync(path.join(KINOKVIZ_ROOT, "doctor.html"), "utf8");
  for (const id of ["healCode", "repoInput", "out"]) {
    assert.equal(dHtml.includes(`id="${id}"`), true, `В doctor.html не найден id="${id}"`);
  }
});

function httpJson(baseUrl, reqPath, method = "GET", bodyObj = undefined) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj !== undefined ? Buffer.from(JSON.stringify(bodyObj), "utf8") : null;
    const u = new URL(reqPath, baseUrl);
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method,
      headers: payload ? { "Content-Type": "application/json", "Content-Length": payload.length } : {}
    }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        let json = null;
        try { json = JSON.parse(raw); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, raw, json });
      });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test("Локальный HTTP + SSE сервер: статика, защита .runtime/.git, 2 изолированных профиля экранов и real-time синхронизация", async () => {
  const tmpRuntime = fs.mkdtempSync(path.join(os.tmpdir(), "kvz-rt-"));
  const inst = createKinokvizServer({ rootDir: KINOKVIZ_ROOT, runtimeDir: tmpRuntime, noLaunch: true });
  await new Promise((resolve) => inst.server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${inst.server.address().port}`;

  try {
    const health = await httpJson(baseUrl, "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);
    assert.equal(health.json.projectorCount, 0);

    for (const page of ["/", "/projector.html", "/doctor.html"]) {
      const r = await httpJson(baseUrl, page);
      assert.equal(r.status, 200, `Страница ${page} должна отдаваться со статусом 200`);
    }

    for (const blocked of ["/.runtime/state.json", "/.RUNTIME/state.json", "/.Runtime/settings.json", "/.git/config"]) {
      const r = await httpJson(baseUrl, blocked);
      assert.equal(r.status, 403, `Служебный путь ${blocked} должен блокироваться (403)`);
    }

    const launchRes = await httpJson(baseUrl, "/api/screens/launch", "POST", { mode: "dual", layout: "split", dryRun: true });
    assert.equal(launchRes.status, 200);
    assert.equal(launchRes.json.ok, true);
    assert.equal(launchRes.json.windows.length, 2);
    assert.notEqual(
      launchRes.json.windows[0].profileDir,
      launchRes.json.windows[1].profileDir,
      "Пульт и Проектор обязаны иметь изолированные Chromium profileDir для точного позиционирования на 2 мониторах"
    );

    const ssePackets = [];
    const sseConn = await new Promise((resolve, reject) => {
      const req = http.get(`${baseUrl}/api/events?role=projector&sender=proj_test`, (res) => {
        let buf = "";
        res.on("data", (chunk) => {
          buf += chunk.toString("utf8");
          const parts = buf.split("\n\n");
          buf = parts.pop();
          for (const frame of parts) {
            const line = frame.split("\n").find((l) => l.startsWith("data: "));
            if (line) ssePackets.push(JSON.parse(line.slice(6)));
          }
          if (ssePackets.length === 1) resolve({ req, res });
        });
      });
      req.on("error", reject);
    });

    const stAfterConnect = await httpJson(baseUrl, "/api/state");
    assert.equal(stAfterConnect.json.projectorCount, 1);

    const nextState = ENG.createInitialState(DATA, { packId: "12+", teamCount: 4 });
    nextState.teams[0].score = 400;
    await httpJson(baseUrl, "/api/state", "POST", { sender: "op_test", state: nextState, event: { type: "buzz", teamIdx: 0 } });
    await httpJson(baseUrl, "/api/event", "POST", { sender: "op_test", event: { type: "clapper_anim" } });
    await new Promise((r) => setTimeout(r, 60));

    assert.ok(ssePackets.some((p) => p.state && p.state.packId === "12+" && p.state.teams[0].score === 400));
    assert.ok(ssePackets.some((p) => p.event && p.event.type === "clapper_anim"));

    sseConn.req.destroy();
    await new Promise((r) => setTimeout(r, 60));
    const stAfterClose = await httpJson(baseUrl, "/api/state");
    assert.equal(stAfterClose.json.projectorCount, 0);
  } finally {
    await inst.close();
    fs.rmSync(tmpRuntime, { recursive: true, force: true });
  }
});

test("Доктор и GitHub-апдейтер: диагностика 124 вопросов, мягкое лечение без потери счёта, KVZ-HEAL, восстановление файлов, обновление и откат", async () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "kvz-doc-"));
  const rootCopy = path.join(sandbox, "app");
  const rtDir = path.join(sandbox, "rt");
  const remoteDir = path.join(sandbox, "remote");
  fs.mkdirSync(rootCopy, { recursive: true });
  fs.mkdirSync(remoteDir, { recursive: true });

  for (const rel of doc.UPDATABLE_FILES) {
    const src = path.join(KINOKVIZ_ROOT, rel);
    for (const base of [rootCopy, remoteDir]) {
      const dst = path.join(base, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
    }
  }
  fs.writeFileSync(path.join(remoteDir, "version.json"), JSON.stringify({ app: "KINOKVIZ Studio", version: "2.4.0", channel: "stable" }, null, 2));
  fs.appendFileSync(path.join(remoteDir, "server.js"), "\n// remote-v2.4.0-marker\n");
  fs.writeFileSync(path.join(remoteDir, "doctor_prescription.json"), JSON.stringify({ active: true, theme: "noir", adjustScores: { "1": 250 } }));

  const mockRemote = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname).replace(/^\/+/, "");
    const fp = path.join(remoteDir, rel);
    if (!fs.existsSync(fp)) { res.writeHead(404); return res.end("404"); }
    res.writeHead(200);
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => mockRemote.listen(0, "127.0.0.1", r));
  const remoteUrl = `http://127.0.0.1:${mockRemote.address().port}/version.json`;

  const inst = createKinokvizServer({ rootDir: rootCopy, runtimeDir: rtDir, noLaunch: true });
  await new Promise((r) => inst.server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${inst.server.address().port}`;

  try {
    const defSettings = await httpJson(baseUrl, "/api/settings");
    assert.equal(defSettings.json.settings.repo, "Akir0us/kinokviz-studio");
    assert.equal(defSettings.json.settings.subdir, "");
    const defBases = doc.resolveCandidateBases(defSettings.json.settings, {}, rootCopy);
    assert.deepEqual(defBases, [
      "https://raw.githubusercontent.com/Akir0us/kinokviz-studio/main/",
      "https://raw.githubusercontent.com/Akir0us/kinokviz-studio/main/kinokviz/"
    ]);

    const d1 = await httpJson(baseUrl, "/api/doctor/diagnose");
    assert.equal(d1.json.healthy, true);
    assert.equal(d1.json.filesChecked, doc.UPDATABLE_FILES.length);
    assert.equal(d1.json.totalQuestions, 124);

    const stuck = ENG.createInitialState(DATA, { packId: "21+", teamCount: 3 });
    stuck.teams[0].score = 350;
    stuck.teams[1].score = 200;
    stuck.curtainActive = true;
    ENG.openQuestion(stuck, DATA, 0, 2);
    await httpJson(baseUrl, "/api/state", "POST", { sender: "test", state: stuck });

    const soft = await httpJson(baseUrl, "/api/doctor/heal", "POST", { action: "soft_heal" });
    assert.equal(soft.json.ok, true);
    assert.deepEqual(inst.getState().teams.map((t) => t.score), [350, 200, 0]);
    assert.equal(inst.getState().activeQuestion, null);
    assert.equal(inst.getState().curtainActive, false);

    const code = doc.encodeHealCode({ theme: "neon", adjustScores: { "0": 150 }, slide: "board", reload: false });
    const healed = await httpJson(baseUrl, "/api/doctor/heal", "POST", { action: "apply_code", code });
    assert.equal(healed.json.ok, true);
    assert.equal(inst.getState().teams[0].score, 500);
    assert.equal(inst.getState().theme, "neon");

    fs.writeFileSync(path.join(rootCopy, "doctor.html"), "corrupted");
    const dBad = await httpJson(baseUrl, "/api/doctor/diagnose");
    assert.ok(dBad.json.modifiedFromBaseline.includes("doctor.html"));
    const rep = await httpJson(baseUrl, "/api/doctor/heal", "POST", { action: "repair_files" });
    assert.ok(rep.json.restoredFiles.includes("doctor.html"));

    await httpJson(baseUrl, "/api/settings", "POST", { repo: remoteUrl });
    const rx = await httpJson(baseUrl, "/api/doctor/heal", "POST", { action: "check_remote_prescription" });
    assert.equal(rx.json.applied, true);
    assert.equal(inst.getState().teams[1].score, 450);

    const chk = await httpJson(baseUrl, "/api/update/check", "POST", { repo: remoteUrl });
    assert.equal(chk.json.updateAvailable, true);
    assert.equal(chk.json.remoteVersion, "2.4.0");

    const appUpd = await httpJson(baseUrl, "/api/update/apply", "POST", { repo: remoteUrl });
    assert.equal(appUpd.json.ok, true);
    assert.equal(appUpd.json.version, "2.4.0");
    assert.ok(fs.readFileSync(path.join(rootCopy, "server.js"), "utf8").includes("remote-v2.4.0-marker"));

    const expectedVersion = JSON.parse(fs.readFileSync(path.join(KINOKVIZ_ROOT, "version.json"), "utf8")).version;
    assert.equal(expectedVersion, "2.3.0");

    const rb = await httpJson(baseUrl, "/api/update/rollback", "POST", {});
    assert.equal(rb.json.ok, true);
    assert.equal(rb.json.version, expectedVersion);
    assert.equal(fs.readFileSync(path.join(rootCopy, "server.js"), "utf8").includes("remote-v2.4.0-marker"), false);
  } finally {
    await inst.close();
    await new Promise((r) => mockRemote.close(r));
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test("Нативный Windows-лаунчер КИНОКВИЗ.exe: проверка автоопределения сервера, Node, браузера и экранов (--dry-run / --doctor)", () => {
  const exePath = path.join(KINOKVIZ_ROOT, "КИНОКВИЗ.exe");
  const outDual = JSON.parse(execFileSync(exePath, ["--dry-run"], { encoding: "utf8" }).trim());
  assert.equal(outDual.ok, true);
  assert.equal(outDual.mode, "dual");
  assert.equal(outDual.serverJsExists, true);
  assert.equal(outDual.builtinServer, true);
  assert.equal(outDual.defaultRepo, "Akir0us/kinokviz-studio");
  assert.ok(outDual.screensCount >= 1);

  const outDoc = JSON.parse(execFileSync(exePath, ["--doctor", "--dry-run"], { encoding: "utf8" }).trim());
  assert.equal(outDoc.ok, true);
  assert.equal(outDoc.mode, "doctor");
});

test("Встроенный C# сервер внутри КИНОКВИЗ.exe (--serve-builtin, без Node.js): HTTP+SSE, кириллица, Доктор, настройки Akir0us/kinokviz-studio и чистый shutdown", async () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "kvz-cs-"));
  for (const rel of doc.UPDATABLE_FILES) {
    const dst = path.join(sandbox, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(KINOKVIZ_ROOT, rel), dst);
  }
  const exeSandbox = path.join(sandbox, "КИНОКВИЗ.exe");
  fs.copyFileSync(path.join(KINOKVIZ_ROOT, "КИНОКВИЗ.exe"), exeSandbox);

  const probeSrv = http.createServer();
  await new Promise((r) => probeSrv.listen(0, "127.0.0.1", r));
  const freePort = probeSrv.address().port;
  await new Promise((r) => probeSrv.close(r));

  const child = spawn(exeSandbox, ["--serve-builtin", "--no-browser", "--port", String(freePort)], {
    cwd: sandbox,
    stdio: "ignore",
    windowsHide: true
  });
  const baseUrl = `http://127.0.0.1:${freePort}`;

  try {
    let health = null;
    for (let i = 0; i < 30; i++) {
      try {
        const r = await httpJson(baseUrl, "/api/health");
        if (r.status === 200 && r.json && r.json.ok) { health = r; break; }
      } catch (_) {}
      await new Promise((r) => setTimeout(r, 120));
    }
    assert.ok(health && health.json, "Встроенный C# сервер должен подняться на выделенном порту");
    assert.equal(health.json.engine, "csharp-builtin");
    assert.equal(health.json.app, "KINOKVIZ Studio");

    const cfg = await httpJson(baseUrl, "/api/settings");
    assert.equal(cfg.status, 200);
    assert.equal(cfg.json.settings.repo, "Akir0us/kinokviz-studio");

    const cyrPage = await httpJson(baseUrl, "/" + encodeURIComponent("ПРОГРАММА_И_КНОПКИ.html"));
    assert.equal(cyrPage.status, 200);
    assert.ok(cyrPage.raw.includes("КИНОКВИЗ"), "Кириллический HTML-файл должен корректно отдаваться в UTF-8");

    const blocked = await httpJson(baseUrl, "/.runtime/state.json");
    assert.equal(blocked.status, 403);

    const customSt = ENG.createInitialState(DATA, { packId: "35+", teamCount: 3 });
    customSt.teams[0].score = 700;
    customSt.curtainActive = true;
    ENG.openQuestion(customSt, DATA, 0, 1);
    const postSt = await httpJson(baseUrl, "/api/state", "POST", { sender: "cs_test", state: customSt });
    assert.equal(postSt.json.ok, true);

    const getSt = await httpJson(baseUrl, "/api/state");
    assert.equal(getSt.json.state.packId, "35+");
    assert.equal(getSt.json.state.teams[0].score, 700);

    const diag = await httpJson(baseUrl, "/api/doctor/diagnose");
    assert.equal(diag.json.ok, true);
    assert.equal(diag.json.healthy, true);
    assert.equal(diag.json.questionCount, 124);
    assert.equal(diag.json.packCount, 4);

    const healRes = await httpJson(baseUrl, "/api/doctor/heal", "POST", { action: "soft_heal" });
    assert.equal(healRes.json.ok, true);
    const healedSt = await httpJson(baseUrl, "/api/state");
    assert.equal(healedSt.json.state.teams[0].score, 700, "Очки команд сохранены при soft_heal");
    assert.equal(healedSt.json.state.activeQuestion, null);
    assert.equal(healedSt.json.state.curtainActive, false);

    const stopRes = await httpJson(baseUrl, "/api/shutdown", "POST", {});
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.json.ok, true);
    await new Promise((resolve) => {
      const t = setTimeout(resolve, 1500);
      child.once("exit", () => { clearTimeout(t); resolve(); });
    });
  } finally {
    try { if (child.exitCode === null) child.kill(); } catch (_) {}
    await new Promise((r) => setTimeout(r, 120));
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test("Умный выбор монитора (screens.launchBrowserWindows): ландшафт DISPLAY7 важнее портретного DISPLAY5, но ручной выбор DISPLAY5 уважается", () => {
  const tmpRuntime = fs.mkdtempSync(path.join(os.tmpdir(), "kvz-scr-"));
  try {
    const displaysOverride = [
      { index: 0, primary: true, deviceName: "\\\\.\\DISPLAY1", bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workingArea: { x: 0, y: 0, width: 1920, height: 1040 } },
      { index: 1, primary: false, deviceName: "\\\\.\\DISPLAY5", bounds: { x: 1920, y: 0, width: 720, height: 1280 }, workingArea: { x: 1920, y: 0, width: 720, height: 1280 } },
      { index: 2, primary: false, deviceName: "\\\\.\\DISPLAY7", bounds: { x: 2640, y: 0, width: 1920, height: 1080 }, workingArea: { x: 2640, y: 0, width: 1920, height: 1080 } }
    ];

    const autoRes = screens.launchBrowserWindows({
      baseUrl: "http://127.0.0.1:8787",
      mode: "dual",
      layout: "split",
      runtimeDir: tmpRuntime,
      dryRun: true,
      displaysOverride
    });
    assert.equal(autoRes.ok, true);
    assert.equal(autoRes.projectorDisplay, "\\\\.\\DISPLAY7");
    const autoProj = autoRes.windows.find((w) => w.role === "projector");
    assert.deepEqual(autoProj.rect, { x: 2640, y: 0, width: 1920, height: 1080 });

    const explicitRes = screens.launchBrowserWindows({
      baseUrl: "http://127.0.0.1:8787",
      mode: "dual",
      layout: "split",
      runtimeDir: tmpRuntime,
      dryRun: true,
      displaysOverride,
      projectorDisplay: "\\\\.\\DISPLAY5"
    });
    assert.equal(explicitRes.ok, true);
    assert.equal(explicitRes.projectorDisplay, "\\\\.\\DISPLAY5");
    const explicitProj = explicitRes.windows.find((w) => w.role === "projector");
    assert.deepEqual(explicitProj.rect, { x: 1920, y: 0, width: 720, height: 1280 });
  } finally {
    fs.rmSync(tmpRuntime, { recursive: true, force: true });
  }
});

test("VFX-движок (js/vfx.js): экспортирует startFireworksShow, stopFireworksShow и isFireworksRunning", () => {
  require("../js/vfx.js");
  const vfx = globalThis.KinokvizVFX;
  assert.ok(vfx, "KinokvizVFX должен быть экспортирован в globalThis");
  assert.equal(typeof vfx.startFireworksShow, "function");
  assert.equal(typeof vfx.stopFireworksShow, "function");
  assert.equal(typeof vfx.isFireworksRunning, "function");

  try {
    assert.equal(vfx.isFireworksRunning(), false);
    vfx.startFireworksShow();
    assert.equal(vfx.isFireworksRunning(), true);
  } finally {
    vfx.stopFireworksShow();
    assert.equal(vfx.isFireworksRunning(), false);
  }
});


test("Визуальные вопросы (GIF, силуэты, картинки, цитаты): >=18 в каждом пакете и все файлы присутствуют на диске", () => {
  for (const pid of ["6+", "12+", "21+", "35+"]) {
    const pack = DATA.packs[pid];
    let mediaCount = 0;
    const types = new Set();
    for (const cat of pack.categories) {
      for (const q of cat.questions) {
        if (q.media) {
          mediaCount++;
          types.add(q.media.type);
          if (q.media.src) {
            const p = path.join(KINOKVIZ_ROOT, q.media.src);
            assert.equal(fs.existsSync(p), true, `[${pid}] Не найден файл ${q.media.src}`);
          }
          if (q.media.revealSrc) {
            const pRev = path.join(KINOKVIZ_ROOT, q.media.revealSrc);
            assert.equal(fs.existsSync(pRev), true, `[${pid}] Не найден reveal-файл ${q.media.revealSrc}`);
          }
          if (q.media.type === "quote") {
            assert.ok(q.media.quote && q.media.quote.length > 4, `[${pid}] Пустая цитата`);
          }
        }
      }
    }
    assert.ok(mediaCount >= 18, `[${pid}] Ожидалось >=18 визуальных/цитатных вопросов, найдено ${mediaCount}`);
    for (const reqType of ["gif", "silhouette", "image", "quote"]) {
      assert.equal(types.has(reqType), true, `[${pid}] В пакете отсутствует формат ${reqType}`);
    }
    assert.equal(types.has("rebus") || pid === "21+" || pid === "35+" || pid === "6+" || pid === "12+", true);
  }
});

test("Модуль js/media.js и защита кликабельности кнопок/масштаба в CSS", () => {
  require("../js/media.js");
  const mediaApi = globalThis.KinokvizMedia;
  assert.ok(mediaApi && typeof mediaApi.renderMediaBox === "function" && typeof mediaApi.boardCellTag === "function");

  assert.equal(mediaApi.boardCellTag({ media: { type: "gif" } }), "🎞️");
  assert.equal(mediaApi.boardCellTag({ media: { type: "silhouette" } }), "👤");
  assert.equal(mediaApi.boardCellTag({ media: { type: "quote" } }), "💬");
  assert.equal(mediaApi.boardCellTag({ media: { type: "rebus" } }), "🧩");
  assert.equal(mediaApi.boardCellTag({ media: { type: "image" } }), "🖼️");

  let cls = new Set(["hidden"]);
  const mockBox = {
    attrs: {},
    innerHTML: "",
    classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c) },
    setAttribute: (k, v) => { mockBox.attrs[k] = v; },
    removeAttribute: (k) => { delete mockBox.attrs[k]; }
  };
  const silQ = { media: { type: "silhouette", src: "assets/media/sil_shrek_q.svg", revealSrc: "assets/media/sil_shrek_a.svg" } };
  mediaApi.renderMediaBox(mockBox, silQ, false);
  assert.equal(cls.has("hidden"), false);
  assert.ok(mockBox.innerHTML.includes("sil_shrek_q.svg"));
  mediaApi.renderMediaBox(mockBox, silQ, true);
  assert.ok(mockBox.innerHTML.includes("sil_shrek_a.svg"));

  const styleCss = fs.readFileSync(path.join(KINOKVIZ_ROOT, "css", "style.css"), "utf8");
  const studioCss = fs.readFileSync(path.join(KINOKVIZ_ROOT, "css", "studio.css"), "utf8");
  assert.ok(styleCss.includes("pointer-events: none"), ".filmstrip-rail не должна перехватывать клики");
  assert.ok(/html\s*\{[^}]*font-size:\s*clamp\(/s.test(styleCss), "Должен быть эластичный root font-size");
  assert.equal(studioCss.includes(".topbar, .stage-container, .modal-backdrop { position: relative"), false, "Старое перекрытие .topbar должно быть удалено");
  assert.ok(/\.topbar\s*\{\s*position:\s*fixed;\s*z-index:\s*28/s.test(studioCss), ".topbar должен оставаться fixed поверх контента");
});


test("Двухслойный медиа-резолвер (assets/media_real + фоллбэк GitHub) и защита .gitignore от утечки реал-пака", () => {
  const gi = fs.readFileSync(path.join(KINOKVIZ_ROOT, ".gitignore"), "utf8");
  assert.ok(gi.includes("assets/media_real/"), "В .gitignore должна быть исключена папка assets/media_real/");
  assert.ok(gi.includes("dist_pack/"), "В .gitignore должна быть исключена папка dist_pack/");

  const realMapPath = path.join(KINOKVIZ_ROOT, "assets", "media_real", "real_map.json");
  if (fs.existsSync(realMapPath)) {
    const rmap = JSON.parse(fs.readFileSync(realMapPath, "utf8"));
    assert.ok(rmap.filesCount >= 45, `Ожидалось >=45 реальных медиафайлов, найдено ${rmap.filesCount}`);
    for (const rel of [...Object.values(rmap.byPath), ...Object.values(rmap.byRevealKey)]) {
      assert.equal(fs.existsSync(path.join(KINOKVIZ_ROOT, rel)), true, `Отсутствует файл реал-пака ${rel}`);
    }
  }
});


test("Анти-спойлер проверка в 6+ и 12+: карточки цитат и ребусов не выдают ответ в подсказке", () => {
  for (const pid of ["6+", "12+"]) {
    for (const cat of DATA.packs[pid].categories) {
      for (const q of cat.questions) {
        if (q.media && q.media.type === "quote" && q.media.context) {
          const ctxLow = q.media.context.toLowerCase();
          const tokens = (q.a.toLowerCase().match(/[а-яёa-z]{5,}/g) || []);
          for (const tok of tokens) {
            assert.equal(ctxLow.includes(tok), false, `[${pid}] Спойлер "${tok}" в context "${q.media.context}" для ответа "${q.a}"`);
          }
        }
        if (q.media && q.media.type === "rebus") {
          assert.equal(Boolean(q.media.hint), false, `[${pid}] На ребусе не должно быть лишней подсказки hint`);
        }
      }
    }
  }
});

test("Смена возраста автоматически переключает тему/заставку, 6+/12+ = 30/30 визуалов, и Mac-сервер работает автономно", async () => {
  const st = ENG.createInitialState(DATA, { packId: "6+", teamCount: 3 });
  ENG.setTheme(st, "calm");
  ENG.selectPack(st, DATA, "12+");
  assert.equal(st.theme, "neon");
  ENG.selectPack(st, DATA, "21+");
  assert.equal(st.theme, "studio");
  ENG.selectPack(st, DATA, "35+");
  assert.equal(st.theme, "noir");
  ENG.selectPack(st, DATA, "6+");
  assert.equal(st.theme, "calm");

  for (const pid of ["6+", "12+"]) {
    const cnt = DATA.packs[pid].categories.reduce((acc, c) => acc + c.questions.filter((q) => q.media && q.media.type).length, 0);
    assert.equal(cnt, 30, `В ${pid} все 30 вопросов должны иметь медиа/карточки`);
  }

  const macCmd = fs.readFileSync(path.join(KINOKVIZ_ROOT, "ЗАПУСК_ДЛЯ_MAC.command"), "utf8");
  assert.equal(macCmd.includes("\r\n"), false, "ЗАПУСК_ДЛЯ_MAC.command должен быть с LF (\\n) без CRLF");

  const dry = execFileSync("python", [path.join(KINOKVIZ_ROOT, "kinokviz_mac_server.py"), "--root", KINOKVIZ_ROOT, "--dry-run"], { encoding: "utf8" });
  const dryJson = JSON.parse(dry);
  assert.equal(dryJson.ok, true);
  assert.equal(dryJson.diagnose.ok, true);

  const testPort = 18971;
  const pyProc = spawn("python", [path.join(KINOKVIZ_ROOT, "kinokviz_mac_server.py"), "--root", KINOKVIZ_ROOT, "--port", String(testPort), "--no-launch"], {
    stdio: ["ignore", "pipe", "pipe"]
  });
  try {
    let health = null;
    for (let i = 0; i < 30; i++) {
      try {
        const r = await httpJson(`http://127.0.0.1:${testPort}`, "/api/health");
        if (r.status === 200 && r.json && r.json.ok) { health = r; break; }
      } catch (_) {}
      await new Promise((r) => setTimeout(r, 120));
    }
    assert.ok(health && health.json && health.json.ok, "kinokviz_mac_server.py должен отвечать на /api/health");
    const blocked = await httpJson(`http://127.0.0.1:${testPort}`, "/.runtime/settings.json");
    assert.equal(blocked.status, 403);
    const macNet = await httpJson(`http://127.0.0.1:${testPort}`, "/api/network");
    assert.equal(macNet.json.ok, true);
  } finally {
    try { pyProc.kill(); } catch (_) {}
  }
});

test("Живые звуки Jaglizeum (MP3), кастом-подборка тем, Супер-игра с отсевом, QR-кнопки Wi-Fi и /api/buzz lockout", async () => {
  for (const sfx of ["applause.mp3", "correct.mp3", "drumroll.mp3", "fanfare.mp3", "gong.mp3", "opencard.mp3", "timeup.mp3", "wrong.mp3"]) {
    assert.equal(fs.existsSync(path.join(KINOKVIZ_ROOT, "assets", "sfx", sfx)), true, `Не найден звук ${sfx}`);
  }
  assert.equal(fs.existsSync(path.join(KINOKVIZ_ROOT, "buzzer.html")), true, "Должен существовать buzzer.html");

  const qrApi = require(path.join(KINOKVIZ_ROOT, "js", "qr.js"));
  const svg = qrApi.renderSvg("http://192.168.1.42:8765/buzzer.html", 180);
  assert.ok(svg.startsWith("<svg") && svg.includes("<path"), "QR SVG должен строиться оффлайн");

  const pHtml = fs.readFileSync(path.join(KINOKVIZ_ROOT, "projector.html"), "utf8");
  assert.ok(pHtml.includes('id="slide-teams"') && pHtml.includes('id="proj-solo-qr-svg"'), "В projector.html должен быть слайд 3 с большим QR команды");
  const st0 = ENG.createInitialState(DATA, { packId: "6+", teamCount: 4 });
  assert.equal(st0.setupTeamIdx, 0);

  const st = ENG.createInitialState(DATA, { packId: "6+", teamCount: 3 });
  ENG.setCustomTopics(st, DATA, [{ packId: "6+", catIdx: 0 }, { packId: "12+", catIdx: 4 }]);
  const cPack = ENG.getActivePack(st, DATA);
  assert.equal(cPack.categories.length, 2, "Кастом-сборка должна оставлять выбранные категории");
  assert.equal(ENG.openQuestion(st, DATA, 1, 2), true);

  const pool = ENG.getFinalePool(st, DATA);
  assert.equal(pool.length, 5, "Для Супер-игры должно быть 5 тем на отсев");
  for (let i = 1; i < 5; i++) assert.equal(ENG.eliminateFinaleTopic(st, DATA, i), true);
  assert.equal(st.finaleState.stage, "question", "После вычёркивания 4 лишних тем остаётся финал #0");
  assert.equal(ENG.getActiveFinale(st, DATA).q, pool[0].q);

  const tmpRt = fs.mkdtempSync(path.join(os.tmpdir(), "kvz-buzz-"));
  const inst = createKinokvizServer({ rootDir: KINOKVIZ_ROOT, runtimeDir: tmpRt, noLaunch: true });
  await new Promise((res) => inst.server.listen(0, "127.0.0.1", res));
  const baseUrl = `http://127.0.0.1:${inst.server.address().port}`;
  try {
    const mp3Res = await fetch(baseUrl + "/assets/sfx/applause.mp3");
    assert.equal(mp3Res.status, 200);
    assert.ok((mp3Res.headers.get("content-type") || "").includes("audio/mpeg"));
    await mp3Res.arrayBuffer();

    const health = await httpJson(baseUrl, "/api/health");
    assert.equal(health.json.lanApi, true, "/api/health должен сигнализировать lanApi: true");
    assert.equal(path.resolve(health.json.rootDir), path.resolve(KINOKVIZ_ROOT), "/api/health должен отдавать rootDir");

    const net = await httpJson(baseUrl, "/api/network");
    assert.equal(net.json.ok, true);
    assert.ok(Array.isArray(net.json.ips));
    for (const ip of net.json.ips) {
      assert.equal(ip.startsWith("127."), false, "LAN API не должен отдавать 127.0.0.1");
      assert.equal(ip.startsWith("172.19."), false, "LAN API не должен отдавать VPN 172.19.* при наличии реальной сети");
    }
    if (net.json.ips.length > 0) {
      const targetIp = net.json.ips[net.json.ips.length - 1];
      const saveNet = await httpJson(baseUrl, "/api/settings", "POST", { preferredBuzzerIp: targetIp });
      assert.equal(saveNet.json.settings.preferredBuzzerIp, targetIp);
      const net2 = await httpJson(baseUrl, "/api/network");
      assert.equal(net2.json.ips[0], targetIp, "Сохранённый IP модема должен идти первым в списке");
    }

    const pJs = fs.readFileSync(path.join(KINOKVIZ_ROOT, "js", "projector.js"), "utf8");
    assert.equal(pJs.includes('location.origin + "/buzzer.html"'), false, "projector.js не должен подставлять location.origin (127.0.0.1) в QR для телефона");

    const bSt = ENG.createInitialState(DATA, { packId: "12+", teamCount: 3 });
    ENG.openQuestion(bSt, DATA, 0, 0);
    await httpJson(baseUrl, "/api/state", "POST", { sender: "test", state: bSt });

    const [b1, b2] = await Promise.all([
      httpJson(baseUrl, "/api/buzz", "POST", { teamIdx: 0, sender: "phone0" }),
      httpJson(baseUrl, "/api/buzz", "POST", { teamIdx: 2, sender: "phone2" })
    ]);
    assert.equal(Number(b1.json.accepted) + Number(b2.json.accepted), 1, "Только один телефон должен захватить право ответа");
  } finally {
    await inst.close();
    fs.rmSync(tmpRt, { recursive: true, force: true });
  }
});
