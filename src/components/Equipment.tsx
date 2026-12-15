import type {Fighter} from '../game/types';
import {defOf,matchedSet,rankOf} from '../game/rules';
import {ItemArt} from './ItemArt';
import './equipment.css';

const slots=[['weapon','Weapon'],['armor','Armor'],['held','Held item']] as const;
export function gearSummary(c:Fighter){
  return slots.map(([key,label])=>label+' · '+(c[key]?.name||'Empty')).join(', ');
}

export function Equipment({c,small=false,pulse}:{c:Fighter;small?:boolean;pulse?:{id:string;slot:string}}){
  return <span className={small?'kit-icons':'kit-full'}>
    {slots.map(([key,label])=>{
      const item=c[key], rank=rankOf(c,item?.itemId), def=defOf(item);
      const badge=<span className={'kit-icon kit-'+key+(!item?' vacant':'')+(pulse?.slot===key?' triggered':'')} key={pulse?.slot===key?pulse.id:key}
        data-item={item?.itemId} title={label+' · '+(item?.name||'Empty')} aria-hidden="true">
        {item?<ItemArt id={item.itemId}/>:<span>–</span>}
      </span>;
      if(small)return badge;
      return <span className="kit-slot" key={key}>{badge}
        <span><small>{label}</small><b>{item?.name||'Empty'}{rank?' +'+rank:''}</b>
          {item && <span className="kit-rule">{def?.d}{rank?' Upgraded +'+rank+(key==='armor'?' to both Guards.':' damage.'):''}</span>}
        </span>
      </span>;
    })}
    {!small && matchedSet(c) && <b className="tag good">Matching set · +1 damage</b>}
  </span>;
}
