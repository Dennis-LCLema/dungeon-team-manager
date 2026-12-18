import {EncounterBuilder} from '../components/Expedition';
import {Battlefield,Finale} from '../components/Battlefield';
import {shadowAura} from '../game/tactics';
import { Rulings } from '../components/Rulings';
import { SceneEffects } from '../components/SceneEffects';
import { Strategy,Totals } from '../components/Strategy';
import { useStillBattle } from '../components/BattlePortrait';
import { Equipment, gearSummary } from '../components/Equipment';
import { ReadBattle } from '../components/ReadBattle';
import { Table } from '../components/Table';
import { BattleMoves } from '../components/TeamMoves';
import { BattleFX } from '../components/BattleFX';
import { submit } from '../game/submit';
import { Minimap } from '../components/Minimap';
import { useEffect, useState } from 'react';
import { Avatar, HpBar, TypeChip, Types, run } from '../components/common';
import { Die, stillMotion } from '../components/Dice';
import { sfx } from '../lib/sfx';
import { CAST, FIELD_KINDS, FIELD_PRESETS, STATUS, SURPRISE, TCOL } from '../game/data';
import { blessingTarget, specialize, encounterRoles, type EncounterRole, STAGE_NAME, STUNTS, STUNT_EFFECTS, stuntStakes, moveDice, beginBattle, chooseInit, guessStat, pendingFx, moveHelp, moveTraits, traitLabels, abilityInfo, giveCharms, joinBattle, resolveStunt, bGet, buildRivals, setStatus, startRivalSpar, blog, buildEnemy, checkEnd, controls, handleKO, isOut, nextTurn, rollSurprise, setInitRoll, sideOf, startBattle, toHit } from '../game/battle';
import { landscape } from '../components/landscape';
import { aiReady, suggestStunt, type StuntRuling } from '../game/ai';
import { M, MAX_LEVEL, defOf, typesOf, abilityFxText, lootTeam, clampHP, critOn, effectiveness, equippedOf, fmtMega, hpMaxOf, maxHP, megaForms, nameOf, prof, usableBag } from '../game/rules';
import { G, applyGameplay, addLog, announce, ask, isDM, owns, setUi, toast, update, useGame, useUi } from '../game/store';
import type { Battle, Char, Enemy, FieldFx, Fighter, Move, OrderEntry, Shared, Status } from '../game/types';
import { T, fmt, roll, slug, uid } from '../lib/util';

/** Run a turn action for whoever is acting now, inside update(). */
function onTurn(fn: (b: Battle, cur: OrderEntry, actor: Fighter, s: Shared) => void) {
  run(() => applyGameplay(s => {
    const b = s.game.battle;
    if (!b || b.result) return;
    if (b.phase === 'intro') { toast('Wait for the DM to begin the battle.', 'bad'); return; }
    const cur = b.order[b.turn];
    if (!controls(cur)) { toast("It isn't your turn.", 'bad'); return; }
    const actor = bGet(cur);
    if (actor) fn(b, cur, actor, s);
  }));
}

/** One-tap rival fights: the full graduation spar, or any of the Razorwind rivals. */
function RivalBattle() {
  const s = useGame(), rivals = CAST.filter(c => c.team === 'rivals');
  const [pick, setPick] = useState<string[]>(rivals.map(r => r.id));
  const go = (spar: boolean) => run(() => update(d => {
    if (!d.chars.length) throw new Error('Add the team first.');
    if (spar) { startRivalSpar(); return; }
    if (!pick.length) throw new Error('Pick at least one rival.');
    const party = lootTeam();
    startBattle(party.map(c => c.id), buildRivals(pick), null, 'normal', 'Team Razorwind wants a rematch!');
    addLog(`A rival battle against ${rivals.filter(r => pick.includes(r.id)).map(r => r.name).join(', ')} begins!`);
  }));
  return (
    <section className="card callout">
      <h2>⚔️ Rival battle</h2>
      <p className="small muted tip" style={{ marginTop: 0 }}>Team Razorwind fights at your players' levels, as strong as the Pokémon they chose, and they plan their moves. {s.world.sparDone ? '' : 'Start with the graduation spar.'}</p>
      {!s.world.sparDone ? <button className="btn primary" onClick={() => go(true)}>Start the graduation spar</button> : <>
        <div className="row" style={{ gap: 6, marginBottom: 8 }}>
          {rivals.map(r => (
            <label key={r.id} className="tp" style={{ color: 'var(--ink)', fontSize: 14 }}>
              <input type="checkbox" checked={pick.includes(r.id)} onChange={ev => setPick(ev.target.checked ? [...pick, r.id] : pick.filter(x => x !== r.id))} /> {r.name} <span className="small muted">({r.species})</span>
            </label>
          ))}
        </div>
        <button className="btn primary" onClick={() => go(false)}>Start rival battle</button>
      </>}
    </section>
  );
}

function RolePicker({role, change}: {role: EncounterRole; change: (r: EncounterRole)=>void}) {
  return <label>Opponent
    <select value={role} onChange={ev=>change(ev.target.value as EncounterRole)}>
      {Object.entries(encounterRoles).map(([k,[title]])=><option key={k} value={k}>{title}</option>)}
    </select>
    <span className="small muted">{encounterRoles[role][1]}</span>
  </label>;
}

function Tactics({b}: {b: Battle}) {
  const mode = b.tactics || 'normal';
  const tips = { easy:'Varies attacks and targets.', normal:'Weighs damage, accuracy and healing.', hard:'Looks for knockouts and avoids hitting allies.' };
  return <div className="tactics">
    <div className="row between"><b>Enemy AI</b>
      <div className="commands" role="group" aria-label="Enemy AI">
        {(['easy','normal','hard'] as const).map(k=><button key={k} aria-pressed={mode===k} onClick={()=>update(s=>{
          const active = s.game.battle;
          if (isDM() && active?.id === b.id && !active.result) active.tactics = k;
        })}>{T(k)}</button>)}
      </div>
    </div>
    <small className="muted">{tips[mode]}</small>
  </div>;
}

function Setup() {
  const [role, setRole] = useState<EncounterRole>('wild');

  const s = useGame(), bs = s.game.bsetup;
  const [e, setE] = useState({ species: '', level: 1, side: 'enemy' as 'enemy' | 'npc', shadow: true });
  const [surprise, setSurprise] = useState('normal');
  const add = () => run(() => {
    if (!e.species.trim()) return toast('Type a species.', 'bad');
    update(d => { d.game.bsetup.enemies.push(specialize(buildEnemy(e.species.trim(), Math.max(1, Math.min(MAX_LEVEL, e.level || 1)), e.shadow, e.side), role)); });
  });
  const start = () => update(d => {
    const pcs = d.game.bsetup.pcs.map(id => d.chars.find(x => x.id === id)).filter(x => x && !x.reserve) as Char[];
    if (!pcs.length) { toast('Pick at least one team member.', 'bad'); return; }
    if (!d.game.bsetup.enemies.some(x => x.side !== 'npc')) { toast('Add at least one enemy.', 'bad'); return; }
    let sk = surprise, why = '';
    if (sk === 'roll') { const r = rollSurprise(pcs, d.game.bsetup.enemies.filter(x => x.side !== 'npc')); sk = r.kind; why = r.text; }
    startBattle(pcs.map(x => x.id), d.game.bsetup.enemies, null, sk, why);
  });
  return (
    <>
      <RivalBattle />
      <section className="card">
        <h2>1. Who's fighting?</h2>
        {s.chars.length ? s.chars.filter(c => !c.reserve).map(c => (
          <label key={c.id} className="list-item" style={{ flexDirection: 'row', color: 'var(--ink)', fontSize: 15 }}>
            <input type="checkbox" checked={bs.pcs.includes(c.id)} onChange={ev => update(d => {
              const p = d.game.bsetup;
              p.pcs = ev.target.checked ? [...new Set([...p.pcs, c.id])] : p.pcs.filter(x => x !== c.id);
            })} />
            <Avatar c={c} size={32} />
            <span className="grow">{nameOf(c)} <span className="small muted">{c.player || 'DM'} · Lv {c.level} · HP {c.hpCur}/{maxHP(c)}</span></span>
          </label>
        )) : <p className="muted small">Add Pokémon on the Team tab first.</p>}
      </section>
      <section className="card">
        <h2>2. Add enemies and NPCs</h2>
        <div className="grid2 stack">
          <label>Species<input list="speciesList" placeholder="e.g. Houndour" autoComplete="off" value={e.species} onChange={ev => setE({ ...e, species: ev.target.value })} /></label>
          <label>Level<input type="number" min={1} max={20} value={e.level} onChange={ev => setE({ ...e, level: +ev.target.value })} /></label>
          {e.side === 'enemy' && <RolePicker role={role} change={setRole} />}
          <label>Side<select value={e.side} onChange={ev => setE({ ...e, side: ev.target.value as 'enemy' | 'npc' })}><option value="enemy">Enemy</option><option value="npc">Ally NPC (fights with the team)</option></select></label>
          <label className="row" style={{ flexDirection: 'row', fontSize: 14, color: 'var(--ink)', alignSelf: 'end' }}>
            <input type="checkbox" checked={e.shadow} onChange={ev => setE({ ...e, shadow: ev.target.checked })} /> Shadow Pokémon (enemies only)
          </label>
        </div>
        <button className="btn" style={{ marginTop: 10 }} onClick={add}>Add</button>
        {bs.enemies.map((x, i) => (
          <div className="list-item" key={x.id}><Avatar c={x} size={32} />
            <span className="grow">{x.name} <span className="small muted">{x.side === 'npc' ? 'Ally NPC' : x.role ? encounterRoles[x.role][0] + ' · ' + T(x.species) : 'Enemy'} · Lv {x.level} · HP {x.hpMax}</span> <Types x={x} /></span>
            <button className="btn sm ghost danger" aria-label="Remove" onClick={() => update(d => { d.game.bsetup.enemies.splice(i, 1); })}>✕</button>
          </div>
        ))}
      </section>
      <section className="card"><h2>3. How does it start?</h2>
        <select aria-label="How the battle starts" value={surprise} onChange={ev => setSurprise(ev.target.value)}>
          <option value="normal">Normal</option><option value="roll">Roll for surprise (awareness vs stealth)</option>
          <option value="ambush">Ambush: the team is caught off guard</option><option value="jump">The team gets the jump on the foes</option>
        </select>
      </section>
      <button className="btn primary" style={{ width: '100%', padding: 12 }} onClick={start}>Ask for initiative</button>
      <p className="small muted tip" style={{ textAlign: 'center' }}>You move enemies and NPCs. Each player acts on their own Pokémon's turn from their device.</p>
    </>
  );
}

