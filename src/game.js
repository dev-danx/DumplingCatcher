import { SPECIES, TUNING, ZONES, ZONES_BY_ID } from './config.js';
import { circleHitsObstacle } from './collision.js';
import {
  beginCapture,
  createDumpling,
  createPlayer,
  isPlayerTouchingDumpling,
  orbitSpawnRadius,
  updateDumpling,
  updatePlayer,
} from './entities.js';
import {
  createDefaultSave,
  getNextZoneId,
  getQuotaProgress,
  recordCapture,
} from './progression.js';
import {
  chooseSpawnSpecies,
  consumePity,
  createPityState,
  createPopulation,
  pickSpawnPosition,
  updatePity,
} from './spawning.js';
import { clearSave, loadSave, saveGame } from './storage.js';
import { TAU, clamp, smoothstep } from './utils.js';

const TRANSITION_OUT = 0.34;
const TRANSITION_IN = 0.4;
const TRANSITION_OUT_CALM = 0.22;
const TRANSITION_IN_CALM = 0.26;
const GATE_TOAST_COOLDOWN = 2.4;
const SAVE_DEBOUNCE = 0.35;
const MAX_PARTICLES = 320;
const MAX_FLOATERS = 14;
const CONFETTI_COLORS = ['#f2b84b', '#e86a4a', '#7fae54', '#fff8e8', '#f6bb45'];

export class Game {
  constructor(options = {}) {
    this.renderer = options.renderer ?? null;
    this.ui = options.ui ?? null;
    this.audio = options.audio ?? null;
    this.input = options.input ?? null;
    this.storage = options.storage ?? null;
    this.rng = typeof options.rng === 'function' ? options.rng : Math.random;

    const loaded = loadSave(this.storage, {
      defaultReducedMotion: Boolean(options.defaultReducedMotion ?? false),
    });
    this.loadedInfo = loaded;
    this.save = loaded.save;
    this.persistent = loaded.persistent;
    this.reducedMotion = Boolean(this.save.settings.reducedMotion);

    this.time = 0;
    this.state = 'title';
    this.zone = ZONES[0];
    this.zoneIndex = 0;
    this.player = null;
    this.dumplings = [];
    this.particles = [];
    this.floaters = [];
    this.pendingRespawns = [];
    this.pity = createPityState(this.zone);
    this.camera = { x: this.zone.width / 2, y: this.zone.height / 2 };
    this.fadeAlpha = 0;
    this.transition = null;

    this.gateCooldown = 0;
    this.gateToastCooldown = 0;
    this._pendingComplete = false;
    this._completeTimer = 0;
    this._saveDirty = false;
    this._saveTimer = 0;
    this._hintShown = false;
    this._noSaveWarned = false;

    this._enterTitleScene();
  }

  // ---------------------------------------------------------------------------
  // Scene lifecycle
  // ---------------------------------------------------------------------------

  _createPlayerForZone(zone, entrySide) {
    const margin = 250;
    const preferredX = entrySide === 'right' ? zone.width - margin : margin;
    const preferredY = zone.height / 2;
    const radius = TUNING.playerRadius;
    const candidates = [[0, 0]];
    const offsets = [0, -70, 70, -140, 140, -210, 210];
    for (const dx of offsets) {
      for (const dy of [0, -90, 90, -180, 180]) {
        if (dx === 0 && dy === 0) continue;
        candidates.push([dx, dy]);
      }
    }
    for (const [dx, dy] of candidates) {
      const x = clamp(preferredX + dx, radius + 12, zone.width - radius - 12);
      const y = clamp(preferredY + dy, radius + 12, zone.height - radius - 12);
      if (!zone.obstacles.some((obstacle) => circleHitsObstacle(x, y, radius + 6, obstacle))) {
        return createPlayer(zone, { x, y });
      }
    }
    return createPlayer(zone, { x: preferredX, y: preferredY });
  }

