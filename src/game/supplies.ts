import {ITEM_BY_ID} from './data';
import {ek,freeSide,partyChars} from './explore';
import {addItemTo,applyItem,equippedOf,M,nameOf} from './rules';
import {G,addLog,isDM} from './store';
import type {Char,FloorMap} from './types';

export type SupplyOrder={recipient:string; weapon:string; armor:string; recovery:boolean; revive:boolean};
export function supplyKit(c:Char, order:SupplyOrder){
  const attacks=equippedOf(c).filter(m=>m.cls!=='status');
  const physical=attacks.filter(m=>m.cls==='physical').length, special=attacks.length-physical;
  const style=physical===special?(physical?'mixed':M(c,'atk')>=M(c,'spa')?'physical':'special'):physical>special?'physical':'special';
  const tier=c.level>=11?2:c.level>=5?1:0;
  const weapon={mixed:['twinrings','twinrings','prismblade'],physical:['ironclaws','spikedbracer','sunbracers'],special:['dawnwand','focuscrystal','tidalscepter']}[style][tier];
  const armor=M(c,'def')<=M(c,'spd')?['shellplate','marianponcho','stonebark']:['leafcloak','marianponcho','silkveil'];
  return [order.weapon==='auto'?weapon:order.weapon,order.armor==='auto'?armor[tier]:order.armor,
    ...(order.recovery?['sitrus','ether','revive']:[])].filter(Boolean).map(id=>ITEM_BY_ID[id]);
}

// Keep the passage reserved for an unsolved seal. A packed map can host a counter in place.
export function supplyLocation(m:FloorMap){
  const here=m.cells[m.pos];
  if(here.supply || here.t==='seal')return m.pos;
  const next=freeSide(m,m.pos);
  if(!next || Object.keys(m.cells).some(k=>m.cells[k].t==='seal'&&!m.cells[k].done&&freeSide(m,k)===next))return m.pos;
  return next;
}
export function supplyPreview(order:SupplyOrder){
  return partyChars().filter(c=>order.recipient==='*'||c.id===order.recipient).map(c=>({
    id:c.id, name:nameOf(c), items:supplyKit(c,order).map(i=>i.n),
    revive:order.recovery&&order.revive&&c.hpCur<=0
  }));
}
export function supplyStamp(order:SupplyOrder){
  const dg=G().dungeon,m=dg.map!;
  return JSON.stringify([dg.name,dg.floor,m.pos,supplyLocation(m),m.cells[m.pos].supply?.count,supplyPreview(order)]);
}
export function openSupply(order:SupplyOrder,stamp:string){
  const s=G(),dg=s.dungeon,m=dg.map;
  if(!isDM()||s.game.battle||dg.state!=='in'||!m||dg.cleared)return false;
  for(const slot of ['weapon','armor'] as const){
    const id=order[slot];
    if(id&&id!=='auto'&&ITEM_BY_ID[id]?.cat!==slot)return false;
  }
  const recipients=supplyPreview(order);
  if(!recipients.length||!recipients[0].items.length||supplyStamp(order)!==stamp)return false;
  const from=m.pos,to=supplyLocation(m);
  if(from!==to){
    m.cells[to]={t:'supply',v:true,done:true};
    m.edges[ek(from,to)]=1;
    m.pos=to;
  }
  const room=m.cells[to], lines:string[]=[];
  for(const pick of recipients){
    const c=s.chars.find(x=>x.id===pick.id)!;
    for(const item of supplyKit(c,order))addItemTo(c.items,item,1);
    if(pick.revive){
      const result=applyItem(c,c.items.findIndex(x=>x.itemId==='revive'),c,false);
      if(!result?.ok)throw Error('Could not use Revive. No supplies were distributed.');
    }
    lines.push(pick.name+' · '+pick.items.join(', ')+(pick.revive?' (Revive used)':''));
  }
  room.supply={count:(room.supply?.count||0)+1,lines};
  addLog('Supply room · '+dg.name+' F'+dg.floor+' · '+lines.join(' / '),'item');
  return true;
}
