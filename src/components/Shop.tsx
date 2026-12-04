import { useState } from 'react';
import { setShopOff } from '../game/explore';
import { addItemTo, addWallet, chargeTeam, defByName, defOf, earn, lineDef, lootLine, nameOf, takeOne, teamMoney, walletOf } from '../game/rules';
import { addLog, me, owns, toast, update, useGame } from '../game/store';
import type { ItemAsk, ShopBox, Shared } from '../game/types';
import { clampN, money, roll, uid } from '../lib/util';
import { RarChip, run } from './common';

/** Finds one shop (its stock, discount and item requests) inside the shared state. */
export type FindShop = (s: Shared) => Partial<ShopBox> | null | undefined;

const key = (n?: string) => (n || '').toLowerCase();
export { addWallet, walletOf };

/** A player pays from their own money, and the item goes into the bag of their Pokémon `to`.
    The DM buys for the team: every player chips in evenly, and the item goes to team storage. */
export function buy(find: FindShop, i: number, to?: string) {
  update(s => {
    const st = find(s)?.stock?.[i], who = me();
    if (!st || st.sold || !who) return;
    const price = st.price || 0, own = who.role !== 'dm', c = own ? s.chars.find(x => x.id === to && owns(x)) : null;
    if (own && !c) { toast('Pick one of your Pokémon to carry it.', 'bad'); return; }
    const have = own ? walletOf(s, who.name) : teamMoney(s);
    if (have < price) { toast(`Not enough money. You need ${money(price)}.`, 'bad'); return; }
    if (own) addWallet(s, who.name, -price); else chargeTeam(s, price);
    st.sold = true;
    addItemTo(c ? c.items : s.storage.items, lineDef(st), st.qty || 1);
    addLog(`${who.name} bought ${st.name} for ${money(price)}. It went to ${c ? nameOf(c) + "'s bag" : 'team storage'}.`, 'item');
  });
}

