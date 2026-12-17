// Pokédex data (public/dex.json and public/dexinfo.json, served beside the page).
import {tableEffect} from './tableMoves';
import { indexNames, slug, toID } from '../lib/util';
import type { EvoTarget, Move, MoveClass, Stats } from './types';

export interface DexSpecies {
  n: string; t: string[]; b: number[]; a: string[]; l: [string, number][]; e: string[]; g: number;
  v?: [number | null, string?, string?, string?];
}
/** Mega form: [name, types, base stats, ability, stone]. */
export type MegaForm = [string, string[], number[], string, string?];
export interface Dex {
  s: Record<string, DexSpecies>;
  m: Record<string, [string, string, MoveClass, number, number, string]>;
  mg?: Record<string, MegaForm[]>;
}
export interface DexInfo { s: Record<string, [string?, string?, number?, number?]>; a: Record<string, string>; aId: Record<string, [string, string]> }

export const LVL_RATIO = 5;
let DEX: Dex | null = null;
let dexPromise: Promise<Dex> | null = null;

export const dex = (): Dex => {
  if (!DEX) throw new Error('The Pokédex is still loading.');
  return DEX;
};
export const dexReady = () => !!DEX;
/** Homebrew moves, made for this campaign: [name, type, class, power, PP, description] and the rarity of each one's TM.
    The description is written the way the Pokédex writes its own, because the battle engine reads the effect from it. */
export const HOMEBREW: Record<string, { m: Dex['m'][string]; r: string }> = {
  silkrush: {r:'c',m:['Silk Rush','bug','physical',40,20,'Hits twice.']},
  frostchime: {r:'u',m:['Frost Chime','ice','special',65,15,'20% chance to freeze the target.']},
  stormrelay: {r:'u',m:['Storm Relay','electric','special',60,15,'30% chance to paralyze the target.']},
  dustwave: {r:'r',m:['Dust Wave','ground','physical',75,10,'Hits all adjacent foes.']},
  shadehook: {r:'r',m:['Shade Hook','ghost','physical',80,10,'Traps and damages the target for 4-5 turns.']},
  skyneedle: {r:'u',m:['Sky Needle','flying','physical',65,15,'High critical hit ratio.']},
  venomthread: {r:'u',m:['Venom Thread','poison','special',65,15,'30% chance to poison the target.']},
  ironvow: {r:'u',m:['Iron Vow','steel','status',0,10,"Raises the user's Defense and Sp. Def by 1."]},
  rallypulse: {r:'r',m:['Rally Pulse','fighting','status',0,5,'Heals all allies by 1/4 of max HP.']},
  nightveil: {r:'u',m:['Night Veil','dark','status',0,10,"Lowers all foes' accuracy by 1."]},
  emberdash: { r: 'c', m: ['Ember Dash', 'fire', 'physical', 45, 20, 'A burning sprint that strikes before the foe can blink. Usually goes first.'] },
  rootsnare: { r: 'c', m: ['Root Snare', 'grass', 'physical', 40, 15, 'Roots burst from the floor and hold on. Traps and damages the target for 4-5 turns.'] },
  echohowl: { r: 'u', m: ['Echo Howl', 'normal', 'special', 70, 15, 'A howl that bounces off the Labyrinth walls. 30% chance to make the target flinch.'] },
  mosslantern: { r: 'u', m: ['Moss Lantern', 'grass', 'special', 75, 15, 'Glowing moss saps the target. User recovers 50% of the damage dealt.'] },
  heartlight: { r: 'r', m: ['Heartlight', 'fairy', 'special', 90, 10, 'The warm light that opens Shadow hearts. User recovers 50% of the damage dealt.'] },
  waystonecrash: { r: 'r', m: ['Waystone Crash', 'rock', 'physical', 100, 10, 'The user drops like a falling Waystone. Has 1/4 recoil.'] },
  lumenlance: { r: 'l', m: ['Lumen Lance', 'psychic', 'special', 110, 5, 'A spear of light from Lumen Rest. High critical hit ratio.'] },
  tidalverdict: { r: 'l', m: ['Tidal Verdict', 'water', 'special', 115, 5, 'A wave that finds its target wherever it hides. This move does not check accuracy.'] },
  starfall: { r: 'g', m: ['Starfall', 'fairy', 'special', 130, 5, 'Stars rain through the cavern roof. Hits all adjacent foes.'] },
  riftbreaker: { r: 'g', m: ['Rift Breaker', 'dragon', 'physical', 150, 5, 'A blow that cracks a Red Rift shut. User cannot move next turn.'] },
};
/** For tests and tools that read dex.json themselves. */
export const setDex = (d: Dex) => { DEX = d; Object.entries(HOMEBREW).forEach(([id, h]) => { d.m[id] = h.m; });
  indexNames([...Object.values(d.s).map(x=>x.n),...Object.values(d.m).map(x=>x[0])]);
};

