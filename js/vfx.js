(function (root) {
  let canvas = null, ctx = null, particles = [], bursts = [], rings = [], animId = null;
  let theme = "calm", vfxEnabled = true, w = 1920, h = 1080, angle = 0;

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
      if (!vfxEnabled) { bursts = []; rings = []; }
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
    podiumShow: function () {
      [0, 260, 540, 860].forEach(function (ms, idx) {
        setTimeout(function () {
          spawnBurst(w * (0.2 + idx * 0.2), h * (0.3 + (idx % 2) * 0.12), idx % 2 ? "#38bdf8" : "#fbbf24", 52);
        }, ms);
      });
    }
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
