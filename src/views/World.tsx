import {EncounterBuilder} from '../components/Expedition';
import { Rulings } from '../components/Rulings';
import { useState } from 'react';
import { Avatar, InCharacter, RarChip, TypeChip, Types, run } from '../components/common';
import { mapDecor } from '../components/mapDecor';
import { adjusted, PriceControls, traderPct, ShopDm, ShopList, sellTM, tmPrice } from '../components/Shop';
import { CAST, RAR, ITEM_BY_ID, KIND, STARTER_QUESTS, TEAMS, TYPES, type CastMember, LAB_FLOORS, LAYERS, TCOL, labLvl, layerLvl, ringOf } from '../game/data';
import { rollSurprise, startBattle, startRivalSpar } from '../game/battle';
import { SHOP_KINDS, arriveLayer, exploreWild, layerClosed, layerNodes, nodeById, prepRun, rollHavenShop, rollDmShop, rollGuildShop, isGuild, questEvent, setShopOff, type QuestPlan, type WorldNode } from '../game/explore';
import { addItemTo, addLoot, addWallet, chargeTeam, completeQuest, defOf, looseDef, takeOne, defByName, gachaChances, gachaPrice, nameOf, payTeam, pullTM, walletOf, bondOf, haggleOff, healPrice, longRest, lootTeam, processLevelUps, rollChest } from '../game/rules';
import { G, addLog, ask, isDM, me, owns, setUi, toast, update, useGame } from '../game/store';
import { growFarm } from '../game/farm';
import { aiReady, questEncounter, themedShop, townEncounter } from '../game/ai';
import type { Enemy, Fighter, World } from '../game/types';
import { getPokemonAny } from '../game/dex';
import { T, money, uid } from '../lib/util';

export function EnemyList({ list }: { list: Enemy[] | undefined }) {
  return <>{(list || []).map(e => (
    <div className="list-item" key={e.id} style={e.hunt?{flexWrap:'wrap',borderLeft:'3px solid #d9a646',paddingLeft:8}:undefined}><Avatar c={e} size={e.hunt?48:30} />
      {e.hunt && <strong className="small" style={{flexBasis:'100%'}}>{e.boss?'Raid · 3× XP, Big Nugget, rare gear and purse · Expect reinforcements':e.hunt==='mega'?'Wild Mega · 2× XP and Big Pearl':'Alpha · 1.5× XP and Nugget'}</strong>}
      <span className="grow"><b>{e.name}</b> <span className="small muted">Lv {e.level} · HP {e.hpMax}</span></span>
      <span className="row" style={{ gap: 3 }}><Types x={e} /></span>
    </div>
  ))}</>;
}

/** Each kind of place gets its own picture and a line saying what you do there, so no two look alike. */
function look(n: WorldNode) {
  if (isGuild(n)) return { g: '🏅', sub: 'Quests · Free beds · Guild gear' };
  if (n.id.endsWith(':h-market')) return { g: '🛒', sub: 'Shops · TM Gacha · TM trader' };
  return { g: KIND[n.kind].g, sub: { waystone: 'Teleport', haven: 'Rest · Shops', town: 'People · Trouble', wild: 'Explore · Quests', rift: 'High risk, high reward', stairs: 'Dungeon floors' }[n.kind] };
}

