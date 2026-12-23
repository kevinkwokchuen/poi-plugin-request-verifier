'use strict'
// Read Poi's committed indexes. Compare the response-specific changes to the
// previous matched inventory. Never edit Poi, or treat consent as a receipt.
const asset = require('../engine/asset-projection.cjs')
const fleet = require('../engine/projection.cjs')
const R = require('../bridge/request-interpreter.cjs')
const { attachments } = require('../rules/disposal-rules.cjs')
const { qualifiedModern } = require('../engine/equipment-acquisition.cjs')
const { equal, positive } = asset
const build = '/kcsapi/api_req_kousyou/getship',
  develop = '/kcsapi/api_req_kousyou/createitem'
const construction = new Set([
  '/kcsapi/api_req_kousyou/createship',
  '/kcsapi/api_req_kousyou/createship_speedchange',
])
const shipLock = '/kcsapi/api_req_hensei/lock',
  gearLock = '/kcsapi/api_req_kaisou/lock'
function lockId(path, body) {
  const raw = body?.[path === shipLock ? 'api_ship_id' : 'api_slotitem_id']
  return positive(raw)
    ? raw
    : typeof raw === 'string' && /^[1-9][0-9]{0,8}$/.test(raw)
    ? Number(raw)
    : null
}
const sources = new Set([build, develop, ...construction])
const managed = new Set([R.SHIP_ACTION, R.GEAR_ACTION, R.MOD_ACTION, R.IMP_ACTION, R.ITEM_ACTION])
const sorted = (rows) => rows.sort((a, b) => a.id - b.id)
const compatible = (value, expected) => value === undefined || String(value) === String(expected)
function matches(a, b) {
  if (!a) return true
  if (!b) return a.action !== R.MOD_ACTION
  if (a.action === R.IMP_ACTION)
    return compatible(b.api_slot_id, a.targetId) && compatible(b.api_id, a.recipeId)
  if (a.action === R.ITEM_ACTION) return compatible(b.api_useitem_id, a.itemId)
  const ids = a.ids.join(',')
  if (a.action === R.GEAR_ACTION) return compatible(b.api_slotitem_ids, ids)
  const mod = a.action === R.MOD_ACTION
  // Compare the same disposition on both passive observations. Never
  // treat a missing flag as a wildcard that can confirm a discard.
  if (mod) {
    const flag = b.api_slot_dest_flag
    const disposition =
      flag === undefined || flag === '0' || flag === 0
        ? 'RETAIN'
        : flag === '1' || flag === 1
        ? 'DISCARD'
        : null
    return (
      disposition === a.discard &&
      String(b.api_id) === String(a.targetId) &&
      String(b.api_id_items) === ids &&
      (b.api_limited_feed_type === undefined ? null : String(b.api_limited_feed_type)) === a.feed
    )
  }
  return (
    compatible(b.api_ship_id, ids) &&
    compatible(b.api_slot_dest_flag, { RETAIN: '0', DISCARD: '1' }[a.discard])
  )
}
function begin(d, action, port, gear) {
  if (d.path === shipLock || d.path === gearLock) {
    const id = lockId(d.path, d.body)
    return id ? { port, gear, lock: id } : null
  }
  if (!sources.has(d.path) && !managed.has(action?.action)) return null
  if (!matches(action, d.body)) return null
  return { port, gear, action }
}
function materialGear(ships, action) {
  if (action.action === R.MOD_ACTION && !qualifiedModern(action)) return null
  // Ownership must still match the committed equipment index in changeGear.
  if (action.action === R.MOD_ACTION && action.discard === 'RETAIN') return new Set()
  if (!ships) return null
  const byId = new Map(ships.map((x) => [x.id, x]))
  const remove = new Set()
  for (const id of action.ids) {
    const attached = attachments(byId.get(id))
    if (!attached) return null
    for (const item of attached) {
      if (remove.has(item)) return null
      remove.add(item)
    }
  }
  if (!remove.size) return remove
  for (const ship of ships) {
    if (action.ids.includes(ship.id)) continue
    const ids = attachments(ship)
    if (!ids || ids.some((id) => remove.has(id))) return null
  }
  if (action.discard === 'RETAIN') return new Set()
  return action.discard === 'DISCARD' ? remove : null
}
function changeShips(prior, stock, remove, add, receiver, revision) {
  if (!prior) return null
  const current = asset.indexedRows(stock.info?.ships, 2048)
  const ships = asset.projectShipFacts(current)
  const projection = fleet.projectFleetFacts(stock.info?.fleets, current)
  if (!ships || !projection || prior.flag !== stock.sortie?.combinedFlag) return null
  const oldIds = new Set(prior.ships.map((x) => x.id))
  if ([...remove].some((id) => !oldIds.has(id))) return null
  const expected = prior.ships.filter((x) => !remove.has(x.id) && x.id !== receiver)
  const hp = prior.projection.ships.filter((x) => !remove.has(x.id) && x.id !== receiver)
  if (add) {
    const [row] = asset.projectShipFacts([add]) || []
    const [health] = fleet.projectFleetFacts(stock.info.fleets, [add])?.ships || []
    if (!row || !health || !positive(health.hp) || !positive(health.max) || !positive(row.lv))
      return null
    if (receiver) {
      if (row.id !== receiver || prior.ships.find((s) => s.id === receiver)?.master !== row.master)
        return null
    } else if (oldIds.has(row.id)) return null
    expected.push(row)
    hp.push(health)
  }
  if (!equal(sorted(expected), ships) || !equal(sorted(hp), projection.ships)) return null
  const decks = prior.projection.decks.map((d) => {
    const slots = d.slots.filter((id) => !remove.has(id))
    while (slots.length < d.slots.length) slots.push(-1)
    return { ...d, slots }
  })
  if (!equal(decks, projection.decks)) return null
  return { ...prior, ships, projection, portTime: revision }
}
function changeGear(prior, stock, remove, add, revision) {
  if (!prior || !remove || !Array.isArray(add)) return null
  const current = asset.gearFrom(asset.indexedRows(stock.info?.equips, 8192))
  const incoming = asset.gearFrom(add)
  if (!current || !incoming) return null
  const expected = new Map(prior.rows.map((x) => [x.id, x]))
  for (const id of remove) if (!expected.delete(id)) return null
  for (const row of incoming) {
    if (expected.has(row.id)) return null
    expected.set(row.id, row)
  }
  if (!equal(sorted([...expected.values()]), current)) return null
  return { ...prior, rows: current, gearTime: revision }
}
// Observe the game's own lock response. Never flip a value speculatively
// or infer a ship lock from api_locked_equip or from an assignment.
function lockCommit(before, d, stock, revision) {
  const id = before.lock,
    locked = d.body.api_locked,
    ship = d.path === shipLock
  if (id !== lockId(d.path, d.postBody) || ![0, 1].includes(locked)) return {}
  if (!ship && !before.gear) {
    // A lock reply confirms just one item, never a full equipment roster.
    const row = stock.info?.equips?.[id]
    if (row?.api_id !== id || row.api_locked !== locked) return {}
    return { port: changeShips(before.port, stock, new Set(), null, null, revision) }
  }
  const prior = ship ? before.port?.ships : before.gear?.rows
  if (!prior?.some((x) => x.id === id)) return {}
  const rows = prior.map((row) => (row.id === id ? { ...row, locked } : row))
  const port = changeShips(
    ship ? { ...before.port, ships: rows } : before.port,
    stock,
    new Set(),
    null,
    null,
    revision
  )
  const gear = changeGear(
    ship ? before.gear : { ...before.gear, rows },
    stock,
    new Set(),
    [],
    revision
  )
  if ((ship && !port) || (!ship && !gear)) return {}
  return { port, gear }
}
function commit(before, d, stock, revision) {
  const b = d.body,
    a = before.action
  // Construction and speed-up may have no payload. Neither collects a
  // ship. Even then require exact agreement with both prior indexes below.
  const emptyBuild = construction.has(d.path) && b == null
  if (
    !emptyBuild &&
    (!b || typeof b !== 'object' || (b.api_result !== undefined && b.api_result !== 1))
  )
    return {}
  if (!matches(a, d.postBody)) return {}
  if (before.lock) return lockCommit(before, d, stock, revision)
  const remove = new Set()
  let add = null,
    receiver = null,
    drop = new Set(),
    items = []
  if (d.path === build) {
    if (!b.api_ship || !(b.api_slotitem === null || Array.isArray(b.api_slotitem))) return {}
    add = b.api_ship
    items = (b.api_slotitem ?? []).map((x) => ({ api_level: 0, api_locked: 0, ...x }))
    const [row] = asset.projectShipFacts([add]) || []
    const slots = attachments(row)
    if (!slots || slots.length !== items.length || items.some((x) => !slots.includes(x.api_id)))
      return {}
  } else if (d.path === develop) {
    if (![0, 1].includes(b.api_create_flag)) return {}
    if (b.api_create_flag === 1) {
      if (!Array.isArray(b.api_get_items)) return {}
      items = b.api_get_items.filter((x) => positive(x?.api_id))
      if (!items.length) return {}
    }
  } else if (construction.has(d.path)) {
    // Starting or accelerating construction does not collect the ship.
    // Both indexes must independently agree with their prior memberships.
  } else if (a.action === R.SHIP_ACTION || a.action === R.MOD_ACTION) {
    for (const id of a.ids) remove.add(id)
    if (a.action === R.MOD_ACTION) {
      if (![0, 1].includes(b.api_powerup_flag) || !b.api_ship) return {}
      receiver = a.targetId
      add = b.api_ship
    }
    drop = materialGear(before.port?.ships, a)
  } else if (a.action === R.GEAR_ACTION) {
    drop = new Set(a.ids)
  } else if (a.action === R.IMP_ACTION) {
    if (![0, 1].includes(b.api_remodel_flag)) return {}
    const used = b.api_use_slot_id ?? []
    if (!Array.isArray(used) || !used.every(positive) || new Set(used).size !== used.length)
      return {}
    drop = new Set(used)
    if (b.api_remodel_flag === 1) {
      if (!b.api_after_slot || b.api_after_slot.api_id !== a.targetId) return {}
      drop.add(a.targetId)
      items = [b.api_after_slot]
    }
  } else if (a.action === R.ITEM_ACTION) {
    if (!Array.isArray(b.api_getitem)) return {}
    items = b.api_getitem.flatMap((x) => (x?.api_slotitem ? [x.api_slotitem] : []))
  } else return {}
  const port = changeShips(before.port, stock, remove, add, receiver, revision)
  // Ship-derived gear removal requires the ship transition too. In particular,
  // an expansion slot left behind by Poi is not proof of its destruction.
  if ((remove.size || add) && !port) return {}
  const gear = changeGear(before.gear, stock, drop, items, revision)
  if (
    port &&
    gear &&
    drop?.size &&
    port.ships.some((s) => attachments(s)?.some((id) => drop.has(id)))
  )
    return { port }
  return { port, gear }
}
// Re-enabling after login can miss require_info. A populated stock index
// may inform loss rules only if the confirmed ships agree with its slots.
// It cannot by itself establish that a saved copy has disappeared.
function loadedGear(info, ships, verifiedEmpty = false) {
  const rows = asset.gearFrom(asset.indexedRows(info?.equips, 8192))
  if (!rows || (!rows.length && !verifiedEmpty)) return null
  const ids = new Set(rows.map((x) => x.id)),
    assigned = new Set()
  for (const ship of ships) {
    const slots = attachments(ship)
    if (!slots) return null
    for (const id of slots) {
      if (!ids.has(id) || assigned.has(id)) return null
      assigned.add(id)
    }
  }
  return rows
}
module.exports = Object.freeze({ begin, commit, managed, loadedGear })
