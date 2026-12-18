/* Dungeon crawl and the Labyrinth overworld. State-changing functions run inside update().
   The Labyrinth has 40 floors. Every 5 floors a Gatekeeper guards the way down, and beyond it a new overworld (a Layer)
   opens with Safe Zones, wild areas, two Red Rifts, a Waystone for teleporting, and the next descent. */
import {advancePatrol,trailFor} from './patrol';
import { clampN, roll, toID, uid } from '../lib/util';
import { CAST, FLAVOR, ITEMS, ITEM_BY_ID, LAB_FLOORS, LAYERS, NODE_POS, TOWNS, RAR, RESCUES, THEME, TRAPS, labLvl, layerLvl } from './data';
import { dex } from './dex';
import { G, addLog, me, isDM } from './store';
import type { AreaEv, Dungeon, Enemy, FloorMap, LootLine } from './types';
import { customMove, TIER, addLoot, blessTeam, levelCap, lootLine, lootTeam, pickItem, randomTM, rollChest, rollRarity } from './rules';
import { buildEnemy, buildRivals, specialize } from './battle';

export const ek = (a: string, b: string) => (a < b ? a + '|' + b : b + '|' + a);
export const partyChars = () => { const p = G().chars.filter(c => c.inDungeon); return p.length ? p : G().chars.filter(c => c.player && !c.reserve); };
// Chart recipients are player accounts. A new floor starts with no charts.
export type MapView = FloorMap & { marked?: Set<string> };
export function mapFor(m:FloorMap,player?:string,dm=false):MapView {
  const charts=(m.charts||[]).filter(x=>x.recipient==='*'||x.recipient===player?.toLowerCase());
  return {...m,rev:dm||!!m.rev||charts.some(x=>x.full),marked:new Set(charts.flatMap(x=>x.rooms))};
}
export function sensedRooms(m:FloorMap,total:number){
  if(!Number.isInteger(total)||total<15)return [];
  return total>=20?Object.keys(m.cells):mapNb(m,m.pos).filter(k=>!m.cells[k].v);
}
export function shareChart(recipient:string,rooms:string[],full=false){
  const m=G().dungeon.map;
  if(!m||!isDM()||G().dungeon.state!=='in'||(recipient!=='*'&&!partyChars().some(c=>c.player?.toLowerCase()===recipient)))return;
  const valid=[...new Set(rooms.filter(k=>Object.hasOwn(m.cells,k)))];
  m.charts=(m.charts||[]).filter(x=>x.recipient!==recipient);
  if(full||valid.length)m.charts.push({recipient,rooms:valid,full});
}
export const visibleRoom=(m:MapView,k:string)=>{
  const c=m.cells[k];
  return !!c && !!(c.v||m.rev||m.marked?.has(k)||(c.t==='trap'&&m.trapsSeen)||(['stairs','boss'].includes(c.t)&&m.stairsSeen));
};
export const knownRoom = (m: MapView, k: string) => {
  const c = m.cells[k];
  return !!c && (visibleRoom(m,k)||mapNb(m,k).some(n=>m.cells[n]?.v));
};
export const visiblePath = (m: MapView, a: string, b: string) =>
  !!(m.edges[ek(a,b)] && (m.cells[a].v || m.cells[b].v || m.rev || (m.marked?.has(a)&&m.marked.has(b))));

export const mapNb = (m: FloorMap, k: string) => Object.keys(m.edges).filter(e => e.split('|').includes(k)).map(e => e.split('|').find(z => z !== k)!);