function WorldMap({ k, nodes, sel, onSel }: { k: number; nodes: WorldNode[]; sel: string; onSel: (id: string) => void }) {
  const w = useGame().world, L = LAYERS[k], P = L.pal, here = w.at;
  const way = nodes.find(n => n.kind === 'waystone')!, stairs = nodes.find(n => n.kind === 'stairs');
  const curve = (a: WorldNode, b: WorldNode) => {
    const mx = (a.pos[0] + b.pos[0]) / 2, my = (a.pos[1] + b.pos[1]) / 2 - 40;
    const d = `M${a.pos[0]} ${a.pos[1]} Q ${mx} ${my} ${b.pos[0]} ${b.pos[1]}`;
    const active = sel !== here && [a.id, b.id].includes(sel);
    return <g className={active ? 'route-active' : ''} opacity={active ? 1 : 0.38} key={a.id + b.id} fill="none" strokeLinecap="round"><path d={d} stroke="#0a0f1e" strokeOpacity=".45" strokeWidth="13" /><path d={d} stroke={P.glow} strokeOpacity=".65" strokeWidth="4" strokeDasharray="3 11" /></g>;
  };
  const votes: Record<string, string[]> = {};
  Object.entries(w.votes || {}).forEach(([p, id]) => { (votes[id] ||= []).push(p); });
  return (
    <svg className="wmap" viewBox="0 0 1000 640" role="group" aria-label={`Map of ${L.n}`}>
      <defs>
        <linearGradient id={`wsky${k}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={P.sky} /><stop offset=".55" stopColor={P.mid} /><stop offset="1" stopColor={P.ground} /></linearGradient>
        <radialGradient id="wvig" cx=".5" cy=".45" r=".75"><stop offset=".55" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".55" /></radialGradient>
        <filter id="wglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" /></filter>
      </defs>
      <rect width="1000" height="640" fill={`url(#wsky${k})`} />
      <g opacity=".74" dangerouslySetInnerHTML={{ __html: mapDecor(k) }} />
      <rect width="1000" height="640" fill="url(#wvig)" />
      {nodes.filter(n => n !== way).map(n => curve(way, n))}
      {stairs ? nodes.filter(n => n.kind === 'wild').map(n => curve(n, stairs)) : null}
      {nodes.map((n, index) => {
        const K = KIND[n.kind], ring = n.kind === 'haven' && n.t ? ringOf(n.t) : K.c, cleared = n.kind === 'rift' && w.rifts[n.id], [x, y] = n.pos, v = votes[n.id] || [];
        const pick = () => onSel(n.id);
        return (
          <g key={n.id} className={`wnode ${n.id === here ? 'here' : ''} ${n.id === sel ? 'sel' : ''} k-${n.kind}`} role="button" tabIndex={0}
            aria-label={`${n.n}, ${K.n}${n.id === here ? ', the team is here' : ''}`} onClick={pick}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}>
            <circle cx={x} cy={y} r="46" fill={ring} opacity=".22" filter="url(#wglow)" />
            <circle cx={x} cy={y} r="32" fill="#0a0f1e" fillOpacity=".86" stroke={cleared ? '#8a8f9c' : ring} strokeWidth={n.id === here ? 6 : 4} />
            <text className="place-icon" x={x} y={y + 11} textAnchor="middle" fontSize="30" fill={cleared ? '#8a8f9c' : ring}>{look(n).g}</text>
            <text className="place-index" x={x} y={y + 15} textAnchor="middle" fill="#fff">{index + 1}</text>
            <text className="wlabel" x={x} y={y + 60} textAnchor="middle"
              textLength={n.n.length > 16 ? 205 : undefined} lengthAdjust="spacingAndGlyphs">{n.n}</text>
            {n.id === here && <g className="youhere"><rect x={x - 54} y={y - 68} width="108" height="27" rx="13" fill={P.glow} /><text x={x} y={y - 48} textAnchor="middle" fontSize="18" fontWeight="800" fill="#0a0f1e">TEAM</text></g>}
            {v.length > 0 && <g><circle cx={x + 30} cy={y - 26} r="16" fill="#fff" /><text x={x + 30} y={y - 20} textAnchor="middle" fontSize="17" fill="#101728">{v.length}</text></g>}
          </g>
        );
      })}
    </svg>
  );
}

/** DM types a player's Charisma roll; the shopkeeper's friendship adds a bonus. One try per shop visit. */
function Haggle({ id, k }: { id: string; k: number }) {
  const s = useGame(), [roll, setRoll] = useState('');
  const keeper = CAST.find(c => c.keeper && c.layer === k), bonus = keeper && s.world.met[keeper.id] ? bondOf(s.world.bond, keeper.id) * 2 : 0;
  const total = Number(roll) + bonus;
  const go = () => update(d => {
    const sh = d.world.shop[id];
    if (!sh || sh.off != null || !roll) return;
    const off = haggleOff(total);
    setShopOff(sh, off);
    addLog(off ? `The team haggled with ${keeper?.name || 'the shopkeeper'} (Charisma ${total}): ${off}% off this visit.` : `${keeper?.name || 'The shopkeeper'} would not budge on prices (Charisma ${total}).`);
  });
  return (
    <div className="row" style={{ gap: 6, margin: '0 0 8px', flexWrap: 'wrap' }}>
      <label className="small">Charisma roll <input type="number" min={1} max={40} value={roll} onChange={e => setRoll(e.target.value)} style={{ width: 70 }} aria-label="Charisma roll total" /></label>
      {bonus ? <span className="small muted">{bonus > 0 ? '+' : ''}{bonus} from {keeper!.name}</span> : null}
      <button className="btn sm" disabled={!roll} onClick={go}>Haggle{roll ? ` (${total}: ${haggleOff(total)}% off)` : ''}</button>
      <span className="small muted">10+ = 10%, 15+ = 20%, 20+ = 30%. One try per visit.</span>
    </div>
  );
}

/** The TM Gacha in every Safe Zone: a player pays from their own money for one random TM. Great moves are rare, and
    get likelier (and pricier) the deeper the team has gone. Any Pokémon can learn any TM. */
function TmGacha({ k }: { k: number }) {
  const s = useGame(), who = me(), mine = s.chars.filter(owns), player = !!who && who.role !== 'dm';
  const [to, setTo] = useState(''), [last, setLast] = useState<{ id: string; n: string; tier: string } | null>(null);
  const dest = (mine.find(c => c.id === to) || mine[0])?.id, price = adjusted(gachaPrice(k), -(s.world.shop[s.world.at + '/gacha']?.off || 0)), have = player ? walletOf(s, who!.name) : 0;
  const pull = () => run(() => update(d => {
    const c = d.chars.find(x => x.id === dest && owns(x));
    if (!who || !c) throw new Error('Pick one of your Pokémon to get the TM.');
    if (walletOf(d, who.name) < price) throw new Error(`A pull costs ${money(price)}.`);
    const got = pullTM(d.world.layer);
    if (!got) throw new Error('The machine is jammed. Try again in a moment.');
    addWallet(d, who.name, -price);
    addItemTo(c.items, got.def, 1);
    addLog(`${who.name} spun the TM Gacha for ${money(price)} and got ${got.def.n} (${RAR[got.tier]})${got.tier === 'g' || got.tier === 'l' ? '!' : '.'} It went to ${nameOf(c)}'s bag.`, 'item');
    // The big banner waits for the orb to open, so it doesn't spoil the reveal.
    if (got.tier === 'g' || got.tier === 'l') setTimeout(() => update(x => { x.world.announce = { id: uid(), title: `🎰 ${RAR[got.tier].toUpperCase()} TM!`, sub: `${who.name} pulled ${got.def.n} from the TM Gacha!`, tone: 'gold' }; }), 2600);
    setLast({ id: uid(), n: got.def.n, tier: got.tier });
  }));
  return (
    <section className="event" style={{ marginTop: 12 }}>
      <h3 style={{ margin: 0 }}>🎰 TM Gacha</h3>
      <p className="small" style={{ margin: '4px 0 6px' }}>One pull, one random TM for <b>{money(price)}</b>. Any Pokémon can learn any TM.</p>
      <div className="row small" style={{ gap: 6, margin: '0 0 6px' }}>
        {gachaChances(k).map(([r, p]) => <span key={r}><RarChip r={r} /> {p < 3 ? `1 in ${Math.round(100 / p)}` : `${Math.round(p)}%`}</span>)}
      </div>
      <p className="small muted" style={{ margin: '0 0 8px' }}>The deeper the layer, the better the odds of the top two, and the higher the price. A few homebrew moves hide in every rarity.</p>
      {player ? (mine.length ? (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {mine.length > 1 ? <select aria-label="Who gets the TM" value={dest} onChange={e => setTo(e.target.value)} style={{ width: 'auto' }}>{mine.map(c => <option key={c.id} value={c.id}>{nameOf(c)}'s bag</option>)}</select> : null}
          <button className="btn gold" disabled={have < price} onClick={pull}>🎰 Pull for {money(price)}</button>
          <span className="small muted">You have {money(have)}.</span>
        </div>
      ) : null) : <p className="small muted" style={{ margin: 0 }}>Players pull with their own money.</p>}
      {last ? (
        <div className="gacha" key={last.id}>
          <span className={`gstage r-${last.tier} ${last.tier === 'l' || last.tier === 'g' ? 'big' : ''}`} aria-hidden="true">
            <span className="grays" /><span className="gshock" /><span className="gorb" />
            {Array.from({ length: 12 }, (_, i) => <i key={i} style={{ '--a': `${30 * i}deg`, '--d': `${48 + (i % 3) * 14}px` } as React.CSSProperties} />)}
          </span>
          <p className="small greveal" role="status">{last.tier === 'g' ? '🌟 GODLY! ' : last.tier === 'l' ? '🎉 LEGENDARY! ' : last.tier === 'r' ? '✨ ' : ''}You got <b>{last.n}</b> <RarChip r={last.tier} />. It's in the bag.</p>
        </div>
      ) : null}
    </section>
  );
}

/** A shop the DM opens anywhere: the players asked for a berry stand, a weaponsmith, a certain traveling merchant… */
function DmShop() {
  const s = useGame(), dm = isDM(), sh = s.world.shop.dm;
  const [kind, setKind] = useState('travel');
  const [name, setName] = useState('');
  const [theme, setTheme] = useState(''), [busy, setBusy] = useState(false);
  const who = me(), wants = Object.entries(s.world.wants || {});
  const dropWant = (name: string) => update(d => { delete d.world.wants?.[name]; });
  // The AI invents the shop (name, greeting, stock) from the DM's description; the app only lets real items in.
  const aiOpen = (desc = theme, asker?: string) => {
    setBusy(true);
    themedShop(desc, s.world.layer, LAYERS[s.world.layer].n)
      .then(shop => { update(d => { d.world.shop.dm = shop; if (asker) delete d.world.wants?.[asker]; addLog(`The team found a shop: ${shop.name}. “${shop.note}”`, 'story'); }); if (!asker) setTheme(''); })
      .catch((e: Error) => toast(e.message, 'bad')).finally(() => setBusy(false));
  };
  const open = () => { update(d => { const n = name.trim() || SHOP_KINDS[kind].n; d.world.shop.dm = { name: n, stock: rollDmShop(kind, d.world.layer) }; addLog(`The team found a shop: ${n}.`, 'story'); }); setName(''); };
  const mine = who ? s.world.wants?.[who.name] : '';
  const asks = !dm ? (who ? (
    <details className="card">
      <summary>🔎 Looking for a certain store?</summary>
      {mine ? <p className="small" style={{ margin: '0 0 6px' }}>You asked for: <b>{mine}</b>. Waiting for Dennis. <button className="btn sm ghost" onClick={() => dropWant(who.name)}>Never mind</button></p> : (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={{ flex: '1 1 220px' }}>What kind of store?<input value={theme} maxLength={200} placeholder="e.g. a place that buys old gear and sells fire charms" onChange={e => setTheme(e.target.value)} /></label>
          <button className="btn primary" disabled={theme.trim().length < 3} onClick={() => { update(d => { (d.world.wants ||= {})[who.name] = theme.trim(); addLog(`${who.name} is looking for a store: ${theme.trim()}`, 'story'); }); setTheme(''); }}>Ask Dennis</button>
        </div>
      )}
    </details>
  ) : null) : wants.length ? (
    <section className="card callout">
      <h2>Store requests</h2>
      {wants.map(([name, desc]) => (
        <div className="list-item small" key={name}>
          <span className="grow"><b>{name}</b> is looking for: {desc}</span>
          {aiReady() ? <button className="btn sm primary" disabled={busy} onClick={() => aiOpen(desc, name)}>{busy ? 'Stocking…' : '🤖 Create it'}</button> : null}
          <button className="btn sm ghost" onClick={() => dropWant(name)}>Dismiss</button>
        </div>
      ))}
    </section>
  ) : null;
  if (!sh && !dm) return asks;
  if (!sh) return (
    <>{asks}
    <details className="card">
      <summary>🛒 Open a shop or merchant</summary>
      <p className="small muted tip" style={{ marginTop: 0 }}>For when the players go looking for something: a berry stand in town, a weaponsmith, a merchant on the road. It shows up here for everyone until you close it.</p>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ flex: '1 1 180px' }}>Kind of shop<select value={kind} onChange={e => setKind(e.target.value)}>{Object.entries(SHOP_KINDS).map(([key, v]) => <option key={key} value={key}>{v.n}</option>)}</select></label>
        <label style={{ flex: '1 1 180px' }}>Name (optional)<input value={name} maxLength={40} placeholder={SHOP_KINDS[kind].n} onChange={e => setName(e.target.value)} /></label>
        <button className="btn primary" onClick={open}>Open it</button>
      </div>
      {aiReady() ? <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 10 }}>
        <label style={{ flex: '1 1 240px' }}>Or describe one and let the AI stock it<input value={theme} maxLength={300} placeholder="e.g. a sleepy ghost who sells candles and charms" onChange={e => setTheme(e.target.value)} /></label>
        <button className="btn" disabled={busy || theme.trim().length < 3} onClick={() => aiOpen()}>{busy ? <><span className="spin" /> Stocking the shelves…</> : '🤖 Create with AI'}</button>
      </div> : null}
      <p className="small muted" style={{ margin: '6px 0 0' }}>You can still change prices, add items or close it afterwards.</p>
    </details>
    </>
  );
  return (
    <>{asks}
    <section className="card callout">
      <div className="row between"><h2 style={{ margin: 0 }}>🛒 {sh.name || 'Shop'}</h2>
        {dm ? <button className="btn sm" onClick={() => update(d => { delete d.world.shop.dm; })}>Close shop</button> : null}</div>
      {sh.note ? <p className="small" style={{ margin: '4px 0 8px' }}><i>“{sh.note}”</i></p> : null}
      {dm ? <ShopDm find={d => d.world.shop.dm} /> : null}
      <ShopList find={d => d.world.shop.dm} />
    </section>
    </>
  );
}

