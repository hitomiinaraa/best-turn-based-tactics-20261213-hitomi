// Banner of the Ninth Lantern — entry point, input, and turn orchestration.
// The engine decides what is legal; this file decides what the player
// meant, animates the consequences, and drives the Ashen Host's turns.

import { COLS, ROWS, TILE, BOARD_X, BOARD_Y, terrainAt } from './data.js';
import {
  createBattle, activeUnit, unitById, unitAt, living, reachableTiles, pathTo,
  attackTilesFrom, abilityTiles, dangerTiles, forecast, strike, counterStrike,
  useAbility, advanceTurn, endPlayerTurns, pushLog, addEffect, key, dist, checkEnd,
} from './engine.js';
import { planEnemyActivation } from './ai.js';
import { render, buttons, W, H } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W;
canvas.height = H;
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const seedParam = Number(params.get('seed'));
let seed = Number.isFinite(seedParam) && seedParam > 0 ? Math.floor(seedParam) : 20261213;
const shot = params.get('shot');

let state = createBattle('standard', seed);
let generation = 0; // bumped on restart so stale timers die quietly

const ui = {
  screen: 'title',
  difficulty: 'standard',
  helpOn: false,
  dangerOn: false,
  dangerSet: null,
  hover: null,
  cursor: null,
  cardUnit: null,
  inspectTile: null,
  inspectUnit: null,
  forecast: null,
  confirming: false,
  moveTiles: null,
  attackTiles: null,
  abilityTiles: null,
  path: null,
  mode: 'normal',
  activeId: null,
  hasActed: false,
  canUndo: false,
  animating: false,
  hint: '',
  statusLine: '',
};

// Per-activation bookkeeping for the warden currently acting.
let activation = null;

function setStatus(line) {
  ui.statusLine = line;
  if (statusEl) statusEl.textContent = line;
}

function later(ms, fn) {
  const gen = generation;
  setTimeout(() => { if (gen === generation) fn(); }, ms);
}

function refreshDanger() {
  ui.dangerSet = ui.dangerOn ? dangerTiles(state) : null;
}

function computeHighlights() {
  const active = activeUnit(state);
  ui.activeId = active ? active.id : null;
  ui.moveTiles = null;
  ui.attackTiles = null;
  ui.abilityTiles = null;
  ui.path = null;
  if (!active || active.side !== 'player' || state.phase !== 'battle' || ui.screen !== 'battle') return;
  if (activation && activation.moveLeft > 0) {
    ui.moveTiles = reachableTiles(state, active, activation.moveLeft).stops;
  }
  if (activation && !activation.hasActed) {
    ui.attackTiles = attackTilesFrom(active, active.x, active.y);
    if (ui.mode === 'ability' && active.cooldown <= 0) {
      ui.abilityTiles = abilityTiles(state, active);
    }
  }
  updatePathPreview();
}

function updatePathPreview() {
  ui.path = null;
  const active = activeUnit(state);
  const target = ui.cursor || ui.hover;
  if (!active || active.side !== 'player' || !activation || !target) return;
  if (!ui.moveTiles || !ui.moveTiles.has(key(target.x, target.y))) return;
  const reach = reachableTiles(state, active, activation.moveLeft);
  ui.path = pathTo(reach, active, target.x, target.y);
}

function updateForecast() {
  if (ui.confirming && ui.forecast) return; // pinned until resolved
  ui.forecast = null;
  const active = activeUnit(state);
  const target = ui.cursor || ui.hover;
  if (!active || active.side !== 'player' || !activation || activation.hasActed || !target) return;
  const foe = unitAt(state, target.x, target.y);
  if (!foe || foe.side !== 'enemy') return;
  const d = dist(active, foe);
  if (ui.mode === 'ability') {
    const a = active.ability;
    if ((a.kind === 'pierce') && d >= a.range[0] && d <= a.range[1]) {
      ui.forecast = {
        attacker: active, defender: foe, title: a.name.toUpperCase(),
        f: forecast(state, active, foe, { power: a.power, ignoreGuard: true }),
      };
    }
    return;
  }
  const [min, max] = [active.range[0], active.range[1] + (active.weapon === 'bow' && terrainAt(active.x, active.y).name === 'Watch Hill' ? 1 : 0)];
  if (d >= min && d <= max) {
    ui.forecast = { attacker: active, defender: foe, f: forecast(state, active, foe) };
  }
}

