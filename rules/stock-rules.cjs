'use strict'
// Check collection membership and total owned quantities independently of acquisition routes.
const { SHIP_ACTION, GEAR_ACTION, MOD_ACTION } = require('../bridge/request-interpreter.cjs')
const { positive } = require('../engine/asset-projection.cjs')
const { attachments, attachmentReferences } = require('./disposal-rules.cjs')
const acq = require('../engine/equipment-acquisition.cjs')
const shipAcq = require('../engine/ship-acquisition.cjs')
const { typeLabel } = require('../engine/master-data.cjs')
const result = (id, risk, unknown) => ({
  kind: risk.length || unknown.length ? 'confirm' : 'allow',
  status: risk.length ? 'KNOWN_RISK' : unknown.length ? 'UNKNOWN' : 'NO_OBJECTION',
  summary:
    id +
    ': ' +
    [...risk, ...unknown].join('; ') +
    (risk.length || unknown.length ? '' : 'No objection to configured scope.'),
  severe: risk,
  uncertain: unknown,
})
const missing = (id) => result(id, [], ['matching owned evidence unavailable'])
const index = (rows) =>
  Array.isArray(rows) &&
  rows.every((r) => positive(r?.id) && positive(r?.master)) &&
  new Set(rows.map((r) => r.id)).size === rows.length
    ? new Map(rows.map((r) => [r.id, r]))
    : null
function impact(action, state, kind, settings, positiveOnly = false) {
  const ships = index(state?.assets?.port),
    gear = index(state?.assets?.gear)
  const all = kind === 'ship' ? ships : gear
  if ((!ships && action.action !== GEAR_ACTION) || !all || !Array.isArray(action.ids)) return null
  const selected = new Set(action.ids)
  if (selected.size !== action.ids.length) return null
  const direct = new Set(),
    possible = new Set()
  let incomplete = false
  if ([SHIP_ACTION, MOD_ACTION].includes(action.action)) {
    for (const id of selected) {
      const s = ships.get(id)
      if (!s) {
        if (!positiveOnly) return null
        incomplete = true
        continue
      }
      if (kind === 'ship') {
        direct.add(id)
        continue
      }
      const ids = attachments(s)
      if (!ids) {
        if (!positiveOnly) return null
        incomplete = true
        continue
      }
      for (const item of ids) {
        if (!gear.has(item) || possible.has(item)) {
          if (!positiveOnly) return null
          incomplete = true
          continue
        }
        possible.add(item)
      }
    }
    // Any attached instance also referenced elsewhere makes the attachment projection ambiguous.
    if (kind === 'gear' && possible.size) {
      const seen = new Set()
      for (const s of ships.values()) {
        const ids = attachments(s)
        if (!ids) {
          if (!positiveOnly) return null
          incomplete = true
        }
        // Malformed rows can contradict a selected attachment, never add one.
        for (const item of ids ?? attachmentReferences(s)) {
          if (seen.has(item) || !gear.has(item)) {
            if (!positiveOnly) return null
            incomplete = true
            possible.delete(item)
          }
          seen.add(item)
        }
      }
    }
  } else if (action.action === GEAR_ACTION && kind === 'gear') {
    for (const id of selected) {
      if (!gear.has(id)) {
        if (!positiveOnly) return null
        incomplete = true
        continue
      }
      direct.add(id)
    }
  } else return null
  // For an explicit ordinary discard, count all verified attached IDs once.
  if (
    kind === 'gear' &&
    action.discard === 'DISCARD' &&
    (action.action === SHIP_ACTION ||
      (action.action === MOD_ACTION && acq.qualifiedModern(action, settings)))
  ) {
    for (const id of possible) direct.add(id)
    possible.clear()
  }
  return { all: [...all.values()], direct, possible, incomplete }
}
// Counts all observed instances, including assigned/locked; this is NOT eligible stock.
function bounds(i, masters) {
  const match = (r) => masters.includes(r.master)
  const rows = i.all.filter(match)
  const total = rows.length,
    direct = rows.filter((r) => i.direct.has(r.id)).length,
    possible = rows.filter((r) => i.possible.has(r.id)).length
  return { total, direct, possible, min: total - direct - possible, max: total - direct }
}
function selectedMasters(i) {
  return [
    ...new Set(
      i.all.filter((r) => i.direct.has(r.id) || i.possible.has(r.id)).map((r) => r.master)
    ),
  ]
}
function assessFloor(id, i, groups) {
  const risk = [],
    unknown = []
  for (const g of groups) {
    const b = bounds(i, g.masters)
    if (!b.direct && !b.possible) continue
    if (!positive(g.floor)) {
      unknown.push(g.label + ' floor unavailable')
      continue
    }
    const description =
      g.label +
      ' total ' +
      b.total +
      ' -> ' +
      (b.min === b.max ? b.max : b.min + '..' + b.max) +
      ' (floor ' +
      g.floor +
      ')'
    if (b.max < g.floor) risk.push(description + ' if selected loss occurs')
    else if (b.min < g.floor) unknown.push(description + '; possible nested loss')
  }
  return result(id, risk, unknown)
}
const shipActions = Object.freeze([SHIP_ACTION, MOD_ACTION]),
  gearActions = Object.freeze([GEAR_ACTION, SHIP_ACTION, MOD_ACTION])
