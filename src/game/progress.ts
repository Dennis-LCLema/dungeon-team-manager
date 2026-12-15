import type {Char,World} from './types';

export const factions=['Guild','Merchants','Scouts'];
export const reputation=(w:World,g:string)=>(w.history||[]).reduce((n,h)=>n+(h.group===g?h.change||0:0),0);
export const standing=(points:number)=>points>=5?'Allied':points>=3?'Trusted':points>=1?'Known':points<0?'Wary':'Neutral';

export function milestones(w:World){
  return [
    {title:'Guild Envoy',goal:'Complete quests',count:w.quests.filter(q=>q.done).length,need:3},
    {title:'Gatebreaker',goal:'Clear Labyrinth floors',count:w.deepest||0,need:5},
    {title:'Rift Warden',goal:'Seal a rift',count:Object.values(w.rifts).filter(r=>r==='cleared').length,need:1},
    {title:'Master Hunter',goal:'Collect unique bounties',count:new Set(w.bounties).size,need:4},
    {title:'Rival Champion',goal:'Win rival battles',count:w.rematches||0,need:2},
    ...factions.map((g,i)=>({title:['Guild Banner','Silver Tongue','Pathfinder'][i],goal:g+' reputation',count:reputation(w,g),need:3}))
  ];
}
export function titles(w:World,c:Char){
  return ['Explorer',...milestones(w).filter(m=>m.count>=m.need).map(m=>m.title),
    ...(c.level>=10?['Veteran']:[]),...(c.history?.length?['Transformed']:[]),
    ...(Object.values(c.forge||{}).some(n=>n>=2)?['Master Smith']:[])];
}
