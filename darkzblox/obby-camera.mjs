export function cameraRelativeMovement(horizontal, forward, cameraForwardX, cameraForwardZ) {
  const x = Math.max(-1, Math.min(1, Number(horizontal) || 0));
  const z = Math.max(-1, Math.min(1, Number(forward) || 0));
  const length = Math.hypot(Number(cameraForwardX) || 0, Number(cameraForwardZ) || 0);
  const fx = length > 1e-6 ? cameraForwardX / length : 0;
  const fz = length > 1e-6 ? cameraForwardZ / length : -1;
  // right = forward x world-up
  const rightX = -fz;
  const rightZ = fx;
  let worldX = rightX * x + fx * z;
  let worldZ = rightZ * x + fz * z;
  const magnitude = Math.hypot(worldX, worldZ);
  if (magnitude > 1) { worldX /= magnitude; worldZ /= magnitude; }
  return { axisX:worldX, axisZ:worldZ };
}
export function characterFacingYaw(velocityX, velocityZ, deadzone = .1) {
  const x = Number(velocityX) || 0, z = Number(velocityZ) || 0;
  return Math.hypot(x, z) <= Math.max(0, Number(deadzone) || 0) ? null : Math.atan2(x, z);
}
export function clampCameraDistance(value) {
  const distance = Number(value);
  return Math.max(3, Math.min(15, Number.isFinite(distance) ? distance : 8));
}
export function isFirstPersonCamera(distance) { return Number(distance) <= 1; }
export function clampCameraPitch(value) {
  const pitch = Number(value);
  return Math.max(.05, Math.min(1.25, Number.isFinite(pitch) ? pitch : .22));
}
export function gamepadCameraDelta(horizontal, vertical, deltaSeconds) {
  const dt = Math.max(0, Math.min(.05, Number(deltaSeconds) || 0));
  // The caller applies the radial .15 deadzone once; preserve the filtered analog magnitude here.
  const x = Math.max(-1, Math.min(1, Number(horizontal) || 0));
  const y = Math.max(-1, Math.min(1, Number(vertical) || 0));
  return { yaw:x === 0 ? 0 : -x * 2.7 * dt, pitch:y === 0 ? 0 : y * 2.0 * dt };
}
