import test from "node:test";
import assert from "node:assert/strict";
import { cameraHeadingFromYaw, cameraRelativeMovement, characterFacingYaw, clampCameraDistance, gamepadCameraDelta, isFirstPersonCamera, clampCameraPitch } from "../obby-camera.mjs";

test("camera heading is derived from the rig yaw, independent of follow-camera lag", () => {
  const headings = [
    [0, 0, 1],
    [Math.PI / 2, -1, 0],
    [Math.PI, 0, -1],
    [-Math.PI / 2, 1, 0],
  ];
  for (const [yaw, expectedX, expectedZ] of headings) {
    const heading = cameraHeadingFromYaw(yaw);
    assert.ok(Math.abs(heading.x - expectedX) < 1e-9);
    assert.ok(Math.abs(heading.z - expectedZ) < 1e-9);
  }
});

test("WASD moves along the camera horizontal forward/right axes", () => {
  const forward = cameraRelativeMovement(0, 1, 0, 1);
  assert.ok(Math.abs(forward.axisX) < 1e-9);
  assert.equal(forward.axisZ, 1);
  const right = cameraRelativeMovement(1, 0, 0, 1);
  assert.equal(right.axisX, -1);
  assert.equal(right.axisZ, 0);
  const rotatedForward = cameraRelativeMovement(0, 1, -1, 0);
  assert.equal(rotatedForward.axisX, -1);
  assert.ok(Math.abs(rotatedForward.axisZ) < 1e-9);
  const rotatedRight = cameraRelativeMovement(1, 0, -1, 0);
  assert.ok(Math.abs(rotatedRight.axisX) < 1e-9);
  assert.equal(rotatedRight.axisZ, -1);
  const oppositeForward = cameraRelativeMovement(0, 1, 0, -1);
  assert.equal(oppositeForward.axisX, 0);
  assert.equal(oppositeForward.axisZ, -1);
});

test("camera-relative movement and avatar AutoRotate agree on the same world direction", () => {
  const cameraHeadings = [[0,1],[-1,0],[0,-1],[1,0]];
  const inputs = [[0,1],[1,0],[0,-1],[-1,0],[.6,.8]];
  for (const [forwardX, forwardZ] of cameraHeadings) {
    for (const [x, z] of inputs) {
      const move = cameraRelativeMovement(x, z, forwardX, forwardZ);
      const yaw = characterFacingYaw(move.axisX, move.axisZ);
      assert.notEqual(yaw, null);
      const facingX = Math.sin(yaw);
      const facingZ = Math.cos(yaw);
      const dot = facingX * move.axisX + facingZ * move.axisZ;
      assert.ok(dot > .999999, "avatar faces exactly toward camera-relative world movement");
    }
  }
});

test("avatar AutoRotate faces the actual world movement vector and ignores near-zero drift", () => {
  assert.equal(characterFacingYaw(0, 1), 0);
  assert.equal(characterFacingYaw(-1, 0), -Math.PI / 2);
  assert.equal(characterFacingYaw(1, 0), Math.PI / 2);
  assert.ok(Math.abs(Math.abs(characterFacingYaw(0, -1)) - Math.PI) < 1e-9);
  assert.equal(characterFacingYaw(.02, .03), null);
});

test("camera zoom supports bounded third person and first person", () => {
  assert.equal(clampCameraDistance(-100), .25);
  assert.equal(clampCameraDistance(100), 22);
  assert.equal(clampCameraDistance(9), 9);
  assert.equal(isFirstPersonCamera(.25), true);
  assert.equal(isFirstPersonCamera(.85), true);
  assert.equal(isFirstPersonCamera(3), false);
});

test("camera pitch cannot flip upside down", () => {
  assert.equal(clampCameraPitch(-99), -.35);
  assert.equal(clampCameraPitch(99), 1.12);
});
test("right gamepad stick orbits the camera with a dead zone and frame-rate scaling", () => {
  const centered = gamepadCameraDelta(.1, -.1, 1 / 60);
  assert.deepEqual(centered, { yaw:0, pitch:0 });
  const look = gamepadCameraDelta(1, -1, 1 / 60);
  assert.ok(look.yaw < 0);
  assert.ok(look.pitch < 0);
  const doubleTime = gamepadCameraDelta(1, 0, 1 / 30);
  assert.ok(Math.abs(doubleTime.yaw - look.yaw * 2) < 1e-9);
  const bounded = gamepadCameraDelta(1, 1, 1);
  assert.ok(Math.abs(bounded.yaw) <= 2.7 * .05);
  assert.ok(Math.abs(bounded.pitch) <= 2 * .05);
});