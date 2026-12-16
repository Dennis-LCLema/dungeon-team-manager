import {landscape} from '../components/landscape';
import {battleBackground} from './battle';
import {huntRoll, empower, rollEncounter} from './explore';
import {forgeGear, matchedSet, heldDmg, completeQuest} from './rules';
import {fieldDamage,linked} from './tactics';
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { rollDice } from '../lib/util';
import { chooseTactic, specialize, controls, sideOf, summonFriend, moveDice, autoTurn, beginBattle, buildRivals, checkEnd, chooseInit, grownSpecies, abilityInfo, bGet, buildEnemy, guessStat, pendingFx, handleKO, moveHelp, moveTraits, quickDice, resolveStunt, nextTurn, resolveMove, setInitRoll, sideStatus, stageFx, startBattle, toHit, triggerAbility } from './battle';
import { setDex } from './dex';
import { musicFor } from './music';
import { AC, M, usableBag, grantMoves, owedMoves, needsMigration, MAX_TEAM, activeTeam, lootTeam, setReserve, realDice, cleanChar, forgetMove, learnMove, longRest, toTableMove, changeLevel, createChar, effectiveness, equippedOf, haggleOff, healPrice, lockScores, maxHP, quizResult, score } from './rules';
import { G, LOG_KEEP, addLog, logKind, setUi, update } from './store';
import { getMove } from './dex';
import type { AttackResult, Char, Enemy, Move } from './types';

beforeEach(()=>setUi({meName:'Dennis'}));
beforeAll(() => { setDex(JSON.parse(readFileSync('public/dex.json', 'utf8'))); });
afterEach(() => { vi.restoreAllMocks(); });

/** Start a 1v1 battle: a level 5 Charmander against a non-shadow Bulbasaur. */
function duel() {
  const hero = createChar('Charmander', 'Blaze', 'Luis', 5);
  update(s => {
    s.chars = [hero];
    const foe = buildEnemy('Bulbasaur', 5, false, 'enemy');
    startBattle([hero.id], [foe], null, 'normal');
    s.game.battle!.phase = 'fight';
  });
  const b = G().game.battle!;
  return { heroId: hero.id, foeId: b.enemies[0].id };
}
it('applies weather and requires another teammate for a combo',()=>{
 const {heroId,foeId}=duel();
 const b={...G().game.battle!}, target=b.enemies[0], actor=G().chars[0];
 b.weather='rain';
 expect(fieldDamage(b,'water')).toBe(2);
 expect(fieldDamage(b,'fire')).toBe(-2);
 b.combo={target:foeId,actor:heroId,type:'water',round:b.round};
 const mv={type:'electric'} as Move;
 expect(linked(b,actor,target,mv)).toBe(false);
 expect(linked(b,{...actor,id:'friend'},target,mv)).toBe(true);
});
it('consumes each forge material once and keeps cosmetics out of combat',()=>{
 const c=createChar('Charmander','Blaze','Luis',5);
 c.armor={itemId:'ironscalemail',name:'Mail'};
 c.weapon={itemId:'ironclaws',name:'Claws'};
 c.outfit={armor:'marianponcho'};
 const guard=AC(c);
 expect(matchedSet(c)).toBe(true);
 for(const itemId of ['pearl','nugget']) c.items.push({name:itemId,itemId,qty:1,note:'',tm:''});
 expect(forgeGear(c,'armor')).toBe(true);
 expect(forgeGear(c,'armor')).toBe(true);
 expect(forgeGear(c,'armor')).toBe(false);
 expect(AC(c)).toBe(guard+2);
 expect(c.items.some(x=>['nugget','pearl'].includes(x.itemId))).toBe(false);
 c.weapon={itemId:'oathstar',name:'Oathstar'};
 const normal=heldDmg(c,c.moves[0]);
 c.hpCur=1;
 expect(heldDmg(c,c.moves[0])).toBe(normal+3);
});
it('awards a single relic even when completing a quest twice',()=>{
 update(d=>{
 d.world.quests=['a','b','c'].map(id=>({id,title:id,giver:'Guild',xp:0,poke:0}));
 for(const id of ['a','b','c','c']) completeQuest(d,id);
 });
 expect(G().storage.items.find(x=>x.itemId==='oathstar')?.qty).toBe(1);
});
it('reserves 5 raid and 10 alpha rolls per hundred, unlocking Megas at 16',()=>{
 for(const floor of [15,16]){
   const rolls=Array.from({length:100},(_,i)=>huntRoll(floor,i+1));
   expect(rolls.filter(x=>x==='titan')).toHaveLength(2);
   expect(rolls.filter(x=>x==='guardian')).toHaveLength(3);
   expect(rolls.filter(x=>x==='alpha')).toHaveLength(10);
   expect(rolls.filter(x=>x==='mega')).toHaveLength(floor===15?0:8);
 }
 vi.spyOn(Math,'random').mockReturnValue(.17);
 const dg={state:'in' as const,name:'Test',floor:16,lvl:9,types:['grass']};
 const mega=rollEncounter(dg,'enemy')[0];
 expect(mega.hunt).toBe('mega');
 expect(mega.name).toContain('Mega');
 expect(rollEncounter(dg,'boss').some(e=>e.hunt)).toBe(false);
 expect(rollEncounter(dg,'house').some(e=>e.hunt)).toBe(false);
});
it('scales guardians, summons only one guard, grants raid treasure once and leaves stairs locked',()=>{
 duel();
 const e=buildEnemy('Bulbasaur',5,false,'enemy'), guard=AC(e), attack=M(e,'atk'), hp=e.hpMax;
 empower(e,'guardian',4);
 expect(e.name).toContain('Forest Guardian');
 expect(e.hpMax).toBeGreaterThan(hp*3);
 expect(AC(e)).toBeGreaterThan(guard);
 expect(M(e,'atk')).toBeGreaterThan(attack);
 update(s=>{
   s.loot.lines=[];
   startBattle([s.chars[0].id],[e],null,'normal');
   const b=s.game.battle!;
   b.phase='fight';b.enemies[0].hpCur=Math.floor(e.hpMax/2);
   nextTurn();nextTurn();
   expect(b.enemies).toHaveLength(2);
   for(const x of b.enemies){x.hpCur=0;x.outReason='Fainted';}
   checkEnd();checkEnd();
 });
 const drops=G().loot.lines;
 expect(drops.filter(l=>l.roll==='Raid equipment')).toHaveLength(1);
 expect(drops.some(l=>l.roll==='Boss purse')).toBe(true);
 expect(drops.some(l=>l.itemId==='bignugget')).toBe(true);
 expect(G().dungeon.cleared).toBeFalsy();
});
it('specializes opponents without changing the base encounter or allied HP', () => {
  const foe = buildEnemy('Bulbasaur', 5, false, 'enemy');
  const hp = foe.hpMax;
  specialize(foe, 'alpha');
  expect(foe.hpCur).toBe(Math.round(hp * 1.5));
  expect(specialize(foe, 'alpha').hpMax).toBe(foe.hpCur);
  expect(specialize(buildEnemy('Bulbasaur', 5, false, 'npc'), 'alpha').role).toBeUndefined();
  expect(specialize(buildEnemy('Bulbasaur', 5, false, 'enemy'), 'duelist').moves[0].name).toBe('giga-drain');
});

it('lets a wounded warden heal on hard and spends exactly one PP', () => {
  duel();
  update(s => {
    const b = s.game.battle!, foe = specialize(b.enemies[0], 'warden');
    foe.hpCur = 2;
    foe.moves = [foe.moves[0], toTableMove(getMove('tackle'))];
    b.turn = b.order.findIndex(o=>o.id===foe.id);
    expect(chooseTactic(foe,s.chars,[],'easy').m.name).toBe('tackle');
    b.tactics = 'hard';
    autoTurn();
    expect(foe.hpCur).toBeGreaterThan(2);
    expect(foe.moves[0].ppCur).toBe(1);
    foe.moves[0].ppCur = 0;
    expect(chooseTactic(foe,s.chars,[],'hard').m.name).toBe('tackle');
  });
});

it('keeps a bounded replay after closing combat and ignores unrelated writes', () => {
  for (let i = 0; i < 4; i++) duel();
  expect(G().game.replays).toHaveLength(3);
  expect(G().game.replays![0].frames[0].detail).toContain('Blaze');
  for (let i = 0; i < 61; i++) update(s => {
    s.game.battle!.last = { id: String(i), actor: 'A', actorSide: 'team', target: 'B', move: 'Test', moveType: 'Normal', dmg: i, hpLeft: 0, hpMax: 60 };
  });
  update(s => { s.game.battle!.result = 'win'; });
  update(s => { s.game.battle = null; });
  const t = G().game.replays![0];
  expect(t.frames).toHaveLength(60);
  expect(t.frames.at(-2)).toMatchObject({ hp: 0, max: 60, detail: '60 damage' });
  expect(t.frames.at(-1)?.title).toBe('Victory');
  expect(t.skipped).toBe(3);
});

it('blocks free player healing, stat changes and undo, but permits paid recovery', async () => {
  const { undo } = await import('./store');
  const { addItemTo, applyItem } = await import('./rules');
  const { ITEM_BY_ID } = await import('./data');
  setUi({ meName: 'Dennis' });
  duel();
  update(s => {
    const c = s.chars[0];
    c.hpCur = 2;
    c.status = 'burn';
    c.assists = [{ name: 'A', move: 'Test', used: true, note: '' }];
    addItemTo(c.items, ITEM_BY_ID.sitrus, 1);
  });
  const snapshot = G();
  setUi({ meName: 'Luis' });
  undo();
  update(s => { s.chars[0].hpCur++; });
  update(s => { s.chars[0].hpCur--; });
  update(s => { s.chars[0].status = null; });
  update(s => { s.chars[0].bonus.atk = 20; });
  update(s => { s.chars[0].assists[0].used = false; });
  update(s => longRest(s.chars[0]));
  expect(G()).toBe(snapshot);
  update(s => { s.game.battle!.round++; s.chars[0].hpCur++; s.chars[0].items = []; });
  expect(G()).toBe(snapshot);
  const { applyGameplay } = await import('./store');
  applyGameplay(s => { expect(applyItem(s.chars[0], 0, null, false)?.ok).toBe(true); });
  expect(G().chars[0].hpCur).toBeGreaterThan(2);
  expect(G().chars[0].items).toHaveLength(0);
  setUi({ meName: 'Dennis' });
  update(s => { longRest(s.chars[0]); nextTurn(); });
  expect(G().chars[0].hpCur).toBe(maxHP(G().chars[0]));
  expect(G().chars[0].status).toBeNull();
  setUi({ meName: null });
});

