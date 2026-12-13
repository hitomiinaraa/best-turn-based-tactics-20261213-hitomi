// Enemy AI: one activation at a time. Each Ashen unit scores every
// (stop tile, target) pair it can reach and picks the best expected
// outcome, with a taste for cover, kills, and hunting wounded wardens.

import { reachableTiles, attackTilesFrom, forecast, rangeFrom, dist, unitAt, living, key } from './engine.js';
import { terrainAt, terrainChar } from './data.js';

function tileValue(state, unit, x, y) {
  const terrain = terrainAt(x, y);
  let value = 0;
  if (terrain) value += terrain.cover * 0.08 + terrain.guard * 2.2;
  if (terrainChar(x, y) === '^') value += 3;
  if (terrainChar(x, y) === 'S') value += 4;
  // Standing in a warden's reach is dangerous; price it in.
  for (const foe of living(state, 'player')) {
    const [min, max] = rangeFrom(foe, foe.x, foe.y);
    const d = Math.abs(foe.x - x) + Math.abs(foe.y - y);
    if (d >= min && d <= max) value -= foe.dmg * 0.45;
    if (d <= foe.move + foe.range[1]) value -= 1.2;
  }
  // Ranged units prefer to keep a little air between themselves and steel.
  if (unit.range[0] >= 2) {
    const nearest = Math.min(...living(state, 'player').map((p) => Math.abs(p.x - x) + Math.abs(p.y - y)));
    if (nearest <= 1) value -= 9;
    else if (nearest === 2) value += 2;
  }
  return value;
}

function strikeScore(state, unit, fromX, fromY, target, opts) {
  const ghost = { ...unit, x: fromX, y: fromY };
  const f = forecast(state, ghost, target, { fromX, fromY, ...(opts || {}) });
  let score = (f.hit / 100) * (f.dmg + (f.crit / 100) * (f.critDmg - f.dmg));
  if (f.kills) score += 26;                       // finishing a warden is gold
  score += (1 - target.hp / target.maxHp) * 7;    // focus the wounded
  if (target.role === 'Mender') score += 4;       // silence the healer
  if (target.role === 'Pyre Adept') score += 3;
  if (f.counter) score -= (f.counter.hit / 100) * f.counter.dmg * 0.8;
  return score;
}

// Decide one enemy activation. Returns a plan the caller animates:
// { moveTo:{x,y}|null, action:{type:'attack'|'ability'|'wait', targetId, tx, ty} }
export function planEnemyActivation(state, unit) {
  const players = living(state, 'player');
  if (!players.length) return { moveTo: null, action: { type: 'wait' } };
  const reach = reachableTiles(state, unit);
  const stops = [...reach.stops.keys()].map((k) => {
    const [x, y] = k.split(',').map(Number);
    return { x, y };
  });

  let best = null;
  const consider = (plan, score) => {
    if (!best || score > best.score) best = { plan, score };
  };

  for (const stop of stops) {
    const base = tileValue(state, unit, stop.x, stop.y);
    const movePenalty = (stop.x === unit.x && stop.y === unit.y) ? 0 : 0.4;
    const [min, max] = rangeFrom(unit, stop.x, stop.y);
    // Basic attacks from this stop.
    for (const target of players) {
      const d = Math.abs(target.x - stop.x) + Math.abs(target.y - stop.y);
      if (d < min || d > max) continue;
      consider(
        { moveTo: stop, action: { type: 'attack', targetId: target.id } },
        base - movePenalty + strikeScore(state, unit, stop.x, stop.y, target) * 2.4,
      );
    }
    // Ability options from this stop.
    if (unit.cooldown <= 0) {
      const a = unit.ability;
      if (a.kind === 'pierce' || a.kind === 'hex') {
        for (const target of players) {
          const d = Math.abs(target.x - stop.x) + Math.abs(target.y - stop.y);
          if (d < a.range[0] || d > a.range[1]) continue;
          const bonus = a.kind === 'hex'
            ? (target.hexed > 0 ? -20 : 13 + target.dmg)
            : strikeScore(state, unit, stop.x, stop.y, target, { power: a.power, ignoreGuard: true }) * 2.4 + 4;
          consider(
            { moveTo: stop, action: { type: 'ability', tx: target.x, ty: target.y, targetId: target.id } },
            base - movePenalty + bonus,
          );
        }
      } else if (a.kind === 'volley' || a.kind === 'wave' || a.kind === 'nova') {
        // Aim the cross at each warden and count who else it catches.
        for (const target of players) {
          const d = Math.abs(target.x - stop.x) + Math.abs(target.y - stop.y);
          if (d < a.range[0] || d > a.range[1]) continue;
          let score = base - movePenalty;
          for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const caught = unitAt(state, target.x + dx, target.y + dy);
            if (caught && caught.side === 'player') {
              score += strikeScore(state, unit, stop.x, stop.y, caught, { power: a.power, noCounter: true }) * 2.2;
            }
          }
          consider(
            { moveTo: stop, action: { type: 'ability', tx: target.x, ty: target.y, targetId: target.id } },
            score + 3,
          );
        }
      }
    }
    // Pure advance: close distance to the nearest warden, prefer cover.
    const nearest = Math.min(...players.map((p) => Math.abs(p.x - stop.x) + Math.abs(p.y - stop.y)));
    const bridgeBonus = terrainChar(stop.x, stop.y) === 'B' ? 3 : 0;
    consider(
      { moveTo: stop, action: { type: 'wait' } },
      base - movePenalty - nearest * 2.6 + bridgeBonus,
    );
  }

  if (!best) return { moveTo: null, action: { type: 'wait' } };
  const plan = best.plan;
  if (plan.moveTo && plan.moveTo.x === unit.x && plan.moveTo.y === unit.y) plan.moveTo = null;
  return plan;
}

// Used by the debug fast-forward and to sanity-check the danger zone:
// does this unit threaten the given tile on its next activation?
export function threatensTile(state, unit, tx, ty) {
  const reach = reachableTiles(state, unit);
  for (const k of reach.stops.keys()) {
    const [x, y] = k.split(',').map(Number);
    for (const t of attackTilesFrom(unit, x, y)) {
      if (t.x === tx && t.y === ty) return true;
    }
  }
  return false;
}

export { key, dist };
