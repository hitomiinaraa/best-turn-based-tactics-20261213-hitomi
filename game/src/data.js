// Banner of the Ninth Lantern — static design data.
// A lantern-warden company holds a drowned causeway shrine at dusk
// against the Ashen Host. Every name, tile and number here is original.

export const COLS = 12;
export const ROWS = 9;
export const TILE = 64;
export const BOARD_X = 16;
export const BOARD_Y = 104;

// Terrain keyed by the single character used in MAP_ROWS below.
// cost: movement points to enter (Infinity = impassable)
// cover: hit-chance penalty for an attacker shooting into the tile
// guard: flat damage shaved off every hit taken on the tile
export const TERRAIN = {
  '.': { name: 'Lantern Meadow', cost: 1, cover: 0, guard: 0, blurb: 'Open ground. No bonus.' },
  'F': { name: 'Duskwood', cost: 2, cover: 20, guard: 2, blurb: 'Cost 2 to enter. +20 cover, -2 damage taken.' },
  '^': { name: 'Watch Hill', cost: 2, cover: 10, guard: 1, blurb: 'Cost 2. Attacker on a hill: +10 hit, +1 range for bows.' },
  '~': { name: 'Drowned Channel', cost: Infinity, cover: 0, guard: 0, blurb: 'Deep black water. Impassable.' },
  'B': { name: 'Old Bridge', cost: 1, cover: 0, guard: 1, blurb: 'The only dry crossing. -1 damage taken.' },
  '=': { name: 'Causeway Stones', cost: 1, cover: 0, guard: 1, blurb: 'Raised shrine road. -1 damage taken.' },
  'S': { name: 'Ninth Lantern Shrine', cost: 1, cover: 15, guard: 2, blurb: 'Heals its holder 4 HP each round. +15 cover.' },
  'R': { name: 'Broken Ruin', cost: 2, cover: 25, guard: 2, blurb: 'Cost 2. +25 cover, -2 damage taken.' },
};

// West is the wardens' shore, east is the Ashen landing. The channel in
// columns 5-6 splits the map; the bridge on row 4 is the chokepoint.
export const MAP_ROWS = [
  '..FF.^^..FF.',
  '.F...~~..^F.',
  '....F~~.R...',
  '...F.~~..FF.',
  '.S..=BB=..R.',
  '...F.~~..FF.',
  '....F~~.R...',
  '.F...~~..^F.',
  '..FF.^^..FF.',
];

export function terrainAt(x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return TERRAIN[MAP_ROWS[y][x]];
}
export function terrainChar(x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return '~';
  return MAP_ROWS[y][x];
}

// Unit blueprints. range is [min, max] in Manhattan tiles.
// ability: { name, cd (rounds), kind, range:[min,max], radius, power, text }
export const PLAYER_SQUAD = [
  {
    id: 'sera', name: 'Sera Vale', role: 'Warden', glyph: 'W', x: 2, y: 4,
    hp: 34, move: 4, dmg: 10, acc: 92, crit: 10, speed: 7, range: [1, 1],
    color: '#f2c14e', cloak: '#7a4a21', weapon: 'sword',
    ability: { name: 'Shield Wall', cd: 3, kind: 'shield', range: [0, 0], radius: 1, power: 4,
      text: 'Sera and adjacent allies gain a shield: -4 damage taken for 2 rounds.' },
    flavor: 'Keeper of the Ninth Lantern. The light does not go out on her watch.',
  },
  {
    id: 'bram', name: 'Bram Holt', role: 'Lancer', glyph: 'L', x: 2, y: 2,
    hp: 28, move: 5, dmg: 9, acc: 90, crit: 15, speed: 9, range: [1, 2],
    color: '#5ec8e6', cloak: '#24506b', weapon: 'lance',
    ability: { name: 'Piercing Thrust', cd: 2, kind: 'pierce', range: [1, 2], radius: 0, power: 5,
      text: 'A lunging thrust for +5 damage that ignores terrain guard.' },
    flavor: 'His lance has held this bridge against worse than ash.',
  },
  {
    id: 'ilya', name: 'Ilya Fen', role: 'Archer', glyph: 'A', x: 1, y: 3,
    hp: 22, move: 4, dmg: 8, acc: 94, crit: 20, speed: 10, range: [2, 3],
    color: '#8fe388', cloak: '#2e5b34', weapon: 'bow',
    ability: { name: 'Lantern Volley', cd: 3, kind: 'volley', range: [2, 4], radius: 1, power: -2,
      text: 'Rain arrows on a tile and its neighbours at -2 damage.' },
    flavor: 'She counts arrows the way misers count coins.',
  },
  {
    id: 'nox', name: 'Nox Ember', role: 'Pyre Adept', glyph: 'P', x: 1, y: 5,
    hp: 21, move: 4, dmg: 11, acc: 86, crit: 12, speed: 6, range: [1, 3],
    color: '#ff8a5c', cloak: '#6e2b1e', weapon: 'staff',
    ability: { name: 'Ember Nova', cd: 3, kind: 'nova', range: [1, 3], radius: 1, power: 2,
      text: 'Burst of shrine-fire: +2 damage in a cross, and survivors burn.' },
    flavor: 'The pyre speaks. Nox merely translates, loudly.',
  },
  {
    id: 'lio', name: 'Lio Hart', role: 'Mender', glyph: 'M', x: 2, y: 6,
    hp: 24, move: 4, dmg: 6, acc: 90, crit: 5, speed: 8, range: [1, 2],
    color: '#f6e7c8', cloak: '#8a6d3b', weapon: 'mace',
    ability: { name: 'Radiant Mend', cd: 2, kind: 'mend', range: [0, 3], radius: 1, power: 13,
      text: 'Restore 13 HP to an ally and every ally beside them.' },
    flavor: 'Every lantern he relights is a person. He is stubborn about both.',
  },
];

