import type {Shared,StatKey} from './types';
import {G,isDM,addLog} from './store';
import {M,nameOf} from './rules';
import {roll,uid} from '../lib/util';
import {sensedRooms,shareChart} from './explore';
import {MAX_LINK} from './strategy';

export type CheckStat=Exclude<StatKey,'hp'>|'heart';
export type Challenge={
  id:string; scene:string; title:string; dc:number; goal:number;
  checks:{line:string;pass:boolean}[];
};
export type Decision='cancel'|'setback'|'success'|'scout'|'link'|'inspire';
export function scene(s:Shared){
  const b=s.game.battle,d=s.dungeon;
  if(b)return 'Battle · '+b.id;
  if(d.state==='in')return 'Dungeon · '+JSON.stringify([d.name,d.floor,d.map?.pos]);
  return 'World · '+JSON.stringify([s.world.layer,s.world.at]);
}
export function tally(q:Challenge){
  const wins=q.checks.filter(x=>x.pass).length, misses=q.checks.length-wins;
  return {wins,misses,done:wins>=q.goal||misses>=(q.goal===1?1:2)};
}
function post(text:string){
  const b=G().game.battle;
  addLog(text,b?'battle':'story');
  if(b){b.log.unshift(text);b.log.length=Math.min(80,b.log.length);}
}
export function openChallenge(title:string,dc:number,goal:number,where:string){
  const s=G();
  if(!isDM()||where!==scene(s)||s.game.challenge||!title.trim()||title.length>140||
    !Number.isInteger(dc)||dc<1||dc>40||![1,2,3].includes(goal))return false;
  s.game.challenge={id:uid(),scene:where,title:title.trim(),dc,goal,checks:[]};
  post('Challenge · '+title.trim()+' · DC '+dc);
  return true;
}
function current(q:Challenge){
  const live=G().game.challenge;
  return isDM()&&live?.id===q.id&&live.scene===scene(G())?live:null;
}
export function attempt(q:Challenge,id:string,stat:CheckStat,die?:number){
  const live=current(q), c=G().chars.find(x=>x.id===id);
  if(!live||!c||tally(live).done||!['atk','def','spa','spd','spe','heart'].includes(stat))return false;
  const d=die??roll(20),mod=M(c,stat),total=d+mod;
  if(!Number.isInteger(d)||d<1||d>20)return false;
  const pass=d===20||(d!==1&&total>=live.dc);
  const line=nameOf(c)+' · '+stat.toUpperCase()+' '+d+(mod<0?' − ':' + ')+Math.abs(mod)+' = '+total+' · '+(pass?'Success':'Setback');
  live.checks.push({line,pass});
  live.id=uid();
  post(live.title+' · '+line);
  return true;
}
export function undoCheck(q:Challenge){
  const live=current(q);
  if(!live?.checks.length)return false;
  post('Retracted · '+live.checks.pop()!.line);
  live.id=uid();
  return true;
}
export function decide(q:Challenge,result:Decision,id:string,note:string){
  const s=G(),b=s.game.battle,m=s.dungeon.map;
  if(!isDM()||s.game.challenge?.id!==q.id||note.length>140||
      (result!=='cancel'&&!current(q)))return false;
  let text='Success';
  if(result==='link'){
    if(!b||b.result||b.phase!=='fight'||(b.link||0)>=MAX_LINK)return false;
    b.link=(b.link||0)+1;
    text+=' · +1 Team Link';
  }else if(result==='scout'){
    if(b||!m||s.dungeon.state!=='in')return false;
    const old=m.charts?.find(x=>x.recipient==='*');
    shareChart('*',[...old?.rooms||[],...sensedRooms(m,15)],!!old?.full);
    text+=' · Nearby rooms revealed';
  }else if(result==='inspire'){
    const c=s.chars.find(x=>x.id===id);
    if(!c||c.inspired)return false;
    c.inspired=true;
    text+=' · '+nameOf(c)+' gained Inspiration';
  }else if(result==='cancel')text='Cancelled';
  else if(result==='setback')text='Setback';
  else if(result!=='success')return false;
  post([s.game.challenge.title,text,note.trim()].filter(Boolean).join(' · '));
  delete s.game.challenge;
  return true;
}
