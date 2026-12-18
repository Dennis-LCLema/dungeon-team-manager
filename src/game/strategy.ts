import {terrain,activateTerrain,type Feature} from './terrain';
import {shadowAura} from './tactics';
import {roll,uid} from '../lib/util';
import type {Battle,Fighter,Move,CombatTotals} from './types';
import {defOf,nameOf,heldFx,rankOf} from './rules';

export const MAX_LINK=4;
export type Plan=Feature|'front'|'back'|'brace'|'dodge'|'burst'|'ward';

export function totals(b:Battle,x:Fighter):CombatTotals{
  return (b.totals??={})[x.id]??={name:nameOf(x),damage:0,healing:0,assists:0,saves:0,blocked:0};
}
function charge(b:Battle,actor:Fighter){
  if(actor.kind==='enemy'||b.lastContributor===actor.id)return;
  b.lastContributor=actor.id;
  b.link=Math.min(MAX_LINK,(b.link||0)+1);
}
export function healed(b:Battle,x:Fighter,amount:number){
  if(amount>0 && x.kind!=='enemy'){
    totals(b,x).healing+=amount;
    charge(b,x);
  }
}
export function gearPulse(b:Battle,x:Fighter,slot:'weapon'|'armor'|'held',text:string){
  if(!x[slot])return;
  b.pulses=[...(b.pulses||[]).slice(-5),{id:uid(),actor:x.id,slot,text:nameOf(x)+' · '+x[slot].name+' · '+text,round:b.round}];
}

export function prepare(b:Battle,x:Fighter,plan:Plan,standing:Fighter[]){
  if(plan==='brace'||plan==='dodge'){
    if(b.spent?.[x.id]===b.round)throw Error('Reaction used this round.');
    (b.reaction??={})[x.id]=plan;
    return;
  }
  if(b.order[b.turn].id!==x.id || b.ask || b.stunt)throw Error('Choose before acting on your turn.');
  if(Object.hasOwn(terrain,plan))return activateTerrain(b,plan as Feature,standing);
  if(plan==='front'||plan==='back'){
    if(b.shifted?.[x.id]===b.round)throw Error('Already moved this round.');
    if(plan==='back' && !standing.some(y=>y.id!==x.id && b.rows?.[y.id]!=='back'))throw Error('Keep one teammate in front.');
    (b.rows??={})[x.id]=plan;
    (b.shifted??={})[x.id]=b.round;
    return;
  }
  if(b.link!==MAX_LINK || b.burst )throw Error('Ultimate unavailable.');
  if(plan==='burst')b.burst=true;
  else if(plan==='ward' && !b.ward?.some(id=>standing.some(c=>c.id===id)))b.ward=standing.map(y=>y.id);
  else throw Error('Unknown tactic.');
  b.link=0;
  delete b.lastContributor;
}

// Resolve after type and difficulty, before survival items. A missed attack spends no reaction.
export function tacticsDamage(b:Battle,actor:Fighter,target:Fighter,mv:Move,raw:number,standing:Fighter[],log:(s:string)=>void){
  if(raw<=0)return raw;
  const front=standing.some(c=>b.rows?.[c.id]!=='back');
  const rear=standing.some(c=>b.rows?.[c.id]==='back');
  const foe=actor.kind==='enemy' && actor.side==='enemy';
  if(!foe && actor.kind!=='enemy' && target.kind==='enemy' && target.side==='enemy'){
    if(rear && front && b.rows?.[actor.id]!=='back' && mv.cls==='physical') raw+=2;
    if(b.burst){
      delete b.burst;
      raw+=10;
      log('Team burst adds 10 damage!');
      if(shadowAura(b,target.id)){
        (b.brokenAuras??=[]).push(target.id);
        log('Aura broken! '+nameOf(target)+' loses the Shadow Surge damage bonus.');
      }
    }
    const w=actor.weapon, fx=defOf(w)?.fx;
    if(w && (rankOf(actor,w.itemId)|| (fx && (!fx.wCls || fx.wCls===mv.cls) && (fx.wDmg||fx.wDie))))gearPulse(b,actor,'weapon','Damage boost');
    const held=heldFx(actor);
    if(held.lifeOrb||held.typeDmg===mv.type)gearPulse(b,actor,'held','Damage boost');
    const stat=totals(b,actor);
    stat.damage+=Math.min(target.hpCur,raw);
    // A last survivor cannot alternate with a teammate. Each aura hit can build Link.
    if(standing.length===1 && shadowAura(b,target.id))delete b.lastContributor;
    charge(b,actor);
    const contributors=(b.contributors??={})[target.id]??=[];
    if(!contributors.includes(actor.id))contributors.push(actor.id);
    return raw;
  }
  if(!foe || target.kind==='enemy')return raw;
  const id=target.id;
  if(b.field?.tripwire){raw+=3;delete b.field.tripwire;log('Tripwire triggered! +3 damage.');}
  if(b.field?.stand?.[actor.id]==='armed')raw+=6;
  else if(b.warnings?.[actor.id])raw+=4;
  let dmg=raw;
  if(front && b.rows?.[id]==='back')dmg=Math.max(1,dmg-2);
  const plan=b.reaction?.[id];
  if(plan && b.spent?.[id]!==b.round){
    (b.spent??={})[id]=b.round;
    const dodge=plan==='dodge';
    const success=!dodge || roll(20)>=12;
    if(success)dmg=dodge?0:Math.floor(dmg*.6);
    log(nameOf(target)+(dodge?(success?' dodged!':' missed the dodge.'):' braced.')+' '+dmg+' damage.');
  }
  if(dmg && b.field?.cover?.includes(id)){
    b.field.cover=b.field.cover.filter(x=>x!==id);
    dmg=Math.max(0,dmg-4);
    log(nameOf(target)+' took cover.');
  }
  if(dmg && b.ward?.includes(id)){
    b.ward=b.ward.filter(y=>y!==id);
    dmg=Math.max(0,dmg-6);
    log('Team ward protected '+nameOf(target)+'.');
  }
  if(raw!==dmg){
    const stat=totals(b,target);
    stat.blocked+=raw-dmg;
    if(raw>=target.hpCur && dmg<target.hpCur)stat.saves++;
  }
  return dmg;
}
export function markDefeat(b:Battle,actor:Fighter,target:Fighter){
  if(target.kind!=='enemy'||target.side!=='enemy'||target.hpCur>0)return;
  for(const id of b.contributors?.[target.id]||[]){
    if(id!==actor.id && b.totals?.[id]) b.totals[id].assists++;
  }
  if(b.contributors)delete b.contributors[target.id];
}