const ord = (n: number) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');

/** One fighter's initiative dice: they tumble through random faces, then land on the real roll and show the total. */
function InitRoll({ o, delay, quiet }: { o: OrderEntry; delay: number; quiet?: boolean }) {
  const [wait] = useState(delay); // keep the first delay, so a re-sorted list doesn't re-roll everyone
  const [rolling, setRolling] = useState(() => !quiet && !stillMotion());
  useEffect(() => {
    const t = setTimeout(() => setRolling(false), wait + 1000);
    return () => clearTimeout(t);
  }, [wait]);
  return (
    <span className="mono small initroll">
      <Die value={o.r1} rolling={rolling} size={38} ms={1000} delay={wait} />
      {o.r2 != null ? <Die value={o.r2} rolling={rolling} size={38} ms={1000} delay={wait + 90} /> : null}
      {rolling ? null : <span>{o.mod != null ? fmt(o.mod) : ''} = <b>{o.init}</b></span>}
    </span>
  );
}

/** A hero whose initiative is hidden until its player chooses: the app's roll, or real dice the DM types in. */
function InitWait({ o, x, rules }: { o: OrderEntry; x: Char; rules: Shared['rules'] }) {
  const manual = rules.ownDice || o.manual;
  if (!owns(x)) return <span className="small muted initwait">{x.player} · {manual ? o.r2 != null ? 'Enter lower of two d20s' : 'Awaiting real d20' : 'Choosing dice'}</span>;
  if (!manual) return (
    <span className="row initwait" style={{ gap: 6 }}>
      <button className="btn sm primary" onClick={() => run(() => submit({ kind: 'initiative', actor: o.id }))}>Auto-roll</button>
      <button className="btn sm" onClick={() => update(() => chooseInit(o.id, true))}>I'll roll my own</button>
    </span>
  );
  return (
    <span className="small initwait">{o.r2 != null ? 'Roll two d20s and tell the DM the lower result.' : 'Roll a d20 and tell the DM.'}{rules.ownDice ? null : <> <button className="btn sm ghost" onClick={() => run(() => submit({ kind: 'initiative', actor: o.id }))}>Let the app roll</button></>}</span>
  );
}