/** The TM trader: sell a TM from your bag for less than it is worth, or hand it to any other Pokémon. */
function TmTrader() {
  const s = useGame(), mine = s.chars.filter(owns), [to, setTo] = useState<Record<string, string>>({});
  const rows = mine.flatMap(c => c.items.filter(i => i.tm).map(it => ({ c, it, key: c.id + it.name })));
  const give = (from: string, name: string, toId: string) => update(d => {
    const a = d.chars.find(x => x.id === from && owns(x)), b = d.chars.find(x => x.id === toId), it = a?.items.find(x => x.name === name);
    if (!a || !b || !it) return;
    addItemTo(b.items, looseDef(it), 1, it.note);
    takeOne(a.items, name);
    addLog(`${nameOf(a)} gave ${name} to ${nameOf(b)}.`, 'item');
  });
  return (
    <>
      <p className="small muted" style={{ marginTop: 0 }}>Sell a TM at a base rate of 40%, or pass it to another Pokémon. TMs in team storage: take one into a bag first.</p>
      {rows.map(({ c, it, key }) => {
        const others = s.chars.filter(x => x.id !== c.id), dest = to[key] || others[0]?.id, pr = tmPrice(defOf(it)?.v || 0, traderPct(s));
        return (
          <div className="list-item small" key={key} style={{ flexWrap: 'wrap' }}>
            <span className="grow"><b>{it.name}</b> ×{it.qty} <RarChip r={defOf(it)?.r} /> <span className="muted">· {nameOf(c)}'s bag</span><span className="tm-description">{defOf(it)?.d}</span></span>
            <button className="btn sm" disabled={!pr} onClick={async () => { if (await ask(`Sell 1 ${it.name} for ${money(pr)}?`, 'Sell it')) sellTM(c.id, it.name, pr); }}>Sell for {money(pr)}</button>
            {others.length ? <>
              <select aria-label={`Give ${it.name} to`} style={{ width: 'auto' }} value={dest} onChange={e => setTo({ ...to, [key]: e.target.value })}>{others.map(x => <option key={x.id} value={x.id}>{nameOf(x)}{x.player ? ` (${x.player})` : ''}</option>)}</select>
              <button className="btn sm" onClick={() => give(c.id, it.name, dest!)}>Give</button>
            </> : null}
          </div>
        );
      })}
      {rows.length ? null : <p className="small muted">No TMs in {isDM() ? 'any bag' : 'your bags'} yet. Try the TM Gacha.</p>}
    </>
  );
}

