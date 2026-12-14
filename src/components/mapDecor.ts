// Background art for each overworld layer, as SVG markup built only from fixed numbers and colors (no user text).
import { LAYERS, ringOf } from '../game/data';

function rng(seed: number){ let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const mapCache: Record<number, string> = {};
export function mapDecor(k: number){
  if(mapCache[k]) return mapCache[k];
  const L = LAYERS[k], R = rng(k * 7919 + 13), P = L.pal, W = 1000, H = 640, r = (a: number, b: number) => a + R() * (b - a);
  let s = '';
  const glowDots = (n: number, col: string, y0: number, y1: number, rad: [number, number]) => { for(let i = 0; i < Math.floor(n / 5); i++) s += `<circle cx="${r(0, W) | 0}" cy="${r(y0, y1) | 0}" r="${r(rad[0], rad[1]).toFixed(1)}" fill="${col}" opacity="${r(.25, .8).toFixed(2)}"/>`; };
  switch(L.motif){
    case 'town':
      s += `<path d="M0 360 Q 250 300 500 350 T 1000 330 V640 H0Z" fill="${P.ground}" opacity=".9"/><path d="M0 420 Q 300 380 600 430 T 1000 410 V640 H0Z" fill="#24382c"/>`;
      for(let i = 0; i < 30; i++){ const x = r(30, 970), y = r(350, 600), w = r(26, 44), h = r(20, 30); if(x < 660) continue; if(x < 330 && y < 470 && x > 170) continue; s += `<rect x="${x | 0}" y="${y | 0}" width="${w | 0}" height="${h | 0}" fill="#3a2a2a" opacity=".85"/><path d="M${(x - 4) | 0} ${y | 0} L${(x + w / 2) | 0} ${(y - h * .8) | 0} L${(x + w + 4) | 0} ${y | 0}Z" fill="#6b2f3a"/><rect x="${(x + w / 2 - 4) | 0}" y="${(y + 8) | 0}" width="8" height="8" fill="${P.glow}" opacity=".9"/>`; }
      glowDots(40, '#fff6d6', 0, 260, [.6, 1.6]);
      { const trees: [number, number][] = []; for(let i = 0; i < 17; i++) trees.push([r(10, 640) | 0, r(345, 630) | 0]); trees.sort((a, b) => a[1] - b[1]).forEach(([x, y], i) => { if(x > 400 && y > 440) return; s += wildProp('forest', x, y, i % 4 === 3 ? i + 1 : i, P.glow); }); }
      { // The Explorers' Guild: a stone hall with banners (left). Lumen Market: striped stalls under lanterns (right).
        const win = (x: number, y: number) => `<rect x="${x}" y="${y}" width="14" height="18" rx="7" fill="#ffd37a"/>`;
        s += `<ellipse cx="195" cy="262" rx="150" ry="26" fill="#2b3a35"/><rect x="95" y="178" width="200" height="84" fill="#4b4660"/><path d="M82 180 L195 104 L308 180Z" fill="#6d3b3b"/><rect x="72" y="150" width="34" height="112" fill="#5a5474"/><rect x="284" y="150" width="34" height="112" fill="#5a5474"/><path d="M68 152 L89 116 L110 152Z M280 152 L301 116 L322 152Z" fill="#6d3b3b"/><path d="M89 116 V84 l30 9 -30 10 M301 116 V84 l30 9 -30 10" stroke="#ffd37a" stroke-width="3" fill="#e0a13a"/>${win(118, 200)}${win(140, 200)}${win(236, 200)}${win(258, 200)}`;
        s += `<ellipse cx="805" cy="262" rx="160" ry="26" fill="#2b3a35"/><path d="M668 132 Q 805 188 942 132" stroke="#c9b27a" stroke-width="2" fill="none"/>` + [0, 1, 2, 3, 4].map(i => `<circle cx="${695 + i * 55}" cy="${[146, 156, 160, 156, 146][i]}" r="7" fill="${i % 2 ? '#ff9a6b' : '#ffe08a'}"/>`).join('');
        [[668, '#d9534f'], [770, '#4f9d6a'], [872, '#5b78c9']].forEach(([x, c]) => { const X = +x; s += `<rect x="${X + 6}" y="212" width="6" height="50" fill="#6b4a32"/><rect x="${X + 64}" y="212" width="6" height="50" fill="#6b4a32"/><rect x="${X + 6}" y="238" width="64" height="20" fill="#8a603f"/><path d="M${X} 214 L${X + 12} 190 H${X + 64} L${X + 76} 214Z" fill="${c}"/><path d="M${X + 19} 214 L${X + 25} 190 H${X + 38} L${X + 38} 214Z M${X + 57} 214 L${X + 51} 190 H${X + 64} L${X + 76} 214Z" fill="#f4ead6"/>`; });
      }
      break;
    case 'forest':
      for(let i = 0; i < 14; i++) s += `<path d="M${r(0, W) | 0} 0 C ${r(0, W) | 0} 120, ${r(0, W) | 0} 200, ${r(0, W) | 0} 320" stroke="${P.glow}" stroke-opacity=".12" stroke-width="${r(3, 9) | 0}" fill="none"/>`;
      for(let i = 0; i < 90; i++){ const x = r(-20, W + 20), y = r(250, H + 20), rad = r(18, 46); s += `<circle cx="${x | 0}" cy="${y | 0}" r="${rad | 0}" fill="${['#123a24', '#1a4d2e', '#0f3020', '#21603a'][i % 4]}"/>`; }
      glowDots(70, P.glow, 0, H, [1, 3]);
      break;
    case 'sea':
      for(let i = 0; i < 12; i++){ const y = 260 + i * 32; s += `<path d="M0 ${y} Q 125 ${y - 14} 250 ${y} T 500 ${y} T 750 ${y} T 1000 ${y}" stroke="#7fe7ff" stroke-opacity="${(.08 + i * .02).toFixed(2)}" stroke-width="3" fill="none"/>`; }
      for(let i = 0; i < 16; i++){ const x = r(0, W), y = r(300, 620), h = r(30, 80); s += `<path d="M${x | 0} ${y | 0} l${(h / 3) | 0} ${-h | 0} l${(h / 3) | 0} ${h | 0}Z" fill="#cdefff" opacity=".35"/>`; }
      glowDots(55, '#bff6ff', 0, H, [1.5, 5]);
      break;
    case 'storm':
      for(let i = 0; i < 8; i++) s += `<ellipse cx="${r(0, W) | 0}" cy="${r(20, 180) | 0}" rx="${r(90, 200) | 0}" ry="${r(26, 50) | 0}" fill="#2c3366" opacity=".7"/>`;
      for(let i = 0; i < 4; i++){ let x = r(100, 900), y = 40, d = `M${x | 0} ${y}`; for(let j = 0; j < 6; j++){ x += r(-40, 40); y += r(30, 55); d += ` L${x | 0} ${y | 0}`; } s += `<path d="${d}" stroke="${P.glow}" stroke-width="4" fill="none" opacity=".75" filter="url(#wglow)"/>`; }
      for(let i = 0; i < 9; i++){ const x = r(-50, W), w = r(140, 260); s += `<path d="M${x | 0} ${H} L${(x + w / 2) | 0} ${r(330, 470) | 0} L${(x + w) | 0} ${H}Z" fill="#1c2140"/>`; }
      for(let i = 0; i < 7; i++){ const x = r(40, 900), y = r(250, 500), w = r(90, 170); s += `<path d="M${x | 0} ${y | 0} h${w | 0} l-20 30 h${-(w - 40) | 0}Z" fill="#3a4170" opacity=".9"/>`; }
      break;
    case 'lava':
      s += `<path d="M0 520 C 200 470, 350 600, 520 540 S 850 480, 1000 560 V640 H0Z" fill="#ff5a1f" opacity=".55" filter="url(#wglow)"/>`;
      for(let i = 0; i < 6; i++){ const x = r(-50, W), w = r(160, 300), y = r(300, 420); s += `<path d="M${x | 0} ${H} L${(x + w * .4) | 0} ${y | 0} h${(w * .2) | 0} L${(x + w) | 0} ${H}Z" fill="#1a0b08"/><circle cx="${(x + w / 2) | 0}" cy="${y | 0}" r="14" fill="#ff7a2e" opacity=".7" filter="url(#wglow)"/>`; }
      glowDots(80, '#ffb36b', 0, H, [1, 2.8]);
      break;
    case 'grave':
      for(let i = 0; i < 7; i++) s += `<ellipse cx="${r(0, W) | 0}" cy="${r(300, 600) | 0}" rx="${r(150, 300) | 0}" ry="${r(20, 45) | 0}" fill="#5a3a8a" opacity=".22"/>`;
      for(let i = 0; i < 40; i++){ const x = r(0, W), y = r(330, 620), w = r(14, 26), h = r(22, 40); s += `<rect x="${x | 0}" y="${(y - h) | 0}" width="${w | 0}" height="${h | 0}" rx="${(w / 2) | 0}" fill="#2a1d45"/>`; }
      for(let i = 0; i < 10; i++){ const x = r(0, W); s += `<path d="M${x | 0} ${H} l0 ${-r(120, 220) | 0} m0 40 l${r(-40, 40) | 0} -30 m${r(-20, 20) | 0} 50 l${r(-40, 40) | 0} -20" stroke="#140b25" stroke-width="5" fill="none"/>`; }
      glowDots(26, '#ffd27a', 120, 520, [3, 6]);
      break;
    case 'crystal':
      glowDots(120, '#ffffff', 0, H, [.6, 1.8]);
      for(let i = 0; i < 7; i++){ const x = r(40, 900), y = r(150, 560), w = r(80, 160); s += `<ellipse cx="${x | 0}" cy="${y | 0}" rx="${(w / 2) | 0}" ry="12" fill="#6a4fb0"/><path d="M${(x - w / 2) | 0} ${y | 0} L${x | 0} ${(y + w * .6) | 0} L${(x + w / 2) | 0} ${y | 0}Z" fill="#3d2a73"/>`; }
      for(let i = 0; i < 22; i++){ const x = r(0, W), y = r(200, 620), h = r(30, 90); s += `<path d="M${x | 0} ${y | 0} l${(h / 5) | 0} ${-h | 0} l${(h / 5) | 0} ${h | 0}Z" fill="${i % 2 ? '#ff9ce6' : '#8ff0ff'}" opacity=".45"/>`; }
      break;
    case 'machine':
      for(let i = 0; i < 9; i++){ const x = r(0, W), y = r(160, 560), rad = r(30, 80); s += `<circle cx="${x | 0}" cy="${y | 0}" r="${rad | 0}" fill="none" stroke="#3a524a" stroke-width="${(rad / 4) | 0}" stroke-dasharray="10 8"/><circle cx="${x | 0}" cy="${y | 0}" r="${(rad / 3) | 0}" fill="#22332e"/>`; }
      for(let i = 0; i < 8; i++){ const y = r(250, 600); s += `<rect x="0" y="${y | 0}" width="${W}" height="${r(6, 14) | 0}" fill="#25352f"/>`; }
      for(let i = 0; i < 6; i++) s += `<ellipse cx="${r(0, W) | 0}" cy="${r(400, 620) | 0}" rx="${r(60, 140) | 0}" ry="${r(10, 22) | 0}" fill="#7dffb0" opacity=".3" filter="url(#wglow)"/>`;
      break;
    case 'throne':
      for(let i = 0; i < 5; i++){ const cx = r(100, 900), cy = r(380, 560), rr = r(90, 160); for(let j = 0; j < 6; j++) s += `<path d="M${(cx - rr + j * rr / 3) | 0} ${cy | 0} q ${(rr / 6) | 0} ${-rr | 0} ${(rr / 3) | 0} 0" stroke="#d9c6a8" stroke-opacity=".28" stroke-width="7" fill="none"/>`; }
      { let d = `M0 ${H}`; for(let x = 0; x <= W; x += 50) d += ` L${x} ${(r(440, 520)) | 0} L${x + 25} ${(r(380, 470)) | 0}`; s += `<path d="${d} L${W} ${H}Z" fill="#170a08"/>`; }
      glowDots(60, '#ffb35c', 0, H, [1, 2.6]);
      break;
  }
  return mapCache[k] = s;
}

// Layered silhouettes leave both corners clear for combatants and labels.
const prints = new Map<string,string>();
export function landscape(layer: number, setting = 'battle') {
  const k = LAYERS[layer] ? layer : 0;
  const inside = setting.startsWith('labyrinth') || setting === 'dungeon';
  const rift = setting.startsWith('rift');
  const key = [k,inside,rift].join('/');
  if (prints.has(key)) return prints.get(key)!;
  const p = LAYERS[k].pal;
  const [sky, light, far, near, earth, sun] = rift
    ? ['#302338','#d18a78','#904654','#612f46','#351e36','#ffdbac']
    : inside ? ['#132d40',p.mid,'#315267','#203c51','#122736',p.glow]
    : k === 0 ? ['#528898','#fad694','#809890','#466e70','#234950','#ffefbc']
    : [p.sky,p.mid,p.ground,p.ground,'#152637',p.glow];
  const pine = '<path d="M0 0l-20 50h9l-23 44h12l-26 52h43v22H6v-22h40l-25-52h12L12 50h9Z"/>';
  const edge = inside
    ? '<path fill="#0e2030" fill-rule="evenodd" d="M0 0H1000V450H0ZM185 410H810V276A312 235 0 0 0 185 276Z"/><path fill="#25405a" d="M0 0h140l-28 218-46 104L0 365ZM1000 0H872l32 226 96 147Z"/>'
    : ['town','forest','grave'].includes(LAYERS[k].motif)
    ? [[12,80,2.1],[105,176,1.2],[154,244,.8],[930,200,1.1],[998,91,1.9]].map(([x,y,z])=>`<g transform="translate(${x} ${y}) scale(${z})">${pine}</g>`).join('')
    : '<path d="M0 40l75 101 54 181 79 70H0ZM1000 60l-80 138-29 140-85 54h194Z"/>';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 640" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".54" stop-color="${light}"/></linearGradient></defs>
    <path fill="url(#sky)" d="M0 0H1000V640H0Z"/>
    <circle fill="${sun}" cx="${320+k*24}" cy="182" r="65"/>
    <path fill="#fff" opacity=".26" d="M145 155q62-9 81-4l37 3 127 3H127ZM421 114l128-5 103 5Z"/>
    <path fill="${far}" opacity=".63" d="M0 283L168 196 245 252 297 236 418 286 589 138 644 186 691 170 822 256 946 192 1000 238V452H0Z"/>
    <path fill="${sun}" opacity=".56" d="M477 235l112-97-22 42-33 13-6 17ZM648 199l43-29-13 21Z"/>
    <path fill="${near}" d="M0 235Q190 237 387 328L478 316 555 320Q773 226 1000 269V640H0Z"/>
    <path fill="${light}" opacity=".35" d="M230 331h589L564 359l-91 4 50 10-251-4 119-18Z"/>
    <g fill="${earth}">${edge}<path d="M0 319Q203 322 458 402Q716 342 1000 348V640H0Z"/></g>
    <path fill="${near}" opacity=".62" d="M0 470Q250 402 584 439T1000 424V640H0Z"/>
    <path fill="${sun}" opacity=".18" d="M140 435Q469 400 829 465Q531 431 140 435Z"/>
    <path fill="${earth}" d="M0 578Q170 588 287 640H0ZM1000 503L897 554 772 586 682 640H1000Z"/>
  </svg>`;
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  prints.set(key,url);
  return url;
}

/* ---------- A small scene under every place, so the map shows what each one is ---------- */
type Spot = { id: string; kind: string; pos: [number, number]; t?: string | null };
const PATCH: Record<string, string> = { town: '#3f8a4a', forest: '#1d5a34', sea: '#1c4f70', storm: '#2c3360', lava: '#40190f', grave: '#2d1f4c', crystal: '#40297a', machine: '#243a33', throne: '#301713' };
/** One thing that grows or lies in a wild area of this kind of layer, standing on (x, y). */
function wildProp(motif: string, x: number, y: number, i: number, glow: string) {
  switch (motif) {
    case 'forest': return i % 4 === 3 ? `<rect x="${x - 1}" y="${y - 7}" width="3" height="7" fill="#e9e2c9"/><ellipse cx="${x}" cy="${y - 8}" rx="6" ry="4" fill="${glow}" opacity=".9"/>`
      : `<rect x="${x - 2}" y="${y - 5}" width="4" height="6" fill="#4a2f1c"/><path d="M${x} ${y - 38} l-10 18 h20Z M${x} ${y - 27} l-13 22 h26Z" fill="${i % 2 ? '#1f6b3a' : '#2a8048'}"/>`;
    case 'sea': return `<path d="M${x - 13} ${y} q4 -19 13 -19 q10 2 13 19Z" fill="#3a5876"/><path d="M${x - 18} ${y + 3} q9 -7 18 0 t18 0" stroke="#bff6ff" stroke-opacity=".7" stroke-width="2" fill="none"/>`;
    case 'storm': return `<path d="M${x - 10} ${y} l7 -28 l5 13 l4 -9 l6 24Z" fill="#434b82"/>` + (i % 3 ? '' : `<path d="M${x + 2} ${y - 46} l-6 11 h6 l-5 10" stroke="${glow}" stroke-width="2.5" fill="none"/>`);
    case 'lava': return `<path d="M${x - 12} ${y} q3 -17 12 -17 q10 3 12 17Z" fill="#241009"/><circle cx="${x}" cy="${y - 22 - (i % 3) * 5}" r="${2 + i % 2}" fill="#ffab5c"/>`;
    case 'grave': return i % 3 === 2 ? `<circle cx="${x}" cy="${y - 20}" r="5" fill="${glow}" opacity=".75" filter="url(#wglow)"/><circle cx="${x}" cy="${y - 20}" r="2.5" fill="#fff"/>`
      : `<rect x="${x - 7}" y="${y - 20}" width="14" height="20" rx="7" fill="#4a3672"/><path d="M${x} ${y - 15} v9 M${x - 3} ${y - 12} h6" stroke="#1c1230" stroke-width="2"/>`;
    case 'crystal': return `<path d="M${x} ${y} l-7 -22 l7 -11 l7 11Z" fill="${i % 2 ? '#ff9ce6' : '#8ff0ff'}" opacity=".85"/><path d="M${x} ${y} v-33" stroke="#fff" stroke-opacity=".5"/>`;
    case 'machine': return `<circle cx="${x}" cy="${y - 11}" r="9" fill="none" stroke="${i % 2 ? '#6f8f84' : '#8a7a55'}" stroke-width="5" stroke-dasharray="5 3"/><circle cx="${x}" cy="${y - 11}" r="3" fill="${glow}"/>`;
    case 'throne': return `<path d="M${x - 9} ${y} q1 -30 14 -34" stroke="#e3d3b8" stroke-width="4" stroke-linecap="round" fill="none"/>`;
    default: return i % 3 === 0 ? `<path d="M${x} ${y} v-15" stroke="#6fbf5a" stroke-width="2"/><circle cx="${x}" cy="${y - 17}" r="5" fill="${['#ffd1e8', '#fff2a8', '#bcd9ff', '#ffb3b3'][i % 4]}"/><circle cx="${x}" cy="${y - 17}" r="2" fill="#ffb300"/>`
      : `<path d="M${x} ${y} q-3 -11 -7 -13 M${x} ${y} q0 -13 1 -17 M${x} ${y} q3 -11 8 -12" stroke="#9be07a" stroke-width="2.5" stroke-linecap="round" fill="none"/>`;
  }
}
const decorCache: Record<number, string> = {};
export function nodeDecor(k: number, nodes: Spot[]) {
  if (decorCache[k]) return decorCache[k];
  const L = LAYERS[k], P = L.pal, R = rng(k * 104729 + 7), r = (a: number, b: number) => a + R() * (b - a);
  const win = (x: number, y: number) => `<rect x="${x | 0}" y="${y | 0}" width="6" height="8" fill="#ffd37a"/>`;
  let s = '';
  for (const n of nodes) {
    const [x, y] = n.pos;
    if (n.kind === 'wild') {
      const far: [number, number][] = [], outer = L.motif === 'town' ? 'forest' : L.motif;
      s += `<ellipse cx="${x}" cy="${y + 30}" rx="215" ry="92" fill="${PATCH[L.motif] || PATCH.town}" opacity=".5" filter="url(#wglow)"/>`;
      for (let i = 0; i < 34; i++) { const a = r(0, Math.PI * 2), d = r(1.15, 1.9), px = x + Math.cos(a) * 112 * d, py = y + 30 + Math.sin(a) * 46 * d; if (py > y - 40 && py < 632 && px > 8 && px < 992) far.push([px | 0, py | 0]); }
      far.sort((a, b) => a[1] - b[1]).forEach(([px, py], i) => { if (py < y + 34) s += wildProp(outer, px, py, i, P.glow); });
      s += `<ellipse cx="${x}" cy="${y + 34}" rx="128" ry="36" fill="${PATCH[L.motif] || PATCH.town}" opacity=".9"/><ellipse cx="${x}" cy="${y + 30}" rx="96" ry="24" fill="#fff" opacity=".05"/>`;
      far.forEach(([px, py], i) => { if (py >= y + 34) s += wildProp(outer, px, py, i, P.glow); });
      const props: [number, number][] = [];
      for (let i = 0; i < 18; i++) { const a = r(0, Math.PI * 2), d = r(.45, 1), px = x + Math.cos(a) * 112 * d, py = y + 34 + Math.sin(a) * 28 * d; if (Math.abs(px - x) > 42) props.push([px | 0, py | 0]); }
      props.sort((a, b) => a[1] - b[1]).forEach(([px, py], i) => { s += wildProp(L.motif, px, py, i, P.glow); });
    } else if (n.kind === 'stairs') {
      // The Labyrinth gate: a stone arch around a lit doorway, with steps leading down into it.
      s += `<ellipse cx="${x}" cy="${y + 44}" rx="120" ry="20" fill="#000" opacity=".35"/>`
        + `<path d="M${x - 44} ${y + 34} V${y - 52} Q${x} ${y - 104} ${x + 44} ${y - 52} V${y + 34}Z" fill="#7aa2ff" opacity=".55" filter="url(#wglow)" class="gpulse"/>`
        + `<path d="M${x - 40} ${y + 34} V${y - 52} Q${x} ${y - 98} ${x + 40} ${y - 52} V${y + 34}Z" fill="#070b1c"/>`
        + [0, 1, 2].map(i => `<ellipse class="gswirl" style="animation-delay:${-i * .9}s" cx="${x}" cy="${y - 8}" rx="${34 - i * 9}" ry="${48 - i * 12}" fill="none" stroke="#9fc0ff" stroke-opacity="${.18 + i * .12}" stroke-width="2"/>`).join('')
        + `<path d="M${x - 66} ${y + 34} V${y - 56} Q${x} ${y - 134} ${x + 66} ${y - 56} V${y + 34} H${x + 42} V${y - 52} Q${x} ${y - 100} ${x - 42} ${y - 52} V${y + 34}Z" fill="#5b5678" stroke="#2a2740" stroke-width="2"/>`
        + `<path d="M${x - 66} ${y - 30} h24 M${x + 42} ${y - 30} h24 M${x - 66} ${y} h24 M${x + 42} ${y} h24 M${x - 38} ${y - 88} l10 16 M${x + 38} ${y - 88} l-10 16 M${x} ${y - 112} v18" stroke="#2a2740" stroke-width="2"/>`
        + [[-54, -44], [54, -44], [-54, -14], [54, -14], [-54, 16], [54, 16]].map(([dx, dy]) => `<circle class="gpulse" style="animation-delay:${-(dy + 44) / 40}s" cx="${x + dx}" cy="${y + dy}" r="3.5" fill="#9fc0ff"/>`).join('')
        + `<path d="M${x} ${y - 124} l8 10 l-8 10 l-8 -10Z" fill="#cfe0ff"/><circle cx="${x}" cy="${y - 114}" r="12" fill="#7aa2ff" opacity=".6" filter="url(#wglow)" class="gpulse"/>`
        + `<path d="M${x - 82} ${y + 46} h164 l-12 -12 h-140Z" fill="#48435f"/><path d="M${x - 98} ${y + 58} h196 l-14 -12 h-168Z" fill="#3a3650"/>`;
    } else if (n.kind === 'waystone') {
      s += `<path d="M${x - 16} ${y + 20} L${x - 40} ${y - 92} H${x + 40} L${x + 16} ${y + 20}Z" fill="#d8b8ff" opacity=".13" class="gpulse"/><ellipse cx="${x}" cy="${y + 30}" rx="84" ry="20" fill="#2b2740" opacity=".9"/>`;
      [-74, -52, 52, 74].forEach((dx, i) => { const h = i % 3 ? 34 : 26, sy = y + 30 - (Math.abs(dx) > 60 ? 0 : 8); s += `<rect x="${x + dx - 6}" y="${sy - h}" width="12" height="${h}" rx="4" fill="#7b74a3" stroke="#2a2740"/><circle cx="${x + dx}" cy="${sy - h + 9}" r="2.5" fill="#e9d8ff"/>`; });
    } else if (n.kind === 'rift') {
      s += `<ellipse cx="${x}" cy="${y + 24}" rx="96" ry="30" fill="#ff2d55" opacity=".4" filter="url(#wglow)"/>`;
      for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + r(0, .5); let px = x + Math.cos(a) * 30, py = y + 20 + Math.sin(a) * 12, d = `M${px | 0} ${py | 0}`; for (let j = 0; j < 3; j++) { px += Math.cos(a) * r(16, 26) + r(-8, 8); py += Math.sin(a) * r(5, 9) + r(-5, 5); d += ` L${px | 0} ${py | 0}`; } s += `<path d="${d}" stroke="#120409" stroke-width="7" stroke-linecap="round" fill="none"/><path d="${d}" stroke="#ff4d6d" stroke-width="2.5" stroke-linecap="round" fill="none"/>`; }
      [-70, 66].forEach(dx => { s += `<path d="M${x + dx - 9} ${y + 30} l6 -30 l7 12 l5 18Z" fill="#2a0c14"/>`; });
    } else if (n.kind === 'town') {
      s += `<ellipse cx="${x}" cy="${y + 34}" rx="150" ry="24" fill="#241f33" opacity=".92"/>`;
      [[-136, 46], [-104, 66], [-72, 40], [50, 44], [80, 72], [112, 50]].forEach(([dx, h], i) => {
        const bx = x + dx, by = y + 34 - h, bw = 28;
        s += `<rect x="${bx}" y="${by}" width="${bw}" height="${h}" fill="${i % 2 ? '#4c4468' : '#3d3656'}" stroke="#211c30"/>` + (i % 2 ? `<path d="M${bx - 3} ${by} l${bw / 2 + 3} -14 l${bw / 2 + 3} 14Z" fill="#7a4a4a"/>` : `<rect x="${bx - 2}" y="${by - 5}" width="${bw + 4}" height="6" fill="#5d5580"/>`);
        for (let wy = by + 8; wy < y + 22; wy += 15) s += (R() < .8 ? win(bx + 5, wy) : '') + (R() < .8 ? win(bx + 17, wy) : '');
      });
      s += `<path d="M${x - 44} ${y + 34} V${y - 44} M${x + 44} ${y + 34} V${y - 44}" stroke="#6b4a32" stroke-width="4"/><path d="M${x - 44} ${y - 42} Q${x} ${y - 24} ${x + 44} ${y - 42}" stroke="#c9b27a" stroke-width="2" fill="none"/>` + [-30, -15, 0, 15, 30].map((dx, i) => `<path d="M${x + dx - 5} ${y - 37 + (2 - Math.abs(i - 2)) * 4} h10 l-5 11Z" fill="${['#ff8a70', '#ffd37a', '#8fd0ff'][i % 3]}"/>`).join('');
    } else if (n.kind === 'haven' && k > 0) {
      const c = n.t ? ringOf(n.t) : '#ffd37a';
      s += `<ellipse cx="${x}" cy="${y + 34}" rx="132" ry="24" fill="${PATCH[L.motif] || '#2b3a35'}" opacity=".95"/>`;
      [[-118, 30, 26], [-80, 38, 32], [48, 38, 32], [90, 30, 26]].forEach(([dx, bw, h]) => { const bx = x + dx, by = y + 34 - h; s += `<rect x="${bx}" y="${by}" width="${bw}" height="${h}" fill="#3b3344" stroke="#1d1826"/><path d="M${bx - 5} ${by} l${bw / 2 + 5} ${-h * .75} l${bw / 2 + 5} ${h * .75}Z" fill="${c}"/><rect x="${bx + bw / 2 - 4}" y="${by + h - 13}" width="8" height="13" fill="#ffd37a"/>`; });
      s += `<path d="M${x - 42} ${y + 34} v-40 M${x + 42} ${y + 34} v-40" stroke="#6b4a32" stroke-width="3"/><circle cx="${x - 42}" cy="${y - 10}" r="6" fill="#ffe08a"/><circle cx="${x + 42}" cy="${y - 10}" r="6" fill="#ffe08a"/><circle cx="${x - 42}" cy="${y - 10}" r="12" fill="#ffe08a" opacity=".35" filter="url(#wglow)"/><circle cx="${x + 42}" cy="${y - 10}" r="12" fill="#ffe08a" opacity=".35" filter="url(#wglow)"/>`;
    }
  }
  return decorCache[k] = s;
}

const labCache: Record<number, string> = {};
/** Inside the Labyrinth: a flagstone floor seen from above, lit in the layer's glow color. */
export function labyrinthUrl(k: number) {
  if (labCache[k]) return labCache[k];
  const g = (LAYERS[k] || LAYERS[0]).pal.glow;
  const st = (x: number, y: number, w: number, h: number, f: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${f}"/>`;
  const tile = st(3, 3, 86, 54, '#2b2f3a') + st(95, 3, 62, 54, '#252934') + st(3, 63, 50, 54, '#232731') + st(59, 63, 98, 54, '#2e323d')
    + st(3, 123, 70, 34, '#272b36') + st(79, 123, 78, 34, '#222630') + '<path d="M20 12l14 18-6 14M110 78l22 10 8 20" stroke="#14161d" stroke-width="2" fill="none"/>';
  const rune = (x: number, y: number, r: number) => `<g fill="none" stroke="${g}" opacity=".3"><circle cx="${x}" cy="${y}" r="${r}" stroke-width="3"/><circle cx="${x}" cy="${y}" r="${r * .62}" stroke-width="2" stroke-dasharray="10 8"/><path d="M${x - r} ${y}h${r * 2}M${x} ${y - r}v${r * 2}" stroke-width="1.5"/></g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" preserveAspectRatio="xMidYMid slice"><defs><pattern id="f" width="160" height="160" patternUnits="userSpaceOnUse"><rect width="160" height="160" fill="#12141b"/>${tile}</pattern><radialGradient id="l"><stop offset="0" stop-color="${g}" stop-opacity=".3"/><stop offset=".6" stop-color="${g}" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".75"/></radialGradient></defs><rect width="800" height="800" fill="url(#f)"/>${rune(400, 400, 250)}${rune(110, 120, 60)}${rune(690, 680, 60)}<rect width="800" height="800" fill="url(#l)"/></svg>`;
  return (labCache[k] = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
}
