import {hunts,ITEM_BY_ID} from '../game/data';
import {useGame} from '../game/store';
import {ItemArt} from './ItemArt';

export function Bounties(){
  const done=useGame().world.bounties||[];
  return <details className="card"><summary>Guild bounties · {done.length}/{hunts.length}</summary>
    <p>All four hunts are active. Win after defeating or purifying the target to unlock its one-time team reward. The DM distributes prizes with battle loot.</p>
    <p className="small muted">Odds apply to each new eligible enemy room. Skipping or fleeing gives no credit.</p>
    {hunts.map(h=>{
      const item=ITEM_BY_ID[h.reward];
      return <div className="list-item" key={h.kind}>
        <span className="kit-icon"><ItemArt id={item.id}/></span>
        <div className="grow"><b>{h.title}</b> · {done.includes(h.kind)?'✓ Earned':'Active'}
          <div className="small">{h.target} · {h.odds}</div>
          <div className="small muted">{item.n} · {item.d}</div>
        </div>
      </div>;
    })}
  </details>;
}
