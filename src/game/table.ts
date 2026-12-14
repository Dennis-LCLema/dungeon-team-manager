import { useSyncExternalStore } from 'react';
import type { firebaseDb } from './firebase';
import { setUi } from './store';

type Link = Awaited<ReturnType<typeof firebaseDb>>;
export let table: Link | undefined;
export function connectTable(db: Link) { table=db; setUi({}); }
export type Seat = { name: string; at: number; ready: boolean; signal?: string; battle?: string; round?: number };
let seats: Record<string, Seat> = {};
const listeners = new Set<()=>void>();
const subscribe = (cb: ()=>void) => { listeners.add(cb); return ()=>{listeners.delete(cb);}; };
export const useSeats = () => useSyncExternalStore(subscribe,()=>seats);
const emit = () => listeners.forEach(cb=>cb());
let send: ((change:Partial<Seat>)=>void) | undefined;
export const signal = (change:Partial<Seat>)=>send?.(change);

// Independent of the revision-controlled turn. A ping can never displace an attack.
export function joinTable(db: Link, name: string, names: string[]) {
  const doc = (n:string)=>db.doc('config/seat-'+encodeURIComponent(n.toLowerCase()));
  const stops = names.map(n=>doc(n).onSnapshot(s=>{
    if (s.exists) { seats={...seats,[n]:s.data()}; emit(); }
  },()=>{}));
  let seat:Seat = {name,at:0,ready:false};
  const beat = (patch:Partial<Seat>={})=>{
    seat={...seat,...patch,at:Date.now()};
    if(navigator.onLine) void doc(name).set(seat).catch(()=>{});
  };
  send=beat;
  const resume=()=>{ if(!document.hidden) beat(); };
  const timer=setInterval(()=>{seats={...seats};emit();resume();},45000);
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  beat();
  return ()=>{
    clearInterval(timer); stops.forEach(stop=>stop());
    document.removeEventListener('visibilitychange',resume);
    window.removeEventListener('online',resume);
    send=undefined; seats={}; emit();
  };
}
export const seatStatus = (s?:Seat, now=Date.now())=>!s || now-s.at>125000 ? 'Offline' : now-s.at>70000 ? 'Reconnecting' : 'Online';