function updateInspector() {
  const target = ui.cursor || ui.hover;
  if (target && target.x >= 0 && target.x < COLS && target.y >= 0 && target.y < ROWS) {
    ui.inspectTile = { x: target.x, y: target.y };
    ui.inspectUnit = unitAt(state, target.x, target.y);
    if (ui.inspectUnit) ui.cardUnit = ui.inspectUnit;
  }
  const active = activeUnit(state);
  if (!ui.inspectUnit && active) ui.cardUnit = active;
  const terrain = ui.inspectTile ? terrainAt(ui.inspectTile.x, ui.inspectTile.y) : null;
  ui.hint = terrain && terrain.cost === Infinity
    ? 'The channel cannot be crossed here — use the bridge on the middle row.'
    : 'Blue = move · Red = weapon reach · Gold = ability · Purple = danger (D)';
}

function beginActivation() {
  computeHighlights();
  updateInspector();
  updateForecast();
  refreshDanger();
  if (state.phase !== 'battle') {
    onBattleEnd();
    return;
  }
  const active = activeUnit(state);
  if (!active) return;
  ui.cardUnit = active;
  if (active.side === 'enemy') {
    setStatus(`${active.name} is moving for the Ashen Host...`);
    ui.animating = true;
    later(720, () => runEnemyActivation(active));
  } else {
    activation = {
      unitId: active.id,
      moveLeft: active.move,
      hasMoved: false,
      hasActed: false,
      startX: active.x,
      startY: active.y,
    };
    ui.hasActed = false;
    ui.canUndo = false;
    ui.mode = 'normal';
    ui.confirming = false;
    ui.forecast = null;
    setStatus(`${active.name} to act — blue tiles move, red tiles are ${active.weapon} reach. Q: ${active.ability.name}.`);
    computeHighlights();
    updateInspector();
    sfx.turn();
  }
}

function endActivation() {
  ui.confirming = false;
  ui.forecast = null;
  ui.mode = 'normal';
  activation = null;
  ui.hasActed = false;
  ui.canUndo = false;
  advanceTurn(state);
  beginActivation();
}

function afterActing() {
  if (!activation) return;
  activation.hasActed = true;
  ui.hasActed = true;
  ui.confirming = false;
  ui.mode = 'normal';
  if (state.phase !== 'battle') {
    later(650, () => { advanceTurn(state); beginActivation(); });
    return;
  }
  if (activation.hasMoved) {
    later(520, endActivation);
  } else {
    // Act-then-move: a fighting withdrawal at half movement.
    const active = activeUnit(state);
    activation.moveLeft = Math.ceil(active.move / 2);
    setStatus(`${active.name} may fall back ${activation.moveLeft} tiles, or Wait (Space).`);
    computeHighlights();
  }
}

function doMove(unit, tx, ty) {
  const reach = reachableTiles(state, unit, activation.moveLeft);
  const cost = reach.stops.get(key(tx, ty));
  if (cost === undefined) return false;
  unit.x = tx;
  unit.y = ty;
  activation.moveLeft -= cost;
  activation.hasMoved = true;
  ui.canUndo = !activation.hasActed;
  ui.confirming = false;
  ui.forecast = null;
  sfx.move();
  pushLog(state, `${unit.name} moves to ${terrainAt(tx, ty).name}.`, 'info');
  if (activation.hasActed) {
    computeHighlights();
    later(480, endActivation);
  } else {
    setStatus(`${unit.name} — strike a foe in red reach, use Q, move on, or Wait.`);
    computeHighlights();
    updateForecast();
  }
  return true;
}

function doAttack(attacker, defender) {
  ui.animating = true;
  const result = strike(state, attacker, defender);
  if (!result.hit) sfx.miss();
  else if (result.crit) sfx.crit();
  else sfx.hit();
  if (result.killed) sfx.death();
  later(520, () => {
    ui.animating = false;
    if (defender.alive && attacker.alive && state.phase === 'battle') {
      const counter = counterStrike(state, defender, attacker);
      if (counter) {
        if (!counter.hit) sfx.miss();
        else if (counter.crit) sfx.crit();
        else sfx.hit();
        if (counter.killed) sfx.death();
      }
    }
    afterActing();
  });
}