export function genFloor(dg: Dungeon): FloorMap {
  const W = 5, H = 5, cells: FloorMap['cells'] = {}, edges: FloorMap['edges'] = {}, K = (x: number, y: number) => x + ',' + y;
  let x = 2, y = 2;
  cells[K(x, y)] = { t: 'start', v: true, done: true };
  const want = 9 + roll(4);
  let guard = 0;
  while (Object.keys(cells).length < want && guard++ < 800) {
    const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][roll(4) - 1];
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    edges[ek(K(x, y), K(nx, ny))] = 1;
    x = nx; y = ny;
    if (!cells[K(x, y)]) cells[K(x, y)] = { t: '' };
    if (roll(5) === 1) { const ks = Object.keys(cells); [x, y] = ks[roll(ks.length) - 1].split(',').map(Number); }
  }
  const m: FloorMap = { w: W, h: H, cells, edges, pos: '2,2' };
  const dist: Record<string, number> = { '2,2': 0 }, q = ['2,2'];
  while (q.length) { const k = q.shift()!; mapNb(m, k).forEach(n => { if (dist[n] == null) { dist[n] = dist[k] + 1; q.push(n); } }); }
  const far = Object.keys(cells).sort((a, b) => (dist[b] || 0) - (dist[a] || 0))[0];
  cells[far].t = (dg.floor || 1) >= (dg.floors || 1) ? 'boss' : 'stairs';
  const open = Object.keys(cells).filter(k => !cells[k].t);
  let shop = false;
  open.forEach(k => {
    const r = roll(100);
    let t = r <= 38 ? 'enemy' : r <= 56 ? 'empty' : r <= 70 ? 'treasure' : r <= 81 ? 'trap' : r <= 89 ? 'rest' : r <= 95 ? ((dg.floor || 1) > 1 ? 'house' : 'enemy') : 'shop';
    if (t === 'shop') { if (shop) t = 'treasure'; shop = true; }
    cells[k].t = t;
  });
  // One Labyrinth floor in four hides the Rescue Corps camp, in a quiet room (a spring or an empty one).
  const quiet = open.filter(k => cells[k].t === 'rest' || cells[k].t === 'empty');
  if (dg.kind === 'labyrinth' && quiet.length && roll(4) === 1) cells[quiet[roll(quiet.length) - 1]].t = 'medic';
  const fights = open.filter(k => cells[k].t === 'enemy' || cells[k].t === 'house');
  if (fights.length < 2) open.filter(k => cells[k].t === 'empty').slice(0, 2 - fights.length).forEach(k => { cells[k].t = 'enemy'; });
  // Only optional branches. Never replace a fight or the exit.
  const candidates=open.filter(k=>cells[k].t==='empty' && freeSide(m,k));
  if(candidates.length && roll(3)!==1)cells[candidates[roll(candidates.length)-1]].t='seal';
  m.trail=trailFor(m,uid(),roll(3)===1?'rivals':'wild',roll(3)-1);
  return m;
}

export function freeSide(m:FloorMap,pos:string){
  const [x,y]=pos.split(',').map(Number);
  for(const [a,b] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]){
    const key=a+','+b;
    if(a>=0&&b>=0&&a<m.w&&b<m.h&&!m.cells[key])return key;
  }
}
export const seals=[
  {text:'Water rises around three stone fish. Only the lowest spout still flows. Which wheel drains the pool?',answers:['Crown','Middle','Floor'],correct:2,hint:'Follow the water down.'},
  {text:'The floor sinks beneath heavy boots. A feather marks the last tile. What will keep the bridge raised?',answers:['A light step','A heavy pack','Two boulders'],correct:0,hint:'The lighter the load, the higher the bridge.'},
  {text:'A bronze door repeats each knock one beat later. Its inscription reads “Together.” When should you strike again?',answers:['Immediately','With the echo','After silence'],correct:1,hint:'Match the sound of the door.'},
];
export function openSeal(pos:string,answer:number){
  const s=G(),dg=s.dungeon,m=dg.map,c=m?.cells[pos],ev=c?.ev;
  if(!isDM()||s.game.battle||dg.state!=='in'||!m||m.pos!==pos||c?.t!=='seal'||c.done||!ev||ev.puzzle==null)return;
  const puzzle=seals[ev.puzzle];
  if(!puzzle||puzzle.correct!==answer){ev.clue=true;return;}
  const key=freeSide(m,pos);
  if(!key)return;
  const merchant=roll(2)===1;
  m.cells[key]={t:merchant?'shop':'treasure',ev:merchant?{hiddenShop:true}:{}};
  m.edges[ek(pos,key)]=1;
  c.done=true;
  ev.passage=key;
  const text=dg.name+' · Floor '+dg.floor+' · Opened a hidden passage.';
  (s.world.history??=[]).unshift({at:Date.now(),text,group:'Scouts',change:1});
  addLog(text+' Scouts +1.');
}

