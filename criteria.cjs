'use strict';
// Only registered rules run. Each rule supplies its own material settings.
const sort01=require('./sort01.cjs');
const {shipInvestment,gearInvestment}=require('./disposal-rules.cjs');
const stock=require('./stock-rules.cjs');
const modern=require('./modernization-rules.cjs');
const improve=require('./improvement-rules.cjs');
const item=require('./item-rules.cjs');
const expedition=require('./expedition-rule.cjs');
const remodel=require('./remodel-opportunity.cjs');
const copies=require('./copy-rules.cjs');
const registry=Object.freeze([sort01,require('./sortie-supplies.cjs'),shipInvestment,gearInvestment,...Object.values(stock),copies.ship,copies.gear,remodel.rule,modern.context,modern.utility,improve.collection,improve.reserve,improve.acquisition,improve.investment,item.use,item.goal,item.ribbon,expedition]);
// No fixture evidence may enter an actual rule evaluation.
const experimentSettings=Object.freeze({SORT01:true,ITEM_USE:true,ITEM_GOAL:true,ITEM_RIBBON:true});
function select(action,settings=experimentSettings){
 if(!settings||typeof settings!=='object')return [];
 return registry.filter(rule=>(rule.action===action||rule.actions?.includes(action))&&settings[rule.id]===true);
}
module.exports=Object.freeze({registry,select,experimentSettings});