function doAbility(unit, tx, ty) {
  ui.animating = true;
  const kind = unit.ability.kind;
  const results = useAbility(state, unit, tx, ty);
  if (kind === 'mend') sfx.heal();
  else if (kind === 'shield') sfx.shield();
  else if (kind === 'hex') sfx.hex();
  else if (kind === 'nova' || kind === 'wave' || kind === 'volley') sfx.fire();
  else if (results.some((r) => r.crit)) sfx.crit();
  else if (results.some((r) => r.hit)) sfx.hit();
  else sfx.miss();
  if (results.some((r) => r.killed)) sfx.death();
  later(560, () => {
    ui.animating = false;
    afterActing();
  });
}

function runEnemyActivation(unit) {
  if (state.phase !== 'battle' || !unit.alive) {
    ui.animating = false;
    endActivation();
    return;
  }
  const plan = planEnemyActivation(state, unit);
  const finish = () => {
    ui.animating = false;
    later(420, endActivation);
  };
  const act = () => {
    if (state.phase !== 'battle') { finish(); return; }
    const action = plan.action;
    if (action.type === 'attack') {
      const target = unitById(state, action.targetId);
      if (target && target.alive) {
        const result = strike(state, unit, target);
        if (!result.hit) sfx.miss();
        else if (result.crit) sfx.crit();
        else sfx.hit();
        if (result.killed) sfx.death();
        later(560, () => {
          if (target.alive && unit.alive && state.phase === 'battle') {
            const counter = counterStrike(state, target, unit);
            if (counter) {
              if (!counter.hit) sfx.miss();
              else if (counter.crit) sfx.crit();
              else sfx.hit();
              if (counter.killed) sfx.death();
            }
          }
          finish();
        });
        return;
      }
    } else if (action.type === 'ability') {
      const results = useAbility(state, unit, action.tx, action.ty);
      const kind = unit.ability.kind;
      if (kind === 'hex') sfx.hex();
      else if (kind === 'nova' || kind === 'wave' || kind === 'volley') sfx.fire();
      else if (results.some((r) => r.hit)) sfx.hit();
      else sfx.miss();
      if (results.some((r) => r.killed)) sfx.death();
      later(620, finish);
      return;
    }
    pushLog(state, `${unit.name} holds position.`, 'info');
    finish();
  };
  if (plan.moveTo) {
    unit.x = plan.moveTo.x;
    unit.y = plan.moveTo.y;
    sfx.move();
    later(620, act);
  } else {
    act();
  }
}

function onBattleEnd() {
  ui.moveTiles = null;
  ui.attackTiles = null;
  ui.abilityTiles = null;
  ui.animating = false;
  if (state.phase === 'won') {
    sfx.victory();
    setStatus(`Victory! Grade ${state.grade}. The Ninth Lantern still burns. Press R to play again.`);
  } else if (state.phase === 'lost') {
    sfx.defeat();
    setStatus('Defeat. The lantern falls. Press R to try the causeway again.');
  }
}

function startBattle(difficulty) {
  generation += 1;
  state = createBattle(difficulty, seed);
  ui.screen = 'battle';
  ui.helpOn = false;
  ui.dangerOn = false;
  ui.confirming = false;
  ui.forecast = null;
  ui.animating = false;
  ui.cursor = null;
  ui.hover = null;
  ui.inspectTile = null;
  ui.inspectUnit = null;
  activation = null;
  state.banner = { title: 'HOLD THE CAUSEWAY', sub: 'Defeat Commander Varg, or rout the Ashen Host.', t: 0 };
  sfx.horn();
  beginActivation();
}

