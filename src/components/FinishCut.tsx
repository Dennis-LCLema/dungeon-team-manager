import {useEffect,useRef,useState} from 'react';
import {headliner} from '../game/entrance';
import type {Battle} from '../game/types';
import {useStillBattle} from './BattlePortrait';
import './finishCut.css';

// Follow the shared hit and encore counter. Ignore a completed scene on initial load.
export function FinishCut({b}:{b:Battle|null}){
  const still=useStillBattle(),hit=b?.last;
  const eligible=b?.result==='win'&&!b.field?.noFinale&&hit?.ko&&hit.actorSide==='team'&&headliner(b.enemies);
  const token=eligible?hit.id+'-'+(b.field?.encore||0):'';
  const previous=useRef(token);
  const [show,setShow]=useState('');
  useEffect(()=>{
    const fresh=previous.current!==token;
    previous.current=token;
    if(!fresh||!token||still)return;
    const start=setTimeout(()=>setShow(token),120);
    const end=setTimeout(()=>setShow(''),3020);
    return ()=>{clearTimeout(start);clearTimeout(end);};
  },[token,still]);
  if(!token||show!==token||!hit||still)return null;
  return <div aria-hidden="true" className="finish-cut" key={token}>
    <svg viewBox="0 0 800 400" preserveAspectRatio="xMidYMid slice">
      <g className="cut-halo">
        {Array.from({length:24},(_,i)=><path key={i} transform={'rotate('+i*15+' 400 200)'}
          d="M400 52 L392 13 L400 25 L408 13 Z" fill={i%3?'#4dcabc':'#ffdf9a'}/>)}
        <circle cx="400" cy="200" r="152" stroke="#fad693" fill="none"/>
      </g>
      <path className="cut-edge" d="M-200 362 L980 14 L565 165 L628 132 Z" fill="#ffdb90"/>
      <path className="cut-edge cross" d="M-200 2 L950 386 L580 246 L650 300 Z" fill="#67ffe4"/>
    </svg>
    <div><small>Finishing blow</small><strong>{hit.move}</strong><span>{hit.actor} · {hit.dmg} damage</span></div>
  </div>;
}
