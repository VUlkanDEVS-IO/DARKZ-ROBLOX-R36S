import { COURSE } from "./obby-world.mjs";

export const OBBY_LOCAL_PLAYER_RADIUS = 0.52;
export const OBBY_VOID_DEATH_Y = -8;
export const OBBY_LASERS = Object.freeze([{x:0,y:3.18,z:35,half:3.25},{x:5,y:4.18,z:66,half:3.25},{x:10,y:8.05,z:153,half:2.65},{x:-10,y:12.05,z:207,half:2.65}]);
export const OBBY_LOCAL_WALK_SPEED = 8.5;
export const OBBY_LOCAL_RUN_SPEED = 13.5;
export const OBBY_LOCAL_JUMP_SPEED = 8;
export const OBBY_LOCAL_GRAVITY = 20;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const inside = (x, z, platform) =>
  Math.abs(x - platform.x) <= platform.w / 2 - OBBY_LOCAL_PLAYER_RADIUS &&
  Math.abs(z - platform.z) <= platform.d / 2 - OBBY_LOCAL_PLAYER_RADIUS;

function distanceToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq
    ? clamp(((px - ax) * dx + (pz - az) * dz) / lengthSq, 0, 1)
    : 0;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function hitLaser(position) { return OBBY_LASERS.some(l => Math.abs(position.z-l.z)<.48 && Math.abs(position.x-l.x)<l.half && Math.abs(position.y+1.05-l.y)<.68); }
function hitSpinner(position, elapsedSeconds) {
  const spinners = [
    { x: 0, y: 2, z: 55, half: 4.7, speed: 1.65 },
    { x: 5, y: 3, z: 77, half: 4.7, speed: -1.35 },
    { x: -6, y: 10, z: 194, half: 4.7, speed: 1.2 }
  ];
  for (const spinner of spinners) {
    if (Math.abs(position.y - spinner.y) > 0.95) continue;
    const angle = elapsedSeconds * spinner.speed;
    const dx = Math.cos(angle) * spinner.half;
    const dz = Math.sin(angle) * spinner.half;
    if (distanceToSegment(
      position.x, position.z,
      spinner.x - dx, spinner.z - dz,
      spinner.x + dx, spinner.z + dz
    ) < 0.72) return true;
  }
  return false;
}

/**
 * Advance the local preview using the same platform footprint, speeds,
 * jump/gravity and spinner hazards as the authoritative Obby server.
 * Mutates and returns the supplied player data object.
 */
export function stepOfflineObbyPlayer(player, input, deltaSeconds, elapsedSeconds = 0) {
  const dt = clamp(Number(deltaSeconds) || 0, 0, 0.05);
  const previous = player.position || { x: 0, y: 0, z: 0 };
  const axisX = clamp(Number(input.axisX) || 0, -1, 1);
  const axisZ = clamp(Number(input.axisZ) || 0, -1, 1);
  const magnitude = Math.hypot(axisX, axisZ);
  const inputMagnitude = Math.min(1, magnitude);
  const targetSpeed = inputMagnitude * (input.sprint ? OBBY_LOCAL_RUN_SPEED : OBBY_LOCAL_WALK_SPEED);
  const currentSpeed = Math.hypot(player.velocityX || 0, player.velocityZ || 0);
  const acceleration = targetSpeed > currentSpeed ? 56 : 68;
  const speed = currentSpeed < targetSpeed
    ? Math.min(targetSpeed, currentSpeed + acceleration * dt)
    : Math.max(targetSpeed, currentSpeed - acceleration * dt);
  const directionX = inputMagnitude > 0.01
    ? axisX / magnitude
    : currentSpeed > 0.001 ? (player.velocityX || 0) / currentSpeed : 0;
  const directionZ = inputMagnitude > 0.01
    ? axisZ / magnitude
    : currentSpeed > 0.001 ? (player.velocityZ || 0) / currentSpeed : 0;
  const velocityX = directionX * speed;
  const velocityZ = directionZ * speed;
  const next = {
    x: previous.x + velocityX * dt,
    y: previous.y,
    z: previous.z + velocityZ * dt
  };

  const wasGrounded = player.grounded === true;
  let velocityY = Number(player.velocityY) || 0;
  if (input.jump && wasGrounded) {
    velocityY = OBBY_LOCAL_JUMP_SPEED;
    player.grounded = false;
  }
  if (!wasGrounded || input.jump) velocityY = Math.max(-32, velocityY - OBBY_LOCAL_GRAVITY * dt);
  else velocityY = 0;
  next.y = previous.y + velocityY * dt;

  let landed = null;
  let landingX = next.x;
  let landingZ = next.z;
  for (const platform of COURSE) {
    const supported = wasGrounded && !input.jump &&
      Math.abs(previous.y - platform.y) <= 0.03 &&
      inside(next.x, next.z, platform);
    if (supported) {
      landed = platform;
      break;
    }
    if (velocityY <= 0 && previous.y >= platform.y - 0.03 && next.y <= platform.y) {
      const verticalTravel = previous.y - next.y;
      const t = verticalTravel > 1e-6
        ? clamp((previous.y - platform.y) / verticalTravel, 0, 1)
        : 1;
      const crossingX = previous.x + (next.x - previous.x) * t;
      const crossingZ = previous.z + (next.z - previous.z) * t;
      if (inside(crossingX, crossingZ, platform)) {
        landed = platform;
        landingX = crossingX;
        landingZ = crossingZ;
        break;
      }
    }
  }

  if (landed) {
    next.x = landingX;
    next.z = landingZ;
    next.y = landed.y;
    velocityY = 0;
    player.grounded = true;
  } else {
    player.grounded = false;
  }

  player.position = {
    x: clamp(next.x, -32, 32),
    y: clamp(next.y, -40, 40),
    z: clamp(next.z, -8, 290)
  };
  player.velocityX = player.position.x !== next.x ? 0 : velocityX;
  player.velocityZ = player.position.z !== next.z ? 0 : velocityZ;
  player.velocityY = velocityY;
  player.respawned = false;

  const checkpoints = COURSE.filter(platform => platform.theme === "checkpoint");
  const respawn = () => {
    const spawn = player.checkpoint > 0 ? checkpoints[player.checkpoint - 1] : COURSE[0];
    player.position = { x: spawn.x, y: spawn.y, z: spawn.z };
    player.velocityX = player.velocityY = player.velocityZ = 0;
    player.grounded = true;
    player.respawned = true;
  };

  const deathReason=player.position.y<OBBY_VOID_DEATH_Y?"void":hitSpinner(player.position,elapsedSeconds)?"spinner":hitLaser(player.position)?"laser":null;
  if(deathReason){player.deathReason=deathReason;player.deathCount=(Number(player.deathCount)||0)+1;respawn();}

  for (let i = 0; i < checkpoints.length; i++) {
    const checkpoint = checkpoints[i];
    if (inside(player.position.x, player.position.z, checkpoint) &&
        player.position.y >= checkpoint.y - 0.05) {
      player.checkpoint = Math.max(Number(player.checkpoint) || 0, i + 1);
    }
  }
  const finish = COURSE.find(platform => platform.id === "finish");
  if (inside(player.position.x, player.position.z, finish) &&
      player.position.y >= finish.y - 0.05) player.completed = true;

  return player;
}