function handleButton(id) {
  if (id.startsWith('diff:')) {
    ui.difficulty = id.slice(5);
    sfx.select();
    return;
  }
  const active = activeUnit(state);
  switch (id) {
    case 'start':
      startBattle(ui.difficulty);
      break;
    case 'restart':
      seed += 1;
      startBattle(ui.difficulty);
      break;
    case 'help':
      ui.helpOn = true;
      sfx.select();
      break;
    case 'closehelp':
      ui.helpOn = false;
      sfx.cancel();
      break;
    case 'danger':
      ui.dangerOn = !ui.dangerOn;
      refreshDanger();
      sfx.select();
      setStatus(ui.dangerOn ? 'Danger zone shown: purple tiles can be struck next round.' : 'Danger zone hidden.');
      break;
    case 'ability':
      if (active && active.side === 'player' && activation && !activation.hasActed && active.cooldown <= 0 && !ui.animating) {
        if (active.ability.kind === 'shield') {
          doAbility(active, active.x, active.y);
        } else {
          ui.mode = ui.mode === 'ability' ? 'normal' : 'ability';
          ui.confirming = false;
          ui.forecast = null;
          sfx.select();
          setStatus(ui.mode === 'ability'
            ? `${active.ability.name}: click a gold tile. ${active.ability.text}`
            : `${active.name} to act.`);
          computeHighlights();
        }
      }
      break;
    case 'undo':
      if (active && activation && ui.canUndo && !ui.animating) {
        active.x = activation.startX;
        active.y = activation.startY;
        activation.moveLeft = active.move;
        activation.hasMoved = false;
        ui.canUndo = false;
        sfx.cancel();
        setStatus(`${active.name} steps back. Move undone.`);
        computeHighlights();
        updateForecast();
      }
      break;
    case 'wait':
      if (active && active.side === 'player' && !ui.animating) {
        pushLog(state, `${active.name} waits, lantern raised.`, 'info');
        sfx.select();
        endActivation();
      }
      break;
    case 'endturn':
      if (active && active.side === 'player' && !ui.animating) {
        endPlayerTurns(state);
        sfx.horn();
        endActivation();
      }
      break;
    default:
      break;
  }
}

function boardTileFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  const px = ((event.clientX - rect.left) / rect.width) * W;
  const py = ((event.clientY - rect.top) / rect.height) * H;
  const tx = Math.floor((px - BOARD_X) / TILE);
  const ty = Math.floor((py - BOARD_Y) / TILE);
  return { px, py, tx, ty, onBoard: tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS };
}

function handleBoardClick(tx, ty) {
  const active = activeUnit(state);
  ui.cursor = { x: tx, y: ty };
  updateInspector();
  if (!active || active.side !== 'player' || !activation || ui.animating || state.phase !== 'battle') return;
  const occupant = unitAt(state, tx, ty);

  if (ui.mode === 'ability' && !activation.hasActed) {
    const valid = (ui.abilityTiles || []).some((t) => t.x === tx && t.y === ty);
    if (valid) {
      doAbility(active, tx, ty);
    } else {
      ui.mode = 'normal';
      sfx.cancel();
      computeHighlights();
    }
    return;
  }

  // Clicking a foe in reach pins the forecast; a second click strikes.
  if (occupant && occupant.side === 'enemy' && !activation.hasActed) {
    const d = dist(active, occupant);
    const maxRange = active.range[1] + (active.weapon === 'bow' && terrainAt(active.x, active.y).name === 'Watch Hill' ? 1 : 0);
    if (d >= active.range[0] && d <= maxRange) {
      if (ui.confirming && ui.forecast && ui.forecast.defender.id === occupant.id) {
        ui.confirming = false;
        doAttack(active, occupant);
      } else {
        ui.forecast = { attacker: active, defender: occupant, f: forecast(state, active, occupant) };
        ui.confirming = true;
        ui.cardUnit = occupant;
        sfx.select();
        setStatus(`Forecast pinned: ${active.name} vs ${occupant.name}. Click again or press Enter to strike.`);
      }
      return;
    }
    setStatus(`${occupant.name} is out of ${active.name}'s reach (${active.range[0]}-${maxRange}). Move closer first.`);
    sfx.cancel();
    return;
  }

  if (occupant && occupant.id === active.id) {
    sfx.select();
    return;
  }
  if (ui.moveTiles && ui.moveTiles.has(key(tx, ty)) && !occupant) {
    doMove(active, tx, ty);
    return;
  }
  ui.confirming = false;
  ui.forecast = null;
  updateForecast();
}

canvas.addEventListener('pointermove', (event) => {
  const { tx, ty, onBoard } = boardTileFromEvent(event);
  ui.hover = onBoard ? { x: tx, y: ty } : null;
  if (onBoard) ui.cursor = null; // the mouse takes over from the keyboard cursor
  if (ui.screen === 'battle') {
    updateInspector();
    updatePathPreview();
    updateForecast();
  }
});

