(function (root) {
  let realMap = null;
  let realLoadPromise = null;

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function loadRealPack(onReady) {
    if (realMap) {
      if (typeof onReady === "function") onReady(realMap);
      return Promise.resolve(realMap);
    }
    if (typeof fetch !== "function" || (typeof location !== "undefined" && !/^https?:$/i.test(location.protocol))) {
      return Promise.resolve(null);
    }
    if (!realLoadPromise) {
      realLoadPromise = fetch("assets/media_real/real_map.json", { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          if (data && data.byPath) {
            realMap = data;
            if (typeof onReady === "function") onReady(realMap);
          }
          return realMap;
        })
        .catch(function () { return null; });
    }
    return realLoadPromise;
  }

  function resolveMediaSrc(relPath) {
    if (!relPath) return "";
    if (realMap && realMap.byPath && realMap.byPath[relPath]) return realMap.byPath[relPath];
    return relPath;
  }

  function resolveRevealExtra(qKey, isRevealed) {
    if (!isRevealed || !qKey || !realMap || !realMap.byRevealKey) return "";
    return realMap.byRevealKey[qKey] || "";
  }

  function getRealPackStatus() {
    if (realMap) return { loaded: true, count: realMap.filesCount || Object.keys(realMap.byPath || {}).length };
    return { loaded: false, count: 0 };
  }

  function mediaBadgeText(m) {
    if (!m || !m.type) return "";
    if (m.badge) return m.badge;
    if (m.type === "gif") return "🎞️ ЖИВОЙ КАДР";
    if (m.type === "silhouette") return "👤 УГАДАЙ ПЕРСОНАЖА ПО ТЕНИ";
    if (m.type === "quote") return "💬 КТО СКАЗАЛ ЭТУ ЦИТАТУ?";
    if (m.type === "rebus") return "🧩 УГАДАЙ ПО ЭМОДЗИ-РЕБУСУ";
    return "🖼️ УГАДАЙ ПО КАРТИНКЕ";
  }

  function boardCellTag(q) {
    const m = q && q.media;
    if (!m || !m.type) return "";
    if (m.type === "gif") return "🎞️";
    if (m.type === "silhouette") return "👤";
    if (m.type === "quote") return "💬";
    if (m.type === "rebus") return "🧩";
    if (m.type === "image") return "🖼️";
    return "";
  }

  function renderOptionsHtml(q) {
    if (!q || !Array.isArray(q.options) || !q.options.length) return "";
    const pills = q.options.map(function (opt, idx) {
      return '<div class="quiz-opt-pill"><span>' + (idx + 1) + ".</span> " + esc(opt) + "</div>";
    }).join("");
    return '<div class="quiz-options-row">' + pills + "</div>";
  }

  function imgTagWithFallback(primarySrc, fallbackSrc, altText) {
    const fb = fallbackSrc && fallbackSrc !== primarySrc
      ? ' data-fallback="' + esc(fallbackSrc) + '" onerror="if(this.dataset.fallback){var s=this.dataset.fallback;this.dataset.fallback=\'\';this.src=s;}"'
      : "";
    return '<img class="media-stage-img" src="' + esc(primarySrc) + '" alt="' + esc(altText) + '"' + fb + " />";
  }

  function renderMediaBox(boxEl, q, isRevealed, qKey) {
    if (!boxEl) return;
    const m = q && q.media;
    const optsHtml = renderOptionsHtml(q);
    const extraReveal = resolveRevealExtra(qKey, isRevealed);

    if (!m || !m.type) {
      if (extraReveal) {
        boxEl.classList.remove("hidden");
        boxEl.setAttribute("data-media-type", "real-reveal");
        boxEl.innerHTML =
          '<div class="media-stage-frame media-revealed">' +
            '<div class="media-type-pill">🎬 КАДР К ОТВЕТУ</div>' +
            imgTagWithFallback(extraReveal, "", "Кадр к ответу") +
          "</div>" + optsHtml;
      } else if (optsHtml) {
        boxEl.classList.remove("hidden");
        boxEl.setAttribute("data-media-type", "options");
        boxEl.innerHTML = optsHtml;
      } else {
        boxEl.classList.add("hidden");
        boxEl.innerHTML = "";
        boxEl.removeAttribute("data-media-type");
      }
      return;
    }

    boxEl.classList.remove("hidden");
    boxEl.setAttribute("data-media-type", m.type);

    if (m.type === "quote") {
      const revealBlock = extraReveal
        ? '<div class="media-stage-frame media-revealed" style="margin-top:8px;">' + imgTagWithFallback(extraReveal, "", "Кадр из фильма") + "</div>"
        : "";
      boxEl.innerHTML =
        '<div class="quote-stage-card">' +
          '<div class="media-type-pill">' + esc(mediaBadgeText(m)) + "</div>" +
          '<blockquote class="quote-stage-text">' + esc(m.quote || "") + "</blockquote>" +
          (m.context ? '<div class="quote-stage-ctx">' + esc(m.context) + "</div>" : "") +
        "</div>" + revealBlock + optsHtml;
      return;
    }

    if (m.type === "rebus") {
      const revealBlock = extraReveal
        ? '<div class="media-stage-frame media-revealed" style="margin-top:8px;">' + imgTagWithFallback(extraReveal, "", "Кадр из фильма") + "</div>"
        : "";
      boxEl.innerHTML =
        '<div class="rebus-stage-card">' +
          '<div class="media-type-pill">' + esc(mediaBadgeText(m)) + "</div>" +
          '<div class="rebus-emoji-row">' + esc(m.emojis || "") + "</div>" +
          (m.hint ? '<div class="quote-stage-ctx">' + esc(m.hint) + "</div>" : "") +
        "</div>" + revealBlock + optsHtml;
      return;
    }

    const fallbackSrc = (isRevealed && m.revealSrc) ? m.revealSrc : m.src;
    const activeSrc = (isRevealed && extraReveal) ? extraReveal : resolveMediaSrc(fallbackSrc);
    const badge = (isRevealed && m.type === "silhouette") ? "✨ ПЕРСОНАЖ В КАДРЕ!" : mediaBadgeText(m);
    const cls = "media-stage-frame" + (isRevealed ? " media-revealed" : "") + (m.type === "silhouette" ? " media-silhouette" : "");
    boxEl.innerHTML =
      '<div class="' + cls + '">' +
        '<div class="media-type-pill">' + esc(badge) + "</div>" +
        imgTagWithFallback(activeSrc, fallbackSrc, badge) +
      "</div>" + optsHtml;
  }

  root.KinokvizMedia = { renderMediaBox, boardCellTag, loadRealPack, getRealPackStatus };
})(typeof globalThis !== "undefined" ? globalThis : this);
