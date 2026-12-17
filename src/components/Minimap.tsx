import {roomLabel as label} from '../game/ruling';
import {ROOM} from '../game/data';
import {isDM,me} from '../game/store';
import { mapFor,knownRoom, visiblePath, visibleRoom } from '../game/explore';
import type { FloorMap } from '../game/types';

const xy = (k: string) => k.split(',').map(v => 10 + 20 * Number(v));


export function Minimap({ m:source, floor, battle }: { m: FloorMap; floor?: number; battle?: boolean }) {
  const m=mapFor(source,me()?.name,isDM());
  const rooms = Object.keys(m.cells).filter(k => knownRoom(m, k));
  const exit = rooms.find(k => ['boss', 'stairs'].includes(m.cells[k].t) && visibleRoom(m, k));
  return <details className="card mini" open={!battle}>
    <summary>Minimap · F{floor} · Party at {label(m.pos)}</summary>
    <div className="row">
      <svg role="img" aria-label={'Floor ' + floor + ', party at ' + label(m.pos)} viewBox={'0 0 ' + m.w * 20 + ' ' + m.h * 20}>
        {Object.keys(m.edges).map(edge => {
          const [a, b] = edge.split('|'), [x, y] = xy(a), [u, v] = xy(b);
          return visiblePath(m, a, b) && <line key={edge} x1={x} y1={y} x2={u} y2={v} stroke="#7186a5" strokeWidth="2" />;
        })}
        {rooms.map(k => {
          const [x, y] = xy(k);
          return <g key={k} transform={'translate(' + x + ' ' + y + ')'}>
            <title>{label(k)} · {visibleRoom(m,k)?ROOM[m.cells[k].t].n:'Unexplored'}</title>
            <circle r="4" stroke="#b4daff" fill={m.cells[k].v ? '#b4daff' : '#12233a'} />
            {visibleRoom(m,k) && !m.cells[k].v && k!==exit && <text x="0" y="2.8" fill="#ffdf9a" textAnchor="middle" fontSize="8">{ROOM[m.cells[k].t].g}</text>}
            {k === exit && <path d="M0 -7 L7 0 0 7 -7 0Z" fill="#ffca62" />}
            {k === m.pos && <circle r="7" fill="none" stroke="#48f4c0" strokeWidth="2.5" />}
          </g>;
        })}
      </svg>
      <div className="small grow">
        <b>{rooms.filter(k => m.cells[k].v).length} visited</b> · {rooms.filter(k => !m.cells[k].v).length} open<br />
        ◎ Party · ● Visited · ○ Open<br />
        {exit && <b>◆ {m.cells[exit].t === 'stairs' ? 'Stairs' : 'Boss'} at {label(exit)}<br /></b>}
        {m.discovery && <p>{m.discovery}</p>}
        {!battle && <div className="row">
          <button className="btn sm" onClick={() => document.getElementById('floor-map')?.scrollIntoView({ block: 'center' })}>Full map</button>
          <button className="btn sm" onClick={()=>{
            const room=document.getElementById('current-room');
            room?.focus({preventScroll:true});
            room?.scrollIntoView({block:'start'});
          }}>Current room</button>
        </div>}
      </div>
    </div>
  </details>;
}
