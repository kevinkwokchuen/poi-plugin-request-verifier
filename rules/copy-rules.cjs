'use strict'
// Explicit selected owned-copy protection. The service checks the account and exact master before evaluation.
const R = require('../bridge/request-interpreter.cjs'),
  { attachments, attachmentReferences } = require('./disposal-rules.cjs'),
  { qualifiedModern } = require('../engine/equipment-acquisition.cjs'),
  { lookup } = require('../engine/master-data.cjs'),
  { family } = require('../engine/ship-acquisition.cjs'),
  improve = require('./improvement-rules.cjs')
const pos = (n) => Number.isSafeInteger(n) && n > 0
const index = (rows) =>
  Array.isArray(rows) &&
  rows.every((r) => pos(r?.id) && pos(r.master)) &&
  new Set(rows.map((r) => r.id)).size === rows.length
    ? new Map(rows.map((r) => [r.id, r]))
    : null
function result(id, risk = [], unknown = []) {
  return {
    kind: risk.length || unknown.length ? 'confirm' : 'allow',
    status: risk.length ? 'KNOWN_RISK' : unknown.length ? 'UNKNOWN' : 'NO_OBJECTION',
    summary:
      id +
      ': ' +
      ([...risk, ...unknown].join('; ') || 'No objection to selected individual copies.'),
    severe: risk,
    uncertain: unknown,
  }
}
const label = (s, k, r) => {
  const n =
    lookup(s, k, r.master)?.name ??
    (k === 'ships' ? 'Selected ship copy' : 'Selected equipment copy')
  return (
    n +
    (k === 'ships' && Number.isInteger(r.lv)
      ? ' Lv.' + r.lv
      : k === 'gear' && Number.isInteger(r.stars)
      ? ' ★' + r.stars
      : '')
  )
}
function direct(kind, selected, ids, inv, state, risk, unknown, possible = false, lossIds) {
  for (const x of selected) {
    if (!ids.has(x.id)) continue
    const row = inv?.get(x.id)
    const same =
      row &&
      (row.master === x.master ||
        (kind === 'ships' && family(row.master) && family(row.master) === family(x.master)))
    if (!same) {
      unknown.push(label(state, kind, x) + ' selected copy identity changed or unresolved')
      continue
    }
    const s = label(state, kind, row) + ' selected individual copy'
    if (possible) unknown.push(s + ' may be consumed or destroyed')
    else {
      risk.push(s + ' would be removed if the request succeeds')
      lossIds?.push([row.id])
    }
  }
}
const ship = Object.freeze({
  id: 'SHIP_COPY',
  actions: [R.SHIP_ACTION, R.MOD_ACTION],
  assess(a, s, p) {
    const selected = p.shipCopies ?? []
    if (!selected.length) return result('SHIP_COPY')
    const risk = [],
      unknown = [],
      shipLossIds = []
    direct(
      'ships',
      selected,
      new Set(a.ids),
      index(s?.assets?.port),
      s,
      risk,
      unknown,
      false,
      shipLossIds
    )
    return { ...result('SHIP_COPY', risk, unknown), shipLossIds }
  },
})
const gear = Object.freeze({
  id: 'GEAR_COPY',
  actions: [R.GEAR_ACTION, R.SHIP_ACTION, R.MOD_ACTION, R.IMP_ACTION],
  assess(a, s, p) {
    const selected = p.gearCopies ?? []
    if (!selected.length) return result('GEAR_COPY')
    const inv = index(s?.assets?.gear),
      risk = [],
      unknown = [],
      gearLossIds = []
    const finish = () => ({ ...result('GEAR_COPY', risk, unknown), gearLossIds })
    if (a.action === R.GEAR_ACTION) {
      direct('gear', selected, new Set(a.ids), inv, s, risk, unknown, false, gearLossIds)
      return finish()
    }
    if ([R.SHIP_ACTION, R.MOD_ACTION].includes(a.action)) {
      const qualified = a.action === R.SHIP_ACTION || qualifiedModern(a, p)
      if (qualified && a.discard === 'RETAIN') return finish()
      const ships = index(s?.assets?.port)
      if (!ships || !inv) {
        unknown.push('Matching attachment inventory unavailable for selected copies')
        return finish()
      }
      const linked = new Set(),
        targets = new Set(a.ids),
        seen = new Set(),
        ambiguous = new Set()
      const observed = s.initializationObservation === true
      for (const row of ships.values()) {
        const ids = attachments(row)
        if (!ids || ids.some((id) => seen.has(id) || !inv.has(id))) {
          unknown.push('Attachment coverage unresolved for selected copies')
          if (!observed) return finish()
        }
        for (const id of ids ?? attachmentReferences(row)) {
          if (seen.has(id) || !inv.has(id)) ambiguous.add(id)
          seen.add(id)
          // A malformed row contributes conflict evidence only.
          if (ids && targets.has(row.id)) linked.add(id)
        }
      }
      if ([...targets].some((id) => !ships.has(id))) {
        unknown.push('Selected material ship identity unavailable')
        if (!observed) return finish()
      }
      for (const id of ambiguous) linked.delete(id)
      direct(
        'gear',
        selected,
        linked,
        inv,
        s,
        risk,
        unknown,
        !(qualified && a.discard === 'DISCARD'),
        gearLossIds
      )
      return finish()
    }
    if (a.action !== R.IMP_ACTION) return finish()
    const plan = improve.plan(a, s, p)
    if (plan.issue) {
      unknown.push('Selected equipment copy consumption cannot be excluded: ' + plan.issue)
      return finish()
    }
    // Type demand is not an owned-copy selector. Warn only for a possible relevant selected copy.
    if (a.action === R.IMP_ACTION && plan.change)
      direct('gear', selected, new Set([a.targetId]), inv, s, risk, unknown, true)
    const types = new Set(plan.counts.filter((c) => c.loss > 0).map((c) => c.type))
    if (!types.size) return finish()
    for (const x of selected) {
      const row = inv?.get(x.id)
      if (!row) {
        if (types.has(x.master))
          unknown.push(label(s, 'gear', x) + ' selected copy stock unresolved')
        continue
      }
      if (!types.has(row.master) && !types.has(x.master)) continue
      if (row.id === a.targetId || (row.master === x.master && !plan.candidate(row))) continue
      unknown.push(
        label(s, 'gear', row) +
          ' selected individual copy may be in the demand; exact server selection not established'
      )
    }
    return finish()
  },
})
module.exports = Object.freeze({ ship, gear })
