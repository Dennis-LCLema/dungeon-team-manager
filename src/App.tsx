import './navigation.css';
import {FinishCut} from './components/FinishCut';
import './components/shadowSurge.css';
import { TableLink } from './components/Table';
import { Connection } from './components/Connection';
import { SettingsMenu } from './components/Music';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { AttackPopup, Announce, EventOverlay, Modal, Toasts } from './components/Overlays';
import { DiceRoller } from './components/DiceRoller';
import { BT, bGet, myTurnChar } from './game/battle';
import { DataLists } from './components/Catalog';
import { loadDex } from './game/dex';
import { loadSpriteIds } from './game/pokeapi';
import { migrateChars, nameOf, needsMigration } from './game/rules';
import { G, activeChar, canUndo, charById, getUi, isDM, me, owns, remote, saveBackup, setUi, toast, undo, update, useGame, useUi } from './game/store';
import { initSync } from './game/sync';
import { lsGet, lsSet } from './lib/util';
import { sfx } from './lib/sfx';
const ChallengePanel = lazy(()=>import('./components/Challenge'));
const ShadowSurge = lazy(()=>import('./components/ShadowSurge'));
const BossIntro = lazy(()=>import('./components/BossIntro'));
const Account = lazy(() => import('./views/Account'));
const BattleView = lazy(() => import('./views/Battle'));
const DM = lazy(() => import('./views/DM'));
const DungeonView = lazy(() => import('./views/Dungeon'));
const Log = lazy(() => import('./views/Log'));
import Login from './views/Login';
const Party = lazy(() => import('./views/Party'));
const Play = lazy(() => import('./views/Play'));
const Sheet = lazy(() => import('./views/Sheet'));
const Storage = lazy(() => import('./views/Storage'));
const WorldView = lazy(() => import('./views/World'));
const Setup = lazy(() => import('./views/Setup'));

/** Help text is hidden until someone asks for it, so screens stay short. Remembered on this device. */
function toggleTips() {
  const on = document.body.classList.toggle('tips');
  lsSet('pmd-tips', on);
  toast(on ? 'Tips are on: help text shows on every screen.' : 'Tips are off.');
}
function toggleTheme() {
  const r = document.documentElement;
  const dark = r.dataset.theme ? r.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  r.dataset.theme = dark ? 'light' : 'dark';
  lsSet('pmd-theme', r.dataset.theme);
}

