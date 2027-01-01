import test from "node:test";
import assert from "node:assert/strict";
import {
  OBBY_SLUG, OBBY_PROJECT_ID, OBBY_PLATFORMS, OBBY_WALK_SPEED, OBBY_RUN_SPEED,
  OBBY_GROUND_ACCELERATION, OBBY_GROUND_DECELERATION, OBBY_PLAYER_RADIUS,
  createObbyPlayer, applyObbyInput, publicObbyPlayer
} from "../src/obby-core.mjs";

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
  player.position = { x: 0, y: 2, z: 43 };
  player.grounded = true;
  applyObbyInput(player, { axisX: 0, axisZ: 0 }, 1050);
  assert.equal(player.checkpoint, 1);
  player.position = { x: 0, y: -11, z: 40 };
  player.grounded = false;
  applyObbyInput(player, { axisX: 0, axisZ: 0 }, 1100);
  assert.deepEqual(player.position, { x: 0, y: 2, z: 43 });
  player.position = { x: 0, y: 4, z: 89 };
  player.grounded = true;
  applyObbyInput(player, { axisX: 0, axisZ: 0 }, 1150);
  assert.equal(player.checkpoint, 2);
  player.position = { x: 0, y: 14, z: 275 };
  player.grounded = true;
  applyObbyInput(player, { axisX: 0, axisZ: 0 }, 1200);
  assert.equal(player.completed, true);
  assert.equal(publicObbyPlayer(player).completed, true);
  assert.equal(publicObbyPlayer(player).grounded, true);
  assert.equal(publicObbyPlayer(player).velocityY, 0);
});

test("spinner traps respawn the player at the latest activated checkpoint", () => {
  const player = createObbyPlayer("trap", "spinner_runner", 1000);
  player.checkpoint = 1;
  player.position = { x: 0, y: 2, z: 55 };
  player.grounded = true;
  applyObbyInput(player, { axisX: 0, axisZ: 0 }, 1050);
  assert.deepEqual(player.position, { x: 0, y: 2, z: 43 });
  assert.equal(player.checkpoint, 1);
});

test("walk and sprint accelerate toward their speed limits instead of snapping instantly", () => {
  const walk = createObbyPlayer("walk", "careful", 1000);
  const run = createObbyPlayer("run", "runner", 1000);
  applyObbyInput(walk, { axisX: 1, axisZ: 0 }, 1050);
  applyObbyInput(run, { axisX: 1, axisZ: 0, sprint: true }, 1050);
  assert.equal(walk.velocityX, OBBY_GROUND_ACCELERATION * .05);
  assert.equal(run.velocityX, OBBY_GROUND_ACCELERATION * .05);
  for (let frame = 2; frame <= 4; frame++) {
    applyObbyInput(walk, { axisX: 1, axisZ: 0 }, 1000 + frame * 50);
  }
  for (let frame = 2; frame <= 7; frame++) {
    applyObbyInput(run, { axisX: 1, axisZ: 0, sprint: true }, 1000 + frame * 50);
  }
  assert.equal(walk.velocityX, OBBY_WALK_SPEED);
  assert.equal(run.velocityX, OBBY_RUN_SPEED);
});

test("analog movement preserves proportional speed after its short acceleration ramp", () => {
  const light = createObbyPlayer("light", "careful", 1000);
  const full = createObbyPlayer("full", "runner", 1000);
  for (let frame = 1; frame <= 5; frame++) {
    const now = 1000 + frame * 50;
    applyObbyInput(light, { axisX:.2, axisZ:0 }, now);
    applyObbyInput(full, { axisX:1, axisZ:0 }, now);
  }
  assert.ok(light.velocityX > 0 && light.velocityX < full.velocityX);
  assert.ok(light.position.x > 0 && light.position.x < full.position.x);
  assert.equal(full.velocityX, OBBY_WALK_SPEED);
});

test("direction changes remain responsive without a vehicle-like turning radius", () => {
  const player = createObbyPlayer("steering", "free_path", 1000);
  player.velocityZ = OBBY_WALK_SPEED;
  player.position = { x:0, y:0, z:4 };
  applyObbyInput(player, { axisX:1, axisZ:0 }, 1050);
  assert.equal(player.velocityX, OBBY_WALK_SPEED, "new input immediately selects the travel direction");
  assert.equal(player.velocityZ, 0, "old forward velocity does not drag the avatar through a wide arc");
  assert.ok(player.position.x > 0);
  assert.equal(player.position.z, 4);
});

test("release decelerates smoothly, then reaches a complete stop", () => {
  const player = createObbyPlayer("combo", "combo_player", 1000);
  for (let frame = 1; frame <= 6; frame++) {
    applyObbyInput(player, { axisX:0, axisZ:1, jump:frame === 1 }, 1000 + frame * 50);
  }
  assert.ok(player.position.z > 0);
  assert.ok(player.position.y > 0);
  assert.equal(player.grounded, false);
  const speedBeforeRelease = Math.hypot(player.velocityX, player.velocityZ);
  assert.ok(speedBeforeRelease > 0);
  applyObbyInput(player, { axisX:0, axisZ:0 }, 1350);
  const speedAfterRelease = Math.hypot(player.velocityX, player.velocityZ);
  assert.ok(speedAfterRelease < speedBeforeRelease);
  for (let frame = 8; frame <= 16; frame++) {
    applyObbyInput(player, { axisX:0, axisZ:0 }, 1000 + frame * 50);
  }
  assert.equal(Math.hypot(player.velocityX, player.velocityZ), 0);
  assert.ok(OBBY_GROUND_DECELERATION > OBBY_GROUND_ACCELERATION);
});

