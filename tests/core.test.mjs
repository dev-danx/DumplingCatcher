import test from 'node:test';
import assert from 'node:assert/strict';

import { SPECIES, TUNING, ZONES, ZONES_BY_ID } from '../src/config.js';
import {
  SAVE_KEY,
  createDefaultSave,
  getDiscoveredCount,
  getNextZoneId,
  getQuotaProgress,
  getRemainingToUnlock,
  getTotalCaptures,
  getUnlockedZoneIds,
  hasAnyProgress,
  isGameComplete,
  isZoneUnlocked,
  normalizeSave,
  recordCapture,
} from '../src/progression.js';
import { clearSave, loadSave, saveGame } from '../src/storage.js';
import { clamp, hexToRgba, lerp, mixHex, mulberry32, smoothstep } from '../src/utils.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

function completeZone(save, zoneId) {
  const zone = ZONES_BY_ID[zoneId];
  let next = save;
  let lastEvents = null;
  for (let i = 0; i < zone.quota + 5; i += 1) {
    if ((next.capturesByZone[zoneId]?.total ?? 0) >= zone.quota) break;
    const result = recordCapture(next, zoneId, zone.spawns[0].species);
    next = result.save;
    lastEvents = result.events;
  }
  return { save: next, events: lastEvents };
}

test('config: zones are ordered with unique ids and valid metadata', () => {
  assert.equal(ZONES.length, 4);
  const ids = new Set();
  ZONES.forEach((zone, index) => {
    assert.equal(zone.order, index);
    assert.ok(!ids.has(zone.id), `duplicate zone id ${zone.id}`);
    ids.add(zone.id);
    assert.ok(zone.name.length > 2);
    assert.ok(zone.quota > 0);
    assert.ok(zone.population >= 6);
    assert.ok(zone.width > 900 && zone.height > 600);
    assert.equal(zone.width, 1800);
    assert.equal(zone.height, 1100);
    assert.ok(Array.isArray(zone.obstacles) && zone.obstacles.length >= 4);
  });
  assert.equal(ZONES_BY_ID[ZONES[2].id], ZONES[2]);
});

test('config: every zone spawn table references real species with positive weights', () => {
  for (const zone of ZONES) {
    assert.ok(Array.isArray(zone.spawns) && zone.spawns.length >= 2);
    const seen = new Set();
    for (const entry of zone.spawns) {
      assert.ok(SPECIES[entry.species], `unknown species ${entry.species} in ${zone.id}`);
      assert.ok(Number.isFinite(entry.weight) && entry.weight > 0);
      assert.ok(!seen.has(entry.species), `duplicate spawn entry ${entry.species}`);
      seen.add(entry.species);
    }
    assert.ok(zone.pity && seen.has(zone.pity.species), `pity species must be in spawns for ${zone.id}`);
    assert.ok(zone.pity.seconds > 5 && zone.pity.seconds < 120);
  }
});

test('config: species entries are self-consistent', () => {
  const speciesList = Object.values(SPECIES);
  assert.equal(speciesList.length, 11);
  assert.equal(new Set(speciesList.map((s) => s.id)).size, speciesList.length);
  assert.equal(new Set(speciesList.map((s) => s.name)).size, speciesList.length);
  const behaviors = new Set(['wander', 'hop', 'skittish', 'weave', 'orbit', 'dash']);
  const rarities = new Set(['common', 'uncommon', 'rare']);
  for (const species of speciesList) {
    assert.ok(species.name && species.name.length > 2);
    assert.ok(rarities.has(species.rarity));
    assert.ok(behaviors.has(species.behavior));
    assert.ok(species.radius >= 18 && species.radius <= 36);
    assert.ok(species.speed > 0 && species.speed < 500);
    for (const key of ['body', 'shade', 'pleat', 'cheek', 'accent']) {
      assert.ok(typeof species.palette[key] === 'string' && species.palette[key].startsWith('#'), `${species.id}.${key}`);
    }
  }
  assert.ok(speciesList.some((s) => s.rarity === 'rare'));
  assert.ok(speciesList.some((s) => s.behavior === 'orbit'));
});