/** Every Safe Zone is a street of stores. Each phone picks its own; the stock is shared and renews when the team arrives. */
function Stores({ n, k }: { n: WorldNode; k: number }) {
  const s = useGame(), dm = isDM(), guild = isGuild(n);
  const list: [string, string][] = [
    ...(guild ? [['quests', '📜 Quest board'], ['guild', '🏅 Guild store']] : [
      ['main', '🛒 General'], ['berry', '🍓 Berries'], ['med', '🧪 Potions'], ['seed', '🌱 Seeds and orbs'], ['gear', '🎒 Outfitter'],
      ['weapon', '⚔️ Weapons'], ['armor', '🛡️ Armor'], ['held', '💍 Held items'], ['evo', '💎 Evolution'], ['gacha', '🎰 TM Gacha'], ['trader', '💿 TM trader'],
    ]) as [string, string][],
  ];
  const [pick, setPick] = useState('');
  const cur = list.some(x => x[0] === pick) ? pick : list[0][0];
  const key = cur === 'main' ? n.id : `${n.id}/${cur}`, shop = s.world.shop[key];
  const stocked = !['quests', 'gacha', 'trader'].includes(cur);
  const stockFor = (c: string) => (c === 'main' ? rollHavenShop(k, n.t) : c === 'guild' ? rollGuildShop() : rollDmShop(c, k));
  const go = (c: string) => {
    setPick(c);
    const to = c === 'main' ? n.id : `${n.id}/${c}`;
    if (c !== 'main' && c !== 'quests' && !s.world.shop[to]) update(d => { d.world.shop[to] ||= { stock: ['gacha', 'trader'].includes(c) ? [] : stockFor(c) }; });
  };
  return (
    <>
      {guild && dm && <button className="btn" disabled={!!s.game.battle && !s.game.battle.result} onClick={() => update(() => {
        if (!isDM() || (G().game.battle && !G().game.battle?.result)) return;
        lootTeam().forEach(longRest);
        addLog('The team rested at the Guild.');
      })}>Rest the team at the Guild</button>}
      {guild && <Supplies />}
      <h3>{guild ? 'Guild hall' : 'Stores'}</h3>
      {guild ? <p className="small muted" style={{ marginTop: 0 }}>Take jobs, buy guild-only gear and ask the DM for a free team rest. Everyday shops and TMs are at the market.</p> : null}
      <label className="store-select">Choose a destination
        <select value={cur} onChange={e => go(e.target.value)}>
          {list.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      {cur === 'gacha' || cur === 'trader' ? <PriceControls key={key} side={cur === 'gacha' ? 'buy' : 'sell'} find={d => d.world.shop[key]} /> : null}
      {cur === 'quests' ? <QuestCard /> : cur === 'gacha' ? <TmGacha k={k} /> : cur === 'trader' ? <TmTrader /> : null}
      {stocked ? <>
        {cur === 'guild' ? <p className="small muted" style={{ marginTop: 0 }}>Guild-only gear. You won't find it in any market.</p> : null}
        {shop && shop.off == null && dm ? <Haggle key={'h' + key} id={key} k={k} /> : null}
        {shop && dm ? <ShopDm key={'d' + key} find={d => d.world.shop[key]} /> : null}
        {shop ? <ShopList key={'l' + key} find={d => d.world.shop[key]} />
          : <button className="btn" onClick={() => update(d => { d.world.shop[key] ||= { stock: stockFor(cur) }; })}>Walk in</button>}
      </> : null}
    </>
  );
}

function AreaPanel({ n, k }: { n: WorldNode; k: number }) {
  const s = useGame(), w = s.world, dm = isDM(), K = KIND[n.kind], lvl = layerLvl(k);
  const head = (
    <>
      <div className="row between">
        <div><div className="eyebrow" style={{ color: n.kind === 'haven' && n.t ? TCOL[n.t] : K.c }}>{K.n}{n.t ? ' · ' + T(n.t) : ''}</div><h2 style={{ margin: '2px 0 0' }}>{n.n}</h2></div>
        {n.t ? <TypeChip t={n.t} /> : null}
      </div>
      <p className="small">{n.d}</p>
    </>
  );
  // The DM rolls for what the team finds, or picks it (`force` is the d20 result that gives it).
  const exploreNow = (force?: number) => run(() => update(d => {
    const nn = nodeById(d.world.at);
    if (!nn || nn.kind !== 'wild') return;
    const e2 = exploreWild(d.world.layer, nn, force);
    if (force) e2.roll = 0;
    d.world.area[nn.id] = e2;
    addLog(`${nn.n}: ${e2.text}`);
  }));
  // A quest played out here: the AI writes the scene and picks what kind of trouble; without it, it's a plain battle.
  const [questBusy, setQuestBusy] = useState(false);
  const playQuest = (id: string) => {
    const q = w.quests.find(x => x.id === id);
    if (!q) return;
    const start = (plan: QuestPlan) => run(() => update(d => {
      const nn = nodeById(d.world.at);
      if (!nn || nn.id !== n.id) return;
      d.world.area[nn.id] = questEvent(d.world.layer, nn, q.id, plan);
      addLog(`${nn.n}, quest “${q.title}”: ${plan.scene}`, 'story');
    }));
    if (!aiReady()) { start({ kind: 'battle', scene: `The team follows the quest: ${q.title}.`, types: [] }); return; }
    setQuestBusy(true);
    questEncounter({ title: q.title, giver: q.giver, area: n.n, areaDescription: n.d, layer: LAYERS[k].n }).then(start).catch((e: Error) => toast(e.message, 'bad')).finally(() => setQuestBusy(false));
  };
  const areaEv = (fn: (ev: NonNullable<typeof w.area[string]>) => void) => run(() => update(d => { const ev = d.world.area[d.world.at]; if (ev && !ev.done) fn(ev); }));
  const ev = w.area[n.id];
  const evCard = ev ? (
        <div className="event">
          <div className="small muted">{ev.quest ? `📜 Quest: ${w.quests.find(q => q.id === ev.quest)?.title || ''}` : ev.roll ? `Exploration roll: d20 ${ev.roll}` : 'Dennis chose this.'}</div>
          <p style={{ margin: '4px 0 8px' }}><b>{ev.text}</b></p>
          {ev.kind === 'battle' ? <>
            <EnemyList list={ev.enemies} />
            {ev.done ? <p className="small">The area is clear.</p> : dm ? (
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn primary" onClick={() => run(() => { update(d => {
                  const e2 = d.world.area[d.world.at];
                  if (!e2 || e2.kind !== 'battle' || e2.done) return;
                  if (d.game.battle && !d.game.battle.result) { toast('Finish the current battle first.', 'bad'); return; }
                  const party = lootTeam(), r = rollSurprise(party, e2.enemies || []);
                  startBattle(party.map(x => x.id), e2.enemies || [], { world: d.world.at }, r.kind, r.text);
                }); setUi({ tab: 'battle' }); })}>Fight</button>
                <button className="btn ghost" onClick={() => areaEv(e2 => { e2.done = true; e2.text += ' The team slipped away.'; })}>Slip away</button>
              </div>
            ) : null}
          </> : null}
          {ev.kind === 'forage' ? <>
            <p className="small">{ev.done ? 'Added to the loot.' : ''}</p>
            {!ev.done && dm ? <button className="btn primary" onClick={() => areaEv(e2 => { e2.done = true; if (e2.item) addLoot([e2.item]); })}>Add to loot</button> : null}
          </> : null}
          {ev.kind === 'merchant' ? <>{dm ? <ShopDm find={d => d.world.area[n.id]} /> : null}<ShopList find={d => d.world.area[n.id]} /></> : null}
          {ev.kind === 'rescue' ? (ev.done ? <p className="small">The Pokémon is safe. It thanks the team.</p> : <>
            <p className="small">Reward: {ev.xp} XP each and {money(ev.poke)}.</p>
            {dm ? <button className="btn primary" onClick={() => areaEv(e2 => {
              e2.done = true;
              lootTeam().filter(x => x.hpCur > 0).forEach(x => { x.xp = (x.xp || 0) + (e2.xp || 0); });
              const each = payTeam(G(), e2.poke || 0);
              addLog(`The team helped a Pokémon in need: +${e2.xp} XP each and ${money(each)} for every player.`);
              processLevelUps();
            })}>Help it</button> : null}
          </>) : null}
          {ev.kind === 'treasure' ? (ev.done ? <p className="small">The chest is empty.</p> : dm ? (
            <button className="btn primary" onClick={() => { areaEv(e2 => { e2.done = true; addLoot(rollChest(layerLvl(G().world.layer), false)); }); toast('Chest opened. Hand out the loot in DM tools.'); }}>Open the chest</button>
          ) : null) : null}
          {ev.kind === 'scene' && dm ? <button className="btn sm" onClick={() => update(d => { delete d.world.area[n.id]; })}>End the scene</button> : null}
          {dm && ev.quest && w.quests.some(q => q.id === ev.quest && !q.done) ? <button className="btn sm" style={{ marginTop: 8 }} disabled={ev.kind === 'battle' && !ev.done} onClick={() => run(() => update(d => completeQuest(d, ev.quest!)))}>✅ Complete the quest and pay the reward</button> : null}
        </div>
      ) : null;
  const questPick = dm && w.quests.some(q => !q.done) ? (
        <div className="row" style={{ marginTop: 10, gap: 6, flexWrap: 'wrap' }}>
          <select aria-label="Play a quest here" style={{ width: 'auto', maxWidth: '100%' }} value="" disabled={questBusy || (!!ev && ev.kind === 'battle' && !ev.done)} onChange={e => playQuest(e.target.value)}>
            <option value="">📜 Play a quest here…</option>
            {w.quests.filter(q => !q.done).map(q => <option key={q.id} value={q.id}>{q.title}</option>)}
          </select>
          {questBusy ? <span className="small"><span className="spin" /> The AI is setting the scene…</span> : null}
        </div>
      ) : null;
  // In a town the DM stages the encounter: a description, what kind of trouble it is, and (if they like) who is in it.
  const [idea, setIdea] = useState(''), [tKind, setTKind] = useState(''), [tWho, setTWho] = useState(''), [tBusy, setTBusy] = useState(false);
  const stage = () => {
    const text = idea.trim(), pick = tKind || (aiReady() ? 'ai' : 'scene');
    const start = (plan: QuestPlan) => run(() => update(d => {
      const nn = nodeById(d.world.at);
      if (!nn || nn.id !== n.id) return;
      d.world.area[nn.id] = questEvent(d.world.layer, nn, undefined, plan, tWho);
      addLog(`${nn.n}: ${plan.scene}`, 'story');
      setIdea(''); setTWho('');
    }));
    if (pick !== 'ai') { start({ kind: pick as QuestPlan['kind'], scene: text, types: [] }); return; }
    setTBusy(true);
    townEncounter({ idea: text, town: n.n, townDescription: n.d, layer: LAYERS[k].n }).then(start).catch((e: Error) => toast(e.message, 'bad')).finally(() => setTBusy(false));
  };
  let body: React.ReactNode = null;
  if ((n.kind === 'wild' || n.kind === 'rift') && layerClosed(k)) {
    body = <div className="safe">Closed for good. The team cleared the Labyrinth below this layer, so its wild Pokémon and Rifts have moved on. Shops, rest and the Waystone still work.</div>;
  } else if (n.kind === 'haven') {
    body = <>
      <div className="safe">Safe Zone: no battles here. {dm ? '' : 'Dennis can give the team a free long rest.'}</div>
      {dm ? <div className="row" style={{ margin: '8px 0' }}><button className="btn" onClick={() => { update(() => { lootTeam().forEach(longRest); growFarm(); addLog(`The team rested at ${n.n}. HP, PP and assists are restored.`); }); toast('Long rest: everyone is fully healed.'); }}>Long rest here (free)</button></div> : null}
      <Stores n={n} k={k} />
    </>;
  } else if (n.kind === 'town') {
    const fighting = !!ev && ev.kind === 'battle' && !ev.done;
    body = <>
      <p className="small muted tip" style={{ marginTop: 0 }}>A town, not a Safe Zone. Anything can happen here: rogue crews, rebels, strangers with offers. {dm ? 'You set the scene.' : 'Dennis sets the scene.'}</p>
      {evCard}
      {dm ? (
        <div className="loot" style={{ marginTop: 10 }}>
          <label>What is going on in town?<textarea rows={2} value={idea} maxLength={300} placeholder="e.g. A rogue crew is shaking down the stall owners, and their leader spots the team" onChange={e => setIdea(e.target.value)} /></label>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 6 }}>
            <label style={{ flex: '1 1 150px' }}>It is<select value={tKind || (aiReady() ? 'ai' : 'scene')} onChange={e => setTKind(e.target.value)}>
              {aiReady() ? <option value="ai">🤖 Let the AI decide</option> : null}
              <option value="scene">Just a scene (talking)</option><option value="battle">A fight</option><option value="rescue">Someone needs help</option><option value="treasure">A hidden stash</option>
            </select></label>
            <label style={{ flex: '2 1 180px' }}>Who is in a fight (optional)<input value={tWho} maxLength={120} placeholder="e.g. Scraggy, Krokorok" onChange={e => setTWho(e.target.value)} /></label>
            <button className="btn primary" disabled={tBusy || fighting || idea.trim().length < 3} onClick={stage}>{tBusy ? <><span className="spin" /> Setting the scene…</> : 'Start it'}</button>
          </div>
          <p className="small muted" style={{ margin: '6px 0 0' }}>Name Pokémon to choose who fights; leave it empty and the app picks foes that fit this layer. For shops, use “Open a shop or merchant” above.</p>
        </div>
      ) : null}
      {questPick}
    </>;
  } else if (n.kind === 'wild') {
    body = <>
      <p className="small muted tip" style={{ marginTop: 0 }}>Wild Pokémon around level {lvl + 1}{LAYERS[k].types.length ? ', mostly ' + LAYERS[k].types.map(T).join('/') + ' types' : ''}. <b>High risk, high reward:</b> 1.5× XP and better loot, until the team clears the Labyrinth below this layer.</p>
      {evCard}
      {questPick}
      {dm ? (
        <div className="row" style={{ marginTop: 10 }}>
          <button className={`btn ${ev ? '' : 'primary'}`} disabled={!!ev && ev.kind === 'battle' && !ev.done}
            onClick={() => exploreNow()}>
            {ev ? 'Explore again' : 'Explore'}
          </button>
          <select aria-label="Choose what the team finds" style={{ width: 'auto' }} value="" disabled={!!ev && ev.kind === 'battle' && !ev.done} onChange={e => { if (+e.target.value) exploreNow(+e.target.value); }}>
            <option value="">…or choose what they find</option>
            <option value="1">Wild battle</option><option value="9">Something to forage</option><option value="13">Wandering merchant</option>
            <option value="15">A Pokémon in need</option><option value="17">Team Razorwind</option><option value="19">Treasure chest</option>
          </select>
        </div>
      ) : null}
    </>;
  } else if (n.kind === 'rift') {
    const cleared = w.rifts[n.id], rl = Math.min(20, lvl + 3);
    body = cleared ? <div className="safe">Sealed. This Rift reopens the next time the team arrives in this layer.</div> : <>
      <div className="danger"><b>⚠ Red Rift</b>
        <ul className="small">
          <li><b>High risk:</b> 3 floors of level {rl} Pokémon, many of them Shadows, and a Rift Lord at the end.</li>
          <li><b>No escape:</b> the entrance seals. Escape Ropes and Orbs don't work until the Rift Lord falls.</li>
          <li><b>High reward:</b> better item rarity, double money, 1.5× XP, and a Rift treasure when it's sealed.</li>
        </ul>
      </div>
      {dm ? <button className="btn danger-btn" onClick={() => { update(d => { if (d.world.rifts[n.id]) return; prepRun({ kind: 'rift', node: n.id, layer: d.world.layer, name: `${n.n} (Red Rift)`, start: 1, floors: 3, lvl: rl, types: LAYERS[d.world.layer].types }); }); setUi({ tab: 'dungeon' }); }}>Enter the Rift</button> : null}
    </>;
  } else if (n.kind === 'stairs') {
    const a = 5 * k + 1, b = 5 * k + 5, gate = LAYERS[k + 1]?.gate;
    body = <>
      <p className="small" style={{ marginTop: 0 }}>Floors <b>{a}–{b}</b>. Wild Pokémon around level {labLvl(a)} to {labLvl(b)}. {gate ? <>The Gatekeeper, a <b>Shadow {gate}</b>, waits on floor {b}. </> : null}Beyond it lies <b>{LAYERS[k + 1].n}</b>.</p>
      {dm ? <button className="btn primary" onClick={() => { update(() => prepRun({ kind: 'labyrinth', layer: k, to: k + 1, name: 'The Labyrinth', start: a, floors: b, lvl: labLvl(a), types: LAYERS[k + 1].types, gatekeeper: LAYERS[k + 1].gate })); setUi({ tab: 'dungeon' }); }}>Begin the descent</button> : null}
    </>;
  } else if (n.kind === 'waystone') {
    body = <>
      <h3>Teleport to</h3>
      {w.unlocked.slice().sort((a, b) => a - b).map(L => (
        <div className="list-item" key={L}>
          <span className="dot" style={{ background: LAYERS[L].pal.glow }} />
          <span className="grow"><b>{LAYERS[L].n}</b> <span className="small muted">{L ? 'Layer ' + L : 'Surface'}</span></span>
          {L === k ? <span className="tag good">Here</span> : dm ? <button className="btn sm" onClick={() => update(d => {
            if (d.dungeon.state !== 'idle') { toast('Finish or leave the current run first.', 'bad'); return; }
            arriveLayer(L, `The team touched the Waystone and teleported to ${LAYERS[L].n}.`);
          })}>Teleport</button> : null}
        </div>
      ))}
      <p className="small muted">Reach a new layer to add its Waystone.</p>
    </>;
  }
  return <section className="card area">{head}{body}</section>;
}

