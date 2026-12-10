(function (root) {
  let ctx = null, master = null, delayNode = null, enabled = true, volume = 0.85;
  let ambienceTimer = null, ambienceOn = false;
  const SFX_FILES = {
    applause: "assets/sfx/applause.mp3",
    correct: "assets/sfx/correct.mp3",
    drumroll: "assets/sfx/drumroll.mp3",
    fanfare: "assets/sfx/fanfare.mp3",
    gong: "assets/sfx/gong.mp3",
    opencard: "assets/sfx/opencard.mp3",
    timeup: "assets/sfx/timeup.mp3",
    wrong: "assets/sfx/wrong.mp3"
  };
  const audioPool = {};
  const activeSounds = new Set();

  function stopAllSamples() {
    activeSounds.forEach(function (a) {
      try { a.pause(); a.currentTime = 0; } catch (_) {}
    });
    activeSounds.clear();
  }

  function playSample(key, gainMul, fallbackFn) {
    if (!enabled) return false;
    const src = SFX_FILES[key];
    if (!src || typeof root.Audio !== "function") {
      if (fallbackFn) fallbackFn();
      return false;
    }
    try {
      let base = audioPool[key];
      if (!base) {
        base = new root.Audio(src);
        base.preload = "auto";
        audioPool[key] = base;
      }
      const inst = base.cloneNode(true);
      inst.volume = Math.max(0, Math.min(1, volume * (gainMul || 0.92)));
      activeSounds.add(inst);
      inst.addEventListener("ended", function () { activeSounds.delete(inst); });
      const p = inst.play();
      if (p && typeof p.catch === "function") {
        p.catch(function () {
          activeSounds.delete(inst);
          if (fallbackFn) fallbackFn();
        });
      }
      return true;
    } catch (_) {
      if (fallbackFn) fallbackFn();
      return false;
    }
  }

  function getCtx() {
    if (!enabled) return null;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      delayNode = ctx.createDelay();
      delayNode.delayTime.value = 0.14;
      const fb = ctx.createGain();
      fb.gain.value = 0.24;
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      delayNode.connect(fb);
      fb.connect(delayNode);
      delayNode.connect(wet);
      wet.connect(master);
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume().catch(function () {});
    return ctx;
  }

  function voice(freq, type, startOff, dur, gainVal, slideTo, panVal, useEcho) {
    const c = getCtx();
    if (!c) return;
    const t0 = c.currentTime + (startOff || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainVal || 0.16, t0 + Math.min(0.018, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    if (c.createStereoPanner && typeof panVal === "number") {
      const p = c.createStereoPanner();
      p.pan.setValueAtTime(panVal, t0);
      osc.connect(g); g.connect(p); p.connect(master);
      if (useEcho) p.connect(delayNode);
    } else {
      osc.connect(g); g.connect(master);
      if (useEcho) g.connect(delayNode);
    }
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  }

  function noiseBurst(dur, filterFreq, filterType, gainVal, startOff, useEcho) {
    const c = getCtx();
    if (!c) return;
    const t0 = c.currentTime + (startOff || 0);
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    const src = c.createBufferSource();
    src.buffer = buf;
    const flt = c.createBiquadFilter();
    flt.type = filterType || "bandpass";
    flt.frequency.value = filterFreq || 1400;
    const g = c.createGain();
    g.gain.value = gainVal || 0.4;
    src.connect(flt); flt.connect(g); g.connect(master);
    if (useEcho) g.connect(delayNode);
    src.start(t0);
  }

  const TEAM_TRIADS = [
    [523.25, 659.25, 783.99], [587.33, 739.99, 880.0], [659.25, 830.61, 987.77], [440.0, 554.37, 659.25],
    [493.88, 622.25, 739.99], [392.0, 493.88, 587.33], [698.46, 880.0, 1046.5], [554.37, 698.46, 830.61]
  ];

  function stopAmbience() {
    ambienceOn = false;
    if (ambienceTimer) { clearInterval(ambienceTimer); ambienceTimer = null; }
  }

  function startAmbience() {
    stopAmbience();
    if (!enabled) return;
    ambienceOn = true;
    const chords = [[130.81, 196.0, 246.94, 329.63], [146.83, 220.0, 277.18, 369.99], [110.0, 164.81, 220.0, 261.63]];
    let step = 0;
    const playPad = function () {
      if (!ambienceOn || !enabled) return;
      const ch = chords[step % chords.length];
      step++;
      ch.forEach(function (f, i) { voice(f, "sine", i * 0.12, 3.6, 0.032, f * 1.003, (i - 1.5) * 0.35, true); });
    };
    playPad();
    ambienceTimer = setInterval(playPad, 3400);
  }
  function playApi() {
    return {
      setEnabled: function (flag) {
        enabled = Boolean(flag);
        if (!enabled) {
          stopAmbience();
          stopAllSamples();
        }
      },
      isEnabled: function () { return enabled; },
      setVolume: function (v) {
        volume = Math.max(0, Math.min(1, Number(v)));
        if (master && ctx) master.gain.setValueAtTime(volume, ctx.currentTime);
        activeSounds.forEach(function (a) { try { a.volume = volume * 0.92; } catch (_) {} });
      },
      getVolume: function () { return volume; },
      setAmbience: function (on) { if (on) startAmbience(); else stopAmbience(); },
      isAmbienceOn: function () { return ambienceOn; },
      cinemaSwell: function () {
        [65.41, 130.81, 196.0, 261.63, 392.0, 523.25].forEach(function (f, i) {
          voice(f * 0.72, "sawtooth", i * 0.05, 1.35, 0.08, f, (i - 2.5) * 0.3, true);
          voice(f, "triangle", 0.12 + i * 0.04, 1.45, 0.10, f * 1.002, (2.5 - i) * 0.25, true);
        });
      },
      clapper: function () {
        noiseBurst(0.095, 1550, "bandpass", 0.68, 0, true);
        noiseBurst(0.045, 3200, "highpass", 0.36, 0.005, false);
        voice(260, "square", 0, 0.07, 0.28, 75, 0, true);
      },
      countdownBeep: function (isGo) {
        if (isGo) {
          voice(523.25, "triangle", 0, 0.36, 0.22, 523.25, -0.3, true);
          voice(1046.5, "sawtooth", 0, 0.42, 0.18, 1048, 0.3, true);
        } else {
          voice(659.25, "sine", 0, 0.14, 0.2, 655, 0, false);
        }
      },
      openCard: function (isBonus) {
        playSample(isBonus ? "gong" : "opencard", isBonus ? 0.95 : 0.72, function () {
          if (isBonus) {
            [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach(function (f, i) {
              voice(f, "triangle", i * 0.055, 0.34, 0.19, f * 1.01, (i % 2 ? 0.4 : -0.4), true);
            });
          } else {
            voice(392.0, "triangle", 0, 0.16, 0.16, 440, -0.25, true);
            voice(587.33, "triangle", 0.06, 0.24, 0.18, 659.25, 0.25, true);
          }
        });
      },
      teamBuzz: function (teamIdx) {
        const tr = TEAM_TRIADS[(teamIdx || 0) % TEAM_TRIADS.length];
        voice(tr[0], "sawtooth", 0, 0.18, 0.17, tr[0], -0.35, true);
        voice(tr[1], "triangle", 0.045, 0.24, 0.2, tr[1], 0, true);
        voice(tr[2], "triangle", 0.09, 0.32, 0.22, tr[2], 0.35, true);
      },
      correct: function () {
        playSample("correct", 0.88, function () {
          [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f, i) {
            voice(f, "triangle", i * 0.065, 0.38, 0.21, f, (i - 2) * 0.25, true);
            voice(f * 0.5, "sawtooth", i * 0.065, 0.34, 0.09, f * 0.5, 0, true);
          });
        });
      },
      wrongRebound: function () {
        playSample("wrong", 0.78, function () {
          voice(311.13, "sawtooth", 0, 0.18, 0.16, 220, -0.2, true);
          voice(233.08, "sawtooth", 0.15, 0.24, 0.16, 155, 0.2, true);
          voice(698.46, "sine", 0.42, 0.16, 0.15, 880, 0, true);
        });
      },
      tick: function (urgent) {
        voice(urgent ? 1174.66 : 880, "sine", 0, 0.055, urgent ? 0.16 : 0.1, null, 0, false);
      },
      timeUp: function () {
        playSample("timeup", 0.82, function () {
          voice(293.66, "sawtooth", 0, 0.28, 0.2, 196, -0.25, true);
          voice(196.0, "sawtooth", 0.22, 0.48, 0.22, 110, 0.25, true);
        });
      },
      fanfare: function () {
        playSample("fanfare", 0.94, function () {
          const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5, 1567.98];
          notes.forEach(function (f, i) {
            voice(f, "triangle", i * 0.105, 0.48, 0.22, f, (i % 2 ? 0.35 : -0.35), true);
            voice(f * 0.5, "sawtooth", i * 0.105, 0.44, 0.11, f * 0.5, 0, true);
          });
          noiseBurst(0.9, 1800, "bandpass", 0.16, 0.55, true);
        });
      },
      drumroll: function () {
        playSample("drumroll", 0.88, function () {
          for (let i = 0; i < 18; i++) {
            const off = i * 0.065;
            const g = 0.08 + (i / 18) * 0.22;
            noiseBurst(0.055, 420 + i * 28, "bandpass", g, off, false);
            voice(110 + i * 4, "triangle", off, 0.06, g * 0.45, 95, (i % 2 ? 0.3 : -0.3), false);
          }
          voice(523.25, "triangle", 1.2, 0.45, 0.22, 525, 0, true);
        });
      },
      applause: function () {
        playSample("applause", 0.92, function () {
          for (let i = 0; i < 14; i++) {
            noiseBurst(0.16, 1100 + (i % 4) * 380, "bandpass", 0.24 - i * 0.01, i * 0.06, true);
          }
          [523.25, 659.25, 783.99, 1046.5].forEach(function (f, idx) {
            voice(f, "triangle", 0.08 + idx * 0.08, 0.42, 0.15, f, (idx - 1.5) * 0.25, true);
          });
        });
      }
    };
  }

  const api = playApi();
  api.playNamed = function (name, arg) { if (typeof api[name] === "function") api[name](arg); };
  root.KinokvizAudio = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
