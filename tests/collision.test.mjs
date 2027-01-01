import test from 'node:test';
import assert from 'node:assert/strict';

import {
  circleHitsObstacle,
  circlesOverlap,
  clampMagnitude,
  normalizeVector,
  resolveBounds,
  resolveCircleObstacle,
  resolveObstacles,
} from '../src/collision.js';

test('circlesOverlap detects touching and overlapping circles', () => {
  assert.equal(circlesOverlap({ x: 0, y: 0 }, 10, { x: 15, y: 0 }, 5), true);
  assert.equal(circlesOverlap({ x: 0, y: 0 }, 10, { x: 16, y: 0 }, 5), false);
  assert.equal(circlesOverlap({ x: 0, y: 0 }, 10, { x: 3, y: 4 }, 6), true);
  assert.equal(circlesOverlap({ x: -5, y: -5 }, 4, { x: 5, y: 5 }, 4), false);
});

test('clampMagnitude preserves direction and caps length', () => {
  const untouched = clampMagnitude(3, 4, 10);
  assert.deepEqual(untouched, { x: 3, y: 4 });
  const capped = clampMagnitude(6, 8, 5);
  assert.ok(Math.abs(Math.hypot(capped.x, capped.y) - 5) < 1e-9);
  assert.ok(Math.abs(capped.x - 3) < 1e-9 && Math.abs(capped.y - 4) < 1e-9);
  assert.deepEqual(clampMagnitude(0, 0, 5), { x: 0, y: 0 });
  assert.deepEqual(clampMagnitude(-1e-12, 0, 5), { x: -1e-12, y: 0 });
});

test('normalizeVector returns unit direction and magnitude', () => {
  const normalized = normalizeVector(3, 4);
  assert.equal(normalized.x, 0.6);
  assert.equal(normalized.y, 0.8);
  assert.equal(normalized.magnitude, 5);
  assert.deepEqual(normalizeVector(0, 0), { x: 0, y: 0, magnitude: 0 });
});

test('circleHitsObstacle supports circles and rectangles', () => {
  const circle = { kind: 'circle', x: 100, y: 100, r: 40 };
  assert.equal(circleHitsObstacle(149, 100, 10, circle), true);
  assert.equal(circleHitsObstacle(150, 100, 10, circle), false);
  assert.equal(circleHitsObstacle(151, 100, 10, circle), false);
  assert.equal(circleHitsObstacle(100, 100, 1, circle), true);
  const rect = { kind: 'rect', x: 0, y: 0, w: 50, h: 50 };
  assert.equal(circleHitsObstacle(55, 25, 6, rect), true);
  assert.equal(circleHitsObstacle(57, 25, 6, rect), false);
  assert.equal(circleHitsObstacle(25, 25, 1, rect), true);
  assert.equal(circleHitsObstacle(25, 25, 1, null), false);
});

test('resolveBounds clamps entities to the world and reports axes', () => {
  const entity = { x: -10, y: 20 };
  let hit = resolveBounds(entity, 20, 800, 600);
  assert.deepEqual(hit, { hitX: true, hitY: false });
  assert.equal(entity.x, 20);
  assert.equal(entity.y, 20);

  entity.x = 900;
  entity.y = -5;
  hit = resolveBounds(entity, 20, 800, 600);
  assert.deepEqual(hit, { hitX: true, hitY: true });
  assert.equal(entity.x, 780);
  assert.equal(entity.y, 20);

  entity.x = 400;
  entity.y = 700;
  hit = resolveBounds(entity, 20, 800, 600);
  assert.deepEqual(hit, { hitX: false, hitY: true });
  assert.equal(entity.y, 580);

  entity.x = 400;
  entity.y = 300;
  assert.deepEqual(resolveBounds(entity, 20, 800, 600), { hitX: false, hitY: false });
});

test('resolveCircleObstacle pushes circles out and cancels inward velocity', () => {
  const obstacle = { kind: 'circle', x: 100, y: 100, r: 50 };
  const entity = { x: 140, y: 100, vx: -120, vy: 0 };
  assert.equal(resolveCircleObstacle(entity, 20, obstacle), true);
  assert.ok(Math.abs(entity.x - 170) < 0.02);
  assert.ok(Math.abs(entity.y - 100) < 1e-9);
  assert.ok(Math.abs(entity.vx) < 1e-9);

  // Outward moving entity keeps its velocity.
  entity.x = 160;
  entity.vx = 200;
  resolveCircleObstacle(entity, 20, obstacle);
  assert.ok(Math.abs(entity.x - 170) < 0.02);
  assert.equal(entity.vx, 200);

  // Overlapping from the left.
  const left = { x: 60, y: 100, vx: 80, vy: 0 };
  resolveCircleObstacle(left, 20, obstacle);
  assert.ok(Math.abs(left.x - 30) < 0.02);

  // Exact center overlap gets a deterministic push.
  const centered = { x: 100, y: 100, vx: 0, vy: 0 };
  resolveCircleObstacle(centered, 20, obstacle);
  assert.ok(centered.x > 170);
  assert.ok(Math.abs(centered.y - 100) < 1e-9);

  // No overlap leaves entity untouched.
  const clear = { x: 400, y: 400, vx: 5, vy: 5 };
  assert.equal(resolveCircleObstacle(clear, 20, obstacle), false);
  assert.deepEqual(clear, { x: 400, y: 400, vx: 5, vy: 5 });
});

test('resolveCircleObstacle can add bounce with restitution', () => {
  const obstacle = { x: 0, y: 0, r: 10 };
  const entity = { x: 19, y: 0, vx: -10, vy: 0 };
  resolveCircleObstacle(entity, 10, obstacle, 0.5);
  assert.ok(entity.vx > 0);
  assert.ok(Math.abs(entity.vx - 5) < 1e-6);

  // Exactly touching counts as resting, not bouncing.
  const resting = { x: 20, y: 0, vx: -10, vy: 0 };
  assert.equal(resolveCircleObstacle(resting, 10, obstacle, 0.5), false);
  assert.equal(resting.vx, -10);
});

test('resolveObstacles visits only circle obstacles and reports collisions', () => {
  const obstacles = [
    { kind: 'circle', x: 100, y: 100, r: 30 },
    { kind: 'rect', x: 0, y: 0, w: 50, h: 50 },
    { kind: 'circle', x: 300, y: 100, r: 30 },
  ];
  const entity = { x: 125, y: 100, vx: 0, vy: 0 };
  assert.equal(resolveObstacles(entity, 10, obstacles), true);
  assert.ok(Math.abs(entity.x - 140) < 0.02);
  const quiet = { x: 200, y: 200, vx: 0, vy: 0 };
  assert.equal(resolveObstacles(quiet, 10, obstacles), false);
  assert.equal(resolveObstacles(quiet, 10, null), false);
});
