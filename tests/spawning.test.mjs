import test from 'node:test';
import assert from 'node:assert/strict';

import { SPECIES, ZONES } from '../src/config.js';
import {
  chooseSpawnSpecies,
  consumePity,
  createPityState,
  createPopulation,
  isSpawnPointClear,
  mulberry32,
  pickSpawnPosition,
  pickWeighted,
  updatePity,
} from '../src/spawning.js';

const spawns = [
  { species: 'a', weight: 1 },
  { species: 'b', weight: 3 },
];

test('pickWeighted respects weights and honours rng boundaries', () => {
  assert.equal(pickWeighted(spawns, () => 0), 'a');
  assert.equal(pickWeighted(spawns, () => 0.2499), 'a');
  assert.equal(pickWeighted(spawns, () => 0.25), 'b');
  assert.equal(pickWeighted(spawns, () => 0.999999), 'b');
  assert.equal(pickWeighted(spawns, () => -5), 'a');
  assert.equal(pickWeighted(spawns, () => 5), 'b');
  // Missing rng falls back to Math.random without throwing.
  assert.ok(['a', 'b'].includes(pickWeighted(spawns)));
});

test('pickWeighted ignores invalid entries and returns null when nothing is usable', () => {
  const filtered = pickWeighted([
    { species: 'bad', weight: 0 },
    { species: 'negative', weight: -2 },
    { species: 'nan', weight: Number.NaN },
    null,
    { species: 'good', weight: 2 },
  ], () => 0.99);
  assert.equal(filtered, 'good');
  assert.equal(pickWeighted([], () => 0.5), null);
  assert.equal(pickWeighted(null, () => 0.5), null);
  assert.equal(pickWeighted([{ species: 'x', weight: 0 }], () => 0.5), null);
});

test('chooseSpawnSpecies only forces the pity species when it is in the table', () => {
  const zone = {
    spawns: [
      { species: 'common', weight: 50 },
      { species: 'rare', weight: 1 },
    ],
    pity: { species: 'rare', seconds: 30 },
  };
  assert.equal(chooseSpawnSpecies(zone, () => 0, { forcePity: true }), 'rare');
  assert.equal(chooseSpawnSpecies(zone, () => 0), 'common');
  assert.equal(chooseSpawnSpecies(zone, () => 0.99, { forcePity: false }), 'rare');

  const missingPity = { ...zone, pity: { species: 'ghost', seconds: 10 } };
  assert.equal(chooseSpawnSpecies(missingPity, () => 0, { forcePity: true }), 'common');
  assert.equal(chooseSpawnSpecies(null, () => 0), null);
  assert.equal(chooseSpawnSpecies({ spawns: [], pity: { species: 'x' } }, () => 0), null);
});

test('createPopulation returns the requested count of zone species', () => {
  const zone = ZONES[1];
  const allowed = new Set(zone.spawns.map((entry) => entry.species));
  const population = createPopulation(zone, 13, mulberry32(42));
  assert.equal(population.length, 13);
  for (const speciesId of population) assert.ok(allowed.has(speciesId));
  assert.equal(createPopulation(zone, 0, mulberry32(1)).length, 0);
  assert.equal(createPopulation(zone, -3, mulberry32(1)).length, 0);
  assert.equal(createPopulation(zone, 2.9, mulberry32(1)).length, 2);

  // With a fixed rng we get the lowest-weight bucket deterministically.
  const lowest = createPopulation({
    spawns: [{ species: 'first', weight: 1 }, { species: 'second', weight: 0 }],
  }, 4, () => 0);
  assert.deepEqual(lowest, ['first', 'first', 'first', 'first']);
});

test('pity timer builds up only while the pity species is absent', () => {
  const zone = ZONES[0];
  let pity = createPityState(zone);
  assert.equal(pity.species, zone.pity.species);
  assert.equal(pity.threshold, zone.pity.seconds);
  assert.equal(pity.ready, false);
  assert.equal(pity.timer, 0);

  pity = updatePity(pity, 10, false);
  assert.equal(pity.timer, 10);
  assert.equal(pity.ready, false);
  pity = updatePity(pity, 100, false);
  assert.equal(pity.timer, zone.pity.seconds);
  assert.equal(pity.ready, true);

  // Seeing one on the field resets the build-up.
  const reset = updatePity(pity, 1, true);
  assert.equal(reset.timer, 0);
  assert.equal(reset.ready, false);

  // Negative or non-finite deltas do not move the timer back.
  assert.equal(updatePity(pity, -5, false).timer, zone.pity.seconds);
  assert.equal(updatePity(pity, Number.NaN, false).timer, zone.pity.seconds);

  const consumed = consumePity(pity);
  assert.equal(consumed.timer, 0);
  assert.equal(consumed.ready, false);
  assert.equal(pity.ready, true, 'consumePity must not mutate its input');

  const empty = createPityState({});
  assert.equal(empty.species, null);
  const unchanged = updatePity(empty, 10, false);
  assert.equal(unchanged.timer, 0);
  assert.equal(unchanged.ready, false);
  assert.deepEqual(updatePity(null, 5, false), { timer: 0, ready: false });
});