  _spawnAvoidList(zone, includePlayer = true) {
    const avoid = [];
    if (includePlayer && this.player) {
      avoid.push({ x: this.player.x, y: this.player.y, r: this.player.radius + 55 });
    }
    for (const dumpling of this.dumplings) {
      if (!dumpling || dumpling.captured) continue;
      const orbit = dumpling.species.behavior === 'orbit';
      avoid.push({
        x: dumpling.x,
        y: dumpling.y,
        r: orbit ? orbitSpawnRadius(dumpling.species, 0) : dumpling.radius,
      });
    }
    const centerY = zone.height / 2;
    avoid.push({ x: 30, y: centerY, r: 190 }, { x: zone.width - 30, y: centerY, r: 190 });
    return avoid;
  }

  _spawnDumpling(speciesId, options = {}) {
    const zone = this.zone;
    const species = SPECIES[speciesId];
    if (!species) return null;
    const orbit = species.behavior === 'orbit';
    const inflated = orbit
      ? orbitSpawnRadius(species, TUNING.spawnClearance)
      : species.radius + TUNING.spawnClearance;
    const avoid = this._spawnAvoidList(zone, options.includePlayer !== false);
    const rng = this.rng;
    let pos = pickSpawnPosition(zone, inflated, rng, {
      avoid,
      padding: TUNING.spawnPadding,
      maxAttempts: 220,
    });
    if (!pos) {
      const relaxedAvoid = avoid.map((item) => ({ ...item, r: item.r * 0.6 }));
      const relaxedRadius = Math.max(species.radius + 6, inflated * 0.58);
      pos = pickSpawnPosition(zone, relaxedRadius, rng, {
        avoid: relaxedAvoid,
        padding: 60,
        maxAttempts: 220,
      });
    }
    if (!pos) return null;
    const dumpling = createDumpling(speciesId, pos.x, pos.y, { rng });
    this.dumplings.push(dumpling);
    return dumpling;
  }

  _populate(zone) {
    const target = zone.population;
    const plan = createPopulation(zone, target, this.rng);
    let created = 0;
    for (const speciesId of plan) {
      if (this._spawnDumpling(speciesId)) created += 1;
    }
    let attempts = 0;
    while (created < target && attempts < target * 4) {
      attempts += 1;
      const speciesId = chooseSpawnSpecies(zone, this.rng);
      if (speciesId && this._spawnDumpling(speciesId)) created += 1;
    }
  }

  _loadZoneScene(zoneId, options = {}) {
    const zone = ZONES_BY_ID[zoneId] ?? ZONES[0];
    const entrySide = options.entrySide === 'right' ? 'right' : 'left';
    this.zone = zone;
    this.zoneIndex = zone.order;
    if (this.save.currentZoneId !== zone.id) {
      this.save = { ...this.save, currentZoneId: zone.id };
    }
    this.zone.captures = this.save.capturesByZone?.[zone.id]?.total ?? 0;
    this.player = this._createPlayerForZone(zone, entrySide);
    this.dumplings = [];
    this.particles = [];
    this.floaters = [];
    this.pendingRespawns = [];
    this.pity = createPityState(zone);
    this.transition = null;
    this.fadeAlpha = 0;
    this.gateCooldown = 0.45;
    this.gateToastCooldown = 0.6;
    this._pendingComplete = false;
    this._completeTimer = 0;

    this._populate(zone);
    this._snapCameraToPlayer();

    this.ui?.updateHud(this.save, this.zone);
    this.ui?.updateSettings(this.save.settings);
  }

  _titleCameraTarget() {
    const zone = this.zone;
    const calm = this.reducedMotion;
    const x = zone.width / 2 + (calm ? 0 : Math.sin(this.time * 0.12) * 170);
    const y = zone.height / 2 + (calm ? 0 : Math.sin(this.time * 0.085 + 0.6) * 55);
    return this._clampCameraToZone(x, y, zone);
  }

