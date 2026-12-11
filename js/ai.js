/* ============================================================================
 * SERPENT — Smart Pathfinding & Survival AI
 * Drives live title-screen attract mode, optional AI Autopilot, AND the live
 * Rival serpent in Rival Duel mode.
 * Uses Portal/Wall/Hazard/Enemy-aware BFS + Virtual Tail-Reachability Safety
 * Check + Flood-Fill Open Space Maximization fallback.
 * ========================================================================== */
(function (global) {
  'use strict';

  const DIRS = [
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 }
  ];

  function key(x, y, cols) {
    return y * cols + x;
  }

  function stepCell(x, y, dir, state) {
    let nx = x + dir.x;
    let ny = y + dir.y;
    const wraps = state.phaseTimer > 0;
    if (nx < 0 || nx >= state.cols || ny < 0 || ny >= state.rows) {
      if (!wraps) return null;
      nx = (nx + state.cols) % state.cols;
      ny = (ny + state.rows) % state.rows;
    }
    if (state.wallSet.has(key(nx, ny, state.cols))) return null;

    // Portal warp
    if (state.portals && state.portals.length === 2) {
      const [pA, pB] = state.portals;
      if (nx === pA.x && ny === pA.y) {
        const ex = pB.x + dir.x;
        const ey = pB.y + dir.y;
        if (ex >= 0 && ex < state.cols && ey >= 0 && ey < state.rows && !state.wallSet.has(key(ex, ey, state.cols))) {
          return { x: ex, y: ey };
        }
        return null;
      } else if (nx === pB.x && ny === pB.y) {
        const ex = pA.x + dir.x;
        const ey = pA.y + dir.y;
        if (ex >= 0 && ex < state.cols && ey >= 0 && ey < state.rows && !state.wallSet.has(key(ex, ey, state.cols))) {
          return { x: ex, y: ey };
        }
        return null;
      }
    }
    return { x: nx, y: ny };
  }

  function bfsPath(start, target, blocked, state) {
    const cols = state.cols;
    const total = cols * state.rows;
    const startK = key(start.x, start.y, cols);
    const targetK = key(target.x, target.y, cols);
    if (startK === targetK) return null;

    const visited = new Uint8Array(total);
    const parent = new Int32Array(total).fill(-1);
    const parentDir = new Int8Array(total).fill(-1);
    const queue = new Int32Array(total);
    let qh = 0;
    let qt = 0;

    visited[startK] = 1;
    queue[qt++] = startK;

    while (qh < qt) {
      const currK = queue[qh++];
      const cx = currK % cols;
      const cy = (currK / cols) | 0;

      for (let d = 0; d < 4; d++) {
        const next = stepCell(cx, cy, DIRS[d], state);
        if (!next) continue;
        const nk = key(next.x, next.y, cols);
        if (visited[nk]) continue;
        if (nk !== targetK && blocked.has(nk)) continue;

        visited[nk] = 1;
        parent[nk] = currK;
        parentDir[nk] = d;

        if (nk === targetK) {
          // Reconstruct first move
          let trace = nk;
          while (parent[trace] !== startK && parent[trace] !== -1) {
            trace = parent[trace];
          }
          return DIRS[parentDir[trace]];
        }
        queue[qt++] = nk;
      }
    }
    return null;
  }

  function floodCount(start, blocked, state, limit) {
    const cols = state.cols;
    const total = cols * state.rows;
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let qh = 0;
    let qt = 0;

    const sk = key(start.x, start.y, cols);
    visited[sk] = 1;
    queue[qt++] = sk;
    let count = 0;

    while (qh < qt && count < limit) {
      const currK = queue[qh++];
      count++;
      const cx = currK % cols;
      const cy = (currK / cols) | 0;
      for (let d = 0; d < 4; d++) {
        const next = stepCell(cx, cy, DIRS[d], state);
        if (!next) continue;
        const nk = key(next.x, next.y, cols);
        if (visited[nk] || blocked.has(nk)) continue;
        visited[nk] = 1;
        queue[qt++] = nk;
      }
    }
    return count;
  }

  function chooseDirection(engine, customSnakeOpts) {
    const opts = customSnakeOpts || null;
    const cols = engine.cols;
    const rows = engine.rows;

    const segs = opts && opts.segments ? opts.segments : engine.segments;
    const curDir = opts && opts.dir ? opts.dir : engine.dir;
    const pendingGrowth = opts && opts.pendingGrowth !== undefined
      ? opts.pendingGrowth
      : (engine.pendingGrowth || 0);
    const phaseTimer = opts && opts.phaseTimer !== undefined
      ? opts.phaseTimer
      : (engine.effects ? engine.effects.phase : 0);

    if (!segs || !segs.length) return curDir || { x: 1, y: 0 };

    // Combine static labyrinth walls + active Gauntlet hazards into solid wallSet
    const combinedWalls = new Set(engine.wallSet ? engine.wallSet : []);
    const warnHazardSet = new Set();
    if (engine.hazards && engine.hazards.length > 0) {
      for (let i = 0; i < engine.hazards.length; i++) {
        const h = engine.hazards[i];
        const hk = key(h.x, h.y, cols);
        if (h.state === 'active') {
          combinedWalls.add(hk);
        } else if (h.state === 'warn' && h.timerMs <= 900) {
          warnHazardSet.add(hk);
        }
      }
    }

    const state = {
      cols,
      rows,
      wallSet: combinedWalls,
      portals: engine.portals || [],
      phaseTimer: phaseTimer || 0
    };

    const head = segs[0];
    const tail = segs[segs.length - 1];

    // Enemy segments (rival body for player AI; player body for rival AI)
    let enemySegs = null;
    if (opts && opts.enemySegments !== undefined) {
      enemySegs = opts.enemySegments;
    } else if (engine.rival && engine.rival.alive && engine.rival.segments && engine.rival.segments.length > 0) {
      enemySegs = engine.rival.segments;
    }

    const enemyBlocked = new Set();
    let enemyHead = null;
    if (enemySegs && enemySegs.length > 0) {
      enemyHead = enemySegs[0];
      for (let i = 0; i < enemySegs.length; i++) {
        enemyBlocked.add(key(enemySegs[i].x, enemySegs[i].y, cols));
      }
    }

    // Build blocked body set (own body excluding vacating tail + all enemy body segments)
    const blocked = new Set(enemyBlocked);
    const excludeTail = pendingGrowth === 0 ? 1 : 0;
    for (let i = 0; i < segs.length - excludeTail; i++) {
      blocked.add(key(segs[i].x, segs[i].y, cols));
    }

    // Collect all edible targets: main food, special fruit, and extraFoods (bonus apples & fleeing orbs)
    const extraFoods = Array.isArray(engine.extraFoods) ? engine.extraFoods : [];
    const targets = [];

    if (engine.specialFood) {
      if (engine.specialFood.type === 'trim' && segs.length >= 16) {
        targets.push(engine.specialFood);
      } else if (engine.specialFood.type === 'golden' || engine.specialFood.type === 'volt') {
        targets.push(engine.specialFood);
      }
    }

    // Gather regular + bonus apples + fleeing orbs sorted by proximity to head
    const appleCandidates = [];
    if (engine.food) {
      appleCandidates.push({
        x: engine.food.x,
        y: engine.food.y,
        prio: Math.abs(engine.food.x - head.x) + Math.abs(engine.food.y - head.y)
      });
    }
    for (let i = 0; i < extraFoods.length; i++) {
      const ef = extraFoods[i];
      const dist = Math.abs(ef.x - head.x) + Math.abs(ef.y - head.y);
      // Slight priority bonus for fleeing golden orbs when nearby
      appleCandidates.push({
        x: ef.x,
        y: ef.y,
        prio: ef.fleeing ? dist - 2 : dist
      });
    }
    appleCandidates.sort((a, b) => a.prio - b.prio);
    for (let i = 0; i < appleCandidates.length; i++) {
      targets.push(appleCandidates[i]);
    }

    if (engine.specialFood && !targets.includes(engine.specialFood)) {
      targets.push(engine.specialFood);
    }

    const isFoodAt = (x, y) => {
      if (engine.food && x === engine.food.x && y === engine.food.y) return true;
      if (engine.specialFood && x === engine.specialFood.x && y === engine.specialFood.y) return true;
      for (let i = 0; i < extraFoods.length; i++) {
        if (x === extraFoods[i].x && y === extraFoods[i].y) return true;
      }
      return false;
    };

    // Check candidate move safety: simulated next head can reach tail OR has generous open area
    const isMoveSafe = (dir) => {
      if (dir.x === -curDir.x && dir.y === -curDir.y) return false;
      const next = stepCell(head.x, head.y, dir, state);
      if (!next) return false;
      const nk = key(next.x, next.y, cols);
      if (blocked.has(nk)) return false;

      // Avoid stepping onto about-to-activate warning tiles if avoidable
      if (warnHazardSet.has(nk)) return false;

      // Simulate 1 step
      const simBlocked = new Set(enemyBlocked);
      const willEat = isFoodAt(next.x, next.y);
      const keepLen = willEat || pendingGrowth > 0 ? segs.length : segs.length - 1;
      simBlocked.add(nk);
      for (let i = 0; i < keepLen - 1; i++) {
        simBlocked.add(key(segs[i].x, segs[i].y, cols));
      }
      const simTail = segs[Math.max(0, keepLen - 1)];
      const pathToTail = bfsPath(next, simTail, simBlocked, state);
      if (pathToTail !== null) return true;

      // Fallback cavity check when tail isn't directly reachable
      const space = floodCount(next, simBlocked, state, Math.min(segs.length + 14, cols * rows));
      return space >= Math.min(segs.length + 6, Math.floor(cols * rows * 0.42));
    };

    // 1. Try shortest path to prioritized targets
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      if (blocked.has(key(target.x, target.y, cols))) continue;
      const move = bfsPath(head, target, blocked, state);
      if (move && isMoveSafe(move)) {
        return move;
      }
    }

    // 2. Fallback: evaluate all legal moves by open space + tail chase + hazard/enemy caution
    let bestDir = null;
    let bestScore = -Infinity;
    const primaryTarget = targets.length > 0 ? targets[0] : engine.food;

    for (let d = 0; d < 4; d++) {
      const dir = DIRS[d];
      if (dir.x === -curDir.x && dir.y === -curDir.y) continue;
      const next = stepCell(head.x, head.y, dir, state);
      if (!next) continue;
      const nk = key(next.x, next.y, cols);
      if (blocked.has(nk)) continue;

      const simBlocked = new Set(blocked);
      simBlocked.add(nk);
      const space = floodCount(next, simBlocked, state, segs.length * 2 + 24);
      const canReachTail = bfsPath(next, tail, simBlocked, state) !== null;
      const distToTail = Math.abs(next.x - tail.x) + Math.abs(next.y - tail.y);
      const distToFood = primaryTarget
        ? Math.abs(next.x - primaryTarget.x) + Math.abs(next.y - primaryTarget.y)
        : 0;

      let score = space * 12 + (canReachTail ? 500 : 0) - distToTail * 1.4 - distToFood * 0.35;

      // Penalize imminent hazard activation tile
      if (warnHazardSet.has(nk)) score -= 65;

      // Mild caution against stepping directly adjacent to an enemy head
      if (enemyHead) {
        const distEnemyHead = Math.abs(next.x - enemyHead.x) + Math.abs(next.y - enemyHead.y);
        if (distEnemyHead <= 1) score -= 28;
      }

      // Slight preference to continue straight to reduce jitter
      if (dir.x === curDir.x && dir.y === curDir.y) score += 0.8;

      if (score > bestScore) {
        bestScore = score;
        bestDir = dir;
      }
    }

    return bestDir || curDir;
  }

  global.SerpentAI = { chooseDirection };
})(window);
