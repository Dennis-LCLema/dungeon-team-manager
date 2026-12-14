import { useState } from 'react';
import { run } from '../components/common';
import { FIREBASE_CONFIG, firebaseDeviceId, gameCode, inviteLink } from '../game/firebase';
import { InviteButton } from './Login';
import { nameOf, parseBackup } from '../game/rules';
import { LAYERS } from '../game/data';
import { G, ask, autoBackups, blankShared, checkPw, exportFile, hashPw, isDM, me, remote, setUi, toast, update, useGame } from '../game/store';
import { uid } from '../lib/util';

async function importJSON(text: string) {
  const r = parseBackup(text);
  if (r.kind === 'error') return toast('Import failed: ' + r.msg, 'bad');
  if (r.kind === 'char') {
    const c = { ...r.char, id: uid(), createdAt: Date.now() };
    update(s => { s.chars.push(c); });
    return toast(`${nameOf(c)} joined the team.`);
  }
  const full = !!r.state.world;
  if (!(await ask(full ? 'Replace the whole game (team, world, quests, log and logins) with this backup?' : 'Replace the team and storage with this older backup? World progress stays as it is.', 'Replace'))) return;
  update(s => { Object.assign(s, r.state); });
  toast(full ? 'Game restored.' : 'Team restored.');
}

