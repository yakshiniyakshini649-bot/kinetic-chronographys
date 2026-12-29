(function (global) {
  "use strict";

  const KC = (global.KC = global.KC || {});

  KC.CONFIG = {
    storageKey: "kinetic_chronography_best_v1",

    loop: {
      maxDelta: 0.05, // clamp dt to 50ms to keep simulation stable
      fixedStep: 1 / 60,
    },

    palette: {
      bgDeep: "#090d14",
      bgDial: "#101723",
      bgDialEdge: "#0b1019",
      ringMajor: "rgba(230, 184, 106, 0.22)",
      ringMinor: "rgba(152, 164, 184, 0.14)",
      tickGold: "rgba(230, 184, 106, 0.55)",
      tickDim: "rgba(152, 164, 184, 0.22)",
      handSweep: "rgba(230, 184, 106, 0.28)",
      handSub: "rgba(77, 224, 214, 0.22)",
      playerCore: "#f5f1e6",
      playerGlow: "#4de0d6",
      playerRing: "#e6b86a",
      orbCore: "#e9fffd",
      orbOuter: "#4de0d6",
      orbGold: "#e6b86a",
      hazardCore: "#ff8c95",
      hazardOuter: "#ff4757",
      hazardTelegraph: "rgba(255, 90, 103, 0.45)",
      text: "#f5f1e6",
      textMuted: "#98a4b8",
    },

    player: {
      radius: 14,
      accel: 2150,
      friction: 7.5,
      maxSpeed: 330,
      dashSpeed: 760,
      dashDuration: 0.17,
      dashCooldown: 1.15,
      invulnOnHit: 1.35,
      maxIntegrity: 3,
      trailLength: 16,
      margin: 26,
    },

    orb: {
      radius: 10,
      magnetRadius: 115,
      magnetForce: 420,
      lifetime: 11.5,
      baseScore: 100,
      comboWindow: 3.4,
      maxCombo: 8,
      maxCount: 6,
      spawnInterval: 1.45,
      goldChance: 0.22,
    },

    hazard: {
      minRadius: 10,
      maxRadius: 17,
      telegraphDuration: 0.85,
      baseSpeed: 120,
      speedScalePerMin: 75,
      spawnIntervalStart: 1.85,
      spawnIntervalMin: 0.62,
      maxCount: 16,
    },

    ambient: {
      moteCount: 42,
    },
  };
})(window);
