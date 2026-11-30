import { useState } from 'react';
import { Catalog } from '../components/Catalog';
import { Avatar, RarChip, run } from '../components/common';
import { ITEMS } from '../game/data';
import { addItemTo, defOf, looseDef, nameOf } from '../game/rules';
import { addLog, canEdit, isDM, me, players, toast, update, useGame } from '../game/store';
import { addWallet, walletOf } from '../components/Shop';
import { money } from '../lib/util';
import { PLOTS, RESTS_TO_GROW, WATER_TOOL, farmUnlocked, harvest, hasTool, plant } from '../game/farm';

/** Each player's own money (spent in shops on their own Pokémon), and the team bank that loot and quest money go into. */
function Wallets() {
  const s = useGame(), dm = isDM(), who = me(), ps = players();
  if (!ps.length) return null;
  const share = () => update(d => {
    const each = Math.floor((d.storage.poke || 0) / ps.length);
    if (!each) return toast('Not enough in the team bank to share.', 'bad');
    ps.forEach(u => addWallet(d, u.name, each));
    d.storage.poke -= each * ps.length;
    addLog(`The team bank was shared out: ${money(each)} each.`, 'item');
  });
  return (
    <section className="card">
      <div className="row between"><h2 style={{ margin: 0 }}>💰 Money</h2>{dm ? <button className="btn sm" onClick={share}>Share the team bank evenly</button> : null}</div>
      <p className="small muted tip" style={{ margin: '4px 0 8px' }}>Everyone has their own money for shops; what they buy goes into their own Pokémon's bag. Loot and quest money goes to the team bank until Dennis shares it out.</p>
      {ps.map(u => (
        <div className="list-item" key={u.name}>
          <span className="grow">{u.name}{who?.name.toLowerCase() === u.name.toLowerCase() ? ' (you)' : ''}</span>
          <b className="mono">{money(walletOf(s, u.name))}</b>
        </div>
      ))}
    </section>
  );
}

/** The team farm. Locked until the team owns a Garden Hoe; then berries from storage grow over long rests. */
function Farm() {
  const s = useGame(), open = farmUnlocked(), plots = s.world.farm?.plots || [];
  const seeds = s.storage.items.filter(i => defOf(i)?.cat === 'berry');
  const [pick, setPick] = useState('');
  const choice = seeds.find(i => i.name === pick)?.name || seeds[0]?.name || '';
  if (!open) return (
    <section className="card">
      <div className="row between"><h2 style={{ margin: 0 }}>🌱 Farm</h2><span className="tag">🔒 Locked</span></div>
      <p className="small" style={{ margin: '6px 0 0' }}>Get a <b>Garden Hoe</b> to start farming: shops sell them, and they turn up as loot. Keep it in team storage or a bag.</p>
    </section>
  );
  return (
    <section className="card">
      <div className="row between"><h2 style={{ margin: 0 }}>🌱 Farm</h2><span className="small muted">{plots.length} of {PLOTS} plots{hasTool(WATER_TOOL) ? ' · 💧 +1 per harvest' : ''}</span></div>
      <p className="small muted tip" style={{ margin: '4px 0 8px' }}>Plant a berry from team storage. It's ripe after {RESTS_TO_GROW} long rests, and gives 2 or 3 back.</p>
      {plots.map(p => {
        const ripe = p.grown >= RESTS_TO_GROW;
        return (
          <div className="list-item" key={p.id}>
            <span className="grow"><b>{p.name}</b> <span className="small muted">{ripe ? 'Ripe!' : `Growing: ${p.grown} of ${RESTS_TO_GROW} long rests`}</span></span>
            {ripe ? <button className="btn sm primary" onClick={() => run(() => update(() => { const n = harvest(p.id); toast(`Harvested ${n} ${p.name}${n > 1 ? 's' : ''}. They're in team storage.`); }))}>Harvest</button> : <span aria-hidden="true">🌱</span>}
          </div>
        );
      })}
      {plots.length < PLOTS ? (seeds.length ? (
        <div className="row" style={{ marginTop: 8 }}>
          <select aria-label="Berry to plant" value={choice} onChange={e => setPick(e.target.value)} style={{ flex: 1 }}>
            {seeds.map(i => <option key={i.name} value={i.name}>{i.name} ×{i.qty}</option>)}
          </select>
          <button className="btn" onClick={() => run(() => update(() => plant(choice)))}>Plant</button>
        </div>
      ) : <p className="small muted" style={{ margin: '8px 0 0' }}>No berries in team storage to plant.</p>) : null}
    </section>
  );
}

