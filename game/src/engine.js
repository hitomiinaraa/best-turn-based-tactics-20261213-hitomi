// Battle engine: state, movement, combat maths, abilities, turn flow.
// Rendering and input live elsewhere; everything here is deterministic
// for a given seed so staged scenes and replays agree.

import { COLS, ROWS, PLAYER_SQUAD, ENEMY_FORCE, REINFORCEMENTS, DIFFICULTIES, terrainAt, terrainChar } from './data.js';

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

function spawnUnit(blueprint, side, difficulty) {
  const d = DIFFICULTIES[difficulty] || DIFFICULTIES.standard;
  const isEnemy = side === 'enemy';
  const maxHp = Math.round(blueprint.hp * (isEnemy ? d.hpMul : 1));
  return {
    ...blueprint,
    side,
    maxHp,
    hp: maxHp,
    dmg: blueprint.dmg + (isEnemy ? d.dmgAdd : 0),
    acc: blueprint.acc + (isEnemy ? d.accAdd : 0),
    alive: true,
    acted: false,
    cooldown: 0,
    shield: 0,       // rounds of shield-wall protection left
    hexed: 0,        // rounds of accuracy curse left
    burning: 0,      // rounds of burn damage left
    rx: blueprint.x, // render position (tiles, floats) for gliding
    ry: blueprint.y,
    flash: 0,        // hit-flash timer, seconds
    fade: 1,         // death fade 1 -> 0
    lungeX: 0,
    lungeY: 0,
  };
}

export function createBattle(difficulty, seed) {
  const state = {
    difficulty,
    seed,
    rng: makeRng(seed),
    units: [
      ...PLAYER_SQUAD.map((b) => spawnUnit(b, 'player', difficulty)),
      ...ENEMY_FORCE.map((b) => spawnUnit(b, 'enemy', difficulty)),
    ],
    round: 1,
    queue: [],          // unit ids in activation order for this round
    queueIndex: 0,
    phase: 'battle',    // battle | won | lost
    reinforcementsArrived: false,
    log: [],
    effects: [],        // floating texts / rings, aged by the renderer
    shake: 0,
    banner: null,       // { title, sub, t } centre-screen announcement
    stats: { dealt: 0, taken: 0, kills: 0, heals: 0 },
    grade: null,
  };
  buildQueue(state);
  pushLog(state, 'The Ninth Lantern flares. Hold the causeway!');
  pushLog(state, 'Objective: defeat Commander Varg, or rout the Ashen Host.');
  return state;
}

export function unitById(state, id) {
  return state.units.find((u) => u.id === id) || null;
}
export function living(state, side) {
  return state.units.filter((u) => u.alive && (!side || u.side === side));
}
export function unitAt(state, x, y) {
  return state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}
export function activeUnit(state) {
  if (state.queueIndex >= state.queue.length) return null;
  return unitById(state, state.queue[state.queueIndex]);
}

export function pushLog(state, text, tone) {
  state.log.push({ text, tone: tone || 'info' });
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

export function addEffect(state, effect) {
  state.effects.push({ t: 0, life: 1.1, ...effect });
}

// Initiative: fastest first; wardens win ties so the player opens most rounds.
export function buildQueue(state) {
  const order = living(state).slice().sort((a, b) => {
    if (b.speed !== a.speed) return b.speed - a.speed;
    if (a.side !== b.side) return a.side === 'player' ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  });
  state.queue = order.map((u) => u.id);
  state.queueIndex = 0;
  for (const u of state.units) u.acted = false;
}

// Dijkstra over terrain costs. Enemy-occupied tiles block; allied tiles
// may be passed through but not stopped on.
export function reachableTiles(state, unit, budget) {
  const limit = budget === undefined ? unit.move : budget;
  const best = new Map();
  const parent = new Map();
  const startK = key(unit.x, unit.y);
  best.set(startK, 0);
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (cur.cost > best.get(key(cur.x, cur.y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const terrain = terrainAt(nx, ny);
      if (!terrain || terrain.cost === Infinity) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + terrain.cost;
      if (cost > limit) continue;
      const k = key(nx, ny);
      if (best.has(k) && best.get(k) <= cost) continue;
      best.set(k, cost);
      parent.set(k, key(cur.x, cur.y));
      frontier.push({ x: nx, y: ny, cost });
    }
  }
  // Stopping tiles: reachable and unoccupied (or the start tile itself).
  const stops = new Map();
  for (const [k, cost] of best) {
    const [x, y] = k.split(',').map(Number);
    const occupant = unitAt(state, x, y);
    if (!occupant || occupant.id === unit.id) stops.set(k, cost);
  }
  return { stops, parent, costs: best };
}

export function pathTo(reach, unit, tx, ty) {
  const path = [];
  let k = key(tx, ty);
  if (!reach.costs.has(k)) return path;
  while (k !== key(unit.x, unit.y)) {
    const [x, y] = k.split(',').map(Number);
    path.unshift({ x, y });
    k = reach.parent.get(k);
    if (!k) return [];
  }
  return path;
}

// Weapon range from a tile, honouring the hill bonus for bows.
export function rangeFrom(unit, x, y) {
  let [min, max] = unit.range;
  if (unit.weapon === 'bow' && terrainChar(x, y) === '^') max += 1;
  return [min, max];
}

export function attackTilesFrom(unit, x, y) {
  const [min, max] = rangeFrom(unit, x, y);
  const tiles = [];
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      const d = Math.abs(tx - x) + Math.abs(ty - y);
      if (d >= min && d <= max) tiles.push({ x: tx, y: ty });
    }
  }
  return tiles;
}

