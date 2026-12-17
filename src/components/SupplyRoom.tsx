import {useState} from 'react';
import {ITEMS} from '../game/data';
import {partyChars} from '../game/explore';
import {nameOf} from '../game/rules';
import {openSupply,supplyLocation,supplyPreview,supplyStamp,type SupplyOrder} from '../game/supplies';
import {ask,isDM,toast,update,useGame} from '../game/store';
import {run} from './common';

export function SupplyRoom(){
  const s=useGame(),dg=s.dungeon,m=dg.map!;
  const [order,set]=useState<SupplyOrder>({recipient:'*',weapon:'auto',armor:'auto',recovery:true,revive:false});
  const room=m.cells[m.pos].supply, available=isDM()&&!dg.cleared&&!s.game.battle;
  const preview=available?supplyPreview(order):[];
  const give=()=>run(async()=>{
    const stamp=supplyStamp(order);
    if(!await ask('Deliver one free kit per selected hero? '+preview.map(p=>p.name+' · '+p.items.join(', ')+(p.revive?' (consume Revive now)':'')).join(' / '),'Deliver supplies'))return;
    update(()=>{if(!openSupply(order,stamp))throw Error('The room or party changed. Check your choices again.');});
    toast('Supplies delivered to the bags.');
  });
  return <>
    {room&&<section className="card supply-drop" role="status"><h2>Supply room</h2>
      <p>Latest delivery · Open Bag to equip gear or use supplies.</p>
      {room.lines.map((l,i)=><div key={i}>{l}</div>)}
    </section>}
    {available&&<details className="card supply-panel">
      <summary>{room?'Restock supply room':'Spawn supply room'}</summary>
      <p className="small">{supplyLocation(m)===m.pos?'Set up supplies here without replacing this room.':'Open a connected side room and bring the party inside.'} Gear goes into bags. Current equipment stays on.</p>
      <label>Supply recipient<select value={order.recipient} onChange={e=>set({...order,recipient:e.target.value})}>
        <option value="*">Whole party</option>
        {partyChars().map(c=><option key={c.id} value={c.id}>{nameOf(c)} · {c.player}</option>)}
      </select></label>
      {(['weapon','armor'] as const).map(slot=><label key={slot}>{slot==='weapon'?'Weapon':'Armor'}
        <select value={order[slot]} onChange={e=>set({...order,[slot]:e.target.value})}>
          <option value="auto">{slot==='weapon'?'Match attacks & level':'Cover weaker defense'}</option>
          <option value="">None</option>
          {ITEMS.filter(i=>i.cat===slot).map(i=><option key={i.id} value={i.id}>{i.n}</option>)}
        </select></label>)}
      <label className="row"><input type="checkbox" checked={order.recovery} onChange={e=>set({...order,recovery:e.target.checked,revive:false})}/> Include recovery supplies</label>
      {order.recovery&&<label className="row"><input type="checkbox" checked={order.revive} onChange={e=>set({...order,revive:e.target.checked})}/> Use one Revive on each fainted recipient now</label>}
      {preview.map(p=><p key={p.id} className="small"><b>{p.name}</b> · {p.items.join(', ')||'No supplies'}{p.revive?' · Revive will be used':''}</p>)}
      <button className="btn primary" disabled={!preview[0]?.items.length} onClick={give}>{room?'Review restock':'Review supplies'}</button>
    </details>}
  </>;
}
