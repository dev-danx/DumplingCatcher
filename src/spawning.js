import { circleHitsObstacle } from './collision.js';
import { clamp, mulberry32 } from './utils.js';

export { mulberry32 };

export function pickWeighted(spawns, rng = Math.random) {
  if (!Array.isArray(spawns)) return null;
  const entries = spawns.filter((entry) => entry && entry.species && Number.isFinite(entry.weight) && entry.weight > 0);
  if (entries.length === 0) return null;
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  const roll = clamp(typeof rng === 'function' ? rng() : 0, 0, 0.999999999) * total;
  let cursor = 0;
  for (const entry of entries) {
    cursor += entry.weight;
    if (roll < cursor) return entry.species;
  }
  return entries[entries.length - 1].species;
}

export function chooseSpawnSpecies(zone, rng, options = {}) {
  if (!zone) return null;
  const forcePity = Boolean(options.forcePity);
  const pitySpecies = zone.pity?.species;
  if (forcePity && pitySpecies && zone.spawns?.some((entry) => entry.species === pitySpecies)) {
    return pitySpecies;
  }
  return pickWeighted(zone.spawns, rng);
}

export function createPopulation(zone, count, rng) {
  const target = Math.max(0, Math.floor(count));
  const result = [];
  for (let index = 0; index < target; index += 1) {
    const speciesId = chooseSpawnSpecies(zone, rng, { forcePity: false });
    if (speciesId) result.push(speciesId);
  }
  return result;
}

export function createPityState(zone) {
  const species = zone?.pity?.species ?? null;
  const threshold = zone?.pity?.seconds ?? Number.POSITIVE_INFINITY;
  return { species, threshold, timer: 0, ready: false };
}

export function updatePity(pity, dt, hasPitySpeciesOnField) {
  if (!pity || !pity.species || !Number.isFinite(pity.threshold)) {
    return { ...pity, timer: 0, ready: false };
  }
  const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
  const timer = hasPitySpeciesOnField ? 0 : Math.min(pity.threshold, pity.timer + step);
  return { ...pity, timer, ready: timer >= pity.threshold };
}

export function consumePity(pity) {
  return { ...pity, timer: 0, ready: false };
}

export function isSpawnPointClear(zone, x, y, radius, avoid = []) {
  for (const obstacle of zone?.obstacles ?? []) {
    if (circleHitsObstacle(x, y, radius, obstacle)) return false;
  }
  for (const item of avoid) {
    if (!item) continue;
    const dx = x - item.x;
    const dy = y - item.y;
    const clearance = radius + (item.r ?? 0);
    if (dx * dx + dy * dy < clearance * clearance) return false;
  }
  return true;
}

export function pickSpawnPosition(zone, radius, rng, options = {}) {
  if (!zone) return null;
  const avoid = Array.isArray(options.avoid) ? options.avoid : [];
  const padding = Number.isFinite(options.padding) ? options.padding : 96;
  const maxAttempts = Math.max(1, Math.floor(options.maxAttempts ?? 160));
  const minX = padding + radius;
  const maxX = zone.width - padding - radius;
  const minY = padding + radius;
  const maxY = zone.height - padding - radius;
  if (maxX <= minX || maxY <= minY) return null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const x = minX + rng() * (maxX - minX);
    const y = minY + rng() * (maxY - minY);
    if (isSpawnPointClear(zone, x, y, radius, avoid)) return { x, y };
  }
  return null;
}
