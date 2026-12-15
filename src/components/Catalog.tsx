import { tmDef } from '../game/rules';
import { memo, useMemo, useState, useEffect } from 'react';
import { dex } from '../game/dex';
import { ITEMS, type ItemDef } from '../game/data';
import { money } from '../lib/util';
import {ItemInfo,ItemShelf} from './ItemShelf';

export const Catalog=memo(function Catalog({onGive}:{onGive?:(def:ItemDef)=>void}){
  const rows=useMemo(()=>[...ITEMS,...Object.keys(dex().m).map(id=>tmDef(id))],[]);
  return <ItemShelf guide items={rows} entry={i=>({name:i.n,definition:i})} render={i=>(
    <div className="catrow list-item trade-row" key={i.fx.tm?'tm:'+i.fx.tm:i.id}>
      <ItemInfo it={{name:i.n}} def={i}/>
      <span className="item-value">{i.v?money(i.v):'No sale value'}</span>
      {onGive && <button className="btn sm" onClick={()=>onGive(i)}>Give</button>}
    </div>
  )}/>;
});

/** Autocomplete lists for species, move and item inputs. Rendered once. */
export const DataLists = memo(function DataLists() {
  // Only populate an autocomplete list once the corresponding input is used.
  const [used,setUsed]=useState<string[]>([]);
  useEffect(()=>{
    const activate=(ev:Event)=>{
      const list=ev.target instanceof HTMLInputElement && ev.target.getAttribute('list');
      if(list) setUsed(prev=>prev.includes(list)?prev:[...prev,list]);
    };
    document.addEventListener('focusin',activate);
    document.addEventListener('pointerdown',activate);
    return ()=>{
      document.removeEventListener('focusin',activate);
      document.removeEventListener('pointerdown',activate);
    };
  },[]);
  const D = dex();
  return (
    <>
      <datalist id="speciesList">{used.includes('speciesList') && Object.entries(D.s).map(([id, x]) => <option key={id} value={x.n} />)}</datalist>
      <datalist id="moveList">{used.includes('moveList') && Object.entries(D.m).map(([id, m]) => <option key={id} value={m[0]} />)}</datalist>
      <datalist id="itemList">{used.includes('itemList') && ITEMS.map(i => <option key={i.id} value={i.n} />)}</datalist>
    </>
  );
});
