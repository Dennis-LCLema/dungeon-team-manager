import {useLayoutEffect,useRef} from 'react';
import {isDM,setUi,update} from '../game/store';
import {openInitiative} from '../game/battle';
import {threat} from '../game/entrance';
import type {Battle} from '../game/types';
import {Avatar, Types} from './common';
import {landscape} from './landscape';
import {useStillBattle} from './BattlePortrait';
import './bossIntro.css';

const themes={
  gate:['Gatekeeper','The passage seals behind you. A voice echoes through the stone. “Show me you are ready to descend.”','#ffd17c'],
  guardian:['Named guardian','The smaller creatures fall silent. The guardian steps between you and its territory.','#90f7b9'],
  titan:['Colossus raid','Dust falls from the vault. Each footstep sends a tremor through the floor.','#ff89bb'],
  rift:['Rift Lord','The rift folds shut. The last way out lies beyond its keeper.','#ff766d'],
  boss:['Dungeon boss','Two eyes open in the dark. The last chamber has a guardian.','#ffb473'],
  alpha:['Alpha','The pack parts for its leader.','#ffc669'],
  mega:['Wild Mega','A surge of energy splits the air.','#a6adff']
};

export default function BossIntro({b}:{b:Battle}){
  const ref=useRef<HTMLDialogElement>(null),still=useStillBattle();
  const foe=b.enemies.find(e=>e.id===b.entrance);
  const kind=foe && threat(foe) || 'boss';
  const [label,line,color]=themes[kind];
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const short=kind==='alpha'||kind==='mega';
  const name=foe?.name.replace(/^(Colossus · |Alpha |Wild )/,'').replace(/ \((Gatekeeper|Rift Lord|Boss)\)$/,'');
  return <dialog ref={ref} className={'arrival '+kind+(short?' brief':'')+(still?' still':'')}
    aria-labelledby="arrival-name" aria-describedby="arrival-line" onCancel={e=>e.preventDefault()}
    style={{'--aura':color} as React.CSSProperties}>
    <div className="arrival-art" style={{backgroundImage:landscape(b.scene??0,b.bg)}}>
      <div className="arrival-seal" aria-hidden="true"/>
      {foe && <Avatar c={foe} size={short?108:148} facing={still?undefined:'front'}/>}
    </div>
    <div className="arrival-copy">
      <small>◆ &nbsp; {label} &nbsp; ◆</small>
      <h1 id="arrival-name">{name || 'A challenger approaches'}</h1>
      {foe && <div className="arrival-level"><b>Level {foe.level}</b> <Types x={foe}/></div>}
      <p id="arrival-line">{line}</p>
      {isDM()? <button className="btn" onClick={()=>{
        update(()=>openInitiative(b.id));
        setUi({tab:'battle'});
      }}>Open initiative</button>:<div role="status">Waiting for the DM to open initiative…</div>}
    </div>
  </dialog>;
}