test('isSpawnPointClear checks obstacles and avoid circles', () => {
  const zone = { obstacles: [{ kind: 'circle', x: 100, y: 100, r: 30 }] };
  assert.equal(isSpawnPointClear(zone, 60, 100, 10), true);
  assert.equal(isSpawnPointClear(zone, 141, 100, 10), true);
  assert.equal(isSpawnPointClear(zone, 140, 100, 10), true);
  assert.equal(isSpawnPointClear(zone, 139, 100, 10), false);
  assert.equal(isSpawnPointClear(zone, 130, 100, 10), false);
  assert.equal(isSpawnPointClear(zone, 200, 200, 10, [{ x: 219, y: 200, r: 10 }]), false);
  assert.equal(isSpawnPointClear(zone, 200, 200, 10, [{ x: 220, y: 200, r: 10 }]), true);
  assert.equal(isSpawnPointClear(zone, 200, 200, 10, [{ x: 231, y: 200, r: 10 }]), true);
  assert.equal(isSpawnPointClear(zone, 200, 200, 10, [null, undefined]), true);
  assert.equal(isSpawnPointClear(null, 0, 0, 5), true);
});

test('pickSpawnPosition stays inside padding and clear of obstacles and avoid points', () => {
  const zone = {
    width: 900,
    height: 600,
    obstacles: [{ kind: 'circle', x: 450, y: 300, r: 120 }],
  };
  const rng = mulberry32(7);
  const avoid = [{ x: 150, y: 150, r: 40 }];
  for (let i = 0; i < 40; i += 1) {
    const point = pickSpawnPosition(zone, 24, rng, { avoid, padding: 60, maxAttempts: 200 });
    assert.ok(point, 'spawn should be found');
    assert.ok(point.x >= 84 && point.x <= 900 - 84);
    assert.ok(point.y >= 84 && point.y <= 600 - 84);
    assert.ok(Math.hypot(point.x - 450, point.y - 300) >= 144);
    assert.ok(Math.hypot(point.x - 150, point.y - 150) >= 64);
  }
});

test('pickSpawnPosition returns null when there is no room', () => {
  const tiny = { width: 100, height: 100, obstacles: [] };
  assert.equal(pickSpawnPosition(tiny, 40, mulberry32(1), { padding: 30 }), null);
  const packed = {
    width: 500,
    height: 500,
    obstacles: [{ kind: 'circle', x: 250, y: 250, r: 400 }],
  };
  assert.equal(pickSpawnPosition(packed, 20, mulberry32(1), { padding: 20, maxAttempts: 20 }), null);
  assert.equal(pickSpawnPosition(null, 20, Math.random), null);
});

test('every configured zone can place its full population without overlapping obstacles', () => {
  for (const zone of ZONES) {
    const rng = mulberry32(zone.seed);
    const avoid = [];
    for (const speciesId of createPopulation(zone, zone.population, rng)) {
      const species = SPECIES[speciesId];
      let placed = null;
      for (let attempt = 0; attempt < 30 && !placed; attempt += 1) {
        placed = pickSpawnPosition(zone, species.radius + 12, rng, {
          avoid,
          padding: 96,
          maxAttempts: 220,
        });
      }
      assert.ok(placed, `could not place ${speciesId} in ${zone.id}`);
      for (const obstacle of zone.obstacles) {
        assert.ok(
          Math.hypot(placed.x - obstacle.x, placed.y - obstacle.y) >= species.radius + 12 + obstacle.r,
          `spawn overlaps obstacle in ${zone.id}`,
        );
      }
      avoid.push({ x: placed.x, y: placed.y, r: species.radius + 12 });
    }
    assert.equal(avoid.length, zone.population);
  }
});
