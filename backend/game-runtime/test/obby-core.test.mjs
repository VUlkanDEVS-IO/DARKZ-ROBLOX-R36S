import test from "node:test";
import assert from "node:assert/strict";
import { OBBY_SLUG, OBBY_PROJECT_ID, OBBY_PLATFORMS, createObbyPlayer, applyObbyInput, publicObbyPlayer } from "../src/obby-core.mjs";

test("Obby is a stable authenticated room identity with a bounded course", () => {
  assert.equal(OBBY_SLUG, "darkz-obby");
  assert.match(OBBY_PROJECT_ID, /^[a-f0-9-]{36}$/i);
  assert.ok(OBBY_PLATFORMS.length >= 9);
  assert.equal(OBBY_PLATFORMS.at(-1).id, "finish");
});

test("Obby server movement starts grounded and only jumps on a grounded player", () => {
  const player = createObbyPlayer("user-1", "parkour_player", 1000);
  assert.deepEqual(player.position, { x: 0, y: 0, z: 0 });
  applyObbyInput(player, { axisX: 0, axisZ: 0, jump: true }, 1050);
  assert.ok(player.position.y > 0);
  assert.equal(player.grounded, false);
  assert.equal(publicObbyPlayer(player).grounded, false);
  assert.ok(publicObbyPlayer(player).velocityY > 0);
  const y = player.position.y;
  applyObbyInput(player, { axisX: 0, axisZ: 0, jump: true }, 1100);
  assert.ok(player.position.y < y + 0.53);
});

test("Obby server detects checkpoint, finish and fall respawn", () => {
  const player = createObbyPlayer("user-2", "runner", 1000);
  player.position = { x: 0, y: 4, z: 61 };
  player.grounded = true;
  applyObbyInput(player, { axisX: 0, axisZ: 0 }, 1050);
  assert.equal(player.checkpoint, 1);
  player.position = { x: 0, y: -11, z: 40 };
  applyObbyInput(player, { axisX: 0, axisZ: 0 }, 1100);
  assert.deepEqual(player.position, { x: 0, y: 4, z: 61 });
  player.position = { x: 0, y: 5, z: 78 };
  applyObbyInput(player, { axisX: 0, axisZ: 0 }, 1150);
  assert.equal(player.completed, true);
  assert.equal(publicObbyPlayer(player).completed, true);
  assert.equal(publicObbyPlayer(player).grounded, true);
  assert.equal(publicObbyPlayer(player).velocityY, 0);
});
