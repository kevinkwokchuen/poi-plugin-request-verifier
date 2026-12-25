'use strict'
// Bounded successful stock-response deltas. Never use Redux alone to invent data.
const fleet = require('../engine/projection.cjs'),
  asset = require('../engine/asset-projection.cjs')
const CHARGE = '/kcsapi/api_req_hokyu/charge',
  CHANGE = '/kcsapi/api_req_hensei/change',
  SHIP3 = '/kcsapi/api_get_member/ship3',
  SHIPDECK = '/kcsapi/api_get_member/ship_deck'
const refit = require('../engine/refit.cjs')
const paths = new Set([CHARGE, CHANGE, SHIP3, SHIPDECK, ...refit.paths])
const positive = (n) => Number.isSafeInteger(n) && n > 0
const nonnegative = (n) => Number.isSafeInteger(n) && n >= 0
const positiveText = (v) => typeof v === 'string' && /^[1-9][0-9]{0,8}$/.test(v)
const integerText = (v) => typeof v === 'string' && /^(0|[1-9][0-9]{0,8})$/.test(v)
const plain = (b) => !!b && [Object.prototype, null].includes(Object.getPrototypeOf(b))
function decode(path, b, request) {
  if (
    !plain(b) ||
    b.api_verno !== '1' ||
    (request
      ? typeof b.api_token !== 'string' || !b.api_token.length || b.api_token.length > 4096
      : Object.hasOwn(b, 'api_token'))
  )
    return null
  const exact = (fields) =>
    Object.keys(b).every((k) => fields.includes(k) || k === 'api_verno' || k === 'api_token')
  if (refit.paths.has(path)) return refit.decode(path, b, exact, positiveText, integerText)
  if (path === CHARGE) {
    if (
      !exact(['api_kind', 'api_id_items', 'api_onslot']) ||
      !['1', '2', '3'].includes(b.api_kind) ||
      (b.api_onslot !== undefined && !['0', '1'].includes(b.api_onslot)) ||
      typeof b.api_id_items !== 'string' ||
      b.api_id_items.length > 800
    )
      return null
    const parts = b.api_id_items.split(',')
    if (
      parts.length > 64 ||
      parts.some((x) => !positiveText(x)) ||
      new Set(parts).size !== parts.length
    )
      return null
    return { ids: parts.map(Number), kind: b.api_kind, onslot: b.api_onslot }
  }
  if (path === CHANGE) {
    if (
      !exact(['api_id', 'api_ship_idx', 'api_ship_id']) ||
      !positiveText(b.api_id) ||
      !integerText(b.api_ship_idx) ||
      !(positiveText(b.api_ship_id) || ['-1', '-2'].includes(b.api_ship_id))
    )
      return null
    return { deck: Number(b.api_id), pos: Number(b.api_ship_idx), ship: Number(b.api_ship_id) }
  }
  if (path === SHIP3 || path === SHIPDECK) {
    const field = path === SHIP3 ? 'api_shipid' : 'api_deck_rid'
    if (path === SHIPDECK) {
      // Stock uses one deck ID or the main and escort pair in that order.
      // Reject partial numeric parses, duplicates and arbitrary deck lists.
      const value = b[field]
      if (!exact([field]) || typeof value !== 'string') return null
      if (value === '1,2') return { deckIds: [1, 2] }
      // Some API references describe the compact combined-fleet selector.
      // Keep its wire form paired; both decks must still be confirmed.
      if (value === '12') return { deckIds: [1, 2], compact: true }
      return /^[1-4]$/.test(value) ? { deckIds: [Number(value)] } : null
    }
    if (!positiveText(b[field])) return null
    if (
      !exact([field, 'api_sort_key', 'spi_sort_order', 'api_sort_order']) ||
      (Object.hasOwn(b, 'api_sort_key') && !integerText(b.api_sort_key)) ||
      (Object.hasOwn(b, 'api_sort_order') && Object.hasOwn(b, 'spi_sort_order')) ||
      ['api_sort_order', 'spi_sort_order'].some((k) => Object.hasOwn(b, k) && !integerText(b[k]))
    )
      return null
    return {
      selected: Number(b[field]),
      sort: b.api_sort_key ?? null,
      order: b.spi_sort_order ?? null,
      apiOrder: b.api_sort_order ?? null,
    }
  }
  return null
}
const rows = (v) => asset.indexedRows(v, 2048)
const same = asset.equal
function stockMatches(port, stock) {
  return (
    !!port &&
    same(port.projection, fleet.projectFleetFacts(stock?.info?.fleets, rows(stock?.info?.ships))) &&
    same(port.ships, asset.projectShipFacts(rows(stock?.info?.ships))) &&
    stock?.sortie?.combinedFlag === port.flag
  )
}
function coherent(decks, ships) {
  const owned = new Set(ships.map((s) => s.id)),
    used = new Set()
  if (!Array.isArray(decks) || !decks.length) return false
  for (const d of decks) {
    if (
      !Array.isArray(d.slots) ||
      !Array.isArray(d.mission) ||
      d.mission.length < 2 ||
      d.mission.some((x) => !nonnegative(x))
    )
      return false
    let empty = false
    for (const id of d.slots) {
      if (id === -1) {
        empty = true
        continue
      }
      if (empty || !positive(id) || !owned.has(id) || used.has(id)) return false
      used.add(id)
    }
  }
  return true
}
function replaceKnown(old, patch) {
  if (
    !patch ||
    !patch.length ||
    new Set(patch.map((x) => x.id)).size !== patch.length ||
    patch.some((x) => !old.some((r) => r.id === x.id))
  )
    return null
  const updates = new Map(patch.map((x) => [x.id, x]))
  return old.map((x) => updates.get(x.id) ?? x)
}
const sameSet = (a, b) =>
  a.length === b.length &&
  new Set(a).size === a.length &&
  new Set(b).size === b.length &&
  a.every((x) => b.includes(x))
