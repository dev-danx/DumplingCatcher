import test from 'node:test';
import assert from 'node:assert/strict';

import { SPECIES, TUNING, ZONES, ZONES_BY_ID } from '../src/config.js';
import { Game } from '../src/game.js';
import { SAVE_KEY } from '../src/progression.js';
import { mulberry32 } from '../src/utils.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

function createMockUi() {
  const calls = [];
  const ui = {
    calls,
    state: 'title',
    settings: null,
    lastZone: null,
    unlockedBanner: null,
    completedSave: null,
    setState(state) {
      ui.state = state;
      calls.push(['setState', state]);
    },
    updateHud(save, zone) {
      ui.lastZone = zone.id;
      calls.push(['updateHud', zone.id, save.capturesByZone?.[zone.id]?.total ?? 0]);
    },
    updateSettings(settings) {
      ui.settings = { ...settings };
      calls.push(['updateSettings']);
    },
    updateTitle() { calls.push(['updateTitle']); },
    hideUnlockBanner() { calls.push(['hideUnlockBanner']); },
    showUnlockBanner(zone) {
      ui.unlockedBanner = zone;
      calls.push(['showUnlockBanner', zone.id]);
    },
    showToast(message, options) {
      calls.push(['showToast', message, options?.tone ?? 'info']);
    },
    pulseQuota() { calls.push(['pulseQuota']); },
    showComplete(save) {
      ui.completedSave = save;
      calls.push(['showComplete']);
      ui.setState('complete');
    },
    isModalOpen() { return false; },
    closeTopModal() { return false; },
  };
  return ui;
}

function createMockInput() {
  const input = {
    vector: { x: 0, y: 0 },
    cleared: 0,
    getMovementVector() { return input.vector; },
    clear() { input.cleared += 1; },
  };
  return input;
}

function createSpyAudio() {
  const played = [];
  return {
    played,
    muted: false,
    play(name) { played.push(name); },
    setMuted(muted) { this.muted = Boolean(muted); },
    names() { return played.slice(); },
  };
}

function setup(seed = 202, options = {}) {
  const storage = options.storage ?? createMemoryStorage();
  const ui = createMockUi();
  const input = createMockInput();
  const audio = createSpyAudio();
  const game = new Game({
    storage,
    ui,
    input,
    audio,
    rng: mulberry32(seed),
    defaultReducedMotion: Boolean(options.reducedMotion),
  });
  return { game, storage, ui, input, audio };
}

function step(game, seconds, dt = 1 / 60) {
  const frames = Math.round(seconds / dt);
  for (let i = 0; i < frames; i += 1) game.update(dt);
}

function activeDumplings(game) {
  return game.dumplings.filter((dumpling) => !dumpling.captured);
}

function hasToast(ui, fragment) {
  return ui.calls.some((call) => call[0] === 'showToast' && call[1].includes(fragment));
}

function audioPlayed(audio, name) {
  return audio.played.includes(name);
}

function findSafeSpot(game) {
  const { zone, player } = game;
  const obstacles = zone.obstacles;
  const active = activeDumplings(game);
  let best = null;
  let bestDistance = -1;
  for (let x = 200; x <= zone.width - 200; x += 80) {
    for (let y = 170; y <= zone.height - 170; y += 70) {
      // Keep away from gates and the middle corridor used by transitions.
      if (Math.abs(y - zone.height / 2) < 150) continue;
      if (obstacles.some((o) => Math.hypot(x - o.x, y - o.y) < o.r + player.radius + 40)) continue;
      let nearest = Infinity;
      for (const dumpling of active) {
        const distance = Math.hypot(x - dumpling.x, y - dumpling.y);
        if (distance < nearest) nearest = distance;
      }
      for (const item of active) {
        const orbitReach = item.species.behavior === 'orbit' ? 70 : 0;
        if (Math.hypot(x - item.x, y - item.y) < item.radius + player.radius + 60 + orbitReach) {
          nearest = -1;
        }
      }
      if (nearest > bestDistance) {
        bestDistance = nearest;
        best = { x, y };
      }
    }
  }
  return best;
}