export function loadDex(): Promise<Dex> {
  if (!dexPromise) {
    dexPromise = fetch('dex.json')
      .then(r => { if (!r.ok) throw new Error('bad status'); return r.json(); })
      .then((j: Dex) => { setDex(j); return j; })
      .catch(() => { dexPromise = null; throw new Error('The Pokédex data did not load. Reload the page to try again.'); });
  }
  return dexPromise;
}

let INFO: DexInfo | null = null;
let infoPromise: Promise<DexInfo | null> | null = null;
export const dexInfo = () => INFO;
export function loadInfo(): Promise<DexInfo | null> {
  if (!infoPromise) {
    infoPromise = fetch('dexinfo.json')
      .then(r => { if (!r.ok) throw new Error('bad status'); return r.json(); })
      .then((j: Omit<DexInfo, 'aId'>) => {
        const aId: DexInfo['aId'] = {};
        Object.keys(j.a).forEach(k => { aId[toID(k)] = [k, j.a[k]]; });
        return (INFO = { ...j, aId });
      })
      .catch(() => { infoPromise = null; return null; });
  }
  return infoPromise;
}

export function getPokemonAny(name: string) {
  const D = dex(), sp = D.s[toID(name)];
  if (!sp) throw new Error(`No Pokémon called "${name}". Check the spelling, or make a custom Pokémon.`);
  const [hp, atk, def, spa, spd, spe] = sp.b;
  const stats: Stats = { hp, atk, def, spa, spd, spe };
  return {
    name: slug(sp.n), species: slug(sp.n), types: sp.t.slice(), stats, abilities: sp.a.map(slug),
    levelMoves: sp.l.filter(([m]) => D.m[m]).map(([m, l]) => ({ name: slug(D.m[m][0]), level: l })),
  };
}

export function describeEvo(v: DexSpecies['v']) {
  if (!v) return '';
  const [lvl, type, item, cond] = v;
  if (type === 'useItem') return 'Use ' + item;
  if (type === 'trade') return 'Trade' + (item ? ' holding ' + item : '');
  if (lvl) return 'Level ' + Math.max(1, Math.ceil(lvl / LVL_RATIO)) + (cond ? ', ' + cond : '');
  if (type === 'levelFriendship') return 'High friendship' + (cond ? ', ' + cond : '');
  return cond || 'Special level up';
}

export function getEvos(speciesName: string): { stage: number; targets: EvoTarget[] } {
  const D = dex(), sp = D.s[toID(speciesName)];
  if (!sp) return { stage: 1, targets: [] };
  return {
    stage: sp.g,
    targets: sp.e.filter(id => D.s[id]).map(id => {
      const t = D.s[id];
      return { name: slug(t.n), minLevel: (t.v && t.v[0]) || null, how: describeEvo(t.v) };
    }),
  };
}

export function getMove(name: string): Omit<Move, 'dice' | 'ppMax' | 'ppCur'> {
  const m = dex().m[toID(name)];
  if (!m) throw new Error(`No move called "${name}". Check the spelling, or add it as a custom move.`);
  return { name: slug(m[0]), type: m[1], cls: m[2], power: m[3], gamePP: m[4], desc: tableEffect({name:slug(m[0])}) ?? m[5] };
}

let PREVO: Record<string, string> | null = null;
export function prevoOf(id: string) {
  if (!PREVO) {
    PREVO = {};
    Object.entries(dex().s).forEach(([k, s]) => s.e.forEach(e => { PREVO![e] = k; }));
  }
  return PREVO[id] || null;
}
export function evoLine(id: string) {
  let root = id;
  for (let i = 0; i < 4 && prevoOf(root); i++) root = prevoOf(root)!;
  const steps: { id: string; n: string; how: string; depth: number }[] = [];
  const walk = (k: string, depth: number) => {
    const sp = dex().s[k];
    if (!sp || depth > 3) return;
    steps.push({ id: k, n: sp.n, how: depth ? describeEvo(sp.v) : '', depth });
    sp.e.forEach(e => walk(e, depth + 1));
  };
  walk(root, 0);
  return steps;
}
