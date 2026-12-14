import { useEffect } from 'react';
import { isDM, me, useGame, useUi } from '../game/store';
import { joinTable, seatStatus, signal, table, useSeats } from '../game/table';
import { nameOf } from '../game/rules';
import { isOut } from '../game/battle';

export function TableLink() {
  useUi();
  const roster=JSON.stringify(useGame().users.list.map(u=>u.name));
  const name=me()?.name, db=table;
  useEffect(()=>{ if(name && db) return joinTable(db,name,JSON.parse(roster)); },[name,roster,db]);
  return null;
}
export function Table({battle=false}:{battle?:boolean}) {
  const s=useGame(), seats=useSeats(), name=me()?.name, b=s.game.battle;
  if (!table || !name) return null;
  const ready=seats[name]?.ready;
  const signals = Object.values(seats).filter(x=>b && x.battle===b.id && x.signal && x.round===b.round && seatStatus(x)!=='Offline');
  return <section className="card table-status">
    <div className="row between"><b>{battle?'Team signals':'At the table'}</b>
      {battle && b ? <select aria-label="Signal to team" value={signals.find(x=>x.name===name)?.signal || ''} onChange={e=>signal({signal:e.target.value,battle:b.id,round:b.round})}>
        <option value="">Clear signal</option><option>Need healing</option><option>Cover me</option><option>Set up a combo</option>
        {b.enemies.filter(e=>e.side==='enemy'&&!isOut(e)).map(e=><option key={e.id}>Focus {nameOf(e)}</option>)}
      </select> : <button className="btn sm" aria-pressed={!!ready} onClick={()=>signal({ready:!ready})}>{ready?'Ready ✓':'Mark ready'}</button>}
    </div>
    {battle && !signals.length && <small className="muted">Suggest a plan for this round without spending a turn.</small>}
    {signals.map(x=><div key={x.name}>{x.name} · {x.signal}</div>)}
    {!battle && (isDM() || s.users.list.length>1) && <div className="row small">{s.users.list.map(u=>{
      const x=seats[u.name], state=seatStatus(x);
      return <span key={u.name}>{u.name} · {state}{state==='Online' && x?.ready?' ✓':''}</span>;
    })}</div>}
  </section>;
}
