import { useState } from 'react';
import { run } from '../components/common';
import { announce } from '../game/explore';
import { BattleReplay } from '../components/Replay';
import { GAP, groupSessions, recapLines } from '../game/recap';
import { addLog, ask, isDM, logKind, toast, update, useGame } from '../game/store';
import type { LogEntry } from '../game/types';
import { ago } from '../lib/util';

const LOGS: [NonNullable<LogEntry['kind']>, string, string][] = [
  ['story', '🗺️ Adventure log', 'Who the team met, where they went, quests, level-ups and the decisions they made.'],
  ['battle', '⚔️ Battle log', 'Battles, XP and moves used outside battle.'],
  ['roll', '🎲 Roll log', 'Dice rolled with the dice button, and ability checks.'],
  ['item', '🎒 Item log', 'Loot, shopping, gifts, storage and items used.'],
];

function Recap({ entries, dm }: { entries: LogEntry[]; dm: boolean }) {
  const [selected, select] = useState(''), [draft, edit] = useState<string | null>(null);
  const [now] = useState(Date.now);
  const groups = groupSessions(entries);
  const current = groups.find(g => g.at(-1)?.id === selected) || groups.find(g => now - g[0].t > GAP) || groups[0];
  if (!current) return <section className="card"><h2>Session recap</h2>Start your adventure or add a story note below to create a recap.</section>;
  const picks = recapLines(current, now);
  const lines = picks.length ? picks : current.filter(x => logKind(x) === 'story').slice(0, 5).reverse().map(x => x.text);
  const body = draft ?? lines.map(l => '• ' + l).join('\n').slice(0, 1800);
  const count = (kind: string) => current.filter(x => logKind(x) === kind).length;
  const show = () => {
    update(() => announce('SESSION RECAP', body.trim(), 'gold'));
    toast('Shared with the team.');
  };
  return <section className="card callout recap">
    <h2>Session recap</h2>
    <select aria-label="Choose session" value={current.at(-1)!.id} onChange={e => { select(e.target.value); edit(null); }}>
      {groups.map(g => <option key={g.at(-1)!.id} value={g.at(-1)!.id}>{new Date(g.at(-1)!.t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {now - g[0].t > GAP ? 'Finished' : 'In progress'}</option>)}
    </select>
    <p className="small muted">{count('story')} story entries · {count('battle')} battle entries · {count('roll')} rolls · {count('item')} item entries</p>
    {dm && draft !== null ? <textarea aria-label="Edit recap" rows={7} maxLength={1800} value={draft} onChange={e => edit(e.target.value)} />
      : <p style={{ whiteSpace: 'pre-line' }}>{body || 'No story highlights in this session yet.'}</p>}
    {dm && <div className="row">
      <button className="btn sm" onClick={() => edit(draft === null ? body : null)}>{draft === null ? 'Edit recap' : 'Reset draft'}</button>
      <button className="btn primary sm" disabled={!body.trim()} onClick={show}>Show everyone</button>
      {draft !== null && <small>Edits apply to this announcement only.</small>}
    </div>}
    <p className="small muted">Based on saved logs. A three-hour break starts a new session.</p>
  </section>;
}

export default function Log() {
  const e = useGame().log.entries, dm = isDM();
  const [note, setNote] = useState('');
  const clear = (kind: string, name: string) => run(async () => {
    if (await ask(`Clear the ${name.replace(/^\S+ /, '').toLowerCase()}?`, 'Clear')) update(s => { s.log.entries = s.log.entries.filter(x => logKind(x) !== kind); });
  });
  const addNote = () => { if (!note.trim()) return; update(s => { addLog(note.trim(), 'story'); s.log.entries[0].note = true; }); setNote(''); };
  return (
    <>
      <Recap entries={e} dm={dm} />
      <BattleReplay />
      {LOGS.map(([kind, name, hint], i) => {
        const list = e.filter(x => logKind(x) === kind);
        return (
          <details className="card" key={kind} open={i === 0}>
            <summary>{name} ({list.length})</summary>
            <div className="row between" style={{ margin: '0 0 8px' }}>
              <span className="small muted">{hint}</span>
              {dm && list.length ? <button className="btn sm danger" onClick={() => clear(kind, name)}>Clear</button> : null}
            </div>
            {kind === 'story' && dm ? (
              <form className="row" style={{ marginBottom: 8 }} onSubmit={ev => { ev.preventDefault(); addNote(); }}>
                <input style={{ flex: 1 }} value={note} maxLength={300} onChange={ev => setNote(ev.target.value)} placeholder="Write down a decision or a conversation, e.g. The team spared the Pale Blade." aria-label="Add to the adventure log" />
                <button className="btn" type="submit" disabled={!note.trim()}>Add</button>
              </form>
            ) : null}
            <div className="log" style={{ maxHeight: 'none' }}>
              {list.length ? list.map(x => (
                <p key={x.id}><span className="small muted">{ago(x.t)}{x.who ? ' · ' + x.who : ''}</span><br />{x.text}</p>
              )) : <p className="muted small">Nothing yet.</p>}
            </div>
          </details>
        );
      })}
    </>
  );
}
