import { ITEM_BY_ID } from '../game/data';
import { forgeGear, matchedSet, rankOf } from '../game/rules';
import { canEdit, update, useGame, addLog } from '../game/store';
import type {Char} from '../game/types';
import {Avatar} from './common';

export function Workshop({c}:{c:Char}){
  const s=useGame(), locked=!!s.game.battle || !canEdit(c);
  const change=(fn:(x:Char)=>void)=>update(d=>{
    const x=d.chars.find(y=>y.id===c.id);
    if(x && canEdit(x) && !d.game.battle) fn(x);
  });
  const ids=[...new Set(c.items.map(i=>i.itemId).concat(c.armor?.itemId||'',c.outfit?.armor||''))];
  return <details className="card"><summary>Blacksmith &amp; wardrobe</summary>
    <p className="small">Personal upgrades stay with you for each gear design. Wear Dawn Wand with Cloudweave or Iron Claws with Iron Scale Mail for +1 damage. {matchedSet(c)?'Set active!':''}</p>
    {s.game.battle && <p>Finish battle to make changes.</p>}
    <fieldset className="plain" disabled={locked}>
    {(['weapon','armor'] as const).map(slot=>{
      const item=c[slot], rank=rankOf(c,item?.itemId), cost=rank?'nugget':'pearl';
      return <section key={slot}><h3>{item?.name||'No '+slot} {rank?'+'+rank:''}</h3>
        {item && <><p>{ITEM_BY_ID[item.itemId]?.d}</p>
        {rank<2?<button className="btn" disabled={!c.items.some(i=>i.itemId===cost && i.qty>0)} onClick={()=>change(x=>{
          if(x[slot]?.itemId===item.itemId && rankOf(x,item.itemId)===rank && forgeGear(x,slot)) addLog(x.species+' upgraded '+item.name+' to +'+(rank+1));
        })}>Use 1 {ITEM_BY_ID[cost].n} · +1 {slot==='armor'?'both Guards':'damage'}</button>:<b>Fully upgraded</b>}</>}
        {ids.filter(id=>ITEM_BY_ID[id]?.cat===slot && id!==item?.itemId).map(id=><p className="small" key={id}><b>{ITEM_BY_ID[id].n} +{rankOf(c,id)}</b> · {ITEM_BY_ID[id].d}</p>)}
      </section>;
    })}
    <h3>Appearance only</h3><Avatar c={c} size={106}/>
    <label>Outfit<select value={c.outfit?.armor||''} onChange={e=>change(x=>{(x.outfit ||= {}).armor=e.target.value;})}><option value="">Match equipment</option>
    {ids.filter(id=>ITEM_BY_ID[id]?.cat==='armor').map(id=><option value={id} key={id}>{ITEM_BY_ID[id].n}</option>)}</select></label>
    {(['x','y','size'] as const).map(k=><label key={k}>{k==='x'?'Horizontal':k==='y'?'Vertical':'Size'}
      <input type="range" min={k==='size'?60:-25} max={k==='size'?145:25} step="5" value={c.outfit?.[k]??(k==='size'?100:0)} onChange={e=>change(x=>{(x.outfit ||= {})[k]=+e.target.value;})}/></label>)}
    <button className="btn" onClick={()=>change(x=>{delete x.outfit;})}>Reset appearance</button>
    </fieldset>
  </details>;
}
