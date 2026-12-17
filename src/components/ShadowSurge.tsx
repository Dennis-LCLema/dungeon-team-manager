import {useLayoutEffect,useRef} from 'react';
import {continueSurge} from '../game/battle';
import {isDM,setUi,update} from '../game/store';
import {threat} from '../game/entrance';
import type {Battle} from '../game/types';
import {Avatar} from './common';
import {landscape} from './landscape';
import {useStillBattle} from './BattlePortrait';

const dialogue={
  gate:'“You’ve earned the right to see what I guard.”',
  titan:'The ground heaves. A second heartbeat rolls through the stone.',
  guardian:'“You came to hunt. Now you are the quarry.”',
  rift:'“Every crack in these walls is a door. I just opened them all.”',
  boss:'The light bends inward. For a moment, even the torches burn black.',
  alpha:'A call echoes through the chamber. The pack answers.',
  mega:'A second pulse of power ripples across the battlefield.'
};

// A single canvas keeps the particle count independent of the React tree.
function Eclipse(){
  const ref=useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{
    const canvas=ref.current!,g=canvas.getContext('2d');
    if(!g)return;
    const start=performance.now(),fast=document.body.dataset.speed==='fast';
    let frame=0;
    const draw=(now:number)=>{
      const time=(now-start)*(fast?2.3:1)/1000;
      const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2);
      if(!w||!h)return;
      if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
        canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
      }
      g.setTransform(dpr,0,0,dpr,0,0);
      g.clearRect(0,0,w,h);
      if(time>4.3)return;
      const radius=Math.min(w,h)*.34, tau=2*Math.PI;
      g.translate(w/2,h/2);
      g.globalCompositeOperation='lighter';
      // Collapse along logarithmic spirals, then scatter fragments on the shock wave.
      const p=Math.min(1,Math.max(0,(time-.55)/1.25)), burst=Math.max(0,time-1.8);
      for(let i=0;i<72;i++){
        const seed=(i*.618034)%1;
        const a=i*tau/72+2.3*p*p+burst*(.14+seed);
        const r=radius*(.86+(1-p)*(1+seed*2)+burst*(1.2+3*seed));
        g.globalAlpha=Math.max(0,Math.min(1,p*4,1-burst/(1+seed*1.5)));
        g.strokeStyle=i%5?'#a067ff':'#ffcfff';
        g.lineWidth=1+seed*1.8;
        g.beginPath();
        g.moveTo(Math.cos(a)*r,Math.sin(a)*r);
        const tail=burst?r-radius*.16:r+radius*(.16+.25*p);
        const end=burst?a:a-.14;
        g.lineTo(Math.cos(end)*tail,Math.sin(end)*tail);
        g.stroke();
      }
      if(burst>0&&burst<1){
        g.globalAlpha=(1-burst)**2;
        g.strokeStyle='#f3baff';g.lineWidth=4;
        g.beginPath();g.arc(0,0,radius*(1+2*burst),0,tau);g.stroke();
      }
      frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);
    return ()=>cancelAnimationFrame(frame);
  },[]);
  return <canvas ref={ref} aria-hidden="true"/>;
}

export default function ShadowSurge({b}:{b:Battle}){
  const ref=useRef<HTMLDialogElement>(null), still=useStillBattle(), scene=b.surge!;
  const foes=b.enemies.filter(e=>scene.ids.includes(e.id)), lead=foes[0];
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog className={'surge-scene'+(still?' still':'')} ref={ref}
    aria-labelledby="surge-title" aria-describedby="surge-rule" onCancel={e=>e.preventDefault()}>
    <div className="surge-art" style={{backgroundImage:landscape(b.scene??0,b.bg)}}>
      <div className="surge-eclipse"/>
      {!still&&<Eclipse/>}
      {lead&&<Avatar c={lead} size={148} facing={still?undefined:'front'}/>}
    </div>
    <div className="surge-copy">
      <div className="surge-chapter">Phase II</div>
      <h1 id="surge-title">Shadow Surge</h1>
      <strong>{foes.map(e=>e.name).join(' · ')}</strong>
      <p>{dialogue[lead&&threat(lead)||'boss']}</p>
      <div id="surge-rule">
        <b>+2 base damage{scene.guards.length?' · '+scene.guards.join(' & ')+' joined':''}</b>
        <span>In Formation &amp; reactions, charge Team Burst and hit the glowing foe to break its aura.</span>
      </div>
      {isDM()?<button className="btn" onClick={()=>{
        update(()=>continueSurge(b.id,scene.ids[0]));
        setUi({tab:'battle'});
      }}>Continue battle</button>:<div role="status">Waiting for the DM to continue…</div>}
    </div>
  </dialog>;
}