function useBattleNotices() {
  const s = useGame(), ui = useUi();
  const seen = useRef<{ battle?: string | null; prep?: string | null; turn?: string; hit?: string; events?: Set<string>; roll?: string }>({});
  const b = s.game.battle, dm = isDM(), signedIn = !!me();

  // Players jump to the Play tab when a battle starts or the DM calls the team.
  useEffect(() => {
    if (!signedIn || dm) return;
    const live = b && !b.result ? b.id : null;
    if (live && live !== seen.current.battle) {
      setUi({ tab: 'play' });
      if (!b!.entrance && b!.surprise === 'ambush') toast('Ambush! Roll for initiative.');
      sfx('start');
      try { navigator.vibrate?.([120, 60, 120]); } catch { /* not supported */ }
    }
    seen.current.battle = live;
    const pk = s.dungeon.state === 'prep' ? 'prep:' + s.dungeon.name : null;
    if (pk && pk !== seen.current.prep) { setUi({ tab: 'play' }); toast(`Dennis called the team to ${s.dungeon.name}!`); }
    seen.current.prep = pk;
  }, [b, s.dungeon, dm, signedIn]);

  // "It's your turn" nudge and tab title.
  const mt = signedIn ? myTurnChar() : null;
  const key = mt && b ? b.round + ':' + b.turn : '';
  useEffect(() => {
    if (key && key !== seen.current.turn && mt) {
      if (!['play', 'battle'].includes(getUi().tab)) toast(`It's ${nameOf(mt)}'s turn!`);
      sfx('turn');
      try { navigator.vibrate?.(150); } catch { /* not supported */ }
    }
    seen.current.turn = key;
    document.title = (key ? '▶ Your turn · ' : '') + 'Dungeon Team Manager';
  }, [key, mt]);

  // Hit/miss popup for every new move result, on every screen. Skip the one already there when the page loads.
  const last = b?.last;
  useEffect(() => {
    if (seen.current.hit === undefined) { seen.current.hit = last?.id || ''; return; }
    if (last && last.id !== seen.current.hit) setUi({ popup: last });
    seen.current.hit = last?.id || '';
  }, [last]);

  // A player rolled with the dice button or made an ability check: tell the DM at once.
  const rolled = s.log.entries.find(e => e.kind === 'roll');
  useEffect(() => {
    const id = rolled?.id || '', was = seen.current.roll;
    seen.current.roll = id;
    if (was === undefined || !rolled || id === was || !dm || rolled.who === me()?.name || Date.now() - rolled.t > 60e3) return;
    toast('🎲 ' + rolled.text);
    sfx('dice');
    try { navigator.vibrate?.(80); } catch { /* not supported */ }
  }, [rolled, dm]);

  // Level-ups go to the Pokémon's owner (the DM gets a short note); evolutions and Mega Evolutions go to everyone.
  // Skips what was already there when the page loaded, and anything more than 5 minutes old.
  const events = s.game.events;
  useEffect(() => {
    const list = events || [], old = seen.current.events;
    seen.current.events = new Set(list.map(e => e.id));
    if (!old || !signedIn) return;
    const fresh = list.filter(e => !old.has(e.id) && Date.now() - e.t < 5 * 60e3);
    const show = fresh.filter(e => e.kind !== 'level' || owns(charById(e.char)));
    if (dm) fresh.filter(e => !show.includes(e)).forEach(e => toast(`${e.name} reached level ${e.level}!`));
    if (!show.length) return;
    setUi({ events: [...getUi().events, ...show] });
    try { navigator.vibrate?.([80, 40, 160]); } catch { /* not supported */ }
  }, [events, dm, signedIn]);

  return ui;
}

const TAB_VIEWS: Record<string, () => React.ReactNode> = {
  world: () => <WorldView />, play: () => <Play />, sheet: () => <Sheet />, dungeon: () => <DungeonView />, battle: () => <BattleView />,
  storage: () => <Storage />, log: () => <Log />, dm: () => <DM />, account: () => <Account />, party: () => <Party />,
};