test('config: obstacles stay inside bounds, do not overlap, and leave gates clear', () => {
  for (const zone of ZONES) {
    const obstacles = zone.obstacles;
    for (let i = 0; i < obstacles.length; i += 1) {
      const obstacle = obstacles[i];
      assert.equal(obstacle.kind, 'circle');
      assert.ok(obstacle.r > 0);
      assert.ok(obstacle.x - obstacle.r > 0 && obstacle.x + obstacle.r < zone.width, `${zone.id} obstacle ${i} x`);
      assert.ok(obstacle.y - obstacle.r > 0 && obstacle.y + obstacle.r < zone.height, `${zone.id} obstacle ${i} y`);
      // Spawns are kept at least 96px from the edges and the gates sit around the middle lane.
      assert.ok(obstacle.x - obstacle.r > 60, 'edge obstacles would block a gate lane');
      assert.ok(obstacle.x + obstacle.r < zone.width - 60, 'edge obstacles would block a gate lane');
      for (let j = i + 1; j < obstacles.length; j += 1) {
        const other = obstacles[j];
        const distance = Math.hypot(obstacle.x - other.x, obstacle.y - other.y);
        assert.ok(distance > obstacle.r + other.r, `${zone.id} obstacles ${i} and ${j} overlap`);
      }
    }
  }
});

test('config: tuning values are sane numbers', () => {
  for (const [key, value] of Object.entries(TUNING)) {
    assert.ok(Number.isFinite(value) && value > 0, `TUNING.${key}`);
  }
  assert.ok(TUNING.respawnDelay > 0.5);
  assert.ok(TUNING.playerMaxSpeed > 100);
});

test('utils: clamp, lerp, smoothstep and deterministic mulberry32', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(clamp(2, 0, 3), 2);
  assert.equal(lerp(10, 20, 0.25), 12.5);
  assert.equal(smoothstep(-1), 0);
  assert.equal(smoothstep(0.5), 0.5);
  assert.equal(smoothstep(2), 1);

  const first = mulberry32(101);
  const second = mulberry32(101);
  const different = mulberry32(102);
  const values = [];
  for (let i = 0; i < 12; i += 1) {
    const value = first();
    assert.equal(value, second());
    assert.ok(value >= 0 && value < 1);
    values.push(value);
  }
  assert.notDeepEqual(values, Array.from({ length: 12 }, () => different()));
  assert.ok(new Set(values).size > 6);
});

test('utils: colour helpers handle hex and invalid input', () => {
  assert.equal(hexToRgba('#ff8040', 0.5), 'rgba(255, 128, 64, 0.5)');
  assert.equal(hexToRgba('#fff', 1), 'rgba(255, 255, 255, 1)');
  assert.equal(hexToRgba('rgba(0,0,0,.2)', 1), 'rgba(0,0,0,.2)');
  assert.equal(mixHex('#000000', '#ffffff', 0.5), 'rgb(128, 128, 128)');
  assert.equal(mixHex('#ff0000', '#0000ff', 0), 'rgb(255, 0, 0)');
  assert.equal(mixHex('#ff0000', '#0000ff', 1), 'rgb(0, 0, 255)');
  assert.equal(mixHex('zzz', '#fff', 0.5), 'zzz');
  assert.equal(hexToRgba('not-a-colour', 0.5), 'not-a-colour');
});

test('progression: default save is fresh and starts with only the first zone', () => {
  const save = createDefaultSave();
  assert.equal(save.currentZoneId, ZONES[0].id);
  assert.deepEqual(save.unlockedZoneIds, [ZONES[0].id]);
  assert.deepEqual(save.discoveredSpecies, []);
  assert.equal(save.settings.muted, false);
  assert.equal(save.settings.reducedMotion, false);
  for (const zone of ZONES) {
    assert.deepEqual(save.capturesByZone[zone.id], { total: 0, bySpecies: {} });
  }
  assert.equal(hasAnyProgress(save), false);
  assert.equal(getTotalCaptures(save), 0);
  assert.equal(getDiscoveredCount(save), 0);
  assert.equal(isGameComplete(save), false);

  const configured = createDefaultSave({ muted: true, reducedMotion: true });
  assert.equal(configured.settings.muted, true);
  assert.equal(configured.settings.reducedMotion, true);
});

