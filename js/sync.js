(function (root) {
  const STORAGE_KEY = "kinokviz_state_v2";
  const EVENT_KEY = "kinokviz_evt_v2";
  const isHttp = typeof location !== "undefined" && /^https?:$/i.test(location.protocol);
  const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("kinokviz_dual_v2") : null;
  const senderId = Math.random().toString(36).slice(2, 10);
  let stateListeners = [], eventListeners = [], connListeners = [];
  let lastSeq = 0, sseProjectorCount = 0, buzzerTeams = {}, bcLastPing = 0, currentRole = "client", esRef = null;

  function isProjectorConnected() {
    if (sseProjectorCount > 0) return true;
    return (Date.now() - bcLastPing) < 4800;
  }

  function getBuzzerTeams() {
    return buzzerTeams || {};
  }

  function notifyState(st) { stateListeners.forEach(function (fn) { try { fn(st); } catch (_) {} }); }
  function notifyConn() {
    const alive = isProjectorConnected();
    connListeners.forEach(function (fn) { try { fn(alive, sseProjectorCount, buzzerTeams); } catch (_) {} });
  }
  function notifyEvent(ev) {
    if (ev && ev.type === "doctor_reload") {
      if (!ev.target || ev.target === "all" || ev.target === currentRole) {
        setTimeout(function () { try { location.reload(); } catch (_) {} }, 120);
        return;
      }
    }
    eventListeners.forEach(function (fn) { try { fn(ev); } catch (_) {} });
  }

  function connectSse(role) {
    if (!isHttp || typeof EventSource === "undefined") return;
    try {
      if (esRef) { try { esRef.close(); } catch (_) {} }
      const es = new EventSource("/api/events?role=" + encodeURIComponent(role || "client") + "&sender=" + senderId);
      esRef = es;
      es.onmessage = function (m) {
        try {
          const pkt = JSON.parse(m.data);
          if (pkt.buzzerTeams && typeof pkt.buzzerTeams === "object") {
            buzzerTeams = pkt.buzzerTeams;
            notifyConn();
          }
          if (typeof pkt.projectorCount === "number") {
            sseProjectorCount = pkt.projectorCount;
            notifyConn();
          }
          if (pkt.sender === senderId) return;
          if (pkt.seq && pkt.seq <= lastSeq) return;
          if (pkt.seq) lastSeq = pkt.seq;
          if (pkt.state) notifyState(pkt.state);
          if (pkt.event) notifyEvent(pkt.event);
        } catch (_) {}
      };
      es.onerror = function () {
        setTimeout(function () { if (esRef === es && es.readyState === 2) connectSse(role); }, 2500);
      };
    } catch (_) {}
  }

  function initTransport(role) {
    currentRole = role || "client";
    if (bc) {
      bc.onmessage = function (msg) {
        const d = msg && msg.data;
        if (!d || d.sender === senderId) return;
        if (d.type === "state" && d.state) notifyState(d.state);
        if (d.type === "event" && d.event) notifyEvent(d.event);
        if (d.type === "projector_ping") { bcLastPing = Date.now(); notifyConn(); }
      };
    }
    if (typeof window !== "undefined") {
      window.addEventListener("storage", function (e) {
        if (e.key === STORAGE_KEY && e.newValue) {
          try { notifyState(JSON.parse(e.newValue)); } catch (_) {}
        }
        if (e.key === EVENT_KEY && e.newValue) {
          try {
            const wrap = JSON.parse(e.newValue);
            if (wrap && wrap.sender !== senderId && wrap.event) notifyEvent(wrap.event);
          } catch (_) {}
        }
      });
    }

    connectSse(currentRole);

    if (currentRole === "projector" && bc) {
      bc.postMessage({ type: "projector_ping", sender: senderId });
      setInterval(function () { bc.postMessage({ type: "projector_ping", sender: senderId }); }, 1600);
    } else {
      setInterval(notifyConn, 2400);
    }
  }

  function loadInitial(fallbackFn) {
    if (isHttp && typeof fetch === "function") {
      return fetch("/api/state", { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d && d.buzzerTeams && typeof d.buzzerTeams === "object") {
            buzzerTeams = d.buzzerTeams;
            notifyConn();
          }
          if (d && typeof d.projectorCount === "number") {
            sseProjectorCount = d.projectorCount;
            notifyConn();
          }
          if (d && d.state && d.state.packId) return d.state;
          return loadLocal(fallbackFn);
        })
        .catch(function () { return loadLocal(fallbackFn); });
    }
    return Promise.resolve(loadLocal(fallbackFn));
  }

  function loadLocal(fallbackFn) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("kinokviz_state_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.packId) return parsed;
      }
    } catch (_) {}
    return fallbackFn ? fallbackFn() : null;
  }

  function publish(state, eventObj) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
    if (eventObj) {
      try { localStorage.setItem(EVENT_KEY, JSON.stringify({ sender: senderId, t: Date.now(), event: eventObj })); } catch (_) {}
    }
    if (bc) {
      bc.postMessage({ type: "state", sender: senderId, state: state });
      if (eventObj) bc.postMessage({ type: "event", sender: senderId, event: eventObj });
    }
    if (isHttp && typeof fetch === "function") {
      fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender: senderId, state: state, event: eventObj || null })
      }).catch(function () {});
    }
  }

  function sendEventOnly(eventObj) {
    try { localStorage.setItem(EVENT_KEY, JSON.stringify({ sender: senderId, t: Date.now(), event: eventObj })); } catch (_) {}
    if (bc) bc.postMessage({ type: "event", sender: senderId, event: eventObj });
    if (isHttp && typeof fetch === "function") {
      fetch("/api/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender: senderId, event: eventObj })
      }).catch(function () {});
    }
  }

  root.KinokvizSync = {
    isHttp: isHttp,
    senderId: senderId,
    init: initTransport,
    loadInitial: loadInitial,
    publish: publish,
    sendEvent: sendEventOnly,
    isProjectorConnected: isProjectorConnected,
    getBuzzerTeams: getBuzzerTeams,
    onState: function (fn) { stateListeners.push(fn); },
    onEvent: function (fn) { eventListeners.push(fn); },
    onConnection: function (fn) { connListeners.push(fn); }
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
