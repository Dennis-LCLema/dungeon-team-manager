import { bGet, chooseTactic, isOut, sideOf } from '../game/battle';
import { nameOf } from '../game/rules';
import { isDM, update } from '../game/store';
import { conditions, pairs, shadowAura } from '../game/tactics';
import type { Battle, Fighter } from '../game/types';
import { T } from '../lib/util';

export function ReadBattle({b}:{b:Battle}) {
  const live = b.order.filter(o=>!isOut(bGet(o)));
  const targets=live.filter(o=>sideOf(o)==='team').map(o=>bGet(o)!);
  const enemies=b.enemies.filter(e=>e.side==='enemy'&&!isOut(e));
  const find=(id:string)=>bGet(live.find(o=>o.id===id));
  const combo=b.combo && find(b.combo.target);
  const timers=(x:Fighter)=>{
    const lock=b.lock?.[x.id], bind=b.bound?.[x.id], charge=b.charge?.[x.id];
    return [bind && T(bind.move)+' · '+bind.left+' ticks',lock && T(lock.move)+' · '+lock.left+' turns',charge && T(charge.move)+' next turn',b.enraged?.includes(x.id)&&(shadowAura(b,x.id)?'Phase II · +2 base damage · Break with Team Burst':'Phase II · Aura broken')].filter(Boolean).join(' / ');
  };
  return <div className="battle-read small">
    {b.weather && <strong>{conditions[b.weather]}</strong>}
    {combo && b.combo && <b>Combo window · Follow with {T(pairs[b.combo.type])} on {nameOf(combo)} for +3 base damage.</b>}
    {live.map(o=>{const x=bGet(o)!, text=timers(x);return text?<span key={x.id}>{nameOf(x)} · {text}</span>:null;})}
    {b.fx?.map(f=><span key={f.id}>{f.name} · {f.rounds} rounds</span>)}
    <details><summary>Enemy intentions &amp; combos</summary>
      {enemies.map(e=>{
        const known=b.charge?.[e.id] || b.lock?.[e.id];
        const plan=targets.length && b.tactics!=='easy' ? chooseTactic(e,targets,enemies.filter(a=>a!==e),b.enraged?.includes(e.id)?'hard':b.tactics||'normal') : null;
        return <p key={e.id}><b>{nameOf(e)}</b> · {known ? 'Committed to '+T(known.move) : plan ? 'Likely '+T(plan.m.name)+' on '+nameOf(plan.t) : 'Unpredictable'}</p>;
      })}
      <p>Plans can change. Bosses and Alphas power up at half HP. Bosses can call a guard.</p>
      <p>Two teammates can chain consecutive single-target hits on the same foe for +3 base damage.</p>
      {Object.entries(pairs).map(([a,z])=><div key={a}>{T(a)} → {T(z)}</div>)}
    </details>
    {isDM() && <label>Battle conditions<select value={b.weather||''} onChange={ev=>update(s=>{
      const cur=s.game.battle;
      if(cur && cur.id===b.id) {if(ev.target.value) cur.weather=ev.target.value as Battle['weather']; else delete cur.weather;}
    })}><option value="">Clear</option>{Object.entries(conditions).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
  </div>;
}