const bst = (b: number[]) => b.reduce((a, v) => a + v, 0);
const poolCache: Record<string, string[]> = {};
function speciesPool(dg: Pick<Dungeon, 'lvl' | 'types' | 'extra'>) {
  const ck = [dg.lvl, (dg.types || []).join(','), dg.extra || ''].join('|');
  return (poolCache[ck] ||= speciesPoolRaw(dg));
}
function speciesPoolRaw(dg: Pick<Dungeon, 'lvl' | 'types' | 'extra'>) {
  const S = dex().s;
  const extra = String(dg.extra || '').split(',').map(toID).filter(id => S[id]);
  if (extra.length) return extra;
  const tier = TIER(dg.lvl || 1), cap = [0, 405, 480, 535, 599][tier], maxG = tier === 1 ? 1 : tier === 2 ? 2 : 3;
  const ids = Object.keys(S);
  let pool = ids.filter(id => {
    const s = S[id];
    return s.g <= maxG && bst(s.b) <= cap && s.l.length > 3 && (!s.n.includes('-') || /-(Alola|Galar|Hisui|Paldea)$/.test(s.n)) &&
      (!dg.types || !dg.types.length || s.t.some(t => dg.types!.includes(t)));
  });
  if (pool.length < 3) pool = ids.filter(id => S[id].g === 1 && bst(S[id].b) <= 405);
  return pool;
}

