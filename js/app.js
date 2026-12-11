/* ============================================================================
 * SERPENT — UI Controller, Input Manager & Animation Loop
 * Connects Engine, Renderer, Themes, Audio, Keyboard/Swipe/Touch, Studio UI,
 * Medal Cabinet, Apex Fever HUD, and Post-Run Sparkline Telemetry.
 * ========================================================================== */
(function (global) {
  'use strict';

  const MODE_ORDER = ['arcade', 'classic', 'portals', 'labyrinth', 'duel', 'gauntlet'];
  const DEFAULT_SKINS = {
    classic: { id: 'classic', name: 'Classic', short: 'Sculpted organic ribbon', accent: '#10b981' },
    scales: { id: 'scales', name: 'Scales', short: 'Shimmering diamond dorsal scales', accent: '#f59e0b' },
    circuit: { id: 'circuit', name: 'Circuit', short: 'Glowing tech trace & energy pulses', accent: '#22d3ee' },
    dragon: { id: 'dragon', name: 'Dragon', short: 'Gilded crest mane & dorsal ridges', accent: '#fbbf24' },
    prism: { id: 'prism', name: 'Prism', short: 'Animated iridescent rainbow flow', accent: '#ec4899' }
  };
  const DEFAULT_SKIN_ORDER = ['classic', 'scales', 'circuit', 'dragon', 'prism'];

  function getLocalIsoDate() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function formatDurationShort(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return mins > 0 ? mins + ':' + String(rem).padStart(2, '0') : rem + 's';
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function initApp() {
    const canvas = document.getElementById('game-canvas');
    const stageEl = document.getElementById('stage-wrap');
    const boardShell = document.getElementById('board-shell');
    if (!canvas || !stageEl) return;

    const audio = new global.SerpentAudio();
    const renderer = new global.SerpentRenderer(canvas);

    // Persisted UI settings (skin & ghost prefs are persisted by SerpentEngine itself)
    let themeId = 'terrarium';
    try {
      const savedTheme = global.localStorage.getItem('serpent_theme_v1');
      if (savedTheme && global.SerpentThemes && global.SerpentThemes.THEMES[savedTheme]) {
        themeId = savedTheme;
      }
      const savedMute = global.localStorage.getItem('serpent_muted_v1');
      if (savedMute === '1') audio.setMuted(true);

      const savedMusicMute = global.localStorage.getItem('serpent_music_muted_v1');
      if (savedMusicMute === '1' && typeof audio.setMusicMuted === 'function') {
        audio.setMusicMuted(true);
      }
    } catch (_) {}

    let gameOverLockUntil = 0;
    let peekingBoard = false;
    let medalsOpen = false;
    let copyResetTimer = null;
    let lastGameOverStats = null;

    // HUD diffing caches
    let lastScoreRendered = -1;
    let lastBestRendered = -1;
    let lastLenRendered = -1;
    let lastFeverText = '';
    let lastFeverWidth = '';
    let lastFeverClass = '';
    let lastStatusHtml = '';
    let lastWaveSeen = 1;

    // UI elements
    const el = {
      score: document.getElementById('hud-score'),
      best: document.getElementById('hud-best'),
      len: document.getElementById('hud-len'),
      modeBadge: document.getElementById('hud-mode-badge'),
      comboWrap: document.getElementById('hud-combo-wrap'),
      comboVal: document.getElementById('hud-combo-val'),
      comboBar: document.getElementById('hud-combo-bar'),
      feverWrap: document.getElementById('hud-fever-wrap'),
      feverVal: document.getElementById('hud-fever-val'),
      feverBar: document.getElementById('hud-fever-bar'),
      buffsBar: document.getElementById('active-buffs'),
      boardTag: document.getElementById('board-tag'),
      boardStatusTag: document.getElementById('board-status-tag'),
      toastHost: document.getElementById('toast-host'),

      overlayTitle: document.getElementById('overlay-title'),
      overlayMedals: document.getElementById('overlay-medals'),
      overlayPause: document.getElementById('overlay-pause'),
      overlayOver: document.getElementById('overlay-over'),

      btnPlay: document.getElementById('btn-play'),
      btnWatchAi: document.getElementById('btn-watch-ai'),
      btnMedals: document.getElementById('btn-medals'),
      btnCloseMedals: document.getElementById('btn-close-medals'),
      btnCloseMedalsX: document.getElementById('btn-close-medals-x'),
      medalsProgressText: document.getElementById('medals-progress-text'),
      medalsProgressBar: document.getElementById('medals-progress-bar'),
      medalsGrid: document.getElementById('medals-grid'),

      btnResume: document.getElementById('btn-resume'),
      btnRestartPause: document.getElementById('btn-restart-pause'),
      btnMenuPause: document.getElementById('btn-menu-pause'),
      btnPlayAgain: document.getElementById('btn-play-again'),
      btnCopyResult: document.getElementById('btn-copy-result'),
      btnMenuOver: document.getElementById('btn-menu-over'),
      btnPeek: document.getElementById('btn-peek'),

      btnTheme: document.getElementById('btn-theme'),
      btnThemeDot: document.getElementById('btn-theme-dot'),
      btnMusic: document.getElementById('btn-music'),
      btnSound: document.getElementById('btn-sound'),
      btnAi: document.getElementById('btn-ai'),
      btnPause: document.getElementById('btn-pause'),
      btnPadToggle: document.getElementById('btn-pad-toggle'),
      touchPad: document.getElementById('touch-pad'),

      modeCards: document.getElementById('mode-cards'),
      themePills: document.getElementById('theme-pills'),
      skinPills: document.getElementById('skin-pills'),
      sizePills: document.getElementById('size-pills'),
      speedPills: document.getElementById('speed-pills'),
      btnDailyToggle: document.getElementById('btn-daily-toggle'),
      dailyDateBadge: document.getElementById('daily-date-badge'),
      btnGhostToggle: document.getElementById('btn-ghost-toggle'),
      ghostStateBadge: document.getElementById('ghost-state-badge'),

      overTitle: document.getElementById('over-title'),
      overReason: document.getElementById('over-reason'),
      overScore: document.getElementById('over-score'),
      overRecord: document.getElementById('over-record'),
      overSparklineWrap: document.getElementById('over-sparkline-wrap'),
      overSparkline: document.getElementById('over-sparkline'),
      sparklineMeta: document.getElementById('sparkline-meta'),
      overCombo: document.getElementById('over-combo'),
      overApples: document.getElementById('over-apples'),
      overTime: document.getElementById('over-time'),
      overFill: document.getElementById('over-fill'),
      overExtraStats: document.getElementById('over-extra-stats'),
      overUnlocks: document.getElementById('over-unlocks'),
      medalCount: document.getElementById('medal-count')
    };

    function isHostLightTheme() {
      if (document.documentElement.classList.contains('light')) return true;
      if (document.documentElement.classList.contains('dark')) return false;
      if (global.matchMedia && global.matchMedia('(prefers-color-scheme: light)').matches) {
        return true;
      }
      return false;
    }

    function getActivePalette() {
      return global.SerpentThemes.get(themeId, isHostLightTheme());
    }

    function getSkinCatalog() {
      const themes = global.SerpentThemes || {};
      const order = Array.isArray(themes.SKIN_ORDER) && themes.SKIN_ORDER.length
        ? themes.SKIN_ORDER
        : DEFAULT_SKIN_ORDER;
      const map = themes.SKINS && typeof themes.SKINS === 'object' ? themes.SKINS : DEFAULT_SKINS;
      return { order, map };
    }

    function getAvailableModes() {
      const constants = global.SerpentConstants || {};
      const modes = constants.MODES || {};
      const baseOrder = Array.isArray(constants.MODE_ORDER) && constants.MODE_ORDER.length
        ? constants.MODE_ORDER
        : MODE_ORDER;
      const list = baseOrder.filter((id) => Boolean(modes[id]));
      Object.keys(modes).forEach((id) => {
        if (list.indexOf(id) === -1) list.push(id);
      });
      return list;
    }

    function showToast(title, desc) {
      if (!el.toastHost) return;
      const node = document.createElement('div');
      node.className = 'serpent-toast';
      node.innerHTML =
        '<div class="toast-icon">★</div>' +
        '<div class="toast-copy"><div class="toast-title">' +
        escapeHtml(title) +
        '</div><div class="toast-desc">' +
        escapeHtml(desc) +
        '</div></div>';
      el.toastHost.appendChild(node);
      requestAnimationFrame(() => node.classList.add('show'));
      setTimeout(() => {
        node.classList.remove('show');
        setTimeout(() => node.remove(), 320);
      }, 3100);
    }

    // Temporal Dead Zone safe engine instantiation
    let engine = null;
    engine = new global.SerpentEngine(audio, {
      onStateChange(eng) {
        if (!engine) return;
        if (eng.phase === 'gameover') {
          gameOverLockUntil = performance.now() + 360;
          peekingBoard = false;
          populateGameOver(eng);
        }
        if (eng.phase !== 'title' && medalsOpen) {
          medalsOpen = false;
        }
        lastWaveSeen = eng.wave || 1;
        syncOverlays();
        syncHeaderButtons();
        resizeBoard();
      },
      onAchievement(info) {
        showToast('Medal Unlocked: ' + info.title, info.desc);
        updateMedalCounter();
        if (medalsOpen) renderMedalCabinet();
      }
    });

    function getCurrentSkinId() {
      return engine.skinId || 'classic';
    }

    function updateMedalCounter() {
      if (!el.medalCount) return;
      const all = (global.SerpentConstants && global.SerpentConstants.ACHIEVEMENTS) || [];
      const unlocked = engine.unlockedAchievements ? engine.unlockedAchievements.size : 0;
      el.medalCount.textContent = unlocked + '/' + all.length + ' Medals';
    }

    function renderMedalCabinet() {
      if (!el.medalsGrid) return;
      const all = (global.SerpentConstants && global.SerpentConstants.ACHIEVEMENTS) || [];
      const unlockedSet = engine.unlockedAchievements || new Set();
      const unlockedCount = unlockedSet.size;
      const total = all.length || 1;

      if (el.medalsProgressText) {
        el.medalsProgressText.textContent = unlockedCount + ' / ' + all.length + ' Unlocked';
      }
      if (el.medalsProgressBar) {
        el.medalsProgressBar.style.width = Math.round((unlockedCount / total) * 100) + '%';
      }

      el.medalsGrid.innerHTML = all
        .map((ach) => {
          const isUnlocked = unlockedSet.has(ach.id);
          return (
            '<div class="medal-item ' +
            (isUnlocked ? 'is-unlocked' : 'is-locked') +
            '">' +
            '<div class="medal-badge-icon" aria-hidden="true">' +
            (isUnlocked ? '★' : '☆') +
            '</div>' +
            '<div class="medal-copy">' +
            '<div class="medal-name">' +
            escapeHtml(ach.title) +
            '</div>' +
            '<div class="medal-desc">' +
            escapeHtml(ach.desc) +
            '</div>' +
            '</div>' +
            '</div>'
          );
        })
        .join('');
    }

    function setMedalsOpen(open) {
      medalsOpen = Boolean(open);
      if (medalsOpen) {
        renderMedalCabinet();
      }
      syncOverlays();
    }

    function renderSparkline(st) {
      if (!el.overSparkline) return;
      const raw = Array.isArray(st.scoreHistory) ? st.scoreHistory : [];
      const points = raw
        .filter((p) => p && Number.isFinite(p.tSec) && Number.isFinite(p.score))
        .map((p) => ({ tSec: Math.max(0, p.tSec), score: Math.max(0, p.score) }));

      const finalScore = Math.max(0, Number(st.score) || 0);
      const fallbackDur = Math.max(1, Math.round((engine.elapsedMs || 1000) / 1000));

      if (points.length === 0) {
        points.push({ tSec: 0, score: 0 }, { tSec: fallbackDur, score: finalScore });
      } else if (points.length === 1) {
        points.unshift({ tSec: 0, score: 0 });
        if (points[1].tSec <= 0) points[1].tSec = fallbackDur;
      }

      const lastPt = points[points.length - 1];
      if (lastPt.score < finalScore) {
        points.push({ tSec: Math.max(lastPt.tSec + 0.5, fallbackDur), score: finalScore });
      }

      const maxT = Math.max(1, points[points.length - 1].tSec);
      const maxS = Math.max(10, ...points.map((p) => p.score));

      const W = 360;
      const H = 58;
      const padL = 6;
      const padR = 8;
      const padT = 8;
      const padB = 6;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;

      const coords = points.map((p) => {
        const x = padL + (p.tSec / maxT) * plotW;
        const y = padT + plotH - (p.score / maxS) * plotH;
        return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
      });

      const linePath = coords
        .map((c, idx) => (idx === 0 ? 'M' : 'L') + c.x + ',' + c.y)
        .join(' ');
      const end = coords[coords.length - 1];
      const start = coords[0];
      const baseY = (padT + plotH).toFixed(1);
      const areaPath = linePath + ' L' + end.x + ',' + baseY + ' L' + start.x + ',' + baseY + ' Z';

      const pal = getActivePalette();
      const strokeColor = pal && pal.snakeBodyA ? pal.snakeBodyA : '#10b981';

      if (el.sparklineMeta) {
        el.sparklineMeta.textContent =
          '0s → ' + formatDurationShort(maxT) + ' · Peak ' + Math.round(maxS).toLocaleString();
      }

      el.overSparkline.innerHTML =
        '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Score progression over time">' +
        '<defs>' +
        '<linearGradient id="serpent-spark-grad" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0%" stop-color="' + strokeColor + '" stop-opacity="0.34"/>' +
        '<stop offset="100%" stop-color="' + strokeColor + '" stop-opacity="0.02"/>' +
        '</linearGradient>' +
        '</defs>' +
        '<line x1="' + padL + '" y1="' + baseY + '" x2="' + (W - padR) + '" y2="' + baseY + '" stroke="currentColor" stroke-opacity="0.14" stroke-dasharray="3 3" stroke-width="1"/>' +
        '<line x1="' + padL + '" y1="' + (padT + plotH * 0.5).toFixed(1) + '" x2="' + (W - padR) + '" y2="' + (padT + plotH * 0.5).toFixed(1) + '" stroke="currentColor" stroke-opacity="0.08" stroke-dasharray="2 4" stroke-width="1"/>' +
        '<path d="' + areaPath + '" fill="url(#serpent-spark-grad)"/>' +
        '<path d="' + linePath + '" fill="none" stroke="' + strokeColor + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="' + end.x + '" cy="' + end.y + '" r="4.2" fill="' + strokeColor + '" opacity="0.28"/>' +
        '<circle cx="' + end.x + '" cy="' + end.y + '" r="2.6" fill="' + strokeColor + '"/>' +
        '</svg>';
    }

    function buildShareSummary(st) {
      const modeName = (engine.mode && engine.mode.name) || 'Arcade';
      const themeName =
        (global.SerpentThemes && global.SerpentThemes.THEMES[themeId] && global.SerpentThemes.THEMES[themeId].name) ||
        themeId;
      const { map: skinMap } = getSkinCatalog();
      const skinId = getCurrentSkinId();
      const skinName = (skinMap[skinId] && skinMap[skinId].name) || skinId;

      const headerParts = ['🐍 SERPENT — ' + modeName];
      if (st.dailyMode) headerParts.push('(Daily ' + (st.dailyDateStr || getLocalIsoDate()) + ')');

      const scoreLine = '🏆 Score: ' + st.score.toLocaleString() + (st.isNewRecord ? ' ★ NEW PB' : '');

      const metrics = [
        '🔥 ×' + st.peakCombo,
        '🍎 ' + st.apples,
        '⏱ ' + st.timeFormatted,
        '▦ ' + st.fillPct + '%'
      ];
      if (engine.modeId === 'duel' || (st.rivalTakedowns && st.rivalTakedowns > 0)) {
        metrics.push('⚔ ' + (st.rivalTakedowns || 0) + ' KOs');
      }
      if (engine.modeId === 'gauntlet' || (st.wave && st.wave > 1)) {
        metrics.push('⚡ Wave ' + (st.wave || 1));
      }
      if (st.feversTriggered && st.feversTriggered > 0) {
        metrics.push('✨ ' + st.feversTriggered + ' Fever');
      }
      if (st.grazeCount && st.grazeCount > 0) {
        metrics.push('✦ ' + st.grazeCount + ' Graze');
      }

      const styleLine = '🌍 ' + themeName + ' · Skin: ' + skinName;
      return headerParts.join(' ') + '\n' + scoreLine + '\n' + metrics.join(' · ') + '\n' + styleLine;
    }

    function copyTextToClipboard(text) {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
      }
      return fallbackCopy(text);
    }

    function fallbackCopy(text) {
      return new Promise((resolve) => {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        } catch (_) {}
        resolve();
      });
    }

    function populateGameOver(eng) {
      const st = eng.getStats();
      lastGameOverStats = st;

      el.overTitle.textContent = st.boardWin ? 'PERFECT CLEAR!' : 'RUN COMPLETE';
      const dailySuffix = st.dailyMode ? ' · Daily ' + (st.dailyDateStr || getLocalIsoDate()) : '';
      el.overReason.textContent = st.boardWin
        ? 'You conquered every single tile on the board!' + dailySuffix
        : st.deathReason + (eng.aiControlled ? ' (AI Autopilot)' : '') + dailySuffix;

      el.overScore.textContent = st.score.toLocaleString();
      el.overRecord.classList.toggle('hidden', !st.isNewRecord);
      el.overCombo.textContent = '×' + st.peakCombo;
      el.overApples.textContent = String(st.apples);
      el.overTime.textContent = st.timeFormatted;
      el.overFill.textContent = st.fillPct + '%';

      renderSparkline(st);

      // Contextual mode/action telemetry chips (Takedowns, Wave, Fevers, Grazes)
      if (el.overExtraStats) {
        const extras = [];
        if (eng.modeId === 'duel' || (st.rivalTakedowns && st.rivalTakedowns > 0)) {
          extras.push('⚔ Takedowns: ' + (st.rivalTakedowns || 0));
          const rScore = Number.isFinite(st.rivalScore)
            ? st.rivalScore
            : eng.rival && Number.isFinite(eng.rival.score)
              ? eng.rival.score
              : 0;
          extras.push('👑 Rival: ' + Math.round(rScore).toLocaleString());
        }
        if (eng.modeId === 'gauntlet' || (st.wave && st.wave > 1)) {
          extras.push('⚡ Wave ' + (st.wave || 1));
        }
        if (st.feversTriggered && st.feversTriggered > 0) {
          extras.push('🔥 Fevers: ' + st.feversTriggered);
        }
        if (st.grazeCount && st.grazeCount > 0) {
          extras.push('✦ Grazes: ' + st.grazeCount);
        }
        if (extras.length > 0) {
          el.overExtraStats.classList.remove('hidden');
          el.overExtraStats.innerHTML = extras
            .map((txt) => '<span class="extra-stat-chip">' + escapeHtml(txt) + '</span>')
            .join('');
        } else {
          el.overExtraStats.classList.add('hidden');
          el.overExtraStats.innerHTML = '';
        }
      }

      if (st.runUnlocks && st.runUnlocks.length > 0) {
        el.overUnlocks.classList.remove('hidden');
        el.overUnlocks.innerHTML = st.runUnlocks
          .map((u) => '<span class="unlock-chip">★ ' + escapeHtml(u.title) + '</span>')
          .join('');
      } else {
        el.overUnlocks.classList.add('hidden');
        el.overUnlocks.innerHTML = '';
      }

      if (el.btnCopyResult) {
        el.btnCopyResult.textContent = 'Copy Result';
        el.btnCopyResult.classList.remove('is-copied');
      }
      if (el.btnPeek) {
        el.btnPeek.textContent = 'Peek Board';
      }
      renderModeCards();
    }

    function syncOverlays() {
      const ph = engine.phase;
      el.overlayTitle.classList.toggle('hidden', ph !== 'title' || medalsOpen);
      if (el.overlayMedals) {
        el.overlayMedals.classList.toggle('hidden', !medalsOpen);
      }
      el.overlayPause.classList.toggle('hidden', ph !== 'paused');
      el.overlayOver.classList.toggle('hidden', ph !== 'gameover');
      el.overlayOver.classList.toggle('peeking', peekingBoard);

      if (el.modeBadge) {
        el.modeBadge.textContent = engine.mode.name;
      }
      if (el.boardTag) {
        const tags = [];
        if (engine.phase === 'title') tags.push('LIVE AI DEMO');
        else if (engine.aiControlled) tags.push('AI AUTOPILOT');
        if (engine.dailyMode) tags.push('DAILY ' + (engine.dailyDateStr || getLocalIsoDate()));
        if (engine.arenaName) tags.push(engine.arenaName.toUpperCase());
        el.boardTag.textContent = tags.join(' · ');
        el.boardTag.classList.toggle('hidden', tags.length === 0);
      }
    }

    function syncHeaderButtons() {
      const pal = getActivePalette();
      if (el.btnThemeDot) {
        el.btnThemeDot.style.background = pal.snakeBodyA;
      }
      if (el.btnMusic) {
        const musicMuted = Boolean(audio.musicMuted);
        el.btnMusic.classList.toggle('is-muted', musicMuted || audio.muted);
        el.btnMusic.classList.toggle('is-active', !musicMuted && !audio.muted);
        el.btnMusic.setAttribute('aria-label', musicMuted ? 'Enable Music' : 'Mute Music');
        el.btnMusic.title = musicMuted ? 'Music Off (B)' : 'Music On (B)';
        const mOn = el.btnMusic.querySelector('.icon-music-on');
        const mOff = el.btnMusic.querySelector('.icon-music-off');
        if (mOn) mOn.classList.toggle('hidden', musicMuted);
        if (mOff) mOff.classList.toggle('hidden', !musicMuted);
      }
      if (el.btnSound) {
        el.btnSound.classList.toggle('is-muted', audio.muted);
        el.btnSound.setAttribute('aria-label', audio.muted ? 'Unmute SFX' : 'Mute SFX');
        el.btnSound.title = audio.muted ? 'SFX Off (M)' : 'SFX On (M)';
        const iconOn = el.btnSound.querySelector('.icon-sound-on');
        const iconOff = el.btnSound.querySelector('.icon-sound-off');
        if (iconOn) iconOn.classList.toggle('hidden', audio.muted);
        if (iconOff) iconOff.classList.toggle('hidden', !audio.muted);
      }
      if (el.btnAi) {
        el.btnAi.classList.toggle('is-active', engine.aiAutoMode && engine.phase === 'playing');
      }
      if (el.btnPause) {
        const canPause = engine.phase === 'playing' || engine.phase === 'paused';
        el.btnPause.disabled = !canPause;
        el.btnPause.classList.toggle('is-active', engine.phase === 'paused');
      }
      if (boardShell) {
        boardShell.style.setProperty('--board-glow', pal.borderGlow);
      }
    }

    function renderModeCards() {
      if (!el.modeCards) return;
      const order = getAvailableModes();
      el.modeCards.innerHTML = order
        .map((id) => {
          const m = global.SerpentConstants.MODES[id];
          const best = engine.getHighScore(id);
          const active = engine.modeId === id;
          return (
            '<button type="button" class="mode-card' +
            (active ? ' is-selected' : '') +
            '" data-mode="' +
            id +
            '">' +
            '<div class="mode-card-top">' +
            '<span class="mode-card-name">' +
            escapeHtml(m.name) +
            '</span>' +
            '<span class="mode-card-best">' +
            (best > 0 ? '★ ' + best.toLocaleString() : 'NEW') +
            '</span>' +
            '</div>' +
            '<div class="mode-card-desc">' +
            escapeHtml(m.short) +
            '</div>' +
            '</button>'
          );
        })
        .join('');
    }

    function renderThemePills() {
      if (!el.themePills) return;
      el.themePills.innerHTML = global.SerpentThemes.ORDER.map((id) => {
        const t = global.SerpentThemes.THEMES[id];
        const active = themeId === id;
        return (
          '<button type="button" class="theme-pill' +
          (active ? ' is-selected' : '') +
          '" data-theme="' +
          id +
          '">' +
          '<span class="swatch-dots">' +
          '<i style="background:' + t.swatch[0] + '"></i>' +
          '<i style="background:' + t.swatch[1] + '"></i>' +
          '<i style="background:' + t.swatch[2] + '"></i>' +
          '</span>' +
          '<span class="theme-pill-name">' +
          escapeHtml(t.name) +
          '</span>' +
          '</button>'
        );
      }).join('');
    }

    function renderSkinPills() {
      if (!el.skinPills) return;
      const { order, map } = getSkinCatalog();
      const activeId = getCurrentSkinId();
      el.skinPills.innerHTML = order
        .map((id) => {
          const sk = map[id] || DEFAULT_SKINS[id] || { id, name: id, short: id, accent: '#10b981' };
          const active = activeId === id;
          const dotStyle =
            id === 'prism'
              ? 'background:conic-gradient(#f43f5e,#facc15,#10b981,#38bdf8,#a855f7,#f43f5e)'
              : 'background:' + (sk.accent || '#10b981');
          return (
            '<button type="button" class="skin-pill' +
            (active ? ' is-selected' : '') +
            '" data-skin="' +
            id +
            '" title="' +
            escapeHtml(sk.short || sk.name || id) +
            '">' +
            '<span class="skin-dot" style="' +
            dotStyle +
            '" aria-hidden="true"></span>' +
            '<span>' +
            escapeHtml(sk.name || id) +
            '</span>' +
            '</button>'
          );
        })
        .join('');
    }

    function renderOptionPills() {
      if (el.sizePills) {
        el.sizePills.innerHTML = ['compact', 'standard', 'grand']
          .map((id) => {
            const s = global.SerpentConstants.BOARD_SIZES[id];
            return (
              '<button type="button" class="seg-pill' +
              (engine.sizeId === id ? ' is-selected' : '') +
              '" data-size="' +
              id +
              '">' +
              escapeHtml(s.label) +
              '</button>'
            );
          })
          .join('');
      }
      if (el.speedPills) {
        el.speedPills.innerHTML = ['chill', 'classic', 'turbo']
          .map((id) => {
            const s = global.SerpentConstants.SPEED_PRESETS[id];
            return (
              '<button type="button" class="seg-pill' +
              (engine.speedId === id ? ' is-selected' : '') +
              '" data-speed="' +
              id +
              '">' +
              escapeHtml(s.label) +
              '</button>'
            );
          })
          .join('');
      }
      syncToggleChips();
    }

    function syncToggleChips() {
      if (el.btnDailyToggle) {
        const isDaily = Boolean(engine.dailyMode);
        el.btnDailyToggle.classList.toggle('is-on', isDaily);
        el.btnDailyToggle.setAttribute('aria-pressed', isDaily ? 'true' : 'false');
      }
      if (el.dailyDateBadge) {
        el.dailyDateBadge.textContent = engine.dailyDateStr || getLocalIsoDate();
      }
      if (el.btnGhostToggle) {
        const isGhost = engine.ghostEnabled !== false;
        el.btnGhostToggle.classList.toggle('is-on', isGhost);
        el.btnGhostToggle.setAttribute('aria-pressed', isGhost ? 'true' : 'false');
      }
      if (el.ghostStateBadge) {
        el.ghostStateBadge.textContent = engine.ghostEnabled !== false ? 'ON' : 'OFF';
      }
    }

    function setTheme(id) {
      if (!global.SerpentThemes.THEMES[id]) return;
      themeId = id;
      try {
        global.localStorage.setItem('serpent_theme_v1', id);
      } catch (_) {}
      renderThemePills();
      syncHeaderButtons();
      if (engine.phase === 'gameover' && lastGameOverStats) {
        renderSparkline(lastGameOverStats);
      }
    }

    function setSkin(id) {
      if (typeof engine.setSkin === 'function') {
        engine.setSkin(id);
      } else {
        engine.skinId = id;
      }
      renderSkinPills();
    }

    function cycleTheme() {
      const order = global.SerpentThemes.ORDER;
      const next = order[(order.indexOf(themeId) + 1) % order.length];
      setTheme(next);
      audio.playClick();
      showToast('World: ' + global.SerpentThemes.THEMES[next].name, global.SerpentThemes.THEMES[next].tagline);
    }

    function toggleMusicSetting() {
      audio.init();
      if (typeof audio.toggleMusic === 'function') {
        const muted = audio.toggleMusic();
        try {
          global.localStorage.setItem('serpent_music_muted_v1', muted ? '1' : '0');
        } catch (_) {}
      } else {
        audio.musicMuted = !audio.musicMuted;
      }
      syncHeaderButtons();
    }

    function toggleSfxSetting() {
      audio.init();
      const muted = audio.toggleMute();
      try {
        global.localStorage.setItem('serpent_muted_v1', muted ? '1' : '0');
      } catch (_) {}
      syncHeaderButtons();
    }

    function resizeBoard() {
      const rect = stageEl.getBoundingClientRect();
      const padX = 12;
      const padY = 12;
      const availW = Math.max(240, rect.width - padX * 2);
      const availH = Math.max(220, rect.height - padY * 2);
      renderer.resize(availW, availH, engine.cols, engine.rows);
    }

    // Observe container resize seamlessly
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => resizeBoard());
      ro.observe(stageEl);
    }
    global.addEventListener('resize', resizeBoard);
    global.addEventListener('themechange', () => {
      syncHeaderButtons();
      if (engine.phase === 'gameover' && lastGameOverStats) {
        renderSparkline(lastGameOverStats);
      }
    });

    // Live HUD update (called each frame, DOM-diffed so zero layout thrashing)
    function updateHud() {
      const dispScore = Math.round(engine.displayScore);
      if (dispScore !== lastScoreRendered) {
        lastScoreRendered = dispScore;
        el.score.textContent = dispScore.toLocaleString();
      }
      const best = engine.getHighScore();
      if (best !== lastBestRendered) {
        lastBestRendered = best;
        el.best.textContent = best.toLocaleString();
      }
      const len = engine.segments.length;
      if (len !== lastLenRendered) {
        lastLenRendered = len;
        el.len.textContent = String(len);
      }

      // Combo gauge
      const comboEnabled = Boolean(engine.mode && engine.mode.comboEnabled);
      if (comboEnabled && engine.comboTimer > 0 && engine.comboMultiplier > 1) {
        el.comboWrap.classList.add('is-hot');
        el.comboVal.textContent = '×' + engine.comboMultiplier;
        const pct = Math.max(0, Math.min(100, (engine.comboTimer / engine.comboMaxMs) * 100));
        el.comboBar.style.width = pct.toFixed(1) + '%';
      } else {
        el.comboWrap.classList.remove('is-hot');
        el.comboVal.textContent = '×1';
        el.comboBar.style.width = '0%';
      }

      // Apex Fever Meter
      const feverActive = Boolean(engine.feverActive);
      const feverTimer = Number.isFinite(engine.feverTimer) ? engine.feverTimer : 0;
      const feverMaxMs = Number.isFinite(engine.feverMaxMs) && engine.feverMaxMs > 0 ? engine.feverMaxMs : 7000;
      const feverCharge = Number.isFinite(engine.fever) ? engine.fever : 0;

      if (el.feverWrap && el.feverVal && el.feverBar) {
        let nextClass = 'fever-box';
        let nextText = 'FEVER';
        let nextWidth = '0%';

        if (!comboEnabled) {
          nextClass += ' is-disabled';
        } else if (feverActive) {
          nextClass += ' is-fever';
          nextText = 'FEVER ×3';
          const pct = Math.max(0, Math.min(100, (feverTimer / feverMaxMs) * 100));
          nextWidth = pct.toFixed(1) + '%';
        } else {
          const pct = Math.max(0, Math.min(100, feverCharge));
          if (pct > 0) {
            nextClass += ' is-charging';
            nextText = 'FEVER ' + Math.round(pct) + '%';
          }
          nextWidth = pct.toFixed(1) + '%';
        }

        if (nextClass !== lastFeverClass) {
          lastFeverClass = nextClass;
          el.feverWrap.className = nextClass;
        }
        if (nextText !== lastFeverText) {
          lastFeverText = nextText;
          el.feverVal.textContent = nextText;
        }
        if (nextWidth !== lastFeverWidth) {
          lastFeverWidth = nextWidth;
          el.feverBar.style.width = nextWidth;
        }
      }

      if (boardShell) {
        boardShell.classList.toggle('is-fever-active', feverActive);
      }

      // Top-right Rival Score / Gauntlet Wave Badge inside board
      if (el.boardStatusTag) {
        let statusHtml = '';
        let statusCls = 'board-status-tag';
        const showStatus = engine.phase === 'playing' || engine.phase === 'paused' || engine.phase === 'gameover';

        if (showStatus && engine.modeId === 'duel' && engine.rival) {
          const r = engine.rival;
          const rScore = Math.round(r.score || 0);
          const koCount = engine.rivalTakedowns || 0;
          if (!r.alive && r.respawnMs > 0) {
            statusCls += ' is-ko';
            statusHtml = '⚔ RIVAL KO · ' + (r.respawnMs / 1000).toFixed(1) + 's';
          } else {
            statusCls += ' is-duel';
            const prefix = rScore > engine.score ? '👑 ' : '⚔ ';
            statusHtml = prefix + 'RIVAL ' + rScore.toLocaleString() + (koCount > 0 ? ' · ' + koCount + ' KO' : '');
          }
        } else if (showStatus && engine.modeId === 'gauntlet') {
          const wave = Math.max(1, engine.wave || 1);
          statusCls += ' is-wave';
          statusHtml = '⚡ WAVE ' + wave;
          if (wave !== lastWaveSeen) {
            lastWaveSeen = wave;
            el.boardStatusTag.classList.remove('pop');
            void el.boardStatusTag.offsetWidth;
            el.boardStatusTag.classList.add('pop');
          }
        } else {
          statusCls += ' hidden';
        }

        if (statusHtml !== lastStatusHtml || el.boardStatusTag.dataset.cls !== statusCls) {
          lastStatusHtml = statusHtml;
          el.boardStatusTag.dataset.cls = statusCls;
          const keepPop = el.boardStatusTag.classList.contains('pop');
          el.boardStatusTag.className = statusCls + (keepPop ? ' pop' : '');
          el.boardStatusTag.textContent = statusHtml;
        }
      }

      // Active power-up pills
      if (el.buffsBar) {
        const chips = [];
        if (feverActive) {
          chips.push('<span class="buff-pill buff-fever">🔥 FEVER ×3 ' + (feverTimer / 1000).toFixed(1) + 's</span>');
        }
        if (engine.effects.frost > 0) {
          chips.push('<span class="buff-pill buff-frost">❄ FROST ' + (engine.effects.frost / 1000).toFixed(1) + 's</span>');
        }
        if (engine.effects.volt > 0) {
          chips.push('<span class="buff-pill buff-volt">⚡ VOLT ×2 ' + (engine.effects.volt / 1000).toFixed(1) + 's</span>');
        }
        if (engine.effects.phase > 0) {
          chips.push('<span class="buff-pill buff-phase">◈ PHASE ' + (engine.effects.phase / 1000).toFixed(1) + 's</span>');
        }
        if (engine.dashHeld && engine.phase === 'playing') {
          chips.push('<span class="buff-pill buff-dash">» OVERDRIVE +50%</span>');
        }
        const html = chips.join('');
        if (el.buffsBar.dataset.lastHtml !== html) {
          el.buffsBar.dataset.lastHtml = html;
          el.buffsBar.innerHTML = html;
        }
      }
    }

    // Event delegation for Studio selector controls
    if (el.modeCards) {
      el.modeCards.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-mode]');
        if (!btn) return;
        audio.init();
        audio.playClick();
        engine.setMode(btn.dataset.mode);
        renderModeCards();
        syncOverlays();
        resizeBoard();
      });
    }

    if (el.themePills) {
      el.themePills.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-theme]');
        if (!btn) return;
        audio.init();
        audio.playClick();
        setTheme(btn.dataset.theme);
      });
    }

    if (el.skinPills) {
      el.skinPills.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-skin]');
        if (!btn) return;
        audio.init();
        if (typeof audio.playSkinSelect === 'function') {
          audio.playSkinSelect();
        } else {
          audio.playClick();
        }
        setSkin(btn.dataset.skin);
      });
    }

    if (el.sizePills) {
      el.sizePills.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-size]');
        if (!btn) return;
        audio.init();
        audio.playClick();
        engine.setBoardSize(btn.dataset.size);
        renderOptionPills();
        resizeBoard();
      });
    }

    if (el.speedPills) {
      el.speedPills.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-speed]');
        if (!btn) return;
        audio.init();
        audio.playClick();
        engine.setSpeed(btn.dataset.speed);
        renderOptionPills();
      });
    }

    if (el.btnDailyToggle) {
      el.btnDailyToggle.addEventListener('click', () => {
        audio.init();
        audio.playClick();
        const nextDaily = !engine.dailyMode;
        if (typeof engine.setDailyMode === 'function') {
          engine.setDailyMode(nextDaily);
        } else {
          engine.dailyMode = nextDaily;
          engine.dailyDateStr = engine.dailyDateStr || getLocalIsoDate();
        }
        syncToggleChips();
        syncOverlays();
      });
    }

    if (el.btnGhostToggle) {
      el.btnGhostToggle.addEventListener('click', () => {
        audio.init();
        audio.playClick();
        const nextGhost = !(engine.ghostEnabled !== false);
        if (typeof engine.setGhostEnabled === 'function') {
          engine.setGhostEnabled(nextGhost);
        } else {
          engine.ghostEnabled = nextGhost;
        }
        syncToggleChips();
      });
    }

    // Medal Cabinet Modal
    if (el.btnMedals) {
      el.btnMedals.addEventListener('click', () => {
        audio.init();
        audio.playClick();
        setMedalsOpen(true);
      });
    }
    if (el.btnCloseMedals) {
      el.btnCloseMedals.addEventListener('click', () => {
        audio.playClick();
        setMedalsOpen(false);
      });
    }
    if (el.btnCloseMedalsX) {
      el.btnCloseMedalsX.addEventListener('click', () => {
        audio.playClick();
        setMedalsOpen(false);
      });
    }
    if (el.overlayMedals) {
      el.overlayMedals.addEventListener('click', (e) => {
        if (e.target === el.overlayMedals) {
          audio.playClick();
          setMedalsOpen(false);
        }
      });
    }

    // Primary buttons
    el.btnPlay.addEventListener('click', () => {
      audio.init();
      audio.playClick();
      engine.startNewGame({ aiAutoMode: false });
    });
    el.btnWatchAi.addEventListener('click', () => {
      audio.init();
      audio.playClick();
      engine.startNewGame({ aiAutoMode: true });
    });
    el.btnResume.addEventListener('click', () => engine.togglePause());
    el.btnRestartPause.addEventListener('click', () => {
      audio.playClick();
      engine.startNewGame({ aiAutoMode: engine.aiAutoMode });
    });
    el.btnMenuPause.addEventListener('click', () => {
      audio.playClick();
      engine.returnToTitle();
      renderModeCards();
    });
    el.btnPlayAgain.addEventListener('click', () => {
      audio.init();
      audio.playClick();
      engine.startNewGame({ aiAutoMode: false });
    });
    el.btnMenuOver.addEventListener('click', () => {
      audio.playClick();
      engine.returnToTitle();
      renderModeCards();
    });

    if (el.btnCopyResult) {
      el.btnCopyResult.addEventListener('click', () => {
        audio.init();
        audio.playClick();
        const st = lastGameOverStats || engine.getStats();
        const summary = buildShareSummary(st);
        copyTextToClipboard(summary).then(() => {
          el.btnCopyResult.textContent = 'Copied! ✓';
          el.btnCopyResult.classList.add('is-copied');
          if (copyResetTimer) clearTimeout(copyResetTimer);
          copyResetTimer = setTimeout(() => {
            if (el.btnCopyResult) {
              el.btnCopyResult.textContent = 'Copy Result';
              el.btnCopyResult.classList.remove('is-copied');
            }
          }, 1800);
        });
      });
    }

    if (el.btnPeek) {
      el.btnPeek.addEventListener('click', () => {
        peekingBoard = !peekingBoard;
        el.overlayOver.classList.toggle('peeking', peekingBoard);
        el.btnPeek.textContent = peekingBoard ? 'Show Summary' : 'Peek Board';
      });
    }

    if (el.modeBadge) {
      el.modeBadge.addEventListener('click', () => {
        audio.init();
        if (medalsOpen) {
          setMedalsOpen(false);
          return;
        }
        if (engine.phase === 'playing') engine.togglePause();
        else if (engine.phase !== 'title') {
          engine.returnToTitle();
          renderModeCards();
        }
      });
    }

    el.btnTheme.addEventListener('click', () => {
      audio.init();
      cycleTheme();
    });

    if (el.btnMusic) {
      el.btnMusic.addEventListener('click', toggleMusicSetting);
    }

    el.btnSound.addEventListener('click', toggleSfxSetting);

    el.btnAi.addEventListener('click', () => {
      audio.init();
      engine.toggleAIAutopilot();
      syncHeaderButtons();
      syncOverlays();
    });

    el.btnPause.addEventListener('click', () => {
      audio.init();
      engine.togglePause();
    });

    if (el.btnPadToggle && el.touchPad) {
      el.btnPadToggle.addEventListener('click', () => {
        el.touchPad.classList.toggle('force-show');
        el.btnPadToggle.classList.toggle('is-active', el.touchPad.classList.contains('force-show'));
        setTimeout(resizeBoard, 40);
      });
    }

    // Keyboard controls
    global.addEventListener('keydown', (e) => {
      const code = e.code;
      const key = e.key;

      audio.init();

      // Modal keyboard capture
      if (medalsOpen) {
        if (code === 'Escape') {
          e.preventDefault();
          audio.playClick();
          setMedalsOpen(false);
        } else if (code === 'KeyB') {
          toggleMusicSetting();
        } else if (code === 'KeyM') {
          toggleSfxSetting();
        } else if (code === 'KeyT') {
          cycleTheme();
        }
        return;
      }

      if (code === 'ArrowUp' || code === 'KeyW') {
        e.preventDefault();
        engine.queueDirection(0, -1);
        return;
      }
      if (code === 'ArrowDown' || code === 'KeyS') {
        e.preventDefault();
        engine.queueDirection(0, 1);
        return;
      }
      if (code === 'ArrowLeft' || code === 'KeyA') {
        e.preventDefault();
        engine.queueDirection(-1, 0);
        return;
      }
      if (code === 'ArrowRight' || code === 'KeyD') {
        e.preventDefault();
        engine.queueDirection(1, 0);
        return;
      }

      if (code === 'Space') {
        e.preventDefault();
        if (engine.phase === 'title') {
          audio.playClick();
          engine.startNewGame({ aiAutoMode: false });
        } else if (engine.phase === 'gameover') {
          if (performance.now() >= gameOverLockUntil) {
            audio.playClick();
            engine.startNewGame({ aiAutoMode: false });
          }
        } else if (engine.phase === 'paused') {
          engine.togglePause();
        } else if (engine.phase === 'playing') {
          engine.setDash(true);
        }
        return;
      }

      if (code === 'ShiftLeft' || code === 'ShiftRight') {
        if (engine.phase === 'playing') {
          engine.setDash(true);
        }
        return;
      }

      if (code === 'Enter') {
        if (engine.phase === 'title') {
          e.preventDefault();
          audio.playClick();
          engine.startNewGame({ aiAutoMode: false });
        } else if (engine.phase === 'gameover' && performance.now() >= gameOverLockUntil) {
          e.preventDefault();
          audio.playClick();
          engine.startNewGame({ aiAutoMode: false });
        }
        return;
      }

      if (code === 'KeyP' || code === 'Escape') {
        if (engine.phase === 'playing' || engine.phase === 'paused') {
          e.preventDefault();
          engine.togglePause();
        }
        return;
      }

      if (code === 'KeyR' && !e.ctrlKey && !e.metaKey) {
        if (engine.phase === 'playing' || engine.phase === 'paused' || engine.phase === 'gameover') {
          e.preventDefault();
          audio.playClick();
          engine.startNewGame({ aiAutoMode: false });
        }
        return;
      }

      if (code === 'KeyB') {
        toggleMusicSetting();
        return;
      }

      if (code === 'KeyM') {
        toggleSfxSetting();
        return;
      }

      if (code === 'KeyT') {
        cycleTheme();
        return;
      }

      if (code === 'KeyI') {
        engine.toggleAIAutopilot();
        syncHeaderButtons();
        syncOverlays();
        return;
      }

      if (key >= '1' && key <= '6') {
        if (engine.phase === 'title') {
          const modes = getAvailableModes();
          const idx = parseInt(key, 10) - 1;
          if (modes[idx]) {
            engine.setMode(modes[idx]);
            renderModeCards();
            syncOverlays();
            resizeBoard();
            audio.playClick();
          }
        }
      }
    });

    global.addEventListener('keyup', (e) => {
      if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        engine.setDash(false);
      }
    });

    global.addEventListener('blur', () => {
      engine.setDash(false);
      if (engine.phase === 'playing' && !engine.aiControlled) {
        engine.togglePause();
      }
    });

    // Low-latency Swipe Controls on Canvas (supports rapid continuous turns without lifting!)
    let touchStartX = 0;
    let touchStartY = 0;
    let touchTracking = false;

    canvas.addEventListener(
      'touchstart',
      (e) => {
        if (!e.touches.length) return;
        audio.init();
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchTracking = true;
      },
      { passive: true }
    );

    canvas.addEventListener(
      'touchmove',
      (e) => {
        if (!touchTracking || !e.touches.length) return;
        e.preventDefault();
        const dx = e.touches[0].clientX - touchStartX;
        const dy = e.touches[0].clientY - touchStartY;
        const threshold = 22;
        if (Math.abs(dx) >= threshold || Math.abs(dy) >= threshold) {
          if (Math.abs(dx) > Math.abs(dy)) {
            engine.queueDirection(dx > 0 ? 1 : -1, 0);
          } else {
            engine.queueDirection(0, dy > 0 ? 1 : -1);
          }
          touchStartX = e.touches[0].clientX;
          touchStartY = e.touches[0].clientY;
        }
      },
      { passive: false }
    );

    canvas.addEventListener('touchend', () => {
      touchTracking = false;
    });

    // On-screen D-Pad buttons
    if (el.touchPad) {
      el.touchPad.querySelectorAll('[data-dir]').forEach((btn) => {
        const trigger = (ev) => {
          ev.preventDefault();
          audio.init();
          const d = btn.dataset.dir;
          if (d === 'up') engine.queueDirection(0, -1);
          else if (d === 'down') engine.queueDirection(0, 1);
          else if (d === 'left') engine.queueDirection(-1, 0);
          else if (d === 'right') engine.queueDirection(1, 0);
        };
        btn.addEventListener('pointerdown', trigger);
      });
      const dashBtn = el.touchPad.querySelector('[data-action="dash"]');
      if (dashBtn) {
        dashBtn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          audio.init();
          engine.setDash(true);
        });
        const releaseDash = () => engine.setDash(false);
        dashBtn.addEventListener('pointerup', releaseDash);
        dashBtn.addEventListener('pointercancel', releaseDash);
        dashBtn.addEventListener('pointerleave', releaseDash);
      }
    }

    // Initial render setup
    renderModeCards();
    renderThemePills();
    renderSkinPills();
    renderOptionPills();
    updateMedalCounter();
    syncOverlays();
    syncHeaderButtons();
    resizeBoard();

    // Main 60-144 FPS Animation Loop
    let lastTime = performance.now();
    function frame(now) {
      const dt = now - lastTime;
      lastTime = now;

      engine.update(dt);
      renderer.render(engine, getActivePalette(), now);
      updateHud();

      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})(window);