test('progression: quota progress and unlock chain advance in order', () => {
  let save = createDefaultSave();
  let progress = getQuotaProgress(save, ZONES[0].id);
  assert.deepEqual(progress, { total: 0, quota: 8, remaining: 8, ratio: 0, complete: false });
  assert.equal(getRemainingToUnlock(save, ZONES[0].id), 8);

  save = recordCapture(save, ZONES[0].id, 'pork-bao').save;
  progress = getQuotaProgress(save, ZONES[0].id);
  assert.equal(progress.total, 1);
  assert.equal(progress.remaining, 7);
  assert.equal(progress.ratio, 1 / 8);
  assert.equal(isZoneUnlocked(save, ZONES[0].id), true);
  assert.equal(isZoneUnlocked(save, ZONES[1].id), false);
  assert.equal(isGameComplete(save), false);

  const firstZone = completeZone(save, ZONES[0].id);
  save = firstZone.save;
  assert.equal(save.capturesByZone[ZONES[0].id].total, 8);
  assert.equal(firstZone.events.quotaJustCompleted, true);
  assert.equal(firstZone.events.zoneUnlocked, ZONES[1].id);
  assert.equal(firstZone.events.gameCompleted, false);
  assert.deepEqual(save.unlockedZoneIds, [ZONES[0].id, ZONES[1].id]);
  assert.equal(getQuotaProgress(save, ZONES[0].id).complete, true);
  assert.equal(isZoneUnlocked(save, ZONES[2].id), false);

  // Extra captures in a completed zone never re-announce the unlock.
  const extra = recordCapture(save, ZONES[0].id, 'pork-bao');
  assert.equal(extra.events.quotaJustCompleted, false);
  assert.equal(extra.events.zoneUnlocked, null);
  assert.deepEqual(extra.events.newlyUnlocked, []);
  assert.equal(extra.events.newDiscovery, false);

  const secondZone = completeZone(save, ZONES[1].id);
  save = secondZone.save;
  assert.equal(secondZone.events.zoneUnlocked, ZONES[2].id);
  assert.deepEqual(save.unlockedZoneIds, [ZONES[0].id, ZONES[1].id, ZONES[2].id]);

  const thirdZone = completeZone(save, ZONES[2].id);
  save = thirdZone.save;
  assert.equal(thirdZone.events.zoneUnlocked, ZONES[3].id);
  assert.equal(thirdZone.events.gameCompleted, false);
  assert.equal(isGameComplete(save), false);

  const finalZone = completeZone(save, ZONES[3].id);
  save = finalZone.save;
  assert.equal(finalZone.events.zoneUnlocked, null);
  assert.equal(finalZone.events.gameCompleted, true);
  assert.equal(finalZone.events.quotaJustCompleted, true);
  assert.equal(isGameComplete(save), true);
  assert.deepEqual(save.unlockedZoneIds, ZONES.map((z) => z.id));
  assert.equal(getTotalCaptures(save), 56);
});

test('progression: recordCapture tracks discoveries and does not mutate previous saves', () => {
  let save = createDefaultSave();
  const first = recordCapture(save, ZONES[0].id, 'pork-bao');
  assert.equal(first.events.newDiscovery, true);
  assert.equal(first.events.quotaJustCompleted, false);
  assert.deepEqual(first.save.discoveredSpecies, ['pork-bao']);
  assert.deepEqual(first.save.capturesByZone[ZONES[0].id], { total: 1, bySpecies: { 'pork-bao': 1 } });
  assert.equal(save.capturesByZone[ZONES[0].id].total, 0);
  assert.deepEqual(save.discoveredSpecies, []);

  const again = recordCapture(first.save, ZONES[0].id, 'pork-bao');
  assert.equal(again.events.newDiscovery, false);
  assert.equal(again.save.capturesByZone[ZONES[0].id].total, 2);
  assert.equal(again.save.capturesByZone[ZONES[0].id].bySpecies['pork-bao'], 2);
  assert.equal(first.save.capturesByZone[ZONES[0].id].total, 1);

  const secondSpecies = recordCapture(again.save, ZONES[0].id, 'soup-dumpling');
  assert.equal(secondSpecies.events.newDiscovery, true);
  assert.deepEqual(secondSpecies.save.discoveredSpecies, ['pork-bao', 'soup-dumpling']);
  assert.equal(getDiscoveredCount(secondSpecies.save), 2);
  assert.equal(hasAnyProgress(secondSpecies.save), true);

  const invalidZone = recordCapture(secondSpecies.save, 'nowhere', 'pork-bao');
  assert.equal(invalidZone.save, secondSpecies.save);
  assert.equal(invalidZone.events.newDiscovery, false);
  const invalidSpecies = recordCapture(secondSpecies.save, ZONES[0].id, 'not-a-dumpling');
  assert.equal(invalidSpecies.save, secondSpecies.save);
  assert.equal(invalidSpecies.events.zoneUnlocked, null);
});