const BOND = ['Enemies', 'Tense', 'Neutral', 'Friendly', 'Close friends'];

/** The built-in story cast plus the characters the DM added in the app. */
const allCast = (w: World): CastMember[] => [...CAST, ...(w.people || [])];
const castTypes = (c: CastMember) => { if (c.types?.length) return c.types; try { return getPokemonAny(c.species).types; } catch { return []; } };
const whereOf = (c: CastMember) => (c.team ? TEAMS[c.team].n : c.layer == null ? 'Roams every layer' : LAYERS[c.layer]?.n || '');

function CastRow({ c, k }: { c: CastMember; k: number }) {
  const s = useGame(), dm = isDM(), met = s.world.met[c.id], bond = bondOf(s.world.bond, c.id);
  const types = castTypes(c), note = s.world.notes?.[c.id] || '', when = s.world.metAt?.[c.id];
  const face = { id: c.id, species: c.species.toLowerCase(), types } as unknown as Fighter;
  const custom = c.id.startsWith('p:');
  const setBond = (v: number) => update(d => { d.world.bond[c.id] = Math.max(-2, Math.min(2, v)); });
  const price = healPrice(k, bond);
  const heal = () => run(() => update(d => {
    if (!isDM() || price == null) return;
    if (!chargeTeam(d, price)) { toast(`The team needs ${money(price)} between them for a field heal.`, 'bad'); return; }
    lootTeam().forEach(longRest);
    addLog(`The Rescue Corps healed the team${price ? ` for ${money(price)}` : ' for free'}. HP, PP and assists are restored.`);
  }));
  return (
    <div className="list-item" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <Avatar c={face} size={40} />
      <span className="grow" style={{ minWidth: 200 }}>
        <b>{c.name}</b> <span className="small muted">{c.species}{c.level ? ' · Lv ' + c.level : ''} · {c.role}</span>
        <div className="row" style={{ gap: 4, margin: '2px 0' }}><Types x={face} /></div>
        <div className="small">{c.desc}</div>
        {dm && c.secret ? <div className="small" style={{ marginTop: 4 }}><b>DM only:</b> {c.secret}</div> : null}
        {met && <Memory id={c.id} name={c.name}/>}
        {met ? <div className="small" style={{ marginTop: 4 }}>Gets along: <b>{BOND[bond + 2]}</b>{when ? <span className="muted"> · met {new Date(when).toLocaleDateString()}</span> : null}</div> : null}
        {dm ? (
          <textarea key={c.id + note} rows={2} defaultValue={note} style={{ marginTop: 6 }} placeholder="What happened when the team met them? What did they talk about? (players can read this)" aria-label={`Notes about meeting ${c.name}`}
            onBlur={e => { const v = e.target.value.trim(); if (v !== note) update(d => { (d.world.notes ||= {})[c.id] = v; }); }} />
        ) : note ? <div className="small" style={{ marginTop: 4 }}><b>What happened:</b> {note}</div> : null}
      </span>
      {dm ? <span className="row" style={{ gap: 4 }}>
        {met ? <>
          <button className="btn sm" aria-label={`Worse with ${c.name}`} disabled={bond <= -2} onClick={() => setBond(bond - 1)}>−</button>
          <button className="btn sm" aria-label={`Better with ${c.name}`} disabled={bond >= 2} onClick={() => setBond(bond + 1)}>+</button>
        </> : null}
        <button className={`btn sm ${met ? 'primary' : ''}`} aria-pressed={!!met}
          onClick={() => update(d => { d.world.met[c.id] = !d.world.met[c.id]; if (d.world.met[c.id]) { (d.world.metAt ||= {})[c.id] = Date.now(); addLog(`The team met ${c.name}.`, 'story'); } })}>{met ? 'Met' : 'Mark met'}</button>
        {custom ? <button className="btn sm ghost danger" aria-label={`Delete ${c.name}`} onClick={() => run(async () => { if (await ask(`Delete ${c.name} from the characters?`, 'Delete')) update(d => { d.world.people = (d.world.people || []).filter(p => p.id !== c.id); delete d.world.met[c.id]; }); })}>✕</button> : null}
        {c.id === 'mabel' && met ? <button className="btn sm" disabled={price == null} onClick={heal}>
          {price == null ? 'Refuses to heal' : `Field heal (${price ? money(price) : 'free'})`}</button> : null}
      </span> : null}
    </div>
  );
}

