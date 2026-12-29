import test from "node:test";
import assert from "node:assert/strict";
import { OBBY_SLUG, OBBY_PROJECT_ID, OBBY_PLATFORMS, OBBY_WALK_SPEED, createObbyPlayer, applyObbyInput, publicObbyPlayer } from "../src/obby-core.mjs";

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

test("Obby analog movement scales speed and accelerates instead of snapping to full speed", () => {
  const light = createObbyPlayer("light", "careful", 1000);
  const full = createObbyPlayer("full", "runner", 1000);
  for (let frame = 1; frame <= 5; frame++) {
    const now = 1000 + frame * 50;
    applyObbyInput(light, { axisX:.2, axisZ:0 }, now);
    applyObbyInput(full, { axisX:1, axisZ:0 }, now);
  }
  assert.ok(light.velocityX > 0 && light.velocityX < full.velocityX);
  assert.ok(light.position.x > 0 && light.position.x < full.position.x);
  assert.ok(full.velocityX <= OBBY_WALK_SPEED);
});

test("Obby changes travel direction immediately without a vehicle-like turning radius", () => {
  const player = createObbyPlayer("steering", "free_path", 1000);
  player.velocityZ = OBBY_WALK_SPEED;
  player.position = { x:0, y:0, z:4 };
  applyObbyInput(player, { axisX:1, axisZ:0 }, 1050);
  assert.ok(player.velocityX > OBBY_WALK_SPEED - 1e-9, "the new rightward input controls the velocity direction immediately");
  assert.ok(Math.abs(player.velocityZ) < 1e-9, "old forward velocity must not keep the avatar in a wide arc");
  assert.ok(player.position.x > 0);
  assert.equal(player.position.z, 4);
});

test("Obby releases movement with braking and supports moving and jumping together", () => {
  const player = createObbyPlayer("combo", "combo_player", 1000);
  for (let frame = 1; frame <= 6; frame++) {
    applyObbyInput(player, { axisX:0, axisZ:1, jump:frame === 1 }, 1000 + frame * 50);
  }
  assert.ok(player.position.z > 0);
  assert.ok(player.position.y > 0);
  assert.equal(player.grounded, false);
  const speedBeforeRelease = Math.hypot(player.velocityX, player.velocityZ);
  for (let frame = 7; frame <= 16; frame++) {
    applyObbyInput(player, { axisX:0, axisZ:0 }, 1000 + frame * 50);
  }
  assert.ok(Math.hypot(player.velocityX, player.velocityZ) < speedBeforeRelease);
});

test("Obby can trace a freeform circle without being locked to a fixed turn axis", () => {
  const player = createObbyPlayer("circle", "freeform", 1000);
  player.velocityX = OBBY_WALK_SPEED;
  // Put the circle center at the middle of the spawn platform.
  player.position = { x:0, y:0, z:-4 };
  const start = { x:0, z:-4 };
  const steps = 32;
  for (let i = 0; i < steps; i++) {
    const angle = (i + 1) / steps * Math.PI * 2;
    applyObbyInput(player, { axisX:Math.cos(angle), axisZ:Math.sin(angle) }, 1000 + (i + 1) * 50);
  }
  assert.ok(Math.hypot(player.position.x - start.x, player.position.z - start.z) < .1,
    "a full continuous heading change should return close to its starting point");
});

test("Obby diagonal movement never exceeds the full movement speed", () => {
  const player = createObbyPlayer("diagonal", "diagonal_player", 1000);
  for (let frame = 1; frame <= 8; frame++) {
    applyObbyInput(player, { axisX:1, axisZ:1 }, 1000 + frame * 50);
  }
  assert.ok(Math.hypot(player.velocityX, player.velocityZ) <= OBBY_WALK_SPEED + 1e-9);
});

test("Obby uses the Roblox default Humanoid walking speed", () => {
  const player = createObbyPlayer("slow", "careful_player", 1000);
  for (let frame = 1; frame <= 15; frame++) {
    applyObbyInput(player, { axisX:1, axisZ:0 }, 1000 + frame * 50);
  }
  assert.ok(player.velocityX <= OBBY_WALK_SPEED + 1e-9);
  assert.ok(player.position.x <= OBBY_WALK_SPEED * .75, "a short lateral input should remain bounded by default Humanoid speed");
});