export const ENEMY_FORCE = [
  {
    id: 'varg', name: 'Varg, Ashen Commander', role: 'Commander', glyph: 'V', x: 10, y: 4,
    hp: 46, move: 4, dmg: 13, acc: 90, crit: 15, speed: 8, range: [1, 2],
    color: '#ff5c5c', cloak: '#3d1420', weapon: 'greatsword', boss: true,
    ability: { name: 'Ashen Wave', cd: 3, kind: 'wave', range: [1, 3], radius: 1, power: 1,
      text: 'A rolling wall of ash. Allies near Varg deal +2 damage (aura).' },
    flavor: 'He burned eight lanterns. The ninth is personal.',
  },
  {
    id: 'brute1', name: 'Cinder Brute', role: 'Brute', glyph: 'B', x: 8, y: 3,
    hp: 36, move: 3, dmg: 12, acc: 82, crit: 8, speed: 4, range: [1, 1],
    color: '#e07a4a', cloak: '#4a2418', weapon: 'maul',
    ability: { name: 'Sundering Blow', cd: 3, kind: 'pierce', range: [1, 1], radius: 0, power: 4,
      text: 'A maul swing that ignores terrain guard.' },
    flavor: 'Mostly scar tissue and momentum.',
  },
  {
    id: 'brute2', name: 'Cinder Brute', role: 'Brute', glyph: 'B', x: 8, y: 5,
    hp: 36, move: 3, dmg: 12, acc: 82, crit: 8, speed: 4, range: [1, 1],
    color: '#e07a4a', cloak: '#4a2418', weapon: 'maul',
    ability: { name: 'Sundering Blow', cd: 3, kind: 'pierce', range: [1, 1], radius: 0, power: 4,
      text: 'A maul swing that ignores terrain guard.' },
    flavor: 'Mostly scar tissue and momentum.',
  },
  {
    id: 'skirm1', name: 'Ash Skirmisher', role: 'Skirmisher', glyph: 'S', x: 7, y: 2,
    hp: 20, move: 6, dmg: 7, acc: 92, crit: 18, speed: 8, range: [1, 1],
    color: '#c9a0dc', cloak: '#3c2a4d', weapon: 'daggers',
    ability: { name: 'Grave Nick', cd: 2, kind: 'pierce', range: [1, 1], radius: 0, power: 3,
      text: 'A quick cut that ignores terrain guard.' },
    flavor: 'Fast, quiet, and already behind you.',
  },
  {
    id: 'skirm2', name: 'Ash Skirmisher', role: 'Skirmisher', glyph: 'S', x: 7, y: 6,
    hp: 20, move: 6, dmg: 7, acc: 92, crit: 18, speed: 8, range: [1, 1],
    color: '#c9a0dc', cloak: '#3c2a4d', weapon: 'daggers',
    ability: { name: 'Grave Nick', cd: 2, kind: 'pierce', range: [1, 1], radius: 0, power: 3,
      text: 'A quick cut that ignores terrain guard.' },
    flavor: 'Fast, quiet, and already behind you.',
  },
  {
    id: 'hexer', name: 'Pale Hexer', role: 'Hexer', glyph: 'H', x: 9, y: 2,
    hp: 20, move: 4, dmg: 9, acc: 88, crit: 10, speed: 7, range: [1, 3],
    color: '#9be7ff', cloak: '#274b5c', weapon: 'orb',
    ability: { name: 'Withering Hex', cd: 3, kind: 'hex', range: [1, 3], radius: 0, power: 0,
      text: 'Curses a foe: -25 accuracy for 2 rounds.' },
    flavor: 'She whispers names the river forgot.',
  },
  {
    id: 'earch1', name: 'Ash Archer', role: 'Archer', glyph: 'A', x: 10, y: 1,
    hp: 19, move: 4, dmg: 8, acc: 90, crit: 14, speed: 9, range: [2, 3],
    color: '#b8b0a4', cloak: '#4d463c', weapon: 'bow',
    ability: { name: 'Ashen Volley', cd: 3, kind: 'volley', range: [2, 4], radius: 1, power: -2,
      text: 'A grey rain of arrows in a cross.' },
    flavor: 'Every arrow is fletched with somebody\'s roof thatch.',
  },
  {
    id: 'earch2', name: 'Ash Archer', role: 'Archer', glyph: 'A', x: 10, y: 7,
    hp: 19, move: 4, dmg: 8, acc: 90, crit: 14, speed: 9, range: [2, 3],
    color: '#b8b0a4', cloak: '#4d463c', weapon: 'bow',
    ability: { name: 'Ashen Volley', cd: 3, kind: 'volley', range: [2, 4], radius: 1, power: -2,
      text: 'A grey rain of arrows in a cross.' },
    flavor: 'Every arrow is fletched with somebody\'s roof thatch.',
  },
];

