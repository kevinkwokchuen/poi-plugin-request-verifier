'use strict'
// Owned slot IDs are not equipment master IDs. A departure inventory can
// identify items, but only a fresh ship reply can establish what remains.
const { hp, same } = require('../engine/sortie-hp.cjs')
function slots(ship) {
  const count = ship?.api_slotnum,
    normal = ship?.api_slot,
    extra = ship?.api_slot_ex
  if (
    !Number.isInteger(count) ||
    count < 0 ||
    count > 5 ||
    !Array.isArray(normal) ||
    ![count, 5].includes(normal.length) ||
    (![0, -1].includes(extra) && !hp(extra))
  )
    return null
  for (let i = 0; i < normal.length; i++)
    if (normal[i] !== -1 && (i >= count || !hp(normal[i]))) return null
  return [count, ...normal, extra]
}
function inventory(rows, stock, assets) {
  const gear = new Map(assets?.gearEvidence ? assets.gear.map((e) => [e.id, e.master]) : [])
  const known = new Map(),
    slotCounts = new Map()
  for (const r of rows) {
    if (!r) continue
    const initial = slots(stock.info.ships[r.id])
    if (!initial) continue
    slotCounts.set(r.id, initial[0])
    for (const id of initial.slice(1).filter(hp)) {
      const item = stock.info.equips?.[id],
        master = gear.get(id)
      if (hp(master) && item?.api_id === id && item.api_slotitem_id === master)
        known.set(id, known.has(id) ? null : { ship: r.id, master })
    }
  }
  return { known, slotCounts }
}
function refresh(m, stock, index) {
  const observed = new Map(),
    remaining = new Map()
  for (const r of m.rows) {
    if (!r) continue
    const reply = slots(index.get(r.id))
    if (
      !reply ||
      reply[0] !== m.slotCounts.get(r.id) ||
      !same(reply, slots(stock.info.ships[r.id]))
    )
      continue
    observed.set(r.id, reply)
    for (const id of reply.slice(1).filter(hp)) {
      const item = m.known.get(id)
      if (item?.ship === r.id) remaining.set(id, item)
    }
  }
  return { observedSlots: observed, known: remaining }
}
function statuses(m, stock, severe) {
  const out = new Map()
  if (!m.observedSlots || !severe.length) return out
  const counts = new Map()
  for (const ship of Object.values(stock.info.ships)) {
    if (!ship) continue
    const ids = Array.isArray(ship.api_slot) ? ship.api_slot : []
    for (const id of [...ids, ship.api_slot_ex])
      if (hp(id)) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  for (const { id } of severe) {
    const current = m.observedSlots.get(id)
    if (!same(current, slots(stock.info.ships[id]))) continue
    let state = 'none'
    for (const key of current.slice(1).filter(hp)) {
      const saved = m.known.get(key),
        item = stock.info.equips?.[key]
      if (
        counts.get(key) !== 1 ||
        saved?.ship !== id ||
        item?.api_id !== key ||
        item.api_slotitem_id !== saved.master
      ) {
        state = 'unknown'
        break
      }
      if (saved.master === 42 || saved.master === 43) state = 'equipped'
    }
    out.set(id, state)
  }
  return out
}
module.exports = { inventory, refresh, statuses }
