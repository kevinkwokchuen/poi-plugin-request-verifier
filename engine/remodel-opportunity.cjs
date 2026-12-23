'use strict'
// Source-era direct next-stage opportunities, not inventory, eligibility or a grant guarantee.
const data = require('../data/remodel-opportunity-data.json')
const support = require('../data/remodel-opportunity-paths.json')
const expansion = require('../data/remodel-opportunity-expansion-data.json')
const { SHIP_ACTION, MOD_ACTION } = require('../bridge/request-interpreter.cjs')
const { typeLabel } = require('./master-data.cjs')
const pos = (n) => Number.isSafeInteger(n) && n > 0
const bySource = new Map(),
  byGear = new Map()
for (const r of data.rows) {
  if (
    !pos(r.from) ||
    !pos(r.to) ||
    r.from === r.to ||
    !pos(r.level) ||
    bySource.has(r.from) ||
    !pos(r.costs?.ammo) ||
    !pos(r.costs?.steel) ||
    !Object.values(r.costs).every(pos) ||
    !Array.isArray(r.yields) ||
    !r.yields.length ||
    r.yields.some(
      (y) =>
        !pos(y.equipment) ||
        !(y.stars === null || (Number.isInteger(y.stars) && y.stars >= 0 && y.stars <= 10))
    )
  )
    throw Error('Invalid remodel opportunity record')
  const row = Object.freeze({
    ...r,
    costs: Object.freeze({ ...r.costs }),
    yields: Object.freeze(r.yields.map((y) => Object.freeze({ ...y }))),
  })
  bySource.set(row.from, row)
  for (const id of new Set(row.yields.map((y) => y.equipment))) {
    if (!byGear.has(id)) byGear.set(id, [])
    byGear.get(id).push(row.from)
  }
}
if (bySource.size !== 135 || byGear.size !== 88)
  throw Error('Remodel opportunity coverage mismatch')
const graph = new Map(bySource)
for (const r of support) {
  if (
    !pos(r.from) ||
    !pos(r.to) ||
    r.from === r.to ||
    !pos(r.level) ||
    graph.has(r.from) ||
    !pos(r.costs?.ammo) ||
    !pos(r.costs?.steel) ||
    !Object.values(r.costs).every(pos)
  )
    throw Error('Invalid remodel path edge')
  graph.set(
    r.from,
    Object.freeze({ ...r, costs: Object.freeze({ ...r.costs }), yields: Object.freeze([]) })
  )
}
if (graph.size !== 164) throw Error('Remodel path coverage mismatch')
// Preserve original transition order for saved settings. The qualified
// supplementary graph covers disjoint, newly selectable equipment IDs only.
const expandedGraph = new Map(),
  expandedByGear = new Map()
for (const r of expansion.rows) {
  if (
    !pos(r.from) ||
    !pos(r.to) ||
    r.from === r.to ||
    !pos(r.level) ||
    expandedGraph.has(r.from) ||
    !pos(r.costs?.ammo) ||
    !pos(r.costs?.steel) ||
    !Object.values(r.costs).every(pos) ||
    !Array.isArray(r.yields) ||
    r.yields.some(
      (y) =>
        !pos(y.equipment) ||
        byGear.has(y.equipment) ||
        !(y.stars === null || (Number.isInteger(y.stars) && y.stars >= 0 && y.stars <= 10))
    )
  )
    throw Error('Invalid supplemental remodel opportunity')
  const row = Object.freeze({
    ...r,
    costs: Object.freeze({ ...r.costs }),
    yields: Object.freeze(r.yields.map((y) => Object.freeze({ ...y }))),
  })
  expandedGraph.set(row.from, row)
  for (const id of new Set(row.yields.map((y) => y.equipment))) {
    if (!expandedByGear.has(id)) expandedByGear.set(id, [])
    expandedByGear.get(id).push(row.from)
  }
}
if (
  expandedGraph.size !== 416 ||
  expandedByGear.size !== 138 ||
  [...expandedGraph.values()].filter((r) => r.yields.length).length !== 411
)
  throw Error('Supplemental remodel coverage mismatch')
