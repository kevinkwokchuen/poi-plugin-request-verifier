'use strict'
// Only registered rules run. Each rule supplies its own material settings.
const sort01 = require('../rules/sort01.cjs')
const { shipInvestment, gearInvestment } = require('../rules/disposal-rules.cjs')
const stock = require('../rules/stock-rules.cjs')
const modern = require('../rules/modernization-rules.cjs')
const improve = require('../rules/improvement-rules.cjs')
const item = require('../rules/item-rules.cjs')
const expedition = require('../rules/expedition-rule.cjs')
const remodel = require('./remodel-opportunity.cjs')
const copies = require('../rules/copy-rules.cjs')
const registry = Object.freeze([
  sort01,
  require('../rules/sortie-supplies.cjs'),
  shipInvestment,
  gearInvestment,
  ...Object.values(stock),
  copies.ship,
  copies.gear,
  remodel.rule,
  modern.context,
  modern.utility,
  improve.collection,
  improve.reserve,
  improve.acquisition,
  improve.investment,
  item.use,
  item.goal,
  item.ribbon,
  expedition,
  require('../rules/expedition-requirements.cjs'),
  require('../rules/expedition-great-success.cjs'),
  ...require('../rules/readiness.cjs').rules,
])
// Evaluate only explicitly supplied, enabled player rules.
function select(action, settings) {
  if (!settings || typeof settings !== 'object') return []
  return registry.filter(
    (rule) =>
      (rule.action === action || rule.actions?.includes(action)) && settings[rule.id] === true
  )
}
module.exports = Object.freeze({ registry, select })
