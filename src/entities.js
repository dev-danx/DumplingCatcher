import { SPECIES, TUNING } from './config.js';
import {
  circlesOverlap,
  clampMagnitude,
  normalizeVector,
  resolveBounds,
  resolveCircleObstacle,
} from './collision.js';
import { TAU, clamp } from './utils.js';

const DETECT_RANGE = 185;
const FLEE_DURATION = 0.58;
const TIRED_DURATION = 1.15;
const DASH_WINDUP = 0.36;
const DASH_DURATION = 0.38;
const ORBIT_MIN_RADIUS = 42;
const ORBIT_MAX_RADIUS = 58;
const ORBIT_DRIFT = 10;

let nextDumplingId = 1;

export function createPlayer(zone, options = {}) {
  return {
    x: options.x ?? 300,
    y: options.y ?? zone.height / 2,
    vx: 0,
    vy: 0,
    radius: TUNING.playerRadius,
    facing: 1,
    walkPhase: 0,
    animTime: 0,
    moving: false,
    capturePulse: 0,
    captureCooldown: 0,
  };
}

export function updatePlayer(player, movement, dt, zone) {
  if (!Number.isFinite(dt) || dt <= 0) return;
  const inputX = clamp(movement?.x ?? 0, -1, 1);
  const inputY = clamp(movement?.y ?? 0, -1, 1);
  const magnitude = Math.hypot(inputX, inputY);
  const moving = magnitude > 0.06;
  const targetVx = moving ? inputX * TUNING.playerMaxSpeed : 0;
  const targetVy = moving ? inputY * TUNING.playerMaxSpeed : 0;
  const response = moving ? TUNING.playerResponse : TUNING.playerStopResponse;
  const blend = 1 - Math.exp(-response * dt);
  player.vx += (targetVx - player.vx) * blend;
  player.vy += (targetVy - player.vy) * blend;
  if (!moving && Math.hypot(player.vx, player.vy) < 3) {
    player.vx = 0;
    player.vy = 0;
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  const boundsHit = resolveBounds(player, player.radius, zone.width, zone.height);
  if (boundsHit.hitX) player.vx = 0;
  if (boundsHit.hitY) player.vy = 0;

  for (const obstacle of zone.obstacles) {
    if (obstacle.kind === 'rect') continue;
    resolveCircleObstacle(player, player.radius, obstacle, 0);
  }

  const speed = Math.hypot(player.vx, player.vy);
  player.moving = speed > 20;
  player.animTime += dt;
  player.capturePulse = Math.max(0, player.capturePulse - dt * 4.2);
  player.captureCooldown = Math.max(0, player.captureCooldown - dt);
  if (player.moving) {
    player.walkPhase += dt * (5 + (speed / TUNING.playerMaxSpeed) * 8);
  } else {
    player.walkPhase += dt * 1.6;
  }
  if (Math.abs(player.vx) > 14 || Math.abs(inputX) > 0.2 && Math.abs(player.vy) < 30) {
    if (Math.abs(player.vx) > 14) player.facing = player.vx < 0 ? -1 : 1;
    else if (Math.abs(inputX) > 0.2) player.facing = inputX < 0 ? -1 : 1;
  }
}

function createBehaviorState(species, rng, x, y) {
  const angle = rng() * TAU;
  switch (species.behavior) {
    case 'hop':
      return {
        kind: 'hop',
        hopTimer: 0.25 + rng() * 0.9,
        hopping: false,
        hopDuration: 0.36 + rng() * 0.06,
        restDuration: 0.5 + rng() * 0.28,
        timer: 0,
      };
    case 'skittish':
      return {
        kind: 'skittish',
        mode: 'idle',
        timer: 0,
        changeTimer: 0.4 + rng() * 1.2,
        angle,
        tiredTimer: 0,
      };
    case 'dash':
      return {
        kind: 'dash',
        mode: 'rest',
        timer: 0.7 + rng() * 1.2,
        restDuration: 0.7,
        windupDuration: DASH_WINDUP,
        dashDuration: DASH_DURATION,
        angle,
      };
    case 'weave':
      return {
        kind: 'weave',
        baseAngle: angle,
        baseSpeedFactor: 0.92 + rng() * 0.16,
        weaveFreq: 1.35 + rng() * 0.8,
        weaveAmp: 0.62 + rng() * 0.28,
        changeTimer: 1.4 + rng() * 2.1,
      };
    case 'orbit': {
      const direction = rng() < 0.5 ? 1 : -1;
      const radius = ORBIT_MIN_RADIUS + rng() * (ORBIT_MAX_RADIUS - ORBIT_MIN_RADIUS);
      const startAngle = rng() * TAU;
      return {
        kind: 'orbit',
        anchorX: x,
        anchorY: y,
        orbitRadius: radius,
        orbitAngle: startAngle,
        orbitDirection: direction,
        orbitSpeed: 0.82 + rng() * 0.2,
        driftPhase: rng() * TAU,
      };
    }
    case 'wander':
    default:
      return {
        kind: 'wander',
        changeTimer: 0.35 + rng() * 1.3,
        speedFactor: 0.72 + rng() * 0.5,
        angle,
      };
  }
}

export function createDumpling(speciesId, x, y, options = {}) {
  const species = SPECIES[speciesId];
  if (!species) return null;
  const rng = typeof options.rng === 'function' ? options.rng : Math.random;
  const behavior = createBehaviorState(species, rng, x, y);
  const initialAngle = behavior.kind === 'hop' || behavior.kind === 'dash'
    ? rng() * TAU
    : (behavior.angle ?? behavior.baseAngle ?? rng() * TAU);
  const speedFactor = behavior.kind === 'hop' ? 0 : 0.55;
  const startVx = Math.cos(initialAngle) * species.speed * speedFactor;
  const startVy = Math.sin(initialAngle) * species.speed * speedFactor;

  return {
    id: options.id ?? `dumpling-${nextDumplingId++}`,
    speciesId,
    species,
    x,
    y,
    vx: startVx,
    vy: startVy,
    radius: species.radius,
    dirAngle: initialAngle,
    facing: startVx < 0 ? -1 : 1,
    behavior,
    age: 0,
    seed: rng() * 1000,
    phase: rng() * TAU,
    captured: false,
    captureT: 0,
    captureAge: 0,
    blinkTimer: 1.4 + rng() * 3.4,
    blink: 0,
    windup: 0,
    fleeing: false,
    bounceFlash: 0,
  };
}

function steer(dumpling, targetVx, targetVy, rate, dt) {
  const blend = 1 - Math.exp(-rate * dt);
  dumpling.vx += (targetVx - dumpling.vx) * blend;
  dumpling.vy += (targetVy - dumpling.vy) * blend;
}

function angleAwayFromPlayer(dumpling, player, rng, jitter = 0.35) {
  const base = player ? Math.atan2(dumpling.y - player.y, dumpling.x - player.x) : rng() * TAU;
  return base + (rng() * 2 - 1) * jitter;
}

function keepInsideArenaForTarget(dumpling, angle, zone, margin = 110) {
  let result = angle;
  const left = dumpling.x < margin;
  const right = dumpling.x > zone.width - margin;
  const top = dumpling.y < margin;
  const bottom = dumpling.y > zone.height - margin;
  if ((left || right || top || bottom)) {
    const centerAngle = Math.atan2(zone.height / 2 - dumpling.y, zone.width / 2 - dumpling.x);
    const blend = (rngMix(dumpling) - 0.5) * 0.9;
    result = centerAngle + blend;
  }
  return result;
}

function rngMix(dumpling) {
  const value = Math.sin(dumpling.seed * 12.9898 + dumpling.age * 3.17) * 43758.5453;
  return value - Math.floor(value);
}

function updateBehavior(dumpling, dt, context) {
  const { zone, player, rng } = context;
  const species = dumpling.species;
  const behavior = dumpling.behavior;
  dumpling.windup = 0;
  dumpling.fleeing = false;

  switch (behavior.kind) {
    case 'hop': {
      if (behavior.hopping) {
        behavior.timer -= dt;
        if (behavior.timer <= 0) {
          behavior.hopping = false;
          behavior.hopTimer = behavior.restDuration * (0.8 + rng() * 0.45);
          dumpling.vx *= 0.2;
          dumpling.vy *= 0.2;
        }
      } else {
        behavior.hopTimer -= dt;
        const damping = Math.exp(-7 * dt);
        dumpling.vx *= damping;
        dumpling.vy *= damping;
        if (behavior.hopTimer <= 0) {
          behavior.hopping = true;
          behavior.timer = behavior.hopDuration * (0.85 + rng() * 0.35);
          const angle = keepInsideArenaForTarget(dumpling, rng() * TAU, zone);
          const speed = species.speed * (0.9 + rng() * 0.25);
          dumpling.vx = Math.cos(angle) * speed;
          dumpling.vy = Math.sin(angle) * speed;
        }
      }
      break;
    }
    case 'skittish': {
      const dx = player ? dumpling.x - player.x : 1;
      const dy = player ? dumpling.y - player.y : 0;
      const distance = Math.hypot(dx, dy);
      if (behavior.mode === 'flee') {
        behavior.timer -= dt;
        dumpling.fleeing = true;
        const awayAngle = angleAwayFromPlayer(dumpling, player, rng, 0.12);
        const wobble = Math.sin(dumpling.age * 15 + dumpling.seed) * 0.4;
        const desired = awayAngle + wobble;
        steer(
          dumpling,
          Math.cos(desired) * species.speed * 1.12,
          Math.sin(desired) * species.speed * 1.12,
          13,
          dt,
        );
        if (behavior.timer <= 0) {
          behavior.mode = 'tired';
          behavior.tiredTimer = TIRED_DURATION;
        }
      } else if (behavior.mode === 'tired') {
        behavior.tiredTimer -= dt;
        steer(dumpling, 0, 0, 3.2, dt);
        if (behavior.tiredTimer <= 0) {
          behavior.mode = 'idle';
          behavior.angle = rng() * TAU;
          behavior.changeTimer = 0.5 + rng() * 0.8;
        }
      } else {
        behavior.changeTimer -= dt;
        if (behavior.changeTimer <= 0) {
          behavior.angle = rng() * TAU;
          behavior.changeTimer = 0.7 + rng() * 1.6;
        }
        steer(
          dumpling,
          Math.cos(behavior.angle) * species.speed * 0.34,
          Math.sin(behavior.angle) * species.speed * 0.34,
          3.2,
          dt,
        );
        if (player && distance < DETECT_RANGE && distance > 1) {
          behavior.mode = 'flee';
          behavior.timer = FLEE_DURATION;
          const fleeAngle = angleAwayFromPlayer(dumpling, player, rng, 0.3);
          dumpling.vx = Math.cos(fleeAngle) * species.speed * 0.85;
          dumpling.vy = Math.sin(fleeAngle) * species.speed * 0.85;
          dumpling.fleeing = true;
        }
      }
      break;
    }
    case 'dash': {
      if (behavior.mode === 'rest') {
        behavior.timer -= dt;
        const damping = Math.exp(-8 * dt);
        dumpling.vx *= damping;
        dumpling.vy *= damping;
        if (behavior.timer <= 0) {
          behavior.mode = 'windup';
          behavior.timer = behavior.windupDuration;
          const away = angleAwayFromPlayer(dumpling, player, rng, 0.42);
          behavior.angle = keepInsideArenaForTarget(dumpling, away, zone);
          dumpling.vx = 0;
          dumpling.vy = 0;
        }
      } else if (behavior.mode === 'windup') {
        behavior.timer -= dt;
        dumpling.windup = 1 - clamp(behavior.timer / behavior.windupDuration, 0, 1);
        dumpling.vx = 0;
        dumpling.vy = 0;
        if (behavior.timer <= 0) {
          behavior.mode = 'dash';
          behavior.timer = behavior.dashDuration * (0.9 + rng() * 0.2);
          dumpling.vx = Math.cos(behavior.angle) * species.speed;
          dumpling.vy = Math.sin(behavior.angle) * species.speed;
        }
      } else {
        behavior.timer -= dt;
        if (behavior.timer <= 0) {
          behavior.mode = 'rest';
          behavior.timer = behavior.restDuration * (0.85 + rng() * 0.5);
        }
      }
      break;
    }
    case 'weave': {
      behavior.changeTimer -= dt;
      if (behavior.changeTimer <= 0) {
        behavior.baseAngle += (rng() * 2 - 1) * 1.1;
        behavior.changeTimer = 1.5 + rng() * 2.2;
      }
      const angle = behavior.baseAngle + Math.sin(dumpling.age * behavior.weaveFreq * 2 + dumpling.seed) * behavior.weaveAmp;
      const speed = species.speed * behavior.baseSpeedFactor;
      steer(dumpling, Math.cos(angle) * speed, Math.sin(angle) * speed, 4, dt);
      break;
    }
    case 'orbit': {
      const angularVelocity = (species.speed / behavior.orbitRadius) * behavior.orbitSpeed * behavior.orbitDirection;
      behavior.orbitAngle += angularVelocity * dt;
      const driftX = Math.cos(dumpling.age * 0.35 + behavior.driftPhase) * ORBIT_DRIFT;
      const driftY = Math.sin(dumpling.age * 0.3 + behavior.driftPhase) * ORBIT_DRIFT;
      const targetX = behavior.anchorX + driftX + Math.cos(behavior.orbitAngle) * behavior.orbitRadius;
      const targetY = behavior.anchorY + driftY + Math.sin(behavior.orbitAngle) * behavior.orbitRadius;
      const toward = clampMagnitude((targetX - dumpling.x) * 4.6, (targetY - dumpling.y) * 4.6, species.speed);
      steer(dumpling, toward.x, toward.y, 11, dt);
      break;
    }
    case 'wander':
    default: {
      behavior.changeTimer -= dt;
      if (behavior.changeTimer <= 0) {
        behavior.angle = keepInsideArenaForTarget(dumpling, rng() * TAU, zone);
        behavior.changeTimer = 0.6 + rng() * 1.9;
        behavior.speedFactor = 0.65 + rng() * 0.6;
      }
      const speed = species.speed * behavior.speedFactor;
      steer(dumpling, Math.cos(behavior.angle) * speed, Math.sin(behavior.angle) * speed, 3.4, dt);
      break;
    }
  }
}

function moveDumpling(dumpling, dt, zone, rng) {
  dumpling.x += dumpling.vx * dt;
  dumpling.y += dumpling.vy * dt;
  const radius = dumpling.radius;
  const restitution = 0.82;
  let collided = false;

  if (dumpling.x < radius) {
    dumpling.x = radius;
    if (dumpling.vx < 0) dumpling.vx = -dumpling.vx * restitution;
    collided = true;
  } else if (dumpling.x > zone.width - radius) {
    dumpling.x = zone.width - radius;
    if (dumpling.vx > 0) dumpling.vx = -dumpling.vx * restitution;
    collided = true;
  }
  if (dumpling.y < radius) {
    dumpling.y = radius;
    if (dumpling.vy < 0) dumpling.vy = -dumpling.vy * restitution;
    collided = true;
  } else if (dumpling.y > zone.height - radius) {
    dumpling.y = zone.height - radius;
    if (dumpling.vy > 0) dumpling.vy = -dumpling.vy * restitution;
    collided = true;
  }

  for (const obstacle of zone.obstacles) {
    if (obstacle.kind === 'rect') continue;
    if (resolveCircleObstacle(dumpling, radius, obstacle, restitution)) collided = true;
  }

  if (collided) dumpling.bounceFlash = 0.22;
  const speed = Math.hypot(dumpling.vx, dumpling.vy);
  if (speed > 6) {
    dumpling.dirAngle = Math.atan2(dumpling.vy, dumpling.vx);
    if (Math.abs(dumpling.vx) > 14) dumpling.facing = dumpling.vx < 0 ? -1 : 1;
  }
  return { collided, speed };
}

export function updateDumpling(dumpling, dt, context) {
  if (!Number.isFinite(dt) || dt <= 0) return;
  const { zone, player, rng = Math.random } = context;

  if (dumpling.captured) {
    dumpling.captureAge += dt;
    dumpling.captureT = clamp(dumpling.captureAge / TUNING.captureAnimation, 0, 1);
    dumpling.vx *= Math.exp(-10 * dt);
    dumpling.vy *= Math.exp(-10 * dt);
    return;
  }

  dumpling.age += dt;
  dumpling.bounceFlash = Math.max(0, dumpling.bounceFlash - dt);
  dumpling.blinkTimer -= dt;
  if (dumpling.blinkTimer <= 0) {
    dumpling.blink = 0.15;
    dumpling.blinkTimer = 2.1 + rng() * 3.4;
  }
  dumpling.blink = Math.max(0, dumpling.blink - dt);

  updateBehavior(dumpling, dt, { zone, player, rng });
  const result = moveDumpling(dumpling, dt, zone, rng);

  if (result.collided) {
    if (dumpling.behavior.kind === 'dash' && dumpling.behavior.mode === 'dash') {
      dumpling.behavior.mode = 'rest';
      dumpling.behavior.timer = dumpling.behavior.restDuration * (0.9 + rng() * 0.5);
      dumpling.vx *= 0.4;
      dumpling.vy *= 0.4;
    } else if (dumpling.behavior.kind === 'weave') {
      dumpling.behavior.baseAngle = Math.atan2(dumpling.vy, dumpling.vx);
    } else if (dumpling.behavior.kind === 'wander' || dumpling.behavior.kind === 'skittish') {
      const bounced = Math.atan2(dumpling.vy, dumpling.vx);
      if (dumpling.behavior.angle !== undefined) dumpling.behavior.angle = bounced;
      if (dumpling.behavior.changeTimer !== undefined) dumpling.behavior.changeTimer = Math.max(dumpling.behavior.changeTimer, 0.5);
    }
  }
}

export function isPlayerTouchingDumpling(player, dumpling, margin = 2) {
  if (!player || !dumpling || dumpling.captured) return false;
  return circlesOverlap(player, player.radius + margin, dumpling, dumpling.radius);
}

export function beginCapture(player, dumpling) {
  if (!dumpling || dumpling.captured) return;
  dumpling.captured = true;
  dumpling.captureAge = 0;
  dumpling.captureT = 0;
  dumpling.vx = 0;
  dumpling.vy = 0;
  dumpling.capturedVx = player ? player.vx : 0;
  dumpling.capturedVy = player ? player.vy : 0;
  if (player) {
    player.capturePulse = 1;
    player.captureCooldown = TUNING.captureGrace;
  }
}

export function orbitSpawnRadius(species, clearance = TUNING.orbitSpawnClearance) {
  return species.radius + clearance;
}

export { DETECT_RANGE, FLEE_DURATION, TIRED_DURATION, DASH_WINDUP, DASH_DURATION, ORBIT_MIN_RADIUS, ORBIT_MAX_RADIUS, ORBIT_DRIFT };