test('progression: getNextZoneId walks the ordered trail and getUnlockedZoneIds stops at gaps', () => {
  assert.equal(getNextZoneId(ZONES[0].id), ZONES[1].id);
  assert.equal(getNextZoneId(ZONES[1].id), ZONES[2].id);
  assert.equal(getNextZoneId(ZONES[2].id), ZONES[3].id);
  assert.equal(getNextZoneId(ZONES[3].id), null);
  assert.equal(getNextZoneId('unknown'), null);

  // Only quota completion of zone 0 counts, even if later zones have totals.
  const captures = {
    [ZONES[0].id]: { total: 7 },
    [ZONES[1].id]: { total: 50 },
    [ZONES[2].id]: { total: 50 },
    [ZONES[3].id]: { total: 50 },
  };
  assert.deepEqual(getUnlockedZoneIds(captures), [ZONES[0].id]);
  captures[ZONES[0].id].total = 8;
  assert.deepEqual(getUnlockedZoneIds(captures), ZONES.map((z) => z.id));
  // A gap in the chain stops later zones from being reachable, even with high totals.
  captures[ZONES[1].id].total = 11;
  captures[ZONES[2].id].total = 50;
  assert.deepEqual(getUnlockedZoneIds(captures), [ZONES[0].id, ZONES[1].id]);
  captures[ZONES[1].id].total = 12;
  captures[ZONES[2].id].total = 15;
  assert.deepEqual(getUnlockedZoneIds(captures), [ZONES[0].id, ZONES[1].id, ZONES[2].id]);
  captures[ZONES[2].id].total = 16;
  assert.deepEqual(getUnlockedZoneIds(captures), ZONES.map((z) => z.id));
});

test('progression: normalizeSave repairs malformed and partial data', () => {
  const fallbackDefaults = normalizeSave(null, { defaultReducedMotion: true, defaultMuted: true });
  assert.equal(fallbackDefaults.currentZoneId, ZONES[0].id);
  assert.deepEqual(fallbackDefaults.unlockedZoneIds, [ZONES[0].id]);
  assert.deepEqual(fallbackDefaults.settings, { muted: true, reducedMotion: true });
  assert.equal(getTotalCaptures(fallbackDefaults), 0);

  for (const bad of [undefined, 42, 'text', [], true]) {
    const normalized = normalizeSave(bad);
    assert.equal(normalized.currentZoneId, ZONES[0].id);
    assert.equal(getTotalCaptures(normalized), 0);
  }

  const messy = {
    version: 999,
    currentZoneId: 'moonlit-lake',
    capturesByZone: {
      [ZONES[0].id]: {
        total: -4,
        bySpecies: { 'pork-bao': 8, 'soup-dumpling': 2.9, 'fake-species': 40, 'veggie-bun': -2 },
      },
      [ZONES[1].id]: {
        total: 999,
        bySpecies: { 'bamboo-bun': 3 },
      },
      [ZONES[2].id]: { total: 16, bySpecies: {} },
      'fake-zone': { total: 100 },
    },
    discoveredSpecies: ['pork-bao', 'bogus'],
    settings: { muted: 'yes', reducedMotion: true },
    updatedAt: -50,
  };
  const normalized = normalizeSave(messy, { defaultMuted: false });
  assert.equal(normalized.version, 1);
  assert.equal(normalized.capturesByZone[ZONES[0].id].total, 10);
  assert.deepEqual(normalized.capturesByZone[ZONES[0].id].bySpecies, {
    'pork-bao': 8,
    'soup-dumpling': 2,
  });
  // Raw total wins when it is higher, and unlocks are derived from totals.
  assert.equal(normalized.capturesByZone[ZONES[1].id].total, 999);
  assert.equal(normalized.capturesByZone['fake-zone'], undefined);
  assert.deepEqual(normalized.unlockedZoneIds, ZONES.map((z) => z.id));
  assert.deepEqual(normalized.discoveredSpecies.sort(), ['pork-bao', 'soup-dumpling', 'bamboo-bun'].sort());
  // The raw 16 in the third zone comes through with no species breakdown.
  assert.deepEqual(normalized.capturesByZone[ZONES[2].id], { total: 16, bySpecies: {} });
  // Unknown species do not count as discoveries.
  assert.equal(getDiscoveredCount(normalized), 3);
  assert.equal(normalized.settings.muted, false);
  assert.equal(normalized.settings.reducedMotion, true);
  assert.equal(normalized.updatedAt, 0);
  // currentZoneId stays only if it is unlocked.
  assert.equal(messy.currentZoneId, 'moonlit-lake');
  assert.equal(normalized.currentZoneId, 'moonlit-lake');

  const lockedCurrent = normalizeSave({
    currentZoneId: 'chili-canyon',
    capturesByZone: { [ZONES[0].id]: { total: 0 } },
  });
  assert.equal(lockedCurrent.currentZoneId, ZONES[0].id);
  assert.deepEqual(lockedCurrent.unlockedZoneIds, [ZONES[0].id]);

  const preserved = normalizeSave({
    currentZoneId: 'bamboo-grove',
    capturesByZone: {
      [ZONES[0].id]: { total: 8, bySpecies: { 'pork-bao': 8 } },
      [ZONES[1].id]: { total: 4, bySpecies: { 'shrimp-gyoza': 4 } },
    },
    settings: { muted: true, reducedMotion: false },
    updatedAt: 1234,
  });
  assert.equal(preserved.currentZoneId, 'bamboo-grove');
  assert.deepEqual(preserved.unlockedZoneIds, [ZONES[0].id, ZONES[1].id]);
  assert.equal(preserved.settings.muted, true);
  assert.equal(preserved.updatedAt, 1234);
  assert.equal(preserved.capturesByZone[ZONES[1].id].total, 4);
  assert.equal(preserved.capturesByZone[ZONES[1].id].bySpecies['shrimp-gyoza'], 4);
});