function captureOne(game) {
  const target = activeDumplings(game).find((d) => !d.captured);
  assert.ok(target, 'there should be an uncaptured dumpling');
  game.player.x = target.x;
  game.player.y = target.y;
  game.player.vx = 0;
  game.player.vy = 0;
  game.player.captureCooldown = 0;
  game.update(1 / 60);
  return target;
}

test('boots into a populated title scene for every zone', () => {
  const { game, ui, storage } = setup();
  assert.equal(game.state, 'title');
  assert.equal(game.zone.id, ZONES[0].id);
  assert.equal(game.zone, ZONES[0]);
  assert.equal(ui.state, 'title');
  assert.equal(game.dumplings.length, ZONES[0].population);
  assert.equal(activeDumplings(game).length, ZONES[0].population);
  for (const dumpling of game.dumplings) {
    assert.ok(ZONES[0].spawns.some((entry) => entry.species === dumpling.speciesId));
    assert.ok(SPECIES[dumpling.speciesId]);
  }
  // Nothing is saved to storage until the player starts.
  assert.equal(storage.getItem(SAVE_KEY), null);

  // Title scene animates without changing progress.
  step(game, 1.5);
  assert.equal(game.state, 'title');
  assert.equal(ui.calls.some((call) => call[0] === 'setState' && call[1] === 'playing'), false);

  // Each zone's population plan fits inside its own spawn table.
  for (const zone of ZONES) {
    const scene = setup(zone.seed);
    scene.game.save.currentZoneId = zone.id;
    scene.game.save.unlockedZoneIds = ZONES.slice(0, zone.order + 1).map((z) => z.id);
    scene.game.save.capturesByZone[zone.id].total = 1;
    scene.game._enterTitleScene();
    assert.equal(scene.game.zone.id, zone.id);
    assert.equal(activeDumplings(scene.game).length, zone.population);
    for (const dumpling of scene.game.dumplings) {
      assert.ok(zone.spawns.some((entry) => entry.species === dumpling.speciesId), `${dumpling.speciesId} in ${zone.id}`);
    }
  }
});

test('start moves to play, shows the hint, flushes the save and accepts movement', () => {
  const { game, ui, input, storage, audio } = setup();
  const startingDumplings = game.dumplings.length;
  game.start();
  assert.equal(game.state, 'playing');
  assert.equal(ui.state, 'playing');
  assert.equal(game.dumplings.length, startingDumplings);
  assert.equal(activeDumplings(game).length, ZONES[0].population);
  assert.ok(game.player.x < game.zone.width / 3);
  assert.ok(Math.abs(game.player.y - game.zone.height / 2) < 260);
  assert.ok(hasToast(ui, 'Bump into a dumpling'));
  assert.equal(audioPlayed(audio, 'ui'), true);
  const stored = JSON.parse(storage.getItem(SAVE_KEY));
  assert.equal(stored.capturesByZone[ZONES[0].id].total, 0);
  assert.equal(stored.currentZoneId, ZONES[0].id);

  // Second start call is ignored while playing.
  const callsBefore = ui.calls.length;
  game.start();
  assert.equal(ui.calls.length, callsBefore);

  // Move right for one second: player should travel smoothly and stay off obstacles.
  input.vector = { x: 1, y: 0 };
  const startX = game.player.x;
  step(game, 1);
  assert.ok(game.player.x > startX + 150, `expected movement, moved ${game.player.x - startX}`);
  assert.ok(game.player.x <= game.zone.width - TUNING.playerRadius);
  assert.ok(game.player.vx > 0);
  assert.equal(game.player.facing, 1);
  for (const obstacle of game.zone.obstacles) {
    assert.ok(
      Math.hypot(game.player.x - obstacle.x, game.player.y - obstacle.y) >= obstacle.r + TUNING.playerRadius - 0.5,
      'player must stay out of obstacles',
    );
  }

  // Move left and up; facing flips and bounds clamp.
  input.vector = { x: -1, y: -1 };
  step(game, 0.5);
  assert.equal(game.player.facing, -1);
  assert.ok(game.player.x < game.zone.width - 300);
  // Release the stick: movement eases to a stop.
  input.vector = { x: 0, y: 0 };
  step(game, 2);
  assert.ok(Math.hypot(game.player.vx, game.player.vy) < 1e-6);
});

