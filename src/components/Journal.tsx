import {useState} from 'react';
import {isDM,update,useGame,toast,addLog} from '../game/store';
import {addItemTo,chargeTeam} from '../game/rules';
import {ITEM_BY_ID} from '../game/data';
import {factions as groups,reputation,standing,milestones} from '../game/progress';
export function Memory({id,name}:{id:string;name:string}){
 const w=useGame().world;
 const [choice,set]=useState(''),[group,pick]=useState(groups[0]);
 function remember(change:number){
   if(!choice.trim()||!isDM())return;
   update(d=>{
     const x=d.world;
     (x.history ||= []).unshift({at:Date.now(),npc:id,group,change,text:name+' · '+choice.trim()});
     x.bond[id]=Math.max(-2,Math.min(2,(x.bond[id]||0)+change));
   });
   set('');
 }
 return <details><summary>Shared memories</summary>
 {(w.history||[]).filter(h=>h.npc===id).map((h,i)=><p key={i}>{h.text}</p>)}
 {isDM() && <><label>What did the party decide?<input maxLength={200} value={choice} onChange={e=>set(e.target.value)}/></label>
 <label>Reputation<select value={group} onChange={e=>pick(e.target.value)}>{groups.map(g=><option key={g}>{g}</option>)}</select></label>
 <div className="row">{[-1,0,1].map(n=><button className="btn sm" key={n} disabled={!choice.trim()} onClick={()=>remember(n)}>Save {n===1?'+1':n||'neutral'}</button>)}</div>
 <small>Also affects this character’s bond. Shared memories can inform AI encounters.</small></>}
 </details>;
}
export function Journal(){
 const w=useGame().world;
 return <section className="card"><h2>Campaign journal</h2>
 <div className="row">{groups.map(g=><b className="tag" key={g}>{g} · {standing(reputation(w,g))} ({reputation(w,g)})</b>)}</div>
 <details className="honors"><summary>Achievements · {milestones(w).filter(m=>m.count>=m.need).length} / {milestones(w).length}</summary>
 <p className="small">Choose a title on your sheet. Complete quests for Guild standing, solve sealed arches for Scouts, or record a shared memory with a character for any faction.</p>
 {milestones(w).map(m=><div key={m.title}>
 <b>{m.count>=m.need?'✓ ':''}{m.title}</b><span>{m.goal} · {m.count}/{m.need}</span>
 <progress aria-label={m.title} max={m.need} value={Math.max(0,Math.min(m.count,m.need))}/>
 </div>)}</details>
 <p>{w.quests.filter(q=>q.done).length} quests completed · {w.rematches||0} rival victories</p>
 <p>Finish one quest to open the guild supply stall. Three earn the legendary Oathstar.</p>
 {(w.history||[]).map((h,i)=><div className="list-item" key={i}><small>{new Date(h.at).toLocaleDateString()}</small> {h.text} {h.group && <b>{h.group} {(h.change||0)>0?'+':''}{h.change}</b>}</div>)}
 {w.quests.filter(q=>q.done && !w.history?.some(h=>h.text.includes('“'+q.title+'”'))).map(q=><p key={q.id}>Completed · {q.title}</p>)}
 </section>;
}
export function Supplies(){
 const w=useGame().world;
 if(!w.quests.some(q=>q.done))return null;
 const price=Math.max(275,350-25*Math.max(0,reputation(w,'Merchants')));
 return <div className="card"><b>Guild supply stall</b><p>Blacksmith Nugget · ₽{price} from team funds. Merchant reputation saves up to ₽75.</p>
 {isDM() && <button className="btn" onClick={()=>update(d=>{
   if(!isDM() || !chargeTeam(d,price)){toast('Insufficient team funds','bad');return;}
   addItemTo(d.storage.items,ITEM_BY_ID.nugget,1);
   addLog('The guild delivered a Nugget to team storage for ₽'+price+'.');
 })}>Buy for team</button>}</div>;
}
const riddles=[
 ['I have a mouth but never speak. I run without feet.','River','Flame','Wind','A ferryman’s chart marks a river beneath the city.'],
 ['Light gives me life. At noon I hide beneath your feet.','Shadow','Mirror','Dawn','Behind a false wall, a faded mural shows the first scouts crossing the abyss.'],
 ['I answer every call, but have no voice of my own.','Echo','Bell','Rain','A hidden choir chamber still carries the farewell of a lost expedition.']
];
export function Vault(){
 const s=useGame(), dg=s.dungeon,m=dg.map, [miss,set]=useState(false);
 if(!m || Object.values(m.cells).filter(c=>c.v).length<3)return null;
 const n=dg.floor||1, r=riddles[(n+dg.name.length)%3];
 function solve(a:string){
   if(a!==r[1]){set(true);return;}
   update(d=>{
     const x=d.dungeon.map;
     if(!isDM()||d.game.battle||!x||x.vault||d.dungeon.floor!==dg.floor)return;
     x.vault=r[4];
     addItemTo(d.storage.items,ITEM_BY_ID.pearl,1);
     (d.world.history ||= []).unshift({at:Date.now(),text:dg.name+' · Floor '+n+' · '+r[4]+' Found a Pearl.'});
   });
 }
 return <details className="card"><summary>{m.vault?'Hidden chamber · explored':'A sealed passage'}</summary>
 {m.vault?<p>{m.vault} A Pearl went to team storage.</p>:<><p>{r[0]}</p>
 <div className="row">{[0,1,2].map(i=>r[1+(i+n)%3]).map(a=><button disabled={!isDM()||!!s.game.battle} className="btn" key={a} onClick={()=>solve(a)}>{a}</button>)}</div>
 <small>{miss?'The seal stays dark. Try again.':'Agree on an answer and have the DM open the seal.'}</small></>}</details>;
}