const fullShip = (s) =>
  !!s &&
  [
    'api_id',
    'api_ship_id',
    'api_lv',
    'api_fuel',
    'api_bull',
    'api_locked',
    'api_slotnum',
    'api_slot_ex',
    'api_locked_equip',
    'api_nowhp',
    'api_maxhp',
  ].every((k) => Number.isSafeInteger(s[k])) &&
  Array.isArray(s.api_slot) &&
  s.api_slot.every(Number.isSafeInteger)
// Poi merges charge results into info.ships. Read the committed values.
// A partial refill need not echo the unchanged supply field.
function chargeRows(request, body, stock, before) {
  const updates = body?.api_ship
  if (
    !request ||
    !Array.isArray(updates) ||
    (body.api_result !== undefined && body.api_result !== 1) ||
    updates.some((x) => !positive(x?.api_id)) ||
    !sameSet(
      request.ids,
      updates.map((x) => x.api_id)
    )
  )
    return null
  const patch = []
  for (const x of updates) {
    const raw = stock.info?.ships?.[x.api_id]
    const current = asset.projectShipFacts([raw])?.[0]
    if (
      !current ||
      current.id !== x.api_id ||
      !nonnegative(current.fuel) ||
      !nonnegative(current.bull) ||
      (x.api_fuel === undefined && x.api_bull === undefined) ||
      (x.api_fuel !== undefined && x.api_fuel !== current.fuel) ||
      (x.api_bull !== undefined && x.api_bull !== current.bull)
    )
      return null
    if (before) {
      const old = before.find((s) => s.id === x.api_id)
      if (
        !old ||
        !same({ ...old, fuel: x.api_fuel ?? old.fuel, bull: x.api_bull ?? old.bull }, current)
      )
        return null
    }
    patch.push(current)
  }
  return patch
}
function coversDecks(ids, decks, ships) {
  const members = []
  for (const id of ids) {
    const matches = decks.filter((d) => d?.api_id === id)
    if (matches.length !== 1 || !Array.isArray(matches[0].api_ship)) return false
    members.push(...matches[0].api_ship.filter(positive))
  }
  const returned = ships.map((s) => s?.api_id)
  if (ids.length === 1) return members.every((id) => returned.includes(id))
  return decks.length === ids.length && sameSet(members, returned)
}
function apply(path, request, body, port, stock) {
  if (!request || !port || !coherent(port.projection.decks, port.ships)) return null
  if (path === SHIPDECK && request.deckIds.length === 2 && ![1, 2, 3].includes(port.flag))
    return null
  if (port.refit && (path !== SHIP3 || (body?.api_result !== undefined && body.api_result !== 1)))
    return null
  if (refit.paths.has(path)) return refit.begin(request, body, port, fullShip)
  let decks = port.projection.decks,
    hp = port.projection.ships,
    ships = port.ships
  if (path === CHARGE) {
    const patch = chargeRows(request, body, stock, ships)
    if (!patch) return null
    ships = replaceKnown(ships, patch)
  } else if (path === CHANGE) {
    // Null api_data is projected by stock Poi to the successful envelope.
    if (
      !plain(body) ||
      !(
        (body.api_result === 1 && (!Object.hasOwn(body, 'api_data') || body.api_data === null)) ||
        nonnegative(body.api_change_count)
      )
    )
      return null
    const deck = decks.find((d) => d.id === request.deck)
    if (
      !deck ||
      request.pos >= deck.slots.length ||
      (request.ship > 0 && !ships.some((x) => x.id === request.ship))
    )
      return null
    const next = decks.map((d) => ({ ...d, slots: [...d.slots] })),
      target = next.find((d) => d.id === request.deck)
    const prior = target.slots[request.pos]
    const set = (d, pos, id) => {
      if (id === -1) {
        d.slots.splice(pos, 1)
        d.slots.push(-1)
      } else d.slots[pos] = id
      const used = d.slots.filter((x) => x > 0)
      d.slots = [...used, ...Array(d.slots.length - used.length).fill(-1)]
    }
    if (request.ship === -2) {
      if (!positive(target.slots[0])) return null
      // Poi returns a six-slot projection on -2. EO clears the existing
      // slots. Accept either representation only with full stock equality.
      const committed = stock?.info?.fleets?.find((d) => d.api_id === target.id)?.api_ship
      const size = target.slots.length === 7 && committed?.length === 6 ? 6 : target.slots.length
      target.slots = [target.slots[0], ...Array(size - 1).fill(-1)]
    } else if (request.ship !== prior) {
      const origin = next.find((d) => d.slots.includes(request.ship) && request.ship > 0),
        pos = origin?.slots.indexOf(request.ship)
      set(target, request.pos, request.ship)
      if (origin) set(origin, pos, prior)
    }
    decks = next
  } else if (path === SHIP3 || path === SHIPDECK) {
    const ss = body?.api_ship_data,
      ds = body?.api_deck_data
    if (
      !Array.isArray(ss) ||
      !ss.length ||
      !ss.every(fullShip) ||
      !Array.isArray(ds) ||
      !ds.length ||
      ds.some((x) => !Array.isArray(x?.api_mission) || x.api_mission.length < 2)
    )
      return null
    if (path === SHIP3 && !ss.some((x) => x.api_id === request.selected)) return null
    if (path === SHIPDECK && !coversDecks(request.deckIds, ds, ss)) return null
    const f = fleet.projectFleetFacts(ds, ss),
      a = asset.projectShipFacts(ss)
    if (!f || !a) return null
    decks = replaceKnown(decks, f.decks)
    hp = replaceKnown(hp, f.ships)
    ships = replaceKnown(ships, a)
  } else return null
  if (!decks || !hp || !ships || !coherent(decks, ships)) return null
  // Keep original observation age; a partial delta never refreshes the full roster.
  const next = { ...port, projection: { decks, ships: hp }, ships }
  return port.refit ? refit.finish(port, next, request.selected) : next
}
module.exports = Object.freeze({
  CHARGE,
  CHANGE,
  SHIP3,
  SHIPDECK,
  paths,
  decode,
  coversDecks,
  apply,
  chargeRows,
  stockMatches,
})