test('bumping a dumpling captures it, shows feedback and respawns the population', () => {
  const { game, ui, storage, audio } = setup(77);
  game.start();
  step(game, 0.6); // let the gate cooldown settle
  const target = captureOne(game);
  const species = target.species;

  assert.equal(game.save.capturesByZone[ZONES[0].id].total, 1);
  assert.equal(game.zone.captures, 1);
  assert.equal(target.captured, true);
  assert.equal(target.captureT >= 0, true);
  assert.equal(game.save.discoveredSpecies.includes(species.id), true);
  assert.equal(game.pendingRespawns.length, 1);
  assert.ok(game.floaters.some((floater) => floater.text.includes(species.name)));
  assert.ok(game.particles.length > 0);
  assert.ok(ui.calls.some((call) => call[0] === 'pulseQuota'));
  assert.equal(audioPlayed(audio, 'discovery'), true);
  assert.ok(hasToast(ui, `New discovery: ${species.name}!`));
  assert.equal(hasToast(ui, 'discovery'), true);
  const hudCalls = ui.calls.filter((call) => call[0] === 'updateHud');
  const lastHud = hudCalls[hudCalls.length - 1];
  assert.equal(lastHud[2], 1);

  // Player is moved away so nothing else is captured while we wait for the respawn.
  const safe = findSafeSpot(game);
  game.player.x = safe.x;
  game.player.y = safe.y;
  game.player.vx = 0;
  game.player.vy = 0;
  step(game, TUNING.captureAnimation + 0.2);
  assert.equal(game.dumplings.includes(target), false, 'captured dumpling should be removed after its animation');
  assert.equal(activeDumplings(game).length, ZONES[0].population - 1);
  step(game, TUNING.respawnDelay - 0.2 + 0.5);
  assert.equal(game.pendingRespawns.length, 0);
  assert.equal(activeDumplings(game).length, ZONES[0].population, 'population should refill');
  for (const dumpling of activeDumplings(game)) {
    assert.ok(ZONES[0].spawns.some((entry) => entry.species === dumpling.speciesId));
  }
  // Debounced save has flushed the capture to storage.
  const stored = JSON.parse(storage.getItem(SAVE_KEY));
  assert.equal(stored.capturesByZone[ZONES[0].id].total, 1);
  assert.equal(stored.discoveredSpecies.includes(species.id), true);

  // Capturing a second species produces a new discovery message; repeats do not.
  const remainingDiscoveries = new Set(game.save.discoveredSpecies);
  let secondTarget = null;
  for (let i = 0; i < 6 && !secondTarget; i += 1) {
    const candidate = activeDumplings(game).find((d) => !remainingDiscoveries.has(d.speciesId));
    if (candidate) secondTarget = candidate;
    else {
      // Wait for an old one to respawn.
      step(game, 1.9);
      const safeSpot = findSafeSpot(game);
      game.player.x = safeSpot.x;
      game.player.y = safeSpot.y;
    }
  }
  if (secondTarget) {
    game.player.x = secondTarget.x;
    game.player.y = secondTarget.y;
    game.player.vx = 0;
    game.player.vy = 0;
    game.update(1 / 60);
    const secondSpecies = secondTarget.species;
    assert.equal(game.save.discoveredSpecies.includes(secondSpecies.id), true);
    assert.ok(hasToast(ui, `New discovery: ${secondSpecies.name}!`));
  }
});

