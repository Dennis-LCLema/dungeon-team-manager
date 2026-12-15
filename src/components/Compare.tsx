import type {Char} from '../game/types';
import {compare} from '../game/comparison';
import {defOf,slotOf,nameOf} from '../game/rules';
export function Compare({c,it}:{c?:Char;it:{itemId?:string;name?:string}}){
  const def=defOf(it),slot=slotOf(def);
  if(!c||!slot||!def)return null;
  const old=c[slot];
  const rows=compare(c,def);
  return <details className="compare-gear">
    <summary>Compare for {nameOf(c)}</summary>
    <div>Replaces <b>{old?.name||'empty slot'}</b></div>
    {old && <div className="small muted">{defOf(old)?.d}</div>}
    {rows.map(({key,from,to})=><div className="row between" key={key}><span>{key}</span>
      <b>{from} → {to}</b></div>)}
    {!rows.length&&<div>No change to base stats. Check special effects above.</div>}
  </details>;
}
