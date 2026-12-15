import {AC,SAC,score,SCORE_KEYS,matchedSet,rankOf,defOf,slotOf,maxHP} from './rules';
import type {Char} from './types';
import type {ItemDef} from './data';

// Keep conditional effects and dice as text. Never roll damage during rendering.
function bonuses(c:Char){
  const weapon=defOf(c.weapon)?.fx;
  const values:Record<string,number|string>={'Max HP':maxHP(c),Guard:AC(c),'Sp. Guard':SAC(c)};
  for(const key of SCORE_KEYS)values[key.toUpperCase()]=score(c,key);
  for(const kind of ['physical','special']){
    const active=!weapon?.wCls||weapon.wCls===kind;
    const label=kind==='physical'?'Physical':'Special';
    values[label+' hit']=active?weapon?.wHit||0:0;
    values[label+' damage']=(active?weapon?.wDmg||0:0)+rankOf(c,c.weapon?.itemId)+Number(!!matchedSet(c));
    values[label+' dice']=active&&weapon?.wDie||'—';
  }
  values['Set bonus']=matchedSet(c)?'Active':'Off';
  return values;
}
export function compare(c:Char,item:ItemDef){
  const slot=slotOf(item);
  if(!slot)return [];
  const before=bonuses(c),after=bonuses({...c,[slot]:{itemId:item.id,name:item.n}});
  return Object.entries(before).filter(([key,v])=>after[key]!==v).map(([key,from])=>({key,from,to:after[key]}));
}