test('filling a zone quota unlocks the next zone and the right gate travels there', () => {
  const { game, ui, audio } = setup(303);
  game.start();
  step(game, 0.6);
  const zone = game.zone;
  const quota = zone.quota;

  while (game.save.capturesByZone[zone.id].total < quota) {
    captureOne(game);
    const safe = findSafeSpot(game);
    game.player.x = safe.x;
    game.player.y = safe.y;
    game.player.vx = 0;
    game.player.vy = 0;
    if (game.save.capturesByZone[zone.id].total < quota) step(game, TUNING.respawnDelay + 0.7);
  }
  assert.equal(game.save.capturesByZone[zone.id].total, quota);
  assert.deepEqual(game.save.unlockedZoneIds, [ZONES[0].id, ZONES[1].id]);
  assert.equal(game.state, 'playing');
  assert.equal(ui.unlockedBanner?.id, ZONES[1].id);
  assert.equal(audioPlayed(audio, 'unlock'), true);
  assert.ok(hasToast(ui, `New discovery`) || audioPlayed(audio, 'capture'), 'capture feedback was recorded');

  // Before unlocking zone 2, trying the next gate would be blocked; here the gate is open.
  const rightGateX = zone.width - 60;
  game.player.x = rightGateX;
  game.player.y = zone.height / 2;
  game.player.vx = 0;
  game.player.vy = 0;
  game.gateCooldown = 0;
  const hidesBeforeTransition = ui.calls.filter((call) => call[0] === 'hideUnlockBanner').length;
  game.update(1 / 60);
  assert.equal(game.state, 'transitioning');
  assert.equal(ui.calls.filter((call) => call[0] === 'hideUnlockBanner').length, hidesBeforeTransition + 1,
    'the old zone unlock banner must not linger into the next zone');
  assert.equal(game.transition.toZoneId, ZONES[1].id);
  assert.equal(game.transition.entrySide, 'left');
  assert.equal(audioPlayed(audio, 'gate'), true);

  // Mid-transition has loaded the next zone with a right-side entry point.
  step(game, 0.5);
  assert.equal(game.zone.id, ZONES[1].id);
  assert.equal(activeDumplings(game).length, ZONES[1].population);
  for (const dumpling of activeDumplings(game)) {
    assert.ok(ZONES[1].spawns.some((entry) => entry.species === dumpling.speciesId));
  }
  assert.equal(ui.state, 'playing');

  // Transition finishes with the arrival toast and an interactive state.
  step(game, 0.6); // total 1.1s > 0.34 + 0.40
  assert.equal(game.state, 'playing');
  assert.equal(game.transition, null);
  assert.equal(game.fadeAlpha, 0);
  assert.equal(game.zone.id, ZONES[1].id);
  assert.equal(game.player.x, 250, 'the next zone is entered from its left edge');
  assert.ok(hasToast(ui, `Arrived in ${ZONES[1].name}`));
  assert.equal(game.save.currentZoneId, ZONES[1].id);

  // Going back through the left gate returns to the first zone from the right.
  game.gateCooldown = 0;
  game.player.x = 60;
  game.player.y = game.zone.height / 2;
  game.player.vx = 0;
  game.player.vy = 0;
  game.update(1 / 60);
  assert.equal(game.state, 'transitioning');
  assert.equal(game.transition.toZoneId, ZONES[0].id);
  step(game, 1.1);
  assert.equal(game.state, 'playing');
  assert.equal(game.zone.id, ZONES[0].id);
  assert.equal(game.player.x, zone.width - 250);
  assert.equal(game.save.currentZoneId, ZONES[0].id);
  assert.equal(activeDumplings(game).length, ZONES[0].population);
  assert.ok(hasToast(ui, `Arrived in ${ZONES[0].name}`));
});

