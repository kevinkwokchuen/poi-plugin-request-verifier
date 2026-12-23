'use strict'
const L=require('./locale.cjs'),{t}=L
const React = require('react')
const {config}=require('views/env')
const policy=require('./player-settings.cjs')
const PolicyPanel=require('./policy-panel.cjs')
const {store} = require('views/create-store')
const {randomUUID} = require('node:crypto')
const {contextOk,uniqueView,selectView,findFrame} = require('./host-check.cjs')
const requestInterceptor = require('./request-interceptor.cjs')
const installMask = require('./leveling-mask.cjs')
const cancelMessage = "Request canceled. The cat error screen is expected. Please reload the game."
const {createFleet,targets,PORT,account}=require('./fleet.cjs')
const {createOverlay}=require('./warning-overlay.cjs')
const {presentation}=require('./warning-model.cjs')
const {decodeFields}=require('./request-interpreter.cjs')
const {GEAR,readPaths}=require('./runtime-state.cjs')
const now=()=>performance.timeOrigin+performance.now()
const subscribers = new Set()
const {enabledKey,hideLockedKey,previousEnabled,previousHideLocked,readPreference,migratePreference}=require('./settings-keys.cjs')
let saveTimer=null,unsaved=null
let loaded=false,current=null,blocked=false,saving=false,cleaning=false,invalid=false,status="Verifier off"
const available=()=>loaded&&contextOk(window,process,__dirname,store,config)
const readPolicy=()=>{try{return policy.read(config,account(store.getState()))}catch{return null}}
const canStart=()=>available()&&!current&&!blocked&&!saving&&!invalid&&!!readPolicy()
function show(message){
  status=message
  for(const fn of subscribers)fn()
}
function warn(message){
  try{require('views/services/alert').warn(L.statusText(message))}
  catch{show(message)}
}
function refresh(s){
  if(!s||s!==current)return
  const c=s.conn
  if(blocked)return show("Protection unavailable. Reload poi.")
  if(!c?.ready)return show(s.message||"On · Waiting for the game")
  const settings=readPolicy()
  const rule=settings&&!invalid&&!c.unresolved&&!c.hold?c.fleet.leveling(settings):null
  const displayRule=rule?.retreat?{...rule,retreatText:t("Retreat only")}:rule
  const mask=JSON.stringify(displayRule)
  if((c.mask??'null')!==mask){
    c.mask=mask
    send(c,'leveling',displayRule)
  }
  if(invalid||!settings)return show("On · Game requests will be canceled. Check your saved settings.")
  if(c.unresolved)return show("On · Waiting for confirmation from the game. Reload it if it stops responding.")
  if(c.hold?.waiting)return show("On · Waiting for game data to verify equipment")
  if(c.hold)return show("On · Check the warning on the game screen")
  if(c.fleet.refitting())return show("On · Updating ship data")
  if(rule?.retreat)return show(()=>t("On · Leveling at {node}. Advance is blocked. Choose Retreat.",{node:rule.retreat}))
  if(rule?.allowed)return show(()=>t("On · {map} {node}. Check your formation if the screen changes.",{map:rule.map,node:rule.node}))
  const sortie=c.fleet.sortieStatus(settings.SORT01,settings.skipTaiha22B,settings.damageControl)
  if(sortie)return show(()=>L.sortie(sortie))
  if(!c.fleet.ready())return show("On · Monitoring game requests (incomplete game data)")
  show(c.fleet.equipmentReady()?"On · Monitoring game requests":"On · Monitoring game requests (equipment inventory unverified)")
}
function call(c,cmd,arg=null){
  const args=[cmd,c.run,c.origin,cmd==='start'?targets:null,arg].map(x=>JSON.stringify(x))
  if(cmd==='start')args.push(decodeFields.toString(),installMask.toString())
  return c.frame.executeJavaScript('('+requestInterceptor.toString()+')('+args.join(',')+')')
}
function listen(list,obj,type,fn){
  obj.addEventListener(type,fn)
  list.push(()=>obj.removeEventListener(type,fn))
}
function clear(list){for(const remove of list.splice(0))try{remove()}catch{}}
function live(c){return !!current&&current.conn===c&&c.ready}
function valid(c){
  if(!live(c)||!available()||selectView(window,store)!==c.view)return false
  const found=findFrame(c.view)
  return found?.frame===c.frame&&found.origin===c.origin
}
function closePrompt(c){
  clearTimeout(c.timer)
  c.hold=null
  c.overlay.clear()
}
function fault(c){
  if(!live(c))return
  disconnect(current,"On · Connection lost. Waiting for the game to reconnect.")
  schedule(current)
}
function send(c,cmd,arg){
  try{Promise.resolve(call(c,cmd,arg)).then(r=>{
    if(['FAULT','MISSING'].includes(r))fault(c)
  },()=>fault(c))}catch{fault(c)}
}
function cancel(c){
  if(!c?.hold)return
  const {id}=c.hold
  closePrompt(c)
  send(c,'cancel',{id})
  refresh(current)
}
function interrupt(c){
  if(current)current.generation=(current.generation||0)+1
  cancel(c)
  c.fleet.reset()
  c.unresolved=false
  send(c,'reset')
  refresh(current)
}
function decide(c,h,allow){
  if(!live(c)||c.hold!==h)return
  try{
    if(!allow||now()>=h.until||!valid(c)||saving||invalid||policy.stamp(config,c.fleet.account())!==h.policy||
      c.fleet.assess(h.action,readPolicy()).stamp!==h.stamp)return cancel(c)
    c.fleet.retire(h.action)
    closePrompt(c)
    send(c,'allow',{id:h.id})
    refresh(current)
  }catch{cancel(c)}
}
function hold(c,{id,fields:action}){
  try{
    if(!valid(c)||saving||invalid||c.hold)throw Error('CONTEXT')
    const p=readPolicy()
    if(!p||!c.fleet.observe())throw Error('CONTEXT')
    if(c.fleet.waitingForRead()){
      const waiting=c.fleet.dismantleSelection(action)
      if(waiting){
        // Keep the existing five-second handoff deadline. No verdict or
        // warning clock exists until all paired reads have completed.
        c.hold={id,action,waiting,policy:JSON.stringify(p)}
        return refresh(current)
      }
    }
    const {state,verdict,stamp}=c.fleet.assess(action,p)
    if(verdict.kind==='retreat'){
      c.retiredLevel={id,node:verdict.node}
      send(c,'cancel',{id})
      return
    }
    const h=c.hold={state,action,id,stamp,policy:JSON.stringify(p),until:Infinity}
    if(verdict.kind==='allow')return decide(c,h,true)
    if(verdict.kind!=='confirm')throw Error('INVALID')
    const model=presentation(verdict,action,state,p)
    if(!model)throw Error('PRESENTATION')
    h.until=c.overlay.sync(c.view,c.run,[id,{model}],(run,n,choice)=>{
      if(run===c.run&&n===id)decide(c,h,choice)
    })
    if(!Number.isFinite(h.until))throw Error('PRESENTATION')
    send(c,'shown',{id,until:h.until})
    c.timer=setTimeout(()=>{if(c.hold===h)cancel(c)},Math.max(0,h.until-now()))
    refresh(current)
  }catch(error){
    if(c.hold?.id===id)closePrompt(c)
    send(c,'cancel',{id})
    if(error.message==='REFRESH')warn("Game data is updating. Your previous choice no longer applies.")
    refresh(current)
  }
}
async function watch(c){
  try{
    while(live(c)){
      const raw=await call(c,'wait')
      if(!live(c))return
      const event=JSON.parse(raw)
      switch(event.type){
        case 'hold':hold(c,event);break
        case 'ended':
          if(event.id===c.hold?.id)closePrompt(c)
          refresh(current)
          if(c.retiredLevel?.id===event.id){
            warn(t("Leveling at {node}. Advance blocked. Reload the game if the cat error screen appears.",{node:c.retiredLevel.node}))
            c.retiredLevel=null
          }else warn(cancelMessage)
          break
        case 'unresolved':
          c.unresolved=true
          refresh(current)
          warn("RV hasn’t received a result for the last request. Reload the game if it stops responding.")
          break
        case 'refused':warn(cancelMessage);break
        case 'changing':
          if(event.at>c.lastResponse)c.fleet.changing()
          refresh(current);break
        case 'reset':interrupt(c);warn(cancelMessage);break
        case 'stop':c.ejected=event.removed===true;return fault(c)
        default:throw Error()
      }
    }
  }catch{fault(c)}
}
function accountChanged(c){
  cancel(c)
  c.fleet.observe()
  c.unresolved=false
  current.generation=(current.generation||0)+1
  send(c,'reset')
  refresh(current)
}
function onEvent(kind,event){
  const c=current?.conn,d=event?.detail
  if(!c&&current?.verified&&!current.navigating)void reconcile(current)
  if(!c?.ready||d?.method!=='POST'||typeof d.path!=='string'||!d.path.startsWith('/kcsapi/'))return
  try{
    if(!valid(c))return fault(c)
    if(c.fleet.account()!==account(store.getState()))accountChanged(c)
    const delayed=c.hold?.waiting?c.hold:null
    if(c.hold&&(!delayed||kind!=='response'||d.path!==GEAR&&!readPaths.includes(d.path)))cancel(c)
    const matched=c.fleet.ingest(kind,d)
    if(kind==='response'){
      if(matched)reconcileCopies(c,d.path)
      c.lastResponse=now()
      const confirmed=matched&&(d.path===PORT||Object.hasOwn(targets,d.path))
      if(confirmed)c.unresolved=false
      if(/^\/kcsapi\/[a-z0-9_]+\/[a-zA-Z0-9_]+$/.test(d.path)&&d.path.length<=100)
        send(c,'response',{path:d.path,at:c.lastResponse,confirmed,port:matched&&d.path===PORT,inventory:matched&&d.path===GEAR,
          deckReady:d.path==='/kcsapi/api_get_member/ship_deck'&&c.fleet.deckReady()})
      if(delayed&&c.hold===delayed){
        if(!matched||delayed.waiting!==c.fleet.dismantleSelection(delayed.action)||
           policy.stamp(config,c.fleet.account())!==delayed.policy)return cancel(c)
        if(!c.fleet.waitingForRead()){
          c.hold=null
          hold(c,{id:delayed.id,fields:delayed.action})
        }
      }
    }
    refresh(current)
  }catch{interrupt(c)}
}
function disconnect(s,message){
  if(!s)return
  clearTimeout(s.retry)
  const c=s.conn
  s.conn=null
  s.message=message
  if(c){
    if(c.hold&&loaded)warn(cancelMessage)
    c.ready=false
    closePrompt(c)
    c.fleet.reset()
    if(c.started){
      const cleanup=async()=>{
        try{
          if(c.ejected)return
          const started=await c.registration?.catch(()=>null)
          if(['NO_AXIOS','FRAME','UNAVAILABLE'].includes(started))return
          if(await call(c,'stop')==='STOPPED')return
        }catch{}
        try{if(c.frame.isDestroyed?.()||c.frame.detached===true)return}catch{}
        blocked=true
        const msg="Request Verifier couldn’t shut down cleanly. Reload poi before turning it back on."
        show(msg);warn(msg)
      }
      retiring=cleanup()
    }
    if(s===current&&message)warn(message)
  }
  refresh(s)
}
let retiring=Promise.resolve()
function schedule(s,delay=250){
  if(!s||s!==current||s.tries>=10)return
  clearTimeout(s.retry)
  s.retry=setTimeout(()=>{s.tries++;void reconcile(s)},delay)
}
function bindView(s,view){
  if(s.view===view)return
  clear(s.viewListeners)
  disconnect(s,"On · Waiting for the game")
  s.view=view
  if(!view)return
  for(const name of ['did-start-navigation','render-process-gone','destroyed','close']){
    listen(s.viewListeners,view,name,e=>{
      if(name==='did-start-navigation'&&(e?.isInPlace||e?.isMainFrame===false&&
        e.frameRoutingId!==s.conn?.frame?.routingId&&!s.conn?.frame?.detached))return
      s.tries=0
      s.navigating=true
      disconnect(s,"On · Waiting for the game to return")
    })
  }
  for(const name of ['dom-ready','did-finish-load','did-frame-finish-load','did-stop-loading','did-navigate']){
    listen(s.viewListeners,view,name,()=>{s.navigating=false;s.tries=0;void reconcile(s)})
  }
}
async function reconcile(s){
  if(s!==current||!s.verified||blocked)return
  if(!available()){disconnect(s,"Protection unavailable. Reload poi.");return}
  try{
    const view=selectView(window,store)
    bindView(s,view||uniqueView(window,store))
    if(s.navigating)return
    const found=view&&findFrame(view)
    if(s.conn&&s.conn.frame===found?.frame&&s.conn.origin===found.origin)return
    if(s.conn)disconnect(s,"On · Waiting for the game screen to reload")
    if(!found){refresh(s);schedule(s);return}
    await retiring
    if(s!==current||s.navigating||s.conn||blocked||!available()||selectView(window,store)!==view)return
    const checked=findFrame(view)
    if(checked?.frame!==found.frame||checked.origin!==found.origin){schedule(s);return}
    const c=s.conn={...found,view,run:randomUUID(),fleet:createFleet(store),overlay:createOverlay(document,window),lastResponse:-1}
    c.started=true
    c.registration=Promise.resolve(call(c,'start'))
    const result=await c.registration
    if(s!==current||s.conn!==c)return
    if(result!=='READY'){
      c.started=result==='FAULT'
      s.conn=null
      s.message="On · Waiting for the game’s Axios client"
      if(result==='BUSY'||result==='FAULT'){
        blocked=true
        s.message="On · Can’t intercept requests. Reload poi."
        warn(s.message)
      }else schedule(s)
      return refresh(s)
    }
    c.ready=true
    if(!valid(c))return fault(c)
    clearTimeout(s.retry)
    s.tries=0
    refresh(s)
    void watch(c)
  }catch{
    if(s!==current)return
    disconnect(s,"On · Can’t connect to the game")
    schedule(s)
  }
}
// Only the player's switch writes this preference. Window teardown, manager
// disable and failed startup must never turn a saved On into a saved Off.
function saveEnabled(value){
  clearTimeout(saveTimer)
  unsaved=null
  const delays=[100,250,500]
  function failed(){
    unsaved=value
    show(status)
    warn(t("Couldn’t confirm that the {state} setting was saved. Restarting poi may restore the previous choice.",{state:value?t("On"):t("Off")}))
  }
  function check(){
    try{if(config.get(enabledKey,null)===value)return}catch{}
    if(delays.length)saveTimer=setTimeout(check,delays.shift())
    else failed()
  }
  try{config.set(enabledKey,value)}catch{return failed()}
  check()
  show(status)
}
function toggle(){
  if(current){
    off()
    saveEnabled(false)
  }else if(canStart()){
    void start()
    saveEnabled(true)
  }
}
function off(){
  const s=current
  current=null
  if(s){clear(s.listeners);clear(s.viewListeners);disconnect(s)}
  show(blocked?"Reload poi before turning the verifier back on.":"Verifier off")
}
async function start(){
  if(!canStart())return
  const s=current={listeners:[],viewListeners:[],tries:0,verified:false}
  show("On · Checking poi")
  try{
    if(!available())throw Error()
    if(current!==s)return
    s.verified=true
    listen(s.listeners,window,'unload',off)
    for(const kind of ['request','response'])listen(s.listeners,window,'game.'+kind,e=>onEvent(kind,e))
    for(const type of ['game.start','network.error','network.invalid.result'])listen(s.listeners,window,type,()=>{
      if(s.conn?.ready)interrupt(s.conn)
      if(type==='game.start')s.navigating=false
      void reconcile(s)
    })
    const unsubscribe=store.subscribe(()=>{
      if(current!==s)return
      if(!available()){disconnect(s,"Protection unavailable. Reload poi.");return}
      const c=s.conn
      try{
        if(c?.ready){
          if(c.fleet.account()!==account(store.getState()))accountChanged(c)
          const state=store.getState(),info=state?.info
          const refs=[state?.const,info?.basic,info?.ships,info?.equips,info?.fleets,info?.quests,info?.useitems,state?.sortie?.combinedFlag]
          if(c.hold||!c.refs||refs.some((v,i)=>v!==c.refs[i])){
            c.refs=refs
            c.fleet.observe()
          }
          if(c.hold?.waiting){
            if(c.fleet.dismantleSelection(c.hold.action)!==c.hold.waiting)cancel(c)
          }else if(c.hold&&c.fleet.assess(c.hold.action,readPolicy()).stamp!==c.hold.stamp)cancel(c)
          refresh(s)
        }
      }catch{cancel(c)}
      if(!c||!c.ready||c.view!==selectView(window,store))void reconcile(s)
    })
    if(typeof unsubscribe!=='function')throw Error()
    s.listeners.push(unsubscribe)
    await reconcile(s)
    if(s===current&&!s.conn?.ready)warn(s.message||"Request Verifier is waiting for the game.")
  }catch{if(current===s){off();warn("Request Verifier couldn’t verify this poi installation.")}}
}
// Cleanup uses only a complete normal inventory for this account. If a panel
// save is in progress, re-read the current facts and preferences afterwards.
function reconcileCopies(c,path){
  if(!live(c))return
  const inventory=c.fleet.inventory(path)
  if(!inventory)return
  const {member}=inventory
  if(saving||cleaning){
    c.deferred??=new Set()
    c.deferred.add(path)
    return
  }
  const p=policy.read(config,member)
  if(!p)return
  const before=JSON.stringify(p)
  for(const key of ['shipCopies','gearCopies']){
    const rows=inventory[key]
    if(!rows||!p[key].length)continue
    const byId=new Map(rows.map(row=>[row.id,row.master]))
    if(inventory.remodeled&&key==='shipCopies'){
      const copy=p[key].find(x=>x.id===inventory.remodeled)
      if(copy&&byId.has(copy.id))copy.master=byId.get(copy.id)
      continue
    }
    p[key]=p[key].filter(x=>byId.has(x.id))
    for(const copy of p[key])copy.master=byId.get(copy.id)
  }
  if(JSON.stringify(p)===before)return
  void savePolicy(p,member,true)
}
async function savePolicy(draft,member,automatic=false){
  if(saving||cleaning||!available()||member!==account(store.getState()))return 'BUSY'
  cleaning=automatic
  saving=!automatic
  if(!automatic){
    cancel(current?.conn)
    if(current?.conn?.ready)send(current.conn,'policyChange')
    show('Checking saved settings…')
  }
  let result
  try{
    result=await policy.writeVerified(config,draft,member)
    if(result==='SAVED'&&policy.stamp(config,member)!==JSON.stringify(draft))result='READBACK_FAILED'
    if(!automatic)invalid=result!=='SAVED'
    else if(result!=='SAVED')warn("Couldn’t save your keep list.")
    if(current&&member===account(store.getState())){
      if(!automatic)current.conn?.fleet.settingsChanged()
      if(automatic&&result==='SAVED')current.generation=(current.generation||0)+1
    }
    return result
  }finally{
    saving=false
    cleaning=false
    const c=current?.conn
    if(c?.deferred){
      const paths=c.deferred
      c.deferred=null
      if(result==='SAVED')for(const path of paths)reconcileCopies(c,path)
    }
    if(current)refresh(current)
    else show('Verifier off')
  }
}
function Panel() {
  const [,refresh]=React.useState(0)
  React.useEffect(()=>{
    const render=()=>refresh(n=>n+1)
    subscribers.add(render)
    const unlisten=L.listen(render)
    return ()=>{unlisten();subscribers.delete(render)}
  },[])
  const e=React.createElement
  if (!window.isMain) return e('p',null,t("Open Request Verifier in the main poi window."))
  const supported=available()
  if(!supported&&!current)return e('p',{role:'status'},t("Unavailable in this environment"))
  const session=current, checked=!!session && !session.ending
  const canArm=canStart(),canStop=checked
  const c=session?.conn,member=supported?account(store.getState()):null,generation=session?.generation
  const editorCurrent=()=>current===session&&session?.generation===generation&&
    session?.conn===c&&available()&&member===account(store.getState())
  const recovering=!session && supported && (invalid || !readPolicy())
  const display=!supported?t("Unavailable in this environment"):saving?t("Checking saved settings…"):
    recovering?t("Check saved settings"):status==="Verifier off"?'':L.statusText(status,true)
  return e('div',{className:'rv-panel-root'},
    e('section',{className:'rv-verifier-switch',style:{margin:'8px 12px',padding:'12px',border:'1px solid #52606b',borderRadius:6,display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}},
      e('div',{className:'rv-verifier-label',style:{display:'flex',alignItems:'baseline',gap:10,flex:'1 1 160px',minWidth:0}},
        e('strong',null,t("Verifier")),e('span',{role:'status',style:{fontSize:12,color:'#b5c0ca',minWidth:0,overflowWrap:'anywhere'}},display)),
      e('button',{type:'button',role:'switch','aria-label':t("Request Verifier"),'aria-checked':checked,disabled:!canArm&&!canStop,onClick:()=>{if(session!==current)return;toggle();},style:{display:'inline-flex',alignItems:'center',gap:8,padding:'7px 12px',minWidth:92,justifyContent:'center',border:'1px solid #52606b',borderRadius:18,background:checked?'#35685e':'#303943',color:'#edf2f5',opacity:canArm||canStop?1:.6}},
        e('span',{style:{width:13,height:13,borderRadius:'50%',background:checked?'#9ce1cb':'#aebbc5'},'aria-hidden':true}),checked?t("On"):t("Off"))),
    unsaved!==null&&e('p',{role:'alert'},t("Couldn’t confirm that the {state} setting was saved. Restarting poi may restore the previous choice.",{state:unsaved?t("On"):t("Off")})),
    recovering&&e('p',{role:'status'},t("Try changing one setting. Confirm that it saves before turning the verifier back on manually.")),
    supported&&e(PolicyPanel,{key:[checked,c?.run,session?.generation,member].join('-'),busy:saving||cleaning||(!checked&&!recovering),armed:checked,inactive:!checked&&!recovering,
      member,canSave:()=>editorCurrent()&&!saving&&!cleaning&&available(),
      onSave:draft=>editorCurrent()?savePolicy(draft,member):'BUSY'}))
}
exports.pluginDidLoad=()=>{
  if(loaded||window.isMain!==true)return
  loaded=true
  show(status)
  if(!available())return
  policy.migrate(config)
  migratePreference(config,enabledKey,previousEnabled)
  migratePreference(config,hideLockedKey,previousHideLocked)
  let enabled
  try{enabled=readPreference(config,enabledKey,previousEnabled,false)}catch{}
  if(enabled===true){
    if(canStart())void start()
    else warn("Request Verifier is set to On but couldn’t start. Check your settings.")
  }else if(enabled!==false){
    warn("Couldn’t read the saved setting. Request Verifier is off.")
  }
}
exports.pluginWillUnload=()=>{
  loaded=false
  clearTimeout(saveTimer)
  unsaved=null
  off()
}
exports.reactClass=Panel