export function ShopList({ find }: { find: FindShop }) {
  const s = useGame(), who = me(), own = !!who && who.role !== 'dm';
  const stock = find(s)?.stock || [], mine = own ? s.chars.filter(owns) : [];
  const [to, setTo] = useState('');
  const dest = (mine.find(c => c.id === to) || mine[0])?.id;
  const have = own ? walletOf(s, who!.name) : teamMoney(s);
  return (
    <>
      <div className="row between small" style={{ margin: '0 0 6px', flexWrap: 'wrap', gap: 6 }}>
        <span>{own ? 'Your money' : "Players' money, all together"} <b className="mono">{money(have)}</b></span>
        {!own ? <span className="muted">Your buys go to team storage; everyone chips in</span>
          : mine.length > 1 ? <label className="row small" style={{ gap: 6, margin: 0 }}>Goes to<select value={dest} onChange={e => setTo(e.target.value)} style={{ width: 'auto' }}>{mine.map(c => <option key={c.id} value={c.id}>{nameOf(c)}'s bag</option>)}</select></label>
          : mine[0] ? <span className="muted">Goes to {nameOf(mine[0])}'s bag</span> : null}
      </div>
      {stock.map((l, i) => (
        <div className="list-item" key={l.id}>
          <div className="grow"><b>{l.name}</b> <RarChip r={l.r} />{l.special ? <> <span className="tag good">Rare find</span></> : null}<div className="small muted">{l.desc}</div></div>
          <span className="mono small">{money(l.price)}</span>
          {l.sold ? <span className="tag">Sold</span> : <button className="btn sm primary" disabled={have < (l.price || 0) || (own && !dest)} onClick={() => buy(find, i, dest)}>Buy</button>}
        </div>
      ))}
      {stock.length ? null : <p className="small muted">Nothing on the shelves yet.</p>}
      <AskItem find={find} />
    </>
  );
}

/** Put an item on a shop's shelves at its list price (or `price`), with the shop's discount applied. */
function stockUp(b: Partial<ShopBox> | null | undefined, name: string, price?: number) {
  const def = defByName(name);
  if (!b || !def) return false;
  (b.stock ||= []).unshift(Object.assign(lootLine(def, 'Shop', ''), { price: Math.max(0, Math.round(price ?? (def.v || 100))), sold: false }));
  if (b.off) setShopOff(b as ShopBox, b.off);
  return true;
}

/** A player asks for an item the shop doesn't show and rolls a d20 for it. Dennis decides whether the shop has it. */
function AskItem({ find }: { find: FindShop }) {
  const s = useGame(), who = me();
  const [item, setItem] = useState(''), [r, setR] = useState('');
  const sh = find(s);
  if (!who || who.role === 'dm' || !sh) return null;
  const waiting = sh.asks?.find(a => key(a.who) === key(who.name));
  if (waiting) return <p className="small muted" style={{ margin: '8px 0 0' }}>You asked for <b>{waiting.item}</b> and rolled <b>{waiting.roll}</b>. Waiting for Dennis.</p>;
  const send = () => run(() => {
    const def = defByName(item);
    if (!def) throw new Error(`There's no item called "${item}". Pick one from the list.`);
    const n = clampN(Math.round(+r), 1, 40);
    update(d => {
      const b = find(d);
      if (!b) return;
      (b.asks ||= []).push({ id: uid(), who: who.name, item: def.n, roll: n });
      addLog(`${who.name} asked the shop for ${def.n} and rolled ${n}.`, 'roll');
    });
    setItem(''); setR('');
  });
  return (
    <details className="ask" style={{ marginTop: 8 }}>
      <summary className="small"><b>Looking for something else?</b></summary>
      <p className="small muted" style={{ margin: '4px 0 6px' }}>Name the item and roll a d20 (add your bonus if you roll real dice). Dennis decides if the shop has it.</p>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ flex: '2 1 160px' }}>Item<input list="itemList" value={item} placeholder="e.g. Sitrus Berry" onChange={e => setItem(e.target.value)} /></label>
        <label style={{ width: 80 }}>d20<input type="number" min={1} max={40} value={r} onChange={e => setR(e.target.value)} /></label>
        <button className="btn sm" onClick={() => setR(String(roll(20)))}>🎲 Roll</button>
        <button className="btn sm primary" disabled={!item.trim() || !r} onClick={send}>Ask</button>
      </div>
    </details>
  );
}

/** Dennis's controls for any shop: a discount (a favour, a bargain, good roleplay), item requests, and any item to add. */
export function ShopDm({ find }: { find: FindShop }) {
  const sh = find(useGame());
  const [off, setOff] = useState(''), [item, setItem] = useState(''), [price, setPrice] = useState('');
  if (!sh) return null;
  const name = (b: Partial<ShopBox>) => b.name || 'the shop';
  const discount = () => { update(d => { const b = find(d); if (!b) return; b.stock ||= []; setShopOff(b as ShopBox, +off); addLog(b.off ? `Prices are ${b.off}% off at ${name(b)}.` : `Prices are back to normal at ${name(b)}.`, 'story'); }); setOff(''); };
  const add = () => run(() => {
    if (!defByName(item)) throw new Error(`There's no item called "${item}". Pick one from the list, or type TM and a move name.`);
    update(d => { stockUp(find(d), item, price === '' ? undefined : +price); });
    setItem(''); setPrice('');
  });
  const answer = (a: ItemAsk, yes: boolean) => update(d => {
    const b = find(d);
    if (!b?.asks) return;
    b.asks = b.asks.filter(x => x.id !== a.id);
    if (yes && stockUp(b, a.item)) addLog(`${name(b)} has ${a.item} for ${a.who}! It's on the shelf now.`, 'item');
    else if (!yes) addLog(`${name(b)} doesn't have ${a.item} (${a.who} rolled ${a.roll}).`, 'story');
  });
  return (
    <div className="loot" style={{ marginBottom: 8 }}>
      {(sh.asks || []).map(a => (
        <div className="list-item small" key={a.id}>
          <span className="grow"><b>{a.who}</b> asks for <b>{a.item}</b>{defOf({ name: a.item })?.v ? ` (${money(defOf({ name: a.item })!.v)})` : ''} · rolled <b className="mono">{a.roll}</b></span>
          <button className="btn sm primary" onClick={() => answer(a, true)}>Add to shop</button>
          <button className="btn sm ghost" onClick={() => answer(a, false)}>No</button>
        </div>
      ))}
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ width: 110 }}>Discount %<input type="number" min={0} max={100} value={off} placeholder={String(sh.off || 0)} onChange={e => setOff(e.target.value)} /></label>
        <button className="btn sm" disabled={off === ''} onClick={discount}>Set discount</button>
        <label style={{ flex: '2 1 160px' }}>Add an item<input list="itemList" value={item} placeholder="e.g. Oran Berry, or TM Surf" onChange={e => setItem(e.target.value)} /></label>
        <label style={{ width: 100 }}>Price<input type="number" min={0} value={price} placeholder="list" onChange={e => setPrice(e.target.value)} /></label>
        <button className="btn sm" disabled={!item.trim()} onClick={add}>Add</button>
      </div>
    </div>
  );
}

/** The TM trader pays under half what a TM is worth, so buying and reselling never makes money. */
export const tmPrice = (v: number) => Math.floor(v * 0.4);
export function sellTM(charId: string, name: string) {
  update(s => {
    const c = s.chars.find(x => x.id === charId), who = me(), it = c?.items.find(x => x.name === name);
    if (!c || !who || !it?.tm || !owns(c)) return;
    const pr = tmPrice(defOf(it)?.v || 0);
    if (!pr) return;
    takeOne(c.items, name);
    if (who.role === 'dm') earn(s, pr); else addWallet(s, who.name, pr);
    addLog(`${nameOf(c)} sold ${name} to the TM trader for ${money(pr)}.`, 'item');
  });
}

export function SellList() {
  const items = useGame().storage.items;
  const sell = (i: number) => update(s => {
    const it = s.storage.items[i], pr = Math.floor((defOf(it)?.v || 0) / 2);
    if (!it || !pr) { toast("Kecleon won't buy that.", 'bad'); return; }
    it.qty -= 1;
    if (it.qty <= 0) s.storage.items.splice(i, 1);
    earn(s, pr);
    addLog(`${me()?.name} sold 1 ${it.name} for ${money(pr)}.`);
  });
  if (!items.length) return null;
  return (
    <>
      <h3>Sell from team storage (half price)</h3>
      {items.map((it, i) => {
        const pr = Math.floor((defOf(it)?.v || 0) / 2);
        return pr ? (
          <div className="list-item small" key={it.name}><span className="grow">{it.name} ×{it.qty}</span><button className="btn sm" onClick={() => sell(i)}>Sell 1 for {money(pr)}</button></div>
        ) : null;
      })}
    </>
  );
}
