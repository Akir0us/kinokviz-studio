(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.KinokvizEngine = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const TEAM_PRESETS = [
    { name: "Камера", icon: "🎥", color: "#f59e0b", hotkey: "Digit1" },
    { name: "Мотор", icon: "🎬", color: "#38bdf8", hotkey: "Digit2" },
    { name: "Каскадёры", icon: "⚡", color: "#f43f5e", hotkey: "Digit3" },
    { name: "Режиссёры", icon: "🌟", color: "#22c55e", hotkey: "Digit4" },
    { name: "Спецэффекты", icon: "🚀", color: "#a855f7", hotkey: "Digit5" },
    { name: "Премьера", icon: "🎭", color: "#fb7185", hotkey: "Digit6" },
    { name: "Киноплёнка", icon: "🎞️", color: "#2dd4bf", hotkey: "Digit7" },
    { name: "Оскар", icon: "🏆", color: "#eab308", hotkey: "Digit8" }
  ];

  const DEFAULT_THEME_BY_PACK = {
    "6+": "calm",
    "12+": "neon",
    "21+": "studio",
    "35+": "noir"
  };

  const VALID_THEMES = ["calm", "studio", "neon", "noir"];

  function makeTeams(count, existingTeams) {
    const n = Math.max(2, Math.min(8, Number(count) || 3));
    const list = [];
    for (let i = 0; i < n; i++) {
      const prev = existingTeams && existingTeams[i];
      const preset = TEAM_PRESETS[i];
      list.push({
        id: i,
        name: prev && prev.name ? String(prev.name).trim() || preset.name : preset.name,
        icon: prev && prev.icon ? prev.icon : preset.icon,
        color: prev && prev.color ? prev.color : preset.color,
        score: prev && typeof prev.score === "number" ? prev.score : 0,
        hotkey: prev && prev.hotkey ? prev.hotkey : preset.hotkey,
        gamepadId: prev && prev.gamepadId !== undefined ? prev.gamepadId : null
      });
    }
    return list;
  }

  function createInitialState(data, opts) {
    const options = opts || {};
    const packId = options.packId && data.packs[options.packId] ? options.packId : "6+";
    const teamCount = options.teamCount || 3;
    return {
      packId: packId,
      theme: options.theme || DEFAULT_THEME_BY_PACK[packId] || "calm",
      themeCustomized: Boolean(options.theme),
      slide: "splash",
      answerOrderMode: options.answerOrderMode || "queue",
      signalMode: options.signalMode || (packId === "6+" || packId === "12+" ? "hand" : "buzzers"),
      signalModeCustomized: Boolean(options.signalMode),
      penaltyMode: options.penaltyMode || "none",
      soundEnabled: options.soundEnabled !== false,
      soundVolume: typeof options.soundVolume === "number" ? Math.max(0, Math.min(1, options.soundVolume)) : 0.85,
      ambienceEnabled: Boolean(options.ambienceEnabled),
      vfxEnabled: options.vfxEnabled !== false,
      audioTarget: options.audioTarget || "operator",
      curtainActive: Boolean(options.curtainActive),
      showQrOverlay: Boolean(options.showQrOverlay),
      qrBaseUrl: String(options.qrBaseUrl || ""),
      hostPeekAnswer: options.hostPeekAnswer !== false,
      customTimerSec: Number(options.customTimerSec) > 0 ? Number(options.customTimerSec) : 0,
      teams: makeTeams(teamCount, options.teams),
      setupTeamIdx: 0,
      currentTurnTeamIdx: 0,
      playedCells: {},
      activeQuestion: null,
      timerSnapshot: { left: 25, total: 25, paused: false },
      warmupStepIdx: 0,
      warmupShownAuto: false,
      warmupSuggested: false,
      customTopics: null,
      finaleState: { stage: "elim", eliminated: [], selectedIdx: null, revealed: false, awardedTeams: {} }
    };
  }

  function getActivePack(state, data) {
    const base = data && data.packs && data.packs[state.packId];
    if (!base) return null;
    if (!Array.isArray(state.customTopics) || !state.customTopics.length) return base;
    const cats = [];
    state.customTopics.forEach(function (ref) {
      const srcPack = data.packs[ref && ref.packId];
      const srcCat = srcPack && srcPack.categories && srcPack.categories[ref.catIdx];
      if (srcCat) cats.push(srcCat);
    });
    if (!cats.length) return base;
    return Object.assign({}, base, {
      label: "Своя сборка (" + cats.length + " тем)",
      categories: cats
    });
  }

  function setCustomTopics(state, data, topicRefs) {
    const clean = [];
    (topicRefs || []).forEach(function (ref) {
      const p = data && data.packs && data.packs[ref && ref.packId];
      if (p && p.categories && p.categories[ref.catIdx] && clean.length < 6) {
        clean.push({ packId: ref.packId, catIdx: Number(ref.catIdx) });
      }
    });
    state.customTopics = clean.length ? clean : null;
    state.playedCells = {};
    state.activeQuestion = null;
    state.setupTeamIdx = 0;
    state.currentTurnTeamIdx = 0;
    state.warmupStepIdx = 0;
    state.warmupShownAuto = false;
    state.warmupSuggested = false;
    state.finaleState = { stage: "elim", eliminated: [], selectedIdx: null, revealed: false, awardedTeams: {} };
    state.teams.forEach(function (t) { t.score = 0; });
    return state;
  }

  function getFinalePool(state, data) {
    const pack = data && data.packs && data.packs[state.packId];
    if (!pack) return [];
    if (Array.isArray(pack.finalePool) && pack.finalePool.length) return pack.finalePool;
    return pack.finale ? [pack.finale] : [];
  }

  function getActiveFinale(state, data) {
    const pool = getFinalePool(state, data);
    if (!pool.length) return null;
    const fs = state.finaleState || {};
    if (typeof fs.selectedIdx === "number" && pool[fs.selectedIdx]) return pool[fs.selectedIdx];
    const elim = Array.isArray(fs.eliminated) ? fs.eliminated : [];
    const aliveIdx = pool.findIndex(function (_, i) { return !elim.includes(i); });
    return pool[aliveIdx >= 0 ? aliveIdx : 0];
  }

  function eliminateFinaleTopic(state, data, idx) {
    const pool = getFinalePool(state, data);
    if (pool.length <= 1) return false;
    if (!state.finaleState) state.finaleState = { stage: "elim", eliminated: [], selectedIdx: null, revealed: false, awardedTeams: {} };
    if (!Array.isArray(state.finaleState.eliminated)) state.finaleState.eliminated = [];
    if (idx < 0 || idx >= pool.length || state.finaleState.eliminated.includes(idx)) return false;
    const alive = pool.map(function (_, i) { return i; }).filter(function (i) { return !state.finaleState.eliminated.includes(i); });
    if (alive.length <= 1) return false;
    state.finaleState.eliminated.push(idx);
    const left = alive.filter(function (i) { return i !== idx; });
    if (left.length === 1) {
      state.finaleState.selectedIdx = left[0];
      state.finaleState.stage = "question";
    }
    return true;
  }

  function skipFinaleElimination(state, data, idx) {
    const pool = getFinalePool(state, data);
    if (!state.finaleState) state.finaleState = { stage: "question", eliminated: [], selectedIdx: 0, revealed: false, awardedTeams: {} };
    const chosen = (typeof idx === "number" && pool[idx]) ? idx : 0;
    state.finaleState.selectedIdx = chosen;
    state.finaleState.stage = "question";
    return state;
  }

  function resetFinaleElimination(state) {
    state.finaleState = { stage: "elim", eliminated: [], selectedIdx: null, revealed: false, awardedTeams: {} };
    return state;
  }

  function selectPack(state, data, packId) {
    if (!data || !data.packs || !data.packs[packId]) return state;
    state.packId = packId;
    state.customTopics = null;
    state.theme = DEFAULT_THEME_BY_PACK[packId] || "calm";
    state.themeCustomized = false;
    if (!state.signalModeCustomized) {
      state.signalMode = (packId === "6+" || packId === "12+") ? "hand" : "buzzers";
    }
    state.playedCells = {};
    state.activeQuestion = null;
    state.setupTeamIdx = 0;
    state.currentTurnTeamIdx = 0;
    state.warmupStepIdx = 0;
    state.warmupShownAuto = false;
    state.warmupSuggested = false;
    state.finaleState = { stage: "elim", eliminated: [], selectedIdx: null, revealed: false, awardedTeams: {} };
    state.teams.forEach(function (t) { t.score = 0; });
    return state;
  }

  function setTheme(state, themeId) {
    if (VALID_THEMES.includes(themeId)) {
      state.theme = themeId;
      state.themeCustomized = true;
    }
    return state;
  }

  function setSignalMode(state, mode) {
    if (mode === "hand" || mode === "buzzers") {
      state.signalMode = mode;
      state.signalModeCustomized = true;
    }
    return state;
  }

  function setTeamCount(state, count) {
    state.teams = makeTeams(count, state.teams);
    const n = state.teams.length;
    if ((state.setupTeamIdx || 0) >= n) state.setupTeamIdx = Math.max(0, n - 1);
    if (state.currentTurnTeamIdx >= n) {
      state.currentTurnTeamIdx = 0;
    }
    if (state.finaleState && state.finaleState.awardedTeams) {
      Object.keys(state.finaleState.awardedTeams).forEach(function (k) {
        if (Number(k) >= n) delete state.finaleState.awardedTeams[k];
      });
    }
    if (state.activeQuestion) {
      const aq = state.activeQuestion;
      if (aq.answeringTeamIdx !== null && aq.answeringTeamIdx >= n) {
        aq.answeringTeamIdx = null;
      }
      aq.attemptedTeams = aq.attemptedTeams.filter(function (idx) { return idx < n; });
      aq.allTeamsAttempted = aq.attemptedTeams.length >= n;
    }
    return state;
  }
  function renameTeam(state, teamIdx, name) {
    if (state.teams[teamIdx] && String(name || "").trim()) {
      state.teams[teamIdx].name = String(name).trim().slice(0, 28);
    }
    return state;
  }

  function adjustScore(state, teamIdx, delta) {
    if (state.teams[teamIdx] && Number.isFinite(Number(delta))) {
      state.teams[teamIdx].score += Number(delta);
    }
    return state;
  }

  function getQuestionObj(state, data, catIdx, qIdx) {
    const pack = getActivePack(state, data);
    if (!pack || !pack.categories[catIdx]) return null;
    return pack.categories[catIdx].questions[qIdx] || null;
  }

  function openQuestion(state, data, catIdx, qIdx) {
    const key = catIdx + ":" + qIdx;
    if (state.playedCells[key]) return false;
    const q = getQuestionObj(state, data, catIdx, qIdx);
    if (!q) return false;
    state.activeQuestion = {
      catIdx: catIdx,
      qIdx: qIdx,
      key: key,
      bonusPoints: q.bonus ? 100 : 0,
      answeringTeamIdx: null,
      attemptedTeams: [],
      penaltiesApplied: [],
      allTeamsAttempted: false,
      revealed: false,
      winnerTeamIdx: null
    };
    return true;
  }

  function unbuzzTeam(state) {
    const aq = state.activeQuestion;
    if (!aq || aq.revealed || aq.answeringTeamIdx === null) return false;
    aq.answeringTeamIdx = null;
    return true;
  }

  function cancelQuestion(state) {
    const aq = state.activeQuestion;
    if (!aq) return state;
    if (!aq.revealed && Array.isArray(aq.penaltiesApplied)) {
      aq.penaltiesApplied.forEach(function (entry) {
        if (state.teams[entry.teamIdx]) {
          state.teams[entry.teamIdx].score += entry.penalty;
        }
      });
    }
    state.activeQuestion = null;
    return state;
  }

  function buzzTeam(state, teamIdx) {
    const aq = state.activeQuestion;
    if (!aq || aq.revealed) return false;
    if (aq.answeringTeamIdx !== null) return false;
    if (teamIdx < 0 || teamIdx >= state.teams.length) return false;
    if (aq.attemptedTeams.includes(teamIdx)) return false;
    aq.answeringTeamIdx = teamIdx;
    return true;
  }

  function judgeAnswer(state, data, isCorrect) {
    const aq = state.activeQuestion;
    if (!aq || aq.revealed || aq.answeringTeamIdx === null) return null;
    const q = getQuestionObj(state, data, aq.catIdx, aq.qIdx);
    const teamIdx = aq.answeringTeamIdx;
    if (!state.teams[teamIdx]) {
      aq.answeringTeamIdx = null;
      return null;
    }
    const award = q.points + aq.bonusPoints;

    if (isCorrect) {
      state.teams[teamIdx].score += award;
      aq.revealed = true;
      aq.winnerTeamIdx = teamIdx;
      state.playedCells[aq.key] = { winnerTeamIdx: teamIdx, points: award };
      state.currentTurnTeamIdx = teamIdx;
      checkWarmupMilestone(state, data);
      return { outcome: "correct", teamIdx: teamIdx, pointsDelta: award };
    }

    let penalty = 0;
    if (state.penaltyMode === "half") penalty = Math.floor(q.points / 2);
    if (state.penaltyMode === "full") penalty = q.points;
    if (penalty > 0) {
      state.teams[teamIdx].score -= penalty;
      if (!Array.isArray(aq.penaltiesApplied)) aq.penaltiesApplied = [];
      aq.penaltiesApplied.push({ teamIdx: teamIdx, penalty: penalty });
    }

    aq.attemptedTeams.push(teamIdx);
    aq.answeringTeamIdx = null;
    aq.allTeamsAttempted = aq.attemptedTeams.length >= state.teams.length;
    return {
      outcome: "rebound",
      teamIdx: teamIdx,
      pointsDelta: -penalty,
      allTeamsAttempted: aq.allTeamsAttempted
    };
  }

  function revealWithoutWinner(state, data) {
    const aq = state.activeQuestion;
    if (!aq || aq.revealed) return false;
    aq.revealed = true;
    aq.answeringTeamIdx = null;
    aq.winnerTeamIdx = null;
    state.playedCells[aq.key] = { winnerTeamIdx: null, points: 0 };
    state.currentTurnTeamIdx = (state.currentTurnTeamIdx + 1) % state.teams.length;
    checkWarmupMilestone(state, data);
    return true;
  }

  function closeQuestion(state) {
    state.activeQuestion = null;
    return state;
  }

  function checkWarmupMilestone(state, data) {
    const pack = getActivePack(state, data);
    const total = pack.categories.reduce(function (s, c) { return s + c.questions.length; }, 0);
    const played = Object.keys(state.playedCells).length;
    if (!state.warmupShownAuto && played >= Math.floor(total / 2)) {
      state.warmupSuggested = true;
    }
  }

  function toggleFinaleAward(state, data, teamIdx) {
    const f = getActiveFinale(state, data);
    if (!f || !state.teams[teamIdx]) return state;
    const pts = f.points || 500;
    if (state.finaleState.awardedTeams[teamIdx]) {
      state.teams[teamIdx].score -= pts;
      delete state.finaleState.awardedTeams[teamIdx];
    } else {
      state.teams[teamIdx].score += pts;
      state.finaleState.awardedTeams[teamIdx] = true;
    }
    return state;
  }

  function getStandings(state) {
    return state.teams
      .slice()
      .sort(function (a, b) { return b.score - a.score || a.id - b.id; });
  }

  return {
    TEAM_PRESETS: TEAM_PRESETS,
    DEFAULT_THEME_BY_PACK: DEFAULT_THEME_BY_PACK,
    createInitialState: createInitialState,
    getActivePack: getActivePack,
    setCustomTopics: setCustomTopics,
    getFinalePool: getFinalePool,
    getActiveFinale: getActiveFinale,
    eliminateFinaleTopic: eliminateFinaleTopic,
    skipFinaleElimination: skipFinaleElimination,
    resetFinaleElimination: resetFinaleElimination,
    selectPack: selectPack,
    setTheme: setTheme,
    setSignalMode: setSignalMode,
    setTeamCount: setTeamCount,
    renameTeam: renameTeam,
    adjustScore: adjustScore,
    openQuestion: openQuestion,
    buzzTeam: buzzTeam,
    unbuzzTeam: unbuzzTeam,
    judgeAnswer: judgeAnswer,
    revealWithoutWinner: revealWithoutWinner,
    cancelQuestion: cancelQuestion,
    closeQuestion: closeQuestion,
    toggleFinaleAward: toggleFinaleAward,
    getStandings: getStandings
  };
});