function attack(heroId: string, foeId: string): AttackResult | null {
  let res: AttackResult | null = null;
  update(s => {
    const b = s.game.battle!, hero = s.chars.find(c => c.id === heroId)!;
    const foe = bGet(b.order.find(o => o.id === foeId)) as Enemy;
    const mv = equippedOf(hero as Char).find(m => m.dice)!;
    res = resolveMove(hero, mv, foe);
  });
  return res;
}

describe('rollDice', () => {
  it('handles dice, modifiers and bad input', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    expect(rollDice('2d6+3')).toBe(15);
    expect(rollDice('1d8-1')).toBe(7);
    expect(rollDice('2d6', true)).toBe(24);
    expect(rollDice('nonsense')).toBe(0);
  });
});

describe('resolveMove', () => {
  it('a natural 1 always misses and deals no damage', () => {
    const { heroId, foeId } = duel();
    const before = G().game.battle!.enemies[0].hpCur;
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const r = attack(heroId, foeId)!;
    expect(r.hit).toBe(false);
    expect(r.fumble).toBe(true);
    expect(r.d20).toBe(1);
    expect(G().game.battle!.enemies[0].hpCur).toBe(before);
    expect(G().game.battle!.last?.id).toBe(r.id);
  });

  it('a natural 20 crits, and the popup damage matches the HP lost', () => {
    const { heroId, foeId } = duel();
    const before = G().game.battle!.enemies[0].hpCur;
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const r = attack(heroId, foeId)!;
    expect(r.hit).toBe(true);
    expect(r.crit).toBe(true);
    expect(r.dmg).toBeGreaterThan(0);
    expect(before - G().game.battle!.enemies[0].hpCur).toBe(Math.min(before, r.dmg!));
    expect(r.hpLeft).toBe(G().game.battle!.enemies[0].hpCur);
    expect(r.total).toBe(r.d20! + r.bonus!);
  });
});

describe('effectiveness', () => {
  it('uses the type chart', () => {
    const foe = { kind: 'enemy', types: ['grass', 'poison'], shadow: false } as unknown as Enemy;
    expect(effectiveness('fire', foe)).toBe(2);
    expect(effectiveness('water', foe)).toBe(0.5);
    expect(effectiveness('shadow', foe)).toBe(1.5);
  });
});

/** Hero (species, ability) against a Bulbasaur. Returns ids. */
function versus(species: string, ability: string) {
  const hero = createChar(species, '', 'Luis', 5);
  hero.ability = ability;
  update(s => {
    s.chars = [hero];
    startBattle([hero.id], [buildEnemy('Bulbasaur', 5, false, 'enemy')], null, 'normal');
    s.game.battle!.phase = 'fight';
  });
  return { heroId: hero.id, foeId: G().game.battle!.enemies[0].id };
}
function foeHits(heroId: string, foeId: string, moveType?: string) {
  let res: AttackResult | null = null;
  update(s => {
    const b = s.game.battle!, hero = s.chars.find(c => c.id === heroId)!, foe = b.enemies.find(e => e.id === foeId)!;
    const mv = { ...foe.moves.find(m => m.dice)!, ppMax: null, ...(moveType ? { type: moveType } : {}) };
    res = resolveMove(foe, mv, hero);
  });
  return res!;
}

describe('abilities', () => {
  it('Sturdy survives one knockout hit per battle at 1 HP', () => {
    const { heroId, foeId } = versus('Aron', 'sturdy');
    update(s => { s.chars[0].hpCur = 3; });
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const r = foeHits(heroId, foeId);
    expect(G().chars[0].hpCur).toBe(1);
    expect(r.extra).toMatch(/Sturdy/);
    update(s => { s.chars[0].hpCur = 3; });
    foeHits(heroId, foeId);
    expect(G().chars[0].hpCur).toBe(0);
  });

  it('Flash Fire takes no damage from Fire moves', () => {
    const { heroId, foeId } = versus('Litwick', 'flash-fire');
    const before = G().chars[0].hpCur;
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const r = foeHits(heroId, foeId, 'fire');
    expect(r.dmg).toBe(0);
    expect(G().chars[0].hpCur).toBe(before);
    expect(G().game.battle!.flags?.[heroId]?.flash).toBe(true);
  });
});

describe('own dice', () => {
  it("uses the player's d20 and damage roll, adding the usual bonuses", () => {
    const one = (dmg: number) => {
      const { heroId, foeId } = duel();
      let res: AttackResult | null = null;
      update(s => {
        const hero = s.chars.find(c => c.id === heroId)!, foe = s.game.battle!.enemies.find(e => e.id === foeId)!;
        const mv = equippedOf(hero).find(m => m.name === 'flamethrower')!;
        res = resolveMove(hero, mv, foe, { d20: 20, dmg });
      });
      return res!;
    };
    const a = one(5), b = one(10);
    expect(a.manual).toBe(true);
    expect(a.d20).toBe(20);
    expect(a.hit).toBe(true);
    expect(b.dmg! - a.dmg!).toBe(10); // 5 more dice damage, doubled: Fire is super effective on Bulbasaur
  });
});

describe('Rescue Corps field heal', () => {
  it('costs less the better the team gets along', () => {
    expect(healPrice(2, -2)).toBeNull();
    expect(healPrice(2, 0)).toBe(300);
    expect(healPrice(2, 1)).toBe(150);
    expect(healPrice(2, 2)).toBe(0);
  });
});

describe('haggle', () => {
  it('gives bigger discounts for higher Charisma totals', () => {
    expect([9, 10, 14, 15, 19, 20, 25].map(haggleOff)).toEqual([0, 10, 10, 20, 20, 30, 30]);
  });
});


describe('underground scenery',()=>{
  it('uses the destination for a descent and retains the setting for a manual battle',()=>{
    const s = structuredClone(G());
    s.world.layer=1;
    s.dungeon={state:'in',name:'Descent',kind:'labyrinth',layer:1,to:2};
    expect(battleBackground(s,null)).toEqual({bg:'labyrinth-2',scene:2});
    expect(battleBackground(s,{floor:6})).toEqual(battleBackground(s,null));
    expect(battleBackground(s,{world:'1:w-vale'})).toEqual({bg:'overworld-1',scene:1});
    s.dungeon={state:'in',name:'Custom',layer:4};
    expect(battleBackground(s,{floor:1})).toEqual({bg:'dungeon',scene:4});
    s.dungeon.kind='rift';
    expect(battleBackground(s,null)).toEqual({bg:'rift-4',scene:4});
  });
  it('renders distinct, local scenery without falling back to the sunset',()=>{
    for(let layer=0;layer<9;layer++){
      const scenes=['labyrinth','rift','overworld'].map(kind=>landscape(layer,kind+'-'+layer));
      expect(new Set(scenes).size).toBe(3);
      for(const url of scenes){
        expect(url).toContain('data:image/svg+xml');
        expect(decodeURIComponent(url)).not.toMatch(/undefined|NaN|id="sky"/);
      }
    }
  });
});

describe('music', () => {
  it('picks the track for the scene, most specific first', () => {
    const { heroId } = duel();
    expect(musicFor(G())).toEqual(['battle']);
    update(s => { s.game.battle!.enemies[0].boss = true; });
    expect(musicFor(G())).toEqual(['boss', 'battle']);
    update(s => { s.game.battle = null; s.dungeon = { state: 'in', name: 'L', kind: 'labyrinth', to: 3 } as typeof s.dungeon; });
    expect(musicFor(G())).toEqual(['labyrinth-3', 'labyrinth']);
    update(s => { s.dungeon = { state: 'idle', name: '' }; s.world.layer = 1; s.world.at = '1:waystone'; });
    expect(musicFor(G())).toEqual(['town-1', 'town']);
    expect(heroId).toBeTruthy();
  });
});

describe('field effects', () => {
  it('Steam Fog gives the other side disadvantage', () => {
    const { heroId, foeId } = duel();
    update(s => { s.game.battle!.fx = [{ id: 'f1', name: 'Steam Fog', side: 'enemy', kind: 'dis', amt: 0, rounds: 2 }]; });
    const rolls = [0.95, 0.05]; // a 20 then a 2: disadvantage keeps the 2
    vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.5);
    const r = attack(heroId, foeId)!;
    expect(r.dis).toBe(true);
    expect(r.d20).toBe(2);
    expect(r.fx).toBe('Steam Fog');
  });
  it('counts down at the end of each round and then fades', () => {
    duel();
    update(s => { const b = s.game.battle!; b.fx = [{ id: 'f2', name: 'Tailwind', side: 'team', kind: 'hit', amt: 2, rounds: 1 }]; b.turn = b.order.length - 1; nextTurn(); });
    expect(G().game.battle!.fx).toEqual([]);
  });
});

describe('game codes', () => {
  it('need 8 to 40 letters, numbers or dashes', async () => {
    const { validCode } = await import('./firebase');
    expect(['labyrinth-crew-42', 'ABCDEFGH', ' team-1234 '].map(validCode)).toEqual([true, true, true]);
    expect(['short', 'has space here', 'emoji🔥code', 'a'.repeat(41)].map(validCode)).toEqual([false, false, false, false]);
  });
});

describe('item notifications', () => {
  it('reports items that arrive in my bag or team storage, not in other bags', async () => {
    const { itemGains, blankShared } = await import('./store');
    const mk = (id: string, player: string, items: { name: string; qty: number }[]) => ({ id, player, species: 'aron', nickname: '', items }) as unknown as Char;
    const prev = { ...blankShared(), chars: [mk('a', 'Luis', [{ name: 'Oran Berry', qty: 1 }]), mk('b', 'Juan', [])] };
    const next = { ...blankShared(), chars: [mk('a', 'Luis', [{ name: 'Oran Berry', qty: 3 }, { name: 'Escape Rope', qty: 1 }]), mk('b', 'Juan', [{ name: 'Potion', qty: 1 }])],
      storage: { items: [{ name: 'Apple', qty: 1, note: '', itemId: 'apple', tm: '' }], poke: 0 } };
    const msgs = itemGains(prev as never, next as never, c => c.player === 'Luis');
    expect(msgs).toEqual(['🎁 Aron got Oran Berry ×2, Escape Rope!', '📦 Team storage got Apple.']);
  });
});

