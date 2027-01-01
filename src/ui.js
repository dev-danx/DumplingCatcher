import { ALL_SPECIES, ZONES, ZONES_BY_ID } from './config.js';
import { getDiscoveredCount, getNextZoneId, getQuotaProgress, getTotalCaptures } from './progression.js';
import { hasAnyProgress } from './progression.js';

function byId(id) {
  return document.getElementById(id);
}

function setHidden(element, hidden) {
  if (element) element.hidden = Boolean(hidden);
}

function isVisible(element) {
  return Boolean(element) && !element.hidden;
}

export class UI {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.state = 'title';
    this.howReturnFocus = null;
    this.howOpenedFrom = 'title';
    this._toastTimers = new Set();
    this._bannerTimer = null;
    this._toastCount = 0;

    this.canvas = byId('game-canvas');
    this.titleScreen = byId('title-screen');
    this.howModal = byId('how-modal');
    this.pauseScreen = byId('pause-screen');
    this.resetConfirm = byId('reset-confirm');
    this.completeScreen = byId('complete-screen');
    this.hud = byId('hud');
    this.toastStack = byId('toast-stack');
    this.unlockBanner = byId('unlock-banner');
    this.touchControls = byId('touch-controls');

    this.btnPlay = byId('btn-play');
    this.btnHow = byId('btn-how');
    this.titleProgressNote = byId('title-progress-note');
    this.titleZoneList = byId('title-zone-list');

    this.btnHudHelp = byId('btn-help');
    this.btnHudSound = byId('btn-sound');
    this.btnHudMotion = byId('btn-motion');
    this.btnHudPause = byId('btn-pause');

    this.btnHowClose = byId('btn-how-close');
    this.btnHowDone = byId('btn-how-done');

    this.btnResume = byId('btn-resume');
    this.btnPauseHow = byId('btn-pause-how');
    this.btnBackTitle = byId('btn-back-title');
    this.btnPauseSound = byId('btn-pause-sound');
    this.btnPauseMotion = byId('btn-pause-motion');
    this.btnResetOpen = byId('btn-reset-open');
    this.btnResetCancel = byId('btn-reset-cancel');
    this.btnResetConfirm = byId('btn-reset-confirm');
    this.pauseZoneSummary = byId('pause-zone-summary');

    this.btnContinueExploring = byId('btn-continue-exploring');
    this.btnCompleteTitle = byId('btn-complete-title');
    this.completeStats = byId('complete-stats');

    this.hudZoneStep = byId('hud-zone-step');
    this.hudTotal = byId('hud-total');
    this.hudZoneName = byId('hud-zone-name');
    this.quotaProgress = byId('quota-progress');
    this.quotaFill = byId('quota-fill');
    this.quotaText = byId('quota-text');
    this.zoneGoal = byId('zone-goal');
    this.hudDiscovered = byId('hud-discovered');

    this.unlockBannerZone = byId('unlock-banner-zone');
    this.unlockBannerSub = byId('unlock-banner-sub');

