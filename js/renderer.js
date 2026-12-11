/* ============================================================================
 * SERPENT — High-DPI Art-Directed Canvas 2D Renderer (10x Edition)
 * Renders 6 bespoke visual worlds (Terrarium, Arcade Noir, Koi Pond,
 * Phosphor CRT, Kyoto Ink, Abyssal Glow), 5 serpent skins (Classic, Scales,
 * Circuit, Dragon, Prism), ambient atmospheric particles, sub-cell smooth
 * Rival Duel serpents with crowns & respawn beacons, Gauntlet warning/active
 * crystal hazards, fleeing winged golden orbs, PB holographic ghost trails,
 * and Apex Fever spectacle — all with zero-NaN math and silky 60-144fps.
 * ========================================================================== */
(function (global) {
  'use strict';

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function hexToRgb(color) {
    if (!color || typeof color !== 'string') return { r: 16, g: 185, b: 129 };
    if (color[0] === '#') {
      const clean = color.slice(1);
      const full = clean.length === 3
        ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
        : clean.slice(0, 6);
      const num = parseInt(full, 16);
      if (Number.isFinite(num)) {
        return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
      }
    }
    const m = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (m) {
      return {
        r: clamp(Math.round(parseFloat(m[1])), 0, 255),
        g: clamp(Math.round(parseFloat(m[2])), 0, 255),
        b: clamp(Math.round(parseFloat(m[3])), 0, 255)
      };
    }
    return { r: 16, g: 185, b: 129 };
  }

  function mixHex(c1, c2, t) {
    const k = clamp(Number.isFinite(t) ? t : 0, 0, 1);
    const a = hexToRgb(c1);
    const b = hexToRgb(c2);
    const r = Math.round(lerp(a.r, b.r, k));
    const g = Math.round(lerp(a.g, b.g, k));
    const bl = Math.round(lerp(a.b, b.b, k));
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }

  function mixColor3(c1, cMid, c2, t) {
    const k = clamp(Number.isFinite(t) ? t : 0, 0, 1);
    if (k <= 0.5) return mixHex(c1, cMid, k * 2);
    return mixHex(cMid, c2, (k - 0.5) * 2);
  }

  function prismHsl(idx, time, isLight) {
    const raw = (idx * 24 - time * 145) % 360;
    const hue = raw < 0 ? raw + 360 : raw;
    const lum = isLight ? 48 : 60;
    return 'hsl(' + hue.toFixed(1) + ',90%,' + lum + '%)';
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    if (w <= 0 || h <= 0) {
      ctx.beginPath();
      return;
    }
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function isNeighbor(a, b) {
    if (!a || !b) return false;
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
  }

  function safePtIdx(pt, fallback) {
    if (!pt) return fallback;
    if (Number.isFinite(pt.segIdx)) return pt.segIdx;
    if (Number.isFinite(pt.idx)) return pt.idx;
    return fallback;
  }

  class SerpentRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      this.cell = 24;
      this.offsetX = 0;
      this.offsetY = 0;
      this.boardW = 0;
      this.boardH = 0;
      this.cssW = 0;
      this.cssH = 0;
      this.smoothHeadAngle = 0;
      this.smoothRivalAngle = Math.PI;
      this.rivalAngleInit = false;
      this.time = 0;
      this.lastNowMs = 0;
      this.ambientParticles = this._createAmbientPool(28);
    }

    _createAmbientPool(count) {
      const pool = [];
      for (let i = 0; i < count; i++) {
        // Golden-ratio quasi-random scatter so initial frame looks organic & evenly balanced
        const u = ((i * 0.61803398875) % 1);
        const v = (((i * 0.38196601125) + 0.17) % 1);
        pool.push({
          x: u,
          y: v,
          size: 0.65 + ((i * 37) % 100) / 110,
          phase: i * 1.37,
          rot: (i * 0.91) % (Math.PI * 2),
          vrot: ((i % 2 === 0 ? 1 : -1) * (0.45 + ((i * 19) % 10) * 0.08)),
          speed: 0.55 + ((i * 29) % 100) / 140,
          alt: i % 3 === 0,
          foreground: i < 6
        });
      }
      return pool;
    }

    resize(cssWidth, cssHeight, cols, rows) {
      this.dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      const safeCols = Math.max(1, cols || 21);
      const safeRows = Math.max(1, rows || 19);
      const w = Math.max(240, Math.floor(cssWidth || 420));
      const h = Math.max(220, Math.floor(cssHeight || 380));
      const cell = Math.max(10, Math.floor(Math.min(w / safeCols, h / safeRows)));

      this.cell = cell;
      this.boardW = cell * safeCols;
      this.boardH = cell * safeRows;
      this.cssW = this.boardW;
      this.cssH = this.boardH;
      this.offsetX = 0;
      this.offsetY = 0;

      this.canvas.style.width = this.boardW + 'px';
      this.canvas.style.height = this.boardH + 'px';
      this.canvas.width = Math.round(this.boardW * this.dpr);
      this.canvas.height = Math.round(this.boardH * this.dpr);
    }

    _resolveColor(color, colorKey, pal) {
      if (color) return color;
      if (colorKey === 'apple') return pal.apple;
      if (colorKey === 'golden' || colorKey === 'graze' || colorKey === 'orb' || colorKey === 'fleeing') return pal.golden;
      if (colorKey === 'frost') return pal.frost;
      if (colorKey === 'volt') return pal.volt;
      if (colorKey === 'trim') return pal.trim;
      if (colorKey === 'phase') return pal.phase;
      if (colorKey === 'dash') return pal.dashTrail;
      if (colorKey === 'fever') return pal.feverGlow || pal.golden;
      if (colorKey === 'rival') return pal.rivalHead || pal.apple;
      if (colorKey === 'hazard') return pal.hazardSolid || pal.apple;
      return pal.ripple;
    }

    _updateAmbient(dtSec, pal, feverActive) {
      const style = pal.style || 'organic';
      const pool = this.ambientParticles;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        const sp = p.speed * dtSec;
        p.rot += p.vrot * dtSec;

        if (feverActive) {
          // Rising energetic golden embers
          p.y -= sp * 0.22;
          p.x += Math.sin(this.time * 2.4 + p.phase) * sp * 0.09;
        } else if (style === 'sakura' || style === 'koi') {
          // Graceful drifting cherry blossom petals
          p.y += sp * 0.055;
          p.x += (0.032 + Math.sin(this.time * 1.35 + p.phase) * 0.025) * sp;
        } else if (style === 'abyss') {
          // Buoyant bioluminescent plankton spores rising slowly
          p.y -= sp * 0.036;
          p.x += Math.sin(this.time * 0.9 + p.phase) * sp * 0.022;
        } else if (style === 'retro') {
          // Faint rising phosphor flecks
          p.y -= sp * 0.04;
        } else if (style === 'neon') {
          // Subtle drifting cyber motes
          p.y += sp * 0.038;
          p.x += Math.cos(this.time * 0.8 + p.phase) * sp * 0.015;
        } else {
          // Terrarium sunlit pollen / moonlit fireflies
          p.x += Math.cos(this.time * 0.75 + p.phase) * sp * 0.028;
          p.y += Math.sin(this.time * 0.62 + p.phase * 1.3) * sp * 0.024 - sp * 0.008;
        }

        if (p.x > 1.06) p.x -= 1.12;
        else if (p.x < -0.06) p.x += 1.12;
        if (p.y > 1.06) p.y -= 1.12;
        else if (p.y < -0.06) p.y += 1.12;
      }
    }

    render(engine, palette, nowMs) {
      if (!engine || !palette) return;
      const ctx = this.ctx;
      const cols = engine.cols || 21;
      const rows = engine.rows || 19;
      const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
      const dtMs = this.lastNowMs > 0 ? clamp(safeNow - this.lastNowMs, 0, 50) : 16;
      this.lastNowMs = safeNow;
      this.time = safeNow * 0.001;

      if (this.boardW !== this.cell * cols || this.boardH !== this.cell * rows) {
        this.resize(
          this.canvas.parentElement ? this.canvas.parentElement.clientWidth : (this.boardW || 420),
          this.canvas.parentElement ? this.canvas.parentElement.clientHeight : (this.boardH || 380),
          cols,
          rows
        );
      }

      const c = this.cell;
      const feverActive = Boolean(engine.feverActive);

      if (engine.phase !== 'paused') {
        this._updateAmbient(dtMs * 0.001, palette, feverActive);
      }

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      const shake = engine.shake || { x: 0, y: 0 };
      const sx = Number.isFinite(shake.x) ? shake.x : 0;
      const sy = Number.isFinite(shake.y) ? shake.y : 0;

      // Base fill
      ctx.fillStyle = palette.boardBg;
      ctx.fillRect(0, 0, this.boardW, this.boardH);

      ctx.save();
      ctx.translate(sx, sy);

      // 1. Board tiles, theme floor artistry & Fever pulse
      this._drawBoard(ctx, engine, palette, c, feverActive);

      // 2. Background ambient atmospheric layer (zero clutter)
      this._drawAmbientLayer(ctx, palette, c, feverActive, false);

      // 3. Ripples (underneath entities)
      if (Array.isArray(engine.ripples) && engine.ripples.length > 0) {
        this._drawRipples(ctx, engine, palette, c);
      }

      // 4. Personal Best holographic Ghost trail
      if (engine.ghostEnabled !== false && Array.isArray(engine.ghostTrail) && engine.ghostTrail.length > 0) {
        this._drawGhostTrail(ctx, engine.ghostTrail, palette, c);
      }

      // 5. Labyrinth walls
      if (Array.isArray(engine.walls) && engine.walls.length > 0) {
        this._drawWalls(ctx, engine, palette, c);
      }

      // 6. Gauntlet Hazards (warn -> active crystal/laser barriers)
      if (Array.isArray(engine.hazards) && engine.hazards.length > 0) {
        this._drawHazards(ctx, engine.hazards, palette, c);
      }

      // 7. Dimensional Portals
      if (Array.isArray(engine.portals) && engine.portals.length === 2) {
        this._drawPortals(ctx, engine, palette, c);
      }

      // 8. Foods (main apple + extra frenzy apples / fleeing golden orbs + timed special fruit)
      if (engine.food) {
        this._drawMainFood(ctx, engine.food, palette, c, false);
      }
      if (Array.isArray(engine.extraFoods) && engine.extraFoods.length > 0) {
        this._drawExtraFoods(ctx, engine.extraFoods, palette, c, feverActive);
      }
      if (engine.specialFood) {
        this._drawSpecialFood(ctx, engine.specialFood, palette, c);
      }

      // 9. Rival Serpent OR Spawn Countdown Beacon (Rival Duel mode)
      if (engine.rival) {
        this._drawRival(ctx, engine, palette, c);
      }

      // 10. Player Snake (articulated, sub-cell smooth, 5 skins, portal-split aware)
      this._drawSnake(ctx, engine, palette, c, feverActive);

      // 11. Gameplay Juice Particles
      if (Array.isArray(engine.particles) && engine.particles.length > 0) {
        this._drawParticles(ctx, engine, palette, c);
      }

      // 12. Subtle foreground parallax petals / Fever embers
      if (palette.style === 'sakura' || palette.style === 'koi' || feverActive) {
        this._drawAmbientLayer(ctx, palette, c, feverActive, true);
      }

      // 13. Floating Score / Event Popups
      if (Array.isArray(engine.popups) && engine.popups.length > 0) {
        this._drawPopups(ctx, engine, palette, c);
      }

      ctx.restore();

      // 14. Active effect borders, Apex Fever rainbow/gold border, CRT scanlines, flash & vignette
      this._drawPostOverlays(ctx, engine, palette, feverActive);

      ctx.restore();
    }

    _drawBoard(ctx, engine, pal, c, feverActive) {
      const cols = engine.cols || 21;
      const rows = engine.rows || 19;

      // Alternating crisp checkerboard tiles
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? pal.tileA : pal.tileB;
          ctx.fillRect(x * c, y * c, c, c);
        }
      }

      // Theme-specific floor details
      if (pal.style === 'neon') {
        ctx.fillStyle = pal.gridLine;
        for (let y = 1; y < rows; y++) {
          for (let x = 1; x < cols; x++) {
            ctx.fillRect(x * c - 1, y * c - 1, 2, 2);
          }
        }
      } else if (pal.style === 'koi') {
        this._drawLilyPads(ctx, pal, c, cols, rows);
      } else if (pal.style === 'retro') {
        ctx.strokeStyle = pal.gridLine;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 1; x < cols; x++) {
          ctx.moveTo(x * c + 0.5, 0);
          ctx.lineTo(x * c + 0.5, rows * c);
        }
        for (let y = 1; y < rows; y++) {
          ctx.moveTo(0, y * c + 0.5);
          ctx.lineTo(cols * c, y * c + 0.5);
        }
        ctx.stroke();
      } else if (pal.style === 'sakura') {
        this._drawSakuraFloor(ctx, pal, c, cols, rows);
      } else if (pal.style === 'abyss') {
        this._drawAbyssFloor(ctx, pal, c, cols, rows);
      }

      // Ambient center light gradient
      const rad = Math.max(this.boardW, this.boardH) * 0.65;
      const grad = ctx.createRadialGradient(
        this.boardW * 0.5,
        this.boardH * 0.45,
        rad * 0.08,
        this.boardW * 0.5,
        this.boardH * 0.5,
        rad
      );
      grad.addColorStop(0, pal.ambientTint);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.boardW, this.boardH);

      // Subtle rhythmic APEX FEVER floor pulse
      if (feverActive) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 8.5);
        const fGrad = ctx.createRadialGradient(
          this.boardW * 0.5,
          this.boardH * 0.5,
          rad * 0.05,
          this.boardW * 0.5,
          this.boardH * 0.5,
          rad * (0.78 + pulse * 0.14)
        );
        const hue = (this.time * 110) % 360;
        const a0 = pal.isLight ? (0.06 + pulse * 0.04) : (0.08 + pulse * 0.05);
        fGrad.addColorStop(0, 'hsla(' + hue.toFixed(0) + ', 95%, 62%, ' + a0.toFixed(3) + ')');
        fGrad.addColorStop(0.55, 'rgba(251, 191, 36, ' + (a0 * 0.55).toFixed(3) + ')');
        fGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fGrad;
        ctx.fillRect(0, 0, this.boardW, this.boardH);
      }
    }

    _drawLilyPads(ctx, pal, c, cols, rows) {
      const pads = [
        { x: 1.4, y: 1.4, r: 0.95, rot: 0.6 },
        { x: cols - 1.3, y: 1.6, r: 0.85, rot: 2.4 },
        { x: 1.6, y: rows - 1.3, r: 0.8, rot: -1.1 },
        { x: cols - 1.5, y: rows - 1.4, r: 1.05, rot: 3.7 }
      ];
      ctx.save();
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        const sway = Math.sin(this.time * 0.8 + i * 1.7) * 0.06;
        const px = p.x * c;
        const py = p.y * c;
        const pr = p.r * c;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rot + sway);
        ctx.fillStyle = pal.isLight ? 'rgba(34, 139, 94, 0.14)' : 'rgba(52, 211, 153, 0.1)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, pr, 0.22, Math.PI * 2 - 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = pal.isLight ? 'rgba(22, 101, 68, 0.12)' : 'rgba(110, 231, 183, 0.12)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    _drawSakuraFloor(ctx, pal, c, cols, rows) {
      const w = cols * c;
      const h = rows * c;
      ctx.save();

      // Delicate lattice corner marks inspired by Kyoto shoji & temple stone
      ctx.strokeStyle = pal.gridLine;
      ctx.lineWidth = 1;
      for (let y = 1; y < rows; y += 2) {
        for (let x = 1; x < cols; x += 2) {
          const px = x * c;
          const py = y * c;
          ctx.beginPath();
          ctx.moveTo(px - 2.5, py);
          ctx.lineTo(px + 2.5, py);
          ctx.moveTo(px, py - 2.5);
          ctx.lineTo(px, py + 2.5);
          ctx.stroke();
        }
      }

      // Faint calligraphic corner plum branch silhouettes (top-left & bottom-right)
      ctx.strokeStyle = pal.isLight ? 'rgba(68, 54, 46, 0.08)' : 'rgba(244, 114, 182, 0.08)';
      ctx.lineWidth = Math.max(1.5, c * 0.08);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, c * 2.1);
      ctx.quadraticCurveTo(c * 1.4, c * 1.5, c * 2.9, c * 0.65);
      ctx.moveTo(c * 1.2, c * 1.55);
      ctx.quadraticCurveTo(c * 1.7, c * 2.2, c * 2.5, c * 2.3);
      ctx.moveTo(w, h - c * 2.2);
      ctx.quadraticCurveTo(w - c * 1.5, h - c * 1.5, w - c * 3.0, h - c * 0.7);
      ctx.stroke();

      // Soft warm corner blossom aura
      const auraColor = pal.isLight ? 'rgba(244, 114, 182, 0.07)' : 'rgba(251, 191, 36, 0.065)';
      const rCorner = c * 3.8;
      const g1 = ctx.createRadialGradient(0, 0, 0, 0, 0, rCorner);
      g1.addColorStop(0, auraColor);
      g1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, rCorner, rCorner);

      const g2 = ctx.createRadialGradient(w, h, 0, w, h, rCorner);
      g2.addColorStop(0, auraColor);
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(w - rCorner, h - rCorner, rCorner, rCorner);

      ctx.restore();
    }

    _drawAbyssFloor(ctx, pal, c, cols, rows) {
      const w = cols * c;
      const h = rows * c;
      ctx.save();

      // Subtle deep-sea bathymetric sonar contour rings in corners
      ctx.strokeStyle = 'rgba(0, 245, 212, 0.045)';
      ctx.lineWidth = 1;
      const drift = Math.sin(this.time * 0.7) * c * 0.15;
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.arc(0, h, c * (i * 2.1) + drift, -Math.PI * 0.5, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(w, 0, c * (i * 2.0) - drift, Math.PI * 0.5, Math.PI);
        ctx.stroke();
      }

      // Subtle pelagic intersection pinpoints
      ctx.fillStyle = pal.gridLine;
      for (let y = 1; y < rows; y++) {
        for (let x = 1; x < cols; x++) {
          if ((x + y) % 2 === 0) {
            ctx.fillRect(x * c - 0.75, y * c - 0.75, 1.5, 1.5);
          }
        }
      }

      ctx.restore();
    }

    _drawAmbientLayer(ctx, pal, c, feverActive, foregroundOnly) {
      const style = pal.style || 'organic';
      const pool = this.ambientParticles;
      const w = this.boardW;
      const h = this.boardH;
      const baseColor = pal.ambientParticle || 'rgba(255, 255, 255, 0.35)';
      const altColor = pal.ambientParticleAlt || baseColor;

      ctx.save();
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (foregroundOnly && !p.foreground) continue;
        if (!foregroundOnly && p.foreground && (style === 'sakura' || style === 'koi' || feverActive)) continue;

        const px = p.x * w;
        const py = p.y * h;
        const pulse = 0.62 + 0.38 * Math.sin(this.time * 2.3 + p.phase);

        if (feverActive) {
          // Rising golden & prismatic embers!
          const rad = Math.max(1.2, c * 0.085 * p.size);
          ctx.globalAlpha = (foregroundOnly ? 0.52 : 0.42) * pulse;
          ctx.fillStyle = p.alt ? '#fef08a' : (pal.feverGlow || '#fbbf24');
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
          // Tiny warm spark tail
          ctx.globalAlpha *= 0.42;
          ctx.beginPath();
          ctx.arc(px, py + rad * 1.9, rad * 0.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (style === 'sakura' || style === 'koi') {
          // Delicate tumbling cherry blossom petal silhouette!
          const pr = Math.max(2.2, c * (style === 'sakura' ? 0.165 : 0.135) * p.size);
          const flutterScale = 0.55 + 0.45 * Math.abs(Math.cos(this.time * 1.9 + p.phase));
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(p.rot);
          ctx.scale(1, flutterScale);
          ctx.globalAlpha = (foregroundOnly ? 0.36 : 0.58) * (0.8 + 0.2 * pulse);
          ctx.fillStyle = p.alt ? altColor : baseColor;
          ctx.beginPath();
          ctx.moveTo(0, -pr * 0.85);
          ctx.bezierCurveTo(pr * 0.85, -pr * 0.55, pr * 0.72, pr * 0.55, 0, pr * 0.92);
          ctx.bezierCurveTo(-pr * 0.72, pr * 0.55, -pr * 0.85, -pr * 0.55, 0, -pr * 0.85);
          ctx.fill();
          ctx.restore();
        } else if (style === 'abyss') {
          // Bioluminescent plankton spores with faint outer halo
          const rad = Math.max(1.2, c * 0.08 * p.size);
          const col = p.alt ? altColor : baseColor;
          ctx.globalAlpha = 0.18 * pulse;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(px, py, rad * 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.62 * pulse;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        } else if (style === 'retro') {
          // Subtle phosphor dust pixels
          const sz = Math.max(1.5, c * 0.08 * p.size);
          ctx.globalAlpha = 0.34 * pulse;
          ctx.fillStyle = p.alt ? altColor : baseColor;
          ctx.fillRect(px, py, sz, sz);
        } else {
          // Terrarium fireflies / sunlit pollen & Arcade Noir data dust
          const rad = Math.max(1.1, c * 0.075 * p.size);
          const col = p.alt ? altColor : baseColor;
          if (!pal.isLight) {
            ctx.globalAlpha = 0.16 * pulse;
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(px, py, rad * 2.3, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = (pal.isLight ? 0.42 : 0.54) * pulse;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    _drawRipples(ctx, engine, pal, c) {
      for (const r of engine.ripples) {
        // Show gentle ambient water ripples in Koi Pond and Abyssal Glow!
        if (r.isAmbient && pal.style !== 'koi' && pal.style !== 'abyss') continue;
        const maxLife = r.maxLife || 1;
        const t = clamp(r.life / maxLife, 0, 1);
        const alpha = (1 - t) * (r.isAmbient ? 0.32 : 0.65);
        if (alpha <= 0.01) continue;
        const col = this._resolveColor(r.color, r.colorKey, pal);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1, (1 - t) * (r.isAmbient ? 1.7 : 3.2));
        ctx.beginPath();
        ctx.arc(r.x * c, r.y * c, Math.max(0.5, r.r * c), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    _drawGhostTrail(ctx, ghostTrail, pal, c) {
      const len = ghostTrail.length;
      if (len === 0) return;

      const ghostCol = pal.ghostColor || 'rgba(148, 163, 184, 0.3)';
      const headIdx = len - 1;
      const head = ghostTrail[headIdx];
      if (!head || !Number.isFinite(head.x) || !Number.isFinite(head.y)) return;

      ctx.save();

      // Soft dotted holographic trail ribbon connecting contiguous ghost steps
      ctx.strokeStyle = ghostCol;
      ctx.lineWidth = Math.max(1.5, c * 0.11);
      ctx.lineCap = 'round';
      ctx.setLineDash([Math.max(2, c * 0.14), Math.max(2.5, c * 0.16)]);
      ctx.lineDashOffset = -this.time * 18;

      for (let i = 0; i < len - 1; i++) {
        const a = ghostTrail[i];
        const b = ghostTrail[i + 1];
        if (!a || !b || !isNeighbor(a, b)) continue;
        const frac = (i + 1) / len;
        ctx.globalAlpha = 0.25 + frac * 0.45;
        ctx.beginPath();
        ctx.moveTo((a.x + 0.5) * c, (a.y + 0.5) * c);
        ctx.lineTo((b.x + 0.5) * c, (b.y + 0.5) * c);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Tapered translucent ghost trail beads
      for (let i = 0; i < len - 1; i++) {
        const pt = ghostTrail[i];
        if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
        const frac = (i + 1) / len;
        const r = c * (0.14 + frac * 0.16);
        ctx.globalAlpha = 0.18 + frac * 0.34;
        ctx.fillStyle = ghostCol;
        ctx.beginPath();
        ctx.arc((pt.x + 0.5) * c, (pt.y + 0.5) * c, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Holographic PB Ghost Head silhouette
      const hx = (head.x + 0.5) * c;
      const hy = (head.y + 0.5) * c;
      const pulse = 1 + Math.sin(this.time * 5.5) * 0.08;
      const hr = c * 0.34 * pulse;

      // Soft outer holographic ring
      ctx.globalAlpha = 0.52;
      ctx.strokeStyle = ghostCol;
      ctx.lineWidth = Math.max(1.4, c * 0.075);
      ctx.beginPath();
      ctx.arc(hx, hy, hr * 1.18, 0, Math.PI * 2);
      ctx.stroke();

      // Translucent ghost fill
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = ghostCol;
      ctx.beginPath();
      ctx.arc(hx, hy, hr * 0.85, 0, Math.PI * 2);
      ctx.fill();

      // Tiny crisp "PB" holographic marker above ghost head
      const fontSize = Math.max(8, Math.round(c * 0.34));
      ctx.globalAlpha = 0.65;
      ctx.font = '800 ' + fontSize + 'px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = pal.popupText || '#ffffff';
      ctx.fillText('PB', hx, hy - hr * 1.28);

      ctx.restore();
    }

    _drawWalls(ctx, engine, pal, c) {
      const cols = engine.cols || 21;
      const wallSet = engine.wallSet || new Set();
      const pad = Math.max(1.5, c * 0.08);
      const rad = Math.max(3, c * 0.2);

      for (const w of engine.walls) {
        const x = w.x * c;
        const y = w.y * c;
        const hasUp = wallSet.has((w.y - 1) * cols + w.x);
        const hasDown = wallSet.has((w.y + 1) * cols + w.x);
        const hasLeft = wallSet.has(w.y * cols + (w.x - 1));
        const hasRight = wallSet.has(w.y * cols + (w.x + 1));

        const rx = x + (hasLeft ? 0 : pad);
        const ry = y + (hasUp ? 0 : pad);
        const rw = c - (hasLeft ? 0 : pad) - (hasRight ? 0 : pad);
        const rh = c - (hasUp ? 0 : pad) - (hasDown ? 0 : pad);

        // Soft drop shadow
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        roundRectPath(ctx, rx + 1.5, ry + 2.5, rw, rh, rad);
        ctx.fill();

        // Main wall body
        ctx.fillStyle = pal.wallFill;
        roundRectPath(ctx, rx, ry, rw, rh, rad);
        ctx.fill();

        // Elevated top bevel
        ctx.fillStyle = pal.wallTop;
        roundRectPath(ctx, rx + 2, ry + 1.5, Math.max(2, rw - 4), Math.max(2, rh - 4.5), rad * 0.7);
        ctx.fill();

        // Crisp rim highlight
        ctx.strokeStyle = pal.wallStroke;
        ctx.lineWidth = 1;
        roundRectPath(ctx, rx + 0.5, ry + 0.5, rw - 1, rh - 1, rad);
        ctx.stroke();
      }
    }

    _drawHazards(ctx, hazards, pal, c) {
      const warnFill = pal.hazardWarn || 'rgba(249, 115, 22, 0.36)';
      const solidCol = pal.hazardSolid || '#ef4444';
      const pad = Math.max(1.5, c * 0.08);
      const rad = Math.max(3, c * 0.18);

      for (let i = 0; i < hazards.length; i++) {
        const h = hazards[i];
        if (!h || !Number.isFinite(h.x) || !Number.isFinite(h.y)) continue;
        const x = h.x * c;
        const y = h.y * c;
        const rx = x + pad;
        const ry = y + pad;
        const rw = c - pad * 2;
        const rh = c - pad * 2;

        if (h.state === 'warn') {
          const maxMs = h.maxMs || 2400;
          const timerMs = Number.isFinite(h.timerMs) ? h.timerMs : maxMs * 0.5;
          const frac = clamp(timerMs / maxMs, 0, 1);
          const pulse = 0.55 + 0.45 * Math.sin(this.time * (10 + (1 - frac) * 14));

          ctx.save();
          // Pulsing translucent hazard base
          ctx.fillStyle = warnFill;
          ctx.globalAlpha = 0.6 + pulse * 0.35;
          roundRectPath(ctx, rx, ry, rw, rh, rad);
          ctx.fill();

          // Clipped animated diagonal hazard stripes
          ctx.save();
          roundRectPath(ctx, rx, ry, rw, rh, rad);
          ctx.clip();
          ctx.strokeStyle = solidCol;
          ctx.globalAlpha = 0.45 + pulse * 0.35;
          ctx.lineWidth = Math.max(2, c * 0.12);
          const step = Math.max(5, c * 0.32);
          const shift = (this.time * 24) % step;
          ctx.beginPath();
          for (let d = -c; d <= c * 2; d += step) {
            ctx.moveTo(rx + d - shift, ry - 2);
            ctx.lineTo(rx + d - shift - c, ry + rh + 2);
          }
          ctx.stroke();
          ctx.restore();

          // Countdown shrinking outer lock-in outline
          ctx.strokeStyle = solidCol;
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = Math.max(1.6, c * 0.08);
          roundRectPath(ctx, rx + 0.5, ry + 0.5, rw - 1, rh - 1, rad);
          ctx.stroke();

          // Inner lock-in shrinking diamond telegraph
          const cx = x + c * 0.5;
          const cy = y + c * 0.5;
          const dr = c * (0.14 + frac * 0.22);
          ctx.strokeStyle = '#ffffff';
          ctx.globalAlpha = 0.65 + pulse * 0.3;
          ctx.lineWidth = Math.max(1.2, c * 0.06);
          ctx.beginPath();
          ctx.moveTo(cx, cy - dr);
          ctx.lineTo(cx + dr, cy);
          ctx.lineTo(cx, cy + dr);
          ctx.lineTo(cx - dr, cy);
          ctx.closePath();
          ctx.stroke();

          ctx.restore();
        } else {
          // ACTIVE: Glowing solid crystal / laser energy barrier!
          const timerMs = Number.isFinite(h.timerMs) ? h.timerMs : 10000;
          const dissolving = timerMs < 1800;
          const blink = dissolving ? (0.48 + 0.52 * Math.abs(Math.sin(this.time * 18))) : 1;
          const shimmer = 0.5 + 0.5 * Math.sin(this.time * 6 + h.x * 0.9 + h.y * 1.1);

          ctx.save();
          ctx.globalAlpha = blink;

          // Subtle energy bloom behind tile
          ctx.fillStyle = solidCol;
          ctx.globalAlpha = blink * (0.16 + shimmer * 0.1);
          roundRectPath(ctx, x - 1, y - 1, c + 2, c + 2, rad * 1.3);
          ctx.fill();

          // Deep crystal body
          ctx.globalAlpha = blink * 0.92;
          ctx.fillStyle = mixHex(pal.boardBg, solidCol, pal.isLight ? 0.72 : 0.42);
          roundRectPath(ctx, rx, ry, rw, rh, rad);
          ctx.fill();

          // Faceted energy X-lattice
          ctx.strokeStyle = solidCol;
          ctx.lineWidth = Math.max(1.6, c * 0.09);
          ctx.beginPath();
          ctx.moveTo(rx + rw * 0.2, ry + rh * 0.2);
          ctx.lineTo(rx + rw * 0.8, ry + rh * 0.8);
          ctx.moveTo(rx + rw * 0.8, ry + rh * 0.2);
          ctx.lineTo(rx + rw * 0.2, ry + rh * 0.8);
          ctx.stroke();

          // Bright glowing laser frame
          ctx.strokeStyle = solidCol;
          ctx.lineWidth = Math.max(1.8, c * 0.09);
          roundRectPath(ctx, rx + 0.6, ry + 0.6, rw - 1.2, rh - 1.2, rad);
          ctx.stroke();

          // Hot luminous crystal core diamond
          const cx = x + c * 0.5;
          const cy = y + c * 0.5;
          const cr = c * (0.17 + shimmer * 0.04);
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = blink * (0.68 + shimmer * 0.28);
          ctx.beginPath();
          ctx.moveTo(cx, cy - cr);
          ctx.lineTo(cx + cr, cy);
          ctx.lineTo(cx, cy + cr);
          ctx.lineTo(cx - cr, cy);
          ctx.closePath();
          ctx.fill();

          ctx.restore();
        }
      }
    }

    _drawPortals(ctx, engine, pal, c) {
      for (let i = 0; i < engine.portals.length; i++) {
        const p = engine.portals[i];
        const px = (p.x + 0.5) * c;
        const py = (p.y + 0.5) * c;
        const color = i === 0 ? pal.portalA : pal.portalB;
        const rot = this.time * (i === 0 ? 2.4 : -2.4);
        const pulse = 1 + Math.sin(this.time * 5 + i * Math.PI) * 0.08;

        ctx.save();
        ctx.translate(px, py);

        // Outer ambient halo
        const glow = ctx.createRadialGradient(0, 0, c * 0.08, 0, 0, c * 0.85 * pulse);
        glow.addColorStop(0, color);
        glow.addColorStop(0.55, color + '44');
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, c * 0.85 * pulse, 0, Math.PI * 2);
        ctx.fill();

        // Dark dimensional core
        ctx.fillStyle = pal.boardBg;
        ctx.beginPath();
        ctx.arc(0, 0, c * 0.34 * pulse, 0, Math.PI * 2);
        ctx.fill();

        // Spinning glowing vortex arcs
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(2, c * 0.11);
        ctx.lineCap = 'round';
        for (let a = 0; a < 3; a++) {
          const start = rot + (a * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.arc(0, 0, c * 0.42 * pulse, start, start + Math.PI * 0.42);
          ctx.stroke();
        }

        // Inner bright pinwheel
        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = 0.78;
        ctx.lineWidth = Math.max(1.2, c * 0.06);
        ctx.beginPath();
        ctx.arc(0, 0, c * 0.22 * pulse, -rot * 1.5, -rot * 1.5 + Math.PI * 1.1);
        ctx.stroke();

        ctx.restore();
      }
    }

    _drawMainFood(ctx, food, pal, c, isFrenzyBonus) {
      if (!food || !Number.isFinite(food.x) || !Number.isFinite(food.y)) return;
      const fx = (food.x + 0.5) * c;
      const fy = (food.y + 0.5) * c;
      const phaseOff = (food.x * 0.7 + food.y * 0.5);
      const bob = Math.sin(this.time * 4.4 + phaseOff) * (c * 0.045);
      const scale = 1 + Math.sin(this.time * 5.2 + phaseOff) * 0.045;
      const r = c * 0.35 * scale;

      ctx.save();
      ctx.translate(fx, fy + bob);

      // Soft ambient glow
      const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * (isFrenzyBonus ? 2.4 : 2.1));
      glow.addColorStop(0, isFrenzyBonus ? (pal.goldenGlow || pal.appleGlow) : pal.appleGlow);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * (isFrenzyBonus ? 2.4 : 2.1), 0, Math.PI * 2);
      ctx.fill();

      // Golden spinning aura ring on Apex Fever Apple Frenzy bonus apples
      if (isFrenzyBonus) {
        ctx.save();
        ctx.rotate(this.time * 3.2);
        ctx.strokeStyle = pal.feverGlow || pal.golden || '#fbbf24';
        ctx.lineWidth = Math.max(1.4, c * 0.065);
        ctx.setLineDash([c * 0.18, c * 0.14]);
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(0, 0, c * 0.45, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (pal.style === 'retro') {
        // Tactile glowing pixel gem
        ctx.fillStyle = pal.apple;
        roundRectPath(ctx, -r * 0.88, -r * 0.88, r * 1.76, r * 1.76, c * 0.12);
        ctx.fill();
        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(-r * 0.42, -r * 0.42, r * 0.42, r * 0.42);
      } else if (pal.style === 'koi') {
        // Floating 6-petal Lotus Blossom
        const petals = 6;
        ctx.rotate(this.time * 0.45);
        for (let i = 0; i < petals; i++) {
          ctx.save();
          ctx.rotate((i * Math.PI * 2) / petals);
          ctx.fillStyle = i % 2 === 0 ? pal.apple : '#fda4af';
          ctx.beginPath();
          ctx.ellipse(0, -r * 0.52, r * 0.36, r * 0.62, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
        ctx.fill();
      } else if (pal.style === 'sakura') {
        // 5-petal Kyoto Cherry / Camellia Blossom with golden stamen!
        const petals = 5;
        ctx.rotate(this.time * 0.55);
        for (let i = 0; i < petals; i++) {
          ctx.save();
          ctx.rotate((i * Math.PI * 2) / petals);
          ctx.fillStyle = i % 2 === 0 ? pal.apple : (pal.isLight ? '#fb7185' : '#f9a8d4');
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(-r * 0.44, -r * 0.38, -r * 0.42, -r * 1.05, -r * 0.06, -r * 1.06);
          ctx.lineTo(0, -r * 0.84); // classic sakura petal notch!
          ctx.lineTo(r * 0.06, -r * 1.06);
          ctx.bezierCurveTo(r * 0.42, -r * 1.05, r * 0.44, -r * 0.38, 0, 0);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else if (pal.style === 'abyss') {
        // Bioluminescent Pelagic Pearl Orb with concentric shimmer ring!
        ctx.strokeStyle = 'rgba(0, 245, 212, 0.52)';
        ctx.lineWidth = Math.max(1.2, c * 0.055);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = pal.apple;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
        ctx.fill();

        // Warm bioluminescent pearl core
        ctx.fillStyle = '#fef08a';
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(-r * 0.16, -r * 0.16, r * 0.42, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(-r * 0.32, -r * 0.32, r * 0.18, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Glossy artisanal apple
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.95 - bob, r * 0.72, r * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = pal.apple;
        ctx.beginPath();
        ctx.arc(0, r * 0.06, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255,255,255,0.48)';
        ctx.beginPath();
        ctx.ellipse(-r * 0.32, -r * 0.24, r * 0.24, r * 0.14, -0.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = pal.isLight ? '#713f12' : '#d6d3d1';
        ctx.lineWidth = Math.max(1.4, c * 0.07);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.78);
        ctx.quadraticCurveTo(r * 0.1, -r * 1.18, r * 0.28, -r * 1.24);
        ctx.stroke();

        ctx.fillStyle = pal.appleLeaf;
        ctx.beginPath();
        ctx.ellipse(r * 0.34, -r * 0.96, r * 0.36, r * 0.19, -0.45, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    _drawExtraFoods(ctx, extraFoods, pal, c, feverActive) {
      for (let i = 0; i < extraFoods.length; i++) {
        const f = extraFoods[i];
        if (!f || !Number.isFinite(f.x) || !Number.isFinite(f.y)) continue;
        if (f.fleeing === true) {
          this._drawFleeingOrb(ctx, f, pal, c);
        } else {
          this._drawMainFood(ctx, f, pal, c, feverActive || true);
        }
      }
    }

    _drawFleeingOrb(ctx, f, pal, c) {
      const fx = (f.x + 0.5) * c;
      const fy = (f.y + 0.5) * c;
      const dartBob = Math.sin(this.time * 13 + f.x) * c * 0.07;
      const dartSway = Math.cos(this.time * 11 + f.y) * c * 0.04;
      const flap = Math.sin(this.time * 26) * 0.55;
      const r = c * 0.31;
      const gold = pal.golden || '#facc15';

      ctx.save();
      ctx.translate(fx + dartSway, fy + dartBob);

      // Radiant golden aura
      const glow = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, c * 0.95);
      glow.addColorStop(0, pal.goldenGlow || 'rgba(250, 204, 21, 0.6)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, c * 0.95, 0, Math.PI * 2);
      ctx.fill();

      // Orbiting / trailing golden sparkles
      for (let s = 0; s < 3; s++) {
        const a = this.time * 5.2 + (s * Math.PI * 2) / 3;
        const sx = Math.cos(a) * c * 0.44;
        const sy = Math.sin(a) * c * 0.34;
        const sr = Math.max(1.2, c * (0.065 + 0.025 * Math.sin(this.time * 12 + s)));
        ctx.fillStyle = '#fef9c3';
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Optional countdown expiry arc
      if (Number.isFinite(f.remainingMs) && Number.isFinite(f.maxMs) && f.maxMs > 0) {
        const frac = clamp(f.remainingMs / f.maxMs, 0, 1);
        ctx.strokeStyle = gold;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = Math.max(1.5, c * 0.065);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, c * 0.47, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Twin fluttering golden-white wings (snitch / golden sprite aesthetic!)
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(side, 1);
        ctx.rotate(-0.35 + flap);
        ctx.fillStyle = 'rgba(254, 249, 195, 0.86)';
        ctx.beginPath();
        ctx.moveTo(r * 0.42, 0);
        ctx.quadraticCurveTo(r * 1.45, -r * 0.95, r * 1.85, -r * 0.25);
        ctx.quadraticCurveTo(r * 1.32, r * 0.28, r * 0.42, r * 0.18);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = gold;
        ctx.lineWidth = Math.max(1, c * 0.04);
        ctx.stroke();
        ctx.restore();
      }

      // Glowing golden orb body
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Faceted bright diamond gleam inside orb
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.56);
      ctx.lineTo(r * 0.4, 0);
      ctx.lineTo(0, r * 0.56);
      ctx.lineTo(-r * 0.4, 0);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    _drawSpecialFood(ctx, sp, pal, c) {
      if (!sp || !Number.isFinite(sp.x) || !Number.isFinite(sp.y)) return;
      const fx = (sp.x + 0.5) * c;
      const fy = (sp.y + 0.5) * c;
      const maxMs = sp.maxMs || 9000;
      const frac = clamp((sp.remainingMs || 0) / maxMs, 0, 1);
      const urgent = frac < 0.26 ? 1 + Math.sin(this.time * 24) * 0.1 : 1;
      const pulse = (1 + Math.sin(this.time * 6) * 0.06) * urgent;

      const colorMap = {
        golden: [pal.golden, pal.goldenGlow],
        frost: [pal.frost, pal.frostGlow],
        volt: [pal.volt, pal.voltGlow],
        trim: [pal.trim, pal.trimGlow],
        phase: [pal.phase, pal.phaseGlow]
      };
      const [color, glowCol] = colorMap[sp.type] || [pal.golden, pal.goldenGlow];
      const r = c * 0.36 * pulse;

      ctx.save();
      ctx.translate(fx, fy);

      // Ambient glow
      const glow = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, c * 0.9);
      glow.addColorStop(0, glowCol);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, c * 0.9, 0, Math.PI * 2);
      ctx.fill();

      // Countdown radial ring
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = Math.max(1.8, c * 0.08);
      ctx.beginPath();
      ctx.arc(0, 0, c * 0.48, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, c * 0.48, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();

      // Distinct unmistakable emblem per power-up type
      ctx.fillStyle = color;
      if (sp.type === 'golden') {
        ctx.rotate(this.time * 1.4);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 === 0 ? r * 1.05 : r * 0.46;
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else if (sp.type === 'frost') {
        ctx.rotate(this.time * 0.9);
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(2, c * 0.09);
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * -r, Math.sin(a) * -r);
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          ctx.stroke();
        }
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
        ctx.fill();
      } else if (sp.type === 'volt') {
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(r * 0.14, -r * 0.62);
        ctx.lineTo(-r * 0.36, r * 0.05);
        ctx.lineTo(0, r * 0.05);
        ctx.lineTo(-r * 0.16, r * 0.62);
        ctx.lineTo(r * 0.38, -r * 0.08);
        ctx.lineTo(0.02 * r, -r * 0.08);
        ctx.closePath();
        ctx.fill();
      } else if (sp.type === 'trim') {
        ctx.rotate(Math.PI / 4 + Math.sin(this.time * 3) * 0.18);
        roundRectPath(ctx, -r * 0.72, -r * 0.72, r * 1.44, r * 1.44, r * 0.22);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.5, c * 0.075);
        ctx.beginPath();
        ctx.moveTo(-r * 0.35, -r * 0.35);
        ctx.lineTo(r * 0.35, r * 0.35);
        ctx.moveTo(r * 0.35, -r * 0.35);
        ctx.lineTo(-r * 0.35, r * 0.35);
        ctx.stroke();
      } else if (sp.type === 'phase') {
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff7ed';
        ctx.lineWidth = Math.max(1.6, c * 0.08);
        ctx.setLineDash([r * 0.45, r * 0.32]);
        ctx.rotate(-this.time * 2.5);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    /**
     * Build continuous sub-cell-interpolated spine chains for any snake entity
     * (player or rival) — handles turns, growth, tail retraction, wraps, portals.
     */
    _buildChainsForEntity(segs, prev, dir, alpha, prevGrew, prevTrimmed, angleProp, isRival) {
      if (!Array.isArray(segs) || segs.length === 0) {
        return { chains: [], headPos: null, headAngle: 0, totalLen: 0 };
      }
      const len = segs.length;
      const safeAlpha = clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1);
      const safeDir = dir && Number.isFinite(dir.x) && Number.isFinite(dir.y) ? dir : { x: 1, y: 0 };
      const safePrev = Array.isArray(prev) ? prev : [];

      const groups = [];
      let currentGroup = [{ x: segs[0].x + 0.5, y: segs[0].y + 0.5, segIdx: 0 }];
      for (let i = 1; i < len; i++) {
        const contIdx = i - 1 + safeAlpha;
        if (isNeighbor(segs[i - 1], segs[i])) {
          currentGroup.push({ x: segs[i].x + 0.5, y: segs[i].y + 0.5, segIdx: contIdx });
        } else {
          groups.push(currentGroup);
          currentGroup = [{ x: segs[i].x + 0.5, y: segs[i].y + 0.5, segIdx: contIdx }];
        }
      }
      groups.push(currentGroup);

      // Interpolate head tip
      const headGroup = groups[0];
      if (safePrev.length > 0 && safePrev[0]) {
        const p0 = safePrev[0];
        const c0 = segs[0];
        if (isNeighbor(p0, c0)) {
          headGroup[0] = {
            x: lerp(p0.x + 0.5, c0.x + 0.5, safeAlpha),
            y: lerp(p0.y + 0.5, c0.y + 0.5, safeAlpha),
            segIdx: 0
          };
        } else if (p0.x === c0.x && p0.y === c0.y) {
          headGroup[0] = { x: c0.x + 0.5, y: c0.y + 0.5, segIdx: 0 };
        } else {
          const enterFromX = c0.x + 0.5 - safeDir.x;
          const enterFromY = c0.y + 0.5 - safeDir.y;
          headGroup[0] = {
            x: lerp(enterFromX, c0.x + 0.5, safeAlpha),
            y: lerp(enterFromY, c0.y + 0.5, safeAlpha),
            segIdx: 0
          };
          if (headGroup.length === 1) {
            headGroup.push({ x: enterFromX, y: enterFromY, segIdx: safeAlpha });
          }
        }
      }

      // Interpolate tail tip when retracting
      const lastGroup = groups[groups.length - 1];
      if (!prevGrew && !prevTrimmed && safePrev.length === len && len >= 2) {
        const pTail = safePrev[len - 1];
        const cTail = segs[len - 1];
        if (isNeighbor(pTail, cTail)) {
          lastGroup.push({
            x: lerp(pTail.x + 0.5, cTail.x + 0.5, safeAlpha),
            y: lerp(pTail.y + 0.5, cTail.y + 0.5, safeAlpha),
            segIdx: len - 1
          });
        }
      }

      // Smooth head angle
      const targetAngle = Math.atan2(safeDir.y, safeDir.x);
      if (isRival && !this.rivalAngleInit) {
        this[angleProp] = targetAngle;
        this.rivalAngleInit = true;
      } else {
        let diff = targetAngle - (Number.isFinite(this[angleProp]) ? this[angleProp] : targetAngle);
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this[angleProp] = (Number.isFinite(this[angleProp]) ? this[angleProp] : targetAngle) + diff * 0.36;
      }

      return {
        chains: groups,
        headPos: headGroup[0],
        headAngle: this[angleProp],
        totalLen: len
      };
    }

    _buildInterpolatedChains(engine) {
      const alpha = engine.phase === 'gameover' ? 1 : engine.tickProgress;
      return this._buildChainsForEntity(
        engine.segments,
        engine.prevSegments,
        engine.dir,
        alpha,
        Boolean(engine.prevGrew),
        Boolean(engine.prevTrimmed),
        'smoothHeadAngle',
        false
      );
    }

    /**
     * Densify a grid-cell chain into smooth arc-rounded spine points with
     * guaranteed zero-NaN finite coordinates and exact continuous index.
     */
    _sampleSmoothChain(chain, totalLen) {
      if (!Array.isArray(chain) || chain.length === 0) return [];
      if (chain.length === 1) {
        const p0 = chain[0];
        return [{
          x: Number.isFinite(p0.x) ? p0.x : 0,
          y: Number.isFinite(p0.y) ? p0.y : 0,
          idx: safePtIdx(p0, 0)
        }];
      }

      const samples = [];
      const stepsPerSeg = 6;
      const pts = chain;
      const p0x = Number.isFinite(pts[0].x) ? pts[0].x : 0;
      const p0y = Number.isFinite(pts[0].y) ? pts[0].y : 0;
      samples.push({ x: p0x, y: p0y, idx: safePtIdx(pts[0], 0) });

      for (let i = 0; i < pts.length - 1; i++) {
        const pCurr = pts[i];
        const pNext = pts[i + 1];
        const currX = Number.isFinite(pCurr.x) ? pCurr.x : 0;
        const currY = Number.isFinite(pCurr.y) ? pCurr.y : 0;
        const nextX = Number.isFinite(pNext.x) ? pNext.x : currX;
        const nextY = Number.isFinite(pNext.y) ? pNext.y : currY;
        const currIdx = safePtIdx(pCurr, i);
        const nextIdx = safePtIdx(pNext, i + 1);
        const isLast = i === pts.length - 2;

        if (i === 0 && isLast) {
          for (let s = 1; s <= stepsPerSeg; s++) {
            const t = s / stepsPerSeg;
            samples.push({
              x: lerp(currX, nextX, t),
              y: lerp(currY, nextY, t),
              idx: lerp(currIdx, nextIdx, t)
            });
          }
        } else {
          const prevPt = i > 0 ? pts[i - 1] : null;
          const prevX = prevPt && Number.isFinite(prevPt.x) ? prevPt.x : currX;
          const prevY = prevPt && Number.isFinite(prevPt.y) ? prevPt.y : currY;
          const prevIdx = prevPt ? safePtIdx(prevPt, i - 1) : currIdx;

          const start = i === 0
            ? { x: currX, y: currY, idx: currIdx }
            : { x: (prevX + currX) * 0.5, y: (prevY + currY) * 0.5, idx: (prevIdx + currIdx) * 0.5 };
          const end = isLast
            ? { x: nextX, y: nextY, idx: nextIdx }
            : { x: (currX + nextX) * 0.5, y: (currY + nextY) * 0.5, idx: (currIdx + nextIdx) * 0.5 };

          for (let s = 1; s <= stepsPerSeg; s++) {
            const t = s / stepsPerSeg;
            const omt = 1 - t;
            samples.push({
              x: omt * omt * start.x + 2 * omt * t * currX + t * t * end.x,
              y: omt * omt * start.y + 2 * omt * t * currY + t * t * end.y,
              idx: lerp(start.idx, end.idx, t)
            });
          }

          if (isLast) {
            const last = samples[samples.length - 1];
            if (Math.hypot(last.x - nextX, last.y - nextY) > 0.01) {
              samples.push({ x: nextX, y: nextY, idx: nextIdx });
            }
          }
        }
      }

      return samples;
    }

    _bolusBoostAt(segIdx, boluses, tickProgress) {
      if (!Array.isArray(boluses) || boluses.length === 0) return 0;
      const alpha = Number.isFinite(tickProgress) ? tickProgress : 0;
      let boost = 0;
      for (const b of boluses) {
        const bPos = b.dist + alpha;
        const d = segIdx - bPos;
        if (Math.abs(d) < 1.8) {
          boost = Math.max(boost, Math.exp(-d * d * 1.45));
        }
      }
      return boost;
    }

    _localTangent(pts, i, fallbackAngle) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      if (!a || !b) return fallbackAngle;
      // Vector pointing toward head (from higher index toward lower index)
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      if (dx * dx + dy * dy > 1e-7) return Math.atan2(dy, dx);
      return fallbackAngle;
    }

    _bodyColorAt(frac, idx, pal, skinId, voltActive, frostActive) {
      let fill;
      if (skinId === 'prism') {
        fill = prismHsl(idx, this.time, pal.isLight);
      } else if (pal.snakeBodyMid) {
        fill = mixColor3(pal.snakeBodyA, pal.snakeBodyMid, pal.snakeBodyB, frac);
      } else {
        fill = mixHex(pal.snakeBodyA, pal.snakeBodyB, frac);
      }

      if (voltActive && Math.floor(idx * 2 - this.time * 16) % 3 === 0) {
        fill = pal.volt;
      } else if (frostActive && frac > 0.15) {
        fill = mixHex(fill, pal.frost, 0.28);
      }
      return fill;
    }

    _drawSnake(ctx, engine, pal, c, feverActive) {
      const { chains, headPos, headAngle, totalLen } = this._buildInterpolatedChains(engine);
      if (!chains.length || !headPos) return;

      const skinId = engine.skinId || 'classic';
      const effects = engine.effects || { phase: 0, volt: 0, frost: 0 };
      const phaseActive = (effects.phase || 0) > 0;
      const phaseBlink = phaseActive && effects.phase < 1600 && Math.floor(this.time * 12) % 2 === 0;
      const voltActive = (effects.volt || 0) > 0;
      const frostActive = (effects.frost || 0) > 0;

      ctx.save();
      if (phaseActive) {
        ctx.globalAlpha = phaseBlink ? 0.88 : 0.68;
      }

      if (pal.style === 'retro') {
        this._drawRetroSnake(ctx, chains, engine, pal, c, totalLen, headPos, headAngle, skinId, feverActive);
        ctx.restore();
        return;
      }

      const sampledChains = chains.map((ch) => this._sampleSmoothChain(ch, totalLen));

      // 1. Under-body appendages: Koi fins, Abyssal pelagic fins, or Dragon tail plume
      if (skinId === 'dragon') {
        this._drawDragonTailPlume(ctx, sampledChains, pal, c, headAngle);
      } else if (pal.style === 'koi' || pal.style === 'abyss') {
        this._drawAquaticFins(ctx, sampledChains, pal, c);
      }

      // 2. Ambient drop shadow pass
      ctx.save();
      ctx.fillStyle = pal.snakeShadow;
      const shadowOffY = c * 0.12;
      const shadowOffX = c * 0.05;
      for (const pts of sampledChains) {
        for (let i = pts.length - 1; i >= 0; i--) {
          const p = pts[i];
          const frac = clamp(p.idx / Math.max(1, totalLen), 0, 1);
          const r = c * (0.41 - frac * 0.21);
          ctx.beginPath();
          ctx.arc(p.x * c + shadowOffX, p.y * c + shadowOffY, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 3. Articulated tapered body discs (drawn tail -> head so overlaps layer naturally!)
      for (let ci = sampledChains.length - 1; ci >= 0; ci--) {
        const pts = sampledChains[ci];
        for (let i = pts.length - 1; i >= 0; i--) {
          const p = pts[i];
          const frac = clamp(p.idx / Math.max(1, totalLen), 0, 1);
          const bolus = this._bolusBoostAt(p.idx, engine.boluses, engine.tickProgress);
          const baseRadius = 0.415 - Math.pow(frac, 1.45) * 0.235;
          const r = c * (baseRadius + bolus * 0.115);

          const fill = this._bodyColorAt(frac, p.idx, pal, skinId, voltActive, frostActive);

          // Luminous aura halo on Neon, Abyss, Dash, Volt, or heightened APEX FEVER luminosity!
          if ((feverActive || pal.style === 'neon' || pal.style === 'abyss' || engine.dashHeld || voltActive) && i % 3 === 0) {
            ctx.save();
            ctx.globalAlpha *= feverActive ? 0.30 : 0.21;
            ctx.fillStyle = feverActive
              ? prismHsl(p.idx * 0.7, this.time * 1.4, false)
              : voltActive
                ? pal.volt
                : (pal.style === 'abyss' ? fill : pal.snakeBodyA);
            ctx.beginPath();
            ctx.arc(p.x * c, p.y * c, r * (feverActive ? 1.62 : 1.44), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.arc(p.x * c, p.y * c, r, 0, Math.PI * 2);
          ctx.fill();

          // Classic / theme-signature dorsal markings (when skin is classic, or subtle on scales/dragon)
          if (skinId === 'classic') {
            if (pal.style === 'koi') {
              const band = Math.sin(p.idx * 0.62 + 0.4);
              if (band > 0.18 && frac < 0.88) {
                ctx.fillStyle = pal.snakePattern;
                ctx.beginPath();
                ctx.arc(p.x * c, p.y * c, r * 0.99, 0, Math.PI * 2);
                ctx.fill();
              } else if (Math.sin(p.idx * 1.35 + 2.3) > 0.78 && frac > 0.18 && frac < 0.8) {
                ctx.fillStyle = pal.snakeInk;
                ctx.beginPath();
                ctx.arc(p.x * c + r * 0.1, p.y * c - r * 0.08, r * 0.56, 0, Math.PI * 2);
                ctx.fill();
              }
            } else if (pal.style === 'sakura') {
              // Sumi-e vermilion brush strokes & kintsugi gold flecks!
              if (pal.isLight) {
                if (Math.sin(p.idx * 0.85 + 0.6) > 0.58 && frac > 0.08 && frac < 0.85) {
                  ctx.fillStyle = pal.snakePattern;
                  ctx.beginPath();
                  ctx.arc(p.x * c, p.y * c, r * 0.62, 0, Math.PI * 2);
                  ctx.fill();
                } else if (i % 6 === 0 && frac < 0.86) {
                  ctx.fillStyle = pal.snakeGold || '#d97706';
                  ctx.beginPath();
                  ctx.arc(p.x * c, p.y * c - r * 0.15, r * 0.24, 0, Math.PI * 2);
                  ctx.fill();
                }
              } else if (i % 5 === 0 && i > 2 && frac < 0.88) {
                ctx.fillStyle = pal.snakeBelly;
                ctx.beginPath();
                ctx.arc(p.x * c, p.y * c - r * 0.14, r * 0.38, 0, Math.PI * 2);
                ctx.fill();
              }
            } else if (pal.style === 'abyss') {
              // Glowing bioluminescent lateral-line pore dots!
              if (i % 5 === 0 && i > 2 && frac < 0.88) {
                const ang = this._localTangent(pts, i, headAngle);
                const nx = -Math.sin(ang) * r * 0.52;
                const ny = Math.cos(ang) * r * 0.52;
                const glowDot = 0.55 + 0.45 * Math.sin(this.time * 5 - p.idx * 0.8);
                ctx.save();
                ctx.globalAlpha *= glowDot;
                ctx.fillStyle = '#fef9c3';
                ctx.beginPath();
                ctx.arc(p.x * c + nx, p.y * c + ny, Math.max(1, r * 0.17), 0, Math.PI * 2);
                ctx.arc(p.x * c - nx, p.y * c - ny, Math.max(1, r * 0.17), 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
              }
            } else if (i % 5 === 0 && i > 2 && frac < 0.88) {
              ctx.fillStyle = pal.snakeBelly;
              ctx.beginPath();
              ctx.arc(p.x * c, p.y * c - r * 0.16, r * 0.42, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Glowing digesting bolus core
          if (bolus > 0.25) {
            ctx.save();
            ctx.globalAlpha *= bolus * 0.55;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(p.x * c, p.y * c, r * 0.55, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }

      // 4. Sculptural Skin Overlay Passes (scales, circuit, dragon, prism)
      if (skinId === 'scales') {
        this._drawScalesSkin(ctx, sampledChains, pal, c, totalLen, headAngle);
      } else if (skinId === 'circuit') {
        this._drawCircuitSkin(ctx, sampledChains, pal, c, totalLen, headAngle);
      } else if (skinId === 'dragon') {
        this._drawDragonSpine(ctx, sampledChains, pal, c, totalLen, headAngle);
      } else if (skinId === 'prism') {
        this._drawPrismSheen(ctx, sampledChains, pal, c, totalLen);
      }

      // 5. Dragon ornate crest/mane tufts behind the head!
      if (skinId === 'dragon') {
        this._drawDragonCrest(ctx, headPos, headAngle, pal, c);
      }

      // 6. Expressive Animated Head
      this._drawExpressiveHead(ctx, headPos, headAngle, engine, pal, c, skinId);

      ctx.restore();
    }

    _drawScalesSkin(ctx, sampledChains, pal, c, totalLen, headAngle) {
      ctx.save();
      ctx.lineWidth = Math.max(0.85, c * 0.042);
      for (let ci = sampledChains.length - 1; ci >= 0; ci--) {
        const pts = sampledChains[ci];
        for (let i = pts.length - 2; i >= 1; i -= 3) {
          const p = pts[i];
          const frac = clamp(p.idx / Math.max(1, totalLen), 0, 1);
          if (frac > 0.94) continue;
          const r = c * (0.41 - Math.pow(frac, 1.45) * 0.22);
          const ang = this._localTangent(pts, i, headAngle);
          const shimmer = 0.5 + 0.5 * Math.sin(p.idx * 0.78 - this.time * 4.6);

          ctx.save();
          ctx.translate(p.x * c, p.y * c);
          ctx.rotate(ang);

          // Overlapping diamond dorsal scale plate
          ctx.beginPath();
          ctx.moveTo(r * 0.88, 0);
          ctx.lineTo(0, -r * 0.72);
          ctx.lineTo(-r * 0.72, 0);
          ctx.lineTo(0, r * 0.72);
          ctx.closePath();

          ctx.fillStyle = pal.isLight
            ? 'rgba(255, 255, 255, ' + (0.14 + shimmer * 0.28).toFixed(3) + ')'
            : 'rgba(255, 255, 255, ' + (0.12 + shimmer * 0.34).toFixed(3) + ')';
          ctx.fill();

          ctx.strokeStyle = pal.isLight ? 'rgba(0, 0, 0, 0.22)' : 'rgba(0, 0, 0, 0.34)';
          ctx.stroke();

          // Inner specular ridge line
          ctx.strokeStyle = 'rgba(255, 255, 255, ' + (0.24 + shimmer * 0.42).toFixed(3) + ')';
          ctx.lineWidth = Math.max(0.7, c * 0.035);
          ctx.beginPath();
          ctx.moveTo(r * 0.58, 0);
          ctx.lineTo(-r * 0.28, 0);
          ctx.stroke();

          ctx.restore();
        }
      }
      ctx.restore();
    }

    _drawCircuitSkin(ctx, sampledChains, pal, c, totalLen, headAngle) {
      const traceCol = pal.isLight ? '#06b6d4' : '#67e8f9';
      const pulseCol = '#ffffff';

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (let ci = 0; ci < sampledChains.length; ci++) {
        const pts = sampledChains[ci];
        if (pts.length < 2) continue;

        // Recessed dark tech channel
        ctx.strokeStyle = 'rgba(2, 6, 18, 0.48)';
        ctx.lineWidth = Math.max(2.6, c * 0.22);
        ctx.beginPath();
        ctx.moveTo(pts[0].x * c, pts[0].y * c);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x * c, pts[i].y * c);
        }
        ctx.stroke();

        // Crisp luminous PCB center trace
        ctx.strokeStyle = traceCol;
        ctx.lineWidth = Math.max(1.3, c * 0.085);
        ctx.beginPath();
        ctx.moveTo(pts[0].x * c, pts[0].y * c);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x * c, pts[i].y * c);
        }
        ctx.stroke();

        // Branch nodes & pulsing energy packets surging down the spine!
        for (let i = 2; i < pts.length - 1; i += 2) {
          const p = pts[i];
          const frac = clamp(p.idx / Math.max(1, totalLen), 0, 1);
          if (frac > 0.92) continue;
          const r = c * (0.41 - Math.pow(frac, 1.45) * 0.22);

          // Alternating PCB solder nodes + short perpendicular circuit traces
          if (i % 6 === 0) {
            const ang = this._localTangent(pts, i, headAngle);
            const side = ((Math.floor(i / 6) % 2) === 0) ? 1 : -1;
            const nx = -Math.sin(ang) * side;
            const ny = Math.cos(ang) * side;
            const bx = p.x * c + nx * r * 0.62;
            const by = p.y * c + ny * r * 0.62;

            ctx.strokeStyle = traceCol;
            ctx.lineWidth = Math.max(1, c * 0.055);
            ctx.beginPath();
            ctx.moveTo(p.x * c, p.y * c);
            ctx.lineTo(bx, by);
            ctx.stroke();

            ctx.fillStyle = traceCol;
            ctx.beginPath();
            ctx.arc(bx, by, Math.max(1.2, c * 0.065), 0, Math.PI * 2);
            ctx.fill();
          }

          // Pulsing energy packet running down body!
          const wave = Math.sin(p.idx * 0.9 - this.time * 10.5);
          if (wave > 0.62) {
            const intensity = (wave - 0.62) / 0.38;
            ctx.fillStyle = traceCol;
            ctx.globalAlpha = 0.45 * intensity;
            ctx.beginPath();
            ctx.arc(p.x * c, p.y * c, Math.max(2, c * 0.17 * intensity), 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = pulseCol;
            ctx.globalAlpha = 0.92 * intensity;
            ctx.beginPath();
            ctx.arc(p.x * c, p.y * c, Math.max(1.2, c * 0.095 * intensity), 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }
      }

      ctx.restore();
    }

    _drawDragonSpine(ctx, sampledChains, pal, c, totalLen, headAngle) {
      const gold = pal.snakeGold || pal.golden || '#fbbf24';
      const goldTip = '#fef9c3';

      ctx.save();
      for (let ci = sampledChains.length - 1; ci >= 0; ci--) {
        const pts = sampledChains[ci];
        for (let i = pts.length - 2; i >= 2; i -= 3) {
          const p = pts[i];
          const frac = clamp(p.idx / Math.max(1, totalLen), 0, 1);
          if (frac > 0.93) continue;
          const r = c * (0.40 - Math.pow(frac, 1.45) * 0.20);
          const ang = this._localTangent(pts, i, headAngle);

          ctx.save();
          ctx.translate(p.x * c, p.y * c);
          ctx.rotate(ang);

          // Sculpted swept-back golden dorsal ridge spike with crisp dark edge
          ctx.fillStyle = gold;
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
          ctx.lineWidth = Math.max(0.8, c * 0.038);
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(r * 0.72, 0);
          ctx.lineTo(-r * 0.62, -r * 0.42);
          ctx.lineTo(-r * 0.26, 0);
          ctx.lineTo(-r * 0.62, r * 0.42);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Bright gilded ridge spine highlight
          ctx.fillStyle = goldTip;
          ctx.beginPath();
          ctx.moveTo(r * 0.62, 0);
          ctx.lineTo(-r * 0.24, -r * 0.15);
          ctx.lineTo(-r * 0.24, r * 0.15);
          ctx.closePath();
          ctx.fill();

          ctx.restore();
        }
      }
      ctx.restore();
    }

    _drawDragonCrest(ctx, headPos, headAngle, pal, c) {
      const r = c * 0.455;
      const gold = pal.snakeGold || pal.golden || '#fbbf24';
      const maneAccent = pal.apple || '#f43f5e';
      const flutter = Math.sin(this.time * 7.5) * 0.14;

      ctx.save();
      ctx.translate(headPos.x * c, headPos.y * c);
      ctx.rotate(headAngle);

      // Flowing gilded crest / mane tufts flaring behind the cheeks!
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(1, side);

        // Outer flame mane plumes
        for (let k = 0; k < 3; k++) {
          const spread = 0.42 + k * 0.28 + flutter * (k === 1 ? 1 : -0.6);
          const len = r * (1.28 - k * 0.16);
          ctx.fillStyle = k === 1 ? gold : maneAccent;
          ctx.beginPath();
          ctx.moveTo(-r * 0.15, r * 0.35);
          ctx.quadraticCurveTo(-len * 0.65, r * (0.7 + spread * 0.9), -len * 1.15, r * (0.42 + spread * 0.62));
          ctx.quadraticCurveTo(-len * 0.58, r * (0.38 + spread * 0.32), -r * 0.42, r * 0.12);
          ctx.closePath();
          ctx.fill();
        }

        // Sweeping curved golden Imperial Dragon horn!
        ctx.strokeStyle = gold;
        ctx.lineWidth = Math.max(1.8, c * 0.095);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(r * 0.05, r * 0.42);
        ctx.quadraticCurveTo(-r * 0.72, r * 0.92, -r * 1.38, r * 0.68);
        ctx.stroke();

        // Ivory-gold horn glint
        ctx.strokeStyle = '#fef9c3';
        ctx.lineWidth = Math.max(0.9, c * 0.042);
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, r * 0.76);
        ctx.quadraticCurveTo(-r * 0.95, r * 0.80, -r * 1.34, r * 0.67);
        ctx.stroke();

        ctx.restore();
      }

      ctx.restore();
    }

    _drawDragonTailPlume(ctx, sampledChains, pal, c, headAngle) {
      const tailChain = sampledChains[sampledChains.length - 1];
      if (!tailChain || tailChain.length < 2) return;
      const tip = tailChain[tailChain.length - 1];
      const prev = tailChain[tailChain.length - 2];
      const dx = tip.x - prev.x;
      const dy = tip.y - prev.y;
      const tailAngle = (dx * dx + dy * dy > 1e-7) ? Math.atan2(dy, dx) : (headAngle + Math.PI);
      const wag = Math.sin(this.time * 9) * 0.22;
      const gold = pal.snakeGold || pal.golden || '#fbbf24';

      ctx.save();
      ctx.translate(tip.x * c, tip.y * c);
      ctx.rotate(tailAngle + wag);

      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.moveTo(-c * 0.1, 0);
      ctx.quadraticCurveTo(c * 0.22, -c * 0.34, c * 0.56, -c * 0.18);
      ctx.quadraticCurveTo(c * 0.32, 0, c * 0.62, 0);
      ctx.quadraticCurveTo(c * 0.32, 0, c * 0.56, c * 0.18);
      ctx.quadraticCurveTo(c * 0.22, c * 0.34, -c * 0.1, 0);
      ctx.fill();

      ctx.fillStyle = '#fef9c3';
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(c * 0.22, -c * 0.12, c * 0.44, 0);
      ctx.quadraticCurveTo(c * 0.22, c * 0.12, 0, 0);
      ctx.fill();

      ctx.restore();
    }

    _drawPrismSheen(ctx, sampledChains, pal, c, totalLen) {
      ctx.save();
      for (let ci = 0; ci < sampledChains.length; ci++) {
        const pts = sampledChains[ci];
        if (pts.length < 2) continue;

        // Silky pearlescent specular ribbon along center spine
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
        ctx.lineWidth = Math.max(1.5, c * 0.13);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pts[0].x * c, pts[0].y * c - c * 0.05);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x * c, pts[i].y * c - c * 0.05);
        }
        ctx.stroke();

        // Sparkling prismatic glints traveling down the body
        for (let i = 2; i < pts.length - 1; i += 4) {
          const p = pts[i];
          const frac = clamp(p.idx / Math.max(1, totalLen), 0, 1);
          const sparkle = Math.pow(Math.max(0, Math.sin(p.idx * 1.1 - this.time * 7.5)), 5);
          if (sparkle < 0.25 || frac > 0.9) continue;
          const sr = c * 0.16 * sparkle;
          const px = p.x * c;
          const py = p.y * c;
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = 0.85 * sparkle;
          ctx.beginPath();
          ctx.moveTo(px, py - sr);
          ctx.lineTo(px + sr * 0.35, py - sr * 0.35);
          ctx.lineTo(px + sr, py);
          ctx.lineTo(px + sr * 0.35, py + sr * 0.35);
          ctx.lineTo(px, py + sr);
          ctx.lineTo(px - sr * 0.35, py + sr * 0.35);
          ctx.lineTo(px - sr, py);
          ctx.lineTo(px - sr * 0.35, py - sr * 0.35);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }

    _drawAquaticFins(ctx, sampledChains, pal, c) {
      const headChain = sampledChains[0];
      if (!headChain || headChain.length < 4) return;

      const finCol = pal.snakeFin || 'rgba(255, 255, 255, 0.45)';
      const shoulder = headChain[Math.min(headChain.length - 1, 5)];
      const ahead = headChain[Math.min(headChain.length - 1, 2)];
      const dx = ahead.x - shoulder.x;
      const dy = ahead.y - shoulder.y;
      const angle = (dx * dx + dy * dy > 1e-7) ? Math.atan2(dy, dx) : this.smoothHeadAngle;
      const flutter = Math.sin(this.time * 7) * 0.22;

      ctx.save();
      ctx.translate(shoulder.x * c, shoulder.y * c);
      ctx.rotate(angle);
      ctx.fillStyle = finCol;

      // Left pectoral fin
      ctx.save();
      ctx.rotate(-0.95 + flutter);
      ctx.beginPath();
      ctx.ellipse(-c * 0.08, -c * 0.42, c * 0.26, c * 0.48, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Right pectoral fin
      ctx.save();
      ctx.rotate(0.95 - flutter);
      ctx.beginPath();
      ctx.ellipse(-c * 0.08, c * 0.42, c * 0.26, c * 0.48, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();

      // Sweeping translucent forked caudal tail fin anchored cleanly inside the tail tip
      const tailChain = sampledChains[sampledChains.length - 1];
      if (tailChain && tailChain.length >= 2) {
        const tip = tailChain[tailChain.length - 1];
        const prev = tailChain[tailChain.length - 2];
        const tdx = tip.x - prev.x;
        const tdy = tip.y - prev.y;
        const tailAngle = (tdx * tdx + tdy * tdy > 1e-7) ? Math.atan2(tdy, tdx) : (angle + Math.PI);
        const wag = Math.sin(this.time * 10) * 0.24;

        ctx.save();
        ctx.translate(tip.x * c, tip.y * c);
        ctx.rotate(tailAngle + wag);
        ctx.fillStyle = finCol;
        ctx.beginPath();
        ctx.moveTo(-c * 0.16, 0);
        ctx.quadraticCurveTo(c * 0.24, -c * 0.38, c * 0.54, -c * 0.26);
        ctx.quadraticCurveTo(c * 0.24, 0, c * 0.54, c * 0.26);
        ctx.quadraticCurveTo(c * 0.24, c * 0.38, -c * 0.16, 0);
        ctx.fill();
        ctx.restore();
      }
    }

    _drawExpressiveHead(ctx, headPos, headAngle, engine, pal, c, skinId) {
      const hx = headPos.x * c;
      const hy = headPos.y * c;
      const r = c * 0.455;
      const squish = engine.inGrace ? 0.88 : 1;

      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(headAngle);
      ctx.scale(squish, 2 - squish);

      // Flickering forked tongue (non-koi themes, excited near food!)
      if (pal.style !== 'koi' && engine.phase !== 'gameover') {
        const wave = Math.sin(engine.tonguePhase || 0);
        const mouthOpen = engine.mouthOpen || 0;
        const showTongue = wave > 0.52 || mouthOpen > 0.35;
        if (showTongue) {
          const ext = mouthOpen > 0.35
            ? 0.52 + Math.sin(this.time * 28) * 0.12
            : ((wave - 0.52) / 0.48) * 0.48;
          const len = c * ext;
          ctx.strokeStyle = pal.tongue;
          ctx.lineWidth = Math.max(1.4, c * 0.068);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(r * 0.82, 0);
          ctx.lineTo(r * 0.82 + len, 0);
          ctx.lineTo(r * 0.82 + len + c * 0.14, -c * 0.11);
          ctx.moveTo(r * 0.82 + len, 0);
          ctx.lineTo(r * 0.82 + len + c * 0.14, c * 0.11);
          ctx.stroke();
        }
      }

      // Head silhouette (sleek teardrop/oval)
      ctx.fillStyle = skinId === 'prism' ? prismHsl(0, this.time, pal.isLight) : pal.snakeHead;
      ctx.beginPath();
      ctx.ellipse(r * 0.1, 0, r * 1.12, r * 0.96, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle brow highlight
      ctx.fillStyle = pal.snakeBelly;
      ctx.beginPath();
      ctx.ellipse(-r * 0.08, -r * 0.18, r * 0.55, r * 0.28, -0.15, 0, Math.PI * 2);
      ctx.fill();

      // Skin head adornments
      if (skinId === 'scales') {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
        ctx.beginPath();
        ctx.moveTo(r * 0.42, 0);
        ctx.lineTo(-r * 0.12, -r * 0.28);
        ctx.lineTo(-r * 0.52, 0);
        ctx.lineTo(-r * 0.12, r * 0.28);
        ctx.closePath();
        ctx.fill();
      } else if (skinId === 'circuit') {
        ctx.strokeStyle = pal.isLight ? '#06b6d4' : '#67e8f9';
        ctx.lineWidth = Math.max(1.2, c * 0.065);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, 0);
        ctx.lineTo(r * 0.15, 0);
        ctx.lineTo(r * 0.42, -r * 0.22);
        ctx.moveTo(r * 0.15, 0);
        ctx.lineTo(r * 0.42, r * 0.22);
        ctx.stroke();
      } else if (skinId === 'dragon') {
        // Ornate undulating Imperial Dragon whiskers!
        const wWave = Math.sin(this.time * 8) * r * 0.16;
        ctx.strokeStyle = pal.snakeGold || pal.golden || '#fbbf24';
        ctx.lineWidth = Math.max(1.2, c * 0.055);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(r * 0.85, -r * 0.32);
        ctx.quadraticCurveTo(r * 1.35, -r * 0.78 + wWave, r * 1.05, -r * 1.24 + wWave);
        ctx.moveTo(r * 0.85, r * 0.32);
        ctx.quadraticCurveTo(r * 1.35, r * 0.78 - wWave, r * 1.05, r * 1.24 - wWave);
        ctx.stroke();
      }

      // Koi barbels (delicate whiskers!)
      if (pal.style === 'koi' && skinId !== 'dragon') {
        ctx.strokeStyle = pal.snakeHead;
        ctx.lineWidth = Math.max(1.2, c * 0.055);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(r * 0.9, -r * 0.32);
        ctx.quadraticCurveTo(r * 1.25, -r * 0.62, r * 1.18, -r * 0.82);
        ctx.moveTo(r * 0.9, r * 0.32);
        ctx.quadraticCurveTo(r * 1.25, r * 0.62, r * 1.18, r * 0.82);
        ctx.stroke();
      }

      // Dynamic pupil direction looking straight toward nearest food/orb!
      let lookX = 1;
      let lookY = 0;
      const target = engine.specialFood
        || (Array.isArray(engine.extraFoods) && engine.extraFoods.length > 0 ? engine.extraFoods[0] : null)
        || engine.food;
      if (target && Number.isFinite(target.x) && Number.isFinite(target.y)) {
        const wx = (target.x + 0.5) * c - hx;
        const wy = (target.y + 0.5) * c - hy;
        const cos = Math.cos(-headAngle);
        const sin = Math.sin(-headAngle);
        const lx = wx * cos - wy * sin;
        const ly = wx * sin + wy * cos;
        const mag = Math.hypot(lx, ly) || 1;
        lookX = lx / mag;
        lookY = ly / mag;
      }

      const eyeX = r * 0.34;
      const eyeY = r * 0.44;
      const eyeR = r * (engine.inGrace ? 0.33 : 0.27);

      if (engine.phase === 'gameover' && !engine.boardWin) {
        ctx.strokeStyle = pal.eyeWhite;
        ctx.lineWidth = Math.max(1.6, c * 0.085);
        ctx.lineCap = 'round';
        for (const side of [-1, 1]) {
          const ey = eyeY * side;
          const s = eyeR * 0.72;
          ctx.beginPath();
          ctx.moveTo(eyeX - s, ey - s);
          ctx.lineTo(eyeX + s, ey + s);
          ctx.moveTo(eyeX + s, ey - s);
          ctx.lineTo(eyeX - s, ey + s);
          ctx.stroke();
        }
      } else {
        for (const side of [-1, 1]) {
          const ey = eyeY * side;
          ctx.fillStyle = pal.eyeWhite;
          ctx.beginPath();
          ctx.arc(eyeX, ey, eyeR, 0, Math.PI * 2);
          ctx.fill();

          const pOff = eyeR * 0.34;
          ctx.fillStyle = pal.eyePupil;
          ctx.beginPath();
          ctx.arc(eyeX + lookX * pOff, ey + lookY * pOff, eyeR * 0.54, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(eyeX + lookX * pOff - eyeR * 0.16, ey + lookY * pOff - eyeR * 0.16, eyeR * 0.18, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    _drawRetroSnake(ctx, chains, engine, pal, c, totalLen, headPos, headAngle, skinId, feverActive) {
      const pad = Math.max(1.5, c * 0.11);
      const rad = Math.max(2, c * 0.14);
      const segs = engine.segments;
      const gold = pal.golden || '#fde047';

      for (let i = segs.length - 1; i >= 1; i--) {
        const s = segs[i];
        const frac = clamp(i / Math.max(1, totalLen - 1), 0, 1);
        const bolus = this._bolusBoostAt(i, engine.boluses, engine.tickProgress);
        const shrink = frac * c * 0.14 - bolus * c * 0.08;
        const size = Math.max(c * 0.46, c - pad * 2 - shrink);
        const cx = (s.x + 0.5) * c;
        const cy = (s.y + 0.5) * c;
        const x = cx - size / 2;
        const y = cy - size / 2;

        if (feverActive && i % 2 === 0) {
          ctx.fillStyle = 'rgba(253, 224, 71, 0.25)';
          roundRectPath(ctx, x - 2, y - 2, size + 4, size + 4, rad);
          ctx.fill();
        }

        ctx.fillStyle = skinId === 'prism'
          ? prismHsl(i, this.time, false)
          : mixHex(pal.snakeBodyA, pal.snakeBodyB, frac);
        roundRectPath(ctx, x, y, size, size, rad);
        ctx.fill();

        if (skinId === 'scales') {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.beginPath();
          ctx.moveTo(cx, cy - size * 0.32);
          ctx.lineTo(cx + size * 0.32, cy);
          ctx.lineTo(cx, cy + size * 0.32);
          ctx.lineTo(cx - size * 0.32, cy);
          ctx.closePath();
          ctx.fill();
        } else if (skinId === 'circuit') {
          const pulse = Math.sin(i * 0.9 - this.time * 10) > 0.5;
          ctx.fillStyle = pulse ? '#ffffff' : '#22d3ee';
          ctx.fillRect(cx - size * 0.14, cy - size * 0.14, size * 0.28, size * 0.28);
        } else if (skinId === 'dragon') {
          ctx.fillStyle = gold;
          ctx.fillRect(cx - size * 0.16, cy - size * 0.16, size * 0.32, size * 0.32);
        } else {
          ctx.fillStyle = pal.snakePattern;
          ctx.fillRect(x + size * 0.28, y + size * 0.28, size * 0.44, size * 0.44);
        }
      }

      // Crisp square glowing retro head at smooth headPos
      const headSize = c - pad * 1.7;
      ctx.fillStyle = skinId === 'prism' ? prismHsl(0, this.time, false) : pal.snakeHead;
      roundRectPath(ctx, headPos.x * c - headSize / 2, headPos.y * c - headSize / 2, headSize, headSize, rad * 1.15);
      ctx.fill();

      ctx.save();
      ctx.translate(headPos.x * c, headPos.y * c);
      ctx.rotate(headAngle);
      if (skinId === 'dragon') {
        ctx.fillStyle = gold;
        ctx.fillRect(-headSize * 0.65, -headSize * 0.42, headSize * 0.3, headSize * 0.18);
        ctx.fillRect(-headSize * 0.65, headSize * 0.24, headSize * 0.3, headSize * 0.18);
      }
      ctx.fillStyle = pal.eyePupil;
      const es = Math.max(2, c * 0.16);
      ctx.fillRect(c * 0.12, -c * 0.24, es, es);
      ctx.fillRect(c * 0.12, c * 0.08, es, es);
      ctx.restore();
    }

    /**
     * Render Rival Serpent (Rival Duel mode) with full sub-cell interpolation,
     * fierce angled eyes, rival crown if rival leads, OR spawn countdown beacon!
     */
    _drawRival(ctx, engine, pal, c) {
      const rival = engine.rival;
      if (!rival) return;

      // Case 1: Rival is defeated and waiting to respawn — draw pulsing spawn beacon!
      if (!rival.alive) {
        this.rivalAngleInit = false;
        if (rival.respawnPos && Number.isFinite(rival.respawnPos.x) && Number.isFinite(rival.respawnPos.y)) {
          this._drawRivalSpawnBeacon(ctx, rival, pal, c);
        }
        return;
      }

      if (!Array.isArray(rival.segments) || rival.segments.length === 0) return;

      const alpha = engine.phase === 'gameover' ? 1 : engine.tickProgress;
      const { chains, headPos, headAngle, totalLen } = this._buildChainsForEntity(
        rival.segments,
        rival.prevSegments,
        rival.dir,
        alpha,
        Boolean(rival.prevGrew),
        false,
        'smoothRivalAngle',
        true
      );
      if (!chains.length || !headPos) return;

      const rHeadCol = pal.rivalHead || '#f97316';
      const rBodyA = pal.rivalBodyA || '#ea580c';
      const rBodyB = pal.rivalBodyB || '#dc2626';

      ctx.save();

      if (pal.style === 'retro') {
        const pad = Math.max(1.5, c * 0.11);
        const rad = Math.max(2, c * 0.14);
        const segs = rival.segments;
        for (let i = segs.length - 1; i >= 1; i--) {
          const s = segs[i];
          const frac = clamp(i / Math.max(1, totalLen - 1), 0, 1);
          const size = Math.max(c * 0.46, c - pad * 2 - frac * c * 0.14);
          const x = (s.x + 0.5) * c - size / 2;
          const y = (s.y + 0.5) * c - size / 2;
          ctx.fillStyle = mixHex(rBodyA, rBodyB, frac);
          roundRectPath(ctx, x, y, size, size, rad);
          ctx.fill();
          ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          ctx.fillRect(x + size * 0.3, y + size * 0.3, size * 0.4, size * 0.4);
        }
        const hs = c - pad * 1.7;
        ctx.fillStyle = rHeadCol;
        roundRectPath(ctx, headPos.x * c - hs / 2, headPos.y * c - hs / 2, hs, hs, rad * 1.1);
        ctx.fill();

        // Fierce pixel visor eyes
        ctx.save();
        ctx.translate(headPos.x * c, headPos.y * c);
        ctx.rotate(headAngle);
        ctx.fillStyle = '#040d06';
        ctx.fillRect(c * 0.1, -c * 0.25, Math.max(2, c * 0.2), Math.max(2, c * 0.14));
        ctx.fillRect(c * 0.1, c * 0.11, Math.max(2, c * 0.2), Math.max(2, c * 0.14));
        ctx.restore();

        if ((rival.score || 0) > (engine.score || 0)) {
          this._drawRivalCrown(ctx, headPos.x * c, headPos.y * c - c * 0.58, c);
        }
        ctx.restore();
        return;
      }

      const sampledChains = chains.map((ch) => this._sampleSmoothChain(ch, totalLen));

      // 1. Drop shadow
      ctx.save();
      ctx.fillStyle = pal.snakeShadow;
      for (const pts of sampledChains) {
        for (let i = pts.length - 1; i >= 0; i--) {
          const p = pts[i];
          const frac = clamp(p.idx / Math.max(1, totalLen), 0, 1);
          const r = c * (0.40 - frac * 0.21);
          ctx.beginPath();
          ctx.arc(p.x * c + c * 0.05, p.y * c + c * 0.12, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 2. Rival tapered body discs + distinct predator chevron stripes
      for (let ci = sampledChains.length - 1; ci >= 0; ci--) {
        const pts = sampledChains[ci];
        for (let i = pts.length - 1; i >= 0; i--) {
          const p = pts[i];
          const frac = clamp(p.idx / Math.max(1, totalLen), 0, 1);
          const bolus = this._bolusBoostAt(p.idx, rival.boluses, engine.tickProgress);
          const r = c * (0.405 - Math.pow(frac, 1.45) * 0.23 + bolus * 0.11);

          ctx.fillStyle = mixHex(rBodyA, rBodyB, frac);
          ctx.beginPath();
          ctx.arc(p.x * c, p.y * c, r, 0, Math.PI * 2);
          ctx.fill();

          // Distinctive dark rival chevron markings along spine
          if (i % 5 === 0 && i > 1 && frac < 0.88) {
            const ang = this._localTangent(pts, i, headAngle);
            ctx.save();
            ctx.translate(p.x * c, p.y * c);
            ctx.rotate(ang);
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
            ctx.lineWidth = Math.max(1.3, c * 0.085);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-r * 0.35, -r * 0.55);
            ctx.lineTo(r * 0.35, 0);
            ctx.lineTo(-r * 0.35, r * 0.55);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // 3. Fierce Rival Head with angled predator eyes
      const hx = headPos.x * c;
      const hy = headPos.y * c;
      const hr = c * 0.45;

      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(headAngle);

      // Flickering rival tongue
      const tWave = Math.sin((rival.tonguePhase || this.time * 7) + 1.2);
      if (tWave > 0.56 && engine.phase !== 'gameover') {
        const len = c * ((tWave - 0.56) / 0.44) * 0.42;
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = Math.max(1.3, c * 0.062);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(hr * 0.82, 0);
        ctx.lineTo(hr * 0.82 + len, 0);
        ctx.lineTo(hr * 0.82 + len + c * 0.12, -c * 0.1);
        ctx.moveTo(hr * 0.82 + len, 0);
        ctx.lineTo(hr * 0.82 + len + c * 0.12, c * 0.1);
        ctx.stroke();
      }

      // Slightly sharper angular viper head silhouette
      ctx.fillStyle = rHeadCol;
      ctx.beginPath();
      ctx.moveTo(hr * 1.24, 0);
      ctx.quadraticCurveTo(hr * 0.65, -hr * 0.96, -hr * 0.52, -hr * 0.88);
      ctx.quadraticCurveTo(-hr * 1.05, 0, -hr * 0.52, hr * 0.88);
      ctx.quadraticCurveTo(hr * 0.65, hr * 0.96, hr * 1.24, 0);
      ctx.closePath();
      ctx.fill();

      // Fierce angled eyes (rimmed glowing amber sclera + slit pupil + bold slanted brow!)
      const eyeX = hr * 0.28;
      const eyeY = hr * 0.42;
      const eyeR = hr * 0.28;
      for (const side of [-1, 1]) {
        const ey = eyeY * side;
        ctx.fillStyle = '#fef08a';
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.lineWidth = Math.max(0.9, c * 0.045);
        ctx.beginPath();
        ctx.arc(eyeX, ey, eyeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Sharp vertical viper slit pupil
        ctx.fillStyle = '#09090b';
        ctx.beginPath();
        ctx.ellipse(eyeX + eyeR * 0.24, ey, eyeR * 0.32, eyeR * 0.68, 0, 0, Math.PI * 2);
        ctx.fill();

        // Bold fierce angled brow ridge slanting down toward nose
        ctx.strokeStyle = mixHex(rHeadCol, '#000000', 0.68);
        ctx.lineWidth = Math.max(1.9, c * 0.098);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(eyeX - eyeR * 1.12, ey + side * eyeR * 0.62);
        ctx.lineTo(eyeX + eyeR * 1.12, ey - side * eyeR * 0.48);
        ctx.stroke();
      }

      ctx.restore();

      // 4. Floating Golden Rival Crown when Rival holds the lead!
      if ((rival.score || 0) > (engine.score || 0)) {
        this._drawRivalCrown(ctx, hx, hy - c * 0.62, c);
      }

      ctx.restore();
    }

    _drawRivalCrown(ctx, x, y, c) {
      const bob = Math.sin(this.time * 6.5) * c * 0.05;
      const cw = Math.max(10, c * 0.58);
      const ch = Math.max(7, c * 0.38);

      ctx.save();
      ctx.translate(x, y + bob);

      // Crown silhouette
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = Math.max(1, c * 0.055);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-cw * 0.5, ch * 0.45);
      ctx.lineTo(-cw * 0.55, -ch * 0.35);
      ctx.lineTo(-cw * 0.2, ch * 0.05);
      ctx.lineTo(0, -ch * 0.55);
      ctx.lineTo(cw * 0.2, ch * 0.05);
      ctx.lineTo(cw * 0.55, -ch * 0.35);
      ctx.lineTo(cw * 0.5, ch * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tiny jewel glint
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, ch * 0.16, Math.max(1.1, c * 0.055), 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawRivalSpawnBeacon(ctx, rival, pal, c) {
      const pos = rival.respawnPos;
      const px = (pos.x + 0.5) * c;
      const py = (pos.y + 0.5) * c;
      const col = pal.rivalHead || '#f97316';
      const maxMs = 3200;
      const rem = clamp(Number.isFinite(rival.respawnMs) ? rival.respawnMs : 0, 0, maxMs);
      const frac = 1 - rem / maxMs;
      const pulse = (this.time * 2.2) % 1;

      ctx.save();
      ctx.translate(px, py);

      // Expanding warning sonar ring
      ctx.strokeStyle = col;
      ctx.globalAlpha = (1 - pulse) * 0.65;
      ctx.lineWidth = Math.max(1.4, c * 0.075);
      ctx.beginPath();
      ctx.arc(0, 0, c * (0.35 + pulse * 0.95), 0, Math.PI * 2);
      ctx.stroke();

      // Subtle dark target disc
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = pal.boardBg;
      ctx.beginPath();
      ctx.arc(0, 0, c * 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Radial spawn progress ring
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(2, c * 0.09);
      ctx.beginPath();
      ctx.arc(0, 0, c * 0.48, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 0.92;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, c * 0.48, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();

      // Rotating crosshair ticks
      ctx.save();
      ctx.rotate(this.time * 2.4);
      ctx.lineWidth = Math.max(1.2, c * 0.06);
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * c * 0.56, Math.sin(a) * c * 0.56);
        ctx.lineTo(Math.cos(a) * c * 0.72, Math.sin(a) * c * 0.72);
        ctx.stroke();
      }
      ctx.restore();

      // Crisp countdown seconds numeral
      const sec = Math.max(1, Math.ceil(rem / 1000));
      const fontSize = Math.max(10, Math.round(c * 0.46));
      ctx.font = '800 ' + fontSize + 'px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = col;
      ctx.fillText(String(sec), 0, 1);

      ctx.restore();
    }

    _drawParticles(ctx, engine, pal, c) {
      for (const p of engine.particles) {
        const maxLife = p.maxLife || 1;
        const t = clamp(p.life / maxLife, 0, 1);
        const alpha = 1 - t * t;
        if (alpha <= 0.01) continue;
        const col = this._resolveColor(p.color, p.colorKey, pal);
        const rad = Math.max(1, p.r * c * (1 - t * 0.65));

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = col;
        if (pal.style === 'retro') {
          ctx.fillRect(p.x * c - rad, p.y * c - rad, rad * 2, rad * 2);
        } else {
          ctx.beginPath();
          ctx.arc(p.x * c, p.y * c, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    _drawPopups(ctx, engine, pal, c) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const pop of engine.popups) {
        const maxLife = pop.maxLife || 1;
        const t = clamp(pop.life / maxLife, 0, 1);
        const alpha = t < 0.15 ? t / 0.15 : 1 - Math.pow((t - 0.15) / 0.85, 2);
        if (alpha <= 0.01) continue;
        const popScale = (t < 0.15 ? 0.7 + (t / 0.15) * 0.38 : 1.08 - t * 0.08) * (pop.scale || 1);
        const fontSize = Math.max(12, Math.round(c * 0.56 * popScale));

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(pop.x * c, pop.y * c);

        ctx.font = '800 ' + fontSize + 'px ui-sans-serif, system-ui, -apple-system, sans-serif';
        ctx.lineWidth = Math.max(3, fontSize * 0.22);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = pal.popupStroke;
        ctx.strokeText(pop.text, 0, 0);
        ctx.fillStyle = pop.color || pal.popupText;
        ctx.fillText(pop.text, 0, 0);

        if (pop.subtext) {
          const subSize = Math.max(10, Math.round(fontSize * 0.62));
          ctx.font = '700 ' + subSize + 'px ui-sans-serif, system-ui, -apple-system, sans-serif';
          ctx.lineWidth = Math.max(2.5, subSize * 0.22);
          ctx.strokeText(pop.subtext, 0, fontSize * 0.82);
          ctx.fillStyle = pal.golden;
          ctx.fillText(pop.subtext, 0, fontSize * 0.82);
        }

        ctx.restore();
      }
      ctx.restore();
    }

    _drawPostOverlays(ctx, engine, pal, feverActive) {
      const w = this.boardW;
      const h = this.boardH;
      const effects = engine.effects || { phase: 0, frost: 0, volt: 0 };

      // Subtle CRT scanlines on retro theme
      if (pal.style === 'retro') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
        for (let y = 0; y < h; y += 3) {
          ctx.fillRect(0, y, w, 1);
        }
      }

      // Soft vignette around board edges
      const vig = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.36,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.72
      );
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, pal.vignette);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // APEX FEVER Radiant Animated Rainbow/Gold Border Glow!
      if (feverActive) {
        ctx.save();
        const shift = (this.time * 160) % 360;
        const pulse = 0.76 + 0.24 * Math.sin(this.time * 12);
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, 'hsl(' + ((shift + 42) % 360).toFixed(0) + ', 96%, 60%)');
        grad.addColorStop(0.28, '#fde047');
        grad.addColorStop(0.55, 'hsl(' + ((shift + 175) % 360).toFixed(0) + ', 95%, 60%)');
        grad.addColorStop(0.8, '#fbbf24');
        grad.addColorStop(1, 'hsl(' + ((shift + 310) % 360).toFixed(0) + ', 96%, 62%)');

        // Soft wide inner glow band
        ctx.strokeStyle = grad;
        ctx.globalAlpha = 0.26 * pulse;
        ctx.lineWidth = 12;
        ctx.strokeRect(6, 6, w - 12, h - 12);

        // Crisp luminous outer border
        ctx.globalAlpha = 0.92 * pulse;
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, w - 4, h - 4);
        ctx.restore();
      }

      // Active Power-Up Border Cues
      if ((effects.phase || 0) > 0) {
        const blink = effects.phase < 1600 && Math.floor(this.time * 12) % 2 === 0;
        ctx.save();
        ctx.strokeStyle = pal.phase;
        ctx.globalAlpha = blink ? 0.25 : 0.85;
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 8]);
        ctx.lineDashOffset = -this.time * 48;
        ctx.strokeRect(2, 2, w - 4, h - 4);
        ctx.restore();
      } else if (!feverActive && (effects.frost || 0) > 0) {
        ctx.save();
        ctx.strokeStyle = pal.frost;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, w - 4, h - 4);
        ctx.restore();
      } else if (!feverActive && (effects.volt || 0) > 0) {
        ctx.save();
        ctx.strokeStyle = pal.volt;
        ctx.globalAlpha = 0.55 + Math.sin(this.time * 14) * 0.2;
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, w - 4, h - 4);
        ctx.restore();
      } else if (!feverActive && engine.dashHeld) {
        ctx.save();
        ctx.strokeStyle = pal.dashTrail;
        ctx.lineWidth = 3;
        ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
        ctx.restore();
      }

      // Event flash overlay
      if (engine.flash && engine.flash.alpha > 0.008 && engine.flash.color) {
        ctx.save();
        ctx.fillStyle = engine.flash.color;
        ctx.globalAlpha = engine.flash.alpha;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    }
  }

  global.SerpentRenderer = SerpentRenderer;
})(window);
