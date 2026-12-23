'use strict'
// Check observed fuel and ammo only. Supply alone cannot establish mission success.
const { EXP_ACTION } = require('../bridge/request-interpreter.cjs')
const { lookup, ownedLabel, typeLabel } = require('../engine/master-data.cjs')
const valid = (n) => Number.isSafeInteger(n) && n >= 0,
  positive = (n) => valid(n) && n > 0
function assess(action, state, settings) {
  const result = (kind, status, summary, severe = [], uncertain = []) => ({
    kind,
    status,
    summary: 'EXPED01: ' + summary,
    severe,
    uncertain,
  })
  const unknown = (reason) =>
    result('confirm', 'UNKNOWN', reason + '. Confirm or cancel.', [], [reason])
  const fleet = state?.assets?.fleet,
    ships = state?.assets?.port
  if (!state?.currentSupply || !fleet || !Array.isArray(ships))
    return unknown('Current fleet supplies unavailable')
  // Expedition Supplies has no mission-success, unlock or combined-mode rule.
  const deck = fleet.decks.find((d) => d.id === action.deckId)
  if (![2, 3, 4].includes(action.deckId) || !deck || ![6, 7].includes(deck.slots?.length))
    return unknown('Selected deck missing or incomplete')
  const severe = [],
    uncertain = [],
    supplyRows = []
  if (
    !positive(deck.slots[0]) ||
    deck.slots.some((v, i) => i > 0 && positive(v) && deck.slots[i - 1] === -1)
  )
    uncertain.push('incomplete selected fleet')
  const ids = deck.slots.filter(positive)
  if (!ids.length) return unknown('No qualified participating ships')
  const unique = [...new Set(ids)]
  if (state.supplyConflicts?.some((id) => id === null || unique.includes(id)))
    uncertain.push('conflicting supply response')
  if (unique.length !== ids.length) uncertain.push('duplicate participant')
  for (const id of unique) {
    if (
      ids.filter((x) => x === id).length !== 1 ||
      fleet.decks.some((d) => d.id !== deck.id && d.slots.includes(id))
    ) {
      uncertain.push('#' + id + ' ambiguous fleet assignment')
      continue
    }
    const rows = ships.filter((s) => s.id === id)
    if (rows.length !== 1) {
      uncertain.push('#' + id + ' missing/ambiguous owned ship')
      continue
    }
    const s = rows[0],
      m = lookup(state, 'ships', s.master),
      max = m ? [m.fuel, m.ammo] : null,
      name = ownedLabel(state, 'ships', s)
    if (!positive(s.master) || !Array.isArray(max)) {
      uncertain.push(name + ' missing matched master capacities')
      continue
    }
    // Keep the two readings together for this owned ship, in fleet order.
    const row = { name: typeLabel(state, 'ships', s.master), fuel: null, ammo: null }
    for (const [i, label, current] of [
      [0, 'fuel', s.fuel],
      [1, 'ammo', s.bull],
    ]) {
      const capacity = max[i]
      if (!valid(current) || !positive(capacity) || current > capacity) {
        uncertain.push(name + ' ' + label + ' invalid/missing')
        continue
      }
      row[label] = { current, full: capacity }
      if (current < capacity) severe.push(name + ' ' + label + ' ' + current + '/' + capacity)
    }
    // Conflicting charge data still warrants review, but cannot prove a deficit.
    if (
      !state.supplyConflicts?.some((x) => x === null || x === id) &&
      [row.fuel, row.ammo].some((v) => v && v.current < v.full)
    )
      supplyRows.push(row)
  }
  if (severe.length)
    return {
      ...result(
        'confirm',
        'KNOWN_RISK',
        'HIGH PRIORITY - incomplete supply (matched master maxima): ' + severe.join(', '),
        severe,
        uncertain
      ),
      supplyRows,
    }
  if (uncertain.length) return unknown('Participating supply unresolved: ' + uncertain.join(', '))

  return result(
    'allow',
    'NO_OBJECTION',
    'All ' +
      unique.length +
      ' participating ships have full fuel/ammo under matched master maxima. No objection to this supply rule alone.'
  )
}
module.exports = Object.freeze({ id: 'EXPED01', action: EXP_ACTION, assess })