/** Story characters for this layer, plus anyone roaming. Players see only the ones the DM marked as met; secrets are DM-only. */
function CastCard({ k }: { k: number }) {
  const s = useGame(), dm = isDM();
  const list = allCast(s.world).filter(c => !c.team && (c.layer == null || c.layer === k) && (dm || s.world.met[c.id]));
  if (!list.length && !dm) return null;
  return (
    <section className="card">
      <h2>Characters in {LAYERS[k].n}</h2>
      <p className="small muted tip" style={{ marginTop: 0 }}>{dm ? 'Mark who the team has met, then use − and + as the players get along with them. Players never see the DM notes.' : 'Pokémon the team has met here, and how you get along.'}</p>
      {list.map(c => <CastRow key={c.id} c={c} k={k} />)}
      {dm ? <AddPerson k={k} /> : null}
    </section>
  );
}

/** The DM adds a character the team ran into: name, Pokémon, and what the players should remember. */
function AddPerson({ k }: { k: number }) {
  const blank = { name: '', species: '', type: '', role: '', desc: '', secret: '', roams: false, met: true };
  const [f, setF] = useState(blank);
  const set = (p: Partial<typeof blank>) => setF({ ...f, ...p });
  const add = () => run(() => {
    if (!f.name.trim() || !f.species.trim()) return toast('Give the character a name and a Pokémon.', 'bad');
    let known = true;
    try { getPokemonAny(f.species); } catch { known = false; }
    if (!known && !f.type) return toast(`"${f.species}" isn't in the Pokédex. Pick its type so players can see it.`, 'bad');
    update(d => {
      const id = 'p:' + uid();
      (d.world.people ||= []).push({ id, name: f.name.trim(), species: f.species.trim(), role: f.role.trim() || 'Someone the team met', desc: f.desc.trim(),
        ...(f.secret.trim() ? { secret: f.secret.trim() } : {}), ...(f.roams ? {} : { layer: k }), ...(f.type ? { types: [f.type] } : {}) });
      if (f.met) { d.world.met[id] = true; (d.world.metAt ||= {})[id] = Date.now(); addLog(`The team met ${f.name.trim()}.`, 'story'); }
    });
    setF(blank);
    toast(`${f.name.trim()} was added.`);
  });
  return (
    <details style={{ marginTop: 10 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 700 }}>➕ Add a character</summary>
      <div className="grid2 stack" style={{ marginTop: 8 }}>
        <label>Name<input value={f.name} maxLength={40} onChange={e => set({ name: e.target.value })} placeholder="e.g. Old Finn" /></label>
        <label>Pokémon<input list="speciesList" autoComplete="off" value={f.species} maxLength={30} onChange={e => set({ species: e.target.value })} placeholder="e.g. Slowking" /></label>
        <label>Type (only for a Pokémon that isn't in the Pokédex)
          <select value={f.type} onChange={e => set({ type: e.target.value })}><option value="">Use the Pokémon's own type</option>{TYPES.map(t => <option key={t} value={t}>{T(t)}</option>)}</select>
        </label>
        <label>Who they are<input value={f.role} maxLength={60} onChange={e => set({ role: e.target.value })} placeholder="e.g. Ferry keeper" /></label>
      </div>
      <label style={{ marginTop: 8 }}>What players should know<textarea rows={2} value={f.desc} maxLength={300} onChange={e => set({ desc: e.target.value })} /></label>
      <label style={{ marginTop: 8 }}>DM-only secret (optional)<textarea rows={2} value={f.secret} maxLength={300} onChange={e => set({ secret: e.target.value })} /></label>
      <div className="row" style={{ marginTop: 8, gap: 14 }}>
        <label className="row" style={{ flexDirection: 'row', gap: 6 }}><input type="checkbox" checked={f.met} onChange={e => set({ met: e.target.checked })} /> The team has met them</label>
        <label className="row" style={{ flexDirection: 'row', gap: 6 }}><input type="checkbox" checked={f.roams} onChange={e => set({ roams: e.target.checked })} /> Roams every layer (otherwise: {LAYERS[k].n})</label>
        <button className="btn primary" onClick={add}>Add character</button>
      </div>
    </details>
  );
}

/** Everyone the team has met, on any layer, newest first: who they are, their type, and what happened. For players to check back. */
function Glossary() {
  const s = useGame(), w = s.world;
  const met = allCast(w).filter(c => w.met[c.id]).sort((a, b) => (w.metAt?.[b.id] || 0) - (w.metAt?.[a.id] || 0));
  return (
    <details className="card">
      <summary>📖 Glossary: everyone the team has met ({met.length})</summary>
      {met.length ? met.map(c => {
        const face = { id: c.id, species: c.species.toLowerCase(), types: castTypes(c) } as unknown as Fighter, when = w.metAt?.[c.id];
        return (
          <div className="list-item" key={c.id} style={{ alignItems: 'flex-start' }}>
            <Avatar c={face} size={36} />
            <span className="grow">
              <b>{c.name}</b> <span className="small muted">{c.species} · {c.role}</span>
              <div className="row" style={{ gap: 4, margin: '2px 0' }}><Types x={face} /><span className="small muted">{whereOf(c)}{when ? ` · met ${new Date(when).toLocaleDateString()}` : ''}</span></div>
              <div className="small">{c.desc}</div>
              {w.notes?.[c.id] ? <div className="small" style={{ marginTop: 4 }}><b>What happened:</b> {w.notes[c.id]}</div> : null}
            </span>
          </div>
        );
      }) : <p className="small muted">Nobody yet. Characters show up here once the team meets them.</p>}
    </details>
  );
}

/** The two teams that follow the players everywhere: rivals and medics. */
function TeamsCard({ k }: { k: number }) {
  const s = useGame(), dm = isDM();
  return (
    <section className="card">
      <h2>Teams</h2>
      <p className="small muted tip" style={{ marginTop: 0 }}>Two teams from the same graduating class. Everyone knows each other, and how they treat the players depends on how the players treat them.</p>
      {Object.entries(TEAMS).map(([t, v]) => {
        const members = CAST.filter(c => c.team === t), seen = members.filter(c => dm || s.world.met[c.id]);
        return (
          <div key={t}>
            <h3 style={{ marginBottom: 2 }}>{v.n}</h3>
            <p className="small muted tip" style={{ marginTop: 0 }}>{v.d}</p>
            {dm && t === 'rivals' ? <button className="btn primary" style={{ marginBottom: 8 }} onClick={() => run(() => { update(() => { if (G().game.battle && !G().game.battle!.result) throw new Error('Finish the current battle first.'); startRivalSpar(); }); setUi({ tab: 'battle' }); })}>⚔️ Start the graduation spar</button> : null}
            {seen.length ? seen.map(c => <CastRow key={c.id} c={c} k={k} />) : <p className="small muted">The team has not met them yet.</p>}
          </div>
        );
      })}
    </section>
  );
}

/** Quests from the village guildmasters. The DM posts and completes them; everyone can see them. */
function QuestCard() {
  const s = useGame(), dm = isDM(), w = s.world;
  const [f, setF] = useState({ title: '', giver: '', xp: '30', poke: '100', item: '', qty: '1' });
  const open = w.quests.filter(q => !q.done), done = w.quests.length - open.length;
  const graduate = () => update(d => {
    if (d.world.graduated) return;
    d.world.graduated = true;
    addItemTo(d.storage.items, ITEM_BY_ID.escaperope, 2);
    STARTER_QUESTS.forEach(q => d.world.quests.push({ id: uid(), ...q }));
    addLog('Graduation day! The team received 2 Escape Ropes, and Guildmaster Orrin posted their first quests.');
  });
  const add = () => update(d => {
    if (!f.title.trim()) return;
    if (f.item.trim() && !defByName(f.item)) { toast(`There's no item called "${f.item}". Pick one from the list.`, 'bad'); return; }
    const reward = f.item.trim() ? { item: defByName(f.item)!.n, qty: Math.max(1, Math.min(99, Number(f.qty) || 1)) } : {};
    d.world.quests.push({ id: uid(), title: f.title.trim(), giver: f.giver.trim(), xp: Math.max(0, Number(f.xp) || 0), poke: Math.max(0, Number(f.poke) || 0), ...reward });
    setF({ ...f, title: '', item: '', qty: '1' });
  });
  const complete = (id: string) => run(() => update(d => completeQuest(d, id)));
  if (!dm && !w.quests.length) return null;
  return (
    <section className="card">
      <h2>Quests</h2>
      <p className="small muted tip" style={{ marginTop: 0 }}>Jobs from the village guildmasters. XP goes to every Pokémon still standing; money is split between the players, and item rewards go to team storage.</p>
      {dm && !w.graduated ? <button className="btn primary" style={{ marginBottom: 8 }} onClick={graduate}>Graduation day: give 2 Escape Ropes and post Orrin&apos;s first quests</button> : null}
      {open.map(q => (
        <div className="list-item" key={q.id}>
          <span className="grow"><b>{q.title}</b><div className="small muted">{q.giver ? q.giver + ' · ' : ''}{q.xp} XP each · {money(q.poke)}{q.item ? ` · 🎁 ${q.item}${(q.qty || 1) > 1 ? ' ×' + q.qty : ''}` : ''}</div></span>
          {dm ? <>
            <button className="btn sm primary" onClick={() => complete(q.id)}>Complete</button>
            <button className="btn sm ghost" aria-label={`Remove ${q.title}`} onClick={() => update(d => { d.world.quests = d.world.quests.filter(x => x.id !== q.id); })}>✕</button>
          </> : null}
        </div>
      ))}
      {!open.length ? <p className="small muted">No open quests.</p> : null}
      {done ? <p className="small muted">{done} quest{done > 1 ? 's' : ''} completed.</p> : null}
      {dm ? (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          <input placeholder="New quest" aria-label="Quest" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} style={{ flex: '2 1 200px' }} />
          <input placeholder="Given by" aria-label="Given by" list="quest-givers" value={f.giver} onChange={e => setF({ ...f, giver: e.target.value })} style={{ flex: '1 1 120px' }} />
          <datalist id="quest-givers">{CAST.map(c => <option key={c.id} value={c.name} />)}</datalist>
          <label className="small">XP <input type="number" min={0} value={f.xp} onChange={e => setF({ ...f, xp: e.target.value })} style={{ width: 64 }} /></label>
          <label className="small">₽ <input type="number" min={0} value={f.poke} onChange={e => setF({ ...f, poke: e.target.value })} style={{ width: 76 }} /></label>
          <input placeholder="Item reward (optional)" aria-label="Item reward" list="itemList" value={f.item} onChange={e => setF({ ...f, item: e.target.value })} style={{ flex: '1 1 150px' }} />
          {f.item ? <label className="small">× <input type="number" min={1} max={99} aria-label="Item quantity" value={f.qty} onChange={e => setF({ ...f, qty: e.target.value })} style={{ width: 52 }} /></label> : null}
          <button className="btn sm" disabled={!f.title.trim()} onClick={add}>Post quest</button>
        </div>
      ) : null}
    </section>
  );
}