canvas.addEventListener('pointerdown', (event) => {
  const { px, py, tx, ty, onBoard } = boardTileFromEvent(event);
  // Buttons win over the board; the topmost (last drawn) wins ties.
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
      if (!b.disabled) handleButton(b.id);
      return;
    }
  }
  if (ui.screen === 'battle' && !ui.helpOn && onBoard) handleBoardClick(tx, ty);
});

function confirmWithKeyboard() {
  if (ui.screen === 'title') {
    startBattle(ui.difficulty);
    return;
  }
  if (ui.helpOn) { ui.helpOn = false; return; }
  if (state.phase !== 'battle') { seed += 1; startBattle(ui.difficulty); return; }
  if (ui.confirming && ui.forecast) {
    const active = activeUnit(state);
    if (active && active.side === 'player' && !ui.animating) {
      ui.confirming = false;
      doAttack(active, ui.forecast.defender);
    }
    return;
  }
  if (ui.cursor) handleBoardClick(ui.cursor.x, ui.cursor.y);
}

window.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(k)) event.preventDefault();
  if (k === 'm') {
    setMuted(!isMuted());
    setStatus(isMuted() ? 'Sound muted (M).' : 'Sound on (M).');
    return;
  }
  if (ui.screen === 'title') {
    if (k === '1') ui.difficulty = 'story';
    else if (k === '2') ui.difficulty = 'standard';
    else if (k === '3') ui.difficulty = 'hard';
    else if (k === 'enter') startBattle(ui.difficulty);
    return;
  }
  if (k === 'h') { ui.helpOn = !ui.helpOn; return; }
  if (k === 'r') { seed += 1; startBattle(ui.difficulty); return; }
  if (ui.helpOn) { if (k === 'escape') ui.helpOn = false; return; }
  if (k === 'escape') {
    ui.confirming = false;
    ui.forecast = null;
    ui.mode = 'normal';
    computeHighlights();
    updateForecast();
    sfx.cancel();
    return;
  }
  const active = activeUnit(state);
  const cursorStart = ui.cursor || (active ? { x: active.x, y: active.y } : { x: 0, y: 0 });
  const moves = {
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: null, // d is danger, handled below
  };
  if (k === 'd' && !event.shiftKey && ui.cursor === null) {
    // Bare D with no cursor yet still means danger zone.
  }
  if (k === 'arrowright') {
    ui.cursor = { x: Math.min(COLS - 1, cursorStart.x + 1), y: cursorStart.y };
  } else if (moves[k]) {
    const [dx, dy] = moves[k];
    ui.cursor = {
      x: Math.max(0, Math.min(COLS - 1, cursorStart.x + dx)),
      y: Math.max(0, Math.min(ROWS - 1, cursorStart.y + dy)),
    };
  } else if (k === 'enter') {
    confirmWithKeyboard();
    return;
  } else if (k === 'tab') {
    // Swap the current warden later in the queue with the next warden.
    if (active && active.side === 'player' && !ui.animating) {
      for (let i = state.queueIndex + 1; i < state.queue.length; i++) {
        const other = unitById(state, state.queue[i]);
        if (other && other.alive && other.side === 'player' && !other.acted) {
          state.queue[state.queueIndex] = other.id;
          state.queue[i] = active.id;
          activation = null;
          sfx.select();
          beginActivation();
          break;
        }
      }
    }
    return;
  } else if (k === ' ') {
    handleButton('wait');
    return;
  } else if (k === 'e') {
    handleButton('endturn');
    return;
  } else if (k === 'q') {
    handleButton('ability');
    return;
  } else if (k === 'u') {
    handleButton('undo');
    return;
  } else if (k === 'd') {
    handleButton('danger');
    return;
  } else {
    return;
  }
  updateInspector();
  updatePathPreview();
  updateForecast();
});

