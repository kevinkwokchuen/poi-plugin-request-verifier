'use strict';
// Minimal read-only fields needed by SORT01. No master names, credentials, equipment or other data.
const positive=n=>Number.isSafeInteger(n)&&n>0;
const quantity=n=>Number.isSafeInteger(n)?n:null;
const offlineMember=n=>n==='1'||n===1;
function projectFleetFacts(decks,ships){
 if(!Array.isArray(decks)||!decks.length||decks.length>32||
    !Array.isArray(ships)||!ships.length||ships.length>2048)return null;
 const d=decks.map(x=>({id:x?.api_id,slots:Array.isArray(x?.api_ship)?[...x.api_ship]:null,mission:Array.isArray(x?.api_mission)?Object.freeze(x.api_mission.slice(0,3).map(quantity)):null}));
 const s=ships.map(x=>({id:x?.api_id,hp:quantity(x?.api_nowhp),max:quantity(x?.api_maxhp)}));
 if(d.some(x=>!positive(x.id)||!Array.isArray(x.slots)||!x.slots.length||x.slots.length>64||
     x.slots.some(v=>v!==-1&&!positive(v)))||s.some(x=>!positive(x.id))||
    new Set(d.map(x=>x.id)).size!==d.length||new Set(s.map(x=>x.id)).size!==s.length)return null;
 d.sort((a,b)=>a.id-b.id);s.sort((a,b)=>a.id-b.id);
 return Object.freeze({decks:Object.freeze(d.map(x=>Object.freeze({id:x.id,slots:Object.freeze(x.slots),mission:x.mission}))),
   ships:Object.freeze(s.map(x=>Object.freeze(x)))});
}
function projection(decks,ships,member){return offlineMember(member)?projectFleetFacts(decks,ships):null;}
function fromPort(data){return projection(data?.api_deck_port,data?.api_ship,data?.api_basic?.api_member_id);}
function fromStore(state){
 const info=state?.info;
 return state?.sortie?.combinedFlag===0&&info&&info.ships&&typeof info.ships==='object'&&
   Object.keys(info.ships).length<=2048?projection(info.fleets,Object.values(info.ships),info.basic?.api_member_id):null;
}
function matches(a,b){return !!a&&!!b&&JSON.stringify(a)===JSON.stringify(b);}
// Poi sortie/index, EO api_port/port and KC3Kai Kcsapi default an omitted
// PORT flag to zero. Never substitute the startup Redux default for PORT.
function observedFlag(body){
 const key='api_combined_flag';
 if(!plain(body))return null;
 const field=Object.getOwnPropertyDescriptor(body,key);
 if(!field)return key in body?null:{value:0,omitted:true};
 return Number.isSafeInteger(field.value)?{value:field.value,omitted:false}:null;
}
function ordinaryRoster(p){
 if(!p||p.decks.length<1||p.decks.length>4)return false;
 const roster=new Map(p.ships.map(x=>[x.id,x])),seen=new Set();
 for(const [i,d] of p.decks.entries()){
  if(d.id!==i+1||![6,7].includes(d.slots.length)||!d.mission||d.mission.length<2||
     (d.mission.length===3&&(!Number.isSafeInteger(d.mission[2])||d.mission[2]<0)))return false;
  const [status,mission]=d.mission;
  if(![0,1,2,3].includes(status)||(status===0?mission!==0:!positive(mission)))return false;
  let empty=false;
  for(const id of d.slots){
   if(id===-1){empty=true;continue;}
   const x=roster.get(id);
   if(empty||seen.has(id)||!x||!positive(x.hp)||!positive(x.max)||x.hp>x.max)return false;
   seen.add(id);
  }
  if(d.slots[0]===-1&&(status!==0||d.id===1))return false;
 }
 const [first]=p.decks;
 if(first.mission[0]!==0)return false;
 return true;
}
function portMode(body,stock,p){
 const flag=observedFlag(body);
 if(!flag)return 'invalid';
  if(stock?.sortie?.combinedFlag!==flag.value)return 'stockConflict';
  if(flag.value!==0)return flag.value>0?'positive':'negative';
 return rosterMode(flag,p);
}
function rosterMode(flag,p){
  if(!flag||flag.value!==0||!ordinaryRoster(p))return flag&&!flag.omitted?'explicitUnconfirmed':'unconfirmed';
 if(!flag.omitted)return 'explicit';
 // Preserve the observation for a staffed second deck. The sortie check
 // requires separate evidence before excluding a possible combined escort.
 const second=p.decks[1];
  if(!second)return 'single';
 if(second.mission[0]===1)return 'away';
 if(second.slots[0]===-1&&second.mission[0]===0)return 'empty';
 return 'observed';
}
function regularMap(area,map){
 // MAP register: Worlds 1 and 5 have six regular maps, the others five.
 return positive(area)&&area<=7&&positive(map)&&map<=((area===1||area===5)?6:5);
}
function ordinaryStart(projection,deck,area,map){
 if(!ordinaryRoster(projection)||!regularMap(area,map))return false;
 const d=projection?.decks.find(x=>x.id===deck);
  return !!d&&d.slots.length===6&&d.mission?.[0]===0&&d.mission[1]===0&&positive(d.slots[0]);
}
// KC3Kai copies deck stats independently of fleet state. Unused fields
// may grow. Never promote a chart statistic to roster or HP evidence.
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
function keyIssue(v,expected){
 if(!plain(v))return 'Type';
 const actual=Reflect.ownKeys(v);
 if(!expected.every(k=>actual.includes(k)))return 'MissingFields';
 return null;
}
const statisticIssue=v=>typeof v!=='number'?'Type':Number.isSafeInteger(v)&&v>=0?null:'Range';
function chartShapeFailure(body,deckCount){
 let issue=keyIssue(body,['api_deck_param']);
 if(issue)return 'chartRejectBody'+issue;
 const rows=body.api_deck_param;
 if(!Array.isArray(rows))return 'chartRejectRowsType';
 if(!rows.length||rows.length>32||deckCount<1||deckCount>32)return 'chartRejectRowCount';
 for(const row of rows){
  if(!plain(row))return 'chartRejectRowType';
  const optional=Object.hasOwn(row,'api_atp_value');
  issue=keyIssue(row,optional?['api_seiku_value','api_tp_value','api_atp_value']:['api_seiku_value','api_tp_value']);
  if(issue)return 'chartRejectRow'+issue;
  issue=statisticIssue(row.api_seiku_value);if(issue)return 'chartRejectSeiku'+issue;
  issue=statisticIssue(row.api_tp_value);if(issue)return 'chartRejectTp'+issue;
  if(optional){
   if(!plain(row.api_atp_value))return 'chartRejectAtpType';
   const keys=Object.keys(row.api_atp_value);
   if(!keys.length)return 'chartRejectAtpMissingFields';
   for(const k of keys)if(/^\d+$/.test(k)){
    issue=statisticIssue(row.api_atp_value[k]);if(issue)return 'chartRejectAtpStatistic'+issue;
   }
  }
 }
 return null;
}
// Damage is an observable fact, independent of authority to clear the request.
// Scan every uniquely corroborated occupied slot, including after a gap.
// Incomplete coverage can expose damage, never a negative health finding.
function selectedHealth(p,id){
 const d=p?.decks.find(x=>x.id===id);
 if(!d)return {hp:'UNKNOWN',coverage:'UNKNOWN'};
 const ships=new Map(p.ships.map(x=>[x.id,x])),counts=new Map();
 for(const key of d.slots)if(key!==-1)counts.set(key,(counts.get(key)||0)+1);
 let incomplete=d.slots.length<6||!positive(d.slots[0]),gap=false,risk=false;
 for(const key of counts.keys()){
  const s=ships.get(key);
  if(counts.get(key)!==1||!s||!positive(s.hp)||!positive(s.max)||s.hp>s.max)incomplete=true;
  else if(s.hp<=Math.floor(s.max/4))risk=true;
 }
 for(const key of d.slots){
  if(key===-1)gap=true;
  else if(gap)incomplete=true;
 }
 return {hp:risk?'HEAVY_DAMAGE':incomplete?'UNKNOWN':'NO_HEAVY_DAMAGE',
   coverage:incomplete?'INCOMPLETE':'COMPLETE'};
}
const selectedHP=(p,id)=>selectedHealth(p,id).hp;
const inferredMode=mode=>['away','empty'].includes(mode);
const CHART='/kcsapi/api_get_member/chart_additional_info';
module.exports=Object.freeze({ordinaryRoster,regularMap,selectedHealth,selectedHP,observedFlag,rosterMode,inferredMode,CHART,chartShapeFailure,fromPort,fromStore,matches,positive,projectFleetFacts,portMode,ordinaryStart});
