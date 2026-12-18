// Local only. The client never contacts real Firebase or the live Worker.
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {chromium} from 'playwright'
const server=await createServer({server:{host:'127.0.0.1',port:5286,hmr:false}})
await server.listen()
let browser
try{
browser=await chromium.launch({headless:true})
const {default:worker}=await server.ssrLoadModule('/worker/ai-relay.js')
const pages=[],docs={},errors=[]
let queue=Promise.resolve()
function save(writes,guard){
  if(guard && (docs[guard.path]?.rev||0)!==guard.rev)return docs[guard.path]
  for(const {path,body} of writes){if(body)docs[path]=body;else delete docs[path]}
  const payload=structuredClone({docs,paths:writes.map(w=>w.path)})
  queue=queue.then(()=>Promise.all(pages.map(async(p,i)=>{
    await new Promise(r=>setTimeout(r,15+i*16))
    await p.evaluate(x=>window.receive(x),payload)
  })))
  return null
}
const names=['Dennis','Luis','Juan']
for(const [i,name] of names.entries()){
 const p=await browser.newPage({viewport:{width:[1180,375,414][i],height:890}})
 p.setDefaultTimeout(15000)
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort())
 await p.route('**/play',async route=>{
   const req=route.request()
   const response=await worker.fetch(new Request(req.url(),{method:req.method(),headers:{Origin:'http://localhost:5286'},body:req.postData()}),{GAME_CODE:'isolated-table'})
   const data=await response.text()
   if(name==='Juan' && req.method()==='POST' && JSON.parse(req.postData()).action.kind==='initiative')await new Promise(r=>setTimeout(r,280))
   if(!response.ok)errors.push(data)
   await route.fulfill({status:response.status,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'},body:data})
 })
 await p.exposeFunction('sendWrites',save)
 await p.goto(server.resolvedUrls.local[0])
 await p.locator('.who').waitFor()
 await p.evaluate(async({name,docs})=>{
  const {G,update,setUi,blankShared}=await import('/src/game/store.ts')
  const {startSync}=await import('/src/game/sync.ts')
  const {createChar,addItemTo,toTableMove}=await import('/src/game/rules.ts')
  const {buildEnemy,startBattle}=await import('/src/game/battle.ts')
  const {getMove}=await import('/src/game/dex.ts')
  const {ITEM_BY_ID}=await import('/src/game/data.ts')
  localStorage.setItem('pmd-game-code',JSON.stringify('isolated-table'))
  if(name==='Dennis'){
    const base=blankShared()
    const chars=['Luis','Juan'].map((player,i)=>{
     const c=createChar('Riolu',['River','Scout'][i],player,5)
     c.scores={atk:18,spa:18,def:14,spd:14,spe:i?10:18,heart:12}
     c.persona={nature:'',demeanor:''}
     c.shiny=i===1
     c.hpCur=14
     c.moves=['recover','swift'].map(n=>toTableMove(getMove(n)))
     c.equipped=['recover','swift']
     addItemTo(c.items,ITEM_BY_ID.sitrus,1)
     return c
    })
    window.seed=Object.fromEntries([...chars.map(c=>['chars/'+c.id,c]), ...Object.entries({game:'game/current', dungeon:'game/dungeon',loot:'game/loot',world:'game/world',storage:'game/storage',log:'game/log',users:'config/users',rules:'config/rules'}).map(([k,path])=>[path,base[k]])])
    Object.assign(docs,window.seed)
    const {rollEncounter,empower}=await import('/src/game/explore.ts')
    window.begin=(boss=false)=>update(s=>{
      s.dungeon={state:'in',kind:'labyrinth',name:'Test descent',layer:1,to:2,floor:6}
      const enemy=buildEnemy('Zubat',1,false,'enemy')
      if(boss==='titan')empower(enemy,'titan',2)
      enemy.hpCur=enemy.hpMax=18
      enemy.moves=[{...toTableMove(getMove('swift')),dice:'1d4'}]
      startBattle(s.chars.map(c=>c.id),boss==='gate'?rollEncounter({...s.dungeon,floor:5,floors:5,gatekeeper:'Venusaur'},'boss'):[enemy],null,'normal')
    })
  }
  const sub={}
  const snap=(d,path)=>({exists:!!d[path],data:()=>d[path]})
  const notify=(d,key)=>sub[key]?.(key==='chars'?{docs:Object.keys(d).filter(k=>k.startsWith('chars/')).map(k=>snap(d,k))}:snap(d,key))
  const ref=path=>({set:body=>window.sendWrites([{path,body}]),delete:()=>window.sendWrites([{path,body:null}]),onSnapshot:cb=>{sub[path]=cb;notify(docs,path)}})
  window.receive=({docs,paths})=>{for(const path of new Set(paths.map(k=>k.startsWith('chars/')?'chars':k)))notify(docs,path)}
  startSync({collection:()=>({...ref('chars'),doc:id=>ref('chars/'+id)}),doc:ref,commit:window.sendWrites})
  setUi({meName:name,tab:name==='Dennis'?'battle':'play'})
  window.state=()=>({q:G().game.challenge,b:G().game.battle,c:G().chars,r:G().game.replays,l:G().loot})
  window.seen=[]
  const observer=new MutationObserver(()=>{const cv=document.querySelector('.combat-fx');if(!cv||cv.dataset.tested)return
    cv.dataset.tested='y'
    const id=G().game.battle?.last?.id
    const check=()=>{if(!cv.isConnected)return;const ctx=cv.getContext('2d');if(ctx.getImageData(0,0,cv.width,cv.height).data.some(n=>n))window.seen.push(id);else requestAnimationFrame(check)}
    requestAnimationFrame(check)
  })
  observer.observe(document.body,{childList:true,subtree:true})
 },{name,docs})
 if(!i)Object.assign(docs,await p.evaluate(()=>window.seed))
 pages.push(p)
}
const [dm,luis,juan]=pages
async function sync(tag){
 await queue
 const states=await Promise.all(pages.map(p=>p.evaluate(()=>window.state())))
 for(const [i,s] of states.entries()){
  assert.deepStrictEqual(s,states[0],tag+' diverged on '+names[i])
  if(await pages[i].evaluate(()=>document.documentElement.scrollWidth>innerWidth)){
 console.log('overflow',tag,i,await pages[i].evaluate(()=>[...document.querySelectorAll('*')].filter(el=>el.getBoundingClientRect().right>innerWidth).map(e=>e.className).slice(0,8)))
 throw Error('Horizontal overflow on '+names[i])}
 }
 const {b,c}=states[0]
 console.log(tag,b?.round,b?.turn,c.map(x=>[x.hpCur,x.items.length,x.moves.slice(0,2).map(m=>m.ppCur)]),b?.enemies[0].hpCur)
 return states[0]
}
async function advance(tag,act){
 const rev=docs['game/current'].rev||0
 await act()
 await dm.waitForFunction(old=>window.state().b?.log?.[0]!==old,previous,{timeout:1800}).catch(()=>{})
 for(let i=0;i<100&&(docs['game/current'].rev||0)===rev;i++)await new Promise(r=>setTimeout(r,50))
 assert.notEqual(docs['game/current'].rev||0,rev,tag+' did not commit '+errors)
 const result=await sync(tag)
 previous=result.b?.log?.[0]
 return result
}
let previous
const button=(p,name)=>p.getByRole('button',{name,exact:true}).first().click()
await dm.evaluate(async()=>{const {update}=await import('/src/game/store.ts'),{addItemTo}=await import('/src/game/rules.ts'),{ITEM_BY_ID}=await import('/src/game/data.ts');update(s=>{const hero=s.chars.find(c=>c.player==='Luis');for(const k of ['marianponcho','dawnwand','powerband'])addItemTo(hero.items,ITEM_BY_ID[k],1)})})
await luis.waitForFunction(()=>window.state().c.find(c=>c.player==='Luis').items.length===4)
await luis.evaluate(async()=>{const {setUi}=await import('/src/game/store.ts');setUi({activeId:window.state().c.find(c=>c.player==='Luis').id,tab:'sheet'})})
const bag=luis.locator('details.card').filter({has:luis.locator('summary').filter({hasText:/^Bag \(/})}).last()
const sections=luis.getByRole('navigation',{name:'Character sections'})
const section=name=>sections.getByRole('button',{name,exact:true}).click()
await sections.waitFor()
await luis.getByRole('button',{name:'Got it'}).first().click()
assert(await luis.locator('.sheet-summary').isVisible())
assert(!await bag.isVisible())
for(const label of ['Stats','Moves','Profile']){
 await section(label)
 assert(!await bag.isVisible())
 assert.equal(await luis.locator('input[aria-label="HP amount"]').count(),0)
 assert.equal(await luis.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
}
await luis.getByLabel('Adventurer title',{exact:false}).selectOption('Explorer')
await dm.waitForFunction(()=>window.state().c.some(c=>c.title==='Explorer'))
assert(await luis.locator('.quick-sections').isVisible())
await section('Bag')
assert(await bag.isVisible())
for(const name of ['Marian Poncho','Dawn Wand']){
 for(let i=0;i<4;i++){const ok=luis.getByRole('button',{name:/Got it|Awesome/}).first();if(await ok.isVisible())await ok.click()}
 const shelf=bag.locator('.item-shelf').first()
 await shelf.getByLabel('Sort by').selectOption('rare')
 await shelf.getByRole('searchbox').fill(name)
 assert.equal(await shelf.locator('.trade-row').count(),1)
 const comparison=luis.locator('.trade-row .compare-gear').first()
 await comparison.locator('summary').click()
 assert.match(await comparison.innerText(),/Replaces/)
 if(name==='Dawn Wand')assert.match(await comparison.innerText(),/Special hit/)
 const eq=luis.locator('.trade-row').filter({hasText:name}).getByText('Equip',{exact:true})
 await eq.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
 await eq.click()
 await shelf.getByText('Reset filters').click()
}
if(await luis.getByRole('button',{name:'Got it'}).isVisible())await luis.getByRole('button',{name:'Got it'}).click()
const hold=luis.locator('.trade-row').filter({hasText:'Power Band'}).getByText('Hold',{exact:true})
await hold.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
await hold.click()
await dm.waitForFunction(()=>window.state().c.some(c=>c.armor?.itemId==='marianponcho'&&c.weapon?.itemId==='dawnwand'))
assert(await luis.locator('.held .poncho').isVisible())
await luis.locator('.held .poncho').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))

await section('Profile')
await luis.locator('.avatar.pic:has(.worn-gear)').first().evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))