// The danger zone: every tile any living enemy could strike next round,
// i.e. union over enemies of (reachable stop tiles -> weapon range).
export function dangerTiles(state) {
  const danger = new Set();
  for (const enemy of living(state, 'enemy')) {
    const reach = reachableTiles(state, enemy);
    for (const k of reach.stops.keys()) {
      const [x, y] = k.split(',').map(Number);
      for (const t of attackTilesFrom(enemy, x, y)) danger.add(key(t.x, t.y));
    }
  }
  return danger;
}

function auraBonus(state, unit) {
  if (unit.side !== 'enemy' || unit.boss) return 0;
  const boss = state.units.find((u) => u.boss && u.alive);
  if (!boss) return 0;
  return dist(unit, boss) <= 2 ? 2 : 0;
}

// Combat forecast shared by the UI panel and the AI scorer, so what the
// player reads is exactly what the dice will use.
export function forecast(state, attacker, defender, opts) {
  const o = opts || {};
  const fromX = o.fromX === undefined ? attacker.x : o.fromX;
  const fromY = o.fromY === undefined ? attacker.y : o.fromY;
  const defTerrain = terrainAt(defender.x, defender.y);
  let hit = attacker.acc - (defTerrain ? defTerrain.cover : 0);
  if (terrainChar(fromX, fromY) === '^') hit += 10;
  if (attacker.hexed > 0) hit -= 25;
  hit = Math.max(30, Math.min(98, hit));
  let dmg = attacker.dmg + auraBonus(state, attacker) + (o.power || 0);
  if (!o.ignoreGuard) dmg -= defTerrain ? defTerrain.guard : 0;
  if (defender.shield > 0) dmg -= 4;
  dmg = Math.max(1, dmg);
  const critDmg = Math.max(dmg + 1, Math.round(dmg * 1.6));
  // Counterattack: only if the defender survives and can reach back.
  let counter = null;
  const [cMin, cMax] = rangeFrom(defender, defender.x, defender.y);
  const gap = Math.abs(attacker.x - defender.x) + Math.abs(attacker.y - defender.y);
  if (!o.noCounter && gap >= cMin && gap <= cMax && defender.hp > dmg) {
    const atkTerrain = terrainAt(fromX, fromY);
    let cHit = defender.acc - (atkTerrain ? atkTerrain.cover : 0);
    if (terrainChar(defender.x, defender.y) === '^') cHit += 10;
    if (defender.hexed > 0) cHit -= 25;
    cHit = Math.max(30, Math.min(98, cHit));
    let cDmg = defender.dmg + auraBonus(state, defender) - (atkTerrain ? atkTerrain.guard : 0);
    if (attacker.shield > 0) cDmg -= 4;
    counter = { hit: cHit, dmg: Math.max(1, cDmg), crit: defender.crit };
  }
  return { hit, dmg, crit: attacker.crit, critDmg, counter, kills: dmg >= defender.hp };
}

function applyDamage(state, target, amount, sourceLabel) {
  target.hp = Math.max(0, target.hp - amount);
  target.flash = 0.28;
  if (target.side === 'player') state.stats.taken += amount;
  else state.stats.dealt += amount;
  if (target.hp <= 0 && target.alive) {
    target.alive = false;
    target.fade = 1;
    if (target.side === 'enemy') state.stats.kills += 1;
    pushLog(state, `${target.name} falls${sourceLabel ? ' to ' + sourceLabel : ''}!`, target.side === 'enemy' ? 'good' : 'bad');
    addEffect(state, { kind: 'ring', x: target.x, y: target.y, color: target.color });
  }
  checkEnd(state);
}

