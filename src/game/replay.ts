import type { Battle, Replay, Shared } from './types';

// Save display data only. Replaying an action must never rerun combat or award loot.
export function recordBattle(prev: Battle | null, game: Shared['game'], chars: Shared['chars']) {
  const b = game.battle;
  if (!b || b.phase !== 'fight') return;
  const same = prev?.id === b.id;
  const a = b.last && (!same || b.last.id !== prev.last?.id) ? b.last : null;
  const start = !same || prev.phase === 'intro';
  const ended = b.result && (!same || !prev.result);
  const event = b.log[0] && b.log[0] !== prev?.log[0];
  if (!start && !a && !ended && !event) return;
  const list = game.replays ??= [];
  let tape: Replay = list[0];
  if (tape?.id !== b.id) {
    tape = { id: b.id, foes: b.enemies.filter(e => e.side !== 'npc').map(e => e.name).join(', ') || 'Encounter', frames: [], skipped: 0, result: null };
    list.unshift(tape);
    if (list.length > 3) list.pop();
  }
  const round = same && a ? prev.round : b.round;
  if (start) tape.frames.push({ round, title: 'Initiative', detail: b.order.map(o => {
    const pc = chars.find(c => c.id === o.id);
    const name = pc?.nickname || pc?.species || b.enemies.find(e => e.id === o.id)?.name || 'Fighter';
    return name + ' (' + o.init + ')';
  }).join(' → ') });
  if (a) {
    const detail = [
      a.d20 != null && 'd20 · ' + a.d20, a.total != null && 'Total ' + a.total,
      a.crit ? 'Critical hit' : a.hit === false ? 'Miss' : a.hit ? 'Hit' : '',
      a.dmg != null && a.dmg + ' damage', a.heal ? '+' + a.heal + ' HP' : '', a.ko && 'Knockout',
      a.save, a.lines?.join(' · '), a.extra,
    ].filter(Boolean).join('  ·  ');
    tape.frames.push({ round, title: a.actor + ' · ' + a.move + (a.target ? ' → ' + a.target : ''), detail: (detail || b.log[0] || a.moveType).slice(0, 600),
      ...(a.hpLeft != null && a.hpMax ? { hp: a.hpLeft, max: a.hpMax } : {}) });
  } else if (event && !start && !ended) {
    tape.frames.push({ round, title: 'Battle update', detail: b.log[0].slice(0, 600) });
  }
  if(!ended && b.surge && !prev?.surge){
    const names=b.enemies.filter(e=>b.surge!.ids.includes(e.id)).map(e=>e.name);
    tape.frames.push({round,title:'Phase II · Shadow Surge',detail:names.join(', ')+' gained +2 base damage.'});
  }
  if((b.brokenAuras?.length||0)>(prev?.brokenAuras?.length||0)){
    tape.frames.push({round,title:'Aura broken',detail:'Team Burst removed the Shadow Surge damage bonus.'});
  }
  if (ended) {
    tape.result = b.result;
    if(b.totals)tape.totals=b.totals;
    tape.frames.push({ round: b.round, title: b.result === 'win' ? 'Victory' : 'Defeat', detail: b.xp?.map(x => x.n + ' +' + x.g + ' XP').join(' · ') || b.log[0] || '' });
  }
  while (tape.frames.length > 60) { tape.frames.shift(); tape.skipped++; }
}
