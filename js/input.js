(function (global) {
  "use strict";

  const KC = (global.KC = global.KC || {});

  const PREVENT_DEFAULT_CODES = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Space",
  ]);

  class InputController {
    constructor(canvas) {
      this.canvas = canvas;
      this.keys = new Set();
      this.queuedActions = new Set();

      this.pointer = {
        active: false,
        id: null,
        x: 0,
        y: 0,
        lastTapTime: 0,
      };

      this._onKeyDown = this._onKeyDown.bind(this);
      this._onKeyUp = this._onKeyUp.bind(this);
      this._onBlur = this._onBlur.bind(this);
      this._onPointerDown = this._onPointerDown.bind(this);
      this._onPointerMove = this._onPointerMove.bind(this);
      this._onPointerUp = this._onPointerUp.bind(this);

      this.attach();
    }

    attach() {
      window.addEventListener("keydown", this._onKeyDown, { passive: false });
      window.addEventListener("keyup", this._onKeyUp);
      window.addEventListener("blur", this._onBlur);

      this.canvas.addEventListener("pointerdown", this._onPointerDown);
      window.addEventListener("pointermove", this._onPointerMove);
      window.addEventListener("pointerup", this._onPointerUp);
      window.addEventListener("pointercancel", this._onPointerUp);
    }

    detach() {
      window.removeEventListener("keydown", this._onKeyDown);
      window.removeEventListener("keyup", this._onKeyUp);
      window.removeEventListener("blur", this._onBlur);

      this.canvas.removeEventListener("pointerdown", this._onPointerDown);
      window.removeEventListener("pointermove", this._onPointerMove);
      window.removeEventListener("pointerup", this._onPointerUp);
      window.removeEventListener("pointercancel", this._onPointerUp);
    }

    _onKeyDown(event) {
      const code = event.code;

      if (PREVENT_DEFAULT_CODES.has(code)) {
        event.preventDefault();
      }

      if (event.repeat) {
        return;
      }

      this.keys.add(code);

      if (code === "Space" || code === "ShiftLeft" || code === "ShiftRight") {
        this.queuedActions.add("dash");
      }
      if (code === "KeyP" || code === "Escape") {
        this.queuedActions.add("pause");
      }
      if (code === "KeyR") {
        this.queuedActions.add("restart");
      }
      if (code === "Enter" || code === "Space") {
        this.queuedActions.add("confirm");
      }
      if (code === "F3") {
        event.preventDefault();
        this.queuedActions.add("toggleDebug");
      }
      if (code === "KeyT" || code === "Backquote") {
        this.queuedActions.add("toggleDebug");
      }
      if (code === "KeyM") {
        this.queuedActions.add("toggleMute");
      }
    }

    _onKeyUp(event) {
      this.keys.delete(event.code);
    }

    _onBlur() {
      this.keys.clear();
      this.pointer.active = false;
      this.pointer.id = null;
    }

    _updatePointerCoords(event) {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = event.clientX - rect.left;
      this.pointer.y = event.clientY - rect.top;
    }

    _onPointerDown(event) {
      if (event.button !== 0 && event.pointerType === "mouse") {
        return;
      }
      this.canvas.focus();
      this.pointer.active = true;
      this.pointer.id = event.pointerId;
      this._updatePointerCoords(event);

      // Quick double-tap triggers Kinetic Dash for touch/mouse players.
      const now = performance.now();
      if (now - this.pointer.lastTapTime < 280) {
        this.queuedActions.add("dash");
        this.pointer.lastTapTime = 0;
      } else {
        this.pointer.lastTapTime = now;
      }
    }

    _onPointerMove(event) {
      if (!this.pointer.active || event.pointerId !== this.pointer.id) {
        return;
      }
      this._updatePointerCoords(event);
    }

    _onPointerUp(event) {
      if (event.pointerId === this.pointer.id) {
        this.pointer.active = false;
        this.pointer.id = null;
      }
    }

    consumeAction(name) {
      if (this.queuedActions.has(name)) {
        this.queuedActions.delete(name);
        return true;
      }
      return false;
    }

    clearActions() {
      this.queuedActions.clear();
    }

    getMoveVector(playerX, playerY) {
      let x = 0;
      let y = 0;

      if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) x -= 1;
      if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) x += 1;
      if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) y -= 1;
      if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) y += 1;

      if (x !== 0 || y !== 0) {
        const len = Math.hypot(x, y);
        return { x: x / len, y: y / len, source: "keyboard" };
      }

      if (this.pointer.active) {
        const dx = this.pointer.x - playerX;
        const dy = this.pointer.y - playerY;
        const dist = Math.hypot(dx, dy);
        if (dist > 8) {
          const strength = Math.min(1, dist / 60);
          return { x: (dx / dist) * strength, y: (dy / dist) * strength, source: "pointer" };
        }
      }

      return { x: 0, y: 0, source: "none" };
    }
  }

  KC.InputController = InputController;
})(window);
