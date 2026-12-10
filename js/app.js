(function () {
  const DATA = window.KinokvizData;
  const ENG = window.KinokvizEngine;
  const SFX = window.KinokvizAudio;
  const VFX = window.KinokvizVFX;
  const SYNC = window.KinokvizSync;
  const MEDIA = window.KinokvizMedia;
  const STORAGE_KEY = "kinokviz_state_v2";

  const VALID_SLIDES = ["splash", "rules", "teams", "luck", "board", "warmup", "finale", "podium"];
  const RESERVED_JUDGE_KEYS = ["Enter", "NumpadEnter", "Backspace", "Escape"];

  let state = loadSavedState() || ENG.createInitialState(DATA, { packId: "6+", teamCount: 3 });
  let timerId = null;
  let timerLeft = 25;
  let timerTotal = 25;
  let timerPaused = false;
  let listeningTeamIdx = null;
  let clapperBusy = false;
  let prevGamepadButtons = {};
  let projectorWindowRef = null;
  let lastDoctorReport = "";

  function canOperatorPlayAudio() {
    if (!state.soundEnabled) return false;
    return !state.audioTarget || state.audioTarget === "operator" || state.audioTarget === "both";
  }

  function playStudioSound(name, arg, syncToProjector) {
    if (canOperatorPlayAudio() && SFX && typeof SFX[name] === "function") {
      SFX.setEnabled(true);
      SFX.setVolume(typeof state.soundVolume === "number" ? state.soundVolume : 0.85);
      SFX[name](arg);
    }
    if (syncToProjector !== false && SYNC) {
      SYNC.sendEvent({ type: "sound", name: name, arg: arg });
    }
  }

  function saveState(eventObj) {
    state.timerSnapshot = { left: timerLeft, total: timerTotal, paused: timerPaused };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      localStorage.setItem("kinokviz_state_v1", JSON.stringify(state));
    } catch (_) {}
    if (SYNC) SYNC.publish(state, eventObj || null);
  }

  function sanitizeLoadedState(parsed) {
    if (!parsed || !parsed.packId || !DATA.packs[parsed.packId] || !Array.isArray(parsed.teams)) {
      return null;
    }
    if (!VALID_SLIDES.includes(parsed.slide)) parsed.slide = "splash";
    if (!["calm", "studio", "neon", "noir"].includes(parsed.theme)) parsed.theme = "calm";
    if (parsed.signalMode !== "hand" && parsed.signalMode !== "buzzers") {
      parsed.signalMode = (parsed.packId === "6+" || parsed.packId === "12+") ? "hand" : "buzzers";
    }
    if (typeof parsed.soundVolume !== "number") parsed.soundVolume = 0.85;
    if (typeof parsed.vfxEnabled !== "boolean") parsed.vfxEnabled = true;
    if (!parsed.audioTarget) parsed.audioTarget = "operator";
    if (typeof parsed.hostPeekAnswer !== "boolean") parsed.hostPeekAnswer = true;
    if (typeof parsed.curtainActive !== "boolean") parsed.curtainActive = false;
    ENG.setTeamCount(parsed, parsed.teams.length);
    return parsed;
  }

  function loadSavedState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("kinokviz_state_v1");
      if (!raw) return null;
      const parsed = sanitizeLoadedState(JSON.parse(raw));
      if (!parsed) return null;
      if (parsed.activeQuestion && !parsed.activeQuestion.revealed) {
        ENG.cancelQuestion(parsed);
      } else {
        parsed.activeQuestion = null;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function formatKeyLabel(team) {
    if (team.gamepadId) return "USB " + team.gamepadId;
    const code = team.hotkey || "";
    if (code.startsWith("Digit")) return "Кл. " + code.slice(5);
    if (code.startsWith("Numpad")) return "Num " + code.slice(6);
    if (code.startsWith("Key")) return "Кл. " + code.slice(3);
    return code || "Мышь";
  }

  function getWarmupList() {
    const isAdult = state.packId === "21+" || state.packId === "35+";
    if (isAdult && Array.isArray(DATA.adultWarmupPrompts) && DATA.adultWarmupPrompts.length) {
      return DATA.adultWarmupPrompts;
    }
    return DATA.warmupPrompts;
  }

  function posterForState() {
    if (state.theme === "calm") return "assets/poster_calm_kids.jpg";
    if (state.theme === "neon") return "assets/poster_filmstrip_studio.jpg";
    if (state.theme === "studio") return "assets/poster_magic_cinema.jpg";
    if (state.theme === "noir") return "assets/poster_noir_vhs.jpg";
    return "assets/poster_calm_kids.jpg";
  }

  function goToSlide(slideId) {
    const prevSlide = state.slide;
    state.slide = slideId;
    document.getElementById("operator-poster-overlay").classList.add("hidden");
    if (slideId === "warmup") {
      state.warmupSuggested = false;
      state.warmupShownAuto = true;
    }
    if (slideId === "podium") {
      if (prevSlide !== "podium") playStudioSound("fanfare", null, true);
      if (VFX) VFX.podiumShow();
    } else if (VFX && typeof VFX.stopFireworksShow === "function" && VFX.isFireworksRunning()) {
      VFX.stopFireworksShow();
    }
    saveState();
    renderAll();
  }

  function activePack() {
    return ENG.getActivePack ? ENG.getActivePack(state, DATA) : DATA.packs[state.packId];
  }

  function questionMediaKey(aq) {
    if (Array.isArray(state.customTopics) && state.customTopics[aq.catIdx]) {
      const ref = state.customTopics[aq.catIdx];
      return ref.packId + ":" + ref.catIdx + ":" + aq.qIdx;
    }
    return state.packId + ":" + aq.key;
  }

  function renderTopbar() {
    const theme = state.theme || "calm";
    document.body.setAttribute("data-theme", theme);
    if (VFX) {
      VFX.setTheme(theme);
      VFX.setEnabled(state.vfxEnabled !== false);
    }
    const pack = activePack();
    document.getElementById("topbar-pack-badge").textContent = pack ? pack.label : state.packId;

    document.querySelectorAll(".nav-pill[data-goto]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-goto") === state.slide);
    });

    const warmupNav = document.getElementById("nav-warmup-btn");
    const isAdult = state.packId === "21+" || state.packId === "35+";
    warmupNav.textContent = isAdult ? "⚡ Антракт" : "⚡ Разминка";
    warmupNav.classList.toggle("glow-remind", Boolean(state.warmupSuggested));

    SFX.setEnabled(canOperatorPlayAudio());
    SFX.setVolume(typeof state.soundVolume === "number" ? state.soundVolume : 0.85);
    SFX.setAmbience(Boolean(canOperatorPlayAudio() && state.ambienceEnabled));
    document.getElementById("btn-toggle-sound").textContent = state.soundEnabled ? "🔊 Звук" : "🔇 Тихо";

    const curtainBtn = document.getElementById("btn-toggle-curtain");
    curtainBtn.classList.toggle("curtain-on", Boolean(state.curtainActive));
    curtainBtn.textContent = state.curtainActive ? "🎭 Занавес ВКЛ" : "🎭 Занавес";

    updateScreen2Badge();
  }

  function updateScreen2Badge() {
    const pill = document.getElementById("btn-screen2-status");
    const txt = document.getElementById("screen2-status-text");
    const alive = SYNC ? SYNC.isProjectorConnected() : Boolean(projectorWindowRef && !projectorWindowRef.closed);
    pill.classList.toggle("connected", alive);
    txt.textContent = alive ? "Экран 2: В эфире" : "Экран 2: Открыть";
    if (state.slide === "teams") updateTeamsPhoneIndicators();
  }
  function renderSplash() {
    const packBox = document.getElementById("pack-selector");
    packBox.innerHTML = "";
    ["6+", "12+", "21+", "35+"].forEach(function (pid) {
      const p = DATA.packs[pid];
      if (!p) return;
      const btn = document.createElement("button");
      btn.className = "pack-btn" + (state.packId === pid ? " active" : "");
      btn.innerHTML =
        '<span class="pack-btn-title">' + p.label + ' (' + p.ageRange + ')</span>' +
        '<span class="pack-btn-sub">' + p.description + '</span>';
      btn.addEventListener("click", function () {
        const hasProgress = Object.keys(state.playedCells).length > 0;
        if (hasProgress && state.packId !== pid) {
          if (!confirm("Сменить программу на «" + p.label + "» и обнулить текущие баллы?")) return;
        }
        ENG.selectPack(state, DATA, pid);
        saveState();
        renderAll();
      });
      packBox.appendChild(btn);
    });

    document.querySelectorAll(".theme-card[data-theme-pick]").forEach(function (card) {
      card.classList.toggle("active", card.getAttribute("data-theme-pick") === state.theme);
    });

    const curPack = activePack();
    const cBadge = document.getElementById("custom-pack-badge");
    if (cBadge) {
      cBadge.textContent = Array.isArray(state.customTopics) && state.customTopics.length
        ? "🎯 Своя сборка: " + state.customTopics.length + " тем"
        : "Стандартная сетка: 6 тем (30 вопросов)";
    }
    if (curPack) {
      const nextPoster = posterForState();
      document.getElementById("operator-poster-img").setAttribute("src", nextPoster);
      const thumbImg = document.getElementById("splash-poster-preview-img");
      if (thumbImg) thumbImg.setAttribute("src", nextPoster);
      const thumbLabel = document.getElementById("splash-poster-preview-label");
      if (thumbLabel) thumbLabel.textContent = "Заставка зала: " + curPack.label + " (" + curPack.ageRange + ")";
      document.getElementById("operator-poster-ribbon").textContent =
        "🎞️ СВОЯ ИГРА • " + curPack.label.toUpperCase() + " (" + curPack.ageRange + ") 🎞️";
    }
  }

  function renderRules() {
    const curPack = ENG.getActivePack ? ENG.getActivePack(state, DATA) : DATA.packs[state.packId];
    if (curPack) {
      const rRibbon = document.getElementById("rules-pack-ribbon");
      const rDesc = document.getElementById("rules-pack-desc");
      if (rRibbon) rRibbon.textContent = "🎞️ СВОЯ ИГРА • " + curPack.label.toUpperCase() + " (" + curPack.ageRange + ") 🎞️";
      if (rDesc) rDesc.textContent = curPack.description;
    }
    const countBar = document.getElementById("team-count-bar");
    if (countBar) {
      countBar.innerHTML = "";
      [2, 3, 4, 5, 6, 7, 8].forEach(function (cnt) {
        const pill = document.createElement("button");
        pill.className = "count-pill" + (state.teams.length === cnt ? " active" : "");
        pill.textContent = cnt === 2 ? "2 (Дуэль)" : String(cnt);
        pill.addEventListener("click", function () {
          ENG.setTeamCount(state, cnt);
          saveState();
          renderRules();
        });
        countBar.appendChild(pill);
      });
    }
    const penSel = document.getElementById("penalty-mode-select");
    if (penSel) penSel.value = state.penaltyMode || "none";
    const sigSel = document.getElementById("signal-mode-select");
    if (sigSel) sigSel.value = state.signalMode || "hand";

    const showcase = document.getElementById("rules-teams-showcase");
    showcase.innerHTML = "";
    state.teams.forEach(function (t) {
      const pill = document.createElement("div");
      pill.className = "proj-team-pill rules-team-pill";
      pill.style.setProperty("--team-col", t.color);
      pill.innerHTML = "<span>" + t.icon + "</span><span>" + escapeHtml(t.name) + "</span>";
      showcase.appendChild(pill);
    });

    document.querySelectorAll(".mode-chip[data-order-mode]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-order-mode") === state.answerOrderMode);
    });
    const hint = document.getElementById("order-mode-hint");
    hint.textContent = state.answerOrderMode === "captain"
      ? "Команда быстро совещается 5 секунд, а озвучивает ответ выбранный капитан команды!"
      : "Строимся или садимся по порядку: каждый следующий вопрос от команды отвечает новый участник — участвует каждый!";

    const isBuzz = state.signalMode === "buzzers";
    document.querySelectorAll(".mode-chip[data-signal-mode]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-signal-mode") === (isBuzz ? "buzzers" : "hand"));
    });
    document.getElementById("signal-mode-title").textContent = isBuzz
      ? "Кнопки и переход хода!"
      : "Очередь и переход хода!";
    document.getElementById("signal-mode-hint").innerHTML = isBuzz
      ? "Кто первым нажал кнопку — тот отвечает! <strong>Если ошиблись — не страшно: право ответа сразу переходит другой команде!</strong>"
      : "Отвечает выбранная команда (или кто первым спокойно поднял руку!). <strong>Если ошиблись — не страшно: право ответа сразу переходит другой команде!</strong>";
  }

  function renderBoard() {
    const alertEl = document.getElementById("warmup-alert");
    alertEl.classList.toggle("hidden", !state.warmupSuggested);

    const sb = document.getElementById("scoreboard");
    sb.innerHTML = "";
    state.teams.forEach(function (t, idx) {
      const card = document.createElement("div");
      card.className = "score-card" + (state.currentTurnTeamIdx === idx ? " turn-active" : "");
      card.style.setProperty("--team-col", t.color);
      card.title = "Кликните, чтобы передать выбор вопроса этой команде";
      card.innerHTML =
        '<div class="score-left">' +
          '<div class="score-team-name">' + t.icon + " " + escapeHtml(t.name) + '</div>' +
          '<div class="score-turn-hint">' +
            (state.currentTurnTeamIdx === idx ? "🎬 Выбирает вопрос" : "[" + formatKeyLabel(t) + "]") +
          '</div>' +
        '</div>' +
        '<div class="score-right">' +
          '<span class="score-val">' + t.score + '</span>' +
          '<div class="score-adj">' +
            '<button class="adj-btn" data-adj-team="' + idx + '" data-delta="100" title="+100 баллов">+100</button>' +
            '<button class="adj-btn" data-adj-team="' + idx + '" data-delta="-100" title="-100 баллов">−100</button>' +
          '</div>' +
        '</div>';
      card.addEventListener("click", function (ev) {
        if (ev.target.closest(".adj-btn")) return;
        state.currentTurnTeamIdx = idx;
        saveState();
        renderBoard();
      });
      sb.appendChild(card);
    });
    sb.querySelectorAll(".adj-btn").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        const tid = Number(btn.getAttribute("data-adj-team"));
        const delta = Number(btn.getAttribute("data-delta"));
        ENG.adjustScore(state, tid, delta);
        saveState();
        renderBoard();
      });
    });

    const pack = activePack();
    const grid = document.getElementById("board-grid");
    grid.innerHTML = "";
    pack.categories.forEach(function (cat, cIdx) {
      const row = document.createElement("div");
      row.className = "board-row";
      const catEl = document.createElement("div");
      catEl.className = "cat-cell";
      catEl.innerHTML = '<span class="cat-icon">' + cat.icon + '</span><span>' + escapeHtml(cat.title) + '</span>';
      row.appendChild(catEl);

      cat.questions.forEach(function (q, qIdx) {
        const key = cIdx + ":" + qIdx;
        const played = state.playedCells[key];
        const cell = document.createElement("button");
        cell.className = "q-cell" + (played ? " played" : "");
        if (played) {
          const w = played.winnerTeamIdx !== null && state.teams[played.winnerTeamIdx];
          cell.textContent = w ? w.icon + " ✓" : "—";
          cell.disabled = true;
        } else {
          const tag = MEDIA ? MEDIA.boardCellTag(q) : "";
          cell.innerHTML = tag
            ? '<span class="q-cell-num">' + q.points + '</span><span class="q-cell-tag">' + tag + '</span>'
            : String(q.points);
          cell.addEventListener("click", function () {
            startQuestion(cIdx, qIdx);
          });
        }
        row.appendChild(cell);
      });
      grid.appendChild(row);
    });

    const totalCells = pack.categories.reduce(function (acc, c) { return acc + c.questions.length; }, 0);
    const playedCount = Object.keys(state.playedCells || {}).length;
    document.getElementById("board-progress-label").textContent = "Сыграно: " + playedCount + " / " + totalCells;
    document.getElementById("btn-board-finish").classList.toggle("board-finish-ready", totalCells > 0 && playedCount >= totalCells);
  }

  function renderWarmup() {
    const list = getWarmupList();
    const idx = ((state.warmupStepIdx % list.length) + list.length) % list.length;
    const item = list[idx];
    document.getElementById("warmup-badge").textContent = item.badge;
    document.getElementById("warmup-title").textContent = item.title;
    document.getElementById("warmup-text").textContent = item.text;
    document.getElementById("warmup-counter").textContent = (idx + 1) + " / " + list.length;
  }

  function renderFinale() {
    const pool = ENG.getFinalePool ? ENG.getFinalePool(state, DATA) : [DATA.packs[state.packId].finale];
    const fs = state.finaleState || {};
    const elim = Array.isArray(fs.eliminated) ? fs.eliminated : [];
    const aliveCount = pool.filter(function (_, i) { return !elim.includes(i); }).length;
    const isElimStage = pool.length > 1 && fs.stage !== "question" && aliveCount > 1;

    document.getElementById("finale-elim-box").classList.toggle("hidden", !isElimStage);
    document.getElementById("finale-question-wrap").classList.toggle("hidden", isElimStage);

    if (isElimStage) {
      document.getElementById("finale-badge").textContent = "🎲 СУПЕР-ИГРА • ОТСЕВ ТЕМ (ОСТАЛОСЬ " + aliveCount + ")";
      const grid = document.getElementById("finale-elim-grid");
      grid.innerHTML = "";
      pool.forEach(function (item, idx) {
        const isOut = elim.includes(idx);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "finale-elim-card" + (isOut ? " eliminated" : "");
        btn.textContent = (isOut ? "✕ " : "🎬 ") + item.title;
        btn.disabled = isOut;
        btn.addEventListener("click", function () {
          if (ENG.eliminateFinaleTopic(state, DATA, idx)) {
            playStudioSound("wrongRebound", null, true);
            saveState();
            renderFinale();
          }
        });
        grid.appendChild(btn);
      });
      return;
    }

    const f = ENG.getActiveFinale ? ENG.getActiveFinale(state, DATA) : DATA.packs[state.packId].finale;
    document.getElementById("finale-badge").textContent = "🌟 " + f.title + " (+" + f.points + " БАЛЛОВ)";
    document.getElementById("finale-q").textContent = f.q;
    document.getElementById("finale-a").textContent = f.a;
    document.getElementById("finale-fact").textContent = "🎬 Кинофакт: " + f.fact;

    const rev = Boolean(fs.revealed);
    if (MEDIA) MEDIA.renderMediaBox(document.getElementById("finale-media-box"), f, rev);
    document.getElementById("finale-answer-box").classList.toggle("hidden", !rev);
    document.getElementById("btn-reveal-finale").classList.toggle("hidden", rev);
    document.getElementById("btn-reset-finale-elim").classList.toggle("hidden", pool.length <= 1);

    const row = document.getElementById("finale-teams-row");
    row.innerHTML = "";
    state.teams.forEach(function (t, idx) {
      const awarded = Boolean(fs.awardedTeams && fs.awardedTeams[idx]);
      const btn = document.createElement("button");
      btn.className = "team-buzz-btn" + (awarded ? " answering" : "");
      btn.style.setProperty("--team-col", t.color);
      btn.textContent = (awarded ? "✅ " : "+ ") + t.icon + " " + t.name + " (+" + f.points + ")";
      btn.addEventListener("click", function () {
        ENG.toggleFinaleAward(state, DATA, idx);
        if (state.finaleState.awardedTeams[idx]) {
          playStudioSound("correct", null, true);
          if (VFX) VFX.celebrate(t.color);
          saveState({ type: "vfx_celebrate", color: t.color });
        } else {
          saveState();
        }
        renderFinale();
      });
      row.appendChild(btn);
    });
  }

  function renderPodium() {
    const standings = ENG.getStandings(state);
    const winBanner = document.getElementById("podium-winner-banner");
    if (standings.length > 0) {
      const topScore = standings[0].score;
      const leaders = standings.filter(function (t) { return t.score === topScore; });
      winBanner.textContent = leaders.length === 1
        ? "🎉 ПОЗДРАВЛЯЕМ С ПОБЕДОЙ! 🏆 ЧЕМПИОН КИНОКВИЗА — КОМАНДА «" + leaders[0].name + "» (" + topScore + " БАЛЛОВ)!"
        : "🎉 ПОЗДРАВЛЯЕМ С ПОБЕДОЙ! 🏆 ЧЕМПИОНЫ КИНОКВИЗА — " + leaders.map(function (t) { return "«" + t.name + "»"; }).join(" И ") + " (" + topScore + " БАЛЛОВ)!";
    } else {
      winBanner.textContent = "";
    }
    const box = document.getElementById("podium-list");
    box.innerHTML = "";
    const medals = ["🥇 1 МЕСТО", "🥈 2 МЕСТО", "🥉 3 МЕСТО"];
    standings.forEach(function (t, i) {
      const row = document.createElement("div");
      row.className = "podium-row" + (i === 0 ? " rank-1" : "");
      const place = medals[i] || ("🎬 УЧАСТНИК #" + (i + 1));
      row.innerHTML =
        '<span>' + place + " — " + t.icon + " " + escapeHtml(t.name) + '</span>' +
        '<span>' + t.score + ' баллов</span>';
      box.appendChild(row);
    });
  }

  function renderAll() {
    document.body.setAttribute("data-slide", state.slide);
    renderTopbar();
    document.querySelectorAll(".slide").forEach(function (sec) {
      sec.classList.toggle("active", sec.id === "slide-" + state.slide);
    });
    if (state.slide === "podium") {
      if (VFX && typeof VFX.startFireworksShow === "function" && !VFX.isFireworksRunning()) {
        VFX.startFireworksShow();
      }
    } else if (VFX && typeof VFX.stopFireworksShow === "function" && VFX.isFireworksRunning()) {
      VFX.stopFireworksShow();
    }
    if (state.slide === "splash") renderSplash();
    if (state.slide === "rules") renderRules();
    if (state.slide === "teams") renderTeams();
    if (state.slide === "board") renderBoard();
    if (state.slide === "warmup") renderWarmup();
    if (state.slide === "finale") renderFinale();
    if (state.slide === "podium") renderPodium();
    renderQuestionModal();
  }
  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function ensureTimerInterval() {
    if (timerId) return;
    timerId = setInterval(function () {
      if (timerPaused || !state.activeQuestion || state.activeQuestion.revealed) return;
      if (state.activeQuestion.answeringTeamIdx !== null) return;
      timerLeft = Math.max(0, timerLeft - 1);
      updateTimerDom();
      if (timerLeft > 0 && timerLeft <= 5) playStudioSound("tick", timerLeft <= 3, true);
      if (timerLeft === 0) {
        playStudioSound("timeUp", null, true);
        stopTimer();
      }
      saveState();
    }, 1000);
  }

  function startTimer(seconds) {
    stopTimer();
    timerTotal = seconds;
    timerLeft = seconds;
    timerPaused = false;
    updateTimerDom();
    ensureTimerInterval();
  }

  function updateTimerDom() {
    const numEl = document.getElementById("modal-timer-num");
    const barEl = document.getElementById("modal-timer-bar");
    numEl.textContent = timerLeft + "с";
    numEl.classList.toggle("urgent", timerLeft <= 5);
    const pct = timerTotal > 0 ? Math.max(0, (timerLeft / timerTotal) * 100) : 0;
    barEl.style.width = pct + "%";
    document.getElementById("btn-timer-toggle").textContent = timerPaused ? "▶" : "⏸";
  }

  function startQuestion(cIdx, qIdx) {
    if (!ENG.openQuestion(state, DATA, cIdx, qIdx)) return;
    const pack = activePack();
    const q = pack.categories[cIdx].questions[qIdx];
    playStudioSound("openCard", Boolean(q.bonus), true);
    const dur = Number(state.customTimerSec) > 0 ? Number(state.customTimerSec) : (pack.timerSeconds || 25);
    startTimer(dur);
    saveState();
    renderQuestionModal();
  }

  function handleBuzz(teamIdx) {
    if (ENG.buzzTeam(state, teamIdx)) {
      const col = (state.teams[teamIdx] && state.teams[teamIdx].color) || "#fbbf24";
      if (VFX) VFX.buzzWave(col);
      playStudioSound("teamBuzz", teamIdx, false);
      saveState({ type: "buzz", teamIdx: teamIdx });
      renderQuestionModal();
    }
  }

  function renderQuestionModal() {
    const modal = document.getElementById("question-modal");
    const aq = state.activeQuestion;
    if (!aq) {
      modal.classList.add("hidden");
      return;
    }
    modal.classList.remove("hidden");
    const pack = activePack();
    const cat = pack.categories[aq.catIdx];
    const q = cat.questions[aq.qIdx];

    document.getElementById("modal-cat-title").textContent = cat.icon + " " + cat.title;
    document.getElementById("modal-pts-badge").textContent = q.points + " баллов";
    document.getElementById("modal-bonus-pill").classList.toggle("hidden", !q.bonus);
    document.getElementById("modal-question-text").textContent = q.q;
    if (MEDIA) MEDIA.renderMediaBox(document.getElementById("modal-media-box"), q, Boolean(aq.revealed), questionMediaKey(aq));

    const buzzZone = document.getElementById("modal-buzzer-zone");
    const statusEl = document.getElementById("modal-buzzer-status");
    const judgeEl = document.getElementById("modal-judge-actions");
    const btnsBox = document.getElementById("modal-team-buttons");
    const revealBox = document.getElementById("modal-answer-reveal");

    const secretBox = document.getElementById("host-secret-box");
    if (aq.revealed) {
      buzzZone.classList.add("hidden");
      revealBox.classList.remove("hidden");
      secretBox.classList.add("hidden");
      const winBanner = document.getElementById("modal-winner-banner");
      if (aq.winnerTeamIdx !== null && state.teams[aq.winnerTeamIdx]) {
        const wt = state.teams[aq.winnerTeamIdx];
        winBanner.textContent = "🎉 ВЕРНО! +" + (q.points + aq.bonusPoints) + " баллов получает «" + wt.name + "»!";
      } else {
        winBanner.textContent = "🎬 Вопрос разыгран — запоминаем правильный ответ!";
      }
      document.getElementById("modal-answer-text").textContent = q.a;
      document.getElementById("modal-fact-text").textContent = "💡 Кинофакт: " + q.fact;
      document.getElementById("btn-reveal-no-winner").classList.add("hidden");
      document.getElementById("btn-close-revealed").classList.remove("hidden");
      return;
    }

    buzzZone.classList.remove("hidden");
    revealBox.classList.add("hidden");
    if (state.hostPeekAnswer !== false) {
      secretBox.classList.remove("hidden");
      document.getElementById("host-secret-answer").textContent = "Ответ: " + q.a;
      document.getElementById("host-secret-fact").textContent = q.fact;
    } else {
      secretBox.classList.add("hidden");
    }
    document.getElementById("btn-reveal-no-winner").classList.remove("hidden");
    document.getElementById("btn-close-revealed").classList.add("hidden");

    if (aq.answeringTeamIdx !== null) {
      const at = state.teams[aq.answeringTeamIdx];
      statusEl.className = "buzzer-status active-buzz";
      statusEl.textContent = "🎤 ОТВЕЧАЕТ: " + at.icon + " «" + at.name + "»!";
      judgeEl.classList.remove("hidden");
    } else if (aq.allTeamsAttempted) {
      statusEl.className = "buzzer-status";
      statusEl.textContent = "Все команды попробовали ответить! Откройте правильный ответ:";
      judgeEl.classList.add("hidden");
    } else if (aq.attemptedTeams.length > 0) {
      statusEl.className = "buzzer-status";
      statusEl.textContent = state.signalMode === "buzzers"
        ? "🔄 ПЕРЕХОД ХОДА! Жмёт кнопку другая команда:"
        : "🔄 ПЕРЕХОД ХОДА! Выберите другую команду, которая отвечает:";
      judgeEl.classList.add("hidden");
    } else {
      statusEl.className = "buzzer-status";
      statusEl.textContent = state.signalMode === "buzzers"
        ? "🔔 Кто отвечает первым? Ждём сигнала кнопки (или выберите команду):"
        : "🎬 Кто отвечает? Выберите команду на экране (или клавиши 1–8):";
      judgeEl.classList.add("hidden");
    }

    btnsBox.innerHTML = "";
    state.teams.forEach(function (t, idx) {
      const btn = document.createElement("button");
      const tried = aq.attemptedTeams.includes(idx);
      const isAns = aq.answeringTeamIdx === idx;
      btn.className = "team-buzz-btn" + (isAns ? " answering" : "");
      btn.style.setProperty("--team-col", t.color);
      btn.disabled = tried || (aq.answeringTeamIdx !== null && !isAns);
      btn.textContent = t.icon + " " + t.name + " [" + formatKeyLabel(t) + "]";
      btn.addEventListener("click", function () { handleBuzz(idx); });
      btnsBox.appendChild(btn);
    });
  }
  function renderBuzzerModal() {
    const list = document.getElementById("buzzer-map-list");
    list.innerHTML = "";
    state.teams.forEach(function (t, idx) {
      const row = document.createElement("div");
      row.className = "buzzer-map-row";
      const isListen = listeningTeamIdx === idx;
      row.innerHTML =
        '<span><strong>' + t.icon + " " + escapeHtml(t.name) + '</strong> — сейчас: <code>' + formatKeyLabel(t) + '</code></span>' +
        '<div>' +
          '<button class="mini-btn" data-test-buzz="' + idx + '">🔊 Тест</button> ' +
          '<button class="mini-btn bind-btn' + (isListen ? " listening" : "") + '" data-bind-buzz="' + idx + '">' +
            (isListen ? "Нажмите кнопку..." : "🎛️ Назначить") +
          '</button>' +
        '</div>';
      list.appendChild(row);
    });
    list.querySelectorAll("[data-test-buzz]").forEach(function (b) {
      b.addEventListener("click", function () { SFX.teamBuzz(Number(b.getAttribute("data-test-buzz"))); });
    });
    list.querySelectorAll("[data-bind-buzz]").forEach(function (b) {
      b.addEventListener("click", function () {
        const idx = Number(b.getAttribute("data-bind-buzz"));
        listeningTeamIdx = listeningTeamIdx === idx ? null : idx;
        renderBuzzerModal();
      });
    });

    const qrApi = window.KinokvizQR;
    const lanSel = document.getElementById("buzzer-lan-select");
    const qrBox = document.getElementById("buzzer-qr-box");
    const urlEl = document.getElementById("buzzer-lan-url");
    function drawBuzzerQr(url) {
      if (urlEl) urlEl.textContent = url || "Откройте по http://127.0.0.1:8765 для локальной сети";
      if (qrBox && qrApi && url && /^https?:\/\//i.test(url)) {
        qrBox.innerHTML = qrApi.renderSvg(url, 168);
      }
    }
    loadNetworkAdapters(function (adapters, activeUrl) {
      if (!lanSel) return;
      fillLanSelect(lanSel, adapters, activeUrl, function (chosenAdapter) {
        drawBuzzerQr(chosenAdapter.url);
      });
      drawBuzzerQr(activeUrl);
    });
  }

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

  let cachedAdapters = null;
  function loadNetworkAdapters(cb) {
    if (typeof fetch !== "function" || !/^https?:$/i.test(location.protocol)) {
      return cb([], "");
    }
    if (cachedAdapters && cachedAdapters.length) {
      const validSaved = state.qrBaseUrl && !isLoopbackUrl(state.qrBaseUrl) && hasMatchingPort(state.qrBaseUrl)
        && cachedAdapters.some(function (a) { return a.url === state.qrBaseUrl; });
      const active = validSaved ? state.qrBaseUrl : cachedAdapters[0].url;
      if (state.qrBaseUrl !== active) {
        state.qrBaseUrl = active;
        saveState();
      }
      return cb(cachedAdapters, active);
    }
    fetch("/api/network", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (net) {
        const rawList = (net && Array.isArray(net.adapters) && net.adapters.length)
          ? net.adapters
          : ((net && net.buzzerUrls && net.buzzerUrls.length)
            ? net.buzzerUrls.map(function (u, i) { return { name: "Сеть " + (i + 1), ip: (net.ips && net.ips[i]) || "", url: u }; })
            : []);
        const adapters = rawList.filter(function (a) { return a && a.url && !isLoopbackUrl(a.url); });
        if (adapters.length) cachedAdapters = adapters;
        const validSaved = state.qrBaseUrl && !isLoopbackUrl(state.qrBaseUrl) && hasMatchingPort(state.qrBaseUrl)
          && adapters.some(function (a) { return a.url === state.qrBaseUrl; });
        const active = validSaved ? state.qrBaseUrl : (adapters[0] ? adapters[0].url : "");
        if (state.qrBaseUrl !== active) {
          state.qrBaseUrl = active;
          saveState();
        }
        cb(adapters, active);
      })
      .catch(function () {
        cb([], "");
      });
  }

  function fillLanSelect(sel, adapters, activeUrl, onPick) {
    if (!sel) return;
    sel.innerHTML = "";
    adapters.forEach(function (a) {
      const opt = document.createElement("option");
      opt.value = a.url;
      opt.textContent = (a.name ? a.name + " • " : "") + (a.ip || a.url.replace(/^https?:\/\//, ""));
      if (a.url === activeUrl) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.onchange = function () {
      const chosen = adapters.find(function (a) { return a.url === sel.value; }) || { ip: "", url: sel.value };
      state.qrBaseUrl = chosen.url;
      if (chosen.ip && typeof fetch === "function" && /^https?:$/i.test(location.protocol)) {
        fetch("/api/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ preferredBuzzerIp: chosen.ip })
        }).catch(function () {});
      }
      saveState();
      renderSplashTeamQrs();
      if (onPick) onPick(chosen);
    };
  }

  function renderSplashTeamQrs() {
    renderTeams();
  }

  function renderTeams() {
    const n = state.teams.length || 1;
    let curIdx = Number(state.setupTeamIdx) || 0;
    if (curIdx < 0 || curIdx >= n) {
      curIdx = 0;
      state.setupTeamIdx = 0;
    }
    const t = state.teams[curIdx];
    const bTeams = (SYNC && typeof SYNC.getBuzzerTeams === "function") ? SYNC.getBuzzerTeams() : {};

    const badge = document.getElementById("team-step-badge");
    if (badge) badge.textContent = "ШАГ 3 • ЗНАКОМСТВО И QR ДЛЯ КОМАНДЫ " + (curIdx + 1) + " ИЗ " + n;

    const tabs = document.getElementById("team-step-tabs");
    if (tabs) {
      tabs.innerHTML = "";
      state.teams.forEach(function (tm, i) {
        const cnt = Number(bTeams[String(i)] || 0);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "team-step-tab" + (i === curIdx ? " active" : "");
        btn.style.setProperty("--team-col", tm.color);
        btn.textContent = (i + 1) + ". " + tm.icon + " " + tm.name + (cnt > 0 ? " (📱" + cnt + ")" : "");
        btn.addEventListener("click", function () {
          state.setupTeamIdx = i;
          state.showQrOverlay = false;
          saveState();
          renderTeams();
        });
        tabs.appendChild(btn);
      });
    }

    const iconEl = document.getElementById("team-single-icon");
    const nameInp = document.getElementById("team-single-name-input");
    const stEl = document.getElementById("team-phone-status");
    if (iconEl && t) iconEl.textContent = t.icon;
    if (nameInp && t) {
      if (document.activeElement !== nameInp || nameInp.getAttribute("data-team-idx") !== String(curIdx)) {
        nameInp.value = t.name;
        nameInp.setAttribute("data-team-idx", String(curIdx));
      }
      nameInp.oninput = function () {
        ENG.renameTeam(state, curIdx, nameInp.value);
        saveState();
        updateSplashQrTitles();
      };
    }
    if (stEl) {
      const phonesHere = Number(bTeams[String(curIdx)] || 0);
      stEl.textContent = phonesHere > 0
        ? "🟢 Подключено с телефона: " + phonesHere + " уст. — можно переходить дальше!"
        : "⏳ Отсканируйте QR на Проекторе — кнопка подключится автоматически";
      stEl.classList.toggle("connected", phonesHere > 0);
    }

    const prevBtn = document.getElementById("btn-team-prev");
    const nextBtn = document.getElementById("btn-team-next");
    if (prevBtn) prevBtn.disabled = curIdx <= 0;
    if (nextBtn) nextBtn.classList.toggle("hidden", curIdx >= n - 1);

    const qBtn = document.getElementById("btn-toggle-proj-qr");
    if (qBtn) {
      qBtn.textContent = state.showQrOverlay ? "✕ Скрыть общие QR" : "📺 Все QR разом";
      qBtn.classList.toggle("active", Boolean(state.showQrOverlay));
    }

    const inputsRow = document.getElementById("team-inputs-row");
    if (inputsRow) {
      inputsRow.innerHTML = "";
      state.teams.forEach(function (tm, idx) {
        const chip = document.createElement("div");
        chip.className = "team-input-chip";
        chip.style.borderLeftColor = tm.color;
        const iconSpan = document.createElement("span");
        iconSpan.textContent = tm.icon;
        const inp = document.createElement("input");
        inp.type = "text";
        inp.value = tm.name;
        inp.maxLength = 26;
        inp.setAttribute("aria-label", "Название команды " + (idx + 1));
        inp.addEventListener("input", function () {
          ENG.renameTeam(state, idx, inp.value);
          if (idx === curIdx && nameInp) nameInp.value = inp.value;
          saveState();
          updateSplashQrTitles();
        });
        const tag = document.createElement("span");
        tag.className = "hotkey-tag";
        tag.textContent = formatKeyLabel(tm);
        chip.append(iconSpan, inp, tag);
        inputsRow.appendChild(chip);
      });
    }

    const sel = document.getElementById("splash-lan-select");
    const qrBox = document.getElementById("team-single-qr-svg");
    const qrLink = document.getElementById("team-single-qr-link");
    loadNetworkAdapters(function (adapters, activeUrl) {
      fillLanSelect(sel, adapters, activeUrl);
      if (!activeUrl || isLoopbackUrl(activeUrl)) {
        if (qrBox) {
          qrBox.innerHTML = '<div style="padding:12px;color:#fca5a5;font-size:0.84rem;text-align:center;">⚠️ Не найдена Wi-Fi / LAN сеть для телефона (или запущен старый сервер). Закройте все окна и запустите КИНОКВИЗ.exe заново.</div>';
        }
        if (qrLink) {
          qrLink.removeAttribute("href");
          qrLink.textContent = "Нет доступной Wi-Fi сети";
        }
        return;
      }
      const teamUrl = activeUrl + (activeUrl.includes("?") ? "&" : "?") + "team=" + curIdx;
      if (qrBox && window.KinokvizQR && /^https?:\/\//i.test(teamUrl)) {
        qrBox.innerHTML = window.KinokvizQR.renderSvg(teamUrl, 176);
      }
      if (qrLink) {
        qrLink.href = teamUrl;
        qrLink.textContent = teamUrl.replace(/^https?:\/\//, "") + " (тест)";
      }
    });
  }

  function updateTeamsPhoneIndicators() {
    const curIdx = Number(state.setupTeamIdx) || 0;
    const bTeams = (SYNC && typeof SYNC.getBuzzerTeams === "function") ? SYNC.getBuzzerTeams() : {};
    const stEl = document.getElementById("team-phone-status");
    if (stEl) {
      const phonesHere = Number(bTeams[String(curIdx)] || 0);
      stEl.textContent = phonesHere > 0
        ? "🟢 Подключено с телефона: " + phonesHere + " уст. — можно переходить дальше!"
        : "⏳ Отсканируйте QR на Проекторе — кнопка подключится автоматически";
      stEl.classList.toggle("connected", phonesHere > 0);
    }
    updateSplashQrTitles();
  }

  function updateSplashQrTitles() {
    const curIdx = Number(state.setupTeamIdx) || 0;
    const tabs = document.querySelectorAll("#team-step-tabs .team-step-tab");
    const bTeams = (SYNC && typeof SYNC.getBuzzerTeams === "function") ? SYNC.getBuzzerTeams() : {};
    tabs.forEach(function (tab, i) {
      const tm = state.teams[i];
      if (!tm) return;
      const cnt = Number(bTeams[String(i)] || 0);
      tab.textContent = (i + 1) + ". " + tm.icon + " " + tm.name + (cnt > 0 ? " (📱" + cnt + ")" : "");
    });
    const inputs = document.querySelectorAll("#team-inputs-row input");
    if (inputs[curIdx] && document.activeElement !== inputs[curIdx] && state.teams[curIdx]) {
      inputs[curIdx].value = state.teams[curIdx].name;
    }
  }

  function pollGamepads() {
    if (navigator.getGamepads) {
      const pads = navigator.getGamepads() || [];
      for (let p = 0; p < pads.length; p++) {
        const pad = pads[p];
        if (!pad) continue;
        for (let b = 0; b < pad.buttons.length; b++) {
          const gpKey = (p + 1) + ":" + (b + 1);
          const pressed = Boolean(pad.buttons[b] && pad.buttons[b].pressed);
          const wasPressed = Boolean(prevGamepadButtons[gpKey]);
          if (pressed && !wasPressed) {
            onGamepadTrigger(gpKey);
          }
          prevGamepadButtons[gpKey] = pressed;
        }
      }
    }
    requestAnimationFrame(pollGamepads);
  }

  function assignTeamGamepad(teamIdx, gpKey) {
    state.teams.forEach(function (t, i) {
      if (i !== teamIdx && t.gamepadId === gpKey) t.gamepadId = null;
    });
    state.teams[teamIdx].gamepadId = gpKey;
    state.teams[teamIdx].hotkey = null;
  }

  function assignTeamHotkey(teamIdx, code) {
    state.teams.forEach(function (t, i) {
      if (i !== teamIdx && t.hotkey === code) t.hotkey = null;
    });
    state.teams[teamIdx].hotkey = code;
    state.teams[teamIdx].gamepadId = null;
  }

  function onGamepadTrigger(gpKey) {
    if (listeningTeamIdx !== null && state.teams[listeningTeamIdx]) {
      assignTeamGamepad(listeningTeamIdx, gpKey);
      SFX.teamBuzz(listeningTeamIdx);
      listeningTeamIdx = null;
      saveState();
      renderBuzzerModal();
      renderAll();
      return;
    }
    const buzzModalOpen = !document.getElementById("buzzers-modal").classList.contains("hidden");
    if (buzzModalOpen) return;
    if (state.activeQuestion && !state.activeQuestion.revealed) {
      const idx = state.teams.findIndex(function (t) { return t.gamepadId === gpKey; });
      if (idx !== -1) handleBuzz(idx);
    }
  }

  function runClapperStart() {
    if (clapperBusy) {
      goToSlide("board");
      return;
    }
    clapperBusy = true;
    const topEl = document.getElementById("clapper-top");
    const cdEl = document.getElementById("clapper-countdown");
    topEl.classList.add("snapped");
    playStudioSound("clapper", null, false);
    if (SYNC) SYNC.sendEvent({ type: "clapper_anim" });
    const steps = ["3...", "2...", "1...", "🎬 МОТОР!"];
    let i = 0;
    const iv = setInterval(function () {
      if (i < steps.length) {
        cdEl.textContent = steps[i];
        playStudioSound("countdownBeep", i === steps.length - 1, false);
        i++;
      } else {
        clearInterval(iv);
        topEl.classList.remove("snapped");
        cdEl.textContent = "КАМЕРА! МОТОР!";
        clapperBusy = false;
        goToSlide("board");
      }
    }, 520);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function bindEvents() {
    document.getElementById("btn-toggle-proj-qr").addEventListener("click", function () {
      state.showQrOverlay = !state.showQrOverlay;
      saveState();
      renderTeams();
    });

    document.getElementById("btn-team-prev").addEventListener("click", function () {
      state.setupTeamIdx = Math.max(0, (Number(state.setupTeamIdx) || 0) - 1);
      state.showQrOverlay = false;
      saveState();
      renderTeams();
    });
    document.getElementById("btn-team-next").addEventListener("click", function () {
      state.setupTeamIdx = Math.min(state.teams.length - 1, (Number(state.setupTeamIdx) || 0) + 1);
      state.showQrOverlay = false;
      saveState();
      renderTeams();
    });

    document.getElementById("btn-go-splash").addEventListener("click", function () { goToSlide("splash"); });
    document.getElementById("btn-splash-next").addEventListener("click", function () {
      state.showQrOverlay = false;
      goToSlide("rules");
    });
    document.getElementById("btn-rules-start-board").addEventListener("click", function () {
      state.showQrOverlay = false;
      playStudioSound("clapper", null, true);
      goToSlide("board");
    });

    const posterOverlay = document.getElementById("operator-poster-overlay");
    document.getElementById("btn-show-poster-overlay").addEventListener("click", function () {
      renderSplash();
      posterOverlay.classList.remove("hidden");
    });
    document.getElementById("btn-close-poster-overlay").addEventListener("click", function (ev) {
      ev.stopPropagation();
      posterOverlay.classList.add("hidden");
    });
    posterOverlay.addEventListener("click", function () {
      posterOverlay.classList.add("hidden");
    });

    document.getElementById("btn-podium-fireworks").addEventListener("click", function () {
      if (VFX) VFX.podiumShow();
      playStudioSound("fanfare", null, true);
      if (SYNC) SYNC.sendEvent({ type: "fireworks_volley" });
    });

    document.querySelectorAll("[data-goto]").forEach(function (el) {
      el.addEventListener("click", function () { goToSlide(el.getAttribute("data-goto")); });
    });

    document.querySelectorAll(".theme-card[data-theme-pick]").forEach(function (card) {
      card.addEventListener("click", function () {
        ENG.setTheme(state, card.getAttribute("data-theme-pick"));
        saveState();
        renderAll();
      });
    });

    document.getElementById("btn-cycle-theme").addEventListener("click", function () {
      const order = ["calm", "studio", "neon", "noir"];
      const next = order[(order.indexOf(state.theme) + 1) % order.length];
      ENG.setTheme(state, next);
      saveState();
      renderAll();
    });

    document.getElementById("signal-mode-select").addEventListener("change", function (ev) {
      ENG.setSignalMode(state, ev.target.value);
      saveState();
      renderAll();
    });

    document.querySelectorAll(".mode-chip[data-signal-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        ENG.setSignalMode(state, btn.getAttribute("data-signal-mode"));
        saveState();
        renderAll();
      });
    });

    document.getElementById("penalty-mode-select").addEventListener("change", function (ev) {
      state.penaltyMode = ev.target.value;
      saveState();
    });

    document.querySelectorAll(".mode-chip[data-order-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.answerOrderMode = btn.getAttribute("data-order-mode");
        saveState();
        renderRules();
      });
    });

    document.getElementById("clapper-widget").addEventListener("click", runClapperStart);
    document.getElementById("btn-start-clapper").addEventListener("click", runClapperStart);

    document.getElementById("btn-accept-warmup").addEventListener("click", function () { goToSlide("warmup"); });
    document.getElementById("btn-dismiss-warmup").addEventListener("click", function () {
      state.warmupSuggested = false;
      state.warmupShownAuto = true;
      saveState();
      renderAll();
    });

    document.getElementById("btn-warmup-prev").addEventListener("click", function () {
      state.warmupStepIdx--;
      saveState();
      renderWarmup();
    });
    document.getElementById("btn-warmup-next").addEventListener("click", function () {
      state.warmupStepIdx++;
      saveState();
      renderWarmup();
    });

    document.getElementById("btn-reveal-finale").addEventListener("click", function () {
      state.finaleState.revealed = true;
      playStudioSound("openCard", true, true);
      saveState();
      renderFinale();
    });

    document.getElementById("btn-skip-finale-elim").addEventListener("click", function () {
      ENG.skipFinaleElimination(state, DATA, 0);
      playStudioSound("openCard", true, true);
      saveState();
      renderFinale();
    });

    document.getElementById("btn-reset-finale-elim").addEventListener("click", function () {
      ENG.resetFinaleElimination(state);
      saveState();
      renderFinale();
    });

    let draftCustomTopics = [];
    function openCustomTopicsModal() {
      const base = Array.isArray(state.customTopics) && state.customTopics.length
        ? state.customTopics
        : DATA.packs[state.packId].categories.map(function (_, idx) { return { packId: state.packId, catIdx: idx }; });
      draftCustomTopics = base.map(function (x) { return { packId: x.packId, catIdx: x.catIdx }; });
      renderCustomTopicsGrid();
      document.getElementById("custom-topics-modal").classList.remove("hidden");
    }
    function renderCustomTopicsGrid() {
      const grid = document.getElementById("custom-topics-grid");
      grid.innerHTML = "";
      ["6+", "12+", "21+", "35+"].forEach(function (pid) {
        const p = DATA.packs[pid];
        if (!p) return;
        p.categories.forEach(function (c, ci) {
          const isPicked = draftCustomTopics.some(function (x) { return x.packId === pid && x.catIdx === ci; });
          const item = document.createElement("label");
          item.className = "custom-topic-item" + (isPicked ? " checked" : "");
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = isPicked;
          cb.addEventListener("change", function () {
            if (cb.checked) {
              if (draftCustomTopics.length >= 6) {
                cb.checked = false;
                alert("Максимум 6 тем за одну игру — сначала снимите галочку с лишней темы!");
                return;
              }
              draftCustomTopics.push({ packId: pid, catIdx: ci });
            } else {
              draftCustomTopics = draftCustomTopics.filter(function (x) { return !(x.packId === pid && x.catIdx === ci); });
            }
            item.classList.toggle("checked", cb.checked);
            document.getElementById("custom-topics-count").textContent = String(draftCustomTopics.length);
          });
          const sp = document.createElement("span");
          sp.textContent = "[" + pid + "] " + c.icon + " " + c.title;
          item.append(cb, sp);
          grid.appendChild(item);
        });
      });
      document.getElementById("custom-topics-count").textContent = String(draftCustomTopics.length);
    }
    document.getElementById("btn-open-custom-topics").addEventListener("click", openCustomTopicsModal);
    document.getElementById("btn-close-custom-topics").addEventListener("click", function () {
      document.getElementById("custom-topics-modal").classList.add("hidden");
    });
    document.getElementById("btn-reset-custom-topics").addEventListener("click", function () {
      ENG.setCustomTopics(state, DATA, null);
      document.getElementById("custom-topics-modal").classList.add("hidden");
      saveState();
      renderAll();
    });
    document.getElementById("btn-apply-custom-topics").addEventListener("click", function () {
      if (!draftCustomTopics.length) {
        alert("Выберите хотя бы 1 тему!");
        return;
      }
      ENG.setCustomTopics(state, DATA, draftCustomTopics);
      document.getElementById("custom-topics-modal").classList.add("hidden");
      saveState();
      renderAll();
    });

    document.getElementById("btn-new-game-podium").addEventListener("click", function () {
      if (confirm("Начать новую игру и вернуться на стартовый экран?")) {
        ENG.selectPack(state, DATA, state.packId);
        goToSlide("splash");
      }
    });

    document.getElementById("btn-toggle-sound").addEventListener("click", function () {
      state.soundEnabled = !state.soundEnabled;
      saveState();
      renderTopbar();
    });

    document.getElementById("btn-fullscreen").addEventListener("click", function () {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(function () {});
      } else {
        document.exitFullscreen().catch(function () {});
      }
    });

    document.getElementById("btn-reset-game").addEventListener("click", function () {
      if (confirm("Сбросить текущую игру и очистить все баллы?")) {
        stopTimer();
        ENG.selectPack(state, DATA, state.packId);
        goToSlide("splash");
      }
    });

    document.getElementById("btn-timer-toggle").addEventListener("click", function () {
      timerPaused = !timerPaused;
      updateTimerDom();
    });

    document.getElementById("btn-modal-cancel").addEventListener("click", function () {
      stopTimer();
      if (state.activeQuestion && !state.activeQuestion.revealed) {
        ENG.cancelQuestion(state);
      } else {
        ENG.closeQuestion(state);
      }
      saveState();
      renderAll();
    });

    document.getElementById("btn-judge-unbuzz").addEventListener("click", function () {
      if (ENG.unbuzzTeam(state)) {
        if (timerLeft > 0) ensureTimerInterval();
        saveState();
        renderQuestionModal();
      }
    });

    document.getElementById("btn-judge-yes").addEventListener("click", function () {
      stopTimer();
      const res = ENG.judgeAnswer(state, DATA, true);
      const winCol = (res && state.teams[res.teamIdx] && state.teams[res.teamIdx].color) || "#fbbf24";
      playStudioSound("correct", null, true);
      if (VFX) VFX.celebrate(winCol);
      saveState({ type: "vfx_celebrate", color: winCol });
      renderAll();
    });

    document.getElementById("btn-judge-no").addEventListener("click", function () {
      const res = ENG.judgeAnswer(state, DATA, false);
      playStudioSound("wrongRebound", null, true);
      if (res && !res.allTeamsAttempted) {
        if (timerLeft < 10) {
          timerLeft = 10;
          if (timerTotal < 10) timerTotal = 10;
          updateTimerDom();
        }
        timerPaused = false;
        ensureTimerInterval();
      }
      saveState();
      renderAll();
    });

    document.getElementById("btn-reveal-no-winner").addEventListener("click", function () {
      stopTimer();
      ENG.revealWithoutWinner(state, DATA);
      saveState();
      renderAll();
    });

    document.getElementById("btn-close-revealed").addEventListener("click", function () {
      stopTimer();
      ENG.closeQuestion(state);
      saveState();
      renderAll();
    });

    document.getElementById("btn-open-buzzers").addEventListener("click", function () {
      listeningTeamIdx = null;
      document.getElementById("buzzers-modal").classList.remove("hidden");
      renderBuzzerModal();
    });
    const closeBuzzModal = function () {
      listeningTeamIdx = null;
      document.getElementById("buzzers-modal").classList.add("hidden");
      renderAll();
    };
    document.getElementById("btn-close-buzzers").addEventListener("click", closeBuzzModal);
    document.getElementById("btn-done-buzzers").addEventListener("click", closeBuzzModal);
    document.getElementById("btn-reset-hotkeys").addEventListener("click", function () {
      state.teams.forEach(function (t, i) {
        t.hotkey = "Digit" + (i + 1);
        t.gamepadId = null;
      });
      listeningTeamIdx = null;
      saveState();
      renderBuzzerModal();
    });

    window.addEventListener("keydown", function (ev) {
      if (ev.repeat) return;
      const posterOpen = !document.getElementById("operator-poster-overlay").classList.contains("hidden");
      if (posterOpen && ev.code === "Escape") {
        ev.preventDefault();
        document.getElementById("operator-poster-overlay").classList.add("hidden");
        return;
      }
      if (ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "SELECT")) return;

      const buzzModalOpen = !document.getElementById("buzzers-modal").classList.contains("hidden");
      if (listeningTeamIdx !== null && state.teams[listeningTeamIdx]) {
        ev.preventDefault();
        if (!RESERVED_JUDGE_KEYS.includes(ev.code)) {
          assignTeamHotkey(listeningTeamIdx, ev.code);
          SFX.teamBuzz(listeningTeamIdx);
        }
        listeningTeamIdx = null;
        saveState();
        renderBuzzerModal();
        renderAll();
        return;
      }
      if (buzzModalOpen) {
        if (ev.code === "Escape") {
          ev.preventDefault();
          closeBuzzModal();
        }
        return;
      }

      const aq = state.activeQuestion;
      if (!aq) return;

      if (aq.revealed) {
        if (ev.code === "Enter" || ev.code === "NumpadEnter" || ev.code === "Space" || ev.code === "Escape") {
          ev.preventDefault();
          document.getElementById("btn-close-revealed").click();
        }
        return;
      }

      if (aq.answeringTeamIdx !== null) {
        if (ev.code === "Enter" || ev.code === "NumpadEnter") {
          ev.preventDefault();
          document.getElementById("btn-judge-yes").click();
        } else if (ev.code === "Backspace") {
          ev.preventDefault();
          document.getElementById("btn-judge-no").click();
        } else if (ev.code === "Escape") {
          ev.preventDefault();
          document.getElementById("btn-judge-unbuzz").click();
        } else if (ev.code === "KeyY" && !state.teams.some(function (t) { return t.hotkey === "KeyY"; })) {
          ev.preventDefault();
          document.getElementById("btn-judge-yes").click();
        } else if (ev.code === "KeyN" && !state.teams.some(function (t) { return t.hotkey === "KeyN"; })) {
          ev.preventDefault();
          document.getElementById("btn-judge-no").click();
        }
        return;
      }

      const numpadMatch = ev.code.match(/^Numpad([1-8])$/);
      const matchIdx = state.teams.findIndex(function (t, idx) {
        if (t.gamepadId) return false;
        return t.hotkey === ev.code || (numpadMatch && t.hotkey === "Digit" + (idx + 1) && Number(numpadMatch[1]) === idx + 1);
      });
      if (matchIdx !== -1) {
        ev.preventDefault();
        handleBuzz(matchIdx);
      }
    });
  }

  function applyQueryOverrides() {
    try {
      const raw = (window.location.search || "").replace(/^\?/, "") || (window.location.hash || "").replace(/^#/, "");
      const sp = new URLSearchParams(raw);
      if (sp.get("pack") && DATA.packs[sp.get("pack")]) ENG.selectPack(state, DATA, sp.get("pack"));
      if (sp.get("theme")) ENG.setTheme(state, sp.get("theme"));
      if (sp.get("signal")) ENG.setSignalMode(state, sp.get("signal"));
      if (sp.get("teams")) ENG.setTeamCount(state, Number(sp.get("teams")));
      if (sp.get("slide") && VALID_SLIDES.includes(sp.get("slide"))) state.slide = sp.get("slide");
      if (sp.get("open")) {
        const parts = sp.get("open").split(":");
        ENG.openQuestion(state, DATA, Number(parts[0]) || 0, Number(parts[1]) || 0);
      }
    } catch (_) {}
  }

  function apiCall(url, method, body) {
    if (!SYNC || !SYNC.isHttp || typeof fetch !== "function") {
      return Promise.reject(new Error("Локальный сервер не запущен (запустите КИНОКВИЗ.exe)"));
    }
    return fetch(url, {
      method: method || "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) { return r.json(); });
  }

  function formatStudioLog(obj) {
    return typeof obj === "string" ? obj : JSON.stringify(obj, null, 2);
  }

  function launchScreens(mode) {
    const layout = document.getElementById("single-monitor-layout-select").value || "split";
    saveState();
    if (SYNC && SYNC.isHttp) {
      apiCall("/api/screens/launch", "POST", { mode: mode || "projector", layout: layout })
        .then(function () { setTimeout(refreshStudioStatus, 600); })
        .catch(function () { openProjectorPopupFallback(); });
    } else {
      openProjectorPopupFallback();
    }
  }

  function openProjectorPopupFallback() {
    const w = Math.max(960, Math.floor((window.screen.availWidth || 1280) * 0.75));
    const h = Math.max(640, Math.floor((window.screen.availHeight || 800) * 0.8));
    projectorWindowRef = window.open("projector.html", "kinokviz_projector", "width=" + w + ",height=" + h + ",left=80,top=40");
    updateScreen2Badge();
  }

  function syncStudioFormFromState() {
    document.getElementById("host-peek-select").value = state.hostPeekAnswer === false ? "off" : "on";
    document.getElementById("vfx-enabled-select").value = state.vfxEnabled === false ? "off" : "on";
    document.getElementById("custom-timer-select").value = String(Number(state.customTimerSec) || 0);
    const pct = Math.round((typeof state.soundVolume === "number" ? state.soundVolume : 0.85) * 100);
    document.getElementById("sound-volume-range").value = String(pct);
    document.getElementById("volume-pct-label").textContent = pct + "%";
    document.getElementById("ambience-enabled-select").value = state.ambienceEnabled ? "on" : "off";
    document.getElementById("audio-target-select").value = state.audioTarget || "operator";
  }

  function refreshStudioStatus() {
    syncStudioFormFromState();
    const infoEl = document.getElementById("studio-server-info");
    const dispBox = document.getElementById("studio-displays-list");
    if (!SYNC || !SYNC.isHttp) {
      infoEl.textContent = "Режим офлайн-файла (file://). Для автоподъёма 2 экранов, GitHub-обновлений и Доктора запустите КИНОКВИЗ.exe.";
      dispBox.innerHTML = '<div class="display-chip">🖥️ Основной экран браузера</div>';
      return;
    }
    apiCall("/api/screens").then(function (d) {
      if (!d || !d.ok) return;
      infoEl.textContent = "✅ Локальный сервер активен: " + (d.url || location.origin) + " • Окон проектора в эфире: " + (d.projectorCount || 0);
      const list = d.displays || [];
      const activeDev = d.projectorDisplay || (list.length > 1 ? list[1].deviceName : "");
      dispBox.innerHTML = "";
      list.forEach(function (scr, i) {
        const chip = document.createElement("div");
        const isActiveProj = Boolean(activeDev && scr.deviceName && String(scr.deviceName).toLowerCase() === String(activeDev).toLowerCase());
        chip.className = "display-chip" + (isActiveProj ? " display-chip-active" : "");
        const b = scr.bounds || {};
        const isPortrait = (Number(b.width) || 0) < (Number(b.height) || 0);
        const titleSpan = document.createElement("span");
        titleSpan.textContent = (scr.primary ? "💻 Экран 1 (Пульт): " : "📽️ Монитор " + (i + 1) + ": ") +
          (b.width || 1920) + "×" + (b.height || 1080) + (isPortrait ? " (верт.)" : "") + " [" + (b.x || 0) + "," + (b.y || 0) + "]";
        chip.appendChild(titleSpan);
        if (isActiveProj) {
          const badge = document.createElement("span");
          badge.className = "display-active-badge";
          badge.textContent = "✅ Активный проектор";
          chip.appendChild(badge);
        }
        const pickBtn = document.createElement("button");
        pickBtn.type = "button";
        pickBtn.className = "display-pick-btn";
        pickBtn.textContent = isActiveProj ? "📽️ Открыть здесь" : "Назначить Экраном 2 (Проектор)";
        pickBtn.addEventListener("click", function () {
          const layout = document.getElementById("single-monitor-layout-select").value || "split";
          saveState();
          apiCall("/api/screens/launch", "POST", {
            mode: "projector",
            layout: layout,
            projectorDisplay: scr.deviceName
          }).then(function () { setTimeout(refreshStudioStatus, 600); }).catch(function () {});
        });
        chip.appendChild(pickBtn);
        dispBox.appendChild(chip);
      });
    }).catch(function (e) {
      infoEl.textContent = "Сервер недоступен: " + e.message;
    });
    apiCall("/api/settings").then(function (d) {
      if (!d || !d.ok) return;
      if (d.version) document.getElementById("update-version-badge").textContent = "Текущая версия: v" + d.version;
      if (d.settings) {
        document.getElementById("github-repo-input").value = d.settings.repo || "Akir0us/kinokviz-studio";
        if (d.settings.branch) document.getElementById("github-branch-input").value = d.settings.branch;
        if (d.settings.singleMonitorLayout) document.getElementById("single-monitor-layout-select").value = d.settings.singleMonitorLayout;
      }
    }).catch(function () {});
  }

  function bindStudioEvents() {
    const menuModal = document.getElementById("studio-menu-modal");
    document.getElementById("btn-open-studio-menu").addEventListener("click", function () {
      menuModal.classList.remove("hidden");
      refreshStudioStatus();
    });
    document.getElementById("btn-close-studio-menu").addEventListener("click", function () {
      menuModal.classList.add("hidden");
    });
    document.querySelectorAll(".studio-tab-btn[data-studio-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const tab = btn.getAttribute("data-studio-tab");
        document.querySelectorAll(".studio-tab-btn").forEach(function (b) { b.classList.toggle("active", b === btn); });
        ["screens", "av", "update", "doctor"].forEach(function (id) {
          document.getElementById("studio-pane-" + id).classList.toggle("active", id === tab);
        });
      });
    });

    document.getElementById("btn-screen2-status").addEventListener("click", function () { launchScreens("projector"); });
    document.getElementById("btn-launch-dual").addEventListener("click", function () { launchScreens("dual"); });
    document.getElementById("btn-launch-proj-only").addEventListener("click", function () { launchScreens("projector"); });
    document.getElementById("btn-refresh-displays").addEventListener("click", refreshStudioStatus);

    document.getElementById("btn-toggle-curtain").addEventListener("click", function () {
      state.curtainActive = !state.curtainActive;
      saveState();
      renderTopbar();
    });
    document.getElementById("btn-toggle-host-peek").addEventListener("click", function () {
      state.hostPeekAnswer = false;
      saveState();
      renderQuestionModal();
      syncStudioFormFromState();
    });

    document.getElementById("studio-soundboard").querySelectorAll("[data-jingle]").forEach(function (btn) {
      btn.addEventListener("click", function () { playStudioSound(btn.getAttribute("data-jingle"), null, true); });
    });
    document.getElementById("btn-dock-fireworks").addEventListener("click", function () {
      if (VFX) VFX.podiumShow();
      playStudioSound("fanfare", null, true);
      if (SYNC) SYNC.sendEvent({ type: "fireworks_volley" });
    });

    document.getElementById("single-monitor-layout-select").addEventListener("change", function (ev) {
      apiCall("/api/settings", "POST", { singleMonitorLayout: ev.target.value }).catch(function () {});
    });
    document.getElementById("host-peek-select").addEventListener("change", function (ev) {
      state.hostPeekAnswer = ev.target.value !== "off";
      saveState(); renderQuestionModal();
    });
    document.getElementById("vfx-enabled-select").addEventListener("change", function (ev) {
      state.vfxEnabled = ev.target.value !== "off";
      saveState(); renderTopbar();
    });
    document.getElementById("custom-timer-select").addEventListener("change", function (ev) {
      state.customTimerSec = Number(ev.target.value) || 0;
      saveState();
    });
    document.getElementById("sound-volume-range").addEventListener("input", function (ev) {
      const pct = Math.max(0, Math.min(100, Number(ev.target.value) || 0));
      state.soundVolume = pct / 100;
      document.getElementById("volume-pct-label").textContent = pct + "%";
      saveState(); renderTopbar();
    });
    document.getElementById("ambience-enabled-select").addEventListener("change", function (ev) {
      state.ambienceEnabled = ev.target.value === "on";
      saveState(); renderTopbar();
    });
    document.getElementById("audio-target-select").addEventListener("change", function (ev) {
      state.audioTarget = ev.target.value || "operator";
      saveState(); renderTopbar();
    });

    const updLog = function (v) { document.getElementById("update-log-box").textContent = formatStudioLog(v); };
    const saveRepoCfg = function () {
      return apiCall("/api/settings", "POST", {
        repo: document.getElementById("github-repo-input").value.trim(),
        branch: document.getElementById("github-branch-input").value.trim() || "main"
      });
    };
    document.getElementById("btn-save-repo").addEventListener("click", function () { saveRepoCfg().then(updLog).catch(function (e) { updLog(e.message); }); });
    document.getElementById("btn-check-update").addEventListener("click", function () {
      saveRepoCfg().then(function () { return apiCall("/api/update/check", "POST", { repo: document.getElementById("github-repo-input").value.trim(), branch: document.getElementById("github-branch-input").value.trim() || "main" }); }).then(updLog).catch(function (e) { updLog(e.message); });
    });
    document.getElementById("btn-apply-update").addEventListener("click", function () {
      saveRepoCfg().then(function () { return apiCall("/api/update/apply", "POST", { repo: document.getElementById("github-repo-input").value.trim(), branch: document.getElementById("github-branch-input").value.trim() || "main" }); }).then(updLog).catch(function (e) { updLog(e.message); });
    });
    document.getElementById("btn-rollback-update").addEventListener("click", function () {
      apiCall("/api/update/rollback", "POST", {}).then(updLog).catch(function (e) { updLog(e.message); });
    });

    const docLog = function (v) { lastDoctorReport = formatStudioLog(v); document.getElementById("doctor-log-box").textContent = lastDoctorReport; };
    document.getElementById("btn-doctor-diagnose").addEventListener("click", function () { apiCall("/api/doctor/diagnose").then(docLog).catch(function (e) { docLog(e.message); }); });
    document.getElementById("btn-doctor-soft-heal").addEventListener("click", function () { apiCall("/api/doctor/heal", "POST", { action: "soft_heal" }).then(docLog).catch(function (e) { docLog(e.message); }); });
    document.getElementById("btn-doctor-repair-files").addEventListener("click", function () { apiCall("/api/doctor/heal", "POST", { action: "repair_files" }).then(docLog).catch(function (e) { docLog(e.message); }); });
    document.getElementById("btn-doctor-remote-recipe").addEventListener("click", function () { apiCall("/api/doctor/heal", "POST", { action: "check_remote_prescription" }).then(docLog).catch(function (e) { docLog(e.message); }); });
    document.getElementById("btn-doctor-copy-report").addEventListener("click", function () { if (navigator.clipboard && lastDoctorReport) navigator.clipboard.writeText(lastDoctorReport); });
    document.getElementById("btn-doctor-apply-code").addEventListener("click", function () {
      const code = document.getElementById("doctor-code-input").value.trim();
      if (code) apiCall("/api/doctor/heal", "POST", { action: "apply_code", code: code }).then(docLog).catch(function (e) { docLog(e.message); });
    });
  }

  if (VFX) VFX.init("vfx-canvas");
  if (MEDIA && typeof MEDIA.loadRealPack === "function") MEDIA.loadRealPack(renderAll);
  applyQueryOverrides();
  bindEvents();
  bindStudioEvents();
  if (SYNC) {
    SYNC.init("operator");
    SYNC.onConnection(updateScreen2Badge);
    SYNC.onState(function (remoteSt) {
      const prevBuzz = state.activeQuestion ? state.activeQuestion.answeringTeamIdx : null;
      const clean = sanitizeLoadedState(remoteSt);
      if (clean) {
        const nextBuzz = clean.activeQuestion ? clean.activeQuestion.answeringTeamIdx : null;
        state = clean;
        renderAll();
        if (prevBuzz === null && nextBuzz !== null && state.teams[nextBuzz]) {
          playStudioSound("teamBuzz", nextBuzz, false);
          if (VFX) VFX.buzzWave(state.teams[nextBuzz].color);
        }
      }
    });
    if (!window.location.search && !window.location.hash) {
      SYNC.loadInitial(function () { return state; }).then(function (initSt) {
        const clean = sanitizeLoadedState(initSt);
        if (clean) state = clean;
        saveState();
        renderAll();
      });
    } else {
      saveState();
    }
  }
  renderAll();
  requestAnimationFrame(pollGamepads);
})();
