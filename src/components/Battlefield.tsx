import {nameOf} from '../game/rules';
import {bGet,blog,controls,isOut} from '../game/battle';
import {isDM,update} from '../game/store';
import {terrain,type Feature,type FieldState} from '../game/terrain';
import {submit} from '../game/submit';
import type {Battle} from '../game/types';
import {headliner} from '../game/entrance';
import {run} from './common';
import {useStillBattle} from './BattlePortrait';
import './battlefield.css';

function direct(b:Battle,text:string,change:(f:FieldState)=>void){
  update(s=>{
    const live=s.game.battle;
    if(!isDM()||live?.id!==b.id)return;
    change(live.field??={});
    blog(text);
  });
}

export function Battlefield({b}:{b:Battle}){
  const f=b.field, turn=b.order[b.turn];
  const can=turn?.ref==='pc'&&controls(turn)&&!isOut(bGet(turn))&&!b.ask&&!b.stunt&&!b.paused&&!b.surge;
  const threats=b.enemies.filter(e=>!isOut(e)&&['armed','charging'].includes(f?.stand?.[e.id]||''));
  const warning=!!threats.length||Object.values(b.warnings||{}).some(Boolean);
  return <>
    {f?.objective&&<p><b>Objective</b> · {f.objective}</p>}
    {f?.tripwire&&<div className="last-stand">Tripwire · Next hit on a hero adds 3 damage. Ask the DM to attempt a disarm.
      {isDM()&&<button className="btn" onClick={()=>direct(b,'DM disarmed the tripwire.',x=>{delete x.tripwire;})}>Disarm tripwire</button>}
    </div>}
    {threats.map(e=><div role="status" key={e.id} className="last-stand">
      <b>{e.name} · Last stand</b>
      <p>{f?.stand?.[e.id]==='armed'?'Next attack adds 6 damage per hero hit.':'After one more attack, the following strike gains +6 damage per hero hit.'}
      {f?.locked||f?.used?.includes('pillar')?' Prepare a reaction.':' Drop the pillar to interrupt.'}</p>
    </div>)}
    <details className="field-tools"><summary>Battlefield · {f?.locked?'locked':(3-(f?.used?.length||0))+' actions left'}</summary>
      <p>On your turn, use each feature once per party without spending your attack.</p>
      {(Object.keys(terrain) as Feature[]).map(key=><div className="feature-row" key={key}>
        <button className="btn sm" disabled={!can||f?.locked||f?.used?.includes(key)||(key==='pillar'&&!warning)}
          onClick={()=>run(()=>submit({kind:'plan',actor:turn.id,plan:key}))}>{terrain[key][0]}</button>
        <span>{f?.used?.includes(key)?'Used · ':''}{terrain[key][1]}</span>
      </div>)}
      {!!f?.cover?.length&&<p>Behind cover · {b.order.filter(o=>f.cover?.includes(o.id)).map(o=>nameOf(bGet(o)!)).join(', ')}</p>}
      {isDM()&&<div className="row">
        <button className="btn sm" onClick={()=>direct(b,'DM changed terrain access.',x=>{x.locked=!x.locked;})}>{f?.locked?'Unlock':'Lock'} terrain</button>
        <button className="btn sm" onClick={()=>direct(b,'DM restored terrain.',x=>{delete x.used;delete x.cover;})}>Reset terrain</button>
        <button className="btn sm" onClick={()=>direct(b,'DM changed last stands.',x=>{x.peaceful=!x.peaceful;if(x.peaceful)delete x.stand;})}>{f?.peaceful?'Enable':'Cancel and disable'} last stands</button>
        <button className="btn sm" onClick={()=>direct(b,'DM changed victory scene.',x=>{x.noFinale=!x.noFinale;})}>{f?.noFinale?'Enable':'Disable'} victory scene</button>
      </div>}
    </details>
  </>;
}

export function Finale({b}:{b:Battle}){
  const still=useStillBattle(),boss=headliner(b.enemies),hit=b.last;
  if(!boss||b.result!=='win'||b.field?.noFinale||!hit?.ko||hit.actorSide!=='team')return null;
  return <>
    <div key={b.field?.encore||0} className={'victory-cut'+(still?' still':'')}>
      <svg viewBox="0 0 500 160" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {Array.from({length:32},(_,i)=><g key={i} transform={'rotate('+i*11.25+' 250 80)'}>
          <path d={'M268 80 l'+(50+i%5*22)+' -3 -14 6 Z'} fill={i%2?'#72d8dc':'#ffcb78'}/>
        </g>)}
        <circle cx="250" cy="80" r="48" fill="none" stroke="#ffebac" strokeWidth="2"/>
      </svg>
      <small>Finishing blow · {boss.name}</small>
      <strong>{hit.actor} · {hit.move}</strong>
      <span>{hit.dmg} damage · Round {b.round}</span>
    </div>
    {isDM()&&<button className="btn sm" onClick={()=>direct(b,'DM replayed the finish.',f=>{f.encore=(f.encore||0)+1;})}>Replay finish for party</button>}
  </>;
}
