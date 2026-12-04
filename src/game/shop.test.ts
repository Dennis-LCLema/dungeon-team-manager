import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { addWallet, buy, walletOf } from '../components/Shop';
import { ITEM_BY_ID } from './data';
import { setDex } from './dex';
import { setShopOff } from './explore';
import { chargeTeam, createChar, gachaOdds, gachaPrice, lootLine, payTeam, pullTM } from './rules';
import { mergeStorage, mergeWorld } from './sync';
import { vi } from 'vitest';
import { G, setUi, update } from './store';

it('a player buys with their own money into their own bag; the DM can discount any shop', () => {
  setDex(JSON.parse(readFileSync('public/dex.json', 'utf8')));
  const fang = createChar('Riolu', 'Fang', 'Luis', 3), wick = createChar('Litwick', 'Wick', 'Alfred', 3);
  const line = () => Object.assign(lootLine(ITEM_BY_ID.sitrus, 'Shop', ''), { price: 100, sold: false });
  update(s => {
    s.users.list = [{ name: 'Dennis', role: 'dm' }, { name: 'Luis', role: 'player' }, { name: 'Alfred', role: 'player' }];
    s.chars = [fang, wick]; s.storage = { items: [], poke: 500 };
    s.world.shop.test = { stock: [line(), line()] };
    addWallet(s, 'Luis', -120); // everyone starts with ₽200: Luis is down to ₽80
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
  expect(walletOf(G(), 'Alfred')).toBe(200); // nobody else paid

  setUi({ meName: 'Dennis' });
  buy(d => d.world.shop.test, 1);
  expect([walletOf(G(), 'Luis'), walletOf(G(), 'Alfred')]).toEqual([0, 130]); // the DM's buy: ₽75 split, Alfred covers what Luis can't
  expect(G().storage.items.some(i => i.name === 'Sitrus Berry')).toBe(true);
});

it('team money is split between the players, and a shared cost is covered together', () => {
  update(s => {
    s.users.list = [{ name: 'Dennis', role: 'dm' }, { name: 'Luis', role: 'player' }, { name: 'Alfred', role: 'player' }];
    s.storage = { items: [], poke: 0, wallets: { luis: 10, alfred: 100 } };
    expect(payTeam(s, 101)).toBe(50);
    expect(s.storage.wallets).toEqual({ luis: 60, alfred: 150 });
    expect(chargeTeam(s, 500)).toBe(false);
    expect(chargeTeam(s, 200)).toBe(true);
    expect(s.storage.wallets).toEqual({ luis: 0, alfred: 10 });
  });
});

it('the TM Gacha gets likelier and pricier with every layer, and a jackpot is a 110+ power move', () => {
  expect([gachaOdds(0), gachaOdds(1), gachaOdds(8), gachaPrice(0), gachaPrice(8)]).toEqual([100, 90, 20, 300, 700]);
  vi.spyOn(Math, 'random').mockReturnValue(0); // every die rolls 1
  const hit = pullTM(0)!;
  vi.spyOn(Math, 'random').mockReturnValue(0.999); // every die rolls its top face
  const miss = pullTM(0)!;
  vi.restoreAllMocks();
  expect(hit.tier).toBe('jackpot');
  expect(hit.def.d).toMatch(/power 1[1-9]\d|power 2\d\d/);
  expect(miss.tier).toBe('basic');
  expect(miss.def.fx.tm).toBeTruthy();
});

it('two players acting at once: both wallets and both sold items survive', () => {
  const base = { items: [], poke: 0, wallets: { luis: 200, alfred: 200 } };
  const merged = mergeStorage(base, { ...base, wallets: { luis: 120, alfred: 200 } }, { ...base, wallets: { luis: 200, alfred: 50 } });
  expect(merged.wallets).toEqual({ luis: 120, alfred: 50 });
  const line = (id: string, sold = false) => ({ id, kind: 'item' as const, src: '', roll: '', to: '', why: '', sold });
  const w = G().world, mine = { ...w, shop: { a: { stock: [line('x', true), line('y')] } } }, theirs = { ...w, shop: { a: { stock: [line('x'), line('y', true)] } } };
  expect(mergeWorld(mine, theirs, 'Luis').shop.a.stock.map(l => l.sold)).toEqual([true, true]);
});
