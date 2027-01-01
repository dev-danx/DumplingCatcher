const MOVEMENT_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
]);

function isTextTarget(target) {
  if (!target || !target.tagName) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target.isContentEditable);
}

export class Input {
  constructor(options = {}) {
    this.window = options.window ?? (typeof window !== 'undefined' ? window : null);
    this.document = options.document ?? (typeof document !== 'undefined' ? document : null);
    this.onCommand = typeof options.onCommand === 'function' ? options.onCommand : null;
    this.onTouchDetected = typeof options.onTouchDetected === 'function' ? options.onTouchDetected : null;

    this.held = new Set();
    this.joystick = { active: false, pointerId: null, x: 0, y: 0 };
    this.joystickBase = options.joystickBase ?? null;
    this.joystickKnob = options.joystickKnob ?? null;
    this._joystickPointerId = null;
    this._joystickRadius = 40;

    this._handleKeyDown = (event) => this.handleKeyDown(event);
    this._handleKeyUp = (event) => this.handleKeyUp(event);
    this._handleBlur = () => this.clear();
    this._handleVisibility = () => {
      if (this.document?.hidden) this.clear();
    };

    if (this.window) {
      this.window.addEventListener('keydown', this._handleKeyDown);
      this.window.addEventListener('keyup', this._handleKeyUp);
      this.window.addEventListener('blur', this._handleBlur);
      this.window.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'touch' && this.onTouchDetected) this.onTouchDetected();
      }, { passive: true });
    }
    if (this.document) {
      this.document.addEventListener('visibilitychange', this._handleVisibility);
      this.bindJoystick();
    }
  }

  bindJoystick() {
    const base = this.joystickBase;
    if (!base) return;
    base.addEventListener('pointerdown', (event) => this.handleJoystickDown(event));
    base.addEventListener('pointermove', (event) => this.handleJoystickMove(event));
    base.addEventListener('pointerup', (event) => this.handleJoystickUp(event));
    base.addEventListener('pointercancel', (event) => this.handleJoystickUp(event));
    base.addEventListener('lostpointercapture', (event) => {
      if (event.pointerId === this._joystickPointerId) this.resetJoystick();
    });
  }

  handleJoystickDown(event) {
    if (this.joystick.active) return;
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen' && event.pointerType !== 'mouse') return;
    event.preventDefault();
    this.joystick.active = true;
    this.joystick.pointerId = event.pointerId;
    this._joystickPointerId = event.pointerId;
    if (event.pointerType === 'touch' && this.onTouchDetected) this.onTouchDetected();
    if (typeof this.joystickBase.setPointerCapture === 'function') {
      try {
        this.joystickBase.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is optional; the drag still works while inside the element.
      }
    }
    this.joystickBase.classList.add('active');
    this.updateJoystickFromEvent(event);
  }

  handleJoystickMove(event) {
    if (!this.joystick.active || event.pointerId !== this._joystickPointerId) return;
    event.preventDefault();
    this.updateJoystickFromEvent(event);
  }

  handleJoystickUp(event) {
    if (!this.joystick.active || event.pointerId !== this._joystickPointerId) return;
    this.resetJoystick();
  }

  updateJoystickFromEvent(event) {
    if (!this.joystickBase) return;
    const rect = this.joystickBase.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    this._joystickRadius = Math.max(24, Math.min(rect.width, rect.height) * 0.3);
    let dx = event.clientX - centerX;
    let dy = event.clientY - centerY;
    const length = Math.hypot(dx, dy);
    const clampedLength = Math.min(length, this._joystickRadius);
    if (length > 1e-6) {
      dx = (dx / length) * clampedLength;
      dy = (dy / length) * clampedLength;
    } else {
      dx = 0;
      dy = 0;
    }
    const magnitude = Math.min(1, length / this._joystickRadius);
    const deadZone = 0.14;
    if (magnitude < deadZone || length < 1e-6) {
      this.joystick.x = 0;
      this.joystick.y = 0;
    } else {
      const scaled = (magnitude - deadZone) / (1 - deadZone);
      this.joystick.x = (dx / (length || 1)) * clampedLength / this._joystickRadius;
      this.joystick.y = (dy / (length || 1)) * clampedLength / this._joystickRadius;
      const vectorLength = Math.hypot(this.joystick.x, this.joystick.y) || 1;
      this.joystick.x = (this.joystick.x / vectorLength) * scaled;
      this.joystick.y = (this.joystick.y / vectorLength) * scaled;
    }
    if (this.joystickKnob) {
      this.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    }
  }

  resetJoystick() {
    this.joystick.active = false;
    this.joystick.pointerId = null;
    this.joystick.x = 0;
    this.joystick.y = 0;
    this._joystickPointerId = null;
    if (this.joystickBase) this.joystickBase.classList.remove('active');
    if (this.joystickKnob) this.joystickKnob.style.transform = '';
  }

  handleKeyDown(event) {
    if (isTextTarget(event.target)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const code = event.code || event.key;

    if (!event.repeat && this.onCommand) {
      if (code === 'Escape' || event.key === 'Escape') this.onCommand('escape');
      else if (code === 'KeyP' || event.key === 'p' || event.key === 'P') this.onCommand('pause');
      else if (code === 'KeyM' || event.key === 'm' || event.key === 'M') this.onCommand('mute');
    }

    if (MOVEMENT_CODES.has(code)) {
      this.held.add(code);
      if (event.cancelable) event.preventDefault();
    }
  }

  handleKeyUp(event) {
    const code = event.code || event.key;
    if (MOVEMENT_CODES.has(code)) this.held.delete(code);
  }

  clear() {
    this.held.clear();
    this.resetJoystick();
  }

  getMovementVector() {
    let x = 0;
    let y = 0;
    if (this.held.has('KeyA') || this.held.has('ArrowLeft')) x -= 1;
    if (this.held.has('KeyD') || this.held.has('ArrowRight')) x += 1;
    if (this.held.has('KeyW') || this.held.has('ArrowUp')) y -= 1;
    if (this.held.has('KeyS') || this.held.has('ArrowDown')) y += 1;
    if (this.held.size > 0) {
      const length = Math.hypot(x, y);
      if (length > 1) {
        x /= length;
        y /= length;
      }
    }
    if (this.joystick.active) {
      x += this.joystick.x;
      y += this.joystick.y;
    }
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    return { x, y, magnitude: Math.min(1, length) };
  }

  destroy() {
    if (this.window) {
      this.window.removeEventListener('keydown', this._handleKeyDown);
      this.window.removeEventListener('keyup', this._handleKeyUp);
      this.window.removeEventListener('blur', this._handleBlur);
    }
    if (this.document) {
      this.document.removeEventListener('visibilitychange', this._handleVisibility);
    }
  }
}
