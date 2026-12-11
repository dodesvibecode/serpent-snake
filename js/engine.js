/* ============================================================================
 * SERPENT — Core Deterministic Game Engine (10x Edition)
 * Handles grid physics, 3-deep input buffer, coyote turn forgiveness,
 * 6 game modes (Arcade, Classic, Portals, Labyrinth, Rival Duel, Gauntlet),
 * Apex Fever ×3 + Apple Frenzy + Magnetic Pull, Graze Sparks, Personal Best
 * Ghost Replay, Daily Seeded Challenge (Mulberry32 PRNG), Skin State,
 * 16 Medals, Score Sparkline Telemetry, Stereo Audio Panning & Adaptive Music.
 * ========================================================================== */
(function (global) {
  'use strict';

  const BOARD_SIZES = {
    compact: { id: 'compact', label: 'Compact', cols: 17, rows: 15 },
    standard: { id: 'standard', label: 'Standard', cols: 21, rows: 19 },
    grand: { id: 'grand', label: 'Grand', cols: 27, rows: 23 }
  };

  const SPEED_PRESETS = {
    chill: { id: 'chill', label: 'Chill', baseMs: 144, minMs: 82 },
    classic: { id: 'classic', label: 'Balanced', baseMs: 114, minMs: 62 },
    turbo: { id: 'turbo', label: 'Turbo', baseMs: 86, minMs: 48 }
  };

  const MODES = {
    arcade: {
      id: 'arcade',
      name: 'Arcade',
      short: 'Combos, power-ups, Apex Fever & dash',
      comboEnabled: true,
      specialsEnabled: true,
      portalsEnabled: false,
      wallsEnabled: false,
      dashEnabled: true,
      rivalEnabled: false,
      gauntletEnabled: false,
      graceMs: 85
    },
    classic: {
      id: 'classic',
      name: 'Classic',
      short: 'Pure timeless rules, zero power-ups',
      comboEnabled: false,
      specialsEnabled: false,
      portalsEnabled: false,
      wallsEnabled: false,
      dashEnabled: false,
      rivalEnabled: false,
      gauntletEnabled: false,
      graceMs: 45
    },
    portals: {
      id: 'portals',
      name: 'Portals',
      short: 'Linked rifts warp your serpent across space',
      comboEnabled: true,
      specialsEnabled: true,
      portalsEnabled: true,
      wallsEnabled: false,
      dashEnabled: true,
      rivalEnabled: false,
      gauntletEnabled: false,
      graceMs: 85
    },
    labyrinth: {
      id: 'labyrinth',
      name: 'Labyrinth',
      short: 'Architectural arenas with tactical corridors',
      comboEnabled: true,
      specialsEnabled: true,
      portalsEnabled: false,
      wallsEnabled: true,
      dashEnabled: true,
      rivalEnabled: false,
      gauntletEnabled: false,
      graceMs: 85
    },
    duel: {
      id: 'duel',
      name: 'Rival Duel',
      short: 'Outsmart a live AI rival & score takedowns',
      comboEnabled: true,
      specialsEnabled: true,
      portalsEnabled: false,
      wallsEnabled: false,
      dashEnabled: true,
      rivalEnabled: true,
      gauntletEnabled: false,
      graceMs: 85
    },
    gauntlet: {
      id: 'gauntlet',
      name: 'Gauntlet',
      short: 'Boss waves, shifting barriers & fleeing orbs',
      comboEnabled: true,
      specialsEnabled: true,
      portalsEnabled: false,
      wallsEnabled: false,
      dashEnabled: true,
      rivalEnabled: false,
      gauntletEnabled: true,
      graceMs: 85
    }
  };

  const MODE_ORDER = ['arcade', 'classic', 'portals', 'labyrinth', 'duel', 'gauntlet'];
  const VALID_SKINS = ['classic', 'scales', 'circuit', 'dragon', 'prism'];

  const SPECIAL_TYPES = {
    golden: {
      id: 'golden',
      name: 'Starfruit',
      points: 50,
      growth: 2,
      durationMs: 9000,
      label: 'STARFRUIT!'
    },
    frost: {
      id: 'frost',
      name: 'Frost Plum',
      points: 25,
      growth: 1,
      durationMs: 9500,
      effectMs: 6000,
      label: 'FROST SLOW!'
    },
    volt: {
      id: 'volt',
      name: 'Volt Berry',
      points: 30,
      growth: 1,
      durationMs: 9000,
      effectMs: 6500,
      label: 'VOLT ×2!'
    },
    trim: {
      id: 'trim',
      name: 'Prism Shear',
      points: 40,
      growth: 0,
      durationMs: 8500,
      label: 'TAIL TRIM -4!'
    },
    phase: {
      id: 'phase',
      name: 'Phantom Pepper',
      points: 30,
      growth: 1,
      durationMs: 9000,
      effectMs: 6200,
      label: 'WALL PHASE!'
    }
  };

  const ACHIEVEMENTS = [
    { id: 'first_bite', title: 'First Taste', desc: 'Eat your first apple' },
    { id: 'combo_5', title: 'Rhythm Master', desc: 'Reach a ×5 combo chain' },
    { id: 'combo_8', title: 'Apex Flow', desc: 'Hit maximum ×8 combo multiplier' },
    { id: 'close_call', title: 'Thread the Needle', desc: 'Pull off a last-frame Close Call save' },
    { id: 'portal_jumper', title: 'Rift Walker', desc: 'Warp through 5 portals in one run' },
    { id: 'score_500', title: 'High Roller', desc: 'Score 500+ points in a single run' },
    { id: 'score_1500', title: 'Serpent Legend', desc: 'Score 1,500+ points in a single run' },
    { id: 'length_35', title: 'Leviathan', desc: 'Grow to length 35 or longer' },
    { id: 'trim_tail', title: 'Fresh Molt', desc: 'Trim your tail with a Prism Shear' },
    { id: 'fever_ignite', title: 'Apex Ignition', desc: 'Ignite Apex Fever ×3 mode' },
    { id: 'rival_slayer', title: 'Apex Predator', desc: 'Score a Rival Takedown in Rival Duel' },
    { id: 'graze_master', title: 'Spark Dancer', desc: 'Trigger 10 Graze Sparks in a single run' },
    { id: 'gauntlet_wave3', title: 'Storm Survivor', desc: 'Reach Wave 3 in Gauntlet mode' },
    { id: 'daily_runner', title: 'Daily Challenger', desc: 'Score in a Daily Seeded Challenge run' },
    { id: 'skin_collector', title: 'Fashion Serpent', desc: 'Try 3 different serpent skins' },
    { id: 'combo_speed', title: 'Overdrive Virtuoso', desc: 'Eat an apple while Dashing at ×4+ combo' }
  ];

  const COMBO_LEVELS = [1, 2, 3, 4, 5, 6, 8];
  const CARDINALS = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 }
  ];

  function cellKey(x, y, cols) {
    return y * cols + x;
  }

  function getTodayDateStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function hashStringToSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function safeStorageGet(k, fallback) {
    try {
      const raw = global.localStorage.getItem(k);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function safeStorageSet(k, val) {
    try {
      global.localStorage.setItem(k, JSON.stringify(val));
    } catch (_) {
      // Sandboxed iframe without storage access — gracefully ignore
    }
  }

  class SerpentEngine {
    constructor(audio, callbacks) {
      this.audio = audio;
      this.cb = callbacks || {};

      // Persistent preferences & records
      const savedScores = safeStorageGet('serpent_highscores_v1', {});
      this.highScores = Object.assign(
        {
          arcade: 0,
          classic: 0,
          portals: 0,
          labyrinth: 0,
          duel: 0,
          gauntlet: 0
        },
        savedScores && typeof savedScores === 'object' ? savedScores : {}
      );
      this.unlockedAchievements = new Set(safeStorageGet('serpent_achievements_v1', []));
      const savedGhosts = safeStorageGet('serpent_ghosts_v1', {});
      this.savedGhosts = savedGhosts && typeof savedGhosts === 'object' ? savedGhosts : {};

      const savedGhostPref = safeStorageGet('serpent_ghost_enabled_v1', true);
      this.ghostEnabled = savedGhostPref !== false;

      const savedSkin = safeStorageGet('serpent_skin_v1', 'classic');
      this.skinId = VALID_SKINS.includes(savedSkin) ? savedSkin : 'classic';
      const savedTried = safeStorageGet('serpent_tried_skins_v1', [this.skinId]);
      this.triedSkins = new Set(Array.isArray(savedTried) ? savedTried : [this.skinId]);

      // Configuration
      this.modeId = 'arcade';
      this.sizeId = 'standard';
      this.speedId = 'classic';
      this.arenaIndex = 0;

      // Daily Seeded Challenge
      this.dailyMode = false;
      this.dailyDateStr = getTodayDateStr();
      this._rng = null;

      // Runtime state
      // 'title' (AI playing in background), 'playing', 'paused', 'gameover'
      this.phase = 'title';
      this.aiControlled = true;
      this.aiAutoMode = false; // User-toggled autopilot during gameplay

      // Initialize board & state
      this.resetRun({ keepPhase: 'title', aiControlled: true });
    }

    get mode() {
      return MODES[this.modeId] || MODES.arcade;
    }

    get sizeConfig() {
      return BOARD_SIZES[this.sizeId] || BOARD_SIZES.standard;
    }

    get speedConfig() {
      return SPEED_PRESETS[this.speedId] || SPEED_PRESETS.classic;
    }

    setMode(modeId) {
      if (!MODES[modeId]) return;
      this.modeId = modeId;
      if (this.phase === 'title') {
        this.resetRun({ keepPhase: 'title', aiControlled: true });
      }
    }

    setBoardSize(sizeId) {
      if (!BOARD_SIZES[sizeId]) return;
      this.sizeId = sizeId;
      if (this.phase === 'title') {
        this.resetRun({ keepPhase: 'title', aiControlled: true });
      }
    }

    setSpeed(speedId) {
      if (!SPEED_PRESETS[speedId]) return;
      this.speedId = speedId;
    }

    setDailyMode(enabled) {
      this.dailyMode = Boolean(enabled);
      if (!this.dailyDateStr) this.dailyDateStr = getTodayDateStr();
      if (this.phase === 'title') {
        this.resetRun({ keepPhase: 'title', aiControlled: true });
      }
    }

    setGhostEnabled(enabled) {
      this.ghostEnabled = Boolean(enabled);
      safeStorageSet('serpent_ghost_enabled_v1', this.ghostEnabled);
      if (!this.ghostEnabled) {
        this.ghostTrail = [];
      } else {
        this._updateGhostTrail();
      }
    }

    setSkin(id) {
      if (!VALID_SKINS.includes(id)) return;
      this.skinId = id;
      safeStorageSet('serpent_skin_v1', id);
      this.triedSkins.add(id);
      safeStorageSet('serpent_tried_skins_v1', Array.from(this.triedSkins));
      if (this.triedSkins.size >= 3) {
        this._unlockAchievement('skin_collector', { allowOutsidePlaying: true });
      }
    }

    _rand() {
      return this._rng ? this._rng() : Math.random();
    }

    _panX(x) {
      if (!this.cols) return 0;
      return Math.max(-1, Math.min(1, ((x + 0.5) / this.cols) * 2 - 1));
    }

    _syncAudioMusic() {
      if (!this.audio || typeof this.audio.updateMusicState !== 'function') return;
      const progress = Math.min(1, this.applesEaten / 40);
      const intensity = Math.min(
        1,
        progress * 0.5 +
          (this.feverActive ? 0.45 : 0) +
          (this.dashHeld ? 0.18 : 0) +
          Math.max(0, (this.wave || 1) - 1) * 0.12
      );
      this.audio.updateMusicState({
        playing: this.phase === 'playing',
        paused: this.phase === 'paused',
        combo: this.mode.comboEnabled ? this.comboMultiplier : 1,
        fever: Boolean(this.feverActive),
        frost: this.effects ? this.effects.frost > 0 : false,
        intensity
      });
    }

    resetRun(opts) {
      const options = opts || {};
      const sz = this.sizeConfig;
      this.cols = sz.cols;
      this.rows = sz.rows;

      this.phase = options.keepPhase || 'playing';
      this.aiControlled = options.aiControlled !== undefined ? options.aiControlled : this.aiAutoMode;

      // Seed deterministic PRNG for Daily Seeded Challenge
      if (!this.dailyDateStr) this.dailyDateStr = getTodayDateStr();
      if (this.dailyMode) {
        const seedKey = this.dailyDateStr + '|' + this.modeId + '|' + this.sizeId;
        this._dailySeed = hashStringToSeed(seedKey);
        this._rng = mulberry32(this._dailySeed);
      } else {
        this._dailySeed = 0;
        this._rng = null;
      }

      // Walls (Labyrinth mode)
      this.walls = [];
      this.wallSet = new Set();
      this.arenaName = '';
      if (this.mode.wallsEnabled) {
        this._generateLabyrinth();
      }

      // Initial snake placement: dead center facing right, length 4
      const cx = Math.floor(this.cols / 2);
      const cy = Math.floor(this.rows / 2);
      this.segments = [
        { x: cx, y: cy },
        { x: cx - 1, y: cy },
        { x: cx - 2, y: cy },
        { x: cx - 3, y: cy }
      ];
      this.prevSegments = this.segments.map((s) => ({ x: s.x, y: s.y }));
      this.prevGrew = false;
      this.prevTrimmed = false;

      // Junction metadata for seamless portal / wrap rendering
      this.portalHistory = [];

      this.dir = { x: 1, y: 0 };
      this.prevDir = { x: 1, y: 0 };
      this.inputQueue = [];
      this.pendingGrowth = 0;

      // Timing, Interpolation & Impact Hit-Stop
      this.tickAccum = 0;
      this.tickProgress = 1; // 0..1 sub-tick visual interpolation
      this.elapsedMs = 0;
      this.hitStopMs = 0;
      this.inGrace = false;
      this.graceElapsed = 0;
      this.graceDir = null;

      // Dash / Overdrive
      this.dashHeld = false;
      this.dashTrailTimer = 0;

      // Scoring & Combos
      this.score = 0;
      this.displayScore = 0;
      this.initialBest = this.getHighScore();
      this.comboCount = 0;
      this.comboMultiplier = 1;
      this.comboTimer = 0;
      this.comboMaxMs = 4600;
      this.peakCombo = 1;
      this.newRecordTriggered = false;
      this.newRecordBannerMs = 0;

      // Apex Fever System (active when mode.comboEnabled)
      this.fever = 0;
      this.feverActive = false;
      this.feverTimer = 0;
      this.feverMaxMs = 7000;
      this.feversTriggered = 0;

      // Graze Sparks
      this.grazeCount = 0;
      this._grazeCooldownTicks = 0;

      // Gauntlet Boss Waves & Telegraphed Hazards
      this.wave = 1;
      this.hazards = [];
      this.activeHazardSet = new Set();
      this._gauntletHazardTimerMs = 6800;

      // Extra Foods (Fever Frenzy bonus apples + Gauntlet fleeing golden orbs)
      this.extraFoods = [];

      // Rival Duel Serpent
      this.rival = null;
      this.rivalTakedowns = 0;

      // Telemetry & Sparkline History
      this.applesEaten = 0;
      this.specialsEaten = 0;
      this.portalsUsed = 0;
      this.closeCalls = 0;
      this.tilesMoved = 0;
      this.deathReason = '';
      this.deathPoint = null;
      this.boardWin = false;
      this.scoreHistory = [{ tSec: 0, score: 0 }];
      this._nextHistorySampleMs = 2000;

      // Personal Best Ghost Recording & Playback
      this.currentGhost = [cx, cy];
      this.ghostTick = 0;
      this._playbackGhost = !this.dailyMode && this.phase === 'playing'
        ? this._decodeGhost(this.savedGhosts[this.modeId])
        : null;
      this.ghostTrail = [];
      this._updateGhostTrail();

      // Active timed effects (ms remaining)
      this.effects = {
        frost: 0,
        volt: 0,
        phase: 0
      };

      // Food & Specials
      this.food = null;
      this.specialFood = null;
      this.applesUntilSpecial = 3;

      // Portals
      this.portals = [];
      this.applesUntilPortalMove = 5;
      this.pendingPortalRelocate = false;
      if (this.mode.portalsEnabled) {
        this._spawnPortals();
      }

      // Visual juice pools
      this.particles = [];
      this.ripples = [];
      this.popups = [];
      this.boluses = [];
      this.shake = { x: 0, y: 0, power: 0 };
      this.flash = { color: null, alpha: 0 };
      this.waterRippleTimer = 0;
      this.tonguePhase = 0;
      this.mouthOpen = 0;

      // Newly unlocked achievements during this run
      this.runUnlocks = [];

      // Spawn Rival before food so food never overlaps rival
      if (this.mode.rivalEnabled) {
        this._initRival();
      }

      this._spawnMainFood();
      this._syncAudioMusic();

      if (this.cb.onStateChange) this.cb.onStateChange(this);
    }

    startNewGame(opts) {
      const auto = opts && opts.aiAutoMode ? true : false;
      this.aiAutoMode = auto;
      this.resetRun({ keepPhase: 'playing', aiControlled: auto });
    }

    togglePause() {
      if (this.phase === 'playing') {
        this.phase = 'paused';
        this.dashHeld = false;
        if (this.audio && typeof this.audio.playClick === 'function') this.audio.playClick();
        this._syncAudioMusic();
        if (this.cb.onStateChange) this.cb.onStateChange(this);
      } else if (this.phase === 'paused') {
        this.phase = 'playing';
        if (this.audio && typeof this.audio.playClick === 'function') this.audio.playClick();
        this._syncAudioMusic();
        if (this.cb.onStateChange) this.cb.onStateChange(this);
      }
    }

    toggleAIAutopilot() {
      if (this.phase === 'title') {
        this.startNewGame({ aiAutoMode: true });
        return true;
      }
      if (this.phase === 'gameover') {
        this.startNewGame({ aiAutoMode: true });
        return true;
      }
      this.aiAutoMode = !this.aiAutoMode;
      this.aiControlled = this.aiAutoMode;
      this.inputQueue = [];
      this.dashHeld = false;
      if (this.audio && typeof this.audio.playClick === 'function') this.audio.playClick();
      if (this.cb.onStateChange) this.cb.onStateChange(this);
      return this.aiAutoMode;
    }

    returnToTitle() {
      this.aiAutoMode = false;
      this.resetRun({ keepPhase: 'title', aiControlled: true });
    }

    setDash(active) {
      if (!this.mode.dashEnabled || this.phase !== 'playing' || this.aiControlled) {
        this.dashHeld = false;
        return;
      }
      this.dashHeld = Boolean(active);
    }

    getHighScore(modeId) {
      return this.highScores[modeId || this.modeId] || 0;
    }

    getCurrentTickMs() {
      const cfg = this.speedConfig;
      // Smooth diminishing ramp so the game gets thrillingly brisk without feeling erratic
      const progress = Math.min(1, this.applesEaten / 48);
      let ms = cfg.baseMs - (cfg.baseMs - cfg.minMs) * Math.pow(progress, 0.78);

      if (this.phase === 'title') {
        ms = Math.max(ms, 95);
      }

      if (this.effects.frost > 0) {
        ms *= 1.54;
      }
      if (this.feverActive && !this.effects.frost) {
        ms *= 0.92;
      }
      if (this.dashHeld && this.mode.dashEnabled && !this.aiControlled) {
        ms /= 1.58;
      }
      return Math.max(38, ms);
    }

    queueDirection(dx, dy) {
      if (this.phase === 'title') {
        this.startNewGame({ aiAutoMode: false });
        if (!(dx === -this.dir.x && dy === -this.dir.y) && !(dx === this.dir.x && dy === this.dir.y)) {
          this.inputQueue.push({ x: dx, y: dy });
        }
        return true;
      }

      if (this.phase !== 'playing') return false;

      // If user manually steers while AI Autopilot was on, seamlessly hand control back!
      if (this.aiControlled) {
        this.aiAutoMode = false;
        this.aiControlled = false;
        if (this.cb.onStateChange) this.cb.onStateChange(this);
      }

      // Coyote Grace Rescue: if poised on collision edge, let any safe non-reverse turn save us immediately!
      if (this.inGrace) {
        if (dx === -this.dir.x && dy === -this.dir.y) return false;
        const test = this._evaluateStep({ x: dx, y: dy });
        if (!test.fatal) {
          this.inGrace = false;
          this.graceElapsed = 0;
          this.inputQueue = [{ x: dx, y: dy }];
          this.closeCalls++;
          if (this.mode.comboEnabled) {
            let bonus = 15 * this.comboMultiplier;
            if (this.feverActive) bonus *= 3;
            this.score += bonus;
            this._addFever(20);
            this._checkHighScore();
            this._addPopup(this.segments[0].x + 0.5, this.segments[0].y, 'CLOSE CALL!', '+' + bonus, '#38bdf8', 1.05);
          } else {
            this._addPopup(this.segments[0].x + 0.5, this.segments[0].y, 'NICE SAVE!', '', '#38bdf8', 0.95);
          }
          if (this.audio && typeof this.audio.playCloseCall === 'function') {
            this.audio.playCloseCall(this._panX(this.segments[0].x));
          }
          this._unlockAchievement('close_call');
          this._stepTick();
          this.tickAccum = 0;
          this.tickProgress = 0;
          return true;
        }
        return false;
      }

      const last = this.inputQueue.length > 0 ? this.inputQueue[this.inputQueue.length - 1] : this.dir;
      if (dx === last.x && dy === last.y) return false;
      if (dx === -last.x && dy === -last.y) return false;

      if (this.inputQueue.length < 3) {
        this.inputQueue.push({ x: dx, y: dy });
      } else {
        this.inputQueue[2] = { x: dx, y: dy };
      }
      return true;
    }

    update(dtMs) {
      // Clamp large frame jumps (e.g. tab switch)
      const dt = Math.min(Math.max(0, dtMs), 50);

      this._syncAudioMusic();

      if (this.phase === 'paused') return;

      // Impact hit-stop freeze (drains before ticking!)
      if (this.hitStopMs > 0) {
        this.hitStopMs = Math.max(0, this.hitStopMs - dt);
        this._updateJuice(dt * 0.35);
        return;
      }

      this._updateJuice(dt);

      if (this.phase === 'gameover') {
        this.displayScore += (this.score - this.displayScore) * Math.min(1, dt * 0.018);
        if (Math.abs(this.score - this.displayScore) < 0.5) this.displayScore = this.score;
        return;
      }

      // Live gameplay elapsed time & 2-second score sparkline sampling
      if (this.phase === 'playing') {
        this.elapsedMs += dt;
        while (this.elapsedMs >= this._nextHistorySampleMs) {
          this.scoreHistory.push({
            tSec: Math.round((this._nextHistorySampleMs / 1000) * 10) / 10,
            score: this.score
          });
          this._nextHistorySampleMs += 2000;
          if (this.scoreHistory.length > 600) {
            this.scoreHistory.shift();
          }
        }
      }

      // Rolling HUD score animation
      this.displayScore += (this.score - this.displayScore) * Math.min(1, dt * 0.024);
      if (Math.abs(this.score - this.displayScore) < 0.5) this.displayScore = this.score;

      // Update active banners
      if (this.newRecordBannerMs > 0) {
        this.newRecordBannerMs = Math.max(0, this.newRecordBannerMs - dt);
      }

      // Apex Fever active countdown
      if (this.feverActive) {
        this.feverTimer = Math.max(0, this.feverTimer - dt);
        this.fever = (this.feverTimer / this.feverMaxMs) * 100;
        if (this.feverTimer <= 0) {
          this.feverActive = false;
          this.fever = 0;
          // Dissolve remaining non-fleeing frenzy apples cleanly
          for (let i = this.extraFoods.length - 1; i >= 0; i--) {
            const ef = this.extraFoods[i];
            if (!ef.fleeing) {
              this._spawnParticles(ef.x + 0.5, ef.y + 0.5, '#facc15', 8, 2.0);
              this.extraFoods.splice(i, 1);
            }
          }
        }
      }

      // Combo decay (slower while Frost, Fever, or Dash is active)
      if (this.comboTimer > 0) {
        let decayRate = 1;
        if (this.effects.frost > 0) decayRate *= 0.5;
        if (this.feverActive) decayRate *= 0.6;
        if (this.dashHeld) decayRate *= 0.72;
        this.comboTimer = Math.max(0, this.comboTimer - dt * decayRate);
        if (this.comboTimer === 0) {
          this.comboCount = 0;
          this.comboMultiplier = 1;
        }
      }

      // Power-up timers
      for (const k of ['frost', 'volt', 'phase']) {
        if (this.effects[k] > 0) {
          this.effects[k] = Math.max(0, this.effects[k] - dt);
        }
      }

      // Special fruit expiry
      if (this.specialFood) {
        this.specialFood.remainingMs -= dt;
        if (this.specialFood.remainingMs <= 0) {
          this._spawnParticles(this.specialFood.x + 0.5, this.specialFood.y + 0.5, '#cbd5e1', 8, 1.5);
          this.specialFood = null;
        }
      }

      // Extra foods expiry (fleeing orbs & timed bonus apples)
      for (let i = this.extraFoods.length - 1; i >= 0; i--) {
        const ef = this.extraFoods[i];
        if (ef.remainingMs !== undefined && ef.remainingMs !== null) {
          ef.remainingMs -= dt;
          if (ef.remainingMs <= 0) {
            this._spawnParticles(ef.x + 0.5, ef.y + 0.5, ef.fleeing ? '#facc15' : '#cbd5e1', 8, 1.8);
            this.extraFoods.splice(i, 1);
          }
        }
      }

      // Gauntlet hazards lifecycle (warn -> active -> dissolve) & periodic spawns
      if (this.mode.gauntletEnabled) {
        this._updateGauntletHazards(dt);
      }

      // Rival animations & respawn countdown
      if (this.rival) {
        if (this.rival.alive) {
          this.rival.tonguePhase += dt * 0.008;
        } else {
          this.rival.respawnMs = Math.max(0, this.rival.respawnMs - dt);
          if (this.rival.respawnMs <= 0) {
            this._attemptRivalRespawn();
          }
        }
      }

      // Animate snake tongue & anticipatory jaw open near any food
      this.tonguePhase += dt * 0.008;
      const head = this.segments[0];
      let targetMouth = 0;
      if (head) {
        const checkFood = (f) => {
          if (!f) return false;
          const dx = f.x - head.x;
          const dy = f.y - head.y;
          const dist = Math.abs(dx) + Math.abs(dy);
          return dist <= 2 && dx * this.dir.x + dy * this.dir.y > 0;
        };
        if (checkFood(this.food) || checkFood(this.specialFood)) {
          targetMouth = 1;
        } else {
          for (let i = 0; i < this.extraFoods.length; i++) {
            if (checkFood(this.extraFoods[i])) {
              targetMouth = 1;
              break;
            }
          }
        }
      }
      this.mouthOpen += (targetMouth - this.mouthOpen) * Math.min(1, dt * 0.02);

      // Subtle dash particles & ambient water ripples
      if ((this.dashHeld || this.feverActive) && this.phase === 'playing') {
        this.dashTrailTimer += dt;
        if (this.dashTrailTimer > 42 && this.segments.length > 1) {
          this.dashTrailTimer = 0;
          const tail = this.segments[this.segments.length - 1];
          this._spawnParticles(
            tail.x + 0.5,
            tail.y + 0.5,
            this.feverActive ? '#facc15' : null,
            2,
            1.1,
            'dash'
          );
        }
      }

      this.waterRippleTimer += dt;
      if (this.waterRippleTimer > 280 && head) {
        this.waterRippleTimer = 0;
        this.ripples.push({
          x: head.x + 0.5,
          y: head.y + 0.5,
          r: 0.2,
          maxR: 1.75,
          color: null,
          isAmbient: true,
          life: 0,
          maxLife: 760
        });
      }

      // Grace window countdown
      if (this.inGrace) {
        this.graceElapsed += dt;
        if (this.graceElapsed >= this.mode.graceMs) {
          this.inGrace = false;
          this._triggerCrash(this.graceReason || 'Collision');
        }
        return;
      }

      // Advance deterministic grid ticks
      const tickMs = this.getCurrentTickMs();
      this.tickAccum += dt;

      let safetySteps = 0;
      while (this.tickAccum >= tickMs && safetySteps < 3) {
        this.tickAccum -= tickMs;
        safetySteps++;
        const alive = this._stepTick();
        if (!alive || this.inGrace || this.hitStopMs > 0) {
          this.tickAccum = 0;
          this.tickProgress = 1;
          break;
        }
      }

      if (!this.inGrace && this.phase !== 'gameover') {
        this.tickProgress = Math.min(1, Math.max(0, this.tickAccum / tickMs));
      }
    }

    _evaluateStep(dir) {
      const head = this.segments[0];
      let nx = head.x + dir.x;
      let ny = head.y + dir.y;
      let wrapped = false;
      let warped = null;

      // Outer walls check
      if (nx < 0 || nx >= this.cols || ny < 0 || ny >= this.rows) {
        if (this.effects.phase > 0) {
          nx = (nx + this.cols) % this.cols;
          ny = (ny + this.rows) % this.rows;
          wrapped = true;
        } else {
          return { fatal: true, reason: 'Hit the arena wall', nx, ny };
        }
      }

      // Labyrinth obstacle walls check
      const nk = cellKey(nx, ny, this.cols);
      if (this.wallSet.has(nk)) {
        return { fatal: true, reason: 'Crashed into labyrinth wall', nx, ny };
      }

      // Active Gauntlet hazard barriers check (warn hazards are non-lethal!)
      if (this.activeHazardSet.has(nk)) {
        return { fatal: true, reason: 'Hit an energy barrier', nx, ny };
      }

      // Portal check
      if (this.portals.length === 2) {
        const [pA, pB] = this.portals;
        if (nx === pA.x && ny === pA.y) {
          const ex = pB.x + dir.x;
          const ey = pB.y + dir.y;
          const ek = cellKey(ex, ey, this.cols);
          if (
            ex < 0 ||
            ex >= this.cols ||
            ey < 0 ||
            ey >= this.rows ||
            this.wallSet.has(ek) ||
            this.activeHazardSet.has(ek)
          ) {
            return { fatal: true, reason: 'Portal exit obstructed', nx: ex, ny: ey };
          }
          warped = { enter: pA, exit: pB };
          nx = ex;
          ny = ey;
        } else if (nx === pB.x && ny === pB.y) {
          const ex = pA.x + dir.x;
          const ey = pA.y + dir.y;
          const ek = cellKey(ex, ey, this.cols);
          if (
            ex < 0 ||
            ex >= this.cols ||
            ey < 0 ||
            ey >= this.rows ||
            this.wallSet.has(ek) ||
            this.activeHazardSet.has(ek)
          ) {
            return { fatal: true, reason: 'Portal exit obstructed', nx: ex, ny: ey };
          }
          warped = { enter: pB, exit: pA };
          nx = ex;
          ny = ey;
        }
      }

      // Rival serpent collision check (player hitting rival -> player crashes)
      if (this.rival && this.rival.alive) {
        for (let i = 0; i < this.rival.segments.length; i++) {
          if (this.rival.segments[i].x === nx && this.rival.segments[i].y === ny) {
            return { fatal: true, reason: 'Collided with rival serpent', nx, ny };
          }
        }
      }

      // Self-collision check (tail vacates unless pendingGrowth > 0)
      const checkLen = this.pendingGrowth > 0 ? this.segments.length : this.segments.length - 1;
      for (let i = 0; i < checkLen; i++) {
        if (this.segments[i].x === nx && this.segments[i].y === ny) {
          return { fatal: true, reason: 'Collided with own tail', nx, ny };
        }
      }

      return { fatal: false, nx, ny, wrapped, warped };
    }

    _stepTick() {
      // Determine direction for this tick
      let nextDir = this.dir;
      if (this.aiControlled && global.SerpentAI) {
        nextDir = global.SerpentAI.chooseDirection(this);
      } else if (this.inputQueue.length > 0) {
        nextDir = this.inputQueue.shift();
      }

      const turned = nextDir.x !== this.dir.x || nextDir.y !== this.dir.y;
      const step = this._evaluateStep(nextDir);

      if (step.fatal) {
        if (this.phase === 'title') {
          this.resetRun({ keepPhase: 'title', aiControlled: true });
          return false;
        }

        // Trigger Coyote Grace Forgiveness window for human players
        if (!this.aiControlled && this.mode.graceMs > 0) {
          this.inGrace = true;
          this.graceElapsed = 0;
          this.graceReason = step.reason;
          this.tickProgress = 1;
          return false;
        }

        this._triggerCrash(step.reason);
        return false;
      }

      // Commit direction & snapshot previous positions for smooth sub-cell interpolation
      this.prevDir = { x: this.dir.x, y: this.dir.y };
      this.dir = { x: nextDir.x, y: nextDir.y };
      this.prevSegments = this.segments.map((s) => ({ x: s.x, y: s.y }));
      this.prevTrimmed = false;

      if (turned && !this.aiControlled && this.phase === 'playing' && this.audio && typeof this.audio.playTurn === 'function') {
        this.audio.playTurn();
      }

      // Advance snake segments
      this.segments.unshift({ x: step.nx, y: step.ny });
      if (this.pendingGrowth > 0) {
        this.pendingGrowth--;
        this.prevGrew = true;
      } else {
        this.segments.pop();
        this.prevGrew = false;
      }

      this.tilesMoved++;

      // Record PB ghost coord & advance playback trail
      const head = this.segments[0];
      this.ghostTick++;
      if (!this.aiControlled && this.phase === 'playing' && this.currentGhost.length < 3000) {
        this.currentGhost.push(head.x, head.y);
      }
      this._updateGhostTrail();

      // Advance digesting bolus waves down the spine
      for (let i = this.boluses.length - 1; i >= 0; i--) {
        this.boluses[i].dist += 1;
        if (this.boluses[i].dist >= this.segments.length - 1) {
          this.boluses.splice(i, 1);
        }
      }

      // Handle portal warp effects
      if (step.warped) {
        this.portalsUsed++;
        this._addShake(3.2);
        this._spawnRipple(step.warped.enter.x + 0.5, step.warped.enter.y + 0.5, '#22d3ee', 2.8);
        this._spawnRipple(step.warped.exit.x + 0.5, step.warped.exit.y + 0.5, '#e879f9', 3.4);
        this._spawnParticles(step.warped.exit.x + 0.5, step.warped.exit.y + 0.5, '#e879f9', 14, 3.6);
        if (this.phase === 'playing') {
          if (this.audio && typeof this.audio.playPortal === 'function') {
            this.audio.playPortal(this._panX(step.warped.exit.x));
          }
          if (this.portalsUsed >= 5) this._unlockAchievement('portal_jumper');
        }
      } else if (step.wrapped) {
        this._spawnRipple(step.nx + 0.5, step.ny + 0.5, '#fb923c', 2.4);
        this._spawnParticles(step.nx + 0.5, step.ny + 0.5, '#fb923c', 10, 2.8);
      }

      // Apex Fever subtle magnetic pull (1-step pull toward head when apple within Manhattan dist 2)
      if (this.feverActive) {
        this._applyFeverMagnet(head);
      }

      // Check food consumption (main apple, special fruit, extra foods)
      if (this.food && head.x === this.food.x && head.y === this.food.y) {
        this._consumeMainFood();
        if (this.phase === 'gameover') return false;
      }
      if (this.specialFood && head.x === this.specialFood.x && head.y === this.specialFood.y) {
        this._consumeSpecialFood();
      }
      for (let i = this.extraFoods.length - 1; i >= 0; i--) {
        const ef = this.extraFoods[i];
        if (head.x === ef.x && head.y === ef.y) {
          this.extraFoods.splice(i, 1);
          this._consumeExtraFood(ef);
        }
      }

      // Check high-speed near-miss Graze Sparks
      this._checkGrazeSparks(head);

      // Advance fleeing Gauntlet golden orbs every 3 ticks
      this._stepFleeingOrbs(head);

      // Advance Rival serpent in Duel mode (synchronized with tickProgress!)
      if (this.rival && this.rival.alive) {
        this._stepRivalTick();
      }

      // If portals need relocating, wait until snake is not straddling a portal
      if (this.pendingPortalRelocate && !this._isStraddlingPortal()) {
        this.pendingPortalRelocate = false;
        this._spawnPortals();
      }

      return true;
    }

    _applyFeverMagnet(head) {
      const pullFood = (item) => {
        if (!item || item.fleeing) return;
        const dx = head.x - item.x;
        const dy = head.y - item.y;
        const dist = Math.abs(dx) + Math.abs(dy);
        if (dist <= 0 || dist > 2) return;

        const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
        const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
        const candidates = [];
        if (Math.abs(dx) >= Math.abs(dy)) {
          if (stepX !== 0) candidates.push({ x: item.x + stepX, y: item.y });
          if (stepY !== 0) candidates.push({ x: item.x, y: item.y + stepY });
        } else {
          if (stepY !== 0) candidates.push({ x: item.x, y: item.y + stepY });
          if (stepX !== 0) candidates.push({ x: item.x + stepX, y: item.y });
        }

        for (let i = 0; i < candidates.length; i++) {
          const c = candidates[i];
          if (c.x < 0 || c.x >= this.cols || c.y < 0 || c.y >= this.rows) continue;
          // Pulling straight onto snake head is always valid (instant gulp!)
          if (c.x === head.x && c.y === head.y) {
            this._spawnParticles(item.x + 0.5, item.y + 0.5, '#facc15', 5, 2.2);
            item.x = c.x;
            item.y = c.y;
            return;
          }
          const ck = cellKey(c.x, c.y, this.cols);
          if (this.wallSet.has(ck) || this.activeHazardSet.has(ck)) continue;
          let blocked = false;
          for (let s = 1; s < this.segments.length; s++) {
            if (this.segments[s].x === c.x && this.segments[s].y === c.y) {
              blocked = true;
              break;
            }
          }
          if (!blocked && this.rival && this.rival.alive) {
            for (let s = 0; s < this.rival.segments.length; s++) {
              if (this.rival.segments[s].x === c.x && this.rival.segments[s].y === c.y) {
                blocked = true;
                break;
              }
            }
          }
          if (!blocked && this.food && this.food !== item && this.food.x === c.x && this.food.y === c.y) blocked = true;
          if (!blocked && this.specialFood && this.specialFood.x === c.x && this.specialFood.y === c.y) blocked = true;
          if (!blocked) {
            for (let j = 0; j < this.extraFoods.length; j++) {
              if (this.extraFoods[j] !== item && this.extraFoods[j].x === c.x && this.extraFoods[j].y === c.y) {
                blocked = true;
                break;
              }
            }
          }
          if (!blocked) {
            for (let p = 0; p < this.portals.length; p++) {
              if (this.portals[p].x === c.x && this.portals[p].y === c.y) {
                blocked = true;
                break;
              }
            }
          }
          if (!blocked) {
            this._spawnParticles(item.x + 0.5, item.y + 0.5, '#facc15', 4, 1.8);
            item.x = c.x;
            item.y = c.y;
            return;
          }
        }
      };

      pullFood(this.food);
      for (let i = 0; i < this.extraFoods.length; i++) {
        pullFood(this.extraFoods[i]);
      }
    }

    _checkGrazeSparks(head) {
      if (this._grazeCooldownTicks > 0) {
        this._grazeCooldownTicks--;
      }
      if (!this.dashHeld && !this.feverActive) return;
      if (this._grazeCooldownTicks > 0) return;

      // Two cells perpendicular to current travel direction (moving parallel 1 cell adjacent)
      const sides = [
        { x: head.x - this.dir.y, y: head.y + this.dir.x },
        { x: head.x + this.dir.y, y: head.y - this.dir.x }
      ];

      let grazed = null;
      for (let s = 0; s < sides.length; s++) {
        const lx = sides[s].x;
        const ly = sides[s].y;

        // 1. Outer arena wall
        if (lx < 0 || lx >= this.cols || ly < 0 || ly >= this.rows) {
          grazed = sides[s];
          break;
        }
        const lk = cellKey(lx, ly, this.cols);
        // 2. Labyrinth or active hazard wall
        if (this.wallSet.has(lk) || this.activeHazardSet.has(lk)) {
          grazed = sides[s];
          break;
        }
        // 3. Rival serpent body
        if (this.rival && this.rival.alive) {
          let hitRival = false;
          for (let i = 0; i < this.rival.segments.length; i++) {
            if (this.rival.segments[i].x === lx && this.rival.segments[i].y === ly) {
              hitRival = true;
              break;
            }
          }
          if (hitRival) {
            grazed = sides[s];
            break;
          }
        }
        // 4. Own body (segments index >= 3)
        let hitBody = false;
        for (let i = 3; i < this.segments.length; i++) {
          if (this.segments[i].x === lx && this.segments[i].y === ly) {
            hitBody = true;
            break;
          }
        }
        if (hitBody) {
          grazed = sides[s];
          break;
        }
      }

      if (!grazed) return;

      this._grazeCooldownTicks = 2; // Throttled to once per 2 ticks
      this.grazeCount++;

      const sparkX = (head.x + grazed.x) * 0.5 + 0.5;
      const sparkY = (head.y + grazed.y) * 0.5 + 0.5;
      this._spawnParticles(sparkX, sparkY, null, 6, 2.7, 'graze');

      if (this.phase === 'playing') {
        let pts = 5 * (this.mode.comboEnabled ? this.comboMultiplier : 1);
        if (this.feverActive) pts *= 3;
        if (this.effects.volt > 0) pts *= 2;
        this.score += pts;
        this._addFever(4);
        this._addPopup(sparkX, sparkY - 0.15, '+' + pts, 'GRAZE', '#38bdf8', 0.78);

        if (this.audio && typeof this.audio.playGraze === 'function') {
          this.audio.playGraze(this._panX(head.x));
        }
        this._checkHighScore();
        this._checkMilestones();
      }
    }

    _addFever(amount) {
      if (!this.mode.comboEnabled || this.feverActive) return;
      this.fever = Math.min(100, this.fever + amount);
      if (this.fever >= 100) {
        this._triggerFever();
      }
    }

    _triggerFever() {
      this.fever = 100;
      this.feverActive = true;
      this.feverTimer = this.feverMaxMs;
      this.feversTriggered++;
      this.hitStopMs = Math.max(this.hitStopMs, 40);

      const h = this.segments[0] || { x: Math.floor(this.cols / 2), y: Math.floor(this.rows / 2) };
      this.flash = { color: '#facc15', alpha: 0.34 };
      this._addShake(5.4);
      this._spawnRipple(h.x + 0.5, h.y + 0.5, '#facc15', 4.8);
      this._spawnParticles(h.x + 0.5, h.y + 0.5, '#facc15', 26, 4.8);
      this._addPopup(h.x + 0.5, Math.max(1.5, h.y - 0.4), 'APEX FEVER ×3!', 'APPLE FRENZY', '#facc15', 1.38);

      // Spawn 2 bonus frenzy apples (3 simultaneous apples on board!)
      this._spawnExtraApple();
      this._spawnExtraApple();

      if (this.phase === 'playing') {
        if (this.audio && typeof this.audio.playFeverStart === 'function') {
          this.audio.playFeverStart();
        }
        this._unlockAchievement('fever_ignite');
      }
    }

    _consumeAppleBase(fx, fy) {
      this.applesEaten++;
      this.pendingGrowth += 1;

      // Update combo chain
      let mult = 1;
      if (this.mode.comboEnabled) {
        if (this.comboTimer > 0) {
          this.comboCount++;
        } else {
          this.comboCount = 1;
        }
        const levelIdx = Math.min(COMBO_LEVELS.length - 1, this.comboCount - 1);
        this.comboMultiplier = COMBO_LEVELS[levelIdx];
        this.peakCombo = Math.max(this.peakCombo, this.comboMultiplier);
        const sizeBonus = this.sizeId === 'grand' ? 1100 : this.sizeId === 'standard' ? 400 : 0;
        this.comboMaxMs = 4400 + sizeBonus;
        this.comboTimer = this.comboMaxMs;
        mult = this.comboMultiplier;
      }

      let pts = 10 * mult;
      if (this.feverActive) pts *= 3;
      if (this.effects.volt > 0) pts *= 2;
      const dashBonus = this.dashHeld && this.mode.dashEnabled && !this.aiControlled;
      if (dashBonus) pts = Math.round(pts * 1.5);

      this.score += pts;

      // Juice
      this.boluses.push({ dist: 0, color: this.feverActive ? 'golden' : 'apple' });
      this._spawnParticles(fx + 0.5, fy + 0.5, null, 14 + Math.min(12, mult * 2), 3.4, 'apple');
      this._spawnRipple(fx + 0.5, fy + 0.5, null, 2.8 + mult * 0.28, 'apple');
      this._addShake(1.6 + Math.min(2.4, mult * 0.35));

      const sub = this.feverActive
        ? 'FEVER ×3!'
        : dashBonus
          ? 'OVERDRIVE!'
          : mult > 1
            ? '×' + mult + ' COMBO'
            : '';
      this._addPopup(fx + 0.5, fy + 0.3, '+' + pts, sub, null, mult >= 4 || this.feverActive ? 1.15 : 0.95);

      // Charge Apex Fever (before milestone checks so Fever ignite happens right away)
      if (this.mode.comboEnabled) {
        this._addFever(14 + mult * 3);
      }

      if (this.phase === 'playing') {
        if (this.audio && typeof this.audio.playEat === 'function') {
          this.audio.playEat(
            this.mode.comboEnabled ? this.comboCount : (this.applesEaten % 5) + 1,
            this._panX(fx)
          );
        }
        if (dashBonus && mult >= 4) {
          this._unlockAchievement('combo_speed');
        }
        this._checkHighScore();
        this._checkMilestones();
      }

      // Gauntlet boss-wave progression & periodic fleeing orb
      if (this.mode.gauntletEnabled) {
        this._onGauntletAppleEaten();
      }

      // Portal relocation cadence
      if (this.mode.portalsEnabled) {
        this.applesUntilPortalMove--;
        if (this.applesUntilPortalMove <= 0) {
          this.applesUntilPortalMove = 5;
          this.pendingPortalRelocate = true;
        }
      }

      // Special fruit cadence
      if (this.mode.specialsEnabled && !this.specialFood) {
        this.applesUntilSpecial--;
        if (this.applesUntilSpecial <= 0) {
          this.applesUntilSpecial = 3 + Math.floor(this._rand() * 3);
          this._spawnSpecialFood();
        }
      }
    }

    _consumeMainFood() {
      const fx = this.food.x;
      const fy = this.food.y;
      this.food = null;

      this._consumeAppleBase(fx, fy);

      // Spawn next main apple (or celebrate full-board victory!)
      const spawned = this._spawnMainFood();
      if (!spawned && this.phase === 'playing') {
        this.boardWin = true;
        this._triggerCrash('PERFECT BOARD CLEAR!');
      }
    }

    _consumeExtraFood(ef) {
      if (ef.fleeing) {
        // Caught a fleeing golden bonus orb!
        this.specialsEaten++;
        this.pendingGrowth += 1;

        if (this.mode.comboEnabled) {
          this.comboCount = Math.max(1, this.comboCount + 1);
          const levelIdx = Math.min(COMBO_LEVELS.length - 1, this.comboCount - 1);
          this.comboMultiplier = COMBO_LEVELS[levelIdx];
          this.peakCombo = Math.max(this.peakCombo, this.comboMultiplier);
          this.comboTimer = this.comboMaxMs;
        }

        let pts = 80 * (this.mode.comboEnabled ? this.comboMultiplier : 1);
        if (this.feverActive) pts *= 3;
        if (this.effects.volt > 0) pts *= 2;
        if (this.dashHeld && this.mode.dashEnabled && !this.aiControlled) pts = Math.round(pts * 1.5);
        this.score += pts;

        this.hitStopMs = Math.max(this.hitStopMs, 36);
        this.flash = { color: '#facc15', alpha: 0.25 };
        this.boluses.push({ dist: 0, color: 'golden' });
        this._spawnParticles(ef.x + 0.5, ef.y + 0.5, '#facc15', 26, 4.8, 'golden');
        this._spawnRipple(ef.x + 0.5, ef.y + 0.5, '#facc15', 4.4, 'golden');
        this._addShake(4.2);
        this._addPopup(ef.x + 0.5, ef.y + 0.25, 'ORB CAUGHT!', '+' + pts, '#facc15', 1.28);

        this._addFever(24);

        if (this.phase === 'playing') {
          if (this.audio && typeof this.audio.playSpecial === 'function') {
            this.audio.playSpecial('golden', this._panX(ef.x));
          }
          this._checkHighScore();
          this._checkMilestones();
        }
      } else {
        // Bonus apple spawned by Apex Fever Apple Frenzy
        this._consumeAppleBase(ef.x, ef.y);
      }
    }

    _consumeSpecialFood() {
      const sp = this.specialFood;
      const spec = SPECIAL_TYPES[sp.type];
      const fx = sp.x;
      const fy = sp.y;
      this.specialFood = null;
      this.specialsEaten++;

      if (this.mode.comboEnabled) {
        this.comboCount = Math.max(1, this.comboCount + 1);
        const levelIdx = Math.min(COMBO_LEVELS.length - 1, this.comboCount - 1);
        this.comboMultiplier = COMBO_LEVELS[levelIdx];
        this.peakCombo = Math.max(this.peakCombo, this.comboMultiplier);
        this.comboTimer = this.comboMaxMs;
      }

      let pts = spec.points * (this.mode.comboEnabled ? this.comboMultiplier : 1);
      if (this.feverActive) pts *= 3;
      if (this.effects.volt > 0) pts *= 2;
      if (this.dashHeld && this.mode.dashEnabled && !this.aiControlled) pts = Math.round(pts * 1.5);
      this.score += pts;

      if (spec.growth > 0) {
        this.pendingGrowth += spec.growth;
      }

      // Apply special effect
      if (sp.type === 'frost') {
        this.effects.frost = spec.effectMs;
        this.flash = { color: '#38bdf8', alpha: 0.24 };
      } else if (sp.type === 'volt') {
        this.effects.volt = spec.effectMs;
        this.flash = { color: '#a78bfa', alpha: 0.26 };
      } else if (sp.type === 'phase') {
        this.effects.phase = spec.effectMs;
        this.flash = { color: '#fb923c', alpha: 0.24 };
      } else if (sp.type === 'trim') {
        const trimCount = Math.min(4, Math.max(0, this.segments.length - 5));
        for (let i = 0; i < trimCount; i++) {
          const popped = this.segments.pop();
          if (popped) {
            this._spawnParticles(popped.x + 0.5, popped.y + 0.5, null, 9, 3.2, 'trim');
          }
        }
        this.prevTrimmed = true;
        this.prevSegments = this.segments.map((s) => ({ x: s.x, y: s.y }));
        this.flash = { color: '#f472b6', alpha: 0.22 };
        if (this.phase === 'playing') this._unlockAchievement('trim_tail');
      } else if (sp.type === 'golden') {
        this.hitStopMs = Math.max(this.hitStopMs, 36);
        this.flash = { color: '#facc15', alpha: 0.22 };
      }

      this.boluses.push({ dist: 0, color: sp.type });
      this._spawnParticles(fx + 0.5, fy + 0.5, null, 26, 4.8, sp.type);
      this._spawnRipple(fx + 0.5, fy + 0.5, null, 4.6, sp.type);
      this._addShake(4.2);
      this._addPopup(fx + 0.5, fy + 0.25, spec.label, '+' + pts, null, 1.25);

      this._addFever(24);

      if (this.phase === 'playing') {
        if (this.audio && typeof this.audio.playSpecial === 'function') {
          this.audio.playSpecial(sp.type, this._panX(fx));
        }
        this._checkHighScore();
        this._checkMilestones();
      }
    }

    /* ------------------------------------------------------------------------
     * RIVAL DUEL MODE
     * ---------------------------------------------------------------------- */
    _initRival() {
      const rx = Math.max(4, this.cols - 5);
      const ry = Math.max(2, Math.floor(this.rows * 0.22));
      const segs = [
        { x: rx, y: ry },
        { x: rx + 1, y: ry },
        { x: rx + 2, y: ry },
        { x: rx + 3, y: ry }
      ];
      this.rival = {
        segments: segs,
        prevSegments: segs.map((s) => ({ x: s.x, y: s.y })),
        prevGrew: false,
        dir: { x: -1, y: 0 },
        alive: true,
        respawnMs: 0,
        respawnMaxMs: 3200,
        respawnPos: null,
        _respawnPlan: null,
        score: 0,
        pendingGrowth: 0,
        boluses: [],
        tonguePhase: 0
      };
    }

    _findSafeRivalSpawn() {
      const occ = new Set(this.wallSet);
      for (let i = 0; i < this.segments.length; i++) {
        occ.add(cellKey(this.segments[i].x, this.segments[i].y, this.cols));
      }
      for (let i = 0; i < this.hazards.length; i++) {
        occ.add(cellKey(this.hazards[i].x, this.hazards[i].y, this.cols));
      }
      for (let i = 0; i < this.portals.length; i++) {
        occ.add(cellKey(this.portals[i].x, this.portals[i].y, this.cols));
      }

      const pHead = this.segments[0] || { x: Math.floor(this.cols / 2), y: Math.floor(this.rows / 2) };
      const trySearch = (minHeadDist) => {
        const plans = [];
        for (let y = 1; y < this.rows - 1; y++) {
          for (let x = 1; x < this.cols - 1; x++) {
            const dist = Math.abs(x - pHead.x) + Math.abs(y - pHead.y);
            if (dist < minHeadDist) continue;
            for (let d = 0; d < CARDINALS.length; d++) {
              const dir = CARDINALS[d];
              // Ensure 1 cell of clear runway ahead of head
              const aheadX = x + dir.x;
              const aheadY = y + dir.y;
              if (
                aheadX < 0 ||
                aheadX >= this.cols ||
                aheadY < 0 ||
                aheadY >= this.rows ||
                occ.has(cellKey(aheadX, aheadY, this.cols))
              ) {
                continue;
              }
              // Check 4-cell clear body extending behind head
              const cells = [];
              let clear = true;
              for (let k = 0; k < 4; k++) {
                const bx = x - dir.x * k;
                const by = y - dir.y * k;
                if (
                  bx < 0 ||
                  bx >= this.cols ||
                  by < 0 ||
                  by >= this.rows ||
                  occ.has(cellKey(bx, by, this.cols))
                ) {
                  clear = false;
                  break;
                }
                cells.push({ x: bx, y: by });
              }
              if (clear) {
                plans.push({ x, y, dir: { x: dir.x, y: dir.y }, cells });
              }
            }
          }
        }
        return plans;
      };

      let plans = trySearch(6);
      if (!plans.length) plans = trySearch(4);
      if (!plans.length) plans = trySearch(2);
      if (!plans.length) return null;
      return plans[Math.floor(this._rand() * plans.length)];
    }

    _attemptRivalRespawn() {
      if (!this.rival) return;
      let plan = this.rival._respawnPlan;
      const pHead = this.segments[0];

      // Verify planned 4 cells are still completely unobstructed
      const isPlanSafe = (pl) => {
        if (!pl || !pl.cells || pl.cells.length < 4) return false;
        if (pHead && Math.abs(pl.x - pHead.x) + Math.abs(pl.y - pHead.y) < 3) return false;
        const occ = new Set(this.wallSet);
        for (let i = 0; i < this.segments.length; i++) {
          occ.add(cellKey(this.segments[i].x, this.segments[i].y, this.cols));
        }
        for (let i = 0; i < this.hazards.length; i++) {
          if (this.hazards[i].state === 'active') {
            occ.add(cellKey(this.hazards[i].x, this.hazards[i].y, this.cols));
          }
        }
        for (let i = 0; i < pl.cells.length; i++) {
          if (occ.has(cellKey(pl.cells[i].x, pl.cells[i].y, this.cols))) return false;
        }
        return true;
      };

      if (!isPlanSafe(plan)) {
        plan = this._findSafeRivalSpawn();
      }
      if (!plan) {
        // Board temporarily packed — retry shortly
        this.rival.respawnMs = 500;
        this.rival.respawnPos = null;
        this.rival._respawnPlan = null;
        return;
      }

      this.rival.segments = plan.cells.map((c) => ({ x: c.x, y: c.y }));
      this.rival.prevSegments = plan.cells.map((c) => ({ x: c.x, y: c.y }));
      this.rival.prevGrew = false;
      this.rival.dir = { x: plan.dir.x, y: plan.dir.y };
      this.rival.alive = true;
      this.rival.respawnMs = 0;
      this.rival.respawnPos = null;
      this.rival._respawnPlan = null;
      this.rival.pendingGrowth = 0;
      this.rival.boluses = [];

      this._spawnRipple(plan.x + 0.5, plan.y + 0.5, '#fb7185', 3.0);
      this._spawnParticles(plan.x + 0.5, plan.y + 0.5, '#fb7185', 14, 3.2);
    }

    _stepRivalTick() {
      const r = this.rival;
      if (!r || !r.alive || !r.segments.length) return;

      let nextDir = r.dir;
      if (global.SerpentAI) {
        nextDir = global.SerpentAI.chooseDirection(this, {
          segments: r.segments,
          dir: r.dir,
          pendingGrowth: r.pendingGrowth,
          phaseTimer: 0,
          enemySegments: this.segments,
          isRival: true
        });
      }

      const rHead = r.segments[0];
      const nx = rHead.x + nextDir.x;
      const ny = rHead.y + nextDir.y;

      let crashed = false;
      let hitPlayer = false;

      // Outer bounds & walls/hazards
      if (nx < 0 || nx >= this.cols || ny < 0 || ny >= this.rows) {
        crashed = true;
      } else {
        const nk = cellKey(nx, ny, this.cols);
        if (this.wallSet.has(nk) || this.activeHazardSet.has(nk)) {
          crashed = true;
        }
      }

      // Check collision with player's body -> TAKEDOWN!
      if (!crashed) {
        for (let i = 0; i < this.segments.length; i++) {
          if (this.segments[i].x === nx && this.segments[i].y === ny) {
            crashed = true;
            hitPlayer = true;
            break;
          }
        }
      }

      // Check collision with rival's own body
      if (!crashed) {
        const checkLen = r.pendingGrowth > 0 ? r.segments.length : r.segments.length - 1;
        for (let i = 0; i < checkLen; i++) {
          if (r.segments[i].x === nx && r.segments[i].y === ny) {
            crashed = true;
            break;
          }
        }
      }

      if (crashed) {
        this._triggerRivalTakedown(rHead, hitPlayer);
        return;
      }

      // Commit rival movement
      r.prevSegments = r.segments.map((s) => ({ x: s.x, y: s.y }));
      r.dir = { x: nextDir.x, y: nextDir.y };
      r.segments.unshift({ x: nx, y: ny });
      if (r.pendingGrowth > 0) {
        r.pendingGrowth--;
        r.prevGrew = true;
      } else {
        r.segments.pop();
        r.prevGrew = false;
      }

      // Advance rival boluses
      for (let i = r.boluses.length - 1; i >= 0; i--) {
        r.boluses[i].dist += 1;
        if (r.boluses[i].dist >= r.segments.length - 1) {
          r.boluses.splice(i, 1);
        }
      }

      // Check rival eating food, specialFood, or extraFoods
      if (this.food && nx === this.food.x && ny === this.food.y) {
        r.pendingGrowth += 1;
        r.score += 10;
        r.boluses.push({ dist: 0, color: 'apple' });
        this._spawnParticles(nx + 0.5, ny + 0.5, '#fb7185', 10, 2.8);
        this._spawnRipple(nx + 0.5, ny + 0.5, '#fb7185', 2.2);
        this.food = null;
        this._spawnMainFood();
      }

      if (this.specialFood && nx === this.specialFood.x && ny === this.specialFood.y) {
        const spec = SPECIAL_TYPES[this.specialFood.type];
        r.pendingGrowth += Math.max(1, spec ? spec.growth : 1);
        r.score += spec ? spec.points : 25;
        r.boluses.push({ dist: 0, color: this.specialFood.type });
        this._spawnParticles(nx + 0.5, ny + 0.5, '#fb7185', 14, 3.2);
        this.specialFood = null;
      }

      for (let i = this.extraFoods.length - 1; i >= 0; i--) {
        const ef = this.extraFoods[i];
        if (nx === ef.x && ny === ef.y) {
          r.pendingGrowth += 1;
          r.score += ef.fleeing ? 40 : 10;
          r.boluses.push({ dist: 0, color: ef.fleeing ? 'golden' : 'apple' });
          this._spawnParticles(nx + 0.5, ny + 0.5, '#fb7185', 10, 2.8);
          this.extraFoods.splice(i, 1);
        }
      }
    }

    _triggerRivalTakedown(impactPos, hitPlayer) {
      const r = this.rival;
      if (!r) return;

      // Huge burst along every segment of the defeated rival
      for (let i = 0; i < r.segments.length; i++) {
        const seg = r.segments[i];
        this._spawnParticles(seg.x + 0.5, seg.y + 0.5, '#fb7185', i === 0 ? 22 : 7, i === 0 ? 5.2 : 3.2);
      }
      this._spawnRipple(impactPos.x + 0.5, impactPos.y + 0.5, '#fb7185', 5.2);

      // Schedule safe respawn after 3200ms with respawnPos telegraph
      r.alive = false;
      r.segments = [];
      r.prevSegments = [];
      r.boluses = [];
      r.pendingGrowth = 0;
      r.respawnMaxMs = 3200;
      r.respawnMs = 3200;
      const plan = this._findSafeRivalSpawn();
      r._respawnPlan = plan;
      r.respawnPos = plan ? { x: plan.x, y: plan.y } : null;

      if (this.phase === 'playing') {
        this.rivalTakedowns++;

        if (this.mode.comboEnabled) {
          this.comboCount = Math.max(1, this.comboCount + 1);
          const levelIdx = Math.min(COMBO_LEVELS.length - 1, this.comboCount - 1);
          this.comboMultiplier = COMBO_LEVELS[levelIdx];
          this.peakCombo = Math.max(this.peakCombo, this.comboMultiplier);
          this.comboTimer = this.comboMaxMs;
        }

        let pts = 250 * (this.mode.comboEnabled ? this.comboMultiplier : 1);
        if (this.feverActive) pts *= 3;
        if (this.effects.volt > 0) pts *= 2;
        this.score += pts;

        this.hitStopMs = Math.max(this.hitStopMs, 45);
        this._addShake(7.5);
        this.flash = { color: '#fb7185', alpha: 0.28 };
        this._addPopup(
          impactPos.x + 0.5,
          impactPos.y + 0.2,
          hitPlayer ? 'TAKEDOWN!' : 'RIVAL KO!',
          '+' + pts,
          '#fb7185',
          1.38
        );

        this._addFever(35);

        if (this.audio && typeof this.audio.playRivalTakedown === 'function') {
          this.audio.playRivalTakedown(this._panX(impactPos.x));
        }
        this._checkHighScore();
        this._checkMilestones();
        this._unlockAchievement('rival_slayer');
      }
    }

    /* ------------------------------------------------------------------------
     * GAUNTLET MODE (Boss Waves, Telegraphed Hazards, Fleeing Golden Orbs)
     * ---------------------------------------------------------------------- */
    _onGauntletAppleEaten() {
      // Every 6 apples -> Boss Wave Shift!
      if (this.applesEaten > 0 && this.applesEaten % 6 === 0) {
        this.wave++;
        const waveBonus = 100 * this.wave * (this.feverActive ? 3 : 1);
        this.score += waveBonus;

        const h = this.segments[0] || { x: Math.floor(this.cols / 2), y: Math.floor(this.rows / 2) };
        this.flash = { color: '#f59e0b', alpha: 0.24 };
        this._addShake(4.8);
        this._spawnRipple(h.x + 0.5, h.y + 0.5, '#f59e0b', 4.4);
        this._addPopup(h.x + 0.5, Math.max(1.5, h.y - 0.4), 'WAVE ' + this.wave + '!', '+' + waveBonus, '#f59e0b', 1.35);

        if (this.phase === 'playing') {
          if (this.audio && typeof this.audio.playWaveShift === 'function') {
            this.audio.playWaveShift();
          }
          if (this.wave >= 3) {
            this._unlockAchievement('gauntlet_wave3');
          }
          this._checkHighScore();
          this._checkMilestones();
        }

        // Spawn wave batch of telegraphed hazards
        this._spawnGauntletHazards(Math.min(10, 3 + this.wave));
        this._gauntletHazardTimerMs = Math.max(6500, 11000 - this.wave * 600);

        // Spawn fleeing golden orb on wave shift if none currently active
        this._spawnFleeingOrb();
      } else if (this.applesEaten % 4 === 2) {
        // Periodic fleeing orb between waves
        this._spawnFleeingOrb();
      }
    }

    _updateGauntletHazards(dt) {
      // Periodic hazard spawns during active waves
      this._gauntletHazardTimerMs -= dt;
      if (this._gauntletHazardTimerMs <= 0) {
        this._gauntletHazardTimerMs = Math.max(6500, 11000 - this.wave * 600);
        const maxHazards = Math.min(14, 4 + this.wave * 2);
        if (this.hazards.length < maxHazards) {
          this._spawnGauntletHazards(Math.min(4, maxHazards - this.hazards.length));
        }
      }

      // Advance warn -> active -> dissolve timers
      for (let i = this.hazards.length - 1; i >= 0; i--) {
        const h = this.hazards[i];
        h.timerMs -= dt;
        if (h.state === 'warn' && h.timerMs <= 0) {
          // If snake currently sits directly on warning tile, defer activation briefly for fairness
          let occupiedBySnake = false;
          for (let s = 0; s < this.segments.length; s++) {
            if (this.segments[s].x === h.x && this.segments[s].y === h.y) {
              occupiedBySnake = true;
              break;
            }
          }
          if (occupiedBySnake) {
            h.timerMs = 250;
            continue;
          }
          h.state = 'active';
          h.maxMs = 14000;
          h.timerMs = 14000;
          this.activeHazardSet.add(cellKey(h.x, h.y, this.cols));
          this._spawnRipple(h.x + 0.5, h.y + 0.5, '#f59e0b', 1.8);
          this._spawnParticles(h.x + 0.5, h.y + 0.5, '#f59e0b', 6, 2.2);
        } else if (h.state === 'active' && h.timerMs <= 0) {
          this.activeHazardSet.delete(cellKey(h.x, h.y, this.cols));
          this._spawnParticles(h.x + 0.5, h.y + 0.5, '#94a3b8', 6, 1.8);
          this.hazards.splice(i, 1);
        }
      }
    }

    _spawnGauntletHazards(count) {
      const occ = this._getOccupiedSet();
      const head = this.segments[0] || { x: Math.floor(this.cols / 2), y: Math.floor(this.rows / 2) };
      const free = [];
      for (let y = 1; y < this.rows - 1; y++) {
        for (let x = 1; x < this.cols - 1; x++) {
          if (occ.has(cellKey(x, y, this.cols))) continue;
          // Never spawn within Manhattan dist <= 4 of head!
          if (Math.abs(x - head.x) + Math.abs(y - head.y) <= 4) continue;
          free.push({ x, y });
        }
      }
      if (!free.length) return;

      let avgX = 0;
      let spawnedCount = 0;
      const toSpawn = Math.min(count, free.length);
      for (let i = 0; i < toSpawn; i++) {
        const idx = Math.floor(this._rand() * free.length);
        const pick = free.splice(idx, 1)[0];
        this.hazards.push({
          x: pick.x,
          y: pick.y,
          state: 'warn',
          timerMs: 2400,
          maxMs: 2400
        });
        avgX += pick.x;
        spawnedCount++;
      }

      if (spawnedCount > 0 && this.phase === 'playing' && this.audio && typeof this.audio.playHazardWarn === 'function') {
        this.audio.playHazardWarn(this._panX(avgX / spawnedCount));
      }
    }

    _spawnFleeingOrb() {
      if (this.extraFoods.some((ef) => ef.fleeing)) return false;
      const occ = this._getOccupiedSet();
      const head = this.segments[0] || { x: Math.floor(this.cols / 2), y: Math.floor(this.rows / 2) };
      const free = [];
      for (let y = 1; y < this.rows - 1; y++) {
        for (let x = 1; x < this.cols - 1; x++) {
          if (occ.has(cellKey(x, y, this.cols))) continue;
          if (Math.abs(x - head.x) + Math.abs(y - head.y) >= 4) {
            free.push({ x, y });
          }
        }
      }
      if (!free.length) return false;
      const pick = free[Math.floor(this._rand() * free.length)];
      this.extraFoods.push({
        x: pick.x,
        y: pick.y,
        fleeing: true,
        remainingMs: 12000,
        maxMs: 12000,
        moveTick: 0,
        bornMs: this.elapsedMs
      });
      this._spawnRipple(pick.x + 0.5, pick.y + 0.5, '#facc15', 2.8, 'golden');
      return true;
    }

    _spawnExtraApple() {
      const occ = this._getOccupiedSet();
      const free = [];
      for (let y = 0; y < this.rows; y++) {
        for (let x = 0; x < this.cols; x++) {
          if (!occ.has(cellKey(x, y, this.cols))) {
            free.push({ x, y });
          }
        }
      }
      if (!free.length) return false;
      const pick = free[Math.floor(this._rand() * free.length)];
      this.extraFoods.push({
        x: pick.x,
        y: pick.y,
        fleeing: false,
        remainingMs: this.feverMaxMs + 400,
        maxMs: this.feverMaxMs + 400,
        bornMs: this.elapsedMs
      });
      this._spawnRipple(pick.x + 0.5, pick.y + 0.5, '#facc15', 2.1, 'apple');
      return true;
    }

    _stepFleeingOrbs(head) {
      if (!this.extraFoods.length || !head) return;
      const occ = this._getOccupiedSet();

      for (let i = 0; i < this.extraFoods.length; i++) {
        const ef = this.extraFoods[i];
        if (!ef.fleeing) continue;
        ef.moveTick = (ef.moveTick || 0) + 1;
        if (ef.moveTick < 3) continue;
        ef.moveTick = 0;

        let best = null;
        let bestScore = -Infinity;
        for (let d = 0; d < CARDINALS.length; d++) {
          const nx = ef.x + CARDINALS[d].x;
          const ny = ef.y + CARDINALS[d].y;
          if (nx < 0 || nx >= this.cols || ny < 0 || ny >= this.rows) continue;
          if (occ.has(cellKey(nx, ny, this.cols))) continue;

          const distHead = Math.abs(nx - head.x) + Math.abs(ny - head.y);
          // Slight edge margin bonus so orb doesn't glue itself into corners trivially
          const edgeMargin = Math.min(nx, this.cols - 1 - nx, ny, this.rows - 1 - ny);
          const score = distHead * 10 + Math.min(edgeMargin, 2) * 1.5 + this._rand() * 0.5;
          if (score > bestScore) {
            bestScore = score;
            best = { x: nx, y: ny };
          }
        }

        if (best) {
          occ.delete(cellKey(ef.x, ef.y, this.cols));
          this._spawnParticles(ef.x + 0.5, ef.y + 0.5, '#facc15', 3, 1.4, 'golden');
          ef.x = best.x;
          ef.y = best.y;
          occ.add(cellKey(ef.x, ef.y, this.cols));
        }
      }
    }

    /* ------------------------------------------------------------------------
     * PERSONAL BEST GHOST HELPERS
     * ---------------------------------------------------------------------- */
    _decodeGhost(raw) {
      if (!Array.isArray(raw) || raw.length === 0) return null;
      const out = [];
      if (typeof raw[0] === 'number') {
        for (let i = 0; i + 1 < raw.length; i += 2) {
          out.push({ x: raw[i], y: raw[i + 1] });
        }
      } else if (Array.isArray(raw[0])) {
        for (let i = 0; i < raw.length; i++) {
          if (raw[i] && raw[i].length >= 2) out.push({ x: raw[i][0], y: raw[i][1] });
        }
      } else if (typeof raw[0] === 'object' && raw[0] !== null) {
        for (let i = 0; i < raw.length; i++) {
          if (raw[i] && typeof raw[i].x === 'number' && typeof raw[i].y === 'number') {
            out.push({ x: raw[i].x, y: raw[i].y });
          }
        }
      }
      return out.length > 0 ? out : null;
    }

    _updateGhostTrail() {
      if (
        this.phase !== 'playing' ||
        !this.ghostEnabled ||
        !this._playbackGhost ||
        this._playbackGhost.length === 0
      ) {
        this.ghostTrail = [];
        return;
      }
      const len = this._playbackGhost.length;
      if (this.ghostTick >= len + 6) {
        this.ghostTrail = [];
        return;
      }
      const endIdx = Math.min(this.ghostTick, len - 1);
      const startIdx = Math.max(0, this.ghostTick - 5);
      const trail = [];
      // Chronological order: [0] oldest tail bead -> [trail.length - 1] current PB head
      for (let i = startIdx; i <= endIdx; i++) {
        const pt = this._playbackGhost[i];
        if (pt && pt.x >= 0 && pt.x < this.cols && pt.y >= 0 && pt.y < this.rows) {
          trail.push({ x: pt.x, y: pt.y });
        }
      }
      this.ghostTrail = trail;
    }

    _saveCurrentGhost() {
      if (this.aiControlled || this.dailyMode || this.currentGhost.length < 2) return;
      this.savedGhosts[this.modeId] = this.currentGhost.slice(0, 3000);
      safeStorageSet('serpent_ghosts_v1', this.savedGhosts);
    }

    /* ------------------------------------------------------------------------
     * HIGH SCORES, MILESTONES, ACHIEVEMENTS & CRASH
     * ---------------------------------------------------------------------- */
    _checkHighScore() {
      if (this.aiControlled || this.phase !== 'playing') return;
      const prevBest = this.highScores[this.modeId] || 0;
      if (this.score > prevBest) {
        this.highScores[this.modeId] = this.score;
        safeStorageSet('serpent_highscores_v1', this.highScores);
        this._saveCurrentGhost();
        if (!this.newRecordTriggered && prevBest > 0) {
          this.newRecordTriggered = true;
          this.newRecordBannerMs = 2600;
          if (this.audio && typeof this.audio.playNewRecord === 'function') this.audio.playNewRecord();
          const h = this.segments[0];
          this._addPopup(h.x + 0.5, Math.max(1.5, h.y - 0.6), 'NEW BEST!', '', '#facc15', 1.3);
        }
      }
    }

    _checkMilestones() {
      if (this.aiControlled) return;
      if (this.applesEaten >= 1) this._unlockAchievement('first_bite');
      if (this.comboMultiplier >= 5) this._unlockAchievement('combo_5');
      if (this.comboMultiplier >= 8) this._unlockAchievement('combo_8');
      if (this.score >= 500) this._unlockAchievement('score_500');
      if (this.score >= 1500) this._unlockAchievement('score_1500');
      if (this.segments.length >= 35) this._unlockAchievement('length_35');
      if (this.grazeCount >= 10) this._unlockAchievement('graze_master');
      if (this.mode.gauntletEnabled && this.wave >= 3) this._unlockAchievement('gauntlet_wave3');
      if (this.dailyMode && this.applesEaten >= 1) this._unlockAchievement('daily_runner');
      if (this.triedSkins.size >= 3) this._unlockAchievement('skin_collector');
    }

    _unlockAchievement(id, opts) {
      const allowOutside = opts && opts.allowOutsidePlaying;
      if (!allowOutside && (this.aiControlled || this.phase !== 'playing')) return;
      if (this.unlockedAchievements.has(id)) return;
      this.unlockedAchievements.add(id);
      safeStorageSet('serpent_achievements_v1', Array.from(this.unlockedAchievements));
      const info = ACHIEVEMENTS.find((a) => a.id === id);
      if (info) {
        this.runUnlocks.push(info);
        if (this.cb.onAchievement) this.cb.onAchievement(info);
      }
    }

    _triggerCrash(reason) {
      this.phase = 'gameover';
      this.dashHeld = false;
      this.deathReason = reason;

      // Record final point in sparkline score history
      const finalSec = Math.round((this.elapsedMs / 1000) * 10) / 10;
      const lastSample = this.scoreHistory[this.scoreHistory.length - 1];
      if (!lastSample || lastSample.score !== this.score || finalSec > lastSample.tSec) {
        this.scoreHistory.push({ tSec: finalSec, score: this.score });
      }

      const head = this.segments[0];
      if (head) {
        this.deathPoint = { x: head.x + 0.5, y: head.y + 0.5 };
        this._spawnParticles(head.x + 0.5, head.y + 0.5, '#f43f5e', 30, 5.2);
        this._spawnRipple(head.x + 0.5, head.y + 0.5, '#f43f5e', 4.8);
      }
      this._addShake(9);
      this.flash = { color: this.boardWin ? '#4ade80' : '#f43f5e', alpha: 0.36 };
      if (this.audio) {
        if (this.boardWin && typeof this.audio.playNewRecord === 'function') this.audio.playNewRecord();
        else if (!this.boardWin && typeof this.audio.playCrash === 'function') this.audio.playCrash();
      }
      // Persist final score & PB ghost if higher
      if (!this.aiControlled && this.score > this.initialBest && this.score > 0) {
        this.highScores[this.modeId] = this.score;
        this.newRecordTriggered = true;
        safeStorageSet('serpent_highscores_v1', this.highScores);
        this._saveCurrentGhost();
      }
      this._syncAudioMusic();
      if (this.cb.onStateChange) this.cb.onStateChange(this);
    }

    _isStraddlingPortal() {
      for (let i = 0; i < this.segments.length - 1; i++) {
        const a = this.segments[i];
        const b = this.segments[i + 1];
        const dist = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        if (dist > 1 && dist < this.cols - 1 && dist < this.rows - 1) {
          return true;
        }
      }
      return false;
    }

    _getOccupiedSet() {
      const occ = new Set(this.wallSet);
      for (let i = 0; i < this.segments.length; i++) {
        occ.add(cellKey(this.segments[i].x, this.segments[i].y, this.cols));
      }
      if (this.rival) {
        if (this.rival.alive) {
          for (let i = 0; i < this.rival.segments.length; i++) {
            occ.add(cellKey(this.rival.segments[i].x, this.rival.segments[i].y, this.cols));
          }
        } else if (this.rival.respawnPos) {
          occ.add(cellKey(this.rival.respawnPos.x, this.rival.respawnPos.y, this.cols));
        }
      }
      if (this.food) occ.add(cellKey(this.food.x, this.food.y, this.cols));
      if (this.specialFood) occ.add(cellKey(this.specialFood.x, this.specialFood.y, this.cols));
      for (let i = 0; i < this.extraFoods.length; i++) {
        occ.add(cellKey(this.extraFoods[i].x, this.extraFoods[i].y, this.cols));
      }
      for (let i = 0; i < this.hazards.length; i++) {
        occ.add(cellKey(this.hazards[i].x, this.hazards[i].y, this.cols));
      }
      for (let i = 0; i < this.portals.length; i++) {
        occ.add(cellKey(this.portals[i].x, this.portals[i].y, this.cols));
      }
      return occ;
    }

    _spawnMainFood() {
      const occ = this._getOccupiedSet();
      const free = [];
      for (let y = 0; y < this.rows; y++) {
        for (let x = 0; x < this.cols; x++) {
          if (!occ.has(cellKey(x, y, this.cols))) {
            free.push({ x, y });
          }
        }
      }
      if (!free.length) {
        this.food = null;
        return false;
      }
      const pick = free[Math.floor(this._rand() * free.length)];
      this.food = { x: pick.x, y: pick.y, bornMs: this.elapsedMs, pulse: 0 };
      this._spawnRipple(pick.x + 0.5, pick.y + 0.5, null, 1.9, 'apple');
      return true;
    }

    _spawnSpecialFood() {
      const occ = this._getOccupiedSet();
      const head = this.segments[0];
      const free = [];
      for (let y = 0; y < this.rows; y++) {
        for (let x = 0; x < this.cols; x++) {
          if (occ.has(cellKey(x, y, this.cols))) continue;
          const dist = Math.abs(x - head.x) + Math.abs(y - head.y);
          if (dist >= 3) free.push({ x, y });
        }
      }
      if (!free.length) return;

      // Mode-appropriate weighted pool
      const pool = ['golden', 'golden', 'frost', 'volt'];
      if (!this.mode.wallsEnabled && !this.mode.portalsEnabled) {
        pool.push('phase');
      }
      if (this.segments.length >= 12) {
        pool.push('trim', 'trim');
      }
      const type = pool[Math.floor(this._rand() * pool.length)];
      const spec = SPECIAL_TYPES[type];
      const pick = free[Math.floor(this._rand() * free.length)];
      this.specialFood = {
        x: pick.x,
        y: pick.y,
        type,
        remainingMs: spec.durationMs,
        maxMs: spec.durationMs
      };
      this._spawnRipple(pick.x + 0.5, pick.y + 0.5, null, 2.6, type);
    }

    _spawnPortals() {
      const occ = this._getOccupiedSet();
      for (let i = 0; i < this.portals.length; i++) {
        occ.delete(cellKey(this.portals[i].x, this.portals[i].y, this.cols));
      }

      const head = this.segments[0];
      const candidates = [];
      for (let y = 2; y < this.rows - 2; y++) {
        for (let x = 2; x < this.cols - 2; x++) {
          if (occ.has(cellKey(x, y, this.cols))) continue;
          const headDist = Math.abs(x - head.x) + Math.abs(y - head.y);
          if (headDist < 4) continue;
          if (
            this.wallSet.has(cellKey(x + 1, y, this.cols)) ||
            this.wallSet.has(cellKey(x - 1, y, this.cols)) ||
            this.wallSet.has(cellKey(x, y + 1, this.cols)) ||
            this.wallSet.has(cellKey(x, y - 1, this.cols))
          ) {
            continue;
          }
          candidates.push({ x, y });
        }
      }
      if (candidates.length < 2) return;

      const pA = candidates[Math.floor(this._rand() * candidates.length)];
      const farB = candidates.filter((c) => Math.abs(c.x - pA.x) + Math.abs(c.y - pA.y) >= 6);
      const pB = farB.length
        ? farB[Math.floor(this._rand() * farB.length)]
        : candidates.find((c) => c.x !== pA.x || c.y !== pA.y);

      this.portals = [
        { x: pA.x, y: pA.y, kind: 'A' },
        { x: pB.x, y: pB.y, kind: 'B' }
      ];
      this._spawnRipple(pA.x + 0.5, pA.y + 0.5, '#22d3ee', 2.6);
      this._spawnRipple(pB.x + 0.5, pB.y + 0.5, '#e879f9', 2.6);
    }

    _generateLabyrinth() {
      const cols = this.cols;
      const rows = this.rows;
      const cx = Math.floor(cols / 2);
      const cy = Math.floor(rows / 2);

      const patterns = [
        {
          name: 'Four Pillars',
          build: (add) => {
            const ox = Math.max(3, Math.floor(cols * 0.24));
            const oy = Math.max(3, Math.floor(rows * 0.26));
            const corners = [
              [ox, oy],
              [cols - 1 - ox, oy],
              [ox, rows - 1 - oy],
              [cols - 1 - ox, rows - 1 - oy]
            ];
            for (const [px, py] of corners) {
              add(px, py);
              add(px + (px < cx ? 1 : -1), py);
              add(px, py + (py < cy ? 1 : -1));
            }
          }
        },
        {
          name: 'Twin Gates',
          build: (add) => {
            const leftX = Math.floor(cols * 0.26);
            const rightX = cols - 1 - leftX;
            const span = Math.max(2, Math.floor(rows * 0.24));
            for (let y = 2; y < 2 + span; y++) {
              add(leftX, y);
              add(rightX, y);
              add(leftX, rows - 1 - y);
              add(rightX, rows - 1 - y);
            }
          }
        },
        {
          name: 'Diamond Vault',
          build: (add) => {
            const r = Math.max(3, Math.floor(Math.min(cols, rows) * 0.28));
            for (let i = 1; i < r; i++) {
              if (i === 1) continue;
              add(cx - i, cy - (r - i) - 1);
              add(cx + i, cy - (r - i) - 1);
              add(cx - i, cy + (r - i) + 1);
              add(cx + i, cy + (r - i) + 1);
            }
            add(cx, 2);
            add(cx, rows - 3);
          }
        },
        {
          name: 'Crossroads',
          build: (add) => {
            const hx = Math.max(2, Math.floor(cols * 0.16));
            const vy = Math.max(2, Math.floor(rows * 0.18));
            for (let x = 2; x < 2 + hx; x++) {
              add(x, cy - 3);
              add(cols - 1 - x, cy - 3);
              add(x, cy + 3);
              add(cols - 1 - x, cy + 3);
            }
            for (let y = 2; y < 2 + vy; y++) {
              add(cx, y);
              add(cx, rows - 1 - y);
            }
          }
        }
      ];

      let chosen;
      if (this.dailyMode) {
        chosen = patterns[this._dailySeed % patterns.length];
      } else {
        chosen = patterns[this.arenaIndex % patterns.length];
        this.arenaIndex++;
      }
      this.arenaName = chosen.name;

      const add = (x, y) => {
        if (x <= 0 || x >= cols - 1 || y <= 0 || y >= rows - 1) return;
        // Keep central spawn runway 100% clear!
        if (Math.abs(y - cy) <= 1 && x >= cx - 5 && x <= cx + 4) return;
        const k = cellKey(x, y, cols);
        if (!this.wallSet.has(k)) {
          this.wallSet.add(k);
          this.walls.push({ x, y });
        }
      };

      chosen.build(add);
    }

    _spawnParticles(x, y, color, count, speed, colorKey) {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
        const spd = speed * (0.45 + Math.random() * 0.85);
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd,
          r: 0.08 + Math.random() * 0.12,
          color,
          colorKey: colorKey || null,
          life: 0,
          maxLife: 340 + Math.random() * 280
        });
      }
      if (this.particles.length > 220) {
        this.particles.splice(0, this.particles.length - 220);
      }
    }

    _spawnRipple(x, y, color, maxR, colorKey) {
      this.ripples.push({
        x,
        y,
        r: 0.15,
        maxR: maxR || 2.8,
        color,
        colorKey: colorKey || null,
        isAmbient: false,
        life: 0,
        maxLife: 540
      });
    }

    _addPopup(x, y, text, subtext, color, scale) {
      this.popups.push({
        x: Math.min(this.cols - 1.6, Math.max(1.6, x)),
        y: Math.min(this.rows - 1.2, Math.max(1.2, y)),
        text,
        subtext: subtext || '',
        color: color || null,
        scale: scale || 1,
        life: 0,
        maxLife: 920
      });
    }

    _addShake(amount) {
      this.shake.power = Math.min(12, Math.max(this.shake.power, amount));
    }

    _updateJuice(dt) {
      const sec = dt / 1000;

      // Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * sec;
        p.y += p.vy * sec;
        p.vx *= 0.92;
        p.vy *= 0.92;
      }

      // Ripples
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.life += dt;
        if (r.life >= r.maxLife) {
          this.ripples.splice(i, 1);
          continue;
        }
        const t = r.life / r.maxLife;
        r.r = 0.15 + (r.maxR - 0.15) * (1 - Math.pow(1 - t, 3));
      }

      // Floating popups
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.life += dt;
        if (pop.life >= pop.maxLife) {
          this.popups.splice(i, 1);
          continue;
        }
        pop.y -= 0.9 * sec;
      }

      // Screen shake decay
      if (this.shake.power > 0.05) {
        this.shake.x = (Math.random() - 0.5) * 2 * this.shake.power;
        this.shake.y = (Math.random() - 0.5) * 2 * this.shake.power;
        this.shake.power *= Math.pow(0.001, sec);
      } else {
        this.shake.power = 0;
        this.shake.x = 0;
        this.shake.y = 0;
      }

      // Flash decay
      if (this.flash.alpha > 0.005) {
        this.flash.alpha *= Math.pow(0.012, sec);
      } else {
        this.flash.alpha = 0;
      }
    }

    getStats() {
      const openCells = this.cols * this.rows - this.walls.length;
      const fillPct = Math.min(100, Math.round((this.segments.length / Math.max(1, openCells)) * 100));
      const secs = Math.floor(this.elapsedMs / 1000);
      const mins = Math.floor(secs / 60);
      const rem = secs % 60;
      return {
        score: this.score,
        best: this.getHighScore(),
        length: this.segments.length,
        apples: this.applesEaten,
        specials: this.specialsEaten,
        peakCombo: this.peakCombo,
        portalsUsed: this.portalsUsed,
        closeCalls: this.closeCalls,
        rivalTakedowns: this.rivalTakedowns,
        rivalScore: this.rival ? this.rival.score : 0,
        grazeCount: this.grazeCount,
        wave: this.wave,
        feversTriggered: this.feversTriggered,
        dailyMode: this.dailyMode,
        dailyDateStr: this.dailyDateStr,
        skinId: this.skinId,
        scoreHistory: this.scoreHistory.slice(),
        fillPct,
        timeFormatted: mins + ':' + (rem < 10 ? '0' : '') + rem,
        isNewRecord: this.newRecordTriggered,
        boardWin: this.boardWin,
        deathReason: this.deathReason,
        runUnlocks: this.runUnlocks.slice()
      };
    }
  }

  global.SerpentEngine = SerpentEngine;
  global.SerpentConstants = {
    BOARD_SIZES,
    SPEED_PRESETS,
    MODES,
    MODE_ORDER,
    SPECIAL_TYPES,
    ACHIEVEMENTS,
    VALID_SKINS
  };
})(window);