test('closed gates, edge gates and locked gates push the player back with advice', () => {
  const { game, ui, audio } = setup(404);
  game.start();
  step(game, 0.7);
  const zone = game.zone;
  // Left gate of the first zone is the trail start.
  game.player.x = 60;
  game.player.y = zone.height / 2;
  game.player.vx = -50;
  game.gateCooldown = 0;
  game.gateToastCooldown = 0;
  game.update(1 / 60);
  assert.equal(game.state, 'playing');
  assert.ok(game.player.x > 78);
  assert.ok(hasToast(ui, 'where the trail begins'));

  // Right gate of the first zone is locked before the quota is met.
  game.player.x = zone.width - 60;
  game.player.y = zone.height / 2;
  game.player.vx = 50;
  game.gateCooldown = 0;
  game.gateToastCooldown = 0;
  game.update(1 / 60);
  assert.equal(game.state, 'playing');
  assert.ok(game.player.x < zone.width - 78);
  assert.ok(hasToast(ui, `Catch ${zone.quota} more to unlock ${ZONES[1].name}.`));
  assert.equal(audioPlayed(audio, 'locked'), true);

  // Gate toast has a cooldown so chatter does not spam the player.
  const toastsBefore = ui.calls.filter((call) => call[0] === 'showToast').length;
  game.player.x = zone.width - 60;
  game.player.y = zone.height / 2;
  game.update(1 / 60);
  assert.equal(ui.calls.filter((call) => call[0] === 'showToast').length, toastsBefore);

  // Player moving through the middle of the zone never triggers the gate.
  game.player.x = zone.width - 60;
  game.player.y = 100;
  game.gateCooldown = 0;
  game.gateToastCooldown = 0;
  game.update(1 / 60);
  assert.equal(game.state, 'playing');
  assert.equal(game.player.x > zone.width - 80, true);
});

test('the final zone right gate is always the trail end; keep exploring resumes play', () => {
  const { game, ui, audio, storage } = setup(505);
  const lastZone = ZONES[ZONES.length - 1];
  game.save.currentZoneId = lastZone.id;
  game.save.unlockedZoneIds = ZONES.map((z) => z.id);
  for (const z of ZONES) game.save.capturesByZone[z.id].total = z.quota;
  game.save.capturesByZone[lastZone.id].total = lastZone.quota; // still complete
  game._enterTitleScene();
  assert.equal(game.zone.id, lastZone.id);
  game.start();
  step(game, 0.7);
  assert.equal(game.zone.id, lastZone.id);

  game.player.x = lastZone.width - 60;
  game.player.y = lastZone.height / 2;
  game.gateCooldown = 0;
  game.gateToastCooldown = 0;
  game.update(1 / 60);
  assert.equal(game.state, 'playing');
  assert.ok(hasToast(ui, 'Trail’s end'));
  assert.equal(game.save.updatedAt > 0, true);

  // Simulate the completion state UI handoff manually and resume exploring.
  game._showComplete();
  assert.equal(game.state, 'complete');
  assert.equal(ui.completedSave, game.save);
  assert.equal(audioPlayed(audio, 'complete'), true);
  game.keepExploring();
  assert.equal(game.state, 'playing');
  assert.equal(ui.state, 'playing');
  assert.equal(ui.completedSave, game.save);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).capturesByZone[lastZone.id].total, lastZone.quota);
});