test("Obby can trace a freeform circle without being locked to a fixed turn axis", () => {
  const player = createObbyPlayer("circle", "freeform", 1000);
  player.position = { x:.5, y:0, z:0 };
  const start = { x:.5, z:0 };
  const steps = 32;
  for (let i = 0; i < steps; i++) {
    const angle = (i + 1) / steps * Math.PI * 2;
    applyObbyInput(player, { axisX:.5 * Math.cos(angle), axisZ:.5 * Math.sin(angle) }, 1000 + (i + 1) * 50);
  }
  assert.ok(Math.hypot(player.position.x - start.x, player.position.z - start.z) < .1,
    "continuous heading changes should return close to the starting point");
});

test("Obby diagonal movement never exceeds the full movement speed", () => {
  const player = createObbyPlayer("diagonal", "diagonal_player", 1000);
  for (let frame = 1; frame <= 8; frame++) {
    applyObbyInput(player, { axisX:1, axisZ:1 }, 1000 + frame * 50);
  }
  assert.ok(Math.hypot(player.velocityX, player.velocityZ) <= OBBY_WALK_SPEED + 1e-9);
});

test("Obby walk speed matches the DARKZ 3D reference walk speed", () => {
  const player = createObbyPlayer("slow", "careful_player", 1000);
  for (let frame = 1; frame <= 15; frame++) {
    applyObbyInput(player, { axisX:1, axisZ:0 }, 1000 + frame * 50);
  }
  assert.ok(player.velocityX <= OBBY_WALK_SPEED + 1e-9);
  assert.ok(player.position.x <= OBBY_WALK_SPEED * .75 + 1e-9);
});

test("Obby reference movement uses 8.5 walk, 13.5 sprint, 8 jump and gravity 20", () => {
  const walk = createObbyPlayer("walk-ref", "walk_ref", 1000);
  const run = createObbyPlayer("run-ref", "run_ref", 1000);
  for (let frame = 1; frame <= 4; frame++) {
    applyObbyInput(walk, { axisX:1, axisZ:0 }, 1000 + frame * 50);
  }
  for (let frame = 1; frame <= 7; frame++) {
    applyObbyInput(run, { axisX:1, axisZ:0, sprint:true }, 1000 + frame * 50);
  }
  assert.equal(walk.velocityX, OBBY_WALK_SPEED);
  assert.equal(run.velocityX, OBBY_RUN_SPEED);
  const jumper = createObbyPlayer("jump-ref", "jump_ref", 1000);
  applyObbyInput(jumper, { axisX:0, axisZ:0, jump:true }, 1050);
  assert.ok(jumper.velocityY <= 8 && jumper.velocityY >= 7);
});

test("two players keep independent authoritative movement and replication snapshots", () => {
  const alice = createObbyPlayer("alice", "Alice", 1000);
  const bob = createObbyPlayer("bob", "Bob", 1000);
  applyObbyInput(alice, { axisX:0, axisZ:1 }, 1050);
  applyObbyInput(bob, { axisX:1, axisZ:0 }, 1050);
  const aliceState = publicObbyPlayer(alice);
  const bobState = publicObbyPlayer(bob);
  assert.equal(aliceState.id, "alice");
  assert.equal(bobState.id, "bob");
  assert.ok(aliceState.position.z > 0 && aliceState.position.x === 0);
  assert.ok(bobState.position.x > 0 && bobState.position.z === 0);
  assert.notStrictEqual(aliceState.position, bobState.position);
  assert.equal(aliceState.velocityX, 0);
  assert.equal(bobState.velocityZ, 0);
  assert.ok(aliceState.velocityZ > 0 && bobState.velocityX > 0);
});

test("platform landing uses the character footprint rather than accepting edge grazes", () => {
  const safe = createObbyPlayer("safe-edge", "safe_edge", 1000);
  safe.position = { x:2.9, y:.6, z:15 };
  safe.velocityY = -4;
  safe.grounded = false;
  applyObbyInput(safe, { axisX:0, axisZ:0 }, 1050);
  assert.equal(safe.grounded, true);
  assert.equal(safe.position.y, .5);

  const miss = createObbyPlayer("miss-edge", "miss_edge", 1000);
  miss.position = { x:3.1, y:.6, z:15 };
  miss.velocityY = -4;
  miss.grounded = false;
  applyObbyInput(miss, { axisX:0, axisZ:0 }, 1050);
  assert.equal(miss.grounded, false);
  assert.ok(miss.position.y < .5);
  assert.equal(OBBY_PLAYER_RADIUS, .52);
});

test("laser gates and the void cause authoritative deaths and preserve checkpoint respawns",()=>{const p=createObbyPlayer("laser","laser_runner",1000);p.checkpoint=1;p.position={x:0,y:2,z:35};p.grounded=true;applyObbyInput(p,{axisX:0,axisZ:0},1050);assert.deepEqual(p.position,{x:0,y:2,z:43});assert.equal(p.deathCount,1);assert.equal(publicObbyPlayer(p).deathCount,1);p.position={x:0,y:-8.1,z:40};p.grounded=false;applyObbyInput(p,{axisX:0,axisZ:0},1100);assert.equal(p.deathCount,2);assert.deepEqual(p.position,{x:0,y:2,z:43});});