  _enterTitleScene() {
    const savedId = ZONES_BY_ID[this.save.currentZoneId]
      && this.save.unlockedZoneIds?.includes(this.save.currentZoneId)
      ? this.save.currentZoneId
      : ZONES[0].id;
    this._loadZoneScene(savedId, { entrySide: 'left' });
    this.state = 'title';
    this.transition = null;
    this.fadeAlpha = 0;
    const target = this._titleCameraTarget();
    this.camera.x = target.x;
    this.camera.y = target.y;
    this.ui?.hideUnlockBanner();
    this.ui?.setState('title');
    this.ui?.updateSettings(this.save.settings);
    this.ui?.updateTitle(this.save);
    this.ui?.updateHud(this.save, this.zone);
  }

  // ---------------------------------------------------------------------------
  // Public controls
  // ---------------------------------------------------------------------------

  start() {
    if (this.state !== 'title') return;
    const savedId = ZONES_BY_ID[this.save.currentZoneId]
      && this.save.unlockedZoneIds?.includes(this.save.currentZoneId)
      ? this.save.currentZoneId
      : ZONES[0].id;
    this._loadZoneScene(savedId, { entrySide: 'left' });
    this.state = 'playing';
    this.ui?.setState('playing');
    this.ui?.updateHud(this.save, this.zone);
    this.ui?.updateTitle(this.save);
    this.audio?.play('ui');
    this.flushSave();

    if (!this.persistent && !this._noSaveWarned) {
      this._noSaveWarned = true;
      this.ui?.showToast("Heads up: this browser isn't letting the game save progress.", {
        tone: 'warn',
        duration: 4200,
      });
    }
    if (!this._hintShown) {
      this._hintShown = true;
      this.ui?.showToast('Bump into a dumpling to squish-catch it!', {
        tone: 'info',
        duration: 3200,
      });
    }
  }

  continueGame() {
    this.start();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input?.clear?.();
    this.ui?.hideUnlockBanner();
    this.flushSave();
    this.ui?.setState('paused');
    this.audio?.play('pause');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui?.setState('playing');
    this.audio?.play('ui');
  }

  togglePause() {
    if (this.state === 'playing') this.pause();
    else if (this.state === 'paused' && !this.ui?.isModalOpen?.()) this.resume();
  }

  toggleMute() {
    const muted = !this.save.settings.muted;
    this.save = { ...this.save, settings: { ...this.save.settings, muted } };
    this.audio?.setMuted(muted);
    this.ui?.updateSettings(this.save.settings);
    this.flushSave();
    if (!muted) this.audio?.play('ui');
  }

  toggleMotion() {
    const reducedMotion = !this.save.settings.reducedMotion;
    this.save = { ...this.save, settings: { ...this.save.settings, reducedMotion } };
    this.reducedMotion = reducedMotion;
    this.ui?.updateSettings(this.save.settings);
    this.flushSave();
    this.audio?.play('ui');
  }

  backToTitle() {
    if (this.state !== 'paused' && this.state !== 'complete') return;
    this.input?.clear?.();
    this.flushSave();
    this._enterTitleScene();
    this.audio?.play('ui');
  }

  resetProgress() {
    if (this.state !== 'paused') return;
    const settings = {
      muted: Boolean(this.save.settings.muted),
      reducedMotion: Boolean(this.save.settings.reducedMotion),
    };
    this.input?.clear?.();
    clearSave(this.storage);
    this.save = createDefaultSave(settings);
    this.save.updatedAt = Date.now();
    this.reducedMotion = Boolean(this.save.settings.reducedMotion);
    saveGame(this.storage, this.save);
    this._saveDirty = false;
    this._saveTimer = 0;
    this._enterTitleScene();
    this.ui?.showToast('Progress reset. A fresh trail awaits!', { tone: 'info', duration: 3000 });
    this.audio?.play('ui');
  }

  keepExploring() {
    if (this.state !== 'complete') return;
    this.state = 'playing';
    this.gateCooldown = 0.5;
    this.input?.clear?.();
    this.ui?.setState('playing');
    this.ui?.updateHud(this.save, this.zone);
    this.audio?.play('ui');
  }

  handleCommand(command) {
    if (command === 'mute') {
      this.toggleMute();
      return;
    }
    if (command === 'pause') {
      this.togglePause();
      return;
    }
    if (command === 'escape') {
      if (this.ui?.closeTopModal?.()) return;
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
    }
  }

