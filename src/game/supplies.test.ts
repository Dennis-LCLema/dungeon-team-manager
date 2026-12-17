import {beforeAll,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {blankShared,simulate} from './store';
import {getMove,setDex,dex,HOMEBREW} from './dex';
import {mapNb} from './explore';
import {buildEnemy,moveHelp,resolveMove,startBattle} from './battle';
import {createChar,maxHP,nameOf,tmDef,toTableMove} from './rules';
import {openSupply,supplyStamp,supplyKit} from './supplies';
import {T} from '../lib/util';

beforeAll(()=>setDex(JSON.parse(readFileSync('public/dex.json','utf8'))));
const move=(id:string)=>toTableMove(getMove(id));
const order={recipient:'*',weapon:'auto',armor:'auto',recovery:true,revive:true};
function setup(){
  const s=blankShared(),a=createChar('Riolu','Scout','Luis',5),b=createChar('Mr. Mime','','Juan',5);
  s.chars=[a,b];
  a.moves=[move('tackle')];b.moves=[move('swift')];
  for(const c of s.chars){c.inDungeon=true;c.equipped=[c.moves[0].name];c.items=[];}
  s.dungeon={state:'in',kind:'labyrinth',name:'Ruins',floor:5,map:{w:2,h:1,pos:'0,0',cells:{'0,0':{t:'boss',v:true}},edges:{}}};
  return {s,a,b};
}

it('resupplies a defeated party once and preserves the boss for a retry',()=>{
  const {s,a,b}=setup(),m=s.dungeon.map!;
  a.hpCur=0;
  simulate(s,'Luis',()=>expect(openSupply(order,supplyStamp(order))).toBe(false));
  simulate(s,'Dennis',()=>{
    expect(supplyKit(a,order)[0].id).toBe('spikedbracer');
    expect(supplyKit(b,order)[0].id).toBe('focuscrystal');
    const stamp=supplyStamp(order);
    expect(openSupply(order,stamp)).toBe(true);
    expect(openSupply(order,stamp)).toBe(false);
    expect(m.pos).toBe('1,0');
    expect(mapNb(m,m.pos)).toEqual(['0,0']);
    expect(m.cells['0,0']).toEqual({t:'boss',v:true});
    expect(a.hpCur).toBe(Math.ceil(maxHP(a)/2));
    expect(a.items.some(i=>i.itemId==='revive')).toBe(false);
    expect(b.items.some(i=>i.itemId==='revive')).toBe(true);
  });
});
it('supports packed maps, single recipients and manual gear without free healing',()=>{
  const {s,a,b}=setup(),m=s.dungeon.map!;
  m.cells['1,0']={t:'stairs'};a.hpCur=0;
  const one={...order,recipient:a.id,revive:false,weapon:'prismblade',armor:''};
  simulate(s,'Dennis',()=>{
    expect(openSupply(one,supplyStamp(one))).toBe(true);
    expect(m.cells['0,0'].t).toBe('boss');
    expect(m.cells['0,0'].supply?.count).toBe(1);
    expect(a.items[0].itemId).toBe('prismblade');
    expect(a.hpCur).toBe(0);
    expect(b.items).toHaveLength(0);
    startBattle([b.id],[buildEnemy('Zubat',5,false,'enemy')],null,'normal');
    expect(openSupply(one,supplyStamp(one))).toBe(false);
  });
});
it('resolves every catalogue entry, species learnset, TM and tabletop description',()=>{
  for(const x of Object.values(dex().s))for(const [key] of x.l)if(!dex().m[key])throw Error(x.n+' missing '+key);
  for(const [key,[label]] of Object.entries(dex().m)){
    const m=move(label);
    expect(T(m.name),key).toBe(label);
    expect(moveHelp(m).length,key).toBeGreaterThan(5);
    expect(tmDef(key).fx.tm).toBe(key);
    expect(m.ppMax===null||m.ppMax>0).toBe(true);
    if(m.cls!=='status')expect(m.dice).toMatch(/^\d+d\d+$/);
  }
  expect(new Set(Object.values(HOMEBREW).map(x=>x.m[1])).size).toBe(18);
});
it('uses tabletop effects on old saves, targets actual recipients and spends PP',()=>{
  const {s,a,b}=setup();
  simulate(s,'Dennis',()=>{
    const e=buildEnemy('Ho-Oh',10,false,'enemy');
    expect(nameOf(e)).toBe('Ho-Oh');
    expect(nameOf(b)).toBe('Mr. Mime');
    startBattle([a.id,b.id],[e],null,'normal');
    const battle=s.game.battle!, foe=battle.enemies[0];
    const spikes=move('spikes');spikes.desc='Hurts grounded foes on switch-in.';
    resolveMove(a,spikes,foe);
    expect(battle.stage?.[foe.id].def).toBe(-1);
    a.hpCur=b.hpCur=1;
    const pulse=move('rallypulse'), healed=resolveMove(a,pulse,foe);
    expect(healed?.targetIds?.sort()).toEqual([a.id,b.id].sort());
    expect(a.hpCur).toBeGreaterThan(1);
    expect(b.hpCur).toBeGreaterThan(1);
    expect(resolveMove(a,pulse,foe)).toBeNull();
    const blessing=move('revivalblessing');
    expect(()=>resolveMove(a,blessing,foe)).toThrow('No fainted ally');
    expect(blessing.ppCur).toBe(1);
    b.hpCur=0;
    expect(resolveMove(a,blessing,foe)?.targetId).toBe(b.id);
    expect(b.hpCur).toBe(Math.ceil(maxHP(b)/2));
    expect(blessing.ppCur).toBe(0);
    const pivot=move('uturn');
    expect(resolveMove(a,pivot,foe,{d20:20,dmg:1})?.hit).toBe(true);
    expect(battle.flags?.[a.id].edge).toBe(true);
    expect(pivot.ppCur).toBe(pivot.ppMax!-1);
  });
});
