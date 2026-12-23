'use strict'
// The rare equipment list applies to every copy of each selected master ID.
// No dynamic external lookup. Names are documentary master names, not live master validation.
const { MOD_ACTION } = require('../bridge/request-interpreter.cjs')
const data = require('../data/acquisition-data.json')
const members = Object.freeze({ ...data.protected })
const known = new Set(data.knownIds)
if (
  Object.keys(members).length !== 176 ||
  known.size !== 584 ||
  data.knownIds.length !== 584 ||
  Object.keys(members).some(
    (k) => !known.has(Number(k)) || typeof members[k] !== 'string' || !members[k].length
  )
)
  throw Error('Invalid rare equipment policy identity')
function classify(master, settings) {
  if (!Number.isSafeInteger(master) || master <= 0) return 'UNKNOWN'
  // Explicit type selections include future copies and do not change the rare list.
  if (settings?.gearKeepAll?.includes(master)) return 'PROTECTED'
  if (settings?.rareEnabled === false) return 'NOT_SELECTED'
  if (!known.has(master)) return 'UNKNOWN'
  return Object.hasOwn(members, master) &&
    !(settings?.protectedEquipmentExcluded ?? []).includes(master)
    ? 'PROTECTED'
    : 'NOT_SELECTED'
}
function label(master, state) {
  const n = require('./master-data.cjs').lookup(state, 'gear', master)?.name
  return n
    ? n + ' (E' + master + ')'
    : Object.hasOwn(members, master)
    ? members[master] + ' (E' + master + ')'
    : 'E' + master
}
// Only the equipment disposition is qualified. Feed type is independent
// of the flag and never establishes special material eligibility or success.
function qualifiedModern(action) {
  return (
    action.valid === true &&
    action.action === MOD_ACTION &&
    ['RETAIN', 'DISCARD'].includes(action.discard)
  )
}
module.exports = Object.freeze({ classify, label, qualifiedModern })