export default function Storage() {
  const s = useGame(), dm = isDM(), st = s.storage;
  const mine = s.chars.filter(canEdit);
  const [toId, setToId] = useState('');
  const target = mine.find(c => c.id === toId) || mine[0];
  const bags = mine.filter(c => c.items.length);

  const take = (i: number) => update(d => {
    const to = d.chars.find(x => x.id === target?.id), it = d.storage.items[i];
    if (!to || !canEdit(to)) return toast('Pick one of your Pokémon to receive it.', 'bad');
    if (!it) return;
    addItemTo(to.items, looseDef(it), 1, it.note);
    it.qty -= 1;
    if (it.qty <= 0) d.storage.items.splice(i, 1);
    addLog(`${nameOf(to)} took 1 ${it.name} from storage.`);
  });
  const sell = (i: number) => update(d => {
    const it = d.storage.items[i], pr = Math.floor((defOf(it)?.v || 0) / 2);
    if (!it || !pr) return toast("Kecleon won't buy that.", 'bad');
    it.qty -= 1;
    if (it.qty <= 0) d.storage.items.splice(i, 1);
    d.storage.poke = (d.storage.poke || 0) + pr;
    addLog(`${me()?.name} sold 1 ${it.name} for ${money(pr)}.`);
  });
  const dropOne = (i: number) => update(d => { const it = d.storage.items[i]; if (!it) return; it.qty -= 1; if (it.qty <= 0) d.storage.items.splice(i, 1); });
  const store = (cid: string, i: number) => run(() => update(d => {
    const owner = d.chars.find(x => x.id === cid);
    if (!owner || !canEdit(owner)) return toast('You can only store items from your own bag.', 'bad');
    const it = owner.items[i];
    if (!it) return;
    addItemTo(d.storage.items, looseDef(it), 1, it.note);
    it.qty -= 1;
    if (it.qty <= 0) owner.items.splice(i, 1);
    addLog(`${nameOf(owner)} stored 1 ${it.name}.`);
  }));

  return (
    <>
      <section className="card">
        <div className="row between"><h2 style={{ margin: 0 }}>Team storage</h2><span className="mono" style={{ fontWeight: 700 }}>{money(st.poke)}</span></div>
        <p className="small muted tip" style={{ margin: '4px 0 10px' }}>Shared by the whole team. Take items into a bag before a dungeon.</p>
        {mine.length ? (
          <label style={{ marginBottom: 8 }}>Take items into
            <select value={target?.id} onChange={e => setToId(e.target.value)}>
              {mine.map(c => <option key={c.id} value={c.id}>{nameOf(c)}'s bag</option>)}
            </select>
          </label>
        ) : null}
        {st.items.length ? st.items.map((it, i) => {
          const d0 = defOf(it);
          return (
            <div className="list-item" key={it.name}>
              <div className="grow"><b>{it.name}</b> {d0 ? <RarChip r={d0.r} /> : null} <span className="mono small">×{it.qty}</span>
                <div className="small muted">{it.note || d0?.d || ''}</div></div>
              {mine.length ? <button className="btn sm primary" onClick={() => take(i)}>Take 1</button> : null}
              {dm && d0?.v ? <button className="btn sm" onClick={() => sell(i)}>Sell {money(Math.floor(d0.v / 2))}</button> : null}
              {dm ? <button className="btn sm ghost" onClick={() => dropOne(i)} aria-label="Remove one">−</button> : null}
            </div>
          );
        }) : <p className="small muted">Storage is empty.</p>}
      </section>
      <Wallets />
      <Farm />
      {bags.length ? (
        <section className="card"><h2>Put items back</h2>
          {bags.map(c => c.items.map((it, i) => (
            <div className="list-item" key={c.id + it.name}>
              <Avatar c={c} size={28} />
              <span className="grow">{it.name} <span className="mono small">×{it.qty}</span> <span className="small muted">· {nameOf(c)}</span></span>
              <button className="btn sm" onClick={() => store(c.id, i)}>Store 1</button>
            </div>
          )))}
        </section>
      ) : null}
      <details className="card"><summary>Item guide ({ITEMS.length})</summary><Catalog /></details>
    </>
  );
}