function exactCollection(id, kind, actions) {
  return Object.freeze({
    id,
    actions,
    assess(action, state, settings) {
      const i = impact(action, state, kind, settings)
      if (!i) return missing(id)
      return assessFloor(
        id,
        i,
        selectedMasters(i).map((master) => ({
          masters: [master],
          floor: 1,
          label: typeLabel(state, kind === 'ship' ? 'ships' : 'gear', master),
        }))
      )
    },
  })
}
const gearCollection = exactCollection('EQ01', 'gear', gearActions)
const shipExactCollection = exactCollection('SHIP01_EXACT', 'ship', shipActions)
const shipCollection = Object.freeze({
  id: 'SHIP01',
  actions: shipActions,
  assess(action, state, settings) {
    const i = impact(action, state, 'ship')
    if (!i) return missing('SHIP01')
    const groups = new Map(),
      unknown = [],
      risk = []
    for (const master of selectedMasters(i)) {
      const f = shipAcq.family(master)
      if (!f) {
        unknown.push(typeLabel(state, 'ships', master) + ' family unmapped')
        continue
      }
      if (!groups.has(f.root))
        groups.set(f.root, {
          masters: f.members,
          label: typeLabel(state, 'ships', master) + ' family',
        })
    }
    // A remaining unmapped form cannot establish or disprove family membership.
    const unresolvedRemaining = i.all.some((r) => !i.direct.has(r.id) && !shipAcq.family(r.master))
    for (const g of groups.values()) {
      const b = bounds(i, g.masters)
      if (b.max === 0 && unresolvedRemaining)
        unknown.push(g.label + ' last known family copy; remaining unmapped forms')
      else if (b.max === 0)
        risk.push(
          g.label + ' total ' + b.total + ' -> 0; last mapped family copy if selected loss occurs'
        )
    }
    return result('SHIP01', risk, unknown)
  },
})
function reserve(id, kind, actions, key) {
  return Object.freeze({
    id,
    actions,
    assess(action, state, settings) {
      const i = impact(action, state, kind, settings)
      if (!i) return missing(id)
      const floors = settings[key] ?? {}
      return assessFloor(
        id,
        i,
        selectedMasters(i)
          .filter((master) => Object.hasOwn(floors, master))
          .map((master) => ({
            masters: [master],
            floor: floors[master],
            label: typeLabel(state, kind === 'ship' ? 'ships' : 'gear', master),
          }))
      )
    },
  })
}
const shipReserve = reserve('SHIP05', 'ship', shipActions, 'shipTotalFloors'),
  gearReserve = reserve('EQ06', 'gear', gearActions, 'gearTotalFloors')
// Route hints never grant or remove ship protection.
const shipAcquisition = Object.freeze({
  id: 'SHIP02',
  actions: shipActions,
  assess(action, state, settings) {
    const i = impact(action, state, 'ship', settings, state?.initializationObservation === true)
    if (!i) return missing('SHIP02')
    const policy = shipAcq.selection(settings.shipAcquisitionSelection)
    if (!policy) return result('SHIP02', [], ['explicit ship acquisition selection unresolved'])
    const risk = [],
      unknown = i.incomplete ? ['matching owned evidence unavailable'] : [],
      shipLossIds = []
    for (const master of selectedMasters(i)) {
      const b = bounds(i, [master]),
        tag = policy.classify(master),
        name = typeLabel(state, 'ships', master)
      if (tag === 'SELECTED' && b.direct) {
        risk.push(
          name +
            ' selected acquisition protection x' +
            b.direct +
            '; deliberate loss requires confirmation'
        )
        shipLossIds.push(
          i.all.filter((row) => row.master === master && i.direct.has(row.id)).map((row) => row.id)
        )
      }
      if (tag === 'UNKNOWN') unknown.push(name + ' selected family applicability unknown')
    }
    return { ...result('SHIP02', risk, unknown), shipLossIds }
  },
})
// The rare equipment list is independent of other keep rules.
const gearAcquisition = Object.freeze({
  id: 'EQ02',
  actions: gearActions,
  assess(action, state, settings) {
    const i = impact(action, state, 'gear', settings, state?.initializationObservation === true)
    if (!i) return missing('EQ02')
    const qualified =
      action.action === SHIP_ACTION ||
      (action.action === MOD_ACTION && acq.qualifiedModern(action, settings))
    if (qualified && action.discard === 'RETAIN') return result('EQ02', [], [])
    const confirmedDiscard = qualified && action.discard === 'DISCARD'
    const risk = [],
      unknown = i.incomplete ? ['matching owned evidence unavailable'] : [],
      gearLossIds = []
    for (const master of selectedMasters(i)) {
      const b = bounds(i, [master]),
        tag = acq.classify(master, settings),
        name = acq.label(master, state)
      if (tag === 'NOT_SELECTED') continue
      if (tag === 'UNKNOWN') {
        unknown.push(name + ' acquisition membership unknown')
        continue
      }
      if (b.direct || (confirmedDiscard && b.possible)) {
        risk.push(name + ' protected x' + (b.direct + b.possible) + '; selected disposal')
        gearLossIds.push(
          i.all.filter((row) => row.master === master && i.direct.has(row.id)).map((row) => row.id)
        )
      } else if (b.possible)
        unknown.push(
          name + ' protected x' + b.possible + '; possible nested loss, flag/variant unqualified'
        )
    }
    return { ...result('EQ02', risk, unknown), gearLossIds }
  },
})
module.exports = Object.freeze({
  shipCollection,
  shipExactCollection,
  gearCollection,
  shipReserve,
  gearReserve,
  shipAcquisition,
  gearAcquisition,
})
