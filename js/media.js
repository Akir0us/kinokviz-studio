(function (root) {
  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function mediaBadgeText(m) {
    if (!m || !m.type) return "";
    if (m.badge) return m.badge;
    if (m.type === "gif") return "🎞️ ЖИВОЙ КАДР (GIF)";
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

  function renderMediaBox(boxEl, q, isRevealed) {
    if (!boxEl) return;
    const m = q && q.media;
    const optsHtml = renderOptionsHtml(q);
    if (!m || !m.type) {
      if (optsHtml) {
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
      boxEl.innerHTML =
        '<div class="quote-stage-card">' +
          '<div class="media-type-pill">' + esc(mediaBadgeText(m)) + "</div>" +
          '<blockquote class="quote-stage-text">' + esc(m.quote || "") + "</blockquote>" +
          (m.context ? '<div class="quote-stage-ctx">' + esc(m.context) + "</div>" : "") +
        "</div>" + optsHtml;
      return;
    }

    if (m.type === "rebus") {
      boxEl.innerHTML =
        '<div class="rebus-stage-card">' +
          '<div class="media-type-pill">' + esc(mediaBadgeText(m)) + "</div>" +
          '<div class="rebus-emoji-row">' + esc(m.emojis || "") + "</div>" +
          (m.hint ? '<div class="quote-stage-ctx">' + esc(m.hint) + "</div>" : "") +
        "</div>" + optsHtml;
      return;
    }

    const activeSrc = (isRevealed && m.revealSrc) ? m.revealSrc : m.src;
    const badge = (isRevealed && m.type === "silhouette") ? "✨ ПОРТРЕТ ОТКРЫТ!" : mediaBadgeText(m);
    const cls = "media-stage-frame" + (isRevealed ? " media-revealed" : "") + (m.type === "silhouette" ? " media-silhouette" : "");
    boxEl.innerHTML =
      '<div class="' + cls + '">' +
        '<div class="media-type-pill">' + esc(badge) + "</div>" +
        '<img class="media-stage-img" src="' + esc(activeSrc) + '" alt="' + esc(badge) + '" />' +
      "</div>" + optsHtml;
  }

  root.KinokvizMedia = { renderMediaBox, boardCellTag };
})(typeof globalThis !== "undefined" ? globalThis : this);
