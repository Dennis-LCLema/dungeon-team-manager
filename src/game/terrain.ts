import type {Battle,Fighter} from './types';

export const terrain={
  pillar:['Drop the pillar','Interrupt all pending last stands and clear attack warnings.'],
  barricade:['Take cover','Each standing hero blocks 4 damage on the next hit.'],
  brazier:['Light the brazier','Replace the weather with sun. Fire +2, Water −2.']
} as const;
export type Feature=keyof typeof terrain;
export type FieldState={
  used?:Feature[]; locked?:boolean; cover?:string[];
  stand?:Record<string,'charging'|'armed'|'spent'>;
  tripwire?:boolean; objective?:string;
  peaceful?:boolean; noFinale?:boolean; encore?:number;
};
export function activateTerrain(b:Battle,key:Feature,standing:Fighter[]){
  const f=b.field??={};
  if(!Object.hasOwn(terrain,key)||f.locked||f.used?.includes(key))throw Error('Terrain unavailable.');
  if(key==='pillar'){
    if(!Object.values(f.stand||{}).some(v=>v!=='spent')&&!Object.values(b.warnings||{}).some(Boolean))
      throw Error('Wait for a warning.');
    for(const id in f.stand)f.stand[id]='spent';
    b.warnings={};
  }
  if(key==='barricade')f.cover=standing.map(x=>x.id);
  if(key==='brazier')b.weather='sun';
  (f.used??=[]).push(key);
}
export function detectLastStand(b:Battle){
  if(b.result||b.field?.peaceful)return;
  for(const e of b.enemies){
    if(e.side!=='enemy'||!(e.boss||e.gatekeeper)||e.outReason||e.hpCur<=0||e.hpCur*100>e.hpMax*15||b.field?.stand?.[e.id])continue;
    const f=b.field??={};
    (f.stand??={})[e.id]='charging';
    if(b.warnings)delete b.warnings[e.id];
    b.log.unshift(e.name+' prepares a last stand! One attack to prepare, then +6. Drop the pillar to interrupt.');
  }
}
export function spendStand(b:Battle,id:string){
  const phases=b.field?.stand;
  if(!phases||!phases[id]||phases[id]==='spent')return;
  const armed=phases[id]==='armed';
  phases[id]=armed?'spent':'armed';
  return armed?'Last stand spent.':'Last stand armed! Next attack gains 6 damage per hero hit.';
}
