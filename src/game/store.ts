/* The game store. Shared state (synced between players) changes only through update(), which runs the
   recipe on an immer draft. Rules code reads the state with G(): inside update() that is the draft,
   otherwise the latest snapshot. Per-device UI state lives in a separate small store. */
import { recordBattle } from './replay';
import { applyPatches, enablePatches, produce, produceWithPatches, type Patch } from 'immer';
import { useSyncExternalStore } from 'react';
import { lsGet, lsSet, stable, uid } from '../lib/util';

enablePatches();
import type { AttackResult, Char, GameEvent, LogEntry, Shared, User } from './types';

export const LS_KEY = 'pmd-team-v3';
const ME_KEY = 'pmd-me';

const DEFAULT_USERS: User[] = [
  { name: 'Dennis', role: 'dm' }, { name: 'Christian', role: 'player' }, { name: 'Luis', role: 'player' },
  { name: 'Juan', role: 'player' }, { name: 'Alfred', role: 'player' },
];
export const blankShared = (): Shared => ({
  chars: [],
  game: { battle: null, bsetup: { pcs: [], enemies: [] } },
  dungeon: { state: 'idle', name: '' },
  loot: { lines: [] },
  rules: { difficulty: 'normal' },
  world: { layer: 0, at: '0:waystone', unlocked: [0], deepest: 0, votes: {}, shop: {}, area: {}, rifts: {}, announce: null, met: {}, bond: {}, quests: [] },
  storage: { items: [], poke: 0 },
  log: { entries: [] },
  users: { list: DEFAULT_USERS.map(u => ({ ...u })) },
});
const SHARED_KEYS = ['game', 'dungeon', 'loot', 'rules', 'world', 'storage', 'log', 'users'] as const;

/** Fill in missing pieces so old or partial saves still work. Mutates s. */
export function normalize(s: Shared) {
  const b = blankShared(), any = s as any;
  SHARED_KEYS.forEach(k => { any[k] = Object.assign({}, b[k], any[k] || {}); });
  s.game.bsetup = Object.assign({ pcs: [], enemies: [] }, s.game.bsetup || {});
  const old = any.game.dungeon;
  if (old) {
    if (old.state && old.state !== 'idle' && s.dungeon.state === 'idle') s.dungeon = old;
    delete any.game.dungeon;
  }
  if (!Array.isArray(s.users.list) || !s.users.list.length) s.users.list = b.users.list;
  if (!Array.isArray(s.storage.items)) s.storage.items = [];
  if (!Array.isArray(s.log.entries)) s.log.entries = [];
  if (!Array.isArray(s.loot.lines)) s.loot.lines = [];
  (['votes', 'shop', 'area', 'rifts', 'met', 'bond'] as const).forEach(k => { if (!s.world[k] || typeof s.world[k] !== 'object') (s.world as any)[k] = {}; });
  if (!Array.isArray(s.world.quests)) s.world.quests = [];
  if (!Array.isArray(s.world.unlocked) || !s.world.unlocked.length) s.world.unlocked = [0];
  if (!Array.isArray(s.chars)) s.chars = [];
}

/* ---------- Shared state ---------- */
const saved = lsGet<Partial<Shared> & { tab?: string; activeId?: string | null }>(LS_KEY, {});
const savedShared: Partial<Shared> & { tab?: unknown; activeId?: unknown } = { ...saved };
delete savedShared.tab;
delete savedShared.activeId;
let current: Shared = produce(Object.assign(blankShared(), savedShared), normalize);
let draft: Shared | null = null;
const listeners = new Set<() => void>();
let onLocalChange: (() => void) | null = null;

export const G = (): Shared => draft ?? current;
const emit = () => listeners.forEach(l => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useGame = () => useSyncExternalStore(subscribe, () => current);

let warnedLocal = false;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** Many quick changes in a row (a busy battle) are saved to this device together; the shared copy is unaffected. */
function saveSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = undefined; persist(); }, 500);
}
const saveNow = () => { if (saveTimer) { clearTimeout(saveTimer); saveTimer = undefined; persist(); } };
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
}
function persist() {
  if (!lsSet(LS_KEY, { ...current, tab: uiState.tab, activeId: uiState.activeId }) && !warnedLocal && !remote.live) {
    warnedLocal = true;
    toast('This browser blocked saving. Export your team from the Admin tab to keep it.', 'bad');
  }
}

