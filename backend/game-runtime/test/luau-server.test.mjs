import test from "node:test";
import assert from "node:assert/strict";
import { LuauState } from "luau-web";

test("real Luau VM executes a server script and dispatches client messages", async () => {
  const received = [];
  const outbound = [];
  const handlers = [];
  const state = await LuauState.createAsync({
    print: (...values) => outbound.push(values.map(String).join(" ")),
    DARKZ: {
      OnClientMessage: callback => handlers.push(callback),
      Broadcast: (channel, payload) => outbound.push([channel, payload]),
    },
  });
  try {
    const chunk = state.loadstring(
      'DARKZ.OnClientMessage(function(playerId, channel, payload)\n  print("SERVER", playerId, channel, payload)\n  DARKZ.Broadcast("reply", "ack:" .. payload)\nend)',
      "ServerScriptService/Main.server.luau",
      true,
    );
    await chunk();
    assert.equal(handlers.length, 1);
    await handlers[0]("user-123", "ping", "hello");
    assert.ok(outbound.some(line => line.includes("SERVER user-123 ping hello")));
    assert.ok(outbound.some(line => Array.isArray(line) && line[0] === "reply" && line[1] === "ack:hello"));
  } finally {
    state.destroy();
  }
});
