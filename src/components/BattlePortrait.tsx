import {useSyncExternalStore} from 'react';
import {canEdit,update,toast} from '../game/store';
import type {Char} from '../game/types';
import {stillMotion} from './Dice';

function watchMotion(changed:()=>void) {
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  const observer=new MutationObserver(changed);
  observer.observe(document.body,{attributes:true,attributeFilter:['data-speed']});
  media.addEventListener('change',changed);
  return ()=>{observer.disconnect();media.removeEventListener('change',changed);};
}
export const useStillBattle=()=>useSyncExternalStore(watchMotion,stillMotion,()=>true);

async function readGif(file:File){
  if(file.size>96*1024)throw Error('Choose a GIF up to 96 KB.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(!/^GIF8[79]a$/.test(String.fromCharCode(...bytes.slice(0,6))))throw Error('Choose a GIF image.');
  if(bytes[6]+256*bytes[7]>256 || bytes[8]+256*bytes[9]>256)throw Error('Use a GIF up to 256 × 256 pixels.');
  const src=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result));
    reader.onerror=()=>reject(Error('Cannot read this file.'));
    reader.readAsDataURL(new Blob([bytes],{type:'image/gif'}));
  });
  const img=new Image();
  img.src=src;
  await img.decode();
  return src;
}

export function BattlePortrait({c}:{c:Char}){
  const save=(url:string)=>update(d=>{
    const x=d.chars.find(v=>v.id===c.id);
    if(!x || !canEdit(x) || x.species!==c.species)return;
    if(url)x.battleGif=url;
    else delete x.battleGif;
  });
  return <details className="battle-upload">
    <summary>Battle GIF · {c.battleGif?'Custom':'Automatic'}</summary>
    <p className="small">Battles automatically use the matching animation when available. Override it with your own GIF up to 256 × 256 pixels and 96 KB. The party sees it during battle. Instant speed and reduced motion keep the usual portrait.</p>
    <div className="row">
      <label className="btn sm filebtn">{c.battleGif?'Replace GIF':'Add battle GIF'}
        <input type="file" accept="image/gif" onChange={e=>{
          const file=e.target.files?.[0];
          e.target.value='';
          if(file)readGif(file).then(save,err=>toast(err.message,'bad'));
        }}/>
      </label>
      {c.battleGif && <button type="button" className="btn sm" onClick={()=>save('')}>Remove GIF</button>}
    </div>
  </details>;
}
