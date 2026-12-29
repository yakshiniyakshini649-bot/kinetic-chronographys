(function (global) {
  "use strict";

  const KC = (global.KC = global.KC || {});
  const CFG = KC.CONFIG;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return String(mins).padStart(2, "0") + ":" + String(secs).padStart(2, "0");
  }

  function loadBestScore() {
    try {
      const raw = window.localStorage.getItem(CFG.storageKey);
      const parsed = Number.parseInt(raw || "0", 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch (err) {
      return 0;
    }
  }

  function saveBestScore(value) {
    try {
      window.localStorage.setItem(CFG.storageKey, String(Math.floor(value)));
    } catch (err) {
      // ignore storage restrictions
    }
  }

  class KineticGame {
    constructor(canvas, ui) {
      this.canvas = canvas;
      this.ui = ui;

      this.renderer = new KC.Renderer(canvas);
      this.input = new KC.InputController(canvas);
      this.sound = new KC.SoundEngine();
      this.env = new KC.MechanicalEnvironment(this.renderer.width, this.renderer.height);

      this.rafId = null;
      this.lastTimestamp = 0;
      this.running = false;

      this.state = {
        mode: "menu", // menu | playing | paused | gameover
        env: this.env,
        clock: 0,
        elapsed: 0,
        score: 0,
        bestScore: loadBestScore(),
        combo: 1,
        maxCombo: 1,
        comboTimer: 0,
        integrity: CFG.player.maxIntegrity,
        orbSpawnTimer: 0.4,
        hazardSpawnTimer: 1.0,
        shake: 0,
        damageFlash: 0,
        debugVisible: false,

        player: this._createPlayer(480, 300),
        orbs: [],
        hazards: [],
        particles: [],
        shockwaves: [],
        popups: [],
        motes: [],

        telemetry: {
          fps: 60,
          dt: 1 / 60,
          frameSamples: 0,
          sampleTime: 0,
        },
      };

      this._handleResize = this._handleResize.bind(this);
      this._handleVisibility = this._handleVisibility.bind(this);
      this._tick = this._tick.bind(this);

      this._handleResize();
      this._seedMotes();
      this._bindUI();
      this._syncUI();

      window.addEventListener("resize", this._handleResize);
      document.addEventListener("visibilitychange", this._handleVisibility);
    }

    _createPlayer(x, y) {
      return {
        x: x,
        y: y,
        vx: 0,
        vy: 0,
        angle: -Math.PI / 2,
        radius: CFG.player.radius,
        dashTimer: 0,
        dashCooldownTimer: 0,
        dashDirX: 1,
        dashDirY: 0,
        invulnTimer: 0,
        trail: [],
      };
    }

    _seedMotes() {
      this.state.motes = [];
      for (let i = 0; i < CFG.ambient.moteCount; i++) {
        this.state.motes.push({
          x: Math.random() * this.renderer.width,
          y: Math.random() * this.renderer.height,
          vx: (Math.random() - 0.5) * 10,
          vy: (Math.random() - 0.5) * 10,
          size: 0.8 + Math.random() * 1.6,
          alpha: 0.14 + Math.random() * 0.28,
          phase: Math.random() * Math.PI * 2,
          twinkleSpeed: 0.8 + Math.random() * 1.8,
          gold: Math.random() < 0.35,
        });
      }
    }

    _bindUI() {
      this.ui.btnStart.addEventListener("click", () => this.startNewRun());
      this.ui.btnResume.addEventListener("click", () => this.togglePause());
      this.ui.btnPause.addEventListener("click", () => this.togglePause());
      this.ui.btnPauseRestart.addEventListener("click", () => this.startNewRun());
      this.ui.btnRestart.addEventListener("click", () => this.startNewRun());
      this.ui.btnMenu.addEventListener("click", () => this.returnToMenu());
      this.ui.btnMute.addEventListener("click", () => this.toggleMute());
      if (this.ui.btnRetryLevel) {
        this.ui.btnRetryLevel.addEventListener("click", () => this.startNewRun());
      }
      if (this.ui.btnNextLevel) {
        this.ui.btnNextLevel.addEventListener("click", () => this.startNextLevel());
      }
    }

    startNextLevel() {
      this.sound.unlock();
      this.input.clearActions();
      if (this.env) {
        this.env.setLevel(2);
        this.env.showToast("LEVEL 2 • DUAL CRANKS & 4 RELAYS ACTIVE!", "#4de0d6");
      }
      this.state.mode = "playing";
      this.state.integrity = CFG.player.maxIntegrity;
      this.canvas.focus();
      this._syncUI();
    }

    _handleResize() {
      const size = this.renderer.resize();
      if (this.env) {
        this.env.resize(size.width, size.height);
      }
      const margin = CFG.player.margin;
      const p = this.state.player;
      p.x = clamp(p.x, margin, Math.max(margin, size.width - margin));
      p.y = clamp(p.y, margin, Math.max(margin, size.height - margin));

      for (let i = 0; i < this.state.motes.length; i++) {
        const m = this.state.motes[i];
        m.x = clamp(m.x, 0, size.width);
        m.y = clamp(m.y, 0, size.height);
      }
    }

    _handleVisibility() {
      if (document.hidden && this.state.mode === "playing") {
        this.state.mode = "paused";
        this._syncUI();
      }
    }

    start() {
      if (this.running) return;
      this.running = true;
      this.lastTimestamp = performance.now();
      this.rafId = window.requestAnimationFrame(this._tick);
    }

    destroy() {
      this.running = false;
      if (this.rafId !== null) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.input.detach();
      window.removeEventListener("resize", this._handleResize);
      document.removeEventListener("visibilitychange", this._handleVisibility);
    }

    startNewRun() {
      this.sound.unlock();
      this.input.clearActions();

      const s = this.state;
      s.mode = "playing";
      s.elapsed = 0;
      s.score = 0;
      s.combo = 1;
      s.maxCombo = 1;
      s.comboTimer = 0;
      s.integrity = CFG.player.maxIntegrity;
      s.orbSpawnTimer = 0.25;
      s.hazardSpawnTimer = 0.9;
      s.shake = 0;
      s.damageFlash = 0;

      s.player = this._createPlayer(this.renderer.centerX, this.renderer.centerY);
      s.orbs = [];
      s.hazards = [];
      s.particles = [];
      s.shockwaves = [];
      s.popups = [];

      if (this.env) {
        this.env.setLevel(1);
      }

      // Seed two welcoming orbs immediately so the arena feels alive
      this._spawnOrb(false);
      this._spawnOrb(false);
      this._spawnShockwave(s.player.x, s.player.y, 12, 110, CFG.palette.orbOuter, 0.55);

      this.canvas.focus();
      this._syncUI();
    }

    returnToMenu() {
      this.input.clearActions();
      this.state.mode = "menu";
      this.state.orbs = [];
      this.state.hazards = [];
      this.state.particles = [];
      this.state.popups = [];
      this.state.shockwaves = [];
      this._syncUI();
    }

    togglePause() {
      if (this.state.mode === "playing") {
        this.state.mode = "paused";
        this._syncUI();
      } else if (this.state.mode === "paused") {
        this.state.mode = "playing";
        this.lastTimestamp = performance.now();
        this.canvas.focus();
        this._syncUI();
      }
    }

    toggleMute() {
      const muted = this.sound.toggleMute();
      this.ui.btnMute.classList.toggle("icon-btn--muted", muted);
      this.ui.muteLabel.textContent = muted ? "OFF" : "SFX";
    }

    _tick(timestamp) {
      if (!this.running) return;

      const rawDt = (timestamp - this.lastTimestamp) / 1000;
      this.lastTimestamp = timestamp;
      const dt = clamp(rawDt || CFG.loop.fixedStep, 0, CFG.loop.maxDelta);

      this._updateTelemetry(rawDt > 0 ? rawDt : dt);
      this._handleGlobalActions();
      this._updateAmbient(dt);
      if (this.env) {
        this.env.update(dt, this.state.mode === "paused");
      }

      if (this.state.mode === "playing") {
        this._updatePlaying(dt);
      } else {
        this.state.clock += dt * (this.state.mode === "paused" ? 0.15 : 1);
      }

      this.renderer.render(this.state);

      if (this.state.mode === "playing") {
        this._updateHUD();
      }

      this.rafId = window.requestAnimationFrame(this._tick);
    }

    _updateTelemetry(rawDt) {
      const t = this.state.telemetry;
      t.dt = rawDt;
      t.frameSamples += 1;
      t.sampleTime += rawDt;

      if (t.sampleTime >= 0.35) {
        t.fps = t.frameSamples / t.sampleTime;
        t.frameSamples = 0;
        t.sampleTime = 0;
      }
    }

    _handleGlobalActions() {
      if (this.input.consumeAction("toggleDebug")) {
        this.state.debugVisible = !this.state.debugVisible;
      }
      if (this.input.consumeAction("toggleMute")) {
        this.toggleMute();
      }

      const mode = this.state.mode;

      if (mode === "menu") {
        if (this.input.consumeAction("confirm")) {
          this.startNewRun();
        }
        this.input.consumeAction("pause");
        this.input.consumeAction("restart");
        this.input.consumeAction("dash");
        return;
      }

      if (mode === "gameover") {
        if (this.input.consumeAction("confirm") || this.input.consumeAction("restart")) {
          this.startNewRun();
        }
        this.input.consumeAction("pause");
        this.input.consumeAction("dash");
        return;
      }

      if (this.input.consumeAction("pause")) {
        this.togglePause();
        return;
      }

      if (this.input.consumeAction("restart")) {
        this.startNewRun();
      }
    }

    _updateAmbient(dt) {
      const w = this.renderer.width;
      const h = this.renderer.height;
      const motes = this.state.motes;

      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.x < -4) m.x = w + 4;
        if (m.x > w + 4) m.x = -4;
        if (m.y < -4) m.y = h + 4;
        if (m.y > h + 4) m.y = -4;
      }
    }

    _updatePlaying(dt) {
      const s = this.state;
      s.clock += dt;
      s.elapsed += dt;

      s.shake = Math.max(0, s.shake - dt * 28);
      s.damageFlash = Math.max(0, s.damageFlash - dt * 2.6);

      if (s.combo > 1) {
        s.comboTimer -= dt;
        if (s.comboTimer <= 0) {
          s.combo = 1;
          s.comboTimer = 0;
        }
      }

      this._updatePlayer(dt);
      this._updateEnvironmentInteraction(dt);
      this._updateSpawners(dt);
      this._updateOrbs(dt);
      this._updateHazards(dt);
      this._updateEffects(dt);
    }

    _updateEnvironmentInteraction(dt) {
      if (!this.env) return;

      if (this.input.consumeAction("nextCrank")) {
        this.env.cycleCrank();
      }
      if (this.input.consumeAction("selectCrank0")) {
        this.env.selectCrank(0);
      }
      if (this.input.consumeAction("selectCrank1")) {
        this.env.selectCrank(1);
      }
      if (this.input.consumeAction("activateMechanism")) {
        this.sound.unlock();
        const act = this.env.activateSelectedCrank();
        if (act) {
          if (act.success) {
            const pts = act.bonus || 300;
            this.state.score += pts;
            if (this.state.score > this.state.bestScore) {
              this.state.bestScore = this.state.score;
              saveBestScore(this.state.bestScore);
            }
            this.sound.playPickup(this.state.combo + 2, true);
            this._spawnShockwave(act.x, act.y, 18, 108, "#39e59f", 0.48);
            this.state.popups.push({
              x: act.x,
              y: act.y - 24,
              text: "SYNC +" + pts,
              color: "#39e59f",
              age: 0,
              duration: 0.9,
            });
            if (act.levelComplete) {
              this.state.mode = "victory";
              this._syncUI();
            }
          } else {
            this.state.shake = Math.max(this.state.shake, 6);
            this.sound.playHit();
            this._spawnShockwave(act.x, act.y, 14, 72, "#ff5a67", 0.35);
            this.state.popups.push({
              x: act.x,
              y: act.y - 24,
              text: act.reason || "MISALIGNED",
              color: "#ff5a67",
              age: 0,
              duration: 0.78,
            });
          }
        }
      }

      // Keyboard crank rotation (Q = CCW, E = CW)
      const rotDir = this.input.getCrankRotateInput();
      if (rotDir !== 0) {
        this.env.rotateSelectedCrank(rotDir * 3.1 * dt);
      }

      const ptr = this.input.pointer;
      if (ptr.hasHover) {
        this.env.hoveredTarget = this.env.hitTestInteractive(ptr.hoverX, ptr.hoverY);
      } else {
        this.env.hoveredTarget = null;
      }

      const press = this.input.consumePointerPress();
      if (press) {
        const hit = this.env.hitTestInteractive(press.x, press.y);
        if (hit && hit.kind === "crank") {
          this.env.selectCrank(hit.index);
          this.env.draggingCrankIndex = hit.index;
          ptr.draggingCrank = true;
          const ck = this.env.cranks[hit.index];
          this.env.setCrankTargetAngle(
            hit.index,
            Math.atan2(press.y - ck.gear.y, press.x - ck.gear.x)
          );
        } else if (hit && (hit.kind === "relay" || hit.kind === "machine")) {
          this.sound.unlock();
          const act = this.env.activateTarget(hit);
          if (act) {
            this.sound.playPickup(this.state.combo, hit.kind === "machine");
            this._spawnShockwave(act.x, act.y, 16, 86, CFG.palette.orbOuter, 0.4);
          }
        }
      }

      if (this.env.draggingCrankIndex >= 0 && ptr.active) {
        const ck = this.env.cranks[this.env.draggingCrankIndex];
        if (ck) {
          this.env.setCrankTargetAngle(
            this.env.draggingCrankIndex,
            Math.atan2(ptr.y - ck.gear.y, ptr.x - ck.gear.x)
          );
        }
      }

      if (this.input.consumePointerRelease()) {
        this.env.draggingCrankIndex = -1;
        ptr.draggingCrank = false;
      }

      // Dynamic cursor feedback
      if (this.canvas.style) {
        if (this.env.draggingCrankIndex >= 0) {
          this.canvas.style.cursor = "grabbing";
        } else if (this.env.hoveredTarget) {
          this.canvas.style.cursor =
            this.env.hoveredTarget.kind === "crank" ? "grab" : "pointer";
        } else {
          this.canvas.style.cursor = "crosshair";
        }
      }
    }

    _updatePlayer(dt) {
      const p = this.state.player;
      const cfg = CFG.player;
      const move = this.input.getMoveVector(p.x, p.y);

      p.dashCooldownTimer = Math.max(0, p.dashCooldownTimer - dt);
      p.invulnTimer = Math.max(0, p.invulnTimer - dt);

      if (this.input.consumeAction("dash") && p.dashCooldownTimer <= 0) {
        this.sound.unlock();
        let dx = move.x;
        let dy = move.y;
        if (dx === 0 && dy === 0) {
          dx = Math.cos(p.angle);
          dy = Math.sin(p.angle);
        } else {
          const len = Math.hypot(dx, dy);
          dx /= len;
          dy /= len;
        }
        p.dashDirX = dx;
        p.dashDirY = dy;
        p.dashTimer = cfg.dashDuration;
        p.dashCooldownTimer = cfg.dashCooldown;
        p.angle = Math.atan2(dy, dx);
        this.state.shake = Math.max(this.state.shake, 4.5);
        this.sound.playDash();
        if (this.env) {
          this.env.triggerKineticSurge(p.x, p.y, 0.55);
        }
        this._spawnShockwave(p.x, p.y, 10, 56, CFG.palette.playerRing, 0.28);
        this._spawnBurst(p.x, p.y, 10, CFG.palette.playerRing, 180);
      }

      if (p.dashTimer > 0) {
        p.dashTimer = Math.max(0, p.dashTimer - dt);
        p.vx = p.dashDirX * cfg.dashSpeed;
        p.vy = p.dashDirY * cfg.dashSpeed;
      } else {
        p.vx += move.x * cfg.accel * dt;
        p.vy += move.y * cfg.accel * dt;

        const damping = Math.exp(-cfg.friction * dt);
        p.vx *= damping;
        p.vy *= damping;

        const speed = Math.hypot(p.vx, p.vy);
        if (speed > cfg.maxSpeed) {
          p.vx = (p.vx / speed) * cfg.maxSpeed;
          p.vy = (p.vy / speed) * cfg.maxSpeed;
        }

        if (speed > 20) {
          p.angle = Math.atan2(p.vy, p.vx);
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // In Level 2+, crossing a moving conveyor belt pushes the player along its direction
      if (this.env) {
        const drift = this.env.getConveyorDriftAt(p.x, p.y);
        if (drift.x !== 0 || drift.y !== 0) {
          p.x += drift.x * dt;
          p.y += drift.y * dt;
        }
      }

      // Soft bounce at arena boundaries
      const minX = cfg.margin;
      const maxX = Math.max(minX, this.renderer.width - cfg.margin);
      const minY = cfg.margin;
      const maxY = Math.max(minY, this.renderer.height - cfg.margin);

      if (p.x < minX) {
        p.x = minX;
        p.vx = Math.abs(p.vx) * 0.25;
      } else if (p.x > maxX) {
        p.x = maxX;
        p.vx = -Math.abs(p.vx) * 0.25;
      }

      if (p.y < minY) {
        p.y = minY;
        p.vy = Math.abs(p.vy) * 0.25;
      } else if (p.y > maxY) {
        p.y = maxY;
        p.vy = -Math.abs(p.vy) * 0.25;
      }

      // Append trail sample
      p.trail.push({ x: p.x, y: p.y, dash: p.dashTimer > 0 });
      if (p.trail.length > cfg.trailLength) {
        p.trail.shift();
      }
    }

    _updateSpawners(dt) {
      const s = this.state;

      s.orbSpawnTimer -= dt;
      if (s.orbSpawnTimer <= 0) {
        if (s.orbs.length < CFG.orb.maxCount) {
          this._spawnOrb(Math.random() < CFG.orb.goldChance);
        }
        s.orbSpawnTimer = CFG.orb.spawnInterval;
      }

      s.hazardSpawnTimer -= dt;
      if (s.hazardSpawnTimer <= 0) {
        if (s.hazards.length < CFG.hazard.maxCount) {
          this._spawnHazard();
        }
        const progress = Math.min(1, s.elapsed / 95);
        s.hazardSpawnTimer =
          CFG.hazard.spawnIntervalStart -
          (CFG.hazard.spawnIntervalStart - CFG.hazard.spawnIntervalMin) * progress;
      }
    }

    _spawnOrb(isGold) {
      const margin = 56;
      const w = Math.max(margin * 2 + 20, this.renderer.width);
      const h = Math.max(margin * 2 + 20, this.renderer.height);
      const p = this.state.player;

      let x = this.renderer.centerX;
      let y = this.renderer.centerY;

      for (let attempt = 0; attempt < 12; attempt++) {
        x = margin + Math.random() * (w - margin * 2);
        y = margin + Math.random() * (h - margin * 2);
        if (Math.hypot(x - p.x, y - p.y) > 90) {
          break;
        }
      }

      this.state.orbs.push({
        x: x,
        y: y,
        radius: isGold ? CFG.orb.radius + 2 : CFG.orb.radius,
        gold: isGold,
        age: 0,
        lifetime: CFG.orb.lifetime,
        phase: Math.random() * Math.PI * 2,
      });
    }

    _spawnHazard() {
      const w = this.renderer.width;
      const h = this.renderer.height;
      const pad = 28;
      const edge = Math.floor(Math.random() * 4);
      let x = pad;
      let y = pad;

      if (edge === 0) {
        x = pad + Math.random() * (w - pad * 2);
        y = pad;
      } else if (edge === 1) {
        x = w - pad;
        y = pad + Math.random() * (h - pad * 2);
      } else if (edge === 2) {
        x = pad + Math.random() * (w - pad * 2);
        y = h - pad;
      } else {
        x = pad;
        y = pad + Math.random() * (h - pad * 2);
      }

      // Aim near the player with mild angular spread for fairness and variety
      const p = this.state.player;
      const baseAngle = Math.atan2(p.y - y, p.x - x);
      const angle = baseAngle + (Math.random() - 0.5) * 0.42;
      const speed =
        CFG.hazard.baseSpeed +
        (this.state.elapsed / 60) * CFG.hazard.speedScalePerMin +
        Math.random() * 45;
      const radius =
        CFG.hazard.minRadius +
        Math.random() * (CFG.hazard.maxRadius - CFG.hazard.minRadius);

      this.state.hazards.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: radius,
        angle: angle,
        spin: (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 3),
        telegraph: CFG.hazard.telegraphDuration,
        telegraphMax: CFG.hazard.telegraphDuration,
      });
    }

    _updateOrbs(dt) {
      const orbs = this.state.orbs;
      const p = this.state.player;

      for (let i = orbs.length - 1; i >= 0; i--) {
        const orb = orbs[i];
        orb.age += dt;

        if (orb.age >= orb.lifetime) {
          orbs.splice(i, 1);
          continue;
        }

        const dx = p.x - orb.x;
        const dy = p.y - orb.y;
        const dist = Math.hypot(dx, dy);

        // Gentle magnetic pull near the player
        if (dist > 1 && dist < CFG.orb.magnetRadius) {
          const pull = (1 - dist / CFG.orb.magnetRadius) * CFG.orb.magnetForce;
          orb.x += (dx / dist) * pull * dt;
          orb.y += (dy / dist) * pull * dt;
        }

        if (dist <= p.radius + orb.radius + 4) {
          this._collectOrb(orb);
          orbs.splice(i, 1);
        }
      }
    }

    _collectOrb(orb) {
      const s = this.state;
      const mult = s.combo;
      const points = (orb.gold ? CFG.orb.baseScore * 2 : CFG.orb.baseScore) * mult;

      s.score += points;
      s.combo = Math.min(CFG.orb.maxCombo, s.combo + 1);
      s.maxCombo = Math.max(s.maxCombo, s.combo);
      s.comboTimer = CFG.orb.comboWindow;

      if (s.score > s.bestScore) {
        s.bestScore = s.score;
        saveBestScore(s.bestScore);
      }

      const color = orb.gold ? CFG.palette.orbGold : CFG.palette.orbOuter;
      this.sound.playPickup(s.combo, orb.gold);
      if (this.env) {
        this.env.triggerKineticSurge(orb.x, orb.y, orb.gold ? 1.1 : 0.72);
      }
      this._spawnBurst(orb.x, orb.y, orb.gold ? 18 : 12, color, 200);
      this._spawnShockwave(orb.x, orb.y, orb.radius, orb.radius * 4.2, color, 0.35);
      s.popups.push({
        x: orb.x,
        y: orb.y - 8,
        text: "+" + points,
        color: color,
        age: 0,
        duration: 0.72,
      });
    }

    _updateHazards(dt) {
      const hazards = this.state.hazards;
      const p = this.state.player;
      const w = this.renderer.width;
      const h = this.renderer.height;

      for (let i = hazards.length - 1; i >= 0; i--) {
        const hz = hazards[i];

        if (hz.telegraph > 0) {
          hz.telegraph = Math.max(0, hz.telegraph - dt);
          continue;
        }

        hz.x += hz.vx * dt;
        hz.y += hz.vy * dt;

        // Cull when off screen
        if (hz.x < -60 || hz.x > w + 60 || hz.y < -60 || hz.y > h + 60) {
          hazards.splice(i, 1);
          continue;
        }

        const dist = Math.hypot(hz.x - p.x, hz.y - p.y);
        if (dist <= hz.radius * 0.85 + p.radius * 0.78) {
          if (p.dashTimer > 0) {
            // Dashing shatters the shard for bonus points!
            this.state.score += 50;
            if (this.state.score > this.state.bestScore) {
              this.state.bestScore = this.state.score;
              saveBestScore(this.state.bestScore);
            }
            this._spawnBurst(hz.x, hz.y, 16, CFG.palette.playerRing, 240);
            this._spawnShockwave(hz.x, hz.y, hz.radius, hz.radius * 3.5, CFG.palette.playerRing, 0.3);
            if (this.env) {
              this.env.triggerKineticSurge(hz.x, hz.y, 0.9);
            }
            this.state.popups.push({
              x: hz.x,
              y: hz.y - 8,
              text: "SHATTER +50",
              color: CFG.palette.playerRing,
              age: 0,
              duration: 0.75,
            });
            this.sound.playPickup(this.state.combo, true);
            hazards.splice(i, 1);
          } else if (p.invulnTimer <= 0) {
            this._damagePlayer(hz);
            hazards.splice(i, 1);
          }
        }
      }
    }

    _damagePlayer(hazard) {
      const s = this.state;
      const p = s.player;

      s.integrity -= 1;
      s.combo = 1;
      s.comboTimer = 0;
      p.invulnTimer = CFG.player.invulnOnHit;
      s.shake = 12;
      s.damageFlash = 1;

      this._spawnBurst(hazard.x, hazard.y, 24, CFG.palette.hazardOuter, 280);
      this._spawnShockwave(p.x, p.y, 12, 95, CFG.palette.hazardOuter, 0.4);

      if (s.integrity <= 0) {
        s.integrity = 0;
        s.mode = "gameover";
        this.sound.playGameOver();
        this._syncUI();
      } else {
        this.sound.playHit();
      }
    }

    _spawnBurst(x, y, count, color, maxSpeed) {
      const particles = this.state.particles;
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 35 + Math.random() * maxSpeed;
        particles.push({
          x: x,
          y: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 1.8 + Math.random() * 2.8,
          color: color,
          age: 0,
          life: 0.35 + Math.random() * 0.35,
        });
      }
    }

    _spawnShockwave(x, y, startRadius, endRadius, color, duration) {
      this.state.shockwaves.push({
        x: x,
        y: y,
        startRadius: startRadius,
        endRadius: endRadius,
        color: color,
        age: 0,
        duration: duration,
      });
    }

    _updateEffects(dt) {
      const particles = this.state.particles;
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.age += dt;
        if (pt.age >= pt.life) {
          particles.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.94;
        pt.vy *= 0.94;
      }

      const waves = this.state.shockwaves;
      for (let i = waves.length - 1; i >= 0; i--) {
        const w = waves[i];
        w.age += dt;
        if (w.age >= w.duration) {
          waves.splice(i, 1);
        }
      }

      const popups = this.state.popups;
      for (let i = popups.length - 1; i >= 0; i--) {
        const pop = popups[i];
        pop.age += dt;
        pop.y -= 34 * dt;
        if (pop.age >= pop.duration) {
          popups.splice(i, 1);
        }
      }
    }

    _updateHUD() {
      const s = this.state;
      this.ui.hudScore.textContent = String(s.score);
      this.ui.hudBest.textContent = String(s.bestScore);
      this.ui.hudCombo.textContent = "x" + s.combo;
      this.ui.hudTime.textContent = formatTime(s.elapsed);

      const pips = this.ui.hudIntegrity.children;
      for (let i = 0; i < pips.length; i++) {
        pips[i].classList.toggle("pip--active", i < s.integrity);
      }
    }

    _syncUI() {
      const mode = this.state.mode;
      this.ui.hud.hidden = mode === "menu";
      this.ui.bottomHint.hidden = mode !== "playing";
      this.ui.overlayMenu.hidden = mode !== "menu";
      this.ui.overlayPause.hidden = mode !== "paused";
      if (this.ui.overlayVictory) {
        this.ui.overlayVictory.hidden = mode !== "victory";
      }
      this.ui.overlayGameOver.hidden = mode !== "gameover";

      this._updateHUD();

      if (mode === "victory" && this.ui.overlayVictory) {
        if (this.ui.victorySyncs && this.env) {
          this.ui.victorySyncs.textContent = this.env.levelSyncs + " / " + this.env.levelGoal;
        }
        if (this.ui.victoryScore) {
          this.ui.victoryScore.textContent = String(this.state.score);
        }
        if (this.ui.victoryTime) {
          this.ui.victoryTime.textContent = formatTime(this.state.elapsed);
        }
        if (this.ui.victoryBest) {
          this.ui.victoryBest.textContent = String(this.state.bestScore);
        }
      }

      if (mode === "gameover") {
        this.ui.finalScore.textContent = String(this.state.score);
        this.ui.finalBest.textContent = String(this.state.bestScore);
        this.ui.finalTime.textContent = formatTime(this.state.elapsed);
        this.ui.finalCombo.textContent = "x" + this.state.maxCombo;
      }
    }
  }

  KC.KineticGame = KineticGame;
})(window);
