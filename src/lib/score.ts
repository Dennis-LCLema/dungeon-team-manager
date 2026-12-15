import type {battleScore} from '../game/music';

type Scene=Exclude<ReturnType<typeof battleScore>,null|'pause'>;
const tempos={battle:104,boss:114,surge:134,danger:144};
const roots={battle:[50,46,53,48],boss:[38,41,39,45],surge:[38,45,46,39],danger:[38,39,38,45]};

// Schedule a little ahead on the audio clock to avoid drifting when the UI is busy.
export function playScore(scene:Scene,volume:number){
  let ctx:AudioContext|undefined,master:GainNode|undefined,timer:number|undefined;
  let beat=0,next=0;
  function note(c:AudioContext,time:number,key:number,length:number,level:number,type:OscillatorType){
    const osc=c.createOscillator(),env=c.createGain();
    osc.type=type;
    osc.frequency.value=440*2**((key-69)/12);
    env.gain.setValueAtTime(0,time);
    env.gain.linearRampToValueAtTime(level,time+.015);
    env.gain.exponentialRampToValueAtTime(.0001,time+length);
    osc.connect(env).connect(master!);
    osc.start(time);osc.stop(time+length+.02);
  }
  function schedule(){
    if(!ctx||ctx.state!=='running'||document.hidden)return;
    const step=30/tempos[scene];
    if(next<ctx.currentTime)next=ctx.currentTime+.02;
    while(next<ctx.currentTime+.17){
      const i=beat%8,root=roots[scene][Math.floor(beat/8)%4];
      if(i===0||i===4||i===6)note(ctx,next,root,step*1.8,.23,'triangle');
      if(i===0)note(ctx,next,root+7,step*5,.07,'sine');
      const lead=[12,19,15,22,24,19,15,19][i];
      if(i%2 || scene==='surge')note(ctx,next,root+lead,step*1.4,.065,'sine');
      if(scene==='danger'&&i%4<2)note(ctx,next,33,.16,.24,'sine');
      next+=step;beat++;
    }
  }
  function start(){
    if(document.hidden || typeof AudioContext==='undefined')return;
    if(!ctx){
      ctx=new AudioContext();
      master=ctx.createGain();master.gain.value=volume;master.connect(ctx.destination);
      timer=window.setInterval(schedule,75);
    }
    if(ctx.state==='suspended')void ctx.resume().catch(()=>{});
  }
  const visibility=()=>{if(document.hidden)void ctx?.suspend().catch(()=>{});else start();};
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pointerdown',start);
  window.addEventListener('keydown',start);
  start();
  return {
    volume(v:number){volume=v;if(ctx&&master)master.gain.setTargetAtTime(v,ctx.currentTime,.025);},
    stop(){
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pointerdown',start);
      window.removeEventListener('keydown',start);
      if(ctx&&master){
        const old=ctx;
        master.gain.setTargetAtTime(0,old.currentTime,.015);
        window.setTimeout(()=>{void old.close().catch(()=>{});},90);
      }
    }
  };
}
