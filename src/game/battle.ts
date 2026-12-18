/* Battle engine. State-changing functions run inside update(). */
import {detectLastStand,spendStand} from './terrain';
import {pivots,rallies,scatters,tableEffect} from './tableMoves';
import {gearPulse,healed,markDefeat,tacticsDamage,totals} from './strategy';
import { fieldDamage, linked, pairs, shadowAura } from './tactics';
import {headliner} from './entrance';
import { byInit } from './initiative';
import { T, clampN, fmt, roll, rollDice, uid } from '../lib/util';
import { hunts, ITEM_BY_ID, ABILITY_RULES, CAST, LAYERS, STATUS, STATUS_MOVES, STATUS_SAVE, SURPRISE } from './data';
import { getEvos, getMove, getPokemonAny, prevoOf } from './dex';
import { G, addLog, canEdit, isDM, me, owns } from './store';
import type { AttackResult, Battle, Char, Enemy, Fighter, Move, OrderEntry, Shared, Status } from './types';
import {
  lootLine, armorFx, rankOf, AC, M, SAC, SHADOW_RUSH, abilityOf, XP_FINISH, addLoot, clampHP, critOn, customMove, diff, effectiveness, enemyXP, gameLvl, heldDmg, heldFx,
  addItemTo, takeOne, hpMaxOf, maxHP, nameOf, processLevelUps, prof, rolledEdge, score, rollChest, rollDrop, toTableMove, treeFx, typesOf, tryReviver, weaponHit,
} from './rules';

export const BT = () => G().game.battle;
export const bGet = (o: OrderEntry | undefined): Fighter | null => {
  if (!o) return null;
  return o.ref === 'pc' ? G().chars.find(c => c.id === o.id) || null : BT()?.enemies.find(e => e.id === o.id) || null;
};
export const isOut = (x: Fighter | null | undefined) => !x || x.hpCur <= 0 || !!(x.kind === 'enemy' && x.outReason);
export const sideOf = (o: OrderEntry): 'team' | 'enemy' => (o.ref === 'pc' ? 'team' : (bGet(o) as Enemy | null)?.side === 'npc' ? 'team' : 'enemy');
/** Heroes: their player or the DM. Everyone else: the DM, plus the player who called a friend in with a Friend Charm. */
export const controls = (o: OrderEntry) => {
  if (o.ref === 'pc') return canEdit(bGet(o) as Char);
  const own = (bGet(o) as Enemy | null)?.owner;
  return isDM() || (!!own && own.toLowerCase() === me()?.name.toLowerCase());
};
/** The fighter whose turn it is, if it is this player's own: their hero, or a friend they called in with a Friend Charm. */
export function myTurnChar(): Fighter | null {
  const b = BT();
  if (!b || b.result || b.phase === 'intro') return null;
  const cur = b.order[b.turn], x = bGet(cur);
  if (!x || isOut(x)) return null;
  const mine = x.kind === 'enemy' ? !!x.owner && x.owner.toLowerCase() === me()?.name.toLowerCase() : owns(x);
  return mine ? x : null;
}
export function blog(t: string) { const b = BT(); if (!b) return; b.log.unshift(t); if (b.log.length > 80) b.log.length = 80; }

export function buildEnemy(sp: string, level: number, shadow: boolean, side: 'enemy' | 'npc'): Enemy {
  const p = getPokemonAny(sp);
  if (side === 'npc') shadow = false;
  const e: Enemy = {
    id: uid(), kind: 'enemy', side, species: p.species, types: p.types, base: p.stats, level, bonus: {}, heart: 10, shadow,
    heartGauge: shadow ? 100 : 0, moves: [], hpMax: 1, hpCur: 1, name: '',
  };
  for (const m of p.levelMoves.filter(m => m.level <= gameLvl(level)).slice(-4)) {
    try { e.moves.push(toTableMove(getMove(m.name))); } catch { /* move missing from dex */ }
  }
  if (!e.moves.length) e.moves.push(customMove('tackle', 'normal', 'physical', '1d8', null));
  if (shadow) { e.moves.unshift(SHADOW_RUSH()); e.moves = e.moves.slice(0, 4); }
  e.hpMax = Math.max(1, Math.round(maxHP(e) * (shadow ? 1.25 : 1) * diff().hp));
  e.hpCur = e.hpMax;
  e.name = (shadow ? 'Shadow ' : '') + T(p.species);
  const same = G().game.bsetup.enemies.filter(x => x.species === e.species && x.shadow === shadow).length;
  if (same) e.name += ' ' + String.fromCharCode(65 + same);
  return e;
}

// surprise: 'normal' | 'ambush' (foes caught the team off guard) | 'jump' (the team got the jump on the foes)
function initRoll(x: Fighter, isTeam: boolean, surprise: string, pending = false) {
  const ab = abilityOf(x);
  const mod = M(x, 'spe') + (heldFx(x).init || 0) + (ab === 'limber' ? 2 : 0) + (ab === 'unburden' && !x.held ? 3 : 0) + (ab === 'heavy-metal' ? -2 : 0) + 2 * treeFx(x, 'init');
  const dis = (surprise === 'ambush' && isTeam && ab !== 'inner-focus') || (surprise === 'jump' && !isTeam);
  if (pending) return { init: 0, r1: 0, r2: dis ? 0 : null, mod };
  const r1 = roll(20), r2 = dis ? roll(20) : null, d = dis ? Math.min(r1, r2!) : r1;
  return { init: d + mod, r1, r2, mod };
}
export function rollSurprise(party: Fighter[], enemies: Enemy[]) {
  const team = party.length ? Math.max(...party.map(x => roll(20) + M(x, 'spd'))) : 0;
  const foes = enemies.length ? roll(20) + Math.max(...enemies.map(e => M(e, 'spe'))) : 0;
  const kind: Battle['surprise'] = team <= foes - 5 ? 'ambush' : team >= foes + 5 ? 'jump' : 'normal';
  return { kind, text: `Team awareness ${team} vs foes' stealth ${foes}.` };
}



/** The DM types the d20 a player rolled with their own dice. Works until the fight begins; the turn order re-sorts. */
export function setInitRoll(id: string, d20: number) {
  const b = BT(), o = b?.order.find(x => x.id === id), x = bGet(o);
  if (!b || b.entrance || b.paused || !o || !x || b.phase !== 'intro' || !isDM()) return;
  if (!Number.isInteger(d20) || d20 < 1 || d20 > 20) return;
  delete o.manual;
  o.r1 = d20;
  o.r2 = null;
  o.init = o.r1 + o.mod;
  delete o.wait;
  b.order.sort(byInit);
  blog(`${nameOf(x)} rolled initiative with real dice: ${o.r1}${fmt(o.mod)} = ${o.init}.`);
}

/** A player answers the initiative question for one of their Pokémon: the app's roll, or real dice. Independent of the player’s attack dice preference. */
export function chooseInit(id: string, own: boolean) {
  const b = BT(), o = b?.order.find(x => x.id === id), x = bGet(o) as Char | null;
  if (!b || b.entrance || b.paused || !o || !x || b.phase !== 'intro' || !o.wait || !controls(o)) return;
  if (own) {
    if (o.manual) return;
    o.manual = true;
    blog(`${nameOf(x)} will roll initiative with real dice.`);
    return;
  }
  if (G().rules.ownDice && !isDM()) return;
  delete o.manual;
  Object.assign(o, initRoll(x, true, b.surprise));
  delete o.wait;
  b.order.sort(byInit);
  blog(`${nameOf(x)} rolled initiative: ${o.r2 != null ? `${Math.min(o.r1, o.r2)} (lower of ${o.r1} and ${o.r2})` : o.r1}${fmt(o.mod)} = ${o.init}.`);
}
export function openInitiative(id:string){
  const b=BT();
  if(!isDM()||!b||b.id!==id||!b.entrance||b.paused||b.result||b.phase!=='intro')return;
  delete b.entrance;
  blog('The DM opened initiative.');
}

export function beginBattle() {
  const b = BT();
  if (!b || b.result || b.paused || b.entrance || b.phase !== 'intro' || !isDM()) return;
  if (b.order.some(o => o.wait)) return;
  b.phase = 'fight';
  blog('The battle begins!');
  if (isOut(bGet(b.order[b.turn]))) nextTurn();
}

export function startBattle(pcIds: string[], enemiesIn: Enemy[], room: Battle['room'], surprise: string, why?: string) {
  const s = G();
  if(!isDM())return;
  const pcs = pcIds.map(id => s.chars.find(x => x.id === id)).filter(Boolean) as Char[];
  const enemies: Enemy[] = JSON.parse(JSON.stringify(enemiesIn));
  const sp = (SURPRISE[surprise] ? surprise : 'normal') as Battle['surprise'];
  // Initiative is a fresh decision for each owned character in each encounter.
  const order: OrderEntry[] = [
    ...pcs.map(x => Object.assign({ ref: 'pc' as const, id: x.id }, initRoll(x, true, sp, !!x.player), x.player ? { wait: true } : {})),
    ...enemies.map(e => Object.assign({ ref: 'enemy' as const, id: e.id }, initRoll(e, e.side === 'npc', sp))),
  ].sort(byInit);
  s.chars.forEach(x => { x.megaOn = null; });
  const { bg, scene } = battleBackground(s, room);
  s.game.battle = { id: uid(), phase: 'intro', surprise: sp, why: why || '', round: 1, turn: 0, order, enemies, log: [], result: null, room: room || null, boost: {}, megaUsed: {}, flags: {}, bg, scene };
  const lead=headliner(enemies);
  if(lead)s.game.battle.entrance=lead.id;
  pcs.forEach(c=>totals(s.game.battle!,c));
  blog(`${SURPRISE[sp].n}${why ? ' ' + why : ''} Initiative: ` + order.map(o => `${nameOf(bGet(o)!)} ${o.wait ? '?' : o.init}`).join(', '));
  enemies.forEach(introduceOpponent);
  addLog('A battle started against ' + enemies.filter(e => e.side !== 'npc').map(e => e.name).join(', ') + '.');
  if (isOut(bGet(order[0]))) nextTurn();
  checkEnd();
}

/** Scene family and palette used to draw the battlefield. */
export function battleBackground(s: Shared, room: Battle['room']) {
  const dg = s.dungeon, layer = s.world.layer;
  if (room?.world || (dg.state === 'in' && dg.kind === 'wild')) return { bg: `overworld-${layer}`, scene: layer };
  if (dg.state === 'in') {
    const depth = (dg.kind==='labyrinth' ? dg.to : dg.layer) ?? layer;
    const scene = LAYERS[depth] ? depth : 0;
    if (dg.kind === 'labyrinth' || dg.kind === 'rift') return { bg: `${dg.kind}-${scene}`, scene };
    return { bg: 'dungeon', scene };
  }
  return { bg: 'battle', scene: layer };
}

export function checkEnd() {
  const b = BT();
  if (!b || b.result) return;
  const team = b.order.some(o => sideOf(o) === 'team' && !isOut(bGet(o)));
  const foes = b.order.some(o => sideOf(o) === 'enemy' && !isOut(bGet(o)));
  if (!foes) { b.result = 'win'; blog('All enemies are down. Victory!'); addLog('The team won a battle!'); onBattleWon(b); }
  else if (!team) { b.result = 'lose'; blog('Every team member has fainted.'); addLog('The team fainted in battle.'); }
  if (b.result) {
    giveCharms(b);
    G().chars.forEach(x => { x.status = null; if (x.megaOn != null) { x.megaOn = null; clampHP(x); } });
    // PP is per battle: every hero who fought gets it back.
    b.order.filter(o => o.ref === 'pc').forEach(o => bGet(o)?.moves.forEach(m => { if (m.ppMax != null) m.ppCur = m.ppMax; }));
  }
}

function onBattleWon(b: Battle) {
  const s = G();
  const team = b.order.filter(o => o.ref === 'pc').map(bGet).filter(Boolean) as Char[], up = team.filter(x => x.hpCur > 0), gains: Record<string, number> = {};
  const beaten = b.enemies.filter(e => e.side !== 'npc' && (e.outReason === 'Fainted' || /Purified|Fled/.test(e.outReason || '')));
  beaten.forEach(e => {
    const base = enemyXP(e);
    up.forEach(x => { gains[x.id] = (gains[x.id] || 0) + base * (e.killer === x.id ? XP_FINISH : 1); });
  });
  b.xp = team.map(x => {
    const g = x.hpCur > 0 ? Math.round(gains[x.id] || 0) : 0;
    if (g) x.xp = (x.xp || 0) + g;
    return { id: x.id, n: nameOf(x), g, fin: beaten.some(e => e.killer === x.id) && x.hpCur > 0 };
  });
  addLog('XP: ' + b.xp.map(z => (z.g ? `${z.n} +${z.g}${z.fin ? ' (finishing blow)' : ''}` : `${z.n} fainted, no XP`)).join(', ') + '.');
  team.forEach(x => { if (x.hpCur <= 0) { x.hpCur = 1; addLog(`${nameOf(x)} woke up after the battle with 1 HP.`); } });
  processLevelUps();
  const lines = [];
  for (const e of b.enemies.filter(e => e.side !== 'npc')) {
    const pur = /Purified/.test(e.outReason || '');
    if (e.outReason === 'Fainted' || pur) lines.push(...rollDrop(e, { purified: pur, boss: e.boss }));
  }
  for(const hunt of hunts){
    if(s.world.bounties?.includes(hunt.kind) || !beaten.some(e=>e.hunt===hunt.kind && (e.outReason==='Fainted'||/Purified/.test(e.outReason||''))))continue;
    const reward=ITEM_BY_ID[hunt.reward];
    lines.push(lootLine(reward,hunt.title,'Bounty reward'));
    (s.world.bounties??=[]).push(hunt.kind);
    (b.prizes??=[]).push(reward.n);
    addLog('Bounty complete · '+hunt.title+' earned '+reward.n+' for the team.');
  }
  if (b.room?.world) { const ev = s.world.area[b.room.world]; if (ev) ev.done = true; }
  const dg = s.dungeon;
  if (b.room && !b.room.world && dg.state === 'in' && dg.map && dg.floor === b.room.floor && b.room.pos && dg.map.cells[b.room.pos]) {
    dg.map.cells[b.room.pos].done = true;
    if (b.room.boss) {
      dg.cleared = true;
      lines.push(...rollChest((dg.lvl || 1) + 2, true, 'Boss treasure'));
      addLog(`The team defeated the boss of ${dg.name}! The dungeon is cleared.`);
    }
  }
  addLoot(lines);
}

