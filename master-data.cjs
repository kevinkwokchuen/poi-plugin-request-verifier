'use strict';
// Minimal factual master projection. No player IDs, assets or current-server eligibility inference.
const PATH='/kcsapi/api_start2/getData', ORIGIN='https://rv.invalid';
const positive=n=>Number.isSafeInteger(n)&&n>0;
const quantity=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000?n:null;
const name=n=>typeof n==='string'&&n.length>0&&n.length<=100&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(n)?n:null;
function identityRows(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>4096)return null;
 const out=rows.map(r=>({id:r?.api_id,name:name(r?.api_name)}));
 return out.some(r=>!positive(r.id))||new Set(out.map(r=>r.id)).size!==out.length?null:out.sort((a,b)=>a.id-b.id);
}
function project(ships,gear,missions,useitems){
 if(!Array.isArray(ships)||!ships.length||ships.length>4096||!Array.isArray(gear)||!gear.length||gear.length>4096)return null;
 const rows=(a,ship)=>{const out=a.map(r=>({id:r?.api_id,name:name(r?.api_name),...(ship?{fuel:quantity(r?.api_fuel_max),ammo:quantity(r?.api_bull_max)}:{})}));return out.some(r=>!positive(r.id))||new Set(out.map(r=>r.id)).size!==out.length?null:out.sort((a,b)=>a.id-b.id);};
 const s=rows(ships,true),e=rows(gear,false);return s&&e?{ships:s,gear:e,missions:identityRows(missions),useitems:identityRows(useitems)}:null;
}
const fromBody=d=>project(d?.api_mst_ship,d?.api_mst_slotitem,d?.api_mst_mission,d?.api_mst_useitem);
const {indexedRows}=require('./asset-projection.cjs');
function inspectStore(state){
 const c=state?.const;
 if(!c)return {data:null};
 const keys=['$ships','$equips','$missions','$useitems'];
 const rows=keys.map(k=>indexedRows(c[k],4096));
 // Invalid indexes are distinct from optional dictionaries not yet loaded.
 if(keys.some((k,i)=>c[k]!=null&&!rows[i]))return null;
 return {data:project(...rows)};
}
const fromStore=state=>inspectStore(state)?.data??null;
const synthetic=i=>Array.isArray(i)&&i[1]===PATH&&i[2]===ORIGIN+PATH;
function createMaster(){
 let current=null,lastTime=0;
 function invalidate(_method,info){if(!synthetic(info))return false;current=null;return true;}
 function response(method,info,raw,_post,time){
  if(!synthetic(info))return false;current=null;
  if(method!=='POST'||typeof raw!=='string'||raw.length>8388608||!Number.isSafeInteger(time)||time<=lastTime)return true;
  lastTime=time;try{const env=JSON.parse(raw);const data=env.api_result===1?fromBody(env.api_data):null;if(data)current={time,data,commit:'PENDING'};}catch{}return true;
 }
 function match(time,data){if(!current||current.time!==time||current.commit!=='PENDING')return false;current.commit=data&&JSON.stringify(data)===JSON.stringify(current.data)?'MATCH':'MISMATCH';return true;}
 function read(){return current?.commit==='MATCH'?current.data:null;}
 return Object.freeze({request:invalidate,error:info=>invalidate(null,info),response,match,read});
}
function lookup(state,kind,id){const rows=state?.assets?.master?.[kind];if(!positive(id)||!Array.isArray(rows))return null;const found=rows.find(r=>r.id===id);return found??null;}
function typeLabel(state,kind,id,fallback){const n=lookup(state,kind,id)?.name;return (n?n+' ':fallback?fallback+' ':'')+'('+(kind==='ships'?'S':'E')+id+')';}
function ownedLabel(state,kind,row){return row?typeLabel(state,kind,row.master)+' #'+row.id:'#?';}
function instanceLabel(state,kind,id){const rows=kind==='ships'?state?.assets?.port:state?.assets?.gear;const row=Array.isArray(rows)?rows.find(r=>r.id===id):null;return row?ownedLabel(state,kind,row):'#'+id;}
module.exports=Object.freeze({PATH,fromBody,inspectStore,fromStore,createMaster,lookup,typeLabel,ownedLabel,instanceLabel});
