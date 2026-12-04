import { expect, it, vi } from 'vitest';
import { ITEM_BY_ID } from './data';
import { growFarm, harvest, plant } from './farm';
import { addItemTo } from './rules';
import { G, update } from './store';

it('the farm stays locked without a Garden Hoe, then grows berries over long rests', () => {
  update(s => { s.chars = []; s.storage.items = []; s.world.farm = undefined; addItemTo(s.storage.items, ITEM_BY_ID.oran, 1); });
  expect(() => update(() => plant('Oran Berry'))).toThrow(/locked/);
  expect(G().storage.items[0].qty).toBe(1); // nothing was used up

  update(s => { addItemTo(s.storage.items, ITEM_BY_ID.gardenhoe, 1); plant('Oran Berry'); });
  expect(G().storage.items.some(i => i.name === 'Oran Berry')).toBe(false);
  const id = G().world.farm!.plots[0].id;
  update(() => growFarm());
  expect(() => update(() => harvest(id))).toThrow(/ripe/);

  update(s => { growFarm(); addItemTo(s.storage.items, ITEM_BY_ID.wateringcan, 1); });
  vi.spyOn(Math, 'random').mockReturnValue(0.99); // the d2 rolls 2
  let n = 0;
  update(() => { n = harvest(id); });
  vi.restoreAllMocks();
  expect(n).toBe(4); // 1 + 2, plus 1 for the Watering Can
  expect(G().storage.items.find(i => i.name === 'Oran Berry')!.qty).toBe(4);
  expect(G().world.farm!.plots).toHaveLength(0);
});

it('an Adventure Pack opens into HP, PP and status items plus an Escape Rope', async () => {
  const { readFileSync } = await import('node:fs');
  const { setDex } = await import('./dex');
  const { applyItem, createChar } = await import('./rules');
  setDex(JSON.parse(readFileSync('public/dex.json', 'utf8')));
  const c = createChar('Riolu', 'Fang', 'Luis', 3);
  update(s => { s.chars = [c]; addItemTo(s.chars[0].items, ITEM_BY_ID.adventurepack, 1); expect(applyItem(s.chars[0], 0, null, false)?.ok).toBe(true); });
  expect(Object.fromEntries(G().chars[0].items.map(i => [i.name, i.qty]))).toEqual({ 'Oran Berry': 3, 'Sitrus Berry': 1, 'Leppa Berry': 2, 'Heal Seed': 1, 'Escape Rope': 1 });
});
