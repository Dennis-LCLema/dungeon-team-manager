import {G, addLog, isDM} from './store';
import {enterRoom} from './explore';
import {nameOf} from './rules';
import {ROOM} from './data';
import {T} from '../lib/util';

export type Ruling =
  | {kind:'note'}
  | {kind:'inspiration'; id:string; grant:boolean}
  | {kind:'pp'; id:string; move:string; before:number; value:number}
  | {kind:'move'; dungeon:string; floor?:number; from:string; to:string};

export const roomLabel=(key:string)=>{
  const [x,y]=key.split(',').map(Number);
  return String.fromCharCode(65+x)+(y+1);
};

// Run inside update. Recheck live values after the confirmation dialog.
export function rule(action:Ruling, reason:string, battleId?:string){
  const s=G(), b=s.game.battle, dg=s.dungeon;
  if(!isDM() || b?.id!==battleId || reason.length>180)return false;
  let text='';
  if(action.kind==='move'){
    const m=dg.map, cell=m?.cells[action.to];
    if(b || dg.state!=='in'||dg.cleared||dg.name!==action.dungeon||dg.floor!==action.floor||
      !m||m.pos!==action.from||!cell||!ROOM[cell.t]||action.to===m.pos)return false;
    text='Party moved to '+ROOM[cell.t].n+' '+roomLabel(action.to)+' on floor '+dg.floor;
    enterRoom(action.to);
  }else if(action.kind!=='note'){
    const c=s.chars.find(x=>x.id===action.id);
    if(!c)return false;
    if(action.kind==='inspiration'){
      if(!!c.inspired===action.grant)return false;
      c.inspired=action.grant;
      text=nameOf(c)+(action.grant?' gained Inspiration':' lost Inspiration');
    }else{
      const mv=c.moves.find(x=>x.name===action.move);
      if(!mv||mv.ppMax==null||mv.ppCur!==action.before||!Number.isSafeInteger(action.value)||
        action.value<0||action.value>mv.ppMax||action.value===mv.ppCur)return false;
      text=nameOf(c)+' · '+T(mv.name)+' PP '+mv.ppCur+' → '+action.value;
      mv.ppCur=action.value;
      if(c.ppSpent)delete c.ppSpent[mv.name];
    }
  }
  if(!text&&!reason.trim())return false;
  const entry='DM ruling · '+[text,reason.trim()].filter(Boolean).join(' · ');
  addLog(entry,b?'battle':'story');
  if(b){b.log.unshift(entry);b.log.length=Math.min(80,b.log.length);}
  return true;
}