export function continueSurge(id:string,first:string){
  const b=BT();
  if(!isDM()||!b||b.id!==id||b.result||b.paused||b.phase!=='fight'||b.surge?.ids[0]!==first)return;
  delete b.surge;
}

export function beginSurges(){
  const b=BT();
  if(!b||b.result||b.phase!=='fight'||b.paused)return;
  detectLastStand(b);
  for (const enemy of [...b.enemies]) {
    if ((!enemy.boss && !enemy.gatekeeper && enemy.role !== 'alpha' && enemy.hunt!=='alpha') || enemy.side==='npc' || isOut(enemy) ||
        enemy.hpCur*2>enemy.hpMax || b.enraged?.includes(enemy.id)) continue;
    (b.enraged ||= []).push(enemy.id);
    // Keep Shadow purification separate from this temporary combat effect.
    (b.surge??={ids:[],guards:[]}).ids.push(enemy.id);
    blog(nameOf(enemy)+' enters phase two! Shadow Surge adds 2 base damage. Team Burst breaks the aura.');
    if (b.enemies.filter(x=>x.side==='enemy'&&!isOut(x)).length<5 && enemy.boss && !enemy.minion) {
      const guard = buildEnemy(enemy.species, Math.max(1,Math.floor(enemy.level/2)),false,'enemy');
      guard.name = 'Guard ' + (b.enemies.length+1);
      guard.minion=true;
      guard.hpMax=guard.hpCur=Math.ceil(guard.hpMax/2);
      joinBattle(guard);
      b.surge.guards.push(guard.name);
    }
  }
}

export function nextTurn(depth = 0) {
  const b = BT();
  if (!b || b.result || b.phase!=='fight' || b.paused || (depth===0 && b.surge)) return;
  beginSurges();
  if (b.combo && b.order[b.turn]?.ref==='pc' && b.combo.actor!==b.order[b.turn]?.id) delete b.combo;
  delete b.ask;
  delete b.stunt;
  for (let i = 0; i < b.order.length; i++) {
    b.turn++;
    if (b.turn >= b.order.length) {
      b.turn = 0; b.round++; blog(`— Round ${b.round} —`);
      (b.fx || []).forEach(f => { f.rounds--; if (f.rounds <= 0) blog(`${f.name} fades.`); });
      if (b.fx) b.fx = b.fx.filter(f => f.rounds > 0);
    }
    if (!isOut(bGet(b.order[b.turn]))) break;
  }
  const x = bGet(b.order[b.turn]), f = heldFx(x);
  if (b.combo && (b.round-b.combo.round>1 || x?.id===b.combo.actor || isOut(bGet(b.order.find(o=>o.id===b.combo?.target))))) delete b.combo;
  if (x && b.flags?.[x.id]?.protect) b.flags[x.id].protect = false; // Protect lasts until its user's next turn
  if (x && b.flags?.[x.id]?.stunted) b.flags[x.id].stunted = false; // one stunt per turn
  if (x && b.flags?.[x.id]?.quickUsed) b.flags[x.id].quickUsed = false; // one bonus-action move per turn
  // Hyper Beam and the like: the user sits out its next turn.
  if (x && !isOut(x) && b.flags?.[x.id]?.recharge) {
    b.flags[x.id].recharge = false;
    blog(`${nameOf(x)} must recharge and loses this turn.`);
    if (depth < b.order.length * 2) nextTurn(depth + 1);
    return;
  }
  if (x && !isOut(x) && f.regen && x.hpCur < hpMaxOf(x)) {
    const gain=Math.min(f.regen,hpMaxOf(x)-x.hpCur);
    x.hpCur+=gain;
    gearPulse(b,x,'held','+'+gain+' HP');
    if(x.kind!=='enemy')totals(b,x).healing+=gain;
    blog(`${nameOf(x)} restored a little HP with its Leftovers.`);
  }
  const bd = x && b.bound?.[x.id];
  if (x && bd && !isOut(x)) {
    const d = roll(6);
    x.hpCur = Math.max(0, x.hpCur - d);
    bd.left--;
    blog(`${nameOf(x)} is hurt by ${T(bd.move)} (−${d} HP).${bd.left > 0 ? '' : ' It breaks free.'}`);
    if (bd.left <= 0) delete b.bound![x.id];
    if (x.hpCur <= 0) { knockout(x, null); checkEnd(); if (!b.result && depth < b.order.length * 2) nextTurn(depth + 1); return; }
  }
  // A status can cost this fighter its turn; move on, but never loop forever.
  if (x && !isOut(x) && statusTick(x)) { checkEnd(); if (depth < b.order.length * 2) nextTurn(depth + 1); }
}

/** Give a fighter a status (or clear it with null). Returns a message, or why it didn't stick. */
export function setStatus(x: Fighter, st: Status | null): string {
  if (!st) { x.status = null; return `${nameOf(x)} is no longer affected.`; }
  const t = typesOf(x).find(ty => STATUS[st].immune.includes(ty));
  if (t) return `${nameOf(x)} is ${T(t)} type, so it can't be ${STATUS[st].n.toLowerCase()}.`;
  x.status = st;
  return `${nameOf(x)} is ${STATUS[st].n.toLowerCase()}! ${STATUS[st].g} ${STATUS[st].d}`;
}

/** Start-of-turn status effects. Returns true if the fighter loses this turn. */
export function statusTick(x: Fighter): boolean {
  const st = x.status, n = nameOf(x), max = hpMaxOf(x);
  if (!st) return false;
  const hurt = (dmg: number, why: string) => { x.hpCur = Math.max(0, x.hpCur - dmg); blog(`${n} ${why} (−${dmg} HP).`); if (x.hpCur <= 0) knockout(x, null); return x.hpCur <= 0; };
  switch (st) {
    case 'burn': return hurt(Math.max(roll(4), Math.floor(max / 16)), 'is hurt by its burn');
    case 'poison': return hurt(Math.max(roll(6), Math.floor(max / 10)), 'is hurt by poison');
    case 'paralysis': if (roll(4) === 1) { blog(`${n} is paralyzed! It can't move.`); return true; } return false;
    case 'sleep': { const r = roll(20); if (r >= 11) { x.status = null; blog(`${n} woke up! (d20 ${r})`); return false; } blog(`${n} is fast asleep. (d20 ${r})`); return true; }
    case 'freeze': { const r = roll(20); if (r >= 16) { x.status = null; blog(`${n} thawed out! (d20 ${r})`); return false; } blog(`${n} is frozen solid. (d20 ${r})`); return true; }
    case 'confusion': {
      const r = roll(20);
      if (r >= 15) { x.status = null; blog(`${n} snapped out of its confusion! (d20 ${r})`); return false; }
      if (roll(3) === 1) { hurt(roll(6), 'hurt itself in its confusion'); return true; }
      return false;
    }
  }
  return false;
}

export function handleKO(target: Fighter, actor: Fighter | null) {
  if (target.hpCur > 0) return;
  if (target.kind === 'enemy') {
    if (actor && actor.kind !== 'enemy') target.killer = actor.id;
    if (target.shadow) {
      if (target.heartGauge <= 30) {
        target.outReason = '✨ Purified';
        // Its Friend Charm goes to whoever landed the final blow; if nobody did (a burn, say), to the hero who last reached out.
        const pc = actor && actor.kind !== 'enemy' ? actor : G().chars.find(c => c.id === target.purifier) || null;
        const was = target.name;
        target.purifier = pc?.id;
        target.name = was.replace(/^Shadow /, '');
        blog(`${was}'s heart opens! The shadow lifts, and it is ${target.name} again.${pc ? ` When the battle ends, it leaves ${nameOf(pc)} a Friend Charm.` : ''}`);
        addLog(`${was} was purified${pc ? ' by ' + nameOf(pc) : ''}.`);
        // Everyone sees it, full screen: purifying is the big moment of a Shadow fight.
        G().world.announce = { id: uid(), title: `✨ ${target.name.toUpperCase()} WAS PURIFIED`, tone: 'gold',
          sub: `The shadow is gone and ${target.name} is itself again.${pc ? ` When this battle ends, ${nameOf(pc)} gets a ${T(target.species)} Charm to call it into a later fight.` : ''}` };
      } else {
        target.outReason = 'Fled (heart still closed)';
        blog(`${target.name} breaks away and flees into the dungeon. It will return stronger.`);
      }
    } else { target.outReason = 'Fainted'; blog(`${target.name} fainted.`); }
  } else blog(`${nameOf(target)} fainted!`);
}
export function knockout(t: Fighter, by: Fighter | null) {
  if (t.hpCur > 0) return;
  if (t.kind !== 'enemy' && tryReviver(t)) return;
  handleKO(t, by);
}

/** Per-battle ability state for one fighter. */
function flag(id: string) {
  const b = BT();
  if (!b) return {} as Record<string, boolean>;
  b.flags ||= {};
  return (b.flags[id] ||= {});
}

/** Attack bonus and the defense it must reach, including abilities. Also used to preview a player's own d20. */
/** Field effects working for or against this attacker's side right now. */
export function fieldFor(b: Battle | null | undefined, aTeam: boolean) {
  const side = aTeam ? 'team' : 'enemy', fx = b?.fx || [];
  const mine = fx.filter(f => f.side === side), theirs = fx.filter(f => f.side !== side && f.kind === 'dis');
  const sum = (k: string) => mine.filter(f => f.kind === k).reduce((t, f) => t + (f.amt || 0), 0);
  return { adv: mine.some(f => f.kind === 'adv'), dis: theirs.length > 0, hit: sum('hit'), dmg: sum('dmg'), names: [...mine, ...theirs].map(f => f.name) };
}
const onTeam = (x: Fighter) => !(x.kind === 'enemy' && x.side !== 'npc');

export function toHit(actor: Fighter, mv: Move, target: Fighter) {
  const ab = abilityOf(actor), f = BT()?.flags?.[actor.id] || {};
  let bonus = prof(actor.level) + M(actor, mv.cls === 'physical' ? 'atk' : 'spa') + fieldFor(BT(), onTeam(actor)).hit + weaponHit(actor, mv)
    + stageOf(actor, mv.cls === 'physical' ? 'atk' : 'spa') + stageOf(actor, 'acc') + treeFx(actor, 'hit');
  if (BT()?.weather==='dark' && !['dark','ghost'].includes(mv.type)) bonus-=2;
  if (ab === 'unburden' && !actor.held) bonus += 1;
  if (ab === 'steadfast' && f.steady) bonus += 2;
  if (ab === 'infiltrator' && target.hpCur >= hpMaxOf(target)) bonus += 2;
  const def = (mv.cls === 'physical' ? AC(target) + stageOf(target, 'def') : SAC(target) + stageOf(target, 'spd')) + stageOf(target, 'eva');
  return { bonus, def, defName: mv.cls === 'physical' ? 'Guard' : 'Sp. Guard' };
}

/** Resolve one move and record the result on the battle so every screen can show the hit/miss popup.
    `manual` holds a player's own dice: the d20 they rolled, and their damage dice total if it hits. */
function standingHeroes(b:Battle){
  return G().chars.filter(c=>!isOut(c)&&b.order.some(o=>o.id===c.id));
}
export function blessingTarget(actor:Fighter){
  return BT()?.order.map(o=>bGet(o)).find(x=>x && x.id!==actor.id && x.hpCur<=0 &&
    onTeam(x)===onTeam(actor) && (x.kind!=='enemy'||x.outReason==='Fainted'));
}

export function resolveMove(actor: Fighter, mv: Move, target: Fighter, manual?: { d20: number; dmg?: number }, bonus?: boolean): AttackResult | null {
  const bt = BT(), tr = moveTraits(mv), locked = bt?.lock?.[actor.id];
  if(!mv.custom && mv.name==='revival-blessing' && !blessingTarget(actor))throw Error('No fainted ally to revive.');
  const combo = linked(bt, actor, target, mv);
  const brokenBefore=bt?.brokenAuras?.length||0;
  const res = resolveCore(actor, mv, target, manual, bonus);
  if(res && bt?.brokenAuras && bt.brokenAuras.length>brokenBefore)res.shattered=bt.brokenAuras[brokenBefore];
  if (bt && res) {
    if(res.heal)healed(bt,actor,res.heal);
    if(res.hit && res.dmg && pivots(mv) && !isOut(actor)){
      flag(actor.id).edge=true;
      const note=nameOf(actor)+' repositions for advantage on the next attack.';
      res.extra=[res.extra,note].filter(Boolean).join(' ');
      blog(note);
    }
    if(actor.kind==='enemy' && (actor.boss||actor.gatekeeper) && actor.side==='enemy' &&
       !res.status && !res.ohko && (res.d20!=null||res.area||res.dmg!=null)){
      const warnings=bt.warnings??={};
      const stand=spendStand(bt,actor.id);
      if(!stand)warnings[actor.id]=!warnings[actor.id];
      const note=stand||(warnings[actor.id]?'Winding up! Next attack gains 4 damage per hero hit.':'Empowered attack spent.');
      res.extra=((res.extra||'')+' '+note).trim();
      blog(nameOf(actor)+' · '+note);
    }
    // Enemy actions do not spend the party’s follow-up window.
    if(actor.kind!=='enemy')delete bt.combo;
    if (res.hit && res.dmg && !res.area && !res.ohko && !tr.fixed && actor.kind!=='enemy' && target.kind==='enemy' && target.side==='enemy') {
      if (combo) blog('Combo! '+nameOf(actor)+' added 3 damage with '+T(mv.name)+'.');
      if (pairs[mv.type] && !isOut(target)) bt.combo={actor:actor.id,target:target.id,type:mv.type,round:bt.round};
    }
  }
  if (!res || !bt || (res.status && !res.ohko)) return res;
  const who = nameOf(actor), add = (t: string) => { res.extra = `${res.extra || ''} ${t}`.trim(); blog(t); };
  // A streak with a growing move (Rollout, Fury Cutter): a hit extends it; a miss or any other move ends it.
  const ch = (bt.chain ||= {})[actor.id];
  if (tr.rise && res.hit) bt.chain[actor.id] = { move: mv.name, n: ch?.move === mv.name ? ch.n + 1 : 1 };
  else delete bt.chain[actor.id];
  // Locked-in moves: Outrage 2-3 turns then confused, Uproar 3 turns, Rollout up to 5 (a miss ends it).
  if (tr.lock && !isOut(actor)) {
    const L = (bt.lock ||= {});
    if (locked?.move === mv.name) locked.left--;
    else { const [lo, hi] = tr.lock.turns; L[actor.id] = { move: mv.name, kind: tr.lock.kind, left: lo + roll(hi - lo + 1) - 2 }; }
    const now = L[actor.id];
    if (now.left <= 0 || (now.kind === 'roll' && !res.hit)) {
      delete L[actor.id];
      if (now.kind === 'rage') add(`${who} is worn out from the rampage. ${setStatus(actor, 'confusion')}`);
      else if (now.kind === 'roll' && !res.hit) add(`${who}'s ${T(mv.name)} comes to a stop.`);
    }
  }
  if (tr.bind && res.hit && res.dmg && !isOut(target) && target.hpCur > 0) {
    (bt.bound ||= {})[target.id] = { move: mv.name, left: 3 };
    add(`${nameOf(target)} is bound by ${T(mv.name)} for 3 turns.`);
  }
  return res;
}