// One roll per unexplored combat room. Story bosses and Monster Houses keep their own rules.
export function huntRoll(floor:number, die:number): Enemy['hunt'] {
  if(die<=2)return 'titan';
  if(die<=5)return 'guardian';
  if(die<=15)return 'alpha';
  if(floor>=16 && die<=23)return 'mega';
}
const titles:Record<string,string>={grass:'Forest Guardian',water:'Keeper of the Tides',fire:'Lord of Embers',electric:'Storm Herald',ice:'Frost Sovereign',rock:'Mountain Sentinel',ghost:'Keeper of Lost Souls',dragon:'Sky Warden',ground:'Dune Walker',bug:'Briar Queen',fairy:'Moonlit Oracle'};
export function empower(e:Enemy,kind:NonNullable<Enemy['hunt']>,size:number) {
  if(e.hunt || e.side!=='enemy' || e.boss || e.minion)return e;
  if(kind==='mega'){
    const forms=dex().mg?.[toID(e.species)];
    if(!forms?.length)return e;
    const [name,types,[hp,atk,def,spa,spd,spe]]=forms[roll(forms.length)-1];
    e.base={hp,atk,def,spa,spd,spe};
    e.types=[...types];
    e.wildForm=name;
    e.name='Wild '+name.replace(/^(.+)-Mega(.*)$/, 'Mega $1$2').replace(/-/g,' ');
  }
  e.hunt=kind;
  if(kind==='alpha') specialize(e,'alpha');
  const titan=kind==='titan', raid=titan||kind==='guardian';
  if(raid){
    e.boss=true;
    e.name=(titan?'Colossus':titles[e.types[0]]||'Guardian of the Vale')+' · '+e.name;
  }
  const scale=raid?(titan?2.5:2)+Math.min(4,Math.max(0,size-1))*.45:kind==='mega'?1.65:1;
  e.hpCur=e.hpMax=Math.ceil(e.hpMax*scale);
  for(const key of ['atk','spa','def','spd'] as const)
    e.bonus[key]=(e.bonus[key]||0)+(raid?(titan && size>=3?6:4):2);
  if(!e.moves.some(m=>m.dice))e.moves=[customMove('tackle','normal','physical','1d8',null),...e.moves.slice(0,3)];
  return e;
}
export function rollEncounter(dg: Dungeon, type: string): Enemy[] {
  const S = dex().s, pool = speciesPool(dg), size = partyChars().length || 1, out: Enemy[] = [];
  const lvl0 = dg.lvl || 1, floor = dg.floor || 1, floors = dg.floors || 1;
  const hunt=type==='enemy' && !(dg.kind==='wild' && dg.extra) ? huntRoll(floor,roll(100)) : undefined;
  // Rare forms may exceed the ordinary stat cap, but always respect custom lists and habitat.
  const megas=hunt==='mega'?Object.keys(dex().mg||{}).filter(id=>S[id] && dex().mg?.[id]?.length &&
    (dg.extra ? pool.includes(id) : !dg.types?.length || S[id].t.some(t=>dg.types!.includes(t)))):[];
  const n = hunt==='titan'||hunt==='guardian'||megas.length ? 1 : type === 'house' ? size + roll(2) : type === 'boss' ? 1 + roll(2) : clampN(Math.ceil(size / 2) + roll(3) - 2, 1, 5);
  for (let i = 0; i < n; i++) {
    const boss = type === 'boss' && i === 0;
    let id = pool[roll(pool.length) - 1];
    if (boss && dg.gatekeeper && S[toID(dg.gatekeeper)]) id = toID(dg.gatekeeper);
    else if (boss) {
      const picks = Array.from({ length: 6 }, () => pool[roll(pool.length) - 1]);
      id = picks.sort((a, b) => bst(S[b].b) - bst(S[a].b))[0];
      if (TIER(lvl0) >= 2 && S[id].e.length && S[S[id].e[0]]) id = S[id].e[0];
    }
    const depth = dg.kind === 'labyrinth' ? ((floor - 1) % 5) + 1 : dg.kind === 'rift' ? floor + 3 : dg.kind === 'wild' ? 1 : floor;
    const lvl = clampN((dg.kind ? lvl0 : lvl0 + Math.floor((floor - 1) / 2)) + (boss ? 2 : roll(3) - 2), 1, 20);
    if(!i && megas.length)id=megas[roll(megas.length)-1];
    const shadow = boss || ((!hunt || (hunt==='mega' && !megas.length) || i>0) && roll(100) <= 25 + depth * 10);
    const e = buildEnemy(S[id].n, lvl, shadow, 'enemy');
    if (boss) { e.hpMax *= 2; e.hpCur = e.hpMax; e.boss = true; if (dg.gatekeeper) e.gatekeeper = true; }
    if (dg.kind === 'rift') e.rift = true;
    if (type === 'house') { e.hpMax = Math.max(1, Math.ceil(e.hpMax / 2)); e.hpCur = e.hpMax; e.minion = true; }
    if(!i && hunt)empower(e,hunt,size);
    out.push(e);
  }
  const counts: Record<string, number> = {};
  out.forEach(e => { if(!e.wildForm)e.name = e.name.replace(/ [A-Z]$/, ''); counts[e.name] = (counts[e.name] || 0) + 1; });
  const seen: Record<string, number> = {};
  out.forEach(e => {
    if (counts[e.name] > 1) { seen[e.name] = (seen[e.name] || 0) + 1; e.name += ' ' + String.fromCharCode(64 + seen[e.name]); }
    if (e.boss && !e.hunt) e.name += e.gatekeeper ? (floors >= LAB_FLOORS ? ' (Heart of the Labyrinth)' : ' (Gatekeeper)') : dg.kind === 'rift' ? ' (Rift Lord)' : ' (Boss)';
  });
  return out;
}

function rollShop(dg: Dungeon) {
  const tier = TIER(dg.lvl || 1), stock = [];
  for (let i = 0; i < 4; i++) {
    const rr = rollRarity(tier, 10), def = pickItem(rr.r, tier);
    stock.push(Object.assign(lootLine(def, 'Kecleon Shop', ''), { price: Math.max(30, def.v || 100), sold: false }));
  }
  return stock;
}

