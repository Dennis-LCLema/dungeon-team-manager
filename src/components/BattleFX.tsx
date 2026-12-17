import { memo, useLayoutEffect, useRef } from 'react';
import { TCOL } from '../game/data';
import type { AttackResult } from '../game/types';
import { stillMotion } from './Dice';

const tau = Math.PI * 2;
const clamp = (x: number) => Math.max(0, Math.min(1, x));

// Only draw while an action is playing. The same impact clock drives every client.
function flourish(g:CanvasRenderingContext2D, type:string, x:number,y:number,p:number,color:string){
  g.save();
  g.translate(x,y);
  g.globalAlpha=.87*Math.sin(Math.PI*p);
  g.fillStyle=color;
  g.lineWidth=1.5;
  g.strokeStyle='#fff';
  if(type==='heal'){
    g.scale(1,.38);
    for(let i=0;i<3;i++){
      g.beginPath();
      g.ellipse(0,45-110*p+i*15,24+10*Math.sin(p*Math.PI),28,p,0,tau);
      g.strokeStyle=i===1?'#72ffd1':'#d4ffec';g.stroke();
    }
  }else if(type==='water'){
    for(let i=0;i<3;i++){
      g.beginPath();g.strokeStyle=i===1?'#7ce2ff':'#e0ffff';g.lineWidth=3;
      g.ellipse(0,9,16+p*38,10+p*17,i*1.1,p*7,p*7+4);g.stroke();
    }
  }else{
    const n=type==='electric'?5:8;
    for(let i=0;i<n;i++){
      g.save();
      g.rotate(i*tau/n+p*(type==='grass'?2:.4));
      g.translate(0,-14-37*(1-(1-p)**2));
      g.scale(1-.6*p,1-.6*p);
      g.beginPath();
      if(type==='electric'){
        g.moveTo(0,10);g.lineTo(-5,-4);g.lineTo(3,-1);g.lineTo(-2,-21);
        g.strokeStyle='#ffed72';g.lineWidth=3;g.stroke();
      }else if(type==='grass'){
        g.rotate(p*4);
        g.moveTo(0,10);g.quadraticCurveTo(-12,-2,0,-12);g.quadraticCurveTo(10,2,0,10);
        g.fillStyle=i%2?'#5be47e':'#a6ee54';g.fill();g.moveTo(0,9);g.lineTo(0,-6);g.stroke();
      }else if(type==='fire'){
        g.moveTo(0,-16);g.bezierCurveTo(14,4,5,9,0,9);g.bezierCurveTo(-12,8,-2,-5,0,-16);
        g.fillStyle=i%2?'#ffab30':'#ff5e18';g.fill();g.strokeStyle='#fff397';g.stroke();
      }else if(type==='ice'){
        g.moveTo(0,-18);g.lineTo(5,0);g.lineTo(0,8);g.lineTo(-5,0);g.closePath();
        g.fillStyle='#8feeff';g.fill();g.stroke();
      }else{
        g.rotate(2*p);
        for(let k=0;k<8;k++){
          const a=k*tau/8,r=k%2?2:7;
          g.lineTo(Math.cos(a)*r,Math.sin(a)*r);
        }
        g.closePath();g.fill();g.stroke();
      }
      g.restore();
    }
  }
  g.restore();
}

