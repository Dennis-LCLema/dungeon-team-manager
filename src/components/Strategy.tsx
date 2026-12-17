import {bGet,controls,isOut} from '../game/battle';
import {nameOf} from '../game/rules';
import {submit} from '../game/submit';
import {MAX_LINK,type Plan} from '../game/strategy';
import type {Battle,CombatTotals} from '../game/types';
import {run} from './common';
import './strategy.css';

export function Totals({stats}:{stats?:Record<string,CombatTotals>}){
  if(!stats||!Object.keys(stats).length)return null;
  return <details className="team-totals"><summary>Battle statistics</summary>
    {Object.entries(stats).map(([id,t])=><div key={id}><b>{t.name}</b>
      <div className="row small"><span>{t.damage} damage</span><span>{t.healing} healed</span>
        <span>{t.assists} assists</span><span>{t.blocked} blocked</span><span>{t.saves} saves</span></div>
    </div>)}
    <p className="small muted">Tracks direct attacks and recovery. Assist by damaging a foe a teammate finishes. Saves count lethal hits survived through tactics or Focus Sash.</p>
  </details>;
}
export function Strategy({b}:{b:Battle}){
  const live=b.order.filter(o=>o.ref==='pc'&&!isOut(bGet(o)));
  const ready=b.link===MAX_LINK;
  const choices=live.filter(controls);
  const warning=b.enemies.filter(e=>!isOut(e)&&b.warnings?.[e.id]);
  const rear=live.some(o=>b.rows?.[o.id]==='back');
  const front=live.some(o=>b.rows?.[o.id]!=='back');
  const wards=live.filter(o=>b.ward?.includes(o.id));
  const gear=b.pulses?.filter(p=>p.round>=b.round-1).slice(-2);
  return <section className="strategy">
    {warning.length>0 && <div className="windup" role="status"><b>⚠ {warning.map(nameOf).join(', ')} winding up</b>
      <div>Next direct attack gains 4 damage per hero hit. Prepare a reaction before the DM resolves it.</div></div>}
    <details>
      <summary><span>Formation &amp; reactions</span>
        <span className="link-meter">{ready?'Ultimate ready':'Team '+(b.link||0)+'/'+MAX_LINK}
          {Array.from({length:MAX_LINK},(_,i)=><i key={i} className={(b.link||0)>i?'lit':''}/>)}</span>
      </summary>
      <p>Different heroes fill the meter by alternating hits or heals. Front heroes get +2 physical damage while a teammate is behind them. Back heroes take 2 less damage while someone holds the front.</p>
      {live.length===1 && b.enraged?.some(id=>!b.brokenAuras?.includes(id)) && <p>Last hero standing · Each hit on a glowing foe builds the team meter.</p>}
      {rear&&!front&&<b>No front line left. Back row protection is off.</b>}
      <p>Brace cuts damage by 40%, rounded down after reduction. Dodge avoids a hit on 12+ on a d20. Your choice stays prepared and triggers once per round. Change rows once on your turn.</p>
      {live.map(o=>{
        const x=bGet(o)!,back=b.rows?.[o.id]==='back',own=choices.includes(o),turn=b.order[b.turn].id===o.id;
        const act=(plan:Plan)=>run(()=>submit({kind:'plan',actor:o.id,plan}));
        const spent=b.spent?.[o.id]===b.round;
        const lock=!turn||!!b.ask||!!b.stunt;
        return <div key={o.id} className="tactic-member">
          <b>{nameOf(x)} · {back?'Back':'Front'}</b> · {b.reaction?.[o.id]||'No reaction'} {spent?'(used)':''}
          {own&&<div className="row">
            <button className="btn sm" disabled={lock||b.shifted?.[o.id]===b.round||(!back&&!live.some(y=>y!==o&&b.rows?.[y.id]!=='back'))} onClick={()=>act(back?'front':'back')}>Move {back?'front':'back'}</button>
            {(['brace','dodge'] as const).map(p=><button className="btn sm" key={p} aria-pressed={b.reaction?.[o.id]===p} disabled={spent||b.reaction?.[o.id]===p} onClick={()=>act(p)}>{p==='brace'?'Brace':'Dodge'}</button>)}
          </div>}
          {own && turn && ready && !b.burst && <div className="row">
            <button className="btn sm primary" disabled={lock} onClick={()=>act('burst')}>Burst · +10 next hit</button>
            <button className="btn sm primary" disabled={lock||!!wards.length} onClick={()=>act('ward')}>Ward · block 6 each</button>
          </div>}
        </div>;
      })}
    </details>
    {b.burst && <b>Team burst · +10 to the next hit on one foe. Area attacks prioritize shadow auras.</b>}
    {!!wards.length && <div>Ward · 6 protection for {wards.map(o=>nameOf(bGet(o)!)).join(', ')}</div>}
    {gear?.map(p=><div className="gear-event" key={p.id}>✦ {p.text}</div>)}
  </section>;
}
