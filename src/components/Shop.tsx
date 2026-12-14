import { useState } from 'react';
import { ItemFilter } from './Catalog';
import { setShopOff } from '../game/explore';
import { addItemTo, addWallet, chargeTeam, defByName, defOf, earn, lineDef, lootLine, nameOf, takeOne, teamMoney, walletOf } from '../game/rules';
import { addLog, ask, isDM, me, owns, toast, update, useGame } from '../game/store';
import type { ItemAsk, ShopBox, Shared } from '../game/types';
import { clampN, money, roll, uid } from '../lib/util';
import { RarChip, run } from './common';

/** Finds one shop (its stock, discount and item requests) inside the shared state. */
export type FindShop = (s: Shared) => Partial<ShopBox> | null | undefined;

const key = (n?: string) => (n || '').toLowerCase();
export { addWallet, walletOf };

/** A player pays from their own money, and the item goes into the bag of their Pokémon `to`.
    The DM buys for the team: every player chips in evenly, and the item goes to team storage. */
export function buy(find: FindShop, i: number, to?: string, expectedId?: string, quote?: number) {
  update(s => {
    const st = find(s)?.stock?.[i], who = me();
    if (!st || st.sold || !who) return;
    if (expectedId && (st.id !== expectedId || st.price !== quote)) return toast('Offer changed. Check the new price.', 'bad');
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

export const adjusted = (base: number, pct = 0) => Math.round(base * (100 + pct) / 100);
const percent = (n = 0) => n > 0 ? '+' + n + '%' : n + '%';

export function PriceControls({ find, side = 'both' }: { find: FindShop; side?: 'both' | 'buy' | 'sell' }) {
  const shop = find(useGame());
  const [buying, setBuying] = useState(''), [selling, setSelling] = useState('');
  if (!shop) return null;
  const apply = () => {
    update(d => {
      const sh = find(d);
      if (!sh || !isDM()) return;
      if (buying !== '') {
        sh.stock ||= [];
        setShopOff(sh as ShopBox, -Number(buying));
      }
      if (selling !== '') sh.sellPct = clampN(Math.round(+selling), -100, 100);
      addLog((sh.name || 'Shop') + ' · purchase prices ' + percent(-(sh.off || 0)) + ' · payouts ' + percent(sh.sellPct), 'story');
    });
    setBuying(''); setSelling('');
  };
  return <div className="price-panel">
    <div className="row small">
      {side !== 'sell' && <b>Prices {shop.off ? percent(-shop.off) : 'at base rate'}</b>}
      {side !== 'buy' && <b>Payouts {shop.sellPct ? percent(shop.sellPct) : 'at base rate'}</b>}
    </div>
    {isDM() && <details><summary>Adjust prices</summary>
      <p className="small">Enter −100 to +100%. Negative lowers the amount, positive raises it. Enter 0 to reset.</p>
      <form className="price-form" onSubmit={e => { e.preventDefault(); apply(); }}>
        {side !== 'sell' && <label>Price change %<input type="number" min="-100" max="100" placeholder={String(-(shop.off || 0))} value={buying} onChange={e => setBuying(e.target.value)} /></label>}
        {side !== 'buy' && <label>Payout change %<input type="number" min="-100" max="100" placeholder={String(shop.sellPct || 0)} value={selling} onChange={e => setSelling(e.target.value)} /></label>}
        <button className="btn sm" disabled={!buying && !selling}>Apply</button>
      </form>
    </details>}
  </div>;
}

export function ShopList({ find }: { find: FindShop }) {
  const s = useGame(), who = me(), own = !!who && who.role !== 'dm';
  const [selling, setSelling] = useState(false);
  const [kind, setKind] = useState(''), [query, setQuery] = useState('');
  const [affordable, setAffordable] = useState(false);
  const stock = find(s)?.stock || [], mine = own ? s.chars.filter(owns) : [];
  const [to, setTo] = useState('');
  const dest = (mine.find(c => c.id === to) || mine[0])?.id;
  const have = own ? walletOf(s, who!.name) : teamMoney(s);
  const matches = (it: { name?: string; itemId?: string; tm?: string }) =>
    (!kind || (defOf(it)?.cat || 'other') === kind) && (it.name || '').toLowerCase().includes(query.trim().toLowerCase());
  const rows = stock.map((l, i) => ({ l, i })).filter(({ l }) => matches(l) && (!affordable || (!l.sold && (l.price || 0) <= have)));
  return (
    <div className="market">
      <PriceControls find={find} />
      <div className="row between small" style={{ margin: '0 0 6px', flexWrap: 'wrap', gap: 6 }}>
        <span>{own ? 'Your money' : "Players' money, all together"} <b className="mono">{money(have)}</b></span>
        {!own ? <span className="muted">Your buys go to team storage; everyone chips in</span>
          : mine.length > 1 ? <label className="row small" style={{ gap: 6, margin: 0 }}>Goes to<select value={dest} onChange={e => setTo(e.target.value)} style={{ width: 'auto' }}>{mine.map(c => <option key={c.id} value={c.id}>{nameOf(c)}'s bag</option>)}</select></label>
          : mine[0] ? <span className="muted">Goes to {nameOf(mine[0])}'s bag</span> : null}
      </div>
      <div className="trade-switch">
        <button className="btn" aria-pressed={!selling} onClick={() => setSelling(false)}>Buy</button>
        <button className="btn" aria-pressed={selling} onClick={() => setSelling(true)}>Sell</button>
      </div>
      <div className="trade-tools">
        <label>Search<input type="search" placeholder="Item name" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <ItemFilter value={kind} change={setKind} />
      </div>
      <div className="row between small">
        {!selling && <label className="row"><input type="checkbox" checked={affordable} onChange={e => setAffordable(e.target.checked)} />In stock and affordable</label>}
        {(kind || query || (!selling && affordable)) && <button className="btn sm" onClick={() => { setKind(''); setQuery(''); setAffordable(false); }}>Clear filters</button>}
      </div>
      {selling ? <SellList find={find} matches={matches} /> : <>
      <p role="status" className="small muted">{rows.length} of {stock.length} offers</p>
      {rows.map(({ l, i }) => (
        <div className="list-item trade-row" key={l.id}>
          <div className="grow"><b>{l.name}</b> <RarChip r={l.r} />{l.special ? <> <span className="tag good">Rare find</span></> : null}<div className="small muted">{l.tm ? defOf(l)?.d : l.desc}</div></div>
          <span className="mono small">{l.base != null && l.base !== l.price && <del className="muted">{money(l.base)} </del>}{money(l.price)}</span>
          {l.sold ? <span className="tag">Sold</span> : <button className="btn sm primary" disabled={have < (l.price || 0) || (own && !dest)} onClick={() => buy(find, i, dest, l.id, l.price)}>Buy</button>}
        </div>
      ))}
      {stock.length ? null : <p className="small muted">Nothing on the shelves yet.</p>}
      <AskItem find={find} />
      </>}
    </div>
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
  const [item, setItem] = useState(''), [price, setPrice] = useState('');
  if (!sh) return null;
  const name = (b: Partial<ShopBox>) => b.name || 'the shop';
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
    <details className="loot" style={{ marginBottom: 8 }}><summary>Manage stock · {sh.asks?.length || 0} requests</summary>
      {(sh.asks || []).map(a => (
        <div className="list-item small" key={a.id}>
          <span className="grow"><b>{a.who}</b> asks for <b>{a.item}</b>{defOf({ name: a.item })?.v ? ` (${money(defOf({ name: a.item })!.v)})` : ''} · rolled <b className="mono">{a.roll}</b></span>
          <button className="btn sm primary" onClick={() => answer(a, true)}>Add to shop</button>
          <button className="btn sm ghost" onClick={() => answer(a, false)}>No</button>
        </div>
      ))}
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ flex: '2 1 160px' }}>Add an item<input list="itemList" value={item} placeholder="e.g. Oran Berry, or TM Surf" onChange={e => setItem(e.target.value)} /></label>
        <label style={{ width: 100 }}>Price<input type="number" min={0} value={price} placeholder="list" onChange={e => setPrice(e.target.value)} /></label>
        <button className="btn sm" disabled={!item.trim()} onClick={add}>Add</button>
      </div>
    </details>
  );
}

export const tmPrice = (v: number, pct = 0) => adjusted(Math.floor(v * 0.4), pct);
export const traderPct = (s: Shared) => s.world.shop[s.world.at + '/trader']?.sellPct;
export function sellTM(charId: string, name: string, quote?: number) {
  update(s => {
    const c = s.chars.find(x => x.id === charId), who = me(), it = c?.items.find(x => x.name === name);
    if (!c || !who || !it?.tm || !owns(c)) return;
    const pr = tmPrice(defOf(it)?.v || 0, traderPct(s));
    if (quote != null && pr !== quote) return toast('Trader price changed. Check the new offer.', 'bad');
    if (!pr) return;
    takeOne(c.items, name);
    if (who.role === 'dm') earn(s, pr); else addWallet(s, who.name, pr);
    addLog(`${nameOf(c)} sold ${name} to the TM trader for ${money(pr)}.`, 'item');
  });
}

export function sellOne(find: FindShop, id: string, name: string, quote: number) {
  update(s => {
    const sh = find(s), c = s.chars.find(x => x.id === id && owns(x));
    const items = id ? c?.items : s.storage.items;
    const it = items?.find(x => x.name === name);
    if (!sh || !items || !it || !me()) return;
    const amount = adjusted(Math.floor((defOf(it)?.v || 0) / 2), sh.sellPct);
    if (!amount || amount !== quote) return toast('Offer changed. Check the current price.', 'bad');
    takeOne(items, name);
    earn(s, amount);
    addLog(me()!.name + ' sold 1 ' + name + ' for ' + money(amount) + '.', 'item');
  });
}

function SellList({ find, matches }: { find: FindShop; matches: (it: { name: string }) => boolean }) {
  const s = useGame(), sh = find(s);
  const sources = [...s.chars.filter(owns).map(c => ({ id: c.id, label: nameOf(c), items: c.items })),
    { id: '', label: 'Team storage', items: s.storage.items }];
  const offers = sources.flatMap(src => src.items.filter(matches).map(it => ({
    src, it, amount: adjusted(Math.floor((defOf(it)?.v || 0) / 2), sh?.sellPct),
  }))).filter(row => row.amount > 0);
  return <>
    <p className="small muted" role="status">{offers.length ? 'Offers start at half list value.' : 'No matching items with a sale value.'}</p>
    {offers.map(({ src, it, amount }) => <div className="list-item trade-row" key={src.id + ':' + it.name}>
      <div className="grow"><b>{it.name}</b> ×{it.qty}<div className="small muted">{src.label}</div>
        {it.tm && <div className="small">{defOf(it)?.d}</div>}</div>
      <button className="btn sm" onClick={async () => {
        if (await ask('Sell one ' + it.name + ' from ' + src.label + ' for ' + money(amount) + '?', 'Sell item')) sellOne(find, src.id, it.name, amount);
      }}>Sell {money(amount)}</button>
    </div>)}
  </>;
}
