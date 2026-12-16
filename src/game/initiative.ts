import { stable } from '../lib/util';
import type { Battle, OrderEntry } from './types';

export const byInit = (p: OrderEntry, q: OrderEntry) => q.init - p.init || Number(q.ref === 'pc') - Number(p.ref === 'pc');

// Only carry over answers to still-open initiative prompts. Never reroll a die,
// overwrite the DM's entry, or merge changes to an active turn.
export function combineRolls(base?: Battle | null, mine?: Battle | null, remote?: Battle | null): Battle | null {
  if (!base || !mine || !remote || base.id !== mine.id || base.id !== remote.id ||
      [base, mine, remote].some(b => b.phase !== 'intro' || b.result || b.entrance || b.paused)) return null;
  const replies = mine.order.filter(o => {
    const before = base.order.find(x => x.id === o.id);
    return before?.wait && o.ref === 'pc' && (!o.wait || o.manual !== before.manual);
  });
  if (!replies.length || replies.some(o => stable(base.order.find(x => x.id === o.id)) !== stable(remote.order.find(x => x.id === o.id)))) return null;
  const order = remote.order.map(o => replies.find(r => r.id === o.id) || o).sort(byInit);
  const added = mine.log.filter(line => !base.log.includes(line) && !remote.log.includes(line));
  return { ...remote, order, log: [...added, ...remote.log].slice(0, 80) };
}
