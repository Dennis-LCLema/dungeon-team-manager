import type { Battle, Fighter, Move } from './types';

export function shadowAura(b:Battle|null,id:string){
  return !!b?.enraged?.includes(id) && !b.brokenAuras?.includes(id);
}

export const conditions = {
  rain: 'Rain · Water +2, Fire −2 damage',
  sun: 'Sun · Fire +2, Water −2 damage',
  dark: 'Darkness · −2 to attack rolls except Dark and Ghost',
  rocky: 'Rocky ground · Rock and Ground +2 damage',
};
export const pairs:Record<string,string> = {water:'electric', fire:'flying', grass:'fire', ice:'fighting', ground:'rock',
  normal:'fighting', electric:'steel', flying:'ice', fighting:'ground', poison:'psychic',
  psychic:'ghost', bug:'poison', rock:'water', ghost:'dark', dark:'fairy', fairy:'dragon',
  dragon:'normal', steel:'electric'};
export function fieldDamage(b: Battle | null, type: string) {
  if (b?.weather==='rocky') return ['rock','ground'].includes(type) ? 2 : 0;
  const wet = b?.weather==='rain' ? 1 : b?.weather==='sun' ? -1 : 0;
  return type==='water' ? 2*wet : type==='fire' ? -2*wet : 0;
}
export function linked(b:Battle | null, actor:Fighter, target:Fighter, mv: Move) {
  const prev=b?.combo;
  return !!(b && prev && b.round-prev.round<=1 && prev.target===target.id && prev.actor!==actor.id &&
    actor.kind!=='enemy' && pairs[prev.type]===mv.type);
}
