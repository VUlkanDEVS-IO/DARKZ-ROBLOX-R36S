import test from "node:test";
import assert from "node:assert/strict";
import {
  stepOfflineObbyPlayer,
  OBBY_LOCAL_PLAYER_RADIUS
} from "../../../darkzblox/obby-physics.mjs";

function player(overrides = {}) {
  return {
    position: { x: 0, y: 0, z: 0 },
    velocityX: 0, velocityY: 0, velocityZ: 0,
    grounded: true, checkpoint: 0, completed: false,
    ...overrides
  };
}

test("offline preview lands on raised platforms using the same player footprint", () => {
  const safe = player({
    position: { x: 0, y: 0.6, z: 15 },
    velocityY: -4, grounded: false
  });
  stepOfflineObbyPlayer(safe, {}, 0.05, 10);
  assert.equal(safe.grounded, true);
  assert.equal(safe.position.y, 0.5);

  const miss = player({
    position: { x: 3.2, y: 0.6, z: 15 },
    velocityY: -4, grounded: false
  });
  stepOfflineObbyPlayer(miss, {}, 0.05, 10);
  assert.equal(miss.grounded, false);
  assert.ok(miss.position.y < 0.5);
  assert.equal(OBBY_LOCAL_PLAYER_RADIUS, 0.52);
});

test("offline preview preserves walk and sprint speed caps", () => {
  const walk = player();
  const run = player();
  for (let frame = 1; frame <= 4; frame++) {
    stepOfflineObbyPlayer(walk, { axisX: 1 }, 0.05, frame * 0.05);
  }
  for (let frame = 1; frame <= 7; frame++) {
    stepOfflineObbyPlayer(run, { axisX: 1, sprint: true }, 0.05, frame * 0.05);
  }
  assert.equal(walk.velocityX, 8.5);
  assert.equal(run.velocityX, 13.5);
});

test("offline preview activates checkpoints and respawns there after a fall", () => {
  const runner = player({
    position: { x: 0, y: 2, z: 43 },
    grounded: true
  });
  stepOfflineObbyPlayer(runner, {}, 0.05, 1);
  assert.equal(runner.checkpoint, 1);

  runner.position = { x: 0, y: -11, z: 40 };
  runner.grounded = false;
  stepOfflineObbyPlayer(runner, {}, 0.05, 1.05);
  assert.deepEqual(runner.position, { x: 0, y: 2, z: 43 });
  assert.equal(runner.grounded, true);
  assert.equal(runner.respawned, true);
});

test("offline preview uses the same rotating spinner kill zones", () => {
  const trapped = player({
    position: { x: 0, y: 2, z: 55 },
    grounded: true,
    checkpoint: 1
  });
  stepOfflineObbyPlayer(trapped, {}, 0.05, 0);
  assert.deepEqual(trapped.position, { x: 0, y: 2, z: 43 });
  assert.equal(trapped.respawned, true);
});

test("offline preview marks the finish platform as completed", () => {
  const winner = player({
    position: { x: 0, y: 14, z: 275 },
    grounded: true
  });
  stepOfflineObbyPlayer(winner, {}, 0.05, 4);
  assert.equal(winner.completed, true);
});

import {
  OBBY_PLATFORMS,
  createObbyPlayer,
  applyObbyInput
} from "../src/obby-core.mjs";
import { COURSE } from "../../../darkzblox/obby-world.mjs";

test("rendered course and authoritative server use identical platform bounds", () => {
  assert.equal(COURSE.length, OBBY_PLATFORMS.length);
  for (let i = 0; i < COURSE.length; i++) {
    const visual = COURSE[i];
    const physics = OBBY_PLATFORMS[i];
    for (const key of ["id", "x", "y", "z", "w", "d"]) {
      assert.equal(visual[key], physics[key], `platform ${visual.id} ${key}`);
    }
  }
});

test("offline preview physics stays in lockstep with authoritative server physics", () => {
  const server = createObbyPlayer("server-parity", "server_parity", 1000);
  const local = {
    position: { ...server.position },
    velocityX: 0, velocityY: 0, velocityZ: 0,
    grounded: true, checkpoint: 0, completed: false
  };
  const inputs = [
    { axisX: 0, axisZ: 1, jump: true },
    { axisX: 0, axisZ: 1 },
    { axisX: 0.5, axisZ: 1 },
    { axisX: 0, axisZ: 1 },
    { axisX: 0, axisZ: 0 },
    { axisX: 0, axisZ: 0 },
    { axisX: 0, axisZ: 0 }
  ];
  for (let i = 0; i < inputs.length; i++) {
    const now = 1000 + (i + 1) * 50;
    applyObbyInput(server, inputs[i], now);
    stepOfflineObbyPlayer(local, {
      ...inputs[i],
      sprint: false
    }, 0.05, now / 1000);
    for (const key of ["x", "y", "z"]) {
      assert.ok(Math.abs(server.position[key] - local.position[key]) < 1e-9,
        `frame ${i + 1} position.${key} should match`);
    }
    assert.equal(local.grounded, server.grounded);
    assert.equal(local.checkpoint, server.checkpoint);
  }
});

test("offline preview dies to laser gates and the void, with a visible death counter",()=>{const p=player({position:{x:0,y:2,z:35},checkpoint:1});stepOfflineObbyPlayer(p,{},.05,1);assert.deepEqual(p.position,{x:0,y:2,z:43});assert.equal(p.deathCount,1);p.position={x:0,y:-8.1,z:40};p.grounded=false;stepOfflineObbyPlayer(p,{},.05,1.05);assert.equal(p.deathCount,2);assert.equal(p.respawned,true);});
