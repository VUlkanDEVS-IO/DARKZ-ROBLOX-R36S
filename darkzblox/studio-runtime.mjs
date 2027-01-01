const PLAYER_ID = "local-player";

export function createMessageBridge({ playerIds = [PLAYER_ID] } = {}) {
  const clients = new Set(playerIds);
  const serverListeners = new Set();
  const clientListeners = new Map();
  let closed = false;

  const assertOpen = () => {
    if (closed) throw new Error("DARKZ runtime is closed.");
  };

  const subscribe = (set, callback) => {
    if (typeof callback !== "function") throw new TypeError("Message listener must be a function.");
    set.add(callback);
    return () => set.delete(callback);
  };

  return {
    onServerMessage(callback) {
      assertOpen();
      return subscribe(serverListeners, callback);
    },
    onClientMessage(callback, playerId = PLAYER_ID) {
      assertOpen();
      const listeners = clientListeners.get(playerId) || new Set();
      clientListeners.set(playerId, listeners);
      return subscribe(listeners, callback);
    },
    async clientSendToServer(playerId, channel, payload) {
      assertOpen();
      clients.add(String(playerId));
      for (const listener of [...serverListeners]) {
        await listener(String(playerId), String(channel), String(payload ?? ""));
      }
    },
    async serverSendToClient(playerId, channel, payload) {
      assertOpen();
      const listeners = clientListeners.get(String(playerId));
      if (!listeners) return;
      for (const listener of [...listeners]) {
        await listener(String(playerId), String(channel), String(payload ?? ""));
      }
    },
    async broadcast(channel, payload) {
      assertOpen();
      for (const playerId of clients) {
        await this.serverSendToClient(playerId, channel, payload);
      }
    },
    close() {
      closed = true;
      serverListeners.clear();
      clientListeners.clear();
      clients.clear();
    },
    get closed() {
      return closed;
    },
  };
}

function makeEnvironment(role, bridge, onLog, playerId) {
  const write = (level, args) => onLog("[" + role.toUpperCase() + "] " + (level ? level + " " : "") + args.map(value => String(value)).join("\t"));
  if (role === "server") {
    return {
      print: (...args) => write("", args),
      warn: (...args) => write("[WARN]", args),
      DARKZ: {
        role,
        OnClientMessage: callback => bridge.onServerMessage(callback),
        SendToClient: (target, channel, payload) => bridge.serverSendToClient(String(target), channel, payload),
        Broadcast: (channel, payload) => bridge.broadcast(channel, payload),
      },
    };
  }
  return {
    print: (...args) => write("", args),
    warn: (...args) => write("[WARN]", args),
    DARKZ: {
      role,
      OnServerMessage: callback => bridge.onClientMessage((_playerId, channel, payload) => callback(channel, payload), playerId),
      SendToServer: (channel, payload) => bridge.clientSendToServer(playerId, channel, payload),
      GetPlayerId: () => playerId,
    },
  };
}

async function runScripts(state, role, scripts, onLog) {
  const results = [];
  for (const script of scripts.filter(item => item.kind === role)) {
    try {
      const execute = state.loadstring(script.code || "", script.path || script.name || role + ".luau", true);
      if (typeof execute !== "function") throw new Error("Luau compiler did not return an executable chunk.");
      await execute();
      onLog("[" + role.toUpperCase() + "] " + (script.name || script.path || "script") + " executado.");
      results.push({ path: script.path, ok: true });
    } catch (error) {
      const message = error?.message || String(error);
      onLog("[" + role.toUpperCase() + "] ERRO em " + (script.path || script.name || "script") + ": " + message);
      results.push({ path: script.path, ok: false, error: message });
    }
  }
  return results;
}

export async function createStudioRuntime({ LuauState, scripts = [], onLog = () => {}, playerId = PLAYER_ID } = {}) {
  if (!LuauState?.createAsync) throw new TypeError("LuauState.createAsync is required.");
  const bridge = createMessageBridge({ playerIds: [playerId] });
  let serverState;
  let clientState;
  try {
    serverState = await LuauState.createAsync(makeEnvironment("server", bridge, onLog, playerId));
    clientState = await LuauState.createAsync(makeEnvironment("client", bridge, onLog, playerId));
    const serverResults = await runScripts(serverState, "server", scripts, onLog);
    const clientResults = await runScripts(clientState, "client", scripts, onLog);
    return {
      serverState,
      clientState,
      bridge,
      results: { server: serverResults, client: clientResults },
      async run(kind, script) {
        const target = kind === "server" ? serverState : clientState;
        return runScripts(target, kind, [script], onLog);
      },
      close() {
        bridge.close();
      },
    };
  } catch (error) {
    bridge.close();
    throw error;
  }
}
