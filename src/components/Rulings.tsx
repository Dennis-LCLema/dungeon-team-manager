import {useState} from 'react';
import {ask,isDM,toast,update,useGame} from '../game/store';
import {roomLabel,rule,type Ruling} from '../game/ruling';
import {nameOf} from '../game/rules';
import {ROOM} from '../game/data';
import {T} from '../lib/util';
import {run} from './common';

export function Rulings(){
  const s=useGame(), b=s.game.battle, dg=s.dungeon, map=dg.map;
  const [kind,choose]=useState('note'), [id,pick]=useState(''), [move,select]=useState('');
  const [value,set]=useState(''), [room,target]=useState(''), [reason,write]=useState('');
  if(!isDM())return null;
  const c=s.chars.find(x=>x.id===id), moves=c?.moves.filter(m=>m.ppMax!=null);
  const mv=moves?.find(m=>m.name===move), pp=Number(value);
  const travel=!b&&dg.state==='in'&&!dg.cleared&&map;
  const action:Ruling|null=kind==='note'&&reason.trim()?{kind:'note'}:
    kind==='inspiration'&&c?{kind,id:c.id,grant:!c.inspired}:
    kind==='pp'&&c&&mv&&value&&Number.isInteger(pp)&&pp>=0&&pp<=mv.ppMax!&&pp!==mv.ppCur?
      {kind,id:c.id,move,before:mv.ppCur,value:pp}:
    kind==='move'&&travel&&map.cells[room]&&room!==map.pos?
      {kind,dungeon:dg.name,floor:dg.floor,from:map.pos,to:room}:null;
  const apply=()=>run(async()=>{
    if(!action)return;
    const summary=action.kind==='move'?'Move the party to '+roomLabel(room)+' and enter the room? Skipped rooms give no rewards.':
      action.kind==='pp'?nameOf(c!)+' · '+T(move)+' PP '+action.before+' → '+pp+'?':
      action.kind==='inspiration'?(action.grant?'Grant Inspiration to ':'Remove Inspiration from ')+nameOf(c!)+'?':
      'Post this ruling to the shared log?';
    if(!await ask(summary+' '+reason.trim(),'Confirm ruling'))return;
    update(()=>{if(!rule(action,reason,b?.id))throw Error('The situation changed. Check your selection and try again.');});
    set('');write('');target('');choose('note');toast('Ruling recorded.');
  });
  return <details className="card"><summary>DM rulings</summary>
    <label>Action<select value={kind} onChange={e=>{choose(e.target.value);set('');target('');}}>
      <option value="note">Record a ruling</option>
      <option value="pp">Set move PP</option>
      <option value="inspiration">Give or remove Inspiration</option>
      {travel&&<option value="move">Move party to any room</option>}
    </select></label>
    {(kind==='pp'||kind==='inspiration')&&<label>Character<select value={id} onChange={e=>{pick(e.target.value);select('');set('');}}>
      <option value="">Choose a character</option>
      {s.chars.map(x=><option key={x.id} value={x.id}>{nameOf(x)} · {x.player||'DM'}</option>)}
    </select></label>}
    {c&&kind==='inspiration'&&<p>{c.inspired?'Remove':'Grant'} advantage on the next attack.</p>}
    {kind==='pp'&&c&&<>
      <label>Move<select value={move} onChange={e=>{select(e.target.value);set('');}}>
        <option value="">{moves?.length?'Choose a move':'No limited moves'}</option>
        {moves?.map(m=><option key={m.name} value={m.name}>{T(m.name)} · {m.ppCur}/{m.ppMax}</option>)}
      </select></label>
      {mv&&<label>New PP (0–{mv.ppMax})<input type="number" min={0} max={mv.ppMax!} value={value} onChange={e=>set(e.target.value)}/></label>}
    </>}
    {kind==='move'&&travel&&<label>Destination<select value={room} onChange={e=>target(e.target.value)}>
      <option value="">Choose a room</option>
      {Object.entries(map.cells).filter(([k])=>k!==map.pos).map(([k,v])=>
        <option key={k} value={k}>{roomLabel(k)} · {ROOM[v.t].n}{v.v?' · visited':''}</option>)}
    </select></label>}
    <label>Shared explanation{kind!=='note'?' (optional)':''}<input maxLength={180} value={reason} onChange={e=>write(e.target.value)}/></label>
    <p className="small muted">Everyone can read rulings in the log. Text alone has no mechanical effect.</p>
    <button className="btn" disabled={!action} onClick={apply}>Review ruling</button>
  </details>;
}