function resolveCore(actor: Fighter, mv: Move, target: Fighter, manual?: { d20: number; dmg?: number }, bonus?: boolean): AttackResult | null {
  const effect=tableEffect(mv);
  const who = nameOf(actor), tn = nameOf(target), bt = BT();
  const tr0 = moveTraits(effect ? {...mv,desc:effect} : mv);
  // The second turn of a two-turn move: PP was spent on the first.
  const striking = !!bt?.charge?.[actor.id] && bt.charge[actor.id].move === mv.name;
  const going = bt?.lock?.[actor.id]?.move === mv.name;
  if (!striking && !going && mv.ppMax != null) { if (mv.ppCur <= 0) return null; mv.ppCur--; }
  // Saved moves may predate the tabletop rules. Spend PP on the original.
  if(effect)mv={...mv,desc:effect};
  const aTeam = onTeam(actor), fld = fieldFor(bt, aTeam);
  const res: AttackResult = { id: uid(), actorId: actor.id, targetId: target.id, actor: who, actorSide: aTeam ? 'team' : 'enemy', target: tn, move: T(mv.name), moveType: mv.type, cls: mv.cls, manual: !!manual };
  const record = () => { if (bt) bt.last = res; return res; };
  const ab = abilityOf(actor), tab = abilityOf(target);
  if (mv.cls === 'status' || !mv.dice) {
    res.status = true;
    res.dc = 8 + prof(actor.level) + M(actor, 'spa') + (ab === 'prankster' ? 2 : 0);
    const d = mv.desc || '', st = statusOf(mv), area = statusArea(d), changes = statChanges(d);
    const others = (all: boolean) => (bt ? bt.order.map(o => bGet(o)).filter((x): x is Fighter => !!x && x.id !== actor.id && !isOut(x) && (all || onTeam(x) !== aTeam)) : []);
    // Thunder Wave, Sleep Powder, Swagger…: each target rolls a save against the move DC; a failed save applies the status.
    if (st) {
      const aim = area ? others(area === 'all') : onTeam(actor) !== onTeam(target) && !isOut(target) ? [target] : [];
      if (aim.length) {
        const lines = aim.map(x => {
          let l = saveVs(x, st, res.dc!);
          changes.filter(c => c.who !== 'self').forEach(c => { l += ' ' + shiftStages(x, c); }); // Swagger also raises the target's Attack
          return area ? `${nameOf(x)}: ${l}` : l;
        });
        res.save = lines.join(' ');
        if (area) { res.target = aim.map(nameOf).join(', '); res.targetIds=aim.map(x=>x.id); delete res.targetId; }
        blog(`${who} used ${T(mv.name)} on ${res.target}. ${res.save}`);
        return record();
      }
    }
    // Swords Dance, Double Team, Growl, Shell Smash…: every stat change in the move's text, with any HP it costs.
    if (changes.length && bt && mv.name !== 'strength-sap' && !(mv.name === 'curse' && typesOf(actor).includes('ghost'))) {
      const cost = hpCost(d), need = Math.ceil(hpMaxOf(actor) * cost);
      if (cost && actor.hpCur <= need) { res.save = `${who} doesn't have enough HP to use it.`; blog(`${who} tried ${T(mv.name)}, but ${res.save}`); return record(); }
      const out: string[] = [];
      if (cost) { actor.hpCur -= need; out.push(`${who} pays ${need} HP.`); }
      const hit: Fighter[] = [];
      changes.forEach(c => {
        const aim = c.who === 'self' ? [actor] : c.who === 'target' ? [target] : others(false);
        aim.forEach(x => { if (!isOut(x)) { out.push(shiftStages(x, c)); if (!hit.includes(x)) hit.push(x); } });
      });
      if (/User faints/.test(d)) { actor.hpCur = 0; out.push(`${who} faints.`); knockout(actor, null); }
      res.save = out.join(' ');
      if (hit.length) {
        res.target = hit.map(nameOf).join(', ');
        if(hit.length===1)res.targetId=hit[0].id;else {res.targetIds=hit.map(x=>x.id);delete res.targetId;}
      }
      blog(`${who} used ${T(mv.name)}. ${res.save}`);
      return record();
    }
    if (bt) {
      res.save = supportMove(actor, mv, target, res);
      blog(`${who} used ${T(mv.name)}. ${res.save}`);
      return record();
    }
    blog(`${who} used ${T(mv.name)} on ${tn}. ${mv.desc || ''} (Save DC ${res.dc})`);
    return record();
  }
  // Turn 1 of Dig, Fly, Solar Beam and the like.
  if (tr0.charge && bt && !striking) {
    (bt.charge ||= {})[actor.id] = { move: mv.name, target: target.id };
    if (tr0.charge === 'vanish') flag(actor.id).vanish = true;
    res.status = true;
    res.save = tr0.charge === 'vanish' ? `${who} is out of reach until its next turn, when it strikes ${tn}.` : `${who} is charging up. It fires at ${tn} on its next turn.`;
    blog(`${who} used ${T(mv.name)}. ${res.save}`);
    return record();
  }
  if (striking && bt) { delete bt.charge![actor.id]; flag(actor.id).vanish = false; return resolveArea(actor, mv, tr0, res, fld, manual, record, target); }
  if (tr0.area && bt) return resolveArea(actor, mv, tr0, res, fld, manual, record);
  if (tr0.ohko) return resolveOhko(actor, mv, target, res, record);
  if (bt?.flags?.[target.id]?.vanish) {
    Object.assign(res, { hit: false, extra: `${tn} is out of reach!` });
    blog(`${who} used ${T(mv.name)} on ${tn}, but ${tn} is out of reach!`);
    return record();
  }
  if (bt?.flags?.[target.id]?.protect) {
    flag(target.id).protect = false;
    Object.assign(res, { hit: false, extra: `${tn} protected itself!` });
    blog(`${who} used ${T(mv.name)} on ${tn}, but ${tn} protected itself!`);
    return record();
  }
  const key = mv.cls === 'physical' ? 'atk' : 'spa', tr = moveTraits(mv), asBonus = !!bonus && !!tr.quick;
  if (tr.firstRound && bt && bt.round > 1) {
    Object.assign(res, { hit: false, extra: `${T(mv.name)} only works in the first round.` });
    blog(`${who} used ${T(mv.name)}, but it only works in the first round.`);
    return record();
  }
  if (asBonus) flag(actor.id).quickUsed = true;
  const { bonus: hitBonus, def, defName } = toHit(actor, mv, target);
  if (ab === 'steadfast') flag(actor.id).steady = false;
  const surpriseAdv = !!bt && bt.round === 1 && ((bt.surprise === 'ambush' && !aTeam) || (bt.surprise === 'jump' && aTeam));
  // Advantage and disadvantage cancel out, as in tabletop rules.
  // One-shot edges from abilities and support moves: this attack uses them up, hit or miss.
  const mine = bt?.flags?.[actor.id] || {}, wild = !!mine.wild, pow = !!mine.power || wild, edge = !!mine.edge, off = !!mine.off;
  const laser = !!mine.laser;
  if (pow || edge || off || laser) Object.assign(flag(actor.id), { power: false, wild: false, edge: false, off: false, laser: false });
  const insp = !manual && actor.kind !== 'enemy' && !!actor.inspired; // earned by staying in character
  if (insp) (actor as Char).inspired = false;
  const up = surpriseAdv || fld.adv || pow || edge || insp, down = fld.dis || off, adv = !manual && up && !down, dis = !manual && down && !up;
  const d20 = manual ? manual.d20 : adv ? Math.max(roll(20), roll(20)) : dis ? Math.min(roll(20), roll(20)) : roll(20), total = d20 + hitBonus, bonusTxt = fmt(hitBonus);
  const crit = d20 >= critOn(actor) - (tr.crit19 ? 1 : 0) - (mine.critUp ? 1 : 0) || ((!!tr.sureCrit || laser) && d20 !== 1);
  Object.assign(res, { d20, bonus: hitBonus, total, def, defName, adv, dis, crit, fx: fld.names.join(', ') || undefined });
  const tag = manual ? ' (own dice)' : '';
  if (d20 === 1 || (!crit && !tr.sure && total < def)) {
    res.hit = false;
    res.crit = false;
    res.fumble = d20 === 1;
    const armor=(mv.cls==='physical'?armorFx(target).guard:armorFx(target).spguard)||0;
    if(bt && d20!==1 && total>=def-armor-rankOf(target,target.armor?.itemId))gearPulse(bt,target,'armor','Turned aside a hit');
    blog(`${who} used ${T(mv.name)} on ${tn}: rolled ${d20}${bonusTxt} = ${total} vs ${def}${tag}. Miss!`);
    return record();
  }
  if(bt && d20!==20 && total>=def && total-weaponHit(actor,mv)<def && !tr.sure && !crit)gearPulse(bt,actor,'weapon','Accuracy made the hit');
  let extra = '';
  const stab = typesOf(actor).includes(mv.type);
  const dice = manual?.dmg != null ? manual.dmg : rollDice(moveDice(actor, mv, target, asBonus), crit);
  // A quick move thrown in as a bonus action is a jab: its smaller dice, with no ability modifier or same-type bonus.
  let dmg = dice + (asBonus ? 0 : M(actor, key) + (stab ? prof(actor.level) : 0)) + heldDmg(actor, mv);
  if (ab === 'rock-head' && mv.cls === 'physical') dmg += 2;
  dmg += fieldDamage(bt,mv.type) + (shadowAura(bt,actor.id) ? 2 : 0);
  if (!tr.fixed && linked(bt,actor,target,mv)) { dmg+=3; extra+=' Team combo +3.'; }
  dmg += fld.dmg + stageOf(actor, key) + treeFx(actor, 'dmg');
  if (pow) { const pb = rollDice(wild ? '2d6' : '1d6'); dmg += pb; extra += ` +${pb} bonus damage.`; }
  if (ab === 'flash-fire' && mv.type === 'fire' && flag(actor.id).flash) { const fb = rollDice('1d6'); dmg += fb; extra += ` Flash Fire adds ${fb}.`; }
  // Multi-hit: the first hit carries every bonus above; each hit after it adds 1d4. 2-5 hits lean low, as in the games.
  let hitTxt = '';
  if (tr.hits) {
    const [lo, hi] = tr.hits, n = lo === hi ? lo : lo === 2 && hi === 5 ? [2, 2, 2, 3, 3, 3, 4, 5][roll(8) - 1] : lo + roll(hi - lo + 1) - 1;
    const each = [Math.max(1, dmg), ...Array.from({ length: n - 1 }, () => roll(4))];
    dmg = each.reduce((a, v) => a + v, 0);
    res.hits = each;
    hitTxt = `Hit ${n} time${n > 1 ? 's' : ''}: ${each.join(' + ')} = ${dmg}`;
  }
  let eff = effectiveness(mv.type, target);
  if (tab === 'flash-fire' && mv.type === 'fire') { eff = 0; flag(target.id).flash = true; extra += ` ${tn}'s Flash Fire soaks up the flames and powers up!`; }
  if (ab === 'mold-breaker' && eff === 0.5) { eff = 1; extra += ' Mold Breaker ignores the resistance!'; }
  dmg = eff === 0 ? 0 : Math.max(1, Math.floor(dmg * eff));
  if (tr.fixed && eff !== 0) {
    dmg = tr.fixed === 'level' ? 2 * actor.level : tr.fixed === 'psywave' ? roll(3 * actor.level) : tr.fixed === 'half' ? Math.max(1, Math.floor(target.hpCur / 2)) : Math.max(1, actor.hpCur);
    extra = ` ${tr.fixed === 'half' ? 'It halves the target’s HP' : 'Set damage'}: ${dmg}.` + extra;
  }
  // The condition that doubled the dice ends: a sleeper wakes, paralysis is cured.
  if (tr.dbl === 'tsleep' && target.status === 'sleep') { target.status = null; extra += ` ${tn} wakes up!`; }
  if (tr.dbl === 'tpara' && target.status === 'paralysis') { target.status = null; extra += ` ${tn} is cured of paralysis.`; }
  if (hitTxt && eff !== 0) extra = ` ${hitTxt}${eff !== 1 ? `, then ×${eff} for the type matchup` : ''}.` + extra;
  if (dmg > 0 && !aTeam && target.kind !== 'enemy') dmg = Math.max(1, Math.round(dmg * diff().dmg));
  if (dmg > 0 && bt?.flags?.[target.id]?.guard) { dmg = Math.max(1, Math.floor(dmg / 2)); flag(target.id).guard = false; extra += ` ${tn}'s ability halves the hit!`; }
  if(bt)dmg=tacticsDamage(bt,actor,target,mv,dmg,standingHeroes(bt),s=>{extra+=' '+s;blog(s);});
  if (dmg >= target.hpCur && target.hpCur > 1) {
    if (tab === 'sturdy' && !flag(target.id).sturdy) { dmg = target.hpCur - 1; flag(target.id).sturdy = true; extra += ` ${tn} is Sturdy and hangs on with 1 HP!`; }
    else if (heldFx(target).sash && !target.sashUsed && target.hpCur >= hpMaxOf(target)) { dmg = target.hpCur - 1; target.sashUsed = true; if(bt){gearPulse(bt,target,'held','Survived at 1 HP');totals(bt,target).saves++;} extra += ` ${tn} hung on with its Focus Sash!`; }
  }
  target.hpCur = Math.max(0, target.hpCur - dmg);
  if(bt)markDefeat(bt,actor,target);
  if (dmg > 0 && mv.type === 'fire' && target.status === 'freeze') { target.status = null; extra += ` ${tn} thawed out!`; }
  if (dmg > 0 && tab === 'steadfast') flag(target.id).steady = true;
  // The move's own status chance (Ember 10% burn), rolled here so nobody has to remember it.
  const side = dmg > 0 && target.hpCur > 0 && !target.status ? sideStatus(mv.desc) : null;
  // The move's status chance comes up: the target rolls a save against the move DC, and a fail applies the status.
  if (side && roll(100) <= side.pct) extra += ` ${tn}: ${saveVs(target, side.st, 8 + prof(actor.level) + M(actor, key))}`;
  if (dmg > 0) {
    if (tr.drain && actor.hpCur > 0) { const heal = Math.min(hpMaxOf(actor) - actor.hpCur, Math.max(1, Math.floor(dmg * tr.drain))); if (heal > 0) { actor.hpCur += heal; if(bt)healed(bt,actor,heal); extra += ` ${who} drained ${heal} HP.`; } }
    if (tr.recoil && ab !== 'rock-head') { const rc = Math.max(1, Math.floor(dmg * tr.recoil)); actor.hpCur = Math.max(0, actor.hpCur - rc); extra += ` ${who} took ${rc} recoil.`; }
    if (tr.flinch && target.hpCur > 0 && roll(100) <= tr.flinch) { flag(target.id).off = true; extra += ` ${tn} flinched: disadvantage on its next attack.`; }
    if (tr.stat && bt && roll(100) <= tr.stat.pct) { const x = tr.stat.who === 'self' ? actor : target; if (x.hpCur > 0) extra += ' ' + shiftStages(x, tr.stat); }
    if (tr.recharge) { flag(actor.id).recharge = true; extra += ` ${who} must recharge next turn.`; }
  }
  if (heldFx(actor).lifeOrb && dmg > 0 && ab !== 'rock-head') { const rc = roll(4); actor.hpCur = Math.max(0, actor.hpCur - rc); extra += ` ${who} took ${rc} Life Orb recoil.`; }
  if (tab === 'flame-body' && mv.cls === 'physical' && dmg > 0) { const fb = roll(4); actor.hpCur = Math.max(0, actor.hpCur - fb); extra += ` ${tn}'s Flame Body burns ${who} for ${fb}.`; }
  const effTxt = eff === 0 ? " It doesn't affect them." : eff > 1 ? " It's super effective!" : eff < 1 ? " It's not very effective." : '';
  blog(`${who} used ${T(mv.name)}${asBonus ? ' as a bonus action' : ''} on ${tn}: ${d20}${bonusTxt} = ${total} vs ${def}${adv ? ' (advantage)' : dis ? ' (disadvantage)' : ''}${fld.names.length ? ' [' + fld.names.join(', ') + ']' : ''}${tag}.${crit ? ' Critical hit!' : ''} ${dmg} damage.${effTxt}${extra}`);
  if (tr.selfKo && actor.hpCur > 0) { actor.hpCur = 0; extra += ` ${who} faints.`; }
  Object.assign(res, { hit: true, dmg, eff, extra: extra.trim() });
  knockout(target, actor);
  if (target.kind === 'enemy' && target.outReason === '✨ Purified') res.extra = `${res.extra || ''} ✨ ${tn} was purified${actor.kind !== 'enemy' ? ` and will leave ${who} a Friend Charm` : ''}!`.trim();
  if (actor.hpCur <= 0) knockout(actor, null);
  res.ko = target.hpCur <= 0 || (target.kind === 'enemy' && !!target.outReason);
  res.hpLeft = target.hpCur;
  res.hpMax = hpMaxOf(target);
  return record();
}