// Only resolved rule actions may change player resources. A generic sheet edit cannot.
function protectedChange(before: Shared, after: Shared, effect: boolean) {
  if (before.chars === after.chars) return false;
  return before.chars.some(c => {
    const x = after.chars.find(y => y.id === c.id);
    if (!x) return true;
    if (x === c) return false;
    if (effect) return false;
    if ((x.status ?? null) !== (c.status ?? null)) return true;
    if (x.hpCur !== c.hpCur && !((!c.scores && x.scores) && x.hpCur < c.hpCur)) return true;
    if (x.level !== c.level || x.heart !== c.heart || x.player !== c.player) return true;
    if (c.scores && stable(x.scores) !== stable(c.scores)) return true;
    if (stable(x.base) !== stable(c.base) || stable(x.bonus) !== stable(c.bonus)) return true;
    if (c.assists.some((a, i) => a.used && !x.assists[i]?.used)) return true;
    return c.moves.some(m => (x.moves.find(v => v.name === m.name)?.ppCur ?? 0) > m.ppCur);
  });
}

/** Change shared state. Nested calls run inside the outer draft. */
export function update(recipe: (s: Shared) => void) { commit(recipe, false); }
export function applyGameplay(recipe: (s: Shared) => void) { commit(recipe, true); }

// The Worker runs each request synchronously in isolation. Never keep a draft across an await.
export function simulate(s: Shared, name: string, resolve: () => void) {
  if (draft) throw new Error('Nested simulation');
  const previous = uiState;
  draft = s;
  uiState = { ...previous, meName: name };
  try { resolve(); } finally { draft = null; uiState = previous; }
}

export const deskKey=()=> 'guild-desk:'+lsGet('pmd-game-code','local')+':'+uiState.meName;
type Checkpoint={at:number; label:string; state:Omit<Shared,'users'>};
export const checkpoint=()=>lsGet<Checkpoint|null>(deskKey()+':checkpoint',null);
export function snapshot(label:string){
  if(!isDM()) return;
  const {chars,game,dungeon,world,storage,loot,log,rules}=current;
  if(!lsSet(deskKey()+':checkpoint',{at:Date.now(),label,state:{chars,game,dungeon,world,storage,loot,log,rules}}))
    toast('Checkpoint could not be saved on this device.','bad');
  setUi({});
}
export function restoreCheckpoint(){
  const saved=checkpoint();
  if(!isDM()||!saved)return;
  update(d=>{Object.assign(d,saved.state,{users:d.users});});
}
function commit(recipe: (s: Shared) => void, effect: boolean) {
  if (draft) { recipe(draft); return; }
  const [next, , undoPatches] = produceWithPatches(current, d => {
    draft = d;
    try {
      recipe(d);
      const b=d.game.battle;
      if(b?.result==='win' && current.game.battle?.id===b.id && !current.game.battle.result && b.enemies.some(e=>e.rival)){
        d.world.rematches=(d.world.rematches||0)+1;
        (d.world.history ||= []).unshift({at:Date.now(),text:'Team Razorwind returned to training after defeat '+d.world.rematches+'.'});
      }
      recordBattle(current.game.battle, d.game, d.chars);
    } finally { draft = null; }
  });
  if (next === current) return;
  if(current.game.battle?.paused && !isDM() && (next.game.battle!==current.game.battle || next.chars!==current.chars)){
    toast('Battle paused by the DM.','bad');return;
  }
  if(isDM() && next.game.battle && next.game.battle.id!==current.game.battle?.id) snapshot('Before battle');
  else if(isDM() && next.dungeon.state==='in' && current.dungeon.floor!==next.dungeon.floor) snapshot('Before floor '+next.dungeon.floor);
  if (me()?.role === 'player' && protectedChange(current, next, effect)) {
    toast('Only the DM can make manual adjustments.', 'bad');
    return;
  }
  undoStack.push(undoPatches);
  if (undoStack.length > 20) undoStack.shift();
  current = next;
  saveSoon();
  onLocalChange?.();
  emit();
}

/* ---------- Undo (the DM's own recent changes) ---------- */
const undoStack: Patch[][] = [];
export const canUndo = () => undoStack.length > 0;
/** Reverse this device's last change. Cleared whenever someone else changes the game, so it never undoes their move. */
export function undo() {
  if (!isDM()) return;
  const back = undoStack.pop();
  if (!back) return;
  try { current = applyPatches(current, back); } catch { undoStack.length = 0; toast("That change can't be undone anymore.", 'bad'); return; }
  persist();
  onLocalChange?.();
  emit();
  setUi({});
}

