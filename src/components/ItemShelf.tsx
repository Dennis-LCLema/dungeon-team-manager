import {useState, type ReactNode} from 'react';
import {CATS, RAR, type ItemDef} from '../game/data';
import {defOf} from '../game/rules';
import {RarChip} from './common';
import {ItemArt} from './ItemArt';
import './items.css';

// Original line icons, with shape and text labels independent of rarity colour.
const icons:Record<string,string>={
  berry:'M13 10C4 5 2 17 8 23Q16 31 24 21C29 12 23 6 16 10M15 11Q13 4 8 4M15 10Q16 2 25 4Q24 10 15 10M9 14l-1 3',
  seed:'M15 27C4 26 8 15 15 15C22 15 26 26 15 27ZM15 16V10Q6 11 5 4Q15 3 15 10Q17 3 26 5Q24 13 15 11',
  med:'M11 4h10v4H11zM13 8v4l-6 5v8q0 3 3 3h12q3 0 3-3v-8l-6-5V8M13 21h6M16 18v6',
  weapon:'M5 27L19 13M6 21l5 5M21 4l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM7 6v5M4.5 8.5h5M23 21v5M20.5 23.5h5',
  armor:'M16 3 5 8v7q0 8 11 14 11-6 11-14V8zM16 9l5 6-5 7-5-7z',
  gear:'M12 7V5q4-4 8 0v2M6 25V13q0-6 6-6h8q6 0 6 6v12q0 3-3 3H9q-3 0-3-3M10 27v-8h12v8M12 13h8',
  treasure:'M4 13 9 6h14l5 7-12 14zM4 13h24M16 27l-5-14 5-7 5 7-5 14',
  tm:'M28 16a12 12 0 1 1-24 0 12 12 0 1 1 24 0M19 16a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 15q1-6 7-7M24 17q-1 6-7 7',
  held:'M9 4l7 9 7-9M5 5l6 10M27 5l-6 10M23 20a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 18v4M14 20h4',
  orb:'M27 16a11 11 0 1 1-22 0 11 11 0 1 1 22 0M10 14q1-4 5-4M6 21q7-4 11-1t9-1',
  evo:'M16 3l9 10-9 16-9-16zM16 3v26M7 13h18',
  shadow:'M22 6a11 11 0 1 0 4 16A12 12 0 0 1 22 6ZM24 10v6M21 13h6',
  gummi:'M9 12 4 9v14l5-3M23 12l5-3v14l-5-3M24 16a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 9l-3 12M21 11l-3 12',
};
type Entry={definition?:ItemDef;name?:string;itemId?:string;tm?:string;note?:string;desc?:string;r?:string;qty?:number;price?:number};
export function ItemInfo({it,def=defOf(it),children}:{it:Entry;def?:ItemDef|null;children?:ReactNode}){
  const cat=def?.cat||'other';
  return <div className="item-info">
    <span className={'item-art art-'+cat} aria-hidden="true">
      {def && ['weapon','armor','held'].includes(cat)?<ItemArt id={def.id}/>:<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={icons[cat]||icons.gear}/></svg>}
    </span>
    <div className="item-copy">
      <div className="item-title"><b>{it.name||def?.n}</b>{it.qty!=null && <span className="item-count" aria-label={'Quantity '+it.qty}>×{it.qty}</span>}</div>
      <div className="item-meta">{CATS[cat]||'Other'} <RarChip r={def?.r||it.r}/></div>
    </div>
    <div className="item-effect">{it.tm?def?.d:it.note||it.desc||def?.d}{children}</div>
  </div>;
}

type ShelfProps<T>={
  items:T[]; entry:(item:T)=>Entry; render:(item:T,index:number)=>ReactNode;
  guide?:boolean; price?:boolean; extra?:ReactNode; empty?:string;
};
export function ItemShelf<T>({items,entry,render,guide,price,extra,empty}:ShelfProps<T>){
  const [query,search]=useState(''),[cat,filter]=useState(''),[sort,order]=useState(''),[limit,show]=useState(32);
  const [compact,toggle]=useState(false);
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows=items.map((item,index)=>{
    const it=entry(item),def=it.definition||defOf(it);
    return {item,index,it,def,kind:def?.cat||'other',rarity:def?.r||it.r||'',value:it.price??def?.v??0};
  });
  const visible=rows.filter(({it,def,kind,rarity})=>{
    if(cat && kind!==cat)return false;
    if(!words.length)return true;
    const text=[it.name,def?.d,it.note,it.desc,CATS[kind],RAR[rarity]].join(' ').toLowerCase();
    return words.every(word=>text.includes(word));
  });
  if(sort)visible.sort((a,b)=>{
    if(sort==='name')return (a.it.name||'').localeCompare(b.it.name||'');
    if(sort==='rare')return ' curvlg'.indexOf(b.rarity)-' curvlg'.indexOf(a.rarity);
    if(sort==='qty')return (b.it.qty||0)-(a.it.qty||0);
    return (sort==='low'?1:-1)*(a.value-b.value);
  });
  const count=guide?limit:visible.length;
  return <div className={'item-shelf'+(compact?' compact-items':'')}>
    <div className="item-tools">
      <label>Search<input type="search" placeholder="Name or effect" value={query} onChange={e=>{search(e.target.value);show(32);}}/></label>
      <label>Item type<select value={cat} onChange={e=>{filter(e.target.value);show(32);}}>
        <option value="">All types</option>
        {Object.entries({...CATS,other:'Other'}).filter(([k])=>k===cat||rows.some(r=>r.kind===k)).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select></label>
      <label>Sort by<select value={sort} onChange={e=>{order(e.target.value);show(32);}}>
        <option value="">Default</option><option value="name">Name A–Z</option><option value="rare">Rarest first</option>
        {!guide&&!price&&<option value="qty">Most owned</option>}
        <option value="low">{price?'Price':'Value'} ↑</option><option value="high">{price?'Price':'Value'} ↓</option>
      </select></label>
    </div>
    {extra}
    <div className="item-stats"><span role="status">{visible.length} {visible.length===1?'result':'results'}</span>
      <button type="button" className="btn sm compact-toggle" aria-pressed={compact} onClick={()=>toggle(!compact)}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path stroke="currentColor" strokeWidth="2" d="M1 3h2m2 0h10M1 8h2m2 0h10M1 13h2m2 0h10"/></svg> Compact</button>
      {(query||cat||sort)&&<button type="button" className="btn ghost sm" onClick={()=>{search('');filter('');order('');show(32);}}>Reset filters</button>}
    </div>
    {visible.length?<div className={guide?'catlist':'shelf-list'} key={JSON.stringify([query,cat,sort])}>
      {visible.slice(0,count).map(({item,index})=>render(item,index))}
      {count<visible.length&&<button type="button" className="btn" onClick={()=>show(count+32)}>Show more · {visible.length-count} left</button>}
    </div>:<p className="item-empty">{!items.length&&empty?empty:'No matches. Try another type or search term.'}</p>}
  </div>;
}