// Two alternating solid pixels exercise custom motion without external artwork.
const gif=Buffer.from('474946383961010001008000003858ff80dcff21f90400140000002c000000000100010000020244010021f90400140000002c00000000010001000002024c01003b','hex')
await luis.locator('.battle-upload input').setInputFiles({name:'test.gif',mimeType:'image/gif',buffer:gif})
await dm.waitForFunction(()=>window.state().c.some(c=>c.battleGif))
await luis.evaluate(async()=>{const {setUi}=await import('/src/game/store.ts');setUi({tab:'play'})})
await advance('intro',()=>dm.evaluate(()=>window.begin()))
assert.equal(await luis.getByText('DM rulings',{exact:true}).count(),0)
assert(await dm.getByText('DM rulings',{exact:true}).isVisible())
await dm.getByText('DM rulings',{exact:true}).click()
await dm.getByLabel('Shared explanation',{exact:true}).fill('Allow a free action')
await button(dm,'Review ruling')
await advance('ruling',()=>button(dm,'Confirm ruling'))
assert.match(await luis.locator('#battle-log').innerText(),/Allow a free action/)
await dm.getByText('DM rulings',{exact:true}).click()
await advance('pause',()=>button(dm,'Pause battle'))
assert.equal(await luis.getByRole('button',{name:'Auto-roll'}).count(),0)
assert.equal(await juan.getByRole('button',{name:'Resume battle'}).count(),0)
await advance('resume',()=>button(dm,'Resume battle'))
await advance('manual',()=>button(luis,"I'll roll my own"))
await advance('auto',()=>button(juan,'Auto-roll'))
assert(await dm.getByText('Begin battle',{exact:true}).isDisabled())
await advance('d20',async()=>{const input=dm.locator('input[aria-label*="River"]').first();await input.fill('20');await input.press('Enter')})
let state=await advance('start',()=>button(dm,'Begin battle'))
for(const pg of pages){
 const stage=pg.locator('.stage')
 assert.equal(await stage.locator('.weather.rain i').count(),18)
 assert.equal(await stage.getAttribute('data-scene'),'labyrinth-2')
 await stage.evaluate(async el=>{
  const image=new Image()
  image.src=getComputedStyle(el).backgroundImage.slice(5,-2)
  await image.decode()
 })
 const gear=pg.getByRole('button',{name:'Inspect River equipment'})
 assert.deepStrictEqual(await gear.locator('.kit-icon').evaluateAll(xs=>xs.map(x=>x.dataset.item)),['dawnwand','marianponcho','powerband'])
 assert.equal(await pg.locator('.stage .worn-gear .mantle').count(),1)
 const before=await pg.evaluate(async()=> (await import('/src/game/store.ts')).getUi().target)
 await gear.click()
 const panel=pg.locator('.kit-review')
 assert.match(await panel.innerText(),/Dawn Wand/)
 assert.match(await panel.innerText(),/Marian Poncho/)
 assert.match(await panel.innerText(),/Power Band/)
 assert.equal(await pg.evaluate(async()=> (await import('/src/game/store.ts')).getUi().target),before)
 await panel.getByText('Close').click()
}
assert.deepStrictEqual(await sync('inspect equipment'),state)
const animated='.stage img[src^="data:image/gif"]'
for(const pg of pages){
 assert.equal(await pg.locator(animated).count(),1)
 for(const src of ['motion/back/shiny/447.gif','motion/41.gif']){
  await pg.locator('.stage img[src="'+src+'"]').evaluate(img=>img.decode())
 }
}
await juan.emulateMedia({reducedMotion:'reduce'})
await juan.locator(animated).waitFor({state:'detached'})
assert.equal(await juan.locator('.stage img.battle-motion,.weather').count(),0)
await juan.emulateMedia({reducedMotion:'no-preference'})
await juan.locator(animated).waitFor()
await luis.evaluate(()=>{document.body.dataset.speed='instant'})
await luis.locator(animated).waitFor({state:'detached'})
assert.equal(await luis.locator('.stage img.battle-motion').count(),0)
await luis.evaluate(()=>{document.body.dataset.speed='normal'})
await luis.locator(animated).waitFor()
await dm.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))

