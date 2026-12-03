(() => {
  "use strict";

  const LOGICAL_WIDTH = 960;
  const LOGICAL_HEIGHT = 540;
  const SHADOW_DELAY_MS = 3000;
  const CRACK_DURATION = 1.05;   // seconds before cleavage plane shatters
  const REFORM_DURATION = 5.0;   // seconds before shattered plane reforms

  const BANDS = {
    red: {
      key: "1",
      name: "RED",
      color: "#ff3b5c",
      glow: "rgba(255, 59, 92, 0.7)",
      dim: "rgba(255, 59, 92, 0.22)",
      wavelength: "656 nm"
    },
    green: {
      key: "2",
      name: "GREEN",
      color: "#2ee58a",
      glow: "rgba(46, 229, 138, 0.7)",
      dim: "rgba(46, 229, 138, 0.22)",
      wavelength: "518 nm"
    },
    blue: {
      key: "3",
      name: "BLUE",
      color: "#38bdf8",
      glow: "rgba(56, 189, 248, 0.7)",
      dim: "rgba(56, 189, 248, 0.22)",
      wavelength: "434 nm"
    }
  };
  const BAND_ORDER = ["red", "green", "blue"];

  // DOM Elements
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const hudEl = document.getElementById("hud");
  const hudLevelEl = document.getElementById("hud-level");
  const hudHealthEl = document.getElementById("hud-health");
  const hudObjectiveEl = document.getElementById("hud-objective");
  const hudShadowEl = document.getElementById("hud-shadow");
  const bandButtons = Array.from(document.querySelectorAll(".band-btn"));

  const overlays = {
    MENU: document.getElementById("overlay-menu"),
    PAUSED: document.getElementById("overlay-pause"),
    LEVEL_COMPLETE: document.getElementById("overlay-level-complete"),
    GAME_OVER: document.getElementById("overlay-gameover"),
    VICTORY: document.getElementById("overlay-victory")
  };

  const completeStatsEl = document.getElementById("complete-stats");
  const victoryStatsEl = document.getElementById("victory-stats");
  const gameoverReasonEl = document.getElementById("gameover-reason");
  const muteBtn = document.getElementById("btn-mute");

  // Procedural Web Audio Synthesizer (zero external assets)
  const audio = {
    ctx: null,
    muted: false,
    ensure() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    },
    tone(freq, duration, type = "sine", volume = 0.08, slideTo = null) {
      const c = this.ensure();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
      }
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    },
    playBandSwitch(band) {
      const freqMap = { red: 330, green: 440, blue: 554 };
      this.tone(freqMap[band] || 440, 0.09, "triangle", 0.06);
    },
    playSpectroscope(band) {
      const base = band === "red" ? 290 : band === "green" ? 390 : 490;
      this.tone(base, 0.22, "sine", 0.08, base * 1.35);
      this.tone(base * 1.5, 0.18, "triangle", 0.04, base * 2);
    },
    playLockActivate() {
      this.tone(523.25, 0.16, "triangle", 0.09);
      setTimeout(() => this.tone(659.25, 0.2, "triangle", 0.09), 70);
      setTimeout(() => this.tone(783.99, 0.28, "sine", 0.09), 140);
    },
    playMismatch() {
      this.tone(180, 0.15, "sawtooth", 0.05, 130);
    },
    playCrack() {
      this.tone(240, 0.08, "square", 0.04, 160);
    },
    playShatter() {
      this.tone(170, 0.26, "sawtooth", 0.08, 55);
      this.tone(420, 0.12, "triangle", 0.05, 120);
    },
    playPortalOpen() {
      this.tone(440, 0.35, "sine", 0.09, 880);
      setTimeout(() => this.tone(660, 0.35, "triangle", 0.07, 990), 90);
    },
    playGameOver() {
      this.tone(220, 0.35, "sawtooth", 0.09, 75);
      setTimeout(() => this.tone(140, 0.45, "sine", 0.09, 50), 140);
    },
    playVictory() {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.28, "triangle", 0.08), i * 95);
      });
    }
  };

  // Level Definitions
  function createLevelData(levelIndex) {
    if (levelIndex === 0) {
      return {
        id: 1,
        name: "The Calm Quarry",
        subtitle: "Guided Calibration Chamber",
        hasAbyss: false,
        playerStart: { x: 135, y: 270 },
        solidRects: [
          { x: 32, y: 32, w: 896, h: 476 }
        ],
        obstacles: [
          { x: 300, y: 210, w: 72, h: 120, crystalColor: "#a855f7" },
          { x: 615, y: 68, w: 68, h: 68, crystalColor: "#22d3ee" },
          { x: 615, y: 404, w: 68, h: 68, crystalColor: "#a855f7" }
        ],
        cleavagePlanes: [],
        locks: [
          { id: "L1-A", x: 525, y: 270, radius: 26, band: "blue", activated: false, pulse: 0, mismatchFlash: 0 }
        ],
        exit: { x: 830, y: 270, radius: 30, unlocked: false, openAnim: 0 },
        crystals: [
          { x: 92, y: 82, size: 22, color: "#a855f7" },
          { x: 165, y: 460, size: 26, color: "#22d3ee" },
          { x: 465, y: 84, size: 20, color: "#a855f7" },
          { x: 470, y: 458, size: 24, color: "#22d3ee" },
          { x: 865, y: 92, size: 25, color: "#a855f7" },
          { x: 865, y: 448, size: 22, color: "#22d3ee" }
        ]
      };
    }

    // Level 2: The Fractured Quarry
    return {
      id: 2,
      name: "The Fractured Quarry",
      subtitle: "Cleavage Chasm & Multi-Node Array",
      hasAbyss: true,
      playerStart: { x: 120, y: 270 },
      solidRects: [
        { x: 40, y: 120, w: 180, h: 300 },   // West Spawn Island
        { x: 310, y: 58, w: 230, h: 132 },   // North Island (Red Lock)
        { x: 310, y: 350, w: 230, h: 132 },  // South Island (Green Lock)
        { x: 630, y: 100, w: 160, h: 340 },  // East Island (Blue Lock)
        { x: 860, y: 185, w: 80, h: 170 }    // Exit Sanctuary
      ],
      obstacles: [
        { x: 688, y: 220, w: 40, h: 100, crystalColor: "#a855f7" }
      ],
      cleavagePlanes: [
        // West -> North bridge
        { x: 220, y: 125, w: 45, h: 62 },
        { x: 265, y: 125, w: 45, h: 62 },
        // West -> South bridge
        { x: 220, y: 353, w: 45, h: 62 },
        { x: 265, y: 353, w: 45, h: 62 },
        // West -> Center bridge
        { x: 220, y: 235, w: 54, h: 70 },
        { x: 274, y: 235, w: 54, h: 70 },
        { x: 328, y: 235, w: 52, h: 70 },
        // Central Vertical Cleavage Crossroads (North <-> South)
        { x: 380, y: 190, w: 45, h: 80 },
        { x: 425, y: 190, w: 45, h: 80 },
        { x: 380, y: 270, w: 45, h: 80 },
        { x: 425, y: 270, w: 45, h: 80 },
        // North -> East bridge
        { x: 540, y: 125, w: 45, h: 62 },
        { x: 585, y: 125, w: 45, h: 62 },
        // South -> East bridge
        { x: 540, y: 353, w: 45, h: 62 },
        { x: 585, y: 353, w: 45, h: 62 },
        // East -> Exit Sanctuary bridge
        { x: 790, y: 235, w: 35, h: 70 },
        { x: 825, y: 235, w: 35, h: 70 }
      ].map((p, idx) => ({
        ...p,
        id: idx,
        state: "INTACT", // INTACT | CRACKING | SHATTERED
        timer: 0,
        reformProgress: 0,
        seed: (idx * 37) % 100
      })),
      locks: [
        { id: "L2-R", x: 425, y: 118, radius: 24, band: "red", activated: false, pulse: 0, mismatchFlash: 0 },
        { id: "L2-G", x: 425, y: 422, radius: 24, band: "green", activated: false, pulse: 0, mismatchFlash: 0 },
        { id: "L2-B", x: 755, y: 270, radius: 24, band: "blue", activated: false, pulse: 0, mismatchFlash: 0 }
      ],
      exit: { x: 902, y: 270, radius: 26, unlocked: false, openAnim: 0 },
      crystals: [
        { x: 75, y: 155, size: 20, color: "#a855f7" },
        { x: 75, y: 385, size: 20, color: "#22d3ee" },
        { x: 345, y: 88, size: 18, color: "#ff3b5c" },
        { x: 345, y: 452, size: 18, color: "#2ee58a" },
        { x: 660, y: 135, size: 22, color: "#38bdf8" },
        { x: 660, y: 405, size: 22, color: "#a855f7" },
        { x: 902, y: 205, size: 17, color: "#22d3ee" }
      ]
    };
  }

  // Main Game State
  const game = {
    state: "MENU", // MENU | PLAYING | PAUSED | LEVEL_COMPLETE | GAME_OVER | VICTORY
    levelIndex: 0,
    level: null,
    activeTimeMs: 0,
    totalRunTimeMs: 0,
    activeBand: "red",
    keys: Object.create(null),
    mouse: { x: LOGICAL_WIDTH / 2, y: LOGICAL_HEIGHT / 2, active: false, lastMoveMs: 0 },
    player: {
      x: 0,
      y: 0,
      radius: 14,
      speed: 220,
      aimAngle: 0,
      health: 3,
      maxHealth: 3,
      invulnTimer: 0,
      lastSafeX: 0,
      lastSafeY: 0,
      hasMoved: false,
      beamTimer: 0,
      beamCooldown: 0,
      beamAngle: 0,
      beamBand: "red"
    },
    shadow: {
      active: false,
      x: 0,
      y: 0,
      radius: 13,
      angle: 0,
      trail: [] // { x, y, angle, time }
    },
    particles: [],
    floatingTexts: [],
    ambientMotes: [],
    screenShake: 0,
    lastFrameTime: 0
  };

  function initAmbientMotes() {
    game.ambientMotes = [];
    for (let i = 0; i < 42; i++) {
      game.ambientMotes.push({
        x: Math.random() * LOGICAL_WIDTH,
        y: Math.random() * LOGICAL_HEIGHT,
        r: 1 + Math.random() * 2.2,
        vx: (Math.random() - 0.5) * 14,
        vy: -6 - Math.random() * 12,
        alpha: 0.18 + Math.random() * 0.45,
        color: Math.random() > 0.45 ? "#a855f7" : "#22d3ee"
      });
    }
  }

  function setState(newState) {
    game.state = newState;
    Object.entries(overlays).forEach(([key, el]) => {
      el.classList.toggle("active", key === newState);
    });
    hudEl.classList.toggle("hidden", newState === "MENU");
  }

  function loadLevel(index, keepRunTime = false) {
    game.levelIndex = index;
    game.level = createLevelData(index);
    game.activeTimeMs = 0;
    if (!keepRunTime) game.totalRunTimeMs = 0;

    const start = game.level.playerStart;
    game.player.x = start.x;
    game.player.y = start.y;
    game.player.lastSafeX = start.x;
    game.player.lastSafeY = start.y;
    game.player.aimAngle = 0;
    game.player.health = game.player.maxHealth;
    game.player.invulnTimer = 0;
    game.player.hasMoved = false;
    game.player.beamTimer = 0;
    game.player.beamCooldown = 0;

    game.shadow.active = false;
    game.shadow.x = start.x;
    game.shadow.y = start.y;
    game.shadow.angle = 0;
    game.shadow.trail = [];

    game.particles = [];
    game.floatingTexts = [];
    game.screenShake = 0;

    setBand("red", true);
    updateHUD();
    setState("PLAYING");
  }

  function setBand(band, silent = false) {
    if (!BANDS[band]) return;
    game.activeBand = band;
    game.player.beamCooldown = 0;
    bandButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.band === band);
    });
    if (!silent) audio.playBandSwitch(band);
  }

  function updateHUD() {
    if (!game.level) return;
    hudLevelEl.textContent = `LVL ${game.level.id} · ${game.level.name}`;

    const pips = hudHealthEl.querySelectorAll(".pip");
    pips.forEach((pip, i) => {
      const alive = i < game.player.health;
      pip.classList.toggle("active", alive);
      pip.classList.toggle("lost", !alive);
    });

    const activated = game.level.locks.filter((l) => l.activated).length;
    const total = game.level.locks.length;
    hudObjectiveEl.textContent = game.level.exit.unlocked
      ? `Exit Open! (${activated}/${total})`
      : `Locks: ${activated} / ${total}`;

    if (!game.player.hasMoved) {
      hudShadowEl.textContent = "DORMANT (Move to start)";
      hudShadowEl.className = "hud-value shadow-dormant";
    } else if (!game.shadow.active) {
      const rem = Math.max(0, (SHADOW_DELAY_MS - game.activeTimeMs) / 1000).toFixed(1);
      hudShadowEl.textContent = `FORMING (${rem}s)`;
      hudShadowEl.className = "hud-value shadow-charging";
    } else {
      hudShadowEl.textContent = "ACTIVE · 3.0s TRAIL";
      hudShadowEl.className = "hud-value shadow-active";
    }
  }

  // Geometry & Collision Helpers
  function rectContainsPoint(rect, x, y, margin = 0) {
    return (
      x >= rect.x + margin &&
      x <= rect.x + rect.w - margin &&
      y >= rect.y + margin &&
      y <= rect.y + rect.h - margin
    );
  }

  function resolveCircleRect(entity, rect) {
    const closestX = Math.max(rect.x, Math.min(entity.x, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(entity.y, rect.y + rect.h));
    const dx = entity.x - closestX;
    const dy = entity.y - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq >= entity.radius * entity.radius) return;

    if (distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      const overlap = entity.radius - dist;
      entity.x += (dx / dist) * overlap;
      entity.y += (dy / dist) * overlap;
    } else {
      // Center inside obstacle: push out nearest edge
      const left = entity.x - rect.x;
      const right = rect.x + rect.w - entity.x;
      const top = entity.y - rect.y;
      const bottom = rect.y + rect.h - entity.y;
      const minSide = Math.min(left, right, top, bottom);
      if (minSide === left) entity.x = rect.x - entity.radius;
      else if (minSide === right) entity.x = rect.x + rect.w + entity.radius;
      else if (minSide === top) entity.y = rect.y - entity.radius;
      else entity.y = rect.y + rect.h + entity.radius;
    }
  }

  function isPointWalkable(x, y) {
    for (const r of game.level.solidRects) {
      if (rectContainsPoint(r, x, y, 0)) return true;
    }
    for (const p of game.level.cleavagePlanes) {
      if (p.state !== "SHATTERED" && rectContainsPoint(p, x, y, 0)) return true;
    }
    return false;
  }

  function isPointOnSolid(x, y) {
    for (const r of game.level.solidRects) {
      if (rectContainsPoint(r, x, y, 6)) return true;
    }
    return false;
  }

  function isCircleSupported(x, y) {
    // Require center and slight foot margin to remain on walkable ground
    return (
      isPointWalkable(x, y) &&
      (isPointWalkable(x - 5, y) || isPointWalkable(x + 5, y)) &&
      (isPointWalkable(x, y - 5) || isPointWalkable(x, y + 5))
    );
  }

  // Particles & Floating Text
  function spawnParticles(x, y, color, count = 14, speed = 130, size = 3.5) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      game.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.45 + Math.random() * 0.4,
        maxLife: 0.85,
        size: size * (0.6 + Math.random() * 0.8),
        color,
        shard: Math.random() > 0.5
      });
    }
  }

  function addFloatingText(x, y, text, color = "#ffffff") {
    game.floatingTexts.push({
      x,
      y,
      text,
      color,
      life: 1.25,
      maxLife: 1.25
    });
  }

  // Spectroscope Action
  function activateSpectroscope() {
    if (game.state !== "PLAYING") return;
    const p = game.player;
    if (p.beamCooldown > 0) return;

    p.beamTimer = 0.42;
    p.beamCooldown = 0.24;
    p.beamAngle = p.aimAngle;
    p.beamBand = game.activeBand;

    const bandInfo = BANDS[game.activeBand];
    audio.playSpectroscope(game.activeBand);
    spawnParticles(
      p.x + Math.cos(p.beamAngle) * 20,
      p.y + Math.sin(p.beamAngle) * 20,
      bandInfo.color,
      10,
      110,
      3
    );

    // Check Elemental Locks within beam cone or close resonance aura
    const beamRange = 175;
    const auraRange = 92;
    let hitMismatch = false;

    for (const lock of game.level.locks) {
      if (lock.activated) continue;
      const dx = lock.x - p.x;
      const dy = lock.y - p.y;
      const dist = Math.hypot(dx, dy);

      const angleToLock = Math.atan2(dy, dx);
      let angleDiff = Math.abs(angleToLock - p.beamAngle);
      if (angleDiff > Math.PI) angleDiff = Math.PI * 2 - angleDiff;

      const inCone = dist <= beamRange && angleDiff <= 0.55;
      const inAura = dist <= auraRange;

      if (inCone || inAura) {
        if (lock.band === game.activeBand) {
          lock.activated = true;
          lock.pulse = 1;
          audio.playLockActivate();
          spawnParticles(lock.x, lock.y, bandInfo.color, 26, 175, 4.5);
          addFloatingText(lock.x, lock.y - 52, `${bandInfo.name} LOCK MATCHED!`, bandInfo.color);
          game.screenShake = 5;
          checkAllLocksUnlocked();
        } else {
          lock.mismatchFlash = 0.45;
          hitMismatch = true;
          const needed = BANDS[lock.band];
          addFloatingText(
            lock.x,
            lock.y - 52,
            `NEED ${needed.name} [${needed.key}]`,
            needed.color
          );
        }
      }
    }

    if (hitMismatch) {
      audio.playMismatch();
    }
    updateHUD();
  }

  function checkAllLocksUnlocked() {
    const allDone = game.level.locks.every((l) => l.activated);
    if (allDone && !game.level.exit.unlocked) {
      game.level.exit.unlocked = true;
      audio.playPortalOpen();
      spawnParticles(game.level.exit.x, game.level.exit.y, "#22d3ee", 34, 180, 4.5);
      addFloatingText(game.level.exit.x, game.level.exit.y - 40, "EXIT PORTAL UNLOCKED!", "#22d3ee");
    }
  }

  function triggerGameOver(reason) {
    audio.playGameOver();
    game.screenShake = 10;
    gameoverReasonEl.textContent = reason;
    setState("GAME_OVER");
  }

  function handleLevelComplete() {
    if (game.levelIndex === 0) {
      audio.playVictory();
      const secs = (game.activeTimeMs / 1000).toFixed(1);
      completeStatsEl.innerHTML = `
        <span class="stat-chip">Time: <strong>${secs}s</strong></span>
        <span class="stat-chip">Locks Matched: <strong>1 / 1</strong></span>
        <span class="stat-chip">Integrity: <strong>${game.player.health} / ${game.player.maxHealth}</strong></span>
      `;
      setState("LEVEL_COMPLETE");
    } else {
      audio.playVictory();
      const totalSecs = (game.totalRunTimeMs / 1000).toFixed(1);
      victoryStatsEl.innerHTML = `
        <span class="stat-chip">Total Time: <strong>${totalSecs}s</strong></span>
        <span class="stat-chip">Locks Calibrated: <strong>3 / 3</strong></span>
        <span class="stat-chip">Integrity Remaining: <strong>${game.player.health} / ${game.player.maxHealth}</strong></span>
      `;
      setState("VICTORY");
    }
  }

  // Update Loop
  function update(dt) {
    // Update ambient motes even on menus for atmospheric backdrop
    for (const m of game.ambientMotes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < -10) {
        m.y = LOGICAL_HEIGHT + 10;
        m.x = Math.random() * LOGICAL_WIDTH;
      }
      if (m.x < -10) m.x = LOGICAL_WIDTH + 10;
      if (m.x > LOGICAL_WIDTH + 10) m.x = -10;
    }

    if (game.state !== "PLAYING") return;

    const p = game.player;
    const lvl = game.level;

    // Movement vector
    let mx = 0;
    let my = 0;
    if (game.keys["KeyW"] || game.keys["ArrowUp"]) my -= 1;
    if (game.keys["KeyS"] || game.keys["ArrowDown"]) my += 1;
    if (game.keys["KeyA"] || game.keys["ArrowLeft"]) mx -= 1;
    if (game.keys["KeyD"] || game.keys["ArrowRight"]) mx += 1;

    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      mx /= len;
      my /= len;

      if (!p.hasMoved) {
        p.hasMoved = true;
        game.shadow.trail.push({
          x: p.x,
          y: p.y,
          angle: p.aimAngle,
          time: game.activeTimeMs
        });
      }

      if (!game.mouse.active || performance.now() - game.mouse.lastMoveMs > 900) {
        game.mouse.active = false;
        p.aimAngle = Math.atan2(my, mx);
      }

      const stepX = mx * p.speed * dt;
      const stepY = my * p.speed * dt;

      // Axis-separated movement against walkable bounds and obstacles
      const prevX = p.x;
      p.x += stepX;
      if (!isCircleSupported(p.x, p.y)) {
        p.x = prevX;
      }

      const prevY = p.y;
      p.y += stepY;
      if (!isCircleSupported(p.x, p.y)) {
        p.y = prevY;
      }

      for (const obs of lvl.obstacles) {
        resolveCircleRect(p, obs);
      }
      if (!isCircleSupported(p.x, p.y)) {
        p.x = prevX;
        p.y = prevY;
      }
    }

    if (game.mouse.active) {
      p.aimAngle = Math.atan2(game.mouse.y - p.y, game.mouse.x - p.x);
    }

    // Track last safe solid stone position
    if (isPointOnSolid(p.x, p.y)) {
      p.lastSafeX = p.x;
      p.lastSafeY = p.y;
    }

    // Advance active timers once player has started moving
    if (p.hasMoved) {
      const dtMs = dt * 1000;
      game.activeTimeMs += dtMs;
      game.totalRunTimeMs += dtMs;

      game.shadow.trail.push({
        x: p.x,
        y: p.y,
        angle: p.aimAngle,
        time: game.activeTimeMs
      });

      updateShadowTrail();
    }

    // Cooldowns & timers
    if (p.beamTimer > 0) p.beamTimer = Math.max(0, p.beamTimer - dt);
    if (p.beamCooldown > 0) p.beamCooldown = Math.max(0, p.beamCooldown - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (game.screenShake > 0) game.screenShake = Math.max(0, game.screenShake - dt * 25);

    // Update Shattering Cleavage Planes (Level 2)
    updateCleavagePlanes(dt);

    // Update Lock animations
    for (const lock of lvl.locks) {
      if (lock.pulse > 0) lock.pulse = Math.max(0, lock.pulse - dt * 1.5);
      if (lock.mismatchFlash > 0) lock.mismatchFlash = Math.max(0, lock.mismatchFlash - dt);
    }

    // Update Exit Portal
    if (lvl.exit.unlocked) {
      lvl.exit.openAnim = Math.min(1, lvl.exit.openAnim + dt * 2.5);
      const distExit = Math.hypot(p.x - lvl.exit.x, p.y - lvl.exit.y);
      if (distExit < p.radius + lvl.exit.radius - 6) {
        handleLevelComplete();
        return;
      }
    }

    // Shadow Collision Check (3-second trailing hazard)
    if (game.shadow.active && p.invulnTimer <= 0) {
      const distShadow = Math.hypot(p.x - game.shadow.x, p.y - game.shadow.y);
      if (distShadow < p.radius + game.shadow.radius - 4) {
        spawnParticles(p.x, p.y, "#ff3b5c", 30, 180, 4);
        triggerGameOver("Your 3-second trailing shadow caught you in the obsidian dark.");
        return;
      }
    }

    // Update Particles & Floating Texts
    for (let i = game.particles.length - 1; i >= 0; i--) {
      const pt = game.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      pt.life -= dt;
      if (pt.life <= 0) game.particles.splice(i, 1);
    }

    for (let i = game.floatingTexts.length - 1; i >= 0; i--) {
      const ft = game.floatingTexts[i];
      ft.y -= 24 * dt;
      ft.life -= dt;
      if (ft.life <= 0) game.floatingTexts.splice(i, 1);
    }

    updateHUD();
  }

  function updateShadowTrail() {
    const trail = game.shadow.trail;
    if (game.activeTimeMs < SHADOW_DELAY_MS || trail.length === 0) {
      game.shadow.active = false;
      return;
    }

    const targetTime = game.activeTimeMs - SHADOW_DELAY_MS;
    game.shadow.active = true;

    // Discard samples older than needed while keeping one anchor before targetTime
    while (trail.length > 2 && trail[1].time <= targetTime) {
      trail.shift();
    }

    if (trail.length === 1 || targetTime <= trail[0].time) {
      game.shadow.x = trail[0].x;
      game.shadow.y = trail[0].y;
      game.shadow.angle = trail[0].angle;
      return;
    }

    const a = trail[0];
    const b = trail[1];
    const span = Math.max(1, b.time - a.time);
    const t = Math.max(0, Math.min(1, (targetTime - a.time) / span));
    game.shadow.x = a.x + (b.x - a.x) * t;
    game.shadow.y = a.y + (b.y - a.y) * t;
    game.shadow.angle = b.angle;
  }

  function updateCleavagePlanes(dt) {
    const p = game.player;
    for (const plane of game.level.cleavagePlanes) {
      const playerOnPlane = rectContainsPoint(plane, p.x, p.y, -2);

      if (plane.state === "INTACT") {
        if (playerOnPlane) {
          plane.state = "CRACKING";
          plane.timer = CRACK_DURATION;
          audio.playCrack();
          spawnParticles(plane.x + plane.w / 2, plane.y + plane.h / 2, "#67e8f9", 7, 65, 2.5);
        }
      } else if (plane.state === "CRACKING") {
        plane.timer -= dt;
        if (plane.timer <= 0) {
          plane.state = "SHATTERED";
          plane.timer = REFORM_DURATION;
          audio.playShatter();
          game.screenShake = Math.max(game.screenShake, 6);
          spawnParticles(
            plane.x + plane.w / 2,
            plane.y + plane.h / 2,
            "#a5f3fc",
            18,
            150,
            4
          );

          // Check if player fell through the shattering cleavage plane
          if (rectContainsPoint(plane, p.x, p.y, 0) && !isPointOnSolid(p.x, p.y)) {
            if (p.invulnTimer <= 0) {
              p.health -= 1;
              p.invulnTimer = 1.25;
              spawnParticles(p.x, p.y, "#ff3b5c", 20, 150, 4);
              if (p.health <= 0) {
                updateHUD();
                triggerGameOver("A cleavage plane shattered underfoot, plunging you into the volcanic abyss.");
                return;
              }
              addFloatingText(p.lastSafeX, p.lastSafeY - 26, "-1 VITRIC INTEGRITY", "#ff3b5c");
              p.x = p.lastSafeX;
              p.y = p.lastSafeY;
            }
          }
        }
      } else if (plane.state === "SHATTERED") {
        plane.timer -= dt;
        plane.reformProgress = 1 - Math.max(0, plane.timer / REFORM_DURATION);
        if (plane.timer <= 0) {
          // Reform only if player isn't somehow inside it
          plane.state = "INTACT";
          plane.timer = 0;
          plane.reformProgress = 0;
        }
      }
    }
  }

  // Rendering
  function render(nowMs) {
    const t = nowMs * 0.001;
    ctx.save();

    if (game.screenShake > 0.2) {
      const sx = (Math.random() - 0.5) * game.screenShake;
      const sy = (Math.random() - 0.5) * game.screenShake;
      ctx.translate(sx, sy);
    }

    drawBackdrop(t);

    if (game.level) {
      drawQuarryFloors(t);
      drawCleavagePlanes(t);
      drawCrystals(t);
      drawObstacles();
      drawExitPortal(t);
      drawLocks(t);
      drawShadowTrailHint(t);
      drawSpectroscopeBeam(t);
      drawPlayer(t);
      drawShadowEntity(t);
      drawParticles();
      drawFloatingTexts();
      drawLevelGuide(t);
    }

    ctx.restore();
  }

  function drawBackdrop(t) {
    const bgGrad = ctx.createRadialGradient(
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.45,
      40,
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.5,
      620
    );
    bgGrad.addColorStop(0, "#120c22");
    bgGrad.addColorStop(0.55, "#07070e");
    bgGrad.addColorStop(1, "#030307");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Subtle volcanic abyss fissures in background
    if (game.level && game.level.hasAbyss) {
      ctx.save();
      ctx.strokeStyle = `rgba(168, 85, 247, ${0.14 + Math.sin(t * 2) * 0.05})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        const yBase = 60 + i * 85;
        ctx.moveTo(0, yBase);
        ctx.bezierCurveTo(280, yBase + 25, 620, yBase - 30, LOGICAL_WIDTH, yBase + 10);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Floating ambient obsidian dust motes
    for (const m of game.ambientMotes) {
      ctx.globalAlpha = m.alpha;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawQuarryFloors(t) {
    for (const r of game.level.solidRects) {
      // Abyss rim shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
      ctx.fillRect(r.x - 4, r.y + 6, r.w + 8, r.h + 8);

      // Obsidian stone slab
      const grad = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
      grad.addColorStop(0, "#151624");
      grad.addColorStop(0.5, "#10111d");
      grad.addColorStop(1, "#0b0c16");
      ctx.fillStyle = grad;
      ctx.fillRect(r.x, r.y, r.w, r.h);

      // Subtle vitric grid lines
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
      ctx.strokeStyle = "rgba(139, 92, 246, 0.08)";
      ctx.lineWidth = 1;
      for (let gx = r.x; gx <= r.x + r.w; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, r.y);
        ctx.lineTo(gx, r.y + r.h);
        ctx.stroke();
      }
      for (let gy = r.y; gy <= r.y + r.h; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(r.x, gy);
        ctx.lineTo(r.x + r.w, gy);
        ctx.stroke();
      }
      ctx.restore();

      // Glowing obsidian rim
      ctx.strokeStyle = game.level.hasAbyss
        ? `rgba(34, 211, 238, ${0.38 + Math.sin(t * 2.2) * 0.08})`
        : "rgba(168, 85, 247, 0.45)";
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }
  }

  function drawCleavagePlanes(t) {
    for (const plane of game.level.cleavagePlanes) {
      if (plane.state === "SHATTERED") {
        // Dangerous void gap with reformation outline
        ctx.save();
        ctx.strokeStyle = "rgba(255, 59, 92, 0.35)";
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(plane.x + 2, plane.y + 2, plane.w - 4, plane.h - 4);
        ctx.setLineDash([]);

        // Reform progress inner crystal seed
        const cx = plane.x + plane.w / 2;
        const cy = plane.y + plane.h / 2;
        const prog = plane.reformProgress;
        ctx.fillStyle = `rgba(34, 211, 238, ${0.08 + prog * 0.2})`;
        ctx.fillRect(
          cx - (plane.w * 0.42) * prog,
          cy - (plane.h * 0.42) * prog,
          plane.w * 0.84 * prog,
          plane.h * 0.84 * prog
        );
        ctx.restore();
        continue;
      }

      const cracking = plane.state === "CRACKING";
      const shakeX = cracking ? (Math.random() - 0.5) * 3.5 : 0;
      const shakeY = cracking ? (Math.random() - 0.5) * 3.5 : 0;
      const px = plane.x + shakeX;
      const py = plane.y + shakeY;

      // Translucent volcanic glass platform
      const ratio = cracking ? Math.max(0, plane.timer / CRACK_DURATION) : 1;
      const glassGrad = ctx.createLinearGradient(px, py, px + plane.w, py + plane.h);
      if (cracking) {
        glassGrad.addColorStop(0, "rgba(255, 90, 120, 0.36)");
        glassGrad.addColorStop(1, "rgba(168, 85, 247, 0.28)");
      } else {
        glassGrad.addColorStop(0, "rgba(34, 211, 238, 0.22)");
        glassGrad.addColorStop(1, "rgba(124, 58, 237, 0.22)");
      }
      ctx.fillStyle = glassGrad;
      ctx.fillRect(px + 1, py + 1, plane.w - 2, plane.h - 2);

      // Diagonal cleavage lines
      ctx.strokeStyle = cracking
        ? `rgba(255, 110, 140, ${0.75 + Math.sin(t * 25) * 0.25})`
        : "rgba(165, 243, 252, 0.35)";
      ctx.lineWidth = cracking ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(px + 6, py + 6);
      ctx.lineTo(px + plane.w - 8, py + plane.h - 8);
      if (cracking) {
        ctx.moveTo(px + plane.w - 6, py + 8);
        ctx.lineTo(px + 8, py + plane.h - 6);
        ctx.moveTo(px + plane.w * 0.5, py + 4);
        ctx.lineTo(px + plane.w * 0.45, py + plane.h - 4);
      }
      ctx.stroke();

      ctx.strokeStyle = cracking ? "#ff3b5c" : "rgba(103, 232, 249, 0.65)";
      ctx.lineWidth = cracking ? 2 : 1.5;
      ctx.strokeRect(px + 1, py + 1, plane.w - 2, plane.h - 2);

      // Fuse bar when cracking
      if (cracking) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
        ctx.fillRect(px + 6, py + plane.h - 9, plane.w - 12, 4);
        ctx.fillStyle = "#ff3b5c";
        ctx.fillRect(px + 6, py + plane.h - 9, (plane.w - 12) * ratio, 4);
      }
    }
  }

  function drawCrystals(t) {
    for (let i = 0; i < game.level.crystals.length; i++) {
      const c = game.level.crystals[i];
      const glow = 0.55 + Math.sin(t * 2.5 + i) * 0.25;
      ctx.save();
      ctx.translate(c.x, c.y);

      const rad = ctx.createRadialGradient(0, 0, 2, 0, 0, c.size * 1.9);
      rad.addColorStop(0, c.color);
      rad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.globalAlpha = glow * 0.42;
      ctx.fillStyle = rad;
      ctx.beginPath();
      ctx.arc(0, 0, c.size * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.9;
      ctx.fillStyle = c.color;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1;
      for (let s = -1; s <= 1; s++) {
        ctx.save();
        ctx.rotate(s * 0.42);
        const h = s === 0 ? c.size : c.size * 0.72;
        const w = c.size * 0.32;
        ctx.beginPath();
        ctx.moveTo(0, -h);
        ctx.lineTo(w, 0);
        ctx.lineTo(0, h * 0.35);
        ctx.lineTo(-w, 0);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.45;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function drawObstacles() {
    for (const obs of game.level.obstacles) {
      const grad = ctx.createLinearGradient(obs.x, obs.y, obs.x + obs.w, obs.y + obs.h);
      grad.addColorStop(0, "#24193d");
      grad.addColorStop(1, "#110d1e");
      ctx.fillStyle = grad;
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

      ctx.strokeStyle = obs.crystalColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);

      // Faceted crystal glint
      ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(obs.x + 8, obs.y + 8);
      ctx.lineTo(obs.x + obs.w - 8, obs.y + obs.h - 8);
      ctx.moveTo(obs.x + obs.w - 8, obs.y + 8);
      ctx.lineTo(obs.x + 8, obs.y + obs.h - 8);
      ctx.stroke();
    }
  }

  function drawLocks(t) {
    for (const lock of game.level.locks) {
      const band = BANDS[lock.band];
      const pulse = 1 + Math.sin(t * 4) * 0.08 + lock.pulse * 0.25;
      const r = lock.radius * pulse;

      ctx.save();
      ctx.translate(lock.x, lock.y);

      // Outer aura
      const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, r * 2.1);
      aura.addColorStop(0, lock.activated ? band.glow : band.dim);
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2);
      ctx.fill();

      // Octagonal pedestal
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + (lock.activated ? t * 0.7 : 0);
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = lock.activated ? band.dim : "rgba(10, 10, 20, 0.9)";
      ctx.fill();
      ctx.lineWidth = lock.activated ? 3 : 2;
      ctx.strokeStyle = lock.mismatchFlash > 0 ? "#ffffff" : band.color;
      ctx.stroke();

      // Absorption-line barcode icon inside the lock
      ctx.fillStyle = band.color;
      const barOffsets = [-9, -3, 3, 9];
      barOffsets.forEach((bx, idx) => {
        const h = idx % 2 === 0 ? 14 : 9;
        ctx.globalAlpha = lock.activated ? 1 : 0.75;
        ctx.fillRect(bx - 1.5, -h / 2, 3, h);
      });
      ctx.globalAlpha = 1;

      // Label above lock
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = lock.activated ? "#ffffff" : band.color;
      ctx.fillText(
        lock.activated ? `${band.name} CALIBRATED` : `[${band.key}] ${band.name}`,
        0,
        -r - 10
      );

      ctx.restore();
    }
  }

  function drawExitPortal(t) {
    const ex = game.level.exit;
    ctx.save();
    ctx.translate(ex.x, ex.y);

    if (ex.unlocked) {
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, ex.radius * 2.2);
      glow.addColorStop(0, "rgba(34, 211, 238, 0.75)");
      glow.addColorStop(0.6, "rgba(168, 85, 247, 0.35)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, ex.radius * 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Swirling rings
      ctx.rotate(t * 2.2);
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, ex.radius, 0, Math.PI * 1.45);
      ctx.stroke();

      ctx.rotate(-t * 4.1);
      ctx.strokeStyle = "#c084fc";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, ex.radius * 0.68, 0, Math.PI * 1.35);
      ctx.stroke();

      ctx.fillStyle = "#e0f2fe";
      ctx.beginPath();
      ctx.arc(0, 0, 8 + Math.sin(t * 6) * 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, ex.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = ex.unlocked ? "#67e8f9" : "#64748b";
    ctx.fillText(ex.unlocked ? "EXIT OPEN" : "EXIT SEALED", 0, -ex.radius - 10);

    ctx.restore();
  }

  function drawSpectroscopeBeam(t) {
    const p = game.player;
    if (p.beamTimer <= 0) return;

    const alpha = Math.min(1, p.beamTimer / 0.25);
    const activeBand = BANDS[p.beamBand];

    ctx.save();
    ctx.translate(p.x, p.y);

    // Resonant dispersion halo around player
    ctx.globalAlpha = alpha * 0.35;
    ctx.strokeStyle = activeBand.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 26 + (1 - alpha) * 66, 0, Math.PI * 2);
    ctx.stroke();

    // Incident white beam into prism vertex -> dispersed R/G/B rays
    ctx.rotate(p.beamAngle);
    ctx.globalAlpha = alpha * 0.9;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(26, 0);
    ctx.stroke();

    const spreadOffsets = {
      red: -0.24,
      green: 0,
      blue: 0.24
    };

    for (const bandKey of BAND_ORDER) {
      const b = BANDS[bandKey];
      const isSelected = bandKey === p.beamBand;
      const ang = spreadOffsets[bandKey];
      const length = isSelected ? 175 : 115;

      ctx.save();
      ctx.translate(26, 0);
      ctx.rotate(ang);

      ctx.globalAlpha = alpha * (isSelected ? 0.95 : 0.35);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = isSelected ? 9 : 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(length, 0);
      ctx.stroke();

      if (isSelected) {
        // White core + dark Fraunhofer absorption line notches
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(length - 8, 0);
        ctx.stroke();

        ctx.fillStyle = "#07070d";
        for (let d = 34; d < length - 20; d += 26) {
          ctx.fillRect(d + ((t * 90) % 18), -5, 3, 10);
        }
      }

      ctx.restore();
    }

    ctx.restore();
  }

  function drawPlayer(t) {
    const p = game.player;
    const band = BANDS[game.activeBand];

    ctx.save();
    ctx.translate(p.x, p.y);

    if (p.invulnTimer > 0 && Math.floor(t * 16) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    // Aim reticle indicator
    const rx = Math.cos(p.aimAngle) * 24;
    const ry = Math.sin(p.aimAngle) * 24;
    ctx.strokeStyle = band.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(rx, ry, 4, 0, Math.PI * 2);
    ctx.stroke();

    // Player glow
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
    glow.addColorStop(0, "rgba(34, 211, 238, 0.45)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();

    // Explorer diamond/prism cloak body
    ctx.rotate(p.aimAngle);
    ctx.fillStyle = "#e0f2fe";
    ctx.strokeStyle = "#22d3ee";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-10, -11);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-10, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Active Spectroscope crystal core on device
    ctx.fillStyle = band.color;
    ctx.beginPath();
    ctx.arc(4, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawShadowTrailHint(t) {
    if (!game.player.hasMoved) return;

    // Draw faint breadcrumbs of the 3-second shadow path
    const trail = game.shadow.trail;
    if (trail.length > 2) {
      ctx.save();
      ctx.strokeStyle = "rgba(192, 132, 252, 0.22)";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      for (let i = 0; i < trail.length; i += 3) {
        const pt = trail[i];
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // If still charging the 3-second delay, show spawning rift at playerStart
    if (!game.shadow.active) {
      const start = game.level.playerStart;
      const progress = Math.min(1, game.activeTimeMs / SHADOW_DELAY_MS);
      ctx.save();
      ctx.translate(start.x, start.y);
      ctx.strokeStyle = "#c084fc";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.stroke();

      ctx.font = "bold 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#d8b4fe";
      ctx.fillText(`ECHO ${(3 - (game.activeTimeMs / 1000)).toFixed(1)}s`, 0, -24);
      ctx.restore();
    }
  }

  function drawShadowEntity(t) {
    if (!game.shadow.active) return;
    const s = game.shadow;

    ctx.save();
    ctx.translate(s.x, s.y);

    // Menacing dark crimson-violet aura
    const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
    aura.addColorStop(0, "rgba(255, 59, 92, 0.45)");
    aura.addColorStop(0.6, "rgba(88, 28, 135, 0.35)");
    aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();

    // Jagged shadow duplicate silhouette
    ctx.rotate(s.angle);
    ctx.fillStyle = "#090410";
    ctx.strokeStyle = "#fb7185";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(15 + Math.sin(t * 14) * 1.5, 0);
    ctx.lineTo(-10, -11);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing void eyes/core
    ctx.fillStyle = "#ff3b5c";
    ctx.beginPath();
    ctx.arc(3, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(-s.angle);
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#fda4af";
    ctx.fillText("3s SHADOW", 0, -20);

    ctx.restore();
  }

  function drawParticles() {
    for (const pt of game.particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      if (pt.shard) {
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.life * 8);
        ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size * 1.4);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawFloatingTexts() {
    ctx.font = "bold 13px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    for (const ft of game.floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = "#05050a";
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawLevelGuide() {
    let tip = "";
    if (game.levelIndex === 0) {
      const lock = game.level.locks[0];
      const dist = Math.hypot(game.player.x - lock.x, game.player.y - lock.y);
      if (lock.activated) {
        tip = "Exit unlocked! Move into the glowing cyan portal on the right—keep moving ahead of your 3s shadow.";
      } else if (dist > 135) {
        tip = "Step 1: Use WASD or Arrow Keys to approach the BLUE Elemental Lock.";
      } else if (game.activeBand !== "blue") {
        tip = "Step 2: Press [3] (or click BLUE) to tune the Spectroscope to the Blue absorption line.";
      } else {
        tip = "Step 3: Press [SPACE] or Left-Click to disperse light and unlock the Elemental Lock!";
      }
    } else {
      const remaining = game.level.locks.filter((l) => !l.activated).length;
      if (remaining > 0) {
        tip = `Calibrate ${remaining} remaining lock${remaining > 1 ? "s" : ""} (1:Red, 2:Green, 3:Blue). Glass bridges shatter 1s after stepping on them!`;
      } else {
        tip = "All Elemental Locks calibrated! Cross the eastern glass bridge into the Exit Sanctuary!";
      }
    }

    ctx.save();
    ctx.fillStyle = "rgba(7, 7, 15, 0.82)";
    ctx.strokeStyle = "rgba(168, 85, 247, 0.35)";
    ctx.lineWidth = 1;
    const boxW = 720;
    const boxH = 28;
    const bx = (LOGICAL_WIDTH - boxW) / 2;
    const by = LOGICAL_HEIGHT - 38;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.font = "600 12px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(tip, LOGICAL_WIDTH / 2, by + 18);
    ctx.restore();
  }

  // Main Animation Loop
  function loop(timestamp) {
    if (!game.lastFrameTime) game.lastFrameTime = timestamp;
    const rawDt = (timestamp - game.lastFrameTime) / 1000;
    game.lastFrameTime = timestamp;
    const dt = Math.min(0.05, Math.max(0, rawDt));

    update(dt);
    render(timestamp);

    requestAnimationFrame(loop);
  }

  // Input Listeners
  function toCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = LOGICAL_WIDTH / rect.width;
    const scaleY = LOGICAL_HEIGHT / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  }

  window.addEventListener("keydown", (e) => {
    game.keys[e.code] = true;

    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
      if (game.state === "PLAYING") e.preventDefault();
    }

    if (e.code === "Digit1" || e.code === "Numpad1") setBand("red");
    else if (e.code === "Digit2" || e.code === "Numpad2") setBand("green");
    else if (e.code === "Digit3" || e.code === "Numpad3") setBand("blue");
    else if (e.code === "Space") {
      if (game.state === "PLAYING") activateSpectroscope();
    } else if (e.code === "KeyP" || e.code === "Escape") {
      if (game.state === "PLAYING") setState("PAUSED");
      else if (game.state === "PAUSED") setState("PLAYING");
    } else if (e.code === "KeyR") {
      if (game.state === "PLAYING" || game.state === "PAUSED" || game.state === "GAME_OVER") {
        loadLevel(game.levelIndex, game.levelIndex > 0);
      }
    } else if (e.code === "KeyM") {
      toggleMute();
    }
  });

  window.addEventListener("keyup", (e) => {
    game.keys[e.code] = false;
  });

  canvas.addEventListener("mousemove", (e) => {
    const pos = toCanvasCoords(e.clientX, e.clientY);
    game.mouse.x = pos.x;
    game.mouse.y = pos.y;
    game.mouse.active = true;
    game.mouse.lastMoveMs = performance.now();
  });

  canvas.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    const pos = toCanvasCoords(e.clientX, e.clientY);
    game.mouse.x = pos.x;
    game.mouse.y = pos.y;
    game.mouse.active = true;
    game.mouse.lastMoveMs = performance.now();
    if (game.state === "PLAYING") {
      activateSpectroscope();
    }
  });

  canvas.addEventListener("wheel", (e) => {
    if (game.state !== "PLAYING") return;
    e.preventDefault();
    const idx = BAND_ORDER.indexOf(game.activeBand);
    const next = (idx + (e.deltaY > 0 ? 1 : -1) + BAND_ORDER.length) % BAND_ORDER.length;
    setBand(BAND_ORDER[next]);
  }, { passive: false });

  // HUD & Overlay Buttons
  bandButtons.forEach((btn) => {
    btn.addEventListener("click", () => setBand(btn.dataset.band));
  });

  function toggleMute() {
    audio.muted = !audio.muted;
    muteBtn.textContent = audio.muted ? "🔇" : "🔊";
  }

  muteBtn.addEventListener("click", toggleMute);
  document.getElementById("btn-start").addEventListener("click", () => loadLevel(0, false));
  document.getElementById("btn-start-lvl2").addEventListener("click", () => loadLevel(1, false));
  document.getElementById("btn-pause").addEventListener("click", () => {
    if (game.state === "PLAYING") setState("PAUSED");
  });
  document.getElementById("btn-resume").addEventListener("click", () => setState("PLAYING"));
  document.getElementById("btn-restart").addEventListener("click", () => loadLevel(game.levelIndex, game.levelIndex > 0));
  document.getElementById("btn-pause-restart").addEventListener("click", () => loadLevel(game.levelIndex, game.levelIndex > 0));
  document.getElementById("btn-pause-menu").addEventListener("click", () => setState("MENU"));
  document.getElementById("btn-next-level").addEventListener("click", () => loadLevel(1, true));
  document.getElementById("btn-replay-level").addEventListener("click", () => loadLevel(0, false));
  document.getElementById("btn-retry").addEventListener("click", () => loadLevel(game.levelIndex, game.levelIndex > 0));
  document.getElementById("btn-gameover-menu").addEventListener("click", () => setState("MENU"));
  document.getElementById("btn-play-again").addEventListener("click", () => loadLevel(0, false));
  document.getElementById("btn-victory-menu").addEventListener("click", () => setState("MENU"));

  // Boot
  initAmbientMotes();
  setState("MENU");
  requestAnimationFrame(loop);
})();
