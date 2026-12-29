(function (global) {
  "use strict";

  const KC = (global.KC = global.KC || {});
  const CFG = KC.CONFIG;
  const P = CFG.palette;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function quadPoint(p0, cp, p1, t) {
    const mt = 1 - t;
    return {
      x: mt * mt * p0.x + 2 * mt * t * cp.x + t * t * p1.x,
      y: mt * mt * p0.y + 2 * mt * t * cp.y + t * t * p1.y,
    };
  }

  function createMeshedGear(parent, teeth, moduleSize, mountAngle, options) {
    const opts = options || {};
    const radius = (teeth * moduleSize) / 2;
    const dist = parent.radius + radius;
    const ratio = -parent.teeth / teeth;
    const x = parent.x + Math.cos(mountAngle) * dist;
    const y = parent.y + Math.sin(mountAngle) * dist;
    // Exact meshing phase so parent tooth centers meet child tooth valleys.
    const initialPhase =
      mountAngle + Math.PI - Math.PI / teeth - ratio * (mountAngle - parent.phase);

    return {
      x: x,
      y: y,
      teeth: teeth,
      module: moduleSize,
      radius: radius,
      speedRatio: parent.speedRatio * ratio,
      phase: initialPhase,
      angle: initialPhase,
      spokes: opts.spokes || 5,
      style: opts.style || "brass",
      hubRadius: opts.hubRadius || radius * 0.28,
      depth: opts.depth || 1,
      alpha: opts.alpha !== undefined ? opts.alpha : 1,
    };
  }

  class MechanicalEnvironment {
    constructor(width, height) {
      this.width = width;
      this.height = height;
      this.scale = 1;

      this.time = 0;
      this.windStrength = CFG.environment.windBase;
      this.windBoost = 0;
      this.driveAngle = 0;

      this.silhouetteGears = [];
      this.gears = [];
      this.turbines = [];
      this.machines = [];
      this.cranks = [];
      this.conveyors = [];
      this.relays = [];
      this.conduits = [];
      this.pulses = [];
      this.windStreaks = [];
      this.steam = [];

      // Interactive crank & mechanism state
      this.selectedCrankIndex = 0;
      this.draggingCrankIndex = -1;
      this.dragAngle = 0;
      this.hoveredTarget = null;
      this.interactionSparks = [];
      this.statusToast = null;

      // Level progression (Level 1 = focused 1 crank + 1 relay tutorial)
      this.level = 1;
      this.levelSyncs = 0;
      this.levelGoal = 3;

      // Master Beat Synchronization system
      this.beatBpm = 62;
      this.beatPhase = 0; // 0..1 sweeps across the timing bar; center (0.5) is the sync gate
      this.beatDir = 1; // ping-pong indicator across bar for crisp readability
      this.beatWindow = 0.22;
      this.inBeatWindow = false;
      this.syncStreak = 0;
      this.beatFlashType = null; // "sync" | "miss" | null
      this.beatFlashTimer = 0;

      this._buildLayout(width, height);
      this._seedWindStreaks();
    }

    resize(width, height) {
      this.width = Math.max(320, width);
      this.height = Math.max(240, height);
      this._buildLayout(this.width, this.height);
      this._seedWindStreaks();
    }

    setLevel(level) {
      this.level = Math.max(1, level | 0);
      this.levelSyncs = 0;
      this.selectedCrankIndex = 0;
      this.draggingCrankIndex = -1;
      if (this.level === 1) {
        this.beatBpm = 62;
        this.beatWindow = 0.22;
        this.levelGoal = 3;
      } else {
        this.beatBpm = 94;
        this.beatWindow = 0.15;
        this.levelGoal = 0;
      }
      this._buildLayout(this.width, this.height);
    }

    getConveyorDriftAt(x, y) {
      if (this.level < 2 || !this.conveyors.length) {
        return { x: 0, y: 0 };
      }
      const speedScale = 0.95 + this.windStrength * 0.45;
      for (let i = 0; i < this.conveyors.length; i++) {
        const cv = this.conveyors[i];
        const minX = Math.min(cv.x1, cv.x2);
        const maxX = Math.max(cv.x1, cv.x2);
        const beltHalf = cv.thickness * 1.15;
        if (x >= minX && x <= maxX && Math.abs(y - cv.y1) <= beltHalf) {
          return { x: cv.direction * 145 * speedScale, y: 0 };
        }
      }
      return { x: 0, y: 0 };
    }

    _buildLayout(w, h) {
      const s = clamp(Math.min(w / 1200, h / 740), 0.54, 1.08);
      this.scale = s;

      this.silhouetteGears = [];
      this.gears = [];
      this.turbines = [];
      this.machines = [];
      this.cranks = [];
      this.conveyors = [];
      this.relays = [];
      this.conduits = [];

      const compact = w < 640;

      // 1. Subtle deep background silhouette gears for layered depth
      this.silhouetteGears.push(
        {
          x: w * 0.24,
          y: h * 0.22,
          teeth: 26,
          module: 9.5 * s,
          radius: (26 * 9.5 * s) / 2,
          speedRatio: 0.14,
          phase: 0.2,
          angle: 0.2,
          spokes: 6,
          style: "silhouette",
          hubRadius: 34 * s,
          alpha: 0.22,
        },
        {
          x: w * 0.78,
          y: h * 0.78,
          teeth: 30,
          module: 9.2 * s,
          radius: (30 * 9.2 * s) / 2,
          speedRatio: -0.11,
          phase: 0.7,
          angle: 0.7,
          spokes: 8,
          style: "silhouette",
          hubRadius: 38 * s,
          alpha: 0.2,
        },
        {
          x: w * 0.82,
          y: h * 0.2,
          teeth: 20,
          module: 8 * s,
          radius: (20 * 8 * s) / 2,
          speedRatio: 0.21,
          phase: 0.4,
          angle: 0.4,
          spokes: 5,
          style: "silhouette",
          hubRadius: 22 * s,
          alpha: 0.16,
        }
      );

      // 2. Relay Stations positioned cleanly at the four outer corners of the dial frame
      const rxPad = compact ? 52 * s : Math.max(82 * s, w * 0.085);
      const ryTop = compact ? 86 * s : Math.max(106 * s, h * 0.145);
      const ryBot = h - (compact ? 64 * s : Math.max(94 * s, h * 0.13));

      const relayNW = this._makeRelay("R-01", rxPad + 110 * s, ryTop, 22 * s, 0.0);
      const relayNE = this._makeRelay("R-02", w - rxPad - 110 * s, ryTop, 22 * s, 1.5);
      const relaySE = this._makeRelay("R-03", w - rxPad - 96 * s, ryBot, 24 * s, 3.1);
      const relaySW = this._makeRelay("R-04", rxPad + 96 * s, ryBot, 22 * s, 4.6);

      if (compact) {
        relayNW.x = w * 0.2;
        relayNE.x = w * 0.8;
        relaySE.x = w * 0.8;
        relaySW.x = w * 0.2;
      }

      this.relays.push(relayNW, relayNE, relaySE, relaySW);

      // 3. Interlocking Left Wind-Intake Gear Train
      const modL = 6.2 * s;
      const gMainX = compact ? w * 0.09 : Math.max(66 * s, w * 0.075);
      const gMainY = h * 0.43;

      const gIntake = {
        x: gMainX,
        y: gMainY,
        teeth: 18,
        module: modL,
        radius: (18 * modL) / 2,
        speedRatio: 0.72,
        phase: 0,
        angle: 0,
        spokes: 6,
        style: "brass",
        hubRadius: 17 * s,
        alpha: 0.86,
      };
      const gUpper = createMeshedGear(gIntake, 12, modL, -1.02, {
        spokes: 4,
        style: "copper",
        alpha: 0.82,
      });
      const gLower = createMeshedGear(gIntake, 14, modL, 1.18, {
        spokes: 5,
        style: "steel",
        alpha: 0.82,
      });
      const gCrankL = createMeshedGear(gLower, 16, modL, 0.22, {
        spokes: 5,
        style: "brass",
        alpha: 0.85,
      });

      this.gears.push(gIntake, gUpper, gLower, gCrankL);

      // 4. Interlocking Right Dynamo Gear Train
      const modR = 6.0 * s;
      const gRightX = compact ? w * 0.91 : w - Math.max(68 * s, w * 0.078);
      const gRightY = h * 0.56;

      const gDynamo = {
        x: gRightX,
        y: gRightY,
        teeth: 20,
        module: modR,
        radius: (20 * modR) / 2,
        speedRatio: -0.62,
        phase: 0.35,
        angle: 0.35,
        spokes: 6,
        style: "brass",
        hubRadius: 18 * s,
        alpha: 0.86,
      };
      const gRightTop = createMeshedGear(gDynamo, 12, modR, -1.78, {
        spokes: 4,
        style: "copper",
        alpha: 0.82,
      });
      const gRightCrank = createMeshedGear(gRightTop, 14, modR, -0.78, {
        spokes: 5,
        style: "steel",
        alpha: 0.82,
      });

      this.gears.push(gDynamo, gRightTop, gRightCrank);

      // Small accent idler gears nestled along upper/lower housing edges
      if (!compact) {
        const gTopIdler = createMeshedGear(gUpper, 10, modL, -0.15, {
          spokes: 3,
          style: "brass",
          alpha: 0.72,
        });
        const gBotIdler = createMeshedGear(gDynamo, 11, modR, 1.98, {
          spokes: 3,
          style: "copper",
          alpha: 0.74,
        });
        this.gears.push(gTopIdler, gBotIdler);
      }

      // 5. Wind Turbines (mounted on the left intake shafts to drive the factory)
      this.turbines.push({
        x: gIntake.x,
        y: gIntake.y,
        radius: gIntake.radius * 1.48,
        blades: 6,
        speedRatio: 0.88,
        angle: 0,
        shroudRadius: gIntake.radius * 1.62,
        primary: true,
      });

      if (!compact) {
        this.turbines.push({
          x: relayNW.x - 98 * s,
          y: relayNW.y + 34 * s,
          radius: 34 * s,
          blades: 4,
          speedRatio: 1.85,
          angle: 0.4,
          shroudRadius: 39 * s,
          primary: false,
        });
      }

      // 6. Brass Machines (Riveted Compressor on left-bottom, Dynamo Regulator on right-bottom)
      const leftMachW = (compact ? 74 : 112) * s;
      const leftMachH = (compact ? 54 : 74) * s;
      const leftMachX = Math.max(18 * s, gLower.x - leftMachW * 0.45);
      const leftMachY = clamp(gLower.y + gLower.radius * 0.65, h * 0.56, h - leftMachH - 22 * s);

      this.machines.push({
        kind: "compressor",
        x: leftMachX,
        y: leftMachY,
        w: leftMachW,
        h: leftMachH,
        label: "WIND COMP",
        gaugeValue: 0.5,
        exhaustX: leftMachX + leftMachW * 0.22,
        exhaustY: leftMachY,
        glowLevel: 0.2,
      });

      const rightMachW = (compact ? 74 : 118) * s;
      const rightMachH = (compact ? 54 : 78) * s;
      const rightMachX = Math.min(w - rightMachW - 18 * s, gDynamo.x - rightMachW * 0.58);
      const rightMachY = clamp(gDynamo.y + gDynamo.radius * 0.55, h * 0.6, h - rightMachH - 22 * s);

      this.machines.push({
        kind: "dynamo",
        x: rightMachX,
        y: rightMachY,
        w: rightMachW,
        h: rightMachH,
        label: "DYNAMO",
        gaugeValue: 0.5,
        exhaustX: rightMachX + rightMachW * 0.78,
        exhaustY: rightMachY,
        glowLevel: 0.35,
      });

      // 7. True Analytic Slider-Crank & Piston Systems
      // Horizontal crank driven by gCrankL sliding along bottom-left chamber
      const hCrankR = Math.min(18 * s, gCrankL.radius * 0.52);
      const hRodLen = 64 * s;
      this.cranks.push({
        id: "CRANK-A",
        label: "LEFT CRANK",
        axis: "horizontal",
        gear: gCrankL,
        crankRadius: hCrankR,
        rodLength: hRodLen,
        pistonW: 22 * s,
        pistonH: 18 * s,
        dir: 1,
        manualAngle: 0,
        angularVelocity: 0,
        targetAngle: Math.PI * 0.25,
        tolerance: 0.42,
        aligned: false,
        charge: 0.35,
        activeFlash: 0,
        resultType: null,
        resultTimer: 0,
        strokePhase: 0,
        lastPuffCycle: -1,
      });

      // Vertical crank driven by gRightCrank on the right flank
      const vCrankR = Math.min(16 * s, gRightCrank.radius * 0.5);
      const vRodLen = 58 * s;
      this.cranks.push({
        id: "CRANK-B",
        label: "RIGHT CRANK",
        axis: "vertical",
        gear: gRightCrank,
        crankRadius: vCrankR,
        rodLength: vRodLen,
        pistonW: 20 * s,
        pistonH: 18 * s,
        dir: -1,
        manualAngle: 0,
        angularVelocity: 0,
        targetAngle: -Math.PI * 0.5,
        tolerance: 0.42,
        aligned: false,
        charge: 0.35,
        activeFlash: 0,
        resultType: null,
        resultTimer: 0,
        strokePhase: 0,
        lastPuffCycle: -1,
      });

      // 8. Conveyor Belts connecting left & right relay stations
      const upperStartX = relayNW.x + 28 * s;
      const upperEndX = relayNE.x - 28 * s;
      if (upperEndX - upperStartX > 120 * s) {
        this.conveyors.push(
          this._makeConveyor(
            upperStartX,
            relayNW.y,
            upperEndX,
            relayNE.y,
            22 * s,
            1, // left -> right
            relayNE,
            Math.max(3, Math.floor((upperEndX - upperStartX) / (155 * s)))
          )
        );
      }

      const lowerStartX = relaySW.x + 28 * s;
      const lowerEndX = relaySE.x - 28 * s;
      if (lowerEndX - lowerStartX > 120 * s) {
        this.conveyors.push(
          this._makeConveyor(
            lowerStartX,
            relaySW.y,
            lowerEndX,
            relaySE.y,
            22 * s,
            -1, // right -> left
            relaySW,
            Math.max(3, Math.floor((lowerEndX - lowerStartX) / (155 * s)))
          )
        );
      }

      // 9. Copper & Kinetic Conduits linking Relay Stations & Brass Machines
      this.conduits.push(
        {
          from: relayNW,
          to: { x: gIntake.x, y: gIntake.y },
          cp: { x: gIntake.x - 10 * s, y: relayNW.y + 42 * s },
        },
        {
          from: relaySW,
          to: { x: leftMachX + leftMachW * 0.5, y: leftMachY + leftMachH * 0.4 },
          cp: { x: leftMachX + 20 * s, y: relaySW.y + 18 * s },
        },
        {
          from: relayNE,
          to: { x: gRightTop.x, y: gRightTop.y },
          cp: { x: w - 42 * s, y: relayNE.y + 46 * s },
        },
        {
          from: relaySE,
          to: { x: rightMachX + rightMachW * 0.5, y: rightMachY + rightMachH * 0.4 },
          cp: { x: rightMachX + rightMachW - 14 * s, y: relaySE.y + 16 * s },
        },
        // Long arched flank conduits for full power-loop continuity
        {
          from: relaySW,
          to: relayNW,
          cp: { x: Math.max(24 * s, gIntake.x - 62 * s), y: h * 0.5 },
        },
        {
          from: relayNE,
          to: relaySE,
          cp: { x: Math.min(w - 24 * s, gDynamo.x + 64 * s), y: h * 0.5 },
        }
      );

      if (this.level === 1) {
        // Level 1: single crank + single relay station for a clean, focused tutorial
        this.relays = [relayNW];
        this.gears = [gIntake, gUpper, gLower, gCrankL];
        this.turbines = this.turbines.slice(0, 1);
        this.machines = this.machines.slice(0, 1);
        this.cranks = this.cranks.slice(0, 1);
        this.cranks[0].tolerance = 0.5;
        this.conveyors = [];
        this.conduits = [
          {
            from: relayNW,
            to: { x: gIntake.x, y: gIntake.y },
            cp: { x: gIntake.x - 10 * s, y: relayNW.y + 42 * s },
          },
          {
            from: { x: leftMachX + leftMachW * 0.5, y: leftMachY + leftMachH * 0.4 },
            to: relayNW,
            cp: { x: leftMachX + 20 * s, y: h * 0.5 },
          },
        ];
        this.pulses = [];
        for (let i = 0; i < this.conduits.length; i++) {
          this.pulses.push({
            conduitIndex: i,
            t: Math.random(),
            speed: 0.26,
            color: i % 2 === 0 ? P.orbOuter : P.brassLight,
            radius: 3.4 * s,
          });
        }
        return;
      }

      // Seed ambient conduit energy pulses
      this.pulses = [];
      for (let i = 0; i < this.conduits.length; i++) {
        this.pulses.push({
          conduitIndex: i,
          t: Math.random(),
          speed: 0.28 + Math.random() * 0.22,
          color: i % 2 === 0 ? P.orbOuter : P.brassLight,
          radius: 3.2 * s,
        });
      }
    }

    _makeRelay(id, x, y, radius, phase) {
      return {
        id: id,
        x: x,
        y: y,
        radius: radius,
        angle: phase,
        phase: phase,
        pulse: 0,
      };
    }

    _makeConveyor(x1, y1, x2, y2, thickness, direction, targetRelay, itemCount) {
      const items = [];
      for (let i = 0; i < itemCount; i++) {
        items.push({
          t: i / itemCount,
          kind: i % 3 === 0 ? "gold" : "teal",
        });
      }
      return {
        x1: x1,
        y1: y1,
        x2: x2,
        y2: y2,
        length: Math.hypot(x2 - x1, y2 - y1),
        thickness: thickness,
        direction: direction,
        offset: 0,
        targetRelay: targetRelay,
        items: items,
      };
    }

    _seedWindStreaks() {
      this.windStreaks = [];
      const count = CFG.environment.windStreakCount;
      for (let i = 0; i < count; i++) {
        this.windStreaks.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          len: 75 + Math.random() * 140,
          speed: 55 + Math.random() * 85,
          amp: 4 + Math.random() * 9,
          freq: 0.015 + Math.random() * 0.015,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.06 + Math.random() * 0.14,
        });
      }
    }

    triggerKineticSurge(x, y, intensity) {
      const power = clamp(intensity || 0.7, 0.2, 1.5);
      this.windBoost = Math.min(1.4, this.windBoost + power * 0.55);

      // Pulse the nearest relay station & boost dynamo glow
      let nearest = null;
      let bestDist = Infinity;
      for (let i = 0; i < this.relays.length; i++) {
        const r = this.relays[i];
        const d = Math.hypot(r.x - x, r.y - y);
        if (d < bestDist) {
          bestDist = d;
          nearest = r;
        }
      }
      if (nearest) {
        nearest.pulse = 1;
      }

      for (let i = 0; i < this.machines.length; i++) {
        this.machines[i].glowLevel = Math.min(1, this.machines[i].glowLevel + power * 0.4);
      }

      // Send a bright packet along a conduit starting or ending at the nearest relay
      if (nearest && this.pulses.length < 18) {
        for (let i = 0; i < this.conduits.length; i++) {
          const c = this.conduits[i];
          if (c.from === nearest) {
            this.pulses.push({
              conduitIndex: i,
              t: 0,
              speed: 0.75 + Math.random() * 0.3,
              color: P.orbOuter,
              radius: 4.4 * this.scale,
              temporary: true,
            });
            break;
          }
        }
      }
    }

    update(dt, paused) {
      const step = paused ? dt * 0.15 : dt;
      this.time += step;

      // Smooth dynamic wind gusts + decayed gameplay kinetic boost
      this.windBoost = Math.max(0, this.windBoost - dt * CFG.environment.windBoostDecay);
      const gust =
        Math.sin(this.time * 0.48) * 0.6 + Math.sin(this.time * 1.17 + 1.2) * 0.4;
      this.windStrength = clamp(
        CFG.environment.windBase + gust * CFG.environment.windGustAmp + this.windBoost,
        0.55,
        2.6
      );

      this.driveAngle += step * this.windStrength * 1.12;

      // Advance Master Beat Synchronization indicator (ping-pong 0..1, center 0.5 is SYNC)
      const beatsPerSec = (this.beatBpm / 60) * (0.92 + Math.min(0.32, this.windBoost * 0.18));
      this.beatPhase += this.beatDir * beatsPerSec * step;
      if (this.beatPhase >= 1) {
        this.beatPhase = 1;
        this.beatDir = -1;
      } else if (this.beatPhase <= 0) {
        this.beatPhase = 0;
        this.beatDir = 1;
      }
      this.inBeatWindow = Math.abs(this.beatPhase - 0.5) <= this.beatWindow;
      if (this.beatFlashTimer > 0) {
        this.beatFlashTimer = Math.max(0, this.beatFlashTimer - dt);
        if (this.beatFlashTimer === 0) {
          this.beatFlashType = null;
        }
      }

      // Update silhouette gears
      for (let i = 0; i < this.silhouetteGears.length; i++) {
        const g = this.silhouetteGears[i];
        g.angle = g.phase + this.driveAngle * g.speedRatio;
      }

      // Update primary interlocked gear trains
      for (let i = 0; i < this.gears.length; i++) {
        const g = this.gears[i];
        g.angle = g.phase + this.driveAngle * g.speedRatio;
      }

      // Apply momentum physics, manual crank rotation, alignment check & result timers
      for (let i = 0; i < this.cranks.length; i++) {
        const ck = this.cranks[i];
        if (Math.abs(ck.angularVelocity || 0) > 0.001) {
          ck.manualAngle = (ck.manualAngle || 0) + ck.angularVelocity * step;
          ck.angularVelocity *= Math.exp(-3.2 * step);
        } else {
          ck.angularVelocity = 0;
        }
        ck.gear.angle += ck.manualAngle || 0;
        ck.aligned = this._isCrankAligned(ck);
        ck.activeFlash = Math.max(0, (ck.activeFlash || 0) - step * 2.1);
        if (ck.resultTimer > 0) {
          ck.resultTimer = Math.max(0, ck.resultTimer - dt);
          if (ck.resultTimer === 0) {
            ck.resultType = null;
          }
        }
      }

      // Decay interaction toast & sparks
      if (this.statusToast) {
        this.statusToast.timer -= dt;
        if (this.statusToast.timer <= 0) {
          this.statusToast = null;
        }
      }
      for (let i = this.interactionSparks.length - 1; i >= 0; i--) {
        const sp = this.interactionSparks[i];
        sp.age += step;
        if (sp.age >= sp.life) {
          this.interactionSparks.splice(i, 1);
          continue;
        }
        sp.x += sp.vx * step;
        sp.y += sp.vy * step;
        sp.vx *= 0.92;
        sp.vy *= 0.92;
      }

      // Update wind turbines
      for (let i = 0; i < this.turbines.length; i++) {
        const tb = this.turbines[i];
        tb.angle += step * this.windStrength * tb.speedRatio;
      }

      // Update crank-piston kinematics & emit puffs at compression peak
      for (let i = 0; i < this.cranks.length; i++) {
        const ck = this.cranks[i];
        const cycle = Math.floor(Math.abs(ck.gear.angle) / (Math.PI * 2));
        if (cycle !== ck.lastPuffCycle && !paused) {
          ck.lastPuffCycle = cycle;
          const pos = this._getCrankKinematics(ck);
          this._emitSteam(pos.pistonX, pos.pistonY - 6 * this.scale, 1);
        }
      }

      // Update brass machines gauges & exhaust puffs
      const targetGauge = clamp((this.windStrength - 0.5) / 1.9, 0.12, 0.96);
      for (let i = 0; i < this.machines.length; i++) {
        const m = this.machines[i];
        m.gaugeValue = lerp(m.gaugeValue, targetGauge, clamp(step * 4.5, 0, 1));
        m.glowLevel = Math.max(0.22, m.glowLevel - step * 0.45);
        if (!paused && Math.random() < step * (0.9 + this.windStrength * 0.55)) {
          this._emitSteam(m.exhaustX, m.exhaustY, 0.75);
        }
      }

      // Update conveyor belts & riding canisters
      for (let i = 0; i < this.conveyors.length; i++) {
        const cv = this.conveyors[i];
        const speedPx = (48 + this.windStrength * 34) * this.scale;
        cv.offset = (cv.offset + speedPx * step * cv.direction) % 18;

        const dtNorm = (speedPx / Math.max(60, cv.length)) * step;
        for (let j = 0; j < cv.items.length; j++) {
          const item = cv.items[j];
          item.t += dtNorm * cv.direction;
          if (cv.direction > 0 && item.t >= 1) {
            item.t -= 1;
            if (cv.targetRelay) cv.targetRelay.pulse = Math.max(cv.targetRelay.pulse, 0.85);
          } else if (cv.direction < 0 && item.t <= 0) {
            item.t += 1;
            if (cv.targetRelay) cv.targetRelay.pulse = Math.max(cv.targetRelay.pulse, 0.85);
          }
        }
      }

      // Update relay stations
      for (let i = 0; i < this.relays.length; i++) {
        const r = this.relays[i];
        r.angle += step * (0.75 + this.windStrength * 0.85);
        r.pulse = Math.max(0, r.pulse - step * 1.45);
      }

      // Update conduit energy pulses
      for (let i = this.pulses.length - 1; i >= 0; i--) {
        const pl = this.pulses[i];
        pl.t += pl.speed * this.windStrength * step;
        if (pl.t >= 1) {
          const c = this.conduits[pl.conduitIndex];
          if (c && c.to && typeof c.to.pulse === "number") {
            c.to.pulse = Math.max(c.to.pulse, 0.65);
          }
          if (pl.temporary) {
            this.pulses.splice(i, 1);
          } else {
            pl.t -= 1;
          }
        }
      }

      // Update flowing wind streaks
      for (let i = 0; i < this.windStreaks.length; i++) {
        const ws = this.windStreaks[i];
        ws.x += ws.speed * (0.65 + this.windStrength * 0.85) * step;
        if (ws.x - ws.len > this.width + 20) {
          ws.x = -ws.len - Math.random() * 140;
          ws.y = Math.random() * this.height;
        }
      }

      // Update steam / air puffs
      for (let i = this.steam.length - 1; i >= 0; i--) {
        const sp = this.steam[i];
        sp.age += step;
        if (sp.age >= sp.life) {
          this.steam.splice(i, 1);
          continue;
        }
        sp.x += (sp.vx + this.windStrength * 26) * step;
        sp.y += sp.vy * step;
        sp.r += sp.grow * step;
      }
    }

    _emitSteam(x, y, strength) {
      if (this.steam.length >= CFG.environment.steamPoolMax) return;
      this.steam.push({
        x: x,
        y: y,
        vx: (Math.random() - 0.3) * 18,
        vy: -20 - Math.random() * 24,
        r: (3.2 + Math.random() * 3) * this.scale,
        grow: 13 * this.scale,
        age: 0,
        life: 0.75 + Math.random() * 0.65,
        alpha: 0.16 * (strength || 1),
      });
    }

    _emitSparks(x, y, count, color) {
      for (let i = 0; i < count; i++) {
        if (this.interactionSparks.length >= 48) break;
        const a = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * 110;
        this.interactionSparks.push({
          x: x,
          y: y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: color || P.brassLight,
          size: (1.5 + Math.random() * 2) * this.scale,
          age: 0,
          life: 0.28 + Math.random() * 0.22,
        });
      }
    }

    showToast(text, color) {
      this.statusToast = {
        text: text,
        color: color || P.brassLight,
        timer: 2.1,
        duration: 2.1,
      };
    }

    hitTestInteractive(x, y) {
      // Priority 1: Cranks (generous grab radius around crank gear)
      for (let i = 0; i < this.cranks.length; i++) {
        const ck = this.cranks[i];
        const hitR = ck.gear.radius + 16 * this.scale;
        if (Math.hypot(x - ck.gear.x, y - ck.gear.y) <= hitR) {
          return {
            kind: "crank",
            index: i,
            x: ck.gear.x,
            y: ck.gear.y,
            radius: hitR,
            label: ck.id + " (" + ck.label + ")",
            hint: "DRAG / Q-E ROTATE • F ACTIVATE",
          };
        }
      }

      // Priority 2: Relay Stations
      for (let i = 0; i < this.relays.length; i++) {
        const r = this.relays[i];
        const hitR = r.radius + 12 * this.scale;
        if (Math.hypot(x - r.x, y - r.y) <= hitR) {
          return {
            kind: "relay",
            index: i,
            x: r.x,
            y: r.y,
            radius: hitR,
            label: "RELAY " + r.id,
            hint: "CLICK TO ACTIVATE",
          };
        }
      }

      // Priority 3: Brass Machines
      for (let i = 0; i < this.machines.length; i++) {
        const m = this.machines[i];
        if (x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h) {
          return {
            kind: "machine",
            index: i,
            x: m.x + m.w * 0.5,
            y: m.y + m.h * 0.5,
            radius: Math.max(m.w, m.h) * 0.56,
            label: m.label,
            hint: "CLICK TO ACTIVATE",
          };
        }
      }

      return null;
    }

    selectCrank(index) {
      if (index < 0 || index >= this.cranks.length) return;
      this.selectedCrankIndex = index;
      const ck = this.cranks[index];
      ck.activeFlash = 0.7;
      this.showToast(ck.id + " SELECTED • Q/E OR DRAG TO ROTATE • F TO ACTIVATE", P.brassLight);
    }

    cycleCrank() {
      if (!this.cranks.length) return;
      const next = (this.selectedCrankIndex + 1) % this.cranks.length;
      this.selectCrank(next);
    }

    _angleDiff(a, b) {
      let d = a - b;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    }

    _isCrankAligned(ck) {
      return Math.abs(this._angleDiff(ck.gear.angle, ck.targetAngle || 0)) <= (ck.tolerance || 0.42);
    }

    rotateSelectedCrank(deltaAngle) {
      const ck = this.cranks[this.selectedCrankIndex];
      if (!ck || deltaAngle === 0) return;
      ck.manualAngle = (ck.manualAngle || 0) + deltaAngle;
      ck.angularVelocity = clamp((ck.angularVelocity || 0) + deltaAngle * 4.5, -5.5, 5.5);
      ck.gear.angle += deltaAngle;
      ck.aligned = this._isCrankAligned(ck);
      ck.charge = clamp((ck.charge || 0) + Math.abs(deltaAngle) * 0.14, 0, 1);
      ck.activeFlash = Math.max(ck.activeFlash, 0.45);
      this.windBoost = Math.min(1.5, this.windBoost + Math.abs(deltaAngle) * 0.16);
      const kin = this._getCrankKinematics(ck);
      if (Math.random() < 0.35) {
        this._emitSparks(kin.pinX, kin.pinY, 2, ck.aligned ? "#39e59f" : P.brassLight);
      }
    }

    setCrankTargetAngle(index, worldAngle) {
      const ck = this.cranks[index];
      if (!ck) return;
      const baseAngle = ck.gear.phase + this.driveAngle * ck.gear.speedRatio;
      const prevAngle = ck.gear.angle;
      const delta = this._angleDiff(worldAngle, prevAngle);

      ck.manualAngle = worldAngle - baseAngle;
      ck.angularVelocity = clamp(delta * 10, -6.0, 6.0);
      ck.gear.angle = worldAngle;
      ck.aligned = this._isCrankAligned(ck);
      this.dragAngle = worldAngle;
      ck.charge = clamp((ck.charge || 0) + Math.abs(delta) * 0.16, 0, 1);
      ck.activeFlash = 0.65;
      this.windBoost = Math.min(1.5, this.windBoost + Math.abs(delta) * 0.18);

      const kin = this._getCrankKinematics(ck);
      if (Math.abs(delta) > 0.08) {
        this._emitSparks(kin.pinX, kin.pinY, 3, ck.aligned ? "#39e59f" : P.brassLight);
      }
    }

    activateSelectedCrank() {
      const ck = this.cranks[this.selectedCrankIndex];
      if (!ck) return null;
      const kin = this._getCrankKinematics(ck);
      const isAligned = this._isCrankAligned(ck);
      const onBeat = this.inBeatWindow;

      if (isAligned && onBeat) {
        // PERFECT SYNC: aligned AND inside the master beat window!
        this.syncStreak += 1;
        const bonus = 300 + (this.syncStreak - 1) * 50;
        const power = 1.0 + (ck.charge || 0) * 0.9;
        ck.charge = 0.15;
        ck.activeFlash = 1;
        ck.resultType = "success";
        ck.resultTimer = 1.1;
        ck.targetAngle =
          ((ck.targetAngle || 0) + Math.PI * 0.72 + (Math.random() - 0.5) * 0.6) % (Math.PI * 2);
        ck.aligned = this._isCrankAligned(ck);

        this.beatFlashType = "sync";
        this.beatFlashTimer = 0.65;

        this.triggerKineticSurge(ck.gear.x, ck.gear.y, power);
        this._emitSteam(kin.pistonX, kin.pistonY - 6 * this.scale, 1.5);
        this._emitSparks(ck.gear.x, ck.gear.y, 20, "#39e59f");

        if (this.level === 1) {
          this.levelSyncs += 1;
          const levelComplete = this.levelSyncs >= this.levelGoal;
          this.showToast(
            levelComplete
              ? "LEVEL 1 COMPLETE • RELAY R-01 SYNCHRONIZED!"
              : "SYNCED (" + this.levelSyncs + "/" + this.levelGoal + ") • +" + bonus,
            "#39e59f"
          );
          return {
            success: true,
            levelComplete: levelComplete,
            bonus: bonus,
            streak: this.syncStreak,
            x: ck.gear.x,
            y: ck.gear.y,
            power: power,
            label: ck.id,
          };
        } else {
          this.showToast(
            ck.id + " SYNCED • STREAK x" + this.syncStreak + " • +" + bonus,
            "#39e59f"
          );
        }
        return {
          success: true,
          bonus: bonus,
          streak: this.syncStreak,
          x: ck.gear.x,
          y: ck.gear.y,
          power: power,
          label: ck.id,
        };
      }

      // FAILURE: either misaligned or off-beat
      this.syncStreak = 0;
      this.beatFlashType = "miss";
      this.beatFlashTimer = 0.55;
      ck.charge = Math.max(0, (ck.charge || 0) - 0.15);
      ck.activeFlash = 0.85;
      ck.resultType = "fail";
      ck.resultTimer = 0.95;
      const reason = !isAligned && !onBeat
        ? "MISALIGNED & OFF-BEAT"
        : !isAligned
        ? "MISALIGNED"
        : "OFF-BEAT";
      this._emitSparks(ck.gear.x, ck.gear.y, 10, "#ff5a67");
      this.showToast(ck.id + " " + reason + " • SYNC AT CENTER GATE", "#ff5a67");
      return {
        success: false,
        reason: reason,
        x: ck.gear.x,
        y: ck.gear.y,
        power: 0,
        label: ck.id,
      };
    }

    activateTarget(target) {
      if (!target) return null;
      if (target.kind === "crank") {
        this.selectCrank(target.index);
        return this.activateSelectedCrank();
      }
      if (target.kind === "relay") {
        const r = this.relays[target.index];
        if (!r) return null;
        r.pulse = 1;
        this.triggerKineticSurge(r.x, r.y, 1.05);
        this._emitSparks(r.x, r.y, 12, P.orbOuter);
        this.showToast("RELAY " + r.id + " ACTIVATED • CONDUIT PULSE", P.orbOuter);
        return { x: r.x, y: r.y, power: 1.05, label: r.id };
      }
      if (target.kind === "machine") {
        const m = this.machines[target.index];
        if (!m) return null;
        m.glowLevel = 1;
        this.windBoost = Math.min(1.5, this.windBoost + 0.65);
        this._emitSteam(m.exhaustX, m.exhaustY - 4 * this.scale, 1.5);
        this._emitSparks(m.x + m.w * 0.5, m.y + m.h * 0.5, 10, P.brassLight);
        this.showToast(m.label + " OVERDRIVE • PRESSURE BOOST", P.brassLight);
        return { x: m.x + m.w * 0.5, y: m.y + m.h * 0.5, power: 0.9, label: m.label };
      }
      return null;
    }

    _getCrankKinematics(ck) {
      const g = ck.gear;
      const pinX = g.x + Math.cos(g.angle) * ck.crankRadius;
      const pinY = g.y + Math.sin(g.angle) * ck.crankRadius;

      let pistonX = g.x;
      let pistonY = g.y;
      if (ck.axis === "horizontal") {
        const dy = pinY - g.y;
        const reach = Math.sqrt(Math.max(1, ck.rodLength * ck.rodLength - dy * dy));
        pistonX = pinX + ck.dir * reach;
        pistonY = g.y;
      } else {
        const dx = pinX - g.x;
        const reach = Math.sqrt(Math.max(1, ck.rodLength * ck.rodLength - dx * dx));
        pistonX = g.x;
        pistonY = pinY + ck.dir * reach;
      }

      return {
        anchorX: g.x,
        anchorY: g.y,
        pinX: pinX,
        pinY: pinY,
        pistonX: pistonX,
        pistonY: pistonY,
      };
    }

    getWindKnots() {
      return this.windStrength * 11.4;
    }

    // Back layer rendered behind the central dial
    drawBackdrop(ctx) {
      this._drawSilhouetteGears(ctx);
      this._drawWindStreaks(ctx);
    }

    // Main wind-powered mechanical layer rendered around the chronograph dial
    drawStructures(ctx) {
      this._drawConduits(ctx);
      this._drawConveyors(ctx);
      this._drawGears(ctx);
      this._drawTurbines(ctx);
      this._drawMachines(ctx);
      this._drawCranks(ctx);
      this._drawRelays(ctx);
      this._drawPulses(ctx);
      this._drawSteam(ctx);
      this._drawInteractionFeedback(ctx);
    }

    _drawSilhouetteGears(ctx) {
      ctx.save();
      for (let i = 0; i < this.silhouetteGears.length; i++) {
        this._drawGear(ctx, this.silhouetteGears[i]);
      }
      ctx.restore();
    }

    _drawWindStreaks(ctx) {
      ctx.save();
      ctx.lineCap = "round";
      const boostAlpha = clamp(this.windStrength * 0.72, 0.5, 1.35);

      for (let i = 0; i < this.windStreaks.length; i++) {
        const ws = this.windStreaks[i];
        const grad = ctx.createLinearGradient(ws.x - ws.len, ws.y, ws.x, ws.y);
        const a = Math.min(0.28, ws.alpha * boostAlpha);
        grad.addColorStop(0, "rgba(176, 228, 224, 0)");
        grad.addColorStop(0.55, "rgba(176, 228, 224, " + a.toFixed(3) + ")");
        grad.addColorStop(1, "rgba(240, 203, 130, 0)");

        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        const segs = 10;
        for (let s = 0; s <= segs; s++) {
          const px = ws.x - ws.len + (ws.len * s) / segs;
          const py = ws.y + Math.sin(px * ws.freq + ws.phase + this.time * 1.4) * ws.amp;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawConduits(ctx) {
      const s = this.scale;
      ctx.save();
      ctx.lineCap = "round";

      for (let i = 0; i < this.conduits.length; i++) {
        const c = this.conduits[i];

        // Outer dark copper casing
        ctx.beginPath();
        ctx.moveTo(c.from.x, c.from.y);
        ctx.quadraticCurveTo(c.cp.x, c.cp.y, c.to.x, c.to.y);
        ctx.strokeStyle = "rgba(110, 63, 37, 0.7)";
        ctx.lineWidth = 6.5 * s;
        ctx.stroke();

        // Highlighted brass/copper pipe rim
        ctx.strokeStyle = "rgba(199, 125, 82, 0.45)";
        ctx.lineWidth = 3.6 * s;
        ctx.stroke();

        // Inner kinetic teal filament
        ctx.strokeStyle = "rgba(77, 224, 214, 0.24)";
        ctx.lineWidth = 1.4 * s;
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawPulses(ctx) {
      ctx.save();
      for (let i = 0; i < this.pulses.length; i++) {
        const pl = this.pulses[i];
        const c = this.conduits[pl.conduitIndex];
        if (!c) continue;
        const pt = quadPoint(c.from, c.cp, c.to, pl.t);

        const glow = ctx.createRadialGradient(pt.x, pt.y, 0.5, pt.x, pt.y, pl.radius * 3.2);
        glow.addColorStop(0, pl.color);
        glow.addColorStop(1, "rgba(77, 224, 214, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pl.radius * 3.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = P.text;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pl.radius * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawGears(ctx) {
      for (let i = 0; i < this.gears.length; i++) {
        this._drawGear(ctx, this.gears[i]);
      }
    }

    _drawGear(ctx, g) {
      const pitchR = g.radius;
      const addendum = g.module * 0.46;
      const dedendum = g.module * 0.52;
      const outerR = pitchR + addendum;
      const rootR = Math.max(g.hubRadius + 4, pitchR - dedendum);
      const step = (Math.PI * 2) / g.teeth;

      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);
      ctx.globalAlpha = g.alpha;

      // Build crisp trapezoidal gear tooth profile
      ctx.beginPath();
      for (let i = 0; i < g.teeth; i++) {
        const a0 = i * step;
        const t1 = a0 - step * 0.24;
        const t2 = a0 - step * 0.14;
        const t3 = a0 + step * 0.14;
        const t4 = a0 + step * 0.24;

        if (i === 0) ctx.moveTo(Math.cos(t1) * rootR, Math.sin(t1) * rootR);
        else ctx.lineTo(Math.cos(t1) * rootR, Math.sin(t1) * rootR);

        ctx.lineTo(Math.cos(t2) * outerR, Math.sin(t2) * outerR);
        ctx.lineTo(Math.cos(t3) * outerR, Math.sin(t3) * outerR);
        ctx.lineTo(Math.cos(t4) * rootR, Math.sin(t4) * rootR);
      }
      ctx.closePath();

      if (g.style === "silhouette") {
        ctx.fillStyle = "rgba(18, 26, 40, 0.72)";
        ctx.strokeStyle = "rgba(152, 164, 184, 0.22)";
        ctx.lineWidth = 1;
        ctx.fill();
        ctx.stroke();
      } else {
        const grad = ctx.createRadialGradient(-pitchR * 0.25, -pitchR * 0.25, rootR * 0.1, 0, 0, outerR);
        if (g.style === "copper") {
          grad.addColorStop(0, "#df9c73");
          grad.addColorStop(0.55, P.copper);
          grad.addColorStop(1, P.copperDark);
        } else if (g.style === "steel") {
          grad.addColorStop(0, P.steelLight);
          grad.addColorStop(0.55, P.steelMid);
          grad.addColorStop(1, P.steelDark);
        } else {
          grad.addColorStop(0, P.brassLight);
          grad.addColorStop(0.52, P.brassMid);
          grad.addColorStop(1, P.brassDark);
        }
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = "rgba(245, 241, 230, 0.25)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Recessed dark-enamel inner face
      const innerRim = rootR * 0.82;
      ctx.beginPath();
      ctx.arc(0, 0, innerRim, 0, Math.PI * 2);
      ctx.fillStyle = g.style === "silhouette" ? "rgba(9, 13, 20, 0.55)" : P.enamelRecess;
      ctx.fill();

      // Structural spokes
      const spokeW = Math.max(2.5, g.radius * 0.14);
      ctx.fillStyle =
        g.style === "silhouette"
          ? "rgba(28, 38, 56, 0.6)"
          : g.style === "steel"
          ? P.steelMid
          : g.style === "copper"
          ? P.copper
          : P.brassMid;

      for (let i = 0; i < g.spokes; i++) {
        ctx.save();
        ctx.rotate((i / g.spokes) * Math.PI * 2);
        ctx.fillRect(-spokeW / 2, 0, spokeW, innerRim);
        ctx.restore();
      }

      // Inner decorative ring
      ctx.beginPath();
      ctx.arc(0, 0, innerRim, 0, Math.PI * 2);
      ctx.strokeStyle = g.style === "silhouette" ? "rgba(152, 164, 184, 0.18)" : P.brassRim;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Center axle hub & rivet
      ctx.beginPath();
      ctx.arc(0, 0, g.hubRadius, 0, Math.PI * 2);
      ctx.fillStyle = g.style === "silhouette" ? "rgba(22, 30, 44, 0.8)" : P.brassDark;
      ctx.fill();
      ctx.strokeStyle = g.style === "silhouette" ? "rgba(152, 164, 184, 0.22)" : P.brassLight;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2.5, g.hubRadius * 0.42), 0, Math.PI * 2);
      ctx.fillStyle = g.style === "silhouette" ? "rgba(152, 164, 184, 0.2)" : P.steelLight;
      ctx.fill();

      ctx.restore();
    }

    _drawTurbines(ctx) {
      for (let i = 0; i < this.turbines.length; i++) {
        const tb = this.turbines[i];
        ctx.save();
        ctx.translate(tb.x, tb.y);

        // Outer intake shroud arc with brass brackets
        ctx.beginPath();
        ctx.arc(0, 0, tb.shroudRadius, 0, Math.PI * 2);
        ctx.strokeStyle = tb.primary ? "rgba(230, 184, 106, 0.34)" : "rgba(77, 224, 214, 0.28)";
        ctx.lineWidth = tb.primary ? 2.6 : 1.6;
        ctx.stroke();

        // Spinning slipstream swoosh ring inside shroud
        ctx.beginPath();
        ctx.arc(0, 0, tb.radius * 0.96, tb.angle * 1.4, tb.angle * 1.4 + Math.PI * 0.8);
        ctx.strokeStyle = "rgba(176, 228, 224, 0.22)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.rotate(tb.angle);
        for (let b = 0; b < tb.blades; b++) {
          ctx.save();
          ctx.rotate((b / tb.blades) * Math.PI * 2);

          // Brass spar arm
          ctx.strokeStyle = P.brassLight;
          ctx.lineWidth = tb.primary ? 2.2 : 1.6;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(tb.radius, 0);
          ctx.stroke();

          // Curved wind sail vane
          ctx.beginPath();
          ctx.moveTo(tb.radius * 0.24, 0);
          ctx.quadraticCurveTo(tb.radius * 0.62, -tb.radius * 0.24, tb.radius * 0.98, -tb.radius * 0.14);
          ctx.lineTo(tb.radius * 0.92, tb.radius * 0.08);
          ctx.quadraticCurveTo(tb.radius * 0.56, -tb.radius * 0.02, tb.radius * 0.24, 0);
          ctx.closePath();

          ctx.fillStyle = tb.primary
            ? "rgba(240, 203, 130, 0.26)"
            : "rgba(77, 224, 214, 0.22)";
          ctx.fill();
          ctx.strokeStyle = tb.primary
            ? "rgba(240, 203, 130, 0.62)"
            : "rgba(77, 224, 214, 0.52)";
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.restore();
        }

        // Hub cap
        ctx.beginPath();
        ctx.arc(0, 0, tb.radius * 0.16, 0, Math.PI * 2);
        ctx.fillStyle = P.brassDark;
        ctx.fill();
        ctx.strokeStyle = P.brassLight;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, tb.radius * 0.06, 0, Math.PI * 2);
        ctx.fillStyle = P.orbOuter;
        ctx.fill();

        ctx.restore();
      }
    }

    _drawMachines(ctx) {
      const s = this.scale;
      for (let i = 0; i < this.machines.length; i++) {
        const m = this.machines[i];
        ctx.save();

        // Exhaust stack behind body
        ctx.fillStyle = P.copperDark;
        ctx.strokeStyle = P.copper;
        ctx.lineWidth = 1.2;
        ctx.fillRect(m.exhaustX - 5 * s, m.y - 16 * s, 10 * s, 18 * s);
        ctx.strokeRect(m.exhaustX - 5 * s, m.y - 16 * s, 10 * s, 18 * s);
        // Flanged chimney lip
        ctx.fillStyle = P.brassMid;
        ctx.fillRect(m.exhaustX - 7.5 * s, m.y - 19 * s, 15 * s, 4.5 * s);

        // Main riveted brass housing
        const bodyGrad = ctx.createLinearGradient(m.x, m.y, m.x + m.w, m.y + m.h);
        bodyGrad.addColorStop(0, "rgba(38, 46, 62, 0.92)");
        bodyGrad.addColorStop(1, "rgba(14, 20, 30, 0.94)");
        ctx.fillStyle = bodyGrad;
        ctx.strokeStyle = P.brassMid;
        ctx.lineWidth = 2;
        this._roundedRect(ctx, m.x, m.y, m.w, m.h, 8 * s);
        ctx.fill();
        ctx.stroke();

        // Brass top & bottom trim plates
        ctx.fillStyle = "rgba(201, 149, 70, 0.34)";
        ctx.fillRect(m.x + 2, m.y + 2, m.w - 4, 8 * s);
        ctx.fillRect(m.x + 2, m.y + m.h - 10 * s, m.w - 4, 8 * s);

        // Corner rivets
        const rivOffsets = [
          [8 * s, 12 * s],
          [m.w - 8 * s, 12 * s],
          [8 * s, m.h - 12 * s],
          [m.w - 8 * s, m.h - 12 * s],
        ];
        ctx.fillStyle = P.brassLight;
        for (let r = 0; r < rivOffsets.length; r++) {
          ctx.beginPath();
          ctx.arc(m.x + rivOffsets[r][0], m.y + rivOffsets[r][1], 1.7 * s, 0, Math.PI * 2);
          ctx.fill();
        }

        // Live analog brass pressure gauge
        const gx = m.x + m.w * 0.32;
        const gy = m.y + m.h * 0.5;
        const gr = Math.min(m.w, m.h) * 0.25;

        ctx.beginPath();
        ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        ctx.fillStyle = "#0b111b";
        ctx.fill();
        ctx.strokeStyle = P.brassLight;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Gauge safe/high arcs
        ctx.beginPath();
        ctx.arc(gx, gy, gr * 0.72, Math.PI * 0.8, Math.PI * 1.9);
        ctx.strokeStyle = "rgba(77, 224, 214, 0.45)";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(gx, gy, gr * 0.72, Math.PI * 1.9, Math.PI * 2.2);
        ctx.strokeStyle = "rgba(255, 90, 103, 0.65)";
        ctx.lineWidth = 2;
        ctx.stroke();

        // Needle tracking live wind pressure
        const needleAngle = lerp(Math.PI * 0.8, Math.PI * 2.2, m.gaugeValue);
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + Math.cos(needleAngle) * gr * 0.78, gy + Math.sin(needleAngle) * gr * 0.78);
        ctx.strokeStyle = P.danger || "#ff5a67";
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(gx, gy, 2.2 * s, 0, Math.PI * 2);
        ctx.fillStyle = P.brassLight;
        ctx.fill();

        // Kinetic viewing coils / vents on right side of housing
        const vx = m.x + m.w * 0.64;
        const vy = m.y + m.h * 0.28;
        const vw = m.w * 0.24;
        const vh = m.h * 0.44;
        for (let k = 0; k < 3; k++) {
          const sy = vy + (vh / 3) * k + 1.5;
          const glowColor =
            m.kind === "dynamo"
              ? "rgba(77, 224, 214, " + (0.28 + m.glowLevel * 0.62).toFixed(3) + ")"
              : "rgba(240, 203, 130, " + (0.25 + m.gaugeValue * 0.55).toFixed(3) + ")";
          ctx.fillStyle = glowColor;
          ctx.fillRect(vx, sy, vw, Math.max(3, vh / 3 - 4.5));
        }

        // Micro stamped label plate
        ctx.font = "700 " + Math.max(7, Math.round(8.5 * s)) + "px 'Cascadia Code', Consolas, monospace";
        ctx.fillStyle = "rgba(240, 203, 130, 0.72)";
        ctx.textAlign = "center";
        ctx.fillText(m.label, m.x + m.w * 0.5, m.y + m.h - 3.5 * s);

        ctx.restore();
      }
    }

    _drawCranks(ctx) {
      const s = this.scale;
      for (let i = 0; i < this.cranks.length; i++) {
        const ck = this.cranks[i];
        const k = this._getCrankKinematics(ck);

        ctx.save();

        // Piston guide rail housing
        const railTravel = ck.crankRadius * 2 + ck.pistonW + 14 * s;
        if (ck.axis === "horizontal") {
          const railX = k.anchorX + ck.dir * ck.rodLength - railTravel * 0.5;
          const railY = k.anchorY - ck.pistonH * 0.72;
          ctx.fillStyle = "rgba(15, 22, 34, 0.85)";
          ctx.strokeStyle = "rgba(201, 149, 70, 0.55)";
          ctx.lineWidth = 1.6;
          this._roundedRect(ctx, railX, railY, railTravel, ck.pistonH * 1.44, 4 * s);
          ctx.fill();
          ctx.stroke();

          // Crosshead piston block
          ctx.fillStyle = P.steelMid;
          ctx.strokeStyle = P.brassLight;
          ctx.lineWidth = 1.4;
          this._roundedRect(
            ctx,
            k.pistonX - ck.pistonW * 0.5,
            k.pistonY - ck.pistonH * 0.5,
            ck.pistonW,
            ck.pistonH,
            3 * s
          );
          ctx.fill();
          ctx.stroke();
        } else {
          const railX = k.anchorX - ck.pistonW * 0.72;
          const railY = k.anchorY + ck.dir * ck.rodLength - railTravel * 0.5;
          ctx.fillStyle = "rgba(15, 22, 34, 0.85)";
          ctx.strokeStyle = "rgba(201, 149, 70, 0.55)";
          ctx.lineWidth = 1.6;
          this._roundedRect(ctx, railX, railY, ck.pistonW * 1.44, railTravel, 4 * s);
          ctx.fill();
          ctx.stroke();

          // Vertical piston block
          ctx.fillStyle = P.steelMid;
          ctx.strokeStyle = P.brassLight;
          ctx.lineWidth = 1.4;
          this._roundedRect(
            ctx,
            k.pistonX - ck.pistonW * 0.5,
            k.pistonY - ck.pistonH * 0.5,
            ck.pistonW,
            ck.pistonH,
            3 * s
          );
          ctx.fill();
          ctx.stroke();
        }

        // Crank arm from gear hub to crank pin
        ctx.strokeStyle = P.brassDark;
        ctx.lineWidth = 7 * s;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(k.anchorX, k.anchorY);
        ctx.lineTo(k.pinX, k.pinY);
        ctx.stroke();

        ctx.strokeStyle = P.brassLight;
        ctx.lineWidth = 2.6 * s;
        ctx.stroke();

        // Rigid connecting rod from crank pin to crosshead piston
        ctx.strokeStyle = P.steelDark;
        ctx.lineWidth = 6.2 * s;
        ctx.beginPath();
        ctx.moveTo(k.pinX, k.pinY);
        ctx.lineTo(k.pistonX, k.pistonY);
        ctx.stroke();

        ctx.strokeStyle = P.steelLight;
        ctx.lineWidth = 2.4 * s;
        ctx.stroke();

        // Riveted brass pins
        const pins = [
          [k.anchorX, k.anchorY, 3.6 * s],
          [k.pinX, k.pinY, 4.2 * s],
          [k.pistonX, k.pistonY, 3.4 * s],
        ];
        for (let p = 0; p < pins.length; p++) {
          ctx.beginPath();
          ctx.arc(pins[p][0], pins[p][1], pins[p][2], 0, Math.PI * 2);
          ctx.fillStyle = P.brassLight;
          ctx.fill();
          ctx.strokeStyle = P.brassDark;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        ctx.restore();
      }
    }

    _drawConveyors(ctx) {
      const s = this.scale;
      for (let i = 0; i < this.conveyors.length; i++) {
        const cv = this.conveyors[i];
        const angle = Math.atan2(cv.y2 - cv.y1, cv.x2 - cv.x1);
        const halfT = cv.thickness * 0.5;

        ctx.save();
        ctx.translate(cv.x1, cv.y1);
        ctx.rotate(angle);

        // Dark rubber belt body
        ctx.fillStyle = P.beltRubber;
        ctx.strokeStyle = "rgba(201, 149, 70, 0.42)";
        ctx.lineWidth = 1.6;
        this._roundedRect(ctx, -halfT, -halfT, cv.length + cv.thickness, cv.thickness, halfT);
        ctx.fill();
        ctx.stroke();

        // Moving articulated slats clipped inside belt
        ctx.save();
        this._roundedRect(ctx, 0, -halfT + 2.5, cv.length, cv.thickness - 5, 2);
        ctx.clip();
        ctx.strokeStyle = P.beltSlat;
        ctx.lineWidth = 2.4 * s;
        const slatGap = 18 * s;
        const shift = ((cv.offset % slatGap) + slatGap) % slatGap;
        for (let x = -slatGap + shift; x < cv.length + slatGap; x += slatGap) {
          ctx.beginPath();
          ctx.moveTo(x, -halfT + 2);
          ctx.lineTo(x + 4 * cv.direction * s, halfT - 2);
          ctx.stroke();
        }
        ctx.restore();

        // Top/bottom brass guide rails with directional chevron hints
        ctx.strokeStyle = "rgba(201, 149, 70, 0.35)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, -halfT - 2);
        ctx.lineTo(cv.length, -halfT - 2);
        ctx.moveTo(0, halfT + 2);
        ctx.lineTo(cv.length, halfT + 2);
        ctx.stroke();

        // Cargo canisters riding the belt
        for (let j = 0; j < cv.items.length; j++) {
          const item = cv.items[j];
          const ix = item.t * cv.length;
          const iy = -halfT - 5 * s;
          const cw = 13 * s;
          const ch = 10 * s;

          ctx.fillStyle = P.brassDark;
          ctx.strokeStyle = P.brassLight;
          ctx.lineWidth = 1.1;
          this._roundedRect(ctx, ix - cw * 0.5, iy - ch * 0.5, cw, ch, 2.5 * s);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = item.kind === "gold" ? P.brassLight : P.orbOuter;
          ctx.fillRect(ix - cw * 0.25, iy - ch * 0.22, cw * 0.5, ch * 0.44);
        }

        // End rollers (rotating brass hubs)
        const ends = [0, cv.length];
        for (let e = 0; e < ends.length; e++) {
          ctx.save();
          ctx.translate(ends[e], 0);
          ctx.rotate(this.driveAngle * 1.45 * cv.direction);

          ctx.beginPath();
          ctx.arc(0, 0, halfT * 0.72, 0, Math.PI * 2);
          ctx.fillStyle = P.brassMid;
          ctx.fill();
          ctx.strokeStyle = P.brassLight;
          ctx.lineWidth = 1.2;
          ctx.stroke();

          ctx.strokeStyle = P.brassDark;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-halfT * 0.55, 0);
          ctx.lineTo(halfT * 0.55, 0);
          ctx.moveTo(0, -halfT * 0.55);
          ctx.lineTo(0, halfT * 0.55);
          ctx.stroke();

          ctx.restore();
        }

        ctx.restore();
      }
    }

    _drawRelays(ctx) {
      const s = this.scale;
      for (let i = 0; i < this.relays.length; i++) {
        const r = this.relays[i];
        ctx.save();
        ctx.translate(r.x, r.y);

        // Energy surge halo when receiving canisters or gameplay surge
        if (r.pulse > 0.02) {
          const haloR = r.radius * (1.8 + (1 - r.pulse) * 1.1);
          const halo = ctx.createRadialGradient(0, 0, r.radius * 0.3, 0, 0, haloR);
          halo.addColorStop(0, "rgba(77, 224, 214, " + (r.pulse * 0.48).toFixed(3) + ")");
          halo.addColorStop(1, "rgba(77, 224, 214, 0)");
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(0, 0, haloR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Octagonal heavy brass plinth
        ctx.beginPath();
        const sides = 8;
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * Math.PI * 2 + Math.PI / 8;
          const px = Math.cos(a) * r.radius;
          const py = Math.sin(a) * r.radius;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();

        ctx.fillStyle = "#141d2b";
        ctx.fill();
        ctx.strokeStyle = r.pulse > 0.2 ? P.orbOuter : P.brassMid;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Inner copper coil ring
        ctx.beginPath();
        ctx.arc(0, 0, r.radius * 0.68, 0, Math.PI * 2);
        ctx.strokeStyle = P.copper;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Rotating miniature comm / flywheel vane
        ctx.save();
        ctx.rotate(r.angle);
        ctx.strokeStyle = P.brassLight;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-r.radius * 0.52, 0);
        ctx.lineTo(r.radius * 0.52, 0);
        ctx.moveTo(0, -r.radius * 0.52);
        ctx.lineTo(0, r.radius * 0.52);
        ctx.stroke();
        ctx.restore();

        // Glowing core jewel
        ctx.beginPath();
        ctx.arc(0, 0, r.radius * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = r.pulse > 0.25 ? "#e9fffd" : P.orbOuter;
        ctx.globalAlpha = 0.65 + r.pulse * 0.35;
        ctx.fill();
        ctx.globalAlpha = 1;

        // Small stamped station code
        ctx.font = "700 " + Math.max(7, Math.round(8.5 * s)) + "px 'Cascadia Code', Consolas, monospace";
        ctx.fillStyle = "rgba(240, 203, 130, 0.7)";
        ctx.textAlign = "center";
        ctx.fillText(r.id, 0, r.radius + 11 * s);

        ctx.restore();
      }
    }

    _drawSteam(ctx) {
      ctx.save();
      for (let i = 0; i < this.steam.length; i++) {
        const sp = this.steam[i];
        const life = 1 - sp.age / sp.life;
        ctx.fillStyle = "rgba(196, 224, 228, " + (sp.alpha * life).toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawInteractionFeedback(ctx) {
      const s = this.scale;

      // 0. Target alignment notches + success/failure rings on ALL cranks
      for (let i = 0; i < this.cranks.length; i++) {
        const ck = this.cranks[i];
        const r = ck.gear.radius + 11 * s;
        const tAngle = ck.targetAngle || 0;
        const tol = ck.tolerance || 0.42;

        ctx.save();
        ctx.translate(ck.gear.x, ck.gear.y);

        // Target alignment zone arc
        ctx.beginPath();
        ctx.arc(0, 0, r, tAngle - tol, tAngle + tol);
        ctx.strokeStyle = ck.aligned ? "#39e59f" : "rgba(230, 184, 106, 0.72)";
        ctx.lineWidth = ck.aligned ? 5 * s : 3.5 * s;
        ctx.lineCap = "round";
        ctx.stroke();

        // Target notch diamond marker
        const nx = Math.cos(tAngle) * (r + 5 * s);
        const ny = Math.sin(tAngle) * (r + 5 * s);
        ctx.fillStyle = ck.aligned ? "#39e59f" : P.brassLight;
        ctx.beginPath();
        ctx.arc(nx, ny, (ck.aligned ? 4.2 : 3.2) * s, 0, Math.PI * 2);
        ctx.fill();

        // Success / Failure confirmation flash ring
        if (ck.resultTimer > 0 && ck.resultType) {
          const isOk = ck.resultType === "success";
          const ratio = ck.resultTimer / (isOk ? 1.1 : 0.95);
          ctx.beginPath();
          ctx.arc(0, 0, r + (1 - ratio) * 26 * s, 0, Math.PI * 2);
          ctx.strokeStyle = isOk
            ? "rgba(57, 229, 159, " + ratio.toFixed(3) + ")"
            : "rgba(255, 90, 103, " + ratio.toFixed(3) + ")";
          ctx.lineWidth = 4;
          ctx.stroke();

          ctx.font = "800 " + Math.max(12, Math.round(16 * s)) + "px 'Cascadia Code', Consolas, monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = isOk ? "#39e59f" : "#ff5a67";
          ctx.fillText(isOk ? "✓" : "✕", 0, -r - 16 * s);
        }

        ctx.restore();
      }

      // 1. Selected crank reticle & curved charge meter
      const sel = this.cranks[this.selectedCrankIndex];
      if (sel) {
        const r = sel.gear.radius + 13 * s;
        ctx.save();
        ctx.translate(sel.gear.x, sel.gear.y);

        // Rotating dashed selection ring
        ctx.save();
        ctx.rotate(this.time * 0.55);
        ctx.setLineDash([8 * s, 6 * s]);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.strokeStyle =
          sel.activeFlash > 0.25
            ? "rgba(77, 224, 214, 0.85)"
            : "rgba(240, 203, 130, 0.68)";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Charge arc (0-100%)
        const charge = clamp(sel.charge || 0, 0, 1);
        ctx.beginPath();
        ctx.arc(0, 0, r + 5 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * charge);
        ctx.strokeStyle = charge >= 0.99 ? P.orbOuter : P.brassLight;
        ctx.lineWidth = 3;
        ctx.stroke();

        // Compact badge
        const badgeY = r + 17 * s;
        ctx.font = "700 " + Math.max(8, Math.round(9.5 * s)) + "px 'Cascadia Code', Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = sel.aligned ? "#39e59f" : P.brassLight;
        ctx.fillText(
          sel.aligned ? sel.id + " READY [F]" : sel.id + " " + Math.round(charge * 100) + "%",
          0,
          badgeY
        );

        // Active mouse drag handle line
        if (this.draggingCrankIndex === this.selectedCrankIndex) {
          const hx = Math.cos(this.dragAngle) * (r + 12 * s);
          const hy = Math.sin(this.dragAngle) * (r + 12 * s);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(hx, hy);
          ctx.strokeStyle = "rgba(77, 224, 214, 0.85)";
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(hx, hy, 5 * s, 0, Math.PI * 2);
          ctx.fillStyle = P.orbOuter;
          ctx.fill();
        }

        ctx.restore();
      }

      // 2. Hovered mechanism highlight + action tooltip
      if (this.hoveredTarget) {
        const ht = this.hoveredTarget;
        ctx.save();
        ctx.beginPath();
        ctx.arc(ht.x, ht.y, ht.radius + 3 * s, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(77, 224, 214, 0.72)";
        ctx.lineWidth = 1.8;
        ctx.stroke();

        const tipW = 166 * s;
        const tipH = 30 * s;
        const tipX = clamp(ht.x - tipW * 0.5, 10, this.width - tipW - 10);
        const tipY = ht.y - ht.radius - tipH - 12 * s < 54
          ? ht.y + ht.radius + 14 * s
          : ht.y - ht.radius - tipH - 12 * s;

        ctx.fillStyle = "rgba(9, 13, 20, 0.88)";
        ctx.strokeStyle = "rgba(77, 224, 214, 0.5)";
        ctx.lineWidth = 1;
        this._roundedRect(ctx, tipX, tipY, tipW, tipH, 6 * s);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.font = "700 " + Math.max(8, Math.round(9 * s)) + "px 'Cascadia Code', Consolas, monospace";
        ctx.fillStyle = P.orbOuter;
        ctx.fillText(ht.label, tipX + tipW * 0.5, tipY + 12 * s);
        ctx.font = "600 " + Math.max(7, Math.round(8 * s)) + "px 'Cascadia Code', Consolas, monospace";
        ctx.fillStyle = P.textMuted;
        ctx.fillText(ht.hint, tipX + tipW * 0.5, tipY + 23 * s);
        ctx.restore();
      }

      // 3. Torque / activation sparks
      ctx.save();
      for (let i = 0; i < this.interactionSparks.length; i++) {
        const sp = this.interactionSparks[i];
        const a = Math.max(0, 1 - sp.age / sp.life);
        ctx.globalAlpha = a;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      // 4. Interaction status toast
      if (this.statusToast) {
        const st = this.statusToast;
        const alpha = clamp(st.timer / 0.55, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = "700 " + Math.max(9, Math.round(10.5 * s)) + "px 'Cascadia Code', Consolas, monospace";
        const tw = Math.min(this.width - 24, ctx.measureText(st.text).width + 26);
        const th = 26;
        const tx = (this.width - tw) * 0.5;
        const ty = 64;

        ctx.fillStyle = "rgba(9, 13, 20, 0.85)";
        ctx.strokeStyle = st.color;
        ctx.lineWidth = 1;
        this._roundedRect(ctx, tx, ty, tw, th, 999);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = st.color;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(st.text, this.width * 0.5, ty + th * 0.5 + 0.5);
        ctx.restore();
      }

      // 5. Master Beat Synchronization bar (bottom-center above hint strip)
      this._drawMasterBeatBar(ctx);

      // 6. Level 1 guide banner / Level 2 compact status pill
      if (this.level === 1 && !this.statusToast) {
        this._drawLevel1Guide(ctx);
      } else if (this.level >= 2 && !this.statusToast) {
        this._drawLevel2Banner(ctx);
      }
    }

    _drawLevel2Banner(ctx) {
      const s = this.scale;
      const text =
        "LEVEL " + this.level + "  •  DUAL CRANKS & CONVEYORS  •  " + this.beatBpm + " BPM";
      ctx.save();
      ctx.font = "700 " + Math.max(8, Math.round(9.5 * s)) + "px 'Cascadia Code', Consolas, monospace";
      const tw = Math.min(this.width - 28, ctx.measureText(text).width + 24);
      const th = 22;
      const tx = (this.width - tw) * 0.5;
      const ty = 62;

      ctx.fillStyle = "rgba(9, 13, 20, 0.78)";
      ctx.strokeStyle = "rgba(77, 224, 214, 0.42)";
      ctx.lineWidth = 1;
      this._roundedRect(ctx, tx, ty, tw, th, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = P.orbOuter;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, this.width * 0.5, ty + th * 0.5 + 0.5);
      ctx.restore();
    }

    _drawLevel1Guide(ctx) {
      const s = this.scale;
      const ck = this.cranks[0];
      if (!ck) return;

      let stepText = "LEVEL 1 (" + this.levelSyncs + "/" + this.levelGoal + ")  •  ";
      let color = P.brassLight;

      if (!ck.aligned) {
        stepText += "STEP 1: ROTATE CRANK-A (Q/E OR DRAG) TO AMBER NOTCH";
        color = P.brassLight;
      } else if (!this.inBeatWindow) {
        stepText += "STEP 2: WAIT FOR DIAMOND TO REACH CENTER GATE";
        color = P.orbOuter;
      } else {
        stepText += "STEP 3: PRESS [F] NOW TO SYNC RELAY R-01!";
        color = "#39e59f";
      }

      ctx.save();
      ctx.font = "700 " + Math.max(9, Math.round(10 * s)) + "px 'Cascadia Code', Consolas, monospace";
      const tw = Math.min(this.width - 28, ctx.measureText(stepText).width + 28);
      const th = 26;
      const tx = (this.width - tw) * 0.5;
      const ty = 64;

      ctx.fillStyle = "rgba(9, 13, 20, 0.84)";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      this._roundedRect(ctx, tx, ty, tw, th, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(stepText, this.width * 0.5, ty + th * 0.5 + 0.5);

      // Compact Level 1 progress bar + successful activation counter directly beneath banner
      const pbW = 190 * s;
      const pbH = 8 * s;
      const pbX = (this.width - pbW) * 0.5;
      const pbY = ty + th + 8 * s;
      const progress = clamp(this.levelSyncs / Math.max(1, this.levelGoal), 0, 1);

      ctx.fillStyle = "rgba(9, 13, 20, 0.8)";
      ctx.strokeStyle = "rgba(230, 184, 106, 0.45)";
      ctx.lineWidth = 1;
      this._roundedRect(ctx, pbX, pbY, pbW, pbH, 999);
      ctx.fill();
      ctx.stroke();

      if (progress > 0) {
        ctx.fillStyle = "#39e59f";
        this._roundedRect(ctx, pbX + 1, pbY + 1, (pbW - 2) * progress, pbH - 2, 999);
        ctx.fill();
      }

      ctx.font = "700 " + Math.max(8, Math.round(9 * s)) + "px 'Cascadia Code', Consolas, monospace";
      ctx.fillStyle = "#39e59f";
      ctx.fillText(
        "SUCCESSFUL ACTIVATIONS: " + this.levelSyncs + " / " + this.levelGoal,
        this.width * 0.5,
        pbY + pbH + 10 * s
      );
      ctx.restore();
    }

    _drawMasterBeatBar(ctx) {
      const s = this.scale;
      const barW = Math.min(this.width - 60, 290 * s);
      const barH = 14 * s;
      const bx = (this.width - barW) * 0.5;
      const by = this.height - 54 * s;

      ctx.save();

      // Track backing
      ctx.fillStyle = "rgba(9, 13, 20, 0.82)";
      ctx.strokeStyle =
        this.beatFlashType === "sync"
          ? "#39e59f"
          : this.beatFlashType === "miss"
          ? "#ff5a67"
          : "rgba(230, 184, 106, 0.42)";
      ctx.lineWidth = this.beatFlashTimer > 0 ? 2 : 1.2;
      this._roundedRect(ctx, bx, by, barW, barH, barH * 0.5);
      ctx.fill();
      ctx.stroke();

      // Center SYNC timing window
      const winW = barW * this.beatWindow * 2;
      const winX = bx + (barW - winW) * 0.5;
      ctx.fillStyle = this.inBeatWindow
        ? "rgba(57, 229, 159, 0.36)"
        : "rgba(230, 184, 106, 0.2)";
      this._roundedRect(ctx, winX, by + 2, winW, barH - 4, 4);
      ctx.fill();

      // Exact center beat tick line
      const midX = bx + barW * 0.5;
      ctx.strokeStyle = this.inBeatWindow ? "#39e59f" : P.brassLight;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(midX, by - 3);
      ctx.lineTo(midX, by + barH + 3);
      ctx.stroke();

      // Moving timing indicator diamond
      const ix = bx + this.beatPhase * barW;
      const iy = by + barH * 0.5;
      const dr = (this.inBeatWindow ? 7 : 5.5) * s;
      ctx.fillStyle = this.inBeatWindow ? "#39e59f" : P.orbOuter;
      ctx.beginPath();
      ctx.moveTo(ix, iy - dr);
      ctx.lineTo(ix + dr * 0.75, iy);
      ctx.lineTo(ix, iy + dr);
      ctx.lineTo(ix - dr * 0.75, iy);
      ctx.closePath();
      ctx.fill();

      // Compact label above bar
      ctx.font = "700 " + Math.max(8, Math.round(9 * s)) + "px 'Cascadia Code', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = this.inBeatWindow ? "#39e59f" : P.brassLight;
      const labelText = this.syncStreak > 0
        ? "MASTER BEAT • STREAK x" + this.syncStreak
        : this.inBeatWindow
        ? "MASTER BEAT • SYNC NOW [F]"
        : "MASTER BEAT";
      ctx.fillText(labelText, midX, by - 7 * s);

      ctx.restore();
    }

    _roundedRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, y, w, h, r);
      } else {
        ctx.rect(x, y, w, h);
      }
    }
  }

  KC.MechanicalEnvironment = MechanicalEnvironment;
})(window);
