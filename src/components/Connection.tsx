import { useEffect, useState } from 'react';
import { preview } from '../game/environment';

export function Connection() {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [waiting, setWaiting] = useState<ServiceWorker>();
  useEffect(()=>{
    const sync = () => setOffline(!navigator.onLine);
    window.addEventListener('online',sync);
    window.addEventListener('offline',sync);
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then(reg=>{
        if(reg.waiting) setWaiting(reg.waiting);
        reg.onupdatefound=()=>{
          const worker=reg.installing;
          if(worker) worker.onstatechange=()=>{
            if(worker.state==='installed' && navigator.serviceWorker.controller) setWaiting(worker);
          };
        };
        const refresh=()=>{if(!document.hidden && navigator.onLine) void reg.update().catch(()=>{});};
        document.addEventListener('visibilitychange',refresh);
      }).catch(()=>{ /* Cache disabled in private browsing. */ });
    }
    return ()=>{window.removeEventListener('online',sync);window.removeEventListener('offline',sync);};
  },[]);
  if(!preview && !offline && !waiting) return null;
  return <div className="card small row between" role="status">
    {preview && <b>Preview · Use your test game code only</b>}
    {offline && <b>Offline · Shared turns require a connection.</b>}
    {waiting && !offline && <button className="btn sm" onClick={()=>{
      navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});
      waiting.postMessage('apply');
    }}>Update available · Reload</button>}
  </div>;
}