function Shell() {
  const s = useGame(), ui = useBattleNotices(), u = me(), dm = isDM();
  const act = activeChar(), b = s.game.battle;

  useEffect(() => { if (needsMigration(s.chars)) update(migrateChars); }, [s.chars]);
  // The DM's device keeps a copy of the game, at most every 10 minutes, so no mistake or wipe is final.
  const lastBackup = useRef(0);
  useEffect(() => { if (dm && s.chars.length && Date.now() - lastBackup.current > 10 * 60e3) { lastBackup.current = Date.now(); saveBackup(s); } }, [dm, s]);

  let tab = ui.tab;
  if (tab === 'sheet' && !act) tab = dm ? 'party' : 'play';
  if (tab === 'dm' && !dm) tab = 'play';
  if (!dm && ['dungeon', 'battle'].includes(tab)) tab = 'play';
  if (dm && tab === 'play') tab = 'party';
  if (!u) return <Login />;

  // A player waits for a Pokémon, then must finish its stat roll and quiz before anything else opens (Account stays
  // reachable). The one exception: a new Pokémon resting in the Safe Zone doesn't pull its player out of a battle or
  // dungeon run that is already under way; its set-up comes up as soon as that ends.
  if (!dm && tab !== 'account') {
    const own = s.chars.filter(owns), busy = (!!b && !b.result) || s.dungeon.state !== 'idle';
    const todo = own.find(c => (!c.scores || !c.persona) && !(busy && c.reserve));
    if (!own.length || todo) return <main className="gutter"><Suspense fallback={<p>Opening character setup…</p>}><Setup c={own.length ? todo! : null} /></Suspense></main>;
  }

  const nl = s.loot.lines.length, myCount = s.chars.filter(owns).length, mine = myCount > 0;
  const tabs: [string, string][] = dm
    ? [['party', 'Team'], ...(act ? [['sheet', nameOf(act)] as [string, string]] : []), ['world', 'World'], ['dungeon', 'Dungeon'],
       ['battle', 'Battle' + (b && !b.result ? ' •' : '')], ['storage', 'Storage'], ['log', 'Log'], ['dm', 'DM tools' + (nl ? ` (${nl})` : '')], ['account', 'Admin']]
    : [['play', 'Play' + (myTurnChar() ? ' •' : '')], ...(mine ? [['mine', 'My Pokémon' + (myCount > 1 ? ` (${myCount})` : '')] as [string, string]] : []),
       ...(act && !owns(act) ? [['sheet', nameOf(act)] as [string, string]] : []), ['world', 'World'], ['party', 'Team'], ['storage', 'Storage'], ['log', 'Log']];
  const isOn = (k: string) => tab === k || (k === 'mine' && tab === 'sheet' && owns(act));
  const mobileTabs = tabs.flatMap(([k, label]) => k === 'mine'
    ? s.chars.filter(owns).map(c => ['char:' + c.id, 'My Pokémon · ' + nameOf(c)])
    : [[k, label]]);
  const mobileTab = !dm && tab === 'sheet' && owns(act) ? 'char:' + act!.id : tab;
  const go = (k: string) => {
    if (k.startsWith('char:')) {
      setUi({ activeId: k.slice(5), tab: 'sheet' });
      window.scrollTo(0, 0);
      return;
    }
    if (k === 'mine') {
      // A player with several Pokémon: each tap moves on to the next one.
      const all = G().chars.filter(owns), at = getUi().tab === 'sheet' ? all.findIndex(c => c.id === getUi().activeId) : -1, m0 = all[(at + 1) % (all.length || 1)];
      setUi(m0 ? { activeId: m0.id, tab: 'sheet' } : { tab: 'play' });
    }
    else setUi({ tab: k });
    window.scrollTo(0, 0);
  };
  return (
    <>
      {b?.surge && b.phase==='fight' && !b.result && !b.paused &&
        <Suspense fallback={<div role="status">Phase II…</div>}><ShadowSurge key={b.id+b.surge.ids[0]} b={b}/></Suspense>}
      {b?.entrance && b.phase==='intro' && !b.result && !b.paused &&
        <Suspense fallback={<div role="status">Opening encounter…</div>}><BossIntro key={b.id} b={b}/></Suspense>}
      <FinishCut b={b}/>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <div className="mobile-section gutter">
        <nav className="quick-sections" aria-label="Quick navigation">
          {tabs.filter(([k])=>(dm?['party','battle','dungeon']:['play','mine','world']).includes(k)).map(([k,label])=>
            <button type="button" key={k} aria-current={isOn(k)?'page':undefined} onClick={()=>go(k)}>{k==='mine'?(myCount>1?'Sheets':'My sheet'):label}</button>)}
        </nav>
        <label><span>All sections</span>
          <select aria-label="Go to section" value={mobileTab} onChange={e => go(e.target.value)}>
            {mobileTabs.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            {!dm && <option value="account">Account</option>}
          </select>
        </label>
      </div>
      <nav className="tabs gutter" aria-label="Sections">
        {tabs.map(([k, l]) => (
          <button key={k} className={`tab ${isOn(k) ? 'on' : ''}`} aria-current={isOn(k) ? 'page' : undefined} onClick={() => go(k)}>{l}</button>
        ))}
      </nav>
      <main id="main-content" tabIndex={-1} className="gutter"><TurnBanner tab={tab} go={go} />
        {(s.game.challenge || (dm && ['battle','dungeon','world','dm'].includes(tab))) &&
          <Suspense fallback={null}><ChallengePanel key={s.game.challenge?'active':tab}/></Suspense>}
        <Suspense fallback={<div className="loading"><span className="spin" /> Loading…</div>}>{(TAB_VIEWS[tab] || TAB_VIEWS.party)()}</Suspense></main>
      <DataLists />
    </>
  );
}

function TurnBanner({ tab, go }: { tab: string; go: (k: string) => void }) {
  const b = BT();
  if (!b || b.result || b.phase === 'intro' || tab === 'play' || tab === 'battle') return null;
  const mt = myTurnChar();
  if (mt) {
    return (
      <section className="card callout row between" role="status">
        <b>It's {nameOf(mt)}'s turn!</b><button className="btn sm primary" onClick={() => go(isDM() ? 'battle' : 'play')}>Go to battle</button>
      </section>
    );
  }
  if (isDM()) {
    const cur = b.order[b.turn], x = bGet(cur);
    if (cur.ref !== 'pc' && x) {
      return (
        <section className="card callout row between">
          <span>Enemy turn: <b>{nameOf(x)}</b></span><button className="btn sm primary" onClick={() => go('battle')}>Go to battle</button>
        </section>
      );
    }
  }
  return null;
}

export default function App() {
  const [dexState, setDexState] = useState<'loading' | 'ready' | string>('loading');
  useUi();
  useGame();
  const who = me();

  useEffect(() => {
    loadDex().then(() => setDexState('ready'), (e: Error) => setDexState(e.message));
    // Load the portrait index independently of the active screen.
    void loadSpriteIds().then(() => setUi({}));
    void initSync();
    document.body.classList.toggle('tips', lsGet('pmd-tips', false));
  }, []);

  return (
    <>
      <header className="top">
        <div className="topin gutter">
          <div className="logo"><svg width="32" height="34" viewBox="0 0 36 38" aria-hidden="true"><path d="M18 2 33 10 30 28 18 36 6 28 3 10Z" fill="#173f58" stroke="#f3cc83" strokeWidth="2"/><path d="M18 5 22 15 31 18 22 21 18 33 14 21 5 18 14 15Z" fill="#f3cc83"/><path d="M18 12 22 18 18 24 14 18Z" fill="#143551"/></svg><div>Dungeon <span>Team</span> Manager</div></div>
          <span role="status" className={`sync ${remote.turn!=='idle'||remote.reconnecting?'busy':remote.live && !remote.readOnly ? 'live' : ''}`}>
            {remote.turn==='retrying'?'Turn pending':remote.reconnecting?'Reconnecting':remote.turn==='sending'?'Saving turn…':remote.live ? (remote.readOnly ? 'Shared · view only' : 'Shared team') : 'This device'}
          </span>
          {who?.role === 'dm' ? <button className="btn ghost iconbtn" disabled={!canUndo()} onClick={undo} title="Undo your last change" aria-label="Undo your last change">↩</button> : null}
          {who ? (
            <button className="btn ghost whobtn" onClick={() => setUi({ tab: 'account' })} title="Your account">{who.name}{who.role === 'dm' ? ' · DM' : ''}</button>
          ) : null}
          <SettingsMenu music={!!who}>
            <label className="setrow">Animation speed<select defaultValue={document.body.dataset.speed} onChange={e=>{document.body.dataset.speed=e.target.value;lsSet('battle-speed',e.target.value);}}>
              <option value="normal">Normal</option><option value="fast">Fast</option><option value="instant">Instant</option>
            </select></label>
            <label className="row setrow"><input type="checkbox" defaultChecked={document.body.classList.contains('tips')} onChange={toggleTips} /> ❓ Help text on every screen</label>
            <button className="btn sm setrow" onClick={toggleTheme}>◐ Switch light / dark</button>
          </SettingsMenu>
        </div>
      </header>
      <TableLink />
      <Connection />
      {dexState === 'ready' ? <Shell /> : (
        <main className="gutter"><div className="loading">
          {dexState === 'loading' ? <><span className="spin" /> Loading the Pokédex…</> : <><p>{dexState}</p><button className="btn" onClick={() => location.reload()}>Reload</button></>}
        </div></main>
      )}
      <DiceRoller />
      <Toasts />
      <Modal />
      <EventOverlay />
      <Announce />
      <AttackPopup />
    </>
  );
}
