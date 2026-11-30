/* The team farm: unlocked by owning a Garden Hoe. Berries from team storage are planted in plots, grow one step per
   team long rest, and are harvested back into storage. A Watering Can adds one berry to every harvest. */
import { roll, uid } from '../lib/util';
import { ITEM_BY_ID } from './data';
import { addItemTo, defOf, takeOne } from './rules';
import { G, addLog } from './store';

export const FARM_TOOL = 'gardenhoe', WATER_TOOL = 'wateringcan';
export const PLOTS = 3, RESTS_TO_GROW = 2;

/** True when the team owns this tool: in team storage, or in the bag of a Pokémon on the travelling team. */
export const hasTool = (id: string) => {
  const s = G();
  return [...s.storage.items, ...s.chars.filter(c => !c.reserve).flatMap(c => c.items || [])].some(i => defOf(i)?.id === id);
};
export const farmUnlocked = () => hasTool(FARM_TOOL);
export const farmPlots = () => G().world.farm?.plots || [];

/** Plant one berry from team storage. Throws (changing nothing) when the farm is locked, full, or the berry isn't in storage. */
export function plant(name: string) {
  const s = G(), it = s.storage.items.find(i => i.name === name), def = it && defOf(it);
  if (!farmUnlocked()) throw new Error('The farm is locked. Get a Garden Hoe first.');
  if (farmPlots().length >= PLOTS) throw new Error('Every plot is in use. Harvest one first.');
  if (!def || def.cat !== 'berry') throw new Error('Only berries from team storage can be planted.');
  takeOne(s.storage.items, name);
  (s.world.farm ||= { plots: [] }).plots.push({ id: uid(), item: def.id, name: def.n, grown: 0 });
  addLog(`The team planted a ${def.n} on the farm.`, 'item');
}

/** One team long rest: every plot grows a step. */
export function growFarm() {
  G().world.farm?.plots.forEach(p => { if (p.grown < RESTS_TO_GROW) p.grown++; });
}

/** Harvest a ripe plot into team storage: 2 or 3 berries, plus 1 with a Watering Can. Returns how many. */
export function harvest(id: string) {
  const s = G(), farm = s.world.farm, i = farm?.plots.findIndex(p => p.id === id) ?? -1, p = farm?.plots[i];
  if (!farm || !p) return 0;
  if (p.grown < RESTS_TO_GROW) throw new Error(`${p.name} isn't ripe yet.`);
  const def = ITEM_BY_ID[p.item], n = 1 + roll(2) + (hasTool(WATER_TOOL) ? 1 : 0);
  if (def) addItemTo(s.storage.items, def, n);
  farm.plots.splice(i, 1);
  addLog(`The team harvested ${n} ${p.name}${n > 1 ? 's' : ''} from the farm.`, 'item');
  return n;
}
