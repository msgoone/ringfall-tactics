// RINGFALL — turn-based tactics on an arena that sheds a ring every 2 turns.
// Canvas renderer + full rules: move/attack previews, push/pull/chain,
// telegraphed enemy intents, terrain, campaign draft, ring clock, fall ledger.
import { CLASSES, HERO_SQUAD, ENEMIES, MAPS, UPGRADES, TERRAIN } from './data.js';
import { sfx, setMuted, isMuted } from './audio.js';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 1280, H = 720, TILE = 46, BX = 24, BY = 92;
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
let seed = Number(params.get('seed')) || 20261213;
function rng() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const key = (x, y) => x + ',' + y;
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const ringOf = (x, y) => Math.min(x, y, 11 - x, 11 - y);

let S = null;           // game state
let hover = null;       // {x,y} tile under mouse
let buttons = [];       // clickable rects rebuilt each frame
let floaters = [], particles = [];
let simming = false;
let best = {};
try { best = JSON.parse(localStorage.getItem('ringfall-best') || '{}'); } catch { best = {}; }

function terrainFor(mapIdx, size) {
  const t = new Map(); const off = (12 - size) / 2;
  const put = (kind, x, y) => t.set(key(x + off, y + off), kind);
  put('shrine', Math.floor(size / 2), Math.floor(size / 2));
  const spots = [];
  for (let y = 1; y < size - 1; y++) for (let x = 2; x < size - 2; x++) spots.push([x, y]);
  shuffle(spots);
  const kinds = ['forest','forest','forest','forest','high','high','high','cracked','cracked','cracked'];
  kinds.forEach((k, i) => { if (spots[i]) put(k, spots[i][0], spots[i][1]); });
  if (mapIdx === 2) { put('cracked', 5, 5); put('cracked', 6, 6); put('cracked', 5, 6); }
  return t;
}
function makeUnit(side, kind, name, x, y, id) {
  const base = side === 'hero' ? CLASSES[kind] : ENEMIES[kind];
  return { id, side, kind, name, x, y, hp: base.hp, maxHp: base.hp, move: base.move,
    range: base.range, dmg: base.dmg, init: base.init, shield: 0,
    moved: false, acted: false, alive: true };
}
function setup(mapIdx = 0, mode = 'campaign', keep = null) {
  const map = MAPS[mapIdx]; const size = map.size; const off = (12 - size) / 2;
  const up = keep?.upgrades || [];
  S = { mapIdx, mode, size, off, turn: 1, ring: off, gold: keep?.gold ?? 40,
    upgrades: up, terrain: terrainFor(mapIdx, size), units: [], sel: null,
    target: null, phase: 'player', over: null, draft: null, log: [],
    fallKills: keep?.fallKills || [], kills: 0, dealt: 0, taken: 0,
    totalFoes: map.foes.length, shake: 0, fallAnim: 0, msg: '' };
  const heroRows = [2, 4, 6, 8, 9];
  HERO_SQUAD.forEach((h, i) => {
    const u = makeUnit('hero', h.cls, h.name, off + 1, off + heroRows[i], 'h' + i);
    if (up.includes('hp')) { u.maxHp += 4; u.hp += 4; }
    if (up.includes('dmg')) u.dmg += 1;
    if (up.includes('move')) u.move += 1;
    if (up.includes('shield')) u.shield = 5;
    if (keep?.hp?.[i] != null) u.hp = Math.min(u.maxHp, keep.hp[i] + 6);
    S.units.push(u);
  });
  const foeSpots = [];
  for (let y = 0; y < size; y++) for (let x = size - 4; x < size; x++) foeSpots.push([x + off, y + off]);
  shuffle(foeSpots);
  map.foes.forEach((kind, i) => {
    const [x, y] = foeSpots[i * 2] || foeSpots[i];
    S.units.push(makeUnit('enemy', kind, ENEMIES[kind].name + ' ' + (i + 1), x, y, 'e' + i));
  });
  S.sel = S.units[0].id;
  log(`Map ${mapIdx + 1}: ${map.name}. Ring falls every 2 turns.`);
}
const unit = id => S.units.find(u => u.id === id);
const heroes = () => S.units.filter(u => u.side === 'hero' && u.alive);
const foes = () => S.units.filter(u => u.side === 'enemy' && u.alive);
const at = (x, y) => S.units.find(u => u.alive && u.x === x && u.y === y);
const inBoard = (x, y) => x >= S.off && y >= S.off && x < 12 - S.off && y < 12 - S.off;
const tileAlive = (x, y) => inBoard(x, y) && ringOf(x, y) >= S.ring;
const isFalling = (x, y) => tileAlive(x, y) && ringOf(x, y) === S.ring;
const terr = (x, y) => S.terrain.get(key(x, y));
function tilesLeft() { let n = 0; for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) if (tileAlive(x, y)) n++; return n; }
function onRing() { return S.units.filter(u => u.alive && isFalling(u.x, u.y)); }
function log(s) { S.log.unshift(s); S.log = S.log.slice(0, 5); }
function floater(x, y, text, color = '#fff3c4') { if (!simming) floaters.push({ x, y, text, color, t: 0 }); }
function burst(x, y, color, n = 14) {
  if (simming) return;
  for (let i = 0; i < n; i++) particles.push({ x: BX + x * TILE + 23, y: BY + y * TILE + 23,
    vx: (rng() - 0.5) * 5, vy: -rng() * 4 - 1, t: 0, color });
}
function reachable(u) {
  const seen = new Map([[key(u.x, u.y), 0]]); const q = [[u.x, u.y, 0]];
  while (q.length) {
    const [x, y, d] = q.shift(); if (d >= u.move) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy;
      if (!tileAlive(nx, ny) || seen.has(key(nx, ny))) continue;
      const occ = at(nx, ny); if (occ && occ.id !== u.id) continue;
      seen.set(key(nx, ny), d + 1); q.push([nx, ny, d + 1]);
    }
  }
  seen.delete(key(u.x, u.y)); return seen;
}
function effRange(u) { return u.range + (u.kind === 'archer' && terr(u.x, u.y) === 'high' ? 1 : 0); }
function preview(atk, def) {
  let dmg = atk.dmg + (terr(atk.x, atk.y) === 'high' ? 1 : 0);
  if (atk.kind === 'spark' && isFalling(def.x, def.y)) dmg += 2;
  let hit = 90;
  if (terr(def.x, def.y) === 'forest') hit -= 20;
  if (terr(atk.x, atk.y) === 'high') hit += 5;
  hit = Math.max(50, Math.min(98, hit));
  const push = atk.kind === 'lancer' ? (S.upgrades.includes('push') ? 3 : 2) : 0;
  const pull = atk.kind === 'warden' ? 2 : 0;
  return { dmg, hit, kill: dmg >= def.hp + def.shield, push, pull,
    chain: atk.kind === 'spark' ? foes().filter(f => f.id !== def.id && dist(f, def) === 1).length : 0,
    cover: terr(def.x, def.y) === 'forest', high: terr(atk.x, atk.y) === 'high' };
}
function hurt(u, dmg, why = '') {
  let left = dmg;
  if (u.shield > 0) { const s = Math.min(u.shield, left); u.shield -= s; left -= s; }
  u.hp -= left;
  if (u.side === 'hero') S.taken += left; else S.dealt += left;
  floater(u.x, u.y, `-${dmg}${why ? ' ' + why : ''}`, u.side === 'hero' ? '#ffb3c8' : '#ffe27a');
  burst(u.x, u.y, u.side === 'hero' ? '#2dd4bf' : '#f472b6', 10);
  if (u.hp <= 0 && u.alive) kill(u, why === 'FELL' ? 'fall' : 'weapon');
}
function kill(u, how) {
  u.alive = false; u.hp = 0;
  burst(u.x, u.y, how === 'fall' ? '#fbbf24' : '#ffffff', 22);
  if (u.side === 'enemy') {
    S.kills++;
    if (how === 'fall') {
      const pay = S.upgrades.includes('gold') ? 60 : 40;
      S.gold += pay; S.fallKills.push(u.name);
      floater(u.x, u.y - 0.6, `+${pay} GOLD — ${u.name.toUpperCase()} FELL`, '#fbbf24');
      log(`Fall-kill: ${u.name} (+${pay} gold). Ledger: ${S.fallKills.length}.`);
    } else { S.gold += 10; log(`${u.name} defeated (+10 gold).`); }
    if (u.kind === 'husk') {
      log('Husk bursts — neighbours shoved!');
      for (const v of S.units.filter(v => v.alive && dist(v, u) === 1)) shove(v, Math.sign(v.x - u.x), Math.sign(v.y - u.y), 1);
    }
  } else log(`${u.name} has fallen.`);
  if (!simming) sfx.kill();
  checkEnd();
}
function shove(u, dx, dy, steps) {
  for (let i = 0; i < steps && u.alive; i++) {
    const nx = u.x + dx, ny = u.y + dy;
    if (!inBoard(nx, ny) || ringOf(nx, ny) < S.ring) { hurt(u, 999, 'FELL'); return; }
    if (at(nx, ny)) { hurt(u, 2, 'SLAM'); return; }
    u.x = nx; u.y = ny;
    if (isFalling(nx, ny)) floater(nx, ny, 'ON THE FALLING RING!', '#fca5a5');
  }
}
function attack(atk, def) {
  const p = preview(atk, def);
  atk.acted = true;
  if (!simming) ({ lancer: sfx.lance, archer: sfx.bow, spark: sfx.chain, warden: sfx.pull }[atk.kind] || sfx.lance)();
  if (rng() * 100 >= p.hit) {
    floater(def.x, def.y, p.cover ? 'MISS — COVER -20%' : 'MISS — DODGED', '#cbd5e1');
    log(`${atk.name} missed ${def.name}${p.cover ? ' (forest cover -20%)' : ' (dodged)'}.`);
    if (!simming) sfx.miss(); return;
  }
  hurt(def, p.dmg);
  if (def.alive && p.push) shove(def, Math.sign(def.x - atk.x) || 1, Math.sign(def.y - atk.y), p.push);
  if (def.alive && p.pull) { shove(def, Math.sign(atk.x - def.x), Math.sign(atk.y - def.y), p.pull); atk.shield += 4; floater(atk.x, atk.y, 'SHIELD +4', '#93c5fd'); }
  if (atk.kind === 'spark') for (const f of foes().filter(f => f.id !== def.id && dist(f, def) === 1)) hurt(f, 3, 'CHAIN');
  checkEnd();
}
function moveHero(u, x, y) {
  u.x = x; u.y = y; u.moved = true;
  if (!simming) sfx.move();
  if (terr(x, y) === 'shrine' && u.hp < u.maxHp) { u.hp = Math.min(u.maxHp, u.hp + 3); floater(x, y, 'SHRINE +3 HP', '#86efac'); if (!simming) sfx.heal(); }
  if (isFalling(x, y)) floater(x, y, 'RING FALLS SOON!', '#fca5a5');
}
function enemyIntent(e) {
  const hs = heroes(); if (!hs.length) return null;
  const t = hs.slice().sort((a, b) => dist(e, a) - dist(e, b))[0];
  return { target: t, dmg: e.dmg, inRange: dist(e, t) <= e.range };
}
function enemyPhase() {
  for (const e of foes().slice().sort((a, b) => b.init - a.init)) {
    if (!e.alive || S.over) continue;
    let intent = enemyIntent(e); if (!intent) break;
    if (!intent.inRange) {
      const reach = reachable(e);
      let bestTile = null, bestScore = 1e9;
      for (const k of reach.keys()) {
        const [x, y] = k.split(',').map(Number);
        let score = dist({ x, y }, intent.target) * 10;
        if (isFalling(x, y)) score += 25;               // enemies flee the ring too
        if (terr(x, y) === 'forest') score -= 3;
        if (score < bestScore) { bestScore = score; bestTile = { x, y }; }
      }
      if (bestTile) { e.x = bestTile.x; e.y = bestTile.y; }
      intent = enemyIntent(e);
    }
    if (intent && intent.inRange && intent.target.alive) {
      const p = preview(e, intent.target);
      if (rng() * 100 < p.hit) hurt(intent.target, p.dmg);
      else floater(intent.target.x, intent.target.y, p.cover ? 'MISS — COVER -20%' : 'MISS — DODGED', '#cbd5e1');
    }
  }
}
function ringFall() {
  const doomed = onRing();
  if (!simming) { sfx.crack(); setTimeout(() => sfx.fall(), 180); }
  S.shake = 10; S.fallAnim = 1;
  log(`Ring ${S.ring + 1} falls! ${doomed.length} unit(s) on it.`);
  for (const u of doomed.slice()) if (u.alive) hurt(u, 999, 'FELL');
  // cracked tiles in the next ring fall one ring early
  for (const u of S.units.filter(u => u.alive && ringOf(u.x, u.y) === S.ring + 1 && terr(u.x, u.y) === 'cracked')) hurt(u, 999, 'FELL');
  S.ring++;
  checkEnd();
}
function endTurn() {
  if (S.over || S.draft) return;
  enemyPhase();
  if (S.over) return;
  if (S.turn % 2 === 0) ringFall(); else if (!simming) sfx.crack();
  S.turn++;
  for (const u of S.units) { u.moved = false; u.acted = false; }
  S.target = null;
  const next = heroes().find(h => !h.acted); if (next) S.sel = next.id;
  checkEnd();
}
function rank() {
  const alive = heroes().length;
  if (S.turn <= 8 && alive >= 4) return 'S';
  if (S.turn <= 11 && alive >= 3) return 'A';
  if (alive >= 2) return 'B';
  return 'C';
}
function checkEnd() {
  if (S.over || S.draft) return;
  if (!heroes().length) { S.over = { win: false, why: 'All 5 heroes fell.' }; if (!simming) sfx.lose(); return; }
  if (!foes().length) {
    const r = rank();
    best[S.mapIdx] = best[S.mapIdx] && best[S.mapIdx] < r ? best[S.mapIdx] : r;
    try { localStorage.setItem('ringfall-best', JSON.stringify(best)); } catch {}
    if (S.mapIdx >= 2 || S.mode !== 'campaign') { S.over = { win: true, why: `Map cleared in ${S.turn} turns. Rank ${r}.` }; if (!simming) sfx.win(); }
    else { S.draft = shuffle(UPGRADES.filter(u => !S.upgrades.includes(u.id)).slice()).slice(0, 3); if (!simming) sfx.win(); }
    return;
  }
  if (tilesLeft() <= 16) { S.over = { win: false, why: 'The ring closed to 4x4 with enemies alive.' }; if (!simming) sfx.lose(); }
}

