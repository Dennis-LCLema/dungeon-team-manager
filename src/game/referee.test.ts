import { describe, expect, it } from 'vitest';
import worker from '../../worker/ai-relay.js';
import { combatState, adjudicate, type Action } from './referee';
import { blankShared, simulate } from './store';
import { createChar, addItemTo, toTableMove } from './rules';
import { buildEnemy, startBattle } from './battle';
import { getMove } from './dex';
import { ITEM_BY_ID } from './data';

function fixture() {
  const s = blankShared();
  simulate(s, 'Dennis', () => {
    const c = createChar('Riolu', 'River', 'Luis', 3);
    c.hpCur = 2;
    c.notes = 'private';
    c.moves = [toTableMove(getMove('recover'))];
    c.equipped = ['recover'];
    addItemTo(c.items, ITEM_BY_ID.sitrus, 1);
    s.chars = [c];
    startBattle([c.id], [buildEnemy('Zubat', 3, false, 'enemy')], null, 'normal');
    const b = s.game.battle!;
    b.phase = 'fight';
    b.turn = b.order.findIndex(o => o.id === c.id);
  });
  return combatState(s, 'Luis');
}

it('keeps custom battle GIFs out of combat requests',()=>{
  const s=fixture();
  s.chars[0].battleGif='data:image/gif;base64,test';
  expect(combatState(s,'Luis').chars[0].battleGif).toBeUndefined();
  expect(s.chars[0].battleGif).toBeTruthy();
});

const env = { GAME_CODE: 'local-test', ANTHROPIC_API_KEY: 'unused' };
const post = (input: ReturnType<typeof fixture>, action: Action, code = env.GAME_CODE) => worker.fetch(new Request('https://example.org/play', {
  method: 'POST', headers: { Origin: 'https://dennis-lclema.github.io' }, body: JSON.stringify({ input, action, code }),
}), env);

describe('Cloudflare referee', () => {
  it('exercises the health probe without game data', async () => {
    const r = await worker.fetch(new Request('https://example.org/health'), env);
    expect(await r.json()).toEqual({ ok: true, recovery: true, version: 'referee-1' });
  });

  it('rolls initiative only for the owner and only once', () => {
    const s = fixture(), c = s.chars[0], b = s.game.battle!;
    b.phase = 'intro';
    b.order[b.turn].wait = true;
    const action: Action = { kind: 'initiative', actor: c.id };
    const r = adjudicate(s, action);
    const entry = r.game.battle!.order.find(o => o.id === c.id)!;
    expect(entry.r1).toBeGreaterThan(0);
    expect(entry.r1).toBeLessThanOrEqual(20);
    expect(() => adjudicate(r, action)).toThrow(/Initiative/);
    expect(() => adjudicate({ ...s, users: { list: [{ name: 'Juan', role: 'player' }] } }, action)).toThrow(/Initiative/);
  });

  it('checks the game code and spends an owned item exactly once', async () => {
    const s = fixture(), c = s.chars[0];
    const action: Action = { kind: 'item', actor: c.id, target: c.id, index: 0, name: c.items[0].name };
    expect(JSON.stringify(s)).not.toContain('private');
    expect((await post(s, action, 'invalid')).status).toBe(403);
    const response = await post(s, action);
    const { result } = await response.json();
    expect(response.status).toBe(200);
    expect(result.chars[0].hpCur).toBeGreaterThan(2);
    expect(result.chars[0].items).toHaveLength(0);
    expect(result.game.battle.last.heal).toBeGreaterThan(0);
    expect((await post(result, action)).status).toBe(400);
    expect(c.hpCur).toBe(2);
  });

  it('restores HP using a skill, spends PP and rejects invented moves and manual numbers', () => {
    const s = fixture(), c = s.chars[0], action: Action = { actor: c.id, target: c.id, kind: 'move', name: 'recover' };
    c.moves[0].ppMax = c.moves[0].ppCur = 2;
    const r = adjudicate(s, action);
    expect(r.chars[0].hpCur).toBeGreaterThan(2);
    expect(r.chars[0].moves[0].ppCur).toBe(1);
    expect(() => adjudicate(s, { ...action, name: 'unknown' })).toThrow(/equipped/);
    expect(() => adjudicate(s, { ...action, manual: { d20: 20 } })).toThrow(/DM/);
    c.moves[0].ppCur = 0;
    expect(() => adjudicate(s, action)).toThrow(/PP/);
  });

  it('revives a fainted teammate with one item and leaves the original battle untouched', () => {
    const s = fixture(), c = s.chars[0], ally = createChar('Abra', 'Sky', 'Juan', 3);
    addItemTo(c.items, ITEM_BY_ID.revive, 1);
    ally.hpCur = 0;
    s.chars.push(ally);
    const b = s.game.battle!;
    b.order.push({ ...b.order[b.turn], id: ally.id });
    const r = adjudicate(s, { kind: 'item', actor: c.id, target: ally.id, index: 1, name: 'Revive' });
    expect(r.chars[1].hpCur).toBeGreaterThan(0);
    expect(r.chars[0].items).toHaveLength(1);
    expect(s.chars[1].hpCur).toBe(0);
  });

  it('rejects bag shortcuts during combat and allows recovery outside it', () => {
    const s = fixture(), c = s.chars[0], action: Action = { kind: 'bag', actor: c.id, index: 0, name: c.items[0].name };
    expect(() => adjudicate(s, action)).toThrow(/turn/);
    s.game.battle = null;
    const r = adjudicate(s, action);
    expect(r.chars[0].hpCur).toBeGreaterThan(2);
    expect(() => adjudicate(r, action)).toThrow(/bag/);
    s.users = { list: [{ name: 'Juan', role: 'player' }] };
    expect(() => adjudicate(s, action)).toThrow(/bag/);
  });
});
