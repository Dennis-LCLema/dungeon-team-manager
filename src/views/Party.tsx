import { Equipment, gearSummary } from '../components/Equipment';
import { Table } from '../components/Table';
import { TeamMoves } from '../components/TeamMoves';
import { useState } from 'react';
import { Avatar, HpBar, Types, run } from '../components/common';
import { createChar, createManual, equippedOf, MAX_LEVEL, maxHP, nameOf, xpNeed, MAX_TEAM, activeTeam, setReserve } from '../game/rules';
import { nodeById } from '../game/explore';
import { addLog, canEdit, isDM, owns, players, setUi, toast, update, useGame } from '../game/store';
import type { Char } from '../game/types';
import { T, money } from '../lib/util';

export function TeamBanners() {
  const s = useGame(), dg = s.dungeon, b = s.game.battle, n = s.loot.lines.length, dm = isDM();
  const go = (tab: string) => setUi({ tab: dm ? tab : 'play' });
  return (
    <>
      {dg.state === 'prep' ? (
        <section className="card callout row between"><span><b>{dg.name}</b>: Dennis called the team. Lock in your 4 moves.</span>
          <button className="btn sm primary" onClick={() => go('dungeon')}>Go lock moves</button></section>
      ) : null}
      {dg.state === 'in' ? (
        <section className="card callout row between"><span>Exploring <b>{dg.name}</b>, floor {dg.floor} of {dg.floors}.</span>
          <button className="btn sm primary" onClick={() => go('dungeon')}>Open map</button></section>
      ) : null}
      {b && !b.result ? (
        <section className="card callout row between"><span>A battle is on, round {b.round}.</span>
          <button className="btn sm primary" onClick={() => go('battle')}>Go to battle</button></section>
      ) : null}
      {n ? (
        <section className="card row between">
          <span>Loot waiting: {s.loot.lines.map(l => (l.kind === 'money' ? money(l.money) : l.name)).join(', ')}.</span>
          {dm ? <button className="btn sm" onClick={() => setUi({ tab: 'dm' })}>Hand it out</button> : <span className="small muted">Dennis is handing it out.</span>}
        </section>
      ) : null}
    </>
  );
}

function AddForm({ open }: { open: boolean }) {
  const [species, setSpecies] = useState('');
  const [nick, setNick] = useState('');
  const [player, setPlayer] = useState('');
  const [level, setLevel] = useState(1);
  const [shiny, setShiny] = useState(false);
  const lvl = Math.max(1, Math.min(MAX_LEVEL, level || 1));
  const done = (id: string, name: string) => { setUi({ activeId: id, tab: 'sheet' }); setSpecies(''); setNick(''); setShiny(false); toast(`${name} joined the team!`); };
  const add = () => run(() => {
    if (!species.trim()) return toast('Type a species name first.', 'bad');
    const c = createChar(species, nick.trim(), player, lvl);
    if (shiny) c.shiny = true;
    if (activeTeam().length >= MAX_TEAM) c.reserve = true; // team is full: the newcomer waits in the Safe Zone
    update(s => { s.chars.push(c); addLog(`${nameOf(c)} joined the team${player ? ' with ' + player : ''}.`); });
    done(c.id, nameOf(c));
  });
  const addCustom = () => {
    const c = createManual(species, nick.trim(), player, lvl);
    if (shiny) c.shiny = true;
    if (activeTeam().length >= MAX_TEAM) c.reserve = true;
    update(s => { s.chars.push(c); });
    done(c.id, nameOf(c));
  };
  return (
    <details className="card" open={open}>
      <summary>Add a Pokémon</summary>
      <div className="grid2 stack">
        <label>Species<input list="speciesList" placeholder="e.g. Riolu" autoComplete="off" value={species} onChange={e => setSpecies(e.target.value)} /></label>
        <label>Nickname<input placeholder="optional" value={nick} onChange={e => setNick(e.target.value)} /></label>
        <label>Player
          <select value={player} onChange={e => setPlayer(e.target.value)}>
            <option value="">No player (DM's)</option>
            {players().map(u => <option key={u.name}>{u.name}</option>)}
          </select>
        </label>
        <label>Starting level (1–20)<input type="number" min={1} max={20} value={level} onChange={e => setLevel(+e.target.value)} /></label>
      </div>
      <label className="row" style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}><input type="checkbox" checked={shiny} onChange={e => setShiny(e.target.checked)} /> ✨ Shiny (stays shiny when it evolves or Mega Evolves)</label>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn primary" onClick={add}>Add to team</button>
        <button className="btn" onClick={addCustom}>Custom / homebrew Pokémon</button>
      </div>
      <p className="small muted tip" style={{ margin: '8px 0 0' }}>Types, stats, moves and evolutions come from the built-in Pokédex (Gen 1–9).</p>
    </details>
  );
}