export function enterRoom(k: string) {
  const dg = G().dungeon, c = dg.map?.cells[k];
  if (!dg.map || !c) return;
  advancePatrol(dg.map,k);
  dg.map.pos = k;
  if (c.v) return;
  c.v = true;
  if (['enemy', 'house', 'boss'].includes(c.t)) c.ev = { enemies: rollEncounter(dg, c.t) };
  else if (c.t === 'trap') c.ev = { trap: roll(TRAPS.length) - 1 };
  else if (c.t === 'seal') c.ev={puzzle:roll(seals.length)-1};
  else if (c.t === 'shop') {
    const stock=rollShop(dg);
    if(c.ev?.hiddenShop){
      const shop={stock,off:0};
      setShopOff(shop,20);
      c.ev={stock,off:shop.off,hiddenShop:true};
    }else c.ev={stock};
  }
  else if (c.t === 'medic') CAST.filter(m => m.team === 'medics').forEach(m => { const w = G().world; if (!w.met[m.id]) { w.met[m.id] = true; (w.metAt ||= {})[m.id] = Date.now(); } });
  else if (c.t === 'empty') { c.ev = { flavor: FLAVOR[roll(FLAVOR.length) - 1] }; c.done = true; }
  const msg = ({
    enemy: 'Wild Pokémon appear!', house: "It's a Monster House!", boss: 'The boss of the dungeon blocks the way!', treasure: 'The team found a treasure chest.',
    trap: `Click! The team stepped on a ${TRAPS[c.ev?.trap || 0].n}.`, shop: 'A Kecleon Shop!', rest: 'The team found a Wonder Spring.', medic: 'The team found the Rescue Corps camp! Brack the Garchomp waves them in.', stairs: 'The team found the stairs down.',
  } as Record<string, string>)[c.t];
  const rare=c.ev?.enemies?.find(e=>e.hunt);
  if(rare){
    const text=dg.name+' · Floor '+dg.floor+' · Spotted '+rare.name;
    (G().world.history ||= []).unshift({at:Date.now(),text});
    addLog(text);
  } else if (msg) addLog(`${dg.name}, floor ${dg.floor}: ${msg}`);
}

export function nextFloor() {
  const dg = G().dungeon;
  if ((dg.floor || 1) >= (dg.floors || 1)) return;
  dg.floor = (dg.floor || 1) + 1;
  if (dg.kind === 'labyrinth') dg.lvl = labLvl(dg.floor);
  dg.map = genFloor(dg);
  floorAnnounce(dg);
  addLog(`The team went down to floor ${dg.floor} of ${dg.name}.`);
}

export function floorAnnounce(dg: Dungeon) {
  const floor = dg.floor || 1, floors = dg.floors || 1;
  if (dg.kind === 'labyrinth') {
    if (floor >= floors) {
      announce(floor >= LAB_FLOORS ? 'THE HEART OF THE LABYRINTH' : `FLOOR ${floor} · GATEKEEPER`,
        floor >= LAB_FLOORS ? 'The air stops moving. Something ancient and furious waits at the bottom of the world.'
          : `A Shadow ${dg.gatekeeper || 'guardian'} guards the way to ${LAYERS[dg.to ?? -1] ? LAYERS[dg.to!].n : 'the next layer'}. There is no going around it.`, 'red');
    } else announce(`FLOOR ${floor}`, `The Labyrinth shifts around you. Wild Pokémon here are around level ${dg.lvl}.`, 'blue');
  } else if (dg.kind === 'rift' && floor > 1) {
    announce(`RIFT DEPTH ${floor}`, floor >= floors ? 'The Rift Lord is close. You can feel it breathing.' : 'The Rift pulls you deeper.', 'red');
  }
}

export function leaveDungeon(msg: string) {
  const s = G();
  s.dungeon = { state: 'idle', name: '' };
  s.chars.forEach(x => { x.inDungeon = false; });
  addLog(msg);
}