  onResize() {
    if (this.state === 'title') {
      const target = this._titleCameraTarget();
      this.camera.x = target.x;
      this.camera.y = target.y;
      return;
    }
    if (this.player && this.state !== 'complete') {
      this._snapCameraToPlayer();
      return;
    }
    const clamped = this._clampCameraToZone(this.camera.x, this.camera.y);
    this.camera.x = clamped.x;
    this.camera.y = clamped.y;
  }

  onPageHide() {
    this.flushSave();
  }

  onVisibilityChange(hidden) {
    if (hidden) {
      if (this.state === 'playing') this.pause();
      this.flushSave();
    }
  }

  // ---------------------------------------------------------------------------
  // Persistence
  // ---------------------------------------------------------------------------

  _scheduleSave() {
    this._saveDirty = true;
    this._saveTimer = SAVE_DEBOUNCE;
  }

  _tickSave(dt) {
    if (!this._saveDirty) return;
    this._saveTimer -= dt;
    if (this._saveTimer <= 0) this.flushSave();
  }

  flushSave() {
    this._saveDirty = false;
    this._saveTimer = 0;
    if (!this.storage) return false;
    const stamped = { ...this.save, updatedAt: Date.now() };
    this.save = stamped;
    const ok = saveGame(this.storage, stamped);
    if (!ok) this.persistent = false;
    return ok;
  }

  // ---------------------------------------------------------------------------
  // Camera
  // ---------------------------------------------------------------------------

  _clampCameraToZone(x, y, zone = this.zone) {
    const zoom = this.renderer?.zoom || 1;
    const width = this.renderer?.width || 1280;
    const height = this.renderer?.height || 720;
    const halfW = width / (2 * zoom);
    const halfH = height / (2 * zoom);
    const cx = halfW * 2 >= zone.width ? zone.width / 2 : clamp(x, halfW, zone.width - halfW);
    const cy = halfH * 2 >= zone.height ? zone.height / 2 : clamp(y, halfH, zone.height - halfH);
    return { x: cx, y: cy };
  }

  _snapCameraToPlayer() {
    if (!this.player) return;
    const target = this._clampCameraToZone(this.player.x, this.player.y);
    this.camera.x = target.x;
    this.camera.y = target.y;
  }

  _updateCamera(dt) {
    if (!this.player) return;
    const target = this._clampCameraToZone(this.player.x, this.player.y);
    if (this.reducedMotion) {
      this.camera.x = target.x;
      this.camera.y = target.y;
      return;
    }
    const blend = 1 - Math.exp(-TUNING.cameraFollow * dt);
    this.camera.x += (target.x - this.camera.x) * blend;
    this.camera.y += (target.y - this.camera.y) * blend;
    const clamped = this._clampCameraToZone(this.camera.x, this.camera.y);
    this.camera.x = clamped.x;
    this.camera.y = clamped.y;
  }

  // ---------------------------------------------------------------------------
  // Effects: particles & floaters
  // ---------------------------------------------------------------------------

  _pushParticle(particle) {
    this.particles.push(particle);
    if (this.particles.length > MAX_PARTICLES) {
      this.particles.splice(0, this.particles.length - MAX_PARTICLES);
    }
  }

  _addFloater(text, x, y, options = {}) {
    const life = options.life ?? 1.2;
    this.floaters.push({
      text,
      x,
      y,
      vx: options.vx ?? 0,
      vy: options.vy ?? -34,
      color: options.color ?? '#fff8e8',
      size: options.size ?? 24,
      life,
      maxLife: life,
    });
    if (this.floaters.length > MAX_FLOATERS) {
      this.floaters.splice(0, this.floaters.length - MAX_FLOATERS);
    }
  }

