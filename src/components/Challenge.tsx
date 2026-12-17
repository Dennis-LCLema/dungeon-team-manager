import {useState} from 'react';
import {attempt,decide,openChallenge,scene,tally,undoCheck,type CheckStat,type Decision} from '../game/challenge';
import {STATS} from '../game/data';
import {M,nameOf} from '../game/rules';
import {ask,isDM,toast,update,useGame} from '../game/store';
import './challenge.css';

const prompts={
  Battle:['Topple a pillar before the enemy can take cover','Distract the guard while an ally slips past','Turn an enemy’s warning cry into a call for peace'],
  Dungeon:['Trace a draft to a hidden passage','Cross a crumbling bridge before the ropes snap','Silence the alarm without waking the sentries'],
  World:['Negotiate safe passage with a rival patrol','Track a missing courier through heavy rain','Win over the crowd at a night market']
};
function apply(fn:()=>boolean){
  update(()=>{if(!fn())toast('Check the scene, roll or reward and try again.','bad');});
}

export default function ChallengePanel(){
  const s=useGame(), q=s.game.challenge, where=scene(s), b=s.game.battle;
  const area=b?'Battle':s.dungeon.state==='in'?'Dungeon':'World';
  const [title,setTitle]=useState(''),[dc,setDC]=useState('13'),[goal,setGoal]=useState(2);
  const [hero,setHero]=useState(''),[stat,setStat]=useState<CheckStat>('spe'),[die,setDie]=useState('');
  const [reward,setReward]=useState<Decision|''>(''),[note,setNote]=useState('');
  const c=s.chars.find(x=>x.id===hero),dm=isDM();
  if(!q)return dm?<details className="card quest-check">
    <summary>Improvise a challenge</summary>
    <p>Describe the stakes, then let the party choose how to tackle them. You can rule at any time. Turns and travel stay available.</p>
    <label>Scene ideas<select value="" onChange={e=>setTitle(e.target.value)}>
      <option value="">Choose a prompt or write your own</option>
      {prompts[area].map(x=><option key={x}>{x}</option>)}
    </select></label>
    <label>Challenge<input maxLength={140} placeholder="What are they trying to do?" value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <div className="check-grid">
      <label>Difficulty (DC)<input type="number" min="1" max="40" value={dc} onChange={e=>setDC(e.target.value)}/></label>
      <label>Goal<select aria-label="Goal" value={goal} onChange={e=>setGoal(Number(e.target.value))}>
        <option value={1}>One check</option><option value={2}>2 successes</option><option value={3}>3 successes</option>
      </select></label>
    </div>
    <p>{goal===1?'One roll decides the attempt.':'Two setbacks end the attempt.'} Natural 20 succeeds. Natural 1 fails.</p>
    <button className="btn primary" disabled={!title.trim()||!Number.isInteger(+dc)||+dc<1||+dc>40}
      onClick={()=>apply(()=>openChallenge(title,+dc,goal,where))}>Start challenge</button>
  </details>:null;
  const {wins,misses,done}=tally(q),stale=q.scene!==where;
  const finish=async(result:Decision)=>{
    if(await ask(result==='cancel'?'Close this challenge without a reward?':
      [q.title,result==='setback'?'Setback':'Success',result==='inspire'?'Inspire '+(c?nameOf(c):''):result==='link'?'+1 Team Link':result==='scout'?'Reveal nearby rooms':'',note].filter(Boolean).join(' · '),'Confirm outcome')){
      apply(()=>decide(q,result,hero,result==='cancel'?'':note));
    }
  };
  const invalid=reward==='inspire'&&(!c||c.inspired)||reward==='link'&&(!b||b.phase!=='fight'||b.result||(b.link||0)>=4);
  return <section className="card quest-check" aria-label="Party challenge">
    <div className="eyebrow">Party challenge · DC {q.dc}</div>
    <h3>{q.title}</h3>
    <div aria-live="polite">
      <div className="check-grid">
        <b>Success {wins}/{q.goal}<progress max={q.goal} value={wins}/></b>
        <b>Setback {misses}/{q.goal===1?1:2}<progress max={q.goal===1?1:2} value={misses}/></b>
      </div>
      {q.checks.map((x,i)=><p className="check-line" key={i}>{x.line}</p>)}
      <strong>{stale?'Scene changed · DM can cancel':done?(wins>=q.goal?'Goal reached':'Attempt failed')+' · Awaiting DM ruling':'Describe your approach to the DM.'}</strong>
    </div>
    {dm&&<>{!stale&&<>
      <label>Hero<select aria-label="Hero" value={hero} onChange={e=>setHero(e.target.value)}>
        <option value="">Choose a hero</option>{s.chars.map(x=><option value={x.id} key={x.id}>{nameOf(x)} · {x.player||'DM'}</option>)}
      </select></label>
      {!done&&<>
        <div className="check-grid">
          <label>Ability<select value={stat} onChange={e=>setStat(e.target.value as CheckStat)}>
            {[...STATS,['heart','Heart','CHA']].map(([k,label])=><option key={k} value={k}>{label}{c?' ('+M(c,k as CheckStat)+')':''}</option>)}
          </select></label>
          <label>Table d20<input type="number" min="1" max="20" placeholder="Auto" value={die} onChange={e=>setDie(e.target.value)}/></label>
        </div>
        <button className="btn primary" disabled={!c||!!die&&(!Number.isInteger(+die)||+die<1||+die>20)}
          onClick={()=>{apply(()=>attempt(q,hero,stat,die?+die:undefined));setDie('');}}>{die?'Use table roll':'Roll d20'}</button>
      </>}
      {!!q.checks.length&&<button className="btn" onClick={()=>apply(()=>undoCheck(q))}>Undo last check</button>}
      <details open={done}>
        <summary>DM ruling · resolve anytime</summary>
        <label>Outcome<select aria-label="Outcome" value={reward} onChange={e=>setReward(e.target.value as Decision)}>
          <option value="">Choose a ruling</option><option value="success">Success · story only</option><option value="inspire">Success · inspire selected hero</option>
          {b&&<option value="link">Success · +1 Team Link</option>}
          {!b&&area==='Dungeon'&&s.dungeon.map&&<option value="scout">Success · reveal adjacent rooms</option>}
          <option value="setback">Setback · story only</option>
        </select></label>
        {invalid&&<p>{reward==='link'?'Requires an active fight and room on the meter.':'Choose a hero without Inspiration.'}</p>}
        <label>Describe the outcome<input maxLength={140} value={note} onChange={e=>setNote(e.target.value)}/></label>
        <button className="btn" disabled={!reward||!!invalid} onClick={()=>reward&&finish(reward)}>Review outcome</button>
      </details>
    </>}
    <button className="btn" onClick={()=>finish('cancel')}>Cancel challenge</button></>}
  </section>;
}
