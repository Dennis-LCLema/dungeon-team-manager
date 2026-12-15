import {beforeAll,afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {ITEM_BY_ID} from './data';
import {setDex} from './dex';
import {blankShared,simulate} from './store';
import {compare} from './comparison';
import {completeQuest,createChar} from './rules';
import {titles,reputation,standing} from './progress';
import {enterRoom,openSeal,visiblePath} from './explore';

beforeAll(()=>setDex(JSON.parse(readFileSync('public/dex.json','utf8'))));
afterEach(()=>{vi.restoreAllMocks();});

it('compares slot replacement and set bonuses without rolling or changing gear',()=>{
  const c=createChar('Riolu','River','Luis',5);
  c.weapon={itemId:'ironclaws',name:'Iron Claws'};
  c.armor={itemId:'ironscalemail',name:'Iron Scale Mail'};
  const old=structuredClone(c);
  const rng=vi.spyOn(Math,'random');
  expect(compare(c,ITEM_BY_ID.dawnwand)).toEqual(expect.arrayContaining([
    {key:'Physical hit',from:1,to:0},{key:'Special hit',from:0,to:1},
    {key:'Set bonus',from:'Active',to:'Off'}
  ]));
  expect(compare(c,ITEM_BY_ID.powerband).some(x=>x.key==='ATK')).toBe(true);
  expect(compare(c,ITEM_BY_ID.razorfangblade).some(x=>x.to==='1d4')).toBe(true);
  expect(compare(c,ITEM_BY_ID.pearl)).toEqual([]);
  expect(rng).not.toHaveBeenCalled();
  expect(c).toEqual(old);
});

it.each([0.01,0.99])('reveals a connected optional room only once and only for the DM (%s)',chance=>{
  const s=blankShared();
  s.users.list=[{name:'DM',role:'dm'},{name:'Luis',role:'player'}];
  s.dungeon={state:'in',name:'Ruins',floor:1,map:{w:3,h:2,pos:'1,0',cells:{
    '0,0':{t:'start',v:true},'1,0':{t:'seal',ev:{puzzle:0},v:true},'2,0':{t:'stairs'}
  },edges:{'0,0|1,0':1,'1,0|2,0':1}}};
  const map=s.dungeon.map!;
  simulate(s,'Luis',()=>openSeal('1,0',2));
  expect(map.cells['1,0'].done).toBeFalsy();
  simulate(s,'DM',()=>{
    openSeal('1,0',1);
    expect(map.cells['1,0'].ev?.clue).toBe(true);
    vi.spyOn(Math,'random').mockReturnValueOnce(chance);
    openSeal('1,0',2);
    openSeal('1,0',2);
    expect(reputation(s.world,'Scouts')).toBe(1);
    expect(visiblePath(map,'1,0','1,1')).toBe(true);
    expect(map.cells['2,0'].t).toBe('stairs');
    enterRoom('1,1');
    const room=map.cells['1,1'];
    expect(room.t).toBe(chance<.5?'shop':'treasure');
    if(room.t==='shop'){
      expect(room.ev?.stock).toHaveLength(4);
      for(const l of room.ev!.stock!)expect(l.price).toBe(Math.round(l.base!*.8));
      const ids=room.ev!.stock!.map(i=>i.id);
      enterRoom('1,0');enterRoom('1,1');
      expect(room.ev!.stock!.map(i=>i.id)).toEqual(ids);
    }
  });
});

it('grants reputation once and unlocks campaign and individual titles',()=>{
  const s=blankShared(),c=createChar('Riolu','River','Luis',5);
  expect(titles(s.world,c)).toEqual(['Explorer']);
  simulate(s,'DM',()=>{
    for(const id of ['a','b','c']){
      s.world.quests.push({id,title:id,giver:'Scout',xp:0,poke:0});
      completeQuest(s,id);completeQuest(s,id);
    }
  });
  expect(reputation(s.world,'Guild')).toBe(3);
  expect(standing(3)).toBe('Trusted');
  expect(titles(s.world,c)).toContain('Guild Envoy');
  expect(titles(s.world,c)).not.toContain('Master Smith');
  c.forge={ironclaws:2};
  expect(titles(s.world,c)).toContain('Master Smith');
});
