import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { addWallet, buy, walletOf } from '../components/Shop';
import { ITEM_BY_ID } from './data';
import { setDex } from './dex';
import { genFloor, setShopOff } from './explore';
import { chargeTeam, createChar, gachaChances, gachaOdds, gachaPrice, lootLine, payTeam, pullTM, tmDef, toTableMove } from './rules';
import { HOMEBREW, getMove } from './dex';
import { moveTraits } from './battle';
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

it('the TM Gacha has five rarities; the top two get likelier, and the price higher, with every layer', () => {
  expect([gachaOdds(0), gachaOdds(1), gachaOdds(8), gachaPrice(0), gachaPrice(8)]).toEqual([100, 90, 20, 300, 700]);
  for (const layer of [0, 8]) {
    const ch = gachaChances(layer);
    expect(ch.map(c => c[0]).join('')).toBe('glruc');
    expect(ch.reduce((t, c) => t + c[1], 0)).toBeCloseTo(100);
    ch.forEach(c => expect(c[1]).toBeGreaterThan(0)); // always a slim chance of Godly
  }
  expect(gachaChances(0)[0][1]).toBeCloseTo(0.5);
  expect(gachaChances(8)[0][1]).toBeCloseTo(2.5);
  vi.spyOn(Math, 'random').mockReturnValue(0); // the luckiest roll
  const hit = pullTM(0)!;
  vi.spyOn(Math, 'random').mockReturnValue(0.999);
  const miss = pullTM(0)!;
  vi.restoreAllMocks();
  expect([hit.tier, hit.def.r, hit.def.v]).toEqual(['g', 'g', 5000]);
  expect([miss.tier, miss.def.r, miss.def.v]).toEqual(['c', 'c', 300]);
});

it('homebrew moves are real moves: a TM with a description, and effects the battle engine reads', () => {
  for (const [id, h] of Object.entries(HOMEBREW)) {
    const def = tmDef(id), mv = toTableMove(getMove(h.m[0]));
    expect(def.r).toBe(h.r);
    expect(def.d).toContain('Homebrew: ' + h.m[5]);
    if(mv.cls==='status'){
      expect(mv.dice).toBe('');
      expect(mv.ppMax).toBeGreaterThan(0);
    }else expect(mv.dice).toBeTruthy();
  }
  const tr = (n: string) => moveTraits(toTableMove(getMove(n)));
  expect(tr('Ember Dash').quick).toBe(true);
  expect(tr('Heartlight').drain).toBe(0.5);
  expect(tr('Starfall').area).toBe('foes');
  expect(tr('Rift Breaker').recharge).toBe(true);
  expect(tr('Lumen Lance').crit19).toBe(true);
  expect(tr('Tidal Verdict').sure).toBe(true);
  expect(tr('Root Snare').bind).toBe(true);
  expect(tr('Echo Howl').flinch).toBe(30);
  expect(tr('Waystone Crash').recoil).toBeTruthy();
});

it('a Labyrinth floor can hide the Rescue Corps camp, and no other dungeon can', () => {
  const count = (kind: 'labyrinth' | 'rift') => { let n = 0; for (let i = 0; i < 200; i++) if (Object.values(genFloor({ state: 'in', name: 'x', kind, floor: 1, floors: 3 }).cells).some(c => c.t === 'medic')) n++; return n; };
  expect(count('labyrinth')).toBeGreaterThan(15);
  expect(count('rift')).toBe(0);
});

it('two players acting at once: both wallets and both sold items survive', () => {
  const base = { items: [], poke: 0, wallets: { luis: 200, alfred: 200 } };
  const merged = mergeStorage(base, { ...base, wallets: { luis: 120, alfred: 200 } }, { ...base, wallets: { luis: 200, alfred: 50 } });
  expect(merged.wallets).toEqual({ luis: 120, alfred: 50 });
  const line = (id: string, sold = false) => ({ id, kind: 'item' as const, src: '', roll: '', to: '', why: '', sold });
  const w = G().world, mine = { ...w, shop: { a: { stock: [line('x', true), line('y')] } } }, theirs = { ...w, shop: { a: { stock: [line('x'), line('y', true)] } } };
  expect(mergeWorld(mine, theirs, 'Luis').shop.a.stock.map(l => l.sold)).toEqual([true, true]);
});