/* ---------- Overworld ---------- */
export interface WorldNode { id: string; kind: 'waystone' | 'haven' | 'town' | 'wild' | 'rift' | 'stairs'; t?: string | null; n: string; d: string; pos: [number, number] }
export function layerNodes(k: number): WorldNode[] {
  const L = LAYERS[k], out: WorldNode[] = [];
  out.push({ id: k + ':waystone', kind: 'waystone', n: k ? `${L.n} Waystone` : 'Waystone of Beginnings', d: 'An ancient ring of stone humming with Unown script. Touch it to teleport to any Waystone you have reached.', pos: NODE_POS.waystone });
  L.havens.forEach((h, i) => out.push({ id: `${k}:h-${h.k}`, kind: 'haven', t: h.t, n: h.n, d: h.d, pos: NODE_POS['h' + i] }));
  L.wilds.forEach((x, i) => out.push({ id: `${k}:w-${x.k}`, kind: 'wild', n: x.n, d: x.d, pos: L.wilds.length === 1 ? [240, 440] : NODE_POS['w' + i] }));
  // The town takes the middle of the map; on a layer with a third Safe Zone, the two share the middle row.
  if (TOWNS[k]) out.push({ id: k + ':town', kind: 'town', n: TOWNS[k].n, d: TOWNS[k].d, pos: L.wilds.length === 1 ? [500, 285] : L.havens.length > 2 ? [605, 345] : [500, 300] });
  L.rifts.forEach((x, i) => out.push({ id: `${k}:r-${x.k}`, kind: 'rift', n: x.n, d: x.d, pos: NODE_POS['r' + i] }));
  if (k < LAYERS.length - 1) {
    out.push({ id: k + ':stairs', kind: 'stairs', n: k ? `Descent to Floor ${5 * k + 1}` : 'The Labyrinth Gate',
      d: k ? `The Labyrinth continues below. Floors ${5 * k + 1} to ${5 * k + 5}, with a Gatekeeper on floor ${5 * k + 5}.` : 'A spiral staircase carved by something that was not human, leading down into the dark.',
      pos: NODE_POS.stairs });
  }
  return out;
}
/** The Explorers' Guild is the one Safe Zone that isn't a street of shops. */
export const isGuild = (n: { id: string }) => n.id.endsWith(':h-guild');
export const nodeById = (id: string) => { const k = +String(id).split(':')[0]; return LAYERS[k] ? layerNodes(k).find(n => n.id === id) || null : null; };
export function announce(title: string, sub: string, tone?: string) { G().world.announce = { id: uid(), title, sub, tone: tone || 'blue' }; }

export function arriveLayer(k: number, why?: string) {
  const w = G().world;
  w.layer = k; w.at = k + ':waystone'; w.votes = {};
  if (!w.unlocked.includes(k)) w.unlocked.push(k);
  Object.keys(w.rifts).forEach(id => { if (id.startsWith(k + ':')) delete w.rifts[id]; });
  announce(k ? `LAYER ${k} · ${LAYERS[k].n.toUpperCase()}` : 'THE SURFACE · LUMEN REST', LAYERS[k].intro, 'blue');
  addLog(why || `The team arrived at ${LAYERS[k].n}.`);
}

/** A layer's wild areas and Red Rifts close for good once the team clears the Labyrinth section below it. */
export const layerClosed = (k: number) => k < LAYERS.length - 1 && (G().world.deepest || 0) >= 5 * k + 5;

export function rollHavenShop(k: number, t: string | null | undefined, markup?: number) {
  const tier = TIER(layerLvl(k)), out: ReturnType<typeof lootLine>[] = [], seen = new Set<string>();
  const add = (def: (typeof ITEM_BY_ID)[string] | undefined, special?: boolean) => {
    if (!def || seen.has(def.n)) return;
    seen.add(def.n);
    out.push(Object.assign(lootLine(def, 'Shop', ''), { price: Math.max(30, Math.round((def.v || 100) * (markup || 1) * (0.9 + roll(5) * 0.04))), sold: false, special: !!special }));
  };
  const theme = (THEME[t || ''] || THEME.normal).map(id => ITEM_BY_ID[id]).filter(Boolean);
  for (let i = 0; i < 3 && theme.length; i++) add(theme[roll(theme.length) - 1]);
  add(ITEM_BY_ID.adventurepack); // every haven sells the basics for a trip
  add(ITEM_BY_ID.oran);
  add(ITEM_BY_ID.potion);
  for (let i = 0; i < 3; i++) { const rr = rollRarity(tier, 5); add(pickItem(rr.r, tier)); }
  if (roll(100) <= 15) { const rr = rollRarity(tier, 40); add(pickItem(rr.r === 'c' ? 'r' : rr.r, tier), true); }
  return out;
}

