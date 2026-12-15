import { LAYERS } from '../game/data';

// Crystal cluster by Lorc, CC BY 3.0. Recoloured and scaled. See BACKGROUNDS.md.
const cluster = 'm263.563 19.063-53.875 59.562v90.063l-34.75-60.188-35.563-17.594-9.344 43.53 48.376 83.783-19.97-5.345-28.75 10.5 19.658 23.5 30.28 8.125-59.155 15.844-23.407 27.97 34.25 12.498 66.875-17.937-27.875 48.28 5.562 62.72 33.813-15.72v33.126l46.812 66.626 46.78-66.625v-72.81l21.626 68.092 35.875 27.344 13.564-43.03-32.688-102.97 42.875 11.5 26.876-13.78-17.78-20.22-64.595-17.312-.092-.25 82.25-22.03 21.125-24.064-31.97-16.406-73.656 19.75 39-67.594-3.562-55.25-58.844 18.97V78.624l-39.717-59.563zm-5.72 109.562 22.438 115.03 39.876 12.032-39.875 12.032-22.436 115.03-22.375-114.53-41.595-12.533 41.594-12.53 22.374-114.532z';
const prints = new Map<string,string>();

// Only trusted palette values go into the SVG. Keep the focal point in the
// middle third so it survives both tall party layouts and wide arenas.
export function landscape(layer: number, setting = 'battle') {
  const k = Number.isInteger(layer) && LAYERS[layer] ? layer : 0;
  const family = setting.startsWith('rift') ? 'rift' : setting.startsWith('labyrinth') ? 'labyrinth'
    : setting.startsWith('overworld') ? 'overworld' : setting==='dungeon' ? 'dungeon' : 'battle';
  const key = family + k;
  const cached = prints.get(key);
  if (cached) return cached;
  const rift = family==='rift';
  const {pal,motif} = LAYERS[k];
  const grove = motif==='forest' || motif==='grave';
  const accent = rift ? '#ff507d' : k===0 ? '#73e3ef' : pal.glow;
  const water = motif==='sea' || motif==='lava';
  const gate = family==='labyrinth' || family==='dungeon' || family==='battle';
  const stone = gate ? '#27374b' : pal.mid;
  const repeat = (n:number,fn:(i:number)=>string)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const steps = repeat(6,i=>`<path fill="#131e2e" stroke="#091321" d="M${414-i*12} ${300+i*9}h${172+i*24}l10 9H${404-i*12}Z"/>
    <path stroke="${accent}" opacity=".36" stroke-width="3" d="M${414-i*12} ${300+i*9}h${172+i*24}"/>`);
  const pillars = repeat(3,i=>`<g transform="translate(${360-i*134} 309) scale(${1+i*.28})">
    <path d="M-25 0V-338H21V0Z" fill="url(#pillar)"/>
    <path stroke="#101827" stroke-width="6" d="M-25-60h46M-25-136h46M-25-230h46"/>
    <path fill="#131f31" stroke="#344257" stroke-width="3" d="M-39 10v-27l10-9v-13h57v13l11 9v27Z"/>
    <path stroke="${accent}" opacity=".4" stroke-width="3" d="M19-272V-41M-34-17h70"/>
    </g>`);
  const hanging = repeat(16,i=>{
    const x=i*33, h=28+(i*73%93);
    return grove ? `<path d="M${x} 0q-32 ${h} 12 ${h+40}q-16-40 0-93" fill="#071a20"/>`
      : `<path d="M${x-34} 0l24 ${h*.65} 14 ${h*.35} 17 -${h*.7} 24 -${h*.3}" fill="#0b1524"/>`;
  });
  const lamps = `<g transform="translate(360 207)">
    <path d="M0-213V-15" stroke="#081522" stroke-width="4"/>
    <circle r="82" fill="url(#halo)"/>
    <path fill="#1d1520" d="M-16-12L0-23 16-12 11 14 0 22-11 14Z"/>
    <path fill="#ffb453" d="M-10-9H10L7 11H-7Z"/><path fill="#fff5c0" d="M-5-9H5V9H-5Z"/>
    </g>`;
  const side = `${gate ? pillars : '<path fill="#0d1b2b" d="M0 0H307L261 82 248 196 349 317 0 341Z"/>'}
    <path fill="#101b2b" d="M0 180l90 56 10 36 111 5 43 40 46-9 78 46L0 395Z"/>
    <path fill="#061321" d="M0 0H500V34L360 65 268 55 174 124 144 278 207 330 0 413Z"/>
    ${hanging}${!rift && (gate||k===0) ? lamps : ''}
    <use href="#ore" transform="translate(271 276) scale(.092)"/>
    <use href="#ore" transform="translate(65 314) scale(.19)"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 560" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="deep" x2="0" y2="1"><stop stop-color="#070d20"/><stop offset=".65" stop-color="${rift?'#702348':k===0?'#17445d':pal.mid}"/><stop offset="1" stop-color="${accent}"/></linearGradient>
      <linearGradient id="pillar"><stop stop-color="#0a1223"/><stop offset=".77" stop-color="${stone}"/><stop offset="1" stop-color="#435568"/></linearGradient>
      <linearGradient id="floor" x2="0" y2="1"><stop stop-color="${stone}"/><stop offset="1" stop-color="#081421"/></linearGradient>
      <radialGradient id="glow"><stop stop-color="${accent}" stop-opacity=".65"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
      <radialGradient id="halo"><stop stop-color="#ffc06b" stop-opacity=".82"/><stop offset="1" stop-color="#ff853c" stop-opacity="0"/></radialGradient>
      <radialGradient id="shade"><stop offset=".42" stop-color="#030c18" stop-opacity="0"/><stop offset="1" stop-color="#020815" stop-opacity=".56"/></radialGradient>
      <g id="ore"><circle cx="256" cy="267" r="400" fill="url(#glow)"/><path d="${cluster}" fill="${accent}"/></g>
      <g id="side">${side}</g>
    </defs>
    <rect width="1000" height="560" fill="#0b1625"/>
    <path fill="url(#deep)" d="M0 0H1000V323H0Z"/>
    <ellipse cx="500" cy="285" rx="275" ry="223" fill="url(#glow)"/>
    <path fill="#0c1726" opacity=".55" d="M201 322L299 154 390 272 439 179 462 278 500 309 559 251 623 146 709 320Z"/>
    ${gate ? `<path d="M404 306V166H596V306Z M448 306V233Q448 196 500 166Q552 196 552 233V306Z" fill-rule="evenodd" fill="#0c2236" opacity=".64"/>
      <path d="M448 307V233Q448 196 500 166Q552 196 552 233V307" fill="none" stroke="#0e2032" stroke-width="13"/>
      <path d="M407 170V60H593V170L549 205 500 156 446 204Z" fill="#142436"/>
      ${repeat(7,i=>'<path d="M'+(412+28*i)+' 96v'+(i%2?84:99)+'l4 12 4-12V96Z" fill="#071829"/>')}
      <path d="M408 150H592M408 139H592" stroke="#091a2c" stroke-width="6"/>
      <path d="M363 301V183Q365 81 500 44Q635 81 637 183V301" stroke="#0b1525" stroke-width="97" fill="none"/>
      <path d="M363 301V183Q365 81 500 44Q635 81 637 183V301" stroke="${stone}" stroke-width="76" stroke-dasharray="45 4" fill="none"/>
      <path d="M405 302V185Q405 115 500 91Q595 115 595 185V302" stroke="${accent}" stroke-opacity=".52" stroke-width="4" fill="none"/>
      <path fill="#0d1926" stroke="${accent}" d="M500 56l18 30-18 30-18-30Z"/><path fill="${accent}" d="M500 73l7 13-7 13-7-13Z"/>` : ''}
    <rect y="307" width="1000" height="253" fill="url(#floor)"/>
    ${repeat(13,i=>`<path stroke="#091625" stroke-width="3" opacity=".26" d="M500 307L${i*194-664} 560"/>`)}
    ${repeat(7,i=>`<path stroke="#0c1526" stroke-width="${1+i*.7}" d="M0 ${312+i*i*6}h1000"/>`)}
    <ellipse cx="500" cy="376" rx="332" ry="84" fill="url(#glow)" opacity=".36"/>
    ${water || rift ? '<path fill="'+accent+'" opacity=".65" d="M0 328h1000v13L674 359l-64 16 134-3-189 23 15-24 52-14-304-11L0 367Z"/>' : ''}
    ${gate ? steps : ''}
    <use href="#side"/><use href="#side" transform="translate(1000 0) scale(-1 1)"/>
    ${rift ? '<path fill="#170e2b" stroke="#ff759d" stroke-width="6" d="M515 17l-68 149 22 29-31 36 47 88 60-120-14-29 29-21-58 31Z"/><path fill="#ffaabe" d="M507 85l-29 92 21 23-21 88 44-96-23-23Z"/>' : ''}
    ${repeat(42,i=>`<circle cx="${(i*137)%1000}" cy="${80+(i*i*31)%320}" r="${1+i%3*.6}" fill="${accent}" opacity=".52"/>`)}
    <path fill="#071322" d="M0 395l135 92 171 44 60 29H0ZM1000 392L821 505 637 560H1000Z"/>
    <use href="#ore" transform="translate(765 465) scale(.16)"/>
    <rect width="1000" height="560" fill="url(#shade)"/>
  </svg>`;
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  prints.set(key,url);
  return url;
}
