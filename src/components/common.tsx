import { useState, type ReactNode } from 'react';
import { DEMEANORS, LIGHT_TYPES, RAR, TCOL } from '../game/data';
import { MAX_LEVEL, levelCap, megaOf, nameOf, natureText, typesOf, xpNeed } from '../game/rules';
import { addLog, isDM, toast, update } from '../game/store';
import type { Char, Fighter } from '../game/types';
import { battleSprite, spriteUrl } from '../game/pokeapi';
import { Gear, fitGear } from './Gear';
import { Sprite, hasSprite } from './sprites';

/** Run a click handler and show any error as a toast instead of crashing. */
export function run(fn: () => unknown) {
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'bad');
  try {
    const r = fn();
    if (r instanceof Promise) r.catch(fail);
  } catch (e) { fail(e); }
}

export const TypeChip = ({ t }: { t: string }) => (
  <span className="chip" style={{ background: TCOL[t] || '#888', color: LIGHT_TYPES.includes(t) ? '#1b1b1b' : '#fff' }}>{t}</span>
);
export const Types = ({ x }: { x: Fighter }) => <>{typesOf(x).map(t => <TypeChip key={t} t={t} />)}</>;
export const RarChip = ({ r }: { r?: string }) => (r ? <span className={`rar r-${r}`}>{RAR[r]}</span> : null);

export function Avatar({ c, size = 48, facing }: { c: Fighter; size?: number; facing?: "front"|"back" }) {
  const t = typesOf(c), a = TCOL[t[0]] || '#888', b = TCOL[t[1] || t[0]] || a;
  const sh = c.shiny ? <span className="shiny-dot" title="Shiny" aria-label="Shiny">✨</span> : null;
  const [broken, setBroken] = useState('');
  // A Mega Evolved Pokémon shows its Mega form's sprite, when the app has one.
  const form = c.kind==='enemy' && c.wildForm ? c.wildForm : megaOf(c)?.[0];
  const mega = form ? spriteUrl(form, c.shiny) : null, own = mega ? '' : c.img;
  const [failedMotion,setFailedMotion] = useState('');
  const custom = facing && c.kind!=='enemy' && c.megaOn==null ? c.battleGif : '';
  const motion = facing && (custom?.startsWith('data:image/gif;base64,') && custom.length<=131094
    ? custom : battleSprite(form || c.species, !!c.shiny, facing==='back'));
  const playing = motion && motion!==failedMotion ? motion : null;
  const api = own ? null : mega || spriteUrl(c.species, c.shiny), px = api && broken !== api ? api : null;
  const dressed = size >= 40 && !!(c.outfit?.armor || c.weapon || c.armor || c.held);
  if (playing || own || px || hasSprite(c.species)) {
    return (
      <div className="avatar-w">{sh}
        <div className={`avatar pic ${c.megaOn != null ? 'is-mega' : ''}`} style={{ width: size, height: size, background: `linear-gradient(135deg,${a}40,${b}40)`, '--t1': a, '--t2': b } as React.CSSProperties}>
          {playing ? <img key={playing} className="battle-motion" alt="" decoding="async"
            onLoad={dressed && playing!==custom ? ev=>fitGear(ev.currentTarget) : undefined}
            onError={()=>setFailedMotion(playing)} src={playing} />
            : own ? <img decoding="async" loading="lazy" src={own} alt="" />
            : px ? <img key={dressed ? 'gear' : 'plain'} onLoad={dressed ? ev=>fitGear(ev.currentTarget) : undefined} decoding="async" className="px" src={px} alt="" onError={() => setBroken(px)} />
            : <Sprite species={c.species} size={Math.round(size * 0.86)} />}
          {dressed && <Gear c={c}/>}
        </div>
      </div>
    );
  }
  return (
    <div className="avatar-w">{sh}
      <div className={`avatar ${c.shiny ? 'is-shiny' : ''} ${c.megaOn != null ? 'is-mega' : ''}`}
        style={{ width: size, height: size, fontSize: Math.round(size * 0.42), background: `linear-gradient(135deg,${a},${b})`, '--t1': a, '--t2': b } as React.CSSProperties}>
        {(nameOf(c)[0] || '?').toUpperCase()}
      </div>
    </div>
  );
}

export function HpBar({ cur, max }: { cur: number; max: number }) {
  const pct = Math.max(0, Math.min(100, (cur / max) * 100));
  return (
    <div className={`bar ${pct <= 25 ? 'low' : pct <= 50 ? 'mid' : ''}`} role="progressbar" aria-label="HP" aria-valuemin={0} aria-valuemax={max} aria-valuenow={cur}>
      <i style={{ width: pct + '%' }} />
    </div>
  );
}

export function XpBlock({ c }: { c: Char }) {
  const need = xpNeed(c.level), xp = Math.min(c.xp || 0, need), max = c.level >= MAX_LEVEL, cap = levelCap(), capped = !max && c.level >= cap;
  return (
    <div className="xpwrap">
      <div className="row between small"><b>XP</b><span className="mono">{max ? 'Max level' : `${xp} / ${need}`}</span></div>
      <div className={`bar xp ${capped ? 'capped' : ''}`} role="progressbar" aria-label="Experience" aria-valuemin={0} aria-valuemax={need} aria-valuenow={xp}>
        <i style={{ width: (max ? 100 : Math.round((xp / need) * 100)) + '%' }} />
      </div>
      <div className="small muted">
        {max ? '' : capped ? `Level cap ${cap} reached. Beat the next Gatekeeper for a Blessing that raises it.` : `${need - xp} XP to level ${c.level + 1} · Level cap ${cap}`}
        {c.blessings ? ` · ${c.blessings} Blessing${c.blessings > 1 ? 's' : ''}` : ''}
      </div>
    </div>
  );
}

export const Card = ({ className = '', children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLElement>) => (
  <section className={`card ${className}`} {...rest}>{children}</section>
);

export function Callout({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <section className="card callout row between">{children}{action}</section>;
}

/** The "stay in character" card: demeanor, nature and Inspiration. Shown wherever the team meets someone. The DM hands out Inspiration here. */
export function InCharacter({ c }: { c: Char }) {
  const p = c.persona, d = p?.ok ? DEMEANORS[p.demeanor] : null;
  if (!p || !d) return null;
  const give = () => update(s => {
    const x = s.chars.find(y => y.id === c.id);
    if (!x || !isDM()) return;
    x.inspired = true;
    addLog(`${nameOf(x)} stayed in character and earned Inspiration.`);
  });
  return (
    <div className="banner">
      <div><b>🎭 {nameOf(c)} is {d.n} {d.g}</b> <span className="small muted">{natureText(p.nature)}</span></div>
      <div className="small" style={{ marginTop: 2 }}>{d.rule}</div>
      {c.inspired ? <div className="small" style={{ marginTop: 4 }}><b>⭐ Inspired:</b> advantage on the next attack.</div>
        : isDM() ? <button className="btn sm" style={{ marginTop: 6 }} onClick={give}>⭐ Stayed in character</button> : null}
    </div>
  );
}