/** Shops the DM can open anywhere, when the players go looking for one. `cats` are item categories; null is a bit of everything. */
export const SHOP_KINDS: Record<string, { n: string; cats: string[] | null }> = {
  travel: { n: 'Traveling merchant', cats: null }, general: { n: 'General store', cats: ['berry', 'med', 'seed', 'gear'] },
  berry: { n: 'Berry stand', cats: ['berry'] }, med: { n: 'Potion shop', cats: ['med'] }, seed: { n: 'Seed and orb seller', cats: ['seed', 'orb'] },
  weapon: { n: 'Weaponsmith', cats: ['weapon'] }, armor: { n: 'Armorer', cats: ['armor'] }, held: { n: 'Held item shop', cats: ['held'] },
  evo: { n: 'Evolution stone dealer', cats: ['evo'] }, gear: { n: 'Explorer outfitter', cats: ['gear'] },
  material: { n: 'Material and treasure trader', cats: ['treasure', 'gummi', 'shadow'] }, tm: { n: 'TM seller', cats: ['tm'] },
};
const shopLine = (def: (typeof ITEMS)[number], markup = 1) =>
  Object.assign(lootLine(def, 'Shop', ''), { price: Math.max(30, Math.round((def.v || 100) * markup * (0.9 + roll(5) * 0.04))), sold: false });
/** Stock for one of the DM's shops: up to 8 items of its kind, none rarer than the layer allows. */
export function rollDmShop(kind: string, k: number) {
  const cats = SHOP_KINDS[kind]?.cats, tier = TIER(layerLvl(k));
  if (!cats) return rollHavenShop(k, null, 1.2);
  if (cats.includes('tm')) {
    const seen = new Set<string>(), out: ReturnType<typeof shopLine>[] = [];
    for (let i = 0; i < 30 && out.length < 6; i++) { const tm = randomTM(tier); if (tm && !seen.has(tm.n)) { seen.add(tm.n); out.push(shopLine(tm)); } }
    return out;
  }
  return ITEMS.filter(i => cats.includes(i.cat) && !i.fx.summon && !i.guild && !i.id.startsWith('hunt') && i.id!=='oathstar' && 'curvl'.indexOf(i.r) <= tier + 1).sort(() => Math.random() - 0.5).slice(0, 8).map(d => shopLine(d));
}
/** The Explorers' Guild store: its own gear, at full price. */
export const rollGuildShop = () => ITEMS.filter(i => i.guild).map(d => Object.assign(lootLine(d, 'Guild store', ''), { price: d.v, sold: false }));

/** What a quest turns into out in a wild area. */
export interface QuestPlan { kind: 'battle' | 'rescue' | 'treasure' | 'scene'; scene: string; types: string[] }
/** Build the encounter for a quest. Foes are rolled by the usual rules, so they stay balanced; the plan only picks their types.
    The quest's own reward is still paid when the DM completes the quest. */
export function questEvent(k: number, node: WorldNode, questId: string | undefined, plan: QuestPlan, species = ''): AreaEv {
  const lvl = layerLvl(k), base = { roll: 0, text: plan.scene, ...(questId ? { quest: questId } : {}) };
  if (plan.kind === 'scene') return { ...base, kind: 'scene' };
  if (plan.kind === 'treasure') return { ...base, kind: 'treasure' };
  if (plan.kind === 'rescue') return { ...base, kind: 'rescue', xp: 20 * lvl, poke: 40 * lvl };
  const enemies = rollEncounter({ state: 'in', name: node.n, lvl: Math.min(20, lvl + 1), types: plan.types.length ? plan.types : LAYERS[k].types, floor: 1, kind: 'wild', extra: species }, 'enemy'); // `species`: the DM named who is in it
  enemies.forEach(e => { e.overworld = true; });
  return { ...base, kind: 'battle', enemies };
}