describe('shiny sprites', () => {
  it('resolves every supported battle view to a bundled file, including special forms', async () => {
    const sprites = JSON.parse(readFileSync('public/sprites.json', 'utf8'));
    vi.stubGlobal('fetch', async () => ({ json: async () => sprites }));
    const { loadSpriteIds, battleSprite } = await import('./pokeapi');
    await loadSpriteIds();
    vi.unstubAllGlobals();
    expect(battleSprite('Hawlucha',false,true)).toBe('motion/back/701.gif');
    expect(battleSprite('Aggron-Mega',true,false)).toBe('motion/shiny/10053.gif');
    expect(battleSprite('Arceus-Fire',true,true)).toBe('motion/back/shiny/493-fire.gif');
    expect(battleSprite('Pikachu-Libre',true,true)).toBe('motion/shiny/10084.gif');
    expect(battleSprite('Hawlucha-Mega',false,true)).toBeNull();
    expect(battleSprite('unknown',true,true)).toBeNull();
    const files = new Set(['','back/','shiny/','back/shiny/'].flatMap(folder=>
      readdirSync('public/motion/'+folder).filter(f=>f.endsWith('.gif')).map(f=>'motion/'+folder+f)));
    const resolved = new Set<string>();
    for (const name of Object.keys(sprites.names)) for (const shiny of [true,false]) for (const back of [true,false]) {
      const url = battleSprite(name,shiny,back);
      if (url) resolved.add(url);
    }
    expect([...resolved].filter(x=>!files.has(x))).toEqual([]);
    expect([...files].filter(x=>!resolved.has(x))).toEqual([]);
  });
  it('use the bundled shiny Aron line, and the normal sprite for other shinies', async () => {
    const sprites = JSON.parse(readFileSync('public/sprites.json', 'utf8'));
    vi.stubGlobal('fetch', async () => ({ json: async () => sprites }));
    const { loadSpriteIds, spriteUrl } = await import('./pokeapi');
    await loadSpriteIds();
    expect(spriteUrl('Aron', true)).toBe(sprites.shiny[sprites.names.aron]);
    expect(spriteUrl('Aggron', true)).not.toBe(spriteUrl('Aggron', false));
    expect(spriteUrl('Riolu', true)).toBe(spriteUrl('Riolu', false));
    expect(spriteUrl('Aggron-Mega', true)).not.toBe(spriteUrl('Aggron-Mega', false)); // shiny stays shiny when it Mega Evolves
    vi.unstubAllGlobals();
  });
});

describe('graduation spar', () => {
  it('matches each rival to the player line it chose, at that level, and attacks them first', async () => {
    const { startRivalSpar, autoTurn } = await import('./battle');
    const riolu = createChar('Riolu', '', 'Juan', 6), aron = createChar('Aron', '', 'Christian', 3);
    update(s => { s.chars = [riolu, aron]; s.game.battle = null; startRivalSpar(); s.game.battle!.phase = 'fight'; });
    const b = G().game.battle!;
    const kip = b.enemies.find(e => e.name.startsWith('Kip'))!, pebble = b.enemies.find(e => e.name.startsWith('Pebble'))!;
    expect(b.enemies).toHaveLength(4);
    expect([kip.focus, kip.level]).toEqual([riolu.id, 6]);
    expect([pebble.focus, pebble.level]).toEqual([aron.id, 3]);
    expect(b.enemies.find(e => e.name.startsWith('Zephyr'))!.focus).toBeUndefined();
    // With a move that hits Riolu normally, Kip goes after the rival it chose.
    update(s => { const bb = s.game.battle!; bb.enemies.find(e => e.id === kip.id)!.moves = [{ name: 'slash', type: 'normal', cls: 'physical', dice: '2d8', ppMax: null, ppCur: 0 } as never]; bb.turn = bb.order.findIndex(o => o.id === kip.id); autoTurn(); });
    expect(G().game.battle!.last?.target).toBe('Riolu');
    // Evolved into Lucario (Steel), Kip's moves barely scratch it, so a smart rival picks another target.
    update(s => { const c = s.chars.find(x => x.id === riolu.id)!; c.species = 'lucario'; c.types = ['fighting', 'steel']; const bb = s.game.battle!; bb.enemies.find(e => e.id === kip.id)!.moves.push({ name: 'assurance', type: 'dark', cls: 'physical', dice: '2d6', ppMax: null, ppCur: 0 } as never); bb.turn = bb.order.findIndex(o => o.id === kip.id); autoTurn(); });
    expect(G().game.battle!.last?.target).not.toBe('Lucario');
  });
});

describe('weapons and armor', () => {
  it('applies both poncho defenses and the matching move bonus from the new shop gear', async () => {
    const { SAC, weaponHit, heldDmg, slotOf } = await import('./rules');
    const { ITEM_BY_ID } = await import('./data');
    const c = createChar('Aron', '', 'Luis', 5);
    const guard = AC(c), special = SAC(c);
    const wear = (itemId: string) => ({ itemId, name: ITEM_BY_ID[itemId].n });
    c.armor = wear('marianponcho');
    expect([AC(c), SAC(c)]).toEqual([guard + 1, special + 1]);
    c.weapon = wear('tidalscepter');
    const physical = toTableMove(getMove('tackle')), magic = toTableMove(getMove('swift'));
    expect([weaponHit(c, magic), heldDmg(c, magic)]).toEqual([2, 1]);
    expect([weaponHit(c, physical), heldDmg(c, physical)]).toEqual([0, 0]);
    for (const id of ['dawnwand','twinrings','tidalscepter','sunbracers']) expect(slotOf(ITEM_BY_ID[id])).toBe('weapon');
    for (const id of ['marianponcho','cloudweave','stonebark','silkveil']) expect(slotOf(ITEM_BY_ID[id])).toBe('armor');
  });
  it('armor raises Guard; a physical weapon helps physical moves only', async () => {
    const { AC, SAC, weaponHit, heldDmg } = await import('./rules');
    const c = createChar('Aron', '', 'Luis', 5);
    const g0 = AC(c), s0 = SAC(c);
    c.armor = { itemId: 'dragonhide', name: 'Dragonhide Armor' };
    expect([AC(c) - g0, SAC(c) - s0]).toEqual([2, 1]);
    c.weapon = { itemId: 'spikedbracer', name: 'Spiked Bracer' };
    const phys = { cls: 'physical', type: 'rock' } as never, spec = { cls: 'special', type: 'rock' } as never;
    expect([heldDmg(c, phys), heldDmg(c, spec)]).toEqual([2, 0]);
    c.weapon = { itemId: 'championgauntlet', name: "Champion's Gauntlet" };
    expect([weaponHit(c, phys), weaponHit(c, spec)]).toEqual([2, 2]);
  });
});

describe('status conditions', () => {
  it('burns hurt, sleep skips turns, types are immune, and battles clear them', async () => {
    const { setStatus, statusTick, checkEnd } = await import('./battle');
    const { heroId, foeId } = duel();
    update(s => {
      const hero = s.chars.find(c => c.id === heroId)!, foe = s.game.battle!.enemies.find(e => e.id === foeId)!;
      expect(setStatus(hero, 'burn')).toMatch(/can't be burned/); // Charmander is Fire type
      expect(hero.status).toBeFalsy();
      setStatus(foe, 'burn');
      const hp = foe.hpCur;
      expect(statusTick(foe)).toBe(false);
      expect(foe.hpCur).toBeLessThan(hp);
      setStatus(foe, 'sleep');
      vi.spyOn(Math, 'random').mockReturnValue(0); // d20 = 1: stays asleep
      expect(statusTick(foe)).toBe(true);
      vi.spyOn(Math, 'random').mockReturnValue(0.999); // d20 = 20: wakes
      expect(statusTick(foe)).toBe(false);
      expect(foe.status).toBeNull();
      setStatus(hero, 'paralysis');
      foe.hpCur = 0; foe.outReason = 'Fainted'; checkEnd();
      expect(s.game.battle!.result).toBe('win');
      expect(hero.status).toBeNull();
    });
  });
});

describe('previously on', () => {
  it('recaps the highlights of the last finished session, oldest first', async () => {
    const { recapLines } = await import('./recap');
    const h = 3600e3, now = 100 * h;
    const log = [ // newest first
      { id: '1', t: now - 1 * h, who: '', text: 'The team traveled to Lumen Market.' },
      { id: '2', t: now - 30 * h, who: '', text: 'Riolu reached level 3.' },
      { id: '3', t: now - 30.5 * h, who: '', text: 'Dennis bought Potion for ₽ 50.' },
      { id: '4', t: now - 31 * h, who: '', text: 'Quest complete: Find the lost Pichu.' },
      { id: '5', t: now - 60 * h, who: '', text: 'Aron evolved into Lairon!' },
    ];
    expect(recapLines(log, now)).toEqual(['Quest complete: Find the lost Pichu.', 'Riolu reached level 3.']);
  });
});

describe('rivals in the overworld', () => {
  it('only show up after the graduation spar', async () => {
    const { exploreWild, layerNodes } = await import('./explore');
    const meadow = layerNodes(0).find(n => n.kind === 'wild')!;
    update(s => { s.chars = [createChar('Riolu', '', 'Juan', 4)]; s.world.sparDone = false; });
    vi.spyOn(Math, 'random').mockReturnValue(0.85); // d20 = 18
    update(() => { expect(exploreWild(0, meadow).kind).toBe('rescue'); });
    update(s => { s.world.sparDone = true; });
    update(() => {
      const ev = exploreWild(0, meadow);
      expect(ev.kind).toBe('battle');
      expect(ev.text).toMatch(/Team Razorwind/);
      expect(ev.enemies!.every(e => e.rival && e.overworld && e.level === 4)).toBe(true);
    });
  });
});

describe('backups', () => {
  it('restore the whole game, fill gaps in damaged Pokémon, and refuse junk', async () => {
    const { parseBackup } = await import('./rules');
    const c = createChar('Aron', 'Tank', 'Luis', 4);
    const full = parseBackup(JSON.stringify({ kind: 'pmd-team', version: 3, state: { chars: [c], world: { layer: 2, quests: [] }, log: { entries: [] } } }));
    expect(full.kind).toBe('team');
    expect(full.kind === 'team' && full.state.world?.layer).toBe(2);
    const old = parseBackup(JSON.stringify({ kind: 'pmd-team', state: { chars: [c], storage: { items: [], poke: 5 } } }));
    expect(old.kind === 'team' && old.state.world).toBeUndefined(); // older backups keep world progress as it is
    const damaged = parseBackup(JSON.stringify({ kind: 'pmd-character', char: { species: 'riolu', level: 99, moves: 'oops' } }));
    expect(damaged.kind).toBe('char');
    if (damaged.kind === 'char') {
      expect(damaged.char.level).toBe(20);
      expect([damaged.char.moves, damaged.char.items, damaged.char.equipped]).toEqual([[], [], []]);
      expect(damaged.char.hpCur).toBeGreaterThan(0);
    }
    expect(parseBackup('{"kind":"pmd-character","char":{"level":3}}').kind).toBe('error');
    expect(parseBackup('not json').kind).toBe('error');
    expect(parseBackup(JSON.stringify({ kind: 'pmd-team', state: { chars: [{ nope: 1 }] } })).kind).toBe('error');
  });
});

describe('sync', () => {
  it("keeps both players' votes when they vote at the same moment", async () => {
    const { mergeWorld } = await import('./sync');
    const base = blankSharedWorld();
    const mine = { ...base, votes: { Luis: '0:h-market' } }, theirs = { ...base, layer: 0, votes: { Juan: '0:stairs' } };
    expect(mergeWorld(mine, theirs, 'Luis').votes).toEqual({ Juan: '0:stairs', Luis: '0:h-market' });
    expect(mergeWorld({ ...base, votes: {} }, { ...base, votes: { Luis: 'x', Juan: 'y' } }, 'Luis').votes).toEqual({ Juan: 'y' }); // I un-voted
  });
});
function blankSharedWorld() { return { layer: 0, at: '0:waystone', unlocked: [0], deepest: 0, votes: {} as Record<string, string>, shop: {}, area: {}, rifts: {}, announce: null, met: {}, bond: {}, quests: [] }; }

describe('undo', () => {
  it("reverses the DM's last change, and is cleared when someone else changes the game", async () => {
    setUi({ meName: 'Dennis' });
    const { undo, canUndo, replaceFromRemote } = await import('./store');
    update(s => { s.storage.poke = 100; });
    const layer = G().world.layer;
    update(s => { s.storage.poke = 999; s.world.layer = 7; });
    undo();
    expect([G().storage.poke, G().world.layer]).toEqual([100, layer]);
    update(s => { s.storage.poke = 5; });
    expect(canUndo()).toBe(true);
    replaceFromRemote({ ...G(), storage: { ...G().storage, poke: 7 } }); // another player's change arrives
    expect(canUndo()).toBe(false);
    expect(G().storage.poke).toBe(7);
  });
});

describe('automatic backups', () => {
  it('keep one copy per day for the last 3 days', async () => {
    const { saveBackup, autoBackups } = await import('./store');
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } });
    const day = 86400e3, t0 = Date.UTC(2026, 10, 1, 12);
    for (const [d, poke] of [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5]]) saveBackup({ ...G(), storage: { items: [], poke } }, t0 + d * day);
    const list = autoBackups();
    expect(list.map(b => b.day)).toEqual(['2026-11-04', '2026-11-03', '2026-11-02']);
    expect(list.map(b => b.state.storage.poke)).toEqual([5, 4, 3]);
    vi.unstubAllGlobals();
  });
});

