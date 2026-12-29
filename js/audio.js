(function (global) {
  "use strict";

  const KC = (global.KC = global.KC || {});

  /**
   * Zero-asset Web Audio API synthesizer for subtle mechanical/kinetic feedback.
   * Gracefully degrades if Web Audio is unavailable or blocked.
   */
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    unlock() {
      if (this.muted) return;
      try {
        if (!this.ctx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) return;
          this.ctx = new AudioCtx();
        }
        if (this.ctx.state === "suspended") {
          this.ctx.resume().catch(function () {});
        }
      } catch (err) {
        this.ctx = null;
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    _tone(options) {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = options.type || "sine";
      osc.frequency.setValueAtTime(options.freqStart, now);
      if (options.freqEnd) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, options.freqEnd),
          now + options.duration
        );
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(options.volume || 0.08, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + options.duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + options.duration + 0.02);
    }

    playPickup(combo, isGold) {
      const pitchBoost = Math.min(combo - 1, 7) * 52;
      this._tone({
        type: isGold ? "triangle" : "sine",
        freqStart: (isGold ? 580 : 480) + pitchBoost,
        freqEnd: (isGold ? 980 : 760) + pitchBoost,
        duration: isGold ? 0.18 : 0.12,
        volume: isGold ? 0.09 : 0.07,
      });
    }

    playDash() {
      this._tone({
        type: "triangle",
        freqStart: 220,
        freqEnd: 520,
        duration: 0.11,
        volume: 0.06,
      });
    }

    playHit() {
      this._tone({
        type: "sawtooth",
        freqStart: 190,
        freqEnd: 62,
        duration: 0.28,
        volume: 0.1,
      });
    }

    playGameOver() {
      this._tone({
        type: "triangle",
        freqStart: 320,
        freqEnd: 110,
        duration: 0.45,
        volume: 0.09,
      });
    }
  }

  KC.SoundEngine = SoundEngine;
})(window);
