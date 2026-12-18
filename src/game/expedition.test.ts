import {beforeAll,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {setDex,getMove} from './dex';
import {blankShared,simulate} from './store';
import {stageEncounter,expedition,type Encounter} from './expedition';
import {createChar,toTableMove} from './rules';
import {advancePatrol,trailFor} from './patrol';
import {scene} from './challenge';
import {detectLastStand,spendStand} from './terrain';
import {prepare,tacticsDamage} from './strategy';
import {resolveMove} from './battle';
import {adjudicate} from './referee';
import type {FloorMap} from './types';

beforeAll(()=>setDex(JSON.parse(readFileSync('public/dex.json','utf8'))));
const custom:Encounter={name:'Warden',species:'Zubat',level:5,count:2,rank:'guardian',hazard:'rain',opening:'jump',objective:'Protect the bridge',trap:true};
function setup(){
  const s=blankShared(),c=createChar('Riolu','Scout','Luis',5);
  const m:FloorMap={w:3,h:1,cells:{'0,0':{t:'start',v:true},'1,0':{t:'trap'},'2,0':{t:'stairs'}},pos:'0,0',edges:{'0,0|1,0':1,'1,0|2,0':1}};
  m.trail=trailFor(m,'a','rivals',0);
  s.dungeon={name:'Test',state:'in',floor:1,map:m,lvl:5};
  s.chars=[c];
  return {s,c,m,t:m.trail};
}
it('tracks corridor movement, pause and intercepts',()=>{
  const {m,t}=setup();
  t.paused=true;
  advancePatrol(m,'1,0');
  expect(t.steps).toBe(0);
  t.paused=false;
  advancePatrol(m,'1,0');m.pos='1,0';
  expect(t.pos).toBe('2,0');
  advancePatrol(m,'0,0');m.pos='0,0';
  expect(t.pos).toBe('1,0');
  advancePatrol(m,'1,0');
  expect(t.pos).toBe('1,0');
});
it('guards DM actions and makes the puzzle, alarm, map and counterattack persistent',()=>{
  const {s,m,t}=setup();
  m.charts=[{recipient:'luis',rooms:['1,0']}];
  simulate(s,'Luis',()=>{
    expect(expedition('noise',t.id,m.pos)).toBe(false);
    expect(stageEncounter(custom,scene(s))).toBe(false);
  });
  simulate(s,'Dennis',()=>{
    expect(expedition(1,'a',m.pos)).toBe(true);
    expect(t.pos).toBe(m.pos);
    expect(expedition('quiet','a',m.pos)).toBe(false);
    for(const i of [2,0,1])expect(expedition(i,t.id,m.pos)).toBe(true);
    expect(m.charts?.[0].recipient).toBe('luis');
    expect(m.charts?.[1].rooms).toContain('2,0');
    expect(m.cells['1,0'].done).toBeFalsy();
    expect(expedition('noise',t.id,m.pos)).toBe(false);
    expect(expedition('fight',t.id,m.pos)).toBe(true);
    expect(s.game.battle?.surprise).toBe('jump');
    expect(s.game.battle?.enemies[0].rival).toBe(true);
    expect(t.gone).toBe(true);
  });
});
it('offers mutually exclusive quiet and loud routes',()=>{
  for(const choice of ['quiet','noise'] as const){
    const {s,m,t}=setup();
    simulate(s,'Dennis',()=>{
      expect(expedition(choice,t.id,m.pos)).toBe(true);
      expect(!!t.gone).toBe(choice==='quiet');
      expect(!!m.charts).toBe(choice==='noise');
      expect(expedition('bypass',t.id,m.pos)).toBe(false);
    });
  }
});
function fight(){
  const {s,c}=setup();
  simulate(s,'Dennis',()=>{
    expect(stageEncounter({...custom,count:6},scene(s))).toBe(false);
    expect(stageEncounter(custom,scene(s))).toBe(true);
    expect(stageEncounter(custom,scene(s))).toBe(false);
  });
  const b=s.game.battle!;
  b.phase='fight';b.turn=b.order.findIndex(o=>o.id===c.id);
  s.users.list=[{name:'Luis',role:'player'}];
  return {s,b,c,e:b.enemies[0]};
}
it('runs a separate custom fight and applies terrain through the referee once',()=>{
  const {s,b,c}=fight();
  expect(b.room).toBeNull();
  expect(b.enemies).toHaveLength(2);
  expect(b.enemies[0].boss).toBe(true);
  expect(b.weather).toBe('rain');
  const action={kind:'plan',actor:c.id,plan:'brazier'} as const;
  const next=adjudicate(s,action);
  expect(next.game.battle?.weather).toBe('sun');
  expect(next.game.battle?.turn).toBe(b.turn);
  expect(()=>adjudicate(next,action)).toThrow();
  b.field!.locked=true;
  expect(()=>adjudicate(s,action)).toThrow();
});
it('telegraphs a single desperate attack and consumes cover and tripwire once',()=>{
  const {s,b,e,c}=fight(),mv=toTableMove(getMove('tackle'));
  e.hpMax=100;e.hpCur=15;
  detectLastStand(b);
  expect(b.field?.stand?.[e.id]).toBe('charging');
  prepare(b,c,'barricade',[c]);
  const hit=()=>tacticsDamage(b,e,c,mv,5,[c],()=>{});
  expect(hit()).toBe(4);
  expect(hit()).toBe(5);
  simulate(s,'Luis',()=>resolveMove(e,mv,c,{d20:1}));
  expect(b.field?.stand?.[e.id]).toBe('armed');
  expect(hit()).toBe(11);
  spendStand(b,e.id);
  detectLastStand(b);
  expect(hit()).toBe(5);
});
it('lets the party interrupt or the DM suppress the last stand',()=>{
  const {b,c,e}=fight();
  e.hpCur=1;
  b.field!.peaceful=true;detectLastStand(b);
  expect(b.field?.stand).toBeUndefined();
  b.field!.peaceful=false;detectLastStand(b);
  prepare(b,c,'pillar',[c]);
  expect(b.field?.stand?.[e.id]).toBe('spent');
  expect(()=>prepare(b,c,'pillar',[c])).toThrow();
});