/* ---------- Automatic effects read from a move's Pokédex text ---------- */
/** The target rolls a save against a status. Returns the line for the popup and the log. */
function saveVs(target: Fighter, st: Status, dc: number) {
  const key = STATUS_SAVE[st], label = { def: 'CON', spe: 'DEX', spd: 'WIS' }[key], d = roll(20), m = M(target, key), ok = d + m >= dc, tn = nameOf(target);
  const why = target.status ? `${tn} is already ${STATUS[target.status].n.toLowerCase()}.` : ok ? `${tn} resists!` : setStatus(target, st);
  return `${label} save ${d}${fmt(m)} = ${d + m} vs DC ${dc}: ${ok ? 'saved' : 'failed'}. ${why}`;
}

const SIDE_WORDS: Record<string, Status> = { burn: 'burn', 'badly poison': 'poison', poison: 'poison', psn: 'poison', paraly: 'paralysis', freez: 'freeze', confus: 'confusion', sleep: 'sleep', asleep: 'sleep' };
/** A damaging move's chance to leave a status ("30% chance to paralyze the target."). Works for custom moves written the same way. */
export function sideStatus(desc: string | undefined): { pct: number; st: Status } | null {
  const m = /(\d+)% (?:chance to )?(?:cause the target to fall )?(burn|badly poison|poison|psn|paraly|freez|confus|sleep|asleep)/i.exec(desc || '');
  return m ? { pct: +m[1], st: SIDE_WORDS[m[2].toLowerCase()] } : null;
}

/** Names for stat changes. Speed counts as Dodge at half strength, since turn order is fixed once a fight starts. */
export const STAGE_NAME: Record<string, string> = { atk: 'Attack', def: 'Guard', spa: 'Sp. Atk', spd: 'Sp. Guard', spe: 'Speed', acc: 'Aim', eva: 'Dodge' };
const STAGE_WORDS: [RegExp, string][] = [[/Sp\. ?Atk|\bSpA\b/, 'spa'], [/Sp\. ?Def|\bSpD\b/, 'spd'], [/Attack|Atk/, 'atk'], [/Defense|Def/, 'def'], [/Speed|\bSpe\b/, 'spe'], [/accuracy/, 'acc'], [/evasi/, 'eva']];
/** The stats named in a piece of move text, e.g. "the user's Attack and Sp. Def" gives ['spd', 'atk']. */
function stageKeys(text: string) {
  if (/all stats/i.test(text)) return ['atk', 'def', 'spa', 'spd', 'spe'];
  let rest = text;
  const stats: string[] = [];
  STAGE_WORDS.forEach(([re, k]) => { if (re.test(rest)) { stats.push(k); rest = rest.replace(re, ''); } });
  return stats;
}

/* ---------- What makes one damaging move play differently from another ----------
   Read from the move's Pokédex text, so every move gets its traits without a hand-written table, and a custom move
   written the same way gets them too. Tackle ("No additional effect.") is the plain baseline. */
