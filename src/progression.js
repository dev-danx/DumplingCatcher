import { SPECIES, ZONES, ZONES_BY_ID } from './config.js';

export const SAVE_VERSION = 1;
export const SAVE_KEY = 'dumpling-catcher.save.v1';

function safeCount(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

function firstZoneId() {
  return ZONES[0].id;
}

export function createDefaultSave(options = {}) {
  const capturesByZone = {};
  for (const zone of ZONES) {
    capturesByZone[zone.id] = { total: 0, bySpecies: {} };
  }
  return {
    version: SAVE_VERSION,
    currentZoneId: firstZoneId(),
    unlockedZoneIds: [firstZoneId()],
    capturesByZone,
    discoveredSpecies: [],
    settings: {
      muted: Boolean(options.muted ?? false),
      reducedMotion: Boolean(options.reducedMotion ?? false),
    },
    updatedAt: 0,
  };
}

export function getUnlockedZoneIds(capturesByZone) {
  const unlocked = [firstZoneId()];
  for (let index = 0; index < ZONES.length - 1; index += 1) {
    const zone = ZONES[index];
    const nextZone = ZONES[index + 1];
    const total = safeCount(capturesByZone?.[zone.id]?.total);
    if (total >= zone.quota) unlocked.push(nextZone.id);
    else break;
  }
  return unlocked;
}

export function normalizeSave(raw, options = {}) {
  const defaultReducedMotion = Boolean(options.defaultReducedMotion ?? false);
  const defaultMuted = Boolean(options.defaultMuted ?? false);
  const fallback = createDefaultSave({
    reducedMotion: defaultReducedMotion,
    muted: defaultMuted,
  });

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    fallback.unlockedZoneIds = getUnlockedZoneIds(fallback.capturesByZone);
    return fallback;
  }

  const rawSettings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const save = createDefaultSave({
    reducedMotion: typeof rawSettings.reducedMotion === 'boolean'
      ? rawSettings.reducedMotion
      : defaultReducedMotion,
    muted: typeof rawSettings.muted === 'boolean' ? rawSettings.muted : defaultMuted,
  });

  const rawZones = raw.capturesByZone && typeof raw.capturesByZone === 'object'
    ? raw.capturesByZone
    : {};
  const discovered = new Set();

  for (const zone of ZONES) {
    const rawZone = rawZones[zone.id];
    if (!rawZone || typeof rawZone !== 'object') continue;
    const bySpecies = {};
    let speciesSum = 0;
    if (rawZone.bySpecies && typeof rawZone.bySpecies === 'object') {
      for (const [speciesId, count] of Object.entries(rawZone.bySpecies)) {
        if (!SPECIES[speciesId]) continue;
        const normalizedCount = safeCount(count);
        if (normalizedCount > 0) {
          bySpecies[speciesId] = normalizedCount;
          speciesSum += normalizedCount;
          discovered.add(speciesId);
        }
      }
    }
    const total = Math.max(safeCount(rawZone.total), speciesSum);
    save.capturesByZone[zone.id] = { total, bySpecies };
  }

  save.discoveredSpecies = [...discovered];
  save.unlockedZoneIds = getUnlockedZoneIds(save.capturesByZone);

  const requestedZone = typeof raw.currentZoneId === 'string' && ZONES_BY_ID[raw.currentZoneId]
    ? raw.currentZoneId
    : null;
  save.currentZoneId = requestedZone && save.unlockedZoneIds.includes(requestedZone)
    ? requestedZone
    : firstZoneId();

  save.updatedAt = typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
    ? Math.max(0, raw.updatedAt)
    : 0;

  return save;
}

export function getNextZoneId(zoneId) {
  const zone = ZONES_BY_ID[zoneId];
  if (!zone) return null;
  return ZONES[zone.order + 1]?.id ?? null;
}

export function getQuotaProgress(save, zoneId) {
  const zone = ZONES_BY_ID[zoneId];
  if (!zone) {
    return { total: 0, quota: 0, remaining: 0, ratio: 0, complete: false };
  }
  const total = safeCount(save?.capturesByZone?.[zoneId]?.total);
  const remaining = Math.max(0, zone.quota - total);
  return {
    total,
    quota: zone.quota,
    remaining,
    ratio: zone.quota <= 0 ? 1 : Math.min(1, total / zone.quota),
    complete: total >= zone.quota,
  };
}

export function getRemainingToUnlock(save, zoneId) {
  return getQuotaProgress(save, zoneId).remaining;
}

export function isZoneUnlocked(save, zoneId) {
  return getUnlockedZoneIds(save?.capturesByZone).includes(zoneId);
}

export function isGameComplete(save) {
  const lastZone = ZONES[ZONES.length - 1];
  return getQuotaProgress(save, lastZone.id).complete;
}

export function hasAnyProgress(save) {
  return getTotalCaptures(save) > 0;
}

export function getTotalCaptures(save) {
  if (!save?.capturesByZone) return 0;
  return ZONES.reduce((sum, zone) => sum + safeCount(save.capturesByZone[zone.id]?.total), 0);
}

export function getDiscoveredCount(save) {
  if (!Array.isArray(save?.discoveredSpecies)) return 0;
  return new Set(save.discoveredSpecies.filter((speciesId) => Boolean(SPECIES[speciesId]))).size;
}

export function recordCapture(save, zoneId, speciesId) {
  const zone = ZONES_BY_ID[zoneId];
  const species = SPECIES[speciesId];
  if (!zone || !species) {
    return {
      save,
      events: {
        zoneId,
        speciesId,
        newDiscovery: false,
        quotaJustCompleted: false,
        zoneUnlocked: null,
        gameCompleted: false,
        newlyUnlocked: [],
      },
    };
  }

  const zoneCapture = save.capturesByZone?.[zoneId] ?? { total: 0, bySpecies: {} };
  const beforeTotal = safeCount(zoneCapture.total);
  const beforeUnlocked = getUnlockedZoneIds(save.capturesByZone);
  const previousSpeciesCount = safeCount(zoneCapture.bySpecies?.[speciesId]);
  const discoveredSpecies = Array.isArray(save.discoveredSpecies) ? save.discoveredSpecies : [];
  const newDiscovery = !discoveredSpecies.includes(speciesId);

  const next = {
    ...save,
    version: SAVE_VERSION,
    capturesByZone: {
      ...save.capturesByZone,
      [zoneId]: {
        total: beforeTotal + 1,
        bySpecies: {
          ...(zoneCapture.bySpecies ?? {}),
          [speciesId]: previousSpeciesCount + 1,
        },
      },
    },
    discoveredSpecies: newDiscovery ? [...discoveredSpecies, speciesId] : [...discoveredSpecies],
    settings: { ...save.settings },
  };
  next.unlockedZoneIds = getUnlockedZoneIds(next.capturesByZone);

  const newlyUnlocked = next.unlockedZoneIds.filter((id) => !beforeUnlocked.includes(id));
  const quotaJustCompleted = beforeTotal < zone.quota && beforeTotal + 1 >= zone.quota;
  const nextZoneId = getNextZoneId(zoneId);
  const zoneUnlocked = nextZoneId && newlyUnlocked.includes(nextZoneId) ? nextZoneId : null;
  const lastZone = ZONES[ZONES.length - 1];
  const gameCompleted = zone.id === lastZone.id && quotaJustCompleted;

  return {
    save: next,
    events: {
      zoneId,
      speciesId,
      newDiscovery,
      quotaJustCompleted,
      zoneUnlocked,
      gameCompleted,
      newlyUnlocked,
    },
  };
}
