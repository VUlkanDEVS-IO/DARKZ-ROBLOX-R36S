export function screenHorizontalToWorld(value) {
  const axis = Math.max(-1, Math.min(1, Number(value) || 0));
  return axis === 0 ? 0 : -axis;
}