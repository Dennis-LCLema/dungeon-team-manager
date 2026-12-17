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
