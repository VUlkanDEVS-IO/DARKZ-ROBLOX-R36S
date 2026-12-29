export function cameraRelativeMovement(horizontal, forward, yaw) {
  const x = Math.max(-1, Math.min(1, Number(horizontal) || 0));
  const z = Math.max(-1, Math.min(1, Number(forward) || 0));
  const angle = Number(yaw) || 0;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  let worldX = -x * cosine - z * sine;
  let worldZ = -x * sine + z * cosine;
  const magnitude = Math.hypot(worldX, worldZ);
  if (magnitude > 1) {
    worldX /= magnitude;
    worldZ /= magnitude;
  }
  return { axisX:worldX, axisZ:worldZ };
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