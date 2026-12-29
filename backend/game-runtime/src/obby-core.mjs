export const OBBY_SLUG = "darkz-obby";
export const OBBY_PROJECT_ID = "00000000-0000-4000-8000-000000000001";
export const OBBY_SPAWN = Object.freeze({ x: 0, y: 0, z: 0 });
export const OBBY_PLATFORMS = Object.freeze([
  { id: "start", x: 0, y: 0, z: 0, w: 14, d: 12 },
  { id: "step-1", x: 0, y: 0.5, z: 13, w: 5, d: 5 },
  { id: "step-2", x: 5, y: 1, z: 21, w: 4.5, d: 4.5 },
  { id: "step-3", x: 10, y: 1.5, z: 29, w: 4.5, d: 4.5 },
  { id: "beam", x: 10, y: 2, z: 37, w: 6, d: 4 },
  { id: "step-4", x: 6, y: 2.7, z: 45, w: 4.5, d: 4.5 },
  { id: "step-5", x: 1.5, y: 3.4, z: 53, w: 4.5, d: 4.5 },
  { id: "checkpoint", x: 0, y: 4, z: 61, w: 9, d: 7 },
  { id: "finish-step", x: 3, y: 4.5, z: 69, w: 4.5, d: 4.5 },
  { id: "finish", x: 0, y: 5, z: 78, w: 14, d: 12 },
]);
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
function inside(x, z, platform, margin = 0.48) {
  return Math.abs(x - platform.x) <= platform.w / 2 - margin && Math.abs(z - platform.z) <= platform.d / 2 - margin;
}
export function createObbyPlayer(userId, username, now = Date.now()) {
  return { userId, username, ready: false, position: { ...OBBY_SPAWN }, velocityY: 0, grounded: true, checkpoint: 0, completed: false, joinedAt: now, lastInputAt: now, rateWindowStart: 0, rateCount: 0 };
}
export function applyObbyInput(player, input, nowMs) {
  const elapsed = clamp((nowMs - Number(player.lastInputAt || nowMs)) / 1000, 0, 0.05);
  const axisX = clamp(Number(input.axisX) || 0, -1, 1);
  const axisZ = clamp(Number(input.axisZ) || 0, -1, 1);
  const magnitude = Math.hypot(axisX, axisZ) || 1;
  const previous = player.position || { ...OBBY_SPAWN };
  const next = { x: previous.x + axisX / magnitude * 8.5 * elapsed, y: previous.y, z: previous.z + axisZ / magnitude * 8.5 * elapsed };
  let vy = Number(player.velocityY || 0);
  if (input.jump === true && player.grounded) { vy = 10.5; player.grounded = false; }
  const oldY = previous.y;
  vy = Math.max(-32, vy - 24 * elapsed);
  next.y = oldY + vy * elapsed;
  let landed = null;
  for (const platform of OBBY_PLATFORMS) {
    if (oldY >= platform.y - 0.03 && next.y <= platform.y && inside(next.x, next.z, platform)) {
      if (!landed || platform.y > landed.y) landed = platform;
    }
  }
  if (landed) { next.y = landed.y; vy = 0; player.grounded = true; }
  else player.grounded = false;
  player.position = { x: clamp(next.x, -24, 24), y: clamp(next.y, -40, 40), z: clamp(next.z, -8, 90) };
  player.velocityY = vy;
  if (player.position.y < -10) {
    const spawn = player.checkpoint ? OBBY_PLATFORMS.find(p => p.id === "checkpoint") : OBBY_PLATFORMS[0];
    player.position = { x: spawn.x, y: spawn.y, z: spawn.z };
    player.velocityY = 0;
    player.grounded = true;
  }
  const checkpoint = OBBY_PLATFORMS.find(p => p.id === "checkpoint");
  if (inside(player.position.x, player.position.z, checkpoint) && player.position.y >= checkpoint.y - 0.05) player.checkpoint = 1;
  const finish = OBBY_PLATFORMS.find(p => p.id === "finish");
  if (inside(player.position.x, player.position.z, finish) && player.position.y >= finish.y - 0.05) player.completed = true;
  player.lastInputAt = nowMs;
  return player.position;
}
export function publicObbyPlayer(player) {
  return { id: player.userId, username: player.username, ready: !!player.ready, position: player.position, grounded: player.grounded !== false, velocityY: Number(player.velocityY || 0), checkpoint: Number(player.checkpoint || 0), completed: !!player.completed };
}
