# SERPENT

A zero-dependency HTML5 Canvas arcade Snake game featuring smooth sub-cell organic animation, 6 distinct modes, 6 handcrafted visual worlds, 5 serpent skins, adaptive procedural Web Audio, and full desktop & mobile controls.

**[Play Live on GitHub Pages →](https://dodesvibecode.github.io/serpent-snake/)**

---

## Features

### 6 Game Modes
- **Arcade** — Chained combo multipliers (`×1` → `×8`), **APEX FEVER (`×3` + Apple Frenzy)**, **Overdrive Dash**, **Graze Sparks**, and 5 timed power-ups (**Starfruit**, **Frost Plum**, **Volt Berry**, **Prism Shear**, **Phantom Pepper**).
- **Classic** — Pure timeless Snake rules with zero power-ups and separate high scores.
- **Portals** — Paired dimensional rifts that smoothly split and warp your serpent across space-time.
- **Labyrinth** — 4 rotating symmetric architectural arenas (*Four Pillars*, *Twin Gates*, *Diamond Vault*, *Crossroads*).
- **Rival Duel** — Race and outmaneuver a live AI viper sharing the board; cut across its path to score **Takedowns (`+250 × combo`)**.
- **Gauntlet** — Evolving boss waves with telegraphed hazard barriers (`warn → active → dissolve`) and winged fleeing golden orbs.

### 6 Visual Worlds & 5 Serpent Skins
- **Worlds** (`T` to cycle live): **Terrarium** (auto Light/Dark), **Arcade Noir**, **Koi Pond** (auto Light/Dark with undulating fins & water ripples), **Phosphor CRT**, **Kyoto Ink** (auto Light/Dark with drifting sakura petals), and **Abyssal Glow** (bioluminescent deep-sea plankton).
- **Skins**: **Classic**, **Scales**, **Circuit**, **Dragon**, and **Prism**.

### Craftsmanship, Audio & Replayability
- **Sub-cell 60–144 FPS interpolation** with Bezier corner rounding, digesting swallow bolus waves, flickering tongue, and food-tracking eyes.
- **3-deep buffered input queue** + **Coyote Turn grace window** rewarding last-frame saves (`CLOSE CALL!`).
- **Adaptive Procedural Web Audio**: Stereo-panned SFX with soft delay bloom plus a dynamic synth groove that scales with Combo, Frost slow-mo, and Apex Fever (independent Music `B` and SFX `M` toggles).
- **Personal Best Ghost Replay**: Race a translucent holographic trail of your own best run.
- **Daily Seeded Challenge**: Deterministic `YYYY-MM-DD` PRNG seed for fair daily score chasing.
- **Smart AI Autopilot (`I`)**: Portal- and hazard-aware BFS + tail-reachability solver.
- **16 Unlockable Medals**, Medal Cabinet, post-run **Score Trajectory Sparkline**, shareable emoji summary, and **Peek Board**.

---

## Controls

| Action | Keys / Gesture |
| --- | --- |
| Steer | `WASD` / `↑ ↓ ← →` / Touch Swipe / On-screen D-Pad |
| Overdrive Dash (`+50%` pts) | Hold `Space` or `Shift` |
| Pause / Resume | `P` or `Esc` |
| Quick Restart | `R` |
| Cycle Visual World | `T` |
| Toggle AI Autopilot | `I` |
| Toggle Adaptive Music | `B` |
| Toggle SFX | `M` |

---

## Run Locally

Zero dependencies and no build step required — just open `index.html` directly in any modern browser:

```text
serpent-snake/
├── index.html          # Main entry point
├── styles.css          # Responsive layout, glassmorphism & Light/Dark styling
└── js/
    ├── themes.js       # 6 visual worlds & 5 serpent skins
    ├── audio.js        # Stereo Web Audio synth & adaptive groove scheduler
    ├── ai.js           # Portal- & hazard-aware BFS + survival solver
    ├── engine.js       # Deterministic grid physics, modes, Fever, Ghost & Daily PRNG
    ├── renderer.js     # High-DPI Canvas 2D articulated renderer
    └── app.js          # HUD, Launch Studio, Medal Cabinet, Sparkline & input manager
```
