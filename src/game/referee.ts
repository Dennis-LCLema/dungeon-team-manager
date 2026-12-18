import {terrain,type Feature} from './terrain';
import {healed,prepare,type Plan} from './strategy';
import { produce } from 'immer';
import { beginSurges, autoTurn, bGet, blog, callAssist, checkEnd, chooseInit, controls, isOut, moveTraits, nextTurn, resolveMove, struggle, summonFriend, triggerAbility } from './battle';
import { addLog, blankShared, canEdit, isDM, simulate } from './store';
import { applyItem, defOf, equippedOf, nameOf, usableBag } from './rules';
import type { Char, Shared } from './types';
import { uid } from '../lib/util';

export type Action = { actor: string; target?: string } & (
  | { kind: 'initiative' | 'ability' | 'auto' | 'struggle' | 'skip' }
  | { kind:'plan'; plan:Plan }
  | { kind: 'item' | 'bag'; index: number; name: string }
  | { kind: 'assist'; index: number }
  | { kind: 'move'; name: string; manual?: { d20: number; dmg?: number } }
);

// Send only the inputs to combat. Keep credentials, portraits, private notes and campaign history on the device.
export function combatState(s: Shared, player: string) {
  const state = blankShared(), user = s.users.list.find(u => u.name === player);
  if (!user) throw new Error('Sign in to play.');
  state.users.list = [{ name: player, role: user.role }];
  state.chars = s.chars.map(c => {
    const copy = { ...c, notes: '', img: '' };
    delete copy.battleGif;
    return copy;
  });
  state.game.battle = s.game.battle;
  state.rules = s.rules;
  state.world.bounties=s.world.bounties||[];
  state.world.deepest = s.world.deepest;
  state.world.layer = s.world.layer;
  const room = s.game.battle?.room, d = s.dungeon;
  if (room?.world && s.world.area[room.world]) state.world.area[room.world] = { kind: 'battle', text: '', roll: 0 };
  if (room?.pos && d.map?.cells[room.pos]) {
    state.dungeon = { state: d.state, floor: d.floor, name: d.name, lvl: d.lvl, map: {
      w: d.map.w, h: d.map.h, cells: { [room.pos]: { t: d.map.cells[room.pos].t } }, pos: room.pos, edges: {},
    } };
  }
  return state;
}

export function adjudicate(input: Shared, action: Action) {
  const player = input.users.list[0].name;
  return produce(input, s => simulate(s, player, () => {
    const b = s.game.battle;
    if (b?.surge && !b.result) throw Error('Wait for the DM to resume phase two.');
    if (b?.paused) throw new Error('Battle paused by the DM.');
    if (action.kind === 'bag') {
      const c = s.chars.find(x => x.id === action.actor);
      if (!c || !canEdit(c) || c.items[action.index]?.name !== action.name) throw new Error('Check your bag again.');
      if (b && !b.result) throw new Error('Use items on your turn in Battle.');
      const f = defOf(c.items[action.index])?.fx;
      if (!f || !(f.heal || f.revive || f.pp || f.cure || f.teamHeal)) throw new Error('Choose a recovery item.');
      const r = applyItem(c, action.index, null, false);
      if (!r?.ok) throw new Error(r?.msg || 'Item unavailable.');
      addLog(r.msg, 'item');
      return;
    }
    if (!b || b.result) throw new Error('Battle ended.');
    if (b.phase==='intro' && b.entrance) throw Error('Wait for the DM to open initiative.');
    if (action.kind === 'initiative') {
      const o = b.order.find(x => x.id === action.actor);
      if (!o?.wait || !controls(o) || b.phase !== 'intro' || (s.rules.ownDice && !isDM())) throw new Error('Initiative unavailable.');
      chooseInit(action.actor, false);
      return;
    }
    if(action.kind==='plan'){
      const o=b.order.find(y=>y.id===action.actor && y.ref==='pc'), x=bGet(o);
      if(b.phase!=='fight'||!o||!x||isOut(x)||!controls(o))throw Error('Choose your own active hero.');
      const standing=s.chars.filter(c=>!isOut(c)&&b.order.some(y=>y.id===c.id));
      prepare(b,x,action.plan,standing);
      const choice=Object.hasOwn(terrain,action.plan)?terrain[action.plan as Feature][0]:action.plan;
      blog(nameOf(x)+' chose '+choice+'.');
      return;
    }
    const cur = b.order[b.turn], a = bGet(cur);
    if (b.phase !== 'fight' || !a || a.id !== action.actor || !controls(cur) || isOut(a)) throw new Error('Check whose turn it is.');
    const t = bGet(b.order.find(x => x.id === action.target));
    const hero = cur.ref === 'pc' ? a as Char : null;
    const forced = b.charge?.[a.id]?.move || b.lock?.[a.id]?.move;
    if (forced && action.kind !== 'auto' && action.kind !== 'skip' && (action.kind !== 'move' || action.name !== forced)) throw new Error('Finish the current move.');
    switch (action.kind) {
      case 'auto':
        if (!isDM() || hero) throw new Error('Only the DM can run enemy turns.');
        autoTurn();
        return;
      case 'ability':
        triggerAbility(a, t);
        return;
      case 'assist':
        if (!hero || !hero.assists[action.index] || hero.assists[action.index].used) throw new Error('Assist unavailable.');
        callAssist(hero, action.index, t);
        return;
      case 'item': {
        const it = hero && usableBag(hero).find(([, i]) => i === action.index)?.[0];
        if (!hero || !it || it.name !== action.name || it.qty < 1) throw new Error('Check your bag again.');
        if (defOf(it)?.fx.summon) { summonFriend(hero, action.index); break; }
        const before = s.chars.map(c => c.hpCur);
        const r = applyItem(hero, action.index, t || a, true);
        if (!r?.ok) throw new Error(r?.msg || 'Item unavailable.');
        blog(r.msg);
        const restored = s.chars.filter((c, i) => c.hpCur > before[i]);
        if (restored.length) {
          healed(b,a,restored.reduce((n,c)=>n+c.hpCur-before[s.chars.indexOf(c)],0));
          const first = restored[0];
          b.last = { id: uid(), actorId: a.id, actor: nameOf(a), actorSide: 'team', move: it.name, moveType: 'grass',
            target: restored.map(nameOf).join(', '), status: true, heal: first.hpCur - before[s.chars.indexOf(first)],
            healedById: Object.fromEntries(restored.map(c => [c.id, c.hpCur - before[s.chars.indexOf(c)]])), save: r.msg };
        }
        break;
      }
      case 'move':
      case 'struggle': {
        if (!t || isOut(t)) throw new Error('Select a standing target.');
        const moves = hero ? equippedOf(hero) : a.moves;
        if (action.kind === 'struggle' && moves.some(m => m.dice && (m.ppMax == null || m.ppCur > 0))) throw new Error('You still have moves.');
        const mv = action.kind === 'move' ? moves.find(m => m.name === action.name) : struggle();
        if (!mv) throw new Error('Move is not equipped.');
        const bonus = !!hero && !!moveTraits(mv).quick;
        if (bonus && b.flags?.[a.id]?.quickUsed) throw new Error('One bonus move per turn.');
        const manual = action.kind === 'move' ? action.manual : undefined;
        if (manual && !isDM()) throw new Error('Only the DM can enter dice.');
        if (!resolveMove(a, mv, t, manual, bonus)) throw new Error('Out of PP.');
        if (bonus) { checkEnd(); beginSurges(); return; }
        break;
      }
      case 'skip': break;
      default: throw new Error('Unknown action.');
    }
    checkEnd();
    nextTurn();
  }));
}
