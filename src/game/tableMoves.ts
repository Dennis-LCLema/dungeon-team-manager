// Only override catalogue moves. Resolve by saved slug as well as on first learn.
import type {Move} from './types';

const pivot='After dealing damage, gain advantage on your next attack.';
const rally='Set up yourself or an ally for advantage on their next attack.';
const scatter='The target makes a WIS save or has disadvantage on its next attack.';
const rules:Record<string,string>={
  'u-turn':pivot,'volt-switch':pivot,'flip-turn':pivot,
  teleport:'Protects the user from the next attack before its next turn.',
  'chilly-reception':"Raises the user's Sp. Def by 1.",
  'parting-shot':"Lowers the target's Attack and Sp. Atk by 1.",
  'baton-pass':rally,'hold-hands':rally,celebrate:rally,'happy-hour':rally,
  splash:"Raises the user's evasion by 1.",
  roar:scatter,whirlwind:scatter,'mean-look':scatter,block:scatter,'spider-web':scatter,
  spikes:"Lowers all foes' Defense by 1.",
  'stealth-rock':"Lowers all foes' Sp. Def by 1.",
  'sticky-web':"Lowers all foes' Speed by 1.",
  'toxic-spikes':'Poisons all foes on a failed save.',
  'circle-throw':'30% chance to make the target flinch.',
  'dragon-tail':'30% chance to make the target flinch.'
};
export function tableEffect(m:Pick<Move,'name'|'custom'>){
  return !m.custom && Object.hasOwn(rules,m.name)?rules[m.name]:undefined;
}
export const pivots=(m:Move)=>tableEffect(m)===pivot;
export const rallies=(m:Move)=>tableEffect(m)===rally;
export const scatters=(m:Move)=>tableEffect(m)===scatter;
