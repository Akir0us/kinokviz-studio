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
    if (m.type === "silhouette") return "👤 УГАДАЙ ПО ТЕНИ";
    if (m.type === "quote") return "💬 КТО СКАЗАЛ ЭТУ ЦИТАТУ?";
    return "🖼️ УГАДАЙ ПО КАРТИНКЕ";
  }

  function boardCellTag(q) {
    const m = q && q.media;
    if (!m || !m.type) return "";
    if (m.type === "gif") return "🎞️";
    if (m.type === "silhouette") return "👤";
    if (m.type === "quote") return "💬";
    if (m.type === "image") return "🖼️";
    return "";
  }

  function renderMediaBox(boxEl, q, isRevealed) {
    if (!boxEl) return;
    const m = q && q.media;
    if (!m || !m.type) {
      boxEl.classList.add("hidden");
      boxEl.innerHTML = "";
      boxEl.removeAttribute("data-media-type");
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
        "</div>";
      return;
    }

    const activeSrc = (isRevealed && m.revealSrc) ? m.revealSrc : m.src;
    const badge = (isRevealed && m.type === "silhouette")
      ? "✨ ПОРТРЕТ ОТКРЫТ!"
      : mediaBadgeText(m);
    const cls = "media-stage-frame" + (isRevealed ? " media-revealed" : "") + (m.type === "silhouette" ? " media-silhouette" : "");
    boxEl.innerHTML =
      '<div class="' + cls + '">' +
        '<div class="media-type-pill">' + esc(badge) + "</div>" +
        '<img class="media-stage-img" src="' + esc(activeSrc) + '" alt="' + esc(badge) + '" />' +
      "</div>";
  }

  root.KinokvizMedia = { renderMediaBox, boardCellTag };
})(typeof globalThis !== "undefined" ? globalThis : this);
