'use strict'
const { START } = require('../bridge/request-interpreter.cjs')
const { lookup } = require('../engine/master-data.cjs')

// Departure only. Use the participating decks already resolved for this
// request, independently of whether the heavy-damage criterion is enabled.
function assess(action, state) {
  const severe = [],
    uncertain = []
  const a = state?.assets,
    ships = a?.port,
    decks = a?.fleet?.decks,
    group = state?.participation
  const ids = group?.ids ?? [action.deckId]
  const observed = state?.initializationObservation === true
  if ((state?.commit !== 'MATCH' && !observed) || !Array.isArray(ships) || !Array.isArray(decks)) {
    uncertain.push('Supply inventory unavailable')
  } else {
    if (observed && state.commit !== 'MATCH') uncertain.push('Supply inventory unavailable')
    if (group ? !group.qualified : state.flag !== 0) uncertain.push('Unconfirmed participants')
    const byId = new Map(ships.map((s) => [s.id, s]))
    if (!ids.length || byId.size !== ships.length) uncertain.push('Ambiguous ship identities')
    const used = new Set(),
      duplicate = new Set()
    for (const d of decks)
      for (const id of d.slots) {
        if (used.has(id)) duplicate.add(id)
        used.add(id)
      }
    for (const deck of ids) {
      const row = decks.find((d) => d.id === deck)
      if (
        !row ||
        (observed && decks.filter((d) => d.id === deck).length !== 1) ||
        !row.slots.length ||
        row.slots[0] === -1
      ) {
        uncertain.push('Missing deck')
        continue
      }
      if (row.mission?.[0] !== 0 || row.mission[1] !== 0 || ![6, 7].includes(row.slots.length))
        uncertain.push('Fleet state unavailable')
      row.slots.forEach((id, i) => {
        if (id === -1) return
        const ship = byId.get(id)
        if (!ship || duplicate.has(id)) {
          uncertain.push('Missing or ambiguous participant')
          return
        }
        const model = lookup(state, 'ships', ship.master)
        const shortages = []
        for (const [label, current, max] of [
          ['Fuel', ship.fuel, model?.fuel],
          ['Ammunition', ship.bull, model?.ammo],
        ]) {
          if (
            !Number.isSafeInteger(current) ||
            current < 0 ||
            !Number.isSafeInteger(max) ||
            max <= 0 ||
            current > max
          ) {
            uncertain.push(label + ' unavailable')
          } else if (current < max) shortages.push(label + ' ' + current + '/' + max)
        }
        if (shortages.length) severe.push({ deck, slot: i + 1, id, shortages })
      })
    }
  }
  const status = severe.length ? 'KNOWN_RISK' : uncertain.length ? 'UNKNOWN' : 'NO_OBJECTION'
  return {
    kind: status === 'NO_OBJECTION' ? 'allow' : 'confirm',
    status,
    severe,
    uncertain,
    summary:
      'SORTIE_SUPPLIES: ' +
      (severe.length
        ? 'Incomplete supplies'
        : uncertain.length
        ? 'Supply data incomplete'
        : 'Full supplies'),
  }
}
module.exports = Object.freeze({ id: 'SORTIE_SUPPLIES', action: START, assess })
