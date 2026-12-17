import { Poncho } from './Poncho';

// Each design pairs a silhouette with a contrasting inlay. Coordinates use a 24-unit grid.
const star='M12 1l3 7 8 1-6 6 2 8-7-4-7 4 2-8-6-6 8-1Z';
const gem='M12 2l9 8-9 12L3 10Z';
const band='M3 6Q12 1 21 6V18Q12 23 3 18Z';
const vest='M3 6l6-4q3 6 6 0l6 4-2 5v9l-7 2-7-2v-9Z';
const ward='M12 2l9 4v6q0 6-9 10-9-4-9-10V6Z';
const orb='M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0';
const wand='M2 19L15 6l3 3L5 22Z';
const palm='M6 22v-4L2 11l3-1 3 2V4l3-1 2 2 3-2 2 3 3 1-1 9-3 6Z';
const feather='M3 22l4-8C2 6 16 2 22 2l-4 9-6 2 4 1-8 3Z';
const dot='M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0';
const facets='M5 10h14M12 3l-3 7 3 10 3-10Z';
const designs:Record<string,[string,string,string]>={
 huntpack:['ff8a68',star,'M7 10l5 4 5-4-5 8Z'],
 huntgrove:['4de0a4',feather,dot],
 huntpeak:['ebc85b',ward,'M4 15l6-9 3 6 3-4 4 7Z'],
 huntprism:['ba8cff',band,facets],
 prismblade:['77e8e9','M3 21l2-6L17 2h5v5L9 19Z','M6 17L20 4M3 10l11 11'],
 stormbow:['8cb9f7','M2 21Q0 1 22 2L17 5Q6 5 5 17Z','M3 21L22 2M6 6l13 13m-6 0h6v-6'],
 oraclelens:['f598db',orb,'M3 12Q12 1 21 12Q12 23 3 12ZM12 9a3 3 0 1 0 .1 0'],
 riftmantle:['9878ff',vest,'M7 4l6 6-3 4 5 7M17 4l-4 6'],
 rescuekit:['57d7af',band,'M10 6h4v4h4v4h-4v4h-4v-4H6v-4h4Z'],
 oathstar:['ffbd34',star,dot],
 dawnwand:['ff995a',wand,'M16 1l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z'],
 twinrings:['fda951','M15 14a6 6 0 1 1-12 0 6 6 0 1 1 12 0','M21 9a6 6 0 1 1-12 0 6 6 0 1 1 12 0M18 7l-3 5-3-5Z'],
 tidalscepter:['37baf8',wand,'M10 10Q12 3 21 2Q23 12 16 14l-1-5Z'],
 sunbracers:['e68230',band,'M12 3l2 6 6 3-6 3-2 6-2-6-6-3 6-3Z'],
 ironclaws:['9fbdd9','M3 18L2 5l6 7 4-10 3 10 7-7-3 14-8 3Z','M5 15h14l-2 4H7Z'],
 spikedbracer:['c28777','M3 19V7l5 3 4-8 4 8 5-3v12Z','M5 14h14v3H5Z'],
 focuscrystal:['db8afe',gem,facets],
 razorfangblade:['bad8ed','M5 15Q16 12 21 2Q22 16 9 19l-5 3-2-3Z','M5 11l8 8-3 2-8-8Z'],
 mysticstaff:['966bee',wand,'M19 2a7 7 0 1 0 3 10Q14 12 19 2Z'],
 championgauntlet:['f7ae32',palm,'M8 10l4 3 6-4-2 7H9Z'],
 pathgauntlet:['53cba7',palm,'M14 7l3 6-6 4-2-6Z'],
 cloudweave:['86d8fd',vest,'M5 15q-2-5 3-5 4-6 8 0 5 0 3 5Z'],
 stonebark:['ab8059',vest,'M6 8l6 6 6-6v5l-6 6-6-6Z'],
 silkveil:['b498ed','M2 20Q5 1 12 2q7-1 10 18L12 17Z','M13 5q-2 6 4 7Q8 17 8 9Z'],
 shellplate:['6bd7c7','M12 22Q-4 11 5 6l7-4 7 4q9 5-7 16Z','M6 8l6 11-2-13h4l-2 13 6-11Z'],
 leafcloak:['6ad05e','M3 21Q13 7 4 5L17 2l5 18-9-3Z','M8 15Q6 7 16 6q1 9-8 9Z'],
 ironscalemail:['a5bdcf',vest,'M5 9l7 3 7-3-7 7Z M6 15l6 3 6-3-6 6Z'],
 mirrormantle:['62bfec',vest,'M12 6l5 6-5 7-5-7Z'],
 dragonhide:['e77462',vest,'M6 6l6 3 6-3-3 10-3 3-3-3Z'],
 titansaegis:['f4ac38',ward,'M5 8h14l-4 3-3 9-3-9Z'],
 wardenaegis:['699bf1',ward,'M12 4l3 6 4 2-4 2-3 5-3-5-4-2 4-2Z'],
 powerband:['f46e56',band,'M14 3L6 14h5l-1 7 8-11h-5Z'],
 specialband:['8088f3',band,dot],
 defensescarf:['80bdee','M2 6l17-2 3 6-7 4 5 7H9l1-7-8-3Z','M4 8l8 2 7-3-7 6Z'],
 zincband:['90beca',band,'M7 8h11l-6 6h5v3H6l6-6H7Z'],
 heartbandana:['fa82ad','M2 5h20L12 21Z','M12 15q-10-8 0-6 10-2 0 6Z'],
 quickclaw:['ffe27c','M3 22Q14 12 7 2l12 3q3 13-16 17Z','M7 4l13 3-1 4-11-4Z'],
 scopelens:['5fcbe5',orb,'M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0M8 11l4-3-2 4Z'],
 leftovers:['ff7979','M4 5q8 3 16 0l-5 7 5 8H4l5-8Z','M7 9h10l-3 4 2 4H8l2-4Z'],
 focussash:['ff6464','M3 6l17-2 1 7-7 1 6 8-8 1-4-9H3Z','M4 8l15-2v2L4 10Z'],
 lifeorb:['d672f2',orb,'M12 19Q-2 8 8 6l4 3 4-3Q26 8 12 19Z'],
 soothebell:['fcd263','M3 18Q7 14 6 8a6 6 0 1 1 12 0q-1 6 3 10Z','M4 15h16v3H4ZM9 19h6l-3 4Z'],
 everstone:['b8ab9a','M2 15l4-10 9-2 7 9-6 8H6Z','M6 6l9-2 3 5-9 2Z'],
 guildbadge:['f8b642',ward,dot],
 dawncharm:['ff9a68',orb,'M4 14h16l-8-9Z'],
 charcoal:['af776b','M5 6l10-4 5 4-2 13-11 3-4-5Z','M5 7l9-4 4 3-8 5Z'],
 mysticwater:['42c7ff','M12 2Q29 21 12 22-5 21 12 2Z','M6 14q5 5 10 2-6 8-10-2Z'],
 miracleseed:['b7ce47','M12 22Q-4 16 13 3q17 14-1 19Z','M12 18Q8 7 21 4q0 10-9 14Z'],
 magnet:['ef6268','M3 3h6v10q3 6 6 0V3h6v12Q12 29 3 15Z','M3 4h6v5H3ZM15 4h6v5h-6Z'],
 nevermeltice:['7ce4fc',gem,'M12 4v16M5 9l14 6M5 15l14-6'],
 blackbelt:['737993',band,'M8 8h8v8H8ZM2 11h6M16 11h6'],
 poisonbarb:['dd78ce','M2 10l20-8-8 20-3-9Z','M6 10l12-5-7 7Z'],
 softsand:['eab866','M1 20L9 7l6 4 8 9Z','M5 15l4-7 3 6Z'],
 sharpbeak:['ffb955','M2 18Q5 2 20 5l1 12-9-5Z','M3 17l9-5 8 5Z'],
 twistedspoon:['ead298',wand,'M13 11Q11 3 21 2q2 10-8 9Z'],
 silverpowder:['d4def8','M4 20Q2 11 9 7L6 2h12l-3 5q8 4 5 13Z','M6 13h12l-6 6Z'],
 hardstone:['b39c86','M3 17L5 6l11-4 6 14-9 6Z','M6 7l9-4-3 10Z'],
 spelltag:['b69be3','M4 6l10-4 7 16-10 4Z','M8 8l6-2 3 9-5 2Z'],
 dragonfang:['ac98ff','M5 2l15 4Q20 20 3 22 13 14 5 2Z','M6 3l13 4-2 4-9-3Z'],
 blackglasses:['757da1','M1 7l11 2 11-2-2 10-6 1-3-6-3 6-6-1Z','M3 9l5 1-4 3ZM15 10l5-1-4 4Z'],
 metalcoat:['a6c6da',vest,'M8 4l4 4 4-4-4 16Z'],
 fairyfeather:['ff92cd',feather,'M6 18L18 6'],
 silkscarf:['eadabc','M2 5l18-2 2 9-9 2 4 8H9l-2-9H3Z','M4 8l16-3v4L5 11Z'],
};
export function ItemArt({id}:{id:string}){
  if(id==='marianponcho')return <Poncho/>;
  const [color,shape,detail]=designs[id]||['98a7bc',gem,dot];
  return <svg viewBox="0 0 24 24" aria-hidden="true" stroke="#18253b" strokeLinejoin="round" strokeLinecap="round">
    <path d={shape} fill={'#'+color} strokeWidth="1.6"/>
    <path d={detail} fill="#fff4c8" strokeWidth="1.1"/>
  </svg>;
}
