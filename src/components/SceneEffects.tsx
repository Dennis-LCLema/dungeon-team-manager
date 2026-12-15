import { LAYERS } from '../game/data';
import { nameOf } from '../game/rules';
import type { Battle } from '../game/types';
import './sceneEffects.css';

export function weather(b:Pick<Battle,'scene'|'bg'>){
  if(b.bg?.startsWith('rift'))return 'embers';
  switch(LAYERS[b.scene??0]?.motif){
    case 'lava': case 'throne': return 'embers';
    case 'sea': case 'storm':return 'rain';
    case 'forest':case 'grave':return 'spores';
    default:return 'dust';
  }
}
export function SceneEffects({b}:{b:Battle}){
  const boss=b.phase==='intro' && b.enemies.find(x=>x.side!=='npc'&&(x.boss||x.gatekeeper||x.hunt==='titan'));
  const hit=b.last;
  const finish=b.result==='win' && hit?.hit && hit.dmg && hit.actorSide==='team';
  return <>
    <div className={'weather '+weather(b)} aria-hidden="true">
      {Array.from({length:18},(_,i)=><i key={i} style={{left:(i*37%100)+'%',animationDelay:-(i*1.31)+'s',opacity:.26+i%4*.12}}/>)}
    </div>
    {boss && <div key={b.id} className="foe-entry"><small>Boss encounter</small><strong>{nameOf(boss)}</strong></div>}
    {finish ? <div key={hit.id} className="final-blow" aria-hidden="true"><strong>{hit.actor} · {hit.move}</strong></div> : null}
  </>;
}
