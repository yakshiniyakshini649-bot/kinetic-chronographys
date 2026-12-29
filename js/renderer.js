(function (global) {
  "use strict";

  const KC = (global.KC = global.KC || {});
  const PALETTE = KC.CONFIG.palette;

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { alpha: false });
      this.width = 960;
      this.height = 600;
      this.dpr = 1;
      this.centerX = this.width / 2;
      this.centerY = this.height / 2;
      this.dialRadius = Math.min(this.width, this.height) * 0.44;
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const nextWidth = Math.max(320, Math.round(rect.width));
      const nextHeight = Math.max(240, Math.round(rect.height));
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);

      this.width = nextWidth;
      this.height = nextHeight;
      this.dpr = nextDpr;

      this.canvas.width = Math.round(nextWidth * nextDpr);
      this.canvas.height = Math.round(nextHeight * nextDpr);
      this.ctx.setTransform(nextDpr, 0, 0, nextDpr, 0, 0);

      this.centerX = this.width / 2;
      this.centerY = this.height / 2;
      this.dialRadius = Math.min(this.width, this.height) * 0.37;

      return { width: this.width, height: this.height, dpr: this.dpr };
    }

    render(state) {
      const ctx = this.ctx;
      ctx.save();

      // Apply subtle camera shake on dash / damage
      if (state.shake > 0.01) {
        const mag = state.shake;
        const sx = (Math.random() * 2 - 1) * mag;
        const sy = (Math.random() * 2 - 1) * mag;
        ctx.translate(sx, sy);
      }

      this._drawBackground(ctx, state);
      if (state.env) {
        state.env.drawStructures(ctx);
      }
      this._drawMotes(ctx, state.motes, state.clock);
      this._drawShockwaves(ctx, state.shockwaves);
      this._drawOrbs(ctx, state.orbs, state.clock);
      this._drawHazards(ctx, state.hazards, state.clock);
      this._drawPlayer(ctx, state.player, state.clock, state.mode);
      this._drawParticles(ctx, state.particles);
      this._drawPopups(ctx, state.popups);

      if (state.debugVisible) {
        this._drawTelemetry(ctx, state);
      }

      ctx.restore();
    }

    _drawBackground(ctx, state) {
      const w = this.width;
      const h = this.height;
      const cx = this.centerX;
      const cy = this.centerY;
      const r = this.dialRadius;

      // Deep radial dial backdrop
      const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, Math.max(w, h) * 0.78);
      grad.addColorStop(0, PALETTE.bgDial);
      grad.addColorStop(0.6, PALETTE.bgDialEdge);
      grad.addColorStop(1, PALETTE.bgDeep);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle architectural grid lines
      ctx.strokeStyle = "rgba(152, 164, 184, 0.045)";
      ctx.lineWidth = 1;
      const gridStep = 64;
      ctx.beginPath();
      for (let x = cx % gridStep; x < w; x += gridStep) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = cy % gridStep; y < h; y += gridStep) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      // Deep silhouette gears & flowing wind currents behind the central dial
      if (state.env) {
        state.env.drawBackdrop(ctx);
      }

      // Rotating outer escapement gear arcs
      ctx.save();
      ctx.translate(cx, cy);

      const slowRot = state.clock * 0.08;
      const counterRot = -state.clock * 0.14;

      // Concentric chronograph rings
      const rings = [r * 1.18, r * 1.0, r * 0.76, r * 0.48, r * 0.22];
      rings.forEach(function (radius, idx) {
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.strokeStyle = idx === 1 ? PALETTE.ringMajor : PALETTE.ringMinor;
        ctx.lineWidth = idx === 1 ? 1.5 : 1;
        ctx.stroke();
      });

      // Segmented brass outer collar
      ctx.save();
      ctx.rotate(slowRot);
      ctx.strokeStyle = "rgba(230, 184, 106, 0.16)";
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const start = i * (Math.PI / 2) + 0.18;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.08, start, start + Math.PI / 3);
        ctx.stroke();
      }
      ctx.restore();

      // Segmented teal inner collar
      ctx.save();
      ctx.rotate(counterRot);
      ctx.strokeStyle = "rgba(77, 224, 214, 0.14)";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 3; i++) {
        const start = i * ((Math.PI * 2) / 3) + 0.3;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.62, start, start + 0.9);
        ctx.stroke();
      }
      ctx.restore();

      // 60 chronograph dial ticks
      for (let i = 0; i < 60; i++) {
        const angle = (i / 60) * Math.PI * 2 - Math.PI / 2;
        const isMajor = i % 5 === 0;
        const inner = isMajor ? r * 0.92 : r * 0.955;
        const outer = r * 0.995;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
        ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
        ctx.strokeStyle = isMajor ? PALETTE.tickGold : PALETTE.tickDim;
        ctx.lineWidth = isMajor ? 2 : 1;
        ctx.stroke();
      }

      // Sweeping decorative chronograph hands
      const sweepAngle = state.clock * ((Math.PI * 2) / 60) * 3 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(-Math.cos(sweepAngle) * r * 0.16, -Math.sin(sweepAngle) * r * 0.16);
      ctx.lineTo(Math.cos(sweepAngle) * r * 0.92, Math.sin(sweepAngle) * r * 0.92);
      ctx.strokeStyle = PALETTE.handSweep;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const subAngle = -state.clock * 0.55 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(subAngle) * r * 0.5, Math.sin(subAngle) * r * 0.5);
      ctx.strokeStyle = PALETTE.handSub;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Center jewel pivot
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(230, 184, 106, 0.35)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, 2, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(245, 241, 230, 0.65)";
      ctx.fill();

      ctx.restore();

      // Subtle arena edge glow if player took damage recently
      if (state.damageFlash > 0.01) {
        ctx.fillStyle = "rgba(255, 71, 87, " + (state.damageFlash * 0.22).toFixed(3) + ")";
        ctx.fillRect(0, 0, w, h);
      }
    }

    _drawMotes(ctx, motes, clock) {
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        const twinkle = 0.5 + 0.5 * Math.sin(clock * m.twinkleSpeed + m.phase);
        ctx.fillStyle = m.gold
          ? "rgba(230, 184, 106, " + (m.alpha * twinkle).toFixed(3) + ")"
          : "rgba(180, 218, 224, " + (m.alpha * twinkle).toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawShockwaves(ctx, waves) {
      for (let i = 0; i < waves.length; i++) {
        const w = waves[i];
        const t = w.age / w.duration;
        const alpha = Math.max(0, 1 - t);
        ctx.save();
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.startRadius + (w.endRadius - w.startRadius) * t, 0, Math.PI * 2);
        ctx.strokeStyle = w.color;
        ctx.globalAlpha = alpha * 0.75;
        ctx.lineWidth = Math.max(0.8, 3 * (1 - t));
        ctx.stroke();
        ctx.restore();
      }
    }

    _drawOrbs(ctx, orbs, clock) {
      for (let i = 0; i < orbs.length; i++) {
        const orb = orbs[i];
        const lifeRatio = 1 - orb.age / orb.lifetime;
        const pulse = 1 + 0.14 * Math.sin(clock * 6 + orb.phase);
        const r = orb.radius * pulse;
        const color = orb.gold ? PALETTE.orbGold : PALETTE.orbOuter;

        // Blink gently when close to expiring
        const expireAlpha = lifeRatio < 0.25 ? 0.45 + 0.55 * Math.sin(clock * 22) : 1;

        ctx.save();
        ctx.translate(orb.x, orb.y);
        ctx.globalAlpha = expireAlpha;

        // Soft aura
        const aura = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 2.4);
        aura.addColorStop(0, orb.gold ? "rgba(230, 184, 106, 0.45)" : "rgba(77, 224, 214, 0.45)");
        aura.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2);
        ctx.fill();

        // Remaining lifetime arc
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.48, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, lifeRatio));
        ctx.strokeStyle = color;
        ctx.globalAlpha = expireAlpha * 0.55;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Diamond kinetic core
        ctx.globalAlpha = expireAlpha;
        ctx.rotate(clock * (orb.gold ? 2.4 : 1.5) + orb.phase);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(r * 0.85, 0);
        ctx.lineTo(0, r);
        ctx.lineTo(-r * 0.85, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = PALETTE.orbCore;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    _drawHazards(ctx, hazards, clock) {
      for (let i = 0; i < hazards.length; i++) {
        const h = hazards[i];
        ctx.save();
        ctx.translate(h.x, h.y);

        if (h.telegraph > 0) {
          // Telegraph ring + aiming vector before activation
          const progress = 1 - h.telegraph / h.telegraphMax;
          ctx.strokeStyle = PALETTE.hazardTelegraph;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.arc(0, 0, h.radius * (1.8 - progress * 0.65), 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          // Short dashed direction indicator
          const len = 34 + progress * 22;
          const vx = h.vx / (Math.hypot(h.vx, h.vy) || 1);
          const vy = h.vy / (Math.hypot(h.vx, h.vy) || 1);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(vx * len, vy * len);
          ctx.strokeStyle = "rgba(255, 90, 103, 0.5)";
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.fillStyle = "rgba(255, 90, 103, " + (0.25 + progress * 0.45).toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(0, 0, h.radius * 0.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.restore();
          continue;
        }

        // Glow halo
        const aura = ctx.createRadialGradient(0, 0, h.radius * 0.2, 0, 0, h.radius * 2.0);
        aura.addColorStop(0, "rgba(255, 71, 87, 0.36)");
        aura.addColorStop(1, "rgba(255, 71, 87, 0)");
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, h.radius * 2.0, 0, Math.PI * 2);
        ctx.fill();

        // Rotating 3-blade escapement shard
        ctx.rotate(h.angle + clock * h.spin);
        ctx.fillStyle = PALETTE.hazardOuter;
        ctx.beginPath();
        const spikes = 3;
        for (let s = 0; s < spikes * 2; s++) {
          const a = (s / (spikes * 2)) * Math.PI * 2;
          const rad = s % 2 === 0 ? h.radius * 1.18 : h.radius * 0.44;
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = PALETTE.hazardCore;
        ctx.lineWidth = 1.25;
        ctx.stroke();

        ctx.fillStyle = "#ffe3e6";
        ctx.beginPath();
        ctx.arc(0, 0, h.radius * 0.25, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    _drawPlayer(ctx, p, clock, mode) {
      if (mode === "menu") {
        // Gentle idle hover preview on menu screen
        ctx.save();
        ctx.translate(this.centerX, this.centerY + Math.sin(clock * 2.2) * 8);
        this._drawPlayerBody(ctx, p, clock, 0.85, false);
        ctx.restore();
        return;
      }

      // Draw kinetic trail
      for (let i = 0; i < p.trail.length; i++) {
        const pt = p.trail[i];
        const ratio = (i + 1) / p.trail.length;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, p.radius * 0.52 * ratio, 0, Math.PI * 2);
        ctx.fillStyle = pt.dash
          ? "rgba(230, 184, 106, " + (ratio * 0.48).toFixed(3) + ")"
          : "rgba(77, 224, 214, " + (ratio * 0.28).toFixed(3) + ")";
        ctx.fill();
      }

      ctx.save();
      ctx.translate(p.x, p.y);

      const blink = p.invulnTimer > 0 && Math.floor(clock * 16) % 2 === 0;
      const alpha = blink ? 0.38 : 1;

      this._drawPlayerBody(ctx, p, clock, alpha, p.dashTimer > 0);
      ctx.restore();
    }

    _drawPlayerBody(ctx, p, clock, alpha, dashing) {
      ctx.globalAlpha = alpha;

      // Aura glow
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, p.radius * (dashing ? 3.2 : 2.3));
      glow.addColorStop(0, dashing ? "rgba(230, 184, 106, 0.55)" : "rgba(77, 224, 214, 0.42)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * (dashing ? 3.2 : 2.3), 0, Math.PI * 2);
      ctx.fill();

      // Dash cooldown ring
      const dashReadyRatio =
        p.dashCooldownTimer <= 0 ? 1 : 1 - p.dashCooldownTimer / KC.CONFIG.player.dashCooldown;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * dashReadyRatio);
      ctx.strokeStyle =
        dashReadyRatio >= 1 ? "rgba(230, 184, 106, 0.65)" : "rgba(152, 164, 184, 0.32)";
      ctx.lineWidth = dashReadyRatio >= 1 ? 2 : 1.5;
      ctx.stroke();

      // Oriented directional stylus chassis
      ctx.rotate(p.angle);

      ctx.fillStyle = dashing ? PALETTE.playerRing : PALETTE.playerGlow;
      ctx.beginPath();
      ctx.moveTo(p.radius * 1.25, 0);
      ctx.lineTo(-p.radius * 0.9, -p.radius * 0.8);
      ctx.lineTo(-p.radius * 0.45, 0);
      ctx.lineTo(-p.radius * 0.9, p.radius * 0.8);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = PALETTE.playerCore;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Rotating inner balance jewel
      ctx.rotate(clock * 2.5);
      ctx.fillStyle = PALETTE.playerCore;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawParticles(ctx, particles) {
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        const alpha = Math.max(0, 1 - pt.age / pt.life);
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    _drawPopups(ctx, popups) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < popups.length; i++) {
        const pop = popups[i];
        const t = pop.age / pop.duration;
        const alpha = Math.max(0, 1 - t);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = "700 13px 'Cascadia Code', Consolas, monospace";
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }
    }

    _drawTelemetry(ctx, state) {
      const boxW = 216;
      const boxH = 122;
      const x = this.width - boxW - 14;
      const y = this.height - boxH - 14;

      ctx.save();
      ctx.fillStyle = "rgba(9, 13, 20, 0.84)";
      ctx.strokeStyle = "rgba(230, 184, 106, 0.38)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, y, boxW, boxH, 10);
      } else {
        ctx.rect(x, y, boxW, boxH);
      }
      ctx.fill();
      ctx.stroke();

      ctx.font = "600 11px 'Cascadia Code', Consolas, monospace";
      ctx.fillStyle = PALETTE.playerRing;
      ctx.textAlign = "left";
      ctx.fillText("LOOP TELEMETRY (T/F3)", x + 12, y + 20);

      ctx.fillStyle = PALETTE.text;
      ctx.fillText("FPS: " + state.telemetry.fps.toFixed(0), x + 12, y + 40);
      ctx.fillText("DT:  " + (state.telemetry.dt * 1000).toFixed(1) + " ms", x + 104, y + 40);
      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText(
        "VIEW: " + this.width + "x" + this.height + " @" + this.dpr.toFixed(1) + "x",
        x + 12,
        y + 58
      );
      ctx.fillText(
        "ENT:  O:" + state.orbs.length + " H:" + state.hazards.length + " P:" + state.particles.length,
        x + 12,
        y + 76
      );
      ctx.fillText(
        "POS:  " + Math.round(state.player.x) + ", " + Math.round(state.player.y),
        x + 12,
        y + 92
      );
      if (state.env) {
        ctx.fillStyle = PALETTE.playerGlow;
        ctx.fillText(
          "WIND: " + state.env.getWindKnots().toFixed(1) + " kt  G:" + state.env.gears.length + " R:" + state.env.relays.length,
          x + 12,
          y + 110
        );
      }

      ctx.restore();
    }
  }

  KC.Renderer = Renderer;
})(window);
