import {G,addLog,isDM} from './store';
import {buildEnemy,buildRivals,startBattle} from './battle';
import {empower,mapNb,partyChars,rollEncounter,shareChart} from './explore';
import {trailFor} from './patrol';
import {roll,uid} from '../lib/util';
import {scene} from './challenge';

export const puzzles=[
  {name:'The flooded sluice',clue:'Stop the inflow before draining the channel. The wheel only turns when dry.',keys:['Drain channel','Turn wheel','Close inlet'],order:[2,0,1]},
  {name:'The signal tower',clue:'A cold beacon cannot shine. Aim the mirror before the flame touches the oil.',keys:['Aim mirror','Light wick','Signal the ridge'],order:[0,1,2]},
  {name:'The sleeping forge',clue:'The bellows feed hot coals. Water sets the shape after the hammer falls.',keys:['Quench steel','Strike anvil','Pump bellows'],order:[2,1,0]}
];
export type TrailAction='quiet'|'noise'|'pause'|'dismiss'|'bypass'|'fight'|'wild'|'rivals'|number;
function heroes(){
  const ids=partyChars().filter(c=>c.hpCur>0).map(c=>c.id);
  if(!ids.length)throw Error('Choose a standing party first.');
  return ids;
}
export function expedition(action:TrailAction,id:string|undefined,pos:string){
  const s=G(),d=s.dungeon,m=d.map,t=m?.trail;
  if(!isDM()||s.game.battle||d.state!=='in'||d.cleared||!m||m.pos!==pos||t?.id!==id)return false;
  if(action==='wild'||action==='rivals'){
    m.trail=trailFor(m,uid(),action,roll(puzzles.length)-1);
    addLog('A new patrol is moving. A sealed mechanism waits here.');
    return true;
  }
  if(!t)return false;
  if(action==='pause')t.paused=!t.paused;
  else if(action==='dismiss'){t.gone=true;addLog('The patrol withdraws.');}
  else if(action==='fight'){
    if(t.gone||t.paused||t.pos!==pos||['medic','shop','supply','rest'].includes(m.cells[pos].t))return false;
    const ids=heroes();
    const foes=t.kind==='wild'?rollEncounter(d,'enemy'):buildRivals(['kip','zephyr','sable','pebble'].slice(0,Math.min(4,ids.length+1)));
    if(!foes.length)return false;
    startBattle(ids,foes,null,t.advantage?'jump':'ambush',t.advantage?'The team springs a counterattack.':'The patrol cuts off the path!');
    t.gone=true;
  }else{
    if(t.solved||t.site!==pos)return false;
    if(action==='quiet'){
      if(t.sequence.length)return false;
      t.solved='Silent route · Patrol evaded';
      t.gone=true;
    }else{
      const puzzle=puzzles[t.puzzle];
      if(typeof action==='number'){
        if(!Number.isInteger(action)||action<0||action>=3)return false;
        if(action!==puzzle.order[t.sequence.length]){
          t.sequence=[];
          t.pos=pos;
          addLog('Alarm! The mechanism reset.'+(t.gone?'':' The patrol heard it.'));
        }else{
          t.sequence.push(action);
          if(t.sequence.length===3){
            t.advantage=true;
            t.solved='Mechanism solved · Map recovered'+(t.gone?'':' · Patrol initiative advantage');
          }
        }
      }else if(action==='noise'||action==='bypass'){
        t.solved=action==='noise'?'Forced open · Map recovered':'DM opened the mechanism';
        if(action==='noise')t.pos=pos;
      }else return false;
      if(t.solved){
        const old=m.charts?.find(c=>c.recipient==='*');
        const first=mapNb(m,pos);
        shareChart('*',[...(old?.rooms||[]),...first,...first.flatMap(k=>mapNb(m,k))],!!old?.full);
      }
    }
    if(t.solved)addLog(t.solved);
  }
  t.id=uid();
  return true;
}

export type Encounter={
  trap:boolean; name:string; species:string; level:number; count:number;
  rank:'normal'|'alpha'|'guardian'; opening:'normal'|'ambush'|'jump';
  hazard:'none'|'rocky'|'dark'|'rain'|'sun'; objective:string;
};
export function stageEncounter(e:Encounter,where:string){
  const s=G();
  if(!isDM()||s.game.battle||where!==scene(s)||!e.species.trim()||!e.name.trim()||e.name.length>60||
    e.objective.length>120||!Number.isInteger(e.count)||e.count<1||e.count>5||
    !Number.isInteger(e.level)||e.level<1||e.level>20||
    !['normal','alpha','guardian'].includes(e.rank)||!['normal','ambush','jump'].includes(e.opening)||
    !['none','rocky','dark','rain','sun'].includes(e.hazard))return false;
  const ids=heroes();
  const foes=Array.from({length:e.count},(_,i)=>{
    const foe=buildEnemy(e.species,e.level,false,'enemy');
    if(!i&&e.rank!=='normal')empower(foe,e.rank,ids.length);
    foe.name=i?foe.name+' '+(i+1):e.name.trim();
    return foe;
  });
  startBattle(ids,foes,null,e.opening,e.objective.trim());
  const b=G().game.battle!;
  b.field={tripwire:e.trap,objective:e.objective.trim()};
  if(e.hazard!=='none')b.weather=e.hazard;
  addLog('Encounter · '+e.name+(e.objective?' · '+e.objective:''));
  return true;
}
