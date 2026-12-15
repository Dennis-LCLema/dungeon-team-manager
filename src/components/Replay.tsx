import {Totals} from './Strategy';
import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import type { Replay } from '../game/types';

function Playback({ tape }: { tape: Replay }) {
  const [index, seek] = useState(0), [playing, play] = useState(false), [speed, setSpeed] = useState(1);
  const last = tape.frames.length - 1, i = Math.min(index, last), f = tape.frames[i];
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (i >= last - 1) play(false);
      seek(Math.min(last, i + 1));
    }, 2200 / speed);
    return () => clearTimeout(timer);
  }, [playing, i, last, speed]);
  const jump = (n: number) => { play(false); seek(n); };
  return <>
    <Totals stats={tape.totals}/>
    <div className="reel" aria-live="polite">
      <div className="small">ROUND {f.round} /  {i + 1} of {last + 1}</div>
      <h3>{f.title}</h3>
      <div className="small">{f.detail}</div>
      {f.max ? <div className="row"><progress aria-label="Target HP" value={f.hp} max={f.max} />{f.hp} / {f.max} HP</div> : null}
    </div>
    <input aria-label="Replay position" type="range" min={0} max={last} value={i} onChange={e => jump(+e.target.value)} />
    <div className="row">
      <button className="btn sm" disabled={!i} onClick={() => jump(i - 1)}>Back</button>
      <button className="btn primary sm grow" disabled={!last} onClick={() => { if (i === last) seek(0); play(!playing); }}>{playing ? 'Pause' : i === last ? 'Replay' : 'Play'}</button>
      <button className="btn sm" disabled={i === last} onClick={() => jump(i + 1)}>Next</button>
      <select aria-label="Replay speed" value={speed} onChange={e => setSpeed(+e.target.value)}>{[0.5, 1, 2].map(v => <option key={v} value={v}>{v}×</option>)}</select>
    </div>
    {tape.skipped ? <small>Showing the latest 60 events.</small> : null}
  </>;
}

export function BattleReplay() {
  const s = useGame(), list = s.game.replays || [], [id, choose] = useState('');
  const tape = list.find(t => t.id === id) || list[0];
  return <section className="card replay">
    <h2>Battle replay</h2>
    {tape ? <>
      <select aria-label="Choose battle" value={tape.id} onChange={e => choose(e.target.value)}>
        {list.map((t, i) => <option key={t.id} value={t.id}>#{list.length - i} · {t.foes} · {t.result || (s.game.battle?.id === t.id ? 'In progress' : 'Ended')}</option>)}
      </select>
      <Playback key={tape.id} tape={tape} />
    </> : <p className="small muted">Your next three battles will appear here as you play.</p>}
  </section>;
}
