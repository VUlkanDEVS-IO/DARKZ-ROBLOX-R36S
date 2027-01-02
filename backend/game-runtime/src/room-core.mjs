export const ROOM_LIMITS = Object.freeze({
  maxPlayers: 8,
  maxMessageBytes: 4096,
  maxCustomPayloadBytes: 1024,
  messagesPerSecond: 60,
  moveSpeed: 6,
  jumpSpeed: 7,
  gravity: 18,
  maxDeltaSeconds: 0.05,
});

export function parseClientMessage(raw) {
  if (typeof raw !== "string" || new TextEncoder().encode(raw).byteLength > ROOM_LIMITS.maxMessageBytes) {
    return { ok: false, error: "message_too_large" };
  }
  let value;
  try { value = JSON.parse(raw); } catch { return { ok: false, error: "invalid_json" }; }
  if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.type !== "string") {
    return { ok: false, error: "invalid_message" };
  }
  if (!["ping", "ready", "input", "chat", "script"].includes(value.type)) {
    return { ok: false, error: "unsupported_message" };
  }
  if (value.type === "script") {
    if (typeof value.channel !== "string" || !/^[a-zA-Z0-9_.:-]{1,48}$/.test(value.channel)) {
      return { ok: false, error: "invalid_channel" };
    }
    const payload = JSON.stringify(value.payload ?? null);
    if (new TextEncoder().encode(payload).byteLength > ROOM_LIMITS.maxCustomPayloadBytes) {
      return { ok: false, error: "custom_payload_too_large" };
    }
  }
  if (value.type === "chat") {
    const body = String(value.body ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim();
    if (!body || body.length > 180) return { ok: false, error: "invalid_chat" };
    value.body = body;
  }
  return { ok: true, value };
}

export function updateRateWindow(player, nowMs, limit = ROOM_LIMITS.messagesPerSecond) {
  const start = Number(player.rateWindowStart || 0);
  if (nowMs - start >= 1000 || nowMs < start) {
    player.rateWindowStart = nowMs;
    player.rateCount = 0;
  }
  player.rateCount = Number(player.rateCount || 0) + 1;
  return player.rateCount <= limit;
}

export function applyAuthoritativeInput(player, input, nowMs) {
  const axisX = Math.max(-1, Math.min(1, Number(input.axisX) || 0));
  const axisZ = Math.max(-1, Math.min(1, Number(input.axisZ) || 0));
  const magnitude = Math.hypot(axisX, axisZ) || 1;
  const nx = axisX / magnitude;
  const nz = axisZ / magnitude;
  const previous = player.position || { x: 0, y: 0, z: 0 };
  const elapsed = Math.max(0, Math.min(ROOM_LIMITS.maxDeltaSeconds, (nowMs - Number(player.lastInputAt || nowMs)) / 1000));
  let vy = Number(player.velocityY || 0);
  if (input.jump === true && previous.y <= 0.001) vy = ROOM_LIMITS.jumpSpeed;
  vy = Math.max(-30, vy - ROOM_LIMITS.gravity * elapsed);
  const y = Math.max(0, previous.y + vy * elapsed);
  if (y === 0) vy = 0;
  player.position = {
    x: Math.max(-10000, Math.min(10000, previous.x + nx * ROOM_LIMITS.moveSpeed * elapsed)),
    y,
    z: Math.max(-10000, Math.min(10000, previous.z + nz * ROOM_LIMITS.moveSpeed * elapsed)),
  };
  player.velocityY = vy;
  player.lastInputAt = nowMs;
  return player.position;
}

export function safeJsonValue(value, maxBytes = ROOM_LIMITS.maxCustomPayloadBytes) {
  let encoded;
  try { encoded = JSON.stringify(value ?? null); } catch { return { ok: false, value: null }; }
  if (new TextEncoder().encode(encoded).byteLength > maxBytes) return { ok: false, value: null };
  let parsed;
  try { parsed = JSON.parse(encoded); } catch { return { ok: false, value: null }; }
  const inspect = (node, depth = 0) => {
    if (depth > 6) return false;
    if (node === null || typeof node === "string" || typeof node === "boolean") return true;
    if (typeof node === "number") return Number.isFinite(node);
    if (Array.isArray(node)) return node.length <= 64 && node.every(item => inspect(item, depth + 1));
    if (typeof node === "object") return Object.keys(node).length <= 64 &&
      Object.entries(node).every(([key, item]) => !["__proto__", "prototype", "constructor"].includes(key) && inspect(item, depth + 1));
    return false;
  };
  return inspect(parsed) ? { ok: true, value: parsed } : { ok: false, value: null };
}