it('an AI-made shop only stocks real items for the layer, once each, at sane prices', async () => {
  const { buildAiShop, shopCatalog, askAI } = await import('./ai');
  const cat = shopCatalog(0), cheap = cat.find(i => i.id === 'oran')!, rare = ITEM_BY_ID.fullrestore;
  expect(cat.some(i => i.id === rare.id)).toBe(false); // too rare for the surface
  const shop = buildAiShop({ name: 'x'.repeat(60), greeting: 'Welcome!', items: [
    { id: 'oran', price: 0 }, { id: 'oran', price: 20 }, { id: 'nothing-real', price: 5 }, { id: rare.id, price: 1 }, { id: 'potion', price: 99999 },
  ] }, 0);
  expect(shop.stock.map(l => [l.name, l.price])).toEqual([['Oran Berry', cheap.v], ['Potion', ITEM_BY_ID.potion.v * 2]]);
  expect(shop.name).toHaveLength(40);
  expect(() => buildAiShop({ name: 'Empty', greeting: '', items: [{ id: rare.id, price: 1 }] }, 0)).toThrow(/didn't pick/);
  await expect(askAI('s', 'u', {})).rejects.toThrow(/shared game/); // no game code on this device: nothing is sent
});

it('an AI balance check keeps only a bonus the app knows, and short text', async () => {
  const { cleanReview } = await import('./ai');
  const fx = { hit: '+1 to hit' };
  expect(cleanReview({ verdict: 'strong', fx: 'hit', desc: 'd'.repeat(300), reason: 'r' }, fx)).toEqual({ verdict: 'strong', fx: 'hit', desc: 'd'.repeat(200), reason: 'r' });
  expect(cleanReview({ verdict: 'fair', fx: 'win-the-game', desc: 'ok', reason: '' }, fx).fx).toBe('');
  expect(() => cleanReview({ verdict: 'approve it' as 'fair', fx: '', desc: '', reason: '' }, fx)).toThrow(/could not use/);
});

it('a TM sells from a bag for less than it is worth, guild gear stays in the guild, and quests become encounters', async () => {
  const { sellTM, tmPrice } = await import('../components/Shop');
  const { rollGuildShop, rollDmShop, questEvent, layerNodes } = await import('./explore');
  const { addItemTo } = await import('./rules');
  const { shopCatalog, cleanPlan } = await import('./ai');
  const fang = createChar('Riolu', 'Fang', 'Luis', 3), tm = tmDef('surf');
  update(s => { s.users.list = [{ name: 'Dennis', role: 'dm' }, { name: 'Luis', role: 'player' }]; addItemTo(fang.items, tm, 1); s.chars = [fang]; s.storage = { items: [], poke: 0, wallets: { luis: 0 } }; });
  setUi({ meName: 'Luis' });
  sellTM(fang.id, tm.n);
  sellTM(fang.id, tm.n); // already gone: no second payment
  expect(walletOf(G(), 'Luis')).toBe(tmPrice(tm.v));
  expect(tmPrice(tm.v)).toBeLessThan(tm.v / 2);

  const { isGuild } = await import('./explore');
  expect(layerNodes(0).filter(isGuild).map(n => n.n)).toEqual(["Explorers' Guild"]);
  const guild = rollGuildShop().map(l => l.itemId);
  expect(guild.length).toBeGreaterThan(4);
  const elsewhere = [...shopCatalog(8).map(i => i.id), ...['held', 'weapon', 'armor', 'med', 'gear'].flatMap(k => rollDmShop(k, 8).map(l => l.itemId))];
  expect(elsewhere.filter(id => guild.includes(id))).toEqual([]);

  setUi({ meName: 'Dennis' });
  const meadow = layerNodes(0).find(n => n.kind === 'wild')!;
  const ev = questEvent(0, meadow, 'q1', cleanPlan({ kind: 'battle', scene: 'Something rustles.', types: ['bug', 'nonsense'] }, 'Find the Pichu'));
  expect([ev.kind, ev.quest, ev.enemies!.length > 0, ev.enemies!.every(e => e.overworld)]).toEqual(['battle', 'q1', true, true]);
  expect(() => cleanPlan({ kind: 'win' as 'battle', scene: '', types: [] }, 't')).toThrow(/could not use/);
  // Every layer has exactly one town, apart from everything else on the map, and the DM can stage a scene or a named crew there.
  const { LAYERS } = await import('./data');
  LAYERS.forEach((_, k) => {
    const ns = layerNodes(k);
    expect(ns.filter(n => n.kind === 'town')).toHaveLength(1);
    ns.forEach(a => ns.forEach(b => { if (a !== b) expect(Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1])).toBeGreaterThan(100); }));
  });
  const town = layerNodes(0).find(n => n.kind === 'town')!;
  expect(questEvent(0, town, undefined, { kind: 'scene', scene: 'Rebels hand out leaflets.', types: [] })).toEqual({ roll: 0, text: 'Rebels hand out leaflets.', kind: 'scene' });
  const crew = questEvent(0, town, undefined, { kind: 'battle', scene: 'A crew blocks the alley.', types: [] }, 'Scraggy, Sandile');
  expect(crew.enemies!.every(e => /Scraggy|Sandile/.test(e.name))).toBe(true);
});

it('reprices from list value and validates the current shop offer before paying a seller', async () => {
  const { sellOne } = await import('../components/Shop');
  const { addItemTo } = await import('./rules');
  setDex(JSON.parse(readFileSync('public/dex.json', 'utf8')));
  const c = createChar('Riolu', 'Fang', 'Luis', 3);
  const item = ITEM_BY_ID.sitrus;
  addItemTo(c.items, item, 1);
  setUi({ meName: 'Dennis' });
  update(s => {
    s.chars = [c];
    const shop = { stock: [{ ...lootLine(item, 'Shop', ''), price: 200 }], sellPct: 20 };
    setShopOff(shop, 25);
    setShopOff(shop, -30);
    s.world.shop.test = shop;
  });
  setUi({ meName: 'Luis' });
  expect(G().world.shop.test.stock[0].price).toBe(260);
  const before = walletOf(G(), 'Luis'), offer = Math.round(Math.floor(item.v / 2) * 1.2);
  const find = (s: ReturnType<typeof G>) => s.world.shop.test;
  sellOne(find, c.id, item.n, offer - 1);
  expect(walletOf(G(), 'Luis')).toBe(before);
  sellOne(find, c.id, item.n, offer);
  sellOne(find, c.id, item.n, offer);
  expect(walletOf(G(), 'Luis')).toBe(before + offer);
  expect(G().chars[0].items).toHaveLength(0);
});

it('previews unlimited and limited TM uses using the same rules as learning', () => {
  setDex(JSON.parse(readFileSync('public/dex.json', 'utf8')));
  expect(tmDef('tackle').d).toContain('Unlimited PP');
  expect(tmDef('hyperbeam').d).toContain('1 PP per battle');
  expect(tmDef('hyperbeam').d).toContain(getMove('hyperbeam').desc);
});