export default function Party() {
  const s = useGame(), dm = isDM();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'mine' | 'care'>('all');
  const team = s.chars.filter(c => !c.reserve), away = s.chars.filter(c => c.reserve);
  const needsCare = (c: Char) => c.hpCur < maxHP(c) || !!c.status;
  const matches = (c: Char) => [nameOf(c), c.species, c.player, ...c.types].join(' ').toLowerCase().includes(query.trim().toLowerCase())
    && (filter !== 'mine' || owns(c)) && (filter !== 'care' || needsCare(c));
  const shownTeam = team.filter(matches), shownAway = away.filter(matches);
  const hp = team.reduce((n, c) => n + c.hpCur, 0), hpMax = team.reduce((n, c) => n + maxHP(c), 0);
  // Players swap only in a Safe Zone, between battles and dungeon runs. The DM can any time.
  const busy = (!!s.game.battle && !s.game.battle.result) || s.dungeon.state !== 'idle';
  const canSwap = !busy && (dm || nodeById(s.world.at)?.kind === 'haven');
  const swap = (c: Char, toZone: boolean) => run(() => update(d => { const x = d.chars.find(y => y.id === c.id); if (x && canEdit(x)) setReserve(x, toZone); }));
  const card = (c: Char) => {
    const eq = equippedOf(c), lim = eq.filter(m => m.ppMax != null);
    const pp = lim.reduce((a, m) => a + m.ppCur, 0), ppMax = lim.reduce((a, m) => a + (m.ppMax || 0), 0);
    return (
      <div className="team-member" key={c.id}>
        <button className={`card rcard ${owns(c) ? 'mine' : ''}`} aria-label={`Open ${nameOf(c)}'s character sheet`} aria-description={gearSummary(c)} style={{ font: 'inherit', color: 'inherit', textAlign: 'left', width: '100%' }}
          onClick={() => { setUi({ activeId: c.id, tab: 'sheet' }); window.scrollTo(0, 0); }}>
          <span className="party-face"><Avatar c={c} size={56} /><Equipment c={c} small/></span>
          <div className="info">
            <div className="row between"><span className="name">{nameOf(c)}{c.title && <small className="hero-title">{c.title}</small>}</span><span className="small mono">Lv {c.level}</span></div>
            <div className="small muted">{c.nickname ? T(c.species) + ' · ' : ''}{c.player || 'No player'}{owns(c) ? ' · You' : ''}</div>
            <div className="row" style={{ gap: 4, margin: '4px 0' }}><Types x={c} /></div>
            <div className="row between small health-label"><b>{c.hpCur <= 0 ? 'Fainted' : c.status ? T(c.status) : 'HP'}</b><span className="mono">{c.hpCur} / {maxHP(c)}</span></div>
            <HpBar cur={c.hpCur} max={maxHP(c)} />
            <div className="member-details small muted">
              <span>{eq.length}/4 moves</span><span>PP {pp}/{ppMax}</span><span>XP {c.xp || 0}/{xpNeed(c.level)}</span>
            </div>
            {c.held || c.inDungeon ? <div className="small muted">{c.held ? 'Holds ' + c.held.name : ''}{c.inDungeon ? ' · 🔒 Moves locked' : ''}</div> : null}
            {dm && c.player && (!c.scores || !c.persona?.ok) ? (
              <div className="small" style={{ marginTop: 2 }}><b>Set-up:</b> {c.scores ? 'stats ✔' : c.rollMode === 'own' && !c.rolled ? 'stats: type in their rolls' : 'stats not done'} · {c.persona ? 'quiz ⏳ needs your approval' : 'quiz not done'}</div>
            ) : null}
          </div>
        </button>
        {canEdit(c) && (s.chars.length > 1) ? (
          <button className="btn sm ghost" style={{ margin: '-6px 0 10px' }} disabled={!canSwap || (!!c.reserve && team.length >= MAX_TEAM)}
            title={canSwap ? '' : busy ? 'Not during a battle or a dungeon run.' : 'Only while the team is in a Safe Zone.'} onClick={() => swap(c, !c.reserve)}>
            {c.reserve ? '↩ Call to the team' : '🏠 Send to the Safe Zone'}
          </button>
        ) : null}
      </div>
    );
  };
  return (
    <>
      <section className="team-hero">
        <div className="eyebrow">EXPLORERS’ GUILD</div>
        <h1>Your next adventure<br />starts with your team.</h1>
        <p>Check in on your Pokémon and get ready for the journey ahead.</p>
        <div className="team-stats">
          <div><b>{team.length}<small> / {MAX_TEAM}</small></b><span>Travelling</span></div>
          <div><b>{away.length}</b><span>In the Safe Zone</span></div>
          <div><b>{team.filter(needsCare).length}</b><span>Need care</span></div>
          <div><b>{hpMax ? Math.round(hp / hpMax * 100) : '—'}{hpMax ? <small>%</small> : null}</b><span>Team HP</span></div>
        </div>
      </section>
      <Table />
      <TeamBanners />
      <TeamMoves team={team} />
      {s.chars.length ? <>
        <section className="roster-tools" aria-label="Find Pokémon">
          <label className="team-search">Search your team<input type="search" placeholder="Name, species, player or type…" value={query} onChange={e => setQuery(e.target.value)} /></label>
          <div className="team-filters" role="group" aria-label="Filter Pokémon">
            {([['all', 'Everyone'], ['mine', 'My Pokémon'], ['care', 'Needs care']] as const).map(([key, label]) => <button key={key} className={`btn sm ${filter === key ? 'primary' : ''}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
          </div>
        </section>
        <p className="small muted roster-count" role="status">Showing {shownTeam.length + shownAway.length} of {s.chars.length} Pokémon</p>
        {!shownTeam.length && !shownAway.length ? <div className="card empty-state"><b>No Pokémon match these filters.</b><p>Try another name or show everyone.</p><button className="btn" onClick={() => { setQuery(''); setFilter('all'); }}>Clear filters</button></div> : null}
        <h2 style={{ margin: '4px 0 8px' }}>Travelling team <span className="small muted">{team.length} of {MAX_TEAM}</span></h2>
        <div className="roster team-roster">{shownTeam.map(card)}</div>
        {shownAway.length ? <>
          <h2 style={{ margin: '14px 0 2px' }}>🏠 Waiting in the Safe Zone <span className="small muted">{away.length}</span></h2>
          <p className="small muted" style={{ margin: '0 0 8px' }}>{canSwap ? 'Call one in, or swap it with a team member.' : dm ? 'Not during a battle or a dungeon run.' : 'Travel to a Safe Zone to swap them in. They take no part in battles and earn no XP while they wait.'}</p>
          <div className="roster team-roster">{shownAway.map(card)}</div>
        </> : null}
      </> : <div className="empty-state">No Pokémon on the team yet.{dm ? ' Add the first one below.' : ' Dennis will add them.'}</div>}
      {dm ? <AddForm open={!s.chars.length} /> : null}
    </>
  );
}
