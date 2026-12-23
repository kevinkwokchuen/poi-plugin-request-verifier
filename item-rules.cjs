'use strict';
// Item IDs are distinct from equipment master IDs and owned equipment IDs.
const {ITEM_ACTION}=require('./request-interpreter.cjs');
const {positive}=require('./asset-projection.cjs');
const {instanceLabel,lookup}=require('./master-data.cjs');
const actions=Object.freeze([ITEM_ACTION]),ribbons=new Set([98,99]);
const names=Object.freeze({68:'秋刀魚',98:'海色リボン',99:'白たすき'});
const label=id=>'Item#'+id+(names[id]?' '+names[id]:'');
function plan(action,state,settings){
 const a=state?.assets,items=a?.items,bad=issue=>({issue});
 if(!items||!Array.isArray(items.rows)||!Number.isFinite(items.observedAt)||performance.now()-items.observedAt<0)return bad('fresh observed use-item stock missing');
 const rows=items.rows.filter(r=>r.id===action.itemId);if(rows.length!==1||!Number.isSafeInteger(rows[0].count)||rows[0].count<0)return bad('selected item stock missing or ambiguous');
 const matches=(settings.itemControls??[]).filter(c=>c.itemId===action.itemId&&c.exchange===action.exchange&&c.force===action.force&&c.testQualified===true);
 if(matches.length!==1)return bad('exact exchange/force TEST branch unqualified; no preview or commitment inference');
 const c=matches[0],stock=rows[0].count;
 if(c.mode==='PREVIEW')return {c,stock,remaining:stock,demand:0};
 if(!['CONSUME','RIBBON'].includes(c.mode)||!positive(c.demand)||c.demand>stock)return bad('TEST demand or complete stock unresolved');
 return {c,stock,demand:c.demand,remaining:stock-c.demand,fleet:a.fleet,port:a.port};
}
const result=(id,risk=[],unknown=[],pass='No objection to bounded TEST scope')=>({kind:risk.length||unknown.length?'confirm':'allow',status:risk.length?'KNOWN_RISK':unknown.length?'UNKNOWN':'NO_OBJECTION',summary:id+': '+(risk.length||unknown.length?[...risk,...unknown].join('; '):pass),severe:risk,uncertain:unknown});
// Known item identities alone cannot establish the selected exchange or target.
// Even a zero force flag can leave the item consumption decision unresolved.
function hazard(action,state){
 const n=lookup(state,'useitems',action.itemId)?.name??names[action.itemId];
 if(!ribbons.has(action.itemId))return null;
 const a=state?.assets,now=performance.now(),f=a?.fleetEvidence?.observedAt,decks=a?.fleet?.decks,port=a?.port;
 let target='nominal flagship unresolved';
 if(Number.isFinite(f)&&now-f>=0&&Array.isArray(decks)&&Array.isArray(port)){
  const fs=decks.filter(d=>d.id===1),id=fs.length===1?fs[0].slots?.[0]:null;
  if(positive(id)&&fs[0].slots.filter(x=>x===id).length===1&&decks.filter(d=>Array.isArray(d.slots)&&d.slots.includes(id)).length===1&&port.filter(s=>s.id===id).length===1)
   target='observed nominal flagship '+instanceLabel(state,'ships',id)+' (actual application target not verified)';
 }
 return 'HIGH PRIORITY - '+n+' possible irreversible enhancement/replacement; '+target+'; attachment, actual endpoint effects and exchange commitment unqualified';
}
function rule(id,assess){return Object.freeze({id,actions,assess(action,state,settings){
 // Named opt-outs apply only to the selected ribbon identity, not unrelated items.
 if(action.itemId===98&&settings.ribbonProtection===false||action.itemId===99&&settings.sashProtection===false)
  return result(id,[],[],'Player disabled this item warning');
 // Only the selected saury retention goal applies at the selection screen.
 // Unknown flags are not evidence of preview or commitment.
 if(action.itemId===68&&id!=='ITEM_GOAL')return result(id,[],[],'No independent ribbon or protected-item objection to saury; quest retention evaluated separately');
 if(id==='ITEM_GOAL'&&action.itemId!==68)return result(id,[],[],'No applicable saury retention goal');
 if(id==='ITEM_GOAL'&&action.itemId===68&&settings.playerSauryPolicy===true){
  if(!positive(settings.sauryFloor))return result(id,[],[],'No player-selected saury retention goal');
  const p=plan(action,state,settings),name=lookup(state,'useitems',68)?.name??'\u79cb\u5200\u9b5a';
  if(p.issue)return result(id,[],['REMINDER - '+name+' quest reserve '+settings.sauryFloor+'; '+p.issue+'; preserve enough before use']);
  if(p.c.mode==='PREVIEW')return result(id,[],[],'Qualified TEST non-consuming preview');
  if(p.remaining<settings.sauryFloor)return {kind:'confirm',status:'KNOWN_RISK',summary:id+': REMINDER - '+name+' stock '+p.stock+' -> '+p.remaining+'; player quest reserve '+settings.sauryFloor,severe:[],uncertain:[]};
  return result(id,[],[],'Selected saury quest reserve retained; no reward or claim assumed');
 }
 const p=plan(action,state,settings);if(!p.issue)return assess(p,action,settings,state);
 if(id==='ITEM_GOAL'&&action.itemId===68)return result(id,[],[],'No player-selected saury retention goal');
 const h=id==='ITEM_USE'?hazard(action,state):null;
 return result(id,[],[...(h?[h]:[]),p.issue]);
}})}
const use=rule('ITEM_USE',(p,a,s)=>{
 if(p.c.mode==='PREVIEW')return result('ITEM_USE',[],[],'TEST non-consuming preview only; no follow-up issued');
 if(p.c.mode==='RIBBON')return result('ITEM_USE',[],[],'Ribbon target evaluated independently');
 if((s.protectedItemControls??[]).includes(a.itemId))return result('ITEM_USE',[label(a.itemId)+' TEST protected consumption x'+p.demand+' if accepted']);
 return result('ITEM_USE',[],[],'No objection to configured TEST item scope; not a general safety classification');
});
const goal=rule('ITEM_GOAL',(p,a)=>{
 if(a.itemId!==68||p.c.mode!=='CONSUME')return result('ITEM_GOAL',[],[],'No applicable TEST saury consumption gate');
 const g=p.c.goal;if(!g||g.selected!==true)return result('ITEM_GOAL',[],[],'No selected TEST goal');
 if(g.state==='CLAIMED'||g.applicable===false)return result('ITEM_GOAL',[],[],'Selected TEST goal claimed/nonapplicable; independent item protection remains');
 if(g.applicable!==true||!positive(g.floor))return result('ITEM_GOAL',[],['selected TEST goal applicability/threshold unresolved']);
 if(p.remaining<g.floor)return result('ITEM_GOAL',[label(a.itemId)+' stock '+p.stock+' -> '+p.remaining+'; selected TEST possession '+g.floor+', deficit '+(g.floor-p.remaining)+(g.state==='ACHIEVED_UNCLAIMED'?' (achieved, unclaimed)':'')]);
 return result('ITEM_GOAL',[],[],'Selected TEST possession threshold retained; no anticipated rewards credited');
});
const ribbon=rule('ITEM_RIBBON',(p,a,s,state)=>{
 if(p.c.mode!=='RIBBON')return result('ITEM_RIBBON',[],[],'No TEST ribbon use');
 if(!ribbons.has(a.itemId)||!Array.isArray(p.fleet?.decks)||!Array.isArray(p.port))return result('ITEM_RIBBON',[],['corroborated first-fleet target missing']);
 const fleets=p.fleet.decks.filter(d=>d.id===1),f=fleets[0],id=f?.slots?.[0];
 if(fleets.length!==1||!positive(id))return result('ITEM_RIBBON',[],['nominal first-fleet flagship empty/unresolved; no substitute']);
 if(f.slots.filter(x=>x===id).length!==1||p.fleet.decks.filter(d=>d.slots.includes(id)).length!==1||p.port.filter(s=>s.id===id).length!==1)return result('ITEM_RIBBON',[],['flagship identity/roster conflict']);
 if(id!==p.c.targetId)return result('ITEM_RIBBON',[],['observed flagship '+instanceLabel(state,'ships',id)+' differs from exact TEST target; no substitution']);
 const attachment=p.c.attachment;
 if(attachment===a.itemId)return result('ITEM_RIBBON',[],[label(a.itemId)+' on '+instanceLabel(state,'ships',id)+' same-type TEST attachment; rejection/consumption unqualified']);
 if(attachment!==0&&!ribbons.has(attachment))return result('ITEM_RIBBON',[],[instanceLabel(state,'ships',id)+' TEST ribbon attachment unknown; irreversible effect unqualified']);
 return result('ITEM_RIBBON',[label(a.itemId)+' TEST irreversible use on flagship '+instanceLabel(state,'ships',id)+(attachment?' ; possible replacement of '+label(attachment):'; no prior TEST attachment')]);
});
module.exports=Object.freeze({plan,use,goal,ribbon,hazard});