/** Everyone's place in the turn order, starting with whoever is acting, so players can plan ahead. */
function TurnOrder({ b }: { b: Battle }) {
  if (b.result || b.phase === 'intro') return null;
  const seq = b.order.slice(b.turn).concat(b.order.slice(0, b.turn));
  let pos = 0;
  return (
    <section className="initiative-strip" aria-label="Turn order">
      <div className="round-badge"><small>Round</small><strong>{b.round}</strong></div>
      <ol className="lineup" key={b.round + ':' + b.turn}>
        {seq.map(o => {
          const x = bGet(o);
          if (!x) return null;
          const out = isOut(x), when = out ? 'Out' : pos === 0 ? 'Now' : pos === 1 ? 'Next' : `In ${pos}`;
          if (!out) pos++;
          return (
            <li key={o.id} className={`${when === 'Now' ? 'now' : ''} ${out ? 'out' : ''} ${sideOf(o) === 'enemy' ? 'foe' : ''} ${o.ref === 'pc' && owns(x as Char) ? 'me' : ''}`}>
              <Avatar c={x} size={32} />
              <div><small>{when}{o.ref === 'pc' && owns(x as Char) ? ' · You' : ''}</small>
              <b>{nameOf(x)}</b></div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Intro({ b }: { b: Battle }) {
  const dm = isDM(), rules = useGame().rules;
  const mine = b.order.map((o, i) => [o, i] as const).filter(([o]) => o.ref === 'pc' && owns(bGet(o) as Char));
  const pending = b.order.filter(o => o.wait);
  const shown = mine.filter(([o]) => !o.wait);
  useEffect(() => { sfx('dice'); }, []);
  // A player first watches their own dice thrown and landing, big. Then the full turn order appears with everyone's numbers.
  const [stage, setStage] = useState<'roll' | 'land' | 'list'>(() => (shown.length && !dm && !stillMotion() ? 'roll' : 'list'));
  // Rows the player just watched land show their numbers without rolling a second time.
  const [showcased] = useState(() => new Set(stage === 'list' ? [] : shown.map(([o]) => o.id)));
  useEffect(() => {
    if (stage === 'list') return;
    const t = setTimeout(() => setStage(stage === 'roll' ? 'land' : 'list'), stage === 'roll' ? 1200 : 1700);
    return () => clearTimeout(t);
  }, [stage]);
  if (stage !== 'list') return (
    <button type="button" className="card callout intro myrolls" aria-label="Your initiative roll. Tap to skip." onClick={() => setStage('list')}>
      <h2 style={{ margin: 0 }}>Roll for initiative!</h2>
      <div className="myrolls-row">
        {shown.map(([o]) => {
          const x = bGet(o)!;
          return (
            <div key={o.id} className="myroll">
              <Avatar c={x} size={44} /><b>{nameOf(x)}</b>
              <div className="row" style={{ gap: 10, justifyContent: 'center', flexWrap: 'nowrap' }}>
                <Die value={o.r1} rolling={stage === 'roll'} size={96} ms={1200} from={['-40vw', '18vh']} />
                {o.r2 != null ? <Die value={o.r2} rolling={stage === 'roll'} size={96} ms={1200} delay={90} from={['-40vw', '18vh']} /> : null}
              </div>
              {stage === 'land'
                ? <div className="mono">{o.r2 != null ? `lower of the two, ${Math.min(o.r1, o.r2)} ` : `${o.r1} `}{fmt(o.mod)} = <b style={{ fontSize: 22 }}>{o.init}</b></div>
                : <div className="small muted">Rolling…</div>}
            </div>
          );
        })}
      </div>
      <span className="small muted">Tap to skip</span>
    </button>
  );
  return (
    <div className="card callout intro anim">
      <div className="row" style={{ gap: 12, flexWrap: 'nowrap' }}>
        <svg className="d20" width="44" height="44" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 21 7v10l-9 5-9-5V7z" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M12 2 7.5 9.5h9zM3 7l4.5 2.5L3 17M21 7l-4.5 2.5L21 17M7.5 9.5 12 22l4.5-12.5" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg>
        <div><h2 style={{ margin: 0 }}>Roll for initiative!</h2><div className="small muted">Higher rolls act first.</div></div>
      </div>
      {b.surprise !== 'normal' ? (
        <div className={`surprise s-${b.surprise}`}><b>{SURPRISE[b.surprise].n}</b> {SURPRISE[b.surprise].d}{b.why ? <div className="small" style={{ marginTop: 4 }}>{b.why}</div> : null}</div>
      ) : b.why ? <p className="small muted">{b.why} No one was caught off guard.</p> : null}
      {mine.length ? <p className="mypos">{mine.map(([o, i]) => <span key={o.id}><b>{nameOf(bGet(o)!)}</b> {o.wait ? 'needs an initiative roll' : pending.length ? 'has rolled' : <>goes <b>{ord(i + 1)}</b> of {b.order.length}</>}<br /></span>)}</p> : null}
      <ol className="initlist">
        {b.order.map((o, i) => {
          const x = bGet(o);
          if (!x) return null;
          return (
            <li key={o.id} className={`${sideOf(o) === 'enemy' ? 'foe' : ''} ${o.ref === 'pc' && owns(x as Char) ? 'me' : ''}`} style={{ '--d': i * 0.18 + 's' } as React.CSSProperties}>
              <span className="ipos">{pending.length ? '·' : i + 1}</span><Avatar c={x} size={30} />
              <span className="grow"><b>{nameOf(x)}</b> <span className="small muted">{sideOf(o) === 'enemy' ? 'Foe' : 'Team'}</span></span>
              {o.wait ? <InitWait o={o} x={x as Char} rules={rules} /> : <InitRoll key={`${o.r1}:${o.r2}`} o={o} delay={i * 180} quiet={showcased.has(o.id)} />}
              {dm ? (
                <input type="number" min={1} max={20} className="initedit" key={o.r1 + (o.wait ? 'w' : '')} defaultValue={o.wait ? '' : o.r1} placeholder="d20" title="Type the d20 they rolled with their own dice" aria-label={`d20 that ${nameOf(x)} rolled`}
                  onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                  onBlur={e => { const v = +e.target.value; if (Number.isInteger(v) && v >= 1 && v <= 20 && (o.wait || v !== o.r1)) update(() => setInitRoll(o.id, v)); else e.target.value = o.wait ? '' : String(o.r1); }} />
              ) : null}
            </li>
          );
        })}
      </ol>
      {dm ? (
        <div className="row" style={{ marginTop: 12 }}>
          {pending.length ? <button className="btn" onClick={async () => {
            if (await ask('Use computer rolls for all remaining characters, including anyone rolling real dice?', 'Auto-roll remaining')) update(d => {
              if (d.game.battle?.id === b.id) pending.forEach(o => chooseInit(o.id, false));
            });
          }}>Auto-roll remaining ({pending.length})</button> : null}
          <button className="btn primary" disabled={!!pending.length} onClick={() => update(() => beginBattle())}>Begin battle</button>
          <span className="small muted">Someone re-rolled with their own dice? Type their d20 in the box next to their name.</span>
        </div>
      ) : <p className="small muted" style={{ margin: '10px 0 0' }}>Plan your moves. Dennis will start the fight.</p>}
    </div>
  );
}

function TurnPanel({ b }: { b: Battle }) {
  const dm = isDM(), cur = b.order[b.turn], actor = bGet(cur)!, mySide = sideOf(cur);
  const foes = b.order.filter(o => sideOf(o) !== mySide && !isOut(bGet(o)));
  const allies = b.order.filter(o => sideOf(o) === mySide && !isOut(bGet(o)));
  const tgtList = [...foes, ...allies];
  const pick = useUi().target, setPick = (id: string) => setUi({ target: id });
  const [mode, setMode] = useState<'moves' | 'bag' | 'actions'>('moves');
  const [itemSel, setItemSel] = useState(0);
  const [assistSel, setAssistSel] = useState(0);
  const rules = useGame().rules, realDice = !!rules.ownDice;
  const [ownMove, setOwnMove] = useState<number | null>(null);
  const [ownD20, setOwnD20] = useState('');
  const [ownDmg, setOwnDmg] = useState('');
  const charging = b.charge?.[actor.id], locked = b.lock?.[actor.id], forced = charging?.move || locked?.move;
  const want = charging ? charging.target : b.ask && ownMove == null ? b.ask.target : pick; // a player waiting on real dice already chose the target
  const tgtId = tgtList.some(o => o.id === want) ? want : tgtList[0]?.id;
  const tgtO = b.order.find(o => o.id === tgtId), tgt = tgtO ? bGet(tgtO) : null, tgtFoe = !!tgtO && sideOf(tgtO) !== mySide;
  const isPc = cur.ref === 'pc', hero = isPc ? (actor as Char) : null;
  // Real dice for this turn: the DM set it for everyone, or this hero's player chose it. Chosen before the roll, never after.
  const diceKey = String(hero?.player || '').toLowerCase(), own = isPc && (realDice || !!rules.dice?.[diceKey]);
  const moves: Move[] = isPc ? equippedOf(hero!) : actor.moves;
  const shadowFoes = foes.map(o => bGet(o) as Enemy).filter(x => x?.shadow);
  const readyAssists = hero ? hero.assists.map((a, i) => [a, i] as const).filter(([a]) => !a.used) : [];
  const downed = mySide === 'team' ? b.order.filter(o => o.ref === 'pc' && (bGet(o)?.hpCur || 0) <= 0).map(o => bGet(o) as Char) : [];
  const bag = hero ? usableBag(hero) : [];
  const [reviveId, setReviveId] = useState('');
  const revive = bag[itemSel] && defOf(bag[itemSel][0])?.fx.revive;
  const recipient = downed.find(x => x.id === reviveId) || downed[0];
  const abil = hero ? abilityInfo(hero) : null;
  const canMega = !!hero && hero.megaReady && hero.megaOn == null && !b.megaUsed?.[hero.id] && megaForms(hero).length > 0;
  const effTag = (m: Move) => {
    if (!tgt || !tgtFoe || m.cls === 'status' || !m.dice) return null;
    const e = effectiveness(m.type, tgt);
    return e === 0 ? <span className="eff none">No effect</span> : e > 1 ? <span className="eff up">Super effective</span> : e < 1 ? <span className="eff down">Not very effective</span> : null;
  };
  const target = (s: Shared) => { const o = s.game.battle!.order.find(x => x.id === tgtId); return o ? bGet(o) : null; };

  // Only the DM can type in dice a player rolled by hand, so hits and crits can't be made up.
  const fire = (i: number, typed?: { d20: number; dmg?: number }) => run(async () => {
    await submit({ kind: 'move', actor: actor.id, target: tgtId, name: moves[i].name, manual: dm ? typed : undefined });
    setOwnMove(null);
  });
  const noPunch = isPc && !moves.some(m => m.dice && m.cls !== 'status' && (m.ppMax == null || m.ppCur > 0));
  const doStruggle = () => run(() => submit({ kind: 'struggle', actor: actor.id, target: tgtId }));
  const pickMove = (i: number) => {
    const tm = moves[i] ? moveTraits(moves[i]) : {};
    if (own && moves[i]?.dice && moves[i].cls !== 'status' && !tm.ohko && !(tm.charge && !charging)) {
      // Real dice: the DM types the numbers. A player's pick waits on every screen until the DM does.
      if (dm) { setOwnMove(i); setOwnD20(''); setOwnDmg(''); }
      else onTurn((bb, _c, a) => { bb.ask = { move: i, target: tgtId || '' }; blog(`${nameOf(a)} picks ${T(moves[i].name)} and rolls real dice.`); });
      return;
    }
    fire(i);
  };
  // Preview of a player's own d20: same math the engine uses.
  const omIdx = ownMove ?? (dm && b.ask ? b.ask.move : null), om = omIdx != null ? moves[omIdx] : null, d20 = Math.round(+ownD20);
  const dropAsk = () => { setOwnMove(null); if (b.ask) update(d => { if (d.game.battle?.ask) { if (!isDM()) blog(`${nameOf(actor)} changed their mind before rolling.`); delete d.game.battle.ask; } }); };
  // What the dice are for this move right now: a quick move thrown in as a bonus action uses its smaller dice.
  const diceOf = (m: Move) => moveDice(actor, m, tgt, isPc && !!moveTraits(m).quick);
  // No attack roll for an area move or the second turn of a two-turn move: only damage is rolled.
  const noRoll = (m: Move) => !!moveTraits(m).area || charging?.move === m.name;
  const quickUsed = !!b.flags?.[actor.id]?.quickUsed;
  const omArea = !!om && noRoll(om);
  // An area move has no attack roll: the player only rolls damage.
  const ownCheck = om && omArea ? { bonus: 0, def: 0, defName: '', crit: false, total: 0, hit: true } : om && tgt && d20 >= 1 && d20 <= 20 ? (() => {
    const { bonus, def, defName } = toHit(actor, om, tgt), crit = d20 >= critOn(actor);
    return { bonus, def, defName, crit, total: d20 + bonus, hit: d20 !== 1 && (crit || d20 + bonus >= def) };
  })() : null;
  const applyOwn = () => {
    if (omIdx == null || !ownCheck) return toast('Type the d20 they rolled (1 to 20).', 'bad');
    const dmg = Math.round(+ownDmg);
    if (ownCheck.hit && !(ownDmg !== '' && dmg >= 0)) return toast('Type their damage roll.', 'bad');
    fire(omIdx, { d20, dmg: ownCheck.hit ? dmg : undefined });
  };
  const purify = (typed?: number) => onTurn((bb, _c, a) => {
    const t = target(G()) as Enemy | null;
    if (!t || t.kind !== 'enemy' || !t.shadow) { toast('Target a Shadow Pokémon to purify.', 'bad'); return; }
    const boost = bb.boost?.[a.id] || 0;
    t.purifier = a.id;
    if (boost) delete bb.boost[a.id];
    const real = isDM() && typed != null;
    const r = real ? typed! : boost ? Math.max(roll(20), roll(20)) : roll(20), bonus = prof(a.level) + M(a, 'heart'), tot = r + bonus;
    if (tot >= 12) {
      const amt = 20 + Math.max(0, M(a, 'heart')) * 5 + boost;
      t.heartGauge = Math.max(0, t.heartGauge - amt);
      blog(`${nameOf(a)} reaches out to ${t.name} (${r}${fmt(bonus)} = ${tot} vs 12${real ? ', real dice' : ''}). Heart Gauge −${amt} → ${t.heartGauge}.${t.heartGauge <= 30 ? ' Its heart is ready to open. Knock it out to purify it!' : ''}`);
    } else blog(`${nameOf(a)} tries to reach ${t.name} (${tot} vs 12), but its heart stays shut.`);
    nextTurn();
  });
  // Purify with real dice goes through the same wait-for-the-DM step as an attack (move -1).
  const askPurify = () => {
    if (!tgt || tgt.kind !== 'enemy' || !tgt.shadow) return toast('Target a Shadow Pokémon to purify.', 'bad');
    if (!own) return purify();
    if (dm) { setOwnMove(-1); setOwnD20(''); }
    else onTurn((bb, _c, a) => { bb.ask = { move: -1, target: tgtId || '' }; blog(`${nameOf(a)} reaches out to ${nameOf(tgt)} and rolls real dice.`); });
  };
  const heartBonus = prof(actor.level) + M(actor, 'heart'), askMv = b.ask && b.ask.move >= 0 ? moves[b.ask.move] : null;
  // Stunts: the player says what they do, the DM says how hard it is, then the dice decide.
  const [stuntOpen, setStuntOpen] = useState(false);
  const [stuntText, setStuntText] = useState('');
  const [stuntStat, setStuntStat] = useState('spe');
  const [stuntAuto, setStuntAuto] = useState(true); // follow the wording until the player picks an ability themselves
  const [stuntD20, setStuntD20] = useState('');
  const stunted = !!b.flags?.[actor.id]?.stunted;
  const askStunt = () => {
    if (stuntText.trim().length < 3) return toast('Say what your Pokémon does.', 'bad');
    onTurn((bb, _c, a) => { bb.stunt = { id: a.id, text: stuntText.trim(), stat: stuntStat, ...(tgtFoe && tgtId ? { target: tgtId } : {}) }; blog(`${nameOf(a)} wants to try a stunt: “${stuntText.trim()}”`); });
    setStuntOpen(false); setStuntText(''); setStuntAuto(true);
  };
  // The DM approves by saying how hard it is; then the player rolls (or the DM does, or types in their real d20).
  const aimO = b.order.find(o => o.id === b.stunt?.target), stuntAim = aimO ? bGet(aimO) : null; // the foe the player picked, not the one selected on this screen
  const ruleStunt = (level: string) => update(d => { const st = d.game.battle?.stunt; if (st && isDM()) { st.level = level; blog(`Dennis allows it: ${STUNTS[level].n} (${STUNTS[level].dc}).`); } });
  const rollStunt = (useTyped: boolean) => run(() => {
    const t = Math.round(+stuntD20);
    if (useTyped && !(t >= 1 && t <= 20)) return toast('Type the d20 they rolled (1 to 20).', 'bad');
    update(() => resolveStunt(useTyped ? t : undefined));
    setStuntD20('');
  });
  const STATS6: [string, string][] = [['atk', 'STR'], ['spe', 'DEX'], ['def', 'CON'], ['spa', 'INT'], ['spd', 'WIS'], ['heart', 'CHA']];
  const doItem = () => run(async () => {
    // A Friend Charm works once, so a slip of the thumb mustn't spend it.
    const sm = bag[itemSel]?.[0].summon;
    if (sm && !(await ask(`Call ${T(sm.species)} (level ${sm.level}) into this battle? The ${bag[itemSel][0].name} only works once, and it uses this turn.`, `Call ${T(sm.species)}`))) return;
    spendItem();
  });
  const spendItem = () => {
    const sel = bag[itemSel];
    if (sel) run(() => submit({ kind: 'item', actor: actor.id, target: revive ? recipient?.id : tgtId, index: sel[1], name: sel[0].name }));
  };
  const rally = (id: string) => onTurn((_bb, _c, a, s) => {
    const x = s.chars.find(y => y.id === id);
    if (!isDM() || !x || x.hpCur > 0) return;
    x.hpCur = Math.min(maxHP(x), Math.max(1, roll(8) + M(a, 'heart')));
    blog(`${nameOf(a)} helps ${nameOf(x)} back up! ${nameOf(x)} is back with ${x.hpCur} HP.`);
    nextTurn();
  });
  const assist = () => run(() => submit({ kind: 'assist', actor: actor.id, target: tgtId, index: readyAssists[assistSel]?.[1] ?? -1 }));
  const mega = () => onTurn((bb, _c, a) => {
    const x = a as Char;
    if (!x.megaReady || x.megaOn != null || bb.megaUsed?.[x.id] || !megaForms(x).length) { toast("This Pokémon can't Mega Evolve right now.", 'bad'); return; }
    const f = megaForms(x)[x.megaForm || 0], before = nameOf(x);
    x.megaOn = x.megaForm || 0;
    bb.megaUsed = bb.megaUsed || {};
    bb.megaUsed[x.id] = true;
    blog(`${before} is reacting to its ${f[4] || 'Mega Stone'}! ${before} Mega Evolved into ${fmtMega(f[0])}!`);
    addLog(`${before} Mega Evolved!`);
    announce({ kind: 'mega', char: x.id, name: before, to: fmtMega(f[0]), species: x.species, form: slug(f[0]), types: f[1], shiny: x.shiny });
    toast(`${before} Mega Evolved! Now pick a move.`);
  });

  const ability = () => run(() => submit({ kind: 'ability', actor: actor.id, target: tgtId }));

  return (
    <div className="card turn command">
      <div className="row between">
        <div><small className="cmd-title">{isPc ? owns(hero) ? 'Your turn' : (hero?.player || 'Team') + ' · DM controls' : mySide === 'enemy' ? 'Enemy turn' : 'Ally turn'}</small>
        <h2 style={{ margin: 0 }}>{nameOf(actor)}</h2></div>
        {!isPc && dm ? <button className="btn primary" onClick={() => run(() => submit({ kind: 'auto', actor: actor.id }))}>Auto turn</button>
          : <b className="mono small">{actor.hpCur} / {hpMaxOf(actor)} HP</b>}
      </div>
      {pendingFx(actor).length || actor.status ? (
        <div className="row small" style={{ gap: 6, marginTop: 6 }}>
          {actor.status ? <span className="tag">{STATUS[actor.status].g} {STATUS[actor.status].n}: {STATUS[actor.status].d}</span> : null}
          {pendingFx(actor).map(w => <span key={w.t} className={`eff ${w.good ? 'up' : 'down'}`}>{w.t}</span>)}
        </div>
      ) : null}
      {b.stunt ? (
        <div className="banner">
          <b>🤸 Stunt:</b> “{b.stunt.text}” <span className="small muted">{STATS6.find(x => x[0] === b.stunt!.stat)?.[1]} check {fmt(M(actor, b.stunt.stat as 'atk'))}</span>
          {!b.stunt.level ? (dm ? (
            <div className="row" style={{ marginTop: 8, gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <select aria-label="Ability the stunt uses" style={{ width: 'auto' }} value={b.stunt.stat} onChange={e => { const v = e.target.value; update(d => { if (d.game.battle?.stunt) d.game.battle.stunt.stat = v; }); }}>
                {STATS6.map(([k, l]) => <option key={k} value={k}>{l} {fmt(M(actor, k as 'atk'))}</option>)}
              </select>
              {b.stunt.target ? <select aria-label="What the stunt does" style={{ width: 'auto' }} value={b.stunt.effect || ''} onChange={e => { const v = e.target.value; update(d => { const st = d.game.battle?.stunt; if (st) st.effect = v; }); }}>
                <option value="">Sets up the next attack</option>
                {STUNT_EFFECTS.map(k => <option key={k} value={k}>Lowers the foe's {STAGE_NAME[k]}</option>)}
              </select> : null}
              {Object.entries(STUNTS).map(([k, v]) => <button key={k} className="btn sm primary" onClick={() => ruleStunt(k)}>{v.n} ({v.dc})</button>)}
              <button className="btn sm ghost" onClick={() => update(d => { if (d.game.battle) { blog('Dennis says no to the stunt.'); delete d.game.battle.stunt; } })}>Not this time</button>
              {aiReady() ? <StuntAdvice key={b.stunt.text} text={b.stunt.text} actor={actor} target={stuntAim} onUse={r => { update(d => { const st = d.game.battle?.stunt; if (st) Object.assign(st, { stat: r.stat, effect: r.effect === 'attack' ? '' : r.effect, win: r.win, fail: r.fail }); }); ruleStunt(r.level); }} /> : null}
            </div>
          ) : <div className="small" style={{ marginTop: 4 }}><span className="spin" /> Waiting for Dennis to say how hard it is.</div>) : (
            <>
              <div style={{ marginTop: 6 }}><b>Dennis allows it: {STUNTS[b.stunt.level].n}.</b> Roll a <b>d20 {fmt(M(actor, b.stunt.stat as 'atk'))}</b> ({STATS6.find(x => x[0] === b.stunt!.stat)?.[1]}). You need <b>{STUNTS[b.stunt.level].dc}</b> or more.</div>
              <div className="small"><b>If it works:</b> {stuntStakes(b).win}. <b>If it fails:</b> {stuntStakes(b).fail}. Either way you still pick a move this turn.</div>
              <div className="row" style={{ marginTop: 8, gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                {own && !dm ? <span className="small">🎲 Roll your real d20 and tell Dennis the number.</span>
                  : !own ? <button className="btn primary" onClick={() => rollStunt(false)}>🎲 Roll{dm && isPc && !owns(hero) ? ' for them' : ''}</button> : null}
                {dm ? <>
                  <input type="number" min={1} max={20} value={stuntD20} onChange={e => setStuntD20(e.target.value)} placeholder={own ? 'their d20' : 'real d20'} aria-label="The d20 they rolled with real dice" style={{ width: 96 }} />
                  <button className="btn sm" disabled={stuntD20 === ''} onClick={() => rollStunt(true)}>Use their roll</button>
                  <button className="btn sm ghost" onClick={() => update(d => { if (d.game.battle) { blog('Dennis calls off the stunt.'); delete d.game.battle.stunt; } })}>Cancel</button>
                </> : null}
              </div>
            </>
          )}
        </div>
      ) : null}
      {charging ? <div className="banner">⏳ <b>{T(charging.move)}</b> lands now. Tap it to finish the move.</div>
        : locked ? <div className="banner">🔒 <b>{T(locked.move)}</b> keeps going{locked.left > 0 ? `: ${locked.left} more turn${locked.left > 1 ? 's' : ''} after this one` : ''}. It's the only thing you can do.</div> : null}
      <label className="target-picker">Target
        <select value={tgtId} onChange={e => setPick(e.target.value)} title="You can also tap a Pokémon in the battle scene.">
          {tgtList.map(o => { const x = bGet(o)!; return <option key={o.id} value={o.id}>{sideOf(o) === mySide ? 'Ally: ' : ''}{nameOf(x)} ({x.hpCur}/{hpMaxOf(x)} HP)</option>; })}
        </select>
      </label>
      {!forced && <div className="commands" role="group" aria-label="Choose an action">
        <button aria-pressed={mode === 'moves'} onClick={() => setMode('moves')}>Moves</button>
        {hero && <button aria-pressed={mode === 'bag'} onClick={() => setMode('bag')}>Bag · {bag.reduce((n, [it]) => n + it.qty, 0)}</button>}
        <button aria-pressed={mode === 'actions'} onClick={() => setMode('actions')}>More actions</button>
      </div>}
      <div hidden={mode !== 'moves' && !forced && !b.ask}>
      <div className="row between" style={{ marginBottom: 8 }}>
        <span className="small muted" style={{ fontWeight: 600 }}>Choose a move</span>
        {isPc && dm ? (
          <label className="row" style={{ flexDirection: 'row', fontSize: 13, color: 'var(--ink)' }}>
            <input type="checkbox" checked={realDice} onChange={e => { const on = e.target.checked; setOwnMove(null); update(d => { d.rules.ownDice = on; if (d.game.battle) delete d.game.battle.ask; }); }} /> Everyone rolls real dice (I type them in)
            {own && !realDice ? <span className="tag good">{hero!.player} chose real dice</span> : null}
          </label>
        ) : isPc && owns(hero) ? (
          <label className="row" style={{ flexDirection: 'row', fontSize: 13, color: 'var(--ink)' }} title="Choose before you pick a move. Once the app has rolled, that roll stands.">
            <input type="checkbox" checked={own} disabled={realDice} onChange={e => { const on = e.target.checked; update(d => { (d.rules.dice ||= {})[diceKey] = on; if (!on && d.game.battle?.ask) { blog(`${nameOf(actor)} switched back to the app's dice.`); delete d.game.battle.ask; } }); }} /> I'll roll my own dice
          </label>
        ) : null}
      </div>
      {b.ask && !dm ? (
        <div className="banner">
          <b>🎲 Roll your dice!</b> {b.ask.move === -1 ? <>Heart check{tgt ? <> on <b>{nameOf(tgt)}</b></> : null}.</> : <><b>{T(askMv?.name || 'Your move')}</b>{tgt ? <> on <b>{nameOf(tgt)}</b></> : null}.</>}
          <ol className="small" style={{ margin: '6px 0 0', paddingLeft: 20 }}>
            {askMv && noRoll(askMv) ? <li>No attack roll: roll <b>{diceOf(askMv)}</b> for damage and tell Dennis the total. {moveTraits(askMv).area ? 'Everyone caught makes' : 'The target makes'} a DEX save; the app rolls it.</li> : <li>Roll a <b>d20</b> and tell Dennis the number on the die.</li>}
            {askMv && noRoll(askMv) ? null : b.ask.move === -1 ? <li>The app adds your <b>{fmt(heartBonus)}</b>. You need 12 or more.</li> : <>
              <li>The app adds your <b>{askMv && tgt ? fmt(toHit(actor, askMv, tgt).bonus) : '+0'}</b> to hit and shows hit or miss.</li>
              <li>If it hits, roll <b>{askMv ? diceOf(askMv) : ''}</b> for damage and tell Dennis the total. The app adds your bonuses{askMv && moveTraits(askMv).hits ? ' and rolls the extra hits' : ''}.</li>
            </>}
          </ol>
          <div className="row" style={{ marginTop: 8 }}><button className="btn sm" onClick={dropAsk}>Pick something else</button></div>
        </div>
      ) : null}
      {own && omIdx === -1 && dm ? (
        <div className="loot" style={{ marginBottom: 10 }}>
          <b>Purify</b> on <b>{tgt ? nameOf(tgt) : '?'}</b>
          <div className="row" style={{ marginTop: 8, alignItems: 'flex-end' }}>
            <label style={{ width: 220 }}>Their d20 for the Heart check{b.boost?.[actor.id] ? ' (roll twice, keep the higher)' : ''}<input type="number" min={1} max={20} autoFocus value={ownD20} onChange={e => setOwnD20(e.target.value)} /></label>
          </div>
          {d20 >= 1 && d20 <= 20 ? <p className="small" style={{ margin: '8px 0' }}>{d20}{fmt(heartBonus)} = <b>{d20 + heartBonus}</b> vs 12: <b>{d20 + heartBonus >= 12 ? 'It works!' : 'Its heart stays shut.'}</b></p> : null}
          <div className="row">
            <button className="btn primary" disabled={!(d20 >= 1 && d20 <= 20)} onClick={() => purify(d20)}>Apply</button>
            <button className="btn ghost" onClick={dropAsk}>Cancel</button>
          </div>
        </div>
      ) : null}
      {own && om && dm ? (
        <div className="loot" style={{ marginBottom: 10 }}>
          <b>{T(om.name)}</b> on <b>{tgt ? nameOf(tgt) : '?'}</b>
          <div className="row" style={{ marginTop: 8, alignItems: 'flex-end' }}>
            {omArea ? null : <label style={{ width: 130 }}>Their d20 roll<input type="number" min={1} max={20} autoFocus value={ownD20} onChange={e => setOwnD20(e.target.value)} /></label>}
            {ownCheck?.hit ? <label style={{ flex: 1, minWidth: 160 }}>Their damage roll ({diceOf(om)}{ownCheck.crit ? ', roll it twice for the crit' : ''})<input type="number" min={0} value={ownDmg} onChange={e => setOwnDmg(e.target.value)} /></label> : null}
          </div>
          {omArea ? <p className="small" style={{ margin: '8px 0' }}>No attack roll. {moveTraits(om).area ? 'Everyone caught makes' : 'The target makes'} a DEX save; the app rolls it.</p> : ownCheck ? (
            <p className="small" style={{ margin: '8px 0' }}>
              {d20}{fmt(ownCheck.bonus)} = <b>{ownCheck.total}</b> vs {ownCheck.defName} {ownCheck.def}: <b>{ownCheck.hit ? (ownCheck.crit ? 'Critical hit!' : 'Hit!') : 'Miss.'}</b>
              {ownCheck.hit ? ' The app adds their usual damage bonuses and type effectiveness.' : ''}
            </p>
          ) : <p className="small muted tip" style={{ margin: '8px 0' }}>The app adds their attack bonus and checks it against the target.</p>}
          <div className="row">
            <button className="btn primary" onClick={applyOwn} disabled={!ownCheck}>{ownCheck && !ownCheck.hit ? 'Confirm miss' : 'Apply'}</button>
            <button className="btn ghost" onClick={dropAsk}>Pick another move</button>
          </div>
        </div>
      ) : null}
      <div className="movegrid">
        {moves.length ? moves.map((m, i) => {
          if (forced && m.name !== forced) return null;
          const blessing=!m.custom && m.name==='revival-blessing';
          const fallen=blessing?blessingTarget(actor):null;
          const out = m.ppMax != null && m.ppCur <= 0 && !forced, traits = traitLabels(m), spent = isPc && !!moveTraits(m).quick && quickUsed;
          return (
            <button key={m.name} className="mv" style={{ '--tc': TCOL[m.type] || '#888' } as React.CSSProperties} disabled={out || spent || (blessing&&!fallen)} title={moveHelp(m)} onClick={() => pickMove(i)}>
              <span className="mv-n">{T(m.name)}</span>
              <span className="mv-m"><TypeChip t={m.type} /><span className="mono">{m.dice ? diceOf(m) : 'status'}</span><span className="mono">{m.ppMax == null ? '∞' : `${m.ppCur}/${m.ppMax} PP`}</span></span>
              {blessing && <span className="mv-t">{fallen?'Revive '+nameOf(fallen):'No fainted ally'}</span>}
              {traits.length ? <span className="mv-t">{traits.join(' · ')}</span> : null}
              {out ? <span className="eff none">Out of PP</span> : spent ? <span className="eff none">Used this turn</span> : effTag(m)}
            </button>
          );
        }) : <p className="small muted">No moves equipped.</p>}
      </div>
      {moves.length ? (
        <details style={{ marginTop: 8 }}>
          <summary className="small" style={{ cursor: 'pointer', fontWeight: 700 }}>ⓘ What these moves do</summary>
          {moves.map(m => <p key={m.name} className="small" style={{ margin: '6px 0 0' }}><b>{T(m.name)}:</b> {moveHelp(m)}</p>)}
        </details>
      ) : null}
      {noPunch ? <div className="row" style={{ marginTop: 8 }}><button className="btn" onClick={doStruggle}>Struggle (1d8)</button><span className="small muted">No damaging move has PP left.</span></div> : null}
      </div>
      {(bag.length || (mySide === 'team' && shadowFoes.length) || downed.length || readyAssists.length || canMega || abil || isPc || (!isPc && dm)) && !forced ? <>
        {mode === 'bag' && <div className="bag-use">
          {bag.length ? (
            <span className="row" style={{ gap: 6 }}>
              <select style={{ width: 'auto', maxWidth: '60vw' }} aria-label="Item" value={itemSel} onChange={e => setItemSel(+e.target.value)}>
                {bag.map(([it], i) => <option key={it.name} value={i}>{it.name} ×{it.qty}{it.summon ? ` (calls ${T(it.summon.species)}, level ${it.summon.level})` : ''}</option>)}
              </select>
              {revive ? recipient ? <select aria-label="Fainted teammate" value={recipient.id} onChange={e => setReviveId(e.target.value)}>
                {downed.map(x => <option key={x.id} value={x.id}>{nameOf(x)}</option>)}
              </select> : <small>No fainted teammates</small> : null}
              <button className="btn primary" disabled={!!revive && !recipient} onClick={doItem}>Use item</button>
            </span>
          ) : <p className="small muted">No usable battle items.</p>}
          {bag[itemSel] && <p className="small">{defOf(bag[itemSel][0])?.d} Using an item spends your turn.</p>}
        </div>}
        <div className="row" hidden={mode !== 'actions'}>
          {isPc ? <button className="btn" disabled={stunted || !!b.stunt} title="A backflip strike, a swing off a vine, anything you can think of. One per turn; it doesn't use your turn." onClick={() => setStuntOpen(!stuntOpen)}>🤸 {stunted ? 'Stunt done' : 'Try a stunt'}</button> : null}
          {mySide === 'team' && shadowFoes.length ? <button className="btn" onClick={askPurify}>💜 Purify (Heart check)</button> : null}
          {dm && downed.map(x => <button key={x.id} className="btn" onClick={() => rally(x.id)}>Help up {nameOf(x)}</button>)}
          {readyAssists.length ? (
            <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <select style={{ width: 'auto', maxWidth: '60vw' }} aria-label="Assist" value={assistSel} onChange={e => setAssistSel(+e.target.value)}>
                {readyAssists.map(([a], i) => <option key={i} value={i}>{a.name}: {a.move}</option>)}
              </select>
              <button className="btn" onClick={assist}>Call assist</button>
            </span>
          ) : null}
          {abil ? <button className="btn gold" disabled={abil.used} title={abilityFxText(abil.fx)} onClick={ability}>✨ {abil.used ? `${abil.name} used` : `Use ${abil.name}${abil.left > 1 ? ` (${abil.left} left)` : ''}`}</button> : null}
          {canMega ? <button className="btn gold" onClick={mega}>Mega Evolve into {megaForms(hero)[hero!.megaForm || 0][0].replace(/-Mega.*/, '')}!</button> : null}
        </div>
      </> : null}
      {mode === 'actions' && stuntOpen && !b.stunt && !stunted ? (
        <form className="loot" style={{ marginTop: 10 }} onSubmit={e => { e.preventDefault(); askStunt(); }}>
          <label>What does {nameOf(actor)} do?<input autoFocus value={stuntText} maxLength={140} onChange={e => { setStuntText(e.target.value); const g = stuntAuto ? guessStat(e.target.value) : null; if (g) setStuntStat(g); }} placeholder="e.g. Backflip off the wall and strike from above" /></label>
          <div className="row" style={{ marginTop: 8, gap: 6, alignItems: 'flex-end' }}>
            <label style={{ flex: '1 1 180px' }}>Using{stuntAuto && guessStat(stuntText) ? ' (suggested from what you wrote)' : ''}<select value={stuntStat} onChange={e => { setStuntStat(e.target.value); setStuntAuto(false); }}>
              {STATS6.map(([k, l]) => <option key={k} value={k}>{l} ({({ atk: 'strength', spe: 'speed and agility', def: 'toughness', spa: 'cleverness', spd: 'focus', heart: 'charm' } as Record<string, string>)[k]}) {fmt(M(actor, k as 'atk'))}</option>)}
            </select></label>
            <button className="btn primary" type="submit">Ask Dennis</button>
          </div>
          <p className="small muted tip" style={{ margin: '6px 0 0' }}>A stunt is not your attack: it sets up your next one, or weakens the target (pick your target first). Dennis says how hard it is, you see what's at stake, then you roll. Then pick a move as usual.</p>
        </form>
      ) : null}
      <div className="row" hidden={mode !== 'actions' && !forced} style={{ justifyContent: 'flex-end', marginTop: 8 }}><button className="btn ghost" onClick={() => run(() => submit({ kind: 'skip', actor: actor.id }))}>Skip turn</button></div>
    </div>
  );
}

const fxText = (f: FieldFx) => `${f.side === 'team' ? 'Team' : 'Foes'}: ${FIELD_KINDS[f.kind]}${f.kind === 'hit' || f.kind === 'dmg' ? ' ' + fmt(f.amt) : ''}`;

/** Creative moments: the DM turns a clever idea into a field effect the engine applies to every attack. Everyone sees them. */
function FieldCard({ b }: { b: Battle }) {
  const dm = isDM(), fx = b.fx || [];
  const [side, setSide] = useState<'team' | 'enemy'>('team');
  const [f, setF] = useState({ name: '', kind: 'adv', amt: 2, rounds: 2 });
  if (b.result || (!dm && !fx.length)) return null;
  const add = (x: { name: string; kind: FieldFx['kind']; amt: number; rounds: number; note?: string }) => update(d => {
    const bb = d.game.battle;
    if (!bb || !x.name.trim()) return;
    const e: FieldFx = { ...x, name: x.name.trim(), amt: Math.max(0, Math.min(10, x.amt || 0)), rounds: Math.max(1, Math.min(10, x.rounds || 1)), id: uid(), side };
    (bb.fx ||= []).push(e);
    blog(`Creative moment! ${e.name}${x.note ? ': ' + x.note : ''} (${fxText(e)}, ${e.rounds} round${e.rounds > 1 ? 's' : ''}).`);
    addLog(`Creative moment in battle: ${e.name}.`);
  });
  return (
    <section className="card">
      <h2 style={{ margin: 0 }}>Field effects</h2>
      {fx.length ? fx.map(e => (
        <div className="list-item" key={e.id}>
          <span className="grow"><b>{e.name}</b> <span className="small muted">{fxText(e)} · {e.rounds} round{e.rounds > 1 ? 's' : ''} left</span>{e.note ? <div className="small">{e.note}</div> : null}</span>
          {dm ? <button className="btn sm ghost" aria-label={`End ${e.name}`} onClick={() => update(d => { const bb = d.game.battle; if (bb?.fx) bb.fx = bb.fx.filter(x => x.id !== e.id); })}>✕</button> : null}
        </div>
      )) : <p className="small muted tip" style={{ margin: '4px 0 0' }}>A player did something clever, like Fire on Water for a steam fog? Turn it into a field effect.</p>}
      {dm ? <details style={{ marginTop: 8 }}>
        <summary className="small" style={{ cursor: 'pointer', fontWeight: 700 }}>Add a creative moment</summary>
        <div className="row" role="group" aria-label="Who it helps" style={{ margin: '8px 0', gap: 6 }}>
          <span className="small">Helps:</span>
          <button className={`btn sm ${side === 'team' ? 'primary' : ''}`} aria-pressed={side === 'team'} onClick={() => setSide('team')}>The team</button>
          <button className={`btn sm ${side === 'enemy' ? 'primary' : ''}`} aria-pressed={side === 'enemy'} onClick={() => setSide('enemy')}>The foes</button>
        </div>
        <div className="row" style={{ gap: 6 }}>
          {FIELD_PRESETS.map(p => <button key={p.name} className="btn sm" title={`${p.note} ${FIELD_KINDS[p.kind]}${p.amt ? ' +' + p.amt : ''}, ${p.rounds} round(s)`} onClick={() => add({ ...p })}>{p.name}</button>)}
        </div>
        <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={{ flex: '2 1 160px' }}>Name it<input placeholder="e.g. Mud Slide" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
          <label style={{ flex: '2 1 200px' }}>Effect<select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{Object.entries(FIELD_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {f.kind === 'hit' || f.kind === 'dmg' ? <label style={{ width: 70 }}>Amount<input type="number" min={1} max={10} value={f.amt} onChange={e => setF({ ...f, amt: +e.target.value })} /></label> : null}
          <label style={{ width: 70 }}>Rounds<input type="number" min={1} max={10} value={f.rounds} onChange={e => setF({ ...f, rounds: +e.target.value })} /></label>
          <button className="btn primary" disabled={!f.name.trim()} onClick={() => { add({ name: f.name, kind: f.kind as FieldFx['kind'], amt: f.amt, rounds: f.rounds }); setF({ ...f, name: '' }); }}>Add</button>
        </div>
      </details> : null}
    </section>
  );
}

/** For when the players do something nobody planned: call the fight for the team, or bring someone new into it. */
function DmBattleTools() {
  const [role, setRole] = useState<EncounterRole>('wild');

  const [e, setE] = useState({ species: '', level: 1, side: 'enemy' as 'enemy' | 'npc', shadow: false });
  const add = () => run(() => {
    if (!e.species.trim()) throw new Error('Type a species.');
    update(() => joinBattle(specialize(buildEnemy(e.species.trim(), Math.max(1, Math.min(MAX_LEVEL, e.level || 1)), e.shadow, e.side), role)));
    setE({ ...e, species: '' });
  });
  const win = () => run(async () => {
    if (!(await ask('End the battle as a win? Foes still standing give up, and the team gets XP for them.', 'Team wins'))) return;
    update(d => {
      const bb = d.game.battle;
      if (!bb || bb.result) return;
      bb.enemies.forEach(x => { if (x.side !== 'npc' && !isOut(x)) x.outReason = 'Fled (gave up)'; });
      blog('The fight is over: the foes give up!');
      checkEnd();
    });
  });
  return (
    <details className="card">
      <summary>🛠️ DM battle tools</summary>
      <p className="small muted tip" style={{ marginTop: 0 }}>For when the players do something wild. Call the fight for the team, bring someone new in, or change HP, status and who is still fighting on any card above. "End battle" below stops the fight with no XP.</p>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ flex: '2 1 150px' }}>Add a Pokémon<input list="speciesList" placeholder="Species" value={e.species} onChange={ev => setE({ ...e, species: ev.target.value })} /></label>
        <label style={{ width: 70 }}>Level<input type="number" min={1} max={MAX_LEVEL} value={e.level} onChange={ev => setE({ ...e, level: +ev.target.value })} /></label>
        <label style={{ flex: '1 1 110px' }}>Side<select value={e.side} onChange={ev => setE({ ...e, side: ev.target.value as 'enemy' | 'npc' })}><option value="enemy">Foe</option><option value="npc">Ally</option></select></label>
        {e.side === 'enemy' && <RolePicker role={role} change={setRole} />}
        {e.side === 'enemy' ? <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={e.shadow} onChange={ev => setE({ ...e, shadow: ev.target.checked })} /> Shadow</label> : null}
        <button className="btn" onClick={add}>Add to battle</button>
      </div>
      <div style={{ marginTop: 10 }}><button className="btn gold" onClick={win}>🏆 Team wins now</button></div>
    </details>
  );
}

const STAT_SHORT: Record<string, string> = { atk: 'STR', spe: 'DEX', def: 'CON', spa: 'INT', spd: 'WIS', heart: 'CHA' };
/** The DM can ask the AI how hard a stunt should be. It only suggests: the DM taps to use it, or rules it another way. */
function StuntAdvice({ text, actor, target, onUse }: { text: string; actor: Fighter; target: Fighter | null; onUse: (r: StuntRuling) => void }) {
  const [busy, setBusy] = useState(true), [r, setR] = useState<StuntRuling | null>(null);
  const fetchRuling = () =>
    suggestStunt({ text, actor: T(actor.species), actorTypes: typesOf(actor), level: actor.level, target: target ? T(target.species) : undefined, targetTypes: target ? typesOf(target) : undefined })
      .then(setR).catch((e: Error) => toast(e.message, 'bad')).finally(() => setBusy(false));
  // Ask as soon as the stunt reaches the DM, so the suggestion is waiting without a tap (once per stunt: the card is keyed by its text).
  useEffect(() => { void fetchRuling(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={{ flexBasis: '100%' }}>
      {busy ? <span className="small"><span className="spin" /> The AI is thinking…</span> : r ? null : <button className="btn sm" onClick={() => { setBusy(true); void fetchRuling(); }}>🤖 Ask the AI again</button>}
      {r ? (
        <div className="small" style={{ marginTop: 6 }} role="status">
          <b>AI suggests: {r.level === 'no' ? 'not possible' : `${STUNTS[r.level].n} (${STUNTS[r.level].dc})`}, {STAT_SHORT[r.stat]} check{r.effect !== 'attack' && target ? `, lowers its ${STAGE_NAME[r.effect]}` : ''}.</b> {r.reason}{' '}
          {r.level !== 'no' ? <button className="btn sm primary" onClick={() => onUse(r)}>Use this ruling</button> : null}
        </div>
      ) : null}
    </div>
  );
}

function Combatant({ b, o, k }: { b: Battle; o: OrderEntry; k: number }) {
  const dm = isDM(), x = bGet(o);
  if (!x) return null;
  const e = x.kind === 'enemy' ? x : null;
  const status = e?.outReason || (x.hpCur <= 0 ? 'Fainted' : '');
  const label = o.ref === 'pc' ? (x as Char).player || 'DM' : e?.side === 'npc' ? (e.owner ? `${e.owner}'s friend` : 'Ally NPC') : e?.role ? encounterRoles[e.role][0] : e?.boss ? 'Boss' : e?.minion ? 'Minion' : 'Enemy';
  const acting = k === b.turn && !b.result;
  const hit = b.last && b.last.hit && b.last.target === nameOf(x);
  const hp = (d: number) => update(s => {
    if (!isDM()) return;
    const bb = s.game.battle!, xx = bGet(bb.order[k]);
    if (!xx) return;
    xx.hpCur = Math.max(0, Math.min(hpMaxOf(xx), xx.hpCur + d));
    if (xx.kind === 'enemy' && xx.hpCur > 0 && xx.outReason === 'Fainted') xx.outReason = '';
    if (xx.hpCur <= 0 && !(xx.kind === 'enemy' && xx.outReason)) handleKO(xx, null);
    checkEnd();
  });
  const stg = Object.entries(b.stage?.[x.id] || {}).filter(([, v]) => v), waiting = pendingFx(x);
  return (
    <div key={hit ? b.last!.id : 'c'} className={`combatant ${acting ? 'cur' : ''} ${isOut(x) ? 'out' : ''} ${sideOf(o) === 'enemy' ? 'foe' : ''} ${hit ? 'flash' : ''}`}>
      <div className="row between" style={{ flexWrap: 'nowrap' }}>
        <span className="row" style={{ gap: 8, flexWrap: 'nowrap', minWidth: 0 }}>
          <Avatar c={x} size={34} />
          <span style={{ minWidth: 0 }}><b>{nameOf(x)}</b>{acting ? <> <span className="tag good">Acting</span></> : null} <span className="small muted">{label} · Lv {x.level}</span></span>
        </span>
        <span className="row" style={{ gap: 3 }}><Types x={x} /></span>
      </div>
      <div className="row" style={{ marginTop: 6, flexWrap: 'nowrap' }}>
        <div style={{ flex: 1 }}><HpBar cur={x.hpCur} max={hpMaxOf(x)} /></div>
        <span className="small mono" style={{ minWidth: 64, textAlign: 'right' }}>{x.hpCur}/{hpMaxOf(x)}</span>
        {dm ? <>
          <button className="btn sm" aria-label={`5 damage to ${nameOf(x)}`} onClick={() => hp(-5)}>−5</button>
          <button className="btn sm" aria-label={`Heal ${nameOf(x)} 5`} onClick={() => hp(5)}>+5</button>
          {e && !isOut(e) && !b.result ? <button className="btn sm ghost" title="Take out of the battle" aria-label={`Take ${e.name} out of the battle`} onClick={() => update(s => {
            const xx = bGet(s.game.battle!.order[k]);
            if (!xx || xx.kind !== 'enemy') return;
            xx.outReason = 'Left the battle'; blog(`${xx.name} leaves the battle.`); checkEnd();
          })}>✕</button> : null}
        </> : null}
      </div>
      {e?.shadow && !e.outReason ? (
        <div className="row small" style={{ marginTop: 6, flexWrap: 'nowrap' }}>
          <span className="muted" style={{ minWidth: 70 }}>Heart {e.heartGauge}</span><div style={{ flex: 1 }} className="bar heart"><i style={{ width: e.heartGauge + '%' }} /></div>
        </div>
      ) : null}
      {e?.shadow && !e.outReason ? (
        <div className="small" style={{ marginTop: 4 }}>
          {e.heartGauge <= 30 ? <><b>💜 Heart is open: it can be purified now.</b> Knock it out and the shadow lifts. Whoever lands the final blow gets its Friend Charm when the battle ends: one use, to call it into a later battle as their own fighter.</>
            : <><b>💜 Can't be purified yet.</b> Heart is {e.heartGauge} and must be 30 or less.
              <ol style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                <li>On your turn, tap <b>Purify</b>: d20 + your Heart bonus. 12 or more lowers Heart by 20 or more. Scents lower it too.</li>
                <li>When Heart is 30 or less, knock it out.</li>
                <li>Knocked out sooner, it flees and nobody gets a charm.</li>
              </ol></>}
        </div>
      ) : null}
      {status ? <div className="small" style={{ marginTop: 4, fontWeight: 700 }}>{status}</div> : null}
      {!isOut(x) && (x.status || stg.length || waiting.length || (dm && !b.result)) ? (
        <div className="row small" style={{ marginTop: 6, gap: 6 }}>
          {x.status ? <span className="tag">{STATUS[x.status].g} {STATUS[x.status].n}: {STATUS[x.status].d}</span> : null}
          {waiting.map(w => <span key={w.t} className={`eff ${w.good ? 'up' : 'down'}`}>{w.t}</span>)}
          {stg.map(([key, v]) => <span key={key} className={`eff ${v > 0 ? 'up' : 'down'}`}>{STAGE_NAME[key]} {fmt(v)}</span>)}
          {dm && !b.result ? (
            <select aria-label={`Status for ${nameOf(x)}`} style={{ width: 'auto' }} value={x.status || ''} onChange={ev => {
              const st = (ev.target.value || null) as Status | null;
              run(() => update(s => { if (!isDM()) return; const xx = bGet(s.game.battle!.order[k]); if (!xx) return; const msg = setStatus(xx, st); blog(msg); toast(msg, xx.status === st ? undefined : 'bad'); }));
            }}>
              <option value="">No status</option>
              {Object.entries(STATUS).map(([key, v]) => <option key={key} value={key}>{v.g} {v.n}</option>)}
            </select>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Battle scene: the background slot, both sides' sprites, and a lunge/shake for the latest move. */
function Stage({ b }: { b: Battle }) {
  const [view,setView]=useState('');
  const still=useStillBattle();
  const inspected=bGet(b.order.find(o=>o.id===view));
  const last = b.phase === 'intro' ? undefined : b.last, attack = !!last && !last.status, phys = last?.cls === 'physical', landed = attack && !!last!.hit && !!last!.dmg, tc = { '--tc': (last && TCOL[last.moveType]) || '#fff' } as React.CSSProperties;
  const picked = useUi().target, idx = b.order.map((o, k) => [o, k] as const);
  const team = idx.filter(([o]) => sideOf(o) === 'team'), foes = idx.filter(([o]) => sideOf(o) === 'enemy');
  // Bigger sides get smaller sprites in more columns, so 4 v 4 and 6 v 6 both fit on a phone.
  const most = Math.max(team.length, foes.length), size = most <= 2 ? 60 : most <= 4 ? 52 : 44;
  const fig = (o: OrderEntry, k: number) => {
    const x = bGet(o);
    if (!x) return null;
    const n = nameOf(x), foe = sideOf(o) === 'enemy';
    const facing = still || b.result || isOut(x) ? undefined : foe ? 'front' : 'back';
    const isActor = last?.actorId ? last.actorId === o.id : last?.actor === n;
    const isTarget = last?.targetIds ? last.targetIds.includes(o.id) : last?.targetId && !last.area ? last.targetId === o.id : !!last && last.target.split(', ').includes(n);
    const struck = isTarget && landed && (!last.each || !!last.each[n]);
    // The attacker lunges; the target shakes, dodges or glows; a number floats up over it.
    const anim = !last ? '' : isActor && attack ? (foe ? 'lunge-l' : 'lunge-r')
      : isTarget ? (!attack ? 'buff' : !last.hit ? 'dodge' : struck ? 'shake' : '') : isActor ? 'buff' : '';
    const float = !last || !isTarget ? '' : last.heal ? `+${last.healedById?.[o.id] ?? last.heal}`
      : !attack ? '' : last.each ? (last.each[n] != null ? (last.each[n] ? `−${last.each[n]}` : 'No effect') : 'Miss')
      : last.hit ? (last.dmg ? `−${last.dmg}${(last.hits?.length || 0) > 1 ? ` ×${last.hits!.length}` : ''}` : 'No effect') : last.d20 == null ? 'Blocked' : 'Miss';
    const sel = picked === o.id && !isOut(x) && !b.result;
    return (
      <div key={o.id} className={'stage-unit'+(shadowAura(b,o.id)&&!isOut(x)?' shrouded':'')+(b.rows?.[o.id]==='back'?' back-row':'')}>
      <button type="button" key={o.id + (anim || float ? last!.id : '')} style={tc} disabled={isOut(x) || !!b.result} aria-pressed={sel} aria-label={`Target ${n}, ${x.hpCur} of ${hpMaxOf(x)} HP`}
        className={`fig ${anim} ${isOut(x) ? 'down' : ''} ${struck && isOut(x) ? 'ko' : ''} ${k === b.turn && !b.result ? 'turn' : ''} ${sel ? 'sel' : ''}`}
        data-attacker={isActor || undefined} data-defender={isTarget || undefined}
        onClick={() => setUi({ target: o.id })}>
        {sel ? <i className="aim" aria-hidden="true">▼</i> : null}
        {float ? <i className={`float ${last!.heal ? 'heal' : !last!.hit ? 'miss' : last!.crit ? 'crit' : 'dmg'}`}>{float}</i> : null}
        {isTarget && last?.heal ? <i className="restore-wave" aria-hidden="true">✦</i> : null}
        {!still && last?.shattered===o.id && <i className="aura-break" key={last.id} aria-hidden="true">
          {Array.from({length:12},(_,i)=><i key={i} style={{rotate:i*30+'deg'}}/>)}
        </i>}
        {struck && phys ? <i className="slash" /> : null}
        <Avatar c={x} facing={facing} size={x.kind==='enemy' && x.hunt==='titan'?size+22:x.kind==='enemy' && x.hunt?size+8:size} />
        <span className="fighter-name">{x.status ? STATUS[x.status].g + ' ' : ''}{n}</span>
        <HpBar cur={x.hpCur} max={hpMaxOf(x)} />
        {shadowAura(b,o.id)&&!isOut(x)&&<small className="aura-label">Phase II · +2</small>}
        {b.warnings?.[o.id] && !isOut(x) && <small className="danger-label">⚠ +4</small>}
        {b.rows?.[o.id]==='back' && <small className="back-label">Back</small>}
        <small className="fig-hp">{x.hpCur}/{hpMaxOf(x)}</small>
      </button>
      {(!foe || x.weapon || x.armor || x.held) && <button className="kit-button" type="button"
        aria-expanded={view===o.id} aria-label={'Inspect '+n+' equipment'} aria-description={gearSummary(x)}
        onClick={()=>setView(view===o.id?'':o.id)}><Equipment c={x} small pulse={b.pulses?.filter(p=>p.actor===x.id&&p.round===b.round).at(-1)}/></button>}
      </div>
    );
  };
  // The side that takes a hit shakes; harder for a crit or a knockout.
  const quake = (from: string) => (landed && last!.actorSide === from ? last!.id : ''), big = landed && (!!last!.crit || !!last!.ko);
  return (
    <><div data-scene={b.bg} className={`stage n${most <= 2 ? 2 : most <= 4 ? 4 : 6}`} aria-label="Battle scene. Tap a Pokémon to target it."
      style={{ '--fs': size + 'px', backgroundImage: landscape(b.scene ?? 0, b.bg) } as React.CSSProperties}>
      {!still && <SceneEffects b={b}/>}
      <div key={'team' + quake('enemy')} className={`side team ${quake('enemy') ? 'quake' : ''} ${big ? 'big' : ''}`}>{team.map(([o, k]) => fig(o, k))}</div>
      <div key={'foes' + quake('team')} className={`side foes ${quake('team') ? 'quake' : ''} ${big ? 'big' : ''}`}>{foes.map(([o, k]) => fig(o, k))}</div>
      {last && <BattleFX key={last.id} hit={last} />}
      {attack && landed && last!.crit ? <i key={'crit' + last!.id} className="critflash" /> : null}
    </div>
    {inspected && <section className="kit-review" aria-label="Equipped items">
      <div className="row between"><strong>{nameOf(inspected)} · Equipment</strong>
        <button type="button" className="btn sm" onClick={()=>setView('')}>Close</button></div>
      <Equipment c={inspected}/>
    </section>}</>
  );
}

export default function BattleView() {
  const s = useGame(), b = s.game.battle, dm = isDM();
  if (!b) {
    return dm ? <Setup /> : (
      <section className="card"><h2>Battle</h2><p className="small muted" style={{ margin: 0 }}>No battle right now. When Dennis starts one, it shows up here and you'll act on your Pokémon's turn.</p></section>
    );
  }
  if(b.entrance && b.phase==='intro' && !b.result && !b.paused)return null;
  const cur = b.order[b.turn], actor = bGet(cur);
  const end = () => run(async () => {
    if (!b.result && !(await ask('End this battle?', 'End battle'))) return;
    const room = G().game.battle?.room;
    update(d => {
      d.chars.forEach(x => { if (x.megaOn != null) { x.megaOn = null; clampHP(x); } });
      if (d.game.battle) giveCharms(d.game.battle);
      d.game.battle = null;
      d.game.bsetup.enemies = [];
    });
    if (room) setUi({ tab: dm ? (room.world ? 'world' : 'dungeon') : 'play' });
  });
  let panel: React.ReactNode;
  const pause=()=>update(d=>{
    const x=d.game.battle;
    if(isDM() && x && x.id===b.id){x.paused=!x.paused;delete x.reveal;}
  });
  if(b.paused) return <section className="card intermission"><small>Battle paused · Round {b.round}</small>
    <h2>{b.reveal||'The party takes a moment'}</h2>
    {dm && <button className="btn primary" onClick={pause}>Resume battle</button>}
    <EncounterBuilder/>{dm && <Rulings/>}<BattleMoves /></section>;
  if (b.phase === 'intro') panel = <Intro b={b} />;
  else if (b.result) {
    panel = (
      <div className="card" style={{ textAlign: 'center' }}>
        <h2>{b.result === 'win' ? '🏆 Victory!' : '💫 The team fainted…'}</h2>
        <Finale b={b}/><Totals stats={b.totals}/>
        {b.prizes?.map(n=><p key={n}>Bounty earned · {n}</p>)}
        {b.xp?.length ? <>
          <div className="row" style={{ justifyContent: 'center', margin: '8px 0' }}>
            {b.xp.map(z => <span key={z.id} className={`tag ${z.g ? 'good' : ''}`}>{z.n} {z.g ? `+${z.g} XP${z.fin ? ' ★' : ''}` : 'fainted, no XP'}</span>)}
          </div>
          {b.xp.some(z => z.fin) ? <p className="small muted" style={{ margin: 0 }}>★ Finishing blow: +15% XP</p> : null}
        </> : null}
        <button className="btn sm" onClick={() => { setUi({ tab: 'log' }); window.scrollTo(0, 0); }}>View battle replay</button>
        <p className="muted small">HP and PP changes are saved to each sheet.{b.result === 'win' && s.loot.lines.length ? ' Loot was rolled for the defeated Pokémon.' : ''}{dm ? '' : ' Dennis will take the team onward.'}</p>
        {dm && b.result!=='win' && b.room && !b.room.world && <p>Back in the dungeon, choose Spawn supply room to give gear and Revives before trying again.</p>}
        {dm ? (
          <div className="row" style={{ justifyContent: 'center' }}>
            {b.result === 'win' && s.loot.lines.length ? <button className="btn gold" onClick={() => setUi({ tab: 'dm' })}>Hand out loot</button> : null}
            <button className="btn primary" onClick={end}>{b.room ? (b.room.world ? 'Back to the overworld' : 'Back to the dungeon') : 'End battle'}</button>
          </div>
        ) : null}
      </div>
    );
  } else if (isOut(actor)) {
    panel = (
      <div className="card"><b>{actor ? nameOf(actor) : '?'}</b> can't act.
        {controls(cur) || dm ? <div style={{ marginTop: 8 }}><button className="btn primary" onClick={() => update(() => nextTurn())}>Next turn</button></div> : null}
      </div>
    );
  } else if (!controls(cur)) {
    panel = (
      <div className="card spectator">
        <small className="cmd-title">Watching battle</small>
        <div className="row between"><h2 style={{ margin: 0 }}>{nameOf(actor!)}'s turn</h2><span className="small muted">Round {b.round}</span></div>
        <p className="small muted" style={{ margin: '6px 0 0' }}>{cur.ref === 'pc' ? `Waiting for ${(actor as Char).player || 'the DM'} to pick a move.` : 'Dennis is moving this Pokémon.'}</p>
      </div>
    );
  } else panel = <TurnPanel key={b.round + ':' + b.turn} b={b} />;

  const idx = b.order.map((o, k) => [o, k] as const);
  const logShown = b.log.slice(0, dm ? 8 : 3);
  return (
    <>
      <TurnOrder b={b} />
      {dm ? <Rulings/> : <nav className="row battle-links" aria-label="Battle shortcuts">
        {['Actions','Team','Battle log'].map((label,i)=><button key={label} className="btn sm" onClick={()=>{
          const el=document.getElementById(['battle-actions','battle-team','battle-log'][i]);
          if(el instanceof HTMLDetailsElement)el.open=true;
          el?.focus({preventScroll:true});
          el?.scrollIntoView({block:'start'});
        }}>{label}</button>)}
      </nav>}
      <div className="battle-layout">
        <div className="arena">
          <Stage b={b} />
          {b.phase==='fight' && !b.result && <><Strategy b={b}/><Battlefield b={b}/></>}
          {dm && !b.result && <><Tactics b={b} /><button className="btn sm" onClick={pause}>Pause battle</button></>}
          <div id="hitslot" />
          {b.phase === 'fight' && !b.result && <div className="last-action"><small>Latest</small><span>{b.log.find(l => !l.startsWith('—'))}</span></div>}
        </div>
        <div id="battle-actions" tabIndex={-1} className="battle-panel">{panel}</div>
      </div>
      {!b.result && <ReadBattle b={b} />}
      {!b.result && <Table battle />}
      <BattleMoves />
      <FieldCard b={b} />
      {!b.result && s.dungeon.state === 'in' && s.dungeon.map && <Minimap m={s.dungeon.map} floor={s.dungeon.floor} battle />}
      {/* The stage already shows everyone's HP, so players start with these folded to save scrolling. */}
      <details className="card" open={dm}>
        <summary>Foes</summary>
        {idx.filter(([o]) => sideOf(o) === 'enemy').map(([o, k]) => <Combatant key={o.id} b={b} o={o} k={k} />)}
      </details>
      <details id="battle-team" tabIndex={-1} className="card" open={dm}><summary>Team</summary>{idx.filter(([o]) => sideOf(o) === 'team').map(([o, k]) => <Combatant key={o.id} b={b} o={o} k={k} />)}</details>
      {dm && !b.result ? <DmBattleTools /> : null}
      <section id="battle-log" tabIndex={-1} className="card">
        <div className="row between"><h2 style={{ margin: 0 }}>Battle log</h2>{dm ? <button className="btn sm danger" onClick={end}>End battle</button> : null}</div>
        <div className="log" style={{ marginTop: 8 }}>{logShown.map((l, i) => <p key={i}>{l}</p>)}</div>
        {b.log.length > logShown.length ? (
          <details><summary className="small" style={{ cursor: 'pointer', fontWeight: 700, marginTop: 6 }}>Show all {b.log.length} lines</summary>
            <div className="log">{b.log.slice(logShown.length).map((l, i) => <p key={i}>{l}</p>)}</div></details>
        ) : null}
      </section>
    </>
  );
}
