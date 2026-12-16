import type {Enemy} from './types';

export function threat(e:Enemy){
  if(e.side!=='enemy')return;
  if(e.gatekeeper)return 'gate';
  if(e.hunt)return e.hunt;
  if(e.boss)return e.rift?'rift':'boss';
  if(e.role==='alpha')return 'alpha';
}

export function headliner(enemies:Enemy[]){
  const priority=['gate','titan','guardian','rift','boss','mega','alpha'];
  for(const key of priority){
    const found=enemies.find(e=>threat(e)===key);
    if(found)return found;
  }
}