const HOUSE_RULES = [
  'A damaging move’s status chance (Ember 10% burn, Nuzzle 100% paralysis) is checked on every hit; when it comes up, the target rolls a saving throw against the move DC, and a fail applies the status automatically.',
  'Status moves like Thunder Wave, Will-O-Wisp, Toxic, Sleep Powder and Confuse Ray resolve themselves: the target saves (CON vs paralysis and poison, DEX vs burn, WIS vs sleep and confusion) against the move’s DC.',
  'Stat moves resolve themselves too: Growl, Leer, Swords Dance, Harden and the like change to-hit and damage (Attack, Sp. Atk) or Guard by 1 per stage, up to 3, until the battle ends. Speed changes count as Dodge at half strength.',
  'A damaging move with a status chance (Ember 10% burn, Body Slam 30% paralysis) rolls that chance itself on every hit.',
  'Abilities the app does not run by itself are triggered by their player on their turn: once per battle, without using up the turn. A homebrew ability does what its maker picked; any other gives advantage on the next attack.',
  'Use your own items, revives, skills and cures. Ask the DM for a rest. Only the DM can adjust HP, conditions, PP and assist availability. Heals restore half of max HP (a quarter for whole-team heals), Protect blocks the next attack, cures clear status. Anything stranger: a foe rolls a WIS save or attacks next with disadvantage, and an ally attacks next with advantage.',
  'Skill tree entries can carry a bonus the app applies while unlocked: +1 to hit, +1 damage, +1 Guard, +1 Sp. Guard, +4 max HP, +2 initiative or +1 ability use per battle. Players can write their own entries; the DM approves each one.',
  'Real dice: a player can tick “I’ll roll my own dice” before picking a move (or the DM switches it on for everyone). They then roll attacks, Purify and ability checks at the table and the DM types the numbers in. The choice comes before the roll: once the app has rolled, that roll stands. The DM can always type a real d20 for an ability check or initiative.',
  'The travelling team holds 6 Pokémon, players’ own included. One player can run several; each acts on its own turn. Extra Pokémon wait in the Safe Zone (no battles, loot or XP) and can be swapped in on the Team tab while the team is in a Safe Zone.',
  'Stunts: on their turn a player can describe anything their Pokémon tries (a backflip strike, a swing off a vine) and pick the ability it uses. The app suggests the ability from the wording. The DM approves by setting the difficulty (Easy 10, Tricky 13 or Wild 16) and can change the ability; the player then taps Roll, or rolls real dice. A stunt either sets up the next attack (success: advantage, plus 1d6 damage for Tricky or 2d6 for Wild; failure: disadvantage) or, aimed at a foe, lowers its Guard, Sp. Guard, Attack or Aim by 1 (2 for Wild); failing that fires the foe up and raises its Attack by 1. One per turn, and it does not use the turn.',
  'Ability checks: d20 + the stat’s modifier (STR Attack, DEX Speed, CON Defense, INT Sp. Atk, WIS Sp. Def, CHA Heart).',
  'Levels 1–20. Every D&D level equals 5 Pokémon game levels (Mudkip evolves at 16 → level 4).',
  'Before the adventure starts, each player sees a waiting screen until the DM gives them a Pokémon, then finishes its stat roll and personality quiz. For the stat roll they choose the app’s dice or their own before any number is shown; with their own, the DM types the six totals in. Moves are learned automatically at the level they unlock.',
  'Ability scores are rolled once per Pokémon (4d6, drop the lowest, six times). Its player places the six rolls and locks them in for good. Until then, scores = 6 + base stat ÷ 12. Evolving and Mega Evolving still add what the new form adds.',
  'Personality: an 8-question quiz gives a nature (+1 to one stat modifier, −1 to another) and a demeanor to roleplay, once the DM approves. When a player stays in character, the DM can give Inspiration: advantage on that Pokémon’s next attack.',
  'Hero HP at level 1 = hit die + Defense modifier + base HP ÷ 5 + 10. Each level after adds an average hit die roll + Defense modifier + 1.',
  'Difficulty (DM tools) scales enemy HP and damage. Monster House Pokémon are minions with half HP.',
  "A fainted hero can be helped up by an ally's turn, and wakes up with 1 HP after the team wins.",
  'Physical moves use Attack vs Guard. Special moves use Sp. Atk vs Sp. Guard.',
  'Moves play differently, read from each move’s own text. “Goes first” moves (Quick Attack, Mach Punch) are a bonus action for heroes: a smaller hit (1d4 for the weakest) with no ability modifier, once a turn, and the turn carries on. “High critical hit ratio” crits on 19–20. “Does not check accuracy” only misses on a natural 1. Multi-hit moves add 1d4 per extra hit. Recoil and drain take or give back a share of the damage. A flinch gives the target disadvantage on its next attack. Stat changes on a hit apply themselves. Hyper Beam and the like cost the next turn.',
  'Move power → dice: ≤40 1d8, ≤60 2d6, ≤80 2d8, ≤100 3d8, ≤120 4d8, higher 5d8.',
  'PP is per battle and refills when the battle ends. Weak, high-PP moves are at-will; others get 4, 6 or 8 uses a battle, and the strongest (5 PP in the games, like Hyper Beam) work once a battle.',
  'Area moves (Earthquake, Surf, Rock Slide, Discharge…) have no attack roll. Everyone caught makes a DEX save against the move DC (8 + proficiency + Attack or Sp. Atk modifier): fail takes full damage and any extra effect, success takes half. “Hits adjacent Pokémon” moves catch your own team too; “foes” moves only hit the other side.',
  'One-hit KO moves (Fissure, Guillotine, Horn Drill, Sheer Cold): the target makes a CON save or faints. Bosses and Gatekeepers lose half their HP instead. They fail on a higher-level target or a Sturdy one, and work once a battle.',
  'Two-turn moves: Dig, Fly, Dive, Bounce, Phantom Force and Shadow Force make the user unreachable until its next turn; Solar Beam, Skull Bash and Sky Attack charge up. On the next turn the move always lands: no attack roll, the target makes a DEX save for half damage. Type matchups still apply (super effective doubles it).',
  'Locked-in moves: Outrage, Thrash, Petal Dance and Raging Fury last 2–3 turns, then the user is confused; Uproar lasts 3 turns; Rollout and Ice Ball last up to 5 turns, adding a damage die each hit, and end on a miss. The user can do nothing else meanwhile, and pays PP only once.',
  'Growing moves: Fury Cutter (up to +2 dice) and Echoed Voice (up to +4) add a damage die for each hit in a row.',
  'Binding moves (Wrap, Bind, Fire Spin, Whirlpool, Sand Tomb, Infestation…): a hit deals 1d6 at the start of each of the target’s turns for 3 turns.',
  'Set-damage moves: Seismic Toss and Night Shade deal twice the user’s level; Super Fang, Nature’s Madness and Ruination take half the target’s HP; Final Gambit deals the user’s HP and the user faints.',
  'Money: every player starts with ₽200 of their own, and there is no shared pot. In any shop a player pays from their own money and the item goes into their own Pokémon\'s bag. Loot and quest money is split evenly between the players. A player can give money to a teammate on the Storage tab, and the DM can give or take money from DM tools. A field heal, or anything the DM buys for the team, is paid by everyone evenly. Not finding something? Ask the shop for it and roll a d20; the DM decides whether to add it to the shelves.',
  'AI helper (DM only, shared games): on a stunt, “Ask the AI for a ruling” suggests how hard it is and which ability it tests, and the DM chooses whether to use it. In “Open a shop or merchant”, describe any shop and the AI names it and stocks it from the real item list. When a player writes their own skill tree entry or homebrew ability, “Check balance with AI” says if it is fair, too strong or too weak and offers balanced wording. The AI only suggests; nothing happens until the DM taps.',
  'Stores: markets and other Safe Zones have a row of them (general, berries, potions, weapons, armor, TM Gacha, TM trader and more), and each player picks which to visit. The TM trader buys TMs from your bag for 40% of their value or passes them to another Pokémon. The Explorers’ Guild is different: no everyday shops, just a quest board, a guild-only store and free beds for your Pokémon.',
  'Towns: every layer has one town on the map. It is not a Safe Zone. The DM types what is going on (a rogue crew, rebels, a stranger with an offer), picks a scene, fight, rescue or stash (or lets the AI decide), and can name the Pokémon in a fight.',
  'Quests in the wild: in a wild area the DM picks “Play a quest here”; in a shared game the AI writes the scene and decides whether it is a battle, a rescue or treasure. Players looking for a particular store can ask on the World tab, and the DM creates it with one tap.',
  'TM Gacha: every Safe Zone has one. A pull costs ₽300 on the surface (+₽50 per layer down) and gives one random TM to the player who paid. TMs come in five rarities by power: Common (up to 60), Uncommon (to 80), Rare (to 100), Legendary (to 125) and Godly (130+). On the surface Godly is 1 in 200 and Legendary 1 in 100; both get likelier with every layer down (1 in 40 and 1 in 20 at the bottom). Any Pokémon can learn any TM. Ten homebrew moves made for this campaign are mixed in, each with its own description on the TM.',
  'Rescue Corps camp: about one Labyrinth floor in four hides the medics\' camp (♥ on the map), guarded by Brack the Garchomp. It is a safe room, and the medics heal the whole team for free.',
  'Adventure Pack: a bundle every haven shop sells (and the DM can hand one to every travelling Pokémon from DM tools). Open it from the bag for 3 Oran Berries, a Sitrus Berry, 2 Leppa Berries, a Heal Seed and an Escape Rope.',
  'Farming: owning a Garden Hoe (team storage or a bag) unlocks the farm on the Storage tab. A berry planted from storage is ripe after 2 team long rests and gives 2 or 3 back; a Watering Can adds one more.',
  'Multi-hit moves: the first hit does the full damage and each hit after it adds 1d4. 2–5 hits lean low (usually 2 or 3).',
  'Rivals grow with the team: Team Razorwind fights at the level of the hero each one chose, evolved as far as that level allows.',
  'Initiative: each player picks the app’s roll or real dice the first time, and the app remembers. Change it any time with “I’ll roll my own dice”.',
  'Super effective = double damage, not very effective = half, immune = none.',
  'XP: Exp. Share is always on. Everyone still standing when the team wins gets XP for every defeated foe. The finishing blow earns 15% more. Fainted Pokémon get no XP for that battle.',
  'Level cap: 4 at the start, +2 for each Gatekeeper beaten (20 after floor 40). XP above the cap is held until the cap rises.',
  'Blessing: the first time the team beats a Gatekeeper, every Pokémon gains +1 level and +1 bonus skill point.',
  'Each level needs 250 × your level in XP, so a level takes about two Labyrinth floors. Red Rift and Gatekeeper foes give 1.5× XP. Shadow foes give 1.5×, bosses 3×, minions half, and purified foes 20% more.',
  'Each battle asks you to auto-roll initiative or roll a d20 at the table and tell the DM. The DM can require real dice or auto-roll missing results. Ambushes (Monster Houses, Summon Traps, or losing the awareness roll) give the team disadvantage on initiative and foes advantage in round 1. Winning the awareness roll flips it.',
  'Mega Evolution: at level 10 a final-form Pokémon with a Mega can propose its own Mega Trial. When the DM marks it passed, it can Mega Evolve once per battle.',
  'Each Pokémon can hold one item. Shop offers start at half value. Check each shop for adjusted payouts. For D&D prices, 1 gp = ₽ 100.',
  'Defeated enemies roll d100 for loot. The DM tools tab explains the tables.',
  'Shadow moves deal 1.5× damage to all non-Shadow Pokémon. To purify a Shadow: use Purify on your turn (a Heart check, 12 or higher) until its Heart Gauge is 30 or lower, then knock it out. The shadow lifts, and when the battle ends it leaves a Friend Charm in the bag of whoever landed the final blow. Using the charm in a later battle (it takes your turn, one use) calls that Pokémon in: it rolls initiative, fights on your side until the battle ends, and you take its turns. Knocked out with its heart still closed, it flees.',
  'DM battle tools (Battle tab, during a fight): Team wins now ends the fight with XP, Add a Pokémon brings a foe or ally in mid-fight, and every card has HP, status and take-out buttons. End battle stops the fight with no XP.',
  'Open the bag and select TMs to review the move, its effects and PP (uses per battle). Learn consumes one copy. Sell accepts the trader offer instead. They turn up as loot, at a TM seller the DM opens, or as a gift from the DM (type TM and the move name).',
  'The DM can open any kind of shop anywhere (World tab), adjust purchase prices and sale payouts independently, add an item the players ask for, and choose what the team finds in a wild area instead of rolling.',
  'Every attack in battle shows a pop-up on everyone\'s screen with the roll, hit or miss, and the damage.',
];