export interface MoveTraits {
  /** "Usually goes first": a bonus action for heroes, as in Pokémon 5e. A smaller hit that doesn't use the turn, once per turn. */
  quick?: boolean;
  crit19?: boolean; sureCrit?: boolean; /** Hits unless the d20 is a natural 1. */ sure?: boolean;
  /** Fewest and most hits. Each hit after the first adds 1d4. */ hits?: [number, number];
  /** Share of the damage dealt that the user takes, or heals. */ recoil?: number; drain?: number;
  /** % chance the target flinches: disadvantage on its next attack. */ flinch?: number;
  /** The user loses its next turn. */ recharge?: boolean;
  /** Hits several targets: every foe, or everyone but the user (allies included). Each one makes a DEX save. */ area?: 'foes' | 'all';
  /** One-hit KO: the target makes a CON save or faints. */ ohko?: boolean;
  /** Two turns: 'vanish' hides the user on turn 1 (Dig, Fly), 'ready' just charges (Solar Beam). */ charge?: 'vanish' | 'ready';
  /** Locks the user in for some turns (Outrage 2-3, Uproar 3, Rollout up to 5). */ lock?: { kind: 'roll' | 'rage' | 'uproar'; turns: [number, number] };
  /** Each hit in a row with this move adds a damage die, up to this many (Fury Cutter, Echoed Voice). */ rise?: number;
  /** Double damage dice when this holds (Hex: the target has a status). */ dbl?: 'tstatus' | 'tpoison' | 'tsleep' | 'tpara' | 'thalf' | 'ustatus' | 'noitem';
  /** Set damage instead of dice (Seismic Toss: twice your level; Super Fang: half the target's HP). */ fixed?: 'level' | 'psywave' | 'half' | 'gambit';
  /** More dice the healthier the user is (Eruption), the more hurt it is (Flail), or the healthier the target is (Crush Grip). */ hpScale?: 'user-high' | 'user-low' | 'target-high';
  /** Binds the target: 1d6 at the start of each of its turns for 3 turns (Wrap, Fire Spin). */ bind?: boolean;
  /** Only works in the first round (Fake Out). */ firstRound?: boolean;
  /** The user faints after it (Misty Explosion, Final Gambit). */ selfKo?: boolean;
  stat?: { pct: number; who: 'self' | 'target'; by: number; stats: string[] };
}
const RECOIL: Record<string, number> = { '33%': 1 / 3, '1/3': 1 / 3, '1/4': 0.25, '1/2': 0.5, '50%': 0.5 };
export function moveTraits(mv: Pick<Move, 'desc' | 'cls' | 'dice'>): MoveTraits {
  const d = mv.desc || '', t: MoveTraits = {};
  if (mv.cls === 'status' || !mv.dice) return t;
  if (/goes first/i.test(d)) t.quick = true;
  if (/High critical hit ratio/i.test(d)) t.crit19 = true;
  if (/Always results in a critical hit/i.test(d)) t.sureCrit = true;
  if (/does not check accuracy|no accuracy check/i.test(d)) t.sure = true;
  // "Hits 2-5 times", "Hits 3 times", "Hits twice". Not "Hits two turns after" (Future Sight). "Each hit can miss": up to n.
  const hm = /Hits (?:(2-5|\d+) times|twice)/i.exec(d);
  if (hm) { const n = hm[1] === '2-5' ? 0 : +(hm[1] || 2); t.hits = !n ? [2, 5] : /Each hit can miss/i.test(d) ? [1, n] : [n, n]; }
  const rc = /Has (33%|1\/3|1\/4|1\/2|50%) recoil/i.exec(d);
  if (rc) t.recoil = RECOIL[rc[1]];
  const dr = /recovers (\d+)% of the damage/i.exec(d);
  if (dr) t.drain = +dr[1] / 100;
  const fl = /(\d+)% (?:chance to (?:make the (?:target|foe\(s\)) )?flinch|flinch)/i.exec(d);
  if (fl) t.flinch = +fl[1];
  if (/cannot move next turn/i.test(d)) t.recharge = true;
  if (/adjacent Pok[eé]mon|adjacent Pkmn/i.test(d)) t.area = 'all';
  else if (/\bfoes\b|foe\(s\)/i.test(d)) t.area = 'foes';
  if (/OHKO/.test(d)) t.ohko = true;
  if (/Repeats for 5 turns/i.test(d)) { t.lock = { kind: 'roll', turns: [5, 5] }; t.rise = 4; }
  else if (/Lasts 2-3 turns\. Confuses the user/i.test(d)) t.lock = { kind: 'rage', turns: [2, 3] };
  else if (/Lasts 3 turns/i.test(d)) t.lock = { kind: 'uproar', turns: [3, 3] };
  if (/Power doubles with each hit, up to/i.test(d)) t.rise = 2;
  else if (/consecutive turns/i.test(d)) t.rise = 4;
  t.dbl = /already poisoned|target is poisoned/i.test(d) ? 'tpoison' : /target has a status|target is already statused/i.test(d) ? 'tstatus'
    : /target is asleep/i.test(d) ? 'tsleep' : /target is paralyzed/i.test(d) ? 'tpara' : /HP is 50% or less/i.test(d) ? 'thalf'
    : /user is burn\/poison\/paralyzed/i.test(d) ? 'ustatus' : /user has no held item/i.test(d) ? 'noitem' : undefined;
  if (!t.dbl) delete t.dbl;
  if (/Random damage equal to 0\.5x-1\.5x user's level/i.test(d)) t.fixed = 'psywave';
  else if (/damage equal to the user's level/i.test(d)) t.fixed = 'level';
  else if (/equal to 1\/2 target's current HP/i.test(d)) t.fixed = 'half';
  else if (/damage equal to the user's HP/i.test(d)) t.fixed = 'gambit';
  if (/Less power as user's HP decreases/i.test(d)) t.hpScale = 'user-high';
  else if (/More power the less HP the user has/i.test(d)) t.hpScale = 'user-low';
  else if (/More power the more HP the target has/i.test(d)) t.hpScale = 'target-high';
  if (/Traps and damages the target/i.test(d)) t.bind = true;
  if (/First turn out only/i.test(d)) t.firstRound = true;
  if (/User faints/.test(d) && !/adjacent/i.test(d)) t.selfKo = true;
  if (/Digs underground|Dives underwater|Flies up|Bounces turn 1|Disappears turn 1|fly up turn 1/i.test(d)) t.charge = 'vanish';
  else if (/turn 2\b/i.test(d)) t.charge = 'ready';
  const chance = /(\d+)% chance to (lower|raise) (.+?) by (\d)/i.exec(d), after = /^(Lowers|Raises) the user's (.+?) by (\d)/i.exec(d);
  if (chance && stageKeys(chance[3]).length) t.stat = { pct: +chance[1], who: /user|all stats/i.test(chance[3]) ? 'self' : 'target', by: (/raise/i.test(chance[2]) ? 1 : -1) * +chance[4], stats: stageKeys(chance[3]) };
  else if (after && stageKeys(after[2]).length) t.stat = { pct: 100, who: 'self', by: (after[1] === 'Raises' ? 1 : -1) * +after[3], stats: stageKeys(after[2]) };
  return t;
}
/** Damage dice for a quick move used as a bonus action: smaller than its normal dice, and it adds no ability modifier. */
export const quickDice = (mv: Pick<Move, 'power'>) => ((mv.power || 40) <= 40 ? '1d4' : (mv.power || 0) <= 80 ? '1d8' : '2d6');
const DBL_TXT = { tstatus: 'the target has a status condition', tpoison: 'the target is poisoned', tsleep: 'the target is asleep (it wakes up)', tpara: 'the target is paralyzed (it is cured)',
  thalf: 'the target is at half HP or less', ustatus: 'you are burned, poisoned or paralyzed', noitem: 'you hold no item' } as const;
const dblMet = (k: NonNullable<MoveTraits['dbl']>, a: Fighter, t: Fighter) => ({
  tstatus: !!t.status, tpoison: t.status === 'poison', tsleep: t.status === 'sleep', tpara: t.status === 'paralysis',
  thalf: t.hpCur <= hpMaxOf(t) / 2, ustatus: !!a.status && ['burn', 'poison', 'paralysis'].includes(a.status), noitem: !a.held,
})[k];
/** The damage dice this move rolls right now: grown by a streak, doubled by a condition, or scaled by HP. */
export function moveDice(actor: Fighter, mv: Move, target: Fighter | null, bonus = false) {
  const tr = moveTraits(mv), base = bonus && tr.quick ? quickDice(mv) : mv.dice, m = /^(\d+)d(\d+)(.*)$/.exec(base || '');
  if (!m) return base;
  let n = +m[1];
  const ch = BT()?.chain?.[actor.id];
  if (tr.rise && ch?.move === mv.name) n += Math.min(ch.n, tr.rise);
  const hp = (x: Fighter) => x.hpCur / Math.max(1, hpMaxOf(x));
  if (tr.hpScale === 'user-high') n = Math.max(1, Math.round(n * hp(actor)));
  else if (tr.hpScale === 'user-low') n = Math.max(1, Math.round(n * (1 + 3 * (1 - hp(actor)))));
  else if (tr.hpScale === 'target-high' && target) n = Math.max(1, Math.round(n * 2 * hp(target)));
  if (tr.dbl && target && dblMet(tr.dbl, actor, target)) n *= 2;
  return `${n}d${m[2]}${m[3]}`;
}

/** Short labels for a move's traits, for move buttons and the sheet. */
export function traitLabels(mv: Move): string[] {
  const effect=tableEffect(mv);
  const t = moveTraits(effect?{...mv,desc:effect}:mv), out: string[] = [];
  if(pivots(mv))out.push('Reposition · next attack advantage');
  if (t.quick) out.push(`⚡ Bonus action (${quickDice(mv)})`);
  if (t.sureCrit) out.push('🎯 Always crits'); else if (t.crit19) out.push('🎯 Crits on 19–20');
  if (t.ohko) out.push('☠ One-hit KO (CON save)');
  if (t.lock) out.push(t.lock.kind === 'roll' ? '🔒 Locked in up to 5 turns, grows each hit' : `🔒 Locked in ${t.lock.turns[0] === t.lock.turns[1] ? t.lock.turns[0] : '2–3'} turns${t.lock.kind === 'rage' ? ', then confused' : ''}`);
  else if (t.rise) out.push(`📈 +1 die each hit in a row (max +${t.rise})`);
  if (t.dbl) out.push(`✖2 dice if ${DBL_TXT[t.dbl]}`);
  if (t.fixed) out.push(t.fixed === 'half' ? '½ Halves the target’s HP' : t.fixed === 'gambit' ? '💀 Damage = your HP, then you faint' : '🎯 Set damage from your level');
  if (t.hpScale) out.push(t.hpScale === 'user-high' ? '❤ Stronger at high HP' : t.hpScale === 'user-low' ? '❤ Stronger at low HP' : '❤ Stronger vs healthy foes');
  if (t.bind) out.push('⛓ Binds 3 turns (1d6 a turn)');
  if (t.firstRound) out.push('⏱ First round only');
  if (t.selfKo && !t.fixed) out.push('💀 You faint after');
  if (t.area) out.push(t.area === 'all' ? '💥 Hits everyone, allies too (DEX save)' : '💥 Hits every foe (DEX save)');
  if (t.charge) out.push(t.charge === 'vanish' ? '🕳 Two turns, out of reach on the first' : '⏳ Two turns');
  if (t.sure && !t.area) out.push('✓ Never misses');
  if (t.hits) out.push(`🔁 ${t.hits[0] === t.hits[1] ? t.hits[0] : `${t.hits[0]}–${t.hits[1]}`} hits`);
  if (t.recoil) out.push('💢 Recoil');
  if (t.drain) out.push('🩸 Drains HP');
  if (t.flinch) out.push(`💫 ${t.flinch}% flinch`);
  if (t.recharge) out.push('⏳ Lose next turn');
  if (t.stat) out.push(`${t.stat.pct < 100 ? t.stat.pct + '% ' : ''}${t.stat.by > 0 ? '⬆' : '⬇'} ${t.stat.who === 'self' ? 'own' : 'foe’s'} ${t.stat.stats.map(k => STAGE_NAME[k]).join(', ')}`);
  return out;
}

/** What a status move does to stats ("Raises the user's Attack by 2.", "Lowers the foe(s) Defense by 1."). */
export function stageFx(desc: string | undefined) {
  const m = /^(Raises|Lowers) (.+?) by (\d)/.exec(desc || '');
  if (!m) return null;
  const stats = stageKeys(m[2]);
  const who: 'self' | 'foes' | 'target' = /user/.test(m[2]) ? 'self' : /foe\(s\)/.test(m[2]) ? 'foes' : 'target';
  return stats.length ? { who, by: (m[1] === 'Raises' ? 1 : -1) * +m[3], stats } : null;
}
const stageOf = (x: Fighter, k: string) => BT()?.stage?.[x.id]?.[k] || 0;
function shiftStages(x: Fighter, sf: { by: number; stats: string[] }) {
  const b = BT()!, s = ((b.stage ||= {})[x.id] ||= {});
  const moved = sf.stats.filter(k => {
    const key = k === 'spe' ? 'eva' : k, by = k === 'spe' ? Math.sign(sf.by) * Math.ceil(Math.abs(sf.by) / 2) : sf.by, old = s[key] || 0;
    s[key] = clampN(old + by, -3, 3);
    return s[key] !== old;
  });
  return moved.length ? `${nameOf(x)}'s ${moved.map(k => STAGE_NAME[k]).join(' and ')} ${sf.by > 0 ? 'rose' : 'fell'}: ${stageHelp(moved, Math.sign(sf.by) * Math.min(3, Math.abs(sf.by)))}.` : `${nameOf(x)}'s stats can't go any ${sf.by > 0 ? 'higher' : 'lower'}.`;
}

const STAGE_MEANS: Record<string, string> = {
  atk: 'to hit and damage with physical moves', spa: 'to hit and damage with special moves', def: 'Guard (how hard physical moves are to land)',
  spd: 'Sp. Guard (how hard special moves are to land)', spe: 'Dodge, at half strength', acc: 'to hit with every move', eva: 'Dodge (harder to hit at all)',
};
const stageHelp = (stats: string[], by: number) => stats.map(k => `${by > 0 ? '+' : '−'}${Math.abs(k === 'spe' ? Math.ceil(Math.abs(by) / 2) : by)} ${STAGE_MEANS[k] || k}`).join('; ');
/** What a move does in this game, in plain words: damage, what makes it special, and what any stat change means.
    shortcut: the support-move wording mirrors supportMove's tests by hand; change the two together. */
export function moveHelp(mv: Move): string {
  if(!mv.custom && mv.name==='revival-blessing')return 'Revives the first fainted ally in initiative order with half their maximum HP.';
  const effect=tableEffect(mv);
  if(effect && (rallies(mv)||scatters(mv)))return effect;
  if(effect)mv={...mv,desc:effect};
  const d = mv.desc || '';
  if (mv.cls !== 'status' && mv.dice) {
    const t = moveTraits(mv), stat = mv.cls === 'physical' ? 'Attack' : 'Sp. Atk', guard = mv.cls === 'physical' ? 'Guard' : 'Sp. Guard';
    const dmgTxt = `${mv.dice} ${T(mv.type)} damage + your ${stat} modifier (+ your proficiency if the move matches one of your types)`;
    const out = [t.ohko
      ? `No attack roll. The target makes a CON saving throw against your move DC (8 + proficiency + ${stat} modifier). Fail: it faints; a boss or Gatekeeper loses half its HP instead. It doesn't work on a higher-level target${/non-Ice/i.test(d) ? ', an Ice type,' : ''} or a Sturdy one.`
      : t.area
        ? `No attack roll. ${t.area === 'all' ? 'Every other Pokémon in the battle, your allies too,' : 'Every foe'} makes a DEX saving throw against your move DC (8 + proficiency + ${stat} modifier). Fail: ${dmgTxt}. Success: half damage. Extra effects only land on a failed save.`
        : `Attack roll: d20 + proficiency + ${stat} modifier against the target's ${guard} (its AC). Hit: ${dmgTxt}.`];
    if (t.charge) out.push(`Takes two turns. Turn 1: ${t.charge === 'vanish' ? 'you vanish (underground, up high or underwater) and attacks can’t reach you' : 'you charge up'}. Your next turn: it always lands, no attack roll; the target makes a DEX save for half damage. Type matchups still apply, so a super-effective strike deals double, or normal damage on a successful save.`);
    if (t.lock) out.push(t.lock.kind === 'roll' ? 'Locks you in for up to 5 turns: you must keep using it. Each hit in a row adds a damage die; a miss ends it.' : `Locks you in for ${t.lock.turns[0] === t.lock.turns[1] ? t.lock.turns[0] : '2–3'} turns: you must keep using it and can’t do anything else${t.lock.kind === 'rage' ? ', then you’re confused' : ''}. PP is spent only on the first turn.`);
    else if (t.rise) out.push(`Each hit in a row with this move adds a damage die (up to +${t.rise}). Missing or using another move resets it.`);
    if (t.dbl) out.push(`Roll double the damage dice if ${DBL_TXT[t.dbl]}.`);
    if (t.fixed) out.push(t.fixed === 'level' ? 'No damage dice: a hit deals twice your level, ignoring modifiers and type matchups (except immunity).' : t.fixed === 'psywave' ? 'No damage dice: a hit deals a random 1 to 3 times your level.' : t.fixed === 'half' ? 'No damage dice: a hit takes away half the target’s current HP.' : 'No damage dice: a hit deals damage equal to your current HP, and then you faint.');
    if (t.hpScale) out.push(t.hpScale === 'user-high' ? 'Fewer damage dice the more HP you’ve lost.' : t.hpScale === 'user-low' ? 'More damage dice the more HP you’ve lost (up to 4×).' : 'More damage dice the healthier the target is (up to 2×).');
    if (t.bind) out.push('A hit binds the target: it takes 1d6 at the start of each of its turns for 3 turns.');
    if (t.firstRound) out.push('Only works in the first round of a battle.');
    if (t.selfKo && !t.fixed) out.push('You faint after using it.');
    if (t.quick) out.push(`Bonus action: once a turn you can throw it in for ${quickDice(mv)} damage with no modifier, and still take your turn.`);
    if (t.sureCrit) out.push('Every hit is a critical hit.'); else if (t.crit19) out.push('Crits on a 19 or 20.');
    if (t.sure && !t.area) out.push('Never misses, except on a natural 1.');
    if (t.hits) out.push(`Hits ${t.hits[0] === t.hits[1] ? t.hits[0] : `${t.hits[0]} to ${t.hits[1]}`} times: the first hit does the full damage, and each hit after it adds 1d4.`);
    if (t.recoil) out.push(`You take ${Math.round(t.recoil * 100)}% of the damage you deal as recoil.`);
    if (t.drain) out.push(`You heal ${Math.round(t.drain * 100)}% of the damage you deal.`);
    if (t.flinch) out.push(`${t.flinch}% chance the target flinches: disadvantage on its next attack.`);
    const side = sideStatus(d);
    if (side) out.push(`${side.pct}% chance to leave the target ${STATUS[side.st].n.toLowerCase()}: ${STATUS[side.st].d.charAt(0).toLowerCase()}${STATUS[side.st].d.slice(1)}`);
    if (t.stat) out.push(`${t.stat.pct < 100 ? t.stat.pct + '% chance: ' : 'On a hit: '}${t.stat.who === 'self' ? 'you get' : 'the target gets'} ${stageHelp(t.stat.stats, t.stat.by)}, until the battle ends.`);
    if (t.recharge) out.push('You lose your next turn.');
    if (effect && pivots(mv))out.push(effect);
    if (out.length === 1) out.push('No extra effect: a plain, reliable hit.');
    return out.join(' ');
  }
  const st = statusOf(mv), area = statusArea(d), changes = statChanges(d), cost = hpCost(d);
  if (st) return `${area === 'all' ? 'Every other Pokémon in the battle, your allies too, rolls' : area === 'foes' ? 'Every foe rolls' : 'The target rolls'} a ${({ def: 'CON', spe: 'DEX', spd: 'WIS' })[STATUS_SAVE[st]]} saving throw against your move DC (8 + proficiency + Sp. Atk modifier). On a fail it is ${STATUS[st].n.toLowerCase()}, applied automatically: ${STATUS[st].d.charAt(0).toLowerCase()}${STATUS[st].d.slice(1)}${changes.some(c => c.who !== 'self') ? ` It also gets ${changes.filter(c => c.who !== 'self').map(c => stageHelp(c.stats, c.by)).join('; ')}, save or not.` : ''}`;
  if (changes.length) return `${cost ? `Costs ${Math.round(cost * 100)}% of your max HP. ` : ''}${changes.map(c => `${c.who === 'self' ? 'You get' : c.who === 'foes' ? 'Every foe gets' : 'The target gets'} ${stageHelp(c.stats, Math.max(-3, Math.min(3, c.by)))}`).join('. ')}. No save: it always works. Lasts until the battle ends; changes stack up to 3.${/User faints/.test(d) ? ' Then you faint.' : ''}`;
  if (mv.name === 'focus-energy') return 'You crit on a 19 or 20 for the rest of the battle.';
  if (mv.name === 'laser-focus') return 'Your next attack is a critical hit.';
  if (mv.name === 'curse') return 'Ghost types: pay half your max HP; the target takes 1d6 at the start of each of its turns for 3 turns. Anyone else: −1 Dodge (half strength), +1 Attack and +1 Guard for you.';
  if (mv.name === 'strength-sap') return 'You heal HP equal to the target’s Attack score, and its Attack drops by 1.';
  if (mv.name === 'acupressure') return 'You or an ally gets +2 to a random stat.';
  if (st) return `The target rolls a ${({ def: 'CON', spe: 'DEX', spd: 'WIS' })[STATUS_SAVE[st]]} save against your DC. If it fails it is ${STATUS[st].n.toLowerCase()}: ${STATUS[st].d.charAt(0).toLowerCase()}${STATUS[st].d.slice(1)}`;
  if (mv.name === 'rest') return 'You heal to full HP, then fall asleep.';
  if (/\b(heals?|healed|restores|recovers)\b/i.test(d) && !/per turn|every turn|item|Stockpile|faint|Next turn/i.test(d)) {
    const all = /allies/i.test(d);
    return `${all ? 'You and your allies each heal a quarter' : /target/i.test(d) ? 'You or an ally heals ' + (/1\/4/.test(d) ? 'a quarter' : 'half') : 'You heal ' + (/1\/4/.test(d) ? 'a quarter' : 'half')} of max HP.${/cure/i.test(d) ? ' Status conditions are cured too.' : ''}`;
  }
  if (/\bcures?\b/i.test(d)) return `${/party|allies/i.test(d) ? 'Your whole team is' : /target/i.test(d) ? 'You or an ally is' : 'You are'} cured of status conditions.`;
  if (/^Protects|Prevents moves from affecting|survives attacks/i.test(d)) return 'Blocks the next attack against you before your next turn.';
  return `${d ? d + ' ' : ''}In this game: used on a foe, it rolls a WIS save or attacks next with disadvantage. Used on yourself or an ally, the next attack has advantage.`;
}

/** Every other status move, resolved from its Pokédex text: a heal, a cure, protection, or (for anything stranger) a
    simple edge, so no status move waits on the DM. A foe saves (WIS) or attacks next with disadvantage; an ally attacks next with advantage. */
function supportMove(actor: Fighter, mv: Move, target: Fighter, res: AttackResult): string {
  const d = mv.desc || '', who = nameOf(actor), aTeam = onTeam(actor);
  const team = () => BT()!.order.map(o => bGet(o)).filter((x): x is Fighter => !!x && !isOut(x) && onTeam(x) === aTeam);
  const ally = !isOut(target) && onTeam(target) === aTeam ? target : actor;
  const names = (xs: Fighter[]) => {
    if (xs.length === 1) res.targetId = xs[0].id;
    else {res.targetIds=xs.map(x=>x.id);delete res.targetId;}
    return res.target = xs.map(nameOf).join(', ');
  };
  const heal = (x: Fighter, frac: number) => { const before = x.hpCur; x.hpCur = Math.min(hpMaxOf(x), x.hpCur + Math.max(1, Math.floor(hpMaxOf(x) * frac))); return x.hpCur - before; };
  if(!mv.custom && mv.name==='revival-blessing'){
    const fallen=blessingTarget(actor)!;
    fallen.hpCur=Math.ceil(hpMaxOf(fallen)/2);
    if(fallen.kind==='enemy')fallen.outReason='';
    res.heal=fallen.hpCur;
    return names([fallen])+' returns with '+fallen.hpCur+' HP.';
  }
  if(rallies(mv)){
    flag(ally.id).edge=true;
    return names([ally])+' has advantage on the next attack.';
  }
  if(scatters(mv) && (isOut(target)||onTeam(target)===aTeam))return 'No foe targeted.';
  if (mv.name === 'focus-energy') { flag(actor.id).critUp = true; names([actor]); return `${who} focuses: it crits on a 19 or 20 for the rest of the battle.`; }
  if (mv.name === 'laser-focus') { flag(actor.id).laser = true; names([actor]); return `${who} takes aim: its next attack is a critical hit.`; }
  if (mv.name === 'acupressure') {
    const k = ['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva'][roll(7) - 1];
    names([ally]);
    return shiftStages(ally, { by: 2, stats: [k] });
  }
  if (mv.name === 'curse' && typesOf(actor).includes('ghost')) {
    const cost = Math.ceil(hpMaxOf(actor) / 2);
    actor.hpCur = Math.max(0, actor.hpCur - cost);
    if (!isOut(target) && onTeam(target) !== aTeam) (BT()!.bound ||= {})[target.id] = { move: 'curse', left: 3 };
    names([target]);
    knockout(actor, null);
    return `${who} pays ${cost} HP to lay a curse on ${nameOf(target)}: 1d6 at the start of each of its turns for 3 turns.`;
  }
  if (mv.name === 'strength-sap' && !isOut(target) && onTeam(target) !== aTeam) {
    const amt = Math.max(1, score(target, 'atk')), before = actor.hpCur;
    actor.hpCur = Math.min(hpMaxOf(actor), actor.hpCur + amt);
    res.heal = actor.hpCur - before;
    names([target]);
    return `${who} heals ${res.heal} HP from ${nameOf(target)}'s strength. ${shiftStages(target, { by: -1, stats: ['atk'] })}`;
  }
  if (/User faints\. Next hurt/i.test(d)) {
    const hurt = team().filter(x => x.id !== actor.id).sort((p, q) => p.hpCur / hpMaxOf(p) - q.hpCur / hpMaxOf(q))[0];
    actor.hpCur = 0;
    knockout(actor, null);
    if (!hurt) return `${who} faints, but there's no ally to heal.`;
    res.heal = hpMaxOf(hurt) - hurt.hpCur;
    hurt.hpCur = hpMaxOf(hurt);
    hurt.status = null;
    names([hurt]);
    return `${who} faints, and ${nameOf(hurt)} is fully healed.`;
  }
  if (mv.name === 'rest') { res.heal = heal(actor, 1); actor.status = 'sleep'; names([actor]); return `${who} heals ${res.heal} HP and falls asleep. 💤`; }
  if (/\b(heals?|healed|restores|recovers)\b/i.test(d) && !/per turn|every turn|item|Stockpile|faint|Next turn/i.test(d)) {
    const all = /allies/i.test(d), aim = all ? team() : [/target/i.test(d) ? ally : actor], got = aim.map(x => heal(x, all || /1\/4/.test(d) ? 0.25 : 0.5));
    names(aim);
    res.healedById = Object.fromEntries(aim.map((x, i) => [x.id, got[i]]));
    res.heal = got.reduce((a, n) => a + n, 0);
    if (/cure/i.test(d)) aim.forEach(x => { x.status = null; });
    return aim.map((x, i) => `${nameOf(x)} heals ${got[i]} HP.`).join(' ') + (/cure/i.test(d) ? ' Status cured.' : '');
  }
  if (/\bcures?\b/i.test(d)) {
    const aim = /party|allies/i.test(d) ? team() : [/target/i.test(d) ? ally : actor];
    aim.forEach(x => { x.status = null; });
    return `${names(aim)}: status conditions cured.`;
  }
  if (/^Protects|Prevents moves from affecting|survives attacks/i.test(d)) {
    flag(actor.id).protect = true;
    names([actor]);
    return `${who} braces itself: the next attack on it before its next turn is blocked.`;
  }
  const selfOnly = /\buser\b/i.test(d) && !/target|foe|all/i.test(d);
  if (!selfOnly && !isOut(target) && onTeam(target) !== aTeam) {
    const dc = res.dc || 10, r = roll(20), m = M(target, 'spd'), ok = r + m >= dc, tn = names([target]);
    if (!ok) flag(target.id).off = true;
    return `${d} WIS save ${r}${fmt(m)} = ${r + m} vs DC ${dc}: ${ok ? `saved. ${tn} shrugs it off.` : `failed. ${tn} is thrown off: disadvantage on its next attack.`}`;
  }
  const t = selfOnly ? actor : ally;
  flag(t.id).edge = true;
  return `${d} ${names([t])} is set up: advantage on its next attack.`;
}

/** When a battle ends (however it ends), each purified Pokémon leaves a Friend Charm in the bag of the hero who purified it. */
export function giveCharms(b: Battle) {
  b.enemies.forEach(e => {
    const pc = e.purifier && /Purified/.test(e.outReason || '') ? G().chars.find(c => c.id === e.purifier) : null;
    if (!pc) return;
    delete e.purifier;
    const sp = T(e.species), name = `${sp} Charm`;
    addItemTo(pc.items, { n: name, id: 'friendcharm', fx: {} }, 1);
    const it = pc.items.find(i => i.name === name)!;
    it.summon = { species: e.species, level: Math.max(e.level, it.summon?.level || 0) };
    it.note = `Calls ${sp} (level ${it.summon.level}), the Pokémon ${nameOf(pc)} purified, into a battle. It fights on your side until that battle ends. One use: the charm is gone after.`;
    addLog(`${sp} left ${nameOf(pc)} a ${name}. Use it in a battle to call ${sp} in.`, 'item');
  });
}

/** Someone joins a battle that is already going (the DM adds them, or a Friend Charm calls them): they roll initiative
    and slot into the turn order without changing whose turn it is. */
export function joinBattle(e: Enemy) {
  const b = BT();
  if (!b || b.result) return;
  const cur = b.order[b.turn];
  const o: OrderEntry = Object.assign({ ref: 'enemy' as const, id: e.id }, initRoll(e, e.side === 'npc', 'normal'));
  b.enemies.push(e);
  b.order.push(o);
  b.order.sort(byInit);
  b.turn = b.phase === 'intro' ? 0 : Math.max(0, b.order.indexOf(cur));
  blog(`${e.name} joins the battle${e.side === 'npc' ? " on the team's side" : ''}! Initiative ${o.init}.`);
  introduceOpponent(e);
}

function introduceOpponent(e: Enemy) {
  if (e.role === 'warden') blog('Mira plants her feet. “My patrol is still out there. You’ll have to get through me.”');
  if (e.role === 'duelist') blog('Vale studies the team. “Show me how you cover each other’s weaknesses.”');
}

/** Use a Friend Charm: the purified Pokémon fights for the rest of this battle, and the hero's player takes its turns. */
export function summonFriend(user: Char, idx: number) {
  const it = user.items[idx], sm = it?.summon;
  if (!it || !sm) throw new Error('This charm is empty. Only a Pokémon you purified fills one.');
  const e = buildEnemy(sm.species, sm.level, false, 'npc');
  e.name = T(e.species);
  if (user.player) e.owner = user.player;
  takeOne(user.items, it.name);
  blog(`${nameOf(user)} holds up the ${it.name}!`);
  joinBattle(e);
}

/** A purified friend jumps in and uses its move with the caller's stats. Doesn't use the turn. */
export function callAssist(actor: Char, i: number, target: Fighter | null) {
  const a = actor.assists?.[i];
  if (!a || a.used) return;
  if (!target) throw new Error('Pick a target first.');
  let mv: Move;
  try { mv = { ...toTableMove(getMove(a.move)), ppMax: null }; } catch { mv = customMove(a.move, 'normal', 'physical', '1d8', null); }
  a.used = true;
  blog(`${nameOf(actor)} calls in ${a.name}!`);
  const res = resolveMove(actor, mv, target);
  if (res) res.actor = `${a.name} (${nameOf(actor)}'s assist)`;
  checkEnd();
}

/* ---------- Stunts: anything a player dreams up ---------- */
/** In plain words, for players who don't know the dice terms. */
const ADV = 'rolls the d20 twice and keeps the higher number (advantage)';
/** How hard the DM says a stunt is, and what pulling it off is worth on the next attack. Failing gives disadvantage. */
export const STUNTS: Record<string, { n: string; dc: number; flag: string; win: string; plain: string }> = {
  easy: { n: 'Easy', dc: 10, flag: 'edge', win: 'advantage', plain: `${ADV}` },
  tricky: { n: 'Tricky', dc: 13, flag: 'power', win: 'advantage and +1d6 damage', plain: `${ADV}, and if it hits it deals 1d6 extra damage` },
  wild: { n: 'Wild', dc: 16, flag: 'wild', win: 'advantage and +2d6 damage', plain: `${ADV}, and if it hits it deals 2d6 extra damage` },
};
/** The same for a failed stunt. */
export const STUNT_FAIL = 'rolls the d20 twice and keeps the lower number (disadvantage)';
/** The foe's stats a stunt can try to lower, instead of setting up the next attack. */
export const STUNT_EFFECTS = ['def', 'spd', 'atk', 'acc'];
/** The foe a stat stunt is aimed at, if there is a standing one. */
function stuntFoe(b: Battle, st: NonNullable<Battle['stunt']>) {
  const me = b.order.find(x => x.id === st.id), t = b.order.find(x => x.id === st.target), foe = t ? bGet(t) : null;
  return st.effect && STUNT_EFFECTS.includes(st.effect) && me && t && foe && !isOut(foe) && sideOf(t) !== sideOf(me) ? foe : null;
}
/** What rides on a ruled stunt, in short plain words. Shown before the roll, so nobody is surprised. */
export function stuntStakes(b: Battle) {
  const st = b.stunt!, L = STUNTS[st.level!], o = b.order.find(x => x.id === st.id), a = o ? bGet(o) : null, who = a ? nameOf(a) : 'The hero', foe = stuntFoe(b, st);
  if (foe) return { win: `${nameOf(foe)}'s ${STAGE_NAME[st.effect!]} drops by ${st.level === 'wild' ? 2 : 1}`, fail: `${nameOf(foe)} gets fired up: its Attack rises by 1` };
  return { win: `${who}'s next attack ${L.plain}`, fail: `${who}'s next attack ${STUNT_FAIL}` };
}
/** Roll the stunt the DM approved: an ability check against its difficulty. The player taps Roll (or the DM does it for
    them, or types in real dice). It doesn't use the turn. A natural 20 always works and a natural 1 never does. */
export function resolveStunt(typed?: number) {
  const b = BT(), st = b?.stunt, L = st?.level ? STUNTS[st.level] : null, o = b?.order.find(x => x.id === st?.id);
  if (!b || !st || !L || !o || !controls(o)) return;
  const actor = bGet(o), real = isDM() && typed != null; // only the DM can enter a d20 rolled at the table
  if (!actor || isOut(actor)) { delete b.stunt; return; }
  const who = nameOf(actor), stat = st.stat as Parameters<typeof M>[1], d = real ? typed! : roll(20), m = M(actor, stat), ok = d !== 1 && (d === 20 || d + m >= L.dc);
  const foe = stuntFoe(b, st), stakes = stuntStakes(b), story = (ok ? st.win : st.fail) || `${who} tried it: “${st.text}”`;
  let full = '';
  if (foe) {
    const sf = ok ? { by: st.level === 'wild' ? -2 : -1, stats: [st.effect!] } : { by: 1, stats: ['atk'] };
    const moved = shiftStages(foe, sf);
    if (moved.includes("can't go any")) full = ' ' + moved;
  }
  delete b.stunt;
  Object.assign(flag(actor.id), foe ? {} : ok ? { [L.flag]: true } : { off: true }, { stunted: true });
  const res: AttackResult = { id: uid(), actor: who, actorSide: 'team', target: foe ? nameOf(foe) : who, move: 'a stunt', moveType: typesOf(actor)[0] || 'normal', status: true, stunt: true,
    save: `${story} ${ok ? '✅ It worked!' : '❌ It failed!'} (${d + m} vs ${L.dc}${real ? ', real dice' : ''}) ${full ? full.trim() : (ok ? stakes.win : stakes.fail) + '.'} Now pick a move.` };
  blog(`${who} tries a stunt. ${res.save}`);
  b.last = res;
}

/** A first guess at which ability a stunt uses, from its wording. The player can change it, and so can the DM. */
const STUNT_WORDS: [RegExp, string][] = [
  [/taunt|distract|charm|intimidat|roar|bluff|convinc|inspir|shout|scare|cheer|sing|mock|flatter/i, 'heart'],
  [/flip|jump|leap|dodge|spin|dash|slide|climb|swing|vault|sneak|dart|weav|balanc|somersault|cartwheel|sprint|tumble/i, 'spe'],
  [/smash|slam|lift|throw|push|shove|charge|crush|break|punch|drag|wrestl|\bram\b|hurl|rip/i, 'atk'],
  [/endur|brace|withstand|hold on|block|grit|shrug|tough it/i, 'def'],
  [/trick|plan|\baim|calculat|study|outsmart|trap|angle|ricochet|bounce off|\brig\b|feint/i, 'spa'],
  [/sense|notice|focus|calm|listen|watch|predict|\bfeel|wait for|read (its|the|their)/i, 'spd'],
];
export const guessStat = (text: string) => STUNT_WORDS.find(([re]) => re.test(text))?.[1] || null;

/** One-shot effects waiting on a fighter, in words, so everyone can see what its next move (or the next hit on it) will do. */
export function pendingFx(x: Fighter): { t: string; good: boolean }[] {
  const f = BT()?.flags?.[x.id] || {}, out: { t: string; good: boolean }[] = [];
  const insp = x.kind !== 'enemy' && !!x.inspired;
  if (f.wild) out.push({ t: 'Next attack: advantage and +2d6', good: true });
  else if (f.power) out.push({ t: 'Next attack: advantage and +1d6', good: true });
  else if (f.edge || insp) out.push({ t: 'Next attack: advantage', good: true });
  if (f.steady) out.push({ t: 'Next attack: +2 to hit', good: true });
  if (f.off) out.push({ t: 'Next attack: disadvantage', good: false });
  if (f.protect) out.push({ t: 'Blocks the next attack on it', good: true });
  if (f.guard) out.push({ t: 'Next hit on it is halved', good: true });
  if (f.flash) out.push({ t: 'Fire moves +1d6', good: true });
  if (f.recharge) out.push({ t: 'Loses its next turn', good: false });
  if (f.laser) out.push({ t: 'Next attack crits', good: true });
  if (f.critUp) out.push({ t: 'Crits on 19–20', good: true });
  return out;
}

/** The status a status move inflicts, from its name or its text (Thunder Wave: paralysis). Not hazards like Toxic Spikes. */
export function statusOf(mv: Pick<Move, 'name' | 'desc'>): Status | null {
  const known = STATUS_MOVES[mv.name];
  if (known) return known;
  const d = mv.desc || '';
  if (/switch-in|User sleeps/i.test(d)) return null;
  return /^Paralyzes/i.test(d) ? 'paralysis' : /^(Badly )?Poisons/i.test(d) ? 'poison' : /^Burns/i.test(d) ? 'burn'
    : /fall asleep|to sleep/i.test(d) ? 'sleep' : /^Confuses|confuses it|become confused/i.test(d) ? 'confusion' : null;
}
/** Who a status move reaches: every other Pokémon ("adjacent Pokemon"), every foe ("foe(s)"), or just its target. */
const statusArea = (d: string): 'all' | 'foes' | undefined => (/adjacent Pok[eé]mon|adjacent Pkmn/i.test(d) ? 'all' : /\bfoes\b|foe\(s\)/i.test(d) ? 'foes' : undefined);
/** Share of max HP a move costs its user (Belly Drum 50%, Clangorous Soul 33%, Fillet Away 1/2). */
const hpCost = (d: string) => { const m = /loses (\d+)% (?:of its )?max HP/i.exec(d); return m ? +m[1] / 100 : /for 1\/2 user's max HP/i.test(d) ? 0.5 : 0; };
/** Every stat change a status move's text describes. "Lowers Def, SpD by 1; raises Atk, SpA, Spe by 2." (Shell Smash) gives two;
    "-1 Spe, +1 Atk, +1 Def" (Curse) three; "Maximizes Attack" (Belly Drum) +3. A change with no one named goes to the user when
    the text names no target or foe; otherwise a drop goes to the target. */
export function statChanges(d: string): { who: 'self' | 'foes' | 'target'; by: number; stats: string[] }[] {
  d = d.replace(/Sp\. ?Atk/g, 'SpA').replace(/Sp\. ?Def/g, 'SpD'); // the period in "Sp." would end a sentence
  const out: { who: 'self' | 'foes' | 'target'; by: number; stats: string[] }[] = [], aimed = /target|foe/i.test(d);
  const whoOf = (seg: string, by: number) => (/user/i.test(seg) ? 'self' : /foe\(s\)|foes/i.test(seg) ? 'foes' : /target/i.test(seg) ? 'target' : by < 0 && aimed ? 'target' : 'self') as 'self' | 'foes' | 'target';
  // "Raises the user's Attack and Speed by 1", "Lowers Def, SpD by 1; raises Atk, SpA, Spe by 2"
  for (const m of d.matchAll(/(Raises|Lowers)\b([^.;]*?) by (\d)/gi)) {
    const by = (/raise/i.test(m[1]) ? 1 : -1) * +m[3], stats = stageKeys(m[2]);
    if (stats.length) out.push({ who: whoOf(m[2] || d, by), by, stats });
  }
  // "+1 to all stats", "-1 Spe, +1 Atk, +1 Def", "+2 Attack, Sp. Atk, Speed", "User +1 Atk, Spe", "Def +2"
  if (!out.length) {
    const STAT = '(?:Attack|Atk|Defense|Def|Sp\\. ?Atk|Sp\\. ?Def|SpA|SpD|Speed|Spe|accuracy|evasion)';
    for (const m of d.matchAll(new RegExp(`([+-])(\\d) (to all stats|${STAT}(?:(?:, | and )${STAT}(?![+-]))*)`, 'gi'))) {
      const by = (m[1] === '+' ? 1 : -1) * +m[2], stats = stageKeys(m[3]);
      if (stats.length) out.push({ who: whoOf(d.slice(0, m.index), by) === 'target' ? 'target' : 'self', by, stats });
    }
    for (const m of d.matchAll(new RegExp(`(${STAT}) ([+-])(\\d)`, 'gi'))) out.push({ who: 'self', by: (m[2] === '+' ? 1 : -1) * +m[3], stats: stageKeys(m[1]) });
  }
  if (/Maximizes Attack/i.test(d)) out.push({ who: 'self', by: 6, stats: ['atk'] });
  return out.filter(c => c.stats.length);
}

/* ---------- Abilities a player triggers ---------- */
/** The ability button for a hero, or null when its ability works on its own (Sturdy, Flash Fire…). */
export function abilityInfo(x: Fighter) {
  if (x.kind === 'enemy') return null;
  const hb = x.homebrew?.state === 'approved' ? x.homebrew : null, ab = abilityOf(x);
  if (!hb && (!ab || ABILITY_RULES[ab])) return null;
  const max = 1 + treeFx(x, 'uses'), spent = BT()?.uses?.[x.id] || 0;
  return { name: hb ? hb.name : T(ab), desc: hb?.desc || '', fx: hb?.fx, used: spent >= max, left: max - spent };
}
/** Trigger the acting hero's ability: it resolves itself, once per battle (more with skill-tree entries), and doesn't use the turn.
    One without a chosen effect gives advantage on the next attack. Throws (changing nothing) if it can't be used. */
export function triggerAbility(actor: Fighter, target: Fighter | null) {
  const info = abilityInfo(actor), bt = BT();
  if (!info || !bt) return;
  const who = nameOf(actor), fx = info.fx;
  const res: AttackResult = { id: uid(), actor: who, actorSide: 'team', target: who, move: info.name, moveType: typesOf(actor)[0] || 'normal', status: true, ability: true };
  if (info.used) throw new Error(`${info.name} was already used this battle.`);
  if (!fx) { flag(actor.id).edge = true; res.save = `${info.desc} ${who} is fired up: advantage on its next attack.`.trim(); }
  else {
    if (fx.kind === 'status') {
      if (!target || isOut(target) || onTeam(target) === onTeam(actor)) throw new Error('Pick a foe as the target first.');
      res.target = nameOf(target);
      res.dc = 8 + prof(actor.level) + Math.max(M(actor, 'atk'), M(actor, 'spa'));
      res.save = saveVs(target, fx.status || 'burn', res.dc);
    } else if (fx.kind === 'heal') {
      const t = target && !isOut(target) && onTeam(target) === onTeam(actor) ? target : actor, amt = rollDice('2d6') + prof(actor.level), before = t.hpCur;
      t.hpCur = Math.min(hpMaxOf(t), t.hpCur + amt);
      res.target = nameOf(t);
      res.targetId = t.id;
      res.heal = t.hpCur - before;
      res.save = `${nameOf(t)} heals ${res.heal} HP.`;
    } else if (fx.kind === 'power') { flag(actor.id).power = true; res.save = `${who}'s next attack rolls with advantage and deals +1d6 damage.`; }
    else { flag(actor.id).guard = true; res.save = `The next hit on ${who} deals half damage.`; }
  }
  (bt.uses ||= {})[actor.id] = (bt.uses[actor.id] || 0) + 1;
  blog(`${who} used its ability, ${info.name}! ${res.save}`);
  if(res.heal)healed(bt,actor,res.heal);
  bt.last = res;
}

/** The move of last resort, as in the games: for a fighter with no damaging move that has PP left. */
export const struggle = () => customMove('struggle', 'typeless', 'physical', '1d8', null, 'Used when no other move can hit.');

/** An area move (Earthquake, Surf, Rock Slide), D&D style: no attack roll; everyone caught makes a DEX save against the
    move's DC. Fail: full damage and the move's extra effects; success: half. Damage is rolled once for everyone. */
function resolveArea(actor: Fighter, mv: Move, tr: MoveTraits, res: AttackResult, fld: ReturnType<typeof fieldFor>, manual: { d20: number; dmg?: number } | undefined, record: () => AttackResult, only?: Fighter) {
  const bt = BT()!, who = nameOf(actor), aTeam = onTeam(actor), key = mv.cls === 'physical' ? 'atk' : 'spa', ab = abilityOf(actor);
  const dc = 8 + prof(actor.level) + M(actor, key), stab = typesOf(actor).includes(mv.type);
  let base = (manual?.dmg != null ? manual.dmg : rollDice(moveDice(actor, mv, only || null))) + M(actor, key) + (stab ? prof(actor.level) : 0) + heldDmg(actor, mv) + fld.dmg + stageOf(actor, key) + treeFx(actor, 'dmg');
  if (ab === 'rock-head' && mv.cls === 'physical') base += 2;
  base = Math.max(1, base + fieldDamage(bt,mv.type) + (shadowAura(bt,actor.id) ? 2 : 0));
  // `only`: the second turn of a two-turn move, which always lands on its one target (a DEX save halves it).
  const caught = only ? [only].filter(x => !isOut(x)) : bt.order.map(o => bGet(o)).filter((x): x is Fighter => !!x && x.id !== actor.id && !isOut(x) && (tr.area === 'all' || onTeam(x) !== aTeam));
  // Only reorder this attack's recipients, never initiative. A guarded or immune foe still skips damage.
  if(bt.burst && actor.kind!=='enemy')caught.sort((x,y)=>Number(shadowAura(bt,y.id))-Number(shadowAura(bt,x.id)));
  const each: Record<string, number> = {}, lines: string[] = [];
  caught.forEach(t => {
    const tn = nameOf(t), tab = abilityOf(t), f = bt.flags?.[t.id] || {};
    if (f.vanish) { lines.push(`${tn} is out of reach.`); return; }
    if (f.protect) { flag(t.id).protect = false; lines.push(`${tn} protected itself.`); return; }
    let eff = effectiveness(mv.type, t);
    if (tab === 'flash-fire' && mv.type === 'fire') { eff = 0; flag(t.id).flash = true; }
    if (ab === 'mold-breaker' && eff === 0.5) eff = 1;
    if (eff === 0) { each[tn] = 0; lines.push(`${tn} isn't affected.`); return; }
    const r = roll(20), m = M(t, 'spe'), saved = r + m >= dc;
    let dmg = eff === 0 ? 0 : Math.max(1, Math.floor((saved ? Math.floor(base / 2) : base) * eff));
    if (dmg > 0 && !aTeam && t.kind !== 'enemy') dmg = Math.max(1, Math.round(dmg * diff().dmg));
    if (dmg > 0 && f.guard) { dmg = Math.max(1, Math.floor(dmg / 2)); flag(t.id).guard = false; }
    dmg=tacticsDamage(bt,actor,t,mv,dmg,standingHeroes(bt),s=>lines.push(s));
    if (dmg >= t.hpCur && t.hpCur > 1 && tab === 'sturdy' && !flag(t.id).sturdy) { dmg = t.hpCur - 1; flag(t.id).sturdy = true; }
    if(dmg>=t.hpCur && t.hpCur>1 && heldFx(t).sash && !t.sashUsed && t.hpCur===hpMaxOf(t)){
      dmg=t.hpCur-1;t.sashUsed=true;totals(bt,t).saves++;gearPulse(bt,t,'held','Survived at 1 HP');
    }
    t.hpCur = Math.max(0, t.hpCur - dmg);
    markDefeat(bt,actor,t);
    let note = '';
    if (dmg > 0 && !saved && t.hpCur > 0) {
      const side = !t.status ? sideStatus(mv.desc) : null;
      if (side && roll(100) <= side.pct) note += ' ' + saveVs(t, side.st, dc);
      if (tr.stat && tr.stat.who === 'target' && roll(100) <= tr.stat.pct) note += ' ' + shiftStages(t, tr.stat);
      if (tr.flinch && roll(100) <= tr.flinch) { flag(t.id).off = true; note += ` ${tn} flinched: disadvantage on its next attack.`; }
    }
    if (dmg > 0 && mv.type === 'fire' && t.status === 'freeze') t.status = null;
    each[tn] = dmg;
    lines.push(`${tn}: DEX save ${r}${fmt(m)} = ${r + m}, ${saved ? 'saved, half damage' : 'failed'}: ${eff === 0 ? 'no effect' : `−${dmg}`}${eff > 1 ? ', super effective' : eff > 0 && eff < 1 ? ', not very effective' : ''}.${note}`);
    knockout(t, actor);
  });
  if (tr.stat && tr.stat.who === 'self' && roll(100) <= tr.stat.pct) lines.push(shiftStages(actor, tr.stat));
  if (/The user faints/i.test(mv.desc)) { actor.hpCur = 0; lines.push(`${who} faints from the blast.`); knockout(actor, null); }
  else if (/User loses 50% max HP/i.test(mv.desc)) { const l = Math.ceil(hpMaxOf(actor) / 2); actor.hpCur = Math.max(0, actor.hpCur - l); lines.push(`${who} loses ${l} HP.`); knockout(actor, null); }
  const hitNames = Object.keys(each);
  Object.assign(res, { hit: true, area: tr.area, dc, each, lines, dmg: hitNames.reduce((a, n) => a + each[n], 0), target: hitNames.join(', ') || res.target, ko: caught.some(isOut) });
  blog(`${who} used ${T(mv.name)} on ${only ? nameOf(only) : tr.area === 'all' ? 'everyone around it' : 'every foe'} (DEX save DC ${dc}). ${lines.join(' ')}`);
  return record();
}

/** A one-hit KO move (Fissure, Guillotine, Horn Drill, Sheer Cold), D&D style: the target makes a CON save or faints.
    A boss or Gatekeeper that fails loses half its HP instead. Fails on a higher-level target, a Sturdy one, and (Sheer Cold) Ice types. */
function resolveOhko(actor: Fighter, mv: Move, target: Fighter, res: AttackResult, record: () => AttackResult) {
  const who = nameOf(actor), tn = nameOf(target), bt = BT(), dc = 8 + prof(actor.level) + M(actor, mv.cls === 'physical' ? 'atk' : 'spa');
  Object.assign(res, { status: true, ohko: true, dc, hit: false });
  const no = target.level > actor.level ? `${tn} is a higher level` : /non-Ice/i.test(mv.desc) && typesOf(target).includes('ice') ? `${tn} is an Ice type`
    : abilityOf(target) === 'sturdy' ? `${tn} is Sturdy` : effectiveness(mv.type, target) === 0 ? `${T(mv.type)} moves don't affect ${tn}`
    : bt?.flags?.[target.id]?.vanish ? `${tn} is out of reach` : '';
  if (no) res.save = `It fails: ${no}.`;
  else if (bt?.flags?.[target.id]?.protect) { flag(target.id).protect = false; res.save = `${tn} protected itself.`; }
  else {
    const r = roll(20), m = M(target, 'def'), saved = r + m >= dc, big = target.kind === 'enemy' && (target.boss || target.gatekeeper);
    let out = `CON save ${r}${fmt(m)} = ${r + m} vs DC ${dc}: `;
    if (saved) out += `saved. ${tn} holds on.`;
    else if (big) { const d = Math.ceil(target.hpCur / 2); target.hpCur -= d; Object.assign(res, { hit: true, dmg: d }); out += `failed. ${tn} is too strong to fall in one blow and loses ${d} HP.`; }
    else { Object.assign(res, { hit: true, dmg: target.hpCur }); target.hpCur = 0; out += `failed. ${tn} is knocked out in one blow!`; knockout(target, actor); }
    res.save = out;
  }
  Object.assign(res, { ko: target.hpCur <= 0, hpLeft: target.hpCur, hpMax: hpMaxOf(target) });
  blog(`${who} used ${T(mv.name)} on ${tn}. ${res.save}`);
  return record();
}

/** The DM can apply one role to any opposing species. */
export type EncounterRole = 'wild' | 'alpha' | 'warden' | 'duelist';

export const encounterRoles = {
  wild: ['Wild', 'Standard opponent'],
  alpha: ['Alpha', '50% extra HP. Presses wounded targets.'],
  warden: ['Mira · Warden', 'Protects her patrol. Can use Recover twice.'],
  duelist: ['Vale · Duelist', 'Hunts type weaknesses. Carries a draining attack.'],
} as const;

export function specialize(e: Enemy, role: EncounterRole) {
  if (e.side !== 'enemy' || role === 'wild' || e.role) return e;
  e.role = role;
  if (role === 'alpha') {
    e.hpCur = e.hpMax = Math.round(e.hpMax * 1.5);
    e.name = 'Alpha ' + e.name;
  } else {
    const skill = toTableMove(getMove(role === 'warden' ? 'recover' : 'giga-drain'));
    skill.ppMax = skill.ppCur = role === 'warden' ? 2 : 3;
    e.moves = [skill, ...e.moves.filter(m => m.name !== skill.name).sort((a,b) => Number(!!b.dice) - Number(!!a.dice))].slice(0,4);
    e.name = role === 'warden' ? 'Mira' : 'Vale';
  }
  return e;
}

// Score legal move/target pairs without rolling dice or mutating the battle.
export function chooseTactic(actor: Fighter, targets: Fighter[], allies: Fighter[], mode: NonNullable<Battle['tactics']>, locked?: Move) {
  const enemy = actor.kind === 'enemy' ? actor : undefined;
  const ready = actor.moves.filter(m => m.ppMax == null || m.ppCur > 0);
  const attacks = locked ? [locked] : ready.filter(m => m.dice);
  const hard = mode === 'hard';
  const options = attacks.flatMap(m => {
    const tr = moveTraits(m);
    const estimate = (x: Fighter) => {
      if (BT()?.flags?.[x.id]?.vanish || (m.type === 'fire' && abilityOf(x) === 'flash-fire')) return 0;
      const dice = /^(\d+)d(\d+)([+-]\d+)?/.exec(moveDice(actor,m,x) || '');
      const base = dice ? Number(dice[1]) * (Number(dice[2])+1)/2 + Number(dice[3] || 0) : 1;
      const bonus = typesOf(actor).includes(m.type) ? prof(actor.level) : 0;
      const hit = toHit(actor,m,x);
      const chance = tr.sure ? 1 : tr.area ? .8 : Math.min(.95, Math.max(.05,(21+hit.bonus-hit.def)/20));
      const hits = tr.hits ? (tr.hits[0]+tr.hits[1])/2 : 1;
      const damage = (base+bonus)*effectiveness(m.type,x)*hits;
      const finish = hard && damage >= x.hpCur ? 10 : 0;
      return (Math.min(x.hpCur,damage)+finish)*chance;
    };
    const splash = tr.area ? targets.reduce((sum,x)=>sum+estimate(x),0) : 0;
    const risk = tr.area === 'all' ? allies.reduce((sum,x)=>sum+estimate(x),0) : 0;
    return targets.map(t => {
      const value = tr.area ? splash : estimate(t);
      let score = value - risk*(hard || enemy?.role === 'warden' ? 1.5 : .7);
      if (tr.charge) score *= .6;
      if (hard || enemy?.role === 'duelist') {
        score += Math.min(hpMaxOf(actor)-actor.hpCur, value*(tr.drain || 0));
        score -= value*(tr.recoil || 0)*(actor.hpCur < hpMaxOf(actor)/3 ? 2 : 1);
      }
      if (enemy?.role === 'alpha' || hard) score *= 1 + .4*(1-t.hpCur/hpMaxOf(t));
      if (enemy?.role === 'duelist') score *= Math.min(2,effectiveness(m.type,t));
      if (enemy?.focus === t.id && effectiveness(m.type,t)>=1 && !hard) score += 50;
      return {m,t,score,value};
    });
  }).filter(o=>o.value>0).sort((a,b)=>b.score-a.score);
  const best = options[0];
  if (mode === 'easy' && best) return options[roll(options.length)-1];
  const pulse=ready.find(m=>!m.custom && m.name==='rally-pulse');
  if(!locked && pulse && mode!=='easy' && [actor,...allies].filter(x=>!isOut(x)&&x.hpCur<=hpMaxOf(x)*.7).length>=2)return {m:pulse,t:actor};
  const heal = ready.find(m=>['recover','roost','soft-boiled','slack-off','milk-drink'].includes(m.name));
  if (!locked && heal && mode !== 'easy' && actor.hpCur <= hpMaxOf(actor)*(hard ? .45 : .3)
      && (!best || best.score < hpMaxOf(actor)*.45)) return {m:heal,t:actor};
  return best || {m: locked || struggle(), t:targets[0]};
}

export function autoTurn() {
  const b = BT();
  if (!b || b.result || b.phase!=='fight' || b.paused || b.surge) return;
  const cur = b.order[b.turn];
  const actor = bGet(cur);
  if (!actor || isOut(actor)) { nextTurn(); return; }
  const side = sideOf(cur), targets = b.order.filter(o => sideOf(o) !== side && !isOut(bGet(o))).map(o => bGet(o)!) as Fighter[];
  if (!targets.length) { checkEnd(); return; }
  // Turn 2 of Dig, Fly, Solar Beam: strike the same target (or any foe still standing).
  const ch = b.charge?.[actor.id], chMv = ch && actor.moves.find(m => m.name === ch.move), lk = b.lock?.[actor.id], lkMv = lk && actor.moves.find(m => m.name === lk.move);
  if (ch && chMv) {
    const was = bGet(b.order.find(o => o.id === ch.target));
    resolveMove(actor, chMv, was && !isOut(was) ? was : targets[0]);
    checkEnd();
    nextTurn();
    return;
  }
  const allies = b.order.filter(o => o.id !== actor.id && sideOf(o) === side && !isOut(bGet(o))).map(o => bGet(o)!);
  const {m,t} = chooseTactic(actor, side === 'team' ? [targets[roll(targets.length)-1]] : targets, allies, side === 'enemy' ? b.enraged?.includes(actor.id) && b.tactics!=='easy' ? 'hard' : b.tactics || 'normal' : 'normal', lkMv || undefined);
  resolveMove(actor, m, t);
  checkEnd();
  nextTurn();
}

/** First form of a Pokémon's evolution line, e.g. Lucario → riolu. */
const lineRoot = (species: string) => { let r = species.toLowerCase().replace(/[^a-z0-9]/g, ''); for (let i = 0; i < 4 && prevoOf(r); i++) r = prevoOf(r)!; return r; };

/** Chapter 1's graduation spar: Team Razorwind at the players' levels, each rival going after the player it chose. */
export function startRivalSpar() {
  if(!isDM())return;
  const s = G(), party = rivalParty();
  if (!party.length) throw new Error('Add the team first.');
  const enemies = buildRivals(CAST.filter(c => c.team === 'rivals').map(c => c.id));
  s.world.sparDone = true;
  startBattle(party.map(c => c.id), enemies, null, 'normal', 'The graduation spar! Team Razorwind steps into the ring, and each rival has already picked a target.');
  addLog('The graduation spar against Team Razorwind begins!');
}

/** The species a Pokémon reaches by this level through level-up evolutions (Rookidee → Corvisquire at 4 → Corviknight at 8). */
export function grownSpecies(species: string, level: number) {
  let sp = species;
  for (let i = 0; i < 3; i++) {
    const t = getEvos(sp).targets.find(x => x.minLevel && x.minLevel <= gameLvl(level));
    if (!t) break;
    sp = t.name;
  }
  return sp;
}

const rivalParty = () => { const t = G().chars.filter(c => !c.reserve), p = t.filter(c => c.player); return p.length ? p : t; };
/** Team Razorwind members as fighters: same level as the player each one chose, hero-grade HP, smart moves. */
export function buildRivals(ids: string[]): Enemy[] {
  const s = G(), party = rivalParty();
  const avg = party.length ? Math.max(1, Math.round(party.reduce((t, c) => t + c.level, 0) / party.length)) : 1;
  return CAST.filter(c => ids.includes(c.id)).map(r => {
    const mark = party.find(c => lineRoot(c.species) === r.rivalOf);
    // Rivals train too: at the hero's level they have evolved as far as level-ups take them.
    const lvl = mark?.level ?? avg, sp = grownSpecies(r.species, lvl);
    const e = buildEnemy(sp, lvl, false, 'enemy');
    e.name = `${r.name} (${T(sp)})`;
    e.rival = true;
    if (mark) {
      e.focus = mark.id;
      // Same strength as the Pokémon they chose: scale base stats up to its stat total (Rookidee vs Hawlucha is otherwise no contest).
      const total = (x: { base: Record<string, number> }) => Object.values(x.base).reduce((t, v) => t + v, 0);
      const k = Math.min(2.5, Math.max(1, total(mark) / total(e)));
      // Offence and speed scale fully; HP and defences only by the square root, so fights stay short.
      Object.keys(e.base).forEach(key => { (e.base as Record<string, number>)[key] = Math.round((e.base as Record<string, number>)[key] * (['atk', 'spa', 'spe'].includes(key) ? k : Math.sqrt(k))); });
    }
    // A rival trained as hard as its target: it gets the same lift (or drop) the hero's rolled stats gave.
    if (mark) (['atk', 'def', 'spa', 'spd', 'spe'] as const).forEach(key => { e.bonus[key] = rolledEdge(mark, key); });
    // Fellow graduates: they get the same HP formula as the heroes, so it's an even fight.
    e.hpMax = e.hpCur = maxHP({ ...e, kind: undefined } as unknown as Char) + Math.min(2,s.world.rematches||0);
    s.world.met[r.id] = true;
    return e;
  });
}