test('storage: loadSave handles fresh, valid, corrupt, and unavailable storage', () => {
  const fresh = loadSave(createMemoryStorage());
  assert.equal(fresh.loaded, false);
  assert.equal(fresh.corrupted, false);
  assert.equal(fresh.persistent, true);
  assert.equal(fresh.save.currentZoneId, ZONES[0].id);

  const missing = loadSave(null);
  assert.equal(missing.persistent, false);
  assert.equal(missing.loaded, false);
  assert.equal(missing.save.currentZoneId, ZONES[0].id);

  const brokenRead = loadSave({ getItem() { throw new Error('blocked'); } });
  assert.equal(brokenRead.persistent, false);
  assert.equal(brokenRead.loaded, false);

  const corrupt = loadSave(createMemoryStorage({ [SAVE_KEY]: '{not json' }));
  assert.equal(corrupt.corrupted, true);
  assert.equal(corrupt.persistent, true);
  assert.equal(corrupt.save.currentZoneId, ZONES[0].id);

  const storage = createMemoryStorage();
  const save = recordCapture(createDefaultSave(), ZONES[0].id, 'pork-bao').save;
  save.currentZoneId = ZONES[0].id;
  assert.equal(saveGame(storage, save), true);
  const loaded = loadSave(storage, { defaultReducedMotion: true });
  assert.equal(loaded.loaded, true);
  assert.equal(loaded.corrupted, false);
  assert.equal(loaded.save.capturesByZone[ZONES[0].id].total, 1);
  assert.deepEqual(loaded.save.discoveredSpecies, ['pork-bao']);
  // Stored settings override the default.
  assert.equal(loaded.save.settings.reducedMotion, false);

  assert.equal(saveGame({ setItem() { throw new Error('quota'); } }, save), false);
  assert.equal(clearSave(storage), true);
  assert.equal(storage.getItem(SAVE_KEY), null);
  assert.equal(clearSave(null), false);

  // Defaults only apply when stored settings are missing.
  storage.setItem(SAVE_KEY, JSON.stringify({ capturesByZone: {} }));
  const withDefaults = loadSave(storage, { defaultReducedMotion: true, defaultMuted: true });
  assert.equal(withDefaults.save.settings.reducedMotion, true);
  assert.equal(withDefaults.save.settings.muted, true);
});