export default function Account() {
  const s = useGame(), u = me()!, dm = isDM();
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newUser, setNewUser] = useState('');
  const [paste, setPaste] = useState('');

  const changePw = () => run(async () => {
    if (!(await checkPw(u, oldPw))) return toast('Your current password is wrong.', 'bad');
    if (newPw.length < 4) return toast('Use at least 4 characters for the new password.', 'bad');
    const hash = await hashPw(u.name, newPw);
    update(st => { const x = st.users.list.find(y => y.name === u.name); if (x) x.hash = hash; });
    setOldPw(''); setNewPw('');
    toast('Password changed.');
  });
  const resetPw = (name: string) => run(async () => {
    if (!(await ask(`Reset ${name}'s password to their name in lowercase?`, 'Reset'))) return;
    update(st => { const x = st.users.list.find(y => y.name === name); if (x) delete x.hash; });
    toast(`${name}'s password is now "${name.toLowerCase()}".`);
  });
  const delUser = (name: string) => run(async () => {
    if (!(await ask(`Remove ${name} from the login list? Their Pokémon stay on the team.`, 'Remove'))) return;
    update(st => { const i = st.users.list.findIndex(y => y.name === name && y.role !== 'dm'); if (i >= 0) st.users.list.splice(i, 1); });
  });
  const addUser = () => {
    const n = newUser.trim();
    if (!n) return toast("Type the player's name.", 'bad');
    if (G().users.list.some(x => x.name.toLowerCase() === n.toLowerCase())) return toast('That name is already on the list.', 'bad');
    update(st => { st.users.list.push({ name: n, role: 'player' }); });
    setNewUser('');
    toast(`${n} added. Their password is "${n.toLowerCase()}".`);
  };
  const resetAll = () => run(async () => {
    if (!(await ask('Reset the whole game for everyone? This deletes every Pokémon, battle, item, money, quest, the map progress and the log. Only the player logins are kept. It cannot be undone, so download a backup first if you want one.', 'Reset the game'))) return;
    update(st => { const keep = st.users; Object.assign(st, blankShared(), { users: keep }); });
    setUi({ activeId: null, tab: 'account' });
  });

  return (
    <>
      <section className="card">
        <h2>{u.name}</h2>
        <p className="small muted" style={{ marginTop: 0 }}>{dm ? 'Dungeon Master. You control enemies, NPCs, levels and evolutions.' : 'Player. You control your own Pokémon.'}</p>
        {dm && !u.hash && <p className="banner">Choose a private DM password before sharing the campaign. The default password is easy to guess.</p>}
        <form className="grid2 stack" onSubmit={e => { e.preventDefault(); changePw(); }}>
          <label>Current password<input type="password" autoComplete="current-password" value={oldPw} onChange={e => setOldPw(e.target.value)} /></label>
          <label>New password<input type="password" autoComplete="new-password" value={newPw} onChange={e => setNewPw(e.target.value)} /></label>
          <div className="row">
            <button className="btn primary" type="submit">Change my password</button>
            <button className="btn" type="button" onClick={() => setUi({ meName: null, tab: 'party' })}>Log out</button>
          </div>
        </form>
      </section>
      {dm ? (
        <>
          {FIREBASE_CONFIG && !window.claude?.use && gameCode() ? (
            <section className="card callout">
              <h2>Invite players</h2>
              {firebaseDeviceId() && <details>
                <summary>DM device registration</summary>
                <p className="small">Firebase user ID for this browser</p>
                <code style={{ overflowWrap: 'anywhere' }}>{firebaseDeviceId()}</code>
                <p className="small muted">Register only your private DM browser in Firebase. Clearing site data or switching browsers may require a new registration. This ID alone does not grant access.</p>
              </details>}
              <p className="small" style={{ marginTop: 0 }}>Send this link. Tapping it joins game <b className="mono">{gameCode()}</b> with no code to type.</p>
              <p className="small mono" style={{ wordBreak: 'break-all' }}>{inviteLink()}</p>
              <InviteButton big />
            </section>
          ) : null}
          <section className="card">
            <h2>People</h2>
            {s.users.list.map(x => (
              <div className="list-item" key={x.name}>
                <span className="avatar" style={{ width: 32, height: 32, fontSize: 14, background: x.role === 'dm' ? 'var(--gold)' : 'var(--accent)' }}>{x.name[0]}</span>
                <span className="grow"><b>{x.name}</b> <span className="small muted">{x.role === 'dm' ? 'DM' : 'Player'} · {x.hash ? 'custom password' : 'default password'}</span></span>
                {x.hash ? <button className="btn sm" onClick={() => resetPw(x.name)}>Reset password</button> : null}
                {x.role !== 'dm' ? <button className="btn sm ghost danger" onClick={() => delUser(x.name)} aria-label={`Remove ${x.name}`}>✕</button> : null}
              </div>
            ))}
            <div className="row" style={{ marginTop: 10 }}>
              <input placeholder="New player's name" style={{ flex: 1 }} value={newUser} onChange={e => setNewUser(e.target.value)} />
              <button className="btn" onClick={addUser}>Add player</button>
            </div>
            <p className="small muted tip">A reset or new player's password is their name in lowercase until they change it.</p>
          </section>
          <section className="card">
            <h2>Backup</h2>
            <p className="small muted" style={{ marginTop: 0 }}>{remote.live ? 'Everyone who opens this page shares one team.' : 'This team is saved in this browser only.'} Export a backup now and then.</p>
            <div className="row">
              <button className="btn primary" onClick={() => run(() => exportFile(`dungeon-team-backup-${new Date().toISOString().slice(0, 10)}.json`, { kind: 'pmd-team', version: 3, state: { ...s, game: { battle: null, bsetup: s.game.bsetup } } }))}>Export whole game</button>
            </div>
            <h3>Automatic backups</h3>
            <p className="small muted tip" style={{ marginTop: 0 }}>Your device saves the whole game every 10 minutes while you have it open, one copy per day for the last 3 days.</p>
            {autoBackups().length ? autoBackups().map(b => (
              <div className="list-item small" key={b.day}>
                <span className="grow"><b>{new Date(b.t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</b> <span className="muted">· {b.state.chars.length} Pokémon · {LAYERS[b.state.world.layer]?.n || ''}</span></span>
                <button className="btn sm" onClick={() => run(() => exportFile(`dungeon-team-backup-${b.day}.json`, { kind: 'pmd-team', version: 3, state: b.state }))}>Download</button>
                <button className="btn sm" onClick={() => run(async () => {
                  if (!(await ask(`Go back to the game as it was on ${new Date(b.t).toLocaleString()}? Everything since then is replaced.`, 'Restore'))) return;
                  update(st => { Object.assign(st, b.state, { game: { battle: null, bsetup: b.state.game.bsetup } }); });
                  toast('Game restored from the automatic backup.');
                })}>Restore</button>
              </div>
            )) : <p className="small muted">The first copy is saved a moment after you open the app with a team.</p>}
            <h3>Import</h3>
            <label>From a file
              <input type="file" accept=".json,application/json" onChange={e => {
                const f = e.target.files?.[0];
                if (f) f.text().then(importJSON, () => toast('Could not read that file.', 'bad'));
                e.target.value = '';
              }} />
            </label>
            <label style={{ marginTop: 10 }}>Or paste the text<textarea placeholder="Paste a character or team backup here" value={paste} onChange={e => setPaste(e.target.value)} /></label>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn" onClick={() => (paste.trim() ? run(() => importJSON(paste)) : toast('Paste a character or backup first.', 'bad'))}>Import pasted text</button>
            </div>
            <p className="small muted tip">A whole-game backup replaces the team, world, quests, log and logins. A single Pokémon is added to the team.</p>
          </section>
          <section className="card">
            <h2>House rules used by this app</h2>
            <ul className="small" style={{ paddingLeft: 18, margin: 0 }}>{HOUSE_RULES.map(r => <li key={r}>{r}</li>)}</ul>
          </section>
          <section className="card"><h2>Reset the game</h2><p className="small muted" style={{ margin: '0 0 8px' }}>Start fresh before a new campaign: wipes every Pokémon, battle, item, money, quest, the map and the log for everyone. Player logins are kept. It asks you to confirm first.</p><button className="btn danger" onClick={resetAll}>Reset the whole game</button></section>
        </>
      ) : null}
    </>
  );
}
