import { AudioEngine } from './audio.js';
import { TUNING } from './config.js';
import { Game } from './game.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { UI } from './ui.js';

function boot() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;

  const reduceQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  const defaultReducedMotion = Boolean(reduceQuery && reduceQuery.matches);

  let storage = null;
  try {
    storage = window.localStorage;
  } catch {
    storage = null;
  }

  const renderer = new Renderer(canvas);
  renderer.resize();

  const audio = new AudioEngine();

  let game = null;
  const ui = new UI({
    onPlay: () => game?.start(),
    onPause: () => game?.pause(),
    onResume: () => game?.resume(),
    onToggleMute: () => game?.toggleMute(),
    onToggleMotion: () => game?.toggleMotion(),
    onResetConfirmed: () => game?.resetProgress(),
    onBackToTitle: () => game?.backToTitle(),
    onContinueExploring: () => game?.keepExploring(),
  });

  const markTouchCapable = () => {
    document.body.classList.add('touch-capable');
  };
  const coarsePointer = typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches;
  if (coarsePointer || (navigator.maxTouchPoints ?? 0) > 0) markTouchCapable();

  const joystickBase = document.getElementById('joystick-base');
  const joystickKnob = document.getElementById('joystick-knob');
  const input = new Input({
    window,
    document,
    joystickBase,
    joystickKnob,
    onCommand: (command) => game?.handleCommand(command),
    onTouchDetected: markTouchCapable,
  });

  game = new Game({
    renderer,
    ui,
    audio,
    input,
    storage,
    defaultReducedMotion,
  });
  audio.setMuted(game.save.settings.muted);

  // -------------------------------------------------------------------------
  // Resize
  // -------------------------------------------------------------------------
  let resizeRaf = 0;
  const applyResize = () => {
    resizeRaf = 0;
    renderer.resize();
    game?.onResize();
  };
  const queueResize = () => {
    if (resizeRaf) return;
    resizeRaf = window.requestAnimationFrame(applyResize);
  };
  window.addEventListener('resize', queueResize);
  window.addEventListener('orientationchange', queueResize);
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => queueResize());
    observer.observe(canvas);
  }

  // -------------------------------------------------------------------------
  // Audio unlock (browsers require a user gesture before sound can start)
  // -------------------------------------------------------------------------
  const unlockAudio = () => {
    audio.unlock();
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio);
  window.addEventListener('touchstart', unlockAudio, { passive: true });

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------
  window.addEventListener('pagehide', () => game?.onPageHide());
  document.addEventListener('visibilitychange', () => {
    game?.onVisibilityChange(document.hidden);
    accumulator = 0;
    lastFrameTime = 0;
  });

  if (canvas) {
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }
  if (joystickBase) {
    joystickBase.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  // -------------------------------------------------------------------------
  // Main loop (fixed-step updates + requestAnimationFrame rendering)
  // -------------------------------------------------------------------------
  const MAX_STEPS_PER_FRAME = 5;
  let accumulator = 0;
  let lastFrameTime = 0;

  function frame(now) {
    if (!lastFrameTime) lastFrameTime = now;
    let delta = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    if (!Number.isFinite(delta) || delta < 0) delta = 0;
    delta = Math.min(delta, TUNING.maxDelta);

    accumulator += delta;
    let steps = 0;
    while (accumulator >= TUNING.fixedStep && steps < MAX_STEPS_PER_FRAME) {
      game.update(TUNING.fixedStep);
      accumulator -= TUNING.fixedStep;
      steps += 1;
    }
    if (steps === MAX_STEPS_PER_FRAME) accumulator = 0;

    renderer.draw(game);
    window.requestAnimationFrame(frame);
  }
  window.requestAnimationFrame(frame);

  // Handy hook for debugging and automated smoke tests.
  window.__dumplingCatcher = { game, ui, renderer, audio, input };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