export function healUnit(state, target, amount) {
  const healed = Math.min(amount, target.maxHp - target.hp);
  target.hp += healed;
  if (target.side === 'player') state.stats.heals += healed;
  addEffect(state, { kind: 'text', x: target.x, y: target.y, text: '+' + healed, color: '#9dff9d' });
  return healed;
}

// Resolve one strike. Returns a result object the UI turns into sound.
export function strike(state, attacker, defender, opts) {
  const o = opts || {};
  const f = forecast(state, attacker, defender, o);
  attacker.lungeX = Math.sign(defender.x - attacker.x) * 0.22;
  attacker.lungeY = Math.sign(defender.y - attacker.y) * 0.22;
  const roll = state.rng() * 100;
  if (roll >= f.hit) {
    addEffect(state, { kind: 'text', x: defender.x, y: defender.y, text: 'MISS', color: '#cfd8e3' });
    pushLog(state, `${attacker.name} attacks ${defender.name} — miss (${f.hit}%).`, 'info');
    return { hit: false, crit: false, dmg: 0, killed: false, forecast: f };
  }
  const crit = state.rng() * 100 < f.crit;
  const dmg = crit ? f.critDmg : f.dmg;
  addEffect(state, {
    kind: 'text', x: defender.x, y: defender.y,
    text: (crit ? 'CRIT ' : '') + dmg, color: crit ? '#ffd94d' : '#ffffff', big: crit,
  });
  if (crit) state.shake = Math.max(state.shake, 0.22);
  pushLog(state, `${attacker.name} hits ${defender.name} for ${dmg}${crit ? ' (critical!)' : ''}.`, attacker.side === 'player' ? 'good' : 'bad');
  applyDamage(state, defender, dmg, attacker.name);
  return { hit: true, crit, dmg, killed: !defender.alive, forecast: f };
}

export function counterStrike(state, defender, attacker) {
  if (!defender.alive || !attacker.alive) return null;
  const [min, max] = rangeFrom(defender, defender.x, defender.y);
  const gap = dist(defender, attacker);
  if (gap < min || gap > max) return null;
  pushLog(state, `${defender.name} counterattacks!`, 'info');
  return strike(state, defender, attacker, { noCounter: true });
}

// Tiles an ability can be aimed at, given its kind and range band.
export function abilityTiles(state, unit) {
  const a = unit.ability;
  const tiles = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
      if (d < a.range[0] || d > a.range[1]) continue;
      if (a.kind === 'pierce' || a.kind === 'hex') {
        const t = unitAt(state, x, y);
        if (!t || t.side === unit.side) continue;
      }
      if (a.kind === 'mend') {
        const t = unitAt(state, x, y);
        if (!t || t.side !== unit.side) continue;
      }
      tiles.push({ x, y });
    }
  }
  return tiles;
}

function crossTiles(cx, cy, radius) {
  const tiles = [{ x: cx, y: cy }];
  if (radius >= 1) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (inBounds(cx + dx, cy + dy)) tiles.push({ x: cx + dx, y: cy + dy });
    }
  }
  return tiles;
}

// Fire an ability at a tile. Caller validates the tile first.
export function useAbility(state, unit, tx, ty) {
  const a = unit.ability;
  unit.cooldown = a.cd;
  const results = [];
  if (a.kind === 'shield') {
    for (const ally of living(state, unit.side)) {
      if (dist(unit, ally) <= 1) {
        ally.shield = Math.max(ally.shield, 2);
        addEffect(state, { kind: 'text', x: ally.x, y: ally.y, text: 'SHIELD', color: '#ffe9a3' });
      }
    }
    pushLog(state, `${unit.name} raises the Shield Wall.`, 'good');
    results.push({ kind: 'shield' });
  } else if (a.kind === 'mend') {
    for (const t of crossTiles(tx, ty, a.radius)) {
      const ally = unitAt(state, t.x, t.y);
      if (ally && ally.side === unit.side) {
        const healed = healUnit(state, ally, a.power);
        pushLog(state, `${unit.name} mends ${ally.name} for ${healed} HP.`, 'good');
      }
    }
    results.push({ kind: 'heal' });
  } else if (a.kind === 'hex') {
    const target = unitAt(state, tx, ty);
    if (target) {
      target.hexed = Math.max(target.hexed, 2);
      addEffect(state, { kind: 'text', x: target.x, y: target.y, text: 'HEXED', color: '#9be7ff' });
      pushLog(state, `${unit.name} hexes ${target.name}: -25 accuracy.`, unit.side === 'player' ? 'good' : 'bad');
    }
    results.push({ kind: 'hex' });
  } else if (a.kind === 'pierce') {
    const target = unitAt(state, tx, ty);
    if (target) results.push(strike(state, unit, target, { power: a.power, ignoreGuard: true }));
  } else {
    // volley / nova / wave: cross-shaped area strike, friendly fire off.
    for (const t of crossTiles(tx, ty, a.radius)) {
      addEffect(state, { kind: 'burst', x: t.x, y: t.y, color: a.kind === 'volley' ? '#cfe8a8' : '#ff9a5c' });
      const target = unitAt(state, t.x, t.y);
      if (target && target.side !== unit.side) {
        const r = strike(state, unit, target, { power: a.power, noCounter: true });
        results.push(r);
        if (a.kind === 'nova' && target.alive && r.hit) target.burning = Math.max(target.burning, 2);
      }
    }
    pushLog(state, `${unit.name} unleashes ${a.name}!`, unit.side === 'player' ? 'good' : 'bad');
    state.shake = Math.max(state.shake, 0.16);
    results.push({ kind: 'area' });
  }
  checkEnd(state);
  return results;
}

