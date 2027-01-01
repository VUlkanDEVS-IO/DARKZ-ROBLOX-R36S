export function screenHorizontalToWorld(value) {
  const axis = Math.max(-1, Math.min(1, Number(value) || 0));
  return axis === 0 ? 0 : -axis;
}
export function applyRadialDeadzone(horizontal, forward, deadzone = .15) {
  let x = Math.max(-1, Math.min(1, Number(horizontal) || 0));
  let z = Math.max(-1, Math.min(1, Number(forward) || 0));
  const magnitude = Math.hypot(x, z);
  const threshold = Math.max(0, Math.min(.95, Number(deadzone) || 0));
  if (magnitude <= threshold) return { horizontal:0, forward:0 };
  const outputMagnitude = Math.min(1, (magnitude - threshold) / (1 - threshold));
  const scale = outputMagnitude / magnitude;
  return { horizontal:x * scale, forward:z * scale };
}
