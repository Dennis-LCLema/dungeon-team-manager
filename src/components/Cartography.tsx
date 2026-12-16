import {useState} from 'react';
import {ROOM} from '../game/data';
import {partyChars,shareChart,sensedRooms} from '../game/explore';
import {isDM,toast,update} from '../game/store';
import type {FloorMap} from '../game/types';
import './cartography.css';

export function Cartography({m}:{m:FloorMap}){
  const [target,setTarget]=useState('*');
  if(!isDM())return null;
  const players=Array.from(new Set(partyChars().map(c=>c.player?.toLowerCase()).filter(Boolean)));
  const recipient=target==='*'||players.includes(target)?target:'*';
  return <details className="card cartography">
    <summary>DM map · Reveal rooms</summary>
    <p className="small">You see every room. Players see explored areas, item discoveries and the rooms you share. Revealing a room never moves the party.</p>
    <label>Share with<select aria-label="Share with" value={recipient} onChange={e=>setTarget(e.target.value)}>
      <option value="*">Everyone</option>
      {players.map(id=><option value={id} key={id}>{partyChars().find(c=>c.player?.toLowerCase()===id)?.player}</option>)}
    </select></label>
    <Chart key={recipient} m={m} recipient={recipient}/>
  </details>;
}

function Chart({m,recipient}:{m:FloorMap;recipient:string}){
  const saved=m.charts?.find(x=>x.recipient===recipient);
  const [selection,select]=useState<string[]>(()=>saved?.full?Object.keys(m.cells):saved?.rooms||[]);
  const [total,setTotal]=useState('');
  const keys=Object.keys(m.cells);
  const full=selection.length===keys.length;
  const audience=recipient==='*'?'everyone':partyChars().find(c=>c.player?.toLowerCase()===recipient)?.player;
  function save(rooms:string[]){
    update(()=>shareChart(recipient,rooms,rooms.length===keys.length));
    select(rooms);
    toast(rooms.length?'Map shared with '+audience+'.':'Removed this map for '+audience+'.');
  }
  return <>
    <div className="chart-grid" style={{gridTemplateColumns:'repeat('+m.w+',1fr)'}}>
      {Array.from({length:m.h*m.w},(_,i)=>{
        const x=i%m.w,y=Math.floor(i/m.w),key=x+','+y,cell=m.cells[key],coord=String.fromCharCode(65+x)+(y+1);
        if(!cell)return <span key={key}/>;
        const room=ROOM[cell.t],picked=selection.includes(key);
        return <button key={key} aria-label={coord+' '+room.n} title={room.n} aria-pressed={picked}
          onClick={()=>select(picked?selection.filter(k=>k!==key):[...selection,key])}>
          <small>{coord}</small><b>{room.g}</b></button>;
      })}
    </div>
    <div className="row"><button className="btn sm" onClick={()=>select(keys)}>Full floor</button>
      <button className="btn sm" onClick={()=>select([])}>Clear selection</button></div>
    <details><summary>Sense check</summary>
      <p className="small">Enter the total from the table. 15–19 adds unvisited neighboring rooms. 20+ selects the full floor. Adjust the selection before sharing.</p>
      <label>Roll total<input aria-label="Roll total" type="number" value={total} onChange={e=>setTotal(e.target.value)}/></label>
      <button className="btn sm" disabled={!Number.isInteger(+total)||+total<15}
        onClick={()=>select([...new Set([...selection,...sensedRooms(m,+total)])])}>Preview discovery</button>
    </details>
    {!!selection.length && !full && <p className="small">Selected · {selection.map(key=>{
      const [x,y]=key.split(',').map(Number);
      return String.fromCharCode(65+x)+(y+1)+' '+ROOM[m.cells[key].t].n;
    }).join(' · ')}</p>}
    <p className="small">Shared with {audience} · {saved?.full?'Full floor':(saved?.rooms.length||0)+' rooms'}. Other maps and item discoveries stay visible.</p>
    <div className="row"><button className="btn primary" onClick={()=>save(selection)} disabled={!selection.length}>
      Share {full?'full floor':selection.length+' selected'} with {audience}</button>
      {saved && <button className="btn" onClick={()=>save([])}>Remove reveal</button>}</div>
  </>;
}
