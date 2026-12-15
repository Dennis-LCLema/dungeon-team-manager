import { combineRolls } from './initiative';
import { AI_URL } from './ai';
import { gameCode } from './firebase';
import { adjudicate, combatState, type Action } from './referee';
import { applyGameplay, remote, G, me, toast, trimLog } from './store';
import type { Shared } from './types';
import { stable } from '../lib/util';

let pending = false;
export async function submit(action: Action) {
  if(remote.turn==='retrying'||remote.reconnecting)throw Error('Waiting for the shared game to reconnect. No new action spent.');
  if (pending) throw new Error('Still resolving the previous action.');
  const player = me()?.name;
  if (!player) throw new Error('Sign in first.');
  const input = combatState(G(), player), code = gameCode();
  pending = true;
  try {
    let result: Shared;
    if (code && !window.claude?.use) {
      const response = await fetch(AI_URL + 'play', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, input, action }), signal: AbortSignal.timeout(12000) });
      const data = await response.json().catch(() => null);
      if (!data) throw new Error('The battle server did not respond. Nothing spent. Please try again.');
      if (!response.ok || !data.result) throw new Error(data.error || 'Server unavailable. Nothing spent.');
      result = data.result;
    } else result = adjudicate(input, action);
    if (player !== me()?.name) throw new Error('Player changed.');
    const latest = combatState(G(), player);
    if (stable(input) !== stable(latest)) {
      const merged = action.kind === 'initiative' && stable({ ...input, game: latest.game }) === stable(latest)
        && combineRolls(input.game.battle, result.game.battle, latest.game.battle);
      if (!merged) throw new Error('The game changed. Check the turn and try again.');
      applyGameplay(s => { s.game.battle = merged; });
      return;
    }
    applyGameplay(s => {
      result.chars.forEach((c, i) => {
        if (stable(c) === stable(input.chars[i])) return;
        const old = s.chars[i];
        s.chars[i] = { ...c, img: old.species === c.species ? old.img : '', notes: old.notes };
        if(old.battleGif && old.species===c.species) s.chars[i].battleGif=old.battleGif;
      });
      if (action.kind !== 'bag') s.game.battle = result.game.battle;
      if (result.game.events?.length) s.game.events = [...(s.game.events || []), ...result.game.events].slice(-12);
      if (result.log.entries.length) s.log.entries = trimLog([...result.log.entries, ...s.log.entries]);
      if (result.loot.lines.length) s.loot.lines.push(...result.loot.lines);
      if(result.game.battle?.prizes?.length) s.world.bounties=result.world.bounties;
      if (result.world.announce) s.world.announce = result.world.announce;
      const room = result.game.battle?.room;
      if (room?.world && result.world.area[room.world]?.done && s.world.area[room.world]) s.world.area[room.world].done = true;
      if (room?.pos && result.dungeon.map?.cells[room.pos]?.done && s.dungeon.map?.cells[room.pos]) s.dungeon.map.cells[room.pos].done = true;
      if (result.dungeon.cleared) s.dungeon.cleared = true;
    });
    if (action.kind === 'bag') toast(result.log.entries[0].text);
  } finally { pending = false; }
}
