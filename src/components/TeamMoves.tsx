import { useState } from 'react';
import { isOut, moveHelp, traitLabels } from '../game/battle';
import { effectiveness, equippedOf, nameOf } from '../game/rules';
import { useGame } from '../game/store';
import type { Char, Enemy, Move } from '../game/types';
import { T } from '../lib/util';
import { TypeChip } from './common';

function MoveRow({move, foe}: {move: Move; foe?: Enemy}) {
  const spent = move.ppMax != null && move.ppCur <= 0;
  const factor = foe && move.dice && move.cls !== 'status' ? effectiveness(move.type, foe) : null;
  return <details className="plan-move">
    <summary>
      <strong>{T(move.name)}</strong>
      <span className={spent ? 'plan-empty' : 'muted'}>{move.ppMax == null ? 'At will' : `${move.ppCur}/${move.ppMax} PP`}</span>
      <span className="row small"><TypeChip t={move.type} />{T(move.cls)} {move.dice}
        {factor != null && <b className={factor > 1 ? 'plan-good' : ''}>{factor}× type</b>}
      </span>
    </summary>
    <p className="small">{moveHelp(move)}</p>
    {traitLabels(move).map(label=><div key={label} className="small muted">{label}</div>)}
  </details>;
}

export function TeamMoves({team, foes = []}: {team: Char[]; foes?: Enemy[]}) {
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState('');
  const alive = foes.filter(e => e.side === 'enemy' && !isOut(e));
  const foe = alive.find(e => e.id === target) || alive[0];
  const q = query.trim().toLowerCase();
  const rows = team.map(c => {
    const moves = equippedOf(c).filter(m => !q || [nameOf(c), c.player, m.name, T(m.name), m.type, m.cls, m.desc, moveHelp(m)].join(' ').toLowerCase().includes(q));
    return { c, moves };
  }).filter(row => !q || row.moves.length);
  if (!team.length) return null;
  return <details className="card planner">
    <summary>Team moves <span className="small muted"> · View only</span></summary>
    <div className="row plan-filter">
      <label>Find a move<input type="search" placeholder="Player, move, type or effect" value={query} onChange={e=>setQuery(e.target.value)} /></label>
      {foe && <label>Compare types against<select value={foe.id} onChange={e=>setTarget(e.target.value)}>
        {alive.map(e=><option key={e.id} value={e.id}>{nameOf(e)}</option>)}
      </select></label>}
    </div>
    <p className="small muted">Tap an equipped move for details. PP shows remaining uses.{foe && ' Type matchups exclude abilities and field effects.'}</p>
    {!rows.length && <p role="status">No matching equipped moves.</p>}
    <div className="plan-grid">
      {rows.map(({c,moves})=><section key={c.id}>
        <h3>{nameOf(c)} <span className="small muted">{c.player}{c.hpCur <= 0 ? ' · Fainted' : ''}</span></h3>
        {moves.length ? moves.map(m=><MoveRow key={m.name} move={m} foe={foe}/>) : <p className="small muted">No moves equipped.</p>}
      </section>)}
    </div>
  </details>;
}

export function BattleMoves() {
  const s = useGame(), b = s.game.battle;
  if (!b) return null;
  const ids = new Set(b.order.filter(o=>o.ref === 'pc').map(o=>o.id));
  return <TeamMoves team={s.chars.filter(c=>ids.has(c.id))} foes={b.enemies} />;
}
