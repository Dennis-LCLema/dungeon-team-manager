import { memo, useLayoutEffect, useRef } from 'react';
import { TCOL } from '../game/data';
import type { AttackResult } from '../game/types';
import { stillMotion } from './Dice';

const tau = Math.PI * 2;
const clamp = (x: number) => Math.max(0, Math.min(1, x));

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
    const began = performance.now();
    let frame = 0;
    const paint = (now: number) => {
      const ms = (now - began)*(document.body.dataset.speed==='fast'?2:1);
      if(document.hidden) return;
      g.clearRect(0, 0, box.width, box.height);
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
    return () => cancelAnimationFrame(frame);
  }, [hit]);
  return <canvas ref={ref} className="combat-fx" aria-hidden="true" />;
}

// Sync can replace the battle object while keeping the same last action.
export const BattleFX = memo(Effect, (a, b) => a.hit.id === b.hit.id);