/** Replace shared state with data that came from the shared database (no write-back of its own). */
/** Items that arrived from another device: in a bag owned by `mine`, or in team storage. Pure, so it can be tested. */
export function itemGains(prev: Shared, next: Shared, mine: (c: Char) => boolean): string[] {
  const count = (items: { name: string; qty: number }[] = []) => items.reduce<Record<string, number>>((m, i) => { m[i.name] = (m[i.name] || 0) + i.qty; return m; }, {});
  const diff = (a: Record<string, number>, b: Record<string, number>) => Object.entries(b).filter(([n, q]) => q > (a[n] || 0)).map(([n, q]) => `${n}${q - (a[n] || 0) > 1 ? ' ×' + (q - (a[n] || 0)) : ''}`);
  const out: string[] = [];
  next.chars.forEach(c => {
    const old = prev.chars.find(x => x.id === c.id);
    if (!old || !mine(c)) return; // a brand-new Pokémon (or first load) is not a gift
    const got = diff(count(old.items), count(c.items));
    if (got.length) out.push(`🎁 ${c.nickname || c.species.replace(/^./, x => x.toUpperCase())} got ${got.join(', ')}!`);
  });
  if (prev.chars.length || prev.storage.items.length) {
    const got = diff(count(prev.storage.items), count(next.storage.items));
    if (got.length) out.push(`📦 Team storage got ${got.join(', ')}.`);
  }
  return out;
}

export function replaceFromRemote(next: Shared) {
  const gifts = uiState.meName ? itemGains(current, next, c => owns(c)) : [];
  if (undoStack.length && stable(next) !== stable(current)) undoStack.length = 0; // someone else changed something
  // A full-screen card, not a small toast: a gift should be hard to miss.
  if (gifts.length) {
    setUi({ events: [...uiState.events, ...gifts.map(m => ({ id: uid(), t: Date.now(), kind: 'item' as const, char: '', name: m.replace(/^\S+ /, '') }))] });
    try { navigator.vibrate?.([80, 40, 80, 40, 160]); } catch { /* not supported */ }
  }
  current = produce(next, normalize);
  saveSoon();
  onLocalChange?.();
  emit();
}
export const setLocalChangeHandler = (fn: () => void) => { onLocalChange = fn; };

/** Log line for the shared adventure log. Call inside update(). */
const LOG_ITEM = /bought|sold \d|\bgave \d* ?(?!\d* ?XP).+ to |went into (team storage|the team bank)|Loot found|dropped nothing|stored 1|from storage|in the bag|is now holding|equipped|took off its|team bank|Reviver Seed/;
const LOG_BATTLE = /battle|fainted|^XP:|purified|Mega Evolved|\bspar\b|Summon Trap|sneaked past|defeated the boss|Creative moment|to hit|Save DC/i;
/** Which of the three logs an entry belongs in: the adventure (story), battles, or items. */
export const logKind = (e: Pick<LogEntry, 'text' | 'kind'>): NonNullable<LogEntry['kind']> =>
  e.kind || (LOG_ITEM.test(e.text) ? 'item' : LOG_BATTLE.test(e.text) ? 'battle' : 'story');
export const LOG_KEEP = 80;
/** Keep the newest LOG_KEEP entries of each kind, so a long battle can't push the story out. `entries` are newest first. */
export function trimLog(entries: LogEntry[]) {
  const n: Record<string, number> = {};
  return entries.filter(e => { const k = logKind(e); n[k] = (n[k] || 0) + 1; return n[k] <= LOG_KEEP; });
}
export function addLog(text: string, kind?: LogEntry['kind']) {
  const s = G();
  s.log.entries.unshift({ id: uid(), t: Date.now(), who: me()?.name || '', text, ...(kind ? { kind } : {}) });
  if (s.log.entries.length > LOG_KEEP) s.log.entries = trimLog(s.log.entries);
}

/** Tell every device about a level-up, an evolution or a Mega Evolution. Call inside update(). */
export function announce(e: Omit<GameEvent, 'id' | 't'>) {
  const g = G().game;
  (g.events ||= []).push({ ...e, id: uid(), t: Date.now() });
  if (g.events.length > 12) g.events.splice(0, g.events.length - 12);
}

/* ---------- Per-device UI state ---------- */
export interface Toast { id: string; msg: string; kind?: 'bad' }
export type Modal =
  | { kind: 'ask'; msg: string; ok: string; resolve: (v: boolean) => void }
  | { kind: 'text'; name: string; text: string };
