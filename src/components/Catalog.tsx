import { tmDef } from '../game/rules';
import { memo, useState } from 'react';
import { dex } from '../game/dex';
import { CATS, ITEMS, RAR, type ItemDef } from '../game/data';
import { money } from '../lib/util';
import { RarChip } from './common';

export function ItemFilter({ value, change }: { value: string; change: (v: string) => void }) {
  return <label className="kind-filter">Item type
    <select value={value} onChange={e => change(e.target.value)}>
      <option value="">All types</option>
      {Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      <option value="other">Other</option>
    </select>
  </label>;
}

/** Searchable list of every item. Pass onGive to show a Give button on each row. */
export function Catalog({ onGive }: { onGive?: (def: ItemDef) => void }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const qq = q.toLowerCase().trim();
  const pool = cat === 'tm' || (!cat && qq) ? [...ITEMS, ...Object.keys(dex().m).map(id => tmDef(id))] : ITEMS;
  const rows = pool.filter(i => (!qq || (i.n + ' ' + i.d + ' ' + RAR[i.r]).toLowerCase().includes(qq)) && (!cat || i.cat === cat));
  return (
    <>
      <div className="row" style={{ marginBottom: 8 }}>
        <input placeholder="Search items" aria-label="Search items" style={{ flex: 1, minWidth: 160 }} value={q} onChange={e => setQ(e.target.value)} />
        <select style={{ width: 'auto' }} aria-label="Item kind" value={cat} onChange={e => setCat(e.target.value)}>
          <option value="">All kinds</option>
          {Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div className="catlist" key={cat}>
        {rows.map(i => (
          <div className="catrow list-item" key={i.fx.tm || i.id}>
            <div className="grow">
              <b>{i.n}</b> <RarChip r={i.r} /> <span className="small muted">{CATS[i.cat]} · {i.v ? money(i.v) : 'no sale value'}</span>
              <div className="small muted">{i.d}</div>
            </div>
            {onGive ? <button className="btn sm" onClick={() => onGive(i)}>Give</button> : null}
          </div>
        ))}
        {rows.length ? null : <p className="small muted">No items match.</p>}
      </div>
    </>
  );
}

/** Autocomplete lists for species, move and item inputs. Rendered once. */
export const DataLists = memo(function DataLists() {
  const D = dex();
  return (
    <>
      <datalist id="speciesList">{Object.entries(D.s).map(([id, x]) => <option key={id} value={x.n} />)}</datalist>
      <datalist id="moveList">{Object.entries(D.m).map(([id, m]) => <option key={id} value={m[0]} />)}</datalist>
      <datalist id="itemList">{ITEMS.map(i => <option key={i.id} value={i.n} />)}</datalist>
    </>
  );
});