test('final quota completion triggers the complete screen after the celebration delay', () => {
  const { game, ui, audio } = setup(606);
  const lastZone = ZONES[ZONES.length - 1];
  game.save.currentZoneId = lastZone.id;
  game.save.unlockedZoneIds = ZONES.map((z) => z.id);
  for (const z of ZONES) game.save.capturesByZone[z.id].total = z.quota;
  game.save.capturesByZone[lastZone.id].total = lastZone.quota - 1;
  game.save.discoveredSpecies = Object.keys(SPECIES);
  game._enterTitleScene();
  // Force the saved current zone to be respected by start().
  game.start();
  assert.equal(game.zone.id, lastZone.id);
  step(game, 0.7);
  assert.equal(game.save.capturesByZone[lastZone.id].total, lastZone.quota - 1);

  captureOne(game);
  assert.equal(game.save.capturesByZone[lastZone.id].total, lastZone.quota);
  assert.equal(game.state, 'playing');
  assert.equal(ui.completedSave, null, 'completion screen waits for the celebration delay');
  assert.equal(audioPlayed(audio, 'unlock') || audioPlayed(audio, 'rare-capture') || audioPlayed(audio, 'discovery') || audioPlayed(audio, 'capture'), true);

  const safe = findSafeSpot(game);
  game.player.x = safe.x;
  game.player.y = safe.y;
  game.player.vx = 0;
  game.player.vy = 0;
  step(game, 0.4);
  assert.equal(game.state, 'playing');
  step(game, 0.5);
  assert.equal(game.state, 'complete');
  assert.equal(ui.completedSave, game.save);
  assert.equal(ui.state, 'complete');
  assert.equal(audioPlayed(audio, 'complete'), true);
  // World is frozen while the completion card is open.
  const frozenTime = game.time;
  step(game, 0.5);
  assert.ok(game.time > frozenTime, 'complete scene still animates confetti');
  assert.equal(game.state, 'complete');

  // Keep exploring returns to play.
  game.keepExploring();
  assert.equal(game.state, 'playing');
  assert.equal(ui.state, 'playing');
});

test('pause, resume, settings toggles, visibility and back-to-title persist correctly', () => {
  const { game, ui, input, audio, storage } = setup(707);
  game.start();
  step(game, 0.2);
  input.vector = { x: 1, y: 0 };
  step(game, 0.2);
  const hidesBeforePause = ui.calls.filter((call) => call[0] === 'hideUnlockBanner').length;
  game.pause();
  assert.equal(game.state, 'paused');
  assert.equal(ui.state, 'paused');
  assert.equal(ui.calls.filter((call) => call[0] === 'hideUnlockBanner').length, hidesBeforePause + 1,
    'pausing dismisses any unlock banner behind the pause screen');
  assert.equal(audioPlayed(audio, 'pause'), true);
  assert.ok(input.cleared >= 1);
  const pausedTime = game.time;
  input.vector = { x: 1, y: 0 };
  step(game, 0.5);
  assert.equal(game.time, pausedTime, 'the world must not advance while paused');
  game.resume();
  assert.equal(game.state, 'playing');
  assert.equal(ui.state, 'playing');

  // Mute and motion toggles update save, UI, audio and storage.
  assert.equal(game.save.settings.muted, false);
  game.toggleMute();
  assert.equal(game.save.settings.muted, true);
  assert.equal(ui.settings.muted, true);
  assert.equal(audioPlayed(audio, 'ui'), true);
  game.toggleMotion();
  assert.equal(game.save.settings.reducedMotion, true);
  assert.equal(game.reducedMotion, true);
  assert.equal(ui.settings.reducedMotion, true);

  // Escape command pauses when playing and resumes when paused.
  game.handleCommand('escape');
  assert.equal(game.state, 'paused');
  game.handleCommand('escape');
  assert.equal(game.state, 'playing');
  // Pause command toggles.
  game.handleCommand('pause');
  assert.equal(game.state, 'paused');
  game.handleCommand('pause');
  assert.equal(game.state, 'playing');

  // Page visibility pauses a running game and flushes save.
  game.onVisibilityChange(true);
  assert.equal(game.state, 'paused');
  game.handleCommand('mute');
  assert.equal(game.save.settings.muted, false);
  const stored = JSON.parse(storage.getItem(SAVE_KEY));
  assert.equal(stored.settings.reducedMotion, true);
  assert.equal(stored.settings.muted, false);

  // Back to title from pause; settings survive.
  game.backToTitle();
  assert.equal(game.state, 'title');
  assert.equal(ui.state, 'title');
  assert.equal(ui.lastZone, ZONES[0].id);
  assert.equal(game.save.settings.reducedMotion, true);

  // onPageHide flushes a pending save.
  game.flushSave();
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).settings.reducedMotion, true);

  // Reset from pause wipes captures but keeps settings.
  game.start();
  captureOne(game);
  game.pause();
  game.resetProgress();
  assert.equal(game.state, 'title');
  assert.equal(game.save.capturesByZone[ZONES[0].id].total, 0);
  assert.deepEqual(game.save.unlockedZoneIds, [ZONES[0].id]);
  assert.equal(game.save.settings.reducedMotion, true);
  assert.equal(game.reducedMotion, true);
  assert.equal(storage.getItem(SAVE_KEY) !== null, true);
  assert.ok(ui.calls.some((call) => call[0] === 'showToast' && call[1].includes('Progress reset')));
  // resetProgress only works while paused.
  const before = game.save;
  game.resetProgress();
  assert.equal(game.save, before);
});

