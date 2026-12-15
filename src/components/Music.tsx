import { useEffect, useRef, useState } from 'react';
import {playScore} from '../lib/score';
import { battleScore,musicFor } from '../game/music';
import { useGame } from '../game/store';
import { lsGet, lsSet } from '../lib/util';
import { setSfx, sfxOn } from '../lib/sfx';

/** One ⚙ menu for this device's settings: sound effects, music and volume, plus whatever the header passes in (tips, theme).
    Music plays only once someone is signed in. Browsers block sound until the first tap, so playback starts then. */
export function SettingsMenu({ music, children }: { music: boolean; children?: React.ReactNode }) {
  const state=useGame(), scene=battleScore(state), key=musicFor(state).join('|');
  const score=useRef<ReturnType<typeof playScore>|null>(null);
  const [pref, setPref] = useState(() => lsGet('pmd-music', { on: true, vol: 0.4 }));
  const audio = useRef<HTMLAudioElement | null>(null);
  const [fx, setFx] = useState(sfxOn);

  useEffect(() => { lsSet('pmd-music', pref);score.current?.volume(pref.vol); if (audio.current) audio.current.volume = pref.vol; }, [pref]);

  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  // Close when the player taps anywhere else.
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', off);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', off); window.removeEventListener('keydown', esc); };
  }, [open]);

  useEffect(() => {
    if (!pref.on || !music) { audio.current?.pause(); return; }
    if(scene){
      audio.current?.pause();
      if(scene==='pause')return;
      const playing=playScore(scene,pref.vol);
      score.current=playing;
      return ()=>{playing.stop();score.current=null;};
    }
    const a = audio.current ||= new Audio();
    a.loop = true;
    a.volume = pref.vol;
    const names = key.split('|');
    let i = 0, gone = false;
    const tryNext = () => {
      if (gone) return;
      if (i >= names.length) return; // no file for this scene: stay silent
      a.src = `music/${names[i++]}.mp3`;
      a.play().catch(() => { /* blocked until the first tap; the listener below retries */ });
    };
    const resume = () => { if (a.paused && a.src) a.play().catch(() => {}); };
    a.addEventListener('error', tryNext);
    window.addEventListener('pointerdown', resume);
    tryNext();
    return () => { gone = true; a.removeEventListener('error', tryNext); window.removeEventListener('pointerdown', resume); };
  }, [key, pref.on, music, scene]); // eslint-disable-line react-hooks/exhaustive-deps -- volume changes are applied above without restarting the track

  useEffect(() => () => audio.current?.pause(), []);

  return (
    <div className="settings" ref={box}>
      <button className="btn ghost iconbtn" aria-expanded={open} aria-label="Settings" title="Settings" onClick={() => setOpen(!open)}>⚙</button>
      {open ? (
        <div className="settings-menu card" role="menu">
          <label className="row setrow"><input type="checkbox" checked={fx} onChange={() => { setSfx(!fx); setFx(!fx); }} /> 🔔 Sound effects</label>
          {music ? <>
            <label className="row setrow"><input type="checkbox" checked={pref.on} onChange={() => setPref(p => ({ ...p, on: !p.on }))} /> 🎵 Music</label>
            {pref.on ? <label className="setrow small">Volume<input type="range" min={0} max={1} step={0.05} value={pref.vol} aria-label="Music volume" onChange={e => setPref(p => ({ ...p, vol: +e.target.value }))} /></label> : null}
          </> : null}
          {children}
        </div>
      ) : null}
    </div>
  );
}
