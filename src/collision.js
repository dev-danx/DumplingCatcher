import { clamp } from './utils.js';

export function circlesOverlap(a, radiusA, b, radiusB) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const reach = radiusA + radiusB;
  return dx * dx + dy * dy <= reach * reach;
}

export function clampMagnitude(vx, vy, max) {
  const length = Math.hypot(vx, vy);
  if (length <= max || length < 1e-9) return { x: vx, y: vy };
  const factor = max / length;
  return { x: vx * factor, y: vy * factor };
}

export function normalizeVector(x, y) {
  const length = Math.hypot(x, y);
  if (length < 1e-9) return { x: 0, y: 0, magnitude: 0 };
  return { x: x / length, y: y / length, magnitude: length };
}

export function circleHitsObstacle(x, y, radius, obstacle) {
  if (!obstacle) return false;
  if (obstacle.kind === 'rect') {
    const closestX = clamp(x, obstacle.x, obstacle.x + obstacle.w);
    const closestY = clamp(y, obstacle.y, obstacle.y + obstacle.h);
    const dx = x - closestX;
    const dy = y - closestY;
    return dx * dx + dy * dy < radius * radius;
  }
  const dx = x - obstacle.x;
  const dy = y - obstacle.y;
  const reach = radius + obstacle.r;
  return dx * dx + dy * dy < reach * reach;
}

export function resolveBounds(entity, radius, width, height) {
  let hitX = false;
  let hitY = false;
  if (entity.x < radius) {
    entity.x = radius;
    hitX = true;
  } else if (entity.x > width - radius) {
    entity.x = width - radius;
    hitX = true;
  }
  if (entity.y < radius) {
    entity.y = radius;
    hitY = true;
  } else if (entity.y > height - radius) {
    entity.y = height - radius;
    hitY = true;
  }
  return { hitX, hitY };
}

export function resolveCircleObstacle(entity, radius, obstacle, restitution = 0) {
  const dx = entity.x - obstacle.x;
  const dy = entity.y - obstacle.y;
  const minimumDistance = radius + obstacle.r;
  const distanceSq = dx * dx + dy * dy;
  if (distanceSq >= minimumDistance * minimumDistance) return false;

  const distance = Math.sqrt(distanceSq);
  let nx;
  let ny;
  if (distance < 1e-6) {
    nx = 1;
    ny = 0;
  } else {
    nx = dx / distance;
    ny = dy / distance;
  }
  const push = minimumDistance - distance + 0.01;
  entity.x += nx * push;
  entity.y += ny * push;

  const vx = entity.vx ?? 0;
  const vy = entity.vy ?? 0;
  const inwardSpeed = vx * nx + vy * ny;
  if (inwardSpeed < 0) {
    const impulse = (1 + restitution) * inwardSpeed;
    entity.vx = vx - impulse * nx;
    entity.vy = vy - impulse * ny;
  }
  return true;
}

export function resolveObstacles(entity, radius, obstacles, restitution = 0) {
  let collided = false;
  if (!obstacles) return collided;
  for (const obstacle of obstacles) {
    if (obstacle.kind === 'rect') continue;
    if (resolveCircleObstacle(entity, radius, obstacle, restitution)) collided = true;
  }
  return collided;
}