// Round-3 reinforcements that wade in from the east bank.
export const REINFORCEMENTS = [
  {
    id: 'rein1', name: 'Ash Skirmisher', role: 'Skirmisher', glyph: 'S', x: 11, y: 3,
    hp: 20, move: 6, dmg: 7, acc: 92, crit: 18, speed: 8, range: [1, 1],
    color: '#c9a0dc', cloak: '#3c2a4d', weapon: 'daggers',
    ability: { name: 'Grave Nick', cd: 2, kind: 'pierce', range: [1, 1], radius: 0, power: 3,
      text: 'A quick cut that ignores terrain guard.' },
    flavor: 'The river keeps sending them.',
  },
  {
    id: 'rein2', name: 'Pale Hexer', role: 'Hexer', glyph: 'H', x: 11, y: 5,
    hp: 20, move: 4, dmg: 9, acc: 88, crit: 10, speed: 7, range: [1, 3],
    color: '#9be7ff', cloak: '#274b5c', weapon: 'orb',
    ability: { name: 'Withering Hex', cd: 3, kind: 'hex', range: [1, 3], radius: 0, power: 0,
      text: 'Curses a foe: -25 accuracy for 2 rounds.' },
    flavor: 'The river keeps sending them.',
  },
];

export const DIFFICULTIES = {
  story: { label: 'Story', hpMul: 0.8, dmgAdd: -2, accAdd: -6, note: 'A gentler Host. Learn the causeway.' },
  standard: { label: 'Standard', hpMul: 1, dmgAdd: 0, accAdd: 0, note: 'The battle as the wardens remember it.' },
  hard: { label: 'Hard', hpMul: 1.2, dmgAdd: 2, accAdd: 5, note: 'The ash comes hungry. Bring your best lines.' },
};

export const STORY_LINES = [
  'Eight lanterns have gone dark along the drowned causeway.',
  'Tonight the Ashen Host comes for the ninth — and for the shrine it guards.',
  'Five wardens hold the bridge. Commander Varg leads the ash.',
  'Defeat Varg, or rout his Host, and the light survives the night.',
];
