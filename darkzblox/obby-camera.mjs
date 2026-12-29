export function cameraHeadingFromYaw(yaw) {
  const angle = Number(yaw) || 0;
  const x = -Math.sin(angle);
  const z = Math.cos(angle);
  return { x:Math.abs(x) < 1e-12 ? 0 : x, z:Math.abs(z) < 1e-12 ? 0 : z };
}

export function cameraRelativeMovement(horizontal, forward, cameraForwardX, cameraForwardZ) {
  const x = Math.max(-1, Math.min(1, Number(horizontal) || 0));
  const z = Math.max(-1, Math.min(1, Number(forward) || 0));
  const forwardLength = Math.hypot(Number(cameraForwardX) || 0, Number(cameraForwardZ) || 0);
  const fx = forwardLength > 1e-6 ? cameraForwardX / forwardLength : 0;
  const fz = forwardLength > 1e-6 ? cameraForwardZ / forwardLength : 1;
  // Screen-right is perpendicular to camera-forward on the horizontal plane.
  const rightX = -fz;
  const rightZ = fx;
  let worldX = rightX * x + fx * z;
  let worldZ = rightZ * x + fz * z;
  const magnitude = Math.hypot(worldX, worldZ);
  if (magnitude > 1) {
    worldX /= magnitude;
    worldZ /= magnitude;
  }
  return { axisX:worldX, axisZ:worldZ };
}

export function characterFacingYaw(velocityX, velocityZ, deadzone = .12) {
  const x = Number(velocityX) || 0;
  const z = Number(velocityZ) || 0;
  return Math.hypot(x, z) <= Math.max(0, Number(deadzone) || 0) ? null : Math.atan2(x, z);
}
export function clampCameraDistance(value) {
  const distance = Number(value);
  return Math.max(0.25, Math.min(22, Number.isFinite(distance) ? distance : 9));
}
export function isFirstPersonCamera(distance) {
  return clampCameraDistance(distance) <= 0.85;
}
export function clampCameraPitch(value) {
  return Math.max(-0.35, Math.min(1.12, Number(value) || 0));
}
export function gamepadCameraDelta(horizontal, vertical, deltaSeconds) {
  const dt = Math.max(0, Math.min(.05, Number(deltaSeconds) || 0));
  const x = Math.abs(Number(horizontal) || 0) > .13 ? Math.max(-1, Math.min(1, Number(horizontal))) : 0;
  const y = Math.abs(Number(vertical) || 0) > .13 ? Math.max(-1, Math.min(1, Number(vertical))) : 0;
  return { yaw:x === 0 ? 0 : -x * 2.7 * dt, pitch:y * 2.0 * dt };
}