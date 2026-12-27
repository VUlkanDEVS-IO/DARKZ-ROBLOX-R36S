import test from "node:test";
import assert from "node:assert/strict";
import {
  applyAuthoritativeInput,
  parseClientMessage,
  safeJsonValue,
  updateRateWindow,
} from "../src/room-core.mjs";

test("rejects malformed, oversized and unsupported client messages", () => {
  assert.equal(parseClientMessage("{").error, "invalid_json");
  assert.equal(parseClientMessage(JSON.stringify({ type: "teleport", x: 100 })).error, "unsupported_message");
  assert.equal(parseClientMessage("x".repeat(5000)).error, "message_too_large");
});

test("accepts only bounded script channels and payloads", () => {
  assert.equal(parseClientMessage(JSON.stringify({ type: "script", channel: "inventory:use", payload: { item: "key" } })).ok, true);
  assert.equal(parseClientMessage(JSON.stringify({ type: "script", channel: "../admin", payload: {} })).error, "invalid_channel");
  assert.equal(parseClientMessage(JSON.stringify({ type: "script", channel: "ok", payload: "x".repeat(2000) })).error, "custom_payload_too_large");
});

test("movement is server calculated and bounded; client cannot submit coordinates", () => {
  const player = { position: { x: 0, y: 0, z: 0 }, velocityY: 0, lastInputAt: 1000 };
  const result = applyAuthoritativeInput(player, { axisX: 1, axisZ: 1, jump: true, x: 999999 }, 1050);
  assert.ok(result.x > 0 && result.z > 0);
  assert.ok(result.x < 1 && result.z < 1);
  assert.ok(result.y > 0);
  assert.equal(Object.hasOwn(player.position, "teleport"), false);
});

test("rate window enforces per-socket message limits", () => {
  const player = {};
  for (let i = 0; i < 30; i++) assert.equal(updateRateWindow(player, 1000), true);
  assert.equal(updateRateWindow(player, 1000), false);
  assert.equal(updateRateWindow(player, 2000), true);
});

test("server payload rejects prototype keys and non-JSON values", () => {
  assert.equal(safeJsonValue({ ok: true }).ok, true);
  assert.equal(safeJsonValue({ ["__proto__"]: { polluted: true } }).ok, false);
  assert.equal(safeJsonValue("x".repeat(3000)).ok, false);
});
