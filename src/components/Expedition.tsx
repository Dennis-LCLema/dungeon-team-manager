import {useState} from 'react';
import {ask,isDM,setUi,update,useGame} from '../game/store';
import {expedition,puzzles,stageEncounter,type Encounter,type TrailAction} from '../game/expedition';
import {scene} from '../game/challenge';
import {roomLabel} from '../game/ruling';
import {mapNb} from '../game/explore';
import {conditions} from '../game/tactics';
import {run} from './common';
import './expedition.css';

export function Expedition(){
  const s=useGame(),d=s.dungeon,m=d.map,t=m?.trail,dm=isDM();
  if(!m||s.game.battle||d.cleared||(!dm&&!t))return null;
  const act=(action:TrailAction)=>run(async()=>{
    if((action==='wild'||action==='rivals')&&t&&!await ask('Replace the current patrol and puzzle here?','Replace trail'))return;
    update(()=>{if(!expedition(action,t?.id,m.pos))throw Error('Check the current room and patrol.');});
    if(action==='fight')setUi({tab:'battle'});
  });
  const contact=t?.pos===m.pos, near=t&&mapNb(m,m.pos).includes(t.pos);
  const safe=['shop','rest','medic','supply'].includes(m.cells[m.pos].t);
  const puzzle=t&&puzzles[t.puzzle];
  return <section className="card trail-board">
    {t&&!t.gone&&<div role="status" className={'trail-watch'+(contact?' close':'')}>
      <strong>{t.kind==='rivals'?'Rival scouts':'Wild patrol'} · {t.paused?'Paused':contact?safe?'Waiting outside':'In this room':near?'Footsteps nearby':'In the distance'}</strong>
      <span>{dm?roomLabel(t.pos)+' · ':''}{t.advantage?'Party has the jump':'Ambush risk'} · Moves every two steps</span>
      {dm&&contact&&!safe&&!t.paused&&<button className="btn" onClick={()=>act('fight')}>Start patrol battle</button>}
    </div>}
    {t&&puzzle&&t.site===m.pos&&<details open={!t.solved}>
      <summary>{puzzle.name} · {t.solved?'Resolved':'Optional route'}</summary>
      {t.solved?<p>{t.solved}</p>:<>
        <p>{puzzle.clue}</p>
        <p>Agree on the order. The DM operates the mechanism. A mistake resets it and attracts the patrol. Solve it to reveal rooms within two steps and surprise the patrol.</p>
        <ol className="trail-slots">{[0,1,2].map(i=><li key={i}>{i+1} · {puzzle.keys[t.sequence[i]]||'Waiting'}</li>)}</ol>
        <div className="row">{puzzle.keys.map((key,i)=><button key={key} disabled={!dm||t.sequence.includes(i)} className="btn" onClick={()=>act(i)}>{key}</button>)}</div>
        <div className="trail-routes">
          <button className="btn" disabled={!dm||!!t.sequence.length} onClick={()=>act('quiet')}>Slip past · lose the patrol and forgo the map</button>
          <button className="btn" disabled={!dm} onClick={()=>act('noise')}>Force it · reveal the map and draw the patrol</button>
        </div>
      </>}
    </details>}
    {t?.gone&&t.site!==m.pos&&<span>Patrol cleared</span>}
    {dm&&<details><summary>Direct this floor</summary>
      <p>Place a new mechanism here and send a patrol from another room. Existing rooms, rewards and exits stay in place.</p>
      <div className="row">
        <button className="btn" onClick={()=>act('wild')}>Place wild patrol</button>
        <button className="btn" onClick={()=>act('rivals')}>Place rivals</button>
        {t&&!t.gone&&<>
          <button className="btn" onClick={()=>act('pause')}>{t.paused?'Resume':'Pause'} patrol</button>
          <button className="btn" onClick={()=>act('dismiss')}>Dismiss patrol</button>
        </>}
        {t&&!t.solved&&puzzle&&<p>Mechanism at {roomLabel(t.site)} · {puzzle.order.map(i=>puzzle.keys[i]).join(' → ')}</p>}
        {t&&!t.solved&&t.site===m.pos&&<button className="btn" onClick={()=>act('bypass')}>Bypass puzzle</button>}
      </div>
    </details>}
  </section>;
}

export function EncounterBuilder(){
  const s=useGame(),where=scene(s);
  const [e,set]=useState<Encounter>({name:'',objective:'',species:'',level:s.dungeon.lvl||3,count:1,rank:'normal',opening:'normal',hazard:'none',trap:false});
  if(!isDM()||s.game.battle)return null;
  const start=()=>run(async()=>{
    if(!await ask(e.name+' · '+e.count+' × '+e.species+' · Lv '+e.level+' · '+e.opening+' · '+e.hazard+(e.trap?' · Tripwire':'')+' · '+e.objective,'Stage encounter'))return;
    update(()=>{if(!stageEncounter(e,where))throw Error('Check the party, location and encounter settings.');});
    setUi({tab:'battle'});
  });
  return <details className="card trail-board">
    <summary>Create an encounter</summary>
    <p>Start a separate battle with the active party. Victory leaves the current room and its rewards intact.</p>
    <label>Leader name<input value={e.name} maxLength={60} onChange={x=>set({...e,name:x.target.value})}/></label>
    <label>Enemy species<input list="speciesList" value={e.species} onChange={x=>set({...e,species:x.target.value})}/></label>
    <div className="trail-routes">{(['level','count'] as const).map(k=><label key={k}>{k==='level'?'Level (1–20)':'Enemies (1–5)'}
      <input type="number" min={1} max={k==='level'?20:5} value={e[k]||''} onChange={x=>set({...e,[k]:Number(x.target.value)})}/></label>)}</div>
    <label>Leader rank<select value={e.rank} onChange={x=>set({...e,rank:x.target.value as Encounter['rank']})}>
      <option value="normal">Standard</option><option value="alpha">Alpha</option><option value="guardian">Guardian boss</option>
    </select></label>
    <label>Opening<select value={e.opening} onChange={x=>set({...e,opening:x.target.value as Encounter['opening']})}>
      <option value="normal">Standard</option><option value="ambush">Enemy ambush</option><option value="jump">Party has the jump</option>
    </select></label>
    <label>Environment<select value={e.hazard} onChange={x=>set({...e,hazard:x.target.value as Encounter['hazard']})}>
      <option value="none">Clear</option>{Object.entries(conditions).map(([k,v])=><option key={k} value={k}>{v}</option>)}
    </select></label>
    <label><input type="checkbox" checked={e.trap} onChange={x=>set({...e,trap:x.target.checked})}/> Tripwire · first hero hit takes +3 unless disarmed</label>
    <label>Story objective (DM judged)<input value={e.objective} maxLength={120} placeholder="Protect the courier for three rounds" onChange={x=>set({...e,objective:x.target.value})}/></label>
    <button className="btn primary" disabled={!e.name.trim()||!e.species.trim()||e.count<1||e.count>5||e.level<1||e.level>20} onClick={start}>Review encounter</button>
  </details>;
}
