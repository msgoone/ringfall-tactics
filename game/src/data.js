// RINGFALL static data: hero classes, enemy kinds, campaign maps, upgrades.
export const CLASSES = {
  lancer: { name: 'Lancer', hp: 20, move: 4, range: 1, dmg: 7, init: 8, tag: 'PUSH 2',
    blurb: 'Spear shoves the target 2 tiles. Shove it onto the falling ring.' },
  archer: { name: 'Archer', hp: 15, move: 4, range: 4, dmg: 6, init: 9, tag: 'RANGE 4',
    blurb: 'Long bow. High ground grants +1 range and +1 damage.' },
  warden: { name: 'Warden', hp: 24, move: 3, range: 2, dmg: 5, init: 5, tag: 'PULL + SHIELD',
    blurb: 'Chain drags the target 2 tiles closer and shields the Warden for 4.' },
  spark: { name: 'Spark', hp: 14, move: 4, range: 3, dmg: 6, init: 10, tag: 'CHAIN 3',
    blurb: 'Lightning arcs to every enemy beside the target for 3. +2 on the ring.' },
};
export const HERO_SQUAD = [
  { cls: 'lancer', name: 'Mara' }, { cls: 'archer', name: 'Ivo' },
  { cls: 'warden', name: 'Bram' }, { cls: 'spark', name: 'Sef' },
  { cls: 'lancer', name: 'Odile' },
];
export const ENEMIES = {
  brute:   { name: 'Brute',   hp: 14, move: 3, range: 1, dmg: 5, init: 4, tag: 'MAUL 5' },
  stinger: { name: 'Stinger', hp: 9, move: 4, range: 3, dmg: 3, init: 7, tag: 'SPIT 3 · R3' },
  husk:    { name: 'Husk',    hp: 8,  move: 4, range: 1, dmg: 3, init: 6, tag: 'BURSTS: PUSH' },
};
export const MAPS = [
  { name: 'First Ledger', size: 12, foes: ['brute','husk','stinger','husk','brute','stinger','husk','brute','stinger','husk'] },
  { name: 'Shrine Compression', size: 10, foes: ['stinger','brute','husk','husk','stinger','brute','husk','stinger','brute','husk','stinger','brute'] },
  { name: 'The Last Edge', size: 12, foes: ['brute','stinger','husk','brute','husk','stinger','brute','husk','stinger','brute','husk','stinger','husk','brute'] },
];
export const UPGRADES = [
  { id: 'push', name: 'Longer Shove', text: 'Lancers push 3 tiles instead of 2.' },
  { id: 'hp', name: 'Ledger Plate', text: 'Every hero gains +4 max HP and heals 4.' },
  { id: 'dmg', name: 'Ember Edges', text: 'Every hero deals +1 damage.' },
  { id: 'move', name: 'Sky Boots', text: 'Every hero gains +1 movement.' },
  { id: 'gold', name: 'Fall Tithe', text: 'Fall-kills pay 60 gold instead of 40.' },
  { id: 'shield', name: 'Ring Ward', text: 'Heroes start each map shielded for 5.' },
];
export const TERRAIN = {
  forest: { name: 'Forest', note: 'cover: -20% to be hit' },
  high: { name: 'High ground', note: '+1 dmg, Archer +1 rng' },
  cracked: { name: 'Cracked', note: 'falls one ring early' },
  shrine: { name: 'Shrine', note: 'heal 3 when you stop here' },
};