  _spawnCaptureBurst(dumpling, species) {
    const rng = this.rng;
    const calm = this.reducedMotion;
    const rare = species.rarity === 'rare';
    const x = dumpling.x;
    const y = dumpling.y - dumpling.radius * 0.25;
    const accent = species.palette.accent || '#f2b84b';
    const body = species.palette.body || '#fff8e8';

    this._pushParticle({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      gravity: 0,
      drag: 0,
      size: dumpling.radius * (rare ? 2.3 : 1.9),
      color: rare ? '#ffe08a' : '#fff8e8',
      life: 0.42,
      maxLife: 0.42,
      alpha: 0.95,
    });

    if (rare) {
      this._pushParticle({
        kind: 'ring',
        x,
        y,
        vx: 0,
        vy: 0,
        gravity: 0,
        drag: 0,
        size: dumpling.radius * 2.9,
        color: '#f2b84b',
        life: 0.58,
        maxLife: 0.58,
        alpha: 0.8,
      });
    }

    const count = Math.max(2, Math.round((rare ? 10 : 6) * (calm ? 0.4 : 1)));
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * TAU + rng() * 0.9;
      const speed = 65 + rng() * 135;
      const roll = index % 3;
      const kind = roll === 0 ? 'star' : roll === 1 ? 'confetti' : 'spark';
      const color = roll === 0
        ? (rare ? '#ffe08a' : '#f2b84b')
        : roll === 1
          ? accent
          : body;
      const life = 0.48 + rng() * 0.36;
      this._pushParticle({
        kind,
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        gravity: 105,
        drag: 2.2,
        size: kind === 'confetti' ? 4 + rng() * 2.5 : 5 + rng() * 4.5,
        color,
        rotation: rng() * TAU,
        vr: (rng() * 2 - 1) * 7,
        life,
        maxLife: life,
      });
    }