// ---- Staged screenshot scenes (?shot=cover|move|combat|boss) ----
// Real battle state, repositioned mid-fight so each frame reads instantly:
// grid, both forces, highlights, turn strip, forecast, danger zone.
function stageShot(name) {
  generation += 1;
  state = createBattle('standard', seed);
  ui.screen = 'battle';
  ui.difficulty = 'standard';
  const place = (id, x, y, hp) => {
    const u = unitById(state, id);
    u.x = x; u.y = y; u.rx = x; u.ry = y;
    if (hp !== undefined) u.hp = hp;
    return u;
  };
  const setQueue = (firstId) => {
    const rest = living(state)
      .filter((u) => u.id !== firstId)
      .sort((a, b) => b.speed - a.speed || (a.side === 'player' ? -1 : 1))
      .map((u) => u.id);
    state.queue = [firstId, ...rest];
    state.queueIndex = 0;
    for (const u of state.units) u.acted = false;
  };
  const beginStaged = (unit) => {
    activation = {
      unitId: unit.id, moveLeft: unit.move, hasMoved: false, hasActed: false,
      startX: unit.x, startY: unit.y,
    };
    ui.activeId = unit.id;
    ui.cardUnit = unit;
    ui.hasActed = false;
    ui.canUndo = false;
    computeHighlights();
    updateInspector();
  };

  if (name === 'cover') {
    state.round = 2;
    place('sera', 4, 4, 29); place('bram', 4, 2, 24); place('ilya', 3, 3, 22);
    place('nox', 3, 5, 18); place('lio', 2, 6, 24);
    place('brute1', 7, 3, 27); place('brute2', 7, 5, 31); place('skirm1', 7, 1, 20);
    place('skirm2', 7, 7, 14); place('hexer', 9, 2, 20); place('earch1', 10, 1, 19);
    place('earch2', 10, 7, 12); place('varg', 9, 4, 46);
    setQueue('sera');
    pushLog(state, 'Bram Holt hits Cinder Brute for 9.');
    pushLog(state, 'Ash Archer hits Nox Ember for 6.', 'bad');
    pushLog(state, 'Sera Vale raises the Shield Wall.', 'good');
    unitById(state, 'sera').shield = 2;
    unitById(state, 'bram').shield = 2;
    beginStaged(unitById(state, 'sera'));
    ui.cursor = { x: 6, y: 4 };
    updateInspector();
    updatePathPreview();
    setStatus('Sera Vale to act — the bridge is the chokepoint. Blue tiles move, red tiles are sword reach.');
  } else if (name === 'move') {
    state.round = 2;
    place('sera', 3, 4, 31); place('bram', 3, 3, 28); place('ilya', 2, 2, 22);
    place('nox', 2, 5, 21); place('lio', 2, 6, 20);
    place('brute1', 7, 3, 36); place('brute2', 7, 5, 29); place('skirm1', 8, 2, 20);
    place('skirm2', 8, 6, 20); place('hexer', 9, 2, 20); place('earch1', 10, 1, 19);
    place('earch2', 10, 7, 19); place('varg', 9, 4, 46);
    setQueue('bram');
    pushLog(state, 'Ilya Fen hits Ash Skirmisher for 8.', 'good');
    pushLog(state, 'The wardens advance on the bridge.');
    beginStaged(unitById(state, 'bram'));
    ui.cursor = { x: 6, y: 4 };
    updateInspector();
    updatePathPreview();
    setStatus('Bram Holt — path preview across the Old Bridge. Lance reach is 1-2 tiles (red).');
  } else if (name === 'combat') {
    state.round = 3;
    state.reinforcementsArrived = true;
    place('sera', 5, 4, 26); place('bram', 4, 3, 19); place('ilya', 3, 2, 22);
    place('nox', 4, 5, 17); place('lio', 3, 6, 24);
    place('brute1', 7, 4, 22); place('brute2', 7, 6, 30); place('skirm1', 6, 2, 11);
    place('skirm2', 8, 7, 20); place('hexer', 9, 3, 20); place('earch1', 10, 2, 19);
    place('earch2', 10, 7, 9); place('varg', 9, 4, 41);
    setQueue('nox');
    pushLog(state, 'Reinforcements! Ashen skirmishers splash in from the east.', 'bad');
    pushLog(state, 'Lio Hart mends Bram Holt for 9 HP.', 'good');
    pushLog(state, 'Cinder Brute hits Sera Vale for 8.', 'bad');
    const nox = unitById(state, 'nox');
    beginStaged(nox);
    ui.mode = 'ability';
    computeHighlights();
    const brute = unitById(state, 'brute1');
    ui.forecast = {
      attacker: nox, defender: brute, title: 'EMBER NOVA — AREA FORECAST',
      f: forecast(state, nox, brute, { power: 2, noCounter: true }),
    };
    ui.confirming = true;
    ui.cursor = { x: 7, y: 4 };
    addEffect(state, { kind: 'text', x: 5, y: 4, text: '-8', color: '#ffffff' });
    state.effects[state.effects.length - 1].t = 0.25;
    setStatus('Nox Ember aims Ember Nova — gold tiles burn in a cross, survivors catch fire.');
  } else if (name === 'boss') {
    state.round = 4;
    state.reinforcementsArrived = true;
    place('sera', 6, 4, 24); place('bram', 5, 3, 21); place('ilya', 4, 2, 15);
    place('nox', 4, 6, 21); place('lio', 4, 5, 24);
    place('brute1', 8, 3, 18); place('brute2', 8, 5, 26); place('skirm1', 7, 1, 20);
    place('skirm2', 7, 7, 8); place('hexer', 10, 2, 20); place('earch1', 10, 1, 19);
    place('earch2', 11, 6, 19); place('varg', 8, 4, 33);
    unitById(state, 'sera').shield = 1;
    setQueue('sera');
    pushLog(state, 'Varg, Ashen Commander: "The ninth light dies tonight."', 'bad');
    pushLog(state, 'Sera Vale holds the bridge under Shield Wall.', 'good');
    const sera = unitById(state, 'sera');
    const varg = unitById(state, 'varg');
    beginStaged(sera);
    ui.dangerOn = true;
    refreshDanger();
    ui.cardUnit = varg;
    ui.cursor = { x: 8, y: 4 };
    ui.inspectTile = { x: 8, y: 4 };
    ui.inspectUnit = varg;
    ui.forecast = null;
    setStatus('Commander Varg in reach of the bridge — purple is the danger zone (D). Defeat him to win.');
  }
  refreshDanger();
}

