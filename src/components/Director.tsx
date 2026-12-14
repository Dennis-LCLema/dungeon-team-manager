import {useState} from 'react';
import {buildEnemy,joinBattle} from '../game/battle';
import {getPokemonAny} from '../game/dex';
import {equippedOf,maxHP,nameOf} from '../game/rules';
import {useGame,useUi,checkpoint,restoreCheckpoint,snapshot,deskKey,isDM,setUi,update,toast} from '../game/store';
import {lsGet,lsSet} from '../lib/util';

type Desk={notes:string; goals:Record<string,string>; reserves:{species:string;level:number}[]};
export function Director(){
 const s=useGame(),b=s.game.battle;
 useUi();
 const [desk,set]=useState(()=>lsGet<Desk>(deskKey(),{notes:'',goals:{},reserves:[]}));
 const [species,pick]=useState(''),[level,train]=useState(5),[scene,write]=useState(''),[show,reveal]=useState('');
 if(!isDM())return null;
 const save=(patch:Partial<Desk>)=>{
   const next={...desk,...patch};set(next);
   if(!lsSet(deskKey(),next))toast('Could not save notes on this browser.','bad');
 };
 const cp=checkpoint();
 const party=s.chars.filter(c=>b?b.order.some(o=>o.id===c.id):!c.reserve);
 const odds=(b?.enemies||s.game.bsetup.enemies).filter(e=>e.side==='enemy').reduce((n,e)=>n+e.level*e.hpCur/e.hpMax,0)/
 Math.max(1,party.reduce((n,c)=>n+c.level*c.hpCur/maxHP(c),0));
 const stage=(text:string)=>{update(d=>{
   const x=d.game.battle;
   if(!x||x.result||!isDM())return;
   x.paused=!!text||!x.paused;
   if(text)x.reveal=text;else delete x.reveal;
 });setUi({tab:'battle'});};
 return <details className="card director"><summary>Session controls · {odds===0?'No threats':odds<0.75?'Light':odds<1.25?'Even':'Dangerous'}</summary>
 <p className="small">Estimate uses remaining HP and levels. It excludes type advantages and reserves.</p>
 {party.map(c=><div key={c.id}><b>{nameOf(c)} · {c.hpCur}/{maxHP(c)} HP</b><p className="small">{equippedOf(c).map(m=>m.name+' '+(m.ppMax?m.ppCur+'/'+m.ppMax+' PP':'∞')).join(' · ')}</p></div>)}
 {b&&!b.result && <><button className="btn" onClick={()=>stage('')}>{b.paused?'Resume':'Pause'}</button>
 <label>Scene for everyone<input maxLength={170} value={scene} onChange={e=>write(e.target.value)}/></label>
 <button className="btn" disabled={!scene.trim()} onClick={()=>stage(scene.trim())}>Pause &amp; reveal</button></>}
 <h3>Checkpoint</h3>
 <p>Saved in this browser before each battle or floor. A new save replaces the previous one.</p>
 <button className="btn" onClick={()=>snapshot('Manual save')}>Save now</button>
 {cp && <button className="btn" onClick={()=>{if(window.confirm('Replace progress for everyone with this checkpoint?'))restoreCheckpoint();}}>Restore · {cp.label} · {new Date(cp.at).toLocaleString()}</button>}
 <h3>Private prep · this browser only</h3>
 <label>DM notes<textarea value={desk.notes} onChange={e=>save({notes:e.target.value})}/></label>
 <details><summary>Secret objectives</summary><p>Choose one player and show them this screen privately.</p>
 {s.users.list.filter(u=>u.role==='player').map(u=><div key={u.name}>
 <button className="btn" onClick={()=>reveal(show===u.name?'':u.name)}>{show===u.name?'Hide':u.name}</button>
 {show===u.name && <label>{u.name}’s objective<textarea value={desk.goals[u.name]||''} onChange={e=>save({goals:{...desk.goals,[u.name]:e.target.value}})}/></label>}</div>)}</details>
 <h3>Hidden reinforcements</h3>
 <label>Species<input value={species} onChange={e=>pick(e.target.value)}/></label>
 <label>Level<input type="number" min="1" max="20" value={level} onChange={e=>train(+e.target.value)}/></label>
 <button className="btn" disabled={!species||level<1||level>20||!Number.isInteger(level)} onClick={()=>{
   try{getPokemonAny(species);}catch{toast('Check the species spelling.','bad');return;}
   save({reserves:[...desk.reserves,{species,level}]});pick('');
 }}>Add to reserves</button>
 {desk.reserves.map((e,i)=>{
   const drop=()=>save({reserves:desk.reserves.filter((_,j)=>i!==j)});
   return <div className="row" key={i}>{e.species} · Lv {e.level}
   <button className="btn" disabled={!b||!!b.result||b.phase!=='fight'||!!b.ask||!!b.paused} onClick={()=>{
     update(()=>joinBattle(buildEnemy(e.species,e.level,false,'enemy')));drop();
   }}>Deploy</button><button className="btn" onClick={drop}>Remove</button></div>;
 })}
 </details>;
}
