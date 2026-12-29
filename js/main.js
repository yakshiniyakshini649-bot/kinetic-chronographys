(function (global) {
  "use strict";

  const KC = (global.KC = global.KC || {});

  function bootstrap() {
    const canvas = document.getElementById("game-canvas");
    if (!canvas) {
      throw new Error("Kinetic Chronography: #game-canvas element not found.");
    }

    const ui = {
      hud: document.getElementById("hud"),
      hudScore: document.getElementById("hud-score"),
      hudBest: document.getElementById("hud-best"),
      hudCombo: document.getElementById("hud-combo"),
      hudTime: document.getElementById("hud-time"),
      hudIntegrity: document.getElementById("hud-integrity"),
      btnMute: document.getElementById("btn-mute"),
      muteLabel: document.getElementById("mute-label"),
      btnPause: document.getElementById("btn-pause"),

      overlayMenu: document.getElementById("overlay-menu"),
      overlayPause: document.getElementById("overlay-pause"),
      overlayVictory: document.getElementById("overlay-victory"),
      overlayGameOver: document.getElementById("overlay-gameover"),
      bottomHint: document.getElementById("bottom-hint"),

      btnStart: document.getElementById("btn-start"),
      btnResume: document.getElementById("btn-resume"),
      btnPauseRestart: document.getElementById("btn-pause-restart"),
      btnNextLevel: document.getElementById("btn-next-level"),
      btnRetryLevel: document.getElementById("btn-retry-level"),
      btnRestart: document.getElementById("btn-restart"),
      btnMenu: document.getElementById("btn-menu"),

      victorySyncs: document.getElementById("victory-syncs"),
      victoryScore: document.getElementById("victory-score"),
      victoryTime: document.getElementById("victory-time"),
      victoryBest: document.getElementById("victory-best"),

      finalScore: document.getElementById("final-score"),
      finalBest: document.getElementById("final-best"),
      finalTime: document.getElementById("final-time"),
      finalCombo: document.getElementById("final-combo"),
    };

    const game = new KC.KineticGame(canvas, ui);
    game.start();

    global.KC.instance = game;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
  } else {
    bootstrap();
  }
})(window);
