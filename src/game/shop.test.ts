import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { addWallet, buy, walletOf } from '../components/Shop';
import { ITEM_BY_ID } from './data';
import { setDex } from './dex';
import { setShopOff } from './explore';
import { createChar, lootLine } from './rules';
import { G, setUi, update } from './store';

it('a player buys with their own money into their own bag; the DM can discount any shop', () => {
  setDex(JSON.parse(readFileSync('public/dex.json', 'utf8')));
  const fang = createChar('Riolu', 'Fang', 'Luis', 3), wick = createChar('Litwick', 'Wick', 'Alfred', 3);
  const line = () => Object.assign(lootLine(ITEM_BY_ID.sitrus, 'Shop', ''), { price: 100, sold: false });
  update(s => {
    s.users.list = [{ name: 'Dennis', role: 'dm' }, { name: 'Luis', role: 'player' }, { name: 'Alfred', role: 'player' }];
    s.chars = [fang, wick]; s.storage = { items: [], poke: 500 };
    s.world.shop.test = { stock: [line(), line()] };
    addWallet(s, 'Luis', 80);
  });
  setUi({ meName: 'Luis' });
  buy(d => d.world.shop.test, 0, fang.id);
  expect(G().world.shop.test.stock[0].sold).toBe(false); // ₽80 isn't enough for ₽100

  update(s => setShopOff(s.world.shop.test, 25));
  buy(d => d.world.shop.test, 0, wick.id); // not Luis's Pokémon
  expect(G().world.shop.test.stock[0].sold).toBe(false);
  buy(d => d.world.shop.test, 0, fang.id);
  expect(G().world.shop.test.stock[0].sold).toBe(true);
  expect(walletOf(G(), 'Luis')).toBe(5);
  expect(G().chars.find(c => c.id === fang.id)!.items.some(i => i.name === 'Sitrus Berry')).toBe(true);
  expect(G().storage.poke).toBe(500); // the team bank is untouched

  setUi({ meName: 'Dennis' });
  buy(d => d.world.shop.test, 1);
  expect(G().storage.poke).toBe(425);
  expect(G().storage.items.some(i => i.name === 'Sitrus Berry')).toBe(true);
});
