import {attempt,decide,openChallenge,scene,tally,undoCheck} from './challenge';
import {beforeAll, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {setDex,getMove} from './dex';
import {blankShared,simulate} from './store';
import {createChar,toTableMove} from './rules';
import {buildEnemy,startBattle} from './battle';
import {rule,type Ruling} from './ruling';

beforeAll(()=>setDex(JSON.parse(readFileSync('public/dex.json','utf8'))));

function setup(){
  const s=blankShared(), c=createChar('Riolu','Scout','Luis',3);
  const mv=toTableMove(getMove('swift'));
  c.moves=[mv]; c.equipped=[mv.name]; s.chars=[c];
  s.dungeon={state:'in',name:'Hall',floor:1,map:{w:2,h:1,pos:'0,0',edges:{},cells:{
    '0,0':{t:'start',v:true},'1,0':{t:'empty'}
  }}};
  return {s,c,mv};
}
const travel:Ruling={kind:'move',from:'0,0',to:'1,0',dungeon:'Hall',floor:1};
it('keeps rulings DM-only and rejects invalid or stale PP changes',()=>{
  const {s,c,mv}=setup(), id=c.id;
  const pp={kind:'pp',id,move:mv.name,before:mv.ppCur,value:0} as const;
  simulate(s,'Luis',()=>{
    expect(rule(pp,'')).toBe(false);
    expect(rule({kind:'inspiration',id,grant:true},'')).toBe(false);
    expect(rule(travel,'')).toBe(false);
    expect(rule({kind:'note'},'skip')).toBe(false);
  });
  expect(s.log.entries).toHaveLength(0);
  simulate(s,'Dennis',()=>{
    for(const value of [-1,0.5,Infinity,999])expect(rule({...pp,value},'')).toBe(false);
    expect(rule(pp,'spent')).toBe(true);
    expect(rule({...pp,value:1},'stale')).toBe(false);
    expect(mv.ppCur).toBe(0);
    expect(rule({...pp,before:0,value:1},'refund')).toBe(true);
    expect(mv.ppCur).toBe(1);
    expect(rule({kind:'inspiration',id,grant:true},'')).toBe(true);
    expect(c.inspired).toBe(true);
    expect(rule({kind:'inspiration',id,grant:false},'')).toBe(true);
    expect(c.inspired).toBe(false);
  });
});
it('moves only on the expected floor, entering the room once',()=>{
  const {s}=setup();
  simulate(s,'Dennis',()=>{
    expect(rule({...travel,floor:2},'')).toBe(false);
    expect(rule(travel,'Secret tunnel')).toBe(true);
    expect(rule(travel,'')).toBe(false);
  });
  expect(s.dungeon.map?.cells['1,0'].done).toBe(true);
  expect(s.log.entries[0].text).toContain('Secret tunnel');
});
it('blocks relocation during a battle and records the decision without using a turn',()=>{
  const {s,c}=setup();
  simulate(s,'Dennis',()=>{
    startBattle([c.id],[buildEnemy('Zubat',3,false,'enemy')],null,'normal');
    const b=s.game.battle!, turn=b.turn;
    expect(rule(travel,'',b.id)).toBe(false);
    expect(rule({kind:'note'},'stale')).toBe(false);
    expect(rule({kind:'note'},'Free action',b.id)).toBe(true);
    expect(b.log[0]).toBe(s.log.entries[0].text);
    expect(b.turn).toBe(turn);
  });
});
it('checks DM authority, natural rolls, correction, duplicate submissions and scene changes',()=>{
  const {s,c}=setup();
  s.dungeon={state:'idle',name:''};
  const start=()=>openChallenge('Negotiate',12,2,scene(s));
  simulate(s,'Luis',()=>expect(start()).toBe(false));
  simulate(s,'Dennis',()=>expect(start()).toBe(true));
  const q=s.game.challenge!;
  simulate(s,'Luis',()=>{
    expect(attempt(q,c.id,'heart',20)).toBe(false);
    expect(decide(q,'inspire',c.id,'')).toBe(false);
  });
  simulate(s,'Dennis',()=>{
    const old={...q};
    expect(attempt(q,c.id,'heart',21)).toBe(false);
    expect(attempt(q,c.id,'heart',20)).toBe(true);
    expect(attempt(old,c.id,'heart',20)).toBe(false);
    expect(attempt(q,c.id,'heart',1)).toBe(true);
    expect(tally(q)).toEqual({wins:1,misses:1,done:false});
    expect(undoCheck(q)).toBe(true);
    expect(attempt(q,c.id,'heart',20)).toBe(true);
    expect(attempt(q,c.id,'heart')).toBe(false);
    s.world.at='elsewhere';
    expect(decide(q,'inspire',c.id,'')).toBe(false);
    expect(decide(q,'cancel','','')).toBe(true);
    expect(start()).toBe(true);
    expect(decide(s.game.challenge!,'inspire',c.id,'Parley')).toBe(true);
    expect(c.inspired).toBe(true);
    expect(s.game.challenge).toBeUndefined();
  });
});
it('adds nearby intel without moving, overwriting charts or claiming rooms',()=>{
  const {s}=setup(),m=s.dungeon.map!;
  m.edges={'0,0|1,0':1};
  m.charts=[{recipient:'*',rooms:['0,0']},{recipient:'luis',rooms:['1,0']}];
  simulate(s,'Dennis',()=>{
    expect(openChallenge('Scout',13,1,scene(s))).toBe(true);
    expect(decide(s.game.challenge!,'scout','','')).toBe(true);
    expect(m.charts).toContainEqual({recipient:'luis',rooms:['1,0']});
    expect(m.charts?.find(x=>x.recipient==='*')?.rooms).toEqual(['0,0','1,0']);
    expect(m.pos).toBe('0,0');
    expect(m.cells['1,0'].done).toBeFalsy();
  });
});