    if (!calm) {
      const puffs = rare ? 4 : 2;
      for (let index = 0; index < puffs; index += 1) {
        const angle = rng() * TAU;
        const speed = 18 + rng() * 42;
        const life = 0.32 + rng() * 0.16;
        this._pushParticle({
          kind: 'puff',
          x: x + (rng() - 0.5) * dumpling.radius,
          y: y + (rng() - 0.5) * dumpling.radius * 0.6,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 26,
          gravity: -24,
          drag: 3.2,
          size: 3.5 + rng() * 3,
          color: '#fff8e8',
          life,
          maxLife: life,
          alpha: 0.8,
        });
      }
    }
  }

  _spawnCelebrationBurst() {
    const rng = this.rng;
    const calm = this.reducedMotion;
    const x = this.player?.x ?? this.zone.width / 2;
    const y = this.player?.y ?? this.zone.height / 2;
    const count = calm ? 8 : 26;
    for (let index = 0; index < count; index += 1) {
      const angle = -Math.PI / 2 + (rng() - 0.5) * 2.4;
      const speed = 120 + rng() * 210;
      const life = 0.9 + rng() * 0.7;
      this._pushParticle({
        kind: index % 2 === 0 ? 'confetti' : 'star',
        x: x + (rng() - 0.5) * 30,
        y: y - 10 + (rng() - 0.5) * 20,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        gravity: 240,
        drag: 1.4,
        size: index % 2 === 0 ? 5 + rng() * 3 : 6 + rng() * 4,
        color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
        rotation: rng() * TAU,
        vr: (rng() * 2 - 1) * 8,
        life,
        maxLife: life,
      });
    }
  }

  _spawnCompleteConfetti() {
    const rng = this.rng;
    const calm = this.reducedMotion;
    const zoom = this.renderer?.zoom || 1;
    const width = (this.renderer?.width || 1280) / zoom;
    const height = (this.renderer?.height || 720) / zoom;
    const count = calm ? 26 : 120;
    for (let index = 0; index < count; index += 1) {
      const life = 1.7 + rng() * 1.7;
      this._pushParticle({
        kind: index % 4 === 0 ? 'star' : 'confetti',
        x: this.camera.x + (rng() - 0.5) * width * 0.96,
        y: this.camera.y - height * 0.56 + rng() * 50,
        vx: (rng() - 0.5) * 150,
        vy: -20 + rng() * 170,
        gravity: 155,
        drag: 0.9,
        size: index % 4 === 0 ? 6 + rng() * 5 : 5 + rng() * 4,
        color: CONFETTI_COLORS[Math.floor(rng() * CONFETTI_COLORS.length)],
        rotation: rng() * TAU,
        vr: (rng() * 2 - 1) * 10,
        life,
        maxLife: life,
      });
    }
  }

  _updateEffects(dt) {
    for (let index = this.particles.length - 1; index >= 0; index -= 1) {
      const particle = this.particles[index];
      particle.life -= dt;
      if (particle.life <= 0) {
        this.particles.splice(index, 1);
        continue;
      }
      const drag = particle.drag ?? 0;
      const damp = drag > 0 ? Math.exp(-drag * dt) : 1;
      particle.vx = (particle.vx ?? 0) * damp;
      particle.vy = ((particle.vy ?? 0) + (particle.gravity ?? 0) * dt) * damp;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.rotation = (particle.rotation ?? 0) + (particle.vr ?? 0) * dt;
    }

    for (let index = this.floaters.length - 1; index >= 0; index -= 1) {
      const floater = this.floaters[index];
      floater.life -= dt;
      if (floater.life <= 0) {
        this.floaters.splice(index, 1);
        continue;
      }
      floater.x += (floater.vx ?? 0) * dt;
      floater.y += (floater.vy ?? -34) * dt;
      floater.vy = (floater.vy ?? -34) * Math.exp(-1.4 * dt);
    }
  }

  // ---------------------------------------------------------------------------
  // Gameplay updates
  // ---------------------------------------------------------------------------

  _capture(dumpling) {
    const zone = this.zone;
    const species = dumpling.species;
    beginCapture(this.player, dumpling);

    const result = recordCapture(this.save, zone.id, dumpling.speciesId ?? species.id);
    this.save = result.save;
    const events = result.events;
    this.zone.captures = this.save.capturesByZone[zone.id]?.total ?? 0;

    this._spawnCaptureBurst(dumpling, species);
    const rare = species.rarity === 'rare';
    this._addFloater(
      events.newDiscovery ? `New! ${species.name}` : `${species.name}!`,
      dumpling.x,
      dumpling.y - dumpling.radius * 1.5 - 10,
      {
        color: events.newDiscovery || rare ? '#ffe08a' : '#fff8e8',
        size: events.newDiscovery ? 27 : 24,
        life: 1.15,
        vy: -36,
      },
    );
    this.pendingRespawns.push({ remaining: TUNING.respawnDelay });
    this._scheduleSave();

    this.ui?.updateHud(this.save, zone);
    this.ui?.pulseQuota();

    if (events.newDiscovery) {
      this.audio?.play('discovery');
      this.ui?.showToast(`New discovery: ${species.name}!`, { tone: 'unlock', duration: 3200 });
    } else if (rare) {
      this.audio?.play('rare-capture');
      this.ui?.showToast(`Rare find: ${species.name}!`, { tone: 'rare', duration: 2800 });
    } else {
      this.audio?.play('capture');
    }

    if (events.zoneUnlocked) {
      const unlockedZone = ZONES_BY_ID[events.zoneUnlocked];
      this.audio?.play('unlock');
      this._spawnCelebrationBurst();
      if (unlockedZone) this.ui?.showUnlockBanner(unlockedZone);
    }

    if (events.gameCompleted) {
      this._pendingComplete = true;
      this._completeTimer = TUNING.celebrationDelay;
      this._spawnCelebrationBurst();
    }

    const progress = getQuotaProgress(this.save, zone.id);
    if (events.quotaJustCompleted && !events.gameCompleted && !events.zoneUnlocked) {
      this.ui?.showToast(`Final quota filled in ${zone.name}!`, { tone: 'unlock', duration: 2800 });
    } else if (!progress.complete && progress.remaining === 3) {
      this.ui?.showToast(`Just 3 more to unlock the next trail!`, { tone: 'info', duration: 2200 });
    }
  }

  _notifyGate(message, options = {}) {
    if (this.gateToastCooldown > 0) return;
    this.gateToastCooldown = GATE_TOAST_COOLDOWN;
    this.ui?.showToast(message, {
      tone: options.locked ? 'warn' : 'info',
      duration: 2400,
    });
    if (options.locked) this.audio?.play('locked');
  }

  _startTransition(toZoneId, entrySide) {
    if (this.state !== 'playing') return;
    this.state = 'transitioning';
    this.transition = {
      toZoneId,
      entrySide,
      phase: 'out',
      elapsed: 0,
      outDuration: this.reducedMotion ? TRANSITION_OUT_CALM : TRANSITION_OUT,
      inDuration: this.reducedMotion ? TRANSITION_IN_CALM : TRANSITION_IN,
    };
    this.player.vx = 0;
    this.player.vy = 0;
    this.input?.clear?.();
    this.gateCooldown = 0;
    this.ui?.hideUnlockBanner();
    this.flushSave();
    this.audio?.play('gate');
  }

  _advanceTransition(dt) {
    const tr = this.transition;
    if (!tr) {
      this.state = 'playing';
      this.fadeAlpha = 0;
      return;
    }
    tr.elapsed += dt;
    if (tr.phase === 'out') {
      this.fadeAlpha = smoothstep(tr.elapsed / tr.outDuration);
      if (tr.elapsed >= tr.outDuration) {
        const toZoneId = tr.toZoneId;
        const entrySide = tr.entrySide;
        this._loadZoneScene(toZoneId, { entrySide });
        this.transition = {
          toZoneId,
          entrySide,
          phase: 'in',
          elapsed: 0,
          outDuration: tr.outDuration,
          inDuration: tr.inDuration,
        };
        this.state = 'transitioning';
        this.fadeAlpha = 1;
      }
      return;
    }
    this.fadeAlpha = 1 - smoothstep(tr.elapsed / tr.inDuration);
    if (tr.elapsed >= tr.inDuration) {
      this.transition = null;
      this.fadeAlpha = 0;
      this.state = 'playing';
      this.flushSave();
      this.ui?.setState('playing');
      this.ui?.updateHud(this.save, this.zone);
      this.ui?.showToast(`Arrived in ${this.zone.name}`, { tone: 'info', duration: 2000 });
    }
  }

  _handleGates() {
    if (this.state !== 'playing' || this.gateCooldown > 0) return;
    const zone = this.zone;
    const player = this.player;
    if (Math.abs(player.y - zone.height / 2) > TUNING.gateHalfHeight + 6) return;

    const leftThreshold = TUNING.gateTriggerMargin;
    const rightThreshold = zone.width - TUNING.gateTriggerMargin;

    if (player.x < leftThreshold) {
      if (zone.order > 0) {
        this._startTransition(ZONES[zone.order - 1].id, 'right');
      } else {
        player.x = leftThreshold + 14;
        if (player.vx < 0) player.vx = 0;
        this._notifyGate('This is where the trail begins.');
      }
    } else if (player.x > rightThreshold) {
      const nextZoneId = getNextZoneId(zone.id);
      if (!nextZoneId) {
        player.x = rightThreshold - 14;
        if (player.vx > 0) player.vx = 0;
        this._notifyGate('Trail\u2019s end \u2014 enjoy the moonlight.');
      } else if (this.save.unlockedZoneIds.includes(nextZoneId)) {
        this._startTransition(nextZoneId, 'left');
      } else {
        player.x = rightThreshold - 14;
        if (player.vx > 0) player.vx = 0;
        const nextZone = ZONES_BY_ID[nextZoneId];
        const progress = getQuotaProgress(this.save, zone.id);
        this._notifyGate(
          `Catch ${progress.remaining} more to unlock ${nextZone.name}.`,
          { locked: true },
        );
      }
    }
  }

  _updatePity(dt) {
    const pitySpecies = this.pity.species;
    let present = false;
    if (pitySpecies) {
      for (const dumpling of this.dumplings) {
        if (!dumpling.captured && dumpling.speciesId === pitySpecies) {
          present = true;
          break;
        }
      }
    }
    this.pity = updatePity(this.pity, dt, present);
  }

  _updateRespawns(dt) {
    for (let index = this.pendingRespawns.length - 1; index >= 0; index -= 1) {
      const pending = this.pendingRespawns[index];
      pending.remaining -= dt;
      if (pending.remaining > 0) continue;

      const pitySpecies = this.pity.species;
      const hasPityOnField = Boolean(pitySpecies) && this.dumplings.some(
        (dumpling) => !dumpling.captured && dumpling.speciesId === pitySpecies,
      );
      const forcePity = Boolean(this.pity.ready) && !hasPityOnField;
      const speciesId = chooseSpawnSpecies(this.zone, this.rng, { forcePity });
      if (!speciesId) {
        this.pendingRespawns.splice(index, 1);
        continue;
      }
      const spawned = this._spawnDumpling(speciesId);
      if (spawned) {
        this.pendingRespawns.splice(index, 1);
        if (forcePity && speciesId === pitySpecies) {
          this.pity = consumePity(this.pity);
        }
      } else {
        pending.remaining = 0.4;
      }
    }
  }

  _updatePlaying(dt) {
    const zone = this.zone;
    const player = this.player;
    this.gateCooldown = Math.max(0, this.gateCooldown - dt);
    this.gateToastCooldown = Math.max(0, this.gateToastCooldown - dt);

    const movement = this.input?.getMovementVector?.() ?? { x: 0, y: 0 };
    updatePlayer(player, movement, dt, zone);

    for (let index = this.dumplings.length - 1; index >= 0; index -= 1) {
      const dumpling = this.dumplings[index];
      if (dumpling.captured) {
        updateDumpling(dumpling, dt, { zone, player, rng: this.rng });
        if (dumpling.captureT >= 1) this.dumplings.splice(index, 1);
        continue;
      }
      updateDumpling(dumpling, dt, { zone, player, rng: this.rng });
      if (player.captureCooldown <= 0 && isPlayerTouchingDumpling(player, dumpling, 2)) {
        this._capture(dumpling);
      }
    }

    this._updatePity(dt);
    this._updateRespawns(dt);
    this._updateEffects(dt);
    this._updateCamera(dt);

    this._handleGates();
    if (this.state !== 'playing') return;

    if (this._pendingComplete) {
      this._completeTimer -= dt;
      if (this._completeTimer <= 0) {
        this._showComplete();
        return;
      }
    }

    this._tickSave(dt);
  }

  _showComplete() {
    this.state = 'complete';
    this._pendingComplete = false;
    this._completeTimer = 0;
    if (this.player) {
      this.player.vx = 0;
      this.player.vy = 0;
    }
    this.input?.clear?.();
    this.flushSave();
    this._spawnCompleteConfetti();
    this.ui?.hideUnlockBanner();
    this.ui?.updateHud(this.save, this.zone);
    this.ui?.showComplete(this.save);
    this.audio?.play('complete');
  }

  _updateTitleScene(dt) {
    const zone = this.zone;
    for (const dumpling of this.dumplings) {
      updateDumpling(dumpling, dt, { zone, player: null, rng: this.rng });
    }
    this._updateEffects(dt);
    const target = this._titleCameraTarget();
    this.camera.x += (target.x - this.camera.x) * (1 - Math.exp(-3 * dt));
    this.camera.y += (target.y - this.camera.y) * (1 - Math.exp(-3 * dt));
    this.fadeAlpha = 0;
  }

  _updateCompleteScene(dt) {
    const zone = this.zone;
    for (let index = this.dumplings.length - 1; index >= 0; index -= 1) {
      const dumpling = this.dumplings[index];
      updateDumpling(dumpling, dt, { zone, player: null, rng: this.rng });
      if (dumpling.captured && dumpling.captureT >= 1) this.dumplings.splice(index, 1);
    }
    this._updateEffects(dt);
  }

  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const step = Math.min(dt, TUNING.maxDelta);
    if (this.state === 'paused') return;
    this.time += step;
    switch (this.state) {
      case 'title':
        this._updateTitleScene(step);
        break;
      case 'playing':
        this._updatePlaying(step);
        break;
      case 'transitioning':
        this._advanceTransition(step);
        this._updateEffects(step);
        break;
      case 'complete':
        this._updateCompleteScene(step);
        break;
      default:
        break;
    }
  }
}
