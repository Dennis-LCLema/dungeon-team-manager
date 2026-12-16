import {beforeAll,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {setDex} from './dex';
import {blankShared,simulate} from './store';
import {addItemTo,applyItem,createChar} from './rules';
import {ITEM_BY_ID} from './data';
import {startBattle,beginBattle,openInitiative,buildEnemy,chooseInit,setInitRoll} from './battle';
import {adjudicate,combatState} from './referee';
import {headliner,threat} from './entrance';
import {combineRolls} from './initiative';
import {shareChart,mapFor,sensedRooms,visibleRoom,visiblePath,knownRoom,genFloor} from './explore';
import type {FloorMap} from './types';
beforeAll(()=>setDex(JSON.parse(readFileSync('public/dex.json','utf8'))));

it('picks the main threat, excludes allies and leaves ordinary encounters alone',()=>{
 const e=buildEnemy('Zubat',3,false,'enemy');
 expect(headliner([e,{...e,side:'npc',boss:true}])).toBeUndefined();
 for(const hunt of ['titan','guardian','alpha','mega'] as const)expect(threat({...e,hunt})).toBe(hunt);
 expect(threat({...e,role:'alpha'})).toBe('alpha');
 expect(threat({...e,boss:true,rift:true})).toBe('rift');
 expect(threat({...e,boss:true})).toBe('boss');
 expect(headliner([{...e,role:'alpha'},{...e,gatekeeper:true}])?.gatekeeper).toBe(true);
});

it('requires the DM to start the encounter, release the intro and begin combat after initiative',()=>{
 const s=blankShared(),c=createChar('Riolu','Scout','Luis',3);
 s.chars=[c];
 const start=()=>startBattle([c.id],[{...buildEnemy('Zubat',3,false,'enemy'),gatekeeper:true}],null,'normal');
 simulate(s,'Luis',start);
 expect(s.game.battle).toBeNull();
 simulate(s,'Dennis',start);
 const b=s.game.battle!;
 expect(b.entrance).toBe(b.enemies[0].id);
 simulate(s,'Luis',()=>{openInitiative(b.id);chooseInit(c.id,true);beginBattle()});
 simulate(s,'Dennis',()=>{openInitiative('stale');setInitRoll(c.id,17);beginBattle()});
 expect(b.order.find(o=>o.id===c.id)?.wait).toBe(true);
 expect(b.entrance).toBeTruthy();
 expect(combineRolls(b,b,b)).toBeNull();
 expect(()=>adjudicate(combatState(s,'Luis'),{kind:'initiative',actor:c.id})).toThrow(/open initiative/);
 simulate(s,'Dennis',()=>{openInitiative(b.id);beginBattle()});
 expect(b.entrance).toBeUndefined();
 simulate(s,'Luis',()=>{chooseInit(c.id,false);beginBattle()});
 expect(b.phase).toBe('intro');
 simulate(s,'Dennis',beginBattle);
 expect(b.phase).toBe('fight');
});

function floor(){
 const s=blankShared();
 s.chars=[createChar('Riolu','Scout','Luis',3),createChar('Aron','Rock','Juan',3)];
 const m:FloorMap={w:4,h:1,pos:'0,0',cells:{'0,0':{t:'start',v:true},'1,0':{t:'enemy'},'2,0':{t:'trap'},'3,0':{t:'boss'}},
 edges:{'0,0|1,0':1,'1,0|2,0':1,'2,0|3,0':1}};
 s.dungeon={name:'Test',state:'in',floor:1,map:m};
 return {s,m};
}
it('partitions map views and keeps private reveals when revoking a public chart',()=>{
 const {s,m}=floor();
 simulate(s,'Luis',()=>shareChart('*',[],true));
 expect(m.charts).toBeUndefined();
 expect(visiblePath(mapFor(m,'Dennis',true),'2,0','3,0')).toBe(true);
 expect(sensedRooms(m,14)).toEqual([]);
 expect(sensedRooms(m,15)).toEqual(['1,0']);
 expect(sensedRooms(m,20)).toHaveLength(4);
 simulate(s,'Dennis',()=>shareChart('luis',['2,0']));
 expect(visibleRoom(mapFor(m,'Luis'),'2,0')).toBe(true);
 expect(knownRoom(mapFor(m,'Juan'),'2,0')).toBe(false);
 simulate(s,'Dennis',()=>shareChart('*',[],true));
 expect(visibleRoom(mapFor(m,'Juan'),'3,0')).toBe(true);
 simulate(s,'Dennis',()=>shareChart('*',[]));
 expect(visibleRoom(mapFor(m,'Luis'),'2,0')).toBe(true);
 expect(visibleRoom(mapFor(m,'Juan'),'3,0')).toBe(false);
 expect(m.pos).toBe('0,0');
 expect(genFloor(s.dungeon).charts).toBeUndefined();
});
it.each([['trapsee','2,0'],['eyedrop','2,0'],['mapfrag','3,0'],['luminous','1,0']])('applies and consumes a %s across fog', (id,key)=>{
 const {s,m}=floor(),hero=s.chars[0];
 simulate(s,'Luis',()=>{
   addItemTo(hero.items,ITEM_BY_ID[id],1);
   expect(applyItem(hero,0,null,false)?.ok).toBe(true);
 });
 expect(hero.items).toHaveLength(0);
 expect(visibleRoom(mapFor(m,'Juan'),key)).toBe(true);
 expect(m.discovery).toContain(ITEM_BY_ID[id].n);
});