// ---------- rendering: Skyfall Ledger ----------
const INK = '#2b2118', CREAM = '#f7ead2', TEAL = '#14b8a6', MAG = '#e84393';
function rr(x, y, w, h, r = 8) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function panel(x, y, w, h, fill = CREAM) {
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
  rr(x, y, w, h, 10); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
  rr(x, y, w, h, 10); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
}
function text(s, x, y, size = 15, color = INK, bold = true, align = 'left') {
  ctx.font = `${bold ? '800' : '600'} ${size}px system-ui, sans-serif`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
}
function pill(x, y, s, fill, color = '#fff') {
  ctx.font = '800 14px system-ui, sans-serif';
  const w = ctx.measureText(s).width + 18;
  rr(x, y, w, 26, 13); ctx.fillStyle = fill; ctx.fill();
  text(s, x + w / 2, y + 14, 14, color, true, 'center');
  return x + w + 7;
}
function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#241b52'); g.addColorStop(0.6, '#171233'); g.addColorStop(1, '#0d0a24');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  seed = 777;
  for (let i = 0; i < 130; i++) { ctx.fillStyle = `rgba(255,240,200,${0.25 + rng() * 0.6})`; ctx.fillRect(rng() * W, rng() * H, 2, 2); }
  seed = S.seedKeep;
}
function tileXY(x, y) { return [BX + x * TILE, BY + y * TILE]; }
function drawBoard() {
  const sel = unit(S.sel);
  const reach = sel && sel.side === 'hero' && !sel.moved && !S.over && !S.draft ? reachable(sel) : new Map();
  // island shadow
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 22;
  ctx.fillStyle = '#3a2c1c'; ctx.fillRect(BX, BY, 12 * TILE, 12 * TILE); ctx.restore();
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
    const [px, py] = tileXY(x, y);
    if (!tileAlive(x, y)) {
      if (inBoard(x, y) || ringOf(x, y) >= S.off) {
        ctx.fillStyle = 'rgba(20,14,48,.55)'; ctx.fillRect(px + 3, py + 3, TILE - 6, TILE - 6);
        ctx.strokeStyle = 'rgba(150,130,220,.25)'; ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
      }
      continue;
    }
    const falling = isFalling(x, y);
    const drop = falling && S.fallAnim > 0 ? (1 - S.fallAnim) * 8 : 0;
    ctx.fillStyle = falling ? '#8c3b2e' : ((x + y) % 2 ? '#e8cf9f' : '#dfc28c');
    ctx.fillRect(px + 1, py + 1 + drop, TILE - 2, TILE - 2);
    ctx.strokeStyle = falling ? '#ff5a36' : 'rgba(90,64,32,.55)'; ctx.lineWidth = falling ? 3 : 1;
    ctx.strokeRect(px + 1.5, py + 1.5 + drop, TILE - 3, TILE - 3);
    if (falling) { // ember cracks
      ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(px + 6, py + 38 + drop); ctx.lineTo(px + 18, py + 24 + drop); ctx.lineTo(px + 28, py + 32 + drop); ctx.lineTo(px + 40, py + 12 + drop); ctx.stroke();
    }
    const t = terr(x, y);
    if (t === 'forest') { ctx.fillStyle = '#2e7d4f'; for (const [ox, oy] of [[14,28],[28,20],[20,34]]) { ctx.beginPath(); ctx.moveTo(px + ox, py + oy - 14); ctx.lineTo(px + ox - 8, py + oy + 4); ctx.lineTo(px + ox + 8, py + oy + 4); ctx.fill(); } }
    if (t === 'high') { ctx.fillStyle = '#b08954'; ctx.beginPath(); ctx.moveTo(px + 8, py + 38); ctx.lineTo(px + 23, py + 12); ctx.lineTo(px + 38, py + 38); ctx.fill(); text('▲', px + 23, py + 30, 13, '#fff7e0', true, 'center'); }
    if (t === 'cracked' && !falling) { ctx.strokeStyle = '#7c4a21'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px + 8, py + 10); ctx.lineTo(px + 20, py + 24); ctx.lineTo(px + 16, py + 38); ctx.moveTo(px + 20, py + 24); ctx.lineTo(px + 36, py + 30); ctx.stroke(); }
    if (t === 'shrine') { ctx.fillStyle = '#f5c542'; ctx.beginPath(); ctx.arc(px + 23, py + 23, 13, 0, 7); ctx.fill(); text('✚', px + 23, py + 24, 17, '#6b4e00', true, 'center'); }
    if (reach.has(key(x, y))) { ctx.fillStyle = 'rgba(37,99,235,.38)'; ctx.fillRect(px + 3, py + 3, TILE - 6, TILE - 6); }
    if (sel && sel.side === 'hero' && !sel.acted && dist(sel, { x, y }) <= effRange(sel) && at(x, y)?.side === 'enemy') {
      ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 3; ctx.strokeRect(px + 4, py + 4, TILE - 8, TILE - 8);
    }
    if (hover && hover.x === x && hover.y === y) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeRect(px + 2, py + 2, TILE - 4, TILE - 4); }
  }
  // intent arrows
  for (const e of foes()) {
    const it = enemyIntent(e); if (!it || !it.inRange) continue;
    const [x1, y1] = tileXY(e.x, e.y), [x2, y2] = tileXY(it.target.x, it.target.y);
    ctx.strokeStyle = 'rgba(220,38,38,.75)'; ctx.lineWidth = 3; ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(x1 + 23, y1 + 23); ctx.lineTo(x2 + 23, y2 + 23); ctx.stroke(); ctx.setLineDash([]);
  }
  // push preview arrow
  const selU = unit(S.sel), tgt = S.target ? unit(S.target) : null;
  if (selU && tgt && tgt.alive) {
    const p = preview(selU, tgt);
    const dx = p.pull ? Math.sign(selU.x - tgt.x) : Math.sign(tgt.x - selU.x) || 1;
    const dy = p.pull ? Math.sign(selU.y - tgt.y) : Math.sign(tgt.y - selU.y);
    const steps = p.push || p.pull;
    if (steps) {
      const [x1, y1] = tileXY(tgt.x, tgt.y);
      const ex = BX + (tgt.x + dx * steps) * TILE + 23, ey = BY + (tgt.y + dy * steps) * TILE + 23;
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x1 + 23, y1 + 23); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(ex, ey, 10, 0, 7); ctx.fill();
      text('FALL?', ex, ey - 20, 14, '#fbbf24', true, 'center');
    }
  }
  for (const u of S.units.filter(u => u.alive)) drawUnit(u);
}
function drawUnit(u) {
  const [px, py] = tileXY(u.x, u.y); const cx = px + 23, cy = py + 24;
  const hero = u.side === 'hero';
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 3;
  ctx.fillStyle = hero ? TEAL : MAG;
  ctx.strokeStyle = hero ? '#065f46' : '#831843'; ctx.lineWidth = 2.5;
  const k = u.kind;
  ctx.beginPath();
  if (k === 'lancer') { ctx.moveTo(cx, cy - 17); ctx.lineTo(cx + 13, cy + 13); ctx.lineTo(cx - 13, cy + 13); }
  else if (k === 'archer') { ctx.arc(cx, cy, 14, Math.PI * 0.6, Math.PI * 1.9); ctx.lineTo(cx, cy); }
  else if (k === 'warden') { ctx.rect(cx - 14, cy - 15, 28, 30); }
  else if (k === 'spark') { for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 8 : 17; ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); } }
  else if (k === 'brute') { ctx.rect(cx - 16, cy - 14, 32, 29); }
  else if (k === 'stinger') { ctx.moveTo(cx + 16, cy); ctx.lineTo(cx - 12, cy - 12); ctx.lineTo(cx - 6, cy); ctx.lineTo(cx - 12, cy + 12); }
  else { ctx.arc(cx, cy, 15, 0, 7); }
  ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  // face + class glyph
  ctx.fillStyle = '#fff8e7'; ctx.beginPath(); ctx.arc(cx, cy - 3, 7.5, 0, 7); ctx.fill();
  ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(cx - 2.6, cy - 4, 1.5, 0, 7); ctx.arc(cx + 2.6, cy - 4, 1.5, 0, 7); ctx.fill();
  const glyph = { lancer: '♞', archer: '➶', warden: '⛨', spark: 'ϟ', brute: '♜', stinger: '♝', husk: '☠' }[k];
  text(glyph, cx, cy + 11, 14, '#ffffff', true, 'center');
  if (k === 'lancer') { ctx.strokeStyle = '#fef3c7'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx + 8, cy + 12); ctx.lineTo(cx + 20, cy - 16); ctx.stroke(); }
  if (u.id === S.sel) { ctx.strokeStyle = '#facc15'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx, cy, 21, 0, 7); ctx.stroke(); }
  if (u.id === S.target) { ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx, cy, 21, 0, 7); ctx.stroke(); }
  if (hero && u.acted && u.moved) { ctx.fillStyle = 'rgba(20,16,40,.45)'; ctx.beginPath(); ctx.arc(cx, cy, 18, 0, 7); ctx.fill(); text('✓', cx, cy, 18, '#fff', true, 'center'); }
  // hp bar
  ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(px + 4, py + 2, 38, 7);
  ctx.fillStyle = u.hp / u.maxHp > 0.35 ? '#4ade80' : '#f87171';
  ctx.fillRect(px + 5, py + 3, 36 * Math.max(0, u.hp / u.maxHp), 5);
  if (u.shield > 0) text('⛨' + u.shield, px + 40, py + 12, 11, '#93c5fd', true, 'right');
  if (!hero) { // intent badge
    const it = enemyIntent(u);
    ctx.fillStyle = it?.inRange ? '#dc2626' : '#7f1d1d';
    rr(px + 24, py + 30, 20, 15, 4); ctx.fill();
    text(String(u.dmg), px + 34, py + 38, 12, '#fff', true, 'center');
  }
  if (isFalling(u.x, u.y)) text('⚠', px + 9, py + 38, 15, '#fbbf24', true, 'center');
}
function drawHUD() {
  // top countline
  panel(16, 10, 1248, 44, '#1e1748');
  text('RINGFALL', 32, 33, 26, '#fbbf24');
  let x = 196;
  const fallsIn = S.turn % 2 === 0 ? 0 : 1;
  x = pill(x, 19, `MAP ${S.mapIdx + 1}/3 ${MAPS[S.mapIdx].name}`, '#3730a3');
  x = pill(x, 19, `TURN ${S.turn}`, '#3730a3');
  x = pill(x, 19, fallsIn === 0 ? 'RING FALLS THIS TURN!' : 'RING FALLS IN 1 TURN', '#b91c1c');
  x = pill(x, 19, `HEROES ${heroes().length}/5`, '#0f766e');
  x = pill(x, 19, `ENEMIES ${foes().length}/${S.totalFoes}`, '#9d174d');
  x = pill(x, 19, `TILES ${tilesLeft()}/${S.size * S.size}`, '#57534e');
  x = pill(x, 19, `GOLD ${S.gold}`, '#a16207');
  pill(x, 19, `⚠ ON RING ${onRing().length}`, onRing().length ? '#dc2626' : '#44403c');
  // twist banner over board
  rr(BX, 60, 12 * TILE, 27, 7); ctx.fillStyle = '#7c2d12'; ctx.fill();
  text('ARENA SHEDS A RING EVERY 2 TURNS — PUSH THEM OFF!', BX + 276, 74, 16, '#ffedd5', true, 'center');
  // right column
  const RX = 596, RW = 660;
  panel(RX, 60, RW, 66);
  text('TURN ORDER', RX + 14, 76, 14, '#92400e');
  const order = S.units.filter(u => u.alive).slice().sort((a, b) => b.init - a.init).slice(0, 12);
  order.forEach((u, i) => {
    const cx = RX + 18 + i * 53;
    ctx.fillStyle = u.side === 'hero' ? TEAL : MAG; rr(cx, 88, 46, 30, 7); ctx.fill();
    if (u.id === S.sel) { ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3; rr(cx, 88, 46, 30, 7); ctx.stroke(); }
    text(u.name.slice(0, 5), cx + 23, 98, 11.5, '#fff', true, 'center');
    text(`${u.hp} HP`, cx + 23, 111, 11, '#fff', true, 'center');
  });
  // selected hero card
  const sel = unit(S.sel);
  panel(RX, 134, 324, 150);
  if (sel) {
    const c = CLASSES[sel.kind];
    text(`${sel.name} — ${c.name}`, RX + 14, 152, 20);
    pill(RX + 14, 166, c.tag, '#0f766e');
    text(`HP ${sel.hp}/${sel.maxHp}${sel.shield ? '  ⛨' + sel.shield : ''} · MOVE ${sel.move} · DMG ${sel.dmg} · RNG ${effRange(sel)}`, RX + 14, 208, 14.5);
    wrap(c.blurb, RX + 14, 230, 296, 14, '#57493a');
    text(sel.moved ? 'Moved ✓' : 'Click a blue tile to move', RX + 14, 266, 14, sel.moved ? '#15803d' : '#1d4ed8');
  }
  // preview / intent card
  panel(RX + 336, 134, 324, 150, '#fff7e6');
  const tgt = S.target ? unit(S.target) : null;
  text('DAMAGE PREVIEW', RX + 350, 152, 15, '#92400e');
  if (sel && tgt && tgt.alive) {
    const p = preview(sel, tgt);
    text(`${sel.name} → ${tgt.name}`, RX + 350, 176, 18);
    text(`Damage ${p.dmg} · Hit ${p.hit}%${p.cover ? ' (forest cover -20%)' : ''}${p.high ? ' (high ground)' : ''}`, RX + 350, 200, 14.5);
    text(p.kill ? '☠ KILL — confirmed' : `Target HP ${tgt.hp} → ${Math.max(0, tgt.hp - p.dmg)}`, RX + 350, 222, 15, p.kill ? '#b91c1c' : INK);
    text(p.push ? `Push ${p.push} tiles — onto the falling ring?` : p.pull ? 'Pull 2 tiles + shield 4' : p.chain ? `Chain hits ${p.chain} more for 3` : 'Clean shot, no shove', RX + 350, 244, 14.5, '#7c2d12');
    button(RX + 350, 256, 150, 24, '⚔ ATTACK', '#b91c1c', () => { attack(sel, tgt); S.target = null; autoSelect(); });
    text('or click target again', RX + 510, 268, 12.5, '#78716c', false);
  } else {
    text('Click an enemy in red range.', RX + 350, 180, 15, '#57493a', false);
    text('Preview shows damage, hit %,', RX + 350, 202, 14, '#57493a', false);
    text('kill, push/pull/chain — before', RX + 350, 222, 14, '#57493a', false);
    text('you commit. Misses say why.', RX + 350, 242, 14, '#57493a', false);
  }
  // ledger + log
  panel(RX, 292, 324, 196);
  text('FALL-KILL LEDGER', RX + 14, 310, 15, '#92400e');
  text(`Fall-kills ${S.fallKills.length} · Kills ${S.kills} · Dealt ${S.dealt} · Taken ${S.taken}`, RX + 14, 334, 14);
  if (S.fallKills.length) wrap(S.fallKills.map(n => '☠ ' + n).join('   '), RX + 14, 358, 296, 13.5, '#7c2d12');
  else text('Nobody has fallen… yet. Push!', RX + 14, 358, 14, '#78716c', false);
  text('BATTLE LOG', RX + 14, 402, 14, '#92400e');
  S.log.slice(0, 4).forEach((l, i) => text('· ' + l.slice(0, 42), RX + 14, 424 + i * 17, 12.5, '#57493a', false));
  // terrain legend
  panel(RX + 336, 292, 324, 196);
  text('TERRAIN CHANGES THE PLAN', RX + 350, 310, 15, '#92400e');
  Object.entries(TERRAIN).forEach(([k, v], i) => {
    const y = 338 + i * 34;
    ctx.fillStyle = { forest: '#2e7d4f', high: '#b08954', cracked: '#8c3b2e', shrine: '#f5c542' }[k];
    rr(RX + 350, y - 11, 22, 22, 4); ctx.fill();
    text(`${v.name}: ${v.note}`, RX + 382, y, 13.5);
  });
  text(`Best rank map ${S.mapIdx + 1}: ${best[S.mapIdx] || '—'} · Upgrades: ${S.upgrades.length}`, RX + 350, 476, 13.5, '#57493a');
  // modes + end turn
  panel(RX, 496, RW, 76);
  const modes = [['campaign', 'CAMPAIGN ×3'], ['daily', 'DAILY SEED'], ['skirmish', 'SKIRMISH']];
  modes.forEach(([m, label], i) => button(RX + 14 + i * 158, 510, 148, 40, label, S.mode === m ? '#3730a3' : '#78716c',
    () => { seed = m === 'daily' ? 20261214 : (Date.now() % 100000); S.seedKeep = seed; setup(m === 'campaign' ? 0 : Math.floor(rng() * 3), m); }));
  button(RX + 492, 510, 154, 40, 'END TURN ⏎', '#b91c1c', () => endTurn());
  text('Tab cycle hero · Space end turn · M mute · R restart map', RX + 14, 560, 12, '#78716c', false);
  // under board strip
  panel(BX, 652, 12 * TILE, 56, '#1e1748');
  text(`Heroes teal · Enemies magenta (red badge = intent damage) · ⚠ = on falling ring`, BX + 14, 672, 14, '#e7e5e4');
  text(`Seed ${S.seedKeep} · ${S.mode} · ring ${S.ring + 1} is falling · sudden death at 4x4`, BX + 14, 694, 13, '#a5b4fc', false);
}
function wrap(s, x, y, w, size, color) {
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  const words = s.split(' '); let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > w) { text(line, x, yy, size, color, false); line = ''; yy += size + 5; }
    line += word + ' ';
  }
  if (line) text(line, x, yy, size, color, false);
  return yy;
}
function button(x, y, w, h, label, fill, fn) {
  rr(x, y, w, h, 9); ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, h > 32 ? 16 : 14, '#fff', true, 'center');
  buttons.push({ x, y, w, h, fn });
}
function drawOverlay() {
  if (S.draft) {
    ctx.fillStyle = 'rgba(13,10,36,.72)'; ctx.fillRect(0, 0, W, H);
    panel(190, 130, 900, 430);
    text(`MAP ${S.mapIdx + 1} CLEARED — RANK ${rank()}`, 640, 176, 34, INK, true, 'center');
    text(`Campaign progress ${S.mapIdx + 1}/3 · Squad HP ${heroes().map(h => h.name + ' ' + h.hp).join(' · ')} · Gold ${S.gold}`, 640, 214, 16, '#57493a', false, 'center');
    text('CHOOSE 1 UPGRADE FOR THE NEXT MAP', 640, 250, 18, '#92400e', true, 'center');
    S.draft.forEach((u, i) => {
      const x = 230 + i * 290;
      panel(x, 282, 262, 190, '#fff7e6');
      text(u.name, x + 131, 322, 21, INK, true, 'center');
      wrap(u.text, x + 24, 362, 214, 15, '#57493a');
      button(x + 46, 420, 170, 38, 'TAKE IT', '#0f766e', () => {
        const keep = { upgrades: [...S.upgrades, u.id], gold: S.gold, fallKills: S.fallKills, hp: S.units.filter(v => v.side === 'hero').map(v => v.hp) };
        setup(S.mapIdx + 1, 'campaign', keep);
      });
    });
  }
  if (S.over) {
    ctx.fillStyle = 'rgba(13,10,36,.72)'; ctx.fillRect(0, 0, W, H);
    panel(290, 170, 700, 360);
    text(S.over.win ? `🏆 VICTORY — RANK ${rank()}` : '☠ THE RING WINS', 640, 232, 38, S.over.win ? '#15803d' : '#b91c1c', true, 'center');
    text(S.over.why, 640, 282, 18, INK, false, 'center');
    text(`Turns ${S.turn} · Fall-kills ${S.fallKills.length} (${S.fallKills.join(', ') || 'none'})`, 640, 322, 16, '#57493a', false, 'center');
    text(`Heroes standing ${heroes().length}/5 · Gold ${S.gold} · Damage dealt ${S.dealt} / taken ${S.taken}`, 640, 350, 16, '#57493a', false, 'center');
    button(430, 400, 190, 48, '↻ RETRY MAP', '#3730a3', () => setup(S.mapIdx, S.mode));
    button(660, 400, 190, 48, 'NEW CAMPAIGN', '#0f766e', () => setup(0, 'campaign'));
  }
}
function draw() {
  buttons = [];
  ctx.save();
  if (S.shake > 0) { ctx.translate((rng() - 0.5) * S.shake, (rng() - 0.5) * S.shake); S.shake *= 0.85; if (S.shake < 0.4) S.shake = 0; }
  drawBackground(); drawBoard(); drawHUD();
  for (const p of particles) { ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, 4, 4); }
  for (const f of floaters) {
    const [px, py] = tileXY(f.x, f.y);
    ctx.font = '900 17px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.75)';
    ctx.strokeText(f.text, px + 23, py - 6 - f.t * 34);
    ctx.fillStyle = f.color; ctx.fillText(f.text, px + 23, py - 6 - f.t * 34);
  }
  ctx.restore();
  drawOverlay();
}
function tick() {
  for (const f of floaters) f.t += 0.016;
  floaters = floaters.filter(f => f.t < 1.6);
  for (const p of particles) { p.x += p.vx; p.y += p.vy; p.vy += 0.22; p.t += 0.016; }
  particles = particles.filter(p => p.t < 0.9);
  if (S.fallAnim > 0) S.fallAnim = Math.max(0, S.fallAnim - 0.02);
  draw();
  requestAnimationFrame(tick);
}
function autoSelect() {
  const next = heroes().find(h => !h.acted) || heroes().find(h => !h.moved);
  if (next) S.sel = next.id;
}
function canvasPos(ev) {
  const r = cv.getBoundingClientRect();
  return [(ev.clientX - r.left) * W / r.width, (ev.clientY - r.top) * H / r.height];
}
cv.addEventListener('mousemove', ev => {
  const [mx, my] = canvasPos(ev);
  const x = Math.floor((mx - BX) / TILE), y = Math.floor((my - BY) / TILE);
  hover = x >= 0 && x < 12 && y >= 0 && y < 12 ? { x, y } : null;
});
cv.addEventListener('click', ev => {
  const [mx, my] = canvasPos(ev);
  for (const b of buttons.slice().reverse()) if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) { b.fn(); return; }
  if (S.over || S.draft) return;
  const x = Math.floor((mx - BX) / TILE), y = Math.floor((my - BY) / TILE);
  if (x < 0 || x > 11 || y < 0 || y > 11) return;
  const clicked = at(x, y); const sel = unit(S.sel);
  if (clicked?.side === 'hero') { S.sel = clicked.id; S.target = null; sfx.select(); return; }
  if (!sel || sel.side !== 'hero') return;
  if (clicked?.side === 'enemy' && !sel.acted && dist(sel, clicked) <= effRange(sel)) {
    if (S.target === clicked.id) { attack(sel, clicked); S.target = null; autoSelect(); }
    else { S.target = clicked.id; sfx.select(); }
    return;
  }
  if (!sel.moved && reachable(sel).has(key(x, y))) moveHero(sel, x, y);
});
window.addEventListener('keydown', ev => {
  if (ev.key === ' ') { ev.preventDefault(); endTurn(); }
  else if (ev.key === 'Tab') {
    ev.preventDefault();
    const hs = heroes(); const i = hs.findIndex(h => h.id === S.sel);
    if (hs.length) { S.sel = hs[(i + 1) % hs.length].id; S.target = null; sfx.select(); }
  }
  else if (ev.key.toLowerCase() === 'm') setMuted(!isMuted());
  else if (ev.key.toLowerCase() === 'r') setup(S.mapIdx, S.mode);
});
function resize() {
  const scale = Math.min(innerWidth / W, innerHeight / H);
  cv.width = W; cv.height = H;
  cv.style.width = W * scale + 'px'; cv.style.height = H * scale + 'px';
  cv.style.left = (innerWidth - W * scale) / 2 + 'px';
  cv.style.top = (innerHeight - H * scale) / 2 + 'px';
  cv.style.position = 'fixed';
}
window.addEventListener('resize', resize);