for (const page of pages){
 const planner=page.locator('.planner')
 await planner.locator('> summary').click()
 assert.equal(await planner.locator('.plan-move').count(),state.c.reduce((n,c)=>n+c.equipped.length,0))
 assert.equal(await planner.locator('button').count(),0)
 await planner.getByRole('searchbox').fill('Juan')
 assert.equal(await planner.locator('.plan-move').count(),state.c.find(c=>c.player==='Juan').equipped.length)
 await planner.locator('.plan-move summary').first().click()
 await planner.getByRole('searchbox').fill('')
 assert.equal(await planner.locator('.plan-good').count(),0)

}
assert.deepStrictEqual(await sync('inspect'),state)
const lead=state.c.find(x=>x.id===state.b.order[state.b.turn].id)
assert(lead,'expected player to lead after manual initiative')
const firstPlayer=lead.player==='Luis'?luis:juan
for(const pg of [luis,juan])await pg.locator('.strategy summary').click()
const currentTurn=state.b.turn
state=await advance('back row',()=>firstPlayer.locator('.strategy').getByText('Move back',{exact:true}).click())
assert.equal(state.b.rows[lead.id],'back')
state=await advance('off-turn brace',()=>(firstPlayer===juan?luis:juan).locator('.strategy').getByText('Brace',{exact:true}).click())
assert.equal(state.b.turn,currentTurn)
assert.equal(state.b.reaction[state.c.find(x=>x.id!==lead.id).id],'brace')
for(const pg of [luis,juan])await pg.locator('.strategy summary').click()
const played=new Set(),seen=[]
for(let n=0;!state.b.result&&n<14;n++){
 const b=state.b,id=b.order[b.turn].id,hero=state.c.find(c=>c.id===id),p=hero?.player==='Luis'?luis:hero?juan:dm
 const move=!hero?'Auto turn':!played.has(id)?p===luis?'Use item':'Recover':'Swift'
 if(hero&&!played.has(id)){


 }
 played.add(id)
 if(move==='Use item')await p.locator('.commands button').filter({hasText:'Bag'}).click()
 const other=p===luis?juan:luis
 assert.equal(await other.locator('.movegrid').count(),0)
 state=await advance(move,()=>move==='Use item'||move==='Auto turn'?button(p,move):p.locator('.mv').filter({hasText:move}).first().click())
 if(move==='Use item'){assert.equal(state.c.find(c=>c.id===id).items.length,0);assert(state.c.find(c=>c.id===id).hpCur>hero.hpCur)}
 if(move==='Recover'){const x=state.c.find(c=>c.id===id);assert.equal(x.moves[0].ppCur,hero.moves[0].ppCur-1);assert(x.hpCur>hero.hpCur);for(const pp of pages)assert.equal(await pp.locator(".planner .plan-empty").count(),1)}
 const hit=state.b.last.id
 await Promise.all(pages.map(p=>p.waitForFunction(id=>window.seen.includes(id),hit,{timeout:3500})))
 seen.push(hit)
}
assert.equal(state.b.result,'win')
assert.equal(played.size,3)
assert(state.b.xp.length===2)
assert(Object.values(state.b.totals).some(t=>t.damage>0))
assert(Object.values(state.b.totals).filter(t=>t.healing>0).length===2)
assert.deepStrictEqual(state.r[0].totals,state.b.totals)
assert(seen.length===new Set(seen).size)
console.log('Verified animation IDs',seen.length,'on all clients')
await advance('close',()=>button(dm,'End battle'))
await juan.emulateMedia({reducedMotion:'reduce'})
await luis.evaluate(()=>document.body.dataset.speed='instant')
for(const kind of ['gate','titan']){
 await advance(kind,()=>dm.evaluate(kind=>window.begin(kind),kind))
 for(const pg of pages)await pg.locator('dialog.arrival.'+kind).waitFor({state:'visible'})
 await new Promise(resolve=>setTimeout(resolve,2700))
 for(const pg of pages){
  const modal=pg.locator('dialog.arrival')
  assert(await modal.evaluate(el=>el.matches(':modal')&&getComputedStyle(el).opacity==='1'&&el.getBoundingClientRect().top>=0))
  assert.match(await modal.innerText(),kind==='gate'?/Gatekeeper/i:/Colossus/i)
  assert.equal(await pg.locator('.arrival.still').count(),pg===dm?0:1)
  assert.equal(await modal.getByRole('button',{name:'Open initiative'}).count(),pg===dm?1:0)
  assert.equal(await pg.getByRole('button',{name:'Auto-roll'}).count(),0)
 }
 const original=dm.viewportSize()
 for(const [width,height] of [[320,568],[568,320],[844,390],[768,1024],[1366,768]]){
  await dm.setViewportSize({width,height})
  const fits=await dm.locator('dialog.arrival button').evaluate(btn=>{
   const box=btn.getBoundingClientRect(), dialog=btn.closest('dialog').getBoundingClientRect()
   return box.top>=Math.max(0,dialog.top)&&box.bottom<=Math.min(innerHeight,dialog.bottom)
     &&box.left>=0&&box.right<=innerWidth&&document.documentElement.scrollWidth<=innerWidth
  })
  assert(fits,kind+' initiative button clipped at '+width+'x'+height)
 }
 await dm.setViewportSize(original)
 await advance('release '+kind,()=>button(dm,'Open initiative'))
 for(const pg of pages)await pg.locator('dialog.arrival').waitFor({state:'detached'})
 for(const pg of [juan,luis])assert.equal(await pg.getByRole('button',{name:'Begin battle',exact:true}).count(),0)
}
await juan.emulateMedia({reducedMotion:'no-preference'})
await luis.evaluate(()=>document.body.dataset.speed='normal')
await Promise.all([luis,juan].map(p=>button(p,'Auto-roll')))
await new Promise(r=>setTimeout(r,900))
const final=await sync('simultaneous rolls')
console.log('waiting',final.b.order.filter(o=>o.wait).length)
assert(!final.b.order.some(o=>o.wait))
assert(final.c.some(c=>c.battleGif))
await advance('begin raid',()=>button(dm,'Begin battle'))
const panel=dm.locator('.quest-check')
await panel.locator('summary').first().click()
await panel.getByLabel('Challenge',{exact:true}).fill('Cut the ropes')
await panel.getByLabel('Goal',{exact:true}).selectOption('1')
await advance('start challenge',()=>button(dm,'Start challenge'))
for(const pg of [luis,juan]){
 await pg.locator('.quest-check').getByText('Cut the ropes').waitFor()
 assert.equal(await pg.locator('.quest-check button').count(),0)
}
await panel.getByLabel('Hero',{exact:true}).selectOption({index:1})
await panel.getByLabel('Table d20').fill('20')
await advance('table roll',()=>button(dm,'Use table roll'))
for(const pg of [luis,juan])await pg.locator('.quest-check').getByText(/Goal reached/).waitFor()
await panel.getByLabel('Outcome',{exact:true}).selectOption('success')
await button(dm,'Review outcome')
await advance('resolve challenge',()=>button(dm,'Confirm outcome'))
for(const pg of [luis,juan])await pg.locator('.quest-check').waitFor({state:'hidden'})