/** One short-lived canvas per resolved action. Coordinates follow both rows and wrapped parties. */
function Effect({ hit }: { hit: AttackResult }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current, stage = canvas?.closest('.stage'), g = canvas?.getContext('2d');
    if (!canvas || !stage || !g || stillMotion()) return;
    const source = stage.querySelector('[data-attacker] .avatar');
    const targets = [...stage.querySelectorAll('[data-defender] .avatar')];
    if (!targets.length) return;
    const box = canvas.getBoundingClientRect(), scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(box.width * scale);
    canvas.height = Math.round(box.height * scale);
    g.scale(scale, scale);
    g.lineCap = 'round';
    const center = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top };
    };
    const start = center(source || targets[0]), ends = targets.map(center);
    const heal = !!hit.heal, miss = hit.hit === false, physical = hit.cls === 'physical';
    const color = heal ? '#4bffc2' : TCOL[hit.moveType] || '#b4ceff';
    const spark = (x: number, y: number, r: number, ink: string) => {
      g.fillStyle = ink;
      g.beginPath(); g.arc(x, y, r, 0, tau); g.fill();
    };
    const ring = (x: number, y: number, r: number, width: number, ink: string) => {
      g.strokeStyle = ink; g.lineWidth = width;
      g.beginPath(); g.arc(x, y, r, 0, tau); g.stroke();
    };
    const clear=()=>g.clearRect(0,0,box.width,box.height);
    const began = performance.now();
    let frame = 0;
    const paint = (now: number) => {
      const ms = (now - began)*(document.body.dataset.speed==='fast'?2:1);
      clear();
      if(document.hidden) return;
      if (ms > 1850 || stillMotion()) return;
      g.globalCompositeOperation = 'lighter';
      g.shadowColor = color;
      g.shadowBlur = 2;
      if (ms < 410) {
        const p = ms / 410;
        g.globalAlpha = Math.sin(Math.PI * p);
        ring(start.x, start.y, 34 - 26 * p, 2, color);
        for (let j = 0; j < 9; j++) {
          const a = tau * j / 9 + p * 2, r = 45 * (1 - p);
          spark(start.x + Math.cos(a) * r, start.y + Math.sin(a) * r, 2.3, '#fff');
        }
      }
      ends.forEach(({ x, y }, k) => {
        const offset = Math.min(k, 5) * 24, travel = (ms - 280 - offset) / 420;
        const impact = (ms - 700 - offset) / 660;
        const dx = x - start.x + (miss ? 44 : 0), dy = y - start.y;
        if (travel > 0 && travel < 1.38 && source !== targets[k]) {
          const bolt = hit.moveType === 'electric';
          const point = (p: number) => {
            const bend = Math.sin(p * Math.PI) * (bolt ? 17 * Math.sin(p * 68 + Math.floor(ms / 47)) : physical ? 0 : 32);
            return [start.x + dx * p + bend * .6, start.y + dy * p - bend];
          };
          g.globalAlpha = clamp((1.38 - travel) * 3);
          for (let j = 0; j < 18; j++) {
            const p = clamp(travel - j * .022), [u, v] = point(p), [a, b] = point(clamp(p - .024));
            if (p <= 0 || p >= 1) continue;
            g.strokeStyle = j < 3 ? '#ffffff' : color;
            g.lineWidth = (1 - j / 18) * (physical || bolt ? 5 : 11);
            g.beginPath(); g.moveTo(u, v); g.lineTo(a, b); g.stroke();
            if (!physical && !bolt && j % 3 === 0) {
              const spread = Math.sin(ms / 55 + j) * j;
              if (hit.moveType === 'water') ring(u + spread, v + j, 3, 1.4, '#a6efff');
              else spark(u + spread, v - j, 2, color);
            }
          }
        }
        if (impact < 0 || impact >= 1.5 || miss) return;
        if(impact<1 && (heal || (!hit.status && hit.dmg!==0))) {
          flourish(g,heal?'heal':hit.moveType,x,y,impact,color);
        }
        // Support spells draw a rotating ward at each affected character.
        if(hit.status && !heal){
          if(impact>=1)return;
          g.save();
          g.translate(x,y);
          g.rotate(impact*.85);
          g.globalAlpha=Math.sin(Math.PI*impact)*.9;
          const radius=24+13*Math.sin(impact*Math.PI/2);
          ring(0,0,radius,2,color);
          for(let j=0;j<6;j++){
            g.rotate(tau/6);
            g.strokeStyle=j%2?color:'#fff';
            g.beginPath();g.moveTo(radius-6,0);g.lineTo(radius,4);g.lineTo(radius+6,0);g.lineTo(radius,-4);g.closePath();g.stroke();
          }
          g.restore();
          return;
        }
        const count = Math.min(hit.hits?.length || 1, 4);
        for (let j = 0; j < count; j++) {
          const p = impact - j * .16;
          if (p < 0 || p >= 1) continue;
          g.globalAlpha = (1 - p) ** 2;
          const radius = (hit.crit ? 87 : 61) * (1 - (1 - p) ** 3);
          if (physical && !heal) {
            g.strokeStyle = j % 2 ? color : '#fff'; g.lineWidth = 6 * (1 - p);
            g.beginPath(); g.arc(x - 10, y + 10, 36 + p * 16, -2.9 + j, -.2 + j); g.stroke();
          } else ring(x, y, radius, 4 - p * 3, color);
          const n = heal ? 9 : hit.crit ? 24 : 14;
          for (let i = 0; i < n; i++) {
            const a = tau * i / n + j, r = radius * (.65 + (i % 4) * .17);
            const u = x + Math.cos(a) * (heal ? 26 : r);
            const v = y + Math.sin(a) * (heal ? 19 : r) + (heal ? 18 - 68 * p : 32 * p * p);
            if (heal) {
              g.fillStyle = i % 2 ? '#fff' : color;
              g.fillRect(u - 4, v - 1, 8, 2); g.fillRect(u - 1, v - 4, 2, 8);
            } else spark(u, v, 1.5 + i % 3, i % 3 ? color : '#fff');
          }
        }
      });
      frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);
    const hide=()=>{if(document.hidden){cancelAnimationFrame(frame);clear();}};
    document.addEventListener('visibilitychange',hide);
    return () => {cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',hide);};
  }, [hit]);
  return <canvas ref={ref} className="combat-fx" aria-hidden="true" />;
}

// Sync can replace the battle object while keeping the same last action.
export const BattleFX = memo(Effect, (a, b) => a.hit.id === b.hit.id);