// No implicit reverse edge, family inference or previous-stage grant. No level or
// resource balance turns a possible future reward into owned equipment.
function opportunity(from, equipment) {
  const candidates = [graph.get(from), expandedGraph.get(from)]
  return (
    candidates.find((row) =>
      row?.yields.some((y) => equipment === undefined || y.equipment === equipment)
    ) ?? null
  )
}
function sources(equipment) {
  return carrierSources(equipment)
}
// Earlier forms can reach a documented later stage through exact supported edges.
// Return separate first-visit path opportunities, never merge alternative or prior yields.
function paths(from, equipment) {
  const selectedGraph = byGear.has(equipment) ? graph : expandedGraph
  const seen = new Set(),
    walk = [],
    out = []
  let current = from
  while (selectedGraph.has(current)) {
    if (seen.has(current)) throw Error('Cycle in remodel graph')
    seen.add(current)
    const edge = selectedGraph.get(current)
    walk.push(edge)
    const yields = edge.yields.filter((y) => y.equipment === equipment)
    if (yields.length)
      out.push(
        Object.freeze({
          steps: Object.freeze([...walk]),
          levelMin: Math.max(...walk.map((x) => x.level)),
          yields: Object.freeze(yields),
          costCoverage: 'PARTIAL',
          eligibility: 'UNKNOWN',
          currentStockCredit: 0,
        })
      )
    current = edge.to
  }
  return Object.freeze(out)
}
function historicalCarrierIndex() {
  const result = new Map()
  for (const [index, edges] of [
    [byGear, graph],
    [expandedByGear, expandedGraph],
  ]) {
    for (const id of index.keys()) {
      const eligible = [...edges.keys()].filter((from) => paths(from, id).length)
      if (eligible.length) result.set(id, Object.freeze(eligible))
    }
  }
  return result
}
// Match the old source lists only to validate previously saved settings.
// Never treat a retired choice as a new wildcard selection.
const former = historicalCarrierIndex()
function applyGains(edges, index) {
  for (const [from, row] of edges) {
    if (!row.startingCopies) continue
    const remaining = new Map(
      Object.entries(row.startingCopies).map(([id, count]) => [Number(id), count])
    )
    for (const [id, count] of remaining) {
      if (!pos(id) || !pos(count) || !row.yields.some((y) => y.equipment === id))
        throw Error('Invalid starting equipment count')
    }
    // Compare adjacent forms by master and quantity only, independent of stars.
    const gains = row.yields.filter(({ equipment: id }) => {
      const n = remaining.get(id) ?? 0
      if (!n) return true
      remaining.set(id, n - 1)
      return false
    })
    // Retain the edge even with zero gains, so later remodels stay reachable.
    edges.set(
      from,
      Object.freeze({
        ...row,
        startingCopies: Object.freeze(row.startingCopies),
        yields: Object.freeze(gains),
      })
    )
  }
  for (const [id, ids] of index)
    index.set(
      id,
      ids.filter((from) => edges.get(from).yields.some((y) => y.equipment === id))
    )
}
applyGains(graph, byGear)
applyGains(expandedGraph, expandedByGear)
// Keep the saved key for each gain step. The player sees its destination.
// Earlier forms count only along documented forward paths to that exact step.
const carriers = new Map()
for (const index of [byGear, expandedByGear]) {
  for (const [id, ids] of index) if (ids.length) carriers.set(id, Object.freeze([...ids]))
}
if (former.size !== 226 || carriers.size !== 188) throw Error('Remodel gain coverage mismatch')
function carrierSources(equipment) {
  return carriers.get(equipment) ?? Object.freeze([])
}
const equipmentTypes = () => Object.freeze([...carriers.keys()])
// A ship may reach two gains of the same item. Count it once across checked targets.
const earlier = new Map()
for (const [id, keys] of carriers) {
  const groups = new Map(keys.map((key) => [key, []]))
  for (const master of former.get(id)) {
    for (const path of paths(master, id)) {
      groups.get(path.steps.at(-1).from).push({ master, distance: path.steps.length })
    }
  }
  for (const [key, steps] of groups) {
    steps.sort((a, b) => b.distance - a.distance)
    groups.set(key, Object.freeze(steps.map((step) => step.master)))
  }
  earlier.set(id, groups)
}
function eligibleForms(id, keys) {
  const groups = earlier.get(id)
  return new Set(keys.flatMap((key) => groups?.get(key) ?? []))
}
// Explicit player-selected documented carrier floors, optionally narrowed to remodel targets.
// Count ships, not projected equipment copies. An empty array disables opportunity objections.
function selection(raw) {
  if (!Array.isArray(raw) || raw.length > byGear.size + expandedByGear.size) return null
  const used = new Set(),
    out = []
  for (const x of raw) {
    if (
      !x ||
      !pos(x.equipment) ||
      !pos(x.minCarriers) ||
      x.minCarriers > 4096 ||
      used.has(x.equipment) ||
      !former.has(x.equipment)
    )
      return null
    const allowed = former.get(x.equipment),
      chosen = x.sources === undefined ? allowed : x.sources
    if (
      !Array.isArray(chosen) ||
      !chosen.length ||
      new Set(chosen).size !== chosen.length ||
      !chosen.every((id) => allowed.includes(id))
    )
      return null
    used.add(x.equipment)
    const eligible = carrierSources(x.equipment)
    const active = x.sources === undefined ? eligible : chosen.filter((id) => eligible.includes(id))
    if (active.length)
      out.push(
        Object.freeze({
          equipment: x.equipment,
          minCarriers: x.minCarriers,
          sources: Object.freeze(active),
        })
      )
  }
  return Object.freeze(out)
}
const result = (risk = [], uncertain = []) => ({
  kind: risk.length || uncertain.length ? 'confirm' : 'allow',
  status: risk.length ? 'KNOWN_RISK' : uncertain.length ? 'UNKNOWN' : 'NO_OBJECTION',
  summary:
    'SHIP_REMODEL_OPPORTUNITY: ' +
    ([...risk, ...uncertain].join('; ') ||
      'No objection to selected documented carrier retention.'),
  severe: risk,
  uncertain,
})
const rule = Object.freeze({
  id: 'SHIP_REMODEL_OPPORTUNITY',
  actions: Object.freeze([SHIP_ACTION, MOD_ACTION]),
  assess(action, state, settings) {
    const selected = selection(settings?.remodelOpportunitySelection)
    if (!selected)
      return result([], ['Explicit documented remodel opportunity selection unavailable'])
    if (!selected.length) return result()
    const ships = state?.assets?.port
    if (
      !Array.isArray(ships) ||
      !ships.every((s) => pos(s?.id) && pos(s?.master)) ||
      new Set(ships.map((s) => s.id)).size !== ships.length ||
      !Array.isArray(action.ids) ||
      !action.ids.length ||
      !action.ids.every(pos) ||
      new Set(action.ids).size !== action.ids.length
    )
      return result([], ['Ship roster or selected materials unresolved'])
    const lost = new Set(action.ids),
      byId = new Map(ships.map((s) => [s.id, s]))
    if (
      action.ids.some((id) => !byId.has(id)) ||
      (action.action === MOD_ACTION && (!byId.has(action.targetId) || lost.has(action.targetId)))
    )
      return result([], ['Selected ship or modernization target unresolved'])
    const risk = []
    for (const p of selected) {
      const forms = eligibleForms(p.equipment, p.sources)
      const carriers = ships.filter((s) => forms.has(s.master))
      const removed = carriers.filter((s) => lost.has(s.id)),
        remaining = carriers.length - removed.length
      if (!removed.length || remaining >= p.minCarriers) continue
      const gear = typeLabel(state, 'gear', p.equipment)
      const names = [...new Set(removed.map((s) => typeLabel(state, 'ships', s.master)))].join(', ')
      risk.push(
        gear +
          ' documented remodel carriers ' +
          carriers.length +
          ' -> ' +
          remaining +
          ' (selected floor ' +
          p.minCarriers +
          '); ' +
          names +
          ' conditional opportunity lost if consumed; not current equipment stock'
      )
    }
    return result(risk)
  },
})
module.exports = Object.freeze({
  opportunity,
  sources,
  paths,
  carrierSources,
  eligibleForms,
  equipmentTypes,
  selection,
  rule,
})
