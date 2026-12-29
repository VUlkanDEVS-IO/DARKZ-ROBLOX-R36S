(function (root) {
  "use strict";
  const config = root.DARKZ_CONFIG || {};
  const listeners = new WeakMap();

  function accessToken(explicit) {
    if (explicit) return explicit;
    const key = config.API_TOKEN_STORAGE_KEY || "darkzblox.api.access.v1";
    try { return root.sessionStorage.getItem(key) || root.localStorage.getItem(key) || ""; }
    catch { return ""; }
  }
  function safeSegment(value, label) {
    const text = String(value || "");
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(text) && label === "roomId") throw new TypeError("roomId inválido.");
    if (!/^[a-z0-9-]{1,64}$/i.test(text) && label === "slug") throw new TypeError("slug inválido.");
    return encodeURIComponent(text);
  }
  function emit(socket, message) {
    const map = listeners.get(socket);
    if (!map) return;
    for (const callback of map.get(message.type) || []) {
      try { callback(message); } catch (error) { console.error("[DARKZ GAME] listener error", error); }
    }
    for (const callback of map.get("*") || []) {
      try { callback(message); } catch (error) { console.error("[DARKZ GAME] listener error", error); }
    }
  }

  async function connect(options) {
    const opts = options || {};
    const base = String(config.GAME_API_BASE_URL || "").replace(/\/+$/, "");
    const token = accessToken(opts.token);
    if (!base) throw new Error("GAME_API_BASE_URL não configurada.");
    if (!token) throw new Error("Entre com sua conta DARK LOGIN antes de conectar.");
    const slug = safeSegment(opts.slug, "slug");
    const roomId = safeSegment(opts.roomId || "lobby", "roomId");
    const response = await fetch(base + "/api/games/" + slug + "/rooms/" + roomId + "/ticket", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.websocketUrl) throw new Error(data.error || "Não foi possível criar o ticket da sala.");
    const socket = new WebSocket(data.websocketUrl);
    const map = new Map();
    listeners.set(socket, map);
    socket.addEventListener("message", event => {
      try {
        const message = JSON.parse(String(event.data));
        emit(socket, message);
        if (typeof opts.onMessage === "function") opts.onMessage(message);
      } catch (error) {
        console.warn("[DARKZ GAME] mensagem inválida", error);
      }
    });
    if (typeof opts.onClose === "function") socket.addEventListener("close", opts.onClose);
    if (typeof opts.onError === "function") socket.addEventListener("error", opts.onError);
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        try { socket.close(); } catch {}
        reject(new Error("Tempo esgotado ao conectar à sala."));
      }, 10000);
      socket.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
      socket.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("Falha no WebSocket da sala.")); }, { once: true });
    });
    const send = message => {
      if (socket.readyState !== WebSocket.OPEN) throw new Error("WebSocket não está conectado.");
      socket.send(JSON.stringify(message));
    };
    return Object.freeze({
      socket,
      on(type, callback) {
        if (typeof callback !== "function") throw new TypeError("callback precisa ser uma função.");
        const key = String(type);
        const set = map.get(key) || new Set();
        set.add(callback);
        map.set(key, set);
        return () => set.delete(callback);
      },
      ready: () => send({ type: "ready" }),
      ping: () => send({ type: "ping" }),
      input: (axisX, axisZ, jump = false, sprint = false) => send({
        type: "input",
        axisX: Math.max(-1, Math.min(1, Number(axisX) || 0)),
        axisZ: Math.max(-1, Math.min(1, Number(axisZ) || 0)),
        jump: jump === true,
        sprint: sprint === true,
      }),
      chat: body => send({ type: "chat", body: String(body || "").slice(0, 180) }),
      sendToServer: (channel, payload) => send({ type: "script", channel: String(channel), payload: payload ?? null }),
      close: (code = 1000, reason = "Client closed") => socket.close(code, reason),
    });
  }

  root.DARKZ_GAME = Object.freeze({ connect });
})(window);