    this._bindEvents();
    this._onKeyDown = this._handleKeyDown.bind(this);
    document.addEventListener('keydown', this._onKeyDown);
  }

  _bindEvents() {
    const on = (element, event, handler) => {
      if (element) element.addEventListener(event, handler);
    };
    on(this.btnPlay, 'click', () => this.callbacks.onPlay?.());
    on(this.btnHow, 'click', () => this.openHow('title'));
    on(this.btnHudHelp, 'click', () => this.openHow(this.state === 'paused' ? 'pause' : 'hud'));
    on(this.btnHowClose, 'click', () => this.closeHow());
    on(this.btnHowDone, 'click', () => this.closeHow());

    on(this.btnHudPause, 'click', () => this.callbacks.onPause?.());
    on(this.btnHudSound, 'click', () => this.callbacks.onToggleMute?.());
    on(this.btnHudMotion, 'click', () => this.callbacks.onToggleMotion?.());

    on(this.btnResume, 'click', () => this.callbacks.onResume?.());
    on(this.btnPauseHow, 'click', () => this.openHow('pause'));
    on(this.btnBackTitle, 'click', () => this.callbacks.onBackToTitle?.());
    on(this.btnPauseSound, 'click', () => this.callbacks.onToggleMute?.());
    on(this.btnPauseMotion, 'click', () => this.callbacks.onToggleMotion?.());
    on(this.btnResetOpen, 'click', () => this.openResetConfirm());
    on(this.btnResetCancel, 'click', () => this.cancelResetConfirm());
    on(this.btnResetConfirm, 'click', () => this.callbacks.onResetConfirmed?.());

    on(this.btnContinueExploring, 'click', () => this.callbacks.onContinueExploring?.());
    on(this.btnCompleteTitle, 'click', () => this.callbacks.onBackToTitle?.());

    if (this.howModal) {
      this.howModal.addEventListener('mousedown', (event) => {
        if (event.target === this.howModal) this.closeHow();
      });
    }
    if (this.resetConfirm) {
      this.resetConfirm.addEventListener('mousedown', (event) => {
        if (event.target === this.resetConfirm) this.cancelResetConfirm();
      });
    }
  }

  _handleKeyDown(event) {
    if (event.key !== 'Tab') return;
    const top = this._getTopLayer();
    if (!top) return;
    const focusable = Array.from(
      top.querySelectorAll('button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
    ).filter((element) => !element.hidden && element.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !top.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !top.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  }

  _getTopLayer() {
    if (isVisible(this.resetConfirm)) return this.resetConfirm;
    if (isVisible(this.howModal)) return this.howModal;
    if (this.state === 'paused') return this.pauseScreen;
    if (this.state === 'complete') return this.completeScreen;
    if (this.state === 'title') return this.titleScreen;
    return null;
  }

  openHow(from = 'title') {
    if (!this.howModal) return;
    this.howOpenedFrom = from;
    this.howReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setHidden(this.howModal, false);
    const target = this.btnHowClose || this.btnHowDone;
    if (target) target.focus({ preventScroll: true });
  }

  closeHow() {
    if (!isVisible(this.howModal)) return;
    setHidden(this.howModal, true);
    let fallback = this.btnHow;
    if (this.howOpenedFrom === 'pause') fallback = this.btnPauseHow;
    else if (this.howOpenedFrom === 'hud') fallback = this.btnHudHelp;
    const target = this.howReturnFocus && isVisible(this.howReturnFocus) ? this.howReturnFocus : fallback;
    if (target) target.focus({ preventScroll: true });
  }

  openResetConfirm() {
    if (!this.resetConfirm) return;
    this._resetReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setHidden(this.resetConfirm, false);
    if (this.btnResetCancel) this.btnResetCancel.focus({ preventScroll: true });
  }

  cancelResetConfirm() {
    if (!isVisible(this.resetConfirm)) return;
    setHidden(this.resetConfirm, true);
    const target = this._resetReturnFocus && isVisible(this._resetReturnFocus) ? this._resetReturnFocus : this.btnResetOpen;
    if (target) target.focus({ preventScroll: true });
  }

  hideResetConfirm() {
    setHidden(this.resetConfirm, true);
  }

  isModalOpen() {
    return isVisible(this.howModal) || isVisible(this.resetConfirm);
  }

  /**
   * Closes the topmost modal layer. Returns the layer name or null.
   */
  closeTopModal() {
    if (isVisible(this.resetConfirm)) {
      this.cancelResetConfirm();
      return 'reset';
    }
    if (isVisible(this.howModal)) {
      this.closeHow();
      return 'how';
    }
    if (this.state === 'paused') {
      this.callbacks.onResume?.();
      return 'pause';
    }
    return null;
  }

  _syncOverlays() {
    const state = this.state;
    setHidden(this.titleScreen, state !== 'title');
    setHidden(this.hud, state === 'title');
    setHidden(this.pauseScreen, state !== 'paused');
    setHidden(this.completeScreen, state !== 'complete');
    setHidden(this.touchControls, !(state === 'playing' || state === 'transitioning' || state === 'celebrating'));
    if (state !== 'paused') {
      setHidden(this.howModal, true);
      setHidden(this.resetConfirm, true);
    }
    this.hud.classList.toggle('hud-compact', state === 'paused');
  }

  setState(state) {
    this.state = state;
    this._syncOverlays();
    if (state === 'paused') {
      if (!isVisible(this.howModal) && !isVisible(this.resetConfirm) && this.btnResume) {
        this.btnResume.focus({ preventScroll: true });
      }
    } else if (state === 'title') {
      if (this.btnPlay) this.btnPlay.focus({ preventScroll: true });
    } else if (state === 'complete') {
      if (this.btnContinueExploring) this.btnContinueExploring.focus({ preventScroll: true });
    } else if (state === 'playing') {
      const active = document.activeElement;
      if (active && active !== document.body && typeof active.blur === 'function') active.blur();
    }
  }

  updateTitle(save) {
    const hasProgress = hasAnyProgress(save);
    const total = getTotalCaptures(save);
    const discovered = getDiscoveredCount(save);
    if (this.btnPlay) this.btnPlay.textContent = hasProgress ? 'Continue Adventure' : 'Start Catching';
    if (this.titleProgressNote) {
      this.titleProgressNote.textContent = hasProgress
        ? `Welcome back — ${total} dumpling${total === 1 ? '' : 's'} caught and ${discovered} of ${ALL_SPECIES.length} varieties discovered.`
        : `${ZONES.length} zones · ${ALL_SPECIES.length} dumpling varieties · progress autosaves in this browser`;
    }
    if (this.titleZoneList) {
      this.titleZoneList.replaceChildren();
      for (const zone of ZONES) {
        const unlocked = save?.unlockedZoneIds?.includes(zone.id);
        const zoneSave = save?.capturesByZone?.[zone.id];
        const caught = zoneSave?.total ?? 0;
        const card = document.createElement('div');
        card.className = `zone-preview-card${unlocked ? '' : ' is-locked'}`;
        const badge = document.createElement('span');
        badge.className = 'zone-preview-index';
        badge.textContent = String(zone.order + 1);
        const text = document.createElement('div');
        text.className = 'zone-preview-text';
        const name = document.createElement('strong');
        name.textContent = zone.name;
        const sub = document.createElement('span');
        sub.textContent = zone.subtitle;
        text.append(name, sub);
        const status = document.createElement('span');
        status.className = 'zone-preview-status';
        if (unlocked) {
          status.textContent = `${Math.min(caught, zone.quota)} / ${zone.quota} caught`;
        } else {
          status.textContent = 'Locked';
        }
        card.append(badge, text, status);
        this.titleZoneList.append(card);
      }
    }
  }

  updateHud(save, zone) {
    if (!save || !zone) return;
    const progress = getQuotaProgress(save, zone.id);
    const zoneTotal = Math.min(progress.total, progress.quota);
    const total = getTotalCaptures(save);
    const discovered = getDiscoveredCount(save);
    const nextZoneId = getNextZoneId(zone.id);
    const nextZone = nextZoneId ? ZONES_BY_ID[nextZoneId] : null;

    if (this.hudZoneStep) this.hudZoneStep.textContent = `Zone ${zone.order + 1} of ${ZONES.length}`;
    if (this.hudTotal) this.hudTotal.textContent = `${total} caught overall`;
    if (this.hudZoneName) this.hudZoneName.textContent = zone.name;
    if (this.quotaProgress) {
      this.quotaProgress.setAttribute('aria-valuemax', String(zone.quota));
      this.quotaProgress.setAttribute('aria-valuenow', String(zoneTotal));
      this.quotaProgress.setAttribute('aria-valuetext', `${zoneTotal} of ${zone.quota} dumplings caught`);
    }
    if (this.quotaFill) {
      this.quotaFill.style.width = `${Math.round(progress.ratio * 100)}%`;
      this.quotaFill.classList.toggle('is-complete', progress.complete);
    }
    if (this.quotaText) {
      this.quotaText.textContent = progress.complete ? `${zoneTotal} / ${progress.quota} · Quota met` : `${progress.total} / ${progress.quota}`;
    }
    if (this.zoneGoal) {
      if (!nextZone) {
        this.zoneGoal.textContent = progress.complete
          ? 'Every quota is full — the whole valley is yours to wander.'
          : `Catch ${progress.remaining} more to fill the final quota and become the Dumpling Keeper.`;
      } else if (progress.complete) {
        this.zoneGoal.textContent = `${nextZone.name} is open! Head through the glowing gate on the right.`;
      } else {
        this.zoneGoal.textContent = `Catch ${progress.remaining} more to unlock ${nextZone.name}.`;
      }
    }
    if (this.hudDiscovered) this.hudDiscovered.textContent = `${discovered} / ${ALL_SPECIES.length}`;
    if (this.pauseZoneSummary) {
      this.pauseZoneSummary.textContent = `${zone.name}: ${Math.min(progress.total, progress.quota)} of ${progress.quota} caught${nextZone ? ` · Next stop: ${nextZone.name}` : ''}`;
    }
  }

  pulseQuota() {
    if (!this.quotaProgress) return;
    this.quotaProgress.classList.remove('pulse');
    // Restart the CSS animation.
    void this.quotaProgress.offsetWidth;
    this.quotaProgress.classList.add('pulse');
  }

  updateSettings(settings) {
    const muted = Boolean(settings?.muted);
    const reduced = Boolean(settings?.reducedMotion);
    document.body.classList.toggle('reduced-motion', reduced);

    if (this.btnHudSound) {
      this.btnHudSound.setAttribute('aria-pressed', String(muted));
      this.btnHudSound.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
      this.btnHudSound.title = muted ? 'Sound: off — click to unmute' : 'Sound: on — click to mute';
      this.btnHudSound.classList.toggle('is-off', muted);
    }
    if (this.btnHudMotion) {
      this.btnHudMotion.setAttribute('aria-pressed', String(reduced));
      this.btnHudMotion.setAttribute('aria-label', reduced ? 'Turn off gentle motion' : 'Turn on gentle motion');
      this.btnHudMotion.title = reduced ? 'Gentle motion: on' : 'Gentle motion: off';
      this.btnHudMotion.classList.toggle('is-active', reduced);
    }
    if (this.btnPauseSound) {
      this.btnPauseSound.textContent = muted ? 'Sound: Off' : 'Sound: On';
      this.btnPauseSound.setAttribute('aria-pressed', String(muted));
      this.btnPauseSound.setAttribute('aria-label', muted ? 'Sound is off. Turn sound on' : 'Sound is on. Mute sound');
    }
    if (this.btnPauseMotion) {
      this.btnPauseMotion.textContent = reduced ? 'Gentle motion: On' : 'Gentle motion: Off';
      this.btnPauseMotion.setAttribute('aria-pressed', String(reduced));
      this.btnPauseMotion.setAttribute('aria-label', reduced ? 'Gentle motion is on. Turn off' : 'Gentle motion is off. Turn on');
    }
  }

  showToast(message, options = {}) {
    if (!this.toastStack) return;
    const duration = options.duration ?? 2600;
    const tone = options.tone ?? 'info';
    while (this.toastStack.children.length >= 3) {
      const oldest = this.toastStack.firstElementChild;
      if (oldest) this.toastStack.removeChild(oldest);
    }
    const toast = document.createElement('div');
    toast.className = `toast toast-${tone}`;
    toast.setAttribute('role', tone === 'warn' ? 'status' : 'status');
    const dot = document.createElement('span');
    dot.className = 'toast-dot';
    dot.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'toast-text';
    text.textContent = message;
    toast.append(dot, text);
    this.toastStack.append(toast);
    this._toastCount += 1;
    const id = this._toastCount;

    const remove = () => {
      this._toastTimers.delete(timer);
      if (!toast.isConnected) return;
      toast.classList.add('is-leaving');
      const cleanup = () => {
        if (toast.isConnected) toast.remove();
      };
      window.setTimeout(cleanup, 260);
    };
    const timer = window.setTimeout(remove, duration);
    this._toastTimers.add(timer);
    toast.dataset.toastId = String(id);
  }

  showUnlockBanner(zone) {
    if (!this.unlockBanner || !zone) return;
    if (this.unlockBannerZone) {
      this.unlockBannerZone.textContent = zone.name;
    }
    if (this.unlockBannerSub) {
      const isLast = zone.order === ZONES.length - 1;
      this.unlockBannerSub.textContent = isLast
        ? 'The final trail awaits through the glowing gate on the right.'
        : 'Head through the glowing gate on the right to explore.';
    }
    setHidden(this.unlockBanner, false);
    this.unlockBanner.classList.remove('is-showing');
    void this.unlockBanner.offsetWidth;
    this.unlockBanner.classList.add('is-showing');
    if (this._bannerTimer) window.clearTimeout(this._bannerTimer);
    this._bannerTimer = window.setTimeout(() => {
      this.hideUnlockBanner();
    }, 4600);
  }

  hideUnlockBanner() {
    if (!this.unlockBanner) return;
    this.unlockBanner.classList.remove('is-showing');
    setHidden(this.unlockBanner, true);
    if (this._bannerTimer) {
      window.clearTimeout(this._bannerTimer);
      this._bannerTimer = null;
    }
  }

  showComplete(save) {
    const total = getTotalCaptures(save);
    const discovered = getDiscoveredCount(save);
    if (this.completeStats) {
      this.completeStats.replaceChildren();
      const stats = [
        { label: 'Dumplings caught', value: String(total) },
        { label: 'Varieties discovered', value: `${discovered} / ${ALL_SPECIES.length}` },
        { label: 'Zones explored', value: `${ZONES.length} / ${ZONES.length}` },
      ];
      for (const stat of stats) {
        const item = document.createElement('div');
        item.className = 'complete-stat';
        const value = document.createElement('strong');
        value.textContent = stat.value;
        const label = document.createElement('span');
        label.textContent = stat.label;
        item.append(value, label);
        this.completeStats.append(item);
      }
    }
    this.setState('complete');
  }

  destroy() {
    document.removeEventListener('keydown', this._onKeyDown);
    if (this._bannerTimer) window.clearTimeout(this._bannerTimer);
    for (const timer of this._toastTimers) window.clearTimeout(timer);
    this._toastTimers.clear();
  }
}