export interface UiState {
  sheetPage?: 'Overview' | 'Stats' | 'Moves' | 'Bag' | 'Profile';
  tab: string; activeId: string | null; meName: string | null; busy: string; events: GameEvent[];
  /** The fighter this device has picked as its target in battle. */
  target: string;
  toasts: Toast[]; modal: Modal | null; seenAnn: string | null; seenHit: string | null; popup: AttackResult | null;
}
let uiState: UiState = {
  tab: saved.tab || 'party', activeId: saved.activeId || null, meName: lsGet<string | null>(ME_KEY, null), busy: '', events: [], target: '',
  toasts: [], modal: null, seenAnn: lsGet<string | null>('pmd-ann', null), seenHit: null, popup: null,
};
const uiListeners = new Set<() => void>();
const uiSubscribe = (l: () => void) => { uiListeners.add(l); return () => { uiListeners.delete(l); }; };
export const getUi = () => uiState;
export function setUi(patch: Partial<UiState>) {
  uiState = { ...uiState, ...('tab' in patch || 'activeId' in patch ? { sheetPage: undefined } : {}), ...patch };
  if ('meName' in patch) lsSet(ME_KEY, patch.meName ?? null);
  if ('seenAnn' in patch) lsSet('pmd-ann', patch.seenAnn ?? null);
  if ('tab' in patch || 'activeId' in patch) persist();
  uiListeners.forEach(l => l());
}
export const useUi = () => useSyncExternalStore(uiSubscribe, () => uiState);

export function toast(msg: string, kind?: 'bad') {
  const t = { id: uid(), msg, kind };
  setUi({ toasts: [...uiState.toasts, t] });
  setTimeout(() => setUi({ toasts: uiState.toasts.filter(x => x.id !== t.id) }), 4200);
}
export function ask(msg: string, ok = 'Yes'): Promise<boolean> {
  return new Promise(resolve => setUi({ modal: { kind: 'ask', msg, ok, resolve } }));
}

/* ---------- Sync status (set by sync.ts) ---------- */
export const remote = { live:false, readOnly:false, reconnecting:false, turn:'idle' as 'idle'|'sending'|'retrying' };
export function setRemote(p: Partial<typeof remote>) { Object.assign(remote, p); setUi({}); }

/* ---------- Who is using the app ----------
   shortcut: roles and passwords are checked on each device, and the shared database trusts every member of a game,
   so a player who edits browser storage could act as DM. Fine for a group of friends; switch to real sign-in
   (Firebase Auth with per-role database rules) if the game is ever opened to strangers. */
export const me = (): User | null => {
  const n = uiState.meName;
  return G().users.list.find(u => !!n && u.name.toLowerCase() === String(n).toLowerCase()) || null;
};
export const isDM = () => me()?.role === 'dm';
export const owns = (c: Char | null | undefined) => !!me() && !!c && String(c.player || '').toLowerCase() === me()!.name.toLowerCase();
export const canEdit = (c: Char | null | undefined) => isDM() || owns(c);
export const players = () => G().users.list.filter(u => u.role !== 'dm');
export const activeChar = () => G().chars.find(c => c.id === uiState.activeId) || null;
export const charById = (id: string | undefined | null) => G().chars.find(c => c.id === id) || null;

export async function hashPw(name: string, pw: string) {
  const txt = 'pmd|' + name.toLowerCase() + '|' + pw;
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    let h = 2166136261;
    for (const ch of txt) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return 'f' + (h >>> 0).toString(16);
  }
}
export async function checkPw(u: User, pw: string) {
  return u.hash ? (await hashPw(u.name, pw)) === u.hash : pw === u.name.toLowerCase();
}

/* ---------- Files ---------- */
declare global {
  interface Window { claude?: { use: (cap: string) => Promise<any> } }
}
export const inClaude = () => !!window.claude?.use;

export async function exportFile(name: string, obj: unknown) {
  const text = JSON.stringify(obj, null, 2);
  if (inClaude()) {
    let dl: any;
    try { dl = await window.claude!.use('downloads'); } catch { dl = null; }
    if (dl) {
      try { await dl.save({ filename: name, data: text }); return; } catch (e: any) { if (e?.code === 'declined') return; }
    }
    setUi({ modal: { kind: 'text', name, text } });
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Automatic backups (on the DM's device) ---------- */
export interface AutoBackup { day: string; t: number; state: Shared }
const BACKUP_KEY = 'pmd-backups';
export const autoBackups = (): AutoBackup[] => lsGet<AutoBackup[]>(BACKUP_KEY, []);
/** Keep one copy per day for the last 3 days. If the browser runs out of room, the oldest copies go first. */
export function saveBackup(state: Shared, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  const list = [{ day, t: now, state }, ...autoBackups().filter(b => b.day !== day)].slice(0, 3);
  while (list.length && !lsSet(BACKUP_KEY, list)) list.pop();
}