import {Bounties} from '../components/Bounties';
import {Memory,Journal,Supplies} from '../components/Journal';
export default function WorldView() {
  const s = useGame(), w = s.world, k = w.layer, L = LAYERS[k] || LAYERS[0], nodes = layerNodes(k), dm = isDM();
  const [sel, setSel] = useState('');
  const here = nodes.find(n => n.id === w.at) || nodes[0];
  const votes: Record<string, string[]> = {};
  Object.entries(w.votes || {}).forEach(([p, id]) => { (votes[id] ||= []).push(p); });
  const myVote = me() && w.votes[me()!.name];
  const dg = s.dungeon;
  const onSel = (id: string) => setSel(id);
  const selected = nodes.find(n => n.id === sel) || here;
  const travel = (id: string) => {
    setSel('');
    update(d => {
      if (d.dungeon.state !== 'idle') { toast('Finish or leave the current run first.', 'bad'); return; }
      if (d.game.battle && !d.game.battle.result) { toast('Finish the battle first.', 'bad'); return; }
      const n = nodeById(id);
      if (!n) return;
      d.world.at = n.id; d.world.votes = {};
      if (n.kind === 'haven') { Object.keys(d.world.shop).forEach(x => { if (x.startsWith(n.id + '/')) delete d.world.shop[x]; }); if (isGuild(n)) d.world.shop[n.id + '/guild'] = { stock: rollGuildShop() }; else d.world.shop[n.id] = { stock: rollHavenShop(d.world.layer, n.t) }; }
      if (n.kind === 'wild' || n.kind === 'town') delete d.world.area[n.id];
      addLog(`The team traveled to ${n.n}.`);
    });
  };
  const vote = (id: string) => update(d => { const nm = me()!.name; if (d.world.votes[nm] === id) delete d.world.votes[nm]; else d.world.votes[nm] = id; });

  const [view, setView] = useState<'map' | 'quests' | 'people' | 'journal'>('map');
  const openQuests = w.quests.filter(q => !q.done).length;
  const places = (
    <section className="card">
      <h2>Places in {L.n}</h2>
      <p className="small muted tip" style={{ marginTop: 0 }}>{dm ? 'Players vote on where to go. You make the final call.' : 'Vote on where the team goes next. Dennis makes the final call.'}</p>
      {nodes.map(n => {
        const K = KIND[n.kind], v = votes[n.id] || [], isHere = n.id === here.id;
        return (
          <div className={`list-item place ${n.id === sel ? 'sel' : ''}`} key={n.id}>
            <span className="pglyph" style={{ color: n.kind === 'haven' && n.t ? TCOL[n.t] : K.c }}>{K.g}</span>
            <span className="grow"><b>{n.n}</b> <span className="small muted">{K.n}{n.t ? ' · ' + T(n.t) : ''}{n.kind === 'rift' && w.rifts[n.id] ? ' · sealed' : ''}</span>
              {v.length ? <div className="small">Votes: {v.join(', ')}</div> : null}</span>
            {isHere ? <span className="tag good">Team is here</span>
              : dm ? <button className={`btn sm ${v.length ? 'primary' : ''}`} onClick={() => travel(n.id)}>Travel{v.length ? ` (${v.length})` : ''}</button>
              : <button className={`btn sm ${myVote === n.id ? 'primary' : ''}`} aria-pressed={myVote === n.id} onClick={() => vote(n.id)}>{myVote === n.id ? 'Voted' : 'Vote'}</button>}
          </div>
        );
      })}
    </section>
  );
  const tabs = (
    <div className="row subtabs" role="tablist" aria-label="World sections">
      {([['map', '🗺️ Map'], ['quests', `📜 Quests${openQuests ? ` (${openQuests})` : ''}`], ['people', '🧑‍🤝‍🧑 Characters'], ['journal','Journal']] as const).map(([key, label]) => (
        <button key={key} role="tab" aria-selected={view === key} className={`btn sm ${view === key ? 'primary' : ''}`} onClick={() => setView(key)}>{label}</button>
      ))}
    </div>
  );
  if (view === 'journal') return <>{tabs}<Journal/></>;
  if (view === 'quests') return <>{tabs}<Bounties/><QuestCard /></>;
  // Meeting someone? Each player sees how their own Pokémon acts; the DM sees everyone's, to reward it.
  if (view === 'people') return <>{tabs}{G().chars.filter(c => dm || owns(c)).map(c => <InCharacter key={c.id} c={c} />)}<Glossary /><TeamsCard k={k} /><CastCard k={k} /></>;
  return (
    <>
      {tabs}
      <EncounterBuilder/>
      {dm && <Rulings/>}
      {dg.state !== 'idle' ? (
        <section className="card callout row between">
          <span>{dg.state === 'prep' ? 'Getting ready for' : 'The team is in'} <b>{dg.name}</b>{dg.state === 'in' ? `, floor ${dg.floor}` : ''}.</span>
          {dm ? <button className="btn sm primary" onClick={() => setUi({ tab: 'dungeon' })}>Open</button> : null}
        </section>
      ) : null}
      <div className="depth" aria-label="Labyrinth depth">
        <div className="depth-bar">{LAYERS.slice(1).map((Lx, i) => (
          <span key={i} className={`seg ${w.unlocked.includes(i + 1) ? 'open' : ''} ${w.layer === i + 1 ? 'cur' : ''}`} style={{ '--c': Lx.pal.glow } as React.CSSProperties}
            title={`Layer ${i + 1}: ${Lx.n}, after floor ${5 * (i + 1)}`}>{i + 1}</span>
        ))}</div>
        <div className="small muted">Deepest floor reached: <b>{w.deepest || 0}</b> of {LAB_FLOORS}{w.unlocked.length > 1 ? ` · Waystones: ${w.unlocked.length}` : ''}</div>
      </div>
      <section className="card worldcard" style={{ '--lg': L.pal.glow } as React.CSSProperties}>
        <div className="eyebrow" style={{ color: 'var(--lg)' }}>{k ? `Layer ${k} · below floor ${5 * k}` : 'The Surface'}</div>
        <h2 className="wtitle">{L.n}</h2>
        <p className="small wintro">{L.intro}</p>
        <div className="wmapwrap"><WorldMap k={k} nodes={nodes} sel={selected.id} onSel={onSel} /></div>
        <label className="map-picker">Destination
          <select value={selected.id} onChange={e => onSel(e.target.value)}>
            {nodes.map((n, index) => <option key={n.id} value={n.id}>{index + 1}. {n.n}{n.id === here.id ? ' (here)' : ''}</option>)}
          </select>
        </label>
        <div className="map-focus" key={selected.id}>
          <div><small>{look(selected).sub}{w.rifts[selected.id] ? ' · Sealed' : ''}</small>
            <h2>{selected.n}</h2>{selected.d}</div>
          {selected.id === here.id ? <b>Team is here</b> : dm
            ? <button className="btn primary" onClick={() => travel(selected.id)}>Travel</button>
            : <button className="btn" aria-pressed={myVote === selected.id} onClick={() => vote(selected.id)}>{myVote === selected.id ? 'Remove vote' : 'Vote'}</button>}
        </div>
      </section>
      <DmShop />
      <div className="dgrid wgrid">
        {dm ? <><AreaPanel n={here} k={k} />{places}</> : <>{places}<AreaPanel n={here} k={k} /></>}
      </div>
    </>
  );
}