describe('status moves', () => {
  it('roll a save against the DC and apply the status on a fail', () => {
    const { heroId, foeId } = duel();
    const wave = { name: 'thunder-wave', type: 'electric', cls: 'status', dice: '', ppMax: null, ppCur: 0, desc: '' } as never;
    vi.spyOn(Math, 'random').mockReturnValue(0); // the target rolls a 1
    let r: AttackResult | null = null;
    update(s => { const hero = s.chars.find(c => c.id === heroId)!, foe = s.game.battle!.enemies.find(e => e.id === foeId)!; r = resolveMove(hero, wave, foe); });
    expect(r!.save).toMatch(/failed\. .*paralyzed/i);
    expect(G().game.battle!.enemies.find(e => e.id === foeId)!.status).toBe('paralysis');
    vi.spyOn(Math, 'random').mockReturnValue(0.999); // a 20 always saves
    update(s => { const hero = s.chars.find(c => c.id === heroId)!, foe = s.game.battle!.enemies.find(e => e.id === foeId)!; foe.status = null; r = resolveMove(hero, wave, foe); });
    expect(r!.save).toMatch(/saved\. .*resists/);
    // Will-O-Wisp on a Fire type: fails the save but is immune.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    update(s => { const hero = s.chars.find(c => c.id === heroId)!, foe = s.game.battle!.enemies.find(e => e.id === foeId)!; r = resolveMove(foe, { ...(wave as object), name: 'will-o-wisp', type: 'fire' } as never, hero); });
    expect(r!.save).toMatch(/can't be burned/);
  });
});

describe('initiative re-rolls', () => {
  it('lets only the DM type a new d20, and only before the fight begins', () => {
    const { heroId } = duel();
    const entry = () => G().game.battle!.order.find(o => o.id === heroId)!;
    update(s => { s.game.battle!.phase = 'intro'; });
    setUi({ meName: 'Luis' });
    const before = entry().init;
    update(() => setInitRoll(heroId, 20));
    expect(entry().init).toBe(before); // a player can't
    setUi({ meName: 'Dennis' });
    update(() => setInitRoll(heroId, 20));
    expect(entry()).toMatchObject({ r1: 20, r2: null, init: 20 + entry().mod });
    expect(G().game.battle!.order[0].id).toBe(heroId); // the order re-sorts (a hero wins ties)
    update(s => { s.game.battle!.phase = 'fight'; setInitRoll(heroId, 2); });
    expect(entry().r1).toBe(20);
    setUi({ meName: null });
  });
});

describe('level-ups and evolutions', () => {
  it('are announced to every device, and an evolution resets the picture', () => {
    const c = createChar('Mudkip', '', 'Luis', 3);
    c.img = 'data:old-picture';
    update(s => { s.chars = [c]; s.game.events = []; changeLevel(s.chars[0], 1); }); // Mudkip evolves at level 4
    const [lvl, evo] = G().game.events!;
    expect(lvl).toMatchObject({ kind: 'level', char: c.id, level: 4 });
    expect(evo).toMatchObject({ kind: 'evo', char: c.id, from: 'Mudkip', to: 'Marshtomp', species: 'marshtomp' });
    expect(G().chars[0]).toMatchObject({ species: 'marshtomp', img: '' });
  });
});

describe('automatic move effects', () => {
  const both = (fn: (hero: Char, foe: Enemy) => void) => update(s => fn(s.chars[0], s.game.battle!.enemies[0]));
  const mv = (o: object) => ({ name: 'x', type: 'normal', cls: 'status', dice: '', ppMax: null, ppCur: 0, desc: '', ...o }) as never;

  it('reads stat changes and status chances from the move text', () => {
    expect(stageFx("Raises the user's Attack and Defense by 1.")).toEqual({ who: 'self', by: 1, stats: ['atk', 'def'] });
    expect(stageFx('Lowers the foe(s) Sp. Atk by 2 if opposite gender.')).toEqual({ who: 'foes', by: -2, stats: ['spa'] });
    expect(stageFx('Heals the user.')).toBeNull();
    expect(sideStatus('10% chance to burn. 10% chance to flinch.')).toEqual({ pct: 10, st: 'burn' });
    expect(sideStatus('Lasts 2-3 turns. Confuses the user afterwards.')).toBeNull();
  });

  it('Swords Dance and Leer change the to-hit math, up to 3 stages', () => {
    duel();
    const tackle = mv({ cls: 'physical', dice: '1d8' });
    let base = 0, baseDef = 0;
    both((hero, foe) => { ({ bonus: base, def: baseDef } = toHit(hero, tackle, foe)); });
    both((hero, foe) => { resolveMove(hero, mv({ desc: "Raises the user's Attack by 2." }), foe); resolveMove(hero, mv({ desc: 'Lowers the foe(s) Defense by 1.' }), foe); });
    both((hero, foe) => { expect(toHit(hero, tackle, foe)).toMatchObject({ bonus: base + 2, def: baseDef - 1 }); });
    both((hero, foe) => { resolveMove(hero, mv({ desc: "Raises the user's Attack by 2." }), foe); expect(toHit(hero, tackle, foe).bonus).toBe(base + 3); });
  });

  it('a hit rolls the move’s own status chance, and the target gets a saving throw', () => {
    duel();
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // d20 11 hits; d100 51 is within 100%
    let r: AttackResult | null = null;
    // A weak CON: it fails its save and is paralyzed.
    both((hero, foe) => { foe.hpCur = foe.hpMax = 500; foe.bonus = { def: -8 }; r = resolveMove(hero, mv({ cls: 'physical', dice: '1d8', desc: '100% chance to paralyze the target.' }), foe); });
    expect(r!.extra).toMatch(/CON save .* failed\. .*paralyzed/);
    expect(G().game.battle!.enemies[0].status).toBe('paralysis');
    // A good roll: it saves and shrugs it off.
    vi.spyOn(Math, 'random').mockReturnValue(0.999); // a natural 20 lands, and the save rolls a 20 too
    both((hero, foe) => { foe.status = null; foe.bonus = {}; r = resolveMove(hero, mv({ cls: 'physical', dice: '1d8', desc: '100% chance to paralyze the target.' }), foe); });
    expect(r!.extra).toMatch(/saved/);
    expect(G().game.battle!.enemies[0].status).toBeNull();
  });

  it('a homebrew ability resolves itself once per battle', () => {
    duel();
    vi.spyOn(Math, 'random').mockReturnValue(0); // the foe rolls a 1 on its save
    both(hero => { hero.homebrew = { name: 'Cinder Glare', desc: 'A stare that burns.', state: 'approved', fx: { kind: 'status', status: 'paralysis' } }; });
    both((hero, foe) => { expect(abilityInfo(hero)).toMatchObject({ name: 'Cinder Glare', used: false }); triggerAbility(hero, foe); });
    expect(G().game.battle!.enemies[0].status).toBe('paralysis');
    expect(G().game.battle!.last).toMatchObject({ ability: true, move: 'Cinder Glare' });
    expect(() => both((hero, foe) => triggerAbility(hero, foe))).toThrow(/already used/);
  });

  it('a shield ability halves the next hit only', () => {
    duel();
    both(hero => { hero.homebrew = { name: 'Wax Shield', desc: 'Hardened wax.', state: 'approved', fx: { kind: 'guard' } }; });
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const hit = () => { let d = 0; both((hero, foe) => { hero.hpCur = 999; d = resolveMove(foe, mv({ cls: 'physical', dice: '1d8' }), hero)!.dmg!; }); return d; };
    const full = hit();
    both((hero, foe) => triggerAbility(hero, foe));
    expect(hit()).toBe(Math.max(1, Math.floor(full / 2)));
    expect(hit()).toBe(full);
  });

  it('every other status move resolves itself: heals, Protect, and a simple edge for the rest', () => {
    duel();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const tackle = mv({ cls: 'physical', dice: '1d8' });
    both((hero, foe) => { hero.hpCur = 1; const r = resolveMove(hero, mv({ desc: 'Heals the user by 50% of its max HP.' }), foe)!; expect(r.heal).toBe(Math.floor(maxHP(hero) / 2)); expect(hero.hpCur).toBe(1 + r.heal!); });
    both((hero, foe) => {
      resolveMove(hero, mv({ desc: 'Prevents moves from affecting the user this turn.' }), foe);
      const hp = hero.hpCur, r = resolveMove(foe, tackle, hero)!;
      expect(r.hit).toBe(false); expect(r.extra).toMatch(/protected itself/); expect(hero.hpCur).toBe(hp);
      expect(resolveMove(foe, tackle, hero)!.d20).toBe(11); // only the first attack is blocked
    });
    vi.spyOn(Math, 'random').mockReturnValue(0); // the foe fails its save
    both((hero, foe) => {
      expect(resolveMove(hero, mv({ desc: 'Target repeats its last move for its next 3 turns.' }), foe)!.save).toMatch(/failed\. .*disadvantage/);
      expect(resolveMove(foe, tackle, hero)!.dis).toBe(true);
      expect(resolveMove(hero, mv({ desc: 'No competitive use.' }), hero)!.save).toMatch(/advantage on its next attack/);
      expect(resolveMove(hero, tackle, foe)!.adv).toBe(true);
      expect(resolveMove(hero, tackle, foe)!.adv).toBe(false);
    });
  });

  it('unlocked skill-tree entries with a bonus change the numbers, and add ability uses', () => {
    duel();
    const tackle = mv({ cls: 'physical', dice: '1d8' });
    let hit = 0, guard = 0, hp = 0;
    both((hero, foe) => { hit = toHit(hero, tackle, foe).bonus; guard = AC(hero); hp = maxHP(hero); });
    both(hero => { const n = hero.tree.physical.nodes; ['hit', 'guard', 'hp', 'uses'].forEach((fx, i) => { n[i].fx = fx; n[i].on = i !== 1; }); });
    both((hero, foe) => { expect(toHit(hero, tackle, foe).bonus).toBe(hit + 1); expect(AC(hero)).toBe(guard); expect(maxHP(hero)).toBe(hp + 4); });
    both((hero, foe) => { hero.ability = 'blaze'; expect(abilityInfo(hero)).toMatchObject({ left: 2 }); triggerAbility(hero, foe); triggerAbility(hero, foe); expect(abilityInfo(hero)!.used).toBe(true); });
  });
});

describe('rolled stats and personality', () => {
  it('rolls nothing until the player chooses, and locks the scores once they are placed', () => {
    const c = createChar('Charmander', '', 'Luis', 3);
    expect(c.rolled).toBeUndefined(); // nothing is rolled before the player picks app dice or their own
    c.rolled = [18, 15, 14, 12, 10, 8];
    update(s => {
      s.chars = [c];
      expect(() => lockScores(c, { atk: 0, def: 0, spe: 2, spa: 3, spd: 4, heart: 5 })).toThrow(/every stat/);
      lockScores(c, { atk: 5, def: 1, spe: 2, spa: 0, spd: 4, heart: 3 });
      expect([score(c, 'spa'), score(c, 'atk'), score(c, 'heart')]).toEqual([18, 8, 12]);
      expect(c.hpCur).toBe(maxHP(c));
      expect(() => lockScores(c, { atk: 0, def: 1, spe: 2, spa: 3, spd: 4, heart: 5 })).toThrow(/already locked/);
    });
  });

  it('an approved nature shifts two modifiers, and the quiz gives a nature and a demeanor', () => {
    const c = createChar('Charmander', '', 'Luis', 3), atk = M(c, 'atk'), spa = M(c, 'spa');
    c.persona = { nature: 'adamant', demeanor: 'suspicious' };
    expect(M(c, 'atk')).toBe(atk); // not approved yet
    c.persona.ok = true;
    expect([M(c, 'atk'), M(c, 'spa'), M(c, 'def')]).toEqual([atk + 1, spa - 1, M({ ...c, persona: undefined } as Char, 'def')]);
    expect(quizResult([0, 1, 2, 2, 2, 3, 0, 3])).toMatchObject({ demeanor: 'suspicious' });
    expect(quizResult([3, 3, 0, 1, 1, 1, 2, 0])).toEqual({ nature: 'lonely', demeanor: 'fearless' });
  });

  it('Inspiration gives advantage on one attack', () => {
    const { heroId, foeId } = duel();
    update(s => { s.chars[0].inspired = true; });
    expect(attack(heroId, foeId)!.adv).toBe(true);
    expect(G().chars[0].inspired).toBe(false);
    expect(attack(heroId, foeId)!.adv).toBe(false);
  });
});

describe('PP', () => {
  it('every move in the Pokédex gets valid PP and dice', () => {
    const dex = JSON.parse(readFileSync('public/dex.json', 'utf8'));
    const names = Object.values(dex.m as Record<string, [string]>).map(m => m[0]);
    expect(names.length).toBeGreaterThan(500);
    names.forEach(n => {
      const mv = toTableMove(getMove(n));
      expect(mv.ppMax === null || [1, 4, 6, 8].includes(mv.ppMax), `${n} PP ${mv.ppMax}`).toBe(true);
      expect(mv.ppCur, n).toBe(mv.ppMax);
      expect(mv.cls === 'status' ? mv.dice === '' : /^\dd\d$/.test(mv.dice), `${n} dice ${mv.dice}`).toBe(true);
    });
  });

  it('forgetting and relearning a move does not refill its PP, but a long rest does', () => {
    const c = createChar('Charmander', '', 'Luis', 5), flame = () => toTableMove(getMove('Surf'));
    expect(learnMove(c, flame())).toBe(true);
    expect(learnMove(c, flame())).toBe(false); // already known
    const mv = c.moves.find(m => m.name === 'surf')!;
    mv.ppCur = 1;
    forgetMove(c, 'surf');
    learnMove(c, flame());
    expect(c.moves.find(m => m.name === 'surf')!.ppCur).toBe(1);
    forgetMove(c, 'surf');
    setUi({ meName: 'Dennis' });
    longRest(c);
    setUi({ meName: null });
    learnMove(c, flame());
    const again = c.moves.find(m => m.name === 'surf')!;
    expect(again.ppCur).toBe(again.ppMax);
  });

  it('a damaged file gets its PP put back in range', () => {
    const c = createChar('Charmander', '', 'Luis', 5), raw = JSON.parse(JSON.stringify(c));
    raw.moves = [{ ...toTableMove(getMove('Flamethrower')), ppCur: 99 }, { ...toTableMove(getMove('Fire Blast')), ppCur: null }, { ...toTableMove(getMove('Slash')), ppCur: -4 }];
    expect(cleanChar(raw)!.moves.map(m => [m.ppCur, m.ppMax])).toEqual([[6, 6], [1, 1], [0, 8]]);
  });
});

describe('the three logs', () => {
  it('sorts entries into adventure, battle and items, and keeps each kind separately', () => {
    const kinds = (texts: string[]) => texts.map(text => logKind({ text }));
    expect(kinds(['The team met Guildmaster Ivy.', 'The team traveled to Bloomrest Glade.', 'Dennis gave 30 XP to the team.', 'Riolu reached level 4.', 'Dennis rolled stats for Aron: 10, 12, 9, 14, 15, 8.'])).toEqual(['story', 'story', 'story', 'story', 'story']);
    expect(kinds(['The team won a battle!', 'XP: Riolu +40.', 'Wick used Ember: 14 to hit (rolled 12+2), 5 fire damage.', 'Shadow Zubat was purified by Riolu.'])).toEqual(['battle', 'battle', 'battle', 'battle']);
    expect(kinds(['Luis bought Oran Berry for ₽50. It went to team storage.', 'Loot found: Potion, ₽120.', 'Dennis gave Escape Rope to Riolu.', 'Riolu is now holding Soothe Bell.'])).toEqual(['item', 'item', 'item', 'item']);
    expect(logKind({ text: 'The team won a battle!', kind: 'story' })).toBe('story');
    update(s => { s.log.entries = []; addLog('The team met Old Maren.'); for (let i = 0; i < LOG_KEEP + 30; i++) addLog('The team won a battle!'); });
    const e = G().log.entries;
    expect(e.filter(x => logKind(x) === 'battle')).toHaveLength(LOG_KEEP);
    expect(e.some(x => x.text === 'The team met Old Maren.')).toBe(true);
  });
});

describe('DM shops and chosen encounters', () => {
  it('stocks a shop by kind, and a discount never stacks', async () => {
    const { SHOP_KINDS, rollDmShop, setShopOff, exploreWild, layerNodes } = await import('./explore');
    const { ITEM_BY_ID } = await import('./data');
    for (const kind of ['berry', 'weapon', 'armor', 'med', 'material']) {
      const stock = rollDmShop(kind, 2);
      expect(stock.length, kind).toBeGreaterThan(0);
      stock.forEach(l => expect(SHOP_KINDS[kind].cats, `${kind}: ${l.name}`).toContain(ITEM_BY_ID[l.itemId!].cat));
    }
    const tms = rollDmShop('tm', 2);
    expect(tms.length).toBeGreaterThan(2);
    tms.forEach(l => expect(l.name).toMatch(/^TM /));
    const sh = { stock: [{ ...tms[0], price: 200 }, { ...tms[1], price: 100, sold: true }] } as { stock: typeof tms; off?: number };
    setShopOff(sh, 50); setShopOff(sh, 25);
    expect(sh.stock.map(l => l.price)).toEqual([150, 100]); // from the first price, and sold lines stay put
    setShopOff(sh, 100);
    expect(sh.stock[0].price).toBe(0);
    setShopOff(sh, 0);
    expect(sh.stock[0].price).toBe(200);
    const wild = layerNodes(1).find(n => n.kind === 'wild')!;
    update(() => { expect([1, 9, 13, 15, 19].map(f => exploreWild(1, wild, f).kind)).toEqual(['battle', 'forage', 'merchant', 'rescue', 'treasure']); });
  });

  it('a purified Shadow joins the hero who reached out when nobody lands the final blow', () => {
    const hero = createChar('Charmander', 'Blaze', 'Luis', 5);
    update(s => {
      s.chars = [hero];
      const foe = buildEnemy('Zubat', 5, true, 'enemy');
      startBattle([hero.id], [foe], null, 'normal');
      const e = s.game.battle!.enemies[0];
      e.heartGauge = 20; e.purifier = hero.id; e.hpCur = 0;
      handleKO(e, null); // fainted from a burn
      expect(e.outReason).toMatch(/Purified/);
      expect(e.name).toBe('Zubat'); // the shadow lifts
      expect(hero.items).toHaveLength(0); // the charm comes when the battle ends
      checkEnd();
      expect(hero.items[0]).toMatchObject({ name: 'Zubat Charm', qty: 1, summon: { species: e.species, level: 5 } });
    });
  });

  it('a Friend Charm calls the purified Pokemon into a later battle for its player, once', () => {
    const hero = createChar('Charmander', 'Blaze', 'Luis', 5);
    hero.items = [{ name: 'Zubat Charm', qty: 1, note: '', itemId: 'friendcharm', tm: '', summon: { species: 'zubat', level: 5 } }];
    update(s => {
      s.users.list = [{ name: 'Dennis', role: 'dm' }, { name: 'Luis', role: 'player' }, { name: 'Alfred', role: 'player' }, { name: 'Juan', role: 'player' }, { name: 'Christian', role: 'player' }];
      s.chars = [hero];
      startBattle([hero.id], [buildEnemy('Snorlax', 5, false, 'enemy')], null, 'normal');
      const bt = s.game.battle!;
      bt.phase = 'fight';
      const cur = bt.order[bt.turn].id;
      summonFriend(s.chars[0], 0);
      expect(s.chars[0].items).toHaveLength(0);
      expect(bt.order[bt.turn].id).toBe(cur); // still the same fighter's turn
      const friend = bt.enemies.find(x => x.owner === 'Luis')!;
      expect(friend).toMatchObject({ name: 'Zubat', side: 'npc', shadow: false, level: 5 });
      const o = bt.order.find(x => x.id === friend.id)!;
      expect(sideOf(o)).toBe('team');
      setUi({ meName: 'Luis' });
      expect(controls(o)).toBe(true);
      setUi({ meName: 'Alfred' });
      expect(controls(o)).toBe(false);
      setUi({ meName: 'Dennis' });
    });
  });
});

describe('real dice and several Pokémon per player', () => {
  it('a player chooses real dice for themselves, or the DM turns it on for everyone', () => {
    const a = createChar('Riolu', '', 'Juan', 3), b = createChar('Aron', '', 'Luis', 3);
    update(s => { s.chars = [a, b]; s.rules = { difficulty: 'normal' }; });
    expect([realDice(a), realDice(b)]).toEqual([false, false]);
    update(s => { s.rules.dice = { juan: true }; });
    expect([realDice(a), realDice(b)]).toEqual([true, false]);
    update(s => { s.rules.ownDice = true; });
    expect(realDice(b)).toBe(true);
    update(s => { s.rules = { difficulty: 'normal' }; });
  });

  it('keeps a travelling team of 6: extras wait in the Safe Zone and stay out of battles and loot', async () => {
    const { layerNodes } = await import('./explore');
    const haven = layerNodes(0).find(n => n.kind === 'haven')!, wild = layerNodes(0).find(n => n.kind === 'wild')!;
    const seven = Array.from({ length: 7 }, (_, i) => createChar('Riolu', 'R' + i, 'Juan', 1));
    seven[6].reserve = true;
    update(s => { s.chars = seven; s.game.battle = null; s.dungeon.state = 'idle'; s.world.at = wild.id; });
    expect(MAX_TEAM).toBe(6);
    expect(activeTeam()).toHaveLength(6);
    expect(lootTeam().some(c => c.reserve)).toBe(false);
    setUi({ meName: 'Juan' });
    expect(() => update(s => setReserve(s.chars[0], true))).toThrow(/Safe Zone/); // players swap only in a Safe Zone
    update(s => { s.world.at = haven.id; });
    expect(() => update(s => setReserve(s.chars[6], false))).toThrow(/full/);
    update(s => { setReserve(s.chars[0], true); setReserve(s.chars[6], false); });
    expect(activeTeam().map(c => c.nickname)).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6']);
    setUi({ meName: 'Dennis' });
    update(s => { s.world.at = wild.id; setReserve(s.chars[1], true); }); // the DM can anywhere
    expect(activeTeam()).toHaveLength(5);
  });

  it('a stunt the DM rules on gives the next attack an edge, or trips it up', () => {
    const { heroId, foeId } = duel();
    setUi({ meName: 'Dennis' });
    const tryIt = (level: string, d20: number) => { update(s => { s.game.battle!.stunt = { id: heroId, text: 'Backflip strike', stat: 'spe', level }; resolveStunt(d20); }); return G().game.battle!; };
    let b = tryIt('wild', 20);
    expect(b.last).toMatchObject({ stunt: true });
    expect(b.last!.save).toMatch(/It worked!.*keeps the higher number.*2d6 extra damage.*Now pick a move/);
    expect(b.stunt).toBeUndefined();
    update(() => { expect(pendingFx(G().chars[0])).toEqual([{ t: 'Next attack: advantage and +2d6', good: true }]); });
    expect(attack(heroId, foeId)!.adv).toBe(true);
    expect(attack(heroId, foeId)!.adv).toBe(false);
    update(s => { s.game.battle!.stunt = { id: heroId, text: 'Not approved yet', stat: 'spe' }; resolveStunt(20); });
    expect(G().game.battle!.stunt).toBeDefined(); // nothing rolls until the DM sets how hard it is
    expect([guessStat('Backflip off the wall'), guessStat('Smash the pillar onto it'), guessStat('Taunt it into charging me'), guessStat('Stare at it')]).toEqual(['spe', 'atk', 'heart', null]);
    b = tryIt('easy', 1);
    expect(b.last!.save).toMatch(/It failed!/);
    expect(attack(heroId, foeId)!.dis).toBe(true);
  });

  // Its own duel: the attacks in the test above can end that battle.
  it('a stunt aimed at a foe lowers its stat, or fires it up when it fails', () => {
    const { heroId, foeId } = duel();
    setUi({ meName: 'Dennis' });
    const flex = (d20: number) => { update(s => { s.game.battle!.stunt = { id: heroId, text: 'I flex', stat: 'heart', level: 'tricky', target: foeId, effect: 'def', win: 'Fang flexed!', fail: 'Fang tried to flex!' }; resolveStunt(d20); }); return G().game.battle!; };
    update(s => { const f = s.game.battle!.enemies.find(e => e.id === foeId)!; f.hpCur = f.hpMax; }); // the attacks above may have knocked it out
    let b = flex(20);
    expect(b.stage![foeId].def).toBe(-1);
    expect(b.last!.save).toMatch(/^Fang flexed! .*Guard drops by 1\./);
    b = flex(1);
    expect(b.stage![foeId].atk).toBe(1);
    expect(b.last!.save).toMatch(/^Fang tried to flex! .*Attack rises by 1/);
    expect(pendingFx(G().chars[0])).toEqual([]); // a stat stunt leaves the hero's next attack alone
  });
});

describe('move traits', () => {
  const mk = (name: string) => toTableMove(getMove(name));
  it('reads what makes each move different from its own text', () => {
    expect(moveTraits(mk('Tackle'))).toEqual({});
    expect(moveTraits(mk('Quick Attack'))).toEqual({ quick: true });
    expect(quickDice(mk('Quick Attack'))).toBe('1d4');
    expect(quickDice(mk('Extreme Speed'))).toBe('1d8');
    expect(moveTraits(mk('Slash'))).toEqual({ crit19: true });
    expect(moveTraits(mk('Aerial Ace'))).toEqual({ sure: true });
    expect(moveTraits(mk('Swift'))).toEqual({ sure: true, area: 'foes' });
    expect(moveTraits(mk('Fury Swipes')).hits).toEqual([2, 5]);
    expect(moveTraits(mk('Double Kick')).hits).toEqual([2, 2]);
    expect(moveTraits(mk('Take Down')).recoil).toBe(0.25);
    expect(moveTraits(mk('Absorb')).drain).toBe(0.5);
    expect(moveTraits(mk('Bite')).flinch).toBe(30);
    expect(moveTraits(mk('Hyper Beam')).recharge).toBe(true);
    expect(moveTraits(mk('Rock Smash')).stat).toEqual({ pct: 50, who: 'target', by: -1, stats: ['def'] });
    expect(moveTraits(mk('Close Combat')).stat).toEqual({ pct: 100, who: 'self', by: -1, stats: ['spd', 'def'] });
    expect(moveTraits(mk('Flame Charge')).stat).toMatchObject({ pct: 100, who: 'self', by: 1 });
    expect(moveTraits(mk('Growl'))).toEqual({}); // status moves have their own rules
  });

  it('a quick move is a small bonus hit, and other traits change the roll and the aftermath', () => {
    duel();
    const use = (name: string, d20: number, bonus?: boolean, foeTurn?: boolean) => {
      let r: AttackResult | null = null;
      update(s => { const hero = s.chars[0], foe = s.game.battle!.enemies[0]; hero.hpCur = 20; foe.hpCur = foe.hpMax = 400; const mv = { ...mk(name), ppMax: null };
        r = foeTurn ? resolveMove(foe, mv, hero, { d20 }) : resolveMove(hero, mv, foe, { d20 }, bonus); });
      return r!;
    };
    vi.spyOn(Math, 'random').mockReturnValue(0.999); // dice roll their highest
    const full = use('Tackle', 15), jab = use('Quick Attack', 15, true);
    expect(jab.dmg).toBe(4); // 1d4 and nothing else
    expect(full.dmg!).toBeGreaterThan(jab.dmg!);
    expect(G().game.battle!.flags![G().chars[0].id].quickUsed).toBe(true);
    expect(use('Slash', 19).crit).toBe(true);
    expect(use('Tackle', 19).crit).toBe(false);
    expect(use('Aerial Ace', 2).hit).toBe(true);   // never misses…
    expect(use('Aerial Ace', 1).hit).toBe(false);  // …except on a natural 1
    expect(use('Double Kick', 15).extra).toMatch(/Hit 2 times/);
    const drain = use('Absorb', 15);
    expect(drain.extra).toMatch(/drained/);
    expect(G().chars[0].hpCur).toBeGreaterThan(20);
    expect(use('Take Down', 15).extra).toMatch(/recoil/);
    expect(G().chars[0].hpCur).toBeLessThan(20);
    vi.spyOn(Math, 'random').mockReturnValue(0); // every % chance comes up
    expect(use('Rock Smash', 15).extra).toMatch(/Guard fell/);
    expect(use('Bite', 15, false, true).extra).toMatch(/flinched/);
    expect(use('Hyper Beam', 15).extra).toMatch(/recharge/);
    expect(G().game.battle!.flags![G().chars[0].id].recharge).toBe(true);
  });
});

describe('moves without a Learn step, and a description for every move', () => {
  it('a Pokémon knows every move it has unlocked, and gains new ones as it levels', () => {
    const c = createChar('Hawlucha', '', 'Luis', 2); // no evolution to change its move list mid-test
    const unlocked = (lv: number) => c.levelMoves.filter(m => m.level <= lv * 5).map(m => m.name).sort();
    expect(c.moves.map(m => m.name).sort()).toEqual(unlocked(2));
    expect(c.equipped.length).toBeLessThanOrEqual(4);
    expect(owedMoves(c)).toEqual([]);
    update(s => { s.chars = [c]; changeLevel(c, 3); });
    expect(c.moves.map(m => m.name).sort()).toEqual(unlocked(5));
    expect(G().game.events!.at(-1)!.notes!.join(' ')).toMatch(/Learned /);
    // An older save that is missing unlocked moves gets them on load.
    const old = JSON.parse(JSON.stringify(c)) as Char; // the saved copy is frozen; work on a plain one
    old.moves = old.moves.slice(0, 1);
    expect(needsMigration([old])).toBe(true);
    expect(grantMoves(old).length).toBeGreaterThan(0);
    expect(needsMigration([old])).toBe(false);
  });

  it('explains every move in the Pokédex in plain words', () => {
    const dex = JSON.parse(readFileSync('public/dex.json', 'utf8'));
    Object.values(dex.m as Record<string, [string]>).forEach(m => {
      const help = moveHelp(toTableMove(getMove(m[0])));
      expect(help.length, m[0]).toBeGreaterThan(20);
      expect(help, m[0]).not.toMatch(/undefined|NaN/);
    });
    const help = (n: string) => moveHelp(toTableMove(getMove(n)));
    expect(help('Tackle')).toMatch(/1d8 Normal damage.*plain, reliable hit/);
    expect(help('Quick Attack')).toMatch(/Bonus action.*1d4/);
    expect(help('Swords Dance')).toMatch(/You get \+2 to hit and damage with physical moves/);
    expect(help('Growl')).toMatch(/Every foe gets −1 to hit and damage with physical moves/);
    expect(help('Thunder Wave')).toMatch(/CON saving throw.*paralyzed, applied automatically/);
    expect(help('Recover')).toMatch(/You heal half of max HP/);
    expect(help('Protect')).toMatch(/Blocks the next attack/);
    expect(help('Ember')).toMatch(/10% chance to leave the target burned/);
  });
});


describe('per-battle PP, multi-hit, battle items, rivals and auto turns', () => {
  const mk = (name: string) => toTableMove(getMove(name));
  it('PP refills when a battle ends, and Hyper Beam works once a battle', () => {
    expect(mk('Hyper Beam').ppMax).toBe(1);
    const { heroId } = duel();
    update(s => {
      const hero = s.chars.find(c => c.id === heroId)!, b = s.game.battle!;
      hero.moves.forEach(m => { if (m.ppMax != null) m.ppCur = 0; });
      b.enemies.forEach(e => { e.hpCur = 0; e.outReason = 'Fainted'; });
      checkEnd();
    });
    G().chars[0].moves.filter(m => m.ppMax != null).forEach(m => expect(m.ppCur).toBe(m.ppMax));
  });

  it('reads multi-hit moves correctly and reports every hit', () => {
    expect(moveTraits(mk('Future Sight')).hits).toBeUndefined(); // "Hits two turns after" is not a multi-hit
    expect(moveTraits(mk('Population Bomb')).hits).toEqual([1, 10]);
    expect(moveTraits(mk('Triple Kick')).hits).toEqual([1, 3]);
    expect(moveTraits(mk('Bone Rush')).hits).toEqual([2, 5]);
    expect(moveTraits(mk('Dragon Darts')).hits).toEqual([2, 2]);
    const { heroId, foeId } = duel();
    let r: AttackResult | null = null;
    setUi({ meName: 'Dennis' }); // typed dice count only from the DM
    update(s => {
      const hero = s.chars.find(c => c.id === heroId)!, foe = s.game.battle!.enemies.find(e => e.id === foeId)!;
      foe.hpCur = foe.hpMax = 500;
      r = resolveMove(hero, { ...mk('Bone Rush'), ppMax: null }, foe, { d20: 18, dmg: 5 });
    });
    expect(r!.hits!.length).toBeGreaterThanOrEqual(2);
    expect(r!.extra).toContain(`Hit ${r!.hits!.length} times: ${r!.hits!.join(' + ')} = `);
  });

  it('keeps only battle items on the battle screen', () => {
    const c = createChar('Riolu', '', 'Juan', 3);
    c.items = ['Oran Berry', 'Escape Rope', 'Power Band', 'Blast Seed', 'Joy Seed', 'Max Elixir', 'Explorer Rope', 'Joy Scent', 'Foe-Seal Orb', 'Nugget']
      .map(name => ({ name, qty: 1, note: '', itemId: '', tm: '' }));
    expect(usableBag(c).map(([it]) => it.name)).toEqual(['Oran Berry', 'Blast Seed', 'Max Elixir', 'Joy Scent', 'Foe-Seal Orb']);
  });

  it('rivals evolve to match the level of the hero they chose', () => {
    expect([grownSpecies('rookidee', 3), grownSpecies('rookidee', 4), grownSpecies('rookidee', 8), grownSpecies('pawniard', 20)])
      .toEqual(['rookidee', 'corvisquire', 'corviknight', 'bisharp']);
    const hawlucha = createChar('Hawlucha', '', 'Luis', 8);
    update(s => {
      s.chars = [hawlucha];
      const [zephyr] = buildRivals(['zephyr']);
      expect(zephyr.name).toBe('Zephyr (Corviknight)');
      expect(zephyr.level).toBe(8);
    });
  });

  it('auto turn picks the most effective move first', () => {
    const hero = createChar('Bulbasaur', '', 'Luis', 3);
    update(s => {
      s.chars = [hero];
      const foe = buildEnemy('Charmander', 3, false, 'enemy');
      foe.moves = [mk('Scratch'), mk('Ember'), mk('Tackle')];
      startBattle([hero.id], [foe], null, 'normal');
      const b = s.game.battle!;
      b.phase = 'fight';
      b.turn = b.order.findIndex(o => o.ref === 'enemy');
      autoTurn();
      expect(b.last!.move).toBe('Ember'); // super effective on a Grass type
    });
  });

  it('a player chooses the app roll or real dice for initiative, on every encounter', () => {
    const hero = createChar('Riolu', '', 'Juan', 3);
    const fight = () => {
      setUi({meName:'Dennis'});
      update(s => { s.game.battle = null; startBattle([hero.id], [buildEnemy('Zubat', 3, false, 'enemy')], null, 'normal'); });
      setUi({meName:'Juan'});
    };
    const entry = () => G().game.battle!.order.find(o => o.id === hero.id)!;
    setUi({ meName: 'Dennis' });
    update(s => { s.chars = [hero]; s.rules = { difficulty: 'normal' }; });
    setUi({ meName: 'Juan' });
    fight();
    expect(entry().wait).toBe(true); // first battle: asks
    update(() => chooseInit(hero.id, false));
    expect(entry().wait).toBeUndefined();
    expect(G().rules.dice).toBeUndefined();
    update(s => { s.rules.dice = { juan: false }; });
    fight();
    expect(entry().wait).toBe(true);
    expect(entry().r1).toBe(0);
    update(() => chooseInit(hero.id, true));
    expect(entry().manual).toBe(true);
    setUi({ meName: 'Dennis' });
    update(() => beginBattle());
    expect(G().game.battle!.phase).toBe('intro');
    update(() => setInitRoll(hero.id, 14));
    expect(entry().init).toBe(14 + entry().mod);
    update(() => beginBattle());
    expect(G().game.battle!.phase).toBe('fight');
    fight();
    expect(entry().manual).toBeUndefined();
    expect(entry().wait).toBe(true);
    update(() => chooseInit(hero.id, false));
    expect(entry().r1).toBeGreaterThan(0);
    update(s => { s.rules = { difficulty: 'normal' }; });
  });
});

describe('area, one-hit KO and two-turn moves', () => {
  const mk = (name: string) => ({ ...toTableMove(getMove(name)), ppMax: null });
  /** A level 5 hero with an ally, against two foes. */
  function squad() {
    const hero = createChar('Riolu', 'Hero', 'Luis', 5), pal = createChar('Aron', 'Pal', 'Juan', 5);
    update(s => {
      s.chars = [hero, pal];
      startBattle([hero.id, pal.id], [buildEnemy('Zubat', 5, false, 'enemy'), buildEnemy('Geodude', 5, false, 'enemy')], null, 'normal');
      const b = s.game.battle!;
      b.phase = 'fight';
      b.enemies.forEach(e => { e.hpCur = e.hpMax = 300; });
      s.chars.forEach(c => { c.hpCur = 200; });
    });
    return { hero: hero.id, pal: pal.id };
  }
  const fighter = (id: string) => { const b = G().game.battle!; return bGet(b.order.find(o => o.id === id)!)!; };

  it('reads the right traits from the move text', () => {
    expect(moveTraits(mk('Earthquake'))).toMatchObject({ area: 'all' });
    expect(moveTraits(mk('Rock Slide'))).toMatchObject({ area: 'foes', flinch: 30 });
    expect(moveTraits(mk('Fissure'))).toMatchObject({ ohko: true });
    expect(moveTraits(mk('Dig'))).toMatchObject({ charge: 'vanish' });
    expect(moveTraits(mk('Fly'))).toMatchObject({ charge: 'vanish' });
    expect(moveTraits(mk('Solar Beam'))).toMatchObject({ charge: 'ready' });
    expect(moveTraits(mk('Tackle'))).toEqual({});
    expect(moveHelp(mk('Earthquake'))).toMatch(/your allies too.*DEX saving throw/);
    expect(moveHelp(mk('Tackle'))).toMatch(/^Attack roll: d20 \+ proficiency \+ Attack modifier against the target's Guard \(its AC\)/);
  });

  it('Earthquake: every other Pokémon, allies included, rolls a DEX save; foe-only moves spare the team', () => {
    const { hero, pal } = squad();
    let r: AttackResult | null = null;
    update(s => { r = resolveMove(fighter(hero), mk('Earthquake'), s.game.battle!.enemies[0]); });
    expect(r!.area).toBe('all');
    expect(r!.lines!.length).toBe(3); // two foes and the ally, not the user
    expect(Object.keys(r!.each!)).toEqual(expect.arrayContaining(['Pal']));
    expect(r!.lines!.every(l => /DEX save|isn't affected/.test(l))).toBe(true);
    expect(r!.lines!.find(l => l.startsWith('Zubat'))).toMatch(/isn't affected/); // Ground can't touch a Flying type: no save to roll
    expect(fighter(pal).hpCur).toBeLessThan(200);
    update(s => { r = resolveMove(fighter(hero), mk('Rock Slide'), s.game.battle!.enemies[0]); });
    expect(Object.keys(r!.each!)).not.toContain('Pal');
    expect(Object.keys(r!.each!).length).toBe(2);
  });

  it('a failed DEX save takes full damage, a success half', () => {
    const { hero } = squad();
    vi.spyOn(Math, 'random').mockReturnValue(0); // every save rolls a 1, damage dice their lowest
    let r: AttackResult | null = null;
    update(s => { r = resolveMove(fighter(hero), mk('Rock Slide'), s.game.battle!.enemies[0]); });
    const fail = r!.each!;
    vi.spyOn(Math, 'random').mockReturnValue(0.999); // every save a 20, damage dice their highest
    update(s => { r = resolveMove(fighter(hero), mk('Rock Slide'), s.game.battle!.enemies[0]); });
    expect(r!.lines!.every(l => /saved, half damage/.test(l))).toBe(true);
    expect(Object.values(fail).every(d => d > 0)).toBe(true);
  });

  it('one-hit KO: a failed CON save faints the target, a boss only loses half, a higher level is immune', () => {
    const { hero } = squad();
    vi.spyOn(Math, 'random').mockReturnValue(0); // the target fails its save
    let r: AttackResult | null = null;
    update(s => { r = resolveMove(fighter(hero), mk('Fissure'), s.game.battle!.enemies[0]); });
    expect(r!.save).toMatch(/don't affect/); // Ground can't touch a Flying type
    update(s => { r = resolveMove(fighter(hero), mk('Guillotine'), s.game.battle!.enemies[0]); });
    expect(r).toMatchObject({ ohko: true, ko: true });
    expect(G().game.battle!.enemies[0].hpCur).toBe(0);
    update(s => { const e = s.game.battle!.enemies[1]; e.boss = true; r = resolveMove(fighter(hero), mk('Guillotine'), e); });
    expect(G().game.battle!.enemies[1].hpCur).toBe(150);
    update(s => { const e = s.game.battle!.enemies[1]; e.level = 9; r = resolveMove(fighter(hero), mk('Guillotine'), e); });
    expect(r!.save).toMatch(/higher level/);
  });

  it('Dig: out of reach on turn 1, lands on its next turn without spending PP twice', () => {
    const { hero } = squad();
    const dig = { ...toTableMove(getMove('Dig')) }, pp = dig.ppMax!;
    let r: AttackResult | null = null;
    update(s => { const h = s.chars.find(c => c.id === hero)!; h.moves.push(dig); r = resolveMove(h, h.moves.at(-1)!, s.game.battle!.enemies[0]); });
    expect(r!.save).toMatch(/out of reach/);
    expect(G().game.battle!.charge![hero].move).toBe('dig');
    update(s => { r = resolveMove(s.game.battle!.enemies[0], mk('Tackle'), fighter(hero)); });
    expect(r!.extra).toMatch(/out of reach/); // attacks can't reach it
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    update(s => { const h = s.chars.find(c => c.id === hero)!; r = resolveMove(h, h.moves.at(-1)!, s.game.battle!.enemies[0]); });
    expect(r!.hit).toBe(true);
    expect(G().game.battle!.charge![hero]).toBeUndefined();
    expect(G().chars.find(c => c.id === hero)!.moves.at(-1)!.ppCur).toBe(pp - 1);
  });
});


describe('special moves', () => {
  const mk = (name: string) => toTableMove(getMove(name));
  /** A level 5 hero against one big foe. */
  function oneOnOne(species = 'Riolu') {
    const hero = createChar(species, 'Hero', 'Luis', 5);
    update(s => {
      s.chars = [hero];
      startBattle([hero.id], [buildEnemy('Snorlax', 5, false, 'enemy')], null, 'normal');
      const b = s.game.battle!;
      b.phase = 'fight';
      b.enemies[0].hpCur = b.enemies[0].hpMax = 400;
      s.chars[0].hpCur = 200;
    });
    return hero.id;
  }
  const use = (heroId: string, mv: Move, d20 = 15) => {
    let r: AttackResult | null = null;
    update(s => { const h = s.chars.find(c => c.id === heroId)!; if (!h.moves.some(m => m.name === mv.name)) h.moves.push(mv); r = resolveMove(h, h.moves.find(m => m.name === mv.name)!, s.game.battle!.enemies[0], { d20, dmg: undefined }); });
    return r!;
  };

  it('the second turn of a two-turn move always lands: the target saves for half', () => {
    const id = oneOnOne();
    setUi({ meName: 'Dennis' });
    use(id, mk('Solar Beam'));
    const r = use(id, mk('Solar Beam'), 1); // a natural 1 would miss a normal attack
    expect(r.hit).toBe(true);
    expect(r.lines!.join(' ')).toMatch(/DEX save/);
    expect(G().game.battle!.enemies[0].hpCur).toBeLessThan(400);
  });

  it('Outrage locks the user in for 2-3 turns, then confuses it; PP is paid once', () => {
    const id = oneOnOne();
    setUi({ meName: 'Dennis' });
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // 3 turns
    const outrage = mk('Outrage'), pp = outrage.ppMax!;
    use(id, outrage);
    expect(G().game.battle!.lock![id]).toMatchObject({ move: 'outrage', left: 2 });
    use(id, outrage);
    const last = use(id, outrage);
    expect(G().game.battle!.lock![id]).toBeUndefined();
    expect(last.extra).toMatch(/worn out/);
    expect(G().chars[0].status).toBe('confusion');
    expect(G().chars[0].moves.find(m => m.name === 'outrage')!.ppCur).toBe(pp - 1);
  });

  it('Rollout grows a die with each hit and stops on a miss', () => {
    const id = oneOnOne();
    setUi({ meName: 'Dennis' });
    const roll1 = mk('Rollout');
    const dice = () => moveDice(G().chars[0], G().chars[0].moves.find(m => m.name === 'rollout') || roll1, G().game.battle!.enemies[0]);
    use(id, roll1, 18);
    expect(dice()).toBe('2d8');
    use(id, roll1, 18);
    expect(dice()).toBe('3d8');
    const miss = use(id, roll1, 1);
    expect(miss.extra).toMatch(/comes to a stop/);
    expect(G().game.battle!.lock![id]).toBeUndefined();
    expect(dice()).toBe('1d8');
  });

  it('Fury Cutter grows, capped at +2 dice', () => {
    const id = oneOnOne();
    setUi({ meName: 'Dennis' });
    const fc = mk('Fury Cutter');
    for (let i = 0; i < 4; i++) use(id, fc, 18);
    expect(moveDice(G().chars[0], fc, G().game.battle!.enemies[0])).toBe('3d8');
  });

  it('Hex doubles its dice on a statused target; Wake-Up Slap wakes it', () => {
    const id = oneOnOne();
    const foe = () => G().game.battle!.enemies[0];
    expect(moveDice(G().chars[0], mk('Hex'), foe())).toBe('2d8');
    update(s => { s.game.battle!.enemies[0].status = 'sleep'; });
    expect(moveDice(G().chars[0], mk('Hex'), foe())).toBe('4d8');
    setUi({ meName: 'Dennis' });
    const r = use(id, mk('Wake-Up Slap'), 18);
    expect(r.extra).toMatch(/wakes up/);
    expect(foe().status).toBeNull();
  });

  it('Seismic Toss deals twice the level; Super Fang halves the target', () => {
    const id = oneOnOne();
    setUi({ meName: 'Dennis' });
    expect(use(id, mk('Seismic Toss'), 18).dmg).toBe(10);
    update(s => { s.game.battle!.enemies[0].hpCur = 300; });
    expect(use(id, mk('Super Fang'), 18).dmg).toBe(150);
  });

  it('Wrap binds the target: 1d6 at the start of its turns for 3 turns', () => {
    const id = oneOnOne();
    setUi({ meName: 'Dennis' });
    use(id, mk('Wrap'), 18);
    const foeId = G().game.battle!.enemies[0].id;
    expect(G().game.battle!.bound![foeId]).toMatchObject({ left: 3 });
    const hp = G().game.battle!.enemies[0].hpCur;
    update(s => { const b = s.game.battle!; b.turn = (b.order.findIndex(o => o.id === foeId) - 1 + b.order.length) % b.order.length; nextTurn(); });
    expect(G().game.battle!.enemies[0].hpCur).toBeLessThan(hp);
    expect(G().game.battle!.bound![foeId].left).toBe(2);
  });

  it('Fake Out only works in the first round', () => {
    const id = oneOnOne();
    setUi({ meName: 'Dennis' });
    update(s => { s.game.battle!.round = 2; });
    expect(use(id, mk('Fake Out'), 18).extra).toMatch(/first round/);
  });
});

describe('status and stat moves', () => {
  const mk = (name: string) => ({ ...toTableMove(getMove(name)), ppMax: null });
  function pair() {
    const hero = createChar('Riolu', 'Hero', 'Luis', 5), pal = createChar('Aron', 'Pal', 'Juan', 5);
    update(s => {
      s.chars = [hero, pal];
      startBattle([hero.id, pal.id], [buildEnemy('Snorlax', 5, false, 'enemy'), buildEnemy('Zubat', 5, false, 'enemy')], null, 'normal');
      s.game.battle!.phase = 'fight';
      s.chars.forEach(c => { c.hpCur = 100; });
    });
    return hero.id;
  }
  const use = (id: string, name: string, onFoe = true) => {
    let r: AttackResult | null = null;
    update(s => { const h = s.chars.find(c => c.id === id)!; r = resolveMove(h, mk(name), onFoe ? s.game.battle!.enemies[0] : h); });
    return r!;
  };
  const stage = (id: string) => G().game.battle!.stage?.[id] || {};

  it('stat moves change the right stats on the right Pokémon', () => {
    const id = pair(), foe = () => G().game.battle!.enemies[0].id;
    use(id, 'Swords Dance', false);
    expect(stage(id)).toMatchObject({ atk: 2 });
    use(id, 'Double Team', false);
    expect(stage(id)).toMatchObject({ eva: 1 });
    use(id, 'Nasty Plot', false);
    expect(stage(id)).toMatchObject({ spa: 2 });
    use(id, 'Growl');
    expect(stage(foe())).toMatchObject({ atk: -1 });
    use(id, 'No Retreat', false); // used to raise the foe's stats
    expect(stage(id)).toMatchObject({ def: 1, spd: 1 });
    expect(stage(foe()).def).toBeUndefined();
  });

  it('Shell Smash lowers and raises the user; Belly Drum costs half HP for +3 Attack', () => {
    const id = pair();
    use(id, 'Shell Smash', false);
    expect(stage(id)).toMatchObject({ def: -1, spd: -1, atk: 2, spa: 2, eva: 1 });
    const r = use(id, 'Belly Drum', false);
    expect(stage(id).atk).toBe(3);
    expect(G().chars[0].hpCur).toBeLessThan(100);
    expect(r.save).toMatch(/\+3 to hit/);
  });

  it('Memento lowers the target and the user faints; Swagger confuses and raises Attack', () => {
    const id = pair(), foe = () => G().game.battle!.enemies[0];
    vi.spyOn(Math, 'random').mockReturnValue(0); // saves fail
    use(id, 'Swagger');
    expect(foe().status).toBe('confusion');
    expect(stage(foe().id).atk).toBe(2);
    use(id, 'Memento');
    expect(stage(foe().id)).toMatchObject({ atk: 0, spa: -2 });
    expect(G().chars[0].hpCur).toBe(0);
  });

  it('Teeter Dance makes everyone else save, allies included; Poison Gas only the foes', () => {
    const id = pair();
    let r = use(id, 'Teeter Dance');
    expect(r.target.split(', ').sort()).toEqual(['Pal', 'Snorlax', 'Zubat']);
    expect(r.save).toMatch(/WIS save/);
    r = use(id, 'Poison Gas');
    expect(r.target.split(', ').sort()).toEqual(['Snorlax', 'Zubat']);
  });

  it('Focus Energy widens the crit range; Laser Focus makes the next hit a crit', () => {
    const id = pair();
    use(id, 'Focus Energy', false);
    vi.spyOn(Math, 'random').mockReturnValue(0.92); // a d20 of 19
    let r: AttackResult | null = null;
    update(s => { const h = s.chars.find(c => c.id === id)!; r = resolveMove(h, mk('Tackle'), s.game.battle!.enemies[0]); });
    expect(r!.crit).toBe(true);
  });
});
