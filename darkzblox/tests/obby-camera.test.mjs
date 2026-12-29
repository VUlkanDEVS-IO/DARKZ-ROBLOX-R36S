import test from "node:test";
import assert from "node:assert/strict";
import { cameraRelativeMovement, clampCameraDistance, gamepadCameraDelta, isFirstPersonCamera, clampCameraPitch } from "../obby-camera.mjs";

test("third-person camera-relative controls match the camera view", () => {
  const forward = cameraRelativeMovement(0, 1, 0);
  assert.ok(Math.abs(forward.axisX) < 1e-9);
  assert.equal(forward.axisZ, 1);
  const right = cameraRelativeMovement(1, 0, 0);
  assert.equal(right.axisX, -1);
  assert.equal(right.axisZ, 0);
  const rotatedForward = cameraRelativeMovement(0, 1, Math.PI / 2);
  assert.ok(Math.abs(rotatedForward.axisX + 1) < 1e-9);
  assert.ok(Math.abs(rotatedForward.axisZ) < 1e-9);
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