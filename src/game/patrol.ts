import type {FloorMap} from './types';

export type Trail={
  id:string; pos:string; kind:'rivals'|'wild'; steps:number;
  paused?:boolean; gone?:boolean; advantage?:boolean;
  site:string; puzzle:number; sequence:number[]; solved?:string;
};

export function trailFor(m:FloorMap,id:string,kind:Trail['kind'],puzzle:number):Trail{
  const pos=Object.keys(m.cells).filter(k=>k!==m.pos).pop()||m.pos;
  return {id,kind,pos,steps:0,site:m.pos,puzzle,sequence:[]};
}

// The patrol follows open corridors every other step. Crossing paths also counts.
export function advancePatrol(m:FloorMap,to:string){
  const t=m.trail;
  if(!t||t.gone||t.paused||to===m.pos)return;
  t.steps++;
  if(t.pos===to||t.pos===m.pos){t.pos=to;return;}
  if(t.steps%2)return;
  const queue=[to],seen=new Set(queue);
  for(const key of queue){
    for(const edge of Object.keys(m.edges)){
      const [a,b]=edge.split('|');
      const next=key===a?b:key===b?a:null;
      if(!next||seen.has(next)||!m.cells[next])continue;
      if(next===t.pos){t.pos=key;return;}
      seen.add(next);
      queue.push(next);
    }
  }
}
