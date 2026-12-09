(function (root) {
  let canvas = null, ctx = null, particles = [], bursts = [], rings = [], rockets = [], confetti = [], animId = null;
  let theme = "calm", vfxEnabled = true, w = 1920, h = 1080, angle = 0, fwTimer = null, fwActive = false;
  const FW_COLORS = ["#fbbf24", "#38bdf8", "#f43f5e", "#22c55e", "#a855f7", "#fde047"];
  const CALM_FW_COLORS = ["#f3c878", "#67c3d0", "#fde68a", "#93c5fd"];

  const PALETTES = {
    calm: { dust: "243,200,120", beam1: "rgba(243,200,120,0.06)", beam2: "rgba(103,195,208,0.05)", count: 32, speed: 0.25 },
    studio: { dust: "251,191,36", beam1: "rgba(251,191,36,0.11)", beam2: "rgba(56,189,248,0.08)", count: 55, speed: 0.55 },
    neon: { dust: "34,211,238", beam1: "rgba(34,211,238,0.12)", beam2: "rgba(244,63,94,0.10)", count: 64, speed: 0.75 },
    noir: { dust: "226,193,90", beam1: "rgba(255,250,230,0.09)", beam2: "rgba(226,193,90,0.07)", count: 44, speed: 0.4 }
  };

  function resize() {
    if (!canvas) return;
    w = canvas.width = window.innerWidth || 1920;
    h = canvas.height = window.innerHeight || 1080;
  }

  function seedParticles() {
    const pal = PALETTES[theme] || PALETTES.calm;
    particles = [];
    for (let i = 0; i < pal.count; i++) {
      particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1.1 + Math.random() * 2.6,
        vx: (Math.random() - 0.5) * pal.speed,
        vy: -0.15 - Math.random() * pal.speed,
        a: 0.15 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  function drawBeam(x0, y0, targetX, spread, color) {
    const grad = ctx.createLinearGradient(x0, y0, targetX, h * 0.92);
    grad.addColorStop(0, color);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(targetX - spread, h);
    ctx.lineTo(targetX + spread, h);
    ctx.closePath();
    ctx.fill();
  }

  function tick() {
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (vfxEnabled) {
      const pal = PALETTES[theme] || PALETTES.calm;
      angle += theme === "calm" ? 0.003 : 0.008;
      const sway1 = w * 0.36 + Math.sin(angle) * (theme === "calm" ? 70 : 190);
      const sway2 = w * 0.64 + Math.cos(angle * 0.85) * (theme === "calm" ? 70 : 190);
      drawBeam(w * 0.08, 0, sway1, w * 0.2, pal.beam1);
      drawBeam(w * 0.92, 0, sway2, w * 0.2, pal.beam2);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx; p.y += p.vy; p.phase += 0.03;
        if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;
        const alpha = p.a * (0.65 + 0.35 * Math.sin(p.phase));
        ctx.fillStyle = "rgba(" + pal.dust + "," + alpha.toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let r = rockets.length - 1; r >= 0; r--) {
      const rk = rockets[r];
      rk.x += rk.vx; rk.y += rk.vy; rk.vy += 0.11;
      if (vfxEnabled && Math.random() < 0.85) {
        bursts.push({ x: rk.x, y: rk.y, vx: (Math.random() - 0.5) * 0.9, vy: 0.8 + Math.random() * 1.4, r: 1.4 + Math.random() * 1.4, life: 0.36, color: "rgba(253,224,71,ALPHA)" });
      }
      if (rk.y <= rk.targetY || rk.vy >= -0.8) {
        explodeRocket(rk.x, rk.y, rk.hex);
        rockets.splice(r, 1);
        continue;
      }
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(rk.x, rk.y, 3.1, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let c = confetti.length - 1; c >= 0; c--) {
      const cf = confetti[c];
      cf.x += cf.vx + Math.sin(cf.phase) * 0.7; cf.y += cf.vy; cf.phase += 0.08; cf.rot += cf.vrot; cf.life -= 0.0065;
      if (cf.life <= 0 || cf.y > h + 24) { confetti.splice(c, 1); continue; }
      ctx.save();
      ctx.translate(cf.x, cf.y);
      ctx.rotate(cf.rot);
      ctx.fillStyle = cf.color.replace("ALPHA", Math.min(0.95, cf.life * 1.3).toFixed(2));
      ctx.fillRect(-cf.w * 0.5, -cf.h * 0.5, cf.w, cf.h);
      ctx.restore();
    }
    for (let j = bursts.length - 1; j >= 0; j--) {
      const b = bursts[j];
      b.x += b.vx; b.y += b.vy; b.vy += 0.14; b.life -= 0.016;
      if (b.life <= 0) { bursts.splice(j, 1); continue; }
      ctx.fillStyle = b.color.replace("ALPHA", Math.max(0, b.life).toFixed(2));
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let k = rings.length - 1; k >= 0; k--) {
      const rg = rings[k];
      rg.r += rg.speed;
      rg.life -= 0.022;
      if (rg.life <= 0) { rings.splice(k, 1); continue; }
      ctx.strokeStyle = rg.color.replace("ALPHA", Math.max(0, rg.life).toFixed(2));
      ctx.lineWidth = Math.max(1.5, rg.life * 6);
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    animId = requestAnimationFrame(tick);
  }
  function hexToRgbaTpl(hex) {
    const clean = String(hex || "#fbbf24").replace("#", "");
    if (clean.length === 6) {
      const r = parseInt(clean.slice(0, 2), 16) || 251;
      const g = parseInt(clean.slice(2, 4), 16) || 191;
      const b = parseInt(clean.slice(4, 6), 16) || 36;
      return "rgba(" + r + "," + g + "," + b + ",ALPHA)";
    }
    return "rgba(251,191,36,ALPHA)";
  }

  function spawnBurst(cx, cy, hexColor, count) {
    if (!vfxEnabled) return;
    const tpl = hexToRgbaTpl(hexColor);
    const goldTpl = "rgba(251,191,36,ALPHA)";
    const n = count || (theme === "calm" ? 28 : 56);
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.3;
      const spd = 2.4 + Math.random() * 8.5;
      bursts.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 2.2,
        r: 2.2 + Math.random() * 3.8,
        life: 0.9 + Math.random() * 0.45,
        color: i % 3 === 0 ? goldTpl : tpl
      });
    }
  }

  function explodeRocket(cx, cy, hexColor) {
    if (!vfxEnabled) return;
    const isCalm = theme === "calm";
    const outerCnt = isCalm ? 26 : 46;
    spawnBurst(cx, cy, hexColor, outerCnt);
    spawnBurst(cx, cy, "#fde047", isCalm ? 14 : 24);
    rings.push({ x: cx, y: cy, r: 10, speed: isCalm ? 6 : 11, life: isCalm ? 0.65 : 0.85, color: hexToRgbaTpl(hexColor) });
    const confCnt = isCalm ? 8 : 16;
    const cols = isCalm ? CALM_FW_COLORS : FW_COLORS;
    for (let i = 0; i < confCnt; i++) {
      confetti.push({
        x: cx + (Math.random() - 0.5) * 34,
        y: cy + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * 3.4,
        vy: 1.2 + Math.random() * 2.4,
        w: 5 + Math.random() * 5,
        h: 2.5 + Math.random() * 3,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.22,
        phase: Math.random() * Math.PI * 2,
        life: 0.95 + Math.random() * 0.45,
        color: hexToRgbaTpl(cols[i % cols.length])
      });
    }
  }

  function launchRocket() {
    if (!vfxEnabled) return;
    const cols = theme === "calm" ? CALM_FW_COLORS : FW_COLORS;
    const hex = cols[Math.floor(Math.random() * cols.length)];
    const startX = w * (0.12 + Math.random() * 0.76);
    const targetY = h * (0.14 + Math.random() * 0.34);
    const dist = Math.max(180, h - targetY);
    const vy = -Math.sqrt(2 * 0.11 * dist) * (0.95 + Math.random() * 0.08);
    rockets.push({ x: startX, y: h + 8, vx: (Math.random() - 0.5) * 2.1, vy: vy, targetY: targetY, hex: hex });
  }

  function scheduleNextFirework() {
    if (!fwActive) return;
    const delay = (theme === "calm" ? 620 : 460) + Math.floor(Math.random() * 280);
    fwTimer = setTimeout(function () {
      if (!fwActive) return;
      launchRocket();
      if (theme !== "calm" && Math.random() < 0.35) setTimeout(launchRocket, 140);
      scheduleNextFirework();
    }, delay);
  }

  root.KinokvizVFX = {
    init: function (canvasId) {
      canvas = document.getElementById(canvasId || "vfx-canvas");
      if (!canvas) return;
      ctx = canvas.getContext("2d");
      resize();
      seedParticles();
      window.addEventListener("resize", function () { resize(); seedParticles(); });
      if (!animId) animId = requestAnimationFrame(tick);
    },
    setTheme: function (newTheme) {
      if (theme !== newTheme) {
        theme = newTheme || "calm";
        seedParticles();
      }
    },
    setEnabled: function (flag) {
      vfxEnabled = flag !== false;
      if (!vfxEnabled) { bursts = []; rings = []; rockets = []; confetti = []; }
    },
    buzzWave: function (hexColor) {
      if (!vfxEnabled) return;
      const tpl = hexToRgbaTpl(hexColor || "#fbbf24");
      rings.push({ x: w * 0.5, y: h * 0.5, r: 30, speed: theme === "calm" ? 14 : 24, life: 0.9, color: tpl });
      spawnBurst(w * 0.5, h * 0.5, hexColor || "#fbbf24", theme === "calm" ? 16 : 30);
    },
    celebrate: function (hexColor) {
      spawnBurst(w * 0.5, h * 0.44, hexColor || "#fbbf24");
      if (theme !== "calm") {
        setTimeout(function () { spawnBurst(w * 0.25, h * 0.38, "#38bdf8", 36); }, 160);
        setTimeout(function () { spawnBurst(w * 0.75, h * 0.38, hexColor || "#fbbf24", 36); }, 280);
      }
    },
    startFireworksShow: function () {
      if (!fwActive) {
        fwActive = true;
        launchRocket();
        scheduleNextFirework();
      } else {
        launchRocket();
      }
    },
    stopFireworksShow: function () {
      fwActive = false;
      if (fwTimer) { clearTimeout(fwTimer); fwTimer = null; }
    },
    isFireworksRunning: function () {
      return fwActive;
    },
    podiumShow: function () {
      const cols = theme === "calm" ? CALM_FW_COLORS : FW_COLORS;
      [0, 220, 460, 720].forEach(function (ms, idx) {
        setTimeout(function () {
          explodeRocket(w * (0.18 + idx * 0.21), h * (0.24 + (idx % 2) * 0.12), cols[idx % cols.length]);
        }, ms);
      });
      this.startFireworksShow();
    }
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
