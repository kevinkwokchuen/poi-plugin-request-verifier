'use strict'
// Only a paired mapinfo read after this matched PORT can corroborate an event
// destination. Retain small numeric fields only. This never refreshes PORT.
const { ordinaryRoster, regularMap, positive } = require('./projection.cjs')
function eventMaps(body) {
  const rows = body?.api_map_info
  if (!Array.isArray(rows) || !rows.length || rows.length > 512) return []
  const seen = new Set(),
    maps = []
  for (const row of rows) {
    if (!positive(row?.api_id) || seen.has(row.api_id)) return []
    seen.add(row.api_id)
    const event = row.api_eventmap
    if (
      !event ||
      typeof event !== 'object' ||
      Array.isArray(event) ||
      ![1, 2].includes(event.api_state) ||
      ![0, 1, 2, 3, 4].includes(event.api_selected_rank)
    )
      continue
    const flags = row.api_sally_flag
    if (
      flags !== undefined &&
      (!Array.isArray(flags) ||
        flags.length !== 3 ||
        ![0, 1].includes(flags[0]) ||
        !Number.isSafeInteger(flags[1]) ||
        flags[1] < 0 ||
        flags[1] > 7 ||
        ![0, 1].includes(flags[2]))
    )
      continue
    maps.push({ id: row.api_id, single: flags?.[0], mask: flags?.[1] })
  }
  return maps
}
function idle(deck) {
  return (
    deck?.slots.length === 6 &&
    positive(deck.slots[0]) &&
    deck.mission?.[0] === 0 &&
    deck.mission[1] === 0 &&
    (deck.mission.length === 2 || deck.mission[2] === 0)
  )
}
// Poi derives sortieStatus on response. Resolve the held action before that
// response, without assuming that the previous sortie's participants apply.
function participants(witness, { deckId, areaId, mapId }) {
  const { projection, flag } = witness
  const both = deckId === 1
  const ids = both ? [1, 2] : [deckId]
  const unknown = (reason) => ({ ids, qualified: false, reason })
  if (![1, 2, 3].includes(flag)) return unknown('FORMATION_UNKNOWN')
  if (deckId === 2) return unknown('ESCORT_SELECTED_ALONE')
  if (![1, 3, 4].includes(deckId)) return unknown('DECK_UNAVAILABLE')
  if (
    !ordinaryRoster(projection) ||
    !idle(projection.decks[0]) ||
    !idle(projection.decks[1]) ||
    !idle(projection.decks[deckId - 1])
  )
    return unknown('ROSTER_UNCONFIRMED')
  if (!regularMap(areaId, mapId)) {
    // Match Poi's area + single digit map number, never an area threshold alone.
    const row =
      areaId > 7 && mapId <= 9 && witness.events?.find((m) => m.id === areaId * 10 + mapId)
    if (!row) return unknown('EVENT_MAP_UNCONFIRMED')
    // api_sally_flag is optional. Its second entry is a bitmask, not a type.
    if (both ? row.mask !== undefined && !(row.mask & (1 << (flag - 1))) : row.single === 0)
      return unknown('MAP_FORMATION_CONFLICT')
  } else if (both) return unknown('MAP_FORMATION_CONFLICT')
  return {
    ids,
    qualified: true,
    reason: both ? 'MAIN_AND_ESCORT_CHECKED' : 'SELECTED_DECK_CHECKED',
  }
}
module.exports = { eventMaps, participants }