/** Set a shop's discount (negative for markup), always from each item's first price, so changing it twice doesn't stack. */
export function setShopOff(sh: { stock: LootLine[]; off?: number }, off: number) {
  sh.off = Math.max(-100, Math.min(100, Math.round(off) || 0));
  sh.stock.forEach(l => { if (l.sold) return; l.base ??= l.price || 0; l.price = Math.round(l.base * (100 - sh.off!) / 100); });
}

export function prepRun(cfg: Partial<Dungeon> & { name: string }) {
  const s = G();
  s.dungeon = Object.assign({ state: 'prep' as const, floor: 0, map: null, cleared: false, extra: '' }, cfg);
  s.chars.forEach(x => { x.inDungeon = false; });
  addLog(`${me()?.name} called the team to ${cfg.name}. Lock in your moves!`);
}

export function finishRun(g: Dungeon) {
  const w = G().world;
  if (g.kind === 'labyrinth' && g.to != null) {
    const first = (g.floors || 0) > (w.deepest || 0);
    w.deepest = Math.max(w.deepest || 0, g.floors || 0);
    arriveLayer(g.to, `The team beat the Gatekeeper of floor ${g.floors} and stepped out into ${LAYERS[g.to].n}!`);
    if (first) addLog(`The wild areas and Red Rifts of ${LAYERS[g.to - 1].n} have closed for good.`);
    if (first && w.announce) {
      w.announce.sub += ` BLESSING: every Pokémon on the team gains +1 level and +1 skill point. The level cap rises to ${levelCap()}.`;
      w.announce.tone = 'gold';
      blessTeam(g.to);
    }
  } else if (g.kind === 'rift' && g.node) {
    w.rifts[g.node] = 'cleared';
    addLoot(rollChest(Math.min(20, (g.lvl || 1) + 2), true, 'Rift treasure'));
    announce('RIFT SEALED', `${g.name} collapses behind you. Its treasure is yours.`, 'gold');
  }
}

/** Roll what the team finds in a wild area. The DM can pass `force` (a d20 result) to choose it instead. */
export function exploreWild(k: number, node: WorldNode, force?: number): AreaEv {
  const lvl = layerLvl(k), tier = TIER(lvl), r = force || roll(20);
  if (r <= 8) {
    // Overworld fights are high risk, high reward: tougher foes, 1.5× XP and better loot.
    const enemies = rollEncounter({ state: 'in', name: node.n, lvl: Math.min(20, lvl + 1), types: LAYERS[k].types, floor: 1, kind: 'wild', extra: '' }, 'enemy');
    enemies.forEach(e => { e.overworld = true; });
    return { kind: 'battle', roll: r, text: 'Wild Pokémon burst out of hiding!', enemies };
  }
  if (r <= 12) {
    const rr = rollRarity(tier, 0), def = pickItem(rr.r, tier);
    return { kind: 'forage', roll: r, text: `The team searched the area and found ${def.n}.`, item: lootLine(def, node.n, `Foraging, ${RAR[def.r]}`) };
  }
  if (r <= 14) return { kind: 'merchant', roll: r, text: 'A wandering Kecleon sets up a stall on the path. Prices are a little high out here.', stock: rollHavenShop(k, null, 1.2).slice(0, 4) };
  if (r <= 16 || (r <= 18 && !G().world.sparDone && !force)) return { kind: 'rescue', roll: r, text: RESCUES[roll(RESCUES.length) - 1], xp: 20 * lvl, poke: 40 * lvl };
  if (r <= 18) {
    // After the graduation spar, Team Razorwind turns up on the road: one or two rivals looking for a rematch.
    const rivals = CAST.filter(c => c.team === 'rivals').sort(() => Math.random() - 0.5).slice(0, roll(2));
    const enemies = buildRivals(rivals.map(c => c.id));
    enemies.forEach(e => { e.overworld = true; });
    const names = rivals.map(c => c.name).join(' and ');
    return { kind: 'battle', roll: r, text: `${names} of Team Razorwind block${rivals.length > 1 ? '' : 's'} the path. "Fancy seeing you out here, graduates. Round two?"`, enemies };
  }
  return { kind: 'treasure', roll: r, text: 'A half-buried treasure chest glints in the dirt.' };
}

export { lootTeam };