// ---------- staged screenshot states (real gameplay beats) ----------
function stage(shot) {
  if (shot === 'hero' || shot === 'preview' || shot === 'fall') {
    setup(1, 'campaign', { gold: 125, upgrades: ['push'] });
    S.turn = shot === 'fall' ? 8 : 7; S.ring = 1; S.kills = 6;
    S.fallKills = ['Husk 3', 'Stinger 5']; S.dealt = 84; S.taken = 31;
    const hs = S.units.filter(u => u.side === 'hero');
    const pos = [[3,3],[2,6],[4,8],[3,9],[6,5]];
    hs.forEach((h, i) => { h.x = pos[i][0]; h.y = pos[i][1]; });
    hs[1].hp = 9; hs[3].hp = 8;
    const es = S.units.filter(u => u.side === 'enemy');
    es.forEach((e, i) => { if (i >= 6) e.alive = false; });
    const epos = [[7,5],[1,4],[10,3],[8,8],[10,9],[7,2]];
    es.slice(0, 6).forEach((e, i) => { e.x = epos[i][0]; e.y = epos[i][1]; });
    es[0].hp = 7; es[2].hp = 5; es[4].hp = 6;
    S.sel = hs[4].id; S.target = es[0].id; // Odile the Lancer previews a push
    S.log = ['Ring 2 falls next turn — 3 enemies on it!', 'Fall-kill: Stinger 5 (+40 gold).', 'Mara shoved Husk 3 onto the edge.'];
    if (shot === 'preview') { S.sel = hs[1].id; es[3].x = 5; es[3].y = 6; S.target = es[3].id; }
    if (shot === 'fall') {
      S.fallAnim = 0.55; S.shake = 0;
      floater(9, 2.4, '+40 GOLD — BRUTE FELL', '#fbbf24');
      floater(2, 4, 'FELL!', '#fca5a5');
      burst(10, 3, '#fbbf24', 26); burst(1, 4, '#f472b6', 20);
      S.log = ['Ring 2 falls! 3 unit(s) on it.', 'Fall-kill: Brute (+40 gold).', 'The arena is 8x8 now.'];
    }
  } else if (shot === 'draft') {
    setup(1, 'campaign', { gold: 210, upgrades: ['push'], fallKills: ['Husk 3', 'Stinger 5', 'Brute 9'] });
    S.turn = 9; S.kills = 12; S.dealt = 132; S.taken = 44;
    S.draft = [UPGRADES[1], UPGRADES[2], UPGRADES[4]];
    S.log = ['Map 2 cleared — rank S.', 'Fall-kills paid 120 gold.'];
  }
}
// ---------- fuzz: greedy heroes vs enemy AI, ring must end every map ----------
function simulate(n) {
  simming = true;
  let wins = 0, losses = 0, stuck = 0, fallK = 0, turns = 0;
  for (let i = 0; i < n; i++) {
    seed = 9000 + i * 131; const keep = seed;
    setup(i % 3, 'campaign'); S.seedKeep = keep;
    let guard = 0;
    while (!S.over && !S.draft && guard++ < 40) {
      for (const h of heroes()) {
        if (S.over || S.draft) break;
        const inRange = foes().filter(f => dist(h, f) <= effRange(h))
          .sort((a, b) => (isFalling(b.x, b.y) - isFalling(a.x, a.y)) || a.hp - b.hp)[0];
        if (inRange) { attack(h, inRange); h.moved = true; continue; }
        const reach = reachable(h); let bt = null, bs = 1e9;
        for (const k of reach.keys()) {
          const [x, y] = k.split(',').map(Number);
          const d = Math.min(...foes().map(f => dist({ x, y }, f)));
          const score = d * 10 + (isFalling(x, y) ? 30 : 0);
          if (score < bs) { bs = score; bt = { x, y }; }
        }
        if (bt) moveHero(h, bt.x, bt.y);
        const t2 = foes().filter(f => dist(h, f) <= effRange(h)).sort((a, b) => a.hp - b.hp)[0];
        if (t2 && !S.over && !S.draft) attack(h, t2);
      }
      if (!S.over && !S.draft) endTurn();
    }
    turns += S.turn; fallK += S.fallKills.length;
    if (S.draft || S.over?.win) wins++; else if (S.over) losses++; else stuck++;
  }
  simming = false;
  return { n, wins, losses, stuck, fallKills: fallK, avgTurns: (turns / n).toFixed(1) };
}
setup(0, 'campaign');
S.seedKeep = seed;
if (SHOT) { stage(SHOT); S.seedKeep = 20261213; }
resize();
if (params.get('sim')) {
  const r = simulate(Number(params.get('sim')));
  document.title = 'SIM ' + JSON.stringify(r);
  document.getElementById('status').textContent = JSON.stringify(r);
  setup(0, 'campaign'); S.seedKeep = seed;
}
tick();