export function checkEnd(state) {
  if (state.phase !== 'battle') return state.phase;
  const boss = state.units.find((u) => u.boss);
  const enemiesLeft = living(state, 'enemy').length;
  const playersLeft = living(state, 'player').length;
  if ((boss && !boss.alive) || enemiesLeft === 0) {
    state.phase = 'won';
    const survivors = playersLeft;
    state.grade = state.round <= 5 && survivors >= 4 ? 'S'
      : state.round <= 7 && survivors >= 3 ? 'A' : 'B';
    pushLog(state, 'Commander Varg falls. The Ninth Lantern still burns!', 'good');
  } else if (playersLeft === 0) {
    state.phase = 'lost';
    pushLog(state, 'The last lantern goes dark...', 'bad');
  }
  return state.phase;
}

// Advance to the next living unit; roll the round over when the queue ends.
export function advanceTurn(state) {
  const current = activeUnit(state);
  if (current) current.acted = true;
  state.queueIndex += 1;
  while (state.queueIndex < state.queue.length) {
    const next = unitById(state, state.queue[state.queueIndex]);
    if (next && next.alive && !next.acted) return next;
    state.queueIndex += 1;
  }
  startRound(state);
  return activeUnit(state);
}

export function startRound(state) {
  state.round += 1;
  // Status ticks and shrine healing at the top of the round.
  for (const u of living(state)) {
    if (u.cooldown > 0) u.cooldown -= 1;
    if (u.shield > 0) u.shield -= 1;
    if (u.hexed > 0) u.hexed -= 1;
    if (terrainChar(u.x, u.y) === 'S' && u.hp < u.maxHp) {
      healUnit(state, u, 4);
      pushLog(state, `The shrine restores ${u.name} (+4 HP).`, 'good');
    }
    if (u.burning > 0) {
      u.burning -= 1;
      addEffect(state, { kind: 'text', x: u.x, y: u.y, text: 'BURN 3', color: '#ff9a5c' });
      pushLog(state, `${u.name} burns for 3.`, u.side === 'player' ? 'bad' : 'good');
      applyDamage(state, u, 3, 'ember fire');
    }
  }
  if (state.round === 3 && !state.reinforcementsArrived && state.phase === 'battle') {
    state.reinforcementsArrived = true;
    for (const b of REINFORCEMENTS) {
      const spot = findSpawn(state, b.x, b.y);
      const unit = spawnUnit({ ...b, x: spot.x, y: spot.y }, 'enemy', state.difficulty);
      state.units.push(unit);
    }
    state.banner = { title: 'REINFORCEMENTS', sub: 'More of the Ashen Host wades in from the east bank!', t: 0 };
    pushLog(state, 'Reinforcements! Ashen skirmishers splash in from the east.', 'bad');
  }
  buildQueue(state);
  pushLog(state, `— Round ${state.round} —`, 'info');
  checkEnd(state);
}

function findSpawn(state, x, y) {
  if (!unitAt(state, x, y) && terrainAt(x, y).cost !== Infinity) return { x, y };
  for (let r = 1; r < 5; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (inBounds(nx, ny) && !unitAt(state, nx, ny) && terrainAt(nx, ny).cost !== Infinity) {
          return { x: nx, y: ny };
        }
      }
    }
  }
  return { x, y };
}

// Skip every remaining player activation this round (End Turn button).
export function endPlayerTurns(state) {
  for (let i = state.queueIndex; i < state.queue.length; i++) {
    const u = unitById(state, state.queue[i]);
    if (u && u.side === 'player') u.acted = true;
  }
  pushLog(state, 'The wardens hold their ground. Enemy phase!', 'info');
}
