import {openChallenge,decide,scene as context} from './challenge';
import {beforeAll,it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {setDex,getMove} from './dex';
import {blankShared,simulate} from './store';
import {autoTurn,continueSurge,nextTurn,buildEnemy,startBattle,checkEnd,resolveMove} from './battle';
import {createChar,toTableMove,maxHP} from './rules';
import {adjudicate} from './referee';
import {healed,tacticsDamage,markDefeat,prepare} from './strategy';
import {battleScore} from './music';
import {empower} from './explore';
import {recordBattle} from './replay';

beforeAll(()=>setDex(JSON.parse(readFileSync('public/dex.json','utf8'))));
afterEach(()=>{vi.restoreAllMocks();});

function scene(){
 const s=blankShared();
 simulate(s,'Dennis',()=>{
   const a=createChar('Riolu','Red','Luis',6),z=createChar('Aron','Blue','Juan',6);
   s.chars=[a,z];
   const e=empower(buildEnemy('Zubat',3,false,'enemy'),'titan',2);
   startBattle([a.id,z.id],[e],null,'normal');
   const b=s.game.battle!;
   b.phase='fight';b.turn=b.order.findIndex(o=>o.id===a.id);
 });
 s.users.list=[{name:'Luis',role:'player'}];
 return s;
}
const noop=()=>{};
it('reserves off-turn reactions for the owner and rejects out-of-turn swaps, pauses and double moves',()=>{
 const s=scene(), [a,z]=s.chars,b=s.game.battle!;
 expect(()=>adjudicate(s,{kind:'plan',actor:z.id,plan:'brace'})).toThrow();
 const moved=adjudicate(s,{kind:'plan',actor:a.id,plan:'back'});
 expect(moved.game.battle?.rows?.[a.id]).toBe('back');
 expect(()=>adjudicate(moved,{kind:'plan',actor:a.id,plan:'front'})).toThrow();
 b.turn=b.order.findIndex(o=>o.id===z.id);
 expect(()=>adjudicate(s,{kind:'plan',actor:a.id,plan:'back'})).toThrow();
 expect(adjudicate(s,{kind:'plan',actor:a.id,plan:'dodge'}).game.battle?.reaction?.[a.id]).toBe('dodge');
 b.paused=true;
 expect(()=>adjudicate(s,{kind:'plan',actor:a.id,plan:'brace'})).toThrow();
});
it('caps damage at remaining HP in stats, credits assists and spends burst once',()=>{
 const s=scene(),[a,z]=s.chars,b=s.game.battle!,e=b.enemies[0],mv=toTableMove(getMove('tackle'));
 const hit=(x:typeof a,n:number)=>tacticsDamage(b,x,e,mv,n,s.chars,noop);
 prepare(b,a,'back',s.chars);
 expect(hit(z,3)).toBe(5);
 healed(b,z,2);expect(b.link).toBe(1);
 healed(b,a,3);hit(z,2);healed(b,a,4);
 expect(b.link).toBe(4);
 prepare(b,a,'burst',s.chars);
 expect(()=>prepare(b,a,'burst',s.chars)).toThrow();
 e.hpCur=4;
 expect(hit(a,1)).toBe(11);
 expect(b.totals?.[a.id].damage).toBe(4);
 expect(b.burst).toBeUndefined();
 e.hpCur=0;markDefeat(b,a,e);markDefeat(b,a,e);
 expect(b.totals?.[z.id].assists).toBe(1);
 expect(b.totals?.[a.id].healing).toBe(7);
});
it('uses ward per hero and refreshes a chosen reaction only at the next round',()=>{
 const s=scene(),[a,z]=s.chars,b=s.game.battle!,e=b.enemies[0],mv=toTableMove(getMove('tackle'));
 b.link=4;prepare(b,a,'ward',s.chars);prepare(b,a,'brace',s.chars);
 a.hpCur=3;
 const strike=()=>tacticsDamage(b,e,a,mv,10,s.chars,noop);
 expect(strike()).toBe(0);expect(b.ward).toEqual([z.id]);
 expect(b.totals?.[a.id].saves).toBe(1);
 expect(strike()).toBe(10);
 expect(()=>prepare(b,a,'dodge',s.chars)).toThrow();
 b.round++;prepare(b,a,'dodge',s.chars);
 vi.spyOn(Math,'random').mockReturnValue(.95);
 expect(strike()).toBe(0);
 b.round++;vi.spyOn(Math,'random').mockReturnValue(.03);
 expect(strike()).toBe(10);
});
it('warns before the powered attack, applies it once and animates a survival item',()=>{
 const s=scene(),[a]=s.chars,b=s.game.battle!,e=b.enemies[0],mv=toTableMove(getMove('tackle'));
 simulate(s,'Luis',()=>{
   const strike=()=>resolveMove(e,mv,a,{d20:17,dmg:5})!;
   a.hpCur=200;
   const first=strike();expect(first.hit).toBe(true);
   expect(b.warnings?.[e.id]).toBe(true);
   expect(strike().dmg).toBe(first.dmg!+4);
   expect(b.warnings?.[e.id]).toBe(false);
   a.held={name:'Focus Sash',itemId:'focussash'};a.hpCur=maxHP(a);
   resolveMove(e,mv,a,{d20:17,dmg:999});
   expect(a.hpCur).toBe(1);expect(b.pulses?.some(p=>p.slot==='held')).toBe(true);
 });
});
it('runs area saves and reactions independently for each target',()=>{
 const s=scene(),[a,z]=s.chars,b=s.game.battle!,e=b.enemies[0];
 simulate(s,'Luis',()=>{
   prepare(b,a,'brace',s.chars);prepare(b,z,'brace',s.chars);
   const m=toTableMove(getMove('surf'));
   resolveMove(e,m,a,{d20:17,dmg:12});
   expect(b.spent).toEqual({[a.id]:1,[z.id]:1});
   expect(b.totals?.[a.id].blocked).toBeGreaterThan(0);
 });
});
it('awards each bounty once on victory and saves statistics for replay',()=>{
 const s=scene(),[a]=s.chars,b=s.game.battle!,e=b.enemies[0];
 simulate(s,'Luis',()=>{
   healed(b,a,4);e.hpCur=0;e.outReason='Fainted';checkEnd();
   recordBattle(null,s.game,s.chars);
   expect(s.game.replays?.[0].totals?.[a.id].healing).toBe(4);
   expect(s.world.bounties).toEqual(['titan']);
   b.result=null;checkEnd();
   expect(s.loot.lines.filter(l=>l.itemId==='huntpeak')).toHaveLength(1);
 });
});
it('selects danger, second phase and pause music in priority order',()=>{
 const s=scene(),b=s.game.battle!;
 expect(battleScore(s)).toBe('boss');
 b.enraged=[b.enemies[0].id];expect(battleScore(s)).toBe('surge');
 s.chars[0].hpCur=1;expect(battleScore(s)).toBe('danger');
 b.paused=true;expect(battleScore(s)).toBe('pause');
 b.result='win';expect(battleScore(s)).toBeNull();
});

it('holds phase two for the DM and resumes the same turn without duplicate guards',()=>{
 const s=scene(),[hero]=s.chars,b=s.game.battle!,e=b.enemies[0];
 s.users.list.push({name:'Dennis',role:'dm'});
 e.hpCur=Math.ceil(e.hpMax/2)+1;
 simulate(s,'Luis',()=>nextTurn());
 expect(b.surge).toBeUndefined();
 e.hpCur=Math.floor(e.hpMax/2);
 const hp=e.hpCur, shadow=e.shadow;
 simulate(s,'Luis',()=>nextTurn());
 expect(b.surge?.ids).toEqual([e.id]);
 expect(b.surge?.guards).toHaveLength(1);
 const turn=b.turn;
 expect(()=>adjudicate(s,{kind:'plan',actor:hero.id,plan:'brace'})).toThrow(/phase two/);
 simulate(s,'Luis',()=>{continueSurge(b.id,e.id);autoTurn();nextTurn()});
 simulate(s,'Dennis',()=>continueSurge('stale',e.id));
 expect(b.surge).toBeDefined();
 expect(b.turn).toBe(turn);
 simulate(s,'Dennis',()=>continueSurge(b.id,e.id));
 expect(b.surge).toBeUndefined();
 expect(b.turn).toBe(turn);
 expect(e.hpCur).toBe(hp);
 expect(e.shadow).toBe(shadow);
 simulate(s,'Dennis',()=>nextTurn());
 expect(b.surge).toBeUndefined();
 expect(b.enemies).toHaveLength(2);
});
it('lets the last hero charge Burst and permanently break an aura on a damaging hit',()=>{
 const s=scene(),[a]=s.chars,b=s.game.battle!,e=b.enemies[0],mv=toTableMove(getMove('tackle'));
 b.enraged=[e.id];
 for(let i=0;i<4;i++)tacticsDamage(b,a,e,mv,1,[a],noop);
 expect(b.link).toBe(4);
 prepare(b,a,'burst',[a]);
 expect(tacticsDamage(b,a,e,mv,0,[a],noop)).toBe(0);
 expect(b.brokenAuras).toBeUndefined();
 expect(tacticsDamage(b,a,e,mv,1,[a],noop)).toBe(11);
 expect(b.brokenAuras).toEqual([e.id]);
 expect(b.enraged).toEqual([e.id]);
});

it('carries the surge and shattering hit through referee responses and replay',()=>{
 const s=scene(),[a]=s.chars,b=s.game.battle!,e=b.enemies[0];
 e.hpMax=400;e.hpCur=201;
 a.moves=[toTableMove(getMove('swift'))];a.equipped=['swift'];
 const hit={kind:'move' as const,actor:a.id,target:e.id,name:'swift'};
 const first=adjudicate(s,hit);
 expect(first.game.battle?.surge?.ids).toEqual([e.id]);
 const after=JSON.parse(JSON.stringify(first)) as typeof s;
 const turn=after.game.battle!;
 recordBattle(b,after.game,after.chars);
 expect(after.game.replays![0].frames.some(f=>f.title.includes('Shadow Surge'))).toBe(true);
 after.users.list.push({name:'Dennis',role:'dm'});
 simulate(after,'Dennis',()=>continueSurge(b.id,e.id));
 // Enemy initiative must not let the new guard steal the burst on a spread attack.
 const guard=turn.enemies.find(x=>x.minion)!;
 turn.order.sort((x,y)=>Number(y.id===guard.id)-Number(x.id===guard.id));
 turn.turn=turn.order.findIndex(o=>o.id===a.id);
 expect(turn.order[0].id).toBe(guard.id);
 turn.burst=true;
 const next=adjudicate(after,hit);
 expect(next.game.battle?.last?.shattered).toBe(e.id);
 expect(next.game.battle?.surge).toBeUndefined();
 expect(next.game.battle?.brokenAuras).toEqual([e.id]);
});
it('lets the DM award Link once without advancing initiative',()=>{
 const s=scene(),b=s.game.battle!,turn=b.turn;
 s.users.list.push({name:'Dennis',role:'dm'});
 simulate(s,'Dennis',()=>{
  expect(openChallenge('Trap the guard',13,1,context(s))).toBe(true);
  const q=s.game.challenge!;
  expect(decide(q,'link','','')).toBe(true);
  expect(decide(q,'link','','')).toBe(false);
  expect(b.link).toBe(1);
  expect(b.turn).toBe(turn);
 });
});
it('holds a combo through an intervening enemy turn but expires on a skipped follow-up',()=>{
 const s=scene(),b=s.game.battle!,[a,z]=s.chars,e=b.enemies[0];
 simulate(s,'Dennis',()=>{
  b.order=[a,e,z].map(x=>b.order.find(o=>o.id===x.id)!);
  b.turn=0;
  b.combo={actor:a.id,target:e.id,type:'steel',round:b.round};
  nextTurn();
  resolveMove(e,toTableMove(getMove('tackle')),a,{d20:1});
  nextTurn();
  expect(b.combo?.actor).toBe(a.id);
  nextTurn();
  expect(b.combo).toBeUndefined();
 });
});
