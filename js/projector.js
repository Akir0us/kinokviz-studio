(function () {
  const DATA = window.KinokvizData;
  const ENG = window.KinokvizEngine;
  const SFX = window.KinokvizAudio;
  const VFX = window.KinokvizVFX;
  const SYNC = window.KinokvizSync;
  const MEDIA = window.KinokvizMedia;

  let state = ENG.createInitialState(DATA, { packId: "6+", teamCount: 3 });
  let lastQuestionKey = null;
  let lastRevealed = false;
  let lastSlide = "splash";
  let idleTimer = null;
  let resolvedLanUrl = "";
  let fetchingLan = false;

  function isLoopbackUrl(u) {
    return /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(String(u || "").trim());
  }

  function hasMatchingPort(u) {
    try {
      const parsed = new URL(u);
      const curPort = location.port || (location.protocol === "https:" ? "443" : "80");
      const tgtPort = parsed.port || (parsed.protocol === "https:" ? "443" : "80");
      return curPort === tgtPort;
    } catch (_) {
      return false;
    }
  }

  function getSafeQrBaseUrl() {
    if (state.qrBaseUrl && !isLoopbackUrl(state.qrBaseUrl) && hasMatchingPort(state.qrBaseUrl)) {
      return state.qrBaseUrl;
    }
    if (resolvedLanUrl && !isLoopbackUrl(resolvedLanUrl) && hasMatchingPort(resolvedLanUrl)) {
      return resolvedLanUrl;
    }
    if (!fetchingLan && typeof fetch === "function" && /^https?:$/i.test(location.protocol)) {
      fetchingLan = true;
      fetch("/api/network", { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (net) {
          fetchingLan = false;
          const adapters = net && Array.isArray(net.adapters) ? net.adapters.filter(function (a) { return a && a.url && !isLoopbackUrl(a.url); }) : [];
          if (adapters.length) {
            resolvedLanUrl = adapters[0].url;
            renderProjector();
          }
        })
        .catch(function () { fetchingLan = false; });
    }
    return "";
  }

  function canPlayAudio() {
    if (!state.soundEnabled) return false;
    return state.audioTarget === "projector" || state.audioTarget === "both";
  }

  function playProjectorSound(name, arg) {
    if (!canPlayAudio() || !SFX) return;
    SFX.setEnabled(true);
    SFX.setVolume(typeof state.soundVolume === "number" ? state.soundVolume : 0.85);
    SFX.playNamed(name, arg);
  }

  function escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function posterForState() {
    if (state.theme === "calm") return "assets/poster_calm_kids.jpg";
    if (state.theme === "neon") return "assets/poster_filmstrip_studio.jpg";
    if (state.theme === "studio") return "assets/poster_magic_cinema.jpg";
    if (state.theme === "noir") return "assets/poster_noir_vhs.jpg";
    return "assets/poster_calm_kids.jpg";
  }

  function getWarmupList() {
    const isAdult = state.packId === "21+" || state.packId === "35+";
    if (isAdult && Array.isArray(DATA.adultWarmupPrompts) && DATA.adultWarmupPrompts.length) {
      return DATA.adultWarmupPrompts;
    }
    return DATA.warmupPrompts;
  }

  function renderProjector() {
    if (!state || !DATA.packs[state.packId]) return;
    const theme = state.theme || "calm";
    document.body.setAttribute("data-theme", theme);
    if (VFX) {
      VFX.setTheme(theme);
      VFX.setEnabled(state.vfxEnabled !== false);
    }
    if (SFX) {
      SFX.setVolume(typeof state.soundVolume === "number" ? state.soundVolume : 0.85);
      SFX.setAmbience(Boolean(canPlayAudio() && state.ambienceEnabled));
    }

    document.getElementById("proj-curtain").classList.toggle("hidden", !state.curtainActive);
    const qrOverlay = document.getElementById("proj-qr-overlay");
    if (qrOverlay) {
      const showQr = Boolean(state.showQrOverlay);
      qrOverlay.classList.toggle("hidden", !showQr);
      if (showQr) {
        const baseUrl = getSafeQrBaseUrl();
        const qSub = document.getElementById("proj-qr-sub");
        if (qSub) {
          qSub.textContent = baseUrl
            ? ("Подключитесь к Wi-Fi модема и сканируйте QR своей команды • " + baseUrl.replace(/^https?:\/\//, ""))
            : "⚠️ Не найдена Wi-Fi / LAN сеть (или перезапустите сервер КИНОКВИЗ.exe)";
        }
        const qGrid = document.getElementById("proj-qr-grid");
        if (qGrid) {
          qGrid.innerHTML = "";
          if (baseUrl) {
            state.teams.forEach(function (t, idx) {
              const url = baseUrl + (baseUrl.includes("?") ? "&" : "?") + "team=" + idx;
              const card = document.createElement("div");
              card.className = "proj-qr-card";
              card.style.setProperty("--team-col", t.color);
              const qrSvg = window.KinokvizQR ? window.KinokvizQR.renderSvg(url, 170) : "";
              card.innerHTML =
                '<div class="proj-qr-title">' + escapeHtml(t.icon + " " + t.name) + "</div>" +
                '<div class="team-qr-svg">' + qrSvg + "</div>";
              qGrid.appendChild(card);
            });
          }
        }
      }
    }

    document.querySelectorAll(".slide").forEach(function (sec) {
      sec.classList.toggle("active", sec.id === "slide-" + state.slide);
    });

    if (state.slide === "podium") {
      if (lastSlide !== "podium") {
        if (VFX) VFX.podiumShow();
        playProjectorSound("fanfare");
      } else if (VFX && typeof VFX.startFireworksShow === "function" && !VFX.isFireworksRunning()) {
        VFX.startFireworksShow();
      }
    } else if (VFX && typeof VFX.stopFireworksShow === "function" && VFX.isFireworksRunning()) {
      VFX.stopFireworksShow();
    }
    lastSlide = state.slide;

    const pack = ENG.getActivePack ? ENG.getActivePack(state, DATA) : DATA.packs[state.packId];

    // Splash (чистая афиша на Слайде 1) + инфа по квизу на Слайде 2
    document.getElementById("proj-pack-ribbon").textContent = "🎞️ СВОЯ ИГРА • " + pack.label.toUpperCase() + " (" + pack.ageRange + ") 🎞️";
    document.getElementById("proj-pack-desc").textContent = pack.description;
    const posterImg = document.getElementById("proj-poster-img");
    const nextPoster = posterForState();
    if (posterImg.getAttribute("src") !== nextPoster) posterImg.setAttribute("src", nextPoster);
    const noirCenter = document.getElementById("proj-noir-center");
    if (noirCenter) noirCenter.classList.toggle("hidden", state.theme !== "noir");

    const teamsBox = document.getElementById("proj-teams-showcase");
    teamsBox.innerHTML = "";
    state.teams.forEach(function (t) {
      const pill = document.createElement("div");
      pill.className = "proj-team-pill";
      pill.style.setProperty("--team-col", t.color);
      pill.innerHTML = "<span>" + t.icon + "</span><span>" + escapeHtml(t.name) + "</span>";
      teamsBox.appendChild(pill);
    });

    // Rules
    const isCap = state.answerOrderMode === "captain";
    document.getElementById("proj-rule-order-title").textContent = isCap ? "Капитан озвучивает ответ" : "Отвечаем по очереди цепочкой!";
    document.getElementById("proj-rule-order-text").textContent = isCap
      ? "Команда совещается 5 секунд, а ответ громко произносит выбранный капитан!"
      : "Каждый новый вопрос от команды отвечает следующий участник — играет вся команда без споров!";
    const isBuzz = state.signalMode === "buzzers";
    document.getElementById("proj-rule-signal-title").textContent = isBuzz ? "Кто быстрее — того и ход!" : "Очередь и переход хода!";
    document.getElementById("proj-rule-signal-text").innerHTML = isBuzz
      ? "Отвечает команда, первой подавшая сигнал! <strong>При ошибке право ответа сразу переходит соперникам!</strong>"
      : "Отвечает выбранная команда (или кто спокойно поднял руку). <strong>При ошибке ход сразу переходит другой команде!</strong>";

    // Teams Solo QR (Slide 3)
    const tCount = state.teams.length || 1;
    const tIdx = Math.max(0, Math.min(tCount - 1, Number(state.setupTeamIdx) || 0));
    const curTeam = state.teams[tIdx];
    const bTeams = (SYNC && typeof SYNC.getBuzzerTeams === "function") ? SYNC.getBuzzerTeams() : {};
    if (curTeam) {
      const badgeEl = document.getElementById("proj-team-step-badge");
      if (badgeEl) badgeEl.textContent = "КОМАНДА " + (tIdx + 1) + " ИЗ " + tCount + " • СКАНИРУЙТЕ QR НА ТЕЛЕФОН";
      const nameEl = document.getElementById("proj-solo-team-name");
      if (nameEl) {
        nameEl.textContent = curTeam.icon + " " + curTeam.name;
        nameEl.style.color = curTeam.color || "#fbbf24";
      }
      const qrEl = document.getElementById("proj-solo-qr-svg");
      const baseUrl = getSafeQrBaseUrl();
      if (qrEl) {
        if (baseUrl && window.KinokvizQR) {
          const teamUrl = baseUrl + (baseUrl.includes("?") ? "&" : "?") + "team=" + tIdx;
          qrEl.innerHTML = window.KinokvizQR.renderSvg(teamUrl, 300);
        } else {
          qrEl.innerHTML = '<div style="width:280px;padding:18px;color:#fca5a5;font-size:1rem;font-weight:700;text-align:center;">⚠️ Определяем Wi-Fi адрес для телефона… Если сеть не появилась, перезапустите КИНОКВИЗ.exe</div>';
        }
      }
      const stEl = document.getElementById("proj-solo-qr-status");
      const phonesHere = Number(bTeams[String(tIdx)] || 0);
      if (stEl) {
        stEl.textContent = phonesHere > 0
          ? "🟢 Телефонов подключено к команде: " + phonesHere + " — кнопка готова!"
          : "📱 Наведите камеру телефона на этот QR — сразу откроется кнопка команды!";
      }
    }

    // Board
    const sb = document.getElementById("proj-scoreboard");
    sb.innerHTML = "";
    state.teams.forEach(function (t, idx) {
      const card = document.createElement("div");
      card.className = "score-card" + (state.currentTurnTeamIdx === idx ? " turn-active" : "");
      card.style.setProperty("--team-col", t.color);
      card.innerHTML =
        '<div class="score-left">' +
          '<div class="score-team-name">' + t.icon + " " + escapeHtml(t.name) + "</div>" +
          '<div class="score-turn-hint">' + (state.currentTurnTeamIdx === idx ? "🎬 Выбирает вопрос" : "В игре") + "</div>" +
        "</div>" +
        '<div class="score-right"><span class="score-val">' + t.score + "</span></div>";
      sb.appendChild(card);
    });

    const grid = document.getElementById("proj-board-grid");
    grid.innerHTML = "";
    pack.categories.forEach(function (cat, cIdx) {
      const row = document.createElement("div");
      row.className = "board-row";
      const catEl = document.createElement("div");
      catEl.className = "cat-cell";
      catEl.innerHTML = '<span class="cat-icon">' + cat.icon + "</span><span>" + escapeHtml(cat.title) + "</span>";
      row.appendChild(catEl);

      cat.questions.forEach(function (q, qIdx) {
        const key = cIdx + ":" + qIdx;
        const played = state.playedCells[key];
        const cell = document.createElement("div");
        cell.className = "q-cell" + (played ? " played" : "");
        if (played) {
          const w = played.winnerTeamIdx !== null && state.teams[played.winnerTeamIdx];
          cell.textContent = w ? w.icon + " ✓" : "—";
        } else {
          const tag = MEDIA ? MEDIA.boardCellTag(q) : "";
          cell.innerHTML = tag
            ? '<span class="q-cell-num">' + q.points + '</span><span class="q-cell-tag">' + tag + '</span>'
            : String(q.points);
        }
        row.appendChild(cell);
      });
      grid.appendChild(row);
    });

    // Warmup
    const wList = getWarmupList();
    const wIdx = ((state.warmupStepIdx % wList.length) + wList.length) % wList.length;
    const wItem = wList[wIdx];
    document.getElementById("proj-warmup-badge").textContent = wItem.badge;
    document.getElementById("proj-warmup-title").textContent = wItem.title;
    document.getElementById("proj-warmup-text").textContent = wItem.text;

    // Finale
    const pool = ENG.getFinalePool ? ENG.getFinalePool(state, DATA) : [pack.finale];
    const fs = state.finaleState || {};
    const elim = Array.isArray(fs.eliminated) ? fs.eliminated : [];
    const aliveCount = pool.filter(function (_, i) { return !elim.includes(i); }).length;
    const isElimStage = pool.length > 1 && fs.stage !== "question" && aliveCount > 1;
    document.getElementById("proj-finale-elim-box").classList.toggle("hidden", !isElimStage);
    document.getElementById("proj-finale-question-wrap").classList.toggle("hidden", isElimStage);
    if (isElimStage) {
      document.getElementById("proj-finale-badge").textContent = "🎲 СУПЕР-ИГРА • ОТСЕВ ТЕМ (ОСТАЛОСЬ " + aliveCount + ")";
      const eGrid = document.getElementById("proj-finale-elim-grid");
      eGrid.innerHTML = "";
      pool.forEach(function (item, idx) {
        const isOut = elim.includes(idx);
        const card = document.createElement("div");
        card.className = "finale-elim-card" + (isOut ? " eliminated" : "");
        card.textContent = (isOut ? "✕ " : "🎬 ") + item.title;
        eGrid.appendChild(card);
      });
    } else {
      const f = ENG.getActiveFinale ? ENG.getActiveFinale(state, DATA) : pack.finale;
      document.getElementById("proj-finale-badge").textContent = "🌟 " + f.title + " (+" + f.points + " БАЛЛОВ)";
      document.getElementById("proj-finale-q").textContent = f.q;
      const fRev = Boolean(fs.revealed);
      if (MEDIA) MEDIA.renderMediaBox(document.getElementById("proj-finale-media-box"), f, fRev);
      document.getElementById("proj-finale-answer-box").classList.toggle("hidden", !fRev);
      document.getElementById("proj-finale-a").textContent = fRev ? f.a : "";
      document.getElementById("proj-finale-fact").textContent = fRev ? ("🎬 Кинофакт: " + f.fact) : "";
    }

    // Podium
    const standings = ENG.getStandings(state);
    const winBanner = document.getElementById("proj-podium-winner-banner");
    if (standings.length > 0) {
      const topScore = standings[0].score;
      const leaders = standings.filter(function (t) { return t.score === topScore; });
      winBanner.textContent = leaders.length === 1
        ? "🎉 ПОЗДРАВЛЯЕМ С ПОБЕДОЙ! 🏆 ЧЕМПИОН КИНОКВИЗА — КОМАНДА «" + leaders[0].name + "» (" + topScore + " БАЛЛОВ)!"
        : "🎉 ПОЗДРАВЛЯЕМ С ПОБЕДОЙ! 🏆 ЧЕМПИОНЫ КИНОКВИЗА — " + leaders.map(function (t) { return "«" + t.name + "»"; }).join(" И ") + " (" + topScore + " БАЛЛОВ)!";
    } else {
      winBanner.textContent = "";
    }
    const pBox = document.getElementById("proj-podium-list");
    pBox.innerHTML = "";
    const medals = ["🥇 1 МЕСТО", "🥈 2 МЕСТО", "🥉 3 МЕСТО"];
    standings.forEach(function (t, i) {
      const row = document.createElement("div");
      row.className = "podium-row" + (i === 0 ? " rank-1" : "");
      const place = medals[i] || ("🎬 УЧАСТНИК #" + (i + 1));
      row.innerHTML = "<span>" + place + " — " + t.icon + " " + escapeHtml(t.name) + "</span><span>" + t.score + " баллов</span>";
      pBox.appendChild(row);
    });

    renderQuestionOverlay(pack);
  }

  function renderQuestionOverlay(pack) {
    const modal = document.getElementById("proj-question-modal");
    const aq = state.activeQuestion;
    if (!aq) {
      modal.classList.add("hidden");
      lastQuestionKey = null;
      lastRevealed = false;
      return;
    }
    modal.classList.remove("hidden");
    const cat = pack.categories[aq.catIdx];
    const q = cat && cat.questions[aq.qIdx];
    if (!q) return;

    document.getElementById("proj-modal-cat").textContent = cat.icon + " " + cat.title;
    document.getElementById("proj-modal-pts").textContent = q.points + " баллов";
    document.getElementById("proj-modal-bonus").classList.toggle("hidden", !q.bonus);
    document.getElementById("proj-question-text").textContent = q.q;
    const mKey = (Array.isArray(state.customTopics) && state.customTopics[aq.catIdx])
      ? (state.customTopics[aq.catIdx].packId + ":" + state.customTopics[aq.catIdx].catIdx + ":" + aq.qIdx)
      : (state.packId + ":" + aq.key);
    if (MEDIA) MEDIA.renderMediaBox(document.getElementById("proj-media-box"), q, Boolean(aq.revealed), mKey);

    const ts = state.timerSnapshot || { left: 25, total: 25 };
    const tNum = document.getElementById("proj-timer-num");
    const tBar = document.getElementById("proj-timer-bar");
    tNum.textContent = ts.left + "с";
    tNum.classList.toggle("urgent", ts.left <= 5);
    tBar.style.width = (ts.total > 0 ? Math.max(0, (ts.left / ts.total) * 100) : 0) + "%";

    const banner = document.getElementById("proj-buzz-banner");
    const revBox = document.getElementById("proj-answer-reveal");

    if (aq.revealed) {
      banner.classList.add("hidden");
      revBox.classList.remove("hidden");
      const winEl = document.getElementById("proj-winner-banner");
      if (aq.winnerTeamIdx !== null && state.teams[aq.winnerTeamIdx]) {
        const wt = state.teams[aq.winnerTeamIdx];
        winEl.textContent = "🎉 ВЕРНО! +" + (q.points + aq.bonusPoints) + " баллов получает «" + wt.name + "»!";
        if (!lastRevealed && VFX) VFX.celebrate(wt.color);
      } else {
        winEl.textContent = "🎬 Запоминаем правильный ответ!";
      }
      document.getElementById("proj-answer-text").textContent = q.a;
      document.getElementById("proj-fact-text").textContent = "💡 Кинофакт: " + q.fact;
      lastRevealed = true;
      lastQuestionKey = aq.key;
      return;
    }

    lastRevealed = false;
    lastQuestionKey = aq.key;
    revBox.classList.add("hidden");
    document.getElementById("proj-answer-text").textContent = "";
    document.getElementById("proj-fact-text").textContent = "";
    banner.classList.remove("hidden");

    if (aq.answeringTeamIdx !== null && state.teams[aq.answeringTeamIdx]) {
      const at = state.teams[aq.answeringTeamIdx];
      banner.style.setProperty("--buzz-col", at.color);
      banner.textContent = "🎤 ОТВЕЧАЕТ КОМАНДА: " + at.icon + " «" + at.name + "»!";
    } else if (aq.allTeamsAttempted) {
      banner.style.setProperty("--buzz-col", "#fbbf24");
      banner.textContent = "🎬 Все команды дали свои версии! Внимание — правильный ответ...";
    } else if (aq.attemptedTeams && aq.attemptedTeams.length > 0) {
      banner.style.setProperty("--buzz-col", "#38bdf8");
      banner.textContent = "🔄 ПЕРЕХОД ХОДА! Право ответа у других команд!";
    } else {
      banner.style.setProperty("--buzz-col", "rgba(251,191,36,0.45)");
      banner.textContent = state.signalMode === "buzzers"
        ? "🔔 Внимание на вопрос! Ждём сигнала первой команды..."
        : "🎬 Внимание на вопрос! Готовим командный ответ...";
    }
  }

  function handleSyncEvent(ev) {
    if (!ev) return;
    if (ev.type === "buzz" && VFX) {
      const col = (state.teams[ev.teamIdx] && state.teams[ev.teamIdx].color) || "#fbbf24";
      VFX.buzzWave(col);
      playProjectorSound("teamBuzz", ev.teamIdx);
    } else if (ev.type === "vfx_celebrate" && VFX) {
      VFX.celebrate(ev.color || "#fbbf24");
    } else if (ev.type === "fireworks_volley") {
      if (VFX) VFX.podiumShow();
      playProjectorSound("fanfare");
    } else if (ev.type === "sound") {
      playProjectorSound(ev.name, ev.arg);
    } else if (ev.type === "clapper_anim") {
      runProjectorClapper();
    }
  }

  function runProjectorClapper() {
    const topEl = document.getElementById("proj-clapper-top");
    const cdEl = document.getElementById("proj-clapper-countdown");
    if (!topEl || !cdEl) return;
    topEl.classList.add("snapped");
    playProjectorSound("clapper");
    const steps = ["3...", "2...", "1...", "🎬 МОТОР!"];
    let i = 0;
    const iv = setInterval(function () {
      if (i < steps.length) {
        cdEl.textContent = steps[i];
        playProjectorSound("countdownBeep", i === steps.length - 1);
        i++;
      } else {
        clearInterval(iv);
        topEl.classList.remove("snapped");
        cdEl.textContent = "КАМЕРА! МОТОР!";
      }
    }, 520);
  }

  function setupFullscreenAndCursor() {
    document.getElementById("btn-proj-fullscreen").addEventListener("click", function () {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(function () {});
      } else {
        document.exitFullscreen().catch(function () {});
      }
    });
    window.addEventListener("dblclick", function () {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(function () {});
      }
    });
    const wakeCursor = function () {
      document.body.classList.remove("idle-cursor");
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(function () { document.body.classList.add("idle-cursor"); }, 2800);
    };
    window.addEventListener("mousemove", wakeCursor);
    wakeCursor();
  }

  if (VFX) VFX.init("vfx-canvas");
  if (MEDIA && typeof MEDIA.loadRealPack === "function") MEDIA.loadRealPack(renderProjector);
  setupFullscreenAndCursor();

  if (SYNC) {
    SYNC.init("projector");
    SYNC.onConnection(function () {
      if (state.slide === "teams") renderProjector();
    });
    SYNC.onState(function (nextState) {
      if (nextState && nextState.packId) {
        state = nextState;
        renderProjector();
      }
    });
    SYNC.onEvent(handleSyncEvent);
    SYNC.loadInitial(function () { return state; }).then(function (initSt) {
      if (initSt && initSt.packId) state = initSt;
      renderProjector();
    });
  } else {
    renderProjector();
  }
})();
