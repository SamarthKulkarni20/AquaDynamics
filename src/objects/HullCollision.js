// Horizontal capsule hull vs circular fixed structures. Units are metres/radians.
export function hullHitsCircle(x, z, yaw, obstacle, halfSegment = 5.3, hullRadius = 2.45) {
  const ux = Math.sin(yaw), uz = Math.cos(yaw);
  const dx = obstacle.x - x, dz = obstacle.z - z;
  const along = Math.max(-halfSegment, Math.min(halfSegment, dx * ux + dz * uz));
  const ex = dx - along * ux, ez = dz - along * uz;
  const r = obstacle.radius + hullRadius;
  return ex * ex + ez * ez <= r * r;
}
export function sweepHull(from, to, obstacles) {
  const dx = to.x - from.x, dz = to.z - from.z, dyaw = to.yaw - from.yaw;
  // Subdivide both translation and rotation. Conservative padding covers the
  // motion between samples at the normal simulation step sizes.
  const count = Math.max(1, Math.ceil((Math.hypot(dx, dz) + Math.abs(dyaw) * 7.75) / 0.20));
  let safe = 0;
  for (let i = 1; i <= count; i++) {
    const f = i / count;
    const x = from.x + dx * f, z = from.z + dz * f, yaw = from.yaw + dyaw * f;
    const hit = obstacles.find(o => hullHitsCircle(x, z, yaw, o));
    if (hit) return { x: from.x + dx * safe, z: from.z + dz * safe, yaw: from.yaw + dyaw * safe, hit: hit.name };
    safe = f;
  }
  return { x: to.x, z: to.z, yaw: to.yaw, hit: null };
}