await juan.emulateMedia({reducedMotion:'reduce'})
const surged=await advance('cross half HP',()=>dm.evaluate(async()=>{
 const {update}=await import('/src/game/store.ts')
 const {nextTurn}=await import('/src/game/battle.ts')
 update(s=>{
  const b=s.game.battle,e=b.enemies[0]
  e.hpCur=Math.floor(e.hpMax/2)
  nextTurn()
 })
}))
assert.equal(surged.b.surge.ids[0],surged.b.enemies[0].id)
assert.equal(surged.b.surge.guards.length,1)
for(const p of pages){
 const scene=p.locator('dialog.surge-scene')
 await scene.waitFor()
 assert.equal(await scene.getByRole('button',{name:'Continue battle'}).count(),p===dm?1:0)
 assert.equal(await scene.locator('canvas').count(),p===juan?0:1)
}
await luis.keyboard.press('Escape')
await new Promise(resolve=>setTimeout(resolve,2700))
assert(await luis.locator('dialog.surge-scene').isVisible())
const resumed=await advance('continue phase two',()=>button(dm,'Continue battle'))
assert.equal(resumed.b.turn,surged.b.turn)
for(const p of pages){
 await p.locator('dialog.surge-scene').waitFor({state:'detached'})
 await p.locator('.aura-label').first().waitFor()
}
await juan.emulateMedia({reducedMotion:'no-preference'})
await advance('raid setup',()=>dm.evaluate(async()=>{
 const {update}=await import('/src/game/store.ts')
 update(s=>{
  const b=s.game.battle,e=b.enemies[0]
  for(const guard of b.enemies.filter(x=>x.minion))guard.outReason='Fled'
  e.boss=true;e.hunt='titan';e.hpCur=e.hpMax=2
  b.phase='fight';b.turn=b.order.findIndex(o=>o.id===e.id);b.link=4
 })
}))
const warned=await advance('boss windup',()=>button(dm,'Auto turn'))
assert(warned.b.warnings[warned.b.enemies[0].id])
for(const pg of pages)assert(await pg.locator('.windup').isVisible())
const heroNow=warned.c.find(c=>c.id===warned.b.order[warned.b.turn].id)
const controller=heroNow.player==='Luis'?luis:juan
await controller.locator('.field-tools summary').click()
const terrain=await advance('take cover',()=>button(controller,'Take cover'))
assert.equal(terrain.b.field.cover.length,2)
assert.equal(terrain.b.turn,warned.b.turn)
for(const pg of pages)await pg.locator('.field-tools').getByText(/Behind cover/).waitFor({state:'attached'})
const details=controller.locator('.strategy details').first()
if(!await details.evaluate(el=>el.open))await details.locator('summary').click()
const armed=await advance('team burst',()=>controller.locator('.strategy button').filter({hasText:'Burst'}).click())
assert(armed.b.burst)
const won=await advance('finish raid',()=>dm.evaluate(async()=>{
 const {submit}=await import('/src/game/submit.ts')
 const {b}=window.state()
 await submit({kind:'move',actor:b.order[b.turn].id,target:b.enemies[0].id,name:'swift',manual:{d20:20,dmg:12}})
}))
assert.equal(won.b.result,'win')
assert(won.b.brokenAuras.includes(won.b.enemies[0].id))
assert.equal(won.b.last.shattered,won.b.enemies[0].id)
for(const pg of pages)await pg.locator('.final-blow').waitFor({state:'attached',timeout:4000})
for(const pg of pages)await pg.locator('.victory-cut').waitFor({state:'attached'})
assert.equal(await juan.getByRole('button',{name:'Replay finish for party'}).count(),0)
await juan.emulateMedia({reducedMotion:'reduce'})
const encore=await advance('encore',()=>button(dm,'Replay finish for party'))
assert.equal(encore.b.field.encore,1)
await luis.locator('.finish-cut').waitFor({timeout:4000})
assert.equal(await juan.locator('.finish-cut').count(),0)
await juan.emulateMedia({reducedMotion:'no-preference'})
assert.deepStrictEqual(encore.l,won.l)
assert.equal(won.l.lines.filter(l=>l.itemId==='huntpeak').length,1)
await advance('leave raid',()=>button(dm,'End battle'))
await dm.evaluate(async()=>{
 const {update,setUi}=await import('/src/game/store.ts')
 update(s=>{
  s.dungeon={state:'in',name:'The Lost Market',floor:2,floors:4,lvl:4,map:{w:5,h:5,pos:'2,2',
    cells:{'2,2':{t:'seal',v:true,ev:{puzzle:0}},'1,2':{t:'start',v:true},'2,1':{t:'trap'},'2,0':{t:'stairs'}},edges:{'1,2|2,2':1,'2,1|2,2':1,'2,0|2,1':1}}}
 })
 setUi({tab:'dungeon'})
})
for(const pg of pages){
 const answer=pg.locator('.room-panel').getByRole('button',{name:'Floor',exact:true})
 await answer.waitFor()
 assert.equal(await answer.isEnabled(),pg===dm)
}
await dm.getByText('Direct this floor',{exact:true}).click()
await button(dm,'Place rivals')
for(const pg of pages)await pg.locator('.trail-watch').getByText(/Rival scouts/).waitFor()
assert.equal(await luis.getByText('Direct this floor',{exact:true}).count(),0)
await button(dm,'Pause patrol')
for(const pg of pages)await pg.locator('.trail-watch').getByText(/Paused/).waitFor()
await dm.getByText('Create an encounter',{exact:true}).click()
await dm.getByLabel('Leader name',{exact:true}).fill('Night Watch')
await dm.getByLabel('Enemy species',{exact:true}).fill('Zubat')
await dm.getByText('Create an encounter',{exact:true}).click()
const mapped=(p,key)=>p.locator('[data-room="'+key+'"]')
assert.equal(await mapped(dm,'2,0').getAttribute('title'),'Stairs down')
assert.equal(await mapped(juan,'2,1').getAttribute('title'),'Unexplored room')
await dm.locator('.cartography>summary').click()
await dm.getByLabel('Share with',{exact:true}).selectOption('luis')
await dm.locator('.cartography details summary').click()
await dm.getByLabel('Roll total').fill('17')
await button(dm,'Preview discovery')
await button(dm,'Share 1 selected with Luis')
await luis.locator('[data-room="2,1"][title="Trap"]').waitFor()
assert.equal(await mapped(juan,'2,1').getAttribute('title'),'Unexplored room')
assert.equal(await mapped(luis,'2,0').count(),0)
await dm.getByLabel('Share with',{exact:true}).selectOption('*')
await button(dm,'Full floor')
await button(dm,'Share full floor with everyone')
for(const pg of pages)await pg.locator('[data-room="2,0"][title="Stairs down"]').waitFor()
await button(dm,'Remove reveal')
await mapped(juan,'2,0').waitFor({state:'detached'})
assert.equal(await mapped(luis,'2,1').getAttribute('title'),'Trap')
await button(dm,'Crown')
for(const pg of pages)await pg.getByText('Follow the water down.').waitFor()
await button(dm,'Floor')
for(const pg of pages)await pg.getByText(/Follow the new path to D3/).waitFor()
await dm.evaluate(async()=>{
 const {update}=await import('/src/game/store.ts')
 const {lootLine}=await import('/src/game/rules.ts')
 const {ITEM_BY_ID}=await import('/src/game/data.ts')
 update(s=>{
   const m=s.dungeon.map
   m.pos='3,2'
   m.cells[m.pos]={t:'shop',v:true,ev:{hiddenShop:true,off:20,stock:[{...lootLine(ITEM_BY_ID.ironclaws,'Test',''),price:120,base:150}]}}
 })
})
for(const pg of pages){
 const compare=pg.locator('.market .compare-gear').first()
 await compare.locator('summary').click()
 assert.match(await compare.innerText(),/Physical hit/)
 assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
}
console.log('Verified player and DM puzzle access, passage sync and market comparisons')
for(const p of [juan,luis])assert.equal(await p.locator('.supply-panel').count(),0)
await dm.locator('.supply-panel summary').click()
await button(dm,'Review supplies')
await button(dm,'Deliver supplies')
for(const p of pages){
 await p.locator('.supply-drop').waitFor()
 await p.waitForFunction(()=>window.state().c.every(c=>c.items.some(x=>x.itemId==='revive'&&x.qty===1)))
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
}
console.log('Verified DM supply delivery on all three clients')
assert.deepStrictEqual(errors,[])
}finally{await browser?.close();await server.close()}