// ---- Main loop: glide figures, age effects, draw. ----
let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  for (const unit of state.units) {
    const glide = 1 - Math.pow(0.0001, dt); // frame-rate independent easing
    unit.rx += (unit.x - unit.rx) * glide;
    unit.ry += (unit.y - unit.ry) * glide;
    if (Math.abs(unit.x - unit.rx) < 0.01) unit.rx = unit.x;
    if (Math.abs(unit.y - unit.ry) < 0.01) unit.ry = unit.y;
    unit.lungeX *= Math.pow(0.001, dt);
    unit.lungeY *= Math.pow(0.001, dt);
    if (unit.flash > 0) unit.flash = Math.max(0, unit.flash - dt);
    if (!unit.alive && unit.fade > 0) unit.fade = Math.max(0, unit.fade - dt * 0.7);
  }
  for (const e of state.effects) e.t += dt;
  state.effects = state.effects.filter((e) => e.t < e.life);
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 0.9);
  if (state.banner) {
    state.banner.t += dt;
    if (state.banner.t > 2.8) state.banner = null;
  }
  render(ctx, state, ui, now / 1000);
  requestAnimationFrame(frame);
}

if (shot && ['cover', 'move', 'combat', 'boss'].includes(shot)) {
  stageShot(shot);
} else {
  // Title over a quiet battlefield tableau.
  ui.screen = 'title';
  ui.cardUnit = unitById(state, 'sera');
  setStatus('Banner of the Ninth Lantern — choose a difficulty and begin.');
}
requestAnimationFrame(frame);

// Debug handle for automated playtests. Not shown in the UI.
window.__game = {
  get state() { return state; },
  ui,
  start: (difficulty) => startBattle(difficulty || 'standard'),
  active: () => activeUnit(state),
  snapshot: () => ({
    phase: state.phase,
    round: state.round,
    screen: ui.screen,
    activeId: activeUnit(state) ? activeUnit(state).id : null,
    activeSide: activeUnit(state) ? activeUnit(state).side : null,
    players: living(state, 'player').length,
    enemies: living(state, 'enemy').length,
    logTail: state.log.slice(-3).map((e) => e.text),
  }),
  // Fast-forward helpers so win/lose screens can be verified in tests.
  slayBoss: () => {
    const boss = state.units.find((u) => u.boss);
    if (boss) { boss.hp = 1; }
    return boss ? boss.hp : null;
  },
  woundSquad: () => {
    for (const u of living(state, 'player')) u.hp = 1;
  },
  resolve: () => { checkEnd(state); beginActivation(); return state.phase; },
};