test('a captured save is reloaded and resumes in the saved unlocked zone', () => {
  const storage = createMemoryStorage();
  const first = setup(808, { storage });
  first.game.start();
  const oldZone = first.game.zone;
  // Give the player progress and unlock zone 2 without all the waiting.
  first.game.save = {
    ...first.game.save,
    unlockedZoneIds: [ZONES[0].id, ZONES[1].id],
    currentZoneId: ZONES[1].id,
    discoveredSpecies: ['pork-bao'],
    capturesByZone: {
      ...first.game.save.capturesByZone,
      [ZONES[0].id]: { total: 8, bySpecies: { 'pork-bao': 8 } },
      [ZONES[1].id]: { total: 2, bySpecies: { 'bamboo-bun': 2 } },
    },
    settings: { muted: true, reducedMotion: true },
  };
  first.game.flushSave();
  assert.notEqual(first.game.zone, ZONES_BY_ID[ZONES[1].id]);

  const audio2 = createSpyAudio();
  const secondUi = createMockUi();
  const second = new Game({
    storage,
    ui: secondUi,
    input: createMockInput(),
    audio: audio2,
    rng: mulberry32(999),
    defaultReducedMotion: false,
  });
  assert.equal(second.state, 'title');
  assert.equal(second.zone.id, ZONES[1].id, 'title scene should preview the saved current zone');
  assert.equal(second.save.currentZoneId, ZONES[1].id);
  assert.equal(second.reducedMotion, true);
  assert.equal(second.save.settings.muted, true);
  assert.equal(second.zone.captures, 2);
  assert.equal(secondUi.lastZone, ZONES[1].id);
  second.start();
  assert.equal(second.state, 'playing');
  assert.equal(second.zone.id, ZONES[1].id);
  assert.equal(second.zone === oldZone, false);
  assert.equal(secondUi.state, 'playing');
  assert.equal(activeDumplings(second).length, ZONES[1].population);
  assert.equal(secondUi.settings.reducedMotion, true);
});

test('onResize keeps the camera inside the zone and centered on a tiny world', () => {
  const { game } = setup(909);
  game.start();
  step(game, 0.2);
  game.player.x = game.zone.width - 100;
  game.onResize();
  const clampX = game.zone.width - (game.renderer?.width ?? 1280) / 2 / (game.renderer?.zoom ?? 1);
  assert.ok(game.camera.x <= game.zone.width);
  if (clampX > 0) assert.ok(game.camera.x > clampX - 400);
  game.player.x = 300;
  game.onResize();
  assert.ok(Number.isFinite(game.camera.x) && Number.isFinite(game.camera.y));
  assert.equal(game.state, 'playing');
  // Title camera target is finite before starting too.
  const second = setup(910);
  second.game.onResize();
  assert.ok(Number.isFinite(second.game.camera.x) && Number.isFinite(second.game.camera.y));
});
