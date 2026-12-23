'use strict'
// Use observed recipe details to check the material cost of the selected improvement.
const { IMP_ACTION } = require('../bridge/request-interpreter.cjs')
const { positive } = require('../engine/asset-projection.cjs')
const { attachments } = require('./disposal-rules.cjs')
const acq = require('../engine/equipment-acquisition.cjs')
const { typeLabel } = require('../engine/master-data.cjs')
const actions = Object.freeze([IMP_ACTION])
const integer = (n) => Number.isSafeInteger(n) && n >= 0
const byId = (rows) =>
  Array.isArray(rows) &&
  rows.every((r) => positive(r?.id) && positive(r?.master)) &&
  new Set(rows.map((r) => r.id)).size === rows.length
    ? new Map(rows.map((r) => [r.id, r]))
    : null
function plan(action, state, settings) {
  const p = state?.assets,
    gear = byId(p?.gear),
    ships = byId(p?.port),
    d = p?.detail
  const bad = (issue) => ({ issue })
  if (!gear || !ships) return bad('matching ship/gear inventory missing')
  const target = gear.get(action.targetId)
  if (!target) return bad('owned improvement target missing')
  if (
    !d ||
    d.recipeId !== action.recipeId ||
    d.targetId !== action.targetId ||
    !Number.isFinite(d.observedAt) ||
    performance.now() - d.observedAt < 0
  )
    return bad('matching fresh recipe detail missing')
  const v = d.payload
  if (!v || ![0, 1].includes(v.api_change_flag)) return bad('change flag unqualified')
  const pair = (id, num) =>
    integer(v[id]) &&
    integer(v[num]) &&
    ((v[id] === 0 && v[num] === 0) || (positive(v[id]) && positive(v[num])))
  if (
    !require('../services/runtime-evidence.cjs').detailPayload(v) ||
    !pair('api_req_slot_id', 'api_req_slot_num')
  )
    return bad('missing/incomplete demand pair')
  // Kit costs and unrelated locks do not determine equipment demand.
  if (d.context !== 'PAIRED_STOCK_DETAIL') return bad('unmatched recipe detail')
  const rows = [...gear.values()],
    linked = new Set()
  for (const ship of ships.values()) {
    for (const id of attachments(ship) ?? []) linked.add(id)
  }
  // Add both material groups before testing a minimum.
  const demands = new Map()
  for (const suffix of ['', '2']) {
    const id = v['api_req_slot_id' + suffix],
      n = v['api_req_slot_num' + suffix]
    if (n) demands.set(id, (demands.get(id) ?? 0) + n)
  }
  const change = v.api_change_flag === 1
  const relevant = new Set([...demands.keys(), ...(change ? [target.master] : [])])
  const counts = [...relevant].map((type) => {
    const total = rows.filter((e) => e.master === type).length
    const loss = demands.get(type) ?? 0,
      transition = change && target.master === type ? 1 : 0
    return { type, total, loss, transition, min: total - loss - transition, max: total - loss }
  })
  // An ordinary material cannot be the target, locked, assigned or already
  // improved. Missing fields do not exclude a potentially selected copy.
  const candidate = (row) =>
    row.id !== target.id &&
    demands.has(row.master) &&
    row.locked !== 1 &&
    !linked.has(row.id) &&
    !(integer(row.stars) && row.stars > 0 && row.stars <= 10)
  return { target, counts, change, candidate }
}
function result(id, risk = [], unknown = [], pass = 'No objection to this rule') {
  return {
    kind: risk.length || unknown.length ? 'confirm' : 'allow',
    status: risk.length ? 'KNOWN_RISK' : unknown.length ? 'UNKNOWN' : 'NO_OBJECTION',
    summary: id + ': ' + (risk.length || unknown.length ? [...risk, ...unknown].join('; ') : pass),
    severe: risk,
    uncertain: unknown,
  }
}
// A fresh material demand can identify a protected type without
// qualifying the remainder of the recipe, eligibility, branch or server selection.
function protectedCosts(action, state, settings) {
  const p = state?.assets,
    d = p?.detail,
    gear = byId(p?.gear),
    ships = byId(p?.port),
    now = performance.now()
  if (
    !gear ||
    !ships ||
    !d ||
    d.recipeId !== action.recipeId ||
    d.targetId !== action.targetId ||
    !gear.has(action.targetId) ||
    !Number.isFinite(d.observedAt) ||
    now - d.observedAt < 0
  )
    return []
  const v = d.payload,
    totals = new Map()
  for (const suffix of ['', '2']) {
    const id = v?.['api_req_slot_id' + suffix],
      n = v?.['api_req_slot_num' + suffix]
    if (positive(id) && positive(n) && acq.classify(id, settings) === 'PROTECTED')
      totals.set(id, (totals.get(id) ?? 0) + n)
  }
  return [...totals].map(([id, quantity]) => ({ name: acq.label(id, state), quantity }))
}
function protectedDemandHint(action, state, settings) {
  const costs = protectedCosts(action, state, settings)
  return costs.length
    ? costs.map((c) => c.name + ' observed protected equipment demand x' + c.quantity).join(', ') +
        '. Possible consumption, complete recipe and selection unqualified'
    : null
}
function rule(id, evaluate) {
  return Object.freeze({
    id,
    actions,
    assess(action, state, settings) {
      const p = plan(action, state, settings)
      if (!p.issue) {
        const verdict = evaluate(p, settings, state)
        if (id === 'EQ02') verdict.possibleCosts = protectedCosts(action, state, settings)
        return verdict
      }
      // An unresolved recipe cannot implicate a type that is absent from
      // a verified inventory. Never use this shortcut for an unresolved target.
      const gear = byId(state?.assets?.gear)
      if (state?.assets?.gearEvidence && gear?.has(action.targetId)) {
        const rows = [...gear.values()]
        if (
          id === 'EQ06' &&
          !rows.some((e) => Object.hasOwn(settings.gearTotalFloors ?? {}, e.master))
        )
          return result(id)
        if (id === 'EQ02' && rows.every((e) => acq.classify(e.master, settings) === 'NOT_SELECTED'))
          return result(id)
        if (id === 'EQ04' && rows.every((e) => integer(e.stars) && e.stars < 6)) return result(id)
      }
      const hint = id === 'EQ02' ? protectedDemandHint(action, state, settings) : null
      const verdict = result(id, [], [...(hint ? [hint] : []), p.issue])
      if (hint) verdict.possibleCosts = protectedCosts(action, state, settings)
      return verdict
    },
  })
}
function floors(id, p, settings, exact, state) {
  const risk = [],
    unknown = []
  for (const c of p.counts) {
    const floor = exact ? 1 : settings.gearTotalFloors?.[c.type]
    if (floor === undefined) continue
    // A target cannot also be a consumable, even for a same-type recipe.
    if (c.loss > c.total - Number(c.type === p.target.master)) {
      unknown.push('Material count conflicts with owned stock')
      continue
    }
    if (!positive(floor)) {
      unknown.push('invalid configured floor')
      continue
    }
    const after = c.min === c.max ? c.min : c.min + '..' + c.max
    const summary =
      typeLabel(state, 'gear', c.type) +
      ' total ' +
      c.total +
      ' -> ' +
      after +
      ' (floor ' +
      floor +
      ')'
    if (c.max < floor) risk.push(summary + ' if accepted demand consumed')
    else if (c.min < floor) unknown.push(summary + '; possible target type transition')
  }
  return result(id, risk, unknown)
}
const collection = rule('EQ01', (p, s, state) => floors('EQ01', p, s, true, state))
const reserve = rule('EQ06', (p, s, state) => floors('EQ06', p, s, false, state))
const acquisition = rule('EQ02', (p, s, state) => {
  const risk = [],
    unknown = []
  for (const c of p.counts) {
    const tag = acq.classify(c.type, s),
      name = acq.label(c.type, state)
    if (tag === 'NOT_SELECTED') continue
    if (tag === 'PROTECTED') {
      if (c.loss) risk.push(name + ' protected demand ' + c.loss)
      if (c.transition) unknown.push(name + ' possible protected target transition')
    } else unknown.push(name + ' acquisition membership unknown')
  }
  return result('EQ02', risk, unknown)
})
const investment = rule('EQ04', (p) => {
  // Normal improvement keeps the target. A conversion can replace it.
  if (!p.change) return result('EQ04')
  const stars = p.target.stars
  if (!integer(stars) || stars > 10)
    return result('EQ04', [], ['Conversion target stars unresolved'])
  return result('EQ04', [], stars >= 6 ? ['Improved conversion target may change type'] : [])
})
module.exports = Object.freeze({
  plan,
  collection,
  reserve,
  acquisition,
  investment,
  protectedDemandHint,
})
