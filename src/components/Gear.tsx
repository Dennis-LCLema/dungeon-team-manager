import type { Fighter } from '../game/types';
import { Poncho } from './Poncho';

// Size the costume to the opaque part of a bundled sprite, ignoring transparent borders.
// Custom portraits keep the default fit and never go through a canvas.
const fits = new Map<string, number[]>();
export function fitGear(img: HTMLImageElement) {
  const src = img.currentSrc;
  if ((!src.startsWith('data:image/') && !src.startsWith(location.origin + '/')) || !img.parentElement) return;
  let fit = fits.get(src);
  if (!fit) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img,0,0,64,64);
    const pixels = ctx.getImageData(0,0,64,64).data;
    let top=64, bottom=0;
    const xs:number[][] = Array.from({length:64},()=>[]);
    for(let i=0;i<4096;i++) if(pixels[4*i+3]>128) {
      const y = i >> 6;
      top = Math.min(top,y);
      bottom = Math.max(bottom,y);
      xs[y].push(i%64);
    }
    if (bottom<=top) return;
    const height = bottom-top+1;
    const torso = xs.slice(top+Math.floor(height*.54),top+Math.ceil(height*.76)).flat().sort((a,b)=>a-b);
    // Pixel avatars scale to 145% inside their padded circle.
    const pct = (v:number)=>Math.max(-13,Math.min(13,(v-32)*2));
    const width = Math.max(28, Math.min(54,height*1.12));
    fit = [pct(torso[Math.floor(torso.length/2)] ?? 32)*.55,pct(top+height*.42),width];
    fits.set(src,fit);
  }
  img.parentElement.style.setProperty('--torso-x', fit[0]+'%');
  img.parentElement.style.setProperty('--torso-y', fit[1]+'%');
  img.parentElement.style.setProperty('--cloth', fit[2]+'%');
}

export function Gear({ c }: { c: Fighter }) {
  const weapon = c.weapon?.itemId, armor = c.outfit?.armor || c.armor?.itemId;
  if (!weapon && !armor && !c.held) return null;
  const magic = /wand|crystal|staff|scepter/.test(weapon || '');
  return <div className="worn-gear" style={{translate:(c.outfit?.x||0)+"% "+(c.outfit?.y||0)+"%",scale:(c.outfit?.size||100)/100}} aria-hidden="true">
    {armor === 'marianponcho' ? <Poncho worn /> : armor && <svg className="mantle" viewBox="0 0 80 64" fill={/leaf|bark/.test(armor)?'#498463':/veil|vest|mantle/.test(armor)?'#6c629b':'#51667c'} stroke="#202739" strokeWidth="3">
      <path d="M27 4Q40 20 53 4L75 17 68 32 58 30 55 50 40 59 25 50 22 30 12 32 5 17Z"/>
      <path d="M17 13L27 25 40 31 53 25 63 13M26 41L40 47 54 41" fill="none" stroke="#e1dac3" strokeWidth="5"/>
      <path d="M40 20L49 30 40 41 31 30Z" fill="#f5ca68"/>
    </svg>}
    {weapon && <svg className="gear-hand" viewBox="0 0 24 48" stroke="#172335" strokeLinejoin="round" strokeWidth="2">
      {magic ? <>
        <path d="M10 46V15h5v31Z" fill="#c98c48"/>
        <path d="M2 8L12 1 22 8 16 19H8Z" fill="#5dcad6"/>
        <path d="M6 9l6-5-2 10Z" fill="#ecffff" stroke="none"/>
      </> : <>
        <path fill="#c4d6e5" d="M4 28L2 15 6 8 10 16 13 5 16 15 21 9 22 25 18 36H7Z"/>
        <path fill="#bb7836" d="M4 28h16v11H4Z"/>
        <path stroke="#ffde7b" d="M6 32h12"/>
      </>}
    </svg>}
    {c.held && <svg className="gear-charm" viewBox="0 0 24 32" stroke="#232439" strokeWidth="2">
      <path d="M8 3h8l-1 11H9Z" fill="#e9984c"/>
      <path d="M12 8l10 10-10 12L2 18Z" fill="#f5d477"/>
      <circle cx="12" cy="18" r="4" fill="#347684"/>
    </svg>}
  </div>;
}
